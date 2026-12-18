import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useT, formatDate } from '../i18n';
import { Icon } from '../ui/Icon';
import { Avatar, ErrorState, MenuItem, Sheet, Spinner, Verified, errorMessage } from '../ui/kit';
import { useCl } from '../context';
import { del, get, post } from '../lib/api';
import { decryptMessage, encryptFor, myKey, WireMessage } from '../lib/e2ee';
import type { MiniUser } from '../lib/types';

interface Conversation { id: string; state: string; peerState: string; peer: MiniUser & { publicKey: string }; canSend: boolean; blocked: boolean }
type Msg = WireMessage & { senderId: string; createdAt: string; text?: string | null };

export default function Chat() {
  const { id = '' } = useParams();
  const { t, lang } = useT();
  const nav = useNavigate();
  const { user } = useAuth();
  const { refreshUnread, toast, openReport } = useCl();
  const [conv, setConv] = useState<Conversation | null>(null);
  const [error, setError] = useState<any>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [priv, setPriv] = useState<CryptoKey | null | undefined>(undefined);
  const [params] = useSearchParams();
  const [text, setText] = useState(() => (params.get('draft') || '').slice(0, 4000));
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [menu, setMenu] = useState(false);
  const [msgMenu, setMsgMenu] = useState<Msg | null>(null);
  const [reportPick, setReportPick] = useState<Set<string> | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  const decryptAll = useCallback(async (items: Msg[], key: CryptoKey | null) => Promise.all(items.map(async (m) => ({ ...m, text: await decryptMessage(m, key, user?.id) }))), [user?.id]);

  const loadConv = useCallback(async () => {
    setError(null);
    try { setConv(await get<Conversation>(`/conversations/${id}`)); } catch (err) { setError(err); }
  }, [id]);

  useEffect(() => { loadConv(); }, [loadConv]);
  useEffect(() => { if (user) myKey(user.id).then(setPriv); }, [user]);

  // Chargement initial + rafraîchissement périodique (pas de contenu en notification: on interroge le serveur).
  useEffect(() => {
    if (!conv || priv === undefined) return;
    let alive = true;
    const pull = async () => {
      try {
        const r = await get<{ items: Msg[]; hasMore: boolean }>(`/conversations/${id}/messages`);
        const dec = await decryptAll(r.items, priv);
        if (!alive) return;
        setMessages((prev) => {
          const older = prev.filter((m) => !dec.some((d) => d.id === m.id) && dec.length && m.createdAt < dec[0].createdAt);
          return [...older, ...dec];
        });
        if (!messages.length) setHasMore(r.hasMore);
        if (conv.state !== 'REQUEST') post(`/conversations/${id}/read`).then(refreshUnread).catch(() => {});
      } catch { /* garde l'état courant */ }
    };
    pull();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') pull(); }, 8000);
    return () => { alive = false; window.clearInterval(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conv?.id, conv?.state, priv, id]);

  useEffect(() => { const el = listRef.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [messages]);

  const loadOlder = async () => {
    if (!messages.length) return;
    const r = await get<{ items: Msg[]; hasMore: boolean }>(`/conversations/${id}/messages?before=${encodeURIComponent(messages[0].createdAt)}`);
    const dec = await decryptAll(r.items, priv || null);
    stick.current = false;
    setMessages((prev) => [...dec, ...prev]); setHasMore(r.hasMore);
  };

  const send = async () => {
    const body = text.trim();
    if (!body || !conv || !priv || !user?.publicKeyE2ee || !conv.peer.publicKey) return;
    setSending(true); setSendError('');
    try {
      const enc = await encryptFor(body, priv, conv.peer.publicKey);
      const r = await post<{ message: Msg }>(`/conversations/${id}/messages`, { ...enc, senderPublicKey: user.publicKeyE2ee, recipientPublicKey: conv.peer.publicKey });
      stick.current = true;
      setMessages((prev) => [...prev, { ...r.message, text: body }]);
      setText('');
    } catch (err: any) {
      setSendError(errorMessage(err, t));
      if (err?.code === 'PEER_KEY_CHANGED') loadConv();
    } finally { setSending(false); }
  };

  const action = async (a: 'accept' | 'decline' | 'archive' | 'unarchive') => {
    setMenu(false);
    try {
      await post(`/conversations/${id}/${a}`);
      refreshUnread();
      if (a === 'decline' || a === 'archive') nav('/campuslink/inbox?tab=messages');
      else loadConv();
    } catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  const block = async () => {
    setMenu(false);
    if (!conv || !window.confirm(t('profile.blockConfirm', { name: conv.peer.displayName }))) return;
    try { await post(`/users/${conv.peer.id}/block`); toast(t('profile.blocked')); loadConv(); } catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  const removeMsg = async (m: Msg) => {
    setMsgMenu(null);
    try { await del(`/messages/${m.id}`); setMessages((l) => l.map((x) => (x.id === m.id ? { ...x, status: 'DELETED', text: '' } : x))); } catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  const submitReport = () => {
    if (!conv || !reportPick) return;
    // Seuls les extraits choisis volontairement par l'utilisateur sont transmis, déjà déchiffrés par lui.
    const evidence = messages.filter((m) => reportPick.has(m.id) && m.text).map((m) => `[${formatDate(m.createdAt, lang)}] ${m.mine ? 'Moi' : conv.peer.handle}: ${m.text}`).join('\n').slice(0, 3900);
    setReportPick(null);
    openReport({ targetType: 'PROFILE', targetId: conv.peer.id, evidence });
  };

  if (error) return <div className="cl-main"><ErrorStateBar /><ErrorState error={error} onRetry={loadConv} /></div>;
  if (!conv || priv === undefined) return <div className="cl-main"><ErrorStateBar /><Spinner /></div>;

  const noKey = !priv || !user?.publicKeyE2ee;
  const peerNoKey = !conv.peer.publicKey;

  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' }}>
      <header className="cl-topbar">
        <button className="cl-iconbtn" aria-label={t('app.back')} onClick={() => nav('/campuslink/inbox?tab=messages')}><Icon name="navigation/back" /></button>
        <button className="cl-row cl-grow" style={{ gap: 8, minHeight: 48, textAlign: 'left' }} onClick={() => nav(`/campuslink/u/${conv.peer.handle}`)}>
          <Avatar url={conv.peer.avatarUrl} name={conv.peer.displayName} size={32} />
          <span className="cl-grow"><span className="cl-row" style={{ gap: 4 }}><b className="cl-ellipsis">{conv.peer.displayName}</b>{conv.peer.isVerified && <Verified size={14} />}</span><span className="cl-xs">@{conv.peer.handle}</span></span>
        </button>
        <button className="cl-iconbtn" aria-label={t('app.more')} onClick={() => setMenu(true)}><Icon name="navigation/more-vertical" /></button>
      </header>

      <div ref={listRef} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}
        style={{ flex: 1, overflowY: 'auto', padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 6 }} aria-live="polite">
        <div className="cl-info-box cl-xs" style={{ alignSelf: 'center', maxWidth: 420, textAlign: 'center' }}><Icon name="messaging/lock-chat" size={16} /> {t('chat.e2ee')}</div>
        {hasMore && <button className="cl-btn cl-btn-ghost cl-btn-sm" style={{ alignSelf: 'center' }} onClick={loadOlder}>{t('app.loadMore')}</button>}
        {messages.map((m, i) => {
          const showDate = i === 0 || messages[i - 1].createdAt.slice(0, 10) !== m.createdAt.slice(0, 10);
          return (
            <div key={m.id} style={{ display: 'contents' }}>
              {showDate && <div className="cl-xs" style={{ alignSelf: 'center', padding: '8px 0' }}>{formatDate(m.createdAt, lang)}</div>}
              <div className={`cl-bubble ${m.mine ? 'mine' : 'theirs'}`}>
                {reportPick && !m.mine && m.text ? (
                  <label className="cl-row" style={{ gap: 8, cursor: 'pointer' }}>
                    <input type="checkbox" checked={reportPick.has(m.id)} onChange={(e) => { const s = new Set(reportPick); if (e.target.checked) s.add(m.id); else s.delete(m.id); setReportPick(s); }} />
                    <span>{m.text}</span>
                  </label>
                ) : m.status === 'DELETED' ? <i className="cl-muted">{t('inbox.deletedMessage')}</i>
                  : m.text === null ? <span className="cl-muted"><Icon name="security/key" size={14} /> {t('chat.cannotDecrypt')}</span>
                  : <span style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{m.text}</span>}
                <span className="cl-xs" style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', marginTop: 2 }}>
                  {new Date(m.createdAt).toLocaleTimeString(lang === 'ht' ? 'fr-HT' : 'fr-FR', { hour: '2-digit', minute: '2-digit' })}
                  {m.mine && m.status !== 'DELETED' && <button aria-label={t('chat.deleteMessage')} onClick={() => setMsgMenu(m)} style={{ color: 'inherit' }}><Icon name="navigation/more" size={14} /></button>}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {reportPick ? (
        <div className="cl-panel cl-col" style={{ gap: 8, borderRadius: 0 }}>
          <p className="cl-small" style={{ margin: 0 }}>{t('chat.reportHint')}</p>
          <div className="cl-row"><button className="cl-btn cl-btn-ghost cl-grow" onClick={() => setReportPick(null)}>{t('app.cancel')}</button><button className="cl-btn cl-btn-danger cl-grow" onClick={submitReport}>{t('report.continue')} ({reportPick.size})</button></div>
        </div>
      ) : conv.state === 'REQUEST' ? (
        <div className="cl-panel cl-col" style={{ gap: 8, borderRadius: 0 }}>
          <p className="cl-small" style={{ margin: 0 }}>{t('chat.requestPending')}</p>
          <div className="cl-row">
            <button className="cl-btn cl-btn-secondary cl-grow" onClick={() => action('decline')}>{t('inbox.decline')}</button>
            <button className="cl-btn cl-btn-primary cl-grow" onClick={() => action('accept')}>{t('inbox.accept')}</button>
          </div>
          <button className="cl-btn cl-btn-ghost cl-btn-sm" onClick={block}>{t('chat.block')}</button>
        </div>
      ) : noKey ? <div className="cl-error-box" style={{ margin: 12 }}>{t('chat.noKey')}</div>
        : peerNoKey ? <div className="cl-info-box" style={{ margin: 12 }}>{t('chat.peerNoKey')}</div>
        : !conv.canSend ? <div className="cl-info-box" style={{ margin: 12 }}>{t('chat.cannotSend')}</div>
        : (
          <div style={{ borderTop: '1px solid var(--cl-border)', padding: 8 }}>
            {conv.peerState === 'REQUEST' && <p className="cl-xs" style={{ margin: '0 0 6px' }}>{t('chat.waiting')}</p>}
            {sendError && <div className="cl-error-box" role="alert" style={{ marginBottom: 6 }}>{sendError}</div>}
            <form className="cl-row" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); send(); }}>
              <label htmlFor="chat-input" className="cl-sr">{t('chat.placeholder')}</label>
              <textarea id="chat-input" rows={1} maxLength={4000} value={text} placeholder={t('chat.placeholder')} onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); send(); } }}
                style={{ flex: 1, resize: 'none', maxHeight: 120 }} />
              <button type="submit" className="cl-iconbtn" aria-label={t('app.send')} disabled={sending || !text.trim()} style={{ color: 'var(--cl-green)' }}>{sending ? <span className="cl-spinner" /> : <Icon name="messaging/send" />}</button>
            </form>
          </div>
        )}

      {menu && (
        <Sheet title={conv.peer.displayName} onClose={() => setMenu(false)}>
          <MenuItem icon="navigation/profile" label={t('chat.viewProfile')} onClick={() => nav(`/campuslink/u/${conv.peer.handle}`)} />
          {conv.state === 'ARCHIVED' ? <MenuItem icon="messaging/archive" label={t('chat.unarchive')} onClick={() => action('unarchive')} />
            : conv.state === 'ACTIVE' && <MenuItem icon="messaging/archive" label={t('chat.archive')} onClick={() => action('archive')} />}
          <MenuItem icon="moderation/flag" label={t('chat.report')} onClick={() => { setMenu(false); setReportPick(new Set()); }} />
          {!conv.blocked && <MenuItem icon="security/block" label={t('chat.block')} danger onClick={block} />}
        </Sheet>
      )}
      {msgMenu && (
        <Sheet title={t('chat.message')} onClose={() => setMsgMenu(null)}>
          {msgMenu.text && <MenuItem icon="engagement/link" label={t('chat.copy')} onClick={() => { navigator.clipboard?.writeText(msgMenu.text || ''); setMsgMenu(null); toast(t('chat.copied')); }} />}
          <MenuItem icon="system/trash" label={t('chat.deleteMessage')} danger onClick={() => removeMsg(msgMenu)} />
        </Sheet>
      )}
    </div>
  );
}

function ErrorStateBar() {
  const { t } = useT();
  return <TopBarLite title={t('inbox.messages')} />;
}
function TopBarLite({ title }: { title: string }) {
  const nav = useNavigate();
  const { t } = useT();
  return (
    <header className="cl-topbar">
      <button className="cl-iconbtn" aria-label={t('app.back')} onClick={() => nav('/campuslink/inbox?tab=messages')}><Icon name="navigation/back" /></button>
      <h1>{title}</h1>
    </header>
  );
}
