import React, { useMemo, useState } from 'react';
import { Icon } from '../icons/Icon';
import { Banner, FilterChips, IconButton, RowSkeleton, ScreenHeader, SearchField, Sheet, StateView, useScrolled } from '../components/primitives';
import { ContextMenu, useToast, type MenuAnchor, type MenuItem } from '../components/overlays';
import { ConversationRow } from '../components/ConversationRow';
import { useMessagesData, type Conversation } from '../hooks/useMessagesData';
import { usePrefs } from '../hooks/usePrefs';
import { useNav } from '../hooks/useNavigation';
import { useMessagesLocale } from '../i18n/strings';
import { unreadInfo } from '../lib/unread';

type Filter = 'all' | 'unread' | 'favorites' | 'groups' | string;

/** Discussions (also used for "Conversations archivées" with `archivedView`). */
export const ChatsScreen: React.FC<{ archivedView?: boolean; currentId?: string }> = ({ archivedView, currentId }) => {
  const { t } = useMessagesLocale();
  const data = useMessagesData();
  const { prefs, toggleIn, set, markRead } = usePrefs();
  const nav = useNav();
  const toast = useToast();
  const { scrolled, onScroll } = useScrolled(36);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [menu, setMenu] = useState<{ conv: Conversation; anchor: MenuAnchor } | null>(null);
  const [listSheet, setListSheet] = useState<{ ids: string[] } | null>(null);
  const [listName, setListName] = useState('');
  const myId = data.me?.id || '';

  const flagsOf = (c: Conversation) => {
    const u = unreadInfo(c, prefs, myId, data.cache.get(c.id));
    return {
      pinned: prefs.pinned.includes(c.id), muted: prefs.muted.includes(c.id), favorite: prefs.favorites.includes(c.id),
      archived: prefs.archived.includes(c.id), unread: u.count, manualUnread: u.dot,
    };
  };

  const all = useMemo(() => {
    const sortKey = (c: Conversation) => c.last?.createdAt || c.createdAt || '';
    return [...data.conversations].sort((a, b) => sortKey(b).localeCompare(sortKey(a)));
  }, [data.conversations]); // eslint-disable-line react-hooks/exhaustive-deps

  const visible = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('fr');
    let rows = all.filter((c) => (archivedView ? prefs.archived.includes(c.id) : !prefs.archived.includes(c.id)));
    if (q) rows = rows.filter((c) => c.title.toLocaleLowerCase('fr').includes(q) || (!c.last?.decryptError && c.last?.env.text.toLocaleLowerCase('fr').includes(q)));
    if (filter === 'unread') rows = rows.filter((c) => { const f = flagsOf(c); return f.unread > 0 || f.manualUnread; });
    else if (filter === 'favorites') rows = rows.filter((c) => prefs.favorites.includes(c.id));
    else if (filter === 'groups') rows = rows.filter((c) => c.isGroup);
    else if (filter.startsWith('list:')) {
      const list = prefs.lists.find((l) => 'list:' + l.id === filter);
      rows = rows.filter((c) => list?.ids.includes(c.id));
    }
    const pinned = rows.filter((c) => prefs.pinned.includes(c.id));
    const rest = rows.filter((c) => !prefs.pinned.includes(c.id));
    return { pinned, rest };
  }, [all, query, filter, prefs, archivedView, data.cacheVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  const unreadTotal = all.filter((c) => !prefs.archived.includes(c.id)).filter((c) => { const f = flagsOf(c); return f.unread || f.manualUnread; }).length;
  const archivedCount = all.filter((c) => prefs.archived.includes(c.id)).length;

  const chips = [
    { id: 'all', label: t('filterAll') },
    { id: 'unread', label: t('filterUnread'), count: unreadTotal || undefined },
    { id: 'favorites', label: t('filterFavorites') },
    { id: 'groups', label: t('filterGroups') },
    ...prefs.lists.map((l) => ({ id: 'list:' + l.id, label: l.name })),
  ];

  const open = (c: Conversation) => nav.open({ name: 'conversation', id: c.id });
  const toggleSel = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const endSelect = () => { setSelecting(false); setSelected([]); };

  const menuItems = (c: Conversation): MenuItem[] => {
    const f = flagsOf(c);
    return [
      { id: 'pin', label: f.pinned ? t('unpin') : t('pin'), icon: f.pinned ? 'unpin' : 'pin', onSelect: () => toggleIn('pinned', c.id) },
      { id: 'fav', label: f.favorite ? t('unfavorite') : t('favorite'), icon: 'favorite', onSelect: () => toggleIn('favorites', c.id) },
      { id: 'unread', label: f.unread || f.manualUnread ? t('markRead') : t('markUnread'), icon: f.unread || f.manualUnread ? 'markRead' : 'markUnread',
        onSelect: () => (f.unread || f.manualUnread ? markRead(c.id, c.last?.createdAt || new Date().toISOString()) : toggleIn('manualUnread', c.id, true)) },
      { id: 'mute', label: f.muted ? t('unmuteLocal') : t('muteLocal'), icon: f.muted ? 'unmute' : 'mute', onSelect: () => toggleIn('muted', c.id) },
      { id: 'list', label: t('addToList'), icon: 'list', onSelect: () => setListSheet({ ids: [c.id] }) },
      { id: 'arch', label: f.archived ? t('unarchive') : t('archive'), icon: f.archived ? 'unarchive' : 'archive', onSelect: () => { toggleIn('archived', c.id); toast(f.archived ? t('unarchive') : t('archived')); } },
      { id: 'info', label: t('actInfo'), icon: 'info', onSelect: () => nav.open({ name: 'conversationInfo', id: c.id }), separatorBefore: true },
      { id: 'select', label: t('actSelect'), icon: 'select', onSelect: () => { setSelecting(true); setSelected([c.id]); } },
      { id: 'clear', label: t('clearChat'), icon: 'trash', danger: true, dependency: t('needsServer') },
    ];
  };

  const bulk = (fn: (id: string) => void) => { selected.forEach(fn); endSelect(); };

  const renderRows = (rows: Conversation[]) => rows.map((c) => (
    <ConversationRow
      key={c.id}
      conv={c}
      flags={flagsOf(c)}
      myId={myId}
      current={currentId === c.id}
      selecting={selecting}
      selected={selected.includes(c.id)}
      onOpen={() => open(c)}
      onToggleSelect={() => toggleSel(c.id)}
      onMenu={(anchor) => setMenu({ conv: c, anchor })}
      onLongSelect={() => {}}
      onPin={() => toggleIn('pinned', c.id)}
      onArchive={() => { const was = prefs.archived.includes(c.id); toggleIn('archived', c.id); toast(was ? t('unarchive') : t('archived')); }}
    />
  ));

  const title = archivedView ? t('archivedTitle') : t('tabChats');
  const headerActions = selecting ? (
    <button type="button" className="shm-btn shm-btn--ghost" style={{ height: 44, padding: '0 12px' }} onClick={endSelect}>{t('done')}</button>
  ) : archivedView ? null : (
    <>
      <IconButton icon="camera" label={t('camera')} onClick={() => toast(t('deviceUploadDependency'), { tone: 'warn' })} />
      <IconButton icon="newChat" label={t('newMessage')} variant="filled" onClick={() => nav.push({ name: 'newChat' })} />
    </>
  );

  let body: React.ReactNode;
  if (data.state === 'loading' || data.state === 'idle') body = <RowSkeleton />;
  else if (data.state === 'forbidden') body = <StateView kind="forbidden" />;
  else if (data.state === 'error' && !data.conversations.length) body = <StateView kind={data.online ? 'error' : 'offline'} action={{ label: t('retry'), onClick: () => void data.reload() }} />;
  else if (!data.conversations.length && !archivedView) {
    body = <StateView kind="empty" title={t('chatsEmptyTitle')} body={t('chatsEmptyBody')} action={{ label: t('startChat'), onClick: () => nav.push({ name: 'newChat' }) }} />;
  } else if (archivedView && !visible.pinned.length && !visible.rest.length) {
    body = <StateView kind="empty" icon="archive" title={t('archivedEmpty')} body={t('archivedHint')} />;
  } else if (!visible.pinned.length && !visible.rest.length) {
    body = query ? <StateView kind="noResults" compact body={query} /> : <StateView kind="empty" compact icon="filter" title={t('filterEmpty')} action={{ label: t('filterAll'), onClick: () => setFilter('all') }} />;
  } else {
    body = (
      <div role="list" aria-label={title}>
        {renderRows(visible.pinned)}
        {renderRows(visible.rest)}
      </div>
    );
  }

  return (
    <div className="shm-screen" style={{ position: 'absolute' }}>
      <ScreenHeader
        title={selecting ? t('selected', { n: selected.length }) : title}
        large={selecting ? undefined : title}
        scrolled={scrolled || selecting}
        back={archivedView ? true : undefined}
        actions={headerActions}
        leading={selecting ? <span style={{ width: 4 }} /> : undefined}
      />
      <div className="shm-scroll shm-scroll--nav-pad" onScroll={onScroll} id="shm-main" tabIndex={-1}>
        <div style={{ paddingTop: 4 }}>
          <SearchField value={query} onChange={setQuery} placeholder={t('searchChats')} />
        </div>
        {!archivedView && (
          <FilterChips
            chips={chips}
            value={filter}
            onChange={setFilter}
            label={t('filterAll')}
            trailing={<button type="button" className="shm-chip shm-pressable" aria-label={t('newList')} onClick={() => setListSheet({ ids: [] })}><Icon name="plus" size="status" /></button>}
          />
        )}
        {!data.online && <Banner kind="offline">{t('offlineBanner')}</Banner>}
        {data.online && data.realtime === 'closed' && data.state === 'ready' && <Banner kind="info" icon="reconnect">{t('realtimeOff')}</Banner>}
        {data.hasPrivateKey === false && <Banner kind="warn" icon="key">{t('myKeyMissing')}</Banner>}
        {data.state === 'error' && data.conversations.length > 0 && (
          <Banner kind="warn" action={<button type="button" className="shm-link" onClick={() => void data.reload()}>{t('retry')}</button>}>{t('errorBody')}</Banner>
        )}
        {!archivedView && archivedCount > 0 && filter === 'all' && !query && (
          <button type="button" className="shm-row shm-row--plain" style={{ minHeight: 52 }} onClick={() => nav.push({ name: 'archived' })}>
            <span style={{ width: 52, display: 'inline-flex', justifyContent: 'center', color: 'var(--shm-action-text)' }}><Icon name="archive" size="primary" /></span>
            <span className="shm-row__body"><span className="shm-row__line"><span className="shm-t-name" style={{ flex: 1 }}>{t('archived')}</span><span className="shm-t-time" style={{ color: 'var(--shm-action-text)', fontWeight: 600 }}>{archivedCount}</span></span></span>
          </button>
        )}
        {archivedView && <p className="shm-t-secondary" style={{ padding: '12px 16px 4px', margin: 0, textAlign: 'center' }}>{t('archivedHint')}</p>}
        {body}
        {data.state === 'ready' && data.conversations.length > 0 && (
          <p className="shm-t-secondary" style={{ display: 'flex', gap: 6, justifyContent: 'center', alignItems: 'center', padding: '20px 24px', margin: 0, textAlign: 'center' }}>
            <Icon name="lock" size="info" />{t('e2eeRow')}
          </p>
        )}
      </div>

      {selecting && (
        <div className="shm-tabbar-wrap" style={{ zIndex: 25 }}>
          <div className="shm-tabbar shm-glass shm-glass--primary" role="toolbar" aria-label={t('selected', { n: selected.length })} style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
            <button type="button" className="shm-tab" disabled={!selected.length} onClick={() => bulk((id) => toggleIn('pinned', id))}><Icon name="pin" size="navigation" />{t('pin')}</button>
            <button type="button" className="shm-tab" disabled={!selected.length} onClick={() => bulk((id) => toggleIn('archived', id, !archivedView))}><Icon name={archivedView ? 'unarchive' : 'archive'} size="navigation" />{archivedView ? t('unarchive') : t('archive')}</button>
            <button type="button" className="shm-tab" disabled={!selected.length} onClick={() => bulk((id) => { const c = all.find((x) => x.id === id); if (c) markRead(id, c.last?.createdAt || new Date().toISOString()); })}><Icon name="markRead" size="navigation" />{t('markRead')}</button>
            <button type="button" className="shm-tab" disabled={!selected.length} onClick={() => setListSheet({ ids: selected })}><Icon name="list" size="navigation" />{t('addToList')}</button>
          </div>
        </div>
      )}

      <ContextMenu
        open={Boolean(menu)}
        anchor={menu?.anchor ?? null}
        items={menu ? menuItems(menu.conv) : []}
        onClose={() => setMenu(null)}
        label={menu?.conv.title || ''}
        onDependency={(txt) => toast(txt, { tone: 'warn' })}
      />

      <Sheet
        open={Boolean(listSheet)}
        onClose={() => { setListSheet(null); setListName(''); }}
        title={listSheet?.ids.length ? t('addToList') : t('newList')}
        footer={
          <button
            type="button"
            className="shm-btn shm-btn--primary shm-btn--block"
            disabled={!listName.trim()}
            onClick={() => {
              const id = crypto.randomUUID().slice(0, 8);
              set('lists', [...prefs.lists, { id, name: listName.trim().slice(0, 40), ids: listSheet?.ids || [] }]);
              setListSheet(null); setListName(''); endSelect();
              setFilter('list:' + id);
            }}
          >{t('newList')}</button>
        }
      >
        {listSheet?.ids.length ? (
          <div className="shm-group" role="list" style={{ marginTop: 8 }}>
            {prefs.lists.map((l) => (
              <button key={l.id} type="button" role="listitem" className="shm-cell shm-cell--noicon" onClick={() => {
                set('lists', prefs.lists.map((x) => (x.id === l.id ? { ...x, ids: Array.from(new Set([...x.ids, ...listSheet.ids])) } : x)));
                setListSheet(null); endSelect(); toast(l.name);
              }}>
                <span className="shm-cell__body shm-t-body">{l.name}</span>
                <span className="shm-cell__value">{l.ids.length}</span>
              </button>
            ))}
          </div>
        ) : null}
        <label style={{ display: 'block', padding: '12px 16px 4px' }}>
          <span className="shm-t-caption" style={{ display: 'block', marginBottom: 8 }}>{t('listName')}</span>
          <span className="shm-search" style={{ margin: 0 }}>
            <input value={listName} onChange={(e) => setListName(e.target.value)} maxLength={40} placeholder={t('listName')} />
          </span>
        </label>
        <p className="shm-t-secondary" style={{ padding: '4px 16px', margin: 0 }}>{t('localOrgHint')}</p>
      </Sheet>
    </div>
  );
};
