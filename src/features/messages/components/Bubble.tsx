import React from 'react';
import { Icon } from '../icons/Icon';
import { tokenize } from '../lib/envelope';
import { formatClock, hostOf } from '../lib/format';
import { useMessagesLocale } from '../i18n/strings';
import { useLongPress, type MenuAnchor } from './overlays';
import type { UiMessage } from '../hooks/useMessagesData';
import { SecureAttachment, isEncryptedAttachment } from './SecureAttachment';

/** Only same-origin document downloads produced by the School Haïti API are rendered as attachments. */
export function isSafeAttachment(url?: string | null): boolean {
  return Boolean(url && /^\/api\/documents\/[A-Za-z0-9_-]+\/download$/.test(url));
}

export const MessageText: React.FC<{ text: string; mentions?: string[] }> = ({ text, mentions }) => (
  <>
    {tokenize(text, mentions).map((tok, i) => {
      if (tok.kind === 'link') return <a key={i} href={tok.value} target="_blank" rel="noopener noreferrer nofollow">{tok.value}</a>;
      if (tok.kind === 'mention') return <span key={i} className="shm-mention">{tok.value}</span>;
      return <React.Fragment key={i}>{tok.value}</React.Fragment>;
    })}
  </>
);

export const Ticks: React.FC<{ status: UiMessage['localStatus']; read?: boolean }> = ({ status, read }) => {
  const { t } = useMessagesLocale();
  if (status === 'pending') return <Icon name="clock" size="info" label={t('pendingStatus')} />;
  if (status === 'failed') return <Icon name="alertCircle" size="info" label={t('failedStatus')} style={{ color: 'var(--shm-danger)' }} />;
  // "Read" (blue double tick) comes from the server read receipts (readReceiptCount).
  return read
    ? <span className="shm-bubble__ticks--read"><Icon name="checkDouble" size="info" label={t('readStatus')} /></span>
    : <Icon name="check" size="info" label={t('sentStatus')} />;
};

export interface BubbleProps {
  msg: UiMessage;
  out: boolean;
  tail: boolean;
  first: boolean;
  senderName?: string;
  mentions?: string[];
  highlight?: boolean;
  enter?: boolean;
  selecting?: boolean;
  selected?: boolean;
  reactions?: string[];
  onMenu: (a: MenuAnchor) => void;
  onToggleSelect?: () => void;
  onQuoteClick?: (id: string) => void;
  onRetry?: () => void;
  onSwipeReply?: () => void;
  /** Rich media slot used by the design lab for illustrative photo / video / voice previews. */
  media?: React.ReactNode;
  deleted?: boolean;
  edited?: boolean;
}

export const Bubble: React.FC<BubbleProps> = ({
  msg, out, tail, first, senderName, mentions, highlight, enter, selecting, selected, reactions, onMenu, onToggleSelect, onQuoteClick, onRetry, onSwipeReply, media, deleted, edited,
}) => {
  const { t, lang } = useMessagesLocale();
  const lp = useLongPress(onMenu);
  const [swipe, setSwipe] = React.useState(0);
  const start = React.useRef<{ x: number; y: number; h?: boolean } | null>(null);
  const env = msg.env;
  const attach = isSafeAttachment(msg.attachmentUrl) ? msg.attachmentUrl || undefined : undefined;
  const secure = isEncryptedAttachment(msg.attachmentUrl) ? msg.attachmentUrl || undefined : undefined;
  const pendingName = msg.localStatus !== 'sent' && msg.attachmentFileName ? msg.attachmentFileName : undefined;
  const firstLink = !deleted && !msg.decryptError ? tokenize(env.text).find((x) => x.kind === 'link')?.value : undefined;
  const time = formatClock(msg.createdAt, lang);

  const a11y = `${out ? t('you') : senderName || ''}, ${deleted ? t('deletedMsg') : msg.decryptError ? t('decryptFailed') : env.text.slice(0, 200)}${attach || secure || pendingName ? ', ' + t('documentLabel') : ''}, ${time}${msg.localStatus === 'failed' ? ', ' + t('failedStatus') : ''}`;

  return (
    <div
      className={`shm-msg ${out ? 'shm-msg--out' : 'shm-msg--in'}${tail ? ' shm-msg--tail' : ''}${first ? ' shm-msg--first' : ''}${enter ? ' shm-msg--enter' : ''}`}
      data-msg-id={msg.id}
      onClick={selecting ? onToggleSelect : undefined}
      style={selecting ? { cursor: 'pointer' } : undefined}
    >
      {selecting && (
        <span className="shm-msg__select" aria-hidden style={{ order: out ? -1 : 0 }}>
          <span style={{ width: 22, height: 22, borderRadius: 11, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: selected ? 0 : '2px solid var(--shm-secondary)', background: selected ? 'var(--shm-action)' : 'transparent', color: '#fff' }}>
            {selected && <Icon name="check" size="info" strokeWidth={2.6} />}
          </span>
        </span>
      )}
      {swipe > 0 && (
        <span aria-hidden style={{ position: 'absolute', left: 8, top: '50%', transform: `translateY(-50%) scale(${Math.min(1, swipe / 60)})`, opacity: Math.min(1, swipe / 60), color: 'var(--shm-secondary)' }}>
          <Icon name="reply" size="small" />
        </span>
      )}
      <div
        className={`shm-bubble ${out ? 'shm-bubble--out' : 'shm-bubble--in'}${highlight ? ' shm-bubble--highlight' : ''}`}
        role="article"
        tabIndex={0}
        aria-label={a11y}
        aria-selected={selecting ? selected : undefined}
        style={{ transform: swipe ? `translateX(${swipe}px)` : undefined, transition: start.current ? 'none' : 'transform var(--shm-d-message) var(--shm-e-standard)', marginBottom: reactions?.length ? 14 : undefined, outline: selected ? '2px solid var(--shm-action)' : undefined }}
        {...lp.handlers}
        onPointerDown={(e) => { lp.handlers.onPointerDown(e); if (e.pointerType !== 'mouse' && !selecting) start.current = { x: e.clientX, y: e.clientY }; }}
        onPointerMove={(e) => {
          lp.handlers.onPointerMove(e);
          const s = start.current; if (!s) return;
          const mx = e.clientX - s.x; const my = e.clientY - s.y;
          if (s.h === undefined && Math.hypot(mx, my) > 8) s.h = Math.abs(mx) > Math.abs(my) && mx > 0;
          if (s.h) setSwipe(Math.max(0, Math.min(80, mx)));
        }}
        onPointerUp={() => { lp.handlers.onPointerUp(); if (swipe > 56) onSwipeReply?.(); setSwipe(0); start.current = null; }}
        onPointerCancel={() => { lp.handlers.onPointerCancel(); setSwipe(0); start.current = null; }}
      >
        {senderName && !out && first && <span className="shm-bubble__sender">{senderName}</span>}
        {env.forwarded && !deleted && <span className="shm-bubble__forwarded"><Icon name="forwardMsg" size="info" />{t('forwarded')}</span>}
        {env.reply && !deleted && (
          <button type="button" className="shm-quote" onClick={(e) => { e.stopPropagation(); onQuoteClick?.(env.reply!.id); }} aria-label={`${t('replyingTo', { name: env.reply.n })}: ${env.reply.x}`}>
            <span className="shm-quote__name">{env.reply.n}</span>
            <span className="shm-quote__text">{env.reply.x}</span>
          </button>
        )}
        {media}
        {attach && !deleted && (
          <a className="shm-doc" href={attach} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
            <span className="shm-doc__icon"><Icon name="document" size="primary" /></span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="shm-t-name shm-truncate" style={{ display: 'block', fontSize: 15 }}>{env.att?.title || t('documentLabel')}</span>
              <span className="shm-t-secondary" style={{ display: 'block', color: 'inherit', opacity: 0.75 }}>{t('openDocument')}</span>
            </span>
            <Icon name="download" size="small" />
          </a>
        )}
        {secure && !deleted && (
          <SecureAttachment url={secure} mimeType={msg.attachmentMimeType || ''} fileName={msg.attachmentFileName || ''} senderPublicKey={msg.senderPublicKey || ''} />
        )}
        {pendingName && (
          <span className="shm-att" aria-live="polite">
            <span className="shm-doc__icon"><Icon name={msg.attachmentMimeType?.startsWith('audio/') ? 'waveform' : msg.attachmentMimeType?.startsWith('image/') ? 'photo' : 'document'} size="primary" /></span>
            <span className="shm-truncate" style={{ flex: 1, minWidth: 0 }}>{msg.attachmentMimeType?.startsWith('audio/') ? t('voiceMessage') : pendingName}</span>
            {msg.localStatus === 'pending' && <span className="shm-spinner" style={{ width: 16, height: 16 }} aria-label={t('encryptingUpload')} />}
          </span>
        )}
        {firstLink && !media && (
          <a className="shm-link-preview" href={firstLink} target="_blank" rel="noopener noreferrer nofollow" onClick={(e) => e.stopPropagation()}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 14 }}><Icon name="link" size="status" />{hostOf(firstLink)}</span>
            <span className="shm-truncate" style={{ display: 'block', fontSize: 13, opacity: 0.75 }}>{firstLink}</span>
          </a>
        )}
        {deleted ? (
          <span className="shm-bubble__deleted"><Icon name="deleted" size="status" />{t('deletedMsg')}</span>
        ) : msg.decryptError ? (
          <span className="shm-bubble__deleted"><Icon name="lock" size="status" />{t('decryptFailed')}</span>
        ) : env.text ? (
          <span><MessageText text={env.text} mentions={mentions} /></span>
        ) : null}
        <span className="shm-bubble__meta" aria-hidden>
          {edited && <span>{t('edited')}</span>}
          <span>{time}</span>
          {out && <Ticks status={msg.localStatus} read={(msg.readReceiptCount ?? 0) > 0} />}
        </span>
        {reactions?.length ? (
          <span className="shm-reactions" style={out ? { right: 8 } : { left: 8 }} aria-label={reactions.join(' ')}>
            {reactions.map((r, i) => <Icon key={i} name={r as 'heart'} size="info" active style={{ color: r === 'heart' ? '#E8453C' : 'var(--shm-action-text)' }} />)}
          </span>
        ) : null}
      </div>
      {msg.localStatus === 'failed' && out && (
        <button type="button" className="shm-icon-btn" style={{ alignSelf: 'center', color: 'var(--shm-danger)', order: -1 }} aria-label={`${t('sendFailed')} — ${t('retry')}`} onClick={(e) => { e.stopPropagation(); onRetry?.(); }}>
          <Icon name="refresh" size="small" />
        </button>
      )}
    </div>
  );
};
