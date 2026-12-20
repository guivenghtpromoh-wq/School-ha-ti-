import React, { useMemo, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { Icon } from '../icons/Icon';
import { Avatar, Banner, ScreenHeader, SearchField, SectionTitle, StateView } from '../components/primitives';
import { useToast } from '../components/overlays';
import { useMessagesData } from '../hooks/useMessagesData';
import { useNav } from '../hooks/useNavigation';
import { useMessagesLocale } from '../i18n/strings';
import { formatListTime } from '../lib/format';
import { PersonRow, usePeopleSearch } from './PeopleScreens';

function norm(s: string) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/**
 * Recherche globale. Conversation titles and the school directory come from the API;
 * message text is end-to-end encrypted, so only messages already decrypted on this
 * device can be searched (server-side search is impossible by design).
 */
export const SearchScreen: React.FC = () => {
  const { t, lang } = useMessagesLocale();
  const { user } = useAuth();
  const nav = useNav();
  const toast = useToast();
  const data = useMessagesData();
  const [q, setQ] = useState('');
  const query = norm(q.trim());
  const people = usePeopleSearch(q.trim().length >= 2 ? q.trim() : '__none__');

  const chats = useMemo(() => (query ? data.conversations.filter((c) => norm(c.title).includes(query)) : []), [query, data.conversations]);
  const messages = useMemo(() => {
    if (query.length < 2) return [];
    const out: { convId: string; title: string; text: string; at: string; id: string }[] = [];
    data.cache.forEach((msgs, convId) => {
      const conv = data.conversations.find((c) => c.id === convId);
      if (!conv) return;
      msgs.forEach((m) => { if (!m.decryptError && norm(m.env.text).includes(query)) out.push({ convId, title: conv.title, text: m.env.text, at: m.createdAt, id: m.id }); });
    });
    return out.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 50);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, data.cache, data.cacheVersion, data.conversations]);

  const openPerson = async (id: string) => {
    try { const c = await data.openDirect(id); nav.push({ name: 'conversation', id: c.id }); }
    catch { toast(t('genericError'), { tone: 'error' }); }
  };

  const snippet = (text: string) => {
    const i = norm(text).indexOf(query);
    const start = Math.max(0, i - 24);
    const s = (start ? '…' : '') + text.slice(start, i + query.length + 60);
    const j = norm(s).indexOf(query);
    if (j < 0) return s;
    return <>{s.slice(0, j)}<mark style={{ background: 'color-mix(in srgb, var(--shm-accent) 30%, transparent)', color: 'inherit', borderRadius: 3 }}>{s.slice(j, j + query.length)}</mark>{s.slice(j + query.length)}</>;
  };

  const peopleList = q.trim().length >= 2 && people.state === 'ready' ? people.people.filter((p) => p.id !== user?.id).slice(0, 8) : [];
  const nothing = query && !chats.length && !messages.length && !peopleList.length && people.state !== 'loading';

  return (
    <div className="shm-screen">
      <ScreenHeader back title={t('globalSearchTitle')} scrolled>
        <div style={{ padding: '0 16px 8px' }}>
          <SearchField value={q} onChange={setQ} placeholder={t('globalSearchPlaceholder')} autoFocus />
        </div>
      </ScreenHeader>
      <div className="shm-scroll shm-scroll--nav-pad" id="shm-main" tabIndex={-1} aria-live="polite">
        {!data.online && <Banner kind="offline" icon="wifiOff">{t('offlineBanner')}</Banner>}
        {!query && <StateView kind="empty" icon="search" title={t('globalSearchTitle')} body={t('globalSearchHint')} />}
        {nothing && <StateView kind="noResults" title={t('noResults', { q: q.trim() })} body={t('globalSearchHint')} />}

        {chats.length > 0 && (
          <section aria-label={t('searchSectionChats')}>
            <SectionTitle>{t('searchSectionChats')}</SectionTitle>
            {chats.map((c) => (
              <button key={c.id} type="button" className="shm-row shm-row--plain shm-pressable" onClick={() => nav.push({ name: 'conversation', id: c.id })}>
                <Avatar name={c.title} src={c.peer?.avatarUrl} seed={c.peer?.id || c.id} group={c.isGroup} size={44} />
                <span className="shm-row__body"><span className="shm-t-name shm-truncate">{c.title}</span></span>
                <Icon name="chevronRight" size="small" style={{ color: 'var(--shm-secondary)' }} />
              </button>
            ))}
          </section>
        )}

        {peopleList.length > 0 && (
          <section aria-label={t('searchPeople')}>
            <SectionTitle>{t('searchPeople')}</SectionTitle>
            {peopleList.map((p) => <PersonRow key={p.id} p={p} onClick={() => void openPerson(p.id)} />)}
          </section>
        )}
        {q.trim().length >= 2 && people.state === 'loading' && <StateView kind="loading" compact />}

        {messages.length > 0 && (
          <section aria-label={t('searchMessages')}>
            <SectionTitle>{t('searchMessages')}</SectionTitle>
            {messages.map((m) => (
              <button key={m.id} type="button" className="shm-row shm-row--plain shm-pressable" onClick={() => nav.push({ name: 'conversation', id: m.convId })}>
                <span className="shm-row__body">
                  <span style={{ display: 'flex', gap: 8 }}><span className="shm-t-name shm-truncate" style={{ flex: 1 }}>{m.title}</span><span className="shm-t-time">{formatListTime(m.at, lang)}</span></span>
                  <span className="shm-t-preview" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{snippet(m.text)}</span>
                </span>
              </button>
            ))}
          </section>
        )}
        {query.length >= 2 && (
          <p className="shm-t-secondary" style={{ display: 'flex', gap: 6, padding: '16px', margin: 0 }}><Icon name="lock" size="info" style={{ marginTop: 3 }} />{t('searchLocalOnly')}</p>
        )}
      </div>
    </div>
  );
};
