import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import { createSession } from '../../src/server/auth.ts';
import { deleteFile } from '../../src/server/storage.ts';
import {
  auditLogs, organizations, users, sessions, groups, groupMembers, groupJoinRequests, groupFiles,
  posts, socialPolls, socialPollOptions, socialPollVotes,
} from '../../src/db/schema.ts';

describe('CampusLink groups and polls integration', () => {
  const organizationId = 'org_campuslink_collab_test';
  const otherOrganizationId = 'org_campuslink_collab_other';
  const adminId = 'usr_campuslink_collab_admin';
  const memberId = 'usr_campuslink_collab_member';
  const outsiderId = 'usr_campuslink_collab_outsider';
  const csrf = 'campuslink_collab_csrf_test';
  let app: any;
  let adminToken: string;
  let memberToken: string;
  let outsiderToken: string;
  let groupId = '';
  let teacherGroupId = '';
  let groupFileId = '';
  let privateVideoPostId = '';
  let postId = '';
  let pollId = '';

  const cookie = (token: string) => `sh_session=${token}`;
  const mutation = (token: string) => ({
    post: (path: string) => request(app).post(path)
      .set('Cookie', [cookie(token), `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf),
    patch: (path: string) => request(app).patch(path)
      .set('Cookie', [cookie(token), `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf),
    delete: (path: string) => request(app).delete(path)
      .set('Cookie', [cookie(token), `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf),
  });

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();

    await db.insert(organizations).values([
      { id: organizationId, name: 'CampusLink Collaboration Integration', code: 'CL-COLLAB-TEST', status: 'ACTIVE' },
      { id: otherOrganizationId, name: 'CampusLink Other Collaboration', code: 'CL-COLLAB-OTHER', status: 'ACTIVE' },
    ]).onConflictDoNothing();

    await db.insert(users).values([
      {
        id: adminId, organizationId, institutionalId: 'CL-COLLAB-ADMIN',
        email: 'campuslink.collab.admin@test.invalid', passwordHash: 'test-only-hash',
        role: 'ELEVE', fullName: 'CampusLink Admin Test', phone: '', isActive: true,
      },
      {
        id: memberId, organizationId, institutionalId: 'CL-COLLAB-MEMBER',
        email: 'campuslink.collab.member@test.invalid', passwordHash: 'test-only-hash',
        role: 'PROFESSEUR', fullName: 'CampusLink Member Test', phone: '', isActive: true,
      },
      {
        id: outsiderId, organizationId: otherOrganizationId, institutionalId: 'CL-COLLAB-OUTSIDER',
        email: 'campuslink.collab.outsider@test.invalid', passwordHash: 'test-only-hash',
        role: 'ELEVE', fullName: 'CampusLink Outsider Test', phone: '', isActive: true,
      },
    ]).onConflictDoNothing();

    adminToken = await createSession({
      id: adminId, organizationId, institutionalId: 'CL-COLLAB-ADMIN',
      email: 'campuslink.collab.admin@test.invalid', role: 'ELEVE',
      fullName: 'CampusLink Admin Test', phone: '', isActive: true,
    } as any);
    memberToken = await createSession({
      id: memberId, organizationId, institutionalId: 'CL-COLLAB-MEMBER',
      email: 'campuslink.collab.member@test.invalid', role: 'PROFESSEUR',
      fullName: 'CampusLink Member Test', phone: '', isActive: true,
    } as any);
    outsiderToken = await createSession({
      id: outsiderId, organizationId: otherOrganizationId, institutionalId: 'CL-COLLAB-OUTSIDER',
      email: 'campuslink.collab.outsider@test.invalid', role: 'ELEVE',
      fullName: 'CampusLink Outsider Test', phone: '', isActive: true,
    } as any);
  });

  it('allows a professor to create and administer a school group', async () => {
    const created = await mutation(memberToken)
      .post('/api/social/groups')
      .send({ name: 'Groupe pédagogique du professeur', description: 'Espace de travail de classe.', visibility: 'PRIVATE' });

    expect(created.status).toBe(201);
    teacherGroupId = created.body.id;
    expect(created.body.creatorId).toBe(memberId);
    expect(created.body.isMember).toBe(true);

    const details = await request(app)
      .get(`/api/social/groups/${teacherGroupId}/details`)
      .set('Cookie', cookie(memberToken));
    expect(details.status).toBe(200);
    expect(details.body.myRole).toBe('ADMIN');
  });

  it('creates a private community and approves a membership request', async () => {
    const created = await mutation(adminToken)
      .post('/api/social/groups')
      .send({ name: 'Communauté privée test', description: 'Test des demandes privées.', visibility: 'PRIVATE' });

    expect(created.status).toBe(201);
    groupId = created.body.id;
    expect(created.body.visibility).toBe('PRIVATE');

    const requestMembership = await mutation(memberToken)
      .post(`/api/social/groups/${groupId}/requests`)
      .send({});
    expect(requestMembership.status).toBe(201);
    expect(requestMembership.body.status).toBe('PENDING');

    const pending = await request(app)
      .get(`/api/social/groups/${groupId}/requests`)
      .set('Cookie', cookie(adminToken));
    expect(pending.status).toBe(200);
    expect(pending.body).toHaveLength(1);
    const requestId = pending.body[0].id;

    const approved = await mutation(adminToken)
      .patch(`/api/social/groups/${groupId}/requests/${requestId}`)
      .send({ decision: 'APPROVED' });
    expect(approved.status).toBe(200);
    expect(approved.body.status).toBe('APPROVED');

    const details = await request(app)
      .get(`/api/social/groups/${groupId}/details`)
      .set('Cookie', cookie(memberToken));
    expect(details.status).toBe(200);
    expect(details.body.isMember).toBe(true);
  });

  it('restricts private community files to current members, including after removal', async () => {
    const bytes = Buffer.from('%PDF-1.4\\nCampusLink private class notes\\n%%EOF', 'utf8');
    const uploaded = await request(app)
      .post(`/api/social/groups/${groupId}/files`)
      .set('Cookie', [cookie(adminToken), `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf)
      .set('Content-Type', 'application/pdf')
      .set('X-File-Name', encodeURIComponent('class-notes.pdf'))
      .send(bytes);
    expect(uploaded.status).toBe(201);
    groupFileId = uploaded.body.id;

    const memberList = await request(app).get(`/api/social/groups/${groupId}/files`)
      .set('Cookie', cookie(memberToken));
    expect(memberList.status).toBe(200);
    expect(memberList.body.items.some((item: any) => item.id === groupFileId)).toBe(true);

    const memberDownload = await request(app).get(`/api/social/groups/${groupId}/files/${groupFileId}/download`)
      .set('Cookie', cookie(memberToken));
    expect(memberDownload.status).toBe(200);
    expect(memberDownload.body.url).toBeTruthy();
    if (typeof memberDownload.body.url === 'string' && memberDownload.body.url.startsWith('/api/documents/local/')) {
      const memberLocalDownload = await request(app).get(memberDownload.body.url).set('Cookie', cookie(memberToken));
      const outsiderLocalDownload = await request(app).get(memberDownload.body.url).set('Cookie', cookie(outsiderToken));
      expect(memberLocalDownload.status).toBe(200);
      expect([403, 404]).toContain(outsiderLocalDownload.status);
    }

    privateVideoPostId = 'pst_campuslink_private_group_video_test';
    await db.insert(posts).values({
      id: privateVideoPostId, organizationId, authorId: adminId, groupId,
      content: 'Vidéo privée de test', mediaUrl: `organizations/${organizationId}/social/videos/private-test.mp4`,
      mediaType: 'VIDEO', status: 'ACTIVE',
    }).onConflictDoNothing();
    const outsiderVideo = await request(app).get(`/api/social/videos/${privateVideoPostId}`)
      .set('Cookie', cookie(outsiderToken));
    expect(outsiderVideo.status).toBe(404);

    const outsiderList = await request(app).get(`/api/social/groups/${groupId}/files`)
      .set('Cookie', cookie(outsiderToken));
    const outsiderDownload = await request(app).get(`/api/social/groups/${groupId}/files/${groupFileId}/download`)
      .set('Cookie', cookie(outsiderToken));
    expect(outsiderList.status).toBe(404);
    expect(outsiderDownload.status).toBe(404);
    const outsiderDetails = await request(app).get(`/api/social/groups/${groupId}/details`)
      .set('Cookie', cookie(outsiderToken));
    const outsiderRequest = await mutation(outsiderToken).post(`/api/social/groups/${groupId}/requests`).send({});
    const outsiderMembers = await request(app).get(`/api/social/groups/${groupId}/members`)
      .set('Cookie', cookie(outsiderToken));
    expect(outsiderDetails.status).toBe(404);
    expect(outsiderRequest.status).toBe(404);
    expect(outsiderMembers.status).toBe(404);

    const left = await mutation(memberToken).delete(`/api/social/groups/${groupId}/membership`);
    expect(left.status).toBe(200);
    const removedMemberDownload = await request(app).get(`/api/social/groups/${groupId}/files/${groupFileId}/download`)
      .set('Cookie', cookie(memberToken));
    expect(removedMemberDownload.status).toBe(404);
  });

  it('creates a poll and allows one vote per member with vote changes', async () => {
    const created = await mutation(adminToken)
      .post('/api/social/posts/poll')
      .send({
        content: 'Question de test CampusLink',
        question: 'Quel sujet étudier ensuite ?',
        options: ['Mathématiques', 'Sciences'],
        endsAt: null,
      });

    expect(created.status).toBe(201);
    postId = created.body.id;
    pollId = created.body.poll.id;
    expect(created.body.poll.options).toHaveLength(2);

    const firstOption = created.body.poll.options[0].id;
    const secondOption = created.body.poll.options[1].id;

    const firstVote = await mutation(memberToken)
      .post(`/api/social/posts/${postId}/poll/vote`)
      .send({ optionId: firstOption });
    expect(firstVote.status).toBe(200);
    expect(firstVote.body.totalVotes).toBe(1);
    expect(firstVote.body.myOptionId).toBe(firstOption);

    const changedVote = await mutation(memberToken)
      .post(`/api/social/posts/${postId}/poll/vote`)
      .send({ optionId: secondOption });
    expect(changedVote.status).toBe(200);
    expect(changedVote.body.totalVotes).toBe(1);
    expect(changedVote.body.myOptionId).toBe(secondOption);

    const votes = await db.select().from(socialPollVotes).where(eq(socialPollVotes.pollId, pollId));
    expect(votes).toHaveLength(1);
    expect(votes[0].optionId).toBe(secondOption);
  });

  it('rejects malformed polls and unauthenticated group/poll mutations', async () => {
    const invalidPoll = await mutation(adminToken)
      .post('/api/social/posts/poll')
      .send({ question: 'Q ?', options: ['Même', 'Même'] });
    expect(invalidPoll.status).toBe(400);

    const withValidCsrf = (req: any) => req
      .set('Cookie', 'sh_csrf=campuslink-anonymous-csrf')
      .set('x-csrf-token', 'campuslink-anonymous-csrf');
    const unauthenticatedGroup = await withValidCsrf(request(app)
      .post('/api/social/groups')
      .send({ name: 'Groupe non autorisé', visibility: 'PUBLIC' }));
    const unauthenticatedPoll = await withValidCsrf(request(app)
      .post('/api/social/posts/poll')
      .send({ question: 'Question non autorisée', options: ['A', 'B'] }));
    expect(unauthenticatedGroup.status).toBe(401);
    expect(unauthenticatedPoll.status).toBe(401);
  });

  afterAll(async () => {
    if (pollId) await db.delete(socialPollVotes).where(eq(socialPollVotes.pollId, pollId));
    if (pollId) await db.delete(socialPollOptions).where(eq(socialPollOptions.pollId, pollId));
    if (pollId) await db.delete(socialPolls).where(eq(socialPolls.id, pollId));
    if (postId) await db.delete(posts).where(eq(posts.id, postId));
    if (privateVideoPostId) await db.delete(posts).where(eq(posts.id, privateVideoPostId));
    if (groupFileId) {
      const [file] = await db.select().from(groupFiles).where(eq(groupFiles.id, groupFileId));
      if (file) await deleteFile(file.storageKey);
      await db.delete(groupFiles).where(eq(groupFiles.id, groupFileId));
    }
    if (groupId) await db.delete(groupJoinRequests).where(eq(groupJoinRequests.groupId, groupId));
    if (teacherGroupId) await db.delete(groupJoinRequests).where(eq(groupJoinRequests.groupId, teacherGroupId));
    if (groupId) await db.delete(groupMembers).where(eq(groupMembers.groupId, groupId));
    if (teacherGroupId) await db.delete(groupMembers).where(eq(groupMembers.groupId, teacherGroupId));
    if (groupId) await db.delete(groups).where(eq(groups.id, groupId));
    if (teacherGroupId) await db.delete(groups).where(eq(groups.id, teacherGroupId));
    await db.delete(sessions).where(eq(sessions.userId, adminId));
    await db.delete(sessions).where(eq(sessions.userId, memberId));
    await db.delete(sessions).where(eq(sessions.userId, outsiderId));
    // Audit rows reference users through a restrictive FK; remove only this suite's test-user rows.
    await db.delete(auditLogs).where(eq(auditLogs.userId, adminId));
    await db.delete(auditLogs).where(eq(auditLogs.userId, memberId));
    await db.delete(auditLogs).where(eq(auditLogs.userId, outsiderId));
    await db.delete(users).where(eq(users.id, adminId));
    await db.delete(users).where(eq(users.id, memberId));
    await db.delete(users).where(eq(users.id, outsiderId));
    await db.delete(organizations).where(eq(organizations.id, organizationId));
    await db.delete(organizations).where(eq(organizations.id, otherOrganizationId));
  });
});
