import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useT, timeAgo } from '../i18n';
import { Icon } from '../ui/Icon';
import { Avatar, Empty, ErrorState, Spinner, Tabs, UserRow, errorMessage } from '../ui/kit';
import { useCl } from '../context';
import { del, get, post, qs } from '../lib/api';
import { decryptMessage, myKey, WireMessage } from '../lib/e2ee';
import type { MiniUser } from '../lib/types';

type Tab = 'notifications' | 'messages' | 'requests';
const CATS = ['ALL', 'INTERACTIONS', 'FOLLOWS', 'COMMUNITIES', 'EVENTS', 'INSTITUTIONS', 'SECURITY'] as const;

interface Notif {
  id: string; type: string; category: string; entityType: string | null; entityId: string | null; data: any; isRead: boolean; createdAt: string;
  actor: MiniUser | null; post: { title: string; coverUrl: string | null } | null;
}
interface Conv { id: string; state: string; unread: number; lastMessageAt: string; peer: MiniUser; lastMessage: (WireMessage & { createdAt: string }) | null }

export default function Inbox() {
  const { t } = useT();
  const [params, setParams] = useSearchParams();
  const tab = (['notifications', 'messages', 'requests'].includes(params.get('tab') || '') ? params.get('tab') : 'notifications') as Tab;
  const { unread } = useCl();
  const nav = useNavigate();
  return (
    <div className="cl-main">
      <header className="cl-topbar">
        <span style={{ width: 8 }} />
        <h1>{t('inbox.title')}</h1>
        <button className="cl-iconbtn" aria-label={t('inbox.newMessage')} onClick={() => nav('/campuslink/inbox/new')}><Icon name="system/plus" /></button>
      </header>
      <Tabs<Tab> label={t('inbox.title')} value={tab} onChange={(v) => setParams({ tab: v }, { replace: true })} items={[
        { id: 'notifications', label: t('inbox.notifications'), badge: unread.notifications },
        { id: 'messages', label: t('inbox.messages'), badge: unread.conversations },
        { id: 'requests', label: t('inbox.requests'), badge: unread.messageRequests },
      ]} />
      {tab === 'notifications' && <Notifications />}
      {tab === 'messages' && <Conversations />}
      {tab === 'requests' && <Requests />}
    </div>
  );
}

function notifLink(n: Notif): string | null {
  switch (n.entityType) {
    case 'POST': return n.entityId ? `/campuslink/p/${n.entityId}${n.data?.commentId ? `?comment=${n.data.commentId}` : ''}` : null;
    case 'USER': return n.actor ? `/campuslink/u/${n.actor.handle}` : null;
    case 'CONVERSATION': return n.entityId ? `/campuslink/inbox/c/${n.entityId}` : null;
    case 'COMMUNITY': return n.entityId ? `/campuslink/c/${n.entityId}` : null;
    case 'EVENT': return n.entityId ? `/campuslink/e/${n.entityId}` : null;
    case 'INSTITUTION': return n.entityId ? `/campuslink/institution/${n.entityId}` : null;
    case 'REPORT': return '/campuslink/settings/reports';
    case 'MODERATION': return '/campuslink/settings/sanctions';
    default: return null;
  }
}

function Notifications() {
  const { t, lang } = useT();
  const nav = useNavigate();
  const { unread, refreshUnread } = useCl();
  const [cat, setCat] = useState<(typeof CATS)[number]>('ALL');
  const [items, setItems] = useState<Notif[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<any>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(async (more = false) => {
    if (!more) { setItems(null); setError(null); } else setLoadingMore(true);
    try {
      const r = await get<{ items: Notif[]; nextCursor: string | null }>(`/notifications${qs({ category: cat === 'ALL' ? undefined : cat, cursor: more ? cursor || undefined : undefined })}`);
      setItems((prev) => (more && prev ? [...prev, ...r.items] : r.items));
      setCursor(r.nextCursor);
    } catch (err) { if (!more) { setItems([]); setError(err); } } finally { setLoadingMore(false); }
  }, [cat, cursor]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(false); }, [cat]);

  const markAll = async () => {
    await post('/notifications/read', cat === 'ALL' ? {} : { category: cat }).catch(() => {});
    setItems((list) => list?.map((n) => ({ ...n, isRead: true })) || list);
    refreshUnread();
  };
  const open = async (n: Notif) => {
    if (!n.isRead) { post('/notifications/read', { ids: [n.id] }).then(refreshUnread).catch(() => {}); setItems((l) => l?.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)) || l); }
    const to = notifLink(n); if (to) nav(to);
  };
  const remove = async (n: Notif) => {
    await del(`/notifications/${n.id}`).catch(() => {});
    setItems((l) => l?.filter((x) => x.id !== n.id) || l); refreshUnread();
  };

  return (
    <>
      <div className="cl-chips" role="group" aria-label={t('inbox.notifications')} style={{ padding: '8px 16px', overflowX: 'auto' }}>
        {CATS.map((c) => (
          <button key={c} className="cl-chip" aria-pressed={cat === c} onClick={() => setCat(c)}>
            {t(`inbox.cat.${c}`)}{c !== 'ALL' && unread.categories?.[c] ? ` (${unread.categories[c]})` : ''}
          </button>
        ))}
      </div>
      {items && items.some((n) => !n.isRead) && (
        <div style={{ padding: '0 16px 8px', display: 'flex', justifyContent: 'flex-end' }}>
          <button className="cl-btn cl-btn-ghost cl-btn-sm" onClick={markAll}><Icon name="system/check" size={18} />{t('inbox.markAllRead')}</button>
        </div>
      )}
      {items === null ? <Spinner /> : error ? <ErrorState error={error} onRetry={() => load(false)} /> : items.length === 0 ? (
        <Empty icon="system/bell" title={t('inbox.noNotifications')} body={t('inbox.noNotificationsBody')} />
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {items.map((n) => (
            <li key={n.id} className="cl-item" style={{ background: n.isRead ? undefined : 'var(--cl-bg2)' }}>
              <button className="cl-row cl-grow" style={{ textAlign: 'left', minHeight: 48 }} onClick={() => open(n)}>
                {n.actor ? <Avatar url={n.actor.avatarUrl} name={n.actor.displayName} size={40} /> : <span className="cl-avatar" style={{ width: 40, height: 40 }}><Icon name={n.category === 'SECURITY' ? 'moderation/shield' : 'system/bell'} size={20} /></span>}
                <span className="cl-grow">
                  <span style={{ display: 'block' }}>
                    {n.actor && <b>{n.actor.displayName} </b>}
                    {t(`notif.${n.type}`)}
                  </span>
                  {n.post?.title && <span className="cl-small cl-ellipsis" style={{ display: 'block' }}>{n.post.title}</span>}
                  <span className="cl-xs">{timeAgo(n.createdAt, lang)}</span>
                </span>
                {n.post?.coverUrl && <img src={n.post.coverUrl} alt="" style={{ width: 40, height: 54, objectFit: 'cover' }} />}
                {!n.isRead && <span className="cl-sr">{t('inbox.unread')}</span>}
              </button>
              <button className="cl-iconbtn" aria-label={t('app.delete')} onClick={() => remove(n)}><Icon name="navigation/close" size={18} /></button>
            </li>
          ))}
        </ul>
      )}
      {cursor && items && items.length > 0 && (
        <div style={{ padding: 16, display: 'flex', justifyContent: 'center' }}>
          <button className="cl-btn cl-btn-secondary" onClick={() => load(true)} disabled={loadingMore}>{loadingMore ? t('app.loading') : t('app.loadMore')}</button>
        </div>
      )}
    </>
  );
}

function Preview({ m, myPriv }: { m: Conv['lastMessage']; myPriv: CryptoKey | null }) {
  const { t } = useT();
  const [text, setText] = useState<string | null | undefined>(undefined);
  useEffect(() => { let alive = true; if (m) decryptMessage(m, myPriv).then((x) => alive && setText(x)); return () => { alive = false; }; }, [m, myPriv]);
  if (!m) return null;
  if (m.status === 'DELETED') return <>{t('inbox.deletedMessage')}</>;
  const prefix = m.mine ? `${t('chat.you')} : ` : '';
  return <>{prefix}{text === undefined ? '…' : text === null ? t('inbox.encrypted') : text}</>;
}

function ConvList({ state, empty }: { state: 'ACTIVE' | 'REQUEST' | 'ARCHIVED'; empty: string }) {
  const { t, lang } = useT();
  const nav = useNavigate();
  const { user } = useAuth();
  const [items, setItems] = useState<Conv[] | null>(null);
  const [error, setError] = useState<any>(null);
  const [priv, setPriv] = useState<CryptoKey | null>(null);
  const load = () => { setItems(null); setError(null); get<{ items: Conv[] }>(`/conversations?state=${state}`).then((r) => setItems(r.items)).catch((e) => { setError(e); setItems([]); }); };
  useEffect(load, [state]);
  useEffect(() => { if (user) myKey(user.id).then(setPriv); }, [user]);
  if (items === null) return <Spinner />;
  if (error) return <ErrorState error={error} onRetry={load} />;
  if (!items.length) return <p className="cl-small" style={{ padding: '8px 16px' }}>{empty}</p>;
  return (
    <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {items.map((c) => (
        <li key={c.id}>
          <button className="cl-item" style={{ width: '100%', textAlign: 'left' }} onClick={() => nav(`/campuslink/inbox/c/${c.id}`)}>
            <Avatar url={c.peer.avatarUrl} name={c.peer.displayName} size={48} />
            <span className="cl-grow">
              <span className="cl-row" style={{ gap: 6 }}><b className="cl-ellipsis">{c.peer.displayName}</b><span className="cl-xs" style={{ marginLeft: 'auto' }}>{timeAgo(c.lastMessageAt, lang)}</span></span>
              <span className="cl-small cl-ellipsis" style={{ display: 'block', color: c.unread ? 'var(--cl-text)' : undefined, fontWeight: c.unread ? 600 : 400 }}>
                <Preview m={c.lastMessage} myPriv={priv} />
              </span>
            </span>
            {c.unread > 0 && <span className="cl-badge" aria-label={t('inbox.unreadCount', { n: c.unread })}>{c.unread}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Conversations() {
  const { t } = useT();
  const [archived, setArchived] = useState(false);
  return (
    <>
      <div className="cl-info-box" style={{ margin: '12px 16px' }}><Icon name="messaging/lock-chat" size={18} /> {t('chat.e2ee')}</div>
      <div style={{ padding: '0 16px 8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 className="cl-section-title" style={{ margin: 0 }}>{archived ? t('inbox.archived') : t('inbox.messages')}</h2>
        <button className="cl-btn cl-btn-ghost cl-btn-sm" onClick={() => setArchived(!archived)}><Icon name="messaging/archive" size={18} />{archived ? t('inbox.messages') : t('inbox.archived')}</button>
      </div>
      <ConvList key={archived ? 'a' : 'b'} state={archived ? 'ARCHIVED' : 'ACTIVE'} empty={archived ? t('inbox.noArchived') : t('inbox.noConversations')} />
      {!archived && (
        <div style={{ padding: 16 }}><Link to="/campuslink/inbox/new" className="cl-btn cl-btn-secondary cl-btn-block"><Icon name="messaging/send" size={20} />{t('inbox.newMessage')}</Link></div>
      )}
    </>
  );
}

function Requests() {
  const { t, lang } = useT();
  const nav = useNavigate();
  const { refreshUnread, toast } = useCl();
  const [follows, setFollows] = useState<(MiniUser & { requestedAt: string })[] | null>(null);
  const [error, setError] = useState<any>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = () => { setFollows(null); setError(null); get<{ items: any[] }>('/follow-requests').then((r) => setFollows(r.items)).catch((e) => { setError(e); setFollows([]); }); };
  useEffect(load, []);
  const decide = async (id: string, d: 'accept' | 'reject') => {
    setBusy(id);
    try { await post(`/follow-requests/${id}/${d}`); setFollows((l) => l?.filter((x) => x.id !== id) || l); refreshUnread(); }
    catch (err) { toast(errorMessage(err, t), 'error'); } finally { setBusy(null); }
  };
  return (
    <>
      <section className="cl-section">
        <h2 className="cl-section-title" style={{ padding: '0 16px' }}>{t('inbox.followRequests')}</h2>
        {follows === null ? <Spinner /> : error ? <ErrorState error={error} onRetry={load} /> : follows.length === 0 ? <p className="cl-small" style={{ padding: '0 16px' }}>{t('inbox.noRequests')}</p> : follows.map((u) => (
          <UserRow key={u.id} user={u} sub={timeAgo(u.requestedAt, lang)} onClick={() => nav(`/campuslink/u/${u.handle}`)} right={
            <span className="cl-row" style={{ gap: 8 }}>
              <button className="cl-btn cl-btn-primary cl-btn-sm" disabled={busy === u.id} onClick={() => decide(u.id, 'accept')}>{t('inbox.accept')}</button>
              <button className="cl-btn cl-btn-secondary cl-btn-sm" disabled={busy === u.id} onClick={() => decide(u.id, 'reject')}>{t('inbox.decline')}</button>
            </span>
          } />
        ))}
      </section>
      <section className="cl-section">
        <h2 className="cl-section-title" style={{ padding: '0 16px' }}>{t('inbox.messageRequests')}</h2>
        <p className="cl-hint" style={{ padding: '0 16px', margin: 0 }}>{t('inbox.requestHint')}</p>
        <ConvList state="REQUEST" empty={t('inbox.noRequests')} />
      </section>
    </>
  );
}
