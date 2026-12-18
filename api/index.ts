import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { initDatabase } from '../src/db/index.ts';
import { apiRouter } from '../src/server/routes.ts';
import { csrfProtection, setCsrfCookie } from '../src/server/auth.ts';
import { validateEnvironment } from '../src/server/env.ts';
import { createRedisRateLimitStore } from '../src/server/rate-limit-store.ts';

const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);
const isDev = process.env.NODE_ENV !== 'production' && !isTest;

// Vercel must enforce the same production environment requirements as the persistent server.
if (process.env.NODE_ENV === 'production') {
  validateEnvironment();
}

const app = express();
app.set('trust proxy', 1);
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
app.use(express.json({ limit: '200kb' }));
app.use(express.urlencoded({ extended: true, limit: '200kb' }));
app.use((req, res, next) => {
  if (!req.cookies?.sh_csrf) setCsrfCookie(res);
  next();
});

const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest ? 10000 : 1000,
  store: createRedisRateLimitStore('api-general'),
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false, forwardedHeader: false },
  message: { error: 'Trop de requêtes, veuillez réessayer plus tard.' },
});
app.use('/api', generalLimiter);

// Keep the security response headers consistent with the persistent Express server.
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

// Match the persistent server's brute-force protection for authentication endpoints.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest ? 5000 : 40,
  store: createRedisRateLimitStore('api-auth'),
  standardHeaders: true,
  legacyHeaders: false,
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

app.use('/api', csrfProtection);
app.use('/api', apiRouter);

let databaseReady: Promise<void> | undefined;

export default async function handler(req: express.Request, res: express.Response) {
  const incoming = new URL(req.url || '/', 'http://localhost');
  const forwardedPath = incoming.searchParams.get('__path');
  // Vercel carries the original API path in __path. Preserve every other query
  // parameter so filters, pagination, and resource IDs are not silently dropped.
  incoming.searchParams.delete('__path');
  const remainingQuery = incoming.searchParams.toString();
  const apiPath = forwardedPath ? `/api/${forwardedPath}` : '/api';
  req.url = remainingQuery ? `${apiPath}?${remainingQuery}` : apiPath;
  try {
    databaseReady ??= initDatabase();
    await databaseReady;
    return app(req, res);
  } catch (error) {
    databaseReady = undefined;
    console.error('API initialization failed:', error);
    return res.status(503).json({ error: 'Service API temporairement indisponible.' });
  }
}
