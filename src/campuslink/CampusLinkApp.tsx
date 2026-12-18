/**
 * CampusLink — réseau social éducatif intégré à School Haïti.
 * Monté sous /campuslink/*, uniquement pour un utilisateur déjà authentifié par School Haïti.
 */
import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Link, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import './theme.css';
import { useAuth } from '../context/AuthContext';
import { get } from './lib/api';
import type { Me } from './lib/types';
import { ClProvider, useCl } from './context';
import { useT } from './i18n';
import { Icon } from './ui/Icon';
import { ErrorState, Spinner } from './ui/kit';

const Feed = lazy(() => import('./screens/Feed'));
const Discover = lazy(() => import('./screens/Discover'));
const Create = lazy(() => import('./screens/Create'));
const Inbox = lazy(() => import('./screens/Inbox'));
const Chat = lazy(() => import('./screens/Chat'));
const NewMessage = lazy(() => import('./screens/NewMessage'));
const ProfileScreen = lazy(() => import('./screens/Profile'));
const EditProfile = lazy(() => import('./screens/EditProfile'));
const FollowList = lazy(() => import('./screens/FollowList'));
const PostDetail = lazy(() => import('./screens/PostDetail'));
const Hashtag = lazy(() => import('./screens/Hashtag'));
const Communities = lazy(() => import('./screens/Communities'));
const CommunityDetail = lazy(() => import('./screens/CommunityDetail'));
const CommunityForm = lazy(() => import('./screens/CommunityForm'));
const Events = lazy(() => import('./screens/Events'));
const EventDetail = lazy(() => import('./screens/EventDetail'));
const EventForm = lazy(() => import('./screens/EventForm'));
const Institution = lazy(() => import('./screens/Institution'));
const Settings = lazy(() => import('./screens/Settings'));
const Moderation = lazy(() => import('./screens/Moderation'));
const Admin = lazy(() => import('./screens/Admin'));

export default function CampusLinkApp() {
  const { refreshUser } = useAuth();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<any>(null);

  const load = useCallback(() => {
    setError(null);
    get<Me>('/me').then(setMe).catch((e) => setError(e));
  }, []);

  useEffect(() => { load(); }, [load]);

  // Session expirée: on revient à l'authentification School Haïti (aucune connexion propre à CampusLink).
  useEffect(() => {
    const onUnauth = () => { refreshUser().catch(() => {}); };
    window.addEventListener('campuslink:unauthorized', onUnauth);
    return () => window.removeEventListener('campuslink:unauthorized', onUnauth);
  }, [refreshUser]);

  return (
    <div className={`cl-root${me?.settings?.reduceMotion ? ' cl-reduce-motion' : ''}`} style={me?.settings?.textScale ? { fontSize: `${(15 * me.settings.textScale) / 100}px` } : undefined}>
      {error ? <main className="cl-main"><ErrorState error={error} onRetry={load} /></main>
        : !me ? <main className="cl-main"><Spinner /></main>
        : <ClProvider me={me}><Shell /></ClProvider>}
    </div>
  );
}

function Shell() {
  const { me } = useCl();
  const { t } = useT();
  const nav = useNavigate();
  const location = useLocation();

  if (me.scope !== 'SCHOOL') {
    // Compte plateforme: aucune identité sociale; accès seulement aux espaces explicitement autorisés.
    return (
      <>
        <a href="#cl-platform-main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-white focus:px-4 focus:py-3 focus:font-semibold focus:text-[#153D32] focus:shadow-lg">Aller au contenu principal · Ale nan kontni prensipal la</a>
        <main className="cl-main" id="cl-platform-main" tabIndex={-1}>
        <Suspense fallback={<Spinner />}>
          <Routes>
            <Route path="admin/*" element={<Admin />} />
            <Route path="moderation/*" element={<Moderation />} />
            <Route path="*" element={
              <div className="cl-page cl-col" style={{ paddingTop: 48 }}>
                <h1 className="cl-h1">{t('app.name')}</h1>
                <p className="cl-muted">{t('app.platformOnly')}</p>
                {me.capabilities.isPlatformAdmin && <button className="cl-btn cl-btn-primary" onClick={() => nav('/campuslink/admin')}>{t('admin.title')}</button>}
                {me.capabilities.canModerate && <button className="cl-btn cl-btn-secondary" onClick={() => nav('/campuslink/moderation')}>{t('modc.title')}</button>}
                <button className="cl-btn cl-btn-ghost" onClick={() => nav('/platform-admin')}>{t('app.back')}</button>
              </div>
            } />
          </Routes>
        </Suspense>
        </main>
      </>
    );
  }

  return (
    <>
      <a href="#cl-main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-white focus:px-4 focus:py-3 focus:font-semibold focus:text-[#153D32] focus:shadow-lg">Aller au contenu principal · Ale nan kontni prensipal la</a>
      <main className="cl-main" id="cl-main" tabIndex={-1}>
        <AccountBanner />
        <div className="cl-route-stage" key={location.pathname}>
        <Suspense fallback={<Spinner />}>
          <Routes>
            <Route index element={<Feed />} />
            <Route path="discover" element={<Discover />} />
            <Route path="create/*" element={<Create />} />
            <Route path="inbox" element={<Inbox />} />
            <Route path="inbox/new" element={<NewMessage />} />
            <Route path="inbox/c/:id" element={<Chat />} />
            <Route path="me/edit" element={<EditProfile />} />
            <Route path="u/:key" element={<ProfileScreen />} />
            <Route path="u/:key/:list" element={<FollowList />} />
            <Route path="p/:id" element={<PostDetail />} />
            <Route path="tag/:tag" element={<Hashtag />} />
            <Route path="communities" element={<Communities />} />
            <Route path="communities/new" element={<CommunityForm />} />
            <Route path="c/:slug" element={<CommunityDetail />} />
            <Route path="c/:slug/edit" element={<CommunityForm />} />
            <Route path="events" element={<Events />} />
            <Route path="events/new" element={<EventForm />} />
            <Route path="e/:id" element={<EventDetail />} />
            <Route path="e/:id/edit" element={<EventForm />} />
            <Route path="institution/:orgId" element={<Institution />} />
            <Route path="settings/*" element={<Settings />} />
            <Route path="moderation/*" element={<Moderation />} />
            <Route path="admin/*" element={<Admin />} />
            <Route path="*" element={<ErrorState error={{ status: 404 }} />} />
          </Routes>
        </Suspense>
        </div>
      </main>
      <BottomNav />
    </>
  );
}

function AccountBanner() {
  const { me } = useCl();
  const { t, lang } = useT();
  const nav = useNavigate();
  const st = me.capabilities.accountStatus;
  if (st !== 'RESTRICTED' && st !== 'SUSPENDED') return null;
  const until = me.capabilities.restrictedUntil ? new Date(me.capabilities.restrictedUntil).toLocaleDateString(lang === 'ht' ? 'fr-HT' : lang) : '—';
  return (
    <button className="cl-error-box" style={{ display: 'block', width: '100%', textAlign: 'left', borderRadius: 0, borderWidth: '0 0 1px 0' }} onClick={() => nav('/campuslink/settings/sanctions')}>
      {st === 'SUSPENDED' ? t('app.suspended') : t('app.restricted', { date: until })}
    </button>
  );
}

function BottomNav() {
  const { t } = useT();
  const { me, unread } = useCl();
  const loc = useLocation();
  const p = loc.pathname;
  if (p.startsWith('/campuslink/create') || p.startsWith('/campuslink/inbox/c/')) return null;
  const myHandle = me.profile?.handle || '';
  const isActive = (prefixes: string[], exact = false) =>
    prefixes.some((x) => (exact ? p === x || p === `${x}/` : p.startsWith(x)));
  const items: { to: string; icon: string; label: string; active: boolean; badge?: number; create?: boolean }[] = [
    { to: '/campuslink', icon: 'navigation/home', label: t('nav.home'), active: isActive(['/campuslink'], true) },
    { to: '/campuslink/discover', icon: 'navigation/discover', label: t('nav.discover'), active: isActive(['/campuslink/discover', '/campuslink/tag', '/campuslink/communities', '/campuslink/c/', '/campuslink/events', '/campuslink/e/', '/campuslink/institution']) },
    { to: '/campuslink/create', icon: 'navigation/create', label: t('nav.create'), active: false, create: true },
    { to: '/campuslink/inbox', icon: 'navigation/inbox', label: t('nav.inboxShort'), active: isActive(['/campuslink/inbox']), badge: unread.inbox },
    { to: `/campuslink/u/${myHandle}`, icon: 'navigation/profile', label: t('nav.profile'), active: isActive([`/campuslink/u/${myHandle}`, '/campuslink/me', '/campuslink/settings']) },
  ];
  return (
    <nav className="cl-nav" aria-label="CampusLink">
      {items.map((it) => (
        <Link key={it.to} to={it.to} aria-current={it.active ? 'page' : undefined} aria-label={it.to.endsWith('/inbox') ? t('nav.inbox') : it.label}>
          {it.create ? <span className="cl-create"><Icon name="system/plus" /></span> : <Icon name={it.icon} active={it.active} />}
          <span>{it.label}</span>
          {it.badge ? <span className="cl-badge" aria-label={`${it.badge}`}>{it.badge > 99 ? '99+' : it.badge}</span> : null}
        </Link>
      ))}
    </nav>
  );
}

