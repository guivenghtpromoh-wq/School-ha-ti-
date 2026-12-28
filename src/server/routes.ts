import { readFile, unlink } from 'node:fs/promises';
import express, { Router, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { calculateInvoiceAmountAdjustment, getFeeInstallmentName } from '../domain/feeInstallments.ts';
import {
  organizations,
  academicYears,
  terms,
  users,
  sessions,
  passwordResets,
  activationCodes,
  classes,
  subjects,
  classSubjects,
  teachers,
  teacherAssignments,
  students,
  studentEnrollments,
  studentClassHistory,
  studentRiskRules,
  studentSupportPlans,
  studentSupportGoals,
  studentSupportActions,
  studentSupportReviews,
  competencyFrameworks,
  competencyDomains,
  competencies,
  competencyMasteryLevels,
  competencyEvaluations,
  competencyEvidence,
  guardians,
  studentGuardians,
  timetables,
  attendanceSessions,
  attendanceRecords,
  assessments,
  grades,
  gradeHistory,
  reportCards,
  admissions,
  assignments,
  assignmentSubmissions,
  courses,
  lessons,
  virtualClassSessions,
  virtualClassAttendance,
  quizzes,
  quizQuestions,
  quizAttempts,
  conversations,
  conversationMembers,
  conversationInvitations,
  messages,
  messageReadReceipts,
  messagingAttachments,
  messagingAttachmentDeletionJobs,
  calls,
  callParticipants,
  messagingUserPreferences,
  messagingMessageReactions,
  messagingMessagePins,
  messagingStarredMessages,
  messagingUserBlocks,
  messagingReports,
  messagingStatuses,
  messagingStatusRecipients,
  messagingStatusViews,
  messagingCommunities,
  messagingCommunityConversations,
  messagingClassChannels,
  invoices,
  feeInstallments,
  cashRegisters,
  cashSessions,
  payments,
  paymentRefunds,
  receipts,
  accounts,
  journalEntries,
  journalLines,
  hrEmployees,
  hrContracts,
  hrLeaves,
  hrPayroll,
  libraryBooks,
  libraryLoans,
  transportVehicles,
  transportRoutes,
  transportAssignments,
  canteenMenus,
  canteenSubscriptions,
  inventoryItems,
  inventoryTransactions,
  maintenanceTickets,
  healthRecords,
  disciplineIncidents,
  documents,
  personnel,
  personnelDocuments,
  personnelPermissions,
  notifications,
  messagingPushSubscriptions,
  auditLogs,
  documentSequences,
  idempotencyKeys,
  platformIdentities,
} from '../db/schema.ts';
import { eq, and, or, asc, desc, sql, count, inArray, notInArray, isNull, lt, lte, gt } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import rateLimit from 'express-rate-limit';
import { createRedisRateLimitStore } from './rate-limit-store.ts';
import {
  AuthenticatedRequest,
  requireAuth,
  requirePlatformAdmin,
  requireRole,
  hashPassword,
  comparePassword,
  createSession,
  revokeSession,
  revokeAllUserSessions,
  setCsrfCookie,
  generateActivationCode,
  createMfaChallengeToken,
  verifyMfaChallengeToken,
  createReauthToken,
  verifyReauthToken,
  requireReauth,
  requireFinanceStaffPermission,
  requireOperationalPermission,
  requireDirectionOrTeacherPermission,
  requireStudentDirectoryPermission,
  requireGuardianDirectoryPermission,
  requireDocumentDirectoryPermission,
  requireDocumentUploadPermission,
} from './auth.ts';
import { User } from '../types/index.ts';
import { verifyTotpCode } from '../utils/totp.ts';
import { decryptBootstrapMfaSecret } from './crypto.ts';
import { verifyAndConsumeRecoveryCode } from '../utils/recoveryCodes.ts';
import { logAudit } from './audit.ts';
import { isSensitiveDocumentCategory } from './document-security.ts';
import {
  uploadFile,
  deleteFile,
  getLocalFilePath,
  getDocumentDownload,
  validateSchoolDocumentFile,
  readStoredFile,
} from './storage.ts';
import { deleteRemoteObject, parseStorageReference } from './storage-providers.ts';
import {
  loginSchema,
  activateSchema,
  changePasswordSchema,
  publicKeySchema,
  classCreateSchema,
  subjectCreateSchema,
  teacherCreateSchema,
  studentCreateSchema,
  guardianCreateSchema,
  attendanceSessionSchema,
  timetableCreateSchema,
  assessmentCreateSchema,
  assessmentStatusSchema,
  gradesSubmitSchema,
  courseCreateSchema,
  lessonCreateSchema,
  assignmentCreateSchema,
  invoiceCreateSchema,
  paymentCreateSchema,
} from './validation.ts';
import { platformRouter } from './platformRoutes.ts';
import { personnelRouter } from './personnelRoutes.ts';
import { schoolOperationsRouter } from './schoolOperationsRoutes.ts';
import { studentLifecycleRouter } from './studentLifecycleRoutes.ts';
import { schoolFeatureRouter } from './schoolFeatureRoutes.ts';
import { supportRouter } from './supportRoutes.ts';
import { createCampusLinkRouter } from './campuslink/index.ts';
import {
  requireStudentAccess,
  requireParentChildAccess,
  requireTeacherClassAccess,
  requireTeacherSubjectAccess,
  requireAssessmentAccess,
  requireFinanceAccess,
  requireConversationMembership,
  requireDocumentAccess,
  getTeacherForUser,
  getGuardianForUser,
  getStudentForUser,
  getTeacherAssignedClassIds,
  getTeacherCurrentAssignments,
  getTeacherAssignedSubjectIds,
  getGuardianChildrenIds,
} from './authorization.ts';
import { computeKeyFingerprint } from '../utils/crypto.ts';
import { firebaseAuthRouter } from './firebaseRoutes.ts';
import { getFirebaseAdminAuth } from './firebaseAdmin.ts';
import { redisClient } from './redis.ts';
import { calculateWeightedAverage } from './academic-calculations.ts';
import { canTransitionVirtualClassSession } from './virtual-class-workflow.ts';
import { getWebPushPublicKey, isAllowedPushEndpoint, isWebPushConfigured, sendWebPush } from './messaging-push.ts';

// Central error handler without internal leak
export function sendError(res: Response, err: any, req?: AuthenticatedRequest, context?: string) {
  const requestId = crypto.randomUUID();
  console.error(`[API_ERROR] [${requestId}] [${context || 'REQUEST'}] User:${req?.user?.id || 'anon'} Org:${req?.user?.organizationId || 'none'}`, err);
  if (err?.name === 'ZodError') {
    return res.status(400).json({ error: err.issues?.[0]?.message || 'Données invalides.' });
  }
  if (err?.code === '23505') {
    return res.status(409).json({ error: 'Un identifiant unique existe déjà. Vérifiez les données et réessayez.' });
  }
  if (err?.status && typeof err.status === 'number') {
    return res.status(err.status).json({ error: err.message });
  }
  return res.status(500).json({ error: 'Une erreur interne est survenue. Veuillez réessayer.' });
}

// Atomic transactional sequence increment helper (strictly prevents race conditions under concurrency)
async function getNextSequenceNumber(txOrDb: any, orgId: string, sequenceType: 'RECEIPT' | 'JOURNAL' | 'INVOICE'): Promise<number> {
  const result = await txOrDb.execute(
    sql`SELECT id, current_value FROM document_sequences WHERE organization_id = ${orgId} AND sequence_type = ${sequenceType} FOR UPDATE`
  );

  const rows = result.rows || result;
  if (!rows || rows.length === 0) {
    const seqId = 'seq_' + crypto.randomUUID();
    await txOrDb.execute(
      sql`INSERT INTO document_sequences (id, organization_id, sequence_type, current_value) VALUES (${seqId}, ${orgId}, ${sequenceType}, 1)`
    );
    return 1;
  } else {
    const currentVal = Number(rows[0].current_value || 0);
    const nextVal = currentVal + 1;
    await txOrDb.execute(
      sql`UPDATE document_sequences SET current_value = ${nextVal} WHERE id = ${rows[0].id}`
    );
    return nextVal;
  }
}


export const apiRouter = Router();

// These read-only capabilities are part of the Director's baseline supervisory
// role. They never authorize creation, grading, publication or class operations.
const DIRECTION_DEFAULT_READ_PERMISSIONS = new Set([
  'academic.courses.read',
  'academic.assignments.read',
  'academic.assessments.read',
  'academic.grades.read',
  'academic.report_cards.read',
]);

async function getActiveDirectionPermissionSet(userId: string, organizationId: string): Promise<Set<string>> {
  const profiles = await db.select({ id: personnel.id }).from(personnel).where(and(
    eq(personnel.organizationId, organizationId),
    eq(personnel.userId, userId),
    eq(personnel.status, 'ACTIVE'),
  ));
  // Fail closed if legacy data links multiple active personnel profiles to one
  // Director account. A grant on an unrelated duplicate profile must not elevate access.
  if (profiles.length !== 1) return new Set();
  const grants = await db.select({ permission: personnelPermissions.permission }).from(personnelPermissions).where(and(
    eq(personnelPermissions.organizationId, organizationId),
    eq(personnelPermissions.personnelId, profiles[0].id),
    isNull(personnelPermissions.revokedAt),
    or(isNull(personnelPermissions.expiresAt), gt(personnelPermissions.expiresAt, new Date())),
  ));
  return new Set(grants.map((grant) => grant.permission));
}

const DIRECTION_IMPLIED_READ_PERMISSIONS: Record<string, string[]> = {
  'academic.attendance.read': ['academic.attendance.take'],
  'academic.competencies.read': ['academic.competencies.manage', 'academic.competencies.evaluate'],
};

function requireDirectionPersonnelPermission(permission: string) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (req.user?.role !== 'DIRECTION') return next();
    if (DIRECTION_DEFAULT_READ_PERMISSIONS.has(permission)) return next();
    try {
      const grants = await getActiveDirectionPermissionSet(req.user.id, req.user.organizationId!);
      const implied = DIRECTION_IMPLIED_READ_PERMISSIONS[permission] || [];
      if (grants.has(permission) || implied.some((value) => grants.has(value))) return next();
      return res.status(403).json({ error: 'Une habilitation explicite est requise pour consulter cette ressource.' });
    } catch (error) {
      return next(error);
    }
  };
}

async function getActiveDirectionDocumentGrants(userId: string, organizationId: string): Promise<Set<string>> {
  const grants = await getActiveDirectionPermissionSet(userId, organizationId);
  return new Set([...grants].filter((permission) => [
    'student.health.read', 'student.health.manage',
    'student.discipline.read', 'student.discipline.manage',
  ].includes(permission)));
}

function normalizedDocumentCategorySql() {
  return sql`translate(upper(coalesce(${documents.category}, '')), 'ÉÈÊËÀÂÄÎÏÔÖÙÛÜÇ', 'EEEEAAAIIOOUUUC')`;
}

// Firebase ID-token exchange; PostgreSQL remains authoritative for roles and tenant scope.
apiRouter.use(firebaseAuthRouter);

// Apply shared, atomic IP-based throttling to credential and recovery endpoints.

const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  store: createRedisRateLimitStore('auth-login'),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de tentatives de connexion. Réessayez plus tard.' },
});

const passwordRecoveryRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  store: createRedisRateLimitStore('auth-recovery'),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de demandes de récupération. Réessayez plus tard.' },
});

const passwordResetRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  store: createRedisRateLimitStore('auth-reset'),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de tentatives de réinitialisation. Réessayez plus tard.' },
});

const messagingUploadRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  keyGenerator: (req) => (req as AuthenticatedRequest).user?.id || 'unauthenticated',
  store: createRedisRateLimitStore('messaging-uploads'),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de téléversements. Réessayez dans quelques minutes.' },
});
const messagingSendRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  keyGenerator: (req) => (req as AuthenticatedRequest).user?.id || 'unauthenticated',
  store: createRedisRateLimitStore('messaging-send'),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Vous envoyez des messages trop rapidement. Réessayez dans une minute.' },
});

async function sendMessagingPushToUsers(
  organizationId: string,
  targets: Array<{ userId: string; notificationId: string; title: string; body: string; link: string }>,
): Promise<void> {
  if (!targets.length || !isWebPushConfigured()) return;
  try {
    const notificationByUser = new Map(targets.map((target) => [target.userId, target]));
    const subscriptions = await db.select({
      id: messagingPushSubscriptions.id,
      endpoint: messagingPushSubscriptions.endpoint,
      p256dh: messagingPushSubscriptions.p256dh,
      auth: messagingPushSubscriptions.auth,
      userId: messagingPushSubscriptions.userId,
    }).from(messagingPushSubscriptions).where(and(
      eq(messagingPushSubscriptions.organizationId, organizationId),
      inArray(messagingPushSubscriptions.userId, [...notificationByUser.keys()]),
    ));
    const deliveries = await Promise.all(subscriptions.map(async (subscription) => {
      const notification = notificationByUser.get(subscription.userId);
      if (!notification) return { id: subscription.id, result: 'failed' as const };
      const result = await sendWebPush(subscription, {
        id: notification.notificationId, title: notification.title, body: notification.body, link: notification.link,
      });
      return { id: subscription.id, result };
    }));
    const expiredIds = deliveries.filter((delivery) => delivery.result === 'expired').map((delivery) => delivery.id);
    if (expiredIds.length) {
      await db.delete(messagingPushSubscriptions).where(inArray(messagingPushSubscriptions.id, expiredIds));
    }
  } catch (error: any) {
    console.warn('[MESSAGING_PUSH] Delivery failed:', error?.name || 'UnknownError');
  }
}



// Mount Platform Admin and Personnel routers
apiRouter.use(platformRouter);
apiRouter.use(personnelRouter);
apiRouter.use(schoolOperationsRouter);
apiRouter.use(studentLifecycleRouter);
apiRouter.use(schoolFeatureRouter);
apiRouter.use(supportRouter);

// CampusLink — réseau social éducatif intégré (authentification School Haïti partagée)
apiRouter.use('/campuslink', (req, res, next) => requireAuth(req as AuthenticatedRequest, res, next), createCampusLinkRouter());

// ============================================================
// 1. AUTHENTICATION & INSTITUTIONAL AUTHORIZATION
// ============================================================

// Check system status (whether any establishment exists)
apiRouter.get('/auth/status', async (_req, res: Response) => {
  try {
    const orgs = await db.select().from(organizations).limit(1);
    res.json({ hasOrganization: orgs.length > 0 });
  } catch (err: any) {
    return sendError(res, err, undefined, 'AUTH_STATUS');
  }
});

// Login endpoint with credentials verification and cookie session (Directives 6, 7, 8)
apiRouter.post('/auth/login', loginRateLimiter, async (req, res: Response) => {
  if ((process.env.NODE_ENV === 'production' || process.env.FIREBASE_AUTH_ONLY === 'true')) {
    return res.status(410).json({ error: 'La connexion par mot de passe local est désactivée. Utilisez Firebase Authentication.' });
  }
  try {
    const { schoolCode, identifier, password, role, category } = loginSchema.parse(req.body);
    const cleanId = identifier.trim().toLowerCase();

    // 1. Check if the user is a Platform Admin (Directives 5, 7, 8)
    // Platform Admin logs in via Personnel without choosing special privileges
    const platformAdmins = await db
      .select({
        user: users,
        identity: platformIdentities,
      })
      .from(platformIdentities)
      .innerJoin(users, eq(platformIdentities.userId, users.id))
      .where(and(
        eq(platformIdentities.status, 'ACTIVE'),
        sql`(lower(${users.email}) = ${cleanId} OR lower(${users.institutionalId}) = ${cleanId})`
      ))
      .limit(1);

    if (platformAdmins.length > 0) {
      const { user: platUser } = platformAdmins[0];
      if (!platUser.isActive) {
        return res.status(403).json({ error: 'Ce compte administrateur est inactif.' });
      }

      // Check category: must be PERSONNEL if category was supplied
      if (category && category !== 'PERSONNEL') {
        return res.status(403).json({ error: "Ce compte n'est pas autorisé pour cet espace." });
      }

      const match = await comparePassword(password, platUser.passwordHash);
      if (!match) {
        return res.status(401).json({ error: 'Identifiants invalides.' });
      }

      const userPayload: User = {
        id: platUser.id,
        organizationId: null,
        scope: 'PLATFORM',
        platformIdentityId: platformAdmins[0].identity.id,
        institutionalId: null,
        email: platUser.email,
        role: null, // Platform Admin has NO school role
        fullName: platUser.fullName,
        phone: platUser.phone || '',
        avatarUrl: platUser.avatarUrl || '',
        bio: platUser.bio || '',
        publicKeyE2ee: platUser.publicKeyE2ee || '',
        keyVersion: platUser.keyVersion || 1,
        keyFingerprint: platUser.keyFingerprint || '',
        mfaEnabled: platformAdmins[0].identity.mfaEnabled,
        isActive: platUser.isActive,
        createdAt: platUser.createdAt.toISOString(),
      };

      // Mandatory MFA for Platform Admin (Directive 48)
      const mfaChallengeToken = createMfaChallengeToken(userPayload);
      await logAudit({
        organizationId: null,
        userId: platUser.id,
        action: 'MFA_CHALLENGE_ISSUED',
        entity: 'USER',
        entityId: platUser.id,
        details: 'Défi MFA émis pour connexion Platform Admin.',
        ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress,
      });

      return res.json({
        mfaRequired: true,
        mfaChallengeToken,
        message: 'Authentification à deux facteurs requise pour le Platform Admin.',
      });
    }

    // 2. School Identity Multi-tenant authentication
    let targetOrgId: string | null = null;
    let targetOrg: any = null;

    if (schoolCode && schoolCode.trim()) {
      const orgList = await db
        .select()
        .from(organizations)
        .where(eq(organizations.code, schoolCode.trim().toUpperCase()))
        .limit(1);
      if (orgList.length === 0) {
        return res.status(401).json({ error: 'Identifiants invalides.' });
      }
      targetOrg = orgList[0];
      targetOrgId = targetOrg.id;
    } else {
      // If no schoolCode provided, check if only 1 active school exists in system
      const allOrgs = await db.select().from(organizations).where(eq(organizations.status, 'ACTIVE')).limit(2);
      if (allOrgs.length === 1) {
        targetOrg = allOrgs[0];
        targetOrgId = targetOrg.id;
      } else if (allOrgs.length > 1) {
        return res.status(400).json({ error: 'Veuillez renseigner le code de votre établissement.' });
      } else {
        return res.status(401).json({ error: 'Identifiants invalides.' });
      }
    }

    if (targetOrg.status !== 'ACTIVE') {
      return res.status(403).json({ error: 'Établissement inactif ou suspendu.' });
    }

    // Strictly scoped query by organizationId (prevents global cross-tenant leakage)
    const userList = await db
      .select()
      .from(users)
      .where(and(
        eq(users.organizationId, targetOrgId!),
        sql`(lower(${users.email}) = ${cleanId} OR lower(${users.institutionalId}) = ${cleanId})`
      ))
      .limit(1);

    const user = userList[0];
    if (!user) {
      return res.status(401).json({ error: 'Identifiants invalides.' });
    }

    if (!user.isActive) {
      return res.status(403).json({ error: 'Ce compte est inactif ou a été suspendu par la Direction.' });
    }

    // Server-authoritative role verification: check category or specific role
    if (category === 'PERSONNEL' && !['DIRECTION', 'ADMINISTRATION', 'COMPTABILITE', 'RH', 'SERVICES_SCOLAIRES', 'PROFESSEUR'].includes(user.role)) {
      return res.status(403).json({ error: "Ce compte n'est pas autorisé pour l'espace Personnel." });
    }
    if (category === 'STUDENT_GUARDIAN' && !['ELEVE', 'PARENT'].includes(user.role)) {
      return res.status(403).json({ error: "Ce compte n'est pas autorisé pour l'espace Élève / Parent." });
    }
    if (role && user.role !== role && !category) {
      return res.status(403).json({ error: `Ce compte n'est pas autorisé pour l'espace ${role}.` });
    }

    const match = await comparePassword(password, user.passwordHash);
    if (!match) {
      return res.status(401).json({ error: 'Identifiants invalides.' });
    }

    const userPayload: User = {
      id: user.id,
      organizationId: user.organizationId,
      institutionalId: user.institutionalId,
      email: user.email,
      role: user.role as any,
      scope: 'SCHOOL',
      fullName: user.fullName,
      phone: user.phone || '',
      avatarUrl: user.avatarUrl || '',
      bio: user.bio || '',
      publicKeyE2ee: user.publicKeyE2ee || '',
      keyVersion: user.keyVersion || 1,
      keyFingerprint: user.keyFingerprint || '',
      isActive: user.isActive,
      createdAt: user.createdAt.toISOString(),
    };

    const token = await createSession(userPayload, req);

    // Set secure HttpOnly cookie
    res.cookie('sh_session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    setCsrfCookie(res);

    await logAudit({
      organizationId: user.organizationId,
      userId: user.id,
      action: 'LOGIN',
      entity: 'USER',
      entityId: user.id,
      details: `Connexion réussie (${user.role})`,
      ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress,
    });

    // Rule 4: Do not return token in JSON response
    res.json({
      user: userPayload,
      organization: targetOrg,
    });
  } catch (err: any) {
    return sendError(res, err, undefined, 'LOGIN');
  }
});

// MFA Verification for Platform Admin
apiRouter.post('/auth/mfa-verify', async (req, res: Response) => {
  try {
    // Accept both the current frontend field names and the legacy API names.
    const input = z.object({
      mfaChallengeToken: z.string().min(10).optional(),
      challengeToken: z.string().min(10).optional(),
      mfaCode: z.string().optional(),
      code: z.string().optional(),
      recoveryCode: z.string().optional(),
    }).parse(req.body || {});
    const mfaChallengeToken = input.mfaChallengeToken || input.challengeToken;
    const mfaCode = input.mfaCode ?? input.code ?? '';
    const recoveryCode = input.recoveryCode?.trim() || '';
    if (!mfaChallengeToken) {
      return res.status(400).json({ error: 'Jeton de défi MFA requis.' });
    }
    if (!recoveryCode && !/^\d{6}$/.test(mfaCode.trim())) {
      return res.status(400).json({ error: 'Saisissez un code TOTP à 6 chiffres ou un code de secours.' });
    }

    const payload = verifyMfaChallengeToken(mfaChallengeToken);
    if (!payload) {
      return res.status(401).json({ error: 'Jeton de validation MFA expiré ou invalide.' });
    }

    const userList = await db.select().from(users).where(eq(users.id, payload.uid)).limit(1);
    const user = userList[0];
    if (!user || !user.isActive) {
      return res.status(401).json({ error: 'Compte utilisateur introuvable ou inactif.' });
    }

    // Verify user has an active Platform Identity
    const platIdentityList = await db
      .select()
      .from(platformIdentities)
      .where(and(eq(platformIdentities.userId, user.id), eq(platformIdentities.status, 'ACTIVE')))
      .limit(1);

    if (platIdentityList.length === 0) {
      return res.status(403).json({ error: 'Accès réservé exclusivement à l’administration de la plateforme.' });
    }
    const platIdentity = platIdentityList[0];

    // TOTP and independent, single-use recovery codes are both supported.
    const storedPlatformMfaSecret = platIdentity.mfaSecret || user.mfaSecret || '';
    // Platform bootstrap stores the dedicated MFA secret encrypted at rest.
    // Decrypt it before RFC 6238 verification; passing the ciphertext to TOTP
    // inevitably rejects every valid Authenticator code.
    const platformMfaSecret = storedPlatformMfaSecret.startsWith('enc:v1:')
      ? decryptBootstrapMfaSecret(storedPlatformMfaSecret)
      : storedPlatformMfaSecret;
    let isValid = false;
    if (recoveryCode) {
      const currentHashes = platIdentity.recoveryCodesHash || '[]';
      const consumed = verifyAndConsumeRecoveryCode(recoveryCode, currentHashes);
      if (consumed.valid) {
        // Compare-and-swap prevents two concurrent requests from consuming the same code.
        const updated = await db.update(platformIdentities)
          .set({ recoveryCodesHash: consumed.remainingHashesJson, updatedAt: new Date() })
          .where(and(
            eq(platformIdentities.id, platIdentity.id),
            eq(platformIdentities.recoveryCodesHash, currentHashes),
          ))
          .returning({ id: platformIdentities.id });
        isValid = updated.length === 1;
      }
    } else {
      isValid = verifyTotpCode(platformMfaSecret, mfaCode.trim());
    }
    if (!isValid) {
      await logAudit({
        organizationId: null,
        userId: user.id,
        action: 'MFA_VERIFICATION_FAILED',
        entity: 'USER',
        entityId: user.id,
        details: 'Échec de saisie du code MFA Platform Admin.',
        ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress,
      });
      return res.status(401).json({ error: 'Code MFA incorrect. Veuillez vérifier votre application d’authentification ou votre clé de secours.' });
    }

    const userPayload: User = {
      id: user.id,
      organizationId: null,
      scope: 'PLATFORM',
      platformIdentityId: platIdentity.id,
      institutionalId: null,
      email: user.email,
      role: null, // Platform Admin has NO school role
      fullName: user.fullName,
      phone: user.phone || '',
      avatarUrl: user.avatarUrl || '',
      bio: user.bio || '',
      publicKeyE2ee: user.publicKeyE2ee || '',
      keyVersion: user.keyVersion || 1,
      keyFingerprint: user.keyFingerprint || '',
      mfaEnabled: platIdentity.mfaEnabled,
      isActive: user.isActive,
      createdAt: user.createdAt.toISOString(),
    };

    const token = await createSession(userPayload, req, {
      scope: 'PLATFORM',
      platformIdentityId: platIdentity.id,
    });

    res.cookie('sh_session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    setCsrfCookie(res);

    await logAudit({
      organizationId: null,
      userId: user.id,
      action: 'LOGIN_MFA_SUCCESS',
      entity: 'USER',
      entityId: user.id,
      details: 'Connexion Platform Admin réussie avec validation MFA.',
      ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress,
    });

    res.json({
      user: userPayload,
      organization: null,
    });
  } catch (err: any) {
    return sendError(res, err, undefined, 'MFA_VERIFY');
  }
});

// Critical operations re-authentication endpoint
apiRouter.post('/auth/reauthenticate', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userList = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
    const user = userList[0];
    if (!user) return res.status(401).json({ error: 'Utilisateur introuvable.' });

    if ((process.env.NODE_ENV === 'production' || process.env.FIREBASE_AUTH_ONLY === 'true')) {
      const bearer = (req.headers.authorization || '').match(/^Bearer ([^\\s]+)$/i);
      if (!bearer) return res.status(401).json({ error: 'Jeton Firebase requis pour la réauthentification.' });
      let firebaseIdentity;
      try { firebaseIdentity = await getFirebaseAdminAuth().verifyIdToken(bearer[1], true); }
      catch { return res.status(401).json({ error: 'Jeton Firebase invalide ou révoqué.' }); }
      if (firebaseIdentity.uid !== user.firebaseUid || firebaseIdentity.email?.trim().toLowerCase() !== user.email.trim().toLowerCase() ||
          !Number.isFinite(firebaseIdentity.auth_time) || Date.now() / 1000 - firebaseIdentity.auth_time > 5 * 60) {
        return res.status(401).json({ error: 'Veuillez vous reconnecter pour confirmer votre identité.' });
      }
    } else {
      const { password } = z.object({ password: z.string().min(1) }).parse(req.body);
      if (!await comparePassword(password, user.passwordHash)) {
        return res.status(401).json({ error: 'Mot de passe de réauthentification incorrect.' });
      }
    }

    const reauthToken = createReauthToken(req.user!.id);

    await logAudit({
      organizationId: req.user!.organizationId,
      userId: req.user!.id,
      action: 'REAUTH_SUCCESS',
      entity: 'USER',
      entityId: req.user!.id,
      details: 'Réauthentification réussie pour actions sensibles.',
      ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress,
    });

    res.json({
      success: true,
      reauthToken,
      expiresIn: 300,
      message: 'Réauthentification confirmée avec succès (valable 5 minutes).',
    });
  } catch (err: any) {
    return sendError(res, err, req, 'REAUTHENTICATE');
  }
});

// Logout endpoint with session revocation
apiRouter.post('/auth/logout', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.user?.id) {
      // Revoke every device subscription on logout so this browser/account cannot keep receiving private alerts.
      await db.delete(messagingPushSubscriptions).where(eq(messagingPushSubscriptions.userId, req.user.id));
    }
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7) : (req.cookies?.sh_session as string);
    if (token) {
      await revokeSession(token);
    }
    res.clearCookie('sh_session');

    if (req.user) {
      await logAudit({
        organizationId: req.user.organizationId,
        userId: req.user.id,
        action: 'LOGOUT',
        entity: 'USER',
        entityId: req.user.id,
        details: 'Déconnexion session',
      });
    }

    res.json({ success: true, message: 'Déconnexion réussie.' });
  } catch (err: any) {
    return sendError(res, err, req, 'LOGOUT');
  }
});

// Activate account with institutional single-use code (Strict transaction & lock, hash-only)
apiRouter.post('/auth/activate', async (req, res: Response) => {
  try {
    const { code, identifier, password, email, phone } = activateSchema.parse(req.body);
    let firebaseUid: string | null = null;
    if (process.env.NODE_ENV === 'production' || process.env.FIREBASE_AUTH_ONLY === 'true') {
      if (!email) return res.status(400).json({ error: 'Une adresse e-mail est requise pour Firebase.' });
      const bearer = (req.headers.authorization || '').match(/^Bearer ([^\s]+)$/i);
      if (!bearer) return res.status(401).json({ error: 'Authentification Firebase requise pour activer ce compte.' });
      let firebaseIdentity;
      try {
        firebaseIdentity = await getFirebaseAdminAuth().verifyIdToken(bearer[1], true);
      } catch {
        return res.status(401).json({ error: 'Jeton Firebase invalide ou révoqué.' });
      }
      if ((process.env.NODE_ENV === 'production' || process.env.FIREBASE_REQUIRE_VERIFIED_EMAIL === 'true') && firebaseIdentity.email_verified !== true) {
        return res.status(403).json({ error: 'Vérifiez votre adresse e-mail avant d’activer ce compte.' });
      }
      if (!firebaseIdentity.uid || !firebaseIdentity.email || firebaseIdentity.email.trim().toLowerCase() !== email.trim().toLowerCase()) {
        return res.status(403).json({ error: 'L’adresse e-mail du compte Firebase ne correspond pas à celle de l’activation.' });
      }
      firebaseUid = firebaseIdentity.uid;
    }
    const cleanCode = code.trim().toUpperCase();
    const enteredHash = crypto.createHash('sha256').update(cleanCode).digest('hex');

    let createdUser: any = null;
    let targetOrg: any = null;

    // Strict transactional workflow with row lock to guarantee concurrency safety
    await db.transaction(async (tx: any) => {
      const actRows = await tx.execute(
        sql`SELECT id, organization_id, role, target_identifier, target_name, expires_at, is_revoked, is_used FROM activation_codes WHERE code_hash = ${enteredHash} FOR UPDATE`
      );

      const rows = actRows.rows || actRows;
      if (!rows || rows.length === 0) {
        throw { status: 400, message: 'Code d’activation invalide ou introuvable.' };
      }

      const actCode = rows[0];
      if (actCode.is_used) {
        throw { status: 400, message: 'Ce code d’activation a déjà été utilisé.' };
      }
      if (actCode.is_revoked) {
        throw { status: 400, message: 'Ce code d’activation a été révoqué par la Direction.' };
      }
      if (actCode.expires_at && new Date(actCode.expires_at).getTime() < Date.now()) {
        throw { status: 400, message: 'Ce code d’activation a expiré.' };
      }

      // Parent accounts are provisioned with a generated institutional ID before activation.
      // Resolve the existing user through the tenant-scoped guardian relation, not the guardian ID
      // as a users.institutional_id, otherwise activation would collide with the existing email.
      let existingUser: any;
      if (actCode.role === 'PARENT') {
        const guardianUserRows = await tx.execute(
          sql`SELECT u.id, u.organization_id, u.institutional_id, u.email, u.full_name, u.phone, u.role, u.is_active
              FROM guardians g
              INNER JOIN users u ON u.id = g.user_id AND u.organization_id = g.organization_id
              WHERE g.organization_id = ${actCode.organization_id} AND g.id = ${actCode.target_identifier}
              LIMIT 1`
        );
        existingUser = (guardianUserRows.rows || guardianUserRows)[0];
        if (!existingUser || existingUser.role !== 'PARENT') {
          throw { status: 400, message: 'Le compte parent associé à ce code est introuvable ou invalide.' };
        }
        if (!existingUser.is_active) throw { status: 403, message: 'Ce compte parent est suspendu. Contactez la Direction de l’établissement.' };
      } else {
        if (actCode.role === 'ELEVE') {
          const [studentRecord] = await tx.select({ status: students.status }).from(students).where(and(
            eq(students.organizationId, actCode.organization_id),
            eq(students.matricule, actCode.target_identifier),
          )).limit(1);
          if (!studentRecord || !['ENROLLED', 'ACTIVE'].includes(studentRecord.status)) {
            throw { status: 403, message: 'Ce dossier élève n’est pas actif pour une première activation. Contactez la Direction.' };
          }
        }
        const existingUserRows = await tx.execute(
          sql`SELECT id, organization_id, institutional_id, email, full_name, phone, role, is_active FROM users WHERE organization_id = ${actCode.organization_id} AND institutional_id = ${actCode.target_identifier} LIMIT 1`
        );
        existingUser = (existingUserRows.rows || existingUserRows)[0];
        if (existingUser && existingUser.role !== actCode.role) {
          throw { status: 409, message: 'Le matricule correspond déjà à un compte d’un autre rôle. Contactez la Direction.' };
        }
        if (existingUser && !existingUser.is_active) {
          throw { status: 403, message: 'Ce compte est suspendu. Contactez la Direction de l’établissement.' };
        }
      }

      const normalizedIdentifier = identifier.trim().toLowerCase();
      const targetIdentifier = String(actCode.target_identifier || '').trim().toLowerCase();
      const existingEmail = String(existingUser?.email || '').trim().toLowerCase();
      const identifierIsEmail = normalizedIdentifier.includes('@');
      if (normalizedIdentifier !== targetIdentifier && normalizedIdentifier !== existingEmail && !identifierIsEmail) {
        throw { status: 400, message: 'Identifiant incorrect. Saisissez votre matricule ou votre adresse e-mail.' };
      }
      if (identifierIsEmail && existingEmail && normalizedIdentifier !== existingEmail) {
        throw { status: 400, message: 'Cette adresse e-mail ne correspond pas au compte associé à ce code.' };
      }

      const userId = existingUser ? existingUser.id : 'usr_' + crypto.randomUUID();
      const pwdHash = await hashPassword(password);
      const userEmail = identifierIsEmail
        ? normalizedIdentifier
        : (email && email.trim() ? email.toLowerCase().trim() : (existingUser?.email || `${actCode.target_identifier.toLowerCase()}@activation.schoolhait.local`));

      if (existingUser) {
        await tx
          .update(users)
          .set({
            passwordHash: pwdHash,
            firebaseUid,
            email: userEmail,
            phone: phone || existingUser.phone || '',
            isActive: true,
          })
          .where(eq(users.id, userId));
      } else {
        await tx.insert(users).values({
          id: userId,
          organizationId: actCode.organization_id,
          institutionalId: actCode.target_identifier,
          email: userEmail,
          firebaseUid,
          passwordHash: pwdHash,
          role: actCode.role,
          fullName: actCode.target_name,
          phone: phone || '',
          isActive: true,
        });
      }

      // Mark code consumed
      await tx
        .update(activationCodes)
        .set({ isUsed: true, usedByUserId: userId })
        .where(eq(activationCodes.id, actCode.id));

      // Link to role entity
      if (actCode.role === 'ELEVE') {
        await tx.update(students).set({ userId }).where(and(eq(students.organizationId, actCode.organization_id), eq(students.matricule, actCode.target_identifier)));
      } else if (actCode.role === 'PROFESSEUR') {
        const [teacherLink] = await tx.select({ personnelId: teachers.personnelId }).from(teachers).where(and(
          eq(teachers.organizationId, actCode.organization_id),
          eq(teachers.matricule, actCode.target_identifier),
        )).limit(1);
        if (teacherLink?.personnelId) {
          const [staff] = await tx.select({ status: personnel.status }).from(personnel).where(and(
            eq(personnel.id, teacherLink.personnelId),
            eq(personnel.organizationId, actCode.organization_id),
          )).limit(1);
          if (!staff || staff.status !== 'ACTIVE') {
            throw { status: 403, message: 'Cette fiche de personnel est suspendue ou inactive. Contactez la Direction.' };
          }
        }
        await tx.update(teachers).set({ userId }).where(and(
          eq(teachers.organizationId, actCode.organization_id),
          eq(teachers.matricule, actCode.target_identifier),
        ));
        if (teacherLink?.personnelId) {
          await tx.update(personnel).set({ userId, updatedAt: new Date() }).where(and(
            eq(personnel.id, teacherLink.personnelId),
            eq(personnel.organizationId, actCode.organization_id),
          ));
        }
      } else if (actCode.role === 'PARENT') {
        await tx.update(guardians).set({ userId }).where(and(eq(guardians.organizationId, actCode.organization_id), eq(guardians.id, actCode.target_identifier)));
      } else if (actCode.role === 'DIRECTION') {
        // Every active Director account must have a linked personnel profile so
        // scoped permissions and additional-access requests can be evaluated.
        const [directionStaff] = await tx.select({
          id: personnel.id,
          status: personnel.status,
          userId: personnel.userId,
        }).from(personnel).where(and(
          eq(personnel.organizationId, actCode.organization_id),
          eq(personnel.matricule, actCode.target_identifier),
        )).limit(1);
        let linkedDirectionPersonnelId: string;
        if (directionStaff) {
          if (directionStaff.status !== 'ACTIVE') {
            throw { status: 403, message: 'Cette fiche de Direction est suspendue ou inactive. Contactez l’administration de la plateforme.' };
          }
          if (directionStaff.userId && directionStaff.userId !== userId) {
            throw { status: 409, message: 'Cette fiche de Direction est déjà liée à un autre compte.' };
          }
          linkedDirectionPersonnelId = directionStaff.id;
          await tx.update(personnel).set({ userId, email: userEmail, phone: phone || '', updatedAt: new Date() }).where(and(
            eq(personnel.id, directionStaff.id),
            eq(personnel.organizationId, actCode.organization_id),
          ));
        } else {
          const targetNameParts = String(actCode.target_name || 'Direction').trim().split(/\s+/).filter(Boolean);
          linkedDirectionPersonnelId = 'per_' + crypto.randomUUID();
          await tx.insert(personnel).values({
            id: linkedDirectionPersonnelId,
            organizationId: actCode.organization_id,
            userId,
            matricule: actCode.target_identifier,
            firstName: targetNameParts[0] || 'Direction',
            lastName: targetNameParts.slice(1).join(' ') || 'Établissement',
            gender: 'N',
            email: userEmail,
            phone: phone || '',
            functionTitle: 'Directeur',
            departmentName: 'Direction',
            status: 'ACTIVE',
          });
        }
        // Never inherit permissions previously assigned directly to an unlinked
        // staff profile: extra Director access must be approved after activation.
        await tx.update(personnelPermissions).set({ revokedAt: new Date() }).where(and(
          eq(personnelPermissions.organizationId, actCode.organization_id),
          eq(personnelPermissions.personnelId, linkedDirectionPersonnelId),
          isNull(personnelPermissions.revokedAt),
        ));
      } else if (['ADMINISTRATION', 'COMPTABILITE', 'RH', 'SERVICES_SCOLAIRES'].includes(actCode.role)) {
        const [staff] = await tx.select({ id: personnel.id, status: personnel.status })
          .from(personnel)
          .where(and(
            eq(personnel.organizationId, actCode.organization_id),
            eq(personnel.matricule, actCode.target_identifier),
          )).limit(1);
        if (!staff || staff.status !== 'ACTIVE') {
          throw { status: 403, message: 'Cette fiche de personnel est introuvable ou inactive. Contactez la Direction.' };
        }
        const [conflictingLink] = await tx.select({ id: personnel.id })
          .from(personnel)
          .where(and(
            eq(personnel.organizationId, actCode.organization_id),
            eq(personnel.userId, userId),
          )).limit(1);
        if (conflictingLink && conflictingLink.id !== staff.id) {
          throw { status: 409, message: 'Ce compte est déjà lié à une autre fiche de personnel.' };
        }
        await tx.update(personnel)
          .set({ userId, updatedAt: new Date() })
          .where(and(
            eq(personnel.id, staff.id),
            eq(personnel.organizationId, actCode.organization_id),
          ));
      }

      createdUser = {
        id: userId,
        organizationId: actCode.organization_id,
        institutionalId: existingUser?.institutional_id || actCode.target_identifier,
        email: userEmail,
        role: actCode.role,
        fullName: actCode.target_name,
        phone: phone || '',
        avatarUrl: '',
        bio: '',
        publicKeyE2ee: '',
        keyVersion: 1,
        keyFingerprint: '',
        isActive: true,
        createdAt: new Date().toISOString(),
      };
    });

    const orgList = await db.select().from(organizations).where(eq(organizations.id, createdUser.organizationId)).limit(1);
    targetOrg = orgList[0];

    const token = await createSession(createdUser, req);

    res.cookie('sh_session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    setCsrfCookie(res);

    await logAudit({
      organizationId: createdUser.organizationId,
      userId: createdUser.id,
      action: 'ACCOUNT_ACTIVATED',
      entity: 'USER',
      entityId: createdUser.id,
      details: `Activation du compte pour ${createdUser.fullName} (${createdUser.role}) via code sécurisé.`,
    });

    // Rule 4: Do not return token in JSON response
    res.status(201).json({
      success: true,
      user: createdUser,
      organization: targetOrg,
    });
  } catch (err: any) {
    return sendError(res, err, undefined, 'ACTIVATE');
  }
});

// Self-service profile endpoints. All reads and writes are scoped to the authenticated user.
const profileFields = {
  id: users.id, email: users.email, fullName: users.fullName, phone: users.phone,
  bio: users.bio, birthDate: users.birthDate, gender: users.gender, address: users.address,
  city: users.city, country: users.country, emergencyContact: users.emergencyContact,
  avatarUrl: users.avatarUrl, institutionalId: users.institutionalId, role: users.role,
};

apiRouter.get('/auth/profile', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const [profile] = await db.select(profileFields).from(users).where(eq(users.id, req.user!.id)).limit(1);
    if (!profile) return res.status(404).json({ error: 'Profil introuvable.' });
    res.setHeader('Cache-Control', 'private, no-store');
    const visibleProfile = { ...profile, avatarUrl: profile.avatarUrl ? '/api/auth/profile/avatar' : '' };
    return res.json({ profile: visibleProfile, user: visibleProfile });
  } catch (err: any) {
    return sendError(res, err, req, 'GET_PROFILE');
  }
});

const sendProfileAvatar = async (res: Response, fileUrl: string, organizationId: string) => {
  const delivery = await getDocumentDownload(fileUrl, undefined, organizationId);
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (delivery.type === 'REDIRECT') return res.redirect(302, delivery.target);
  try {
    const bytes = await readFile(delivery.target);
    const isPng = bytes.length >= 8 && bytes.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const isWebp = bytes.length >= 12 && bytes.slice(0, 4).toString('ascii') === 'RIFF' && bytes.slice(8, 12).toString('ascii') === 'WEBP';
    if (!isPng && !isJpeg && !isWebp) return res.status(415).end();
    res.type(isPng ? 'image/png' : isWebp ? 'image/webp' : 'image/jpeg');
    return res.send(bytes);
  } finally {
    if (delivery.temporary) await unlink(delivery.target).catch(() => undefined);
  }
};

apiRouter.get('/auth/profile/avatar', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const [account] = await db.select({ avatarUrl: users.avatarUrl, organizationId: users.organizationId })
      .from(users).where(eq(users.id, req.user!.id)).limit(1);
    if (!account?.avatarUrl) return res.status(404).end();
    return await sendProfileAvatar(res, account.avatarUrl, account.organizationId || 'platform');
  } catch (err: any) {
    return sendError(res, err, req, 'GET_OWN_PROFILE_AVATAR');
  }
});

const updateOwnProfile = async (req: AuthenticatedRequest, res: Response) => {
  let pendingAvatarUpload: { fileUrl: string; organizationId: string } | null = null;
  try {
    const profileSchema = z.object({
      fullName: z.string().trim().min(2).max(120),
      phone: z.string().trim().max(30).optional().default(''),
      bio: z.string().trim().max(300).optional().default(''),
      birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      gender: z.enum(['F', 'M', 'OTHER', 'PREFER_NOT_TO_SAY']).nullable().optional(),
      address: z.string().trim().max(240).optional().default(''),
      city: z.string().trim().max(120).optional().default(''),
      country: z.string().trim().max(120).optional().default(''),
      emergencyContact: z.string().trim().max(40).optional().default(''),
      avatarData: z.string().max(2_500_000).optional(),
    });
    const input = profileSchema.parse(req.body);
    let avatarUrl: string | undefined;
    let previousAvatarUrl: string | null = null;
    if (input.avatarData) {
      const [currentAccount] = await db.select({ avatarUrl: users.avatarUrl }).from(users)
        .where(eq(users.id, req.user!.id)).limit(1);
      previousAvatarUrl = currentAccount?.avatarUrl || null;
      const match = input.avatarData.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
      if (!match) return res.status(400).json({ error: 'Image invalide. Formats acceptés : PNG, JPG ou WEBP.' });
      const imageBuffer = Buffer.from(match[2], 'base64');
      if (!imageBuffer.length || imageBuffer.length > 1_500_000) {
        return res.status(400).json({ error: 'La photo doit faire 1,5 Mo maximum.' });
      }
      const mime = match[1];
      const validSignature = mime === 'image/png'
        ? imageBuffer.length >= 8 && imageBuffer.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
        : mime === 'image/jpeg'
          ? imageBuffer.length >= 3 && imageBuffer[0] === 0xff && imageBuffer[1] === 0xd8 && imageBuffer[2] === 0xff
          : imageBuffer.length >= 12 && imageBuffer.slice(0, 4).toString('ascii') === 'RIFF' && imageBuffer.slice(8, 12).toString('ascii') === 'WEBP';
      if (!validSignature) return res.status(400).json({ error: 'Le contenu du fichier ne correspond pas au format image annoncé.' });
      const orgId = req.user!.organizationId || 'platform';
      const extension = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
      const uploaded = await uploadFile({
        fileName: 'profile-avatar.' + extension,
        buffer: imageBuffer,
        contentType: mime,
        organizationId: orgId,
        category: 'PROFILE_AVATAR',
      });
      avatarUrl = uploaded.fileUrl;
      pendingAvatarUpload = { fileUrl: uploaded.fileUrl, organizationId: orgId };
    }
    const updateValues: Record<string, any> = {
      fullName: input.fullName, phone: input.phone, bio: input.bio,
      birthDate: input.birthDate || '', gender: input.gender || '', address: input.address,
      city: input.city, country: input.country, emergencyContact: input.emergencyContact,
    };
    if (avatarUrl) updateValues.avatarUrl = avatarUrl;
    const [updated] = await db.update(users).set(updateValues).where(eq(users.id, req.user!.id)).returning({ id: users.id });
    if (!updated) return res.status(404).json({ error: 'Profil introuvable.' });
    pendingAvatarUpload = null;
    if (avatarUrl && previousAvatarUrl && previousAvatarUrl !== avatarUrl) {
      await deleteFile(previousAvatarUrl, req.user!.organizationId || 'platform').catch((cleanupError: any) => {
        console.error('[OLD_PROFILE_AVATAR_CLEANUP_FAILED]', { organizationId: req.user!.organizationId || 'platform', errorName: cleanupError?.name || 'UnknownError' });
      });
    }

    const [firstName, ...lastParts] = input.fullName.trim().split(/\s+/);
    const lastName = lastParts.join(' ');
    if (req.user!.role === 'ELEVE') {
      await db.update(students).set({
        firstName, lastName, birthDate: input.birthDate || '', gender: input.gender || '',
      }).where(eq(students.userId, req.user!.id));
    }
    await db.update(personnel).set({
      firstName, lastName, phone: input.phone, address: input.address,
    }).where(eq(personnel.userId, req.user!.id));

    await logAudit({
      organizationId: req.user!.organizationId, userId: req.user!.id,
      action: 'PROFILE_UPDATED', entity: 'USER', entityId: req.user!.id,
      details: 'Informations personnelles du profil mises à jour.',
    });
    const [profile] = await db.select(profileFields).from(users).where(eq(users.id, req.user!.id)).limit(1);
    res.setHeader('Cache-Control', 'private, no-store');
    const visibleProfile = profile ? { ...profile, avatarUrl: profile.avatarUrl ? '/api/auth/profile/avatar' : '' } : profile;
    return res.json({ success: true, profile: visibleProfile, user: visibleProfile });
  } catch (err: any) {
    if (pendingAvatarUpload) {
      await deleteFile(pendingAvatarUpload.fileUrl, pendingAvatarUpload.organizationId).catch((cleanupError: any) => {
        console.error('[PROFILE_AVATAR_ROLLBACK_FAILED]', { organizationId: pendingAvatarUpload?.organizationId, errorName: cleanupError?.name || 'UnknownError' });
      });
    }
    return sendError(res, err, req, 'UPDATE_PROFILE');
  }
};

apiRouter.patch('/auth/profile', requireAuth, updateOwnProfile);
apiRouter.put('/auth/profile', requireAuth, updateOwnProfile);

// Forgot Password - Generates single-use expiring token with SHA-256 hash storage
apiRouter.post('/auth/forgot-password', passwordRecoveryRateLimiter, async (req, res: Response) => {
  if ((process.env.NODE_ENV === 'production' || process.env.FIREBASE_AUTH_ONLY === 'true')) return res.status(410).json({ error: 'La récupération du mot de passe est gérée par Firebase.' });
  try {
    const { email, schoolCode } = z.object({
      email: z.string().email(),
      schoolCode: z.string().optional(),
    }).parse(req.body);

    const cleanEmail = email.toLowerCase().trim();


    // Resolve the account inside the requested school. If the email exists in
    // multiple schools and no school code is supplied, do not pick an arbitrary account.
    const cleanSchoolCode = schoolCode?.trim().toUpperCase();
    let matchedUsers: typeof users.$inferSelect[] = [];

    if (cleanSchoolCode) {
      const [organization] = await db
        .select({ id: organizations.id })
        .from(organizations)
        .where(eq(organizations.code, cleanSchoolCode))
        .limit(1);

      if (organization) {
        matchedUsers = await db
          .select()
          .from(users)
          .where(and(
            eq(users.organizationId, organization.id),
            sql`lower(${users.email}) = ${cleanEmail}`
          ))
          .limit(1);
      }
    } else {
      matchedUsers = await db
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = ${cleanEmail}`)
        .limit(2);
    }

    if (matchedUsers.length === 1) {
      const user = matchedUsers[0];
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const resetId = 'rst_' + crypto.randomUUID();
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

      await db.insert(passwordResets).values({
        id: resetId,
        organizationId: user.organizationId,
        userId: user.id,
        tokenHash,
        expiresAt,
        attempts: 0,
        isUsed: false,
      });

      await logAudit({
        organizationId: user.organizationId,
        userId: user.id,
        action: 'PASSWORD_RESET_REQUESTED',
        entity: 'USER',
        entityId: user.id,
        details: `Demande de réinitialisation de mot de passe`,
        ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '',
      });

      // Delivery failures are logged but do not reveal whether an account exists.
      try {
        const appBaseUrl = process.env.APP_BASE_URL?.trim();
        if (!appBaseUrl) throw new Error('APP_BASE_URL is not configured.');
        const resetUrl = new URL('/auth/personnel', appBaseUrl);
        resetUrl.searchParams.set('resetToken', rawToken);
        const { sendTransactionalEmail } = await import('./email.ts');
        await sendTransactionalEmail({
          to: user.email,
          subject: 'Réinitialisation de votre mot de passe — SCHOOL HAÏTI',
          html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#14213d"><h2>SCHOOL HAÏTI</h2><p>Une demande de réinitialisation du mot de passe de votre compte a été reçue.</p><p><a href="${resetUrl.toString()}" style="display:inline-block;padding:12px 18px;background:#14213d;color:#fff;text-decoration:none">Réinitialiser mon mot de passe</a></p><p>Ce lien expire dans une heure et ne peut être utilisé qu'une seule fois.</p><p>Si vous n'avez pas demandé cette opération, ignorez cet email.</p></div>`,
          text: `Une demande de réinitialisation a été reçue. Ouvrez ce lien dans l'heure : ${resetUrl.toString()}`,
        });
      } catch (emailError) {
        console.error('[PASSWORD_RESET_EMAIL] Unable to send recovery email:', emailError);
      }
      return res.json({
        success: true,
        message: 'Si cette adresse email est enregistrée, les instructions de réinitialisation ont été envoyées.',
      });
    }

    // Always return success message (prevent account enumeration)
    res.json({
      success: true,
      message: 'Si cette adresse email est enregistrée, les instructions de réinitialisation ont été générées.',
    });
  } catch (err: any) {
    return sendError(res, err, undefined, 'FORGOT_PASSWORD');
  }
});

// Reset Password - Validates token hash, updates password, revokes sessions
apiRouter.post('/auth/reset-password', passwordResetRateLimiter, async (req, res: Response) => {
  if ((process.env.NODE_ENV === 'production' || process.env.FIREBASE_AUTH_ONLY === 'true')) return res.status(410).json({ error: 'La réinitialisation du mot de passe est gérée par Firebase.' });
  try {
    const body = z.object({
      token: z.string().min(10),
      newPassword: z.string().min(8, 'Le mot de passe doit comporter au moins 8 caractères.').optional(),
      password: z.string().min(8, 'Le mot de passe doit comporter au moins 8 caractères.').optional(),
    }).parse(req.body);

    const targetPassword = body.newPassword || body.password;
    if (!targetPassword) {
      throw { status: 400, message: 'Le mot de passe doit comporter au moins 8 caractères.' };
    }

    const tokenHash = crypto.createHash('sha256').update(body.token.trim()).digest('hex');

    await db.transaction(async (tx: any) => {
      const resetRows = await tx.execute(
        sql`SELECT id, organization_id, user_id, expires_at, is_used, attempts FROM password_resets WHERE token_hash = ${tokenHash} FOR UPDATE`
      );
      const rows = resetRows.rows || resetRows;
      if (!rows || rows.length === 0) {
        throw { status: 400, message: 'Jeton de réinitialisation expiré ou invalide.' };
      }

      const resetRecord = rows[0];
      if (resetRecord.is_used) {
        throw { status: 400, message: 'Ce jeton de réinitialisation est expiré ou invalide (déjà utilisé).' };
      }
      if (new Date(resetRecord.expires_at).getTime() < Date.now()) {
        throw { status: 400, message: 'Ce jeton de réinitialisation est expiré ou invalide.' };
      }
      if (Number(resetRecord.attempts || 0) >= 5) {
        throw { status: 400, message: 'Trop de tentatives avec ce jeton. Veuillez en demander un nouveau.' };
      }

      const pwdHash = await hashPassword(targetPassword);

      // Update password
      await tx
        .update(users)
        .set({ passwordHash: pwdHash })
        .where(eq(users.id, resetRecord.user_id));

      // Mark token used
      await tx
        .update(passwordResets)
        .set({ isUsed: true })
        .where(eq(passwordResets.id, resetRecord.id));

      // Revoke all existing sessions for user
      await tx
        .update(sessions)
        .set({ isRevoked: true })
        .where(eq(sessions.userId, resetRecord.user_id));

      await tx.insert(auditLogs).values({
        id: 'aud_' + crypto.randomUUID(),
        organizationId: resetRecord.organization_id,
        userId: resetRecord.user_id,
        action: 'PASSWORD_RESET_COMPLETED',
        entity: 'USER',
        entityId: resetRecord.user_id,
        details: 'Mot de passe réinitialisé via jeton sécurisé et toutes les sessions révoquées.',
        ip: (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '',
      });
    });

    res.json({
      success: true,
      message: 'Votre mot de passe a été réinitialisé avec succès. Veuillez vous connecter avec votre nouveau mot de passe.',
    });
  } catch (err: any) {
    return sendError(res, err, undefined, 'RESET_PASSWORD');
  }
});

// Verify Account / Session authenticity
apiRouter.get('/auth/verify', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    res.json({
      success: true,
      verified: true,
      user: req.user,
    });
  } catch (err: any) {
    return sendError(res, err, req, 'VERIFY');
  }
});

// Me endpoint
apiRouter.get('/auth/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.user!.scope === 'PLATFORM') {
      return res.json({
        user: req.user,
        organization: null,
      });
    }
    const orgList = await db.select().from(organizations).where(eq(organizations.id, req.user!.organizationId!)).limit(1);
    res.json({
      user: req.user,
      organization: orgList[0] || null,
    });
  } catch (err: any) {
    return sendError(res, err, req, 'ME');
  }
});

// Self-service profile: only the authenticated user's own personal fields can be changed.
apiRouter.get('/auth/profile', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const [account] = await db.select({
      id: users.id, fullName: users.fullName, email: users.email, phone: users.phone,
      birthDate: users.birthDate, gender: users.gender, address: users.address,
      city: users.city, country: users.country, emergencyContact: users.emergencyContact,
      avatarUrl: users.avatarUrl, bio: users.bio, institutionalId: users.institutionalId,
      role: users.role,
    }).from(users).where(eq(users.id, req.user!.id)).limit(1);
    if (!account) return res.status(404).json({ error: 'Profil introuvable.' });
    return res.json({ profile: account });
  } catch (err: any) {
    return sendError(res, err, req, 'GET_OWN_PROFILE');
  }
});

apiRouter.put('/auth/profile', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const profileSchema = z.object({
      fullName: z.string().trim().min(2).max(120),
      phone: z.string().trim().max(40).optional().default(''),
      birthDate: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/).optional().default(''),
      gender: z.enum(['', 'M', 'F', 'OTHER', 'PREFER_NOT_TO_SAY']).optional().default(''),
      address: z.string().trim().max(240).optional().default(''),
      city: z.string().trim().max(100).optional().default(''),
      country: z.string().trim().max(100).optional().default(''),
      emergencyContact: z.string().trim().max(40).optional().default(''),
      bio: z.string().trim().max(500).optional().default(''),
      avatarData: z.string().max(2_500_000).optional(),
    });
    const data = profileSchema.parse(req.body);
    let avatarUrl: string | undefined;
    if (data.avatarData) {
      const match = data.avatarData.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
      if (!match) return res.status(400).json({ error: 'Image invalide. Formats acceptés : PNG, JPG ou WEBP.' });
      const imageBuffer = Buffer.from(match[2], 'base64');
      if (!imageBuffer.length || imageBuffer.length > 1_500_000) {
        return res.status(400).json({ error: 'La photo doit faire 1,5 Mo maximum.' });
      }
      const orgId = req.user!.organizationId || 'platform';
      const ext = match[1] === 'image/png' ? 'png' : match[1] === 'image/webp' ? 'webp' : 'jpg';
      const uploaded = await uploadFile({
        fileName: 'profile-avatar.' + ext,
        buffer: imageBuffer,
        contentType: match[1],
        organizationId: orgId,
        category: 'profile-avatar',
      });
      avatarUrl = uploaded.fileUrl;
    }
    const updateValues: Record<string, any> = {
      fullName: data.fullName, phone: data.phone, birthDate: data.birthDate,
      gender: data.gender, address: data.address, city: data.city,
      country: data.country, emergencyContact: data.emergencyContact, bio: data.bio,
    };
    if (avatarUrl) updateValues.avatarUrl = avatarUrl;
    await db.transaction(async (tx: any) => {
      await tx.update(users).set(updateValues).where(eq(users.id, req.user!.id));

      if (!req.user!.organizationId) return;
      const nameParts = data.fullName.trim().split(/\s+/);
      const firstName = nameParts.shift() || data.fullName;
      const lastName = nameParts.join(' ') || firstName;

      if (req.user!.role === 'ELEVE') {
        await tx.update(students).set({
          firstName, lastName, birthDate: data.birthDate,
          ...(data.gender === 'M' || data.gender === 'F' ? { gender: data.gender } : {}),
        }).where(and(
          eq(students.userId, req.user!.id),
          eq(students.organizationId, req.user!.organizationId),
        ));
      }

      if (['DIRECTION', 'ADMINISTRATION', 'COMPTABILITE', 'RH', 'SERVICES_SCOLAIRES', 'PROFESSEUR'].includes(req.user!.role || '')) {
        await tx.update(personnel).set({
          firstName,
          lastName,
          gender: data.gender === 'M' || data.gender === 'F' ? data.gender : sql`gender`,
          phone: data.phone,
          address: data.address,
          updatedAt: new Date(),
        }).where(and(
          eq(personnel.userId, req.user!.id),
          eq(personnel.organizationId, req.user!.organizationId),
        ));
      }
    });
    await logAudit({
      organizationId: req.user!.organizationId,
      userId: req.user!.id,
      action: 'PROFILE_UPDATED',
      entity: 'USER',
      entityId: req.user!.id,
      details: 'L’utilisateur a modifié ses propres informations de profil.',
    });
    const [profile] = await db.select({
      id: users.id, fullName: users.fullName, email: users.email, phone: users.phone,
      birthDate: users.birthDate, gender: users.gender, address: users.address,
      city: users.city, country: users.country, emergencyContact: users.emergencyContact,
      avatarUrl: users.avatarUrl, bio: users.bio, institutionalId: users.institutionalId,
      role: users.role,
    }).from(users).where(eq(users.id, req.user!.id)).limit(1);
    return res.json({ success: true, profile });
  } catch (err: any) {
    return sendError(res, err, req, 'UPDATE_OWN_PROFILE');
  }
});

// Return only the current user's active school-personnel capabilities.
apiRouter.get('/auth/permissions', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user?.organizationId;
    if (!orgId || req.user?.scope !== 'SCHOOL') {
      return res.status(403).json({ error: 'Accès réservé aux comptes scolaires.' });
    }
    const rows = await db
      .select({ permission: personnelPermissions.permission })
      .from(personnelPermissions)
      .innerJoin(personnel, eq(personnel.id, personnelPermissions.personnelId))
      .where(and(
        eq(personnelPermissions.organizationId, orgId),
        eq(personnel.organizationId, orgId),
        eq(personnel.userId, req.user!.id),
        eq(personnel.status, 'ACTIVE'),
        isNull(personnelPermissions.revokedAt),
        or(isNull(personnelPermissions.expiresAt), gt(personnelPermissions.expiresAt, new Date())),
      ));
    const DIRECTION_FORBIDDEN_ACADEMIC_WRITES = new Set([
      'academic.courses.manage',
      'academic.grades.manage',
      'academic.assignments.manage',
      'academic.assessments.manage',
      'academic.competencies.evaluate',
    ]);
    const permissions = new Set(rows
      .map((row) => row.permission)
      .filter((permission) => req.user?.role !== 'DIRECTION' || !DIRECTION_FORBIDDEN_ACADEMIC_WRITES.has(permission)));
    if (req.user?.role === 'DIRECTION') {
      // Baseline school-management capabilities retained for the Director.
      permissions.add('personnel.read');
      permissions.add('personnel.create');
      permissions.add('students.manage');
      permissions.add('guardians.manage');
      permissions.add('academic.structure.manage');
      permissions.add('academic.timetables.manage');
      permissions.add('maintenance.read');
      permissions.add('maintenance.manage');
    }
    return res.json({ permissions: Array.from(permissions) });
  } catch (err: any) {
    return sendError(res, err, req, 'AUTH_PERMISSIONS');
  }
});

// Update E2EE Public Key
apiRouter.post('/auth/update-public-key', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { publicKeyE2ee } = publicKeySchema.parse(req.body);
    const fingerprint = await computeKeyFingerprint(publicKeyE2ee);

    const currentUserList = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
    const currentVer = currentUserList[0]?.keyVersion || 1;
    const newVer = currentVer + 1;

    await db
      .update(users)
      .set({
        publicKeyE2ee,
        keyVersion: newVer,
        keyFingerprint: fingerprint,
        keyUpdatedAt: new Date(),
      })
      .where(eq(users.id, req.user!.id));

    await logAudit({
      organizationId: req.user!.organizationId,
      userId: req.user!.id,
      action: 'KEY_ROTATED',
      entity: 'KEY',
      entityId: req.user!.id,
      details: `Clé publique E2EE mise à jour (Version ${newVer}, Empreinte: ${fingerprint})`,
    });

    res.json({ success: true, keyVersion: newVer, keyFingerprint: fingerprint });
  } catch (err: any) {
    return sendError(res, err, req, 'UPDATE_PUBLIC_KEY');
  }
});

// Change Password
// List active sessions for the signed-in user; token hashes and secrets are never exposed.
apiRouter.get('/auth/sessions', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const conditions: any[] = [eq(sessions.userId, actor.id), eq(sessions.isRevoked, false), gt(sessions.expiresAt, new Date())];
    if (actor.scope === 'SCHOOL') {
      if (!actor.organizationId) return res.status(403).json({ error: 'Établissement invalide.' });
      conditions.push(eq(sessions.organizationId, actor.organizationId));
    } else {
      conditions.push(eq(sessions.scope, 'PLATFORM'));
    }
    const rows = await db.select({
      id: sessions.id, userAgent: sessions.userAgent, createdAt: sessions.createdAt,
      expiresAt: sessions.expiresAt, isCurrent: sessions.tokenHash,
    }).from(sessions).where(and(...conditions)).orderBy(desc(sessions.createdAt)).limit(50);
    return res.json({ items: rows.map(({ isCurrent, ...row }) => ({ ...row, isCurrent: Boolean(req.tokenHash && isCurrent === req.tokenHash) })) });
  } catch (err: any) {
    return sendError(res, err, req, 'AUTH_SESSIONS_LIST');
  }
});

// Revoke one of the signed-in user's other sessions. The current session cannot be revoked here.
apiRouter.delete('/auth/sessions/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.params.id || req.params.id.length > 128) return res.status(400).json({ error: 'Identifiant de session invalide.' });
    const actor = req.user!;
    const conditions: any[] = [
      eq(sessions.id, req.params.id), eq(sessions.userId, actor.id),
      eq(sessions.isRevoked, false), gt(sessions.expiresAt, new Date()),
    ];
    if (actor.scope === 'SCHOOL') {
      if (!actor.organizationId) return res.status(403).json({ error: 'Établissement invalide.' });
      conditions.push(eq(sessions.organizationId, actor.organizationId));
    } else {
      conditions.push(eq(sessions.scope, 'PLATFORM'));
    }
    const [target] = await db.select({ id: sessions.id, tokenHash: sessions.tokenHash })
      .from(sessions).where(and(...conditions)).limit(1);
    if (!target) return res.status(404).json({ error: 'Session introuvable ou déjà révoquée.' });
    if (req.tokenHash && target.tokenHash === req.tokenHash) {
      return res.status(400).json({ error: 'Utilisez la déconnexion pour fermer la session actuelle.' });
    }
    await db.update(sessions).set({ isRevoked: true }).where(and(
      eq(sessions.id, target.id), eq(sessions.userId, actor.id),
      actor.scope === 'SCHOOL' ? eq(sessions.organizationId, actor.organizationId!) : eq(sessions.scope, 'PLATFORM'),
    ));
    await logAudit({
      organizationId: actor.organizationId, userId: actor.id, action: 'SESSION_REVOKED',
      entity: 'SESSION', entityId: target.id, details: 'Révocation d’une autre session depuis les paramètres de sécurité.',
    });
    return res.json({ revoked: true });
  } catch (err: any) {
    return sendError(res, err, req, 'AUTH_SESSION_REVOKE');
  }
});

apiRouter.post('/auth/change-password', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
    const userList = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
    const user = userList[0];
    if (!user) return res.status(404).json({ error: 'Utilisateur introuvable.' });

    if (process.env.NODE_ENV === 'production' || process.env.FIREBASE_AUTH_ONLY === 'true') {
      if (!user.firebaseUid) return res.status(404).json({ error: 'Compte Firebase associé introuvable.' });
      const bearer = (req.headers.authorization || '').match(/^Bearer ([^\\s]+)$/i);
      if (!bearer) return res.status(401).json({ error: 'Une réauthentification Firebase récente est requise.' });
      let firebaseIdentity;
      try { firebaseIdentity = await getFirebaseAdminAuth().verifyIdToken(bearer[1], true); }
      catch { return res.status(401).json({ error: 'Jeton Firebase invalide ou révoqué.' }); }
      if (firebaseIdentity.uid !== user.firebaseUid || firebaseIdentity.email?.trim().toLowerCase() !== user.email.trim().toLowerCase() ||
          !Number.isFinite(firebaseIdentity.auth_time) || Date.now() / 1000 - firebaseIdentity.auth_time > 5 * 60) {
        return res.status(401).json({ error: 'Veuillez vous reconnecter avant de modifier le mot de passe.' });
      }
      await getFirebaseAdminAuth().updateUser(user.firebaseUid, { password: newPassword });
    } else {
      if (!await comparePassword(currentPassword, user.passwordHash)) {
        return res.status(401).json({ error: 'Le mot de passe actuel est incorrect.' });
      }
    }

    const newHash = await hashPassword(newPassword);
    await db.update(users).set({ passwordHash: newHash }).where(eq(users.id, req.user!.id));

    // Revoke all existing sessions and create fresh session
    await revokeAllUserSessions(req.user!.id);
    const newToken = await createSession(req.user!, req);

    res.cookie('sh_session', newToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    setCsrfCookie(res);

    await logAudit({
      organizationId: req.user!.organizationId,
      userId: req.user!.id,
      action: 'PASSWORD_CHANGE',
      entity: 'USER',
      entityId: req.user!.id,
      details: 'Modification du mot de passe et révocation de toutes les sessions actives.',
    });

    // Rule 4: Do not return token in JSON
    res.json({ success: true, message: 'Mot de passe modifié avec succès.' });
  } catch (err: any) {
    return sendError(res, err, req, 'CHANGE_PASSWORD');
  }
});

// ============================================================
// 2. DIRECTION: CLASSES, SUBJECTS & ENROLLMENTS
// ============================================================

// Get Classes
apiRouter.get('/classes', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 50));
    const offset = (page - 1) * limit;
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const level = typeof req.query.level === 'string' ? req.query.level.trim() : '';

    const conditions = [eq(classes.organizationId, orgId)];
    if (req.user!.role === 'PROFESSEUR') {
      const assignedClassIds = await getTeacherAssignedClassIds(req.user!.id, orgId);
      if (!assignedClassIds.length) return res.json([]);
      conditions.push(inArray(classes.id, assignedClassIds));
    } else if (req.user!.role === 'ELEVE') {
      const student = await getStudentForUser(req.user!.id, orgId);
      if (!student || !['ENROLLED', 'ACTIVE'].includes(student.status) || !student.classId) return res.json([]);
      conditions.push(eq(classes.id, student.classId));
    } else if (req.user!.role === 'PARENT') {
      const childIds = await getGuardianChildrenIds(req.user!.id, orgId);
      if (!childIds.length) return res.json([]);
      const childClasses = await db.select({ classId: students.classId })
        .from(students)
        .where(and(
          eq(students.organizationId, orgId),
          inArray(students.id, childIds),
          inArray(students.status, ['ENROLLED', 'ACTIVE']),
        ));
      const childClassIds = [...new Set(childClasses.map((row: any) => row.classId).filter(Boolean))] as string[];
      if (!childClassIds.length) return res.json([]);
      conditions.push(inArray(classes.id, childClassIds));
    }
    if (search) {
      conditions.push(sql`lower(${classes.name}) LIKE ${'%' + search + '%'}`);
    }
    if (level) {
      conditions.push(eq(classes.level, level));
    }

    const [countResult, classList] = await Promise.all([
      db.select({ count: count() }).from(classes).where(and(...conditions)),
      db
        .select()
        .from(classes)
        .where(and(...conditions))
        .orderBy(classes.level, classes.name)
        .limit(limit)
        .offset(offset),
    ]);

    const total = Number(countResult[0]?.count || 0);
    const totalPages = Math.ceil(total / limit);
    res.setHeader('X-Total-Count', total);
    res.setHeader('X-Page', page);
    res.setHeader('X-Limit', limit);
    res.setHeader('X-Total-Pages', totalPages);

    if (req.query.paginated === 'true' || req.query.page !== undefined) {
      return res.json({
        data: classList,
        pagination: { total, page, limit, totalPages, hasMore: page * limit < total },
      });
    }

    res.json(classList);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_CLASSES');
  }
});

// Get Class by ID (Strict Object Access Control)
apiRouter.get('/classes/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const classId = req.params.id;
    const orgId = req.user!.organizationId;

    if (req.user!.role === 'PROFESSEUR' && !(await requireTeacherClassAccess(req.user!, classId))) {
      return res.status(403).json({ error: 'Cette classe ne vous est pas attribuée.' });
    }

    const existsElsewhere = await db
      .select({ id: classes.id, organizationId: classes.organizationId })
      .from(classes)
      .where(eq(classes.id, classId))
      .limit(1);

    if (existsElsewhere.length === 0) {
      return res.status(404).json({ error: 'Classe introuvable.' });
    }
    if (existsElsewhere[0].organizationId !== orgId) {
      return res.status(403).json({ error: 'Accès interdit aux classes d’un autre établissement.' });
    }

    if (req.user!.role === 'ELEVE') {
      const student = await getStudentForUser(req.user!.id, orgId);
      if (!student || !['ENROLLED', 'ACTIVE'].includes(student.status) || student.classId !== classId) {
        return res.status(403).json({ error: 'Cette classe n’est pas accessible à votre compte élève.' });
      }
    } else if (req.user!.role === 'PARENT') {
      const childIds = await getGuardianChildrenIds(req.user!.id, orgId);
      const [enrolledChild] = childIds.length ? await db.select({ id: students.id }).from(students).where(and(
        inArray(students.id, childIds),
        eq(students.organizationId, orgId),
        eq(students.classId, classId),
        inArray(students.status, ['ENROLLED', 'ACTIVE']),
      )).limit(1) : [];
      if (!enrolledChild) {
        return res.status(403).json({ error: 'Cette classe n’est associée à aucun enfant actuellement inscrit.' });
      }
    }

    const cls = await db
      .select()
      .from(classes)
      .where(and(eq(classes.id, classId), eq(classes.organizationId, orgId)))
      .limit(1);

    res.json(cls[0]);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_CLASS_BY_ID');
  }
});

// Create Class
apiRouter.post('/classes', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('academic.structure.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { name, level, section, room, capacity } = req.body;
    if (!name || !level) {
      return res.status(400).json({ error: 'Le nom et le niveau de la classe sont requis.' });
    }

    const id = 'cls_' + crypto.randomUUID();
    await db.insert(classes).values({
      id,
      organizationId: req.user!.organizationId,
      name,
      level,
      section: section || 'A',
      room: room || '',
      capacity: capacity ? parseInt(capacity) : 40,
    });

    await logAudit({
      organizationId: req.user!.organizationId,
      userId: req.user!.id,
      action: 'CREATE_CLASS',
      entity: 'CLASS',
      entityId: id,
      details: `Création de la classe ${name} (${level})`,
    });

    res.status(201).json({ id, name, level, section: section || 'A', room: room || '', capacity: capacity || 40 });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Liste des matières et barèmes configurés pour une classe.
apiRouter.get('/classes/:id/subjects', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('academic.structure.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const classId = req.params.id;
    const [classRow] = await db.select({ id: classes.id }).from(classes)
      .where(and(eq(classes.id, classId), eq(classes.organizationId, orgId))).limit(1);
    if (!classRow) return res.status(404).json({ error: 'Classe introuvable.' });

    const rows = await db.select({
      id: classSubjects.id,
      classId: classSubjects.classId,
      subjectId: classSubjects.subjectId,
      name: subjects.name,
      code: subjects.code,
      maxScore: classSubjects.maxScore,
      coefficient: classSubjects.coefficient,
    }).from(classSubjects)
      .innerJoin(subjects, and(eq(subjects.id, classSubjects.subjectId), eq(subjects.organizationId, orgId)))
      .where(and(eq(classSubjects.organizationId, orgId), eq(classSubjects.classId, classId)))
      .orderBy(subjects.name);
    const assignmentRows = rows.length ? await db.select({
      id: teacherAssignments.id,
      teacherId: teacherAssignments.teacherId,
      subjectId: teacherAssignments.subjectId,
      createdAt: teacherAssignments.createdAt,
      teacherName: sql<string>`COALESCE(${users.fullName}, ${teachers.matricule})`,
    }).from(teacherAssignments)
      .innerJoin(teachers, and(eq(teachers.id, teacherAssignments.teacherId), eq(teachers.organizationId, orgId)))
      .leftJoin(users, and(eq(users.id, teachers.userId), eq(users.organizationId, orgId)))
      .where(and(eq(teacherAssignments.organizationId, orgId), eq(teacherAssignments.classId, classId)))
      .orderBy(desc(teacherAssignments.createdAt), desc(teacherAssignments.id)) : [];
    const assignmentBySubject = new Map<string, any>();
    for (const assignment of assignmentRows) {
      if (!assignmentBySubject.has(assignment.subjectId)) assignmentBySubject.set(assignment.subjectId, assignment);
    }
    return res.json(rows.map((row: any) => {
      const assigned = assignmentBySubject.get(row.subjectId);
      return { ...row, teacherId: assigned?.teacherId || null, teacherName: assigned?.teacherName || null };
    }));
  } catch (err: any) {
    return sendError(res, err, req, 'GET_CLASS_SUBJECTS');
  }
});

// Associer une matière à une classe ou actualiser son barème/coefficient.
apiRouter.post('/classes/:id/subjects', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('academic.structure.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const classId = req.params.id;
    const subjectId = typeof req.body.subjectId === 'string' ? req.body.subjectId.trim() : '';
    const maxScore = Number(req.body.maxScore);
    const coefficient = Number(req.body.coefficient ?? 1);
    const teacherId = typeof req.body.teacherId === 'string' ? req.body.teacherId.trim() : '';
    if (!subjectId || !teacherId || !Number.isFinite(maxScore) || maxScore <= 0 || !Number.isInteger(coefficient) || coefficient < 1 || coefficient > 1000) {
      return res.status(400).json({ error: 'Matière, professeur, barème positif et coefficient entier valide requis.' });
    }

    const [classRow] = await db.select({ id: classes.id }).from(classes)
      .where(and(eq(classes.id, classId), eq(classes.organizationId, orgId))).limit(1);
    if (!classRow) return res.status(404).json({ error: 'Classe introuvable.' });
    const [subjectRow] = await db.select({ id: subjects.id }).from(subjects)
      .where(and(eq(subjects.id, subjectId), eq(subjects.organizationId, orgId))).limit(1);
    if (!subjectRow) return res.status(404).json({ error: 'Matière introuvable dans cet établissement.' });
    const [teacherRow] = await db.select({ id: teachers.id }).from(teachers)
      .where(and(eq(teachers.id, teacherId), eq(teachers.organizationId, orgId))).limit(1);
    if (!teacherRow) return res.status(404).json({ error: 'Professeur introuvable dans cet établissement.' });

    const saved = await db.transaction(async (tx: any) => {
      const [classSubject] = await tx.insert(classSubjects).values({
      id: 'cls_sbj_' + crypto.randomUUID(),
      organizationId: orgId,
      classId,
      subjectId,
      maxScore,
      coefficient,
    }).onConflictDoUpdate({
      target: [classSubjects.organizationId, classSubjects.classId, classSubjects.subjectId],
      set: { maxScore, coefficient },
      }).returning();

      // Une seule personne est responsable d'une matière dans une classe.
      await tx.delete(teacherAssignments).where(and(
        eq(teacherAssignments.organizationId, orgId),
        eq(teacherAssignments.classId, classId),
        eq(teacherAssignments.subjectId, subjectId),
      ));
      const [assignment] = await tx.insert(teacherAssignments).values({
        id: 'tch_asg_' + crypto.randomUUID(),
        organizationId: orgId,
        teacherId,
        classId,
        subjectId,
      }).returning();
      return { classSubject, assignment };
    });

    await logAudit({
      organizationId: orgId,
      userId: req.user!.id,
      action: 'UPSERT_CLASS_SUBJECT',
      entity: 'CLASS_SUBJECT',
      entityId: saved.classSubject.id,
      details: `Configuration de la matière ${subjectId} pour la classe ${classId} : barème ${maxScore}, coefficient ${coefficient}.`,
    });
    return res.status(200).json({ ...saved.classSubject, teacherId: saved.assignment.teacherId });
  } catch (err: any) {
    return sendError(res, err, req, 'UPSERT_CLASS_SUBJECT');
  }
});

// Get Subjects
apiRouter.get('/subjects', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const conditions = [eq(subjects.organizationId, orgId)];
    if (req.user!.role === 'PROFESSEUR') {
      const assignedSubjectIds = await getTeacherAssignedSubjectIds(req.user!.id, orgId);
      if (!assignedSubjectIds.length) return res.json([]);
      conditions.push(inArray(subjects.id, assignedSubjectIds));
    }
    const subjectList = await db
      .select()
      .from(subjects)
      .where(and(...conditions))
      .orderBy(subjects.name);
    res.json(subjectList);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Create Subject
apiRouter.post('/subjects', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('academic.structure.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { name, code, coefficient, color } = req.body;
    if (!name || !code) {
      return res.status(400).json({ error: 'Nom et code de la matière requis.' });
    }

    const id = 'sbj_' + crypto.randomUUID();
    await db.insert(subjects).values({
      id,
      organizationId: req.user!.organizationId,
      name,
      code: code.toUpperCase(),
      coefficient: coefficient ? parseInt(coefficient) : 1,
      color: color || '#0B3D2E',
    });

    res.status(201).json({ id, name, code: code.toUpperCase(), coefficient: coefficient || 1, color: color || '#0B3D2E' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Teachers (with robust pagination)
apiRouter.get('/teachers', requireAuth, requireOperationalPermission('personnel.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userRole = req.user!.role;
    const orgId = req.user!.organizationId;
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 50));
    const offset = (page - 1) * limit;
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const specialty = typeof req.query.specialty === 'string' ? req.query.specialty.trim() : '';

    const conditions = [eq(teachers.organizationId, orgId)];
    if (search) {
      conditions.push(sql`(lower(COALESCE(${users.fullName}, CONCAT(${personnel.firstName}, ' ', ${personnel.lastName}), '')) LIKE ${'%' + search + '%'} OR lower(${teachers.matricule}) LIKE ${'%' + search + '%'})`);
    }
    if (specialty) {
      conditions.push(eq(teachers.specialty, specialty));
    }

    if (userRole === 'DIRECTION') {
      const [countResult, teacherList] = await Promise.all([
        db.select({ count: count() }).from(teachers)
          .leftJoin(users, and(eq(users.id, teachers.userId), eq(users.organizationId, orgId)))
          .leftJoin(personnel, and(eq(personnel.id, teachers.personnelId), eq(personnel.organizationId, orgId)))
          .where(and(...conditions)),
        db.select({
          id: teachers.id,
          organizationId: teachers.organizationId,
          userId: teachers.userId,
          personnelId: teachers.personnelId,
          matricule: teachers.matricule,
          specialty: teachers.specialty,
          fullName: sql<string>`COALESCE(${users.fullName}, NULLIF(CONCAT(${personnel.firstName}, ' ', ${personnel.lastName}), ' '), ${teachers.matricule})`,
          email: users.email,
          phone: users.phone,
          isActive: users.isActive,
        }).from(teachers)
          .leftJoin(users, and(eq(users.id, teachers.userId), eq(users.organizationId, orgId)))
          .leftJoin(personnel, and(eq(personnel.id, teachers.personnelId), eq(personnel.organizationId, orgId)))
          .leftJoin(activationCodes, and(
            eq(activationCodes.organizationId, teachers.organizationId),
            eq(activationCodes.targetIdentifier, teachers.matricule),
            eq(activationCodes.isUsed, false),
            eq(activationCodes.isRevoked, false),
          ))
          .where(and(...conditions))
          .orderBy(sql`COALESCE(${users.fullName}, ${personnel.lastName}, ${teachers.matricule})`)
          .limit(limit).offset(offset),
      ]);

      const total = Number(countResult[0]?.count || 0);
      const totalPages = Math.ceil(total / limit);
      res.setHeader('X-Total-Count', total);
      res.setHeader('X-Page', page);
      res.setHeader('X-Limit', limit);
      res.setHeader('X-Total-Pages', totalPages);

      if (req.query.paginated === 'true' || req.query.page !== undefined) {
        return res.json({ data: teacherList, pagination: { total, page, limit, totalPages, hasMore: page * limit < total } });
      }
      return res.json(teacherList);

    } else {
      // Non-direction users: only public profile information (strictly no private phone, email, hireDate, matricule, activationCode)
      const publicConditions = [...conditions, eq(users.isActive, true)];
      const [countResult, publicList] = await Promise.all([
        db
          .select({ count: count() })
          .from(teachers)
          .innerJoin(users, eq(users.id, teachers.userId))
          .where(and(...publicConditions)),
        db
          .select({
            id: teachers.id,
            organizationId: teachers.organizationId,
            fullName: users.fullName,
            specialty: teachers.specialty,
            avatarUrl: users.avatarUrl,
          })
          .from(teachers)
          .innerJoin(users, eq(users.id, teachers.userId))
          .where(and(...publicConditions))
          .orderBy(users.fullName)
          .limit(limit)
          .offset(offset),
      ]);

      const total = Number(countResult[0]?.count || 0);
      const totalPages = Math.ceil(total / limit);
      res.setHeader('X-Total-Count', total);
      res.setHeader('X-Page', page);
      res.setHeader('X-Limit', limit);
      res.setHeader('X-Total-Pages', totalPages);

      if (req.query.paginated === 'true' || req.query.page !== undefined) {
        return res.json({
          data: publicList,
          pagination: { total, page, limit, totalPages, hasMore: page * limit < total },
        });
      }

      return res.json(publicList);
    }
  } catch (err: any) {
    return sendError(res, err, req, 'GET_TEACHERS');
  }
});

// Get Teacher by ID (Strict Object Access Control)
apiRouter.get('/teachers/:id', requireAuth, requireOperationalPermission('personnel.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const teacherId = req.params.id;
    const orgId = req.user!.organizationId;
    const userRole = req.user!.role;

    const existsElsewhere = await db
      .select({ id: teachers.id, organizationId: teachers.organizationId })
      .from(teachers)
      .where(eq(teachers.id, teacherId))
      .limit(1);

    if (existsElsewhere.length === 0) {
      return res.status(404).json({ error: 'Enseignant introuvable.' });
    }
    if (existsElsewhere[0].organizationId !== orgId) {
      return res.status(403).json({ error: 'Accès interdit aux enseignants d’un autre établissement.' });
    }

    if (userRole === 'DIRECTION') {
      const teacherList = await db
        .select({
          id: teachers.id,
          organizationId: teachers.organizationId,
          userId: teachers.userId,
          matricule: teachers.matricule,
          specialty: teachers.specialty,
          fullName: users.fullName,
          email: users.email,
          phone: users.phone,
          isActive: users.isActive,
        })
        .from(teachers)
        .innerJoin(users, eq(users.id, teachers.userId))
        .leftJoin(
          activationCodes,
          and(
            eq(activationCodes.organizationId, teachers.organizationId),
            eq(activationCodes.targetIdentifier, teachers.matricule),
            eq(activationCodes.isUsed, false),
            eq(activationCodes.isRevoked, false)
          )
        )
        .where(and(eq(teachers.id, teacherId), eq(teachers.organizationId, orgId)))
        .limit(1);

      if (teacherList.length === 0) return res.status(404).json({ error: 'Enseignant introuvable.' });
      return res.json(teacherList[0]);
    } else {
      const publicList = await db
        .select({
          id: teachers.id,
          organizationId: teachers.organizationId,
          fullName: users.fullName,
          specialty: teachers.specialty,
          avatarUrl: users.avatarUrl,
        })
        .from(teachers)
        .innerJoin(users, eq(users.id, teachers.userId))
        .where(and(eq(teachers.id, teacherId), eq(teachers.organizationId, orgId), eq(users.isActive, true)))
        .limit(1);

      if (publicList.length === 0) return res.status(404).json({ error: 'Enseignant introuvable.' });
      return res.json(publicList[0]);
    }
  } catch (err: any) {
    return sendError(res, err, req, 'GET_TEACHER_BY_ID');
  }
});

// Create Teacher (Direction only)
apiRouter.post('/teachers', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('personnel.create'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { fullName, email, phone, specialty, hireDate } = teacherCreateSchema.parse(req.body);
    let { matricule } = req.body;

    const orgId = req.user!.organizationId;
    if (!matricule || !matricule.trim()) {
      matricule = 'TCH-' + new Date().getFullYear() + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();
    }
    const cleanMatricule = matricule.trim().toUpperCase();

    const existing = await db
      .select()
      .from(teachers)
      .where(and(eq(teachers.organizationId, orgId), eq(teachers.matricule, cleanMatricule)))
      .limit(1);

    if (existing.length > 0) {
      return res.status(400).json({ error: 'Un enseignant avec ce matricule existe déjà.' });
    }

    const userId = 'usr_' + crypto.randomUUID();
    const teacherId = 'tch_' + crypto.randomUUID();
    const actCode = generateActivationCode('ACT-TCH');
    const initialPwd = crypto.randomBytes(12).toString('hex');
    const pwdHash = await hashPassword(initialPwd);

    await db.transaction(async (tx: any) => {
      // 1. Create User
      await tx.insert(users).values({
        id: userId,
        organizationId: orgId,
        institutionalId: cleanMatricule,
        email: email.toLowerCase().trim(),
        passwordHash: pwdHash,
        role: 'PROFESSEUR',
        fullName,
        phone: phone || '',
        isActive: true,
      });

      // 2. Create Teacher
      await tx.insert(teachers).values({
        id: teacherId,
        organizationId: orgId,
        userId,
        matricule: cleanMatricule,
        specialty: specialty || '',
        hireDate: hireDate || new Date().toISOString().split('T')[0],
      });

      // 3. Store Activation Code (hash-only, never plaintext)
      await tx.insert(activationCodes).values({
        id: 'act_' + crypto.randomUUID(),
        organizationId: orgId,
        codeHash: actCode.codeHash,
        codeMasked: actCode.codeMasked,
        role: 'PROFESSEUR',
        targetIdentifier: cleanMatricule,
        targetName: fullName,
        expiresAt: actCode.expiresAt,
        isRevoked: false,
        isUsed: false,
      });
    });

    await logAudit({
      organizationId: orgId,
      userId: req.user!.id,
      action: 'CREATE_TEACHER',
      entity: 'TEACHER',
      entityId: teacherId,
      details: `Enregistrement du professeur ${fullName} (${cleanMatricule})`,
    });

    res.status(201).json({
      id: teacherId,
      userId,
      fullName,
      email,
      matricule: cleanMatricule,
      activationCode: actCode.rawCode,
    });
  } catch (err: any) {
    return sendError(res, err, req, 'CREATE_TEACHER');
  }
});

// Get Students (Strict role-based isolation with robust pagination)
apiRouter.get('/students', requireAuth, requireStudentDirectoryPermission('students.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userRole = req.user!.role;
    const orgId = req.user!.organizationId;
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 50));
    const offset = (page - 1) * limit;
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const classIdFilter = typeof req.query.classId === 'string' ? req.query.classId.trim() : '';
    const genderFilter = typeof req.query.gender === 'string' ? req.query.gender.trim() : '';
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    const studentConditions = [eq(students.organizationId, orgId)];

    if (search) {
      studentConditions.push(
        sql`(lower(${students.firstName}) LIKE ${'%' + search + '%'} OR lower(${students.lastName}) LIKE ${'%' + search + '%'} OR lower(${students.matricule}) LIKE ${'%' + search + '%'})`
      );
    }
    if (classIdFilter) {
      studentConditions.push(eq(students.classId, classIdFilter));
    }
    if (genderFilter) {
      studentConditions.push(eq(students.gender, genderFilter));
    }
    if (statusFilter) {
      studentConditions.push(eq(students.status, statusFilter));
    }

    if (userRole === 'DIRECTION' || userRole === 'ADMINISTRATION') {
      // Direction sees all in tenant
    } else if (userRole === 'PROFESSEUR') {
      const assignedClassIds = await getTeacherAssignedClassIds(req.user!.id, orgId);
      if (assignedClassIds.length === 0) {
        return res.json([]);
      }
      studentConditions.push(inArray(students.classId, assignedClassIds), inArray(students.status, ['ENROLLED', 'ACTIVE']));
    } else if (userRole === 'PARENT') {
      const childrenIds = await getGuardianChildrenIds(req.user!.id, orgId);
      if (childrenIds.length === 0) {
        return res.json([]);
      }
      studentConditions.push(inArray(students.id, childrenIds), inArray(students.status, ['ENROLLED', 'ACTIVE']));
    } else if (userRole === 'ELEVE') {
      studentConditions.push(eq(students.userId, req.user!.id), inArray(students.status, ['ENROLLED', 'ACTIVE']));
    } else {
      return res.status(403).json({ error: 'Accès non autorisé.' });
    }

    const [countResult, studentList] = await Promise.all([
      db
        .select({ count: count() })
        .from(students)
        .where(and(...studentConditions)),
      db
        .select({
          id: students.id,
          organizationId: students.organizationId,
          userId: students.userId,
          matricule: students.matricule,
          firstName: students.firstName,
          lastName: students.lastName,
          gender: students.gender,
          birthDate: students.birthDate,
          classId: students.classId,
          className: classes.name,
          avatarUrl: users.avatarUrl,
          status: students.status,
          activationCode: ['DIRECTION', 'ADMINISTRATION'].includes(userRole || '') ? activationCodes.codeMasked : sql`NULL`,
        })
        .from(students)
        .leftJoin(classes, and(eq(classes.id, students.classId), eq(classes.organizationId, orgId)))
        .leftJoin(users, and(eq(users.id, students.userId), eq(users.organizationId, orgId)))
        .leftJoin(
          activationCodes,
          and(
            eq(activationCodes.organizationId, students.organizationId),
            eq(activationCodes.targetIdentifier, students.matricule),
            eq(activationCodes.isUsed, false),
            eq(activationCodes.isRevoked, false)
          )
        )
        .where(and(...studentConditions))
        .orderBy(students.lastName, students.firstName)
        .limit(limit)
        .offset(offset),
    ]);

    const total = Number(countResult[0]?.count || 0);
    const totalPages = Math.ceil(total / limit);
    const visibleStudentList = studentList.map((student: any) => ({
      ...student,
      avatarUrl: student.avatarUrl ? `/api/students/${encodeURIComponent(student.id)}/avatar` : '',
    }));

    res.setHeader('X-Total-Count', total);
    res.setHeader('X-Page', page);
    res.setHeader('X-Limit', limit);
    res.setHeader('X-Total-Pages', totalPages);

    if (req.query.paginated === 'true' || req.query.page !== undefined) {
      return res.json({
        data: visibleStudentList,
        pagination: { total, page, limit, totalPages, hasMore: page * limit < total },
      });
    }

    res.json(visibleStudentList);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_STUDENTS');
  }
});

apiRouter.get('/students/:id/avatar', requireAuth, requireStudentDirectoryPermission('students.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const [student] = await db.select({
      id: students.id, userId: students.userId, avatarUrl: users.avatarUrl,
    }).from(students)
      .leftJoin(users, and(eq(users.id, students.userId), eq(users.organizationId, orgId)))
      .where(and(eq(students.id, req.params.id), eq(students.organizationId, orgId))).limit(1);
    if (!student) return res.status(404).end();
    const hasAccess = req.user!.role === 'ADMINISTRATION' || await requireStudentAccess(req.user!, student.id);
    if (!hasAccess) return res.status(403).end();
    if (!student.avatarUrl) return res.status(404).end();
    return await sendProfileAvatar(res, student.avatarUrl, orgId);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_STUDENT_AVATAR');
  }
});

apiRouter.get('/students/:id/academic-summary', requireAuth, requireRole(['DIRECTION', 'ADMINISTRATION']), requireStudentDirectoryPermission('students.read'), requireDirectionPersonnelPermission('academic.assessments.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const studentId = req.params.id;
    const hasAccess = req.user!.role === 'ADMINISTRATION' || await requireStudentAccess(req.user!, studentId);
    if (!hasAccess) return res.status(403).json({ error: 'Accès refusé à ce dossier scolaire.' });
    const [student] = await db.select({
      id: students.id, userId: students.userId, firstName: students.firstName,
      lastName: students.lastName, matricule: students.matricule, birthDate: students.birthDate,
      classId: students.classId, className: classes.name, avatarUrl: users.avatarUrl, status: students.status,
    }).from(students)
      .leftJoin(classes, and(eq(classes.id, students.classId), eq(classes.organizationId, orgId)))
      .leftJoin(users, and(eq(users.id, students.userId), eq(users.organizationId, orgId)))
      .where(and(eq(students.id, studentId), eq(students.organizationId, orgId))).limit(1);
    if (!student) return res.status(404).json({ error: 'Élève introuvable.' });

    const evaluations = student.classId ? await db.select({
      id: assessments.id, assessmentId: assessments.id, assessmentTitle: assessments.title,
      assessmentDate: assessments.date, score: grades.score, maxScore: assessments.maxScore,
      weight: assessments.weight, subjectName: subjects.name, termName: terms.name,
      status: assessments.status,
    }).from(assessments)
      .leftJoin(grades, and(eq(grades.assessmentId, assessments.id), eq(grades.studentId, studentId)))
      .innerJoin(subjects, and(eq(subjects.id, assessments.subjectId), eq(subjects.organizationId, orgId)))
      .innerJoin(terms, eq(terms.id, assessments.termId))
      .innerJoin(academicYears, and(eq(academicYears.id, terms.academicYearId), eq(academicYears.organizationId, orgId)))
      .where(and(eq(assessments.organizationId, orgId), eq(assessments.classId, student.classId)))
      .orderBy(desc(assessments.date)) : [];
    const publishedGrades = evaluations.filter(row => ['PUBLISHED', 'LOCKED'].includes(row.status));

    const missingPublishedAssessments = publishedGrades.filter(row => row.score === null || row.score === undefined).length;
    const validGrades = publishedGrades.filter(row =>
      row.score !== null && row.score !== undefined &&
      Number.isFinite(Number(row.score)) && Number(row.maxScore) > 0 &&
      Number.isFinite(Number(row.weight)) && Number(row.weight) > 0
    );
    const totalWeight = validGrades.reduce((sum, row) => sum + Number(row.weight), 0);
    const weightedScore = validGrades.reduce((sum, row) =>
      sum + (Number(row.score) / Number(row.maxScore)) * 100 * Number(row.weight), 0);
    const average = publishedGrades.length > 0 && missingPublishedAssessments === 0 && validGrades.length === publishedGrades.length && totalWeight > 0
      ? Math.round((weightedScore / totalWeight) * 100) / 100
      : null;

    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    return res.json({
      student: {
        ...student,
        avatarUrl: student.avatarUrl ? `/api/students/${encodeURIComponent(student.id)}/avatar` : '',
      },
      average,
      averageScale: 100,
      missingPublishedAssessments,
      publishedAssessments: publishedGrades,
      evaluations,
    });
  } catch (err: any) {
    return sendError(res, err, req, 'GET_STUDENT_ACADEMIC_SUMMARY');
  }
});

// School-configured early-warning rules. No defaults are enabled or inferred.
apiRouter.get('/students/risk-rules', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('students.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    const rules = await db.select().from(studentRiskRules)
      .where(eq(studentRiskRules.organizationId, orgId))
      .orderBy(asc(studentRiskRules.indicator));
    return res.json(rules);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_STUDENT_RISK_RULES');
  }
});

apiRouter.put('/students/risk-rules/:indicator', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('students.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const indicatorSchema = z.enum(['ABSENCES', 'TARDINESS', 'GRADE_DECLINE', 'MISSED_ASSIGNMENTS']);
    const indicator = indicatorSchema.safeParse(req.params.indicator);
    if (!indicator.success) return res.status(400).json({ error: 'Indicateur de risque invalide.' });
    const bodySchema = z.object({
      threshold: z.number().finite().positive(),
      windowDays: z.number().int().min(1).max(365),
      enabled: z.boolean(),
    }).strict();
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Seuil, période et état d’activation invalides.', details: parsed.error.flatten() });

    const orgId = req.user!.organizationId;
    const now = new Date();
    const [rule] = await db.insert(studentRiskRules).values({
      id: 'risk_rule_' + crypto.randomUUID(),
      organizationId: orgId,
      indicator: indicator.data,
      threshold: parsed.data.threshold,
      windowDays: parsed.data.windowDays,
      enabled: parsed.data.enabled,
      createdByUserId: req.user!.id,
      updatedByUserId: req.user!.id,
      createdAt: now,
      updatedAt: now,
    }).onConflictDoUpdate({
      target: [studentRiskRules.organizationId, studentRiskRules.indicator],
      set: {
        threshold: parsed.data.threshold,
        windowDays: parsed.data.windowDays,
        enabled: parsed.data.enabled,
        updatedByUserId: req.user!.id,
        updatedAt: now,
      },
    }).returning();

    await logAudit({
      organizationId: orgId,
      userId: req.user!.id,
      action: 'STUDENT_RISK_RULE_UPDATED',
      entity: 'STUDENT_RISK_RULE',
      entityId: rule.id,
      details: JSON.stringify({ indicator: indicator.data, threshold: rule.threshold, windowDays: rule.windowDays, enabled: rule.enabled }),
    });
    return res.json(rule);
  } catch (err: any) {
    return sendError(res, err, req, 'UPSERT_STUDENT_RISK_RULE');
  }
});

// Explainable signals only: this endpoint never applies sanctions or changes student status.
apiRouter.get('/students/at-risk', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('students.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    const rules = await db.select().from(studentRiskRules)
      .where(and(eq(studentRiskRules.organizationId, orgId), eq(studentRiskRules.enabled, true)));
    if (!rules.length) return res.json({ configured: false, students: [], message: 'Aucune règle d’alerte n’est activée par cet établissement.' });

    const today = new Date();
    const todayIso = today.toISOString().slice(0, 10);
    const endDate = new Date(today.getTime() + 86400000).toISOString().slice(0, 10);
    const signals = new Map<string, Array<{ indicator: string; observedValue: number; threshold: number; windowDays: number; explanation: string }>>();

    const addSignal = (studentId: string, rule: typeof rules[number], observedValue: number, explanation: string) => {
      const current = signals.get(studentId) || [];
      current.push({ indicator: rule.indicator, observedValue, threshold: Number(rule.threshold), windowDays: rule.windowDays, explanation });
      signals.set(studentId, current);
    };

    for (const rule of rules) {
      const start = new Date(today.getTime() - (rule.windowDays - 1) * 86400000).toISOString().slice(0, 10);
      const missedStart = new Date(today.getTime() - rule.windowDays * 86400000).toISOString().slice(0, 10);
      if (rule.indicator === 'ABSENCES' || rule.indicator === 'TARDINESS') {
        const attendanceStatus = rule.indicator === 'ABSENCES' ? 'ABSENT' : 'RETARD';
        const rows = await db.select({ studentId: attendanceRecords.studentId, observedValue: count() })
          .from(attendanceRecords)
          .innerJoin(attendanceSessions, eq(attendanceSessions.id, attendanceRecords.sessionId))
          .innerJoin(students, and(eq(students.id, attendanceRecords.studentId), eq(students.organizationId, orgId)))
          .where(and(
            eq(attendanceSessions.organizationId, orgId),
            eq(attendanceSessions.status, 'COMPLETED'),
            eq(attendanceRecords.status, attendanceStatus),
            sql`${attendanceSessions.date} >= ${start}`,
            sql`${attendanceSessions.date} < ${endDate}`,
            inArray(students.status, ['ENROLLED', 'ACTIVE']),
          ))
          .groupBy(attendanceRecords.studentId);
        for (const row of rows) {
          const observed = Number(row.observedValue || 0);
          if (observed >= Number(rule.threshold)) addSignal(row.studentId, rule, observed,
            rule.indicator === 'ABSENCES'
              ? `${observed} absence(s) enregistrée(s) sur ${rule.windowDays} jour(s).`
              : `${observed} retard(s) enregistré(s) sur ${rule.windowDays} jour(s).`);
        }
      } else if (rule.indicator === 'MISSED_ASSIGNMENTS') {
        const rows = await db.select({ studentId: students.id, observedValue: count(assignments.id) })
          .from(students)
          .innerJoin(assignments, and(
            eq(assignments.organizationId, orgId),
            eq(assignments.classId, students.classId),
            eq(assignments.status, 'PUBLISHED'),
            sql`${assignments.dueDate} >= ${missedStart}`, 
            sql`${assignments.dueDate} < ${todayIso}`,
          ))
          .leftJoin(assignmentSubmissions, and(
            eq(assignmentSubmissions.assignmentId, assignments.id),
            eq(assignmentSubmissions.studentId, students.id),
          ))
          .where(and(eq(students.organizationId, orgId), inArray(students.status, ['ENROLLED', 'ACTIVE']), isNull(assignmentSubmissions.id)))
          .groupBy(students.id);
        for (const row of rows) {
          const observed = Number(row.observedValue || 0);
          if (observed >= Number(rule.threshold)) addSignal(row.studentId, rule, observed,
            `${observed} devoir(s) publié(s) non remis après échéance sur ${rule.windowDays} jour(s).`);
        }
      } else if (rule.indicator === 'GRADE_DECLINE') {
        const previousStart = new Date(today.getTime() - (rule.windowDays * 2 - 1) * 86400000).toISOString().slice(0, 10);
        const aggregateGrades = (periodStart: string, periodEnd: string) => db.select({
          studentId: grades.studentId,
          average: sql<number>`AVG((${grades.score} / NULLIF(${assessments.maxScore}, 0)) * 100)`,
        }).from(grades)
          .innerJoin(assessments, and(eq(assessments.id, grades.assessmentId), eq(assessments.organizationId, orgId)))
          .where(and(
            eq(assessments.organizationId, orgId),
            inArray(assessments.status, ['PUBLISHED', 'LOCKED']),
            sql`${assessments.date} >= ${periodStart}`,
            sql`${assessments.date} < ${periodEnd}`,
          ))
          .groupBy(grades.studentId);
        const [currentRows, previousRows] = await Promise.all([
          aggregateGrades(start, endDate),
          aggregateGrades(previousStart, start),
        ]);
        const previousByStudent = new Map<string, number>(previousRows.map(row => [row.studentId, Number(row.average)] as [string, number]));
        for (const row of currentRows) {
          const currentAverage = Number(row.average);
          const previousAverage = previousByStudent.get(row.studentId);
          if (Number.isFinite(currentAverage) && previousAverage !== undefined && Number.isFinite(previousAverage)) {
            const decline = previousAverage - currentAverage;
            if (decline >= Number(rule.threshold)) addSignal(row.studentId, rule, Number(decline.toFixed(2)),
              `Baisse de ${decline.toFixed(2)} point(s) entre deux périodes comparables de ${rule.windowDays} jour(s), sur les seules notes publiées.`);
          }
        }
      }
    }

    const studentIds = [...signals.keys()];
    if (!studentIds.length) return res.json({ configured: true, students: [], evaluatedRules: rules.length });
    const studentRows = await db.select({
      id: students.id, firstName: students.firstName, lastName: students.lastName,
      matricule: students.matricule, classId: students.classId, className: classes.name,
    }).from(students)
      .leftJoin(classes, and(eq(classes.id, students.classId), eq(classes.organizationId, orgId)))
      .where(and(eq(students.organizationId, orgId), inArray(students.id, studentIds)));
    const result = studentRows.map(student => ({ ...student, signals: signals.get(student.id) || [] }))
      .sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName));

    await logAudit({
      organizationId: orgId, userId: req.user!.id, action: 'STUDENT_EARLY_WARNING_VIEWED',
      entity: 'STUDENT', entityId: orgId,
      details: JSON.stringify({ studentsReturned: result.length, enabledRules: rules.length }),
    });
    return res.json({ configured: true, evaluatedRules: rules.length, students: result, generatedAt: new Date().toISOString() });
  } catch (err: any) {
    return sendError(res, err, req, 'GET_STUDENTS_AT_RISK');
  }
});


 
// N02 — individual support plans. All plan content and review notes are private to direction staff.
const supportPlanText = z.string().trim().min(1).max(3000);
const supportPlanDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional();
const supportPlanRequiredDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

apiRouter.get('/students/support-responsibles', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('student.support.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    const staff = await db.select({ id: users.id, fullName: users.fullName, role: users.role })
      .from(users).where(and(eq(users.organizationId, orgId), eq(users.isActive, true)))
      .orderBy(asc(users.fullName));
    return res.json(staff);
  } catch (err: any) { return sendError(res, err, req, 'GET_STUDENT_SUPPORT_RESPONSIBLES'); }
});

apiRouter.get('/students/:studentId/support-plans', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('student.support.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const studentId = req.params.studentId;
    const [student] = await db.select({ id: students.id }).from(students)
      .where(and(eq(students.id, studentId), eq(students.organizationId, orgId))).limit(1);
    if (!student) return res.status(404).json({ error: 'Élève introuvable.' });
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    const plans = await db.select({
      id: studentSupportPlans.id, title: studentSupportPlans.title, context: studentSupportPlans.context,
      status: studentSupportPlans.status, responsibleUserId: studentSupportPlans.responsibleUserId,
      responsibleName: users.fullName, startDate: studentSupportPlans.startDate,
      targetDate: studentSupportPlans.targetDate, closedAt: studentSupportPlans.closedAt,
      createdAt: studentSupportPlans.createdAt, updatedAt: studentSupportPlans.updatedAt,
    }).from(studentSupportPlans)
      .innerJoin(users, eq(users.id, studentSupportPlans.responsibleUserId))
      .where(and(eq(studentSupportPlans.organizationId, orgId), eq(studentSupportPlans.studentId, studentId)))
      .orderBy(desc(studentSupportPlans.createdAt));
    return res.json(plans);
  } catch (err: any) { return sendError(res, err, req, 'GET_STUDENT_SUPPORT_PLANS'); }
});

apiRouter.post('/students/:studentId/support-plans', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('student.support.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const parsed = z.object({
      title: supportPlanText,
      context: z.string().max(8000).optional().default(''),
      responsibleUserId: z.string().min(1).max(128),
      startDate: supportPlanRequiredDate,
      targetDate: supportPlanRequiredDate,
    }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Informations du plan invalides.', details: parsed.error.flatten() });
    const [student] = await db.select({ id: students.id }).from(students)
      .where(and(eq(students.id, req.params.studentId), eq(students.organizationId, orgId))).limit(1);
    if (!student) return res.status(404).json({ error: 'Élève introuvable.' });
    const [responsible] = await db.select({ id: users.id }).from(users)
      .where(and(eq(users.id, parsed.data.responsibleUserId), eq(users.organizationId, orgId), eq(users.isActive, true))).limit(1);
    if (!responsible) return res.status(400).json({ error: 'Le responsable doit être un utilisateur actif de cet établissement.' });
    if (parsed.data.startDate && parsed.data.targetDate && parsed.data.targetDate < parsed.data.startDate) {
      return res.status(400).json({ error: 'La date cible ne peut pas précéder la date de début.' });
    }
    const now = new Date();
    const [plan] = await db.insert(studentSupportPlans).values({
      id: 'support_plan_' + crypto.randomUUID(), organizationId: orgId, studentId: student.id,
      title: parsed.data.title, context: parsed.data.context, responsibleUserId: responsible.id,
      startDate: parsed.data.startDate ?? null, targetDate: parsed.data.targetDate ?? null,
      status: 'DRAFT', createdByUserId: req.user!.id, createdAt: now, updatedAt: now,
    }).returning();
    await logAudit({ organizationId: orgId, userId: req.user!.id, action: 'STUDENT_SUPPORT_PLAN_CREATED', entity: 'STUDENT_SUPPORT_PLAN', entityId: plan.id, details: JSON.stringify({ studentId: student.id, responsibleUserId: responsible.id }) });
    return res.status(201).json(plan);
  } catch (err: any) { return sendError(res, err, req, 'CREATE_STUDENT_SUPPORT_PLAN'); }
});

apiRouter.get('/students/support-plans/:planId', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('student.support.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const [plan] = await db.select({
      id: studentSupportPlans.id, studentId: studentSupportPlans.studentId, title: studentSupportPlans.title,
      context: studentSupportPlans.context, status: studentSupportPlans.status,
      responsibleUserId: studentSupportPlans.responsibleUserId, responsibleName: users.fullName,
      startDate: studentSupportPlans.startDate, targetDate: studentSupportPlans.targetDate,
      closedAt: studentSupportPlans.closedAt, closedByUserId: studentSupportPlans.closedByUserId,
      createdAt: studentSupportPlans.createdAt, updatedAt: studentSupportPlans.updatedAt,
    }).from(studentSupportPlans)
      .innerJoin(users, eq(users.id, studentSupportPlans.responsibleUserId))
      .where(and(eq(studentSupportPlans.id, req.params.planId), eq(studentSupportPlans.organizationId, orgId))).limit(1);
    if (!plan) return res.status(404).json({ error: 'Plan introuvable.' });
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    const [goals, actions, reviews] = await Promise.all([
      db.select().from(studentSupportGoals).where(and(eq(studentSupportGoals.organizationId, orgId), eq(studentSupportGoals.planId, plan.id))).orderBy(asc(studentSupportGoals.createdAt)),
      db.select({ id: studentSupportActions.id, goalId: studentSupportActions.goalId, title: studentSupportActions.title, description: studentSupportActions.description, responsibleUserId: studentSupportActions.responsibleUserId, responsibleName: users.fullName, dueDate: studentSupportActions.dueDate, status: studentSupportActions.status, completedAt: studentSupportActions.completedAt, createdAt: studentSupportActions.createdAt }).from(studentSupportActions).innerJoin(users, eq(users.id, studentSupportActions.responsibleUserId)).where(and(eq(studentSupportActions.organizationId, orgId), eq(studentSupportActions.planId, plan.id))).orderBy(asc(studentSupportActions.createdAt)),
      db.select({ id: studentSupportReviews.id, reviewedByUserId: studentSupportReviews.reviewedByUserId, reviewerName: users.fullName, progressSummary: studentSupportReviews.progressSummary, nextSteps: studentSupportReviews.nextSteps, reviewedAt: studentSupportReviews.reviewedAt }).from(studentSupportReviews).innerJoin(users, eq(users.id, studentSupportReviews.reviewedByUserId)).where(and(eq(studentSupportReviews.organizationId, orgId), eq(studentSupportReviews.planId, plan.id))).orderBy(desc(studentSupportReviews.reviewedAt)),
    ]);
    await logAudit({ organizationId: orgId, userId: req.user!.id, action: 'STUDENT_SUPPORT_PLAN_VIEWED', entity: 'STUDENT_SUPPORT_PLAN', entityId: plan.id, details: JSON.stringify({ goalCount: goals.length, actionCount: actions.length, reviewCount: reviews.length }) });
    return res.json({ ...plan, goals, actions, reviews });
  } catch (err: any) { return sendError(res, err, req, 'GET_STUDENT_SUPPORT_PLAN'); }
});

apiRouter.patch('/students/support-plans/:planId', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('student.support.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const parsed = z.object({
      title: supportPlanText.optional(),
      context: z.string().max(8000).optional(),
      responsibleUserId: z.string().min(1).max(128).optional(),
      startDate: supportPlanDate,
      targetDate: supportPlanDate,
      status: z.enum(['DRAFT', 'ACTIVE', 'CLOSED']).optional(),
    }).strict().safeParse(req.body);
    if (!parsed.success || Object.keys(req.body || {}).length === 0) return res.status(400).json({ error: 'Modification invalide.', details: parsed.success ? undefined : parsed.error.flatten() });
    const [current] = await db.select().from(studentSupportPlans).where(and(eq(studentSupportPlans.id, req.params.planId), eq(studentSupportPlans.organizationId, orgId))).limit(1);
    if (!current) return res.status(404).json({ error: 'Plan introuvable.' });
    if (current.status === 'CLOSED' && parsed.data.status !== 'CLOSED') return res.status(409).json({ error: 'Un plan clôturé ne peut pas être réactivé. Créez un nouveau plan si un nouvel accompagnement est nécessaire.' });
    if (parsed.data.responsibleUserId) {
      const [responsible] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, parsed.data.responsibleUserId), eq(users.organizationId, orgId), eq(users.isActive, true))).limit(1);
      if (!responsible) return res.status(400).json({ error: 'Le responsable doit être un utilisateur actif de cet établissement.' });
    }
    const startDate = parsed.data.startDate === undefined ? current.startDate : parsed.data.startDate;
    const targetDate = parsed.data.targetDate === undefined ? current.targetDate : parsed.data.targetDate;
    if (startDate && targetDate && targetDate < startDate) return res.status(400).json({ error: 'La date cible ne peut pas précéder la date de début.' });
    const now = new Date();
    const [updated] = await db.update(studentSupportPlans).set({
      ...parsed.data,
      closedAt: parsed.data.status === 'CLOSED' ? now : current.closedAt,
      closedByUserId: parsed.data.status === 'CLOSED' ? req.user!.id : current.closedByUserId,
      updatedAt: now,
    }).where(and(eq(studentSupportPlans.id, current.id), eq(studentSupportPlans.organizationId, orgId), eq(studentSupportPlans.status, current.status))).returning();
    if (!updated) return res.status(409).json({ error: 'Le plan a été modifié simultanément. Rechargez-le.' });
    await logAudit({ organizationId: orgId, userId: req.user!.id, action: 'STUDENT_SUPPORT_PLAN_UPDATED', entity: 'STUDENT_SUPPORT_PLAN', entityId: updated.id, details: JSON.stringify({ changedFields: Object.keys(parsed.data) }) });
    return res.json(updated);
  } catch (err: any) { return sendError(res, err, req, 'UPDATE_STUDENT_SUPPORT_PLAN'); }
});

apiRouter.post('/students/support-plans/:planId/goals', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('student.support.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const parsed = z.object({ title: supportPlanText, description: z.string().max(3000).optional().default(''), successCriteria: z.string().max(3000).optional().default(''), targetDate: supportPlanRequiredDate }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Objectif invalide.', details: parsed.error.flatten() });
    const [plan] = await db.select({ id: studentSupportPlans.id, status: studentSupportPlans.status, startDate: studentSupportPlans.startDate, targetDate: studentSupportPlans.targetDate }).from(studentSupportPlans).where(and(eq(studentSupportPlans.id, req.params.planId), eq(studentSupportPlans.organizationId, orgId))).limit(1);
    if (!plan) return res.status(404).json({ error: 'Plan introuvable.' });
    if (plan.status === 'CLOSED') return res.status(409).json({ error: 'Impossible de modifier un plan clôturé.' });
    if (parsed.data.targetDate && ((plan.startDate && parsed.data.targetDate < plan.startDate) || (plan.targetDate && parsed.data.targetDate > plan.targetDate))) {
      return res.status(400).json({ error: 'La date cible de l’objectif doit rester dans la période du plan.' });
    }
    const [goal] = await db.insert(studentSupportGoals).values({ id: 'support_goal_' + crypto.randomUUID(), organizationId: orgId, planId: plan.id, ...parsed.data, status: 'OPEN', createdByUserId: req.user!.id }).returning();
    await logAudit({ organizationId: orgId, userId: req.user!.id, action: 'STUDENT_SUPPORT_GOAL_CREATED', entity: 'STUDENT_SUPPORT_GOAL', entityId: goal.id, details: JSON.stringify({ planId: plan.id }) });
    return res.status(201).json(goal);
  } catch (err: any) { return sendError(res, err, req, 'CREATE_STUDENT_SUPPORT_GOAL'); }
});

apiRouter.post('/students/support-plans/:planId/actions', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('student.support.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const parsed = z.object({ title: supportPlanText, description: z.string().max(3000).optional().default(''), goalId: z.string().min(1).max(128).nullable().optional(), responsibleUserId: z.string().min(1).max(128), dueDate: supportPlanRequiredDate }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Action invalide.', details: parsed.error.flatten() });
    const [plan] = await db.select({ id: studentSupportPlans.id, status: studentSupportPlans.status, startDate: studentSupportPlans.startDate, targetDate: studentSupportPlans.targetDate }).from(studentSupportPlans).where(and(eq(studentSupportPlans.id, req.params.planId), eq(studentSupportPlans.organizationId, orgId))).limit(1);
    if (!plan) return res.status(404).json({ error: 'Plan introuvable.' });
    if (plan.status === 'CLOSED') return res.status(409).json({ error: 'Impossible de modifier un plan clôturé.' });
    if (parsed.data.dueDate && ((plan.startDate && parsed.data.dueDate < plan.startDate) || (plan.targetDate && parsed.data.dueDate > plan.targetDate))) {
      return res.status(400).json({ error: 'L’échéance de l’action doit rester dans la période du plan.' });
    }
    const [responsible] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, parsed.data.responsibleUserId), eq(users.organizationId, orgId), eq(users.isActive, true))).limit(1);
    if (!responsible) return res.status(400).json({ error: 'Le responsable doit être un utilisateur actif de cet établissement.' });
    if (parsed.data.goalId) {
      const [goal] = await db.select({ id: studentSupportGoals.id }).from(studentSupportGoals).where(and(eq(studentSupportGoals.id, parsed.data.goalId), eq(studentSupportGoals.planId, plan.id), eq(studentSupportGoals.organizationId, orgId))).limit(1);
      if (!goal) return res.status(400).json({ error: 'L’objectif sélectionné ne correspond pas à ce plan.' });
    }
    const [action] = await db.insert(studentSupportActions).values({ id: 'support_action_' + crypto.randomUUID(), organizationId: orgId, planId: plan.id, ...parsed.data, goalId: parsed.data.goalId ?? null, dueDate: parsed.data.dueDate ?? null, status: 'TODO', createdByUserId: req.user!.id }).returning();
    await logAudit({ organizationId: orgId, userId: req.user!.id, action: 'STUDENT_SUPPORT_ACTION_CREATED', entity: 'STUDENT_SUPPORT_ACTION', entityId: action.id, details: JSON.stringify({ planId: plan.id, responsibleUserId: responsible.id }) });
    return res.status(201).json(action);
  } catch (err: any) { return sendError(res, err, req, 'CREATE_STUDENT_SUPPORT_ACTION'); }
});

apiRouter.patch('/students/support-plans/:planId/goals/:goalId', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('student.support.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const parsed = z.object({ title: supportPlanText.optional(), description: z.string().max(3000).optional(), successCriteria: z.string().max(3000).optional(), targetDate: supportPlanDate, status: z.enum(['OPEN', 'IN_PROGRESS', 'ACHIEVED', 'CANCELLED']).optional() }).strict().safeParse(req.body);
    if (!parsed.success || Object.keys(req.body || {}).length === 0) return res.status(400).json({ error: 'Modification d’objectif invalide.' });
    const [goal] = await db.update(studentSupportGoals).set({ ...parsed.data, updatedAt: new Date() }).where(and(eq(studentSupportGoals.id, req.params.goalId), eq(studentSupportGoals.planId, req.params.planId), eq(studentSupportGoals.organizationId, orgId), sql`${studentSupportGoals.planId} IN (SELECT id FROM student_support_plans WHERE organization_id = ${orgId} AND status <> 'CLOSED')`)).returning();
    if (!goal) return res.status(404).json({ error: 'Objectif introuvable ou plan clôturé.' });
    await logAudit({ organizationId: orgId, userId: req.user!.id, action: 'STUDENT_SUPPORT_GOAL_UPDATED', entity: 'STUDENT_SUPPORT_GOAL', entityId: goal.id, details: JSON.stringify({ changedFields: Object.keys(parsed.data) }) });
    return res.json(goal);
  } catch (err: any) { return sendError(res, err, req, 'UPDATE_STUDENT_SUPPORT_GOAL'); }
});

apiRouter.patch('/students/support-plans/:planId/actions/:actionId', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('student.support.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const parsed = z.object({ title: supportPlanText.optional(), description: z.string().max(3000).optional(), responsibleUserId: z.string().min(1).max(128).optional(), dueDate: supportPlanDate, status: z.enum(['TODO', 'IN_PROGRESS', 'DONE', 'CANCELLED']).optional() }).strict().safeParse(req.body);
    if (!parsed.success || Object.keys(req.body || {}).length === 0) return res.status(400).json({ error: 'Modification d’action invalide.' });
    if (parsed.data.responsibleUserId) {
      const [responsible] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, parsed.data.responsibleUserId), eq(users.organizationId, orgId), eq(users.isActive, true))).limit(1);
      if (!responsible) return res.status(400).json({ error: 'Le responsable doit être un utilisateur actif de cet établissement.' });
    }
    const [action] = await db.update(studentSupportActions).set({ ...parsed.data, completedAt: parsed.data.status === 'DONE' ? new Date() : undefined, updatedAt: new Date() }).where(and(eq(studentSupportActions.id, req.params.actionId), eq(studentSupportActions.planId, req.params.planId), eq(studentSupportActions.organizationId, orgId), sql`${studentSupportActions.planId} IN (SELECT id FROM student_support_plans WHERE organization_id = ${orgId} AND status <> 'CLOSED')`)).returning();
    if (!action) return res.status(404).json({ error: 'Action introuvable ou plan clôturé.' });
    await logAudit({ organizationId: orgId, userId: req.user!.id, action: 'STUDENT_SUPPORT_ACTION_UPDATED', entity: 'STUDENT_SUPPORT_ACTION', entityId: action.id, details: JSON.stringify({ changedFields: Object.keys(parsed.data) }) });
    return res.json(action);
  } catch (err: any) { return sendError(res, err, req, 'UPDATE_STUDENT_SUPPORT_ACTION'); }
});

apiRouter.post('/students/support-plans/:planId/reviews', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('student.support.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const parsed = z.object({ progressSummary: supportPlanText, nextSteps: z.string().max(5000).optional().default('') }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Compte-rendu invalide.', details: parsed.error.flatten() });
    const [plan] = await db.select({ id: studentSupportPlans.id, status: studentSupportPlans.status }).from(studentSupportPlans).where(and(eq(studentSupportPlans.id, req.params.planId), eq(studentSupportPlans.organizationId, orgId))).limit(1);
    if (!plan) return res.status(404).json({ error: 'Plan introuvable.' });
    if (plan.status === 'CLOSED') return res.status(409).json({ error: 'Impossible d’ajouter un suivi à un plan clôturé.' });
    const [review] = await db.insert(studentSupportReviews).values({ id: 'support_review_' + crypto.randomUUID(), organizationId: orgId, planId: plan.id, reviewedByUserId: req.user!.id, ...parsed.data }).returning();
    await logAudit({ organizationId: orgId, userId: req.user!.id, action: 'STUDENT_SUPPORT_REVIEW_CREATED', entity: 'STUDENT_SUPPORT_REVIEW', entityId: review.id, details: JSON.stringify({ planId: plan.id }) });
    return res.status(201).json(review);
  } catch (err: any) { return sendError(res, err, req, 'CREATE_STUDENT_SUPPORT_REVIEW'); }
});

// Get Student by ID (Strict Object-Level Authorization)
apiRouter.get('/students/:id', requireAuth, requireStudentDirectoryPermission('students.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.params.id;
    const orgId = req.user!.organizationId;
    const userRole = req.user!.role;

    const hasAccess = req.user!.role === 'ADMINISTRATION' ? true : await requireStudentAccess(req.user!, studentId);
    if (!hasAccess) {
      const existsElsewhere = await db.select({ id: students.id }).from(students).where(eq(students.id, studentId)).limit(1);
      if (existsElsewhere.length > 0) {
        return res.status(403).json({ error: 'Accès interdit aux élèves d’un autre établissement.' });
      }
      return res.status(404).json({ error: 'Élève introuvable.' });
    }

    const studentList = await db
      .select({
        id: students.id,
        organizationId: students.organizationId,
        userId: students.userId,
        matricule: students.matricule,
        firstName: students.firstName,
        lastName: students.lastName,
        gender: students.gender,
        birthDate: students.birthDate,
        classId: students.classId,
        className: classes.name,
        status: students.status,
        activationCode: ['DIRECTION', 'ADMINISTRATION'].includes(userRole || '') ? activationCodes.codeMasked : sql`NULL`,
      })
      .from(students)
      .leftJoin(classes, and(eq(classes.id, students.classId), eq(classes.organizationId, orgId)))
      .leftJoin(
        activationCodes,
        and(
          eq(activationCodes.organizationId, students.organizationId),
          eq(activationCodes.targetIdentifier, students.matricule),
          eq(activationCodes.isUsed, false),
          eq(activationCodes.isRevoked, false)
        )
      )
      .where(and(eq(students.id, studentId), eq(students.organizationId, orgId)))
      .limit(1);

    if (studentList.length === 0) {
      return res.status(404).json({ error: 'Élève introuvable.' });
    }

    res.json(studentList[0]);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_STUDENT_BY_ID');
  }
});

// Administrative dossier: restricted to staff authorized to manage student records.
apiRouter.get('/students/:id/dossier', requireAuth, requireRole(['DIRECTION', 'ADMINISTRATION']), requireOperationalPermission('students.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const studentId = req.params.id;
    const [student] = await db.select({
      id: students.id, matricule: students.matricule, firstName: students.firstName,
      lastName: students.lastName, gender: students.gender, birthDate: students.birthDate,
      classId: students.classId, className: classes.name, status: students.status,
      createdAt: students.createdAt,
    }).from(students)
      .leftJoin(classes, and(eq(classes.id, students.classId), eq(classes.organizationId, orgId)))
      .where(and(eq(students.id, studentId), eq(students.organizationId, orgId))).limit(1);
    if (!student) return res.status(404).json({ error: 'Élève introuvable.' });

    const [family, enrollments, classHistory, schoolDocuments] = await Promise.all([
      db.select({
        guardianId: studentGuardians.guardianId,
        relationship: studentGuardians.relationship,
        isPrimary: studentGuardians.isPrimary,
        isFinancial: studentGuardians.isFinancial,
        emergencyContact: studentGuardians.emergencyContact,
        fullName: users.fullName, email: users.email, phone: users.phone,
      }).from(studentGuardians)
        .innerJoin(guardians, and(eq(guardians.id, studentGuardians.guardianId), eq(guardians.organizationId, orgId)))
        .innerJoin(users, and(eq(users.id, guardians.userId), eq(users.organizationId, orgId)))
        .where(and(eq(studentGuardians.studentId, studentId), eq(studentGuardians.organizationId, orgId))),
      db.select({
        id: studentEnrollments.id, academicYearId: studentEnrollments.academicYearId,
        academicYearName: academicYears.name, classId: studentEnrollments.classId,
        className: classes.name, status: studentEnrollments.status,
        startDate: studentEnrollments.startDate, endDate: studentEnrollments.endDate,
      }).from(studentEnrollments)
        .innerJoin(academicYears, and(eq(academicYears.id, studentEnrollments.academicYearId), eq(academicYears.organizationId, orgId)))
        .leftJoin(classes, and(eq(classes.id, studentEnrollments.classId), eq(classes.organizationId, orgId)))
        .where(and(eq(studentEnrollments.studentId, studentId), eq(studentEnrollments.organizationId, orgId)))
        .orderBy(desc(studentEnrollments.startDate)),
      db.select({
        id: studentClassHistory.id, academicYearId: studentClassHistory.academicYearId,
        academicYearName: academicYears.name, fromClassId: studentClassHistory.fromClassId,
        toClassId: studentClassHistory.toClassId, effectiveDate: studentClassHistory.effectiveDate,
        reason: studentClassHistory.reason, changedByUserId: studentClassHistory.changedByUserId,
        recordedAt: studentClassHistory.recordedAt,
      }).from(studentClassHistory)
        .innerJoin(academicYears, and(eq(academicYears.id, studentClassHistory.academicYearId), eq(academicYears.organizationId, orgId)))
        .where(and(eq(studentClassHistory.studentId, studentId), eq(studentClassHistory.organizationId, orgId)))
        .orderBy(desc(studentClassHistory.effectiveDate), desc(studentClassHistory.recordedAt)),
      db.select({
        id: documents.id, title: documents.title, category: documents.category,
        uploadedByUserId: documents.uploadedByUserId, createdAt: documents.createdAt,
      }).from(documents).where(and(
        eq(documents.studentId, studentId), eq(documents.organizationId, orgId),
      )).orderBy(desc(documents.createdAt)),
    ]);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.json({ student, family, enrollments, classHistory, documents: schoolDocuments });
  } catch (err: any) {
    return sendError(res, err, req, 'GET_STUDENT_DOSSIER');
  }
});

// Manage one student-specific guardian relationship. The relationship belongs to the link, not the guardian globally.
apiRouter.put('/students/:id/guardians/:guardianId', requireAuth, requireRole(['DIRECTION', 'ADMINISTRATION']), requireOperationalPermission('guardians.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const parsed = z.object({
      relationship: z.string().trim().min(2).max(40),
      isPrimary: z.boolean().optional(),
      isFinancial: z.boolean().optional(),
      emergencyContact: z.boolean().optional(),
    }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Lien familial invalide.', details: parsed.error.flatten() });
    const [student] = await db.select({ id: students.id }).from(students)
      .where(and(eq(students.id, req.params.id), eq(students.organizationId, orgId))).limit(1);
    if (!student) return res.status(404).json({ error: 'Élève introuvable.' });
    const [guardian] = await db.select({ id: guardians.id }).from(guardians)
      .where(and(eq(guardians.id, req.params.guardianId), eq(guardians.organizationId, orgId))).limit(1);
    if (!guardian) return res.status(404).json({ error: 'Responsable introuvable dans cet établissement.' });

    const result = await db.transaction(async (tx: any) => {
      if (parsed.data.isPrimary) {
        await tx.update(studentGuardians).set({ isPrimary: false }).where(and(
          eq(studentGuardians.organizationId, orgId), eq(studentGuardians.studentId, student.id),
        ));
      }
      const [existingLink] = await tx.select({ id: studentGuardians.id }).from(studentGuardians)
        .where(and(
          eq(studentGuardians.organizationId, orgId),
          eq(studentGuardians.studentId, student.id),
          eq(studentGuardians.guardianId, guardian.id),
        )).for('update').limit(1);
      if (existingLink) {
        const [updated] = await tx.update(studentGuardians).set(parsed.data)
          .where(and(eq(studentGuardians.id, existingLink.id), eq(studentGuardians.organizationId, orgId))).returning();
        return updated;
      }
      const [created] = await tx.insert(studentGuardians).values({
        id: 'sg_' + crypto.randomUUID(), organizationId: orgId,
        studentId: student.id, guardianId: guardian.id, ...parsed.data,
      }).returning();
      return created;
    });
    await logAudit({
      organizationId: orgId, userId: req.user!.id, action: 'STUDENT_GUARDIAN_LINK_UPDATED',
      entity: 'STUDENT', entityId: student.id,
      details: JSON.stringify({ guardianId: guardian.id, relationship: parsed.data.relationship }),
    });
    return res.json(result);
  } catch (err: any) {
    return sendError(res, err, req, 'UPDATE_STUDENT_GUARDIAN_LINK');
  }
});

// Update Student (Direction only)
apiRouter.put('/students/:id', requireAuth, requireRole(['DIRECTION', 'ADMINISTRATION']), requireOperationalPermission('students.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const studentId = req.params.id;
    const orgId = req.user!.organizationId;

    const existing = await db
      .select()
      .from(students)
      .where(and(eq(students.id, studentId), eq(students.organizationId, orgId)))
      .limit(1);

    if (existing.length === 0) {
      return res.status(404).json({ error: 'Élève introuvable dans votre établissement.' });
    }

    const { firstName, lastName, gender, classId, status, birthDate } = req.body;
    if (status !== undefined) {
      return res.status(400).json({ error: 'Le statut administratif doit être modifié via le parcours de cycle de vie dédié.' });
    }

    if (classId) {
      const cls = await db.select().from(classes).where(and(eq(classes.id, classId), eq(classes.organizationId, orgId))).limit(1);
      if (cls.length === 0) {
        return res.status(400).json({ error: 'Classe introuvable ou non autorisée dans cet établissement.' });
      }
    }

    const classChanged = classId !== undefined && (classId || null) !== existing[0].classId;
    let currentAcademicYear: { id: string } | undefined;
    let classChangeReason = '';
    if (classChanged) {
      if (!['ENROLLED', 'ACTIVE'].includes(existing[0].status)) {
        return res.status(409).json({ error: 'Seuls les élèves actuellement inscrits peuvent être réaffectés à une classe.' });
      }
      classChangeReason = typeof req.body.classChangeReason === 'string' ? req.body.classChangeReason.trim() : '';
      if (classChangeReason.length < 3 || classChangeReason.length > 500) {
        return res.status(400).json({ error: 'Un motif de 3 à 500 caractères est obligatoire pour tout changement de classe.' });
      }
      [currentAcademicYear] = await db.select({ id: academicYears.id }).from(academicYears)
        .where(and(eq(academicYears.organizationId, orgId), eq(academicYears.isCurrent, true))).limit(1);
      if (!currentAcademicYear) {
        return res.status(409).json({ error: 'Aucune année scolaire courante n’est configurée. Le changement de classe est refusé.' });
      }
    }

    const updateData: any = {};
    if (firstName) updateData.firstName = firstName;
    if (lastName) updateData.lastName = lastName;
    if (gender) updateData.gender = gender;
    if (classId !== undefined) updateData.classId = classId || null;
    if (status) updateData.status = status;
    if (birthDate) updateData.birthDate = birthDate;

    await db.transaction(async (tx: any) => {
      if (classChanged && currentAcademicYear) {
        const effectiveDate = new Date().toISOString().slice(0, 10);
        await tx.insert(studentClassHistory).values({
          id: 'student_class_' + crypto.randomUUID(),
          organizationId: orgId,
          studentId,
          academicYearId: currentAcademicYear.id,
          fromClassId: existing[0].classId,
          toClassId: classId || null,
          effectiveDate,
          reason: classChangeReason,
          changedByUserId: req.user!.id,
        });

        const [annualEnrollment] = await tx.select({ id: studentEnrollments.id }).from(studentEnrollments)
          .where(and(
            eq(studentEnrollments.organizationId, orgId),
            eq(studentEnrollments.studentId, studentId),
            eq(studentEnrollments.academicYearId, currentAcademicYear.id),
          )).for('update').limit(1);
        if (annualEnrollment) {
          await tx.update(studentEnrollments).set({ classId: classId || null, status: 'ACTIVE' })
            .where(and(eq(studentEnrollments.id, annualEnrollment.id), eq(studentEnrollments.organizationId, orgId)));
        } else {
          await tx.insert(studentEnrollments).values({
            id: 'student_enrollment_' + crypto.randomUUID(),
            organizationId: orgId,
            studentId,
            academicYearId: currentAcademicYear.id,
            classId: classId || null,
            status: 'ACTIVE',
            startDate: effectiveDate,
            endDate: '',
            createdByUserId: req.user!.id,
          });
        }
      }

      await tx.update(students).set(updateData).where(and(eq(students.id, studentId), eq(students.organizationId, orgId)));
      const targetClassId = classId !== undefined ? (classId || null) : existing[0].classId;
      const targetStatus = status || existing[0].status;
      const becameEnrolled = targetStatus === 'ENROLLED' && !['ENROLLED', 'ACTIVE'].includes(existing[0].status);
      if (targetClassId && targetStatus === 'ENROLLED' && becameEnrolled) {
        const plansResult: any = await tx.execute(sql`
          SELECT fi.id, fi.name, fi.amount, fi.currency, fi.due_date
          FROM fee_installments fi
          INNER JOIN academic_years ay ON ay.id = fi.academic_year_id
          WHERE fi.organization_id = ${orgId} AND fi.class_id = ${targetClassId}
            AND fi.is_active = TRUE AND ay.is_current = TRUE
        `);
        for (const plan of (plansResult.rows || plansResult)) {
          const alreadyAssigned: any = await tx.execute(sql`
            SELECT id FROM student_fee_installments
            WHERE organization_id = ${orgId} AND student_id = ${studentId} AND fee_installment_id = ${plan.id} LIMIT 1
          `);
          if ((alreadyAssigned.rows || alreadyAssigned).length) continue;
          const invoiceId = 'inv_' + crypto.randomUUID();
          await tx.execute(sql`
            INSERT INTO invoices (id, organization_id, student_id, title, amount, balance, due_date, status, currency)
            VALUES (${invoiceId}, ${orgId}, ${studentId}, ${plan.name}, ${plan.amount}, ${plan.amount}, ${plan.due_date}, 'PENDING', ${plan.currency})
          `);
          await tx.execute(sql`
            INSERT INTO student_fee_installments (id, organization_id, student_id, fee_installment_id, invoice_id)
            VALUES (${'sfi_' + crypto.randomUUID()}, ${orgId}, ${studentId}, ${plan.id}, ${invoiceId})
          `);
        }
      }
    });

    await logAudit({
      organizationId: orgId,
      userId: req.user!.id,
      action: 'UPDATE_STUDENT',
      entity: 'STUDENT',
      entityId: studentId,
      details: `Mise à jour élève ${studentId}`,
    });

    res.json({ success: true, message: 'Élève mis à jour avec succès.' });
  } catch (err: any) {
    return sendError(res, err, req, 'UPDATE_STUDENT');
  }
});

// Create Student (Direction only)
apiRouter.post('/students', requireAuth, requireRole(['DIRECTION', 'ADMINISTRATION']), requireOperationalPermission('students.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { firstName, lastName, gender, classId } = studentCreateSchema.parse(req.body);
    let { matricule, birthDate, dateOfBirth } = req.body;
    const suppliedBirthDate = typeof birthDate === 'string' && birthDate.trim()
      ? birthDate.trim()
      : typeof dateOfBirth === 'string' && dateOfBirth.trim()
        ? dateOfBirth.trim()
        : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(suppliedBirthDate)) {
      return res.status(400).json({ error: 'La date de naissance réelle de l’élève est obligatoire au format AAAA-MM-JJ.' });
    }
    const parsedBirthDate = new Date(`${suppliedBirthDate}T00:00:00.000Z`);
    if (Number.isNaN(parsedBirthDate.getTime()) || parsedBirthDate.toISOString().slice(0, 10) !== suppliedBirthDate) {
      return res.status(400).json({ error: 'La date de naissance indiquée est invalide.' });
    }
    const finalBirthDate = suppliedBirthDate;

    const orgId = req.user!.organizationId;
    if (!matricule || !matricule.trim()) {
      matricule = 'ELV-' + new Date().getFullYear() + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();
    }
    const cleanMatricule = matricule.trim().toUpperCase();

    // Verify class belongs to organization if provided
    if (classId) {
      const cls = await db.select().from(classes).where(and(eq(classes.id, classId), eq(classes.organizationId, orgId))).limit(1);
      if (cls.length === 0) {
        return res.status(400).json({ error: 'Classe introuvable ou non autorisée dans cet établissement.' });
      }
    }

    const existing = await db
      .select()
      .from(students)
      .where(and(eq(students.organizationId, orgId), eq(students.matricule, cleanMatricule)))
      .limit(1);

    if (existing.length > 0) {
      return res.status(400).json({ error: 'Un élève avec ce matricule existe déjà.' });
    }

    const studentId = 'std_' + crypto.randomUUID();
    const actCode = generateActivationCode('ACT-ELV');

    await db.transaction(async (tx: any) => {
      // 1. Create Student
      await tx.insert(students).values({
        id: studentId,
        organizationId: orgId,
        matricule: cleanMatricule,
        firstName,
        lastName,
        gender: gender || 'M',
        birthDate: finalBirthDate,
        classId: classId || null,
        status: 'ENROLLED',
      });

      // Capture the first annual enrollment when the establishment has a configured current year.
      const [currentYear] = await tx.select({ id: academicYears.id }).from(academicYears)
        .where(and(eq(academicYears.organizationId, orgId), eq(academicYears.isCurrent, true))).limit(1);
      if (currentYear) {
        const effectiveDate = new Date().toISOString().slice(0, 10);
        await tx.insert(studentEnrollments).values({
          id: 'student_enrollment_' + crypto.randomUUID(),
          organizationId: orgId,
          studentId,
          academicYearId: currentYear.id,
          classId: classId || null,
          status: 'ACTIVE',
          startDate: effectiveDate,
          endDate: '',
          createdByUserId: req.user!.id,
        });
        if (classId) {
          await tx.insert(studentClassHistory).values({
            id: 'student_class_' + crypto.randomUUID(),
            organizationId: orgId,
            studentId,
            academicYearId: currentYear.id,
            fromClassId: null,
            toClassId: classId,
            effectiveDate,
            reason: 'Affectation initiale lors de la création du dossier élève.',
            changedByUserId: req.user!.id,
          });
        }
      }

      // 2. Store Activation Code (hash-only)
      await tx.insert(activationCodes).values({
        id: 'act_' + crypto.randomUUID(),
        organizationId: orgId,
        codeHash: actCode.codeHash,
        codeMasked: actCode.codeMasked,
        role: 'ELEVE',
        targetIdentifier: cleanMatricule,
        targetName: `${firstName} ${lastName}`,
        expiresAt: actCode.expiresAt,
        isRevoked: false,
        isUsed: false,
      });
      const activePlansResult: any = await tx.execute(sql`
        SELECT fi.id, fi.name, fi.amount, fi.currency, fi.due_date
        FROM fee_installments fi
        INNER JOIN academic_years ay ON ay.id = fi.academic_year_id
        WHERE fi.organization_id = ${orgId} AND fi.class_id = ${classId || null} AND fi.is_active = TRUE AND ay.is_current = TRUE
      `);
      const activePlans = activePlansResult.rows || activePlansResult;
      for (const plan of activePlans) {
        const invoiceId = 'inv_' + crypto.randomUUID();
        await tx.execute(sql`
          INSERT INTO invoices (id, organization_id, student_id, title, amount, balance, due_date, status, currency)
          VALUES (${invoiceId}, ${orgId}, ${studentId}, ${plan.name}, ${plan.amount}, ${plan.amount}, ${plan.due_date}, 'PENDING', ${plan.currency})
        `);
        await tx.execute(sql`
          INSERT INTO student_fee_installments (id, organization_id, student_id, fee_installment_id, invoice_id)
          VALUES (${'sfi_' + crypto.randomUUID()}, ${orgId}, ${studentId}, ${plan.id}, ${invoiceId})
        `);
      }
    });

    await logAudit({
      organizationId: orgId,
      userId: req.user!.id,
      action: 'CREATE_STUDENT',
      entity: 'STUDENT',
      entityId: studentId,
      details: `Inscription élève ${firstName} ${lastName} (${cleanMatricule})`,
    });

    res.status(201).json({
      id: studentId,
      firstName,
      lastName,
      matricule: cleanMatricule,
      activationCode: actCode.rawCode,
    });
  } catch (err: any) {
    return sendError(res, err, req, 'CREATE_STUDENT');
  }

});

// Bulk student enrollment: validates the full batch, then creates student records and one-time activation codes.
apiRouter.post('/students/bulk-import', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('students.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rowSchema = z.object({
      firstName: z.string().trim().min(1).max(100),
      lastName: z.string().trim().min(1).max(100),
      gender: z.enum(['M', 'F']),
      birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      classId: z.string().trim().min(1),
      matricule: z.string().trim().max(80).optional(),
    });
    const input = z.object({ rows: z.array(rowSchema).min(1).max(500) }).parse(req.body);
    const orgId = req.user!.organizationId;
    if (!orgId) return res.status(403).json({ error: 'Établissement requis.' });

    const classesInOrg = await db.select({ id: classes.id }).from(classes).where(eq(classes.organizationId, orgId));
    const allowedClasses = new Set(classesInOrg.map((item) => item.id));
    const seen = new Set<string>();
    const prepared = input.rows.map((row, index) => {
      const birth = new Date(row.birthDate + 'T00:00:00.000Z');
      if (Number.isNaN(birth.getTime()) || birth.toISOString().slice(0, 10) !== row.birthDate) {
        throw Object.assign(new Error('Date de naissance invalide à la ligne ' + (index + 2) + '.'), { status: 400 });
      }
      if (!allowedClasses.has(row.classId)) {
        throw Object.assign(new Error('Classe inconnue ou hors établissement à la ligne ' + (index + 2) + '.'), { status: 400 });
      }
      const matricule = (row.matricule || ('ELV-' + new Date().getFullYear() + '-' + crypto.randomBytes(4).toString('hex'))).trim().toUpperCase();
      if (seen.has(matricule)) throw Object.assign(new Error('Matricule en double dans le fichier : ' + matricule), { status: 400 });
      seen.add(matricule);
      return { ...row, matricule };
    });

    const existing = await db.select({ matricule: students.matricule }).from(students)
      .where(and(eq(students.organizationId, orgId), inArray(students.matricule, prepared.map((row) => row.matricule))));
    const existingSet = new Set(existing.map((item) => item.matricule));
    if (existingSet.size) return res.status(409).json({ error: 'Matricules déjà utilisés : ' + [...existingSet].join(', ') });

    const created: Array<{ id: string; matricule: string; activationCode: string; studentName: string }> = [];
    await db.transaction(async (tx: any) => {
      const [currentYear] = await tx.select({ id: academicYears.id }).from(academicYears)
        .where(and(eq(academicYears.organizationId, orgId), eq(academicYears.isCurrent, true))).limit(1);
      for (const row of prepared) {
        const id = 'std_' + crypto.randomUUID();
        const activation = generateActivationCode('ACT-ELV');
        await tx.insert(students).values({
          id, organizationId: orgId, matricule: row.matricule,
          firstName: row.firstName, lastName: row.lastName, gender: row.gender,
          birthDate: row.birthDate, classId: row.classId, status: 'ENROLLED',
        });
        if (currentYear) {
          const effectiveDate = new Date().toISOString().slice(0, 10);
          await tx.insert(studentEnrollments).values({
            id: 'student_enrollment_' + crypto.randomUUID(),
            organizationId: orgId, studentId: id, academicYearId: currentYear.id,
            classId: row.classId, status: 'ACTIVE', startDate: effectiveDate, endDate: '',
            createdByUserId: req.user!.id,
          });
          await tx.insert(studentClassHistory).values({
            id: 'student_class_' + crypto.randomUUID(),
            organizationId: orgId, studentId: id, academicYearId: currentYear.id,
            fromClassId: null, toClassId: row.classId, effectiveDate,
            reason: 'Affectation initiale lors de l’importation du dossier élève.',
            changedByUserId: req.user!.id,
          });
        }
        await tx.insert(activationCodes).values({
          id: 'act_' + crypto.randomUUID(), organizationId: orgId,
          codeHash: activation.codeHash, codeMasked: activation.codeMasked,
          role: 'ELEVE', targetIdentifier: row.matricule,
          targetName: row.firstName + ' ' + row.lastName,
          expiresAt: activation.expiresAt, isRevoked: false, isUsed: false,
        });
        const activePlansResult: any = await tx.execute(sql`
          SELECT fi.id, fi.name, fi.amount, fi.currency, fi.due_date
          FROM fee_installments fi
          INNER JOIN academic_years ay ON ay.id = fi.academic_year_id
          WHERE fi.organization_id = ${orgId} AND fi.class_id = ${row.classId} AND fi.is_active = TRUE AND ay.is_current = TRUE
        `);
        const activePlans = activePlansResult.rows || activePlansResult;
        for (const plan of activePlans) {
          const invoiceId = 'inv_' + crypto.randomUUID();
          await tx.execute(sql`
            INSERT INTO invoices (id, organization_id, student_id, title, amount, balance, due_date, status, currency)
            VALUES (${invoiceId}, ${orgId}, ${id}, ${plan.name}, ${plan.amount}, ${plan.amount}, ${plan.due_date}, 'PENDING', ${plan.currency})
          `);
          await tx.execute(sql`
            INSERT INTO student_fee_installments (id, organization_id, student_id, fee_installment_id, invoice_id)
            VALUES (${'sfi_' + crypto.randomUUID()}, ${orgId}, ${id}, ${plan.id}, ${invoiceId})
          `);
        }
        created.push({ id, matricule: row.matricule, activationCode: activation.rawCode, studentName: row.firstName + ' ' + row.lastName });
      }
    });
    await logAudit({
      organizationId: orgId, userId: req.user!.id, action: 'BULK_IMPORT_STUDENTS',
      entity: 'STUDENT', entityId: orgId,
      details: 'Importation en masse : ' + created.length + ' dossiers élèves créés.',
    });
    return res.status(201).json({
      success: true, imported: created.length,
      note: 'Codes d’activation affichés une seule fois. Remettez-les individuellement aux familles par un canal sécurisé.',
      students: created,
    });
  } catch (err: any) {
    return sendError(res, err, req, 'BULK_IMPORT_STUDENTS');
  }
});

// Reissue an activation code only while the student's account has never been activated.
apiRouter.post('/students/:id/activation-code', requireAuth, requireRole(['DIRECTION', 'ADMINISTRATION']), requireOperationalPermission('students.manage'), async (req: AuthenticatedRequest, res: Response) => {
  const orgId = req.user!.organizationId;
  try {
    const [student] = await db.select().from(students).where(and(eq(students.id, req.params.id), eq(students.organizationId, orgId))).limit(1);
    if (!student) return res.status(404).json({ error: 'Élève introuvable dans cet établissement.' });
    if (!['ENROLLED', 'ACTIVE'].includes(student.status)) return res.status(409).json({ error: 'Seuls les dossiers élèves inscrits peuvent recevoir un code d’activation.' });
    if (student.userId) return res.status(409).json({ error: 'Ce compte élève est déjà activé. Utilisez la procédure de récupération de mot de passe.' });
    const [usedCode] = await db.select({ id: activationCodes.id }).from(activationCodes).where(and(
      eq(activationCodes.organizationId, orgId), eq(activationCodes.targetIdentifier, student.matricule), eq(activationCodes.isUsed, true),
    )).limit(1);
    if (usedCode) return res.status(409).json({ error: 'Ce code a déjà été utilisé. Le compte ne peut pas recevoir un nouveau code d’activation.' });
    const code = generateActivationCode('ACT-ELV');
    await db.transaction(async (tx: any) => {
      await tx.update(activationCodes).set({ isRevoked: true }).where(and(
        eq(activationCodes.organizationId, orgId), eq(activationCodes.targetIdentifier, student.matricule), eq(activationCodes.isUsed, false), eq(activationCodes.isRevoked, false),
      ));
      await tx.insert(activationCodes).values({
        id: 'act_' + crypto.randomUUID(), organizationId: orgId, codeHash: code.codeHash, codeMasked: code.codeMasked,
        role: 'ELEVE', targetIdentifier: student.matricule, targetName: student.firstName + ' ' + student.lastName,
        expiresAt: code.expiresAt, isRevoked: false, isUsed: false,
      });
    });
    await logAudit({ organizationId: orgId, userId: req.user!.id, action: 'STUDENT_ACTIVATION_CODE_REISSUED', entity: 'STUDENT', entityId: student.id, details: 'Code d’activation élève renouvelé.' });
    return res.status(201).json({ activationCode: code.rawCode, expiresAt: code.expiresAt });
  } catch (error) { return sendError(res, error, req, 'REISSUE_STUDENT_ACTIVATION_CODE'); }
});

// Get Guardians (Direction or Parent's own record)
apiRouter.get('/guardians', requireAuth, requireGuardianDirectoryPermission('guardians.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userRole = req.user!.role;
    const orgId = req.user!.organizationId;

    let guardianQuery = db
      .select({
        id: guardians.id,
        organizationId: guardians.organizationId,
        userId: guardians.userId,
        relationship: guardians.relationship,
        createdAt: guardians.createdAt,
        userFullName: users.fullName,
        userEmail: users.email,
        userPhone: users.phone,
        userIsActive: users.isActive,
        userAvatarUrl: users.avatarUrl,
        activationCode: ['DIRECTION', 'ADMINISTRATION'].includes(userRole || '') ? activationCodes.codeMasked : sql`NULL`,
      })
      .from(guardians)
      .innerJoin(users, and(eq(users.id, guardians.userId), eq(users.organizationId, orgId)))
      .leftJoin(
        activationCodes,
        and(
          eq(activationCodes.organizationId, guardians.organizationId),
          eq(activationCodes.targetIdentifier, guardians.id),
          eq(activationCodes.isUsed, false),
          eq(activationCodes.isRevoked, false)
        )
      )
      .where(
        userRole === 'PARENT'
          ? and(eq(guardians.organizationId, orgId), eq(guardians.userId, req.user!.id))
          : eq(guardians.organizationId, orgId)
      )
      .orderBy(users.fullName);

    if (!['DIRECTION', 'ADMINISTRATION', 'PARENT'].includes(userRole || '')) {
      return res.status(403).json({ error: 'Accès non autorisé aux tuteurs.' });
    }

    const rawGuardians = await guardianQuery;
    if (rawGuardians.length === 0) {
      return res.json([]);
    }

    const guardianIds = rawGuardians.map((g: any) => g.id);

    // Batch load all children links in ONE single query (no N+1)
    const allLinks = await db
      .select({
        guardianId: studentGuardians.guardianId,
        studentId: studentGuardians.studentId,
        isPrimary: studentGuardians.isPrimary,
        isFinancial: studentGuardians.isFinancial,
        emergencyContact: studentGuardians.emergencyContact,
        relationship: studentGuardians.relationship,
        firstName: students.firstName,
        lastName: students.lastName,
        matricule: students.matricule,
        classId: students.classId,
        className: classes.name,
      })
      .from(studentGuardians)
      .innerJoin(students, and(eq(students.id, studentGuardians.studentId), eq(students.organizationId, orgId)))
      .leftJoin(classes, and(eq(classes.id, students.classId), eq(classes.organizationId, orgId)))
      .where(and(inArray(studentGuardians.guardianId, guardianIds), eq(studentGuardians.organizationId, orgId)));

    const linksByGuardianId = new Map<string, typeof allLinks>();
    for (const link of allLinks) {
      const arr = linksByGuardianId.get(link.guardianId) || [];
      arr.push(link);
      linksByGuardianId.set(link.guardianId, arr);
    }

    const result = rawGuardians.map((g: any) => {
      const links = linksByGuardianId.get(g.id) || [];
      const primaryLink = links[0] || {};

      return {
        guardian: {
          id: g.id,
          relationship: g.relationship,
          createdAt: g.createdAt,
        },
        user: {
          id: g.userId,
          fullName: g.userFullName,
          email: g.userEmail,
          phone: g.userPhone,
          isActive: g.userIsActive,
          avatarUrl: g.userAvatarUrl,
        },
        relationship: g.relationship,
        status: g.userIsActive ? 'ACTIVE' : 'INACTIVE',
        children: links.map((l: any) => ({
          id: l.studentId,
          firstName: l.firstName,
          lastName: l.lastName,
          matricule: l.matricule,
          classId: l.classId,
          className: l.className || 'Non assigné',
          relationship: l.relationship,
        })),
        isPrimary: primaryLink.isPrimary || false,
        isFinancial: primaryLink.isFinancial ?? true,
        emergencyContact: primaryLink.emergencyContact || false,
        activationCode: g.activationCode,
      };
    });

    res.json(result);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_GUARDIANS');
  }
});

// Create Guardian (Direction only)
apiRouter.post('/guardians', requireAuth, requireRole(['DIRECTION', 'ADMINISTRATION']), requireOperationalPermission('guardians.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { fullName, email, phone, relationship, studentIds, isPrimary, isFinancial, emergencyContact } =
      guardianCreateSchema.parse(req.body);

    const orgId = req.user!.organizationId;

    // Strict cross-tenant check: ALL studentIds must belong to current organization
    const verifiedStudents = await db
      .select({ id: students.id })
      .from(students)
      .where(and(inArray(students.id, studentIds), eq(students.organizationId, orgId)));

    if (verifiedStudents.length !== studentIds.length) {
      return res.status(400).json({
        error: 'Un ou plusieurs élèves introuvables ou n’appartiennent pas à votre établissement.',
      });
    }

    const guardianId = 'grd_' + crypto.randomUUID();
    const userId = 'usr_' + crypto.randomUUID();
    const institutionalId = 'PAR-' + new Date().getFullYear() + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();
    const actCode = generateActivationCode('ACT-PAR');
    const initialPwd = crypto.randomBytes(12).toString('hex');
    const pwdHash = await hashPassword(initialPwd);

    await db.transaction(async (tx: any) => {
      // 1. Create User
      await tx.insert(users).values({
        id: userId,
        organizationId: orgId,
        institutionalId,
        email: email.toLowerCase().trim(),
        passwordHash: pwdHash,
        role: 'PARENT',
        fullName,
        phone: phone || '',
        isActive: true,
      });

      // 2. Create Guardian
      await tx.insert(guardians).values({
        id: guardianId,
        organizationId: orgId,
        userId,
        relationship: relationship || 'Parent',
      });

      // 3. Create Student-Guardian Links
      for (const sId of studentIds) {
        if (isPrimary) {
          await tx.update(studentGuardians).set({ isPrimary: false }).where(and(
            eq(studentGuardians.organizationId, orgId), eq(studentGuardians.studentId, sId),
          ));
        }
        await tx.insert(studentGuardians).values({
          id: 'sg_' + crypto.randomUUID(),
          organizationId: orgId,
          studentId: sId,
          guardianId,
          isPrimary: Boolean(isPrimary),
          isFinancial: isFinancial ?? true,
          emergencyContact: Boolean(emergencyContact),
          relationship: relationship || 'Parent',
        });
      }

      // 4. Store Activation Code (hash-only, targetIdentifier is guardianId)
      await tx.insert(activationCodes).values({
        id: 'act_' + crypto.randomUUID(),
        organizationId: orgId,
        codeHash: actCode.codeHash,
        codeMasked: actCode.codeMasked,
        role: 'PARENT',
        targetIdentifier: guardianId,
        targetName: fullName,
        expiresAt: actCode.expiresAt,
        isRevoked: false,
        isUsed: false,
      });
    });

    await logAudit({
      organizationId: orgId,
      userId: req.user!.id,
      action: 'CREATE_GUARDIAN',
      entity: 'GUARDIAN',
      entityId: guardianId,
      details: `Enregistrement du tuteur ${fullName} lié à ${studentIds.length} élève(s)`,
    });

    res.status(201).json({
      id: guardianId,
      userId,
      fullName,
      email,
      relationship,
      activationCode: actCode.rawCode,
    });
  } catch (err: any) {
    return sendError(res, err, req, 'CREATE_GUARDIAN');
  }
});


/**
 * Bulk parent onboarding. Each row must identify existing students by matricule;
 * links are validated against the current tenant before any record is created.
 */
apiRouter.post('/guardians/bulk-import', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('guardians.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rowSchema = z.object({
      fullName: z.string().trim().min(2).max(180),
      email: z.string().trim().email().max(254),
      phone: z.string().trim().max(40).optional().default(''),
      relationship: z.string().trim().max(40).optional().default('Parent'),
      studentMatricules: z.array(z.string().trim().min(1)).min(1).max(20),
      isPrimary: z.boolean().optional().default(false),
      isFinancial: z.boolean().optional().default(true),
      emergencyContact: z.boolean().optional().default(false),
    });
    const { rows } = z.object({ rows: z.array(rowSchema).min(1).max(500) }).parse(req.body);
    const orgId = req.user!.organizationId;
    if (!orgId) return res.status(403).json({ error: 'Établissement requis.' });
    const emails = rows.map(r => r.email.toLowerCase());
    if (new Set(emails).size !== emails.length) return res.status(400).json({ error: 'Une adresse email apparaît plusieurs fois dans le fichier.' });
    const existingUsers = await db.select({ email: users.email }).from(users).where(and(eq(users.organizationId, orgId), inArray(users.email, emails)));
    if (existingUsers.length) return res.status(409).json({ error: 'Emails déjà utilisés : ' + existingUsers.map(u => u.email).join(', ') });
    const allMatricules = [...new Set(rows.flatMap(r => r.studentMatricules.map(m => m.trim().toUpperCase())))];
    const matchedStudents = await db.select({ id: students.id, matricule: students.matricule }).from(students)
      .where(and(eq(students.organizationId, orgId), inArray(students.matricule, allMatricules)));
    const byMatricule = new Map(matchedStudents.map(s => [s.matricule.toUpperCase(), s.id]));
    const prepared = rows.map((row, index) => {
      const studentIds = [...new Set(row.studentMatricules.map(m => byMatricule.get(m.trim().toUpperCase())).filter(Boolean) as string[])];
      if (studentIds.length !== new Set(row.studentMatricules.map(m => m.trim().toUpperCase())).size) {
        throw Object.assign(new Error('Matricule élève inconnu ou hors établissement à la ligne ' + (index + 2) + '.'), { status: 400 });
      }
      return { ...row, email: row.email.toLowerCase(), studentIds };
    });
    const created: Array<{ fullName: string; email: string; institutionalId: string; activationCode: string }> = [];
    await db.transaction(async (tx: any) => {
      for (const row of prepared) {
        const guardianId = 'grd_' + crypto.randomUUID();
        const userId = 'usr_' + crypto.randomUUID();
        const institutionalId = 'PAR-' + new Date().getFullYear() + '-' + crypto.randomBytes(4).toString('hex').toUpperCase();
        const activation = generateActivationCode('ACT-PAR');
        const passwordHash = await hashPassword(crypto.randomBytes(32).toString('hex'));
        await tx.insert(users).values({ id: userId, organizationId: orgId, institutionalId, email: row.email, passwordHash, role: 'PARENT', fullName: row.fullName, phone: row.phone, isActive: true });
        await tx.insert(guardians).values({ id: guardianId, organizationId: orgId, userId, relationship: row.relationship });
        for (const studentId of row.studentIds) {
          if (row.isPrimary) {
            await tx.update(studentGuardians).set({ isPrimary: false }).where(and(
              eq(studentGuardians.organizationId, orgId), eq(studentGuardians.studentId, studentId),
            ));
          }
          await tx.insert(studentGuardians).values({
            id: 'sg_' + crypto.randomUUID(), organizationId: orgId, studentId, guardianId,
            isPrimary: row.isPrimary, isFinancial: row.isFinancial,
            emergencyContact: row.emergencyContact, relationship: row.relationship,
          });
        }
        await tx.insert(activationCodes).values({
          id: 'act_' + crypto.randomUUID(), organizationId: orgId, codeHash: activation.codeHash, codeMasked: activation.codeMasked,
          role: 'PARENT', targetIdentifier: guardianId, targetName: row.fullName, expiresAt: activation.expiresAt, isRevoked: false, isUsed: false,
        });
        created.push({ fullName: row.fullName, email: row.email, institutionalId, activationCode: activation.rawCode });
      }
    });
    await logAudit({ organizationId: orgId, userId: req.user!.id, action: 'BULK_IMPORT_GUARDIANS', entity: 'GUARDIAN', entityId: orgId, details: 'Importation en masse : ' + created.length + ' comptes parents créés.' });
    return res.status(201).json({ success: true, imported: created.length, guardians: created, note: 'Codes affichés une seule fois.' });
  } catch (err: any) { return sendError(res, err, req, 'BULK_IMPORT_GUARDIANS'); }
});

// Reissue a parent activation code only if no prior code has been consumed.
apiRouter.post('/guardians/:id/activation-code', requireAuth, requireRole(['DIRECTION', 'ADMINISTRATION']), requireOperationalPermission('guardians.manage'), async (req: AuthenticatedRequest, res: Response) => {
  const orgId = req.user!.organizationId;
  try {
    const [guardian] = await db.select().from(guardians).where(and(eq(guardians.id, req.params.id), eq(guardians.organizationId, orgId))).limit(1);
    if (!guardian) return res.status(404).json({ error: 'Parent ou tuteur introuvable dans cet établissement.' });
    const [usedCode] = await db.select({ id: activationCodes.id }).from(activationCodes).where(and(
      eq(activationCodes.organizationId, orgId), eq(activationCodes.targetIdentifier, guardian.id), eq(activationCodes.isUsed, true),
    )).limit(1);
    if (usedCode) return res.status(409).json({ error: 'Ce compte a déjà été activé. Utilisez la procédure de récupération de mot de passe.' });
    const [user] = await db.select({ fullName: users.fullName }).from(users).where(and(eq(users.id, guardian.userId), eq(users.organizationId, orgId))).limit(1);
    if (!user) return res.status(404).json({ error: 'Compte parent introuvable.' });
    const code = generateActivationCode('ACT-PAR');
    await db.transaction(async (tx: any) => {
      await tx.update(activationCodes).set({ isRevoked: true }).where(and(
        eq(activationCodes.organizationId, orgId), eq(activationCodes.targetIdentifier, guardian.id), eq(activationCodes.isUsed, false), eq(activationCodes.isRevoked, false),
      ));
      await tx.insert(activationCodes).values({
        id: 'act_' + crypto.randomUUID(), organizationId: orgId, codeHash: code.codeHash, codeMasked: code.codeMasked,
        role: 'PARENT', targetIdentifier: guardian.id, targetName: user.fullName,
        expiresAt: code.expiresAt, isRevoked: false, isUsed: false,
      });
    });
    await logAudit({ organizationId: orgId, userId: req.user!.id, action: 'GUARDIAN_ACTIVATION_CODE_REISSUED', entity: 'GUARDIAN', entityId: guardian.id, details: 'Code d’activation parent renouvelé.' });
    return res.status(201).json({ activationCode: code.rawCode, expiresAt: code.expiresAt });
  } catch (error) { return sendError(res, error, req, 'REISSUE_GUARDIAN_ACTIVATION_CODE'); }
});

// ============================================================
// N03 — competency frameworks and student mastery history.
apiRouter.get('/competency-frameworks', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), requireDirectionPersonnelPermission('academic.competencies.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'private, no-store');
    const orgId = req.user!.organizationId;
    const rows = await db.select().from(competencyFrameworks)
      .where(eq(competencyFrameworks.organizationId, orgId))
      .orderBy(desc(competencyFrameworks.updatedAt));
    if (req.user!.role === 'DIRECTION') return res.json(rows);
    const teacher = await getTeacherForUser(req.user!.id, orgId);
    if (!teacher) return res.json([]);
    const subjectIds = new Set(await getTeacherAssignedSubjectIds(req.user!.id, orgId));
    return res.json(rows.filter(row => row.subjectId && subjectIds.has(row.subjectId) && row.status === 'ACTIVE'));
  } catch (err: any) {
    return sendError(res, err, req, 'GET_COMPETENCY_FRAMEWORKS');
  }
});

apiRouter.post('/competency-frameworks', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('academic.competencies.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const subjectId = typeof req.body?.subjectId === 'string' && req.body.subjectId ? req.body.subjectId : null;
    const academicYearId = typeof req.body?.academicYearId === 'string' && req.body.academicYearId ? req.body.academicYearId : null;
    if (!name || name.length > 160 || description.length > 2000) return res.status(400).json({ error: 'Nom et description invalides.' });
    if (subjectId && !(await db.select({ id: subjects.id }).from(subjects).where(and(eq(subjects.id, subjectId), eq(subjects.organizationId, orgId))).limit(1)).length) return res.status(400).json({ error: 'Matière invalide.' });
    if (academicYearId && !(await db.select({ id: academicYears.id }).from(academicYears).where(and(eq(academicYears.id, academicYearId), eq(academicYears.organizationId, orgId))).limit(1)).length) return res.status(400).json({ error: 'Année scolaire invalide.' });
    const id = 'cf_' + crypto.randomUUID();
    await db.insert(competencyFrameworks).values({ id, organizationId: orgId, name, description, subjectId, academicYearId, createdByUserId: req.user!.id });
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(201).json((await db.select().from(competencyFrameworks).where(and(eq(competencyFrameworks.id, id), eq(competencyFrameworks.organizationId, orgId))).limit(1))[0]);
  } catch (err: any) {
    return sendError(res, err, req, 'CREATE_COMPETENCY_FRAMEWORK');
  }
});

apiRouter.get('/competency-frameworks/:frameworkId', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), requireDirectionPersonnelPermission('academic.competencies.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const frameworkId = String(req.params.frameworkId);
    const [framework] = await db.select().from(competencyFrameworks).where(and(eq(competencyFrameworks.id, frameworkId), eq(competencyFrameworks.organizationId, orgId))).limit(1);
    if (!framework) return res.status(404).json({ error: 'Référentiel introuvable.' });
    if (req.user!.role === 'PROFESSEUR') {
      const teacher = await getTeacherForUser(req.user!.id, orgId);
      if (!teacher || !framework.subjectId || framework.status !== 'ACTIVE') return res.status(403).json({ error: 'Accès non autorisé à ce référentiel.' });
      const subjectIds = await getTeacherAssignedSubjectIds(req.user!.id, orgId);
      if (!subjectIds.includes(framework.subjectId)) return res.status(403).json({ error: 'Vous n’êtes pas affecté à cette matière.' });
    }
    const [domains, levels, evaluations] = await Promise.all([
      db.select().from(competencyDomains).where(and(eq(competencyDomains.organizationId, orgId), eq(competencyDomains.frameworkId, frameworkId))).orderBy(asc(competencyDomains.orderIndex)),
      db.select().from(competencyMasteryLevels).where(and(eq(competencyMasteryLevels.organizationId, orgId), eq(competencyMasteryLevels.frameworkId, frameworkId))).orderBy(asc(competencyMasteryLevels.rank)),
      db.select({
        id: competencyEvaluations.id, studentId: competencyEvaluations.studentId,
        studentName: sql<string>`CONCAT(${students.firstName}, ' ', ${students.lastName})`,
        competencyTitle: competencies.title, competencyCode: competencies.code,
        masteryLevelName: competencyMasteryLevels.name, masteryRank: competencyMasteryLevels.rank,
        termName: terms.name, evaluatedAt: competencyEvaluations.evaluatedAt, comment: competencyEvaluations.comment,
      }).from(competencyEvaluations)
        .innerJoin(students, and(eq(students.id, competencyEvaluations.studentId), eq(students.organizationId, orgId)))
        .innerJoin(competencies, and(eq(competencies.id, competencyEvaluations.competencyId), eq(competencies.organizationId, orgId)))
        .innerJoin(competencyMasteryLevels, and(eq(competencyMasteryLevels.id, competencyEvaluations.masteryLevelId), eq(competencyMasteryLevels.organizationId, orgId)))
        .innerJoin(terms, eq(terms.id, competencyEvaluations.termId))
        .where(and(eq(competencyEvaluations.organizationId, orgId), eq(competencyEvaluations.frameworkId, frameworkId)))
        .orderBy(desc(competencyEvaluations.evaluatedAt)).limit(500),
    ]);
    let visibleEvaluations = evaluations;
    if (req.user!.role === 'PROFESSEUR') {
      const currentAssignments = await getTeacherCurrentAssignments(req.user!.id, orgId);
      const classIds = [...new Set(currentAssignments
        .filter(assignment => assignment.subjectId === framework.subjectId)
        .map(assignment => assignment.classId))];
      const visibleStudents = classIds.length ? await db.select({ id: students.id }).from(students).where(and(
        eq(students.organizationId, orgId), inArray(students.classId, classIds)
      )) : [];
      const visibleStudentIds = new Set(visibleStudents.map(row => row.id));
      visibleEvaluations = evaluations.filter(row => visibleStudentIds.has(row.studentId));
    }
    const domainIds = domains.map(row => row.id);
    const competencyRows = domainIds.length ? await db.select().from(competencies).where(and(eq(competencies.organizationId, orgId), inArray(competencies.domainId, domainIds))).orderBy(asc(competencies.orderIndex)) : [];
    res.setHeader('Cache-Control', 'private, no-store');
    return res.json({ framework, domains, competencies: competencyRows, masteryLevels: levels, evaluations: visibleEvaluations });
  } catch (err: any) {
    return sendError(res, err, req, 'GET_COMPETENCY_FRAMEWORK');
  }
});

apiRouter.patch('/competency-frameworks/:frameworkId/status', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('academic.competencies.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId, frameworkId = String(req.params.frameworkId);
    const status = req.body?.status;
    if (!['DRAFT', 'ACTIVE', 'ARCHIVED'].includes(status)) return res.status(400).json({ error: 'Statut invalide.' });
    const [existing] = await db.select({ id: competencyFrameworks.id }).from(competencyFrameworks).where(and(eq(competencyFrameworks.id, frameworkId), eq(competencyFrameworks.organizationId, orgId))).limit(1);
    if (!existing) return res.status(404).json({ error: 'Référentiel introuvable.' });
    await db.update(competencyFrameworks).set({ status, updatedAt: new Date() }).where(and(eq(competencyFrameworks.id, frameworkId), eq(competencyFrameworks.organizationId, orgId)));
    return res.json({ id: frameworkId, status });
  } catch (err: any) { return sendError(res, err, req, 'UPDATE_COMPETENCY_FRAMEWORK_STATUS'); }
});

apiRouter.post('/competency-frameworks/:frameworkId/domains', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('academic.competencies.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId, frameworkId = String(req.params.frameworkId);
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!name || name.length > 120) return res.status(400).json({ error: 'Nom de domaine invalide.' });
    const [framework] = await db.select({ id: competencyFrameworks.id }).from(competencyFrameworks).where(and(eq(competencyFrameworks.id, frameworkId), eq(competencyFrameworks.organizationId, orgId))).limit(1);
    if (!framework) return res.status(404).json({ error: 'Référentiel introuvable.' });
    const id = 'cd_' + crypto.randomUUID();
    await db.insert(competencyDomains).values({ id, organizationId: orgId, frameworkId, name, description: String(req.body?.description || '').slice(0, 2000), orderIndex: Number.isInteger(req.body?.orderIndex) ? req.body.orderIndex : 0 });
    return res.status(201).json({ id, frameworkId, name });
  } catch (err: any) { return sendError(res, err, req, 'CREATE_COMPETENCY_DOMAIN'); }
});

apiRouter.post('/competency-frameworks/:frameworkId/mastery-levels', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('academic.competencies.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId, frameworkId = String(req.params.frameworkId);
    const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const rank = Number(req.body?.rank);
    const [framework] = await db.select({ id: competencyFrameworks.id }).from(competencyFrameworks).where(and(eq(competencyFrameworks.id, frameworkId), eq(competencyFrameworks.organizationId, orgId))).limit(1);
    if (!framework) return res.status(404).json({ error: 'Référentiel introuvable.' });
    if (!/^[A-Z0-9_-]{1,24}$/.test(code) || !name || name.length > 100 || !Number.isInteger(rank) || rank < 1 || rank > 20) return res.status(400).json({ error: 'Code, nom ou rang de maîtrise invalide.' });
    const id = 'cml_' + crypto.randomUUID();
    await db.insert(competencyMasteryLevels).values({ id, organizationId: orgId, frameworkId, code, name, rank, description: String(req.body?.description || '').slice(0, 1000) });
    return res.status(201).json({ id, code, name, rank });
  } catch (err: any) { return sendError(res, err, req, 'CREATE_COMPETENCY_MASTERY_LEVEL'); }
});

apiRouter.post('/competency-domains/:domainId/competencies', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('academic.competencies.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId, domainId = String(req.params.domainId);
    const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const [domain] = await db.select({ id: competencyDomains.id }).from(competencyDomains).where(and(eq(competencyDomains.id, domainId), eq(competencyDomains.organizationId, orgId))).limit(1);
    if (!domain) return res.status(404).json({ error: 'Domaine introuvable.' });
    if (!/^[A-Z0-9._-]{1,32}$/.test(code) || !title || title.length > 180) return res.status(400).json({ error: 'Code ou intitulé invalide.' });
    const id = 'cmp_' + crypto.randomUUID();
    await db.insert(competencies).values({ id, organizationId: orgId, domainId, code, title, description: String(req.body?.description || '').slice(0, 2000), courseId: typeof req.body?.courseId === 'string' ? req.body.courseId : null, orderIndex: Number.isInteger(req.body?.orderIndex) ? req.body.orderIndex : 0 });
    return res.status(201).json({ id, domainId, code, title });
  } catch (err: any) { return sendError(res, err, req, 'CREATE_COMPETENCY'); }
});

apiRouter.post('/competency-evaluations', requireAuth, requireRole(['PROFESSEUR']), requireDirectionOrTeacherPermission('academic.competencies.evaluate'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'private, no-store');
    const orgId = req.user!.organizationId;
    const { frameworkId, competencyId, studentId, termId, masteryLevelId } = req.body || {};
    if (![frameworkId, competencyId, studentId, termId, masteryLevelId].every(value => typeof value === 'string' && value.trim())) return res.status(400).json({ error: 'Référentiel, compétence, élève, période et niveau requis.' });
    const [framework] = await db.select().from(competencyFrameworks).where(and(eq(competencyFrameworks.id, frameworkId), eq(competencyFrameworks.organizationId, orgId))).limit(1);
    const [competency] = await db.select().from(competencies).where(and(eq(competencies.id, competencyId), eq(competencies.organizationId, orgId))).limit(1);
    const [student] = await db.select().from(students).where(and(eq(students.id, studentId), eq(students.organizationId, orgId))).limit(1);
    const [level] = await db.select().from(competencyMasteryLevels).where(and(eq(competencyMasteryLevels.id, masteryLevelId), eq(competencyMasteryLevels.organizationId, orgId))).limit(1);
    const [term] = await db.select({ id: terms.id }).from(terms).innerJoin(academicYears, eq(academicYears.id, terms.academicYearId)).where(and(eq(terms.id, termId), eq(academicYears.organizationId, orgId))).limit(1);
    if (!framework || !competency || !student || !term || !level || !student.classId) return res.status(400).json({ error: 'Une des références est invalide ou hors établissement.' });
    const [domain] = await db.select({ id: competencyDomains.id }).from(competencyDomains).where(and(eq(competencyDomains.id, competency.domainId), eq(competencyDomains.frameworkId, framework.id), eq(competencyDomains.organizationId, orgId))).limit(1);
    if (!domain || level.frameworkId !== framework.id) return res.status(400).json({ error: 'Compétence ou niveau non rattaché au référentiel.' });
    const courseId = typeof req.body.courseId === 'string' && req.body.courseId.trim() ? req.body.courseId.trim() : null;
    const assessmentId = typeof req.body.assessmentId === 'string' && req.body.assessmentId.trim() ? req.body.assessmentId.trim() : null;
    if (courseId) {
      const [course] = await db.select({ id: courses.id }).from(courses).where(and(
        eq(courses.id, courseId), eq(courses.organizationId, orgId),
        eq(courses.classId, student.classId),
        ...(framework.subjectId ? [eq(courses.subjectId, framework.subjectId)] : [])
      )).limit(1);
      if (!course) return res.status(400).json({ error: 'Cours non valide pour cet élève et ce référentiel.' });
    }
    if (assessmentId) {
      const [assessment] = await db.select({ id: assessments.id }).from(assessments).where(and(
        eq(assessments.id, assessmentId), eq(assessments.organizationId, orgId),
        eq(assessments.classId, student.classId),
        ...(framework.subjectId ? [eq(assessments.subjectId, framework.subjectId)] : [])
      )).limit(1);
      if (!assessment) return res.status(400).json({ error: 'Évaluation scolaire non valide pour cet élève et ce référentiel.' });
    }
    if (req.user!.role === 'PROFESSEUR') {
      if (!framework.subjectId || framework.status !== 'ACTIVE') return res.status(403).json({ error: 'Ce référentiel n’est pas accessible aux enseignants.' });
      if (!(await requireTeacherSubjectAccess(req.user!, student.classId, framework.subjectId))) {
        return res.status(403).json({ error: 'Affectation pédagogique requise.' });
      }
    }
    const id = 'ce_' + crypto.randomUUID();
    await db.insert(competencyEvaluations).values({
      id, organizationId: orgId, frameworkId, competencyId, studentId, termId, masteryLevelId,
      evaluatorUserId: req.user!.id, comment: typeof req.body.comment === 'string' ? req.body.comment.trim().slice(0, 2000) : '',
      courseId,
      assessmentId,
    });
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(201).json({ id });
  } catch (err: any) { return sendError(res, err, req, 'CREATE_COMPETENCY_EVALUATION'); }
});

apiRouter.post('/competency-evaluations/:evaluationId/evidence', requireAuth, requireRole(['PROFESSEUR']), requireDirectionOrTeacherPermission('academic.competencies.evaluate'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'private, no-store');
    const orgId = req.user!.organizationId, evaluationId = String(req.params.evaluationId);
    const [evaluation] = await db.select().from(competencyEvaluations).where(and(eq(competencyEvaluations.id, evaluationId), eq(competencyEvaluations.organizationId, orgId))).limit(1);
    if (!evaluation) return res.status(404).json({ error: 'Évaluation introuvable.' });
    if (req.user!.role === 'PROFESSEUR') {
      const [framework] = await db.select().from(competencyFrameworks).where(and(eq(competencyFrameworks.id, evaluation.frameworkId), eq(competencyFrameworks.organizationId, orgId))).limit(1);
      if (!framework?.subjectId) return res.status(403).json({ error: 'Accès non autorisé.' });
      const [student] = await db.select().from(students).where(and(eq(students.id, evaluation.studentId), eq(students.organizationId, orgId))).limit(1);
      if (!student?.classId || !(await requireTeacherSubjectAccess(req.user!, student.classId, framework.subjectId))) {
        return res.status(403).json({ error: 'Affectation pédagogique requise.' });
      }
    }
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const sourceType = req.body?.sourceType;
    if (!title || title.length > 160 || !['COURSE', 'ASSESSMENT', 'OBSERVATION', 'DOCUMENT'].includes(sourceType)) return res.status(400).json({ error: 'Titre ou type de preuve invalide.' });
    const sourceId = typeof req.body?.sourceId === 'string' && req.body.sourceId.trim() ? req.body.sourceId.trim() : null;
    if (sourceType === 'COURSE') {
      if (!sourceId || evaluation.courseId !== sourceId || !(await db.select({ id: courses.id }).from(courses).where(and(eq(courses.id, sourceId), eq(courses.organizationId, orgId))).limit(1)).length) return res.status(400).json({ error: 'La preuve doit référencer le cours associé à cette évaluation.' });
    }
    if (sourceType === 'ASSESSMENT') {
      if (!sourceId || evaluation.assessmentId !== sourceId || !(await db.select({ id: assessments.id }).from(assessments).where(and(eq(assessments.id, sourceId), eq(assessments.organizationId, orgId))).limit(1)).length) return res.status(400).json({ error: 'La preuve doit référencer l’évaluation scolaire associée.' });
    }
    const id = 'cev_' + crypto.randomUUID();
    await db.insert(competencyEvidence).values({ id, organizationId: orgId, evaluationId, title, description: String(req.body?.description || '').slice(0, 2000), sourceType, sourceId, createdByUserId: req.user!.id });
    return res.status(201).json({ id });
  } catch (err: any) { return sendError(res, err, req, 'CREATE_COMPETENCY_EVIDENCE'); }
});

// 3. ACADEMIC: ATTENDANCE, ASSESSMENTS, GRADES, TIMETABLE & REPORT CARDS
// ============================================================

// Student/guardian attendance history is scoped to the authenticated student's linked records.
apiRouter.get('/attendance/my-records', requireAuth, requireDirectionPersonnelPermission('academic.attendance.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const role = req.user!.role;
    const orgId = req.user!.organizationId;
    const requestedStudentId = typeof req.query.studentId === 'string' ? req.query.studentId.trim() : '';
    const conditions: any[] = [eq(attendanceSessions.organizationId, orgId)];

    if (role === 'ELEVE') {
      const student = await getStudentForUser(req.user!.id, orgId);
      if (!student || !['ENROLLED', 'ACTIVE'].includes(student.status)) return res.json([]);
      if (requestedStudentId && requestedStudentId !== student.id) {
        return res.status(403).json({ error: 'Accès refusé aux présences d’un autre élève.' });
      }
      conditions.push(eq(attendanceRecords.studentId, student.id));
    } else if (role === 'PARENT') {
      const childIds = await getGuardianChildrenIds(req.user!.id, orgId);
      if (!childIds.length) return res.json([]);
      if (requestedStudentId && !childIds.includes(requestedStudentId)) {
        return res.status(403).json({ error: 'Cet élève n’est pas lié à votre compte parent.' });
      }
      const enrolledChildren = await db.select({ id: students.id }).from(students).where(and(
        inArray(students.id, childIds),
        eq(students.organizationId, orgId),
        inArray(students.status, ['ENROLLED', 'ACTIVE']),
      ));
      const enrolledChildIds = enrolledChildren.map((child) => child.id);
      if (requestedStudentId && !enrolledChildIds.includes(requestedStudentId)) {
        return res.status(403).json({ error: 'Les présences de cet élève ne sont pas accessibles.' });
      }
      if (!enrolledChildIds.length) return res.json([]);
      conditions.push(requestedStudentId
        ? eq(attendanceRecords.studentId, requestedStudentId)
        : inArray(attendanceRecords.studentId, enrolledChildIds));
    } else if (role === 'PROFESSEUR') {
      const assignedClassIds = await getTeacherAssignedClassIds(req.user!.id, orgId);
      const teacher = await getTeacherForUser(req.user!.id, orgId);
      if (!teacher || !assignedClassIds.length) return res.json([]);
      const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : '';
      if (classId && !assignedClassIds.includes(classId)) {
        return res.status(403).json({ error: 'Accès refusé à cette classe.' });
      }
      conditions.push(
        classId ? eq(attendanceSessions.classId, classId) : inArray(attendanceSessions.classId, assignedClassIds),
        eq(attendanceSessions.teacherId, teacher.id),
        sql`(
          ${attendanceSessions.subjectId} IS NULL OR EXISTS (
            SELECT 1 FROM teacher_assignments ta
            INNER JOIN class_subjects cs
              ON cs.organization_id = ta.organization_id
             AND cs.class_id = ta.class_id
             AND cs.subject_id = ta.subject_id
            WHERE ta.organization_id = ${orgId}
              AND ta.teacher_id = ${teacher.id}
              AND ta.class_id = ${attendanceSessions.classId}
              AND ta.subject_id = ${attendanceSessions.subjectId}
              AND ta.id = (
                SELECT ta_latest.id FROM teacher_assignments ta_latest
                WHERE ta_latest.organization_id = ta.organization_id
                  AND ta_latest.class_id = ta.class_id
                  AND ta_latest.subject_id = ta.subject_id
                ORDER BY ta_latest.created_at DESC, ta_latest.id DESC
                LIMIT 1
              )
          )
        )`
      );
    } else if (role === 'DIRECTION') {
      const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : '';
      if (classId) conditions.push(eq(attendanceSessions.classId, classId));
    } else {
      return res.status(403).json({ error: 'Accès non autorisé.' });
    }

    const limit = Math.min(200, Math.max(1, Number.parseInt(String(req.query.limit || '100'), 10) || 100));
    const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
    const offset = (page - 1) * limit;
    const [countResult, rows] = await Promise.all([
      db.select({ count: count() })
        .from(attendanceRecords)
        .innerJoin(attendanceSessions, eq(attendanceSessions.id, attendanceRecords.sessionId))
        .innerJoin(students, and(eq(students.id, attendanceRecords.studentId), eq(students.organizationId, orgId)))
        .innerJoin(classes, and(eq(classes.id, attendanceSessions.classId), eq(classes.organizationId, orgId)))
        .where(and(...conditions)),
      db.select({
        id: attendanceRecords.id,
        sessionId: attendanceSessions.id,
        studentId: attendanceRecords.studentId,
        status: attendanceRecords.status,
        note: attendanceRecords.note,
        date: attendanceSessions.date,
        classId: attendanceSessions.classId,
        className: classes.name,
        subjectName: subjects.name,
        timetableId: attendanceSessions.timetableId,
        startTime: timetables.startTime,
        endTime: timetables.endTime,
        room: timetables.room,
        studentFirstName: students.firstName,
        studentLastName: students.lastName,
        studentMatricule: students.matricule,
      })
        .from(attendanceRecords)
        .innerJoin(attendanceSessions, eq(attendanceSessions.id, attendanceRecords.sessionId))
        .innerJoin(students, and(eq(students.id, attendanceRecords.studentId), eq(students.organizationId, orgId)))
        .innerJoin(classes, and(eq(classes.id, attendanceSessions.classId), eq(classes.organizationId, orgId)))
        .leftJoin(subjects, and(eq(subjects.id, attendanceSessions.subjectId), eq(subjects.organizationId, orgId)))
        .leftJoin(timetables, and(eq(timetables.id, attendanceSessions.timetableId), eq(timetables.organizationId, orgId)))
        .where(and(...conditions))
        .orderBy(desc(attendanceSessions.date), desc(timetables.startTime), desc(attendanceRecords.id))
        .limit(limit)
        .offset(offset),
    ]);

    const total = Number(countResult[0]?.count || 0);
    if (req.query.paginated === 'true' || req.query.page !== undefined) {
      return res.json({
        data: rows,
        pagination: { total, page, limit, totalPages: Math.ceil(total / limit), hasMore: offset + rows.length < total },
      });
    }
    return res.json(rows);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_MY_ATTENDANCE_RECORDS');
  }
});

// Get Attendance Sessions (Role-scoped access control)
apiRouter.get('/attendance', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), requireDirectionPersonnelPermission('academic.attendance.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userRole = req.user!.role;
    const orgId = req.user!.organizationId;
    const requestedClassId = typeof req.query.classId === 'string' && req.query.classId.trim() ? req.query.classId.trim() : null;

    let attendanceConditions = [eq(attendanceSessions.organizationId, orgId)];

    if (userRole === 'DIRECTION') {
      if (requestedClassId) {
        attendanceConditions.push(eq(attendanceSessions.classId, requestedClassId));
      }
    } else if (userRole === 'PROFESSEUR') {
      const assignedClassIds = await getTeacherAssignedClassIds(req.user!.id, orgId);
      const teacher = await getTeacherForUser(req.user!.id, orgId);
      if (!teacher || assignedClassIds.length === 0) return res.json([]);
      if (requestedClassId) {
        if (!assignedClassIds.includes(requestedClassId)) {
          return res.status(403).json({ error: 'Accès non autorisé aux présences de cette classe.' });
        }
        attendanceConditions.push(eq(attendanceSessions.classId, requestedClassId));
      } else {
        attendanceConditions.push(inArray(attendanceSessions.classId, assignedClassIds));
      }
      attendanceConditions.push(eq(attendanceSessions.teacherId, teacher.id));
      attendanceConditions.push(sql`(
        ${attendanceSessions.subjectId} IS NULL OR EXISTS (
          SELECT 1 FROM teacher_assignments ta
          INNER JOIN class_subjects cs
            ON cs.organization_id = ta.organization_id
           AND cs.class_id = ta.class_id
           AND cs.subject_id = ta.subject_id
          WHERE ta.organization_id = ${orgId}
            AND ta.teacher_id = ${teacher.id}
            AND ta.class_id = ${attendanceSessions.classId}
            AND ta.subject_id = ${attendanceSessions.subjectId}
            AND ta.id = (
              SELECT ta_latest.id FROM teacher_assignments ta_latest
              WHERE ta_latest.organization_id = ta.organization_id
                AND ta_latest.class_id = ta.class_id
                AND ta_latest.subject_id = ta.subject_id
              ORDER BY ta_latest.created_at DESC, ta_latest.id DESC
              LIMIT 1
            )
        )
      )`);
    } else if (userRole === 'ELEVE') {
      const student = await getStudentForUser(req.user!.id, orgId);
      if (!student || !['ENROLLED', 'ACTIVE'].includes(student.status) || !student.classId) return res.json([]);
      if (requestedClassId && requestedClassId !== student.classId) {
        return res.status(403).json({ error: 'Accès non autorisé aux présences d’une autre classe.' });
      }
      attendanceConditions.push(eq(attendanceSessions.classId, student.classId));
    } else if (userRole === 'PARENT') {
      const childrenIds = await getGuardianChildrenIds(req.user!.id, orgId);
      if (childrenIds.length === 0) return res.json([]);
      const childrenClasses = await db
        .select({ classId: students.classId })
        .from(students)
        .where(and(
          inArray(students.id, childrenIds),
          eq(students.organizationId, orgId),
          inArray(students.status, ['ENROLLED', 'ACTIVE']),
        ));
      const classIds = childrenClasses.map((c: any) => c.classId).filter(Boolean);
      if (classIds.length === 0) return res.json([]);
      if (requestedClassId) {
        if (!classIds.includes(requestedClassId)) {
          return res.status(403).json({ error: 'Accès non autorisé aux présences de cette classe.' });
        }
        attendanceConditions.push(eq(attendanceSessions.classId, requestedClassId));
      } else {
        attendanceConditions.push(inArray(attendanceSessions.classId, classIds));
      }
    } else {
      return res.status(403).json({ error: 'Accès non autorisé.' });
    }

    

    const list = await db
      .select({
        id: attendanceSessions.id,
        organizationId: attendanceSessions.organizationId,
        classId: attendanceSessions.classId,
        subjectId: attendanceSessions.subjectId,
        timetableId: attendanceSessions.timetableId,
        teacherId: attendanceSessions.teacherId,
        date: attendanceSessions.date,
        startTime: timetables.startTime,
        endTime: timetables.endTime,
        room: timetables.room,
        status: attendanceSessions.status,
        className: classes.name,
        subjectName: subjects.name,
      })
      .from(attendanceSessions)
      .innerJoin(classes, and(eq(classes.id, attendanceSessions.classId), eq(classes.organizationId, orgId)))
      .leftJoin(subjects, and(eq(subjects.id, attendanceSessions.subjectId), eq(subjects.organizationId, orgId)))
      .leftJoin(timetables, and(eq(timetables.id, attendanceSessions.timetableId), eq(timetables.organizationId, orgId)))
      .where(and(...attendanceConditions))
      .orderBy(desc(attendanceSessions.date));

    res.json(list);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_ATTENDANCE');
  }
});

// Get individual attendance records for a class and date (used by the daily register UI).
apiRouter.get('/attendance/records', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), requireDirectionPersonnelPermission('academic.attendance.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : '';
    const date = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date + 'T00:00:00.000Z') : null;
    const isValidDate = parsedDate !== null && !Number.isNaN(parsedDate.getTime()) &&
      parsedDate.toISOString().slice(0, 10) === date;
    if (!classId || !isValidDate) {
      return res.status(400).json({ error: 'Classe et date valide requises.' });
    }
    const [classRow] = await db.select({ id: classes.id })
      .from(classes)
      .where(and(eq(classes.id, classId), eq(classes.organizationId, orgId)))
      .limit(1);
    if (!classRow) return res.status(404).json({ error: 'Classe introuvable dans votre établissement.' });
    let teacher: { id: string } | null = null;
    if (req.user!.role === 'PROFESSEUR') {
      if (!(await requireTeacherClassAccess(req.user!, classId))) {
        return res.status(403).json({ error: 'Accès refusé à cette classe.' });
      }
      teacher = await getTeacherForUser(req.user!.id, orgId);
      if (!teacher) return res.json([]);
    }
    const requestedSubjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId.trim() : '';
    if (requestedSubjectId) {
      // Direction may need to consult a historical register after a subject was
      // removed from the class configuration. Keep the subject tenant-scoped;
      // current class-subject assignment remains mandatory for teachers.
      const [subjectRow] = await db.select({ id: subjects.id }).from(subjects).where(and(
        eq(subjects.id, requestedSubjectId),
        eq(subjects.organizationId, orgId),
      )).limit(1);
      if (!subjectRow) return res.status(404).json({ error: 'Matière introuvable dans votre établissement.' });
      if (teacher && !(await requireTeacherSubjectAccess(req.user!, classId, requestedSubjectId))) {
        return res.status(403).json({ error: 'Accès refusé : vous n’êtes pas responsable de cette matière.' });
      }
    }
    const hasTimetableFilter = typeof req.query.timetableId === 'string';
    const requestedTimetableId = hasTimetableFilter ? String(req.query.timetableId).trim() : '';
    const recordConditions: any[] = [
      eq(attendanceSessions.organizationId, orgId),
      eq(attendanceSessions.classId, classId),
      eq(attendanceSessions.date, date),
      requestedSubjectId ? eq(attendanceSessions.subjectId, requestedSubjectId) : isNull(attendanceSessions.subjectId),
    ];
    if (hasTimetableFilter) recordConditions.push(requestedTimetableId ? eq(attendanceSessions.timetableId, requestedTimetableId) : isNull(attendanceSessions.timetableId));
    if (teacher) recordConditions.push(eq(attendanceSessions.teacherId, teacher.id));
    const rows = await db.select({
      studentId: attendanceRecords.studentId,
      status: attendanceRecords.status,
      note: attendanceRecords.note,
      sessionId: attendanceSessions.id,
    })
      .from(attendanceRecords)
      .innerJoin(attendanceSessions, eq(attendanceSessions.id, attendanceRecords.sessionId))
      .where(and(...recordConditions));
    return res.json(rows);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_ATTENDANCE_RECORDS');
  }
});

// Return current class-subject assignments for attendance, limited to the teacher's own subjects.
apiRouter.get('/attendance/eligible-options', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), requireDirectionPersonnelPermission('academic.attendance.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : '';
    if (!classId) return res.status(400).json({ error: 'Classe requise.' });
    const [classRow] = await db.select({ id: classes.id }).from(classes).where(and(eq(classes.id, classId), eq(classes.organizationId, orgId))).limit(1);
    if (!classRow) return res.status(404).json({ error: 'Classe introuvable.' });
    const rows = await db.select({
      subjectId: subjects.id, subjectName: subjects.name, subjectCode: subjects.code,
      teacherId: teachers.id,
      teacherName: sql<string>`COALESCE(NULLIF(${users.fullName}, ''), ${teachers.matricule})`,
      createdAt: teacherAssignments.createdAt,
    }).from(teacherAssignments)
      .innerJoin(classSubjects, and(eq(classSubjects.organizationId, teacherAssignments.organizationId), eq(classSubjects.classId, teacherAssignments.classId), eq(classSubjects.subjectId, teacherAssignments.subjectId)))
      .innerJoin(subjects, and(eq(subjects.id, teacherAssignments.subjectId), eq(subjects.organizationId, orgId)))
      .innerJoin(teachers, and(eq(teachers.id, teacherAssignments.teacherId), eq(teachers.organizationId, orgId)))
      .leftJoin(users, and(eq(users.id, teachers.userId), eq(users.organizationId, orgId)))
      .where(and(eq(teacherAssignments.organizationId, orgId), eq(teacherAssignments.classId, classId)))
      .orderBy(subjects.name, desc(teacherAssignments.createdAt), desc(teacherAssignments.id));
    const latestBySubject = new Map<string, typeof rows[number]>();
    for (const row of rows) if (!latestBySubject.has(row.subjectId)) latestBySubject.set(row.subjectId, row);
    const teacher = req.user!.role === 'PROFESSEUR' ? await getTeacherForUser(req.user!.id, orgId) : null;
    return res.json([...latestBySubject.values()].filter(row => !teacher || row.teacherId === teacher.id).map(({ createdAt, ...row }) => row));
  } catch (err: any) { return sendError(res, err, req, 'GET_ATTENDANCE_ELIGIBLE_OPTIONS'); }
});

// Direction can select only teachers assigned to the selected class for a general attendance register.
apiRouter.get('/attendance/eligible-teachers', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('academic.attendance.take'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : '';
    if (!classId) return res.status(400).json({ error: 'Classe requise.' });
    const [classRow] = await db.select({ id: classes.id }).from(classes)
      .where(and(eq(classes.id, classId), eq(classes.organizationId, orgId))).limit(1);
    if (!classRow) return res.status(404).json({ error: 'Classe introuvable.' });

    const rows = await db.select({
      id: teachers.id,
      fullName: sql<string>`COALESCE(NULLIF(${users.fullName}, ''), ${teachers.matricule})`,
      subjectId: teacherAssignments.subjectId,
      createdAt: teacherAssignments.createdAt,
    }).from(teacherAssignments)
      .innerJoin(classSubjects, and(
        eq(classSubjects.organizationId, teacherAssignments.organizationId),
        eq(classSubjects.classId, teacherAssignments.classId),
        eq(classSubjects.subjectId, teacherAssignments.subjectId),
      ))
      .innerJoin(teachers, and(eq(teachers.id, teacherAssignments.teacherId), eq(teachers.organizationId, orgId)))
      .leftJoin(users, and(eq(users.id, teachers.userId), eq(users.organizationId, orgId)))
      .where(and(
        eq(teacherAssignments.organizationId, orgId),
        eq(teacherAssignments.classId, classId),
      ))
      .orderBy(desc(teacherAssignments.createdAt), desc(teacherAssignments.id));
    const latestBySubject = new Map<string, typeof rows[number]>();
    for (const row of rows) if (!latestBySubject.has(row.subjectId)) latestBySubject.set(row.subjectId, row);
    const eligibleTeachers = new Map<string, { id: string; fullName: string }>();
    for (const row of latestBySubject.values()) eligibleTeachers.set(row.id, { id: row.id, fullName: row.fullName });
    return res.json([...eligibleTeachers.values()]);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_ATTENDANCE_ELIGIBLE_TEACHERS');
  }
});

// Record Attendance Session (Strict authorization, student integrity check, and atomic transaction)
apiRouter.post('/attendance', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), requireDirectionOrTeacherPermission('academic.attendance.take'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.user!.role === 'DIRECTION' && !req.body?.teacherId) {
      return res.status(400).json({ error: 'Veuillez sélectionner l’enseignant responsable de cette séance.' });
    }
    const { classId, teacherId: requestedTeacherId, subjectId, timetableId, date, records } = attendanceSessionSchema.parse(req.body);
    const orgId = req.user!.organizationId;

    // Verify class belongs to tenant
    const classCheck = await db.select().from(classes).where(and(eq(classes.id, classId), eq(classes.organizationId, orgId))).limit(1);
    if (classCheck.length === 0) {
      return res.status(404).json({ error: 'Classe introuvable ou non autorisée dans votre établissement.' });
    }

    let timetableSlot: typeof timetables.$inferSelect | null = null;
    if (timetableId) {
      if (!subjectId) return res.status(400).json({ error: 'Une matière est requise pour associer un créneau.' });
      const [slot] = await db.select().from(timetables).where(and(eq(timetables.id, timetableId), eq(timetables.organizationId, orgId), eq(timetables.classId, classId), eq(timetables.subjectId, subjectId))).limit(1);
      if (!slot) return res.status(400).json({ error: 'Le créneau choisi ne correspond pas à cette classe et à cette matière.' });
      const [year, month, day] = date.split('-').map(Number);
      const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay() || 7;
      if (slot.dayOfWeek !== weekday) return res.status(400).json({ error: 'Ce créneau ne correspond pas au jour de la date sélectionnée.' });
      timetableSlot = slot;
    }
    // Role-specific class authorization for PROFESSEUR
    let teacherId: string | null = null;
    if (req.user!.role === 'PROFESSEUR') {
      const isAssigned = await requireTeacherClassAccess(req.user!, classId);
      if (!isAssigned) {
        return res.status(403).json({ error: 'Accès refusé : vous n’êtes pas assigné à cette classe.' });
      }

      if (subjectId) {
        const [configuredSubject] = await db.select({ id: classSubjects.id }).from(classSubjects)
          .where(and(
            eq(classSubjects.organizationId, orgId),
            eq(classSubjects.classId, classId),
            eq(classSubjects.subjectId, subjectId),
          )).limit(1);
        const isSubjectAssigned = await requireTeacherSubjectAccess(req.user!, classId, subjectId);
        if (!configuredSubject || !isSubjectAssigned) {
          return res.status(403).json({ error: 'Accès refusé : cette matière n’est pas configurée ou ne vous est pas affectée dans cette classe.' });
        }
      }

      const t = await getTeacherForUser(req.user!.id, orgId);
      if (t) teacherId = t.id;
    } else {
      if (!requestedTeacherId) {
        return res.status(400).json({ error: 'Veuillez sélectionner l’enseignant responsable de cette séance.' });
      }
      const [selectedTeacher] = await db.select({ id: teachers.id })
        .from(teachers)
        .where(and(eq(teachers.id, requestedTeacherId), eq(teachers.organizationId, orgId)))
        .limit(1);
      if (!selectedTeacher) {
        return res.status(404).json({ error: 'Enseignant introuvable dans votre établissement.' });
      }
      if (subjectId) {
        const [configuredSubject] = await db.select({ id: classSubjects.id }).from(classSubjects)
          .where(and(
            eq(classSubjects.organizationId, orgId),
            eq(classSubjects.classId, classId),
            eq(classSubjects.subjectId, subjectId),
          )).limit(1);
        const [responsibleAssignment] = await db.select({ teacherId: teacherAssignments.teacherId })
          .from(teacherAssignments)
          .where(and(
            eq(teacherAssignments.organizationId, orgId),
            eq(teacherAssignments.classId, classId),
            eq(teacherAssignments.subjectId, subjectId),
          ))
          .orderBy(desc(teacherAssignments.createdAt), desc(teacherAssignments.id))
          .limit(1);
        if (!configuredSubject || responsibleAssignment?.teacherId !== selectedTeacher.id) {
          return res.status(400).json({ error: 'Cet enseignant n’est pas le professeur responsable de cette matière dans cette classe.' });
        }
      } else {
        const [teacherAssignment] = await db.select({ id: teacherAssignments.id })
          .from(teacherAssignments)
          .innerJoin(classSubjects, and(
            eq(classSubjects.organizationId, teacherAssignments.organizationId),
            eq(classSubjects.classId, teacherAssignments.classId),
            eq(classSubjects.subjectId, teacherAssignments.subjectId),
          ))
          .where(and(
            eq(teacherAssignments.organizationId, orgId),
            eq(teacherAssignments.teacherId, selectedTeacher.id),
            eq(teacherAssignments.classId, classId),
            sql` ${teacherAssignments.id} = (
              SELECT ta_latest.id FROM teacher_assignments ta_latest
              WHERE ta_latest.organization_id = ${orgId}
                AND ta_latest.class_id = ${classId}
                AND ta_latest.subject_id = ${teacherAssignments.subjectId}
              ORDER BY ta_latest.created_at DESC, ta_latest.id DESC
              LIMIT 1
            )`,
          ))
          .limit(1);
        if (!teacherAssignment) {
          return res.status(400).json({ error: 'Cet enseignant n’est pas affecté à cette classe.' });
        }
      }
      teacherId = selectedTeacher.id;
    }

    if (!teacherId) {
      return res.status(400).json({ error: 'Un enseignant enregistré est requis pour valider une séance d’appel.' });
    }
    if (timetableSlot && timetableSlot.teacherId !== teacherId) return res.status(403).json({ error: 'Le créneau appartient à un autre professeur.' });

    // Point 6: Verify student integrity in ONE single batch query
    const sentStudentIds = records.map((r) => r.studentId);
    const verifiedStudents = await db
      .select({ id: students.id, organizationId: students.organizationId, classId: students.classId })
      .from(students)
      .where(and(
        inArray(students.id, sentStudentIds),
        eq(students.organizationId, orgId),
        eq(students.classId, classId),
        inArray(students.status, ['ENROLLED', 'ACTIVE']),
      ));

    if (verifiedStudents.length !== sentStudentIds.length) {
      return res.status(400).json({
        error: 'Un ou plusieurs élèves sont invalides, n’appartiennent pas à votre établissement ou ne sont pas inscrits dans cette classe.',
      });
    }

    const proposedSessionId = 'att_' + crypto.randomUUID();
    let sessionId = proposedSessionId;
    let updatedExistingSession = false;

    // Re-saving the same class/date/subject updates the existing register instead of
    // creating duplicate attendance sessions or duplicate marks.
    await db.transaction(async (tx: any) => {
      // Serialize writes for this class so simultaneous submissions cannot create competing daily registers.
      await tx.execute(sql`SELECT id FROM classes WHERE id = ${classId} AND organization_id = ${orgId} FOR UPDATE`);
      const sessionConditions = [
        eq(attendanceSessions.organizationId, orgId),
        eq(attendanceSessions.classId, classId),
        eq(attendanceSessions.date, date),
        subjectId ? eq(attendanceSessions.subjectId, subjectId) : isNull(attendanceSessions.subjectId),
        timetableId ? eq(attendanceSessions.timetableId, timetableId) : isNull(attendanceSessions.timetableId),
      ];
      const existingSessions = await tx
        .select({ id: attendanceSessions.id })
        .from(attendanceSessions)
        .where(and(...sessionConditions))
        .limit(1);

      if (existingSessions.length > 0) {
        sessionId = existingSessions[0].id;
        updatedExistingSession = true;
        await tx.update(attendanceSessions)
          .set({ teacherId, timetableId: timetableId || null, status: 'COMPLETED' })
          .where(and(eq(attendanceSessions.id, sessionId), eq(attendanceSessions.organizationId, orgId)));
        await tx.delete(attendanceRecords).where(eq(attendanceRecords.sessionId, sessionId));
      } else {
        await tx.insert(attendanceSessions).values({
          id: sessionId,
          organizationId: orgId,
          classId,
          subjectId: subjectId || null,
          timetableId: timetableId || null,
          teacherId,
          date,
          status: 'COMPLETED',
        });
      }

      for (const rec of records) {
        await tx.insert(attendanceRecords).values({
          id: 'rec_' + crypto.randomUUID(),
          sessionId,
          studentId: rec.studentId,
          status: rec.status,
          note: rec.note || '',
        });
      }
    });

    await logAudit({
      organizationId: orgId,
      userId: req.user!.id,
      action: 'RECORD_ATTENDANCE',
      entity: 'ATTENDANCE_SESSION',
      entityId: sessionId,
      details: `Appel validé pour la classe ID ${classId} le ${date} (${records.length} élèves enregistrés)`,
    });

    res.status(updatedExistingSession ? 200 : 201).json({ success: true, sessionId, count: records.length, updated: updatedExistingSession });
  } catch (err: any) {
    return sendError(res, err, req, 'RECORD_ATTENDANCE');
  }
});

// Get Timetable Slots (Role-scoped access)
apiRouter.get('/timetable', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userRole = req.user!.role;
    const orgId = req.user!.organizationId;
    const requestedClassId = typeof req.query.classId === 'string' && req.query.classId.trim() ? req.query.classId.trim() : null;

    let timetableConditions = [eq(classes.organizationId, orgId)];

    if (userRole === 'DIRECTION') {
      if (requestedClassId) {
        timetableConditions.push(eq(timetables.classId, requestedClassId));
      }
    } else if (userRole === 'PROFESSEUR') {
      const assignedClassIds = await getTeacherAssignedClassIds(req.user!.id, orgId);
      const teacher = await getTeacherForUser(req.user!.id, orgId);
      if (!teacher || assignedClassIds.length === 0) return res.json([]);
      if (requestedClassId) {
        if (!assignedClassIds.includes(requestedClassId)) {
          return res.status(403).json({ error: 'Accès non autorisé à l’emploi du temps de cette classe.' });
        }
        timetableConditions.push(eq(timetables.classId, requestedClassId));
      } else {
        timetableConditions.push(inArray(timetables.classId, assignedClassIds));
      }
      // A class assignment alone is not enough: only show timetable slots for
      // subjects this teacher is explicitly responsible for in that class.
      timetableConditions.push(
        eq(timetables.teacherId, teacher.id),
sql`EXISTS (
          SELECT 1 FROM teacher_assignments ta
          WHERE ta.organization_id = ${orgId}
            AND ta.teacher_id = ${teacher.id}
            AND ta.class_id = ${timetables.classId}
            AND ta.subject_id = ${timetables.subjectId}
            AND ta.id = (
              SELECT ta_latest.id FROM teacher_assignments ta_latest
              WHERE ta_latest.organization_id = ta.organization_id
                AND ta_latest.class_id = ta.class_id
                AND ta_latest.subject_id = ta.subject_id
              ORDER BY ta_latest.created_at DESC, ta_latest.id DESC
              LIMIT 1
            )
            AND EXISTS (
              SELECT 1 FROM class_subjects cs
              WHERE cs.organization_id = ta.organization_id
                AND cs.class_id = ta.class_id
                AND cs.subject_id = ta.subject_id
            )
        )`
      );
    } else if (userRole === 'ELEVE') {
      const student = await getStudentForUser(req.user!.id, orgId);
      if (!student || !['ENROLLED', 'ACTIVE'].includes(student.status) || !student.classId) {
        return res.json([]);
      }
      timetableConditions.push(eq(timetables.classId, student.classId));
    } else if (userRole === 'PARENT') {
      const childrenIds = await getGuardianChildrenIds(req.user!.id, orgId);
      if (childrenIds.length === 0) {
        return res.json([]);
      }
      const childrenClasses = await db
        .select({ classId: students.classId })
        .from(students)
        .where(and(
          inArray(students.id, childrenIds),
          eq(students.organizationId, orgId),
          inArray(students.status, ['ENROLLED', 'ACTIVE']),
        ));
      const classIds = childrenClasses.map((c: any) => c.classId).filter(Boolean);
      if (classIds.length === 0) {
        return res.json([]);
      }
      if (requestedClassId) {
        if (!classIds.includes(requestedClassId)) {
          return res.status(403).json({ error: 'Accès non autorisé à cette classe.' });
        }
        timetableConditions.push(eq(timetables.classId, requestedClassId));
      } else {
        timetableConditions.push(inArray(timetables.classId, classIds));
      }
    }

    const list = await db
      .select({
        id: timetables.id,
        classId: timetables.classId,
        subjectId: timetables.subjectId,
        teacherId: timetables.teacherId,
        dayOfWeek: timetables.dayOfWeek,
        startTime: timetables.startTime,
        endTime: timetables.endTime,
        room: timetables.room,
        className: classes.name,
        subjectName: subjects.name,
        subjectCode: subjects.code,
        subjectColor: subjects.color,
        teacherName: users.fullName,
      })
      .from(timetables)
      .innerJoin(classes, and(eq(classes.id, timetables.classId), eq(classes.organizationId, orgId)))
      .innerJoin(subjects, and(eq(subjects.id, timetables.subjectId), eq(subjects.organizationId, orgId)))
      .leftJoin(teachers, and(eq(teachers.id, timetables.teacherId), eq(teachers.organizationId, orgId)))
      .leftJoin(users, eq(users.id, teachers.userId))
      .where(and(...timetableConditions))
      .orderBy(timetables.dayOfWeek, timetables.startTime);

    res.json(list);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_TIMETABLE');
  }
});

// Return only configured class subjects and their currently assigned teacher for timetable forms.
apiRouter.get('/timetable/eligible-options', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), requireDirectionOrTeacherPermission('academic.timetables.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : '';
    if (!classId) return res.status(400).json({ error: 'Classe requise.' });

    const [classRow] = await db.select({ id: classes.id }).from(classes)
      .where(and(eq(classes.id, classId), eq(classes.organizationId, orgId))).limit(1);
    if (!classRow) return res.status(404).json({ error: 'Classe introuvable.' });

    const conditions = [
      eq(teacherAssignments.organizationId, orgId),
      eq(teacherAssignments.classId, classId),
      eq(classSubjects.organizationId, orgId),
      eq(classSubjects.classId, classId),
    ];
    let currentTeacherId: string | null = null;
    if (req.user!.role === 'PROFESSEUR') {
      const teacher = await getTeacherForUser(req.user!.id, orgId);
      if (!teacher) return res.json([]);
      currentTeacherId = teacher.id;
    }

    const rows = await db.select({
      subjectId: subjects.id,
      subjectName: subjects.name,
      subjectCode: subjects.code,
      teacherId: teachers.id,
      teacherName: sql<string>`COALESCE(NULLIF(${users.fullName}, ''), ${teachers.matricule})`,
      createdAt: teacherAssignments.createdAt,
    }).from(teacherAssignments)
      .innerJoin(classSubjects, and(
        eq(classSubjects.organizationId, teacherAssignments.organizationId),
        eq(classSubjects.classId, teacherAssignments.classId),
        eq(classSubjects.subjectId, teacherAssignments.subjectId),
      ))
      .innerJoin(subjects, and(eq(subjects.id, teacherAssignments.subjectId), eq(subjects.organizationId, orgId)))
      .innerJoin(teachers, and(eq(teachers.id, teacherAssignments.teacherId), eq(teachers.organizationId, orgId)))
      .leftJoin(users, and(eq(users.id, teachers.userId), eq(users.organizationId, orgId)))
      .where(and(...conditions))
      .orderBy(subjects.name, desc(teacherAssignments.createdAt), desc(teacherAssignments.id));

    const latestBySubject = new Map<string, typeof rows[number]>();
    for (const row of rows) if (!latestBySubject.has(row.subjectId)) latestBySubject.set(row.subjectId, row);
    return res.json([...latestBySubject.values()]
      .filter(row => !currentTeacherId || row.teacherId === currentTeacherId)
      .map(({ createdAt, ...row }) => row));
  } catch (err: any) {
    return sendError(res, err, req, 'GET_TIMETABLE_ELIGIBLE_OPTIONS');
  }
});

// Create Timetable Slot (Direction or Assigned Professor)
apiRouter.post('/timetable', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), requireDirectionOrTeacherPermission('academic.timetables.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { classId, subjectId, teacherId, dayOfWeek, startTime, endTime, room } =
      timetableCreateSchema.parse(req.body);

    const orgId = req.user!.organizationId;

    // Validate that startTime is strictly before endTime
    if (startTime >= endTime) {
      return res.status(400).json({ error: 'L’heure de fin doit être postérieure à l’heure de début.' });
    }

    // Convert dayOfWeek to 1..7 integer
    let dayNum = 1;
    if (typeof dayOfWeek === 'number') {
      dayNum = dayOfWeek;
    } else if (typeof dayOfWeek === 'string') {
      const days = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
      const idx = days.indexOf(dayOfWeek.toLowerCase().trim());
      dayNum = idx >= 0 ? idx + 1 : parseInt(dayOfWeek) || 1;
    }

    if (dayNum < 1 || dayNum > 7) {
      return res.status(400).json({ error: 'Le jour de la semaine doit être compris entre 1 et 7.' });
    }

    // Verify class belongs to tenant
    const classCheck = await db.select().from(classes).where(and(eq(classes.id, classId), eq(classes.organizationId, orgId))).limit(1);
    if (classCheck.length === 0) {
      return res.status(403).json({ error: 'Classe non autorisée ou introuvable.' });
    }

    // Verify subject belongs to tenant
    const subjectCheck = await db.select().from(subjects).where(and(eq(subjects.id, subjectId), eq(subjects.organizationId, orgId))).limit(1);
    if (subjectCheck.length === 0) {
      return res.status(403).json({ error: 'Matière non autorisée ou introuvable.' });
    }

    // The class/subject assignment is authoritative for timetable ownership.
    let targetTeacherId = teacherId || null;
    if (req.user!.role === 'PROFESSEUR') {
      const teacher = await getTeacherForUser(req.user!.id, orgId);
      if (!teacher) return res.status(403).json({ error: 'Profil enseignant introuvable.' });
      const assigned = await requireTeacherSubjectAccess(req.user!, classId, subjectId);
      if (!assigned) {
        return res.status(403).json({ error: 'Vous n’êtes pas assigné à cette matière pour cette classe.' });
      }
      targetTeacherId = teacher.id;
    } else {
      const [responsibleAssignment] = await db.select({ teacherId: teacherAssignments.teacherId })
        .from(teacherAssignments)
        .where(and(
          eq(teacherAssignments.organizationId, orgId),
          eq(teacherAssignments.classId, classId),
          eq(teacherAssignments.subjectId, subjectId),
        ))
        .orderBy(desc(teacherAssignments.createdAt), desc(teacherAssignments.id))
        .limit(1);
      if (!responsibleAssignment) {
        return res.status(400).json({ error: 'Aucun professeur responsable n’est affecté à cette matière pour cette classe.' });
      }
      if (targetTeacherId && targetTeacherId !== responsibleAssignment.teacherId) {
        return res.status(400).json({ error: 'Le professeur sélectionné ne correspond pas au responsable affecté à cette matière.' });
      }
      targetTeacherId = responsibleAssignment.teacherId;
    }

    // Prevent scheduling conflict for the same class (overlapping time on the same day)
    const classConflict = await db
      .select({ id: timetables.id })
      .from(timetables)
      .where(and(
        eq(timetables.organizationId, orgId),
        eq(timetables.classId, classId),
        eq(timetables.dayOfWeek, dayNum),
        sql`${timetables.startTime} < ${endTime} AND ${timetables.endTime} > ${startTime}`
      ))
      .limit(1);

    if (classConflict.length > 0) {
      return res.status(400).json({ error: 'Conflit d’horaire : la classe a déjà un cours programmé sur ce créneau.' });
    }

    // Prevent scheduling conflict for the teacher if teacher assigned
    if (targetTeacherId) {
      const teacherConflict = await db
        .select({ id: timetables.id })
        .from(timetables)
        .where(and(
          eq(timetables.organizationId, orgId),
          eq(timetables.teacherId, targetTeacherId),
          eq(timetables.dayOfWeek, dayNum),
          sql`${timetables.startTime} < ${endTime} AND ${timetables.endTime} > ${startTime}`
        ))
        .limit(1);

      if (teacherConflict.length > 0) {
        return res.status(400).json({ error: 'Conflit d’horaire : cet enseignant a déjà un cours sur ce créneau.' });
      }
    }

    const id = 'tt_' + crypto.randomUUID();
    await db.insert(timetables).values({
      id,
      organizationId: orgId,
      classId,
      subjectId,
      teacherId: targetTeacherId,
      dayOfWeek: dayNum,
      startTime,
      endTime,
      room: room || '',
    });

    res.status(201).json({ id, classId, subjectId, teacherId: targetTeacherId, dayOfWeek: dayNum, startTime, endTime, room });
  } catch (err: any) {
    return sendError(res, err, req, 'CREATE_TIMETABLE');
  }
});

// Get Academic Terms
apiRouter.get('/terms', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const termList = await db
      .select({
        id: terms.id,
        academicYearId: terms.academicYearId,
        name: terms.name,
        termNumber: terms.termNumber,
        startDate: terms.startDate,
        endDate: terms.endDate,
        academicYearName: academicYears.name,
        isCurrentAcademicYear: academicYears.isCurrent,
      })
      .from(terms)
      .innerJoin(academicYears, eq(academicYears.id, terms.academicYearId))
      .where(eq(academicYears.organizationId, req.user!.organizationId))
      .orderBy(desc(academicYears.isCurrent), terms.termNumber);

    res.json(termList);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_TERMS');
  }
});

// List only subjects configured and assigned for the selected class.
apiRouter.get('/academic/eligible-subjects', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), requireDirectionPersonnelPermission('academic.assessments.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : '';
    if (!classId) return res.status(400).json({ error: 'Classe requise.' });
    const [classRow] = await db.select({ id: classes.id }).from(classes)
      .where(and(eq(classes.id, classId), eq(classes.organizationId, orgId))).limit(1);
    if (!classRow) return res.status(404).json({ error: 'Classe introuvable.' });

    const conditions = [
      eq(teacherAssignments.organizationId, orgId),
      eq(teacherAssignments.classId, classId),
      eq(classSubjects.organizationId, orgId),
      eq(classSubjects.classId, classId),
    ];
    let currentTeacherId: string | null = null;
    if (req.user!.role === 'PROFESSEUR') {
      const teacher = await getTeacherForUser(req.user!.id, orgId);
      if (!teacher) return res.json([]);
      currentTeacherId = teacher.id;
    }

    const rows = await db.select({
      id: subjects.id,
      name: subjects.name,
      code: subjects.code,
      teacherId: teacherAssignments.teacherId,
      createdAt: teacherAssignments.createdAt,
    }).from(teacherAssignments)
      .innerJoin(classSubjects, and(
        eq(classSubjects.organizationId, teacherAssignments.organizationId),
        eq(classSubjects.classId, teacherAssignments.classId),
        eq(classSubjects.subjectId, teacherAssignments.subjectId),
      ))
      .innerJoin(subjects, and(eq(subjects.id, teacherAssignments.subjectId), eq(subjects.organizationId, orgId)))
      .where(and(...conditions))
      .orderBy(subjects.name, desc(teacherAssignments.createdAt), desc(teacherAssignments.id));
    const latestBySubject = new Map<string, typeof rows[number]>();
    for (const row of rows) if (!latestBySubject.has(row.id)) latestBySubject.set(row.id, row);
    return res.json([...latestBySubject.values()]
      .filter(row => !currentTeacherId || row.teacherId === currentTeacherId)
      .map(({ teacherId, createdAt, ...subject }) => subject));
  } catch (err: any) {
    return sendError(res, err, req, 'GET_ELIGIBLE_ASSESSMENT_SUBJECTS');
  }
});

// Direction can only assign assessments to teachers actually assigned to the selected class and subject.
apiRouter.get('/academic/eligible-teachers', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('academic.assessments.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : '';
    const subjectId = typeof req.query.subjectId === 'string' ? req.query.subjectId.trim() : '';
    if (!classId || !subjectId) return res.status(400).json({ error: 'Classe et matière requises.' });

    const rows = await db.select({
      id: teachers.id,
      matricule: teachers.matricule,
      fullName: sql<string>`COALESCE(NULLIF(${users.fullName}, ''), NULLIF(CONCAT(${personnel.firstName}, ' ', ${personnel.lastName}), ' '), ${teachers.matricule})`,
    })
      .from(teacherAssignments)
      .innerJoin(teachers, and(eq(teachers.id, teacherAssignments.teacherId), eq(teachers.organizationId, orgId)))
      .leftJoin(users, and(eq(users.id, teachers.userId), eq(users.organizationId, orgId)))
      .leftJoin(personnel, and(eq(personnel.id, teachers.personnelId), eq(personnel.organizationId, orgId)))
      .where(and(
        eq(teacherAssignments.organizationId, orgId),
        eq(teacherAssignments.classId, classId),
        eq(teacherAssignments.subjectId, subjectId)
      ))
      .orderBy(desc(teacherAssignments.createdAt), desc(teacherAssignments.id))
      .limit(1);
    return res.json(rows);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_ELIGIBLE_ASSESSMENT_TEACHERS');
  }
});

// Get Assessments (Role-scoped access control)
apiRouter.get('/assessments', requireAuth, requireDirectionPersonnelPermission('academic.assessments.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userRole = req.user!.role;
    const orgId = req.user!.organizationId;

    let assessmentConditions = [eq(assessments.organizationId, orgId)];

    if (userRole === 'DIRECTION') {
      // Direction sees all in tenant
    } else if (userRole === 'PROFESSEUR') {
      const teacher = await getTeacherForUser(req.user!.id, orgId);
      if (!teacher) return res.json([]);
      assessmentConditions.push(
        eq(assessments.teacherId, teacher.id),
sql`EXISTS (
          SELECT 1 FROM teacher_assignments ta
          WHERE ta.organization_id = ${orgId}
            AND ta.teacher_id = ${teacher.id}
            AND ta.class_id = ${assessments.classId}
            AND ta.subject_id = ${assessments.subjectId}
            AND ta.id = (
              SELECT ta_latest.id FROM teacher_assignments ta_latest
              WHERE ta_latest.organization_id = ta.organization_id
                AND ta_latest.class_id = ta.class_id
                AND ta_latest.subject_id = ta.subject_id
              ORDER BY ta_latest.created_at DESC, ta_latest.id DESC
              LIMIT 1
            )
            AND EXISTS (
              SELECT 1 FROM class_subjects cs
              WHERE cs.organization_id = ta.organization_id
                AND cs.class_id = ta.class_id
                AND cs.subject_id = ta.subject_id
            )
        )`
      );
    } else if (userRole === 'ELEVE') {
      const student = await getStudentForUser(req.user!.id, orgId);
      if (!student || !['ENROLLED', 'ACTIVE'].includes(student.status) || !student.classId) {
        return res.json([]);
      }
      assessmentConditions.push(
        eq(assessments.classId, student.classId),
        inArray(assessments.status, ['PUBLISHED', 'LOCKED']),
      );
    } else if (userRole === 'PARENT') {
      const childrenIds = await getGuardianChildrenIds(req.user!.id, orgId);
      if (childrenIds.length === 0) {
        return res.json([]);
      }
      const childrenClasses = await db
        .select({ classId: students.classId })
        .from(students)
        .where(and(
          inArray(students.id, childrenIds),
          eq(students.organizationId, orgId),
          inArray(students.status, ['ENROLLED', 'ACTIVE']),
        ));
      const classIds = childrenClasses.map((c: any) => c.classId).filter(Boolean);
      if (classIds.length === 0) {
        return res.json([]);
      }
      assessmentConditions.push(
        inArray(assessments.classId, classIds),
        inArray(assessments.status, ['PUBLISHED', 'LOCKED']),
      );
    }

    const list = await db
      .select({
        id: assessments.id,
        organizationId: assessments.organizationId,
        classId: assessments.classId,
        subjectId: assessments.subjectId,
        teacherId: assessments.teacherId,
        termId: assessments.termId,
        title: assessments.title,
        maxScore: assessments.maxScore,
        weight: assessments.weight,
        date: assessments.date,
        status: assessments.status,
        className: classes.name,
        subjectName: subjects.name,
      })
      .from(assessments)
      .innerJoin(classes, and(eq(classes.id, assessments.classId), eq(classes.organizationId, orgId)))
      .innerJoin(subjects, and(eq(subjects.id, assessments.subjectId), eq(subjects.organizationId, orgId)))
      .where(and(...assessmentConditions))
      .orderBy(desc(assessments.date));

    res.json(list);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_ASSESSMENTS');
  }
});

// Create Assessment (Direction or Assigned Professor)
apiRouter.post('/assessments', requireAuth, requireRole(['PROFESSEUR']), requireDirectionOrTeacherPermission('academic.assessments.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { classId, subjectId, teacherId: requestedTeacherId, title, maxScore, weight, date, termId } =
      assessmentCreateSchema.parse(req.body);

    const orgId = req.user!.organizationId;

    // Verify class belongs to tenant
    const classCheck = await db.select().from(classes).where(and(eq(classes.id, classId), eq(classes.organizationId, orgId))).limit(1);
    if (classCheck.length === 0) {
      return res.status(403).json({ error: 'Classe non autorisée ou introuvable.' });
    }

    // Verify subject belongs to tenant
    const subjectCheck = await db.select().from(subjects).where(and(eq(subjects.id, subjectId), eq(subjects.organizationId, orgId))).limit(1);
    if (subjectCheck.length === 0) {
      return res.status(403).json({ error: 'Matière non autorisée ou introuvable.' });
    }

    const [classSubjectConfig] = await db.select({
      maxScore: classSubjects.maxScore,
      coefficient: classSubjects.coefficient,
    }).from(classSubjects).where(and(
      eq(classSubjects.organizationId, orgId),
      eq(classSubjects.classId, classId),
      eq(classSubjects.subjectId, subjectId),
    )).limit(1);
    if (!classSubjectConfig) {
      return res.status(400).json({ error: 'Cette matière n’est pas encore configurée pour cette classe par la Direction.' });
    }
    const effectiveMaxScore = maxScore ?? classSubjectConfig.maxScore;

    // Resolve and verify active term
    let selectedTermId = termId;
    if (!selectedTermId) {
      const activeYear = await db
        .select()
        .from(academicYears)
        .where(and(eq(academicYears.organizationId, orgId), eq(academicYears.isCurrent, true)))
        .limit(1);

      if (activeYear.length > 0) {
        const termList = await db.select().from(terms).where(eq(terms.academicYearId, activeYear[0].id)).limit(1);
        if (termList.length > 0) {
          selectedTermId = termList[0].id;
        }
      }
    }

    if (!selectedTermId) {
      return res.status(400).json({ error: 'Trimestre actif introuvable.' });
    }

    // Verify term belongs to academic year in current organization
    const termVerification = await db
      .select({ id: terms.id })
      .from(terms)
      .innerJoin(academicYears, eq(academicYears.id, terms.academicYearId))
      .where(and(eq(terms.id, selectedTermId), eq(academicYears.organizationId, orgId)))
      .limit(1);

    if (termVerification.length === 0) {
      return res.status(403).json({ error: 'Trimestre académique non autorisé ou introuvable.' });
    }

    // Resolve teacher ID and verify teacher assignment if Professor
    let teacherId: string | null = null;
    if (req.user!.role === 'PROFESSEUR') {
      const t = await getTeacherForUser(req.user!.id, orgId);
      if (!t) return res.status(403).json({ error: 'Profil enseignant introuvable.' });
      teacherId = t.id;

      const isAssigned = await requireTeacherSubjectAccess(req.user!, classId, subjectId);
      if (!isAssigned) {
        return res.status(403).json({ error: 'Accès refusé : vous n’êtes pas assigné à cette matière pour cette classe.' });
      }
    } else {
      if (!requestedTeacherId) {
        return res.status(400).json({ error: 'Sélectionnez un enseignant affecté à cette classe et à cette matière.' });
      }
      const [assignment] = await db.select({ teacherId: teacherAssignments.teacherId })
        .from(teacherAssignments)
        .innerJoin(teachers, and(eq(teachers.id, teacherAssignments.teacherId), eq(teachers.organizationId, orgId)))
        .where(and(
          eq(teacherAssignments.organizationId, orgId),
          eq(teacherAssignments.classId, classId),
          eq(teacherAssignments.subjectId, subjectId)
        ))
        .orderBy(desc(teacherAssignments.createdAt), desc(teacherAssignments.id))
        .limit(1);
      if (!assignment || assignment.teacherId !== requestedTeacherId) {
        return res.status(400).json({ error: 'Le professeur sélectionné ne correspond pas au responsable affecté à cette matière.' });
      }
      teacherId = assignment.teacherId;
    }

    if (!teacherId) {
      return res.status(400).json({ error: 'Un enseignant enregistré et affecté est requis pour créer une évaluation.' });
    }

    const id = 'asm_' + crypto.randomUUID();
    await db.insert(assessments).values({
      id,
      organizationId: orgId,
      classId,
      subjectId,
      teacherId,
      termId: selectedTermId,
      title,
      maxScore: effectiveMaxScore,
      weight,
      date,
      status: 'DRAFT',
    });

    res.status(201).json({ id, title, classId, subjectId, maxScore: effectiveMaxScore, weight, date });
  } catch (err: any) {
    return sendError(res, err, req, 'CREATE_ASSESSMENT');
  }
});

// Update Assessment Status (Strict State Machine: DRAFT -> SUBMITTED -> APPROVED -> PUBLISHED -> LOCKED)
apiRouter.patch('/assessments/:id/status', requireAuth, requireRole(['PROFESSEUR', 'DIRECTION']), requireDirectionOrTeacherPermission('academic.assessments.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const assessmentId = req.params.id;
    const { status: targetStatus } = assessmentStatusSchema.parse(req.body);
    const orgId = req.user!.organizationId;

    const asmList = await db.select().from(assessments).where(and(eq(assessments.id, assessmentId), eq(assessments.organizationId, orgId))).limit(1);
    if (asmList.length === 0) {
      return res.status(404).json({ error: 'Évaluation introuvable.' });
    }

    const currentAsm = asmList[0];
    const currentStatus = currentAsm.status;

    if (currentStatus === 'LOCKED') {
      return res.status(403).json({ error: 'Cette évaluation est verrouillée (LOCKED). Aucune modification de statut sans procédure administrative explicite.' });
    }

    if (currentStatus === targetStatus) {
      return res.json({ success: true, status: targetStatus });
    }

    // Role-specific allowed transitions:
    // DRAFT -> SUBMITTED (Professeur or Direction)
    // SUBMITTED -> APPROVED (Direction only)
    // APPROVED -> PUBLISHED (Direction only)
    // PUBLISHED -> LOCKED (Direction only)
    if (req.user!.role === 'PROFESSEUR') {
      const teacher = await getTeacherForUser(req.user!.id, orgId);
      if (!teacher || currentAsm.teacherId !== teacher.id ||
          !(await requireTeacherSubjectAccess(req.user!, currentAsm.classId, currentAsm.subjectId))) {
        return res.status(403).json({ error: 'Seul le professeur actuellement affecté à cette matière et à cette classe peut soumettre cette évaluation.' });
      }

      if (currentStatus !== 'DRAFT' || targetStatus !== 'SUBMITTED') {
        return res.status(403).json({
          error: `Droits insuffisants : un enseignant peut uniquement soumettre une évaluation (DRAFT → SUBMITTED). Transition demandée : ${currentStatus} → ${targetStatus}.`,
        });
      }
    } else if (req.user!.role === 'DIRECTION') {
      const validDirectionTransitions: Record<string, string[]> = {
        DRAFT: ['SUBMITTED'],
        SUBMITTED: ['APPROVED'],
        APPROVED: ['PUBLISHED'],
        PUBLISHED: ['LOCKED'],
      };

      const allowedNext = validDirectionTransitions[currentStatus] || [];
      if (!allowedNext.includes(targetStatus)) {
        return res.status(400).json({
          error: `Transition de statut invalide : impossible de passer de ${currentStatus} à ${targetStatus}. Ordre strict : DRAFT → SUBMITTED → APPROVED → PUBLISHED → LOCKED.`,
        });
      }
    } else {
      return res.status(403).json({ error: 'Rôle non autorisé à modifier le statut d’une évaluation.' });
    }

    if (targetStatus === 'SUBMITTED') {
      const enrolledRows = await db.select({ id: students.id })
        .from(students)
        .where(and(eq(students.organizationId, orgId), eq(students.classId, currentAsm.classId), inArray(students.status, ['ENROLLED', 'ACTIVE'])));
      const gradedRows = await db.select({ studentId: grades.studentId })
        .from(grades)
        .where(eq(grades.assessmentId, assessmentId));
      const gradedStudentIds = new Set(gradedRows.map((row: any) => row.studentId));
      const missingCount = enrolledRows.filter((student: any) => !gradedStudentIds.has(student.id)).length;
      if (missingCount > 0) {
        return res.status(409).json({
          error: `Soumission impossible : ${missingCount} élève(s) n’ont pas encore de note pour cette évaluation. Saisissez une note ou une valeur explicitement justifiée avant de soumettre.`,
        });
      }
    }

    const updateResult: any = await db.execute(sql`
      UPDATE assessments
      SET status = ${targetStatus}
      WHERE id = ${assessmentId}
        AND organization_id = ${orgId}
        AND status = ${currentStatus}
      RETURNING id
    `);
    const updatedRows = updateResult.rows || updateResult;
    if (!updatedRows.length) {
      return res.status(409).json({ error: 'Le statut de cette évaluation a changé entre-temps. Rechargez la page avant de réessayer.' });
    }
    res.json({ success: true, status: targetStatus });
  } catch (err: any) {
    return sendError(res, err, req, 'UPDATE_ASSESSMENT_STATUS');
  }
});

// Published academic results for a student or the children linked to a parent account.
apiRouter.get('/grades/my-results', requireAuth, requireRole(['ELEVE', 'PARENT']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const requestedStudentId = typeof req.query.studentId === 'string' ? req.query.studentId.trim() : '';
    let visibleStudentIds: string[] = [];

    if (req.user!.role === 'ELEVE') {
      const student = await getStudentForUser(req.user!.id, orgId);
      if (!student || !['ENROLLED', 'ACTIVE'].includes(student.status)) return res.json([]);
      if (requestedStudentId && requestedStudentId !== student.id) {
        return res.status(403).json({ error: 'Accès refusé aux résultats d’un autre élève.' });
      }
      visibleStudentIds = [student.id];
    } else {
      const childIds = await getGuardianChildrenIds(req.user!.id, orgId);
      if (requestedStudentId && !childIds.includes(requestedStudentId)) {
        return res.status(403).json({ error: 'Cet élève n’est pas lié à votre compte parent.' });
      }
      if (!childIds.length) return res.json([]);
      const enrolledChildren = await db.select({ id: students.id }).from(students).where(and(
        inArray(students.id, childIds),
        eq(students.organizationId, orgId),
        inArray(students.status, ['ENROLLED', 'ACTIVE']),
      ));
      const enrolledChildIds = enrolledChildren.map((child) => child.id);
      if (requestedStudentId && !enrolledChildIds.includes(requestedStudentId)) {
        return res.status(403).json({ error: 'Les résultats de cet élève ne sont pas accessibles.' });
      }
      visibleStudentIds = requestedStudentId ? [requestedStudentId] : enrolledChildIds;
    }

    if (!visibleStudentIds.length) return res.json([]);

    const rows = await db.select({
      id: grades.id,
      studentId: grades.studentId,
      studentFirstName: students.firstName,
      studentLastName: students.lastName,
      studentMatricule: students.matricule,
      className: classes.name,
      subjectName: subjects.name,
      assessmentTitle: assessments.title,
      assessmentDate: assessments.date,
      maxScore: assessments.maxScore,
      weight: assessments.weight,
      score: grades.score,
      comment: grades.comment,
      termName: terms.name,
    })
      .from(grades)
      .innerJoin(assessments, and(eq(assessments.id, grades.assessmentId), eq(assessments.organizationId, orgId)))
      .innerJoin(students, and(eq(students.id, grades.studentId), eq(students.organizationId, orgId)))
      .innerJoin(classes, and(eq(classes.id, assessments.classId), eq(classes.organizationId, orgId)))
      .innerJoin(subjects, and(eq(subjects.id, assessments.subjectId), eq(subjects.organizationId, orgId)))
      .innerJoin(terms, eq(terms.id, assessments.termId))
      .innerJoin(academicYears, and(eq(academicYears.id, terms.academicYearId), eq(academicYears.organizationId, orgId)))
      .where(and(
        inArray(grades.studentId, visibleStudentIds),
        inArray(students.status, ['ENROLLED', 'ACTIVE']),
        inArray(assessments.status, ['PUBLISHED', 'LOCKED'])
      ))
      .orderBy(desc(assessments.date))
      .limit(500);

    return res.json(rows);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_MY_PUBLISHED_GRADES');
  }
});

// Get Grades for an Assessment (Strict role & object access)
apiRouter.get('/assessments/:id/grades', requireAuth, requireDirectionPersonnelPermission('academic.grades.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const assessmentId = req.params.id;
    const orgId = req.user!.organizationId;

    const asmList = await db
      .select()
      .from(assessments)
      .where(and(eq(assessments.id, assessmentId), eq(assessments.organizationId, orgId)))
      .limit(1);

    if (asmList.length === 0) {
      return res.status(404).json({ error: 'Évaluation introuvable.' });
    }

    const hasAccess = await requireAssessmentAccess(req.user!, assessmentId);
    if (!hasAccess) {
      return res.status(403).json({ error: 'Accès non autorisé aux notes de cette évaluation.' });
    }

    // Students and guardians only receive grades after official publication.
    if (['ELEVE', 'PARENT'].includes(req.user!.role || '') && !['PUBLISHED', 'LOCKED'].includes(asmList[0].status)) {
      return res.json([]);
    }

    let gradeConditions = [eq(grades.assessmentId, assessmentId)];

    if (req.user!.role === 'ELEVE') {
      const student = await getStudentForUser(req.user!.id, orgId);
      if (!student || !['ENROLLED', 'ACTIVE'].includes(student.status)) return res.json([]);
      gradeConditions.push(eq(grades.studentId, student.id));
    } else if (req.user!.role === 'PARENT') {
      const childrenIds = await getGuardianChildrenIds(req.user!.id, orgId);
      if (childrenIds.length === 0) return res.json([]);
      const enrolledChildren = await db
        .select({ id: students.id })
        .from(students)
        .where(and(
          inArray(students.id, childrenIds),
          eq(students.organizationId, orgId),
          inArray(students.status, ['ENROLLED', 'ACTIVE']),
        ));
      const enrolledChildIds = enrolledChildren.map((child: { id: string }) => child.id);
      if (enrolledChildIds.length === 0) return res.json([]);
      gradeConditions.push(inArray(grades.studentId, enrolledChildIds));
    } else if (req.user!.role === 'PROFESSEUR') {
      const teacher = await getTeacherForUser(req.user!.id, orgId);
      if (!teacher || asmList[0].teacherId !== teacher.id) {
        return res.status(403).json({ error: 'Seul l’enseignant responsable ou la Direction peut consulter toutes les notes de cette évaluation.' });
      }
    }

    const gradeList = await db
      .select({
        id: grades.id,
        assessmentId: grades.assessmentId,
        studentId: grades.studentId,
        score: grades.score,
        comment: grades.comment,
        createdAt: grades.createdAt,
        updatedAt: grades.updatedAt,
      })
      .from(grades)
      .where(and(...gradeConditions));

    res.json(gradeList);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_GRADES');
  }
});

// Submit Grades for an Assessment (Transactional, locked assessment defense, grade history)
apiRouter.post('/assessments/:id/grades', requireAuth, requireRole(['PROFESSEUR']), requireDirectionOrTeacherPermission('academic.grades.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const assessmentId = req.params.id;
    const orgId = req.user!.organizationId;
    const { gradesList } = gradesSubmitSchema.parse(req.body);

    // 1. Verify Assessment belongs to current organization
    const asmList = await db
      .select()
      .from(assessments)
      .where(and(eq(assessments.id, assessmentId), eq(assessments.organizationId, orgId)))
      .limit(1);

    if (asmList.length === 0) {
      return res.status(404).json({ error: 'Évaluation introuvable.' });
    }

    const assessment = asmList[0];

    // 2. Verify authorization
    const hasAccess = await requireAssessmentAccess(req.user!, assessmentId);
    if (!hasAccess) {
      return res.status(403).json({ error: 'Accès non autorisé à cette évaluation.' });
    }

    // 3. If professor, verify they are the designated responsible teacher
    if (req.user!.role === 'PROFESSEUR') {
      const teacher = await getTeacherForUser(req.user!.id, orgId);
      if (!teacher || assessment.teacherId !== teacher.id) {
        return res.status(403).json({ error: 'Seul l’enseignant responsable peut saisir les notes de cette évaluation.' });
      }
      if (assessment.status !== 'DRAFT') {
        return res.status(403).json({ error: 'Après soumission, le professeur ne peut plus modifier les notes. Une correction avant publication relève de la Direction habilitée.' });
      }
    }

    // 4. Once approved, published or locked, grades are immutable through this endpoint.
    if (!['DRAFT', 'SUBMITTED'].includes(assessment.status)) {
      return res.status(403).json({ error: 'Les notes ne peuvent plus être modifiées après approbation ou publication de l’évaluation.' });
    }

    // 5. Atomic transaction for grade validation, updates, and audit history
    await db.transaction(async (tx: any) => {
      // Serialize submissions for one assessment and re-check its state after acquiring the row lock.
      const lockedAssessmentResult: any = await tx.execute(sql`SELECT status FROM assessments WHERE id = ${assessmentId} AND organization_id = ${orgId} FOR UPDATE`);
      const lockedAssessmentRows = lockedAssessmentResult.rows || lockedAssessmentResult;
      if (!lockedAssessmentRows.length) throw { status: 404, message: 'Évaluation introuvable.' };
      if (!['DRAFT', 'SUBMITTED'].includes(lockedAssessmentRows[0].status)) {
        throw { status: 403, message: 'Les notes ne peuvent plus être modifiées après approbation ou publication de l’évaluation.' };
      }
      if (req.user!.role === 'PROFESSEUR' && lockedAssessmentRows[0].status !== 'DRAFT') {
        throw { status: 403, message: 'La soumission a déjà été effectuée. Seule la Direction habilitée peut corriger les notes avant approbation.' };
      }
      for (const g of gradesList) {
        // Verify student belongs to this organization
        const stdList = await tx
          .select()
          .from(students)
          .where(and(
            eq(students.id, g.studentId),
            eq(students.organizationId, orgId),
            inArray(students.status, ['ENROLLED', 'ACTIVE']),
          ))
          .limit(1);

        if (stdList.length === 0) {
          throw { status: 400, message: `Élève ID ${g.studentId} introuvable ou non inscrit dans cet établissement.` };
        }

        const student = stdList[0];

        // Verify student belongs to assessment class
        if (student.classId !== assessment.classId) {
          throw { status: 400, message: `L’élève ${student.firstName} ${student.lastName} n’appartient pas à la classe de cette évaluation.` };
        }

        // Verify score is within [0, maxScore]
        if (g.score < 0 || g.score > assessment.maxScore) {
          throw { status: 400, message: `La note de ${student.firstName} ${student.lastName} doit être comprise entre 0 et ${assessment.maxScore}.` };
        }

        // Check if grade already exists
        const existing = await tx
          .select()
          .from(grades)
          .where(and(eq(grades.assessmentId, assessmentId), eq(grades.studentId, g.studentId)))
          .limit(1);

        if (existing.length > 0) {
          const oldScore = existing[0].score;
          const nextComment = g.comment || '';
          const scoreChanged = oldScore !== g.score;
          const commentChanged = (existing[0].comment || '') !== nextComment;
          if (scoreChanged || commentChanged) {
            await tx
              .update(grades)
              .set({ score: g.score, comment: nextComment, updatedAt: new Date() })
              .where(eq(grades.id, existing[0].id));

            if (scoreChanged) {
              await tx.insert(gradeHistory).values({
                id: 'gh_' + crypto.randomUUID(),
                gradeId: existing[0].id,
                previousScore: oldScore,
                newScore: g.score,
                reason: g.reason || 'Mise à jour autorisée de la note',
                changedByUserId: req.user!.id,
              });
            }
          }
        } else {
          await tx.insert(grades).values({
            id: 'grd_' + crypto.randomUUID(),
            assessmentId,
            studentId: g.studentId,
            score: g.score,
            comment: g.comment || '',
          });
        }
      }
    });

    res.json({ success: true, message: 'Notes enregistrées avec succès.' });
  } catch (err: any) {
    return sendError(res, err, req, 'SUBMIT_GRADES');
  }
});

// Compute & Generate Official Report Cards (Batch queries, zero N+1, full transaction)
const handleReportCardsGeneration = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { classId, termId } = req.body;
    if (!classId || !termId) {
      return res.status(400).json({ error: 'Classe et période requises.' });
    }

    const orgId = req.user!.organizationId;

    // Verify class belongs to organization
    const classCheck = await db.select().from(classes).where(and(eq(classes.id, classId), eq(classes.organizationId, orgId))).limit(1);
    if (classCheck.length === 0) {
      return res.status(403).json({ error: 'Classe introuvable ou non autorisée.' });
    }

    // Verify term belongs to academic year in current organization
    const termCheck = await db
      .select({ id: terms.id, startDate: terms.startDate, endDate: terms.endDate })
      .from(terms)
      .innerJoin(academicYears, eq(academicYears.id, terms.academicYearId))
      .where(and(eq(terms.id, termId), eq(academicYears.organizationId, orgId)))
      .limit(1);

    if (termCheck.length === 0) {
      return res.status(403).json({ error: 'Trimestre académique introuvable ou non autorisé.' });
    }

    let generatedCount = 0;

    await db.transaction(async (tx: any) => {
      // Serialize report-card generation with concurrent grade submissions for this class/term.
      await tx.execute(sql`SELECT id FROM classes WHERE id = ${classId} AND organization_id = ${orgId} FOR UPDATE`);
      await tx.execute(sql`SELECT id FROM assessments WHERE organization_id = ${orgId} AND class_id = ${classId} AND term_id = ${termId} FOR UPDATE`);
      // 1. Batch fetch all students in class
      const enrolledStudents = await tx
        .select()
        .from(students)
        .where(and(
          eq(students.organizationId, orgId),
          eq(students.classId, classId),
          inArray(students.status, ['ENROLLED', 'ACTIVE']),
        ));

      if (enrolledStudents.length === 0) {
        throw { status: 400, message: 'Aucun élève inscrit dans cette classe.' };
      }

      const studentIds = enrolledStudents.map((s: any) => s.id);

      // 2. Batch fetch all assessments in class and term
      const termAssessments = await tx
        .select()
        .from(assessments)
        .where(and(
          eq(assessments.organizationId, orgId),
          eq(assessments.classId, classId),
          eq(assessments.termId, termId)
        ));

      if (termAssessments.length === 0) {
        throw { status: 409, message: 'Aucune évaluation n’est enregistrée pour cette classe et cette période.' };
      }
      const unfinishedAssessments = termAssessments.filter((item: any) => !['PUBLISHED', 'LOCKED'].includes(item.status));
      if (unfinishedAssessments.length > 0) {
        throw { status: 409, message: 'Génération impossible : toutes les évaluations de la période doivent être publiées ou verrouillées.' };
      }

      const configuredSubjects = await tx.select({
        subjectId: classSubjects.subjectId,
        coefficient: classSubjects.coefficient,
        maxScore: classSubjects.maxScore,
      }).from(classSubjects).where(and(
        eq(classSubjects.organizationId, orgId),
        eq(classSubjects.classId, classId),
      ));
      const configuredSubjectMap = new Map<string, any>(configuredSubjects.map((item: any) => [item.subjectId, item]));
      const unconfiguredSubjects = [...new Set(termAssessments.map((item: any) => item.subjectId))]
        .filter((subjectId: string) => !configuredSubjectMap.has(subjectId));
      if (unconfiguredSubjects.length > 0) {
        throw { status: 409, message: 'Certaines matières des évaluations ne sont pas configurées pour cette classe. La Direction doit compléter les barèmes et coefficients.' };
      }

      const assessmentsBySubject = new Map<string, any[]>();
      for (const assessment of termAssessments) {
        const group = assessmentsBySubject.get(assessment.subjectId) || [];
        group.push(assessment);
        assessmentsBySubject.set(assessment.subjectId, group);
      }

      const assessmentIds = termAssessments.map((a: any) => a.id);

      // 3. Batch fetch all grades for these assessments
      const allGrades = assessmentIds.length > 0
        ? await tx.select().from(grades).where(inArray(grades.assessmentId, assessmentIds))
        : [];

      // 4. Batch fetch attendance absences
      const allAbsences = await tx
        .select({
          studentId: attendanceRecords.studentId,
          count: count(),
        })
        .from(attendanceRecords)
        .innerJoin(attendanceSessions, eq(attendanceSessions.id, attendanceRecords.sessionId))
        .where(and(
          eq(attendanceSessions.organizationId, orgId),
          eq(attendanceSessions.classId, classId),
          inArray(attendanceRecords.studentId, studentIds),
          eq(attendanceRecords.status, 'ABSENT'),
          sql`${attendanceSessions.date} >= ${termCheck[0].startDate} AND ${attendanceSessions.date} <= ${termCheck[0].endDate}`
        ))
        .groupBy(attendanceRecords.studentId);

      const absenceMap = new Map<string, number>();
      for (const abs of allAbsences) {
        absenceMap.set(abs.studentId, Number(abs.count || 0));
      }

      // Map grades by studentId -> assessmentId -> score
      const gradesByStudent = new Map<string, Map<string, number>>();
      for (const g of allGrades) {
        if (!gradesByStudent.has(g.studentId)) {
          gradesByStudent.set(g.studentId, new Map());
        }
        gradesByStudent.get(g.studentId)!.set(g.assessmentId, g.score);
      }

      // Compute averages in-memory (No N+1 queries)
      const studentAverages: { studentId: string; avg: number; totalAbsences: number }[] = [];

      for (const std of enrolledStudents) {
        const studentGrades = gradesByStudent.get(std.id);
        const missingAssessments = termAssessments.filter((asm: any) => !studentGrades?.has(asm.id));
        if (missingAssessments.length > 0) {
          throw {
            status: 409,
            message: `Bulletin impossible pour ${std.firstName} ${std.lastName} : ${missingAssessments.length} évaluation(s) publiée(s) sans note.`,
          };
        }

        let avg: number;
        try {
          let weightedSubjectTotal = 0;
          let totalSubjectCoefficient = 0;
          for (const [subjectId, subjectAssessments] of assessmentsBySubject) {
            const configuredSubject = configuredSubjectMap.get(subjectId);
            const subjectAverage = calculateWeightedAverage(
              subjectAssessments.map((assessment: any) => ({
                id: assessment.id,
                maxScore: Number(assessment.maxScore),
                weight: Number(assessment.weight),
              })),
              Array.from(studentGrades || new Map())
                .filter(([assessmentId]) => subjectAssessments.some((assessment: any) => assessment.id === assessmentId))
                .map(([assessmentId, score]) => ({ assessmentId, score: Number(score) })),
            );
            const subjectCoefficient = Number(configuredSubject.coefficient);
            weightedSubjectTotal += subjectAverage * subjectCoefficient;
            totalSubjectCoefficient += subjectCoefficient;
          }
          if (totalSubjectCoefficient <= 0) throw new Error('Aucun coefficient de matière valide.');
          avg = weightedSubjectTotal / totalSubjectCoefficient;
        } catch (calculationError: any) {
          throw { status: 409, message: `Calcul impossible pour ${std.firstName} ${std.lastName} : ${calculationError.message}` };
        }
        studentAverages.push({
          studentId: std.id,
          avg: Math.round(avg * 100) / 100,
          totalAbsences: absenceMap.get(std.id) || 0,
        });
      }

      // Sort descending for ranking
      studentAverages.sort((a, b) => b.avg - a.avg);

      // Point 10: Batch fetch all existing report cards for (orgId, classId, termId) in ONE query
      const existingReportCards = await tx
        .select({ id: reportCards.id, studentId: reportCards.studentId })
        .from(reportCards)
        .where(and(
          eq(reportCards.organizationId, orgId),
          eq(reportCards.classId, classId),
          eq(reportCards.termId, termId)
        ));

      const existingReportCardMap = new Map<string, string>();
      for (const rc of existingReportCards) {
        existingReportCardMap.set(rc.studentId, rc.id);
      }

      const classSize = enrolledStudents.length;
      for (let i = 0; i < studentAverages.length; i++) {
        const item = studentAverages[i];
        const rank = i + 1;
        let mention = 'Passable';
        if (item.avg >= 85) mention = 'Excellence';
        else if (item.avg >= 75) mention = 'Très Bien';
        else if (item.avg >= 65) mention = 'Bien';
        else if (item.avg < 50) mention = 'Insuffisant';

        const existingId = existingReportCardMap.get(item.studentId);

        if (existingId) {
          await tx
            .update(reportCards)
            .set({
              average: item.avg,
              rank,
              classSize,
              totalAbsences: item.totalAbsences,
              mention,
              status: 'PUBLISHED',
            })
            .where(and(eq(reportCards.id, existingId), eq(reportCards.organizationId, orgId)));
        } else {
          await tx.insert(reportCards).values({
            id: 'rpc_' + crypto.randomUUID(),
            organizationId: orgId,
            studentId: item.studentId,
            termId,
            classId,
            average: item.avg,
            totalAbsences: item.totalAbsences,
            rank,
            classSize,
            mention,
            status: 'PUBLISHED',
          });
        }
      }

      generatedCount = studentAverages.length;
    });

    await logAudit({
      organizationId: orgId,
      userId: req.user!.id,
      action: 'GENERATE_REPORT_CARDS',
      entity: 'REPORT_CARD',
      entityId: classId,
      details: `Bulletins officiels générés pour la classe ID ${classId} (${generatedCount} élèves calculés).`,
    });

    res.json({ success: true, count: generatedCount });
  } catch (err: any) {
    return sendError(res, err, req, 'GENERATE_REPORT_CARDS');
  }
};

apiRouter.post('/report-cards/generate', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('academic.report_cards.manage'), handleReportCardsGeneration);
apiRouter.post('/bulletins/generate', requireAuth, requireRole(['DIRECTION']), requireOperationalPermission('academic.report_cards.manage'), handleReportCardsGeneration);

// Get Student Report Cards (Strict role-scoped access control)
const handleGetReportCards = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userRole = req.user!.role;
    const orgId = req.user!.organizationId;
    const classId = typeof req.query.classId === 'string' && req.query.classId.trim() ? req.query.classId.trim() : null;
    const termId = typeof req.query.termId === 'string' && req.query.termId.trim() ? req.query.termId.trim() : null;

    let paymentGateStudentIds: string[] = [];
    let rpcConditions = [
      eq(reportCards.organizationId, orgId),
      classId ? eq(reportCards.classId, classId) : sql`1=1`,
      termId ? eq(reportCards.termId, termId) : sql`1=1`,
    ];

    if (userRole === 'DIRECTION') {
      // Direction sees all in tenant
    } else if (userRole === 'PROFESSEUR') {
      const assignedClassIds = await getTeacherAssignedClassIds(req.user!.id, orgId);
      if (assignedClassIds.length === 0) return res.json([]);
      if (classId && !assignedClassIds.includes(classId)) {
        return res.status(403).json({ error: 'Accès non autorisé aux bulletins de cette classe.' });
      }
      rpcConditions.push(inArray(reportCards.classId, assignedClassIds));
    } else if (userRole === 'ELEVE') {
      const student = await getStudentForUser(req.user!.id, orgId);
      if (!student || !['ENROLLED', 'ACTIVE'].includes(student.status)) return res.json([]);
      rpcConditions.push(eq(reportCards.studentId, student.id));
      paymentGateStudentIds = [student.id];
    } else if (userRole === 'PARENT') {
      const childrenIds = await getGuardianChildrenIds(req.user!.id, orgId);
      if (childrenIds.length === 0) return res.json([]);
      const enrolledChildren = await db.select({ id: students.id }).from(students).where(and(
        inArray(students.id, childrenIds),
        eq(students.organizationId, orgId),
        inArray(students.status, ['ENROLLED', 'ACTIVE']),
      ));
      const enrolledChildIds = enrolledChildren.map((child) => child.id);
      if (enrolledChildIds.length === 0) return res.json([]);
      paymentGateStudentIds = enrolledChildIds;
      rpcConditions.push(inArray(reportCards.studentId, enrolledChildIds));
    } else {
      return res.status(403).json({ error: 'Accès non autorisé.' });
    }

    // Non-direction users must never receive draft or unpublished report cards.
    if (userRole !== 'DIRECTION') rpcConditions.push(eq(reportCards.status, 'PUBLISHED'));

// Server-side payment gate: a required installment with any remaining balance blocks report-card delivery.
    if (paymentGateStudentIds.length > 0) {
      const blockedStudents: string[] = [];
      for (const studentId of paymentGateStudentIds) {
        const gateResult: any = await db.execute(sql`
          SELECT COUNT(*)::int AS blocked_count
          FROM student_fee_installments sfi
          INNER JOIN fee_installments fi ON fi.id = sfi.fee_installment_id
          INNER JOIN invoices inv ON inv.id = sfi.invoice_id
          WHERE sfi.organization_id = ${orgId}
            AND sfi.student_id = ${studentId}
            AND fi.is_active = TRUE
            AND fi.is_required_for_report_card = TRUE
            AND (COALESCE(inv.balance, inv.amount)::numeric > 0 OR inv.status <> 'PAID')
        `);
        const gateRows = gateResult.rows || gateResult;
        if (Number(gateRows?.[0]?.blocked_count || 0) > 0) blockedStudents.push(studentId);
      }
      if (blockedStudents.length > 0) {
        return res.status(403).json({
          error: 'Bulletin verrouillé : au moins un versement obligatoire n’est pas intégralement réglé.',
          code: 'REPORT_CARD_PAYMENT_REQUIRED',
        });
      }
    }

    const list = await db
      .select({
        id: reportCards.id,
        organizationId: reportCards.organizationId,
        studentId: reportCards.studentId,
        termId: reportCards.termId,
        classId: reportCards.classId,
        average: reportCards.average,
        totalAbsences: reportCards.totalAbsences,
        rank: reportCards.rank,
        classSize: reportCards.classSize,
        mention: reportCards.mention,
        status: reportCards.status,
        generatedAt: reportCards.generatedAt,
        studentFirstName: students.firstName,
        studentLastName: students.lastName,
        studentMatricule: students.matricule,
        className: classes.name,
        termName: terms.name,
      })
      .from(reportCards)
      .innerJoin(students, and(eq(students.id, reportCards.studentId), eq(students.organizationId, orgId)))
      .innerJoin(classes, and(eq(classes.id, reportCards.classId), eq(classes.organizationId, orgId)))
      .innerJoin(terms, eq(terms.id, reportCards.termId))
      .innerJoin(academicYears, and(eq(academicYears.id, terms.academicYearId), eq(academicYears.organizationId, orgId)))
      .where(and(...rpcConditions))
      .orderBy(desc(reportCards.generatedAt));

    res.json(list);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_REPORT_CARDS');
  }
};

apiRouter.get('/report-cards', requireAuth, requireDirectionPersonnelPermission('academic.report_cards.read'), handleGetReportCards);
apiRouter.get('/bulletins', requireAuth, requireDirectionPersonnelPermission('academic.report_cards.read'), handleGetReportCards);

// Return one complete, role-scoped report card for on-screen and A4 rendering.
apiRouter.get('/report-cards/:id/details', requireAuth, requireDirectionPersonnelPermission('academic.report_cards.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const [card] = await db.select({
      id: reportCards.id, studentId: reportCards.studentId, termId: reportCards.termId,
      classId: reportCards.classId, totalAbsences: reportCards.totalAbsences,
      rank: reportCards.rank, classSize: reportCards.classSize, mention: reportCards.mention,
      status: reportCards.status, generatedAt: reportCards.generatedAt,
      studentFirstName: students.firstName, studentLastName: students.lastName,
      studentMatricule: students.matricule, birthDate: students.birthDate,
      studentStatus: students.status,
      studentAvatarUrl: users.avatarUrl, className: classes.name,
      termName: terms.name, termNumber: terms.termNumber, academicYearId: terms.academicYearId, academicYearName: academicYears.name,
      organizationName: organizations.name, organizationAddress: organizations.address,
      organizationPhone: organizations.phone, organizationEmail: organizations.email,
    }).from(reportCards)
      .innerJoin(organizations, eq(organizations.id, reportCards.organizationId))
      .innerJoin(students, and(eq(students.id, reportCards.studentId), eq(students.organizationId, orgId)))
      .leftJoin(users, and(eq(users.id, students.userId), eq(users.organizationId, orgId)))
      .innerJoin(classes, and(eq(classes.id, reportCards.classId), eq(classes.organizationId, orgId)))
      .innerJoin(terms, eq(terms.id, reportCards.termId))
      .innerJoin(academicYears, and(eq(academicYears.id, terms.academicYearId), eq(academicYears.organizationId, orgId)))
      .where(and(eq(reportCards.id, req.params.id), eq(reportCards.organizationId, orgId))).limit(1);
    if (!card) return res.status(404).json({ error: 'Bulletin introuvable.' });

    const role = req.user!.role;
    if (role === 'PROFESSEUR') {
      const assignedClassIds = await getTeacherAssignedClassIds(req.user!.id, orgId);
      if (!assignedClassIds.includes(card.classId)) return res.status(403).json({ error: 'Accès non autorisé à ce bulletin.' });
    } else if (role === 'ELEVE') {
      const student = await getStudentForUser(req.user!.id, orgId);
      if (!student || !['ENROLLED', 'ACTIVE'].includes(student.status) || student.id !== card.studentId || !['ENROLLED', 'ACTIVE'].includes(card.studentStatus)) {
        return res.status(403).json({ error: 'Accès non autorisé à ce bulletin.' });
      }
    } else if (role === 'PARENT') {
      const childrenIds = await getGuardianChildrenIds(req.user!.id, orgId);
      if (!childrenIds.includes(card.studentId) || card.studentStatus !== 'ENROLLED') {
        return res.status(403).json({ error: 'Accès non autorisé à ce bulletin.' });
      }
    } else if (role !== 'DIRECTION') {
      return res.status(403).json({ error: 'Accès non autorisé à ce bulletin.' });
    }

    if (role !== 'DIRECTION' && card.status !== 'PUBLISHED') {
      return res.status(404).json({ error: 'Bulletin introuvable.' });
    }

    if (role === 'ELEVE' || role === 'PARENT') {
      const gateResult: any = await db.execute(sql`
        SELECT COUNT(*)::int AS blocked_count
        FROM student_fee_installments sfi
        INNER JOIN fee_installments fi ON fi.id = sfi.fee_installment_id
        INNER JOIN invoices inv ON inv.id = sfi.invoice_id
        WHERE sfi.organization_id = ${orgId}
          AND sfi.student_id = ${card.studentId}
          AND fi.is_active = TRUE
          AND fi.is_required_for_report_card = TRUE
          AND (COALESCE(inv.balance, inv.amount)::numeric > 0 OR inv.status <> 'PAID')
      `);
      const gateRows = gateResult.rows || gateResult;
      if (Number(gateRows?.[0]?.blocked_count || 0) > 0) {
        return res.status(403).json({ error: 'Bulletin verrouillé : au moins un versement obligatoire n’est pas intégralement réglé.', code: 'REPORT_CARD_PAYMENT_REQUIRED' });
      }
    }

    // The annual average is shown only on trimester 4 and only when all four
    // trimester report cards exist for this student, class, and academic year.
    let annualAverage: number | null = null;
    let annualTermsCompleted = 0;
    if (Number(card.termNumber) === 4) {
      const annualResults = await db.select({
        termNumber: terms.termNumber,
        average: reportCards.average,
        status: reportCards.status,
      }).from(reportCards)
        .innerJoin(terms, eq(terms.id, reportCards.termId))
        .where(and(
          eq(reportCards.organizationId, orgId),
          eq(reportCards.studentId, card.studentId),
          eq(reportCards.classId, card.classId),
          eq(terms.academicYearId, card.academicYearId),
          inArray(terms.termNumber, [1, 2, 3, 4]),
        ));
      const resultsByTerm = new Map<number, typeof annualResults[number]>();
      for (const result of annualResults) {
        if (!resultsByTerm.has(Number(result.termNumber))) {
          resultsByTerm.set(Number(result.termNumber), result);
        }
      }
      annualTermsCompleted = [1, 2, 3, 4].filter((number) => {
        const result = resultsByTerm.get(number);
        return result && result.status === 'PUBLISHED';
      }).length;
      if (annualResults.length === 4 && annualTermsCompleted === 4) {
        const total = [1, 2, 3, 4].reduce(
          (sum, number) => sum + Number(resultsByTerm.get(number)!.average),
          0,
        );
        annualAverage = Math.round((total / 4) * 100) / 100;
      }
    }

    const evaluations = await db.select({
      id: assessments.id, title: assessments.title, date: assessments.date,
      maxScore: assessments.maxScore, weight: assessments.weight,
      score: grades.score, comment: grades.comment, subjectId: subjects.id,
      subjectName: subjects.name,
      subjectCoefficient: sql<number>`COALESCE(${classSubjects.coefficient}, ${subjects.coefficient})`,
      subjectMaxScore: sql<number>`COALESCE(${classSubjects.maxScore}, 100)`,
    }).from(assessments)
      .innerJoin(subjects, and(eq(subjects.id, assessments.subjectId), eq(subjects.organizationId, orgId)))
      .leftJoin(classSubjects, and(
        eq(classSubjects.organizationId, orgId),
        eq(classSubjects.classId, assessments.classId),
        eq(classSubjects.subjectId, assessments.subjectId),
      ))
      .leftJoin(grades, and(eq(grades.assessmentId, assessments.id), eq(grades.studentId, card.studentId)))
      .where(and(
        eq(assessments.organizationId, orgId),
        eq(assessments.classId, card.classId),
        eq(assessments.termId, card.termId),
        inArray(assessments.status, ['PUBLISHED', 'LOCKED']),
      ))
      .orderBy(asc(subjects.name), asc(assessments.date));

    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    return res.json({
      reportCard: {
        id: card.id, annualAverage,
        annualTermsCompleted, isFinalTerm: Number(card.termNumber) === 4,
        totalAbsences: card.totalAbsences,
        rank: card.rank, classSize: card.classSize, mention: card.mention,
        status: card.status, generatedAt: card.generatedAt,
      },
      student: {
        id: card.studentId, firstName: card.studentFirstName, lastName: card.studentLastName,
        matricule: card.studentMatricule, birthDate: card.birthDate,
        avatarUrl: card.studentAvatarUrl ? `/api/report-cards/${encodeURIComponent(card.id)}/avatar` : '',
      },
      organization: {
        name: card.organizationName, address: card.organizationAddress,
        phone: card.organizationPhone, email: card.organizationEmail,
      },
      className: card.className, termName: card.termName, academicYearName: card.academicYearName,
      evaluations,
    });
  } catch (err: any) {
    return sendError(res, err, req, 'GET_REPORT_CARD_DETAILS');
  }
});



// Serve the student's existing account photo through the report-card permission scope.
apiRouter.get('/report-cards/:id/avatar', requireAuth, requireDirectionPersonnelPermission('academic.report_cards.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const [row] = await db.select({
      studentId: reportCards.studentId, classId: reportCards.classId, status: reportCards.status,
      studentStatus: students.status, avatarUrl: users.avatarUrl,
    }).from(reportCards)
      .innerJoin(students, and(eq(students.id, reportCards.studentId), eq(students.organizationId, orgId)))
      .leftJoin(users, and(eq(users.id, students.userId), eq(users.organizationId, orgId)))
      .where(and(eq(reportCards.id, req.params.id), eq(reportCards.organizationId, orgId))).limit(1);
    if (!row) return res.status(404).end();
    const role = req.user!.role;
    if (role !== 'DIRECTION' && row.status !== 'PUBLISHED') return res.status(404).end();
    let allowed = role === 'DIRECTION';
    if (role === 'PROFESSEUR') {
      const assignedClassIds = await getTeacherAssignedClassIds(req.user!.id, orgId);
      allowed = assignedClassIds.includes(row.classId);
    } else if (role === 'ELEVE') {
      const student = await getStudentForUser(req.user!.id, orgId);
      allowed = Boolean(student && ['ENROLLED', 'ACTIVE'].includes(student.status) && student.id === row.studentId && ['ENROLLED', 'ACTIVE'].includes(row.studentStatus));
    } else if (role === 'PARENT') {
      const childrenIds = await getGuardianChildrenIds(req.user!.id, orgId);
      allowed = childrenIds.includes(row.studentId) && row.studentStatus === 'ENROLLED';
    }
    if (!allowed) return res.status(403).end();
    if (!row.avatarUrl) return res.status(404).end();
    return await sendProfileAvatar(res, row.avatarUrl, orgId);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_REPORT_CARD_AVATAR');
  }
});

apiRouter.get('/finance/installment-context', requireAuth, requireRole(['DIRECTION']), requireFinanceStaffPermission('finance.invoices.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const [academicYearRows, enrolledCountRows, organizationRows, classRows] = await Promise.all([
      db.select({ id: academicYears.id, name: academicYears.name, isCurrent: academicYears.isCurrent })
        .from(academicYears).where(eq(academicYears.organizationId, orgId)),
      db.select({ count: count() }).from(students)
        .where(and(eq(students.organizationId, orgId), inArray(students.status, ['ENROLLED', 'ACTIVE']))),
      db.select({ currency: organizations.currency }).from(organizations)
        .where(eq(organizations.id, orgId)).limit(1),
      db.execute(sql`SELECT c.id, c.name, c.level, c.section, COUNT(st.id)::int AS \"enrolledCount\" FROM classes c LEFT JOIN students st ON st.class_id = c.id AND st.organization_id = c.organization_id AND st.status IN ('ENROLLED', 'ACTIVE') WHERE c.organization_id = ${orgId} GROUP BY c.id ORDER BY c.level, c.name`),
    ]);
    return res.json({
      academicYears: academicYearRows,
      classes: classRows.rows || classRows,
      enrolledStudentsCount: Number(enrolledCountRows[0]?.count || 0),
      currency: organizationRows[0]?.currency || 'HTG',
    });
  } catch (err: any) { return sendError(res, err, req, 'GET_INSTALLMENT_CONTEXT'); }
});

 // Configure an installment and create one invoice for every enrolled student.
apiRouter.get('/finance/installments', requireAuth, requireRole(['DIRECTION', 'COMPTABILITE']), requireFinanceStaffPermission('finance.invoices.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const result: any = await db.execute(sql`
      SELECT fi.id, fi.academic_year_id AS "academicYearId", fi.class_id AS "classId", c.name AS "className", fi.name,
        fi.installment_number AS "installmentNumber", fi.amount, fi.currency,
        fi.due_date AS "dueDate", fi.is_required_for_report_card AS "requiredForReportCard",
        fi.is_active AS "isActive", COUNT(sfi.id)::int AS "assignedStudents"
      FROM fee_installments fi
      INNER JOIN classes c ON c.id = fi.class_id AND c.organization_id = fi.organization_id
      LEFT JOIN student_fee_installments sfi ON sfi.fee_installment_id = fi.id AND sfi.organization_id = fi.organization_id
      WHERE fi.organization_id = ${orgId}
      GROUP BY fi.id, c.name
      ORDER BY fi.academic_year_id DESC, fi.installment_number ASC
    `);
    return res.json(result.rows || result);
  } catch (err: any) { return sendError(res, err, req, 'GET_FEE_INSTALLMENTS'); }
});

apiRouter.post('/finance/installments', requireAuth, requireRole(['DIRECTION']), requireFinanceStaffPermission('finance.invoices.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const input = z.object({
      academicYearId: z.string().min(1),
      classId: z.string().min(1),
      installmentNumber: z.number().int().min(1).max(3),
      amount: z.coerce.number().finite().positive().max(100000000),
      currency: z.enum(['USD', 'HTG']).default('HTG'),
      dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      requiredForReportCard: z.boolean().default(true),
    }).parse(req.body);
    const orgId = req.user!.organizationId;
    if (!orgId) return res.status(403).json({ error: 'Établissement requis.' });
    const [year] = await db.select({ id: academicYears.id, isCurrent: academicYears.isCurrent }).from(academicYears)
      .where(and(eq(academicYears.id, input.academicYearId), eq(academicYears.organizationId, orgId))).limit(1);
    if (!year) return res.status(400).json({ error: 'Année scolaire invalide pour cet établissement.' });
    const [targetClass] = await db.select({ id: classes.id }).from(classes).where(and(eq(classes.id, input.classId), eq(classes.organizationId, orgId))).limit(1);
    if (!targetClass) return res.status(400).json({ error: 'Classe invalide pour cet établissement.' });
    const installmentName = getFeeInstallmentName(input.installmentNumber);
    if (!installmentName) return res.status(400).json({ error: 'Le numéro de versement doit être compris entre 1 et 3.' });
    const [duplicate] = await db.select({ id: feeInstallments.id }).from(feeInstallments).where(and(eq(feeInstallments.organizationId, orgId), eq(feeInstallments.academicYearId, input.academicYearId), eq(feeInstallments.classId, input.classId), eq(feeInstallments.installmentNumber, input.installmentNumber))).limit(1);
    if (duplicate) return res.status(409).json({ error: 'Ce versement est déjà configuré pour cette classe et cette année scolaire.' });
    const amount = input.amount.toFixed(2);
    const installmentId = 'fee_' + crypto.randomUUID();
    const enrolled = year.isCurrent
      ? await db.select({ id: students.id }).from(students)
          .where(and(eq(students.organizationId, orgId), eq(students.classId, input.classId), inArray(students.status, ['ENROLLED', 'ACTIVE'])))
      : [];
    let assigned = 0;
    await db.transaction(async (tx: any) => {
      await tx.execute(sql`
        INSERT INTO fee_installments
          (id, organization_id, academic_year_id, class_id, name, installment_number, amount, currency, due_date, is_required_for_report_card, is_active, created_by)
        VALUES
          (${installmentId}, ${orgId}, ${input.academicYearId}, ${input.classId}, ${installmentName}, ${input.installmentNumber}, ${amount}, ${input.currency}, ${input.dueDate}, ${input.requiredForReportCard}, TRUE, ${req.user!.id})
      `);
      for (const student of enrolled) {
        const invoiceId = 'inv_' + crypto.randomUUID();
        await tx.execute(sql`
          INSERT INTO invoices (id, organization_id, student_id, title, amount, balance, due_date, status, currency)
          VALUES (${invoiceId}, ${orgId}, ${student.id}, ${installmentName}, ${amount}, ${amount}, ${input.dueDate}, 'PENDING', ${input.currency})
        `);
        await tx.execute(sql`
          INSERT INTO student_fee_installments (id, organization_id, student_id, fee_installment_id, invoice_id)
          VALUES (${'sfi_' + crypto.randomUUID()}, ${orgId}, ${student.id}, ${installmentId}, ${invoiceId})
        `);
        assigned++;
      }
    });
    await logAudit({
      organizationId: orgId, userId: req.user!.id, action: 'CREATE_FEE_INSTALLMENT',
      entity: 'FEE_INSTALLMENT', entityId: installmentId,
      details: installmentName + ' configuré pour la classe ' + input.classId + ' (' + amount + ' ' + input.currency + '), factures créées pour ' + assigned + ' élèves.',
    });
    return res.status(201).json({ success: true, installmentId, classId: input.classId, installmentName, assignedStudents: assigned, amount, currency: input.currency });
  } catch (err: any) { return sendError(res, err, req, 'CREATE_FEE_INSTALLMENT'); }
});

// Update a class/year installment without rewriting completed payment history.
apiRouter.put('/finance/installments/:id', requireAuth, requireRole(['DIRECTION']), requireFinanceStaffPermission('finance.invoices.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const input = z.object({
      amount: z.coerce.number().finite().positive().max(100000000),
      dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      requiredForReportCard: z.boolean(),
    }).parse(req.body);
    const orgId = req.user!.organizationId;
    const installmentId = req.params.id;
    const [plan] = await db.select({ id: feeInstallments.id, name: feeInstallments.name, classId: feeInstallments.classId, academicYearId: feeInstallments.academicYearId, academicYearIsCurrent: academicYears.isCurrent })
      .from(feeInstallments).innerJoin(academicYears, and(eq(academicYears.id, feeInstallments.academicYearId), eq(academicYears.organizationId, feeInstallments.organizationId))).where(and(eq(feeInstallments.id, installmentId), eq(feeInstallments.organizationId, orgId))).limit(1);
    if (!plan || !plan.classId) return res.status(404).json({ error: 'Versement de classe introuvable.' });
    const nextAmount = input.amount.toFixed(2);
    await db.transaction(async (tx: any) => {
      const linkedResult: any = plan.academicYearIsCurrent ? await tx.execute(sql`
        SELECT i.id, i.amount, i.balance, i.status
        FROM student_fee_installments sfi
        INNER JOIN invoices i ON i.id = sfi.invoice_id AND i.organization_id = sfi.organization_id
        WHERE sfi.organization_id = ${orgId} AND sfi.fee_installment_id = ${installmentId}
        FOR UPDATE OF i
      `) : { rows: [] };
      const linked = linkedResult.rows || linkedResult;
      const adjustments = linked.map((invoice: any) => ({ invoice, adjustment: calculateInvoiceAmountAdjustment(Number(invoice.amount), Number(invoice.balance), input.amount) }));
      await tx.execute(sql`
        UPDATE fee_installments SET amount = ${nextAmount}, due_date = ${input.dueDate},
          is_required_for_report_card = ${input.requiredForReportCard}
        WHERE id = ${installmentId} AND organization_id = ${orgId}
      `);
      for (const { invoice, adjustment } of adjustments) {
        if (!adjustment) continue;
        await tx.execute(sql`
          UPDATE invoices SET amount = ${adjustment.amount}, balance = ${adjustment.balance},
            due_date = ${input.dueDate}, status = ${adjustment.status}
          WHERE id = ${invoice.id} AND organization_id = ${orgId}
        `);
      }
    });
    await logAudit({ organizationId: orgId, userId: req.user!.id, action: 'UPDATE_FEE_INSTALLMENT', entity: 'FEE_INSTALLMENT', entityId: installmentId, details: `Montant du ${plan.name} ajusté à ${nextAmount}. Les encaissements déjà réalisés sont conservés.` });
    return res.json({ success: true, amount: nextAmount, preservedPayments: true });
  } catch (err: any) {
    if (err?.message?.includes('inférieur au montant déjà encaissé')) return res.status(409).json({ error: err.message });
    return sendError(res, err, req, 'UPDATE_FEE_INSTALLMENT');
  }
});

// ============================================================
// 4. CASH FINANCE: CASH REGISTERS, INVOICES, PAYMENTS & DOUBLE-ENTRY
// ============================================================

// Get Cash Registers (Direction only)
apiRouter.get('/finance/registers', requireAuth, requireRole(['DIRECTION', 'COMPTABILITE']), requireFinanceStaffPermission('finance.cash.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const registers = await db
      .select()
      .from(cashRegisters)
      .where(eq(cashRegisters.organizationId, req.user!.organizationId));
    res.json(registers);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_REGISTERS');
  }
});

// List cash sessions for the authenticated establishment only.
apiRouter.get('/finance/sessions', requireAuth, requireRole(['DIRECTION', 'COMPTABILITE']), requireFinanceStaffPermission('finance.cash.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rows = await db.select({
      id: cashSessions.id,
      cashRegisterId: cashSessions.cashRegisterId,
      registerName: cashRegisters.name,
      registerCurrency: cashRegisters.currency,
      cashierId: cashSessions.cashierId,
      openingBalance: cashSessions.openingBalance,
      theoreticalBalance: cashSessions.theoreticalBalance,
      actualBalance: cashSessions.actualBalance,
      variance: cashSessions.variance,
      status: cashSessions.status,
      openedAt: cashSessions.openedAt,
      closedAt: cashSessions.closedAt,
    }).from(cashSessions)
      .innerJoin(cashRegisters, eq(cashRegisters.id, cashSessions.cashRegisterId))
      .where(eq(cashRegisters.organizationId, req.user!.organizationId))
      .orderBy(desc(cashSessions.openedAt))
      .limit(100);
    return res.json(rows);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_CASH_SESSIONS');
  }
});

// Open one cash session per register. The row lock serializes concurrent opening attempts;
// the partial unique index is the final database-level guard.
apiRouter.post('/finance/registers/open', requireAuth, requireRole(['DIRECTION', 'COMPTABILITE']), requireFinanceStaffPermission('finance.cash.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { cashRegisterId, openingBalance } = req.body;
    if (typeof cashRegisterId !== 'string' || !cashRegisterId.trim()) {
      return res.status(400).json({ error: 'Caisse requise.' });
    }

    const orgId = req.user!.organizationId;
    const openAmt = typeof openingBalance === 'number' || typeof openingBalance === 'string'
      ? Number(openingBalance)
      : Number.NaN;
    if (!Number.isFinite(openAmt) || openAmt < 0 || openAmt > 9999999999.99) {
      return res.status(400).json({ error: 'Montant d’ouverture invalide.' });
    }

    const sessionId = 'cs_' + crypto.randomUUID();
    await db.transaction(async (tx: any) => {
      const [register] = await tx.select()
        .from(cashRegisters)
        .where(and(eq(cashRegisters.id, cashRegisterId), eq(cashRegisters.organizationId, orgId)))
        .for('update')
        .limit(1);

      if (!register) {
        throw { status: 404, message: 'Caisse introuvable ou non autorisée dans cet établissement.' };
      }
      if (register.isOpen) {
        throw { status: 409, message: 'Cette caisse possède déjà une session ouverte.' };
      }

      const [existingOpenSession] = await tx.select({ id: cashSessions.id })
        .from(cashSessions)
        .where(and(eq(cashSessions.cashRegisterId, cashRegisterId), eq(cashSessions.status, 'OPEN')))
        .limit(1);
      if (existingOpenSession) {
        throw { status: 409, message: 'Une session ouverte existe déjà pour cette caisse. Vérifiez son état avant de continuer.' };
      }

      await tx.insert(cashSessions).values({
        id: sessionId,
        cashRegisterId,
        cashierId: req.user!.id,
        openingBalance: openAmt.toFixed(2),
        theoreticalBalance: openAmt.toFixed(2),
        status: 'OPEN',
      });

      const [updatedRegister] = await tx.update(cashRegisters)
        .set({ isOpen: true, currentBalance: openAmt.toFixed(2) })
        .where(and(eq(cashRegisters.id, cashRegisterId), eq(cashRegisters.organizationId, orgId), eq(cashRegisters.isOpen, false)))
        .returning({ id: cashRegisters.id });
      if (!updatedRegister) {
        throw { status: 409, message: 'La caisse a été ouverte par une autre opération. Actualisez la page.' };
      }
    });

    await logAudit({
      organizationId: orgId,
      userId: req.user!.id,
      action: 'OPEN_CASH_SESSION',
      entity: 'CASH_SESSION',
      entityId: sessionId,
      details: `Ouverture de caisse avec solde initial de ${openAmt.toFixed(2)}`,
    });

    return res.status(201).json({ sessionId, openingBalance: openAmt.toFixed(2), status: 'OPEN' });
  } catch (err: any) {
    return sendError(res, err, req, 'OPEN_CASH_SESSION');
  }
});

// Close Cash Session & Count Variance (Direction only)
apiRouter.post('/finance/sessions/:id/close', requireAuth, requireRole(['DIRECTION', 'COMPTABILITE']), requireFinanceStaffPermission('finance.cash.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const sessionId = req.params.id;
    const { actualBalance } = req.body;
    if (actualBalance === undefined) return res.status(400).json({ error: 'Montant physique compté requis.' });

    const actualAmt = parseFloat(actualBalance);
    if (isNaN(actualAmt) || actualAmt < 0) {
      return res.status(400).json({ error: 'Montant physique invalide.' });
    }

    const orgId = req.user!.organizationId;
    let varianceStr = '0.00';

    await db.transaction(async (tx: any) => {
      // Load session with tenant ID
      const sessionList = await tx
        .select()
        .from(cashSessions)
        .innerJoin(cashRegisters, eq(cashRegisters.id, cashSessions.cashRegisterId))
        .where(and(eq(cashSessions.id, sessionId), eq(cashRegisters.organizationId, orgId)))
        .for('update').limit(1);

      if (sessionList.length === 0) {
        throw { status: 404, message: 'Session de caisse introuvable ou non autorisée dans cet établissement.' };
      }

      const session = sessionList[0].cash_sessions;
      const register = sessionList[0].cash_registers;

      if (session.status === 'CLOSED') {
        throw { status: 400, message: 'Cette session de caisse est déjà clôturée.' };
      }

      const theoretical = parseFloat(session.theoreticalBalance);
      const variance = actualAmt - theoretical;
      varianceStr = variance.toFixed(2);

      await tx
        .update(cashSessions)
        .set({
          actualBalance: actualAmt.toFixed(2),
          variance: varianceStr,
          status: 'CLOSED',
          closedAt: new Date(),
        })
        .where(and(eq(cashSessions.id, sessionId), eq(cashSessions.status, 'OPEN')));

      await tx
        .update(cashRegisters)
        .set({ isOpen: false })
        .where(and(eq(cashRegisters.id, register.id), eq(cashRegisters.organizationId, orgId)));
    });

    await logAudit({
      organizationId: orgId,
      userId: req.user!.id,
      action: 'CLOSE_CASH_SESSION',
      entity: 'CASH_SESSION',
      entityId: sessionId,
      details: `Clôture de caisse. Réel: ${actualAmt.toFixed(2)} HTG, Écart: ${varianceStr} HTG`,
    });

    res.json({ success: true, variance: varianceStr });
  } catch (err: any) {
    return sendError(res, err, req, 'CLOSE_CASH_SESSION');
  }
});

// Get Invoices (Strict role-scoped access control)
apiRouter.get('/finance/invoices', requireAuth, requireFinanceStaffPermission('finance.invoices.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userRole = req.user!.role;
    const orgId = req.user!.organizationId;

    if (userRole === 'PROFESSEUR') {
      return res.status(403).json({ error: 'Accès refusé. Les enseignants ne sont pas autorisés à consulter les finances.' });
    }

    const requestedStudentId = typeof req.query.studentId === 'string' && req.query.studentId.trim() ? req.query.studentId.trim() : undefined;
    if (requestedStudentId) {
      const hasAccess = await requireFinanceAccess(req.user!, requestedStudentId);
      if (!hasAccess) {
        return res.status(403).json({ error: 'Accès non autorisé aux finances de cet élève.' });
      }
    }

    let invoiceConditions = [eq(invoices.organizationId, orgId)];

    if (userRole === 'DIRECTION' || userRole === 'COMPTABILITE') {
      if (requestedStudentId) {
        invoiceConditions.push(eq(invoices.studentId, requestedStudentId));
      }
    } else if (userRole === 'ELEVE') {
      const student = await getStudentForUser(req.user!.id, orgId);
      if (!student) return res.json([]);
      if (requestedStudentId && requestedStudentId !== student.id) {
        return res.status(403).json({ error: 'Accès non autorisé aux finances d’un autre élève.' });
      }
      invoiceConditions.push(eq(invoices.studentId, student.id));
    } else if (userRole === 'PARENT') {
      const childrenIds = await getGuardianChildrenIds(req.user!.id, orgId);
      if (childrenIds.length === 0) return res.json([]);
      if (requestedStudentId) {
        if (!childrenIds.includes(requestedStudentId)) {
          return res.status(403).json({ error: 'Accès non autorisé aux finances de cet élève.' });
        }
        invoiceConditions.push(eq(invoices.studentId, requestedStudentId));
      } else {
        invoiceConditions.push(inArray(invoices.studentId, childrenIds));
      }
    } else {
      return res.status(403).json({ error: 'Accès non autorisé.' });
    }

    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 50));
    const offset = (page - 1) * limit;
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    if (statusFilter) {
      invoiceConditions.push(eq(invoices.status, statusFilter));
    }
    if (search) {
      invoiceConditions.push(
        sql`(lower(${invoices.title}) LIKE ${'%' + search + '%'} OR lower(${students.firstName}) LIKE ${'%' + search + '%'} OR lower(${students.lastName}) LIKE ${'%' + search + '%'})`
      );
    }

    const [countResult, list] = await Promise.all([
      db
        .select({ count: count() })
        .from(invoices)
        .innerJoin(students, and(eq(students.id, invoices.studentId), eq(students.organizationId, orgId)))
        .where(and(...invoiceConditions)),
      db
        .select({
          id: invoices.id,
          organizationId: invoices.organizationId,
          studentId: invoices.studentId,
          title: invoices.title,
          amount: invoices.amount,
          balance: invoices.balance,
          currency: invoices.currency,
          dueDate: invoices.dueDate,
          status: invoices.status,
          createdAt: invoices.createdAt,
          studentFirstName: students.firstName,
          studentLastName: students.lastName,
          studentMatricule: students.matricule,
          className: classes.name,
        })
        .from(invoices)
        .innerJoin(students, and(eq(students.id, invoices.studentId), eq(students.organizationId, orgId)))
        .leftJoin(classes, and(eq(classes.id, students.classId), eq(classes.organizationId, orgId)))
        .where(and(...invoiceConditions))
        .orderBy(desc(invoices.createdAt))
        .limit(limit)
        .offset(offset),
    ]);

    const total = Number(countResult[0]?.count || 0);
    const totalPages = Math.ceil(total / limit);

    res.setHeader('X-Total-Count', total);
    res.setHeader('X-Page', page);
    res.setHeader('X-Limit', limit);
    res.setHeader('X-Total-Pages', totalPages);

    if (req.query.paginated === 'true' || req.query.page !== undefined) {
      return res.json({
        data: list,
        pagination: { total, page, limit, totalPages, hasMore: page * limit < total },
      });
    }

    res.json(list);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_INVOICES');
  }
});

// Create Invoice (Direction only)
apiRouter.post('/finance/invoices', requireAuth, requireRole(['DIRECTION', 'COMPTABILITE']), requireFinanceStaffPermission('finance.invoices.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { studentId, title, amount, dueDate } = invoiceCreateSchema.parse(req.body);
    const orgId = req.user!.organizationId;

    // Strict tenant verification: student must belong to current organization
    const studentCheck = await db
      .select({ id: students.id })
      .from(students)
      .where(and(eq(students.id, studentId), eq(students.organizationId, orgId)))
      .limit(1);

    if (studentCheck.length === 0) {
      return res.status(400).json({ error: 'Élève introuvable ou n’appartient pas à votre établissement.' });
    }

    const amt = typeof amount === 'number' ? amount : parseFloat(amount);
    const invoiceId = 'inv_' + crypto.randomUUID();

    await db.insert(invoices).values({
      id: invoiceId,
      organizationId: orgId,
      studentId,
      title,
      amount: amt.toFixed(2),
      balance: amt.toFixed(2),
      dueDate,
      status: 'PENDING',
    });

    await logAudit({
      organizationId: orgId,
      userId: req.user!.id,
      action: 'CREATE_INVOICE',
      entity: 'INVOICE',
      entityId: invoiceId,
      details: `Facture de ${amt.toFixed(2)} HTG émise pour l’élève ID ${studentId} (${title})`,
    });

    res.status(201).json({ id: invoiceId, title, amount: amt.toFixed(2), balance: amt.toFixed(2) });
  } catch (err: any) {
    return sendError(res, err, req, 'CREATE_INVOICE');
  }
});

// Process Cash Payment & Generate Strict Official Receipt + Double-Entry Journal (With Idempotency Key)
apiRouter.post('/finance/payments', requireAuth, requireRole(['DIRECTION', 'COMPTABILITE']), requireFinanceStaffPermission('finance.payments.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { invoiceId, amountReceived, cashSessionId, payerName } = paymentCreateSchema.parse(req.body);
    const idempotencyKey = ((req.headers['idempotency-key'] as string) || req.body?.idempotencyKey || '').trim();
    const orgId = req.user!.organizationId;
    const amt = typeof amountReceived === 'number' ? amountReceived : parseFloat(amountReceived);

    let responsePayload: any = null;

    // BEGIN ATOMIC TRANSACTION
    await db.transaction(async (tx: any) => {
      // 1. Idempotency Check: if idempotency key provided, check if already processed
      if (idempotencyKey) {
        const existingKeyRows = await tx.execute(
          sql`SELECT id, response_body, status_code FROM idempotency_keys WHERE organization_id = ${orgId} AND key = ${idempotencyKey} LIMIT 1`
        );
        const existingKeys = existingKeyRows.rows || existingKeyRows;
        if (existingKeys && existingKeys.length > 0) {
          responsePayload = {
            isIdempotentReplay: true,
            statusCode: existingKeys[0].status_code,
            body: JSON.parse(existingKeys[0].response_body),
          };
          return;
        }
      }

      // 2. Lock invoice row FOR UPDATE
      const invRows = await tx.execute(
        sql`SELECT id, organization_id, student_id, title, amount, balance, status, COALESCE(currency, 'HTG') AS currency FROM invoices WHERE id = ${invoiceId} AND organization_id = ${orgId} FOR UPDATE`
      );
      const invoicesFound = invRows.rows || invRows;
      if (!invoicesFound || invoicesFound.length === 0) {
        throw { status: 404, message: 'Facture introuvable dans votre établissement.' };
      }

      // Re-check idempotency key after acquiring row lock (handles concurrent race)
      if (idempotencyKey) {
        const recheckRows = await tx.execute(
          sql`SELECT id, response_body, status_code FROM idempotency_keys WHERE organization_id = ${orgId} AND key = ${idempotencyKey} LIMIT 1`
        );
        const recheckKeys = recheckRows.rows || recheckRows;
        if (recheckKeys && recheckKeys.length > 0) {
          responsePayload = {
            isIdempotentReplay: true,
            statusCode: recheckKeys[0].status_code,
            body: JSON.parse(recheckKeys[0].response_body),
          };
          return;
        }
      }

      const invoice = invoicesFound[0];
      const currentBalanceCents = Math.round(Number(invoice.balance) * 100);
      const amountReceivedCents = Math.round(Number(amt) * 100);
      if (!Number.isFinite(currentBalanceCents) || !Number.isFinite(amountReceivedCents) || amountReceivedCents <= 0) {
        throw { status: 400, message: 'Montant reçu ou solde de facture invalide.' };
      }
      const currentBalance = currentBalanceCents / 100;

      // Verify student belongs to tenant
      const stdRows = await tx.execute(
        sql`SELECT s.id, s.organization_id, s.first_name, s.last_name, s.matricule, c.name as class_name FROM students s LEFT JOIN classes c ON c.id = s.class_id WHERE s.id = ${invoice.student_id} AND s.organization_id = ${orgId} LIMIT 1`
      );
      const studentsFound = stdRows.rows || stdRows;
      if (!studentsFound || studentsFound.length === 0) {
        throw { status: 400, message: 'Élève associé à la facture introuvable ou d’un autre établissement.' };
      }
      const student = studentsFound[0];

      // 3. Verify amount received
      if (amountReceivedCents > currentBalanceCents) {
        throw {
          status: 400,
          message: `Le montant reçu (${amt.toFixed(2)} ${invoice.currency || 'HTG'}) excède le solde restant de la facture (${currentBalance.toFixed(2)} ${invoice.currency || 'HTG'}).`,
        };
      }

      // 4. Verify Cash Session and Register if cashSessionId provided
      if (cashSessionId) {
        const sessRows = await tx.execute(
          sql`SELECT s.id, s.cash_register_id, s.status, s.theoretical_balance, r.organization_id, r.currency AS register_currency FROM cash_sessions s INNER JOIN cash_registers r ON r.id = s.cash_register_id WHERE s.id = ${cashSessionId} AND r.organization_id = ${orgId} LIMIT 1 FOR UPDATE OF s, r`
        );
        const sessionsFound = sessRows.rows || sessRows;
        if (!sessionsFound || sessionsFound.length === 0) {
          throw { status: 400, message: 'Session de caisse introuvable ou d’un autre établissement.' };
        }
        if (sessionsFound[0].status !== 'OPEN') {
          throw { status: 400, message: 'La session de caisse spécifiée est clôturée.' };
        }
        if ((sessionsFound[0].register_currency || 'HTG') !== (invoice.currency || 'HTG')) {
          throw { status: 409, message: 'La devise de la facture ne correspond pas à celle de la caisse. Utilisez une caisse configurée dans la même devise.' };
        }
      }

      const newBalanceCents = currentBalanceCents - amountReceivedCents;
      const newBalance = newBalanceCents / 100;
      const newStatus = newBalanceCents === 0 ? 'PAID' : 'PARTIAL';
      const currentYear = new Date().getFullYear();

      const paymentId = 'pay_' + crypto.randomUUID();
      const receiptId = 'rcpt_' + crypto.randomUUID();

      // 5. Generate Safe Sequential Receipt Number (with global collision avoidance)
      let nextNum = await getNextSequenceNumber(tx, orgId, 'RECEIPT');
      let receiptNumber = `REC-${currentYear}-${String(nextNum).padStart(6, '0')}`;
      let existingReceipt = await tx.select({ id: receipts.id }).from(receipts).where(eq(receipts.receiptNumber, receiptNumber)).limit(1);
      while (existingReceipt.length > 0) {
        nextNum = await getNextSequenceNumber(tx, orgId, 'RECEIPT');
        receiptNumber = `REC-${currentYear}-${String(nextNum).padStart(6, '0')}`;
        existingReceipt = await tx.select({ id: receipts.id }).from(receipts).where(eq(receipts.receiptNumber, receiptNumber)).limit(1);
      }

      // 6. Insert Payment (strictly CASH)
      await tx.insert(payments).values({
        id: paymentId,
        organizationId: orgId,
        invoiceId,
        studentId: invoice.student_id,
        cashSessionId: cashSessionId || null,
        cashierId: req.user!.id,
        payerName,
        amountReceived: (amountReceivedCents / 100).toFixed(2),
        currency: invoice.currency || 'HTG',
        paymentMethod: 'CASH',
        receiptNumber,
      });

      // 7. Insert Receipt
      await tx.insert(receipts).values({
        id: receiptId,
        paymentId,
        receiptNumber,
        studentName: `${student.first_name} ${student.last_name}`,
        studentMatricule: student.matricule,
        className: student.class_name || 'Non assigné',
        amount: (amountReceivedCents / 100).toFixed(2),
        currency: invoice.currency || 'HTG',
        cashierName: req.user!.fullName,
        payerName,
        invoiceTitle: invoice.title,
        balanceRemaining: newBalance.toFixed(2),
      });

      // 8. Update Invoice Balance
      await tx
        .update(invoices)
        .set({ balance: newBalance.toFixed(2), status: newStatus })
        .where(and(eq(invoices.id, invoiceId), eq(invoices.organizationId, orgId)));

      // 9. Update Cash Register & Session theoretical balance
      if (cashSessionId) {
        const sess = await tx.select({
          id: cashSessions.id,
          theoreticalBalance: cashSessions.theoreticalBalance,
          cashRegisterId: cashSessions.cashRegisterId,
        }).from(cashSessions)
          .innerJoin(cashRegisters, eq(cashRegisters.id, cashSessions.cashRegisterId))
          .where(and(eq(cashSessions.id, cashSessionId), eq(cashRegisters.organizationId, orgId), eq(cashSessions.status, 'OPEN')))
          .limit(1);
        if (sess.length > 0) {
          const curTheor = parseFloat(sess[0].theoreticalBalance);
          await tx
            .update(cashSessions)
            .set({ theoreticalBalance: (curTheor + amt).toFixed(2) })
            .where(and(eq(cashSessions.id, cashSessionId), eq(cashSessions.cashRegisterId, sess[0].cashRegisterId), eq(cashSessions.status, 'OPEN')));

          const reg = await tx.select().from(cashRegisters).where(and(eq(cashRegisters.id, sess[0].cashRegisterId), eq(cashRegisters.organizationId, orgId))).limit(1);
          if (reg.length > 0) {
            const curRegBal = parseFloat(reg[0].currentBalance);
            await tx
              .update(cashRegisters)
              .set({ currentBalance: (curRegBal + amt).toFixed(2) })
              .where(and(eq(cashRegisters.id, reg[0].id), eq(cashRegisters.organizationId, orgId)));
          }
        }
      }

      // 10. Double-Entry Accounting
      const cashAcc = await tx.select().from(accounts).where(and(eq(accounts.organizationId, orgId), eq(accounts.code, '531'))).limit(1);
      const revAcc = await tx.select().from(accounts).where(and(eq(accounts.organizationId, orgId), eq(accounts.code, '706'))).limit(1);

      if (cashAcc.length > 0 && revAcc.length > 0) {
        const entrySeq = await getNextSequenceNumber(tx, orgId, 'JOURNAL');
        const entryNum = `ECR-${currentYear}-${String(entrySeq).padStart(6, '0')}`;
        const entryId = 'je_' + crypto.randomUUID();

        await tx.insert(journalEntries).values({
          id: entryId,
          organizationId: orgId,
          entryNumber: entryNum,
          date: new Date().toISOString().split('T')[0],
          description: `Encaissement espèces scolarité ${student.first_name} ${student.last_name} (${receiptNumber})`,
          reference: receiptNumber,
        });

        await tx.insert(journalLines).values([
          { id: 'jl_' + crypto.randomUUID(), journalEntryId: entryId, accountId: cashAcc[0].id, debit: amt.toFixed(2), credit: '0.00' },
          { id: 'jl_' + crypto.randomUUID(), journalEntryId: entryId, accountId: revAcc[0].id, debit: '0.00', credit: amt.toFixed(2) },
        ]);
      }

      const responseData = {
        success: true,
        paymentId,
        receiptNumber,
        amountReceived: amt.toFixed(2),
        balanceRemaining: newBalance.toFixed(2),
        status: newStatus,
      };

      // 11. Save idempotent response with collision catch
      if (idempotencyKey) {
        try {
          await tx.insert(idempotencyKeys).values({
            id: 'ik_' + crypto.randomUUID(),
            organizationId: orgId,
            key: idempotencyKey,
            responseBody: JSON.stringify(responseData),
            statusCode: 201,
          });
        } catch (idemErr: any) {
          // If unique constraint collision occurs, re-fetch the stored payload
          const collisionRows = await tx.execute(
            sql`SELECT response_body, status_code FROM idempotency_keys WHERE organization_id = ${orgId} AND key = ${idempotencyKey} LIMIT 1`
          );
          const collisions = collisionRows.rows || collisionRows;
          if (collisions && collisions.length > 0) {
            responsePayload = {
              isIdempotentReplay: true,
              statusCode: collisions[0].status_code,
              body: JSON.parse(collisions[0].response_body),
            };
            return;
          }
          throw idemErr;
        }
      }

      responsePayload = {
        isIdempotentReplay: false,
        statusCode: 201,
        body: responseData,
      };
    });

    if (responsePayload.isIdempotentReplay) {
      return res.status(responsePayload.statusCode).json(responsePayload.body);
    }

    await logAudit({
      organizationId: orgId,
      userId: req.user!.id,
      action: 'PROCESS_CASH_PAYMENT',
      entity: 'PAYMENT',
      entityId: responsePayload.body.paymentId,
      details: `Paiement en espèces enregistré: ${amt.toFixed(2)} HTG (Quittance ${responsePayload.body.receiptNumber}) pour facture ${invoiceId}`,
    });

    res.status(201).json(responsePayload.body);
  } catch (err: any) {
    return sendError(res, err, req, 'PROCESS_PAYMENT');
  }
});

// List immutable cash refunds for the current establishment.
apiRouter.get('/finance/refunds', requireAuth, requireRole(['DIRECTION', 'COMPTABILITE']), requireFinanceStaffPermission('finance.cash.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || '100'), 10) || 100));
    const offset = (page - 1) * limit;
    const organizationId = req.user!.organizationId;
    const conditions = eq(paymentRefunds.organizationId, organizationId);
    const [countResult, rows] = await Promise.all([
      db.select({ count: count() }).from(paymentRefunds).where(conditions),
      db.select({
        id: paymentRefunds.id,
        refundNumber: paymentRefunds.refundNumber,
        paymentId: paymentRefunds.paymentId,
        invoiceId: paymentRefunds.invoiceId,
        amount: paymentRefunds.amount,
        currency: paymentRefunds.currency,
        reason: paymentRefunds.reason,
        cashierId: paymentRefunds.cashierId,
        cashSessionId: paymentRefunds.cashSessionId,
        originalJournalEntryId: paymentRefunds.originalJournalEntryId,
        reversalJournalEntryId: paymentRefunds.reversalJournalEntryId,
        createdAt: paymentRefunds.createdAt,
        receiptNumber: payments.receiptNumber,
      }).from(paymentRefunds)
        .innerJoin(payments, and(eq(payments.id, paymentRefunds.paymentId), eq(payments.organizationId, organizationId)))
        .where(conditions)
        .orderBy(desc(paymentRefunds.createdAt))
        .limit(limit)
        .offset(offset),
    ]);
    const total = Number(countResult[0]?.count || 0);
    if (req.query.paginated === 'true' || req.query.page !== undefined) {
      return res.json({ data: rows, pagination: { total, page, limit, totalPages: Math.ceil(total / limit), hasMore: page * limit < total } });
    }
    return res.json(rows);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_FINANCE_REFUNDS');
  }
});

// Execute a cash refund as a compensating transaction. The original payment and receipt are never edited or deleted.
apiRouter.post('/finance/payments/:id/refund', requireAuth, requireRole(['DIRECTION', 'COMPTABILITE']), requireFinanceStaffPermission('finance.payments.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const paymentId = req.params.id;
    const amountValue = req.body?.amount;
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    const cashSessionId = typeof req.body?.cashSessionId === 'string' ? req.body.cashSessionId.trim() : '';
    const idempotencyKey = ((req.headers['idempotency-key'] as string) || req.body?.idempotencyKey || '').trim();
    const amount = typeof amountValue === 'number' || typeof amountValue === 'string' ? Number(amountValue) : Number.NaN;
    if (!Number.isFinite(amount) || amount <= 0 || amount > 9999999999.99 || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) return res.status(400).json({ error: 'Montant du remboursement invalide. Deux décimales au maximum sont autorisées.' });
    if (!reason || reason.length > 500) return res.status(400).json({ error: 'Un motif précis de 1 à 500 caractères est requis.' });
    if (!cashSessionId) return res.status(400).json({ error: 'Une session de caisse ouverte est obligatoire pour enregistrer la sortie d’espèces.' });
    if (idempotencyKey.length > 200) return res.status(400).json({ error: 'Clé idempotente trop longue.' });

    const orgId = req.user!.organizationId;
    const refundId = 'refund_' + crypto.randomUUID();
    let result: any = null;

    await db.transaction(async (tx: any) => {
      if (idempotencyKey) {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${orgId + ':' + idempotencyKey}))`);
        const replay = await tx.execute(sql`SELECT id, refund_number, payment_id, amount, currency, reversal_journal_entry_id, created_at FROM payment_refunds WHERE organization_id = ${orgId} AND idempotency_key = ${idempotencyKey} LIMIT 1`);
        const replayRows = replay.rows || replay;
        if (replayRows.length) {
          if (replayRows[0].payment_id !== paymentId) throw { status: 409, message: 'Cette clé idempotente est déjà utilisée pour un autre paiement.' };
          result = { replay: true, refund: { id: replayRows[0].id, paymentId: replayRows[0].payment_id, refundNumber: replayRows[0].refund_number, amount: replayRows[0].amount, currency: replayRows[0].currency, reversalJournalEntryId: replayRows[0].reversal_journal_entry_id, createdAt: replayRows[0].created_at } };
          return;
        }
      }

      const paymentResult = await tx.execute(sql`SELECT id, invoice_id, student_id, amount_received, currency, payment_method, receipt_number FROM payments WHERE id = ${paymentId} AND organization_id = ${orgId} FOR UPDATE`);
      const paymentRows = paymentResult.rows || paymentResult;
      if (!paymentRows.length) throw { status: 404, message: 'Paiement introuvable dans votre établissement.' };
      const payment = paymentRows[0];
      if (payment.payment_method !== 'CASH') throw { status: 409, message: 'Seuls les paiements en espèces peuvent être remboursés par ce flux.' };

      if (idempotencyKey) {
        const replay = await tx.execute(sql`SELECT id, refund_number, payment_id, amount, currency, reversal_journal_entry_id, created_at FROM payment_refunds WHERE organization_id = ${orgId} AND idempotency_key = ${idempotencyKey} LIMIT 1`);
        const replayRows = replay.rows || replay;
        if (replayRows.length) {
          if (replayRows[0].payment_id !== paymentId) throw { status: 409, message: 'Cette clé idempotente est déjà utilisée pour un autre paiement.' };
          result = { replay: true, refund: { id: replayRows[0].id, paymentId: replayRows[0].payment_id, refundNumber: replayRows[0].refund_number, amount: replayRows[0].amount, currency: replayRows[0].currency, reversalJournalEntryId: replayRows[0].reversal_journal_entry_id, createdAt: replayRows[0].created_at } };
          return;
        }
      }

      const invoiceResult = await tx.execute(sql`SELECT id, amount, balance, currency FROM invoices WHERE id = ${payment.invoice_id} AND organization_id = ${orgId} FOR UPDATE`);
      const invoiceRows = invoiceResult.rows || invoiceResult;
      if (!invoiceRows.length) throw { status: 409, message: 'Facture d’origine introuvable. Remboursement bloqué.' };
      const invoice = invoiceRows[0];

      const refundedResult = await tx.execute(sql`SELECT COALESCE(SUM(amount), 0) AS refunded_total FROM payment_refunds WHERE organization_id = ${orgId} AND payment_id = ${paymentId}`);
      const refundedRows = refundedResult.rows || refundedResult;
      const originalCents = Math.round(Number(payment.amount_received) * 100);
      const alreadyRefundedCents = Math.round(Number(refundedRows[0]?.refunded_total || 0) * 100);
      const refundCents = Math.round(amount * 100);
      if (!Number.isSafeInteger(refundCents) || refundCents <= 0 || alreadyRefundedCents + refundCents > originalCents) {
        throw { status: 400, message: 'Le montant dépasse le montant encore remboursable de ce paiement.' };
      }
      if ((payment.currency || 'HTG') !== (invoice.currency || 'HTG')) throw { status: 409, message: 'La devise du paiement et de la facture ne correspond pas.' };

      const sessionResult = await tx.execute(sql`SELECT s.id, s.theoretical_balance, s.status, s.cash_register_id, r.current_balance, r.currency AS register_currency FROM cash_sessions s INNER JOIN cash_registers r ON r.id = s.cash_register_id WHERE s.id = ${cashSessionId} AND r.organization_id = ${orgId} FOR UPDATE OF s, r`);
      const sessionRows = sessionResult.rows || sessionResult;
      if (!sessionRows.length || sessionRows[0].status !== 'OPEN') throw { status: 409, message: 'Session de caisse ouverte introuvable dans cet établissement.' };
      const session = sessionRows[0];
      if ((session.register_currency || 'HTG') !== (payment.currency || 'HTG')) throw { status: 409, message: 'La devise du paiement ne correspond pas à celle de la caisse de sortie.' };
      if (Math.round(Number(session.theoretical_balance) * 100) < refundCents || Math.round(Number(session.current_balance) * 100) < refundCents) {
        throw { status: 409, message: 'Solde de caisse insuffisant pour enregistrer cette sortie d’espèces.' };
      }

      const journalResult = await tx.execute(sql`SELECT id FROM journal_entries WHERE organization_id = ${orgId} AND reference = ${payment.receipt_number} FOR UPDATE`);
      const journalRows = journalResult.rows || journalResult;
      if (journalRows.length !== 1) throw { status: 409, message: 'Écriture comptable d’origine absente ou ambiguë. Aucun remboursement n’a été enregistré.' };
      const originalJournalId = journalRows[0].id;
      const linesResult = await tx.execute(sql`SELECT account_id, debit, credit FROM journal_lines WHERE journal_entry_id = ${originalJournalId} ORDER BY id FOR UPDATE`);
      const originalLines = linesResult.rows || linesResult;
      const debitLines = originalLines.filter((line: any) => Number(line.debit) > 0 && Number(line.credit) === 0);
      const creditLines = originalLines.filter((line: any) => Number(line.credit) > 0 && Number(line.debit) === 0);
      const debitCents = Math.round(originalLines.reduce((sum: number, line: any) => sum + Number(line.debit || 0), 0) * 100);
      const creditCents = Math.round(originalLines.reduce((sum: number, line: any) => sum + Number(line.credit || 0), 0) * 100);
      if (originalLines.length !== 2 || debitLines.length !== 1 || creditLines.length !== 1 || debitCents !== originalCents || creditCents !== originalCents) {
        throw { status: 409, message: 'Écriture d’origine non équilibrée ou non conforme au modèle attendu. Remboursement bloqué pour contrôle comptable.' };
      }

      const newInvoiceBalanceCents = Math.round(Number(invoice.balance) * 100) + refundCents;
      const invoiceTotalCents = Math.round(Number(invoice.amount) * 100);
      if (newInvoiceBalanceCents > invoiceTotalCents) throw { status: 409, message: 'Le remboursement ferait dépasser le montant initial de la facture.' };
      const newInvoiceStatus = newInvoiceBalanceCents === invoiceTotalCents ? 'PENDING' : 'PARTIAL';
      const newSessionBalance = (Math.round(Number(session.theoretical_balance) * 100) - refundCents) / 100;
      const newRegisterBalance = (Math.round(Number(session.current_balance) * 100) - refundCents) / 100;

      const year = new Date().getFullYear();
      const refundNumber = `REM-${year}-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
      const journalNumber = await getNextSequenceNumber(tx, orgId, 'JOURNAL');
      const reversalJournalId = 'je_' + crypto.randomUUID();
      const entryNumber = `ECR-${year}-${String(journalNumber).padStart(6, '0')}`;
      await tx.insert(journalEntries).values({
        id: reversalJournalId,
        organizationId: orgId,
        entryNumber,
        date: new Date().toISOString().slice(0, 10),
        description: `Remboursement espèces du paiement ${payment.receipt_number}`,
        reference: `REFUND:${refundId}`,
      });
      await tx.insert(journalLines).values([
        { id: 'jl_' + crypto.randomUUID(), journalEntryId: reversalJournalId, accountId: debitLines[0].account_id, debit: '0.00', credit: (refundCents / 100).toFixed(2) },
        { id: 'jl_' + crypto.randomUUID(), journalEntryId: reversalJournalId, accountId: creditLines[0].account_id, debit: (refundCents / 100).toFixed(2), credit: '0.00' },
      ]);

      await tx.insert(paymentRefunds).values({
        id: refundId,
        refundNumber,
        organizationId: orgId,
        paymentId,
        invoiceId: payment.invoice_id,
        cashSessionId,
        cashierId: req.user!.id,
        originalJournalEntryId: originalJournalId,
        reversalJournalEntryId: reversalJournalId,
        amount: (refundCents / 100).toFixed(2),
        currency: payment.currency || 'HTG',
        reason,
        idempotencyKey: idempotencyKey || null,
      });
      await tx.update(invoices).set({ balance: (newInvoiceBalanceCents / 100).toFixed(2), status: newInvoiceStatus }).where(and(eq(invoices.id, payment.invoice_id), eq(invoices.organizationId, orgId)));
      await tx.update(cashSessions).set({ theoreticalBalance: newSessionBalance.toFixed(2) }).where(and(eq(cashSessions.id, cashSessionId), eq(cashSessions.status, 'OPEN')));
      await tx.update(cashRegisters).set({ currentBalance: newRegisterBalance.toFixed(2) }).where(and(eq(cashRegisters.id, session.cash_register_id), eq(cashRegisters.organizationId, orgId)));
      result = { replay: false, refund: { id: refundId, paymentId, refundNumber, amount: (refundCents / 100).toFixed(2), currency: payment.currency || 'HTG', reversalJournalEntryId: reversalJournalId } };
    });

    if (result.replay) return res.status(200).json(result.refund);
    await logAudit({ organizationId: orgId, userId: req.user!.id, action: 'CASH_PAYMENT_REFUNDED', entity: 'PAYMENT_REFUND', entityId: refundId, details: `Remboursement de ${result.refund.amount} ${result.refund.currency} du paiement ${paymentId}. Motif : ${reason}` });
    return res.status(201).json(result.refund);
  } catch (err: any) {
    return sendError(res, err, req, 'REFUND_CASH_PAYMENT');
  }
});

// Get Payments (Strict role-scoped access control)
apiRouter.get('/finance/payments', requireAuth, requireFinanceStaffPermission('finance.cash.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userRole = req.user!.role;
    const orgId = req.user!.organizationId;

    if (userRole === 'PROFESSEUR') {
      return res.status(403).json({ error: 'Accès refusé. Les enseignants ne sont pas autorisés à consulter les finances.' });
    }

    let paymentConditions = [eq(payments.organizationId, orgId)];

    if (userRole === 'DIRECTION' || userRole === 'COMPTABILITE') {
      // Direction sees all in tenant
    } else if (userRole === 'ELEVE') {
      const student = await getStudentForUser(req.user!.id, orgId);
      if (!student) return res.json([]);
      paymentConditions.push(eq(payments.studentId, student.id));
    } else if (userRole === 'PARENT') {
      const childrenIds = await getGuardianChildrenIds(req.user!.id, orgId);
      if (childrenIds.length === 0) return res.json([]);
      paymentConditions.push(inArray(payments.studentId, childrenIds));
    } else {
      return res.status(403).json({ error: 'Accès non autorisé.' });
    }

    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 50));
    const offset = (page - 1) * limit;
    const paymentMethodFilter = typeof req.query.paymentMethod === 'string' ? req.query.paymentMethod.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

    if (paymentMethodFilter) {
      paymentConditions.push(eq(payments.paymentMethod, paymentMethodFilter));
    }
    if (search) {
      paymentConditions.push(
        sql`(lower(${payments.receiptNumber}) LIKE ${'%' + search + '%'} OR lower(${students.firstName}) LIKE ${'%' + search + '%'} OR lower(${students.lastName}) LIKE ${'%' + search + '%'})`
      );
    }

    const [countResult, list] = await Promise.all([
      db
        .select({ count: count() })
        .from(payments)
        .innerJoin(students, and(eq(students.id, payments.studentId), eq(students.organizationId, orgId)))
        .where(and(...paymentConditions)),
      db
        .select({
          id: payments.id,
          organizationId: payments.organizationId,
          invoiceId: payments.invoiceId,
          studentId: payments.studentId,
          cashierId: payments.cashierId,
          amountReceived: payments.amountReceived,
          currency: payments.currency,
          cashSessionId: payments.cashSessionId,
          paymentMethod: payments.paymentMethod,
          receiptNumber: payments.receiptNumber,
          createdAt: payments.createdAt,
          studentFirstName: students.firstName,
          studentLastName: students.lastName,
          studentMatricule: students.matricule,
          className: classes.name,
          invoiceTitle: invoices.title,
          cashierName: users.fullName,
        })
        .from(payments)
        .innerJoin(students, and(eq(students.id, payments.studentId), eq(students.organizationId, orgId)))
        .leftJoin(classes, and(eq(classes.id, students.classId), eq(classes.organizationId, orgId)))
        .innerJoin(invoices, and(eq(invoices.id, payments.invoiceId), eq(invoices.organizationId, orgId)))
        .leftJoin(users, and(eq(users.id, payments.cashierId), eq(users.organizationId, orgId)))
        .where(and(...paymentConditions))
        .orderBy(desc(payments.createdAt))
        .limit(limit)
        .offset(offset),
    ]);

    const total = Number(countResult[0]?.count || 0);
    const totalPages = Math.ceil(total / limit);

    res.setHeader('X-Total-Count', total);
    res.setHeader('X-Page', page);
    res.setHeader('X-Limit', limit);
    res.setHeader('X-Total-Pages', totalPages);

    if (req.query.paginated === 'true' || req.query.page !== undefined) {
      return res.json({
        data: list,
        pagination: { total, page, limit, totalPages, hasMore: page * limit < total },
      });
    }

    res.json(list);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_PAYMENTS');
  }
});

// Get Receipts (Strict role-scoped access control)
apiRouter.get('/finance/receipts', requireAuth, requireFinanceStaffPermission('finance.cash.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userRole = req.user!.role;
    const orgId = req.user!.organizationId;

    if (userRole === 'PROFESSEUR') {
      return res.status(403).json({ error: 'Accès refusé. Les enseignants ne sont pas autorisés à consulter les finances.' });
    }

    let receiptConditions = [eq(payments.organizationId, orgId)];

    if (userRole === 'DIRECTION' || userRole === 'COMPTABILITE') {
      // Direction sees all in tenant
    } else if (userRole === 'ELEVE') {
      const student = await getStudentForUser(req.user!.id, orgId);
      if (!student) return res.json([]);
      receiptConditions.push(eq(payments.studentId, student.id));
    } else if (userRole === 'PARENT') {
      const childrenIds = await getGuardianChildrenIds(req.user!.id, orgId);
      if (childrenIds.length === 0) return res.json([]);
      receiptConditions.push(inArray(payments.studentId, childrenIds));
    } else {
      return res.status(403).json({ error: 'Accès non autorisé.' });
    }

    const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || '100'), 10) || 100));
    const offset = (page - 1) * limit;
    const [countResult, list] = await Promise.all([
      db.select({ count: count() })
        .from(receipts)
        .innerJoin(payments, and(eq(payments.id, receipts.paymentId), eq(payments.organizationId, orgId)))
        .where(and(...receiptConditions)),
      db.select({
        id: receipts.id,
        receiptNumber: receipts.receiptNumber,
        studentName: receipts.studentName,
        studentMatricule: receipts.studentMatricule,
        className: receipts.className,
        amount: receipts.amount,
        currency: receipts.currency,
        cashierName: receipts.cashierName,
        payerName: receipts.payerName,
        invoiceTitle: receipts.invoiceTitle,
        balanceRemaining: receipts.balanceRemaining,
        createdAt: receipts.createdAt,
      })
        .from(receipts)
        .innerJoin(payments, and(eq(payments.id, receipts.paymentId), eq(payments.organizationId, orgId)))
        .where(and(...receiptConditions))
        .orderBy(desc(receipts.createdAt))
        .limit(limit)
        .offset(offset),
    ]);
    const total = Number(countResult[0]?.count || 0);
    if (req.query.paginated === 'true' || req.query.page !== undefined) {
      return res.json({ data: list, pagination: { total, page, limit, totalPages: Math.ceil(total / limit), hasMore: page * limit < total } });
    }
    return res.json(list);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_RECEIPTS');
  }
});

// Get Receipt by Number (Strict authorization)
apiRouter.get('/finance/receipts/:receiptNumber', requireAuth, requireFinanceStaffPermission('finance.cash.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rcptNumber = req.params.receiptNumber.trim().toUpperCase();
    const userRole = req.user!.role;
    const orgId = req.user!.organizationId;

    if (userRole === 'PROFESSEUR') {
      return res.status(403).json({ error: 'Accès refusé. Les enseignants ne sont pas autorisés à consulter les quittances.' });
    }

    const list = await db
      .select({
        id: receipts.id,
        receiptNumber: receipts.receiptNumber,
        studentId: payments.studentId,
        studentName: receipts.studentName,
        studentMatricule: receipts.studentMatricule,
        className: receipts.className,
        amount: receipts.amount,
        currency: receipts.currency,
        cashierName: receipts.cashierName,
        payerName: receipts.payerName,
        invoiceTitle: receipts.invoiceTitle,
        balanceRemaining: receipts.balanceRemaining,
        createdAt: receipts.createdAt,
        paymentMethod: payments.paymentMethod,
        invoiceAmount: invoices.amount,
        organizationName: organizations.name,
        organizationAddress: organizations.address,
        organizationPhone: organizations.phone,
        organizationEmail: organizations.email,
      })
      .from(receipts)
      .innerJoin(payments, and(eq(payments.id, receipts.paymentId), eq(payments.organizationId, orgId)))
      .innerJoin(invoices, and(eq(invoices.id, payments.invoiceId), eq(invoices.organizationId, orgId)))
      .innerJoin(organizations, eq(organizations.id, payments.organizationId))
      .where(and(eq(receipts.receiptNumber, rcptNumber), eq(payments.organizationId, orgId)))
      .limit(1);

    if (list.length === 0) {
      return res.status(404).json({ error: 'Quittance introuvable.' });
    }

    const receipt = list[0];

    // Check object authorization for ELEVE and PARENT
    if (userRole === 'ELEVE') {
      const student = await getStudentForUser(req.user!.id, orgId);
      if (!student || student.id !== receipt.studentId) {
        return res.status(403).json({ error: 'Accès non autorisé à cette quittance.' });
      }
    } else if (userRole === 'PARENT') {
      const hasAccess = await requireParentChildAccess(req.user!, receipt.studentId);
      if (!hasAccess) {
        return res.status(403).json({ error: 'Accès non autorisé à cette quittance.' });
      }
    }

    res.json(receipt);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_RECEIPT_BY_NUMBER');
  }
});

// Get Journal Entries
apiRouter.get('/finance/journal', requireAuth, requireRole(['DIRECTION', 'COMPTABILITE']), requireFinanceStaffPermission('finance.accounting.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const entries = await db
      .select()
      .from(journalEntries)
      .where(eq(journalEntries.organizationId, req.user!.organizationId))
      .orderBy(desc(journalEntries.createdAt));

    res.json(entries);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

const messagingPrivacyFor = async (userId: string, organizationId: string) => {
  const [row] = await db.select({ preferences: messagingUserPreferences.preferences }).from(messagingUserPreferences)
    .where(and(eq(messagingUserPreferences.userId, userId), eq(messagingUserPreferences.organizationId, organizationId))).limit(1);
  const root = row?.preferences && typeof row.preferences === 'object' ? row.preferences as Record<string, unknown> : {};
  const privacy = root.privacy && typeof root.privacy === 'object' ? root.privacy as Record<string, unknown> : {};
  return {
    photo: ['everyone', 'contacts', 'nobody'].includes(String(privacy.photo)) ? String(privacy.photo) : 'everyone',
    status: ['everyone', 'contacts', 'nobody'].includes(String(privacy.status)) ? String(privacy.status) : 'contacts',
    groups: ['everyone', 'contacts', 'nobody'].includes(String(privacy.groups)) ? String(privacy.groups) : 'everyone',
  };
};

const areMessagingContacts = async (actorId: string, targetId: string, organizationId: string) => {
  const [shared] = await db.select({ id: conversationMembers.id }).from(conversationMembers)
    .innerJoin(conversations, and(eq(conversations.id, conversationMembers.conversationId), eq(conversations.organizationId, organizationId), eq(conversations.isGroup, false)))
    .where(and(eq(conversationMembers.userId, actorId), isNull(conversationMembers.removedAt), sql`${conversationMembers.conversationId} IN (SELECT cm_target.conversation_id FROM conversation_members cm_target WHERE cm_target.user_id = ${targetId} AND cm_target.removed_at IS NULL)`)).limit(1);
  return Boolean(shared);
};

const messagingPhotoVisibilityMap = async (actorId: string, targetIds: string[], organizationId: string): Promise<Map<string, boolean>> => {
  const unique = [...new Set(targetIds)].filter((id) => id && id !== actorId);
  const visibility = new Map<string, boolean>([[actorId, true]]);
  if (!unique.length) return visibility;
  const rows = await db.select({ userId: messagingUserPreferences.userId, preferences: messagingUserPreferences.preferences })
    .from(messagingUserPreferences).where(and(eq(messagingUserPreferences.organizationId, organizationId), inArray(messagingUserPreferences.userId, unique)));
  const byUser = new Map(rows.map((row) => [row.userId, row.preferences]));
  const contactsTargets: string[] = [];
  for (const id of unique) {
    const root = byUser.get(id) && typeof byUser.get(id) === 'object' ? byUser.get(id) as Record<string, unknown> : {};
    const privacy = root.privacy && typeof root.privacy === 'object' ? root.privacy as Record<string, unknown> : {};
    const photo = ['everyone', 'contacts', 'nobody'].includes(String(privacy.photo)) ? String(privacy.photo) : 'everyone';
    if (photo === 'everyone') visibility.set(id, true);
    else if (photo === 'contacts') contactsTargets.push(id);
    else visibility.set(id, false);
  }
  if (contactsTargets.length) {
    const peerMembers = alias(conversationMembers, 'photo_visibility_peer_members');
    const shared = await db.selectDistinct({ userId: peerMembers.userId }).from(conversationMembers)
      .innerJoin(conversations, and(eq(conversations.id, conversationMembers.conversationId), eq(conversations.organizationId, organizationId), eq(conversations.isGroup, false)))
      .innerJoin(peerMembers, and(eq(peerMembers.conversationId, conversations.id), isNull(peerMembers.removedAt)))
      .where(and(eq(conversationMembers.userId, actorId), isNull(conversationMembers.removedAt), inArray(peerMembers.userId, contactsTargets)));
    const sharedIds = new Set(shared.map((row) => row.userId));
    for (const id of contactsTargets) visibility.set(id, sharedIds.has(id));
  }
  return visibility;
};

const messagingPhotoVisible = async (actorId: string, targetId: string, organizationId: string): Promise<boolean> =>
  (await messagingPhotoVisibilityMap(actorId, [targetId], organizationId)).get(targetId) === true;

// ============================================================
// User Search (within organization only - strict tenant isolation)
// Privacy enforced: only non-sensitive identifiers and public keys are exposed (no email, no phone, no sensitive ID)
apiRouter.get('/users/search', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const userList = await db
      .select({
        id: users.id,
        role: users.role,
        fullName: users.fullName,
        avatarUrl: users.avatarUrl,
        publicKeyE2ee: users.publicKeyE2ee,
      })
      .from(users)
      .where(and(
        eq(users.organizationId, req.user!.organizationId),
        eq(users.isActive, true),
        q ? sql`lower(${users.fullName}) LIKE ${'%' + q + '%'}` : sql`1=1`
      ))
      .limit(30);

    const filtered = userList.filter((u: any) => u.id !== req.user!.id);
    const photoVisibility = await messagingPhotoVisibilityMap(req.user!.id, filtered.map((target) => target.id), req.user!.organizationId!);
    const safe = filtered.map((target) => ({ ...target, avatarUrl: photoVisibility.get(target.id) ? target.avatarUrl : null }));
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.json(safe);
  } catch (err: any) {
    return sendError(res, err, req, 'USERS_SEARCH');
  }
});

// Get User by ID (Strict Tenant & Privacy Isolation)
apiRouter.get('/users/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    const targetUserId = req.params.id;
    const orgId = req.user!.organizationId;

    const userList = await db
      .select()
      .from(users)
      .where(eq(users.id, targetUserId))
      .limit(1);

    const targetUser = userList[0];
    if (!targetUser) {
      return res.status(404).json({ error: 'Utilisateur introuvable.' });
    }

    // Cross-tenant verification:
    if (req.user!.scope === 'SCHOOL') {
      if (targetUser.organizationId !== orgId) {
        return res.status(403).json({ error: 'Accès interdit aux utilisateurs d’un autre établissement.' });
      }
    }

    // A platform administrator must not inherit school-wide access to private profiles.
    // Full school profiles are limited to the account owner and Direction in the same tenant.
    const isSelfOrDirection = req.user!.id === targetUser.id ||
      (req.user!.scope === 'SCHOOL' && req.user!.role === 'DIRECTION' && targetUser.organizationId === orgId);

    if (isSelfOrDirection) {
      const showPhoto = req.user!.id === targetUser.id || Boolean(targetUser.organizationId && await messagingPhotoVisible(req.user!.id, targetUser.id, targetUser.organizationId));
      return res.json({
        id: targetUser.id,
        organizationId: targetUser.organizationId,
        institutionalId: targetUser.institutionalId,
        email: targetUser.email,
        role: targetUser.role,
        fullName: targetUser.fullName,
        phone: targetUser.phone,
        avatarUrl: showPhoto ? targetUser.avatarUrl : null,
        bio: targetUser.bio,
        publicKeyE2ee: targetUser.publicKeyE2ee,
        isActive: targetUser.isActive,
        createdAt: targetUser.createdAt,
      });
    }

    const showPhoto = Boolean(targetUser.organizationId && orgId && await messagingPhotoVisible(req.user!.id, targetUser.id, orgId));
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.json({ id: targetUser.id, fullName: targetUser.fullName, role: targetUser.role, avatarUrl: showPhoto ? targetUser.avatarUrl : null, publicKeyE2ee: targetUser.publicKeyE2ee });
  } catch (err: any) {
    return sendError(res, err, req, 'GET_USER_BY_ID');
  }
});

// Conversations (E2EE) - returns conversations with full members array (robust pagination)
const handleGetConversations = async (req: AuthenticatedRequest, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') {
      return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    }
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit as string) || 30));
    const offset = (page - 1) * limit;

    const inboxMembershipConditions: any[] = [
      eq(conversationMembers.userId, req.user!.id),
      isNull(conversationMembers.removedAt),
    ];
    const includeDeletedId = typeof req.query.includeDeletedId === 'string' && req.query.includeDeletedId.length <= 160
      ? req.query.includeDeletedId : null;
    if (includeDeletedId) {
      inboxMembershipConditions.push(sql`(${conversationMembers.deletedAt} IS NULL OR ${conversationMembers.conversationId} = ${includeDeletedId})`);
    } else if (req.query.includeDeleted !== 'true') {
      inboxMembershipConditions.push(isNull(conversationMembers.deletedAt));
    }
    const members = await db
      .select({
        conversationId: conversationMembers.conversationId,
        pinnedAt: conversationMembers.pinnedAt,
        archivedAt: conversationMembers.archivedAt,
        deletedAt: conversationMembers.deletedAt,
        lastReadAt: conversationMembers.lastReadAt,
        joinedAt: conversationMembers.joinedAt,
      })
      .from(conversationMembers)
      .where(and(...inboxMembershipConditions));

    const convIds = members.map((m: { conversationId: string }) => m.conversationId);
    const inboxStateByConversation = new Map<string, {
      pinnedAt: Date | null;
      archivedAt: Date | null;
      deletedAt: Date | null;
      lastReadAt: Date | null;
      joinedAt: Date;
    }>(members.map((member) => [member.conversationId, {
      pinnedAt: member.pinnedAt,
      archivedAt: member.archivedAt,
      deletedAt: member.deletedAt,
      lastReadAt: member.lastReadAt,
      joinedAt: member.joinedAt,
    }] as const));
    if (convIds.length === 0) {
      res.setHeader('X-Total-Count', 0);
      res.setHeader('X-Page', page);
      res.setHeader('X-Limit', limit);
      res.setHeader('X-Total-Pages', 0);
      if (req.query.paginated === 'true' || req.query.page !== undefined) {
        return res.json({
          data: [],
          pagination: { total: 0, page, limit, totalPages: 0, hasMore: false },
        });
      }
      return res.json([]);
    }

    const [countResult, convList, unreadRows] = await Promise.all([
      db.select({ count: count() }).from(conversations)
        .where(and(eq(conversations.organizationId, organizationId), inArray(conversations.id, convIds))),
      db.select({
        id: conversations.id,
        organizationId: conversations.organizationId,
        isGroup: conversations.isGroup,
        name: conversations.name,
        description: conversations.description,
        createdBy: conversations.createdBy,
        createdAt: conversations.createdAt,
        lastMessageAt: sql<Date | null>`(
          SELECT m.created_at
          FROM messages m
          INNER JOIN conversation_members cm
            ON cm.conversation_id = m.conversation_id
           AND cm.user_id = ${req.user!.id}
          WHERE m.conversation_id = conversations.id
            AND m.created_at >= cm.joined_at
          ORDER BY m.created_at DESC
          LIMIT 1
        )`,
        lastMessageSenderId: sql<string | null>`(
          SELECT m.sender_id
          FROM messages m
          INNER JOIN conversation_members cm
            ON cm.conversation_id = m.conversation_id
           AND cm.user_id = ${req.user!.id}
          WHERE m.conversation_id = conversations.id
            AND m.created_at >= cm.joined_at
          ORDER BY m.created_at DESC
          LIMIT 1
        )`,
      }).from(conversations)
        .where(and(eq(conversations.organizationId, organizationId), inArray(conversations.id, convIds)))
        .orderBy(
          asc(sql`CASE WHEN (SELECT cm.pinned_at FROM conversation_members cm WHERE cm.conversation_id = ${conversations.id} AND cm.user_id = ${req.user!.id}) IS NULL THEN 1 ELSE 0 END`),
          desc(sql`COALESCE((
            SELECT m.created_at
            FROM messages m
            INNER JOIN conversation_members cm
              ON cm.conversation_id = m.conversation_id
             AND cm.user_id = ${req.user!.id}
            WHERE m.conversation_id = conversations.id
              AND m.created_at >= cm.joined_at
            ORDER BY m.created_at DESC
            LIMIT 1
          ), ${conversations.createdAt})`),
        ).limit(limit).offset(offset),
      db.select({ conversationId: messages.conversationId, unreadCount: count() }).from(messages)
        .innerJoin(users, and(eq(users.id, messages.senderId), eq(users.organizationId, organizationId), eq(users.isActive, true)))
        .where(and(
          inArray(messages.conversationId, convIds),
          sql`${messages.senderId} <> ${req.user!.id}`,
          sql`${messages.createdAt} > COALESCE(
            (SELECT cm.last_read_at FROM conversation_members cm WHERE cm.conversation_id = ${messages.conversationId} AND cm.user_id = ${req.user!.id}),
            (SELECT cm.joined_at FROM conversation_members cm WHERE cm.conversation_id = ${messages.conversationId} AND cm.user_id = ${req.user!.id})
          )`,
        )).groupBy(messages.conversationId),
    ]);

    const unreadCountByConversation = new Map<string, number>(unreadRows.map((row) => [row.conversationId, Number(row.unreadCount || 0)] as const));
    const total = Number(countResult[0]?.count || 0);
    const totalPages = Math.ceil(total / limit);

    // Populate members for each conversation
    const result = await Promise.all(
      convList.map(async (conv: any) => {
        const mems = await db
          .select({
            id: users.id,
            fullName: users.fullName,
            role: users.role,
            avatarUrl: users.avatarUrl,
            publicKeyE2ee: users.publicKeyE2ee,
            conversationRole: conversationMembers.memberRole,
          })
          .from(conversationMembers)
          .innerJoin(users, and(eq(users.id, conversationMembers.userId), eq(users.organizationId, organizationId), eq(users.isActive, true)))
          .where(and(eq(conversationMembers.conversationId, conv.id), isNull(conversationMembers.removedAt)));

        const photoVisibility = await messagingPhotoVisibilityMap(req.user!.id, mems.map((member) => member.id), organizationId);
        const visibleMembers = mems.map((member) => ({ ...member, avatarUrl: photoVisibility.get(member.id) ? member.avatarUrl : null }));
        return {
          ...conv,
          ...(inboxStateByConversation.get(conv.id) || {}),
          unreadCount: unreadCountByConversation.get(conv.id) || 0,
          members: visibleMembers,
        };
      })
    );

    res.setHeader('X-Total-Count', total);
    res.setHeader('X-Page', page);
    res.setHeader('X-Limit', limit);
    res.setHeader('X-Total-Pages', totalPages);

    if (req.query.paginated === 'true' || req.query.page !== undefined) {
      return res.json({
        data: result,
        pagination: { total, page, limit, totalPages, hasMore: page * limit < total },
      });
    }

    res.json(result);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_CONVERSATIONS');
  }
};

apiRouter.get('/conversations', requireAuth, handleGetConversations);
apiRouter.get('/messaging/conversations', requireAuth, handleGetConversations);

// Messaging preferences are account-scoped, tenant-bound and synchronized across devices.
const messagingPreferencesSchema = z.object({
  v: z.literal(1),
  theme: z.enum(['system', 'light', 'dark', 'amoled']),
  textScale: z.number().min(0.85).max(1.4),
  reduceMotion: z.boolean(),
  reduceTransparency: z.boolean(),
  increaseContrast: z.boolean(),
  wallpaper: z.enum(['pattern', 'plain']),
  notifMessages: z.boolean(),
  notifGroups: z.boolean(),
  notifCalls: z.boolean(),
  notifPreview: z.boolean(),
  notifSound: z.boolean(),
  dataSaver: z.boolean(),
  autoDownloadDocs: z.boolean(),
  pinned: z.array(z.string().min(1).max(160)).max(500),
  favorites: z.array(z.string().min(1).max(160)).max(500),
  archived: z.array(z.string().min(1).max(160)).max(500),
  muted: z.array(z.string().min(1).max(160)).max(500),
  manualUnread: z.array(z.string().min(1).max(160)).max(500),
  lists: z.array(z.object({
    id: z.string().min(1).max(80),
    name: z.string().trim().min(1).max(48),
    ids: z.array(z.string().min(1).max(160)).max(500),
  }).strict()).max(50),
  lastRead: z.record(z.string().min(1).max(160), z.string().max(40)).optional().default({}),
}).strict();

// Durable call history. Call participants and the direct conversation are resolved server-side.
apiRouter.get('/calls', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const memberships = await db.select({ callId: callParticipants.callId }).from(callParticipants).where(eq(callParticipants.userId, actor.id));
    const participantCallIds: string[] = Array.from(new Set<string>(memberships.map((row) => String(row.callId))));
    const scope = participantCallIds.length
      ? or(eq(calls.callerId, actor.id), inArray(calls.id, participantCallIds))
      : eq(calls.callerId, actor.id);
    const rows = await db.select({
      id: calls.id, conversationId: calls.conversationId, callerId: calls.callerId,
      callType: calls.callType, status: calls.status, startedAt: calls.startedAt, endedAt: calls.endedAt,
      conversationName: conversations.name, isGroup: conversations.isGroup,
    }).from(calls).innerJoin(conversations, and(
      eq(conversations.id, calls.conversationId), eq(conversations.organizationId, organizationId),
    )).where(and(eq(calls.organizationId, organizationId), scope))
      .orderBy(desc(calls.startedAt)).limit(100);
    const ids = rows.map((row) => row.id);
    const participants = ids.length ? await db.select({
      callId: callParticipants.callId, userId: callParticipants.userId,
      status: callParticipants.status, fullName: users.fullName,
    }).from(callParticipants).innerJoin(users, and(
      eq(users.id, callParticipants.userId), eq(users.organizationId, organizationId),
    )).where(inArray(callParticipants.callId, ids)) : [];
    const byCall = new Map<string, typeof participants>();
    for (const participant of participants) {
      const list = byCall.get(participant.callId) || [];
      list.push(participant);
      byCall.set(participant.callId, list);
    }
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    return res.json({ items: rows.map((row) => {
      const callParticipantsForRow = byCall.get(row.id) || [];
      const peer = callParticipantsForRow.find((participant) => participant.userId !== actor.id);
      const direction = row.callerId === actor.id ? 'out' : 'in';
      const wasConnected = callParticipantsForRow.some((participant) =>
        participant.userId === actor.id && ['CONNECTED', 'LEFT'].includes(participant.status)
      );
      const accepted = row.status === 'ACCEPTED' || (row.isGroup && wasConnected);
      const outcome = row.status === 'REJECTED' ? 'declined'
        : row.status === 'MISSED' ? 'missed'
        : row.status === 'FAILED' ? 'failed'
        : row.status === 'CANCELLED' ? (direction === 'in' ? 'missed' : 'cancelled')
        : accepted ? 'answered'
        : direction === 'in' ? 'missed' : 'cancelled';
      const end = row.endedAt || (accepted ? new Date() : row.startedAt);
      return {
        id: row.id, peerId: row.isGroup ? null : peer?.userId || null,
        peerName: row.isGroup ? row.conversationName || 'Groupe' : peer?.fullName || 'Utilisateur',
        isGroup: row.isGroup, conversationId: row.conversationId,
        type: row.callType, direction, outcome,
        at: row.startedAt.toISOString(),
        durationSec: accepted ? Math.max(0, Math.floor((end.getTime() - row.startedAt.getTime()) / 1000)) : 0,
      };
    }) });
  } catch (err: any) { return sendError(res, err, req, 'GET_MESSAGING_CALL_HISTORY'); }
});

apiRouter.post('/calls', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const parsed = z.object({
      callId: z.string().uuid(),
      targetUserId: z.string().min(1).max(128),
      callType: z.enum(['AUDIO', 'VIDEO']),
    }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Paramètres d’appel invalides.' });
    if (parsed.data.targetUserId === actor.id) return res.status(400).json({ error: 'Vous ne pouvez pas vous appeler vous-même.' });
    const [target] = await db.select({ id: users.id }).from(users)
      .where(and(eq(users.id, parsed.data.targetUserId), eq(users.organizationId, organizationId), eq(users.isActive, true))).limit(1);
    if (!target) return res.status(404).json({ error: 'Correspondant introuvable dans votre établissement.' });
    const match = await db.execute(sql`SELECT c.id
      FROM conversations c
      INNER JOIN conversation_members caller ON caller.conversation_id = c.id
        AND caller.user_id = ${actor.id} AND caller.removed_at IS NULL
      INNER JOIN conversation_members recipient ON recipient.conversation_id = c.id
        AND recipient.user_id = ${target.id} AND recipient.removed_at IS NULL
      WHERE c.id IS NOT NULL AND c.organization_id = ${organizationId} AND c.is_group = false
      LIMIT 1`);
    const matchedRows = (match as any).rows || match;
    const conversationId = matchedRows?.[0]?.id;
    if (!conversationId) return res.status(403).json({ error: 'Un appel direct nécessite une conversation active entre ces deux membres.' });
    const [existing] = await db.select({ id: calls.id, callerId: calls.callerId }).from(calls)
      .where(eq(calls.id, parsed.data.callId)).limit(1);
    if (existing) {
      if (existing.callerId !== actor.id) return res.status(409).json({ error: 'Identifiant d’appel déjà utilisé.' });
      return res.status(200).json({ id: existing.id, created: false });
    }
    await db.transaction(async (tx) => {
      await tx.insert(calls).values({
        id: parsed.data.callId, organizationId, conversationId, callerId: actor.id,
        callType: parsed.data.callType, status: 'INITIATED',
      });
      await tx.insert(callParticipants).values([
        { id: 'callp_' + crypto.randomUUID(), callId: parsed.data.callId, userId: actor.id, status: 'CONNECTED' },
        { id: 'callp_' + crypto.randomUUID(), callId: parsed.data.callId, userId: target.id, status: 'INVITED' },
      ]);
    });
    return res.status(201).json({ id: parsed.data.callId, created: true });
  } catch (err: any) { return sendError(res, err, req, 'CREATE_MESSAGING_CALL'); }
});

apiRouter.patch('/calls/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const parsed = z.object({ status: z.enum(['ACCEPTED', 'REJECTED', 'ENDED', 'FAILED', 'CANCELLED']) }).strict().safeParse(req.body);
    if (!parsed.success || !req.params.id || req.params.id.length > 128) return res.status(400).json({ error: 'Mise à jour d’appel invalide.' });
    const [call] = await db.select().from(calls).where(and(eq(calls.id, req.params.id), eq(calls.organizationId, organizationId))).limit(1);
    if (!call) return res.status(404).json({ error: 'Appel introuvable.' });
    const [membership] = await db.select({ id: callParticipants.id, status: callParticipants.status })
      .from(callParticipants).where(and(eq(callParticipants.callId, call.id), eq(callParticipants.userId, actor.id))).limit(1);
    if (!membership) return res.status(403).json({ error: 'Vous ne participez pas à cet appel.' });
    const next = parsed.data.status;
    if (call.endedAt || ['REJECTED', 'FAILED', 'CANCELLED', 'MISSED'].includes(call.status)) {
      return res.status(409).json({ error: 'Cet appel est déjà terminé.' });
    }
    if (next === 'ACCEPTED' && (actor.id === call.callerId || call.status !== 'INITIATED')) {
      return res.status(409).json({ error: 'Seul le destinataire peut accepter un appel en attente.' });
    }
    if (next === 'REJECTED' && (actor.id === call.callerId || call.status !== 'INITIATED')) {
      return res.status(403).json({ error: 'Seul le destinataire peut refuser un appel en attente.' });
    }
    if (next === 'CANCELLED' && (actor.id !== call.callerId || call.status !== 'INITIATED')) {
      return res.status(403).json({ error: 'Seul l’appelant peut annuler un appel avant son acceptation.' });
    }
    if (next === 'FAILED' && !['INITIATED', 'ACCEPTED'].includes(call.status)) {
      return res.status(409).json({ error: 'Cet appel ne peut plus être marqué en échec.' });
    }
    const updatedStatus = next === 'ENDED'
      ? (call.status === 'INITIATED' ? (actor.id === call.callerId ? 'CANCELLED' : 'MISSED') : call.status)
      : next;
    const ended = ['REJECTED', 'FAILED', 'CANCELLED', 'MISSED'].includes(updatedStatus) || next === 'ENDED';
    await db.transaction(async (tx) => {
      await tx.update(calls).set({
        status: updatedStatus,
        ...(ended ? { endedAt: new Date() } : {}),
      }).where(and(eq(calls.id, call.id), eq(calls.organizationId, organizationId)));
      if (next === 'ACCEPTED') {
        await tx.update(callParticipants).set({ status: 'CONNECTED' }).where(and(eq(callParticipants.callId, call.id), eq(callParticipants.userId, actor.id)));
      } else if (ended) {
        await tx.update(callParticipants).set({ status: 'LEFT' }).where(eq(callParticipants.callId, call.id));
      }
    });
    return res.json({ updated: true, status: updatedStatus });
  } catch (err: any) { return sendError(res, err, req, 'UPDATE_MESSAGING_CALL'); }
});

apiRouter.get('/messaging/presence/:userId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    const actor = req.user!; const organizationId = actor.organizationId; const targetId = req.params.userId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    if (!targetId || targetId === actor.id || targetId.length > 160) return res.status(400).json({ error: 'Utilisateur cible invalide.' });
    const [target] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, targetId), eq(users.organizationId, organizationId), eq(users.isActive, true))).limit(1);
    if (!target) return res.status(404).json({ error: 'Utilisateur introuvable.' });
    const [prefs] = await db.select({ preferences: messagingUserPreferences.preferences }).from(messagingUserPreferences)
      .where(and(eq(messagingUserPreferences.userId, targetId), eq(messagingUserPreferences.organizationId, organizationId))).limit(1);
    const stored = prefs?.preferences && typeof prefs.preferences === 'object' ? prefs.preferences as Record<string, unknown> : {};
    const privacy = stored.privacy && typeof stored.privacy === 'object' ? stored.privacy as Record<string, unknown> : {};
    const visibility = ['everyone', 'contacts', 'nobody'].includes(String(privacy.lastSeen)) ? String(privacy.lastSeen) : 'everyone';
    if (visibility === 'nobody') return res.json({ online: false, lastSeenAt: null, hidden: true });
    if (visibility === 'contacts') {
      const [sharedDirect] = await db.select({ id: conversations.id }).from(conversations).where(and(
        eq(conversations.organizationId, organizationId), eq(conversations.isGroup, false),
        sql`EXISTS (SELECT 1 FROM conversation_members cm1 WHERE cm1.conversation_id = ${conversations.id} AND cm1.user_id = ${actor.id} AND cm1.removed_at IS NULL)`,
        sql`EXISTS (SELECT 1 FROM conversation_members cm2 WHERE cm2.conversation_id = ${conversations.id} AND cm2.user_id = ${targetId} AND cm2.removed_at IS NULL)`,
      )).limit(1);
      if (!sharedDirect) return res.json({ online: false, lastSeenAt: null, hidden: true });
    }
    const presence = await redisClient.getPresence(targetId);
    const lastSeenAt = await redisClient.getLastSeen(targetId);
    return res.json({ online: Boolean(presence?.status === 'ONLINE'), lastSeenAt, hidden: false });
  } catch (err: any) { return sendError(res, err, req, 'GET_MESSAGING_PRESENCE'); }
});

const messagingPrivacySchema = z.object({
  key: z.enum(['lastSeen', 'photo', 'groups', 'status']),
  value: z.enum(['everyone', 'contacts', 'nobody']),
}).strict();
const defaultMessagingPrivacy = { lastSeen: 'everyone', photo: 'everyone', groups: 'everyone', status: 'contacts' } as const;

apiRouter.get('/me/privacy', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    const actor = req.user!; const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const [row] = await db.select({ preferences: messagingUserPreferences.preferences }).from(messagingUserPreferences)
      .where(and(eq(messagingUserPreferences.userId, actor.id), eq(messagingUserPreferences.organizationId, organizationId))).limit(1);
    const stored = row?.preferences && typeof row.preferences === 'object' ? row.preferences as Record<string, unknown> : {};
    const privacy = stored.privacy && typeof stored.privacy === 'object' ? stored.privacy as Record<string, unknown> : {};
    return res.json({ privacy: {
      lastSeen: ['everyone', 'contacts', 'nobody'].includes(String(privacy.lastSeen)) ? privacy.lastSeen : defaultMessagingPrivacy.lastSeen,
      photo: ['everyone', 'contacts', 'nobody'].includes(String(privacy.photo)) ? privacy.photo : defaultMessagingPrivacy.photo,
      status: ['everyone', 'contacts', 'nobody'].includes(String(privacy.status)) ? privacy.status : defaultMessagingPrivacy.status,
      groups: ['everyone', 'contacts', 'nobody'].includes(String(privacy.groups)) ? privacy.groups : defaultMessagingPrivacy.groups,
    } });
  } catch (err: any) { return sendError(res, err, req, 'GET_MESSAGING_PRIVACY'); }
});

apiRouter.put('/me/privacy', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!; const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const parsed = messagingPrivacySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Réglage de confidentialité invalide.' });
    const [existing] = await db.select({ preferences: messagingUserPreferences.preferences }).from(messagingUserPreferences)
      .where(and(eq(messagingUserPreferences.userId, actor.id), eq(messagingUserPreferences.organizationId, organizationId))).limit(1);
    const current = existing?.preferences && typeof existing.preferences === 'object' ? existing.preferences as Record<string, unknown> : {};
    const oldPrivacy = current.privacy && typeof current.privacy === 'object' ? current.privacy as Record<string, unknown> : {};
    const privacy = { ...defaultMessagingPrivacy, ...oldPrivacy, [parsed.data.key]: parsed.data.value };
    const now = new Date();
    await db.insert(messagingUserPreferences).values({ id: 'msgprefs_' + actor.id, organizationId, userId: actor.id, preferences: { ...current, privacy }, updatedAt: now })
      .onConflictDoUpdate({ target: messagingUserPreferences.userId, set: { organizationId, preferences: { ...current, privacy }, updatedAt: now } });
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    return res.json({ privacy });
  } catch (err: any) { return sendError(res, err, req, 'UPDATE_MESSAGING_PRIVACY'); }
});

apiRouter.get('/me/preferences', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    const [row] = await db.select({ preferences: messagingUserPreferences.preferences })
      .from(messagingUserPreferences)
      .where(and(eq(messagingUserPreferences.userId, actor.id), eq(messagingUserPreferences.organizationId, organizationId)))
      .limit(1);
    return res.json({ preferences: row?.preferences ?? null });
  } catch (err: any) { return sendError(res, err, req, 'GET_MESSAGING_USER_PREFERENCES'); }
});

apiRouter.put('/me/preferences', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const parsed = z.object({ preferences: messagingPreferencesSchema }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Préférences de messagerie invalides.', details: parsed.error.flatten() });

    const supplied = parsed.data.preferences;
    const requestedIds = [...new Set([
      ...supplied.pinned, ...supplied.favorites, ...supplied.archived, ...supplied.muted,
      ...supplied.manualUnread, ...supplied.lists.flatMap((list) => list.ids),
      ...Object.keys(supplied.lastRead || {}),
    ])];
    const allowedIds = new Set<string>();
    if (requestedIds.length) {
      const memberships = await db.select({ id: conversations.id }).from(conversationMembers)
        .innerJoin(conversations, eq(conversations.id, conversationMembers.conversationId))
        .where(and(
          eq(conversationMembers.userId, actor.id),
          eq(conversations.organizationId, organizationId),
          isNull(conversationMembers.removedAt),
          inArray(conversations.id, requestedIds),
        ));
      memberships.forEach((item) => allowedIds.add(item.id));
    }
    const safePreferences = {
      ...supplied,
      pinned: supplied.pinned.filter((id) => allowedIds.has(id)),
      favorites: supplied.favorites.filter((id) => allowedIds.has(id)),
      archived: supplied.archived.filter((id) => allowedIds.has(id)),
      muted: supplied.muted.filter((id) => allowedIds.has(id)),
      manualUnread: supplied.manualUnread.filter((id) => allowedIds.has(id)),
      lists: supplied.lists.map((list) => ({ ...list, ids: list.ids.filter((id) => allowedIds.has(id)) })),
      lastRead: Object.fromEntries(Object.entries(supplied.lastRead || {}).filter(([id]) => allowedIds.has(id))),
    };
    const now = new Date();
    await db.insert(messagingUserPreferences).values({
      id: 'msgprefs_' + actor.id,
      organizationId,
      userId: actor.id,
      preferences: safePreferences,
      updatedAt: now,
    }).onConflictDoUpdate({
      target: messagingUserPreferences.userId,
      set: { organizationId, preferences: safePreferences, updatedAt: now },
    });
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    return res.json({ preferences: safePreferences, updatedAt: now.toISOString() });
  } catch (err: any) { return sendError(res, err, req, 'UPDATE_MESSAGING_USER_PREFERENCES'); }
});

apiRouter.get('/conversations/:id/preferences', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const [row] = await db.select({
      pinnedAt: conversationMembers.pinnedAt,
      archivedAt: conversationMembers.archivedAt,
      deletedAt: conversationMembers.deletedAt,
      lastReadAt: conversationMembers.lastReadAt,
    }).from(conversationMembers)
      .innerJoin(conversations, eq(conversations.id, conversationMembers.conversationId))
      .where(and(eq(conversationMembers.conversationId, req.params.id), eq(conversationMembers.userId, req.user!.id), eq(conversations.organizationId, organizationId), isNull(conversationMembers.removedAt)))
      .limit(1);
    if (!row) return res.status(404).json({ error: 'Conversation introuvable.' });
    return res.json(row);
  } catch (err: any) { return sendError(res, err, req, 'GET_MESSAGE_PREFERENCES'); }
});

apiRouter.patch('/conversations/:id/preferences', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const allowed = ['pinned', 'archived', 'deleted'] as const;
    const key = req.body?.key;
    const value = req.body?.value;
    if (!allowed.includes(key) || typeof value !== 'boolean') return res.status(400).json({ error: 'Préférence invalide.' });
    const [membership] = await db.select({ id: conversationMembers.id }).from(conversationMembers)
      .innerJoin(conversations, eq(conversations.id, conversationMembers.conversationId))
      .where(and(eq(conversationMembers.conversationId, req.params.id), eq(conversationMembers.userId, req.user!.id), eq(conversations.organizationId, organizationId), isNull(conversationMembers.removedAt)))
      .limit(1);
    if (!membership) return res.status(404).json({ error: 'Conversation introuvable.' });
    const column = key === 'pinned' ? 'pinned_at' : key === 'archived' ? 'archived_at' : 'deleted_at';
    await db.transaction(async (tx) => {
      await tx.execute(sql`UPDATE conversation_members SET ${sql.raw(column)} = ${value ? sql`NOW()` : sql`NULL`} WHERE id = ${membership.id}`);
      if (key === 'deleted' && value) {
        await tx.execute(sql`UPDATE conversation_members SET last_read_at = NOW() WHERE id = ${membership.id}`);
        await tx.execute(sql`UPDATE notifications SET is_read = true, read_at = NOW()
          WHERE organization_id = ${organizationId} AND user_id = ${req.user!.id} AND type = 'MESSAGE'
          AND link LIKE ${'/messagerie?conversation=' + encodeURIComponent(req.params.id) + '%'}`);
      }
    });
    const [unreadNotifications] = await db.select({ count: count() }).from(notifications).where(and(
      eq(notifications.organizationId, organizationId),
      eq(notifications.userId, req.user!.id),
      eq(notifications.type, 'MESSAGE'),
      eq(notifications.isRead, false),
    ));
    await redisClient.sendSignaling(req.user!.id, {
      type: 'CONVERSATION_PREFERENCE_UPDATED',
      conversationId: req.params.id,
      key,
      value,
      unreadCount: Number(unreadNotifications?.count || 0),
    }).catch(() => {});
    return res.json({ updated: true, key, value, unreadCount: Number(unreadNotifications?.count || 0) });
  } catch (err: any) { return sendError(res, err, req, 'UPDATE_MESSAGE_PREFERENCES'); }
});

apiRouter.post('/conversations/:id/read', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const readResult = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT cm.id FROM conversation_members cm
        INNER JOIN conversations c ON c.id = cm.conversation_id
        WHERE cm.conversation_id = ${req.params.id} AND cm.user_id = ${req.user!.id}
          AND cm.removed_at IS NULL AND c.organization_id = ${organizationId}
        FOR UPDATE OF cm`);
      const [membership] = await tx.select({
        id: conversationMembers.id,
        joinedAt: conversationMembers.joinedAt,
        lastReadAt: conversationMembers.lastReadAt,
      }).from(conversationMembers)
        .innerJoin(conversations, eq(conversations.id, conversationMembers.conversationId))
        .where(and(eq(conversationMembers.conversationId, req.params.id), eq(conversationMembers.userId, req.user!.id), eq(conversations.organizationId, organizationId), isNull(conversationMembers.removedAt)))
        .limit(1);
      if (!membership) return null;
      const readSince = membership.lastReadAt || membership.joinedAt;
      const readAt = new Date();
      await tx.update(conversationMembers).set({ lastReadAt: readAt }).where(eq(conversationMembers.id, membership.id));
      const unreadMessages = await tx.select({ id: messages.id }).from(messages).where(and(
        eq(messages.conversationId, req.params.id),
        sql`${messages.senderId} <> ${req.user!.id}`,
        sql`${messages.createdAt} > ${readSince}`,
      ));
      if (unreadMessages.length) {
        await tx.insert(messageReadReceipts).values(unreadMessages.map(({ id }) => ({
          id: 'mrr_' + crypto.randomUUID(), messageId: id, conversationId: req.params.id,
          organizationId, userId: req.user!.id,
        }))).onConflictDoNothing();
      }
      await tx.execute(sql`UPDATE notifications SET is_read = true, read_at = NOW() WHERE organization_id = ${organizationId} AND user_id = ${req.user!.id} AND type = 'MESSAGE' AND link LIKE ${'/messagerie?conversation=' + encodeURIComponent(req.params.id) + '%'}`);
      const readers = await tx.select({ userId: conversationMembers.userId }).from(conversationMembers)
        .innerJoin(users, and(eq(users.id, conversationMembers.userId), eq(users.organizationId, organizationId), eq(users.isActive, true)))
        .where(and(eq(conversationMembers.conversationId, req.params.id), sql`${conversationMembers.userId} <> ${req.user!.id}`, isNull(conversationMembers.removedAt)));
      const [remainingNotifications] = await tx.select({ count: count() }).from(notifications).where(and(
        eq(notifications.organizationId, organizationId),
        eq(notifications.userId, req.user!.id),
        eq(notifications.type, 'MESSAGE'),
        eq(notifications.isRead, false),
      ));
      return {
        readAt,
        receiptsCreated: unreadMessages.length,
        unreadCount: Number(remainingNotifications?.count || 0),
        readers,
      };
    });
    if (!readResult) return res.status(404).json({ error: 'Conversation introuvable.' });
    await Promise.allSettled(readResult.readers.map(({ userId }) => redisClient.sendSignaling(userId, {
      type: 'MESSAGE_READ', conversationId: req.params.id, readerId: req.user!.id, readAt: readResult.readAt.toISOString(),
    })));
    return res.json({
      read: true,
      at: readResult.readAt.toISOString(),
      receiptsCreated: readResult.receiptsCreated,
      unreadCount: readResult.unreadCount,
    });
  } catch (err: any) { return sendError(res, err, req, 'MARK_MESSAGE_CONVERSATION_READ'); }
});

// Create or get 1-on-1 Conversation
apiRouter.post('/conversations', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') {
      return res.status(403).json({ error: 'La messagerie scolaire est réservée aux membres d’un établissement.' });
    }
    const { recipientId } = req.body || {};
    if (typeof recipientId !== 'string' || !recipientId || recipientId.length > 160) {
      return res.status(400).json({ error: 'Identifiant du destinataire invalide.' });
    }
    if (recipientId === req.user!.id) {
      return res.status(400).json({ error: 'Impossible d’ouvrir une conversation avec soi-même.' });
    }

    // Verify recipient belongs to the same organization and is active
    const recipientList = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        role: users.role,
        avatarUrl: users.avatarUrl,
        publicKeyE2ee: users.publicKeyE2ee,
      })
      .from(users)
      .where(and(
        eq(users.id, recipientId),
        eq(users.organizationId, organizationId),
        eq(users.isActive, true)
      ))
      .limit(1);

    if (recipientList.length === 0) {
      return res.status(404).json({ error: 'Destinataire introuvable dans cet établissement.' });
    }

    const recipient = recipientList[0];
    if (!(await messagingPhotoVisible(req.user!.id, recipient.id, organizationId))) recipient.avatarUrl = null;

    // Check if direct conversation already exists between these 2 users
    const myConvs = await db
      .select({ id: conversationMembers.id, conversationId: conversationMembers.conversationId, deletedAt: conversationMembers.deletedAt })
      .from(conversationMembers)
      .where(and(eq(conversationMembers.userId, req.user!.id), isNull(conversationMembers.removedAt)));

    for (const item of myConvs) {
      const otherMem = await db
        .select()
        .from(conversationMembers)
        .where(and(eq(conversationMembers.conversationId, item.conversationId), eq(conversationMembers.userId, recipientId), isNull(conversationMembers.removedAt)))
        .limit(1);

      if (otherMem.length > 0) {
        const existingConv = await db.select().from(conversations).where(and(
          eq(conversations.id, item.conversationId),
          eq(conversations.organizationId, organizationId),
        )).limit(1);
        if (existingConv.length > 0 && !existingConv[0].isGroup) {
          await db.update(conversationMembers).set(item.deletedAt
            ? { deletedAt: null, archivedAt: null }
            : { archivedAt: null })
            .where(and(eq(conversationMembers.id, item.id), eq(conversationMembers.userId, req.user!.id)));
          return res.json({
            ...existingConv[0],
            members: [
              {
                id: req.user!.id,
                fullName: req.user!.fullName,
                role: req.user!.role,
                publicKeyE2ee: req.user!.publicKeyE2ee,
              },
              recipient,
            ],
          });
        }
      }
    }

    // Create new conversation
    const convId = 'cnv_' + crypto.randomUUID();
    await db.insert(conversations).values({
      id: convId,
      organizationId,
      isGroup: false,
      name: '',
    });

    await db.insert(conversationMembers).values([
      { id: 'cm_' + crypto.randomUUID(), conversationId: convId, userId: req.user!.id },
      { id: 'cm_' + crypto.randomUUID(), conversationId: convId, userId: recipientId },
    ]);

    res.status(201).json({
      id: convId,
      organizationId,
      isGroup: false,
      name: '',
      members: [
        {
          id: req.user!.id,
          fullName: req.user!.fullName,
          role: req.user!.role,
          publicKeyE2ee: req.user!.publicKeyE2ee,
        },
        recipient,
      ],
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Create an organization-scoped group conversation.
apiRouter.post('/conversations/groups', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'La messagerie scolaire est réservée aux membres d’un établissement.' });
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const rawIds = Array.isArray(req.body?.memberIds) ? req.body.memberIds : [];
    const memberIds: string[] = Array.from(new Set<string>(rawIds.map((id: unknown) => typeof id === 'string' ? id : '').filter((id: string) => id.length > 0 && id.length <= 160)));
    if (name.length < 2 || name.length > 80 || description.length > 240 || memberIds.length < 2 || memberIds.length > 99) return res.status(400).json({ error: 'Un groupe doit avoir un nom valide et au moins deux autres membres.' });
    if (memberIds.includes(req.user!.id)) return res.status(400).json({ error: 'Ne sélectionnez pas votre propre compte parmi les membres.' });
    const memberRows = await db.select({ id: users.id, fullName: users.fullName, role: users.role, avatarUrl: users.avatarUrl, publicKeyE2ee: users.publicKeyE2ee }).from(users).where(and(inArray(users.id, memberIds), eq(users.organizationId, organizationId), eq(users.isActive, true)));
    const visibleMemberRows = await Promise.all(memberRows.map(async (member) => ({ ...member, avatarUrl: await messagingPhotoVisible(req.user!.id, member.id, organizationId) ? member.avatarUrl : null })));
    if (memberRows.length !== memberIds.length) return res.status(400).json({ error: 'Un ou plusieurs membres sont introuvables ou non autorisés dans cet établissement.' });
    if (!req.user!.publicKeyE2ee || memberRows.some((member) => !member.publicKeyE2ee)) return res.status(409).json({ error: 'Tous les membres, y compris le créateur, doivent configurer leur clé de chiffrement avant de rejoindre un groupe sécurisé.' });
    const id = 'cnv_' + crypto.randomUUID();
    await db.transaction(async (tx) => {
      await tx.insert(conversations).values({ id, organizationId, isGroup: true, name, description, createdBy: req.user!.id });
      await tx.insert(conversationMembers).values([
        { id: 'cm_' + crypto.randomUUID(), conversationId: id, userId: req.user!.id, memberRole: 'ADMIN' },
        ...memberIds.map((userId: string) => ({ id: 'cm_' + crypto.randomUUID(), conversationId: id, userId, memberRole: 'MEMBER' })),
      ]);
      await tx.insert(notifications).values(memberIds.map((userId) => ({
        id: 'ntf_' + crypto.randomUUID(), organizationId, userId, type: 'MESSAGE',
        title: 'Ajouté à un groupe', body: 'Vous avez été ajouté au groupe « ' + name + ' ».',
        link: '/messagerie?conversation=' + encodeURIComponent(id), isRead: false,
      })));
    });
    void sendMessagingPushToUsers(organizationId, memberIds.map((userId) => ({
      userId, notificationId: 'group_created_' + id, title: 'Ajouté à un groupe',
      body: 'Vous avez été ajouté à un groupe de messagerie.',
      link: '/messagerie?conversation=' + encodeURIComponent(id),
    })));
    await logAudit({ organizationId, userId: req.user!.id, action: 'MESSAGING_GROUP_CREATE', entity: 'CONVERSATION', entityId: id, details: 'Groupe de messagerie créé avec ' + memberIds.length + ' membres.' });
    const creator = { id: req.user!.id, fullName: req.user!.fullName, role: req.user!.role, avatarUrl: req.user!.avatarUrl, publicKeyE2ee: req.user!.publicKeyE2ee, conversationRole: 'ADMIN' };
    return res.status(201).json({ id, organizationId, isGroup: true, name, description, createdBy: req.user!.id, createdAt: new Date().toISOString(), members: [creator, ...visibleMemberRows.map((member) => ({ ...member, conversationRole: 'MEMBER' }))] });
  } catch (err: any) { return sendError(res, err, req, 'CREATE_GROUP_CONVERSATION'); }
});

const loadMessagingGroupAccess = async (conversationId: string, organizationId: string, userId: string) => {
  const [group] = await db.select({
    id: conversations.id,
    name: conversations.name,
    description: conversations.description,
    createdBy: conversations.createdBy,
    isGroup: conversations.isGroup,
  }).from(conversations).where(and(
    eq(conversations.id, conversationId),
    eq(conversations.organizationId, organizationId),
    eq(conversations.isGroup, true),
  )).limit(1);
  if (!group) return { group: null, membership: null };
  const [membership] = await db.select({
    memberRole: conversationMembers.memberRole,
  }).from(conversationMembers).where(and(
    eq(conversationMembers.conversationId, conversationId),
    eq(conversationMembers.userId, userId),
    isNull(conversationMembers.removedAt),
  )).limit(1);
  return { group, membership: membership || null };
};

const broadcastMessagingGroupUpdate = async (conversationId: string, organizationId: string) => {
  try {
    const members = await db.select({ userId: conversationMembers.userId }).from(conversationMembers)
      .innerJoin(users, and(eq(users.id, conversationMembers.userId), eq(users.organizationId, organizationId), eq(users.isActive, true)))
      .where(and(eq(conversationMembers.conversationId, conversationId), isNull(conversationMembers.removedAt)));
    await Promise.allSettled(members.map(({ userId }) => redisClient.sendSignaling(userId, {
      type: 'GROUP_MEMBERS_UPDATED', conversationId,
    })));
  } catch (error: any) {
    console.warn('[MESSAGING_GROUP] Realtime roster broadcast failed:', error?.name || 'UnknownError');
  }
};

// Update a group profile. Only group administrators may change its name or description.
apiRouter.patch('/conversations/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const { group, membership } = await loadMessagingGroupAccess(req.params.id, organizationId, req.user!.id);
    if (!group || !membership) return res.status(404).json({ error: 'Groupe introuvable ou accès refusé.' });
    if (membership.memberRole !== 'ADMIN' && group.createdBy !== req.user!.id) return res.status(403).json({ error: 'Seuls les administrateurs du groupe peuvent le modifier.' });
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : group.name;
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : group.description;
    if (name.length < 2 || name.length > 80 || description.length > 240) return res.status(400).json({ error: 'Nom ou description invalide.' });
    await db.execute(sql`UPDATE conversations SET name = ${name}, description = ${description} WHERE id = ${group.id} AND organization_id = ${organizationId} AND is_group = true`);
    await broadcastMessagingGroupUpdate(group.id, organizationId);
    return res.json({ id: group.id, name, description, updated: true });
  } catch (err: any) { return sendError(res, err, req, 'UPDATE_MESSAGE_GROUP'); }
});

// Add active same-school users to a group after verifying that each member has an E2EE key.
apiRouter.get('/messaging/invitations', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const rows = await db.select({
      id: conversationInvitations.id,
      conversationId: conversationInvitations.conversationId,
      groupName: conversations.name,
      groupDescription: conversations.description,
      inviterId: users.id,
      inviterName: users.fullName,
      createdAt: conversationInvitations.createdAt,
    }).from(conversationInvitations)
      .innerJoin(conversations, eq(conversations.id, conversationInvitations.conversationId))
      .innerJoin(users, eq(users.id, conversationInvitations.inviterId))
      .where(and(
        eq(conversationInvitations.organizationId, organizationId),
        eq(conversationInvitations.inviteeId, req.user!.id),
        eq(conversationInvitations.status, 'PENDING'),
        eq(conversations.organizationId, organizationId),
      )).orderBy(desc(conversationInvitations.createdAt)).limit(50);
    return res.json(rows);
  } catch (err: any) { return sendError(res, err, req, 'GET_MESSAGE_GROUP_INVITATIONS'); }
});

apiRouter.post('/conversations/:id/invitations', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const { group, membership } = await loadMessagingGroupAccess(req.params.id, organizationId, req.user!.id);
    if (!group || !membership) return res.status(404).json({ error: 'Groupe introuvable ou accès refusé.' });
    if (membership.memberRole !== 'ADMIN' && group.createdBy !== req.user!.id) return res.status(403).json({ error: 'Seuls les administrateurs peuvent inviter des membres.' });
    const rawIds = Array.isArray(req.body?.memberIds) ? req.body.memberIds : [];
    const memberIds = Array.from(new Set<string>(rawIds.map((id: unknown) => typeof id === 'string' ? id : '').filter((id: string) => id && id.length <= 160)));
    if (!memberIds.length || memberIds.length > 30 || memberIds.includes(req.user!.id)) return res.status(400).json({ error: 'Sélectionnez entre 1 et 30 personnes à inviter.' });
    const targets = await db.select({ id: users.id, publicKeyE2ee: users.publicKeyE2ee }).from(users).where(and(
      inArray(users.id, memberIds), eq(users.organizationId, organizationId), eq(users.isActive, true),
    ));
    if (targets.length !== memberIds.length) return res.status(400).json({ error: 'Un ou plusieurs comptes ne sont pas autorisés dans cet établissement.' });
    if (targets.some((target) => !target.publicKeyE2ee)) return res.status(409).json({ error: 'Chaque personne invitée doit configurer sa clé de chiffrement avant de rejoindre ce groupe.' });
    for (const targetId of memberIds) {
      const privacy = await messagingPrivacyFor(targetId, organizationId);
      const allowed = privacy.groups === 'everyone' || (privacy.groups === 'contacts' && await areMessagingContacts(targetId, req.user!.id, organizationId));
      if (!allowed) return res.status(403).json({ error: 'Un membre limite les invitations de groupes dans ses réglages de confidentialité.' });
    }
    const existingMembers = await db.select({ userId: conversationMembers.userId, removedAt: conversationMembers.removedAt }).from(conversationMembers)
      .where(and(eq(conversationMembers.conversationId, group.id), inArray(conversationMembers.userId, memberIds)));
    const activeIds = new Set(existingMembers.filter((row) => row.removedAt === null).map((row) => row.userId));
    const pending = await db.select({ inviteeId: conversationInvitations.inviteeId }).from(conversationInvitations)
      .where(and(eq(conversationInvitations.conversationId, group.id), eq(conversationInvitations.status, 'PENDING'), inArray(conversationInvitations.inviteeId, memberIds)));
    const pendingIds = new Set(pending.map((row) => row.inviteeId));
    const newIds = memberIds.filter((id) => !activeIds.has(id) && !pendingIds.has(id));
    if (!newIds.length) return res.json({ invited: 0, skipped: memberIds.length });
    const result = await db.transaction(async (tx) => {
      const created = await tx.insert(conversationInvitations).values(newIds.map((inviteeId) => ({
        id: 'cinv_' + crypto.randomUUID(), organizationId, conversationId: group.id, inviterId: req.user!.id, inviteeId, status: 'PENDING',
      }))).onConflictDoNothing().returning({ id: conversationInvitations.id, inviteeId: conversationInvitations.inviteeId });
      const createdNotifications = created.map(({ inviteeId }) => ({
        id: 'ntf_' + crypto.randomUUID(), organizationId, userId: inviteeId, type: 'MESSAGE',
        title: 'Invitation à un groupe', body: 'Vous avez reçu une invitation à rejoindre un groupe de messagerie.',
        link: '/messagerie?invitation=' + encodeURIComponent(group.id), isRead: false,
      }));
      if (createdNotifications.length) await tx.insert(notifications).values(createdNotifications);
      return {
        invited: created.length,
        createdInvitations: created.map((invitation, index) => ({
          ...invitation,
          notificationId: createdNotifications[index].id,
        })),
      };
    });
    if (result.createdInvitations.length) {
      void sendMessagingPushToUsers(organizationId, result.createdInvitations.map((invitation) => ({
        userId: invitation.inviteeId,
        notificationId: invitation.notificationId,
        title: 'Invitation à un groupe',
        body: 'Vous avez reçu une invitation à rejoindre un groupe de messagerie.',
        link: '/messagerie?invitation=' + encodeURIComponent(group.id),
      })));
      try {
        const [inviter] = await db.select({ fullName: users.fullName }).from(users).where(eq(users.id, req.user!.id)).limit(1);
        await Promise.allSettled(result.createdInvitations.map((invitation) => redisClient.sendSignaling(invitation.inviteeId, {
          type: 'GROUP_INVITATION',
          invitationId: invitation.id,
          notificationId: invitation.notificationId,
          conversationId: group.id,
          groupName: group.name || 'Groupe',
          inviterName: inviter?.fullName || 'Un administrateur',
          createdAt: new Date().toISOString(),
        })));
      } catch (broadcastError: any) {
        console.warn('[MESSAGING_GROUP] Invitation broadcast failed:', broadcastError?.name || 'UnknownError');
      }
    }
    if (result.invited) await logAudit({ organizationId, userId: req.user!.id, action: 'MESSAGING_GROUP_INVITATIONS_CREATE', entity: 'CONVERSATION', entityId: group.id, details: result.invited + ' invitation(s) créée(s).' });
    return res.status(201).json({ invited: result.invited, skipped: memberIds.length - result.invited });
  } catch (err: any) { return sendError(res, err, req, 'CREATE_MESSAGE_GROUP_INVITATIONS'); }
});

apiRouter.post('/messaging/invitations/:id/respond', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    const decision = req.body?.decision;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    if (decision !== 'ACCEPT' && decision !== 'DECLINE') return res.status(400).json({ error: 'Réponse invalide.' });
    const [invitation] = await db.select().from(conversationInvitations).where(and(
      eq(conversationInvitations.id, req.params.id),
      eq(conversationInvitations.organizationId, organizationId),
      eq(conversationInvitations.inviteeId, req.user!.id),
      eq(conversationInvitations.status, 'PENDING'),
    )).limit(1);
    if (!invitation) return res.status(404).json({ error: 'Invitation introuvable ou déjà traitée.' });
    if (decision === 'ACCEPT') {
      const [member] = await db.select({ id: users.id, publicKeyE2ee: users.publicKeyE2ee }).from(users).where(and(
        eq(users.id, req.user!.id), eq(users.organizationId, organizationId), eq(users.isActive, true),
      )).limit(1);
      if (!member) return res.status(403).json({ error: 'Compte non autorisé dans cet établissement.' });
      if (!member.publicKeyE2ee) return res.status(409).json({ error: 'Configurez votre clé de chiffrement avant de rejoindre ce groupe.' });
    }
    const result = await db.transaction(async (tx) => {
      const [claimed] = await tx.update(conversationInvitations)
        .set({ status: decision === 'ACCEPT' ? 'ACCEPTED' : 'DECLINED', respondedAt: new Date() })
        .where(and(
          eq(conversationInvitations.id, invitation.id),
          eq(conversationInvitations.organizationId, organizationId),
          eq(conversationInvitations.inviteeId, req.user!.id),
          eq(conversationInvitations.status, 'PENDING'),
        )).returning({ conversationId: conversationInvitations.conversationId });
      if (!claimed) throw new Error('Cette invitation a déjà été traitée.');
      if (decision === 'ACCEPT') {
        await tx.insert(conversationMembers).values({
          id: 'cm_' + crypto.randomUUID(), conversationId: claimed.conversationId, userId: req.user!.id, memberRole: 'MEMBER',
        }).onConflictDoNothing();
        await tx.update(conversationMembers).set({ removedAt: null, deletedAt: null, archivedAt: null, joinedAt: new Date(), lastReadAt: null, memberRole: 'MEMBER' })
          .where(and(eq(conversationMembers.conversationId, claimed.conversationId), eq(conversationMembers.userId, req.user!.id)));
      }
      return claimed;
    });
    await db.execute(sql`UPDATE notifications SET is_read = true, read_at = NOW() WHERE organization_id = ${organizationId} AND user_id = ${req.user!.id} AND link = ${'/messagerie?invitation=' + encodeURIComponent(result.conversationId)}`);
    if (decision === 'ACCEPT') await broadcastMessagingGroupUpdate(result.conversationId, organizationId);
    await redisClient.sendSignaling(req.user!.id, {
      type: 'GROUP_INVITATION_RESOLVED',
      invitationId: invitation.id,
      conversationId: result.conversationId,
      decision,
    }).catch(() => {});
    await logAudit({ organizationId, userId: req.user!.id, action: decision === 'ACCEPT' ? 'MESSAGING_GROUP_INVITATION_ACCEPT' : 'MESSAGING_GROUP_INVITATION_DECLINE', entity: 'CONVERSATION', entityId: result.conversationId, details: 'Invitation de groupe traitée.' });
    return res.json({ accepted: decision === 'ACCEPT', declined: decision === 'DECLINE' });
  } catch (err: any) { return sendError(res, err, req, 'RESPOND_MESSAGE_GROUP_INVITATION'); }
});

apiRouter.post('/conversations/:id/members', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const { group, membership } = await loadMessagingGroupAccess(req.params.id, organizationId, req.user!.id);
    if (!group || !membership) return res.status(404).json({ error: 'Groupe introuvable ou accès refusé.' });
    if (membership.memberRole !== 'ADMIN' && group.createdBy !== req.user!.id) return res.status(403).json({ error: 'Seuls les administrateurs peuvent ajouter des membres.' });
    const rawIds = Array.isArray(req.body?.memberIds) ? req.body.memberIds : [];
    const memberIds: string[] = Array.from(new Set<string>(rawIds.map((id: unknown) => typeof id === 'string' ? id : '').filter((id: string) => id.length > 0 && id.length <= 160)));
    if (!memberIds.length || memberIds.length > 30 || memberIds.includes(req.user!.id)) return res.status(400).json({ error: 'Sélectionnez entre 1 et 30 nouveaux membres.' });
    const memberRows = await db.select({ id: users.id, publicKeyE2ee: users.publicKeyE2ee }).from(users).where(and(
      inArray(users.id, memberIds), eq(users.organizationId, organizationId), eq(users.isActive, true),
    ));
    if (memberRows.length !== memberIds.length) return res.status(400).json({ error: 'Un ou plusieurs comptes sont introuvables ou non autorisés dans cet établissement.' });
    if (memberRows.some((member) => !member.publicKeyE2ee)) return res.status(409).json({ error: 'Chaque membre doit configurer sa clé de chiffrement avant de rejoindre ce groupe.' });
    const existing = await db.select({ userId: conversationMembers.userId, removedAt: conversationMembers.removedAt }).from(conversationMembers).where(and(
      eq(conversationMembers.conversationId, group.id), inArray(conversationMembers.userId, memberIds),
    ));
    const existingIds = new Set(existing.map((member) => member.userId));
    const restoreIds = existing.filter((member) => member.removedAt !== null).map((member) => member.userId);
    const newIds = memberIds.filter((id) => !existingIds.has(id));
    const changed = restoreIds.length || newIds.length ? await db.transaction(async (tx) => {
      const restored = restoreIds.length ? await tx.update(conversationMembers).set({ removedAt: null, deletedAt: null, archivedAt: null, joinedAt: new Date(), lastReadAt: null, memberRole: 'MEMBER' })
        .where(and(eq(conversationMembers.conversationId, group.id), inArray(conversationMembers.userId, restoreIds)))
        .returning({ userId: conversationMembers.userId }) : [];
      const created = newIds.length ? await tx.insert(conversationMembers).values(newIds.map((userId) => ({
        id: 'cm_' + crypto.randomUUID(), conversationId: group.id, userId, memberRole: 'MEMBER',
      }))).onConflictDoNothing().returning({ userId: conversationMembers.userId }) : [];
      const notifyIds = [...new Set([...restored.map(({ userId }) => userId), ...created.map(({ userId }) => userId)])];
      if (notifyIds.length) await tx.insert(notifications).values(notifyIds.map((userId) => ({
        id: 'ntf_' + crypto.randomUUID(), organizationId, userId, type: 'MESSAGE',
        title: 'Groupe disponible', body: 'Votre conversation de groupe a été réactivée ou vous y avez été ajouté.',
        link: '/messagerie?conversation=' + encodeURIComponent(group.id), isRead: false,
      })));
      return notifyIds;
    }) : [];
    if (changed.length) {
      void sendMessagingPushToUsers(organizationId, changed.map((userId) => ({
        userId, notificationId: 'group_member_added_' + group.id + '_' + userId,
        title: 'Groupe disponible',
        body: 'Vous avez été ajouté à une conversation de groupe.',
        link: '/messagerie?conversation=' + encodeURIComponent(group.id),
      })));
      await broadcastMessagingGroupUpdate(group.id, organizationId);
      await logAudit({ organizationId, userId: req.user!.id, action: 'MESSAGING_GROUP_MEMBERS_ADD', entity: 'CONVERSATION', entityId: group.id, details: changed.length + ' membre(s) ajouté(s) ou réactivé(s).' });
    }
    return res.status(201).json({ added: changed.length, skipped: memberIds.length - changed.length });
  } catch (err: any) { return sendError(res, err, req, 'ADD_MESSAGE_GROUP_MEMBERS'); }
});

// Promote a current group member to administrator.
apiRouter.post('/conversations/:id/admins/:userId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const { group, membership } = await loadMessagingGroupAccess(req.params.id, organizationId, req.user!.id);
    if (!group || !membership) return res.status(404).json({ error: 'Groupe introuvable ou accès refusé.' });
    if (membership.memberRole !== 'ADMIN' && group.createdBy !== req.user!.id) return res.status(403).json({ error: 'Seuls les administrateurs peuvent nommer un administrateur.' });
    const [target] = await db.select({ id: conversationMembers.id }).from(conversationMembers).where(and(
      eq(conversationMembers.conversationId, group.id), eq(conversationMembers.userId, req.params.userId), isNull(conversationMembers.removedAt),
    )).limit(1);
    if (!target) return res.status(404).json({ error: 'Ce membre ne fait pas partie du groupe.' });
    const [promoted] = await db.update(conversationMembers).set({ memberRole: 'ADMIN' }).where(and(
      eq(conversationMembers.conversationId, group.id),
      eq(conversationMembers.userId, req.params.userId),
      isNull(conversationMembers.removedAt),
    )).returning({ id: conversationMembers.id });
    if (!promoted) return res.status(404).json({ error: 'Ce membre ne fait plus partie du groupe.' });
    await broadcastMessagingGroupUpdate(group.id, organizationId);
    await logAudit({ organizationId, userId: req.user!.id, action: 'MESSAGING_GROUP_ADMIN_PROMOTE', entity: 'CONVERSATION_MEMBER', entityId: req.params.userId, details: 'Un membre a été promu administrateur du groupe.' });
    return res.json({ promoted: true });
  } catch (err: any) { return sendError(res, err, req, 'PROMOTE_MESSAGE_GROUP_ADMIN'); }
});

// A member may leave a group; an administrator may remove another member.
// The creator must transfer ownership before leaving.
apiRouter.patch('/conversations/:id/members/:userId/role', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    const role = req.body?.role;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    if (role !== 'ADMIN' && role !== 'MEMBER') return res.status(400).json({ error: 'Rôle de groupe invalide.' });
    const { group, membership } = await loadMessagingGroupAccess(req.params.id, organizationId, req.user!.id);
    if (!group || !membership) return res.status(404).json({ error: 'Groupe introuvable ou accès refusé.' });
    if (membership.memberRole !== 'ADMIN' && group.createdBy !== req.user!.id) return res.status(403).json({ error: 'Seuls les administrateurs peuvent modifier les rôles.' });
    const rejection = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM conversations WHERE id = ${group.id} AND organization_id = ${organizationId} FOR UPDATE`);
      const [freshGroup] = await tx.select({ createdBy: conversations.createdBy }).from(conversations)
        .where(and(eq(conversations.id, group.id), eq(conversations.organizationId, organizationId))).limit(1);
      const [actor] = await tx.select({ memberRole: conversationMembers.memberRole }).from(conversationMembers)
        .where(and(eq(conversationMembers.conversationId, group.id), eq(conversationMembers.userId, req.user!.id), isNull(conversationMembers.removedAt))).limit(1);
      if (!freshGroup || !actor || (actor.memberRole !== 'ADMIN' && freshGroup.createdBy !== req.user!.id)) {
        return { status: 403, message: 'Vos droits administrateur ont changé. Rechargez le groupe.' };
      }
      if (req.params.userId === freshGroup.createdBy && role !== 'ADMIN') {
        return { status: 409, message: 'Le créateur doit transférer la propriété avant de perdre son rôle administrateur.' };
      }
      const [target] = await tx.select({ id: conversationMembers.id, memberRole: conversationMembers.memberRole }).from(conversationMembers)
        .where(and(eq(conversationMembers.conversationId, group.id), eq(conversationMembers.userId, req.params.userId), isNull(conversationMembers.removedAt))).limit(1);
      if (!target) return { status: 404, message: 'Ce membre ne fait pas partie du groupe.' };
      if (target.memberRole === 'ADMIN' && role === 'MEMBER') {
        const admins = await tx.select({ id: conversationMembers.id }).from(conversationMembers)
          .where(and(eq(conversationMembers.conversationId, group.id), eq(conversationMembers.memberRole, 'ADMIN'), isNull(conversationMembers.removedAt)));
        if (admins.length <= 1) return { status: 409, message: 'Le groupe doit conserver au moins un administrateur.' };
      }
      await tx.update(conversationMembers).set({ memberRole: role }).where(eq(conversationMembers.id, target.id));
      return null;
    });
    if (rejection) return res.status(rejection.status).json({ error: rejection.message });
    await broadcastMessagingGroupUpdate(group.id, organizationId);
    await logAudit({ organizationId, userId: req.user!.id, action: 'MESSAGING_GROUP_MEMBER_ROLE_CHANGE', entity: 'CONVERSATION_MEMBER', entityId: req.params.userId, details: 'Rôle de membre du groupe modifié en ' + role + '.' });
    return res.json({ updated: true, role });
  } catch (err: any) { return sendError(res, err, req, 'UPDATE_MESSAGE_GROUP_MEMBER_ROLE'); }
});

apiRouter.post('/conversations/:id/transfer-ownership', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    const targetUserId = typeof req.body?.targetUserId === 'string' ? req.body.targetUserId : '';
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const { group, membership } = await loadMessagingGroupAccess(req.params.id, organizationId, req.user!.id);
    if (!group || !membership) return res.status(404).json({ error: 'Groupe introuvable ou accès refusé.' });
    if (group.createdBy !== req.user!.id) return res.status(403).json({ error: 'Seul le créateur actuel peut transférer la propriété du groupe.' });
    if (!targetUserId || targetUserId === req.user!.id || targetUserId.length > 160) return res.status(400).json({ error: 'Choisissez un autre membre du groupe.' });
    const [target] = await db.select({ id: conversationMembers.id }).from(conversationMembers)
      .innerJoin(users, and(eq(users.id, conversationMembers.userId), eq(users.organizationId, organizationId), eq(users.isActive, true)))
      .where(and(eq(conversationMembers.conversationId, group.id), eq(conversationMembers.userId, targetUserId), isNull(conversationMembers.removedAt))).limit(1);
    if (!target) return res.status(404).json({ error: 'Le nouveau propriétaire doit être un membre actif du même établissement.' });
    const transferResult = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM conversations WHERE id = ${group.id} AND organization_id = ${organizationId} FOR UPDATE`);
      const [freshGroup] = await tx.select({ createdBy: conversations.createdBy }).from(conversations)
        .where(and(eq(conversations.id, group.id), eq(conversations.organizationId, organizationId), eq(conversations.isGroup, true))).limit(1);
      if (!freshGroup || freshGroup.createdBy !== req.user!.id) return { status: 409, message: 'La propriété du groupe a déjà changé. Rechargez le groupe.' };
      const [freshTarget] = await tx.select({ id: conversationMembers.id }).from(conversationMembers)
        .innerJoin(users, and(eq(users.id, conversationMembers.userId), eq(users.organizationId, organizationId), eq(users.isActive, true)))
        .where(and(eq(conversationMembers.conversationId, group.id), eq(conversationMembers.userId, targetUserId), isNull(conversationMembers.removedAt))).limit(1);
      if (!freshTarget) return { status: 404, message: 'Le nouveau propriétaire ne fait plus partie du groupe.' };
      const [updated] = await tx.update(conversations).set({ createdBy: targetUserId }).where(and(
        eq(conversations.id, group.id), eq(conversations.organizationId, organizationId), eq(conversations.createdBy, req.user!.id),
      )).returning({ id: conversations.id });
      if (!updated) return { status: 409, message: 'La propriété du groupe a déjà été transférée par une autre session.' };
      await tx.update(conversationMembers).set({ memberRole: 'ADMIN' }).where(eq(conversationMembers.id, freshTarget.id));
      return null;
    });
    if (transferResult) return res.status(transferResult.status).json({ error: transferResult.message });
    await broadcastMessagingGroupUpdate(group.id, organizationId);
    await logAudit({ organizationId, userId: req.user!.id, action: 'MESSAGING_GROUP_OWNERSHIP_TRANSFER', entity: 'CONVERSATION', entityId: group.id, details: 'Propriété du groupe transférée à un membre actif.' });
    return res.json({ transferred: true, newOwnerId: targetUserId });
  } catch (err: any) { return sendError(res, err, req, 'TRANSFER_MESSAGE_GROUP_OWNERSHIP'); }
});

apiRouter.delete('/conversations/:id/members/:userId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const { group, membership } = await loadMessagingGroupAccess(req.params.id, organizationId, req.user!.id);
    if (!group || !membership) return res.status(404).json({ error: 'Groupe introuvable ou accès refusé.' });
    const targetUserId = req.params.userId;
    const isSelfLeaving = targetUserId === req.user!.id;
    if (!isSelfLeaving && membership.memberRole !== 'ADMIN' && group.createdBy !== req.user!.id) return res.status(403).json({ error: 'Seuls les administrateurs peuvent retirer un membre.' });
    const rejection = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM conversations WHERE id = ${group.id} AND organization_id = ${organizationId} FOR UPDATE`);
      const [freshGroup] = await tx.select({ createdBy: conversations.createdBy }).from(conversations)
        .where(and(eq(conversations.id, group.id), eq(conversations.organizationId, organizationId))).limit(1);
      const [actor] = await tx.select({ memberRole: conversationMembers.memberRole }).from(conversationMembers)
        .where(and(eq(conversationMembers.conversationId, group.id), eq(conversationMembers.userId, req.user!.id), isNull(conversationMembers.removedAt))).limit(1);
      if (!freshGroup || !actor) return { status: 404, message: 'Groupe introuvable ou accès refusé.' };
      if (!isSelfLeaving && actor.memberRole !== 'ADMIN' && freshGroup.createdBy !== req.user!.id) {
        return { status: 403, message: 'Seuls les administrateurs peuvent retirer un membre.' };
      }
      if (targetUserId === freshGroup.createdBy) {
        return { status: 409, message: 'Le créateur doit transférer la propriété du groupe avant de le quitter.' };
      }
      const [target] = await tx.select({ id: conversationMembers.id, memberRole: conversationMembers.memberRole }).from(conversationMembers)
        .where(and(eq(conversationMembers.conversationId, group.id), eq(conversationMembers.userId, targetUserId), isNull(conversationMembers.removedAt))).limit(1);
      if (!target) return { status: 404, message: 'Ce membre ne fait pas partie du groupe.' };
      if (target.memberRole === 'ADMIN') {
        const otherAdmins = await tx.select({ id: conversationMembers.id }).from(conversationMembers)
          .where(and(eq(conversationMembers.conversationId, group.id), eq(conversationMembers.memberRole, 'ADMIN'), isNull(conversationMembers.removedAt)));
        if (otherAdmins.length <= 1) return { status: 409, message: 'Nommez un autre administrateur avant de retirer ce dernier administrateur.' };
      }
      await tx.update(conversationMembers).set({ removedAt: new Date(), archivedAt: null, lastReadAt: null }).where(eq(conversationMembers.id, target.id));
      return null;
    });
    if (rejection) return res.status(rejection.status).json({ error: rejection.message });
    try {
      await db.execute(sql`UPDATE notifications SET is_read = true, read_at = NOW()
        WHERE organization_id = ${organizationId} AND user_id = ${targetUserId} AND type = 'MESSAGE'
        AND link LIKE ${'/messagerie?conversation=' + encodeURIComponent(group.id) + '%'}`);
    } catch (notificationCleanupError: any) {
      console.warn('[MESSAGING_GROUP] Unable to clear removed-member notifications:', notificationCleanupError?.name || 'UnknownError');
    }
    await redisClient.sendSignaling(targetUserId, {
      type: 'GROUP_MEMBER_REMOVED',
      conversationId: group.id,
      by: req.user!.id,
      selfLeft: isSelfLeaving,
    }).catch(() => {});
    const activeCalls = await db.select({ id: calls.id }).from(calls).where(and(
      eq(calls.organizationId, organizationId), eq(calls.conversationId, group.id), inArray(calls.status, ['INITIATED', 'ACCEPTED']),
    ));
    for (const activeCall of activeCalls) {
      const [removedParticipant] = await db.update(callParticipants).set({ status: 'LEFT' }).where(and(
        eq(callParticipants.callId, activeCall.id), eq(callParticipants.userId, targetUserId), eq(callParticipants.status, 'CONNECTED'),
      )).returning({ id: callParticipants.id });
      if (!removedParticipant) continue;
      const remaining = await db.select({ userId: callParticipants.userId }).from(callParticipants)
        .innerJoin(users, and(eq(users.id, callParticipants.userId), eq(users.organizationId, organizationId), eq(users.isActive, true)))
        .where(and(eq(callParticipants.callId, activeCall.id), eq(callParticipants.status, 'CONNECTED')));
      await Promise.allSettled([
        redisClient.sendSignaling(targetUserId, { type: 'MSG_CALL_KICKED', callId: activeCall.id, by: req.user!.id }),
        ...remaining.map((peer) => redisClient.sendSignaling(peer.userId, { type: 'MSG_CALL_PEER_LEFT', callId: activeCall.id, userId: targetUserId })),
      ]);
      if (!remaining.length) await db.update(calls).set({ status: 'ENDED', endedAt: new Date() }).where(eq(calls.id, activeCall.id));
    }
    await broadcastMessagingGroupUpdate(group.id, organizationId);
    await logAudit({ organizationId, userId: req.user!.id, action: isSelfLeaving ? 'MESSAGING_GROUP_MEMBER_LEAVE' : 'MESSAGING_GROUP_MEMBER_REMOVE', entity: 'CONVERSATION', entityId: group.id, details: isSelfLeaving ? 'Un membre a quitté le groupe.' : 'Un administrateur a retiré un membre du groupe.' });
    return res.json({ removed: true, left: isSelfLeaving });
  } catch (err: any) { return sendError(res, err, req, 'REMOVE_MESSAGE_GROUP_MEMBER'); }
});

// Send Message (Ciphertext payload for E2EE)
const handleSendMessage = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const conversationId = req.params.id || req.body?.conversationId;
    const { ciphertext, iv, senderPublicKey, attachmentUrl } = req.body || {};
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') {
      return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    }
    if (typeof conversationId !== 'string' || !conversationId || conversationId.length > 160 ||
        typeof ciphertext !== 'string' || !ciphertext || ciphertext.length > 200000 ||
        typeof iv !== 'string' || !iv || iv.length > 256 ||
        typeof senderPublicKey !== 'string' || !senderPublicKey || senderPublicKey.length > 12000 ||
        (attachmentUrl !== undefined && (typeof attachmentUrl !== 'string' || attachmentUrl.length > 2048))) {
      return res.status(400).json({ error: 'Payload E2EE invalide ou trop volumineux.' });
    }

    let safeAttachmentUrl = '';
    let messagingAttachmentId: string | null = null;
    let messagingAttachmentMimeType: string | null = null;
    let messagingAttachmentFileName: string | null = null;
    if (typeof attachmentUrl === 'string' && attachmentUrl.trim()) {
      const messagingMatch = /^\/api\/messaging\/attachments\/([A-Za-z0-9_-]+)\/download$/.exec(attachmentUrl);
      if (messagingMatch) {
        const [ownedAttachment] = await db.select({ id: messagingAttachments.id, mimeType: messagingAttachments.mimeType, fileName: messagingAttachments.fileName }).from(messagingAttachments)
          .where(and(eq(messagingAttachments.id, messagingMatch[1]), eq(messagingAttachments.organizationId, organizationId), eq(messagingAttachments.conversationId, conversationId), eq(messagingAttachments.uploadedBy, req.user!.id), isNull(messagingAttachments.messageId))).limit(1);
        if (!ownedAttachment) return res.status(404).json({ error: 'Pièce jointe introuvable ou déjà utilisée.' });
        messagingAttachmentId = ownedAttachment.id;
        messagingAttachmentMimeType = ownedAttachment.mimeType;
        messagingAttachmentFileName = ownedAttachment.fileName;
        safeAttachmentUrl = '/api/messaging/attachments/' + ownedAttachment.id + '/download';
      } else {
        const prefix = '/api/documents/'; const suffix = '/download';
        const protectedId = attachmentUrl.startsWith(prefix) && attachmentUrl.endsWith(suffix) ? attachmentUrl.slice(prefix.length, -suffix.length) : '';
        const isProtectedId = /^[A-Za-z0-9_-]+$/.test(protectedId);
        const [attachmentDocument] = await db.select({ id: documents.id, studentId: documents.studentId }).from(documents)
          .where(and(eq(documents.organizationId, organizationId), isProtectedId ? eq(documents.id, protectedId) : eq(documents.fileUrl, attachmentUrl))).limit(1);
        if (!attachmentDocument) return res.status(404).json({ error: 'Pièce jointe introuvable dans votre établissement.' });
        const canReadAttachment = await requireDocumentAccess(req.user!, attachmentDocument.id);
        if (!canReadAttachment) return res.status(403).json({ error: 'Accès refusé à cette pièce jointe.' });
        safeAttachmentUrl = prefix + attachmentDocument.id + suffix;
      }
    }

    // Resolve the conversation inside the authenticated user's tenant before checking membership.
    const [conversation] = await db
      .select({ id: conversations.id, isGroup: conversations.isGroup })
      .from(conversations)
      .where(and(eq(conversations.id, conversationId), eq(conversations.organizationId, organizationId)))
      .limit(1);
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation introuvable.' });
    }

    const [sender] = await db
      .select({ id: users.id, publicKeyE2ee: users.publicKeyE2ee })
      .from(users)
      .where(and(eq(users.id, req.user!.id), eq(users.organizationId, organizationId)))
      .limit(1);
    if (!sender) {
      return res.status(403).json({ error: 'Compte utilisateur hors de cet établissement.' });
    }

    const [membership] = await db
      .select({ id: conversationMembers.id })
      .from(conversationMembers)
      .where(and(eq(conversationMembers.conversationId, conversationId), eq(conversationMembers.userId, req.user!.id), isNull(conversationMembers.removedAt)))
      .limit(1);
    if (!membership) {
      return res.status(403).json({ error: 'Accès non autorisé à cette conversation.' });
    }
    if (!sender.publicKeyE2ee || sender.publicKeyE2ee !== senderPublicKey) {
      return res.status(403).json({ error: 'La clé publique de l’expéditeur ne correspond pas au compte authentifié.' });
    }
    if (!conversation.isGroup) {
      const [peer] = await db.select({ userId: conversationMembers.userId }).from(conversationMembers)
        .innerJoin(users, and(eq(users.id, conversationMembers.userId), eq(users.organizationId, organizationId), eq(users.isActive, true)))
        .where(and(eq(conversationMembers.conversationId, conversationId), sql`${conversationMembers.userId} <> ${req.user!.id}`, isNull(conversationMembers.removedAt))).limit(1);
      if (peer) {
        const [blocked] = await db.select({ id: messagingUserBlocks.id }).from(messagingUserBlocks).where(and(
          eq(messagingUserBlocks.organizationId, organizationId),
          or(
            and(eq(messagingUserBlocks.blockerId, req.user!.id), eq(messagingUserBlocks.blockedUserId, peer.userId)),
            and(eq(messagingUserBlocks.blockerId, peer.userId), eq(messagingUserBlocks.blockedUserId, req.user!.id)),
          ),
        )).limit(1);
        if (blocked) return res.status(403).json({ error: 'La messagerie privée entre ces deux comptes est indisponible.' });
      }
    }
    if (conversation.isGroup) {
      if (iv !== 'group-envelope-v1') return res.status(400).json({ error: 'Format de chiffrement de groupe invalide.' });
      let envelopes: Record<string, { ciphertext: string; iv: string }>;
      try { envelopes = JSON.parse(ciphertext); } catch { return res.status(400).json({ error: 'Enveloppes de chiffrement de groupe invalides.' }); }
      if (!envelopes || typeof envelopes !== 'object' || Array.isArray(envelopes)) return res.status(400).json({ error: 'Enveloppes de chiffrement de groupe invalides.' });
      const members = await db.select({ userId: conversationMembers.userId }).from(conversationMembers)
        .innerJoin(users, and(eq(users.id, conversationMembers.userId), eq(users.organizationId, organizationId), eq(users.isActive, true)))
        .where(and(eq(conversationMembers.conversationId, conversationId), isNull(conversationMembers.removedAt)));
      const expectedIds = new Set(members.map(member => member.userId));
      const suppliedIds = Object.keys(envelopes);
      if (expectedIds.size !== suppliedIds.length || suppliedIds.some(id => !expectedIds.has(id)) ||
          Object.values(envelopes).some(envelope => !envelope || typeof envelope.ciphertext !== 'string' ||
            !/^[A-Za-z0-9+/]+={0,2}$/.test(envelope.ciphertext) || envelope.ciphertext.length > 20000 ||
            typeof envelope.iv !== 'string' || !/^[A-Za-z0-9+/]{16}$/.test(envelope.iv))) {
        return res.status(400).json({ error: 'Les clés chiffrées doivent correspondre exactement aux membres actifs du groupe.' });
      }
    } else if (iv === 'group-envelope-v1' || !/^[A-Za-z0-9+/]{16}$/.test(iv) || !/^[A-Za-z0-9+/]+={0,2}$/.test(ciphertext)) {
      return res.status(400).json({ error: 'Format de chiffrement individuel invalide.' });
    }

    const id = 'msg_' + crypto.randomUUID();
    let realtimeRecipientIds: string[] = [];
    const realtimeNotificationIds: Record<string, string> = {};
    await db.transaction(async (tx) => {
      await tx.insert(messages).values({
        id,
        conversationId,
        senderId: req.user!.id,
        ciphertext,
        iv,
        senderPublicKey,
        attachmentUrl: safeAttachmentUrl,
        isRead: false,
      });
      if (messagingAttachmentId) {
        const [linked] = await tx.update(messagingAttachments).set({ messageId: id }).where(and(
          eq(messagingAttachments.id, messagingAttachmentId),
          eq(messagingAttachments.organizationId, organizationId),
          eq(messagingAttachments.conversationId, conversationId),
          eq(messagingAttachments.uploadedBy, req.user!.id),
          isNull(messagingAttachments.messageId),
        )).returning({ id: messagingAttachments.id });
        if (!linked) throw new Error('La pièce jointe a déjà été utilisée ou n’est plus disponible.');
      }
      await tx.update(conversationMembers).set({ archivedAt: null }).where(and(eq(conversationMembers.conversationId, conversationId), isNull(conversationMembers.removedAt), sql`${conversationMembers.archivedAt} IS NOT NULL`));
      const recipients = await tx.select({ userId: conversationMembers.userId })
        .from(conversationMembers)
        .innerJoin(users, and(eq(users.id, conversationMembers.userId), eq(users.organizationId, organizationId), eq(users.isActive, true)))
        .where(and(eq(conversationMembers.conversationId, conversationId), sql`${conversationMembers.userId} <> ${req.user!.id}`, isNull(conversationMembers.removedAt)));
      realtimeRecipientIds = [...new Set([...recipients.map(({ userId }) => userId), req.user!.id])];
      if (recipients.length) {
        const notificationRows = recipients.map(({ userId }) => {
          const notificationId = 'ntf_' + crypto.randomUUID();
          realtimeNotificationIds[userId] = notificationId;
          return {
            id: notificationId,
            organizationId,
            userId,
            type: 'MESSAGE',
            title: 'Nouveau message',
            body: 'Vous avez reçu un nouveau message chiffré.',
            link: '/messagerie?conversation=' + encodeURIComponent(conversationId),
            isRead: false,
          };
        });
        await tx.insert(notifications).values(notificationRows);
      }
    });

    await Promise.allSettled(realtimeRecipientIds.map((recipientId) => redisClient.sendSignaling(recipientId, {
      type: 'NEW_MESSAGE', conversationId, messageId: id, notificationId: realtimeNotificationIds[recipientId], senderId: req.user!.id,
    })));
    const messagePushTargets = Object.entries(realtimeNotificationIds).map(([userId, notificationId]) => ({
      userId, notificationId, title: 'Nouveau message',
      body: 'Vous avez reçu un nouveau message chiffré.',
      link: '/messagerie?conversation=' + encodeURIComponent(conversationId),
    }));
    void sendMessagingPushToUsers(organizationId, messagePushTargets);

    return res.status(201).json({ id, conversationId, senderId: req.user!.id, ciphertext, iv, senderPublicKey, attachmentUrl: safeAttachmentUrl, attachmentId: messagingAttachmentId, attachmentMimeType: messagingAttachmentMimeType, attachmentFileName: messagingAttachmentFileName, readReceiptCount: 0, createdAt: new Date().toISOString() });
  } catch (err: any) {
    return sendError(res, err, req, 'SEND_MESSAGE');
  }
};

apiRouter.get('/messaging/notifications', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const notificationFilter = and(
      eq(notifications.organizationId, organizationId),
      eq(notifications.userId, req.user!.id),
      eq(notifications.type, 'MESSAGE'),
      eq(notifications.isRead, false),
    );
    const [countResult, rows] = await Promise.all([
      db.select({ count: count() }).from(notifications).where(notificationFilter),
      db.select({
        id: notifications.id, title: notifications.title, body: notifications.body,
        link: notifications.link, isRead: notifications.isRead, createdAt: notifications.createdAt,
      }).from(notifications).where(notificationFilter).orderBy(desc(notifications.createdAt)).limit(30),
    ]);
    return res.json({ unreadCount: Number(countResult[0]?.count || 0), notifications: rows });
  } catch (err: any) { return sendError(res, err, req, 'GET_MESSAGING_NOTIFICATIONS'); }
});

apiRouter.get('/messaging/push/config', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  if (!req.user?.organizationId || req.user.scope === 'PLATFORM') {
    return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
  }
  const publicKey = getWebPushPublicKey();
  const endpoint = typeof req.query.endpoint === 'string' ? req.query.endpoint : '';
  const [subscription] = endpoint && endpoint.length <= 2048 && isAllowedPushEndpoint(endpoint)
    ? await db.select({ id: messagingPushSubscriptions.id }).from(messagingPushSubscriptions).where(and(
        eq(messagingPushSubscriptions.organizationId, req.user.organizationId),
        eq(messagingPushSubscriptions.userId, req.user.id),
        eq(messagingPushSubscriptions.endpoint, endpoint),
      )).limit(1)
    : [];
  return res.json({
    enabled: isWebPushConfigured(),
    publicKey,
    subscribed: Boolean(subscription),
  });
});

apiRouter.post('/messaging/push/subscriptions', requireAuth, messagingSendRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const body = req.body || {};
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint.trim() : '';
    const p256dh = typeof body.keys?.p256dh === 'string' ? body.keys.p256dh : '';
    const auth = typeof body.keys?.auth === 'string' ? body.keys.auth : '';
    let endpointUrl: URL;
    try { endpointUrl = new URL(endpoint); } catch { return res.status(400).json({ error: 'Point de terminaison push invalide.' }); }
    const p256dhBytes = /^[A-Za-z0-9_-]{80,100}$/.test(p256dh) ? Buffer.from(p256dh, 'base64url') : Buffer.alloc(0);
    const authBytes = /^[A-Za-z0-9_-]{16,64}$/.test(auth) ? Buffer.from(auth, 'base64url') : Buffer.alloc(0);
    if (!isAllowedPushEndpoint(endpoint) || endpointUrl.protocol !== 'https:' || endpoint.length > 2048 ||
        p256dhBytes.length !== 65 || p256dhBytes[0] !== 4 || authBytes.length !== 16) {
      return res.status(400).json({ error: 'Abonnement push invalide.' });
    }
    const [existing] = await db.select({
      id: messagingPushSubscriptions.id,
      userId: messagingPushSubscriptions.userId,
      organizationId: messagingPushSubscriptions.organizationId,
    }).from(messagingPushSubscriptions).where(eq(messagingPushSubscriptions.endpoint, endpoint)).limit(1);
    if (existing && (existing.userId !== req.user!.id || existing.organizationId !== organizationId)) {
      return res.status(409).json({ error: 'Cet appareil est déjà associé à un autre compte.' });
    }
    if (existing) {
      await db.update(messagingPushSubscriptions).set({ p256dh, auth, updatedAt: new Date() }).where(and(
        eq(messagingPushSubscriptions.id, existing.id),
        eq(messagingPushSubscriptions.userId, req.user!.id),
        eq(messagingPushSubscriptions.organizationId, organizationId),
      ));
    } else {
      await db.insert(messagingPushSubscriptions).values({
        id: 'mps_' + crypto.randomUUID(), organizationId, userId: req.user!.id,
        endpoint, p256dh, auth,
      }).onConflictDoNothing({ target: messagingPushSubscriptions.endpoint });
      const [owner] = await db.select({ userId: messagingPushSubscriptions.userId, organizationId: messagingPushSubscriptions.organizationId })
        .from(messagingPushSubscriptions).where(eq(messagingPushSubscriptions.endpoint, endpoint)).limit(1);
      if (!owner || owner.userId !== req.user!.id || owner.organizationId !== organizationId) {
        return res.status(409).json({ error: 'Cet appareil est déjà associé à un autre compte.' });
      }
    }
    return res.status(201).json({ subscribed: true });
  } catch (err: any) { return sendError(res, err, req, 'REGISTER_MESSAGING_PUSH'); }
});

apiRouter.delete('/messaging/push/subscriptions', requireAuth, messagingSendRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    if (!endpoint || endpoint.length > 2048) return res.status(400).json({ error: 'Point de terminaison push invalide.' });
    await db.delete(messagingPushSubscriptions).where(and(
      eq(messagingPushSubscriptions.endpoint, endpoint),
      eq(messagingPushSubscriptions.userId, req.user!.id),
      eq(messagingPushSubscriptions.organizationId, organizationId),
    ));
    return res.json({ subscribed: false });
  } catch (err: any) { return sendError(res, err, req, 'REMOVE_MESSAGING_PUSH'); }
});

// Private media upload. The raw parser is scoped to this binary endpoint.
apiRouter.post('/conversations/:id/attachments', requireAuth, messagingUploadRateLimiter, express.raw({ type: 'application/octet-stream', limit: '16mb' }), async (req: AuthenticatedRequest, res: Response) => {
  let uploaded: Awaited<ReturnType<typeof uploadFile>> | null = null;
  let createdAttachmentId: string | null = null;
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const [membership] = await db.select({ id: conversationMembers.id }).from(conversationMembers)
      .innerJoin(conversations, eq(conversations.id, conversationMembers.conversationId))
      .where(and(eq(conversationMembers.conversationId, req.params.id), eq(conversationMembers.userId, req.user!.id), eq(conversations.organizationId, organizationId), isNull(conversationMembers.removedAt))).limit(1);
    if (!membership) return res.status(404).json({ error: 'Conversation introuvable ou accès refusé.' });
    if (!Buffer.isBuffer(req.body) || req.body.length < 1 || req.body.length > 15 * 1024 * 1024) return res.status(413).json({ error: 'Fichier vide ou supérieur à 15 Mo.' });
    let fileName = '';
    try { fileName = decodeURIComponent(String(req.headers['x-file-name'] || '')); } catch { return res.status(400).json({ error: 'Nom de fichier invalide.' }); }
    const rawExt = fileName.slice(fileName.lastIndexOf('.')).toLowerCase();
    const ext = rawExt.length <= 8 ? rawExt : '';
    const declaredMime = String(req.headers['x-file-mime'] || '').toLowerCase().split(';')[0].trim();
    const safeBase = fileName.slice(fileName.lastIndexOf('/') + 1, fileName.lastIndexOf('.') >= 0 ? fileName.lastIndexOf('.') : undefined).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
    if (!safeBase || !ext) return res.status(400).json({ error: 'Nom de fichier invalide.' });
    const safeFileName = safeBase + ext;
    if (String(req.headers['x-file-encrypted'] || '') !== 'e2ee-v1') return res.status(415).json({ error: 'Les pièces jointes doivent être chiffrées avant leur téléversement.' });
    const allowedMimeByExtension: Record<string, string> = {
      '.pdf':'application/pdf','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.avif':'image/avif','.heic':'image/heic','.heif':'image/heif',
      '.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','.pptx':'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      '.doc':'application/msword','.xls':'application/vnd.ms-excel','.ppt':'application/vnd.ms-powerpoint','.odt':'application/vnd.oasis.opendocument.text','.ods':'application/vnd.oasis.opendocument.spreadsheet','.odp':'application/vnd.oasis.opendocument.presentation','.txt':'text/plain','.csv':'text/csv',
      '.mp4':'video/mp4','.mov':'video/quicktime','.webm':declaredMime === 'video/webm' ? 'video/webm' : 'audio/webm',
      '.ogg':'audio/ogg','.wav':'audio/wav','.mp3':'audio/mpeg','.m4a':'audio/mp4',
    };
    if (!allowedMimeByExtension[ext] || allowedMimeByExtension[ext] !== declaredMime) return res.status(415).json({ error: 'Type de fichier non autorisé.' });
    let envelope: any;
    try { envelope = JSON.parse(req.body.toString('utf8')); } catch { return res.status(400).json({ error: 'Conteneur chiffré invalide.' }); }
    if (envelope?.v !== 2 || envelope?.mimeType !== declaredMime || !envelope?.fileName || typeof envelope.fileName !== 'object' || typeof envelope.fileName.ciphertext !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(envelope.fileName.ciphertext) || envelope.fileName.ciphertext.length > 2048 || typeof envelope.fileName.iv !== 'string' || !/^[A-Za-z0-9+/]{16}$/.test(envelope.fileName.iv) || !envelope.envelopes || typeof envelope.envelopes !== 'object' || Array.isArray(envelope.envelopes) || typeof envelope?.payload?.ciphertext !== 'string' || envelope.payload.ciphertext.length > 19000000 || typeof envelope?.payload?.iv !== 'string' || envelope.payload.iv.length > 128) {
      return res.status(400).json({ error: 'Enveloppe de chiffrement invalide.' });
    }
    if (!Number.isSafeInteger(envelope.fileSize) || envelope.fileSize < 1 || envelope.fileSize > 10 * 1024 * 1024 ||
        typeof envelope.payload.ciphertext !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(envelope.payload.ciphertext) ||
        typeof envelope.payload.iv !== 'string' || !/^[A-Za-z0-9+/]{16}$/.test(envelope.payload.iv) || Buffer.from(envelope.payload.ciphertext, 'base64').length !== envelope.fileSize + 16) {
      return res.status(400).json({ error: 'Contenu chiffré ou taille du fichier invalide.' });
    }
    const envelopeEntries = Object.entries(envelope.envelopes as Record<string, { ciphertext: string; iv: string }>);
    if (!envelopeEntries.length || envelopeEntries.length > 100 || envelopeEntries.some(([recipientId, value]) =>
      !/^[A-Za-z0-9_-]{1,160}$/.test(recipientId) || !value || typeof value.ciphertext !== 'string' ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(value.ciphertext) || value.ciphertext.length > 20000 ||
      typeof value.iv !== 'string' || !/^[A-Za-z0-9+/]{16}$/.test(value.iv))) {
      return res.status(400).json({ error: 'Clés de chiffrement des destinataires invalides.' });
    }
    const currentMembers = await db.select({ userId: conversationMembers.userId }).from(conversationMembers)
      .innerJoin(users, and(eq(users.id, conversationMembers.userId), eq(users.organizationId, organizationId), eq(users.isActive, true)))
      .where(and(eq(conversationMembers.conversationId, req.params.id), isNull(conversationMembers.removedAt)));
    const expectedRecipientIds = new Set<string>(currentMembers.map(member => String(member.userId)));
    const suppliedRecipientIds = new Set<string>(envelopeEntries.map(([recipientId]) => String(recipientId)));
    if (expectedRecipientIds.size !== suppliedRecipientIds.size || [...expectedRecipientIds].some(id => !suppliedRecipientIds.has(id))) {
      return res.status(409).json({ error: 'La clé du fichier doit être enveloppée pour chaque membre actuel de la conversation, et uniquement pour eux.' });
    }
    const verifiedMime = declaredMime;
    uploaded = await uploadFile({ fileName: safeFileName, buffer: req.body, contentType: 'application/octet-stream', organizationId, category: 'MESSAGING' });
    const id = 'matt_' + crypto.randomUUID();
    const storageUrl = uploaded.storageType === 'S3' ? uploaded.storageKey : uploaded.storageType === 'LOCAL' ? uploaded.storageKey : uploaded.fileUrl;
    await db.insert(messagingAttachments).values({ id, organizationId, conversationId: req.params.id, uploadedBy: req.user!.id, fileName: safeFileName, mimeType: verifiedMime, fileSize: envelope.fileSize, storageUrl, storageType: uploaded.storageType });
    createdAttachmentId = id;
    await logAudit({ organizationId, userId: req.user!.id, action: 'MESSAGING_ATTACHMENT_UPLOAD', entity: 'MESSAGING_ATTACHMENT', entityId: id, details: 'Pièce jointe de messagerie téléversée (' + verifiedMime + ', ' + envelope.fileSize + ' octets en clair).'  });
    return res.status(201).json({ id, fileName: safeFileName, mimeType: verifiedMime, fileSize: envelope.fileSize, attachmentUrl: '/api/messaging/attachments/' + id + '/download' });
  } catch (err: any) {
    if (createdAttachmentId && req.user?.organizationId) {
      try { await db.delete(messagingAttachments).where(and(eq(messagingAttachments.id, createdAttachmentId), eq(messagingAttachments.organizationId, req.user.organizationId))); }
      catch (cleanupError) { console.error('[MESSAGING_ATTACHMENT_ROW_ROLLBACK_FAILED]', cleanupError); }
    }
    if (uploaded) { try { await deleteFile(uploaded.fileUrl, req.user?.organizationId || ''); } catch (cleanupError) { console.error('[MESSAGING_ATTACHMENT_ROLLBACK_FAILED]', cleanupError); } }
    return sendError(res, err, req, 'UPLOAD_MESSAGING_ATTACHMENT');
  }
});

export async function processPendingMessagingAttachmentDeletions(): Promise<void> {
  const staleLockBefore = new Date(Date.now() - 5 * 60 * 1000);
  const candidates = await db.select({
    id: messagingAttachmentDeletionJobs.id,
    organizationId: messagingAttachmentDeletionJobs.organizationId,
    storageUrl: messagingAttachmentDeletionJobs.storageUrl,
  }).from(messagingAttachmentDeletionJobs)
    .where(or(isNull(messagingAttachmentDeletionJobs.lockedAt), lt(messagingAttachmentDeletionJobs.lockedAt, staleLockBefore)))
    .orderBy(asc(messagingAttachmentDeletionJobs.createdAt))
    .limit(10);

  for (const job of candidates) {
    const [claimed] = await db.update(messagingAttachmentDeletionJobs)
      .set({ lockedAt: new Date() })
      .where(and(
        eq(messagingAttachmentDeletionJobs.id, job.id),
        or(isNull(messagingAttachmentDeletionJobs.lockedAt), lt(messagingAttachmentDeletionJobs.lockedAt, staleLockBefore)),
      ))
      .returning({ id: messagingAttachmentDeletionJobs.id });
    if (!claimed) continue;

    try {
      const remoteRef = parseStorageReference(job.storageUrl);
      if (remoteRef && ['APPWRITE', 'SUPABASE', 'UPSTASH'].includes(remoteRef.provider)) {
        if (remoteRef.provider !== job.storageType) throw new Error('Le fournisseur de stockage ne correspond pas à la tâche de nettoyage.');
        // The outbox row was created from a tenant-scoped attachment row. Allow
        // untracked deletion so a retry remains idempotent after metadata removal.
        await deleteRemoteObject(remoteRef.provider, remoteRef.key, job.organizationId, true);
      } else {
        await deleteFile(job.storageUrl, job.organizationId);
      }
      await db.delete(messagingAttachmentDeletionJobs).where(eq(messagingAttachmentDeletionJobs.id, job.id));
    } catch (error: any) {
      const message = String(error?.name || 'StorageDeletionError').slice(0, 100);
      await db.update(messagingAttachmentDeletionJobs).set({
        attempts: sql`${messagingAttachmentDeletionJobs.attempts} + 1`,
        // Keep the claim timestamp so persistent provider failures are retried
        // after the five-minute stale-lock window instead of every worker tick.
        lockedAt: new Date(),
        lastError: message,
      }).where(eq(messagingAttachmentDeletionJobs.id, job.id));
      console.error('[MESSAGING_ATTACHMENT_CLEANUP_RETRY]', {
        jobId: job.id,
        organizationId: job.organizationId,
        errorName: error?.name || 'UnknownError',
      });
    }
  }
}

apiRouter.delete('/messaging/attachments/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const outcome = await db.transaction(async (tx) => {
      // Lock the attachment row so a concurrent message-link transaction cannot
      // attach it after its storage object has been queued for deletion.
      await tx.execute(sql`SELECT id FROM messaging_attachments
        WHERE id = ${req.params.id} AND organization_id = ${organizationId}
        FOR UPDATE`);
      const [row] = await tx.select({
        id: messagingAttachments.id,
        storageUrl: messagingAttachments.storageUrl,
        storageType: messagingAttachments.storageType,
        uploadedBy: messagingAttachments.uploadedBy,
        messageId: messagingAttachments.messageId,
      }).from(messagingAttachments)
        .innerJoin(conversationMembers, and(
          eq(conversationMembers.conversationId, messagingAttachments.conversationId),
          eq(conversationMembers.userId, req.user!.id),
          isNull(conversationMembers.removedAt),
        ))
        .where(and(
          eq(messagingAttachments.id, req.params.id),
          eq(messagingAttachments.organizationId, organizationId),
        ))
        .limit(1);
      if (!row) return { kind: 'missing' as const };
      if (row.uploadedBy !== req.user!.id || row.messageId) return { kind: 'conflict' as const };

      const jobId = 'madel_' + crypto.randomUUID();
      await tx.insert(messagingAttachmentDeletionJobs).values({
        id: jobId,
        organizationId,
        storageUrl: row.storageUrl,
        storageType: row.storageType,
      });
      const [deleted] = await tx.delete(messagingAttachments).where(and(
        eq(messagingAttachments.id, row.id),
        eq(messagingAttachments.organizationId, organizationId),
        isNull(messagingAttachments.messageId),
      )).returning({ id: messagingAttachments.id });
      if (!deleted) throw new Error('La pièce jointe a été utilisée pendant sa suppression.');
      return { kind: 'queued' as const, id: row.id };
    });

    if (outcome.kind === 'missing') return res.status(404).json({ error: 'Pièce jointe introuvable.' });
    if (outcome.kind === 'conflict') return res.status(409).json({ error: 'Seule une pièce jointe en attente, téléversée par vous, peut être supprimée.' });
    await logAudit({ organizationId, userId: req.user!.id, action: 'MESSAGING_ATTACHMENT_DELETE', entity: 'MESSAGING_ATTACHMENT', entityId: outcome.id, details: 'Pièce jointe en attente supprimée; suppression du stockage placée en file durable.' });
    // Storage deletion is handled asynchronously by the durable outbox worker.
    return res.json({ deleted: true, storageCleanupQueued: true });
  } catch (err: any) { return sendError(res, err, req, 'DELETE_PENDING_MESSAGING_ATTACHMENT'); }
});

apiRouter.get('/messaging/attachments/:id/download', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const [row] = await db.select({ id: messagingAttachments.id, storageUrl: messagingAttachments.storageUrl, storageType: messagingAttachments.storageType, mimeType: messagingAttachments.mimeType, fileName: messagingAttachments.fileName })
      .from(messagingAttachments)
      .innerJoin(conversationMembers, and(eq(conversationMembers.conversationId, messagingAttachments.conversationId), eq(conversationMembers.userId, req.user!.id), isNull(conversationMembers.removedAt)))
      .innerJoin(messages, eq(messages.id, messagingAttachments.messageId))
      .where(and(
        eq(messagingAttachments.id, req.params.id),
        eq(messagingAttachments.organizationId, organizationId),
        isNull(messages.deletedAt),
        sql`${messages.createdAt} >= ${conversationMembers.joinedAt}`,
      )).limit(1);
    if (!row) return res.status(404).json({ error: 'Pièce jointe introuvable.' });
    const bytes = await readStoredFile(row.storageUrl, row.storageType as any, organizationId);
    res.setHeader('Content-Type', 'application/octet-stream'); res.setHeader('Content-Length', String(bytes.length));
    res.setHeader('X-Original-Mime', row.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline; filename="' + row.fileName.replace(/[^a-zA-Z0-9._-]/g, '_') + '"');
    return res.send(bytes);
  } catch (err: any) { return sendError(res, err, req, 'DOWNLOAD_MESSAGING_ATTACHMENT'); }
});
// Saved messages are private to the authenticated user and remain encrypted at rest.
apiRouter.get('/me/starred-messages', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try { const actor = req.user!; const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const rows = await db.select({ id: messagingStarredMessages.id, messageId: messagingStarredMessages.messageId, conversationId: messagingStarredMessages.conversationId, createdAt: messagingStarredMessages.createdAt })
      .from(messagingStarredMessages).innerJoin(conversationMembers, and(eq(conversationMembers.conversationId, messagingStarredMessages.conversationId), eq(conversationMembers.userId, actor.id), isNull(conversationMembers.removedAt)))
      .where(and(eq(messagingStarredMessages.userId, actor.id), eq(messagingStarredMessages.organizationId, organizationId)))
      .orderBy(desc(messagingStarredMessages.createdAt)).limit(500);
    res.setHeader('Cache-Control', 'private, no-store, max-age=0'); return res.json({ items: rows });
  } catch (err: any) { return sendError(res, err, req, 'GET_STARRED_MESSAGES'); }
});

apiRouter.put('/messages/:id/star', requireAuth, messagingSendRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
  try { const actor = req.user!; const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const [visible] = await db.select({ messageId: messages.id, conversationId: conversations.id }).from(messages)
      .innerJoin(conversations, and(eq(conversations.id, messages.conversationId), eq(conversations.organizationId, organizationId)))
      .innerJoin(conversationMembers, and(eq(conversationMembers.conversationId, conversations.id), eq(conversationMembers.userId, actor.id), isNull(conversationMembers.removedAt)))
      .where(eq(messages.id, req.params.id)).limit(1);
    if (!visible) return res.status(404).json({ error: 'Message introuvable.' });
    await db.insert(messagingStarredMessages).values({ id: 'msgstar_' + crypto.randomUUID(), organizationId, conversationId: visible.conversationId, messageId: visible.messageId, userId: actor.id }).onConflictDoNothing();
    await redisClient.sendSignaling(actor.id, { type: 'MESSAGE_STARRED_UPDATED', conversationId: visible.conversationId, messageId: visible.messageId, starred: true }).catch(() => {});
    return res.json({ starred: true });
  } catch (err: any) { return sendError(res, err, req, 'STAR_MESSAGE'); }
});

apiRouter.delete('/messages/:id/star', requireAuth, messagingSendRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
  try { const actor = req.user!; const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const [removed] = await db.delete(messagingStarredMessages).where(and(eq(messagingStarredMessages.messageId, req.params.id), eq(messagingStarredMessages.userId, actor.id), eq(messagingStarredMessages.organizationId, organizationId))).returning({ conversationId: messagingStarredMessages.conversationId });
    if (removed) await redisClient.sendSignaling(actor.id, { type: 'MESSAGE_STARRED_UPDATED', conversationId: removed.conversationId, messageId: req.params.id, starred: false }).catch(() => {});
    return res.json({ starred: false });
  } catch (err: any) { return sendError(res, err, req, 'UNSTAR_MESSAGE'); }
});

// Pins reference encrypted messages without exposing or changing their contents.
apiRouter.get('/conversations/:id/message-pins', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!; const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const rows = await db.select({ id: messagingMessagePins.id, messageId: messagingMessagePins.messageId, pinnedBy: messagingMessagePins.pinnedBy, createdAt: messagingMessagePins.createdAt })
      .from(messagingMessagePins).innerJoin(conversationMembers, and(eq(conversationMembers.conversationId, messagingMessagePins.conversationId), eq(conversationMembers.userId, actor.id), isNull(conversationMembers.removedAt)))
      .where(and(eq(messagingMessagePins.conversationId, req.params.id), eq(messagingMessagePins.organizationId, organizationId)))
      .orderBy(desc(messagingMessagePins.createdAt)).limit(100);
    const [visible] = await db.select({ id: conversations.id }).from(conversations).innerJoin(conversationMembers, and(eq(conversationMembers.conversationId, conversations.id), eq(conversationMembers.userId, actor.id), isNull(conversationMembers.removedAt)))
      .where(and(eq(conversations.id, req.params.id), eq(conversations.organizationId, organizationId))).limit(1);
    if (!visible) return res.status(404).json({ error: 'Conversation introuvable.' });
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    return res.json({ items: rows });
  } catch (err: any) { return sendError(res, err, req, 'GET_MESSAGE_PINS'); }
});

apiRouter.put('/messages/:id/pin', requireAuth, messagingSendRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!; const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const [visible] = await db.select({ messageId: messages.id, conversationId: conversations.id }).from(messages)
      .innerJoin(conversations, and(eq(conversations.id, messages.conversationId), eq(conversations.organizationId, organizationId)))
      .innerJoin(conversationMembers, and(eq(conversationMembers.conversationId, conversations.id), eq(conversationMembers.userId, actor.id), isNull(conversationMembers.removedAt)))
      .where(eq(messages.id, req.params.id)).limit(1);
    if (!visible) return res.status(404).json({ error: 'Message introuvable.' });
    await db.insert(messagingMessagePins).values({ id: 'msgpin_' + crypto.randomUUID(), organizationId, conversationId: visible.conversationId, messageId: visible.messageId, pinnedBy: actor.id }).onConflictDoNothing();
    const recipients = await db.select({ userId: conversationMembers.userId }).from(conversationMembers).where(and(eq(conversationMembers.conversationId, visible.conversationId), isNull(conversationMembers.removedAt)));
    await Promise.allSettled(recipients.map(({ userId }) => redisClient.sendSignaling(userId, { type: 'MESSAGE_PINS_UPDATED', conversationId: visible.conversationId })));
    return res.json({ pinned: true });
  } catch (err: any) { return sendError(res, err, req, 'PIN_MESSAGE'); }
});

apiRouter.delete('/messages/:id/pin', requireAuth, messagingSendRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!; const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const [visible] = await db.select({ messageId: messages.id, conversationId: conversations.id }).from(messages)
      .innerJoin(conversations, and(eq(conversations.id, messages.conversationId), eq(conversations.organizationId, organizationId)))
      .innerJoin(conversationMembers, and(eq(conversationMembers.conversationId, conversations.id), eq(conversationMembers.userId, actor.id), isNull(conversationMembers.removedAt)))
      .where(eq(messages.id, req.params.id)).limit(1);
    if (!visible) return res.status(404).json({ error: 'Message introuvable.' });
    await db.delete(messagingMessagePins).where(and(eq(messagingMessagePins.messageId, visible.messageId), eq(messagingMessagePins.conversationId, visible.conversationId), eq(messagingMessagePins.organizationId, organizationId)));
    const recipients = await db.select({ userId: conversationMembers.userId }).from(conversationMembers).where(and(eq(conversationMembers.conversationId, visible.conversationId), isNull(conversationMembers.removedAt)));
    await Promise.allSettled(recipients.map(({ userId }) => redisClient.sendSignaling(userId, { type: 'MESSAGE_PINS_UPDATED', conversationId: visible.conversationId })));
    return res.json({ pinned: false });
  } catch (err: any) { return sendError(res, err, req, 'UNPIN_MESSAGE'); }
});

// Message reactions are stored as metadata; E2EE ciphertext is never read or rewritten.
const messagingReactionSchema = z.object({ emoji: z.enum(['👍', '❤️', '😂', '😮', '😢', '🙏']) }).strict();
apiRouter.get('/messages/:id/reactions', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const rows = await db.select({ emoji: messagingMessageReactions.emoji, userId: messagingMessageReactions.userId })
      .from(messagingMessageReactions)
      .innerJoin(messages, eq(messages.id, messagingMessageReactions.messageId))
      .innerJoin(conversations, and(eq(conversations.id, messages.conversationId), eq(conversations.organizationId, organizationId)))
      .innerJoin(conversationMembers, and(eq(conversationMembers.conversationId, conversations.id), eq(conversationMembers.userId, actor.id), isNull(conversationMembers.removedAt)))
      .where(and(eq(messagingMessageReactions.messageId, req.params.id), eq(messagingMessageReactions.organizationId, organizationId)));
    if (!rows.length) {
      const [visible] = await db.select({ id: messages.id }).from(messages)
        .innerJoin(conversations, and(eq(conversations.id, messages.conversationId), eq(conversations.organizationId, organizationId)))
        .innerJoin(conversationMembers, and(eq(conversationMembers.conversationId, conversations.id), eq(conversationMembers.userId, actor.id), isNull(conversationMembers.removedAt)))
        .where(eq(messages.id, req.params.id)).limit(1);
      if (!visible) return res.status(404).json({ error: 'Message introuvable.' });
    }
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    return res.json({ items: rows });
  } catch (err: any) { return sendError(res, err, req, 'GET_MESSAGE_REACTIONS'); }
});

apiRouter.put('/messages/:id/reaction', requireAuth, messagingSendRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const parsed = messagingReactionSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Réaction invalide.' });
    const [visible] = await db.select({ messageId: messages.id, conversationId: conversations.id })
      .from(messages).innerJoin(conversations, and(eq(conversations.id, messages.conversationId), eq(conversations.organizationId, organizationId)))
      .innerJoin(conversationMembers, and(eq(conversationMembers.conversationId, conversations.id), eq(conversationMembers.userId, actor.id), isNull(conversationMembers.removedAt)))
      .where(eq(messages.id, req.params.id)).limit(1);
    if (!visible) return res.status(404).json({ error: 'Message introuvable.' });
    await db.insert(messagingMessageReactions).values({
      id: 'msgr_' + crypto.randomUUID(), organizationId, conversationId: visible.conversationId,
      messageId: visible.messageId, userId: actor.id, emoji: parsed.data.emoji,
    }).onConflictDoUpdate({
      target: [messagingMessageReactions.messageId, messagingMessageReactions.userId],
      set: { emoji: parsed.data.emoji, createdAt: new Date() },
    });
    return res.json({ updated: true, emoji: parsed.data.emoji });
  } catch (err: any) { return sendError(res, err, req, 'SET_MESSAGE_REACTION'); }
});

apiRouter.delete('/messages/:id/reaction', requireAuth, messagingSendRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const [visible] = await db.select({ id: messages.id }).from(messages)
      .innerJoin(conversations, and(eq(conversations.id, messages.conversationId), eq(conversations.organizationId, organizationId)))
      .innerJoin(conversationMembers, and(eq(conversationMembers.conversationId, conversations.id), eq(conversationMembers.userId, actor.id), isNull(conversationMembers.removedAt)))
      .where(eq(messages.id, req.params.id)).limit(1);
    if (!visible) return res.status(404).json({ error: 'Message introuvable.' });
    await db.delete(messagingMessageReactions).where(and(
      eq(messagingMessageReactions.messageId, visible.id), eq(messagingMessageReactions.userId, actor.id),
      eq(messagingMessageReactions.organizationId, organizationId),
    ));
    return res.json({ removed: true });
  } catch (err: any) { return sendError(res, err, req, 'REMOVE_MESSAGE_REACTION'); }
});

// User safety: blocks and reports are tenant-scoped and never expose report details to the reported user.
apiRouter.get('/messaging/communities', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    const rows = await db.select({ id: messagingCommunities.id, name: messagingCommunities.name, description: messagingCommunities.description, createdAt: messagingCommunities.createdAt, createdBy: messagingCommunities.createdBy })
      .from(messagingCommunities).where(eq(messagingCommunities.organizationId, organizationId)).orderBy(asc(messagingCommunities.name)).limit(100);
    const links = rows.length ? await db.select({ communityId: messagingCommunityConversations.communityId, conversationId: messagingCommunityConversations.conversationId }).from(messagingCommunityConversations)
      .innerJoin(conversations, and(eq(conversations.id, messagingCommunityConversations.conversationId), eq(conversations.organizationId, organizationId)))
      .where(and(inArray(messagingCommunityConversations.communityId, rows.map((row) => row.id)), sql`${req.user!.role} = 'DIRECTION' OR EXISTS (SELECT 1 FROM conversation_members cm WHERE cm.conversation_id = ${conversations.id} AND cm.user_id = ${req.user!.id} AND cm.removed_at IS NULL)`)) : [];
    const byCommunity = new Map<string, string[]>();
    for (const link of links) byCommunity.set(link.communityId, [...(byCommunity.get(link.communityId) || []), link.conversationId]);
    return res.json(rows.map((row) => ({ ...row, conversationIds: byCommunity.get(row.id) || [] })));
  } catch (err: any) { return sendError(res, err, req, 'LIST_MESSAGING_COMMUNITIES'); }
});

apiRouter.post('/messaging/communities', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope !== 'SCHOOL' || req.user?.role !== 'DIRECTION') return res.status(403).json({ error: 'Seule la Direction peut créer une communauté.' });
    const parsed = z.object({ name: z.string().trim().min(2).max(80), description: z.string().trim().max(500).optional() }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Nom ou description de communauté invalide.' });
    const [created] = await db.insert(messagingCommunities).values({ id: 'mcomm_' + crypto.randomUUID(), organizationId, name: parsed.data.name, description: parsed.data.description || '', createdBy: req.user!.id }).returning();
    await logAudit({ organizationId, userId: req.user!.id, action: 'MESSAGING_COMMUNITY_CREATE', entity: 'MESSAGING_COMMUNITY', entityId: created.id, details: 'Communauté créée.' });
    return res.status(201).json(created);
  } catch (err: any) { return sendError(res, err, req, 'CREATE_MESSAGING_COMMUNITY'); }
});

apiRouter.patch('/messaging/communities/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope !== 'SCHOOL' || req.user?.role !== 'DIRECTION') return res.status(403).json({ error: 'Seule la Direction peut modifier une communauté.' });
    const parsed = z.object({ name: z.string().trim().min(2).max(80).optional(), description: z.string().trim().max(500).optional() })
      .strict().refine((value) => value.name !== undefined || value.description !== undefined).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Informations de communauté invalides.' });
    const [updated] = await db.update(messagingCommunities).set(parsed.data)
      .where(and(eq(messagingCommunities.id, req.params.id), eq(messagingCommunities.organizationId, organizationId)))
      .returning({ id: messagingCommunities.id, name: messagingCommunities.name, description: messagingCommunities.description });
    if (!updated) return res.status(404).json({ error: 'Communauté introuvable.' });
    await logAudit({ organizationId, userId: req.user!.id, action: 'MESSAGING_COMMUNITY_UPDATE', entity: 'MESSAGING_COMMUNITY', entityId: updated.id, details: 'Communauté modifiée.' });
    return res.json(updated);
  } catch (err: any) { return sendError(res, err, req, 'UPDATE_MESSAGING_COMMUNITY'); }
});

apiRouter.delete('/messaging/communities/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope !== 'SCHOOL' || req.user?.role !== 'DIRECTION') return res.status(403).json({ error: 'Seule la Direction peut supprimer une communauté.' });
    const [deleted] = await db.delete(messagingCommunities).where(and(eq(messagingCommunities.id, req.params.id), eq(messagingCommunities.organizationId, organizationId))).returning({ id: messagingCommunities.id });
    if (!deleted) return res.status(404).json({ error: 'Communauté introuvable.' });
    await logAudit({ organizationId, userId: req.user!.id, action: 'MESSAGING_COMMUNITY_DELETE', entity: 'MESSAGING_COMMUNITY', entityId: deleted.id, details: 'Communauté supprimée ; les groupes et conversations restent inchangés.' });
    return res.json({ deleted: true });
  } catch (err: any) { return sendError(res, err, req, 'DELETE_MESSAGING_COMMUNITY'); }
});

apiRouter.post('/messaging/communities/:id/conversations', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope !== 'SCHOOL' || req.user?.role !== 'DIRECTION') return res.status(403).json({ error: 'Seule la Direction peut gérer les communautés.' });
    const [community] = await db.select({ id: messagingCommunities.id }).from(messagingCommunities).where(and(eq(messagingCommunities.id, req.params.id), eq(messagingCommunities.organizationId, organizationId))).limit(1);
    if (!community) return res.status(404).json({ error: 'Communauté introuvable.' });
    const parsed = z.object({ conversationId: z.string().min(1).max(160) }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Groupe invalide.' });
    const [group] = await db.select({ id: conversations.id }).from(conversations)
      .where(and(eq(conversations.id, parsed.data.conversationId), eq(conversations.organizationId, organizationId), eq(conversations.isGroup, true))).limit(1);
    if (!group) return res.status(404).json({ error: 'Groupe introuvable ou non accessible.' });
    await db.insert(messagingCommunityConversations).values({ id: 'mccv_' + crypto.randomUUID(), organizationId, communityId: community.id, conversationId: group.id }).onConflictDoNothing();
    await logAudit({ organizationId, userId: req.user!.id, action: 'MESSAGING_COMMUNITY_LINK_GROUP', entity: 'MESSAGING_COMMUNITY', entityId: community.id, details: 'Groupe associé à la communauté.' });
    return res.status(201).json({ linked: true, conversationId: group.id });
  } catch (err: any) { return sendError(res, err, req, 'LINK_MESSAGING_COMMUNITY_CONVERSATION'); }
});

apiRouter.delete('/messaging/communities/:id/conversations/:conversationId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope !== 'SCHOOL' || req.user?.role !== 'DIRECTION') return res.status(403).json({ error: 'Seule la Direction peut gérer les groupes d’une communauté.' });
    const [deleted] = await db.delete(messagingCommunityConversations).where(and(
      eq(messagingCommunityConversations.communityId, req.params.id), eq(messagingCommunityConversations.conversationId, req.params.conversationId),
      eq(messagingCommunityConversations.organizationId, organizationId),
    )).returning({ communityId: messagingCommunityConversations.communityId, conversationId: messagingCommunityConversations.conversationId });
    if (!deleted) return res.status(404).json({ error: 'Association communauté/groupe introuvable.' });
    await logAudit({ organizationId, userId: req.user!.id, action: 'MESSAGING_COMMUNITY_UNLINK_GROUP', entity: 'MESSAGING_COMMUNITY', entityId: deleted.communityId, details: 'Groupe retiré de la communauté ; la conversation reste intacte.' });
    return res.json({ unlinked: true, conversationId: deleted.conversationId });
  } catch (err: any) { return sendError(res, err, req, 'UNLINK_MESSAGING_COMMUNITY_CONVERSATION'); }
});

// Class channels are provisioned once per class from real enrolment, teacher assignments and guardian links.
apiRouter.get('/messaging/class-channels', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    let classIds: string[] = [];
    if (req.user!.role === 'DIRECTION') {
      classIds = (await db.select({ id: classes.id }).from(classes).where(eq(classes.organizationId, organizationId))).map((row) => row.id);
    } else {
      const studentRows = await db.select({ classId: students.classId }).from(students).where(and(eq(students.organizationId, organizationId), eq(students.userId, req.user!.id), inArray(students.status, ['ENROLLED', 'ACTIVE'])));
      const teacherRows = await db.select({ classId: teacherAssignments.classId }).from(teacherAssignments).innerJoin(teachers, and(eq(teachers.id, teacherAssignments.teacherId), eq(teachers.organizationId, organizationId), eq(teachers.userId, req.user!.id))).where(eq(teacherAssignments.organizationId, organizationId));
      const guardianRows = await db.select({ classId: students.classId }).from(guardians).innerJoin(studentGuardians, eq(studentGuardians.guardianId, guardians.id)).innerJoin(students, and(eq(students.id, studentGuardians.studentId), eq(students.organizationId, organizationId), inArray(students.status, ['ENROLLED', 'ACTIVE']))).where(and(eq(guardians.organizationId, organizationId), eq(guardians.userId, req.user!.id)));
      classIds = [...new Set([...studentRows, ...teacherRows, ...guardianRows].map((row) => row.classId).filter((id): id is string => Boolean(id)))];
    }
    const classRows = classIds.length ? await db.select({ id: classes.id, name: classes.name, level: classes.level, section: classes.section, room: classes.room }).from(classes).where(and(eq(classes.organizationId, organizationId), inArray(classes.id, classIds))) : [];
    // Fetch and normalize all class rosters in bounded queries instead of issuing
    // several database round-trips per class on every channel refresh.
    const rosterByClass = new Map<string, Set<string>>();
    const addRosterMember = (classId: string | null, userId: string | null) => {
      if (!classId || !userId) return;
      const set = rosterByClass.get(classId) || new Set<string>();
      set.add(userId);
      rosterByClass.set(classId, set);
    };
    const provisionedClassIds = classRows.map((row) => row.id);
    if (provisionedClassIds.length) {
      const [studentRoster, teacherRoster, guardianRoster, directionRoster] = await Promise.all([
        db.select({ classId: students.classId, userId: students.userId }).from(students)
          .where(and(eq(students.organizationId, organizationId), inArray(students.classId, provisionedClassIds), inArray(students.status, ['ENROLLED', 'ACTIVE']))),
        db.select({ classId: teacherAssignments.classId, userId: teachers.userId }).from(teacherAssignments)
          .innerJoin(teachers, and(eq(teachers.id, teacherAssignments.teacherId), eq(teachers.organizationId, organizationId)))
          .where(and(eq(teacherAssignments.organizationId, organizationId), inArray(teacherAssignments.classId, provisionedClassIds))),
        db.select({ classId: students.classId, userId: guardians.userId }).from(guardians)
          .innerJoin(studentGuardians, and(eq(studentGuardians.guardianId, guardians.id), eq(studentGuardians.organizationId, organizationId)))
          .innerJoin(students, and(eq(students.id, studentGuardians.studentId), eq(students.organizationId, organizationId)))
          .where(and(eq(guardians.organizationId, organizationId), inArray(students.classId, provisionedClassIds), inArray(students.status, ['ENROLLED', 'ACTIVE']))),
        db.select({ id: users.id }).from(users).where(and(eq(users.organizationId, organizationId), eq(users.role, 'DIRECTION'), eq(users.isActive, true), sql`${users.publicKeyE2ee} IS NOT NULL AND ${users.publicKeyE2ee} <> ''`)),
      ]);
      for (const row of [...studentRoster, ...teacherRoster, ...guardianRoster]) addRosterMember(row.classId, row.userId);
      for (const row of directionRoster) for (const classId of provisionedClassIds) addRosterMember(classId, row.id);
    }
    const allRosterIds = [...new Set([...rosterByClass.values()].flatMap((members) => [...members]))];
    const eligibleRosterIds = new Set(allRosterIds.length ? (await db.select({ id: users.id }).from(users).where(and(
      inArray(users.id, allRosterIds), eq(users.organizationId, organizationId), eq(users.isActive, true),
      sql`${users.publicKeyE2ee} IS NOT NULL AND ${users.publicKeyE2ee} <> ''`,
    ))).map((row) => row.id) : []);
    const result = [];
    for (const cls of classRows) {
      let [channel] = await db.select({ conversationId: messagingClassChannels.conversationId }).from(messagingClassChannels).where(and(eq(messagingClassChannels.classId, cls.id), eq(messagingClassChannels.organizationId, organizationId))).limit(1);
      if (!channel) {
        const memberIds = [...(rosterByClass.get(cls.id) || new Set<string>())]
          .filter((id) => id !== req.user!.id && eligibleRosterIds.has(id));
        const groupId = 'classch_' + cls.id;
        await db.transaction(async (tx) => {
          await tx.insert(conversations).values({ id: groupId, organizationId, isGroup: true, name: cls.name + ' · Canal de classe', description: 'Canal automatique de la classe ' + cls.name, createdBy: req.user!.id }).onConflictDoNothing();
          await tx.insert(conversationMembers).values([{ id: 'cm_' + crypto.randomUUID(), conversationId: groupId, userId: req.user!.id, memberRole: 'ADMIN' }, ...memberIds.map((userId) => ({ id: 'cm_' + crypto.randomUUID(), conversationId: groupId, userId, memberRole: 'MEMBER' }))]).onConflictDoNothing();
          await tx.insert(messagingClassChannels).values({ id: 'mclass_' + crypto.randomUUID(), organizationId, classId: cls.id, conversationId: groupId }).onConflictDoNothing();
        });
        [channel] = await db.select({ conversationId: messagingClassChannels.conversationId }).from(messagingClassChannels).where(and(eq(messagingClassChannels.classId, cls.id), eq(messagingClassChannels.organizationId, organizationId))).limit(1);
      }
      if (channel) {
        // Reconcile the complete class roster on every channel load, including all Direction users.
        const desiredIds = [...new Set([req.user!.id, ...[...(rosterByClass.get(cls.id) || new Set<string>())].filter((id) => eligibleRosterIds.has(id))])];
        const existingMembers = await db.select({ userId: conversationMembers.userId, removedAt: conversationMembers.removedAt })
          .from(conversationMembers).where(eq(conversationMembers.conversationId, channel.conversationId));
        const activeDesired = new Set(desiredIds);
        await db.transaction(async (tx) => {
          for (let offset = 0; offset < desiredIds.length; offset += 500) {
            const batch = desiredIds.slice(offset, offset + 500);
            await tx.insert(conversationMembers).values(batch.map((userId) => ({
              id: 'cm_' + crypto.randomUUID(), conversationId: channel!.conversationId, userId,
              memberRole: userId === req.user!.id && req.user!.role === 'DIRECTION' ? 'ADMIN' : 'MEMBER',
            }))).onConflictDoUpdate({ target: [conversationMembers.conversationId, conversationMembers.userId], set: { removedAt: null } });
          }
          const staleIds = existingMembers.filter((member) => !activeDesired.has(member.userId) && !member.removedAt).map((member) => member.userId);
          for (let offset = 0; offset < staleIds.length; offset += 500) {
            const batch = staleIds.slice(offset, offset + 500);
            await tx.update(conversationMembers).set({ removedAt: new Date() }).where(and(
              eq(conversationMembers.conversationId, channel!.conversationId), inArray(conversationMembers.userId, batch), isNull(conversationMembers.removedAt),
            ));
          }
        });
        const [membership] = await db.select({ id: conversationMembers.id }).from(conversationMembers)
          .where(and(eq(conversationMembers.conversationId, channel.conversationId), eq(conversationMembers.userId, req.user!.id), isNull(conversationMembers.removedAt))).limit(1);
        if (membership) result.push({ ...cls, conversationId: channel.conversationId });
      }
    }
    return res.json(result);
  } catch (err: any) { return sendError(res, err, req, 'GET_MESSAGING_CLASS_CHANNELS'); }
});

apiRouter.get('/messaging/blocks', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const rows = await db.select({ userId: messagingUserBlocks.blockedUserId, createdAt: messagingUserBlocks.createdAt, fullName: users.fullName, avatarUrl: users.avatarUrl })
      .from(messagingUserBlocks).innerJoin(users, and(eq(users.id, messagingUserBlocks.blockedUserId), eq(users.organizationId, organizationId)))
      .where(and(eq(messagingUserBlocks.organizationId, organizationId), eq(messagingUserBlocks.blockerId, req.user!.id)))
      .orderBy(desc(messagingUserBlocks.createdAt));
    const photoVisibility = await messagingPhotoVisibilityMap(req.user!.id, rows.map((row) => row.userId), organizationId);
    const visibleRows = rows.map((row) => ({ ...row, avatarUrl: photoVisibility.get(row.userId) ? row.avatarUrl : null }));
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    return res.json(visibleRows);
  } catch (err: any) { return sendError(res, err, req, 'GET_MESSAGING_BLOCKS'); }
});

apiRouter.put('/messaging/blocks/:userId', requireAuth, messagingSendRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    const targetId = req.params.userId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    if (!targetId || targetId === req.user!.id || targetId.length > 160) return res.status(400).json({ error: 'Utilisateur cible invalide.' });
    const [target] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, targetId), eq(users.organizationId, organizationId), eq(users.isActive, true))).limit(1);
    if (!target) return res.status(404).json({ error: 'Utilisateur introuvable.' });
    await db.insert(messagingUserBlocks).values({ id: 'mblk_' + crypto.randomUUID(), organizationId, blockerId: req.user!.id, blockedUserId: targetId }).onConflictDoNothing();
    return res.json({ blocked: true, userId: targetId });
  } catch (err: any) { return sendError(res, err, req, 'BLOCK_MESSAGING_USER'); }
});

apiRouter.delete('/messaging/blocks/:userId', requireAuth, messagingSendRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    await db.delete(messagingUserBlocks).where(and(eq(messagingUserBlocks.organizationId, organizationId), eq(messagingUserBlocks.blockerId, req.user!.id), eq(messagingUserBlocks.blockedUserId, req.params.userId)));
    return res.json({ blocked: false, userId: req.params.userId });
  } catch (err: any) { return sendError(res, err, req, 'UNBLOCK_MESSAGING_USER'); }
});

const requireMessagingModerator = (req: AuthenticatedRequest) => req.user?.scope === 'SCHOOL' && req.user?.organizationId && req.user?.role === 'DIRECTION';

const messagingStatusEnvelopeSchema = z.object({
  recipientId: z.string().min(1).max(160),
  ciphertext: z.string().min(16).max(24000),
  iv: z.string().min(8).max(128),
}).strict();
const messagingStatusCreateSchema = z.object({
  statusType: z.enum(['TEXT', 'PHOTO', 'VIDEO']),
  senderPublicKey: z.string().min(20).max(4096),
  envelopes: z.array(messagingStatusEnvelopeSchema).min(1).max(101),
}).strict();

// The audience is limited to active direct-conversation contacts in the current establishment.
apiRouter.get('/messaging/statuses/audience', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!; const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    const visibility = (await messagingPrivacyFor(actor.id, organizationId)).status;
    let peers: Array<{ id: string; name: string; publicKeyE2ee: string | null }> = [];
    if (visibility === 'everyone') {
      peers = await db.select({ id: users.id, name: users.fullName, publicKeyE2ee: users.publicKeyE2ee }).from(users)
        .where(and(eq(users.organizationId, organizationId), eq(users.isActive, true), sql`${users.id} <> ${actor.id}`, sql`${users.publicKeyE2ee} IS NOT NULL`))
        .orderBy(asc(users.id)).limit(100);
    } else if (visibility === 'contacts') {
      const statusPeerMembers = alias(conversationMembers, 'status_audience_members');
      peers = await db.selectDistinct({ id: users.id, name: users.fullName, publicKeyE2ee: users.publicKeyE2ee })
        .from(conversations)
        .innerJoin(conversationMembers, and(eq(conversationMembers.conversationId, conversations.id), eq(conversationMembers.userId, actor.id), isNull(conversationMembers.removedAt)))
        .innerJoin(statusPeerMembers, and(eq(statusPeerMembers.conversationId, conversations.id), isNull(statusPeerMembers.removedAt)))
        .innerJoin(users, and(eq(users.id, statusPeerMembers.userId), eq(users.organizationId, organizationId), eq(users.isActive, true)))
        .where(and(eq(conversations.organizationId, organizationId), eq(conversations.isGroup, false), sql`${users.id} <> ${actor.id}`, sql`${users.publicKeyE2ee} IS NOT NULL`))
        .orderBy(asc(users.id)).limit(100);
    }
    const blocked = await db.select({ blockerId: messagingUserBlocks.blockerId, blockedUserId: messagingUserBlocks.blockedUserId }).from(messagingUserBlocks)
      .where(and(eq(messagingUserBlocks.organizationId, organizationId), or(eq(messagingUserBlocks.blockerId, actor.id), eq(messagingUserBlocks.blockedUserId, actor.id))));
    const blockedIds = new Set(blocked.map((row) => row.blockerId === actor.id ? row.blockedUserId : row.blockerId));
    return res.json(peers.filter((peer) => !blockedIds.has(peer.id) && Boolean(peer.publicKeyE2ee)));
  } catch (err: any) { return sendError(res, err, req, 'GET_MESSAGING_STATUS_AUDIENCE'); }
});

const emitMessagingStatusEvent = (recipientIds: string[], payload: Record<string, unknown>) => {
  const unique = [...new Set(recipientIds)].filter(Boolean);
  void Promise.allSettled(unique.map((recipientId) => redisClient.sendSignaling(recipientId, payload)))
    .then((results) => { if (results.some((result) => result.status === 'rejected')) console.warn('[MESSAGING_STATUS_SIGNAL_PARTIAL_FAILURE]', payload.type); });
};

/** Remove expired personal statuses and their encrypted media from the configured private storage provider. */
export async function processExpiredMessagingStatuses(limit = 200): Promise<number> {
  const batchSize = Math.min(500, Math.max(1, Math.floor(limit)));
  const now = new Date();
  const expired = await db.select({ id: messagingStatuses.id, organizationId: messagingStatuses.organizationId, authorId: messagingStatuses.authorId, mediaStorageUrl: messagingStatuses.mediaStorageUrl })
    .from(messagingStatuses).where(lte(messagingStatuses.expiresAt, now)).orderBy(asc(messagingStatuses.expiresAt)).limit(batchSize);
  let removed = 0;
  for (const item of expired) {
    try {
      if (item.mediaStorageUrl) await deleteFile(item.mediaStorageUrl, item.organizationId);
      const recipients = await db.select({ recipientId: messagingStatusRecipients.recipientId }).from(messagingStatusRecipients)
        .where(and(eq(messagingStatusRecipients.statusId, item.id), eq(messagingStatusRecipients.organizationId, item.organizationId)));
      const deleted = await db.delete(messagingStatuses).where(and(eq(messagingStatuses.id, item.id), eq(messagingStatuses.organizationId, item.organizationId), lte(messagingStatuses.expiresAt, now))).returning({ id: messagingStatuses.id });
      removed += deleted.length;
      if (deleted.length) emitMessagingStatusEvent(recipients.map((row) => row.recipientId), { type: 'MESSAGING_STATUS_DELETED', statusId: item.id, authorId: item.authorId, expired: true });
    } catch (cleanupError) {
      console.warn('[MESSAGING_STATUS_EXPIRY_CLEANUP_FAILED]', item.id, cleanupError);
    }
  }
  return removed;
}

// Personal statuses are encrypted separately for each active direct contact. The API never receives plaintext.
apiRouter.get('/messaging/statuses', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!; const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    await processExpiredMessagingStatuses(100);
    const rows = await db.select({ id: messagingStatuses.id, authorId: messagingStatuses.authorId, authorName: users.fullName,
      ciphertext: messagingStatusRecipients.ciphertext, iv: messagingStatusRecipients.iv, senderPublicKey: messagingStatusRecipients.senderPublicKey,
      statusType: messagingStatuses.statusType, mediaMimeType: messagingStatuses.mediaMimeType, mediaSize: messagingStatuses.mediaSize,
      mediaUrl: sql<string | null>`CASE WHEN ${messagingStatuses.mediaStorageUrl} IS NOT NULL THEN '/api/messaging/statuses/' || ${messagingStatuses.id} || '/media' ELSE NULL END`,
      createdAt: messagingStatuses.createdAt, expiresAt: messagingStatuses.expiresAt })
      .from(messagingStatusRecipients).innerJoin(messagingStatuses, and(eq(messagingStatuses.id, messagingStatusRecipients.statusId), eq(messagingStatuses.organizationId, organizationId)))
      .innerJoin(users, and(eq(users.id, messagingStatuses.authorId), eq(users.organizationId, organizationId)))
      .where(and(eq(messagingStatusRecipients.organizationId, organizationId), eq(messagingStatusRecipients.recipientId, actor.id), gt(messagingStatuses.expiresAt, new Date())))
      .orderBy(desc(messagingStatuses.createdAt)).limit(200);
    return res.json(rows);
  } catch (err: any) { return sendError(res, err, req, 'GET_MESSAGING_STATUSES'); }
});

apiRouter.post('/messaging/statuses', requireAuth, messagingSendRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!; const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const parsed = messagingStatusCreateSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Statut chiffré invalide.' });
    const [author] = await db.select({ publicKeyE2ee: users.publicKeyE2ee }).from(users)
      .where(and(eq(users.id, actor.id), eq(users.organizationId, organizationId), eq(users.isActive, true))).limit(1);
    if (!author?.publicKeyE2ee || author.publicKeyE2ee !== parsed.data.senderPublicKey) return res.status(409).json({ error: 'Clé publique de l’auteur absente ou modifiée. Actualisez les clés avant de publier.' });
    const visibility = (await messagingPrivacyFor(actor.id, organizationId)).status;
    let audience: Array<{ id: string; publicKeyE2ee: string | null }> = [];
    if (visibility === 'everyone') {
      audience = await db.select({ id: users.id, publicKeyE2ee: users.publicKeyE2ee }).from(users)
        .where(and(eq(users.organizationId, organizationId), eq(users.isActive, true), sql`${users.id} <> ${actor.id}`, sql`${users.publicKeyE2ee} IS NOT NULL`))
        .orderBy(asc(users.id)).limit(100);
    } else if (visibility === 'contacts') {
      const statusPeerMembers = alias(conversationMembers, 'status_peer_members');
      audience = await db.selectDistinct({ id: users.id, publicKeyE2ee: users.publicKeyE2ee }).from(conversations)
        .innerJoin(conversationMembers, and(eq(conversationMembers.conversationId, conversations.id), eq(conversationMembers.userId, actor.id), isNull(conversationMembers.removedAt)))
        .innerJoin(statusPeerMembers, and(eq(statusPeerMembers.conversationId, conversations.id), isNull(statusPeerMembers.removedAt)))
        .innerJoin(users, and(eq(users.id, statusPeerMembers.userId), eq(users.organizationId, organizationId), eq(users.isActive, true)))
        .where(and(eq(conversations.organizationId, organizationId), eq(conversations.isGroup, false), sql`${users.id} <> ${actor.id}`, sql`${users.publicKeyE2ee} IS NOT NULL`))
        .orderBy(asc(users.id)).limit(100);
    }
    const blocked = await db.select({ blockerId: messagingUserBlocks.blockerId, blockedUserId: messagingUserBlocks.blockedUserId }).from(messagingUserBlocks)
      .where(and(eq(messagingUserBlocks.organizationId, organizationId), or(eq(messagingUserBlocks.blockerId, actor.id), eq(messagingUserBlocks.blockedUserId, actor.id))));
    const blockedIds = new Set(blocked.map((row) => row.blockerId === actor.id ? row.blockedUserId : row.blockerId));
    const eligible = audience.filter((member) => !blockedIds.has(member.id) && Boolean(member.publicKeyE2ee));
    const recipientIds = new Set([actor.id, ...eligible.map((member) => member.id)]);
    const supplied = parsed.data.envelopes.map((item) => item.recipientId);
    if (new Set(supplied).size !== supplied.length || supplied.length !== recipientIds.size || supplied.some((id) => !recipientIds.has(id))) {
      return res.status(400).json({ error: 'Les enveloppes doivent couvrir exactement les destinataires autorisés.' });
    }
    const id = 'mstatus_' + crypto.randomUUID(); const now = new Date(); const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    await db.transaction(async (tx) => {
      await tx.insert(messagingStatuses).values({ id, organizationId, authorId: actor.id, statusType: parsed.data.statusType, createdAt: now, expiresAt });
      await tx.insert(messagingStatusRecipients).values(parsed.data.envelopes.map((envelope) => ({
        id: 'mstatusrec_' + crypto.randomUUID(), statusId: id, organizationId, recipientId: envelope.recipientId,
        ciphertext: envelope.ciphertext, iv: envelope.iv, senderPublicKey: parsed.data.senderPublicKey, createdAt: now,
      })));
    });
    emitMessagingStatusEvent([...recipientIds].filter((recipientId) => recipientId !== actor.id),
      { type: 'MESSAGING_STATUS_CREATED', statusId: id, authorId: actor.id, expiresAt: expiresAt.toISOString() });
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    return res.status(201).json({ id, createdAt: now, expiresAt, recipientCount: recipientIds.size });
  } catch (err: any) { return sendError(res, err, req, 'CREATE_MESSAGING_STATUS'); }
});

apiRouter.post('/messaging/statuses/:id/media', requireAuth, messagingUploadRateLimiter, express.raw({ type: 'application/octet-stream', limit: '16mb' }), async (req: AuthenticatedRequest, res: Response) => {
  let uploaded: Awaited<ReturnType<typeof uploadFile>> | null = null;
  try {
    const actor = req.user!; const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const [status] = await db.select().from(messagingStatuses).where(and(eq(messagingStatuses.id, req.params.id), eq(messagingStatuses.organizationId, organizationId), eq(messagingStatuses.authorId, actor.id), gt(messagingStatuses.expiresAt, new Date()))).limit(1);
    if (!status || !['PHOTO', 'VIDEO'].includes(status.statusType)) return res.status(404).json({ error: 'Statut média introuvable.' });
    if (status.mediaStorageUrl) return res.status(409).json({ error: 'Un média est déjà associé à ce statut.' });
    if (!Buffer.isBuffer(req.body) || req.body.length < 1 || req.body.length > 15 * 1024 * 1024 || String(req.headers['x-file-encrypted'] || '') !== 'e2ee-v1') return res.status(413).json({ error: 'Conteneur média chiffré invalide ou trop volumineux.' });
    let fileName = ''; try { fileName = decodeURIComponent(String(req.headers['x-file-name'] || '')); } catch { return res.status(400).json({ error: 'Nom de média invalide.' }); }
    if (!fileName || fileName.length > 128) return res.status(400).json({ error: 'Nom de média invalide.' });
    const ext = fileName.slice(fileName.lastIndexOf('.')).toLowerCase();
    const mime = String(req.headers['x-file-mime'] || '').toLowerCase().split(';')[0].trim();
    const allowed: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4', '.webm': 'video/webm' };
    if (!allowed[ext] || allowed[ext] !== mime || (status.statusType === 'PHOTO' ? !mime.startsWith('image/') : !mime.startsWith('video/'))) return res.status(415).json({ error: 'Format photo/vidéo non autorisé pour ce statut.' });
    let container: any; try { container = JSON.parse(req.body.toString('utf8')); } catch { return res.status(400).json({ error: 'Conteneur chiffré illisible.' }); }
    if (container?.v !== 2 || container?.mimeType !== mime || !Number.isSafeInteger(container.fileSize) || container.fileSize < 1 || container.fileSize > 10 * 1024 * 1024 ||
      typeof container.fileName?.ciphertext !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(container.fileName.ciphertext) || container.fileName.ciphertext.length > 2048 ||
      typeof container.fileName?.iv !== 'string' || !/^[A-Za-z0-9+/]{16}$/.test(container.fileName.iv) ||
      typeof container.payload?.ciphertext !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(container.payload.ciphertext) ||
      typeof container.payload?.iv !== 'string' || !/^[A-Za-z0-9+/]{16}$/.test(container.payload.iv) ||
      Buffer.from(container.payload.ciphertext, 'base64').length !== container.fileSize + 16 || !container.envelopes || typeof container.envelopes !== 'object' || Array.isArray(container.envelopes)) {
      return res.status(400).json({ error: 'Structure du média chiffré invalide.' });
    }
    const recipients = await db.select({ recipientId: messagingStatusRecipients.recipientId, ciphertext: messagingStatusRecipients.ciphertext, iv: messagingStatusRecipients.iv }).from(messagingStatusRecipients)
      .where(and(eq(messagingStatusRecipients.statusId, status.id), eq(messagingStatusRecipients.organizationId, organizationId)));
    const expected = new Map<string, { recipientId: string; ciphertext: string; iv: string }>(recipients.map((item) => [item.recipientId, item])); const supplied = Object.keys(container.envelopes);
    if (!expected.size || supplied.length !== expected.size || supplied.some((id) => !expected.has(id)) || supplied.some((id) => {
      const envelope = container.envelopes[id]; const stored = expected.get(id);
      return !envelope || typeof envelope.ciphertext !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(envelope.ciphertext) || envelope.ciphertext.length > 20000 ||
        typeof envelope.iv !== 'string' || !/^[A-Za-z0-9+/]{16}$/.test(envelope.iv) || envelope.ciphertext !== stored?.ciphertext || envelope.iv !== stored?.iv;
    })) return res.status(400).json({ error: 'Clés média incompatibles avec les enveloppes E2EE du statut.' });
    uploaded = await uploadFile({ fileName: 'status-media' + ext, buffer: req.body, contentType: 'application/octet-stream', organizationId, category: 'MESSAGING_STATUS' });
    const storageUrl = uploaded.storageType === 'S3' ? uploaded.storageKey : uploaded.storageType === 'LOCAL' ? uploaded.storageKey : uploaded.fileUrl;
    const [stored] = await db.update(messagingStatuses).set({ mediaStorageUrl: storageUrl, mediaStorageType: uploaded.storageType, mediaMimeType: mime, mediaSize: container.fileSize })
      .where(and(eq(messagingStatuses.id, status.id), eq(messagingStatuses.organizationId, organizationId), isNull(messagingStatuses.mediaStorageUrl))).returning({ id: messagingStatuses.id });
    if (!stored) {
      await deleteFile(uploaded.fileUrl, organizationId);
      uploaded = null;
      return res.status(409).json({ error: 'Le statut a été modifié pendant le téléversement. Réessayez.' });
    }
    const mediaRecipients = await db.select({ recipientId: messagingStatusRecipients.recipientId }).from(messagingStatusRecipients)
      .where(and(eq(messagingStatusRecipients.statusId, status.id), eq(messagingStatusRecipients.organizationId, organizationId)));
    emitMessagingStatusEvent(mediaRecipients.map((row) => row.recipientId), { type: 'MESSAGING_STATUS_MEDIA_READY', statusId: status.id, authorId: actor.id });
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    return res.status(201).json({ uploaded: true, mediaUrl: '/api/messaging/statuses/' + status.id + '/media' });
  } catch (err: any) {
    if (uploaded) { try { await deleteFile(uploaded.fileUrl, req.user?.organizationId || ''); } catch (cleanupError) { console.error('[STATUS_MEDIA_ROLLBACK_FAILED]', cleanupError); } }
    return sendError(res, err, req, 'UPLOAD_MESSAGING_STATUS_MEDIA');
  }
});

apiRouter.get('/messaging/statuses/:id/media', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!; const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const [row] = await db.select({ storageUrl: messagingStatuses.mediaStorageUrl, storageType: messagingStatuses.mediaStorageType, mimeType: messagingStatuses.mediaMimeType })
      .from(messagingStatuses).innerJoin(messagingStatusRecipients, and(eq(messagingStatusRecipients.statusId, messagingStatuses.id), eq(messagingStatusRecipients.organizationId, organizationId), eq(messagingStatusRecipients.recipientId, actor.id)))
      .where(and(eq(messagingStatuses.id, req.params.id), eq(messagingStatuses.organizationId, organizationId), gt(messagingStatuses.expiresAt, new Date())))
      .limit(1);
    if (!row?.storageUrl || !row.storageType) return res.status(404).json({ error: 'Média du statut introuvable ou expiré.' });
    const bytes = await readStoredFile(row.storageUrl, row.storageType as any, organizationId);
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Content-Type', 'application/octet-stream'); res.setHeader('Content-Length', String(bytes.length));
    res.setHeader('X-Original-Mime', row.mimeType || 'application/octet-stream'); res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(bytes);
  } catch (err: any) { return sendError(res, err, req, 'DOWNLOAD_MESSAGING_STATUS_MEDIA'); }
});

apiRouter.post('/messaging/statuses/:id/view', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!; const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const [recipient] = await db.select({ statusId: messagingStatusRecipients.statusId, authorId: messagingStatuses.authorId }).from(messagingStatusRecipients)
      .innerJoin(messagingStatuses, and(eq(messagingStatuses.id, messagingStatusRecipients.statusId), eq(messagingStatuses.organizationId, organizationId), gt(messagingStatuses.expiresAt, new Date())))
      .where(and(eq(messagingStatusRecipients.statusId, req.params.id), eq(messagingStatusRecipients.recipientId, actor.id), eq(messagingStatusRecipients.organizationId, organizationId))).limit(1);
    if (!recipient) return res.status(404).json({ error: 'Statut introuvable ou expiré.' });
    const [newView] = await db.insert(messagingStatusViews).values({ id: 'mstatusview_' + crypto.randomUUID(), statusId: req.params.id, organizationId, viewerId: actor.id })
      .onConflictDoNothing({ target: [messagingStatusViews.statusId, messagingStatusViews.viewerId] }).returning({ viewerId: messagingStatusViews.viewerId, viewedAt: messagingStatusViews.viewedAt });
    if (newView && recipient.authorId !== actor.id) {
      void redisClient.sendSignaling(recipient.authorId, { type: 'MESSAGING_STATUS_VIEWED', statusId: req.params.id, viewerId: actor.id, viewedAt: newView.viewedAt.toISOString() })
        .catch((signalError) => console.warn('[MESSAGING_STATUS_VIEW_SIGNAL_FAILED]', signalError));
    }
    return res.json({ viewed: true });
  } catch (err: any) { return sendError(res, err, req, 'VIEW_MESSAGING_STATUS'); }
});

apiRouter.get('/messaging/statuses/:id/views', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    const actor = req.user!; const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const [owned] = await db.select({ id: messagingStatuses.id }).from(messagingStatuses).where(and(eq(messagingStatuses.id, req.params.id), eq(messagingStatuses.organizationId, organizationId), eq(messagingStatuses.authorId, actor.id), gt(messagingStatuses.expiresAt, new Date()))).limit(1);
    if (!owned) return res.status(404).json({ error: 'Statut introuvable ou expiré.' });
    const views = await db.select({ viewerId: messagingStatusViews.viewerId, viewerName: users.fullName, viewedAt: messagingStatusViews.viewedAt })
      .from(messagingStatusViews).innerJoin(users, and(eq(users.id, messagingStatusViews.viewerId), eq(users.organizationId, organizationId)))
      .where(and(eq(messagingStatusViews.statusId, req.params.id), eq(messagingStatusViews.organizationId, organizationId)))
      .orderBy(desc(messagingStatusViews.viewedAt)).limit(200);
    return res.json(views);
  } catch (err: any) { return sendError(res, err, req, 'GET_MESSAGING_STATUS_VIEWS'); }
});

apiRouter.delete('/messaging/statuses/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!; const organizationId = actor.organizationId;
    if (!organizationId || actor.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const [owned] = await db.select({ id: messagingStatuses.id, mediaStorageUrl: messagingStatuses.mediaStorageUrl }).from(messagingStatuses)
      .where(and(eq(messagingStatuses.id, req.params.id), eq(messagingStatuses.organizationId, organizationId), eq(messagingStatuses.authorId, actor.id))).limit(1);
    if (!owned) return res.status(404).json({ error: 'Statut introuvable.' });
    const recipients = await db.select({ recipientId: messagingStatusRecipients.recipientId }).from(messagingStatusRecipients)
      .where(and(eq(messagingStatusRecipients.statusId, owned.id), eq(messagingStatusRecipients.organizationId, organizationId)));
    if (owned.mediaStorageUrl) await deleteFile(owned.mediaStorageUrl, organizationId);
    await db.delete(messagingStatuses).where(and(eq(messagingStatuses.id, owned.id), eq(messagingStatuses.organizationId, organizationId), eq(messagingStatuses.authorId, actor.id)));
    const event = { type: 'MESSAGING_STATUS_DELETED', statusId: owned.id, authorId: actor.id };
    void Promise.all(recipients.filter((row) => row.recipientId !== actor.id).map((row) => redisClient.sendSignaling(row.recipientId, event)))
      .catch((signalError) => console.warn('[MESSAGING_STATUS_DELETE_SIGNAL_FAILED]', signalError));
    return res.json({ deleted: true });
  } catch (err: any) { return sendError(res, err, req, 'DELETE_MESSAGING_STATUS'); }
});

apiRouter.get('/messaging/moderation/reports', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireMessagingModerator(req)) return res.status(403).json({ error: 'Accès réservé à la Direction de l’établissement.' });
    const organizationId = req.user!.organizationId!;
    const status = typeof req.query.status === 'string' ? req.query.status : 'OPEN';
    if (!['ALL', 'OPEN', 'REVIEWING', 'RESOLVED', 'DISMISSED'].includes(status)) return res.status(400).json({ error: 'Filtre de modération invalide.' });
    const rows = await db.select({ id: messagingReports.id, reporterId: messagingReports.reporterId, reportedUserId: messagingReports.reportedUserId, conversationId: messagingReports.conversationId, messageId: messagingReports.messageId, reason: messagingReports.reason, details: messagingReports.details, status: messagingReports.status, resolution: messagingReports.resolution, appealDetails: messagingReports.appealDetails, appealedAt: messagingReports.appealedAt, createdAt: messagingReports.createdAt, reviewedAt: messagingReports.reviewedAt, reporterName: sql<string>`reporter.full_name`, reportedName: sql<string>`reported.full_name` })
      .from(messagingReports)
      .innerJoin(sql`users reporter`, sql`reporter.id = ${messagingReports.reporterId} AND reporter.organization_id = ${organizationId}`)
      .innerJoin(sql`users reported`, sql`reported.id = ${messagingReports.reportedUserId} AND reported.organization_id = ${organizationId}`)
      .where(and(eq(messagingReports.organizationId, organizationId), ...(status === 'ALL' ? [] : [eq(messagingReports.status, status)])))
      .orderBy(desc(messagingReports.createdAt)).limit(100);
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    return res.json(rows);
  } catch (err: any) { return sendError(res, err, req, 'LIST_MESSAGING_MODERATION_REPORTS'); }
});

apiRouter.patch('/messaging/moderation/reports/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!requireMessagingModerator(req)) return res.status(403).json({ error: 'Accès réservé à la Direction de l’établissement.' });
    const organizationId = req.user!.organizationId!;
    const parsed = z.object({ status: z.enum(['REVIEWING', 'RESOLVED', 'DISMISSED']), resolution: z.string().max(1000).optional() }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Décision de modération invalide.' });
    const [updated] = await db.update(messagingReports).set({ status: parsed.data.status, resolution: parsed.data.resolution?.trim() || '', reviewedBy: req.user!.id, reviewedAt: new Date() })
      .where(and(eq(messagingReports.id, req.params.id), eq(messagingReports.organizationId, organizationId), inArray(messagingReports.status, ['OPEN', 'REVIEWING'])))
      .returning({ id: messagingReports.id, status: messagingReports.status, resolution: messagingReports.resolution, reviewedAt: messagingReports.reviewedAt });
    if (!updated) return res.status(404).json({ error: 'Signalement introuvable ou déjà clôturé.' });
    await logAudit({ organizationId, userId: req.user!.id, action: 'MESSAGING_REPORT_REVIEW', entity: 'MESSAGING_REPORT', entityId: updated.id, details: 'Signalement traité : ' + updated.status });
    return res.json(updated);
  } catch (err: any) { return sendError(res, err, req, 'UPDATE_MESSAGING_MODERATION_REPORT'); }
});

apiRouter.get('/messaging/reports/mine', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const rows = await db.select({ id: messagingReports.id, reportedUserId: messagingReports.reportedUserId, reason: messagingReports.reason, details: messagingReports.details, status: messagingReports.status, resolution: messagingReports.resolution, appealDetails: messagingReports.appealDetails, appealedAt: messagingReports.appealedAt, reviewedAt: messagingReports.reviewedAt, createdAt: messagingReports.createdAt, reportedName: users.fullName })
      .from(messagingReports).innerJoin(users, and(eq(users.id, messagingReports.reportedUserId), eq(users.organizationId, organizationId)))
      .where(and(eq(messagingReports.organizationId, organizationId), eq(messagingReports.reporterId, req.user!.id)))
      .orderBy(desc(messagingReports.createdAt)).limit(50);
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    return res.json(rows);
  } catch (err: any) { return sendError(res, err, req, 'LIST_MY_MESSAGING_REPORTS'); }
});

apiRouter.post('/messaging/reports/:id/appeal', requireAuth, messagingSendRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const parsed = z.object({ details: z.string().trim().min(10).max(1000) }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Le recours doit contenir entre 10 et 1000 caractères.' });
    const [updated] = await db.update(messagingReports).set({ appealDetails: parsed.data.details, appealedAt: new Date() })
      .where(and(eq(messagingReports.id, req.params.id), eq(messagingReports.organizationId, organizationId), eq(messagingReports.reporterId, req.user!.id), inArray(messagingReports.status, ['RESOLVED', 'DISMISSED']), isNull(messagingReports.appealedAt)))
      .returning({ id: messagingReports.id, appealDetails: messagingReports.appealDetails, appealedAt: messagingReports.appealedAt, status: messagingReports.status });
    if (!updated) return res.status(404).json({ error: 'Signalement clos introuvable ou recours déjà déposé.' });
    await logAudit({ organizationId, userId: req.user!.id, action: 'MESSAGING_REPORT_APPEAL', entity: 'MESSAGING_REPORT', entityId: updated.id, details: 'Recours déposé par l’auteur du signalement.' });
    return res.status(201).json(updated);
  } catch (err: any) { return sendError(res, err, req, 'APPEAL_MESSAGING_REPORT'); }
});

apiRouter.post('/messaging/reports', requireAuth, messagingSendRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const body = z.object({ reportedUserId: z.string().min(1).max(160), conversationId: z.string().max(160).optional(), messageId: z.string().max(160).optional(), reason: z.enum(['SPAM', 'HARASSMENT', 'IMPERSONATION', 'INAPPROPRIATE', 'OTHER']), details: z.string().max(1000).optional() }).strict().safeParse(req.body);
    if (!body.success) return res.status(400).json({ error: 'Signalement invalide.', details: body.error.flatten() });
    const value = body.data;
    if (value.reportedUserId === req.user!.id) return res.status(400).json({ error: 'Vous ne pouvez pas vous signaler vous-même.' });
    const [target] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, value.reportedUserId), eq(users.organizationId, organizationId), eq(users.isActive, true))).limit(1);
    if (!target) return res.status(404).json({ error: 'Utilisateur introuvable.' });
    if (value.conversationId) {
      const [membership] = await db.select({ id: conversationMembers.id }).from(conversationMembers)
        .innerJoin(conversations, and(eq(conversations.id, conversationMembers.conversationId), eq(conversations.organizationId, organizationId)))
        .where(and(eq(conversationMembers.conversationId, value.conversationId), eq(conversationMembers.userId, req.user!.id), isNull(conversationMembers.removedAt))).limit(1);
      if (!membership) return res.status(404).json({ error: 'Conversation introuvable.' });
    }
    if (value.messageId) {
      const [message] = await db.select({ id: messages.id, senderId: messages.senderId, conversationId: messages.conversationId }).from(messages)
        .innerJoin(conversations, and(eq(conversations.id, messages.conversationId), eq(conversations.organizationId, organizationId)))
        .innerJoin(conversationMembers, and(eq(conversationMembers.conversationId, conversations.id), eq(conversationMembers.userId, req.user!.id), isNull(conversationMembers.removedAt)))
        .where(eq(messages.id, value.messageId)).limit(1);
      if (!message || message.senderId !== value.reportedUserId || (value.conversationId && message.conversationId !== value.conversationId)) return res.status(404).json({ error: 'Message introuvable.' });
    }
    const id = 'mrpt_' + crypto.randomUUID();
    await db.insert(messagingReports).values({ id, organizationId, reporterId: req.user!.id, reportedUserId: value.reportedUserId, conversationId: value.conversationId || null, messageId: value.messageId || null, reason: value.reason, details: value.details?.trim() || '' });
    return res.status(201).json({ id, status: 'OPEN' });
  } catch (err: any) { return sendError(res, err, req, 'CREATE_MESSAGING_REPORT'); }
});

// Message edits accept only a fresh E2EE envelope from the original sender.
apiRouter.patch('/messages/:id', requireAuth, messagingSendRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const parsed = z.object({
      ciphertext: z.string().min(1).max(400_000),
      iv: z.string().min(1).max(256),
      senderPublicKey: z.string().min(1).max(4096),
    }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Enveloppe chiffrée invalide.', details: parsed.error.flatten() });
    const [message] = await db.select({ id: messages.id, senderId: messages.senderId, conversationId: messages.conversationId, deletedAt: messages.deletedAt })
      .from(messages)
      .innerJoin(conversations, and(eq(conversations.id, messages.conversationId), eq(conversations.organizationId, organizationId)))
      .innerJoin(conversationMembers, and(eq(conversationMembers.conversationId, conversations.id), eq(conversationMembers.userId, req.user!.id), isNull(conversationMembers.removedAt)))
      .where(eq(messages.id, req.params.id)).limit(1);
    if (!message || message.senderId !== req.user!.id || message.deletedAt) return res.status(404).json({ error: 'Message introuvable ou modification non autorisée.' });
    const editedAt = new Date();
    const [updated] = await db.update(messages).set({ ...parsed.data, editedAt })
      .where(and(eq(messages.id, message.id), eq(messages.senderId, req.user!.id), isNull(messages.deletedAt)))
      .returning({ id: messages.id, editedAt: messages.editedAt });
    if (!updated) return res.status(409).json({ error: 'Le message a été modifié simultanément.' });
    const recipients = await db.select({ userId: conversationMembers.userId }).from(conversationMembers)
      .innerJoin(users, and(eq(users.id, conversationMembers.userId), eq(users.organizationId, organizationId), eq(users.isActive, true)))
      .where(and(eq(conversationMembers.conversationId, message.conversationId), isNull(conversationMembers.removedAt)));
    await Promise.allSettled(recipients.map(({ userId }) => redisClient.sendSignaling(userId, {
      type: 'MESSAGE_EDITED', conversationId: message.conversationId, messageId: updated.id,
    })));
    return res.json({ id: updated.id, editedAt: updated.editedAt });
  } catch (err: any) { return sendError(res, err, req, 'EDIT_MESSAGING_MESSAGE'); }
});

// Delete-for-everyone is a server-authoritative tombstone. The encrypted payload is never decrypted here.
apiRouter.delete('/messages/:id/everyone', requireAuth, messagingSendRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const [message] = await db.select({ id: messages.id, senderId: messages.senderId, conversationId: messages.conversationId, deletedAt: messages.deletedAt })
      .from(messages)
      .innerJoin(conversations, and(eq(conversations.id, messages.conversationId), eq(conversations.organizationId, organizationId)))
      .innerJoin(conversationMembers, and(eq(conversationMembers.conversationId, conversations.id), eq(conversationMembers.userId, req.user!.id), isNull(conversationMembers.removedAt)))
      .where(eq(messages.id, req.params.id)).limit(1);
    if (!message || message.senderId !== req.user!.id || message.deletedAt) return res.status(404).json({ error: 'Message introuvable ou suppression non autorisée.' });
    const deletedAt = new Date();
    const updated = await db.transaction(async (tx) => {
      const [row] = await tx.update(messages).set({ deletedAt, deletedBy: req.user!.id, attachmentUrl: '' })
        .where(and(eq(messages.id, message.id), eq(messages.senderId, req.user!.id), isNull(messages.deletedAt)))
        .returning({ id: messages.id, deletedAt: messages.deletedAt });
      if (!row) return null;
      const attachments = await tx.select({ id: messagingAttachments.id, storageUrl: messagingAttachments.storageUrl, storageType: messagingAttachments.storageType })
        .from(messagingAttachments).where(and(eq(messagingAttachments.messageId, message.id), eq(messagingAttachments.organizationId, organizationId)));
      if (attachments.length) {
        await tx.insert(messagingAttachmentDeletionJobs).values(attachments.map((attachment) => ({
          id: 'madel_' + crypto.randomUUID(), organizationId, storageUrl: attachment.storageUrl, storageType: attachment.storageType,
        })));
        for (const attachment of attachments) await tx.delete(messagingAttachments).where(eq(messagingAttachments.id, attachment.id));
      }
      await tx.delete(messagingMessageReactions).where(eq(messagingMessageReactions.messageId, message.id));
      await tx.delete(messagingMessagePins).where(eq(messagingMessagePins.messageId, message.id));
      return row;
    });
    if (!updated) return res.status(409).json({ error: 'Le message a déjà été modifié. Actualisez la conversation.' });
    const recipients = await db.select({ userId: conversationMembers.userId }).from(conversationMembers)
      .innerJoin(users, and(eq(users.id, conversationMembers.userId), eq(users.organizationId, organizationId), eq(users.isActive, true)))
      .where(and(eq(conversationMembers.conversationId, message.conversationId), isNull(conversationMembers.removedAt)));
    await Promise.allSettled(recipients.map(({ userId }) => redisClient.sendSignaling(userId, {
      type: 'MESSAGE_DELETED', conversationId: message.conversationId, messageId: updated.id,
    })));
    return res.json({ id: updated.id, deletedAt: updated.deletedAt, deletedForEveryone: true });
  } catch (err: any) { return sendError(res, err, req, 'DELETE_MESSAGE_FOR_EVERYONE'); }
});

apiRouter.post('/messages', requireAuth, messagingSendRateLimiter, handleSendMessage);
apiRouter.post('/messaging/messages', requireAuth, messagingSendRateLimiter, handleSendMessage);
apiRouter.post('/conversations/:id/messages', requireAuth, messagingSendRateLimiter, handleSendMessage);

// Get Messages for Conversation
const handleGetMessages = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') {
      return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    }
    const conversationId = req.params.id;

    // Verify membership and organization
    const conv = await db
      .select()
      .from(conversations)
      .where(and(eq(conversations.id, conversationId), eq(conversations.organizationId, organizationId)))
      .limit(1);

    if (conv.length === 0) {
      return res.status(404).json({ error: 'Conversation introuvable.' });
    }

    const membership = await db
      .select({ id: conversationMembers.id, joinedAt: conversationMembers.joinedAt })
      .from(conversationMembers)
      .where(and(eq(conversationMembers.conversationId, conversationId), eq(conversationMembers.userId, req.user!.id), isNull(conversationMembers.removedAt)))
      .limit(1);

    if (membership.length === 0) {
      // Conceal both missing and non-member conversations to prevent membership enumeration.
      return res.status(404).json({ error: 'Conversation introuvable.' });
    }

    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 50));
    const offset = (page - 1) * limit;

    const [countResult, msgList] = await Promise.all([
      db.select({ count: count() })
        .from(messages)
        .innerJoin(users, eq(users.id, messages.senderId))
        .where(and(eq(messages.conversationId, conversationId), eq(users.organizationId, organizationId), sql`${messages.createdAt} >= ${membership[0].joinedAt}`)),
      db
        .select({
          id: messages.id,
          conversationId: messages.conversationId,
          senderId: messages.senderId,
          ciphertext: messages.ciphertext,
          iv: messages.iv,
          senderPublicKey: messages.senderPublicKey,
          attachmentUrl: messages.attachmentUrl,
          attachmentId: messagingAttachments.id,
          attachmentMimeType: messagingAttachments.mimeType,
          attachmentFileName: messagingAttachments.fileName,
          readReceiptCount: sql<number>`(SELECT COUNT(*)::int FROM message_read_receipts mr INNER JOIN conversation_members cmr ON cmr.conversation_id = mr.conversation_id AND cmr.user_id = mr.user_id INNER JOIN users ur ON ur.id = mr.user_id AND ur.organization_id = ${organizationId} AND ur.is_active = true WHERE mr.message_id = ${messages.id} AND mr.organization_id = ${organizationId} AND cmr.conversation_id = ${conversationId} AND mr.user_id <> ${messages.senderId} AND cmr.removed_at IS NULL AND mr.read_at >= cmr.joined_at)`,
          isRead: messages.isRead,
          deletedAt: messages.deletedAt,
          editedAt: messages.editedAt,
          createdAt: messages.createdAt,
        })
        .from(messages)
        .innerJoin(users, eq(users.id, messages.senderId))
        .leftJoin(messagingAttachments, eq(messages.attachmentUrl, sql`'/api/messaging/attachments/' || ${messagingAttachments.id} || '/download'`))
        .where(and(eq(messages.conversationId, conversationId), eq(users.organizationId, organizationId), sql`${messages.createdAt} >= ${membership[0].joinedAt}`))
        .orderBy(req.query.latest === 'true' ? desc(messages.createdAt) : asc(messages.createdAt))
        .limit(limit)
        .offset(offset),
    ]);

    const total = Number(countResult[0]?.count || 0);
    const totalPages = Math.ceil(total / limit);
    // The UI requests the latest page but renders messages chronologically.
    if (req.query.latest === 'true') msgList.reverse();

    // Never return legacy raw storage URLs or arbitrary external links to clients.
    const safeMsgList = msgList.map((message) => {
      const value = typeof message.attachmentUrl === 'string' ? message.attachmentUrl : '';
      const prefix = '/api/documents/';
      const suffix = '/download';
      const documentId = value.startsWith(prefix) && value.endsWith(suffix)
        ? value.slice(prefix.length, -suffix.length)
        : '';
      const isProtectedDocumentPath = /^[A-Za-z0-9_-]+$/.test(documentId);
      const isProtectedMessagingPath = typeof message.attachmentId === 'string' && value === '/api/messaging/attachments/' + message.attachmentId + '/download';
      return { ...message, attachmentUrl: !message.deletedAt && (isProtectedMessagingPath || isProtectedDocumentPath) ? value : '' };
    });

    res.setHeader('X-Total-Count', total);
    res.setHeader('X-Page', page);
    res.setHeader('X-Limit', limit);
    res.setHeader('X-Total-Pages', totalPages);

    if (req.query.paginated === 'true' || req.query.page !== undefined) {
      return res.json({
        data: safeMsgList,
        pagination: { total, page, limit, totalPages, hasMore: page * limit < total },
      });
    }

    res.json(safeMsgList);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_MESSAGES');
  }
};

apiRouter.get('/conversations/:id/messages', requireAuth, handleGetMessages);
apiRouter.get('/messaging/conversations/:id/messages', requireAuth, handleGetMessages);

// ============================================================
// 6. LMS & COURSES
// ============================================================

// Get Courses
apiRouter.get('/courses', requireAuth, requireDirectionPersonnelPermission('academic.courses.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    if (!orgId || req.user!.scope !== 'SCHOOL') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const conditions: any[] = [eq(courses.organizationId, orgId)];

    if (req.user!.role === 'PROFESSEUR') {
      const [teacher] = await db.select({ id: teachers.id }).from(teachers)
        .where(and(eq(teachers.userId, req.user!.id), eq(teachers.organizationId, orgId))).limit(1);
      const assignedClassIds = await getTeacherAssignedClassIds(req.user!.id, orgId);
      if (!teacher || !assignedClassIds.length) return res.json([]);
      conditions.push(eq(courses.teacherId, teacher.id), inArray(courses.classId, assignedClassIds), sql`EXISTS (
          SELECT 1 FROM teacher_assignments ta
          WHERE ta.organization_id = ${orgId}
            AND ta.teacher_id = ${courses.teacherId}
            AND ta.class_id = ${courses.classId}
            AND ta.subject_id = ${courses.subjectId}
            AND ta.id = (
              SELECT ta_latest.id FROM teacher_assignments ta_latest
              WHERE ta_latest.organization_id = ta.organization_id
                AND ta_latest.class_id = ta.class_id
                AND ta_latest.subject_id = ta.subject_id
              ORDER BY ta_latest.created_at DESC, ta_latest.id DESC
              LIMIT 1
            )
            AND EXISTS (
              SELECT 1 FROM class_subjects cs
              WHERE cs.organization_id = ta.organization_id
                AND cs.class_id = ta.class_id
                AND cs.subject_id = ta.subject_id
            )
        )`);
    } else if (req.user!.role === 'ELEVE') {
      const [student] = await db.select({ classId: students.classId }).from(students)
        .where(and(eq(students.userId, req.user!.id), eq(students.organizationId, orgId), inArray(students.status, ['ENROLLED', 'ACTIVE']))).limit(1);
      if (!student?.classId) return res.json([]);
      conditions.push(eq(courses.classId, student.classId), eq(courses.status, 'PUBLISHED'));
    } else if (req.user!.role === 'PARENT') {
      const childIds = await getGuardianChildrenIds(req.user!.id, orgId);
      if (!childIds.length) return res.json([]);
      const children = await db.select({ classId: students.classId }).from(students)
        .where(and(inArray(students.id, childIds), eq(students.organizationId, orgId), inArray(students.status, ['ENROLLED', 'ACTIVE'])));
      const classIds: string[] = Array.from(new Set(children.flatMap((child) => child.classId ? [child.classId] : [])));
      if (!classIds.length) return res.json([]);
      conditions.push(inArray(courses.classId, classIds), eq(courses.status, 'PUBLISHED'));
    } else if (req.user!.role !== 'DIRECTION') {
      return res.status(403).json({ error: 'Accès non autorisé aux supports pédagogiques.' });
    }

    const list = await db.select({
      id: courses.id,
      organizationId: courses.organizationId,
      classId: courses.classId,
      subjectId: courses.subjectId,
      teacherId: courses.teacherId,
      title: courses.title,
      description: courses.description,
      coverUrl: courses.coverUrl,
      status: courses.status,
      createdAt: courses.createdAt,
      className: classes.name,
      subjectName: subjects.name,
      teacherName: sql<string>`COALESCE(${users.fullName}, NULLIF(CONCAT(${personnel.firstName}, ' ', ${personnel.lastName}), ' '), ${teachers.matricule})`,
    }).from(courses)
      .innerJoin(classes, and(eq(classes.id, courses.classId), eq(classes.organizationId, orgId)))
      .innerJoin(subjects, and(eq(subjects.id, courses.subjectId), eq(subjects.organizationId, orgId)))
      .innerJoin(teachers, and(eq(teachers.id, courses.teacherId), eq(teachers.organizationId, orgId)))
      .leftJoin(users, and(eq(users.id, teachers.userId), eq(users.organizationId, orgId)))
      .leftJoin(personnel, and(eq(personnel.id, teachers.personnelId), eq(personnel.organizationId, orgId)))
      .where(and(...conditions))
      .orderBy(desc(courses.createdAt));
    return res.json(list);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_COURSES');
  }
});

// Create Course — tenant-checked class, subject and teacher relations.
apiRouter.get('/courses/eligible-options', requireAuth, requireRole(['PROFESSEUR']), requireDirectionOrTeacherPermission('academic.courses.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const classId = typeof req.query.classId === 'string' ? req.query.classId.trim() : '';
    if (!classId) return res.status(400).json({ error: 'Classe requise.' });
    const [classRow] = await db.select({ id: classes.id }).from(classes)
      .where(and(eq(classes.id, classId), eq(classes.organizationId, orgId))).limit(1);
    if (!classRow) return res.status(404).json({ error: 'Classe introuvable.' });

    const conditions = [
      eq(teacherAssignments.organizationId, orgId),
      eq(teacherAssignments.classId, classId),
      eq(classSubjects.organizationId, orgId),
      eq(classSubjects.classId, classId),
    ];
    let currentTeacherId: string | null = null;
    if (req.user!.role === 'PROFESSEUR') {
      const teacher = await getTeacherForUser(req.user!.id, orgId);
      if (!teacher) return res.json([]);
      currentTeacherId = teacher.id;
    }

    const rows = await db.select({
      subjectId: subjects.id,
      subjectName: subjects.name,
      subjectCode: subjects.code,
      teacherId: teachers.id,
      teacherName: sql<string>`COALESCE(NULLIF(${users.fullName}, ''), ${teachers.matricule})`,
      createdAt: teacherAssignments.createdAt,
    }).from(teacherAssignments)
      .innerJoin(classSubjects, and(
        eq(classSubjects.organizationId, teacherAssignments.organizationId),
        eq(classSubjects.classId, teacherAssignments.classId),
        eq(classSubjects.subjectId, teacherAssignments.subjectId),
      ))
      .innerJoin(subjects, and(eq(subjects.id, teacherAssignments.subjectId), eq(subjects.organizationId, orgId)))
      .innerJoin(teachers, and(eq(teachers.id, teacherAssignments.teacherId), eq(teachers.organizationId, orgId)))
      .leftJoin(users, and(eq(users.id, teachers.userId), eq(users.organizationId, orgId)))
      .where(and(...conditions))
      .orderBy(subjects.name, desc(teacherAssignments.createdAt), desc(teacherAssignments.id));

    const latestBySubject = new Map<string, typeof rows[number]>();
    for (const row of rows) if (!latestBySubject.has(row.subjectId)) latestBySubject.set(row.subjectId, row);
    return res.json([...latestBySubject.values()]
      .filter(row => !currentTeacherId || row.teacherId === currentTeacherId)
      .map(({ createdAt, ...row }) => row));
  } catch (err: any) {
    return sendError(res, err, req, 'GET_COURSE_ELIGIBLE_OPTIONS');
  }
});

apiRouter.post('/courses', requireAuth, requireRole(['PROFESSEUR']), requireDirectionOrTeacherPermission('academic.courses.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    if (!orgId || req.user!.scope !== 'SCHOOL') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const { classId, subjectId, title, description, content, resourceUrl, coverUrl, teacherId: requestedTeacherId } = req.body || {};
    if (typeof classId !== 'string' || !classId || typeof subjectId !== 'string' || !subjectId || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Classe, matière et titre du cours requis.' });
    }
    if (title.trim().length > 180 || (description !== undefined && (typeof description !== 'string' || description.length > 3000)) ||
        (content !== undefined && (typeof content !== 'string' || content.length > 30000))) {
      return res.status(400).json({ error: 'Le titre, la description ou le contenu dépasse la longueur autorisée.' });
    }
    const [schoolClass] = await db.select({ id: classes.id }).from(classes)
      .where(and(eq(classes.id, classId), eq(classes.organizationId, orgId))).limit(1);
    const [schoolSubject] = await db.select({ id: subjects.id }).from(subjects)
      .where(and(eq(subjects.id, subjectId), eq(subjects.organizationId, orgId))).limit(1);
    if (!schoolClass || !schoolSubject) return res.status(400).json({ error: 'La classe ou la matière ne correspond pas à cet établissement.' });
    const [configuredSubject] = await db.select({ id: classSubjects.id }).from(classSubjects)
      .where(and(
        eq(classSubjects.organizationId, orgId),
        eq(classSubjects.classId, classId),
        eq(classSubjects.subjectId, subjectId),
      )).limit(1);
    if (!configuredSubject) return res.status(400).json({ error: 'Cette matière n’est pas configurée pour la classe sélectionnée.' });

    let teacherId: string | null = null;
    const [responsibleAssignment] = await db.select({ teacherId: teacherAssignments.teacherId })
      .from(teacherAssignments)
      .where(and(
        eq(teacherAssignments.organizationId, orgId),
        eq(teacherAssignments.classId, classId),
        eq(teacherAssignments.subjectId, subjectId),
      ))
      .orderBy(desc(teacherAssignments.createdAt), desc(teacherAssignments.id))
      .limit(1);
    if (!responsibleAssignment) {
      return res.status(400).json({ error: 'Aucun professeur responsable n’est affecté à cette matière pour cette classe.' });
    }

    if (req.user!.role === 'PROFESSEUR') {
      const teacher = await getTeacherForUser(req.user!.id, orgId);
      if (!teacher || teacher.id !== responsibleAssignment.teacherId ||
          !(await requireTeacherClassAccess(req.user!, classId)) ||
          !(await requireTeacherSubjectAccess(req.user!, classId, subjectId))) {
        return res.status(403).json({ error: 'Vous devez être le professeur responsable de cette matière dans cette classe pour publier le cours.' });
      }
      teacherId = teacher.id;
    } else {
      if (typeof requestedTeacherId !== 'string' || requestedTeacherId !== responsibleAssignment.teacherId) {
        return res.status(400).json({ error: 'Le professeur sélectionné ne correspond pas au responsable affecté à cette matière.' });
      }
      teacherId = responsibleAssignment.teacherId;
    }

    const rawResourceUrl = typeof resourceUrl === 'string' ? resourceUrl.trim() : '';
    if (rawResourceUrl && !/^https:\/\//i.test(rawResourceUrl) && !rawResourceUrl.startsWith('/api/documents/')) {
      return res.status(400).json({ error: 'Le lien de ressource doit être une URL HTTPS ou un lien de document interne autorisé.' });
    }
    const safeResourceUrl = rawResourceUrl.slice(0, 1000);
    const id = 'crs_' + crypto.randomUUID();
    await db.transaction(async (tx: any) => {
      await tx.insert(courses).values({
        id, organizationId: orgId, classId, subjectId, teacherId,
        title: title.trim(),
        description: typeof description === 'string' ? description.trim() : (typeof content === 'string' ? content.slice(0, 100) : ''),
        coverUrl: typeof coverUrl === 'string' ? coverUrl.trim().slice(0, 1000) : safeResourceUrl,
        status: 'PUBLISHED',
      });
      if (typeof content === 'string' && content.trim()) {
        await tx.insert(lessons).values({
          id: 'lsn_' + crypto.randomUUID(), courseId: id, title: 'Support principal',
          content: content.trim(), videoUrl: safeResourceUrl, orderIndex: 1,
        });
      }
    });
    await logAudit({ organizationId: orgId, userId: req.user!.id, action: 'COURSE_CREATED', entity: 'COURSE', entityId: id, details: 'Support pédagogique publié.' });
    return res.status(201).json({ id, title: title.trim(), description: description || '', classId, subjectId, teacherId });
  } catch (err: any) {
    return sendError(res, err, req, 'CREATE_COURSE');
  }
});

async function getAuthorizedCourse(req: AuthenticatedRequest, res: Response) {
  const orgId = req.user!.organizationId;
  if (!orgId || req.user!.scope !== 'SCHOOL') {
    res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    return null;
  }
  const [course] = await db.select().from(courses).where(and(
    eq(courses.id, req.params.id), eq(courses.organizationId, orgId),
  )).limit(1);
  if (!course) {
    res.status(404).json({ error: 'Cours introuvable dans votre établissement.' });
    return null;
  }
  if ((req.user!.role === 'ELEVE' || req.user!.role === 'PARENT') && course.status !== 'PUBLISHED') {
    res.status(404).json({ error: 'Cours introuvable ou non publié.' });
    return null;
  }
  if (req.user!.role === 'DIRECTION') return course;
  if (req.user!.role === 'PROFESSEUR') {
    const teacher = await getTeacherForUser(req.user!.id, orgId);
    if (teacher && teacher.id === course.teacherId &&
        await requireTeacherSubjectAccess(req.user!, course.classId, course.subjectId)) return course;
  } else if (req.user!.role === 'ELEVE') {
    const [student] = await db.select({ classId: students.classId, status: students.status }).from(students).where(and(
      eq(students.userId, req.user!.id), eq(students.organizationId, orgId),
    )).limit(1);
    if (student?.status === 'ENROLLED' && student.classId === course.classId) return course;
  } else if (req.user!.role === 'PARENT') {
    const childIds = await getGuardianChildrenIds(req.user!.id, orgId);
    if (childIds.length) {
      const [child] = await db.select({ id: students.id }).from(students).where(and(
        inArray(students.id, childIds), eq(students.classId, course.classId), eq(students.organizationId, orgId), inArray(students.status, ['ENROLLED', 'ACTIVE']),
      )).limit(1);
      if (child) return course;
    }
  }
  res.status(403).json({ error: 'Vous n’êtes pas autorisé à consulter ce cours.' });
  return null;
}

// Virtual classroom scheduling, attendance and course-scoped access.
apiRouter.get('/courses/:id/virtual-sessions', requireAuth, requireDirectionPersonnelPermission('academic.courses.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const course = await getAuthorizedCourse(req, res);
    if (!course) return;
    const rows = await db.select().from(virtualClassSessions).where(and(
      eq(virtualClassSessions.courseId, course.id),
      eq(virtualClassSessions.organizationId, req.user!.organizationId!),
    )).orderBy(virtualClassSessions.scheduledAt);
    const mine = await db.select({ sessionId: virtualClassAttendance.sessionId, status: virtualClassAttendance.status })
      .from(virtualClassAttendance).where(eq(virtualClassAttendance.userId, req.user!.id));
    const mineBySession = new Map(mine.map(item => [item.sessionId, item.status]));
    return res.json(rows.map(row => ({ ...row, myAttendance: mineBySession.get(row.id) || null })));
  } catch (err: any) {
    return sendError(res, err, req, 'GET_VIRTUAL_CLASS_SESSIONS');
  }
});

apiRouter.post('/courses/:id/virtual-sessions', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), requireDirectionOrTeacherPermission('academic.courses.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const course = await getAuthorizedCourse(req, res);
    if (!course) return;
    const body = req.body || {};
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const scheduledAt = new Date(body.scheduledAt);
    const durationMinutes = Number(body.durationMinutes ?? 45);
    const meetingUrl = typeof body.meetingUrl === 'string' ? body.meetingUrl.trim() : '';
    if (!title || title.length > 180 || description.length > 2000) return res.status(400).json({ error: 'Titre ou description invalide.' });
    if (!Number.isFinite(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now()) return res.status(400).json({ error: 'La séance doit être planifiée à une date future valide.' });
    if (!Number.isInteger(durationMinutes) || durationMinutes < 10 || durationMinutes > 240) return res.status(400).json({ error: 'La durée doit être comprise entre 10 et 240 minutes.' });
    if (meetingUrl && !/^https:\/\//i.test(meetingUrl)) return res.status(400).json({ error: 'Le lien de réunion doit utiliser HTTPS.' });
    let lessonId: string | null = null;
    if (body.lessonId) {
      if (typeof body.lessonId !== 'string') return res.status(400).json({ error: 'Leçon invalide.' });
      const [lesson] = await db.select({ id: lessons.id }).from(lessons).where(and(eq(lessons.id, body.lessonId), eq(lessons.courseId, course.id))).limit(1);
      if (!lesson) return res.status(400).json({ error: 'La leçon ne fait pas partie de ce cours.' });
      lessonId = lesson.id;
    }
    const id = 'vclass_' + crypto.randomUUID();
    const [row] = await db.insert(virtualClassSessions).values({
      id, organizationId: req.user!.organizationId!, courseId: course.id,
      classId: course.classId, teacherId: course.teacherId, lessonId,
      title, description, scheduledAt, durationMinutes, meetingUrl,
      status: 'SCHEDULED', createdByUserId: req.user!.id,
    }).returning();
    await logAudit({ organizationId: req.user!.organizationId!, userId: req.user!.id, action: 'VIRTUAL_CLASS_SESSION_CREATED', entity: 'VIRTUAL_CLASS_SESSION', entityId: id, details: title });
    return res.status(201).json(row);
  } catch (err: any) {
    return sendError(res, err, req, 'CREATE_VIRTUAL_CLASS_SESSION');
  }
});

apiRouter.get('/courses/:id/virtual-sessions/:sessionId/attendance', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), requireDirectionPersonnelPermission('academic.attendance.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const course = await getAuthorizedCourse(req, res);
    if (!course) return;
    const [session] = await db.select({ id: virtualClassSessions.id }).from(virtualClassSessions).where(and(
      eq(virtualClassSessions.id, req.params.sessionId),
      eq(virtualClassSessions.courseId, course.id),
      eq(virtualClassSessions.organizationId, req.user!.organizationId!),
    )).limit(1);
    if (!session) return res.status(404).json({ error: 'Séance introuvable.' });
    const rows = await db.select({
      userId: students.userId,
      studentId: students.id,
      matricule: students.matricule,
      firstName: students.firstName,
      lastName: students.lastName,
      fullName: users.fullName,
      role: users.role,
      status: virtualClassAttendance.status,
      joinedAt: virtualClassAttendance.joinedAt,
      leftAt: virtualClassAttendance.leftAt,
    }).from(students)
      .leftJoin(users, eq(students.userId, users.id))
      .leftJoin(virtualClassAttendance, and(
        eq(virtualClassAttendance.userId, students.userId),
        eq(virtualClassAttendance.sessionId, session.id),
      ))
      .where(and(
        eq(students.organizationId, req.user!.organizationId!),
        eq(students.classId, course.classId),
        inArray(students.status, ['ENROLLED', 'ACTIVE']),
      ));
    return res.json(rows.map(row => ({
      ...row,
      fullName: row.fullName || [row.firstName, row.lastName].filter(Boolean).join(' '),
      role: row.role || 'ELEVE',
      status: row.status || 'NOT_RECORDED',
    })));
  } catch (err: any) {
    return sendError(res, err, req, 'GET_VIRTUAL_CLASS_ATTENDANCE');
  }
});

apiRouter.post('/courses/:id/virtual-sessions/:sessionId/join', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR', 'ELEVE']), (req: AuthenticatedRequest, res: Response, next: NextFunction) => req.user?.role === 'DIRECTION' ? requireOperationalPermission('academic.courses.manage')(req, res, next) : next(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const course = await getAuthorizedCourse(req, res);
    if (!course) return;
    const [session] = await db.select().from(virtualClassSessions).where(and(
      eq(virtualClassSessions.id, req.params.sessionId),
      eq(virtualClassSessions.courseId, course.id),
      eq(virtualClassSessions.organizationId, req.user!.organizationId!),
    )).limit(1);
    if (!session) return res.status(404).json({ error: 'Séance indisponible.' });
    if (session.status !== 'IN_PROGRESS') return res.status(409).json({ error: 'La séance virtuelle n’a pas encore commencé ou est déjà terminée.' });
    const now = new Date();
    const [attendance] = await db.insert(virtualClassAttendance).values({
      id: 'vatt_' + crypto.randomUUID(), sessionId: session.id, userId: req.user!.id,
      status: 'PRESENT', joinedAt: now, leftAt: null,
    }).onConflictDoUpdate({
      target: [virtualClassAttendance.sessionId, virtualClassAttendance.userId],
      set: { status: 'PRESENT', joinedAt: now, leftAt: null },
    }).returning();
    await logAudit({ organizationId: req.user!.organizationId!, userId: req.user!.id, action: 'VIRTUAL_CLASS_ATTENDED', entity: 'VIRTUAL_CLASS_SESSION', entityId: session.id, details: 'Présence enregistrée.' });
    return res.json({ session, attendance });
  } catch (err: any) {
    return sendError(res, err, req, 'JOIN_VIRTUAL_CLASS_SESSION');
  }
});

apiRouter.patch('/courses/:id/virtual-sessions/:sessionId/attendance/:userId', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), requireDirectionOrTeacherPermission('academic.attendance.take'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const course = await getAuthorizedCourse(req, res);
    if (!course) return;
    const status = String(req.body?.status || '');
    if (!['PRESENT', 'ABSENT'].includes(status)) return res.status(400).json({ error: 'Statut de présence invalide.' });
    const [session] = await db.select({ id: virtualClassSessions.id }).from(virtualClassSessions).where(and(
      eq(virtualClassSessions.id, req.params.sessionId),
      eq(virtualClassSessions.courseId, course.id),
      eq(virtualClassSessions.organizationId, req.user!.organizationId!),
    )).limit(1);
    if (!session) return res.status(404).json({ error: 'Séance introuvable.' });
    const [student] = await db.select({ userId: students.userId }).from(students).where(and(
      eq(students.organizationId, req.user!.organizationId!),
      eq(students.classId, course.classId),
      eq(students.userId, req.params.userId),
      inArray(students.status, ['ENROLLED', 'ACTIVE']),
    )).limit(1);
    if (!student?.userId) return res.status(404).json({ error: 'Élève introuvable dans cette classe.' });
    const now = new Date();
    const [attendance] = await db.insert(virtualClassAttendance).values({
      id: 'vatt_' + crypto.randomUUID(),
      sessionId: session.id,
      userId: student.userId,
      status,
      joinedAt: status === 'PRESENT' ? now : null,
      leftAt: null,
    }).onConflictDoUpdate({
      target: [virtualClassAttendance.sessionId, virtualClassAttendance.userId],
      set: { status, joinedAt: status === 'PRESENT' ? now : null, leftAt: null },
    }).returning();
    await logAudit({ organizationId: req.user!.organizationId!, userId: req.user!.id, action: 'VIRTUAL_CLASS_ATTENDANCE_UPDATED', entity: 'VIRTUAL_CLASS_SESSION', entityId: session.id, details: status });
    return res.json(attendance);
  } catch (err: any) {
    return sendError(res, err, req, 'UPDATE_VIRTUAL_CLASS_ATTENDANCE');
  }
});

apiRouter.post('/courses/:id/virtual-sessions/:sessionId/leave', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR', 'ELEVE']), (req: AuthenticatedRequest, res: Response, next: NextFunction) => req.user?.role === 'DIRECTION' ? requireOperationalPermission('academic.courses.manage')(req, res, next) : next(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const course = await getAuthorizedCourse(req, res);
    if (!course) return;
    const [session] = await db.select({ id: virtualClassSessions.id }).from(virtualClassSessions).where(and(
      eq(virtualClassSessions.id, req.params.sessionId),
      eq(virtualClassSessions.courseId, course.id),
      eq(virtualClassSessions.organizationId, req.user!.organizationId!),
    )).limit(1);
    if (!session) return res.status(404).json({ error: 'Séance introuvable.' });
    const [attendance] = await db.update(virtualClassAttendance).set({ status: 'LEFT', leftAt: new Date() }).where(and(
      eq(virtualClassAttendance.sessionId, session.id), eq(virtualClassAttendance.userId, req.user!.id),
      eq(virtualClassAttendance.status, 'PRESENT'),
    )).returning();
    if (!attendance) return res.json({ status: 'LEFT', alreadyClosed: true });
    return res.json(attendance);
  } catch (err: any) {
    return sendError(res, err, req, 'LEAVE_VIRTUAL_CLASS_SESSION');
  }
});

apiRouter.patch('/courses/:id/virtual-sessions/:sessionId/status', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), requireDirectionOrTeacherPermission('academic.courses.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const course = await getAuthorizedCourse(req, res);
    if (!course) return;
    const status = String(req.body?.status || '');
    if (!['IN_PROGRESS', 'COMPLETED', 'CANCELLED'].includes(status)) return res.status(400).json({ error: 'Statut de séance invalide.' });
    const [current] = await db.select({ id: virtualClassSessions.id, status: virtualClassSessions.status }).from(virtualClassSessions).where(and(
      eq(virtualClassSessions.id, req.params.sessionId),
      eq(virtualClassSessions.courseId, course.id),
      eq(virtualClassSessions.organizationId, req.user!.organizationId!),
    )).limit(1);
    if (!current) return res.status(404).json({ error: 'Séance introuvable.' });
    if (current.status === status) return res.json({ success: true, status: current.status });
    if (!canTransitionVirtualClassSession(current.status as any, status as any)) {
      return res.status(409).json({ error: `Transition de séance refusée : ${current.status} → ${status}. Une séance terminée ou annulée ne peut pas être rouverte.` });
    }
    const [row] = await db.update(virtualClassSessions).set({ status, updatedAt: new Date() }).where(and(
      eq(virtualClassSessions.id, current.id),
      eq(virtualClassSessions.courseId, course.id),
      eq(virtualClassSessions.organizationId, req.user!.organizationId!),
      eq(virtualClassSessions.status, current.status),
    )).returning();
    if (!row) return res.status(409).json({ error: 'La séance a été modifiée par une autre opération. Actualisez la liste avant de réessayer.' });
    await logAudit({ organizationId: req.user!.organizationId!, userId: req.user!.id, action: 'VIRTUAL_CLASS_STATUS_CHANGED', entity: 'VIRTUAL_CLASS_SESSION', entityId: row.id, details: status });
    return res.json(row);
  } catch (err: any) {
    return sendError(res, err, req, 'UPDATE_VIRTUAL_CLASS_SESSION');
  }
});

// Get Lessons for Course — course membership is verified before returning lesson content.
apiRouter.get('/courses/:id/lessons', requireAuth, requireDirectionPersonnelPermission('academic.courses.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const course = await getAuthorizedCourse(req, res);
    if (!course) return;
    const lessonList = await db.select().from(lessons)
      .where(eq(lessons.courseId, course.id)).orderBy(lessons.orderIndex);
    return res.json(lessonList);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_COURSE_LESSONS');
  }
});

// Create Lesson — only the course owner or Direction can publish lessons.
apiRouter.post('/courses/:id/lessons', requireAuth, requireRole(['PROFESSEUR']), requireDirectionOrTeacherPermission('academic.courses.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const course = await getAuthorizedCourse(req, res);
    if (!course) return;
    const { title, content, videoUrl, orderIndex } = req.body || {};
    if (typeof title !== 'string' || !title.trim() || title.trim().length > 180 ||
        (content !== undefined && (typeof content !== 'string' || content.length > 30000))) {
      return res.status(400).json({ error: 'Un titre valide et un contenu de leçon valide sont requis.' });
    }
    const order = orderIndex === undefined ? 1 : Number(orderIndex);
    if (!Number.isInteger(order) || order < 1 || order > 10000) return res.status(400).json({ error: 'Ordre de leçon invalide.' });
    const safeVideoUrl = typeof videoUrl === 'string' && (/^https:\/\//i.test(videoUrl.trim()) || videoUrl.trim().startsWith('/api/documents/')) ? videoUrl.trim().slice(0, 1000) : '';
    const id = 'lsn_' + crypto.randomUUID();
    await db.insert(lessons).values({
      id, courseId: course.id, title: title.trim(), content: typeof content === 'string' ? content.trim() : '',
      videoUrl: safeVideoUrl, orderIndex: order,
    });
    await logAudit({ organizationId: req.user!.organizationId!, userId: req.user!.id, action: 'LESSON_CREATED', entity: 'COURSE', entityId: course.id, details: 'Leçon ajoutée à un cours.' });
    return res.status(201).json({ id, title: title.trim(), content: typeof content === 'string' ? content.trim() : '', videoUrl: safeVideoUrl, orderIndex: order });
  } catch (err: any) {
    return sendError(res, err, req, 'CREATE_COURSE_LESSON');
  }
});

// Get Assignments / Homework — role-scoped and tenant-scoped.
const handleGetAssignments = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    if (!orgId || req.user!.scope !== 'SCHOOL') return res.status(403).json({ error: 'Accès réservé aux utilisateurs d’un établissement scolaire.' });
    const conditions: any[] = [eq(assignments.organizationId, orgId)];
    const requestedClassId = typeof req.query.classId === 'string' && req.query.classId.trim() ? req.query.classId.trim() : null;

    if (req.user!.role === 'PROFESSEUR') {
      const [teacher] = await db.select({ id: teachers.id }).from(teachers).where(and(
        eq(teachers.userId, req.user!.id), eq(teachers.organizationId, orgId),
      )).limit(1);
      const assignedClassIds = await getTeacherAssignedClassIds(req.user!.id, orgId);
      if (!teacher || !assignedClassIds.length) return res.json([]);
      conditions.push(eq(assignments.teacherId, teacher.id), inArray(assignments.classId, assignedClassIds), sql`EXISTS (
          SELECT 1 FROM teacher_assignments ta
          WHERE ta.organization_id = ${orgId}
            AND ta.teacher_id = ${assignments.teacherId}
            AND ta.class_id = ${assignments.classId}
            AND ta.subject_id = ${assignments.subjectId}
            AND ta.id = (
              SELECT ta_latest.id FROM teacher_assignments ta_latest
              WHERE ta_latest.organization_id = ta.organization_id
                AND ta_latest.class_id = ta.class_id
                AND ta_latest.subject_id = ta.subject_id
              ORDER BY ta_latest.created_at DESC, ta_latest.id DESC
              LIMIT 1
            )
            AND EXISTS (
              SELECT 1 FROM class_subjects cs
              WHERE cs.organization_id = ta.organization_id
                AND cs.class_id = ta.class_id
                AND cs.subject_id = ta.subject_id
            )
        )`);
      if (requestedClassId) {
        if (!assignedClassIds.includes(requestedClassId)) return res.status(403).json({ error: 'Cette classe ne vous est pas attribuée.' });
        conditions.push(eq(assignments.classId, requestedClassId));
      }
    } else if (req.user!.role === 'ELEVE') {
      const [student] = await db.select({ classId: students.classId }).from(students).where(and(
        eq(students.userId, req.user!.id), eq(students.organizationId, orgId), inArray(students.status, ['ENROLLED', 'ACTIVE']),
      )).limit(1);
      if (!student?.classId) return res.json([]);
      if (requestedClassId && requestedClassId !== student.classId) return res.status(403).json({ error: 'Vous ne pouvez consulter que les devoirs de votre classe.' });
      conditions.push(eq(assignments.classId, student.classId), eq(assignments.status, 'PUBLISHED'));
    } else if (req.user!.role === 'PARENT') {
      const childIds = await getGuardianChildrenIds(req.user!.id, orgId);
      if (!childIds.length) return res.json([]);
      const children = await db.select({ classId: students.classId }).from(students).where(and(
        inArray(students.id, childIds), eq(students.organizationId, orgId), inArray(students.status, ['ENROLLED', 'ACTIVE']),
      ));
      const classIds: string[] = Array.from(new Set(children.flatMap((child) => child.classId ? [child.classId] : [])));
      if (!classIds.length) return res.json([]);
      if (requestedClassId && !classIds.includes(requestedClassId)) return res.status(403).json({ error: 'Cette classe n’est pas associée à votre compte parent.' });
      conditions.push(requestedClassId ? eq(assignments.classId, requestedClassId) : inArray(assignments.classId, classIds), eq(assignments.status, 'PUBLISHED'));
    } else if (req.user!.role === 'DIRECTION') {
      if (requestedClassId) {
        const [schoolClass] = await db.select({ id: classes.id }).from(classes).where(and(
          eq(classes.id, requestedClassId), eq(classes.organizationId, orgId),
        )).limit(1);
        if (!schoolClass) return res.status(404).json({ error: 'Classe introuvable dans cet établissement.' });
        conditions.push(eq(assignments.classId, requestedClassId));
      }
    } else {
      return res.status(403).json({ error: 'Accès non autorisé aux devoirs.' });
    }

    const list = await db.select({
      id: assignments.id,
      organizationId: assignments.organizationId,
      classId: assignments.classId,
      subjectId: assignments.subjectId,
      title: assignments.title,
      description: assignments.description,
      dueDate: assignments.dueDate,
      status: assignments.status,
      createdAt: assignments.createdAt,
      className: classes.name,
      subjectName: subjects.name,
      teacherName: sql<string>`COALESCE(${users.fullName}, NULLIF(CONCAT(${personnel.firstName}, ' ', ${personnel.lastName}), ' '), ${teachers.matricule})`,
    }).from(assignments)
      .innerJoin(classes, and(eq(classes.id, assignments.classId), eq(classes.organizationId, orgId)))
      .innerJoin(subjects, and(eq(subjects.id, assignments.subjectId), eq(subjects.organizationId, orgId)))
      .innerJoin(teachers, and(eq(teachers.id, assignments.teacherId), eq(teachers.organizationId, orgId)))
      .leftJoin(users, and(eq(users.id, teachers.userId), eq(users.organizationId, orgId)))
      .leftJoin(personnel, and(eq(personnel.id, teachers.personnelId), eq(personnel.organizationId, orgId)))
      .where(and(...conditions))
      .orderBy(desc(assignments.dueDate));
    return res.json(list);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_ASSIGNMENTS');
  }
};

apiRouter.get('/assignments', requireAuth, requireDirectionPersonnelPermission('academic.assignments.read'), handleGetAssignments);
apiRouter.get('/homework', requireAuth, requireDirectionPersonnelPermission('academic.assignments.read'), handleGetAssignments);

// Create Assignment / Homework — validate all linked records before writing.
const handleCreateAssignment = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    if (!orgId || req.user!.scope !== 'SCHOOL') return res.status(403).json({ error: 'Accès réservé aux utilisateurs d’un établissement scolaire.' });
    const { classId, subjectId, title, description, dueDate, teacherId: requestedTeacherId } = req.body || {};
    if (typeof classId !== 'string' || !classId || typeof subjectId !== 'string' || !subjectId ||
        typeof title !== 'string' || !title.trim() || typeof dueDate !== 'string') {
      return res.status(400).json({ error: 'Classe, matière, titre et date limite du devoir sont requis.' });
    }
    const parsedDueDate = new Date(`${dueDate}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || Number.isNaN(parsedDueDate.getTime()) || parsedDueDate.toISOString().slice(0, 10) !== dueDate) {
      return res.status(400).json({ error: 'La date limite du devoir est invalide.' });
    }
    if (title.trim().length > 180 || (description !== undefined && (typeof description !== 'string' || description.length > 3000))) {
      return res.status(400).json({ error: 'Le titre ou la description dépasse la longueur autorisée.' });
    }

    const [schoolClass] = await db.select({ id: classes.id }).from(classes).where(and(
      eq(classes.id, classId), eq(classes.organizationId, orgId),
    )).limit(1);
    const [schoolSubject] = await db.select({ id: subjects.id }).from(subjects).where(and(
      eq(subjects.id, subjectId), eq(subjects.organizationId, orgId),
    )).limit(1);
    if (!schoolClass || !schoolSubject) return res.status(400).json({ error: 'La classe ou la matière ne correspond pas à cet établissement.' });
    const [configuredSubject] = await db.select({ id: classSubjects.id }).from(classSubjects)
      .where(and(
        eq(classSubjects.organizationId, orgId),
        eq(classSubjects.classId, classId),
        eq(classSubjects.subjectId, subjectId),
      )).limit(1);
    if (!configuredSubject) return res.status(400).json({ error: 'Cette matière n’est pas configurée pour la classe sélectionnée.' });
    const [responsibleAssignment] = await db.select({ teacherId: teacherAssignments.teacherId })
      .from(teacherAssignments)
      .where(and(
        eq(teacherAssignments.organizationId, orgId),
        eq(teacherAssignments.classId, classId),
        eq(teacherAssignments.subjectId, subjectId),
      ))
      .orderBy(desc(teacherAssignments.createdAt), desc(teacherAssignments.id))
      .limit(1);
    if (!responsibleAssignment) return res.status(400).json({ error: 'Aucun professeur responsable n’est affecté à cette matière pour cette classe.' });

    let teacherId: string | null = null;
    if (req.user!.role === 'PROFESSEUR') {
      const teacher = await getTeacherForUser(req.user!.id, orgId);
      if (teacher && teacher.id === responsibleAssignment.teacherId &&
          await requireTeacherClassAccess(req.user!, classId) &&
          await requireTeacherSubjectAccess(req.user!, classId, subjectId)) teacherId = teacher.id;
      if (!teacherId) return res.status(403).json({ error: 'Vous devez être le professeur responsable de cette matière dans cette classe pour créer le devoir.' });
    } else {
      if (typeof requestedTeacherId !== 'string' || requestedTeacherId !== responsibleAssignment.teacherId) {
        return res.status(400).json({ error: 'Le professeur sélectionné ne correspond pas au responsable affecté à cette matière.' });
      }
      teacherId = responsibleAssignment.teacherId;
    }

    const id = 'asg_' + crypto.randomUUID();
    await db.insert(assignments).values({
      id, organizationId: orgId, classId, subjectId, teacherId,
      title: title.trim(), description: typeof description === 'string' ? description.trim() : '',
      dueDate, status: 'PUBLISHED',
    });
    await logAudit({ organizationId: orgId, userId: req.user!.id, action: 'ASSIGNMENT_CREATED', entity: 'ASSIGNMENT', entityId: id, details: 'Devoir publié pour une classe de l’établissement.' });
    return res.status(201).json({ id, title: title.trim(), dueDate, classId, subjectId, teacherId });
  } catch (err: any) {
    return sendError(res, err, req, 'CREATE_ASSIGNMENT');
  }
};

apiRouter.post('/assignments', requireAuth, requireRole(['PROFESSEUR']), requireDirectionOrTeacherPermission('academic.assignments.manage'), handleCreateAssignment);
apiRouter.post('/homework', requireAuth, requireRole(['PROFESSEUR']), requireDirectionOrTeacherPermission('academic.assignments.manage'), handleCreateAssignment);

// ============================================================
// 7. REAL DASHBOARD STATS (Strictly zero mock data)
// ============================================================

apiRouter.get('/dashboard/stats', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user;
    if (!actor?.organizationId) {
      return res.status(403).json({ error: 'Accès réservé aux utilisateurs d’un établissement scolaire.' });
    }
    const orgId = actor.organizationId;
    const role = actor.role;
    const result: Record<string, number | string | boolean> = {};

    // Every query is scoped to the authenticated user's organization. Personal
    // roles are further restricted to records linked to the authenticated user.
    if (['DIRECTION', 'ADMINISTRATION'].includes(role)) {
      const [studentsResult, teachersResult, classesResult, invoicesResult, paymentsResult, admissionsResult] = await Promise.all([
        db.select({ count: count() }).from(students).where(eq(students.organizationId, orgId)),
        db.select({ count: count() }).from(teachers).where(eq(teachers.organizationId, orgId)),
        db.select({ count: count() }).from(classes).where(eq(classes.organizationId, orgId)),
        db.select({ count: count() }).from(invoices).where(eq(invoices.organizationId, orgId)),
        db.select({ count: count() }).from(payments).where(eq(payments.organizationId, orgId)),
        db.select({ count: count() }).from(admissions).where(eq(admissions.organizationId, orgId)),
      ]);
      Object.assign(result, {
        studentsCount: Number(studentsResult[0]?.count || 0),
        teachersCount: Number(teachersResult[0]?.count || 0),
        classesCount: Number(classesResult[0]?.count || 0),
        invoicesCount: Number(invoicesResult[0]?.count || 0),
        paymentsCount: Number(paymentsResult[0]?.count || 0),
        admissionsCount: Number(admissionsResult[0]?.count || 0),
      });
    } else if (role === 'COMPTABILITE') {
      const [invoiceRows, paymentRows, registers] = await Promise.all([
        db.select({ count: count() }).from(invoices).where(eq(invoices.organizationId, orgId)),
        db.select({ count: count() }).from(payments).where(eq(payments.organizationId, orgId)),
        db.select().from(cashRegisters).where(eq(cashRegisters.organizationId, orgId)),
      ]);
      Object.assign(result, {
        invoicesCount: Number(invoiceRows[0]?.count || 0),
        paymentsCount: Number(paymentRows[0]?.count || 0),
        openRegistersCount: registers.filter((item: any) => item.isOpen).length,
        totalCashBalance: registers.reduce((sum: number, item: any) => sum + Number(item.currentBalance || 0), 0).toFixed(2),
      });
    } else if (role === 'RH') {
      const [employees, contracts, leaves, payroll] = await Promise.all([
        db.select({ count: count() }).from(hrEmployees).where(eq(hrEmployees.organizationId, orgId)),
        db.select({ count: count() }).from(hrContracts).where(eq(hrContracts.organizationId, orgId)),
        db.select({ count: count() }).from(hrLeaves).where(eq(hrLeaves.organizationId, orgId)),
        db.select({ count: count() }).from(hrPayroll).where(eq(hrPayroll.organizationId, orgId)),
      ]);
      Object.assign(result, {
        hrEmployeesCount: Number(employees[0]?.count || 0),
        hrContractsCount: Number(contracts[0]?.count || 0),
        hrLeavesCount: Number(leaves[0]?.count || 0),
        hrPayrollCount: Number(payroll[0]?.count || 0),
      });
    } else if (role === 'SERVICES_SCOLAIRES') {
      const [loans, transport, maintenance, inventory] = await Promise.all([
        db.select({ count: count() }).from(libraryLoans).where(eq(libraryLoans.organizationId, orgId)),
        db.select({ count: count() }).from(transportAssignments).where(eq(transportAssignments.organizationId, orgId)),
        db.select({ count: count() }).from(maintenanceTickets).where(eq(maintenanceTickets.organizationId, orgId)),
        db.select({ count: count() }).from(inventoryItems).where(eq(inventoryItems.organizationId, orgId)),
      ]);
      Object.assign(result, {
        libraryLoansCount: Number(loans[0]?.count || 0),
        transportAssignmentsCount: Number(transport[0]?.count || 0),
        maintenanceTicketsCount: Number(maintenance[0]?.count || 0),
        inventoryItemsCount: Number(inventory[0]?.count || 0),
      });
    } else if (role === 'PROFESSEUR') {
      const teacherRows = await db.select({ id: teachers.id }).from(teachers)
        .where(and(eq(teachers.organizationId, orgId), eq(teachers.userId, actor.id))).limit(1);
      const teacherId = teacherRows[0]?.id;
      if (teacherId) {
        const assignedClassIds = await getTeacherAssignedClassIds(actor.id, orgId);
        const [coursesRows, assignmentsRows, sessionsRows] = await Promise.all([
          db.select({ count: count() }).from(courses).where(and(
            eq(courses.organizationId, orgId), eq(courses.teacherId, teacherId),
            sql`EXISTS (
          SELECT 1 FROM teacher_assignments ta
          WHERE ta.organization_id = ${orgId}
            AND ta.teacher_id = ${teacherId}
            AND ta.class_id = ${courses.classId}
            AND ta.subject_id = ${courses.subjectId}
            AND ta.id = (
              SELECT ta_latest.id FROM teacher_assignments ta_latest
              WHERE ta_latest.organization_id = ta.organization_id
                AND ta_latest.class_id = ta.class_id
                AND ta_latest.subject_id = ta.subject_id
              ORDER BY ta_latest.created_at DESC, ta_latest.id DESC
              LIMIT 1
            )
            AND EXISTS (
              SELECT 1 FROM class_subjects cs
              WHERE cs.organization_id = ta.organization_id
                AND cs.class_id = ta.class_id
                AND cs.subject_id = ta.subject_id
            )
        )`
          )),
          db.select({ count: count() }).from(assignments).where(and(
            eq(assignments.organizationId, orgId), eq(assignments.teacherId, teacherId),
            sql`EXISTS (
          SELECT 1 FROM teacher_assignments ta
          WHERE ta.organization_id = ${orgId}
            AND ta.teacher_id = ${teacherId}
            AND ta.class_id = ${assignments.classId}
            AND ta.subject_id = ${assignments.subjectId}
            AND ta.id = (
              SELECT ta_latest.id FROM teacher_assignments ta_latest
              WHERE ta_latest.organization_id = ta.organization_id
                AND ta_latest.class_id = ta.class_id
                AND ta_latest.subject_id = ta.subject_id
              ORDER BY ta_latest.created_at DESC, ta_latest.id DESC
              LIMIT 1
            )
            AND EXISTS (
              SELECT 1 FROM class_subjects cs
              WHERE cs.organization_id = ta.organization_id
                AND cs.class_id = ta.class_id
                AND cs.subject_id = ta.subject_id
            )
        )`
          )),
          db.select({ count: count() }).from(attendanceSessions).where(and(
            eq(attendanceSessions.organizationId, orgId), eq(attendanceSessions.teacherId, teacherId),
            sql`(
              ${attendanceSessions.subjectId} IS NULL OR EXISTS (
                SELECT 1 FROM teacher_assignments ta
                INNER JOIN class_subjects cs
                  ON cs.organization_id = ta.organization_id
                 AND cs.class_id = ta.class_id
                 AND cs.subject_id = ta.subject_id
                WHERE ta.organization_id = ${orgId}
                  AND ta.teacher_id = ${teacherId}
                  AND ta.class_id = ${attendanceSessions.classId}
                  AND ta.subject_id = ${attendanceSessions.subjectId}
                  AND ta.id = (
                    SELECT ta_latest.id FROM teacher_assignments ta_latest
                    WHERE ta_latest.organization_id = ta.organization_id
                      AND ta_latest.class_id = ta.class_id
                      AND ta_latest.subject_id = ta.subject_id
                    ORDER BY ta_latest.created_at DESC, ta_latest.id DESC
                    LIMIT 1
                  )
              )
            )`
          )),
        ]);
        Object.assign(result, {
          teacherClassesCount: assignedClassIds.length,
          teacherCoursesCount: Number(coursesRows[0]?.count || 0),
          teacherAssignmentsCount: Number(assignmentsRows[0]?.count || 0),
          teacherAttendanceSessionsCount: Number(sessionsRows[0]?.count || 0),
        });
      }
    } else if (role === 'ELEVE') {
      const studentRows = await db.select({ id: students.id }).from(students)
        .where(and(eq(students.organizationId, orgId), eq(students.userId, actor.id))).limit(1);
      const studentId = studentRows[0]?.id;
      if (studentId) {
        const [gradeRows, reportRows, attendanceRows, submissionRows] = await Promise.all([
          db.select({ count: count() }).from(grades).where(eq(grades.studentId, studentId)),
          db.select({ count: count() }).from(reportCards).where(and(eq(reportCards.organizationId, orgId), eq(reportCards.studentId, studentId), eq(reportCards.status, 'PUBLISHED'))),
          db.select({ count: count() }).from(attendanceRecords).where(eq(attendanceRecords.studentId, studentId)),
          db.select({ count: count() }).from(assignmentSubmissions).where(eq(assignmentSubmissions.studentId, studentId)),
        ]);
        Object.assign(result, {
          gradesCount: Number(gradeRows[0]?.count || 0),
          reportCardsCount: Number(reportRows[0]?.count || 0),
          attendanceRecordsCount: Number(attendanceRows[0]?.count || 0),
          assignmentSubmissionsCount: Number(submissionRows[0]?.count || 0),
        });
      }
    } else if (role === 'PARENT') {
      const guardianRows = await db.select({ id: guardians.id }).from(guardians)
        .where(and(eq(guardians.organizationId, orgId), eq(guardians.userId, actor.id))).limit(1);
      const guardianId = guardianRows[0]?.id;
      if (guardianId) {
        const linked = await db.select({ studentId: studentGuardians.studentId }).from(studentGuardians)
          .where(and(eq(studentGuardians.organizationId, orgId), eq(studentGuardians.guardianId, guardianId)));
        const childIds: string[] = [...new Set<string>(linked.map((row: any) => String(row.studentId)))];
        if (childIds.length) {
          const [reports, attendance, childCount] = await Promise.all([
            db.select({ count: count() }).from(reportCards).where(and(eq(reportCards.organizationId, orgId), inArray(reportCards.studentId, childIds), eq(reportCards.status, 'PUBLISHED'))),
            db.select({ count: count() }).from(attendanceRecords).where(inArray(attendanceRecords.studentId, childIds)),
            Promise.resolve(childIds.length),
          ]);
          Object.assign(result, {
            childrenCount: childCount,
            reportCardsCount: Number(reports[0]?.count || 0),
            attendanceRecordsCount: Number(attendance[0]?.count || 0),
          });
        }
      }
    }

    res.setHeader('Cache-Control', 'private, no-store');
    return res.json(result);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_DASHBOARD_STATS');
  }
});

// ============================================================
// 8. AUDIT LOGS VIEW (School Administration Only)
// ============================================================

const handleGetDirectionAuditLogs = async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user?.organizationId) {
      return res.status(403).json({ error: 'Accès réservé aux utilisateurs d’un établissement scolaire.' });
    }
    const orgId = req.user.organizationId;
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 50));
    const offset = (page - 1) * limit;
    const actionFilter = typeof req.query.action === 'string' ? req.query.action.trim() : '';
    const entityFilter = typeof req.query.entity === 'string' ? req.query.entity.trim() : '';

    const conditions = [eq(auditLogs.organizationId, orgId)];
    if (actionFilter) {
      conditions.push(eq(auditLogs.action, actionFilter));
    }
    if (entityFilter) {
      conditions.push(eq(auditLogs.entity, entityFilter));
    }

    const [countResult, logs] = await Promise.all([
      db
        .select({ count: count() })
        .from(auditLogs)
        .where(and(...conditions)),
      db
        .select({
          id: auditLogs.id,
          action: auditLogs.action,
          entity: auditLogs.entity,
          entityId: auditLogs.entityId,
          details: auditLogs.details,
          ip: auditLogs.ip,
          createdAt: auditLogs.createdAt,
          userFullName: users.fullName,
          actorName: users.fullName,
          actorId: users.id,
          userRole: users.role,
        })
        .from(auditLogs)
        .innerJoin(users, eq(users.id, auditLogs.userId))
        .where(and(...conditions))
        .orderBy(desc(auditLogs.createdAt))
        .limit(limit)
        .offset(offset),
    ]);

    const total = Number(countResult[0]?.count || 0);
    const totalPages = Math.ceil(total / limit);

    const formatted = logs.map((l: any) => ({
      ...l,
      changes: l.details,
    }));

    res.setHeader('X-Total-Count', total);
    res.setHeader('X-Page', page);
    res.setHeader('X-Limit', limit);
    res.setHeader('X-Total-Pages', totalPages);

    if (req.query.paginated === 'true' || req.query.page !== undefined) {
      return res.json({
        data: formatted,
        pagination: { total, page, limit, totalPages, hasMore: page * limit < total },
      });
    }

    res.json(formatted);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_AUDIT_LOGS');
  }
};

apiRouter.get('/audit-logs', requireAuth, requireRole(['ADMINISTRATION']), handleGetDirectionAuditLogs);
apiRouter.get('/direction/audit-logs', requireAuth, requireRole(['ADMINISTRATION']), handleGetDirectionAuditLogs);

// ============================================================
// 8. WEBRTC ICE / TURN SERVERS (Metered.live Integration)
// ============================================================

// TURN credentials are fetched per request from the configured provider.
// Never cache or return a long-lived TURN API key/static credential to browsers.
apiRouter.get('/webrtc/ice-servers', requireAuth, async (_req: AuthenticatedRequest, res: Response) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const turnServerUri = process.env.TURN_SERVER_URI;
  const providerApiKey = process.env.TURN_CREDENTIAL;
  if (turnServerUri && /^https?:\/\//i.test(turnServerUri) && providerApiKey) {
    try {
      const separator = turnServerUri.includes('?') ? '&' : '?';
      const response = await fetch(`${turnServerUri}${separator}apiKey=${encodeURIComponent(providerApiKey)}`, {
        headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000),
      });
      if (response.ok) {
        const servers: unknown = await response.json();
        if (Array.isArray(servers) && servers.length > 0) return res.json({ iceServers: servers });
      }
    } catch {
      console.warn('[WEBRTC] Temporary TURN credentials unavailable; using public STUN only.');
    }
  }
  return res.json({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.relay.metered.ca:80' }], turnUnavailable: true });
});

apiRouter.get('/documents', requireAuth, requireDocumentDirectoryPermission('documents.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    if (!user.organizationId) {
      return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    }
    const orgId = user.organizationId;
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 50));
    const offset = (page - 1) * limit;
    const categoryFilter = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const requestedStudentId = typeof req.query.studentId === 'string' && req.query.studentId.trim() ? req.query.studentId.trim() : undefined;

    let baseDocConditions: any[] = [eq(documents.organizationId, orgId)];

    // Sensitive document metadata is hidden from the general directory too.
    // Direction can see each sensitive category only with its matching active grant.
    if (user.role === 'ADMINISTRATION') {
      baseDocConditions.push(sql`${normalizedDocumentCategorySql()} !~ '(MEDICAL|HEALTH|SANTE|DISCIPLIN)'`);
    } else if (user.role === 'DIRECTION') {
      const grants = await getActiveDirectionDocumentGrants(user.id, orgId);
      if (!grants.has('student.health.read') && !grants.has('student.health.manage')) {
        baseDocConditions.push(sql`${normalizedDocumentCategorySql()} !~ '(MEDICAL|HEALTH|SANTE)'`);
      }
      if (!grants.has('student.discipline.read') && !grants.has('student.discipline.manage')) {
        baseDocConditions.push(sql`${normalizedDocumentCategorySql()} !~ 'DISCIPLIN'`);
      }
    }

    // If ?studentId is supplied, verify access before returning any data
    if (requestedStudentId) {
      if (user.role === 'ADMINISTRATION') {
        const [target] = await db.select({ id: students.id }).from(students)
          .where(and(eq(students.id, requestedStudentId), eq(students.organizationId, orgId))).limit(1);
        if (!target) return res.status(404).json({ error: 'Élève introuvable dans cet établissement.' });
      } else {
        const hasAccess = await requireStudentAccess(user, requestedStudentId);
        if (!hasAccess) return res.status(403).json({ error: 'Accès non autorisé aux documents de cet élève.' });
      }
      baseDocConditions.push(eq(documents.studentId, requestedStudentId));
    } else if (user.role === 'DIRECTION' || user.role === 'ADMINISTRATION') {
      // Direction sees all in tenant
    } else if (user.role === 'PROFESSEUR') {
      const assignedClassIds = await getTeacherAssignedClassIds(user.id, orgId);
      let allowedStudentIds: string[] = [];
      if (assignedClassIds.length > 0) {
        const classStudents = await db
          .select({ id: students.id })
          .from(students)
          .where(and(inArray(students.classId, assignedClassIds), eq(students.organizationId, orgId), inArray(students.status, ['ENROLLED', 'ACTIVE'])));
        allowedStudentIds = classStudents.map((s: { id: string }) => s.id);
      }

      const profConditions = [
        eq(documents.uploadedByUserId, user.id),
        sql`${documents.studentId} IS NULL`,
      ];
      if (allowedStudentIds.length > 0) {
        profConditions.push(inArray(documents.studentId, allowedStudentIds));
      }
      baseDocConditions.push(or(...profConditions));
    } else if (user.role === 'ELEVE') {
      const student = await getStudentForUser(user.id, orgId);
      if (!student || !['ENROLLED', 'ACTIVE'].includes(student.status)) {
        res.setHeader('X-Total-Count', 0);
        return res.json(req.query.paginated === 'true' ? { data: [], pagination: { total: 0, page, limit, totalPages: 0, hasMore: false } } : []);
      }
      baseDocConditions.push(eq(documents.studentId, student.id));
    } else if (user.role === 'PARENT') {
      const guardianChildIds = await getGuardianChildrenIds(user.id, orgId);
      const enrolledChildren = guardianChildIds.length > 0
        ? await db.select({ id: students.id }).from(students).where(and(
            inArray(students.id, guardianChildIds),
            eq(students.organizationId, orgId),
            inArray(students.status, ['ENROLLED', 'ACTIVE']),
          ))
        : [];
      const childrenIds = enrolledChildren.map((student) => student.id);
      if (childrenIds.length === 0) {
        res.setHeader('X-Total-Count', 0);
        return res.json(req.query.paginated === 'true' ? { data: [], pagination: { total: 0, page, limit, totalPages: 0, hasMore: false } } : []);
      }
      baseDocConditions.push(inArray(documents.studentId, childrenIds));
    } else {
      return res.status(403).json({ error: 'Rôle non autorisé pour lister les documents.' });
    }

    if (categoryFilter) {
      baseDocConditions.push(eq(documents.category, categoryFilter));
    }
    if (search) {
      baseDocConditions.push(sql`lower(${documents.title}) LIKE ${'%' + search + '%'}`);
    }

    const [countResult, docList] = await Promise.all([
      db
        .select({ count: count() })
        .from(documents)
        .innerJoin(users, eq(users.id, documents.uploadedByUserId))
        .where(and(...baseDocConditions)),
      db
        .select({
          id: documents.id,
          title: documents.title,
          category: documents.category,
          fileUrl: documents.fileUrl,
          studentId: documents.studentId,
          createdAt: documents.createdAt,
          uploaderName: users.fullName,
          uploaderRole: users.role,
        })
        .from(documents)
        .innerJoin(users, eq(users.id, documents.uploadedByUserId))
        .where(and(...baseDocConditions))
        .orderBy(desc(documents.createdAt))
        .limit(limit)
        .offset(offset),
    ]);

    const total = Number(countResult[0]?.count || 0);
    const totalPages = Math.ceil(total / limit);
    const safeDocList = docList.map((doc) => ({
      ...doc,
      fileUrl: '/api/documents/' + doc.id + '/download',
    }));

    res.setHeader('X-Total-Count', total);
    res.setHeader('X-Page', page);
    res.setHeader('X-Limit', limit);
    res.setHeader('X-Total-Pages', totalPages);

    if (req.query.paginated === 'true' || req.query.page !== undefined) {
      return res.json({
        data: safeDocList,
        pagination: { total, page, limit, totalPages, hasMore: page * limit < total },
      });
    }

    return res.json(safeDocList);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_DOCUMENTS');
  }
});

// Point 4 & 12: Secure Document Upload with MIME/Magic Bytes validation & Student authorization
apiRouter.post('/documents', requireAuth, requireRole(['DIRECTION', 'ADMINISTRATION', 'PROFESSEUR']), requireDocumentUploadPermission('documents.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { title, category, fileData, fileName, mimeType, studentId } = req.body;
    if (!title || !category || !fileData || !fileName) {
      return res.status(400).json({ error: 'Titre, catégorie, fichier et nom de fichier requis.' });
    }

    const user = req.user!;
    if (!user.organizationId) {
      return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    }
    const orgId = user.organizationId;

    const normalizedUploadCategory = String(category ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    const needsHealthUploadGrant = normalizedUploadCategory.includes('MEDICAL') || normalizedUploadCategory.includes('HEALTH') || normalizedUploadCategory.includes('SANTE');
    const needsDisciplineUploadGrant = normalizedUploadCategory.includes('DISCIPLIN');
    if ((needsHealthUploadGrant || needsDisciplineUploadGrant) && user.role === 'ADMINISTRATION') {
      return res.status(403).json({ error: 'L’Administration ne peut pas téléverser des documents médicaux ou disciplinaires.' });
    }
    if (user.role === 'DIRECTION' && (needsHealthUploadGrant || needsDisciplineUploadGrant)) {
      const grants = await getActiveDirectionDocumentGrants(user.id, orgId);
      if ((needsHealthUploadGrant && !grants.has('student.health.manage')) ||
          (needsDisciplineUploadGrant && !grants.has('student.discipline.manage'))) {
        return res.status(403).json({ error: 'Une habilitation de gestion explicite est requise pour téléverser cette catégorie de document.' });
      }
    }

    // Student authorization check
    if (studentId) {
      const stdList = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
      const targetStudent = stdList[0];
      if (!targetStudent) {
        return res.status(404).json({ error: 'Élève introuvable.' });
      }

      if (targetStudent.organizationId !== orgId) {
        return res.status(403).json({ error: 'Accès refusé : cet élève n’appartient pas à votre établissement.' });
      }

      if (user.role === 'PROFESSEUR') {
        const hasAccess = await requireStudentAccess(user, studentId);
        if (!hasAccess) {
          return res.status(403).json({ error: 'Accès refusé : vous n’avez pas accès aux documents de cet élève.' });
        }
      }
    }

    // Point 12: Validate file extension, MIME, size, magic bytes & filename sanitization
    const fileBuffer = Buffer.from(fileData, 'base64');
    const { safeFileName, verifiedMime } = validateSchoolDocumentFile(fileName, fileBuffer, mimeType);

    const uploadResult = await uploadFile({
      fileName: safeFileName,
      buffer: fileBuffer,
      contentType: verifiedMime,
      organizationId: orgId,
      category,
    });

    const docId = 'doc_' + crypto.randomUUID();
    try {
      await db.insert(documents).values({
        id: docId,
        organizationId: orgId,
        title,
        category,
        fileUrl: uploadResult.fileUrl,
        studentId: studentId || null,
        uploadedByUserId: user.id,
      });
    } catch (persistError) {
      // A remote upload that cannot be linked to a school document must not be left behind.
      try {
        await deleteFile(uploadResult.fileUrl, orgId);
      } catch (cleanupError: any) {
        console.error('[STORAGE_ORPHAN_CLEANUP_FAILED]', {
          documentId: docId,
          provider: uploadResult.storageType,
          name: cleanupError?.name || 'UnknownError',
        });
      }
      throw persistError;
    }

    await logAudit({
      organizationId: orgId,
      userId: user.id,
      action: 'UPLOAD_DOCUMENT',
      entity: 'DOCUMENT',
      entityId: docId,
      details: `Document ${title} (${category}) téléversé via ${uploadResult.storageType}`,
    });

    res.status(201).json({
      id: docId,
      title,
      category,
      fileUrl: '/api/documents/' + docId + '/download',
      storageType: uploadResult.storageType,
    });
  } catch (err: any) {
    return sendError(res, err, req, 'UPLOAD_DOCUMENT');
  }
});

// Direct-to-S3 uploads remain disabled until a server-side finalize-and-inspect
// workflow can validate uploaded bytes. Use POST /documents instead.
apiRouter.post('/documents/presign-upload', requireAuth, requireRole(['DIRECTION', 'ADMINISTRATION', 'PROFESSEUR']), requireDocumentUploadPermission('documents.manage'), async (_req: AuthenticatedRequest, res: Response) => {
  return res.status(410).json({ error: 'Le téléversement direct est temporairement désactivé. Utilisez le téléversement sécurisé standard.', code: 'DIRECT_UPLOAD_REQUIRES_SERVER_VALIDATION' });
});

// Authenticated delivery for local files stored by uploadFile().
// A local filename is usable only when a same-tenant database record owns it.
apiRouter.get('/documents/local/:filename', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = req.user!;
    const orgId = user.organizationId;
    const filename = req.params.filename;
    if (!orgId || user.scope === 'PLATFORM') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    if (typeof filename !== 'string' || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9]{1,10}$/.test(filename) || filename.includes('..')) {
      return res.status(404).json({ error: 'Fichier introuvable.' });
    }
    const fileUrl = '/api/documents/local/' + encodeURIComponent(filename);
    const [schoolDoc] = await db.select().from(documents).where(and(eq(documents.organizationId, orgId), eq(documents.fileUrl, fileUrl))).limit(1);
    if (schoolDoc) {
      const normalizedStoredCategory = String(schoolDoc.category ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
      const needsHealthReadGrant = normalizedStoredCategory.includes('MEDICAL') || normalizedStoredCategory.includes('HEALTH') || normalizedStoredCategory.includes('SANTE');
      const needsDisciplineReadGrant = normalizedStoredCategory.includes('DISCIPLIN');
      if ((needsHealthReadGrant || needsDisciplineReadGrant) && user.role === 'ADMINISTRATION') {
        return res.status(403).json({ error: 'Accès réservé aux personnes explicitement habilitées pour cette catégorie de document.' });
      }
      if (user.role === 'DIRECTION' && (needsHealthReadGrant || needsDisciplineReadGrant)) {
        const grants = await getActiveDirectionDocumentGrants(user.id, orgId);
        const hasHealthGrant = grants.has('student.health.read') || grants.has('student.health.manage');
        const hasDisciplineGrant = grants.has('student.discipline.read') || grants.has('student.discipline.manage');
        if ((needsHealthReadGrant && !hasHealthGrant) || (needsDisciplineReadGrant && !hasDisciplineGrant)) {
          await logAudit({ organizationId: orgId, userId: user.id, action: 'DENY_SENSITIVE_DOCUMENT_DOWNLOAD', entity: 'DOCUMENT', entityId: schoolDoc.id, details: 'Accès Direction refusé à un document médical ou disciplinaire sans habilitation correspondante.' });
          return res.status(403).json({ error: 'Une habilitation explicite est requise pour cette catégorie de document.' });
        }
      }
      const allowed = user.role === 'ADMINISTRATION'
        ? true
        : schoolDoc.studentId
          ? await requireStudentAccess(user, schoolDoc.studentId)
          : await requireDocumentAccess(user, schoolDoc.id);
      if (!allowed) return res.status(403).json({ error: 'Accès refusé à ce document.' });
      await logAudit({ organizationId: orgId, userId: user.id, action: 'DOWNLOAD_DOCUMENT', entity: 'DOCUMENT', entityId: schoolDoc.id, details: 'Téléchargement d’un document scolaire.' });
    } else {
        if (user.role !== 'DIRECTION') return res.status(404).json({ error: 'Fichier introuvable.' });
        const [staffDoc] = await db.select({ id: personnelDocuments.id }).from(personnelDocuments)
          .innerJoin(personnel, eq(personnel.id, personnelDocuments.personnelId))
          .where(and(eq(personnelDocuments.organizationId, orgId), eq(personnel.organizationId, orgId), eq(personnelDocuments.fileUrl, fileUrl))).limit(1);
        if (!staffDoc) return res.status(404).json({ error: 'Fichier introuvable.' });
        const [requesterProfile] = await db.select({ id: personnel.id }).from(personnel).where(and(
          eq(personnel.organizationId, orgId),
          eq(personnel.userId, user.id),
          eq(personnel.status, 'ACTIVE'),
        )).limit(1);
        if (!requesterProfile) return res.status(403).json({ error: 'Accès refusé aux documents RH.' });
        const [documentGrant] = await db.select({ id: personnelPermissions.id }).from(personnelPermissions).where(and(
          eq(personnelPermissions.organizationId, orgId),
          eq(personnelPermissions.personnelId, requesterProfile.id),
          eq(personnelPermissions.permission, 'personnel.documents.read'),
          isNull(personnelPermissions.revokedAt),
          or(isNull(personnelPermissions.expiresAt), gt(personnelPermissions.expiresAt, new Date())),
        )).limit(1);
        if (!documentGrant) return res.status(403).json({ error: 'Une habilitation RH explicite est requise.' });
        await logAudit({ organizationId: orgId, userId: user.id, action: 'PERSONNEL_DOCUMENT_DOWNLOADED', entity: 'PERSONNEL_DOCUMENT', entityId: staffDoc.id, details: 'Téléchargement d’un document du personnel.' });
    }
    res.setHeader('Cache-Control', 'private, no-store');
    const download = await getDocumentDownload(fileUrl, undefined, orgId);
    if (download.type === 'REDIRECT') return res.redirect(download.target);
    if (download.type === 'FILE') return res.sendFile(download.target, (error) => { if (download.temporary) void unlink(download.target).catch(() => undefined); if (error && !res.headersSent) res.status(500).end(); });
    return res.status(404).json({ error: 'Fichier physique introuvable.' });
  } catch (err: any) {
    if (err?.message === 'Fichier introuvable.') return res.status(404).json({ error: 'Fichier introuvable.' });
    return sendError(res, err, req, 'DOWNLOAD_LOCAL_DOCUMENT');
  }
});

// Point 2: Secure Document Download workflow (Role, Student & Tenant verification + short-lived signed URL or secure local stream)
apiRouter.get('/documents/:id/download', requireAuth, requireDocumentDirectoryPermission('documents.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const docId = req.params.id;
    const user = req.user!;
    const orgId = user.organizationId;

    // 1. Charger le document
    const docList = await db.select().from(documents).where(eq(documents.id, docId)).limit(1);
    const doc = docList[0];
    if (!doc) {
      return res.status(404).json({ error: 'Document scolaire introuvable.' });
    }

    // 2. Vérifier organizationId
    if (doc.organizationId !== orgId) {
      return res.status(403).json({ error: 'Accès non autorisé à un document d’un autre établissement.' });
    }

    // 3. Administration has school-document access, never blanket access to sensitive records.
    // Medical and disciplinary records require a separate, explicitly authorized workflow.
    const restrictedCategory = isSensitiveDocumentCategory(doc.category);
    if (user.role === 'DIRECTION' && restrictedCategory) {
      const grants = await getActiveDirectionDocumentGrants(user.id, orgId);
      const normalizedCategory = String(doc.category ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
      const needsHealthGrant = /(MEDICAL|HEALTH|SANTE)/.test(normalizedCategory);
      const needsDisciplineGrant = /DISCIPLIN/.test(normalizedCategory);
      const hasHealthGrant = grants.has('student.health.read') || grants.has('student.health.manage');
      const hasDisciplineGrant = grants.has('student.discipline.read') || grants.has('student.discipline.manage');
      if ((needsHealthGrant && !hasHealthGrant) || (needsDisciplineGrant && !hasDisciplineGrant)) {
        await logAudit({
          organizationId: orgId,
          userId: user.id,
          action: 'DENY_SENSITIVE_DOCUMENT_DOWNLOAD',
          entity: 'DOCUMENT',
          entityId: doc.id,
          details: 'Accès Direction refusé à un document médical ou disciplinaire sans habilitation correspondante.',
        });
        return res.status(403).json({ error: 'Une habilitation explicite est requise pour cette catégorie de document.' });
      }
    }
    if (user.role === 'ADMINISTRATION' && restrictedCategory) {
      await logAudit({
        organizationId: orgId,
        userId: user.id,
        action: 'DENY_SENSITIVE_DOCUMENT_DOWNLOAD',
        entity: 'DOCUMENT',
        entityId: doc.id,
        details: 'Accès Administration refusé à un document médical ou disciplinaire.',
      });
      return res.status(403).json({ error: 'Accès réservé aux personnes explicitement habilitées pour cette catégorie de document.' });
    }

    // Administration may read ordinary school/administrative documents within its tenant.
    // All other roles retain the student/document-level authorization checks.
    // 3. Vérifier studentId et autorisations
    if (doc.studentId) {
      const hasStudentAccess = user.role === 'ADMINISTRATION' ? true : await requireStudentAccess(user, doc.studentId);
      if (!hasStudentAccess) {
        return res.status(403).json({ error: 'Accès refusé au document de cet élève.' });
      }
    } else {
      const hasDocAccess = user.role === 'ADMINISTRATION' ? true : await requireDocumentAccess(user, doc.id);
      if (!hasDocAccess) {
        return res.status(403).json({ error: 'Accès refusé à ce document.' });
      }
    }

    res.setHeader('Cache-Control', 'private, no-store');
    await logAudit({
      organizationId: orgId,
      userId: user.id,
      action: 'DOWNLOAD_DOCUMENT',
      entity: 'DOCUMENT',
      entityId: doc.id,
      details: 'Téléchargement d’un document scolaire autorisé.',
    });

    // 4. Générer presigned S3 URL courte durée OU stream local sécurisé en dev/test
    const download = await getDocumentDownload(doc.fileUrl, undefined, orgId);
    if (download.type === 'REDIRECT') {
      return res.redirect(download.target);
    } else if (download.type === 'FILE') {
      return res.sendFile(download.target, (error) => { if (download.temporary) void unlink(download.target).catch(() => undefined); if (error && !res.headersSent) res.status(500).end(); });
    }

    return res.status(404).json({ error: 'Fichier physique introuvable.' });
  } catch (err: any) {
    if (err?.message === 'Fichier introuvable.') return res.status(404).json({ error: 'Fichier introuvable.' });
    return sendError(res, err, req, 'DOWNLOAD_DOCUMENT');
  }
});
