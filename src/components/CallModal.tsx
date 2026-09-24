import React, { useEffect, useRef } from 'react';
import { useCall } from '../context/CallContext.tsx';
import { Mic, MicOff, Video, VideoOff, PhoneOff, Phone, PhoneIncoming } from 'lucide-react';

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

  // Incoming call banner / modal
  if (isReceivingCall && incomingCaller) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
        <div className="bg-[#141816] text-white rounded-xl max-w-sm w-full p-6 text-center border border-[#1B211E] shadow-2xl animate-pulse">
          <div className="w-16 h-16 bg-[#18A66A]/20 text-[#18A66A] rounded-full flex items-center justify-center mx-auto mb-4">
            <PhoneIncoming className="w-8 h-8 animate-bounce" />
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

  // Active call screen
  if (isInCall) {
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
              {/* Remote stream video */}
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className="w-full h-full object-cover"
              />
              {/* Local stream pip */}
              <div className="absolute bottom-4 right-4 w-44 h-32 bg-[#1B211E] rounded-lg overflow-hidden border border-white/20 shadow-xl">
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          ) : (
            <div className="text-center p-8 bg-[#141816] rounded-2xl border border-[#1B211E] max-w-md w-full">
              <div className="w-24 h-24 rounded-full bg-[#0B3D2E] border-2 border-[#18A66A] text-[#18A66A] flex items-center justify-center mx-auto mb-4 text-3xl font-bold">
                SH
              </div>
              <h4 className="text-xl font-semibold mb-1">Communication audio sécurisée</h4>
              <p className="text-sm text-[#A8B0AC]">Qualité haute définition</p>
              <audio ref={remoteVideoRef as any} autoPlay />
            </div>
          )}
        </div>

        {/* Controls footer */}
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
  }

  return null;
};
