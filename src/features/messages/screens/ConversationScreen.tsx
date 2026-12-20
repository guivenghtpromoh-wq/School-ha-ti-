import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { checkPeerKeyFingerprint, acceptPeerKeyFingerprint } from '../../../api/client';
import { useCall } from '../../../components/CallModal';
import { Icon } from '../icons/Icon';
import { Avatar, IconButton, StateView } from '../components/primitives';
import { ContextMenu, useToast, type MenuAnchor, type MenuItem } from '../components/overlays';
import { Bubble } from '../components/Bubble';
import { Composer, type ComposerContext } from '../components/Composer';
import { DocumentPicker, ForwardSheet, type SchoolDocument } from '../components/Pickers';
import { canEncrypt, useMessagesData, type UiMessage } from '../hooks/useMessagesData';
import { useConversation } from '../hooks/useConversation';
import { usePrefs } from '../hooks/usePrefs';
import { useNav } from '../hooks/useNavigation';
import { useMessagesLocale, type StringKey } from '../i18n/strings';
import { dayKey, formatDayLabel } from '../lib/format';
import { haptic } from '../motion/transitions';
import type { Envelope } from '../lib/envelope';

const REACTIONS = ['thumbsUp', 'heart', 'laugh', 'wow', 'sad', 'pray'] as const;

export const ConversationScreen: React.FC<{ id: string; compact: boolean }> = ({ id, compact }) => {
  const { t, lang } = useMessagesLocale();
  const data = useMessagesData();
  const nav = useNav();
  const toast = useToast();
  const { prefs } = usePrefs();
  const { startCall, signalingState } = useCall();
  const conv = data.conversations.find((c) => c.id === id);
  const convo = useConversation(conv);
  const myId = data.me?.id || '';

  const [draft, setDraft] = useState('');
  const [ctx, setCtx] = useState<ComposerContext | null>(null);
  const [replyTo, setReplyTo] = useState<UiMessage | null>(null);
  const [attachment, setAttachment] = useState<SchoolDocument | null>(null);
  const [menu, setMenu] = useState<{ msg: UiMessage; anchor: MenuAnchor } | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [picker, setPicker] = useState(false);
  const [forward, setForward] = useState<UiMessage[] | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [keyChanged, setKeyChanged] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const [enterIds, setEnterIds] = useState<Set<string>>(new Set());
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const prevCount = useRef(0);
  const prevHeight = useRef(0);

  /* ---- E2EE identity check (warns when the peer's key changed since last verified) */
  useEffect(() => {
    if (!conv?.peer?.publicKeyE2ee) return;
    let alive = true;
    checkPeerKeyFingerprint(conv.peer.id, conv.peer.publicKeyE2ee).then((r) => { if (alive) setKeyChanged(r.changed); }).catch(() => {});
    return () => { alive = false; };
  }, [conv?.peer?.id, conv?.peer?.publicKeyE2ee]);

  /* ---- scrolling: stick to bottom for new messages, preserve offset when loading older ones */
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const grew = convo.messages.length - prevCount.current;
    if (grew > 0 && prevHeight.current && el.scrollTop < 80 && prevCount.current) {
      el.scrollTop = el.scrollHeight - prevHeight.current + el.scrollTop;
    } else if (atBottom || prevCount.current === 0) {
      el.scrollTop = el.scrollHeight;
    }
    if (prevCount.current && grew > 0 && grew < 4) {
      const fresh = convo.messages.slice(-grew).map((m) => m.id);
      setEnterIds(new Set(fresh));
    }
    prevCount.current = convo.messages.length;
    prevHeight.current = el.scrollHeight;
  }, [convo.messages]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setDraft(''); setCtx(null); setReplyTo(null); setAttachment(null); setSelecting(false); setSelected([]); prevCount.current = 0; }, [id]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 120);
    if (el.scrollTop < 40 && convo.hasOlder && !convo.loadingOlder) void convo.loadOlder();
  };
  const jumpToLatest = () => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: prefs.reduceMotion ? 'auto' : 'smooth' });

  const nameOf = (senderId: string) => (senderId === myId ? t('you') : conv?.members.find((m) => m.id === senderId)?.fullName || '');
  const mentionNames = useMemo(() => (conv?.members || []).map((m) => m.fullName), [conv?.members]);

  if (!conv) {
    if (data.state === 'loading' || data.state === 'idle') return <div className="shm-screen"><StateView kind="loading" /></div>;
    return <div className="shm-screen"><StateView kind="error" title={t('errorTitle')} body={t('forbiddenBody')} action={{ label: t('back'), onClick: nav.pop }} /></div>;
  }

  const e2eeReady = canEncrypt(conv, data.me?.publicKeyE2ee) && data.hasPrivateKey !== false;
  const disabledReason = conv.isGroup ? t('groupDependency')
    : !conv.peer?.publicKeyE2ee ? t('keyMissingNotice')
    : data.hasPrivateKey === false || !data.me?.publicKeyE2ee ? t('myKeyMissing') : undefined;

  const send = async () => {
    const text = draft.trim();
    if (!text && !attachment) return;
    const env: Envelope = { text };
    if (replyTo) env.reply = { id: replyTo.id, n: nameOf(replyTo.senderId), x: (replyTo.env.text || replyTo.env.att?.title || '').slice(0, 140) };
    if (attachment) env.att = { title: attachment.title };
    const url = attachment ? `/api/documents/${attachment.id}/download` : undefined;
    setDraft(''); setCtx(null); setReplyTo(null); setAttachment(null);
    haptic(6);
    setAtBottom(true);
    await convo.sendMessage(env, url);
    inputRef.current?.focus();
  };

  const startReply = (m: UiMessage) => {
    setReplyTo(m);
    setAttachment(null);
    setCtx({ kind: 'reply', name: nameOf(m.senderId), text: m.decryptError ? t('decryptFailed') : m.env.text || m.env.att?.title || t('documentLabel') });
    inputRef.current?.focus();
  };

  const scrollToMessage = (mid: string) => {
    const node = scrollRef.current?.querySelector<HTMLElement>(`[data-msg-id="${CSS.escape(mid)}"]`);
    if (!node) { toast(t('loadOlder'), { tone: 'warn', icon: 'info' }); return; }
    node.scrollIntoView({ block: 'center', behavior: prefs.reduceMotion ? 'auto' : 'smooth' });
    setHighlight(mid);
    window.setTimeout(() => setHighlight(null), 1300);
  };

  const copy = async (msgs: UiMessage[]) => {
    const txt = msgs.filter((m) => !m.decryptError).map((m) => (msgs.length > 1 ? `${nameOf(m.senderId)}: ${m.env.text}` : m.env.text)).join('\n');
    try { await navigator.clipboard.writeText(txt); toast(t('copied')); } catch { toast(t('errorTitle'), { tone: 'warn' }); }
  };

  const doForward = async (target: typeof conv, msgs: UiMessage[]) => {
    setForward(null);
    try {
      for (const m of msgs) {
        if (m.decryptError) continue;
        await data.send(target, { text: m.env.text, forwarded: true, att: m.env.att }, m.attachmentUrl || undefined);
      }
      toast(t('forwardedOk', { name: target.title }));
    } catch { toast(t('sendFailed'), { tone: 'warn' }); }
  };

  const menuItems = (m: UiMessage): MenuItem[] => {
    const mine = m.senderId === myId;
    const failed = m.localStatus === 'failed';
    const items: MenuItem[] = [];
    if (failed) {
      items.push({ id: 'retry', label: t('retry'), icon: 'refresh', onSelect: () => void convo.retry(m.id) });
      items.push({ id: 'discard', label: t('actDelete'), icon: 'trash', danger: true, onSelect: () => convo.discard(m.id) });
      return items;
    }
    if (!disabledReason) items.push({ id: 'reply', label: t('actReply'), icon: 'reply', onSelect: () => startReply(m) });
    items.push({ id: 'react', label: t('actReact'), icon: 'addReaction', dependency: t('reactionDependency') });
    if (!m.decryptError) {
      items.push({ id: 'fwd', label: t('actForward'), icon: 'forwardMsg', onSelect: () => setForward([m]) });
      items.push({ id: 'copy', label: t('actCopy'), icon: 'copy', onSelect: () => void copy([m]) });
    }
    items.push({ id: 'pin', label: t('actPin'), icon: 'pin', dependency: t('needsServer') });
    if (mine) items.push({ id: 'edit', label: t('actEdit'), icon: 'edit', dependency: t('needsServer') });
    items.push({ id: 'select', label: t('actSelect'), icon: 'select', onSelect: () => { setSelecting(true); setSelected([m.id]); } });
    items.push({ id: 'info', label: t('actInfo'), icon: 'info', onSelect: () => toast(`${t(m.localStatus === 'sent' ? 'sentStatus' : 'pendingStatus')} · ${new Date(m.createdAt).toLocaleString(lang === 'ht' ? 'fr-HT' : 'fr-FR')}`, { icon: 'clock' }) });
    if (mine) items.push({ id: 'del', label: t('actDelete'), icon: 'trash', danger: true, dependency: t('needsServer'), separatorBefore: true });
    return items;
  };

  const reactionBar = menu && !menu.msg.decryptError && menu.msg.localStatus === 'sent' ? (
    <div className="shm-reaction-bar shm-glass shm-glass--overlay" role="group" aria-label={`${t('actReact')} — ${t('unavailable')}`}>
      {REACTIONS.map((r) => (
        <button key={r} type="button" aria-disabled="true" aria-label={`${t('actReact')} — ${t('unavailable')}`} onClick={() => toast(t('reactionDependency'), { tone: 'warn' })}>
          <Icon name={r} size="primary" />
        </button>
      ))}
    </div>
  ) : null;

  const call = (video: boolean) => {
    if (!conv.peer) { toast(t('groupCallDependency'), { tone: 'warn' }); return; }
    if (signalingState !== 'open') { toast(t('signalingOffline'), { tone: 'warn' }); return; }
    void startCall(conv.peer.id, conv.peer.fullName, video ? 'VIDEO' : 'AUDIO');
  };

  /* ---- timeline */
  const rows: React.ReactNode[] = [];
  let lastDay = '';
  convo.messages.forEach((m, i) => {
    const prev = convo.messages[i - 1];
    const dk = dayKey(m.createdAt);
    if (dk !== lastDay) {
      lastDay = dk;
      rows.push(<div key={'d' + dk} className="shm-day" role="separator" aria-label={formatDayLabel(m.createdAt, lang)}><span className="shm-glass shm-glass--secondary">{formatDayLabel(m.createdAt, lang)}</span></div>);
    }
    const first = !prev || prev.senderId !== m.senderId || dayKey(prev.createdAt) !== dk || new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() > 5 * 60000;
    const out = m.senderId === myId;
    rows.push(
      <Bubble
        key={m.id}
        msg={m}
        out={out}
        tail={first}
        first={first}
        senderName={conv.isGroup ? nameOf(m.senderId) : undefined}
        mentions={mentionNames}
        highlight={highlight === m.id}
        enter={enterIds.has(m.id) || m.localStatus === 'pending'}
        selecting={selecting}
        selected={selected.includes(m.id)}
        onToggleSelect={() => setSelected((s) => (s.includes(m.id) ? s.filter((x) => x !== m.id) : [...s, m.id]))}
        onMenu={(anchor) => { if (!selecting) { haptic(10); setMenu({ msg: m, anchor }); } }}
        onQuoteClick={scrollToMessage}
        onRetry={() => void convo.retry(m.id)}
        onSwipeReply={disabledReason ? undefined : () => startReply(m)}
      />,
    );
  });

  const peerRole = conv.peer?.role ? t(`role${conv.peer.role}` as StringKey) : '';
  const subtitle = conv.isGroup ? conv.members.map((m) => (m.id === myId ? t('you') : m.fullName.split(' ')[0])).join(', ') : [peerRole, t('tapForInfo')].filter(Boolean).join(' · ');
  const selectedMsgs = convo.messages.filter((m) => selected.includes(m.id));

  return (
    <div className={`shm-screen${prefs.wallpaper === 'pattern' ? ' shm-wallpaper-pattern' : ''}`} style={{ background: prefs.wallpaper === 'plain' ? 'var(--shm-wallpaper)' : undefined }} aria-label={conv.title}>
      <header className="shm-chat-header shm-glass shm-glass--primary">
        <div className="shm-header__bar">
          {selecting ? (
            <>
              <IconButton icon="close" label={t('cancel')} onClick={() => { setSelecting(false); setSelected([]); }} />
              <div className="shm-header__title shm-header__title--left shm-t-headline" aria-live="polite">{t('selected', { n: selected.length })}</div>
              <IconButton icon="copy" label={t('actCopy')} disabled={!selectedMsgs.length} onClick={() => { void copy(selectedMsgs); setSelecting(false); setSelected([]); }} />
              <IconButton icon="forwardMsg" label={t('actForward')} disabled={!selectedMsgs.length} onClick={() => setForward(selectedMsgs)} />
              <IconButton icon="trash" label={`${t('actDelete')} — ${t('unavailable')}`} disabled={!selectedMsgs.length} onClick={() => toast(t('needsServer'), { tone: 'warn' })} />
            </>
          ) : (
            <>
              {(compact || nav.stack.length > 1) && <IconButton icon="back" label={t('back')} onClick={nav.pop} />}
              <button type="button" className="shm-chat-peer" onClick={() => nav.push({ name: 'conversationInfo', id: conv.id })} aria-label={`${conv.title}, ${t('tapForInfo')}`}>
                <Avatar name={conv.title} src={conv.peer?.avatarUrl} seed={conv.peer?.id || conv.id} size={38} group={conv.isGroup} />
                <span style={{ minWidth: 0, flex: 1 }}>
                  <span className="shm-t-name shm-truncate" style={{ display: 'block' }}>{conv.title}</span>
                  <span className="shm-t-secondary shm-truncate" style={{ display: 'block', fontSize: 12.5 }}>{subtitle}</span>
                </span>
              </button>
              <IconButton icon="videoCall" label={t('callVideo')} onClick={() => call(true)} disabled={conv.isGroup} />
              <IconButton icon="phone" label={t('callAudio')} onClick={() => call(false)} disabled={conv.isGroup} />
            </>
          )}
        </div>
      </header>

      <div ref={scrollRef} className="shm-chat-scroll" onScroll={onScroll} role="log" aria-live="polite" aria-relevant="additions" aria-label={t('tabChats')} id="shm-main" tabIndex={-1}>
        <div className="shm-system"><p><Icon name="lock" size="info" style={{ verticalAlign: '-2px', marginRight: 4 }} />{conv.isGroup ? t('groupDependency') : t('e2eeNotice')}</p></div>
        {keyChanged && conv.peer?.publicKeyE2ee && (
          <div className="shm-system" role="alert">
            <p>
              <Icon name="key" size="info" style={{ verticalAlign: '-2px', marginRight: 4 }} />{t('keyChanged', { name: conv.peer.fullName })}{' '}
              <button type="button" className="shm-link" onClick={async () => { await acceptPeerKeyFingerprint(conv.peer!.id, conv.peer!.publicKeyE2ee!); setKeyChanged(false); }}>{t('acceptKey')}</button>
            </p>
          </div>
        )}
        {!data.online && <div className="shm-system"><p><Icon name="wifiOff" size="info" style={{ verticalAlign: '-2px', marginRight: 4 }} />{t('offlineBanner')}</p></div>}
        {convo.hasOlder && (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 8 }}>
            {convo.loadingOlder ? <span className="shm-spinner" role="status" aria-label={t('loading')} /> : <button type="button" className="shm-btn shm-btn--tonal" style={{ height: 36 }} onClick={() => void convo.loadOlder()}>{t('loadOlder')}</button>}
          </div>
        )}
        {convo.state === 'loading' && (
          <div aria-hidden style={{ padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[62, 44, 70, 38, 55].map((w, i) => <span key={i} className="shm-skeleton" style={{ height: 38, width: `${w}%`, borderRadius: 18, alignSelf: i % 2 ? 'flex-end' : 'flex-start' }} />)}
          </div>
        )}
        {convo.state === 'error' && <StateView kind={data.online ? 'error' : 'offline'} compact action={{ label: t('retry'), onClick: () => void convo.reload() }} />}
        {convo.state === 'forbidden' && <StateView kind="forbidden" compact />}
        {convo.state === 'ready' && !convo.messages.length && (
          <StateView kind="empty" compact icon="chats" title={t('conversationEmpty')} body={e2eeReady ? t('e2eeNotice') : disabledReason} />
        )}
        {rows}
      </div>

      {!atBottom && (
        <button type="button" className="shm-icon-btn shm-glass shm-glass--secondary" style={{ position: 'absolute', right: 12, bottom: 84, zIndex: 7, borderRadius: 22 }} aria-label={t('jumpToLatest')} onClick={jumpToLatest}>
          <Icon name="chevronDown" size="primary" />
        </button>
      )}

      <Composer
        value={draft}
        onChange={setDraft}
        onSend={() => void send()}
        onAttach={() => setPicker(true)}
        onCamera={() => toast(t('deviceUploadDependency'), { tone: 'warn' })}
        onMic={() => toast(t('voiceDependency'), { tone: 'warn' })}
        context={ctx}
        onCancelContext={() => { setCtx(null); setReplyTo(null); setAttachment(null); }}
        disabledReason={disabledReason}
        inputRef={inputRef}
      />

      <ContextMenu
        open={Boolean(menu)}
        anchor={menu?.anchor ?? null}
        items={menu ? menuItems(menu.msg) : []}
        onClose={() => setMenu(null)}
        label={t('more')}
        header={reactionBar}
        onDependency={(txt) => toast(txt, { tone: 'warn' })}
      />
      <DocumentPicker
        open={picker}
        onClose={() => setPicker(false)}
        onDeviceUpload={() => toast(t('deviceUploadDependency'), { tone: 'warn' })}
        onPick={(d) => { setPicker(false); setAttachment(d); setReplyTo(null); setCtx({ kind: 'attachment', title: d.title, subtitle: d.category }); inputRef.current?.focus(); }}
      />
      <ForwardSheet
        open={Boolean(forward)}
        excludeId={undefined}
        onClose={() => setForward(null)}
        onPick={(c) => { const msgs = forward || []; setSelecting(false); setSelected([]); void doForward(c, msgs); }}
      />
    </div>
  );
};
