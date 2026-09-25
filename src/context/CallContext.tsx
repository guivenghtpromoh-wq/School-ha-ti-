import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { useAuth } from './AuthContext.tsx';

interface CallContextType {
  isInCall: boolean;
  isReceivingCall: boolean;
  incomingCaller: { id: string; name: string; type: 'AUDIO' | 'VIDEO' } | null;
  callType: 'AUDIO' | 'VIDEO';
  isMuted: boolean;
  isVideoOff: boolean;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  startCall: (targetUserId: string, targetName: string, type: 'AUDIO' | 'VIDEO') => Promise<void>;
  acceptCall: () => Promise<void>;
  rejectCall: () => void;
  endCall: () => void;
  toggleMute: () => void;
  toggleVideo: () => void;
}

const CallContext = createContext<CallContextType | undefined>(undefined);

export const CallProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [isInCall, setIsInCall] = useState<boolean>(false);
  const [isReceivingCall, setIsReceivingCall] = useState<boolean>(false);
  const [incomingCaller, setIncomingCaller] = useState<{ id: string; name: string; type: 'AUDIO' | 'VIDEO' } | null>(null);
  const [callType, setCallType] = useState<'AUDIO' | 'VIDEO'>('AUDIO');
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isVideoOff, setIsVideoOff] = useState<boolean>(false);

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const peerConnRef = useRef<RTCPeerConnection | null>(null);
  const activePartnerRef = useRef<{ id: string; name: string } | null>(null);
  const iceServersRef = useRef<RTCIceServer[]>([{ urls: 'stun:stun.l.google.com:19302' }]);

  // Load configured TURN / ICE servers on authenticated mount
  useEffect(() => {
    if (!user) return;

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
  }, [user]);

  // Initialize WebSocket Signaling
  useEffect(() => {
    if (!user) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/signaling`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'IDENTIFY', userId: user.id }));
    };

    ws.onmessage = async (event) => {
      try {
        const msg = JSON.parse(event.data);

        if (msg.type === 'CALL_OFFER') {
          activePartnerRef.current = { id: msg.callerId, name: msg.callerName };
          setCallType(msg.callType);
          setIncomingCaller({ id: msg.callerId, name: msg.callerName, type: msg.callType });
          setIsReceivingCall(true);
        } else if (msg.type === 'CALL_ANSWER') {
          if (peerConnRef.current) {
            await peerConnRef.current.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          }
        } else if (msg.type === 'ICE_CANDIDATE') {
          if (peerConnRef.current && msg.candidate) {
            await peerConnRef.current.addIceCandidate(new RTCIceCandidate(msg.candidate));
          }
        } else if (msg.type === 'CALL_HANGUP') {
          cleanupCall();
        }
      } catch (err) {
        console.error('Signaling error', err);
      }
    };

    return () => {
      ws.close();
    };
  }, [user]);

  const createPeerConnection = (partnerId: string) => {
    const pc = new RTCPeerConnection({
      iceServers: iceServersRef.current.length > 0 ? iceServersRef.current : [{ urls: 'stun:stun.l.google.com:19302' }],
    });

    pc.onicecandidate = (event) => {
      if (event.candidate && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'ICE_CANDIDATE',
            targetUserId: partnerId,
            candidate: event.candidate,
          })
        );
      }
    };

    pc.ontrack = (event) => {
      if (event.streams && event.streams[0]) {
        setRemoteStream(event.streams[0]);
      }
    };

    peerConnRef.current = pc;
    return pc;
  };

  const startCall = async (targetUserId: string, targetName: string, type: 'AUDIO' | 'VIDEO') => {
    try {
      activePartnerRef.current = { id: targetUserId, name: targetName };
      setCallType(type);

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: type === 'VIDEO',
      });
      setLocalStream(stream);

      const pc = createPeerConnection(targetUserId);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'CALL_OFFER',
            targetUserId,
            callerId: user!.id,
            callerName: user!.fullName,
            callType: type,
            sdp: offer,
          })
        );
      }

      setIsInCall(true);
    } catch (err) {
      console.error('Failed to start call', err);
      cleanupCall();
    }
  };

  const acceptCall = async () => {
    if (!incomingCaller) return;
    try {
      setIsReceivingCall(false);
      setCallType(incomingCaller.type);

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: incomingCaller.type === 'VIDEO',
      });
      setLocalStream(stream);

      const pc = createPeerConnection(incomingCaller.id);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      // Fetch pending offer from active partner if stored, or trigger negotiation
      setIsInCall(true);
    } catch (err) {
      console.error('Failed to accept call', err);
      cleanupCall();
    }
  };

  const rejectCall = () => {
    if (incomingCaller && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'CALL_HANGUP',
          targetUserId: incomingCaller.id,
        })
      );
    }
    cleanupCall();
  };

  const endCall = () => {
    if (activePartnerRef.current && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'CALL_HANGUP',
          targetUserId: activePartnerRef.current.id,
        })
      );
    }
    cleanupCall();
  };

  const cleanupCall = () => {
    if (localStream) {
      localStream.getTracks().forEach((t) => t.stop());
    }
    if (peerConnRef.current) {
      peerConnRef.current.close();
      peerConnRef.current = null;
    }
    setLocalStream(null);
    setRemoteStream(null);
    setIsInCall(false);
    setIsReceivingCall(false);
    setIncomingCaller(null);
    activePartnerRef.current = null;
    setIsMuted(false);
    setIsVideoOff(false);
  };

  const toggleMute = () => {
    if (localStream) {
      const audioTrack = localStream.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setIsMuted(!audioTrack.enabled);
      }
    }
  };

  const toggleVideo = () => {
    if (localStream) {
      const videoTrack = localStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        setIsVideoOff(!videoTrack.enabled);
      }
    }
  };

  return (
    <CallContext.Provider
      value={{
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
      }}
    >
      {children}
    </CallContext.Provider>
  );
};

export const useCall = () => {
  const context = useContext(CallContext);
  if (!context) throw new Error('useCall must be used within a CallProvider');
  return context;
};
