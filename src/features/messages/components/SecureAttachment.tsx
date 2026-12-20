import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { Icon } from '../icons/Icon';
import { useMessagesLocale } from '../i18n/strings';
import { usePrefs } from '../hooks/usePrefs';
import { decryptAttachment, type DecryptedAttachment } from '../lib/secure';
import { formatBytes } from '../lib/format';

/** Only end-to-end encrypted attachments served by the messaging API (opaque containers). */
export function isEncryptedAttachment(url?: string | null): boolean {
  return Boolean(url && /^\/api\/messaging\/attachments\/[A-Za-z0-9_-]+\/download$/.test(url));
}

/**
 * Encrypted attachment: downloaded as an opaque container and decrypted on this
 * device only. Images and voice notes decrypt automatically (unless data saver is on);
 * documents decrypt on demand. Object URLs are revoked on unmount.
 */
export const SecureAttachment: React.FC<{ url: string; mimeType: string; fileName: string; senderPublicKey: string }> = ({ url, mimeType, fileName, senderPublicKey }) => {
  const { t } = useMessagesLocale();
  const { user } = useAuth();
  const { prefs } = usePrefs();
  const [file, setFile] = useState<DecryptedAttachment | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const blobRef = useRef<string | null>(null);
  const isImage = mimeType.startsWith('image/');
  const isAudio = mimeType.startsWith('audio/');
  const isVideo = mimeType.startsWith('video/');
  const auto = (isImage || isAudio) && !prefs.dataSaver;

  const load = async () => {
    if (!user || !senderPublicKey || state === 'loading') return null;
    setState('loading');
    try {
      const d = await decryptAttachment(url, mimeType, senderPublicKey, user.id, fileName || t('documentLabel'));
      if (blobRef.current) URL.revokeObjectURL(blobRef.current);
      blobRef.current = d.blobUrl;
      setFile(d);
      setState('idle');
      return d;
    } catch {
      setState('error');
      return null;
    }
  };

  useEffect(() => { if (auto) void load(); }, [url]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (blobRef.current) URL.revokeObjectURL(blobRef.current); }, []);

  const save = (d: DecryptedAttachment) => {
    const a = document.createElement('a');
    a.href = d.blobUrl; a.download = d.fileName; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
  };

  if (file && isImage) {
    return (
      <button type="button" onClick={(e) => { e.stopPropagation(); window.open(file.blobUrl, '_blank', 'noopener'); }} aria-label={`${t('openImage')} ${file.fileName}`} style={{ display: 'block', padding: 0 }}>
        <img src={file.blobUrl} alt={file.fileName} className="shm-att__img" />
      </button>
    );
  }
  if (file && isAudio) {
    return (
      <span className="shm-att" onClick={(e) => e.stopPropagation()}>
        <Icon name="waveform" size="primary" style={{ color: 'var(--shm-action-text)' }} />
        <audio controls src={file.blobUrl} preload="metadata" aria-label={t('voiceMessage')} />
      </span>
    );
  }
  if (file && isVideo) {
    return <video controls src={file.blobUrl} className="shm-att__img" onClick={(e) => e.stopPropagation()} aria-label={file.fileName} />;
  }

  const label = file?.fileName || fileName || (isAudio ? t('voiceMessage') : isImage ? t('photoLabel') : t('documentLabel'));
  return (
    <button type="button" className="shm-att" onClick={async (e) => { e.stopPropagation(); const d = file || await load(); if (d && !isImage && !isAudio && !isVideo) save(d); }} aria-label={`${label} — ${t('decryptAndOpen')}`}>
      <span className="shm-doc__icon"><Icon name={isAudio ? 'waveform' : isImage ? 'photo' : isVideo ? 'video' : 'document'} size="primary" /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span className="shm-t-name shm-truncate" style={{ display: 'block', fontSize: 15 }}>{label}</span>
        <span className="shm-t-secondary" style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'inherit', opacity: 0.75 }}>
          <Icon name="lock" size="info" />
          {state === 'error' ? t('attachmentError') : state === 'loading' ? t('decrypting') : file ? formatBytes(file.size) : t('decryptAndOpen')}
        </span>
      </span>
      {state === 'loading' ? <span className="shm-spinner" style={{ width: 18, height: 18 }} /> : <Icon name={state === 'error' ? 'refresh' : 'download'} size="small" />}
    </button>
  );
};
