import { WebSocket } from 'ws';
import crypto from 'crypto';
import { redisClient } from './redis.ts';

export interface AuthenticatedSocket extends WebSocket {
  userId?: string;
  organizationId?: string;
  role?: string;
  isAlive?: boolean;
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
  type: 'CALL_OFFER' | 'CALL_ANSWER' | 'ICE_CANDIDATE' | 'CALL_HANGUP' | 'NEW_MESSAGE';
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
  private localSockets: Map<string, AuthenticatedSocket> = new Map();
  private redisUnsubscribers: Map<string, () => void> = new Map();
  private callSessions: Map<string, ServerCallSession> = new Map();
  private cleanupTimer: NodeJS.Timeout;

  constructor() {
    this.cleanupTimer = setInterval(() => this.sweepStaleSessions(), 60 * 1000);
  }

  public registerSocket(userId: string, ws: AuthenticatedSocket) {
    this.localSockets.set(userId, ws);

    // Track presence in Redis
    redisClient.setPresence(userId, {
      organizationId: ws.organizationId,
      role: ws.role,
      status: 'ONLINE',
    }).catch((err) => console.warn('[SIGNALING] Failed to set presence in Redis:', err));

    // Subscribe to Redis cluster channel for this user
    if (!this.redisUnsubscribers.has(userId)) {
      const unsub = redisClient.subscribe(`signaling:${userId}`, (message: any) => {
        const targetWs = this.localSockets.get(userId);
        if (targetWs && targetWs.readyState === WebSocket.OPEN) {
          try {
            targetWs.send(typeof message === 'string' ? message : JSON.stringify(message));
          } catch (e) {
            console.error('[SIGNALING] Error forwarding redis message to WS:', e);
          }
        }
      });
      this.redisUnsubscribers.set(userId, unsub);
    }
  }

  public unregisterSocket(userId: string) {
    this.localSockets.delete(userId);

    // Clean up Redis subscription
    const unsub = this.redisUnsubscribers.get(userId);
    if (unsub) {
      unsub();
      this.redisUnsubscribers.delete(userId);
    }

    // Remove presence in Redis
    redisClient.removePresence(userId).catch((err) =>
      console.warn('[SIGNALING] Failed to remove presence from Redis:', err)
    );
  }

  public getSocket(userId: string): AuthenticatedSocket | undefined {
    return this.localSockets.get(userId);
  }

  public getLocalSocketCount(): number {
    return this.localSockets.size;
  }

  /**
   * Routes a signaling message to target recipient with tenant isolation and multi-server propagation.
   */
  public async handleMessage(senderId: string, senderOrgId: string, message: SignalingMessage): Promise<void> {
    const { type } = message;

    // 1. Call Offer (Video / Audio WebRTC)
    if (type === 'CALL_OFFER' && message.targetUserId) {
      const serverCallId = message.callId || 'call_' + crypto.randomUUID();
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

      // Deliver locally if socket present
      const targetWs = this.localSockets.get(message.targetUserId);
      if (targetWs && targetWs.organizationId === senderOrgId && targetWs.readyState === WebSocket.OPEN) {
        targetWs.send(JSON.stringify(outboundMessage));
      }

      // Multi-server broadcast via Redis
      await redisClient.sendSignaling(message.targetUserId, outboundMessage);
      return;
    }

    // 2. Call Answer
    if (type === 'CALL_ANSWER' && message.callId) {
      let session = this.callSessions.get(message.callId);
      if (!session) {
        session = await redisClient.get<ServerCallSession>(`call:${message.callId}`) || undefined;
      }

      if (!session || session.receiverId !== senderId || session.organizationId !== senderOrgId) {
        return;
      }
      session.status = 'ACCEPTED';
      session.lastActivityAt = Date.now();
      this.callSessions.set(message.callId, session);
      await redisClient.set(`call:${message.callId}`, session, { ex: 7200 });

      const outboundMessage = {
        ...message,
        fromUserId: senderId,
      };

      const callerWs = this.localSockets.get(session.callerId);
      if (callerWs && callerWs.readyState === WebSocket.OPEN) {
        callerWs.send(JSON.stringify(outboundMessage));
      }

      await redisClient.sendSignaling(session.callerId, outboundMessage);
      return;
    }

    // 3. ICE Candidate
    if (type === 'ICE_CANDIDATE' && message.targetUserId) {
      if (message.callId) {
        let session = this.callSessions.get(message.callId);
        if (!session) {
          session = await redisClient.get<ServerCallSession>(`call:${message.callId}`) || undefined;
        }
        if (!session || (session.callerId !== senderId && session.receiverId !== senderId)) {
          return;
        }
        session.lastActivityAt = Date.now();
        this.callSessions.set(message.callId, session);
        await redisClient.set(`call:${message.callId}`, session, { ex: 7200 });
      }

      const outboundMessage = {
        ...message,
        fromUserId: senderId,
      };

      const targetWs = this.localSockets.get(message.targetUserId);
      if (targetWs && targetWs.organizationId === senderOrgId && targetWs.readyState === WebSocket.OPEN) {
        targetWs.send(JSON.stringify(outboundMessage));
      }

      await redisClient.sendSignaling(message.targetUserId, outboundMessage);
      return;
    }

    // 4. Call Hangup
    if (type === 'CALL_HANGUP' && message.callId) {
      let session = this.callSessions.get(message.callId);
      if (!session) {
        session = await redisClient.get<ServerCallSession>(`call:${message.callId}`) || undefined;
      }

      if (session && (session.callerId === senderId || session.receiverId === senderId)) {
        this.callSessions.delete(message.callId);
        await redisClient.del(`call:${message.callId}`);

        const peerId = session.callerId === senderId ? session.receiverId : session.callerId;
        const outboundMessage = {
          type: 'CALL_HANGUP',
          callId: message.callId,
          fromUserId: senderId,
        };

        const peerWs = this.localSockets.get(peerId);
        if (peerWs && peerWs.readyState === WebSocket.OPEN) {
          peerWs.send(JSON.stringify(outboundMessage));
        }

        await redisClient.sendSignaling(peerId, outboundMessage);
      }
      return;
    }

    // 5. Realtime Notification & Messaging
    if (type === 'NEW_MESSAGE' && message.recipientId) {
      const outboundMessage = {
        ...message,
        senderId,
      };

      const recipientWs = this.localSockets.get(message.recipientId);
      if (recipientWs && recipientWs.organizationId === senderOrgId && recipientWs.readyState === WebSocket.OPEN) {
        recipientWs.send(JSON.stringify(outboundMessage));
      }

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
