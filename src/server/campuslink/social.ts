/**
 * CampusLink — profils sociaux, paramètres, abonnements, blocages.
 * Les informations officielles (nom légal, rôle, établissement) restent gérées par School Haïti;
 * CampusLink ne gère que les informations sociales et les préférences.
 */
import { Router } from 'express';
import { z } from 'zod';
import { sql } from 'drizzle-orm';
import {
  ClRequest, Viewer, handler, q, q1, fail, requireMember, assertCanAct, visiblePostSql, assertCleanText, notify, mediaUrl, toIso,
  canSeeUser, loadTargetUser, followStatus, isBlockedEitherWay, isAnyModerator, isPlatformAdmin, clampInt,
} from './core.ts';
import { postSelect, serializePost } from './posts.ts';

const ROLE_LABELS: Record<string, string> = { ELEVE: 'STUDENT', PROFESSEUR: 'TEACHER', PARENT: 'PARENT', DIRECTION: 'STAFF' };

async function resolveUser(v: Viewer, idOrHandle: string) {
  const key = String(idOrHandle || '').replace(/^@/, '');
  if (!key || key.length > 80) return null;
  const row = await q1(sql`
    SELECT p.*, u.is_active, u.role AS school_role, o.name AS org_name, isp.is_verified AS org_verified
    FROM cl_profiles p JOIN users u ON u.id = p.user_id LEFT JOIN organizations o ON o.id = p.organization_id
    LEFT JOIN cl_institution_spaces isp ON isp.organization_id = p.organization_id
    WHERE p.user_id = ${key} OR LOWER(p.handle) = LOWER(${key}) LIMIT 1
  `);
  if (!row) return null;
  const visible = await canSeeUser(v, { id: row.user_id, organization_id: row.organization_id, is_minor: row.is_minor, is_private: row.is_private, account_status: row.account_status, is_active: row.is_active });
  return visible ? row : null;
}

async function serializeProfile(row: any, v: Viewer) {
  const isSelf = row.user_id === v.id;
  const follow = isSelf ? 'SELF' : await followStatus(v.id, row.user_id);
  const followsMe = isSelf ? false : (await followStatus(row.user_id, v.id)) === 'ACCEPTED';
  const stats = await q1(sql`
    SELECT
      (SELECT COUNT(*) FROM cl_follows WHERE following_id = ${row.user_id} AND status = 'ACCEPTED')::int AS followers,
      (SELECT COUNT(*) FROM cl_follows WHERE follower_id = ${row.user_id} AND status = 'ACCEPTED')::int AS following,
      (SELECT COUNT(*) FROM cl_posts p WHERE p.author_id = ${row.user_id} AND p.status = 'AVAILABLE' AND p.kind <> 'TEXT')::int AS posts
  `);
  const iBlocked = isSelf ? false : Boolean(await q1(sql`SELECT 1 FROM cl_blocks WHERE blocker_id = ${v.id} AND blocked_id = ${row.user_id}`));
  const locked = !isSelf && row.is_private && follow !== 'ACCEPTED';
  let links: any[] = [];
  try { links = JSON.parse(row.links || '[]'); } catch { links = []; }
  return {
    id: row.user_id,
    handle: row.handle,
    displayName: row.display_name,
    bio: row.bio,
    avatarUrl: mediaUrl(row.avatar_media_id),
    links: locked ? [] : links,
    isPrivate: row.is_private,
    isVerified: row.is_verified,
    isMinor: isSelf ? row.is_minor : undefined,
    institution: (row.show_institution || isSelf) && row.organization_id ? { id: row.organization_id, name: row.org_name, isVerified: Boolean(row.org_verified), hiddenFromOthers: !row.show_institution } : null,
    roleLabel: (row.show_role || isSelf) && row.school_role ? ROLE_LABELS[row.school_role] || null : null,
    showInstitution: isSelf ? row.show_institution : undefined,
    showRole: isSelf ? row.show_role : undefined,
    accountStatus: isSelf ? row.account_status : undefined,
    counts: stats,
    viewer: { isSelf, followStatus: follow, followsMe, iBlocked, locked },
    createdAt: toIso(row.created_at),
  };
}

const profilePatch = z.object({
  displayName: z.string().trim().min(2, 'Nom trop court.').max(60).optional(),
  handle: z.string().trim().regex(/^[a-zA-Z0-9_]{3,30}$/, 'Identifiant: 3 à 30 lettres, chiffres ou _.').optional(),
  bio: z.string().max(300).optional(),
  avatarMediaId: z.string().max(64).nullable().optional(),
  links: z.array(z.object({ label: z.string().max(40), url: z.string().url().max(300) })).max(3).optional(),
  isPrivate: z.boolean().optional(),
  showInstitution: z.boolean().optional(),
  showRole: z.boolean().optional(),
});

const settingsPatch = z.object({
  whoCanMessage: z.enum(['EVERYONE', 'FOLLOWERS', 'MUTUAL', 'NOBODY']).optional(),
  allowMessageRequests: z.boolean().optional(),
  whoCanComment: z.enum(['EVERYONE', 'FOLLOWERS', 'NOBODY']).optional(),
  whoCanMention: z.enum(['EVERYONE', 'FOLLOWERS', 'NOBODY']).optional(),
  showActivity: z.boolean().optional(),
  autoplay: z.boolean().optional(),
  autoplayCellular: z.boolean().optional(),
  dataSaver: z.boolean().optional(),
  videoQuality: z.enum(['AUTO', 'LOW', 'HIGH']).optional(),
  startMuted: z.boolean().optional(),
  preloadNext: z.boolean().optional(),
  captionsDefault: z.boolean().optional(),
  reduceMotion: z.boolean().optional(),
  textScale: z.number().int().min(85).max(150).optional(),
  notifLikes: z.boolean().optional(),
  notifComments: z.boolean().optional(),
  notifFollows: z.boolean().optional(),
  notifMessages: z.boolean().optional(),
  notifCommunities: z.boolean().optional(),
  notifEvents: z.boolean().optional(),
  notifPush: z.boolean().optional(),
  hideLockscreenContent: z.boolean().optional(),
  preferredLanguages: z.array(z.enum(['fr', 'ht', 'en'])).max(3).optional(),
  declaredInterests: z.array(z.string().max(30)).max(12).optional(),
});

const SETTINGS_COLS: Record<string, string> = {
  whoCanMessage: 'who_can_message', allowMessageRequests: 'allow_message_requests', whoCanComment: 'who_can_comment',
  whoCanMention: 'who_can_mention', showActivity: 'show_activity', autoplay: 'autoplay', autoplayCellular: 'autoplay_cellular',
  dataSaver: 'data_saver', videoQuality: 'video_quality', startMuted: 'start_muted', preloadNext: 'preload_next',
  captionsDefault: 'captions_default', reduceMotion: 'reduce_motion', textScale: 'text_scale', notifLikes: 'notif_likes',
  notifComments: 'notif_comments', notifFollows: 'notif_follows', notifMessages: 'notif_messages',
  notifCommunities: 'notif_communities', notifEvents: 'notif_events', notifPush: 'notif_push',
  hideLockscreenContent: 'hide_lockscreen_content', preferredLanguages: 'preferred_languages', declaredInterests: 'declared_interests',
};

export function serializeSettings(s: any) {
  const out: Record<string, any> = {};
  for (const [k, col] of Object.entries(SETTINGS_COLS)) {
    let val = s?.[col];
    if (k === 'preferredLanguages' || k === 'declaredInterests') { try { val = JSON.parse(val || '[]'); } catch { val = []; } }
    out[k] = val;
  }
  out.recommendationsResetAt = toIso(s?.recommendations_reset_at);
  return out;
}

export function socialRouter(): Router {
  const r = Router();

  // Contexte de session: identité School Haïti + profil social + capacités CampusLink
  r.get('/me', handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const capabilities = {
      isMember: v.scope === 'SCHOOL',
      isMinor: v.isMinor,
      canModerate: isAnyModerator(v),
      isPlatformAdmin: isPlatformAdmin(v),
      canPublishOfficial: Boolean(v.organizationId && v.publisherOrgIds.includes(v.organizationId)),
      canPostPublic: v.scope === 'SCHOOL' && !v.isMinor,
      accountStatus: v.accountStatus,
      restrictedUntil: v.restrictedUntil,
    };
    if (v.scope !== 'SCHOOL') return res.json({ scope: v.scope, capabilities, profile: null, settings: null });
    const row = await resolveUser(v, v.id);
    const settings = await q1(sql`SELECT * FROM cl_settings WHERE user_id = ${v.id}`);
    const unread = await q1(sql`
      SELECT
        (SELECT COUNT(*) FROM cl_notifications WHERE user_id = ${v.id} AND is_read = FALSE)::int AS notifications,
        (SELECT COUNT(*) FROM cl_conversation_members cm JOIN cl_conversations c ON c.id = cm.conversation_id
          WHERE cm.user_id = ${v.id} AND cm.state = 'ACTIVE' AND EXISTS (
            SELECT 1 FROM cl_messages m WHERE m.conversation_id = c.id AND m.sender_id <> ${v.id} AND m.status = 'SENT'
              AND (cm.last_read_at IS NULL OR m.created_at > cm.last_read_at)))::int AS conversations,
        (SELECT COUNT(*) FROM cl_conversation_members WHERE user_id = ${v.id} AND state = 'REQUEST')::int AS message_requests,
        (SELECT COUNT(*) FROM cl_follows WHERE following_id = ${v.id} AND status = 'PENDING')::int AS follow_requests
    `);
    res.json({ scope: 'SCHOOL', capabilities, profile: await serializeProfile(row, v), settings: serializeSettings(settings), unread });
  }));

  r.patch('/me/profile', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const body = profilePatch.parse(req.body || {});
    const current = await q1(sql`SELECT * FROM cl_profiles WHERE user_id = ${v.id}`);
    if (body.displayName !== undefined) {
      if (current.is_verified && body.displayName !== current.display_name) fail(403, 'Le nom d’un compte vérifié ne peut être modifié que par l’administration.', 'VERIFIED_LOCKED');
      assertCleanText(body.displayName, v);
    }
    if (body.bio !== undefined) assertCleanText(body.bio, v);
    if (body.handle !== undefined && body.handle.toLowerCase() !== String(current.handle).toLowerCase()) {
      const taken = await q1(sql`SELECT 1 FROM cl_profiles WHERE LOWER(handle) = LOWER(${body.handle}) AND user_id <> ${v.id}`);
      if (taken) fail(409, 'Cet identifiant est déjà utilisé.', 'HANDLE_TAKEN');
      assertCleanText(body.handle, v);
    }
    if (body.avatarMediaId) {
      const m = await q1(sql`SELECT id FROM cl_media WHERE id = ${body.avatarMediaId} AND owner_id = ${v.id} AND kind = 'IMAGE' AND purpose = 'AVATAR' AND status IN ('UPLOADED', 'READY')`);
      if (!m) fail(400, 'Photo invalide.', 'BAD_MEDIA');
      await q(sql`UPDATE cl_media SET purpose = 'AVATAR', status = 'READY' WHERE id = ${m.id}`);
    }
    if (body.isPrivate === false && v.isMinor) fail(403, 'Les comptes élèves mineurs restent privés pour leur sécurité.', 'MINOR_PRIVATE');
    if (body.links && v.isMinor) fail(403, 'Les liens externes ne sont pas disponibles pour les comptes mineurs.', 'MINOR_LINKS');
    if (body.links) for (const l of body.links) if (!/^https:\/\//i.test(l.url)) fail(400, 'Les liens doivent commencer par https://', 'BAD_LINK');

    await q(sql`
      UPDATE cl_profiles SET
        display_name = COALESCE(${body.displayName ?? null}, display_name),
        handle = COALESCE(${body.handle ?? null}, handle),
        bio = COALESCE(${body.bio ?? null}, bio),
        avatar_media_id = ${body.avatarMediaId === undefined ? sql`avatar_media_id` : body.avatarMediaId},
        links = COALESCE(${body.links ? JSON.stringify(body.links) : null}, links),
        is_private = COALESCE(${body.isPrivate ?? null}, is_private),
        show_institution = COALESCE(${body.showInstitution ?? null}, show_institution),
        show_role = COALESCE(${body.showRole ?? null}, show_role),
        updated_at = NOW()
      WHERE user_id = ${v.id}
    `);
    // Passage en public: les demandes en attente deviennent des abonnements acceptés.
    if (body.isPrivate === false && current.is_private) {
      await q(sql`UPDATE cl_follows SET status = 'ACCEPTED', updated_at = NOW() WHERE following_id = ${v.id} AND status = 'PENDING'`);
    }
    res.json({ profile: await serializeProfile(await resolveUser(v, v.id), v) });
  }));

  r.patch('/me/settings', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const body = settingsPatch.parse(req.body || {});
    if (v.isMinor) {
      if (body.whoCanMessage === 'EVERYONE') fail(403, 'Pour les comptes mineurs, les messages sont limités aux abonnés ou relations mutuelles.', 'MINOR_MESSAGES');
      if (body.whoCanMention === 'EVERYONE') fail(403, 'Pour les comptes mineurs, les mentions sont limitées aux abonnés.', 'MINOR_MENTIONS');
      if (body.allowMessageRequests === true) fail(403, 'Les demandes de messages restent désactivées pour les comptes mineurs.', 'MINOR_REQUESTS');
    }
    for (const [key, value] of Object.entries(body)) {
      const col = SETTINGS_COLS[key];
      if (!col || value === undefined) continue;
      const stored = Array.isArray(value) ? JSON.stringify(value) : value;
      await q(sql`UPDATE cl_settings SET ${sql.raw(col)} = ${stored}, updated_at = NOW() WHERE user_id = ${v.id}`);
    }
    const s = await q1(sql`SELECT * FROM cl_settings WHERE user_id = ${v.id}`);
    res.json({ settings: serializeSettings(s) });
  }));

  r.post('/me/recommendations/reset', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    await q(sql`UPDATE cl_settings SET recommendations_reset_at = NOW() WHERE user_id = ${v.id}`);
    await q(sql`DELETE FROM cl_feedback WHERE user_id = ${v.id} AND kind = 'NOT_INTERESTED'`);
    res.json({ ok: true });
  }));

  r.get('/users/:key', handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const row = await resolveUser(v, String(req.params.key));
    if (!row) fail(404, 'Profil introuvable ou non disponible.', 'NOT_FOUND');
    res.json({ profile: await serializeProfile(row, v) });
  }));

  r.get('/users/:key/posts', handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const row = await resolveUser(v, String(req.params.key));
    if (!row) fail(404, 'Profil introuvable.', 'NOT_FOUND');
    const tab = String(req.query.tab || 'posts');
    const before = typeof req.query.cursor === 'string' && req.query.cursor ? req.query.cursor : null;
    let where;
    if (tab === 'mentions') {
      if (row.user_id !== v.id) fail(403, 'Les mentions ne sont visibles que par la personne concernée.', 'FORBIDDEN');
      where = sql`EXISTS (SELECT 1 FROM cl_mentions mt WHERE mt.post_id = p.id AND mt.mentioned_user_id = ${row.user_id}) AND p.status = 'AVAILABLE'`;
    } else {
      where = sql`p.author_id = ${row.user_id} AND p.status = 'AVAILABLE' AND p.kind ${tab === 'videos' ? sql`= 'VIDEO'` : sql`<> 'TEXT'`}`;
    }
    const rows = await q(sql`${postSelect(v)} WHERE ${where} AND ${visiblePostSql(v)}
      ${before ? sql`AND p.published_at < ${before}` : sql``} ORDER BY p.published_at DESC LIMIT 24`);
    res.json({ items: rows.map((x) => serializePost(x, v)), nextCursor: rows.length === 24 ? toIso(rows[rows.length - 1].published_at) : null });
  }));

  async function listRelations(req: ClRequest, res: any, direction: 'followers' | 'following') {
    const v = req.viewer!;
    const row = await resolveUser(v, String(req.params.key));
    if (!row) fail(404, 'Profil introuvable.', 'NOT_FOUND');
    if (row.user_id !== v.id && row.is_private && (await followStatus(v.id, row.user_id)) !== 'ACCEPTED') {
      fail(403, 'Ce compte est privé.', 'PRIVATE');
    }
    const search = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 40) : '';
    const join = direction === 'followers' ? sql`f.follower_id = p.user_id AND f.following_id = ${row.user_id}` : sql`f.following_id = p.user_id AND f.follower_id = ${row.user_id}`;
    const items = await q(sql`
      SELECT p.user_id, p.handle, p.display_name, p.avatar_media_id, p.is_verified,
        (SELECT status FROM cl_follows x WHERE x.follower_id = ${v.id} AND x.following_id = p.user_id) AS my_follow
      FROM cl_follows f JOIN cl_profiles p ON ${join}
      WHERE f.status = 'ACCEPTED' AND p.account_status <> 'SUSPENDED'
        AND (p.is_minor = FALSE OR p.organization_id = ${v.organizationId || '__none__'} OR p.user_id = ${v.id})
        AND NOT EXISTS (SELECT 1 FROM cl_blocks b WHERE (b.blocker_id = ${v.id} AND b.blocked_id = p.user_id) OR (b.blocker_id = p.user_id AND b.blocked_id = ${v.id}))
        ${search ? sql`AND (p.handle ILIKE ${'%' + search + '%'} OR p.display_name ILIKE ${'%' + search + '%'})` : sql``}
      ORDER BY f.created_at DESC LIMIT 100
    `);
    res.json({
      items: items.map((x) => ({ id: x.user_id, handle: x.handle, displayName: x.display_name, avatarUrl: mediaUrl(x.avatar_media_id), isVerified: x.is_verified, followStatus: x.user_id === v.id ? 'SELF' : x.my_follow || 'NONE' })),
      canRemove: direction === 'followers' && row.user_id === v.id,
    });
  }
  r.get('/users/:key/followers', handler((req, res) => listRelations(req, res, 'followers')));
  r.get('/users/:key/following', handler((req, res) => listRelations(req, res, 'following')));

  r.post('/users/:key/follow', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    assertCanAct(v, 'FOLLOW');
    const row = await resolveUser(v, String(req.params.key));
    if (!row || row.user_id === v.id) fail(404, 'Profil introuvable.', 'NOT_FOUND');
    const existing = await followStatus(v.id, row.user_id);
    if (existing === 'ACCEPTED' || existing === 'PENDING') return res.json({ followStatus: existing });
    const status = row.is_private ? 'PENDING' : 'ACCEPTED';
    await q(sql`
      INSERT INTO cl_follows (follower_id, following_id, status) VALUES (${v.id}, ${row.user_id}, ${status})
      ON CONFLICT (follower_id, following_id) DO UPDATE SET status = EXCLUDED.status, updated_at = NOW()
    `);
    await notify({ userId: row.user_id, actorId: v.id, type: status === 'PENDING' ? 'FOLLOW_REQUEST' : 'FOLLOW', entityType: 'USER', entityId: v.id });
    res.json({ followStatus: status });
  }));

  r.delete('/users/:key/follow', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const target = await q1(sql`SELECT user_id FROM cl_profiles WHERE user_id = ${req.params.key} OR LOWER(handle) = LOWER(${req.params.key})`);
    if (target) await q(sql`DELETE FROM cl_follows WHERE follower_id = ${v.id} AND following_id = ${target.user_id}`);
    res.json({ followStatus: 'NONE' });
  }));

  r.get('/follow-requests', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const items = await q(sql`
      SELECT p.user_id, p.handle, p.display_name, p.avatar_media_id, f.created_at FROM cl_follows f JOIN cl_profiles p ON p.user_id = f.follower_id
      WHERE f.following_id = ${v.id} AND f.status = 'PENDING' ORDER BY f.created_at DESC LIMIT 100
    `);
    res.json({ items: items.map((x) => ({ id: x.user_id, handle: x.handle, displayName: x.display_name, avatarUrl: mediaUrl(x.avatar_media_id), requestedAt: toIso(x.created_at) })) });
  }));

  r.post('/follow-requests/:followerId/:decision', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const decision = req.params.decision === 'accept' ? 'ACCEPTED' : req.params.decision === 'reject' ? 'REJECTED' : null;
    if (!decision) fail(400, 'Décision invalide.', 'BAD_DECISION');
    const updated = decision === 'ACCEPTED'
      ? await q(sql`
          UPDATE cl_follows AS f SET status = ${decision}, updated_at = NOW()
          FROM users requester, users recipient, organizations org
          WHERE f.follower_id = ${req.params.followerId}
            AND f.following_id = ${v.id} AND f.status = 'PENDING'
            AND requester.id = f.follower_id AND requester.is_active = TRUE
            AND requester.organization_id = ${v.organizationId}
            AND recipient.id = f.following_id AND recipient.is_active = TRUE
            AND recipient.organization_id = ${v.organizationId}
            AND org.id = ${v.organizationId} AND org.status = 'ACTIVE'
            AND NOT EXISTS (
              SELECT 1 FROM cl_blocks b
              WHERE (b.blocker_id = f.follower_id AND b.blocked_id = f.following_id)
                 OR (b.blocker_id = f.following_id AND b.blocked_id = f.follower_id)
            )
          RETURNING f.follower_id
        `)
      : await q(sql`
          UPDATE cl_follows SET status = ${decision}, updated_at = NOW()
          WHERE follower_id = ${req.params.followerId}
            AND following_id = ${v.id} AND status = 'PENDING'
          RETURNING follower_id
        `);
    if (!updated.length) fail(404, 'Demande introuvable.', 'NOT_FOUND');
    if (decision === 'ACCEPTED') await notify({ userId: String(req.params.followerId), actorId: v.id, type: 'FOLLOW_ACCEPTED', entityType: 'USER', entityId: v.id });
    await q(sql`UPDATE cl_notifications SET is_read = TRUE WHERE user_id = ${v.id} AND type = 'FOLLOW_REQUEST' AND actor_id = ${req.params.followerId}`);
    res.json({ status: decision });
  }));

  r.delete('/followers/:followerId', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    await q(sql`DELETE FROM cl_follows WHERE follower_id = ${req.params.followerId} AND following_id = ${v.id}`);
    res.json({ ok: true });
  }));

  r.post('/users/:id/block', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const target = await q1(sql`SELECT user_id FROM cl_profiles WHERE user_id = ${req.params.id}`);
    if (!target || target.user_id === v.id) fail(404, 'Profil introuvable.', 'NOT_FOUND');
    await q(sql`INSERT INTO cl_blocks (blocker_id, blocked_id) VALUES (${v.id}, ${target.user_id}) ON CONFLICT DO NOTHING`);
    await q(sql`DELETE FROM cl_follows WHERE (follower_id = ${v.id} AND following_id = ${target.user_id}) OR (follower_id = ${target.user_id} AND following_id = ${v.id})`);
    res.json({ blocked: true });
  }));

  r.delete('/users/:id/block', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    await q(sql`DELETE FROM cl_blocks WHERE blocker_id = ${v.id} AND blocked_id = ${req.params.id}`);
    res.json({ blocked: false });
  }));

  r.get('/blocks', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const items = await q(sql`SELECT p.user_id, p.handle, p.display_name, p.avatar_media_id, b.created_at FROM cl_blocks b JOIN cl_profiles p ON p.user_id = b.blocked_id WHERE b.blocker_id = ${v.id} ORDER BY b.created_at DESC`);
    res.json({ items: items.map((x) => ({ id: x.user_id, handle: x.handle, displayName: x.display_name, avatarUrl: mediaUrl(x.avatar_media_id), blockedAt: toIso(x.created_at) })) });
  }));

  r.post('/users/:id/hide', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const target = await q1(sql`SELECT user_id FROM cl_profiles WHERE user_id = ${req.params.id}`);
    if (!target || target.user_id === v.id) fail(404, 'Profil introuvable.', 'NOT_FOUND');
    await q(sql`INSERT INTO cl_hidden_creators (user_id, creator_id) VALUES (${v.id}, ${target.user_id}) ON CONFLICT DO NOTHING`);
    res.json({ hidden: true });
  }));

  r.delete('/users/:id/hide', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    await q(sql`DELETE FROM cl_hidden_creators WHERE user_id = ${v.id} AND creator_id = ${req.params.id}`);
    res.json({ hidden: false });
  }));

  r.get('/hidden-creators', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const items = await q(sql`SELECT p.user_id, p.handle, p.display_name, p.avatar_media_id FROM cl_hidden_creators h JOIN cl_profiles p ON p.user_id = h.creator_id WHERE h.user_id = ${v.id}`);
    res.json({ items: items.map((x) => ({ id: x.user_id, handle: x.handle, displayName: x.display_name, avatarUrl: mediaUrl(x.avatar_media_id) })) });
  }));

  r.put('/hashtags/:tag/follow', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const tag = String(req.params.tag).toLowerCase().replace(/^#/, '').slice(0, 40);
    if (!/^[\p{L}\p{N}_]{2,40}$/u.test(tag)) fail(400, 'Hashtag invalide.', 'BAD_TAG');
    await q(sql`INSERT INTO cl_followed_hashtags (user_id, tag) VALUES (${v.id}, ${tag}) ON CONFLICT DO NOTHING`);
    res.json({ following: true });
  }));

  r.delete('/hashtags/:tag/follow', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    await q(sql`DELETE FROM cl_followed_hashtags WHERE user_id = ${v.id} AND tag = ${String(req.params.tag).toLowerCase()}`);
    res.json({ following: false });
  }));

  // Suggestions de personnes: relations réelles (mêmes établissements, abonnements communs)
  r.get('/people/suggestions', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const limit = clampInt(req.query.limit, 1, 30, 12);
    const items = await q(sql`
      SELECT p.user_id, p.handle, p.display_name, p.avatar_media_id, p.is_verified,
        (SELECT COUNT(*) FROM cl_follows a JOIN cl_follows b ON b.follower_id = a.following_id
          WHERE a.follower_id = ${v.id} AND a.status = 'ACCEPTED' AND b.following_id = p.user_id AND b.status = 'ACCEPTED')::int AS mutuals,
        (p.organization_id = ${v.organizationId}) AS same_org
      FROM cl_profiles p JOIN users u ON u.id = p.user_id
      WHERE p.user_id <> ${v.id} AND u.is_active = TRUE AND p.account_status = 'ACTIVE'
        AND (p.is_minor = FALSE OR p.organization_id = ${v.organizationId})
        AND NOT EXISTS (SELECT 1 FROM cl_follows f WHERE f.follower_id = ${v.id} AND f.following_id = p.user_id)
        AND NOT EXISTS (SELECT 1 FROM cl_blocks b WHERE (b.blocker_id = ${v.id} AND b.blocked_id = p.user_id) OR (b.blocker_id = p.user_id AND b.blocked_id = ${v.id}))
        AND EXISTS (SELECT 1 FROM cl_posts x WHERE x.author_id = p.user_id AND x.status = 'AVAILABLE')
      ORDER BY mutuals DESC, same_org DESC, p.is_verified DESC, p.created_at DESC
      LIMIT ${limit}
    `);
    res.json({ items: items.map((x) => ({ id: x.user_id, handle: x.handle, displayName: x.display_name, avatarUrl: mediaUrl(x.avatar_media_id), isVerified: x.is_verified, mutuals: x.mutuals, sameInstitution: x.same_org })) });
  }));

  return r;
}

export { resolveUser, serializeProfile, isBlockedEitherWay, loadTargetUser };
