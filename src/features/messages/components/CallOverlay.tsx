import React, { useEffect, useMemo, useRef, useState } from 'react';
import '../theme/messages.css';
import { useCall } from '../../../components/CallModal';
import { useAuth } from '../../../context/AuthContext';
import { apiFetch } from '../../../api/client';
import { Icon } from '../icons/Icon';
import type { IconName } from '../icons/library';
import { Avatar, Sheet } from './primitives';
import { useGroupCall } from './groupCall';
import { useMessagesLocale, type StringKey } from '../i18n/strings';
import { cssVariables } from '../theme/tokens';
import { appendCallLog, formatDuration, type CallLogEntry } from '../lib/callLog';

type Phase = 'idle' | 'incoming' | 'outgoing' | 'active' | 'reconnecting' | 'ended' | 'error';

const CallButton: React.FC<{ icon: IconName; label: string; onClick: () => void; pressed?: boolean; variant?: 'end' | 'accept'; disabled?: boolean; note?: string }> = ({ icon, label, onClick, pressed, variant, disabled, note }) => (
  <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
    <button
      type="button"
      className={`shm-call-btn${variant ? ' shm-call-btn--' + variant : ''}`}
      aria-label={note ? `${label} — ${note}` : label}
      aria-pressed={pressed}
      aria-disabled={disabled || undefined}
      title={note || label}
      onClick={onClick}
      style={disabled ? { opacity: 0.4 } : undefined}
    >
      <Icon name={icon} size={26} strokeWidth={1.8} />
    </button>
    <span className="shm-call-label" aria-hidden>{label}</span>
  </span>
);

/**
 * Full-screen call experience on top of the existing WebRTC CallProvider.
 * States: incoming, outgoing (calling/ringing), active audio, active video, reconnecting, error, ended.
 * Nothing is simulated: every state is derived from the provider's real signaling / peer state.
 */
export const CallOverlay: React.FC = () => {
  const call = useCall();
  const { user } = useAuth();
  const { t } = useMessagesLocale();
  const groupCall = useGroupCall();
  const [addParticipantOpen, setAddParticipantOpen] = useState(false);
  const [contactSearch, setContactSearch] = useState('');
  const [contacts, setContacts] = useState<Array<{ id: string; fullName: string; role: string; avatarUrl?: string | null; publicKeyE2ee?: string | null }>>([]);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [addingParticipant, setAddingParticipant] = useState(false);
  const [ended, setEnded] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [notice, setNotice] = useState<string | null>(null);
  const [speakerOn, setSpeakerOn] = useState(false);
  const remoteVideo = useRef<HTMLVideoElement>(null);
  const remoteAudio = useRef<HTMLAudioElement>(null);
  const localVideo = useRef<HTMLVideoElement>(null);
  const logRef = useRef<Partial<CallLogEntry> & { answered?: boolean; startMs?: number } | null>(null);

  const connected = call.connectionState === 'connected';
  const phase: Phase = call.callError && !call.isInCall ? 'error'
    : call.isReceivingCall && call.incomingCaller ? 'incoming'
    : call.isInCall && (call.connectionState === 'disconnected') ? 'reconnecting'
    : call.isInCall && connected ? 'active'
    : call.isInCall ? 'outgoing'
    : ended ? 'ended' : 'idle';

  const video = call.callType === 'VIDEO';
  const peerName = call.incomingCaller?.name || call.activePeerName || ended || '';

  /* ---- media wiring */
  useEffect(() => {
    if (remoteVideo.current) remoteVideo.current.srcObject = call.remoteStream;
    if (remoteAudio.current) remoteAudio.current.srcObject = call.remoteStream;
  }, [call.remoteStream, phase]);
  useEffect(() => { if (localVideo.current) localVideo.current.srcObject = call.localStream; }, [call.localStream, phase]);

  /* ---- duration timer */
  useEffect(() => {
    if (connected && !startedAt) setStartedAt(Date.now());
    if (!call.isInCall) setStartedAt(null);
  }, [connected, call.isInCall, startedAt]);
  useEffect(() => {
    if (phase !== 'active' && phase !== 'reconnecting') return;
    const i = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(i);
  }, [phase]);

  /* ---- device-local call journal from real events */
  useEffect(() => {
    if (!user) return;
    if (call.isReceivingCall && call.incomingCaller && !logRef.current) {
      logRef.current = { id: crypto.randomUUID(), peerId: call.incomingCaller.id, peerName: call.incomingCaller.name, type: call.incomingCaller.type, direction: 'in', at: new Date().toISOString() };
    }
    if (call.isInCall && !logRef.current && call.activePeerName) {
      logRef.current = { id: crypto.randomUUID(), peerId: call.activePeerId, peerName: call.activePeerName, type: call.callType, direction: 'out', at: new Date().toISOString() };
    }
    if (logRef.current && connected && !logRef.current.answered) { logRef.current.answered = true; logRef.current.startMs = Date.now(); }
    if (logRef.current && !call.isInCall && !call.isReceivingCall) {
      const e = logRef.current; logRef.current = null;
      const outcome: CallLogEntry['outcome'] = e.answered ? 'answered' : call.callError ? 'failed' : e.direction === 'in' ? 'missed' : 'cancelled';
      appendCallLog(user.id, {
        id: e.id!, peerId: e.peerId ?? null, peerName: e.peerName || '', type: e.type || 'AUDIO', direction: e.direction || 'out', at: e.at!,
        outcome, durationSec: e.startMs ? Math.round((Date.now() - e.startMs) / 1000) : 0,
      });
      setEnded(e.peerName || ' ');
      const h = window.setTimeout(() => setEnded(null), 1400);
      return () => window.clearTimeout(h);
    }
  }, [call.isReceivingCall, call.incomingCaller, call.isInCall, connected, call.activePeerName, call.activePeerId, call.callType, call.callError, user]);

  useEffect(() => { if (!notice) return; const h = window.setTimeout(() => setNotice(null), 3500); return () => window.clearTimeout(h); }, [notice]);

  const vars = useMemo(() => cssVariables('dark'), []);
  if (phase === 'idle') return null;

  const searchCallContacts = async () => {
    setContactsLoading(true);
    try {
      const result = await apiFetch<typeof contacts>(`/users/search?q=${encodeURIComponent(contactSearch.trim())}`);
      setContacts(result.filter((person) => person.id !== user?.id && person.id !== call.activePeerId && Boolean(person.publicKeyE2ee)));
    } catch { setNotice(t('actionFailed')); }
    finally { setContactsLoading(false); }
  };

  const convertToGroupCall = async (person: typeof contacts[number]) => {
    if (!call.activePeerId || !call.isInCall || addingParticipant) return;
    setAddingParticipant(true);
    try {
      const created = await apiFetch<{ id: string }>('/conversations/groups', {
        method: 'POST',
        body: JSON.stringify({ name: `Appel · ${peerName}`, description: 'Groupe créé pour ajouter un participant à un appel.', memberIds: [call.activePeerId, person.id] }),
      });
      setAddParticipantOpen(false);
      call.endCall();
      groupCall.start(created.id, call.callType);
    } catch (error: any) {
      setNotice(error?.message || t('actionFailed'));
    } finally { setAddingParticipant(false); }
  };

  const toggleSpeaker = async () => {
    const el = (video ? remoteVideo.current : remoteAudio.current) as (HTMLMediaElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (!el?.setSinkId || !navigator.mediaDevices?.enumerateDevices) { setNotice(t('speakerUnsupported')); return; }
    try {
      const outs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput');
      if (outs.length < 2) { setNotice(t('speakerUnsupported')); return; }
      const next = speakerOn ? 'default' : outs.find((d) => /speaker|haut/i.test(d.label))?.deviceId || outs[1].deviceId;
      await el.setSinkId(next);
      setSpeakerOn(!speakerOn);
    } catch { setNotice(t('speakerUnsupported')); }
  };

  const status = phase === 'incoming' ? t(call.incomingCaller?.type === 'VIDEO' ? 'incomingVideo' : 'incomingAudio')
    : phase === 'outgoing' ? (call.connectionState === 'connecting' ? t('connecting') : t('calling'))
    : phase === 'reconnecting' ? t('reconnecting')
    : phase === 'active' ? formatDuration(startedAt ? Math.floor((now - startedAt) / 1000) : 0)
    : phase === 'ended' ? t('callEnded')
    : t('callErrorTitle');

  const showVideo = video && (phase === 'active' || phase === 'reconnecting' || phase === 'outgoing');

  return (
    <div className="shm-call" style={vars as React.CSSProperties} role="dialog" aria-modal="true" aria-label={`${peerName} — ${status}`}>
      {showVideo && <video ref={remoteVideo} className="shm-call__video-remote" autoPlay playsInline aria-hidden />}
      {!video && <audio ref={remoteAudio} autoPlay />}
      {showVideo && call.localStream && !call.isVideoOff && <video ref={localVideo} className="shm-call__video-local" autoPlay playsInline muted aria-label={t('cameraLabel')} />}

      {(!showVideo || phase !== 'active') && (
        <div className="shm-call__info">
          <span className={phase === 'incoming' || phase === 'outgoing' ? 'shm-call-pulse' : undefined} style={{ borderRadius: '50%', marginBottom: 12 }}>
            <Avatar name={peerName} seed={call.incomingCaller?.id || call.activePeerId || peerName} size={112} />
          </span>
          <h2 className="shm-t-section" style={{ margin: 0 }}>{peerName}</h2>
          <p role="status" aria-live="polite" style={{ margin: 0, fontSize: 15, color: 'rgba(255,255,255,.82)', fontVariantNumeric: 'tabular-nums', display: 'flex', alignItems: 'center', gap: 6 }}>
            {phase === 'reconnecting' && <Icon name="reconnect" size="status" />}
            {status}
          </p>
          <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'rgba(255,255,255,.62)', display: 'flex', alignItems: 'center', gap: 5 }}>
            <Icon name="lock" size="info" />{t('e2eeCall')}
          </p>
        </div>
      )}
      {showVideo && phase === 'active' && (
        <div className="shm-call__info" style={{ alignSelf: 'flex-start', alignItems: 'flex-start', textAlign: 'left', padding: '8px 12px', borderRadius: 16, background: 'rgba(11,20,26,.45)' }}>
          <span style={{ fontWeight: 600 }}>{peerName}</span>
          <span style={{ fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>{status}</span>
        </div>
      )}

      {phase === 'error' && call.callError && (
        <p role="alert" style={{ position: 'relative', zIndex: 2, marginTop: 24, maxWidth: 360, textAlign: 'center', color: 'rgba(255,255,255,.88)' }}>
          {t(`callErr${call.callError}` as StringKey)}
        </p>
      )}
      {notice && (
        <p role="status" style={{ position: 'relative', zIndex: 3, margin: '16px 0 0', maxWidth: 360, padding: '10px 14px', borderRadius: 14, background: 'rgba(32,44,51,.85)', textAlign: 'center', fontSize: 13.5 }}>{notice}</p>
      )}

      {phase === 'incoming' && (
        <div className="shm-call__controls" style={{ gap: 56, background: 'transparent', border: 0, backdropFilter: 'none', WebkitBackdropFilter: 'none' }}>
          <CallButton icon="phoneEnd" label={t('decline')} variant="end" onClick={call.rejectCall} />
          <CallButton icon={call.incomingCaller?.type === 'VIDEO' ? 'videoCall' : 'phone'} label={t('accept')} variant="accept" onClick={() => void call.acceptCall()} />
        </div>
      )}
      {(phase === 'outgoing' || phase === 'active' || phase === 'reconnecting') && (
        <div className="shm-call__controls" role="toolbar" aria-label={t('callsTitle')}>
          <CallButton icon={call.isMuted ? 'micOff' : 'mic'} label={t('muteMic')} pressed={call.isMuted} onClick={call.toggleMute} />
          {video ? (
            <>
              <CallButton icon={call.isVideoOff ? 'videoOff' : 'videoCall'} label={t('cameraLabel')} pressed={call.isVideoOff} onClick={call.toggleVideo} />
              <CallButton icon="flipCamera" label={t('flip')} disabled={!call.localStream?.getVideoTracks().length} onClick={() => { void call.flipCamera().catch(() => setNotice(t('flipDependency'))); }} />
            </>
          ) : (
            <CallButton icon="speaker" label={t('speakerLabel')} pressed={speakerOn} onClick={() => void toggleSpeaker()} />
          )}
          <CallButton icon="addParticipant" label={t('addPerson')} disabled={!call.activePeerId || phase !== 'active'} onClick={() => { setAddParticipantOpen(true); setContacts([]); }} />
          <CallButton icon="phoneEnd" label={t('endCall')} variant="end" onClick={call.endCall} />
        </div>
      )}
      {phase === 'error' && (
        <div className="shm-call__controls" style={{ background: 'transparent', border: 0 }}>
          <CallButton icon="close" label={t('close')} onClick={call.clearCallError} />
        </div>
      )}
      <Sheet open={addParticipantOpen} onClose={() => setAddParticipantOpen(false)} title={t('addPerson')}>
        <p className="shm-t-secondary">L’appel individuel sera converti en appel de groupe. Les deux participants actuels se reconnecteront au nouveau salon.</p>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <input value={contactSearch} onChange={(event) => setContactSearch(event.target.value)} placeholder={t('search')} style={{ flex: 1, minWidth: 0, padding: 10, borderRadius: 10, border: '1px solid var(--shm-border)', background: 'var(--shm-surface)', color: 'var(--shm-text)' }} />
          <button type="button" className="shm-btn shm-btn--primary" onClick={() => void searchCallContacts()} disabled={contactsLoading}>{contactsLoading ? t('loading') : t('search')}</button>
        </div>
        {contacts.map((person) => <button key={person.id} type="button" className="shm-row shm-row--plain" disabled={addingParticipant} onClick={() => void convertToGroupCall(person)}>
          <Avatar name={person.fullName} src={person.avatarUrl || undefined} seed={person.id} size={42} />
          <span className="shm-row__body"><span className="shm-t-name">{person.fullName}</span><span className="shm-t-secondary">{person.role}</span></span>
          <span className="shm-t-secondary">{addingParticipant ? t('loading') : t('add')}</span>
        </button>)}
        {!contacts.length && !contactsLoading && <p className="shm-t-secondary">Recherchez un membre actif disposant d’une clé E2EE.</p>}
      </Sheet>
    </div>
  );
};
