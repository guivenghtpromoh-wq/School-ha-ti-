import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../../api/client';
import { Icon } from '../icons/Icon';
import { Avatar, RowSkeleton, SearchField, Sheet, StateView } from './primitives';
import { useMessagesLocale } from '../i18n/strings';
import { useMessagesData, type Conversation } from '../hooks/useMessagesData';
import { canEncrypt } from '../hooks/useMessagesData';
import { formatListTime } from '../lib/format';

export interface SchoolDocument { id: string; title: string; category?: string; fileUrl: string; createdAt?: string; uploaderName?: string }

/** Attachment picker over GET /documents — only documents the user is already allowed to read. */
export const DocumentPicker: React.FC<{ open: boolean; onClose: () => void; onPick: (d: SchoolDocument) => void; onDeviceUpload: (kind: 'photo' | 'camera' | 'file') => void }> = ({ open, onClose, onPick, onDeviceUpload }) => {
  const { t, lang } = useMessagesLocale();
  const [docs, setDocs] = useState<SchoolDocument[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error' | 'forbidden'>('loading');
  const [q, setQ] = useState('');
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setState('loading');
    const h = window.setTimeout(async () => {
      try {
        const res = await apiFetch<{ data: SchoolDocument[] }>(`/documents?page=1&limit=50${q ? '&search=' + encodeURIComponent(q) : ''}`);
        if (!alive) return;
        setDocs(res.data || []);
        setState('ready');
      } catch (err: any) {
        if (alive) setState(/autoris|interdit|réservé/i.test(String(err?.message)) ? 'forbidden' : 'error');
      }
    }, q ? 250 : 0);
    return () => { alive = false; window.clearTimeout(h); };
  }, [open, q]);

  return (
    <Sheet open={open} onClose={onClose} title={t('docsPicker')}>
      <div className="shm-quick-actions" style={{ gridTemplateColumns: 'repeat(3, 1fr)', paddingTop: 8 }}>
        <button type="button" className="shm-quick-action" onClick={() => onDeviceUpload('photo')} aria-describedby="shm-upload-note"><Icon name="photo" size="primary" />{t('attachPhoto')}</button>
        <button type="button" className="shm-quick-action" onClick={() => onDeviceUpload('camera')} aria-describedby="shm-upload-note"><Icon name="camera" size="primary" />{t('attachCamera')}</button>
        <button type="button" className="shm-quick-action" onClick={() => onDeviceUpload('file')} aria-describedby="shm-upload-note"><Icon name="attach" size="primary" />{t('attachFromDevice')}</button>
      </div>
      <p id="shm-upload-note" className="shm-t-secondary" style={{ margin: '-12px 16px 12px', display: 'flex', gap: 6 }}><Icon name="lock" size="info" style={{ marginTop: 2 }} />{t('uploadE2eeNote')}</p>
      <SearchField value={q} onChange={setQ} placeholder={t('search')} />
      <div className="shm-group" role="list" style={{ marginTop: 12 }}>
        {state === 'loading' && <RowSkeleton count={4} />}
        {state === 'error' && <StateView kind="error" compact />}
        {state === 'forbidden' && <StateView kind="forbidden" compact />}
        {state === 'ready' && !docs.length && <StateView kind="empty" icon="document" compact title={t('docsPickerEmpty')} />}
        {state === 'ready' && docs.map((d) => (
          <button key={d.id} type="button" role="listitem" className="shm-cell" onClick={() => onPick(d)}>
            <span className="shm-cell__icon" style={{ background: '#128C7E' }}><Icon name="document" size="small" /></span>
            <span className="shm-cell__body">
              <span className="shm-t-body shm-truncate" style={{ display: 'block' }}>{d.title}</span>
              <span className="shm-t-secondary shm-truncate" style={{ display: 'block' }}>{[d.category, d.uploaderName, formatListTime(d.createdAt, lang)].filter(Boolean).join(' · ')}</span>
            </span>
          </button>
        ))}
      </div>
    </Sheet>
  );
};

/** Forward sheet: re-encrypts for each chosen 1:1 conversation (never sends plaintext). */
export const ForwardSheet: React.FC<{ open: boolean; onClose: () => void; onPick: (c: Conversation) => void; excludeId?: string }> = ({ open, onClose, onPick, excludeId }) => {
  const { t } = useMessagesLocale();
  const data = useMessagesData();
  const [q, setQ] = useState('');
  const list = data.conversations
    .filter((c) => c.id !== excludeId && canEncrypt(c, data.me?.publicKeyE2ee))
    .filter((c) => c.title.toLocaleLowerCase('fr').includes(q.trim().toLocaleLowerCase('fr')));
  return (
    <Sheet open={open} onClose={onClose} title={t('forwardTo')}>
      <div style={{ paddingTop: 8 }}><SearchField value={q} onChange={setQ} placeholder={t('searchChats')} /></div>
      <div className="shm-group" role="list" style={{ marginTop: 12 }}>
        {!list.length && <StateView kind="noResults" compact />}
        {list.map((c) => (
          <button key={c.id} type="button" role="listitem" className="shm-cell" onClick={() => onPick(c)}>
            <Avatar name={c.title} src={c.peer?.avatarUrl} seed={c.peer?.id || c.id} size={36} />
            <span className="shm-cell__body shm-t-body shm-truncate">{c.title}</span>
            <Icon name="forwardMsg" size="small" style={{ color: 'var(--shm-action-text)' }} />
          </button>
        ))}
      </div>
    </Sheet>
  );
};
