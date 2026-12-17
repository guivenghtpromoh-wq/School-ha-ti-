import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { get, post as apiPost, qs } from '../lib/api';
import type { ClEvent, Community, Post } from '../lib/types';
import { useCl } from '../context';
import { useT } from '../i18n';
import { Icon } from '../ui/Icon';
import { Avatar, Empty, ErrorState, Spinner, UserRow, errorMessage } from '../ui/kit';
import { PostGrid } from '../ui/PostGrid';
import { CommunityRow, EventRow } from '../ui/Cards';

const TYPES = ['all', 'posts', 'users', 'institutions', 'communities', 'clubs', 'events', 'hashtags'] as const;
type SType = typeof TYPES[number];

export default function Discover() {
  const { t } = useT();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const category = params.get('category') || '';
  const [input, setInput] = useState(q);
  const [suggest, setSuggest] = useState<any[]>([]);
  const [focus, setFocus] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => setInput(q), [q]);

  useEffect(() => {
    if (timer.current) window.clearTimeout(timer.current);
    const term = input.trim();
    if (term.length < 2 || term === q) { setSuggest([]); return; }
    timer.current = window.setTimeout(() => { get(`/search/suggest${qs({ q: term })}`).then((r) => setSuggest(r.items)).catch(() => setSuggest([])); }, 250);
  }, [input, q]);

  const submit = (value = input) => {
    const v = value.trim();
    const next = new URLSearchParams(params);
    if (v) next.set('q', v); else next.delete('q');
    setParams(next); setSuggest([]);
  };

  const pick = (s: any) => {
    setSuggest([]);
    if (s.type === 'user') nav(`/campuslink/u/${s.value}`);
    else if (s.type === 'institution') nav(`/campuslink/institution/${s.value}`);
    else if (s.type === 'hashtag') nav(`/campuslink/tag/${encodeURIComponent(s.value.slice(1))}`);
  };

  const searching = Boolean(q || category);
  return (
    <div className="cl-page" style={{ paddingTop: 8 }}>
      <form role="search" onSubmit={(e) => { e.preventDefault(); submit(); }} style={{ position: 'relative' }}>
        <div className="cl-row" style={{ gap: 8 }}>
          {searching && <button type="button" className="cl-iconbtn" aria-label={t('app.back')} onClick={() => setParams(new URLSearchParams())}><Icon name="navigation/back" /></button>}
          <div style={{ position: 'relative', flex: 1 }}>
            <span style={{ position: 'absolute', left: 12, top: 12, color: 'var(--cl-text2)' }}><Icon name="search/search" /></span>
            <label htmlFor="cl-search" className="cl-sr">{t('discover.search')}</label>
            <input id="cl-search" type="search" value={input} onChange={(e) => setInput(e.target.value)} onFocus={() => setFocus(true)} onBlur={() => window.setTimeout(() => setFocus(false), 150)}
              placeholder={t('discover.search')} style={{ paddingLeft: 44 }} autoComplete="off" maxLength={80} role="combobox" aria-expanded={focus && suggest.length > 0} aria-controls="cl-suggest" />
          </div>
        </div>
        {focus && suggest.length > 0 && (
          <ul id="cl-suggest" role="listbox" className="cl-panel" style={{ position: 'absolute', left: 0, right: 0, top: 52, zIndex: 10, listStyle: 'none', margin: 0, padding: 4 }}>
            {suggest.map((s, i) => (
              <li key={i} role="option" aria-selected={false}>
                <button type="button" className="cl-item" style={{ minHeight: 52, padding: '4px 8px' }} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s)}>
                  {s.type === 'user' ? <Avatar url={s.avatarUrl} name={s.label} size={32} /> : <Icon name={s.type === 'hashtag' ? 'search/hashtag' : 'education/school'} />}
                  <span className="cl-grow"><span className="cl-ellipsis" style={{ display: 'block' }}>{s.label}</span>{s.sub && <span className="cl-xs">{s.sub}</span>}{s.count ? <span className="cl-xs">{t('discover.posts', { n: s.count })}</span> : null}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </form>
      {searching ? <Results q={q} /> : <Home onCategory={(c) => setParams(new URLSearchParams({ category: c }))} />}
    </div>
  );
}

function Home({ onCategory }: { onCategory: (c: string) => void }) {
  const { t } = useT();
  const nav = useNavigate();
  const { toast } = useCl();
  const [trends, setTrends] = useState<any>(null);
  const [cats, setCats] = useState<{ id: string; count: number }[] | null>(null);
  const [people, setPeople] = useState<any[] | null>(null);
  const [error, setError] = useState<any>(null);
  const load = () => {
    setError(null);
    Promise.all([get('/discover/trends'), get('/discover/categories'), get('/people/suggestions')])
      .then(([tr, c, p]) => { setTrends(tr); setCats(c.items); setPeople(p.items); })
      .catch(setError);
  };
  useEffect(load, []);
  if (error) return <ErrorState error={error} onRetry={load} />;
  if (!trends) return <Spinner />;
  const follow = async (id: string) => {
    try { const r = await apiPost(`/users/${id}/follow`); setPeople((x) => (x || []).map((u) => (u.id === id ? { ...u, followStatus: r.followStatus } : u))); }
    catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  const nothingTrending = !trends.hashtags.length && !trends.posts.length && !trends.communities.length && !trends.events.length;
  return (
    <>
      <div className="cl-row" style={{ gap: 8, marginTop: 12 }}>
        <button className="cl-btn cl-btn-secondary cl-grow" onClick={() => nav('/campuslink/communities')}><Icon name="education/community" size={20} />{t('discover.communitiesLink')}</button>
        <button className="cl-btn cl-btn-secondary cl-grow" onClick={() => nav('/campuslink/events')}><Icon name="education/event" size={20} />{t('discover.eventsLink')}</button>
      </div>

      <section className="cl-section">
        <h2 className="cl-section-title">{t('discover.categories')}</h2>
        {cats && cats.length ? (
          <div className="cl-chips" style={{ flexWrap: 'wrap' }}>
            {cats.map((c) => <button key={c.id} className="cl-chip" onClick={() => onCategory(c.id)}>{t(`cat.${c.id}`)} · {c.count}</button>)}
          </div>
        ) : <p className="cl-small">{t('discover.noCategories')}</p>}
      </section>

      <section className="cl-section">
        <h2 className="cl-section-title"><Icon name="search/trending" size={14} /> {t('discover.trends')}</h2>
        {nothingTrending && <p className="cl-small">{t('discover.noTrends')}</p>}
        {trends.hashtags.length > 0 && (
          <div className="cl-list">
            {trends.hashtags.map((h: any, i: number) => (
              <button key={h.tag} className="cl-item" onClick={() => nav(`/campuslink/tag/${encodeURIComponent(h.tag)}`)}>
                <span className="cl-avatar" style={{ width: 40, height: 40 }}><Icon name="search/hashtag" size={20} /></span>
                <span className="cl-grow"><b>#{h.tag}</b><span className="cl-small" style={{ display: 'block' }}>{t('discover.posts', { n: h.posts })} · {t('discover.creators', { n: h.creators })}</span></span>
                <span className="cl-xs">{i + 1}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {trends.posts.length > 0 && (
        <section className="cl-section">
          <h2 className="cl-section-title">{t('discover.trendingPosts')}</h2>
          <PostGrid items={trends.posts} />
        </section>
      )}
      {people && people.length > 0 && (
        <section className="cl-section">
          <h2 className="cl-section-title">{t('discover.people')}</h2>
          {people.map((u) => (
            <UserRow key={u.id} user={u} onClick={() => nav(`/campuslink/u/${u.handle}`)}
              right={u.followStatus ? <span className="cl-tag">{u.followStatus === 'PENDING' ? t('profile.requested') : t('profile.following')}</span>
                : <button className="cl-btn cl-btn-primary cl-btn-sm" onClick={() => follow(u.id)}>{t('profile.follow')}</button>} />
          ))}
        </section>
      )}
      {trends.communities.length > 0 && (
        <section className="cl-section">
          <h2 className="cl-section-title">{t('discover.activeCommunities')}</h2>
          {trends.communities.map((c: Community) => <CommunityRow key={c.id} c={c} />)}
        </section>
      )}
      {trends.events.length > 0 && (
        <section className="cl-section">
          <h2 className="cl-section-title">{t('discover.upcomingEvents')}</h2>
          {trends.events.map((e: ClEvent) => <EventRow key={e.id} e={e} />)}
        </section>
      )}
    </>
  );
}

function Results({ q }: { q: string }) {
  const { t } = useT();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const type = (params.get('type') as SType) || 'all';
  const category = params.get('category') || '';
  const language = params.get('language') || '';
  const period = params.get('period') || '';
  const sort = params.get('sort') || '';
  const [data, setData] = useState<Record<string, any[]> | null>(null);
  const [error, setError] = useState<any>(null);
  const [cats, setCats] = useState<{ id: string }[]>([]);

  useEffect(() => { get('/discover/categories').then((r) => setCats(r.items)).catch(() => {}); }, []);
  useEffect(() => {
    setData(null); setError(null);
    const ctl = new AbortController();
    get(`/search${qs({ q, type: category && !q ? 'posts' : type, category, language, period, sort })}`, ctl.signal).then((r) => setData(r.results)).catch((e) => { if (e?.name !== 'AbortError') setError(e); });
    return () => ctl.abort();
  }, [q, type, category, language, period, sort]);

  const set = (k: string, v: string) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); setParams(n); };
  const postFilters = type === 'all' || type === 'posts';
  const isTag = q.startsWith('#');
  // Seuls les types réellement interrogeables sont proposés (un hashtag ne cherche que les vidéos et hashtags).
  const types: SType[] = !q ? ['posts'] : isTag ? ['all', 'posts', 'hashtags'] : [...TYPES];

  const sections: { key: string; title: string; render: (items: any[]) => React.ReactNode }[] = [
    { key: 'posts', title: t('discover.type.posts'), render: (items) => <PostGrid items={items as Post[]} /> },
    { key: 'users', title: t('discover.type.users'), render: (items) => items.map((u) => <UserRow key={u.id} user={u} onClick={() => nav(`/campuslink/u/${u.handle}`)} />) },
    { key: 'institutions', title: t('discover.type.institutions'), render: (items) => items.map((i) => (
      <button key={i.id} className="cl-item" onClick={() => nav(`/campuslink/institution/${i.id}`)}>
        <span className="cl-avatar" style={{ width: 44, height: 44 }}>{i.logoUrl ? <img src={i.logoUrl} alt="" /> : <Icon name="education/school" />}</span>
        <span className="cl-grow"><b>{i.name}</b>{i.isVerified && <span className="cl-xs" style={{ display: 'block' }}>{t('inst.verified')}</span>}</span>
      </button>
    )) },
    { key: 'communities', title: t('discover.type.communities'), render: (items) => items.map((c) => <CommunityRow key={c.id} c={c} />) },
    { key: 'clubs', title: t('discover.type.clubs'), render: (items) => items.map((c) => <CommunityRow key={c.id} c={c} />) },
    { key: 'events', title: t('discover.type.events'), render: (items) => items.map((e) => <EventRow key={e.id} e={e} />) },
    { key: 'hashtags', title: t('discover.type.hashtags'), render: (items) => items.map((h) => (
      <button key={h.tag} className="cl-item" onClick={() => nav(`/campuslink/tag/${encodeURIComponent(h.tag)}`)}>
        <span className="cl-avatar" style={{ width: 40, height: 40 }}><Icon name="search/hashtag" size={20} /></span>
        <span className="cl-grow"><b>#{h.tag}</b><span className="cl-small" style={{ display: 'block' }}>{t('discover.posts', { n: h.posts })}</span></span>
        {h.following && <span className="cl-tag cl-tag-green">{t('profile.following')}</span>}
      </button>
    )) },
  ];
  const nonEmpty = data ? sections.filter((s) => (data[s.key] || []).length > 0) : [];

  return (
    <>
      {types.length > 1 && (
        <div className="cl-chips" role="group" aria-label={t('discover.results')}>
          {types.map((ty) => <button key={ty} className="cl-chip" aria-pressed={type === ty} onClick={() => set('type', ty === 'all' ? '' : ty)}>{t(`discover.type.${ty}`)}</button>)}
        </div>
      )}
      {postFilters && (
        <div className="cl-row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
          <select aria-label={t('publish.category')} value={category} onChange={(e) => set('category', e.target.value)} style={{ width: 'auto', minHeight: 40, padding: '6px 10px' }}>
            <option value="">{t('discover.categories')}</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{t(`cat.${c.id}`)}</option>)}
          </select>
          <select aria-label={t('publish.language')} value={language} onChange={(e) => set('language', e.target.value)} style={{ width: 'auto', minHeight: 40, padding: '6px 10px' }}>
            <option value="">{t('discover.filter.anyLang')}</option>
            <option value="fr">{t('lang.fr')}</option><option value="ht">{t('lang.ht')}</option><option value="en">{t('lang.en')}</option>
          </select>
          <select aria-label={t('discover.filter.anyTime')} value={period} onChange={(e) => set('period', e.target.value)} style={{ width: 'auto', minHeight: 40, padding: '6px 10px' }}>
            <option value="">{t('discover.filter.anyTime')}</option><option value="week">{t('discover.filter.week')}</option><option value="month">{t('discover.filter.month')}</option>
          </select>
          <select aria-label={t('discover.filter.relevance')} value={sort} onChange={(e) => set('sort', e.target.value)} style={{ width: 'auto', minHeight: 40, padding: '6px 10px' }}>
            <option value="">{t('discover.filter.relevance')}</option><option value="recent">{t('discover.filter.recent')}</option>
          </select>
        </div>
      )}
      {error ? <ErrorState error={error} /> : !data ? <Spinner /> : nonEmpty.length === 0 ? (
        <Empty icon="search/search" title={t('discover.noResults', { q: q || t(`cat.${category}`) })} />
      ) : nonEmpty.map((s) => (
        <section key={s.key} className="cl-section">
          {type === 'all' && <h2 className="cl-section-title">{s.title}</h2>}
          {s.render(data[s.key])}
          {type === 'all' && data[s.key].length >= 6 && <button className="cl-btn cl-btn-ghost cl-btn-sm" style={{ marginTop: 8 }} onClick={() => set('type', s.key)}>{t('app.loadMore')}</button>}
        </section>
      ))}
    </>
  );
}
