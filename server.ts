import express from 'express';
import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import path from 'path';
import { fileURLToPath } from 'url';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { initDatabase, db } from './src/db/index.ts';
import { apiRouter } from './src/server/routes.ts';
import { verifySessionToken } from './src/server/auth.ts';
import { users } from './src/db/schema.ts';
import { eq } from 'drizzle-orm';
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

export async function createExpressApp() {
  const app = express();

  app.use(helmet({
    contentSecurityPolicy: false, // Vite dev server integration
    crossOriginEmbedderPolicy: false,
  }));

  app.use(cookieParser());
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));

  // General rate limiter
  const generalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 1000,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Trop de requêtes, veuillez réessayer plus tard.' },
  });
  app.use('/api', generalLimiter);

  // Stricter rate limiter for auth endpoints (brute-force defense)
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Trop de tentatives de connexion. Compte temporairement protégé (15 min).' },
  });
  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/activate', authLimiter);
  app.use('/api/auth/reset-password', authLimiter);

  // Security response headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    next();
  });

  // Mount API Router
  app.use('/api', apiRouter);

  return app;
}

async function startServer() {
  try {
    await initDatabase();
  } catch (err) {
    console.error('Failed to initialize database schema:', err);
  }

  const app = await createExpressApp();
  const server = http.createServer(app);

  // Cryptographically authenticated WebSocket Server for WebRTC Signaling & E2EE notifications
  const wss = new WebSocketServer({ noServer: true });
  const clients = new Map<string, AuthenticatedSocket>();

  server.on('upgrade', async (request, socket, head) => {
    const url = new URL(request.url || '', `http://${request.headers.host}`);
    if (url.pathname !== '/ws/signaling') {
      socket.destroy();
      return;
    }

    // Authenticate WebSocket connection via HttpOnly cookie (sh_session) or fallback token
    let token = url.searchParams.get('token');
    if (!token && request.headers.cookie) {
      const parsedCookies = request.headers.cookie.split(';').reduce((acc, pair) => {
        const [k, v] = pair.trim().split('=');
        if (k && v) acc[k] = decodeURIComponent(v);
        return acc;
      }, {} as Record<string, string>);
      token = parsedCookies['sh_session'];
    }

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

    // Check user active status in database
    try {
      const userList = await db.select().from(users).where(eq(users.id, session.id)).limit(1);
      const user = userList[0];
      if (!user || !user.isActive || user.organizationId !== session.organizationId) {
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
        authWs.on('pong', () => {
          authWs.isAlive = true;
        });
        wss.emit('connection', authWs, request);
      });
    } catch {
      socket.write('HTTP/1.1 500 Internal Server Error\r\n\r\n');
      socket.destroy();
    }
  });

  // Heartbeat interval for stale connections cleanup
  const heartbeatInterval = setInterval(() => {
    wss.clients.forEach((ws) => {
      const authWs = ws as AuthenticatedSocket;
      if (authWs.isAlive === false) {
        return authWs.terminate();
      }
      authWs.isAlive = false;
      authWs.ping();
    });
  }, 30000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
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

        // WebRTC Signaling messages: Ensure sender is verified and receiver belongs to the exact same organization
        if (['CALL_OFFER', 'CALL_ANSWER', 'ICE_CANDIDATE', 'CALL_HANGUP', 'CALL_RINGING'].includes(data.type)) {
          if (!data.targetUserId) return;
          const targetWs = clients.get(data.targetUserId);
          // Strict tenant check: sender and receiver must be in the same organization
          if (targetWs && targetWs.organizationId === currentOrgId && targetWs.readyState === WebSocket.OPEN) {
            targetWs.send(JSON.stringify({
              ...data,
              fromUserId: currentUserId, // Server authoritative sender ID (cannot be spoofed)
            }));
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
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  const PORT = 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`SCHOOL HAÏT running on http://0.0.0.0:${PORT}`);
  });
}

const isDirectRun = process.argv[1] && (process.argv[1].endsWith('server.ts') || process.argv[1].endsWith('server.js'));
if (isDirectRun && !process.env.VITEST && process.env.NODE_ENV !== 'test') {
  startServer().catch((err) => {
    console.error('Fatal server startup error:', err);
  });
}

