import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../../../api/client';
import type { ThemeName } from '../theme/tokens';

/**
 * Messaging preferences are cached locally for instant startup and synchronized
 * with the authenticated user's tenant-scoped School Haïti API.
 */
export type ThemePref = ThemeName | 'system';

export interface ChatList { id: string; name: string; ids: string[] }

export interface MessagesPrefs {
  v: 1;
  theme: ThemePref;
  textScale: number;
  reduceMotion: boolean;
  reduceTransparency: boolean;
  increaseContrast: boolean;
  wallpaper: 'pattern' | 'plain';
  notifMessages: boolean;
  notifGroups: boolean;
  notifCalls: boolean;
  notifPreview: boolean;
  notifSound: boolean;
  dataSaver: boolean;
  autoDownloadDocs: boolean;
  pinned: string[];
  favorites: string[];
  archived: string[];
  muted: string[];
  manualUnread: string[];
  lists: ChatList[];
  /** conversationId → ISO timestamp of the last message seen on this device. */
  lastRead: Record<string, string>;
}

export const defaultPrefs: MessagesPrefs = {
  v: 1,
  theme: 'system',
  textScale: 1,
  reduceMotion: false,
  reduceTransparency: false,
  increaseContrast: false,
  wallpaper: 'pattern',
  notifMessages: true,
  notifGroups: true,
  notifCalls: true,
  notifPreview: false,
  notifSound: true,
  dataSaver: false,
  autoDownloadDocs: false,
  pinned: [],
  favorites: [],
  archived: [],
  muted: [],
  manualUnread: [],
  lists: [],
  lastRead: {},
};

const keyFor = (userId: string) => `shm:prefs:v1:${userId}`;

function load(userId: string): MessagesPrefs {
  try {
    const raw = localStorage.getItem(keyFor(userId));
    if (!raw) return defaultPrefs;
    const parsed = JSON.parse(raw);
    return { ...defaultPrefs, ...parsed, v: 1 };
  } catch {
    return defaultPrefs;
  }
}

interface PrefsContextValue {
  prefs: MessagesPrefs;
  set: <K extends keyof MessagesPrefs>(key: K, value: MessagesPrefs[K]) => void;
  toggleIn: (key: 'pinned' | 'favorites' | 'archived' | 'muted' | 'manualUnread', id: string, on?: boolean) => void;
  markRead: (conversationId: string, iso: string) => void;
  resetOrganisation: () => void;
}

const PrefsContext = createContext<PrefsContextValue | null>(null);

export const PrefsProvider: React.FC<{ userId: string; children: React.ReactNode }> = ({ userId, children }) => {
  const [prefs, setPrefs] = useState<MessagesPrefs>(() => load(userId));
  const hydratedUser = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    hydratedUser.current = null;
    const local = load(userId);
    setPrefs(local);
    void apiFetch<{ preferences: Partial<MessagesPrefs> | null }>('/me/preferences')
      .then(({ preferences }) => {
        if (!active || !preferences) return;
        setPrefs({ ...local, ...preferences, v: 1 });
      })
      .catch(() => { /* Offline startup keeps the last local snapshot. */ })
      .finally(() => { if (active) hydratedUser.current = userId; });
    return () => { active = false; };
  }, [userId]);

  useEffect(() => {
    try { localStorage.setItem(keyFor(userId), JSON.stringify(prefs)); } catch { /* quota / private mode */ }
    if (hydratedUser.current !== userId) return;
    const timeout = window.setTimeout(() => {
      void apiFetch('/me/preferences', {
        method: 'PUT',
        body: JSON.stringify({ preferences: prefs }),
      }).catch(() => { /* Keep local changes and retry on the next preference update. */ });
    }, 450);
    return () => window.clearTimeout(timeout);
  }, [prefs, userId]);

  // Keep several tabs of the same account in sync.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === keyFor(userId)) setPrefs(load(userId)); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [userId]);

  const set = useCallback<PrefsContextValue['set']>((key, value) => setPrefs((p) => ({ ...p, [key]: value })), []);

  const toggleIn = useCallback<PrefsContextValue['toggleIn']>((key, id, on) => {
    setPrefs((p) => {
      const has = p[key].includes(id);
      const want = on ?? !has;
      if (want === has) return p;
      return { ...p, [key]: want ? [...p[key], id] : p[key].filter((x) => x !== id) };
    });
  }, []);

  const markRead = useCallback((conversationId: string, iso: string) => {
    setPrefs((p) => {
      const prev = p.lastRead[conversationId];
      const unreadFlag = p.manualUnread.includes(conversationId);
      if (!unreadFlag && prev && prev >= iso) return p;
      return {
        ...p,
        lastRead: { ...p.lastRead, [conversationId]: !prev || iso > prev ? iso : prev },
        manualUnread: p.manualUnread.filter((x) => x !== conversationId),
      };
    });
  }, []);

  const resetOrganisation = useCallback(() => {
    setPrefs((p) => ({ ...p, pinned: [], favorites: [], archived: [], muted: [], manualUnread: [], lists: [] }));
  }, []);

  const value = useMemo(() => ({ prefs, set, toggleIn, markRead, resetOrganisation }), [prefs, set, toggleIn, markRead, resetOrganisation]);
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
};

export function usePrefs(): PrefsContextValue {
  const ctx = useContext(PrefsContext);
  if (!ctx) throw new Error('usePrefs must be used inside PrefsProvider');
  return ctx;
}
