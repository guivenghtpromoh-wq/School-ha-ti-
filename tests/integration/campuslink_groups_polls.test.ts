import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import { createSession } from '../../src/server/auth.ts';
import {
  organizations, users, sessions, groups, groupMembers, groupJoinRequests,
  posts, socialPolls, socialPollOptions, socialPollVotes,
} from '../../src/db/schema.ts';

describe('CampusLink groups and polls integration', () => {
  const organizationId = 'org_campuslink_collab_test';
  const adminId = 'usr_campuslink_collab_admin';
  const memberId = 'usr_campuslink_collab_member';
  const csrf = 'campuslink_collab_csrf_test';
  let app: any;
  let adminToken: string;
  let memberToken: string;
  let groupId = '';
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
  });

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();

    await db.insert(organizations).values({
      id: organizationId,
      name: 'CampusLink Collaboration Integration',
      code: 'CL-COLLAB-TEST',
      status: 'ACTIVE',
    }).onConflictDoNothing();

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
    if (groupId) await db.delete(groupJoinRequests).where(eq(groupJoinRequests.groupId, groupId));
    if (groupId) await db.delete(groupMembers).where(eq(groupMembers.groupId, groupId));
    if (groupId) await db.delete(groups).where(eq(groups.id, groupId));
    await db.delete(sessions).where(eq(sessions.userId, adminId));
    await db.delete(sessions).where(eq(sessions.userId, memberId));
    await db.delete(users).where(eq(users.id, adminId));
    await db.delete(users).where(eq(users.id, memberId));
    await db.delete(organizations).where(eq(organizations.id, organizationId));
  });
});
