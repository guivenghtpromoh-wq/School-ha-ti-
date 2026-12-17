/**
 * CampusLink — commentaires et réponses.
 * Contrôles: visibilité de la publication, paramètres du créateur (qui peut commenter),
 * blocages, filtrage du texte, droits de modification et suppression.
 */
import { Router } from 'express';
import { z } from 'zod';
import { sql } from 'drizzle-orm';
import {
  ClRequest, Viewer, handler, q, q1, fail, newId, requireMember, assertCanAct, visiblePostSql, assertCleanText,
  extractMentions, notify, mediaUrl, toIso, followStatus, canSeeUser, loadTargetUser, canModerateOrg, clAudit,
} from './core.ts';

const EDIT_WINDOW_MS = 15 * 60 * 1000;

function serializeComment(row: any, v: Viewer) {
  return {
    id: row.id,
    postId: row.post_id,
    parentId: row.parent_id,
    body: row.body,
    createdAt: toIso(row.created_at),
    editedAt: toIso(row.edited_at),
    author: { id: row.author_id, handle: row.handle, displayName: row.display_name, avatarUrl: mediaUrl(row.avatar_media_id), isVerified: Boolean(row.is_verified) },
    likes: row.like_count ?? 0,
    replies: row.reply_count ?? 0,
    viewer: {
      liked: Boolean(row.viewer_liked),
      isOwner: row.author_id === v.id,
      canEdit: row.author_id === v.id && Date.now() - new Date(row.created_at).getTime() < EDIT_WINDOW_MS,
      canDelete: row.author_id === v.id || row.post_author_id === v.id,
    },
  };
}

async function loadCommentablePost(v: Viewer, postId: string) {
  const post = await q1(sql`
    SELECT p.id, p.author_id, p.allow_comments, p.organization_id FROM cl_posts p JOIN cl_profiles ap ON ap.user_id = p.author_id
    WHERE p.id = ${postId} AND p.status = 'AVAILABLE' AND ${visiblePostSql(v)}
  `);
  if (!post) fail(404, 'Publication introuvable ou non autorisée.', 'NOT_FOUND');
  return post;
}

export function commentsRouter(): Router {
  const r = Router();

  r.get('/posts/:id/comments', handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const post = await loadCommentablePost(v, String(req.params.id));
    const parentId = typeof req.query.parentId === 'string' && req.query.parentId ? req.query.parentId : null;
    const before = typeof req.query.cursor === 'string' && req.query.cursor ? new Date(req.query.cursor) : null;
    const rows = await q(sql`
      SELECT c.*, ap.handle, ap.display_name, ap.avatar_media_id, ap.is_verified, ${post.author_id} AS post_author_id,
        (SELECT COUNT(*) FROM cl_comment_likes l WHERE l.comment_id = c.id)::int AS like_count,
        (SELECT COUNT(*) FROM cl_comments r WHERE r.parent_id = c.id AND r.status = 'VISIBLE')::int AS reply_count,
        EXISTS (SELECT 1 FROM cl_comment_likes l WHERE l.comment_id = c.id AND l.user_id = ${v.id}) AS viewer_liked
      FROM cl_comments c JOIN cl_profiles ap ON ap.user_id = c.author_id
      WHERE c.post_id = ${post.id} AND c.status = 'VISIBLE'
        AND ${parentId ? sql`c.parent_id = ${parentId}` : sql`c.parent_id IS NULL`}
        AND ap.account_status <> 'SUSPENDED'
        AND (ap.is_minor = FALSE OR ap.organization_id = ${v.organizationId || '__none__'})
        AND NOT EXISTS (SELECT 1 FROM cl_blocks b WHERE (b.blocker_id = ${v.id} AND b.blocked_id = c.author_id) OR (b.blocker_id = c.author_id AND b.blocked_id = ${v.id}))
        ${before && !Number.isNaN(before.getTime()) ? (parentId ? sql`AND c.created_at > ${before.toISOString()}` : sql`AND c.created_at < ${before.toISOString()}`) : sql``}
      ORDER BY c.created_at ${parentId ? sql`ASC` : sql`DESC`}
      LIMIT 30
    `);
    const items = rows.map((row) => serializeComment(row, v));
    res.json({ items, nextCursor: rows.length === 30 ? toIso(rows[rows.length - 1].created_at) : null, allowComments: post.allow_comments });
  }));

  r.post('/posts/:id/comments', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    assertCanAct(v, 'COMMENT');
    const body = z.object({ body: z.string().trim().min(1, 'Le commentaire est vide.').max(1000), parentId: z.string().max(64).nullish() }).parse(req.body || {});
    const post = await loadCommentablePost(v, String(req.params.id));
    if (!post.allow_comments) fail(403, 'Les commentaires sont désactivés pour cette publication.', 'COMMENTS_DISABLED');
    if (post.author_id !== v.id) {
      const s = await q1(sql`SELECT who_can_comment FROM cl_settings WHERE user_id = ${post.author_id}`);
      if (s?.who_can_comment === 'NOBODY') fail(403, 'Le créateur n’accepte pas de commentaires.', 'COMMENTS_DISABLED');
      if (s?.who_can_comment === 'FOLLOWERS' && (await followStatus(v.id, post.author_id)) !== 'ACCEPTED') {
        fail(403, 'Seuls les abonnés du créateur peuvent commenter.', 'FOLLOWERS_ONLY');
      }
    }
    assertCleanText(body.body, v);
    let parent: any = null;
    if (body.parentId) {
      parent = await q1(sql`SELECT id, author_id, parent_id FROM cl_comments WHERE id = ${body.parentId} AND post_id = ${post.id} AND status = 'VISIBLE'`);
      if (!parent) fail(404, 'Commentaire parent introuvable.', 'PARENT_NOT_FOUND');
      // Les réponses restent à un seul niveau pour garder les discussions lisibles.
      if (parent.parent_id) parent = await q1(sql`SELECT id, author_id, parent_id FROM cl_comments WHERE id = ${parent.parent_id}`);
    }
    const recent = await q1<{ n: number }>(sql`SELECT COUNT(*)::int AS n FROM cl_comments WHERE author_id = ${v.id} AND created_at > NOW() - INTERVAL '1 minute'`);
    if ((recent?.n || 0) >= 10) fail(429, 'Tu commentes trop vite. Patiente un instant.', 'RATE_LIMIT');

    const id = newId('clc');
    await q(sql`INSERT INTO cl_comments (id, post_id, author_id, parent_id, body) VALUES (${id}, ${post.id}, ${v.id}, ${parent?.id || null}, ${body.body})`);

    await notify({ userId: post.author_id, actorId: v.id, type: parent ? 'REPLY' : 'COMMENT', entityType: 'POST', entityId: post.id, data: { commentId: id } });
    if (parent && parent.author_id !== post.author_id) {
      await notify({ userId: parent.author_id, actorId: v.id, type: 'REPLY', entityType: 'POST', entityId: post.id, data: { commentId: id } });
    }
    for (const handle of extractMentions(body.body)) {
      const target = await q1(sql`SELECT p.user_id, s.who_can_mention FROM cl_profiles p JOIN cl_settings s ON s.user_id = p.user_id WHERE LOWER(p.handle) = ${handle}`);
      if (!target || target.user_id === v.id || target.who_can_mention === 'NOBODY') continue;
      if (target.who_can_mention === 'FOLLOWERS' && (await followStatus(v.id, target.user_id)) !== 'ACCEPTED') continue;
      if (!(await canSeeUser(v, await loadTargetUser(target.user_id)))) continue;
      await q(sql`INSERT INTO cl_mentions (id, post_id, comment_id, mentioned_user_id, author_id) VALUES (${newId('clmt')}, ${post.id}, ${id}, ${target.user_id}, ${v.id})`);
      await notify({ userId: target.user_id, actorId: v.id, type: 'MENTION', entityType: 'POST', entityId: post.id, data: { commentId: id } });
    }

    const row = await q1(sql`
      SELECT c.*, ap.handle, ap.display_name, ap.avatar_media_id, ap.is_verified, ${post.author_id} AS post_author_id, 0 AS like_count, 0 AS reply_count, FALSE AS viewer_liked
      FROM cl_comments c JOIN cl_profiles ap ON ap.user_id = c.author_id WHERE c.id = ${id}
    `);
    res.status(201).json({ comment: serializeComment(row, v) });
  }));

  r.patch('/comments/:id', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    assertCanAct(v, 'COMMENT');
    const body = z.object({ body: z.string().trim().min(1).max(1000) }).parse(req.body || {});
    const c = await q1(sql`SELECT * FROM cl_comments WHERE id = ${req.params.id} AND status = 'VISIBLE'`);
    if (!c || c.author_id !== v.id) fail(404, 'Commentaire introuvable.', 'NOT_FOUND');
    if (Date.now() - new Date(c.created_at).getTime() > EDIT_WINDOW_MS) fail(403, 'Un commentaire ne peut être modifié que pendant 15 minutes.', 'EDIT_WINDOW');
    assertCleanText(body.body, v);
    await q(sql`UPDATE cl_comments SET body = ${body.body}, edited_at = NOW() WHERE id = ${c.id}`);
    res.json({ ok: true, body: body.body });
  }));

  r.delete('/comments/:id', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const c = await q1(sql`SELECT c.*, p.author_id AS post_author_id, p.organization_id FROM cl_comments c JOIN cl_posts p ON p.id = c.post_id WHERE c.id = ${req.params.id}`);
    if (!c) fail(404, 'Commentaire introuvable.', 'NOT_FOUND');
    const isAuthor = c.author_id === v.id;
    const isPostOwner = c.post_author_id === v.id;
    if (!isAuthor && !isPostOwner && !canModerateOrg(v, c.organization_id)) fail(403, 'Action non autorisée.', 'FORBIDDEN');
    await q(sql`UPDATE cl_comments SET status = 'REMOVED' WHERE id = ${c.id}`);
    if (!isAuthor) await clAudit(req, { action: 'COMMENT_REMOVED', entityType: 'COMMENT', entityId: c.id, reason: isPostOwner ? 'Retiré par le créateur de la publication' : 'Modération' });
    res.json({ ok: true });
  }));

  r.put('/comments/:id/like', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const c = await q1(sql`SELECT c.id, c.author_id, c.post_id FROM cl_comments c WHERE c.id = ${req.params.id} AND c.status = 'VISIBLE'`);
    if (!c) fail(404, 'Commentaire introuvable.', 'NOT_FOUND');
    await loadCommentablePost(v, c.post_id);
    const ins = await q(sql`INSERT INTO cl_comment_likes (comment_id, user_id) VALUES (${c.id}, ${v.id}) ON CONFLICT DO NOTHING RETURNING comment_id`);
    if (ins.length) await notify({ userId: c.author_id, actorId: v.id, type: 'COMMENT_LIKE', entityType: 'POST', entityId: c.post_id, data: { commentId: c.id } });
    const n = await q1(sql`SELECT COUNT(*)::int AS n FROM cl_comment_likes WHERE comment_id = ${c.id}`);
    res.json({ liked: true, likes: n?.n || 0 });
  }));

  r.delete('/comments/:id/like', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    await q(sql`DELETE FROM cl_comment_likes WHERE comment_id = ${req.params.id} AND user_id = ${v.id}`);
    const n = await q1(sql`SELECT COUNT(*)::int AS n FROM cl_comment_likes WHERE comment_id = ${req.params.id}`);
    res.json({ liked: false, likes: n?.n || 0 });
  }));

  return r;
}
