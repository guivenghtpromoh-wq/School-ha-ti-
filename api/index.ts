import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { initDatabase } from '../src/db/index.ts';
import { apiRouter } from '../src/server/routes.ts';
import { csrfProtection, setCsrfCookie } from '../src/server/auth.ts';
import { validateEnvironment } from '../src/server/env.ts';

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
app.use((req, res, next) => {
  if (!req.cookies?.sh_csrf) setCsrfCookie(res);
  next();
});

const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest ? 10000 : 1000,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false, forwardedHeader: false },
  message: { error: 'Trop de requêtes, veuillez réessayer plus tard.' },
});
app.use('/api', generalLimiter);

// Match the persistent server's brute-force protection for authentication endpoints.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest ? 5000 : 40,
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
  req.url = forwardedPath ? `/api/${forwardedPath}` : '/api';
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
