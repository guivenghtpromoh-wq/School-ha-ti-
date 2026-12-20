import { describe, expect, it } from 'vitest';
import { decodeEnvelope, encodeEnvelope, extractLinks, tokenize } from '../../src/features/messages/lib/envelope';
import { formatBytes, initials, safetyBlocks } from '../../src/features/messages/lib/format';
import { unreadInfo } from '../../src/features/messages/lib/unread';
import { formatDuration } from '../../src/features/messages/lib/callLog';
import { palettes, layoutForWidth, cssVariables } from '../../src/features/messages/theme/tokens';
import { icons, iconNames, iconCategories } from '../../src/features/messages/icons/library';
import { isSafeAttachment } from '../../src/features/messages/components/Bubble';
import { defaultPrefs } from '../../src/features/messages/hooks/usePrefs';

function lum(hex: string) {
  const v = hex.replace('#', '').match(/.{2}/g)!.map((h) => parseInt(h, 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

describe('message envelope', () => {
  it('round-trips text, reply, forward and attachment label', () => {
    const env = { text: 'Bonjour', reply: { id: 'm1', n: 'Direction', x: 'Réunion jeudi' }, forwarded: true, att: { title: 'Bulletin.pdf' } };
    expect(decodeEnvelope(encodeEnvelope(env))).toEqual(env);
  });
  it('treats legacy plaintext (and malformed envelopes) as plain text', () => {
    expect(decodeEnvelope('Salut')).toEqual({ text: 'Salut' });
    expect(decodeEnvelope('{"v":"shm1",broken')).toEqual({ text: '{"v":"shm1",broken' });
  });
  it('tokenizes links and mentions without HTML', () => {
    const toks = tokenize('Voir https://example.org/a. @Marie <b>', ['Marie']);
    expect(toks.map((t) => t.kind)).toEqual(['text', 'link', 'text', 'mention', 'text']);
    expect(extractLinks('a https://x.ht b https://x.ht')).toEqual(['https://x.ht']);
  });
});

describe('attachments', () => {
  it('accepts only access-controlled School Haïti document URLs', () => {
    expect(isSafeAttachment('/api/documents/abc-123/download')).toBe(true);
    expect(isSafeAttachment('https://evil.example/x')).toBe(false);
    expect(isSafeAttachment('javascript:alert(1)')).toBe(false);
    expect(isSafeAttachment('/api/documents/../users/download')).toBe(false);
  });
});

describe('format helpers', () => {
  it('formats sizes, initials, fingerprints and durations', () => {
    expect(formatBytes(0)).toBe('0 o');
    expect(formatBytes(1536)).toBe('1.5 Ko');
    expect(initials('Marie Claire Joseph')).toBe('MJ');
    expect(initials('')).toBe('?');
    expect(safetyBlocks('SHA256:ABCD:EF01:2345')).toEqual(['ABCD', 'EF01', '2345']);
    expect(formatDuration(75)).toMatch(/1:15/);
  });
});

describe('unread state', () => {
  const conv = (lastAt: string, sender = 'peer') => ({
    id: 'c1', organizationId: 'o', isGroup: false, name: '', members: [], peer: null, title: 'X', total: 3, previewLoaded: true,
    last: { id: 'm', conversationId: 'c1', senderId: sender, ciphertext: '', iv: '', createdAt: lastAt, env: { text: '' }, localStatus: 'sent' as const },
  });
  it('shows a dot when the latest incoming message is unseen', () => {
    expect(unreadInfo(conv('2026-01-02T00:00:00Z'), defaultPrefs, 'me')).toEqual({ count: 0, dot: true });
  });
  it('is read when seen locally or sent by me', () => {
    const prefs = { ...defaultPrefs, lastRead: { c1: '2026-01-03T00:00:00Z' } };
    expect(unreadInfo(conv('2026-01-02T00:00:00Z'), prefs, 'me').dot).toBe(false);
    expect(unreadInfo(conv('2026-01-02T00:00:00Z', 'me'), defaultPrefs, 'me').dot).toBe(false);
  });
});

describe('design tokens', () => {
  it('meets WCAG AA (4.5:1) for text in every theme', () => {
    for (const [name, p] of Object.entries(palettes)) {
      const pairs: [string, string, string][] = [
        ['text/bg', p.text, p.background], ['text/surface', p.text, p.surface], ['secondary/surface', p.secondary, p.surface],
        ['secondaryOnBg/bg', p.secondaryOnBg, p.background], ['actionText/surface', p.actionText, p.surface],
        ['text/bubbleIn', p.text, p.bubbleIn], ['bubbleOutText/bubbleOut', p.bubbleOutText, p.bubbleOut],
        ['metaIn/bubbleIn', p.metaIn, p.bubbleIn], ['metaOut/bubbleOut', p.metaOut, p.bubbleOut],
      ];
      for (const [label, fg, bg] of pairs) expect(contrast(fg, bg), `${name} ${label}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('uses the mandated palettes', () => {
    expect(palettes.light.surface).toBe('#FFFFFF');
    expect(palettes.dark.background).toBe('#0B141A');
    expect(palettes.amoled.background).toBe('#000000');
    expect(palettes.light.bubbleOut).toBe('#D9FDD3');
    expect(palettes.dark.bubbleOut).toBe('#005C4B');
  });
  it('maps breakpoints to layouts', () => {
    expect(layoutForWidth(320)).toBe('compact');
    expect(layoutForWidth(600)).toBe('wide-compact');
    expect(layoutForWidth(900)).toBe('split');
    expect(layoutForWidth(1100)).toBe('desktop');
    expect(layoutForWidth(1440)).toBe('desktop-wide');
    expect(cssVariables('dark', 1.2)['--shm-text-scale']).toBe('1.2');
  });
});

describe('icon library', () => {
  it('has at least 90 custom icons covering all 11 categories', () => {
    expect(iconNames.length).toBeGreaterThanOrEqual(90);
    expect(Object.keys(iconCategories).sort()).toEqual(['calls', 'communities', 'conversations', 'groups', 'media', 'messages', 'navigation', 'reactions', 'security', 'settings', 'status']);
  });
  it('every icon has bilingual labels and SVG body', () => {
    for (const n of iconNames) {
      const d = icons[n] as { label: { fr: string; ht: string }; body: string };
      expect(d.label.fr && d.label.ht, n).toBeTruthy();
      expect(d.body, n).toMatch(/<(path|circle|rect|line|polyline|polygon|ellipse)/);
      expect(d.body, n).not.toMatch(/<script|on\w+=/i);
    }
  });
});
