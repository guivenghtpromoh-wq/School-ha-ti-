import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import { Icon } from '../icons/Icon';
import { Cell, DependencyTag, Group, IconButton, RowSkeleton, ScreenHeader, Sheet, StateView, useScrolled } from '../components/primitives';
import { useToast } from '../components/overlays';
import { ConversationRow } from '../components/ConversationRow';
import { useMessagesData } from '../hooks/useMessagesData';
import { usePrefs } from '../hooks/usePrefs';
import { useNav } from '../hooks/useNavigation';
import { useMessagesLocale } from '../i18n/strings';
import { unreadInfo } from '../lib/unread';

export interface SchoolPost { id: string; authorId: string; authorName: string; authorRole: string; authorAvatar?: string; content: string; mediaUrl?: string | null; mediaType?: string | null; createdAt: string; likesCount?: number; hasLiked?: boolean }
interface SchoolClass { id: string; name: string; level?: string | null; section?: string | null; room?: string | null; conversationId: string }
interface SchoolCommunity { id: string; name: string; description: string; conversationIds: string[] }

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

function useClassChannels() {
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error' | 'forbidden'>('loading');
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let alive = true;
    apiFetch<SchoolClass[]>('/messaging/class-channels')
      .then((r) => { if (alive) { setClasses(Array.isArray(r) ? r : []); setState('ready'); } })
      .catch((err) => { if (alive) setState(/autoris|interdit|réservé/i.test(String(err?.message)) ? 'forbidden' : 'error'); });
    return () => { alive = false; };
  }, [version]);
  return { classes, state, retry: () => setVersion((v) => v + 1) };
}

function useSchoolCommunities() {
  const [communities, setCommunities] = useState<SchoolCommunity[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let alive = true;
    apiFetch<SchoolCommunity[]>('/messaging/communities')
      .then((rows) => { if (alive) { setCommunities(Array.isArray(rows) ? rows : []); setState('ready'); } })
      .catch(() => { if (alive) setState('error'); });
    return () => { alive = false; };
  }, [version]);
  return { communities, state, reload: () => setVersion((v) => v + 1) };
}

/* ------------------------------------------------------------------ Communautés */

export const CommunitiesScreen: React.FC = () => {
  const { t } = useMessagesLocale();
  const { organization, user } = useAuth();
  const nav = useNav();
  const toast = useToast();
  const data = useMessagesData();
  const { scrolled, onScroll } = useScrolled(36);
  const { posts, state: postsState } = useSchoolPosts();
  const { classes, state: classState, retry: retryClasses } = useClassChannels();
  const { communities, state: communityState, reload: reloadCommunities } = useSchoolCommunities();
  const groups = data.conversations.filter((c) => c.isGroup);
  const canManageCommunities = user?.role === 'DIRECTION';
  const [communityEditor, setCommunityEditor] = useState<{ id: string | null; name: string; description: string } | null>(null);
  const [communityToDelete, setCommunityToDelete] = useState<SchoolCommunity | null>(null);
  const [managingCommunityId, setManagingCommunityId] = useState<string | null>(null);
  const [savingCommunity, setSavingCommunity] = useState(false);
  const [linkingGroupId, setLinkingGroupId] = useState<string | null>(null);
  const [unlinkingGroupId, setUnlinkingGroupId] = useState<string | null>(null);
  const saveCommunity = async () => {
    if (!communityEditor || !communityEditor.name.trim()) return;
    setSavingCommunity(true);
    try {
      await apiFetch(communityEditor.id ? `/messaging/communities/${encodeURIComponent(communityEditor.id)}` : '/messaging/communities', {
        method: communityEditor.id ? 'PATCH' : 'POST',
        body: JSON.stringify({ name: communityEditor.name.trim(), description: communityEditor.description.trim() }),
      });
      setCommunityEditor(null); reloadCommunities();
    } catch (err: any) { toast(String(err?.message || t('actionFailed')), { tone: 'warn' }); }
    finally { setSavingCommunity(false); }
  };
  const deleteCommunity = async () => {
    if (!communityToDelete) return;
    try {
      await apiFetch(`/messaging/communities/${encodeURIComponent(communityToDelete.id)}`, { method: 'DELETE' });
      if (managingCommunityId === communityToDelete.id) setManagingCommunityId(null);
      setCommunityToDelete(null); reloadCommunities();
    } catch (err: any) { toast(String(err?.message || t('actionFailed')), { tone: 'warn' }); }
  };
  const linkCommunityGroup = async (communityId: string, conversationId: string) => {
    setLinkingGroupId(conversationId);
    try {
      await apiFetch(`/messaging/communities/${encodeURIComponent(communityId)}/conversations`, { method: 'POST', body: JSON.stringify({ conversationId }) });
      reloadCommunities();
    } catch (err: any) { toast(String(err?.message || t('actionFailed')), { tone: 'warn' }); }
    finally { setLinkingGroupId(null); }
  };
  const unlinkCommunityGroup = async (communityId: string, conversationId: string) => {
    setUnlinkingGroupId(conversationId);
    try {
      await apiFetch(`/messaging/communities/${encodeURIComponent(communityId)}/conversations/${encodeURIComponent(conversationId)}`, { method: 'DELETE' });
      reloadCommunities();
    } catch (err: any) { toast(String(err?.message || t('actionFailed')), { tone: 'warn' }); }
    finally { setUnlinkingGroupId(null); }
  };

  return (
    <div className="shm-screen shm-screen--grouped">
      <ScreenHeader
        title={t('communitiesTitle')}
        large={t('communitiesTitle')}
        grouped
        scrolled={scrolled}
        actions={canManageCommunities ? <IconButton icon="newGroup" label={t('newCommunity')} onClick={() => setCommunityEditor({ id: null, name: '', description: '' })} /> : undefined}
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

        <Group header={t('communitiesTitle')} footer={t('communityRules')}>
          {communityState === 'loading' && <RowSkeleton count={2} />}
          {communityState === 'error' && <Cell icon="info" title={t('errorTitle')} subtitle={t('retry')} onClick={reloadCommunities} />}
          {communityState === 'ready' && !communities.length && <StateView kind="empty" icon="community" compact title={t('statusEmpty')} />}
          {communities.map((community) => {
            const linked = groups.filter((group) => community.conversationIds.includes(group.id));
            const available = groups.filter((group) => !community.conversationIds.includes(group.id));
            const expanded = managingCommunityId === community.id;
            return <div key={community.id}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <Cell icon="community" iconBg="#075E54" title={community.name} subtitle={community.description || t('communitiesIntro')} value={String(community.conversationIds.length)} onClick={() => setManagingCommunityId(expanded ? null : community.id)} trailing={<Icon name={expanded ? 'chevronDown' : 'chevronRight'} size="status" />} />
                </div>
                {canManageCommunities && <IconButton icon="edit" label={t('editCommunity')} onClick={() => setCommunityEditor({ id: community.id, name: community.name, description: community.description || '' })} />}
                {canManageCommunities && <IconButton icon="trash" label={t('deleteCommunity')} onClick={() => setCommunityToDelete(community)} />}
              </div>
              {linked.map((group) => <div key={`${community.id}:${group.id}`} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <div style={{ flex: 1, minWidth: 0 }}><Cell icon="group" title={group.name || t('groupsTitle')} subtitle={t('groupsTitle')} onClick={() => nav.open({ name: 'conversation', id: group.id })} trailing={<Icon name="chevronRight" size="status" />} /></div>
                {canManageCommunities && <IconButton icon="close" label={t('unlinkGroup')} disabled={unlinkingGroupId === group.id} onClick={() => void unlinkCommunityGroup(community.id, group.id)} />}
              </div>)}
              {expanded && <div style={{ padding: '4px 12px 12px 58px' }}>
                <p className="shm-t-caption" style={{ margin: '4px 0 8px' }}>{t('manageCommunityGroups')}</p>
                {!available.length && <p className="shm-t-secondary">{t('noAvailableGroups')}</p>}
                {canManageCommunities && available.map((group) => <Cell key={`available:${group.id}`} icon="plus" title={group.name || t('groupsTitle')} subtitle={t('addExistingGroup')} value={linkingGroupId === group.id ? t('loading') : undefined} onClick={() => void linkCommunityGroup(community.id, group.id)} disabled={linkingGroupId === group.id} />)}
              </div>}
            </div>;
          })}
        </Group>

        <Group header={t('groupsTitle')} footer={t('groupsFooter')}>
          <Cell icon="group" iconBg="#1FA855" title={t('groupsTitle')} value={String(groups.length)} chevron onClick={() => nav.push({ name: 'groups' })} />
          <Cell icon="newGroup" iconBg="#128C7E" title={t('newGroup')} chevron onClick={() => nav.push({ name: 'newGroup' })} />
          {data.invitations.length > 0 && <Cell icon="invite" iconBg="#0E7A6E" title={t('invitationsTitle')} value={String(data.invitations.length)} chevron onClick={() => nav.push({ name: 'invitations' })} />}
        </Group>

        <h2 className="shm-group__header shm-t-caption" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>{t('classChannels')}</h2>
        <div className="shm-group" role="list">
          {classState === 'loading' && <RowSkeleton count={3} />}
          {classState === 'forbidden' && <StateView kind="forbidden" compact />}
          {classState === 'error' && <Cell icon="info" title={t('errorTitle')} subtitle={t('retry')} onClick={retryClasses} />}
          {classState === 'ready' && !classes.length && <StateView kind="empty" icon="classroom" compact title={t('classChannelsEmpty')} />}
          {classState === 'ready' && classes.map((c) => (
            <Cell key={c.id} icon="classroom" iconBg="#0E7A6E" title={c.name} subtitle={[c.level, c.section, c.room].filter(Boolean).join(' · ') || undefined} onClick={() => nav.open({ name: 'conversation', id: c.conversationId })} trailing={<Icon name="chevronRight" size="status" />} />
          ))}
        </div>
        <div className="shm-group__footer shm-t-secondary" style={{ marginTop: -16 }}>{t('classChannelDependency')}</div>
      </div>
      <Sheet open={Boolean(communityEditor)} onClose={() => setCommunityEditor(null)} title={communityEditor?.id ? t('editCommunity') : t('newCommunity')} footer={<button type="button" className="shm-btn shm-btn--primary" disabled={savingCommunity || !communityEditor?.name.trim()} onClick={() => void saveCommunity()}>{savingCommunity ? t('loading') : t('saveCommunity')}</button>}>
        <div style={{ padding: '8px 16px' }}>
          <label className="shm-t-secondary" htmlFor="shm-community-name">{t('communityName')}</label>
          <input id="shm-community-name" value={communityEditor?.name || ''} maxLength={80} onChange={(event) => setCommunityEditor((current) => current ? { ...current, name: event.target.value } : current)} style={{ width: '100%', margin: '6px 0 14px', padding: 12, borderRadius: 10, border: '1px solid var(--shm-border)', background: 'var(--shm-surface)', color: 'var(--shm-text)', font: 'inherit' }} />
          <label className="shm-t-secondary" htmlFor="shm-community-description">{t('communityDescription')}</label>
          <textarea id="shm-community-description" value={communityEditor?.description || ''} maxLength={500} rows={4} onChange={(event) => setCommunityEditor((current) => current ? { ...current, description: event.target.value } : current)} style={{ width: '100%', margin: '6px 0', padding: 12, borderRadius: 10, border: '1px solid var(--shm-border)', background: 'var(--shm-surface)', color: 'var(--shm-text)', font: 'inherit', resize: 'vertical' }} />
        </div>
      </Sheet>
      <Sheet open={Boolean(communityToDelete)} onClose={() => setCommunityToDelete(null)} title={t('deleteCommunity')} footer={<div style={{ display: 'flex', gap: 8 }}><button type="button" className="shm-btn shm-btn--ghost" onClick={() => setCommunityToDelete(null)}>{t('cancel')}</button><button type="button" className="shm-btn shm-btn--danger" onClick={() => void deleteCommunity()}>{t('deleteCommunity')}</button></div>}>
        <p className="shm-t-secondary" style={{ padding: '8px 16px' }}>{t('confirmDeleteCommunity', { name: communityToDelete?.name || '' })}</p>
      </Sheet>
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
