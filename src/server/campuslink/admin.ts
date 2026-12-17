/**
 * CampusLink — administration (espace plateforme protégé, permission explicite campuslink.admin).
 * Statistiques réelles uniquement; aucune lecture des messages privés; chaque action est journalisée.
 */
import { Router } from 'express';
import { z } from 'zod';
import { sql } from 'drizzle-orm';
import { ClRequest, handler, q, q1, fail, toIso, clAudit, isPlatformAdmin, mediaUrl, clampInt, notify } from './core.ts';
import { executeModerationAction } from './moderation.ts';

function requireAdmin(req: ClRequest, res: any, next: any) {
  if (!req.viewer || !isPlatformAdmin(req.viewer)) return res.status(403).json({ error: 'Administration CampusLink réservée aux comptes plateforme autorisés.', code: 'NOT_ADMIN' });
  next();
}

function like(term: string) {
  return `%${term.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
}

export function adminRouter(): Router {
  const r = Router();
  r.use('/admin', requireAdmin);

  r.get('/admin/stats', handler(async (_req, res) => {
    const s = await q1(sql`
      SELECT
        (SELECT COUNT(*) FROM cl_profiles)::int AS profiles,
        (SELECT COUNT(*) FROM cl_profiles WHERE is_minor)::int AS minor_profiles,
        (SELECT COUNT(*) FROM cl_profiles WHERE account_status = 'RESTRICTED')::int AS restricted,
        (SELECT COUNT(*) FROM cl_profiles WHERE account_status = 'SUSPENDED')::int AS suspended,
        (SELECT COUNT(DISTINCT user_id) FROM cl_watch WHERE last_seen_at > NOW() - INTERVAL '7 days')::int AS active_viewers_7d,
        (SELECT COUNT(DISTINCT author_id) FROM cl_posts WHERE created_at > NOW() - INTERVAL '30 days')::int AS active_creators_30d,
        (SELECT COUNT(*) FROM cl_posts WHERE published_at > NOW() - INTERVAL '7 days' AND status = 'AVAILABLE')::int AS posts_7d,
        (SELECT COUNT(*) FROM cl_comments WHERE created_at > NOW() - INTERVAL '7 days')::int AS comments_7d,
        (SELECT COUNT(*) FROM cl_communities WHERE status = 'ACTIVE')::int AS communities,
        (SELECT COUNT(*) FROM cl_events WHERE status = 'SCHEDULED' AND starts_at >= NOW())::int AS upcoming_events,
        (SELECT COUNT(*) FROM cl_messages WHERE created_at > NOW() - INTERVAL '7 days')::int AS messages_7d,
        (SELECT COUNT(*) FROM cl_appeals WHERE status = 'PENDING')::int AS pending_appeals
    `);
    const posts = await q(sql`SELECT status, COUNT(*)::int AS n FROM cl_posts GROUP BY status`);
    const reports = await q(sql`SELECT status, COUNT(*)::int AS n FROM cl_reports GROUP BY status`);
    const reasons = await q(sql`SELECT reason, COUNT(*)::int AS n FROM cl_reports WHERE created_at > NOW() - INTERVAL '30 days' GROUP BY reason ORDER BY n DESC`);
    res.json({ ...s, postsByStatus: Object.fromEntries(posts.map((p) => [p.status, p.n])), reportsByStatus: Object.fromEntries(reports.map((p) => [p.status, p.n])), reportReasons30d: reasons });
  }));

  r.get('/admin/users', handler(async (req: ClRequest, res) => {
    const term = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 60) : '';
    const status = ['ACTIVE', 'RESTRICTED', 'SUSPENDED'].includes(String(req.query.status)) ? String(req.query.status) : null;
    const rows = await q(sql`
      SELECT p.user_id, p.handle, p.display_name, p.avatar_media_id, p.is_verified, p.is_minor, p.account_status, p.restricted_until, p.created_at,
        o.name AS org_name, u.role,
        (SELECT COUNT(*) FROM cl_reports r WHERE r.target_owner_id = p.user_id)::int AS reports,
        (SELECT COUNT(*) FROM cl_posts x WHERE x.author_id = p.user_id AND x.status = 'AVAILABLE')::int AS posts
      FROM cl_profiles p JOIN users u ON u.id = p.user_id LEFT JOIN organizations o ON o.id = p.organization_id
      WHERE TRUE ${term ? sql`AND (p.handle ILIKE ${like(term)} OR p.display_name ILIKE ${like(term)} OR o.name ILIKE ${like(term)})` : sql``}
        ${status ? sql`AND p.account_status = ${status}` : sql``}
      ORDER BY reports DESC, p.created_at DESC LIMIT ${clampInt(req.query.limit, 1, 100, 50)}
    `);
    res.json({ items: rows.map((x) => ({ id: x.user_id, handle: x.handle, displayName: x.display_name, avatarUrl: mediaUrl(x.avatar_media_id), isVerified: x.is_verified, isMinor: x.is_minor, accountStatus: x.account_status, restrictedUntil: toIso(x.restricted_until), institution: x.org_name, schoolRole: x.role, reports: x.reports, posts: x.posts, createdAt: toIso(x.created_at) })) });
  }));

  r.post('/admin/users/:id/status', handler(async (req: ClRequest, res) => {
    const body = z.object({ status: z.enum(['ACTIVE', 'RESTRICTED', 'SUSPENDED']), reason: z.string().trim().min(5).max(1000), days: z.number().int().min(1).max(90).optional() }).parse(req.body || {});
    const p = await q1(sql`SELECT user_id, organization_id FROM cl_profiles WHERE user_id = ${req.params.id}`);
    if (!p) fail(404, 'Profil introuvable.', 'NOT_FOUND');
    const action = body.status === 'ACTIVE' ? 'REINSTATE_USER' : body.status === 'RESTRICTED' ? 'RESTRICT_USER' : 'SUSPEND_USER';
    await executeModerationAction(req, { action, targetType: 'PROFILE', targetId: p.user_id, ownerId: p.user_id, organizationId: p.organization_id || '', reason: body.reason, days: body.days });
    res.json({ ok: true });
  }));

  r.post('/admin/users/:id/verify', handler(async (req: ClRequest, res) => {
    const { verified } = z.object({ verified: z.boolean() }).parse(req.body || {});
    const done = await q(sql`UPDATE cl_profiles SET is_verified = ${verified}, verified_by = ${verified ? req.viewer!.id : null}, updated_at = NOW() WHERE user_id = ${req.params.id} RETURNING user_id`);
    if (!done.length) fail(404, 'Profil introuvable.', 'NOT_FOUND');
    await clAudit(req, { action: verified ? 'PROFILE_VERIFIED' : 'PROFILE_UNVERIFIED', entityType: 'PROFILE', entityId: String(req.params.id) });
    res.json({ ok: true });
  }));

  r.get('/admin/moderators', handler(async (_req, res) => {
    const rows = await q(sql`
      SELECT m.user_id, m.scope, m.organization_id, m.created_at, p.handle, u.full_name, o.name AS org_name
      FROM cl_moderators m JOIN users u ON u.id = m.user_id LEFT JOIN cl_profiles p ON p.user_id = m.user_id
      LEFT JOIN organizations o ON o.id = m.organization_id ORDER BY m.created_at DESC
    `);
    res.json({ items: rows.map((x) => ({ userId: x.user_id, handle: x.handle, fullName: x.full_name, scope: x.scope, organizationId: x.organization_id || null, institution: x.org_name || null, since: toIso(x.created_at) })) });
  }));

  r.put('/admin/moderators', handler(async (req: ClRequest, res) => {
    const body = z.object({ userId: z.string().min(1).max(64), scope: z.enum(['GLOBAL', 'ORGANIZATION']), organizationId: z.string().max(64).optional() }).parse(req.body || {});
    const u = await q1(sql`SELECT id, organization_id, is_active FROM users WHERE id = ${body.userId}`);
    if (!u || !u.is_active) fail(404, 'Utilisateur introuvable.', 'NOT_FOUND');
    const minor = await q1(sql`SELECT is_minor FROM cl_profiles WHERE user_id = ${u.id}`);
    if (minor?.is_minor) fail(403, 'Un compte mineur ne peut pas recevoir de droits de modération.', 'MINOR');
    const orgId = body.scope === 'ORGANIZATION' ? body.organizationId || u.organization_id : '';
    if (body.scope === 'ORGANIZATION' && !orgId) fail(400, 'Établissement requis.', 'NO_ORG');
    await q(sql`INSERT INTO cl_moderators (user_id, scope, organization_id, granted_by) VALUES (${u.id}, ${body.scope}, ${orgId}, ${req.viewer!.id}) ON CONFLICT DO NOTHING`);
    await clAudit(req, { action: 'MODERATOR_GRANTED', entityType: 'USER', entityId: u.id, details: `${body.scope}:${orgId}` });
    await notify({ userId: u.id, type: 'SECURITY_ALERT', entityType: 'MODERATION', entityId: 'granted', data: { scope: body.scope } });
    res.json({ ok: true });
  }));

  r.delete('/admin/moderators', handler(async (req: ClRequest, res) => {
    const body = z.object({ userId: z.string().min(1).max(64), scope: z.enum(['GLOBAL', 'ORGANIZATION']), organizationId: z.string().max(64).optional() }).parse(req.body || {});
    await q(sql`DELETE FROM cl_moderators WHERE user_id = ${body.userId} AND scope = ${body.scope} AND organization_id = ${body.scope === 'GLOBAL' ? '' : body.organizationId || ''}`);
    await clAudit(req, { action: 'MODERATOR_REVOKED', entityType: 'USER', entityId: body.userId, details: `${body.scope}:${body.organizationId || ''}` });
    res.json({ ok: true });
  }));

  r.get('/admin/institutions', handler(async (req: ClRequest, res) => {
    const term = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 60) : '';
    const rows = await q(sql`
      SELECT o.id, o.name, o.status, isp.is_verified, isp.status AS space_status, isp.verified_at,
        (SELECT COUNT(*) FROM cl_profiles p WHERE p.organization_id = o.id)::int AS members,
        (SELECT COUNT(*) FROM cl_institution_publishers ip WHERE ip.organization_id = o.id)::int AS publishers
      FROM organizations o LEFT JOIN cl_institution_spaces isp ON isp.organization_id = o.id
      WHERE TRUE ${term ? sql`AND o.name ILIKE ${like(term)}` : sql``} ORDER BY o.name ASC LIMIT 200
    `);
    res.json({ items: rows.map((x) => ({ id: x.id, name: x.name, orgStatus: x.status, isVerified: Boolean(x.is_verified), spaceStatus: x.space_status || 'ACTIVE', verifiedAt: toIso(x.verified_at), members: x.members, publishers: x.publishers })) });
  }));

  r.post('/admin/institutions/:orgId/verify', handler(async (req: ClRequest, res) => {
    const { verified } = z.object({ verified: z.boolean() }).parse(req.body || {});
    const org = await q1(sql`SELECT id FROM organizations WHERE id = ${req.params.orgId}`);
    if (!org) fail(404, 'Établissement introuvable.', 'NOT_FOUND');
    await q(sql`INSERT INTO cl_institution_spaces (organization_id) VALUES (${org.id}) ON CONFLICT DO NOTHING`);
    await q(sql`UPDATE cl_institution_spaces SET is_verified = ${verified}, verified_by = ${verified ? req.viewer!.id : null}, verified_at = ${verified ? sql`NOW()` : null}, updated_at = NOW() WHERE organization_id = ${org.id}`);
    await clAudit(req, { action: verified ? 'INSTITUTION_VERIFIED' : 'INSTITUTION_UNVERIFIED', entityType: 'INSTITUTION', entityId: org.id });
    res.json({ ok: true });
  }));

  r.post('/admin/institutions/:orgId/status', handler(async (req: ClRequest, res) => {
    const { status, reason } = z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']), reason: z.string().trim().min(5).max(500) }).parse(req.body || {});
    await q(sql`INSERT INTO cl_institution_spaces (organization_id) VALUES (${req.params.orgId}) ON CONFLICT DO NOTHING`);
    await q(sql`UPDATE cl_institution_spaces SET status = ${status}, updated_at = NOW() WHERE organization_id = ${req.params.orgId}`);
    await clAudit(req, { action: `INSTITUTION_SPACE_${status}`, entityType: 'INSTITUTION', entityId: String(req.params.orgId), reason });
    res.json({ ok: true });
  }));

  r.get('/admin/communities', handler(async (req: ClRequest, res) => {
    const term = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 60) : '';
    const rows = await q(sql`
      SELECT c.id, c.slug, c.name, c.kind, c.status, c.visibility, c.created_at, o.name AS org_name,
        (SELECT COUNT(*) FROM cl_community_members m WHERE m.community_id = c.id AND m.status = 'ACTIVE')::int AS members,
        (SELECT COUNT(*) FROM cl_reports r WHERE r.target_type = 'COMMUNITY' AND r.target_id = c.id)::int AS reports
      FROM cl_communities c LEFT JOIN organizations o ON o.id = c.organization_id
      WHERE TRUE ${term ? sql`AND c.name ILIKE ${like(term)}` : sql``} ORDER BY reports DESC, c.created_at DESC LIMIT 100
    `);
    res.json({ items: rows.map((x) => ({ id: x.id, slug: x.slug, name: x.name, kind: x.kind, status: x.status, visibility: x.visibility, institution: x.org_name, members: x.members, reports: x.reports, createdAt: toIso(x.created_at) })) });
  }));

  r.post('/admin/communities/:id/status', handler(async (req: ClRequest, res) => {
    const { status, reason } = z.object({ status: z.enum(['ACTIVE', 'RESTRICTED', 'ARCHIVED', 'REMOVED']), reason: z.string().trim().min(5).max(500) }).parse(req.body || {});
    const done = await q(sql`UPDATE cl_communities SET status = ${status}, updated_at = NOW() WHERE id = ${req.params.id} RETURNING id`);
    if (!done.length) fail(404, 'Communauté introuvable.', 'NOT_FOUND');
    await clAudit(req, { action: `COMMUNITY_${status}`, entityType: 'COMMUNITY', entityId: String(req.params.id), reason });
    res.json({ ok: true });
  }));

  r.get('/admin/audit', handler(async (req: ClRequest, res) => {
    const action = typeof req.query.action === 'string' ? req.query.action.slice(0, 60) : '';
    const cursor = typeof req.query.cursor === 'string' && req.query.cursor ? req.query.cursor : null;
    const rows = await q(sql`
      SELECT a.*, u.full_name FROM cl_audit_logs a LEFT JOIN users u ON u.id = a.actor_id
      WHERE TRUE ${action ? sql`AND a.action ILIKE ${like(action)}` : sql``} ${cursor ? sql`AND a.created_at < ${cursor}` : sql``}
      ORDER BY a.created_at DESC LIMIT 100
    `);
    res.json({ items: rows.map((x) => ({ id: x.id, actor: { id: x.actor_id, name: x.full_name, scope: x.actor_scope }, action: x.action, entityType: x.entity_type, entityId: x.entity_id, reason: x.reason, result: x.result, details: x.details, createdAt: toIso(x.created_at) })), nextCursor: rows.length === 100 ? toIso(rows[rows.length - 1].created_at) : null });
  }));

  return r;
}
