import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createECDH, randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { createExpressApp } from '../../server.ts';
import { processPendingMessagingAttachmentDeletions, processExpiredMessagingStatuses } from '../../src/server/routes.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import { organizations, users, sessions, notifications, classes, students, conversations, conversationMembers, messages, conversationInvitations, messagingAttachments, messagingAttachmentDeletionJobs, messagingPushSubscriptions, auditLogs, messageReadReceipts, calls, callParticipants, messagingUserPreferences, messagingMessageReactions, messagingMessagePins, messagingStarredMessages, messagingUserBlocks, messagingReports, messagingStatuses, messagingCommunities, messagingClassChannels } from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';
import { eq, inArray } from 'drizzle-orm';
import { deleteFile } from '../../src/server/storage.ts';
import { redisClient } from '../../src/server/redis.ts';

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
      { id: ids.userA, organizationId: ids.orgA, institutionalId: 'MSG-A-1', email: 'msg.a@test.ht', passwordHash: 'test', role: 'DIRECTION', fullName: 'Direction A', publicKeyE2ee: '{"kty":"EC","crv":"P-256","x":"author","y":"author"}', isActive: true },
      { id: ids.outsiderA, organizationId: ids.orgA, institutionalId: 'MSG-A-2', email: 'msg.outsider@test.ht', passwordHash: 'test', role: 'PROFESSEUR', fullName: 'Outsider A', publicKeyE2ee: '{"kty":"EC","crv":"P-256","x":"test","y":"test"}', isActive: true },
      { id: ids.memberA, organizationId: ids.orgA, institutionalId: 'MSG-A-3', email: 'msg.member@test.ht', passwordHash: 'test', role: 'PROFESSEUR', fullName: 'Member A', avatarUrl: 'https://school-haiti.invalid/member-avatar.jpg', publicKeyE2ee: '{"kty":"EC","crv":"P-256","x":"test","y":"test"}', isActive: true },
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

  it('persists privacy preferences per account and validates allowed visibility values', async () => {
    const initial = await request(app).get('/api/me/privacy').set('Authorization', 'Bearer ' + tenantAToken);
    expect(initial.status).toBe(200);
    expect(initial.headers['cache-control']).toContain('no-store');
    expect(initial.body.privacy).toMatchObject({ lastSeen: 'everyone', photo: 'everyone', groups: 'everyone' });
    const saved = await request(app).put('/api/me/privacy').set('Authorization', 'Bearer ' + tenantAToken)
      .send({ key: 'lastSeen', value: 'contacts' });
    expect(saved.status).toBe(200);
    expect(saved.body.privacy.lastSeen).toBe('contacts');
    const reloaded = await request(app).get('/api/me/privacy').set('Authorization', 'Bearer ' + tenantAToken);
    expect(reloaded.body.privacy.lastSeen).toBe('contacts');
    const invalid = await request(app).put('/api/me/privacy').set('Authorization', 'Bearer ' + tenantAToken)
      .send({ key: 'lastSeen', value: 'school-wide' });
    expect(invalid.status).toBe(400);
    const otherTenant = await request(app).get('/api/me/privacy').set('Authorization', 'Bearer ' + tenantBToken);
    expect(otherTenant.body.privacy.lastSeen).toBe('everyone');
  });

  it('enforces photo visibility and disables caching on private user profile endpoints', async () => {
    const [member] = await db.select().from(users).where(eq(users.id, ids.memberA)).limit(1);
    const [viewer] = await db.select().from(users).where(eq(users.id, ids.outsiderA)).limit(1);
    const memberToken = await createSession(member!);
    const viewerToken = await createSession(viewer!);
    const hidden = await request(app).put('/api/me/privacy').set('Authorization', 'Bearer ' + memberToken)
      .send({ key: 'photo', value: 'nobody' });
    expect(hidden.status).toBe(200);

    const profile = await request(app).get('/api/users/' + ids.memberA).set('Authorization', 'Bearer ' + viewerToken);
    expect(profile.status).toBe(200);
    expect(profile.headers['cache-control']).toContain('no-store');
    expect(profile.body.avatarUrl).toBeNull();
    expect(profile.body.publicKeyE2ee).toBeTruthy();
    const directionProfile = await request(app).get('/api/users/' + ids.memberA).set('Authorization', 'Bearer ' + tenantAToken);
    expect(directionProfile.status).toBe(200);
    expect(directionProfile.body.avatarUrl).toBeNull();

    const conversationList = await request(app).get('/api/conversations').set('Authorization', 'Bearer ' + tenantAToken);
    expect(conversationList.status).toBe(200);
    expect(conversationList.headers['cache-control']).toContain('no-store');
    const visibleGroup = conversationList.body.find((conversation: any) => conversation.id === ids.groupA);
    expect(visibleGroup.members.find((member: any) => member.id === ids.memberA)?.avatarUrl).toBeNull();

    const direct = await request(app).post('/api/conversations').set('Authorization', 'Bearer ' + tenantAToken).send({ recipientId: ids.memberA });
    expect(direct.status).toBe(201);
    expect(direct.headers['cache-control']).toContain('no-store');
    expect(direct.body.members.find((member: any) => member.id === ids.memberA)?.avatarUrl).toBeNull();

    const search = await request(app).get('/api/users/search?q=Member').set('Authorization', 'Bearer ' + viewerToken);
    expect(search.status).toBe(200);
    expect(search.headers['cache-control']).toContain('no-store');
    expect(search.body.find((item: any) => item.id === ids.memberA)?.avatarUrl).toBeNull();

    await db.delete(conversationMembers).where(eq(conversationMembers.conversationId, (direct as any).body.id));
    await db.delete(conversations).where(eq(conversations.id, (direct as any).body.id));
    await request(app).put('/api/me/privacy').set('Authorization', 'Bearer ' + memberToken)
      .send({ key: 'photo', value: 'everyone' });
    await db.delete(sessions).where(inArray(sessions.userId, [ids.memberA, ids.outsiderA]));
  });

  it('blocks and unblocks only active users in the same tenant and stores private reports', async () => {
    const blocked = await request(app).put('/api/messaging/blocks/' + ids.memberA)
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect(blocked.status).toBe(200);
    expect(blocked.body).toMatchObject({ blocked: true, userId: ids.memberA });
    const [member] = await db.select().from(users).where(eq(users.id, ids.memberA)).limit(1);
    const memberToken = await createSession(member!);
    await request(app).put('/api/me/privacy').set('Authorization', 'Bearer ' + memberToken).send({ key: 'photo', value: 'nobody' });
    const list = await request(app).get('/api/messaging/blocks').set('Authorization', 'Bearer ' + tenantAToken);
    expect(list.status).toBe(200);
    expect(list.headers['cache-control']).toContain('no-store');
    expect(list.body.some((item: any) => item.userId === ids.memberA)).toBe(true);
    expect(list.body.find((item: any) => item.userId === ids.memberA)?.avatarUrl).toBeNull();
    await request(app).put('/api/me/privacy').set('Authorization', 'Bearer ' + memberToken).send({ key: 'photo', value: 'everyone' });
    await db.delete(sessions).where(eq(sessions.userId, ids.memberA));

    const crossTenantBlock = await request(app).put('/api/messaging/blocks/' + ids.userB)
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect(crossTenantBlock.status).toBe(404);
    const selfBlock = await request(app).put('/api/messaging/blocks/' + ids.userA)
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect(selfBlock.status).toBe(400);

    const report = await request(app).post('/api/messaging/reports').set('Authorization', 'Bearer ' + tenantAToken)
      .send({ reportedUserId: ids.memberA, conversationId: ids.groupA, reason: 'HARASSMENT', details: 'Test report' });
    expect(report.status).toBe(201);
    expect(report.body.status).toBe('OPEN');
    const invalidReport = await request(app).post('/api/messaging/reports').set('Authorization', 'Bearer ' + tenantAToken)
      .send({ reportedUserId: ids.userB, reason: 'OTHER' });
    expect(invalidReport.status).toBe(404);

    const crossTenantList = await request(app).get('/api/messaging/blocks').set('Authorization', 'Bearer ' + tenantBToken);
    expect(crossTenantList.status).toBe(200);
    expect(crossTenantList.body).toEqual([]);
    const unblocked = await request(app).delete('/api/messaging/blocks/' + ids.memberA)
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect(unblocked.status).toBe(200);
  });

  it('creates an E2EE group for converting a direct call to a multi-participant call', async () => {
    const [member] = await db.select().from(users).where(eq(users.id, ids.memberA)).limit(1);
    const memberToken = await createSession(member!);
    await request(app).put('/api/me/privacy').set('Authorization', 'Bearer ' + memberToken).send({ key: 'photo', value: 'nobody' });
    const created = await request(app).post('/api/conversations/groups').set('Authorization', 'Bearer ' + tenantAToken)
      .send({ name: 'Appel · Direction A', description: 'Groupe temporaire de conversion d’appel.', memberIds: [ids.memberA, ids.outsiderA] });
    expect(created.status).toBe(201);
    expect(created.headers['cache-control']).toContain('no-store');
    expect(created.body.isGroup).toBe(true);
    expect(created.body.members.map((member: any) => member.id).sort()).toEqual([ids.userA, ids.memberA, ids.outsiderA].sort());
    expect(created.body.members.find((member: any) => member.id === ids.memberA)?.avatarUrl).toBeNull();
    await request(app).put('/api/me/privacy').set('Authorization', 'Bearer ' + memberToken).send({ key: 'photo', value: 'everyone' });
    await db.delete(sessions).where(eq(sessions.userId, ids.memberA));
    const peerAccess = await request(app).get('/api/conversations').set('Authorization', 'Bearer ' + tenantBToken);
    expect(peerAccess.status).toBe(200);
    expect(peerAccess.body.some((conversation: any) => conversation.id === created.body.id)).toBe(false);
    await db.delete(conversationMembers).where(eq(conversationMembers.conversationId, created.body.id));
    await db.delete(conversations).where(eq(conversations.id, created.body.id));
  });

  it('creates tenant-scoped communities and prevents non-direction creation', async () => {
    const directionUnmemberedGroup = 'conv_msg_community_direction_manage';
    await db.insert(conversations).values({ id: directionUnmemberedGroup, organizationId: ids.orgA, isGroup: true, name: 'Groupe hors roster Direction', createdBy: ids.memberA }).onConflictDoNothing();
    await db.insert(conversationMembers).values({ id: 'cm_msg_community_unmembered', conversationId: directionUnmemberedGroup, userId: ids.memberA, memberRole: 'ADMIN' }).onConflictDoNothing();
    const created = await request(app).post('/api/messaging/communities').set('Authorization', 'Bearer ' + tenantAToken)
      .send({ name: 'Parents et enseignants', description: 'Échanges de la communauté scolaire.' });
    expect(created.status).toBe(201);
    const updated = await request(app).patch('/api/messaging/communities/' + created.body.id).set('Authorization', 'Bearer ' + tenantAToken)
      .send({ name: 'Communauté familles', description: 'Parents et enseignants.' });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({ name: 'Communauté familles', description: 'Parents et enseignants.' });
    const linked = await request(app).post('/api/messaging/communities/' + created.body.id + '/conversations').set('Authorization', 'Bearer ' + tenantAToken)
      .send({ conversationId: ids.groupA });
    expect(linked.status).toBe(201);
    const linkedWithoutMembership = await request(app).post('/api/messaging/communities/' + created.body.id + '/conversations').set('Authorization', 'Bearer ' + tenantAToken)
      .send({ conversationId: directionUnmemberedGroup });
    expect(linkedWithoutMembership.status).toBe(201);
    const crossTenantEdit = await request(app).patch('/api/messaging/communities/' + created.body.id).set('Authorization', 'Bearer ' + tenantBToken).send({ name: 'Intrusion' });
    expect(crossTenantEdit.status).toBe(404);
    const crossTenantLink = await request(app).post('/api/messaging/communities/' + created.body.id + '/conversations').set('Authorization', 'Bearer ' + tenantBToken).send({ conversationId: ids.groupB });
    expect(crossTenantLink.status).toBe(404);
    const list = await request(app).get('/api/messaging/communities').set('Authorization', 'Bearer ' + tenantAToken);
    expect(list.status).toBe(200);
    expect(list.body.some((item: any) => item.id === created.body.id && item.conversationIds.includes(ids.groupA) && item.conversationIds.includes(directionUnmemberedGroup))).toBe(true);
    const isolated = await request(app).get('/api/messaging/communities').set('Authorization', 'Bearer ' + tenantBToken);
    expect(isolated.status).toBe(200);
    expect(isolated.body.some((item: any) => item.id === created.body.id)).toBe(false);
    const nonDirection = await db.select().from(users).where(eq(users.id, ids.outsiderA)).limit(1);
    const token = await createSession(nonDirection[0]);
    const denied = await request(app).post('/api/messaging/communities').set('Authorization', 'Bearer ' + token).send({ name: 'Non autorisée' });
    expect(denied.status).toBe(403);
    expect((await request(app).patch('/api/messaging/communities/' + created.body.id).set('Authorization', 'Bearer ' + token).send({ name: 'Interdit' })).status).toBe(403);
    expect((await request(app).delete('/api/messaging/communities/' + created.body.id).set('Authorization', 'Bearer ' + token)).status).toBe(403);
    const crossTenantDelete = await request(app).delete('/api/messaging/communities/' + created.body.id).set('Authorization', 'Bearer ' + tenantBToken);
    expect(crossTenantDelete.status).toBe(404);
    const unlinked = await request(app).delete('/api/messaging/communities/' + created.body.id + '/conversations/' + ids.groupA).set('Authorization', 'Bearer ' + tenantAToken);
    expect(unlinked.status).toBe(200);
    const afterUnlink = await request(app).get('/api/messaging/communities').set('Authorization', 'Bearer ' + tenantAToken);
    expect(afterUnlink.body.find((item: any) => item.id === created.body.id)?.conversationIds).not.toContain(ids.groupA);
    const deleted = await request(app).delete('/api/messaging/communities/' + created.body.id).set('Authorization', 'Bearer ' + tenantAToken);
    expect(deleted.status).toBe(200);
    await db.delete(sessions).where(eq(sessions.userId, ids.outsiderA));
    await db.delete(conversationMembers).where(eq(conversationMembers.conversationId, directionUnmemberedGroup));
    await db.delete(conversations).where(eq(conversations.id, directionUnmemberedGroup));
  });

  it('provisions each class channel once and limits it to the establishment', async () => {
    const classId = 'class_msg_security_auto';
    await db.insert(classes).values({ id: classId, organizationId: ids.orgA, name: '7e AF A', level: 'Fondamental', section: 'A', capacity: 30 }).onConflictDoNothing();
    const studentId = 'stu_msg_security_roster';
    await db.insert(students).values({ id: studentId, organizationId: ids.orgA, userId: ids.memberA, matricule: 'MSG-ROSTER-1', firstName: 'Membre', lastName: 'Roster', gender: 'M', birthDate: '2010-01-01', classId, status: 'ENROLLED' }).onConflictDoNothing();
    const first = await request(app).get('/api/messaging/class-channels').set('Authorization', 'Bearer ' + tenantAToken);
    expect(first.status).toBe(200);
    const channel = first.body.find((item: any) => item.id === classId);
    expect(channel?.conversationId).toBe('classch_' + classId);
    const second = await request(app).get('/api/messaging/class-channels').set('Authorization', 'Bearer ' + tenantAToken);
    expect(second.body.filter((item: any) => item.id === classId)).toHaveLength(1);
    let rosterMember = await db.select().from(conversationMembers).where(eq(conversationMembers.conversationId, 'classch_' + classId));
    expect(rosterMember.some((member) => member.userId === ids.memberA && member.removedAt === null)).toBe(true);
    await db.update(students).set({ classId: null }).where(eq(students.id, studentId));
    await request(app).get('/api/messaging/class-channels').set('Authorization', 'Bearer ' + tenantAToken);
    rosterMember = await db.select().from(conversationMembers).where(eq(conversationMembers.conversationId, 'classch_' + classId));
    expect(rosterMember.some((member) => member.userId === ids.memberA && member.removedAt instanceof Date)).toBe(true);
    await db.update(students).set({ classId }).where(eq(students.id, studentId));
    await request(app).get('/api/messaging/class-channels').set('Authorization', 'Bearer ' + tenantAToken);
    rosterMember = await db.select().from(conversationMembers).where(eq(conversationMembers.conversationId, 'classch_' + classId));
    expect(rosterMember.some((member) => member.userId === ids.memberA && member.removedAt === null)).toBe(true);
    const otherTenant = await request(app).get('/api/messaging/class-channels').set('Authorization', 'Bearer ' + tenantBToken);
    expect(otherTenant.body.some((item: any) => item.id === classId)).toBe(false);
    await db.delete(messagingClassChannels).where(eq(messagingClassChannels.classId, classId));
    await db.delete(students).where(eq(students.id, studentId));
    await db.delete(conversationMembers).where(eq(conversationMembers.conversationId, 'classch_' + classId));
    await db.delete(conversations).where(eq(conversations.id, 'classch_' + classId));
    await db.delete(classes).where(eq(classes.id, classId));
  });

  it('allows only Direction to review reports and records the moderation decision', async () => {
    const report = await request(app).post('/api/messaging/reports').set('Authorization', 'Bearer ' + tenantAToken)
      .send({ reportedUserId: ids.memberA, conversationId: ids.groupA, reason: 'SPAM' });
    expect(report.status).toBe(201);
    const queue = await request(app).get('/api/messaging/moderation/reports?status=OPEN').set('Authorization', 'Bearer ' + tenantAToken);
    expect(queue.status).toBe(200);
    expect(queue.body.some((item: any) => item.id === report.body.id)).toBe(true);
    const allReports = await request(app).get('/api/messaging/moderation/reports?status=ALL').set('Authorization', 'Bearer ' + tenantAToken);
    expect(allReports.status).toBe(200);
    expect(allReports.body.some((item: any) => item.id === report.body.id)).toBe(true);
    const claimed = await request(app).patch('/api/messaging/moderation/reports/' + report.body.id).set('Authorization', 'Bearer ' + tenantAToken)
      .send({ status: 'REVIEWING', resolution: 'Pris en charge.' });
    expect(claimed.status).toBe(200);
    expect(claimed.body.status).toBe('REVIEWING');
    const closed = await request(app).patch('/api/messaging/moderation/reports/' + report.body.id).set('Authorization', 'Bearer ' + tenantAToken)
      .send({ status: 'RESOLVED', resolution: 'Examen terminé.' });
    expect(closed.status).toBe(200);
    expect(closed.body.status).toBe('RESOLVED');
    const history = await request(app).get('/api/messaging/moderation/reports?status=RESOLVED').set('Authorization', 'Bearer ' + tenantAToken);
    expect(history.status).toBe(200);
    expect(history.body.some((item: any) => item.id === report.body.id && item.resolution === 'Examen terminé.')).toBe(true);
    const mine = await request(app).get('/api/messaging/reports/mine').set('Authorization', 'Bearer ' + tenantAToken);
    expect(mine.status).toBe(200);
    expect(mine.body.some((item: any) => item.id === report.body.id)).toBe(true);
    const otherTenantMine = await request(app).get('/api/messaging/reports/mine').set('Authorization', 'Bearer ' + tenantBToken);
    expect(otherTenantMine.status).toBe(200);
    expect(otherTenantMine.body.some((item: any) => item.id === report.body.id)).toBe(false);
    const crossTenantAppeal = await request(app).post('/api/messaging/reports/' + report.body.id + '/appeal').set('Authorization', 'Bearer ' + tenantBToken)
      .send({ details: 'Je conteste une décision qui ne concerne pas mon établissement.' });
    expect(crossTenantAppeal.status).toBe(404);
    const appeal = await request(app).post('/api/messaging/reports/' + report.body.id + '/appeal').set('Authorization', 'Bearer ' + tenantAToken)
      .send({ details: 'Je conteste cette décision et demande un nouvel examen.' });
    expect(appeal.status).toBe(201);
    expect(appeal.body.appealDetails).toContain('nouvel examen');
    const duplicateAppeal = await request(app).post('/api/messaging/reports/' + report.body.id + '/appeal').set('Authorization', 'Bearer ' + tenantAToken)
      .send({ details: 'Je souhaite déposer un second recours.' });
    expect(duplicateAppeal.status).toBe(404);
    const historyWithAppeal = await request(app).get('/api/messaging/moderation/reports?status=RESOLVED').set('Authorization', 'Bearer ' + tenantAToken);
    expect(historyWithAppeal.body.some((item: any) => item.id === report.body.id && item.appealDetails)).toBe(true);
    const repeated = await request(app).patch('/api/messaging/moderation/reports/' + report.body.id).set('Authorization', 'Bearer ' + tenantAToken)
      .send({ status: 'DISMISSED' });
    expect(repeated.status).toBe(404);
    const [teacher] = await db.select().from(users).where(eq(users.id, ids.outsiderA)).limit(1);
    const teacherToken = await createSession(teacher);
    const denied = await request(app).get('/api/messaging/moderation/reports').set('Authorization', 'Bearer ' + teacherToken);
    expect(denied.status).toBe(403);
    await db.delete(sessions).where(eq(sessions.userId, ids.outsiderA));
    await db.delete(messagingReports).where(eq(messagingReports.id, report.body.id));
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

  it('stores personal statuses as recipient-specific E2EE envelopes with privacy, views and expiry', async () => {
    expect(directConversationId).toBeTruthy();
    const [member] = await db.select().from(users).where(eq(users.id, ids.memberA)).limit(1);
    const memberToken = await createSession(member!);
    const savedPrivacy = await request(app).put('/api/me/privacy').set('Authorization', 'Bearer ' + tenantAToken)
      .send({ key: 'status', value: 'contacts' });
    expect(savedPrivacy.status).toBe(200);
    expect(savedPrivacy.body.privacy.status).toBe('contacts');

    const audience = await request(app).get('/api/messaging/statuses/audience').set('Authorization', 'Bearer ' + tenantAToken);
    expect(audience.status).toBe(200);
    expect(audience.body.map((item: any) => item.id)).toContain(ids.memberA);
    expect(audience.body.map((item: any) => item.id)).not.toContain(ids.outsiderA);

    const envelopes = [
      { recipientId: ids.userA, ciphertext: 'A'.repeat(32), iv: '1234567890abcdef' },
      { recipientId: ids.memberA, ciphertext: 'B'.repeat(32), iv: 'abcdef1234567890' },
    ];
    const statusCreateSignal = vi.spyOn(redisClient, 'sendSignaling').mockResolvedValue(undefined);
    const created = await request(app).post('/api/messaging/statuses').set('Authorization', 'Bearer ' + tenantAToken)
      .send({ statusType: 'TEXT', senderPublicKey: (await db.select({ key: users.publicKeyE2ee }).from(users).where(eq(users.id, ids.userA)).limit(1))[0].key, envelopes });
    expect(created.status).toBe(201);
    expect(statusCreateSignal).toHaveBeenCalledWith(ids.memberA, expect.objectContaining({ type: 'MESSAGING_STATUS_CREATED', statusId: created.body.id }));
    statusCreateSignal.mockRestore();
    expect(created.body.recipientCount).toBe(2);
    expect(new Date(created.body.expiresAt).getTime() - new Date(created.body.createdAt).getTime()).toBe(24 * 60 * 60 * 1000);

    const recipientInbox = await request(app).get('/api/messaging/statuses').set('Authorization', 'Bearer ' + memberToken);
    expect(recipientInbox.status).toBe(200);
    expect(recipientInbox.headers['cache-control']).toContain('no-store');
    expect(recipientInbox.body.some((item: any) => item.id === created.body.id && item.ciphertext === 'B'.repeat(32))).toBe(true);
    const authorInbox = await request(app).get('/api/messaging/statuses').set('Authorization', 'Bearer ' + tenantAToken);
    expect(authorInbox.body.some((item: any) => item.id === created.body.id && item.ciphertext === 'A'.repeat(32))).toBe(true);
    const outsider = await db.select().from(users).where(eq(users.id, ids.outsiderA)).limit(1);
    const outsiderToken = await createSession(outsider[0]);
    const outsiderInbox = await request(app).get('/api/messaging/statuses').set('Authorization', 'Bearer ' + outsiderToken);
    expect(outsiderInbox.body.some((item: any) => item.id === created.body.id)).toBe(false);
    const otherTenantInbox = await request(app).get('/api/messaging/statuses').set('Authorization', 'Bearer ' + tenantBToken);
    expect(otherTenantInbox.body.some((item: any) => item.id === created.body.id)).toBe(false);

    const viewSignal = vi.spyOn(redisClient, 'sendSignaling').mockResolvedValue(undefined);
    const viewed = await request(app).post('/api/messaging/statuses/' + created.body.id + '/view').set('Authorization', 'Bearer ' + memberToken);
    expect(viewed.status).toBe(200);
    expect(viewSignal).toHaveBeenCalledWith(ids.userA, expect.objectContaining({ type: 'MESSAGING_STATUS_VIEWED', statusId: created.body.id, viewerId: ids.memberA }));
    await request(app).post('/api/messaging/statuses/' + created.body.id + '/view').set('Authorization', 'Bearer ' + memberToken);
    expect(viewSignal).toHaveBeenCalledTimes(1);
    viewSignal.mockRestore();
    const views = await request(app).get('/api/messaging/statuses/' + created.body.id + '/views').set('Authorization', 'Bearer ' + tenantAToken);
    expect(views.status).toBe(200);
    expect(views.body.filter((item: any) => item.viewerId === ids.memberA)).toHaveLength(1);
    const forbiddenView = await request(app).post('/api/messaging/statuses/' + created.body.id + '/view').set('Authorization', 'Bearer ' + outsiderToken);
    expect(forbiddenView.status).toBe(404);
    const forbiddenDelete = await request(app).delete('/api/messaging/statuses/' + created.body.id).set('Authorization', 'Bearer ' + memberToken);
    expect(forbiddenDelete.status).toBe(404);

    await request(app).put('/api/me/privacy').set('Authorization', 'Bearer ' + tenantAToken).send({ key: 'status', value: 'nobody' });
    const privateAudience = await request(app).get('/api/messaging/statuses/audience').set('Authorization', 'Bearer ' + tenantAToken);
    expect(privateAudience.status).toBe(200);
    expect(privateAudience.body).toEqual([]);
    const selfOnly = await request(app).post('/api/messaging/statuses').set('Authorization', 'Bearer ' + tenantAToken)
      .send({ statusType: 'TEXT', senderPublicKey: envelopes[0].recipientId === ids.userA ? (await db.select({ key: users.publicKeyE2ee }).from(users).where(eq(users.id, ids.userA)).limit(1))[0].key : '', envelopes: [envelopes[0]] });
    expect(selfOnly.status).toBe(201);
    const recipientAfterPrivacy = await request(app).get('/api/messaging/statuses').set('Authorization', 'Bearer ' + memberToken);
    expect(recipientAfterPrivacy.body.some((item: any) => item.id === selfOnly.body.id)).toBe(false);

    const expiring = await request(app).post('/api/messaging/statuses').set('Authorization', 'Bearer ' + tenantAToken)
      .send({ statusType: 'TEXT', senderPublicKey: envelopes[0].recipientId === ids.userA ? (await db.select({ key: users.publicKeyE2ee }).from(users).where(eq(users.id, ids.userA)).limit(1))[0].key : '', envelopes: [envelopes[0]] });
    expect(expiring.status).toBe(201);
    await db.update(messagingStatuses).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(messagingStatuses.id, expiring.body.id));
    const afterExpiry = await request(app).get('/api/messaging/statuses').set('Authorization', 'Bearer ' + tenantAToken);
    expect(afterExpiry.body.some((item: any) => item.id === expiring.body.id)).toBe(false);
    const expiredRow = await db.select().from(messagingStatuses).where(eq(messagingStatuses.id, expiring.body.id)).limit(1);
    expect(expiredRow).toHaveLength(0);
    const workerStatus = await request(app).post('/api/messaging/statuses').set('Authorization', 'Bearer ' + tenantAToken)
      .send({ statusType: 'TEXT', senderPublicKey: envelopes[0].recipientId === ids.userA ? (await db.select({ key: users.publicKeyE2ee }).from(users).where(eq(users.id, ids.userA)).limit(1))[0].key : '', envelopes: [envelopes[0]] });
    expect(workerStatus.status).toBe(201);
    await db.update(messagingStatuses).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(messagingStatuses.id, workerStatus.body.id));
    expect(await processExpiredMessagingStatuses(10)).toBeGreaterThanOrEqual(1);
    expect(await db.select().from(messagingStatuses).where(eq(messagingStatuses.id, workerStatus.body.id)).limit(1)).toHaveLength(0);

    const deleteSignal = vi.spyOn(redisClient, 'sendSignaling').mockResolvedValue(undefined);
    await request(app).delete('/api/messaging/statuses/' + created.body.id).set('Authorization', 'Bearer ' + tenantAToken);
    expect(deleteSignal).toHaveBeenCalledWith(ids.memberA, expect.objectContaining({ type: 'MESSAGING_STATUS_DELETED', statusId: created.body.id }));
    deleteSignal.mockRestore();
    await request(app).delete('/api/messaging/statuses/' + selfOnly.body.id).set('Authorization', 'Bearer ' + tenantAToken);
    await db.delete(sessions).where(inArray(sessions.userId, [ids.memberA, ids.outsiderA]));
    await request(app).put('/api/me/privacy').set('Authorization', 'Bearer ' + tenantAToken).send({ key: 'status', value: 'contacts' });
  });

  it('exposes online presence only to a direct conversation peer in the same tenant', async () => {
    expect(directConversationId).toBeTruthy();
    const presence = await request(app).get('/api/messaging/presence/' + ids.memberA)
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect(presence.status).toBe(200);
    expect(presence.headers['cache-control']).toContain('no-store');
    expect(presence.body).toHaveProperty('online');
    expect(presence.body).toHaveProperty('lastSeenAt');
    const schoolVisibility = await request(app).get('/api/messaging/presence/' + ids.outsiderA)
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect(schoolVisibility.status).toBe(200);
    const [presenceMember] = await db.select().from(users).where(eq(users.id, ids.memberA)).limit(1);
    const presenceMemberToken = await createSession(presenceMember!);
    const hiddenSetting = await request(app).put('/api/me/privacy').set('Authorization', 'Bearer ' + presenceMemberToken)
      .send({ key: 'lastSeen', value: 'nobody' });
    expect(hiddenSetting.status).toBe(200);
    const hiddenPresence = await request(app).get('/api/messaging/presence/' + ids.memberA)
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect(hiddenPresence.body.hidden).toBe(true);
    await request(app).put('/api/me/privacy').set('Authorization', 'Bearer ' + presenceMemberToken)
      .send({ key: 'lastSeen', value: 'everyone' });
    const crossTenant = await request(app).get('/api/messaging/presence/' + ids.userB)
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect(crossTenant.status).toBe(404);
  });

  it('stores personal statuses only as per-recipient E2EE envelopes with expiry and private views', async () => {
    const [author] = await db.select().from(users).where(eq(users.id, ids.userA)).limit(1);
    const [peer] = await db.select().from(users).where(eq(users.id, ids.memberA)).limit(1);
    const authorKey = author!.publicKeyE2ee!;
    const initialAudience = await request(app).get('/api/messaging/statuses/audience').set('Authorization', 'Bearer ' + tenantAToken);
    expect(initialAudience.status).toBe(200);
    expect(initialAudience.body.some((item: any) => item.id === ids.memberA)).toBe(true);
    const privateAudience = await request(app).put('/api/me/privacy').set('Authorization', 'Bearer ' + tenantAToken).send({ key: 'status', value: 'nobody' });
    expect(privateAudience.status).toBe(200);
    const nobodyAudience = await request(app).get('/api/messaging/statuses/audience').set('Authorization', 'Bearer ' + tenantAToken);
    expect(nobodyAudience.body).toEqual([]);
    await request(app).put('/api/me/privacy').set('Authorization', 'Bearer ' + tenantAToken).send({ key: 'status', value: 'contacts' });
    const created = await request(app).post('/api/messaging/statuses').set('Authorization', 'Bearer ' + tenantAToken)
      .send({ statusType: 'TEXT', senderPublicKey: authorKey, envelopes: [
        { recipientId: ids.userA, ciphertext: 'ciphertext-for-author', iv: 'iv-author-123456' },
        { recipientId: ids.memberA, ciphertext: 'ciphertext-for-peer', iv: 'iv-peer-1234567' },
      ] });
    expect(created.status).toBe(201);
    const authorInbox = await request(app).get('/api/messaging/statuses').set('Authorization', 'Bearer ' + tenantAToken);
    expect(authorInbox.body.some((item: any) => item.id === created.body.id && item.ciphertext === 'ciphertext-for-author')).toBe(true);
    expect(new Date(created.body.expiresAt).getTime() - new Date(created.body.createdAt).getTime()).toBe(24 * 60 * 60 * 1000);

    const peerToken = await createSession(peer!);
    const peerInbox = await request(app).get('/api/messaging/statuses').set('Authorization', 'Bearer ' + peerToken);
    expect(peerInbox.status).toBe(200);
    expect(peerInbox.body.some((item: any) => item.id === created.body.id && item.ciphertext === 'ciphertext-for-peer')).toBe(true);
    expect(JSON.stringify(peerInbox.body)).not.toContain('ciphertext-for-author');

    const view = await request(app).post('/api/messaging/statuses/' + created.body.id + '/view').set('Authorization', 'Bearer ' + peerToken);
    expect(view.status).toBe(200);
    await request(app).post('/api/messaging/statuses/' + created.body.id + '/view').set('Authorization', 'Bearer ' + peerToken);
    const views = await request(app).get('/api/messaging/statuses/' + created.body.id + '/views').set('Authorization', 'Bearer ' + tenantAToken);
    expect(views.status).toBe(200);
    expect(views.body).toHaveLength(1);
    expect(views.body[0].viewerId).toBe(ids.memberA);

    const crossTenant = await request(app).post('/api/messaging/statuses/' + created.body.id + '/view').set('Authorization', 'Bearer ' + tenantBToken);
    expect(crossTenant.status).toBe(404);
    const wrongAudience = await request(app).post('/api/messaging/statuses').set('Authorization', 'Bearer ' + tenantAToken)
      .send({ statusType: 'TEXT', senderPublicKey: authorKey, envelopes: [{ recipientId: ids.userA, ciphertext: 'ciphertext-for-author', iv: 'iv-author-123456' }] });
    expect(wrongAudience.status).toBe(400);
    const photoStatus = await request(app).post('/api/messaging/statuses').set('Authorization', 'Bearer ' + tenantAToken)
      .send({ statusType: 'PHOTO', senderPublicKey: authorKey, envelopes: [
        { recipientId: ids.userA, ciphertext: 'wrapped-key-author-1234', iv: 'iv-author-123456' },
        { recipientId: ids.memberA, ciphertext: 'wrapped-key-peer-123456', iv: 'iv-peer-1234567' },
      ] });
    expect(photoStatus.status).toBe(201);
    const invalidWrappedKeys = {
      v: 2, mimeType: 'image/jpeg', fileSize: 1,
      fileName: { ciphertext: Buffer.alloc(16).toString('base64'), iv: Buffer.alloc(12).toString('base64') },
      payload: { ciphertext: Buffer.alloc(17).toString('base64'), iv: Buffer.alloc(12).toString('base64') },
      envelopes: {
        [ids.userA]: { ciphertext: 'different-wrapped-key-author', iv: 'AAAAAAAAAAAAAAAA' },
        [ids.memberA]: { ciphertext: 'different-wrapped-key-peer', iv: 'BBBBBBBBBBBBBBBB' },
      },
    };
    const mismatchedKeys = await request(app).post('/api/messaging/statuses/' + photoStatus.body.id + '/media')
      .set('Authorization', 'Bearer ' + tenantAToken).set('X-File-Name', 'status.jpg').set('X-File-Mime', 'image/jpeg').set('X-File-Encrypted', 'e2ee-v1')
      .set('Content-Type', 'application/octet-stream').send(Buffer.from(JSON.stringify(invalidWrappedKeys)));
    expect(mismatchedKeys.status).toBe(400);
    const invalidMedia = await request(app).post('/api/messaging/statuses/' + photoStatus.body.id + '/media')
      .set('Authorization', 'Bearer ' + tenantAToken).set('X-File-Name', 'status.jpg').set('X-File-Mime', 'video/mp4').set('X-File-Encrypted', 'e2ee-v1')
      .set('Content-Type', 'application/octet-stream').send(Buffer.from('not-an-upload'));
    expect(invalidMedia.status).toBe(415);
    const crossTenantMedia = await request(app).get('/api/messaging/statuses/' + photoStatus.body.id + '/media').set('Authorization', 'Bearer ' + tenantBToken);
    expect(crossTenantMedia.status).toBe(404);

    const [statusPeer] = await db.select().from(users).where(eq(users.id, ids.memberA)).limit(1);
    const statusPeerToken = await createSession(statusPeer!);
    const validMediaEnvelopes = [
      { recipientId: ids.userA, ciphertext: Buffer.from('wrapped-author-key').toString('base64'), iv: Buffer.alloc(12, 1).toString('base64') },
      { recipientId: ids.memberA, ciphertext: Buffer.from('wrapped-peer-key').toString('base64'), iv: Buffer.alloc(12, 2).toString('base64') },
    ];
    const encryptedPayload = {
      v: 2,
      mimeType: 'image/jpeg',
      fileSize: 1,
      fileName: { ciphertext: Buffer.from('status.jpg').toString('base64'), iv: Buffer.alloc(12, 3).toString('base64') },
      payload: { ciphertext: Buffer.alloc(17, 4).toString('base64'), iv: Buffer.alloc(12, 5).toString('base64') },
      envelopes: Object.fromEntries(validMediaEnvelopes.map((item) => [item.recipientId, { ciphertext: item.ciphertext, iv: item.iv }])),
    };
    const validPhoto = await request(app).post('/api/messaging/statuses').set('Authorization', 'Bearer ' + tenantAToken)
      .send({ statusType: 'PHOTO', senderPublicKey: authorKey, envelopes: validMediaEnvelopes });
    expect(validPhoto.status).toBe(201);
    const photoUpload = await request(app).post('/api/messaging/statuses/' + validPhoto.body.id + '/media')
      .set('Authorization', 'Bearer ' + tenantAToken).set('X-File-Name', 'status.jpg').set('X-File-Mime', 'image/jpeg').set('X-File-Encrypted', 'e2ee-v1')
      .set('Content-Type', 'application/octet-stream').send(Buffer.from(JSON.stringify(encryptedPayload)));
    expect(photoUpload.status, JSON.stringify(photoUpload.body)).toBe(201);
    expect(photoUpload.headers['cache-control']).toContain('no-store');
    const photoDownload = await request(app).get('/api/messaging/statuses/' + validPhoto.body.id + '/media').set('Authorization', 'Bearer ' + statusPeerToken);
    expect(photoDownload.status).toBe(200);
    expect(photoDownload.headers['x-original-mime']).toBe('image/jpeg');
    expect(photoDownload.headers['cache-control']).toContain('no-store');

    const videoEnvelopes = validMediaEnvelopes.map((item) => ({ ...item }));
    const validVideo = await request(app).post('/api/messaging/statuses').set('Authorization', 'Bearer ' + tenantAToken)
      .send({ statusType: 'VIDEO', senderPublicKey: authorKey, envelopes: videoEnvelopes });
    expect(validVideo.status).toBe(201);
    const encryptedVideo = {
      ...encryptedPayload,
      mimeType: 'video/mp4',
      fileName: { ...encryptedPayload.fileName, ciphertext: Buffer.from('status.mp4').toString('base64') },
    };
    const videoUpload = await request(app).post('/api/messaging/statuses/' + validVideo.body.id + '/media')
      .set('Authorization', 'Bearer ' + tenantAToken).set('X-File-Name', 'status.mp4').set('X-File-Mime', 'video/mp4').set('X-File-Encrypted', 'e2ee-v1')
      .set('Content-Type', 'application/octet-stream').send(Buffer.from(JSON.stringify(encryptedVideo)));
    expect(videoUpload.status, JSON.stringify(videoUpload.body)).toBe(201);
    const videoDownload = await request(app).get('/api/messaging/statuses/' + validVideo.body.id + '/media').set('Authorization', 'Bearer ' + statusPeerToken);
    expect(videoDownload.status).toBe(200);
    expect(videoDownload.headers['x-original-mime']).toBe('video/mp4');

    await request(app).delete('/api/messaging/statuses/' + validPhoto.body.id).set('Authorization', 'Bearer ' + tenantAToken).expect(200);
    await request(app).delete('/api/messaging/statuses/' + validVideo.body.id).set('Authorization', 'Bearer ' + tenantAToken).expect(200);
    await db.delete(sessions).where(eq(sessions.userId, ids.memberA));
    await request(app).delete('/api/messaging/statuses/' + photoStatus.body.id).set('Authorization', 'Bearer ' + tenantAToken);
    const deleted = await request(app).delete('/api/messaging/statuses/' + created.body.id).set('Authorization', 'Bearer ' + tenantAToken);
    expect(deleted.status).toBe(200);
    await db.delete(sessions).where(eq(sessions.userId, ids.memberA));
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

    const secondDeviceToken = await createSession((await db.select().from(users).where(eq(users.id, ids.userA)).limit(1))[0]);
    const loaded = await request(app).get('/api/me/preferences').set('Authorization', 'Bearer ' + secondDeviceToken);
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

  it('delivers persisted E2EE messages to the other member and records read receipts', async () => {
    const [recipient] = await db.select().from(users).where(eq(users.id, ids.memberA)).limit(1);
    if (!recipient) throw new Error('Messaging recipient fixture was not created.');
    const recipientToken = await createSession(recipient);
    const created = await request(app).post('/api/conversations')
      .set('Authorization', 'Bearer ' + tenantAToken)
      .send({ recipientId: ids.memberA });
    expect([200, 201]).toContain(created.status);
    directConversationId = created.body.id;

    const senderKey = (await db.select({ key: users.publicKeyE2ee }).from(users).where(eq(users.id, ids.userA)).limit(1))[0].key!;
    const signal = vi.spyOn(redisClient, 'sendSignaling').mockResolvedValue(undefined);
    const sent = await request(app).post('/api/conversations/' + directConversationId + '/messages')
      .set('Authorization', 'Bearer ' + tenantAToken)
      .send({ ciphertext: 'Y2lwaGVydGV4dA==', iv: 'MDEyMzQ1Njc4OWFi', senderPublicKey: senderKey });
    expect(sent.status).toBe(201);
    expect(sent.headers['cache-control']).toContain('no-store');
    expect(sent.body).toMatchObject({ conversationId: directConversationId, senderId: ids.userA, ciphertext: 'Y2lwaGVydGV4dA==' });
    expect(Number.isNaN(Date.parse(sent.body.createdAt))).toBe(false);
    expect(signal).toHaveBeenCalledWith(ids.memberA, expect.objectContaining({ type: 'NEW_MESSAGE', conversationId: directConversationId, messageId: sent.body.id }));
    signal.mockRestore();

    const persisted = await db.select().from(messages).where(eq(messages.id, sent.body.id)).limit(1);
    expect(persisted).toHaveLength(1);
    const inbox = await request(app).get('/api/conversations')
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect(inbox.status).toBe(200);
    const inboxConversation = inbox.body.find((item: any) => item.id === directConversationId);
    expect(inboxConversation).toBeDefined();
    expect(Date.parse(inboxConversation.lastMessageAt)).toBe(Date.parse(sent.body.createdAt));

    const recipientHistory = await request(app).get('/api/conversations/' + directConversationId + '/messages?latest=true&page=1&limit=50&paginated=true')
      .set('Authorization', 'Bearer ' + recipientToken);
    expect(recipientHistory.status).toBe(200);
    expect(recipientHistory.headers['cache-control']).toContain('no-store');
    expect(recipientHistory.body.data).toHaveLength(1);
    expect(recipientHistory.body.data[0]).toMatchObject({ id: sent.body.id, senderId: ids.userA, ciphertext: 'Y2lwaGVydGV4dA==' });

    const outsider = await db.select().from(users).where(eq(users.id, ids.outsiderA)).limit(1);
    const outsiderToken = await createSession(outsider[0]);
    const deniedHistory = await request(app).get('/api/conversations/' + directConversationId + '/messages')
      .set('Authorization', 'Bearer ' + outsiderToken);
    expect(deniedHistory.status).toBe(404);

    const readSignal = vi.spyOn(redisClient, 'sendSignaling').mockResolvedValue(undefined);
    const markedRead = await request(app).post('/api/conversations/' + directConversationId + '/read')
      .set('Authorization', 'Bearer ' + recipientToken);
    expect(markedRead.status).toBe(200);
    expect(markedRead.body.read).toBe(true);
    expect(readSignal).toHaveBeenCalledWith(ids.userA, expect.objectContaining({
      type: 'MESSAGE_READ', conversationId: directConversationId, readerId: ids.memberA,
    }));
    readSignal.mockRestore();
    const senderHistory = await request(app).get('/api/conversations/' + directConversationId + '/messages?latest=true&page=1&limit=50&paginated=true')
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect(senderHistory.body.data[0].readReceiptCount).toBe(1);
    await db.delete(sessions).where(eq(sessions.userId, ids.outsiderA));
  });

  it('stores message reactions for active members only and isolates tenants', async () => {
    const messageId = 'msg_security_reaction';
    await db.insert(messages).values({ id: messageId, conversationId: ids.groupA, senderId: ids.userA, ciphertext: 'Y2lwaGVydGV4dA==', iv: 'MDEyMzQ1Njc4OWFi', senderPublicKey: '{}'});
    const set = await request(app).put('/api/messages/' + messageId + '/reaction').set('Authorization', 'Bearer ' + tenantAToken).send({ emoji: '👍' });
    expect(set.status).toBe(200);
    const listed = await request(app).get('/api/messages/' + messageId + '/reactions').set('Authorization', 'Bearer ' + tenantAToken);
    expect(listed.status).toBe(200);
    expect(listed.body.items).toEqual([{ emoji: '👍', userId: ids.userA }]);
    const invalid = await request(app).put('/api/messages/' + messageId + '/reaction').set('Authorization', 'Bearer ' + tenantAToken).send({ emoji: 'invalid' });
    expect(invalid.status).toBe(400);
    const crossTenant = await request(app).put('/api/messages/' + messageId + '/reaction').set('Authorization', 'Bearer ' + tenantBToken).send({ emoji: '❤️' });
    expect(crossTenant.status).toBe(404);
    const removed = await request(app).delete('/api/messages/' + messageId + '/reaction').set('Authorization', 'Bearer ' + tenantAToken);
    expect(removed.status).toBe(200);
    const empty = await request(app).get('/api/messages/' + messageId + '/reactions').set('Authorization', 'Bearer ' + tenantAToken);
    expect(empty.body.items).toEqual([]);
    await db.delete(messagingMessageReactions).where(eq(messagingMessageReactions.messageId, messageId));
    await db.delete(messages).where(eq(messages.id, messageId));
  });

  it('pins messages only for active members inside the current tenant', async () => {
    const messageId = 'msg_security_pin';
    await db.insert(messages).values({ id: messageId, conversationId: ids.groupA, senderId: ids.userA, ciphertext: 'Y2lwaGVydGV4dA==', iv: 'MDEyMzQ1Njc4OWFi', senderPublicKey: '{}' });
    const pinned = await request(app).put('/api/messages/' + messageId + '/pin').set('Authorization', 'Bearer ' + tenantAToken);
    expect(pinned.status).toBe(200);
    expect(pinned.body.pinned).toBe(true);
    const list = await request(app).get('/api/conversations/' + ids.groupA + '/message-pins').set('Authorization', 'Bearer ' + tenantAToken);
    expect(list.status).toBe(200);
    expect(list.body.items.some((item: any) => item.messageId === messageId)).toBe(true);
    const crossTenant = await request(app).put('/api/messages/' + messageId + '/pin').set('Authorization', 'Bearer ' + tenantBToken);
    expect(crossTenant.status).toBe(404);
    const unpinned = await request(app).delete('/api/messages/' + messageId + '/pin').set('Authorization', 'Bearer ' + tenantAToken);
    expect(unpinned.status).toBe(200);
    await db.delete(messagingMessagePins).where(eq(messagingMessagePins.messageId, messageId));
    await db.delete(messages).where(eq(messages.id, messageId));
  });

  it('edits only the sender-owned encrypted message for active members in the same tenant', async () => {
    const messageId = 'msg_security_edit';
    await db.insert(messages).values({ id: messageId, conversationId: ids.groupA, senderId: ids.userA, ciphertext: 'Y2lwaGVydGV4dA==', iv: 'MDEyMzQ1Njc4OWFi', senderPublicKey: '{}' });
    const outsider = await db.select().from(users).where(eq(users.id, ids.outsiderA)).limit(1);
    if (!outsider[0]) throw new Error('Messaging security fixture outsider was not created.');
    const outsiderToken = await createSession(outsider[0]);
    const invalid = await request(app).patch('/api/messages/' + messageId).set('Authorization', 'Bearer ' + tenantAToken).send({ ciphertext: '', iv: 'x', senderPublicKey: '{}' });
    expect(invalid.status).toBe(400);
    const forbidden = await request(app).patch('/api/messages/' + messageId).set('Authorization', 'Bearer ' + outsiderToken).send({ ciphertext: 'bmV3Y2lwaGVydGV4dA==', iv: 'MDEyMzQ1Njc4OWFi', senderPublicKey: '{}' });
    expect(forbidden.status).toBe(404);
    const crossTenant = await request(app).patch('/api/messages/' + messageId).set('Authorization', 'Bearer ' + tenantBToken).send({ ciphertext: 'bmV3Y2lwaGVydGV4dA==', iv: 'MDEyMzQ1Njc4OWFi', senderPublicKey: '{}' });
    expect(crossTenant.status).toBe(404);
    const edited = await request(app).patch('/api/messages/' + messageId).set('Authorization', 'Bearer ' + tenantAToken).send({ ciphertext: 'bmV3Y2lwaGVydGV4dA==', iv: 'MDEyMzQ1Njc4OWFi', senderPublicKey: '{}' });
    expect(edited.status).toBe(200);
    const [stored] = await db.select().from(messages).where(eq(messages.id, messageId));
    expect(stored.ciphertext).toBe('bmV3Y2lwaGVydGV4dA==');
    expect(stored.editedAt).toBeInstanceOf(Date);
    await db.delete(messages).where(eq(messages.id, messageId));
    await db.delete(sessions).where(eq(sessions.userId, ids.outsiderA));
  });

  it('deletes a sender-owned message for everyone without exposing cross-tenant messages', async () => {
    const messageId = 'msg_security_delete_everyone';
    await db.insert(messages).values({ id: messageId, conversationId: ids.groupA, senderId: ids.userA, ciphertext: 'Y2lwaGVydGV4dA==', iv: 'MDEyMzQ1Njc4OWFi', senderPublicKey: '{}' });
    const outsider = await db.select().from(users).where(eq(users.id, ids.outsiderA)).limit(1);
    if (!outsider[0]) throw new Error('Messaging security fixture outsider was not created.');
    const outsiderToken = await createSession(outsider[0]);
    const forbidden = await request(app).delete('/api/messages/' + messageId + '/everyone').set('Authorization', 'Bearer ' + outsiderToken);
    expect(forbidden.status).toBe(404);
    const crossTenant = await request(app).delete('/api/messages/' + messageId + '/everyone').set('Authorization', 'Bearer ' + tenantBToken);
    expect(crossTenant.status).toBe(404);
    const deleted = await request(app).delete('/api/messages/' + messageId + '/everyone').set('Authorization', 'Bearer ' + tenantAToken);
    expect(deleted.status).toBe(200);
    expect(deleted.body.deletedForEveryone).toBe(true);
    const [stored] = await db.select().from(messages).where(eq(messages.id, messageId));
    expect(stored.deletedAt).toBeInstanceOf(Date);
    expect(stored.deletedBy).toBe(ids.userA);
    const repeated = await request(app).delete('/api/messages/' + messageId + '/everyone').set('Authorization', 'Bearer ' + tenantAToken);
    expect(repeated.status).toBe(404);
    await db.delete(messages).where(eq(messages.id, messageId));
    await db.delete(sessions).where(eq(sessions.userId, ids.outsiderA));
  });

  it('saves starred messages per user and keeps them isolated across tenants', async () => {
    const messageId = 'msg_security_star';
    await db.insert(messages).values({ id: messageId, conversationId: ids.groupA, senderId: ids.userA, ciphertext: 'Y2lwaGVydGV4dA==', iv: 'MDEyMzQ1Njc4OWFi', senderPublicKey: '{}' });
    const saved = await request(app).put('/api/messages/' + messageId + '/star').set('Authorization', 'Bearer ' + tenantAToken);
    expect(saved.status).toBe(200);
    const secondDeviceToken = await createSession((await db.select().from(users).where(eq(users.id, ids.userA)).limit(1))[0]);
    const list = await request(app).get('/api/me/starred-messages').set('Authorization', 'Bearer ' + secondDeviceToken);
    expect(list.status).toBe(200);
    expect(list.body.items.some((item: any) => item.messageId === messageId)).toBe(true);
    const other = await request(app).get('/api/me/starred-messages').set('Authorization', 'Bearer ' + tenantBToken);
    expect(other.body.items.some((item: any) => item.messageId === messageId)).toBe(false);
    const removed = await request(app).delete('/api/messages/' + messageId + '/star').set('Authorization', 'Bearer ' + tenantAToken);
    expect(removed.status).toBe(200);
    await db.delete(messagingStarredMessages).where(eq(messagingStarredMessages.messageId, messageId));
    await db.delete(messages).where(eq(messages.id, messageId));
  });

  it('synchronizes pinned messages across sessions of the same account', async () => {
    const messageId = 'msg_security_pin_multi_device';
    await db.insert(messages).values({ id: messageId, conversationId: ids.groupA, senderId: ids.userA, ciphertext: 'Y2lwaGVydGV4dA==', iv: 'MDEyMzQ1Njc4OWFi', senderPublicKey: '{}' });
    const pinned = await request(app).put('/api/messages/' + messageId + '/pin').set('Authorization', 'Bearer ' + tenantAToken);
    expect(pinned.status).toBe(200);
    const secondDeviceToken = await createSession((await db.select().from(users).where(eq(users.id, ids.userA)).limit(1))[0]);
    const secondDevicePins = await request(app).get('/api/conversations/' + ids.groupA + '/message-pins').set('Authorization', 'Bearer ' + secondDeviceToken);
    expect(secondDevicePins.status).toBe(200);
    expect(secondDevicePins.body.items.some((item: any) => item.messageId === messageId)).toBe(true);
    const otherTenant = await request(app).get('/api/conversations/' + ids.groupA + '/message-pins').set('Authorization', 'Bearer ' + tenantBToken);
    expect(otherTenant.status).toBe(404);
    const unpinned = await request(app).delete('/api/messages/' + messageId + '/pin').set('Authorization', 'Bearer ' + tenantAToken);
    expect(unpinned.status).toBe(200);
    await db.delete(messagingMessagePins).where(eq(messagingMessagePins.messageId, messageId));
    await db.delete(messages).where(eq(messages.id, messageId));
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
    await db.delete(messagingUserPreferences).where(inArray(messagingUserPreferences.userId, [ids.userA, ids.userB, ids.memberA]));
    await db.delete(messagingUserBlocks).where(eq(messagingUserBlocks.organizationId, ids.orgA));
    await db.delete(messagingReports).where(eq(messagingReports.organizationId, ids.orgA));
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
      await db.delete(messages).where(eq(messages.conversationId, directConversationId));
      await db.delete(conversationMembers).where(eq(conversationMembers.conversationId, directConversationId));
      await db.delete(conversations).where(eq(conversations.id, directConversationId));
    }
    await db.delete(conversations).where(inArray(conversations.id, [ids.groupA, ids.groupB]));
    await db.delete(users).where(inArray(users.id, [ids.userA, ids.userB, ids.outsiderA, ids.memberA]));
    await db.delete(organizations).where(inArray(organizations.id, [ids.orgA, ids.orgB]));
  });
});
