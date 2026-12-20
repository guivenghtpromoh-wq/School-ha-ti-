import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Mic, MicOff, Video, VideoOff, PhoneOff, UserRound, UserX } from './MessagingIcons';

type CallType = 'AUDIO' | 'VIDEO';
type Participant = { id: string; name: string; stream?: MediaStream };
type Props = {
  conversationId: string;
  groupName: string;
  userId: string;
  isAdmin: boolean;
  callType: CallType;
  onClose: () => void;
};

const ParticipantTile: React.FC<{ participant: Participant; callType: CallType; canRemove: boolean; onRemove: () => void }> = ({ participant, callType, canRemove, onRemove }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (videoRef.current && participant.stream) videoRef.current.srcObject = participant.stream;
    if (audioRef.current && participant.stream) audioRef.current.srcObject = participant.stream;
  }, [participant.stream]);
  return <div className="relative flex min-h-36 flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-[#18221C] p-2">
    {callType === 'VIDEO' && participant.stream?.getVideoTracks().length
      ? <video ref={videoRef} autoPlay playsInline muted className="absolute inset-0 h-full w-full object-cover"/>
      : <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#244B36] text-lg font-semibold text-white">{participant.name.split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase()}</div>}
    <audio ref={audioRef} autoPlay className="hidden"/>
    <div className="absolute bottom-0 left-0 right-0 flex items-center justify-between bg-black/45 px-3 py-2 text-xs text-white">
      <span className="truncate">{participant.name}</span>
      {canRemove && <button onClick={onRemove} title="Retirer du groupe" aria-label={'Retirer ' + participant.name} className="rounded-md p-1.5 hover:bg-white/15"><UserX className="h-4 w-4"/></button>}
    </div>
  </div>;
};

const LocalTile: React.FC<{ stream: MediaStream | null; callType: CallType; name: string }> = ({ stream, callType, name }) => {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (ref.current && stream) ref.current.srcObject = stream; }, [stream]);
  return <div className="relative flex min-h-36 items-center justify-center overflow-hidden rounded-2xl border border-[#2C8057] bg-[#18221C] p-2">
    {callType === 'VIDEO' && stream?.getVideoTracks().length ? <video ref={ref} autoPlay playsInline muted className="absolute inset-0 h-full w-full object-cover"/> : <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#244B36] text-lg font-semibold text-white">{name.split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase()}</div>}
    <span className="absolute bottom-0 left-0 right-0 bg-black/45 px-3 py-2 text-xs text-white">Vous</span>
  </div>;
};

export const GroupCallPanel: React.FC<Props> = ({ conversationId, groupName, userId, isAdmin, callType, onClose }) => {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const participantsRef = useRef<Participant[]>([]);
  useEffect(() => { participantsRef.current = participants; }, [participants]);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [callStatus, setCallStatus] = useState('Connexion…');
  const [callId, setCallId] = useState('');
  const socketRef = useRef<WebSocket | null>(null);
  const callIdRef = useRef('');
  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const restartingPeersRef = useRef<Set<string>>(new Set());
  const iceServersRef = useRef<RTCIceServer[]>([{ urls: 'stun:stun.l.google.com:19302' }]);

  const send = (payload: Record<string, unknown>) => {
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ ...payload, callId: callIdRef.current }));
  };

  const closePeer = (peerId: string) => {
    peersRef.current.get(peerId)?.close();
    peersRef.current.delete(peerId);
    pendingIceRef.current.delete(peerId);
    restartingPeersRef.current.delete(peerId);
    setParticipants(current => current.filter(item => item.id !== peerId));
  };

  const ensurePeer = (peerId: string, peerName: string) => {
    const existing = peersRef.current.get(peerId);
    if (existing) return existing;
    const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
    localStreamRef.current?.getTracks().forEach(track => pc.addTrack(track, localStreamRef.current!));
    pc.onicecandidate = event => {
      if (event.candidate) send({ type: 'MSG_CALL_ICE', targetUserId: peerId, candidate: event.candidate.toJSON() });
    };
    pc.ontrack = event => {
      const stream = event.streams[0] || new MediaStream([event.track]);
      setParticipants(current => {
        const next = current.filter(item => item.id !== peerId);
        return [...next, { id: peerId, name: peerName, stream }];
      });
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        restartingPeersRef.current.delete(peerId);
        setCallStatus('Appel en cours · ' + (participantsRef.current.length + 1) + ' participant(s)');
        return;
      }
      if (pc.connectionState === 'failed') {
        if (userId.localeCompare(peerId) > 0 || restartingPeersRef.current.has(peerId)) {
          setCallStatus('Reconnexion avec un participant…');
          return;
        }
        restartingPeersRef.current.add(peerId);
        void (async () => {
          try {
            pc.restartIce();
            const offer = await pc.createOffer({ iceRestart: true });
            await pc.setLocalDescription(offer);
            send({ type: 'MSG_CALL_OFFER', targetUserId: peerId, sdp: pc.localDescription });
          } catch {
            restartingPeersRef.current.delete(peerId);
            setCallStatus('Reconnexion impossible avec un participant.');
          }
        })();
        return;
      }
      if (pc.connectionState === 'closed') closePeer(peerId);
    };
    peersRef.current.set(peerId, pc);
    setParticipants(current => current.some(item => item.id === peerId) ? current : [...current, { id: peerId, name: peerName }]);
    return pc;
  };

  const makeOffer = async (peer: Participant) => {
    try {
      const pc = ensurePeer(peer.id, peer.name);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      send({ type: 'MSG_CALL_OFFER', targetUserId: peer.id, sdp: pc.localDescription });
    } catch { setCallStatus('Connexion avec un participant impossible.'); }
  };

  useEffect(() => {
    let disposed = false;
    let socket: WebSocket | null = null;
    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone/caméra indisponible sur cet appareil.');
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: callType === 'VIDEO' });
        if (disposed) { stream.getTracks().forEach(track => track.stop()); return; }
        localStreamRef.current = stream;
        setLocalStream(stream);
        try {
          const iceResponse = await fetch('/api/webrtc/ice-servers', { credentials: 'include' });
          const iceData = iceResponse.ok ? await iceResponse.json() : null;
          if (Array.isArray(iceData?.iceServers) && iceData.iceServers.length) iceServersRef.current = iceData.iceServers;
        } catch { /* STUN remains as a fallback when dynamic TURN is unavailable. */ }
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        socket = new WebSocket(protocol + '//' + window.location.host + '/ws/signaling');
        socketRef.current = socket;
        socket.onopen = () => socket?.send(JSON.stringify({ type: 'MSG_CALL_JOIN', conversationId, callType }));
        socket.onmessage = async event => {
          try {
            const message = JSON.parse(event.data);
            if (message.type === 'MSG_CALL_ERROR') {
              const errors: Record<string, string> = {
                CALL_FULL: 'Appel complet (6 participants maximum).',
                CALL_BUSY: 'Un appel est déjà en cours de démarrage. Réessayez.',
                CALL_TYPE_MISMATCH: 'Un appel de type différent est déjà en cours dans ce groupe.',
                GROUP_ACCESS_DENIED: 'Vous ne faites plus partie de ce groupe.',
              };
              setCallStatus(errors[message.code] || 'Appel indisponible.');
              for (const peerId of [...peersRef.current.keys()]) closePeer(peerId);
              callIdRef.current = '';
              localStreamRef.current?.getTracks().forEach(track => track.stop());
              localStreamRef.current = null;
              setLocalStream(null);
              if (socket) { socket.onclose = null; socket.onerror = null; socket.close(); }
              return;
            }
            if (message.type === 'MSG_CALL_JOINED') {
              callIdRef.current = message.callId; setCallId(message.callId);
              const peers = Array.isArray(message.participants) ? message.participants as Participant[] : [];
              setParticipants(peers);
              setCallStatus('Appel en cours · ' + (peers.length + 1) + ' participant(s)');
              for (const peer of peers) if (userId.localeCompare(peer.id) < 0) await makeOffer(peer);
              return;
            }
            if (message.type === 'MSG_CALL_PEER_JOINED') {
              const peer = message.participant as Participant;
              if (!peer?.id || peer.id === userId) return;
              setParticipants(current => current.some(item => item.id === peer.id)
                ? current.map(item => item.id === peer.id ? { ...item, name: peer.name || item.name } : item)
                : [...current, peer]);
              if (userId.localeCompare(peer.id) < 0) await makeOffer(peer);
              return;
            }
            if (message.type === 'MSG_CALL_OFFER') {
              const peerId = message.fromUserId;
              if (typeof peerId !== 'string' || !message.sdp) return;
              const pc = ensurePeer(peerId, participantsRef.current.find(item => item.id === peerId)?.name || 'Participant');
              await pc.setRemoteDescription(new RTCSessionDescription(message.sdp));
              const queued = pendingIceRef.current.get(peerId) || [];
              for (const candidate of queued) await pc.addIceCandidate(new RTCIceCandidate(candidate));
              pendingIceRef.current.delete(peerId);
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              send({ type: 'MSG_CALL_ANSWER', targetUserId: peerId, sdp: pc.localDescription });
              return;
            }
            if (message.type === 'MSG_CALL_ANSWER') {
              const pc = peersRef.current.get(message.fromUserId);
              if (pc && message.sdp) {
                await pc.setRemoteDescription(new RTCSessionDescription(message.sdp));
                const queued = pendingIceRef.current.get(message.fromUserId) || [];
                for (const candidate of queued) await pc.addIceCandidate(new RTCIceCandidate(candidate));
                pendingIceRef.current.delete(message.fromUserId);
              }
              return;
            }
            if (message.type === 'MSG_CALL_ICE') {
              const peerId = message.fromUserId;
              if (typeof peerId !== 'string' || !message.candidate) return;
              const pc = peersRef.current.get(peerId);
              if (pc?.remoteDescription) await pc.addIceCandidate(new RTCIceCandidate(message.candidate));
              else {
                const queued = pendingIceRef.current.get(peerId) || [];
                if (queued.length < 128) pendingIceRef.current.set(peerId, [...queued, message.candidate]);
              }
              return;
            }
            if (message.type === 'MSG_CALL_PEER_LEFT') {
              closePeer(message.userId);
              setCallStatus('Participant parti · ' + Math.max(1, participants.length) + ' participant(s)');
              return;
            }
            if (message.type === 'MSG_CALL_KICKED') {
              setCallStatus('Vous avez été retiré de cet appel.');
              for (const peerId of [...peersRef.current.keys()]) closePeer(peerId);
              callIdRef.current = '';
              localStreamRef.current?.getTracks().forEach(track => track.stop());
              localStreamRef.current = null;
              setLocalStream(null);
              if (socket) { socket.onclose = null; socket.onerror = null; socket.close(); }
              return;
            }
          } catch (error) { console.warn('[MESSAGING_GROUP_CALL] Signal invalide:', error); }
        };
        socket.onclose = () => {
          if (disposed) return;
          setCallStatus('Connexion à l’appel interrompue. Micro et caméra arrêtés.');
          for (const peerId of [...peersRef.current.keys()]) closePeer(peerId);
          localStreamRef.current?.getTracks().forEach(track => track.stop());
          localStreamRef.current = null;
          setLocalStream(null);
          callIdRef.current = '';
        };
        socket.onerror = () => { if (!disposed) setCallStatus('Connexion de signalisation indisponible.'); };
      } catch (error: any) {
        setCallStatus(error?.message || 'Impossible de démarrer l’appel.');
      }
    };
    void start();
    return () => {
      disposed = true;
      if (callIdRef.current && socketRef.current?.readyState === WebSocket.OPEN) socketRef.current.send(JSON.stringify({ type: 'MSG_CALL_LEAVE', callId: callIdRef.current }));
      socketRef.current?.close();
      socketRef.current = null;
      for (const pc of peersRef.current.values()) pc.close();
      peersRef.current.clear(); pendingIceRef.current.clear(); restartingPeersRef.current.clear();
      localStreamRef.current?.getTracks().forEach(track => track.stop());
      localStreamRef.current = null;
    };
  }, [conversationId, callType]);

  const toggleMute = () => {
    const track = localStreamRef.current?.getAudioTracks()[0];
    if (track) { track.enabled = !track.enabled; setIsMuted(!track.enabled); }
  };
  const toggleVideo = () => {
    const track = localStreamRef.current?.getVideoTracks()[0];
    if (track) { track.enabled = !track.enabled; setIsVideoOff(!track.enabled); }
  };
  const leave = () => { if (callIdRef.current) send({ type: 'MSG_CALL_LEAVE' }); onClose(); };
  const kick = (participantId: string) => send({ type: 'MSG_CALL_KICK', targetUserId: participantId });

  return <div className="fixed inset-0 z-[120] flex flex-col bg-[#0B100D] text-white">
    <header className="flex items-center justify-between border-b border-white/10 px-4 py-3 md:px-6">
      <div className="flex min-w-0 items-center gap-3"><button onClick={leave} className="rounded-lg p-2 hover:bg-white/10" aria-label="Fermer l’appel"><ArrowLeft className="h-5 w-5"/></button><div className="min-w-0"><h2 className="truncate text-sm font-semibold">{groupName}</h2><p className="mt-1 text-[10px] text-white/55">{callStatus}</p></div></div>
      <span className="rounded-full bg-[#183D2B] px-3 py-1 text-[10px]">{participants.length + 1}/6</span>
    </header>
    <div className="grid flex-1 content-center gap-3 overflow-y-auto p-4 sm:grid-cols-2 lg:grid-cols-3">
      <LocalTile stream={localStream} callType={callType} name="Vous"/>
      {participants.map(participant => <ParticipantTile key={participant.id} participant={participant} callType={callType} canRemove={isAdmin} onRemove={() => kick(participant.id)}/>)}
    </div>
    <footer className="flex items-center justify-center gap-3 border-t border-white/10 bg-[#121A15] p-4" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
      <button onClick={toggleMute} className={`rounded-full p-3 ${isMuted ? 'bg-red-500 text-white' : 'bg-white/10 text-white'}`} title={isMuted ? 'Activer le microphone' : 'Couper le microphone'}>{isMuted ? <MicOff className="h-5 w-5"/> : <Mic className="h-5 w-5"/>}</button>
      {callType === 'VIDEO' && <button onClick={toggleVideo} className={`rounded-full p-3 ${isVideoOff ? 'bg-red-500 text-white' : 'bg-white/10 text-white'}`} title={isVideoOff ? 'Activer la caméra' : 'Couper la caméra'}>{isVideoOff ? <VideoOff className="h-5 w-5"/> : <Video className="h-5 w-5"/>}</button>}
      <button onClick={leave} className="rounded-full bg-red-600 p-3 text-white hover:bg-red-700" title="Quitter l’appel"><PhoneOff className="h-5 w-5"/></button>
    </footer>
  </div>;
};
