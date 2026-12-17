import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { del, get, post as apiPost, put } from '../lib/api';
import type { Post } from '../lib/types';
import { useCl } from '../context';
import { formatCount, useT } from '../i18n';
import { Icon } from '../ui/Icon';
import { Avatar, MenuItem, Sheet, Spinner, Verified, errorMessage } from '../ui/kit';
import { CommentsSheet } from './Comments';

export function postLink(id: string) { return `${window.location.origin}/campuslink/p/${id}`; }

async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove(); return ok;
  }
}

function isCellular(): boolean {
  const c = (navigator as any).connection;
  return Boolean(c && (c.type === 'cellular' || c.saveData));
}

export interface SlideProps {
  post: Post;
  active: boolean;
  near: boolean;          // diapositive adjacente: autorisée à précharger
  muted: boolean;
  setMuted: (m: boolean) => void;
  onRemove?: (id: string) => void;
  onChange?: (p: Post) => void;
}

/** Une publication plein écran dans le fil vertical. Une seule vidéo est lue à la fois (celle qui est active). */
export function PostSlide({ post, active, near, muted, setMuted, onRemove, onChange }: SlideProps) {
  const { t, lang } = useT();
  const nav = useNavigate();
  const { settings, toast } = useCl();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'playing' | 'paused' | 'error'>('idle');
  const [progress, setProgress] = useState(0);
  const [userStarted, setUserStarted] = useState(false);
  const [captionsOn, setCaptionsOn] = useState<boolean>(Boolean(settings.captionsDefault));
  const [sheet, setSheet] = useState<null | 'comments' | 'menu' | 'share' | 'why'>(null);
  const [p, setP] = useState(post);
  const watch = useRef({ ms: 0, last: 0, max: 0, completed: false });
  const pressTimer = useRef<number | null>(null);

  useEffect(() => setP(post), [post]);
  const update = (next: Post) => { setP(next); onChange?.(next); };

  const dataSaver = Boolean(settings.dataSaver);
  const autoplayAllowed = settings.autoplay !== false && !dataSaver && !(isCellular() && settings.autoplayCellular === false);
  const shouldPlay = active && p.kind === 'VIDEO' && (autoplayAllowed || userStarted);
  const preload = active ? (dataSaver && !userStarted ? 'none' : 'auto') : near && settings.preloadNext !== false && !dataSaver ? 'metadata' : 'none';
  const loadSrc = p.kind === 'VIDEO' && (active || (near && !dataSaver));

  // Envoie les signaux de visionnage quand la vidéo quitte l'écran.
  const flushWatch = useCallback(() => {
    const w = watch.current;
    if (w.ms < 300) return;
    const body = { watchMs: Math.round(w.ms), percent: Math.round(w.max), completed: w.completed };
    w.ms = 0; w.max = 0; w.completed = false;
    apiPost(`/posts/${p.id}/view`, body).catch(() => {});
  }, [p.id]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (shouldPlay) {
      v.muted = muted;
      setState('loading');
      v.play().then(() => setState('playing')).catch(() => {
        // Lecture automatique refusée par le navigateur: on retente en muet.
        v.muted = true; setMuted(true);
        v.play().then(() => setState('playing')).catch(() => setState('paused'));
      });
    } else {
      v.pause();
      if (!active) { flushWatch(); try { v.currentTime = 0; } catch { /* noop */ } setUserStarted(false); setState('idle'); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldPlay, active]);

  useEffect(() => { if (videoRef.current) videoRef.current.muted = muted; }, [muted]);
  useEffect(() => () => flushWatch(), [flushWatch]);

  // Publications image/texte: on compte une vue après 1,5 s à l'écran.
  useEffect(() => {
    if (!active || p.kind === 'VIDEO') return;
    const start = Date.now();
    return () => { const ms = Date.now() - start; if (ms > 1500) apiPost(`/posts/${p.id}/view`, { watchMs: ms, percent: 100, completed: true }).catch(() => {}); };
  }, [active, p.kind, p.id]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const tracks = v.textTracks;
    for (let i = 0; i < tracks.length; i++) tracks[i].mode = captionsOn ? 'showing' : 'hidden';
  }, [captionsOn, loadSrc]);

  const onTime = () => {
    const v = videoRef.current;
    if (!v || !v.duration) return;
    const now = v.currentTime;
    const w = watch.current;
    if (w.last && now > w.last && now - w.last < 1.5) w.ms += (now - w.last) * 1000;
    w.last = now;
    const pct = (now / v.duration) * 100;
    w.max = Math.max(w.max, pct);
    if (pct > 95) w.completed = true;
    setProgress(pct);
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v || p.kind !== 'VIDEO') return;
    if (state === 'playing') { v.pause(); setState('paused'); }
    else { setUserStarted(true); v.play().then(() => setState('playing')).catch(() => setState('error')); }
  };

  const retry = () => { const v = videoRef.current; if (!v) return; setState('loading'); v.load(); setUserStarted(true); v.play().then(() => setState('playing')).catch(() => setState('error')); };

  const like = async () => {
    const liked = !p.viewer.liked;
    const optimistic = { ...p, viewer: { ...p.viewer, liked }, counts: { ...p.counts, likes: p.counts.likes + (liked ? 1 : -1) } };
    update(optimistic);
    try {
      const r = liked ? await put(`/posts/${p.id}/like`) : await del(`/posts/${p.id}/like`);
      update({ ...optimistic, counts: r.counts });
    } catch (err) { update(p); toast(errorMessage(err, t), 'error'); }
  };

  const save = async () => {
    const saved = !p.viewer.saved;
    const optimistic = { ...p, viewer: { ...p.viewer, saved }, counts: { ...p.counts, saves: p.counts.saves + (saved ? 1 : -1) } };
    update(optimistic);
    try {
      const r = saved ? await put(`/posts/${p.id}/save`) : await del(`/posts/${p.id}/save`);
      update({ ...optimistic, counts: r.counts });
      toast(saved ? t('post.saved') : t('post.save'));
    } catch (err) { update(p); toast(errorMessage(err, t), 'error'); }
  };

  const follow = async () => {
    try {
      const r = await apiPost(`/users/${p.author.id}/follow`);
      update({ ...p, viewer: { ...p.viewer, followStatus: r.followStatus } });
    } catch (err) { toast(errorMessage(err, t), 'error'); }
  };

  const startPress = () => { pressTimer.current = window.setTimeout(() => { pressTimer.current = null; setSheet('menu'); }, 550); };
  const endPress = (tap: boolean) => {
    if (pressTimer.current) { window.clearTimeout(pressTimer.current); pressTimer.current = null; if (tap) togglePlay(); }
  };

  const reason = p.reason;
  return (
    <section className="cl-slide" aria-roledescription="publication" aria-label={`${p.author.displayName}${p.title ? ` — ${p.title}` : ''}`}>
      <div
        style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        onPointerDown={startPress} onPointerUp={() => endPress(true)} onPointerLeave={() => endPress(false)} onPointerCancel={() => endPress(false)}
        onContextMenu={(e) => { e.preventDefault(); setSheet('menu'); }}
      >
        {p.kind === 'VIDEO' && p.media && (
          <video
            ref={videoRef}
            src={loadSrc ? p.media.url : undefined}
            poster={p.cover?.url}
            preload={preload}
            playsInline loop muted={muted}
            onTimeUpdate={onTime}
            onWaiting={() => active && setState('loading')}
            onPlaying={() => setState('playing')}
            onError={() => loadSrc && setState('error')}
            aria-label={p.title || t('post.views', { n: p.counts.views })}
          >
            {p.captions && <track kind="subtitles" src={p.captions.url} srcLang={p.language} label={t('feed.captions')} default={captionsOn} />}
          </video>
        )}
        {p.kind === 'IMAGE' && p.media && <img className="cl-media" src={p.media.url} alt={p.title || p.description.slice(0, 120)} />}
        {p.kind === 'TEXT' && (
          <div style={{ padding: '72px 88px 120px 24px', fontSize: 20, fontWeight: 600, whiteSpace: 'pre-wrap', width: '100%' }}>{p.title ? <h2 className="cl-h2" style={{ marginBottom: 12 }}>{p.title}</h2> : null}{p.description}</div>
        )}
      </div>

      {p.kind === 'VIDEO' && active && state === 'loading' && <div className="cl-center-state" style={{ pointerEvents: 'none' }}><div className="cl-spinner" /></div>}
      {p.kind === 'VIDEO' && active && state === 'error' && (
        <div className="cl-center-state" role="alert">
          <Icon name="system/alert" size={36} />
          <p style={{ margin: 0 }}>{t('feed.videoError')}</p>
          <button className="cl-btn cl-btn-secondary" onClick={retry}><Icon name="video/retry" size={20} />{t('app.retry')}</button>
        </div>
      )}
      {p.kind === 'VIDEO' && active && (state === 'paused' || (state === 'idle' && !shouldPlay)) && (
        <button className="cl-center-state" onClick={togglePlay} aria-label={t('feed.play')} style={{ background: 'transparent' }}>
          <span style={{ width: 72, height: 72, borderRadius: '50%', background: '#0009', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="video/play" size={36} /></span>
          {dataSaver && !userStarted && <span className="cl-pill">{t('feed.dataSaverTap')}</span>}
        </button>
      )}

      <div className="cl-overlay-info">
        <button className="cl-row" style={{ gap: 6, minHeight: 32 }} onClick={() => nav(`/campuslink/u/${p.author.handle}`)}>
          <span className="cl-author">@{p.author.handle}</span>{p.author.isVerified && <Verified size={14} />}
        </button>
        {(p.isOfficial || p.community) && (
          <div className="cl-row" style={{ gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
            {p.isOfficial && p.institution && <button className="cl-tag cl-tag-yellow" onClick={() => nav(`/campuslink/institution/${p.institution!.id}`)}><Icon name="education/school" size={14} />{t('feed.official')} · {p.institution.name}</button>}
            {p.community && <button className="cl-tag" onClick={() => nav(`/campuslink/c/${p.community!.slug}`)}><Icon name={p.community.kind === 'CLUB' ? 'education/club' : 'education/community'} size={14} />{p.community.name}</button>}
          </div>
        )}
        {p.kind !== 'TEXT' && (p.title || p.description) && <p>{p.title ? <b>{p.title} </b> : null}{renderRich(p.description, nav)}</p>}
        {reason && (
          <button className="cl-reason" onClick={() => setSheet('why')}>
            <Icon name="system/why" size={16} />{t(`reason.${reason.code}`)}{reason.detail ? ` · ${reason.detail}` : ''}
          </button>
        )}
      </div>

      <div className="cl-actions">
        <div style={{ position: 'relative', marginBottom: 8 }}>
          <button onClick={() => nav(`/campuslink/u/${p.author.handle}`)} aria-label={p.author.displayName} style={{ display: 'block' }}>
            <Avatar url={p.author.avatarUrl} name={p.author.displayName} size={48} />
          </button>
          {p.viewer.followStatus === 'NONE' && (
            <button onClick={follow} aria-label={t('profile.follow')} style={{ position: 'absolute', left: 12, bottom: -10, width: 24, height: 24, borderRadius: 12, background: 'var(--cl-green)', color: '#06110B', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="system/plus" size={16} />
            </button>
          )}
        </div>
        <button className={`cl-action${p.viewer.liked ? ' is-on' : ''}`} onClick={like} aria-pressed={p.viewer.liked} aria-label={p.viewer.liked ? t('post.unlike') : t('post.like')}>
          <Icon name="engagement/like" active={p.viewer.liked} size={32} /><span>{formatCount(p.counts.likes, lang)}</span>
        </button>
        <button className="cl-action" onClick={() => setSheet('comments')} aria-label={t('post.comments')}>
          <Icon name="engagement/comment" size={32} /><span>{p.allowComments ? formatCount(p.counts.comments, lang) : '—'}</span>
        </button>
        <button className={`cl-action${p.viewer.saved ? ' is-saved' : ''}`} onClick={save} aria-pressed={p.viewer.saved} aria-label={p.viewer.saved ? t('post.saved') : t('post.save')}>
          <Icon name="engagement/save" active={p.viewer.saved} size={32} /><span>{formatCount(p.counts.saves, lang)}</span>
        </button>
        <button className="cl-action" onClick={() => setSheet('share')} aria-label={t('post.share')} disabled={!p.allowShares}>
          <Icon name="engagement/share" size={32} /><span>{formatCount(p.counts.shares, lang)}</span>
        </button>
        {p.kind === 'VIDEO' && (
          <button className="cl-action" onClick={() => setMuted(!muted)} aria-label={muted ? t('feed.unmute') : t('feed.mute')} aria-pressed={!muted}>
            <Icon name={muted ? 'video/volume-off' : 'video/volume'} size={28} />
          </button>
        )}
        {p.captions && (
          <button className="cl-action" onClick={() => setCaptionsOn(!captionsOn)} aria-pressed={captionsOn} aria-label={t('feed.captions')}>
            <Icon name={captionsOn ? 'video/captions' : 'video/captions-off'} size={28} />
          </button>
        )}
        <button className="cl-action" onClick={() => setSheet('menu')} aria-label={t('app.more')}>
          <Icon name="navigation/more" size={28} />
        </button>
      </div>

      {p.kind === 'VIDEO' && <div className="cl-progress" aria-hidden><div style={{ width: `${progress}%` }} /></div>}

      {sheet === 'comments' && <CommentsSheet post={p} onClose={() => setSheet(null)} onCount={(n) => update({ ...p, counts: { ...p.counts, comments: n } })} />}
      {sheet === 'menu' && <PostMenu post={p} onClose={() => setSheet(null)} onRemove={onRemove} onSave={save} onWhy={() => setSheet('why')} />}
      {sheet === 'share' && <ShareSheet post={p} onClose={() => setSheet(null)} onShared={(counts) => update({ ...p, counts })} />}
      {sheet === 'why' && <WhySheet post={p} onClose={() => setSheet(null)} />}
    </section>
  );
}

/** Rend #hashtags et @mentions cliquables, sans HTML injecté. */
export function renderRich(text: string, nav: (to: string) => void): React.ReactNode {
  if (!text) return null;
  const parts = text.split(/([#@][\p{L}\p{N}_]{2,40})/gu);
  return parts.map((part, i) => {
    if (/^#[\p{L}\p{N}_]{2,40}$/u.test(part)) return <a key={i} href={`/campuslink/tag/${encodeURIComponent(part.slice(1).toLowerCase())}`} onClick={(e) => { e.preventDefault(); e.stopPropagation(); nav(`/campuslink/tag/${encodeURIComponent(part.slice(1).toLowerCase())}`); }} style={{ fontWeight: 600 }}>{part}</a>;
    if (/^@[\p{L}\p{N}_]{2,40}$/u.test(part)) return <a key={i} href={`/campuslink/u/${part.slice(1)}`} onClick={(e) => { e.preventDefault(); e.stopPropagation(); nav(`/campuslink/u/${part.slice(1)}`); }} style={{ fontWeight: 600 }}>{part}</a>;
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

export function PostMenu({ post: p, onClose, onRemove, onSave, onWhy }: { post: Post; onClose: () => void; onRemove?: (id: string) => void; onSave: () => void; onWhy?: () => void }) {
  const { t } = useT();
  const { toast, openReport } = useCl();
  const nav = useNavigate();
  const feedback = async (kind: 'NOT_INTERESTED' | 'HIDDEN') => {
    try {
      await apiPost(`/posts/${p.id}/feedback`, { kind });
      toast(kind === 'HIDDEN' ? t('feed.hidden') : t('feed.notInterested'));
      onRemove?.(p.id); onClose();
    } catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  const hideCreator = async () => {
    try { await apiPost(`/users/${p.author.id}/hide`); toast(t('feed.hidden')); onRemove?.(p.id); onClose(); }
    catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  const remove = async () => {
    if (!window.confirm(t('post.deleteConfirm'))) return;
    try { await del(`/posts/${p.id}`); toast(t('post.deleted')); onRemove?.(p.id); onClose(); if (!onRemove) nav(-1); }
    catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  const copy = async () => { await copyText(postLink(p.id)); toast(t('post.linkCopied')); onClose(); };
  return (
    <Sheet title={t('app.more')} onClose={onClose}>
      {!p.viewer.isOwner && <MenuItem icon="engagement/not-interested" label={t('post.notInterested')} onClick={() => feedback('NOT_INTERESTED')} />}
      <MenuItem icon="moderation/flag" label={t('post.report')} onClick={() => { onClose(); openReport({ targetType: 'POST', targetId: p.id }); }} disabled={p.viewer.isOwner} />
      <MenuItem icon="engagement/link" label={t('post.copyLink')} onClick={copy} />
      <MenuItem icon="engagement/save" label={p.viewer.saved ? t('post.saved') : t('post.save')} onClick={() => { onSave(); onClose(); }} />
      {!p.viewer.isOwner && <MenuItem icon="engagement/eye-hide" label={t('post.hide')} onClick={() => feedback('HIDDEN')} />}
      {!p.viewer.isOwner && <MenuItem icon="security/eye-off" label={t('post.hideCreator')} onClick={hideCreator} />}
      {p.reason && onWhy && <MenuItem icon="system/why" label={t('feed.why')} onClick={onWhy} />}
      {p.viewer.isOwner && <MenuItem icon="system/trash" label={t('post.delete')} onClick={remove} danger />}
    </Sheet>
  );
}

export function ShareSheet({ post: p, onClose, onShared }: { post: Post; onClose: () => void; onShared: (counts: Post['counts']) => void }) {
  const { t } = useT();
  const { toast } = useCl();
  const nav = useNavigate();
  const record = async () => {
    try { const r = await apiPost(`/posts/${p.id}/share`); onShared(r.counts); return true; }
    catch (err) { toast(errorMessage(err, t), 'error'); return false; }
  };
  if (!p.allowShares) return <Sheet title={t('post.share')} onClose={onClose}><p className="cl-muted">{t('post.sharesDisabled')}</p></Sheet>;
  return (
    <Sheet title={t('post.sharedTo')} onClose={onClose}>
      <MenuItem icon="messaging/send" label={t('post.shareMessage')} onClick={async () => { if (await record()) { onClose(); nav(`/campuslink/inbox/new?draft=${encodeURIComponent(postLink(p.id))}`); } }} />
      <MenuItem icon="engagement/link" label={t('post.copyLink')} onClick={async () => { if (await record()) { await copyText(postLink(p.id)); toast(t('post.linkCopied')); onClose(); } }} />
      {typeof navigator.share === 'function' && (
        <MenuItem icon="engagement/share" label={t('post.shareSystem')} onClick={async () => {
          if (!(await record())) return;
          try { await navigator.share({ title: p.title || 'CampusLink', url: postLink(p.id) }); } catch { /* annulé */ }
          onClose();
        }} />
      )}
      <p className="cl-hint" style={{ marginTop: 8 }}>{t('post.linkCopied')}</p>
    </Sheet>
  );
}

export function WhySheet({ post: p, onClose }: { post: Post; onClose: () => void }) {
  const { t, lang } = useT();
  const { toast } = useCl();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<any>(null);
  useEffect(() => { get(`/posts/${p.id}/why`).then(setData).catch(setError); }, [p.id]);
  const reset = async () => {
    if (!window.confirm(t('settings.resetRecoConfirm'))) return;
    try { await apiPost('/me/recommendations/reset'); toast(t('settings.resetRecoDone')); onClose(); } catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  return (
    <Sheet title={t('why.title')} onClose={onClose}>
      {error ? <p className="cl-danger-text">{errorMessage(error, t)}</p> : !data ? <Spinner /> : (
        <div className="cl-col">
          <p style={{ margin: 0, fontSize: 16 }}><b>{t(`reason.${data.reason.code}`)}</b>{data.reason.detail ? ` · ${data.reason.detail}` : ''}</p>
          {data.signals.length > 0 && (
            <div>
              <h3 className="cl-section-title">{t('why.signals')}</h3>
              <ul style={{ margin: 0, paddingLeft: 18 }}>{data.signals.map((s: string) => <li key={s}>{t(`reason.${s}`)}</li>)}</ul>
            </div>
          )}
          <p className="cl-small" style={{ margin: 0 }}>{t(`cat.${data.category}`)}{data.resetAt ? ` · ${t('settings.lastReset', { date: new Date(data.resetAt).toLocaleDateString(lang === 'ht' ? 'fr-HT' : lang) })}` : ''}</p>
          <p className="cl-small" style={{ margin: 0 }}>{t('why.manage')}</p>
          <button className="cl-btn cl-btn-secondary" onClick={reset}><Icon name="system/refresh" size={20} />{t('why.reset')}</button>
        </div>
      )}
    </Sheet>
  );
}
