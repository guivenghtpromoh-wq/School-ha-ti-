import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useT } from '../i18n';
import { Icon } from '../ui/Icon';
import { Empty, Spinner, TopBar, UserRow, errorMessage } from '../ui/kit';
import { useCl } from '../context';
import { get, post } from '../lib/api';
import type { MiniUser } from '../lib/types';

export default function NewMessage() {
  const { t } = useT();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const draft = params.get('draft') || '';
  const { me } = useCl();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<MiniUser[] | null>(null);
  const [suggested, setSuggested] = useState<MiniUser[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const handle = me?.profile?.handle;
    if (!handle) { setSuggested([]); return; }
    get<{ items: MiniUser[] }>(`/users/${encodeURIComponent(handle)}/following`).then((r) => setSuggested(r.items.slice(0, 30))).catch(() => setSuggested([]));
  }, [me?.profile?.handle]);

  useEffect(() => {
    const term = q.trim().replace(/^@/, '');
    if (term.length < 2) { setResults(null); return; }
    let alive = true;
    const timer = window.setTimeout(() => {
      get<{ results: { users?: MiniUser[] } }>(`/search?type=users&q=${encodeURIComponent(term)}`)
        .then((r) => alive && setResults((r.results.users || []).filter((u) => u.id !== me?.profile?.id)))
        .catch(() => alive && setResults([]));
    }, 250);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [q, me?.profile?.id]);

  const start = async (u: MiniUser) => {
    setBusy(u.id); setError('');
    try {
      const r = await post<{ id: string }>('/conversations', { userId: u.id });
      nav(`/campuslink/inbox/c/${r.id}${draft ? `?draft=${encodeURIComponent(draft)}` : ''}`, { replace: true });
    } catch (err) { setError(errorMessage(err, t)); } finally { setBusy(null); }
  };

  const list = results ?? suggested;
  return (
    <div className="cl-main">
      <TopBar title={t('inbox.newMessage')} />
      <div className="cl-page cl-col" style={{ paddingBottom: 8 }}>
        <label className="cl-row cl-field" style={{ gap: 8, position: 'relative' }}>
          <span className="cl-sr">{t('chat.searchPeople')}</span>
          <Icon name="search/search" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('chat.searchPeople')} style={{ flex: 1 }} />
        </label>
        {draft && <div className="cl-info-box cl-small">{t('chat.sharingDraft')}</div>}
        {error && <div className="cl-error-box" role="alert">{error}</div>}
        {results === null && <h2 className="cl-section-title" style={{ margin: 0 }}>{t('chat.writeTo')}</h2>}
      </div>
      {list === null ? <Spinner /> : list.length === 0 ? (
        <Empty icon="messaging/chat" title={results ? t('discover.noResults', { q }) : t('chat.noSuggestions')} />
      ) : list.map((u) => (
        <UserRow key={u.id} user={u} onClick={() => start(u)} right={busy === u.id ? <span className="cl-spinner" /> : <Icon name="messaging/send" />} />
      ))}
    </div>
  );
}
