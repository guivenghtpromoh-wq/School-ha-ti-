import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { get, qs } from '../lib/api';
import type { Post } from '../lib/types';
import { useCl } from '../context';
import { useT } from '../i18n';
import { Icon } from '../ui/Icon';
import { Empty, ErrorState } from '../ui/kit';
import { PostSlide } from './PostSlide';

type Tab = 'foryou' | 'following' | 'institutions' | 'community';
const TABS: Tab[] = ['foryou', 'following', 'institutions', 'community'];

export default function Feed() {
  const { t } = useT();
  const nav = useNavigate();
  const { settings } = useCl();
  const [tab, setTab] = useState<Tab>(() => (sessionStorage.getItem('cl_feed_tab') as Tab) || 'foryou');
  const [items, setItems] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<any>(null);
  const [hasMore, setHasMore] = useState(true);
  const [cursor, setCursor] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [muted, setMuted] = useState<boolean>(settings.startMuted !== false);
  const feedRef = useRef<HTMLDivElement>(null);
  const loadingMore = useRef(false);
  const seen = useRef<Set<string>>(new Set());
  const req = useRef(0);

  const load = useCallback(async (reset: boolean) => {
    if (loadingMore.current && !reset) return;
    loadingMore.current = true;
    const my = ++req.current;
    if (reset) { setLoading(true); setError(null); }
    try {
      const exclude = tab === 'foryou' ? Array.from(seen.current).slice(-200).join(',') : undefined;
      const r = await get(`/feed${qs({ tab, limit: 8, cursor: reset ? null : cursor, exclude })}`);
      if (my !== req.current) return;
      const fresh: Post[] = r.items.filter((p: Post) => !seen.current.has(p.id));
      fresh.forEach((p) => seen.current.add(p.id));
      setItems((x) => (reset ? fresh : [...x, ...fresh]));
      setCursor(r.nextCursor || null);
      setHasMore(Boolean(r.hasMore) && fresh.length > 0);
    } catch (err) {
      if (my === req.current) setError(err);
    } finally {
      if (my === req.current) { setLoading(false); loadingMore.current = false; }
    }
  }, [tab, cursor]);

  useEffect(() => {
    sessionStorage.setItem('cl_feed_tab', tab);
    seen.current = new Set();
    setItems([]); setActive(0); setCursor(null); setHasMore(true);
    feedRef.current?.scrollTo({ top: 0 });
    load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  // Détermine la diapositive visible: une seule vidéo active à la fois.
  useEffect(() => {
    const root = feedRef.current;
    if (!root) return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting && e.intersectionRatio >= 0.6) setActive(Number((e.target as HTMLElement).dataset.index));
      }
    }, { root, threshold: [0.6] });
    root.querySelectorAll('[data-index]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [items.length]);

  useEffect(() => { if (hasMore && !loading && items.length > 0 && active >= items.length - 3) load(false); }, [active, items.length, hasMore, loading, load]);

  // Met en pause quand l'onglet du navigateur est masqué.
  const [pageVisible, setPageVisible] = useState(document.visibilityState === 'visible');
  useEffect(() => {
    const on = () => setPageVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'PageDown') { e.preventDefault(); scrollToIndex(active + 1); }
    if (e.key === 'ArrowUp' || e.key === 'PageUp') { e.preventDefault(); scrollToIndex(active - 1); }
  };
  const scrollToIndex = (i: number) => {
    const el = feedRef.current?.querySelector(`[data-index="${Math.max(0, Math.min(items.length, i))}"]`);
    el?.scrollIntoView({ behavior: settings.reduceMotion ? 'auto' : 'smooth' });
  };

  const removeItem = (id: string) => setItems((x) => x.filter((p) => p.id !== id));
  const replaceItem = (p: Post) => setItems((x) => x.map((y) => (y.id === p.id ? p : y)));

  const empty = () => {
    const map: Record<Tab, { icon: string; action?: React.ReactNode }> = {
      foryou: { icon: 'video/play', action: <button className="cl-btn cl-btn-primary" onClick={() => nav('/campuslink/create')}>{t('feed.createFirst')}</button> },
      following: { icon: 'profile/follow', action: <button className="cl-btn cl-btn-primary" onClick={() => nav('/campuslink/discover')}>{t('feed.findPeople')}</button> },
      institutions: { icon: 'education/school' },
      community: { icon: 'education/community', action: <button className="cl-btn cl-btn-primary" onClick={() => nav('/campuslink/communities')}>{t('feed.findCommunities')}</button> },
    };
    return <Empty icon={map[tab].icon} title={t(`feed.empty.${tab}.title`)} body={t(`feed.empty.${tab}.body`)} action={map[tab].action} />;
  };

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div className="cl-feed-tabs" role="tablist" aria-label={t('nav.home')}>
        {TABS.map((id) => <button key={id} role="tab" className="cl-tab" aria-selected={tab === id} onClick={() => setTab(id)}>{t(`feed.${id}`)}</button>)}
        <button className="cl-iconbtn" style={{ position: 'absolute', right: 4, top: 6, color: '#fff' }} aria-label={t('discover.search')} onClick={() => nav('/campuslink/discover')}>
          <Icon name="search/search" />
        </button>
      </div>
      <div className="cl-feed" ref={feedRef} tabIndex={0} onKeyDown={onKey} aria-label={t(`feed.${tab}`)}>
        {loading && items.length === 0 ? (
          <div className="cl-slide"><div className="cl-spinner" /></div>
        ) : error && items.length === 0 ? (
          <div className="cl-slide" style={{ background: 'var(--cl-bg)' }}><ErrorState error={error} onRetry={() => load(true)} /></div>
        ) : items.length === 0 ? (
          <div className="cl-slide" style={{ background: 'var(--cl-bg)' }}>{empty()}</div>
        ) : (
          <>
            {items.map((p, i) => (
              <div key={p.id} data-index={i} style={{ height: '100%' }}>
                <PostSlide post={p} active={pageVisible && i === active} near={Math.abs(i - active) === 1} muted={muted} setMuted={setMuted} onRemove={removeItem} onChange={replaceItem} />
              </div>
            ))}
            <div data-index={items.length} className="cl-slide" style={{ background: 'var(--cl-bg)' }}>
              {hasMore ? <div className="cl-spinner" /> : (
                <Empty icon="system/check" title={t('feed.end')} action={<button className="cl-btn cl-btn-secondary" onClick={() => nav('/campuslink/discover')}>{t('nav.discover')}</button>} />
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
