import { describe, it, expect } from 'vitest';
import crypto from 'crypto';
import { redisClient, redis } from '../../src/server/redis.ts';
import { SignalingBroker, AuthenticatedSocket } from '../../src/server/signaling.ts';
import { WebSocket } from 'ws';

describe('Redis & Multi-Server PubSub Infrastructure (Point 1 & 2)', () => {
  it('1. should store and retrieve distributed key-value data with TTL', async () => {
    const testKey = 'test:cache:item_' + crypto.randomBytes(8).toString('hex');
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

  it('6. multi-instance cluster: INSTANCE A -> Redis -> INSTANCE B -> Client B, and reverse', async () => {
    const brokerA = new SignalingBroker();
    const brokerB = new SignalingBroker();

    const clientAMessages: any[] = [];
    const clientBMessages: any[] = [];

    const mockWsA = {
      readyState: WebSocket.OPEN,
      organizationId: 'org_multi_tenant',
      userId: 'usr_client_a',
      send: (data: string) => {
        clientAMessages.push(JSON.parse(data));
      },
    } as unknown as AuthenticatedSocket;

    const mockWsB = {
      readyState: WebSocket.OPEN,
      organizationId: 'org_multi_tenant',
      userId: 'usr_client_b',
      send: (data: string) => {
        clientBMessages.push(JSON.parse(data));
      },
    } as unknown as AuthenticatedSocket;

    // Register Client A on Instance A, Client B on Instance B
    brokerA.registerSocket('usr_client_a', mockWsA);
    brokerB.registerSocket('usr_client_b', mockWsB);

    expect(brokerA.getLocalSocketCount()).toBe(1);
    expect(brokerB.getLocalSocketCount()).toBe(1);
    expect(brokerA.getSocket('usr_client_b')).toBeUndefined();
    expect(brokerB.getSocket('usr_client_a')).toBeUndefined();

    // SCENARIO 1: Client A (on Instance A) calls Client B (on Instance B)
    // Instance A -> Redis -> Instance B -> WebSocket client B
    const callId = 'call_cluster_test_01';
    await brokerA.handleMessage('usr_client_a', 'org_multi_tenant', {
      type: 'CALL_OFFER',
      callId,
      targetUserId: 'usr_client_b',
      callType: 'VIDEO',
      sdp: 'offer_from_a',
    });

    expect(clientBMessages.length).toBe(1);
    expect(clientBMessages[0].type).toBe('CALL_OFFER');
    expect(clientBMessages[0].callId).toBe(callId);
    expect(clientBMessages[0].fromUserId).toBe('usr_client_a');

    // SCENARIO 2: Client B (on Instance B) answers Client A (on Instance A)
    // Instance B -> Redis -> Instance A -> WebSocket client A
    await brokerB.handleMessage('usr_client_b', 'org_multi_tenant', {
      type: 'CALL_ANSWER',
      callId,
      sdp: 'answer_from_b',
    });

    expect(clientAMessages.length).toBe(1);
    expect(clientAMessages[0].type).toBe('CALL_ANSWER');
    expect(clientAMessages[0].callId).toBe(callId);
    expect(clientAMessages[0].fromUserId).toBe('usr_client_b');

    // Verify call session state in Redis is updated to ACCEPTED
    const sessionInRedis = await redisClient.get(`call:${callId}`);
    expect(sessionInRedis).toBeDefined();
    expect(sessionInRedis.status).toBe('ACCEPTED');

    // Clean up brokers
    brokerA.destroy();
    brokerB.destroy();
  });

  it('7. disconnected instance does not block other instances', async () => {
    const brokerA = new SignalingBroker();
    const brokerB = new SignalingBroker();
    const brokerC = new SignalingBroker();

    const clientCMessages: any[] = [];
    const mockWsA = {
      readyState: WebSocket.OPEN,
      organizationId: 'org_cluster',
      userId: 'usr_node_a',
      send: () => {},
    } as unknown as AuthenticatedSocket;

    const mockWsB = {
      readyState: WebSocket.OPEN,
      organizationId: 'org_cluster',
      userId: 'usr_node_b',
      send: () => {},
    } as unknown as AuthenticatedSocket;

    const mockWsC = {
      readyState: WebSocket.OPEN,
      organizationId: 'org_cluster',
      userId: 'usr_node_c',
      send: (data: string) => {
        clientCMessages.push(JSON.parse(data));
      },
    } as unknown as AuthenticatedSocket;

    brokerA.registerSocket('usr_node_a', mockWsA);
    brokerB.registerSocket('usr_node_b', mockWsB);
    brokerC.registerSocket('usr_node_c', mockWsC);

    // Instance A abruptly disconnects / shuts down
    brokerA.unregisterSocket('usr_node_a');
    brokerA.destroy();

    // Instance B communicates with Instance C without issue
    await brokerB.handleMessage('usr_node_b', 'org_cluster', {
      type: 'NEW_MESSAGE',
      recipientId: 'usr_node_c',
      content: 'Message after instance A shutdown',
    });

    expect(clientCMessages.length).toBe(1);
    expect(clientCMessages[0].content).toBe('Message after instance A shutdown');

    brokerB.destroy();
    brokerC.destroy();
  });

  it('8. Redis error is handled gracefully without crashing the broker', async () => {
    const broker = new SignalingBroker();
    const mockWs = {
      readyState: WebSocket.OPEN,
      organizationId: 'org_error_test',
      userId: 'usr_err_1',
      send: () => {},
    } as unknown as AuthenticatedSocket;

    broker.registerSocket('usr_err_1', mockWs);

    // Malformed or erroneous message handling should not throw unhandled exception
    await expect(
      broker.handleMessage('usr_err_1', 'org_error_test', {
        type: 'CALL_ANSWER',
        callId: 'non_existent_call_id',
      })
    ).resolves.not.toThrow();

    broker.destroy();
  });

  it('9. no silent memory fallback in production: strict fail-closed invariant', async () => {
    const prevEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';

      // In production without valid Redis credentials, all operations must FAIL CLOSED
      await expect(redisClient.publish('test:channel', { foo: 'bar' })).rejects.toThrow(
        /Redis est obligatoire en production|Service Redis indisponible/
      );

      expect(() => redisClient.subscribe('test:channel', () => {})).toThrow(
        /Redis est obligatoire en production|Service Redis indisponible/
      );

      await expect(redisClient.get('test:key')).rejects.toThrow(
        /Redis est obligatoire en production|Service Redis indisponible/
      );

      await expect(redisClient.set('test:key', 'val')).rejects.toThrow(
        /Redis est obligatoire en production|Service Redis indisponible/
      );

      await expect(redisClient.del('test:key')).rejects.toThrow(
        /Redis est obligatoire en production|Service Redis indisponible/
      );

      await expect(redisClient.acquireLock('test:lock')).rejects.toThrow(
        /Redis est obligatoire en production|Service Redis indisponible/
      );
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });
});
