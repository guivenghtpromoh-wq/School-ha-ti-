import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/server/redis.ts', () => ({
  redisClient: {
    setPresence: vi.fn().mockResolvedValue(undefined),
    subscribe: vi.fn(() => () => undefined),
    removePresence: vi.fn().mockResolvedValue(undefined),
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
