import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { inArray } from 'drizzle-orm';
import { authorizeMessageRelay } from '../../src/server/authorization.ts';
import { initDatabase, db } from '../../src/db/index.ts';
import { organizations, users, conversations, conversationMembers, messages } from '../../src/db/schema.ts';

describe('Realtime NEW_MESSAGE relay authorization', () => {
  const orgA = 'org_relay_a';
  const orgB = 'org_relay_b';
  const ids = { a1: 'usr_relay_a1', a2: 'usr_relay_a2', a3: 'usr_relay_a3', aOff: 'usr_relay_aoff', b1: 'usr_relay_b1', aGone: 'usr_relay_agone' };
  const userIds = Object.values(ids);
  const convA = 'conv_relay_a';
  const convB = 'conv_relay_b';
  const msgA = 'msg_relay_a';

  const user = (id: string, organizationId: string, isActive = true) => ({
    id, organizationId, institutionalId: id.toUpperCase(), email: `${id}@relay.test`, role: 'PROFESSEUR',
    fullName: id, passwordHash: 'hash', isActive,
  });

  const cleanup = async () => {
    await db.delete(messages).where(inArray(messages.conversationId, [convA, convB]));
    await db.delete(conversationMembers).where(inArray(conversationMembers.conversationId, [convA, convB]));
    await db.delete(conversations).where(inArray(conversations.id, [convA, convB]));
    await db.delete(users).where(inArray(users.id, userIds));
  };

  beforeAll(async () => {
    await initDatabase();
    await db.insert(organizations).values([
      { id: orgA, name: 'Relay A', code: 'RLA', status: 'ACTIVE' },
      { id: orgB, name: 'Relay B', code: 'RLB', status: 'ACTIVE' },
    ]).onConflictDoNothing();
    await cleanup();
    await db.insert(users).values([
      user(ids.a1, orgA), user(ids.a2, orgA), user(ids.a3, orgA), user(ids.aOff, orgA, false), user(ids.b1, orgB), user(ids.aGone, orgA),
    ] as any);
    await db.insert(conversations).values([
      { id: convA, organizationId: orgA, isGroup: true },
      { id: convB, organizationId: orgB, isGroup: false },
    ]);
    await db.insert(conversationMembers).values([
      { id: 'cm_relay_1', conversationId: convA, userId: ids.a1 },
      { id: 'cm_relay_2', conversationId: convA, userId: ids.a2 },
      { id: 'cm_relay_3', conversationId: convA, userId: ids.aOff },
      // Corrupted cross-tenant membership must not grant relay rights.
      { id: 'cm_relay_4', conversationId: convA, userId: ids.b1 },
      // Former member: the row stays for history but no longer grants relay rights.
      { id: 'cm_relay_5', conversationId: convA, userId: ids.aGone, removedAt: new Date() },
    ]);
    await db.insert(messages).values({
      id: msgA, conversationId: convA, senderId: ids.a1, ciphertext: 'c', iv: 'i', senderPublicKey: '{}',
    });
  });

  afterAll(cleanup);

  const relay = (senderId: string, orgId: string, body: Record<string, unknown>) =>
    authorizeMessageRelay(senderId, orgId, { type: 'NEW_MESSAGE', ...body });

  it('authorizes a member notifying another member about their own message, ids only', async () => {
    const res = await relay(ids.a1, orgA, {
      recipientId: ids.a2, conversationId: convA, messageId: msgA, ciphertext: 'leak', senderId: 'spoofed',
    });
    expect(res).toEqual({ type: 'NEW_MESSAGE', recipientId: ids.a2, conversationId: convA, messageId: msgA });
  });

  it('rejects a recipient from another school, even with a membership row', async () => {
    expect(await relay(ids.a1, orgA, { recipientId: ids.b1, conversationId: convA, messageId: msgA })).toBeNull();
  });

  it('rejects a same-school recipient who is not in the conversation', async () => {
    expect(await relay(ids.a1, orgA, { recipientId: ids.a3, conversationId: convA, messageId: msgA })).toBeNull();
  });

  it('rejects an inactive recipient', async () => {
    expect(await relay(ids.a1, orgA, { recipientId: ids.aOff, conversationId: convA, messageId: msgA })).toBeNull();
  });

  it('rejects a sender who is not a member, or a conversation of another school', async () => {
    expect(await relay(ids.a3, orgA, { recipientId: ids.a2, conversationId: convA, messageId: msgA })).toBeNull();
    expect(await relay(ids.b1, orgB, { recipientId: ids.a2, conversationId: convA, messageId: msgA })).toBeNull();
    expect(await relay(ids.a1, orgA, { recipientId: ids.a2, conversationId: convB, messageId: msgA })).toBeNull();
  });

  it('rejects a message written by someone else, unknown, or missing ids', async () => {
    expect(await relay(ids.a2, orgA, { recipientId: ids.a1, conversationId: convA, messageId: msgA })).toBeNull();
    expect(await relay(ids.a1, orgA, { recipientId: ids.a2, conversationId: convA, messageId: 'msg_unknown' })).toBeNull();
    expect(await relay(ids.a1, orgA, { recipientId: ids.a2, conversationId: convA })).toBeNull();
    expect(await relay(ids.a1, orgA, { recipientId: ids.a1, conversationId: convA, messageId: msgA })).toBeNull();
    expect(await relay(ids.a1, orgA, { recipientId: 'x'.repeat(161), conversationId: convA, messageId: msgA })).toBeNull();
  });

  it('rejects a recipient or sender removed from the group', async () => {
    expect(await relay(ids.a1, orgA, { recipientId: ids.aGone, conversationId: convA, messageId: msgA })).toBeNull();
    expect(await relay(ids.aGone, orgA, { recipientId: ids.a2, conversationId: convA, messageId: msgA })).toBeNull();
  });
});
