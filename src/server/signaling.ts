import { WebSocket } from 'ws';
import crypto from 'crypto';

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
 * Cluster-Ready Signaling Broker
 * Decouples local WebSocket connections from multi-instance state & signaling dispatch.
 */
export class SignalingBroker {
  private localSockets: Map<string, AuthenticatedSocket> = new Map();
  private callSessions: Map<string, ServerCallSession> = new Map();
  private cleanupTimer: NodeJS.Timeout;

  constructor() {
    // Periodic sweep of stale calls (timeout after 2 hours without activity)
    this.cleanupTimer = setInterval(() => this.sweepStaleSessions(), 60 * 1000);
  }

  public registerSocket(userId: string, ws: AuthenticatedSocket) {
    this.localSockets.set(userId, ws);
  }

  public unregisterSocket(userId: string) {
    this.localSockets.delete(userId);
  }

  public getSocket(userId: string): AuthenticatedSocket | undefined {
    return this.localSockets.get(userId);
  }

  public getLocalSocketCount(): number {
    return this.localSockets.size;
  }

  /**
   * Routes a signaling message to target recipient with strict tenant isolation.
   */
  public handleMessage(senderId: string, senderOrgId: string, message: SignalingMessage): void {
    const { type } = message;

    // 1. Call Offer
    if (type === 'CALL_OFFER' && message.targetUserId) {
      const targetWs = this.localSockets.get(message.targetUserId);
      if (targetWs && targetWs.organizationId === senderOrgId && targetWs.readyState === WebSocket.OPEN) {
        const serverCallId = message.callId || 'call_' + crypto.randomUUID();
        this.callSessions.set(serverCallId, {
          callId: serverCallId,
          callerId: senderId,
          receiverId: message.targetUserId,
          organizationId: senderOrgId,
          status: 'INITIATED',
          callType: message.callType || 'AUDIO',
          createdAt: Date.now(),
          lastActivityAt: Date.now(),
        });

        targetWs.send(
          JSON.stringify({
            ...message,
            callId: serverCallId,
            fromUserId: senderId,
          })
        );
      }
      return;
    }

    // 2. Call Answer
    if (type === 'CALL_ANSWER' && message.callId) {
      const session = this.callSessions.get(message.callId);
      if (!session || session.receiverId !== senderId || session.organizationId !== senderOrgId) {
        return;
      }
      session.status = 'ACCEPTED';
      session.lastActivityAt = Date.now();

      const callerWs = this.localSockets.get(session.callerId);
      if (callerWs && callerWs.readyState === WebSocket.OPEN) {
        callerWs.send(
          JSON.stringify({
            ...message,
            fromUserId: senderId,
          })
        );
      }
      return;
    }

    // 3. ICE Candidate
    if (type === 'ICE_CANDIDATE' && message.targetUserId) {
      if (message.callId) {
        const session = this.callSessions.get(message.callId);
        if (!session || (session.callerId !== senderId && session.receiverId !== senderId)) {
          return;
        }
        session.lastActivityAt = Date.now();
      }
      const targetWs = this.localSockets.get(message.targetUserId);
      if (targetWs && targetWs.organizationId === senderOrgId && targetWs.readyState === WebSocket.OPEN) {
        targetWs.send(
          JSON.stringify({
            ...message,
            fromUserId: senderId,
          })
        );
      }
      return;
    }

    // 4. Call Hangup
    if (type === 'CALL_HANGUP' && message.callId) {
      const session = this.callSessions.get(message.callId);
      if (session && (session.callerId === senderId || session.receiverId === senderId)) {
        this.callSessions.delete(message.callId);
        const peerId = session.callerId === senderId ? session.receiverId : session.callerId;
        const peerWs = this.localSockets.get(peerId);
        if (peerWs && peerWs.readyState === WebSocket.OPEN) {
          peerWs.send(
            JSON.stringify({
              type: 'CALL_HANGUP',
              callId: message.callId,
              fromUserId: senderId,
            })
          );
        }
      }
      return;
    }

    // 5. Realtime Notification
    if (type === 'NEW_MESSAGE' && message.recipientId) {
      const recipientWs = this.localSockets.get(message.recipientId);
      if (recipientWs && recipientWs.organizationId === senderOrgId && recipientWs.readyState === WebSocket.OPEN) {
        recipientWs.send(
          JSON.stringify({
            ...message,
            senderId,
          })
        );
      }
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
    this.localSockets.clear();
    this.callSessions.clear();
  }
}
