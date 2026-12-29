import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import { useCall } from '../../../components/CallModal';
import { Icon } from '../icons/Icon';
import { Avatar, Banner, Cell, Group, IconButton, RowSkeleton, ScreenHeader, SearchField, StateView, useScrolled } from '../components/primitives';
import { useToast } from '../components/overlays';
import { useMessagesData, type Member } from '../hooks/useMessagesData';
import { useNav } from '../hooks/useNavigation';
import { useMessagesLocale, type StringKey } from '../i18n/strings';

export interface Person { id: string; fullName: string; role: string | null; avatarUrl?: string | null; publicKeyE2ee?: string | null }

/** Directory of the user's own establishment (GET /users/search — same organisation, max 30, self excluded). */
export function usePeopleSearch(query: string) {
  const [people, setPeople] = useState<Person[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error' | 'forbidden'>('loading');
  const seq = useRef(0);
  useEffect(() => {
    const id = ++seq.current;
    setState('loading');
    const h = window.setTimeout(async () => {
      try {
        const res = await apiFetch<Person[]>(`/users/search?q=${encodeURIComponent(query.trim())}`);
        if (id !== seq.current) return;
        setPeople(Array.isArray(res) ? res : []);
        setState('ready');
      } catch (err: any) {
        if (id !== seq.current) return;
        setState(/autoris|interdit|réservé/i.test(String(err?.message)) ? 'forbidden' : 'error');
      }
    }, query ? 250 : 0);
    return () => window.clearTimeout(h);
  }, [query]);
  return { people, state, retry: () => setPeople((p) => [...p]) };
}

const roleOrder = ['DIRECTION', 'PROFESSEUR', 'PARENT', 'ELEVE'];

export const PersonRow: React.FC<{ p: Person | Member; onClick: () => void; trailing?: React.ReactNode; busy?: boolean }> = ({ p, onClick, trailing, busy }) => {
  const { t } = useMessagesLocale();
  const role = p.role ? t(`role${p.role}` as StringKey) : '';
  return (
    <div className="shm-row shm-row--plain" role="listitem" style={{ minHeight: 64, padding: 0 }}>
      <button type="button" onClick={onClick} disabled={busy} aria-label={`${p.fullName}, ${role}`} style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0, padding: '8px 0 8px 16px', textAlign: 'left', alignSelf: 'stretch' }}>
        <Avatar name={p.fullName} src={p.avatarUrl} seed={p.id} size={44} />
        <span className="shm-row__body" style={{ alignSelf: 'stretch' }}>
          <span className="shm-t-name shm-truncate">{p.fullName}</span>
          <span className="shm-t-secondary shm-truncate" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {role}
            {!p.publicKeyE2ee && <><span aria-hidden>·</span><Icon name="unlock" size="info" />{t('noKey')}</>}
          </span>
        </span>
      </button>
      <span style={{ paddingRight: 8, display: 'flex' }}>{busy ? <span className="shm-spinner" style={{ margin: 11 }} /> : trailing}</span>
    </div>
  );
};

function groupByRole(people: Person[]) {
  const map = new Map<string, Person[]>();
  for (const p of people) {
    const k = p.role || 'OTHER';
    map.set(k, [...(map.get(k) || []), p]);
  }
  return [...map.entries()].sort((a, b) => roleOrder.indexOf(a[0]) - roleOrder.indexOf(b[0]));
}

/* ------------------------------------------------------------------ Nouvelle discussion */

export const NewChatScreen: React.FC = () => {
  const { organization } = useAuth();
  const { t } = useMessagesLocale();
  const nav = useNav();
  const data = useMessagesData();
  const toast = useToast();
  const [q, setQ] = useState('');
  const { people, state } = usePeopleSearch(q);
  const [opening, setOpening] = useState<string | null>(null);
  const isDirection = data.me?.role === 'DIRECTION';

  const start = async (p: Person) => {
    setOpening(p.id);
    try {
      const conv = await data.openDirect(p.id);
      nav.pop();
      window.setTimeout(() => nav.open({ name: 'conversation', id: conv.id }), 0);
    } catch (err: any) {
      toast(String(err?.message || t('errorTitle')), { tone: 'warn' });
    } finally {
      setOpening(null);
    }
  };

  return (
    <div className="shm-screen shm-screen--grouped">
      <ScreenHeader title={t('newChatTitle')} back grouped scrolled />
      <div className="shm-scroll" style={{ paddingBottom: 32 }}>
        <div style={{ padding: '8px 0 12px' }}><SearchField value={q} onChange={setQ} placeholder={t('searchPeople')} autoFocus /></div>
        <Group>
          <Cell icon="newGroup" title={t('newGroup')} subtitle={t('groupDependency')} onClick={() => toast(t('groupDependency'), { tone: 'warn' })} trailing={<span className="shm-dependency-tag">{t('dependencyTag')}</span>} />
          <Cell icon="community" iconBg="#075E54" title={t('newCommunity')} subtitle={isDirection ? t('groupDependency') : t('communityCreateDirectionOnly')} onClick={() => toast(isDirection ? t('groupDependency') : t('communityCreateDirectionOnly'), { tone: 'warn' })} trailing={<span className="shm-dependency-tag">{t('dependencyTag')}</span>} />
          <Cell icon="members" iconBg="#54656F" title={t('contactsTitle')} chevron onClick={() => nav.push({ name: 'contacts' })} />
        </Group>
        <h2 className="shm-group__header shm-t-caption" style={{ margin: 0 }}>{t('membersOfSchool', { school: organization?.name || 'School Haïti' })}</h2>
        <div className="shm-group" role="list">
          {state === 'loading' && <RowSkeleton count={5} />}
          {state === 'error' && <StateView kind={data.online ? 'error' : 'offline'} compact />}
          {state === 'forbidden' && <StateView kind="forbidden" compact />}
          {state === 'ready' && !people.length && <StateView kind="noResults" compact title={t('noPeople')} body={t('noPeopleBody')} />}
          {state === 'ready' && people.map((p) => (
            <PersonRow key={p.id} p={p} onClick={() => void start(p)} busy={opening === p.id} trailing={<Icon name="chevronRight" size="small" style={{ color: 'var(--shm-secondary)', margin: 12 }} />} />
          ))}
        </div>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ Contacts */

export const ContactsScreen: React.FC = () => {
  const { t } = useMessagesLocale();
  const nav = useNav();
  const data = useMessagesData();
  const toast = useToast();
  const { startCall, signalingState } = useCall();
  const [q, setQ] = useState('');
  const { people, state } = usePeopleSearch(q);
  const { scrolled, onScroll } = useScrolled();
  const grouped = useMemo(() => groupByRole(people), [people]);

  const message = async (p: Person) => {
    try {
      const conv = await data.openDirect(p.id);
      nav.open({ name: 'conversation', id: conv.id });
    } catch (err: any) { toast(String(err?.message || t('errorTitle')), { tone: 'warn' }); }
  };
  const call = (p: Person, video: boolean) => {
    if (signalingState !== 'open') { toast(t('signalingOffline'), { tone: 'warn' }); return; }
    void startCall(p.id, p.fullName, video ? 'VIDEO' : 'AUDIO');
  };

  return (
    <div className="shm-screen shm-screen--grouped">
      <ScreenHeader title={t('contactsTitle')} large={t('contactsTitle')} back grouped scrolled={scrolled} />
      <div className="shm-scroll shm-scroll--nav-pad" onScroll={onScroll}>
        <div style={{ padding: '4px 0 8px' }}><SearchField value={q} onChange={setQ} placeholder={t('searchPeople')} /></div>
        <p className="shm-t-secondary" style={{ padding: '0 32px 8px', margin: 0 }}>{t('contactsIntro')}</p>
        {signalingState !== 'open' && <Banner kind="info" icon="reconnect">{t('signalingOffline')}</Banner>}
        {state === 'loading' && <div className="shm-group"><RowSkeleton count={6} /></div>}
        {state === 'error' && <StateView kind={data.online ? 'error' : 'offline'} />}
        {state === 'forbidden' && <StateView kind="forbidden" />}
        {state === 'ready' && !people.length && <StateView kind="noResults" title={t('noPeople')} body={t('noPeopleBody')} />}
        {state === 'ready' && grouped.map(([role, list]) => (
          <section key={role}>
            <h2 className="shm-group__header shm-t-caption" style={{ margin: 0 }}>{role === 'OTHER' ? '—' : t(`role${role}` as StringKey)}</h2>
            <div className="shm-group" role="list">
              {list.map((p) => (
                <PersonRow key={p.id} p={p} onClick={() => void message(p)} trailing={
                  <>
                    <IconButton icon="phone" label={`${t('callAudio')} ${p.fullName}`} variant="accent" onClick={() => call(p, false)} iconSize={20} />
                    <IconButton icon="videoCall" label={`${t('callVideo')} ${p.fullName}`} variant="accent" onClick={() => call(p, true)} iconSize={20} />
                  </>
                } />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
};
