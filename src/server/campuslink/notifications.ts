/**
 * CampusLink — notifications sociales (distinctes des notifications scolaires de School Haïti).
 */
import { Router } from 'express';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { ClRequest, handler, q, q1, requireMember, mediaUrl, toIso, newId, fail } from './core.ts';

const CATEGORIES = ['INTERACTIONS', 'FOLLOWS', 'MESSAGES', 'COMMUNITIES', 'EVENTS', 'INSTITUTIONS', 'SECURITY'];

export function notificationsRouter(): Router {
  const r = Router();

  r.get('/notifications/push/status', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const row = await q1(sql`SELECT COALESCE(s.notif_push, FALSE) AS enabled,
      (SELECT COUNT(*)::int FROM cl_push_devices d WHERE d.user_id = ${v.id} AND d.revoked_at IS NULL) AS devices
      FROM users u LEFT JOIN cl_settings s ON s.user_id = u.id WHERE u.id = ${v.id}`);
    res.json({ enabled: Boolean(row?.enabled), devices: row?.devices || 0 });
  }));

  r.post('/notifications/push/subscribe', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const body = z.object({
      endpoint: z.string().url().max(2048),
      keys: z.object({
        p256dh: z.string().min(80).max(120),
        auth: z.string().min(16).max(64),
      }),
    }).parse(req.body || {});
    const endpoint = new URL(body.endpoint);
    const allowedHosts = new Set(['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'push.services.mozilla.com', 'web.push.apple.com']);
    if (endpoint.protocol !== 'https:' || !allowedHosts.has(endpoint.hostname.toLowerCase())) {
      fail(400, 'Fournisseur de notifications non autorisé.', 'BAD_PUSH_ENDPOINT');
    }
    const inserted = await q(sql`
      INSERT INTO cl_push_devices (id, user_id, organization_id, endpoint, p256dh, auth_secret)
      VALUES (${newId('clpd')}, ${v.id}, ${v.organizationId}, ${body.endpoint}, ${body.keys.p256dh}, ${body.keys.auth})
      ON CONFLICT (endpoint) DO UPDATE SET
        organization_id = EXCLUDED.organization_id,
        p256dh = EXCLUDED.p256dh,
        auth_secret = EXCLUDED.auth_secret,
        revoked_at = NULL,
        last_seen_at = NOW()
      WHERE cl_push_devices.user_id = EXCLUDED.user_id
      RETURNING id
    `);
    if (!inserted.length) fail(409, 'Cet abonnement push est déjà associé à un autre compte.', 'PUSH_DEVICE_CONFLICT');
    await q(sql`
      INSERT INTO cl_settings (user_id, notif_push) VALUES (${v.id}, TRUE)
      ON CONFLICT (user_id) DO UPDATE SET notif_push = TRUE, updated_at = NOW()
    `);
    res.status(201).json({ enabled: true });
  }));

  r.post('/notifications/push/unsubscribe', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const body = z.object({ endpoint: z.string().url().max(2048) }).parse(req.body || {});
    await q(sql`DELETE FROM cl_push_devices WHERE user_id = ${v.id} AND endpoint = ${body.endpoint}`);
    const remaining = await q1<{ n: number }>(sql`SELECT COUNT(*)::int AS n FROM cl_push_devices WHERE user_id = ${v.id} AND revoked_at IS NULL`);
    if (!remaining?.n) {
      await q(sql`INSERT INTO cl_settings (user_id, notif_push) VALUES (${v.id}, FALSE)
        ON CONFLICT (user_id) DO UPDATE SET notif_push = FALSE, updated_at = NOW()`);
    }
    res.json({ enabled: Boolean(remaining?.n), devices: remaining?.n || 0 });
  }));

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
