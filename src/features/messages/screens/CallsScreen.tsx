import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import { useCall } from '../../../components/CallModal';
import { useGroupCall } from '../components/groupCall';
import { Icon } from '../icons/Icon';
import { Avatar, Banner, Cell, FilterChips, Group, IconButton, ScreenHeader, StateView, useScrolled } from '../components/primitives';
import { useToast } from '../components/overlays';
import { useMessagesData } from '../hooks/useMessagesData';
import { useNav } from '../hooks/useNavigation';
import { usePrefs } from '../hooks/usePrefs';
import { useMessagesLocale } from '../i18n/strings';
import { formatDuration, type CallLogEntry } from '../lib/callLog';
import { formatListTime } from '../lib/format';

/** Historique des appels — real events captured on this device; server history is a dependency. */
export const CallsScreen: React.FC = () => {
  const { t, lang } = useMessagesLocale();
  const { user } = useAuth();
  const nav = useNav();
  const toast = useToast();
  const data = useMessagesData();
  const { startCall, signalingState } = useCall();
  const groupCall = useGroupCall();
  const { scrolled, onScroll } = useScrolled(36);
  const [log, setLog] = useState<CallLogEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState(false);
  const [filter, setFilter] = useState<'all' | 'missed'>('all');
  const loadHistory = async () => {
    setHistoryLoading(true);
    setHistoryError(false);
    try {
      const result = await apiFetch<{ items: CallLogEntry[] }>('/calls');
      setLog(Array.isArray(result.items) ? result.items : []);
    } catch {
      setHistoryError(true);
    } finally {
      setHistoryLoading(false);
    }
  };
  useEffect(() => { if (user) void loadHistory(); }, [user?.id]);
  const rows = useMemo(() => (filter === 'missed' ? log.filter((e) => e.outcome === 'missed') : log), [log, filter]);
  const { prefs } = usePrefs();
  const direct = data.conversations.filter((c) => !c.isGroup && c.peer);
  const favs = direct.filter((c) => prefs.favorites.includes(c.id));
  const favorites = (favs.length ? favs : direct).slice(0, 8);
  const favLabel = favs.length ? t('favoritesCalls') : t('recentContacts');

  const place = (peerId: string | null, name: string, video: boolean) => {
    if (!peerId) return;
    if (signalingState !== 'open') { toast(t('signalingOffline'), { tone: 'warn' }); return; }
    void startCall(peerId, name, video ? 'VIDEO' : 'AUDIO');
  };

  const redial = (entry: CallLogEntry) => {
    if (entry.isGroup && entry.conversationId) {
      groupCall.start(entry.conversationId, entry.type);
      return;
    }
    place(entry.peerId, entry.peerName, entry.type === 'VIDEO');
  };

  const outcomeLabel = (e: CallLogEntry) => {
    const dir = e.direction === 'in' ? t('callIncoming') : t('callOutgoing');
    if (e.outcome === 'answered') return `${dir} · ${formatDuration(e.durationSec)}`;
    return `${dir} · ${t(`callOutcome_${e.outcome}` as 'callOutcome_missed')}`;
  };

  return (
    <div className="shm-screen">
      <ScreenHeader title={t('callsTitle')} large={t('callsTitle')} scrolled={scrolled}
        actions={<IconButton icon="addParticipant" label={t('startCall')} variant="filled" onClick={() => nav.push({ name: 'contacts' })} />} />
      <div className="shm-scroll shm-scroll--nav-pad" onScroll={onScroll} id="shm-main" tabIndex={-1}>
        {signalingState !== 'open' && <Banner kind={data.online ? 'info' : 'offline'} icon={data.online ? 'reconnect' : 'wifiOff'}>{t('signalingOffline')}</Banner>}

        {favorites.length > 0 && (
          <>
            <h2 className="shm-t-headline" style={{ margin: 0, padding: '12px 16px 8px' }}>{favLabel}</h2>
            <div className="shm-status-strip" role="list" aria-label={favLabel}>
              {favorites.map((c) => (
                <button key={c.id} type="button" role="listitem" className="shm-status-item shm-pressable" onClick={() => place(c.peer!.id, c.peer!.fullName, false)} aria-label={`${t('callAudio')} ${c.title}`}>
                  <Avatar name={c.title} src={c.peer?.avatarUrl} seed={c.peer?.id} size={56} />
                  <span className="shm-t-time shm-truncate" style={{ maxWidth: 64, color: 'var(--shm-text)' }}>{c.title.split(' ')[0]}</span>
                </button>
              ))}
            </div>
          </>
        )}

        <div style={{ display: 'flex', alignItems: 'center', paddingRight: 8 }}>
          <h2 className="shm-t-headline" style={{ margin: 0, padding: '12px 16px 0', flex: 1 }}>{t('callsHistory')}</h2>
          <button type="button" className="shm-btn shm-btn--ghost" style={{ height: 36, padding: '0 8px', marginTop: 12 }} onClick={() => void loadHistory()} disabled={historyLoading}>{t('refresh')}</button>
        </div>
        <FilterChips chips={[{ id: 'all', label: t('filterAll') }, { id: 'missed', label: t('callMissedFilter') }]} value={filter} onChange={(v) => setFilter(v as 'all' | 'missed')} label={t('callsHistory')} />
        {historyLoading ? <StateView kind="loading" compact /> : historyError ? (
          <StateView kind="error" compact title={t('errorTitle')} body={t('errorBody')} action={{ label: t('retry'), onClick: () => void loadHistory() }} />
        ) : !rows.length ? (
          <StateView kind="empty" icon="calls" compact title={t('callsEmpty')} body={t('callsEmptyBody')} action={{ label: t('startCall'), onClick: () => nav.push({ name: 'contacts' }) }} />
        ) : (
          <div role="list">
            {rows.map((e) => {
              const missed = e.outcome === 'missed' || e.outcome === 'failed';
              return (
                <div key={e.id} role="listitem" className="shm-row shm-row--plain" style={{ minHeight: 68 }}>
                  <Avatar name={e.peerName} seed={e.peerId || e.peerName} size={44} group={Boolean(e.isGroup)} />
                  <span className="shm-row__body">
                    <span className="shm-t-name shm-truncate" style={{ color: missed ? 'var(--shm-danger)' : undefined }}>{e.peerName}</span>
                    <span className="shm-t-secondary" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Icon name={missed ? 'phoneMissed' : e.direction === 'in' ? 'phoneIncoming' : 'phoneOutgoing'} size="status" style={{ color: missed ? 'var(--shm-danger)' : 'var(--shm-action-text)' }} />
                      {outcomeLabel(e)}
                    </span>
                  </span>
                  <span className="shm-t-time">{formatListTime(e.at, lang)}</span>
                  <IconButton icon={e.type === 'VIDEO' ? 'videoCall' : 'phone'} variant="accent" label={`${e.type === 'VIDEO' ? t('callVideo') : t('callAudio')} ${e.peerName}`} onClick={() => redial(e)} disabled={!e.isGroup && !e.peerId} />
                </div>
              );
            })}
          </div>
        )}
        <Group footer={t('callsHistoryDependency')}>
          <Cell icon="lock" iconBg="#075E54" title={t('e2eeCall')} />
        </Group>
      </div>
    </div>
  );
};
