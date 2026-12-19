/**
 * CampusLink — signalements, modération, sanctions et recours.
 *
 * Droits de modération: uniquement ceux accordés explicitement (cl_moderators ou permissions
 * plateforme campuslink.*). Un enseignant ou une direction n'est jamais modérateur par défaut.
 * Les messages privés ne sont jamais lus par la modération: seuls les extraits fournis
 * volontairement par la personne qui signale sont visibles.
 */
import { Router } from 'express';
import { z } from 'zod';
import { sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  ClRequest, Viewer, handler, q, q1, fail, newId, notify, toIso, clAudit, canModerateOrg, isAnyModerator, isPlatformAdmin,
  canViewPost, canSeeUser, loadTargetUser, mediaUrl, requireMember, CL_PERMISSIONS,
} from './core.ts';
import { visibleCommunitySql } from './communities.ts';
import { visibleEventSql } from './events.ts';

export const REPORT_REASONS = [
  'HARASSMENT', 'BULLYING', 'HATE', 'VIOLENCE', 'SEXUAL_CONTENT', 'MINOR_SAFETY', 'SELF_HARM', 'SPAM',
  'MISINFORMATION', 'IMPERSONATION', 'PRIVACY', 'COPYRIGHT', 'ACADEMIC_FRAUD', 'OTHER',
] as const;
const URGENT = new Set(['MINOR_SAFETY', 'SELF_HARM', 'SEXUAL_CONTENT', 'VIOLENCE']);
const TARGET_TYPES = ['POST', 'COMMENT', 'PROFILE', 'MESSAGE', 'COMMUNITY', 'EVENT'] as const;
type TargetType = typeof TARGET_TYPES[number];

export const MOD_ACTIONS = ['DISMISS', 'REMOVE_CONTENT', 'RESTORE_CONTENT', 'WARN_USER', 'RESTRICT_USER', 'SUSPEND_USER', 'REINSTATE_USER'] as const;

interface ResolvedTarget { ownerId: string | null; organizationId: string; snapshot: Record<string, any> }

/** Résout la cible d'un signalement et vérifie que la personne qui signale y a réellement accès. */
async function resolveReportTarget(v: Viewer, type: TargetType, id: string): Promise<ResolvedTarget> {
  switch (type) {
    case 'POST': {
      if (!(await canViewPost(v, id))) fail(404, 'Publication introuvable.', 'NOT_FOUND');
      const p = await q1(sql`SELECT author_id, organization_id FROM cl_posts WHERE id = ${id}`);
      return { ownerId: p.author_id, organizationId: p.organization_id || '', snapshot: {} };
    }
    case 'COMMENT': {
      const c = await q1(sql`SELECT c.author_id, c.post_id, p.organization_id, ap.organization_id AS author_org FROM cl_comments c JOIN cl_posts p ON p.id = c.post_id JOIN cl_profiles ap ON ap.user_id = c.author_id WHERE c.id = ${id}`);
      if (!c || !(await canViewPost(v, c.post_id))) fail(404, 'Commentaire introuvable.', 'NOT_FOUND');
      return { ownerId: c.author_id, organizationId: c.author_org || c.organization_id || '', snapshot: {} };
    }
    case 'PROFILE': {
      const t = await loadTargetUser(id);
      if (!t || !(await canSeeUser(v, t)) || t.id === v.id) fail(404, 'Profil introuvable.', 'NOT_FOUND');
      return { ownerId: t.id, organizationId: t.organization_id || '', snapshot: {} };
    }
    case 'MESSAGE': {
      const m = await q1(sql`
        SELECT m.sender_id, p.organization_id FROM cl_messages m
        JOIN cl_conversation_members cm ON cm.conversation_id = m.conversation_id AND cm.user_id = ${v.id}
        JOIN cl_profiles p ON p.user_id = m.sender_id
        WHERE m.id = ${id} AND m.sender_id <> ${v.id}
      `);
      if (!m) fail(404, 'Message introuvable.', 'NOT_FOUND');
      return { ownerId: m.sender_id, organizationId: m.organization_id || '', snapshot: {} };
    }
    case 'COMMUNITY': {
      const c = await q1(sql`SELECT c.created_by, c.organization_id FROM cl_communities c WHERE c.id = ${id} AND ${visibleCommunitySql(v)}`);
      if (!c) fail(404, 'Communauté introuvable.', 'NOT_FOUND');
      return { ownerId: c.created_by, organizationId: c.organization_id || '', snapshot: {} };
    }
    case 'EVENT': {
      const e = await q1(sql`SELECT e.organizer_id, e.organization_id FROM cl_events e JOIN cl_profiles op ON op.user_id = e.organizer_id WHERE e.id = ${id} AND ${visibleEventSql(v)}`);
      if (!e) fail(404, 'Événement introuvable.', 'NOT_FOUND');
      return { ownerId: e.organizer_id, organizationId: e.organization_id || '', snapshot: {} };
    }
  }
}

/** Contenu présenté au modérateur (jamais le contenu chiffré d'un message). */
async function targetSnapshot(type: string, id: string) {
  switch (type) {
    case 'POST': {
      const p = await q1(sql`SELECT id, kind, status, visibility, title, description, media_id, cover_media_id, author_id, published_at FROM cl_posts WHERE id = ${id}`);
      return p ? { id: p.id, kind: p.kind, status: p.status, visibility: p.visibility, title: p.title, description: p.description, mediaUrl: mediaUrl(p.media_id), coverUrl: mediaUrl(p.cover_media_id), publishedAt: toIso(p.published_at) } : null;
    }
    case 'COMMENT': {
      const c = await q1(sql`SELECT id, body, status, post_id, created_at FROM cl_comments WHERE id = ${id}`);
      return c ? { id: c.id, body: c.body, status: c.status, postId: c.post_id, createdAt: toIso(c.created_at) } : null;
    }
    case 'PROFILE': {
      const p = await q1(sql`SELECT user_id, handle, display_name, bio, avatar_media_id, account_status FROM cl_profiles WHERE user_id = ${id}`);
      return p ? { id: p.user_id, handle: p.handle, displayName: p.display_name, bio: p.bio, avatarUrl: mediaUrl(p.avatar_media_id), accountStatus: p.account_status } : null;
    }
    case 'COMMUNITY': {
      const c = await q1(sql`SELECT id, name, description, rules, status, kind FROM cl_communities WHERE id = ${id}`);
      return c || null;
    }
    case 'EVENT': {
      const e = await q1(sql`SELECT id, title, description, status, starts_at FROM cl_events WHERE id = ${id}`);
      return e ? { ...e, starts_at: toIso(e.starts_at) } : null;
    }
    case 'MESSAGE':
      return { note: 'Contenu chiffré non accessible. Seuls les extraits fournis par la personne qui signale sont affichés.' };
  }
  return null;
}

function moderationScopeSql(v: Viewer) {
  if (v.scope === 'PLATFORM') return sql`TRUE`;
  if (v.moderatorScopes.some((m) => m.scope === 'GLOBAL')) return sql`TRUE`;
  const orgs = v.moderatorScopes.filter((m) => m.scope === 'ORGANIZATION').map((m) => m.organizationId);
  if (!orgs.length) return sql`FALSE`;
  return sql`r.organization_id IN (${sql.join(orgs.map((o) => sql`${o}`), sql`, `)})`;
}

/** Direct moderation actions have no report row; scope them through the target owner's institution. */
function appealModerationScopeSql(v: Viewer) {
  if (v.scope === 'PLATFORM') return sql`TRUE`;
  if (v.moderatorScopes.some((m) => m.scope === 'GLOBAL')) return sql`TRUE`;
  const orgs = v.moderatorScopes.filter((m) => m.scope === 'ORGANIZATION').map((m) => m.organizationId);
  if (!orgs.length) return sql`FALSE`;
  return sql`COALESCE(r.organization_id, target_owner.organization_id) IN (${sql.join(orgs.map((o) => sql`${o}`), sql`, `)})`;
}

function requireModerator(req: ClRequest, res: any, next: any) {
  if (!req.viewer || !isAnyModerator(req.viewer)) return res.status(403).json({ error: 'Espace réservé aux modérateurs CampusLink désignés.', code: 'NOT_MODERATOR' });
  next();
}

async function applyContentStatus(type: string, id: string, remove: boolean, tx: any = db) {
  let rows: any[] = [];
  if (type === 'POST') rows = await q(sql`UPDATE cl_posts SET status = ${remove ? 'REMOVED' : 'AVAILABLE'}, updated_at = NOW() WHERE id = ${id} AND status IN ('AVAILABLE', 'REMOVED') RETURNING id`, tx);
  else if (type === 'COMMENT') rows = await q(sql`UPDATE cl_comments SET status = ${remove ? 'REMOVED' : 'VISIBLE'} WHERE id = ${id} RETURNING id`, tx);
  else if (type === 'COMMUNITY') rows = await q(sql`UPDATE cl_communities SET status = ${remove ? 'REMOVED' : 'ACTIVE'}, updated_at = NOW() WHERE id = ${id} RETURNING id`, tx);
  else if (type === 'EVENT') rows = await q(sql`UPDATE cl_events SET status = ${remove ? 'REMOVED' : 'SCHEDULED'}, updated_at = NOW() WHERE id = ${id} RETURNING id`, tx);
  else if (type === 'MESSAGE' && remove) rows = await q(sql`UPDATE cl_messages SET status = 'DELETED', ciphertext = '', iv = '' WHERE id = ${id} RETURNING id`, tx);
  else fail(400, 'Ce type de contenu ne peut pas être retiré ainsi.', 'BAD_TARGET');
  if (!rows.length) fail(409, 'Le contenu a changé ou ne peut plus recevoir cette action.', 'TARGET_STATE_CONFLICT');
}

async function applyUserStatus(userId: string, status: 'ACTIVE' | 'RESTRICTED' | 'SUSPENDED', days?: number, tx: any = db) {
  const until = status === 'RESTRICTED' ? new Date(Date.now() + (days || 7) * 86400000).toISOString() : null;
  const rows = await q(sql`UPDATE cl_profiles SET account_status = ${status}, restricted_until = ${until}, updated_at = NOW() WHERE user_id = ${userId} RETURNING user_id`, tx);
  if (!rows.length) fail(404, 'Compte cible introuvable.', 'TARGET_NOT_FOUND');
}

/** Exécute une décision de modération (utilisée par la file de signalements et l'administration). */
export async function executeModerationAction(req: ClRequest, params: {
  action: typeof MOD_ACTIONS[number]; targetType: string; targetId: string; ownerId: string | null; organizationId: string; reason: string; days?: number; reportId?: string | null;
}, tx: any = db) {
  const v = req.viewer!;
  if (!canModerateOrg(v, params.organizationId)) fail(403, 'Hors de ton périmètre de modération.', 'OUT_OF_SCOPE');
  if (params.ownerId && params.ownerId === v.id) fail(403, 'Tu ne peux pas modérer ton propre contenu.', 'CONFLICT_OF_INTEREST');
  const globalPower = v.scope === 'PLATFORM' || v.moderatorScopes.some((m) => m.scope === 'GLOBAL');
  if ((params.action === 'SUSPEND_USER' || params.action === 'REINSTATE_USER') && !globalPower) {
    fail(403, 'La suspension d’un compte relève de la modération globale.', 'GLOBAL_ONLY');
  }
  switch (params.action) {
    case 'REMOVE_CONTENT': await applyContentStatus(params.targetType, params.targetId, true, tx); break;
    case 'RESTORE_CONTENT': await applyContentStatus(params.targetType, params.targetId, false, tx); break;
    case 'RESTRICT_USER': if (params.ownerId) await applyUserStatus(params.ownerId, 'RESTRICTED', params.days, tx); break;
    case 'SUSPEND_USER': if (params.ownerId) await applyUserStatus(params.ownerId, 'SUSPENDED', undefined, tx); break;
    case 'REINSTATE_USER': if (params.ownerId) await applyUserStatus(params.ownerId, 'ACTIVE', undefined, tx); break;
    default: break;
  }
  const actionId = newId('clma');
  await q(sql`
    INSERT INTO cl_moderation_actions (id, report_id, actor_id, target_type, target_id, target_owner_id, action, reason)
    VALUES (${actionId}, ${params.reportId || null}, ${v.id}, ${params.targetType}, ${params.targetId}, ${params.ownerId}, ${params.action},
      ${params.reason + (params.action === 'RESTRICT_USER' ? ` (${params.days || 7} j)` : '')})
  `, tx);
  await clAudit(req, { action: `MOD_${params.action}`, entityType: params.targetType, entityId: params.targetId, reason: params.reason, details: params.reportId ? `report=${params.reportId}` : '' }, tx);
  return actionId;
}

export function moderationRouter(): Router {
  const r = Router();

  r.get('/reports/reasons', handler(async (_req, res) => { res.json({ reasons: REPORT_REASONS, targetTypes: TARGET_TYPES }); }));

  r.post('/reports', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const body = z.object({
      targetType: z.enum(TARGET_TYPES),
      targetId: z.string().min(1).max(64),
      reason: z.enum(REPORT_REASONS),
      details: z.string().trim().max(1000).default(''),
      evidence: z.string().trim().max(4000).default(''),
    }).parse(req.body || {});
    const recent = await q1(sql`SELECT COUNT(*)::int AS n FROM cl_reports WHERE reporter_id = ${v.id} AND created_at > NOW() - INTERVAL '1 hour'`);
    if ((recent?.n || 0) >= 20) fail(429, 'Trop de signalements en peu de temps.', 'RATE_LIMIT');
    const target = await resolveReportTarget(v, body.targetType, body.targetId);
    const existing = await q1(sql`SELECT id, status FROM cl_reports WHERE reporter_id = ${v.id} AND target_type = ${body.targetType} AND target_id = ${body.targetId} AND status IN ('RECEIVED','IN_REVIEW','ACTION_REQUIRED')`);
    if (existing) return res.status(200).json({ id: existing.id, status: existing.status, duplicate: true });
    const ownerMinor = target.ownerId ? (await q1(sql`SELECT is_minor FROM cl_profiles WHERE user_id = ${target.ownerId}`))?.is_minor : false;
    const priority = (URGENT.has(body.reason) ? 2 : 0) + (ownerMinor || v.isMinor ? 1 : 0);
    const id = newId('clrp');
    const inserted = await q(sql`
      INSERT INTO cl_reports (id, reporter_id, target_type, target_id, target_owner_id, organization_id, reason, details, evidence, priority)
      VALUES (${id}, ${v.id}, ${body.targetType}, ${body.targetId}, ${target.ownerId}, ${target.organizationId}, ${body.reason}, ${body.details}, ${body.evidence}, ${priority})
      ON CONFLICT (reporter_id, target_type, target_id) WHERE status IN ('RECEIVED', 'IN_REVIEW', 'ACTION_REQUIRED') DO NOTHING
      RETURNING id
    `);
    if (!inserted.length) {
      const duplicate = await q1(sql`SELECT id, status FROM cl_reports WHERE reporter_id = ${v.id} AND target_type = ${body.targetType} AND target_id = ${body.targetId} AND status IN ('RECEIVED','IN_REVIEW','ACTION_REQUIRED')`);
      if (duplicate) return res.status(200).json({ id: duplicate.id, status: duplicate.status, duplicate: true });
      fail(409, 'Le signalement a déjà été traité. Actualise la page avant de réessayer.', 'REPORT_CONFLICT');
    }
    res.status(201).json({ id, status: 'RECEIVED' });
  }));

  r.get('/reports/mine', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const rows = await q(sql`SELECT id, target_type, target_id, reason, status, created_at, updated_at FROM cl_reports WHERE reporter_id = ${v.id} ORDER BY created_at DESC LIMIT 100`);
    res.json({ items: rows.map((x) => ({ id: x.id, targetType: x.target_type, targetId: x.target_id, reason: x.reason, status: x.status, createdAt: toIso(x.created_at), updatedAt: toIso(x.updated_at) })) });
  }));

  // Sanctions et décisions me concernant + recours
  r.get('/me/sanctions', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const rows = await q(sql`
      SELECT a.id, a.action, a.reason, a.target_type, a.target_id, a.created_at, ap.status AS appeal_status, ap.decision_reason
      FROM cl_moderation_actions a LEFT JOIN cl_appeals ap ON ap.action_id = a.id AND ap.user_id = ${v.id}
      WHERE a.target_owner_id = ${v.id} AND a.action NOT IN ('DISMISS') ORDER BY a.created_at DESC LIMIT 100
    `);
    res.json({
      accountStatus: v.accountStatus,
      restrictedUntil: v.restrictedUntil,
      items: rows.map((x) => ({ id: x.id, action: x.action, reason: x.reason, targetType: x.target_type, targetId: x.target_id, createdAt: toIso(x.created_at), appeal: x.appeal_status ? { status: x.appeal_status, decisionReason: x.decision_reason } : null, canAppeal: !x.appeal_status && x.action !== 'RESTORE_CONTENT' && x.action !== 'REINSTATE_USER' })),
    });
  }));

  r.post('/appeals', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const body = z.object({ actionId: z.string().min(1).max(64), message: z.string().trim().min(10, 'Explique ta demande en quelques phrases.').max(2000) }).parse(req.body || {});
    const action = await q1(sql`SELECT * FROM cl_moderation_actions WHERE id = ${body.actionId} AND target_owner_id = ${v.id}`);
    if (!action) fail(404, 'Décision introuvable.', 'NOT_FOUND');
    if (await q1(sql`SELECT 1 FROM cl_appeals WHERE action_id = ${action.id} AND user_id = ${v.id}`)) fail(409, 'Un recours a déjà été déposé pour cette décision.', 'DUPLICATE');
    const id = newId('clap');
    await q(sql`INSERT INTO cl_appeals (id, action_id, user_id, message) VALUES (${id}, ${action.id}, ${v.id}, ${body.message})`);
    if (action.report_id) await q(sql`UPDATE cl_reports SET status = 'APPEALED', updated_at = NOW() WHERE id = ${action.report_id}`);
    res.status(201).json({ id, status: 'PENDING' });
  }));

  // ---------------- Espace modération (séparé, droits explicites) ----------------
  r.get('/moderation/overview', requireModerator, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const counts = await q(sql`SELECT r.status, COUNT(*)::int AS n FROM cl_reports r WHERE ${moderationScopeSql(v)} GROUP BY r.status`);
    const appeals = await q1(sql`
      SELECT COUNT(*)::int AS n FROM cl_appeals ap JOIN cl_moderation_actions a ON a.id = ap.action_id
      LEFT JOIN cl_reports r ON r.id = a.report_id
      LEFT JOIN cl_profiles target_owner ON target_owner.user_id = a.target_owner_id
      WHERE ap.status = 'PENDING' AND a.actor_id <> ${v.id} AND ${appealModerationScopeSql(v)}
    `);
    res.json({
      scopes: v.scope === 'PLATFORM' ? [{ scope: 'PLATFORM' }] : v.moderatorScopes,
      reports: Object.fromEntries(counts.map((c) => [c.status, c.n])),
      pendingAppeals: appeals?.n || 0,
      canSuspend: v.scope === 'PLATFORM' || v.moderatorScopes.some((m) => m.scope === 'GLOBAL'),
    });
  }));

  r.get('/moderation/reports', requireModerator, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const status = String(req.query.status || 'OPEN');
    const statusSql = status === 'OPEN' ? sql`r.status IN ('RECEIVED','IN_REVIEW','ACTION_REQUIRED')` : sql`r.status = ${status}`;
    const rows = await q(sql`
      SELECT r.*, rp.handle AS reporter_handle, op.handle AS owner_handle, op.display_name AS owner_name, op.is_minor AS owner_minor, o.name AS org_name,
        (SELECT COUNT(*) FROM cl_reports r2 WHERE r2.target_type = r.target_type AND r2.target_id = r.target_id)::int AS total_reports
      FROM cl_reports r
      LEFT JOIN cl_profiles rp ON rp.user_id = r.reporter_id
      LEFT JOIN cl_profiles op ON op.user_id = r.target_owner_id
      LEFT JOIN organizations o ON o.id = r.organization_id
      WHERE ${statusSql} AND ${moderationScopeSql(v)}
        AND (r.target_owner_id IS NULL OR r.target_owner_id <> ${v.id}) AND r.reporter_id <> ${v.id}
      ORDER BY r.priority DESC, r.created_at ASC LIMIT 100
    `);
    res.json({
      items: rows.map((x) => ({
        id: x.id, targetType: x.target_type, targetId: x.target_id, reason: x.reason, status: x.status, priority: x.priority,
        createdAt: toIso(x.created_at), totalReports: x.total_reports, institution: x.org_name || null,
        owner: x.target_owner_id ? { id: x.target_owner_id, handle: x.owner_handle, displayName: x.owner_name, isMinor: x.owner_minor } : null,
        assignedTo: x.assigned_to,
      })),
    });
  }));

  r.get('/moderation/reports/:id', requireModerator, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const x = await q1(sql`SELECT r.* FROM cl_reports r WHERE r.id = ${req.params.id} AND ${moderationScopeSql(v)}`);
    if (!x || x.target_owner_id === v.id || x.reporter_id === v.id) fail(404, 'Signalement introuvable.', 'NOT_FOUND');
    const history = await q(sql`SELECT a.action, a.reason, a.created_at, a.target_type FROM cl_moderation_actions a WHERE a.target_owner_id = ${x.target_owner_id} ORDER BY a.created_at DESC LIMIT 20`);
    const actions = await q(sql`SELECT id, action, reason, actor_id, created_at FROM cl_moderation_actions WHERE report_id = ${x.id} ORDER BY created_at DESC`);
    await clAudit(req, { action: 'MOD_REPORT_VIEWED', entityType: 'REPORT', entityId: x.id });
    res.json({
      report: {
        id: x.id, targetType: x.target_type, targetId: x.target_id, reason: x.reason, details: x.details, evidence: x.evidence,
        status: x.status, priority: x.priority, createdAt: toIso(x.created_at), organizationId: x.organization_id, ownerId: x.target_owner_id,
      },
      target: await targetSnapshot(x.target_type, x.target_id),
      ownerHistory: history.map((h) => ({ action: h.action, reason: h.reason, targetType: h.target_type, createdAt: toIso(h.created_at) })),
      actions: actions.map((a) => ({ id: a.id, action: a.action, reason: a.reason, createdAt: toIso(a.created_at) })),
    });
  }));

  r.post('/moderation/reports/:id/status', requireModerator, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const { status } = z.object({ status: z.enum(['IN_REVIEW', 'ACTION_REQUIRED']) }).parse(req.body || {});
    await db.transaction(async (tx: any) => {
      const x = await q1(sql`SELECT r.* FROM cl_reports r WHERE r.id = ${req.params.id} AND ${moderationScopeSql(v)} FOR UPDATE`, tx);
      if (!x || x.target_owner_id === v.id || x.reporter_id === v.id) fail(404, 'Signalement introuvable.', 'NOT_FOUND');
      const allowed = status === 'IN_REVIEW' ? x.status === 'RECEIVED' : ['RECEIVED', 'IN_REVIEW'].includes(x.status);
      if (!allowed) fail(409, 'Cette transition de signalement n’est pas autorisée.', 'INVALID_REPORT_TRANSITION');
      await q(sql`UPDATE cl_reports SET status = ${status}, assigned_to = ${v.id}, updated_at = NOW() WHERE id = ${x.id}`, tx);
      await clAudit(req, { action: `MOD_REPORT_${status}`, entityType: 'REPORT', entityId: x.id }, tx);
    });
    res.json({ status });
  }));

  r.post('/moderation/reports/:id/decision', requireModerator, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const body = z.object({ action: z.enum(MOD_ACTIONS), reason: z.string().trim().min(5, 'Indique un motif clair.').max(1000), days: z.number().int().min(1).max(90).optional() }).parse(req.body || {});
    const outcome = await db.transaction(async (tx: any) => {
      const x = await q1(sql`SELECT r.* FROM cl_reports r WHERE r.id = ${req.params.id} AND ${moderationScopeSql(v)} FOR UPDATE`, tx);
      if (!x || x.reporter_id === v.id || x.target_owner_id === v.id) fail(404, 'Signalement introuvable.', 'NOT_FOUND');
      if (!['RECEIVED', 'IN_REVIEW', 'ACTION_REQUIRED'].includes(x.status)) fail(409, 'Ce signalement est déjà traité.', 'CLOSED');
      await q(sql`SELECT id FROM cl_reports WHERE target_type = ${x.target_type} AND target_id = ${x.target_id} AND status IN ('RECEIVED','IN_REVIEW','ACTION_REQUIRED') FOR UPDATE`, tx);
      const actionId = await executeModerationAction(req, { action: body.action, targetType: x.target_type, targetId: x.target_id, ownerId: x.target_owner_id, organizationId: x.organization_id, reason: body.reason, days: body.days, reportId: x.id }, tx);
      const finalStatus = body.action === 'DISMISS' ? 'REJECTED' : 'RESOLVED';
      const closed = await q(sql`
        UPDATE cl_reports SET status = ${finalStatus}, assigned_to = ${v.id}, updated_at = NOW()
        WHERE target_type = ${x.target_type} AND target_id = ${x.target_id} AND status IN ('RECEIVED','IN_REVIEW','ACTION_REQUIRED') RETURNING reporter_id
      `, tx);
      return { finalStatus, reporters: closed.map((item: any) => item.reporter_id), actionId, ownerId: x.target_owner_id };
    });
    for (const userId of outcome.reporters) await notify({ userId, type: 'MODERATION_DECISION', entityType: 'REPORT', entityId: req.params.id, data: { status: outcome.finalStatus } });
    if (outcome.ownerId && body.action !== 'DISMISS') await notify({ userId: outcome.ownerId, type: ['RESTRICT_USER', 'SUSPEND_USER', 'WARN_USER'].includes(body.action) ? 'SANCTION' : 'MODERATION_DECISION', entityType: 'MODERATION', entityId: outcome.actionId, data: { action: body.action, targetType: 'REPORT' } });
    res.json({ status: outcome.finalStatus });
  }));

  // Action directe sans signalement préalable (ex. contenu repéré par un modérateur)
  r.post('/moderation/actions', requireModerator, handler(async (req: ClRequest, res) => {
    const body = z.object({ targetType: z.enum(TARGET_TYPES), targetId: z.string().min(1).max(64), action: z.enum(MOD_ACTIONS), reason: z.string().trim().min(5).max(1000), days: z.number().int().min(1).max(90).optional() }).parse(req.body || {});
    let ownerId: string | null = null; let orgId = '';
    if (body.targetType === 'POST') { const p = await q1(sql`SELECT author_id, organization_id FROM cl_posts WHERE id = ${body.targetId}`); ownerId = p?.author_id; orgId = p?.organization_id || ''; }
    else if (body.targetType === 'COMMENT') { const c = await q1(sql`SELECT c.author_id, ap.organization_id FROM cl_comments c JOIN cl_profiles ap ON ap.user_id = c.author_id WHERE c.id = ${body.targetId}`); ownerId = c?.author_id; orgId = c?.organization_id || ''; }
    else if (body.targetType === 'PROFILE') { const p = await q1(sql`SELECT user_id, organization_id FROM cl_profiles WHERE user_id = ${body.targetId}`); ownerId = p?.user_id; orgId = p?.organization_id || ''; }
    else if (body.targetType === 'COMMUNITY') { const c = await q1(sql`SELECT created_by, organization_id FROM cl_communities WHERE id = ${body.targetId}`); ownerId = c?.created_by; orgId = c?.organization_id || ''; }
    else if (body.targetType === 'EVENT') { const e = await q1(sql`SELECT organizer_id, organization_id FROM cl_events WHERE id = ${body.targetId}`); ownerId = e?.organizer_id; orgId = e?.organization_id || ''; }
    else fail(400, 'Les messages ne peuvent être modérés que via un signalement.', 'MESSAGE_NEEDS_REPORT');
    if (!ownerId) fail(404, 'Cible introuvable.', 'NOT_FOUND');
    const id = await db.transaction((tx: any) => executeModerationAction(req, { ...body, ownerId, organizationId: orgId }, tx));
    if (ownerId && body.action !== 'DISMISS') await notify({ userId: ownerId, type: ['RESTRICT_USER', 'SUSPEND_USER', 'WARN_USER'].includes(body.action) ? 'SANCTION' : 'MODERATION_DECISION', entityType: 'MODERATION', entityId: id, data: { action: body.action, targetType: body.targetType } });
    res.status(201).json({ id });
  }));

  r.get('/moderation/appeals', requireModerator, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const rows = await q(sql`
      SELECT ap.*, a.action, a.reason AS action_reason, a.target_type, a.target_id, a.actor_id, p.handle
      FROM cl_appeals ap JOIN cl_moderation_actions a ON a.id = ap.action_id LEFT JOIN cl_reports r ON r.id = a.report_id
      LEFT JOIN cl_profiles target_owner ON target_owner.user_id = a.target_owner_id
      LEFT JOIN cl_profiles p ON p.user_id = ap.user_id
      WHERE ap.status = 'PENDING' AND a.actor_id <> ${v.id} AND ap.user_id <> ${v.id} AND ${appealModerationScopeSql(v)}
      ORDER BY ap.created_at ASC LIMIT 100
    `);
    res.json({ items: rows.map((x) => ({ id: x.id, message: x.message, createdAt: toIso(x.created_at), user: { id: x.user_id, handle: x.handle }, action: { action: x.action, reason: x.action_reason, targetType: x.target_type, targetId: x.target_id } })) });
  }));

  r.post('/moderation/appeals/:id/decide', requireModerator, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const body = z.object({ decision: z.enum(['UPHELD', 'OVERTURNED']), reason: z.string().trim().min(5).max(1000) }).parse(req.body || {});
    const outcome = await db.transaction(async (tx: any) => {
      const ap = await q1(sql`SELECT ap.*, a.action, a.target_type, a.target_id, a.target_owner_id, a.actor_id, a.report_id,
        COALESCE(r.organization_id, target_owner.organization_id) AS organization_id
        FROM cl_appeals ap
        JOIN cl_moderation_actions a ON a.id = ap.action_id
        LEFT JOIN cl_reports r ON r.id = a.report_id
        LEFT JOIN cl_profiles target_owner ON target_owner.user_id = a.target_owner_id
        WHERE ap.id = ${req.params.id} FOR UPDATE OF ap, a`, tx);
      if (!ap || ap.status !== 'PENDING') fail(404, 'Recours introuvable.', 'NOT_FOUND');
      if (ap.actor_id === v.id || ap.user_id === v.id) fail(403, 'Un recours doit être examiné par une autre personne que l’auteur de la décision.', 'CONFLICT_OF_INTEREST');
      const orgId = ap.organization_id || '';
      if (!canModerateOrg(v, orgId)) fail(404, 'Recours introuvable.', 'NOT_FOUND');
      if (body.decision === 'OVERTURNED') {
        if (ap.action === 'REMOVE_CONTENT') await applyContentStatus(ap.target_type, ap.target_id, false, tx);
        if ((ap.action === 'RESTRICT_USER' || ap.action === 'SUSPEND_USER') && ap.target_owner_id) await applyUserStatus(ap.target_owner_id, 'ACTIVE', undefined, tx);
      }
      await q(sql`UPDATE cl_appeals SET status = ${body.decision}, decided_by = ${v.id}, decision_reason = ${body.reason}, decided_at = NOW() WHERE id = ${ap.id}`, tx);
      if (ap.report_id) await q(sql`UPDATE cl_reports SET status = 'RESOLVED', updated_at = NOW() WHERE id = ${ap.report_id}`, tx);
      await clAudit(req, { action: `APPEAL_${body.decision}`, entityType: 'APPEAL', entityId: ap.id, reason: body.reason }, tx);
      return { userId: ap.user_id, actionId: ap.action_id };
    });
    await notify({ userId: outcome.userId, type: 'APPEAL_DECISION', entityType: 'MODERATION', entityId: outcome.actionId, data: { decision: body.decision } });
    res.json({ status: body.decision });
  }));

  return r;
}

export { isPlatformAdmin, CL_PERMISSIONS };
