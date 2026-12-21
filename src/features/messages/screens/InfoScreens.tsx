import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch, computeFingerprint } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import { useCall } from '../../../components/CallModal';
import { Icon } from '../icons/Icon';
import { Avatar, Banner, Cell, DependencyTag, Group, ScreenHeader, Segmented, Sheet, StateView, SwitchCell, useScrolled } from '../components/primitives';
import { useToast } from '../components/overlays';
import { isSafeAttachment } from '../components/Bubble';
import { SecureAttachment, isEncryptedAttachment } from '../components/SecureAttachment';
import { useGroupCall } from '../components/groupCall';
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
    const isMedia = (m: UiMessage) => isEncryptedAttachment(m.attachmentUrl) && /^(image|video)\//.test(m.attachmentMimeType || '');
    const media = msgs.filter(isMedia).reverse();
    const docs = msgs.filter((m) => isSafeAttachment(m.attachmentUrl) || (isEncryptedAttachment(m.attachmentUrl) && !isMedia(m))).reverse();
    const links = msgs.flatMap((m) => (m.decryptError ? [] : extractLinks(m.env.text).map((url) => ({ url, m })))).reverse();
    return { media, docs, links, loaded: cache.has(convId) };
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
  const [confirmDelete, setConfirmDelete] = useState(false);
  const groupCall = useGroupCall();

  useEffect(() => {
    if (!safetyOpen || !conv?.peer?.publicKeyE2ee || !user?.publicKeyE2ee) return;
    Promise.all([computeFingerprint(user.publicKeyE2ee), computeFingerprint(conv.peer.publicKeyE2ee)]).then(([mine, theirs]) => setSafety({ mine, theirs }));
  }, [safetyOpen, conv?.peer?.publicKeyE2ee, user?.publicKeyE2ee]);

  if (!conv) return <div className="shm-screen shm-screen--grouped"><ScreenHeader back title={t('infoTitle')} grouped scrolled /><StateView kind={data.state === 'ready' ? 'error' : 'loading'} /></div>;

  const muted = prefs.muted.includes(id);
  const fav = prefs.favorites.includes(id);
  const trustStatus = data.trust[conv.id]?.status;
  const call = (video: boolean) => {
    if (trustStatus !== 'trusted') { toast(t('verifyBeforeCalling'), { tone: 'warn' }); return; }
    if (conv.isGroup) { groupCall.start(conv.id, video ? 'VIDEO' : 'AUDIO'); return; }
    if (!conv.peer) return;
    if (signalingState !== 'open') { toast(t('signalingOffline'), { tone: 'warn' }); return; }
    void startCall(conv.peer.id, conv.peer.fullName, video ? 'VIDEO' : 'AUDIO');
  };
  const removeChat = async () => {
    try {
      await data.setPreference(conv.id, 'deleted', true);
      toast(t('chatDeleted'));
      nav.popToRoot();
    } catch { toast(t('actionFailed'), { tone: 'warn' }); }
  };
  const failed = () => toast(t('actionFailed'), { tone: 'warn' });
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
          <QuickAction icon="phone" label={t('audio')} onClick={() => call(false)} />
          <QuickAction icon="videoCall" label={t('videoLabel')} onClick={() => call(true)} />
          <QuickAction icon="search" label={t('search')} onClick={() => nav.push({ name: 'globalSearch' })} />
          <QuickAction icon={muted ? 'bellOff' : 'bell'} label={muted ? t('unmuteLocal') : t('muteLocal')} onClick={() => toggleIn('muted', id)} />
        </div>

        <Group>
          <Cell icon="photo" iconBg="#1FA855" title={t('mediaLinksDocs')} value={shared.loaded ? String(shared.media.length + shared.docs.length + shared.links.length) : undefined} chevron onClick={() => nav.push({ name: 'shared', id, tab: 'docs' })} />
          <SwitchCell icon="pin" iconBg="#128C7E" title={t('pin')} checked={conv.pinned} onChange={(v) => { data.setPreference(id, 'pinned', v).catch(failed); }} />
          <SwitchCell icon="archive" iconBg="#54656F" title={t('archive')} checked={conv.archived} onChange={(v) => { data.setPreference(id, 'archived', v).catch(failed); }} />
          <SwitchCell icon="favorite" iconBg="#E5A50A" title={t('favorite')} checked={fav} onChange={() => toggleIn('favorites', id)} />
          <SwitchCell icon="mute" iconBg="#54656F" title={t('muteLocal')} subtitle={t('localOrgHint')} checked={muted} onChange={() => toggleIn('muted', id)} />
        </Group>

        <Group header={t('encryption')} footer={conv.isGroup ? t('groupE2eeNote') : t('encryptionBody')}>
          <Cell icon="lock" iconBg="#075E54" title={t('encryption')} subtitle={trustStatus === 'trusted' ? t('keysVerified') : trustStatus === 'pending' ? t('verifyKeysTitle') : t('secE2eeOn')} chevron={!conv.isGroup && Boolean(conv.peer?.publicKeyE2ee)} onClick={!conv.isGroup && conv.peer?.publicKeyE2ee ? () => setSafetyOpen(true) : undefined} />
        </Group>

        {conv.isGroup ? (
          <>
            <Group header={`${t('members', { n: conv.members.length })}`}>
              {conv.isAdmin && <Cell icon="addParticipant" title={t('addMembers')} chevron onClick={() => nav.push({ name: 'addMembers', id, mode: 'add' })} />}
              {conv.isAdmin && <Cell icon="invite" iconBg="#0E7A6E" title={t('inviteMembers')} chevron onClick={() => nav.push({ name: 'addMembers', id, mode: 'invite' })} />}
              {conv.members.map((m) => (
                <PersonRow key={m.id} p={m}
                  trailing={m.id === conv.createdBy ? <span className="shm-t-caption" style={{ padding: '0 12px', color: 'var(--shm-action-text)' }}>{t('groupOwner')}</span>
                    : m.conversationRole === 'ADMIN' ? <span className="shm-t-caption" style={{ padding: '0 12px', color: 'var(--shm-action-text)' }}>{t('groupAdmin')}</span> : undefined}
                  onClick={() => { if (m.id !== data.me?.id) void data.openDirect(m.id).then((c) => nav.open({ name: 'conversation', id: c.id })); }} />
              ))}
            </Group>
            <Group>
              <Cell icon="settings" iconBg="#54656F" title={t('manageGroup')} chevron onClick={() => nav.push({ name: 'groupManage', id })} />
              <Cell icon="leave" title={t('leaveGroup')} danger chevron onClick={() => nav.push({ name: 'groupManage', id })} />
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
              <Cell icon="trash" title={t('deleteChatForMe')} danger onClick={() => setConfirmDelete(true)} />
            </Group>
          </>
        )}
      </div>

      <Sheet
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={t('deleteChatForMe')}
        footer={
          <div style={{ display: 'grid', gap: 8 }}>
            <button type="button" className="shm-btn shm-btn--danger shm-btn--block" onClick={() => { setConfirmDelete(false); void removeChat(); }}>{t('confirm')}</button>
            <button type="button" className="shm-btn shm-btn--ghost shm-btn--block" onClick={() => setConfirmDelete(false)}>{t('cancel')}</button>
          </div>
        }
      >
        <p className="shm-t-body" style={{ padding: '8px 16px', margin: 0 }}>{t('deleteChatConfirm')}</p>
      </Sheet>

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
        {tab === 'media' && (shared.media.length ? (
          <div className="shm-media-grid" role="list" style={{ padding: 12, display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))' }}>
            {shared.media.map((m) => (
              <div key={m.id} role="listitem">
                <SecureAttachment url={m.attachmentUrl!} mimeType={m.attachmentMimeType || ''} fileName={m.attachmentFileName || ''} senderPublicKey={m.senderPublicKey || ''} />
              </div>
            ))}
          </div>
        ) : <StateView kind="empty" icon="photo" title={t('mediaEmpty')} body={t('mediaEmptyBody')} />)}
        {tab === 'docs' && (shared.docs.length ? (
          <div className="shm-group" role="list" style={{ marginTop: 12 }}>
            {shared.docs.map((m) => isEncryptedAttachment(m.attachmentUrl) ? (
              <div key={m.id} role="listitem" style={{ padding: '6px 12px' }}>
                <SecureAttachment url={m.attachmentUrl!} mimeType={m.attachmentMimeType || ''} fileName={m.attachmentFileName || ''} senderPublicKey={m.senderPublicKey || ''} />
                <span className="shm-t-secondary" style={{ display: 'block', paddingLeft: 4 }}>{formatListTime(m.createdAt, lang)}</span>
              </div>
            ) : (
              <a key={m.id} role="listitem" className="shm-cell" href={m.attachmentUrl || undefined} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', textDecoration: 'none' }}>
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


/* ------------------------------------------------------------------ Messages importants synchronisés */

interface StarredMessageRef { id: string; messageId: string; conversationId: string; createdAt: string }

export const StarredMessagesScreen: React.FC = () => {
  const { t, lang } = useMessagesLocale();
  const data = useMessagesData();
  const nav = useNav();
  const toast = useToast();
  const [items, setItems] = useState<StarredMessageRef[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [busy, setBusy] = useState<string | null>(null);
  const load = async () => {
    setState('loading');
    try { const r = await apiFetch<{ items: StarredMessageRef[] }>('/me/starred-messages'); setItems(Array.isArray(r.items) ? r.items : []); setState('ready'); }
    catch { setState('error'); }
  };
  useEffect(() => { void load(); }, []);
  useEffect(() => data.onIncoming(() => { void load(); }), [data.onIncoming]);
  const remove = async (messageId: string) => {
    setBusy(messageId);
    try { await apiFetch(`/messages/${encodeURIComponent(messageId)}/star`, { method: 'DELETE' }); setItems((prev) => prev.filter((x) => x.messageId !== messageId)); toast(t('saved')); }
    catch { toast(t('actionFailed'), { tone: 'warn' }); }
    finally { setBusy(null); }
  };
  return (
    <div className="shm-screen shm-screen--grouped">
      <ScreenHeader back title={t('starred')} large={t('starred')} grouped scrolled />
      <div className="shm-scroll shm-scroll--nav-pad">
        {state === 'loading' && <StateView kind="loading" />}
        {state === 'error' && <StateView kind="error" title={t('errorTitle')} body={t('errorBody')} action={{ label: t('retry'), onClick: () => void load() }} />}
        {state === 'ready' && !items.length && <StateView kind="empty" icon="favorite" title={t('starred')} body={t('starredEmpty')} />}
        {state === 'ready' && items.map((item) => {
          const conv = data.conversations.find((c) => c.id === item.conversationId);
          const cached = data.cache.get(item.conversationId)?.find((m) => m.id === item.messageId);
          return (
            <div key={item.id} className="shm-cell" style={{ alignItems: 'center' }}>
              <span className="shm-cell__icon"><Icon name="favorite" size="small" style={{ color: 'var(--shm-action-text)' }} /></span>
              <button type="button" className="shm-cell__body" style={{ border: 0, background: 'transparent', textAlign: 'left', color: 'inherit', minWidth: 0 }} onClick={() => { if (conv) nav.open({ name: 'conversation', id: conv.id }); }}>
                <span className="shm-t-body shm-truncate" style={{ display: 'block' }}>{conv?.title || t('conversationUnavailable')}</span>
                <span className="shm-t-secondary shm-truncate" style={{ display: 'block' }}>{cached && !cached.decryptError ? cached.env.text : t('savedMessageHint')} · {formatListTime(item.createdAt, lang)}</span>
              </button>
              <button type="button" className="shm-icon-btn" aria-label={t('unfavorite')} disabled={busy === item.messageId} onClick={() => void remove(item.messageId)}><Icon name="close" size="small" /></button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
