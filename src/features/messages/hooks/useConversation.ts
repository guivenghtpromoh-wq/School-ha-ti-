import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchList, useMessagesData, type ApiMessage, type Conversation, type LoadState, type UiMessage } from './useMessagesData';
import type { Envelope } from '../lib/envelope';
import { usePrefs } from './usePrefs';

const PAGE = 50;

export function useConversation(conv: Conversation | undefined) {
  const { decrypt, send, putCache, onIncoming, online, me } = useMessagesData();
  const { markRead } = usePrefs();
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [state, setState] = useState<LoadState>('idle');
  const [olderPage, setOlderPage] = useState<number>(0);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const convRef = useRef(conv);
  convRef.current = conv;

  const decryptAll = useCallback(async (raw: ApiMessage[], c: Conversation) => Promise.all(raw.map((m) => decrypt(m, c))), [decrypt]);

  const loadLatest = useCallback(async (initial: boolean) => {
    const c = convRef.current;
    if (!c) return;
    if (initial) setState('loading');
    try {
      const head = await fetchList<ApiMessage>(`/conversations/${encodeURIComponent(c.id)}/messages?page=1&limit=1`);
      const total = head.total;
      if (total === 0) {
        setMessages((prev) => prev.filter((m) => m.localStatus !== 'sent'));
        setOlderPage(0);
        setState('ready');
        return;
      }
      const lastPage = Math.max(1, Math.ceil(total / PAGE));
      const page = await fetchList<ApiMessage>(`/conversations/${encodeURIComponent(c.id)}/messages?page=${lastPage}&limit=${PAGE}`);
      let rows = page.data;
      // If the last page is very short, also include the previous one for context.
      let older = lastPage - 1;
      if (rows.length < 15 && older >= 1) {
        const prevPage = await fetchList<ApiMessage>(`/conversations/${encodeURIComponent(c.id)}/messages?page=${older}&limit=${PAGE}`);
        rows = [...prevPage.data, ...rows];
        older -= 1;
      }
      const dec = await decryptAll(rows, c);
      setMessages((prev) => {
        const known = new Map(prev.filter((m) => m.localStatus === 'sent').map((m) => [m.id, m]));
        for (const m of dec) known.set(m.id, m);
        const local = prev.filter((m) => m.localStatus !== 'sent');
        const merged = [...known.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        return [...merged, ...local];
      });
      setOlderPage((p) => (initial ? older : Math.min(p, older)));
      setState('ready');
    } catch (err: any) {
      const msg = String(err?.message || '');
      setState(/autoris|interdit|réservé/i.test(msg) ? 'forbidden' : 'error');
    }
  }, [decryptAll]);

  const loadOlder = useCallback(async () => {
    const c = convRef.current;
    if (!c || olderPage < 1 || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await fetchList<ApiMessage>(`/conversations/${encodeURIComponent(c.id)}/messages?page=${olderPage}&limit=${PAGE}`);
      const dec = await decryptAll(page.data, c);
      setMessages((prev) => {
        const ids = new Set(prev.map((m) => m.id));
        return [...dec.filter((m) => !ids.has(m.id)), ...prev];
      });
      setOlderPage((p) => p - 1);
    } finally {
      setLoadingOlder(false);
    }
  }, [olderPage, loadingOlder, decryptAll]);

  useEffect(() => {
    setMessages([]);
    setOlderPage(0);
    if (conv) void loadLatest(true);
  }, [conv?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => onIncoming((id) => {
    if (id === '*' || id === convRef.current?.id) void loadLatest(false);
  }), [onIncoming, loadLatest]);

  // Local read tracking (the API exposes no read-receipt mutation yet).
  useEffect(() => {
    const sent = messages.filter((m) => m.localStatus === 'sent');
    const last = sent[sent.length - 1];
    if (conv && last && document.visibilityState === 'visible') markRead(conv.id, last.createdAt);
  }, [messages, conv, markRead]);

  useEffect(() => {
    if (conv) putCache(conv.id, messages.filter((m) => m.localStatus === 'sent'));
  }, [messages, conv, putCache]);

  const sendMessage = useCallback(async (env: Envelope, attachmentUrl?: string) => {
    const c = convRef.current;
    if (!c || !me) return;
    const tempId = 'local_' + crypto.randomUUID();
    const optimistic: UiMessage = {
      id: tempId, conversationId: c.id, senderId: me.id, ciphertext: '', iv: '', attachmentUrl: attachmentUrl || '',
      createdAt: new Date().toISOString(), env, localStatus: online ? 'pending' : 'failed', retry: { env, attachmentUrl },
    };
    setMessages((prev) => [...prev, optimistic]);
    if (!online) return;
    try {
      const saved = await send(c, env, attachmentUrl);
      setMessages((prev) => [...prev.filter((m) => m.id !== tempId && m.id !== saved.id), saved]
        .sort((a, b) => (a.localStatus === 'sent' && b.localStatus !== 'sent' ? -1 : a.localStatus !== 'sent' && b.localStatus === 'sent' ? 1 : a.createdAt.localeCompare(b.createdAt))));
    } catch {
      setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, localStatus: 'failed' } : m)));
    }
  }, [me, online, send]);

  const retry = useCallback(async (localId: string) => {
    const m = messages.find((x) => x.id === localId);
    if (!m?.retry) return;
    setMessages((prev) => prev.filter((x) => x.id !== localId));
    await sendMessage(m.retry.env, m.retry.attachmentUrl);
  }, [messages, sendMessage]);

  const discard = useCallback((localId: string) => setMessages((prev) => prev.filter((x) => x.id !== localId)), []);

  return { messages, state, reload: () => loadLatest(true), loadOlder, hasOlder: olderPage >= 1, loadingOlder, sendMessage, retry, discard };
}
