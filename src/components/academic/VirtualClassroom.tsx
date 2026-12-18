import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Video, VideoOff, PhoneOff, Users, Wifi, WifiOff } from '../icons/SchoolIcons';
import { useAuth } from '../../context/AuthContext';
import { apiFetch } from '../../api/client';
import { useLanguage } from '../../context/LanguageContext';

type Participant = { id: string; name: string; stream?: MediaStream };
type Props = {
  courseId: string;
  sessionId: string;
  sessionTitle: string;
  onLeave: () => void;
};

const VideoTile: React.FC<{ stream: MediaStream; label: string; muted?: boolean }> = ({ stream, label, muted = false }) => {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
    return () => { if (ref.current) ref.current.srcObject = null; };
  }, [stream]);
  return (
    <div className="relative min-h-36 overflow-hidden rounded-lg bg-[#101614]">
      <video ref={ref} autoPlay playsInline muted={muted} className="h-full min-h-36 w-full object-cover" />
      <span className="absolute bottom-2 left-2 rounded bg-black/60 px-2 py-1 text-[11px] font-semibold text-white">{label}</span>
    </div>
  );
};

const AudioTile: React.FC<{ stream: MediaStream; label: string; muted?: boolean }> = ({ stream, label, muted = false }) => {
  const { t } = useLanguage();
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
    return () => { if (ref.current) ref.current.srcObject = null; };
  }, [stream]);
  return (
    <div className="flex min-h-36 items-center justify-center rounded-lg bg-[#1C2822]">
      <audio ref={ref} autoPlay muted={muted} className="sr-only" />
      <span className="rounded bg-black/30 px-3 py-2 text-sm font-semibold text-white">{label} · {t('vc_audio_only')}</span>
    </div>
  );
};

export const VirtualClassroom: React.FC<Props> = ({ courseId, sessionId, sessionTitle, onLeave }) => {
  const { user } = useAuth();
  const { t } = useLanguage();
  const tRef = useRef(t);
  useEffect(() => { tRef.current = t; }, [t]);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [connected, setConnected] = useState(false);
  const [statusMessage, setStatusMessage] = useState(t('vc_prepare_media'));
  const [muted, setMuted] = useState(false);
  const [videoOff, setVideoOff] = useState(false);
  const socketRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const remoteStreamsRef = useRef<Map<string, MediaStream>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const leavingRef = useRef(false);
  const attendanceRecordedRef = useRef(false);
  const attendanceJoinPromiseRef = useRef<Promise<unknown> | null>(null);
  const iceServersRef = useRef<RTCIceServer[]>([{ urls: 'stun:stun.l.google.com:19302' }]);

  const send = useCallback((payload: Record<string, unknown>) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify({ ...payload, roomId: sessionId }));
    return true;
  }, [sessionId]);

  const closePeer = useCallback((peerId: string) => {
    peersRef.current.get(peerId)?.close();
    peersRef.current.delete(peerId);
    remoteStreamsRef.current.delete(peerId);
    pendingIceRef.current.delete(peerId);
    setParticipants(current => current.filter(item => item.id !== peerId));
  }, []);

  const flushIce = useCallback(async (peerId: string, pc: RTCPeerConnection) => {
    if (!pc.remoteDescription) return;
    const queued = pendingIceRef.current.get(peerId) || [];
    pendingIceRef.current.delete(peerId);
    for (const candidate of queued) {
      try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); }
      catch (error) { console.warn('ICE candidate ignoré:', error); }
    }
  }, []);

  const createPeer = useCallback((peer: { id: string; name: string }) => {
    const existing = peersRef.current.get(peer.id);
    if (existing) return existing;
    const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
    peersRef.current.set(peer.id, pc);
    streamRef.current?.getTracks().forEach(track => pc.addTrack(track, streamRef.current!));
    pc.onicecandidate = event => {
      if (event.candidate) send({ type: 'ROOM_ICE', targetUserId: peer.id, candidate: event.candidate.toJSON() });
    };
    pc.ontrack = event => {
      const stream = event.streams[0];
      if (!stream) return;
      remoteStreamsRef.current.set(peer.id, stream);
      setParticipants(current => {
        const next = current.filter(item => item.id !== peer.id);
        return [...next, { ...peer, stream }];
      });
    };
    pc.onconnectionstatechange = () => {
      if (['failed', 'closed', 'disconnected'].includes(pc.connectionState)) {
        if (pc.connectionState !== 'disconnected') closePeer(peer.id);
      }
    };
    setParticipants(current => current.some(item => item.id === peer.id) ? current : [...current, peer]);
    return pc;
  }, [closePeer, send]);

  const initiatePeer = useCallback(async (peer: { id: string; name: string }) => {
    try {
      const pc = createPeer(peer);
      if (pc.signalingState !== 'stable') return;
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (!send({ type: 'ROOM_OFFER', targetUserId: peer.id, sdp: pc.localDescription })) {
        throw new Error('Connexion de signalisation interrompue.');
      }
    } catch (error) {
      console.error('Impossible de démarrer la connexion avec un participant:', error);
      closePeer(peer.id);
    }
  }, [closePeer, createPeer, send]);

  const leaveRoom = useCallback((notify = true) => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    if (notify) send({ type: 'ROOM_LEAVE' });
    socketRef.current?.close();
    socketRef.current = null;
    peersRef.current.forEach(pc => pc.close());
    peersRef.current.clear();
    remoteStreamsRef.current.clear();
    pendingIceRef.current.clear();
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    setLocalStream(null);
    setParticipants([]);
    setConnected(false);
  }, [send]);

  useEffect(() => {
    let cancelled = false;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    const start = async () => {
      leavingRef.current = false;
      if (!user?.id) return;
      const currentUserId = user.id;
      try {
        const response = await fetch('/api/webrtc/ice-servers', { credentials: 'include' });
        if (response.ok) {
          const data = await response.json();
          if (Array.isArray(data?.iceServers) && data.iceServers.length) iceServersRef.current = data.iceServers;
        }
      } catch { /* STUN fallback remains available. */ }

      let media: MediaStream | null = null;
      try {
        media = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      } catch {
        try {
          media = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          setVideoOff(true);
          setStatusMessage(tRef.current('vc_camera_audio_only'));
        } catch {
          try {
            media = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
            setMuted(true);
            setStatusMessage(tRef.current('vc_video_only'));
          } catch {
            setStatusMessage(tRef.current('vc_media_permission'));
            return;
          }
        }
      }
      if (!media) return;
      if (cancelled) {
        media.getTracks().forEach(track => track.stop());
        return;
      }
      streamRef.current = media;
      setLocalStream(media);

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(protocol + '//' + window.location.host + '/ws/signaling');
      socketRef.current = socket;
      socket.onopen = () => {
        if (cancelled) return;
        setStatusMessage(tRef.current('vc_connecting'));
        send({ type: 'ROOM_JOIN' });
        heartbeat = setInterval(() => send({ type: 'ROOM_HEARTBEAT' }), 25_000);
      };
      socket.onmessage = async event => {
        try {
          const message = JSON.parse(event.data);
          if (message.roomId !== sessionId) return;
          if (message.type === 'ROOM_JOINED') {
            if (!attendanceRecordedRef.current) {
              try {
                const joinPromise = apiFetch(`/courses/${encodeURIComponent(courseId)}/virtual-sessions/${encodeURIComponent(sessionId)}/join`, { method: 'POST' });
                attendanceJoinPromiseRef.current = joinPromise;
                await joinPromise;
                attendanceRecordedRef.current = true;
                attendanceJoinPromiseRef.current = null;
              } catch (error: any) {
                attendanceJoinPromiseRef.current = null;
                setStatusMessage(error?.message || tRef.current('vc_access_denied'));
                leaveRoom(false);
                onLeave();
                return;
              }
            }
            setConnected(true);
            setStatusMessage(tRef.current('vc_connected'));
            const peers = Array.isArray(message.participants) ? message.participants : [];
            for (const peer of peers) {
              if (typeof peer.id === 'string' && peer.id !== currentUserId && currentUserId < peer.id) {
                await initiatePeer({ id: peer.id, name: peer.name || tRef.current('vc_participant') });
              } else if (typeof peer.id === 'string' && peer.id !== currentUserId) {
                setParticipants(current => current.some(item => item.id === peer.id) ? current : [...current, { id: peer.id, name: peer.name || tRef.current('vc_participant') }]);
              }
            }
          } else if (message.type === 'ROOM_PEER_JOINED' && message.participant?.id && message.participant.id !== currentUserId) {
            const peer = { id: message.participant.id, name: message.participant.name || tRef.current('vc_participant') };
            if (currentUserId < peer.id) await initiatePeer(peer);
            else setParticipants(current => current.some(item => item.id === peer.id) ? current : [...current, peer]);
          } else if (message.type === 'ROOM_OFFER' && message.fromUserId && message.sdp) {
            const peer = participants.find(item => item.id === message.fromUserId) || { id: message.fromUserId, name: tRef.current('vc_participant') };
            const pc = createPeer(peer);
            await pc.setRemoteDescription(new RTCSessionDescription(message.sdp));
            await flushIce(peer.id, pc);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            send({ type: 'ROOM_ANSWER', targetUserId: peer.id, sdp: pc.localDescription });
          } else if (message.type === 'ROOM_ANSWER' && message.fromUserId && message.sdp) {
            const pc = peersRef.current.get(message.fromUserId);
            if (pc) {
              await pc.setRemoteDescription(new RTCSessionDescription(message.sdp));
              await flushIce(message.fromUserId, pc);
            }
          } else if (message.type === 'ROOM_ICE' && message.fromUserId && message.candidate) {
            const pc = peersRef.current.get(message.fromUserId);
            if (pc?.remoteDescription) await pc.addIceCandidate(new RTCIceCandidate(message.candidate));
            else {
              const queued = pendingIceRef.current.get(message.fromUserId) || [];
              queued.push(message.candidate);
              pendingIceRef.current.set(message.fromUserId, queued);
            }
          } else if (message.type === 'ROOM_PEER_LEFT') {
            closePeer(message.userId);
          } else if (message.type === 'ROOM_FULL') {
            setStatusMessage(tRef.current('vc_room_full'));
            leaveRoom(false);
            onLeave();
          } else if (message.type === 'ROOM_ERROR') {
            setStatusMessage(message.code === 'ROOM_BUSY' ? tRef.current('vc_room_busy') : tRef.current('vc_session_unavailable'));
            leaveRoom(false);
            onLeave();
          }
        } catch (error) {
          console.error('Erreur de signalisation de la classe virtuelle:', error);
        }
      };
      socket.onerror = () => setStatusMessage(tRef.current('vc_network_unstable'));
      socket.onclose = () => {
        if (!cancelled && !leavingRef.current) {
          setStatusMessage(tRef.current('vc_network_error'));
          leaveRoom(false);
        }
        setConnected(false);
      };
    };

    void start();
    return () => {
      cancelled = true;
      if (heartbeat) clearInterval(heartbeat);
      leaveRoom(true);
      const pendingJoin = attendanceJoinPromiseRef.current;
      if (pendingJoin) {
        void pendingJoin.then(() => apiFetch(`/courses/${encodeURIComponent(courseId)}/virtual-sessions/${encodeURIComponent(sessionId)}/leave`, { method: 'POST' })).catch(() => undefined);
      } else if (attendanceRecordedRef.current) {
        void apiFetch(`/courses/${encodeURIComponent(courseId)}/virtual-sessions/${encodeURIComponent(sessionId)}/leave`, { method: 'POST' }).catch(() => undefined);
      }
    };
  }, [closePeer, createPeer, flushIce, initiatePeer, leaveRoom, courseId, sessionId, user?.id, send]);

  const toggleMute = () => {
    const track = streamRef.current?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setMuted(!track.enabled);
  };
  const toggleVideo = () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setVideoOff(!track.enabled);
  };

  return (
    <section className="mt-3 rounded-xl border border-[#263A31] bg-[#101614] p-3 text-white" aria-label={t('vc_room')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><p className="text-xs font-bold">{sessionTitle}</p><p className="mt-1 flex items-center gap-1 text-[11px] text-[#B8C8BE]">{connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}{statusMessage}</p></div>
        <span className="inline-flex items-center gap-1 text-[11px] text-[#D8E5DC]"><Users className="h-3 w-3" />{participants.length + (localStream ? 1 : 0)} / 6 {t('vc_participants')}</span>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {localStream && (localStream.getVideoTracks().length
          ? <VideoTile stream={localStream} label={t('vc_you')} muted />
          : <AudioTile stream={localStream} label={t('vc_you')} muted />)}
        {participants.map(participant => participant.stream
          ? (participant.stream.getVideoTracks().length
            ? <VideoTile key={participant.id} stream={participant.stream} label={participant.name} />
            : <AudioTile key={participant.id} stream={participant.stream} label={participant.name} />)
          : <div key={participant.id} className="flex min-h-36 items-center justify-center rounded-lg bg-[#1C2822] text-sm text-[#D8E5DC]">{participant.name} · {t('vc_peer_connecting')}</div>)}
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={toggleMute} disabled={!localStream?.getAudioTracks().length} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#40564A] px-3 py-2.5 text-sm font-semibold disabled:opacity-40">{muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}{muted ? t('vc_unmute') : t('vc_mute')}</button>
        <button type="button" onClick={toggleVideo} disabled={!localStream?.getVideoTracks().length} className="inline-flex items-center gap-2 rounded-lg border border-[#40564A] px-3 py-2 text-xs font-semibold disabled:opacity-40">{videoOff ? <VideoOff className="h-4 w-4" /> : <Video className="h-4 w-4" />}{videoOff ? t('vc_camera_on') : t('vc_camera_off')}</button>
        <button type="button" onClick={() => { leaveRoom(true); onLeave(); }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#A52A2A] px-3 py-2.5 text-sm font-bold"><PhoneOff className="h-4 w-4" />{t('vc_leave')}</button>
      </div>
      <p className="mt-2 text-center text-[10px] text-[#9FB0A5]">{t('vc_direct_note')}</p>
    </section>
  );
};
