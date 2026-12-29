import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { useCall } from '../../../components/CallModal';
import { apiFetch, decryptE2EEMessage, encryptE2EEMessage, getPrivateKey } from '../../../api/client';
import { decodeEnvelope, encodeEnvelope, type Envelope } from '../lib/envelope';
import { useDocumentVisible, useOnline } from './useEnvironment';

/* ------------------------------------------------------------------ Types (mirror the existing API) */

export interface Member {
  id: string;
  fullName: string;
  role: string | null;
  avatarUrl?: string | null;
  publicKeyE2ee?: string | null;
}

export interface ApiConversation {
  id: string;
  organizationId: string;
  isGroup: boolean;
  name: string;
  createdAt?: string;
  members: Member[];
}

export interface ApiMessage {
  id: string;
  conversationId: string;
  senderId: string;
  ciphertext: string;
  iv: string;
  senderPublicKey?: string;
  attachmentUrl?: string;
  isRead?: boolean;
  createdAt: string;
}

export type LocalStatus = 'pending' | 'failed' | 'sent';

export interface UiMessage extends ApiMessage {
  env: Envelope;
  decryptError?: boolean;
  localStatus: LocalStatus;
  /** Retry payload for failed sends. */
  retry?: { env: Envelope; attachmentUrl?: string };
}

export interface Conversation extends ApiConversation {
  peer: Member | null;
  title: string;
  last: UiMessage | null;
  total: number;
  previewLoaded: boolean;
}

export type LoadState = 'idle' | 'loading' | 'ready' | 'error' | 'forbidden';

export const DECRYPT_FAILED_SENTINEL = '[Message chiffré illisible]';

/* ------------------------------------------------------------------ Crypto helpers */

export function canEncrypt(conv: Pick<Conversation, 'isGroup' | 'peer'>, myPublicKey?: string | null): boolean {
  return !conv.isGroup && Boolean(conv.peer?.publicKeyE2ee) && Boolean(myPublicKey);
}

async function decryptOne(m: ApiMessage, conv: ApiConversation, myId: string, myKey: CryptoKey | null): Promise<UiMessage> {
  const base = { ...m, localStatus: 'sent' as LocalStatus };
  if (!myKey || conv.isGroup) return { ...base, env: { text: '' }, decryptError: true };
  const peer = conv.members.find((x) => x.id !== myId);
  // Incoming: the sender's key at send time. Outgoing: the peer's current key (ECDH is symmetric).
  const counterpartKey = m.senderId === myId ? peer?.publicKeyE2ee : m.senderPublicKey || peer?.publicKeyE2ee;
  if (!counterpartKey) return { ...base, env: { text: '' }, decryptError: true };
  const plain = await decryptE2EEMessage(m.ciphertext, m.iv, myKey, counterpartKey);
  if (plain === DECRYPT_FAILED_SENTINEL) return { ...base, env: { text: '' }, decryptError: true };
  return { ...base, env: decodeEnvelope(plain) };
}

/* ------------------------------------------------------------------ Context */

interface DataValue {
  me: { id: string; name: string; publicKeyE2ee?: string | null; role?: string } | null;
  hasPrivateKey: boolean | null;
  state: LoadState;
  error: string | null;
  conversations: Conversation[];
  reload: () => Promise<void>;
  refreshPreview: (conversationId: string) => Promise<void>;
  openDirect: (recipientId: string) => Promise<Conversation>;
  decrypt: (m: ApiMessage, conv: ApiConversation) => Promise<UiMessage>;
  send: (conv: Conversation, env: Envelope, attachmentUrl?: string) => Promise<UiMessage>;
  /** Plaintext cache of decrypted messages on this device (for local search, shared links). */
  cache: Map<string, UiMessage[]>;
  cacheVersion: number;
  putCache: (conversationId: string, msgs: UiMessage[]) => void;
  realtime: 'connecting' | 'open' | 'closed';
  online: boolean;
  /** Subscribe to new-message events for one conversation. */
  onIncoming: (fn: (conversationId: string) => void) => () => void;
}

const DataContext = createContext<DataValue | null>(null);

function normalise(c: ApiConversation, myId: string): Omit<Conversation, 'last' | 'total' | 'previewLoaded'> {
  const others = c.members.filter((m) => m.id !== myId);
  const peer = !c.isGroup ? others[0] ?? null : null;
  const title = c.isGroup ? (c.name || others.map((o) => o.fullName.split(' ')[0]).join(', ')) : peer?.fullName || '';
  return { ...c, peer, title };
}

async function fetchList<T>(path: string): Promise<{ data: T[]; total: number }> {
  const res = await apiFetch<{ data: T[]; pagination: { total: number } } | T[]>(path);
  if (Array.isArray(res)) return { data: res, total: res.length };
  return { data: res.data || [], total: res.pagination?.total ?? (res.data || []).length };
}

export const MessagesDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const { signalingState, subscribeSignal, notifyNewMessage } = useCall();
  const online = useOnline();
  const visible = useDocumentVisible();

  const [state, setState] = useState<LoadState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [hasPrivateKey, setHasPrivateKey] = useState<boolean | null>(null);
  const keyRef = useRef<CryptoKey | null>(null);
  const cacheRef = useRef(new Map<string, UiMessage[]>());
  const [cacheVersion, setCacheVersion] = useState(0);
  const incomingListeners = useRef(new Set<(id: string) => void>());

  const me = useMemo(() => (user ? { id: user.id, name: (user as { fullName?: string }).fullName || user.name || user.email, publicKeyE2ee: user.publicKeyE2ee, role: user.role } : null), [user]);

  const ensureKey = useCallback(async () => {
    if (!user) return null;
    if (keyRef.current) return keyRef.current;
    const k = await getPrivateKey(user.id);
    keyRef.current = k;
    setHasPrivateKey(Boolean(k));
    return k;
  }, [user]);

  const decrypt = useCallback(async (m: ApiMessage, conv: ApiConversation) => {
    const k = await ensureKey();
    return decryptOne(m, conv, user!.id, k);
  }, [ensureKey, user]);

  const loadPreview = useCallback(async (c: ApiConversation): Promise<{ last: UiMessage | null; total: number }> => {
    const first = await fetchList<ApiMessage>(`/conversations/${encodeURIComponent(c.id)}/messages?page=1&limit=1`);
    if (first.total === 0) return { last: null, total: 0 };
    const lastRaw = first.total === 1
      ? first.data[0]
      : (await fetchList<ApiMessage>(`/conversations/${encodeURIComponent(c.id)}/messages?page=${first.total}&limit=1`)).data[0];
    if (!lastRaw) return { last: null, total: first.total };
    return { last: await decrypt(lastRaw, c), total: first.total };
  }, [decrypt]);

  const reload = useCallback(async () => {
    if (!user) return;
    setState((s) => (s === 'ready' ? s : 'loading'));
    setError(null);
    try {
      await ensureKey();
      const all: ApiConversation[] = [];
      for (let page = 1; page <= 10; page++) {
        const res = await apiFetch<{ data: ApiConversation[]; pagination: { hasMore: boolean } }>(`/conversations?page=${page}&limit=50`);
        all.push(...(res.data || []));
        if (!res.pagination?.hasMore) break;
      }
      const base = all.map((c) => normalise(c, user.id));
      setConversations((prev) => base.map((b) => {
        const old = prev.find((p) => p.id === b.id);
        return { ...b, last: old?.last ?? null, total: old?.total ?? 0, previewLoaded: old?.previewLoaded ?? false };
      }));
      setState('ready');
      // Previews: bounded concurrency so a large school does not flood the API.
      const queue = [...all];
      const worker = async () => {
        while (queue.length) {
          const c = queue.shift()!;
          try {
            const { last, total } = await loadPreview(c);
            setConversations((prev) => prev.map((p) => (p.id === c.id ? { ...p, last, total, previewLoaded: true } : p)));
          } catch {
            setConversations((prev) => prev.map((p) => (p.id === c.id ? { ...p, previewLoaded: true } : p)));
          }
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
    } catch (err: any) {
      const msg = String(err?.message || '');
      setError(msg);
      setState(/réservé|interdit|autoris/i.test(msg) ? 'forbidden' : 'error');
    }
  }, [user, ensureKey, loadPreview]);

  const refreshPreview = useCallback(async (conversationId: string) => {
    const c = conversations.find((x) => x.id === conversationId);
    if (!c) { await reload(); return; }
    try {
      const { last, total } = await loadPreview(c);
      setConversations((prev) => prev.map((p) => (p.id === c.id ? { ...p, last, total, previewLoaded: true } : p)));
    } catch { /* keep previous preview */ }
  }, [conversations, loadPreview, reload]);

  useEffect(() => { if (user) void reload(); }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Real-time: NEW_MESSAGE relayed by the existing signaling server carries only ids.
  useEffect(() => subscribeSignal((msg) => {
    if (msg?.type !== 'NEW_MESSAGE' || typeof msg.conversationId !== 'string') return;
    void refreshPreview(msg.conversationId);
    for (const fn of incomingListeners.current) fn(msg.conversationId);
  }), [subscribeSignal, refreshPreview]);

  // Fallback polling only when the real-time channel is down and the page is visible.
  useEffect(() => {
    if (signalingState === 'open' || !online || !visible || state !== 'ready') return;
    const t = window.setInterval(() => {
      void reload();
      for (const fn of incomingListeners.current) fn('*');
    }, 20000);
    return () => window.clearInterval(t);
  }, [signalingState, online, visible, state, reload]);

  useEffect(() => { if (online && state === 'error') void reload(); }, [online]); // eslint-disable-line react-hooks/exhaustive-deps

  const openDirect = useCallback(async (recipientId: string) => {
    const c = await apiFetch<ApiConversation>('/conversations', { method: 'POST', body: JSON.stringify({ recipientId }) });
    const existing = conversations.find((x) => x.id === c.id);
    if (existing) return existing;
    const conv: Conversation = { ...normalise(c, user!.id), last: null, total: 0, previewLoaded: true };
    setConversations((prev) => [conv, ...prev.filter((p) => p.id !== conv.id)]);
    return conv;
  }, [conversations, user]);

  const send = useCallback(async (conv: Conversation, env: Envelope, attachmentUrl?: string) => {
    const k = await ensureKey();
    if (!k || !user?.publicKeyE2ee || !conv.peer?.publicKeyE2ee || conv.isGroup) throw new Error('E2EE_UNAVAILABLE');
    const { ciphertext, iv } = await encryptE2EEMessage(encodeEnvelope(env), k, conv.peer.publicKeyE2ee);
    const res = await apiFetch<{ id: string; conversationId: string; senderId: string; createdAt: string }>(
      `/conversations/${encodeURIComponent(conv.id)}/messages`,
      { method: 'POST', body: JSON.stringify({ ciphertext, iv, senderPublicKey: user.publicKeyE2ee, ...(attachmentUrl ? { attachmentUrl } : {}) }) },
    );
    const msg: UiMessage = {
      id: res.id, conversationId: conv.id, senderId: user.id, ciphertext, iv, senderPublicKey: user.publicKeyE2ee,
      attachmentUrl: attachmentUrl || '', createdAt: res.createdAt, env, localStatus: 'sent',
    };
    setConversations((prev) => prev.map((p) => (p.id === conv.id ? { ...p, last: msg, total: p.total + 1 } : p)));
    notifyNewMessage(conv.peer.id, conv.id, res.id);
    return msg;
  }, [ensureKey, user, notifyNewMessage]);

  const putCache = useCallback((conversationId: string, msgs: UiMessage[]) => {
    cacheRef.current.set(conversationId, msgs);
    setCacheVersion((v) => v + 1);
  }, []);

  const onIncoming = useCallback((fn: (id: string) => void) => {
    incomingListeners.current.add(fn);
    return () => { incomingListeners.current.delete(fn); };
  }, []);

  const value: DataValue = {
    me, hasPrivateKey, state, error, conversations, reload, refreshPreview, openDirect, decrypt, send,
    cache: cacheRef.current, cacheVersion, putCache, realtime: signalingState, online, onIncoming,
  };
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
};

export function useMessagesData(): DataValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useMessagesData must be used inside MessagesDataProvider');
  return ctx;
}

export { fetchList };
