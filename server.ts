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
import { apiRouter, processPendingMessagingAttachmentDeletions, processExpiredMessagingStatuses } from './src/server/routes.ts';
import { verifySessionToken, setCsrfCookie, csrfProtection } from './src/server/auth.ts';
import { users, organizations, sessions, conversations, conversationMembers, platformIdentities, platformBootstrapTokens, platformSystemSettings, virtualClassSessions, students, teachers, courses, teacherAssignments, classSubjects, personnel, personnelPermissions, calls, callParticipants, messagingAttachments, messagingAttachmentDeletionJobs, notifications, messagingPushSubscriptions } from './src/db/schema.ts';
import { eq, count, isNull, and, gt, inArray, or, desc, lt, sql } from 'drizzle-orm';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { validateEnvironment } from './src/server/env.ts';
import { SignalingBroker, type AuthenticatedSocket } from './src/server/signaling.ts';
import { authorizeMessageRelay } from './src/server/authorization.ts';
import { redisClient } from './src/server/redis.ts';
import { createRedisRateLimitStore } from './src/server/rate-limit-store.ts';
import { generateSecureBase32Secret } from './src/utils/totp.ts';
import { encryptBootstrapMfaSecret } from './src/server/crypto.ts';
import { isWebPushConfigured, sendWebPush } from './src/server/messaging-push.ts';
import { canStudentAccessVirtualClassRoom } from './src/server/virtual-class-workflow.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function isValidIceCandidate(candidate: any): boolean {
  return Boolean(candidate && typeof candidate === 'object' && !Array.isArray(candidate) &&
    typeof candidate.candidate === 'string' && candidate.candidate.length <= 4096 &&
    (candidate.sdpMid === undefined || candidate.sdpMid === null ||
      (typeof candidate.sdpMid === 'string' && candidate.sdpMid.length <= 256)) &&
    (candidate.sdpMLineIndex === undefined || candidate.sdpMLineIndex === null ||
      (Number.isInteger(candidate.sdpMLineIndex) && candidate.sdpMLineIndex >= 0 && candidate.sdpMLineIndex <= 65535)));
}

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

async function sendServerMessagingPush(
  organizationId: string,
  targets: Array<{ userId: string; notificationId: string; title: string; body: string; link: string }>,
): Promise<void> {
  if (!targets.length || !isWebPushConfigured()) return;
  try {
    const byUser = new Map(targets.map((target) => [target.userId, target]));
    const subscriptions = await db.select({
      id: messagingPushSubscriptions.id,
      userId: messagingPushSubscriptions.userId,
      endpoint: messagingPushSubscriptions.endpoint,
      p256dh: messagingPushSubscriptions.p256dh,
      auth: messagingPushSubscriptions.auth,
    }).from(messagingPushSubscriptions).where(and(
      eq(messagingPushSubscriptions.organizationId, organizationId),
      inArray(messagingPushSubscriptions.userId, [...byUser.keys()]),
    ));
    const deliveries = await Promise.all(subscriptions.map(async (subscription) => {
      const target = byUser.get(subscription.userId);
      if (!target) return { id: subscription.id, result: 'failed' as const };
      return { id: subscription.id, result: await sendWebPush(subscription, {
        id: target.notificationId, title: target.title, body: target.body, link: target.link,
      }) };
    }));
    const expired = deliveries.filter((item) => item.result === 'expired').map((item) => item.id);
    if (expired.length) await db.delete(messagingPushSubscriptions).where(inArray(messagingPushSubscriptions.id, expired));
  } catch (error: any) {
    console.warn('[MESSAGING_PUSH] Signaling delivery failed:', error?.name || 'UnknownError');
  }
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
    store: createRedisRateLimitStore('api-general'),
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
    store: createRedisRateLimitStore('api-auth'),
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

    // Start the durable attachment-deletion worker only after migrations and
    // database initialization have completed. Claims recover after process crashes.
    void processPendingMessagingAttachmentDeletions().catch((error: any) => {
      console.error('[MESSAGING_ATTACHMENT_CLEANUP_WORKER]', error?.name || 'UnknownError');
    });
    const messagingAttachmentCleanupTimer = setInterval(() => {
      void processPendingMessagingAttachmentDeletions().catch((error: any) => {
        console.error('[MESSAGING_ATTACHMENT_CLEANUP_WORKER]', error?.name || 'UnknownError');
      });
    }, 30_000);
    messagingAttachmentCleanupTimer.unref?.();

    // Expire personal E2EE statuses and remove their encrypted media independently of inbox traffic.
    void processExpiredMessagingStatuses().catch((error: any) => {
      console.error('[MESSAGING_STATUS_EXPIRY_WORKER]', error?.name || 'UnknownError');
    });
    const messagingStatusExpiryTimer = setInterval(() => {
      void processExpiredMessagingStatuses().catch((error: any) => {
        console.error('[MESSAGING_STATUS_EXPIRY_WORKER]', error?.name || 'UnknownError');
      });
    }, 60_000);
    messagingStatusExpiryTimer.unref?.();

    // Remove abandoned, unattached messaging uploads after 24 hours.
    const cleanupExpiredMessagingUploads = async () => {
      const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const expired = await db.select({
        id: messagingAttachments.id,
        organizationId: messagingAttachments.organizationId,
        storageUrl: messagingAttachments.storageUrl,
        storageType: messagingAttachments.storageType,
      }).from(messagingAttachments).where(and(
        isNull(messagingAttachments.messageId),
        lt(messagingAttachments.createdAt, cutoff),
      )).limit(200);
      let removed = 0;
      for (const attachment of expired) {
        try {
          const wasRemoved = await db.transaction(async (tx) => {
            await tx.execute(sql`SELECT id FROM messaging_attachments
              WHERE id = ${attachment.id}
                AND organization_id = ${attachment.organizationId}
                AND message_id IS NULL
                AND created_at < ${cutoff}
              FOR UPDATE`);
            const [pending] = await tx.select({
              id: messagingAttachments.id,
              organizationId: messagingAttachments.organizationId,
              storageUrl: messagingAttachments.storageUrl,
              storageType: messagingAttachments.storageType,
            }).from(messagingAttachments).where(and(
              eq(messagingAttachments.id, attachment.id),
              eq(messagingAttachments.organizationId, attachment.organizationId),
              isNull(messagingAttachments.messageId),
              lt(messagingAttachments.createdAt, cutoff),
            )).limit(1);
            if (!pending) return false;
            // Persist cleanup intent in the same transaction as metadata removal.
            // External storage deletion is handled by the retryable outbox worker.
            await tx.insert(messagingAttachmentDeletionJobs).values({
              id: 'madel_' + crypto.randomUUID(),
              organizationId: pending.organizationId,
              storageUrl: pending.storageUrl,
              storageType: pending.storageType,
            });
            const [deleted] = await tx.delete(messagingAttachments).where(and(
              eq(messagingAttachments.id, pending.id),
              eq(messagingAttachments.organizationId, pending.organizationId),
              isNull(messagingAttachments.messageId),
            )).returning({ id: messagingAttachments.id });
            return Boolean(deleted);
          });
          if (wasRemoved) removed += 1;
        } catch (error: any) {
          console.warn('[MESSAGING_UPLOAD_CLEANUP] Failed to remove expired upload:', {
            attachmentId: attachment.id,
            errorName: error?.name || 'UnknownError',
          });
        }
      }
      if (removed > 0) console.info('[MESSAGING_UPLOAD_CLEANUP] Removed expired unattached uploads:', removed);
    };
    void cleanupExpiredMessagingUploads().catch((error) => console.warn('[MESSAGING_UPLOAD_CLEANUP] Initial cleanup failed:', error));
    const messagingUploadCleanupTimer = setInterval(() => {
      void cleanupExpiredMessagingUploads().catch((error) => console.warn('[MESSAGING_UPLOAD_CLEANUP] Scheduled cleanup failed:', error));
    }, 6 * 60 * 60 * 1000);
    messagingUploadCleanupTimer.unref?.();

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
        authWs.sessionTokenHash = tokenHash;
        authWs.isAlive = true;
        authWs.messagingCallIds = new Set<string>();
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
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    const heartbeatTimer = setInterval(() => {
      if (ws.readyState !== WebSocket.OPEN) return;
      if (ws.isAlive === false) {
        ws.terminate();
        return;
      }
      ws.isAlive = false;
      ws.ping();
    }, 30000);
    heartbeatTimer.unref?.();
    let sessionValidationInFlight = false;
    const sessionValidationTimer = setInterval(async () => {
      if (sessionValidationInFlight || ws.readyState !== WebSocket.OPEN) return;
      sessionValidationInFlight = true;
      try {
        if (!ws.sessionTokenHash) { ws.close(4001, 'Session unavailable'); return; }
        const [activeSession] = await db.select({
          isRevoked: sessions.isRevoked,
          expiresAt: sessions.expiresAt,
          userId: sessions.userId,
          organizationId: sessions.organizationId,
        }).from(sessions).where(eq(sessions.tokenHash, ws.sessionTokenHash)).limit(1);
        if (!activeSession || activeSession.isRevoked || new Date(activeSession.expiresAt).getTime() <= Date.now() ||
            activeSession.userId !== currentUserId || activeSession.organizationId !== currentOrgId) {
          ws.close(4001, 'Session revoked');
          return;
        }
        const [activeUser] = await db.select({ isActive: users.isActive, organizationId: users.organizationId }).from(users)
          .where(eq(users.id, currentUserId)).limit(1);
        if (!activeUser?.isActive || activeUser.organizationId !== currentOrgId) ws.close(4003, 'Account unavailable');
      } catch (error) {
        console.warn('[SIGNALING_SESSION_CHECK] Session validation failed:', error);
        ws.close(1011, 'Session validation failed');
      } finally {
        sessionValidationInFlight = false;
      }
    }, 30000);
    sessionValidationTimer.unref?.();
    signalingBroker.registerSocket(currentUserId, ws);
    void (async () => {
      const pending = await redisClient.get<any>(`pending-call:${currentUserId}`);
      if (!pending || pending.type !== 'CALL_OFFER' || typeof pending.callId !== 'string') return;
      const session = await redisClient.get<any>(`call:${pending.callId}`);
      if (!session) return;
      if (session.status !== 'INITIATED' || session.receiverId !== currentUserId || session.organizationId !== currentOrgId) {
        await redisClient.del(`pending-call:${currentUserId}`);
        return;
      }
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(pending));
    })().catch((error: any) => console.warn('[SIGNALING] Pending call replay failed:', error?.name || 'UnknownError'));
    ws.virtualRoomIds = new Set<string>();
    ws.messagingCallIds = new Set<string>();

    const leaveMessagingCall = async (callId: string, onlyIfLastSocket = false) => {
      if (!ws.messagingCallIds?.has(callId)) return;
      ws.messagingCallIds.delete(callId);
      if (onlyIfLastSocket && signalingBroker.hasOtherSocketInMessagingCall(currentUserId, callId, ws)) return;
      const [call] = await db.select({ id: calls.id, conversationId: calls.conversationId }).from(calls)
        .where(and(eq(calls.id, callId), eq(calls.organizationId, currentOrgId))).limit(1);
      if (!call) return;
      await db.update(callParticipants).set({ status: 'LEFT' }).where(and(eq(callParticipants.callId, callId), eq(callParticipants.userId, currentUserId), eq(callParticipants.status, 'CONNECTED')));
      const active = await db.select({ userId: callParticipants.userId }).from(callParticipants)
        .innerJoin(users, and(eq(users.id, callParticipants.userId), eq(users.isActive, true)))
        .where(and(eq(callParticipants.callId, callId), eq(callParticipants.status, 'CONNECTED')));
      await Promise.allSettled(active.map((participant) => signalingBroker.sendToUser(participant.userId, { type: 'MSG_CALL_PEER_LEFT', callId, userId: currentUserId })));
      if (!active.length) await db.update(calls).set({ status: 'ENDED', endedAt: new Date() }).where(eq(calls.id, callId));
    };


    const roomKey = (sessionId: string) => `virtual-room:${currentOrgId}:${sessionId}`;
    const getAuthorizedRoom = async (sessionId: string) => {
      if (typeof sessionId !== 'string' || sessionId.length > 160) return null;
      const [room] = await db.select().from(virtualClassSessions).where(and(
        eq(virtualClassSessions.id, sessionId),
        eq(virtualClassSessions.organizationId, currentOrgId),
      )).limit(1);
      if (!room || room.status !== 'IN_PROGRESS') return null;
      const [course] = await db.select({
        classId: courses.classId,
        subjectId: courses.subjectId,
        teacherId: courses.teacherId,
        status: courses.status,
      }).from(courses).where(and(
        eq(courses.id, room.courseId),
        eq(courses.organizationId, currentOrgId),
      )).limit(1);
      if (!course || course.classId !== room.classId) return null;

      if (ws.role === 'DIRECTION') {
        const profiles = await db.select({ id: personnel.id }).from(personnel).where(and(
          eq(personnel.organizationId, currentOrgId), eq(personnel.userId, currentUserId), eq(personnel.status, 'ACTIVE'),
        ));
        if (profiles.length !== 1) return null;
        const grants = await db.select({ id: personnelPermissions.id }).from(personnelPermissions).where(and(
          eq(personnelPermissions.organizationId, currentOrgId),
          eq(personnelPermissions.personnelId, profiles[0].id),
          eq(personnelPermissions.permission, 'academic.courses.manage'),
          isNull(personnelPermissions.revokedAt),
          or(isNull(personnelPermissions.expiresAt), gt(personnelPermissions.expiresAt, new Date())),
        )).limit(1);
        return grants.length ? room : null;
      }
      if (ws.role === 'PROFESSEUR') {
        const [teacher] = await db.select({ id: teachers.id }).from(teachers).where(and(
          eq(teachers.id, room.teacherId), eq(teachers.organizationId, currentOrgId), eq(teachers.userId, currentUserId),
        )).limit(1);
        if (!teacher || course.teacherId !== teacher.id) return null;
        const [assignment] = await db.select({ teacherId: teacherAssignments.teacherId }).from(teacherAssignments)
          .innerJoin(classSubjects, and(
            eq(classSubjects.organizationId, teacherAssignments.organizationId),
            eq(classSubjects.classId, teacherAssignments.classId),
            eq(classSubjects.subjectId, teacherAssignments.subjectId),
          ))
          .where(and(
            eq(teacherAssignments.organizationId, currentOrgId),
            eq(teacherAssignments.classId, course.classId),
            eq(teacherAssignments.subjectId, course.subjectId),
          ))
          .orderBy(desc(teacherAssignments.createdAt), desc(teacherAssignments.id))
          .limit(1);
        return assignment?.teacherId === teacher.id ? room : null;
      }
      if (ws.role === 'ELEVE') {
        const [student] = await db.select({ classId: students.classId, status: students.status }).from(students).where(and(
          eq(students.userId, currentUserId), eq(students.organizationId, currentOrgId),
          eq(students.classId, room.classId), eq(students.status, 'ENROLLED'),
        )).limit(1);
        return canStudentAccessVirtualClassRoom(
          course.status, course.classId, room.classId, student?.status, student?.classId,
        ) ? room : null;
      }
      return null;
    };

    const getRoomMembers = async (sessionId: string): Promise<Array<{ userId: string; lastSeen: number }>> => {
      const value = await redisClient.get<Array<{ userId: string; lastSeen: number }>>(roomKey(sessionId));
      return Array.isArray(value) ? value.filter(item => item && typeof item.userId === 'string' && Number.isFinite(item.lastSeen) && Date.now() - item.lastSeen < 90_000) : [];
    };

    const leaveVirtualRoom = async (sessionId: string) => {
      const lock = `virtual-room-members:${currentOrgId}:${sessionId}`;
      const lockToken = await redisClient.acquireLock(lock, 15);
      if (!lockToken) return;
      try {
        const members = (await getRoomMembers(sessionId)).filter(item => item.userId !== currentUserId);
        if (members.length) await redisClient.set(roomKey(sessionId), members, { ex: 120 });
        else await redisClient.del(roomKey(sessionId));
        for (const member of members) {
          await signalingBroker.sendToUser(member.userId, { type: 'ROOM_PEER_LEFT', roomId: sessionId, userId: currentUserId });
        }
      } finally {
        await redisClient.releaseLock(lock, lockToken);
      }
      ws.virtualRoomIds?.delete(sessionId);
    };

    let signalingTokens = 180;
    let signalingTokenUpdatedAt = Date.now();
    let signalingRateLimitStrikes = 0;
    ws.on('message', async (messageRaw: Buffer) => {
      const now = Date.now();
      signalingTokens = Math.min(180, signalingTokens + ((now - signalingTokenUpdatedAt) / 1000) * 6);
      signalingTokenUpdatedAt = now;
      if (signalingTokens < 1) {
        signalingRateLimitStrikes += 1;
        if (signalingRateLimitStrikes >= 20) ws.close(1008, 'Signaling rate limit');
        return;
      }
      signalingTokens -= 1;
      signalingRateLimitStrikes = Math.max(0, signalingRateLimitStrikes - 1);
      try {
        const data = JSON.parse(messageRaw.toString('utf8'));
        if (!data || typeof data !== 'object' || Array.isArray(data)) return;

        const allowedTypes = new Set(['CALL_OFFER', 'CALL_ANSWER', 'ICE_CANDIDATE', 'CALL_HANGUP', 'NEW_MESSAGE', 'ROOM_JOIN', 'ROOM_HEARTBEAT', 'ROOM_LEAVE', 'ROOM_OFFER', 'ROOM_ANSWER', 'ROOM_ICE', 'CAMPUS_CALL_OFFER', 'CAMPUS_CALL_ANSWER', 'CAMPUS_CALL_ICE', 'CAMPUS_CALL_HANGUP', 'CAMPUS_CALL_REJECT', 'CAMPUS_NEW_MESSAGE', 'MSG_CALL_JOIN', 'MSG_CALL_LEAVE', 'MSG_CALL_OFFER', 'MSG_CALL_ANSWER', 'MSG_CALL_ICE', 'MSG_CALL_KICK']);
        if (typeof data.type !== 'string' || !allowedTypes.has(data.type)) return;

        if (['MSG_CALL_JOIN', 'MSG_CALL_LEAVE', 'MSG_CALL_OFFER', 'MSG_CALL_ANSWER', 'MSG_CALL_ICE', 'MSG_CALL_KICK'].includes(data.type)) {
          if (data.type === 'MSG_CALL_JOIN') {
            const conversationId = data.conversationId;
            if (typeof conversationId !== 'string' || conversationId.length > 160 || !['AUDIO', 'VIDEO'].includes(data.callType)) return;
            const [membership] = await db.select({ id: conversationMembers.id }).from(conversationMembers)
              .innerJoin(conversations, eq(conversations.id, conversationMembers.conversationId))
              .where(and(eq(conversationMembers.conversationId, conversationId), eq(conversationMembers.userId, currentUserId), eq(conversations.organizationId, currentOrgId), eq(conversations.isGroup, true), isNull(conversationMembers.removedAt))).limit(1);
            if (!membership) { await signalingBroker.sendToUser(currentUserId, { type: 'MSG_CALL_ERROR', code: 'GROUP_ACCESS_DENIED' }); return; }
            const lock = `messaging-call:${currentOrgId}:${conversationId}`;
            const lockToken = await redisClient.acquireLock(lock, 30);
            if (!lockToken) { await signalingBroker.sendToUser(currentUserId, { type: 'MSG_CALL_ERROR', code: 'CALL_BUSY' }); return; }
            try {
              let [call] = await db.select().from(calls).where(and(eq(calls.organizationId, currentOrgId), eq(calls.conversationId, conversationId), inArray(calls.status, ['INITIATED', 'ACCEPTED']))).orderBy(desc(calls.startedAt)).limit(1);
              if (call) {
                const connected = await db.select({ id: callParticipants.id }).from(callParticipants)
                  .innerJoin(users, and(eq(users.id, callParticipants.userId), eq(users.organizationId, currentOrgId), eq(users.isActive, true)))
                  .where(and(eq(callParticipants.callId, call.id), eq(callParticipants.status, 'CONNECTED')));
                if (!connected.length) {
                  await db.update(callParticipants).set({ status: 'LEFT' }).where(and(eq(callParticipants.callId, call.id), eq(callParticipants.status, 'CONNECTED')));
                  await db.update(calls).set({ status: 'ENDED', endedAt: new Date() }).where(eq(calls.id, call.id));
                  call = undefined;
                }
              }
              const isNewGroupCall = !call;
              if (call && call.callType !== data.callType) { await signalingBroker.sendToUser(currentUserId, { type: 'MSG_CALL_ERROR', code: 'CALL_TYPE_MISMATCH' }); return; }
              if (!call) {
                const id = crypto.randomUUID();
                await db.insert(calls).values({ id, organizationId: currentOrgId, conversationId, callerId: currentUserId, callType: data.callType, status: 'INITIATED' });
                [call] = await db.select().from(calls).where(eq(calls.id, id)).limit(1);
              }
              const [existing] = await db.select({ id: callParticipants.id, status: callParticipants.status }).from(callParticipants).where(and(eq(callParticipants.callId, call.id), eq(callParticipants.userId, currentUserId))).limit(1);
              const active = await db.select({ userId: callParticipants.userId }).from(callParticipants)
                .innerJoin(users, and(eq(users.id, callParticipants.userId), eq(users.organizationId, currentOrgId), eq(users.isActive, true)))
                .where(and(eq(callParticipants.callId, call.id), eq(callParticipants.status, 'CONNECTED')));
              if ((!existing || existing.status !== 'CONNECTED') && active.length >= 6) { await signalingBroker.sendToUser(currentUserId, { type: 'MSG_CALL_ERROR', code: 'CALL_FULL', maxParticipants: 6 }); return; }
              if (existing) await db.update(callParticipants).set({ status: 'CONNECTED', joinedAt: new Date() }).where(eq(callParticipants.id, existing.id));
              else await db.insert(callParticipants).values({ id: crypto.randomUUID(), callId: call.id, userId: currentUserId, status: 'CONNECTED' });
              ws.messagingCallIds?.add(call.id);
              await db.update(calls).set({ status: 'ACCEPTED' }).where(eq(calls.id, call.id));
              const participants = await db.select({ id: users.id, name: users.fullName }).from(callParticipants)
                .innerJoin(users, eq(users.id, callParticipants.userId))
                .where(and(eq(callParticipants.callId, call.id), eq(callParticipants.status, 'CONNECTED'), eq(users.organizationId, currentOrgId), eq(users.isActive, true)));
              const peers = participants.filter(item => item.id !== currentUserId);
              if (isNewGroupCall) {
                const groupMembers = await db.select({ userId: conversationMembers.userId }).from(conversationMembers)
                  .innerJoin(users, and(eq(users.id, conversationMembers.userId), eq(users.organizationId, currentOrgId), eq(users.isActive, true)))
                  .where(and(eq(conversationMembers.conversationId, conversationId), isNull(conversationMembers.removedAt)));
                const invited = groupMembers.filter(member => member.userId !== currentUserId);
                if (invited.length) {
                  const callAt = new Date().toISOString();
                  const callerName = participants.find(item => item.id === currentUserId)?.name || 'Un membre';
                  const callLink = '/messagerie?conversation=' + encodeURIComponent(conversationId) + '&groupCall=' + String(data.callType).toLowerCase() + '&callAt=' + encodeURIComponent(callAt);
                  try {
                    const notificationRows = invited.map(({ userId }) => ({
                      id: 'ntf_' + crypto.randomUUID(), organizationId: currentOrgId, userId, type: 'MESSAGE',
                      title: 'Appel de groupe entrant', body: callerName + ' a démarré un appel de groupe.',
                      link: callLink, isRead: false,
                    }));
                    await db.insert(notifications).values(notificationRows);
                    void sendServerMessagingPush(currentOrgId, notificationRows.map((notification) => ({
                      userId: notification.userId,
                      notificationId: notification.id,
                      title: notification.title,
                      body: 'Un membre vous invite à rejoindre un appel de groupe.',
                      link: notification.link,
                    })));
                    await Promise.allSettled(invited.map((member, index) => signalingBroker.sendToUser(member.userId, {
                      type: 'GROUP_CALL_INVITE',
                      notificationId: notificationRows[index].id,
                      callId: call.id,
                      conversationId,
                      callType: data.callType,
                      title: 'Appel de groupe entrant',
                      body: callerName + ' a démarré un appel de groupe.',
                      link: callLink,
                      createdAt: callAt,
                    })));
                  } catch (notificationError: any) {
                    console.warn('[MESSAGING_GROUP_CALL] Unable to persist or broadcast incoming call notifications:', notificationError?.name || 'UnknownError');
                  }
                }
              }
              await signalingBroker.sendToUser(currentUserId, { type: 'MSG_CALL_JOINED', callId: call.id, conversationId, callType: call.callType, participants: peers });
              for (const peer of peers) await signalingBroker.sendToUser(peer.id, { type: 'MSG_CALL_PEER_JOINED', callId: call.id, participant: { id: currentUserId, name: participants.find(item => item.id === currentUserId)?.name || 'Un membre' } });
            } finally { await redisClient.releaseLock(lock, lockToken); }
            return;
          }

          const callId = data.callId;
          if (typeof callId !== 'string' || !ws.messagingCallIds?.has(callId)) return;
          const [call] = await db.select().from(calls).where(and(eq(calls.id, callId), eq(calls.organizationId, currentOrgId), inArray(calls.status, ['INITIATED', 'ACCEPTED']))).limit(1);
          if (!call) return;
          if (data.type === 'MSG_CALL_LEAVE') { await leaveMessagingCall(callId, true); return; }
          if (data.type === 'MSG_CALL_KICK') {
            const targetUserId = data.targetUserId;
            if (typeof targetUserId !== 'string' || targetUserId.length > 160 || targetUserId === currentUserId) return;
            const [admin] = await db.select({ role: conversationMembers.memberRole, creator: conversations.createdBy }).from(conversationMembers)
              .innerJoin(conversations, eq(conversations.id, conversationMembers.conversationId))
              .where(and(eq(conversationMembers.conversationId, call.conversationId), eq(conversationMembers.userId, currentUserId), eq(conversations.organizationId, currentOrgId), isNull(conversationMembers.removedAt))).limit(1);
            if (!admin || (admin.role !== 'ADMIN' && admin.creator !== currentUserId)) return;
            const [target] = await db.select({ id: callParticipants.id }).from(callParticipants)
              .innerJoin(users, and(eq(users.id, callParticipants.userId), eq(users.organizationId, currentOrgId), eq(users.isActive, true)))
              .where(and(eq(callParticipants.callId, callId), eq(callParticipants.userId, targetUserId), eq(callParticipants.status, 'CONNECTED'))).limit(1);
            if (!target) return;
            await db.update(callParticipants).set({ status: 'LEFT' }).where(eq(callParticipants.id, target.id));
            signalingBroker.removeMessagingCallFromUser(targetUserId, callId);
            await signalingBroker.sendToUser(targetUserId, { type: 'MSG_CALL_KICKED', callId, by: currentUserId });
            const peers = await db.select({ userId: callParticipants.userId }).from(callParticipants)
              .innerJoin(users, and(eq(users.id, callParticipants.userId), eq(users.organizationId, currentOrgId), eq(users.isActive, true)))
              .where(and(eq(callParticipants.callId, callId), eq(callParticipants.status, 'CONNECTED')));
            await Promise.allSettled(peers.map((peer) => signalingBroker.sendToUser(peer.userId, { type: 'MSG_CALL_PEER_LEFT', callId, userId: targetUserId })));
            if (!peers.length) await db.update(calls).set({ status: 'ENDED', endedAt: new Date() }).where(and(eq(calls.id, callId), eq(calls.organizationId, currentOrgId)));
            return;
          }
          if (!['MSG_CALL_OFFER', 'MSG_CALL_ANSWER', 'MSG_CALL_ICE'].includes(data.type)) return;
          const targetUserId = data.targetUserId;
          if (typeof targetUserId !== 'string' || targetUserId.length > 160 || targetUserId === currentUserId) return;
          const pair = await db.select({ userId: callParticipants.userId }).from(callParticipants).where(and(eq(callParticipants.callId, callId), eq(callParticipants.status, 'CONNECTED'), inArray(callParticipants.userId, [currentUserId, targetUserId])));
          const pairIds = new Set(pair.map(item => item.userId));
          if (!pairIds.has(currentUserId) || !pairIds.has(targetUserId)) return;
          if (data.type === 'MSG_CALL_OFFER' && (!data.sdp || data.sdp.type !== 'offer' || typeof data.sdp.sdp !== 'string' || data.sdp.sdp.length > 50000)) return;
          if (data.type === 'MSG_CALL_ANSWER' && (!data.sdp || data.sdp.type !== 'answer' || typeof data.sdp.sdp !== 'string' || data.sdp.sdp.length > 50000)) return;
          if (data.type === 'MSG_CALL_ICE') {
            const candidate = data.candidate;
            if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate) ||
                typeof candidate.candidate !== 'string' || candidate.candidate.length > 4096 ||
                (candidate.sdpMid !== undefined && candidate.sdpMid !== null && (typeof candidate.sdpMid !== 'string' || candidate.sdpMid.length > 256)) ||
                (candidate.sdpMLineIndex !== undefined && candidate.sdpMLineIndex !== null && (!Number.isInteger(candidate.sdpMLineIndex) || candidate.sdpMLineIndex < 0 || candidate.sdpMLineIndex > 65535))) return;
          }
          await signalingBroker.sendToUser(targetUserId, { ...data, fromUserId: currentUserId });
          return;
        }

        if (['ROOM_JOIN', 'ROOM_HEARTBEAT', 'ROOM_LEAVE', 'ROOM_OFFER', 'ROOM_ANSWER', 'ROOM_ICE'].includes(data.type)) {
          const sessionId = data.roomId;
          if (data.type === 'ROOM_LEAVE') {
            if (typeof sessionId === 'string' && ws.virtualRoomIds?.has(sessionId)) await leaveVirtualRoom(sessionId);
            return;
          }
          const room = await getAuthorizedRoom(sessionId);
          if (!room) {
            // Revoke stale room membership immediately when enrollment, assignment,
            // course publication, or another authorization condition changes.
            if (ws.virtualRoomIds?.has(sessionId)) await leaveVirtualRoom(sessionId);
            await signalingBroker.sendToUser(currentUserId, { type: 'ROOM_ERROR', roomId: sessionId, code: 'SESSION_UNAVAILABLE' });
            return;
          }
          const key = `virtual-room-members:${currentOrgId}:${sessionId}`;

          if (data.type === 'ROOM_JOIN') {
            const lockToken = await redisClient.acquireLock(key, 15);
            if (!lockToken) {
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
              await redisClient.releaseLock(key, lockToken);
            }
            return;
          }

          if (data.type === 'ROOM_HEARTBEAT') {
            if (!ws.virtualRoomIds?.has(sessionId)) return;
            const lockToken = await redisClient.acquireLock(key, 5);
            if (!lockToken) return;
            try {
              const members = await getRoomMembers(sessionId);
              const updated = members.map(item => item.userId === currentUserId ? { ...item, lastSeen: Date.now() } : item);
              if (updated.some(item => item.userId === currentUserId)) await redisClient.set(roomKey(sessionId), updated, { ex: 120 });
            } finally { await redisClient.releaseLock(key, lockToken); }
            return;
          }

          const targetUserId = data.targetUserId;
          if (typeof targetUserId !== 'string' || targetUserId === currentUserId || targetUserId.length > 160 || !ws.virtualRoomIds?.has(sessionId)) return;
          const members = await getRoomMembers(sessionId);
          if (!members.some(item => item.userId === currentUserId) || !members.some(item => item.userId === targetUserId)) return;
          if (data.type === 'ROOM_OFFER' && (!data.sdp || data.sdp.type !== 'offer' || typeof data.sdp.sdp !== 'string' || data.sdp.sdp.length > 50_000)) return;
          if (data.type === 'ROOM_ANSWER' && (!data.sdp || data.sdp.type !== 'answer' || typeof data.sdp.sdp !== 'string' || data.sdp.sdp.length > 50_000)) return;
          if (data.type === 'ROOM_ICE' && !isValidIceCandidate(data.candidate)) return;
          await signalingBroker.handleMessage(currentUserId, currentOrgId, {
            type: data.type, roomId: sessionId, targetUserId,
            ...(data.sdp ? { sdp: data.sdp } : {}),
            ...(data.candidate ? { candidate: data.candidate } : {}),
          });
          return;
        }

        if (data.type === 'NEW_MESSAGE') {
          // Same-school, active, current (not removed) members only; forwards ids, never content.
          const relay = await authorizeMessageRelay(currentUserId, currentOrgId, data);
          if (!relay) return;
          await signalingBroker.handleMessage(currentUserId, currentOrgId, relay);
          return;
        }

        const recipientId = data.targetUserId;
        if (['CALL_OFFER', 'CALL_ANSWER', 'ICE_CANDIDATE', 'CALL_HANGUP'].includes(data.type) &&
            (typeof data.callId !== 'string' || !/^[a-f0-9-]{36}$/i.test(data.callId))) return;
        if (data.type === 'ICE_CANDIDATE' && !isValidIceCandidate(data.candidate)) return;
        if (['CALL_OFFER', 'ICE_CANDIDATE'].includes(data.type)) {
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

        if (data.type === 'CALL_OFFER' &&
            (data.callType === 'AUDIO' || data.callType === 'VIDEO') &&
            data.sdp?.type === 'offer' && typeof data.sdp?.sdp === 'string' && data.sdp.sdp.length <= 50000) {
          const [caller] = await db.select({ fullName: users.fullName }).from(users).where(and(
            eq(users.id, currentUserId), eq(users.organizationId, currentOrgId), eq(users.isActive, true),
          )).limit(1);
          const existingCallSession = await redisClient.get<any>(`call:${data.callId}`);
          if (!existingCallSession) {
            await redisClient.set(`pending-call:${recipientId}`, {
              ...data,
              fromUserId: currentUserId,
              callerName: caller?.fullName || 'Utilisateur',
            }, { ex: 120 });
            void sendServerMessagingPush(currentOrgId, [{
              userId: recipientId,
              notificationId: 'incoming_call_' + data.callId,
              title: 'Appel entrant',
              body: 'Un membre de votre établissement vous appelle.',
              link: '/messagerie',
            }]);
          }
        }

        await signalingBroker.handleMessage(currentUserId, currentOrgId, data);
        if (data.type === 'CALL_OFFER') {
          const createdSession = await redisClient.get<any>(`call:${data.callId}`);
          if (!createdSession || createdSession.receiverId !== recipientId || createdSession.organizationId !== currentOrgId) {
            await redisClient.del(`pending-call:${recipientId}`);
          }
        }
      } catch (err) {
        console.error('WS message processing error:', err);
      }
    });

    ws.on('close', () => {
      clearInterval(heartbeatTimer);
      clearInterval(sessionValidationTimer);
      for (const callId of [...(ws.messagingCallIds || [])]) {
        void leaveMessagingCall(callId, true).catch(err => console.warn('[MESSAGING_CALL] Leave cleanup failed:', err));
      }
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
