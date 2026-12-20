import React, { useLayoutEffect, useRef } from 'react';
import { Icon } from '../icons/Icon';
import { IconButton } from './primitives';
import { useMessagesLocale } from '../i18n/strings';

export type ComposerContext =
  | { kind: 'reply'; name: string; text: string }
  | { kind: 'edit'; text: string }
  | { kind: 'attachment'; title: string; subtitle?: string };

/**
 * Composer — field radius 22, min 40, text 16, grows to 140 px then scrolls.
 * Send button replaces the microphone as soon as there is content (dynamic send).
 * Enter sends on hardware keyboards; Shift+Enter inserts a newline.
 */
export const Composer: React.FC<{
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  onAttach: () => void;
  onCamera: () => void;
  onMic: () => void;
  context?: ComposerContext | null;
  onCancelContext?: () => void;
  disabledReason?: string;
  sending?: boolean;
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
}> = ({ value, onChange, onSend, onAttach, onCamera, onMic, context, onCancelContext, disabledReason, sending, inputRef }) => {
  const { t } = useMessagesLocale();
  const local = useRef<HTMLTextAreaElement>(null);
  const ref = inputRef ?? local;
  const hasContent = value.trim().length > 0 || context?.kind === 'attachment';

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = '40px';
    el.style.height = Math.min(140, Math.max(40, el.scrollHeight)) + 'px';
    el.style.overflowY = el.scrollHeight > 140 ? 'auto' : 'hidden';
  }, [value, ref]);

  if (disabledReason) {
    return (
      <div className="shm-composer shm-glass shm-glass--secondary" role="note">
        <div className="shm-composer__row" style={{ alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, padding: '0 12px' }}>
          <Icon name="lock" size="small" style={{ color: 'var(--shm-secondary)' }} />
          <span className="shm-t-secondary" style={{ textAlign: 'center' }}>{disabledReason}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="shm-composer shm-glass shm-glass--secondary">
      {context && (
        <div className="shm-composer__context" role="status">
          <Icon name={context.kind === 'reply' ? 'reply' : context.kind === 'edit' ? 'edit' : 'document'} size="small" style={{ color: 'var(--shm-action-text)' }} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <span className="shm-t-secondary" style={{ display: 'block', color: 'var(--shm-action-text)', fontWeight: 600 }}>
              {context.kind === 'reply' ? t('replyingTo', { name: context.name }) : context.kind === 'edit' ? t('editing') : t('attachmentPreview')}
            </span>
            <span className="shm-t-secondary shm-truncate" style={{ display: 'block' }}>
              {context.kind === 'attachment' ? context.title : context.text}
            </span>
          </span>
          <IconButton icon="close" label={context.kind === 'attachment' ? t('removeAttachment') : t('cancel')} onClick={onCancelContext} iconSize={18} />
        </div>
      )}
      <div className="shm-composer__row">
        <IconButton icon="plus" label={t('attach')} onClick={onAttach} />
        <div className="shm-composer__field">
          <textarea
            ref={ref}
            rows={1}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={t('messagePlaceholder')}
            aria-label={t('messagePlaceholder')}
            maxLength={8000}
            enterKeyHint="send"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer: fine)').matches) {
                e.preventDefault();
                if (hasContent && !sending) onSend();
              }
              if (e.key === 'Escape' && context) onCancelContext?.();
            }}
          />
          {!hasContent && <IconButton icon="camera" label={t('attachCamera')} onClick={onCamera} iconSize={20} />}
        </div>
        {hasContent ? (
          <button type="button" className="shm-send" onClick={onSend} disabled={sending} aria-label={sending ? t('sending') : t('send')}>
            <span className="shm-send__icon" key="send"><Icon name="send" size="primary" active /></span>
          </button>
        ) : (
          <button type="button" className="shm-send" onClick={onMic} aria-label={t('voiceMessage')}>
            <span className="shm-send__icon" key="mic"><Icon name="mic" size="primary" /></span>
          </button>
        )}
      </div>
    </div>
  );
};
