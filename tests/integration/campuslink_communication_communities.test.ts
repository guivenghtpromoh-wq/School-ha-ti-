import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq, sql } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import { createSession } from '../../src/server/auth.ts';
import {
  auditLogs, groupEvents, groupEventRsvps, groupJoinRequests, groupMembers, groups,
  notifications, organizations, sessions, socialConversationMembers, socialConversations,
  socialBlocks, users,
} from '../../src/db/schema.ts';

describe('CampusLink communication, relationships, communities and events', () => {
  const organizationId = 'org_campuslink_phase56';
  const otherOrganizationId = 'org_campuslink_phase56_other';
  const adminId = 'usr_campuslink_phase56_admin';
  const memberId = 'usr_campuslink_phase56_member';
  const thirdId = 'usr_campuslink_phase56_third';
  const fourthId = 'usr_campuslink_phase56_fourth';
  const outsiderId = 'usr_campuslink_phase56_outsider';
  const csrf = 'campuslink_phase56_csrf';
  const publicKey = JSON.stringify({ kty: 'EC', crv: 'P-256', x: 'dGVzdC14', y: 'dGVzdC15' });
  let app: any;
  let adminToken = '';
  let memberToken = '';
  let thirdToken = '';
  let fourthToken = '';
  let outsiderToken = '';
  let directConversationId = '';
  let legacyMixedConversationId = '';
  let groupConversationId = '';
  let communityId = '';
  let eventId = '';
  let friendRequestId = '';

  const cookie = (token: string) => `sh_session=${token}`;
  const mutate = (token: string, method: 'post' | 'patch' | 'put' | 'delete', path: string) =>
    (request(app) as any)[method](path)
      .set('Cookie', [cookie(token), `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf);

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await db.insert(organizations).values([
      { id: organizationId, name: 'CampusLink Phase 5-6 Test', code: 'CL-P56-TEST', status: 'ACTIVE' },
      { id: otherOrganizationId, name: 'CampusLink Phase 5-6 Other', code: 'CL-P56-OTHER', status: 'ACTIVE' },
    ]).onConflictDoNothing();

    const makeUser = (id: string, organization: string, suffix: string, role = 'ELEVE') => ({
      id, organizationId: organization, institutionalId: `CL-P56-${suffix}`,
      email: `campuslink.phase56.${suffix.toLowerCase()}@test.invalid`,
      passwordHash: 'test-only-hash', role, fullName: `CampusLink ${suffix}`,
      phone: '', isActive: true, publicKeyE2ee: publicKey,
    });
    await db.insert(users).values([
      makeUser(adminId, organizationId, 'ADMIN'),
      makeUser(memberId, organizationId, 'MEMBER', 'PROFESSEUR'),
      makeUser(thirdId, organizationId, 'THIRD', 'ELEVE'),
      makeUser(fourthId, organizationId, 'FOURTH', 'PARENT'),
      makeUser(outsiderId, otherOrganizationId, 'OUTSIDER'),
    ]).onConflictDoNothing();

    adminToken = await createSession({
      id: adminId, organizationId, institutionalId: 'CL-P56-ADMIN',
      email: 'campuslink.phase56.admin@test.invalid', role: 'ELEVE',
      fullName: 'CampusLink ADMIN', phone: '', isActive: true,
    } as any);
    memberToken = await createSession({
      id: memberId, organizationId, institutionalId: 'CL-P56-MEMBER',
      email: 'campuslink.phase56.member@test.invalid', role: 'PROFESSEUR',
      fullName: 'CampusLink MEMBER', phone: '', isActive: true,
    } as any);
    thirdToken = await createSession({
      id: thirdId, organizationId, institutionalId: 'CL-P56-THIRD',
      email: 'campuslink.phase56.third@test.invalid', role: 'ELEVE',
      fullName: 'CampusLink THIRD', phone: '', isActive: true,
    } as any);
    fourthToken = await createSession({
      id: fourthId, organizationId, institutionalId: 'CL-P56-FOURTH',
      email: 'campuslink.phase56.fourth@test.invalid', role: 'PARENT',
      fullName: 'CampusLink FOURTH', phone: '', isActive: true,
    } as any);
    outsiderToken = await createSession({
      id: outsiderId, organizationId: otherOrganizationId, institutionalId: 'CL-P56-OUTSIDER',
      email: 'campuslink.phase56.outsider@test.invalid', role: 'ELEVE',
      fullName: 'CampusLink OUTSIDER', phone: '', isActive: true,
    } as any);
  });

  it('enforces the full contact-request lifecycle before opening a direct conversation', async () => {
    const directory = await request(app).get('/api/social/messages/members').set('Cookie', cookie(adminToken));
    expect(directory.status).toBe(200);
    expect(directory.body.items.some((person: any) => person.id === thirdId)).toBe(true);
    expect(directory.body.items.some((person: any) => person.id === memberId)).toBe(false);
    expect(directory.body.items.some((person: any) => person.id === outsiderId)).toBe(false);
    expect(directory.body.items.find((person: any) => person.id === thirdId)).not.toHaveProperty('email');

    const studentToTeacher = await mutate(adminToken, 'post', `/api/social/friend-requests/${memberId}`).send({});
    expect(studentToTeacher.status).toBe(403);
    const parentToStudent = await mutate(fourthToken, 'post', `/api/social/friend-requests/${thirdId}`).send({});
    expect(parentToStudent.status).toBe(403);
    const studentToTeacherChat = await mutate(adminToken, 'post', '/api/social/messages/conversations')
      .send({ type: 'DIRECT', recipientId: memberId });
    expect(studentToTeacherChat.status).toBe(403);

    const sent = await mutate(adminToken, 'post', `/api/social/friend-requests/${thirdId}`).send({});
    expect(sent.status).toBe(201);
    friendRequestId = sent.body.id;
    expect(sent.body.status).toBe('PENDING');

    const received = await request(app).get('/api/social/friend-requests?direction=received')
      .set('Cookie', cookie(thirdToken));
    expect(received.status).toBe(200);
    expect(received.body.items.some((item: any) => item.id === friendRequestId)).toBe(true);

    const wrongActor = await mutate(adminToken, 'patch', `/api/social/friend-requests/${friendRequestId}`).send({ action: 'ACCEPT' });
    expect(wrongActor.status).toBe(403);

    const beforeAcceptance = await mutate(adminToken, 'post', '/api/social/messages/conversations')
      .send({ type: 'DIRECT', recipientId: memberId });
    expect(beforeAcceptance.status).toBe(403);

    const accepted = await mutate(thirdToken, 'patch', `/api/social/friend-requests/${friendRequestId}`).send({ action: 'ACCEPT' });
    expect(accepted.status).toBe(200);
    expect(accepted.body.status).toBe('ACCEPTED');

    const opened = await mutate(adminToken, 'post', '/api/social/messages/conversations')
      .send({ type: 'DIRECT', recipientId: thirdId });
    expect(opened.status).toBe(201);
    directConversationId = opened.body.id;
    const reopened = await mutate(thirdToken, 'post', '/api/social/messages/conversations')
      .send({ type: 'DIRECT', recipientId: adminId });
    expect(reopened.status).toBe(201);
    expect(reopened.body.id).toBe(directConversationId);

    const outsiderHistory = await request(app).get(`/api/social/messages/conversations/${directConversationId}`)
      .set('Cookie', cookie(outsiderToken));
    expect(outsiderHistory.status).toBe(404);

    legacyMixedConversationId = 'scv_campuslink_legacy_mixed_roles';
    await db.insert(socialConversations).values({
      id: legacyMixedConversationId, directKey: 'legacy-mixed:' + organizationId,
      conversationType: 'DIRECT', title: '', createdByUserId: adminId,
    });
    await db.insert(socialConversationMembers).values([
      { id: 'scm_campuslink_legacy_mixed_student', conversationId: legacyMixedConversationId, userId: adminId, role: 'OWNER' },
      { id: 'scm_campuslink_legacy_mixed_teacher', conversationId: legacyMixedConversationId, userId: memberId, role: 'MEMBER' },
    ]);
    const legacyMixedHistory = await request(app).get(`/api/social/messages/conversations/${legacyMixedConversationId}`)
      .set('Cookie', cookie(adminToken));
    expect(legacyMixedHistory.status).toBe(404);
    const legacyMixedSend = await mutate(adminToken, 'post', `/api/social/messages/conversations/${legacyMixedConversationId}`)
      .send({ ciphertext: 'ciphertext', iv: 'iv', senderPublicKey: publicKey });
    expect(legacyMixedSend.status).toBe(404);

    const staleRequest = await mutate(memberToken, 'post', `/api/social/friend-requests/${fourthId}`).send({});
    expect(staleRequest.status).toBe(201);
    await db.update(users).set({ isActive: false }).where(eq(users.id, memberId));
    const staleAcceptance = await mutate(fourthToken, 'patch', `/api/social/friend-requests/${staleRequest.body.id}`)
      .send({ action: 'ACCEPT' });
    expect(staleAcceptance.status).toBe(409);
    await db.update(users).set({ isActive: true }).where(eq(users.id, memberId));
  });

  it('keeps group conversations within active members and enforces owner permissions', async () => {
    const created = await mutate(adminToken, 'post', '/api/social/messages/conversations')
      .send({ type: 'GROUP', title: 'Groupe de travail', memberIds: [memberId, thirdId] });
    expect(created.status).toBe(201);
    groupConversationId = created.body.id;

    const memberList = await request(app).get(`/api/social/messages/conversations/${groupConversationId}/members`)
      .set('Cookie', cookie(memberToken));
    expect(memberList.status).toBe(200);
    expect(memberList.body).toHaveLength(3);

    const outsiderHistory = await request(app).get(`/api/social/messages/conversations/${groupConversationId}`)
      .set('Cookie', cookie(outsiderToken));
    expect(outsiderHistory.status).toBe(404);

    const forbiddenAdd = await mutate(memberToken, 'post', `/api/social/messages/conversations/${groupConversationId}/members`)
      .send({ memberIds: [fourthId] });
    expect(forbiddenAdd.status).toBe(403);

    const ownerAdd = await mutate(adminToken, 'post', `/api/social/messages/conversations/${groupConversationId}/members`)
      .send({ memberIds: [fourthId] });
    expect(ownerAdd.status).toBe(201);
    expect(ownerAdd.body.added).toBe(1);

    const crossSchoolAdd = await mutate(adminToken, 'post', `/api/social/messages/conversations/${groupConversationId}/members`)
      .send({ memberIds: [outsiderId] });
    expect(crossSchoolAdd.status).toBe(409);

    const leave = await mutate(memberToken, 'delete', `/api/social/messages/conversations/${groupConversationId}/members/me`);
    expect(leave.status).toBe(200);
    const formerMemberHistory = await request(app).get(`/api/social/messages/conversations/${groupConversationId}`)
      .set('Cookie', cookie(memberToken));
    expect(formerMemberHistory.status).toBe(404);
  });

  it('protects community events, enforces organizer permissions and records RSVP changes', async () => {
    const createdCommunity = await mutate(adminToken, 'post', '/api/social/groups')
      .send({ name: 'Communauté événements', description: 'Tests des événements CampusLink.', visibility: 'PRIVATE' });
    expect(createdCommunity.status).toBe(201);
    communityId = createdCommunity.body.id;

    const join = await mutate(memberToken, 'post', `/api/social/groups/${communityId}/requests`).send({});
    expect(join.status).toBe(201);
    const pending = await request(app).get(`/api/social/groups/${communityId}/requests`).set('Cookie', cookie(adminToken));
    expect(pending.status).toBe(200);
    const requestId = pending.body[0].id;
    const approved = await mutate(adminToken, 'patch', `/api/social/groups/${communityId}/requests/${requestId}`)
      .send({ decision: 'APPROVED' });
    expect(approved.status).toBe(200);

    const startsAt = new Date(Date.now() + 2 * 86400000);
    const endsAt = new Date(Date.now() + 2 * 86400000 + 3600000);
    const createdEvent = await mutate(adminToken, 'post', `/api/social/groups/${communityId}/events`)
      .send({
        title: 'Atelier de sciences', description: 'Séance collaborative de test.',
        location: 'Salle 2', timezone: 'America/Port-au-Prince',
        startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(),
      });
    expect(createdEvent.status).toBe(201);
    eventId = createdEvent.body.id;

    const memberRsvp = await mutate(memberToken, 'put', `/api/social/groups/${communityId}/events/${eventId}/rsvp`)
      .send({ status: 'GOING' });
    expect(memberRsvp.status).toBe(200);
    expect(memberRsvp.body.status).toBe('GOING');

    const memberEdit = await mutate(memberToken, 'patch', `/api/social/groups/${communityId}/events/${eventId}`)
      .send({ title: 'Modification non autorisée' });
    expect(memberEdit.status).toBe(403);

    const organizerEdit = await mutate(adminToken, 'patch', `/api/social/groups/${communityId}/events/${eventId}`)
      .send({ title: 'Atelier de sciences révisé' });
    expect(organizerEdit.status).toBe(200);

    const listed = await request(app).get('/api/social/events')
      .query({ start: new Date(Date.now() - 86400000).toISOString(), end: new Date(Date.now() + 7 * 86400000).toISOString() })
      .set('Cookie', cookie(memberToken));
    expect(listed.status).toBe(200);
    expect(listed.body.items.some((item: any) => item.id === eventId)).toBe(true);

    const cancelled = await mutate(adminToken, 'delete', `/api/social/groups/${communityId}/events/${eventId}`);
    expect(cancelled.status).toBe(200);
    const afterCancel = await request(app).get(`/api/social/groups/${communityId}/events`)
      .set('Cookie', cookie(memberToken));
    expect(afterCancel.status).toBe(200);
    expect(afterCancel.body.items.some((item: any) => item.id === eventId)).toBe(false);
  });

  afterAll(async () => {
    if (eventId) await db.delete(groupEventRsvps).where(eq(groupEventRsvps.eventId, eventId));
    if (eventId) await db.delete(groupEvents).where(eq(groupEvents.id, eventId));
    if (communityId) await db.delete(groupJoinRequests).where(eq(groupJoinRequests.groupId, communityId));
    if (communityId) await db.delete(groupMembers).where(eq(groupMembers.groupId, communityId));
    if (communityId) await db.delete(groups).where(eq(groups.id, communityId));
    if (groupConversationId) await db.delete(socialConversationMembers).where(eq(socialConversationMembers.conversationId, groupConversationId));
    if (directConversationId) await db.delete(socialConversationMembers).where(eq(socialConversationMembers.conversationId, directConversationId));
    if (legacyMixedConversationId) await db.delete(socialConversationMembers).where(eq(socialConversationMembers.conversationId, legacyMixedConversationId));
    if (groupConversationId) await db.delete(socialConversations).where(eq(socialConversations.id, groupConversationId));
    if (directConversationId) await db.delete(socialConversations).where(eq(socialConversations.id, directConversationId));
    if (legacyMixedConversationId) await db.delete(socialConversations).where(eq(socialConversations.id, legacyMixedConversationId));
    await db.execute(sql`DELETE FROM campuslink_friend_requests WHERE organization_id = ${organizationId} AND (requester_id IN (${adminId}, ${memberId}, ${thirdId}, ${fourthId}) OR recipient_id IN (${adminId}, ${memberId}, ${thirdId}, ${fourthId}))`);
    await db.delete(socialBlocks).where(sql`blocker_id IN (${adminId}, ${memberId}, ${thirdId}, ${fourthId}, ${outsiderId}) OR blocked_id IN (${adminId}, ${memberId}, ${thirdId}, ${fourthId}, ${outsiderId})`);
    await db.delete(notifications).where(sql`user_id IN (${adminId}, ${memberId}, ${thirdId}, ${fourthId}, ${outsiderId})`);
    for (const userId of [adminId, memberId, thirdId, fourthId, outsiderId]) {
      await db.delete(sessions).where(eq(sessions.userId, userId));
      await db.delete(auditLogs).where(eq(auditLogs.userId, userId));
    }
    await db.delete(users).where(sql`id IN (${adminId}, ${memberId}, ${thirdId}, ${fourthId}, ${outsiderId})`);
    await db.delete(organizations).where(eq(organizations.id, organizationId));
    await db.delete(organizations).where(eq(organizations.id, otherOrganizationId));
  });
});
