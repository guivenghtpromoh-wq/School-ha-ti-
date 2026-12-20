import type { MsgLang } from '../i18n/strings';
import { translate } from '../i18n/strings';

const localeOf = (lang: MsgLang) => (lang === 'ht' ? 'fr-HT' : 'fr-FR');

function startOfDay(d: Date) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }

export function formatClock(iso: string | Date | undefined, lang: MsgLang): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(localeOf(lang), { hour: '2-digit', minute: '2-digit' });
}

/** Conversation-list timestamp: time today, "Hier", weekday this week, else short date. */
export function formatListTime(iso: string | undefined, lang: MsgLang): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const days = Math.round((startOfDay(new Date()).getTime() - startOfDay(d).getTime()) / 86400000);
  if (days <= 0) return formatClock(d, lang);
  if (days === 1) return translate(lang, 'yesterday');
  if (days < 7) return d.toLocaleDateString(localeOf(lang), { weekday: 'long' });
  return d.toLocaleDateString(localeOf(lang), { day: '2-digit', month: '2-digit', year: '2-digit' });
}

export function formatDayLabel(iso: string, lang: MsgLang): string {
  const d = new Date(iso);
  const days = Math.round((startOfDay(new Date()).getTime() - startOfDay(d).getTime()) / 86400000);
  if (days <= 0) return translate(lang, 'today');
  if (days === 1) return translate(lang, 'yesterday');
  return d.toLocaleDateString(localeOf(lang), { weekday: 'long', day: 'numeric', month: 'long', year: days > 300 ? 'numeric' : undefined });
}

export function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function initials(name: string | undefined | null): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/** Deterministic avatar background from the School Haïti green family (all ≥4.5:1 with white). */
const AVATAR_COLORS = ['#075E54', '#0E7A6E', '#1F6F8B', '#5E4B8B', '#8B4B62', '#7A5C12', '#2F6B3A', '#40556B'];
export function avatarColor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}

export function formatBytes(n: number | undefined): string {
  if (!n || n < 0) return '0 o';
  const u = ['o', 'Ko', 'Mo', 'Go'];
  let i = 0; let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v < 10 && i > 0 ? 1 : 0)} ${u[i]}`;
}

export function hostOf(url: string): string {
  try { return new URL(url).host.replace(/^www\./, ''); } catch { return url; }
}

/** Groups a fingerprint like "SHA256:AB:CD:…" into readable 4-char blocks. */
export function safetyBlocks(fp: string): string[] {
  const hex = fp.replace(/^SHA256:/, '').replace(/:/g, '');
  return hex.match(/.{1,4}/g) ?? [];
}
