import React, { useRef, useState } from 'react';
import { Icon } from '../icons/Icon';
import { Avatar } from './primitives';
import { useLongPress, type MenuAnchor } from './overlays';
import { formatListTime } from '../lib/format';
import { useMessagesLocale } from '../i18n/strings';
import type { Conversation } from '../hooks/useMessagesData';

export interface RowFlags { pinned: boolean; muted: boolean; favorite: boolean; archived: boolean; unread: number; manualUnread: boolean }

const ACTION_W = 76;

/**
 * ConversationRow — avatar 52, min height 76, name 16/600, preview 14, time 12, gap 12.
 * Gestures: swipe left (touch) reveals More / Pin / Archive; long-press or right-click opens the
 * context menu; tap opens; in selection mode tap toggles selection.
 */
export const ConversationRow: React.FC<{
  conv: Conversation; flags: RowFlags; myId: string; current?: boolean;
  selecting?: boolean; selected?: boolean;
  onOpen: () => void; onToggleSelect: () => void; onMenu: (a: MenuAnchor) => void;
  onPin: () => void; onArchive: () => void; onLongSelect: () => void;
}> = ({ conv, flags, myId, current, selecting, selected, onOpen, onToggleSelect, onMenu, onPin, onArchive, onLongSelect }) => {
  const { t, lang } = useMessagesLocale();
  const [dx, setDx] = useState(0);
  const drag = useRef<{ x: number; y: number; base: number; locked?: 'h' | 'v' } | null>(null);
  const lp = useLongPress((a) => { if (!selecting) { onLongSelect(); onMenu(a); } });

  const last = conv.last;
  const mine = last?.senderId === myId;
  let preview: React.ReactNode;
  if (!conv.previewLoaded) preview = <span className="shm-skeleton" style={{ display: 'inline-block', height: 12, width: '60%' }} aria-hidden />;
  else if (!last) preview = <span>{conv.isGroup ? t('groupDescriptionEmpty') : t('conversationEmpty')}</span>;
  else if (last.locked) preview = <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><Icon name="key" size="info" />{t('verifyKeysTitle')}</span>;
  else if (last.decryptError) preview = <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><Icon name="lock" size="info" />{t('decryptFailed')}</span>;
  else {
    const txt = last.env.text || (last.attachmentUrl ? t('documentLabel') : '');
    preview = (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
        {mine && <Icon name={last.localStatus === 'pending' ? 'clock' : 'check'} size="status" style={{ color: 'var(--shm-meta-in)' }} label={last.localStatus === 'pending' ? t('pendingStatus') : t('sentStatus')} />}
        {last.attachmentUrl && <Icon name="document" size="status" />}
        <span className="shm-truncate">{txt}</span>
      </span>
    );
  }
  const unread = flags.unread > 0 || flags.manualUnread;
  const time = formatListTime(last?.createdAt || conv.createdAt, lang);
  const peerRole = conv.peer?.role ? t(`role${conv.peer.role}` as 'roleDIRECTION') : '';
  const a11y = [
    conv.title, peerRole, flags.pinned ? t('pinned') : '', flags.muted ? t('muteLocal') : '',
    unread ? (flags.unread ? `${flags.unread} ${t('filterUnread').toLowerCase()}` : t('markUnread')) : '',
    last && !last.decryptError && !last.locked ? last.env.text.slice(0, 80) : '', time,
  ].filter(Boolean).join(', ');

  const onPointerDown = (e: React.PointerEvent) => {
    lp.handlers.onPointerDown(e);
    if (e.pointerType === 'mouse' || selecting) return;
    drag.current = { x: e.clientX, y: e.clientY, base: dx };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    lp.handlers.onPointerMove(e);
    const d = drag.current;
    if (!d) return;
    const mx = e.clientX - d.x; const my = e.clientY - d.y;
    if (!d.locked && Math.hypot(mx, my) > 8) d.locked = Math.abs(mx) > Math.abs(my) ? 'h' : 'v';
    if (d.locked === 'h') setDx(Math.max(-ACTION_W * 3, Math.min(0, d.base + mx)));
  };
  const endDrag = () => {
    lp.handlers.onPointerUp();
    const d = drag.current; drag.current = null;
    if (!d || d.locked !== 'h') return;
    setDx((v) => (v < -ACTION_W * 1.2 ? -ACTION_W * 3 : 0));
  };
  const close = () => setDx(0);

  return (
    <div className="shm-swipe" role="listitem">
      {dx < 0 && (
        <div className="shm-swipe__actions" aria-hidden={dx === 0}>
          <button type="button" className="shm-swipe__action shm-swipe__action--more" onClick={(e) => { close(); onMenu({ x: e.clientX - 200, y: e.clientY }); }}>
            <Icon name="more" size="primary" />{t('more')}
          </button>
          <button type="button" className="shm-swipe__action shm-swipe__action--pin" onClick={() => { close(); onPin(); }}>
            <Icon name={flags.pinned ? 'unpin' : 'pin'} size="primary" />{flags.pinned ? t('unpin') : t('pin')}
          </button>
          <button type="button" className="shm-swipe__action shm-swipe__action--archive" onClick={() => { close(); onArchive(); }}>
            <Icon name={flags.archived ? 'unarchive' : 'archive'} size="primary" />{flags.archived ? t('unarchive') : t('archive')}
          </button>
        </div>
      )}
      <button
        type="button"
        className="shm-row"
        aria-current={current ? 'true' : undefined}
        aria-selected={selecting ? selected : undefined}
        aria-label={a11y}
        style={{ transform: dx ? `translate3d(${dx}px,0,0)` : undefined, transition: drag.current ? 'none' : undefined }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onContextMenu={lp.handlers.onContextMenu}
        onKeyDown={lp.handlers.onKeyDown}
        onClick={() => {
          if (lp.fired.current) { lp.fired.current = false; return; }
          if (dx) { close(); return; }
          if (selecting) onToggleSelect(); else onOpen();
        }}
      >
        {selecting && (
          <span aria-hidden style={{ width: 24, height: 24, borderRadius: 12, flex: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: selected ? 0 : '2px solid var(--shm-secondary)', background: selected ? 'var(--shm-action)' : 'transparent', color: '#fff' }}>
            {selected && <Icon name="check" size="status" strokeWidth={2.4} />}
          </span>
        )}
        <Avatar name={conv.title} src={conv.peer?.avatarUrl} seed={conv.peer?.id || conv.id} size={52} group={conv.isGroup} />
        <span className="shm-row__body">
          <span className="shm-row__line">
            <span className="shm-t-name shm-truncate" style={{ flex: 1 }}>{conv.title}</span>
            <span className={`shm-t-time${unread && !flags.muted ? ' shm-time--unread' : ''}`}>{time}</span>
          </span>
          <span className="shm-row__line">
            <span className="shm-t-preview shm-truncate" style={{ flex: 1 }}>{preview}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--shm-secondary)' }}>
              {flags.muted && <Icon name="mute" size="status" />}
              {flags.favorite && <Icon name="favorite" size="status" active />}
              {flags.pinned && <Icon name="pin" size="status" active />}
              {unread && (
                <span className={`shm-badge${flags.muted ? ' shm-badge--muted' : ''}`} aria-hidden>
                  {flags.unread ? (flags.unread > 99 ? '99+' : flags.unread) : ''}
                </span>
              )}
            </span>
          </span>
        </span>
      </button>
    </div>
  );
};
