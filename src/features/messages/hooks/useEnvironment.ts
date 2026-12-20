import { useEffect, useState, useSyncExternalStore } from 'react';
import { layoutForWidth, type LayoutMode, type ThemeName } from '../theme/tokens';
import type { ThemePref } from './usePrefs';

function subscribeResize(cb: () => void) {
  window.addEventListener('resize', cb);
  window.addEventListener('orientationchange', cb);
  return () => { window.removeEventListener('resize', cb); window.removeEventListener('orientationchange', cb); };
}

export function useLayoutMode(): LayoutMode {
  return useSyncExternalStore(subscribeResize, () => layoutForWidth(window.innerWidth), () => 'compact');
}

export function useMediaQuery(query: string): boolean {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(query).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const fn = () => setMatch(mq.matches);
    fn();
    mq.addEventListener?.('change', fn);
    return () => mq.removeEventListener?.('change', fn);
  }, [query]);
  return Boolean(match);
}

export function useResolvedTheme(pref: ThemePref): ThemeName {
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)');
  if (pref === 'system') return systemDark ? 'dark' : 'light';
  return pref;
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}

export function useDocumentVisible(): boolean {
  const [v, setV] = useState(() => (typeof document === 'undefined' ? true : document.visibilityState === 'visible'));
  useEffect(() => {
    const fn = () => setV(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', fn);
    return () => document.removeEventListener('visibilitychange', fn);
  }, []);
  return v;
}
