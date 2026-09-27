import { describe, it, expect } from 'vitest';
import { redisClient, redis } from '../../src/server/redis.ts';

describe('Redis & Multi-Server PubSub Infrastructure (Point 1 & 2)', () => {
  it('1. should store and retrieve distributed key-value data with TTL', async () => {
    const testKey = 'test:cache:item_' + Math.random().toString(36).substring(7);
    const testData = { foo: 'bar', timestamp: Date.now() };

    await redisClient.set(testKey, testData, { ex: 60 });
    const retrieved = await redisClient.get(testKey);

    expect(retrieved).toBeDefined();
    expect(retrieved.foo).toBe('bar');

    await redisClient.del(testKey);
    const afterDel = await redisClient.get(testKey);
    expect(afterDel).toBeNull();
  });

  it('2. should deliver pub/sub messages across subscribers', async () => {
    const channel = 'cluster:events:test';
    let receivedPayload: any = null;

    const unsubscribe = redisClient.subscribe(channel, (msg) => {
      receivedPayload = msg;
    });

    const testEvent = { type: 'NOTIFICATION', title: 'Nouvelle alerte', count: 42 };
    await redisClient.publish(channel, testEvent);

    expect(receivedPayload).toEqual(testEvent);

    unsubscribe();
  });

  it('3. should track and manage realtime user presence', async () => {
    const userId = 'usr_presence_test_1';
    await redisClient.setPresence(userId, {
      organizationId: 'org_test_presence',
      role: 'PROFESSEUR',
      status: 'ONLINE',
    }, 30);

    const presence = await redisClient.getPresence(userId);
    expect(presence).toBeDefined();
    expect(presence.status).toBe('ONLINE');
    expect(presence.userId).toBe(userId);

    await redisClient.removePresence(userId);
    const removedPresence = await redisClient.getPresence(userId);
    expect(removedPresence).toBeNull();
  });

  it('4. should acquire distributed temporary lock atomically and release it', async () => {
    const lockKey = 'finance:payment:invoice_998877';

    // First acquire should succeed
    const firstLock = await redisClient.acquireLock(lockKey, 5);
    expect(firstLock).toBe(true);

    // Concurrent second acquire should be rejected
    const secondLock = await redisClient.acquireLock(lockKey, 5);
    expect(secondLock).toBe(false);

    // Release lock
    await redisClient.releaseLock(lockKey);

    // Re-acquiring should succeed now
    const thirdLock = await redisClient.acquireLock(lockKey, 5);
    expect(thirdLock).toBe(true);

    await redisClient.releaseLock(lockKey);
  });

  it('5. should route WebRTC signaling messages via dedicated user channels', async () => {
    const targetUserId = 'usr_webrtc_receiver';
    let signalingReceived: any = null;

    const unsub = redisClient.subscribe(`signaling:${targetUserId}`, (payload) => {
      signalingReceived = payload;
    });

    const offer = {
      type: 'CALL_OFFER',
      callId: 'call_123',
      callerId: 'usr_caller',
      callType: 'VIDEO',
      sdp: 'mock_sdp_offer',
    };

    await redisClient.sendSignaling(targetUserId, offer);
    expect(signalingReceived).toEqual(offer);

    unsub();
  });
});
