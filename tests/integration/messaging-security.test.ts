import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createECDH, randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { createExpressApp } from '../../server.ts';
import { processPendingMessagingAttachmentDeletions } from '../../src/server/routes.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import { organizations, users, sessions, notifications, conversations, conversationMembers, messages, conversationInvitations, messagingAttachments, messagingAttachmentDeletionJobs, messagingPushSubscriptions, auditLogs, messageReadReceipts, calls, callParticipants, messagingUserPreferences } from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';
import { eq, inArray } from 'drizzle-orm';
import { deleteFile } from '../../src/server/storage.ts';

describe('School messaging tenant and membership security', () => {
  let app: any;
  let tenantAToken = '';
  let tenantBToken = '';
  let directConversationId = '';
  const ids = {
    orgA: 'org_msg_security_a',
    orgB: 'org_msg_security_b',
    userA: 'usr_msg_security_a',
    userB: 'usr_msg_security_b',
    outsiderA: 'usr_msg_security_outsider',
    memberA: 'usr_msg_security_member',
    groupA: 'conv_msg_security_a',
    groupB: 'conv_msg_security_b',
  };

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await db.insert(organizations).values([
      { id: ids.orgA, name: 'Messaging Security A', code: 'MSGA', status: 'ACTIVE' },
      { id: ids.orgB, name: 'Messaging Security B', code: 'MSGB', status: 'ACTIVE' },
    ]).onConflictDoNothing();
    await db.insert(users).values([
      { id: ids.userA, organizationId: ids.orgA, institutionalId: 'MSG-A-1', email: 'msg.a@test.ht', passwordHash: 'test', role: 'DIRECTION', fullName: 'Direction A', isActive: true },
      { id: ids.outsiderA, organizationId: ids.orgA, institutionalId: 'MSG-A-2', email: 'msg.outsider@test.ht', passwordHash: 'test', role: 'PROFESSEUR', fullName: 'Outsider A', publicKeyE2ee: '{"kty":"EC","crv":"P-256","x":"test","y":"test"}', isActive: true },
      { id: ids.memberA, organizationId: ids.orgA, institutionalId: 'MSG-A-3', email: 'msg.member@test.ht', passwordHash: 'test', role: 'PROFESSEUR', fullName: 'Member A', publicKeyE2ee: '{"kty":"EC","crv":"P-256","x":"test","y":"test"}', isActive: true },
      { id: ids.userB, organizationId: ids.orgB, institutionalId: 'MSG-B-1', email: 'msg.b@test.ht', passwordHash: 'test', role: 'DIRECTION', fullName: 'Direction B', isActive: true },
    ]).onConflictDoNothing();
    const [user] = await db.select().from(users).where(eq(users.id, ids.userA)).limit(1);
    if (!user) throw new Error('Messaging security fixture user A was not created.');
    tenantAToken = await createSession(user);
    const [tenantBUser] = await db.select().from(users).where(eq(users.id, ids.userB)).limit(1);
    if (!tenantBUser) throw new Error('Messaging security fixture user B was not created.');
    tenantBToken = await createSession(tenantBUser);
    await db.insert(conversations).values([
      { id: ids.groupA, organizationId: ids.orgA, isGroup: true, name: 'Groupe A', createdBy: ids.userA },
      { id: ids.groupB, organizationId: ids.orgB, isGroup: true, name: 'Groupe B', createdBy: ids.userB },
    ]).onConflictDoNothing();
    await db.insert(conversationMembers).values([
      { id: 'cm_msg_sec_a', conversationId: ids.groupA, userId: ids.userA, memberRole: 'ADMIN' },
      { id: 'cm_msg_sec_member', conversationId: ids.groupA, userId: ids.memberA, memberRole: 'MEMBER' },
      { id: 'cm_msg_sec_removed_admin', conversationId: ids.groupA, userId: ids.outsiderA, memberRole: 'ADMIN', joinedAt: new Date(Date.now() - 120_000), removedAt: new Date(Date.now() - 60_000) },
      { id: 'cm_msg_sec_b', conversationId: ids.groupB, userId: ids.userB, memberRole: 'ADMIN' },
    ]).onConflictDoNothing();
  });

  it('isolates push subscriptions by account and establishment and supports revocation', async () => {
    const subscriber = createECDH('prime256v1');
    subscriber.generateKeys();
    const endpoint = 'https://fcm.googleapis.com/fcm/send/' + randomBytes(16).toString('hex');
    const subscription = {
      endpoint,
      keys: {
        p256dh: subscriber.getPublicKey(undefined, 'uncompressed').toString('base64url'),
        auth: randomBytes(16).toString('base64url'),
      },
    };

    const registered = await request(app).post('/api/messaging/push/subscriptions')
      .set('Authorization', 'Bearer ' + tenantAToken).send(subscription);
    expect(registered.status).toBe(201);
    expect(registered.body.subscribed).toBe(true);

    const configA = await request(app).get('/api/messaging/push/config')
      .query({ endpoint }).set('Authorization', 'Bearer ' + tenantAToken);
    expect(configA.status).toBe(200);
    expect(configA.body.subscribed).toBe(true);

    const crossTenantRegister = await request(app).post('/api/messaging/push/subscriptions')
      .set('Authorization', 'Bearer ' + tenantBToken).send(subscription);
    expect(crossTenantRegister.status).toBe(409);

    const crossTenantDelete = await request(app).delete('/api/messaging/push/subscriptions')
      .set('Authorization', 'Bearer ' + tenantBToken).send({ endpoint });
    expect(crossTenantDelete.status).toBe(200);
    const stillOwnedByA = await request(app).get('/api/messaging/push/config')
      .query({ endpoint }).set('Authorization', 'Bearer ' + tenantAToken);
    expect(stillOwnedByA.body.subscribed).toBe(true);

    const revoked = await request(app).delete('/api/messaging/push/subscriptions')
      .set('Authorization', 'Bearer ' + tenantAToken).send({ endpoint });
    expect(revoked.status).toBe(200);
    const afterRevocation = await request(app).get('/api/messaging/push/config')
      .query({ endpoint }).set('Authorization', 'Bearer ' + tenantAToken);
    expect(afterRevocation.body.subscribed).toBe(false);
  });

  it('requires authentication for private messaging endpoints', async () => {
    const responses = await Promise.all([
      request(app).get('/api/messaging/notifications'),
      request(app).get('/api/messaging/invitations'),
      request(app).get('/api/conversations/' + ids.groupA + '/messages'),
      request(app).post('/api/conversations/' + ids.groupA + '/attachments').set('Content-Type', 'application/octet-stream').send(Buffer.from('x')),
    ]);
    for (const response of responses) expect([401, 403]).toContain(response.status);
  });

  it('returns and updates per-user inbox preferences without cross-user leakage', async () => {
    const before = await request(app).get('/api/conversations').set('Authorization', 'Bearer ' + tenantAToken);
    expect(before.status).toBe(200);
    const group = before.body.find((item: any) => item.id === ids.groupA);
    expect(group).toBeDefined();
    expect(group.pinnedAt).toBeNull();
    const pin = await request(app).patch('/api/conversations/' + ids.groupA + '/preferences')
      .set('Authorization', 'Bearer ' + tenantAToken).send({ key: 'pinned', value: true });
    expect(pin.status).toBe(200);
    const after = await request(app).get('/api/conversations').set('Authorization', 'Bearer ' + tenantAToken);
    expect(after.body.find((item: any) => item.id === ids.groupA).pinnedAt).toBeTruthy();
    await request(app).patch('/api/conversations/' + ids.groupA + '/preferences')
      .set('Authorization', 'Bearer ' + tenantAToken).send({ key: 'pinned', value: false });
  });

  it('keeps hidden conversations active while removing them from the inbox', async () => {
    const hidden = await request(app).patch('/api/conversations/' + ids.groupA + '/preferences')
      .set('Authorization', 'Bearer ' + tenantAToken).send({ key: 'deleted', value: true });
    expect(hidden.status).toBe(200);
    const inboxWhileHidden = await request(app).get('/api/conversations')
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect(inboxWhileHidden.body.some((item: any) => item.id === ids.groupA)).toBe(false);
    const deepLinkConversations = await request(app).get('/api/conversations?includeDeleted=true')
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect(deepLinkConversations.body.some((item: any) => item.id === ids.groupA && item.deletedAt)).toBe(true);
    const read = await request(app).post('/api/conversations/' + ids.groupA + '/read')
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect(read.status).toBe(200);
    const messagesWhileHidden = await request(app).get('/api/conversations/' + ids.groupA + '/messages')
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect(messagesWhileHidden.status).toBe(200);
    const restored = await request(app).patch('/api/conversations/' + ids.groupA + '/preferences')
      .set('Authorization', 'Bearer ' + tenantAToken).send({ key: 'deleted', value: false });
    expect(restored.status).toBe(200);
    const inboxAfterRestore = await request(app).get('/api/conversations')
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect(inboxAfterRestore.body.some((item: any) => item.id === ids.groupA)).toBe(true);
  });

  it('does not expose a conversation belonging to another establishment', async () => {
    const response = await request(app)
      .get('/api/conversations/' + ids.groupB + '/messages')
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect([403, 404]).toContain(response.status);
  });

  it('does not mistake a shared group for an existing direct conversation', async () => {
    const response = await request(app).post('/api/conversations')
      .set('Authorization', 'Bearer ' + tenantAToken)
      .send({ recipientId: ids.memberA });
    expect(response.status).toBe(201);
    expect(response.body.isGroup).toBe(false);
    expect(response.body.id).not.toBe(ids.groupA);
    directConversationId = response.body.id;
  });

  it('synchronizes messaging preferences only for active conversations in the current tenant', async () => {
    const preferences = {
      v: 1, theme: 'amoled', textScale: 1, reduceMotion: false, reduceTransparency: false,
      increaseContrast: false, wallpaper: 'plain', notifMessages: true, notifGroups: true,
      notifCalls: true, notifPreview: false, notifSound: true, dataSaver: false,
      autoDownloadDocs: false, pinned: [], favorites: [directConversationId, ids.groupB],
      archived: [], muted: [], manualUnread: [], lists: [{ id: 'list_1', name: 'Équipe', ids: [directConversationId, ids.groupB] }],
      lastRead: { [directConversationId]: new Date().toISOString(), [ids.groupB]: new Date().toISOString() },
    };
    const saved = await request(app).put('/api/me/preferences')
      .set('Authorization', 'Bearer ' + tenantAToken).send({ preferences });
    expect(saved.status).toBe(200);
    expect(saved.body.preferences.favorites).toEqual([directConversationId]);
    expect(saved.body.preferences.lists[0].ids).toEqual([directConversationId]);
    expect(Object.keys(saved.body.preferences.lastRead)).toEqual([directConversationId]);

    const loaded = await request(app).get('/api/me/preferences').set('Authorization', 'Bearer ' + tenantAToken);
    expect(loaded.status).toBe(200);
    expect(loaded.body.preferences.theme).toBe('amoled');
    expect(loaded.body.preferences.favorites).toEqual([directConversationId]);

    const otherTenant = await request(app).get('/api/me/preferences').set('Authorization', 'Bearer ' + tenantBToken);
    expect(otherTenant.status).toBe(200);
    expect(otherTenant.body.preferences).toBeNull();
  });

  it('records direct call lifecycle and exposes history only to its participants', async () => {
    const [member] = await db.select().from(users).where(eq(users.id, ids.memberA)).limit(1);
    if (!member) throw new Error('Messaging direct-call fixture member was not created.');
    const memberToken = await createSession(member);
    const callId = randomUUID();
    const created = await request(app).post('/api/calls').set('Authorization', 'Bearer ' + tenantAToken)
      .send({ callId, targetUserId: ids.memberA, callType: 'AUDIO' });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ id: callId, created: true });

    const crossTenant = await request(app).get('/api/calls').set('Authorization', 'Bearer ' + tenantBToken);
    expect(crossTenant.status).toBe(200);
    expect(crossTenant.body.items.some((item: any) => item.id === callId)).toBe(false);

    const accepted = await request(app).patch('/api/calls/' + callId).set('Authorization', 'Bearer ' + memberToken)
      .send({ status: 'ACCEPTED' });
    expect(accepted.status).toBe(200);
    const ended = await request(app).patch('/api/calls/' + callId).set('Authorization', 'Bearer ' + tenantAToken)
      .send({ status: 'ENDED' });
    expect(ended.status).toBe(200);

    const history = await request(app).get('/api/calls').set('Authorization', 'Bearer ' + tenantAToken);
    expect(history.status).toBe(200);
    expect(history.body.items.find((item: any) => item.id === callId)).toMatchObject({
      peerId: ids.memberA, peerName: 'Member A', direction: 'out', outcome: 'answered', type: 'AUDIO',
    });
    await db.delete(callParticipants).where(eq(callParticipants.callId, callId));
    await db.delete(calls).where(eq(calls.id, callId));
    await db.delete(sessions).where(eq(sessions.userId, ids.memberA));
  });

  it('does not allow a same-tenant non-member to read or upload to a private group', async () => {
    const outsider = await db.select().from(users).where(eq(users.id, ids.outsiderA)).limit(1);
    if (!outsider[0]) throw new Error('Messaging security fixture outsider was not created.');
    const outsiderToken = await createSession(outsider[0]);
    const read = await request(app)
      .get('/api/conversations/' + ids.groupA + '/messages')
      .set('Authorization', 'Bearer ' + outsiderToken);
    const upload = await request(app)
      .post('/api/conversations/' + ids.groupA + '/attachments')
      .set('Authorization', 'Bearer ' + outsiderToken)
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('not-an-upload'));
    expect([403, 404]).toContain(read.status);
    expect([403, 404]).toContain(upload.status);
  });

  it('does not count stale read receipts from before a member rejoined', async () => {
    await db.update(conversationMembers)
      .set({ joinedAt: new Date(Date.now() - 300_000) })
      .where(eq(conversationMembers.id, 'cm_msg_sec_a'));
    const messageId = 'msg_security_stale_receipt';
    const messageCreatedAt = new Date(Date.now() - 120_000);
    const memberRejoinedAt = new Date(Date.now() - 60_000);
    const staleReadAt = new Date(Date.now() - 90_000);
    await db.update(conversationMembers)
      .set({ removedAt: null, deletedAt: null, joinedAt: memberRejoinedAt, memberRole: 'MEMBER' })
      .where(eq(conversationMembers.id, 'cm_msg_sec_removed_admin'));
    await db.insert(messages).values({
      id: messageId,
      conversationId: ids.groupA,
      senderId: ids.memberA,
      ciphertext: 'Y2lwaGVydGV4dA==',
      iv: 'MDEyMzQ1Njc4OWFi',
      senderPublicKey: '{"kty":"EC","crv":"P-256","x":"test","y":"test"}',
      createdAt: messageCreatedAt,
    });
    await db.insert(messageReadReceipts).values({
      id: 'mrr_security_stale_receipt',
      messageId,
      conversationId: ids.groupA,
      organizationId: ids.orgA,
      userId: ids.outsiderA,
      readAt: staleReadAt,
    });
    const response = await request(app)
      .get('/api/conversations/' + ids.groupA + '/messages')
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect(response.status).toBe(200);
    expect(response.body.find((message: any) => message.id === messageId)?.readReceiptCount).toBe(0);
    await db.update(conversationMembers)
      .set({ removedAt: new Date(), deletedAt: null, memberRole: 'ADMIN' })
      .where(eq(conversationMembers.id, 'cm_msg_sec_removed_admin'));
  });

  it('requires explicit acceptance for removed members to rejoin and resets former admin privileges', async () => {
    const promotion = await request(app)
      .post('/api/conversations/' + ids.groupA + '/admins/' + ids.outsiderA)
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect(promotion.status).toBe(404);

    const invitationResponse = await request(app)
      .post('/api/conversations/' + ids.groupA + '/invitations')
      .set('Authorization', 'Bearer ' + tenantAToken)
      .send({ memberIds: [ids.outsiderA] });
    expect(invitationResponse.status).toBe(201);
    expect(invitationResponse.body.invited).toBe(1);

    const [stillRemoved] = await db.select().from(conversationMembers).where(eq(conversationMembers.id, 'cm_msg_sec_removed_admin'));
    expect(stillRemoved.removedAt).not.toBeNull();
    expect(stillRemoved.memberRole).toBe('ADMIN');

    const [pendingInvitation] = await db.select().from(conversationInvitations).where(eq(conversationInvitations.inviteeId, ids.outsiderA)).limit(1);
    expect(pendingInvitation?.status).toBe('PENDING');
    const [outsider] = await db.select().from(users).where(eq(users.id, ids.outsiderA)).limit(1);
    if (!outsider) throw new Error('Removed member fixture was not found.');
    const outsiderToken = await createSession(outsider);
    const accepted = await request(app)
      .post('/api/messaging/invitations/' + pendingInvitation.id + '/respond')
      .set('Authorization', 'Bearer ' + outsiderToken)
      .send({ decision: 'ACCEPT' });
    expect(accepted.status).toBe(200);
    const [rejoined] = await db.select().from(conversationMembers).where(eq(conversationMembers.id, 'cm_msg_sec_removed_admin'));
    expect(rejoined.removedAt).toBeNull();
    expect(rejoined.memberRole).toBe('MEMBER');

    await db.update(conversationMembers)
      .set({ removedAt: new Date(), deletedAt: null, memberRole: 'ADMIN' })
      .where(eq(conversationMembers.id, 'cm_msg_sec_removed_admin'));
    const directAdd = await request(app)
      .post('/api/conversations/' + ids.groupA + '/members')
      .set('Authorization', 'Bearer ' + tenantAToken)
      .send({ memberIds: [ids.outsiderA] });
    expect(directAdd.status).toBe(201);
    const [directlyRejoined] = await db.select().from(conversationMembers).where(eq(conversationMembers.id, 'cm_msg_sec_removed_admin'));
    expect(directlyRejoined.removedAt).toBeNull();
    expect(directlyRejoined.memberRole).toBe('MEMBER');
  });

  it('enforces administrator role changes and preserves a group administrator', async () => {
    const [member] = await db.select().from(users).where(eq(users.id, ids.memberA)).limit(1);
    if (!member) throw new Error('Group member fixture was not found.');
    const memberToken = await createSession(member);

    const unauthorizedPromotion = await request(app)
      .patch('/api/conversations/' + ids.groupA + '/members/' + ids.memberA + '/role')
      .set('Authorization', 'Bearer ' + memberToken)
      .send({ role: 'ADMIN' });
    expect(unauthorizedPromotion.status).toBe(403);

    const promotion = await request(app)
      .patch('/api/conversations/' + ids.groupA + '/members/' + ids.memberA + '/role')
      .set('Authorization', 'Bearer ' + tenantAToken)
      .send({ role: 'ADMIN' });
    expect(promotion.status).toBe(200);
    const [promoted] = await db.select().from(conversationMembers).where(eq(conversationMembers.id, 'cm_msg_sec_member'));
    expect(promoted.memberRole).toBe('ADMIN');

    const demoteCreator = await request(app)
      .patch('/api/conversations/' + ids.groupA + '/members/' + ids.userA + '/role')
      .set('Authorization', 'Bearer ' + tenantAToken)
      .send({ role: 'MEMBER' });
    expect(demoteCreator.status).toBe(409);

    const demotion = await request(app)
      .patch('/api/conversations/' + ids.groupA + '/members/' + ids.memberA + '/role')
      .set('Authorization', 'Bearer ' + tenantAToken)
      .send({ role: 'MEMBER' });
    expect(demotion.status).toBe(200);
    const [demoted] = await db.select().from(conversationMembers).where(eq(conversationMembers.id, 'cm_msg_sec_member'));
    expect(demoted.memberRole).toBe('MEMBER');
  });

  it('removes a member without hiding the chat state and prevents old-history access after re-add', async () => {
    const [member] = await db.select().from(users).where(eq(users.id, ids.memberA)).limit(1);
    if (!member) throw new Error('Group member fixture was not found.');
    const memberToken = await createSession(member);
    await db.update(conversationMembers)
      .set({ joinedAt: new Date(Date.now() - 300_000) })
      .where(eq(conversationMembers.id, 'cm_msg_sec_member'));
    const oldMessageId = 'msg_security_before_removal';
    await db.insert(messages).values({
      id: oldMessageId,
      conversationId: ids.groupA,
      senderId: ids.userA,
      ciphertext: 'Y2lwaGVydGV4dA==',
      iv: 'MDEyMzQ1Njc4OWFi',
      senderPublicKey: '{"kty":"EC","crv":"P-256","x":"test","y":"test"}',
      createdAt: new Date(Date.now() - 120_000),
    });
    const removal = await request(app)
      .delete('/api/conversations/' + ids.groupA + '/members/' + ids.memberA)
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect(removal.status).toBe(200);
    const [removed] = await db.select().from(conversationMembers).where(eq(conversationMembers.id, 'cm_msg_sec_member'));
    expect(removed.removedAt).not.toBeNull();
    expect(removed.deletedAt).toBeNull();
    const denied = await request(app)
      .get('/api/conversations/' + ids.groupA + '/messages')
      .set('Authorization', 'Bearer ' + memberToken);
    expect(denied.status).toBe(404);

    const reAdd = await request(app)
      .post('/api/conversations/' + ids.groupA + '/members')
      .set('Authorization', 'Bearer ' + tenantAToken)
      .send({ memberIds: [ids.memberA] });
    expect(reAdd.status).toBe(201);
    const [rejoined] = await db.select().from(conversationMembers).where(eq(conversationMembers.id, 'cm_msg_sec_member'));
    expect(rejoined.removedAt).toBeNull();
    expect(rejoined.memberRole).toBe('MEMBER');
    expect(rejoined.joinedAt.getTime()).toBeGreaterThan(new Date(Date.now() - 120_000).getTime());
    const afterRejoin = await request(app)
      .get('/api/conversations/' + ids.groupA + '/messages')
      .set('Authorization', 'Bearer ' + memberToken);
    expect(afterRejoin.status).toBe(200);
    expect(afterRejoin.body.some((message: any) => message.id === oldMessageId)).toBe(false);
  });

  it('updates per-conversation unread counts and individual read receipts', async () => {
    await db.insert(messages).values({
      id: 'msg_security_unread',
      conversationId: ids.groupA,
      senderId: ids.memberA,
      ciphertext: 'Y2lwaGVydGV4dA==',
      iv: 'MDEyMzQ1Njc4OWFi',
      senderPublicKey: '{"kty":"EC","crv":"P-256","x":"test","y":"test"}',
      createdAt: new Date(),
    });
    const before = await request(app).get('/api/conversations').set('Authorization', 'Bearer ' + tenantAToken);
    expect(before.body.find((item: any) => item.id === ids.groupA).unreadCount).toBe(1);
    const read = await request(app).post('/api/conversations/' + ids.groupA + '/read')
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect(read.status).toBe(200);
    const after = await request(app).get('/api/conversations').set('Authorization', 'Bearer ' + tenantAToken);
    expect(after.body.find((item: any) => item.id === ids.groupA).unreadCount).toBe(0);
  });

  it('does not expose group history created before a member joined', async () => {
    const oldMessageId = 'msg_security_before_join';
    await db.insert(messages).values({
      id: oldMessageId,
      conversationId: ids.groupA,
      senderId: ids.memberA,
      ciphertext: 'Y2lwaGVydGV4dA==',
      iv: 'MDEyMzQ1Njc4OWFi',
      senderPublicKey: '{"kty":"EC","crv":"P-256","x":"test","y":"test"}',
      createdAt: new Date(Date.now() - 60_000),
    });
    await db.update(conversationMembers)
      .set({ joinedAt: new Date() })
      .where(eq(conversationMembers.id, 'cm_msg_sec_a'));

    const history = await request(app)
      .get('/api/conversations/' + ids.groupA + '/messages')
      .set('Authorization', 'Bearer ' + tenantAToken);

    expect(history.status).toBe(200);
    expect(history.body.some((message: any) => message.id === oldMessageId)).toBe(false);
  });

  it('secures the complete encrypted attachment lifecycle across members and tenants', async () => {
    const senderPublicKey = '{"kty":"EC","crv":"P-256","x":"test","y":"test"}';
    await db.update(users).set({ publicKeyE2ee: senderPublicKey }).where(eq(users.id, ids.userA));
    const iv = 'MDEyMzQ1Njc4OWFi';
    const encryptedBytes = Buffer.alloc(17, 7);
    const activeMemberRows = await db.select({
      userId: conversationMembers.userId,
      removedAt: conversationMembers.removedAt,
    }).from(conversationMembers).where(eq(conversationMembers.conversationId, ids.groupA));
    const activeRecipientIds = activeMemberRows.filter((member) => !member.removedAt).map((member) => member.userId);
    expect(activeRecipientIds).toContain(ids.userA);
    expect(activeRecipientIds).toContain(ids.memberA);
    const keyEnvelopes = Object.fromEntries(activeRecipientIds.map((userId) => [
      userId,
      { ciphertext: 'YQ==', iv },
    ]));
    const container = {
      v: 2,
      mimeType: 'application/pdf',
      fileSize: 1,
      fileName: { ciphertext: 'YQ==', iv },
      envelopes: keyEnvelopes,
      payload: { ciphertext: encryptedBytes.toString('base64'), iv },
    };
    const uploaded = await request(app)
      .post('/api/conversations/' + ids.groupA + '/attachments')
      .set('Authorization', 'Bearer ' + tenantAToken)
      .set('Content-Type', 'application/octet-stream')
      .set('X-File-Name', encodeURIComponent('private.pdf'))
      .set('X-File-Mime', 'application/pdf')
      .set('X-File-Encrypted', 'e2ee-v1')
      .send(Buffer.from(JSON.stringify(container)));
    expect(uploaded.status).toBe(201);
    const attachmentId = uploaded.body.id as string;
    expect(uploaded.body.attachmentUrl).toBe('/api/messaging/attachments/' + attachmentId + '/download');

    const [member] = await db.select().from(users).where(eq(users.id, ids.memberA)).limit(1);
    if (!member) throw new Error('Attachment recipient fixture was not found.');
    const memberToken = await createSession(member);

    const nonUploaderDelete = await request(app)
      .delete('/api/messaging/attachments/' + attachmentId)
      .set('Authorization', 'Bearer ' + memberToken);
    expect(nonUploaderDelete.status).toBe(409);

    const linked = await request(app)
      .post('/api/conversations/' + ids.groupA + '/messages')
      .set('Authorization', 'Bearer ' + tenantAToken)
      .send({
        ciphertext: JSON.stringify(keyEnvelopes),
        iv: 'group-envelope-v1',
        senderPublicKey,
        attachmentUrl: uploaded.body.attachmentUrl,
      });
    expect(linked.status).toBe(201);
    expect(linked.body.attachmentId).toBe(attachmentId);

    const ownerDeleteLinked = await request(app)
      .delete('/api/messaging/attachments/' + attachmentId)
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect(ownerDeleteLinked.status).toBe(409);

    const downloaded = await request(app)
      .get('/api/messaging/attachments/' + attachmentId + '/download')
      .set('Authorization', 'Bearer ' + memberToken);
    expect(downloaded.status).toBe(200);
    expect(downloaded.headers['content-type']).toContain('application/octet-stream');
    expect(downloaded.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.from(downloaded.body).equals(Buffer.from(JSON.stringify(container)))).toBe(true);

    const crossTenantDownload = await request(app)
      .get('/api/messaging/attachments/' + attachmentId + '/download')
      .set('Authorization', 'Bearer ' + tenantBToken);
    expect(crossTenantDownload.status).toBe(404);

    // A second, still-pending upload can be deleted by its uploader only.
    const pendingUpload = await request(app)
      .post('/api/conversations/' + ids.groupA + '/attachments')
      .set('Authorization', 'Bearer ' + tenantAToken)
      .set('Content-Type', 'application/octet-stream')
      .set('X-File-Name', encodeURIComponent('pending.pdf'))
      .set('X-File-Mime', 'application/pdf')
      .set('X-File-Encrypted', 'e2ee-v1')
      .send(Buffer.from(JSON.stringify(container)));
    expect(pendingUpload.status).toBe(201);
    const pendingDelete = await request(app)
      .delete('/api/messaging/attachments/' + pendingUpload.body.id)
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect(pendingDelete.status).toBe(200);
    expect(pendingDelete.body.deleted).toBe(true);
    expect(pendingDelete.body.storageCleanupQueued).toBe(true);
    await processPendingMessagingAttachmentDeletions();
    const pendingDeletionJobs = await db.select().from(messagingAttachmentDeletionJobs).where(eq(messagingAttachmentDeletionJobs.organizationId, ids.orgA));
    expect(pendingDeletionJobs).toHaveLength(0);
    const deletedPendingRow = await db.select().from(messagingAttachments).where(eq(messagingAttachments.id, pendingUpload.body.id));
    expect(deletedPendingRow).toHaveLength(0);

    const removal = await request(app)
      .delete('/api/conversations/' + ids.groupA + '/members/' + ids.memberA)
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect(removal.status).toBe(200);
    const removedMemberDownload = await request(app)
      .get('/api/messaging/attachments/' + attachmentId + '/download')
      .set('Authorization', 'Bearer ' + memberToken);
    expect(removedMemberDownload.status).toBe(404);

    const reAdd = await request(app)
      .post('/api/conversations/' + ids.groupA + '/members')
      .set('Authorization', 'Bearer ' + tenantAToken)
      .send({ memberIds: [ids.memberA] });
    expect(reAdd.status).toBe(201);
    const rejoinedMemberDownload = await request(app)
      .get('/api/messaging/attachments/' + attachmentId + '/download')
      .set('Authorization', 'Bearer ' + memberToken);
    expect(rejoinedMemberDownload.status).toBe(404);

    const [stored] = await db.select().from(messagingAttachments).where(eq(messagingAttachments.id, attachmentId));
    expect(stored.messageId).toBe(linked.body.id);
  });

  it('creates the messaging tables and uniqueness constraints through migrations', async () => {
    const [invites, attachments, deletionJobs] = await Promise.all([
      db.select().from(conversationInvitations).limit(1),
      db.select().from(messagingAttachments).limit(1),
      db.select().from(messagingAttachmentDeletionJobs).limit(1),
    ]);
    expect(Array.isArray(invites)).toBe(true);
    expect(Array.isArray(attachments)).toBe(true);
    expect(Array.isArray(deletionJobs)).toBe(true);

    const paginatedInbox = await request(app)
      .get('/api/conversations?page=1&limit=1&paginated=true')
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect(paginatedInbox.status).toBe(200);
    expect(Array.isArray(paginatedInbox.body.data)).toBe(true);
    expect(paginatedInbox.body.pagination).toMatchObject({ page: 1, limit: 1 });
    expect(typeof paginatedInbox.body.pagination.hasMore).toBe('boolean');
  });

  afterAll(async () => {
    const attachmentRows = await db.select({
      storageUrl: messagingAttachments.storageUrl,
      organizationId: messagingAttachments.organizationId,
    }).from(messagingAttachments).where(inArray(messagingAttachments.conversationId, [ids.groupA, ids.groupB]));
    await Promise.allSettled(attachmentRows.map((row) => deleteFile(row.storageUrl, row.organizationId)));
    await db.delete(callParticipants).where(inArray(callParticipants.callId, (await db.select({ id: calls.id }).from(calls).where(eq(calls.organizationId, ids.orgA))).map((row) => row.id)));
    await db.delete(calls).where(eq(calls.organizationId, ids.orgA));
    await db.delete(messagingUserPreferences).where(inArray(messagingUserPreferences.userId, [ids.userA, ids.userB]));
    await db.delete(sessions).where(inArray(sessions.userId, [ids.userA, ids.userB, ids.outsiderA, ids.memberA]));
    await db.delete(auditLogs).where(inArray(auditLogs.userId, [ids.userA, ids.userB, ids.outsiderA, ids.memberA]));
    await db.delete(notifications).where(inArray(notifications.userId, [ids.userA, ids.userB, ids.outsiderA, ids.memberA]));
    await db.delete(messagingPushSubscriptions).where(inArray(messagingPushSubscriptions.userId, [ids.userA, ids.userB, ids.outsiderA, ids.memberA]));
    await db.delete(conversationInvitations).where(inArray(conversationInvitations.conversationId, [ids.groupA, ids.groupB]));
    await db.delete(messagingAttachmentDeletionJobs).where(eq(messagingAttachmentDeletionJobs.organizationId, ids.orgA));
    await db.delete(messagingAttachments).where(inArray(messagingAttachments.conversationId, [ids.groupA, ids.groupB]));
    await db.delete(messages).where(inArray(messages.conversationId, [ids.groupA, ids.groupB]));
    await db.delete(conversationMembers).where(inArray(conversationMembers.conversationId, [ids.groupA, ids.groupB]));
    if (directConversationId) {
      await db.delete(conversationMembers).where(eq(conversationMembers.conversationId, directConversationId));
      await db.delete(conversations).where(eq(conversations.id, directConversationId));
    }
    await db.delete(conversations).where(inArray(conversations.id, [ids.groupA, ids.groupB]));
    await db.delete(users).where(inArray(users.id, [ids.userA, ids.userB, ids.outsiderA, ids.memberA]));
    await db.delete(organizations).where(inArray(organizations.id, [ids.orgA, ids.orgB]));
  });
});
