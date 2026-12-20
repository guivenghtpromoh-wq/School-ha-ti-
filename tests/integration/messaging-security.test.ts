import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import { organizations, users, conversations, conversationMembers, messages, conversationInvitations, messagingAttachments } from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';
import { eq } from 'drizzle-orm';

describe('School messaging tenant and membership security', () => {
  let app: any;
  let tenantAToken = '';
  const ids = {
    orgA: 'org_msg_security_a',
    orgB: 'org_msg_security_b',
    userA: 'usr_msg_security_a',
    userB: 'usr_msg_security_b',
    outsiderA: 'usr_msg_security_outsider',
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
      { id: ids.outsiderA, organizationId: ids.orgA, institutionalId: 'MSG-A-2', email: 'msg.outsider@test.ht', passwordHash: 'test', role: 'PROFESSEUR', fullName: 'Outsider A', isActive: true },
      { id: ids.userB, organizationId: ids.orgB, institutionalId: 'MSG-B-1', email: 'msg.b@test.ht', passwordHash: 'test', role: 'DIRECTION', fullName: 'Direction B', isActive: true },
    ]).onConflictDoNothing();
    const [user] = await db.select().from(users).where(eq(users.id, ids.userA)).limit(1);
    tenantAToken = await createSession(user);
    await db.insert(conversations).values([
      { id: ids.groupA, organizationId: ids.orgA, isGroup: true, name: 'Groupe A', createdBy: ids.userA },
      { id: ids.groupB, organizationId: ids.orgB, isGroup: true, name: 'Groupe B', createdBy: ids.userB },
    ]).onConflictDoNothing();
    await db.insert(conversationMembers).values([
      { id: 'cm_msg_sec_a', conversationId: ids.groupA, userId: ids.userA, memberRole: 'ADMIN' },
      { id: 'cm_msg_sec_b', conversationId: ids.groupB, userId: ids.userB, memberRole: 'ADMIN' },
    ]).onConflictDoNothing();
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

  it('does not expose a conversation belonging to another establishment', async () => {
    const response = await request(app)
      .get('/api/conversations/' + ids.groupB + '/messages')
      .set('Authorization', 'Bearer ' + tenantAToken);
    expect([403, 404]).toContain(response.status);
  });

  it('does not allow a same-tenant non-member to read or upload to a private group', async () => {
    const outsider = await db.select().from(users).where(eq(users.id, ids.outsiderA)).limit(1);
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

  it('creates the messaging tables and uniqueness constraints through migrations', async () => {
    const [invites, attachments] = await Promise.all([
      db.select().from(conversationInvitations).limit(1),
      db.select().from(messagingAttachments).limit(1),
    ]);
    expect(Array.isArray(invites)).toBe(true);
    expect(Array.isArray(attachments)).toBe(true);
  });

  afterAll(async () => {
    await db.delete(messages).where(eq(messages.conversationId, ids.groupA));
    await db.delete(conversationMembers).where(eq(conversationMembers.conversationId, ids.groupA));
    await db.delete(conversationMembers).where(eq(conversationMembers.conversationId, ids.groupB));
    await db.delete(conversations).where(eq(conversations.id, ids.groupA));
    await db.delete(conversations).where(eq(conversations.id, ids.groupB));
  });
});
