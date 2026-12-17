/**
 * CampusLink — messagerie privée chiffrée de bout en bout.
 *
 * Le serveur ne stocke que des messages chiffrés (ECDH + AES-GCM, clés gérées par School Haïti
 * côté appareil). Aucune route ne permet à une direction, un enseignant ou un administrateur
 * de lire une conversation. Un signalement peut inclure des extraits fournis volontairement
 * par la personne qui signale.
 */
import { Router } from 'express';
import { z } from 'zod';
import { sql } from 'drizzle-orm';
import {
  ClRequest, Viewer, handler, q, q1, fail, newId, requireMember, assertCanAct, notify, mediaUrl, toIso,
  canSeeUser, loadTargetUser, followStatus, isBlockedEitherWay,
} from './core.ts';

export interface MessagePermission { allowed: boolean; mode?: 'DIRECT' | 'REQUEST'; code?: string; message?: string }

const CAMPUSLINK_SCHOOL_ROLES = new Set([
  'DIRECTION', 'ADMINISTRATION', 'COMPTABILITE', 'RH',
  'SERVICES_SCOLAIRES', 'PROFESSEUR', 'ELEVE', 'PARENT',
]);

function isKnownSchoolRole(role: unknown): role is string {
  return typeof role === 'string' && CAMPUSLINK_SCHOOL_ROLES.has(role);
}

/** Règles d'accès à la messagerie (source unique, réutilisée par les tests). */
export async function messagePermission(v: Viewer, targetId: string): Promise<MessagePermission> {
  if (targetId === v.id) return { allowed: false, code: 'SELF', message: 'Tu ne peux pas t’écrire à toi-même.' };
  const target = await loadTargetUser(targetId);
  if (!target || !(await canSeeUser(v, target))) return { allowed: false, code: 'NOT_FOUND', message: 'Utilisateur introuvable.' };
  if (!isKnownSchoolRole(v.schoolRole) || !isKnownSchoolRole(target.role) || ((v.schoolRole === 'ELEVE') !== (target.role === 'ELEVE'))) {
    return { allowed: false, code: 'ROLE_BOUNDARY', message: 'Les messages privés entre élèves et adultes ne sont pas autorisés.' };
  }
  if (target.account_status !== 'ACTIVE') return { allowed: false, code: 'UNAVAILABLE', message: 'Ce compte ne peut pas recevoir de messages.' };
  const settings = await q1(sql`SELECT who_can_message, allow_message_requests FROM cl_settings WHERE user_id = ${targetId}`);
  const iFollow = (await followStatus(v.id, targetId)) === 'ACCEPTED';
  const theyFollow = (await followStatus(targetId, v.id)) === 'ACCEPTED';
  const mutual = iFollow && theyFollow;

  // Protection des mineurs: relation mutuelle ET même établissement, dans les deux sens.
  if (v.isMinor || target.is_minor) {
    if (!mutual || target.organization_id !== v.organizationId) {
      return { allowed: false, code: 'MINOR_PROTECTION', message: 'Pour protéger les mineurs, les messages sont possibles uniquement entre abonnés mutuels du même établissement.' };
    }
  }
  const rule = settings?.who_can_message || 'FOLLOWERS';
  if (rule === 'NOBODY') return { allowed: false, code: 'CLOSED', message: 'Cette personne n’accepte pas de messages.' };
  const direct = rule === 'EVERYONE' || (rule === 'FOLLOWERS' && iFollow) || (rule === 'MUTUAL' && mutual);
  if (direct) return { allowed: true, mode: 'DIRECT' };
  if (settings?.allow_message_requests && !target.is_minor && !v.isMinor) return { allowed: true, mode: 'REQUEST' };
  return { allowed: false, code: 'NOT_ALLOWED', message: 'Cette personne limite qui peut lui écrire.' };
}

async function loadMembership(v: Viewer, conversationId: string) {
  const me = await q1(sql`SELECT * FROM cl_conversation_members WHERE conversation_id = ${conversationId} AND user_id = ${v.id}`);
  if (!me) fail(404, 'Conversation introuvable.', 'NOT_FOUND');
  const peer = await q1(sql`
    SELECT m.*, p.handle, p.display_name, p.avatar_media_id, p.is_verified, p.account_status, u.public_key_e2ee, u.role AS school_role
    FROM cl_conversation_members m JOIN cl_profiles p ON p.user_id = m.user_id JOIN users u ON u.id = m.user_id
    WHERE m.conversation_id = ${conversationId} AND m.user_id <> ${v.id} LIMIT 1
  `);
  if (!peer || !isKnownSchoolRole(v.schoolRole) || !isKnownSchoolRole(peer.school_role) || ((v.schoolRole === 'ELEVE') !== (peer.school_role === 'ELEVE'))) {
    fail(404, 'Conversation introuvable.', 'NOT_FOUND');
  }
  return { me, peer };
}

function serializeMessage(m: any, v: Viewer) {
  return {
    id: m.id,
    senderId: m.sender_id,
    mine: m.sender_id === v.id,
    ciphertext: m.status === 'DELETED' ? '' : m.ciphertext,
    iv: m.status === 'DELETED' ? '' : m.iv,
    senderPublicKey: m.sender_public_key,
    recipientPublicKey: m.recipient_public_key,
    replyToId: m.reply_to_id,
    status: m.status,
    createdAt: toIso(m.created_at),
  };
}

export function messagingRouter(): Router {
  const r = Router();

  r.get('/conversations', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const state = ['ACTIVE', 'REQUEST', 'ARCHIVED'].includes(String(req.query.state)) ? String(req.query.state) : 'ACTIVE';
    const roleBoundary = !isKnownSchoolRole(v.schoolRole)
      ? sql`FALSE`
      : v.schoolRole === 'ELEVE'
        ? sql`peer_user.role = 'ELEVE'`
        : sql`peer_user.role IN ('DIRECTION', 'ADMINISTRATION', 'COMPTABILITE', 'RH', 'SERVICES_SCOLAIRES', 'PROFESSEUR', 'PARENT')`;
    const rows = await q(sql`
      SELECT c.id, c.last_message_at, me.state, me.last_read_at,
        p.user_id AS peer_id, p.handle, p.display_name, p.avatar_media_id, p.is_verified,
        lm.id AS lm_id, lm.sender_id AS lm_sender, lm.ciphertext AS lm_ct, lm.iv AS lm_iv, lm.sender_public_key AS lm_spk,
        lm.recipient_public_key AS lm_rpk, lm.status AS lm_status, lm.created_at AS lm_at,
        (SELECT COUNT(*) FROM cl_messages x WHERE x.conversation_id = c.id AND x.sender_id <> ${v.id} AND x.status = 'SENT'
          AND (me.last_read_at IS NULL OR x.created_at > me.last_read_at))::int AS unread
      FROM cl_conversation_members me
      JOIN cl_conversations c ON c.id = me.conversation_id
      JOIN cl_conversation_members pm ON pm.conversation_id = c.id AND pm.user_id <> ${v.id}
      JOIN cl_profiles p ON p.user_id = pm.user_id
      JOIN users peer_user ON peer_user.id = pm.user_id
      LEFT JOIN LATERAL (SELECT * FROM cl_messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) lm ON TRUE
      WHERE me.user_id = ${v.id} AND me.state = ${state}
        AND NOT EXISTS (SELECT 1 FROM cl_blocks b WHERE b.blocker_id = ${v.id} AND b.blocked_id = p.user_id)
        AND ${roleBoundary}
      ORDER BY c.last_message_at DESC LIMIT 100
    `);
    res.json({
      items: rows.map((x) => ({
        id: x.id,
        state: x.state,
        unread: x.unread,
        lastMessageAt: toIso(x.last_message_at),
        peer: { id: x.peer_id, handle: x.handle, displayName: x.display_name, avatarUrl: mediaUrl(x.avatar_media_id), isVerified: x.is_verified },
        lastMessage: x.lm_id ? serializeMessage({ id: x.lm_id, sender_id: x.lm_sender, ciphertext: x.lm_ct, iv: x.lm_iv, sender_public_key: x.lm_spk, recipient_public_key: x.lm_rpk, status: x.lm_status, created_at: x.lm_at }, v) : null,
      })),
    });
  }));

  r.get('/messages/permission/:userId', requireMember, handler(async (req: ClRequest, res) => {
    res.json(await messagePermission(req.viewer!, String(req.params.userId)));
  }));

  r.post('/conversations', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    assertCanAct(v, 'MESSAGE');
    const { userId } = z.object({ userId: z.string().min(1).max(64) }).parse(req.body || {});
    const existing = await q1(sql`
      SELECT a.conversation_id FROM cl_conversation_members a JOIN cl_conversation_members b ON b.conversation_id = a.conversation_id
      WHERE a.user_id = ${v.id} AND b.user_id = ${userId} LIMIT 1
    `);
    const perm = await messagePermission(v, userId);
    if (existing) {
      const mine = await q1(sql`SELECT state FROM cl_conversation_members WHERE conversation_id = ${existing.conversation_id} AND user_id = ${v.id}`);
      if (mine?.state === 'ARCHIVED') await q(sql`UPDATE cl_conversation_members SET state = 'ACTIVE' WHERE conversation_id = ${existing.conversation_id} AND user_id = ${v.id}`);
      if (!perm.allowed && perm.code !== 'NOT_ALLOWED') fail(403, perm.message || 'Action non autorisée.', perm.code);
      return res.json({ id: existing.conversation_id, created: false });
    }
    if (!perm.allowed) fail(403, perm.message || 'Action non autorisée.', perm.code);
    const id = newId('clcv');
    await q(sql`INSERT INTO cl_conversations (id, created_by) VALUES (${id}, ${v.id})`);
    await q(sql`INSERT INTO cl_conversation_members (conversation_id, user_id, state, last_read_at) VALUES (${id}, ${v.id}, 'ACTIVE', NOW())`);
    await q(sql`INSERT INTO cl_conversation_members (conversation_id, user_id, state) VALUES (${id}, ${userId}, ${perm.mode === 'DIRECT' ? 'ACTIVE' : 'REQUEST'})`);
    res.status(201).json({ id, created: true, mode: perm.mode });
  }));

  r.get('/conversations/:id', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const { me, peer } = await loadMembership(v, String(req.params.id));
    const blocked = await isBlockedEitherWay(v.id, peer.user_id);
    const perm = blocked ? { allowed: false } : await messagePermission(v, peer.user_id);
    const peerAccepted = peer.state !== 'REQUEST' && peer.state !== 'DECLINED';
    res.json({
      id: me.conversation_id,
      state: me.state,
      peerState: peer.state === 'DECLINED' ? 'REQUEST' : peer.state, // ne révèle pas un refus
      peer: { id: peer.user_id, handle: peer.handle, displayName: peer.display_name, avatarUrl: mediaUrl(peer.avatar_media_id), isVerified: peer.is_verified, publicKey: peer.public_key_e2ee || '' },
      canSend: !blocked && me.state !== 'REQUEST' && me.state !== 'DECLINED' && peer.account_status === 'ACTIVE' && (peerAccepted || perm.allowed),
      blocked,
    });
  }));

  r.get('/conversations/:id/messages', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const { me } = await loadMembership(v, String(req.params.id));
    const before = typeof req.query.before === 'string' && req.query.before ? req.query.before : null;
    const rows = await q(sql`
      SELECT * FROM cl_messages WHERE conversation_id = ${me.conversation_id} ${before ? sql`AND created_at < ${before}` : sql``}
      ORDER BY created_at DESC LIMIT 50
    `);
    res.json({ items: rows.reverse().map((m) => serializeMessage(m, v)), hasMore: rows.length === 50 });
  }));

  r.post('/conversations/:id/messages', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    assertCanAct(v, 'MESSAGE');
    const body = z.object({
      ciphertext: z.string().min(8).max(16000),
      iv: z.string().min(8).max(64),
      senderPublicKey: z.string().min(10).max(2000),
      recipientPublicKey: z.string().min(10).max(2000),
      replyToId: z.string().max(64).nullish(),
    }).parse(req.body || {});
    const { me, peer } = await loadMembership(v, String(req.params.id));
    if (me.state === 'REQUEST' || me.state === 'DECLINED') fail(403, 'Accepte la demande avant de répondre.', 'REQUEST_PENDING');
    if (await isBlockedEitherWay(v.id, peer.user_id)) fail(403, 'Impossible d’envoyer un message à cette personne.', 'BLOCKED');
    if (peer.account_status !== 'ACTIVE') fail(403, 'Ce compte ne peut pas recevoir de messages.', 'UNAVAILABLE');
    // Les règles mineurs et confidentialité sont réévaluées à chaque envoi.
    const perm = await messagePermission(v, peer.user_id);
    const peerAccepted = peer.state === 'ACTIVE' || peer.state === 'ARCHIVED';
    if (!perm.allowed && (!peerAccepted || perm.code !== 'NOT_ALLOWED')) fail(403, perm.message || 'Action non autorisée.', perm.code);
    if (peer.state === 'DECLINED') fail(403, 'Cette personne n’accepte pas de messages.', 'NOT_ALLOWED');
    if (peer.state === 'REQUEST') {
      const sent = await q1(sql`SELECT COUNT(*)::int AS n FROM cl_messages WHERE conversation_id = ${me.conversation_id} AND sender_id = ${v.id}`);
      if ((sent?.n || 0) >= 3) fail(429, 'Attends que ta demande soit acceptée avant d’envoyer d’autres messages.', 'REQUEST_LIMIT');
    }
    const myKey = await q1(sql`SELECT public_key_e2ee FROM users WHERE id = ${v.id}`);
    if (!myKey?.public_key_e2ee || myKey.public_key_e2ee !== body.senderPublicKey) fail(409, 'Clé de chiffrement de l’appareil non synchronisée. Reconnecte-toi.', 'KEY_MISMATCH');
    if (!peer.public_key_e2ee || peer.public_key_e2ee !== body.recipientPublicKey) fail(409, 'La clé de ton correspondant a changé. Recharge la conversation.', 'PEER_KEY_CHANGED');
    const recent = await q1(sql`SELECT COUNT(*)::int AS n FROM cl_messages WHERE sender_id = ${v.id} AND created_at > NOW() - INTERVAL '1 minute'`);
    if ((recent?.n || 0) >= 30) fail(429, 'Trop de messages en peu de temps.', 'RATE_LIMIT');
    if (body.replyToId) {
      const rep = await q1(sql`SELECT 1 FROM cl_messages WHERE id = ${body.replyToId} AND conversation_id = ${me.conversation_id}`);
      if (!rep) body.replyToId = null;
    }
    const id = newId('clmsg');
    await q(sql`
      INSERT INTO cl_messages (id, conversation_id, sender_id, ciphertext, iv, sender_public_key, recipient_public_key, reply_to_id)
      VALUES (${id}, ${me.conversation_id}, ${v.id}, ${body.ciphertext}, ${body.iv}, ${body.senderPublicKey}, ${body.recipientPublicKey}, ${body.replyToId || null})
    `);
    await q(sql`UPDATE cl_conversations SET last_message_at = NOW() WHERE id = ${me.conversation_id}`);
    await q(sql`UPDATE cl_conversation_members SET last_read_at = NOW(), state = CASE WHEN state = 'ARCHIVED' THEN 'ACTIVE' ELSE state END WHERE conversation_id = ${me.conversation_id} AND user_id = ${v.id}`);
    if (peer.state === 'ARCHIVED') await q(sql`UPDATE cl_conversation_members SET state = 'ACTIVE' WHERE conversation_id = ${me.conversation_id} AND user_id = ${peer.user_id}`);
    // La notification ne contient jamais le contenu du message.
    await notify({ userId: peer.user_id, actorId: v.id, type: peer.state === 'REQUEST' ? 'MESSAGE_REQUEST' : 'MESSAGE', entityType: 'CONVERSATION', entityId: me.conversation_id });
    const row = await q1(sql`SELECT * FROM cl_messages WHERE id = ${id}`);
    res.status(201).json({ message: serializeMessage(row, v) });
  }));

  r.post('/conversations/:id/:action', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const action = String(req.params.action);
    const { me } = await loadMembership(v, String(req.params.id));
    const next: Record<string, string> = { accept: 'ACTIVE', decline: 'DECLINED', archive: 'ARCHIVED', unarchive: 'ACTIVE' };
    if (action === 'read') {
      await q(sql`UPDATE cl_conversation_members SET last_read_at = NOW() WHERE conversation_id = ${me.conversation_id} AND user_id = ${v.id}`);
      await q(sql`UPDATE cl_notifications SET is_read = TRUE WHERE user_id = ${v.id} AND entity_type = 'CONVERSATION' AND entity_id = ${me.conversation_id}`);
      return res.json({ ok: true });
    }
    if (!next[action]) fail(404, 'Action inconnue.', 'NOT_FOUND');
    if ((action === 'accept' || action === 'decline') && me.state !== 'REQUEST') fail(400, 'Aucune demande en attente.', 'NOT_REQUEST');
    if (action === 'archive' && me.state === 'REQUEST') fail(400, 'Réponds d’abord à la demande.', 'IS_REQUEST');
    await q(sql`UPDATE cl_conversation_members SET state = ${next[action]}, last_read_at = NOW() WHERE conversation_id = ${me.conversation_id} AND user_id = ${v.id}`);
    res.json({ state: next[action] });
  }));

  r.delete('/messages/:id', requireMember, handler(async (req: ClRequest, res) => {
    const v = req.viewer!;
    const updated = await q(sql`
      UPDATE cl_messages SET status = 'DELETED', ciphertext = '', iv = '' WHERE id = ${req.params.id} AND sender_id = ${v.id} AND status = 'SENT' RETURNING id
    `);
    if (!updated.length) fail(404, 'Message introuvable.', 'NOT_FOUND');
    res.json({ ok: true });
  }));

  return r;
}
