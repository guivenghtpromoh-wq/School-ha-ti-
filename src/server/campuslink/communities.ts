/**
 * CampusLink — communautés et clubs.
 * Un club est une communauté rattachée à un établissement. Les rôles internes
 * (propriétaire, administrateur, modérateur, membre) ne donnent aucun droit hors de la communauté.
 */
import { Router } from 'express';
import { z } from 'zod';
import { sql, SQL } from 'drizzle-orm';
import {
  ClRequest, Viewer, handler, q, q1, fail, newId, requireMember, assertCanAct, assertCleanText, notify, mediaUrl, toIso,
  slugifyHandle, canSeeUser, loadTargetUser, clAudit, visiblePostSql, canModerateOrg,
} from './core.ts';
import { postSelect, serializePost, CATEGORIES } from './posts.ts';

const ROLE_RANK: Record<string, number> = { MEMBER: 1, MODERATOR: 2, ADMIN: 3, OWNER: 4 };

/** Fragment SQL: la communauté `c` est-elle visible par le spectateur ? */
export function visibleCommunitySql(v: Viewer): SQL {
  const org = v.organizationId || '__none__';
  return sql`(
    c.status <> 'REMOVED' AND (
      (c.visibility = 'PUBLIC' AND c.status <> 'ARCHIVED')
      OR (c.visibility = 'INSTITUTION' AND c.organization_id = ${org} AND c.status <> 'ARCHIVED')
      OR EXISTS (SELECT 1 FROM cl_community_members cm WHERE cm.community_id = c.id AND cm.user_id = ${v.id} AND cm.status IN ('ACTIVE', 'INVITED', 'PENDING'))
    )
    AND NOT EXISTS (SELECT 1 FROM cl_community_members bn WHERE bn.community_id = c.id AND bn.user_id = ${v.id} AND bn.status = 'BANNED')
  )`;
}

export function communitySelect(v: Viewer): SQL {
  return sql`
    SELECT c.*, o.name AS org_name,
      (SELECT COUNT(*) FROM cl_community_members m WHERE m.community_id = c.id AND m.status = 'ACTIVE')::int AS member_count,
      (SELECT COUNT(*) FROM cl_posts p WHERE p.community_id = c.id AND p.status = 'AVAILABLE')::int AS post_count,
      (SELECT m.role FROM cl_community_members m WHERE m.community_id = c.id AND m.user_id = ${v.id}) AS my_role,
      (SELECT m.status FROM cl_community_members m WHERE m.community_id = c.id AND m.user_id = ${v.id}) AS my_status
    FROM cl_communities c LEFT JOIN organizations o ON o.id = c.organization_id
  `;
}

export function serializeCommunity(row: any) {
  const active = row.my_status === 'ACTIVE';
  return {
    id: row.id,
    kind: row.kind,
    slug: row.slug,
    name: row.name,
    description: row.description,
    category: row.category,
    rules: row.rules,
    coverUrl: mediaUrl(row.cover_media_id),
    visibility: row.visibility,
    joinPolicy: row.join_policy,
    status: row.status,
    institution: row.organization_id ? { id: row.organization_id, name: row.org_name } : null,
    memberCount: row.member_count ?? 0,
    postCount: row.post_count ?? 0,
    createdAt: toIso(row.created_at),
    viewer: {
      role: active ? row.my_role : null,
      status: row.my_status || 'NONE',
      canManage: active && ROLE_RANK[row.my_role] >= ROLE_RANK.ADMIN,
      canModerate: active && ROLE_RANK[row.my_role] >= ROLE_RANK.MODERATOR,
    },
  };
}

async function loadCommunity(v: Viewer, slugOrId: string) {
  const row = await q1(sql`${communitySelect(v)} WHERE (c.slug = ${slugOrId} OR c.id = ${slugOrId}) AND ${visibleCommunitySql(v)}`);
  if (!row) fail(404, 'Communauté introuvable ou non accessible.', 'NOT_FOUND');
  return row;
}

function myRank(row: any) {
  return row.my_status === 'ACTIVE' ? ROLE_RANK[row.my_role] || 0 : 0;
}

const communityInput = z.object({
  kind: z.enum(['COMMUNITY', 'CLUB']).default('COMMUNITY'),
  name: z.string().trim().min(3, 'Nom trop court.').max(60),
  description: z.string().trim().max(500).default(''),
  category: z.enum(CATEGORIES).default('OTHER'),
  rules: z.string().trim().max(2000).default(''),
  visibility: z.enum(['PUBLIC', 'INSTITUTION', 'PRIVATE']).default('PUBLIC'),
  joinPolicy: z.enum(['OPEN', 'REQUEST', 'INVITE']).default('OPEN'),
  coverMediaId: z.string().max(64).nullish(),
});

async function attachCover(v: Viewer, mediaId: string | null | undefined) {
  if (!mediaId) return null;
  const m = await q1(sql`SELECT id FROM cl_media WHERE id = ${mediaId} AND owner_id = ${v.id} AND kind = 'IMAGE' AND status <> 'DELETED'`);
  if (!m) fail(400, 'Image de couverture invalide.', 'BAD_MEDIA');
  await q(sql`UPDATE cl_media SET purpose = 'COVER', status = 'READY' WHERE id = ${m.id}`);
  return m.id;
}

export function communitiesRouter(): Router {
  const r = Router();

  r.get('/communities', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const kind = req.query.kind === 'CLUB' ? 'CLUB' : req.query.kind === 'COMMUNITY' ? 'COMMUNITY' : null;
    const mine = req.query.mine === '1';
    const rows = await q(sql`${communitySelect(v)} WHERE ${visibleCommunitySql(v)}
      ${kind ? sql`AND c.kind = ${kind}` : sql``}
      ${mine ? sql`AND EXISTS (SELECT 1 FROM cl_community_members m WHERE m.community_id = c.id AND m.user_id = ${v.id} AND m.status IN ('ACTIVE','INVITED','PENDING'))` : sql``}
      ORDER BY member_count DESC, c.created_at DESC LIMIT 60`);
    res.json({ items: rows.map(serializeCommunity) });
  }));

  r.post('/communities', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    assertCanAct(v, 'POST');
    const body = communityInput.parse(req.body || {});
    assertCleanText(`${body.name} ${body.description} ${body.rules}`, v);
    if (body.kind === 'CLUB' && !v.organizationId) fail(400, 'Un club doit être rattaché à un établissement.', 'CLUB_NEEDS_INSTITUTION');
    if (body.kind === 'CLUB' && body.visibility === 'PUBLIC') body.visibility = 'INSTITUTION';
    if (v.isMinor && body.visibility === 'PUBLIC') fail(403, 'Les comptes mineurs peuvent créer des espaces limités à leur établissement.', 'MINOR_PUBLIC');
    if (body.visibility === 'INSTITUTION' && !v.organizationId) fail(400, 'Aucun établissement associé.', 'NO_INSTITUTION');
    const recent = await q1(sql`SELECT COUNT(*)::int AS n FROM cl_communities WHERE created_by = ${v.id} AND created_at > NOW() - INTERVAL '1 day'`);
    if ((recent?.n || 0) >= 5) fail(429, 'Limite de création atteinte pour aujourd’hui.', 'RATE_LIMIT');

    let slug = slugifyHandle(body.name).slice(0, 40) || 'communaute';
    if (await q1(sql`SELECT 1 FROM cl_communities WHERE slug = ${slug}`)) slug = `${slug}_${Math.random().toString(36).slice(2, 6)}`;
    const id = newId('clcm');
    const cover = await attachCover(v, body.coverMediaId);
    const orgId = body.kind === 'CLUB' || body.visibility === 'INSTITUTION' ? v.organizationId : v.organizationId || null;
    await q(sql`
      INSERT INTO cl_communities (id, kind, name, slug, description, category, rules, cover_media_id, visibility, join_policy, organization_id, created_by)
      VALUES (${id}, ${body.kind}, ${body.name}, ${slug}, ${body.description}, ${body.category}, ${body.rules}, ${cover}, ${body.visibility}, ${body.joinPolicy}, ${orgId}, ${v.id})
    `);
    await q(sql`INSERT INTO cl_community_members (community_id, user_id, role, status) VALUES (${id}, ${v.id}, 'OWNER', 'ACTIVE')`);
    await clAudit(req, { action: 'COMMUNITY_CREATED', entityType: 'COMMUNITY', entityId: id });
    res.status(201).json({ community: serializeCommunity(await loadCommunity(v, id)) });
  }));

  r.get('/communities/:slug', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    res.json({ community: serializeCommunity(await loadCommunity(v, String(req.params.slug))) });
  }));

  r.patch('/communities/:slug', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const row = await loadCommunity(v, String(req.params.slug));
    if (myRank(row) < ROLE_RANK.ADMIN) fail(403, 'Seuls les administrateurs de la communauté peuvent la modifier.', 'FORBIDDEN');
    const body = communityInput.partial().omit({ kind: true }).parse(req.body || {});
    assertCleanText(`${body.name || ''} ${body.description || ''} ${body.rules || ''}`, v);
    if (body.visibility === 'PUBLIC' && (row.kind === 'CLUB' || v.isMinor)) fail(403, 'Cette visibilité n’est pas autorisée ici.', 'FORBIDDEN_VISIBILITY');
    const cover = body.coverMediaId !== undefined ? await attachCover(v, body.coverMediaId) : undefined;
    await q(sql`
      UPDATE cl_communities SET
        name = COALESCE(${body.name ?? null}, name),
        description = COALESCE(${body.description ?? null}, description),
        category = COALESCE(${body.category ?? null}, category),
        rules = COALESCE(${body.rules ?? null}, rules),
        visibility = COALESCE(${body.visibility ?? null}, visibility),
        join_policy = COALESCE(${body.joinPolicy ?? null}, join_policy),
        cover_media_id = ${cover === undefined ? sql`cover_media_id` : cover},
        updated_at = NOW()
      WHERE id = ${row.id}
    `);
    await clAudit(req, { action: 'COMMUNITY_UPDATED', entityType: 'COMMUNITY', entityId: row.id });
    res.json({ community: serializeCommunity(await loadCommunity(v, row.id)) });
  }));

  r.post('/communities/:slug/archive', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const row = await loadCommunity(v, String(req.params.slug));
    if (myRank(row) < ROLE_RANK.OWNER) fail(403, 'Seul le propriétaire peut archiver la communauté.', 'FORBIDDEN');
    const archived = req.body?.archived !== false;
    await q(sql`UPDATE cl_communities SET status = ${archived ? 'ARCHIVED' : 'ACTIVE'}, updated_at = NOW() WHERE id = ${row.id}`);
    await clAudit(req, { action: archived ? 'COMMUNITY_ARCHIVED' : 'COMMUNITY_UNARCHIVED', entityType: 'COMMUNITY', entityId: row.id });
    res.json({ ok: true });
  }));

  r.post('/communities/:slug/join', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const row = await loadCommunity(v, String(req.params.slug));
    if (row.status === 'ARCHIVED') fail(400, 'Cette communauté est archivée.', 'ARCHIVED');
    if (row.my_status === 'ACTIVE') return res.json({ status: 'ACTIVE' });
    let status: string;
    if (row.my_status === 'INVITED') status = 'ACTIVE';
    else if (row.join_policy === 'OPEN' && row.visibility !== 'PRIVATE') status = 'ACTIVE';
    else if (row.join_policy === 'INVITE') fail(403, 'Cette communauté fonctionne uniquement sur invitation.', 'INVITE_ONLY');
    else status = 'PENDING';
    await q(sql`
      INSERT INTO cl_community_members (community_id, user_id, role, status) VALUES (${row.id}, ${v.id}, 'MEMBER', ${status})
      ON CONFLICT (community_id, user_id) DO UPDATE SET status = EXCLUDED.status, updated_at = NOW()
    `);
    if (status === 'PENDING') {
      const admins = await q(sql`SELECT user_id FROM cl_community_members WHERE community_id = ${row.id} AND status = 'ACTIVE' AND role IN ('OWNER','ADMIN')`);
      for (const a of admins) await notify({ userId: a.user_id, actorId: v.id, type: 'COMMUNITY_REQUEST', entityType: 'COMMUNITY', entityId: row.slug });
    }
    res.json({ status });
  }));

  r.post('/communities/:slug/leave', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const row = await loadCommunity(v, String(req.params.slug));
    if (row.my_role === 'OWNER' && row.my_status === 'ACTIVE') {
      const others = await q1(sql`SELECT COUNT(*)::int AS n FROM cl_community_members WHERE community_id = ${row.id} AND role = 'OWNER' AND status = 'ACTIVE' AND user_id <> ${v.id}`);
      if (!others?.n) fail(400, 'Transfère la propriété à un autre administrateur avant de quitter.', 'OWNER_MUST_TRANSFER');
    }
    await q(sql`DELETE FROM cl_community_members WHERE community_id = ${row.id} AND user_id = ${v.id} AND status <> 'BANNED'`);
    res.json({ status: 'NONE' });
  }));

  r.get('/communities/:slug/members', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const row = await loadCommunity(v, String(req.params.slug));
    const status = String(req.query.status || 'ACTIVE');
    if (status !== 'ACTIVE' && myRank(row) < ROLE_RANK.MODERATOR) fail(403, 'Action non autorisée.', 'FORBIDDEN');
    if (row.visibility === 'PRIVATE' && row.my_status !== 'ACTIVE') fail(403, 'Membres visibles uniquement par les membres.', 'FORBIDDEN');
    const items = await q(sql`
      SELECT m.user_id, m.role, m.status, m.created_at, p.handle, p.display_name, p.avatar_media_id, p.is_verified
      FROM cl_community_members m JOIN cl_profiles p ON p.user_id = m.user_id
      WHERE m.community_id = ${row.id} AND m.status = ${status}
        AND (p.is_minor = FALSE OR p.organization_id = ${v.organizationId || '__none__'} OR p.user_id = ${v.id})
        AND NOT EXISTS (SELECT 1 FROM cl_blocks b WHERE (b.blocker_id = ${v.id} AND b.blocked_id = p.user_id) OR (b.blocker_id = p.user_id AND b.blocked_id = ${v.id}))
      ORDER BY CASE m.role WHEN 'OWNER' THEN 0 WHEN 'ADMIN' THEN 1 WHEN 'MODERATOR' THEN 2 ELSE 3 END, m.created_at ASC LIMIT 200
    `);
    res.json({ items: items.map((x) => ({ id: x.user_id, handle: x.handle, displayName: x.display_name, avatarUrl: mediaUrl(x.avatar_media_id), isVerified: x.is_verified, role: x.role, status: x.status, since: toIso(x.created_at) })) });
  }));

  r.post('/communities/:slug/invite', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const row = await loadCommunity(v, String(req.params.slug));
    if (myRank(row) < ROLE_RANK.MODERATOR) fail(403, 'Seuls les responsables peuvent inviter.', 'FORBIDDEN');
    const { userId } = z.object({ userId: z.string().min(1).max(64) }).parse(req.body || {});
    const target = await loadTargetUser(userId);
    if (!(await canSeeUser(v, target)) || userId === v.id) fail(404, 'Utilisateur introuvable.', 'NOT_FOUND');
    if (row.kind === 'CLUB' && target!.organization_id !== row.organization_id) fail(403, 'Un club accueille uniquement les membres de son établissement.', 'CLUB_SAME_INSTITUTION');
    const existing = await q1(sql`SELECT status FROM cl_community_members WHERE community_id = ${row.id} AND user_id = ${userId}`);
    if (existing?.status === 'BANNED') fail(403, 'Cette personne a été exclue de la communauté.', 'BANNED');
    if (existing?.status === 'ACTIVE') return res.json({ status: 'ACTIVE' });
    await q(sql`
      INSERT INTO cl_community_members (community_id, user_id, role, status) VALUES (${row.id}, ${userId}, 'MEMBER', 'INVITED')
      ON CONFLICT (community_id, user_id) DO UPDATE SET status = 'INVITED', updated_at = NOW()
    `);
    await notify({ userId, actorId: v.id, type: 'COMMUNITY_INVITE', entityType: 'COMMUNITY', entityId: row.slug });
    res.json({ status: 'INVITED' });
  }));

  r.post('/communities/:slug/members/:userId', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const row = await loadCommunity(v, String(req.params.slug));
    const body = z.object({ action: z.enum(['approve', 'reject', 'remove', 'ban', 'unban', 'role']), role: z.enum(['MEMBER', 'MODERATOR', 'ADMIN', 'OWNER']).optional(), reason: z.string().max(500).optional() }).parse(req.body || {});
    const mine = myRank(row);
    if (mine < ROLE_RANK.MODERATOR) fail(403, 'Action non autorisée.', 'FORBIDDEN');
    const userId = String(req.params.userId);
    if (userId === v.id) fail(400, 'Tu ne peux pas appliquer cette action à toi-même.', 'SELF');
    const member = await q1(sql`SELECT * FROM cl_community_members WHERE community_id = ${row.id} AND user_id = ${userId}`);
    if (!member) fail(404, 'Membre introuvable.', 'NOT_FOUND');
    if ((ROLE_RANK[member.role] || 0) >= mine) fail(403, 'Tu ne peux pas gérer un membre de rang égal ou supérieur.', 'RANK');

    let audit = '';
    switch (body.action) {
      case 'approve':
        if (member.status !== 'PENDING') fail(400, 'Aucune demande en attente.', 'NOT_PENDING');
        await q(sql`UPDATE cl_community_members SET status = 'ACTIVE', updated_at = NOW() WHERE community_id = ${row.id} AND user_id = ${userId}`);
        await notify({ userId, actorId: v.id, type: 'COMMUNITY_ACCEPTED', entityType: 'COMMUNITY', entityId: row.slug });
        audit = 'COMMUNITY_MEMBER_APPROVED'; break;
      case 'reject':
      case 'remove':
        await q(sql`DELETE FROM cl_community_members WHERE community_id = ${row.id} AND user_id = ${userId}`);
        audit = body.action === 'reject' ? 'COMMUNITY_MEMBER_REJECTED' : 'COMMUNITY_MEMBER_REMOVED'; break;
      case 'ban':
        await q(sql`UPDATE cl_community_members SET status = 'BANNED', role = 'MEMBER', updated_at = NOW() WHERE community_id = ${row.id} AND user_id = ${userId}`);
        audit = 'COMMUNITY_MEMBER_BANNED'; break;
      case 'unban':
        await q(sql`DELETE FROM cl_community_members WHERE community_id = ${row.id} AND user_id = ${userId} AND status = 'BANNED'`);
        audit = 'COMMUNITY_MEMBER_UNBANNED'; break;
      case 'role': {
        if (!body.role) fail(400, 'Rôle manquant.', 'NO_ROLE');
        if (mine < ROLE_RANK.ADMIN) fail(403, 'Seuls les administrateurs attribuent des rôles.', 'FORBIDDEN');
        if (ROLE_RANK[body.role] >= mine && !(mine === ROLE_RANK.OWNER && body.role === 'OWNER')) fail(403, 'Rôle supérieur au tien.', 'RANK');
        if (member.status !== 'ACTIVE') fail(400, 'Le membre doit être actif.', 'NOT_ACTIVE');
        await q(sql`UPDATE cl_community_members SET role = ${body.role}, updated_at = NOW() WHERE community_id = ${row.id} AND user_id = ${userId}`);
        audit = `COMMUNITY_ROLE_${body.role}`; break;
      }
    }
    await clAudit(req, { action: audit, entityType: 'COMMUNITY', entityId: row.id, reason: body.reason, details: `user=${userId}` });
    res.json({ ok: true });
  }));

  r.get('/communities/:slug/posts', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const row = await loadCommunity(v, String(req.params.slug));
    const cursor = typeof req.query.cursor === 'string' && req.query.cursor ? req.query.cursor : null;
    const rows = await q(sql`${postSelect(v)} WHERE p.community_id = ${row.id} AND p.status = 'AVAILABLE' AND ${visiblePostSql(v)}
      ${cursor ? sql`AND p.published_at < ${cursor}` : sql``} ORDER BY p.published_at DESC LIMIT 20`);
    res.json({ items: rows.map((x) => serializePost(x, v)), nextCursor: rows.length === 20 ? toIso(rows[rows.length - 1].published_at) : null });
  }));

  // Retrait d'une publication par les responsables de la communauté (journalisé)
  r.delete('/communities/:slug/posts/:postId', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const row = await loadCommunity(v, String(req.params.slug));
    const post = await q1(sql`SELECT id, author_id, organization_id FROM cl_posts WHERE id = ${req.params.postId} AND community_id = ${row.id}`);
    if (!post) fail(404, 'Publication introuvable.', 'NOT_FOUND');
    if (myRank(row) < ROLE_RANK.MODERATOR && !canModerateOrg(v, post.organization_id)) fail(403, 'Action non autorisée.', 'FORBIDDEN');
    await q(sql`UPDATE cl_posts SET status = 'REMOVED', updated_at = NOW() WHERE id = ${post.id}`);
    await clAudit(req, { action: 'COMMUNITY_POST_REMOVED', entityType: 'POST', entityId: post.id, reason: String(req.body?.reason || '').slice(0, 500) });
    res.json({ ok: true });
  }));

  return r;
}
