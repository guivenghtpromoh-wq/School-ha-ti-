import { Router, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { AuthenticatedRequest, requireAuth } from './auth.ts';
import { logAudit } from './audit.ts';
import { canCampusLinkDirectContact } from './campusLinkContactPolicy.ts';

export const campusLinkMessagingRouter = Router();

campusLinkMessagingRouter.use('/social/messages/conversations/:conversationId', requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL') return next();
    const result = await db.execute(sql`
      SELECT u.id, u.role
      FROM social_conversations c
      JOIN social_conversation_members mine
        ON mine.conversation_id = c.id AND mine.user_id = ${actor.id} AND mine.left_at IS NULL
      JOIN social_conversation_members member
        ON member.conversation_id = c.id AND member.left_at IS NULL
      JOIN users u ON u.id = member.user_id AND u.is_active = TRUE
      JOIN organizations o ON o.id = u.organization_id AND o.status = 'ACTIVE'
      WHERE c.id = ${req.params.conversationId} AND c.conversation_type = 'DIRECT'
    `);
    const participants = rowsOf(result);
    if (participants.length) {
      const own = participants.find((person: any) => person.id === actor.id);
      if (!own || participants.length !== 2 || !canCampusLinkDirectContact(own.role, participants.find((person: any) => person.id !== actor.id)?.role)) {
        return res.status(404).json({ error: 'Conversation introuvable.' });
      }
    }
    return next();
  } catch (error) {
    console.error('CampusLink direct conversation policy check failed:', error);
    return res.status(503).json({ error: 'La vérification de confidentialité est temporairement indisponible.' });
  }
});

function rowsOf(result: any): any[] {
  return result?.rows || result || [];
}

async function activeMember(userId: string, organizationId: string) {
  const result = await db.execute(sql`
    SELECT u.id, u.organization_id AS "organizationId", u.full_name AS "fullName",
      u.role, u.avatar_url AS "avatarUrl", u.public_key_e2ee AS "publicKeyE2ee"
    FROM users u JOIN organizations o ON o.id = u.organization_id
    WHERE u.id = ${userId} AND u.organization_id = ${organizationId}
      AND u.is_active = TRUE AND o.status = 'ACTIVE'
    LIMIT 1
  `);
  return rowsOf(result)[0] || null;
}

async function isBlocked(a: string, b: string) {
  const result = await db.execute(sql`
    SELECT id FROM social_blocks
    WHERE (blocker_id = ${a} AND blocked_id = ${b})
       OR (blocker_id = ${b} AND blocked_id = ${a})
    LIMIT 1
  `);
  return rowsOf(result).length > 0;
}

// Same-school member directory only; never exposes contact details or cross-school accounts.
campusLinkMessagingRouter.get('/social/messages/members', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const orgId = actor.organizationId;
    const actorMember = orgId ? await activeMember(actor.id, orgId) : null;
    if (actor.scope !== 'SCHOOL' || !orgId || !actorMember?.role) return res.status(403).json({ error: 'Accès réservé aux membres actifs d’un établissement.' });
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    const result = await db.execute(sql`
      SELECT u.id, u.full_name AS "fullName", u.role, u.avatar_url AS "avatarUrl",
        EXISTS (
          SELECT 1 FROM campuslink_friend_requests fr
          WHERE fr.status = 'ACCEPTED' AND fr.organization_id = ${orgId}
            AND ((fr.requester_id = ${actor.id} AND fr.recipient_id = u.id)
              OR (fr.requester_id = u.id AND fr.recipient_id = ${actor.id}))
        ) AS "isFriend",
        EXISTS (
          SELECT 1 FROM campuslink_friend_requests pending
          WHERE pending.status = 'PENDING' AND pending.organization_id = ${orgId}
            AND pending.requester_id = ${actor.id} AND pending.recipient_id = u.id
        ) AS "hasPendingRequest"
      FROM users u
      JOIN organizations o ON o.id = u.organization_id AND o.status = 'ACTIVE'
      WHERE u.organization_id = ${orgId} AND u.is_active = TRUE AND u.id <> ${actor.id}
        AND (${q} = '' OR u.full_name ILIKE ${'%' + q + '%'})
        AND ((${actorMember.role} = 'ELEVE' AND u.role = 'ELEVE') OR (${actorMember.role} <> 'ELEVE' AND u.role IS NOT NULL AND u.role <> 'ELEVE'))
        AND NOT EXISTS (
          SELECT 1 FROM social_blocks b
          WHERE (b.blocker_id = ${actor.id} AND b.blocked_id = u.id)
             OR (b.blocker_id = u.id AND b.blocked_id = ${actor.id})
        )
      ORDER BY u.full_name ASC
      LIMIT 30
    `);
    return res.json({ items: rowsOf(result) });
  } catch (error: any) {
    console.error('CampusLink member directory failed:', error);
    return res.status(500).json({ error: 'Impossible de charger les membres pour le moment.' });
  }
});

// Inbox/outbox for contact requests.
campusLinkMessagingRouter.get('/social/friend-requests', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const actorMember = actor.organizationId ? await activeMember(actor.id, actor.organizationId) : null;
    if (actor.scope !== 'SCHOOL' || !actor.organizationId || !actorMember?.role) return res.status(403).json({ error: 'Accès réservé aux membres actifs d’un établissement.' });
    const direction = req.query.direction === 'sent' ? 'sent' : 'received';
    const ownerColumn = direction === 'sent' ? 'requester_id' : 'recipient_id';
    const peerColumn = direction === 'sent' ? 'recipient_id' : 'requester_id';
    const result = await db.execute(sql`
      SELECT fr.id, fr.status, fr.created_at AS "createdAt",
        u.id AS "userId", u.full_name AS "fullName", u.role, u.avatar_url AS "avatarUrl"
      FROM campuslink_friend_requests fr
      JOIN users u ON u.id = fr.${sql.raw(peerColumn)}
        AND u.organization_id = fr.organization_id AND u.is_active = TRUE
      JOIN organizations o ON o.id = u.organization_id AND o.status = 'ACTIVE'
      WHERE fr.${sql.raw(ownerColumn)} = ${actor.id}
        AND fr.organization_id = ${actor.organizationId}
      ORDER BY fr.created_at DESC
      LIMIT 50
    `);
    return res.json({ items: rowsOf(result).filter((item: any) => canCampusLinkDirectContact(actorMember.role, item.role)) });
  } catch (error: any) {
    console.error('CampusLink friend request list failed:', error);
    return res.status(500).json({ error: 'Impossible de charger les demandes.' });
  }
});

campusLinkMessagingRouter.post('/social/friend-requests/:userId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    const orgId = actor.organizationId;
    const targetId = req.params.userId;
    const actorMember = orgId ? await activeMember(actor.id, orgId) : null;
    if (actor.scope !== 'SCHOOL' || !orgId || !actorMember?.role) return res.status(403).json({ error: 'Accès réservé aux membres actifs d’un établissement.' });
    if (!targetId || targetId.length > 160 || targetId === actor.id) return res.status(400).json({ error: 'Destinataire invalide.' });
    const target = await activeMember(targetId, orgId);
    if (!target || await isBlocked(actor.id, targetId)) return res.status(404).json({ error: 'Membre introuvable ou indisponible.' });
    if (!canCampusLinkDirectContact(actorMember.role, target.role)) return res.status(403).json({ error: 'Les demandes de contact privées entre élèves et adultes ne sont pas autorisées.' });
    const existing = await db.execute(sql`
      SELECT id, status FROM campuslink_friend_requests
      WHERE organization_id = ${orgId} AND requester_id = ${actor.id} AND recipient_id = ${targetId}
      LIMIT 1
    `);
    const previous = rowsOf(existing)[0];
    if (previous?.status === 'ACCEPTED') return res.status(409).json({ error: 'Vous êtes déjà en contact.' });
    if (previous?.status === 'PENDING') return res.status(409).json({ error: 'Une demande est déjà en attente.' });
    const reverse = await db.execute(sql`
      SELECT id, status FROM campuslink_friend_requests
      WHERE organization_id = ${orgId} AND requester_id = ${targetId} AND recipient_id = ${actor.id} AND status = 'PENDING'
      LIMIT 1
    `);
    if (rowsOf(reverse).length) return res.status(409).json({ error: 'Cette personne vous a déjà envoyé une demande. Acceptez-la depuis vos demandes reçues.' });
    const id = previous?.id || 'cfr_' + crypto.randomUUID();
    if (previous) {
      const reactivated = await db.execute(sql`UPDATE campuslink_friend_requests SET status = 'PENDING', updated_at = CURRENT_TIMESTAMP
        WHERE id = ${id} AND organization_id = ${orgId} AND status IN ('DECLINED','CANCELLED') RETURNING id`);
      if (!rowsOf(reactivated).length) return res.status(409).json({ error: 'La demande a déjà changé. Actualisez la liste.' });
    } else {
      await db.execute(sql`INSERT INTO campuslink_friend_requests (id, organization_id, requester_id, recipient_id) VALUES (${id}, ${orgId}, ${actor.id}, ${targetId})`);
    }
    await logAudit({ organizationId: orgId, userId: actor.id, action: 'CAMPUSLINK_FRIEND_REQUEST_SENT', entity: 'CAMPUSLINK_FRIEND_REQUEST', entityId: id, details: 'Demande de contact envoyée.' });
    return res.status(201).json({ id, status: 'PENDING', recipient: { id: target.id, fullName: target.fullName, role: target.role, avatarUrl: target.avatarUrl } });
  } catch (error: any) {
    if (error?.code === '23505' || error?.cause?.code === '23505') {
      return res.status(409).json({ error: 'Une demande de contact existe déjà pour cette personne.' });
    }
    console.error('CampusLink friend request create failed:', error);
    return res.status(500).json({ error: 'Impossible d’envoyer la demande.' });
  }
});

campusLinkMessagingRouter.patch('/social/friend-requests/:requestId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const actor = req.user!;
    if (actor.scope !== 'SCHOOL' || !actor.organizationId || !await activeMember(actor.id, actor.organizationId)) return res.status(403).json({ error: 'Accès réservé aux membres actifs d’un établissement.' });
    const action = req.body?.action;
    if (!['ACCEPT','DECLINE','CANCEL'].includes(action)) return res.status(400).json({ error: 'Action invalide.' });
    const result = await db.execute(sql`
      SELECT id, requester_id AS "requesterId", recipient_id AS "recipientId", status
      FROM campuslink_friend_requests
      WHERE id = ${req.params.requestId} AND organization_id = ${actor.organizationId}
      LIMIT 1
    `);
    const request = rowsOf(result)[0];
    if (!request || request.status !== 'PENDING') return res.status(404).json({ error: 'Demande introuvable ou déjà traitée.' });
    const isRecipient = request.recipientId === actor.id;
    const isRequester = request.requesterId === actor.id;
    if ((action === 'CANCEL' && !isRequester) || (action !== 'CANCEL' && !isRecipient)) return res.status(403).json({ error: 'Vous ne pouvez pas traiter cette demande.' });
    if (action === 'ACCEPT' && await isBlocked(request.requesterId, request.recipientId)) return res.status(403).json({ error: 'La demande ne peut pas être acceptée.' });
    const status = action === 'ACCEPT' ? 'ACCEPTED' : action === 'DECLINE' ? 'DECLINED' : 'CANCELLED';
    const updated = status === 'ACCEPTED'
      ? await db.execute(sql`
          UPDATE campuslink_friend_requests fr SET status = ${status}, updated_at = CURRENT_TIMESTAMP
          WHERE fr.id = ${request.id} AND fr.organization_id = ${actor.organizationId} AND fr.status = 'PENDING'
            AND EXISTS (
              SELECT 1 FROM users requester
              JOIN organizations requester_org ON requester_org.id = requester.organization_id
              WHERE requester.id = fr.requester_id
                AND requester.organization_id = fr.organization_id
                AND requester.is_active = TRUE AND requester_org.status = 'ACTIVE'
            )
            AND EXISTS (
              SELECT 1 FROM users recipient
              JOIN organizations recipient_org ON recipient_org.id = recipient.organization_id
              WHERE recipient.id = fr.recipient_id
                AND recipient.organization_id = fr.organization_id
                AND recipient.is_active = TRUE AND recipient_org.status = 'ACTIVE'
            )
            AND EXISTS (
              SELECT 1 FROM users requester_role
              JOIN users recipient_role ON recipient_role.id = fr.recipient_id
              WHERE requester_role.id = fr.requester_id
                AND ((requester_role.role = 'ELEVE' AND recipient_role.role = 'ELEVE')
                  OR (requester_role.role <> 'ELEVE' AND requester_role.role IS NOT NULL
                    AND recipient_role.role <> 'ELEVE' AND recipient_role.role IS NOT NULL))
            )
            AND NOT EXISTS (
              SELECT 1 FROM social_blocks b
              WHERE (b.blocker_id = fr.requester_id AND b.blocked_id = fr.recipient_id)
                 OR (b.blocker_id = fr.recipient_id AND b.blocked_id = fr.requester_id)
            )
          RETURNING fr.id
        `)
      : await db.execute(sql`
          UPDATE campuslink_friend_requests SET status = ${status}, updated_at = CURRENT_TIMESTAMP
          WHERE id = ${request.id} AND organization_id = ${actor.organizationId} AND status = 'PENDING'
          RETURNING id
        `);
    if (!rowsOf(updated).length) return res.status(409).json({ error: 'Cette demande vient d’être traitée. Actualisez la liste.' });
    await logAudit({ organizationId: actor.organizationId, userId: actor.id, action: 'CAMPUSLINK_FRIEND_REQUEST_' + status, entity: 'CAMPUSLINK_FRIEND_REQUEST', entityId: request.id, details: 'Demande de contact traitée.' });
    return res.json({ id: request.id, status });
  } catch (error: any) {
    console.error('CampusLink friend request update failed:', error);
    return res.status(500).json({ error: 'Impossible de traiter la demande.' });
  }
});

// Intercepts the legacy direct-conversation route: only accepted contacts may start a 1:1 chat.
campusLinkMessagingRouter.post(['/conversations', '/social/messages/conversations'], requireAuth, async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    // The CampusLink social API owns social_conversations; this middleware only authorizes
    // the request before the downstream handler creates or retrieves that conversation.
    if (req.path === '/social/messages/conversations') {
      if (req.body?.type === 'GROUP' || Array.isArray(req.body?.memberIds)) return next();
      const recipientId = typeof req.body?.recipientId === 'string'
        ? req.body.recipientId
        : typeof req.body?.userId === 'string' ? req.body.userId : '';
      if (!recipientId) return next();
      const actor = req.user!;
      const orgId = actor.organizationId;
      if (actor.scope !== 'SCHOOL' || !orgId || !await activeMember(actor.id, orgId)) return res.status(403).json({ error: 'Messagerie réservée aux membres actifs d’un établissement.' });
      if (recipientId.length > 160 || recipientId === actor.id) return res.status(400).json({ error: 'Destinataire invalide.' });
      const actorMember = await activeMember(actor.id, orgId);
      const peer = await activeMember(recipientId, orgId);
      if (!peer || await isBlocked(actor.id, recipientId)) return res.status(404).json({ error: 'Destinataire introuvable ou indisponible.' });
      if (!canCampusLinkDirectContact(actorMember?.role, peer.role)) return res.status(403).json({ error: 'Les conversations privées entre élèves et adultes ne sont pas autorisées.' });
      const friendship = await db.execute(sql`
        SELECT id FROM campuslink_friend_requests
        WHERE status = 'ACCEPTED' AND organization_id = ${orgId}
          AND ((requester_id = ${actor.id} AND recipient_id = ${recipientId})
            OR (requester_id = ${recipientId} AND recipient_id = ${actor.id}))
        LIMIT 1
      `);
      if (!rowsOf(friendship).length) return res.status(403).json({ error: 'Envoyez une demande de contact et attendez son acceptation avant de démarrer une conversation.' });
      return next();
    }

    // Preserve the legacy school-messaging group workflow; enforce accepted contacts for direct chats.
    if (req.body?.type === 'GROUP' || Array.isArray(req.body?.memberIds)) return next();
    if (typeof req.body?.recipientId !== 'string') {
      if (typeof req.body?.userId === 'string') return res.status(403).json({ error: 'Les conversations privées nécessitent une demande de contact acceptée.' });
      return next();
    }
    const actor = req.user!;
    const orgId = actor.organizationId;
    const recipientId = req.body.recipientId;
    if (actor.scope !== 'SCHOOL' || !orgId || !await activeMember(actor.id, orgId)) return res.status(403).json({ error: 'Messagerie réservée aux membres actifs d’un établissement.' });
    if (!recipientId || recipientId.length > 160 || recipientId === actor.id) return res.status(400).json({ error: 'Destinataire invalide.' });
    const actorMember = await activeMember(actor.id, orgId);
    const peer = await activeMember(recipientId, orgId);
    if (!peer || await isBlocked(actor.id, recipientId)) return res.status(404).json({ error: 'Destinataire introuvable ou indisponible.' });
    if (!canCampusLinkDirectContact(actorMember?.role, peer.role)) return res.status(403).json({ error: 'Les conversations privées entre élèves et adultes ne sont pas autorisées.' });
    const friendship = await db.execute(sql`
      SELECT id FROM campuslink_friend_requests
      WHERE status = 'ACCEPTED' AND organization_id = ${orgId}
        AND ((requester_id = ${actor.id} AND recipient_id = ${recipientId})
          OR (requester_id = ${recipientId} AND recipient_id = ${actor.id}))
      LIMIT 1
    `);
    if (!rowsOf(friendship).length) return res.status(403).json({ error: 'Envoyez une demande de contact et attendez son acceptation avant de démarrer une conversation.' });
    // Lock both participant rows in a stable order so simultaneous legacy requests cannot create duplicates.
    const outcome = await db.transaction(async (tx) => {
      await tx.execute(sql`
        SELECT id FROM users
        WHERE id IN (${actor.id}, ${recipientId})
        ORDER BY id
        FOR UPDATE
      `);
      const existing = await tx.execute(sql`
        SELECT c.id FROM conversations c
        JOIN conversation_members mine ON mine.conversation_id = c.id AND mine.user_id = ${actor.id}
        JOIN conversation_members peer ON peer.conversation_id = c.id AND peer.user_id = ${recipientId}
        WHERE c.organization_id = ${orgId} AND c.is_group = FALSE
        LIMIT 1
      `);
      const found = rowsOf(existing)[0];
      if (found) return { id: found.id, created: false };
      const id = 'cnv_' + crypto.randomUUID();
      await tx.execute(sql`INSERT INTO conversations (id, organization_id, is_group, name) VALUES (${id}, ${orgId}, FALSE, '')`);
      await tx.execute(sql`INSERT INTO conversation_members (id, conversation_id, user_id) VALUES
        (${'cm_' + crypto.randomUUID()}, ${id}, ${actor.id}),
        (${'cm_' + crypto.randomUUID()}, ${id}, ${recipientId})`);
      return { id, created: true };
    });
    if (outcome.created) {
      await logAudit({ organizationId: orgId, userId: actor.id, action: 'CAMPUSLINK_DIRECT_CONVERSATION_CREATED', entity: 'CONVERSATION', entityId: outcome.id, details: 'Conversation directe créée entre contacts acceptés.' });
    }
    return res.status(outcome.created ? 201 : 200).json({ id: outcome.id, organizationId: orgId, isGroup: false, name: '', members: [{ id: actor.id, fullName: actor.fullName, role: actor.role, publicKeyE2ee: actor.publicKeyE2ee }, peer] });
  } catch (error: any) {
    console.error('CampusLink conversation creation failed:', error);
    return res.status(500).json({ error: 'Impossible de créer la conversation.' });
  }
});
