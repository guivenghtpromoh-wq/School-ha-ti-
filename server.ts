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
import { campusLinkMessagingRouter } from './src/server/campusLinkMessagingRoutes.ts';
import { verifySessionToken, setCsrfCookie, csrfProtection } from './src/server/auth.ts';
import { users, organizations, sessions, conversations, conversationMembers, socialConversations, socialConversationMembers, socialCalls, socialBlocks, platformIdentities, platformBootstrapTokens, platformSystemSettings, virtualClassSessions, students, teachers } from './src/db/schema.ts';
import { eq, count, isNull, and, gt, inArray, or } from 'drizzle-orm';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { validateEnvironment } from './src/server/env.ts';
import { SignalingBroker, type AuthenticatedSocket } from './src/server/signaling.ts';
import { redisClient } from './src/server/redis.ts';
import { generateSecureBase32Secret } from './src/utils/totp.ts';
import { encryptBootstrapMfaSecret } from './src/server/crypto.ts';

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
    try {
      list[name] = decodeURIComponent(value);
    } catch {
      // Ignore malformed cookie values rather than aborting the WebSocket handshake.
      list[name] = value;
    }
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
        mediaSrc: ["'self'", 'blob:', 'data:', 'https:'],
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
  app.use(express.json({ limit: '3mb' }));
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

  // CampusLink abuse controls. The global API limiter remains a backstop;
  // these limits protect the high-cost and abuse-prone social actions separately.
  const campusLinkReadWriteLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: isTest ? 10000 : 180,
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false, forwardedHeader: false },
    message: { error: 'Trop d’actions CampusLink. Réessayez dans une minute.' },
  });
  const campusLinkContactLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: isTest ? 10000 : 30,
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false, forwardedHeader: false },
    message: { error: 'Trop de demandes de contact. Réessayez plus tard.' },
  });
  const campusLinkReportLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: isTest ? 10000 : 10,
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false, forwardedHeader: false },
    message: { error: 'Trop de signalements. Réessayez plus tard.' },
  });
  const campusLinkMediaLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: isTest ? 10000 : 8,
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false, forwardedHeader: false },
    message: { error: 'Limite de téléversement atteinte. Réessayez plus tard.' },
  });
  app.use('/api/social', campusLinkReadWriteLimiter);
  app.use('/api/social/friend-requests', campusLinkContactLimiter);
  app.use('/api/social/posts/:id/report', campusLinkReportLimiter);
  app.use('/api/social/videos/upload', campusLinkMediaLimiter);
  app.use('/api/social/videos/upload-ticket', campusLinkMediaLimiter);
  app.use('/api/social/posts/photo', campusLinkMediaLimiter);
  app.use('/api/social/groups/:id/files', campusLinkMediaLimiter);
  app.use('/api/social/messages/conversations/:id/attachments', campusLinkMediaLimiter);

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

  // CampusLink messaging routes are mounted first to enforce accepted-contact rules
  // before the legacy conversation creation handler can match the same path.
  app.use('/api', campusLinkMessagingRouter);

  // Mount school API Router
  app.use('/api', apiRouter);

  return app;
}

export function verifyWebSocketOrigin(
  origin: string | undefined,
  host: string,
  options?: { isProd?: boolean; allowedOrigins?: string }
): { allowed: boolean; reason?: string } {
  const isProd = options?.isProd ?? (process.env.NODE_ENV === 'production');
  const allowedOriginsRaw = options?.allowedOrigins ?? (process.env.ALLOWED_WS_ORIGINS || '');

  // 1. In production, origin header is mandatory
  if (!origin) {
    if (isProd) {
      return { allowed: false, reason: 'Origin header is required in production' };
    }
    return { allowed: true };
  }

  // 2. Strict RFC 6454 Origin format: no path, query, hash, or trailing slash
  if (
    origin.includes('?') ||
    origin.includes('#') ||
    origin.endsWith('/') ||
    /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^/]+\/.+$/.test(origin)
  ) {
    return { allowed: false, reason: 'Origin contains forbidden path, query, or hash' };
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return { allowed: false, reason: 'Invalid origin format' };
  }

  if (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:') {
    return { allowed: false, reason: 'Invalid origin scheme' };
  }

  if (parsedOrigin.pathname && parsedOrigin.pathname !== '/') {
    return { allowed: false, reason: 'Origin contains forbidden path, query, or hash' };
  }

  const originHost = parsedOrigin.hostname.toLowerCase();
  const normalizedOrigin = `${parsedOrigin.protocol}//${originHost}${parsedOrigin.port ? `:${parsedOrigin.port}` : ''}`.toLowerCase();

  // Parse allowedOrigins
  const allowedSet = new Set<string>();
  if (allowedOriginsRaw) {
    for (const item of allowedOriginsRaw.split(',')) {
      const trimmed = item.trim().toLowerCase();
      if (!trimmed) continue;
      try {
        const u = new URL(trimmed);
        allowedSet.add(`${u.protocol}//${u.hostname.toLowerCase()}${u.port ? `:${u.port}` : ''}`);
      } catch {
        allowedSet.add(trimmed);
      }
    }
  }

  if (process.env.APP_URL) {
    try {
      const appUrl = new URL(process.env.APP_URL);
      allowedSet.add(`${appUrl.protocol}//${appUrl.hostname.toLowerCase()}${appUrl.port ? `:${appUrl.port}` : ''}`);
    } catch {
      // ignore
    }
  }

  // 3. Production check
  if (isProd) {
    if (allowedSet.has(normalizedOrigin)) {
      return { allowed: true };
    }
    return { allowed: false, reason: 'Origin is not permitted in production' };
  }

  // 4. Development check
  if (
    originHost === 'localhost' ||
    originHost === '127.0.0.1' ||
    originHost === '0.0.0.0'
  ) {
    return { allowed: true };
  }

  const [expectedHost] = host.split(':');
  if (originHost === expectedHost.toLowerCase()) {
    return { allowed: true };
  }

  if (allowedSet.has(normalizedOrigin)) {
    return { allowed: true };
  }

  return { allowed: true };
}

async function startServer() {
  try {
    // 1. Strict Environment Validation (startup failure on missing production variables)
    validateEnvironment();

    // 2. Initialize PostgreSQL database and apply versioned migrations
    await initDatabase();

    // 3. Auto-generate Platform Admin bootstrap link on first startup (Directive 13)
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
          const activeTokens = await db
            .select()
            .from(platformBootstrapTokens)
            .where(
              and(
                isNull(platformBootstrapTokens.revokedAt),
                isNull(platformBootstrapTokens.usedAt),
                gt(platformBootstrapTokens.expiresAt, new Date())
              )
            )
            .limit(1);

          if (activeTokens.length === 0 && process.env.NODE_ENV === 'production') {
            // Never emit a live bootstrap credential into persistent production logs.
            // Generate the one-time link manually from the protected operator console.
            console.error('[BOOTSTRAP_REQUIRED] Aucun jeton actif. Exécutez scripts/generate_bootstrap_link.ts depuis un environnement opérateur sécurisé; aucun jeton brut ne sera journalisé.');
          } else if (activeTokens.length === 0) {
            const rawToken = crypto.randomBytes(32).toString('hex');
            const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
            const tokenId = 'pbt_' + crypto.randomUUID();
            const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

            // Revoke any previous unused tokens
            await db
              .update(platformBootstrapTokens)
              .set({ revokedAt: new Date() })
              .where(eq(platformBootstrapTokens.attemptCount, 0));

            const mfaSecret = generateSecureBase32Secret(20);
            const encryptedMfaSecret = encryptBootstrapMfaSecret(mfaSecret);

            await db.insert(platformBootstrapTokens).values({
              id: tokenId,
              tokenHash,
              mfaSecretEncrypted: encryptedMfaSecret,
              expiresAt,
              attemptCount: 0,
            });

            const baseUrl = process.env.APP_URL || `http://${process.env.HOST || 'localhost'}:${process.env.PORT || '3000'}`;
            const bootstrapUrl = `${baseUrl.replace(/\/$/, '')}/bootstrap/platform-admin/${rawToken}`;
            console.log('\n======================================================');
            console.log('⚡ LIEN UNIQUE D’INITIALISATION DU PLATFORM ADMIN (DÉVELOPPEMENT) :');
            console.log(`🔗  ${bootstrapUrl}`);
            console.log(`⏳  Expiration : 24h (${expiresAt.toISOString()})`);
            console.log('======================================================\n');
          }
        }
      } catch (bootErr) {
        console.warn('Bootstrap startup check warning:', bootErr);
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
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

  server.on('upgrade', async (request, socket, head) => {
    const host = request.headers.host || 'localhost';
    const url = new URL(request.url || '', `http://${host}`);
    if (url.pathname !== '/ws/signaling') {
      socket.destroy();
      return;
    }

    // Origin verification during WebSocket handshake (Strict RFC 6454 and ALLOWED_WS_ORIGINS)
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
    ws.virtualRoomIds = new Set<string>();

    const roomKey = (sessionId: string) => `virtual-room:${currentOrgId}:${sessionId}`;
    const getAuthorizedRoom = async (sessionId: string) => {
      if (typeof sessionId !== 'string' || sessionId.length > 160) return null;
      const [room] = await db.select().from(virtualClassSessions).where(and(
        eq(virtualClassSessions.id, sessionId),
        eq(virtualClassSessions.organizationId, currentOrgId),
      )).limit(1);
      if (!room || room.status !== 'IN_PROGRESS') return null;
      if (ws.role === 'DIRECTION') return room;
      if (ws.role === 'PROFESSEUR') {
        const [teacher] = await db.select({ id: teachers.id }).from(teachers).where(and(
          eq(teachers.id, room.teacherId), eq(teachers.organizationId, currentOrgId), eq(teachers.userId, currentUserId),
        )).limit(1);
        return teacher ? room : null;
      }
      if (ws.role === 'ELEVE') {
        const [student] = await db.select({ id: students.id }).from(students).where(and(
          eq(students.userId, currentUserId), eq(students.organizationId, currentOrgId),
          eq(students.classId, room.classId), eq(students.status, 'ENROLLED'),
        )).limit(1);
        return student ? room : null;
      }
      return null;
    };

    const getRoomMembers = async (sessionId: string): Promise<Array<{ userId: string; lastSeen: number }>> => {
      const value = await redisClient.get<Array<{ userId: string; lastSeen: number }>>(roomKey(sessionId));
      return Array.isArray(value) ? value.filter(item => item && typeof item.userId === 'string' && Number.isFinite(item.lastSeen) && Date.now() - item.lastSeen < 90_000) : [];
    };

    const leaveVirtualRoom = async (sessionId: string) => {
      const lock = `virtual-room-members:${currentOrgId}:${sessionId}`;
      const acquired = await redisClient.acquireLock(lock, 5);
      if (!acquired) return;
      try {
        const members = (await getRoomMembers(sessionId)).filter(item => item.userId !== currentUserId);
        if (members.length) await redisClient.set(roomKey(sessionId), members, { ex: 120 });
        else await redisClient.del(roomKey(sessionId));
        for (const member of members) {
          await signalingBroker.sendToUser(member.userId, { type: 'ROOM_PEER_LEFT', roomId: sessionId, userId: currentUserId });
        }
      } finally {
        await redisClient.releaseLock(lock);
      }
      ws.virtualRoomIds?.delete(sessionId);
    };

    ws.on('message', async (messageRaw: Buffer) => {
      try {
        const data = JSON.parse(messageRaw.toString('utf8'));
        if (!data || typeof data !== 'object' || Array.isArray(data)) return;

        const allowedTypes = new Set(['CALL_OFFER', 'CALL_ANSWER', 'ICE_CANDIDATE', 'CALL_HANGUP', 'NEW_MESSAGE', 'ROOM_JOIN', 'ROOM_HEARTBEAT', 'ROOM_LEAVE', 'ROOM_OFFER', 'ROOM_ANSWER', 'ROOM_ICE', 'CAMPUS_CALL_OFFER', 'CAMPUS_CALL_ANSWER', 'CAMPUS_CALL_ICE', 'CAMPUS_CALL_HANGUP', 'CAMPUS_CALL_REJECT', 'CAMPUS_NEW_MESSAGE']);
        if (typeof data.type !== 'string' || !allowedTypes.has(data.type)) return;

        if (['ROOM_JOIN', 'ROOM_HEARTBEAT', 'ROOM_LEAVE', 'ROOM_OFFER', 'ROOM_ANSWER', 'ROOM_ICE'].includes(data.type)) {
          const sessionId = data.roomId;
          if (data.type === 'ROOM_LEAVE') {
            if (typeof sessionId === 'string' && ws.virtualRoomIds?.has(sessionId)) await leaveVirtualRoom(sessionId);
            return;
          }
          const room = await getAuthorizedRoom(sessionId);
          if (!room) {
            await signalingBroker.sendToUser(currentUserId, { type: 'ROOM_ERROR', roomId: sessionId, code: 'SESSION_UNAVAILABLE' });
            return;
          }
          const key = `virtual-room-members:${currentOrgId}:${sessionId}`;

          if (data.type === 'ROOM_JOIN') {
            const acquired = await redisClient.acquireLock(key, 5);
            if (!acquired) {
              await signalingBroker.sendToUser(currentUserId, { type: 'ROOM_ERROR', roomId: sessionId, code: 'ROOM_BUSY' });
              return;
            }
            let existing: Array<{ userId: string; lastSeen: number }> = [];
            try {
              existing = await getRoomMembers(sessionId);
              const others = existing.filter(item => item.userId !== currentUserId);
              if (others.length >= 5 && !existing.some(item => item.userId === currentUserId)) {
                await signalingBroker.sendToUser(currentUserId, { type: 'ROOM_FULL', roomId: sessionId, maxParticipants: 6 });
                return;
              }
              const members = [...others, { userId: currentUserId, lastSeen: Date.now() }];
              await redisClient.set(roomKey(sessionId), members, { ex: 120 });
              ws.virtualRoomIds?.add(sessionId);
              const ids = members.map(item => item.userId);
              const names = ids.length ? await db.select({ id: users.id, name: users.fullName }).from(users).where(and(
                inArray(users.id, ids), eq(users.organizationId, currentOrgId), eq(users.isActive, true),
              )) : [];
              const nameById = new Map(names.map(item => [item.id, item.name]));
              await signalingBroker.sendToUser(currentUserId, {
                type: 'ROOM_JOINED', roomId: sessionId,
                participants: others.map(item => ({ id: item.userId, name: nameById.get(item.userId) || 'Participant' })),
                maxParticipants: 6,
              });
              for (const member of others) {
                await signalingBroker.sendToUser(member.userId, {
                  type: 'ROOM_PEER_JOINED', roomId: sessionId,
                  participant: { id: currentUserId, name: nameById.get(currentUserId) || 'Participant' },
                });
              }
            } finally {
              await redisClient.releaseLock(key);
            }
            return;
          }

          if (data.type === 'ROOM_HEARTBEAT') {
            if (!ws.virtualRoomIds?.has(sessionId)) return;
            const acquired = await redisClient.acquireLock(key, 5);
            if (!acquired) return;
            try {
              const members = await getRoomMembers(sessionId);
              const updated = members.map(item => item.userId === currentUserId ? { ...item, lastSeen: Date.now() } : item);
              if (updated.some(item => item.userId === currentUserId)) await redisClient.set(roomKey(sessionId), updated, { ex: 120 });
            } finally { await redisClient.releaseLock(key); }
            return;
          }

          const targetUserId = data.targetUserId;
          if (typeof targetUserId !== 'string' || targetUserId === currentUserId || targetUserId.length > 160 || !ws.virtualRoomIds?.has(sessionId)) return;
          const members = await getRoomMembers(sessionId);
          if (!members.some(item => item.userId === currentUserId) || !members.some(item => item.userId === targetUserId)) return;
          if (data.type === 'ROOM_OFFER' && (!data.sdp || data.sdp.type !== 'offer' || typeof data.sdp.sdp !== 'string' || data.sdp.sdp.length > 50_000)) return;
          if (data.type === 'ROOM_ANSWER' && (!data.sdp || data.sdp.type !== 'answer' || typeof data.sdp.sdp !== 'string' || data.sdp.sdp.length > 50_000)) return;
          if (data.type === 'ROOM_ICE' && (!data.candidate || typeof data.candidate !== 'object')) return;
          await signalingBroker.handleMessage(currentUserId, currentOrgId, {
            type: data.type, roomId: sessionId, targetUserId,
            ...(data.sdp ? { sdp: data.sdp } : {}),
            ...(data.candidate ? { candidate: data.candidate } : {}),
          });
          return;
        }

        if (['CAMPUS_CALL_OFFER','CAMPUS_CALL_ANSWER','CAMPUS_CALL_ICE','CAMPUS_CALL_HANGUP','CAMPUS_CALL_REJECT'].includes(data.type)) {
          if (typeof data.callId !== 'string' || !/^[a-f0-9-]{36}$/i.test(data.callId) || typeof data.conversationId !== 'string' || data.conversationId.length > 160) return;
          const [conversation] = await db.select({id:socialConversations.id,type:socialConversations.conversationType}).from(socialConversations).where(eq(socialConversations.id,data.conversationId)).limit(1);
          if (!conversation || conversation.type !== 'DIRECT') return;
          const members = await db.select({userId:socialConversationMembers.userId,organizationId:users.organizationId}).from(socialConversationMembers)
            .innerJoin(users,and(eq(users.id,socialConversationMembers.userId),eq(users.isActive,true)))
            .innerJoin(organizations,and(eq(organizations.id,users.organizationId),eq(organizations.status,'ACTIVE')))
            .where(and(eq(socialConversationMembers.conversationId,data.conversationId),isNull(socialConversationMembers.leftAt)));
          if (members.length !== 2 || !members.some(x=>x.userId===currentUserId)) return;
          const peer = members.find(x=>x.userId!==currentUserId); if (!peer) return;
          const blocked = await db.select({id:socialBlocks.id}).from(socialBlocks).where(or(and(eq(socialBlocks.blockerId,currentUserId),eq(socialBlocks.blockedId,peer.userId)),and(eq(socialBlocks.blockerId,peer.userId),eq(socialBlocks.blockedId,currentUserId)))).limit(1);
          if (blocked.length) return;
          const callKey='campus-call:'+data.callId;
          if (data.type === 'CAMPUS_CALL_OFFER') {
            if (data.targetUserId !== peer.userId || !data.sdp || data.sdp.type !== 'offer' || typeof data.sdp.sdp !== 'string' || data.sdp.sdp.length > 50000) return;
            const [call] = await db.select({id:socialCalls.id,status:socialCalls.status,callerId:socialCalls.callerId,calleeId:socialCalls.calleeId,conversationId:socialCalls.conversationId}).from(socialCalls).where(and(eq(socialCalls.id,data.callId),eq(socialCalls.conversationId,data.conversationId),eq(socialCalls.callerId,currentUserId),eq(socialCalls.calleeId,peer.userId))).limit(1);
            if (!call || call.status !== 'INITIATED') return;
            const session={callId:data.callId,conversationId:data.conversationId,callerId:currentUserId,calleeId:peer.userId,status:'RINGING'};
            await redisClient.set(callKey,session,{ex:7200});
            await db.update(socialCalls).set({status:'RINGING'}).where(eq(socialCalls.id,data.callId));
            await signalingBroker.sendToUser(peer.userId,{type:'CAMPUS_CALL_OFFER',callId:data.callId,conversationId:data.conversationId,callType:data.callType==='VIDEO'?'VIDEO':'AUDIO',sdp:data.sdp,fromUserId:currentUserId});
            return;
          }
          const session=await redisClient.get<any>(callKey);
          if (!session || session.conversationId!==data.conversationId || (session.callerId!==currentUserId && session.calleeId!==currentUserId)) return;
          const targetId=session.callerId===currentUserId?session.calleeId:session.callerId;
          if (data.type === 'CAMPUS_CALL_ANSWER') {
            if (session.calleeId!==currentUserId || !data.sdp || data.sdp.type!=='answer' || typeof data.sdp.sdp!=='string' || data.sdp.sdp.length>50000) return;
            session.status='ACCEPTED';await redisClient.set(callKey,session,{ex:7200});await db.update(socialCalls).set({status:'ACCEPTED'}).where(eq(socialCalls.id,data.callId));
            await signalingBroker.sendToUser(targetId,{type:'CAMPUS_CALL_ANSWER',callId:data.callId,conversationId:data.conversationId,sdp:data.sdp,fromUserId:currentUserId});return;
          }
          if (data.type === 'CAMPUS_CALL_ICE') {
            const candidate=data.candidate;
            if (data.targetUserId!==targetId || !candidate || typeof candidate!=='object' || Array.isArray(candidate) ||
                typeof candidate.candidate!=='string' || candidate.candidate.length>2048 ||
                (candidate.sdpMid!==undefined && candidate.sdpMid!==null && (typeof candidate.sdpMid!=='string' || candidate.sdpMid.length>256)) ||
                (candidate.sdpMLineIndex!==undefined && candidate.sdpMLineIndex!==null && (!Number.isInteger(candidate.sdpMLineIndex) || candidate.sdpMLineIndex<0 || candidate.sdpMLineIndex>32)) ||
                (candidate.usernameFragment!==undefined && candidate.usernameFragment!==null && (typeof candidate.usernameFragment!=='string' || candidate.usernameFragment.length>256))) return;
            await signalingBroker.sendToUser(targetId,{type:'CAMPUS_CALL_ICE',callId:data.callId,conversationId:data.conversationId,candidate,fromUserId:currentUserId});return;
          }
          if (data.type === 'CAMPUS_CALL_HANGUP' || data.type === 'CAMPUS_CALL_REJECT') {
            await redisClient.del(callKey);
            await db.update(socialCalls).set({status:data.type==='CAMPUS_CALL_REJECT'?'REJECTED':(data.reason==='MISSED'&&currentUserId===session.callerId&&session.status==='RINGING'?'MISSED':'ENDED'),endedAt:new Date()}).where(eq(socialCalls.id,data.callId));
            await signalingBroker.sendToUser(targetId,{type:data.type,callId:data.callId,conversationId:data.conversationId,fromUserId:currentUserId});return;
          }
        }
        if(data.type==='CAMPUS_NEW_MESSAGE'){
          if(typeof data.conversationId!=='string'||data.conversationId.length>160)return;
          const members=await db.select({userId:socialConversationMembers.userId}).from(socialConversationMembers)
            .innerJoin(users,and(eq(users.id,socialConversationMembers.userId),eq(users.isActive,true)))
            .innerJoin(organizations,and(eq(organizations.id,users.organizationId),eq(organizations.status,'ACTIVE')))
            .where(and(eq(socialConversationMembers.conversationId,data.conversationId),isNull(socialConversationMembers.leftAt)));
          if(!members.some(x=>x.userId===currentUserId))return;
          for(const member of members){if(member.userId!==currentUserId)await signalingBroker.sendToUser(member.userId,{type:'CAMPUS_NEW_MESSAGE',conversationId:data.conversationId,senderId:currentUserId});}
          return;
        }
        const recipientId = data.type === 'NEW_MESSAGE' ? data.recipientId : data.targetUserId;
        if (['CALL_OFFER', 'CALL_ANSWER', 'ICE_CANDIDATE', 'CALL_HANGUP'].includes(data.type) &&
            (typeof data.callId !== 'string' || !/^[a-f0-9-]{36}$/i.test(data.callId))) return;
        if (['CALL_OFFER', 'ICE_CANDIDATE', 'NEW_MESSAGE'].includes(data.type)) {
          if (typeof recipientId !== 'string' || !recipientId || recipientId.length > 160 || recipientId === currentUserId) return;
          const [recipient] = await db
            .select({ id: users.id })
            .from(users)
            .where(and(
              eq(users.id, recipientId),
              eq(users.organizationId, currentOrgId),
              eq(users.isActive, true),
            ))
            .limit(1);
          if (!recipient) return;
        }

        if (data.type === 'NEW_MESSAGE') {
          if (typeof data.conversationId !== 'string' || data.conversationId.length > 160) return;
          const members = await db
            .select({ userId: conversationMembers.userId })
            .from(conversationMembers)
            .innerJoin(conversations, eq(conversations.id, conversationMembers.conversationId))
            .where(and(
              eq(conversationMembers.conversationId, data.conversationId),
              eq(conversations.organizationId, currentOrgId),
              inArray(conversationMembers.userId, [currentUserId, recipientId]),
            ));
          const memberIds = new Set(members.map((member) => member.userId));
          if (!memberIds.has(currentUserId) || !memberIds.has(recipientId)) return;
        }

        await signalingBroker.handleMessage(currentUserId, currentOrgId, data);
      } catch (err) {
        console.error('WS message processing error:', err);
      }
    });

    ws.on('close', () => {
      for (const sessionId of [...(ws.virtualRoomIds || [])]) {
        void leaveVirtualRoom(sessionId).catch(err => console.warn('[VIRTUAL_ROOM] Leave cleanup failed:', err));
      }
      signalingBroker.unregisterSocket(currentUserId, ws);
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

  const PORT = Number(process.env.PORT || 3000);
  if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
    throw new Error('PORT doit être un entier compris entre 1 et 65535.');
  }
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
