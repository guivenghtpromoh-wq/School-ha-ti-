import React, { useEffect, useMemo, useState } from 'react';
import { computeFingerprint } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import { useCall } from '../../../components/CallModal';
import { Icon } from '../icons/Icon';
import { Avatar, Banner, Cell, DependencyTag, Group, ScreenHeader, Segmented, Sheet, StateView, SwitchCell, useScrolled } from '../components/primitives';
import { useToast } from '../components/overlays';
import { isSafeAttachment } from '../components/Bubble';
import { PersonRow } from './PeopleScreens';
import { useMessagesData, type Conversation, type UiMessage } from '../hooks/useMessagesData';
import { usePrefs } from '../hooks/usePrefs';
import { useNav } from '../hooks/useNavigation';
import { useMessagesLocale, type StringKey } from '../i18n/strings';
import { extractLinks } from '../lib/envelope';
import { formatListTime, hostOf, safetyBlocks } from '../lib/format';

export function useShared(convId: string) {
  const { cache, cacheVersion } = useMessagesData();
  return useMemo(() => {
    const msgs: UiMessage[] = cache.get(convId) || [];
    const docs = msgs.filter((m) => isSafeAttachment(m.attachmentUrl)).reverse();
    const links = msgs.flatMap((m) => (m.decryptError ? [] : extractLinks(m.env.text).map((url) => ({ url, m })))).reverse();
    return { docs, links, loaded: cache.has(convId) };
  }, [cache, cacheVersion, convId]); // eslint-disable-line react-hooks/exhaustive-deps
}

const QuickAction: React.FC<{ icon: 'phone' | 'videoCall' | 'search' | 'bell' | 'bellOff' | 'addParticipant'; label: string; onClick: () => void; disabled?: boolean }> = ({ icon, label, onClick, disabled }) => (
  <button type="button" className="shm-quick-action shm-pressable" onClick={onClick} aria-disabled={disabled || undefined} style={disabled ? { color: 'var(--shm-secondary)' } : undefined}>
    <Icon name={icon} size="primary" />{label}
  </button>
);

/* ------------------------------------------------------------------ Informations de conversation */

export const ConversationInfoScreen: React.FC<{ id: string }> = ({ id }) => {
  const { t } = useMessagesLocale();
  const data = useMessagesData();
  const { user, organization } = useAuth();
  const nav = useNav();
  const toast = useToast();
  const { prefs, toggleIn } = usePrefs();
  const { startCall, signalingState } = useCall();
  const { scrolled, onScroll } = useScrolled(120);
  const conv = data.conversations.find((c) => c.id === id);
  const shared = useShared(id);
  const [safety, setSafety] = useState<{ mine: string; theirs: string } | null>(null);
  const [safetyOpen, setSafetyOpen] = useState(false);

  useEffect(() => {
    if (!safetyOpen || !conv?.peer?.publicKeyE2ee || !user?.publicKeyE2ee) return;
    Promise.all([computeFingerprint(user.publicKeyE2ee), computeFingerprint(conv.peer.publicKeyE2ee)]).then(([mine, theirs]) => setSafety({ mine, theirs }));
  }, [safetyOpen, conv?.peer?.publicKeyE2ee, user?.publicKeyE2ee]);

  if (!conv) return <div className="shm-screen shm-screen--grouped"><ScreenHeader back title={t('infoTitle')} grouped scrolled /><StateView kind={data.state === 'ready' ? 'error' : 'loading'} /></div>;

  const muted = prefs.muted.includes(id);
  const fav = prefs.favorites.includes(id);
  const call = (video: boolean) => {
    if (!conv.peer) { toast(t('groupCallDependency'), { tone: 'warn' }); return; }
    if (signalingState !== 'open') { toast(t('signalingOffline'), { tone: 'warn' }); return; }
    void startCall(conv.peer.id, conv.peer.fullName, video ? 'VIDEO' : 'AUDIO');
  };
  const role = conv.peer?.role ? t(`role${conv.peer.role}` as StringKey) : '';

  return (
    <div className="shm-screen shm-screen--grouped">
      <ScreenHeader back title={conv.title} grouped scrolled={scrolled} />
      <div className="shm-scroll shm-scroll--nav-pad" onScroll={onScroll}>
        <div className="shm-hero">
          <Avatar name={conv.title} src={conv.peer?.avatarUrl} seed={conv.peer?.id || conv.id} size={96} group={conv.isGroup} />
          <h1 className="shm-t-section" style={{ margin: '8px 0 0' }}>{conv.title}</h1>
          <p className="shm-t-secondary" style={{ margin: 0 }}>
            {conv.isGroup ? `${t('groupInfoTitle')} · ${t('members', { n: conv.members.length })}` : [role, organization?.name].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="shm-quick-actions">
          <QuickAction icon="phone" label={t('audio')} onClick={() => call(false)} disabled={conv.isGroup} />
          <QuickAction icon="videoCall" label={t('videoLabel')} onClick={() => call(true)} disabled={conv.isGroup} />
          <QuickAction icon="search" label={t('search')} onClick={() => nav.push({ name: 'globalSearch' })} />
          <QuickAction icon={muted ? 'bellOff' : 'bell'} label={muted ? t('unmuteLocal') : t('muteLocal')} onClick={() => toggleIn('muted', id)} />
        </div>

        <Group>
          <Cell icon="photo" iconBg="#1FA855" title={t('mediaLinksDocs')} value={shared.loaded ? String(shared.docs.length + shared.links.length) : undefined} chevron onClick={() => nav.push({ name: 'shared', id, tab: 'docs' })} />
          <SwitchCell icon="favorite" iconBg="#E5A50A" title={t('favorite')} checked={fav} onChange={() => toggleIn('favorites', id)} />
          <SwitchCell icon="mute" iconBg="#54656F" title={t('muteLocal')} subtitle={t('localOrgHint')} checked={muted} onChange={() => toggleIn('muted', id)} />
        </Group>

        <Group header={t('encryption')} footer={conv.isGroup ? t('groupDependency') : t('encryptionBody')}>
          <Cell icon="lock" iconBg="#075E54" title={t('encryption')} subtitle={conv.isGroup ? t('unavailable') : conv.peer?.publicKeyE2ee ? t('secE2eeOn') : t('keyMissingNotice')} chevron={!conv.isGroup && Boolean(conv.peer?.publicKeyE2ee)} onClick={!conv.isGroup && conv.peer?.publicKeyE2ee ? () => setSafetyOpen(true) : undefined} />
        </Group>

        {conv.isGroup ? (
          <>
            <Group header={`${t('members', { n: conv.members.length })}`}>
              <Cell icon="addParticipant" title={t('addMembers')} trailing={<DependencyTag />} onClick={() => toast(t('groupDependency'), { tone: 'warn' })} />
              <Cell icon="invite" iconBg="#0E7A6E" title={t('inviteLink')} trailing={<DependencyTag />} onClick={() => toast(t('groupDependency'), { tone: 'warn' })} />
              {conv.members.map((m) => (
                <PersonRow key={m.id} p={m} onClick={() => { if (m.id !== data.me?.id) void data.openDirect(m.id).then((c) => nav.open({ name: 'conversation', id: c.id })); }} />
              ))}
            </Group>
            <Group>
              <Cell icon="settings" iconBg="#54656F" title={t('manageGroup')} chevron onClick={() => nav.push({ name: 'groupManage', id })} />
              <Cell icon="leave" title={t('leaveGroup')} danger trailing={<DependencyTag />} onClick={() => toast(t('groupDependency'), { tone: 'warn' })} />
            </Group>
          </>
        ) : (
          <>
            <Group header={t('role')}>
              <Cell icon="role" iconBg="#128C7E" title={role || '—'} />
              <Cell icon="school" iconBg="#075E54" title={organization?.name || t('school')} subtitle={t('profileManagedBySchool')} />
            </Group>
            <Group footer={t('blockDependency')}>
              <Cell icon="block" title={t('block', { name: conv.title })} danger trailing={<DependencyTag />} onClick={() => toast(t('blockDependency'), { tone: 'warn' })} />
              <Cell icon="report" title={t('report', { name: conv.title })} danger trailing={<DependencyTag />} onClick={() => toast(t('blockDependency'), { tone: 'warn' })} />
              <Cell icon="trash" title={t('clearChat')} danger trailing={<DependencyTag />} onClick={() => toast(t('needsServer'), { tone: 'warn' })} />
            </Group>
          </>
        )}
      </div>

      <Sheet open={safetyOpen} onClose={() => setSafetyOpen(false)} title={t('safetyNumber')}>
        <p className="shm-t-secondary" style={{ padding: '8px 20px', margin: 0 }}>{t('safetyHelp', { name: conv.title })}</p>
        {!safety ? <StateView kind="loading" compact /> : (
          <div style={{ padding: '8px 16px 16px', display: 'grid', gap: 12 }}>
            {[{ label: t('yourCode'), fp: safety.mine }, { label: t('theirCode', { name: conv.title }), fp: safety.theirs }].map((x) => (
              <div key={x.label} className="shm-group" style={{ margin: 0, padding: 16 }}>
                <div className="shm-t-caption" style={{ marginBottom: 10 }}>{x.label}</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 17, fontWeight: 600, letterSpacing: 1 }} aria-label={x.fp}>
                  {safetyBlocks(x.fp).map((b, i) => <span key={i} style={{ textAlign: 'center' }}>{b}</span>)}
                </div>
              </div>
            ))}
          </div>
        )}
      </Sheet>
    </div>
  );
};

/* ------------------------------------------------------------------ Médias / Documents / Liens partagés */

export const SharedScreen: React.FC<{ id: string; tab: 'media' | 'docs' | 'links' }> = ({ id, tab: initial }) => {
  const { t, lang } = useMessagesLocale();
  const data = useMessagesData();
  const nav = useNav();
  const [tab, setTab] = useState(initial);
  const shared = useShared(id);
  const conv: Conversation | undefined = data.conversations.find((c) => c.id === id);
  const title = tab === 'media' ? t('mediaTitle') : tab === 'docs' ? t('docsTitle') : t('linksTitle');

  return (
    <div className="shm-screen shm-screen--grouped">
      <ScreenHeader back title={conv?.title || title} subtitle={title} grouped scrolled>
        <div style={{ padding: '4px 0 10px' }}>
          <Segmented<typeof tab> label={t('mediaLinksDocs')} value={tab} onChange={setTab} options={[{ id: 'media', label: t('mediaTitle') }, { id: 'docs', label: t('docsTitle') }, { id: 'links', label: t('linksTitle') }]} />
        </div>
      </ScreenHeader>
      <div className="shm-scroll shm-scroll--nav-pad" role="tabpanel" aria-label={title}>
        {!shared.loaded && <Banner kind="info">{t('sharedNotLoaded')}</Banner>}
        {tab === 'media' && (
          <StateView kind="dependency" icon="photo" title={t('mediaEmpty')} body={t('mediaDependency')} />
        )}
        {tab === 'docs' && (shared.docs.length ? (
          <div className="shm-group" role="list" style={{ marginTop: 12 }}>
            {shared.docs.map((m) => (
              <a key={m.id} role="listitem" className="shm-cell" href={m.attachmentUrl} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', textDecoration: 'none' }}>
                <span className="shm-cell__icon"><Icon name="document" size="small" /></span>
                <span className="shm-cell__body">
                  <span className="shm-t-body shm-truncate" style={{ display: 'block' }}>{m.env.att?.title || t('documentLabel')}</span>
                  <span className="shm-t-secondary" style={{ display: 'block' }}>{formatListTime(m.createdAt, lang)}</span>
                </span>
                <Icon name="download" size="small" style={{ color: 'var(--shm-action-text)' }} />
              </a>
            ))}
          </div>
        ) : <StateView kind="empty" icon="document" title={t('docsEmpty')} action={{ label: t('back'), onClick: nav.pop }} />)}
        {tab === 'links' && (shared.links.length ? (
          <div className="shm-group" role="list" style={{ marginTop: 12 }}>
            {shared.links.map(({ url, m }, i) => (
              <a key={m.id + i} role="listitem" className="shm-cell" href={url} target="_blank" rel="noopener noreferrer nofollow" style={{ color: 'inherit', textDecoration: 'none' }}>
                <span className="shm-cell__icon" style={{ background: '#027EB5' }}><Icon name="link" size="small" /></span>
                <span className="shm-cell__body">
                  <span className="shm-t-body shm-truncate" style={{ display: 'block' }}>{hostOf(url)}</span>
                  <span className="shm-t-secondary shm-truncate" style={{ display: 'block' }}>{url}</span>
                </span>
                <span className="shm-t-time">{formatListTime(m.createdAt, lang)}</span>
              </a>
            ))}
          </div>
        ) : <StateView kind="empty" icon="link" title={t('linksEmpty')} />)}
      </div>
    </div>
  );
};
