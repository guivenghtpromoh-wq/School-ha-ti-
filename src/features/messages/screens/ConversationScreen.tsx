import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../../../api/client';
import { useCall } from '../../../components/CallModal';
import { Icon } from '../icons/Icon';
import { Avatar, IconButton, StateView } from '../components/primitives';
import { ContextMenu, useToast, type MenuAnchor, type MenuItem } from '../components/overlays';
import { Bubble } from '../components/Bubble';
import { Composer, type ComposerContext } from '../components/Composer';
import { DocumentPicker, ForwardSheet, type SchoolDocument } from '../components/Pickers';
import { canEncrypt, useMessagesData, type PendingKey, type UiMessage } from '../hooks/useMessagesData';
import { useConversation } from '../hooks/useConversation';
import { usePrefs } from '../hooks/usePrefs';
import { useNav } from '../hooks/useNavigation';
import { useMessagesLocale, type StringKey } from '../i18n/strings';
import { dayKey, formatDayLabel, safetyBlocks } from '../lib/format';
import { MAX_ATTACHMENT_BYTES } from '../lib/secure';
import { isEncryptedAttachment } from '../components/SecureAttachment';
import { useGroupCall } from '../components/groupCall';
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
  const [editingMessage, setEditingMessage] = useState<UiMessage | null>(null);
  const [attachment, setAttachment] = useState<SchoolDocument | null>(null);
  const [menu, setMenu] = useState<{ msg: UiMessage; anchor: MenuAnchor } | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [picker, setPicker] = useState(false);
  const [forward, setForward] = useState<UiMessage[] | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [recording, setRecording] = useState<{ seconds: number } | null>(null);
  const [accepting, setAccepting] = useState<string | null>(null);
  const [peerPresence, setPeerPresence] = useState<{ online: boolean; lastSeenAt: string | null; hidden?: boolean } | null>(null);
  const recRef = useRef<{ rec: MediaRecorder; chunks: Blob[]; stream: MediaStream; timer: number; cancel: boolean } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const groupCall = useGroupCall();
  const [atBottom, setAtBottom] = useState(true);
  const [enterIds, setEnterIds] = useState<Set<string>>(new Set());
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const prevCount = useRef(0);
  const prevHeight = useRef(0);

  // Stop any voice recording when leaving the conversation.
  useEffect(() => () => {
    const r = recRef.current;
    if (!r) return;
    r.cancel = true;
    window.clearInterval(r.timer);
    try { r.rec.stop(); } catch { /* already stopped */ }
    r.stream.getTracks().forEach((tr) => tr.stop());
  }, [id]);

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

  useEffect(() => { setDraft(''); setCtx(null); setReplyTo(null); setEditingMessage(null); setAttachment(null); setFile(null); setSelecting(false); setSelected([]); prevCount.current = 0; }, [id]);
  useEffect(() => {
    let active = true;
    setPeerPresence(null);
    if (!conv?.peer?.id) return () => { active = false; };
    apiFetch(`/messaging/presence/${encodeURIComponent(conv.peer.id)}`).then((result: any) => { if (active) setPeerPresence(result); }).catch(() => { if (active) setPeerPresence(null); });
    return () => { active = false; };
  }, [conv?.peer?.id]);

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

  const trust = convo.trust;
  const e2eeReady = canEncrypt(conv, data.me?.publicKeyE2ee) && data.hasPrivateKey !== false;
  const disabledReason = data.hasPrivateKey === false || !data.me?.publicKeyE2ee ? t('myKeyMissing')
    : conv.isGroup && conv.members.length < 3 ? t('groupTooSmall')
    : !canEncrypt(conv, data.me?.publicKeyE2ee) ? (conv.isGroup ? t('groupKeysMissing') : t('keyMissingNotice'))
    : !convo.trusted ? t('verifyBeforeSending') : undefined;

  /** A file chosen on this device: encrypted locally, then uploaded as an opaque container. */
  const pickFile = (f?: File) => {
    if (!f) return;
    if (f.size > MAX_ATTACHMENT_BYTES) { toast(t('fileTooLarge'), { tone: 'warn' }); return; }
    if (f.size < 1) { toast(t('fileEmpty'), { tone: 'warn' }); return; }
    setFile(f); setAttachment(null); setReplyTo(null);
    setCtx({ kind: 'attachment', title: f.name, subtitle: t('encryptedOnDevice') });
    inputRef.current?.focus();
  };

  const startVoice = async () => {
    if (disabledReason) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { toast(t('voiceUnsupported'), { tone: 'warn' }); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const state = { rec, chunks: [] as Blob[], stream, timer: 0, cancel: false };
      rec.ondataavailable = (e) => { if (e.data.size) state.chunks.push(e.data); };
      rec.onstop = () => {
        window.clearInterval(state.timer);
        stream.getTracks().forEach((tr) => tr.stop());
        recRef.current = null;
        setRecording(null);
        if (state.cancel || !state.chunks.length) return;
        const type = (rec.mimeType || mime || 'audio/webm').split(';')[0];
        const ext = type.includes('ogg') ? '.ogg' : type.includes('mp4') ? '.m4a' : '.webm';
        const blob = new Blob(state.chunks, { type });
        if (blob.size > MAX_ATTACHMENT_BYTES) { toast(t('fileTooLarge'), { tone: 'warn' }); return; }
        const voice = new File([blob], `note-vocale-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}${ext}`, { type });
        setAtBottom(true);
        convo.sendMessage({ text: '' }, voice).catch(() => toast(t('sendFailed'), { tone: 'warn' }));
      };
      rec.start(250);
      const started = Date.now();
      // Voice notes are capped at 5 minutes.
      state.timer = window.setInterval(() => {
        const sec = Math.floor((Date.now() - started) / 1000);
        setRecording({ seconds: sec });
        if (sec >= 300) rec.stop();
      }, 500);
      recRef.current = state;
      setRecording({ seconds: 0 });
      haptic(8);
    } catch {
      toast(t('micDenied'), { tone: 'warn' });
    }
  };
  const stopVoice = (cancel: boolean) => {
    const r = recRef.current;
    if (!r) return;
    r.cancel = cancel;
    try { r.rec.stop(); } catch { /* already stopped */ }
  };

  const send = async () => {
    const text = draft.trim();
    if (!text && !attachment && !file) return;
    const env: Envelope = { text };
    if (editingMessage) {
      const target = editingMessage;
      setDraft(''); setEditingMessage(null); setCtx(null);
      try { await data.editMessage(conv, target.id, env); await convo.reload(); toast(t('edited')); }
      catch { setDraft(text); setEditingMessage(target); toast(t('actionFailed'), { tone: 'warn' }); }
      inputRef.current?.focus();
      return;
    }
    if (replyTo) env.reply = { id: replyTo.id, n: nameOf(replyTo.senderId), x: (replyTo.env.text || replyTo.env.att?.title || '').slice(0, 140) };
    if (attachment) env.att = { title: attachment.title };
    const url = attachment ? `/api/documents/${attachment.id}/download` : undefined;
    const pending = file;
    setDraft(''); setCtx(null); setReplyTo(null); setAttachment(null); setFile(null);
    haptic(6);
    setAtBottom(true);
    try {
      if (url) await data.send(conv, env, { url }).then(() => convo.reload());
      else await convo.sendMessage(env, pending || undefined);
    } catch (err: any) {
      const code = String(err?.message || '');
      toast(t(code === 'FILE_TOO_LARGE' ? 'fileTooLarge' : code === 'FILE_TYPE' ? 'fileTypeRefused' : code === 'KEY_NOT_VERIFIED' ? 'verifyBeforeSending' : 'sendFailed'), { tone: 'warn' });
    }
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
        // Encrypted files are sealed for this conversation's members only, so they are not forwarded.
        const url = m.attachmentUrl && !isEncryptedAttachment(m.attachmentUrl) ? m.attachmentUrl : undefined;
        if (m.env.text || url) await data.send(target, { text: m.env.text, forwarded: true, att: m.env.att }, url ? { url } : undefined);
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
    items.push({ id: 'pin', label: t('actPin'), icon: 'pin', onSelect: async () => { try { await apiFetch(`/messages/${encodeURIComponent(m.id)}/pin`, { method: 'PUT' }); toast(t('saved')); } catch { toast(t('actionFailed'), { tone: 'warn' }); } } });
    if (!mine) {
      items.push({ id: 'report', label: t('actReport'), icon: 'alertCircle', onSelect: async () => {
        try {
          await apiFetch('/messaging/reports', { method: 'POST', body: JSON.stringify({ reportedUserId: m.senderId, conversationId: conv.id, messageId: m.id, reason: 'OTHER' }) });
          toast(t('reportSent'));
        } catch { toast(t('actionFailed'), { tone: 'warn' }); }
      } });
      items.push({ id: 'block', label: t('actBlock'), icon: 'block', danger: true, onSelect: async () => {
        try {
          await apiFetch(`/messaging/blocks/${encodeURIComponent(m.senderId)}`, { method: 'PUT' });
          toast(t('userBlocked'));
        } catch { toast(t('actionFailed'), { tone: 'warn' }); }
      } });
    }
    if (mine) {
      if (!m.deletedAt && !m.attachmentUrl) items.push({ id: 'edit', label: t('actEdit'), icon: 'edit', onSelect: () => {
        setEditingMessage(m); setReplyTo(null); setAttachment(null); setFile(null); setDraft(m.env.text); setCtx({ kind: 'edit', text: m.env.text }); inputRef.current?.focus();
      } });
      items.push({ id: 'delete-everyone', label: t('actDelete'), icon: 'trash', danger: true, onSelect: async () => {
        if (!window.confirm(t('deleteForEveryoneConfirm'))) return;
        try {
          await apiFetch(`/messages/${encodeURIComponent(m.id)}/everyone`, { method: 'DELETE' });
          await convo.reload();
          toast(t('deletedMsg'));
        } catch { toast(t('actionFailed'), { tone: 'warn' }); }
      } });
    }
    items.push({ id: 'star', label: t('favorite'), icon: 'favorite', onSelect: async () => { try { await apiFetch(`/messages/${encodeURIComponent(m.id)}/star`, { method: 'PUT' }); toast(t('saved')); } catch { toast(t('actionFailed'), { tone: 'warn' }); } } });
    items.push({ id: 'select', label: t('actSelect'), icon: 'select', onSelect: () => { setSelecting(true); setSelected([m.id]); } });
    items.push({ id: 'info', label: t('actInfo'), icon: 'info', onSelect: () => {
      const when = new Date(m.createdAt).toLocaleString(lang === 'ht' ? 'fr-HT' : 'fr-FR');
      const reads = m.readReceiptCount ?? 0;
      const status = m.localStatus !== 'sent' ? t('pendingStatus')
        : !mine ? t('receivedStatus')
        : reads ? (conv.isGroup ? t('readByN', { n: reads }) : t('readStatus')) : t('sentStatus');
      toast(`${status} · ${when}`, { icon: 'clock' });
    } });
    if (mine) items.push({ id: 'del', label: t('actDelete'), icon: 'trash', danger: true, dependency: t('needsServer'), separatorBefore: true });
    return items;
  };

  const reactionBar = menu && !menu.msg.decryptError && menu.msg.localStatus === 'sent' ? (
    <div className="shm-reaction-bar shm-glass shm-glass--overlay" role="group" aria-label={t('actReact')}>
      {REACTIONS.map((r, index) => {
        const emoji = ['👍', '❤️', '😂', '😮', '😢', '🙏'][index];
        return (
          <button key={r} type="button" aria-label={`${t('actReact')} ${emoji}`} onClick={async () => {
            try {
              await apiFetch(`/messages/${encodeURIComponent(menu.msg.id)}/reaction`, { method: 'PUT', body: JSON.stringify({ emoji }) });
              setMenu(null);
              toast(t('saved'));
            } catch { toast(t('actionFailed'), { tone: 'warn' }); }
          }}>
            <Icon name={r} size="primary" />
          </button>
        );
      })}
    </div>
  ) : null;

  const call = (video: boolean) => {
    if (!convo.trusted) { toast(t('verifyBeforeCalling'), { tone: 'warn' }); return; }
    if (conv.isGroup) { groupCall.start(conv.id, video ? 'VIDEO' : 'AUDIO'); return; }
    if (!conv.peer) return;
    if (signalingState !== 'open') { toast(t('signalingOffline'), { tone: 'warn' }); return; }
    void startCall(conv.peer.id, conv.peer.fullName, video ? 'VIDEO' : 'AUDIO');
  };

  const accept = async (k: PendingKey) => {
    setAccepting(k.id);
    try { await data.acceptKey(conv, k); toast(t('keyAccepted', { name: k.name })); }
    catch (err: any) { toast(String(err?.message || t('actionFailed')), { tone: 'warn' }); }
    finally { setAccepting(null); }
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
        onSwipeReply={disabledReason || m.deletedAt ? undefined : () => startReply(m)}
        deleted={Boolean(m.deletedAt)}
        edited={Boolean(m.editedAt)}
      />,
    );
  });

  const peerRole = conv.peer?.role ? t(`role${conv.peer.role}` as StringKey) : '';
  const presenceLabel = peerPresence?.hidden ? '' : peerPresence?.online ? t('online') : peerPresence?.lastSeenAt ? t('lastSeenAt').replace('{time}', new Date(peerPresence.lastSeenAt).toLocaleString(lang === 'ht' ? 'fr-HT' : 'fr-FR')) : '';
  const subtitle = conv.isGroup ? conv.members.map((m) => (m.id === myId ? t('you') : m.fullName.split(' ')[0])).join(', ') : [presenceLabel || peerRole, t('tapForInfo')].filter(Boolean).join(' · ');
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
              <IconButton icon="videoCall" label={t('callVideo')} onClick={() => call(true)} />
              <IconButton icon="phone" label={t('callAudio')} onClick={() => call(false)} />
            </>
          )}
        </div>
      </header>

      <div ref={scrollRef} className="shm-chat-scroll" onScroll={onScroll} role="log" aria-live="polite" aria-relevant="additions" aria-label={t('tabChats')} id="shm-main" tabIndex={-1}>
        <div className="shm-system"><p><Icon name="lock" size="info" style={{ verticalAlign: '-2px', marginRight: 4 }} />{conv.isGroup ? t('groupE2eeNote') : t('e2eeNotice')}</p></div>
        {trust?.status === 'pending' && <TrustCard pending={trust.pending} myFingerprint={data.myFingerprint} busy={accepting} onAccept={(k) => void accept(k)} />}
        {trust?.status === 'missing' && <StateView kind="dependency" compact icon="key" title={t('keyMissingTitle')} body={t('keyMissingMembers', { names: trust.names.join(', ') })} />}
        {trust?.status === 'error' && <StateView kind="error" compact title={t('trustErrorTitle')} body={trust.message || t('errorBody')} action={{ label: t('retry'), onClick: () => void data.checkTrust(conv) }} />}
        {!trust && <div style={{ display: 'flex', justifyContent: 'center', padding: 16 }}><span className="shm-spinner" role="status" aria-label={t('verifyingKeys')} /></div>}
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
        {convo.uploading && (
          <div className="shm-upload shm-glass shm-glass--secondary" role="status">
            <span className="shm-spinner" style={{ width: 16, height: 16 }} />{t('encryptingUpload')} · <span className="shm-truncate">{convo.uploading.name}</span>
          </div>
        )}
        {convo.state === 'ready' && !convo.messages.length && (
          <StateView kind="empty" compact icon="chats" title={t('conversationEmpty')} body={e2eeReady ? (conv.isGroup ? t('groupE2eeNote') : t('e2eeNotice')) : disabledReason} />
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
        onCamera={() => cameraInput.current?.click()}
        onMic={() => void startVoice()}
        context={ctx}
        onCancelContext={() => { setCtx(null); setReplyTo(null); setEditingMessage(null); setAttachment(null); setFile(null); }}
        disabledReason={disabledReason}
        inputRef={inputRef}
        recording={recording ? { seconds: recording.seconds, onStop: () => stopVoice(false), onCancel: () => stopVoice(true) } : null}
      />
      <input ref={fileInput} type="file" hidden onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ''; }} />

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
        onDeviceUpload={(kind) => {
          setPicker(false);
          if (kind === 'camera') { cameraInput.current?.click(); return; }
          if (fileInput.current) { fileInput.current.accept = kind === 'photo' ? 'image/*,video/*' : ''; fileInput.current.click(); }
        }}
        onPick={(d) => { setPicker(false); setAttachment(d); setFile(null); setReplyTo(null); setCtx({ kind: 'attachment', title: d.title, subtitle: d.category }); inputRef.current?.focus(); }}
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

/** First contact or key change: the user must compare and confirm each member's safety number. */
const TrustCard: React.FC<{ pending: PendingKey[]; myFingerprint: string | null; busy: string | null; onAccept: (k: PendingKey) => void }> = ({ pending, myFingerprint, busy, onAccept }) => {
  const { t } = useMessagesLocale();
  const [showMine, setShowMine] = useState(false);
  const changed = pending.some((p) => p.previousFingerprint);
  return (
    <section className="shm-trust" role="alert" aria-labelledby="shm-trust-title">
      <span className="shm-state__art" style={{ margin: '0 auto 8px' }}><Icon name={changed ? 'alertCircle' : 'fingerprint'} size={34} /></span>
      <h2 id="shm-trust-title" className="shm-t-headline" style={{ margin: '0 0 6px' }}>{t(changed ? 'keyChangedTitle' : 'verifyKeysTitle')}</h2>
      <p className="shm-t-secondary" style={{ margin: '0 0 12px' }}>{t(changed ? 'keyChangedBody' : 'verifyKeysBody')}</p>
      {pending.map((p) => (
        <div key={p.id} className="shm-trust__peer">
          <span className="shm-t-name">{p.name}{p.previousFingerprint ? ` · ${t('keyChangedShort')}` : ''}</span>
          {p.previousFingerprint && (
            <span className="shm-t-secondary">{t('previousFingerprint')} : <span style={{ textDecoration: 'line-through' }}>{safetyBlocks(p.previousFingerprint).slice(0, 4).join(' ')}…</span></span>
          )}
          <span className="shm-trust__fp" aria-label={t('fingerprintOf', { name: p.name })}>{safetyBlocks(p.currentFingerprint).join(' ')}</span>
          <button type="button" className="shm-btn shm-btn--primary" disabled={busy === p.id} onClick={() => onAccept(p)}>
            {busy === p.id ? <span className="shm-spinner" /> : t('confirmFingerprint')}
          </button>
        </div>
      ))}
      <div className="shm-trust__peer">
        <button type="button" className="shm-link" onClick={() => setShowMine((v) => !v)}>{t(showMine ? 'hideMyFingerprint' : 'showMyFingerprint')}</button>
        {showMine && (myFingerprint ? <span className="shm-trust__fp">{safetyBlocks(myFingerprint).join(' ')}</span> : <span className="shm-t-secondary">{t('myKeyMissing')}</span>)}
      </div>
      <p className="shm-t-secondary" style={{ margin: '8px 0 0', fontSize: 13 }}>{t('verifyHowTo')}</p>
    </section>
  );
};
