import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../api/client';

export type CallType = 'AUDIO' | 'VIDEO';

interface Caller {
  id: string;
  name: string;
  type: CallType;
}

interface CallContextType {
  isInCall: boolean;
  isReceivingCall: boolean;
  incomingCaller: Caller | null;
  callType: CallType;
  isMuted: boolean;
  isVideoOff: boolean;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  startCall: (targetUserId: string, targetName: string, type: CallType) => Promise<void>;
  acceptCall: () => Promise<void>;
  rejectCall: () => void;
  endCall: () => void;
  toggleMute: () => void;
  toggleVideo: () => void;
  flipCamera: () => Promise<void>;
  /** Real-time signaling socket state (shared by calls and messaging). */
  signalingState: SignalingState;
  /** Last call failure, cleared when a new call starts. Never simulated. */
  callError: CallError | null;
  clearCallError: () => void;
  /** Peer connection state, used for the reconnection UI. */
  connectionState: RTCPeerConnectionState | 'idle';
  /** Name of the peer of the current call (outgoing or accepted). */
  activePeerName: string | null;
  /** User id of the peer of the current call. */
  activePeerId: string | null;
  /** Subscribe to non-call signaling events (e.g. NEW_MESSAGE). Returns an unsubscribe function. */
  subscribeSignal: (listener: (msg: any) => void) => () => void;
  /** Relay a NEW_MESSAGE notification through the existing signaling server. */
  notifyNewMessage: (recipientId: string, conversationId: string, messageId: string) => boolean;
}

export type SignalingState = 'connecting' | 'open' | 'closed';
export type CallError = 'SIGNALING_UNAVAILABLE' | 'MEDIA_PERMISSION_DENIED' | 'MEDIA_UNAVAILABLE' | 'CONNECTION_FAILED';

const CallContext = createContext<CallContextType | undefined>(undefined);

export const CallProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [isInCall, setIsInCall] = useState(false);
  const [isReceivingCall, setIsReceivingCall] = useState(false);
  const [incomingCaller, setIncomingCaller] = useState<Caller | null>(null);
  const [callType, setCallType] = useState<CallType>('AUDIO');
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const activePeerRef = useRef<{ id: string; name: string } | null>(null);
  const callIdRef = useRef<string | null>(null);
  const pendingOfferRef = useRef<RTCSessionDescriptionInit | null>(null);
  const pendingLocalIceRef = useRef<RTCIceCandidateInit[]>([]);
  const pendingRemoteIceRef = useRef<RTCIceCandidateInit[]>([]);
  const signalingReadyRef = useRef(false);
  const iceServersRef = useRef<RTCIceServer[]>([{ urls: 'stun:stun.l.google.com:19302' }]);
  const [signalingState, setSignalingState] = useState<SignalingState>('connecting');
  const [callError, setCallError] = useState<CallError | null>(null);
  const [connectionState, setConnectionState] = useState<RTCPeerConnectionState | 'idle'>('idle');
  const [activePeerName, setActivePeerName] = useState<string | null>(null);
  const [activePeerId, setActivePeerId] = useState<string | null>(null);
  const signalListenersRef = useRef<Set<(msg: any) => void>>(new Set());

  const classifyMediaError = (err: unknown): CallError => {
    const name = (err as { name?: string })?.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') return 'MEDIA_PERMISSION_DENIED';
    if (name === 'NotFoundError' || name === 'NotReadableError' || name === 'OverconstrainedError') return 'MEDIA_UNAVAILABLE';
    return 'CONNECTION_FAILED';
  };

  const sendSignaling = (payload: Record<string, unknown>): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(payload));
    return true;
  };

  const flushPendingLocalIce = () => {
    const callId = callIdRef.current;
    const targetUserId = activePeerRef.current?.id;
    if (!callId || !targetUserId || !signalingReadyRef.current) return;
    const candidates = pendingLocalIceRef.current.splice(0);
    for (const candidate of candidates) {
      if (!sendSignaling({ type: 'ICE_CANDIDATE', callId, targetUserId, candidate })) {
        pendingLocalIceRef.current.unshift(candidate);
        break;
      }
    }
  };

  const flushPendingRemoteIce = async () => {
    const pc = pcRef.current;
    if (!pc?.remoteDescription) return;
    const candidates = pendingRemoteIceRef.current.splice(0);
    for (const candidate of candidates) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.warn('Unable to apply a queued remote ICE candidate:', err);
      }
    }
  };

  const cleanupCall = () => {
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    pcRef.current?.close();
    pcRef.current = null;
    callIdRef.current = null;
    activePeerRef.current = null;
    pendingOfferRef.current = null;
    pendingLocalIceRef.current = [];
    pendingRemoteIceRef.current = [];
    signalingReadyRef.current = false;
    setLocalStream(null);
    setRemoteStream(null);
    setIsInCall(false);
    setIsReceivingCall(false);
    setIncomingCaller(null);
    setIsMuted(false);
    setIsVideoOff(false);
    setConnectionState('idle');
    setActivePeerName(null);
    setActivePeerId(null);
  };

  useEffect(() => {
    if (!user) {
      cleanupCall();
      return;
    }

    fetch('/api/webrtc/ice-servers')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.iceServers && Array.isArray(data.iceServers) && data.iceServers.length > 0) {
          iceServersRef.current = data.iceServers;
        }
      })
      .catch((err) => {
        console.warn('Using default STUN server, dynamic TURN fetch failed:', err);
      });

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(protocol + '//' + window.location.host + '/ws/signaling');
    wsRef.current = ws;
    setSignalingState('connecting');
    ws.onopen = () => {
      if (wsRef.current === ws) setSignalingState('open');
    };

    ws.onmessage = async (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.type === 'CALL_OFFER') {
          if (typeof msg.callId !== 'string' || !msg.callId || !msg.sdp || !msg.fromUserId) return;
          if (callIdRef.current && callIdRef.current !== msg.callId) {
            sendSignaling({ type: 'CALL_HANGUP', callId: msg.callId });
            return;
          }
          callIdRef.current = msg.callId;
          activePeerRef.current = {
            id: msg.fromUserId,
            name: typeof msg.callerName === 'string' ? msg.callerName : 'Utilisateur',
          };
          pendingOfferRef.current = msg.sdp;
          pendingLocalIceRef.current = [];
          pendingRemoteIceRef.current = [];
          signalingReadyRef.current = false;
          const incomingType: CallType = msg.callType === 'VIDEO' ? 'VIDEO' : 'AUDIO';
          setCallType(incomingType);
          setIncomingCaller({
            id: msg.fromUserId,
            name: typeof msg.callerName === 'string' ? msg.callerName : 'Utilisateur',
            type: incomingType,
          });
          setIsReceivingCall(true);
        } else if (msg.type === 'CALL_ANSWER') {
          if (msg.callId !== callIdRef.current || !msg.sdp || !pcRef.current) return;
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          await flushPendingRemoteIce();
        } else if (msg.type === 'ICE_CANDIDATE') {
          if (msg.callId !== callIdRef.current || !msg.candidate) return;
          const candidate = msg.candidate as RTCIceCandidateInit;
          if (pcRef.current?.remoteDescription) {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate));
          } else {
            pendingRemoteIceRef.current.push(candidate);
          }
        } else if (msg.type === 'CALL_HANGUP') {
          if (msg.callId === callIdRef.current) cleanupCall();
        } else {
          for (const listener of signalListenersRef.current) {
            try { listener(msg); } catch { /* listener errors must not break signaling */ }
          }
        }
      } catch (err) {
        console.error('Signaling error', err);
      }
    };

    ws.onclose = () => {
      if (wsRef.current === ws) {
        wsRef.current = null;
        setSignalingState('closed');
        if (callIdRef.current) cleanupCall();
      }
    };

    return () => {
      ws.close();
      if (wsRef.current === ws) wsRef.current = null;
      cleanupCall();
    };
  }, [user]);

  const createPeerConnection = (targetUserId: string): RTCPeerConnection => {
    const pc = new RTCPeerConnection({
      iceServers: iceServersRef.current.length > 0 ? iceServersRef.current : [{ urls: 'stun:stun.l.google.com:19302' }],
    });

    pc.onicecandidate = (event) => {
      if (!event.candidate) return;
      const candidate = event.candidate.toJSON();
      if (!signalingReadyRef.current) {
        pendingLocalIceRef.current.push(candidate);
        return;
      }
      const callId = callIdRef.current;
      if (callId) sendSignaling({ type: 'ICE_CANDIDATE', callId, targetUserId, candidate });
    };

    pc.onconnectionstatechange = () => {
      setConnectionState(pc.connectionState);
      if (pc.connectionState === 'failed') setCallError('CONNECTION_FAILED');
    };

    pc.ontrack = (event) => {
      if (event.streams && event.streams[0]) setRemoteStream(event.streams[0]);
    };

    pcRef.current = pc;
    return pc;
  };

  const startCall = async (targetUserId: string, targetName: string, type: CallType) => {
    if (!user || !targetUserId || callIdRef.current) return;
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      console.error('The secure signaling connection is not ready.');
      setCallError('SIGNALING_UNAVAILABLE');
      return;
    }

    try {
      const callId = crypto.randomUUID();
      await apiFetch('/calls', {
        method: 'POST',
        body: JSON.stringify({ callId, targetUserId, callType: type }),
      });
      callIdRef.current = callId;
      activePeerRef.current = { id: targetUserId, name: targetName };
      pendingLocalIceRef.current = [];
      pendingRemoteIceRef.current = [];
      signalingReadyRef.current = false;
      setCallType(type);
      setCallError(null);
      setActivePeerName(targetName);
      setActivePeerId(targetUserId);
      setConnectionState('new');

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: type === 'VIDEO' });
      localStreamRef.current = stream;
      setLocalStream(stream);
      const pc = createPeerConnection(targetUserId);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const sent = sendSignaling({
        type: 'CALL_OFFER',
        callId,
        targetUserId,
        callerName: (user as { fullName?: string }).fullName || user.name || user.email,
        callType: type,
        sdp: pc.localDescription,
      });
      if (!sent) throw new Error('Connexion de signalisation perdue.');
      signalingReadyRef.current = true;
      flushPendingLocalIce();
      setIsInCall(true);
    } catch (err) {
      console.error('Failed to start call', err);
      setCallError(classifyMediaError(err));
      const failedCallId = callIdRef.current;
      if (failedCallId) void apiFetch(`/calls/${encodeURIComponent(failedCallId)}`, {
        method: 'PATCH', body: JSON.stringify({ status: 'FAILED' }),
      }).catch((persistError) => console.warn('Unable to persist failed call:', persistError));
      cleanupCall();
    }
  };

  const acceptCall = async () => {
    if (!incomingCaller || !callIdRef.current || !pendingOfferRef.current) return;
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      cleanupCall();
      return;
    }

    try {
      await apiFetch(`/calls/${encodeURIComponent(callIdRef.current)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'ACCEPTED' }),
      });
      setIsReceivingCall(false);
      setCallType(incomingCaller.type);
      setCallError(null);
      setActivePeerName(incomingCaller.name);
      setActivePeerId(incomingCaller.id);
      setConnectionState('new');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: incomingCaller.type === 'VIDEO',
      });
      localStreamRef.current = stream;
      setLocalStream(stream);

      const pc = createPeerConnection(incomingCaller.id);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      await pc.setRemoteDescription(new RTCSessionDescription(pendingOfferRef.current));
      await flushPendingRemoteIce();

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      const sent = sendSignaling({
        type: 'CALL_ANSWER',
        callId: callIdRef.current,
        sdp: pc.localDescription,
      });
      if (!sent) throw new Error('Connexion de signalisation perdue.');
      pendingOfferRef.current = null;
      signalingReadyRef.current = true;
      flushPendingLocalIce();
      setIsInCall(true);
    } catch (err) {
      console.error('Failed to accept call', err);
      setCallError(classifyMediaError(err));
      const failedCallId = callIdRef.current;
      if (failedCallId) void apiFetch(`/calls/${encodeURIComponent(failedCallId)}`, {
        method: 'PATCH', body: JSON.stringify({ status: 'FAILED' }),
      }).catch((persistError) => console.warn('Unable to persist failed call:', persistError));
      cleanupCall();
    }
  };

  const rejectCall = () => {
    const callId = callIdRef.current;
    if (callId) {
      sendSignaling({ type: 'CALL_HANGUP', callId });
      void apiFetch(`/calls/${encodeURIComponent(callId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'REJECTED' }),
      }).catch((err) => console.warn('Unable to persist rejected call:', err));
    }
    cleanupCall();
  };

  const endCall = () => {
    const callId = callIdRef.current;
    if (callId) {
      sendSignaling({ type: 'CALL_HANGUP', callId });
      void apiFetch(`/calls/${encodeURIComponent(callId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'ENDED' }),
      }).catch((err) => console.warn('Unable to persist call completion:', err));
    }
    cleanupCall();
  };

  const toggleMute = () => {
    const track = localStreamRef.current?.getAudioTracks()[0];
    if (track) {
      track.enabled = !track.enabled;
      setIsMuted(!track.enabled);
    }
  };

  const toggleVideo = () => {
    const track = localStreamRef.current?.getVideoTracks()[0];
    if (track) {
      track.enabled = !track.enabled;
      setIsVideoOff(!track.enabled);
    }
  };

  const flipCamera = async () => {
    const stream = localStreamRef.current;
    const pc = pcRef.current;
    const sender = pc?.getSenders().find((item) => item.track?.kind === 'video');
    if (!stream || !sender) throw new Error('Aucune caméra active à basculer.');
    const currentTrack = sender.track;
    const currentDeviceId = currentTrack?.getSettings().deviceId;
    const devices = await navigator.mediaDevices.enumerateDevices();
    const cameras = devices.filter((device) => device.kind === 'videoinput');
    const alternate = cameras.find((device) => device.deviceId && device.deviceId !== currentDeviceId);
    const facingMode = currentTrack?.getSettings().facingMode === 'environment' ? 'user' : 'environment';
    const nextStream = await navigator.mediaDevices.getUserMedia({
      video: alternate ? { deviceId: { exact: alternate.deviceId } } : { facingMode: { ideal: facingMode } },
      audio: false,
    });
    const nextTrack = nextStream.getVideoTracks()[0];
    if (!nextTrack) {
      nextStream.getTracks().forEach((track) => track.stop());
      throw new Error('La caméra de remplacement est indisponible.');
    }
    nextTrack.enabled = !isVideoOff;
    try {
      await sender.replaceTrack(nextTrack);
      stream.getVideoTracks().forEach((track) => { stream.removeTrack(track); track.stop(); });
      stream.addTrack(nextTrack);
      setLocalStream(new MediaStream(stream.getTracks()));
    } catch (error) {
      nextTrack.stop();
      throw error;
    }
  };

  const subscribeSignal = (listener: (msg: any) => void) => {
    signalListenersRef.current.add(listener);
    return () => { signalListenersRef.current.delete(listener); };
  };

  // Only identifiers are relayed: message content stays end-to-end encrypted in the API.
  const notifyNewMessage = (recipientId: string, conversationId: string, messageId: string) =>
    sendSignaling({ type: 'NEW_MESSAGE', recipientId, conversationId, messageId });

  return (
    <CallContext.Provider
      value={{
        signalingState,
        callError,
        clearCallError: () => setCallError(null),
        connectionState,
        activePeerName,
        activePeerId,
        subscribeSignal,
        notifyNewMessage,
        isInCall,
        isReceivingCall,
        incomingCaller,
        callType,
        isMuted,
        isVideoOff,
        localStream,
        remoteStream,
        startCall,
        acceptCall,
        rejectCall,
        endCall,
        toggleMute,
        toggleVideo,
        flipCamera,
      }}
    >
      {children}
    </CallContext.Provider>
  );
};

export const useCall = (): CallContextType => {
  const context = useContext(CallContext);
  if (!context) {
    throw new Error('useCall must be used within a CallProvider');
  }
  return context;
};

/**
 * Call UI. The visual layer now lives in the School Haïti Messages module
 * (features/messages/components/CallOverlay); the WebRTC logic above is unchanged.
 */
const CallOverlay = React.lazy(() => import('../features/messages/components/CallOverlay').then((m) => ({ default: m.CallOverlay })));

export const CallModal: React.FC = () => {
  const { isInCall, isReceivingCall, callError } = useCall();
  // Stay mounted after the first call so the overlay can show "call ended" and record the journal entry.
  const [mounted, setMounted] = useState(false);
  useEffect(() => { if (isInCall || isReceivingCall || callError) setMounted(true); }, [isInCall, isReceivingCall, callError]);
  if (!mounted && !isInCall && !isReceivingCall && !callError) return null;
  return (
    <React.Suspense fallback={null}>
      <CallOverlay />
    </React.Suspense>
  );
};
