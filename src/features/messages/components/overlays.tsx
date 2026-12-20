import React, { createContext, useCallback, useContext, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '../icons/Icon';
import type { IconName } from '../icons/library';
import { useFocusTrap } from './primitives';
import { Portal } from './portal';
import { useMessagesLocale } from '../i18n/strings';

/* ------------------------------------------------------------------ Toast */

interface ToastMsg { id: number; text: string; icon?: IconName; tone?: 'neutral' | 'warn' | 'error' }
const ToastContext = createContext<(text: string, opts?: { icon?: IconName; tone?: 'neutral' | 'warn' | 'error' }) => void>(() => {});

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toast, setToast] = useState<ToastMsg | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((text: string, opts?: { icon?: IconName; tone?: 'neutral' | 'warn' | 'error' }) => {
    window.clearTimeout(timer.current);
    setToast({ id: Date.now(), text, ...opts });
    timer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div aria-live="polite" role="status" className="shm-sr-only">{toast?.text}</div>
      {toast && (
        <Portal><div key={toast.id} className="shm-toast shm-glass shm-glass--overlay" aria-hidden>
          <Icon name={toast.icon || (toast.tone === 'warn' || toast.tone === 'error' ? 'alertCircle' : 'checkCircle')} size="small" style={{ color: toast.tone === 'error' ? 'var(--shm-danger)' : toast.tone === 'warn' ? 'var(--shm-warning)' : 'var(--shm-action-text)' }} />
          <span>{toast.text}</span>
        </div></Portal>
      )}
    </ToastContext.Provider>
  );
};

export const useToast = () => useContext(ToastContext);

/* ------------------------------------------------------------------ Context menu */

export interface MenuItem {
  id: string;
  label: string;
  icon: IconName;
  onSelect?: () => void;
  danger?: boolean;
  /** When set, the item is shown disabled with an "unavailable" hint and this explanation. */
  dependency?: string;
  separatorBefore?: boolean;
}

export interface MenuAnchor { x: number; y: number }

/**
 * Liquid Glass context menu, positioned next to the pressed element and clamped to the viewport.
 * Optional reaction bar on top (used for messages).
 */
export const ContextMenu: React.FC<{
  open: boolean; anchor: MenuAnchor | null; items: MenuItem[]; onClose: () => void; label: string;
  header?: React.ReactNode; onDependency?: (text: string) => void;
}> = ({ open, anchor, items, onClose, label, header, onDependency }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; origin: string } | null>(null);
  const { t } = useMessagesLocale();
  useFocusTrap(ref, open, onClose);

  useLayoutEffect(() => {
    if (!open || !anchor || !ref.current) return;
    const root = ref.current.offsetParent as HTMLElement | null;
    const bounds = root?.getBoundingClientRect() ?? { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    const w = ref.current.offsetWidth; const h = ref.current.offsetHeight;
    let left = anchor.x - bounds.left; let top = anchor.y - bounds.top;
    const flipX = left + w > bounds.width - 12; const flipY = top + h > bounds.height - 12;
    if (flipX) left = Math.max(12, left - w);
    if (flipY) top = Math.max(12, top - h);
    setPos({ left, top, origin: `${flipY ? 'bottom' : 'top'} ${flipX ? 'right' : 'left'}` });
  }, [open, anchor]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const list = Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const i = list.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'ArrowDown' ? (i + 1) % list.length : (i - 1 + list.length) % list.length;
    list[next]?.focus();
  };

  if (!open || !anchor) return null;
  return (
    <Portal>
      <div className="shm-scrim" style={{ background: 'color-mix(in srgb, var(--shm-scrim) 55%, transparent)' }} onClick={onClose} onContextMenu={(e) => { e.preventDefault(); onClose(); }} aria-hidden />
      <div
        ref={ref}
        className="shm-menu-wrap"
        style={{ position: 'absolute', zIndex: 32, left: pos?.left ?? -9999, top: pos?.top ?? -9999, ['--shm-menu-origin' as string]: pos?.origin }}
        onKeyDown={onKeyDown}
      >
        {header}
        <div className="shm-menu shm-glass shm-glass--overlay" role="menu" aria-label={label} style={{ position: 'relative' }}>
          {items.map((it) => (
            <React.Fragment key={it.id}>
              {it.separatorBefore && <div className="shm-menu__sep" role="separator" />}
              <button
                type="button"
                role="menuitem"
                className={`shm-menu__item${it.danger ? ' shm-menu__item--danger' : ''}`}
                aria-disabled={it.dependency ? true : undefined}
                title={it.dependency}
                onClick={() => {
                  if (it.dependency) { onDependency?.(it.dependency); return; }
                  onClose();
                  it.onSelect?.();
                }}
              >
                <Icon name={it.icon} size="secondary" />
                <span style={{ flex: 1 }}>{it.label}</span>
                {it.dependency && <span className="shm-menu__hint">{t('unavailable')}</span>}
              </button>
            </React.Fragment>
          ))}
        </div>
      </div>
    </Portal>
  );
};

/** Long-press (touch) + right-click (mouse) + Shift+F10 / ContextMenu key (keyboard). */
export function useLongPress(onLongPress: (anchor: MenuAnchor) => void, ms = 420) {
  const timer = useRef<number | undefined>(undefined);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const clear = () => { window.clearTimeout(timer.current); start.current = null; };
  return {
    fired,
    handlers: {
      onPointerDown: (e: React.PointerEvent) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        fired.current = false;
        start.current = { x: e.clientX, y: e.clientY };
        const { clientX, clientY } = e;
        if (e.pointerType !== 'mouse') {
          timer.current = window.setTimeout(() => { fired.current = true; onLongPress({ x: clientX, y: clientY }); }, ms);
        }
      },
      onPointerMove: (e: React.PointerEvent) => {
        if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) clear();
      },
      onPointerUp: clear,
      onPointerCancel: clear,
      onContextMenu: (e: React.MouseEvent) => {
        e.preventDefault();
        clear();
        fired.current = true;
        onLongPress({ x: e.clientX, y: e.clientY });
      },
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
          e.preventDefault();
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          onLongPress({ x: r.left + 24, y: r.bottom - 8 });
        }
      },
    },
  };
}
