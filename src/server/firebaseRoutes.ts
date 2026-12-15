import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { organizations, platformIdentities, sessions, users } from '../db/schema.ts';
import type { User } from '../types/index.ts';
import { createMfaChallengeToken, createSession, hashPassword, setCsrfCookie } from './auth.ts';
import { logAudit } from './audit.ts';
import { getFirebaseAdminAuth } from './firebaseAdmin.ts';

export const firebaseAuthRouter = Router();

const firebaseSessionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST) ? 1000 : 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de tentatives de connexion. Réessayez plus tard.' },
});

const firebaseSessionSchema = z.object({
  schoolCode: z.string().trim().max(80).optional(),
  category: z.enum(['PERSONNEL', 'STUDENT_GUARDIAN']).optional(),
});


firebaseAuthRouter.post('/auth/firebase/revoke-sessions', firebaseSessionLimiter, async (req: Request, res: Response) => {
  try {
    const body = z.object({ newPassword: z.string().min(8).max(128) }).parse(req.body ?? {});
    const match = (req.headers.authorization || '').match(/^Bearer ([^\s]+)$/i);
    if (!match) return res.status(401).json({ error: 'Jeton Firebase manquant.' });

    let decoded;
    try {
      decoded = await getFirebaseAdminAuth().verifyIdToken(match[1], true);
    } catch (error: any) {
      if (error?.message?.includes('FIREBASE_') || error?.message?.includes('compte de service')) {
        console.error('[FIREBASE_AUTH_CONFIG]', error.message);
        return res.status(503).json({ error: 'Authentification Firebase non configurée sur le serveur.' });
      }
      return res.status(401).json({ error: 'Jeton Firebase invalide, expiré ou révoqué.' });
    }

    if (!decoded.uid || !decoded.email) {
      return res.status(401).json({ error: 'Le compte Firebase doit posséder une adresse e-mail.' });
    }
    if (!Number.isFinite(decoded.auth_time) || Date.now() / 1000 - decoded.auth_time > 5 * 60) {
      return res.status(401).json({ error: 'Authentification trop ancienne. Veuillez vous reconnecter à Firebase.' });
    }
    if ((process.env.NODE_ENV === 'production' || process.env.FIREBASE_REQUIRE_VERIFIED_EMAIL === 'true') && decoded.email_verified !== true) {
      return res.status(403).json({ error: 'Veuillez vérifier votre adresse e-mail avant de continuer.' });
    }

    const userRows = await db.select().from(users).where(eq(users.firebaseUid, decoded.uid)).limit(1);
    const user = userRows[0];
    if (!user || !user.isActive || user.email.trim().toLowerCase() !== decoded.email.trim().toLowerCase()) {
      return res.status(403).json({ error: 'Ce compte Firebase n’est pas associé à un compte SCHOOL HAÏTI actif.' });
    }

    // Keep the legacy bcrypt reauthentication hash synchronized with the password
    // just confirmed by Firebase; never log or persist the plaintext password.
    const passwordHash = await hashPassword(body.newPassword);
    let firebaseAdminOperationFailed = false;
    try {
      const firebaseAdmin = getFirebaseAdminAuth();
      await firebaseAdmin.updateUser(decoded.uid, { password: body.newPassword });
      await firebaseAdmin.revokeRefreshTokens(decoded.uid);
    } catch (error) {
      firebaseAdminOperationFailed = true;
      console.error('[FIREBASE_PASSWORD_RESET_ADMIN_SYNC]', error);
    }

    await db.transaction(async (tx) => {
      await tx.update(users).set({ passwordHash }).where(eq(users.id, user.id));
      await tx.delete(sessions).where(eq(sessions.userId, user.id));
    });
    await logAudit({
      organizationId: user.organizationId,
      userId: user.id,
      action: 'FIREBASE_PASSWORD_RESET_SESSIONS_REVOKED',
      entity: 'USER',
      entityId: user.id,
      details: 'Hash de réauthentification synchronisé et sessions serveur invalidées après réinitialisation Firebase.',
      ip: req.ip || req.socket.remoteAddress,
    });

    if (firebaseAdminOperationFailed) {
      return res.status(503).json({ error: 'Le mot de passe a été confirmé et les sessions SCHOOL HAÏTI ont été fermées, mais Firebase n’a pas confirmé la synchronisation complète des jetons. Réessayez ou contactez l’administrateur.' });
    }
    return res.json({ success: true, sessionsRevoked: true, passwordHashSynchronized: true });
  } catch (error: any) {
    if (error?.name === 'ZodError') return res.status(400).json({ error: error.issues?.[0]?.message || 'Mot de passe invalide.' });
    console.error('[FIREBASE_SESSION_REVOCATION]', error);
    return res.status(500).json({ error: 'Impossible de révoquer les sessions précédentes.' });
  }
});

firebaseAuthRouter.post('/auth/firebase/session', firebaseSessionLimiter, async (req: Request, res: Response) => {
  try {
    const body = firebaseSessionSchema.parse(req.body ?? {});
    const match = (req.headers.authorization || '').match(/^Bearer ([^\s]+)$/i);
    if (!match) return res.status(401).json({ error: 'Jeton Firebase manquant.' });

    let decoded;
    try {
      decoded = await getFirebaseAdminAuth().verifyIdToken(match[1], true);
    } catch (error: any) {
      if (error?.message?.includes('FIREBASE_') || error?.message?.includes('compte de service')) {
        console.error('[FIREBASE_AUTH_CONFIG]', error.message);
        return res.status(503).json({ error: 'Authentification Firebase non configurée sur le serveur.' });
      }
      return res.status(401).json({ error: 'Jeton Firebase invalide, expiré ou révoqué.' });
    }

    if (!decoded.uid || !decoded.email) return res.status(401).json({ error: 'Le compte Firebase doit posséder une adresse e-mail.' });
    if (!Number.isFinite(decoded.auth_time) || Date.now() / 1000 - decoded.auth_time > 5 * 60) {
      return res.status(401).json({ error: 'Authentification trop ancienne. Veuillez vous reconnecter à Firebase.' });
    }

    // Firebase UID is linked to a PostgreSQL user only after a verified institutional activation or the one-time platform bootstrap.
    const userRows = await db.select().from(users).where(eq(users.firebaseUid, decoded.uid)).limit(1);
    const user = userRows[0];
    if (!user || !user.isActive || user.email.trim().toLowerCase() !== decoded.email.trim().toLowerCase()) {
      return res.status(403).json({ error: 'Ce compte Firebase n’est pas associé à un compte SCHOOL HAÏTI actif.' });
    }
    if ((process.env.NODE_ENV === 'production' || process.env.FIREBASE_REQUIRE_VERIFIED_EMAIL === 'true') && decoded.email_verified !== true) {
      return res.status(403).json({ error: 'Veuillez vérifier votre adresse e-mail avant de vous connecter.' });
    }

    if (user.organizationId === null) {
      const identityRows = await db.select().from(platformIdentities).where(and(
        eq(platformIdentities.userId, user.id), eq(platformIdentities.status, 'ACTIVE'),
      )).limit(1);
      const identity = identityRows[0];
      if (!identity || (body.category && body.category !== 'PERSONNEL')) {
        return res.status(403).json({ error: 'Accès réservé exclusivement à l’administration de la plateforme.' });
      }

      const platformUser: User = {
        id: user.id, organizationId: null, scope: 'PLATFORM', platformIdentityId: identity.id,
        institutionalId: null, email: user.email, role: null, fullName: user.fullName,
        phone: user.phone || '', avatarUrl: user.avatarUrl || '', bio: user.bio || '',
        publicKeyE2ee: user.publicKeyE2ee || '', keyVersion: user.keyVersion || 1,
        keyFingerprint: user.keyFingerprint || '', mfaEnabled: identity.mfaEnabled,
        isActive: user.isActive, createdAt: user.createdAt.toISOString(),
      };
      const mfaChallengeToken = createMfaChallengeToken(platformUser);
      await logAudit({
        organizationId: null, userId: user.id, action: 'MFA_CHALLENGE_ISSUED',
        entity: 'USER', entityId: user.id,
        details: 'Défi MFA émis après authentification Firebase du Platform Admin.',
        ip: req.ip || req.socket.remoteAddress,
      });
      return res.json({ mfaRequired: true, mfaChallengeToken, message: 'Authentification à deux facteurs requise pour le Platform Admin.' });
    }

    const orgRows = await db.select().from(organizations).where(eq(organizations.id, user.organizationId)).limit(1);
    const organization = orgRows[0];
    if (!organization || organization.status !== 'ACTIVE') return res.status(403).json({ error: 'Établissement inactif ou suspendu.' });
    if (body.schoolCode && organization.code.toUpperCase() !== body.schoolCode.toUpperCase()) {
      return res.status(403).json({ error: 'Le code établissement ne correspond pas à ce compte.' });
    }
    if (body.category === 'PERSONNEL' && !['DIRECTION', 'PROFESSEUR'].includes(user.role || '')) {
      return res.status(403).json({ error: 'Ce compte n’est pas autorisé pour l’espace Personnel.' });
    }
    if (body.category === 'STUDENT_GUARDIAN' && !['ELEVE', 'PARENT'].includes(user.role || '')) {
      return res.status(403).json({ error: 'Ce compte n’est pas autorisé pour l’espace Élève / Parent.' });
    }

    const schoolUser: User = {
      id: user.id, organizationId: user.organizationId, institutionalId: user.institutionalId,
      email: user.email, role: user.role as any, scope: 'SCHOOL', fullName: user.fullName,
      phone: user.phone || '', avatarUrl: user.avatarUrl || '', bio: user.bio || '',
      publicKeyE2ee: user.publicKeyE2ee || '', keyVersion: user.keyVersion || 1,
      keyFingerprint: user.keyFingerprint || '', isActive: user.isActive,
      createdAt: user.createdAt.toISOString(),
    };

    const sessionToken = await createSession(schoolUser, req);
    res.cookie('sh_session', sessionToken, {
      httpOnly: true, secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax', maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    setCsrfCookie(res);
    await logAudit({
      organizationId: user.organizationId, userId: user.id, action: 'LOGIN_FIREBASE',
      entity: 'USER', entityId: user.id,
      details: 'Connexion réussie via Firebase (' + (user.role || 'SCHOOL') + ').',
      ip: req.ip || req.socket.remoteAddress,
    });
    return res.json({ user: schoolUser, organization });
  } catch (error: any) {
    if (error?.name === 'ZodError') return res.status(400).json({ error: error.issues?.[0]?.message || 'Données invalides.' });
    console.error('[FIREBASE_SESSION_EXCHANGE]', error);
    return res.status(500).json({ error: 'Impossible de finaliser la session sécurisée.' });
  }
});
