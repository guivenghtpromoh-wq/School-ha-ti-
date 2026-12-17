import { useEffect, useMemo, useRef, useState } from 'react';
import { useT, formatDuration } from '../../i18n';
import { Icon } from '../../ui/Icon';
import { Tabs } from '../../ui/kit';
import {
  CropMode, EditSpec, MAX_DURATION_MS, buildVtt, canRender, captureFrame, defaultSpec, needsRender, renderVideo, uid,
} from '../../lib/media';

export interface SourceVideo { blob: Blob; url: string; duration: number; width: number; height: number }
export interface EditResult { blob: Blob; width: number; height: number; durationMs: number; cover: Blob | null; captions: Blob | null; spec: EditSpec; rendered: boolean }

type Tool = 'trim' | 'text' | 'captions' | 'audio' | 'cover' | 'crop';

const RATIO: Record<CropMode, string | undefined> = { original: undefined, '9:16': '9 / 16', '1:1': '1 / 1', '4:5': '4 / 5' };

export function Editor({ source, onNext, onCancel }: { source: SourceVideo; onNext: (r: EditResult) => void; onCancel: () => void }) {
  const { t } = useT();
  const [spec, setSpec] = useState<EditSpec>(() => defaultSpec(source.duration));
  const [tool, setTool] = useState<Tool>('trim');
  const [music, setMusic] = useState<File | null>(null);
  const [musicUrl, setMusicUrl] = useState('');
  const [rendering, setRendering] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [current, setCurrent] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const musicRef = useRef<HTMLAudioElement>(null);
  const cancelRef = useRef({ cancelled: false });
  const supported = useMemo(() => canRender(), []);

  const set = (patch: Partial<EditSpec>) => setSpec((s) => ({ ...s, ...patch }));
  const length = Math.max(0, spec.trimEnd - spec.trimStart);
  const tooLong = length * 1000 > MAX_DURATION_MS + 500;
  const willRender = needsRender(spec, source.duration, Boolean(music));

  useEffect(() => { if (!music) { setMusicUrl(''); return; } const u = URL.createObjectURL(music); setMusicUrl(u); return () => URL.revokeObjectURL(u); }, [music]);

  // Aperçu en boucle sur la zone coupée, avec volumes appliqués.
  useEffect(() => {
    const v = videoRef.current; if (!v) return;
    v.volume = spec.originalVolume;
    if (musicRef.current) musicRef.current.volume = spec.musicVolume;
  }, [spec.originalVolume, spec.musicVolume, musicUrl]);
  const onTime = () => {
    const v = videoRef.current; if (!v) return;
    if (v.currentTime < spec.trimStart - 0.1 || v.currentTime > spec.trimEnd) { v.currentTime = spec.trimStart; if (musicRef.current) musicRef.current.currentTime = 0; }
    setCurrent(v.currentTime - spec.trimStart);
  };
  const seek = (abs: number) => { const v = videoRef.current; if (v) { v.currentTime = abs; } };
  const syncMusic = (play: boolean) => { const m = musicRef.current; if (!m) return; if (play) m.play().catch(() => {}); else m.pause(); };

  const next = async () => {
    setError('');
    if (tooLong) { setError(t('create.tooLong')); return; }
    if (music && !spec.musicRightsAttested) { setTool('audio'); setError(t('editor.musicRights')); return; }
    videoRef.current?.pause(); syncMusic(false);
    try {
      let blob = source.blob; let width = source.width; let height = source.height; let durationMs = Math.round(source.duration * 1000);
      let rendered = false;
      if (willRender && supported) {
        cancelRef.current = { cancelled: false };
        setRendering(0);
        const r = await renderVideo(source.blob, spec, music, setRendering, cancelRef.current);
        blob = r.blob; width = r.width; height = r.height; durationMs = r.durationMs; rendered = true;
      }
      const coverAt = rendered ? spec.coverTime : spec.trimStart + spec.coverTime;
      const cover = await captureFrame(blob, coverAt).catch(() => null);
      const captions = buildVtt(spec.captions);
      setRendering(null);
      onNext({ blob, width, height, durationMs, cover, captions, spec, rendered });
    } catch (err: any) {
      setRendering(null);
      if (err?.message !== 'cancelled') {
        // Keep the original file available; explain that local editing failed instead of showing a generic error.
        const reason = typeof err?.message === 'string' ? err.message : 'unknown';
        console.error('[CampusLink editor] local video processing failed', { reason, name: err?.name });
        setError(t('editor.processingFailed'));
      }
    }
  };

  const activeTexts = spec.texts.filter((x) => x.text.trim() && current >= x.from && current <= x.to);
  const activeCaption = spec.captions.find((c) => c.text.trim() && current >= c.from && current <= c.to);

  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' }}>
      <header className="cl-topbar">
        <button className="cl-iconbtn" aria-label={t('app.back')} onClick={onCancel} disabled={rendering !== null}><Icon name="navigation/back" /></button>
        <h1>{t('editor.title')}</h1>
        <button className="cl-btn cl-btn-primary cl-btn-sm" style={{ marginRight: 8 }} onClick={next} disabled={rendering !== null}>{t('editor.next')}</button>
      </header>

      <div style={{ flex: '1 1 45%', minHeight: 200, background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', position: 'relative' }}>
        <div style={{ position: 'relative', height: '100%', maxWidth: '100%', aspectRatio: RATIO[spec.crop] || `${source.width} / ${source.height}`, overflow: 'hidden' }}>
          <video ref={videoRef} src={source.url} playsInline loop={false} controls={false} onTimeUpdate={onTime}
            onPlay={() => syncMusic(true)} onPause={() => syncMusic(false)}
            onClick={(e) => { const v = e.currentTarget; if (v.paused) v.play().catch(() => {}); else v.pause(); }}
            style={{ width: '100%', height: '100%', objectFit: 'cover' }} aria-label={t('feed.play')} />
          {activeTexts.map((x) => (
            <div key={x.id} style={{ position: 'absolute', left: '7%', right: '7%', textAlign: 'center', fontWeight: 700, fontSize: 'clamp(14px, 4.5vw, 26px)', color: '#fff', WebkitTextStroke: '0.6px #000', textShadow: '0 0 3px #000, 0 0 3px #000', top: x.position === 'top' ? '10%' : x.position === 'middle' ? '45%' : undefined, bottom: x.position === 'bottom' ? '12%' : undefined, pointerEvents: 'none' }}>{x.text}</div>
          ))}
          {activeCaption && <div style={{ position: 'absolute', left: '5%', right: '5%', bottom: '4%', textAlign: 'center', pointerEvents: 'none' }}><span style={{ background: '#000c', color: '#fff', padding: '2px 6px', fontSize: 14 }}>{activeCaption.text}</span></div>}
        </div>
        {musicUrl && <audio ref={musicRef} src={musicUrl} loop />}
        {rendering !== null && (
          <div className="cl-center-state" style={{ background: '#000c' }} role="status" aria-live="polite">
            <div className="cl-spinner" />
            <p style={{ margin: 0 }}>{t('editor.rendering', { p: rendering })}</p>
            <button className="cl-btn cl-btn-ghost cl-btn-sm" onClick={() => { cancelRef.current.cancelled = true; }}>{t('app.cancel')}</button>
          </div>
        )}
      </div>

      <div style={{ flex: '1 1 55%', minHeight: 0, overflowY: 'auto', background: 'var(--cl-bg)' }}>
        <Tabs<Tool> label={t('editor.title')} value={tool} onChange={setTool} items={[
          { id: 'trim', label: t('editor.trim') }, { id: 'text', label: t('editor.text') }, { id: 'captions', label: t('editor.captions') },
          { id: 'audio', label: t('editor.audio') }, { id: 'cover', label: t('editor.cover') }, { id: 'crop', label: t('editor.crop') },
        ]} />
        <div className="cl-page cl-col" style={{ paddingTop: 12 }}>
          {error && <div className="cl-error-box" role="alert">{error}</div>}
          {!supported && willRender && <div className="cl-info-box">{t('editor.renderUnsupported')}</div>}

          {tool === 'trim' && (
            <>
              <p className="cl-small" style={{ margin: 0 }}>{t('editor.duration', { s: formatDuration(length * 1000) })}{tooLong ? ` — ${t('create.tooLong')}` : ''}</p>
              <RangeField label={t('editor.start')} value={spec.trimStart} min={0} max={Math.max(0, spec.trimEnd - 0.5)} onChange={(v) => { set({ trimStart: v, coverTime: 0 }); seek(v); }} />
              <RangeField label={t('editor.end')} value={spec.trimEnd} min={Math.min(source.duration, spec.trimStart + 0.5)} max={source.duration} onChange={(v) => { set({ trimEnd: v }); seek(Math.max(spec.trimStart, v - 1)); }} />
            </>
          )}

          {tool === 'text' && (
            <>
              {spec.texts.map((x, i) => (
                <div key={x.id} className="cl-panel cl-col" style={{ gap: 8 }}>
                  <input aria-label={t('editor.textPlaceholder')} placeholder={t('editor.textPlaceholder')} maxLength={80} value={x.text} onChange={(e) => set({ texts: spec.texts.map((y, j) => (j === i ? { ...y, text: e.target.value } : y)) })} />
                  <div className="cl-chips" role="group" aria-label={t('editor.position')}>
                    {(['top', 'middle', 'bottom'] as const).map((pos) => <button key={pos} className="cl-chip" aria-pressed={x.position === pos} onClick={() => set({ texts: spec.texts.map((y, j) => (j === i ? { ...y, position: pos } : y)) })}>{t(`editor.${pos}`)}</button>)}
                  </div>
                  <TimePair from={x.from} to={x.to} max={length} onChange={(from, to) => set({ texts: spec.texts.map((y, j) => (j === i ? { ...y, from, to } : y)) })} />
                  <button className="cl-btn cl-btn-danger cl-btn-sm" onClick={() => set({ texts: spec.texts.filter((_, j) => j !== i) })}>{t('app.delete')}</button>
                </div>
              ))}
              {spec.texts.length < 5 && <button className="cl-btn cl-btn-secondary" onClick={() => set({ texts: [...spec.texts, { id: uid(), text: '', position: 'bottom', from: 0, to: length }] })}><Icon name="creation/text" size={20} />{t('editor.addText')}</button>}
            </>
          )}

          {tool === 'captions' && (
            <>
              <p className="cl-hint" style={{ margin: 0 }}>{t('editor.captionsHint')}</p>
              {spec.captions.map((c, i) => (
                <div key={c.id} className="cl-panel cl-col" style={{ gap: 8 }}>
                  <input aria-label={t('editor.captionText')} placeholder={t('editor.captionText')} maxLength={200} value={c.text} onChange={(e) => set({ captions: spec.captions.map((y, j) => (j === i ? { ...y, text: e.target.value } : y)) })} />
                  <TimePair from={c.from} to={c.to} max={length} onChange={(from, to) => set({ captions: spec.captions.map((y, j) => (j === i ? { ...y, from, to } : y)) })} />
                  <button className="cl-btn cl-btn-danger cl-btn-sm" onClick={() => set({ captions: spec.captions.filter((_, j) => j !== i) })}>{t('app.delete')}</button>
                </div>
              ))}
              <button className="cl-btn cl-btn-secondary" onClick={() => {
                const last = spec.captions[spec.captions.length - 1];
                const from = last ? Math.min(length, last.to) : Math.max(0, current);
                set({ captions: [...spec.captions, { id: uid(), from, to: Math.min(length, from + 3), text: '' }] });
              }}><Icon name="video/captions" size={20} />{t('editor.addCaption')}</button>
            </>
          )}

          {tool === 'audio' && (
            <>
              <RangeField label={t('editor.originalVolume')} value={spec.originalVolume} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)} %`} onChange={(v) => set({ originalVolume: v })} />
              <div className="cl-info-box">{t('editor.musicNoLibrary')}</div>
              {!music ? (
                <label className="cl-btn cl-btn-secondary" style={{ cursor: 'pointer' }}>
                  <Icon name="creation/music" size={20} />{t('editor.music')}
                  <input type="file" accept="audio/*" className="cl-sr" onChange={(e) => { const f = e.target.files?.[0]; if (f && f.type.startsWith('audio/') && f.size < 30 * 1024 * 1024) setMusic(f); e.target.value = ''; }} />
                </label>
              ) : (
                <div className="cl-panel cl-col" style={{ gap: 8 }}>
                  <div className="cl-row"><Icon name="creation/music" /><span className="cl-grow cl-ellipsis">{music.name}</span></div>
                  <RangeField label={t('editor.musicVolume')} value={spec.musicVolume} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)} %`} onChange={(v) => set({ musicVolume: v })} />
                  <label className="cl-row" style={{ alignItems: 'flex-start', cursor: 'pointer' }}>
                    <input type="checkbox" checked={spec.musicRightsAttested} onChange={(e) => set({ musicRightsAttested: e.target.checked })} style={{ marginTop: 2 }} />
                    <span className="cl-small" style={{ color: 'var(--cl-text)' }}>{t('editor.musicRights')}</span>
                  </label>
                  <button className="cl-btn cl-btn-danger cl-btn-sm" onClick={() => { setMusic(null); set({ musicRightsAttested: false }); }}>{t('editor.removeMusic')}</button>
                </div>
              )}
            </>
          )}

          {tool === 'cover' && (
            <>
              <p className="cl-hint" style={{ margin: 0 }}>{t('editor.coverHint')}</p>
              <RangeField label={t('editor.coverAt', { s: formatDuration(spec.coverTime * 1000) })} value={spec.coverTime} min={0} max={Math.max(0, length - 0.1)} step={0.1} format={(v) => formatDuration(v * 1000)}
                onChange={(v) => { set({ coverTime: v }); videoRef.current?.pause(); seek(spec.trimStart + v); }} />
            </>
          )}

          {tool === 'crop' && (
            <div className="cl-chips" role="group" aria-label={t('editor.crop')} style={{ flexWrap: 'wrap' }}>
              {(['original', '9:16', '1:1', '4:5'] as CropMode[]).map((c) => (
                <button key={c} className="cl-chip" aria-pressed={spec.crop === c} onClick={() => set({ crop: c })}>
                  {c === 'original' ? t('editor.cropOriginal') : c === '9:16' ? t('editor.crop916') : c === '1:1' ? t('editor.crop11') : t('editor.crop45')}
                </button>
              ))}
            </div>
          )}

          <p className="cl-hint" style={{ margin: 0 }}>{willRender ? t('editor.renderHint') : t('editor.noChanges')}</p>
        </div>
      </div>
    </div>
  );
}

function RangeField({ label, value, min, max, step = 0.1, onChange, format }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; format?: (v: number) => string }) {
  const id = `r-${label.replace(/\W+/g, '')}`;
  return (
    <div className="cl-field">
      <div className="cl-row" style={{ justifyContent: 'space-between' }}><label htmlFor={id}>{label}</label><span className="cl-small">{format ? format(value) : formatDuration(value * 1000)}</span></div>
      <input id={id} type="range" min={min} max={max} step={step} value={Math.min(max, Math.max(min, value))} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}

function TimePair({ from, to, max, onChange }: { from: number; to: number; max: number; onChange: (from: number, to: number) => void }) {
  const { t } = useT();
  const clamp = (v: number) => Math.max(0, Math.min(max, Number.isFinite(v) ? v : 0));
  return (
    <div className="cl-row" style={{ gap: 8 }}>
      <div className="cl-field cl-grow"><label>{t('editor.from')}</label><input type="number" inputMode="decimal" min={0} max={max} step={0.1} value={Math.round(from * 10) / 10} onChange={(e) => onChange(clamp(Number(e.target.value)), Math.max(clamp(Number(e.target.value)) + 0.1, to))} /></div>
      <div className="cl-field cl-grow"><label>{t('editor.to')}</label><input type="number" inputMode="decimal" min={0} max={max} step={0.1} value={Math.round(to * 10) / 10} onChange={(e) => onChange(from, Math.max(from + 0.1, clamp(Number(e.target.value))))} /></div>
    </div>
  );
}
