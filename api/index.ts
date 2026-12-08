import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { initDatabase } from '../src/db/index.ts';
import { apiRouter } from '../src/server/routes.ts';
import { csrfProtection, setCsrfCookie } from '../src/server/auth.ts';

const app = express();
app.set('trust proxy', 1);
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: false,
}));
app.use(cookieParser());
app.use(express.json({ limit: '200kb' }));
app.use(express.urlencoded({ extended: true, limit: '200kb' }));
app.use((req, res, next) => {
  if (!req.cookies?.sh_csrf) setCsrfCookie(res);
  next();
});
app.use('/api', rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  standardHeaders: true,
  legacyHeaders: false,
}));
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
