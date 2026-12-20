/**
 * School Haïti Messages — single source of truth for design tokens.
 *
 * Every dimension, colour, radius, duration and material used by the
 * messaging module is declared here and mirrored as CSS custom properties
 * in `messages.css` (see `cssVariables()`); components never hard-code values.
 */

export type ThemeName = 'light' | 'dark' | 'amoled';

export interface ThemePalette {
  background: string;
  surface: string;
  elevated: string;
  separator: string;
  deep: string;
  action: string;
  /** WCAG AA (≥4.5:1) derivation of `action` for small text and filled buttons. */
  actionText: string;
  accent: string;
  text: string;
  secondary: string;
  /** Secondary text on the grouped background (#F7F7F5 etc.) — darker where the mandated value falls under 4.5:1. */
  secondaryOnBg: string;
  bubbleIn: string;
  bubbleOut: string;
  bubbleOutText: string;
  /** Metadata (time, ticks) inside incoming / outgoing bubbles — ≥4.5:1. */
  metaIn: string;
  metaOut: string;
  chatWallpaper: string;
  danger: string;
  warning: string;
  onAction: string;
  focus: string;
  /** Glass tint (rgb triplet) — alpha comes from the material. */
  glassTint: string;
  glassBorder: string;
  glassHighlight: string;
  glassShadow: string;
  scrim: string;
}

export const palettes: Record<ThemeName, ThemePalette> = {
  light: {
    background: '#F7F7F5',
    surface: '#FFFFFF',
    elevated: '#FFFFFF',
    separator: '#E9EDE9',
    deep: '#075E54',
    action: '#128C7E',
    actionText: '#0E7A6E',
    accent: '#25D366',
    text: '#111B21',
    secondary: '#667781',
    secondaryOnBg: '#54656F',
    bubbleIn: '#FFFFFF',
    bubbleOut: '#D9FDD3',
    bubbleOutText: '#111B21',
    metaIn: '#54656F',
    metaOut: '#54656F',
    chatWallpaper: '#EFEAE2',
    danger: '#D93A3A',
    warning: '#946000',
    onAction: '#FFFFFF',
    focus: '#128C7E',
    glassTint: '255 255 255',
    glassBorder: 'rgba(17, 27, 33, 0.08)',
    glassHighlight: 'rgba(255, 255, 255, 0.7)',
    glassShadow: '0 8px 32px rgba(11, 20, 26, 0.12), 0 1px 2px rgba(11, 20, 26, 0.06)',
    scrim: 'rgba(11, 20, 26, 0.32)',
  },
  dark: {
    background: '#0B141A',
    surface: '#111B21',
    elevated: '#202C33',
    separator: '#2A3942',
    deep: '#005C4B',
    action: '#00A884',
    actionText: '#00A884',
    accent: '#25D366',
    text: '#E9EDEF',
    secondary: '#8696A0',
    secondaryOnBg: '#8696A0',
    bubbleIn: '#202C33',
    bubbleOut: '#005C4B',
    bubbleOutText: '#E9EDEF',
    metaIn: '#8696A0',
    metaOut: '#B5CCC7',
    chatWallpaper: '#0B141A',
    danger: '#F15C6D',
    warning: '#E5B64A',
    onAction: '#0B141A',
    focus: '#25D366',
    glassTint: '32 44 51',
    glassBorder: 'rgba(233, 237, 239, 0.10)',
    glassHighlight: 'rgba(255, 255, 255, 0.08)',
    glassShadow: '0 8px 32px rgba(0, 0, 0, 0.45), 0 1px 2px rgba(0, 0, 0, 0.3)',
    scrim: 'rgba(0, 0, 0, 0.55)',
  },
  amoled: {
    background: '#000000',
    surface: '#080808',
    elevated: '#121212',
    separator: '#252525',
    deep: '#005C4B',
    action: '#00A884',
    actionText: '#00A884',
    accent: '#25D366',
    text: '#FFFFFF',
    secondary: '#A0A0A0',
    secondaryOnBg: '#A0A0A0',
    bubbleIn: '#121212',
    bubbleOut: '#005C4B',
    bubbleOutText: '#FFFFFF',
    metaIn: '#A0A0A0',
    metaOut: '#B5CCC7',
    chatWallpaper: '#000000',
    danger: '#FF6B6B',
    warning: '#F2C14E',
    onAction: '#000000',
    focus: '#25D366',
    glassTint: '18 18 18',
    glassBorder: 'rgba(255, 255, 255, 0.10)',
    glassHighlight: 'rgba(255, 255, 255, 0.06)',
    glassShadow: '0 8px 32px rgba(0, 0, 0, 0.7)',
    scrim: 'rgba(0, 0, 0, 0.7)',
  },
};

/** 4 px grid. */
export const space = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 16: 64 } as const;

export const radius = {
  xs: 6,
  sm: 10,
  md: 14,
  bubble: 18,
  input: 22,
  modal: 24,
  nav: 32,
  full: 9999,
} as const;

export const size = {
  mobileMargin: 16,
  avatarRow: 52,
  avatarHeader: 38,
  avatarStatus: 56,
  avatarProfile: 96,
  avatarCall: 112,
  iconButton: 44,
  iconButtonLarge: 48,
  search: 44,
  primaryButton: 48,
  rowMinHeight: 76,
  settingsRowMinHeight: 52,
  navHeight: 64,
  navMaxWidth: 520,
  railWidth: 76,
  listPaneWidth: 380,
  infoPaneWidth: 360,
  headerHeight: 56,
  composerMinInput: 40,
  composerMaxInput: 140,
  bubbleMaxWidth: '82%',
  callControl: 60,
  statusRing: 2,
} as const;

export const iconSize = {
  navigation: 24,
  primary: 22,
  secondary: 20,
  small: 18,
  status: 16,
  info: 14,
} as const;

export const type = {
  largeTitle: { size: 32, weight: 700, line: 38, tracking: -0.4 },
  sectionTitle: { size: 24, weight: 650, line: 30, tracking: -0.2 },
  headline: { size: 17, weight: 600, line: 22, tracking: -0.1 },
  name: { size: 16, weight: 600, line: 21, tracking: 0 },
  message: { size: 16, weight: 400, line: 22, tracking: 0 },
  preview: { size: 14, weight: 400, line: 19, tracking: 0 },
  secondary: { size: 13, weight: 400, line: 18, tracking: 0 },
  time: { size: 12, weight: 400, line: 16, tracking: 0 },
  bubbleTime: { size: 11, weight: 400, line: 14, tracking: 0 },
  caption: { size: 12, weight: 500, line: 16, tracking: 0.2 },
} as const;

export const fontStack =
  "'Inter', -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, 'Noto Sans', Helvetica, Arial, sans-serif";

/** Motion system (ms) — see motion/transitions.ts for curves and helpers. */
export const duration = {
  press: 100,
  tab: 200,
  menu: 220,
  conversation: 260,
  message: 180,
  reaction: 250,
  modal: 260,
} as const;

export const easing = {
  standard: 'cubic-bezier(0.2, 0, 0, 1)',
  decelerate: 'cubic-bezier(0.05, 0.7, 0.1, 1)',
  accelerate: 'cubic-bezier(0.3, 0, 0.8, 0.15)',
  /** Subtle spring approximation (≈ 4% overshoot). */
  spring: 'cubic-bezier(0.34, 1.26, 0.64, 1)',
} as const;

/** Liquid Glass materials: blur radius + opacity range of the tint. */
export const materials = {
  primary: { blur: 28, opacity: 0.82, saturate: 1.8 },
  secondary: { blur: 18, opacity: 0.88, saturate: 1.6 },
  overlay: { blur: 24, opacity: 0.9, saturate: 1.7 },
} as const;

export const breakpoints = {
  xs: 320,
  sm: 480,
  md: 768,
  lg: 1024,
  xl: 1280,
} as const;

export type LayoutMode = 'compact' | 'wide-compact' | 'split' | 'desktop' | 'desktop-wide';

export function layoutForWidth(width: number): LayoutMode {
  if (width >= breakpoints.xl) return 'desktop-wide';
  if (width >= breakpoints.lg) return 'desktop';
  if (width >= breakpoints.md) return 'split';
  if (width >= breakpoints.sm) return 'wide-compact';
  return 'compact';
}

/** Flattens tokens into CSS custom properties applied on the module root. */
export function cssVariables(theme: ThemeName, textScale = 1, opts: { increaseContrast?: boolean } = {}): Record<string, string> {
  const p = palettes[theme];
  const vars: Record<string, string> = {
    '--shm-bg': p.background,
    '--shm-surface': p.surface,
    '--shm-elevated': p.elevated,
    '--shm-separator': p.separator,
    '--shm-deep': p.deep,
    '--shm-action': p.action,
    '--shm-action-text': p.actionText,
    '--shm-accent': p.accent,
    '--shm-meta-in': p.metaIn,
    '--shm-meta-out': p.metaOut,
    '--shm-text': p.text,
    '--shm-secondary': p.secondary,
    '--shm-secondary-bg': p.secondaryOnBg,
    '--shm-bubble-in': p.bubbleIn,
    '--shm-bubble-out': p.bubbleOut,
    '--shm-bubble-out-text': p.bubbleOutText,
    '--shm-wallpaper': p.chatWallpaper,
    '--shm-danger': p.danger,
    '--shm-warning': p.warning,
    '--shm-on-action': p.onAction,
    '--shm-focus': p.focus,
    '--shm-glass-tint': p.glassTint,
    '--shm-glass-border': p.glassBorder,
    '--shm-glass-highlight': p.glassHighlight,
    '--shm-glass-shadow': p.glassShadow,
    '--shm-scrim': p.scrim,
    '--shm-font': fontStack,
    '--shm-text-scale': String(textScale),
  };
  for (const [k, v] of Object.entries(radius)) vars[`--shm-r-${k}`] = `${v}px`;
  for (const [k, v] of Object.entries(duration)) vars[`--shm-d-${k}`] = `${v}ms`;
  for (const [k, v] of Object.entries(easing)) vars[`--shm-e-${k}`] = v;
  for (const [k, v] of Object.entries(materials)) {
    vars[`--shm-glass-${k}-blur`] = `${v.blur}px`;
    vars[`--shm-glass-${k}-alpha`] = String(v.opacity);
    vars[`--shm-glass-${k}-saturate`] = String(v.saturate);
  }
  if (opts.increaseContrast) {
    // Increased contrast: secondary text and separators move toward the primary text colour.
    vars['--shm-secondary'] = theme === 'light' ? '#3B4A54' : '#D1D7DB';
    vars['--shm-meta-in'] = vars['--shm-secondary'];
    vars['--shm-secondary-bg'] = vars['--shm-secondary'];
    vars['--shm-separator'] = theme === 'light' ? '#8696A0' : '#54656F';
    vars['--shm-glass-primary-alpha'] = '0.97';
    vars['--shm-glass-secondary-alpha'] = '0.98';
    vars['--shm-glass-overlay-alpha'] = '0.98';
  }
  return vars;
}
