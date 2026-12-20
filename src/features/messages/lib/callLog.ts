import { useEffect, useState } from 'react';

/**
 * Call journal kept on this device for the signed-in account.
 * The schema has `calls` / `callParticipants` tables but no API exposes them,
 * so server-side history is a documented dependency (DEPENDENCIES.md, D-CALLS).
 * Entries are only written from real call events of the existing WebRTC provider.
 */
export interface CallLogEntry {
  id: string;
  peerId: string | null;
  peerName: string;
  isGroup?: boolean;
  conversationId?: string;
  type: 'AUDIO' | 'VIDEO';
  direction: 'in' | 'out';
  outcome: 'answered' | 'missed' | 'declined' | 'failed' | 'cancelled';
  at: string;
  durationSec: number;
}

const EVT = 'shm-calllog';
const keyFor = (userId: string) => `shm:calls:v1:${userId}`;

export function readCallLog(userId: string): CallLogEntry[] {
  try {
    const raw = localStorage.getItem(keyFor(userId));
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

export function appendCallLog(userId: string, entry: CallLogEntry) {
  const list = [entry, ...readCallLog(userId).filter((e) => e.id !== entry.id)].slice(0, 100);
  try { localStorage.setItem(keyFor(userId), JSON.stringify(list)); } catch { /* quota */ }
  window.dispatchEvent(new CustomEvent(EVT));
}

export function clearCallLog(userId: string) {
  try { localStorage.removeItem(keyFor(userId)); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent(EVT));
}

export function useCallLog(userId: string | undefined) {
  const [log, setLog] = useState<CallLogEntry[]>(() => (userId ? readCallLog(userId) : []));
  useEffect(() => {
    if (!userId) return;
    const fn = () => setLog(readCallLog(userId));
    fn();
    window.addEventListener(EVT, fn);
    window.addEventListener('storage', fn);
    return () => { window.removeEventListener(EVT, fn); window.removeEventListener('storage', fn); };
  }, [userId]);
  return log;
}

export function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60); const s = sec % 60;
  const h = Math.floor(m / 60);
  return h ? `${h}:${String(m % 60).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}
