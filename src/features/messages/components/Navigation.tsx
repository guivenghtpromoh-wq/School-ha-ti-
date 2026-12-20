import React, { useRef } from 'react';
import { Icon } from '../icons/Icon';
import type { IconName } from '../icons/library';
import { tabOrder, useNav, type TabId } from '../hooks/useNavigation';
import { useMessagesLocale, type StringKey } from '../i18n/strings';
import { haptic } from '../motion/transitions';

export const tabMeta: Record<TabId, { icon: IconName; label: StringKey }> = {
  updates: { icon: 'updates', label: 'tabUpdates' },
  calls: { icon: 'calls', label: 'tabCalls' },
  communities: { icon: 'communities', label: 'tabCommunities' },
  chats: { icon: 'chats', label: 'tabChats' },
  you: { icon: 'you', label: 'tabYou' },
};

/** Roving-focus keyboard support shared by the tab bar and the rail (WAI-ARIA tabs pattern). */
function useRoving(onPick: (t: TabId) => void) {
  const ref = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    const btns = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('[data-tab]') ?? []);
    const i = btns.indexOf(document.activeElement as HTMLButtonElement);
    let n = i;
    if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = btns.length - 1;
    else n = (i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length;
    btns[n]?.focus();
    onPick(btns[n].dataset.tab as TabId);
  };
  return { ref, onKeyDown };
}

/** Floating Liquid Glass tab bar (mobile): 64 px high, max 520 px, radius 32, five equal zones. */
export const GlassTabBar: React.FC<{ badges: Partial<Record<TabId, number>>; hidden?: boolean }> = ({ badges, hidden }) => {
  const nav = useNav();
  const { t } = useMessagesLocale();
  const pick = (id: TabId) => { if (id !== nav.tab) haptic(6); nav.setTab(id); };
  const { ref, onKeyDown } = useRoving(pick);
  const index = tabOrder.indexOf(nav.tab);
  return (
    <div className="shm-tabbar-wrap" style={hidden ? { transform: 'translateY(140%)', transition: 'transform var(--shm-d-tab) var(--shm-e-accelerate)' } : { transition: 'transform var(--shm-d-tab) var(--shm-e-decelerate)' }} aria-hidden={hidden || undefined}>
      <nav aria-label={t('mainNav')} style={{ width: '100%', maxWidth: 520 }}>
        <div ref={ref} className="shm-tabbar shm-glass shm-glass--primary" role="tablist" aria-orientation="horizontal" onKeyDown={onKeyDown}>
          <span className="shm-tabbar__indicator" aria-hidden style={{ transform: `translateX(${index * 100}%)` }} />
          {tabOrder.map((id) => {
            const m = tabMeta[id];
            const selected = nav.tab === id;
            const badge = badges[id];
            return (
              <button
                key={id}
                type="button"
                role="tab"
                data-tab={id}
                className="shm-tab"
                aria-selected={selected}
                tabIndex={hidden ? -1 : selected ? 0 : -1}
                aria-label={badge ? `${t(m.label)}, ${badge}` : t(m.label)}
                onClick={() => pick(id)}
              >
                <span className="shm-tab__icon"><Icon name={m.icon} size="navigation" active={selected} /></span>
                <span aria-hidden>{t(m.label)}</span>
                {badge ? <span className="shm-badge shm-tab__badge" aria-hidden>{badge > 99 ? '99+' : badge}</span> : null}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};

/** Desktop side rail: brand, five destinations, and a clear way back to School Haïti. */
export const SideRail: React.FC<{ badges: Partial<Record<TabId, number>>; onExit: () => void; schoolName?: string }> = ({ badges, onExit, schoolName }) => {
  const nav = useNav();
  const { t } = useMessagesLocale();
  const { ref, onKeyDown } = useRoving((id) => nav.setTab(id));
  return (
    <nav className="shm-rail" aria-label={t('mainNav')}>
      <span className="shm-rail__brand" title={schoolName || 'School Haïti'} aria-hidden>SH</span>
      <div ref={ref} onKeyDown={onKeyDown} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {tabOrder.map((id) => {
          const m = tabMeta[id];
          const selected = nav.tab === id;
          const badge = badges[id];
          return (
            <button
              key={id}
              type="button"
              data-tab={id}
              className="shm-rail__item"
              aria-current={selected ? 'page' : undefined}
              tabIndex={selected ? 0 : -1}
              aria-label={badge ? `${t(m.label)}, ${badge}` : t(m.label)}
              onClick={() => nav.setTab(id)}
            >
              <Icon name={m.icon} size="navigation" active={selected} />
              <span aria-hidden>{t(m.label)}</span>
              {badge ? <span className="shm-badge" style={{ position: 'absolute', top: 4, right: 6 }} aria-hidden>{badge > 99 ? '99+' : badge}</span> : null}
            </button>
          );
        })}
      </div>
      <span className="shm-rail__spacer" />
      <button type="button" className="shm-rail__item" onClick={onExit} aria-label={t('backToSchool')} title={t('backToSchool')}>
        <Icon name="exitApp" size="navigation" />
        <span aria-hidden style={{ fontSize: 10, textAlign: 'center', lineHeight: 1.15 }}>School<br />Haïti</span>
      </button>
    </nav>
  );
};
