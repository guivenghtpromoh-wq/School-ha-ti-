import express, { Router, Response } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { db } from '../db/index.ts';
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
  teachers,
  teacherAssignments,
  students,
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
  posts,
  comments,
  reactions,
  follows,
  socialReports,
  socialBlocks,
  socialCollections,
  socialCollectionPosts,
  campusLinkStudioDrafts,
  campusLinkStudioSavedDrafts,
  campusLinkNotificationPreferences,
  groups,
  groupMembers,
  groupJoinRequests,
  groupInvitations,
  groupFiles,
  groupEvents,
  groupEventRsvps,
  campusLinkStories,
  campusLinkStoryViews,
  campusLinkStoryReactions,
  campusLinkStoryReplies,
  socialConversations,
  socialConversationMembers,
  socialMessages,
  socialMessageAttachments,
  socialCalls,
  socialPolls,
  socialPollOptions,
  socialPollVotes,
  conversations,
  conversationMembers,
  messages,
  calls,
  callParticipants,
  invoices,
  cashRegisters,
  cashSessions,
  payments,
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
  auditLogs,
  documentSequences,
  idempotencyKeys,
  platformIdentities,
} from '../db/schema.ts';
import { eq, and, or, asc, desc, sql, count, inArray, notInArray, isNull, lt, gt, ilike } from 'drizzle-orm';
import rateLimit from 'express-rate-limit';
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
import {
  uploadFile,
  deleteFile,
  getLocalFilePath,
  getDocumentDownload,
  validateSchoolDocumentFile,
  uploadCampusLinkVideo,
  createCampusLinkVideoUpload,
  verifyCampusLinkVideo,
  readStoredFile,
} from './storage.ts';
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
  postCreateSchema,
  commentCreateSchema,
} from './validation.ts';
import { platformRouter } from './platformRoutes.ts';
import { personnelRouter } from './personnelRoutes.ts';
import { schoolOperationsRouter } from './schoolOperationsRoutes.ts';
import { schoolFeatureRouter } from './schoolFeatureRoutes.ts';
import { supportRouter } from './supportRoutes.ts';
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
  getGuardianChildrenIds,
  requireActiveCampusLinkMember,
} from './authorization.ts';
import { computeKeyFingerprint } from '../utils/crypto.ts';
import { firebaseAuthRouter } from './firebaseRoutes.ts';
import { getFirebaseAdminAuth } from './firebaseAdmin.ts';

// Central error handler without internal leak
export function sendError(res: Response, err: any, req?: AuthenticatedRequest, context?: string) {
  const requestId = crypto.randomUUID();
  console.error(`[API_ERROR] [${requestId}] [${context || 'REQUEST'}] User:${req?.user?.id || 'anon'} Org:${req?.user?.organizationId || 'none'}`, err);
  if (err?.name === 'ZodError') {
    return res.status(400).json({ error: err.issues?.[0]?.message || 'Données invalides.' });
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

// Firebase ID-token exchange; PostgreSQL remains authoritative for roles and tenant scope.
apiRouter.use(firebaseAuthRouter);

async function isCampusLinkStoryAuthorActive(storyId: string): Promise<boolean> {
  const rows = await db.select({ id: campusLinkStories.id }).from(campusLinkStories)
    .innerJoin(users, and(eq(users.id, campusLinkStories.authorId), eq(users.isActive, true)))
    .innerJoin(organizations, and(eq(organizations.id, users.organizationId), eq(organizations.status, 'ACTIVE')))
    .where(eq(campusLinkStories.id, storyId)).limit(1);
  return rows.length > 0;
}

// CampusLink Stories — every read/write is scoped to an active school member and tenant.
apiRouter.get('/social/stories', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const member = actor.scope === 'SCHOOL' ? await requireActiveCampusLinkMember(actor.id) : null;
    if (!member) return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    const now = new Date();
    const blockedRows = await db.select({ blockerId: socialBlocks.blockerId, blockedId: socialBlocks.blockedId })
      .from(socialBlocks).where(or(eq(socialBlocks.blockerId, actor.id), eq(socialBlocks.blockedId, actor.id)));
    const blockedAuthorIds = blockedRows.map(row => row.blockerId === actor.id ? row.blockedId : row.blockerId);
    const expired = await db.select({ id: campusLinkStories.id, storageKey: campusLinkStories.storageKey })
      .from(campusLinkStories)
      .where(and(eq(campusLinkStories.status, 'ACTIVE'), lt(campusLinkStories.expiresAt, now)))
      .limit(100);
    if (expired.length) {
      const cleanedIds = (await Promise.all(expired.map(async item => {
        try { await deleteFile(item.storageKey); return item.id; }
        catch (error: any) {
          console.warn('[CAMPUSLINK_STORY_EXPIRY] Storage cleanup deferred:', error?.message || error);
          return null;
        }
      }))).filter((id): id is string => Boolean(id));
      if (cleanedIds.length) await db.delete(campusLinkStories).where(inArray(campusLinkStories.id, cleanedIds));
    }
    const rows = await db.select({
      id: campusLinkStories.id, authorId: campusLinkStories.authorId,
      authorName: users.fullName, authorAvatar: users.avatarUrl, authorRole: users.role,
      mediaType: campusLinkStories.mediaType, caption: campusLinkStories.caption,
      audience: campusLinkStories.audience, createdAt: campusLinkStories.createdAt,
      expiresAt: campusLinkStories.expiresAt,
    }).from(campusLinkStories)
      .innerJoin(users, and(eq(users.id, campusLinkStories.authorId), eq(users.isActive, true)))
      .innerJoin(organizations, and(eq(organizations.id, users.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(and(
        eq(campusLinkStories.status, 'ACTIVE'),
        gt(campusLinkStories.expiresAt, now),
        or(
          eq(campusLinkStories.audience, 'CAMPUSLINK'),
          and(eq(campusLinkStories.audience, 'SCHOOL'), eq(campusLinkStories.organizationId, member.organizationId)),
          eq(campusLinkStories.authorId, actor.id),
        ),
        blockedAuthorIds.length ? notInArray(campusLinkStories.authorId, blockedAuthorIds) : undefined,
      )).orderBy(desc(campusLinkStories.createdAt)).limit(300);
    if (!rows.length) return res.json({ items: [] });
    const ids = rows.map(row => row.id);
    const [views, reactions, replies] = await Promise.all([
      db.select({ storyId: campusLinkStoryViews.storyId, viewerId: campusLinkStoryViews.viewerId }).from(campusLinkStoryViews).where(inArray(campusLinkStoryViews.storyId, ids)),
      db.select({ storyId: campusLinkStoryReactions.storyId, userId: campusLinkStoryReactions.userId, reactionType: campusLinkStoryReactions.reactionType }).from(campusLinkStoryReactions).where(inArray(campusLinkStoryReactions.storyId, ids)),
      db.select({ storyId: campusLinkStoryReplies.storyId }).from(campusLinkStoryReplies).where(inArray(campusLinkStoryReplies.storyId, ids)),
    ]);
    const counts = new Map<string, number>();
    const seen = new Set<string>();
    const reactionCounts = new Map<string, { LIKE: number; LOVE: number; APPLAUD: number }>();
    const myReactions = new Map<string, string>();
    const replyCounts = new Map<string, number>();
    for (const view of views) {
      counts.set(view.storyId, (counts.get(view.storyId) || 0) + 1);
      if (view.viewerId === actor.id) seen.add(view.storyId);
    }
    for (const reaction of reactions) {
      const value = reactionCounts.get(reaction.storyId) || { LIKE: 0, LOVE: 0, APPLAUD: 0 };
      if (reaction.reactionType === 'LIKE' || reaction.reactionType === 'LOVE' || reaction.reactionType === 'APPLAUD') value[reaction.reactionType]++;
      reactionCounts.set(reaction.storyId, value);
      if (reaction.userId === actor.id) myReactions.set(reaction.storyId, reaction.reactionType);
    }
    for (const reply of replies) replyCounts.set(reply.storyId, (replyCounts.get(reply.storyId) || 0) + 1);
    return res.json({ items: rows.map(row => ({
      ...row, viewsCount: counts.get(row.id) || 0, viewedByMe: seen.has(row.id),
      isMine: row.authorId === actor.id, reactionCounts: reactionCounts.get(row.id) || { LIKE: 0, LOVE: 0, APPLAUD: 0 },
      myReaction: myReactions.get(row.id) || null, repliesCount: replyCounts.get(row.id) || 0,
    })) });
  } catch (err: any) { return sendError(res, err, req, 'CAMPUSLINK_STORIES_LIST'); }
});

apiRouter.post('/social/stories', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const member = actor.scope === 'SCHOOL' && actor.organizationId ? await requireActiveCampusLinkMember(actor.id) : null;
    if (!member || member.organizationId !== actor.organizationId) return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    const input = z.object({
      mediaType: z.enum(['PHOTO', 'VIDEO']),
      caption: z.string().trim().max(500).optional().default(''),
      audience: z.enum(['CAMPUSLINK', 'SCHOOL', 'PRIVATE']).optional().default('CAMPUSLINK'),
      imageDataUrl: z.string().max(11_200_000).optional(),
      storageKey: z.string().min(1).max(300).optional(),
    }).parse(req.body || {});
    let storageKey = '';
    let storageType: 'S3' | 'LOCAL' = 'S3';
    let contentType = '';
    if (input.mediaType === 'PHOTO') {
      const match = input.imageDataUrl?.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
      if (!match) return res.status(400).json({ error: 'Sélectionnez une image JPG, PNG ou WEBP valide.' });
      const buffer = Buffer.from(match[2], 'base64');
      if (!buffer.length || buffer.length > 8 * 1024 * 1024) return res.status(400).json({ error: 'Une image de story ne peut pas dépasser 8 Mo.' });
      const isJpeg = match[1] === 'image/jpeg' && buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
      const isPng = match[1] === 'image/png' && buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]));
      const isWebp = match[1] === 'image/webp' && buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
      if (!isJpeg && !isPng && !isWebp) return res.status(400).json({ error: 'Le contenu du fichier ne correspond pas au format image annoncé.' });
      const uploaded = await uploadFile({
        fileName: 'campus-story.' + (match[1] === 'image/png' ? 'png' : match[1] === 'image/webp' ? 'webp' : 'jpg'),
        buffer, contentType: match[1], organizationId: member.organizationId, category: 'campuslink-story',
      });
      storageKey = uploaded.storageKey; storageType = uploaded.storageType; contentType = match[1];
    } else {
      if (!input.storageKey) return res.status(400).json({ error: 'Téléversez la vidéo avant de publier la story.' });
      const verified = await verifyCampusLinkVideo(input.storageKey, member.organizationId);
      storageKey = input.storageKey; contentType = verified.contentType;
    }
    const id = 'story_' + crypto.randomUUID();
    const createdAt = new Date();
    const expiresAt = new Date(createdAt.getTime() + 24 * 60 * 60 * 1000);
    await db.insert(campusLinkStories).values({
      id, organizationId: member.organizationId, authorId: actor.id,
      mediaType: input.mediaType, storageKey, storageType, contentType,
      caption: input.caption, audience: input.audience, status: 'ACTIVE',
      createdAt, expiresAt,
    });
    return res.status(201).json({ id, authorId: actor.id, authorName: actor.fullName, authorAvatar: actor.avatarUrl || '', mediaType: input.mediaType, caption: input.caption, audience: input.audience, createdAt, expiresAt, viewsCount: 0, viewedByMe: false, isMine: true });
  } catch (err: any) { return sendError(res, err, req, 'CAMPUSLINK_STORIES_CREATE'); }
});

apiRouter.post('/social/stories/photo', requireAuth, express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '8mb' }), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const member = actor.scope === 'SCHOOL' && actor.organizationId ? await requireActiveCampusLinkMember(actor.id) : null;
    if (!member || member.organizationId !== actor.organizationId) return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    if (!Buffer.isBuffer(req.body) || !req.body.length || req.body.length > 8 * 1024 * 1024) return res.status(400).json({ error: 'Image absente ou supérieure à 8 Mo.' });
    const contentType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const isJpeg = contentType === 'image/jpeg' && req.body.length >= 3 && req.body[0] === 0xff && req.body[1] === 0xd8 && req.body[2] === 0xff;
    const isPng = contentType === 'image/png' && req.body.length >= 8 && req.body.subarray(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]));
    const isWebp = contentType === 'image/webp' && req.body.length >= 12 && req.body.subarray(0, 4).toString('ascii') === 'RIFF' && req.body.subarray(8, 12).toString('ascii') === 'WEBP';
    if (!isJpeg && !isPng && !isWebp) return res.status(400).json({ error: 'Le contenu du fichier ne correspond pas au format image annoncé.' });
    let caption = '';
    try { caption = decodeURIComponent(String(req.headers['x-story-caption'] || '')).trim(); }
    catch { return res.status(400).json({ error: 'Légende invalide.' }); }
    if (caption.length > 500) return res.status(400).json({ error: 'La légende ne peut pas dépasser 500 caractères.' });
    const audience = String(req.headers['x-story-audience'] || 'CAMPUSLINK');
    if (!['CAMPUSLINK', 'SCHOOL', 'PRIVATE'].includes(audience)) return res.status(400).json({ error: 'Audience invalide.' });
    const uploaded = await uploadFile({
      fileName: 'campus-story.' + (contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg'),
      buffer: req.body, contentType, organizationId: member.organizationId, category: 'campuslink-story',
    });
    const id = 'story_' + crypto.randomUUID();
    const createdAt = new Date();
    const expiresAt = new Date(createdAt.getTime() + 24 * 60 * 60 * 1000);
    await db.insert(campusLinkStories).values({
      id, organizationId: member.organizationId, authorId: actor.id, mediaType: 'PHOTO',
      storageKey: uploaded.storageKey, storageType: uploaded.storageType, contentType,
      caption, audience, status: 'ACTIVE', createdAt, expiresAt,
    });
    return res.status(201).json({
      id, authorId: actor.id, authorName: actor.fullName, authorAvatar: actor.avatarUrl || '',
      mediaType: 'PHOTO', caption, audience, createdAt, expiresAt, viewsCount: 0,
      viewedByMe: false, isMine: true, reactionCounts: { LIKE: 0, LOVE: 0, APPLAUD: 0 }, myReaction: null, repliesCount: 0,
    });
  } catch (err: any) { return sendError(res, err, req, 'CAMPUSLINK_STORY_PHOTO_UPLOAD'); }
});

apiRouter.post('/social/stories/:id/views', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const member = actor.scope === 'SCHOOL' ? await requireActiveCampusLinkMember(actor.id) : null;
    if (!member) return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    const [story] = await db.select().from(campusLinkStories).where(and(
      eq(campusLinkStories.id, req.params.id),
      eq(campusLinkStories.status, 'ACTIVE'), gt(campusLinkStories.expiresAt, new Date()),
      or(
        eq(campusLinkStories.audience, 'CAMPUSLINK'),
        and(eq(campusLinkStories.audience, 'SCHOOL'), eq(campusLinkStories.organizationId, member.organizationId)),
        eq(campusLinkStories.authorId, actor.id),
      ),
    )).limit(1);
    if (!story) return res.status(404).json({ error: 'Story introuvable ou expirée.' });
    if (!await isCampusLinkStoryAuthorActive(story.id)) return res.status(404).json({ error: 'Story introuvable.' });
    if (story.authorId !== actor.id && await isCampusLinkBlocked(actor.id, story.authorId)) return res.status(404).json({ error: 'Story introuvable.' });
    if (story.authorId !== actor.id) await db.insert(campusLinkStoryViews).values({
      id: 'storyview_' + crypto.randomUUID(), storyId: story.id, viewerId: actor.id,
    }).onConflictDoNothing();
    return res.json({ success: true });
  } catch (err: any) { return sendError(res, err, req, 'CAMPUSLINK_STORY_VIEW'); }
});

apiRouter.get('/social/stories/:id/views', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const member = actor.scope === 'SCHOOL' ? await requireActiveCampusLinkMember(actor.id) : null;
    if (!member) return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    const [story] = await db.select({ id: campusLinkStories.id, authorId: campusLinkStories.authorId })
      .from(campusLinkStories).where(and(eq(campusLinkStories.id, req.params.id), eq(campusLinkStories.status, 'ACTIVE'))).limit(1);
    if (!story) return res.status(404).json({ error: 'Story introuvable.' });
    if (!await isCampusLinkStoryAuthorActive(story.id)) return res.status(404).json({ error: 'Story introuvable.' });
    if (story.authorId !== actor.id) return res.status(403).json({ error: 'Seul l’auteur peut consulter la liste des vues.' });
    const viewers = await db.select({ id: users.id, fullName: users.fullName, avatarUrl: users.avatarUrl, viewedAt: campusLinkStoryViews.viewedAt })
      .from(campusLinkStoryViews).innerJoin(users, and(eq(users.id, campusLinkStoryViews.viewerId), eq(users.isActive, true)))
      .innerJoin(organizations, and(eq(organizations.id, users.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(eq(campusLinkStoryViews.storyId, story.id)).orderBy(desc(campusLinkStoryViews.viewedAt)).limit(200);
    return res.json({ items: viewers });
  } catch (err: any) { return sendError(res, err, req, 'CAMPUSLINK_STORY_VIEWERS'); }
});

apiRouter.post('/social/stories/:id/reactions', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const member = actor.scope === 'SCHOOL' ? await requireActiveCampusLinkMember(actor.id) : null;
    if (!member) return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    const input = z.object({ reactionType: z.enum(['LIKE', 'LOVE', 'APPLAUD']) }).parse(req.body || {});
    const [story] = await db.select({ id: campusLinkStories.id }).from(campusLinkStories).where(and(
      eq(campusLinkStories.id, req.params.id),
      eq(campusLinkStories.status, 'ACTIVE'), gt(campusLinkStories.expiresAt, new Date()),
      or(
        eq(campusLinkStories.audience, 'CAMPUSLINK'),
        and(eq(campusLinkStories.audience, 'SCHOOL'), eq(campusLinkStories.organizationId, member.organizationId)),
        eq(campusLinkStories.authorId, actor.id),
      ),
    )).limit(1);
    if (!story) return res.status(404).json({ error: 'Story introuvable ou expirée.' });
    if (!await isCampusLinkStoryAuthorActive(story.id)) return res.status(404).json({ error: 'Story introuvable.' });
    if (story.authorId !== actor.id && await isCampusLinkBlocked(actor.id, story.authorId)) return res.status(404).json({ error: 'Story introuvable.' });
    await db.insert(campusLinkStoryReactions).values({
      id: 'storyreaction_' + crypto.randomUUID(), storyId: story.id, userId: actor.id,
      reactionType: input.reactionType, createdAt: new Date(), updatedAt: new Date(),
    }).onConflictDoUpdate({
      target: [campusLinkStoryReactions.storyId, campusLinkStoryReactions.userId],
      set: { reactionType: input.reactionType, updatedAt: new Date() },
    });
    return res.json({ success: true, reactionType: input.reactionType });
  } catch (err: any) { return sendError(res, err, req, 'CAMPUSLINK_STORY_REACTION'); }
});

apiRouter.delete('/social/stories/:id/reactions/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const member = actor.scope === 'SCHOOL' ? await requireActiveCampusLinkMember(actor.id) : null;
    if (!member) return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    await db.delete(campusLinkStoryReactions).where(and(
      eq(campusLinkStoryReactions.storyId, req.params.id), eq(campusLinkStoryReactions.userId, actor.id),
    ));
    return res.json({ success: true });
  } catch (err: any) { return sendError(res, err, req, 'CAMPUSLINK_STORY_REACTION_REMOVE'); }
});

apiRouter.post('/social/stories/:id/replies', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const member = actor.scope === 'SCHOOL' ? await requireActiveCampusLinkMember(actor.id) : null;
    if (!member) return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    const input = z.object({ content: z.string().trim().min(1).max(500) }).parse(req.body || {});
    const [story] = await db.select({ id: campusLinkStories.id, authorId: campusLinkStories.authorId, organizationId: campusLinkStories.organizationId }).from(campusLinkStories).where(and(
      eq(campusLinkStories.id, req.params.id),
      eq(campusLinkStories.status, 'ACTIVE'), gt(campusLinkStories.expiresAt, new Date()),
      or(
        eq(campusLinkStories.audience, 'CAMPUSLINK'),
        and(eq(campusLinkStories.audience, 'SCHOOL'), eq(campusLinkStories.organizationId, member.organizationId)),
      ),
    )).limit(1);
    if (!story) return res.status(404).json({ error: 'Story introuvable ou indisponible pour une réponse.' });
    if (!await isCampusLinkStoryAuthorActive(story.id)) return res.status(404).json({ error: 'Story introuvable.' });
    if (await isCampusLinkBlocked(actor.id, story.authorId)) return res.status(404).json({ error: 'Story introuvable.' });
    if (story.authorId === actor.id) return res.status(409).json({ error: 'Vous ne pouvez pas répondre à votre propre story.' });
    const id = 'storyreply_' + crypto.randomUUID();
    const createdAt = new Date();
    await db.transaction(async tx => {
      await tx.insert(campusLinkStoryReplies).values({ id, storyId: story.id, senderId: actor.id, content: input.content, createdAt, isRead: false });
      await tx.insert(notifications).values({
        id: 'notif_' + crypto.randomUUID(), organizationId: story.organizationId, userId: story.authorId,
        type: 'CAMPUSLINK_STORY_REPLY', title: 'Nouvelle réponse à votre story',
        body: actor.fullName + ' a répondu à votre story.', link: '/campuslink?section=FOR_YOU&story=' + story.id, isRead: false,
      });
    });
    return res.status(201).json({ id, storyId: story.id, senderId: actor.id, senderName: actor.fullName, content: input.content, createdAt });
  } catch (err: any) { return sendError(res, err, req, 'CAMPUSLINK_STORY_REPLY'); }
});

apiRouter.get('/social/stories/:id/replies', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const member = actor.scope === 'SCHOOL' ? await requireActiveCampusLinkMember(actor.id) : null;
    if (!member) return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    const [story] = await db.select({ id: campusLinkStories.id, authorId: campusLinkStories.authorId, organizationId: campusLinkStories.organizationId }).from(campusLinkStories).where(eq(campusLinkStories.id, req.params.id)).limit(1);
    if (!story) return res.status(404).json({ error: 'Story introuvable.' });
    if (!await isCampusLinkStoryAuthorActive(story.id)) return res.status(404).json({ error: 'Story introuvable.' });
    if (story.authorId !== actor.id && await isCampusLinkBlocked(actor.id, story.authorId)) return res.status(404).json({ error: 'Story introuvable.' });
    const condition = story.authorId === actor.id
      ? eq(campusLinkStoryReplies.storyId, story.id)
      : and(eq(campusLinkStoryReplies.storyId, story.id), eq(campusLinkStoryReplies.senderId, actor.id));
    const items = await db.select({
      id: campusLinkStoryReplies.id, senderId: campusLinkStoryReplies.senderId,
      senderName: users.fullName, senderAvatar: users.avatarUrl, content: campusLinkStoryReplies.content,
      createdAt: campusLinkStoryReplies.createdAt,
    }).from(campusLinkStoryReplies)
      .innerJoin(users, and(eq(users.id, campusLinkStoryReplies.senderId), eq(users.isActive, true)))
      .innerJoin(organizations, and(eq(organizations.id, users.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(condition).orderBy(asc(campusLinkStoryReplies.createdAt)).limit(100);
    if (story.authorId === actor.id) {
      await db.update(campusLinkStoryReplies).set({ isRead: true }).where(and(eq(campusLinkStoryReplies.storyId, story.id), eq(campusLinkStoryReplies.isRead, false)));
      await db.update(notifications).set({ isRead: true }).where(and(eq(notifications.userId, actor.id), eq(notifications.organizationId, story.organizationId), eq(notifications.type, 'CAMPUSLINK_STORY_REPLY'), eq(notifications.link, '/campuslink?section=FOR_YOU&story=' + story.id)));
    }
    return res.json({ items });
  } catch (err: any) { return sendError(res, err, req, 'CAMPUSLINK_STORY_REPLIES'); }
});

apiRouter.get('/social/stories/:id/media', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const member = actor.scope === 'SCHOOL' ? await requireActiveCampusLinkMember(actor.id) : null;
    if (!member) return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    const [story] = await db.select().from(campusLinkStories).where(and(
      eq(campusLinkStories.id, req.params.id),
      eq(campusLinkStories.status, 'ACTIVE'), gt(campusLinkStories.expiresAt, new Date()),
      or(
        eq(campusLinkStories.audience, 'CAMPUSLINK'),
        and(eq(campusLinkStories.audience, 'SCHOOL'), eq(campusLinkStories.organizationId, member.organizationId)),
        eq(campusLinkStories.authorId, actor.id),
      ),
    )).limit(1);
    if (!story) return res.status(404).json({ error: 'Média introuvable ou story expirée.' });
    if (!await isCampusLinkStoryAuthorActive(story.id)) return res.status(404).json({ error: 'Story introuvable.' });
    if (story.authorId !== actor.id && await isCampusLinkBlocked(actor.id, story.authorId)) return res.status(404).json({ error: 'Média introuvable.' });
    const file = await getDocumentDownload(story.storageKey);
    if (file.type === 'REDIRECT') return res.redirect(302, file.target);
    res.type(story.contentType);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.sendFile(file.target);
  } catch (err: any) { return sendError(res, err, req, 'CAMPUSLINK_STORY_MEDIA'); }
});

apiRouter.delete('/social/stories/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const member = actor.scope === 'SCHOOL' ? await requireActiveCampusLinkMember(actor.id) : null;
    if (!member) return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    const [story] = await db.select().from(campusLinkStories).where(and(
      eq(campusLinkStories.id, req.params.id), eq(campusLinkStories.organizationId, member.organizationId),
      eq(campusLinkStories.authorId, actor.id), eq(campusLinkStories.status, 'ACTIVE'),
    )).limit(1);
    if (!story) return res.status(404).json({ error: 'Story introuvable ou déjà supprimée.' });
    await db.update(campusLinkStories).set({ status: 'REMOVED' }).where(eq(campusLinkStories.id, story.id));
    await deleteFile(story.storageKey).catch((error: any) => console.warn('[CAMPUSLINK_STORY_DELETE] Storage cleanup deferred:', error?.message || error));
    return res.json({ success: true });
  } catch (err: any) { return sendError(res, err, req, 'CAMPUSLINK_STORY_DELETE'); }
});


// Firebase ID-token exchange; PostgreSQL remains authoritative for roles and tenant scope.
apiRouter.use(firebaseAuthRouter);

// Apply dedicated throttling to credential and recovery endpoints.
// The limiter is intentionally IP-based and in-memory; production deployments
// with multiple instances should additionally configure a shared rate-limit store.
const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de tentatives de connexion. Réessayez plus tard.' },
});

const passwordRecoveryRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de demandes de récupération. Réessayez plus tard.' },
});

const passwordResetRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de tentatives de réinitialisation. Réessayez plus tard.' },
});


// Mount Platform Admin and Personnel routers
apiRouter.use(platformRouter);
apiRouter.use(personnelRouter);
apiRouter.use(schoolOperationsRouter);
apiRouter.use(schoolFeatureRouter);
apiRouter.use(supportRouter);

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
          if (!studentRecord || studentRecord.status !== 'ENROLLED') {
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
        // A Direction account created by the platform may have a personnel file.
        // Legacy school-provisioning invitations (DIR-001) remain valid without one.
        const [directionStaff] = await tx.select({ id: personnel.id, status: personnel.status })
          .from(personnel)
          .where(and(
            eq(personnel.organizationId, actCode.organization_id),
            eq(personnel.matricule, actCode.target_identifier),
          )).limit(1);
        if (directionStaff) {
          if (directionStaff.status !== 'ACTIVE') {
            throw { status: 403, message: 'Cette fiche de Direction est suspendue ou inactive. Contactez l’administration de la plateforme.' };
          }
          await tx.update(personnel).set({ userId, updatedAt: new Date() }).where(and(
            eq(personnel.id, directionStaff.id),
            eq(personnel.organizationId, actCode.organization_id),
          ));
        }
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
      ));
    return res.json({ permissions: Array.from(new Set(rows.map((row) => row.permission))) });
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
apiRouter.post('/classes', requireAuth, requireRole(['DIRECTION']), async (req: AuthenticatedRequest, res: Response) => {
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

// Get Subjects
apiRouter.get('/subjects', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const subjectList = await db
      .select()
      .from(subjects)
      .where(eq(subjects.organizationId, req.user!.organizationId))
      .orderBy(subjects.name);
    res.json(subjectList);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Create Subject
apiRouter.post('/subjects', requireAuth, requireRole(['DIRECTION']), async (req: AuthenticatedRequest, res: Response) => {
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
apiRouter.get('/teachers', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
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
          hireDate: teachers.hireDate,
          fullName: sql<string>`COALESCE(${users.fullName}, NULLIF(CONCAT(${personnel.firstName}, ' ', ${personnel.lastName}), ' '), ${teachers.matricule})`,
          email: users.email,
          phone: users.phone,
          isActive: users.isActive,
          activationCode: activationCodes.codeMasked,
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
apiRouter.get('/teachers/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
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
          hireDate: teachers.hireDate,
          fullName: users.fullName,
          email: users.email,
          phone: users.phone,
          isActive: users.isActive,
          activationCode: activationCodes.codeMasked,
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
apiRouter.post('/teachers', requireAuth, requireRole(['DIRECTION']), async (req: AuthenticatedRequest, res: Response) => {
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
      studentConditions.push(inArray(students.classId, assignedClassIds));
    } else if (userRole === 'PARENT') {
      const childrenIds = await getGuardianChildrenIds(req.user!.id, orgId);
      if (childrenIds.length === 0) {
        return res.json([]);
      }
      studentConditions.push(inArray(students.id, childrenIds));
    } else if (userRole === 'ELEVE') {
      studentConditions.push(eq(students.userId, req.user!.id));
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
          status: students.status,
          activationCode: ['DIRECTION', 'ADMINISTRATION'].includes(userRole || '') ? activationCodes.codeMasked : sql`NULL`,
        })
        .from(students)
        .leftJoin(classes, eq(classes.id, students.classId))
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

    res.setHeader('X-Total-Count', total);
    res.setHeader('X-Page', page);
    res.setHeader('X-Limit', limit);
    res.setHeader('X-Total-Pages', totalPages);

    if (req.query.paginated === 'true' || req.query.page !== undefined) {
      return res.json({
        data: studentList,
        pagination: { total, page, limit, totalPages, hasMore: page * limit < total },
      });
    }

    res.json(studentList);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_STUDENTS');
  }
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
      .leftJoin(classes, eq(classes.id, students.classId))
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

    if (classId) {
      const cls = await db.select().from(classes).where(and(eq(classes.id, classId), eq(classes.organizationId, orgId))).limit(1);
      if (cls.length === 0) {
        return res.status(400).json({ error: 'Classe introuvable ou non autorisée dans cet établissement.' });
      }
    }

    const updateData: any = {};
    if (firstName) updateData.firstName = firstName;
    if (lastName) updateData.lastName = lastName;
    if (gender) updateData.gender = gender;
    if (classId !== undefined) updateData.classId = classId || null;
    if (status) updateData.status = status;
    if (birthDate) updateData.birthDate = birthDate;

    await db.update(students).set(updateData).where(and(eq(students.id, studentId), eq(students.organizationId, orgId)));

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
        WHERE fi.organization_id = ${orgId} AND fi.is_active = TRUE AND ay.is_current = TRUE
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
      for (const row of prepared) {
        const id = 'std_' + crypto.randomUUID();
        const activation = generateActivationCode('ACT-ELV');
        await tx.insert(students).values({
          id, organizationId: orgId, matricule: row.matricule,
          firstName: row.firstName, lastName: row.lastName, gender: row.gender,
          birthDate: row.birthDate, classId: row.classId, status: 'ENROLLED',
        });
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
          WHERE fi.organization_id = ${orgId} AND fi.is_active = TRUE AND ay.is_current = TRUE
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
    if (student.status !== 'ENROLLED') return res.status(409).json({ error: 'Seuls les dossiers élèves inscrits peuvent recevoir un code d’activation.' });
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
        await tx.insert(studentGuardians).values({
          id: 'sg_' + crypto.randomUUID(),
          organizationId: orgId,
          studentId: sId,
          guardianId,
          isPrimary: Boolean(isPrimary),
          isFinancial: isFinancial ?? true,
          emergencyContact: Boolean(emergencyContact),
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
        for (const studentId of row.studentIds) await tx.insert(studentGuardians).values({
          id: 'sg_' + crypto.randomUUID(), organizationId: orgId, studentId, guardianId,
          isPrimary: row.isPrimary, isFinancial: row.isFinancial, emergencyContact: row.emergencyContact,
        });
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
// 3. ACADEMIC: ATTENDANCE, ASSESSMENTS, GRADES, TIMETABLE & REPORT CARDS
// ============================================================

// Get Attendance Sessions (Role-scoped access control)
apiRouter.get('/attendance', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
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
      if (assignedClassIds.length === 0) return res.json([]);
      if (requestedClassId) {
        if (!assignedClassIds.includes(requestedClassId)) {
          return res.status(403).json({ error: 'Accès non autorisé aux présences de cette classe.' });
        }
        attendanceConditions.push(eq(attendanceSessions.classId, requestedClassId));
      } else {
        attendanceConditions.push(inArray(attendanceSessions.classId, assignedClassIds));
      }
    } else if (userRole === 'ELEVE') {
      const student = await getStudentForUser(req.user!.id, orgId);
      if (!student || !student.classId) return res.json([]);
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
        .where(and(inArray(students.id, childrenIds), eq(students.organizationId, orgId)));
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
        teacherId: attendanceSessions.teacherId,
        date: attendanceSessions.date,
        status: attendanceSessions.status,
        className: classes.name,
        subjectName: subjects.name,
      })
      .from(attendanceSessions)
      .innerJoin(classes, and(eq(classes.id, attendanceSessions.classId), eq(classes.organizationId, orgId)))
      .leftJoin(subjects, and(eq(subjects.id, attendanceSessions.subjectId), eq(subjects.organizationId, orgId)))
      .where(and(...attendanceConditions))
      .orderBy(desc(attendanceSessions.date));

    res.json(list);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_ATTENDANCE');
  }
});

// Get individual attendance records for a class and date (used by the daily register UI).
apiRouter.get('/attendance/records', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), async (req: AuthenticatedRequest, res: Response) => {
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
    if (req.user!.role === 'PROFESSEUR' && !(await requireTeacherClassAccess(req.user!, classId))) {
      return res.status(403).json({ error: 'Accès refusé à cette classe.' });
    }
    const rows = await db.select({
      studentId: attendanceRecords.studentId,
      status: attendanceRecords.status,
      note: attendanceRecords.note,
      sessionId: attendanceSessions.id,
    })
      .from(attendanceRecords)
      .innerJoin(attendanceSessions, eq(attendanceSessions.id, attendanceRecords.sessionId))
      .where(and(
        eq(attendanceSessions.organizationId, orgId),
        eq(attendanceSessions.classId, classId),
        eq(attendanceSessions.date, date)
      ));
    return res.json(rows);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_ATTENDANCE_RECORDS');
  }
});

// Record Attendance Session (Strict authorization, student integrity check, and atomic transaction)
apiRouter.post('/attendance', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { classId, teacherId: requestedTeacherId, subjectId, date, records } = attendanceSessionSchema.parse(req.body);
    const orgId = req.user!.organizationId;

    // Verify class belongs to tenant
    const classCheck = await db.select().from(classes).where(and(eq(classes.id, classId), eq(classes.organizationId, orgId))).limit(1);
    if (classCheck.length === 0) {
      return res.status(404).json({ error: 'Classe introuvable ou non autorisée dans votre établissement.' });
    }

    // Role-specific class authorization for PROFESSEUR
    let teacherId: string | null = null;
    if (req.user!.role === 'PROFESSEUR') {
      const isAssigned = await requireTeacherClassAccess(req.user!, classId);
      if (!isAssigned) {
        return res.status(403).json({ error: 'Accès refusé : vous n’êtes pas assigné à cette classe.' });
      }

      if (subjectId) {
        const isSubjectAssigned = await requireTeacherSubjectAccess(req.user!, classId, subjectId);
        if (!isSubjectAssigned) {
          return res.status(403).json({ error: 'Accès refusé : vous n’êtes pas assigné à cette matière pour cette classe.' });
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
      teacherId = selectedTeacher.id;
    }

    if (!teacherId) {
      return res.status(400).json({ error: 'Un enseignant enregistré est requis pour valider une séance d’appel.' });
    }

    // Point 6: Verify student integrity in ONE single batch query
    const sentStudentIds = records.map((r) => r.studentId);
    const verifiedStudents = await db
      .select({ id: students.id, organizationId: students.organizationId, classId: students.classId })
      .from(students)
      .where(and(
        inArray(students.id, sentStudentIds),
        eq(students.organizationId, orgId),
        eq(students.classId, classId)
      ));

    if (verifiedStudents.length !== sentStudentIds.length) {
      return res.status(400).json({
        error: 'Un ou plusieurs élèves sont invalides, n’appartiennent pas à votre établissement ou ne sont pas inscrits dans cette classe.',
      });
    }

    const sessionId = 'att_' + crypto.randomUUID();

    // Point 7: Single atomic transaction for session + records
    await db.transaction(async (tx: any) => {
      await tx.insert(attendanceSessions).values({
        id: sessionId,
        organizationId: orgId,
        classId,
        subjectId: subjectId || null,
        teacherId,
        date,
        status: 'COMPLETED',
      });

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

    res.status(201).json({ success: true, sessionId, count: records.length });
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
      if (assignedClassIds.length === 0 && !teacher) {
        return res.json([]);
      }
      if (requestedClassId) {
        if (!assignedClassIds.includes(requestedClassId)) {
          return res.status(403).json({ error: 'Accès non autorisé à l’emploi du temps de cette classe.' });
        }
        timetableConditions.push(eq(timetables.classId, requestedClassId));
      } else {
        timetableConditions.push(
          teacher
            ? sql`(${inArray(timetables.classId, assignedClassIds)} OR ${timetables.teacherId} = ${teacher.id})`
            : inArray(timetables.classId, assignedClassIds)
        );
      }
    } else if (userRole === 'ELEVE') {
      const student = await getStudentForUser(req.user!.id, orgId);
      if (!student || !student.classId) {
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
        .where(and(inArray(students.id, childrenIds), eq(students.organizationId, orgId)));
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

// Create Timetable Slot (Direction or Assigned Professor)
apiRouter.post('/timetable', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), async (req: AuthenticatedRequest, res: Response) => {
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

    // If teacher provided, verify teacher belongs to tenant and is assigned
    let targetTeacherId = teacherId || null;
    if (req.user!.role === 'PROFESSEUR') {
      const t = await getTeacherForUser(req.user!.id, orgId);
      if (!t) return res.status(403).json({ error: 'Profil enseignant introuvable.' });
      targetTeacherId = t.id;

      const assigned = await requireTeacherSubjectAccess(req.user!, classId, subjectId);
      if (!assigned) {
        return res.status(403).json({ error: 'Vous n’êtes pas assigné à cette matière pour cette classe.' });
      }
    } else if (targetTeacherId) {
      const tCheck = await db.select().from(teachers).where(and(eq(teachers.id, targetTeacherId), eq(teachers.organizationId, orgId))).limit(1);
      if (tCheck.length === 0) {
        return res.status(400).json({ error: 'Enseignant introuvable dans cet établissement.' });
      }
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
      })
      .from(terms)
      .innerJoin(academicYears, eq(academicYears.id, terms.academicYearId))
      .where(eq(academicYears.organizationId, req.user!.organizationId))
      .orderBy(terms.termNumber);

    res.json(termList);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_TERMS');
  }
});

// Get Assessments (Role-scoped access control)
apiRouter.get('/assessments', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userRole = req.user!.role;
    const orgId = req.user!.organizationId;

    let assessmentConditions = [eq(assessments.organizationId, orgId)];

    if (userRole === 'DIRECTION') {
      // Direction sees all in tenant
    } else if (userRole === 'PROFESSEUR') {
      const assignedClassIds = await getTeacherAssignedClassIds(req.user!.id, orgId);
      const teacher = await getTeacherForUser(req.user!.id, orgId);
      if (assignedClassIds.length === 0 && !teacher) {
        return res.json([]);
      }
      assessmentConditions.push(
        teacher
          ? sql`(${inArray(assessments.classId, assignedClassIds)} OR ${assessments.teacherId} = ${teacher.id})`
          : inArray(assessments.classId, assignedClassIds)
      );
    } else if (userRole === 'ELEVE') {
      const student = await getStudentForUser(req.user!.id, orgId);
      if (!student || !student.classId) {
        return res.json([]);
      }
      assessmentConditions.push(eq(assessments.classId, student.classId));
    } else if (userRole === 'PARENT') {
      const childrenIds = await getGuardianChildrenIds(req.user!.id, orgId);
      if (childrenIds.length === 0) {
        return res.json([]);
      }
      const childrenClasses = await db
        .select({ classId: students.classId })
        .from(students)
        .where(and(inArray(students.id, childrenIds), eq(students.organizationId, orgId)));
      const classIds = childrenClasses.map((c: any) => c.classId).filter(Boolean);
      if (classIds.length === 0) {
        return res.json([]);
      }
      assessmentConditions.push(inArray(assessments.classId, classIds));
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
apiRouter.post('/assessments', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { classId, subjectId, title, maxScore, weight, date, termId } =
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
      const t = await db.select().from(teachers).where(eq(teachers.organizationId, orgId)).limit(1);
      if (t[0]) teacherId = t[0].id;
    }

    if (!teacherId) {
      return res.status(400).json({ error: 'Un enseignant enregistré est requis pour créer une évaluation.' });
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
      maxScore,
      weight,
      date,
      status: 'DRAFT',
    });

    res.status(201).json({ id, title, classId, subjectId, maxScore, weight, date });
  } catch (err: any) {
    return sendError(res, err, req, 'CREATE_ASSESSMENT');
  }
});

// Update Assessment Status (Strict State Machine: DRAFT -> SUBMITTED -> APPROVED -> PUBLISHED -> LOCKED)
apiRouter.patch('/assessments/:id/status', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), async (req: AuthenticatedRequest, res: Response) => {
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
      if (!teacher || currentAsm.teacherId !== teacher.id) {
        return res.status(403).json({ error: 'Seul l’enseignant responsable peut soumettre cette évaluation.' });
      }

      if (currentStatus !== 'DRAFT' || targetStatus !== 'SUBMITTED') {
        return res.status(403).json({
          error: `Droits insuffisants : un enseignant peut uniquement soumettre une évaluation (DRAFT → SUBMITTED). Transition demandée : ${currentStatus} → ${targetStatus}.`,
        });
      }
    } else if (req.user!.role === 'DIRECTION') {
      const validDirectionTransitions: Record<string, string[]> = {
        DRAFT: ['SUBMITTED', 'APPROVED'],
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

    await db.update(assessments).set({ status: targetStatus }).where(and(eq(assessments.id, assessmentId), eq(assessments.organizationId, orgId)));
    res.json({ success: true, status: targetStatus });
  } catch (err: any) {
    return sendError(res, err, req, 'UPDATE_ASSESSMENT_STATUS');
  }
});

// Get Grades for an Assessment (Strict role & object access)
apiRouter.get('/assessments/:id/grades', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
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

    let gradeConditions = [eq(grades.assessmentId, assessmentId)];

    if (req.user!.role === 'ELEVE') {
      const student = await getStudentForUser(req.user!.id, orgId);
      if (!student) return res.json([]);
      gradeConditions.push(eq(grades.studentId, student.id));
    } else if (req.user!.role === 'PARENT') {
      const childrenIds = await getGuardianChildrenIds(req.user!.id, orgId);
      if (childrenIds.length === 0) return res.json([]);
      gradeConditions.push(inArray(grades.studentId, childrenIds));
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
apiRouter.post('/assessments/:id/grades', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), async (req: AuthenticatedRequest, res: Response) => {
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
    }

    // 4. Refuse submissions on LOCKED assessments
    if (assessment.status === 'LOCKED') {
      return res.status(403).json({ error: 'Cette évaluation est verrouillée. Modification des notes interdite.' });
    }

    // 5. Atomic transaction for grade validation, updates, and audit history
    await db.transaction(async (tx: any) => {
      for (const g of gradesList) {
        // Verify student belongs to this organization
        const stdList = await tx
          .select()
          .from(students)
          .where(and(eq(students.id, g.studentId), eq(students.organizationId, orgId)))
          .limit(1);

        if (stdList.length === 0) {
          throw { status: 400, message: `Élève ID ${g.studentId} introuvable dans cet établissement.` };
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
          if (oldScore !== g.score) {
            await tx
              .update(grades)
              .set({ score: g.score, comment: g.comment || '', updatedAt: new Date() })
              .where(eq(grades.id, existing[0].id));

            await tx.insert(gradeHistory).values({
              id: 'gh_' + crypto.randomUUID(),
              gradeId: existing[0].id,
              previousScore: oldScore,
              newScore: g.score,
              reason: g.reason || 'Mise à jour autorisée de la note',
              changedByUserId: req.user!.id,
            });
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
      .select({ id: terms.id })
      .from(terms)
      .innerJoin(academicYears, eq(academicYears.id, terms.academicYearId))
      .where(and(eq(terms.id, termId), eq(academicYears.organizationId, orgId)))
      .limit(1);

    if (termCheck.length === 0) {
      return res.status(403).json({ error: 'Trimestre académique introuvable ou non autorisé.' });
    }

    let generatedCount = 0;

    await db.transaction(async (tx: any) => {
      // 1. Batch fetch all students in class
      const enrolledStudents = await tx
        .select()
        .from(students)
        .where(and(eq(students.organizationId, orgId), eq(students.classId, classId)));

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
          eq(attendanceRecords.status, 'ABSENT')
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
        let totalWeightedScore = 0;
        let totalWeight = 0;
        const studentGrades = gradesByStudent.get(std.id);

        for (const asm of termAssessments) {
          const score = studentGrades?.get(asm.id);
          if (score !== undefined) {
            const scorePercent = (score / asm.maxScore) * 100;
            totalWeightedScore += scorePercent * asm.weight;
            totalWeight += asm.weight;
          }
        }

        const avg = totalWeight > 0 ? totalWeightedScore / totalWeight : 0;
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

apiRouter.post('/report-cards/generate', requireAuth, requireRole(['DIRECTION']), handleReportCardsGeneration);
apiRouter.post('/bulletins/generate', requireAuth, requireRole(['DIRECTION']), handleReportCardsGeneration);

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
      if (!student) return res.json([]);
      rpcConditions.push(eq(reportCards.studentId, student.id));
      paymentGateStudentIds = [student.id];
    } else if (userRole === 'PARENT') {
      const childrenIds = await getGuardianChildrenIds(req.user!.id, orgId);
      if (childrenIds.length === 0) return res.json([]);
      paymentGateStudentIds = childrenIds;
      rpcConditions.push(inArray(reportCards.studentId, childrenIds));
    } else {
      return res.status(403).json({ error: 'Accès non autorisé.' });
    }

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
      .innerJoin(students, eq(students.id, reportCards.studentId))
      .innerJoin(classes, eq(classes.id, reportCards.classId))
      .innerJoin(terms, eq(terms.id, reportCards.termId))
      .where(and(...rpcConditions))
      .orderBy(desc(reportCards.generatedAt));

    res.json(list);
  } catch (err: any) {
    return sendError(res, err, req, 'GET_REPORT_CARDS');
  }
};

apiRouter.get('/report-cards', requireAuth, handleGetReportCards);
apiRouter.get('/bulletins', requireAuth, handleGetReportCards);


apiRouter.get('/finance/installment-context', requireAuth, requireRole(['DIRECTION']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rows = await db.select({ id: academicYears.id, name: academicYears.name, isCurrent: academicYears.isCurrent })
      .from(academicYears).where(eq(academicYears.organizationId, req.user!.organizationId));
    return res.json(rows);
  } catch (err: any) { return sendError(res, err, req, 'GET_INSTALLMENT_CONTEXT'); }
});

 // Configure an installment and create one invoice for every enrolled student.
apiRouter.get('/finance/installments', requireAuth, requireRole(['DIRECTION', 'COMPTABILITE']), requireFinanceStaffPermission('finance.invoices.read'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    const result: any = await db.execute(sql`
      SELECT fi.id, fi.academic_year_id AS "academicYearId", fi.name,
        fi.installment_number AS "installmentNumber", fi.amount, fi.currency,
        fi.due_date AS "dueDate", fi.is_required_for_report_card AS "requiredForReportCard",
        fi.is_active AS "isActive", COUNT(sfi.id)::int AS "assignedStudents"
      FROM fee_installments fi
      LEFT JOIN student_fee_installments sfi ON sfi.fee_installment_id = fi.id
      WHERE fi.organization_id = ${orgId}
      GROUP BY fi.id
      ORDER BY fi.academic_year_id DESC, fi.installment_number ASC
    `);
    return res.json(result.rows || result);
  } catch (err: any) { return sendError(res, err, req, 'GET_FEE_INSTALLMENTS'); }
});

apiRouter.post('/finance/installments', requireAuth, requireRole(['DIRECTION']), requireFinanceStaffPermission('finance.invoices.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const input = z.object({
      academicYearId: z.string().min(1),
      name: z.string().trim().min(1).max(120),
      installmentNumber: z.number().int().positive().max(30),
      amount: z.coerce.number().finite().positive().max(100000000),
      currency: z.enum(['USD', 'HTG']).default('USD'),
      dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      requiredForReportCard: z.boolean().default(true),
    }).parse(req.body);
    const orgId = req.user!.organizationId;
    if (!orgId) return res.status(403).json({ error: 'Établissement requis.' });
    const [year] = await db.select({ id: academicYears.id }).from(academicYears)
      .where(and(eq(academicYears.id, input.academicYearId), eq(academicYears.organizationId, orgId))).limit(1);
    if (!year) return res.status(400).json({ error: 'Année scolaire invalide pour cet établissement.' });
    const amount = input.amount.toFixed(2);
    const installmentId = 'fee_' + crypto.randomUUID();
    const enrolled = await db.select({ id: students.id }).from(students)
      .where(and(eq(students.organizationId, orgId), eq(students.status, 'ENROLLED')));
    let assigned = 0;
    await db.transaction(async (tx: any) => {
      await tx.execute(sql`
        INSERT INTO fee_installments
          (id, organization_id, academic_year_id, name, installment_number, amount, currency, due_date, is_required_for_report_card, is_active, created_by)
        VALUES
          (${installmentId}, ${orgId}, ${input.academicYearId}, ${input.name}, ${input.installmentNumber}, ${amount}, ${input.currency}, ${input.dueDate}, ${input.requiredForReportCard}, TRUE, ${req.user!.id})
      `);
      for (const student of enrolled) {
        const invoiceId = 'inv_' + crypto.randomUUID();
        await tx.execute(sql`
          INSERT INTO invoices (id, organization_id, student_id, title, amount, balance, due_date, status, currency)
          VALUES (${invoiceId}, ${orgId}, ${student.id}, ${input.name}, ${amount}, ${amount}, ${input.dueDate}, 'PENDING', ${input.currency})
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
      details: 'Versement ' + input.installmentNumber + ' configuré (' + amount + ' ' + input.currency + '), factures créées pour ' + assigned + ' élèves.',
    });
    return res.status(201).json({ success: true, installmentId, assignedStudents: assigned, amount, currency: input.currency });
  } catch (err: any) { return sendError(res, err, req, 'CREATE_FEE_INSTALLMENT'); }
});

// ============================================================
// 4. CASH FINANCE: CASH REGISTERS, INVOICES, PAYMENTS & DOUBLE-ENTRY
// ============================================================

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

// Open Cash Register Session (Direction only)
apiRouter.post('/finance/registers/open', requireAuth, requireRole(['DIRECTION', 'COMPTABILITE']), requireFinanceStaffPermission('finance.cash.manage'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { cashRegisterId, openingBalance } = req.body;
    if (!cashRegisterId) return res.status(400).json({ error: 'Caisse requise.' });

    const orgId = req.user!.organizationId;

    // Verify cash register belongs to current organization
    const regCheck = await db
      .select()
      .from(cashRegisters)
      .where(and(eq(cashRegisters.id, cashRegisterId), eq(cashRegisters.organizationId, orgId)))
      .limit(1);

    if (regCheck.length === 0) {
      return res.status(404).json({ error: 'Caisse introuvable ou non autorisée dans cet établissement.' });
    }

    const openAmt = parseFloat(openingBalance || '0');
    if (isNaN(openAmt) || openAmt < 0) {
      return res.status(400).json({ error: 'Montant d’ouverture invalide.' });
    }

    const sessionId = 'cs_' + crypto.randomUUID();

    await db.transaction(async (tx: any) => {
      await tx.insert(cashSessions).values({
        id: sessionId,
        cashRegisterId,
        cashierId: req.user!.id,
        openingBalance: openAmt.toFixed(2),
        theoreticalBalance: openAmt.toFixed(2),
        status: 'OPEN',
      });

      await tx
        .update(cashRegisters)
        .set({ isOpen: true, currentBalance: openAmt.toFixed(2) })
        .where(and(eq(cashRegisters.id, cashRegisterId), eq(cashRegisters.organizationId, orgId)));
    });

    await logAudit({
      organizationId: orgId,
      userId: req.user!.id,
      action: 'OPEN_CASH_SESSION',
      entity: 'CASH_SESSION',
      entityId: sessionId,
      details: `Ouverture de caisse avec solde initial de ${openAmt.toFixed(2)} HTG`,
    });

    res.status(201).json({ sessionId, openingBalance: openAmt.toFixed(2) });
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
        .innerJoin(students, eq(students.id, invoices.studentId))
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
        .innerJoin(students, eq(students.id, invoices.studentId))
        .leftJoin(classes, eq(classes.id, students.classId))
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
    const { invoiceId, amountReceived, cashSessionId } = paymentCreateSchema.parse(req.body);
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
          sql`SELECT s.id, s.cash_register_id, s.status, s.theoretical_balance, r.organization_id FROM cash_sessions s INNER JOIN cash_registers r ON r.id = s.cash_register_id WHERE s.id = ${cashSessionId} AND r.organization_id = ${orgId} LIMIT 1`
        );
        const sessionsFound = sessRows.rows || sessRows;
        if (!sessionsFound || sessionsFound.length === 0) {
          throw { status: 400, message: 'Session de caisse introuvable ou d’un autre établissement.' };
        }
        if (sessionsFound[0].status !== 'OPEN') {
          throw { status: 400, message: 'La session de caisse spécifiée est clôturée.' };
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
        .innerJoin(students, eq(students.id, payments.studentId))
        .where(and(...paymentConditions)),
      db
        .select({
          id: payments.id,
          organizationId: payments.organizationId,
          invoiceId: payments.invoiceId,
          studentId: payments.studentId,
          cashierId: payments.cashierId,
          amountReceived: payments.amountReceived,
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
        .innerJoin(students, eq(students.id, payments.studentId))
        .leftJoin(classes, eq(classes.id, students.classId))
        .innerJoin(invoices, eq(invoices.id, payments.invoiceId))
        .leftJoin(users, eq(users.id, payments.cashierId))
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

    const list = await db
      .select({
        id: receipts.id,
        receiptNumber: receipts.receiptNumber,
        studentName: receipts.studentName,
        studentMatricule: receipts.studentMatricule,
        className: receipts.className,
        amount: receipts.amount,
        currency: receipts.currency,
        cashierName: receipts.cashierName,
        invoiceTitle: receipts.invoiceTitle,
        balanceRemaining: receipts.balanceRemaining,
        createdAt: receipts.createdAt,
      })
      .from(receipts)
      .innerJoin(payments, eq(payments.id, receipts.paymentId))
      .where(and(...receiptConditions))
      .orderBy(desc(receipts.createdAt));

    res.json(list);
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
        invoiceTitle: receipts.invoiceTitle,
        balanceRemaining: receipts.balanceRemaining,
        createdAt: receipts.createdAt,
      })
      .from(receipts)
      .innerJoin(payments, eq(payments.id, receipts.paymentId))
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

// ============================================================
// 5. SOCIAL NETWORK & E2EE MESSAGING
// ============================================================

// Get the chronological CampusLink feed with cursor pagination and real poll/reaction metadata.
apiRouter.get('/social/posts', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.user!.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(req.user!.id)) {
      return res.status(403).json({ error: 'Le réseau social est réservé aux membres actifs des établissements.' });
    }
    const blockedRows = await db.select({ blockerId: socialBlocks.blockerId, blockedId: socialBlocks.blockedId })
      .from(socialBlocks).where(or(eq(socialBlocks.blockerId, req.user!.id), eq(socialBlocks.blockedId, req.user!.id)));
    const blockedIds = new Set(blockedRows.map(row => row.blockerId === req.user!.id ? row.blockedId : row.blockerId));
    const feedMode = typeof req.query.feed === 'string' ? req.query.feed : 'recent';
    if (!['recent', 'following'].includes(feedMode)) return res.status(400).json({ error: 'Type de fil invalide.' });
    const mediaType = typeof req.query.mediaType === 'string' ? req.query.mediaType : '';
    if (mediaType && mediaType !== 'VIDEO') return res.status(400).json({ error: 'Type de média invalide.' });
    const cursorValue = typeof req.query.cursor === 'string' ? req.query.cursor : '';
    let cursorCondition: any = undefined;
    if (cursorValue) {
      const separator = cursorValue.indexOf('|');
      const cursorDate = separator > 0 ? new Date(cursorValue.slice(0, separator)) : new Date(NaN);
      const cursorId = separator > 0 ? cursorValue.slice(separator + 1) : '';
      if (!Number.isFinite(cursorDate.getTime()) || !cursorId || cursorId.length > 128) {
        return res.status(400).json({ error: 'Curseur de fil invalide.' });
      }
      cursorCondition = or(lt(posts.createdAt, cursorDate), and(eq(posts.createdAt, cursorDate), lt(posts.id, cursorId)));
    }
    const postConditions: any[] = [eq(posts.status, 'ACTIVE'), isNull(posts.groupId)];
    if (mediaType === 'VIDEO') postConditions.push(eq(posts.mediaType, 'VIDEO'));
    const profileAuthorId = typeof req.query.authorId === 'string' ? req.query.authorId : '';
    if (profileAuthorId) {
      if (profileAuthorId !== req.user!.id) return res.status(403).json({ error: 'Vous ne pouvez consulter ici que vos propres publications.' });
      postConditions.push(eq(posts.authorId, req.user!.id));
    }
    if (feedMode === 'following') {
      const followed = await db.select({ userId: follows.followingId }).from(follows).where(eq(follows.followerId, req.user!.id));
      const followedIds = followed.map(row => row.userId);
      if (!followedIds.length) return res.json({ items: [], nextCursor: null });
      postConditions.push(inArray(posts.authorId, followedIds));
    }
    if (cursorCondition) postConditions.push(cursorCondition);
    const postList = await db.select({
      id: posts.id, organizationId: posts.organizationId, institutionName: organizations.name,
      authorId: posts.authorId, authorName: users.fullName, authorRole: users.role,
      authorAvatar: users.avatarUrl, content: posts.content, mediaUrl: posts.mediaUrl,
      mediaType: posts.mediaType, createdAt: posts.createdAt,
    }).from(posts)
      .innerJoin(users, and(eq(users.id, posts.authorId), eq(users.organizationId, posts.organizationId), eq(users.isActive, true)))
      .innerJoin(organizations, and(eq(organizations.id, posts.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(and(...postConditions))
      .orderBy(desc(posts.createdAt), desc(posts.id))
      .limit(26);
    const hasMore = postList.length > 25;
    const pageRows = postList.slice(0, 25);
    const last = pageRows[pageRows.length - 1];
    const visiblePostList = pageRows.filter((post: any) => !blockedIds.has(post.authorId));
    const postIds = visiblePostList.map((post: any) => post.id);
    let reactionRows: any[] = [];
    let commentRows: any[] = [];
    let pollRows: any[] = [];
    if (postIds.length) {
      [reactionRows, commentRows, pollRows] = await Promise.all([
        db.select({ postId: reactions.postId, userId: reactions.userId, reactionType: reactions.reactionType })
          .from(reactions).where(inArray(reactions.postId, postIds)),
        db.select({ postId: comments.postId, total: count() }).from(comments)
          .where(inArray(comments.postId, postIds)).groupBy(comments.postId),
        db.select().from(socialPolls).where(inArray(socialPolls.postId, postIds)),
      ]);
    }
    const pollIds = pollRows.map((poll: any) => poll.id);
    let pollOptionRows: any[] = [];
    let pollVoteRows: any[] = [];
    if (pollIds.length) {
      [pollOptionRows, pollVoteRows] = await Promise.all([
        db.select({ id: socialPollOptions.id, pollId: socialPollOptions.pollId, label: socialPollOptions.label, position: socialPollOptions.position })
          .from(socialPollOptions).where(inArray(socialPollOptions.pollId, pollIds)).orderBy(asc(socialPollOptions.position)),
        db.select({ pollId: socialPollVotes.pollId, optionId: socialPollVotes.optionId, userId: socialPollVotes.userId })
          .from(socialPollVotes).where(inArray(socialPollVotes.pollId, pollIds)),
      ]);
    }
    const reactionsByPost = new Map<string, any[]>();
    for (const reaction of reactionRows as any[]) {
      const list = reactionsByPost.get(reaction.postId) || [];
      list.push(reaction); reactionsByPost.set(reaction.postId, list);
    }
    const commentsByPostCount = new Map<string, number>();
    for (const row of commentRows as any[]) commentsByPostCount.set(row.postId, Number(row.total));
    const pollByPost = new Map<string, any>((pollRows as any[]).map(poll => [poll.postId, poll]));
    const optionsByPoll = new Map<string, any[]>();
    for (const option of pollOptionRows as any[]) {
      const list = optionsByPoll.get(option.pollId) || [];
      list.push(option); optionsByPoll.set(option.pollId, list);
    }
    const votesByPoll = new Map<string, any[]>();
    for (const vote of pollVoteRows as any[]) {
      const list = votesByPoll.get(vote.pollId) || [];
      list.push(vote); votesByPoll.set(vote.pollId, list);
    }
    const enriched = visiblePostList.map((post: any) => {
      const postReactions = reactionsByPost.get(post.id) || [];
      const pollRecord = pollByPost.get(post.id);
      let poll: any = null;
      if (pollRecord) {
        const options = optionsByPoll.get(pollRecord.id) || [];
        const votes = votesByPoll.get(pollRecord.id) || [];
        const totals = new Map<string, number>();
        for (const vote of votes) totals.set(vote.optionId, (totals.get(vote.optionId) || 0) + 1);
        poll = {
          id: pollRecord.id, question: pollRecord.question, endsAt: pollRecord.endsAt,
          totalVotes: votes.length,
          myOptionId: votes.find((vote: any) => vote.userId === req.user!.id)?.optionId || null,
          options: options.map((option: any) => ({ id: option.id, label: option.label, position: option.position, votesCount: totals.get(option.id) || 0 })),
        };
      }
      return {
        ...post,
        likesCount: postReactions.length,
        hasLiked: postReactions.some((reaction: any) => reaction.userId === req.user!.id),
        myReaction: postReactions.find((reaction: any) => reaction.userId === req.user!.id)?.reactionType || null,
        reactionCounts: {
          LIKE: postReactions.filter((reaction: any) => reaction.reactionType === 'LIKE').length,
          LOVE: postReactions.filter((reaction: any) => reaction.reactionType === 'LOVE').length,
          APPLAUD: postReactions.filter((reaction: any) => reaction.reactionType === 'APPLAUD').length,
        },
        commentsCount: commentsByPostCount.get(post.id) || 0,
        poll,
      };
    });
    return res.json({ items: enriched, nextCursor: hasMore && last ? last.createdAt.toISOString() + '|' + last.id : null });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_FEED');
  }
});

// Issue a short-lived, size-bound S3 upload ticket. The post is still finalized only after HEAD + signature verification.
apiRouter.post('/social/videos/upload-ticket', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !actor.organizationId || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs des établissements.' });
    }
    const input = z.object({
      fileName: z.string().trim().min(1).max(180),
      contentType: z.enum(['video/mp4', 'video/webm']),
      contentLength: z.number().int().min(1).max(100 * 1024 * 1024),
    }).parse(req.body);
    const ticket = await createCampusLinkVideoUpload({ organizationId: actor.organizationId, ...input });
    return res.status(201).json(ticket);
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_VIDEO_UPLOAD_TICKET');
  }
});

// CampusLink video upload: authenticated backend proxy to private S3, so the browser never calls Filebase directly.
apiRouter.post('/social/videos/upload', requireAuth, express.raw({ type: ['video/mp4', 'video/webm'], limit: '100mb' }), async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.user!.scope !== 'SCHOOL' || !req.user!.organizationId || !await requireActiveCampusLinkMember(req.user!.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs des établissements.' });
    }
    if (!Buffer.isBuffer(req.body)) return res.status(400).json({ error: 'Fichier vidéo absent ou type de contenu invalide.' });
    const encodedFileName = String(req.headers['x-file-name'] || 'campus-video.mp4').slice(0, 540);
    let fileName = 'campus-video.mp4';
    try { fileName = decodeURIComponent(encodedFileName).slice(0, 180); } catch { return res.status(400).json({ error: 'Nom de fichier invalide.' }); }
    const contentType = req.headers['content-type'] || '';
    const uploaded = await uploadCampusLinkVideo({
      organizationId: req.user!.organizationId,
      fileName,
      contentType,
      buffer: req.body,
    });
    return res.status(201).json(uploaded);
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_VIDEO_UPLOAD');
  }
});

// Finalize a video post only after the server confirms the object exists and matches policy.
apiRouter.post('/social/posts/video', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.user!.scope !== 'SCHOOL' || !req.user!.organizationId || !await requireActiveCampusLinkMember(req.user!.id)) {
      return res.status(403).json({ error: 'Seuls les membres actifs d’un établissement peuvent publier.' });
    }
    const input = z.object({
      content: z.string().trim().max(5000).optional().default(''),
      storageKey: z.string().min(1).max(300),
    }).parse(req.body);
    await verifyCampusLinkVideo(input.storageKey, req.user!.organizationId);
    const id = 'pst_' + crypto.randomUUID();
    await db.insert(posts).values({
      id,
      organizationId: req.user!.organizationId,
      authorId: req.user!.id,
      content: input.content,
      mediaUrl: input.storageKey,
      mediaType: 'VIDEO',
      status: 'ACTIVE',
    });
    return res.status(201).json({
      id,
      organizationId: req.user!.organizationId,
      authorId: req.user!.id,
      authorName: req.user!.fullName,
      authorRole: req.user!.role,
      authorAvatar: req.user!.avatarUrl || '',
      content: input.content,
      mediaUrl: input.storageKey,
      mediaType: 'VIDEO',
      createdAt: new Date().toISOString(),
      likesCount: 0,
      hasLiked: false,
    });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_VIDEO_POST');
  }
});

// Private video delivery: the API checks membership and post visibility before issuing a short-lived URL.
apiRouter.get('/social/videos/:postId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs des établissements.' });
    }
    const [post] = await db.select({ id: posts.id, authorId: posts.authorId, organizationId: posts.organizationId, mediaUrl: posts.mediaUrl, mediaType: posts.mediaType })
      .from(posts)
      .innerJoin(organizations, and(eq(organizations.id, posts.organizationId), eq(organizations.status, 'ACTIVE')))
       .where(and(eq(posts.id, req.params.postId), eq(posts.status, 'ACTIVE'), eq(posts.mediaType, 'VIDEO')))
      .limit(1);
    if (!post || await isCampusLinkBlocked(actor.id, post.authorId)) {
      return res.status(404).json({ error: 'Vidéo introuvable.' });
    }
    const verified = await verifyCampusLinkVideo(post.mediaUrl || '', post.organizationId);
    if (!verified.contentLength) return res.status(404).json({ error: 'Vidéo introuvable.' });
    const wantsDownload = req.query.download === '1';
    const extension = verified.contentType === 'video/webm' ? 'webm' : 'mp4';
    const download = await getDocumentDownload(post.mediaUrl, wantsDownload ? `campuslink-${post.id}.${extension}` : undefined);
    if (download.type !== 'REDIRECT') return res.status(404).json({ error: 'Vidéo indisponible.' });
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.redirect(302, download.target);
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_VIDEO_DELIVERY');
  }
});

// Publish one validated photo as a private CampusLink media object.
apiRouter.post('/social/posts/photo', requireAuth, express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '10mb' }), async (req: AuthenticatedRequest, res: Response) => {
  let uploadedKey: string | null = null;
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !actor.organizationId || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Seuls les membres actifs d’un établissement peuvent publier.' });
    }
    if (!Buffer.isBuffer(req.body)) return res.status(400).json({ error: 'Image absente ou type de contenu invalide.' });
    const content = (() => { try { return decodeURIComponent(String(req.headers['x-post-content'] || '')); } catch { return ''; } })().trim();
    if (content.length > 1000) return res.status(400).json({ error: 'La légende d’une photo ne peut pas dépasser 1 000 caractères.' });
    const encodedName = String(req.headers['x-file-name'] || 'campus-photo.jpg').slice(0, 540);
    let fileName = 'campus-photo.jpg';
    try { fileName = decodeURIComponent(encodedName).slice(0, 180); } catch { return res.status(400).json({ error: 'Nom de fichier invalide.' }); }
    const contentType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (req.body.length > 10 * 1024 * 1024) return res.status(413).json({ error: 'La photo ne peut pas dépasser 10 Mo.' });
    const extension = fileName.toLowerCase().split('.').pop();
    const allowed = (extension === 'jpg' || extension === 'jpeg') && contentType === 'image/jpeg'
      || extension === 'png' && contentType === 'image/png'
      || extension === 'webp' && contentType === 'image/webp';
    if (!allowed) return res.status(400).json({ error: 'Formats acceptés : JPG, PNG ou WebP.' });
    const checked = validateSchoolDocumentFile(fileName, req.body, contentType);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(checked.verifiedMime)) {
      return res.status(400).json({ error: 'Le fichier ne contient pas une image autorisée.' });
    }
    const upload = await uploadFile({
      fileName: checked.safeFileName,
      buffer: req.body,
      contentType: checked.verifiedMime,
      organizationId: actor.organizationId,
      category: 'campuslink-post-photo',
    });
    uploadedKey = upload.storageKey;
    const id = 'pst_' + crypto.randomUUID();
    await db.insert(posts).values({
      id, organizationId: actor.organizationId, authorId: actor.id,
      content, mediaUrl: upload.storageKey, mediaType: 'PHOTO', status: 'ACTIVE',
    });
    return res.status(201).json({
      id, organizationId: actor.organizationId, authorId: actor.id,
      authorName: actor.fullName, authorRole: actor.role, authorAvatar: actor.avatarUrl || '',
      content, mediaUrl: upload.storageKey, mediaType: 'PHOTO',
      createdAt: new Date().toISOString(), likesCount: 0, hasLiked: false,
      reactionCounts: { LIKE: 0, LOVE: 0, APPLAUD: 0 }, commentsCount: 0, poll: null,
    });
  } catch (err: any) {
    if (uploadedKey) { try { await deleteFile(uploadedKey); } catch {} }
    return sendError(res, err, req, 'CAMPUSLINK_PHOTO_POST');
  }
});

// Private photo delivery rechecks membership, post state, institution and reciprocal blocks.
apiRouter.get('/social/photos/:postId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    }
    const [post] = await db.select({
      id: posts.id, authorId: posts.authorId, mediaUrl: posts.mediaUrl,
    }).from(posts)
      .innerJoin(users, and(eq(users.id, posts.authorId), eq(users.isActive, true)))
      .innerJoin(organizations, and(eq(organizations.id, posts.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(and(eq(posts.id, req.params.postId), eq(posts.status, 'ACTIVE'), eq(posts.mediaType, 'PHOTO'), isNull(posts.groupId)))
      .limit(1);
    if (!post || !post.mediaUrl || await isCampusLinkBlocked(actor.id, post.authorId)) {
      return res.status(404).json({ error: 'Photo introuvable.' });
    }
    const download = await getDocumentDownload(post.mediaUrl);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const extension = post.mediaUrl.toLowerCase().split('.').pop();
    res.setHeader('Content-Type', extension === 'png' ? 'image/png' : extension === 'webp' ? 'image/webp' : 'image/jpeg');
    if (download.type === 'REDIRECT') return res.redirect(302, download.target);
    return res.sendFile(download.target);
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_PHOTO_DELIVERY');
  }
});

// Create Social Post
apiRouter.post('/social/posts', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.user!.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(req.user!.id)) {
      return res.status(403).json({ error: 'Seuls les membres actifs d’un établissement peuvent publier.' });
    }
    const { content, mediaUrl, mediaType } = req.body;
    if (typeof content !== 'string' || !content.trim() || content.trim().length > 5000) {
      return res.status(400).json({ error: 'Le texte doit contenir entre 1 et 5 000 caractères.' });
    }
    if (mediaType !== undefined && !['TEXT', 'PHOTO', 'VIDEO'].includes(mediaType)) {
      return res.status(400).json({ error: 'Type de média non autorisé.' });
    }
    const id = 'pst_' + crypto.randomUUID();
    await db.insert(posts).values({
      id,
      organizationId: req.user!.organizationId,
      authorId: req.user!.id,
      content: content.trim(),
      mediaUrl: mediaUrl || '',
      mediaType: mediaType || 'TEXT',
      status: 'ACTIVE',
    });

    res.status(201).json({
      id,
      organizationId: req.user!.organizationId,
      authorId: req.user!.id,
      authorName: req.user!.fullName,
      authorRole: req.user!.role,
      authorAvatar: req.user!.avatarUrl || '',
      content: content.trim(),
      mediaUrl: mediaUrl || '',
      mediaType: mediaType || 'TEXT',
      createdAt: new Date().toISOString(),
      likesCount: 0,
      hasLiked: false,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// React to Post
apiRouter.post('/social/posts/:id/react', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const postId = req.params.id;
    const { reactionType } = req.body;
    if (reactionType !== undefined && !['LIKE', 'LOVE', 'APPLAUD'].includes(reactionType)) {
      return res.status(400).json({ error: 'Type de réaction invalide.' });
    }

    // Check post belongs to tenant
    if (req.user!.scope !== 'SCHOOL' || !req.user!.organizationId) return res.status(403).json({ error: 'Accès réservé aux membres des établissements.' });
    const activeMember = await db.select({ id: users.id }).from(users)
      .innerJoin(organizations, and(eq(organizations.id, users.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(and(eq(users.id, req.user!.id), eq(users.isActive, true), eq(users.organizationId, req.user!.organizationId)))
      .limit(1);
    if (!activeMember.length) return res.status(403).json({ error: 'Votre accès institutionnel n’est plus actif.' });
    const postCheck = await db.select({ id: posts.id, authorId: posts.authorId, groupId: posts.groupId }).from(posts).innerJoin(organizations, and(eq(organizations.id, posts.organizationId), eq(organizations.status, 'ACTIVE'))).where(and(eq(posts.id, postId), eq(posts.status, 'ACTIVE'))).limit(1);
    if (postCheck.length === 0 || await isCampusLinkBlocked(req.user!.id, postCheck[0].authorId)) {
      return res.status(404).json({ error: 'Publication introuvable.' });
    }

    if (postCheck[0].groupId) {
      const membership = await db.select({ id: groupMembers.id }).from(groupMembers)
        .where(and(eq(groupMembers.groupId, postCheck[0].groupId), eq(groupMembers.userId, req.user!.id))).limit(1);
      if (!membership.length) return res.status(403).json({ error: 'Vous devez être membre de cette communauté pour interagir.' });
    }

    const existing = await db
      .select()
      .from(reactions)
      .where(and(eq(reactions.postId, postId), eq(reactions.userId, req.user!.id)))
      .limit(1);

    const selectedType = reactionType || 'LIKE';
    if (existing.length > 0) {
      if (existing[0].reactionType === selectedType) {
        await db.delete(reactions).where(and(eq(reactions.id, existing[0].id), eq(reactions.postId, postId), eq(reactions.userId, req.user!.id)));
        return res.json({ liked: false, reactionType: null });
      }
      await db.update(reactions).set({ reactionType: selectedType })
        .where(and(eq(reactions.id, existing[0].id), eq(reactions.postId, postId), eq(reactions.userId, req.user!.id)));
      return res.json({ liked: true, reactionType: selectedType });
    }
    await db.insert(reactions).values({
      id: 'rct_' + crypto.randomUUID(), postId, userId: req.user!.id, reactionType: selectedType,
    }).onConflictDoNothing({ target: [reactions.postId, reactions.userId] });
    return res.json({ liked: true, reactionType: selectedType });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Get Comments for Post

// Authors can edit the text of their own active, non-community publication.
apiRouter.patch('/social/posts/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(actor.id)) return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    if (content.length > 5000) return res.status(400).json({ error: 'Le texte ne peut pas dépasser 5 000 caractères.' });
    const [post] = await db.select({ id: posts.id, mediaType: posts.mediaType })
      .from(posts).innerJoin(organizations, and(eq(organizations.id, posts.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(and(eq(posts.id, req.params.id), eq(posts.authorId, actor.id), eq(posts.status, 'ACTIVE'), isNull(posts.groupId))).limit(1);
    if (!post) return res.status(404).json({ error: 'Publication introuvable ou modification non autorisée.' });
    if (!content && post.mediaType === 'TEXT') return res.status(400).json({ error: 'Une publication textuelle ne peut pas être vide.' });
    await db.update(posts).set({ content }).where(and(eq(posts.id, post.id), eq(posts.authorId, actor.id), eq(posts.status, 'ACTIVE')));
    return res.json({ updated: true, content });
  } catch (err: any) { return sendError(res, err, req, 'CAMPUSLINK_POST_EDIT'); }
});

// Authors may remove their own publication; the post is soft-deleted and its private media is removed.
apiRouter.delete('/social/posts/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(actor.id)) return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    const [post] = await db.select({ id: posts.id, mediaUrl: posts.mediaUrl, mediaType: posts.mediaType })
      .from(posts).innerJoin(organizations, and(eq(organizations.id, posts.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(and(eq(posts.id, req.params.id), eq(posts.authorId, actor.id), eq(posts.status, 'ACTIVE'), isNull(posts.groupId))).limit(1);
    if (!post) return res.status(404).json({ error: 'Publication introuvable ou suppression non autorisée.' });
    if (post.mediaUrl && ['PHOTO', 'VIDEO'].includes(post.mediaType)) await deleteFile(post.mediaUrl);
    await db.update(posts).set({ status: 'REMOVED' }).where(and(eq(posts.id, post.id), eq(posts.authorId, actor.id), eq(posts.status, 'ACTIVE')));
    return res.json({ removed: true });
  } catch (err: any) { return sendError(res, err, req, 'CAMPUSLINK_POST_REMOVE'); }
});

// Create a poll post and all of its options atomically.
apiRouter.post('/social/posts/poll', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !actor.organizationId || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Seuls les membres actifs d’un établissement peuvent publier.' });
    }
    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const rawOptions = Array.isArray(req.body?.options) ? req.body.options : [];
    const options = rawOptions.map((value: unknown) => typeof value === 'string' ? value.trim() : '');
    const endsAt = req.body?.endsAt ? new Date(req.body.endsAt) : null;
    if (content.length > 5000 || question.length < 5 || question.length > 240 ||
        options.length < 2 || options.length > 6 ||
        options.some((option: string) => !option || option.length > 80) ||
        new Set(options.map((option: string) => option.toLocaleLowerCase('fr'))).size !== options.length ||
        (endsAt && (!Number.isFinite(endsAt.getTime()) || endsAt.getTime() <= Date.now()))) {
      return res.status(400).json({ error: 'Sondage invalide : question de 5 à 240 caractères, 2 à 6 choix distincts et date de clôture future.' });
    }
    const postId = 'pst_' + crypto.randomUUID();
    const pollId = 'spl_' + crypto.randomUUID();
    const optionRows = options.map((label: string, position: number) => ({
      id: 'spo_' + crypto.randomUUID(), pollId, label, position,
    }));
    await db.transaction(async tx => {
      await tx.insert(posts).values({
        id: postId, organizationId: actor.organizationId!, authorId: actor.id,
        content, mediaType: 'POLL', status: 'ACTIVE',
      });
      await tx.insert(socialPolls).values({ id: pollId, postId, question, endsAt });
      await tx.insert(socialPollOptions).values(optionRows);
    });
    return res.status(201).json({
      id: postId, organizationId: actor.organizationId, authorId: actor.id,
      authorName: actor.fullName, authorRole: actor.role, authorAvatar: actor.avatarUrl || '',
      content, mediaType: 'POLL', mediaUrl: '', createdAt: new Date().toISOString(),
      likesCount: 0, hasLiked: false, reactionCounts: { LIKE: 0, LOVE: 0, APPLAUD: 0 },
      commentsCount: 0,
      poll: { id: pollId, question, endsAt, totalVotes: 0, myOptionId: null, options: optionRows.map(option => ({ ...option, votesCount: 0 })) },
    });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_POLL_CREATE');
  }
});

// One vote per member; changing a choice replaces the previous vote atomically.
apiRouter.post('/social/posts/:id/poll/vote', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    }
    const [post] = await db.select({ id: posts.id, authorId: posts.authorId })
      .from(posts).innerJoin(organizations, and(eq(organizations.id, posts.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(and(eq(posts.id, req.params.id), eq(posts.status, 'ACTIVE'), eq(posts.mediaType, 'POLL'), isNull(posts.groupId))).limit(1);
    if (!post || await isCampusLinkBlocked(actor.id, post.authorId)) return res.status(404).json({ error: 'Sondage introuvable.' });
    const [poll] = await db.select().from(socialPolls).where(eq(socialPolls.postId, post.id)).limit(1);
    if (!poll) return res.status(404).json({ error: 'Sondage introuvable.' });
    if (poll.endsAt && poll.endsAt.getTime() <= Date.now()) return res.status(409).json({ error: 'Ce sondage est terminé.' });
    const optionId = typeof req.body?.optionId === 'string' ? req.body.optionId : '';
    const [option] = await db.select({ id: socialPollOptions.id }).from(socialPollOptions)
      .where(and(eq(socialPollOptions.id, optionId), eq(socialPollOptions.pollId, poll.id))).limit(1);
    if (!option) return res.status(400).json({ error: 'Choix de sondage invalide.' });
    await db.insert(socialPollVotes).values({
      id: 'spv_' + crypto.randomUUID(), pollId: poll.id, optionId: option.id, userId: actor.id,
    }).onConflictDoUpdate({
      target: [socialPollVotes.pollId, socialPollVotes.userId],
      set: { optionId: option.id, createdAt: new Date() },
    });
    const [options, votes] = await Promise.all([
      db.select({ id: socialPollOptions.id, label: socialPollOptions.label, position: socialPollOptions.position })
        .from(socialPollOptions).where(eq(socialPollOptions.pollId, poll.id)).orderBy(asc(socialPollOptions.position)),
      db.select({ optionId: socialPollVotes.optionId, userId: socialPollVotes.userId })
        .from(socialPollVotes).where(eq(socialPollVotes.pollId, poll.id)),
    ]);
    const totals = new Map<string, number>();
    for (const vote of votes) totals.set(vote.optionId, (totals.get(vote.optionId) || 0) + 1);
    return res.json({
      pollId: poll.id, totalVotes: votes.length, myOptionId: option.id,
      options: options.map(item => ({ ...item, votesCount: totals.get(item.id) || 0 })),
    });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_POLL_VOTE');
  }
});

apiRouter.post('/social/posts/:id/report', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs des établissements.' });
    }
    const postId = req.params.id;
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (reason.length < 5 || reason.length > 500) {
      return res.status(400).json({ error: 'Expliquez le signalement en 5 à 500 caractères.' });
    }
    const [post] = await db.select({ id: posts.id, authorId: posts.authorId })
      .from(posts).innerJoin(organizations, and(eq(organizations.id, posts.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(and(eq(posts.id, postId), eq(posts.status, 'ACTIVE'))).limit(1);
    if (!post || await isCampusLinkBlocked(actor.id, post.authorId)) return res.status(404).json({ error: 'Publication introuvable.' });
    if (post.authorId === actor.id) return res.status(400).json({ error: 'Vous ne pouvez pas signaler votre propre publication.' });
    const existing = await db.select({ id: socialReports.id }).from(socialReports)
      .where(and(eq(socialReports.reporterId, actor.id), eq(socialReports.postId, postId), eq(socialReports.status, 'PENDING'))).limit(1);
    if (existing.length) return res.status(409).json({ error: 'Vous avez déjà signalé cette publication.' });
    await db.insert(socialReports).values({
      id: 'srep_' + crypto.randomUUID(),
      organizationId: actor.organizationId!,
      reporterId: actor.id,
      postId,
      reason,
      status: 'PENDING',
    });
    return res.status(201).json({ submitted: true });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_POST_REPORT');
  }
});

apiRouter.get('/social/posts/:id/comments', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const postId = req.params.id;
    if (req.user!.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(req.user!.id)) return res.status(403).json({ error: 'Accès réservé aux membres des établissements.' });
    const [postCheck] = await db.select({ id: posts.id, groupId: posts.groupId, authorId: posts.authorId }).from(posts)
      .innerJoin(organizations, and(eq(organizations.id, posts.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(and(eq(posts.id, postId), eq(posts.status, 'ACTIVE'))).limit(1);
    if (!postCheck || await isCampusLinkBlocked(req.user!.id, postCheck.authorId)) return res.status(404).json({ error: 'Publication introuvable.' });
    if (postCheck.groupId) {
      const membership = await db.select({ id: groupMembers.id }).from(groupMembers)
        .where(and(eq(groupMembers.groupId, postCheck.groupId), eq(groupMembers.userId, req.user!.id))).limit(1);
      if (!membership.length) return res.status(403).json({ error: 'Vous devez être membre de cette communauté pour lire les commentaires.' });
    }
    const cursorValue = typeof req.query.cursor === 'string' ? req.query.cursor : '';
    let cursorCondition: any = undefined;
    if (cursorValue) {
      const separator = cursorValue.indexOf('|');
      const cursorDate = separator > 0 ? new Date(cursorValue.slice(0, separator)) : new Date(NaN);
      const cursorId = separator > 0 ? cursorValue.slice(separator + 1) : '';
      if (!Number.isFinite(cursorDate.getTime()) || !cursorId || cursorId.length > 128) return res.status(400).json({ error: 'Curseur de commentaires invalide.' });
      cursorCondition = or(lt(comments.createdAt, cursorDate), and(eq(comments.createdAt, cursorDate), lt(comments.id, cursorId)));
    }
    const blockedRows = await db.select({ blockerId: socialBlocks.blockerId, blockedId: socialBlocks.blockedId }).from(socialBlocks)
      .where(or(eq(socialBlocks.blockerId, req.user!.id), eq(socialBlocks.blockedId, req.user!.id)));
    const blockedIds = new Set(blockedRows.map(row => row.blockerId === req.user!.id ? row.blockedId : row.blockerId));
    const filters: any[] = [eq(comments.postId, postId)];
    if (cursorCondition) filters.push(cursorCondition);
    const rows = await db.select({
      id: comments.id, postId: comments.postId, authorId: comments.authorId,
      content: comments.content, createdAt: comments.createdAt,
      authorName: users.fullName, authorRole: users.role, authorAvatar: users.avatarUrl,
    }).from(comments)
      .innerJoin(users, and(eq(users.id, comments.authorId), eq(users.isActive, true)))
      .innerJoin(organizations, and(eq(organizations.id, users.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(and(...filters))
      .orderBy(desc(comments.createdAt), desc(comments.id))
      .limit(51);
    const hasMore = rows.length > 50;
    const pageRows = rows.slice(0, 50);
    const last = pageRows[pageRows.length - 1];
    const visible = pageRows.filter(comment => !blockedIds.has(comment.authorId)).reverse();
    return res.json({
      items: visible,
      nextCursor: hasMore && last ? last.createdAt.toISOString() + '|' + last.id : null,
    });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_COMMENTS_LIST');
  }
});

// Add Comment to Post
apiRouter.post('/social/posts/:id/comments', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const postId = req.params.id;
    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    if (!content || content.length > 2000) {
      return res.status(400).json({ error: 'Le commentaire doit contenir entre 1 et 2 000 caractères.' });
    }

    if (req.user!.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(req.user!.id)) return res.status(403).json({ error: 'Accès réservé aux membres des établissements.' });
    const postCheck = await db.select({ id: posts.id, authorId: posts.authorId, groupId: posts.groupId }).from(posts).innerJoin(organizations, and(eq(organizations.id, posts.organizationId), eq(organizations.status, 'ACTIVE'))).where(and(eq(posts.id, postId), eq(posts.status, 'ACTIVE'))).limit(1);
    if (!postCheck.length) return res.status(404).json({ error: 'Publication introuvable.' });
    if (postCheck[0].groupId) {
      const membership = await db.select({ id: groupMembers.id }).from(groupMembers)
        .where(and(eq(groupMembers.groupId, postCheck[0].groupId), eq(groupMembers.userId, req.user!.id))).limit(1);
      if (!membership.length) return res.status(403).json({ error: 'Vous devez être membre de cette communauté pour commenter.' });
    }
    if (await isCampusLinkBlocked(req.user!.id, postCheck[0].authorId)) return res.status(404).json({ error: 'Publication introuvable.' });

    const commentId = 'cmt_' + crypto.randomUUID();
    await db.insert(comments).values({
      id: commentId,
      postId,
      authorId: req.user!.id,
      content: content.trim(),
    });

    res.status(201).json({
      id: commentId,
      postId,
      authorId: req.user!.id,
      authorName: req.user!.fullName,
      authorRole: req.user!.role,
      authorAvatar: req.user!.avatarUrl || '',
      content: content.trim(),
      createdAt: new Date().toISOString(),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});


/* CampusLink community collaboration endpoints. Every resource is scoped to an
   active CampusLink member and the target community's active institution. */
async function getCampusLinkGroupAccess(groupId: string, userId: string) {
  const [group] = await db.select({
    id: groups.id, organizationId: groups.organizationId, visibility: groups.visibility,
    creatorId: groups.creatorId, name: groups.name,
  }).from(groups)
    .innerJoin(organizations, and(eq(organizations.id, groups.organizationId), eq(organizations.status, 'ACTIVE')))
    .where(eq(groups.id, groupId)).limit(1);
  if (!group) return null;
  const [membership] = await db.select({ role: groupMembers.role }).from(groupMembers)
    .innerJoin(users, and(eq(users.id, groupMembers.userId), eq(users.isActive, true)))
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId))).limit(1);
  return { ...group, membership };
}
apiRouter.get('/social/groups/:id/invite-candidates', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const member = actor.scope === 'SCHOOL' ? await requireActiveCampusLinkMember(actor.id) : null;
    if (!member) return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    const access = await getCampusLinkGroupAccess(req.params.id, actor.id);
    if (!access || !access.membership) return res.status(403).json({ error: 'Rejoignez la communauté avant d’inviter un membre.' });
    if (access.visibility === 'PRIVATE' && !['ADMIN', 'MODERATOR'].includes(access.membership.role) && access.creatorId !== actor.id) {
      return res.status(403).json({ error: 'Seuls les responsables peuvent inviter dans une communauté privée.' });
    }
    const query = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (query.length < 2 || query.length > 80) return res.status(400).json({ error: 'Saisissez au moins deux caractères pour rechercher un membre.' });
    const existing = await db.select({ userId: groupMembers.userId }).from(groupMembers).where(eq(groupMembers.groupId, req.params.id));
    const invited = await db.select({ inviteeId: groupInvitations.inviteeId }).from(groupInvitations)
      .where(and(eq(groupInvitations.groupId, req.params.id), eq(groupInvitations.status, 'PENDING')));
    const blockedRows = await db.select({ blockerId: socialBlocks.blockerId, blockedId: socialBlocks.blockedId })
      .from(socialBlocks).where(or(eq(socialBlocks.blockerId, actor.id), eq(socialBlocks.blockedId, actor.id)));
    const blockedIds = blockedRows.map(row => row.blockerId === actor.id ? row.blockedId : row.blockerId);
    const excluded = [...new Set([actor.id, ...blockedIds, ...existing.map(row => row.userId), ...invited.map(row => row.inviteeId)])];
    const candidates = await db.select({
      id: users.id, name: users.fullName, role: users.role, avatarUrl: users.avatarUrl,
      institution: organizations.name,
    }).from(users)
      .innerJoin(organizations, and(eq(organizations.id, users.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(and(
        eq(users.isActive, true),
        or(ilike(users.fullName, '%' + query + '%'), ilike(organizations.name, '%' + query + '%')),
        excluded.length ? notInArray(users.id, excluded) : undefined,
      )).orderBy(asc(users.fullName)).limit(20);
    return res.json({ items: candidates });
  } catch (err: any) { return sendError(res, err, req, 'CAMPUSLINK_GROUP_INVITE_CANDIDATES'); }
});

apiRouter.post('/social/groups/:id/invitations', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const member = actor.scope === 'SCHOOL' ? await requireActiveCampusLinkMember(actor.id) : null;
    if (!member) return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    const input = z.object({ inviteeId: z.string().min(1).max(128) }).parse(req.body || {});
    if (input.inviteeId === actor.id) return res.status(400).json({ error: 'Vous ne pouvez pas vous inviter vous-même.' });
    const access = await getCampusLinkGroupAccess(req.params.id, actor.id);
    if (!access || !access.membership) return res.status(403).json({ error: 'Rejoignez la communauté avant d’inviter un membre.' });
    if (access.visibility === 'PRIVATE' && !['ADMIN', 'MODERATOR'].includes(access.membership.role) && access.creatorId !== actor.id) {
      return res.status(403).json({ error: 'Seuls les responsables peuvent inviter dans une communauté privée.' });
    }
    const [invitee] = await db.select({ id: users.id, organizationId: users.organizationId }).from(users)
      .innerJoin(organizations, and(eq(organizations.id, users.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(and(eq(users.id, input.inviteeId), eq(users.isActive, true))).limit(1);
    if (!invitee || await isCampusLinkBlocked(actor.id, input.inviteeId)) return res.status(404).json({ error: 'Membre introuvable ou indisponible.' });
    const [groupInfo] = await db.select({ name: groups.name }).from(groups).where(eq(groups.id, req.params.id)).limit(1);
    const [existingMember] = await db.select({ id: groupMembers.id }).from(groupMembers)
      .where(and(eq(groupMembers.groupId, req.params.id), eq(groupMembers.userId, input.inviteeId))).limit(1);
    if (existingMember) return res.status(409).json({ error: 'Ce membre fait déjà partie de la communauté.' });
    const [existingInvite] = await db.select({ id: groupInvitations.id, status: groupInvitations.status }).from(groupInvitations)
      .where(and(eq(groupInvitations.groupId, req.params.id), eq(groupInvitations.inviteeId, input.inviteeId))).limit(1);
    if (existingInvite?.status === 'PENDING') return res.status(409).json({ error: 'Une invitation est déjà en attente.' });
    if (existingInvite) {
      await db.update(groupInvitations).set({ status: 'PENDING', invitedByUserId: actor.id, createdAt: new Date(), respondedAt: null })
        .where(eq(groupInvitations.id, existingInvite.id));
      await db.insert(notifications).values({
        id: 'notif_' + crypto.randomUUID(), organizationId: invitee.organizationId!, userId: invitee.id,
        type: 'CAMPUSLINK_GROUP_INVITATION', title: 'Invitation à rejoindre une communauté',
        body: `${actor.fullName} vous invite à rejoindre ${groupInfo?.name || 'une communauté CampusLink'}.`,
        link: `/campuslink?section=GROUPS&invitation=${existingInvite.id}`, isRead: false,
      });
      return res.status(200).json({ id: existingInvite.id, invited: true, status: 'PENDING' });
    }
    const id = 'ginv_' + crypto.randomUUID();
    await db.insert(groupInvitations).values({ id, groupId: req.params.id, inviteeId: input.inviteeId, invitedByUserId: actor.id, status: 'PENDING' });
    await db.insert(notifications).values({
      id: 'notif_' + crypto.randomUUID(), organizationId: invitee.organizationId!, userId: invitee.id,
      type: 'CAMPUSLINK_GROUP_INVITATION', title: 'Invitation à rejoindre une communauté',
      body: `${actor.fullName} vous invite à rejoindre ${groupInfo?.name || 'une communauté CampusLink'}.`,
      link: `/campuslink?section=GROUPS&invitation=${id}`, isRead: false,
    });
    return res.status(201).json({ id, invited: true, status: 'PENDING' });
  } catch (err: any) { return sendError(res, err, req, 'CAMPUSLINK_GROUP_INVITE'); }
});

apiRouter.get('/social/groups/invitations/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const member = actor.scope === 'SCHOOL' ? await requireActiveCampusLinkMember(actor.id) : null;
    if (!member) return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    const items = await db.select({
      id: groupInvitations.id, groupId: groupInvitations.groupId, status: groupInvitations.status,
      createdAt: groupInvitations.createdAt, groupName: groups.name, groupVisibility: groups.visibility,
      inviterName: users.fullName, organizationName: organizations.name,
    }).from(groupInvitations)
      .innerJoin(groups, eq(groups.id, groupInvitations.groupId))
      .innerJoin(organizations, and(eq(organizations.id, groups.organizationId), eq(organizations.status, 'ACTIVE')))
      .innerJoin(users, and(eq(users.id, groupInvitations.invitedByUserId), eq(users.isActive, true)))
      .where(and(eq(groupInvitations.inviteeId, actor.id), eq(groupInvitations.status, 'PENDING')))
      .orderBy(desc(groupInvitations.createdAt)).limit(50);
    return res.json({ items });
  } catch (err: any) { return sendError(res, err, req, 'CAMPUSLINK_GROUP_MY_INVITATIONS'); }
});

apiRouter.post('/social/groups/invitations/:invitationId/respond', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const member = actor.scope === 'SCHOOL' ? await requireActiveCampusLinkMember(actor.id) : null;
    if (!member) return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    const input = z.object({ decision: z.enum(['ACCEPT', 'DECLINE']) }).parse(req.body || {});
    const result = await db.transaction(async tx => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${req.params.invitationId}))`);
      const [invitation] = await tx.select({
        id: groupInvitations.id, groupId: groupInvitations.groupId, status: groupInvitations.status,
        inviteeId: groupInvitations.inviteeId, invitedByUserId: groupInvitations.invitedByUserId,
      }).from(groupInvitations)
        .innerJoin(groups, eq(groups.id, groupInvitations.groupId))
        .innerJoin(organizations, and(eq(organizations.id, groups.organizationId), eq(organizations.status, 'ACTIVE')))
        .where(and(eq(groupInvitations.id, req.params.invitationId), eq(groupInvitations.inviteeId, actor.id))).limit(1);
      if (!invitation || invitation.status !== 'PENDING') return null;
      if (await isCampusLinkBlocked(actor.id, invitation.invitedByUserId)) return null;
      if (input.decision === 'ACCEPT') {
        const [existing] = await tx.select({ id: groupMembers.id }).from(groupMembers)
          .where(and(eq(groupMembers.groupId, invitation.groupId), eq(groupMembers.userId, actor.id))).limit(1);
        if (!existing) await tx.insert(groupMembers).values({ id: 'gmb_' + crypto.randomUUID(), groupId: invitation.groupId, userId: actor.id, role: 'MEMBER' });
      }
      await tx.update(groupInvitations).set({ status: input.decision === 'ACCEPT' ? 'ACCEPTED' : 'DECLINED', respondedAt: new Date() })
        .where(eq(groupInvitations.id, invitation.id));
      return { success: true, decision: input.decision };
    });
    if (!result) return res.status(404).json({ error: 'Invitation introuvable ou déjà traitée.' });
    await db.update(notifications).set({ isRead: true }).where(and(
      eq(notifications.userId, actor.id), eq(notifications.organizationId, member.organizationId),
      eq(notifications.type, 'CAMPUSLINK_GROUP_INVITATION'),
      eq(notifications.link, `/campuslink?section=GROUPS&invitation=${req.params.invitationId}`),
    ));
    return res.json(result);
  } catch (err: any) { return sendError(res, err, req, 'CAMPUSLINK_GROUP_INVITATION_RESPONSE'); }
});

apiRouter.get('/social/groups/:id/requests', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor=req.user!;
    if(actor.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(actor.id)) return res.status(403).json({error:'Accès réservé aux membres actifs de CampusLink.'});
    const access=await getCampusLinkGroupAccess(req.params.id,actor.id);
    if(!access) return res.status(404).json({error:'Communauté introuvable.'});
    if(!access.membership || (!['ADMIN','MODERATOR'].includes(access.membership.role) && access.creatorId!==actor.id)) return res.status(403).json({error:'Réservé aux responsables de la communauté.'});
    const rows=await db.select({id:groupJoinRequests.id,userId:groupJoinRequests.userId,status:groupJoinRequests.status,createdAt:groupJoinRequests.createdAt,name:users.fullName,avatarUrl:users.avatarUrl,role:users.role})
      .from(groupJoinRequests).innerJoin(users,and(eq(users.id,groupJoinRequests.userId),eq(users.isActive,true)))
      .where(and(eq(groupJoinRequests.groupId,req.params.id),eq(groupJoinRequests.status,'PENDING')))
      .orderBy(asc(groupJoinRequests.createdAt)).limit(50);
    return res.json(rows);
  } catch(err:any){return sendError(res,err,req,'CAMPUSLINK_GROUP_REQUESTS');}
});
apiRouter.post('/social/groups/:id/requests', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor=req.user!;
    if(actor.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(actor.id)) return res.status(403).json({error:'Accès réservé aux membres actifs de CampusLink.'});
    const access=await getCampusLinkGroupAccess(req.params.id,actor.id);
    if(!access) return res.status(404).json({error:'Communauté introuvable.'});
    if(access.visibility!=='PRIVATE') return res.status(409).json({error:'Cette communauté est publique. Rejoignez-la directement.'});
    if(access.membership) return res.status(409).json({error:'Vous êtes déjà membre.'});
    await db.insert(groupJoinRequests).values({id:'gjr_'+crypto.randomUUID(),groupId:req.params.id,userId:actor.id,status:'PENDING'})
      .onConflictDoUpdate({target:[groupJoinRequests.groupId,groupJoinRequests.userId],set:{status:'PENDING',reviewedByUserId:null,reviewedAt:null,createdAt:new Date()}});
    return res.status(201).json({requested:true,status:'PENDING'});
  } catch(err:any){return sendError(res,err,req,'CAMPUSLINK_GROUP_REQUEST_CREATE');}
});
apiRouter.delete('/social/groups/:id/requests/me', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor=req.user!;
    if(actor.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(actor.id)) return res.status(403).json({error:'Accès réservé aux membres actifs de CampusLink.'});
    await db.update(groupJoinRequests).set({status:'CANCELLED'}).where(and(eq(groupJoinRequests.groupId,req.params.id),eq(groupJoinRequests.userId,actor.id),eq(groupJoinRequests.status,'PENDING')));
    return res.json({cancelled:true});
  } catch(err:any){return sendError(res,err,req,'CAMPUSLINK_GROUP_REQUEST_CANCEL');}
});
apiRouter.patch('/social/groups/:id/requests/:requestId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor=req.user!;
    if(actor.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(actor.id)) return res.status(403).json({error:'Accès réservé aux membres actifs de CampusLink.'});
    const decision=req.body?.decision;
    if(!['APPROVED','REJECTED'].includes(decision)) return res.status(400).json({error:'Décision invalide.'});
    const access=await getCampusLinkGroupAccess(req.params.id,actor.id);
    if(!access) return res.status(404).json({error:'Communauté introuvable.'});
    if(!access.membership||(!['ADMIN','MODERATOR'].includes(access.membership.role)&&access.creatorId!==actor.id)) return res.status(403).json({error:'Réservé aux responsables de la communauté.'});
    const [request]=await db.select().from(groupJoinRequests).where(and(eq(groupJoinRequests.id,req.params.requestId),eq(groupJoinRequests.groupId,req.params.id),eq(groupJoinRequests.status,'PENDING'))).limit(1);
    if(!request) return res.status(404).json({error:'Demande introuvable ou déjà traitée.'});
    if(decision==='APPROVED'&&!await requireActiveCampusLinkMember(request.userId)) return res.status(409).json({error:'Ce compte n’est plus un membre actif de CampusLink.'});
    await db.transaction(async tx=>{
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${req.params.id+':'+request.userId}))`);
      if(decision==='APPROVED'){
        const [existingMembership]=await tx.select({id:groupMembers.id}).from(groupMembers).where(and(eq(groupMembers.groupId,req.params.id),eq(groupMembers.userId,request.userId))).limit(1);
        if(!existingMembership) await tx.insert(groupMembers).values({id:'gmb_'+crypto.randomUUID(),groupId:req.params.id,userId:request.userId,role:'MEMBER'});
      }
      await tx.update(groupJoinRequests).set({status:decision,reviewedByUserId:actor.id,reviewedAt:new Date()}).where(eq(groupJoinRequests.id,request.id));
    });
    return res.json({updated:true,status:decision,userId:request.userId});
  } catch(err:any){return sendError(res,err,req,'CAMPUSLINK_GROUP_REQUEST_REVIEW');}
});

apiRouter.get('/social/groups/:id/files', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor=req.user!;
    if(actor.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(actor.id)) return res.status(403).json({error:'Accès réservé aux membres actifs de CampusLink.'});
    const access=await getCampusLinkGroupAccess(req.params.id,actor.id);
    if(!access||!access.membership) return res.status(404).json({error:'Ressource introuvable.'});
    const cursor=typeof req.query.cursor==='string'?req.query.cursor:'';
    let cursorCondition:any=undefined;
    if(cursor){const separator=cursor.indexOf('|');const date=separator>0?new Date(cursor.slice(0,separator)):new Date(NaN);const id=separator>0?cursor.slice(separator+1):'';if(!Number.isFinite(date.getTime())||!id||id.length>128)return res.status(400).json({error:'Curseur invalide.'});cursorCondition=or(lt(groupFiles.createdAt,date),and(eq(groupFiles.createdAt,date),lt(groupFiles.id,id)));}
    const filters:any[]=[eq(groupFiles.groupId,req.params.id),eq(groupFiles.status,'ACTIVE')];if(cursorCondition)filters.push(cursorCondition);
    const rows=await db.select({id:groupFiles.id,fileName:groupFiles.fileName,contentType:groupFiles.contentType,sizeBytes:groupFiles.sizeBytes,uploadedByUserId:groupFiles.uploadedByUserId,createdAt:groupFiles.createdAt,uploaderName:users.fullName})
      .from(groupFiles).innerJoin(users,and(eq(users.id,groupFiles.uploadedByUserId),eq(users.isActive,true)))
      .where(and(...filters)).orderBy(desc(groupFiles.createdAt),desc(groupFiles.id)).limit(51);
    const hasMore=rows.length>50,items=rows.slice(0,50),last=items[items.length-1];
    return res.json({items,nextCursor:hasMore&&last?last.createdAt.toISOString()+'|'+last.id:null});
  } catch(err:any){return sendError(res,err,req,'CAMPUSLINK_GROUP_FILES_LIST');}
});
apiRouter.post('/social/groups/:id/files', requireAuth, express.raw({type:['application/pdf','image/jpeg','image/png','image/webp','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],limit:'15mb'}), async (req: AuthenticatedRequest,res: Response)=>{
  try{
    const actor=req.user!;
    if(actor.scope!=='SCHOOL'||!actor.organizationId||!await requireActiveCampusLinkMember(actor.id)) return res.status(403).json({error:'Accès réservé aux membres actifs de CampusLink.'});
    const access=await getCampusLinkGroupAccess(req.params.id,actor.id);
    if(!access||!access.membership) return res.status(403).json({error:'Vous devez être membre pour partager un fichier.'});
    if(!Buffer.isBuffer(req.body)) return res.status(400).json({error:'Fichier absent ou type non accepté.'});
    const encoded=String(req.headers['x-file-name']||'document').slice(0,540);
    let fileName='document'; try{fileName=decodeURIComponent(encoded).slice(0,180);}catch{return res.status(400).json({error:'Nom de fichier invalide.'});}
    const checked=validateSchoolDocumentFile(fileName,req.body,String(req.headers['content-type']||''));
    if(req.body.length>15*1024*1024) return res.status(413).json({error:'Taille maximale : 15 Mo.'});
    const uploaded=await uploadFile({fileName:checked.safeFileName,buffer:req.body,contentType:checked.verifiedMime,organizationId:access.organizationId,category:'campuslink-community'});
    const id='gfl_'+crypto.randomUUID();
    await db.insert(groupFiles).values({id,groupId:req.params.id,organizationId:access.organizationId,uploadedByUserId:actor.id,fileName:checked.safeFileName,storageKey:uploaded.storageKey,storageType:uploaded.storageType,contentType:checked.verifiedMime,sizeBytes:req.body.length});
    return res.status(201).json({id,fileName:checked.safeFileName,contentType:checked.verifiedMime,sizeBytes:req.body.length,uploadedByUserId:actor.id,uploaderName:actor.fullName,createdAt:new Date().toISOString()});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_GROUP_FILE_UPLOAD');}
});
apiRouter.get('/social/groups/:id/files/:fileId/download', requireAuth, async (req: AuthenticatedRequest,res: Response)=>{
  try{
    const actor=req.user!;
    if(actor.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(actor.id)) return res.status(403).json({error:'Accès réservé aux membres actifs de CampusLink.'});
    const access=await getCampusLinkGroupAccess(req.params.id,actor.id);
    if(!access||!access.membership) return res.status(404).json({error:'Fichier introuvable.'});
    const [file]=await db.select().from(groupFiles).where(and(eq(groupFiles.id,req.params.fileId),eq(groupFiles.groupId,req.params.id),eq(groupFiles.status,'ACTIVE'))).limit(1);
    if(!file) return res.status(404).json({error:'Fichier introuvable.'});
    const target=await getDocumentDownload(file.storageKey,file.fileName);
    const downloadUrl=target.type==='REDIRECT'?target.target:`/api/documents/local/${encodeURIComponent(file.storageKey)}`;
    return res.json({url:downloadUrl,fileName:file.fileName});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_GROUP_FILE_DOWNLOAD');}
});
apiRouter.delete('/social/groups/:id/files/:fileId', requireAuth, async (req: AuthenticatedRequest,res: Response)=>{
  try{
    const actor=req.user!;
    if(actor.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(actor.id)) return res.status(403).json({error:'Accès réservé aux membres actifs de CampusLink.'});
    const access=await getCampusLinkGroupAccess(req.params.id,actor.id);
    if(!access||!access.membership) return res.status(404).json({error:'Fichier introuvable.'});
    const [file]=await db.select().from(groupFiles).where(and(eq(groupFiles.id,req.params.fileId),eq(groupFiles.groupId,req.params.id),eq(groupFiles.status,'ACTIVE'))).limit(1);
    if(!file) return res.status(404).json({error:'Fichier introuvable.'});
    if(file.uploadedByUserId!==actor.id&&!['ADMIN','MODERATOR'].includes(access.membership.role)&&access.creatorId!==actor.id) return res.status(403).json({error:'Seul l’auteur ou un responsable peut retirer ce fichier.'});
    await deleteFile(file.storageKey);
    await db.update(groupFiles).set({status:'REMOVED'}).where(eq(groupFiles.id,file.id));
    return res.json({removed:true});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_GROUP_FILE_REMOVE');}
});

async function notifyCampusLinkGroupMembers(groupId: string, actorId: string, organizationId: string, title: string, body: string) {
  try {
    const members = await db.select({ userId: groupMembers.userId }).from(groupMembers)
      .innerJoin(users, and(eq(users.id, groupMembers.userId), eq(users.isActive, true), ))
      .where(eq(groupMembers.groupId, groupId));
    const recipients = await Promise.all(members.filter(member => member.userId !== actorId).map(async member =>
      await isCampusLinkBlocked(actorId, member.userId) ? null : member.userId));
    const values = recipients.filter((userId): userId is string => !!userId).map(userId => ({
      id: 'ntf_' + crypto.randomUUID(), organizationId, userId, type: 'SOCIAL_EVENT', title, body,
      link: '/campuslink?section=EVENTS',
    }));
    if (values.length) await db.insert(notifications).values(values);
  } catch (error) {
    console.error('CampusLink event notification delivery failed:', error);
  }
}

// Global CampusLink calendar: public community events and private events for groups the actor has joined.
apiRouter.get('/social/events', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    }
    const start = typeof req.query.start === 'string' ? new Date(req.query.start) : new Date(Date.now() - 30 * 86400000);
    const end = typeof req.query.end === 'string' ? new Date(req.query.end) : new Date(Date.now() + 90 * 86400000);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start || end.getTime() - start.getTime() > 370 * 86400000) {
      return res.status(400).json({ error: 'Période de calendrier invalide.' });
    }
    const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : '';
    let cursorCondition: any = undefined;
    if (cursor) {
      const separator = cursor.indexOf('|');
      const date = separator > 0 ? new Date(cursor.slice(0, separator)) : new Date(NaN);
      const id = separator > 0 ? cursor.slice(separator + 1) : '';
      if (!Number.isFinite(date.getTime()) || !id || id.length > 128) return res.status(400).json({ error: 'Curseur invalide.' });
      cursorCondition = or(gt(groupEvents.startsAt, date), and(eq(groupEvents.startsAt, date), gt(groupEvents.id, id)));
    }
    const filters: any[] = [
      eq(groupEvents.status, 'ACTIVE'),
      gt(groupEvents.startsAt, new Date(start.getTime() - 1)),
      lt(groupEvents.startsAt, end),
      or(eq(groups.visibility, 'PUBLIC'), eq(groupMembers.userId, actor.id)),
    ];
    if (cursorCondition) filters.push(cursorCondition);
    const rows = await db.select({
      id: groupEvents.id,
      groupId: groupEvents.groupId,
      groupName: groups.name,
      organizationName: organizations.name,
      title: groupEvents.title,
      description: groupEvents.description,
      location: groupEvents.location,
      timezone: groupEvents.timezone,
      startsAt: groupEvents.startsAt,
      endsAt: groupEvents.endsAt,
      creatorName: users.fullName,
      createdByUserId: groupEvents.createdByUserId,
      groupCreatorId: groups.creatorId,
      groupRole: groupMembers.role,
    }).from(groupEvents)
      .innerJoin(groups, eq(groups.id, groupEvents.groupId))
      .innerJoin(organizations, and(eq(organizations.id, groupEvents.organizationId), eq(organizations.status, 'ACTIVE')))
      .innerJoin(users, and(eq(users.id, groupEvents.createdByUserId), eq(users.isActive, true), ))
      .leftJoin(groupMembers, and(eq(groupMembers.groupId, groups.id), eq(groupMembers.userId, actor.id)))
      .where(and(...filters))
      .orderBy(asc(groupEvents.startsAt), asc(groupEvents.id))
      .limit(101);
    const blockedRows = await db.select({ blockerId: socialBlocks.blockerId, blockedId: socialBlocks.blockedId })
      .from(socialBlocks).where(or(eq(socialBlocks.blockerId, actor.id), eq(socialBlocks.blockedId, actor.id)));
    const blockedIds = new Set(blockedRows.map(row => row.blockerId === actor.id ? row.blockedId : row.blockerId));
    const hasMore = rows.length > 100;
    const pageRows = rows.slice(0, 100);
    const page = pageRows.filter(event => !blockedIds.has(event.createdByUserId));
    const items = await Promise.all(page.map(async event => {
      const [mine] = await db.select({ status: groupEventRsvps.status }).from(groupEventRsvps)
        .where(and(eq(groupEventRsvps.eventId, event.id), eq(groupEventRsvps.userId, actor.id))).limit(1);
      const counts = await db.select({ status: groupEventRsvps.status, total: count() }).from(groupEventRsvps)
        .where(eq(groupEventRsvps.eventId, event.id)).groupBy(groupEventRsvps.status);
      const { createdByUserId, groupCreatorId, groupRole, ...safeEvent } = event;
      return { ...safeEvent, canManage: createdByUserId === actor.id || groupCreatorId === actor.id || groupRole === 'ADMIN', canRSVP: !!groupRole, myRsvp: mine?.status || null, rsvpCounts: Object.fromEntries(counts.map(row => [row.status, Number(row.total)])) };
    }));
    const last = pageRows[pageRows.length - 1];
    return res.json({ items, nextCursor: hasMore && last ? last.startsAt.toISOString() + '|' + last.id : null });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_GLOBAL_EVENTS');
  }
});

apiRouter.get('/social/groups/:id/events', requireAuth, async (req: AuthenticatedRequest,res: Response)=>{
  try{
    const actor=req.user!;
    if(actor.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(actor.id)) return res.status(403).json({error:'Accès réservé aux membres actifs de CampusLink.'});
    const access=await getCampusLinkGroupAccess(req.params.id,actor.id);
    if(!access||!access.membership) return res.status(404).json({error:'Événements introuvables.'});
    const cursor=typeof req.query.cursor==='string'?req.query.cursor:'';
    let cursorCondition:any=undefined;
    if(cursor){const separator=cursor.indexOf('|');const date=separator>0?new Date(cursor.slice(0,separator)):new Date(NaN);const id=separator>0?cursor.slice(separator+1):'';if(!Number.isFinite(date.getTime())||!id||id.length>128)return res.status(400).json({error:'Curseur invalide.'});cursorCondition=or(gt(groupEvents.startsAt,date),and(eq(groupEvents.startsAt,date),gt(groupEvents.id,id)));}
    const eventFilters:any[]=[eq(groupEvents.groupId,req.params.id),eq(groupEvents.status,'ACTIVE')];if(cursorCondition)eventFilters.push(cursorCondition);
    const rows=await db.select({id:groupEvents.id,title:groupEvents.title,description:groupEvents.description,location:groupEvents.location,timezone:groupEvents.timezone,startsAt:groupEvents.startsAt,endsAt:groupEvents.endsAt,createdByUserId:groupEvents.createdByUserId,creatorName:users.fullName,createdAt:groupEvents.createdAt})
      .from(groupEvents).innerJoin(users,and(eq(users.id,groupEvents.createdByUserId),eq(users.isActive,true)))
      .where(and(...eventFilters)).orderBy(asc(groupEvents.startsAt),asc(groupEvents.id)).limit(51);
    const hasMore=rows.length>50,pageRows=rows.slice(0,50),last=pageRows[pageRows.length-1];
    const enriched=await Promise.all(pageRows.map(async event=>{
      const [mine]=await db.select({status:groupEventRsvps.status}).from(groupEventRsvps).where(and(eq(groupEventRsvps.eventId,event.id),eq(groupEventRsvps.userId,actor.id))).limit(1);
      const counts=await db.select({status:groupEventRsvps.status,total:count()}).from(groupEventRsvps).where(eq(groupEventRsvps.eventId,event.id)).groupBy(groupEventRsvps.status);
      return {...event,myRsvp:mine?.status||null,rsvpCounts:Object.fromEntries(counts.map(row=>[row.status,Number(row.total)]))};
    }));
    return res.json({items:enriched,nextCursor:hasMore&&last?last.startsAt.toISOString()+'|'+last.id:null});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_GROUP_EVENTS_LIST');}
});
apiRouter.post('/social/groups/:id/events', requireAuth, async (req: AuthenticatedRequest,res: Response)=>{
  try{
    const actor=req.user!;
    if(actor.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(actor.id)) return res.status(403).json({error:'Accès réservé aux membres actifs de CampusLink.'});
    const access=await getCampusLinkGroupAccess(req.params.id,actor.id);
    if(!access||!access.membership) return res.status(403).json({error:'Vous devez être membre pour créer un événement.'});
    const title=typeof req.body?.title==='string'?req.body.title.trim():'';
    const description=typeof req.body?.description==='string'?req.body.description.trim():'';
    const location=typeof req.body?.location==='string'?req.body.location.trim():'';
    const timezone=typeof req.body?.timezone==='string'?req.body.timezone:'America/Port-au-Prince';
    const startsAt=new Date(req.body?.startsAt), endsAt=new Date(req.body?.endsAt);
    let validTimezone=false; try { new Intl.DateTimeFormat('fr-FR',{timeZone:timezone}); validTimezone=true; } catch {}
    if(title.length<3||title.length>120||description.length>2000||location.length>240||!Number.isFinite(startsAt.getTime())||!Number.isFinite(endsAt.getTime())||endsAt<=startsAt||startsAt.getTime()<Date.now()-60000||!validTimezone) return res.status(400).json({error:'Informations d’événement invalides. Vérifiez le titre, les dates, le lieu et le fuseau horaire.'});
    const id='gev_'+crypto.randomUUID();
    await db.insert(groupEvents).values({id,groupId:req.params.id,organizationId:access.organizationId,createdByUserId:actor.id,title,description,location,timezone,startsAt,endsAt});
    await notifyCampusLinkGroupMembers(req.params.id,actor.id,access.organizationId,'Nouvel événement',`${actor.fullName} a créé « ${title} » dans votre communauté.`);
    return res.status(201).json({id,title,description,location,timezone,startsAt,endsAt,createdByUserId:actor.id,creatorName:actor.fullName,myRsvp:null,rsvpCounts:{}});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_GROUP_EVENT_CREATE');}
});
apiRouter.patch('/social/groups/:id/events/:eventId', requireAuth, async (req: AuthenticatedRequest,res: Response)=>{
  try{
    const actor=req.user!;
    if(actor.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(actor.id)) return res.status(403).json({error:'Accès réservé aux membres actifs de CampusLink.'});
    const access=await getCampusLinkGroupAccess(req.params.id,actor.id);
    if(!access||!access.membership) return res.status(404).json({error:'Événement introuvable.'});
    const [event]=await db.select().from(groupEvents).where(and(eq(groupEvents.id,req.params.eventId),eq(groupEvents.groupId,req.params.id),eq(groupEvents.status,'ACTIVE'))).limit(1);
    if(!event) return res.status(404).json({error:'Événement introuvable.'});
    if(event.createdByUserId!==actor.id&&!['ADMIN','MODERATOR'].includes(access.membership.role)&&access.creatorId!==actor.id) return res.status(403).json({error:'Seul le créateur ou un responsable peut modifier cet événement.'});
    const title=typeof req.body?.title==='string'?req.body.title.trim():event.title;
    const description=typeof req.body?.description==='string'?req.body.description.trim():event.description;
    const location=typeof req.body?.location==='string'?req.body.location.trim():event.location;
    const startsAt=req.body?.startsAt?new Date(req.body.startsAt):event.startsAt;
    const endsAt=req.body?.endsAt?new Date(req.body.endsAt):event.endsAt;
    if(title.length<3||title.length>120||description.length>2000||location.length>240||!Number.isFinite(startsAt.getTime())||!Number.isFinite(endsAt.getTime())||endsAt<=startsAt) return res.status(400).json({error:'Informations d’événement invalides.'});
    await db.update(groupEvents).set({title,description,location,startsAt,endsAt,updatedAt:new Date()}).where(eq(groupEvents.id,event.id));
    await notifyCampusLinkGroupMembers(req.params.id,actor.id,access.organizationId,'Événement modifié',`${actor.fullName} a modifié « ${title} » dans votre communauté.`);
    return res.json({updated:true});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_GROUP_EVENT_UPDATE');}
});
apiRouter.delete('/social/groups/:id/events/:eventId', requireAuth, async (req: AuthenticatedRequest,res: Response)=>{
  try{
    const actor=req.user!;
    if(actor.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(actor.id)) return res.status(403).json({error:'Accès réservé aux membres actifs de CampusLink.'});
    const access=await getCampusLinkGroupAccess(req.params.id,actor.id);
    if(!access||!access.membership) return res.status(404).json({error:'Événement introuvable.'});
    const [event]=await db.select().from(groupEvents).where(and(eq(groupEvents.id,req.params.eventId),eq(groupEvents.groupId,req.params.id),eq(groupEvents.status,'ACTIVE'))).limit(1);
    if(!event) return res.status(404).json({error:'Événement introuvable.'});
    if(event.createdByUserId!==actor.id&&!['ADMIN','MODERATOR'].includes(access.membership.role)&&access.creatorId!==actor.id) return res.status(403).json({error:'Action réservée au créateur ou aux responsables.'});
    await db.update(groupEvents).set({status:'CANCELLED',updatedAt:new Date()}).where(eq(groupEvents.id,event.id));
    await notifyCampusLinkGroupMembers(req.params.id,actor.id,access.organizationId,'Événement annulé',`${actor.fullName} a annulé « ${event.title} » dans votre communauté.`);
    return res.json({cancelled:true});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_GROUP_EVENT_CANCEL');}
});
apiRouter.put('/social/groups/:id/events/:eventId/rsvp', requireAuth, async (req: AuthenticatedRequest,res: Response)=>{
  try{
    const actor=req.user!;
    if(actor.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(actor.id)) return res.status(403).json({error:'Accès réservé aux membres actifs de CampusLink.'});
    const access=await getCampusLinkGroupAccess(req.params.id,actor.id);
    if(!access||!access.membership) return res.status(404).json({error:'Événement introuvable.'});
    const status=req.body?.status;
    if(!['GOING','INTERESTED','NOT_GOING'].includes(status)) return res.status(400).json({error:'Réponse invalide.'});
    const [event]=await db.select({id:groupEvents.id,createdByUserId:groupEvents.createdByUserId,organizationId:groupEvents.organizationId,title:groupEvents.title}).from(groupEvents).where(and(eq(groupEvents.id,req.params.eventId),eq(groupEvents.groupId,req.params.id),eq(groupEvents.status,'ACTIVE'))).limit(1);
    if(!event) return res.status(404).json({error:'Événement introuvable.'});
    const [previousRsvp]=await db.select({status:groupEventRsvps.status}).from(groupEventRsvps).where(and(eq(groupEventRsvps.eventId,event.id),eq(groupEventRsvps.userId,actor.id))).limit(1);
    await db.insert(groupEventRsvps).values({id:'ger_'+crypto.randomUUID(),eventId:event.id,userId:actor.id,status,updatedAt:new Date()})
      .onConflictDoUpdate({target:[groupEventRsvps.eventId,groupEventRsvps.userId],set:{status,updatedAt:new Date()}});
    if((!previousRsvp||previousRsvp.status!==status)&&event.createdByUserId!==actor.id&&!await isCampusLinkBlocked(actor.id,event.createdByUserId)) {
      try {
        await db.insert(notifications).values({id:'ntf_'+crypto.randomUUID(),organizationId:event.organizationId,userId:event.createdByUserId,type:'SOCIAL_EVENT_RSVP',title:'Nouvelle réponse à un événement',body:`${actor.fullName} a répondu à « ${event.title} ».`,link:'/campuslink?section=EVENTS'});
      } catch (notificationError) { console.error('CampusLink RSVP notification delivery failed:', notificationError); }
    }
    return res.json({updated:true,status});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_GROUP_EVENT_RSVP');}
});


// CampusLink groups: discoverable across active School Haïti institutions.
apiRouter.get('/social/groups', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.user!.scope !== 'SCHOOL' || !req.user!.organizationId) {
      return res.status(403).json({ error: 'Accès réservé aux membres des établissements.' });
    }
    const activeMember = await db.select({ id: users.id }).from(users)
      .innerJoin(organizations, and(eq(organizations.id, users.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(and(eq(users.id, req.user!.id), eq(users.isActive, true), eq(users.organizationId, req.user!.organizationId)))
      .limit(1);
    if (!activeMember.length) return res.status(403).json({ error: 'Votre accès institutionnel n’est plus actif.' });
    const cursorValue=typeof req.query.cursor==='string'?req.query.cursor:'';
    let cursorCondition:any=undefined;
    if(cursorValue){const separator=cursorValue.indexOf('|');const date=separator>0?new Date(cursorValue.slice(0,separator)):new Date(NaN);const id=separator>0?cursorValue.slice(separator+1):'';if(!Number.isFinite(date.getTime())||!id||id.length>128)return res.status(400).json({error:'Curseur invalide.'});cursorCondition=or(lt(groups.createdAt,date),and(eq(groups.createdAt,date),lt(groups.id,id)));}
    const visibilityCondition=or(eq(groups.visibility, 'PUBLIC'), sql`EXISTS (SELECT 1 FROM group_members gm WHERE gm.group_id = groups.id AND gm.user_id = ${req.user!.id})`);
    const rows = await db.select({
      id: groups.id,
      organizationId: groups.organizationId,
      institutionName: organizations.name,
      name: groups.name,
      description: groups.description,
      imageUrl: groups.imageUrl,
      visibility: groups.visibility,
      creatorId: groups.creatorId,
      creatorName: users.fullName,
      createdAt: groups.createdAt,
    }).from(groups)
      .innerJoin(organizations, and(eq(organizations.id, groups.organizationId), eq(organizations.status, 'ACTIVE')))
      .innerJoin(users, and(eq(users.id, groups.creatorId), eq(users.isActive, true)))
      .where(cursorCondition?and(visibilityCondition,cursorCondition):visibilityCondition)
      .orderBy(desc(groups.createdAt),desc(groups.id))
      .limit(51);
    const hasMore=rows.length>50;
    const pageRows=rows.slice(0,50);
    const last=pageRows[pageRows.length-1];
    const nextCursor=hasMore&&last?last.createdAt.toISOString()+'|'+last.id:null;
    const result = await Promise.all(pageRows.map(async group => {
      const [members, mine] = await Promise.all([
        db.select({ total: count() }).from(groupMembers)
          .innerJoin(users, and(eq(users.id, groupMembers.userId), eq(users.isActive, true)))
          .where(eq(groupMembers.groupId, group.id)),
        db.select({ id: groupMembers.id }).from(groupMembers).where(and(eq(groupMembers.groupId, group.id), eq(groupMembers.userId, req.user!.id))).limit(1),
      ]);
      const [request] = await db.select({status:groupJoinRequests.status}).from(groupJoinRequests).where(and(eq(groupJoinRequests.groupId,group.id),eq(groupJoinRequests.userId,req.user!.id))).limit(1);
      return { ...group, memberCount: Number(members[0]?.total || 0), isMember: mine.length > 0, requestStatus: request?.status || null };
    }));
    return res.json({items:result,nextCursor});
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_GROUP_LIST');
  }
});

apiRouter.post('/social/groups', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.user!.scope !== 'SCHOOL' || !req.user!.organizationId) {
      return res.status(403).json({ error: 'Seuls les membres d’un établissement peuvent créer un groupe.' });
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const visibility = req.body?.visibility === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC';
    if (name.length < 3 || name.length > 80 || description.length > 500) {
      return res.status(400).json({ error: 'Le nom doit contenir 3 à 80 caractères et la description au maximum 500 caractères.' });
    }
    const groupId = 'grp_' + crypto.randomUUID();
    await db.transaction(async tx => {
      const org = await tx.select({ id: organizations.id }).from(organizations)
        .innerJoin(users, and(eq(users.organizationId, organizations.id), eq(users.id, req.user!.id), eq(users.isActive, true)))
        .where(and(eq(organizations.id, req.user!.organizationId!), eq(organizations.status, 'ACTIVE')))
        .limit(1);
      if (!org.length) throw Object.assign(new Error('Votre établissement ou votre compte n’est plus actif.'), { status: 403 });
      await tx.insert(groups).values({
        id: groupId,
        organizationId: req.user!.organizationId!,
        name,
        description,
        visibility,
        creatorId: req.user!.id,
      });
      await tx.insert(groupMembers).values({
        id: 'gmb_' + crypto.randomUUID(),
        groupId,
        userId: req.user!.id,
        role: 'ADMIN',
      });
    });
    return res.status(201).json({
      id: groupId,
      organizationId: req.user!.organizationId,
      institutionName: '',
      name,
      description,
      visibility,
      creatorId: req.user!.id,
      creatorName: req.user!.fullName,
      createdAt: new Date().toISOString(),
      memberCount: 1,
      isMember: true,
    });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_GROUP_CREATE');
  }
});

apiRouter.get('/social/groups/:id/details', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.user!.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(req.user!.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    }
    const groupId = req.params.id;
    const rows = await db.select({
      id: groups.id,
      name: groups.name,
      description: groups.description,
      imageUrl: groups.imageUrl,
      visibility: groups.visibility,
      creatorId: groups.creatorId,
      creatorName: users.fullName,
      organizationId: groups.organizationId,
      institutionName: organizations.name,
      createdAt: groups.createdAt,
    }).from(groups)
      .innerJoin(organizations, and(eq(organizations.id, groups.organizationId), eq(organizations.status, 'ACTIVE')))
      .innerJoin(users, and(eq(users.id, groups.creatorId), eq(users.isActive, true)))
      .where(eq(groups.id, groupId)).limit(1);
    if (!rows.length) return res.status(404).json({ error: 'Communauté introuvable.' });
    const group = rows[0];
    const membership = await db.select({ id: groupMembers.id, role: groupMembers.role })
      .from(groupMembers).where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, req.user!.id))).limit(1);
    if (group.visibility === 'PRIVATE' && !membership.length) {
      const [request] = await db.select({status:groupJoinRequests.status}).from(groupJoinRequests).where(and(eq(groupJoinRequests.groupId,groupId),eq(groupJoinRequests.userId,req.user!.id))).limit(1);
      return res.json({ ...group, isMember:false, myRole:null, memberCount:null, members:[], membersNextCursor:null, requestStatus:request?.status||null });
    }
    const [memberCountRow] = await db.select({ total: count() }).from(groupMembers)
      .innerJoin(users, and(eq(users.id, groupMembers.userId), eq(users.isActive, true)))
      .where(eq(groupMembers.groupId, groupId));
    const members = await db.select({
      id: users.id,
      name: users.fullName,
      role: users.role,
      avatarUrl: users.avatarUrl,
      memberRole: groupMembers.role,
      joinedAt: groupMembers.joinedAt,
    }).from(groupMembers)
      .innerJoin(users, and(eq(users.id, groupMembers.userId), eq(users.isActive, true)))
      .where(eq(groupMembers.groupId, groupId))
      .orderBy(asc(groupMembers.joinedAt), asc(users.id))
      .limit(51);
    const membersHasMore=members.length>50;
    const membersPage=members.slice(0,50);
    const membersLast=membersPage[membersPage.length-1];
    const membersNextCursor=membersHasMore&&membersLast?membersLast.joinedAt.toISOString()+'|'+membersLast.id:null;
    const [joinRequest] = await db.select({status:groupJoinRequests.status}).from(groupJoinRequests).where(and(eq(groupJoinRequests.groupId,groupId),eq(groupJoinRequests.userId,req.user!.id))).limit(1);
    return res.json({ ...group, isMember: membership.length > 0, myRole: membership[0]?.role || null, requestStatus:joinRequest?.status||null, memberCount: Number(memberCountRow?.total || 0), members:membersPage, membersNextCursor });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_GROUP_DETAILS');
  }
});

apiRouter.patch('/social/groups/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(actor.id)) return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    const input = z.object({
      name: z.string().trim().min(3).max(80).optional(),
      description: z.string().trim().max(500).optional(),
      visibility: z.enum(['PUBLIC', 'PRIVATE']).optional(),
    }).refine(value => Object.keys(value).length > 0, { message: 'Aucun paramètre à modifier.' }).parse(req.body || {});
    const [group] = await db.select({ id: groups.id, creatorId: groups.creatorId, organizationId: groups.organizationId })
      .from(groups).innerJoin(organizations, and(eq(organizations.id, groups.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(eq(groups.id, req.params.id)).limit(1);
    if (!group) return res.status(404).json({ error: 'Communauté introuvable.' });
    const [membership] = await db.select({ role: groupMembers.role }).from(groupMembers)
      .where(and(eq(groupMembers.groupId, group.id), eq(groupMembers.userId, actor.id))).limit(1);
    if (group.creatorId !== actor.id && membership?.role !== 'ADMIN') return res.status(403).json({ error: 'Seuls le créateur et les responsables peuvent modifier les paramètres.' });
    await db.update(groups).set(input).where(eq(groups.id, group.id));
    await logAudit({
      organizationId: group.organizationId, userId: actor.id,
      action: 'CAMPUSLINK_GROUP_SETTINGS_UPDATED', entity: 'CAMPUSLINK_GROUP', entityId: group.id,
      details: JSON.stringify(input), ip: req.ip || req.socket.remoteAddress,
    });
    return res.json({ updated: true, ...input });
  } catch (err: any) { return sendError(res, err, req, 'CAMPUSLINK_GROUP_SETTINGS'); }
});

apiRouter.get('/social/groups/:id/members', requireAuth, async (req: AuthenticatedRequest,res: Response)=>{
  try{
    const actor=req.user!;
    if(actor.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(actor.id)) return res.status(403).json({error:'Accès réservé aux membres actifs de CampusLink.'});
    const access=await getCampusLinkGroupAccess(req.params.id,actor.id);
    if(!access||!access.membership) return res.status(404).json({error:'Communauté introuvable.'});
    const cursor=typeof req.query.cursor==='string'?req.query.cursor:'';
    let condition:any=undefined;
    if(cursor){
      const separator=cursor.indexOf('|');
      const date=separator>0?new Date(cursor.slice(0,separator)):new Date(NaN);
      const id=separator>0?cursor.slice(separator+1):'';
      if(!Number.isFinite(date.getTime())||!id||id.length>128) return res.status(400).json({error:'Curseur invalide.'});
      condition=or(gt(groupMembers.joinedAt,date),and(eq(groupMembers.joinedAt,date),gt(users.id,id)));
    }
    const filters:any[]=[eq(groupMembers.groupId,req.params.id),eq(users.isActive,true)];
    if(condition) filters.push(condition);
    const rows=await db.select({id:users.id,name:users.fullName,role:users.role,avatarUrl:users.avatarUrl,memberRole:groupMembers.role,joinedAt:groupMembers.joinedAt})
      .from(groupMembers).innerJoin(users,eq(users.id,groupMembers.userId))
      .where(and(...filters)).orderBy(asc(groupMembers.joinedAt),asc(users.id)).limit(51);
    const hasMore=rows.length>50, items=rows.slice(0,50), last=items[items.length-1];
    return res.json({items,nextCursor:hasMore&&last?last.joinedAt.toISOString()+'|'+last.id:null});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_GROUP_MEMBERS_PAGE');}
});
apiRouter.get('/social/groups/:id/posts', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    }
    const groupId = req.params.id;
    const groupAccess=await getCampusLinkGroupAccess(groupId,actor.id);
    if(!groupAccess||groupAccess.visibility==='PRIVATE'&&!groupAccess.membership) return res.status(404).json({error:'Communauté introuvable.'});
    const membership = await db.select({ id: groupMembers.id }).from(groupMembers)
      .innerJoin(groups, eq(groups.id, groupMembers.groupId))
      .innerJoin(organizations, and(eq(organizations.id, groups.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, actor.id))).limit(1);
    if (!membership.length) return res.status(403).json({ error: 'Rejoignez cette communauté pour consulter ses publications.' });

    const cursorValue = typeof req.query.cursor === 'string' ? req.query.cursor : '';
    let cursorCondition: any = undefined;
    if (cursorValue) {
      const separator = cursorValue.indexOf('|');
      const cursorDate = separator > 0 ? new Date(cursorValue.slice(0, separator)) : new Date(NaN);
      const cursorId = separator > 0 ? cursorValue.slice(separator + 1) : '';
      if (!Number.isFinite(cursorDate.getTime()) || !cursorId || cursorId.length > 128) {
        return res.status(400).json({ error: 'Curseur de pagination invalide.' });
      }
      cursorCondition = or(lt(posts.createdAt, cursorDate), and(eq(posts.createdAt, cursorDate), lt(posts.id, cursorId)));
    }
    const blockedRows = await db.select({ blockerId: socialBlocks.blockerId, blockedId: socialBlocks.blockedId })
      .from(socialBlocks).where(or(eq(socialBlocks.blockerId, actor.id), eq(socialBlocks.blockedId, actor.id)));
    const blockedIds = new Set(blockedRows.map(row => row.blockerId === actor.id ? row.blockedId : row.blockerId));
    const baseConditions = [eq(posts.groupId, groupId), eq(posts.status, 'ACTIVE')];
    if (cursorCondition) baseConditions.push(cursorCondition);
    const rows = await db.select({
      id: posts.id,
      organizationId: posts.organizationId,
      institutionName: organizations.name,
      authorId: posts.authorId,
      authorName: users.fullName,
      authorRole: users.role,
      authorAvatar: users.avatarUrl,
      content: posts.content,
      mediaUrl: posts.mediaUrl,
      mediaType: posts.mediaType,
      createdAt: posts.createdAt,
    }).from(posts)
      .innerJoin(users, and(eq(users.id, posts.authorId), eq(users.isActive, true)))
      .innerJoin(organizations, and(eq(organizations.id, posts.organizationId), eq(organizations.status, 'ACTIVE')))
      .innerJoin(groups, and(eq(groups.id, posts.groupId), eq(groups.id, groupId)))
      .where(and(...baseConditions))
      .orderBy(desc(posts.createdAt), desc(posts.id)).limit(51);
    const hasMore = rows.length > 50;
    const pageRows = rows.slice(0, 50);
    const lastRow = pageRows[pageRows.length - 1];
    const nextCursor = hasMore && lastRow ? `${lastRow.createdAt.toISOString()}|${lastRow.id}` : null;
    const visible = pageRows.filter(post => !blockedIds.has(post.authorId));
    const enriched = await Promise.all(visible.map(async post => {
      const [postReactions, commentRows] = await Promise.all([
        db.select({ userId: reactions.userId, reactionType: reactions.reactionType }).from(reactions).where(eq(reactions.postId, post.id)),
        db.select({ total: count() }).from(comments).where(eq(comments.postId, post.id)),
      ]);
      return {
        ...post,
        likesCount: postReactions.length,
        hasLiked: postReactions.some(row => row.userId === actor.id),
        myReaction: postReactions.find(row => row.userId === actor.id)?.reactionType || null,
        reactionCounts: {
          LIKE: postReactions.filter(row => row.reactionType === 'LIKE').length,
          LOVE: postReactions.filter(row => row.reactionType === 'LOVE').length,
          APPLAUD: postReactions.filter(row => row.reactionType === 'APPLAUD').length,
        },
        commentsCount: Number(commentRows[0]?.total || 0),
      };
    }));
    return res.json({ items: enriched, nextCursor });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_GROUP_POSTS_LIST');
  }
});

apiRouter.post('/social/groups/:id/posts', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(actor.id) || !actor.organizationId) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    }
    const groupId = req.params.id;
    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    if (!content || content.length > 5000) {
      return res.status(400).json({ error: 'Le texte doit contenir entre 1 et 5 000 caractères.' });
    }
    const [membership] = await db.select({
      organizationId: groups.organizationId,
    }).from(groupMembers)
      .innerJoin(groups, eq(groups.id, groupMembers.groupId))
      .innerJoin(organizations, and(eq(organizations.id, groups.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, actor.id))).limit(1);
    if (!membership) return res.status(403).json({ error: 'Vous devez être membre de cette communauté pour publier.' });

    const id = 'pst_' + crypto.randomUUID();
    await db.insert(posts).values({
      id,
      organizationId: membership.organizationId,
      groupId,
      authorId: actor.id,
      content,
      mediaUrl: '',
      mediaType: 'TEXT',
      status: 'ACTIVE',
    });
    return res.status(201).json({
      id,
      organizationId: actor.organizationId,
      groupId,
      authorId: actor.id,
      authorName: actor.fullName,
      authorRole: actor.role,
      authorAvatar: actor.avatarUrl || '',
      content,
      mediaUrl: '',
      mediaType: 'TEXT',
      createdAt: new Date().toISOString(),
      likesCount: 0,
      hasLiked: false,
      myReaction: null,
      reactionCounts: { LIKE: 0, LOVE: 0, APPLAUD: 0 },
      commentsCount: 0,
    });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_GROUP_POST_CREATE');
  }
});


// Edit or remove a community post. The author or a community administrator may manage it.
apiRouter.patch('/social/groups/:id/posts/:postId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    }
    const groupId = req.params.id;
    const postId = req.params.postId;
    const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
    if (!content || content.length > 5000) {
      return res.status(400).json({ error: 'Le texte doit contenir entre 1 et 5 000 caractères.' });
    }
    const [post] = await db.select({
      id: posts.id, authorId: posts.authorId, groupId: posts.groupId,
    }).from(posts)
      .innerJoin(groups, eq(groups.id, posts.groupId))
      .innerJoin(organizations, and(eq(organizations.id, groups.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(and(eq(posts.id, postId), eq(posts.groupId, groupId), eq(posts.status, 'ACTIVE')))
      .limit(1);
    if (!post) return res.status(404).json({ error: 'Publication introuvable.' });
    const [membership] = await db.select({ role: groupMembers.role }).from(groupMembers)
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, actor.id))).limit(1);
    if (!membership) return res.status(403).json({ error: 'Vous ne faites plus partie de cette communauté.' });
    if (post.authorId !== actor.id && !['ADMIN','MODERATOR'].includes(membership.role)) {
      return res.status(403).json({ error: 'Seul l’auteur ou un responsable peut modifier cette publication.' });
    }
    const [updated] = await db.update(posts).set({ content })
      .where(and(eq(posts.id, postId), eq(posts.groupId, groupId), eq(posts.status, 'ACTIVE')))
      .returning({ id: posts.id, content: posts.content, createdAt: posts.createdAt });
    if (!updated) return res.status(404).json({ error: 'Publication introuvable.' });
    return res.json({ ...updated, updated: true });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_GROUP_POST_EDIT');
  }
});

apiRouter.delete('/social/groups/:id/posts/:postId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    }
    const groupId = req.params.id;
    const postId = req.params.postId;
    const [post] = await db.select({ id: posts.id, authorId: posts.authorId })
      .from(posts)
      .innerJoin(groups, eq(groups.id, posts.groupId))
      .innerJoin(organizations, and(eq(organizations.id, groups.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(and(eq(posts.id, postId), eq(posts.groupId, groupId), eq(posts.status, 'ACTIVE')))
      .limit(1);
    if (!post) return res.status(404).json({ error: 'Publication introuvable.' });
    const [membership] = await db.select({ role: groupMembers.role }).from(groupMembers)
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, actor.id))).limit(1);
    if (!membership) return res.status(403).json({ error: 'Vous ne faites plus partie de cette communauté.' });
    if (post.authorId !== actor.id && !['ADMIN','MODERATOR'].includes(membership.role)) {
      return res.status(403).json({ error: 'Seul l’auteur ou un responsable peut retirer cette publication.' });
    }
    await db.update(posts).set({ status: 'REMOVED' })
      .where(and(eq(posts.id, postId), eq(posts.groupId, groupId), eq(posts.status, 'ACTIVE')));
    return res.json({ removed: true, postId });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_GROUP_POST_REMOVE');
  }
});


apiRouter.post('/social/groups/:id/join', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.user!.scope !== 'SCHOOL' || !req.user!.organizationId) {
      return res.status(403).json({ error: 'Accès réservé aux membres des établissements.' });
    }
    const groupId = req.params.id;
    await db.transaction(async tx => {
      const activeMember = await tx.select({ id: users.id }).from(users)
        .innerJoin(organizations, and(eq(organizations.id, users.organizationId), eq(organizations.status, 'ACTIVE')))
        .where(and(eq(users.id, req.user!.id), eq(users.isActive, true), eq(users.organizationId, req.user!.organizationId!)))
        .limit(1);
      if (!activeMember.length) throw Object.assign(new Error('Votre accès institutionnel n’est plus actif.'), { status: 403 });
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${groupId + ':' + req.user!.id}))`);
      const group = await tx.select({ id: groups.id, visibility:groups.visibility }).from(groups)
        .innerJoin(organizations, and(eq(organizations.id, groups.organizationId), eq(organizations.status, 'ACTIVE')))
        .where(eq(groups.id, groupId)).limit(1);
      if (!group.length) throw Object.assign(new Error('Groupe introuvable ou établissement inactif.'), { status: 404 });
      const member = await tx.select({ id: groupMembers.id }).from(groupMembers)
        .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, req.user!.id))).limit(1);
      if (group[0].visibility === 'PRIVATE') throw Object.assign(new Error('Cette communauté est privée. Envoyez une demande d’adhésion.'), { status: 403 });
      if (!member.length) {
        await tx.insert(groupMembers).values({ id: 'gmb_' + crypto.randomUUID(), groupId, userId: req.user!.id, role: 'MEMBER' });
      }
    });
    return res.json({ joined: true });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_GROUP_JOIN');
  }
});


apiRouter.patch('/social/groups/:id/members/:userId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    }
    const groupId = req.params.id;
    const targetUserId = req.params.userId;
    const nextRole = typeof req.body?.role === 'string' ? req.body.role : '';
    if (!['ADMIN', 'MODERATOR', 'MEMBER'].includes(nextRole)) return res.status(400).json({ error: 'Rôle invalide.' });
    const [group] = await db.select({ creatorId: groups.creatorId, organizationId: groups.organizationId }).from(groups)
      .innerJoin(organizations, and(eq(organizations.id, groups.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(eq(groups.id, groupId)).limit(1);
    if (!group) return res.status(404).json({ error: 'Communauté introuvable.' });
    const [actorMembership] = await db.select({ role: groupMembers.role }).from(groupMembers)
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, actor.id))).limit(1);
    if (!actorMembership || (actorMembership.role !== 'ADMIN' && group.creatorId !== actor.id)) {
      return res.status(403).json({ error: 'Seuls les responsables de cette communauté peuvent gérer les rôles.' });
    }
    if (targetUserId === group.creatorId && nextRole !== 'ADMIN') {
      return res.status(409).json({ error: 'Le créateur conserve le rôle de responsable principal.' });
    }
    const [target] = await db.select({ id: groupMembers.id, role: groupMembers.role }).from(groupMembers)
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, targetUserId))).limit(1);
    if (!target) return res.status(404).json({ error: 'Ce membre ne fait pas partie de la communauté.' });
    if (targetUserId !== group.creatorId && target.role === 'ADMIN' && actor.id !== group.creatorId) return res.status(403).json({ error: 'Seul le créateur principal peut modifier le rôle d’un autre responsable.' });
    await db.update(groupMembers).set({ role: nextRole })
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, targetUserId)));
    await logAudit({
      organizationId: group.organizationId, userId: actor.id,
      action: 'CAMPUSLINK_GROUP_MEMBER_ROLE_UPDATED', entity: 'CAMPUSLINK_GROUP', entityId: groupId,
      details: JSON.stringify({ targetUserId, role: nextRole }), ip: req.ip || req.socket.remoteAddress,
    });
    return res.json({ updated: true, userId: targetUserId, role: nextRole });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_GROUP_MEMBER_ROLE');
  }
});

apiRouter.delete('/social/groups/:id/members/:userId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    }
    const groupId = req.params.id;
    const targetUserId = req.params.userId;
    if (targetUserId === actor.id) return res.status(409).json({ error: 'Utilisez la fonction Quitter la communauté pour votre propre compte.' });
    const [group] = await db.select({ creatorId: groups.creatorId }).from(groups)
      .innerJoin(organizations, and(eq(organizations.id, groups.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(eq(groups.id, groupId)).limit(1);
    if (!group) return res.status(404).json({ error: 'Communauté introuvable.' });
    if (targetUserId === group.creatorId) return res.status(409).json({ error: 'Le créateur principal ne peut pas être retiré.' });
    const [actorMembership] = await db.select({ role: groupMembers.role }).from(groupMembers)
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, actor.id))).limit(1);
    if (!actorMembership || (!['ADMIN', 'MODERATOR'].includes(actorMembership.role) && group.creatorId !== actor.id)) {
      return res.status(403).json({ error: 'Seuls les responsables et modérateurs peuvent retirer un membre.' });
    }
    const [targetMembership] = await db.select({ role: groupMembers.role }).from(groupMembers)
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, targetUserId))).limit(1);
    if (actorMembership.role === 'MODERATOR' && targetMembership?.role !== 'MEMBER') {
      return res.status(403).json({ error: 'Un modérateur ne peut retirer que les membres ordinaires.' });
    }
    const removed = await db.delete(groupMembers).where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, targetUserId))).returning({ id: groupMembers.id });
    if (!removed.length) return res.status(404).json({ error: 'Ce membre ne fait pas partie de la communauté.' });
    await logAudit({
      organizationId: group.organizationId, userId: actor.id,
      action: 'CAMPUSLINK_GROUP_MEMBER_REMOVED', entity: 'CAMPUSLINK_GROUP', entityId: groupId,
      details: JSON.stringify({ targetUserId, actorRole: actorMembership.role }), ip: req.ip || req.socket.remoteAddress,
    });
    return res.json({ removed: true, userId: targetUserId });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_GROUP_MEMBER_REMOVE');
  }
});

apiRouter.delete('/social/groups/:id/membership', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.user!.scope !== 'SCHOOL' || !req.user!.organizationId) {
      return res.status(403).json({ error: 'Accès réservé aux membres des établissements.' });
    }
    const groupId = req.params.id;
    const activeMember = await db.select({ id: users.id }).from(users)
      .innerJoin(organizations, and(eq(organizations.id, users.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(and(eq(users.id, req.user!.id), eq(users.isActive, true), eq(users.organizationId, req.user!.organizationId)))
      .limit(1);
    if (!activeMember.length) return res.status(403).json({ error: 'Votre accès institutionnel n’est plus actif.' });
    const group = await db.select({ creatorId: groups.creatorId }).from(groups)
      .innerJoin(organizations, and(eq(organizations.id, groups.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(eq(groups.id, groupId)).limit(1);
    if (!group.length) return res.status(404).json({ error: 'Groupe introuvable.' });
    if (group[0].creatorId === req.user!.id) {
      return res.status(409).json({ error: 'Le créateur doit transférer la gestion du groupe avant de le quitter.' });
    }
    await db.delete(groupMembers).where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, req.user!.id)));
    return res.json({ left: true });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_GROUP_LEAVE');
  }
});

async function isCampusLinkBlocked(firstUserId: string, secondUserId: string, queryDb: any = db): Promise<boolean> {
  if (!firstUserId || !secondUserId || firstUserId === secondUserId) return false;
  const rows = await queryDb.select({ id: socialBlocks.id }).from(socialBlocks)
    .where(or(
      and(eq(socialBlocks.blockerId, firstUserId), eq(socialBlocks.blockedId, secondUserId)),
      and(eq(socialBlocks.blockerId, secondUserId), eq(socialBlocks.blockedId, firstUserId)),
    )).limit(1);
  return rows.length > 0;
}

// Platform-wide CampusLink moderation: restricted to an active platform identity.
apiRouter.get('/platform/campuslink/reports', requireAuth, requirePlatformAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : 'PENDING';
    if (!['PENDING', 'RESOLVED', 'DISMISSED'].includes(status)) {
      return res.status(400).json({ error: 'Statut de signalement invalide.' });
    }
    const rows = await db.select({
      id: socialReports.id,
      reason: socialReports.reason,
      status: socialReports.status,
      createdAt: socialReports.createdAt,
      postId: posts.id,
      postContent: posts.content,
      postStatus: posts.status,
      authorId: users.id,
      authorName: users.fullName,
      reporterId: socialReports.reporterId,
      reporterName: sql<string>`(SELECT full_name FROM users WHERE id = ${socialReports.reporterId})`,
      institutionName: organizations.name,
    }).from(socialReports)
      .innerJoin(posts, eq(posts.id, socialReports.postId))
      .innerJoin(users, eq(users.id, posts.authorId))
      .innerJoin(organizations, eq(organizations.id, socialReports.organizationId))
      .where(eq(socialReports.status, status))
      .orderBy(desc(socialReports.createdAt)).limit(100);
    return res.json(rows);
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_MODERATION_LIST');
  }
});

apiRouter.get('/platform/campuslink/moderation/history', requireAuth, requirePlatformAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rows = await db.select({
      id: auditLogs.id,
      action: auditLogs.action,
      entityId: auditLogs.entityId,
      details: auditLogs.details,
      createdAt: auditLogs.createdAt,
      moderatorName: users.fullName,
      moderatorEmail: users.email,
    }).from(auditLogs)
      .innerJoin(users, eq(users.id, auditLogs.userId))
      .where(eq(auditLogs.entity, 'CAMPUSLINK_REPORT'))
      .orderBy(desc(auditLogs.createdAt)).limit(100);
    return res.json(rows);
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_MODERATION_HISTORY');
  }
});

apiRouter.patch('/platform/campuslink/reports/:id', requireAuth, requirePlatformAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const action = typeof req.body?.action === 'string' ? req.body.action : '';
    const decisionNote = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
    if (!['DISMISS', 'REMOVE_POST'].includes(action)) {
      return res.status(400).json({ error: 'Décision de modération invalide.' });
    }
    if (decisionNote.length > 1000) {
      return res.status(400).json({ error: 'La note ne peut pas dépasser 1 000 caractères.' });
    }
    const [report] = await db.select({
      id: socialReports.id,
      postId: socialReports.postId,
      status: socialReports.status,
    }).from(socialReports)
      .where(eq(socialReports.id, req.params.id)).limit(1);
    if (!report) return res.status(404).json({ error: 'Signalement introuvable.' });
    if (report.status !== 'PENDING') return res.status(409).json({ error: 'Ce signalement a déjà été traité.' });

    await db.transaction(async tx => {
      await tx.update(socialReports).set({ status: action === 'DISMISS' ? 'DISMISSED' : 'RESOLVED' })
        .where(and(eq(socialReports.id, report.id), eq(socialReports.status, 'PENDING')));
      if (action === 'REMOVE_POST') {
        await tx.update(posts).set({ status: 'REMOVED' }).where(eq(posts.id, report.postId));
        await tx.update(socialReports).set({ status: 'RESOLVED' })
          .where(and(eq(socialReports.postId, report.postId), eq(socialReports.status, 'PENDING')));
      }
      await tx.insert(auditLogs).values({
        id: 'aud_' + crypto.randomUUID(),
        organizationId: null,
        userId: req.user!.id,
        action: action === 'REMOVE_POST' ? 'CAMPUSLINK_POST_REMOVED' : 'CAMPUSLINK_REPORT_DISMISSED',
        entity: 'CAMPUSLINK_REPORT',
        entityId: report.id,
        details: JSON.stringify({ postId: report.postId, note: decisionNote || null }),
        ip: req.ip || '',
      });
    });
    return res.json({ processed: true, decision: action, note: decisionNote || null });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_MODERATION_DECISION');
  }
});

apiRouter.get('/social/blocks', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.user!.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(req.user!.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs des établissements.' });
    }
    const rows = await db.select({
      id: users.id, name: users.fullName, role: users.role,
      avatarUrl: users.avatarUrl, institution: organizations.name,
      blockedAt: socialBlocks.createdAt,
    }).from(socialBlocks)
      .innerJoin(users, eq(users.id, socialBlocks.blockedId))
      .leftJoin(organizations, eq(organizations.id, users.organizationId))
      .where(eq(socialBlocks.blockerId, req.user!.id))
      .orderBy(desc(socialBlocks.createdAt)).limit(100);
    return res.json(rows);
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_BLOCK_LIST');
  }
});

apiRouter.post('/social/users/:id/block', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs des établissements.' });
    }
    const targetId = req.params.id;
    if (!targetId || targetId === actor.id) return res.status(400).json({ error: 'Vous ne pouvez pas bloquer ce profil.' });
    const target = await requireActiveCampusLinkMember(targetId);
    if (!target) return res.status(404).json({ error: 'Membre actif introuvable.' });
    await db.transaction(async tx => {
      await tx.insert(socialBlocks).values({
        id: 'sblk_' + crypto.randomUUID(), blockerId: actor.id, blockedId: targetId,
      }).onConflictDoNothing();
      await tx.delete(follows).where(or(
        and(eq(follows.followerId, actor.id), eq(follows.followingId, targetId)),
        and(eq(follows.followerId, targetId), eq(follows.followingId, actor.id)),
      ));
    });
    return res.json({ blocked: true });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_BLOCK');
  }
});

apiRouter.delete('/social/users/:id/block', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs des établissements.' });
    }
    await db.delete(socialBlocks).where(and(
      eq(socialBlocks.blockerId, actor.id), eq(socialBlocks.blockedId, req.params.id),
    ));
    return res.json({ blocked: false });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_UNBLOCK');
  }
});

apiRouter.get('/social/users/:id/profile', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.user!.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(req.user!.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs des établissements.' });
    }
    const targetId = req.params.id;
    if (!await requireActiveCampusLinkMember(targetId)) return res.status(404).json({ error: 'Profil introuvable.' });
    if (targetId !== req.user!.id && await isCampusLinkBlocked(req.user!.id, targetId)) return res.status(404).json({ error: 'Profil introuvable.' });
    const [profile] = await db.select({
      id: users.id, name: users.fullName, role: users.role,
      avatarUrl: users.avatarUrl, bio: users.bio, institution: organizations.name,
    }).from(users)
      .innerJoin(organizations, and(eq(organizations.id, users.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(and(eq(users.id, targetId), eq(users.isActive, true))).limit(1);
    if (!profile) return res.status(404).json({ error: 'Profil introuvable.' });
    const [followers, following, publicationCount, relationship] = await Promise.all([
      db.select({ id: follows.id }).from(follows)
        .innerJoin(users, and(eq(users.id, follows.followerId), eq(users.isActive, true)))
        .innerJoin(organizations, and(eq(organizations.id, users.organizationId), eq(organizations.status, 'ACTIVE')))
        .where(eq(follows.followingId, targetId)),
      db.select({ id: follows.id }).from(follows)
        .innerJoin(users, and(eq(users.id, follows.followingId), eq(users.isActive, true)))
        .innerJoin(organizations, and(eq(organizations.id, users.organizationId), eq(organizations.status, 'ACTIVE')))
        .where(eq(follows.followerId, targetId)),
      db.select({ id: posts.id }).from(posts).where(and(eq(posts.authorId, targetId), eq(posts.status, 'ACTIVE'), isNull(posts.groupId))),
      db.select({ id: follows.id }).from(follows).where(and(eq(follows.followerId, req.user!.id), eq(follows.followingId, targetId))).limit(1),
    ]);
    return res.json({
      ...profile, followerCount: followers.length, followingCount: following.length,
      postCount: publicationCount.length, isFollowing: relationship.length > 0,
      isOwnProfile: req.user!.id === targetId,
    });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_PROFILE');
  }
});


apiRouter.get('/social/users/:id/posts', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs.' });
    }
    const targetId = req.params.id;
    if (!await requireActiveCampusLinkMember(targetId) || await isCampusLinkBlocked(actor.id, targetId)) {
      return res.status(404).json({ error: 'Profil introuvable.' });
    }
    const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 15));
    const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : '';
    let cursorCondition: any = undefined;
    if (cursor) {
      const separator = cursor.indexOf('|');
      const cursorDate = separator > 0 ? new Date(cursor.slice(0, separator)) : new Date(NaN);
      const cursorId = separator > 0 ? cursor.slice(separator + 1) : '';
      if (!Number.isFinite(cursorDate.getTime()) || !cursorId || cursorId.length > 128) {
        return res.status(400).json({ error: 'Curseur de publications invalide.' });
      }
      cursorCondition = or(lt(posts.createdAt, cursorDate), and(eq(posts.createdAt, cursorDate), lt(posts.id, cursorId)));
    }
    const conditions: any[] = [
      eq(posts.authorId, targetId), eq(posts.status, 'ACTIVE'), isNull(posts.groupId),
      eq(users.isActive, true), eq(organizations.status, 'ACTIVE'),
    ];
    if (cursorCondition) conditions.push(cursorCondition);
    const rows = await db.select({
      id: posts.id, content: posts.content, mediaType: posts.mediaType,
      createdAt: posts.createdAt, authorId: users.id, authorName: users.fullName,
      authorRole: users.role, authorAvatar: users.avatarUrl, institution: organizations.name,
    }).from(posts)
      .innerJoin(users, and(eq(users.id, posts.authorId), eq(users.isActive, true)))
      .innerJoin(organizations, and(eq(organizations.id, users.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(and(...conditions)).orderBy(desc(posts.createdAt), desc(posts.id)).limit(limit + 1);
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return res.json({
      items: page,
      nextCursor: rows.length > limit && last ? `${new Date(last.createdAt).toISOString()}|${last.id}` : null,
    });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_PROFILE_POSTS');
  }
});


apiRouter.get('/social/users/:id/collections', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(actor.id)) return res.status(403).json({ error: 'Accès réservé aux membres actifs.' });
    if (!await requireActiveCampusLinkMember(req.params.id) || await isCampusLinkBlocked(actor.id, req.params.id)) return res.status(404).json({ error: 'Profil introuvable.' });
    const rows = await db.select({
      id: socialCollections.id, name: socialCollections.name, visibility: socialCollections.visibility,
      updatedAt: socialCollections.updatedAt,
    }).from(socialCollections)
      .where(and(eq(socialCollections.ownerId, req.params.id), eq(socialCollections.visibility, 'PUBLIC')))
      .orderBy(desc(socialCollections.updatedAt)).limit(30);
    const items = await Promise.all(rows.map(async row => ({
      ...row,
      postCount: (await db.select({ id: socialCollectionPosts.id }).from(socialCollectionPosts)
        .where(eq(socialCollectionPosts.collectionId, row.id))).length,
    })));
    return res.json(items);
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_PUBLIC_COLLECTIONS');
  }
});

apiRouter.post('/social/users/me/avatar', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !actor.organizationId || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs.' });
    }
    const avatarData = typeof req.body?.avatarData === 'string' ? req.body.avatarData : '';
    const match = avatarData.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) return res.status(400).json({ error: 'Image invalide. Formats acceptés : PNG, JPG ou WebP.' });
    const buffer = Buffer.from(match[2], 'base64');
    if (!buffer.length || buffer.length > 1_500_000) return res.status(413).json({ error: 'La photo doit faire 1,5 Mo maximum.' });
    const extension = match[1] === 'image/png' ? 'png' : match[1] === 'image/webp' ? 'webp' : 'jpg';
    const checked = validateSchoolDocumentFile('campuslink-avatar.' + extension, buffer, match[1]);
    if (!['image/png','image/jpeg','image/webp'].includes(checked.verifiedMime)) return res.status(400).json({ error: 'Le fichier ne contient pas une image autorisée.' });
    const uploaded = await uploadFile({
      fileName: checked.safeFileName, buffer, contentType: checked.verifiedMime,
      organizationId: actor.organizationId, category: 'campuslink-profile-avatar',
    });
    const [updated] = await db.update(users).set({ avatarUrl: uploaded.fileUrl })
      .where(and(eq(users.id, actor.id), eq(users.isActive, true))).returning({ avatarUrl: users.avatarUrl });
    if (!updated) return res.status(404).json({ error: 'Profil introuvable.' });
    return res.json({ avatarUrl: updated.avatarUrl });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_AVATAR_UPDATE');
  }
});

apiRouter.patch('/social/users/me/profile', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor=req.user!;
    if(actor.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(actor.id)) return res.status(403).json({error:'Accès réservé aux membres actifs des établissements.'});
    const bio=typeof req.body?.bio==='string'?req.body.bio.trim():'';
    if(bio.length>300)return res.status(400).json({error:'La biographie ne peut pas dépasser 300 caractères.'});
    const [updated]=await db.update(users).set({bio}).where(and(eq(users.id,actor.id),eq(users.isActive,true))).returning({bio:users.bio});
    if(!updated)return res.status(404).json({error:'Profil introuvable.'});
    return res.json({bio:updated.bio||''});
  } catch(err:any){return sendError(res,err,req,'CAMPUSLINK_PROFILE_UPDATE');}
});

apiRouter.get('/social/users/:id/:relation', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const relation = req.params.relation;
    if (actor.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(actor.id)) return res.status(403).json({ error: 'Accès réservé aux membres actifs.' });
    if (relation !== 'followers' && relation !== 'following') return res.status(404).json({ error: 'Liste introuvable.' });
    if (!await requireActiveCampusLinkMember(req.params.id) || await isCampusLinkBlocked(actor.id, req.params.id)) return res.status(404).json({ error: 'Profil introuvable.' });
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 25));
    const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : '';
    let cursorDate: Date | null = null;
    let cursorId = '';
    if (cursor) {
      const separator = cursor.indexOf('|');
      cursorDate = separator > 0 ? new Date(cursor.slice(0, separator)) : new Date(NaN);
      cursorId = separator > 0 ? cursor.slice(separator + 1) : '';
      if (!cursorDate || !Number.isFinite(cursorDate.getTime()) || !cursorId || cursorId.length > 128) return res.status(400).json({ error: 'Curseur de liste invalide.' });
    }
    const edge = relation === 'followers' ? follows.followingId : follows.followerId;
    const personId = relation === 'followers' ? follows.followerId : follows.followingId;
    const conditions: any[] = [eq(edge, req.params.id)];
    if (cursorDate) conditions.push(or(lt(follows.createdAt, cursorDate), and(eq(follows.createdAt, cursorDate), lt(follows.id, cursorId))));
    const rows = await db.select({
      id: users.id, name: users.fullName, role: users.role, avatarUrl: users.avatarUrl,
      bio: users.bio, institution: organizations.name, createdAt: follows.createdAt, followId: follows.id,
    }).from(follows)
      .innerJoin(users, and(eq(users.id, personId), eq(users.isActive, true)))
      .innerJoin(organizations, and(eq(organizations.id, users.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(and(...conditions)).orderBy(desc(follows.createdAt), desc(follows.id)).limit(limit + 1);
    const blockRows = await db.select({ blockerId: socialBlocks.blockerId, blockedId: socialBlocks.blockedId })
      .from(socialBlocks).where(or(eq(socialBlocks.blockerId, actor.id), eq(socialBlocks.blockedId, actor.id)));
    const blocked = new Set(blockRows.map(x => x.blockerId === actor.id ? x.blockedId : x.blockerId));
    const pageRows = rows.slice(0, limit);
    const page = pageRows.filter(x => x.id !== actor.id && !blocked.has(x.id));
    const last = pageRows[pageRows.length - 1];
    return res.json({
      items: page.map(({ createdAt, followId, ...person }) => person),
      nextCursor: rows.length > limit && last ? `${new Date(last.createdAt).toISOString()}|${last.followId}` : null,
    });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_FOLLOW_LIST');
  }
});

apiRouter.get('/social/collections', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {const actor=req.user!;if(actor.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(actor.id))return res.status(403).json({error:'Accès réservé aux membres actifs.'});
    const rows=await db.select().from(socialCollections).where(eq(socialCollections.ownerId,actor.id)).orderBy(desc(socialCollections.updatedAt));
    const items=await Promise.all(rows.map(async row=>({...row,postCount:(await db.select({id:socialCollectionPosts.id}).from(socialCollectionPosts).where(eq(socialCollectionPosts.collectionId,row.id))).length})));return res.json(items);
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_COLLECTIONS');}
});
apiRouter.post('/social/collections', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {const actor=req.user!;if(actor.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(actor.id))return res.status(403).json({error:'Accès réservé aux membres actifs.'});
    const name=typeof req.body?.name==='string'?req.body.name.trim():'';const visibility=req.body?.visibility==='PUBLIC'?'PUBLIC':'PRIVATE';
    if(!name||name.length>60)return res.status(400).json({error:'Le nom doit contenir entre 1 et 60 caractères.'});
    const [row]=await db.insert(socialCollections).values({id:'scol_'+crypto.randomUUID(),organizationId:actor.organizationId!,ownerId:actor.id,name,visibility}).returning();return res.status(201).json({...row,postCount:0});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_COLLECTION_CREATE');}
});
apiRouter.patch('/social/collections/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {const actor=req.user!;if(actor.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(actor.id))return res.status(403).json({error:'Accès réservé aux membres actifs.'});
    const patch:any={updatedAt:new Date()};if(typeof req.body?.name==='string'){const name=req.body.name.trim();if(!name||name.length>60)return res.status(400).json({error:'Nom invalide.'});patch.name=name;}if(['PUBLIC','PRIVATE'].includes(req.body?.visibility))patch.visibility=req.body.visibility;
    if(Object.keys(patch).length===1)return res.status(400).json({error:'Aucune modification fournie.'});
    const [row]=await db.update(socialCollections).set(patch).where(and(eq(socialCollections.id,req.params.id),eq(socialCollections.ownerId,actor.id))).returning();if(!row)return res.status(404).json({error:'Collection introuvable.'});return res.json(row);
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_COLLECTION_UPDATE');}
});
apiRouter.delete('/social/collections/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {const actor=req.user!;if(actor.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(actor.id))return res.status(403).json({error:'Accès réservé aux membres actifs.'});
    const rows=await db.delete(socialCollections).where(and(eq(socialCollections.id,req.params.id),eq(socialCollections.ownerId,actor.id))).returning({id:socialCollections.id});if(!rows.length)return res.status(404).json({error:'Collection introuvable.'});return res.json({deleted:true});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_COLLECTION_DELETE');}
});
apiRouter.get('/social/collections/:id/posts', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {const actor=req.user!;if(actor.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(actor.id))return res.status(403).json({error:'Accès réservé aux membres actifs.'});
    const [collection]=await db.select({id:socialCollections.id,name:socialCollections.name,visibility:socialCollections.visibility,ownerId:socialCollections.ownerId}).from(socialCollections)
      .innerJoin(users, and(eq(users.id, socialCollections.ownerId), eq(users.isActive, true)))
      .innerJoin(organizations, and(eq(organizations.id, users.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(and(eq(socialCollections.id,req.params.id),or(eq(socialCollections.ownerId,actor.id),eq(socialCollections.visibility,'PUBLIC')))).limit(1);
    if(!collection || (collection.ownerId !== actor.id && await isCampusLinkBlocked(actor.id, collection.ownerId)))return res.status(404).json({error:'Collection introuvable.'});
    const rows=await db.select({id:posts.id,content:posts.content,mediaUrl:posts.mediaUrl,mediaType:posts.mediaType,createdAt:posts.createdAt,authorId:users.id,authorName:users.fullName,authorAvatar:users.avatarUrl}).from(socialCollectionPosts).innerJoin(posts,eq(posts.id,socialCollectionPosts.postId)).innerJoin(users,and(eq(users.id,posts.authorId),eq(users.isActive,true))).innerJoin(organizations,and(eq(organizations.id,users.organizationId),eq(organizations.status,'ACTIVE'))).where(and(eq(socialCollectionPosts.collectionId,collection.id),eq(posts.status,'ACTIVE'),isNull(posts.groupId))).orderBy(desc(socialCollectionPosts.addedAt)).limit(50);
    const blockedRows=await db.select({blockerId:socialBlocks.blockerId,blockedId:socialBlocks.blockedId}).from(socialBlocks).where(or(eq(socialBlocks.blockerId,actor.id),eq(socialBlocks.blockedId,actor.id)));const blocked=new Set(blockedRows.map(x=>x.blockerId===actor.id?x.blockedId:x.blockerId));
    return res.json({collection:{id:collection.id,name:collection.name,visibility:collection.visibility},items:rows.filter(row=>!blocked.has(row.authorId))});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_COLLECTION_POSTS');}
});

apiRouter.post('/social/collections/:id/posts', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {const actor=req.user!;if(actor.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(actor.id))return res.status(403).json({error:'Accès réservé aux membres actifs.'});
    const [collection]=await db.select().from(socialCollections).where(and(eq(socialCollections.id,req.params.id),eq(socialCollections.ownerId,actor.id))).limit(1);if(!collection)return res.status(404).json({error:'Collection introuvable.'});
    const postId=typeof req.body?.postId==='string'?req.body.postId:'';const [post]=await db.select({id:posts.id,authorId:posts.authorId}).from(posts).innerJoin(users,and(eq(users.id,posts.authorId),eq(users.isActive,true))).innerJoin(organizations,and(eq(organizations.id,users.organizationId),eq(organizations.status,'ACTIVE'))).where(and(eq(posts.id,postId),eq(posts.status,'ACTIVE'),isNull(posts.groupId))).limit(1);
    if(!post||await isCampusLinkBlocked(actor.id,post.authorId))return res.status(404).json({error:'Publication indisponible.'});
    await db.insert(socialCollectionPosts).values({id:'scpost_'+crypto.randomUUID(),collectionId:collection.id,postId}).onConflictDoNothing();await db.update(socialCollections).set({updatedAt:new Date()}).where(eq(socialCollections.id,collection.id));return res.status(201).json({saved:true});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_COLLECTION_SAVE');}
});
apiRouter.delete('/social/collections/:id/posts/:postId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {const actor=req.user!;if(actor.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(actor.id))return res.status(403).json({error:'Accès réservé aux membres actifs.'});
    const [collection]=await db.select({id:socialCollections.id}).from(socialCollections).where(and(eq(socialCollections.id,req.params.id),eq(socialCollections.ownerId,actor.id))).limit(1);if(!collection)return res.status(404).json({error:'Collection introuvable.'});
    await db.delete(socialCollectionPosts).where(and(eq(socialCollectionPosts.collectionId,collection.id),eq(socialCollectionPosts.postId,req.params.postId)));return res.json({saved:false});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_COLLECTION_REMOVE');}
});

apiRouter.get('/social/discover', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs.' });
    }
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const kind = typeof req.query.kind === 'string' ? req.query.kind.toUpperCase() : 'ALL';
    if (!['ALL','POSTS','VIDEOS','PEOPLE','COMMUNITIES','SCHOOLS','EVENTS','HASHTAGS'].includes(kind)) return res.status(400).json({error:'Filtre de découverte invalide.'});
    if (q.length === 1) return res.status(400).json({ error: 'Saisissez au moins deux caractères.' });
    const limit = Math.min(40, Math.max(1, Number(req.query.limit) || 20));
    const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : '';
    let cursorDate: Date | null = null;
    let cursorId = '';
    if (cursor) {
      const separator = cursor.indexOf('|');
      const parsedDate = separator > 0 ? new Date(cursor.slice(0, separator)) : new Date(NaN);
      const parsedId = separator > 0 ? cursor.slice(separator + 1) : '';
      if (!Number.isFinite(parsedDate.getTime()) || !parsedId || parsedId.length > 200) {
        return res.status(400).json({ error: 'Curseur de recherche invalide.' });
      }
      cursorDate = parsedDate;
      cursorId = parsedId;
    }
    const blockRows = await db.select({ blockerId: socialBlocks.blockerId, blockedId: socialBlocks.blockedId })
      .from(socialBlocks).where(or(eq(socialBlocks.blockerId, actor.id), eq(socialBlocks.blockedId, actor.id)));
    const blocked = new Set(blockRows.map(x => x.blockerId === actor.id ? x.blockedId : x.blockerId));
    const conditions: any[] = [
      eq(posts.status, 'ACTIVE'), isNull(posts.groupId), eq(users.isActive, true),
      eq(organizations.status, 'ACTIVE'), sql`${users.id} <> ${actor.id}`,
    ];
    if (kind === 'VIDEOS') conditions.push(eq(posts.mediaType, 'VIDEO'));
    if (kind === 'POSTS') conditions.push(or(eq(posts.mediaType, 'TEXT'), eq(posts.mediaType, 'PHOTO'), eq(posts.mediaType, 'POLL'), isNull(posts.mediaType)));
    if (kind === 'PEOPLE' || kind === 'COMMUNITIES' || kind === 'SCHOOLS' || kind === 'EVENTS' || kind === 'HASHTAGS') conditions.push(sql`false`);
    if (q.length >= 2) conditions.push(sql`(${posts.content} ILIKE ${'%' + q + '%'})`);
    if (cursorDate) conditions.push(or(
      lt(posts.createdAt, cursorDate),
      and(eq(posts.createdAt, cursorDate), lt(posts.id, cursorId)),
    ));
    const rows = await db.select({
      id: posts.id, content: posts.content, mediaUrl: posts.mediaUrl, mediaType: posts.mediaType,
      createdAt: posts.createdAt, authorId: users.id, authorName: users.fullName,
      authorAvatar: users.avatarUrl, institution: organizations.name,
    }).from(posts).innerJoin(users, eq(users.id, posts.authorId))
      .innerJoin(organizations, eq(organizations.id, users.organizationId))
      .where(and(...conditions)).orderBy(desc(posts.createdAt), desc(posts.id)).limit(limit + 1);
    const pageRows = rows.slice(0, limit);
    const items = pageRows.filter(x => !blocked.has(x.authorId));
    const hasMore = rows.length > limit;
    const last = pageRows[pageRows.length - 1];
    const nextCursor = hasMore && last ? `${new Date(last.createdAt).toISOString()}|${last.id}` : null;

    let hashtags: { tag: string; count: number }[] = [];
    let recommended: typeof items = [];
    let people: any[] = [];
    let communities: any[] = [];
    let schools: any[] = [];
    let events: any[] = [];
    if (!cursor) {
      const peopleConditions: any[] = [eq(users.isActive, true), eq(organizations.status, 'ACTIVE'), sql`${users.id} <> ${actor.id}`];
      if (q.length >= 2) peopleConditions.push(sql`(${users.fullName} ILIKE ${'%' + q + '%'} OR ${organizations.name} ILIKE ${'%' + q + '%'})`);
      people = kind === 'ALL' || kind === 'PEOPLE' ? await db.select({
        id: users.id, name: users.fullName, role: users.role, avatarUrl: users.avatarUrl,
        bio: users.bio, institution: organizations.name,
      }).from(users).innerJoin(organizations, eq(organizations.id, users.organizationId))
        .where(and(...peopleConditions)).orderBy(users.fullName).limit(12) : [];
      people = people.filter(person => !blocked.has(person.id)).map(person => ({...person, isFollowing: false}));
      if (people.length) {
        const relationRows = await db.select({followingId:follows.followingId}).from(follows)
          .where(and(eq(follows.followerId, actor.id), inArray(follows.followingId, people.map(person=>person.id))));
        const followed = new Set(relationRows.map(row=>row.followingId));
        people = people.map(person=>({...person,isFollowing:followed.has(person.id)}));
      }
      const recent = await db.select({ content: posts.content, authorId: users.id }).from(posts)
        .innerJoin(users, and(eq(users.id, posts.authorId), eq(users.isActive, true)))
        .innerJoin(organizations, and(eq(organizations.id, users.organizationId), eq(organizations.status, 'ACTIVE')))
        .where(and(eq(posts.status, 'ACTIVE'), isNull(posts.groupId)))
        .orderBy(desc(posts.createdAt), desc(posts.id)).limit(200);
      const counts = new Map<string, number>();
      for (const row of recent.filter(item => !blocked.has(item.authorId))) {
        const tags = row.content.match(/#[\p{L}\p{N}_]{2,40}/gu) || [];
        for (const tag of tags) {
          const key = tag.toLocaleLowerCase();
          counts.set(key, (counts.get(key) || 0) + 1);
        }
      }
      hashtags = kind === 'ALL' || kind === 'HASHTAGS' ? [...counts.entries()].filter(([tag]) => !q || tag.includes(q.toLocaleLowerCase()))
        .sort((a, b) => b[1] - a[1]).slice(0, 12).map(([tag, count]) => ({ tag, count })) : [];
      if (kind === 'COMMUNITIES' || (kind === 'ALL' && q.length >= 2)) {
        const visibilityCondition = or(eq(groups.visibility, 'PUBLIC'), sql`EXISTS (SELECT 1 FROM group_members gm WHERE gm.group_id = ${groups.id} AND gm.user_id = ${actor.id})`);
        communities = await db.select({
          id: groups.id, name: groups.name, description: groups.description,
          imageUrl: groups.imageUrl, visibility: groups.visibility, creatorId: users.id,
          institution: organizations.name, creatorName: users.fullName,
        }).from(groups)
          .innerJoin(organizations, and(eq(organizations.id, groups.organizationId), eq(organizations.status, 'ACTIVE')))
          .innerJoin(users, and(eq(users.id, groups.creatorId), eq(users.isActive, true), ))
          .where(and(visibilityCondition, q.length >= 2 ? sql`(${groups.name} ILIKE ${'%' + q + '%'} OR ${groups.description} ILIKE ${'%' + q + '%'})` : sql`true`))
          .orderBy(groups.name).limit(12);
        communities = communities.filter(group => !blocked.has(group.creatorId));
      }
      if (kind === 'SCHOOLS' || (kind === 'ALL' && q.length >= 2)) {
        schools = await db.select({
          id: organizations.id, name: organizations.name, address: organizations.address,
        }).from(organizations)
          .where(and(eq(organizations.status, 'ACTIVE'), q.length >= 2 ? sql`${organizations.name} ILIKE ${'%' + q + '%'}` : sql`true`, sql`EXISTS (SELECT 1 FROM users su WHERE su.organization_id = ${organizations.id} AND su.is_active = true)`))
          .orderBy(organizations.name).limit(12);
      }
      if (kind === 'EVENTS' || (kind === 'ALL' && q.length >= 2)) {
        const visibleGroups = or(eq(groups.visibility, 'PUBLIC'), sql`EXISTS (SELECT 1 FROM group_members gm WHERE gm.group_id = ${groups.id} AND gm.user_id = ${actor.id})`);
        events = await db.select({
          id: groupEvents.id, title: groupEvents.title, description: groupEvents.description,
          location: groupEvents.location, startsAt: groupEvents.startsAt, endsAt: groupEvents.endsAt,
          createdByUserId: groupEvents.createdByUserId,
          groupId: groups.id, groupName: groups.name, institution: organizations.name,
        }).from(groupEvents)
          .innerJoin(groups, eq(groups.id, groupEvents.groupId))
          .innerJoin(organizations, and(eq(organizations.id, groupEvents.organizationId), eq(organizations.status, 'ACTIVE')))
          .innerJoin(users, and(eq(users.id, groupEvents.createdByUserId), eq(users.isActive, true), ))
          .where(and(eq(groupEvents.status, 'ACTIVE'), visibleGroups, sql`${groupEvents.endsAt} > ${new Date()}`,
            q.length >= 2 ? sql`(${groupEvents.title} ILIKE ${'%' + q + '%'} OR ${groupEvents.description} ILIKE ${'%' + q + '%'} OR ${groups.name} ILIKE ${'%' + q + '%'})` : sql`true`))
          .orderBy(groupEvents.startsAt).limit(12);
        events = events.filter(event => !blocked.has(event.createdByUserId)).map(({createdByUserId, ...event}) => event);
      }
      if (kind === 'ALL') {
        const candidates = await db.select({
          id: posts.id, content: posts.content, mediaType: posts.mediaType, createdAt: posts.createdAt,
          authorId: users.id, authorName: users.fullName, institution: organizations.name,
        }).from(posts)
          .innerJoin(users, and(eq(users.id, posts.authorId), eq(users.isActive, true)))
          .innerJoin(organizations, and(eq(organizations.id, users.organizationId), eq(organizations.status, 'ACTIVE')))
          .where(and(eq(posts.status, 'ACTIVE'), isNull(posts.groupId)))
          .orderBy(desc(posts.createdAt), desc(posts.id)).limit(80);
        const candidateIds = candidates.filter(item => !blocked.has(item.authorId)).map(item => item.id);
        const engagement = candidateIds.length ? await db.select({ postId: reactions.postId, total: count() })
          .from(reactions).where(inArray(reactions.postId, candidateIds)).groupBy(reactions.postId) : [];
        const score = new Map<string, number>(engagement.map(x => [x.postId, Number(x.total) || 0] as [string, number]));
        recommended = candidates.filter(item => !blocked.has(item.authorId))
          .sort((a, b) => (score.get(b.id) || 0) - (score.get(a.id) || 0)
            || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 8);
      }
    }
    return res.json({ items, hashtags, recommended, people, communities, schools, events, hasMore, nextCursor });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_DISCOVER');
  }
});

apiRouter.get('/social/studio/draft', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !actor.organizationId || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    }
    const [draft] = await db.select({
      content: campusLinkStudioDrafts.content,
      updatedAt: campusLinkStudioDrafts.updatedAt,
    }).from(campusLinkStudioDrafts).where(and(
      eq(campusLinkStudioDrafts.ownerId, actor.id),
      eq(campusLinkStudioDrafts.organizationId, actor.organizationId),
    )).limit(1);
    return res.json(draft || { content: '', updatedAt: null });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_STUDIO_DRAFT_GET');
  }
});

apiRouter.put('/social/studio/draft', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !actor.organizationId || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    }
    const content = typeof req.body?.content === 'string' ? req.body.content : null;
    if (content === null || content.length > 100000) {
      return res.status(400).json({ error: 'Le brouillon est invalide ou dépasse la limite autorisée.' });
    }
    if (!content.trim()) {
      await db.delete(campusLinkStudioDrafts).where(and(
        eq(campusLinkStudioDrafts.ownerId, actor.id),
        eq(campusLinkStudioDrafts.organizationId, actor.organizationId),
      ));
      return res.json({ saved: true, deleted: true });
    }
    const now = new Date();
    await db.insert(campusLinkStudioDrafts).values({
      id: 'cldraft_' + crypto.randomUUID(),
      organizationId: actor.organizationId,
      ownerId: actor.id,
      content,
      createdAt: now,
      updatedAt: now,
    }).onConflictDoUpdate({
      target: campusLinkStudioDrafts.ownerId,
      set: { content, organizationId: actor.organizationId, updatedAt: now },
    });
    return res.json({ saved: true, updatedAt: now });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_STUDIO_DRAFT_SAVE');
  }
});

apiRouter.delete('/social/studio/draft', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !actor.organizationId || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    }
    await db.delete(campusLinkStudioDrafts).where(and(
      eq(campusLinkStudioDrafts.ownerId, actor.id),
      eq(campusLinkStudioDrafts.organizationId, actor.organizationId),
    ));
    return res.json({ deleted: true });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_STUDIO_DRAFT_DELETE');
  }
});

// CampusLink Studio saved drafts: every operation is scoped to the authenticated member and school.
apiRouter.get('/social/studio/drafts', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !actor.organizationId || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    }
    const items = await db.select({
      id: campusLinkStudioSavedDrafts.id,
      title: campusLinkStudioSavedDrafts.title,
      content: campusLinkStudioSavedDrafts.content,
      mediaKind: campusLinkStudioSavedDrafts.mediaKind,
      createdAt: campusLinkStudioSavedDrafts.createdAt,
      updatedAt: campusLinkStudioSavedDrafts.updatedAt,
    }).from(campusLinkStudioSavedDrafts).where(and(
      eq(campusLinkStudioSavedDrafts.ownerId, actor.id),
      eq(campusLinkStudioSavedDrafts.organizationId, actor.organizationId),
    )).orderBy(desc(campusLinkStudioSavedDrafts.updatedAt)).limit(30);
    return res.json({ items, limit: 30 });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_STUDIO_DRAFTS_LIST');
  }
});

apiRouter.post('/social/studio/drafts', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !actor.organizationId || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    }
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 80) : '';
    const content = typeof req.body?.content === 'string' ? req.body.content : null;
    const mediaKind = typeof req.body?.mediaKind === 'string' ? req.body.mediaKind : 'TEXT';
    if (title.length < 1 || content === null || content.length > 100000 || !['TEXT', 'PHOTO', 'VIDEO'].includes(mediaKind)) {
      return res.status(400).json({ error: 'Titre, contenu ou type de brouillon invalide.' });
    }
    const existing = await db.select({ id: campusLinkStudioSavedDrafts.id }).from(campusLinkStudioSavedDrafts)
      .where(and(eq(campusLinkStudioSavedDrafts.ownerId, actor.id), eq(campusLinkStudioSavedDrafts.organizationId, actor.organizationId)));
    if (existing.length >= 30) return res.status(409).json({ error: 'La bibliothèque Studio est limitée à 30 brouillons.' });
    const now = new Date();
    const id = 'clsdraft_' + crypto.randomUUID();
    const [created] = await db.insert(campusLinkStudioSavedDrafts).values({
      id, organizationId: actor.organizationId, ownerId: actor.id, title, content, mediaKind,
      createdAt: now, updatedAt: now,
    }).returning({
      id: campusLinkStudioSavedDrafts.id, title: campusLinkStudioSavedDrafts.title,
      content: campusLinkStudioSavedDrafts.content, mediaKind: campusLinkStudioSavedDrafts.mediaKind,
      createdAt: campusLinkStudioSavedDrafts.createdAt, updatedAt: campusLinkStudioSavedDrafts.updatedAt,
    });
    return res.status(201).json(created);
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_STUDIO_DRAFT_CREATE');
  }
});

apiRouter.patch('/social/studio/drafts/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !actor.organizationId || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    }
    const patch: Record<string, any> = { updatedAt: new Date() };
    if (typeof req.body?.title === 'string') {
      const title = req.body.title.trim().slice(0, 80);
      if (!title) return res.status(400).json({ error: 'Le titre ne peut pas être vide.' });
      patch.title = title;
    }
    if (typeof req.body?.content === 'string') {
      if (req.body.content.length > 100000) return res.status(400).json({ error: 'Le contenu dépasse la limite autorisée.' });
      patch.content = req.body.content;
    }
    if (typeof req.body?.mediaKind === 'string') {
      if (!['TEXT', 'PHOTO', 'VIDEO'].includes(req.body.mediaKind)) return res.status(400).json({ error: 'Type de brouillon invalide.' });
      patch.mediaKind = req.body.mediaKind;
    }
    if (Object.keys(patch).length === 1) return res.status(400).json({ error: 'Aucune modification valide fournie.' });
    const [updated] = await db.update(campusLinkStudioSavedDrafts).set(patch).where(and(
      eq(campusLinkStudioSavedDrafts.id, req.params.id),
      eq(campusLinkStudioSavedDrafts.ownerId, actor.id),
      eq(campusLinkStudioSavedDrafts.organizationId, actor.organizationId),
    )).returning({
      id: campusLinkStudioSavedDrafts.id, title: campusLinkStudioSavedDrafts.title,
      content: campusLinkStudioSavedDrafts.content, mediaKind: campusLinkStudioSavedDrafts.mediaKind,
      createdAt: campusLinkStudioSavedDrafts.createdAt, updatedAt: campusLinkStudioSavedDrafts.updatedAt,
    });
    if (!updated) return res.status(404).json({ error: 'Brouillon introuvable.' });
    return res.json(updated);
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_STUDIO_DRAFT_UPDATE');
  }
});

apiRouter.delete('/social/studio/drafts/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !actor.organizationId || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    }
    const [deleted] = await db.delete(campusLinkStudioSavedDrafts).where(and(
      eq(campusLinkStudioSavedDrafts.id, req.params.id),
      eq(campusLinkStudioSavedDrafts.ownerId, actor.id),
      eq(campusLinkStudioSavedDrafts.organizationId, actor.organizationId),
    )).returning({ id: campusLinkStudioSavedDrafts.id });
    if (!deleted) return res.status(404).json({ error: 'Brouillon introuvable.' });
    return res.json({ deleted: true });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_STUDIO_DRAFT_DELETE_SAVED');
  }
});

// CampusLink notification preferences are private to the authenticated member and institution.
const CAMPUSLINK_NOTIFICATION_TYPES = ['SOCIAL_EVENT', 'SOCIAL_EVENT_RSVP', 'SOCIAL_FOLLOW', 'CAMPUSLINK_GROUP_INVITATION', 'CAMPUSLINK_STORY_REPLY'] as const;

apiRouter.get('/social/notifications/preferences', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !actor.organizationId || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    }
    const [preference] = await db.select({ mutedTypes: campusLinkNotificationPreferences.mutedTypes })
      .from(campusLinkNotificationPreferences)
      .where(and(
        eq(campusLinkNotificationPreferences.userId, actor.id),
        eq(campusLinkNotificationPreferences.organizationId, actor.organizationId),
      )).limit(1);
    let mutedTypes: string[] = [];
    try {
      const parsed = JSON.parse(preference?.mutedTypes || '[]');
      if (Array.isArray(parsed)) mutedTypes = parsed.filter((type): type is string =>
        typeof type === 'string' && (CAMPUSLINK_NOTIFICATION_TYPES as readonly string[]).includes(type));
    } catch { /* Invalid legacy preference data falls back to all notifications enabled. */ }
    return res.json({ mutedTypes });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_NOTIFICATION_PREFERENCES_GET');
  }
});

apiRouter.patch('/social/notifications/preferences', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !actor.organizationId || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    }
    const requested = req.body?.mutedTypes;
    if (!Array.isArray(requested) || requested.length > CAMPUSLINK_NOTIFICATION_TYPES.length ||
        requested.some((type: unknown) => typeof type !== 'string' ||
          !(CAMPUSLINK_NOTIFICATION_TYPES as readonly string[]).includes(type))) {
      return res.status(400).json({ error: 'Préférences de notification invalides.' });
    }
    const mutedTypes = [...new Set(requested as string[])];
    const now = new Date();
    await db.insert(campusLinkNotificationPreferences).values({
      id: 'clnp_' + crypto.randomUUID(),
      organizationId: actor.organizationId,
      userId: actor.id,
      mutedTypes: JSON.stringify(mutedTypes),
      updatedAt: now,
    }).onConflictDoUpdate({
      target: [campusLinkNotificationPreferences.organizationId, campusLinkNotificationPreferences.userId],
      set: { mutedTypes: JSON.stringify(mutedTypes), updatedAt: now },
    });
    return res.json({ mutedTypes });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_NOTIFICATION_PREFERENCES_UPDATE');
  }
});

apiRouter.get('/social/notifications', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.user!.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(req.user!.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs des établissements.' });
    }
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : '';
    const [preference] = await db.select({ mutedTypes: campusLinkNotificationPreferences.mutedTypes })
      .from(campusLinkNotificationPreferences)
      .where(and(
        eq(campusLinkNotificationPreferences.userId, req.user!.id),
        eq(campusLinkNotificationPreferences.organizationId, req.user!.organizationId!),
      )).limit(1);
    let mutedTypes: string[] = [];
    try {
      const parsed = JSON.parse(preference?.mutedTypes || '[]');
      if (Array.isArray(parsed)) mutedTypes = parsed.filter((type): type is string =>
        typeof type === 'string' && (CAMPUSLINK_NOTIFICATION_TYPES as readonly string[]).includes(type));
    } catch { /* Keep notifications visible if preference data is malformed. */ }
    const conditions: any[] = [eq(notifications.userId, req.user!.id), eq(notifications.organizationId, req.user!.organizationId!)];
    if (mutedTypes.length) conditions.push(notInArray(notifications.type, mutedTypes));
    if (cursor) {
      const separator = cursor.indexOf('|');
      const cursorDate = separator > 0 ? new Date(cursor.slice(0, separator)) : new Date(NaN);
      const cursorId = separator > 0 ? cursor.slice(separator + 1) : '';
      if (!Number.isFinite(cursorDate.getTime()) || !cursorId || cursorId.length > 128) {
        return res.status(400).json({ error: 'Curseur de notifications invalide.' });
      }
      conditions.push(or(
        lt(notifications.createdAt, cursorDate),
        and(eq(notifications.createdAt, cursorDate), lt(notifications.id, cursorId)),
      ));
    }
    const rows = await db.select({
      id: notifications.id, type: notifications.type, title: notifications.title,
      body: notifications.body, link: notifications.link, isRead: notifications.isRead,
      createdAt: notifications.createdAt,
    }).from(notifications)
      .where(and(...conditions))
      .orderBy(desc(notifications.createdAt), desc(notifications.id)).limit(limit + 1);
    const items = rows.slice(0, limit);
    const last = items[items.length - 1];
    return res.json({
      items,
      nextCursor: rows.length > limit && last
        ? `${new Date(last.createdAt).toISOString()}|${last.id}`
        : null,
    });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_NOTIFICATIONS');
  }
});

apiRouter.get('/social/notifications/unread-count', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !actor.organizationId || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    }
    const [preference] = await db.select({ mutedTypes: campusLinkNotificationPreferences.mutedTypes })
      .from(campusLinkNotificationPreferences)
      .where(and(
        eq(campusLinkNotificationPreferences.userId, actor.id),
        eq(campusLinkNotificationPreferences.organizationId, actor.organizationId),
      )).limit(1);
    let mutedTypes: string[] = [];
    try {
      const parsed = JSON.parse(preference?.mutedTypes || '[]');
      if (Array.isArray(parsed)) mutedTypes = parsed.filter((type): type is string =>
        typeof type === 'string' && (CAMPUSLINK_NOTIFICATION_TYPES as readonly string[]).includes(type));
    } catch { /* Count all notifications when preference data is malformed. */ }
    const countConditions: any[] = [
      eq(notifications.userId, actor.id),
      eq(notifications.organizationId, actor.organizationId),
      eq(notifications.isRead, false),
    ];
    if (mutedTypes.length) countConditions.push(notInArray(notifications.type, mutedTypes));
    const [result] = await db.select({ value: count() }).from(notifications).where(and(...countConditions));
    return res.json({ unreadCount: Number(result?.value || 0) });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_NOTIFICATIONS_UNREAD_COUNT');
  }
});

apiRouter.patch('/social/notifications/read-all', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.user!.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(req.user!.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs des établissements.' });
    }
    const updated = await db.update(notifications).set({ isRead: true })
      .where(and(eq(notifications.userId, req.user!.id), eq(notifications.organizationId, req.user!.organizationId!), eq(notifications.isRead, false)))
      .returning({ id: notifications.id });
    return res.json({ updatedCount: updated.length });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_NOTIFICATIONS_READ_ALL');
  }
});

apiRouter.patch('/social/notifications/:id/read', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.user!.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(req.user!.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs des établissements.' });
    }
    const updated = await db.update(notifications).set({ isRead: true })
      .where(and(eq(notifications.id, req.params.id), eq(notifications.userId, req.user!.id), eq(notifications.organizationId, req.user!.organizationId!)))
      .returning({ id: notifications.id });
    if (!updated.length) return res.status(404).json({ error: 'Notification introuvable.' });
    return res.json({ isRead: true });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_NOTIFICATION_READ');
  }
});

 
// CampusLink people directory and social graph. Active school members only.
apiRouter.get('/social/people', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.user!.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(req.user!.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs des établissements.' });
    }
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    if (q.length === 1) return res.status(400).json({ error: 'Saisissez au moins deux caractères pour rechercher.' });
    const conditions = [eq(users.isActive, true), sql`${users.id} <> ${req.user!.id}`];
    if (q.length >= 2) conditions.push(sql`(${users.fullName} ILIKE ${'%' + q + '%'} OR ${organizations.name} ILIKE ${'%' + q + '%'})`);
    const people = await db.select({
      id: users.id, name: users.fullName, role: users.role,
      avatarUrl: users.avatarUrl, bio: users.bio, institution: organizations.name,
    }).from(users)
      .innerJoin(organizations, and(eq(organizations.id, users.organizationId), eq(organizations.status, 'ACTIVE')))
      .where(and(...conditions)).orderBy(users.fullName).limit(25);
    const blockedRows = await db.select({ blockerId: socialBlocks.blockerId, blockedId: socialBlocks.blockedId }).from(socialBlocks)
      .where(or(eq(socialBlocks.blockerId, req.user!.id), eq(socialBlocks.blockedId, req.user!.id)));
    const blockedIds = new Set(blockedRows.map(row => row.blockerId === req.user!.id ? row.blockedId : row.blockerId));
    const result = await Promise.all(people.filter(person => !blockedIds.has(person.id)).map(async person => {
      const [following, followers, mine] = await Promise.all([
        db.select({ id: follows.id }).from(follows).where(eq(follows.followerId, person.id)),
        db.select({ id: follows.id }).from(follows).where(eq(follows.followingId, person.id)),
        db.select({ id: follows.id }).from(follows).where(and(eq(follows.followerId, req.user!.id), eq(follows.followingId, person.id))).limit(1),
      ]);
      return { ...person, followingCount: following.length, followerCount: followers.length, isFollowing: mine.length > 0 };
    }));
    return res.json(result);
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_PEOPLE_DIRECTORY');
  }
});

apiRouter.post('/social/users/:id/follow', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs des établissements.' });
    }
    const targetId = req.params.id;
    if (!targetId || targetId === actor.id) return res.status(400).json({ error: 'Vous ne pouvez pas vous suivre vous-même.' });
    const target = await requireActiveCampusLinkMember(targetId);
    if (!target?.organizationId) return res.status(404).json({ error: 'Membre actif introuvable.' });
    if (await isCampusLinkBlocked(actor.id, targetId)) return res.status(403).json({ error: 'Cette interaction n’est pas disponible.' });
    const created = await db.transaction(async tx => {
      const inserted = await tx.insert(follows).values({
        id: 'flw_' + crypto.randomUUID(), organizationId: actor.organizationId!,
        followerId: actor.id, followingId: targetId,
      }).onConflictDoNothing().returning({ id: follows.id });
      if (inserted.length) {
        await tx.insert(notifications).values({
          id: 'ntf_' + crypto.randomUUID(), organizationId: target.organizationId!,
          userId: targetId, type: 'SOCIAL_FOLLOW', title: 'Nouvel abonné',
          body: actor.fullName + ' suit maintenant votre profil CampusLink.',
          link: '/campuslink?section=PROFILE',
        });
      }
      return inserted.length > 0;
    });
    return res.status(created ? 201 : 200).json({ following: true, created });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_FOLLOW');
  }
});

apiRouter.delete('/social/users/:id/follow', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(actor.id)) {
      return res.status(403).json({ error: 'Accès réservé aux membres actifs des établissements.' });
    }
    const targetId = req.params.id;
    if (!targetId || targetId === actor.id) return res.status(400).json({ error: 'Action impossible sur ce profil.' });
    await db.delete(follows).where(and(eq(follows.followerId, actor.id), eq(follows.followingId, targetId)));
    return res.json({ following: false });
  } catch (err: any) {
    return sendError(res, err, req, 'CAMPUSLINK_UNFOLLOW');
  }
});


apiRouter.get('/social/messages/members', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.user!.scope !== 'SCHOOL' || !await requireActiveCampusLinkMember(req.user!.id)) return res.status(403).json({ error: 'Accès réservé aux membres actifs de CampusLink.' });
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    if (q.length < 2) return res.json([]);
    const matches = await db.select({id:users.id,name:users.fullName,role:users.role,institution:organizations.name,publicKeyE2ee:users.publicKeyE2ee})
      .from(users).innerJoin(organizations,and(eq(organizations.id,users.organizationId),eq(organizations.status,'ACTIVE')))
      .where(and(eq(users.isActive,true),sql`${users.id} <> ${req.user!.id}`,sql`(${users.fullName} ILIKE ${'%' + q + '%'} OR ${organizations.name} ILIKE ${'%' + q + '%'})`))
      .orderBy(users.fullName).limit(30);
    const blockedRows=await db.select({blockerId:socialBlocks.blockerId,blockedId:socialBlocks.blockedId}).from(socialBlocks)
      .where(or(eq(socialBlocks.blockerId,req.user!.id),eq(socialBlocks.blockedId,req.user!.id)));
    const blockedIds=new Set(blockedRows.map(row=>row.blockerId===req.user!.id?row.blockedId:row.blockerId));
    return res.json(matches.filter(member=>!blockedIds.has(member.id)));
  } catch(err:any){return sendError(res,err,req,'CAMPUSLINK_MEMBER_SEARCH');}
});

apiRouter.get('/social/messages/conversations', requireAuth, async (req: AuthenticatedRequest,res: Response)=>{
  try{
    if(req.user!.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(req.user!.id)) return res.status(403).json({error:'Accès réservé aux membres actifs de CampusLink.'});
    const memberships=await db.select({conversationId:socialConversationMembers.conversationId,lastReadAt:socialConversationMembers.lastReadAt,joinedAt:socialConversationMembers.joinedAt})
      .from(socialConversationMembers).innerJoin(socialConversations,eq(socialConversations.id,socialConversationMembers.conversationId))
      .where(and(eq(socialConversationMembers.userId,req.user!.id),isNull(socialConversationMembers.leftAt)))
      .orderBy(desc(socialConversations.updatedAt)).limit(100);
    const result=await Promise.all(memberships.map(async membership=>{
      const [conversation]=await db.select({type:socialConversations.conversationType,title:socialConversations.title})
        .from(socialConversations).where(eq(socialConversations.id,membership.conversationId)).limit(1);
      const people=await db.select({id:users.id,fullName:users.fullName,avatarUrl:users.avatarUrl,role:users.role,organizationName:organizations.name,publicKeyE2ee:users.publicKeyE2ee,memberRole:socialConversationMembers.role})
        .from(socialConversationMembers).innerJoin(users,and(eq(users.id,socialConversationMembers.userId),eq(users.isActive,true)))
        .innerJoin(organizations,and(eq(organizations.id,users.organizationId),eq(organizations.status,'ACTIVE')))
        .where(and(eq(socialConversationMembers.conversationId,membership.conversationId),isNull(socialConversationMembers.leftAt)));
      const others=people.filter(person=>person.id!==req.user!.id);
      const [lastMessage]=await db.select({createdAt:socialMessages.createdAt}).from(socialMessages).where(and(eq(socialMessages.conversationId,membership.conversationId),sql`${socialMessages.createdAt} >= ${membership.joinedAt}`)).orderBy(desc(socialMessages.createdAt)).limit(1);
      const [unread]=await db.select({count:count()}).from(socialMessages).where(and(eq(socialMessages.conversationId,membership.conversationId),sql`${socialMessages.senderId} <> ${req.user!.id}`,and(sql`${socialMessages.createdAt} >= ${membership.joinedAt}`,membership.lastReadAt?gt(socialMessages.createdAt,membership.lastReadAt):sql`TRUE`)));
      const blocked=conversation?.type==='DIRECT'&&others.length===1?await isCampusLinkBlocked(req.user!.id,others[0].id):false;
      if(blocked)return null;
      return {id:membership.conversationId,type:conversation?.type||'DIRECT',title:conversation?.title||'',participant:others[0]||null,participants:people.map(p=>({id:p.id,fullName:p.fullName,role:p.role,organizationName:p.organizationName,memberRole:p.memberRole})),memberCount:people.length,lastMessageAt:lastMessage?.createdAt||null,unreadCount:Number(unread?.count||0)};
    }));
    return res.json(result.filter(Boolean));
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_CONVERSATION_LIST');}
});

apiRouter.post('/social/messages/conversations', requireAuth, async (req: AuthenticatedRequest,res: Response)=>{
  try{
    const actor=req.user!;
    if(actor.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(actor.id))return res.status(403).json({error:'Accès réservé aux membres actifs de CampusLink.'});
    const type=req.body?.type==='GROUP'?'GROUP':'DIRECT';
    if(type==='DIRECT'){
      const targetId=typeof req.body?.userId==='string'?req.body.userId.trim():'';
      if(!targetId||targetId===actor.id)return res.status(400).json({error:'Destinataire invalide.'});
      const target=await requireActiveCampusLinkMember(targetId);
      if(!target)return res.status(404).json({error:'Ce membre est introuvable ou inactif.'});
      if(await isCampusLinkBlocked(actor.id,targetId))return res.status(403).json({error:'La messagerie entre ces membres est indisponible.'});
      const [keys]=await db.select({own:users.publicKeyE2ee}).from(users).where(eq(users.id,actor.id)).limit(1);
      const [peer]=await db.select({key:users.publicKeyE2ee}).from(users).where(eq(users.id,targetId)).limit(1);
      if(!keys?.own||!peer?.key)return res.status(409).json({error:'Les deux membres doivent configurer leur chiffrement avant de démarrer une conversation.'});
      const directKey=[actor.id,targetId].sort().join(':');
      const newId='scv_'+crypto.randomUUID();
      await db.transaction(async tx=>{
        await tx.insert(socialConversations).values({id:newId,directKey,conversationType:'DIRECT',createdByUserId:actor.id}).onConflictDoNothing({target:socialConversations.directKey});
        const [conv]=await tx.select({id:socialConversations.id}).from(socialConversations).where(eq(socialConversations.directKey,directKey)).limit(1);
        if(!conv)throw new Error('Impossible de créer la conversation.');
        for(const memberId of [actor.id,targetId])await tx.insert(socialConversationMembers).values({id:'scm_'+crypto.randomUUID(),conversationId:conv.id,userId:memberId,role:memberId===actor.id?'OWNER':'MEMBER'}).onConflictDoNothing();
      });
      const [conv]=await db.select({id:socialConversations.id}).from(socialConversations).where(eq(socialConversations.directKey,directKey)).limit(1);
      return res.status(201).json({id:conv.id,type:'DIRECT'});
    }
    const title=typeof req.body?.title==='string'?req.body.title.trim().slice(0,80):'';
    const rawIds=Array.isArray(req.body?.memberIds)?req.body.memberIds:[];
    const memberIds=[...new Set(rawIds.filter((id:any)=>typeof id==='string'&&id!==actor.id))] as string[];
    if(title.length<3||title.length>80||memberIds.length<2||memberIds.length>19)return res.status(400).json({error:'Un groupe doit avoir un nom et au moins deux autres membres (20 participants maximum).'});
    const allIds=[actor.id,...memberIds];
    const active=await db.select({id:users.id,publicKeyE2ee:users.publicKeyE2ee}).from(users).innerJoin(organizations,and(eq(organizations.id,users.organizationId),eq(organizations.status,'ACTIVE'))).where(and(inArray(users.id,allIds),eq(users.isActive,true)));
    if(active.length!==allIds.length)return res.status(400).json({error:'Un ou plusieurs membres ne sont plus actifs.'});
    if(active.some(member=>!member.publicKeyE2ee))return res.status(409).json({error:'Tous les membres doivent configurer leur clé de chiffrement avant leur ajout au groupe.'});
    for(let i=0;i<allIds.length;i++)for(let j=i+1;j<allIds.length;j++)if(await isCampusLinkBlocked(allIds[i],allIds[j]))return res.status(403).json({error:'Ce groupe ne peut pas réunir des membres ayant bloqué la messagerie entre eux.'});
    const id='scv_'+crypto.randomUUID(),directKey='group:'+crypto.randomUUID();
    await db.transaction(async tx=>{
      await tx.insert(socialConversations).values({id,directKey,conversationType:'GROUP',title,createdByUserId:actor.id});
      for(const memberId of allIds)await tx.insert(socialConversationMembers).values({id:'scm_'+crypto.randomUUID(),conversationId:id,userId:memberId,role:memberId===actor.id?'OWNER':'MEMBER'});
    });
    return res.status(201).json({id,type:'GROUP'});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_CONVERSATION_CREATE');}
});

apiRouter.get('/social/messages/conversations/:id/members', requireAuth, async(req:AuthenticatedRequest,res:Response)=>{
  try{
    if(!await requireActiveCampusLinkMember(req.user!.id))return res.status(403).json({error:'Accès réservé aux membres actifs.'});
    const [mine]=await db.select({id:socialConversationMembers.id}).from(socialConversationMembers).where(and(eq(socialConversationMembers.conversationId,req.params.id),eq(socialConversationMembers.userId,req.user!.id),isNull(socialConversationMembers.leftAt))).limit(1);
    if(!mine)return res.status(404).json({error:'Conversation introuvable.'});
    const [conversation]=await db.select({type:socialConversations.conversationType}).from(socialConversations).where(eq(socialConversations.id,req.params.id)).limit(1);
    if(conversation?.type==='DIRECT'){const peers=await db.select({userId:socialConversationMembers.userId}).from(socialConversationMembers).where(and(eq(socialConversationMembers.conversationId,req.params.id),isNull(socialConversationMembers.leftAt)));const peer=peers.find(x=>x.userId!==req.user!.id);if(!peer||await isCampusLinkBlocked(req.user!.id,peer.userId))return res.status(404).json({error:'Conversation introuvable.'});}
    const rows=await db.select({id:users.id,name:users.fullName,role:users.role,organization:organizations.name,publicKeyE2ee:users.publicKeyE2ee,memberRole:socialConversationMembers.role,joinedAt:socialConversationMembers.joinedAt})
      .from(socialConversationMembers).innerJoin(users,and(eq(users.id,socialConversationMembers.userId),eq(users.isActive,true))).innerJoin(organizations,and(eq(organizations.id,users.organizationId),eq(organizations.status,'ACTIVE')))
      .where(and(eq(socialConversationMembers.conversationId,req.params.id),isNull(socialConversationMembers.leftAt))).orderBy(asc(socialConversationMembers.joinedAt));
    return res.json(rows);
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_CONVERSATION_MEMBERS');}
});

apiRouter.post('/social/messages/conversations/:id/members', requireAuth, async(req:AuthenticatedRequest,res:Response)=>{
  try{
    if(!await requireActiveCampusLinkMember(req.user!.id))return res.status(403).json({error:'Accès réservé aux membres actifs.'});
    const [conv]=await db.select({type:socialConversations.conversationType}).from(socialConversations).where(eq(socialConversations.id,req.params.id)).limit(1);
    const [mine]=await db.select({role:socialConversationMembers.role}).from(socialConversationMembers).where(and(eq(socialConversationMembers.conversationId,req.params.id),eq(socialConversationMembers.userId,req.user!.id),isNull(socialConversationMembers.leftAt))).limit(1);
    if(!conv||conv.type!=='GROUP'||!mine||!['OWNER','ADMIN'].includes(mine.role))return res.status(403).json({error:'Seul un responsable du groupe peut ajouter des membres.'});
    const ids=Array.isArray(req.body?.memberIds)?[...new Set(req.body.memberIds.filter((x:any)=>typeof x==='string'))] as string[]:[];
    if(!ids.length||ids.length>19)return res.status(400).json({error:'Sélection de membres invalide.'});
    const existing=await db.select({userId:socialConversationMembers.userId}).from(socialConversationMembers).where(and(eq(socialConversationMembers.conversationId,req.params.id),isNull(socialConversationMembers.leftAt)));
    const existingIds=new Set<string>(existing.map(x=>x.userId));
    const addIds=ids.filter(id=>!existingIds.has(id));
    if(!addIds.length)return res.json({added:0});
    if(existing.length+addIds.length>20)return res.status(400).json({error:'La conversation est limitée à 20 participants.'});
    const active=await db.select({id:users.id,publicKeyE2ee:users.publicKeyE2ee}).from(users).innerJoin(organizations,and(eq(organizations.id,users.organizationId),eq(organizations.status,'ACTIVE'))).where(and(inArray(users.id,addIds),eq(users.isActive,true)));
    if(active.length!==addIds.length||active.some(x=>!x.publicKeyE2ee))return res.status(409).json({error:'Chaque membre ajouté doit être actif et avoir configuré son chiffrement.'});
    const allMemberIds=[...existingIds,...addIds];for(let i=0;i<allMemberIds.length;i++)for(let j=i+1;j<allMemberIds.length;j++)if(await isCampusLinkBlocked(allMemberIds[i],allMemberIds[j]))return res.status(403).json({error:'Un blocage empêche de réunir ces membres.'});
    await db.transaction(async tx=>{for(const memberId of addIds)await tx.insert(socialConversationMembers).values({id:'scm_'+crypto.randomUUID(),conversationId:req.params.id,userId:memberId,role:'MEMBER'}).onConflictDoUpdate({target:[socialConversationMembers.conversationId,socialConversationMembers.userId],set:{leftAt:null,joinedAt:new Date(),role:'MEMBER'}});await tx.update(socialConversations).set({updatedAt:new Date()}).where(eq(socialConversations.id,req.params.id));});
    return res.status(201).json({added:addIds.length});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_CONVERSATION_ADD_MEMBERS');}
});

apiRouter.delete('/social/messages/conversations/:id/members/me', requireAuth, async(req:AuthenticatedRequest,res:Response)=>{
  try{
    if(!await requireActiveCampusLinkMember(req.user!.id))return res.status(403).json({error:'Accès réservé aux membres actifs.'});
    const [mine]=await db.select({id:socialConversationMembers.id,role:socialConversationMembers.role}).from(socialConversationMembers).where(and(eq(socialConversationMembers.conversationId,req.params.id),eq(socialConversationMembers.userId,req.user!.id),isNull(socialConversationMembers.leftAt))).limit(1);
    if(!mine)return res.status(404).json({error:'Conversation introuvable.'});
    const [conv]=await db.select({type:socialConversations.conversationType}).from(socialConversations).where(eq(socialConversations.id,req.params.id)).limit(1);
    if(conv?.type!=='GROUP')return res.status(400).json({error:'Une conversation privée ne peut pas être quittée de cette manière.'});
    if(mine.role==='OWNER'){
      const [successor]=await db.select({id:socialConversationMembers.id}).from(socialConversationMembers).where(and(eq(socialConversationMembers.conversationId,req.params.id),isNull(socialConversationMembers.leftAt),sql`${socialConversationMembers.userId} <> ${req.user!.id}`)).orderBy(asc(socialConversationMembers.joinedAt)).limit(1);
      if(!successor)return res.status(409).json({error:'Ajoutez au moins un autre membre avant de quitter le groupe en tant que propriétaire.'});
    }
    await db.transaction(async tx=>{
      await tx.update(socialConversationMembers).set({leftAt:new Date()}).where(eq(socialConversationMembers.id,mine.id));
      if(mine.role==='OWNER'){const [next]=await tx.select({id:socialConversationMembers.id}).from(socialConversationMembers).where(and(eq(socialConversationMembers.conversationId,req.params.id),isNull(socialConversationMembers.leftAt),sql`${socialConversationMembers.userId} <> ${req.user!.id}`)).orderBy(asc(socialConversationMembers.joinedAt)).limit(1);if(next)await tx.update(socialConversationMembers).set({role:'OWNER'}).where(eq(socialConversationMembers.id,next.id));}
    });
    return res.json({left:true});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_CONVERSATION_LEAVE');}
});

apiRouter.patch('/social/messages/conversations/:id/members/:userId/role', requireAuth, async(req:AuthenticatedRequest,res:Response)=>{
  try{
    if(!await requireActiveCampusLinkMember(req.user!.id))return res.status(403).json({error:'Accès réservé aux membres actifs.'});
    const role=req.body?.role;if(!['ADMIN','MEMBER'].includes(role))return res.status(400).json({error:'Rôle de conversation invalide.'});
    const [actor]=await db.select({role:socialConversationMembers.role}).from(socialConversationMembers).where(and(eq(socialConversationMembers.conversationId,req.params.id),eq(socialConversationMembers.userId,req.user!.id),isNull(socialConversationMembers.leftAt))).limit(1);
    const [target]=await db.select({id:socialConversationMembers.id,role:socialConversationMembers.role}).from(socialConversationMembers).where(and(eq(socialConversationMembers.conversationId,req.params.id),eq(socialConversationMembers.userId,req.params.userId),isNull(socialConversationMembers.leftAt))).limit(1);
    const [conversation]=await db.select({type:socialConversations.conversationType}).from(socialConversations).where(eq(socialConversations.id,req.params.id)).limit(1);
    if(!conversation||conversation.type!=='GROUP'||actor?.role!=='OWNER'||!target||target.role==='OWNER')return res.status(403).json({error:'Seul le propriétaire peut modifier les rôles des autres membres.'});
    await db.update(socialConversationMembers).set({role}).where(eq(socialConversationMembers.id,target.id));
    return res.json({userId:req.params.userId,role});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_CONVERSATION_MEMBER_ROLE');}
});

apiRouter.delete('/social/messages/conversations/:id/members/:userId', requireAuth, async(req:AuthenticatedRequest,res:Response)=>{
  try{
    if(!await requireActiveCampusLinkMember(req.user!.id))return res.status(403).json({error:'Accès réservé aux membres actifs.'});
    const [actor]=await db.select({role:socialConversationMembers.role}).from(socialConversationMembers).where(and(eq(socialConversationMembers.conversationId,req.params.id),eq(socialConversationMembers.userId,req.user!.id),isNull(socialConversationMembers.leftAt))).limit(1);
    const [target]=await db.select({id:socialConversationMembers.id,role:socialConversationMembers.role}).from(socialConversationMembers).where(and(eq(socialConversationMembers.conversationId,req.params.id),eq(socialConversationMembers.userId,req.params.userId),isNull(socialConversationMembers.leftAt))).limit(1);
    const [conversation]=await db.select({type:socialConversations.conversationType}).from(socialConversations).where(eq(socialConversations.id,req.params.id)).limit(1);
    if(!conversation||conversation.type!=='GROUP'||!actor||!['OWNER','ADMIN'].includes(actor.role)||!target)return res.status(404).json({error:'Membre ou conversation introuvable.'});
    if(target.role==='OWNER'||req.params.userId===req.user!.id)return res.status(403).json({error:'Le propriétaire ne peut pas être retiré; utilisez l’action Quitter pour transférer la propriété.'});
    await db.update(socialConversationMembers).set({leftAt:new Date()}).where(eq(socialConversationMembers.id,target.id));
    await db.update(socialConversations).set({updatedAt:new Date()}).where(eq(socialConversations.id,req.params.id));
    return res.json({removed:true});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_CONVERSATION_REMOVE_MEMBER');}
});


apiRouter.get('/social/messages/conversations/:id', requireAuth, async(req:AuthenticatedRequest,res:Response)=>{
  try{
    if(req.user!.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(req.user!.id))return res.status(403).json({error:'Accès réservé aux membres actifs de CampusLink.'});
    const [conversation]=await db.select({type:socialConversations.conversationType}).from(socialConversations).where(eq(socialConversations.id,req.params.id)).limit(1);
    const [mine]=await db.select({id:socialConversationMembers.id,joinedAt:socialConversationMembers.joinedAt}).from(socialConversationMembers).where(and(eq(socialConversationMembers.conversationId,req.params.id),eq(socialConversationMembers.userId,req.user!.id),isNull(socialConversationMembers.leftAt))).limit(1);
    if(!conversation||!mine)return res.status(404).json({error:'Conversation introuvable.'});
    const people=await db.select({id:users.id,publicKeyE2ee:users.publicKeyE2ee}).from(socialConversationMembers).innerJoin(users,and(eq(users.id,socialConversationMembers.userId),eq(users.isActive,true))).innerJoin(organizations,and(eq(organizations.id,users.organizationId),eq(organizations.status,'ACTIVE'))).where(and(eq(socialConversationMembers.conversationId,req.params.id),isNull(socialConversationMembers.leftAt)));
    if(conversation.type==='DIRECT'){const peer=people.find(x=>x.id!==req.user!.id);if(people.length!==2||!peer||await isCampusLinkBlocked(req.user!.id,peer.id))return res.status(404).json({error:'Conversation introuvable.'});}
    if(people.length<2)return res.status(404).json({error:'Conversation introuvable.'});
    const cursor=typeof req.query.cursor==='string'?req.query.cursor:'';let cursorCondition:any=undefined;
    if(cursor){const separator=cursor.indexOf('|');const date=separator>0?new Date(cursor.slice(0,separator)):new Date(NaN);const id=separator>0?cursor.slice(separator+1):'';if(!Number.isFinite(date.getTime())||!id||id.length>128)return res.status(400).json({error:'Curseur invalide.'});cursorCondition=or(lt(socialMessages.createdAt,date),and(eq(socialMessages.createdAt,date),lt(socialMessages.id,id)));}
    const filters:any[]=[eq(socialMessages.conversationId,req.params.id),sql`${socialMessages.createdAt} >= ${mine.joinedAt}`];if(cursorCondition)filters.push(cursorCondition);
    const rows=await db.select({id:socialMessages.id,senderId:socialMessages.senderId,ciphertext:socialMessages.ciphertext,iv:socialMessages.iv,senderPublicKey:socialMessages.senderPublicKey,encryptedPayloads:socialMessages.encryptedPayloads,encryptionVersion:socialMessages.encryptionVersion,createdAt:socialMessages.createdAt})
      .from(socialMessages).where(and(...filters)).orderBy(desc(socialMessages.createdAt),desc(socialMessages.id)).limit(51);
    const hasMore=rows.length>50,pageRows=rows.slice(0,50),last=pageRows[pageRows.length-1];
    await db.update(socialConversationMembers).set({lastReadAt:new Date()}).where(and(eq(socialConversationMembers.conversationId,req.params.id),eq(socialConversationMembers.userId,req.user!.id)));
    const visible=await Promise.all(pageRows.reverse().map(async row=>{let envelope:any=null;if(row.encryptedPayloads){let envelopes:any={};try{envelopes=JSON.parse(row.encryptedPayloads);}catch{}envelope=envelopes[req.user!.id]||null;if(!envelope)return null;}const attachments=await db.select({id:socialMessageAttachments.id,sizeBytes:socialMessageAttachments.sizeBytes}).from(socialMessageAttachments).where(and(eq(socialMessageAttachments.messageId,row.id),eq(socialMessageAttachments.status,'ACTIVE')));return {...row,ciphertext:envelope?.ciphertext||row.ciphertext,iv:envelope?.iv||row.iv,hasRecipientEnvelope:!!row.encryptedPayloads,encryptedPayloads:undefined,attachmentIds:attachments.map(x=>x.id)};}));
    return res.json({items:visible.filter(Boolean),nextCursor:hasMore&&last?last.createdAt.toISOString()+'|'+last.id:null});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_MESSAGE_HISTORY');}
});

apiRouter.post('/social/messages/conversations/:id/attachments', requireAuth, async(req:AuthenticatedRequest,res:Response)=>{
  try{
    if(!await requireActiveCampusLinkMember(req.user!.id))return res.status(403).json({error:'Accès réservé aux membres actifs.'});
    const [membership]=await db.select({id:socialConversationMembers.id}).from(socialConversationMembers).where(and(eq(socialConversationMembers.conversationId,req.params.id),eq(socialConversationMembers.userId,req.user!.id),isNull(socialConversationMembers.leftAt))).limit(1);
    if(!membership)return res.status(404).json({error:'Conversation introuvable.'});
    const [conversation]=await db.select({type:socialConversations.conversationType}).from(socialConversations).where(eq(socialConversations.id,req.params.id)).limit(1);
    if(conversation?.type==='DIRECT'){const peers=await db.select({userId:socialConversationMembers.userId}).from(socialConversationMembers).where(and(eq(socialConversationMembers.conversationId,req.params.id),isNull(socialConversationMembers.leftAt)));const peer=peers.find(x=>x.userId!==req.user!.id);if(!peer||await isCampusLinkBlocked(req.user!.id,peer.userId))return res.status(404).json({error:'Conversation introuvable.'});}
    const contentType=typeof req.body?.contentType==='string'?req.body.contentType:'application/octet-stream';
    const encoded=typeof req.body?.encryptedBase64==='string'?req.body.encryptedBase64:'';
    if(contentType!=='application/octet-stream'||!encoded||encoded.length>2_100_000||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))return res.status(400).json({error:'Pièce jointe chiffrée invalide ou trop volumineuse (1,5 Mo maximum).'});
    const buffer=Buffer.from(encoded,'base64');if(!buffer.length||buffer.length>1_572_864)return res.status(400).json({error:'Taille de pièce jointe invalide.'});
    const owner=await requireActiveCampusLinkMember(req.user!.id);if(!owner)return res.status(403).json({error:'Compte inactif.'});
    const stored=await uploadFile({fileName:'encrypted-'+crypto.randomUUID()+'.bin',buffer,contentType:'application/octet-stream',organizationId:owner.organizationId,category:'campuslink-messages'});
    const id='sma_'+crypto.randomUUID();
    await db.insert(socialMessageAttachments).values({id,conversationId:req.params.id,uploadedByUserId:req.user!.id,storageKey:stored.storageKey,storageType:stored.storageType,contentType:'application/octet-stream',sizeBytes:buffer.length});
    return res.status(201).json({id,sizeBytes:buffer.length});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_MESSAGE_ATTACHMENT_UPLOAD');}
});

apiRouter.delete('/social/messages/attachments/:id', requireAuth, async(req:AuthenticatedRequest,res:Response)=>{
  try{
    if(!await requireActiveCampusLinkMember(req.user!.id))return res.status(403).json({error:'Accès réservé aux membres actifs.'});
    const [attachment]=await db.select().from(socialMessageAttachments).where(and(eq(socialMessageAttachments.id,req.params.id),eq(socialMessageAttachments.uploadedByUserId,req.user!.id),eq(socialMessageAttachments.status,'ACTIVE'),isNull(socialMessageAttachments.messageId))).limit(1);
    if(!attachment)return res.status(404).json({error:'Pièce jointe temporaire introuvable.'});
    await deleteFile(attachment.storageKey);
    await db.update(socialMessageAttachments).set({status:'REMOVED'}).where(eq(socialMessageAttachments.id,attachment.id));
    return res.json({removed:true});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_MESSAGE_ATTACHMENT_REMOVE');}
});
apiRouter.get('/social/messages/attachments/:id/download', requireAuth, async(req:AuthenticatedRequest,res:Response)=>{
  try{
    if(!await requireActiveCampusLinkMember(req.user!.id))return res.status(403).json({error:'Accès réservé aux membres actifs.'});
    const [attachment]=await db.select({id:socialMessageAttachments.id,conversationId:socialMessageAttachments.conversationId,messageId:socialMessageAttachments.messageId,storageKey:socialMessageAttachments.storageKey,storageType:socialMessageAttachments.storageType,messageCreatedAt:socialMessages.createdAt,encryptedPayloads:socialMessages.encryptedPayloads,conversationType:socialConversations.conversationType})
      .from(socialMessageAttachments).innerJoin(socialMessages,eq(socialMessages.id,socialMessageAttachments.messageId))
      .innerJoin(socialConversations,eq(socialConversations.id,socialMessageAttachments.conversationId))
      .where(and(eq(socialMessageAttachments.id,req.params.id),eq(socialMessageAttachments.status,'ACTIVE'))).limit(1);
    if(!attachment||!attachment.messageId)return res.status(404).json({error:'Pièce jointe introuvable.'});
    const [membership]=await db.select({id:socialConversationMembers.id,joinedAt:socialConversationMembers.joinedAt}).from(socialConversationMembers).where(and(eq(socialConversationMembers.conversationId,attachment.conversationId),eq(socialConversationMembers.userId,req.user!.id),isNull(socialConversationMembers.leftAt))).limit(1);
    if(!membership)return res.status(404).json({error:'Pièce jointe introuvable.'});
    if(attachment.conversationType==='DIRECT'){const peers=await db.select({userId:socialConversationMembers.userId}).from(socialConversationMembers).where(and(eq(socialConversationMembers.conversationId,attachment.conversationId),isNull(socialConversationMembers.leftAt)));const peer=peers.find(x=>x.userId!==req.user!.id);if(!peer||await isCampusLinkBlocked(req.user!.id,peer.userId))return res.status(404).json({error:'Pièce jointe introuvable.'});}
    if(attachment.conversationType==='GROUP'&&attachment.messageCreatedAt<membership.joinedAt)return res.status(404).json({error:'Pièce jointe introuvable.'});
    if(attachment.encryptedPayloads){let envelopes:any={};try{envelopes=JSON.parse(attachment.encryptedPayloads);}catch{}if(!envelopes[req.user!.id])return res.status(404).json({error:'Pièce jointe introuvable.'});}
    const bytes=await readStoredFile(attachment.storageKey,attachment.storageType as 'S3'|'LOCAL');
    res.setHeader('Content-Type','application/octet-stream');res.setHeader('Content-Length',String(bytes.length));res.setHeader('Cache-Control','private, no-store');
    return res.status(200).send(bytes);
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_MESSAGE_ATTACHMENT_DOWNLOAD');}
});

apiRouter.get('/social/messages/ice-servers', requireAuth, async(req:AuthenticatedRequest,res:Response)=>{
  try{
    if(!await requireActiveCampusLinkMember(req.user!.id))return res.status(403).json({error:'Accès réservé aux membres actifs.'});
    const iceServers:any[]=[{urls:'stun:stun.l.google.com:19302'}];
    const urls=(process.env.TURN_SERVER_URI||'').split(',').map(x=>x.trim()).filter(Boolean);
    const secret=process.env.TURN_CREDENTIAL;
    if(urls.length&&secret){const expiry=Math.floor(Date.now()/1000)+3600;const username=expiry+':'+req.user!.id;const credential=crypto.createHmac('sha1',secret).update(username).digest('base64');iceServers.push({urls,username,credential});}
    return res.json({iceServers,turnConfigured:iceServers.length>1,expiresInSeconds:3600});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_ICE_SERVERS');}
});

apiRouter.post('/social/messages/conversations/:id/calls', requireAuth, async(req:AuthenticatedRequest,res:Response)=>{
  try{
    if(!await requireActiveCampusLinkMember(req.user!.id))return res.status(403).json({error:'Accès réservé aux membres actifs.'});
    const [conversation]=await db.select({type:socialConversations.conversationType}).from(socialConversations).where(eq(socialConversations.id,req.params.id)).limit(1);
    if(!conversation||conversation.type!=='DIRECT')return res.status(400).json({error:'Les appels audio/vidéo nécessitent une conversation privée individuelle.'});
    const people=await db.select({userId:socialConversationMembers.userId}).from(socialConversationMembers).innerJoin(users,and(eq(users.id,socialConversationMembers.userId),eq(users.isActive,true))).innerJoin(organizations,and(eq(organizations.id,users.organizationId),eq(organizations.status,'ACTIVE'))).where(and(eq(socialConversationMembers.conversationId,req.params.id),isNull(socialConversationMembers.leftAt)));
    if(people.length!==2||!people.some(x=>x.userId===req.user!.id))return res.status(404).json({error:'Conversation introuvable.'});
    const peer=people.find(x=>x.userId!==req.user!.id)!;if(await isCampusLinkBlocked(req.user!.id,peer.userId))return res.status(403).json({error:'Appel indisponible entre ces membres.'});
    const callType=req.body?.callType==='VIDEO'?'VIDEO':'AUDIO';
    const id=crypto.randomUUID();await db.insert(socialCalls).values({id,conversationId:req.params.id,callerId:req.user!.id,calleeId:peer.userId,callType,status:'INITIATED'});
    return res.status(201).json({id,callType,targetUserId:peer.userId});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_CALL_CREATE');}
});

apiRouter.patch('/social/messages/calls/:id/cancel', requireAuth, async(req:AuthenticatedRequest,res:Response)=>{
  try{
    if(!await requireActiveCampusLinkMember(req.user!.id))return res.status(403).json({error:'Accès réservé aux membres actifs.'});
    const [call]=await db.select({id:socialCalls.id,status:socialCalls.status}).from(socialCalls).where(and(eq(socialCalls.id,req.params.id),eq(socialCalls.callerId,req.user!.id))).limit(1);
    if(!call)return res.status(404).json({error:'Appel introuvable.'});
    if(call.status==='INITIATED')await db.update(socialCalls).set({status:'ENDED',endedAt:new Date()}).where(eq(socialCalls.id,call.id));
    return res.json({cancelled:true});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_CALL_CANCEL');}
});

apiRouter.get('/social/messages/conversations/:id/calls', requireAuth, async(req:AuthenticatedRequest,res:Response)=>{
  try{
    if(!await requireActiveCampusLinkMember(req.user!.id))return res.status(403).json({error:'Accès réservé aux membres actifs.'});
    const [membership]=await db.select({id:socialConversationMembers.id}).from(socialConversationMembers).where(and(eq(socialConversationMembers.conversationId,req.params.id),eq(socialConversationMembers.userId,req.user!.id),isNull(socialConversationMembers.leftAt))).limit(1);
    if(!membership)return res.status(404).json({error:'Conversation introuvable.'});
    const [conversation]=await db.select({type:socialConversations.conversationType}).from(socialConversations).where(eq(socialConversations.id,req.params.id)).limit(1);
    if(conversation?.type==='DIRECT'){const peers=await db.select({userId:socialConversationMembers.userId}).from(socialConversationMembers).where(and(eq(socialConversationMembers.conversationId,req.params.id),isNull(socialConversationMembers.leftAt)));const peer=peers.find(x=>x.userId!==req.user!.id);if(!peer||await isCampusLinkBlocked(req.user!.id,peer.userId))return res.status(404).json({error:'Conversation introuvable.'});}
    const rows=await db.select().from(socialCalls).where(eq(socialCalls.conversationId,req.params.id)).orderBy(desc(socialCalls.startedAt)).limit(30);
    return res.json(rows);
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_CALL_HISTORY');}
});

apiRouter.post('/social/messages/conversations/:id', requireAuth, async(req:AuthenticatedRequest,res:Response)=>{
  try{
    if(req.user!.scope!=='SCHOOL'||!await requireActiveCampusLinkMember(req.user!.id))return res.status(403).json({error:'Accès réservé aux membres actifs de CampusLink.'});
    const conversationId=req.params.id;
    const [conversation]=await db.select({type:socialConversations.conversationType}).from(socialConversations).where(eq(socialConversations.id,conversationId)).limit(1);
    const [member]=await db.select({id:socialConversationMembers.id}).from(socialConversationMembers).where(and(eq(socialConversationMembers.conversationId,conversationId),eq(socialConversationMembers.userId,req.user!.id),isNull(socialConversationMembers.leftAt))).limit(1);
    if(!conversation||!member)return res.status(404).json({error:'Conversation introuvable.'});
    const participants=await db.select({id:users.id,publicKeyE2ee:users.publicKeyE2ee}).from(socialConversationMembers).innerJoin(users,and(eq(users.id,socialConversationMembers.userId),eq(users.isActive,true))).innerJoin(organizations,and(eq(organizations.id,users.organizationId),eq(organizations.status,'ACTIVE'))).where(and(eq(socialConversationMembers.conversationId,conversationId),isNull(socialConversationMembers.leftAt)));
    if(participants.length<2||participants.length>(conversation.type==='DIRECT'?2:20))return res.status(409).json({error:'La liste des participants de cette conversation est invalide.'});
    const own=participants.find(x=>x.id===req.user!.id);if(!own?.publicKeyE2ee||req.body?.senderPublicKey!==own.publicKeyE2ee)return res.status(409).json({error:'La clé publique envoyée ne correspond pas à la clé enregistrée.'});
    const encryptedPayloads=conversation.type==='GROUP'?req.body?.encryptedPayloads:null;
    let ciphertext=typeof req.body?.ciphertext==='string'?req.body.ciphertext:'';
    let iv=typeof req.body?.iv==='string'?req.body.iv:'';
    if(conversation.type==='DIRECT'){
      if(!ciphertext||ciphertext.length>30000||!iv||iv.length>256)return res.status(400).json({error:'Charge chiffrée ou vecteur IV invalide.'});
      const peer=participants.find(x=>x.id!==req.user!.id);if(!peer||await isCampusLinkBlocked(req.user!.id,peer.id))return res.status(403).json({error:'La messagerie entre ces membres est indisponible.'});
    }else{
      if(!encryptedPayloads||typeof encryptedPayloads!=='object'||Array.isArray(encryptedPayloads))return res.status(400).json({error:'Enveloppes chiffrées du groupe manquantes.'});
      const ids=participants.map(x=>x.id);if(Object.keys(encryptedPayloads).length!==ids.length||ids.some(id=>!encryptedPayloads[id]||typeof encryptedPayloads[id].ciphertext!=='string'||encryptedPayloads[id].ciphertext.length>30000||typeof encryptedPayloads[id].iv!=='string'||encryptedPayloads[id].iv.length>256))return res.status(400).json({error:'Chaque membre doit disposer de sa propre enveloppe chiffrée.'});
      ciphertext='GROUP_ENCRYPTED';iv='GROUP_ENCRYPTED';
    }
    const envelopePayloads=conversation.type==='GROUP'?encryptedPayloads:req.body?.encryptedPayloads;
    if(conversation.type==='DIRECT'&&envelopePayloads){const ids=participants.map(x=>x.id);if(Object.keys(envelopePayloads).length!==ids.length||ids.some(id=>!envelopePayloads[id]||typeof envelopePayloads[id].ciphertext!=='string'||envelopePayloads[id].ciphertext.length>30000||typeof envelopePayloads[id].iv!=='string'||envelopePayloads[id].iv.length>256))return res.status(400).json({error:'Enveloppes chiffrées individuelles invalides.'});}
    const attachmentIds=Array.isArray(req.body?.attachmentIds)?[...new Set(req.body.attachmentIds.filter((x:any)=>typeof x==='string'))] as string[]:[];
    if(attachmentIds.length>5)return res.status(400).json({error:'Cinq pièces jointes maximum par message.'});
    if(attachmentIds.length){const rows=await db.select({id:socialMessageAttachments.id}).from(socialMessageAttachments).where(and(inArray(socialMessageAttachments.id,attachmentIds),eq(socialMessageAttachments.conversationId,conversationId),eq(socialMessageAttachments.uploadedByUserId,req.user!.id),eq(socialMessageAttachments.status,'ACTIVE'),isNull(socialMessageAttachments.messageId)));if(rows.length!==attachmentIds.length)return res.status(400).json({error:'Une pièce jointe est invalide ou déjà utilisée.'});}
    const id='smsg_'+crypto.randomUUID(),now=new Date();
    await db.transaction(async tx=>{
      await tx.insert(socialMessages).values({id,conversationId,senderId:req.user!.id,ciphertext,iv,senderPublicKey:req.body.senderPublicKey,encryptedPayloads:envelopePayloads?JSON.stringify(envelopePayloads):''});
      if(attachmentIds.length)await tx.update(socialMessageAttachments).set({messageId:id}).where(inArray(socialMessageAttachments.id,attachmentIds));
      await tx.update(socialConversations).set({updatedAt:now}).where(eq(socialConversations.id,conversationId));
    });
    return res.status(201).json({id,conversationId,senderId:req.user!.id,ciphertext,iv,senderPublicKey:req.body.senderPublicKey,createdAt:now.toISOString(),attachmentIds});
  }catch(err:any){return sendError(res,err,req,'CAMPUSLINK_MESSAGE_SEND');}
});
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

    // Filter out current user from search
    const filtered = userList.filter((u: any) => u.id !== req.user!.id);
    res.json(filtered);
  } catch (err: any) {
    return sendError(res, err, req, 'USERS_SEARCH');
  }
});

// Get User by ID (Strict Tenant & Privacy Isolation)
apiRouter.get('/users/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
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
      return res.json({
        id: targetUser.id,
        organizationId: targetUser.organizationId,
        institutionalId: targetUser.institutionalId,
        email: targetUser.email,
        role: targetUser.role,
        fullName: targetUser.fullName,
        phone: targetUser.phone,
        avatarUrl: targetUser.avatarUrl,
        bio: targetUser.bio,
        publicKeyE2ee: targetUser.publicKeyE2ee,
        isActive: targetUser.isActive,
        createdAt: targetUser.createdAt,
      });
    }

    // Safe public profile (no email, no phone, no sensitive ID)
    res.json({
      id: targetUser.id,
      fullName: targetUser.fullName,
      role: targetUser.role,
      avatarUrl: targetUser.avatarUrl,
      publicKeyE2ee: targetUser.publicKeyE2ee,
    });
  } catch (err: any) {
    return sendError(res, err, req, 'GET_USER_BY_ID');
  }
});

// Conversations (E2EE) - returns conversations with full members array (robust pagination)
const handleGetConversations = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const organizationId = req.user?.organizationId;
    if (!organizationId || req.user?.scope === 'PLATFORM') {
      return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    }
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit as string) || 30));
    const offset = (page - 1) * limit;

    const members = await db
      .select({
        conversationId: conversationMembers.conversationId,
      })
      .from(conversationMembers)
      .where(eq(conversationMembers.userId, req.user!.id));

    const convIds = members.map((m: { conversationId: string }) => m.conversationId);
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

    const [countResult, convList] = await Promise.all([
      db
        .select({ count: count() })
        .from(conversations)
        .where(and(eq(conversations.organizationId, organizationId), inArray(conversations.id, convIds))),
      db
        .select()
        .from(conversations)
        .where(and(eq(conversations.organizationId, organizationId), inArray(conversations.id, convIds)))
        .orderBy(desc(conversations.createdAt))
        .limit(limit)
        .offset(offset),
    ]);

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
          })
          .from(conversationMembers)
          .innerJoin(users, eq(users.id, conversationMembers.userId))
          .where(and(
            eq(conversationMembers.conversationId, conv.id),
            eq(users.organizationId, organizationId),
          ));

        return {
          ...conv,
          members: mems,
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

// Create or get 1-on-1 Conversation
apiRouter.post('/conversations', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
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

    // Check if direct conversation already exists between these 2 users
    const myConvs = await db
      .select({ conversationId: conversationMembers.conversationId })
      .from(conversationMembers)
      .where(eq(conversationMembers.userId, req.user!.id));

    for (const item of myConvs) {
      const otherMem = await db
        .select()
        .from(conversationMembers)
        .where(and(eq(conversationMembers.conversationId, item.conversationId), eq(conversationMembers.userId, recipientId)))
        .limit(1);

      if (otherMem.length > 0) {
        const existingConv = await db.select().from(conversations).where(and(
          eq(conversations.id, item.conversationId),
          eq(conversations.organizationId, organizationId),
        )).limit(1);
        if (existingConv.length > 0) {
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
    if (typeof attachmentUrl === 'string' && attachmentUrl.trim()) {
      const prefix = '/api/documents/';
      const suffix = '/download';
      const protectedId = attachmentUrl.startsWith(prefix) && attachmentUrl.endsWith(suffix)
        ? attachmentUrl.slice(prefix.length, -suffix.length)
        : '';
      const isProtectedId = /^[A-Za-z0-9_-]+$/.test(protectedId);
      const [attachmentDocument] = await db
        .select({ id: documents.id, studentId: documents.studentId })
        .from(documents)
        .where(and(
          eq(documents.organizationId, organizationId),
          isProtectedId ? eq(documents.id, protectedId) : eq(documents.fileUrl, attachmentUrl),
        ))
        .limit(1);
      if (!attachmentDocument) {
        return res.status(404).json({ error: 'Pièce jointe introuvable dans votre établissement.' });
      }
      const canReadAttachment = await requireDocumentAccess(req.user!, attachmentDocument.id);
      if (!canReadAttachment) {
        return res.status(403).json({ error: 'Accès refusé à cette pièce jointe.' });
      }
      safeAttachmentUrl = prefix + attachmentDocument.id + suffix;
    }

    // Resolve the conversation inside the authenticated user's tenant before checking membership.
    const [conversation] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(and(eq(conversations.id, conversationId), eq(conversations.organizationId, organizationId)))
      .limit(1);
    if (!conversation) {
      return res.status(404).json({ error: 'Conversation introuvable.' });
    }

    const [sender] = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, req.user!.id), eq(users.organizationId, organizationId)))
      .limit(1);
    if (!sender) {
      return res.status(403).json({ error: 'Compte utilisateur hors de cet établissement.' });
    }

    const [membership] = await db
      .select({ id: conversationMembers.id })
      .from(conversationMembers)
      .where(and(eq(conversationMembers.conversationId, conversationId), eq(conversationMembers.userId, req.user!.id)))
      .limit(1);
    if (!membership) {
      return res.status(403).json({ error: 'Accès non autorisé à cette conversation.' });
    }

    const id = 'msg_' + crypto.randomUUID();
    await db.insert(messages).values({
      id,
      conversationId,
      senderId: req.user!.id,
      ciphertext,
      iv,
      senderPublicKey,
      attachmentUrl: safeAttachmentUrl,
      isRead: false,
    });

    return res.status(201).json({ id, conversationId, senderId: req.user!.id, createdAt: new Date().toISOString() });
  } catch (err: any) {
    return sendError(res, err, req, 'SEND_MESSAGE');
  }
};

apiRouter.post('/messages', requireAuth, handleSendMessage);
apiRouter.post('/messaging/messages', requireAuth, handleSendMessage);
apiRouter.post('/conversations/:id/messages', requireAuth, handleSendMessage);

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
      .select({ id: conversationMembers.id })
      .from(conversationMembers)
      .where(and(eq(conversationMembers.conversationId, conversationId), eq(conversationMembers.userId, req.user!.id)))
      .limit(1);

    if (membership.length === 0) {
      return res.status(403).json({ error: 'Accès non autorisé à cette conversation.' });
    }

    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 50));
    const offset = (page - 1) * limit;

    const [countResult, msgList] = await Promise.all([
      db.select({ count: count() })
        .from(messages)
        .innerJoin(users, eq(users.id, messages.senderId))
        .where(and(eq(messages.conversationId, conversationId), eq(users.organizationId, organizationId))),
      db
        .select({
          id: messages.id,
          conversationId: messages.conversationId,
          senderId: messages.senderId,
          ciphertext: messages.ciphertext,
          iv: messages.iv,
          senderPublicKey: messages.senderPublicKey,
          attachmentUrl: messages.attachmentUrl,
          isRead: messages.isRead,
          createdAt: messages.createdAt,
        })
        .from(messages)
        .innerJoin(users, eq(users.id, messages.senderId))
        .where(and(eq(messages.conversationId, conversationId), eq(users.organizationId, organizationId)))
        .orderBy(messages.createdAt)
        .limit(limit)
        .offset(offset),
    ]);

    const total = Number(countResult[0]?.count || 0);
    const totalPages = Math.ceil(total / limit);
    // Never return legacy raw storage URLs or arbitrary external links to clients.
    const safeMsgList = msgList.map((message) => {
      const value = typeof message.attachmentUrl === 'string' ? message.attachmentUrl : '';
      const prefix = '/api/documents/';
      const suffix = '/download';
      const documentId = value.startsWith(prefix) && value.endsWith(suffix)
        ? value.slice(prefix.length, -suffix.length)
        : '';
      const isProtectedDocumentPath = /^[A-Za-z0-9_-]+$/.test(documentId);
      return { ...message, attachmentUrl: isProtectedDocumentPath ? value : '' };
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
apiRouter.get('/courses', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgId = req.user!.organizationId;
    if (!orgId || req.user!.scope !== 'SCHOOL') return res.status(403).json({ error: 'Accès réservé aux membres d’un établissement.' });
    const conditions: any[] = [eq(courses.organizationId, orgId)];

    if (req.user!.role === 'PROFESSEUR') {
      const [teacher] = await db.select({ id: teachers.id }).from(teachers)
        .where(and(eq(teachers.userId, req.user!.id), eq(teachers.organizationId, orgId))).limit(1);
      const assignedClassIds = await getTeacherAssignedClassIds(req.user!.id, orgId);
      if (!teacher || !assignedClassIds.length) return res.json([]);
      conditions.push(eq(courses.teacherId, teacher.id), inArray(courses.classId, assignedClassIds), sql`EXISTS (SELECT 1 FROM teacher_assignments ta WHERE ta.organization_id = ${orgId} AND ta.teacher_id = ${courses.teacherId} AND ta.class_id = ${courses.classId} AND ta.subject_id = ${courses.subjectId})`);
    } else if (req.user!.role === 'ELEVE') {
      const [student] = await db.select({ classId: students.classId }).from(students)
        .where(and(eq(students.userId, req.user!.id), eq(students.organizationId, orgId))).limit(1);
      if (!student?.classId) return res.json([]);
      conditions.push(eq(courses.classId, student.classId), eq(courses.status, 'PUBLISHED'));
    } else if (req.user!.role === 'PARENT') {
      const childIds = await getGuardianChildrenIds(req.user!.id, orgId);
      if (!childIds.length) return res.json([]);
      const children = await db.select({ classId: students.classId }).from(students)
        .where(and(inArray(students.id, childIds), eq(students.organizationId, orgId)));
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
apiRouter.post('/courses', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), async (req: AuthenticatedRequest, res: Response) => {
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

    let teacherId: string | null = null;
    if (req.user!.role === 'PROFESSEUR') {
      const [teacher] = await db.select({ id: teachers.id }).from(teachers)
        .where(and(eq(teachers.userId, req.user!.id), eq(teachers.organizationId, orgId))).limit(1);
      if (teacher && await requireTeacherClassAccess(req.user!, classId) && await requireTeacherSubjectAccess(req.user!, classId, subjectId)) teacherId = teacher.id;
      if (!teacherId) return res.status(403).json({ error: 'Vous devez être affecté à cette classe et à cette matière pour publier le cours.' });
    } else {
      if (typeof requestedTeacherId !== 'string' || !requestedTeacherId) {
        return res.status(400).json({ error: 'Sélectionnez l’enseignant responsable du cours.' });
      }
      const [teacher] = await db.select({ id: teachers.id }).from(teachers)
        .where(and(eq(teachers.id, requestedTeacherId), eq(teachers.organizationId, orgId))).limit(1);
      if (!teacher) return res.status(400).json({ error: 'L’enseignant sélectionné ne fait pas partie de cet établissement.' });
      teacherId = teacher.id;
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
    const [teacher] = await db.select({ id: teachers.id }).from(teachers).where(and(
      eq(teachers.userId, req.user!.id), eq(teachers.organizationId, orgId),
    )).limit(1);
    if (teacher && teacher.id === course.teacherId) return course;
  } else if (req.user!.role === 'ELEVE') {
    const [student] = await db.select({ classId: students.classId }).from(students).where(and(
      eq(students.userId, req.user!.id), eq(students.organizationId, orgId),
    )).limit(1);
    if (student?.classId && student.classId === course.classId) return course;
  } else if (req.user!.role === 'PARENT') {
    const childIds = await getGuardianChildrenIds(req.user!.id, orgId);
    if (childIds.length) {
      const [child] = await db.select({ id: students.id }).from(students).where(and(
        inArray(students.id, childIds), eq(students.classId, course.classId), eq(students.organizationId, orgId),
      )).limit(1);
      if (child) return course;
    }
  }
  res.status(403).json({ error: 'Vous n’êtes pas autorisé à consulter ce cours.' });
  return null;
}

// Virtual classroom scheduling, attendance and course-scoped access.
apiRouter.get('/courses/:id/virtual-sessions', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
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

apiRouter.post('/courses/:id/virtual-sessions', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), async (req: AuthenticatedRequest, res: Response) => {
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

apiRouter.get('/courses/:id/virtual-sessions/:sessionId/attendance', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), async (req: AuthenticatedRequest, res: Response) => {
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
        eq(students.status, 'ENROLLED'),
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

apiRouter.post('/courses/:id/virtual-sessions/:sessionId/join', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR', 'ELEVE']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const course = await getAuthorizedCourse(req, res);
    if (!course) return;
    const [session] = await db.select().from(virtualClassSessions).where(and(
      eq(virtualClassSessions.id, req.params.sessionId),
      eq(virtualClassSessions.courseId, course.id),
      eq(virtualClassSessions.organizationId, req.user!.organizationId!),
    )).limit(1);
    if (!session || ['COMPLETED', 'CANCELLED'].includes(session.status)) return res.status(404).json({ error: 'Séance indisponible.' });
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

apiRouter.patch('/courses/:id/virtual-sessions/:sessionId/attendance/:userId', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), async (req: AuthenticatedRequest, res: Response) => {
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
      eq(students.status, 'ENROLLED'),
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

apiRouter.post('/courses/:id/virtual-sessions/:sessionId/leave', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR', 'ELEVE']), async (req: AuthenticatedRequest, res: Response) => {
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

apiRouter.patch('/courses/:id/virtual-sessions/:sessionId/status', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const course = await getAuthorizedCourse(req, res);
    if (!course) return;
    const status = String(req.body?.status || '');
    if (!['IN_PROGRESS', 'COMPLETED', 'CANCELLED'].includes(status)) return res.status(400).json({ error: 'Statut de séance invalide.' });
    const [row] = await db.update(virtualClassSessions).set({ status, updatedAt: new Date() }).where(and(
      eq(virtualClassSessions.id, req.params.sessionId),
      eq(virtualClassSessions.courseId, course.id),
      eq(virtualClassSessions.organizationId, req.user!.organizationId!),
    )).returning();
    if (!row) return res.status(404).json({ error: 'Séance introuvable.' });
    await logAudit({ organizationId: req.user!.organizationId!, userId: req.user!.id, action: 'VIRTUAL_CLASS_STATUS_CHANGED', entity: 'VIRTUAL_CLASS_SESSION', entityId: row.id, details: status });
    return res.json(row);
  } catch (err: any) {
    return sendError(res, err, req, 'UPDATE_VIRTUAL_CLASS_SESSION');
  }
});

// Get Lessons for Course — course membership is verified before returning lesson content.
apiRouter.get('/courses/:id/lessons', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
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
apiRouter.post('/courses/:id/lessons', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), async (req: AuthenticatedRequest, res: Response) => {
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
      conditions.push(eq(assignments.teacherId, teacher.id), inArray(assignments.classId, assignedClassIds), sql`EXISTS (SELECT 1 FROM teacher_assignments ta WHERE ta.organization_id = ${orgId} AND ta.teacher_id = ${assignments.teacherId} AND ta.class_id = ${assignments.classId} AND ta.subject_id = ${assignments.subjectId})`);
      if (requestedClassId) {
        if (!assignedClassIds.includes(requestedClassId)) return res.status(403).json({ error: 'Cette classe ne vous est pas attribuée.' });
        conditions.push(eq(assignments.classId, requestedClassId));
      }
    } else if (req.user!.role === 'ELEVE') {
      const [student] = await db.select({ classId: students.classId }).from(students).where(and(
        eq(students.userId, req.user!.id), eq(students.organizationId, orgId),
      )).limit(1);
      if (!student?.classId) return res.json([]);
      if (requestedClassId && requestedClassId !== student.classId) return res.status(403).json({ error: 'Vous ne pouvez consulter que les devoirs de votre classe.' });
      conditions.push(eq(assignments.classId, student.classId), eq(assignments.status, 'PUBLISHED'));
    } else if (req.user!.role === 'PARENT') {
      const childIds = await getGuardianChildrenIds(req.user!.id, orgId);
      if (!childIds.length) return res.json([]);
      const children = await db.select({ classId: students.classId }).from(students).where(and(
        inArray(students.id, childIds), eq(students.organizationId, orgId),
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

apiRouter.get('/assignments', requireAuth, handleGetAssignments);
apiRouter.get('/homework', requireAuth, handleGetAssignments);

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

    let teacherId: string | null = null;
    if (req.user!.role === 'PROFESSEUR') {
      const [teacher] = await db.select({ id: teachers.id }).from(teachers).where(and(
        eq(teachers.userId, req.user!.id), eq(teachers.organizationId, orgId),
      )).limit(1);
      if (teacher && await requireTeacherClassAccess(req.user!, classId) && await requireTeacherSubjectAccess(req.user!, classId, subjectId)) teacherId = teacher.id;
      if (!teacherId) return res.status(403).json({ error: 'Vous devez être affecté à cette classe et à cette matière pour créer le devoir.' });
    } else {
      if (typeof requestedTeacherId !== 'string' || !requestedTeacherId) return res.status(400).json({ error: 'Sélectionnez l’enseignant responsable du devoir.' });
      const [teacher] = await db.select({ id: teachers.id }).from(teachers).where(and(
        eq(teachers.id, requestedTeacherId), eq(teachers.organizationId, orgId),
      )).limit(1);
      if (!teacher) return res.status(400).json({ error: 'L’enseignant sélectionné ne fait pas partie de cet établissement.' });
      teacherId = teacher.id;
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

apiRouter.post('/assignments', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), handleCreateAssignment);
apiRouter.post('/homework', requireAuth, requireRole(['DIRECTION', 'PROFESSEUR']), handleCreateAssignment);

// ============================================================
// 7. REAL DASHBOARD STATS (Strictly zero mock data)
// ============================================================

apiRouter.get('/dashboard/stats', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.user?.organizationId) {
      return res.status(403).json({ error: 'Accès réservé aux utilisateurs d’un établissement scolaire.' });
    }
    const orgId = req.user.organizationId;

    const [studentsResult, teachersResult, classesResult, invoicesResult, paymentsResult, registersResult] = await Promise.all([
      db.select({ count: count() }).from(students).where(eq(students.organizationId, orgId)),
      db.select({ count: count() }).from(teachers).where(eq(teachers.organizationId, orgId)),
      db.select({ count: count() }).from(classes).where(eq(classes.organizationId, orgId)),
      db.select({ count: count() }).from(invoices).where(eq(invoices.organizationId, orgId)),
      db.select({ count: count() }).from(payments).where(eq(payments.organizationId, orgId)),
      db.select().from(cashRegisters).where(eq(cashRegisters.organizationId, orgId)),
    ]);

    const studentsCount = Number(studentsResult[0]?.count || 0);
    const teachersCount = Number(teachersResult[0]?.count || 0);
    const classesCount = Number(classesResult[0]?.count || 0);
    const invoicesCount = Number(invoicesResult[0]?.count || 0);
    const paymentsCount = Number(paymentsResult[0]?.count || 0);

    const hasOpenRegister = registersResult.some((r: any) => r.isOpen);
    const totalCashBalance = registersResult.reduce((sum: number, r: any) => sum + parseFloat(r.currentBalance || '0'), 0);

    res.json({
      studentsCount,
      teachersCount,
      classesCount,
      invoicesCount,
      paymentsCount,
      hasOpenRegister,
      totalCashBalance: totalCashBalance.toFixed(2),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================
// 8. AUDIT LOGS VIEW (Direction Only)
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

apiRouter.get('/audit-logs', requireAuth, requireRole(['DIRECTION']), handleGetDirectionAuditLogs);
apiRouter.get('/direction/audit-logs', requireAuth, requireRole(['DIRECTION']), handleGetDirectionAuditLogs);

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
          .where(and(inArray(students.classId, assignedClassIds), eq(students.organizationId, orgId)));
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
      if (!student) {
        res.setHeader('X-Total-Count', 0);
        return res.json(req.query.paginated === 'true' ? { data: [], pagination: { total: 0, page, limit, totalPages: 0, hasMore: false } } : []);
      }
      baseDocConditions.push(eq(documents.studentId, student.id));
    } else if (user.role === 'PARENT') {
      const childrenIds = await getGuardianChildrenIds(user.id, orgId);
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
    await db.insert(documents).values({
      id: docId,
      organizationId: orgId,
      title,
      category,
      fileUrl: uploadResult.fileUrl,
      studentId: studentId || null,
      uploadedByUserId: user.id,
    });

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
      const allowed = schoolDoc.studentId ? await requireStudentAccess(user, schoolDoc.studentId) : await requireDocumentAccess(user, schoolDoc.id);
      if (!allowed) return res.status(403).json({ error: 'Accès refusé à ce document.' });
      await logAudit({ organizationId: orgId, userId: user.id, action: 'DOWNLOAD_DOCUMENT', entity: 'DOCUMENT', entityId: schoolDoc.id, details: 'Téléchargement d’un document scolaire.' });
    } else {
      const [communityFile] = await db.select({id:groupFiles.id,groupId:groupFiles.groupId,organizationId:groupFiles.organizationId})
        .from(groupFiles).innerJoin(groups,eq(groups.id,groupFiles.groupId))
        .innerJoin(organizations,and(eq(organizations.id,groups.organizationId),eq(organizations.status,'ACTIVE')))
        .where(and(eq(groupFiles.storageKey,filename),eq(groupFiles.status,'ACTIVE'))).limit(1);
      if (communityFile) {
        if (!await requireActiveCampusLinkMember(user.id)) return res.status(403).json({error:'Accès réservé aux membres actifs de CampusLink.'});
        const [membership] = await db.select({id:groupMembers.id}).from(groupMembers)
          .where(and(eq(groupMembers.groupId,communityFile.groupId),eq(groupMembers.userId,user.id))).limit(1);
        if (!membership) return res.status(403).json({error:'Vous devez être membre de cette communauté pour télécharger ce fichier.'});
        await logAudit({organizationId:communityFile.organizationId,userId:user.id,action:'CAMPUSLINK_GROUP_FILE_DOWNLOADED',entity:'CAMPUSLINK_GROUP_FILE',entityId:communityFile.id,details:'Téléchargement d’un fichier partagé dans une communauté.'});
      } else {
        if (user.role !== 'DIRECTION') return res.status(404).json({ error: 'Fichier introuvable.' });
        const [staffDoc] = await db.select({ id: personnelDocuments.id }).from(personnelDocuments)
          .innerJoin(personnel, eq(personnel.id, personnelDocuments.personnelId))
          .where(and(eq(personnelDocuments.organizationId, orgId), eq(personnel.organizationId, orgId), eq(personnelDocuments.fileUrl, fileUrl))).limit(1);
        if (!staffDoc) return res.status(404).json({ error: 'Fichier introuvable.' });
        await logAudit({ organizationId: orgId, userId: user.id, action: 'PERSONNEL_DOCUMENT_DOWNLOADED', entity: 'PERSONNEL_DOCUMENT', entityId: staffDoc.id, details: 'Téléchargement d’un document du personnel.' });
      }
    }
    res.setHeader('Cache-Control', 'private, no-store');
    const download = await getDocumentDownload(fileUrl);
    if (download.type === 'REDIRECT') return res.redirect(download.target);
    if (download.type === 'FILE') return res.sendFile(download.target);
    return res.status(404).json({ error: 'Fichier physique introuvable.' });
  } catch (err: any) {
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
    const download = await getDocumentDownload(doc.fileUrl);
    if (download.type === 'REDIRECT') {
      return res.redirect(download.target);
    } else if (download.type === 'FILE') {
      return res.sendFile(download.target);
    }

    return res.status(404).json({ error: 'Fichier physique introuvable.' });
  } catch (err: any) {
    return sendError(res, err, req, 'DOWNLOAD_DOCUMENT');
  }
});
