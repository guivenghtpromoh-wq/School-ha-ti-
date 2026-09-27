import express from 'express';
import http from 'http';
import fs from 'fs';
import { WebSocketServer, WebSocket } from 'ws';
import path from 'path';
import { fileURLToPath } from 'url';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { initDatabase, db, client } from './src/db/index.ts';
import { apiRouter } from './src/server/routes.ts';
import { verifySessionToken, setCsrfCookie, csrfProtection } from './src/server/auth.ts';
import { users, sessions, platformIdentities, platformSystemSettings } from './src/db/schema.ts';
import { eq, count } from 'drizzle-orm';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { validateEnvironment } from './src/server/env.ts';
import { SignalingBroker, type AuthenticatedSocket } from './src/server/signaling.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function parseCookies(cookieHeader?: string): Record<string, string> {
  const list: Record<string, string> = {};
  if (!cookieHeader) return list;
  cookieHeader.split(';').forEach((cookie) => {
    const parts = cookie.split('=');
    const name = parts[0]?.trim();
    if (!name) return;
    const value = parts.slice(1).join('=').trim();
    list[name] = decodeURIComponent(value);
  });
  return list;
}

export async function createExpressApp() {
  const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  const app = express();

  // Trust reverse proxy (Cloud Run / Load Balancer) to extract real client IP
  app.set('trust proxy', 1);

  // Security headers via Helmet (relaxed in dev mode to allow Vite dev tooling)
  const isDev = process.env.NODE_ENV !== 'production' && !isTest;
  app.use(helmet({
    contentSecurityPolicy: isDev ? false : {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        connectSrc: ["'self'", 'ws:', 'wss:', 'https:'],
        mediaSrc: ["'self'", 'blob:', 'data:'],
        objectSrc: ["'none'"],
        frameAncestors: ["'self'", 'https://*.google.com', 'https://*.run.app'],
      },
    },
    frameguard: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: false,
    crossOriginOpenerPolicy: false,
  }));

  app.use(cookieParser());
  app.use(express.json({ limit: '200kb' }));
  app.use(express.urlencoded({ extended: true, limit: '200kb' }));

  // Ensure CSRF cookie is set on every initial request
  app.use((req, res, next) => {
    if (!req.cookies?.sh_csrf) {
      setCsrfCookie(res);
    }
    next();
  });

  // Healthcheck endpoints
  app.get('/health/live', (_req, res) => {
    res.json({ status: 'alive' });
  });

  app.get('/health/ready', async (_req, res) => {
    try {
      if (client?.query) {
        await client.query('SELECT 1');
      }
      res.json({ status: 'ready', database: 'connected' });
    } catch {
      res.status(503).json({ status: 'unready', error: 'Database unavailable' });
    }
  });

  // General rate limiter
  const generalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: isTest ? 10000 : 1000,
    standardHeaders: true,
    legacyHeaders: true,
    validate: { xForwardedForHeader: false, forwardedHeader: false },
    message: { error: 'Trop de requêtes, veuillez réessayer plus tard.' },
  });
  app.use('/api', generalLimiter);

  // Stricter rate limiter for auth endpoints (brute-force defense)
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: isTest ? 5000 : 40,
    standardHeaders: true,
    legacyHeaders: true,
    validate: { xForwardedForHeader: false, forwardedHeader: false },
    message: { error: 'Trop de tentatives de connexion. Compte temporairement protégé (15 min).' },
  });
  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/mfa-verify', authLimiter);
  app.use('/api/auth/reauthenticate', authLimiter);
  app.use('/api/auth/activate', authLimiter);
  app.use('/api/auth/reset-password', authLimiter);
  app.use('/api/auth/forgot-password', authLimiter);
  app.use('/api/auth/verify', authLimiter);

  // Security response headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(), interest-cohort=()');
    if (process.env.NODE_ENV === 'production' || _req.secure) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // CSRF Protection on state-changing requests
  app.use('/api', csrfProtection);

  // Mount API Router
  app.use('/api', apiRouter);

  return app;
}

/**
 * Strict RFC 6454 WebSocket Origin Verification
 * - In development: localhost and 127.0.0.1 are permitted.
 * - In production: strictly enforce ALLOWED_WS_ORIGINS (or APP_URL).
 *   Never automatically permit localhost or 127.0.0.1.
 * - Strict origin format: no path (e.g., /login is forbidden), no query, no hash.
 */
export function verifyWebSocketOrigin(
  rawOrigin: string | undefined,
  host: string,
  options?: {
    isProd?: boolean;
    allowedOrigins?: string;
    appUrl?: string;
  }
): { allowed: boolean; reason?: string } {
  if (!rawOrigin) {
    const isProd = options?.isProd ?? process.env.NODE_ENV === 'production';
    if (isProd) {
      return { allowed: false, reason: 'Origin header is required in production' };
    }
    return { allowed: true };
  }

  const trimmedOrigin = rawOrigin.trim();
  // RFC 6454: An Origin header must NOT contain any path (e.g. /login), query, or hash.
  const schemeEnd = trimmedOrigin.indexOf('://');
  if (schemeEnd === -1) {
    return { allowed: false, reason: 'Invalid origin format (missing scheme)' };
  }

  const afterScheme = trimmedOrigin.slice(schemeEnd + 3);
  if (afterScheme.includes('/') || afterScheme.includes('?') || afterScheme.includes('#')) {
    return { allowed: false, reason: 'Origin must not contain path, query, or hash' };
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(trimmedOrigin);
  } catch {
    return { allowed: false, reason: 'Malformed origin URL' };
  }

  const originNormalized = parsedOrigin.origin.toLowerCase();
  const originHost = parsedOrigin.hostname.toLowerCase();

  const isProd = options?.isProd ?? process.env.NODE_ENV === 'production';
  const rawAllowed = options?.allowedOrigins ?? process.env.ALLOWED_WS_ORIGINS;
  const rawAllowedOrigins = rawAllowed?.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean) || [];
  const allowedOriginsSet = new Set(
    rawAllowedOrigins.map((o) => {
      try {
        return new URL(o).origin.toLowerCase();
      } catch {
        return o.toLowerCase();
      }
    })
  );

  if (isProd) {
    // In production: Strictly enforce ALLOWED_WS_ORIGINS or APP_URL.
    // NEVER automatically permit localhost or 127.0.0.1.
    const appUrl = options?.appUrl ?? process.env.APP_URL;
    let appUrlOrigin: string | null = null;
    if (appUrl) {
      try {
        appUrlOrigin = new URL(appUrl).origin.toLowerCase();
      } catch {}
    }

    const isAllowed =
      allowedOriginsSet.has(originNormalized) ||
      (appUrlOrigin !== null && originNormalized === appUrlOrigin);

    if (!isAllowed) {
      return { allowed: false, reason: 'Origin not permitted in production' };
    }
    return { allowed: true };
  }

  // In development / test: permit localhost, 127.0.0.1, matching host, or allowed origins
  const [expectedHost] = host.split(':');
  const isAllowedDev =
    originHost === 'localhost' ||
    originHost === '127.0.0.1' ||
    originHost === expectedHost.toLowerCase() ||
    allowedOriginsSet.has(originNormalized);

  if (!isAllowedDev) {
    return { allowed: false, reason: 'Origin not permitted in development' };
  }
  return { allowed: true };
}

export async function startServer() {
  try {
    // 1. Strict Environment Validation (startup failure on missing production variables)
    validateEnvironment();

    // 2. Initialize PostgreSQL database and apply versioned migrations
    await initDatabase();

    // 3. Platform Admin bootstrap status notice (Single official mechanism: npm run platform-admin:bootstrap-link)
    const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
    if (!isTest) {
      try {
        const existingAdmins = await db.select({ count: count() }).from(platformIdentities);
        const settingsRecord = await db
          .select()
          .from(platformSystemSettings)
          .where(eq(platformSystemSettings.key, 'platform_bootstrap_completed'))
          .limit(1);

        const isCompleted = settingsRecord.length > 0 && settingsRecord[0].value === 'true';
        const hasAdmins = Number(existingAdmins[0]?.count || 0) > 0;

        if (!isCompleted && !hasAdmins) {
          console.log('[SECURITY NOTICE] Aucun Platform Admin initialisé. Exécutez "npm run platform-admin:bootstrap-link" pour générer le lien privé unique d’initialisation.');
        }
      } catch (bootErr) {
        console.warn('Bootstrap startup check notice:', bootErr);
      }
    }
  } catch (err) {
    console.error('FATAL: Échec lors de l’initialisation du serveur :', err);
    process.exit(1);
  }

  const app = await createExpressApp();
  const server = http.createServer(app);

  // Decoupled Signaling Broker for WebRTC and Realtime Notifications
  const signalingBroker = new SignalingBroker();

  // Cryptographically authenticated WebSocket Server
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', async (request, socket, head) => {
    const host = request.headers.host || 'localhost';
    const url = new URL(request.url || '', `http://${host}`);
    if (url.pathname !== '/ws/signaling') {
      socket.destroy();
      return;
    }

    // Origin verification during WebSocket handshake (Directive 8: ALLOWED_WS_ORIGINS / APP_URL exclusively)
    const originCheck = verifyWebSocketOrigin(request.headers.origin, host);
    if (!originCheck.allowed) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }

    // Authenticate exclusively via secure HttpOnly session cookie (Directive 7: Interdire ws?token=xxx)
    const cookies = parseCookies(request.headers.cookie);
    const token = cookies.sh_session;
    if (!token) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    const session = verifySessionToken(token);
    if (!session) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    try {
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
      const sessionList = await db
        .select()
        .from(sessions)
        .where(eq(sessions.tokenHash, tokenHash))
        .limit(1);

      const dbSession = sessionList[0];
      if (!dbSession || dbSession.isRevoked || new Date(dbSession.expiresAt).getTime() <= Date.now()) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      const userList = await db.select().from(users).where(eq(users.id, dbSession.userId)).limit(1);
      const user = userList[0];
      if (!user || !user.isActive || user.organizationId !== dbSession.organizationId) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      wss.handleUpgrade(request, socket, head, (ws) => {
        const authWs = ws as AuthenticatedSocket;
        authWs.userId = user.id;
        authWs.organizationId = user.organizationId;
        authWs.role = user.role || undefined;
        authWs.isAlive = true;
        wss.emit('connection', authWs, request);
      });
    } catch {
      socket.write('HTTP/1.1 500 Internal Server Error\r\n\r\n');
      socket.destroy();
    }
  });

  wss.on('connection', (ws: AuthenticatedSocket) => {
    if (!ws.userId || !ws.organizationId) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    const currentUserId = ws.userId;
    const currentOrgId = ws.organizationId;
    signalingBroker.registerSocket(currentUserId, ws);

    ws.on('message', (messageRaw: string) => {
      try {
        const data = JSON.parse(messageRaw.toString());
        signalingBroker.handleMessage(currentUserId, currentOrgId, data);
      } catch (err) {
        console.error('WS message processing error:', err);
      }
    });

    ws.on('close', () => {
      signalingBroker.unregisterSocket(currentUserId);
    });
  });

  // Setup Vite dev server or static distribution
  const isProduction = process.env.NODE_ENV === 'production';
  const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  const distPath = path.resolve(__dirname, 'dist');

  if (isProduction && fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  } else if (!isTest) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    app.use('*', async (req, res, next) => {
      const url = req.originalUrl;
      if (url.startsWith('/api') || url.startsWith('/health') || url.startsWith('/ws')) {
        return next();
      }
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        let template = fs.readFileSync(indexPath, 'utf-8');
        template = await vite.transformIndexHtml(url, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (e: any) {
        vite.ssrFixStacktrace?.(e);
        next(e);
      }
    });
  }

  const PORT = process.env.PORT && process.env.PORT !== '8080' ? Number(process.env.PORT) : 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SCHOOL HAÏT en ligne sur http://0.0.0.0:${PORT}`);
  });
}

if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
  startServer().catch((err) => {
    console.error('Erreur fatale au démarrage du serveur :', err);
    process.exit(1);
  });
}
