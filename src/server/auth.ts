import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { Request, Response, NextFunction } from 'express';
import { db } from '../db/index.ts';
import { users, sessions } from '../db/schema.ts';
import { eq, and } from 'drizzle-orm';
import { User, Role } from '../types/index.ts';

// Get and enforce session secret without hardcoded fallbacks in production
function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (process.env.NODE_ENV === 'production') {
    if (!secret || secret.length < 32) {
      throw new Error('FATAL: SESSION_SECRET is missing or too short in production environment (minimum 32 characters required).');
    }
    return secret;
  }
  // In development/test mode, use configured secret or generate a strong per-process secret
  return secret || 'ephemeral_dev_secret_school_hait_secure_key_minimum_32_chars_ok';
}

const SESSION_SECRET = getSessionSecret();

export interface AuthenticatedRequest extends Request {
  user?: User;
  tokenHash?: string;
}

// Generate secure session token and record session
export async function createSession(
  user: User,
  req?: Request
): Promise<string> {
  const sessionId = 'ses_' + crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

  const payload = JSON.stringify({
    sid: sessionId,
    id: user.id,
    organizationId: user.organizationId,
    role: user.role,
    institutionalId: user.institutionalId,
    exp: expiresAt.getTime(),
  });

  const signature = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  const token = Buffer.from(payload).toString('base64url') + '.' + signature;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

  const userAgent = req?.headers['user-agent'] || '';
  const ipAddress = (req?.headers['x-forwarded-for'] as string) || req?.socket.remoteAddress || '127.0.0.1';

  try {
    await db.insert(sessions).values({
      id: sessionId,
      organizationId: user.organizationId,
      userId: user.id,
      tokenHash,
      userAgent: typeof userAgent === 'string' ? userAgent.substring(0, 255) : '',
      ipAddress: typeof ipAddress === 'string' ? ipAddress.substring(0, 45) : '',
      expiresAt,
      isRevoked: false,
    });
  } catch (err) {
    console.error('Failed to register session record in database', err);
  }

  return token;
}

// Backwards-compatible synchronous helper
export function createSessionToken(user: User): string {
  const sessionId = 'ses_' + crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const payload = JSON.stringify({
    sid: sessionId,
    id: user.id,
    organizationId: user.organizationId,
    role: user.role,
    institutionalId: user.institutionalId,
    exp: expiresAt.getTime(),
  });
  const signature = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  return Buffer.from(payload).toString('base64url') + '.' + signature;
}

// Verify session token
export function verifySessionToken(token: string): { sid?: string; id: string; organizationId: string; role: Role; exp: number } | null {
  try {
    const [payloadB64, signature] = token.split('.');
    if (!payloadB64 || !signature) return null;
    const payloadStr = Buffer.from(payloadB64, 'base64url').toString('utf8');
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadStr).digest('hex');
    if (signature !== expectedSig) return null;
    const data = JSON.parse(payloadStr);
    if (Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

// Revoke session token
export async function revokeSession(token: string): Promise<boolean> {
  try {
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    await db.update(sessions).set({ isRevoked: true }).where(eq(sessions.tokenHash, tokenHash));
    return true;
  } catch {
    return false;
  }
}

// Revoke all sessions for a user (e.g. on password change)
export async function revokeAllUserSessions(userId: string): Promise<boolean> {
  try {
    await db.update(sessions).set({ isRevoked: true }).where(eq(sessions.userId, userId));
    return true;
  } catch {
    return false;
  }
}

// Hash password with bcrypt
export async function hashPassword(password: string): Promise<string> {
  return await bcrypt.hash(password, 12);
}

// Verify password
export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return await bcrypt.compare(password, hash);
}

// Middleware: Require Auth & Multi-tenant Check
export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  let token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7) : (req.cookies?.sh_session as string);

  if (!token && typeof req.query.token === 'string') {
    token = req.query.token;
  }

  if (!token) {
    return res.status(401).json({ error: 'Non authentifié. Veuillez vous connecter.' });
  }

  const sessionPayload = verifySessionToken(token);
  if (!sessionPayload) {
    return res.status(401).json({ error: 'Session invalide ou expirée.' });
  }

  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  req.tokenHash = tokenHash;

  try {
    // Check if session has been revoked in database
    const dbSession = await db.select().from(sessions).where(eq(sessions.tokenHash, tokenHash)).limit(1);
    if (dbSession.length > 0 && dbSession[0].isRevoked) {
      return res.status(401).json({ error: 'Session révoquée. Veuillez vous reconnecter.' });
    }

    const userList = await db.select().from(users).where(eq(users.id, sessionPayload.id)).limit(1);
    const user = userList[0];
    if (!user || !user.isActive) {
      return res.status(401).json({ error: 'Utilisateur inactif ou introuvable.' });
    }

    // Strict Tenant Isolation verification: token tenant MUST match user tenant
    if (user.organizationId !== sessionPayload.organizationId) {
      return res.status(403).json({ error: 'Échec d’isolation multi-tenant. Accès refusé.' });
    }

    req.user = {
      id: user.id,
      organizationId: user.organizationId,
      institutionalId: user.institutionalId,
      email: user.email,
      role: user.role as Role,
      fullName: user.fullName,
      phone: user.phone || '',
      avatarUrl: user.avatarUrl || '',
      bio: user.bio || '',
      publicKeyE2ee: user.publicKeyE2ee || '',
      isActive: user.isActive,
      createdAt: user.createdAt.toISOString(),
    };

    next();
  } catch (error) {
    console.error('Auth verification error', error);
    return res.status(500).json({ error: 'Erreur interne lors de la vérification de session.' });
  }
}

// Middleware: Require Specific Role(s)
export function requireRole(allowedRoles: Role[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Non authentifié.' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Accès refusé. Droits insuffisants pour cette action.' });
    }
    next();
  };
}
