import React, { useEffect, useRef, useState } from 'react';
import { apiFetch, computeFingerprint } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import { Icon } from '../icons/Icon';
import type { IconName } from '../icons/library';
import { Avatar, Banner, Cell, DependencyTag, Group, ScreenHeader, Segmented, Sheet, StateView, SwitchCell, useScrolled } from '../components/primitives';
import { useToast } from '../components/overlays';
import { useMessagesData } from '../hooks/useMessagesData';
import { usePrefs, type ThemePref } from '../hooks/usePrefs';
import { useNav, type Route } from '../hooks/useNavigation';
import { useMessagesLocale, type StringKey } from '../i18n/strings';
import { formatBytes, safetyBlocks } from '../lib/format';
import { palettes } from '../theme/tokens';
import { disablePush, enablePush, getPushStatus, localAlertsEnabled, pushSupported } from '../lib/push';

const settingsLinks: { route: Route; icon: IconName; bg: string; label: StringKey }[] = [
  { route: { name: 'privacy' }, icon: 'privacy', bg: '#0E7A6E', label: 'privacy' },
  { route: { name: 'security' }, icon: 'shield', bg: '#075E54', label: 'security' },
  { route: { name: 'notifications' }, icon: 'bell', bg: '#E8453C', label: 'notifications' },
  { route: { name: 'appearance' }, icon: 'palette', bg: '#7E57C2', label: 'appearance' },
  { route: { name: 'storage' }, icon: 'storage', bg: '#1FA855', label: 'storage' },
  { route: { name: 'accessibility' }, icon: 'accessibility', bg: '#027EB5', label: 'accessibility' },
  { route: { name: 'devices' }, icon: 'devices', bg: '#54656F', label: 'devices' },
];

/* ------------------------------------------------------------------ Vous (profil personnel) */

export const ProfileScreen: React.FC<{ onExit: () => void }> = ({ onExit }) => {
  const { t, lang, setLanguage } = useMessagesLocale();
  const { user, organization, logout, refreshUser } = useAuth();
  const nav = useNav();
  const data = useMessagesData();
  const toast = useToast();
  const { scrolled, onScroll } = useScrolled(120);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const changePhoto = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 1_500_000) {
      toast(t('actionFailed'), { tone: 'warn' });
      return;
    }
    setSavingPhoto(true);
    try {
      const current = await apiFetch<{ profile: Record<string, any> }>('/auth/profile');
      const avatarData = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('IMAGE_READ_FAILED'));
        reader.onerror = () => reject(new Error('IMAGE_READ_FAILED'));
        reader.readAsDataURL(file);
      });
      await apiFetch('/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({ ...current.profile, birthDate: current.profile.birthDate || null, gender: current.profile.gender || null, avatarData }),
      });
      await refreshUser();
      toast(lang === 'ht' ? 'Foto pwofil la mete ajou.' : 'Photo de profil mise à jour.');
    } catch {
      toast(t('actionFailed'), { tone: 'warn' });
    } finally {
      setSavingPhoto(false);
    }
  };
  const name = (user as { fullName?: string } | null)?.fullName || user?.name || user?.email || '';
  const phone = (user as { phone?: string } | null)?.phone || user?.telephone;

  return (
    <div className="shm-screen shm-screen--grouped">
      <ScreenHeader title={t('profileTitle')} grouped scrolled={scrolled} />
      <div className="shm-scroll shm-scroll--nav-pad" onScroll={onScroll} id="shm-main" tabIndex={-1}>
        <div className="shm-hero">
          <Avatar name={name} src={user?.avatarUrl} seed={user?.id} size={96} label={name} />
          <input ref={photoInputRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => void changePhoto(event)} style={{ display: 'none' }} aria-label={lang === 'ht' ? 'Chwazi yon foto pwofil' : 'Choisir une photo de profil'} />
          <button type="button" className="shm-btn shm-btn--ghost" style={{ minHeight: 36, padding: '4px 10px', fontSize: 13 }} disabled={savingPhoto} onClick={() => photoInputRef.current?.click()}>
            <Icon name="edit" size="small" />{savingPhoto ? t('loading') : lang === 'ht' ? 'Chanje foto a' : 'Modifier la photo'}
          </button>
          <h1 className="shm-t-section" style={{ margin: '8px 0 0' }}>{name}</h1>
          <p className="shm-t-secondary" style={{ margin: 0 }}>{[user?.role ? t(`role${user.role}` as StringKey) : '', organization?.name].filter(Boolean).join(' · ')}</p>
          <p className="shm-t-secondary" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}><Icon name="info" size="info" />{lang === 'ht' ? 'Ou ka chanje foto pwofil ou isit la.' : 'Vous pouvez modifier votre photo ici.'}</p>
        </div>

        <Group header={t('account')}>
          <Cell icon="account" iconBg="#128C7E" title={t('email')} value={user?.email} />
          <Cell icon="phone" iconBg="#1FA855" title={t('phoneLabel')} value={phone || t('notProvided')} />
          <Cell icon="school" iconBg="#075E54" title={t('school')} value={organization?.name} />
        </Group>

        <Group>
          <Cell icon="settings" iconBg="#54656F" title={t('settingsTitle')} chevron onClick={() => nav.push({ name: 'settings' })} />
          {settingsLinks.slice(0, 4).map((l) => <Cell key={l.label} icon={l.icon} iconBg={l.bg} title={t(l.label)} chevron onClick={() => nav.push(l.route)} />)}
        </Group>

        <Group>
          <Cell icon="members" iconBg="#0E7A6E" title={t('contactsTitle')} chevron onClick={() => nav.push({ name: 'contacts' })} />
          <Cell icon="archive" iconBg="#54656F" title={t('archivedTitle')} chevron onClick={() => { nav.setTab('chats'); window.setTimeout(() => nav.push({ name: 'archived' }), 0); }} />
          <Cell icon="search" iconBg="#027EB5" title={t('globalSearchTitle')} chevron onClick={() => nav.push({ name: 'globalSearch' })} />
          <Cell icon="favorite" iconBg="#E5A50A" title={t('starred')} chevron onClick={() => nav.push({ name: 'starredMessages' })} />
        </Group>

        <Group header={t('language')}>
          <div style={{ padding: '12px 0' }}>
            <Segmented label={t('language')} value={lang} onChange={(v) => setLanguage(v)} options={[{ id: 'fr', label: 'Français' }, { id: 'ht', label: 'Kreyòl ayisyen' }]} />
          </div>
        </Group>

        <Group>
          <Cell icon="exitApp" iconBg="#075E54" title={t('backToSchool')} chevron onClick={onExit} />
          <Cell icon="logout" iconBg="#D93A3A" title={t('logout')} danger onClick={() => setConfirmLogout(true)} />
        </Group>
        {import.meta.env.DEV && (
          <Group header="Design Lab" footer={t('designLabNote')}>
            <Cell icon="sparkle" iconBg="#7E57C2" title="Design Lab" chevron onClick={() => nav.push({ name: 'designLab' })} />
          </Group>
        )}
        <p className="shm-t-secondary" style={{ textAlign: 'center', margin: '0 0 24px' }}>School Haïti Messages · {data.realtime === 'open' ? t('realtimeOn') : t('realtimeOff')}</p>
      </div>
      <Sheet open={confirmLogout} onClose={() => setConfirmLogout(false)} title={t('logout')}
        footer={<div style={{ display: 'grid', gap: 8 }}>
          <button type="button" className="shm-btn shm-btn--primary shm-btn--block" style={{ background: 'var(--shm-danger)', color: '#fff' }} onClick={() => void logout()}>{t('logout')}</button>
          <button type="button" className="shm-btn shm-btn--ghost shm-btn--block" onClick={() => setConfirmLogout(false)}>{t('cancel')}</button>
        </div>}>
        <p className="shm-t-body" style={{ padding: '8px 20px', margin: 0 }}>{t('logoutConfirm')}</p>
      </Sheet>
    </div>
  );
};

/* ------------------------------------------------------------------ Paramètres */

export const SettingsScreen: React.FC = () => {
  const { t } = useMessagesLocale();
  const nav = useNav();
  const { user } = useAuth();
  const { scrolled, onScroll } = useScrolled(36);
  const name = (user as { fullName?: string } | null)?.fullName || user?.name || '';
  return (
    <div className="shm-screen shm-screen--grouped">
      <ScreenHeader back title={t('settingsTitle')} large={t('settingsTitle')} grouped scrolled={scrolled} />
      <div className="shm-scroll shm-scroll--nav-pad" onScroll={onScroll}>
        <Group>
          <button type="button" role="listitem" className="shm-cell" style={{ minHeight: 76 }} onClick={() => nav.setTab('you')}>
            <Avatar name={name} src={user?.avatarUrl} seed={user?.id} size={56} />
            <span className="shm-cell__body"><span className="shm-t-name" style={{ display: 'block' }}>{name}</span><span className="shm-t-secondary">{user?.email}</span></span>
            <Icon name="chevronRight" size="small" style={{ color: 'var(--shm-secondary)' }} />
          </button>
        </Group>
        <Group>{settingsLinks.map((l) => <Cell key={l.label} icon={l.icon} iconBg={l.bg} title={t(l.label)} chevron onClick={() => nav.push(l.route)} />)}</Group>
        <Group footer={t('syncDependency')}>
          <Cell icon="language" iconBg="#128C7E" title={t('language')} chevron onClick={() => nav.setTab('you')} />
          <Cell icon="help" iconBg="#54656F" title={t('help')} subtitle={t('helpBody')} />
        </Group>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ Confidentialité */

export const PrivacyScreen: React.FC = () => {
  const { t } = useMessagesLocale();
  const { user } = useAuth();
  const toast = useToast();
  const [reports, setReports] = useState<Array<{ id: string; reporterName: string; reportedName: string; reason: string; details: string; status: string; resolution?: string; appealDetails?: string; appealedAt?: string | null; createdAt: string; reviewedAt?: string | null }>>([]);
  const [myReports, setMyReports] = useState<Array<{ id: string; reportedName: string; reason: string; status: string; resolution?: string; appealDetails?: string; appealedAt?: string | null; createdAt: string }>>([]);
  const [reportFilter, setReportFilter] = useState<'OPEN' | 'REVIEWING' | 'RESOLVED' | 'DISMISSED' | 'ALL'>('OPEN');
  const [privacy, setPrivacy] = useState<{ lastSeen: string; photo: string; groups: string }>({ lastSeen: 'everyone', photo: 'everyone', groups: 'everyone' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [blockedUsers, setBlockedUsers] = useState<Array<{ userId: string; fullName: string }>>([]);
  const choices = ['everyone', 'contacts', 'nobody'] as const;
  const labels: Record<string, string> = { everyone: t('everyone'), contacts: t('contacts'), nobody: t('nobody') };
  useEffect(() => {
    let active = true;
    const requests: Promise<any>[] = [apiFetch('/me/privacy'), apiFetch('/messaging/blocks'), apiFetch('/messaging/reports/mine')];
    if (user?.role === 'DIRECTION') requests.push(apiFetch(`/messaging/moderation/reports?status=${reportFilter}`));
    Promise.all(requests).then(([privacyResult, blockResult, mineReportResult, reportResult]: any[]) => {
      if (!active) return;
      if (privacyResult?.privacy) setPrivacy(privacyResult.privacy);
      if (Array.isArray(blockResult)) setBlockedUsers(blockResult);
      if (Array.isArray(mineReportResult)) setMyReports(mineReportResult);
      if (Array.isArray(reportResult)) setReports(reportResult);
    }).catch(() => { if (active) toast(t('errorTitle'), { tone: 'warn' }); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user?.role, reportFilter]);
  const update = async (key: 'lastSeen' | 'photo' | 'groups') => {
    const current = privacy[key]; const next = choices[(choices.indexOf(current as typeof choices[number]) + 1) % choices.length];
    setSaving(key);
    try {
      const result: any = await apiFetch('/me/privacy', { method: 'PUT', body: JSON.stringify({ key, value: next }) });
      if (result?.privacy) setPrivacy(result.privacy);
    } catch { toast(t('actionFailed'), { tone: 'warn' }); }
    finally { setSaving(null); }
  };
  return (
    <div className="shm-screen shm-screen--grouped">
      <ScreenHeader back title={t('privacy')} grouped scrolled />
      <div className="shm-scroll shm-scroll--nav-pad">
        <Banner kind="info" icon="school">{t('privacyScope')}</Banner>
        <Group header={t('privacyWho')} footer={loading ? t('loading') : t('privacySynced')}>
          {(['privacyLastSeen', 'privacyPhoto', 'privacyGroups'] as const).map((label, index) => {
            const key = (['lastSeen', 'photo', 'groups'] as const)[index];
            return <Cell key={key} title={t(label)} value={loading ? t('loading') : labels[privacy[key]] || labels.everyone} trailing={saving === key ? <DependencyTag /> : undefined} onClick={() => void update(key)} />;
          })}
        </Group>
        <Group footer={t('readReceiptsOnFooter')}>
          <Cell title={t('privacyReadReceipts')} value={t('readReceiptsOn')} />
        </Group>
        <Group header="Mes signalements" footer="Les recours sont réservés à l’auteur du signalement et ne peuvent être déposés qu’une seule fois après une décision.">
          {myReports.length ? myReports.map((report) => <React.Fragment key={report.id}>
            <Cell icon="info" iconBg="#54656F" title={`${report.reason} · ${report.reportedName}`} subtitle={`État : ${report.status}${report.resolution ? ` · ${report.resolution}` : ''}`} value={new Date(report.createdAt).toLocaleDateString()} />
            {report.appealDetails ? <Cell title="Recours envoyé" subtitle={report.appealDetails} value={report.appealedAt ? new Date(report.appealedAt).toLocaleDateString() : ''} /> : ['RESOLVED', 'DISMISSED'].includes(report.status) ? <Cell title="Contester la décision" value="Déposer un recours" onClick={async () => {
              const details = window.prompt('Expliquez pourquoi vous contestez cette décision (10 à 1000 caractères).');
              if (!details) return;
              try {
                const result: any = await apiFetch(`/messaging/reports/${encodeURIComponent(report.id)}/appeal`, { method: 'POST', body: JSON.stringify({ details }) });
                setMyReports((items) => items.map((item) => item.id === report.id ? { ...item, appealDetails: result.appealDetails, appealedAt: result.appealedAt } : item));
                toast('Votre recours a été transmis à la Direction.');
              } catch { toast(t('actionFailed'), { tone: 'warn' }); }
            }} /> : null}
          </React.Fragment>) : <Cell title="Aucun signalement envoyé" value="" />}
        </Group>
        {user?.role === 'DIRECTION' && <Group header="Modération des signalements" footer="Historique limité à 100 signalements de cet établissement. Les décisions sont journalisées.">
          <div style={{ padding: '8px 12px' }}><Segmented<'OPEN' | 'REVIEWING' | 'RESOLVED' | 'DISMISSED' | 'ALL'> label="Filtrer les signalements" value={reportFilter} onChange={setReportFilter} options={[{ id: 'OPEN', label: 'Ouverts' }, { id: 'REVIEWING', label: 'En cours' }, { id: 'RESOLVED', label: 'Résolus' }, { id: 'DISMISSED', label: 'Rejetés' }, { id: 'ALL', label: 'Tous' }]} /></div>
          {reports.length ? reports.map((report) => <React.Fragment key={report.id}>
            <Cell icon="info" iconBg="#D97706" title={`${report.reason} · ${report.reportedName}`} subtitle={`${report.reporterName} · ${report.details || 'Aucun détail'} · ${report.status}`} value={report.reviewedAt ? new Date(report.reviewedAt).toLocaleDateString() : new Date(report.createdAt).toLocaleDateString()} />
            {report.resolution && <Cell title="Décision" subtitle={report.resolution} />}
            {report.appealDetails && <Cell title="Recours de l’auteur" subtitle={report.appealDetails} value={report.appealedAt ? new Date(report.appealedAt).toLocaleDateString() : ''} />}
            {['OPEN', 'REVIEWING'].includes(report.status) && <div style={{ display: 'flex', gap: 8, padding: '4px 12px 10px' }}>
              <button type="button" className="shm-btn shm-btn--tonal" onClick={async () => { try { await apiFetch(`/messaging/moderation/reports/${encodeURIComponent(report.id)}`, { method: 'PATCH', body: JSON.stringify({ status: 'REVIEWING', resolution: 'Pris en charge par la Direction.' }) }); setReports((items) => items.map((item) => item.id === report.id ? { ...item, status: 'REVIEWING', resolution: 'Pris en charge par la Direction.' } : item)); } catch { toast(t('actionFailed'), { tone: 'warn' }); } }}>Prendre en charge</button>
              <button type="button" className="shm-btn shm-btn--tonal" onClick={async () => { try { await apiFetch(`/messaging/moderation/reports/${encodeURIComponent(report.id)}`, { method: 'PATCH', body: JSON.stringify({ status: 'RESOLVED', resolution: 'Signalement résolu par la Direction.' }) }); setReports((items) => items.map((item) => item.id === report.id ? { ...item, status: 'RESOLVED', resolution: 'Signalement résolu par la Direction.' } : item)); } catch { toast(t('actionFailed'), { tone: 'warn' }); } }}>Résoudre</button>
              <button type="button" className="shm-btn shm-btn--tonal" onClick={async () => { try { await apiFetch(`/messaging/moderation/reports/${encodeURIComponent(report.id)}`, { method: 'PATCH', body: JSON.stringify({ status: 'DISMISSED', resolution: 'Signalement rejeté par la Direction.' }) }); setReports((items) => items.map((item) => item.id === report.id ? { ...item, status: 'DISMISSED', resolution: 'Signalement rejeté par la Direction.' } : item)); } catch { toast(t('actionFailed'), { tone: 'warn' }); } }}>Rejeter</button>
            </div>}
          </React.Fragment>) : <Cell title="Aucun signalement pour ce filtre" value="" />}
        </Group>}
        <Group header={t('privacyBlocked')} footer={t('blockedUsersHint')}>
          {blockedUsers.length ? blockedUsers.map((item) => (
            <Cell key={item.userId} icon="block" iconBg="#E8453C" title={item.fullName} value={t('unblock')} onClick={async () => {
              try { await apiFetch(`/messaging/blocks/${encodeURIComponent(item.userId)}`, { method: 'DELETE' }); setBlockedUsers((rows) => rows.filter((row) => row.userId !== item.userId)); }
              catch { toast(t('actionFailed'), { tone: 'warn' }); }
            }} />
          )) : <Cell title={t('noBlockedUsers')} value="" />}
        </Group>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ Sécurité */

export const SecurityScreen: React.FC = () => {
  const { t } = useMessagesLocale();
  const { user } = useAuth();
  const data = useMessagesData();
  const toast = useToast();
  const [fp, setFp] = useState<string | null>(null);
  useEffect(() => { if (user?.publicKeyE2ee) void computeFingerprint(user.publicKeyE2ee).then(setFp); }, [user?.publicKeyE2ee]);
  const ok = Boolean(user?.publicKeyE2ee) && data.hasPrivateKey !== false;
  return (
    <div className="shm-screen shm-screen--grouped">
      <ScreenHeader back title={t('security')} grouped scrolled />
      <div className="shm-scroll shm-scroll--nav-pad">
        <div className="shm-hero">
          <span className="shm-state__art" style={ok ? undefined : { background: 'color-mix(in srgb, var(--shm-warning) 16%, transparent)', color: 'var(--shm-warning)' }}><Icon name={ok ? 'shield' : 'key'} size={40} /></span>
          <h1 className="shm-t-headline" style={{ margin: 0 }}>{t('secE2ee')}</h1>
          <p className="shm-t-secondary" style={{ margin: 0, maxWidth: 360 }}>{ok ? t('secE2eeOn') : t('secE2eeOff')}</p>
        </div>
        <Group header={t('secFingerprint')} footer={t('secKeyNotice')}>
          <div className="shm-cell" role="listitem" style={{ display: 'block', padding: 16 }}>
            {fp ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 17, fontWeight: 600 }} aria-label={fp}>
                {safetyBlocks(fp).map((b, i) => <span key={i} style={{ textAlign: 'center' }}>{b}</span>)}
              </div>
            ) : <span className="shm-t-secondary">{t('keyMissingNotice')}</span>}
          </div>
          {fp && (
            <Cell icon="copy" iconBg="#128C7E" title={t('copyFingerprint')} onClick={async () => {
              try { await navigator.clipboard.writeText(fp); toast(t('fingerprintCopied')); } catch { toast(t('actionFailed'), { tone: 'warn' }); }
            }} />
          )}
        </Group>
        <Group footer={t('secManagedBySchool')}>
          <Cell icon="lock" iconBg="#075E54" title={t('secMfa')} value={user?.mfaEnabled ? t('secMfaOn') : t('secMfaOff')} />
          <Cell icon="key" iconBg="#54656F" title={t('secPassword')} subtitle={t('secManagedBySchool')} />
        </Group>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ Notifications */

export const NotificationsScreen: React.FC = () => {
  const { t } = useMessagesLocale();
  const { prefs, set } = usePrefs();
  const { user } = useAuth();
  const data = useMessagesData();
  const toast = useToast();
  const supported = pushSupported();
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported');
  const [status, setStatus] = useState<{ enabled: boolean; serverEnabled: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void getPushStatus().then((r) => setStatus({ enabled: r.enabled || (user ? localAlertsEnabled(user.id) : false), serverEnabled: r.serverEnabled }));
  }, [user]);

  /** Web Push through the existing /messaging/push endpoints and the /messaging-sw.js service worker. */
  const toggle = async (on: boolean) => {
    if (!user) return;
    setBusy(true);
    try {
      const r = on ? await enablePush(user.id) : await disablePush(user.id);
      if (typeof Notification !== 'undefined') setPerm(Notification.permission);
      if (r === 'enabled') { setStatus((s) => ({ serverEnabled: true, ...s, enabled: true })); toast(t('pushEnabled')); }
      else if (r === 'notConfigured') { setStatus({ serverEnabled: false, enabled: true }); toast(t('pushNotConfigured'), { tone: 'warn' }); }
      else if (r === 'disabled') { setStatus((s) => ({ serverEnabled: s?.serverEnabled ?? false, enabled: false })); toast(t('pushDisabled')); }
      else toast(t(r === 'denied' ? 'notifDenied' : 'notifUnsupported'), { tone: 'warn' });
    } catch (err: any) {
      toast(String(err?.message || t('actionFailed')), { tone: 'warn' });
    } finally {
      setBusy(false);
    }
  };

  const permLabel = t(perm === 'granted' ? 'notifGranted' : perm === 'denied' ? 'notifDenied' : perm === 'default' ? 'notifDefault' : 'notifUnsupported');
  return (
    <div className="shm-screen shm-screen--grouped">
      <ScreenHeader back title={t('notifications')} grouped scrolled />
      <div className="shm-scroll shm-scroll--nav-pad">
        <Group header={t('notifThisDevice')} footer={status && !status.serverEnabled ? t('pushNotConfigured') : t('pushFooter')}>
          <Cell icon={perm === 'granted' ? 'bell' : 'bellOff'} iconBg={perm === 'granted' ? '#1FA855' : '#54656F'} title={t('notifPermission')} value={permLabel} />
          <SwitchCell icon="bell" iconBg="#128C7E" title={t('pushAlerts')} subtitle={status ? (status.enabled ? t('pushOn') : t('pushOff')) : t('loading')}
            checked={Boolean(status?.enabled)} disabled={!supported || busy || !status || perm === 'denied'} onChange={(v) => void toggle(v)} />
          <Cell icon="info" iconBg="#54656F" title={t('notifUnreadServer')} value={String(data.notificationsUnread)} />
        </Group>
        <Group header={t('savedOnDevice')} footer={t('notifLocalFooter')}>
          <SwitchCell icon="chats" iconBg="#1FA855" title={t('notifMessages')} checked={prefs.notifMessages} onChange={(v) => set('notifMessages', v)} />
          <SwitchCell icon="group" iconBg="#0E7A6E" title={t('notifGroups')} checked={prefs.notifGroups} onChange={(v) => set('notifGroups', v)} />
          <SwitchCell icon="phone" iconBg="#075E54" title={t('notifCalls')} checked={prefs.notifCalls} onChange={(v) => set('notifCalls', v)} />
        </Group>
        <Group footer={t('notifPreviewHint')}>
          <SwitchCell icon="speaker" iconBg="#54656F" title={t('notifSound')} checked={prefs.notifSound} onChange={(v) => set('notifSound', v)} />
        </Group>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ Apparence et thèmes */

export const AppearanceScreen: React.FC = () => {
  const { t } = useMessagesLocale();
  const { prefs, set } = usePrefs();
  const themes: { id: ThemePref; label: StringKey; icon: IconName }[] = [
    { id: 'system', label: 'themeSystem', icon: 'devices' },
    { id: 'light', label: 'themeLight', icon: 'sun' },
    { id: 'dark', label: 'themeDark', icon: 'moon' },
    { id: 'amoled', label: 'themeAmoled', icon: 'contrast' },
  ];
  return (
    <div className="shm-screen shm-screen--grouped">
      <ScreenHeader back title={t('appearance')} grouped scrolled />
      <div className="shm-scroll shm-scroll--nav-pad">
        <Group header={t('theme')} footer={t('themeAmoledHint')}>
          <div role="radiogroup" aria-label={t('theme')} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 12, padding: 16 }}>
            {themes.map((th) => {
              const p = th.id === 'system' ? null : palettes[th.id];
              const selected = prefs.theme === th.id;
              return (
                <button key={th.id} type="button" role="radio" aria-checked={selected} onClick={() => set('theme', th.id)}
                  style={{ borderRadius: 16, padding: 8, border: selected ? '2px solid var(--shm-action)' : '1px solid var(--shm-separator)', display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'stretch' }}>
                  <span aria-hidden style={{ height: 86, borderRadius: 10, overflow: 'hidden', display: 'flex', flexDirection: 'column', gap: 6, padding: 8, background: p ? p.chatWallpaper : 'linear-gradient(90deg, #EFEAE2 50%, #0B141A 50%)' }}>
                    {p && <>
                      <span style={{ alignSelf: 'flex-start', width: '62%', height: 18, borderRadius: 9, background: p.bubbleIn }} />
                      <span style={{ alignSelf: 'flex-end', width: '54%', height: 18, borderRadius: 9, background: p.bubbleOut }} />
                      <span style={{ alignSelf: 'flex-start', width: '40%', height: 18, borderRadius: 9, background: p.bubbleIn }} />
                    </>}
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'center', fontSize: 14, fontWeight: selected ? 650 : 500 }}>
                    <Icon name={th.icon} size="status" />{t(th.label)}
                  </span>
                </button>
              );
            })}
          </div>
        </Group>
        <Group header={t('preview')} footer={t('previewNote')}>
          <div className={prefs.wallpaper === 'pattern' ? 'shm-wallpaper-pattern' : ''} style={{ padding: '12px 0', background: prefs.wallpaper === 'plain' ? 'var(--shm-wallpaper)' : undefined }} aria-hidden>
            <div className="shm-msg shm-msg--in shm-msg--tail"><div className="shm-bubble shm-bubble--in">{t('previewIn')}<span className="shm-bubble__meta">08:14</span></div></div>
            <div className="shm-msg shm-msg--out shm-msg--tail shm-msg--first"><div className="shm-bubble shm-bubble--out">{t('previewOut')}<span className="shm-bubble__meta">08:15 <Icon name="check" size="info" /></span></div></div>
          </div>
        </Group>
        <Group header={t('wallpaper')}>
          <div style={{ padding: '12px 0' }}>
            <Segmented label={t('wallpaper')} value={prefs.wallpaper} onChange={(v) => set('wallpaper', v)} options={[{ id: 'pattern', label: t('wallpaperPattern') }, { id: 'plain', label: t('wallpaperPlain') }]} />
          </div>
        </Group>
        <TextSizeGroup />
      </div>
    </div>
  );
};

const TextSizeGroup: React.FC = () => {
  const { t } = useMessagesLocale();
  const { prefs, set } = usePrefs();
  return (
    <Group header={t('textSize')} footer={`${Math.round(prefs.textScale * 100)} %`}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px' }}>
        <span aria-hidden style={{ fontSize: 13 }}>A</span>
        <input type="range" min={0.85} max={1.4} step={0.05} value={prefs.textScale} onChange={(e) => set('textScale', Number(e.target.value))} aria-label={t('textSize')} style={{ flex: 1, accentColor: 'var(--shm-action)' }} />
        <span aria-hidden style={{ fontSize: 22, fontWeight: 600 }}>A</span>
      </label>
    </Group>
  );
};

/* ------------------------------------------------------------------ Stockage */

export const StorageScreen: React.FC = () => {
  const { t } = useMessagesLocale();
  const { prefs, set, resetOrganisation } = usePrefs();
  const toast = useToast();
  const [est, setEst] = useState<{ usage?: number; quota?: number } | null>(null);
  useEffect(() => { navigator.storage?.estimate?.().then((e) => setEst(e)).catch(() => setEst({})); }, []);
  const pct = est?.usage && est?.quota ? Math.min(100, (est.usage / est.quota) * 100) : 0;
  return (
    <div className="shm-screen shm-screen--grouped">
      <ScreenHeader back title={t('storage')} grouped scrolled />
      <div className="shm-scroll shm-scroll--nav-pad">
        <Group header={t('storageUsage')} footer={t('storageUsageFooter')}>
          <div className="shm-cell" role="listitem" style={{ display: 'block', padding: 16 }}>
            {est === null ? <span className="shm-spinner" /> : est.usage == null ? <span className="shm-t-secondary">{t('storageUnknown')}</span> : (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}><span className="shm-t-name">{t('storageQuota', { used: formatBytes(est.usage), quota: formatBytes(est.quota) })}</span><span className="shm-t-secondary">{Math.max(0.1, pct).toFixed(1)} %</span></div>
                <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label={t('storageUsage')} style={{ height: 8, borderRadius: 4, background: 'color-mix(in srgb, var(--shm-text) 8%, transparent)', overflow: 'hidden' }}>
                  <span style={{ display: 'block', height: '100%', width: `${Math.max(2, pct)}%`, background: 'var(--shm-action)' }} />
                </div>
              </>
            )}
          </div>
        </Group>
        <Group>
          <SwitchCell icon="download" iconBg="#1FA855" title={t('storageAutoDownload')} checked={prefs.autoDownloadDocs} onChange={(v) => set('autoDownloadDocs', v)} />
          <SwitchCell icon="waveform" iconBg="#54656F" title={t('storageDataSaver')} subtitle={t('storageDataSaverHint')} checked={prefs.dataSaver} onChange={(v) => set('dataSaver', v)} />
        </Group>
        <Group footer={t('storageClearPrefsHint')}>
          <Cell icon="trash" iconBg="#D93A3A" title={t('storageClearPrefs')} danger onClick={() => { resetOrganisation(); toast(t('storageCleared')); }} />
        </Group>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ Accessibilité */

export const AccessibilityScreen: React.FC = () => {
  const { t } = useMessagesLocale();
  const { prefs, set } = usePrefs();
  return (
    <div className="shm-screen shm-screen--grouped">
      <ScreenHeader back title={t('accessibility')} grouped scrolled />
      <div className="shm-scroll shm-scroll--nav-pad">
        <Group footer={t('reduceMotionHint')}>
          <SwitchCell icon="motion" iconBg="#027EB5" title={t('reduceMotion')} checked={prefs.reduceMotion} onChange={(v) => set('reduceMotion', v)} />
        </Group>
        <Group footer={t('reduceTransparencyHint')}>
          <SwitchCell icon="eyeOff" iconBg="#54656F" title={t('reduceTransparency')} checked={prefs.reduceTransparency} onChange={(v) => set('reduceTransparency', v)} />
          <SwitchCell icon="contrast" iconBg="#111B21" title={t('increaseContrast')} checked={prefs.increaseContrast} onChange={(v) => set('increaseContrast', v)} />
        </Group>
        <TextSizeGroup />
        <Group header={t('screenReader')} footer={t('screenReaderTip')}>
          <Cell icon="accessibility" iconBg="#027EB5" title="VoiceOver · TalkBack" subtitle={t('keyboardTip')} />
        </Group>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ Appareils */

function describeDevice(): { name: string; icon: IconName } {
  const ua = navigator.userAgent;
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '';
  const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '';
  return { name: [br, os].filter(Boolean).join(' · ') || 'Navigateur', icon: /iPhone|Android/.test(ua) ? 'phone' : 'devices' };
}

interface MessageDeviceSession {
  id: string;
  userAgent: string;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export const DevicesScreen: React.FC = () => {
  const { t } = useMessagesLocale();
  const toast = useToast();
  const d = describeDevice();
  const [sessions, setSessions] = useState<MessageDeviceSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<MessageDeviceSession | null>(null);

  const loadSessions = async () => {
    setLoading(true);
    setError(false);
    try {
      const result = await apiFetch<{ items: MessageDeviceSession[] }>('/auth/sessions');
      setSessions(Array.isArray(result.items) ? result.items : []);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadSessions(); }, []);

  const revoke = async () => {
    if (!confirm) return;
    const target = confirm;
    setRevoking(target.id);
    try {
      await apiFetch(`/auth/sessions/${encodeURIComponent(target.id)}`, { method: 'DELETE' });
      setSessions((items) => items.filter((item) => item.id !== target.id));
      setConfirm(null);
      toast(t('devicesDisconnected'));
    } catch (err: any) {
      toast(String(err?.message || t('devicesDisconnectFailed')), { tone: 'warn' });
    } finally {
      setRevoking(null);
    }
  };

  const dateLabel = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
  };

  const current = sessions.find((session) => session.isCurrent);
  const others = sessions.filter((session) => !session.isCurrent);

  return (
    <div className="shm-screen shm-screen--grouped">
      <ScreenHeader back title={t('devices')} grouped scrolled />
      <div className="shm-scroll shm-scroll--nav-pad">
        <div className="shm-hero">
          <span className="shm-state__art"><Icon name="devices" size={40} /></span>
          <p className="shm-t-secondary" style={{ margin: 0, maxWidth: 360 }}>{t('devicesIntro')}</p>
        </div>
        <Group header={t('devicesThis')}>
          {loading ? <StateView kind="loading" compact /> : error ? (
            <StateView kind="error" compact title={t('errorTitle')} body={t('errorBody')} action={{ label: t('retry'), onClick: () => void loadSessions() }} />
          ) : current ? (
            <Cell icon={d.icon} iconBg="#128C7E" title={current.userAgent || d.name}
              subtitle={`${t('devicesActiveNow')} · ${dateLabel(current.createdAt)}`} value={t('devicesThisDevice')} />
          ) : (
            <Cell icon={d.icon} iconBg="#128C7E" title={d.name} subtitle={t('devicesActiveNow')} />
          )}
        </Group>
        <Group header={t('devicesOthers')}>
          {loading ? <StateView kind="loading" compact /> : error ? (
            <Cell icon="refresh" title={t('retry')} onClick={() => void loadSessions()} />
          ) : !others.length ? (
            <StateView kind="empty" compact icon="devices" title={t('devicesNoOther')} />
          ) : others.map((session) => (
            <Cell key={session.id} icon="devices" iconBg="#54656F"
              title={session.userAgent || 'Appareil'}
              subtitle={t('devicesConnectedOn', { date: dateLabel(session.createdAt) })}
              trailing={<span className="shm-t-caption" style={{ color: 'var(--shm-danger)' }}>{t('devicesDisconnect')}</span>}
              onClick={() => setConfirm(session)} />
          ))}
        </Group>
      </div>
      <Sheet open={Boolean(confirm)} onClose={() => setConfirm(null)} title={t('devicesDisconnectTitle')}
        footer={<div style={{ display: 'grid', gap: 8 }}>
          <button type="button" className="shm-btn shm-btn--danger shm-btn--block" disabled={Boolean(revoking)} onClick={() => void revoke()}>
            {revoking ? <span className="shm-spinner" /> : t('devicesDisconnect')}
          </button>
          <button type="button" className="shm-btn shm-btn--ghost shm-btn--block" onClick={() => setConfirm(null)}>{t('cancel')}</button>
        </div>}>
        <p className="shm-t-body" style={{ padding: '8px 16px', margin: 0 }}>
          {t('devicesDisconnectBody')}
        </p>
      </Sheet>
    </div>
  );
};
