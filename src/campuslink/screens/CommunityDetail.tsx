import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useT, formatDate } from '../i18n';
import { Icon } from '../ui/Icon';
import { Empty, ErrorState, MenuItem, Sheet, Spinner, Tabs, TopBar, UserRow, errorMessage } from '../ui/kit';
import { PostGrid } from '../ui/PostGrid';
import { useCl } from '../context';
import { get, post } from '../lib/api';
import type { Community, MiniUser, Post } from '../lib/types';

type Tab = 'posts' | 'about' | 'members' | 'requests';
type Member = MiniUser & { role: string; status: string; since: string };
const RANK: Record<string, number> = { MEMBER: 1, MODERATOR: 2, ADMIN: 3, OWNER: 4 };

export default function CommunityDetail() {
  const { slug = '' } = useParams();
  const { t, lang } = useT();
  const nav = useNavigate();
  const { toast, openReport } = useCl();
  const [c, setC] = useState<Community | null>(null);
  const [error, setError] = useState<any>(null);
  const [tab, setTab] = useState<Tab>('posts');
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [inviting, setInviting] = useState(false);

  const load = useCallback(() => {
    setError(null);
    get<{ community: Community }>(`/communities/${slug}`).then((r) => setC(r.community)).catch(setError);
  }, [slug]);
  useEffect(load, [load]);

  if (error) return <div className="cl-main"><TopBar title="" /><ErrorState error={error} onRetry={load} /></div>;
  if (!c) return <div className="cl-main"><TopBar title="" /><Spinner /></div>;

  const active = c.viewer.status === 'ACTIVE';
  const join = async () => {
    setBusy(true);
    try { const r = await post<{ status: string }>(`/communities/${slug}/join`); toast(r.status === 'PENDING' ? t('communities.pending') : t('communities.joined')); load(); }
    catch (err) { toast(errorMessage(err, t), 'error'); } finally { setBusy(false); }
  };
  const leave = async () => {
    setMenu(false);
    if (!window.confirm(t('communities.leaveConfirm', { name: c.name }))) return;
    try { await post(`/communities/${slug}/leave`); load(); } catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  const archive = async () => {
    setMenu(false);
    const archived = c.status !== 'ARCHIVED';
    if (archived && !window.confirm(t('communities.archiveConfirm'))) return;
    try { await post(`/communities/${slug}/archive`, { archived }); load(); } catch (err) { toast(errorMessage(err, t), 'error'); }
  };

  const tabs: { id: Tab; label: string }[] = [{ id: 'posts', label: t('communities.posts') }, { id: 'about', label: t('communities.about') }, { id: 'members', label: t('communities.membersTab') }];
  if (c.viewer.canModerate) tabs.push({ id: 'requests', label: t('communities.requests') });
  const canSeeContent = active || c.visibility !== 'PRIVATE';

  return (
    <div className="cl-main">
      <TopBar title={c.name} right={<button className="cl-iconbtn" aria-label={t('app.more')} onClick={() => setMenu(true)}><Icon name="navigation/more-vertical" /></button>} />
      {c.coverUrl && <img src={c.coverUrl} alt="" style={{ width: '100%', maxHeight: 180, objectFit: 'cover', display: 'block' }} />}
      <section className="cl-page cl-col" style={{ gap: 8 }}>
        <div className="cl-row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <span className="cl-tag">{t(`communities.kind.${c.kind}`)}</span>
          <span className="cl-tag">{t(`communities.vis.${c.visibility}`)}</span>
          <span className="cl-tag">{t(`communities.join.${c.joinPolicy}`)}</span>
          {c.institution && <Link className="cl-tag" to={`/campuslink/institution/${c.institution.id}`}>{c.institution.name}</Link>}
        </div>
        <p className="cl-small" style={{ margin: 0 }}>{t('communities.members', { n: c.memberCount })} · {t('communities.postCount', { n: c.postCount })}</p>
        {c.description && <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{c.description}</p>}
        {c.status === 'ARCHIVED' && <div className="cl-info-box">{t('communities.archived')}</div>}
        {c.status === 'SUSPENDED' && <div className="cl-error-box">{t('communities.suspended')}</div>}
        <div className="cl-row" style={{ gap: 8 }}>
          {active ? (
            <>
              {c.status === 'ACTIVE' && <Link to="/campuslink/create" className="cl-btn cl-btn-primary cl-grow"><Icon name="navigation/create" size={18} />{t('communities.postHere')}</Link>}
              {c.viewer.canManage && <Link to={`/campuslink/c/${slug}/edit`} className="cl-btn cl-btn-secondary">{t('communities.manage')}</Link>}
              {c.viewer.canModerate && <button className="cl-btn cl-btn-secondary" onClick={() => setInviting(true)}>{t('communities.invite')}</button>}
            </>
          ) : c.viewer.status === 'PENDING' ? <span className="cl-btn cl-btn-secondary cl-grow" aria-disabled="true">{t('communities.pending')}</span>
            : c.viewer.status === 'BANNED' ? <span className="cl-small">{t('communities.banned')}</span>
            : c.status === 'ACTIVE' && (c.viewer.status === 'INVITED' ? <button className="cl-btn cl-btn-primary cl-grow" onClick={join} disabled={busy}>{t('communities.invited')}</button>
              : c.joinPolicy === 'INVITE' ? <span className="cl-small">{t('communities.inviteOnly')}</span>
              : <button className="cl-btn cl-btn-primary cl-grow" onClick={join} disabled={busy}>{c.joinPolicy === 'OPEN' && c.visibility !== 'PRIVATE' ? t('communities.join') : t('communities.request')}</button>)}
        </div>
      </section>

      <Tabs<Tab> label={c.name} value={tab} onChange={setTab} items={tabs} />
      {tab === 'about' && (
        <div className="cl-page cl-col">
          <h2 className="cl-section-title">{t('communities.rules')}</h2>
          <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{c.rules || t('communities.noRules')}</p>
          <p className="cl-xs">{t('publish.category')} : {t(`cat.${c.category}`)} · {t('communities.createdAt', { d: formatDate((c as any).createdAt, lang) })}</p>
        </div>
      )}
      {tab === 'posts' && (canSeeContent ? <CommunityPosts slug={slug} canModerate={c.viewer.canModerate} /> : <Empty icon="profile/lock" title={t('communities.privateBody')} />)}
      {tab === 'members' && (canSeeContent ? <Members slug={slug} community={c} status="ACTIVE" /> : <Empty icon="profile/lock" title={t('communities.privateBody')} />)}
      {tab === 'requests' && c.viewer.canModerate && (
        <>
          <Members slug={slug} community={c} status="PENDING" />
          <h2 className="cl-section-title" style={{ padding: '8px 16px' }}>{t('communities.invitedList')}</h2>
          <Members slug={slug} community={c} status="INVITED" />
          <h2 className="cl-section-title" style={{ padding: '8px 16px' }}>{t('communities.bannedList')}</h2>
          <Members slug={slug} community={c} status="BANNED" />
        </>
      )}

      {menu && (
        <Sheet title={c.name} onClose={() => setMenu(false)}>
          <MenuItem icon="engagement/link" label={t('post.copyLink')} onClick={() => { setMenu(false); navigator.clipboard?.writeText(`${window.location.origin}/campuslink/c/${c.slug}`).then(() => toast(t('post.linkCopied'))); }} />
          {c.viewer.canManage && <MenuItem icon="messaging/archive" label={c.status === 'ARCHIVED' ? t('communities.unarchive') : t('communities.archive')} onClick={archive} />}
          {active && <MenuItem icon="navigation/exit" label={t('communities.leave')} onClick={leave} />}
          <MenuItem icon="moderation/flag" label={t('communities.report')} onClick={() => { setMenu(false); openReport({ targetType: 'COMMUNITY', targetId: c.id }); }} />
        </Sheet>
      )}
      {inviting && <InviteSheet slug={slug} onClose={() => setInviting(false)} />}
    </div>
  );
}

function CommunityPosts({ slug, canModerate }: { slug: string; canModerate: boolean }) {
  const { t } = useT();
  const [items, setItems] = useState<Post[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<any>(null);
  const load = (c?: string | null) => {
    get<{ items: Post[]; nextCursor: string | null }>(`/communities/${slug}/posts${c ? `?cursor=${encodeURIComponent(c)}` : ''}`)
      .then((r) => { setItems((p) => (c && p ? [...p, ...r.items] : r.items)); setCursor(r.nextCursor); })
      .catch((e) => { setError(e); setItems([]); });
  };
  useEffect(() => load(), [slug]); // eslint-disable-line react-hooks/exhaustive-deps
  if (items === null) return <Spinner />;
  if (error) return <ErrorState error={error} onRetry={() => { setError(null); setItems(null); load(); }} />;
  if (!items.length) return <Empty icon="profile/grid" title={t('communities.noPosts')} />;
  return (
    <>
      {canModerate && <p className="cl-hint" style={{ padding: '0 16px' }}>{t('communities.modHint')}</p>}
      <PostGrid items={items} />
      {cursor && <div style={{ padding: 16, display: 'flex', justifyContent: 'center' }}><button className="cl-btn cl-btn-secondary" onClick={() => load(cursor)}>{t('app.loadMore')}</button></div>}
    </>
  );
}

function Members({ slug, community, status }: { slug: string; community: Community; status: 'ACTIVE' | 'PENDING' | 'INVITED' | 'BANNED' }) {
  const { t } = useT();
  const nav = useNavigate();
  const { toast, me } = useCl();
  const [items, setItems] = useState<Member[] | null>(null);
  const [error, setError] = useState<any>(null);
  const [target, setTarget] = useState<Member | null>(null);
  const load = () => { get<{ items: Member[] }>(`/communities/${slug}/members?status=${status}`).then((r) => setItems(r.items)).catch((e) => { setError(e); setItems([]); }); };
  useEffect(load, [slug, status]); // eslint-disable-line react-hooks/exhaustive-deps
  const myRank = RANK[community.viewer.role || ''] || 0;

  const act = async (m: Member, action: string, role?: string) => {
    setTarget(null);
    if ((action === 'ban' || action === 'remove') && !window.confirm(t(`communities.${action}Confirm`, { name: m.displayName }))) return;
    try { await post(`/communities/${slug}/members/${m.id}`, { action, role }); load(); } catch (err) { toast(errorMessage(err, t), 'error'); }
  };

  if (items === null) return <Spinner />;
  if (error) return <ErrorState error={error} />;
  if (!items.length) return <p className="cl-small" style={{ padding: '4px 16px 12px' }}>{status === 'PENDING' ? t('inbox.noRequests') : t('communities.noMembers')}</p>;
  return (
    <>
      {items.map((m) => {
        const manageable = community.viewer.canModerate && m.id !== me?.profile?.id && (RANK[m.role] || 0) < myRank;
        return (
          <UserRow key={m.id} user={m} sub={status === 'ACTIVE' ? t(`communities.role.${m.role}`) : undefined} onClick={() => nav(`/campuslink/u/${m.handle}`)} right={
            status === 'PENDING' ? (
              <span className="cl-row" style={{ gap: 8 }}>
                <button className="cl-btn cl-btn-primary cl-btn-sm" onClick={() => act(m, 'approve')}>{t('communities.approve')}</button>
                <button className="cl-btn cl-btn-secondary cl-btn-sm" onClick={() => act(m, 'reject')}>{t('communities.reject')}</button>
              </span>
            ) : status === 'BANNED' ? <button className="cl-btn cl-btn-secondary cl-btn-sm" onClick={() => act(m, 'unban')}>{t('communities.unban')}</button>
              : status === 'INVITED' ? <button className="cl-btn cl-btn-ghost cl-btn-sm" onClick={() => act(m, 'remove')}>{t('communities.cancelInvite')}</button>
              : manageable ? <button className="cl-iconbtn" aria-label={t('communities.manage')} onClick={() => setTarget(m)}><Icon name="navigation/more-vertical" /></button> : null
          } />
        );
      })}
      {target && (
        <Sheet title={target.displayName} onClose={() => setTarget(null)}>
          {community.viewer.canManage && target.role === 'MEMBER' && <MenuItem icon="moderation/shield" label={t('communities.makeMod')} onClick={() => act(target, 'role', 'MODERATOR')} />}
          {community.viewer.canManage && target.role === 'MODERATOR' && myRank >= RANK.OWNER && <MenuItem icon="moderation/shield-check" label={t('communities.makeAdmin')} onClick={() => act(target, 'role', 'ADMIN')} />}
          {community.viewer.canManage && target.role !== 'MEMBER' && <MenuItem icon="navigation/profile" label={t('communities.makeMember')} onClick={() => act(target, 'role', 'MEMBER')} />}
          <MenuItem icon="navigation/exit" label={t('communities.remove')} onClick={() => act(target, 'remove')} />
          <MenuItem icon="security/block" label={t('communities.ban')} danger onClick={() => act(target, 'ban')} />
        </Sheet>
      )}
    </>
  );
}

function InviteSheet({ slug, onClose }: { slug: string; onClose: () => void }) {
  const { t } = useT();
  const { toast } = useCl();
  const [q, setQ] = useState('');
  const [items, setItems] = useState<MiniUser[]>([]);
  useEffect(() => {
    const term = q.trim().replace(/^@/, '');
    if (term.length < 2) { setItems([]); return; }
    const id = window.setTimeout(() => get<{ results: { users?: MiniUser[] } }>(`/search?type=users&q=${encodeURIComponent(term)}`).then((r) => setItems(r.results.users || [])).catch(() => setItems([])), 250);
    return () => window.clearTimeout(id);
  }, [q]);
  const invite = async (u: MiniUser) => {
    try { await post(`/communities/${slug}/invite`, { userId: u.id }); toast(t('communities.inviteSent', { name: u.displayName })); setItems((l) => l.filter((x) => x.id !== u.id)); }
    catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  return (
    <Sheet title={t('communities.invite')} onClose={onClose}>
      <div style={{ padding: '0 16px 8px' }}><input aria-label={t('chat.searchPeople')} placeholder={t('chat.searchPeople')} value={q} onChange={(e) => setQ(e.target.value)} style={{ width: '100%' }} autoFocus /></div>
      {items.map((u) => <UserRow key={u.id} user={u} right={<button className="cl-btn cl-btn-primary cl-btn-sm" onClick={() => invite(u)}>{t('communities.invite')}</button>} />)}
    </Sheet>
  );
}
