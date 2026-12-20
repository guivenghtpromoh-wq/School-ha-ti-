import React, { useEffect, useMemo, useRef, useState } from 'react';
import '../theme/messages.css';
import { Icon } from '../icons/Icon';
import type { IconName } from '../icons/library';
import { Avatar } from './primitives';
import { useMessagesLocale } from '../i18n/strings';
import { cssVariables } from '../theme/tokens';

/**
 * Group call (up to 6 participants, mesh WebRTC) — School Haïti Messages design.
 * The signaling and peer-connection logic is the existing group-call implementation,
 * moved here unchanged (MSG_CALL_JOIN / OFFER / ANSWER / ICE / LEAVE / KICK on
 * /ws/signaling, TURN from /api/webrtc/ice-servers). Only the presentation changed.
 */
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

const Tile: React.FC<{ name: string; seed: string; stream?: MediaStream | null; video: boolean; local?: boolean; label: string; onRemove?: () => void; removeLabel?: string }> = ({ name, seed, stream, video, local, label, onRemove, removeLabel }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (videoRef.current && stream) videoRef.current.srcObject = stream;
    if (audioRef.current && stream && !local) audioRef.current.srcObject = stream;
  }, [stream, local]);
  const hasVideo = video && Boolean(stream?.getVideoTracks().length);
  return (
    <div className={`shm-gcall__tile${local ? ' shm-gcall__tile--me' : ''}`} role="listitem" aria-label={label}>
      {hasVideo ? <video ref={videoRef} autoPlay playsInline muted className="shm-gcall__video" /> : <Avatar name={name} seed={seed} size={72} />}
      {!local && <audio ref={audioRef} autoPlay />}
      <div className="shm-gcall__name">
        <span className="shm-truncate">{label}</span>
        {!stream && !local && <span className="shm-spinner" style={{ width: 14, height: 14 }} aria-hidden />}
        {onRemove && <button type="button" className="shm-gcall__kick" onClick={onRemove} aria-label={removeLabel}><Icon name="leave" size="status" /></button>}
      </div>
    </div>
  );
};

const Btn: React.FC<{ icon: IconName; label: string; onClick: () => void; pressed?: boolean; end?: boolean }> = ({ icon, label, onClick, pressed, end }) => (
  <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
    <button type="button" className={`shm-call-btn${end ? ' shm-call-btn--end' : ''}`} aria-label={label} aria-pressed={pressed} onClick={onClick}>
      <Icon name={icon} size={26} strokeWidth={1.8} />
    </button>
    <span className="shm-call-label" aria-hidden>{label}</span>
  </span>
);

export const GroupCallOverlay: React.FC<Props> = ({ conversationId, groupName, userId, isAdmin, callType, onClose }) => {
  const { t } = useMessagesLocale();
  const vars = useMemo(() => cssVariables('dark'), []);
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

  const video = callType === 'VIDEO';
  const count = participants.length + 1;
  return (
    <div className="shm-call shm-gcall" style={vars as React.CSSProperties} role="dialog" aria-modal="true" aria-label={`${groupName} — ${callStatus}`} data-call-id={callId || undefined}>
      <header className="shm-gcall__head">
        <button type="button" className="shm-icon-btn" onClick={leave} aria-label={t('leaveCall')}><Icon name="back" size="navigation" /></button>
        <div style={{ minWidth: 0, flex: 1 }}>
          <h2 className="shm-t-headline shm-truncate" style={{ margin: 0 }}>{groupName}</h2>
          <p role="status" aria-live="polite" className="shm-truncate" style={{ margin: 0, fontSize: 13, color: 'rgba(255,255,255,.78)' }}>{callStatus}</p>
        </div>
        <span className="shm-gcall__count" aria-label={t('groupCallCount', { n: count })}><Icon name="members" size="status" />{count}/6</span>
      </header>
      <div className={`shm-gcall__grid shm-gcall__grid--${Math.min(count, 6)}`} role="list" aria-label={t('participants')}>
        <Tile name={t('you')} seed={userId} stream={localStream} video={video && !isVideoOff} local label={t('you')} />
        {participants.map((p) => (
          <Tile key={p.id} name={p.name} seed={p.id} stream={p.stream} video={video} label={p.name}
            onRemove={isAdmin ? () => kick(p.id) : undefined} removeLabel={t('removeFromCall', { name: p.name })} />
        ))}
      </div>
      <p style={{ position: 'relative', zIndex: 2, margin: '0 0 8px', fontSize: 12.5, color: 'rgba(255,255,255,.62)', display: 'flex', alignItems: 'center', gap: 5, justifyContent: 'center' }}>
        <Icon name="lock" size="info" />{t('groupCallSecurity')}
      </p>
      <div className="shm-call__controls" role="toolbar" aria-label={t('callsTitle')}>
        <Btn icon={isMuted ? 'micOff' : 'mic'} label={t('muteMic')} pressed={isMuted} onClick={toggleMute} />
        {video && <Btn icon={isVideoOff ? 'videoOff' : 'videoCall'} label={t('cameraLabel')} pressed={isVideoOff} onClick={toggleVideo} />}
        <Btn icon="phoneEnd" label={t('leaveCall')} end onClick={leave} />
      </div>
    </div>
  );
};
