import { useEffect, useRef, useState } from 'react';
import { useT, formatDuration } from '../../i18n';
import { Icon } from '../../ui/Icon';
import { MAX_DURATION_MS, pickRecorderMime } from '../../lib/media';

/** Caméra: les autorisations ne sont demandées qu'après l'explication et l'action explicite de l'utilisateur. */
export function Camera({ onDone, onCancel }: { onDone: (blob: Blob, durationMs: number) => void; onCancel: () => void }) {
  const { t } = useT();
  const [phase, setPhase] = useState<'explain' | 'starting' | 'ready' | 'denied' | 'unsupported'>(
    typeof navigator.mediaDevices?.getUserMedia === 'function' && typeof MediaRecorder !== 'undefined' ? 'explain' : 'unsupported',
  );
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [recState, setRecState] = useState<'idle' | 'recording' | 'paused'>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [torch, setTorch] = useState(false);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<BlobPart[]>([]);
  const clock = useRef<{ acc: number; since: number | null }>({ acc: 0, since: null });

  const stopStream = () => { streamRef.current?.getTracks().forEach((tr) => tr.stop()); streamRef.current = null; };

  const start = async (face = facing) => {
    setPhase('starting');
    stopStream();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: face, width: { ideal: 720 }, height: { ideal: 1280 }, frameRate: { ideal: 30 } },
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      streamRef.current = stream;
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play().catch(() => {}); }
      const track = stream.getVideoTracks()[0];
      const caps: any = track?.getCapabilities?.() || {};
      setTorchAvailable(Boolean(caps.torch)); setTorch(false);
      setPhase('ready');
    } catch (err: any) {
      setPhase(err?.name === 'NotAllowedError' || err?.name === 'SecurityError' ? 'denied' : 'unsupported');
    }
  };

  useEffect(() => () => { recRef.current?.state !== 'inactive' && recRef.current?.stop(); stopStream(); }, []);

  useEffect(() => {
    if (recState !== 'recording') return;
    const id = window.setInterval(() => {
      const c = clock.current;
      const ms = c.acc + (c.since ? Date.now() - c.since : 0);
      setElapsed(ms);
      if (ms >= MAX_DURATION_MS) stop();
    }, 200);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recState]);

  const record = () => {
    if (!streamRef.current) return;
    const mimeType = pickRecorderMime();
    const rec = new MediaRecorder(streamRef.current, mimeType ? { mimeType, videoBitsPerSecond: 2_500_000 } : undefined);
    chunks.current = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
    rec.onstop = () => {
      const c = clock.current;
      const total = c.acc + (c.since ? Date.now() - c.since : 0);
      const blob = new Blob(chunks.current, { type: (rec.mimeType || 'video/webm').split(';')[0] });
      stopStream();
      onDone(blob, Math.min(total, MAX_DURATION_MS));
    };
    rec.start(500);
    recRef.current = rec;
    clock.current = { acc: 0, since: Date.now() };
    setElapsed(0); setRecState('recording');
  };
  const pause = () => {
    const rec = recRef.current; if (!rec) return;
    if (rec.state === 'recording') { rec.pause(); const c = clock.current; c.acc += c.since ? Date.now() - c.since : 0; c.since = null; setRecState('paused'); }
    else if (rec.state === 'paused') { rec.resume(); clock.current.since = Date.now(); setRecState('recording'); }
  };
  const stop = () => { const rec = recRef.current; if (rec && rec.state !== 'inactive') rec.stop(); setRecState('idle'); };

  const flip = () => { const f = facing === 'user' ? 'environment' : 'user'; setFacing(f); start(f); };
  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try { await track.applyConstraints({ advanced: [{ torch: !torch } as any] }); setTorch(!torch); } catch { setTorchAvailable(false); }
  };

  if (phase === 'explain' || phase === 'denied' || phase === 'unsupported') {
    return (
      <div className="cl-page cl-col" style={{ paddingTop: 32 }}>
        <Icon name="creation/camera" size={44} />
        <h2 className="cl-h2">{t('create.permTitle')}</h2>
        {phase === 'explain' && <p className="cl-muted">{t('create.permBody')}</p>}
        {phase === 'denied' && <div className="cl-error-box" role="alert">{t('create.permDenied')}</div>}
        {phase === 'unsupported' && <div className="cl-info-box">{t('create.cameraUnsupported')}</div>}
        {phase !== 'unsupported' && <button className="cl-btn cl-btn-primary" onClick={() => start()}>{t('create.permAllow')}</button>}
        <button className="cl-btn cl-btn-ghost" onClick={onCancel}>{t('app.cancel')}</button>
      </div>
    );
  }

  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', background: '#000' }}>
      <div className="cl-camera">
        <video ref={videoRef} playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover', transform: facing === 'user' ? 'scaleX(-1)' : undefined }} />
        {phase === 'starting' && <div className="cl-center-state"><div className="cl-spinner" /></div>}
        <div style={{ position: 'absolute', top: 8, left: 8, right: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
          <button className="cl-iconbtn" style={{ color: '#fff' }} aria-label={t('app.close')} onClick={() => { stop(); stopStream(); onCancel(); }} disabled={recState !== 'idle'}><Icon name="navigation/close" /></button>
          <span className="cl-grow" />
          <span className="cl-pill" aria-live="polite">{recState !== 'idle' && <span style={{ width: 8, height: 8, borderRadius: 4, background: recState === 'recording' ? 'var(--cl-danger)' : 'var(--cl-warning)' }} />}{formatDuration(elapsed)} / 3:00</span>
        </div>
        <div style={{ position: 'absolute', right: 8, top: 64, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button className="cl-iconbtn" style={{ color: '#fff', background: '#0007' }} onClick={flip} disabled={recState !== 'idle'} aria-label={t('create.flip')}><Icon name="creation/camera-flip" /></button>
          {torchAvailable && <button className="cl-iconbtn" style={{ color: '#fff', background: '#0007' }} onClick={toggleTorch} aria-pressed={torch} aria-label={t('create.torch')}><Icon name={torch ? 'creation/flash' : 'creation/flash-off'} /></button>}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 32, padding: '16px 0 24px' }}>
        <div style={{ width: 48 }}>
          {recState !== 'idle' && <button className="cl-iconbtn" style={{ color: '#fff' }} onClick={pause} aria-label={recState === 'paused' ? t('create.resumeRec') : t('create.pauseRec')}><Icon name={recState === 'paused' ? 'video/play' : 'video/pause'} /></button>}
        </div>
        <button className={`cl-rec${recState !== 'idle' ? ' is-recording' : ''}`} onClick={recState === 'idle' ? record : stop} disabled={phase !== 'ready'} aria-label={recState === 'idle' ? t('create.record') : t('create.stop')}><span /></button>
        <div style={{ width: 48 }} />
      </div>
      <p className="cl-xs" style={{ textAlign: 'center', margin: '0 0 12px' }}>{t('create.maxDuration')}</p>
    </div>
  );
}
