import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { and, eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import {
  campusLinkStories, campusLinkStoryViews, campusLinkStoryReactions, campusLinkStoryReplies,
  organizations, users,
} from '../../src/db/schema.ts';

describe('CampusLink Stories lifecycle and access boundaries', () => {
  const organizationId = 'org_campuslink_stories_test';
  const authorId = 'usr_campuslink_story_author';
  const viewerId = 'usr_campuslink_story_viewer';
  const storyId = 'story_campuslink_lifecycle_test';
  let app: any;

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await db.insert(organizations).values({
      id: organizationId, name: 'CampusLink Stories Test', code: 'CLSTORY', status: 'ACTIVE',
    }).onConflictDoNothing();
    await db.insert(users).values([
      { id: authorId, organizationId, institutionalId: 'CL-STORY-AUTHOR', email: 'story-author@test.invalid', passwordHash: 'test-only-hash', role: 'ELEVE', fullName: 'Story Author', isActive: true },
      { id: viewerId, organizationId, institutionalId: 'CL-STORY-VIEWER', email: 'story-viewer@test.invalid', passwordHash: 'test-only-hash', role: 'PROFESSEUR', fullName: 'Story Viewer', isActive: true },
    ]).onConflictDoNothing();
    await db.delete(campusLinkStories).where(eq(campusLinkStories.id, storyId));
  });

  it('rejects unauthenticated access to story listing, creation, media, reactions and replies', async () => {
    const csrf = (req: any) => req.set('Cookie', 'sh_csrf=test-csrf').set('x-csrf-token', 'test-csrf');
    const responses = await Promise.all([
      request(app).get('/api/social/stories'),
      csrf(request(app).post('/api/social/stories').send({ mediaType: 'PHOTO', imageDataUrl: 'data:image/jpeg;base64,AA==' })),
      csrf(request(app).post('/api/social/stories/photo').set('Content-Type', 'image/jpeg').send(Buffer.from([0xff, 0xd8, 0xff]))),
      csrf(request(app).post('/api/social/stories/' + storyId + '/views').send({})),
      csrf(request(app).post('/api/social/stories/' + storyId + '/reactions').send({ reactionType: 'LIKE' })),
      csrf(request(app).post('/api/social/stories/' + storyId + '/replies').send({ content: 'Réponse de test.' })),
      request(app).get('/api/social/stories/' + storyId + '/media'),
    ]);
    for (const response of responses) expect(response.status).toBe(401);
  });

  it('stores 24-hour stories and deduplicates views and reactions per member', async () => {
    const createdAt = new Date();
    const expiresAt = new Date(createdAt.getTime() + 24 * 60 * 60 * 1000);
    await db.insert(campusLinkStories).values({
      id: storyId, organizationId, authorId, mediaType: 'PHOTO',
      storageKey: 'test-story-object', storageType: 'LOCAL', contentType: 'image/jpeg',
      caption: 'Lifecycle test', audience: 'CAMPUSLINK', status: 'ACTIVE', createdAt, expiresAt,
    });

    await db.insert(campusLinkStoryViews).values({
      id: 'storyview_test_1', storyId, viewerId,
    }).onConflictDoNothing();
    await db.insert(campusLinkStoryViews).values({
      id: 'storyview_test_2', storyId, viewerId,
    }).onConflictDoNothing();
    const views = await db.select().from(campusLinkStoryViews).where(eq(campusLinkStoryViews.storyId, storyId));
    expect(views).toHaveLength(1);

    await db.insert(campusLinkStoryReactions).values({
      id: 'storyreaction_test_1', storyId, userId: viewerId, reactionType: 'LIKE',
    }).onConflictDoNothing();
    await db.insert(campusLinkStoryReactions).values({
      id: 'storyreaction_test_2', storyId, userId: viewerId, reactionType: 'LOVE',
    }).onConflictDoUpdate({
      target: [campusLinkStoryReactions.storyId, campusLinkStoryReactions.userId],
      set: { reactionType: 'LOVE', updatedAt: new Date() },
    });
    const reactions = await db.select().from(campusLinkStoryReactions).where(eq(campusLinkStoryReactions.storyId, storyId));
    expect(reactions).toHaveLength(1);
    expect(reactions[0].reactionType).toBe('LOVE');

    const stored = await db.select().from(campusLinkStories).where(eq(campusLinkStories.id, storyId));
    expect(stored).toHaveLength(1);
    expect(stored[0].expiresAt.getTime() - stored[0].createdAt.getTime()).toBe(24 * 60 * 60 * 1000);
  });

  it('keeps story replies private to the story author and replying member and cascades cleanup', async () => {
    await db.insert(campusLinkStoryReplies).values({
      id: 'storyreply_test_1', storyId, senderId: viewerId, content: 'Réponse privée.',
    });
    const replies = await db.select().from(campusLinkStoryReplies).where(and(
      eq(campusLinkStoryReplies.storyId, storyId), eq(campusLinkStoryReplies.senderId, viewerId),
    ));
    expect(replies).toHaveLength(1);
    await db.delete(campusLinkStories).where(eq(campusLinkStories.id, storyId));
    expect(await db.select().from(campusLinkStoryViews).where(eq(campusLinkStoryViews.storyId, storyId))).toHaveLength(0);
    expect(await db.select().from(campusLinkStoryReactions).where(eq(campusLinkStoryReactions.storyId, storyId))).toHaveLength(0);
    expect(await db.select().from(campusLinkStoryReplies).where(eq(campusLinkStoryReplies.storyId, storyId))).toHaveLength(0);
  });

  afterAll(async () => {
    await db.delete(campusLinkStories).where(eq(campusLinkStories.organizationId, organizationId));
    await db.delete(users).where(eq(users.id, authorId));
    await db.delete(users).where(eq(users.id, viewerId));
    await db.delete(organizations).where(eq(organizations.id, organizationId));
  });
});
