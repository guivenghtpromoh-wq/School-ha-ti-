import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchList, useMessagesData, type ApiMessage, type Conversation, type LoadState, type UiMessage } from './useMessagesData';
import type { Envelope } from '../lib/envelope';
import { uploadEncryptedAttachment } from '../lib/secure';

const PAGE = 50;

/** Pages are counted from the newest message (`latest=true`), as the messaging API expects. */
function fetchPage(conversationId: string, page: number) {
  return fetchList<ApiMessage>(`/conversations/${encodeURIComponent(conversationId)}/messages?latest=true&page=${page}&limit=${PAGE}&paginated=true`);
}

export function useConversation(conv: Conversation | undefined) {
  const { decrypt, send, putCache, onIncoming, online, me, markRead, trust, checkTrust } = useMessagesData();
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [state, setState] = useState<LoadState>('idle');
  /** Next older page to fetch (0 = none). */
  const [olderPage, setOlderPage] = useState<number>(0);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [uploading, setUploading] = useState<{ name: string } | null>(null);
  const convRef = useRef(conv);
  convRef.current = conv;

  const trustState = conv ? trust[conv.id] : undefined;
  const trusted = trustState?.status === 'trusted';

  // Messages are only decrypted once every member's key is verified.
  useEffect(() => {
    if (conv && !trust[conv.id]) void checkTrust(conv);
  }, [conv?.id, conv?.members.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const decryptAll = useCallback(async (raw: ApiMessage[], c: Conversation) => Promise.all(raw.map((m) => decrypt(m, c))), [decrypt]);

  const loadLatest = useCallback(async (initial: boolean) => {
    const c = convRef.current;
    if (!c) return;
    if (initial) setState('loading');
    try {
      const page = await fetchPage(c.id, 1);
      const dec = await decryptAll(page.data, c);
      setMessages((prev) => {
        const known = new Map(prev.filter((m) => m.localStatus === 'sent').map((m) => [m.id, m]));
        for (const m of dec) known.set(m.id, m);
        const local = prev.filter((m) => m.localStatus !== 'sent');
        const merged = [...known.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        return [...merged, ...local];
      });
      const pages = Math.ceil(page.total / PAGE);
      setOlderPage((p) => (initial ? (pages > 1 ? 2 : 0) : p || (pages > 1 ? 2 : 0)));
      setState('ready');
    } catch (err: any) {
      const msg = String(err?.message || '');
      setState(/autoris|interdit|réservé|introuvable/i.test(msg) ? 'forbidden' : 'error');
    }
  }, [decryptAll]);

  const loadOlder = useCallback(async () => {
    const c = convRef.current;
    if (!c || olderPage < 2 || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await fetchPage(c.id, olderPage);
      const dec = await decryptAll(page.data, c);
      setMessages((prev) => {
        const ids = new Set(prev.map((m) => m.id));
        return [...dec.filter((m) => !ids.has(m.id)), ...prev];
      });
      setOlderPage((p) => (p < Math.ceil(page.total / PAGE) ? p + 1 : 0));
    } finally {
      setLoadingOlder(false);
    }
  }, [olderPage, loadingOlder, decryptAll]);

  useEffect(() => {
    setMessages([]);
    setOlderPage(0);
    if (conv && trusted) void loadLatest(true);
    else setState('idle');
  }, [conv?.id, trusted]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => onIncoming((id) => {
    if (trusted && (id === '*' || id === convRef.current?.id)) void loadLatest(false);
  }), [onIncoming, loadLatest, trusted]);

  // Server-side read state (POST /conversations/:id/read) while the conversation is visible.
  useEffect(() => {
    if (conv && trusted && state === 'ready' && document.visibilityState === 'visible' && conv.unread > 0) void markRead(conv.id);
  }, [conv?.id, conv?.unread, trusted, state, messages.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (conv) putCache(conv.id, messages.filter((m) => m.localStatus === 'sent'));
  }, [messages, conv, putCache]);

  /** Sends text and, optionally, a file encrypted on this device before upload. */
  const sendMessage = useCallback(async (env: Envelope, file?: File) => {
    const c = convRef.current;
    if (!c || !me) return;
    const tempId = 'local_' + crypto.randomUUID();
    const optimistic: UiMessage = {
      id: tempId, conversationId: c.id, senderId: me.id, ciphertext: '', iv: '',
      attachmentMimeType: file ? file.type : null, attachmentFileName: file ? file.name : null,
      pendingFile: file ? { name: file.name, size: file.size, mimeType: file.type } : undefined,
      createdAt: new Date().toISOString(), env, localStatus: online ? 'pending' : 'failed', retry: { env, file },
    };
    setMessages((prev) => [...prev, optimistic]);
    if (!online) return;
    try {
      let attachment: { url: string } | undefined;
      if (file) {
        setUploading({ name: file.name });
        const up = await uploadEncryptedAttachment(file, c.id, { isGroup: c.isGroup, members: c.members, peerId: c.peer?.id, peerPublicKey: c.peer?.publicKeyE2ee }, me, () => convRef.current?.id === c.id);
        attachment = { url: up.attachmentUrl };
        setUploading(null);
      }
      const saved = await send(c, env, attachment);
      const full: UiMessage = file && attachment
        ? { ...saved, attachmentUrl: attachment.url, attachmentMimeType: saved.attachmentMimeType || file.type, attachmentFileName: saved.attachmentFileName || file.name }
        : saved;
      setMessages((prev) => [...prev.filter((m) => m.id !== tempId && m.id !== saved.id), full]
        .sort((a, b) => (a.localStatus === 'sent' && b.localStatus !== 'sent' ? -1 : a.localStatus !== 'sent' && b.localStatus === 'sent' ? 1 : a.createdAt.localeCompare(b.createdAt))));
    } catch (err) {
      setUploading(null);
      setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, localStatus: 'failed' } : m)));
      throw err;
    }
  }, [me, online, send]);

  const retry = useCallback(async (localId: string) => {
    const m = messages.find((x) => x.id === localId);
    if (!m?.retry) return;
    setMessages((prev) => prev.filter((x) => x.id !== localId));
    await sendMessage(m.retry.env, m.retry.file).catch(() => undefined);
  }, [messages, sendMessage]);

  const discard = useCallback((localId: string) => setMessages((prev) => prev.filter((x) => x.id !== localId)), []);

  return {
    messages, state, trust: trustState, trusted, reload: () => loadLatest(true), loadOlder, hasOlder: olderPage >= 2,
    loadingOlder, sendMessage, retry, discard, uploading,
  };
}
