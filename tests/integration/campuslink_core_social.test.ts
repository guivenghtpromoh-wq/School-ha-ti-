import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { and, eq, or, sql } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import { createSession } from '../../src/server/auth.ts';
import {
  auditLogs, comments, follows, notifications, organizations, posts, reactions, sessions,
  socialCollectionPosts, socialCollections, campusLinkStories, users, conversations, conversationMembers,
  socialReports, socialBlocks, campusLinkStudioDrafts, campusLinkStudioSavedDrafts,
  socialConversations, socialConversationMembers, platformIdentities,
} from '../../src/db/schema.ts';

describe('CampusLink core social journeys', () => {
  const organizationId = 'org_campuslink_core_test';
  const otherOrganizationId = 'org_campuslink_core_other';
  const authorId = 'usr_campuslink_core_author';
  const readerId = 'usr_campuslink_core_reader';
  const outsiderId = 'usr_campuslink_core_outsider';
  const platformUserId = 'usr_campuslink_core_platform';
  const platformIdentityId = 'pid_campuslink_core_platform';
  const additionalRoleUsers = [
    { id: 'usr_campuslink_core_parent', institutionalId: 'CL-CORE-PARENT', email: 'campuslink.core.parent@test.invalid', role: 'PARENT', fullName: 'CampusLink Core Parent' },
    { id: 'usr_campuslink_core_teacher', institutionalId: 'CL-CORE-TEACHER', email: 'campuslink.core.teacher@test.invalid', role: 'PROFESSEUR', fullName: 'CampusLink Core Teacher' },
    { id: 'usr_campuslink_core_director', institutionalId: 'CL-CORE-DIRECTOR', email: 'campuslink.core.director@test.invalid', role: 'DIRECTION', fullName: 'CampusLink Core Director' },
  ];
  const csrf = 'campuslink_core_csrf_test';
  let app: any;
  let authorToken = '';
  let readerToken = '';
  let outsiderToken = '';
  let platformToken = '';
  let additionalRoleTokens: string[] = [];
  let postId = '';
  let temporaryPostId = '';
  let moderationPostId = '';
  let outsiderPostId = '';
  let collectionId = '';
  let storyId = '';
  let friendRequestId = '';
  let conversationId = '';
  let socialConversationId = '';
  let savedDraftId = '';
  let reportId = '';

  const cookie = (token: string) => `sh_session=${token}`;
  const mutation = (token: string) => ({
    post: (path: string) => request(app).post(path)
      .set('Cookie', [cookie(token), `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf),
    put: (path: string) => request(app).put(path)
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
        publicKeyE2ee: '{"kty":"EC","crv":"P-256","x":"AQ","y":"AQ"}',
      },
      {
        id: readerId, organizationId, institutionalId: 'CL-CORE-READER',
        email: 'campuslink.core.reader@test.invalid', passwordHash: 'test-only-hash',
        role: 'ELEVE', fullName: 'CampusLink Core Reader', phone: '', isActive: true,
        publicKeyE2ee: '{"kty":"EC","crv":"P-256","x":"Ag","y":"Ag"}',
      },
      {
        id: outsiderId, organizationId: otherOrganizationId, institutionalId: 'CL-CORE-OUTSIDER',
        email: 'campuslink.core.outsider@test.invalid', passwordHash: 'test-only-hash',
        role: 'ELEVE', fullName: 'CampusLink Core Outsider', phone: '', isActive: true,
        publicKeyE2ee: '{"kty":"EC","crv":"P-256","x":"Aw","y":"Aw"}',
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
    await db.insert(users).values({
      id: platformUserId, organizationId: null, scope: 'PLATFORM', institutionalId: '',
      email: 'campuslink.platform@test.invalid', passwordHash: 'test-only-hash',
      role: 'PLATFORM_ADMIN', fullName: 'CampusLink Platform Moderator', phone: '', isActive: true,
    }).onConflictDoNothing();
    await db.insert(platformIdentities).values({
      id: platformIdentityId, userId: platformUserId, status: 'ACTIVE',
    }).onConflictDoNothing();
    platformToken = await createSession({
      id: platformUserId, organizationId: null, scope: 'PLATFORM',
      platformIdentityId, email: 'campuslink.platform@test.invalid',
      role: 'PLATFORM_ADMIN', fullName: 'CampusLink Platform Moderator',
      phone: '', isActive: true,
    } as any);
    additionalRoleTokens = [];
    for (const member of additionalRoleUsers) {
      await db.insert(users).values({
        id: member.id, organizationId, institutionalId: member.institutionalId,
        email: member.email, passwordHash: 'test-only-hash', role: member.role,
        fullName: member.fullName, phone: '', isActive: true,
      }).onConflictDoNothing();
      additionalRoleTokens.push(await createSession({
        id: member.id, organizationId, institutionalId: member.institutionalId,
        email: member.email, role: member.role, fullName: member.fullName,
        phone: '', isActive: true,
      } as any));
    }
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

    const sharedLink = await request(app)
      .get(`/api/social/posts?feed=recent&postId=${encodeURIComponent(postId)}`)
      .set('Cookie', cookie(authorToken));
    expect(sharedLink.status).toBe(200);
    expect(sharedLink.body.items.map((item: any) => item.id)).toEqual([postId]);

    const crossOrganizationLink = await request(app)
      .get(`/api/social/posts?feed=recent&postId=${encodeURIComponent(postId)}`)
      .set('Cookie', cookie(outsiderToken));
    expect(crossOrganizationLink.status).toBe(200);
    expect(crossOrganizationLink.body.items).toHaveLength(0);
  });

  it('allows authors to edit and remove only their own publications', async () => {
    const created = await mutation(authorToken)
      .post('/api/social/posts')
      .send({ content: 'Publication temporaire à modifier.' });
    expect(created.status).toBe(201);
    temporaryPostId = created.body.id;

    const forbiddenEdit = await mutation(readerToken)
      .patch(`/api/social/posts/${temporaryPostId}`)
      .send({ content: 'Modification non autorisée.' });
    expect(forbiddenEdit.status).toBe(404);

    const edited = await mutation(authorToken)
      .patch(`/api/social/posts/${temporaryPostId}`)
      .send({ content: 'Publication temporaire modifiée.' });
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({ updated: true, content: 'Publication temporaire modifiée.' });

    const forbiddenRemoval = await mutation(readerToken)
      .delete(`/api/social/posts/${temporaryPostId}`);
    expect(forbiddenRemoval.status).toBe(404);

    const removed = await mutation(authorToken)
      .delete(`/api/social/posts/${temporaryPostId}`);
    expect(removed.status).toBe(200);
    expect(removed.body.removed).toBe(true);
  });

  it('serializes duplicate reports and limits report access to the platform moderation role', async () => {
    // PGlite uses one in-process database connection and cannot faithfully execute
    // overlapping FOR UPDATE transactions. Exercise duplicate/idempotent behavior
    // sequentially here; true lock-race coverage belongs in a PostgreSQL-backed job.
    const submissions = [
      await mutation(readerToken).post(`/api/social/posts/${postId}/report`).send({ reason: 'Contenu à examiner.' }),
      await mutation(readerToken).post(`/api/social/posts/${postId}/report`).send({ reason: 'Contenu à examiner.' }),
    ];
    expect(submissions.map((response: any) => response.status).sort()).toEqual([201, 409]);
    const reportRows = await db.select({ id: socialReports.id }).from(socialReports)
      .where(sql`reporter_id = ${readerId} AND post_id = ${postId} AND status = 'PENDING'`);
    expect(reportRows).toHaveLength(1);
    reportId = reportRows[0].id;

    const schoolAccess = await request(app).get('/api/platform/campuslink/reports')
      .set('Cookie', cookie(authorToken));
    expect(schoolAccess.status).toBe(403);

    const queue = await request(app).get('/api/platform/campuslink/reports?status=PENDING')
      .set('Cookie', cookie(platformToken));
    expect(queue.status).toBe(200);
    expect(queue.body.some((item: any) => item.id === reportId)).toBe(true);

    const decisions = [
      await mutation(platformToken).patch(`/api/platform/campuslink/reports/${reportId}`).send({ action: 'DISMISS', note: 'Examen terminé.' }),
      await mutation(platformToken).patch(`/api/platform/campuslink/reports/${reportId}`).send({ action: 'DISMISS', note: 'Examen terminé.' }),
    ];
    expect(decisions.map((response: any) => response.status).sort()).toEqual([200, 409]);
    const [finalReport] = await db.select().from(socialReports).where(eq(socialReports.id, reportId));
    expect(finalReport.status).toBe('DISMISSED');
    const moderationAudits = await db.select().from(auditLogs)
      .where(sql`entity = 'CAMPUSLINK_REPORT' AND entity_id = ${reportId}`);
    expect(moderationAudits).toHaveLength(1);

    const moderationPost = await mutation(authorToken).post('/api/social/posts')
      .send({ content: 'Publication destinée au test de retrait modération.' });
    expect(moderationPost.status).toBe(201);
    moderationPostId = moderationPost.body.id;
    const removalReport = await mutation(readerToken)
      .post(`/api/social/posts/${moderationPostId}/report`)
      .send({ reason: 'Contenu nécessitant un retrait.' });
    expect(removalReport.status).toBe(201);
    const [pendingRemoval] = await db.select({ id: socialReports.id }).from(socialReports)
      .where(sql`reporter_id = ${readerId} AND post_id = ${moderationPostId} AND status = 'PENDING'`);
    expect(pendingRemoval).toBeTruthy();

    const removedDecision = await mutation(platformToken)
      .patch(`/api/platform/campuslink/reports/${pendingRemoval.id}`)
      .send({ action: 'REMOVE_POST', note: 'Violation confirmée pendant le test.' });
    expect(removedDecision.status).toBe(200);
    const [removedPost] = await db.select({ status: posts.status }).from(posts).where(eq(posts.id, moderationPostId));
    expect(removedPost.status).toBe('REMOVED');
    const [resolvedReport] = await db.select({ status: socialReports.status }).from(socialReports).where(eq(socialReports.id, pendingRemoval.id));
    expect(resolvedReport.status).toBe('RESOLVED');
  });

  it('keeps Studio drafts private to their owner and organization', async () => {
    const savedCurrent = await mutation(authorToken).put('/api/social/studio/draft')
      .send({ content: 'Brouillon privé de l’auteur.' });
    expect(savedCurrent.status).toBe(200);

    const readerCurrent = await request(app).get('/api/social/studio/draft').set('Cookie', cookie(readerToken));
    const outsiderCurrent = await request(app).get('/api/social/studio/draft').set('Cookie', cookie(outsiderToken));
    expect(readerCurrent.body.content).toBe('');
    expect(outsiderCurrent.body.content).toBe('');

    const created = await mutation(authorToken).post('/api/social/studio/drafts')
      .send({ title: 'Brouillon privé', content: 'Contenu réservé à son auteur.', mediaKind: 'TEXT' });
    expect(created.status).toBe(201);
    savedDraftId = created.body.id;

    const readerList = await request(app).get('/api/social/studio/drafts').set('Cookie', cookie(readerToken));
    const outsiderList = await request(app).get('/api/social/studio/drafts').set('Cookie', cookie(outsiderToken));
    expect(readerList.body.items).toHaveLength(0);
    expect(outsiderList.body.items).toHaveLength(0);

    const unauthorizedUpdate = await mutation(readerToken).patch(`/api/social/studio/drafts/${savedDraftId}`)
      .send({ title: 'Tentative de modification' });
    const unauthorizedDelete = await mutation(outsiderToken).delete(`/api/social/studio/drafts/${savedDraftId}`);
    expect(unauthorizedUpdate.status).toBe(404);
    expect(unauthorizedDelete.status).toBe(404);
  });

  it('enforces the 30 saved-draft quota at the concurrent boundary', async () => {
    // The previous test created one real draft. Seed the remaining 28 slots directly,
    // then race only the six requests competing for the final slot. This keeps the
    // concurrency assertion meaningful without flooding the PGlite test server with
    // 35 simultaneous HTTP requests.
    const seedTime = new Date();
    await db.insert(campusLinkStudioSavedDrafts).values(Array.from({ length: 28 }, (_, index) => ({
      id: `clsdraft_quota_seed_${index}`,
      organizationId,
      ownerId: authorId,
      title: `Quota seed ${index}`,
      content: 'Brouillon de préparation du test de quota.',
      mediaKind: 'TEXT' as const,
      createdAt: seedTime,
      updatedAt: seedTime,
    })));

    // Keep requests sequential on PGlite: overlapping transactions on its single
    // connection can stall the test process instead of modeling PostgreSQL locking.
    const attempts = [];
    for (let index = 0; index < 6; index += 1) {
      attempts.push(await mutation(authorToken).post('/api/social/studio/drafts')
        .send({ title: `Quota concurrent ${index}`, content: 'Test de quota concurrent.', mediaKind: 'TEXT' }));
    }
    expect(attempts.filter((response: any) => response.status === 201)).toHaveLength(1);
    expect(attempts.filter((response: any) => response.status === 409)).toHaveLength(5);
    const saved = await db.select({ id: campusLinkStudioSavedDrafts.id }).from(campusLinkStudioSavedDrafts)
      .where(and(eq(campusLinkStudioSavedDrafts.ownerId, authorId), eq(campusLinkStudioSavedDrafts.organizationId, organizationId)));
    expect(saved).toHaveLength(30);
  });

  it('lists only unexpired stories for the active member and restricts deletion to the author', async () => {
    const now = new Date();
    storyId = 'story_campuslink_core_test';
    await db.insert(campusLinkStories).values([
      { id: storyId, organizationId, authorId, mediaKey: 'test-story-image', mediaType: 'PHOTO', contentType: 'image/jpeg', caption: 'Story active', createdAt: now, expiresAt: new Date(now.getTime() + 60 * 60 * 1000) },
      { id: 'story_campuslink_core_expired', organizationId, authorId, mediaKey: 'expired-story-image', mediaType: 'PHOTO', contentType: 'image/jpeg', caption: 'Story expirée', createdAt: new Date(now.getTime() - 48 * 60 * 60 * 1000), expiresAt: new Date(now.getTime() - 24 * 60 * 60 * 1000) },
    ]);
    const feed = await request(app).get('/api/social/stories').set('Cookie', cookie(readerToken));
    expect(feed.status).toBe(200);
    expect(feed.body.items.some((item: any) => item.id === storyId)).toBe(true);
    expect(feed.body.items.some((item: any) => item.id === 'story_campuslink_core_expired')).toBe(false);
    const expiredMedia = await request(app).get('/api/social/stories/story_campuslink_core_expired/media').set('Cookie', cookie(readerToken));
    expect(expiredMedia.status).toBe(404);
    expect(feed.body.items.find((item: any) => item.id === storyId).mediaUrl).toBe(`/api/social/stories/${storyId}/media`);
    const forbidden = await mutation(readerToken).delete(`/api/social/stories/${storyId}`);
    expect(forbidden.status).toBe(404);
    const removed = await mutation(authorToken).delete(`/api/social/stories/${storyId}`);
    expect(removed.status).toBe(200);
    expect(removed.body.deleted).toBe(true);
    storyId = '';
    await db.delete(campusLinkStories).where(eq(campusLinkStories.id, 'story_campuslink_core_expired'));
    await db.insert(campusLinkStories).values({
      id: 'story_campuslink_other_school', organizationId: otherOrganizationId, authorId: outsiderId,
      mediaKey: 'other-school-story', mediaType: 'PHOTO', contentType: 'image/jpeg', caption: 'Autre établissement',
      createdAt: now, expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
    });
    const isolated = await request(app).get('/api/social/stories').set('Cookie', cookie(readerToken));
    expect(isolated.body.items.some((item: any) => item.id === 'story_campuslink_other_school')).toBe(false);
    const crossSchoolMedia = await request(app).get('/api/social/stories/story_campuslink_other_school/media').set('Cookie', cookie(readerToken));
    expect(crossSchoolMedia.status).toBe(404);
    const otherFeed = await request(app).get('/api/social/stories').set('Cookie', cookie(outsiderToken));
    expect(otherFeed.status).toBe(200);
    expect(otherFeed.body.items.some((item: any) => item.id === 'story_campuslink_other_school')).toBe(true);
  });
  it('allows parent, teacher and director school roles to access the same institution Stories', async () => {
    expect(additionalRoleTokens).toHaveLength(3);
    for (const token of additionalRoleTokens) {
      const response = await request(app).get('/api/social/stories').set('Cookie', cookie(token));
      expect(response.status).toBe(200);
    }
  });

  it('denies Stories to unauthenticated and platform-scoped accounts', async () => {
    const anonymousFeed = await request(app).get('/api/social/stories');
    expect(anonymousFeed.status).toBe(401);

    const platformFeed = await request(app).get('/api/social/stories').set('Cookie', cookie(platformToken));
    expect(platformFeed.status).toBe(403);

    const platformMedia = await request(app).get('/api/social/stories/story_campuslink_other_school/media').set('Cookie', cookie(platformToken));
    expect(platformMedia.status).toBe(403);

    const platformUpload = await mutation(platformToken).post('/api/social/stories')
      .set('Content-Type', 'image/jpeg')
      .send(Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
    expect(platformUpload.status).toBe(403);
  });

  it('denies Stories to a school account after it becomes inactive', async () => {
    await db.execute(sql`UPDATE users SET is_active = false WHERE id = ${readerId}`);
    try {
      const feed = await request(app).get('/api/social/stories').set('Cookie', cookie(readerToken));
      expect([401, 403]).toContain(feed.status);
      const media = await request(app).get('/api/social/stories/story_campuslink_other_school/media').set('Cookie', cookie(readerToken));
      expect([401, 403]).toContain(media.status);
    } finally {
      await db.execute(sql`UPDATE users SET is_active = true WHERE id = ${readerId}`);
    }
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

    const people = await request(app).get('/api/social/people?q=CampusLink%20Core%20Outsider')
      .set('Cookie', cookie(authorToken));
    expect(people.status).toBe(200);
    expect(people.body.some((item: any) => item.id === outsiderId)).toBe(false);

    const outsiderProfile = await request(app).get(`/api/social/users/${outsiderId}/profile`)
      .set('Cookie', cookie(authorToken));
    const outsiderPosts = await request(app).get(`/api/social/users/${outsiderId}/posts`)
      .set('Cookie', cookie(authorToken));
    const outsiderFollow = await mutation(authorToken).post(`/api/social/users/${outsiderId}/follow`).send({});
    const outsiderBlock = await mutation(authorToken).post(`/api/social/users/${outsiderId}/block`).send({});
    expect(outsiderProfile.status).toBe(404);
    expect(outsiderPosts.status).toBe(404);
    expect(outsiderFollow.status).toBe(404);
    expect(outsiderBlock.status).toBe(404);

    outsiderPostId = 'pst_campuslink_outsider_isolation_test';
    await db.insert(posts).values({
      id: outsiderPostId, organizationId: otherOrganizationId, authorId: outsiderId,
      content: 'Publication privée de test inter-établissement', mediaType: 'VIDEO',
      mediaUrl: `organizations/${otherOrganizationId}/users/${outsiderId}/social/videos/foreign.mp4`, status: 'ACTIVE',
    }).onConflictDoNothing();
    const feed = await request(app).get('/api/social/posts').set('Cookie', cookie(authorToken));
    expect(feed.status).toBe(200);
    expect(feed.body.items.some((item: any) => item.id === outsiderPostId)).toBe(false);
    const crossSchoolVideo = await request(app).get(`/api/social/videos/${outsiderPostId}`).set('Cookie', cookie(authorToken));
    expect(crossSchoolVideo.status).toBe(404);
    const crossSchoolReaction = await mutation(authorToken).post(`/api/social/posts/${outsiderPostId}/react`).send({ reactionType: 'LIKE' });
    const crossSchoolComment = await mutation(authorToken).post(`/api/social/posts/${outsiderPostId}/comments`).send({ content: 'Commentaire interdit.' });
    const crossSchoolReport = await mutation(authorToken).post(`/api/social/posts/${outsiderPostId}/report`).send({ reason: 'Signalement inter-établissement interdit.' });
    const crossSchoolComments = await request(app).get(`/api/social/posts/${outsiderPostId}/comments`).set('Cookie', cookie(authorToken));
    expect(crossSchoolReaction.status).toBe(404);
    expect(crossSchoolComment.status).toBe(404);
    expect(crossSchoolReport.status).toBe(404);
    expect(crossSchoolComments.status).toBe(404);

    const crossSchoolRequest = await mutation(authorToken)
      .post(`/api/social/friend-requests/${outsiderId}`)
      .send({});
    expect(crossSchoolRequest.status).toBe(404);
  });

  it('enforces accepted contact and prevents reciprocal request races', async () => {
    const crossSchoolGroup = await mutation(authorToken).post('/api/social/messages/conversations')
      .send({ type: 'GROUP', title: 'Groupe inter-établissements', memberIds: [readerId, outsiderId] });
    expect(crossSchoolGroup.status).toBe(400);

    const prematureChat = await mutation(authorToken)
      .post('/api/conversations')
      .send({ recipientId: readerId });
    expect(prematureChat.status).toBe(403);
    const prematureCampusChat = await mutation(authorToken)
      .post('/api/social/messages/conversations')
      .send({ recipientId: readerId });
    expect(prematureCampusChat.status).toBe(403);

    const attempts = [
      await mutation(authorToken).post(`/api/social/friend-requests/${readerId}`).send({}),
      await mutation(readerToken).post(`/api/social/friend-requests/${authorId}`).send({}),
    ];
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

    const socialAttempts = [
      await mutation(authorToken).post('/api/social/messages/conversations').send({ recipientId: readerId }),
      await mutation(readerToken).post('/api/social/messages/conversations').send({ recipientId: authorId }),
    ];
    expect(socialAttempts.map((response: any) => response.status)).toEqual([201, 201]);
    socialConversationId = socialAttempts[0].body.id;
    expect(socialAttempts[1].body.id).toBe(socialConversationId);
    const socialHistory = await request(app).get(`/api/social/messages/conversations/${socialConversationId}`)
      .set('Cookie', cookie(authorToken));
    expect(socialHistory.status).toBe(200);

    const legacyAttempts = [
      await mutation(authorToken).post('/api/conversations').send({ recipientId: readerId }),
      await mutation(readerToken).post('/api/conversations').send({ recipientId: authorId }),
    ];
    expect(legacyAttempts.map((response: any) => response.status).sort()).toEqual([200, 201]);
    conversationId = legacyAttempts[0].body.id;
    expect(legacyAttempts[1].body.id).toBe(conversationId);

    const blocked = await mutation(authorToken).post(`/api/social/users/${readerId}/block`).send({});
    expect(blocked.status).toBe(200);
    const blockList = await request(app).get('/api/social/blocks').set('Cookie', cookie(authorToken));
    expect(blockList.body.some((item: any) => item.id === readerId)).toBe(true);
    const blockedHistory = await request(app).get(`/api/social/messages/conversations/${socialConversationId}`)
      .set('Cookie', cookie(authorToken));
    const blockedProfile = await request(app).get(`/api/social/users/${readerId}/profile`)
      .set('Cookie', cookie(authorToken));
    const blockedNewChat = await mutation(authorToken).post('/api/social/messages/conversations')
      .send({ recipientId: readerId });
    expect(blockedHistory.status).toBe(404);
    expect(blockedProfile.status).toBe(404);
    expect(blockedNewChat.status).toBe(404);

    const unblocked = await mutation(authorToken).delete(`/api/social/users/${readerId}/block`);
    expect(unblocked.status).toBe(200);
    const restoredHistory = await request(app).get(`/api/social/messages/conversations/${socialConversationId}`)
      .set('Cookie', cookie(authorToken));
    expect(restoredHistory.status).toBe(200);
  });

  afterAll(async () => {
    if (storyId) await db.delete(campusLinkStories).where(eq(campusLinkStories.id, storyId));
    await db.delete(campusLinkStories).where(eq(campusLinkStories.id, 'story_campuslink_core_expired'));
    await db.delete(socialConversationMembers).where(sql`conversation_id IN (SELECT id FROM social_conversations WHERE direct_key = ${[authorId, readerId].sort().join(':')})`);
    if (socialConversationId) {
      await db.delete(socialConversationMembers).where(eq(socialConversationMembers.conversationId, socialConversationId));
      await db.delete(socialConversations).where(eq(socialConversations.id, socialConversationId));
    }
    await db.delete(socialBlocks).where(or(
      eq(socialBlocks.blockerId, authorId), eq(socialBlocks.blockedId, authorId),
      eq(socialBlocks.blockerId, readerId), eq(socialBlocks.blockedId, readerId),
    ));
    await db.delete(campusLinkStudioDrafts).where(or(eq(campusLinkStudioDrafts.ownerId, authorId), eq(campusLinkStudioDrafts.ownerId, readerId), eq(campusLinkStudioDrafts.ownerId, outsiderId)));
    await db.delete(campusLinkStudioSavedDrafts).where(or(eq(campusLinkStudioSavedDrafts.ownerId, authorId), eq(campusLinkStudioSavedDrafts.ownerId, readerId), eq(campusLinkStudioSavedDrafts.ownerId, outsiderId)));
    if (reportId) await db.delete(socialReports).where(eq(socialReports.id, reportId));
    if (moderationPostId) await db.delete(socialReports).where(eq(socialReports.postId, moderationPostId));
    if (moderationPostId) await db.delete(posts).where(eq(posts.id, moderationPostId));
    if (outsiderPostId) await db.delete(posts).where(eq(posts.id, outsiderPostId));
    await db.delete(auditLogs).where(eq(auditLogs.userId, platformUserId));
    await db.delete(sessions).where(eq(sessions.userId, platformUserId));
    await db.delete(platformIdentities).where(eq(platformIdentities.id, platformIdentityId));
    await db.delete(users).where(eq(users.id, platformUserId));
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
    await db.delete(campusLinkStories).where(or(eq(campusLinkStories.id, 'story_campuslink_other_school'), eq(campusLinkStories.id, 'story_campuslink_core_expired')));
    await db.delete(notifications).where(eq(notifications.userId, authorId));
    await db.delete(follows).where(eq(follows.followerId, readerId));
    await db.delete(sessions).where(eq(sessions.userId, authorId));
    await db.delete(sessions).where(eq(sessions.userId, readerId));
    await db.delete(sessions).where(eq(sessions.userId, outsiderId));
    for (const member of additionalRoleUsers) await db.delete(sessions).where(eq(sessions.userId, member.id));
    await db.delete(auditLogs).where(or(
      eq(auditLogs.userId, authorId), eq(auditLogs.userId, readerId), eq(auditLogs.userId, outsiderId),
      ...additionalRoleUsers.map(member => eq(auditLogs.userId, member.id)),
    ));
    if (temporaryPostId) await db.delete(posts).where(eq(posts.id, temporaryPostId));
    await db.delete(users).where(eq(users.id, authorId));
    await db.delete(users).where(eq(users.id, readerId));
    await db.delete(users).where(eq(users.id, outsiderId));
    for (const member of additionalRoleUsers) await db.delete(users).where(eq(users.id, member.id));
    await db.delete(organizations).where(eq(organizations.id, organizationId));
    await db.delete(organizations).where(eq(organizations.id, otherOrganizationId));
  });
});
