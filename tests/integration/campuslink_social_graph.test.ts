import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import { follows, organizations, socialBlocks, users } from '../../src/db/schema.ts';

describe('CampusLink social graph security and persistence', () => {
  const organizationId = 'org_campuslink_test';
  const followerId = 'usr_campuslink_follower';
  const followingId = 'usr_campuslink_following';
  let app: any;

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await db.insert(organizations).values({
      id: organizationId,
      name: 'CampusLink Integration Test',
      code: 'CLTEST',
      status: 'ACTIVE',
    }).onConflictDoNothing();
    await db.insert(users).values([
      {
        id: followerId, organizationId, institutionalId: 'CL-FOLLOWER',
        email: 'campuslink-follower@test.invalid', passwordHash: 'test-only-hash',
        role: 'ELEVE', fullName: 'CampusLink Follower', isActive: true,
      },
      {
        id: followingId, organizationId, institutionalId: 'CL-FOLLOWING',
        email: 'campuslink-following@test.invalid', passwordHash: 'test-only-hash',
        role: 'PROFESSEUR', fullName: 'CampusLink Following', isActive: true,
      },
    ]).onConflictDoNothing();
    await db.delete(follows).where(eq(follows.followerId, followerId));
    await db.delete(socialBlocks).where(eq(socialBlocks.blockerId, followerId));
  });

  it('rejects unauthenticated access to member discovery and follow actions', async () => {
    const withValidCsrf = (req: any) => req.set('Cookie', 'sh_csrf=test-csrf').set('x-csrf-token', 'test-csrf');
    const responses = await Promise.all([
      request(app).get('/api/social/people'),
      withValidCsrf(request(app).post('/api/social/users/' + followingId + '/follow').send({})),
      withValidCsrf(request(app).delete('/api/social/users/' + followingId + '/follow')),
      request(app).get('/api/social/notifications'),
      request(app).get('/api/social/blocks'),
      withValidCsrf(request(app).post('/api/social/users/' + followingId + '/block').send({})),
      withValidCsrf(request(app).delete('/api/social/users/' + followingId + '/block')),
      withValidCsrf(request(app).post('/api/social/posts/post_not_owned/report').send({ reason: 'Contenu à vérifier.' })),
      withValidCsrf(request(app).patch('/api/social/notifications/not-owned/read').send({})),
    ]);
    for (const response of responses) expect(response.status).toBe(401);
  });

  it('persists a single directed follow edge for a member pair', async () => {
    const values = {
      id: 'flw_campuslink_test_1',
      organizationId,
      followerId,
      followingId,
    };
    await db.insert(follows).values(values).onConflictDoNothing();
    await db.insert(follows).values({ ...values, id: 'flw_campuslink_test_2' }).onConflictDoNothing();
    const edges = await db.select().from(follows).where(eq(follows.followerId, followerId));
    expect(edges).toHaveLength(1);
    expect(edges[0].followingId).toBe(followingId);
  });

  it('rejects self-follow relationships at the database boundary', async () => {
    await expect(db.insert(follows).values({
      id: 'flw_campuslink_self_test',
      organizationId,
      followerId,
      followingId: followerId,
    })).rejects.toThrow();
  });

  it('persists one-way member blocks and rejects duplicate or self-block edges', async () => {
    const block = { id: 'sblk_campuslink_test_1', blockerId: followerId, blockedId: followingId };
    await db.insert(socialBlocks).values(block).onConflictDoNothing();
    await db.insert(socialBlocks).values({ ...block, id: 'sblk_campuslink_test_2' }).onConflictDoNothing();
    const rows = await db.select().from(socialBlocks).where(eq(socialBlocks.blockerId, followerId));
    expect(rows).toHaveLength(1);
    expect(rows[0].blockedId).toBe(followingId);
    await expect(db.insert(socialBlocks).values({
      id: 'sblk_campuslink_self_test', blockerId: followerId, blockedId: followerId,
    })).rejects.toThrow();
  });

  afterAll(async () => {
    await db.delete(socialBlocks).where(eq(socialBlocks.blockerId, followerId));
    await db.delete(follows).where(eq(follows.followerId, followerId));
    await db.delete(users).where(eq(users.id, followerId));
    await db.delete(users).where(eq(users.id, followingId));
    await db.delete(organizations).where(eq(organizations.id, organizationId));
  });
});
