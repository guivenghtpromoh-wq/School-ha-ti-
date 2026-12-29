import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/server/redis.ts', () => ({
  redisClient: {
    setPresence: vi.fn().mockResolvedValue(undefined),
    setLastSeen: vi.fn().mockResolvedValue(undefined),
    subscribe: vi.fn(() => () => undefined),
    removePresence: vi.fn().mockResolvedValue(false),
    set: vi.fn().mockResolvedValue(undefined),
    get: vi.fn().mockResolvedValue(null),
    sendSignaling: vi.fn().mockResolvedValue(undefined),
    del: vi.fn().mockResolvedValue(undefined),
  },
}));

import { redisClient } from '../../src/server/redis.ts';
import { SignalingBroker } from '../../src/server/signaling.ts';

describe('WebRTC signaling session authorization', () => {
  let broker: SignalingBroker;

  const callId = '6f2e6d6a-9c2b-4b7a-8d12-0a1b2c3d4e5f';
  const offer = { type: 'offer', sdp: 'valid-offer-sdp' };
  const answer = { type: 'answer', sdp: 'valid-answer-sdp' };
  const candidate = { candidate: 'candidate:1 1 UDP 1 192.0.2.1 10000 typ host' };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(redisClient.get).mockResolvedValue(null as any);
    broker = new SignalingBroker();
  });

  afterEach(() => {
    broker.destroy();
  });

  it('rejects offers without a valid call ID or SDP offer', async () => {
    await broker.handleMessage('caller-a', 'school-a', {
      type: 'CALL_OFFER',
      targetUserId: 'receiver-a',
      callType: 'VIDEO',
      sdp: offer,
    });
    await broker.handleMessage('caller-a', 'school-a', {
      type: 'CALL_OFFER',
      callId: 'not-a-uuid',
      targetUserId: 'receiver-a',
      callType: 'VIDEO',
      sdp: offer,
    });
    await broker.handleMessage('caller-a', 'school-a', {
      type: 'CALL_OFFER',
      callId,
      targetUserId: 'receiver-a',
      callType: 'VIDEO',
      sdp: { type: 'answer', sdp: 'wrong-type' },
    });

    expect(redisClient.sendSignaling).not.toHaveBeenCalled();
    expect(redisClient.set).not.toHaveBeenCalled();
  });

  it('creates a session and forwards a valid offer with the same call ID', async () => {
    await broker.handleMessage('caller-a', 'school-a', {
      type: 'CALL_OFFER',
      callId,
      targetUserId: 'receiver-a',
      callType: 'VIDEO',
      sdp: offer,
    });

    expect(redisClient.set).toHaveBeenCalledWith(
      'call:' + callId,
      expect.objectContaining({
        callId,
        callerId: 'caller-a',
        receiverId: 'receiver-a',
        organizationId: 'school-a',
        status: 'INITIATED',
      }),
      { ex: 7200 },
    );
    expect(redisClient.sendSignaling).toHaveBeenCalledWith(
      'receiver-a',
      expect.objectContaining({ type: 'CALL_OFFER', callId }),
    );
  });

  it('requires ICE candidates to belong to the active call and its exact peer', async () => {
    await broker.handleMessage('caller-a', 'school-a', {
      type: 'CALL_OFFER',
      callId,
      targetUserId: 'receiver-a',
      callType: 'AUDIO',
      sdp: offer,
    });
    vi.mocked(redisClient.sendSignaling).mockClear();

    await broker.handleMessage('caller-a', 'school-a', {
      type: 'ICE_CANDIDATE',
      targetUserId: 'receiver-a',
      candidate,
    });
    await broker.handleMessage('caller-a', 'school-a', {
      type: 'ICE_CANDIDATE',
      callId,
      targetUserId: 'attacker-a',
      candidate,
    });
    await broker.handleMessage('caller-a', 'school-b', {
      type: 'ICE_CANDIDATE',
      callId,
      targetUserId: 'receiver-a',
      candidate,
    });

    expect(redisClient.sendSignaling).not.toHaveBeenCalled();

    await broker.handleMessage('caller-a', 'school-a', {
      type: 'ICE_CANDIDATE',
      callId,
      targetUserId: 'receiver-a',
      candidate,
    });

    expect(redisClient.sendSignaling).toHaveBeenCalledTimes(1);
    expect(redisClient.sendSignaling).toHaveBeenCalledWith(
      'receiver-a',
      expect.objectContaining({ type: 'ICE_CANDIDATE', callId }),
    );
  });

  it('accepts an answer only from the invited receiver in the same school', async () => {
    await broker.handleMessage('caller-a', 'school-a', {
      type: 'CALL_OFFER',
      callId,
      targetUserId: 'receiver-a',
      callType: 'AUDIO',
      sdp: offer,
    });
    vi.mocked(redisClient.sendSignaling).mockClear();

    await broker.handleMessage('attacker-a', 'school-a', {
      type: 'CALL_ANSWER',
      callId,
      sdp: answer,
    });
    await broker.handleMessage('receiver-a', 'school-b', {
      type: 'CALL_ANSWER',
      callId,
      sdp: answer,
    });
    expect(redisClient.sendSignaling).not.toHaveBeenCalled();

    await broker.handleMessage('receiver-a', 'school-a', {
      type: 'CALL_ANSWER',
      callId,
      sdp: answer,
    });
    expect(redisClient.sendSignaling).toHaveBeenCalledWith(
      'caller-a',
      expect.objectContaining({ type: 'CALL_ANSWER', callId }),
    );
  });
  it('relays virtual classroom offers only when a room and target are supplied', async () => {
    await broker.handleMessage('teacher-a', 'school-a', {
      type: 'ROOM_OFFER',
      roomId: 'virtual-session-a',
      targetUserId: 'student-a',
      sdp: offer,
    });
    expect(redisClient.sendSignaling).toHaveBeenCalledWith(
      'student-a',
      expect.objectContaining({
        type: 'ROOM_OFFER',
        roomId: 'virtual-session-a',
        fromUserId: 'teacher-a',
      }),
    );

    vi.mocked(redisClient.sendSignaling).mockClear();
    await broker.handleMessage('teacher-a', 'school-a', {
      type: 'ROOM_ANSWER',
      targetUserId: 'student-a',
      sdp: answer,
    });
    expect(redisClient.sendSignaling).not.toHaveBeenCalled();
  });

  it('sends room notifications to a user through the distributed signaling channel', async () => {
    await broker.sendToUser('student-a', { type: 'ROOM_PEER_JOINED', roomId: 'virtual-session-a' });
    expect(redisClient.sendSignaling).toHaveBeenCalledWith(
      'student-a',
      expect.objectContaining({ type: 'ROOM_PEER_JOINED', roomId: 'virtual-session-a' }),
    );
  });

  it('routes committed message notifications through the distributed signaling channel', async () => {
    await broker.handleMessage('sender-a', 'school-a', {
      type: 'NEW_MESSAGE',
      recipientId: 'recipient-a',
      conversationId: 'conversation-a',
      messageId: 'message-a',
    });
    expect(redisClient.sendSignaling).toHaveBeenCalledWith(
      'recipient-a',
      expect.objectContaining({
        type: 'NEW_MESSAGE',
        senderId: 'sender-a',
        conversationId: 'conversation-a',
        messageId: 'message-a',
      }),
    );
  });

  it('keeps group-call membership until the final local device leaves', () => {
    const first = { readyState: 1, messagingCallIds: new Set(['call-a']), send: vi.fn() } as any;
    const second = { readyState: 1, messagingCallIds: new Set(['call-a']), send: vi.fn() } as any;
    broker.registerSocket('user-call', first);
    broker.registerSocket('user-call', second);

    expect(broker.hasOtherSocketInMessagingCall('user-call', 'call-a', first)).toBe(true);
    broker.removeMessagingCallFromUser('user-call', 'call-a');
    expect(first.messagingCallIds.has('call-a')).toBe(false);
    expect(second.messagingCallIds.has('call-a')).toBe(false);

    broker.unregisterSocket('user-call', first);
    broker.unregisterSocket('user-call', second);
  });

  it('renews the online lease only for a live registered socket', async () => {
    const socket = { readyState: 1, send: vi.fn(), organizationId: 'school-a', role: 'PROFESSEUR' } as any;
    broker.registerSocket('user-heartbeat', socket);
    await broker.refreshPresence('user-heartbeat', socket);
    expect(redisClient.setPresence).toHaveBeenLastCalledWith('user-heartbeat', {
      organizationId: 'school-a', role: 'PROFESSEUR', status: 'ONLINE',
    }, 60, socket.presenceConnectionId);

    socket.readyState = 3;
    vi.mocked(redisClient.setPresence).mockClear();
    await broker.refreshPresence('user-heartbeat', socket);
    expect(redisClient.setPresence).not.toHaveBeenCalled();
    broker.unregisterSocket('user-heartbeat', socket);
  });

  it('keeps other active sockets registered when one device disconnects', async () => {
    const first = { readyState: 1, send: vi.fn() } as any;
    const second = { readyState: 1, send: vi.fn() } as any;

    broker.registerSocket('user-multi', first);
    broker.registerSocket('user-multi', second);

    expect(broker.getLocalSocketCount()).toBe(2);
    expect(broker.getSocket('user-multi')).toBe(first);

    broker.unregisterSocket('user-multi', first);

    expect(broker.getLocalSocketCount()).toBe(1);
    expect(broker.getSocket('user-multi')).toBe(second);
    expect(redisClient.removePresence).toHaveBeenCalledWith('user-multi', first.presenceConnectionId);
    expect(redisClient.setLastSeen).not.toHaveBeenCalled();

    broker.unregisterSocket('user-multi', second);
    await Promise.resolve();
    expect(broker.getLocalSocketCount()).toBe(0);
    expect(redisClient.removePresence).toHaveBeenLastCalledWith('user-multi', second.presenceConnectionId);
    expect(redisClient.setLastSeen).toHaveBeenCalledWith('user-multi');
  });

});

describe('NEW_MESSAGE relay payload', () => {
  let broker: SignalingBroker;
  beforeEach(() => { vi.clearAllMocks(); broker = new SignalingBroker(); });
  afterEach(() => broker.destroy());

  it('forwards ids only and stamps the authenticated sender', async () => {
    await broker.handleMessage('sender-a', 'school-a', {
      type: 'NEW_MESSAGE', recipientId: 'recipient-a', conversationId: 'conv-1', messageId: 'msg-1',
      senderId: 'spoofed', ciphertext: 'should-not-pass', html: '<b>x</b>',
    });
    expect(redisClient.sendSignaling).toHaveBeenCalledWith('recipient-a', {
      type: 'NEW_MESSAGE', recipientId: 'recipient-a', conversationId: 'conv-1', messageId: 'msg-1', senderId: 'sender-a',
    });
  });

  it('drops self-relays and payloads without conversation or message ids', async () => {
    await broker.handleMessage('sender-a', 'school-a', { type: 'NEW_MESSAGE', recipientId: 'sender-a', conversationId: 'c', messageId: 'm' });
    await broker.handleMessage('sender-a', 'school-a', { type: 'NEW_MESSAGE', recipientId: 'recipient-a' });
    expect(redisClient.sendSignaling).not.toHaveBeenCalled();
  });
});
