import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useT, formatCount } from '../i18n';
import { Icon } from '../ui/Icon';
import { Avatar, Empty, ErrorState, MenuItem, Sheet, Spinner, Tabs, Verified, errorMessage } from '../ui/kit';
import { PostGrid } from '../ui/PostGrid';
import { useCl } from '../context';
import { del, get, post } from '../lib/api';
import type { FollowStatus, Post, Profile } from '../lib/types';

type Tab = 'posts' | 'videos' | 'mentions' | 'saved' | 'drafts';

export default function ProfileScreen() {
  const { key = '' } = useParams();
  const { t, lang } = useT();
  const nav = useNavigate();
  const { toast, openReport, reloadMe } = useCl();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<any>(null);
  const [tab, setTab] = useState<Tab>('posts');
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null); setProfile(null);
    try { const r = await get<{ profile: Profile }>(`/users/${encodeURIComponent(key)}`); setProfile(r.profile); } catch (err) { setError(err); }
  }, [key]);
  useEffect(() => { load(); setTab('posts'); }, [load]);

  if (error) return <div className="cl-main"><Header title="" /><ErrorState error={error} onRetry={load} /></div>;
  if (!profile) return <div className="cl-main"><Header title="" /><Spinner /></div>;

  const p = profile;
  const self = p.viewer.isSelf;
  const setFollow = (followStatus: FollowStatus, delta: number) => setProfile({ ...p, viewer: { ...p.viewer, followStatus }, counts: { ...p.counts, followers: p.counts.followers + delta } });

  const follow = async () => {
    setBusy(true);
    try {
      if (p.viewer.followStatus === 'ACCEPTED' || p.viewer.followStatus === 'PENDING') {
        const was = p.viewer.followStatus;
        await del(`/users/${p.id}/follow`); setFollow('NONE', was === 'ACCEPTED' ? -1 : 0);
        if (was === 'ACCEPTED' && p.isPrivate) load();
      } else {
        const r = await post<{ followStatus: FollowStatus }>(`/users/${p.id}/follow`);
        setFollow(r.followStatus, r.followStatus === 'ACCEPTED' ? 1 : 0);
        if (r.followStatus === 'ACCEPTED' && p.viewer.locked) load();
      }
    } catch (err) { toast(errorMessage(err, t), 'error'); } finally { setBusy(false); }
  };
  const message = async () => {
    setBusy(true);
    try { const r = await post<{ id: string }>('/conversations', { userId: p.id }); nav(`/campuslink/inbox/c/${r.id}`); }
    catch (err) { toast(errorMessage(err, t), 'error'); } finally { setBusy(false); }
  };
  const block = async () => {
    setMenu(false);
    if (p.viewer.iBlocked) { await del(`/users/${p.id}/block`).catch(() => {}); load(); return; }
    if (!window.confirm(t('profile.blockConfirm', { name: p.displayName }))) return;
    try { await post(`/users/${p.id}/block`); toast(t('profile.blocked')); load(); reloadMe(); } catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  const hide = async () => {
    setMenu(false);
    try { await post(`/users/${p.id}/hide`); toast(t('profile.hidden')); } catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  const copy = () => {
    setMenu(false);
    navigator.clipboard?.writeText(`${window.location.origin}/campuslink/u/${p.handle}`).then(() => toast(t('post.linkCopied')), () => {});
  };

  const fs = p.viewer.followStatus;
  const followLabel = fs === 'ACCEPTED' ? t('profile.unfollow') : fs === 'PENDING' ? t('profile.cancelRequest') : p.viewer.followsMe ? t('profile.followBack') : t('profile.follow');
  const tabs: { id: Tab; label: string; icon: string }[] = [
    { id: 'posts', label: t('profile.posts'), icon: 'profile/grid' },
    { id: 'videos', label: t('profile.videos'), icon: 'media/video' },
  ];
  if (self) tabs.push(
    { id: 'mentions', label: t('profile.mentions'), icon: 'profile/at' },
    { id: 'saved', label: t('profile.saved'), icon: 'engagement/save' },
    { id: 'drafts', label: t('profile.drafts'), icon: 'creation/draft' },
  );

  return (
    <div className="cl-main">
      <Header title={`@${p.handle}`} right={self ? (
        <button className="cl-iconbtn" aria-label={t('profile.settings')} onClick={() => nav('/campuslink/settings')}><Icon name="profile/settings" /></button>
      ) : (
        <button className="cl-iconbtn" aria-label={t('app.more')} onClick={() => setMenu(true)}><Icon name="navigation/more-vertical" /></button>
      )} />
      <section className="cl-profile-head">
        <div className="cl-profile-identity">
          <Avatar url={p.avatarUrl} name={p.displayName} size={104} />
          <div className="cl-profile-names">
            <h2 className="cl-h2 cl-profile-name">{p.displayName}{p.isVerified && <Verified size={18} />}{p.isPrivate && <Icon name="profile/lock" size={16} label={t('edit.private')} />}</h2>
            <span className="cl-profile-handle">@{p.handle}</span>
          </div>
        </div>
        <div className="cl-profile-stats" role="list">
          <Stat n={p.counts.posts} label={t('profile.posts')} lang={lang} />
          <Stat n={p.counts.followers} label={t('profile.followers')} to={p.viewer.locked ? undefined : `/campuslink/u/${p.handle}/followers`} lang={lang} />
          <Stat n={p.counts.following} label={t('profile.following')} to={p.viewer.locked ? undefined : `/campuslink/u/${p.handle}/following`} lang={lang} />
        </div>
        <div className="cl-profile-tags">
          {p.roleLabel && <span className="cl-tag">{p.roleLabel}</span>}
          {p.institution && (
            <Link to={`/campuslink/institution/${p.institution.id}`} className="cl-tag" style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
              <Icon name="education/school" size={14} />{p.institution.name}{p.institution.isVerified && <Verified size={12} />}
            </Link>
          )}
          {self && p.institution?.hiddenFromOthers && <span className="cl-xs">({t('profile.hiddenInstitution')})</span>}
          {!self && p.viewer.followsMe && <span className="cl-tag cl-tag-green">{t('profile.followsYou')}</span>}
        </div>
        {p.bio && <p className="cl-profile-bio">{p.bio}</p>}
        {p.links?.length > 0 && (
          <div className="cl-profile-links">
            {p.links.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="cl-row cl-small"><Icon name="engagement/link" size={14} />{l.label || new URL(l.url).hostname}</a>)}
          </div>
        )}
        <div className="cl-profile-actions">
          {self ? (
            <>
              <Link to="/campuslink/me/edit" className="cl-btn cl-btn-secondary cl-grow"><Icon name="profile/edit" size={18} />{t('profile.edit')}</Link>
              <button className="cl-btn cl-btn-secondary" aria-label={t('profile.copyLink')} onClick={copy}><Icon name="engagement/share" size={18} /></button>
            </>
          ) : p.viewer.iBlocked ? (
            <button className="cl-btn cl-btn-secondary cl-grow" onClick={block}>{t('profile.unblock')}</button>
          ) : (
            <>
              <button className={`cl-btn ${fs === 'NONE' ? 'cl-btn-primary' : 'cl-btn-secondary'} cl-grow`} onClick={follow} disabled={busy} aria-pressed={fs !== 'NONE'}>
                <Icon name={fs === 'NONE' ? 'profile/follow' : 'profile/following'} size={18} />{fs === 'PENDING' ? `${t('profile.requested')} · ${followLabel}` : followLabel}
              </button>
              <button className="cl-btn cl-btn-secondary cl-grow" onClick={message} disabled={busy}><Icon name="messaging/chat" size={18} />{t('profile.message')}</button>
            </>
          )}
        </div>
      </section>

      {p.viewer.iBlocked ? <Empty icon="security/block" title={t('profile.blocked')} />
        : p.viewer.locked ? <Empty icon="profile/lock" title={t('profile.private')} body={t('profile.privateBody')} />
        : (
          <>
            <Tabs<Tab> label={t('profile.posts')} value={tab} onChange={setTab} items={tabs} className="cl-profile-tabs" iconOnly />
            <ProfilePosts key={`${p.id}-${tab}`} profile={p} tab={tab} />
          </>
        )}

      {menu && (
        <Sheet title={p.displayName} onClose={() => setMenu(false)}>
          <MenuItem icon="engagement/link" label={t('profile.copyLink')} onClick={copy} />
          <MenuItem icon="engagement/eye-hide" label={t('profile.hide')} onClick={hide} />
          <MenuItem icon="moderation/flag" label={t('profile.report')} onClick={() => { setMenu(false); openReport({ targetType: 'PROFILE', targetId: p.id }); }} />
          <MenuItem icon="security/block" label={p.viewer.iBlocked ? t('profile.unblock') : t('profile.block')} danger={!p.viewer.iBlocked} onClick={block} />
        </Sheet>
      )}
    </div>
  );
}

function Header({ title, right }: { title: string; right?: React.ReactNode }) {
  const nav = useNavigate();
  const { t } = useT();
  return (
    <header className="cl-topbar">
      <button className="cl-iconbtn" aria-label={t('app.back')} onClick={() => (window.history.length > 1 ? nav(-1) : nav('/campuslink'))}><Icon name="navigation/back" /></button>
      <h1>{title}</h1>
      {right}
    </header>
  );
}

function Stat({ n, label, to, lang }: { n: number; label: string; to?: string; lang: string }) {
  const body = <><b>{formatCount(n, lang as any)}</b><span className="cl-xs">{label}</span></>;
  return to ? <Link to={to} className="cl-stat" role="listitem">{body}</Link> : <span className="cl-stat" role="listitem">{body}</span>;
}

function ProfilePosts({ profile, tab }: { profile: Profile; tab: Tab }) {
  const { t } = useT();
  const [items, setItems] = useState<Post[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<any>(null);
  const [more, setMore] = useState(false);
  const url = (c?: string | null) => {
    if (tab === 'saved') return `/saved${c ? `?cursor=${encodeURIComponent(c)}` : ''}`;
    if (tab === 'drafts') return '/drafts';
    return `/users/${profile.id}/posts?tab=${tab}${c ? `&cursor=${encodeURIComponent(c)}` : ''}`;
  };
  const load = (c?: string | null) => {
    if (c) setMore(true); else { setItems(null); setError(null); }
    get<{ items: Post[]; nextCursor?: string | null }>(url(c))
      .then((r) => { setItems((prev) => (c && prev ? [...prev, ...r.items] : r.items)); setCursor(r.nextCursor || null); })
      .catch((e) => { if (!c) { setError(e); setItems([]); } })
      .finally(() => setMore(false));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => load(), []);
  if (items === null) return <Spinner />;
  if (error) return <ErrorState error={error} onRetry={() => load()} />;
  if (!items.length) {
    return <Empty icon={tab === 'saved' ? 'engagement/save' : tab === 'drafts' ? 'creation/draft' : 'profile/grid'} title={tab === 'drafts' ? t('create.noDrafts') : t('profile.noPosts')}
      action={profile.viewer.isSelf && (tab === 'posts' || tab === 'videos' || tab === 'drafts') ? <Link className="cl-btn cl-btn-primary" to="/campuslink/create">{t('create.title')}</Link> : undefined} />;
  }
  return (
    <>
      {tab === 'drafts' ? <DraftGrid items={items} /> : <PostGrid items={items} />}
      {cursor && <div style={{ padding: 16, display: 'flex', justifyContent: 'center' }}><button className="cl-btn cl-btn-secondary" disabled={more} onClick={() => load(cursor)}>{more ? t('app.loading') : t('app.loadMore')}</button></div>}
    </>
  );
}

function DraftGrid({ items }: { items: Post[] }) {
  const { t } = useT();
  const nav = useNavigate();
  return (
    <div className="cl-grid">
      {items.map((p) => (
        <button key={p.id} className="cl-thumb" onClick={() => nav(`/campuslink/create?draft=${p.id}`)} aria-label={`${t(`post.status.${p.status}`)} — ${p.title || p.description.slice(0, 60)}`}>
          {p.cover ? <img src={p.cover.url} alt="" loading="lazy" /> : p.kind === 'IMAGE' && p.media ? <img src={p.media.url} alt="" loading="lazy" /> : <div className="cl-thumb-text">{(p.title || p.description).slice(0, 140)}</div>}
          <span className="cl-thumb-meta"><span className={`cl-tag ${p.status === 'FAILED' ? 'cl-tag-red' : 'cl-tag-yellow'}`}>{t(`post.status.${p.status}`)}</span></span>
        </button>
      ))}
    </div>
  );
}
