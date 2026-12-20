import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import { Icon } from '../icons/Icon';
import { Avatar, Banner, Cell, DependencyTag, Group, IconButton, RowSkeleton, ScreenHeader, SectionTitle, Sheet, StateView, StatusRing, useScrolled } from '../components/primitives';
import { useToast } from '../components/overlays';
import { Portal } from '../components/portal';
import { useSchoolPosts, type SchoolPost } from './CommunityScreens';
import { useMessagesData } from '../hooks/useMessagesData';
import { usePrefs } from '../hooks/usePrefs';
import { useNav } from '../hooks/useNavigation';
import { useMessagesLocale, type StringKey } from '../i18n/strings';
import { formatListTime } from '../lib/format';

interface Author { id: string; name: string; role: string; avatar?: string; posts: SchoolPost[] }

function groupAuthors(posts: SchoolPost[]): Author[] {
  const map = new Map<string, Author>();
  for (const p of posts) {
    const a = map.get(p.authorId) || { id: p.authorId, name: p.authorName, role: p.authorRole, avatar: p.authorAvatar, posts: [] };
    a.posts.push(p);
    map.set(p.authorId, a);
  }
  for (const a of map.values()) a.posts.sort((x, y) => x.createdAt.localeCompare(y.createdAt));
  return [...map.values()];
}

const SEEN_KEY = (u: string) => `shm:seenPosts:v1:${u}`;
function useSeenPosts(userId?: string) {
  const [seen, setSeen] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(SEEN_KEY(userId || '')) || '[]'); } catch { return []; } });
  const mark = (id: string) => setSeen((s) => {
    if (s.includes(id)) return s;
    const next = [...s, id].slice(-500);
    try { localStorage.setItem(SEEN_KEY(userId || ''), JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  });
  return { seen, mark };
}

/** Only render media from the same origin or https — never javascript:/data: URLs from user content. */
function safeMedia(url?: string | null): string | null {
  if (!url) return null;
  if (url.startsWith('/api/')) return url;
  try { const u = new URL(url); return u.protocol === 'https:' ? u.href : null; } catch { return null; }
}

/* ------------------------------------------------------------------ Actualités et statuts */

export const UpdatesScreen: React.FC = () => {
  const { t, lang } = useMessagesLocale();
  const { user } = useAuth();
  const nav = useNav();
  const toast = useToast();
  const { scrolled, onScroll } = useScrolled(36);
  const { posts, state, reload } = useSchoolPosts();
  const { seen } = useSeenPosts(user?.id);
  const [addOpen, setAddOpen] = useState(false);
  const authors = useMemo(() => groupAuthors(posts), [posts]);
  const fresh = authors.filter((a) => a.posts.some((p) => !seen.includes(p.id)));
  const viewed = authors.filter((a) => a.posts.every((p) => seen.includes(p.id)));
  const name = (user as { fullName?: string } | null)?.fullName || user?.name || '';

  const openViewer = (authorId: string) => {
    sessionStorage.setItem('shm:viewer', authorId);
    nav.push({ name: 'statusViewer' });
  };

  return (
    <div className="shm-screen">
      <ScreenHeader title={t('updatesTitle')} large={t('updatesTitle')} scrolled={scrolled}
        actions={<IconButton icon="camera" label={t('addStatus')} onClick={() => setAddOpen(true)} />} />
      <div className="shm-scroll shm-scroll--nav-pad" onScroll={onScroll} id="shm-main" tabIndex={-1}>
        <SectionTitle action={<DependencyTag />}>{t('statusTitle')}</SectionTitle>
        <div className="shm-status-strip" role="list" aria-label={t('statusTitle')}>
          <button type="button" role="listitem" className="shm-status-item shm-pressable" onClick={() => setAddOpen(true)} aria-label={`${t('myStatus')} — ${t('addStatus')}`}>
            <span style={{ position: 'relative', padding: 3 }}>
              <Avatar name={name} src={user?.avatarUrl} seed={user?.id} size={56} />
              <span style={{ position: 'absolute', right: 0, bottom: 0, width: 22, height: 22, borderRadius: 11, background: 'var(--shm-action-text)', color: '#fff', border: '2px solid var(--shm-surface)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="plus" size={12} strokeWidth={2.6} />
              </span>
            </span>
            <span className="shm-t-time shm-truncate" style={{ maxWidth: 64, color: 'var(--shm-text)' }}>{t('myStatus')}</span>
          </button>
        </div>
        <p className="shm-t-secondary" style={{ margin: '-4px 16px 8px', display: 'flex', gap: 6 }}><Icon name="info" size="info" style={{ marginTop: 2, flex: 'none' }} />{t('statusDependency')}</p>

        <SectionTitle>{t('schoolNews')}</SectionTitle>
        {state === 'loading' && <RowSkeleton count={3} />}
        {state === 'error' && <StateView kind="error" compact action={{ label: t('retry'), onClick: () => void reload() }} />}
        {state === 'forbidden' && <StateView kind="forbidden" compact />}
        {state === 'ready' && !authors.length && <StateView kind="empty" icon="announcement" compact title={t('schoolNewsEmpty')} />}
        {state === 'ready' && authors.length > 0 && (
          <>
            {fresh.length > 0 && <h3 className="shm-t-caption" style={{ padding: '4px 16px', margin: 0 }}>{t('recentUpdates')}</h3>}
            <div role="list">
              {fresh.map((a) => <AuthorRow key={a.id} a={a} seen={seen} onOpen={() => openViewer(a.id)} lang={lang} t={t} />)}
            </div>
            {viewed.length > 0 && <h3 className="shm-t-caption" style={{ padding: '16px 16px 4px', margin: 0 }}>{t('viewedUpdates')}</h3>}
            <div role="list">
              {viewed.map((a) => <AuthorRow key={a.id} a={a} seen={seen} onOpen={() => openViewer(a.id)} lang={lang} t={t} />)}
            </div>
          </>
        )}
        <Group header={t('statusPrivacy')} footer={t('privacyScope')}>
          <Cell icon="privacy" iconBg="#54656F" title={t('statusPrivacy')} trailing={<DependencyTag />} onClick={() => toast(t('statusDependency'), { tone: 'warn' })} />
          <Cell icon="eyeOff" iconBg="#54656F" title={t('mutedUpdates')} value="0" trailing={<DependencyTag />} onClick={() => toast(t('statusDependency'), { tone: 'warn' })} />
        </Group>
      </div>

      <Sheet open={addOpen} onClose={() => setAddOpen(false)} title={t('addStatus')}>
        <Banner kind="warn" icon="info">{t('statusDependency')}</Banner>
        <div className="shm-quick-actions" style={{ gridTemplateColumns: 'repeat(3, 1fr)', paddingTop: 8 }}>
          <button type="button" className="shm-quick-action" disabled><Icon name="photo" size="primary" />{t('addPhoto')}</button>
          <button type="button" className="shm-quick-action" disabled><Icon name="video" size="primary" />{t('addVideo')}</button>
          <button type="button" className="shm-quick-action" disabled><Icon name="text" size="primary" />{t('addText')}</button>
        </div>
      </Sheet>
    </div>
  );
};

const AuthorRow: React.FC<{ a: Author; seen: string[]; onOpen: () => void; lang: 'fr' | 'ht'; t: (k: StringKey) => string }> = ({ a, seen, onOpen, lang, t }) => {
  const last = a.posts[a.posts.length - 1];
  const seenCount = a.posts.filter((p) => seen.includes(p.id)).length;
  return (
    <button type="button" role="listitem" className="shm-row shm-row--plain" onClick={onOpen} aria-label={`${a.name}, ${a.posts.length} ${t('announcements').toLowerCase()}, ${formatListTime(last.createdAt, lang)}`}>
      <StatusRing segments={a.posts.length} seen={seenCount} size={52}>
        <Avatar name={a.name} src={a.avatar} seed={a.id} size={48} />
      </StatusRing>
      <span className="shm-row__body">
        <span className="shm-t-name shm-truncate">{a.name}</span>
        <span className="shm-t-secondary shm-truncate">{a.role ? t(`role${a.role}` as StringKey) + ' · ' : ''}{formatListTime(last.createdAt, lang)}</span>
      </span>
    </button>
  );
};

/* ------------------------------------------------------------------ Visionneuse plein écran */

const DURATION = 6000;

export const StatusViewerScreen: React.FC = () => {
  const { t, lang } = useMessagesLocale();
  const { user } = useAuth();
  const nav = useNav();
  const toast = useToast();
  const data = useMessagesData();
  const { prefs } = usePrefs();
  const { posts, state } = useSchoolPosts();
  const { mark } = useSeenPosts(user?.id);
  const authors = useMemo(() => groupAuthors(posts), [posts]);
  const [ai, setAi] = useState(0);
  const [pi, setPi] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [liked, setLiked] = useState<Record<string, boolean>>({});
  const raf = useRef<number | undefined>(undefined);
  const startedRef = useRef(0);

  useEffect(() => {
    const id = sessionStorage.getItem('shm:viewer');
    const i = authors.findIndex((a) => a.id === id);
    if (i >= 0) setAi(i);
  }, [authors]);

  const author = authors[ai];
  const post = author?.posts[pi];

  const next = () => {
    if (!author) return;
    if (pi < author.posts.length - 1) setPi(pi + 1);
    else if (ai < authors.length - 1) { setAi(ai + 1); setPi(0); }
    else nav.pop();
  };
  const prev = () => {
    if (pi > 0) setPi(pi - 1);
    else if (ai > 0) { setAi(ai - 1); setPi(0); }
  };

  useEffect(() => { if (post) mark(post.id); setProgress(0); startedRef.current = performance.now(); }, [post?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!post || paused || prefs.reduceMotion) return;
    const base = performance.now() - progress * DURATION;
    const tick = (now: number) => {
      const p = Math.min(1, (now - base) / DURATION);
      setProgress(p);
      if (p >= 1) { next(); return; }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => { if (raf.current) cancelAnimationFrame(raf.current); };
  }, [post?.id, paused, prefs.reduceMotion]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') prev();
      else if (e.key === 'Escape') nav.pop();
      else if (e.key === ' ') { e.preventDefault(); setPaused((p) => !p); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const react = async () => {
    if (!post) return;
    try {
      const r = await apiFetch<{ liked: boolean }>(`/social/posts/${encodeURIComponent(post.id)}/react`, { method: 'POST', body: JSON.stringify({ reactionType: 'LIKE' }) });
      setLiked((l) => ({ ...l, [post.id]: r.liked }));
    } catch { toast(t('errorTitle'), { tone: 'warn' }); }
  };
  const reply = async () => {
    if (!author || author.id === user?.id) return;
    try { const c = await data.openDirect(author.id); nav.pop(); window.setTimeout(() => nav.setTab('chats'), 0); window.setTimeout(() => nav.open({ name: 'conversation', id: c.id }), 20); }
    catch { toast(t('errorTitle'), { tone: 'warn' }); }
  };

  const media = safeMedia(post?.mediaUrl);
  return (
    <Portal>
      <div className="shm-viewer" role="dialog" aria-modal="true" aria-label={author ? `${author.name} — ${t('schoolNews')}` : t('schoolNews')}>
        {state === 'loading' && <StateView kind="loading" />}
        {state !== 'loading' && !post && <StateView kind="empty" icon="announcement" title={t('schoolNewsEmpty')} action={{ label: t('close'), onClick: nav.pop }} />}
        {post && author && (
          <>
            <div className="shm-progress" aria-hidden>
              {author.posts.map((p, i) => <span key={p.id}><i style={{ width: `${i < pi ? 100 : i === pi ? (prefs.reduceMotion ? 100 : progress * 100) : 0}%` }} /></span>)}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 8px 8px 12px' }}>
              <Avatar name={author.name} src={author.avatar} seed={author.id} size={38} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span className="shm-t-name shm-truncate" style={{ display: 'block' }}>{author.name}</span>
                <span style={{ fontSize: 12.5, opacity: 0.8 }}>{formatListTime(post.createdAt, lang)}</span>
              </span>
              <button type="button" className="shm-icon-btn" style={{ color: '#fff' }} onClick={() => setPaused((p) => !p)} aria-label={paused ? t('play') : t('pause')}><Icon name={paused ? 'play' : 'pause'} size="primary" /></button>
              <button type="button" className="shm-icon-btn" style={{ color: '#fff' }} onClick={nav.pop} aria-label={t('close')}><Icon name="close" size="primary" /></button>
            </div>
            <div
              style={{ flex: 1, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: media ? '#000' : 'linear-gradient(160deg, #075E54, #0B141A)' }}
              onPointerDown={() => setPaused(true)}
              onPointerUp={() => setPaused(false)}
              onPointerLeave={() => setPaused(false)}
            >
              {media && post.mediaType === 'IMAGE' && <img src={media} alt="" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: 12 }} />}
              <p aria-live="polite" style={{ position: media ? 'absolute' : 'relative', bottom: media ? 24 : undefined, left: 24, right: 24, margin: 0, textAlign: 'center', fontSize: media ? 16 : 24, lineHeight: 1.35, fontWeight: media ? 500 : 600, whiteSpace: 'pre-wrap', textShadow: media ? '0 1px 4px rgba(0,0,0,.8)' : undefined, maxHeight: '70%', overflow: 'auto' }}>{post.content}</p>
              <button type="button" aria-label={t('back')} onClick={prev} style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '30%' }} />
              <button type="button" aria-label={t('next')} onClick={next} style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: '30%' }} />
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '10px 12px calc(12px + env(safe-area-inset-bottom))' }}>
              <button type="button" className="shm-btn" style={{ flex: 1, justifyContent: 'flex-start', background: 'rgba(255,255,255,.12)', color: '#fff', fontWeight: 500 }} onClick={() => void reply()} disabled={author.id === user?.id}>
                <Icon name="reply" size="small" />{t('viewerReply')}
              </button>
              <button type="button" className="shm-icon-btn shm-icon-btn--48" style={{ color: (liked[post.id] ?? post.hasLiked) ? '#E8453C' : '#fff' }} aria-pressed={Boolean(liked[post.id] ?? post.hasLiked)} aria-label={t('actReact')} onClick={() => void react()}>
                <Icon name="heart" size="primary" active={Boolean(liked[post.id] ?? post.hasLiked)} />
              </button>
            </div>
          </>
        )}
      </div>
    </Portal>
  );
};
