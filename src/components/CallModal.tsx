import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { Phone, PhoneOff, Mic, MicOff, Video, VideoOff } from 'lucide-react';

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
}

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
  const activePeerRef = useRef<{ id: string; name: string } | null>(null);
  const iceServersRef = useRef<RTCIceServer[]>([{ urls: 'stun:stun.l.google.com:19302' }]);

  useEffect(() => {
    if (user) {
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
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws/signaling`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'IDENTIFY', userId: user.id }));
    };

    ws.onmessage = async (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.type === 'CALL_OFFER') {
          activePeerRef.current = { id: msg.callerId, name: msg.callerName };
          setCallType(msg.callType);
          setIncomingCaller({ id: msg.callerId, name: msg.callerName, type: msg.callType });
          setIsReceivingCall(true);
        } else if (msg.type === 'CALL_ANSWER') {
          if (pcRef.current) {
            await pcRef.current.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          }
        } else if (msg.type === 'ICE_CANDIDATE') {
          if (pcRef.current && msg.candidate) {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(msg.candidate));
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

  const createPeerConnection = (targetUserId: string): RTCPeerConnection => {
    const pc = new RTCPeerConnection({
      iceServers: iceServersRef.current.length > 0 ? iceServersRef.current : [{ urls: 'stun:stun.l.google.com:19302' }],
    });

    pc.onicecandidate = (event) => {
      if (event.candidate && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'ICE_CANDIDATE',
            targetUserId,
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

    pcRef.current = pc;
    return pc;
  };

  const startCall = async (targetUserId: string, targetName: string, type: CallType) => {
    if (!user) return;
    try {
      activePeerRef.current = { id: targetUserId, name: targetName };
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
            callerId: user.id,
            callerName: user.name || user.email,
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
      setIsInCall(true);
    } catch (err) {
      console.error('Failed to accept call', err);
      cleanupCall();
    }
  };

  const rejectCall = () => {
    if (incomingCaller && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'CALL_HANGUP', targetUserId: incomingCaller.id }));
    }
    cleanupCall();
  };

  const endCall = () => {
    if (activePeerRef.current && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'CALL_HANGUP', targetUserId: activePeerRef.current.id }));
    }
    cleanupCall();
  };

  const cleanupCall = () => {
    if (localStream) {
      localStream.getTracks().forEach((t) => t.stop());
    }
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    setLocalStream(null);
    setRemoteStream(null);
    setIsInCall(false);
    setIsReceivingCall(false);
    setIncomingCaller(null);
    activePeerRef.current = null;
    setIsMuted(false);
    setIsVideoOff(false);
  };

  const toggleMute = () => {
    if (localStream) {
      const track = localStream.getAudioTracks()[0];
      if (track) {
        track.enabled = !track.enabled;
        setIsMuted(!track.enabled);
      }
    }
  };

  const toggleVideo = () => {
    if (localStream) {
      const track = localStream.getVideoTracks()[0];
      if (track) {
        track.enabled = !track.enabled;
        setIsVideoOff(!track.enabled);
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

export const useCall = (): CallContextType => {
  const context = useContext(CallContext);
  if (!context) {
    throw new Error('useCall must be used within a CallProvider');
  }
  return context;
};

export const CallModal: React.FC = () => {
  const {
    isInCall,
    isReceivingCall,
    incomingCaller,
    callType,
    isMuted,
    isVideoOff,
    localStream,
    remoteStream,
    acceptCall,
    rejectCall,
    endCall,
    toggleMute,
    toggleVideo,
  } = useCall();

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  if (isReceivingCall && incomingCaller) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
        <div className="bg-[#141816] text-white rounded-xl max-w-sm w-full p-6 text-center border border-[#1B211E] shadow-2xl animate-pulse">
          <div className="w-16 h-16 bg-[#18A66A]/20 text-[#18A66A] rounded-full flex items-center justify-center mx-auto mb-4">
            <Phone className="w-8 h-8 animate-bounce" />
          </div>
          <h3 className="text-xl font-semibold mb-1">{incomingCaller.name}</h3>
          <p className="text-sm text-[#A8B0AC] mb-6">
            Appel {incomingCaller.type === 'VIDEO' ? 'Vidéo' : 'Audio'} entrant...
          </p>
          <div className="flex justify-center gap-4">
            <button
              onClick={rejectCall}
              className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium transition cursor-pointer"
            >
              <PhoneOff className="w-5 h-5" /> Refuser
            </button>
            <button
              onClick={acceptCall}
              className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#18A66A] hover:bg-[#0B3D2E] text-white font-medium transition cursor-pointer"
            >
              <Phone className="w-5 h-5" /> Répondre
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!isInCall) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0A0A0A] text-white">
      <div className="p-4 flex items-center justify-between border-b border-[#1B211E]">
        <div className="flex items-center gap-3">
          <div className="w-3 h-3 rounded-full bg-[#18A66A] animate-pulse" />
          <span className="text-sm font-medium tracking-wide">
            Appel {callType === 'VIDEO' ? 'Vidéo' : 'Audio'} en cours — Chiffré WebRTC
          </span>
        </div>
      </div>

      <div className="flex-1 relative flex items-center justify-center p-4">
        {callType === 'VIDEO' ? (
          <div className="relative w-full h-full max-w-5xl bg-[#141816] rounded-xl overflow-hidden flex items-center justify-center border border-[#1B211E]">
            <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-cover" />
            <div className="absolute bottom-4 right-4 w-44 h-32 bg-[#1B211E] rounded-lg overflow-hidden border border-white/20 shadow-xl">
              <video ref={localVideoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
            </div>
          </div>
        ) : (
          <div className="text-center p-8 bg-[#141816] rounded-2xl border border-[#1B211E] max-w-md w-full">
            <div className="w-24 h-24 rounded-full bg-[#0B3D2E] border-2 border-[#18A66A] text-[#18A66A] flex items-center justify-center mx-auto mb-4 text-3xl font-bold">
              SH
            </div>
            <h4 className="text-xl font-semibold mb-1">Communication audio sécurisée</h4>
            <p className="text-sm text-[#A8B0AC]">Qualité haute définition</p>
            <audio ref={remoteVideoRef} autoPlay />
          </div>
        )}
      </div>

      <div className="p-4 bg-[#141816] border-t border-[#1B211E] flex items-center justify-center gap-4">
        <button
          onClick={toggleMute}
          className={`p-3 rounded-full cursor-pointer transition ${
            isMuted ? 'bg-red-500/20 text-red-500' : 'bg-[#1B211E] text-white hover:bg-white/10'
          }`}
          title={isMuted ? 'Activer micro' : 'Couper micro'}
        >
          {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>

        {callType === 'VIDEO' && (
          <button
            onClick={toggleVideo}
            className={`p-3 rounded-full cursor-pointer transition ${
              isVideoOff ? 'bg-red-500/20 text-red-500' : 'bg-[#1B211E] text-white hover:bg-white/10'
            }`}
            title={isVideoOff ? 'Activer caméra' : 'Couper caméra'}
          >
            {isVideoOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
          </button>
        )}

        <button
          onClick={endCall}
          className="flex items-center gap-2 px-6 py-3 rounded-full bg-red-600 hover:bg-red-700 text-white font-semibold shadow-lg transition cursor-pointer"
        >
          <PhoneOff className="w-5 h-5" /> Raccrocher
        </button>
      </div>
    </div>
  );
};

export default CallModal;
