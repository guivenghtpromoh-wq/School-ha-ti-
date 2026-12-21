import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import './theme/messages.css';
import { cssVariables } from './theme/tokens';
import { Icon } from './icons/Icon';
import { PrefsProvider, usePrefs } from './hooks/usePrefs';
import { NavigationProvider, detailRoutes, useNav, type Route } from './hooks/useNavigation';
import { MessagesDataProvider, useMessagesData } from './hooks/useMessagesData';
import { useLayoutMode, useMediaQuery, useResolvedTheme } from './hooks/useEnvironment';
import { ToastProvider } from './components/overlays';
import { ExitContext, OverlayHostContext } from './components/portal';
import { GlassTabBar, SideRail } from './components/Navigation';
import { useMessagesLocale } from './i18n/strings';
import { unreadInfo } from './lib/unread';
import { ChatsScreen } from './screens/ChatsScreen';
import { ContactsScreen, NewChatScreen } from './screens/PeopleScreens';
import { ConversationScreen } from './screens/ConversationScreen';
import { ConversationInfoScreen, SharedScreen, StarredMessagesScreen } from './screens/InfoScreens';
import { CommunitiesScreen, GroupsScreen } from './screens/CommunityScreens';
import { AddMembersScreen, GroupManageScreen, InvitationsScreen, NewGroupScreen } from './screens/GroupScreens';
import { GroupCallOverlay } from './components/GroupCallOverlay';
import { GroupCallContext } from './components/groupCall';
import { StatusViewerScreen, UpdatesScreen } from './screens/UpdatesScreens';
import { CallsScreen } from './screens/CallsScreen';
import {
  AccessibilityScreen, AppearanceScreen, DevicesScreen, NotificationsScreen, PrivacyScreen, ProfileScreen,
  SecurityScreen, SettingsScreen, StorageScreen,
} from './screens/SettingsScreens';
import { SearchScreen } from './screens/SearchScreen';

const DesignLab = import.meta.env.DEV ? React.lazy(() => import('./screens/DesignLab')) : null;

interface Props { onExit: () => void }

/** Route → screen. Each page is its own component with its own states. */
const RouteView: React.FC<{ route: Route; compact: boolean; onExit: () => void; currentId?: string }> = ({ route, compact, onExit, currentId }) => {
  switch (route.name) {
    case 'chats': return <ChatsScreen currentId={currentId} />;
    case 'archived': return <ChatsScreen archivedView currentId={currentId} />;
    case 'starredMessages': return <StarredMessagesScreen />;
    case 'newChat': return <NewChatScreen />;
    case 'conversation': return <ConversationScreen key={route.id} id={route.id} compact={compact} />;
    case 'conversationInfo': return <ConversationInfoScreen key={route.id} id={route.id} />;
    case 'shared': return <SharedScreen key={`${route.id}:${route.tab}`} id={route.id} tab={route.tab} />;
    case 'groups': return <GroupsScreen />;
    case 'groupManage': return <GroupManageScreen key={route.id} id={route.id} />;
    case 'newGroup': return <NewGroupScreen />;
    case 'addMembers': return <AddMembersScreen key={route.id + route.mode} id={route.id} mode={route.mode} />;
    case 'invitations': return <InvitationsScreen />;
    case 'communities': return <CommunitiesScreen />;
    case 'updates': return <UpdatesScreen />;
    case 'statusViewer': return <StatusViewerScreen />;
    case 'calls': return <CallsScreen />;
    case 'contacts': return <ContactsScreen />;
    case 'you': return <ProfileScreen onExit={onExit} />;
    case 'globalSearch': return <SearchScreen />;
    case 'settings': return <SettingsScreen />;
    case 'privacy': return <PrivacyScreen />;
    case 'security': return <SecurityScreen />;
    case 'notifications': return <NotificationsScreen />;
    case 'appearance': return <AppearanceScreen />;
    case 'storage': return <StorageScreen />;
    case 'accessibility': return <AccessibilityScreen />;
    case 'devices': return <DevicesScreen />;
    case 'designLab':
      return DesignLab ? <React.Suspense fallback={null}><DesignLab /></React.Suspense> : <ChatsScreen />;
    default: return null;
  }
};

const routeKey = (r: Route) => JSON.stringify(r);

const Shell: React.FC<Props> = ({ onExit }) => {
  const { prefs } = usePrefs();
  const { t } = useMessagesLocale();
  const { organization, user } = useAuth();
  const nav = useNav();
  const data = useMessagesData();
  const layout = useLayoutMode();
  const theme = useResolvedTheme(prefs.theme);
  const systemReduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const reduced = prefs.reduceMotion || systemReduced;

  const unreadChats = useMemo(() => {
    if (!user) return 0;
    return data.conversations.filter((c) => !c.archived).filter((c) => {
      const u = unreadInfo(c, prefs, user.id, data.cache.get(c.id));
      return u.count > 0 || u.dot;
    }).length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.conversations, data.cacheVersion, prefs, user]);
  const badges = { chats: unreadChats };

  // Group calls (real service: MSG_CALL_* signaling + WebRTC mesh). One overlay for the whole module.
  const [groupCall, setGroupCall] = useState<{ id: string; type: 'AUDIO' | 'VIDEO' } | null>(null);
  useEffect(() => {
    const onExternalGroupCall = (event: Event) => {
      const detail = (event as CustomEvent<{ conversationId?: string; callType?: 'AUDIO' | 'VIDEO' }>).detail;
      if (!detail?.conversationId || !['AUDIO', 'VIDEO'].includes(String(detail.callType))) return;
      data.dismissGroupCallInvite();
      nav.open({ name: 'conversation', id: detail.conversationId });
      void data.reload();
      setGroupCall({ id: detail.conversationId, type: detail.callType! });
    };
    window.addEventListener('school:messaging-group-call-start', onExternalGroupCall);
    return () => window.removeEventListener('school:messaging-group-call-start', onExternalGroupCall);
  }, [data.dismissGroupCallInvite]);
  const groupCallValue = useMemo(() => ({
    start: (id: string, type: 'AUDIO' | 'VIDEO') => { data.dismissGroupCallInvite(); setGroupCall({ id, type }); },
    activeId: groupCall?.id ?? null,
  }), [groupCall?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const callConv = groupCall ? data.conversations.find((c) => c.id === groupCall.id) : undefined;
  const invite = data.groupCallInvite && data.groupCallInvite.conversationId !== groupCall?.id ? data.groupCallInvite : null;
  const inviteConv = invite ? data.conversations.find((c) => c.id === invite.conversationId) : undefined;

  // Deep links from notifications: ?conversation=…&groupCall=audio|video&callAt=… and ?invitation=…
  const deepLinked = React.useRef(false);
  useEffect(() => {
    if (deepLinked.current || data.state !== 'ready') return;
    deepLinked.current = true;
    const q = new URLSearchParams(window.location.search);
    const conversation = q.get('conversation');
    const call = q.get('groupCall');
    const invitation = q.get('invitation');
    if (conversation && data.conversations.some((c) => c.id === conversation)) {
      nav.open({ name: 'conversation', id: conversation });
      const c = data.conversations.find((x) => x.id === conversation);
      if (call && c?.isGroup) {
        const at = Number(new Date(q.get('callAt') || '').getTime());
        if (!at || Date.now() - at < 5 * 60 * 1000) setGroupCall({ id: conversation, type: call === 'video' ? 'VIDEO' : 'AUDIO' });
      }
    } else if (invitation) nav.push({ name: 'invitations' });
    if (conversation || invitation || call) window.history.replaceState(null, '', window.location.pathname);
  }, [data.state, data.conversations]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the document title meaningful for assistive tech and tab switchers.
  useEffect(() => {
    const prev = document.title;
    document.title = `${unreadChats ? `(${unreadChats}) ` : ''}${t('appName')} · School Haïti`;
    return () => { document.title = prev; };
  }, [unreadChats, t]);

  // The module covers the dashboard: make the hidden School Haïti chrome inert so keyboard and
  // screen-reader users stay inside Messages (call overlays mounted later are not affected).
  const rootRef = React.useRef<HTMLDivElement>(null);
  useEffect(() => {
    const touched: HTMLElement[] = [];
    let el: HTMLElement | null = rootRef.current;
    while (el && el.parentElement && el !== document.body) {
      for (const sib of Array.from(el.parentElement.children)) {
        if (sib === el || !(sib instanceof HTMLElement) || sib.inert || sib.matches('script, style') || sib.querySelector('.shm-call')) continue;
        sib.inert = true; touched.push(sib);
      }
      el = el.parentElement;
    }
    return () => { touched.forEach((n) => { n.inert = false; }); };
  }, []);

  // Escape on the root closes the current pushed screen (keyboard users), unless an overlay handled it.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && !e.defaultPrevented && nav.stack.length > 1 && !host?.querySelector('[role="dialog"],[role="menu"]')) nav.pop();
  };

  const style = useMemo(() => cssVariables(theme, prefs.textScale, { increaseContrast: prefs.increaseContrast }) as React.CSSProperties, [theme, prefs.textScale, prefs.increaseContrast]);
  const anim = reduced ? '' : nav.direction === 'push' ? ' shm-screen-host--enter' : nav.direction === 'pop' ? ' shm-screen-host--pop' : ' shm-fade-in';

  const compact = layout === 'compact' || layout === 'wide-compact';
  const exitValue = useMemo(() => ({ onExit, inHeader: layout !== 'desktop' && layout !== 'desktop-wide' }), [onExit, layout]);
  let body: React.ReactNode;

  if (compact) {
    const current = nav.current;
    const immersive = current.name === 'conversation' || current.name === 'statusViewer';
    body = (
      <>
        <main className="shm-pane-list" style={{ background: 'var(--shm-surface)' }}>
          <div key={nav.key} className={`shm-screen-host${anim}`}>
            <RouteView route={current} compact onExit={onExit} />
          </div>
        </main>
        <GlassTabBar badges={badges} hidden={immersive} />
      </>
    );
  } else {
    // Split: list pane = last non-detail route; detail pane = last detail route above it.
    const stack = nav.stack;
    let listIdx = 0;
    stack.forEach((r, i) => { if (!detailRoutes.includes(r.name)) listIdx = i; });
    const listRoute = stack[listIdx];
    const detailStack = stack.slice(listIdx + 1);
    let detail = detailStack[detailStack.length - 1];
    let info: Route | undefined;
    if (layout === 'desktop-wide' && detail?.name === 'conversationInfo') {
      const conv = [...detailStack].reverse().find((r) => r.name === 'conversation');
      if (conv) { info = detail; detail = conv; }
    }
    const currentId = detail && 'id' in detail ? detail.id : undefined;
    const immersive = detail?.name === 'conversation' || detail?.name === 'statusViewer';
    body = (
      <>
        {layout !== 'split' && <SideRail badges={badges} onExit={onExit} schoolName={organization?.name} />}
        <div className="shm-shell">
          <section className="shm-pane-list" aria-label={t('appName')}>
            <div key={routeKey(listRoute)} className="shm-screen-host shm-fade-in">
              <RouteView route={listRoute} compact={false} onExit={onExit} currentId={currentId} />
            </div>
          </section>
          <main className="shm-pane-detail">
            {detail ? (
              <div key={routeKey(detail)} className={`shm-screen-host${reduced ? '' : ' shm-fade-in'}`}>
                <RouteView route={detail} compact={false} onExit={onExit} />
              </div>
            ) : (
              <div className="shm-detail-empty">
                <span className="shm-state__art"><Icon name="lock" size={40} /></span>
                <h1 className="shm-t-section" style={{ margin: 0 }}>School Haïti Messages</h1>
                <p className="shm-t-secondary" style={{ margin: 0, maxWidth: 420 }}>{t('detailEmpty')}</p>
                <p className="shm-t-secondary" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}><Icon name="shield" size="info" />{t('e2eeFooter')}</p>
              </div>
            )}
          </main>
          {info && (
            <aside className="shm-pane-info" aria-label={t('contactInfo')}>
              <div className="shm-screen-host"><RouteView route={info} compact={false} onExit={onExit} /></div>
            </aside>
          )}
        </div>
        {layout === 'split' && <GlassTabBar badges={badges} hidden={immersive} />}
      </>
    );
  }

  return (
    <div
      ref={rootRef}
      className="shm-root"
      data-theme={theme}
      data-layout={layout}
      data-motion={reduced ? 'reduced' : 'full'}
      data-transparency={prefs.reduceTransparency ? 'reduced' : 'full'}
      data-contrast={prefs.increaseContrast ? 'more' : 'normal'}
      style={style}
      onKeyDown={onKeyDown}
    >
      <a href="#shm-main" className="shm-skip-link">{t('skipToContent')}</a>
      <ExitContext.Provider value={exitValue}>
        <OverlayHostContext.Provider value={host}>
          <GroupCallContext.Provider value={groupCallValue}>
            <ToastProvider>{body}</ToastProvider>
          </GroupCallContext.Provider>
          {invite && (
            <div className="shm-gcall-invite shm-glass shm-glass--overlay" role="alertdialog" aria-label={invite.title || t('groupCallIncoming')}>
              <Icon name={invite.callType === 'VIDEO' ? 'videoCall' : 'phoneIncoming'} size="primary" style={{ color: 'var(--shm-action-text)' }} />
              <div className="shm-gcall-invite__body">
                <div className="shm-t-name shm-truncate">{inviteConv?.title || invite.title || t('groupCallIncoming')}</div>
                <div className="shm-t-secondary shm-truncate">{invite.body || t('groupCallIncoming')}</div>
              </div>
              <button type="button" className="shm-btn shm-btn--ghost" onClick={data.dismissGroupCallInvite}>{t('ignore')}</button>
              <button type="button" className="shm-btn shm-btn--primary" onClick={() => { nav.open({ name: 'conversation', id: invite.conversationId }); groupCallValue.start(invite.conversationId, invite.callType); }}>{t('join')}</button>
            </div>
          )}
          {groupCall && user && (
            <GroupCallOverlay
              key={groupCall.id + groupCall.type}
              conversationId={groupCall.id}
              groupName={callConv?.title || t('groupsTitle')}
              userId={user.id}
              isAdmin={Boolean(callConv?.isAdmin)}
              callType={groupCall.type}
              onClose={() => setGroupCall(null)}
            />
          )}
        </OverlayHostContext.Provider>
      </ExitContext.Provider>
      <div ref={setHost} className="shm-overlay-host" />
    </div>
  );
};

/** Entry point mounted by the School Haïti dashboard (MESSAGES tab). Uses the existing session, APIs and call service. */
const MessagesApp: React.FC<Props> = ({ onExit }) => {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <PrefsProvider userId={user.id}>
      <NavigationProvider>
        <MessagesDataProvider>
          <Shell onExit={onExit} />
        </MessagesDataProvider>
      </NavigationProvider>
    </PrefsProvider>
  );
};

export default MessagesApp;
