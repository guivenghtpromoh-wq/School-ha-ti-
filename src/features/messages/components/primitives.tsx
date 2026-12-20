import React, { useEffect, useId, useRef } from 'react';
import { Icon } from '../icons/Icon';
import type { IconName } from '../icons/library';
import { avatarColor, initials } from '../lib/format';
import { useMessagesLocale, type StringKey } from '../i18n/strings';
import { useNav } from '../hooks/useNavigation';
import { ExitContext, Portal } from './portal';

/* ------------------------------------------------------------------ Avatar */

export const Avatar: React.FC<{
  name: string; src?: string | null; size?: number; seed?: string; presence?: boolean; group?: boolean; label?: string;
}> = ({ name, src, size = 52, seed, presence, group, label }) => {
  const [failed, setFailed] = React.useState(false);
  const showImg = src && !failed;
  return (
    <span
      className="shm-avatar"
      style={{ width: size, height: size, background: showImg ? 'var(--shm-separator)' : avatarColor(seed || name), fontSize: Math.round(size * 0.38) }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {showImg ? <img src={src!} alt="" onError={() => setFailed(true)} loading="lazy" decoding="async" />
        : group ? <Icon name="group" size={Math.round(size * 0.5)} /> : initials(name)}
      {presence && <span className="shm-avatar__presence" />}
    </span>
  );
};

/** Avatar wrapped in a segmented 2 px status ring (one arc per status). */
export const StatusRing: React.FC<{ segments: number; seen?: number; size?: number; children: React.ReactNode; muted?: boolean }> = ({ segments, seen = 0, size = 56, children, muted }) => {
  const r = size / 2 - 1.5;
  const c = 2 * Math.PI * r;
  const n = Math.max(1, segments);
  const gap = n > 1 ? Math.min(6, c / n / 4) : 0;
  const seg = c / n - gap;
  return (
    <span className="shm-status-ring" style={{ width: size + 6, height: size + 6 }}>
      <svg viewBox={`0 0 ${size + 6} ${size + 6}`} width={size + 6} height={size + 6} aria-hidden>
        {Array.from({ length: n }).map((_, i) => (
          <circle
            key={i}
            cx={(size + 6) / 2} cy={(size + 6) / 2} r={r + 1.5}
            fill="none"
            strokeWidth={2}
            stroke={muted || i < seen ? 'var(--shm-secondary)' : 'var(--shm-accent)'}
            strokeOpacity={muted || i < seen ? 0.55 : 1}
            strokeDasharray={n > 1 ? `${seg} ${c - seg}` : undefined}
            strokeDashoffset={n > 1 ? -(i * (seg + gap)) : undefined}
            strokeLinecap="round"
            transform={`rotate(-90 ${(size + 6) / 2} ${(size + 6) / 2})`}
          />
        ))}
      </svg>
      <span style={{ width: size - 4, height: size - 4, display: 'inline-flex' }}>{children}</span>
    </span>
  );
};

/* ------------------------------------------------------------------ Buttons */

export const IconButton: React.FC<{
  icon: IconName; label: string; onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void; size?: 44 | 48;
  variant?: 'plain' | 'accent' | 'filled'; disabled?: boolean; active?: boolean; iconSize?: number; pressed?: boolean;
  ariaExpanded?: boolean; id?: string;
}> = ({ icon, label, onClick, size = 44, variant = 'plain', disabled, active, iconSize, pressed, ariaExpanded, id }) => (
  <button
    type="button"
    id={id}
    className={`shm-icon-btn${size === 48 ? ' shm-icon-btn--48' : ''}${variant === 'accent' ? ' shm-icon-btn--accent' : variant === 'filled' ? ' shm-icon-btn--filled' : ''}`}
    aria-label={label}
    title={label}
    onClick={onClick}
    disabled={disabled}
    aria-pressed={pressed}
    aria-expanded={ariaExpanded}
  >
    <Icon name={icon} size={iconSize ?? 22} active={active} />
  </button>
);

/* ------------------------------------------------------------------ Headers */

export const ScreenHeader: React.FC<{
  title?: string; large?: string; back?: boolean | (() => void); actions?: React.ReactNode; leading?: React.ReactNode;
  grouped?: boolean; scrolled?: boolean; glass?: boolean; subtitle?: React.ReactNode; children?: React.ReactNode;
}> = ({ title, large, back, actions, leading, grouped, scrolled, glass = true, subtitle, children }) => {
  const nav = useNav();
  const { t } = useMessagesLocale();
  const onBack = typeof back === 'function' ? back : nav.pop;
  const exit = React.useContext(ExitContext);
  const exitButton = exit.inHeader ? (
    <button type="button" className="shm-exit-pill shm-pressable" onClick={exit.onExit} aria-label={t('backToSchool')}>
      <Icon name="back" size="small" /><span>School Haïti</span>
    </button>
  ) : <span style={{ width: 4 }} />;
  const showSmallTitle = title && (!large || scrolled);
  return (
    <header className={`shm-header ${glass && scrolled ? 'shm-glass shm-glass--primary' : grouped ? 'shm-header--grouped' : 'shm-header--solid'}${scrolled ? ' shm-header--scrolled' : ''}`} style={glass && scrolled ? { borderRadius: 0, borderLeft: 0, borderRight: 0, borderTop: 0 } : undefined}>
      <div className="shm-header__bar">
        {back ? <IconButton icon="back" label={t('back')} onClick={onBack} /> : leading ?? exitButton}
        <div className={`shm-header__title${back ? '' : ' shm-header__title--left'}`} aria-live="polite">
          {showSmallTitle && <div className="shm-t-headline shm-truncate shm-fade-in">{title}</div>}
          {subtitle && <div className="shm-t-secondary shm-truncate">{subtitle}</div>}
        </div>
        <div className="shm-header-actions">{actions}</div>
        {back && !actions && <span style={{ width: 44 }} aria-hidden />}
      </div>
      {large && !scrolled && <h1 className="shm-large-title shm-t-large" style={{ margin: 0 }}>{large}</h1>}
      {large && scrolled && <h1 className="shm-sr-only">{large}</h1>}
      {children}
    </header>
  );
};

/** Tracks whether a scroll container has scrolled past the large title. */
export function useScrolled(threshold = 24) {
  const [scrolled, setScrolled] = React.useState(false);
  const onScroll = React.useCallback((e: React.UIEvent<HTMLElement>) => {
    const v = e.currentTarget.scrollTop > threshold;
    setScrolled((s) => (s === v ? s : v));
  }, [threshold]);
  return { scrolled, onScroll };
}

/* ------------------------------------------------------------------ Search + chips */

export const SearchField: React.FC<{ value: string; onChange: (v: string) => void; placeholder: string; autoFocus?: boolean; onFocus?: () => void; inputRef?: React.Ref<HTMLInputElement> }> = ({ value, onChange, placeholder, autoFocus, onFocus, inputRef }) => {
  const { t } = useMessagesLocale();
  return (
    <div className="shm-search" role="search">
      <Icon name="search" size="small" />
      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        autoFocus={autoFocus}
        onFocus={onFocus}
        enterKeyHint="search"
        autoComplete="off"
      />
      {value && (
        <button type="button" className="shm-icon-btn" style={{ width: 32, height: 32 }} aria-label={t('clear')} onClick={() => onChange('')}>
          <Icon name="close" size="small" />
        </button>
      )}
    </div>
  );
};

export interface ChipDef { id: string; label: string; count?: number }
export const FilterChips: React.FC<{ chips: ChipDef[]; value: string; onChange: (id: string) => void; label: string; trailing?: React.ReactNode }> = ({ chips, value, onChange, label, trailing }) => (
  <div className="shm-chips" role="toolbar" aria-label={label}>
    {chips.map((c) => (
      <button key={c.id} type="button" className="shm-chip shm-pressable" aria-pressed={value === c.id} onClick={() => onChange(c.id)}>
        {c.label}
        {c.count ? <span className="shm-chip__count">{c.count}</span> : null}
      </button>
    ))}
    {trailing}
  </div>
);

/* ------------------------------------------------------------------ Grouped cells */

export const Group: React.FC<{ header?: string; footer?: React.ReactNode; children: React.ReactNode }> = ({ header, footer, children }) => {
  const id = useId();
  return (
    <section aria-labelledby={header ? id : undefined}>
      {header && <h2 id={id} className="shm-group__header shm-t-caption" style={{ margin: 0 }}>{header}</h2>}
      <div className="shm-group" role="list">{children}</div>
      {footer && <div className="shm-group__footer shm-t-secondary">{footer}</div>}
    </section>
  );
};

export const Cell: React.FC<{
  icon?: IconName; iconBg?: string; title: React.ReactNode; subtitle?: React.ReactNode; value?: React.ReactNode;
  onClick?: () => void; chevron?: boolean; danger?: boolean; trailing?: React.ReactNode; disabled?: boolean; as?: 'button' | 'div';
  ariaLabel?: string;
}> = ({ icon, iconBg: iconBgProp, title, subtitle, value, onClick, chevron, danger, trailing, disabled, ariaLabel }) => {
  const iconBg = iconBgProp ?? (danger ? '#D93A3A' : '#128C7E');
  const inner = (
    <>
      {icon && <span className="shm-cell__icon" style={{ background: iconBg }}><Icon name={icon} size="small" /></span>}
      <span className="shm-cell__body">
        <span className="shm-t-body" style={{ display: 'block' }}>{title}</span>
        {subtitle && <span className="shm-t-secondary" style={{ display: 'block', marginTop: 2 }}>{subtitle}</span>}
      </span>
      {value != null && <span className="shm-cell__value shm-truncate">{value}</span>}
      {trailing}
      {chevron && <Icon name="chevronRight" size="small" style={{ color: 'var(--shm-secondary)' }} />}
    </>
  );
  const cls = `shm-cell${icon ? '' : ' shm-cell--noicon'}${danger ? ' shm-cell--danger' : ''}`;
  if (onClick) {
    return <button type="button" role="listitem" className={cls} onClick={onClick} disabled={disabled} aria-label={ariaLabel} style={disabled ? { opacity: 0.55, cursor: 'not-allowed' } : undefined}>{inner}</button>;
  }
  return <div role="listitem" className={cls} aria-label={ariaLabel}>{inner}</div>;
};

export const Switch: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }> = ({ checked, onChange, label, disabled }) => (
  <button type="button" role="switch" aria-checked={checked} aria-label={label} className="shm-switch" disabled={disabled} onClick={() => onChange(!checked)} />
);

export const SwitchCell: React.FC<{ icon?: IconName; iconBg?: string; title: string; subtitle?: React.ReactNode; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }> = (p) => (
  <Cell icon={p.icon} iconBg={p.iconBg} title={p.title} subtitle={p.subtitle} trailing={<Switch checked={p.checked} onChange={p.onChange} label={p.title} disabled={p.disabled} />} />
);

export function Segmented<T extends string>({ options, value, onChange, label }: { options: { id: NoInfer<T>; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="shm-segmented" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" role="tab" aria-selected={value === o.id} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ States */

export type StateKind = 'empty' | 'loading' | 'error' | 'offline' | 'forbidden' | 'dependency' | 'noResults';

export const StateView: React.FC<{
  kind: StateKind; title?: string; body?: React.ReactNode; icon?: IconName; action?: { label: string; onClick: () => void }; compact?: boolean;
}> = ({ kind, title, body, icon, action, compact }) => {
  const { t } = useMessagesLocale();
  if (kind === 'loading') {
    return (
      <div className="shm-state" role="status" aria-live="polite" style={compact ? { minHeight: 120 } : undefined}>
        <span className="shm-spinner" aria-hidden />
        <p className="shm-t-secondary">{title || t('loading')}</p>
      </div>
    );
  }
  const defaults: Record<Exclude<StateKind, 'loading'>, { icon: IconName; title: StringKey; body?: StringKey; art: string }> = {
    empty: { icon: 'chats', title: 'chatsEmptyTitle', art: '' },
    noResults: { icon: 'search', title: 'noResults', art: ' shm-state__art--neutral' },
    error: { icon: 'alertCircle', title: 'errorTitle', body: 'errorBody', art: ' shm-state__art--danger' },
    offline: { icon: 'wifiOff', title: 'offlineTitle', body: 'offlineBody', art: ' shm-state__art--neutral' },
    forbidden: { icon: 'lock', title: 'forbiddenTitle', body: 'forbiddenBody', art: ' shm-state__art--warn' },
    dependency: { icon: 'info', title: 'dependencyTitle', art: ' shm-state__art--warn' },
  };
  const d = defaults[kind];
  return (
    <div className="shm-state shm-fade-in" role={kind === 'error' || kind === 'offline' ? 'alert' : 'status'} style={compact ? { minHeight: 160, padding: '24px 24px' } : undefined}>
      <span className={`shm-state__art${d.art}`}><Icon name={icon || d.icon} size={40} strokeWidth={1.6} /></span>
      <h2 className="shm-t-headline">{title || t(d.title)}</h2>
      {(body || d.body) && <p className="shm-t-secondary">{body || t(d.body!)}</p>}
      {kind === 'dependency' && <DependencyTag />}
      {action && <button type="button" className="shm-btn shm-btn--tonal" onClick={action.onClick} style={{ marginTop: 8 }}>{action.label}</button>}
    </div>
  );
};

export const DependencyTag: React.FC<{ label?: string }> = ({ label }) => {
  const { t } = useMessagesLocale();
  return <span className="shm-dependency-tag"><Icon name="info" size="info" />{label || t('dependencyTag')}</span>;
};

export const Banner: React.FC<{ kind: 'info' | 'warn' | 'offline'; icon?: IconName; children: React.ReactNode; action?: React.ReactNode }> = ({ kind, icon, children, action }) => (
  <div className={`shm-banner shm-banner--${kind}`} role={kind === 'warn' ? 'alert' : 'status'}>
    <Icon name={icon || (kind === 'offline' ? 'wifiOff' : kind === 'warn' ? 'alertCircle' : 'info')} size="small" style={{ marginTop: 1, color: kind === 'warn' ? 'var(--shm-warning)' : 'var(--shm-action-text)' }} />
    <div style={{ flex: 1 }}>{children}</div>
    {action}
  </div>
);

export const RowSkeleton: React.FC<{ count?: number }> = ({ count = 7 }) => {
  const { t } = useMessagesLocale();
  return (
    <div role="status" aria-label={t('loading')}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="shm-row" aria-hidden style={{ pointerEvents: 'none' }}>
          <span className="shm-skeleton" style={{ width: 52, height: 52, borderRadius: 26, flex: 'none' }} />
          <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="shm-skeleton" style={{ height: 14, width: `${50 + ((i * 17) % 30)}%` }} />
            <span className="shm-skeleton" style={{ height: 12, width: `${60 + ((i * 23) % 30)}%` }} />
          </span>
        </div>
      ))}
    </div>
  );
};

/* ------------------------------------------------------------------ Sheet (modal) */

export const Sheet: React.FC<{ open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode }> = ({ open, onClose, title, children, footer }) => {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const { t } = useMessagesLocale();
  useFocusTrap(ref, open, onClose);
  if (!open) return null;
  return (
    <Portal>
      <div className="shm-scrim" onClick={onClose} aria-hidden />
      <div ref={ref} className="shm-sheet shm-glass shm-glass--overlay" role="dialog" aria-modal="true" aria-labelledby={id}>
        <span className="shm-sheet__grabber" aria-hidden />
        <div className="shm-header__bar" style={{ height: 52 }}>
          <span style={{ width: 44 }} />
          <h2 id={id} className="shm-header__title shm-t-headline" style={{ margin: 0 }}>{title}</h2>
          <IconButton icon="close" label={t('close')} onClick={onClose} />
        </div>
        <div className="shm-scroll" style={{ paddingBottom: 16 }}>{children}</div>
        {footer && <div style={{ padding: '8px 16px 16px' }}>{footer}</div>}
      </div>
    </Portal>
  );
};

/** Focus trap + Escape for dialogs; restores focus to the opener on close. */
export function useFocusTrap(ref: React.RefObject<HTMLElement | null>, active: boolean, onClose: () => void) {
  useEffect(() => {
    if (!active) return;
    const opener = document.activeElement as HTMLElement | null;
    const node = ref.current;
    const focusables = () => Array.from(node?.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input, textarea, select, [tabindex]:not([tabindex="-1"])') ?? []);
    const first = focusables()[0];
    window.setTimeout(() => (first ?? node)?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
      if (e.key !== 'Tab') return;
      const list = focusables();
      if (!list.length) return;
      const a = list[0]; const z = list[list.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('keydown', onKey, true); opener?.focus?.(); };
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
}

/* ------------------------------------------------------------------ Section title */

export const SectionTitle: React.FC<{ children: React.ReactNode; action?: React.ReactNode }> = ({ children, action }) => (
  <div style={{ display: 'flex', alignItems: 'center', padding: '20px 16px 8px', gap: 8 }}>
    <h2 className="shm-t-headline" style={{ margin: 0, flex: 1 }}>{children}</h2>
    {action}
  </div>
);
