/**
 * CampusLink — notifications sociales (distinctes des notifications scolaires de School Haïti).
 */
import { Router } from 'express';
import { sql } from 'drizzle-orm';
import { ClRequest, handler, q, q1, requireMember, mediaUrl, toIso } from './core.ts';

const CATEGORIES = ['INTERACTIONS', 'FOLLOWS', 'MESSAGES', 'COMMUNITIES', 'EVENTS', 'INSTITUTIONS', 'SECURITY'];

export function notificationsRouter(): Router {
  const r = Router();

  r.get('/notifications', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const category = CATEGORIES.includes(String(req.query.category)) ? String(req.query.category) : null;
    const cursor = typeof req.query.cursor === 'string' && req.query.cursor ? req.query.cursor : null;
    const rows = await q(sql`
      SELECT n.*, p.handle, p.display_name, p.avatar_media_id,
        cp.title AS post_title, cp.cover_media_id AS post_cover, cp.status AS post_status
      FROM cl_notifications n
      LEFT JOIN cl_profiles p ON p.user_id = n.actor_id
      LEFT JOIN cl_posts cp ON n.entity_type = 'POST' AND cp.id = n.entity_id
      WHERE n.user_id = ${v.id} ${category ? sql`AND n.category = ${category}` : sql``}
        AND (n.actor_id IS NULL OR NOT EXISTS (SELECT 1 FROM cl_blocks b WHERE (b.blocker_id = ${v.id} AND b.blocked_id = n.actor_id) OR (b.blocker_id = n.actor_id AND b.blocked_id = ${v.id})))
        ${cursor ? sql`AND n.created_at < ${cursor}` : sql``}
      ORDER BY n.created_at DESC LIMIT 40
    `);
    res.json({
      items: rows.map((n) => {
        let data: any = {};
        try { data = JSON.parse(n.data || '{}'); } catch { data = {}; }
        return {
          id: n.id,
          type: n.type,
          category: n.category,
          entityType: n.entity_type,
          entityId: n.entity_id,
          data,
          isRead: n.is_read,
          createdAt: toIso(n.created_at),
          actor: n.actor_id ? { id: n.actor_id, handle: n.handle, displayName: n.display_name, avatarUrl: mediaUrl(n.avatar_media_id) } : null,
          post: n.entity_type === 'POST' && n.post_status && n.post_status !== 'REMOVED' ? { title: n.post_title, coverUrl: mediaUrl(n.post_cover) } : null,
        };
      }),
      nextCursor: rows.length === 40 ? toIso(rows[rows.length - 1].created_at) : null,
    });
  }));

  r.get('/notifications/unread', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const byCat = await q(sql`SELECT category, COUNT(*)::int AS n FROM cl_notifications WHERE user_id = ${v.id} AND is_read = FALSE GROUP BY category`);
    const conv = await q1(sql`
      SELECT
        (SELECT COUNT(*) FROM cl_conversation_members cm WHERE cm.user_id = ${v.id} AND cm.state = 'ACTIVE' AND EXISTS (
          SELECT 1 FROM cl_messages m WHERE m.conversation_id = cm.conversation_id AND m.sender_id <> ${v.id} AND m.status = 'SENT'
            AND (cm.last_read_at IS NULL OR m.created_at > cm.last_read_at)))::int AS conversations,
        (SELECT COUNT(*) FROM cl_conversation_members WHERE user_id = ${v.id} AND state = 'REQUEST')::int AS requests
    `);
    const categories: Record<string, number> = {};
    let total = 0;
    for (const row of byCat) {
      categories[row.category] = row.n;
      if (row.category !== 'MESSAGES') total += row.n;
    }
    res.json({ notifications: total, categories, conversations: conv?.conversations || 0, messageRequests: conv?.requests || 0, inbox: total + (conv?.conversations || 0) + (conv?.requests || 0) });
  }));

  r.post('/notifications/read', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String).slice(0, 200) : null;
    const category = CATEGORIES.includes(String(req.body?.category)) ? String(req.body.category) : null;
    if (ids && ids.length) {
      for (const id of ids) await q(sql`UPDATE cl_notifications SET is_read = TRUE WHERE id = ${id} AND user_id = ${v.id}`);
    } else {
      await q(sql`UPDATE cl_notifications SET is_read = TRUE WHERE user_id = ${v.id} AND category <> 'MESSAGES' ${category ? sql`AND category = ${category}` : sql``}`);
    }
    res.json({ ok: true });
  }));

  r.delete('/notifications/:id', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    await q(sql`DELETE FROM cl_notifications WHERE id = ${req.params.id} AND user_id = ${v.id}`);
    res.json({ ok: true });
  }));

  return r;
}
