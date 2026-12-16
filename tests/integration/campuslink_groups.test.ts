import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import { groupInvitations, groupMembers, groups, organizations, users } from '../../src/db/schema.ts';

describe('CampusLink group settings, roles and invitations', () => {
  const organizationId = 'org_campuslink_groups_test';
  const ownerId = 'usr_campuslink_group_owner';
  const moderatorId = 'usr_campuslink_group_moderator';
  const inviteeId = 'usr_campuslink_group_invitee';
  const groupId = 'grp_campuslink_invite_test';
  let app: any;

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await db.insert(organizations).values({
      id: organizationId, name: 'CampusLink Groups Test', code: 'CLGROUP', status: 'ACTIVE',
    }).onConflictDoNothing();
    await db.insert(users).values([
      { id: ownerId, organizationId, institutionalId: 'CL-GROUP-OWNER', email: 'group-owner@test.invalid', passwordHash: 'test-only-hash', role: 'DIRECTION', fullName: 'Group Owner', isActive: true },
      { id: moderatorId, organizationId, institutionalId: 'CL-GROUP-MOD', email: 'group-moderator@test.invalid', passwordHash: 'test-only-hash', role: 'PROFESSEUR', fullName: 'Group Moderator', isActive: true },
      { id: inviteeId, organizationId, institutionalId: 'CL-GROUP-INVITEE', email: 'group-invitee@test.invalid', passwordHash: 'test-only-hash', role: 'ELEVE', fullName: 'Group Invitee', isActive: true },
    ]).onConflictDoNothing();
    await db.delete(groupInvitations).where(eq(groupInvitations.groupId, groupId));
    await db.delete(groupMembers).where(eq(groupMembers.groupId, groupId));
    await db.delete(groups).where(eq(groups.id, groupId));
    await db.insert(groups).values({
      id: groupId, organizationId, name: 'Invitation Test Group', description: 'Test only',
      visibility: 'PRIVATE', creatorId: ownerId,
    });
    await db.insert(groupMembers).values([
      { id: 'gmb_group_owner_test', groupId, userId: ownerId, role: 'ADMIN' },
      { id: 'gmb_group_mod_test', groupId, userId: moderatorId, role: 'MODERATOR' },
    ]);
  });

  it('rejects unauthenticated group settings and invitation actions', async () => {
    const csrf = (req: any) => req.set('Cookie', 'sh_csrf=test-csrf').set('x-csrf-token', 'test-csrf');
    const responses = await Promise.all([
      request(app).get('/api/social/groups/invitations/me'),
      request(app).get('/api/social/groups/' + groupId + '/invite-candidates?q=mi'),
      csrf(request(app).post('/api/social/groups/' + groupId + '/invitations').send({ inviteeId })),
      csrf(request(app).post('/api/social/groups/invitations/invitation_unknown/respond').send({ decision: 'ACCEPT' })),
      csrf(request(app).patch('/api/social/groups/' + groupId).send({ name: 'Renamed group' })),
    ]);
    for (const response of responses) expect(response.status).toBe(401);
  });

  it('persists moderator membership and one pending invitation per group/member pair', async () => {
    const invitation = {
      id: 'ginv_campuslink_group_test_1', groupId, inviteeId, invitedByUserId: moderatorId, status: 'PENDING',
    };
    await db.insert(groupInvitations).values(invitation);
    await expect(db.insert(groupInvitations).values({ ...invitation, id: 'ginv_campuslink_group_test_2' })).rejects.toThrow();
    const members = await db.select().from(groupMembers).where(eq(groupMembers.groupId, groupId));
    expect(members.find(member => member.userId === moderatorId)?.role).toBe('MODERATOR');
    const stored = await db.select().from(groupInvitations).where(eq(groupInvitations.groupId, groupId));
    expect(stored).toHaveLength(1);
    expect(stored[0].status).toBe('PENDING');
  });

  afterAll(async () => {
    await db.delete(groupInvitations).where(eq(groupInvitations.groupId, groupId));
    await db.delete(groupMembers).where(eq(groupMembers.groupId, groupId));
    await db.delete(groups).where(eq(groups.id, groupId));
    await db.delete(users).where(eq(users.id, ownerId));
    await db.delete(users).where(eq(users.id, moderatorId));
    await db.delete(users).where(eq(users.id, inviteeId));
    await db.delete(organizations).where(eq(organizations.id, organizationId));
  });
});
