import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq, or, sql } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import { createSession } from '../../src/server/auth.ts';
import {
  auditLogs, comments, follows, notifications, organizations, posts, reactions, sessions,
  socialCollectionPosts, socialCollections, users, conversations, conversationMembers,
} from '../../src/db/schema.ts';

describe('CampusLink core social journeys', () => {
  const organizationId = 'org_campuslink_core_test';
  const otherOrganizationId = 'org_campuslink_core_other';
  const authorId = 'usr_campuslink_core_author';
  const readerId = 'usr_campuslink_core_reader';
  const outsiderId = 'usr_campuslink_core_outsider';
  const csrf = 'campuslink_core_csrf_test';
  let app: any;
  let authorToken = '';
  let readerToken = '';
  let outsiderToken = '';
  let postId = '';
  let collectionId = '';
  let friendRequestId = '';
  let conversationId = '';

  const cookie = (token: string) => `sh_session=${token}`;
  const mutation = (token: string) => ({
    post: (path: string) => request(app).post(path)
      .set('Cookie', [cookie(token), `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf),
    delete: (path: string) => request(app).delete(path)
      .set('Cookie', [cookie(token), `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf),
    patch: (path: string) => request(app).patch(path)
      .set('Cookie', [cookie(token), `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf),
  });

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await db.insert(organizations).values([
      { id: organizationId, name: 'CampusLink Core Integration', code: 'CL-CORE-TEST', status: 'ACTIVE' },
      { id: otherOrganizationId, name: 'CampusLink Other Integration', code: 'CL-CORE-OTHER', status: 'ACTIVE' },
    ]).onConflictDoNothing();
    await db.insert(users).values([
      {
        id: authorId, organizationId, institutionalId: 'CL-CORE-AUTHOR',
        email: 'campuslink.core.author@test.invalid', passwordHash: 'test-only-hash',
        role: 'ELEVE', fullName: 'CampusLink Core Author', phone: '', isActive: true,
      },
      {
        id: readerId, organizationId, institutionalId: 'CL-CORE-READER',
        email: 'campuslink.core.reader@test.invalid', passwordHash: 'test-only-hash',
        role: 'ELEVE', fullName: 'CampusLink Core Reader', phone: '', isActive: true,
      },
      {
        id: outsiderId, organizationId: otherOrganizationId, institutionalId: 'CL-CORE-OUTSIDER',
        email: 'campuslink.core.outsider@test.invalid', passwordHash: 'test-only-hash',
        role: 'ELEVE', fullName: 'CampusLink Core Outsider', phone: '', isActive: true,
      },
    ]).onConflictDoNothing();

    authorToken = await createSession({
      id: authorId, organizationId, institutionalId: 'CL-CORE-AUTHOR',
      email: 'campuslink.core.author@test.invalid', role: 'ELEVE',
      fullName: 'CampusLink Core Author', phone: '', isActive: true,
    } as any);
    readerToken = await createSession({
      id: readerId, organizationId, institutionalId: 'CL-CORE-READER',
      email: 'campuslink.core.reader@test.invalid', role: 'ELEVE',
      fullName: 'CampusLink Core Reader', phone: '', isActive: true,
    } as any);
    outsiderToken = await createSession({
      id: outsiderId, organizationId: otherOrganizationId, institutionalId: 'CL-CORE-OUTSIDER',
      email: 'campuslink.core.outsider@test.invalid', role: 'ELEVE',
      fullName: 'CampusLink Core Outsider', phone: '', isActive: true,
    } as any);
  });

  it('requires an authenticated active CampusLink member', async () => {
    const response = await request(app).get('/api/social/posts?feed=recent');
    expect(response.status).toBe(401);
  });

  it('creates a real post and returns it in the chronological feed', async () => {
    const created = await mutation(authorToken)
      .post('/api/social/posts')
      .send({ content: 'Publication d’intégration CampusLink.' });
    expect(created.status).toBe(201);
    expect(created.body.content).toBe('Publication d’intégration CampusLink.');
    postId = created.body.id;

    const feed = await request(app)
      .get('/api/social/posts?feed=recent')
      .set('Cookie', cookie(authorToken));
    expect(feed.status).toBe(200);
    expect(feed.body.items.some((item: any) => item.id === postId)).toBe(true);
  });

  it('persists one follow edge and supports unfollow', async () => {
    const followed = await mutation(readerToken)
      .post(`/api/social/users/${authorId}/follow`)
      .send({});
    expect([200, 201]).toContain(followed.status);
    const repeated = await mutation(readerToken)
      .post(`/api/social/users/${authorId}/follow`)
      .send({});
    expect([200, 201]).toContain(repeated.status);
    const edges = await db.select().from(follows).where(eq(follows.followerId, readerId));
    expect(edges.filter(edge => edge.followingId === authorId)).toHaveLength(1);

    const unfollowed = await mutation(readerToken)
      .delete(`/api/social/users/${authorId}/follow`);
    expect(unfollowed.status).toBe(200);
    const after = await db.select().from(follows).where(eq(follows.followerId, readerId));
    expect(after.some(edge => edge.followingId === authorId)).toBe(false);
  });

  it('toggles a reaction and prevents duplicate reaction rows', async () => {
    const liked = await mutation(readerToken)
      .post(`/api/social/posts/${postId}/react`)
      .send({ reactionType: 'LIKE' });
    expect(liked.status).toBe(200);
    expect(liked.body.liked).toBe(true);

    const changed = await mutation(readerToken)
      .post(`/api/social/posts/${postId}/react`)
      .send({ reactionType: 'LOVE' });
    expect(changed.status).toBe(200);
    expect(changed.body.reactionType).toBe('LOVE');

    const rows = await db.select().from(reactions).where(eq(reactions.postId, postId));
    expect(rows.filter(row => row.userId === readerId)).toHaveLength(1);
    expect(rows.find(row => row.userId === readerId)?.reactionType).toBe('LOVE');

    const removed = await mutation(readerToken)
      .post(`/api/social/posts/${postId}/react`)
      .send({ reactionType: 'LOVE' });
    expect(removed.status).toBe(200);
    expect(removed.body.liked).toBe(false);
  });

  it('creates comments and rejects an empty comment', async () => {
    const invalid = await mutation(readerToken)
      .post(`/api/social/posts/${postId}/comments`)
      .send({ content: '   ' });
    expect(invalid.status).toBe(400);

    const created = await mutation(readerToken)
      .post(`/api/social/posts/${postId}/comments`)
      .send({ content: 'Commentaire de vérification.' });
    expect(created.status).toBe(201);
    expect(created.body.content).toBe('Commentaire de vérification.');

    const rows = await db.select().from(comments).where(eq(comments.postId, postId));
    expect(rows.some(row => row.authorId === readerId && row.content === 'Commentaire de vérification.')).toBe(true);
  });

  it('keeps saved collections private and supports saving and removing posts', async () => {
    const created = await mutation(authorToken)
      .post('/api/social/collections')
      .send({ name: 'Enregistrements privés', visibility: 'PRIVATE' });
    expect(created.status).toBe(201);
    collectionId = created.body.id;

    const saved = await mutation(authorToken)
      .post(`/api/social/collections/${collectionId}/posts`)
      .send({ postId });
    expect(saved.status).toBe(201);
    expect(saved.body.saved).toBe(true);

    const ownerView = await request(app)
      .get(`/api/social/collections/${collectionId}/posts`)
      .set('Cookie', cookie(authorToken));
    expect(ownerView.status).toBe(200);
    expect(ownerView.body.items.some((item: any) => item.id === postId)).toBe(true);

    const otherMemberView = await request(app)
      .get(`/api/social/collections/${collectionId}/posts`)
      .set('Cookie', cookie(readerToken));
    expect(otherMemberView.status).toBe(404);

    const removed = await mutation(authorToken)
      .delete(`/api/social/collections/${collectionId}/posts/${postId}`);
    expect(removed.status).toBe(200);
    expect(removed.body.saved).toBe(false);
  });

  it('keeps the messaging directory and contact requests isolated between schools', async () => {
    const directory = await request(app)
      .get('/api/social/messages/members?q=CampusLink%20Core%20Outsider')
      .set('Cookie', cookie(authorToken));
    expect(directory.status).toBe(200);
    expect(directory.body.items.some((item: any) => item.id === outsiderId)).toBe(false);

    const crossSchoolRequest = await mutation(authorToken)
      .post(`/api/social/friend-requests/${outsiderId}`)
      .send({});
    expect(crossSchoolRequest.status).toBe(404);
  });

  it('enforces accepted contact and prevents reciprocal request races', async () => {
    const prematureChat = await mutation(authorToken)
      .post('/api/conversations')
      .send({ recipientId: readerId });
    expect(prematureChat.status).toBe(403);

    const attempts = await Promise.all([
      mutation(authorToken).post(`/api/social/friend-requests/${readerId}`).send({}),
      mutation(readerToken).post(`/api/social/friend-requests/${authorId}`).send({}),
    ]);
    expect(attempts.map((response: any) => response.status).sort()).toEqual([201, 409]);
    const winningIndex = attempts.findIndex((response: any) => response.status === 201);
    const sent = attempts[winningIndex];
    expect(sent.body.status).toBe('PENDING');
    friendRequestId = sent.body.id;
    const recipientToken = winningIndex === 0 ? readerToken : authorToken;

    const received = await request(app)
      .get('/api/social/friend-requests?direction=received')
      .set('Cookie', cookie(recipientToken));
    expect(received.status).toBe(200);
    expect(received.body.items.some((item: any) => item.id === friendRequestId)).toBe(true);

    const accepted = await mutation(recipientToken)
      .patch(`/api/social/friend-requests/${friendRequestId}`)
      .send({ action: 'ACCEPT' });
    expect(accepted.status).toBe(200);
    expect(accepted.body.status).toBe('ACCEPTED');

    const created = await mutation(authorToken)
      .post('/api/conversations')
      .send({ recipientId: readerId });
    expect(created.status).toBe(201);
    expect(created.body.isGroup).toBe(false);
    conversationId = created.body.id;

    const repeated = await mutation(authorToken)
      .post('/api/conversations')
      .send({ recipientId: readerId });
    expect(repeated.status).toBe(200);
    expect(repeated.body.id).toBe(conversationId);
  });

  afterAll(async () => {
    if (conversationId) {
      await db.delete(conversationMembers).where(eq(conversationMembers.conversationId, conversationId));
      await db.delete(conversations).where(eq(conversations.id, conversationId));
    }
    if (friendRequestId) {
      await db.execute(sql`DELETE FROM campuslink_friend_requests WHERE id = ${friendRequestId}`);
    }
    if (collectionId) {
      await db.delete(socialCollectionPosts).where(eq(socialCollectionPosts.collectionId, collectionId));
      await db.delete(socialCollections).where(eq(socialCollections.id, collectionId));
    }
    if (postId) {
      await db.delete(comments).where(eq(comments.postId, postId));
      await db.delete(reactions).where(eq(reactions.postId, postId));
      await db.delete(socialCollectionPosts).where(eq(socialCollectionPosts.postId, postId));
      await db.delete(posts).where(eq(posts.id, postId));
    }
    await db.delete(notifications).where(eq(notifications.userId, authorId));
    await db.delete(follows).where(eq(follows.followerId, readerId));
    await db.delete(sessions).where(eq(sessions.userId, authorId));
    await db.delete(sessions).where(eq(sessions.userId, readerId));
    await db.delete(sessions).where(eq(sessions.userId, outsiderId));
    await db.delete(auditLogs).where(or(
      eq(auditLogs.userId, authorId), eq(auditLogs.userId, readerId), eq(auditLogs.userId, outsiderId),
    ));
    await db.delete(users).where(eq(users.id, authorId));
    await db.delete(users).where(eq(users.id, readerId));
    await db.delete(users).where(eq(users.id, outsiderId));
    await db.delete(organizations).where(eq(organizations.id, organizationId));
    await db.delete(organizations).where(eq(organizations.id, otherOrganizationId));
  });
});
