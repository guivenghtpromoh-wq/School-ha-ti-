import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import { Icon } from '../icons/Icon';
import { Cell, DependencyTag, Group, IconButton, RowSkeleton, ScreenHeader, StateView, useScrolled } from '../components/primitives';
import { useToast } from '../components/overlays';
import { ConversationRow } from '../components/ConversationRow';
import { useMessagesData } from '../hooks/useMessagesData';
import { usePrefs } from '../hooks/usePrefs';
import { useNav } from '../hooks/useNavigation';
import { useMessagesLocale } from '../i18n/strings';
import { unreadInfo } from '../lib/unread';

export interface SchoolPost { id: string; authorId: string; authorName: string; authorRole: string; authorAvatar?: string; content: string; mediaUrl?: string | null; mediaType?: string | null; createdAt: string; likesCount?: number; hasLiked?: boolean }
interface SchoolClass { id: string; name: string; level?: string | null; section?: string | null; room?: string | null }

/** Establishment announcements (GET /social/posts — scoped to the user's organisation by the API). */
export function useSchoolPosts() {
  const [posts, setPosts] = useState<SchoolPost[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error' | 'forbidden'>('loading');
  const load = React.useCallback(async () => {
    setState('loading');
    try {
      const res = await apiFetch<SchoolPost[]>('/social/posts');
      setPosts(Array.isArray(res) ? res : []);
      setState('ready');
    } catch (err: any) { setState(/autoris|interdit|réservé/i.test(String(err?.message)) ? 'forbidden' : 'error'); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  return { posts, state, reload: load };
}

function useClasses() {
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error' | 'forbidden'>('loading');
  useEffect(() => {
    let alive = true;
    apiFetch<{ data: SchoolClass[] } | SchoolClass[]>('/classes?page=1&limit=100')
      .then((r) => { if (alive) { setClasses(Array.isArray(r) ? r : r.data || []); setState('ready'); } })
      .catch((err) => { if (alive) setState(/autoris|interdit|réservé/i.test(String(err?.message)) ? 'forbidden' : 'error'); });
    return () => { alive = false; };
  }, []);
  return { classes, state };
}

/* ------------------------------------------------------------------ Communautés */

export const CommunitiesScreen: React.FC = () => {
  const { t } = useMessagesLocale();
  const { organization } = useAuth();
  const nav = useNav();
  const toast = useToast();
  const data = useMessagesData();
  const { scrolled, onScroll } = useScrolled(36);
  const { posts, state: postsState } = useSchoolPosts();
  const { classes, state: classState } = useClasses();
  const groups = data.conversations.filter((c) => c.isGroup);

  return (
    <div className="shm-screen shm-screen--grouped">
      <ScreenHeader
        title={t('communitiesTitle')}
        large={t('communitiesTitle')}
        grouped
        scrolled={scrolled}
        actions={<IconButton icon="newGroup" label={t('newCommunity')} onClick={() => nav.push({ name: 'newGroup' })} />}
      />
      <div className="shm-scroll shm-scroll--nav-pad" onScroll={onScroll} id="shm-main" tabIndex={-1}>
        <p className="shm-t-secondary" style={{ padding: '0 32px 12px', margin: 0 }}>{t('communitiesIntro')}</p>

        <section aria-label={t('yourSchool')} className="shm-group" style={{ padding: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 16 }}>
            <span style={{ width: 56, height: 56, borderRadius: 16, background: '#075E54', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
              <Icon name="school" size={30} />
            </span>
            <span style={{ minWidth: 0, flex: 1 }}>
              <span className="shm-t-caption" style={{ display: 'block' }}>{t('yourSchool')}</span>
              <span className="shm-t-headline shm-truncate" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {organization?.name || 'School Haïti'}<Icon name="verified" size="status" active style={{ color: 'var(--shm-action-text)' }} label={t('schoolCommunity')} />
              </span>
              <span className="shm-t-secondary">{t('schoolCommunity')}{organization?.code ? ` · ${organization.code}` : ''}</span>
            </span>
          </div>
          <div role="list">
            <Cell icon="announcement" iconBg="#128C7E" title={t('announcements')} subtitle={postsState === 'ready' ? (posts[0]?.content?.slice(0, 80) || t('schoolNewsEmpty')) : postsState === 'loading' ? t('loading') : t('errorTitle')} value={postsState === 'ready' && posts.length ? String(posts.length) : undefined} chevron onClick={() => nav.setTab('updates')} />
          </div>
        </section>
        <p className="shm-t-secondary" style={{ padding: '0 32px 20px', margin: '-16px 0 0' }}>{t('communityRules')}</p>

        <Group header={t('groupsTitle')} footer={t('groupsFooter')}>
          <Cell icon="group" iconBg="#1FA855" title={t('groupsTitle')} value={String(groups.length)} chevron onClick={() => nav.push({ name: 'groups' })} />
          <Cell icon="newGroup" iconBg="#128C7E" title={t('newGroup')} chevron onClick={() => nav.push({ name: 'newGroup' })} />
          {data.invitations.length > 0 && <Cell icon="invite" iconBg="#0E7A6E" title={t('invitationsTitle')} value={String(data.invitations.length)} chevron onClick={() => nav.push({ name: 'invitations' })} />}
        </Group>

        <h2 className="shm-group__header shm-t-caption" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>{t('classChannels')}<DependencyTag /></h2>
        <div className="shm-group" role="list">
          {classState === 'loading' && <RowSkeleton count={3} />}
          {classState === 'forbidden' && <StateView kind="forbidden" compact />}
          {classState === 'error' && <StateView kind="error" compact />}
          {classState === 'ready' && !classes.length && <StateView kind="empty" icon="classroom" compact title={t('classChannelsEmpty')} />}
          {classState === 'ready' && classes.map((c) => (
            <Cell key={c.id} icon="classroom" iconBg="#0E7A6E" title={c.name} subtitle={[c.level, c.section, c.room].filter(Boolean).join(' · ') || undefined} onClick={() => toast(t('classChannelDependency'), { tone: 'warn' })} trailing={<Icon name="lock" size="status" style={{ color: 'var(--shm-secondary)' }} />} />
          ))}
        </div>
        <div className="shm-group__footer shm-t-secondary" style={{ marginTop: -16 }}>{t('classChannelDependency')}</div>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ Groupes */

export const GroupsScreen: React.FC = () => {
  const { t } = useMessagesLocale();
  const nav = useNav();
  const toast = useToast();
  const data = useMessagesData();
  const { prefs } = usePrefs();
  const groups = data.conversations.filter((c) => c.isGroup);
  const myId = data.me?.id || '';
  return (
    <div className="shm-screen">
      <ScreenHeader back title={t('groupsTitle')} scrolled actions={<IconButton icon="newGroup" label={t('newGroup')} onClick={() => nav.push({ name: 'newGroup' })} />} />
      <div className="shm-scroll shm-scroll--nav-pad">
        {data.state === 'loading' ? <RowSkeleton count={4} /> : !groups.length ? (
          <StateView kind="empty" icon="group" title={t('groupsEmpty')} body={t('groupsEmptyBody')} />
        ) : (
          <div role="list">
            {groups.map((c) => {
              const u = unreadInfo(c, prefs, myId, data.cache.get(c.id));
              return (
                <ConversationRow key={c.id} conv={c} myId={myId}
                  flags={{ pinned: c.pinned, muted: prefs.muted.includes(c.id), favorite: prefs.favorites.includes(c.id), archived: c.archived, unread: u.count, manualUnread: u.dot }}
                  onOpen={() => nav.open({ name: 'conversation', id: c.id })} onToggleSelect={() => {}} onMenu={() => nav.push({ name: 'groupManage', id: c.id })}
                  onPin={() => { data.setPreference(c.id, 'pinned', !c.pinned).catch(() => toast(t('actionFailed'), { tone: 'warn' })); }}
                  onArchive={() => { data.setPreference(c.id, 'archived', !c.archived).catch(() => toast(t('actionFailed'), { tone: 'warn' })); }} onLongSelect={() => {}} />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
