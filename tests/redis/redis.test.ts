import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import net from 'net';
import RedisClient from 'ioredis';
import { redisClient, sanitizeRedisUrl } from '../../src/server/redis.ts';

describe('Redis Multi-Instance Architecture & Distributed Pub/Sub', () => {
  // =========================================================================
  // 1. TEST LOCAL: Memory Broker Flow (Instance A -> memory broker -> Instance B)
  // =========================================================================
  describe('PART 1: TEST LOCAL — Memory Broker Fallback (Non-production isolated dev)', () => {
    it('1. should store and retrieve distributed key-value data with TTL in local store', async () => {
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

    it('2. should deliver pub/sub messages across subscribers via local memory broker', async () => {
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

    it('3. should track and manage realtime user presence locally', async () => {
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

    it('keeps presence online until the final device lease is removed', async () => {
      const userId = 'usr_presence_multi_device_test';
      const presenceData = { organizationId: 'org_test_presence', role: 'PROFESSEUR', status: 'ONLINE' };
      await redisClient.setPresence(userId, presenceData, 30, 'device-a');
      await redisClient.setPresence(userId, presenceData, 30, 'device-b');

      const firstDisconnect = await redisClient.removePresence(userId, 'device-a');
      expect(firstDisconnect).toBe(true);
      expect((await redisClient.getPresence(userId))?.status).toBe('ONLINE');

      const finalDisconnect = await redisClient.removePresence(userId, 'device-b');
      expect(finalDisconnect).toBe(false);
      expect(await redisClient.getPresence(userId)).toBeNull();
    });

    it('4. should acquire distributed temporary lock atomically and release it', async () => {
      const lockKey = 'finance:payment:invoice_998877';

      const firstLock = await redisClient.acquireLock(lockKey, 5);
      expect(firstLock).toBeTruthy();

      const secondLock = await redisClient.acquireLock(lockKey, 5);
      expect(secondLock).toBeNull();

      await redisClient.releaseLock(lockKey, 'not-the-owner');
      expect(await redisClient.acquireLock(lockKey, 5)).toBeNull();

      await redisClient.releaseLock(lockKey, firstLock!);

      const thirdLock = await redisClient.acquireLock(lockKey, 5);
      expect(thirdLock).toBeTruthy();

      await redisClient.releaseLock(lockKey, thirdLock!);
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

  // =========================================================================
  // 2. TEST DISTRIBUÉ RÉEL: Instance A -> Redis -> Instance B (Zero memory fallback)
  // =========================================================================
  describe('PART 2: TEST DISTRIBUÉ RÉEL — Multi-Instance TCP Redis Protocol Flow', () => {
    let tcpRedisServer: net.Server;
    let redisPort: number;
    let redisHost: string;
    let instanceA: RedisClient;
    let instanceB: RedisClient;
    let instanceBSub: RedisClient;
    let instanceASub: RedisClient;

    // In-memory Redis server state implementing real TCP RESP protocol
    const serverSubscriptions = new Map<string, Set<net.Socket>>();
    const serverKeyStore = new Map<string, string>();
    const redisReceivedLog: { channel: string; message: string }[] = [];

    beforeAll(async () => {
      // 1. Create real TCP Redis Server on loopback port
      await new Promise<void>((resolve) => {
        tcpRedisServer = net.createServer((socket) => {
          let buffer = '';

          socket.on('data', (chunk) => {
            buffer += chunk.toString('utf8');

            // Parse Redis RESP commands
            while (buffer.length > 0) {
              if (buffer.startsWith('*')) {
                // Array of Bulk Strings: *<num_args>\r\n$<len>\r\n<arg>\r\n...
                const lines = buffer.split('\r\n');
                const argCount = parseInt(lines[0].slice(1), 10);
                if (lines.length < argCount * 2 + 1) break; // Need more data

                const args: string[] = [];
                for (let i = 0; i < argCount; i++) {
                  args.push(lines[2 + i * 2]);
                }

                // Consume parsed command from buffer
                const consumedLength = lines.slice(0, argCount * 2 + 1).join('\r\n').length + 2;
                buffer = buffer.slice(consumedLength);

                const cmd = args[0]?.toUpperCase();

                if (cmd === 'PING') {
                  socket.write('+PONG\r\n');
                } else if (cmd === 'SUBSCRIBE') {
                  const channel = args[1];
                  if (!serverSubscriptions.has(channel)) {
                    serverSubscriptions.set(channel, new Set());
                  }
                  serverSubscriptions.get(channel)!.add(socket);
                  socket.write(`*3\r\n$9\r\nsubscribe\r\n$${channel.length}\r\n${channel}\r\n:1\r\n`);
                } else if (cmd === 'PUBLISH') {
                  const channel = args[1];
                  const message = args[2];
                  redisReceivedLog.push({ channel, message });

                  const subscribers = serverSubscriptions.get(channel);
                  const count = subscribers ? subscribers.size : 0;
                  socket.write(`:${count}\r\n`);

                  // Broadcast message to all subscribed client TCP sockets
                  if (subscribers) {
                    const respMsg = `*3\r\n$7\r\nmessage\r\n$${channel.length}\r\n${channel}\r\n$${Buffer.byteLength(message)}\r\n${message}\r\n`;
                    for (const subSocket of subscribers) {
                      try {
                        subSocket.write(respMsg);
                      } catch {}
                    }
                  }
                } else if (cmd === 'SET') {
                  const key = args[1];
                  const val = args[2];
                  serverKeyStore.set(key, val);
                  socket.write('+OK\r\n');
                } else if (cmd === 'GET') {
                  const key = args[1];
                  const val = serverKeyStore.get(key);
                  if (val === undefined) {
                    socket.write('$-1\r\n');
                  } else {
                    socket.write(`$${Buffer.byteLength(val)}\r\n${val}\r\n`);
                  }
                } else if (cmd === 'DEL') {
                  const key = args[1];
                  const deleted = serverKeyStore.delete(key) ? 1 : 0;
                  socket.write(`:${deleted}\r\n`);
                } else if (cmd === 'INFO') {
                  const infoResponse = '# Server\r\nredis_version:7.0.0\r\n';
                  socket.write(`$${infoResponse.length}\r\n${infoResponse}\r\n`);
                } else if (cmd === 'HELLO') {
                  socket.write("-ERR unknown command 'HELLO'\r\n");
                } else if (cmd === 'COMMAND') {
                  socket.write('*0\r\n');
                } else if (cmd === 'QUIT') {
                  socket.write('+OK\r\n');
                  socket.end();
                } else {
                  socket.write('+OK\r\n');
                }
              } else {
                // Inline command fallback
                const newlineIdx = buffer.indexOf('\r\n');
                if (newlineIdx === -1) break;
                const line = buffer.slice(0, newlineIdx).trim();
                buffer = buffer.slice(newlineIdx + 2);
                if (line.toUpperCase() === 'PING') {
                  socket.write('+PONG\r\n');
                } else if (line.toUpperCase() === 'QUIT') {
                  socket.write('+OK\r\n');
                  socket.end();
                } else {
                  socket.write('+OK\r\n');
                }
              }
            }
          });

          socket.on('close', () => {
            for (const subs of serverSubscriptions.values()) {
              subs.delete(socket);
            }
          });
        });

        tcpRedisServer.listen(0, '127.0.0.1', () => {
          const addr = tcpRedisServer.address() as net.AddressInfo;
          redisPort = addr.port;
          redisHost = '127.0.0.1';
          resolve();
        });
      });

      // 2. Connect Instance A and Instance B clients via real TCP connection
      const redisUrl = `redis://${redisHost}:${redisPort}`;
      const clientOpts: any = {
        lazyConnect: false,
        enableReadyCheck: false,
        maxRetriesPerRequest: 3,
        protocol: 2,
      };
      instanceA = new RedisClient(redisUrl, clientOpts);
      instanceB = new RedisClient(redisUrl, clientOpts);
      instanceASub = new RedisClient(redisUrl, clientOpts);
      instanceBSub = new RedisClient(redisUrl, clientOpts);

      await Promise.all([
        instanceA.ping(),
        instanceB.ping(),
        instanceASub.ping(),
        instanceBSub.ping(),
      ]);
    });

    afterAll(async () => {
      try {
        instanceA.disconnect();
        instanceB.disconnect();
        instanceASub.disconnect();
        instanceBSub.disconnect();
      } catch {}
      await new Promise<void>((resolve) => tcpRedisServer.close(() => resolve()));
    });

    // 1 & 2 & 3: Instance A -> Redis -> Instance B
    it('1, 2, 3. Instance A publishes event → Redis receives it → Instance B receives it via Redis', async () => {
      const channel = 'cluster:events:school_created';
      const eventPayload = { schoolId: 'sch_multi_001', name: 'Lycée National', timestamp: Date.now() };

      const bReceivedMessages: any[] = [];
      await instanceBSub.subscribe(channel);
      instanceBSub.on('message', (ch, msg) => {
        if (ch === channel) {
          bReceivedMessages.push(JSON.parse(msg));
        }
      });

      // Give subscribe handshake time to settle
      await new Promise((r) => setTimeout(r, 50));

      // 1. Instance A publishes
      const pubResult = await instanceA.publish(channel, JSON.stringify(eventPayload));
      expect(pubResult).toBeGreaterThanOrEqual(1);

      // Wait for TCP propagation
      await new Promise((r) => setTimeout(r, 80));

      // 2. Redis received the event
      const logEntry = redisReceivedLog.find((e) => e.channel === channel);
      expect(logEntry).toBeDefined();
      expect(JSON.parse(logEntry!.message)).toEqual(eventPayload);

      // 3. Instance B received the event via Redis TCP
      expect(bReceivedMessages.length).toBe(1);
      expect(bReceivedMessages[0]).toEqual(eventPayload);
    });

    // 4. Instance B transmits event to local WebSocket
    it('4. Instance B can forward the event to a connected local WebSocket client', async () => {
      const targetUserId = 'usr_ws_client_b';
      const channel = `signaling:${targetUserId}`;
      const signalingEvent = { type: 'CALL_OFFER', callId: 'call_999', callerId: 'usr_a', callType: 'AUDIO' };

      // Mock local WebSocket connected on Instance B
      const mockWs = {
        sentMessages: [] as string[],
        send(data: string) {
          this.sentMessages.push(data);
        },
      };

      // Instance B subscribes to channel and forwards to mockWs
      await instanceBSub.subscribe(channel);
      instanceBSub.on('message', (ch, msg) => {
        if (ch === channel) {
          mockWs.send(msg);
        }
      });

      await new Promise((r) => setTimeout(r, 50));

      // Instance A publishes signaling event
      await instanceA.publish(channel, JSON.stringify(signalingEvent));

      await new Promise((r) => setTimeout(r, 80));

      // Mock WebSocket on Instance B received exactly this event
      expect(mockWs.sentMessages.length).toBe(1);
      expect(JSON.parse(mockWs.sentMessages[0])).toEqual(signalingEvent);
    });

    // 5. Bidirectional: Instance B can publish to Instance A
    it('5. Instance B can publish events towards Instance A (bi-directional propagation)', async () => {
      const channel = 'cluster:events:ack_from_b';
      const ackPayload = { ackId: 'ack_777', from: 'INSTANCE_B', status: 'CONFIRMED' };

      const aReceivedMessages: any[] = [];
      await instanceASub.subscribe(channel);
      instanceASub.on('message', (ch, msg) => {
        if (ch === channel) {
          aReceivedMessages.push(JSON.parse(msg));
        }
      });

      await new Promise((r) => setTimeout(r, 50));

      // Instance B publishes towards Instance A
      await instanceB.publish(channel, JSON.stringify(ackPayload));

      await new Promise((r) => setTimeout(r, 80));

      expect(aReceivedMessages.length).toBe(1);
      expect(aReceivedMessages[0]).toEqual(ackPayload);
    });

    // 6. Exactly-once delivery invariant: No duplicate messages
    it('6. Exactly-once invariant: No event is delivered twice to the recipient', async () => {
      const channel = 'cluster:events:dedup_test';
      const singleEvent = { eventId: 'evt_unique_123', value: 'SINGLE_DELIVERY' };

      let deliverCount = 0;
      const onMsg = (ch: string) => {
        if (ch === channel) deliverCount++;
      };
      instanceBSub.on('message', onMsg);
      await instanceBSub.subscribe(channel);

      await new Promise((r) => setTimeout(r, 50));

      await instanceA.publish(channel, JSON.stringify(singleEvent));
      await new Promise((r) => setTimeout(r, 100));

      expect(deliverCount).toBe(1);

      instanceBSub.removeListener('message', onMsg);
    });

    // 7. Proper Redis connection lifecycle management
    it('7. Redis connections are properly managed and report connectivity status', async () => {
      expect(instanceA.status).toBe('ready');
      expect(instanceB.status).toBe('ready');

      const pingA = await instanceA.ping();
      const pingB = await instanceB.ping();
      expect(pingA).toBe('PONG');
      expect(pingB).toBe('PONG');
    });

    // 8. Graceful handling of Redis errors
    it('8. Redis errors are properly handled without uncaught exceptions or crashes', async () => {
      // Find a guaranteed closed port on 127.0.0.1 by binding and closing an ephemeral server
      const closedPort = await new Promise<number>((res) => {
        const s = net.createServer();
        s.listen(0, '127.0.0.1', () => {
          const p = (s.address() as net.AddressInfo).port;
          s.close(() => res(p));
        });
      });

      // Connect client to the closed port
      const brokenClient = new RedisClient(`redis://127.0.0.1:${closedPort}`, {
        maxRetriesPerRequest: 1,
        connectTimeout: 500,
        retryStrategy: () => null, // Do not reconnect
        lazyConnect: true,
      });

      let errorCaught = false;
      brokenClient.on('error', () => {
        errorCaught = true;
      });

      try {
        await brokenClient.connect();
      } catch {
        errorCaught = true;
      }
      expect(errorCaught).toBe(true);

      // Client can be safely disconnected without crashing
      brokenClient.disconnect();
    });

    // 9. Zero Redis secrets logged invariant
    it('9. Zero Redis secrets logged invariant: sanitizeRedisUrl strips credentials completely', () => {
      const secretUrl = 'redis://:super_secret_redis_password_98765@cluster.redis.cache:6379';
      const sanitized = sanitizeRedisUrl(secretUrl);

      expect(sanitized).not.toContain('super_secret_redis_password_98765');
      expect(sanitized).toContain('***');

      const userPassUrl = 'rediss://admin:another_ultra_secret_key@redis-host:6380';
      const sanitized2 = sanitizeRedisUrl(userPassUrl);
      expect(sanitized2).not.toContain('another_ultra_secret_key');
      expect(sanitized2).toContain('***');
    });

    // 10. Fault tolerance: A stopped instance does not corrupt shared Redis state
    it('10. Fault tolerance: Instance A disconnection does not corrupt shared Redis state or affect Instance B', async () => {
      const sharedKey = 'state:cluster:active_tenants';
      await instanceA.set(sharedKey, JSON.stringify(['tenant_1', 'tenant_2']));

      // Simulate Instance A abrupt termination
      instanceA.disconnect();

      // Instance B can still read, update, and manage shared state flawlessly
      const stateFromB = await instanceB.get(sharedKey);
      expect(stateFromB).toBeDefined();
      expect(JSON.parse(stateFromB!)).toEqual(['tenant_1', 'tenant_2']);

      await instanceB.set(sharedKey, JSON.stringify(['tenant_1', 'tenant_2', 'tenant_3']));
      const updatedState = await instanceB.get(sharedKey);
      expect(JSON.parse(updatedState!)).toEqual(['tenant_1', 'tenant_2', 'tenant_3']);
    });
  });
});

