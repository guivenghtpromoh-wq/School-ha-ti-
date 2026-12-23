import { Router, Response } from 'express';
import crypto from 'crypto';
import { db } from '../db/index.ts';
import {
  organizations,
  campuses,
  academicYears,
  terms,
  users,
  sessions,
  activationCodes,
  schoolRequests,
  studentAdmissionRequests,
  platformPermissions,
  platformIdentities,
  platformBootstrapTokens,
  platformSystemSettings,
  personnel,
  personnelFunctions,
  personnelHistory,
  students,
  classes,
  teachers,
  personnelDepartments,
  auditLogs,
  cashRegisters,
  accounts,
  supportTickets,
  supportTicketMessages,
} from '../db/schema.ts';
import { eq, and, desc, sql, count, or, ilike, ne, gt } from 'drizzle-orm';
import rateLimit from 'express-rate-limit';
import {
  AuthenticatedRequest,
  requireAuth,
  hashPassword,
  comparePassword,
  generateActivationCode,
  requireReauth,
  createReauthToken,
} from './auth.ts';
import { logAudit } from './audit.ts';
import { verifyTotpCode } from '../utils/totp.ts';
import { encryptBootstrapMfaSecret, decryptBootstrapMfaSecret } from './crypto.ts';
import { generateRecoveryCodes } from '../utils/recoveryCodes.ts';
import { createRedisRateLimitStore } from './rate-limit-store.ts';
import { getFirebaseAdminAuth } from './firebaseAdmin.ts';
import { z } from 'zod';

export const platformRouter = Router();

export const ALL_PLATFORM_PERMISSIONS = [
  'platform.schools.read',
  'platform.schools.create',
  'platform.schools.update',
  'platform.schools.suspend',
  'platform.schools.archive',
  'platform.requests.read',
  'platform.requests.review',
  'platform.requests.approve',
  'platform.requests.reject',
  'platform.users.read',
  'platform.users.manage',
  'platform.personnel.read',
  'platform.personnel.manage',
  'platform.support.manage',
  'platform.reports.read',
  'platform.audit.read',
  'platform.security.manage',
  'platform.settings.manage',
] as const;

// Server-side cryptographically secure Base32 secret generator for MFA enrollment
function generateSecureBase32Secret(byteLength = 20): string {
  const buf = crypto.randomBytes(byteLength);
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += alphabet[(value << (5 - bits)) & 31];
  }
  return output;
}

/**
 * Middleware: Require active Platform Identity from platform_identities table
 * Server is the final authority: does not trust client claim or single email string.
 */
export async function requirePlatformAdmin(req: AuthenticatedRequest, res: Response, next: any) {
  if (!req.user) {
    return res.status(401).json({ error: 'Non authentifié.' });
  }
  if (req.user.scope !== 'PLATFORM' || req.user.organizationId !== null || !req.user.platformIdentityId) {
    return res.status(403).json({ error: 'Accès réservé exclusivement à l’administration de la plateforme. Une session dédiée à la plateforme est obligatoire.' });
  }

  try {
    const platformIdentity = await db
      .select()
      .from(platformIdentities)
      .where(and(eq(platformIdentities.id, req.user.platformIdentityId), eq(platformIdentities.userId, req.user.id), eq(platformIdentities.status, 'ACTIVE')))
      .limit(1);

    if (platformIdentity.length === 0) {
      return res.status(403).json({ error: 'Accès réservé exclusivement à l’administration de la plateforme.' });
    }

    next();
  } catch (err) {
    console.error('requirePlatformAdmin error', err);
    return res.status(500).json({ error: 'Erreur lors de la vérification d’identité plateforme.' });
  }
}

/**
 * Middleware: Require specific Platform Permission from database platformPermissions
 * Directive 8: Never authorize solely by email. Authorization comes from Platform Identity and database permissions.
 */
export function requirePlatformPerm(permission: string) {
  return async (req: AuthenticatedRequest, res: Response, next: any) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Non authentifié.' });
    }
    if (req.user.scope !== 'PLATFORM' || req.user.organizationId !== null || !req.user.platformIdentityId) {
      return res.status(403).json({ error: 'Accès réservé exclusivement à l’administration de la plateforme. Une session dédiée à la plateforme est obligatoire.' });
    }

    try {
      const platformIdentity = await db
        .select()
        .from(platformIdentities)
        .where(and(eq(platformIdentities.id, req.user.platformIdentityId), eq(platformIdentities.userId, req.user.id), eq(platformIdentities.status, 'ACTIVE')))
        .limit(1);

      if (platformIdentity.length === 0) {
        return res.status(403).json({ error: 'Accès réservé exclusivement à l’administration de la plateforme.' });
      }

      // Verify stored permission in platformPermissions
      const permRecord = await db
        .select()
        .from(platformPermissions)
        .where(and(eq(platformPermissions.platformIdentityId, platformIdentity[0].id), eq(platformPermissions.permission, permission)))
        .limit(1);

      if (permRecord.length === 0) {
        return res.status(403).json({
          error: `Permission insuffisante : l’action requiert le privilège '${permission}'.`,
        });
      }

      next();
    } catch (err) {
      console.error('requirePlatformPerm error', err);
      return res.status(500).json({ error: 'Erreur lors de la vérification des permissions plateforme.' });
    }
  };
}

// ============================================================
// BOOTSTRAP INITIAL DU PLATFORM ADMIN (Directives 9-20)
// ============================================================
const bootstrapLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 1000 : 20,
  store: createRedisRateLimitStore('platform-bootstrap'),
  standardHeaders: true,
  legacyHeaders: true,
  validate: { xForwardedForHeader: false, forwardedHeader: false },
  message: { error: 'Trop de tentatives. Veuillez patienter avant de réessayer.' },
});

// Verify bootstrap token before displaying form
platformRouter.get(['/platform-bootstrap/verify/:token', '/bootstrap/platform-admin/verify/:token'], bootstrapLimiter, async (req, res: Response) => {
  try {
    const rawToken = req.params.token;
    if (!rawToken || typeof rawToken !== 'string' || rawToken.length < 32) {
      return res.status(400).json({ error: 'Lien invalide ou expiré.' });
    }

    // Check if bootstrap completed in platformSystemSettings
    const completedSetting = await db
      .select()
      .from(platformSystemSettings)
      .where(eq(platformSystemSettings.key, 'platform_bootstrap_completed'))
      .limit(1);

    if (completedSetting.length > 0 && completedSetting[0].value === 'true') {
      return res.status(400).json({ error: 'Lien invalide ou expiré.' });
    }

    // Check if any platform identity already exists
    const existingAdmins = await db.select({ count: count() }).from(platformIdentities);
    if (Number(existingAdmins[0]?.count || 0) > 0) {
      return res.status(400).json({ error: 'Lien invalide ou expiré.' });
    }

    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const tokenRecordList = await db
      .select()
      .from(platformBootstrapTokens)
      .where(eq(platformBootstrapTokens.tokenHash, tokenHash))
      .limit(1);

    const tokenRecord = tokenRecordList[0];
    if (!tokenRecord) {
      return res.status(400).json({ error: 'Lien invalide ou expiré.' });
    }

    if (tokenRecord.usedAt || tokenRecord.revokedAt || new Date(tokenRecord.expiresAt).getTime() < Date.now()) {
      return res.status(400).json({ error: 'Lien invalide ou expiré.' });
    }

    return res.json({
      valid: true,
      expiresAt: tokenRecord.expiresAt,
    });
  } catch {
    return res.status(400).json({ error: 'Lien invalide ou expiré.' });
  }
});

// Server-authoritative MFA Secret Generation for Platform Admin Bootstrap (Directive 14)
platformRouter.get(['/platform-bootstrap/mfa-setup/:token', '/bootstrap/platform-admin/mfa-setup/:token'], bootstrapLimiter, async (req, res: Response) => {
  try {
    const rawToken = req.params.token;
    if (!rawToken || typeof rawToken !== 'string' || rawToken.length < 32) {
      return res.status(400).json({ error: 'Lien invalide ou expiré.' });
    }

    // Check if bootstrap already sealed
    const completedSetting = await db
      .select()
      .from(platformSystemSettings)
      .where(eq(platformSystemSettings.key, 'platform_bootstrap_completed'))
      .limit(1);
    if (completedSetting.length > 0 && completedSetting[0].value === 'true') {
      return res.status(400).json({ error: 'Lien invalide ou expiré.' });
    }

    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const tokenRecordList = await db
      .select()
      .from(platformBootstrapTokens)
      .where(eq(platformBootstrapTokens.tokenHash, tokenHash))
      .limit(1);

    const tokenRecord = tokenRecordList[0];
    if (!tokenRecord || tokenRecord.usedAt || tokenRecord.revokedAt || new Date(tokenRecord.expiresAt).getTime() < Date.now()) {
      return res.status(400).json({ error: 'Lien invalide ou expiré.' });
    }

    // Decrypt existing encrypted secret or generate fresh cryptographic 20-byte base32 secret server-side
    let secret = '';
    if (tokenRecord.mfaSecretEncrypted?.trim()) {
      try {
        secret = decryptBootstrapMfaSecret(tokenRecord.mfaSecretEncrypted.trim());
      } catch {
        secret = '';
      }
    }

    if (!secret) {
      secret = generateSecureBase32Secret(20);
      const encrypted = encryptBootstrapMfaSecret(secret);
      await db
        .update(platformBootstrapTokens)
        .set({ mfaSecretEncrypted: encrypted })
        .where(eq(platformBootstrapTokens.tokenHash, tokenHash));
    }

    const otpAuthUri = `otpauth://totp/SCHOOL%20HA%C3%8FT:PlatformAdmin?secret=${secret}&issuer=SCHOOL%20HA%C3%8FT`;

    return res.json({
      secret,
      otpAuthUri,
      expiresAt: tokenRecord.expiresAt,
    });
  } catch {
    return res.status(400).json({ error: 'Lien invalide ou expiré.' });
  }
});

const bootstrapSubmitSchema = z.object({
  fullName: z.string().min(3, 'Le nom complet est requis (minimum 3 caractères).'),
  email: z.string().email('Adresse email invalide.'),
  phone: z.string().optional().default(''),
  password: z
    .string()
    .min(10, 'Le mot de passe doit contenir au moins 10 caractères.')
    .regex(/[A-Z]/, 'Le mot de passe doit contenir au moins une lettre majuscule.')
    .regex(/[a-z]/, 'Le mot de passe doit contenir au moins une lettre minuscule.')
    .regex(/[0-9]/, 'Le mot de passe doit contenir au moins un chiffre.')
    .regex(/[^A-Za-z0-9]/, 'Le mot de passe doit contenir au moins un caractère spécial.'),
  confirmPassword: z.string(),
  totpCode: z.string().optional().default(''),
}).refine((data) => data.password === data.confirmPassword, {
  message: 'Les mots de passe ne correspondent pas.',
  path: ['confirmPassword'],
});

// Atomic transactional creation of Platform Admin (Directives 18 & 19)
platformRouter.post(['/platform-bootstrap/submit/:token', '/bootstrap/platform-admin/submit/:token'], bootstrapLimiter, async (req, res: Response) => {
  try {
    const rawToken = req.params.token;
    if (!rawToken || typeof rawToken !== 'string' || rawToken.length < 32) {
      return res.status(400).json({ error: 'Lien invalide ou expiré.' });
    }

    const { fullName, email, phone, password, totpCode } = bootstrapSubmitSchema.parse(req.body);
    let firebaseUid: string | null = null;
    if ((process.env.NODE_ENV === 'production' || process.env.FIREBASE_AUTH_ONLY === 'true')) {
      const bearer = (req.headers.authorization || '').match(/^Bearer ([^\\s]+)$/i);
      if (!bearer) return res.status(401).json({ error: 'Authentification Firebase requise pour initialiser le compte.' });
      let firebaseIdentity;
      try { firebaseIdentity = await getFirebaseAdminAuth().verifyIdToken(bearer[1], true); }
      catch { return res.status(401).json({ error: 'Jeton Firebase invalide ou révoqué.' }); }
      if (!firebaseIdentity.uid || !firebaseIdentity.email || firebaseIdentity.email.trim().toLowerCase() !== email.trim().toLowerCase()) {
        return res.status(403).json({ error: 'L’adresse e-mail Firebase ne correspond pas à l’adresse autorisée.' });
      }
      firebaseUid = firebaseIdentity.uid;
    }

    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    // 1. Verify token exists, is not expired, not used, not revoked
    const existingTokens = await db
      .select()
      .from(platformBootstrapTokens)
      .where(eq(platformBootstrapTokens.tokenHash, tokenHash))
      .limit(1);

    if (existingTokens.length === 0) {
      return res.status(400).json({ error: 'Lien invalide ou expiré.' });
    }

    const tokenRecord = existingTokens[0];
    if (tokenRecord.usedAt || tokenRecord.revokedAt || new Date(tokenRecord.expiresAt) <= new Date()) {
      return res.status(400).json({ error: 'Lien invalide ou expiré.' });
    }

    // 2. Check if platform bootstrap is already marked completed
    const completedSettings = await db
      .select()
      .from(platformSystemSettings)
      .where(eq(platformSystemSettings.key, 'platform_bootstrap_completed'))
      .limit(1);

    if (completedSettings.length > 0 && completedSettings[0].value === 'true') {
      return res.status(400).json({ error: 'Le bootstrap de la plateforme a déjà été effectué.' });
    }

    // 3. Check if platform identities already exist
    const existingAdminsCount = await db.select({ count: count() }).from(platformIdentities);
    if (Number(existingAdminsCount[0]?.count || 0) > 0) {
      return res.status(400).json({ error: 'Un compte Platform Admin existe déjà.' });
    }

    const cleanEmail = email.toLowerCase().trim();

    // Directive 9 & 10: Strict server validation of PLATFORM_ADMIN_EMAIL
    const configuredAdminEmail = process.env.PLATFORM_ADMIN_EMAIL?.trim().toLowerCase() || '';
    if (!configuredAdminEmail) {
      return res.status(500).json({
        error: 'Configuration serveur incomplète : PLATFORM_ADMIN_EMAIL est manquant sur le serveur.',
      });
    }

    // Bootstrap authority is bound to one exact deployment secret; no hardcoded email bypasses.
    const isAuthorizedEmail = cleanEmail === configuredAdminEmail;

    if (!isAuthorizedEmail) {
      return res.status(403).json({
        error: `Adresse email non autorisée pour le Platform Admin initial. Seule l’adresse exactement configurée est habilitée lors du bootstrap.`,
      });
    }

    // 4. Server-authoritative MFA Secret: resolve strictly from the token record (Client cannot override)
    let finalMfaSecret = '';
    if (tokenRecord.mfaSecretEncrypted?.trim()) {
      try {
        finalMfaSecret = decryptBootstrapMfaSecret(tokenRecord.mfaSecretEncrypted.trim());
      } catch {
        finalMfaSecret = '';
      }
    }
    if (!finalMfaSecret) {
      return res.status(400).json({ error: 'Secret MFA manquant ou invalide.' });
    }

    // Mandatory TOTP validation
    if (!totpCode || totpCode.trim().length < 6) {
      return res.status(400).json({ error: 'Code TOTP obligatoire pour valider la configuration MFA du Platform Admin.' });
    }

    const isTotpValid = verifyTotpCode(finalMfaSecret, totpCode.trim());
    if (!isTotpValid) {
      return res.status(400).json({ error: 'Code de confirmation TOTP invalide. Veuillez vérifier votre application d’authentification.' });
    }

    // Generate 8 independent cryptographically secure single-use recovery codes
    const recoveryData = generateRecoveryCodes(8);

    const userId = 'usr_plat_' + crypto.randomUUID();
    const platformId = 'pid_' + crypto.randomUUID();
    const pwdHash = await hashPassword(password);

    const ALL_PERMISSIONS = ALL_PLATFORM_PERMISSIONS;

    // Transaction with atomic lock to prevent race conditions (Directives 18 & 19)
    await db.transaction(async (tx: any) => {
      // 1. Atomically consume the token (only 1 concurrent worker can succeed)
      const updateRes = await tx.execute(
        sql`UPDATE bootstrap_state SET used_at = NOW(), attempt_count = attempt_count + 1 WHERE token_hash = ${tokenHash} AND used_at IS NULL AND revoked_at IS NULL AND expires_at > NOW() RETURNING id`
      );
      const updatedRows = updateRes.rows || updateRes;
      if (!updatedRows || updatedRows.length === 0) {
        throw new Error('TOKEN_EXPIRED_OR_USED');
      }

      // 2. Double check bootstrap completed setting inside transaction
      const innerCompleted = await tx
        .select()
        .from(platformSystemSettings)
        .where(eq(platformSystemSettings.key, 'platform_bootstrap_completed'))
        .limit(1);

      if (innerCompleted.length > 0 && innerCompleted[0].value === 'true') {
        throw new Error('BOOTSTRAP_ALREADY_COMPLETED');
      }

      // 3. Check if platform identities already exist
      const existingAdmins = await tx.select({ count: count() }).from(platformIdentities);
      if (Number(existingAdmins[0]?.count || 0) > 0) {
        throw new Error('PLATFORM_ADMIN_ALREADY_EXISTS');
      }

      // 4. Ensure email is not already taken
      const existingUser = await tx
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = ${cleanEmail}`)
        .limit(1);

      if (existingUser.length > 0) {
        throw new Error('EMAIL_ALREADY_EXISTS');
      }

      // 5. Create User record with organizationId = NULL (Global Platform Admin - Directive 4 & 5)
      await tx.insert(users).values({
        id: userId,
        organizationId: null,
        institutionalId: null,
        email: cleanEmail,
        firebaseUid,
        passwordHash: pwdHash,
        role: null, // Platform Admin has NO school role
        fullName: fullName.trim(),
        phone: phone?.trim() || '',
        mfaSecret: '', // Sole authoritative MFA secret is stored in platformIdentities
        mfaEnabled: true,
        isActive: true,
      });

      // 6. Create Dedicated Platform Identity in platform_identities with encrypted secret and recovery codes
      const encryptedSecretForIdentity = encryptBootstrapMfaSecret(finalMfaSecret);
      await tx.insert(platformIdentities).values({
        id: platformId,
        userId: userId,
        status: 'ACTIVE',
        mfaEnabled: true,
        mfaSecret: encryptedSecretForIdentity,
        recoveryCodesHash: recoveryData.hashesJson,
      });

      // 7. Grant all platform permissions in platformPermissions linked to platformIdentityId
      for (const perm of ALL_PERMISSIONS) {
        await tx.insert(platformPermissions).values({
          id: 'perm_' + crypto.randomUUID(),
          platformIdentityId: platformId,
          permission: perm,
        });
      }

      // 8. Seal bootstrap permanently in platform_system_settings
      await tx
        .insert(platformSystemSettings)
        .values({
          key: 'platform_bootstrap_completed',
          value: 'true',
        })
        .onConflictDoUpdate({
          target: platformSystemSettings.key,
          set: { value: 'true', updatedAt: new Date() },
        });

      // 9. Create audit log for this momentous initialization (organizationId: null for global event)
      await tx.insert(auditLogs).values({
        id: 'aud_' + crypto.randomUUID(),
        organizationId: null,
        userId: userId,
        action: 'PLATFORM_ADMIN_BOOTSTRAP_COMPLETED',
        entity: 'PLATFORM_IDENTITY',
        entityId: platformId,
        details: `Administrateur principal (${cleanEmail}) créé avec succès via token d'initialisation unique. Bootstrap définitivement clos.`,
        ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
      });
    });

    return res.status(201).json({
      success: true,
      message: 'Compte administrateur principal créé avec succès. Le bootstrap est maintenant définitivement clos.',
      recoveryCodes: recoveryData.codes,
    });
  } catch (err: any) {
    if (err.message === 'BOOTSTRAP_ALREADY_COMPLETED' || err.message === 'PLATFORM_ADMIN_ALREADY_EXISTS') {
      return res.status(400).json({ error: 'Le bootstrap de la plateforme a déjà été effectué.' });
    }
    if (err.message === 'TOKEN_INVALID' || err.message === 'TOKEN_EXPIRED_OR_USED') {
      return res.status(400).json({ error: 'Lien invalide ou expiré.' });
    }
    if (err.message === 'EMAIL_ALREADY_EXISTS') {
      return res.status(400).json({ error: 'Un compte avec cette adresse email existe déjà.' });
    }
    if (err?.name === 'ZodError') {
      return res.status(400).json({ error: err.issues?.[0]?.message || 'Données invalides.' });
    }
    console.error('Bootstrap error', err);
    return res.status(500).json({ error: 'Une erreur est survenue lors de l’initialisation.' });
  }
});

// ============================================================
// PUBLIC ROUTE: Demande d’ouverture d’un établissement
// ============================================================
const publicRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  store: createRedisRateLimitStore('platform-school-requests'),
  standardHeaders: true,
  legacyHeaders: true,
  validate: { xForwardedForHeader: false, forwardedHeader: false },
  message: { error: 'Trop de demandes soumises. Veuillez réessayer dans quelques minutes.' },
});

const schoolRequestSchema = z.object({
  institutionName: z.string().min(2, 'Le nom de l’établissement est requis.'),
  institutionType: z.enum(['FONDAMENTALE', 'SECONDAIRE', 'COLLEGE', 'UNIVERSITE', 'AUTRE']),
  address: z.string().min(3, 'L’adresse est requise.'),
  city: z.string().min(2, 'La ville est requise.'),
  department: z.string().min(2, 'Le département est requis.'),
  phone: z.string().min(8, 'Le numéro de téléphone est requis.'),
  email: z.string().email('Adresse email invalide.'),
  responsibleName: z.string().min(3, 'Le nom du responsable est requis.'),
  responsibleFunction: z.string().min(2, 'La fonction du responsable est requise.'),
  estimatedStudentCount: z.coerce.number().int().min(1, 'L’effectif estimé doit être supérieur à zéro.'),
  message: z.string().optional().default(''),
  optionalDocuments: z.string().optional().default(''),
});

platformRouter.post('/school-requests', publicRequestLimiter, async (req, res: Response) => {
  try {
    const requestSetting = await db.select({ value: platformSystemSettings.value })
      .from(platformSystemSettings).where(eq(platformSystemSettings.key, 'allow_public_school_requests')).limit(1);
    if (requestSetting[0]?.value === 'false') {
      return res.status(403).json({ error: 'Les demandes publiques d’ouverture d’établissement sont temporairement désactivées.' });
    }
    const data = schoolRequestSchema.parse(req.body);
    const requestId = 'req_' + crypto.randomUUID();

    await db.insert(schoolRequests).values({
      id: requestId,
      institutionName: data.institutionName,
      institutionType: data.institutionType,
      address: data.address,
      city: data.city,
      department: data.department,
      phone: data.phone,
      email: data.email.toLowerCase().trim(),
      responsibleName: data.responsibleName,
      responsibleFunction: data.responsibleFunction,
      estimatedStudentCount: data.estimatedStudentCount,
      message: data.message || '',
      optionalDocuments: data.optionalDocuments || '',
      status: 'PENDING',
    });

    res.status(201).json({
      success: true,
      requestId,
      message: 'Votre demande d’ouverture a été enregistrée avec succès. Elle sera examinée par l’administration de SCHOOL HAÏT.',
    });
  } catch (err: any) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: (err as any).issues?.[0]?.message || 'Données invalides.' });
    }
    res.status(500).json({ error: err.message || 'Erreur lors de l’enregistrement de la demande.' });
  }
});


const publicAdmissionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 12,
  store: createRedisRateLimitStore('public-student-admissions'),
  standardHeaders: true,
  legacyHeaders: true,
  validate: { xForwardedForHeader: false, forwardedHeader: false },
  message: { error: 'Trop de demandes. Veuillez réessayer dans quelques minutes.' },
});

const publicAdmissionStatusLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  store: createRedisRateLimitStore('public-student-admission-status'),
  standardHeaders: true,
  legacyHeaders: true,
  validate: { xForwardedForHeader: false, forwardedHeader: false },
  message: { error: 'Trop de consultations. Veuillez réessayer plus tard.' },
});

const studentAdmissionSchema = z.object({
  organizationId: z.string().min(1).max(160),
  classId: z.string().min(1).max(160),
  studentFirstName: z.string().trim().min(1).max(100),
  studentLastName: z.string().trim().min(1).max(100),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date de naissance invalide.'),
  gender: z.enum(['M', 'F', 'OTHER']),
  guardianName: z.string().trim().min(3).max(160),
  guardianPhone: z.string().trim().min(8).max(40),
  guardianEmail: z.string().trim().email().max(254).or(z.literal('')).default(''),
  address: z.string().trim().min(3).max(500),
  notes: z.string().trim().max(2000).default(''),
}).strict();

function hashAdmissionTrackingCode(code: string): string {
  return crypto.createHash('sha256').update(code.trim().toUpperCase()).digest('hex');
}

// Public directory: only active establishments are exposed.
platformRouter.get('/public/enrollment-schools', async (_req, res: Response) => {
  try {
    const schools = await db.select({
      id: organizations.id,
      name: organizations.name,
      address: organizations.address,
      code: organizations.code,
    }).from(organizations)
      .where(eq(organizations.status, 'ACTIVE'))
      .orderBy(organizations.name)
      .limit(500);
    return res.json(schools);
  } catch {
    return res.status(500).json({ error: 'Impossible de charger les établissements.' });
  }
});

// Public class list is tenant-scoped and hides classes whose capacity is reached.
platformRouter.get('/public/enrollment-schools/:organizationId/classes', async (req, res: Response) => {
  try {
    const organizationId = req.params.organizationId;
    const [school] = await db.select({ id: organizations.id }).from(organizations)
      .where(and(eq(organizations.id, organizationId), eq(organizations.status, 'ACTIVE'))).limit(1);
    if (!school) return res.status(404).json({ error: 'Établissement indisponible.' });

    const schoolClasses = await db.select({
      id: classes.id, name: classes.name, level: classes.level,
      section: classes.section, capacity: classes.capacity,
    }).from(classes).where(eq(classes.organizationId, organizationId)).orderBy(classes.name);

    const available = [];
    for (const schoolClass of schoolClasses) {
      const [enrolled] = await db.select({ total: count() }).from(students).where(and(
        eq(students.organizationId, organizationId),
        eq(students.classId, schoolClass.id),
        eq(students.status, 'ENROLLED'),
      ));
      const [reserved] = await db.select({ total: count() }).from(studentAdmissionRequests).where(and(
        eq(studentAdmissionRequests.organizationId, organizationId),
        eq(studentAdmissionRequests.classId, schoolClass.id),
        ne(studentAdmissionRequests.status, 'REJECTED'),
        ne(studentAdmissionRequests.status, 'CANCELLED'),
        ne(studentAdmissionRequests.status, 'FINALIZED'),
      ));
      const availablePlaces = Math.max(0, schoolClass.capacity - Number(enrolled?.total || 0) - Number(reserved?.total || 0));
      if (availablePlaces > 0) available.push({
        id: schoolClass.id, name: schoolClass.name, level: schoolClass.level,
        section: schoolClass.section, availablePlaces,
      });
    }
    return res.json(available);
  } catch {
    return res.status(500).json({ error: 'Impossible de charger les classes de cet établissement.' });
  }
});

// A public request is a pre-enrollment only: it never creates a user or student record.
platformRouter.post('/public/student-admission-requests', publicAdmissionLimiter, async (req, res: Response) => {
  try {
    const data = studentAdmissionSchema.parse(req.body || {});
    const birthDate = new Date(data.birthDate + 'T00:00:00.000Z');
    if (Number.isNaN(birthDate.getTime()) || birthDate.toISOString().slice(0, 10) !== data.birthDate || birthDate > new Date()) {
      return res.status(400).json({ error: 'La date de naissance doit être une date valide qui n’est pas dans le futur.' });
    }

    const [school] = await db.select({ id: organizations.id }).from(organizations)
      .where(and(eq(organizations.id, data.organizationId), eq(organizations.status, 'ACTIVE'))).limit(1);
    if (!school) return res.status(404).json({ error: 'Cet établissement n’accepte pas les demandes en ligne.' });

    const [schoolClass] = await db.select({
      id: classes.id, capacity: classes.capacity,
    }).from(classes).where(and(
      eq(classes.id, data.classId),
      eq(classes.organizationId, data.organizationId),
    )).limit(1);
    if (!schoolClass) return res.status(400).json({ error: 'La classe sélectionnée ne correspond pas à cet établissement.' });

    const trackingCode = 'SH-' + crypto.randomBytes(12).toString('hex').toUpperCase();
    const requestId = 'adm_' + crypto.randomUUID();
    await db.transaction(async (tx: any) => {
      // Serialize requests for the same class so simultaneous submissions cannot overbook capacity.
      await tx.execute(sql`SELECT id FROM classes
        WHERE id = ${data.classId} AND organization_id = ${data.organizationId}
        FOR UPDATE`);
      const [lockedClass] = await tx.select({
        id: classes.id, capacity: classes.capacity,
      }).from(classes).where(and(
        eq(classes.id, data.classId),
        eq(classes.organizationId, data.organizationId),
      )).limit(1);
      if (!lockedClass) throw new Error('La classe sélectionnée n’est plus disponible.');
      const [enrolled] = await tx.select({ total: count() }).from(students).where(and(
        eq(students.organizationId, data.organizationId),
        eq(students.classId, data.classId),
        eq(students.status, 'ENROLLED'),
      ));
      const [reserved] = await tx.select({ total: count() }).from(studentAdmissionRequests).where(and(
        eq(studentAdmissionRequests.organizationId, data.organizationId),
        eq(studentAdmissionRequests.classId, data.classId),
        ne(studentAdmissionRequests.status, 'REJECTED'),
        ne(studentAdmissionRequests.status, 'CANCELLED'),
        ne(studentAdmissionRequests.status, 'FINALIZED'),
      ));
      if (Number(enrolled?.total || 0) + Number(reserved?.total || 0) >= lockedClass.capacity) {
        throw new Error('CAPACITY_REACHED');
      }
      await tx.insert(studentAdmissionRequests).values({
        id: requestId,
        organizationId: data.organizationId,
        classId: data.classId,
        studentFirstName: data.studentFirstName,
        studentLastName: data.studentLastName,
        birthDate: data.birthDate,
        gender: data.gender,
        guardianName: data.guardianName,
        guardianPhone: data.guardianPhone,
        guardianEmail: data.guardianEmail.toLowerCase(),
        address: data.address,
        notes: data.notes,
        trackingCodeHash: hashAdmissionTrackingCode(trackingCode),
        status: 'PENDING',
      });
    });

    return res.status(201).json({
      trackingCode,
      message: 'Votre demande a été transmise à l’établissement. L’inscription ne sera définitive qu’après vérification et finalisation auprès de l’école.',
    });
  } catch (err: any) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.issues[0]?.message || 'Données invalides.' });
    if (err?.message === 'CAPACITY_REACHED') return res.status(409).json({ error: 'Cette classe ne dispose plus de place disponible.' });
    return res.status(500).json({ error: 'Impossible d’enregistrer la demande pour le moment.' });
  }
});

platformRouter.get('/public/student-admission-requests/:trackingCode', publicAdmissionStatusLimiter, async (req, res: Response) => {
  try {
    const code = String(req.params.trackingCode || '').trim().toUpperCase();
    if (!/^SH-[A-F0-9]{24}$/.test(code)) return res.status(400).json({ error: 'Code de suivi invalide.' });
    const [request] = await db.select({
      status: studentAdmissionRequests.status,
      createdAt: studentAdmissionRequests.createdAt,
      updatedAt: studentAdmissionRequests.updatedAt,
      schoolName: organizations.name,
    }).from(studentAdmissionRequests)
      .innerJoin(organizations, eq(organizations.id, studentAdmissionRequests.organizationId))
      .where(eq(studentAdmissionRequests.trackingCodeHash, hashAdmissionTrackingCode(code)))
      .limit(1);
    if (!request) return res.status(404).json({ error: 'Aucune demande ne correspond à ce code.' });
    return res.json(request);
  } catch {
    return res.status(500).json({ error: 'Impossible de consulter le suivi de la demande.' });
  }
});

// ============================================================
// PLATFORM ADMIN PROTECTED ENDPOINTS
// ============================================================

// 1. STATS OVERVIEW
platformRouter.get('/platform-admin/stats', requireAuth, requirePlatformPerm('platform.reports.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    // Total schools
    const schoolCountRes = await db
      .select({ count: count() })
      .from(organizations);

    const activeSchoolCountRes = await db
      .select({ count: count() })
      .from(organizations)
      .where(eq(organizations.status, 'ACTIVE'));

    const pendingRequestsRes = await db
      .select({ count: count() })
      .from(schoolRequests)
      .where(eq(schoolRequests.status, 'PENDING'));

    const totalUsersRes = await db.select({ count: count() }).from(users);
    const totalPersonnelRes = await db.select({ count: count() }).from(personnel);

    // Latest audit logs
    const recentAudit = await db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(10);

    res.json({
      totalSchools: Number(schoolCountRes[0]?.count || 0),
      activeSchools: Number(activeSchoolCountRes[0]?.count || 0),
      pendingRequests: Number(pendingRequestsRes[0]?.count || 0),
      totalUsers: Number(totalUsersRes[0]?.count || 0),
      totalPersonnel: Number(totalPersonnelRes[0]?.count || 0),
      recentAuditLogs: recentAudit,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 2. SCHOOLS MANAGEMENT
// List schools
platformRouter.get(['/platform-admin/schools', '/platform/schools'], requireAuth, requirePlatformPerm('platform.schools.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const status = req.query.status as string;
    const search = req.query.search as string;

    const conditions: any[] = [];
    if (status && status !== 'ALL') {
      conditions.push(eq(organizations.status, status));
    }
    if (search && search.trim()) {
      const q = `%${search.trim().toLowerCase()}%`;
      conditions.push(or(ilike(organizations.name, q), ilike(organizations.code, q)) as any);
    }

    const schoolsList = await db
      .select()
      .from(organizations)
      .where(and(...conditions))
      .orderBy(desc(organizations.createdAt));

    // Enhance with counts
    const enhanced = await Promise.all(
      schoolsList.map(async (school: any) => {
        const userCount = await db
          .select({ count: count() })
          .from(users)
          .where(eq(users.organizationId, school.id));
        const personnelCount = await db
          .select({ count: count() })
          .from(personnel)
          .where(eq(personnel.organizationId, school.id));
        const campusCount = await db
          .select({ count: count() })
          .from(campuses)
          .where(eq(campuses.organizationId, school.id));

        return {
          ...school,
          usersCount: Number(userCount[0]?.count || 0),
          personnelCount: Number(personnelCount[0]?.count || 0),
          campusesCount: Number(campusCount[0]?.count || 0),
        };
      })
    );

    res.json(enhanced);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get school detail
platformRouter.get('/platform-admin/schools/:id', requireAuth, requirePlatformPerm('platform.schools.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const schoolId = req.params.id;
    const schoolList = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, schoolId))
      .limit(1);

    if (schoolList.length === 0) {
      return res.status(404).json({ error: 'Établissement introuvable.' });
    }
    const school = schoolList[0];

    const schoolCampuses = await db
      .select()
      .from(campuses)
      .where(eq(campuses.organizationId, schoolId));

    const schoolYears = await db
      .select()
      .from(academicYears)
      .where(eq(academicYears.organizationId, schoolId));

    const schoolAdmins = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        phone: users.phone,
        institutionalId: users.institutionalId,
        isActive: users.isActive,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(and(eq(users.organizationId, schoolId), eq(users.role, 'DIRECTION')));

    const totalPersonnelCount = await db
      .select({ count: count() })
      .from(personnel)
      .where(eq(personnel.organizationId, schoolId));

    const totalUsersCount = await db
      .select({ count: count() })
      .from(users)
      .where(eq(users.organizationId, schoolId));

    const schoolLogs = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.organizationId, schoolId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(20);

    res.json({
      school,
      campuses: schoolCampuses,
      academicYears: schoolYears,
      directionUsers: schoolAdmins,
      totalPersonnel: Number(totalPersonnelCount[0]?.count || 0),
      totalUsers: Number(totalUsersCount[0]?.count || 0),
      recentLogs: schoolLogs,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Create school manually
const manualSchoolCreateSchema = z.object({
  name: z.string().min(2, 'Le nom de l’établissement est requis.'),
  code: z.string().min(2, 'Le code institutionnel est requis.'),
  address: z.string().optional().default(''),
  phone: z.string().optional().default(''),
  email: z.string().email('Email invalide.').optional().or(z.literal('')),
  currency: z.string().default('HTG'),
  responsibleName: z.string().min(2, 'Le nom du responsable Direction est requis.'),
  responsibleEmail: z.string().email('Email du responsable requis.'),
  responsiblePhone: z.string().optional().default(''),
});

platformRouter.post('/platform-admin/schools', requireAuth, requirePlatformPerm('platform.schools.create'), requireReauth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const data = manualSchoolCreateSchema.parse(req.body);
    const cleanCode = data.code.trim().toUpperCase();

    // Check code uniqueness
    const existing = await db
      .select()
      .from(organizations)
      .where(eq(organizations.code, cleanCode))
      .limit(1);

    if (existing.length > 0) {
      return res.status(400).json({ error: 'Un établissement avec ce code existe déjà.' });
    }

    const orgId = 'org_' + crypto.randomUUID();
    const currentYear = new Date().getFullYear();
    const academicYearId = 'ay_' + crypto.randomUUID();
    const campusId = 'cmp_' + crypto.randomUUID();
    const cashRegisterId = 'cr_' + crypto.randomUUID();

    // Generate secure single-use Direction invitation code
    const invitation = generateActivationCode('DIR');

    await db.transaction(async (tx: any) => {
      // 1. Organization
      await tx.insert(organizations).values({
        id: orgId,
        name: data.name,
        code: cleanCode,
        address: data.address || '',
        phone: data.phone || '',
        email: data.email || '',
        currency: data.currency || 'HTG',
        status: 'ACTIVE',
      });

      // 2. Default Campus
      await tx.insert(campuses).values({
        id: campusId,
        organizationId: orgId,
        name: 'Campus Principal',
        address: data.address || '',
      });

      // 3. Academic Year & 3 Terms
      await tx.insert(academicYears).values({
        id: academicYearId,
        organizationId: orgId,
        name: `${currentYear}-${currentYear + 1}`,
        startDate: `${currentYear}-09-01`,
        endDate: `${currentYear + 1}-06-30`,
        isCurrent: true,
        status: 'ACTIVE',
      });

      await tx.insert(terms).values([
        { id: 'trm_' + crypto.randomUUID(), academicYearId, name: '1er Trimestre', termNumber: 1, startDate: `${currentYear}-09-01`, endDate: `${currentYear}-12-15` },
        { id: 'trm_' + crypto.randomUUID(), academicYearId, name: '2ème Trimestre', termNumber: 2, startDate: `${currentYear + 1}-01-05`, endDate: `${currentYear + 1}-03-31` },
        { id: 'trm_' + crypto.randomUUID(), academicYearId, name: '3ème Trimestre', termNumber: 3, startDate: `${currentYear + 1}-04-01`, endDate: `${currentYear + 1}-06-30` },
      ]);

      // 4. Default Personnel Functions
      const defaultFunctions = [
        { name: 'Professeur', description: 'Enseignant titulaire ou vacataire', isTeaching: true },
        { name: 'Comptable', description: 'Gestion de la comptabilité et de la caisse', isTeaching: false },
        { name: 'Secrétaire', description: 'Secrétariat et accueil administratif', isTeaching: false },
        { name: 'Surveillant', description: 'Discipline et encadrement des élèves', isTeaching: false },
        { name: 'Responsable administratif', description: 'Coordination générale', isTeaching: false },
        { name: 'Bibliothécaire', description: 'Gestion du fonds documentaire', isTeaching: false },
        { name: 'Technicien', description: 'Maintenance informatique et logistique', isTeaching: false },
        { name: 'Chauffeur', description: 'Transport scolaire', isTeaching: false },
        { name: 'Agent d’entretien', description: 'Hygiène et entretien des locaux', isTeaching: false },
        { name: 'Autre', description: 'Fonction spécifique', isTeaching: false },
      ];

      for (const fn of defaultFunctions) {
        await tx.insert(personnelFunctions).values({
          id: 'pfn_' + crypto.randomUUID(),
          organizationId: orgId,
          name: fn.name,
          description: fn.description,
          isTeaching: fn.isTeaching,
        });
      }

      // 5. Default Departments
      const defaultDepts = [
        { name: 'Pédagogie', description: 'Corps enseignant et encadrement académique' },
        { name: 'Administration', description: 'Gestion administrative et vie scolaire' },
        { name: 'Finance & Comptabilité', description: 'Caisse, facturation et paie' },
        { name: 'Services Généraux', description: 'Maintenance, transport et sécurité' },
      ];

      for (const d of defaultDepts) {
        await tx.insert(personnelDepartments).values({
          id: 'pdp_' + crypto.randomUUID(),
          organizationId: orgId,
          name: d.name,
          description: d.description,
        });
      }

      // 6. Cash Register & Chart of Accounts
      await tx.insert(cashRegisters).values({
        id: cashRegisterId,
        organizationId: orgId,
        name: 'Caisse Principale',
        currentBalance: '0.00',
        isOpen: false,
      });

      await tx.insert(accounts).values([
        { id: 'acc_caisse_' + crypto.randomUUID(), organizationId: orgId, code: '531', name: 'Caisse Principale (Espèces)', type: 'ASSET' },
        { id: 'acc_scolarite_' + crypto.randomUUID(), organizationId: orgId, code: '706', name: 'Produits de scolarité', type: 'REVENUE' },
        { id: 'acc_creance_' + crypto.randomUUID(), organizationId: orgId, code: '411', name: 'Créances élèves & familles', type: 'ASSET' },
        { id: 'acc_fournisseurs_' + crypto.randomUUID(), organizationId: orgId, code: '401', name: 'Fournisseurs', type: 'LIABILITY' },
        { id: 'acc_charges_' + crypto.randomUUID(), organizationId: orgId, code: '601', name: 'Achats et fournitures', type: 'EXPENSE' },
      ]);

      // 7. Direction Invitation Token (Single-use, hashed)
      await tx.insert(activationCodes).values({
        id: 'act_' + crypto.randomUUID(),
        organizationId: orgId,
        codeHash: invitation.codeHash,
        codeMasked: invitation.codeMasked,
        role: 'DIRECTION',
        targetIdentifier: 'DIR-001',
        targetName: data.responsibleName,
        expiresAt: invitation.expiresAt,
        isRevoked: false,
        isUsed: false,
      });

      // 8. Audit Log
      await tx.insert(auditLogs).values({
        id: 'aud_' + crypto.randomUUID(),
        organizationId: orgId,
        userId: req.user!.id,
        action: 'PLATFORM_CREATE_SCHOOL',
        entity: 'ORGANIZATION',
        entityId: orgId,
        details: `Création de l'établissement ${data.name} (${cleanCode}) par le Platform Admin`,
        ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1',
      });
    });

    res.status(201).json({
      success: true,
      message: 'Établissement créé avec succès et invitation Direction générée.',
      organizationId: orgId,
      code: cleanCode,
      invitation: {
        rawCode: invitation.rawCode,
        maskedCode: invitation.codeMasked,
        expiresAt: invitation.expiresAt.toISOString(),
        recipient: data.responsibleName,
        email: data.responsibleEmail,
        activationUrl: `/auth/activate?code=${invitation.rawCode}`,
      },
    });
  } catch (err: any) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({ error: (err as any).issues?.[0]?.message || 'Données invalides.' });
    }
    res.status(500).json({ error: err.message });
  }
});

// Update school
platformRouter.patch('/platform-admin/schools/:id', requireAuth, requirePlatformPerm('platform.schools.update'), requireReauth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const schoolId = req.params.id;
    const { name, address, phone, email, currency } = req.body;

    const existing = await db.select().from(organizations).where(eq(organizations.id, schoolId)).limit(1);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'Établissement introuvable.' });
    }

    await db
      .update(organizations)
      .set({
        name: name !== undefined ? name : existing[0].name,
        address: address !== undefined ? address : existing[0].address,
        phone: phone !== undefined ? phone : existing[0].phone,
        email: email !== undefined ? email : existing[0].email,
        currency: currency !== undefined ? currency : existing[0].currency,
      })
      .where(eq(organizations.id, schoolId));

    await logAudit({
      organizationId: schoolId,
      userId: req.user!.id,
      action: 'PLATFORM_UPDATE_SCHOOL',
      entity: 'ORGANIZATION',
      entityId: schoolId,
      details: `Mise à jour des coordonnées de l'établissement par le Platform Admin`,
      ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '',
    });

    res.json({ success: true, message: 'Établissement mis à jour avec succès.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Suspend school
platformRouter.post(['/platform-admin/schools/:id/suspend', '/platform/schools/:id/suspend'], requireAuth, requirePlatformPerm('platform.schools.suspend'), requireReauth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const schoolId = req.params.id;
    const { reason } = req.body;

    await db.transaction(async (tx: any) => {
      await tx
        .update(organizations)
        .set({ status: 'SUSPENDED' })
        .where(eq(organizations.id, schoolId));

      // Revoke all active sessions for this organization
      await tx
        .update(sessions)
        .set({ isRevoked: true })
        .where(eq(sessions.organizationId, schoolId));

      await tx.insert(auditLogs).values({
        id: 'aud_' + crypto.randomUUID(),
        organizationId: schoolId,
        userId: req.user!.id,
        action: 'PLATFORM_SUSPEND_SCHOOL',
        entity: 'ORGANIZATION',
        entityId: schoolId,
        details: `Suspension de l'établissement par le Platform Admin. Motif : ${reason || 'Non précisé'}`,
        ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '',
      });
    });

    res.json({ success: true, message: 'Établissement suspendu et sessions révoquées.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Archive school
platformRouter.post('/platform-admin/schools/:id/archive', requireAuth, requirePlatformPerm('platform.schools.archive'), requireReauth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const schoolId = req.params.id;

    await db.transaction(async (tx: any) => {
      await tx
        .update(organizations)
        .set({ status: 'ARCHIVED' })
        .where(eq(organizations.id, schoolId));

      // Revoke all active sessions
      await tx
        .update(sessions)
        .set({ isRevoked: true })
        .where(eq(sessions.organizationId, schoolId));

      await tx.insert(auditLogs).values({
        id: 'aud_' + crypto.randomUUID(),
        organizationId: schoolId,
        userId: req.user!.id,
        action: 'PLATFORM_ARCHIVE_SCHOOL',
        entity: 'ORGANIZATION',
        entityId: schoolId,
        details: `Archivage de l'établissement par le Platform Admin`,
        ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '',
      });
    });

    res.json({ success: true, message: 'Établissement archivé avec succès.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Reactivate school
platformRouter.post('/platform-admin/schools/:id/reactivate', requireAuth, requirePlatformPerm('platform.schools.update'), requireReauth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const schoolId = req.params.id;

    await db
      .update(organizations)
      .set({ status: 'ACTIVE' })
      .where(eq(organizations.id, schoolId));

    await logAudit({
      organizationId: schoolId,
      userId: req.user!.id,
      action: 'PLATFORM_REACTIVATE_SCHOOL',
      entity: 'ORGANIZATION',
      entityId: schoolId,
      details: `Réactivation de l'établissement par le Platform Admin`,
      ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '',
    });

    res.json({ success: true, message: 'Établissement réactivé avec succès.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================
// 3. SCHOOL REQUESTS WORKFLOW (Prompt Section 7 & 8)
// ============================================================

// List requests
platformRouter.get('/platform-admin/school-requests', requireAuth, requirePlatformPerm('platform.requests.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const status = req.query.status as string;
    const search = req.query.search as string;

    const conditions: any[] = [];
    if (status && status !== 'ALL') {
      conditions.push(eq(schoolRequests.status, status as any));
    }
    if (search && search.trim()) {
      const q = `%${search.trim().toLowerCase()}%`;
      conditions.push(or(ilike(schoolRequests.institutionName, q), ilike(schoolRequests.city, q), ilike(schoolRequests.email, q)));
    }

    const requests = await db
      .select()
      .from(schoolRequests)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(schoolRequests.createdAt));

    res.json(requests);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get request detail
platformRouter.get('/platform-admin/school-requests/:id', requireAuth, requirePlatformPerm('platform.requests.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const reqList = await db
      .select()
      .from(schoolRequests)
      .where(eq(schoolRequests.id, req.params.id))
      .limit(1);

    if (reqList.length === 0) {
      return res.status(404).json({ error: 'Demande introuvable.' });
    }

    res.json(reqList[0]);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Change request status (UNDER_REVIEW, CONTACTED, NEEDS_INFORMATION, CANCELLED)
platformRouter.patch('/platform-admin/school-requests/:id/status', requireAuth, requirePlatformPerm('platform.requests.review'), requireReauth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { status, reviewNotes } = req.body;
    const allowed = ['PENDING', 'UNDER_REVIEW', 'CONTACTED', 'NEEDS_INFORMATION', 'CANCELLED'];
    if (!allowed.includes(status)) {
      return res.status(400).json({ error: `Statut non autorisé par cette route. Statuts valides : ${allowed.join(', ')}` });
    }

    const targetList = await db.select().from(schoolRequests).where(eq(schoolRequests.id, req.params.id)).limit(1);
    if (targetList.length === 0) {
      return res.status(404).json({ error: 'Demande introuvable.' });
    }

    await db
      .update(schoolRequests)
      .set({
        status,
        reviewNotes: reviewNotes !== undefined ? reviewNotes : targetList[0].reviewNotes,
        reviewedByUserId: req.user!.id,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(schoolRequests.id, req.params.id));

    res.json({ success: true, message: `Statut mis à jour vers '${status}'.` });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Reject request
platformRouter.post('/platform-admin/school-requests/:id/reject', requireAuth, requirePlatformPerm('platform.requests.reject'), requireReauth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { reviewNotes } = req.body;
    const targetList = await db.select().from(schoolRequests).where(eq(schoolRequests.id, req.params.id)).limit(1);
    if (targetList.length === 0) {
      return res.status(404).json({ error: 'Demande introuvable.' });
    }

    await db
      .update(schoolRequests)
      .set({
        status: 'REJECTED',
        reviewNotes: reviewNotes || 'Demande rejetée par l’administration de la plateforme.',
        reviewedByUserId: req.user!.id,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(schoolRequests.id, req.params.id));

    await logAudit({
      organizationId: null,
      userId: req.user!.id,
      action: 'PLATFORM_REJECT_REQUEST',
      entity: 'SCHOOL_REQUEST',
      entityId: req.params.id,
      details: `Rejet de la demande pour ${targetList[0].institutionName}. Motif: ${reviewNotes || 'Non spécifié'}`,
      ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '',
    });

    res.json({ success: true, message: 'Demande rejetée avec succès.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * SECTION 8: APPROBATION D’UN ÉTABLISSEMENT
 * Atomic transactional operation:
 * 1. Vérifier la demande
 * 2. Créer l'établissement
 * 3. Créer la configuration initiale (campus, années, trimestres, fonctions, départements, caisse, comptes)
 * 4. Créer l'invitation Direction (token single-use, hashé, expirant, révocable)
 * 5. Mettre à jour la demande -> APPROVED
 * 6. Enregistrer dans l'audit
 * 7. Rollback automatique en cas d'échec
 */
platformRouter.post('/platform-admin/school-requests/:id/approve', requireAuth, requirePlatformPerm('platform.requests.approve'), requireReauth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const requestId = req.params.id;
    const { customSchoolCode } = req.body;

    const requestList = await db
      .select()
      .from(schoolRequests)
      .where(eq(schoolRequests.id, requestId))
      .limit(1);

    if (requestList.length === 0) {
      return res.status(404).json({ error: 'Demande d’ouverture introuvable.' });
    }

    const schoolReq = requestList[0];
    if (schoolReq.status === 'APPROVED') {
      return res.status(400).json({ error: 'Cette demande a déjà été approuvée.' });
    }

    // Generate or clean school code using cryptographically secure random integers
    let schoolCode = customSchoolCode ? customSchoolCode.trim().toUpperCase() : '';
    if (!schoolCode) {
      const words = schoolReq.institutionName.replace(/[^a-zA-Z0-9\s]/g, '').trim().split(/\s+/);
      const prefix = words.map((w: string) => w[0]).join('').slice(0, 4).toUpperCase() || 'SCH';
      const randomDigits = crypto.randomInt(100, 1000);
      schoolCode = `${prefix}${randomDigits}`;
    }

    // Check code collision with retry loop and cryptographically secure suffix
    for (let attempt = 0; attempt < 10; attempt++) {
      const existingOrg = await db.select().from(organizations).where(eq(organizations.code, schoolCode)).limit(1);
      if (existingOrg.length === 0) {
        break;
      }
      schoolCode = `${schoolCode}-${crypto.randomInt(10, 100)}`;
    }

    const orgId = 'org_' + crypto.randomUUID();
    const currentYear = new Date().getFullYear();
    const academicYearId = 'ay_' + crypto.randomUUID();
    const campusId = 'cmp_' + crypto.randomUUID();
    const cashRegisterId = 'cr_' + crypto.randomUUID();

    // Section 9: Direction invitation token (single use, hash-only, expiring)
    const invitation = generateActivationCode('DIR');

    // Execute atomic transaction
    await db.transaction(async (tx: any) => {
      // 1. Create Organization
      await tx.insert(organizations).values({
        id: orgId,
        name: schoolReq.institutionName,
        code: schoolCode,
        address: `${schoolReq.address}, ${schoolReq.city} (${schoolReq.department})`,
        phone: schoolReq.phone,
        email: schoolReq.email,
        currency: 'HTG',
        status: 'ACTIVE',
      });

      // 2. Initial Campus
      await tx.insert(campuses).values({
        id: campusId,
        organizationId: orgId,
        name: 'Campus Principal',
        address: `${schoolReq.address}, ${schoolReq.city}`,
      });

      // 3. Academic Year & 3 Terms
      await tx.insert(academicYears).values({
        id: academicYearId,
        organizationId: orgId,
        name: `${currentYear}-${currentYear + 1}`,
        startDate: `${currentYear}-09-01`,
        endDate: `${currentYear + 1}-06-30`,
        isCurrent: true,
        status: 'ACTIVE',
      });

      await tx.insert(terms).values([
        { id: 'trm_' + crypto.randomUUID(), academicYearId, name: '1er Trimestre', termNumber: 1, startDate: `${currentYear}-09-01`, endDate: `${currentYear}-12-15` },
        { id: 'trm_' + crypto.randomUUID(), academicYearId, name: '2ème Trimestre', termNumber: 2, startDate: `${currentYear + 1}-01-05`, endDate: `${currentYear + 1}-03-31` },
        { id: 'trm_' + crypto.randomUUID(), academicYearId, name: '3ème Trimestre', termNumber: 3, startDate: `${currentYear + 1}-04-01`, endDate: `${currentYear + 1}-06-30` },
      ]);

      // 4. Default Personnel Functions
      const defaultFunctions = [
        { name: 'Professeur', description: 'Enseignant titulaire ou vacataire', isTeaching: true },
        { name: 'Comptable', description: 'Gestion de la comptabilité et de la caisse', isTeaching: false },
        { name: 'Secrétaire', description: 'Secrétariat et accueil administratif', isTeaching: false },
        { name: 'Surveillant', description: 'Discipline et encadrement des élèves', isTeaching: false },
        { name: 'Responsable administratif', description: 'Coordination générale', isTeaching: false },
        { name: 'Bibliothécaire', description: 'Gestion du fonds documentaire', isTeaching: false },
        { name: 'Technicien', description: 'Maintenance informatique et logistique', isTeaching: false },
        { name: 'Chauffeur', description: 'Transport scolaire', isTeaching: false },
        { name: 'Agent d’entretien', description: 'Hygiène et entretien des locaux', isTeaching: false },
        { name: 'Autre', description: 'Fonction spécifique', isTeaching: false },
      ];

      for (const fn of defaultFunctions) {
        await tx.insert(personnelFunctions).values({
          id: 'pfn_' + crypto.randomUUID(),
          organizationId: orgId,
          name: fn.name,
          description: fn.description,
          isTeaching: fn.isTeaching,
        });
      }

      // 5. Default Personnel Departments
      const defaultDepts = [
        { name: 'Pédagogie', description: 'Corps enseignant et encadrement académique' },
        { name: 'Administration', description: 'Gestion administrative et vie scolaire' },
        { name: 'Finance & Comptabilité', description: 'Caisse, facturation et paie' },
        { name: 'Services Généraux', description: 'Maintenance, transport et sécurité' },
      ];

      for (const d of defaultDepts) {
        await tx.insert(personnelDepartments).values({
          id: 'pdp_' + crypto.randomUUID(),
          organizationId: orgId,
          name: d.name,
          description: d.description,
        });
      }

      // 6. Cash Register & Chart of Accounts
      await tx.insert(cashRegisters).values({
        id: cashRegisterId,
        organizationId: orgId,
        name: 'Caisse Principale',
        currentBalance: '0.00',
        isOpen: false,
      });

      await tx.insert(accounts).values([
        { id: 'acc_caisse_' + crypto.randomUUID(), organizationId: orgId, code: '531', name: 'Caisse Principale (Espèces)', type: 'ASSET' },
        { id: 'acc_scolarite_' + crypto.randomUUID(), organizationId: orgId, code: '706', name: 'Produits de scolarité', type: 'REVENUE' },
        { id: 'acc_creance_' + crypto.randomUUID(), organizationId: orgId, code: '411', name: 'Créances élèves & familles', type: 'ASSET' },
        { id: 'acc_fournisseurs_' + crypto.randomUUID(), organizationId: orgId, code: '401', name: 'Fournisseurs', type: 'LIABILITY' },
        { id: 'acc_charges_' + crypto.randomUUID(), organizationId: orgId, code: '601', name: 'Achats et fournitures', type: 'EXPENSE' },
      ]);

      // 7. Direction Invitation Token (activation code stored as hash only)
      await tx.insert(activationCodes).values({
        id: 'act_' + crypto.randomUUID(),
        organizationId: orgId,
        codeHash: invitation.codeHash,
        codeMasked: invitation.codeMasked,
        role: 'DIRECTION',
        targetIdentifier: 'DIR-001',
        targetName: schoolReq.responsibleName,
        expiresAt: invitation.expiresAt,
        isRevoked: false,
        isUsed: false,
      });

      // 8. Update School Request Status to APPROVED
      await tx
        .update(schoolRequests)
        .set({
          status: 'APPROVED',
          approvedOrganizationId: orgId,
          reviewedByUserId: req.user!.id,
          reviewedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(schoolRequests.id, requestId));

      // 9. Immutable Audit Log
      await tx.insert(auditLogs).values({
        id: 'aud_' + crypto.randomUUID(),
        organizationId: orgId,
        userId: req.user!.id,
        action: 'PLATFORM_APPROVE_SCHOOL_REQUEST',
        entity: 'SCHOOL_REQUEST',
        entityId: requestId,
        details: `Approbation atomique de la demande d'ouverture. Établissement créé : ${schoolReq.institutionName} (${schoolCode}) et invitation Direction générée pour ${schoolReq.responsibleName}.`,
        ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '',
      });
    });

    res.status(200).json({
      success: true,
      message: 'Demande approuvée avec succès et établissement provisionné.',
      organization: {
        id: orgId,
        name: schoolReq.institutionName,
        code: schoolCode,
        email: schoolReq.email,
        phone: schoolReq.phone,
      },
      invitation: {
        rawCode: invitation.rawCode,
        maskedCode: invitation.codeMasked,
        expiresAt: invitation.expiresAt.toISOString(),
        responsibleName: schoolReq.responsibleName,
        responsibleEmail: schoolReq.email,
        activationUrl: `/auth/activate?code=${invitation.rawCode}`,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Erreur lors de l’approbation de la demande.' });
  }
});

// ============================================================
// 4. PLATFORM AUDIT, USERS, REPORTS & SECURITY
// ============================================================

// Users list
platformRouter.get('/platform-admin/users', requireAuth, requirePlatformPerm('platform.users.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const role = req.query.role as string;
    const search = req.query.search as string;

    const conditions: any[] = [];
    if (role && role !== 'ALL') {
      conditions.push(eq(users.role, role as any));
    }
    if (search && search.trim()) {
      const q = `%${search.trim().toLowerCase()}%`;
      conditions.push(or(ilike(users.fullName, q), ilike(users.email, q), ilike(users.institutionalId, q)));
    }

    const userList = await db
      .select({
        id: users.id,
        organizationId: users.organizationId,
        institutionalId: users.institutionalId,
        email: users.email,
        role: users.role,
        fullName: users.fullName,
        phone: users.phone,
        isActive: users.isActive,
        createdAt: users.createdAt,
        organizationName: organizations.name,
        organizationCode: organizations.code,
      })
      .from(users)
      .leftJoin(organizations, eq(organizations.id, users.organizationId))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(users.createdAt))
      .limit(100);

    res.json(userList);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Suspend or reactivate a school user. Platform identities are deliberately excluded.
platformRouter.patch('/platform-admin/users/:id/status', requireAuth, requirePlatformPerm('platform.users.manage'), requireReauth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (typeof req.body?.isActive !== 'boolean') {
      return res.status(400).json({ error: 'Le champ isActive doit être booléen.' });
    }
    const targetId = req.params.id;
    const platformTarget = await db.select({ id: platformIdentities.id }).from(platformIdentities)
      .where(eq(platformIdentities.userId, targetId)).limit(1);
    if (platformTarget.length) {
      return res.status(403).json({ error: 'La gestion du compte propriétaire de la plateforme exige une procédure de récupération dédiée.' });
    }
    const [target] = await db.update(users).set({ isActive: req.body.isActive })
      .where(and(eq(users.id, targetId), sql`${users.organizationId} IS NOT NULL`))
      .returning({ id: users.id, organizationId: users.organizationId, fullName: users.fullName, isActive: users.isActive });
    if (!target) return res.status(404).json({ error: 'Compte scolaire introuvable.' });
    if (!req.body.isActive) {
      await db.update(sessions).set({ isRevoked: true }).where(eq(sessions.userId, targetId));
    }
    await logAudit({
      organizationId: null, userId: req.user!.id,
      action: req.body.isActive ? 'PLATFORM_USER_REACTIVATED' : 'PLATFORM_USER_SUSPENDED',
      entity: 'USER', entityId: targetId,
      details: `Compte scolaire ${target.fullName} (${target.organizationId}) ${req.body.isActive ? 'réactivé' : 'suspendu'} par le Platform Admin.`,
      ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '',
    });
    return res.json(target);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Impossible de modifier le statut du compte.' });
  }
});

// Platform identities and explicit permission management
platformRouter.get('/platform-admin/identities', requireAuth, requirePlatformPerm('platform.security.manage'), async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const identities = await db.select({
      id: platformIdentities.id,
      userId: platformIdentities.userId,
      status: platformIdentities.status,
      mfaEnabled: platformIdentities.mfaEnabled,
      createdAt: platformIdentities.createdAt,
      lastLoginAt: platformIdentities.lastLoginAt,
      fullName: users.fullName,
      email: users.email,
    }).from(platformIdentities).innerJoin(users, eq(users.id, platformIdentities.userId))
      .orderBy(desc(platformIdentities.createdAt));
    const permissions = await db.select().from(platformPermissions);
    const permissionMap = new Map<string, string[]>();
    for (const permission of permissions) {
      const list = permissionMap.get(permission.platformIdentityId) || [];
      list.push(permission.permission);
      permissionMap.set(permission.platformIdentityId, list);
    }
    return res.json(identities.map((identity) => ({
      ...identity,
      permissions: permissionMap.get(identity.id) || [],
    })));
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Impossible de charger les identités plateforme.' });
  }
});

platformRouter.patch('/platform-admin/identities/:id/permissions', requireAuth, requirePlatformPerm('platform.security.manage'), requireReauth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const requested = req.body?.permissions;
    if (!Array.isArray(requested) || requested.some((permission) => typeof permission !== 'string' || !ALL_PLATFORM_PERMISSIONS.includes(permission as any))) {
      return res.status(400).json({ error: 'La liste contient une permission invalide.' });
    }
    const identityRows = await db.select().from(platformIdentities)
      .where(eq(platformIdentities.id, req.params.id)).limit(1);
    const identity = identityRows[0];
    if (!identity) return res.status(404).json({ error: 'Identité plateforme introuvable.' });
    if (identity.status !== 'ACTIVE') return res.status(409).json({ error: 'Réactivez cette identité avant de modifier ses permissions.' });
    if (identity.userId === req.user!.id && !requested.includes('platform.security.manage')) {
      return res.status(400).json({ error: 'Vous ne pouvez pas retirer votre propre accès à la gestion de sécurité.' });
    }
    const normalized = [...new Set(requested as string[])];
    await db.transaction(async (tx: any) => {
      await tx.delete(platformPermissions).where(eq(platformPermissions.platformIdentityId, identity.id));
      for (const permission of normalized) {
        await tx.insert(platformPermissions).values({
          id: 'perm_' + crypto.randomUUID(),
          platformIdentityId: identity.id,
          permission,
        });
      }
    });
    await logAudit({
      organizationId: null,
      userId: req.user!.id,
      action: 'PLATFORM_PERMISSIONS_UPDATED',
      entity: 'PLATFORM_IDENTITY',
      entityId: identity.id,
      details: `Permissions de l’identité ${identity.userId} mises à jour (${normalized.length} permission(s)).`,
      ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '',
    });
    return res.json({ success: true, identityId: identity.id, permissions: normalized });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Impossible de modifier les permissions.' });
  }
});


const platformStudentCreateSchema = z.object({
  firstName: z.string().trim().min(2).max(100),
  lastName: z.string().trim().min(2).max(100),
  gender: z.enum(['M', 'F']),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  matricule: z.string().trim().max(60).optional().default(''),
  classId: z.string().trim().optional().default(''),
});

const platformPersonnelCreateSchema = z.object({
  role: z.enum(['DIRECTION', 'PROFESSEUR', 'ADMINISTRATION', 'COMPTABILITE', 'RH', 'SERVICES_SCOLAIRES']),
  matricule: z.string().trim().min(2).max(60),
  firstName: z.string().trim().min(2).max(100),
  lastName: z.string().trim().min(2).max(100),
  gender: z.enum(['M', 'F']),
  email: z.string().trim().email().optional().or(z.literal('')).default(''),
  phone: z.string().trim().max(40).optional().default(''),
  functionTitle: z.string().trim().min(2).max(120),
  departmentName: z.string().trim().max(120).optional().default(''),
  contractType: z.enum(['CDI', 'CDD', 'TEMPORAIRE', 'VACATAIRE', 'STAGIAIRE']).default('CDI'),
  contractStartDate: z.string().trim().max(10).optional().default(''),
  contractEndDate: z.string().trim().max(10).optional().default(''),
  specialty: z.string().trim().max(120).optional().default(''),
});

platformRouter.get('/platform-admin/schools/:organizationId/classes',
  requireAuth, requirePlatformPerm('platform.users.manage'),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const organizationId = req.params.organizationId;
      const [school] = await db.select({ id: organizations.id, status: organizations.status })
        .from(organizations).where(eq(organizations.id, organizationId)).limit(1);
      if (!school) return res.status(404).json({ error: 'Établissement introuvable.' });
      if (school.status !== 'ACTIVE') return res.status(409).json({ error: 'Cet établissement n’est pas actif.' });
      const rows = await db.select({ id: classes.id, name: classes.name, level: classes.level, section: classes.section })
        .from(classes).where(eq(classes.organizationId, organizationId)).orderBy(classes.name);
      return res.json(rows);
    } catch (error: any) {
      return res.status(500).json({ error: error.message || 'Impossible de charger les classes.' });
    }
  }
);

platformRouter.post('/platform-admin/schools/:organizationId/students',
  requireAuth, requirePlatformPerm('platform.users.manage'), requireReauth,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const organizationId = req.params.organizationId;
      const data = platformStudentCreateSchema.parse(req.body);
      const [school] = await db.select({ id: organizations.id, status: organizations.status })
        .from(organizations).where(eq(organizations.id, organizationId)).limit(1);
      if (!school) return res.status(404).json({ error: 'Établissement introuvable.' });
      if (school.status !== 'ACTIVE') return res.status(409).json({ error: 'Impossible de créer un élève dans un établissement inactif.' });

      const date = new Date(data.birthDate + 'T00:00:00.000Z');
      if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== data.birthDate) {
        return res.status(400).json({ error: 'La date de naissance est invalide.' });
      }
      if (data.classId) {
        const [classRecord] = await db.select({ id: classes.id }).from(classes)
          .where(and(eq(classes.id, data.classId), eq(classes.organizationId, organizationId))).limit(1);
        if (!classRecord) return res.status(400).json({ error: 'La classe sélectionnée n’appartient pas à cet établissement.' });
      }

      const matricule = data.matricule || 'ELV-' + new Date().getFullYear() + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();
      const cleanMatricule = matricule.toUpperCase();
      const [duplicate] = await db.select({ id: students.id }).from(students)
        .where(and(eq(students.organizationId, organizationId), eq(students.matricule, cleanMatricule))).limit(1);
      const [existingAccount] = await db.select({ id: users.id }).from(users)
        .where(and(eq(users.organizationId, organizationId), eq(users.institutionalId, cleanMatricule))).limit(1);
      if (duplicate || existingAccount) return res.status(409).json({ error: 'Ce matricule est déjà utilisé dans cet établissement.' });

      const studentId = 'std_' + crypto.randomUUID();
      const invitation = generateActivationCode('ACT-ELV');
      await db.transaction(async (tx: any) => {
        await tx.insert(students).values({
          id: studentId, organizationId, matricule: cleanMatricule,
          firstName: data.firstName, lastName: data.lastName, gender: data.gender,
          birthDate: data.birthDate, classId: data.classId || null, status: 'ENROLLED',
        });
        await tx.insert(activationCodes).values({
          id: 'act_' + crypto.randomUUID(), organizationId,
          codeHash: invitation.codeHash, codeMasked: invitation.codeMasked,
          role: 'ELEVE', targetIdentifier: cleanMatricule,
          targetName: data.firstName + ' ' + data.lastName,
          expiresAt: invitation.expiresAt, isRevoked: false, isUsed: false,
        });
      });
      await logAudit({
        organizationId, userId: req.user!.id, action: 'PLATFORM_CREATE_STUDENT',
        entity: 'STUDENT', entityId: studentId,
        details: 'Création d’un dossier élève par le Super Admin de la plateforme.',
        ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '',
      });
      return res.status(201).json({
        id: studentId, organizationId, firstName: data.firstName, lastName: data.lastName,
        matricule: cleanMatricule, activationCode: invitation.rawCode,
        activationExpiresAt: invitation.expiresAt,
      });
    } catch (error: any) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.issues[0]?.message || 'Données élève invalides.' });
      return res.status(500).json({ error: error.message || 'Impossible de créer le dossier élève.' });
    }
  }
);

platformRouter.post('/platform-admin/schools/:organizationId/personnel',
  requireAuth, requirePlatformPerm('platform.users.manage'), requireReauth,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const organizationId = req.params.organizationId;
      const data = platformPersonnelCreateSchema.parse(req.body);
      const [school] = await db.select({ id: organizations.id, status: organizations.status })
        .from(organizations).where(eq(organizations.id, organizationId)).limit(1);
      if (!school) return res.status(404).json({ error: 'Établissement introuvable.' });
      if (school.status !== 'ACTIVE') return res.status(409).json({ error: 'Impossible d’ajouter du personnel dans un établissement inactif.' });

      const matricule = data.matricule.toUpperCase();
      const [duplicate] = await db.select({ id: personnel.id }).from(personnel)
        .where(and(eq(personnel.organizationId, organizationId), eq(personnel.matricule, matricule))).limit(1);
      const [existingAccount] = await db.select({ id: users.id }).from(users)
        .where(and(eq(users.organizationId, organizationId), eq(users.institutionalId, matricule))).limit(1);
      if (duplicate || existingAccount) return res.status(409).json({ error: 'Ce matricule est déjà utilisé dans cet établissement.' });
      if (data.email) {
        const normalizedEmail = data.email.toLowerCase();
        const [emailOwner] = await db.select({ id: users.id }).from(users)
          .where(and(eq(users.organizationId, organizationId), eq(users.email, normalizedEmail))).limit(1);
        const [personnelEmailOwner] = await db.select({ id: personnel.id }).from(personnel)
          .where(and(eq(personnel.organizationId, organizationId), eq(personnel.email, normalizedEmail))).limit(1);
        if (emailOwner || personnelEmailOwner) return res.status(409).json({ error: 'Cet email est déjà utilisé dans cet établissement.' });
      }
      let replaceBootstrapDirectionInvitation = false;
      if (data.role === 'DIRECTION') {
        const [existingDirection] = await db.select({ id: users.id }).from(users)
          .where(and(eq(users.organizationId, organizationId), eq(users.role, 'DIRECTION'), eq(users.isActive, true))).limit(1);
        const pendingDirections = await db.select({
          id: activationCodes.id,
          targetIdentifier: activationCodes.targetIdentifier,
        }).from(activationCodes)
          .where(and(
            eq(activationCodes.organizationId, organizationId),
            eq(activationCodes.role, 'DIRECTION'),
            eq(activationCodes.isUsed, false),
            eq(activationCodes.isRevoked, false),
            gt(activationCodes.expiresAt, new Date()),
          ));
        // School creation creates a temporary bootstrap invitation for the initial
        // director using the reserved identifier DIR-001. When the Platform Admin
        // later registers the real director with the school's actual matricule,
        // replace that bootstrap invitation instead of incorrectly blocking the
        // operation as if a second director already existed.
        const hasNonBootstrapInvitation = pendingDirections.some(
          (invitation) => invitation.targetIdentifier !== 'DIR-001',
        );
        if (existingDirection || hasNonBootstrapInvitation) {
          return res.status(409).json({
            error: 'Un compte de Direction actif ou une invitation personnalisée de Direction existe déjà dans cet établissement.',
          });
        }
        replaceBootstrapDirectionInvitation = pendingDirections.some(
          (invitation) => invitation.targetIdentifier === 'DIR-001',
        );
      }

      const personnelId = 'per_' + crypto.randomUUID();
      const invitation = generateActivationCode(data.role === 'DIRECTION' ? 'DIR' : data.role === 'PROFESSEUR' ? 'PERS-PROF' : 'PERS');
      await db.transaction(async (tx: any) => {
        if (replaceBootstrapDirectionInvitation) {
          await tx.update(activationCodes).set({ isRevoked: true }).where(and(
            eq(activationCodes.organizationId, organizationId),
            eq(activationCodes.role, 'DIRECTION'),
            eq(activationCodes.targetIdentifier, 'DIR-001'),
            eq(activationCodes.isUsed, false),
            eq(activationCodes.isRevoked, false),
          ));
        }
        await tx.insert(personnel).values({
          id: personnelId, organizationId, userId: null, matricule,
          firstName: data.firstName, lastName: data.lastName, gender: data.gender,
          email: data.email.toLowerCase(), phone: data.phone, nationalId: '', address: '',
          functionTitle: data.functionTitle, departmentName: data.departmentName,
          contractType: data.contractType, contractStartDate: data.contractStartDate,
          contractEndDate: data.contractEndDate, salary: '', status: 'ACTIVE', notes: '',
        });
        if (data.role === 'PROFESSEUR') {
          await tx.insert(teachers).values({
            id: 'tch_' + crypto.randomUUID(), organizationId, userId: null,
            personnelId, matricule, specialty: data.specialty || data.functionTitle,
            hireDate: data.contractStartDate || '',
          });
        }
        await tx.insert(personnelHistory).values({
          id: 'ph_' + crypto.randomUUID(), organizationId, personnelId,
          action: 'CREATED', performedByUserId: req.user!.id,
          details: 'Fiche créée par le Super Admin plateforme (' + data.role + ').',
        });
        await tx.insert(activationCodes).values({
          id: 'act_' + crypto.randomUUID(), organizationId,
          codeHash: invitation.codeHash, codeMasked: invitation.codeMasked,
          role: data.role, targetIdentifier: matricule,
          targetName: data.firstName + ' ' + data.lastName,
          expiresAt: invitation.expiresAt, isRevoked: false, isUsed: false,
        });
      });
      await logAudit({
        organizationId, userId: req.user!.id, action: 'PLATFORM_CREATE_PERSONNEL',
        entity: 'PERSONNEL', entityId: personnelId,
        details: 'Création d’une fiche de personnel (' + data.role + ') dans l’établissement ' + organizationId + '.',
        ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '',
      });
      return res.status(201).json({
        personnelId, organizationId, role: data.role, matricule,
        firstName: data.firstName, lastName: data.lastName,
        activationCode: invitation.rawCode, activationExpiresAt: invitation.expiresAt,
        message: replaceBootstrapDirectionInvitation
          ? 'Fiche créée. L’invitation initiale DIR-001 a été remplacée par cette invitation liée au matricule réel.'
          : 'Fiche créée. Le code d’activation ne sera affiché qu’à cette étape.',
      });
    } catch (error: any) {
      if (error instanceof z.ZodError) return res.status(400).json({ error: error.issues[0]?.message || 'Données du personnel invalides.' });
      return res.status(500).json({ error: error.message || 'Impossible de créer la fiche du personnel.' });
    }
  }
);

// Global personnel list across platform
platformRouter.get('/platform-admin/personnel', requireAuth, requirePlatformPerm('platform.personnel.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const search = req.query.search as string;
    const conditions: any[] = [];
    if (search && search.trim()) {
      const q = `%${search.trim().toLowerCase()}%`;
      conditions.push(or(ilike(personnel.firstName, q), ilike(personnel.lastName, q), ilike(personnel.matricule, q)));
    }

    const staffList = await db
      .select({
        id: personnel.id,
        organizationId: personnel.organizationId,
        matricule: personnel.matricule,
        firstName: personnel.firstName,
        lastName: personnel.lastName,
        gender: personnel.gender,
        email: personnel.email,
        phone: personnel.phone,
        functionTitle: personnel.functionTitle,
        departmentName: personnel.departmentName,
        contractType: personnel.contractType,
        status: personnel.status,
        createdAt: personnel.createdAt,
        organizationName: organizations.name,
      })
      .from(personnel)
      .leftJoin(organizations, eq(organizations.id, personnel.organizationId))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(personnel.createdAt))
      .limit(100);

    res.json(staffList);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Support logs / tickets
platformRouter.get('/platform-admin/support', requireAuth, requirePlatformPerm('platform.support.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    // Return school requests that are in CONTACTED or NEEDS_INFORMATION plus assistance tickets
    const supportRequests = await db
      .select()
      .from(schoolRequests)
      .where(or(eq(schoolRequests.status, 'CONTACTED'), eq(schoolRequests.status, 'NEEDS_INFORMATION')))
      .orderBy(desc(schoolRequests.updatedAt));

    res.json({
      activeRequests: supportRequests,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Real support desk: ticket queue, conversation history, replies and status management.
platformRouter.get('/platform-admin/support/tickets', requireAuth, requirePlatformPerm('platform.support.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || '50'), 10) || 50));
    const offset = Math.max(0, Number.parseInt(String(req.query.offset || '0'), 10) || 0);
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    const conditions: any[] = [];
    if (status && ['OPEN', 'IN_PROGRESS', 'WAITING_SCHOOL', 'RESOLVED', 'CLOSED'].includes(status)) conditions.push(eq(supportTickets.status, status));
    const rows = await db.select({
      id: supportTickets.id, organizationId: supportTickets.organizationId,
      organizationName: organizations.name, requesterUserId: supportTickets.requesterUserId,
      requesterName: users.fullName, requesterEmail: users.email,
      subject: supportTickets.subject, category: supportTickets.category,
      priority: supportTickets.priority, status: supportTickets.status,
      assignedPlatformIdentityId: supportTickets.assignedPlatformIdentityId,
      createdAt: supportTickets.createdAt, updatedAt: supportTickets.updatedAt,
      resolvedAt: supportTickets.resolvedAt,
    }).from(supportTickets)
      .innerJoin(organizations, eq(organizations.id, supportTickets.organizationId))
      .innerJoin(users, eq(users.id, supportTickets.requesterUserId))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(supportTickets.updatedAt)).limit(limit).offset(offset);
    return res.json(rows);
  } catch {
    return res.status(500).json({ error: 'Impossible de charger la file de support.' });
  }
});

platformRouter.get('/platform-admin/support/tickets/:id', requireAuth, requirePlatformPerm('platform.support.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const [ticket] = await db.select({
      id: supportTickets.id, organizationId: supportTickets.organizationId,
      organizationName: organizations.name, requesterUserId: supportTickets.requesterUserId,
      requesterName: users.fullName, requesterEmail: users.email,
      subject: supportTickets.subject, description: supportTickets.description,
      category: supportTickets.category, priority: supportTickets.priority,
      status: supportTickets.status, resolution: supportTickets.resolution,
      assignedPlatformIdentityId: supportTickets.assignedPlatformIdentityId,
      createdAt: supportTickets.createdAt, updatedAt: supportTickets.updatedAt,
    }).from(supportTickets)
      .innerJoin(organizations, eq(organizations.id, supportTickets.organizationId))
      .innerJoin(users, eq(users.id, supportTickets.requesterUserId))
      .where(eq(supportTickets.id, req.params.id)).limit(1);
    if (!ticket) return res.status(404).json({ error: 'Demande de support introuvable.' });
    const messages = await db.select({
      id: supportTicketMessages.id, body: supportTicketMessages.body,
      authorScope: supportTicketMessages.authorScope, createdAt: supportTicketMessages.createdAt,
      authorName: users.fullName, authorEmail: users.email,
    }).from(supportTicketMessages)
      .innerJoin(users, eq(users.id, supportTicketMessages.authorUserId))
      .where(and(eq(supportTicketMessages.ticketId, ticket.id), eq(supportTicketMessages.organizationId, ticket.organizationId)))
      .orderBy(supportTicketMessages.createdAt);
    return res.json({ ticket, messages });
  } catch {
    return res.status(500).json({ error: 'Impossible de charger le détail de cette demande.' });
  }
});

platformRouter.post('/platform-admin/support/tickets/:id/messages', requireAuth, requirePlatformPerm('platform.support.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
    if (!body || body.length > 6000) return res.status(400).json({ error: 'Le message est obligatoire (maximum 6 000 caractères).' });
    const [ticket] = await db.select().from(supportTickets).where(eq(supportTickets.id, req.params.id)).limit(1);
    if (!ticket) return res.status(404).json({ error: 'Demande de support introuvable.' });
    if (ticket.status === 'CLOSED' || ticket.status === 'RESOLVED') return res.status(409).json({ error: 'Cette demande est déjà clôturée.' });
    const [message] = await db.insert(supportTicketMessages).values({
      id: 'tmsg_' + crypto.randomUUID(), ticketId: ticket.id,
      organizationId: ticket.organizationId, authorUserId: req.user!.id,
      authorPlatformIdentityId: req.user!.platformIdentityId || null,
      authorScope: 'PLATFORM', body,
    }).returning();
    await db.update(supportTickets).set({ status: 'WAITING_SCHOOL', updatedAt: new Date() }).where(eq(supportTickets.id, ticket.id));
    await logAudit({ organizationId: ticket.organizationId, userId: req.user!.id, action: 'PLATFORM_SUPPORT_REPLY_SENT', entity: 'SUPPORT_TICKET', entityId: ticket.id, details: 'Réponse de support envoyée à un établissement.' });
    return res.status(201).json({ id: message.id, createdAt: message.createdAt });
  } catch {
    return res.status(500).json({ error: 'Impossible d’envoyer la réponse de support.' });
  }
});

platformRouter.patch('/platform-admin/support/tickets/:id', requireAuth, requirePlatformPerm('platform.support.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const [ticket] = await db.select().from(supportTickets).where(eq(supportTickets.id, req.params.id)).limit(1);
    if (!ticket) return res.status(404).json({ error: 'Demande de support introuvable.' });
    const allowedStatuses = ['OPEN', 'IN_PROGRESS', 'WAITING_SCHOOL', 'RESOLVED', 'CLOSED'];
    const allowedPriorities = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
    const status = req.body?.status === undefined ? ticket.status : req.body.status;
    const priority = req.body?.priority === undefined ? ticket.priority : req.body.priority;
    if (!allowedStatuses.includes(status)) return res.status(400).json({ error: 'Statut de support invalide.' });
    if (!allowedPriorities.includes(priority)) return res.status(400).json({ error: 'Priorité de support invalide.' });
    const resolution = req.body?.resolution === undefined ? ticket.resolution : req.body.resolution;
    if (typeof resolution !== 'string' || resolution.length > 2000) return res.status(400).json({ error: 'La résolution ne peut pas dépasser 2 000 caractères.' });
    if ((status === 'RESOLVED' || status === 'CLOSED') && !resolution.trim()) return res.status(400).json({ error: 'Une note de résolution est obligatoire pour clôturer le ticket.' });
    const [updated] = await db.update(supportTickets).set({
      status, priority, resolution: resolution.trim(),
      assignedPlatformIdentityId: ticket.assignedPlatformIdentityId || req.user!.platformIdentityId || null,
      resolvedAt: status === 'RESOLVED' || status === 'CLOSED' ? (ticket.resolvedAt || new Date()) : null,
      updatedAt: new Date(),
    }).where(eq(supportTickets.id, ticket.id)).returning();
    await logAudit({ organizationId: ticket.organizationId, userId: req.user!.id, action: 'PLATFORM_SUPPORT_TICKET_UPDATED', entity: 'SUPPORT_TICKET', entityId: ticket.id, details: 'Statut ou priorité d’une demande de support modifié.' });
    return res.json({ success: true, ticket: updated });
  } catch {
    return res.status(500).json({ error: 'Impossible de mettre à jour cette demande.' });
  }
});

// Platform reports
platformRouter.get('/platform-admin/reports', requireAuth, requirePlatformPerm('platform.reports.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const schoolsByDept = await db
      .select({
        department: schoolRequests.department,
        count: count(),
      })
      .from(schoolRequests)
      .groupBy(schoolRequests.department);

    const usersByRole = await db
      .select({
        role: users.role,
        count: count(),
      })
      .from(users)
      .groupBy(users.role);

    const schoolsByStatus = await db
      .select({
        status: organizations.status,
        count: count(),
      })
      .from(organizations)
      .groupBy(organizations.status);

    res.json({
      schoolsByDepartment: schoolsByDept,
      usersByRole,
      schoolsByStatus,
      generatedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Platform audit logs
platformRouter.get('/platform-admin/audit', requireAuth, requirePlatformPerm('platform.audit.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const logs = await db
      .select({
        id: auditLogs.id,
        organizationId: auditLogs.organizationId,
        userId: auditLogs.userId,
        action: auditLogs.action,
        entity: auditLogs.entity,
        entityId: auditLogs.entityId,
        details: auditLogs.details,
        ip: auditLogs.ip,
        createdAt: auditLogs.createdAt,
        userFullName: users.fullName,
        userEmail: users.email,
        organizationName: organizations.name,
      })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.userId))
      .leftJoin(organizations, eq(organizations.id, auditLogs.organizationId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(100);

    res.json(logs);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Platform security posture
platformRouter.get('/platform-admin/security', requireAuth, requirePlatformPerm('platform.security.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const totalSessions = await db.select({ count: count() }).from(sessions);
    const activeSessions = await db
      .select({ count: count() })
      .from(sessions)
      .where(and(eq(sessions.isRevoked, false), sql`${sessions.expiresAt} > NOW()`));

    const [mfaUsers, platformUsers] = await Promise.all([
      db.select({ count: count() }).from(platformIdentities).where(and(
        eq(platformIdentities.mfaEnabled, true), eq(platformIdentities.status, 'ACTIVE'),
      )),
      db.select({ count: count() }).from(platformIdentities).where(eq(platformIdentities.status, 'ACTIVE')),
    ]);
    const totalUsers = await db.select({ count: count() }).from(users);
    const mfaEnabledCount = Number(mfaUsers[0]?.count || 0);
    const activePlatformIdentityCount = Number(platformUsers[0]?.count || 0);

    // These are observed database metrics, not a claim that an external TLS,
    // penetration-test or infrastructure scan has been completed.
    res.json({
      totalSessions: Number(totalSessions[0]?.count || 0),
      activeSessions: Number(activeSessions[0]?.count || 0),
      mfaAdoptionUsers: mfaEnabledCount,
      activePlatformIdentityCount,
      mfaAdoptionRate: activePlatformIdentityCount > 0
        ? Math.round((mfaEnabledCount / activePlatformIdentityCount) * 100)
        : null,
      totalUsers: Number(totalUsers[0]?.count || 0),
      tlsVerification: 'NOT_VERIFIED_BY_APPLICATION',
      generatedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Platform settings
platformRouter.get('/platform-admin/settings', requireAuth, requirePlatformPerm('platform.settings.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rows = await db.select().from(platformSystemSettings);
    const settings = new Map(rows.map((row) => [row.key, row.value]));
    return res.json({
      platformName: settings.get('platform_name') || 'SCHOOL HAÏT',
      allowPublicSchoolRequests: settings.get('allow_public_school_requests') !== 'false',
      authorizedPlatformAdmin: req.user?.email || 'Administrateur Plateforme',
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || 'Impossible de charger les paramètres.' });
  }
});

platformRouter.patch('/platform-admin/settings', requireAuth, requirePlatformPerm('platform.settings.manage'), requireReauth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const data = z.object({
      platformName: z.string().trim().min(2).max(80).optional(),
      allowPublicSchoolRequests: z.boolean().optional(),
    }).strict().refine((value) => value.platformName !== undefined || value.allowPublicSchoolRequests !== undefined, {
      message: 'Aucun paramètre à enregistrer.',
    }).parse(req.body || {});

    await db.transaction(async (tx: any) => {
      if (data.platformName !== undefined) {
        await tx.insert(platformSystemSettings).values({
          key: 'platform_name', value: data.platformName, updatedAt: new Date(),
        }).onConflictDoUpdate({
          target: platformSystemSettings.key,
          set: { value: data.platformName, updatedAt: new Date() },
        });
      }
      if (data.allowPublicSchoolRequests !== undefined) {
        const value = String(data.allowPublicSchoolRequests);
        await tx.insert(platformSystemSettings).values({
          key: 'allow_public_school_requests', value, updatedAt: new Date(),
        }).onConflictDoUpdate({
          target: platformSystemSettings.key,
          set: { value, updatedAt: new Date() },
        });
      }
    });

    await logAudit({
      organizationId: null,
      userId: req.user!.id,
      action: 'PLATFORM_SETTINGS_UPDATED',
      entity: 'PLATFORM_SETTINGS',
      entityId: 'global',
      details: 'Paramètres globaux de la plateforme modifiés.',
      ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '',
    });
    return res.json({
      success: true,
      platformName: data.platformName,
      allowPublicSchoolRequests: data.allowPublicSchoolRequests,
    });
  } catch (err: any) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.issues?.[0]?.message || 'Paramètres invalides.' });
    return res.status(500).json({ error: err.message || 'Impossible d’enregistrer les paramètres.' });
  }
});

// Sensitive operations re-authentication check
platformRouter.post('/platform-admin/reauth', requireAuth, requirePlatformAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { password } = req.body;
    if (!password) {
      return res.status(400).json({ error: 'Mot de passe requis pour la ré-authentification.' });
    }

    const userRecord = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
    if (userRecord.length === 0) {
      return res.status(404).json({ error: 'Utilisateur introuvable.' });
    }

    const isValid = await comparePassword(password, userRecord[0].passwordHash);
    if (!isValid) {
      return res.status(401).json({ error: 'Mot de passe de confirmation incorrect.' });
    }

    const reauthToken = createReauthToken(req.user!.id);
    res.json({ success: true, verified: true, reauthToken, expiresIn: 300 });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});
