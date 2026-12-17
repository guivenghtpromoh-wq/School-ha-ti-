/**
 * CampusLink — espaces officiels des établissements.
 * L'identité (nom, statut) provient de School Haïti (table organizations). La vérification
 * est accordée uniquement par l'administration CampusLink. Les comptes autorisés à publier
 * au nom d'un établissement sont désignés explicitement (jamais déduits automatiquement).
 */
import { Router } from 'express';
import { z } from 'zod';
import { sql } from 'drizzle-orm';
import { ClRequest, Viewer, handler, q, q1, fail, requireMember, assertCleanText, mediaUrl, toIso, visiblePostSql, clAudit, isPlatformAdmin } from './core.ts';
import { postSelect, serializePost } from './posts.ts';
import { communitySelect, serializeCommunity, visibleCommunitySql } from './communities.ts';
import { eventSelect, serializeEvent, visibleEventSql } from './events.ts';

async function loadInstitution(orgId: string) {
  const row = await q1(sql`
    SELECT o.id, o.name, o.status AS org_status, isp.*
    FROM organizations o LEFT JOIN cl_institution_spaces isp ON isp.organization_id = o.id WHERE o.id = ${orgId}
  `);
  if (!row || row.org_status !== 'ACTIVE' || (row.status && row.status !== 'ACTIVE')) fail(404, 'Établissement introuvable.', 'NOT_FOUND');
  return row;
}

function canEditSpace(v: Viewer, orgId: string) {
  return v.scope === 'SCHOOL' && v.organizationId === orgId && v.publisherOrgIds.includes(orgId);
}

/** Une direction peut désigner explicitement les comptes publiant au nom de son établissement. */
function canManagePublishers(v: Viewer, orgId: string) {
  return (v.scope === 'SCHOOL' && v.organizationId === orgId && v.schoolRole === 'DIRECTION') || isPlatformAdmin(v);
}

export function institutionsRouter(): Router {
  const r = Router();

  r.get('/institutions/:orgId', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const row = await loadInstitution(String(req.params.orgId));
    const stats = await q1(sql`
      SELECT
        (SELECT COUNT(*) FROM cl_posts p WHERE p.organization_id = ${row.id} AND p.is_official AND p.status = 'AVAILABLE')::int AS official_posts,
        (SELECT COUNT(*) FROM cl_communities c WHERE c.organization_id = ${row.id} AND c.kind = 'CLUB' AND c.status = 'ACTIVE')::int AS clubs,
        (SELECT COUNT(*) FROM cl_events e WHERE e.organization_id = ${row.id} AND e.status = 'SCHEDULED' AND e.starts_at >= NOW())::int AS upcoming_events
    `);
    res.json({
      institution: {
        id: row.id,
        name: row.name,
        description: row.description || '',
        presentation: row.presentation || '',
        logoUrl: mediaUrl(row.logo_media_id),
        coverUrl: mediaUrl(row.cover_media_id),
        publicLocation: row.public_location || '',
        isVerified: Boolean(row.is_verified),
        verifiedAt: toIso(row.verified_at),
        stats,
        viewer: { isMember: v.organizationId === row.id, canEdit: canEditSpace(v, row.id), canPublish: canEditSpace(v, row.id), canManagePublishers: canManagePublishers(v, row.id) },
      },
    });
  }));

  r.patch('/institutions/:orgId', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const orgId = String(req.params.orgId);
    await loadInstitution(orgId);
    if (!canEditSpace(v, orgId)) fail(403, 'Seuls les comptes autorisés de l’établissement peuvent modifier cet espace.', 'FORBIDDEN');
    const body = z.object({
      description: z.string().trim().max(500).optional(),
      presentation: z.string().trim().max(4000).optional(),
      publicLocation: z.string().trim().max(200).optional(),
      logoMediaId: z.string().max(64).nullish(),
      coverMediaId: z.string().max(64).nullish(),
    }).parse(req.body || {});
    assertCleanText(`${body.description || ''} ${body.presentation || ''}`, v);
    for (const mid of [body.logoMediaId, body.coverMediaId]) {
      if (!mid) continue;
      const m = await q1(sql`SELECT id FROM cl_media WHERE id = ${mid} AND owner_id = ${v.id} AND kind = 'IMAGE' AND status <> 'DELETED'`);
      if (!m) fail(400, 'Image invalide.', 'BAD_MEDIA');
      await q(sql`UPDATE cl_media SET purpose = 'INSTITUTION', status = 'READY' WHERE id = ${mid}`);
    }
    await q(sql`INSERT INTO cl_institution_spaces (organization_id) VALUES (${orgId}) ON CONFLICT DO NOTHING`);
    await q(sql`
      UPDATE cl_institution_spaces SET
        description = COALESCE(${body.description ?? null}, description),
        presentation = COALESCE(${body.presentation ?? null}, presentation),
        public_location = COALESCE(${body.publicLocation ?? null}, public_location),
        logo_media_id = ${body.logoMediaId === undefined ? sql`logo_media_id` : body.logoMediaId},
        cover_media_id = ${body.coverMediaId === undefined ? sql`cover_media_id` : body.coverMediaId},
        updated_at = NOW()
      WHERE organization_id = ${orgId}
    `);
    await clAudit(req, { action: 'INSTITUTION_SPACE_UPDATED', entityType: 'INSTITUTION', entityId: orgId });
    res.json({ ok: true });
  }));

  r.get('/institutions/:orgId/posts', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const row = await loadInstitution(String(req.params.orgId));
    const cursor = typeof req.query.cursor === 'string' && req.query.cursor ? req.query.cursor : null;
    const rows = await q(sql`${postSelect(v)} WHERE p.organization_id = ${row.id} AND p.is_official = TRUE AND p.status = 'AVAILABLE' AND ${visiblePostSql(v)}
      ${cursor ? sql`AND p.published_at < ${cursor}` : sql``} ORDER BY p.published_at DESC LIMIT 24`);
    res.json({ items: rows.map((x) => serializePost(x, v)), nextCursor: rows.length === 24 ? toIso(rows[rows.length - 1].published_at) : null });
  }));

  r.get('/institutions/:orgId/clubs', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const row = await loadInstitution(String(req.params.orgId));
    const rows = await q(sql`${communitySelect(v)} WHERE c.organization_id = ${row.id} AND c.kind = 'CLUB' AND ${visibleCommunitySql(v)} ORDER BY member_count DESC LIMIT 60`);
    res.json({ items: rows.map(serializeCommunity) });
  }));

  r.get('/institutions/:orgId/events', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const row = await loadInstitution(String(req.params.orgId));
    const rows = await q(sql`${eventSelect(v)} WHERE e.organization_id = ${row.id} AND ${visibleEventSql(v)} AND COALESCE(e.ends_at, e.starts_at) >= NOW() ORDER BY e.starts_at ASC LIMIT 40`);
    res.json({ items: rows.map((x) => serializeEvent(x, v)) });
  }));

  // Comptes de publication officiels
  r.get('/institutions/:orgId/publishers', handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const orgId = String(req.params.orgId);
    if (!canManagePublishers(v, orgId)) fail(403, 'Action non autorisée.', 'FORBIDDEN');
    const rows = await q(sql`
      SELECT ip.user_id, ip.created_at, u.full_name, u.role, p.handle FROM cl_institution_publishers ip
      JOIN users u ON u.id = ip.user_id LEFT JOIN cl_profiles p ON p.user_id = ip.user_id WHERE ip.organization_id = ${orgId}
    `);
    res.json({ items: rows.map((x) => ({ id: x.user_id, fullName: x.full_name, role: x.role, handle: x.handle, since: toIso(x.created_at) })) });
  }));

  r.put('/institutions/:orgId/publishers/:userId', handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const orgId = String(req.params.orgId);
    if (!canManagePublishers(v, orgId)) fail(403, 'Action non autorisée.', 'FORBIDDEN');
    const target = await q1(sql`SELECT id, role, organization_id FROM users WHERE id = ${req.params.userId} AND is_active = TRUE`);
    if (!target || target.organization_id !== orgId) fail(404, 'Membre de l’établissement introuvable.', 'NOT_FOUND');
    if (target.role === 'ELEVE' || target.role === 'PARENT') fail(403, 'Seul le personnel de l’établissement peut publier en son nom.', 'NOT_STAFF');
    await q(sql`INSERT INTO cl_institution_publishers (organization_id, user_id, granted_by) VALUES (${orgId}, ${target.id}, ${v.id}) ON CONFLICT DO NOTHING`);
    await clAudit(req, { action: 'PUBLISHER_GRANTED', entityType: 'INSTITUTION', entityId: orgId, details: `user=${target.id}` });
    res.json({ ok: true });
  }));

  r.delete('/institutions/:orgId/publishers/:userId', handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const orgId = String(req.params.orgId);
    if (!canManagePublishers(v, orgId)) fail(403, 'Action non autorisée.', 'FORBIDDEN');
    await q(sql`DELETE FROM cl_institution_publishers WHERE organization_id = ${orgId} AND user_id = ${req.params.userId}`);
    await clAudit(req, { action: 'PUBLISHER_REVOKED', entityType: 'INSTITUTION', entityId: orgId, details: `user=${req.params.userId}` });
    res.json({ ok: true });
  }));

  return r;
}
