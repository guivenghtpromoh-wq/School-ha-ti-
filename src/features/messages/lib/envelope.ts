/**
 * Message envelope — lives INSIDE the end-to-end encrypted payload.
 *
 * The School Haïti API stores only ciphertext. To support quoted replies and
 * forwarding without changing the server schema or weakening encryption, the
 * plaintext is a small JSON envelope. Legacy plain-text messages (sent by the
 * previous client) are still decoded as `{ text }`.
 */
export interface ReplyRef {
  /** Quoted message id. */
  id: string;
  /** Display name of the quoted author (snapshot). */
  n: string;
  /** Quoted text excerpt (≤ 140 chars). */
  x: string;
}

export interface Envelope {
  text: string;
  reply?: ReplyRef;
  forwarded?: boolean;
  /** Attachment label snapshot (document title) — the document itself stays behind the access-controlled API. */
  att?: { title: string };
}

const MARK = 'shm1';

export function encodeEnvelope(env: Envelope): string {
  // Plain messages stay plain text so the other School Haïti clients read them as-is.
  if (!env.reply && !env.forwarded && !env.att?.title && !env.text.startsWith('{"v":"' + MARK + '"')) return env.text;
  const payload: Record<string, unknown> = { v: MARK, t: env.text };
  if (env.reply) payload.r = { id: env.reply.id, n: env.reply.n.slice(0, 80), x: env.reply.x.slice(0, 140) };
  if (env.forwarded) payload.f = 1;
  if (env.att?.title) payload.a = { t: env.att.title.slice(0, 160) };
  return JSON.stringify(payload);
}

export function decodeEnvelope(plain: string): Envelope {
  if (plain.startsWith('{"v":"' + MARK + '"')) {
    try {
      const p = JSON.parse(plain);
      const env: Envelope = { text: typeof p.t === 'string' ? p.t : '' };
      if (p.r && typeof p.r.id === 'string') {
        env.reply = { id: p.r.id, n: String(p.r.n ?? ''), x: String(p.r.x ?? '') };
      }
      if (p.f) env.forwarded = true;
      if (p.a && typeof p.a.t === 'string') env.att = { title: p.a.t };
      return env;
    } catch {
      /* fall through to plain text */
    }
  }
  return { text: plain };
}

const URL_RE = /\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/gi;

export function extractLinks(text: string): string[] {
  return Array.from(new Set(text.match(URL_RE) ?? []));
}

export type TextToken = { kind: 'text' | 'link' | 'mention'; value: string };

/** Splits message text into safe tokens (links and @mentions) — rendered as React nodes, never as HTML. */
export function tokenize(text: string, mentionNames: string[] = []): TextToken[] {
  const tokens: TextToken[] = [];
  const names = mentionNames.filter(Boolean).sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const mentionPart = names.length ? `|@(?:${names.join('|')})` : '';
  const re = new RegExp(`(${URL_RE.source}${mentionPart})`, 'gi');
  let last = 0;
  for (const m of text.matchAll(re)) {
    const i = m.index ?? 0;
    if (i > last) tokens.push({ kind: 'text', value: text.slice(last, i) });
    tokens.push({ kind: m[0].startsWith('@') ? 'mention' : 'link', value: m[0] });
    last = i + m[0].length;
  }
  if (last < text.length) tokens.push({ kind: 'text', value: text.slice(last) });
  return tokens;
}
