import { WebSocket } from 'ws';
import crypto from 'node:crypto';
import { redisClient } from './redis.ts';

export interface AuthenticatedSocket extends WebSocket {
  userId?: string;
  organizationId?: string;
  role?: string;
  isAlive?: boolean;
  sessionTokenHash?: string;
  presenceConnectionId?: string;
  virtualRoomIds?: Set<string>;
  messagingCallIds?: Set<string>;
}

export interface ServerCallSession {
  callId: string;
  callerId: string;
  receiverId: string;
  organizationId: string;
  status: 'INITIATED' | 'ACCEPTED' | 'ENDED';
  callType: 'AUDIO' | 'VIDEO';
  createdAt: number;
  lastActivityAt: number;
}

export interface SignalingMessage {
  type: 'CALL_OFFER' | 'CALL_ANSWER' | 'ICE_CANDIDATE' | 'CALL_HANGUP' | 'NEW_MESSAGE' | 'ROOM_OFFER' | 'ROOM_ANSWER' | 'ROOM_ICE';
  callId?: string;
  targetUserId?: string;
  recipientId?: string;
  fromUserId?: string;
  senderId?: string;
  callType?: 'AUDIO' | 'VIDEO';
  [key: string]: any;
}

/**
 * Cluster-Ready Multi-Server Signaling Broker backed by Redis
 * Guarantees that WebRTC video/audio signaling, presence, notifications, and messaging
 * function across multiple distributed server instances.
 */
export class SignalingBroker {
  private localSockets: Map<string, Set<AuthenticatedSocket>> = new Map();
  private redisUnsubscribers: Map<string, () => void> = new Map();
  private callSessions: Map<string, ServerCallSession> = new Map();
  private cleanupTimer: NodeJS.Timeout;

  constructor() {
    this.cleanupTimer = setInterval(() => this.sweepStaleSessions(), 60 * 1000);
  }

  public registerSocket(userId: string, ws: AuthenticatedSocket) {
    const sockets = this.localSockets.get(userId) || new Set<AuthenticatedSocket>();
    sockets.add(ws);
    this.localSockets.set(userId, sockets);

    // Each socket owns a renewable lease across devices and server instances.
    ws.presenceConnectionId ||= crypto.randomUUID();
    redisClient.setPresence(userId, {
      organizationId: ws.organizationId,
      role: ws.role,
      status: 'ONLINE',
    }, 60, ws.presenceConnectionId).catch((err) => console.warn('[SIGNALING] Failed to set presence in Redis:', err));

    // Subscribe to Redis cluster channel for this user
    if (!this.redisUnsubscribers.has(userId)) {
      const unsub = redisClient.subscribe(`signaling:${userId}`, (message: any) => {
        const targets = this.localSockets.get(userId);
        if (!targets) return;
        const payload = typeof message === 'string' ? message : JSON.stringify(message);
        for (const targetWs of targets) {
          if (targetWs.readyState !== WebSocket.OPEN) continue;
          try { targetWs.send(payload); }
          catch (e) { console.error('[SIGNALING] Error forwarding redis message to WS:', e); }
        }
      });
      this.redisUnsubscribers.set(userId, unsub);
    }
  }

  public unregisterSocket(userId: string, ws?: AuthenticatedSocket) {
    const sockets = this.localSockets.get(userId);
    if (ws && !sockets?.has(ws)) return;
    if (sockets) {
      if (ws) sockets.delete(ws);
      else sockets.clear();
    }
    const hasLocalSockets = Boolean(sockets?.size);
    if (!hasLocalSockets) {
      this.localSockets.delete(userId);
      const unsub = this.redisUnsubscribers.get(userId);
      if (unsub) {
        unsub();
        this.redisUnsubscribers.delete(userId);
      }
    }

    // Remove only this device's lease. Other devices/instances keep the user online.
    void (async () => {
      const stillOnline = await redisClient.removePresence(userId, ws?.presenceConnectionId);
      if (!hasLocalSockets && !stillOnline) await redisClient.setLastSeen(userId);
    })().catch((err) => console.warn('[SIGNALING] Failed to persist last-seen presence:', err));
  }

  /** Renew the Redis lease after a successful WebSocket pong. */
  public async refreshPresence(userId: string, ws: AuthenticatedSocket): Promise<void> {
    if (ws.readyState !== WebSocket.OPEN || !ws.presenceConnectionId || !this.localSockets.get(userId)?.has(ws)) return;
    await redisClient.setPresence(userId, {
      organizationId: ws.organizationId,
      role: ws.role,
      status: 'ONLINE',
    }, 60, ws.presenceConnectionId);
  }

  public getSocket(userId: string): AuthenticatedSocket | undefined {
    const sockets = this.localSockets.get(userId);
    return sockets ? [...sockets].find((ws) => ws.readyState === WebSocket.OPEN) : undefined;
  }

  public hasOtherSocketInMessagingCall(userId: string, callId: string, excludedSocket: AuthenticatedSocket): boolean {
    const sockets = this.localSockets.get(userId);
    if (!sockets) return false;
    return [...sockets].some((socket) =>
      socket !== excludedSocket &&
      socket.readyState === WebSocket.OPEN &&
      socket.messagingCallIds?.has(callId)
    );
  }

  public removeMessagingCallFromUser(userId: string, callId: string): void {
    const sockets = this.localSockets.get(userId);
    if (!sockets) return;
    for (const socket of sockets) socket.messagingCallIds?.delete(callId);
  }

  public getLocalSocketCount(): number {
    let count = 0;
    for (const sockets of this.localSockets.values()) count += sockets.size;
    return count;
  }

  public async sendToUser(userId: string, payload: Record<string, unknown>): Promise<void> {
    await redisClient.sendSignaling(userId, payload);
  }

  /**
   * Routes a signaling message to target recipient with tenant isolation and multi-server propagation.
   */
  public async handleMessage(senderId: string, senderOrgId: string, message: SignalingMessage): Promise<void> {
    const { type } = message;

    // 1. Call Offer (Video / Audio WebRTC)
    if (type === 'CALL_OFFER' && message.targetUserId) {
      if (typeof message.callId !== 'string' || !/^[a-f0-9-]{36}$/i.test(message.callId)) return;
      if (message.callType !== 'AUDIO' && message.callType !== 'VIDEO') return;
      if (!message.sdp || message.sdp.type !== 'offer' || typeof message.sdp.sdp !== 'string' || message.sdp.sdp.length > 50000) return;
      const existingSession = this.callSessions.get(message.callId) || await redisClient.get<ServerCallSession>(`call:${message.callId}`);
      if (existingSession) return;
      const serverCallId = message.callId;
      const sessionData: ServerCallSession = {
        callId: serverCallId,
        callerId: senderId,
        receiverId: message.targetUserId,
        organizationId: senderOrgId,
        status: 'INITIATED',
        callType: message.callType || 'AUDIO',
        createdAt: Date.now(),
        lastActivityAt: Date.now(),
      };

      this.callSessions.set(serverCallId, sessionData);
      // Persist distributed session in Redis
      await redisClient.set(`call:${serverCallId}`, sessionData, { ex: 7200 });

      const outboundMessage = {
        ...message,
        callId: serverCallId,
        fromUserId: senderId,
      };

      // Multi-server broadcast via Redis - guarantees exactly-once delivery via subscriber
      await redisClient.sendSignaling(message.targetUserId, outboundMessage);
      return;
    }

    // 2. Call Answer
    if (type === 'CALL_ANSWER' && message.callId) {
      if (!message.sdp || message.sdp.type !== 'answer' || typeof message.sdp.sdp !== 'string' || message.sdp.sdp.length > 50000) return;
      let session = this.callSessions.get(message.callId);
      if (!session) {
        session = await redisClient.get<ServerCallSession>(`call:${message.callId}`) || undefined;
      }

      if (!session || session.status !== 'INITIATED' || session.receiverId !== senderId || session.organizationId !== senderOrgId) {
        return;
      }
      await redisClient.del(`pending-call:${session.receiverId}`);
      session.status = 'ACCEPTED';
      session.lastActivityAt = Date.now();
      this.callSessions.set(message.callId, session);
      await redisClient.set(`call:${message.callId}`, session, { ex: 7200 });

      const outboundMessage = {
        ...message,
        fromUserId: senderId,
      };

      await redisClient.sendSignaling(session.callerId, outboundMessage);
      return;
    }

    // 3. ICE Candidate
    if (type === 'ICE_CANDIDATE' && message.targetUserId) {
      if (typeof message.callId !== 'string' || !message.callId || !message.candidate || typeof message.candidate !== 'object') return;
      let session = this.callSessions.get(message.callId);
      if (!session) {
        session = await redisClient.get<ServerCallSession>(`call:${message.callId}`) || undefined;
      }
      if (!session || session.organizationId !== senderOrgId ||
          (session.callerId !== senderId && session.receiverId !== senderId)) {
        return;
      }
      const expectedPeerId = session.callerId === senderId ? session.receiverId : session.callerId;
      if (message.targetUserId !== expectedPeerId) return;
      session.lastActivityAt = Date.now();
      this.callSessions.set(message.callId, session);
      await redisClient.set(`call:${message.callId}`, session, { ex: 7200 });

      const outboundMessage = {
        ...message,
        fromUserId: senderId,
      };

      await redisClient.sendSignaling(message.targetUserId, outboundMessage);
      return;
    }

    // 4. Call Hangup
    if (type === 'CALL_HANGUP' && message.callId) {
      let session = this.callSessions.get(message.callId);
      if (!session) {
        session = await redisClient.get<ServerCallSession>(`call:${message.callId}`) || undefined;
      }

      if (session && session.organizationId === senderOrgId &&
          (session.callerId === senderId || session.receiverId === senderId)) {
        await redisClient.del(`pending-call:${session.receiverId}`);
        this.callSessions.delete(message.callId);
        await redisClient.del(`call:${message.callId}`);

        const peerId = session.callerId === senderId ? session.receiverId : session.callerId;
        const outboundMessage = {
          type: 'CALL_HANGUP',
          callId: message.callId,
          fromUserId: senderId,
        };

        await redisClient.sendSignaling(peerId, outboundMessage);
      }
      return;
    }

    // Virtual classroom mesh signaling; authorization and room membership are enforced by server.ts.
    if (['ROOM_OFFER', 'ROOM_ANSWER', 'ROOM_ICE'].includes(type) && message.targetUserId && message.roomId) {
      const outboundMessage = { ...message, fromUserId: senderId };
      await redisClient.sendSignaling(message.targetUserId, outboundMessage);
      return;
    }

    // 5. Realtime Notification & Messaging
    // Callers must authorize the relay first (authorizeMessageRelay). The broker
    // forwards ids only, never arbitrary client fields.
    if (type === 'NEW_MESSAGE' && message.recipientId) {
      if (typeof message.recipientId !== 'string' || message.recipientId === senderId) return;
      if (typeof message.conversationId !== 'string' || typeof message.messageId !== 'string') return;
      const outboundMessage = {
        type: 'NEW_MESSAGE' as const,
        recipientId: message.recipientId,
        conversationId: message.conversationId,
        messageId: message.messageId,
        senderId,
      };

      await redisClient.sendSignaling(message.recipientId, outboundMessage);
      return;
    }
  }

  private sweepStaleSessions() {
    const now = Date.now();
    const MAX_CALL_AGE_MS = 2 * 60 * 60 * 1000; // 2 hours
    for (const [id, session] of this.callSessions.entries()) {
      if (now - session.lastActivityAt > MAX_CALL_AGE_MS) {
        this.callSessions.delete(id);
      }
    }
  }

  public destroy() {
    clearInterval(this.cleanupTimer);
    for (const unsub of this.redisUnsubscribers.values()) {
      unsub();
    }
    this.redisUnsubscribers.clear();
    this.localSockets.clear();
    this.callSessions.clear();
  }
}
