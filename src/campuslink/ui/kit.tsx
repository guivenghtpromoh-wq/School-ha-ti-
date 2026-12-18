import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from './Icon';
import { useT } from '../i18n';

export function TopBar({ title, back = true, right, onBack }: { title?: React.ReactNode; back?: boolean; right?: React.ReactNode; onBack?: () => void }) {
  const nav = useNavigate();
  const { t } = useT();
  return (
    <header className="cl-topbar">
      {back ? (
        <button className="cl-iconbtn" aria-label={t('app.back')} onClick={() => (onBack ? onBack() : Number.isInteger(window.history.state?.idx) && window.history.state.idx > 0 ? nav(-1) : nav('/campuslink'))}>
          <Icon name="navigation/back" />
        </button>
      ) : <span style={{ width: 8 }} />}
      <h1>{title}</h1>
      {right}
    </header>
  );
}

export function Avatar({ url, name, size = 40 }: { url?: string | null; name?: string; size?: number }) {
  const initials = (name || '?').trim().split(/\s+/).slice(0, 2).map((s) => s[0]?.toUpperCase() || '').join('');
  return (
    <span className="cl-avatar" style={{ width: size, height: size, fontSize: Math.max(11, size * 0.36) }}>
      {url ? <img src={url} alt="" loading="lazy" /> : initials}
    </span>
  );
}

export function Verified({ size = 16 }: { size?: number }) {
  return <span className="cl-verified"><Icon name="profile/verified" size={size} label="Vérifié" /></span>;
}

export function Spinner({ label }: { label?: string }) {
  const { t } = useT();
  return <div role="status" aria-live="polite" style={{ display: 'flex', justifyContent: 'center', padding: 24 }}><div className="cl-spinner" /><span className="cl-sr">{label || t('app.loading')}</span></div>;
}

export function Empty({ icon = 'system/info', title, body, action }: { icon?: string; title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="cl-empty">
      <Icon name={icon} size={40} />
      <h2>{title}</h2>
      {body && <p>{body}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: any; onRetry?: () => void }) {
  const { t } = useT();
  const msg = errorMessage(error, t);
  return (
    <div className="cl-empty" role="alert">
      <Icon name="system/alert" size={40} />
      <p style={{ color: 'var(--cl-text)' }}>{msg}</p>
      {onRetry && <button className="cl-btn cl-btn-secondary" onClick={onRetry}><Icon name="video/retry" size={20} />{t('app.retry')}</button>}
    </div>
  );
}

export function errorMessage(error: any, t: (k: string) => string): string {
  if (!error) return t('app.error');
  if (error.code === 'NETWORK') return t('app.offline');
  if (error.status === 404) return error.message && error.message !== 'Erreur' ? error.message : t('app.notFound');
  return error.message && error.message !== 'Erreur' ? error.message : t('app.error');
}

export function Sheet({ title, onClose, children, labelledBy }: { title: string; onClose: () => void; children: React.ReactNode; labelledBy?: string }) {
  const { t } = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [onClose]);
  const id = labelledBy || `sheet-${title.replace(/\W+/g, '-')}`;
  return (
    <div className="cl-scrim" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cl-sheet" role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} ref={ref}>
        <div className="cl-sheet-head">
          <h2 id={id}>{title}</h2>
          <button className="cl-iconbtn" aria-label={t('app.close')} onClick={onClose}><Icon name="navigation/close" /></button>
        </div>
        <div className="cl-sheet-body">{children}</div>
      </div>
    </div>
  );
}

export function MenuItem({ icon, label, onClick, danger, disabled }: { icon: string; label: string; onClick: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <button className="cl-menu-item" onClick={onClick} disabled={disabled} style={danger ? { color: 'var(--cl-danger)' } : undefined}>
      <Icon name={icon} />
      <span>{label}</span>
    </button>
  );
}

export function Switch({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button className="cl-switch-row" role="switch" aria-checked={checked} onClick={() => !disabled && onChange(!checked)} disabled={disabled}>
      <span className="cl-grow">
        <span style={{ display: 'block' }}>{label}</span>
        {hint && <span className="cl-hint" style={{ display: 'block' }}>{hint}</span>}
      </span>
      <span className="cl-switch" aria-checked={checked} />
    </button>
  );
}

export function Field({ label, hint, children, htmlFor }: { label: string; hint?: string; children: React.ReactNode; htmlFor?: string }) {
  return (
    <div className="cl-field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <span className="cl-hint">{hint}</span>}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items, label, className, iconOnly = false }: { value: T; onChange: (v: T) => void; items: { id: T; label: string; badge?: number; icon?: string }[]; label: string; className?: string; iconOnly?: boolean }) {
  return (
    <div className={`cl-tabs${className ? ` ${className}` : ''}`} role="tablist" aria-label={label}>
      {items.map((it) => (
        <button key={it.id} type="button" role="tab" aria-selected={value === it.id} aria-label={it.label} title={it.label} className="cl-tab" onClick={() => onChange(it.id)}>
          {it.icon && <Icon name={it.icon} size={24} className="cl-tab-icon" />}
          {!iconOnly && <span className="cl-tab-label">{it.label}</span>}
          {it.badge ? <span className="cl-badge" style={{ marginLeft: 6 }}>{it.badge > 99 ? '99+' : it.badge}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function UserRow({ user, sub, right, onClick }: { user: { displayName: string; handle: string; avatarUrl?: string | null; isVerified?: boolean }; sub?: React.ReactNode; right?: React.ReactNode; onClick?: () => void }) {
  return (
    <div className="cl-item">
      <button className="cl-row cl-grow" style={{ textAlign: 'left', minHeight: 48 }} onClick={onClick}>
        <Avatar url={user.avatarUrl} name={user.displayName} size={44} />
        <span className="cl-grow">
          <span className="cl-row" style={{ gap: 4 }}><b className="cl-ellipsis">{user.displayName}</b>{user.isVerified && <Verified size={14} />}</span>
          <span className="cl-small cl-ellipsis" style={{ display: 'block' }}>@{user.handle}{sub ? <> · {sub}</> : null}</span>
        </span>
      </button>
      {right}
    </div>
  );
}
