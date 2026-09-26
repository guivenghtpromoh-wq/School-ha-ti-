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
import { users, sessions } from './src/db/schema.ts';
import { eq } from 'drizzle-orm';
import crypto from 'crypto';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface AuthenticatedSocket extends WebSocket {
  userId?: string;
  organizationId?: string;
  role?: string;
  isAlive?: boolean;
}

/**
 * ARCHITECTURAL NOTICE (Production Multi-Instance Signaling):
 * In-memory state tracking (`clients` and `activeServerCalls`) is currently single-instance scoped.
 * In a multi-replica production environment (e.g. multi-container Cloud Run or Kubernetes cluster),
 * this signaling broker must be integrated with an external shared-state pub/sub layer (such as
 * Redis Pub/Sub, Dragonfly, or Postgres LISTEN/NOTIFY) so WebRTC offers, answers, and ICE candidates
 * can be delivered seamlessly between users connected to different server instances.
 */

// In-memory active calls state machine on server (single instance)
interface ServerCallSession {
  callId: string;
  callerId: string;
  receiverId: string;
  organizationId: string;
  status: 'INITIATED' | 'ACCEPTED' | 'ENDED';
  callType: 'AUDIO' | 'VIDEO';
  createdAt: number;
}

const activeServerCalls = new Map<string, ServerCallSession>();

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

export function validateStartupConfig() {
  const isProduction = process.env.NODE_ENV === 'production';
  if (!isProduction) return;

  const errors: string[] = [];

  // 1. Mandatory PostgreSQL DATABASE_URL in production
  const dbUrl = process.env.DATABASE_URL?.trim();
  if (!dbUrl) {
    errors.push('DATABASE_URL est obligatoire en production.');
  } else if (!dbUrl.startsWith('postgres://') && !dbUrl.startsWith('postgresql://')) {
    errors.push('DATABASE_URL doit être une URL de connexion PostgreSQL valide (commençant par postgres:// ou postgresql://).');
  }

  // 2. Mandatory SESSION_SECRET in production (min 32 chars, not insecure default)
  const sessionSecret = process.env.SESSION_SECRET?.trim();
  const INSECURE_DEFAULTS = ['secret', 'development-secret', 'change-me', 'random-secret', 'default-secret'];
  if (!sessionSecret) {
    errors.push('SESSION_SECRET est obligatoire en production (minimum 32 caractères).');
  } else if (sessionSecret.length < 32) {
    errors.push(`SESSION_SECRET est trop court (${sessionSecret.length} caractères, minimum 32 caractères requis).`);
  } else if (INSECURE_DEFAULTS.includes(sessionSecret.toLowerCase())) {
    errors.push('SESSION_SECRET ne peut pas être une valeur par défaut triviale ou vulnérable.');
  }

  // 3. S3 configuration validation if enabled or in production
  const hasS3Vars = Boolean(
    process.env.S3_ENDPOINT ||
    process.env.S3_BUCKET ||
    process.env.S3_ACCESS_KEY_ID ||
    process.env.S3_SECRET_ACCESS_KEY
  );
  if (hasS3Vars) {
    if (!process.env.S3_ACCESS_KEY_ID?.trim()) errors.push('S3_ACCESS_KEY_ID est manquant pour le stockage S3.');
    if (!process.env.S3_BUCKET?.trim()) errors.push('S3_BUCKET est manquant pour le stockage S3.');
    if (!process.env.S3_ENDPOINT?.trim()) errors.push('S3_ENDPOINT est manquant pour le stockage S3.');
    if (!process.env.S3_REGION?.trim()) errors.push('S3_REGION est manquant pour le stockage S3.');
    if (!process.env.S3_SECRET_ACCESS_KEY?.trim()) errors.push('S3_SECRET_ACCESS_KEY est manquant pour le stockage S3.');
  }

  // 4. WebRTC TURN configuration validation if defined
  const hasTurnVars = Boolean(
    process.env.TURN_SERVER_URI ||
    process.env.TURN_USERNAME ||
    process.env.TURN_CREDENTIAL
  );
  if (hasTurnVars) {
    if (!process.env.TURN_SERVER_URI?.trim()) errors.push('TURN_SERVER_URI est requis pour WebRTC.');
    if (!process.env.TURN_USERNAME?.trim() && !process.env.TURN_CREDENTIAL?.trim()) {
      errors.push('Identifiants TURN manquants (TURN_USERNAME et/ou TURN_CREDENTIAL requis).');
    }
  }

  if (errors.length > 0) {
    console.error('\n======================================================');
    console.error('❌ ERREUR CRITIQUE DE CONFIGURATION PRODUCTION');
    console.error('======================================================');
    errors.forEach((err) => console.error(` - ${err}`));
    console.error('======================================================\n');
    throw new Error(`Configuration de production invalide:\n${errors.join('\n')}`);
  }
}

export async function createExpressApp() {
  const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
  const app = express();

  // Trust the first hop reverse proxy (Cloud Run / AI Studio preview / Load Balancer)
  // Ensures Express accurately extracts client IP from X-Forwarded-For headers
  app.set('trust proxy', 1);

  // Real CSP compatible with application while allowing iframe embedding in AI Studio preview
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        connectSrc: ["'self'", 'ws:', 'wss:', 'https:'],
        mediaSrc: ["'self'", 'blob:', 'data:'],
        objectSrc: ["'none'"],
        frameAncestors: ["'self'", 'https://*.google.com', 'https://*.run.app', 'https://localhost.corp.google.com:*'],
      },
    },
    frameguard: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: false,
    crossOriginOpenerPolicy: false,
  }));

  app.use(cookieParser());
  // Standard JSON limit reduced from 10mb to 200kb for security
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

async function startServer() {
  try {
    validateStartupConfig();
    await initDatabase();
  } catch (err) {
    console.error('FATAL: Failed to initialize server startup:', err);
    process.exit(1);
  }

  const app = await createExpressApp();
  const server = http.createServer(app);

  // Cryptographically authenticated WebSocket Server for WebRTC Signaling & E2EE notifications
  const wss = new WebSocketServer({ noServer: true });
  const clients = new Map<string, AuthenticatedSocket>();

  server.on('upgrade', async (request, socket, head) => {
    const host = request.headers.host || 'localhost';
    const url = new URL(request.url || '', `http://${host}`);
    if (url.pathname !== '/ws/signaling') {
      socket.destroy();
      return;
    }

    // Point 15: Validate Origin strictly during handshake
    const origin = request.headers.origin;
    if (origin) {
      try {
        const parsedOrigin = new URL(origin);
        const [expectedHost] = host.split(':');
        const originHost = parsedOrigin.hostname.toLowerCase();
        const isAllowedOrigin =
          originHost === expectedHost.toLowerCase() ||
          originHost === 'localhost' ||
          originHost === '127.0.0.1' ||
          originHost.endsWith('.run.app') ||
          originHost.endsWith('.google.com');

        if (!isAllowedOrigin) {
          socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
          socket.destroy();
          return;
        }
      } catch {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }
    }

    // Point 14: Prefer secure cookie authentication over URL token during handshake
    const cookies = parseCookies(request.headers.cookie);
    const token = cookies.sh_session || url.searchParams.get('token');
    if (!token) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    // Cryptographic signature & format verification
    const session = verifySessionToken(token);
    if (!session) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    // Handshake checks: DB session, non-revoked, expiration, user active, organization match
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
        authWs.role = user.role;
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
    clients.set(currentUserId, ws);

    ws.on('message', (messageRaw: string) => {
      try {
        const data = JSON.parse(messageRaw.toString());
        const callId = data.callId || (data.targetUserId ? `call_${[currentUserId, data.targetUserId].sort().join('_')}` : null);

        // Server authoritative call state machine
        if (data.type === 'CALL_OFFER') {
          if (!data.targetUserId) return;
          const targetWs = clients.get(data.targetUserId);
          // Strict tenant check: sender and receiver must be in the same organization
          if (targetWs && targetWs.organizationId === currentOrgId && targetWs.readyState === WebSocket.OPEN) {
            const serverCallId = data.callId || 'call_' + crypto.randomUUID();
            activeServerCalls.set(serverCallId, {
              callId: serverCallId,
              callerId: currentUserId,
              receiverId: data.targetUserId,
              organizationId: currentOrgId,
              status: 'INITIATED',
              callType: data.callType || 'AUDIO',
              createdAt: Date.now(),
            });

            targetWs.send(JSON.stringify({
              ...data,
              callId: serverCallId,
              fromUserId: currentUserId, // Server authoritative caller ID
            }));
          }
          return;
        }

        if (data.type === 'CALL_ANSWER') {
          if (!data.callId) return;
          const activeCall = activeServerCalls.get(data.callId);
          // Must have an active offer and sender must be the invited receiver
          if (!activeCall || activeCall.receiverId !== currentUserId || activeCall.organizationId !== currentOrgId) {
            return;
          }
          activeCall.status = 'ACCEPTED';

          const callerWs = clients.get(activeCall.callerId);
          if (callerWs && callerWs.readyState === WebSocket.OPEN) {
            callerWs.send(JSON.stringify({
              ...data,
              fromUserId: currentUserId,
            }));
          }
          return;
        }

        if (data.type === 'ICE_CANDIDATE') {
          if (!data.targetUserId) return;
          if (data.callId) {
            const activeCall = activeServerCalls.get(data.callId);
            if (!activeCall || (activeCall.callerId !== currentUserId && activeCall.receiverId !== currentUserId)) {
              return;
            }
          }
          const targetWs = clients.get(data.targetUserId);
          if (targetWs && targetWs.organizationId === currentOrgId && targetWs.readyState === WebSocket.OPEN) {
            targetWs.send(JSON.stringify({
              ...data,
              fromUserId: currentUserId,
            }));
          }
          return;
        }

        if (data.type === 'CALL_HANGUP') {
          if (data.callId) {
            const activeCall = activeServerCalls.get(data.callId);
            if (activeCall && (activeCall.callerId === currentUserId || activeCall.receiverId === currentUserId)) {
              activeServerCalls.delete(data.callId);
              const peerId = activeCall.callerId === currentUserId ? activeCall.receiverId : activeCall.callerId;
              const peerWs = clients.get(peerId);
              if (peerWs && peerWs.readyState === WebSocket.OPEN) {
                peerWs.send(JSON.stringify({
                  type: 'CALL_HANGUP',
                  callId: data.callId,
                  fromUserId: currentUserId,
                }));
              }
            }
          }
          return;
        }

        // Realtime message notification forwarder
        if (data.type === 'NEW_MESSAGE' && data.recipientId) {
          const recipientWs = clients.get(data.recipientId);
          if (recipientWs && recipientWs.organizationId === currentOrgId && recipientWs.readyState === WebSocket.OPEN) {
            recipientWs.send(JSON.stringify({
              ...data,
              senderId: currentUserId,
            }));
          }
        }
      } catch (err) {
        console.error('WS message processing error:', err);
      }
    });

    ws.on('close', () => {
      clients.delete(currentUserId);
    });
  });

  // Setup Vite dev server or static serve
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
  }

  const PORT = 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SCHOOL HAÏT running on http://0.0.0.0:${PORT}`);
  });
}

if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
  startServer().catch((err) => {
    console.error('Fatal server startup error:', err);
    process.exit(1);
  });
}
