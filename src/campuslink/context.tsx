import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { get, patch } from './lib/api';
import type { Me } from './lib/types';
import { ReportSheet } from './screens/ReportSheet';

type ToastKind = 'success' | 'error' | 'warning';
interface Unread { notifications: number; conversations: number; messageRequests: number; inbox: number; categories: Record<string, number> }
interface ReportTarget { targetType: 'POST' | 'COMMENT' | 'PROFILE' | 'MESSAGE' | 'COMMUNITY' | 'EVENT'; targetId: string; evidence?: string }

interface Ctx {
  me: Me;
  reloadMe: () => Promise<void>;
  unread: Unread;
  refreshUnread: () => void;
  toast: (msg: string, kind?: ToastKind) => void;
  settings: Record<string, any>;
  updateSettings: (patchBody: Record<string, any>) => Promise<void>;
  openReport: (t: ReportTarget) => void;
}

const ClCtx = createContext<Ctx | null>(null);

export function useCl(): Ctx {
  const c = useContext(ClCtx);
  if (!c) throw new Error('useCl outside provider');
  return c;
}

const EMPTY_UNREAD: Unread = { notifications: 0, conversations: 0, messageRequests: 0, inbox: 0, categories: {} };

export function ClProvider({ me: initial, children }: { me: Me; children: React.ReactNode }) {
  const [me, setMe] = useState<Me>(initial);
  const [unread, setUnread] = useState<Unread>(EMPTY_UNREAD);
  const [toasts, setToasts] = useState<{ id: number; msg: string; kind: ToastKind }[]>([]);
  const [report, setReport] = useState<ReportTarget | null>(null);
  const seq = useRef(0);

  const toast = useCallback((msg: string, kind: ToastKind = 'success') => {
    const id = ++seq.current;
    setToasts((x) => [...x.slice(-2), { id, msg, kind }]);
    window.setTimeout(() => setToasts((x) => x.filter((tt) => tt.id !== id)), kind === 'error' ? 6000 : 3500);
  }, []);

  const reloadMe = useCallback(async () => { setMe(await get<Me>('/me')); }, []);

  const refreshUnread = useCallback(() => {
    if (!me.capabilities.isMember) return;
    get('/notifications/unread').then((u) => setUnread(u)).catch(() => {});
  }, [me.capabilities.isMember]);

  useEffect(() => {
    refreshUnread();
    const id = window.setInterval(() => { if (document.visibilityState === 'visible') refreshUnread(); }, 30000);
    const onVis = () => { if (document.visibilityState === 'visible') refreshUnread(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
  }, [refreshUnread]);

  const updateSettings = useCallback(async (body: Record<string, any>) => {
    const prev = me.settings;
    setMe((m) => ({ ...m, settings: { ...(m.settings || {}), ...body } }));
    try {
      const r = await patch<{ settings: Record<string, any> }>('/me/settings', body);
      setMe((m) => ({ ...m, settings: r.settings }));
    } catch (err) {
      setMe((m) => ({ ...m, settings: prev }));
      throw err;
    }
  }, [me.settings]);

  const value = useMemo<Ctx>(() => ({
    me, reloadMe, unread, refreshUnread, toast, settings: me.settings || {}, updateSettings, openReport: setReport,
  }), [me, reloadMe, unread, refreshUnread, toast, updateSettings]);

  return (
    <ClCtx.Provider value={value}>
      {children}
      {report && <ReportSheet target={report} onClose={() => setReport(null)} />}
      <div className="cl-toast-wrap" aria-live="polite">
        {toasts.map((x) => <div key={x.id} className={`cl-toast is-${x.kind}`} role={x.kind === 'error' ? 'alert' : 'status'}>{x.msg}</div>)}
      </div>
    </ClCtx.Provider>
  );
}
