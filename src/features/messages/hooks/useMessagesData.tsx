import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { useCall } from '../../../components/CallModal';
import { acceptPeerKeyFingerprint, apiFetch, checkPeerKeyFingerprint, computeFingerprint, getPrivateKey } from '../../../api/client';
import { decodeEnvelope, encodeEnvelope, type Envelope } from '../lib/envelope';
import { decryptStored, encryptForConversation } from '../lib/secure';
import { useDocumentVisible, useOnline } from './useEnvironment';
import { localAlertsEnabled, registerMessagingWorker, showSystemNotification } from '../lib/push';

/* ------------------------------------------------------------------ Types (mirror the existing messaging API) */

export interface Member {
  id: string;
  fullName: string;
  role: string | null;
  avatarUrl?: string | null;
  publicKeyE2ee?: string | null;
  /** Role inside a group conversation (ADMIN | MEMBER). */
  conversationRole?: 'ADMIN' | 'MEMBER' | string | null;
}

export interface ApiConversation {
  id: string;
  organizationId: string;
  isGroup: boolean;
  name: string;
  description?: string | null;
  createdBy?: string | null;
  createdAt?: string;
  lastMessageAt?: string | null;
  pinnedAt?: string | null;
  archivedAt?: string | null;
  deletedAt?: string | null;
  unreadCount?: number;
  members: Member[];
}

export interface ApiMessage {
  id: string;
  conversationId: string;
  senderId: string;
  ciphertext: string;
  iv: string;
  senderPublicKey?: string;
  attachmentUrl?: string | null;
  attachmentId?: string | null;
  attachmentMimeType?: string | null;
  attachmentFileName?: string | null;
  isRead?: boolean;
  readReceiptCount?: number;
  deletedAt?: string | null;
  editedAt?: string | null;
  createdAt: string;
}

export type LocalStatus = 'pending' | 'failed' | 'sent';

export interface UiMessage extends ApiMessage {
  env: Envelope;
  decryptError?: boolean;
  /** Preview withheld until the security keys of this conversation are verified. */
  locked?: boolean;
  localStatus: LocalStatus;
  /** Retry payload for failed sends. */
  retry?: { env: Envelope; attachmentUrl?: string; file?: File };
  /** Local file being encrypted and uploaded. */
  pendingFile?: { name: string; size: number; mimeType: string };
}

export interface Conversation extends ApiConversation {
  peer: Member | null;
  title: string;
  last: UiMessage | null;
  total: number;
  previewLoaded: boolean;
  pinned: boolean;
  archived: boolean;
  unread: number;
  isAdmin: boolean;
  isOwner: boolean;
}

export type LoadState = 'idle' | 'loading' | 'ready' | 'error' | 'forbidden';

export interface PendingKey { id: string; name: string; publicKey: string; currentFingerprint: string; previousFingerprint?: string | null }

export type TrustState =
  | { status: 'trusted' }
  | { status: 'pending'; pending: PendingKey[] }
  | { status: 'missing'; names: string[] }
  | { status: 'error'; message: string };

export interface Invitation {
  id: string;
  conversationId: string;
  groupName: string;
  groupDescription?: string | null;
  inviterId?: string;
  inviterName?: string | null;
  createdAt: string;
}

export interface GroupCallInvite { conversationId: string; callType: 'AUDIO' | 'VIDEO'; title: string; body: string; createdAt: string }

export type PreferenceKey = 'pinned' | 'archived' | 'deleted';

export const DECRYPT_FAILED_SENTINEL = '[Message chiffré illisible]';

/* ------------------------------------------------------------------ Crypto helpers */

/** 1:1 needs the peer key; groups need ≥ 3 members, every one with a key (same rule as the server and previous client). */
export function canEncrypt(conv: Pick<Conversation, 'isGroup' | 'peer' | 'members'>, myPublicKey?: string | null): boolean {
  if (!myPublicKey) return false;
  if (conv.isGroup) return conv.members.length >= 3 && conv.members.every((m) => Boolean(m.publicKeyE2ee));
  return Boolean(conv.peer?.publicKeyE2ee);
}

/* ------------------------------------------------------------------ Context */

interface DataValue {
  me: { id: string; name: string; publicKeyE2ee?: string | null; role?: string } | null;
  hasPrivateKey: boolean | null;
  myFingerprint: string | null;
  state: LoadState;
  error: string | null;
  conversations: Conversation[];
  reload: () => Promise<void>;
  refreshPreview: (conversationId: string) => Promise<void>;
  openDirect: (recipientId: string) => Promise<Conversation>;
  decrypt: (m: ApiMessage, conv: Conversation) => Promise<UiMessage>;
  /** Encrypts and sends. The server emits NEW_MESSAGE to the other members itself. */
  send: (conv: Conversation, env: Envelope, attachment?: { url: string }) => Promise<UiMessage>;
  editMessage: (conv: Conversation, messageId: string, env: Envelope) => Promise<void>;
  setPreference: (conversationId: string, key: PreferenceKey, value: boolean) => Promise<void>;
  markRead: (conversationId: string) => Promise<void>;
  createGroup: (name: string, description: string, memberIds: string[]) => Promise<Conversation>;
  updateGroup: (conversationId: string, patch: { name?: string; description?: string }) => Promise<void>;
  addMembers: (conversationId: string, memberIds: string[]) => Promise<{ added: number; skipped: number }>;
  inviteMembers: (conversationId: string, memberIds: string[]) => Promise<{ invited: number; skipped?: number }>;
  setMemberRole: (conversationId: string, userId: string, role: 'ADMIN' | 'MEMBER') => Promise<void>;
  transferOwnership: (conversationId: string, userId: string) => Promise<void>;
  removeMember: (conversationId: string, userId: string) => Promise<void>;
  invitations: Invitation[];
  respondInvitation: (id: string, decision: 'ACCEPT' | 'DECLINE') => Promise<void>;
  trust: Record<string, TrustState>;
  checkTrust: (conv: Conversation) => Promise<TrustState>;
  acceptKey: (conv: Conversation, key: PendingKey) => Promise<void>;
  groupCallInvite: GroupCallInvite | null;
  dismissGroupCallInvite: () => void;
  notificationsUnread: number;
  /** Plaintext cache of decrypted messages on this device (for local search, shared links). */
  cache: Map<string, UiMessage[]>;
  cacheVersion: number;
  putCache: (conversationId: string, msgs: UiMessage[]) => void;
  realtime: 'connecting' | 'open' | 'closed';
  online: boolean;
  /** Subscribe to realtime events for conversations ('*' = periodic refresh). */
  onIncoming: (fn: (conversationId: string, kind: 'message' | 'read' | 'status') => void) => () => void;
}

const DataContext = createContext<DataValue | null>(null);

function normalise(c: ApiConversation, myId: string): Omit<Conversation, 'last' | 'total' | 'previewLoaded'> {
  const others = c.members.filter((m) => m.id !== myId);
  const peer = !c.isGroup ? others[0] ?? null : null;
  const title = c.isGroup ? (c.name || others.map((o) => o.fullName.split(' ')[0]).join(', ')) : peer?.fullName || '';
  const mine = c.members.find((m) => m.id === myId);
  const isOwner = Boolean(c.isGroup && c.createdBy === myId);
  return {
    ...c, peer, title,
    pinned: Boolean(c.pinnedAt),
    archived: Boolean(c.archivedAt),
    unread: Math.max(0, Number(c.unreadCount || 0)),
    isOwner,
    isAdmin: Boolean(c.isGroup && (isOwner || mine?.conversationRole === 'ADMIN')),
  };
}

export async function fetchList<T>(path: string): Promise<{ data: T[]; total: number }> {
  const res = await apiFetch<{ data: T[]; pagination: { total: number } } | T[]>(path);
  if (Array.isArray(res)) return { data: res, total: res.length };
  return { data: res.data || [], total: res.pagination?.total ?? (res.data || []).length };
}

const convPath = (id: string) => `/conversations/${encodeURIComponent(id)}`;
const dropKey = <T,>(o: Record<string, T>, k: string) => { const n = { ...o }; delete n[k]; return n; };

export const MessagesDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const { signalingState, subscribeSignal } = useCall();
  const online = useOnline();
  const visible = useDocumentVisible();

  const [state, setState] = useState<LoadState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const convRef = useRef<Conversation[]>([]);
  useEffect(() => { convRef.current = conversations; }, [conversations]);
  const [hasPrivateKey, setHasPrivateKey] = useState<boolean | null>(null);
  const [myFingerprint, setMyFingerprint] = useState<string | null>(null);
  const keyRef = useRef<CryptoKey | null>(null);
  const cacheRef = useRef(new Map<string, UiMessage[]>());
  const [cacheVersion, setCacheVersion] = useState(0);
  const incomingListeners = useRef(new Set<(id: string, kind: 'message' | 'read' | 'status') => void>());
  const [trust, setTrust] = useState<Record<string, TrustState>>({});
  const trustRef = useRef<Record<string, TrustState>>({});
  useEffect(() => { trustRef.current = trust; }, [trust]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [groupCallInvite, setGroupCallInvite] = useState<GroupCallInvite | null>(null);
  const [notificationsUnread, setNotificationsUnread] = useState(0);

  const me = useMemo(() => (user ? { id: user.id, name: (user as { fullName?: string }).fullName || user.name || user.email, publicKeyE2ee: user.publicKeyE2ee, role: user.role } : null), [user]);

  useEffect(() => {
    let alive = true;
    if (user?.publicKeyE2ee) computeFingerprint(user.publicKeyE2ee).then((f) => { if (alive) setMyFingerprint(f); }).catch(() => setMyFingerprint(null));
    else setMyFingerprint(null);
    return () => { alive = false; };
  }, [user?.publicKeyE2ee]);

  const ensureKey = useCallback(async () => {
    if (!user) return null;
    if (keyRef.current) return keyRef.current;
    const k = await getPrivateKey(user.id);
    keyRef.current = k;
    setHasPrivateKey(Boolean(k));
    return k;
  }, [user]);

  /* ---------- Key trust (first contact and key changes must be confirmed by the user) */
  const evaluateTrust = useCallback(async (conv: Conversation): Promise<TrustState> => {
    if (!user) return { status: 'error', message: '' };
    const others = conv.members.filter((m) => m.id !== user.id);
    const missing = others.filter((m) => !m.publicKeyE2ee).map((m) => m.fullName);
    if (missing.length) return { status: 'missing', names: missing };
    try {
      const pending: PendingKey[] = [];
      for (const m of others) {
        const r = await checkPeerKeyFingerprint(m.id, m.publicKeyE2ee!);
        if (r.changed) pending.push({ id: m.id, name: m.fullName, publicKey: m.publicKeyE2ee!, currentFingerprint: r.currentFingerprint, previousFingerprint: r.previousFingerprint });
      }
      return pending.length ? { status: 'pending', pending } : { status: 'trusted' };
    } catch (err: any) {
      return { status: 'error', message: String(err?.message || '') };
    }
  }, [user]);

  const checkTrust = useCallback(async (conv: Conversation) => {
    const r = await evaluateTrust(conv);
    setTrust((t) => ({ ...t, [conv.id]: r }));
    return r;
  }, [evaluateTrust]);

  const refreshPreviewRef = useRef<((id: string) => Promise<void>) | null>(null);
  const acceptKey = useCallback(async (conv: Conversation, key: PendingKey) => {
    await acceptPeerKeyFingerprint(key.id, key.publicKey);
    const result = await evaluateTrust(conv);
    setTrust((t) => ({ ...t, [conv.id]: result }));
    if (result.status === 'trusted') {
      void refreshPreviewRef.current?.(conv.id);
      // Other conversations with the same member may now be readable.
      for (const c of convRef.current) if (c.id !== conv.id && c.members.some((m) => m.id === key.id)) void checkTrust(c).then((r) => { if (r.status === 'trusted') void refreshPreviewRef.current?.(c.id); });
    }
  }, [evaluateTrust, checkTrust]);

  const decrypt = useCallback(async (m: ApiMessage, conv: Conversation): Promise<UiMessage> => {
    if (m.deletedAt) return { ...m, env: { text: '' }, localStatus: 'sent' as LocalStatus };
    const k = await ensureKey();
    const r = await decryptStored(m, { isGroup: conv.isGroup, peerPublicKey: conv.peer?.publicKeyE2ee }, user!.id, k);
    const base = { ...m, localStatus: 'sent' as LocalStatus };
    return r.ok ? { ...base, env: decodeEnvelope(r.text) } : { ...base, env: { text: '' }, decryptError: true };
  }, [ensureKey, user]);

  const loadPreview = useCallback(async (c: Conversation): Promise<{ last: UiMessage | null; total: number }> => {
    const res = await fetchList<ApiMessage>(`${convPath(c.id)}/messages?latest=true&page=1&limit=1&paginated=true`);
    const raw = res.data[res.data.length - 1];
    if (!raw) return { last: null, total: res.total };
    const t = trustRef.current[c.id] ?? await checkTrust(c);
    if (t.status !== 'trusted') return { last: { ...raw, env: { text: '' }, decryptError: true, locked: true, localStatus: 'sent' }, total: res.total };
    return { last: await decrypt(raw, c), total: res.total };
  }, [decrypt, checkTrust]);

  const merge = useCallback((list: ApiConversation[]) => {
    const base = list.map((c) => normalise(c, user!.id));
    setConversations((prev) => base.map((b) => {
      const old = prev.find((p) => p.id === b.id);
      return { ...b, last: old?.last ?? null, total: old?.total ?? 0, previewLoaded: old?.previewLoaded ?? false };
    }));
    return base;
  }, [user]);

  const reload = useCallback(async () => {
    if (!user) return;
    setState((s) => (s === 'ready' ? s : 'loading'));
    setError(null);
    try {
      await ensureKey();
      const all: ApiConversation[] = [];
      for (let page = 1; page <= 20; page++) {
        const res = await apiFetch<{ data: ApiConversation[]; pagination: { hasMore: boolean } }>(`/conversations?page=${page}&limit=50&paginated=true`);
        all.push(...(res.data || []));
        if (!res.pagination?.hasMore) break;
      }
      const base = merge(all);
      setState('ready');
      // Previews: bounded concurrency so a large school does not flood the API.
      const queue = base.map((b) => ({ ...b, last: null, total: 0, previewLoaded: false } as Conversation));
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
  }, [user, ensureKey, loadPreview, merge]);

  const refreshConversation = useCallback(async (conversationId: string) => {
    try {
      const res = await apiFetch<{ data: ApiConversation[] }>(`/conversations?page=1&limit=50&paginated=true&includeDeletedId=${encodeURIComponent(conversationId)}`);
      const fresh = (res.data || []).find((c) => c.id === conversationId);
      if (!fresh) { await reload(); return null; }
      const n = { ...normalise(fresh, user!.id) };
      let next: Conversation | null = null;
      setConversations((prev) => {
        const old = prev.find((p) => p.id === conversationId);
        next = { ...n, last: old?.last ?? null, total: old?.total ?? 0, previewLoaded: old?.previewLoaded ?? false };
        return old ? prev.map((p) => (p.id === conversationId ? next! : p)) : [next!, ...prev];
      });
      return next as Conversation | null;
    } catch { return null; }
  }, [reload, user]);

  const refreshPreview = useCallback(async (conversationId: string) => {
    const c = (await refreshConversation(conversationId)) || convRef.current.find((x) => x.id === conversationId);
    if (!c) return;
    try {
      const { last, total } = await loadPreview(c);
      setConversations((prev) => prev.map((p) => (p.id === c.id ? { ...p, last, total, previewLoaded: true } : p)));
    } catch { /* keep previous preview */ }
  }, [refreshConversation, loadPreview]);
  refreshPreviewRef.current = refreshPreview;

  useEffect(() => { if (user) void reload(); }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- Invitations and notifications */
  const loadInvitations = useCallback(async () => {
    try {
      const res = await apiFetch<Invitation[] | { data: Invitation[] }>('/messaging/invitations');
      setInvitations(Array.isArray(res) ? res : res.data || []);
    } catch { /* keep previous list */ }
  }, []);

  const notifiedRef = useRef(new Set<string>());
  const sessionStartRef = useRef(Date.now());
  useEffect(() => { void registerMessagingWorker(); }, []);

  const pollNotifications = useCallback(async () => {
    try {
      const res = await apiFetch<{ unreadCount: number; notifications: Array<{ id: string; title: string; body: string; link: string; createdAt: string }> }>('/messaging/notifications');
      setNotificationsUnread(Number(res.unreadCount || 0));
      const call = (res.notifications || []).find((n) => typeof n.link === 'string' && n.link.includes('groupCall=') && Date.now() - new Date(n.createdAt).getTime() < 5 * 60 * 1000);
      if (call) {
        const url = new URL(call.link, window.location.origin);
        const conversationId = url.searchParams.get('conversation') || '';
        const callType = url.searchParams.get('groupCall') === 'video' ? 'VIDEO' : 'AUDIO';
        if (conversationId) setGroupCallInvite((cur) => cur?.conversationId === conversationId ? cur : { conversationId, callType, title: call.title, body: call.body, createdAt: call.createdAt });
      }
      // Background fallback when this device has no push subscription (same behaviour as before).
      if (user && document.visibilityState !== 'visible' && localAlertsEnabled(user.id)) {
        let hasPush = false;
        try { hasPush = Boolean(await (await navigator.serviceWorker?.getRegistration('/'))?.pushManager.getSubscription()); } catch { hasPush = false; }
        if (!hasPush) for (const n of [...(res.notifications || [])].reverse()) {
          if (notifiedRef.current.has(n.id)) continue;
          notifiedRef.current.add(n.id);
          if (notifiedRef.current.size > 200) notifiedRef.current.delete(notifiedRef.current.values().next().value!);
          const at = Date.parse(n.createdAt || '');
          if (!Number.isFinite(at) || at < sessionStartRef.current - 60000) continue;
          void showSystemNotification(n.title, n.body, n.id, n.link || '');
        }
      }
    } catch { /* offline or not authorised */ }
  }, [user]);

  useEffect(() => { if (user) { void loadInvitations(); void pollNotifications(); } }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!user || !online) return;
    const t = window.setInterval(() => { void pollNotifications(); }, visible ? 20000 : 30000);
    return () => window.clearInterval(t);
  }, [user, online, visible, pollNotifications]);

  /* ---------- Realtime: server events through the shared signaling socket */
  const emit = (id: string, kind: 'message' | 'read' | 'status') => { for (const fn of incomingListeners.current) fn(id, kind); };
  useEffect(() => subscribeSignal((msg: any) => {
    const id = typeof msg?.conversationId === 'string' ? msg.conversationId : '';
    switch (msg?.type) {
      case 'NEW_MESSAGE':
        if (!id) return;
        void refreshPreview(id);
        emit(id, 'message');
        return;
      case 'MESSAGE_READ':
        if (!id) return;
        emit(id, 'read');
        return;
      case 'MESSAGE_STARRED_UPDATED':
      case 'MESSAGE_PINS_UPDATED':
        if (!id) return;
        emit(id, 'message');
        return;
      case 'MESSAGE_DELETED':
      case 'MESSAGE_EDITED':
        if (!id) return;
        void refreshPreview(id);
        emit(id, 'message');
        return;
      case 'GROUP_MEMBERS_UPDATED':
      case 'CONVERSATION_PREFERENCE_UPDATED':
        if (id) { setTrust((t) => dropKey(t, id)); void refreshPreview(id); }
        return;
      case 'GROUP_MEMBER_REMOVED':
        void reload();
        return;
      case 'GROUP_INVITATION':
      case 'GROUP_INVITATION_RESOLVED':
        void loadInvitations();
        if (msg.type === 'GROUP_INVITATION_RESOLVED') void reload();
        return;
      case 'MESSAGING_STATUS_CREATED':
      case 'MESSAGING_STATUS_DELETED':
      case 'MESSAGING_STATUS_MEDIA_READY':
      case 'MESSAGING_STATUS_VIEWED':
        if (typeof msg.statusId === 'string') emit(msg.statusId, 'status');
        return;
      case 'GROUP_CALL_INVITE':
        if (id) setGroupCallInvite({ conversationId: id, callType: msg.callType === 'VIDEO' ? 'VIDEO' : 'AUDIO', title: String(msg.title || ''), body: String(msg.body || ''), createdAt: String(msg.createdAt || new Date().toISOString()) });
        return;
      default:
    }
  }), [subscribeSignal, refreshPreview, reload, loadInvitations]); // eslint-disable-line react-hooks/exhaustive-deps

  // Polling fallback: 15 s when the realtime channel is down, 60 s otherwise.
  useEffect(() => {
    if (!online || !visible || state !== 'ready') return;
    const every = signalingState === 'open' ? 60000 : 15000;
    const t = window.setInterval(() => { void reload(); emit('*', 'message'); }, every);
    return () => window.clearInterval(t);
  }, [signalingState, online, visible, state, reload]); // eslint-disable-line react-hooks/exhaustive-deps
  // Reconcile immediately after reconnect or when the app returns to the foreground.
  // Periodic polling remains a fallback if a realtime event was missed while offline.
  useEffect(() => {
    if (!user || !online || !visible || signalingState !== 'open') return;
    void reload();
    void loadInvitations();
    void pollNotifications();
  }, [user?.id, online, visible, signalingState]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (online && state === 'error') void reload(); }, [online]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- Actions */
  const openDirect = useCallback(async (recipientId: string) => {
    const conv = await apiFetch<ApiConversation>('/conversations', { method: 'POST', body: JSON.stringify({ recipientId }) });
    const existing = convRef.current.find((c) => c.id === conv.id);
    if (existing && !existing.archived) return existing;
    const full: Conversation = { ...normalise({ ...conv, archivedAt: null, deletedAt: null }, user!.id), last: existing?.last ?? null, total: existing?.total ?? 0, previewLoaded: true };
    setConversations((prev) => [full, ...prev.filter((c) => c.id !== full.id)]);
    return full;
  }, [user]);

  const send = useCallback(async (conv: Conversation, env: Envelope, attachment?: { url: string }) => {
    const k = await ensureKey();
    if (!k || !user?.publicKeyE2ee || !canEncrypt(conv, user.publicKeyE2ee)) throw new Error('E2EE_UNAVAILABLE');
    if (trustRef.current[conv.id]?.status !== 'trusted') throw new Error('KEY_NOT_VERIFIED');
    const { ciphertext, iv } = await encryptForConversation(encodeEnvelope(env), { isGroup: conv.isGroup, members: conv.members, peerPublicKey: conv.peer?.publicKeyE2ee }, k);
    const saved = await apiFetch<ApiMessage>(`${convPath(conv.id)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ ciphertext, iv, senderPublicKey: user.publicKeyE2ee, ...(attachment ? { attachmentUrl: attachment.url } : {}) }),
    });
    const ui: UiMessage = {
      ...saved, conversationId: conv.id, senderId: user.id, ciphertext, iv, senderPublicKey: user.publicKeyE2ee,
      createdAt: saved.createdAt || new Date().toISOString(), readReceiptCount: saved.readReceiptCount ?? 0, env, localStatus: 'sent',
    };
    setConversations((prev) => prev.map((c) => (c.id === conv.id ? { ...c, last: ui, total: c.total + 1, lastMessageAt: ui.createdAt } : c)));
    return ui;
  }, [ensureKey, user]);

  const editMessage = useCallback(async (conv: Conversation, messageId: string, env: Envelope) => {
    const k = await ensureKey();
    if (!k || !user?.publicKeyE2ee || !canEncrypt(conv, user.publicKeyE2ee)) throw new Error('E2EE_UNAVAILABLE');
    if (trustRef.current[conv.id]?.status !== 'trusted') throw new Error('KEY_NOT_VERIFIED');
    const encrypted = await encryptForConversation(encodeEnvelope(env), { isGroup: conv.isGroup, members: conv.members, peerPublicKey: conv.peer?.publicKeyE2ee }, k);
    await apiFetch(`/messages/${encodeURIComponent(messageId)}`, { method: 'PATCH', body: JSON.stringify({ ...encrypted, senderPublicKey: user.publicKeyE2ee }) });
  }, [ensureKey, user]);

  const setPreference = useCallback(async (conversationId: string, key: PreferenceKey, value: boolean) => {
    const before = convRef.current;
    setConversations((prev) => (key === 'deleted' && value
      ? prev.filter((c) => c.id !== conversationId)
      : prev.map((c) => (c.id === conversationId ? { ...c, ...(key === 'pinned' ? { pinned: value } : key === 'archived' ? { archived: value } : {}) } : c))));
    try {
      const r = await apiFetch<{ unreadCount?: number }>(`${convPath(conversationId)}/preferences`, { method: 'PATCH', body: JSON.stringify({ key, value }) });
      if (typeof r?.unreadCount === 'number') setConversations((prev) => prev.map((c) => (c.id === conversationId ? { ...c, unread: r.unreadCount! } : c)));
    } catch (err) {
      setConversations(before);
      throw err;
    }
  }, []);

  const markRead = useCallback(async (conversationId: string) => {
    const previousUnread = convRef.current.find((c) => c.id === conversationId)?.unread ?? 0;
    setConversations((prev) => prev.map((c) => (c.id === conversationId ? { ...c, unread: 0 } : c)));
    try {
      const r = await apiFetch<{ unreadCount?: number }>(`${convPath(conversationId)}/read`, { method: 'POST' });
      if (typeof r?.unreadCount === 'number') setConversations((prev) => prev.map((c) => (c.id === conversationId ? { ...c, unread: r.unreadCount! } : c)));
    } catch {
      // Restore the badge only if a newer refresh has not already changed it.
      setConversations((prev) => prev.map((c) => (c.id === conversationId && c.unread === 0 ? { ...c, unread: previousUnread } : c)));
    }
  }, []);

  const createGroup = useCallback(async (name: string, description: string, memberIds: string[]) => {
    const created = await apiFetch<ApiConversation>('/conversations/groups', { method: 'POST', body: JSON.stringify({ name, description, memberIds }) });
    const full: Conversation = { ...normalise(created, user!.id), last: null, total: 0, previewLoaded: true };
    setConversations((prev) => [full, ...prev.filter((c) => c.id !== full.id)]);
    return full;
  }, [user]);

  const updateGroup = useCallback(async (conversationId: string, patch: { name?: string; description?: string }) => {
    await apiFetch(convPath(conversationId), { method: 'PATCH', body: JSON.stringify(patch) });
    await refreshConversation(conversationId);
  }, [refreshConversation]);

  const addMembers = useCallback(async (conversationId: string, memberIds: string[]) => {
    const r = await apiFetch<{ added: number; skipped: number }>(`${convPath(conversationId)}/members`, { method: 'POST', body: JSON.stringify({ memberIds }) });
    setTrust((t) => dropKey(t, conversationId));
    await refreshConversation(conversationId);
    return r;
  }, [refreshConversation]);

  const inviteMembers = useCallback(async (conversationId: string, memberIds: string[]) =>
    apiFetch<{ invited: number; skipped?: number }>(`${convPath(conversationId)}/invitations`, { method: 'POST', body: JSON.stringify({ memberIds }) }), []);

  const setMemberRole = useCallback(async (conversationId: string, userId: string, role: 'ADMIN' | 'MEMBER') => {
    await apiFetch(`${convPath(conversationId)}/members/${encodeURIComponent(userId)}/role`, { method: 'PATCH', body: JSON.stringify({ role }) });
    await refreshConversation(conversationId);
  }, [refreshConversation]);

  const transferOwnership = useCallback(async (conversationId: string, userId: string) => {
    await apiFetch(`${convPath(conversationId)}/transfer-ownership`, { method: 'POST', body: JSON.stringify({ targetUserId: userId }) });
    await refreshConversation(conversationId);
  }, [refreshConversation]);

  const removeMember = useCallback(async (conversationId: string, userId: string) => {
    await apiFetch(`${convPath(conversationId)}/members/${encodeURIComponent(userId)}`, { method: 'DELETE' });
    if (userId === user?.id) setConversations((prev) => prev.filter((c) => c.id !== conversationId));
    else { setTrust((t) => dropKey(t, conversationId)); await refreshConversation(conversationId); }
  }, [refreshConversation, user]);

  const respondInvitation = useCallback(async (id: string, decision: 'ACCEPT' | 'DECLINE') => {
    await apiFetch(`/messaging/invitations/${encodeURIComponent(id)}/respond`, { method: 'POST', body: JSON.stringify({ decision }) });
    setInvitations((list) => list.filter((i) => i.id !== id));
    if (decision === 'ACCEPT') await reload();
  }, [reload]);

  const putCache = useCallback((conversationId: string, msgs: UiMessage[]) => {
    cacheRef.current.set(conversationId, msgs);
    setCacheVersion((v) => v + 1);
  }, []);

  const onIncoming = useCallback((fn: (id: string, kind: 'message' | 'read' | 'status') => void) => {
    incomingListeners.current.add(fn);
    return () => { incomingListeners.current.delete(fn); };
  }, []);

  const value: DataValue = {
    me, hasPrivateKey, myFingerprint, state, error, conversations, reload, refreshPreview, openDirect, decrypt, send, editMessage,
    setPreference, markRead, createGroup, updateGroup, addMembers, inviteMembers, setMemberRole, transferOwnership, removeMember,
    invitations, respondInvitation, trust, checkTrust, acceptKey, groupCallInvite, dismissGroupCallInvite: () => setGroupCallInvite(null),
    notificationsUnread, cache: cacheRef.current, cacheVersion, putCache, realtime: signalingState, online, onIncoming,
  };

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
};

export function useMessagesData(): DataValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useMessagesData must be used inside MessagesDataProvider');
  return ctx;
}
