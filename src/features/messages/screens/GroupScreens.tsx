import React, { useMemo, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { Icon } from '../icons/Icon';
import { Avatar, Banner, Cell, Group, RowSkeleton, ScreenHeader, SearchField, Sheet, StateView } from '../components/primitives';
import { useToast } from '../components/overlays';
import { PersonRow, usePeopleSearch, type Person } from './PeopleScreens';
import { useMessagesData, type Member } from '../hooks/useMessagesData';
import { useNav } from '../hooks/useNavigation';
import { useMessagesLocale } from '../i18n/strings';

const errText = (err: unknown, fallback: string) => String((err as { message?: string })?.message || fallback);

const CheckMark: React.FC<{ on: boolean; disabled?: boolean }> = ({ on, disabled }) => (
  <span aria-hidden className={`shm-check${on ? ' shm-check--on' : ''}`} style={{ margin: 12, opacity: disabled ? 0.4 : 1 }}>
    {on && <Icon name="check" size="status" />}
  </span>
);

/* ------------------------------------------------------------------ Member picker (shared) */

const MemberPicker: React.FC<{
  selected: Person[];
  onToggle: (p: Person) => void;
  excludeIds?: string[];
}> = ({ selected, onToggle, excludeIds = [] }) => {
  const { t } = useMessagesLocale();
  const { organization } = useAuth();
  const data = useMessagesData();
  const [q, setQ] = useState('');
  const { people, state } = usePeopleSearch(q);
  const list = people.filter((p) => !excludeIds.includes(p.id));
  return (
    <>
      <div style={{ padding: '8px 0 8px' }}><SearchField value={q} onChange={setQ} placeholder={t('searchPeople')} autoFocus /></div>
      {selected.length > 0 && (
        <div className="shm-picked" role="list" aria-label={t('selected', { n: selected.length })}>
          {selected.map((p) => (
            <button key={p.id} type="button" role="listitem" className="shm-picked__item shm-pressable" onClick={() => onToggle(p)} aria-label={`${t('removeFromSelection')} ${p.fullName}`}>
              <span style={{ position: 'relative' }}>
                <Avatar name={p.fullName} src={p.avatarUrl} seed={p.id} size={52} />
                <span className="shm-picked__x"><Icon name="close" size={12} /></span>
              </span>
              <span className="shm-t-caption shm-truncate" style={{ maxWidth: 64 }}>{p.fullName.split(' ')[0]}</span>
            </button>
          ))}
        </div>
      )}
      <h2 className="shm-group__header shm-t-caption" style={{ margin: 0 }}>{t('membersOfSchool', { school: organization?.name || 'School Haïti' })}</h2>
      <div className="shm-group" role="list">
        {state === 'loading' && <RowSkeleton count={5} />}
        {state === 'error' && <StateView kind={data.online ? 'error' : 'offline'} compact />}
        {state === 'forbidden' && <StateView kind="forbidden" compact />}
        {state === 'ready' && !list.length && <StateView kind="noResults" compact title={t('noPeople')} body={t('noPeopleBody')} />}
        {state === 'ready' && list.map((p) => {
          const on = selected.some((s) => s.id === p.id);
          const noKey = !p.publicKeyE2ee;
          return (
            <PersonRow key={p.id} p={p} onClick={() => (noKey ? undefined : onToggle(p))} trailing={<CheckMark on={on} disabled={noKey} />} />
          );
        })}
      </div>
      <p className="shm-t-secondary" style={{ padding: '8px 32px 24px', margin: 0 }}>{t('groupKeyRule')}</p>
    </>
  );
};

/* ------------------------------------------------------------------ Nouveau groupe (2 étapes) */

export const NewGroupScreen: React.FC = () => {
  const { t } = useMessagesLocale();
  const nav = useNav();
  const data = useMessagesData();
  const toast = useToast();
  const [step, setStep] = useState<1 | 2>(1);
  const [selected, setSelected] = useState<Person[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const toggle = (p: Person) => setSelected((s) => (s.some((x) => x.id === p.id) ? s.filter((x) => x.id !== p.id) : [...s, p]));
  const enough = selected.length >= 2;
  const validName = name.trim().length >= 2 && name.trim().length <= 80;

  const create = async () => {
    setBusy(true);
    try {
      const conv = await data.createGroup(name.trim(), description.trim(), selected.map((p) => p.id));
      nav.popToRoot();
      window.setTimeout(() => nav.open({ name: 'conversation', id: conv.id }), 0);
      toast(t('groupCreated'));
    } catch (err) {
      toast(errText(err, t('actionFailed')), { tone: 'warn' });
    } finally { setBusy(false); }
  };

  if (step === 1) {
    return (
      <div className="shm-screen shm-screen--grouped">
        <ScreenHeader back grouped scrolled title={t('newGroup')} subtitle={t('groupPickHint', { n: selected.length })}
          actions={<button type="button" className="shm-btn shm-btn--ghost" style={{ height: 44, padding: '0 12px' }} disabled={!enough} onClick={() => setStep(2)}>{t('next')}</button>} />
        <div className="shm-scroll" style={{ paddingBottom: 32 }}>
          <MemberPicker selected={selected} onToggle={toggle} />
        </div>
      </div>
    );
  }
  return (
    <div className="shm-screen shm-screen--grouped">
      <ScreenHeader back={() => setStep(1)} grouped scrolled title={t('newGroup')}
        actions={<button type="button" className="shm-btn shm-btn--primary" style={{ height: 36, padding: '0 14px' }} disabled={!validName || busy} onClick={() => void create()}>{busy ? <span className="shm-spinner" /> : t('create')}</button>} />
      <div className="shm-scroll" style={{ paddingBottom: 32 }}>
        <div className="shm-hero">
          <Avatar name={name || t('newGroup')} seed={name || 'g'} size={96} group />
        </div>
        <Group header={t('groupName')} footer={t('groupNameRule')}>
          <label className="shm-field">
            <span className="shm-visually-hidden">{t('groupName')}</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={t('groupNamePlaceholder')} autoFocus />
            <span className="shm-t-caption">{80 - name.length}</span>
          </label>
        </Group>
        <Group header={t('description')}>
          <label className="shm-field">
            <span className="shm-visually-hidden">{t('description')}</span>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={240} rows={3} placeholder={t('groupDescriptionPlaceholder')} />
          </label>
        </Group>
        <Group header={t('members', { n: selected.length + 1 })}>
          {selected.map((p) => <PersonRow key={p.id} p={p} onClick={() => {}} />)}
        </Group>
        <p className="shm-t-secondary" style={{ padding: '0 32px', margin: 0, display: 'flex', gap: 6 }}><Icon name="lock" size="info" />{t('groupE2eeNote')}</p>
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ Ajouter / inviter des membres */

export const AddMembersScreen: React.FC<{ id: string; mode: 'add' | 'invite' }> = ({ id, mode }) => {
  const { t } = useMessagesLocale();
  const nav = useNav();
  const data = useMessagesData();
  const toast = useToast();
  const conv = data.conversations.find((c) => c.id === id);
  const [selected, setSelected] = useState<Person[]>([]);
  const [busy, setBusy] = useState(false);
  if (!conv) return <div className="shm-screen"><ScreenHeader back scrolled title={t('addMembers')} /><StateView kind={data.state === 'ready' ? 'forbidden' : 'loading'} /></div>;
  if (!conv.isAdmin) return <div className="shm-screen"><ScreenHeader back scrolled title={t('addMembers')} /><StateView kind="forbidden" body={t('adminsOnlyAction')} /></div>;
  const toggle = (p: Person) => setSelected((s) => (s.some((x) => x.id === p.id) ? s.filter((x) => x.id !== p.id) : [...s, p]));
  const submit = async () => {
    setBusy(true);
    try {
      const ids = selected.map((p) => p.id);
      if (mode === 'add') {
        const r = await data.addMembers(conv.id, ids);
        toast(t('membersAdded', { n: r.added }) + (r.skipped ? ' · ' + t('membersSkipped', { n: r.skipped }) : ''));
      } else {
        const r = await data.inviteMembers(conv.id, ids);
        toast(t('invitationsSent', { n: r.invited }) + (r.skipped ? ' · ' + t('membersSkipped', { n: r.skipped }) : ''));
      }
      nav.pop();
    } catch (err) {
      toast(errText(err, t('actionFailed')), { tone: 'warn' });
    } finally { setBusy(false); }
  };
  return (
    <div className="shm-screen shm-screen--grouped">
      <ScreenHeader back grouped scrolled title={mode === 'add' ? t('addMembers') : t('inviteMembers')} subtitle={conv.title}
        actions={<button type="button" className="shm-btn shm-btn--primary" style={{ height: 36, padding: '0 14px' }} disabled={!selected.length || busy} onClick={() => void submit()}>{busy ? <span className="shm-spinner" /> : mode === 'add' ? t('add') : t('invite')}</button>} />
      <div className="shm-scroll" style={{ paddingBottom: 32 }}>
        {mode === 'invite' && <Banner kind="info" icon="invite">{t('inviteExplain')}</Banner>}
        <MemberPicker selected={selected} onToggle={toggle} excludeIds={conv.members.map((m) => m.id)} />
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ Invitations reçues */

export const InvitationsScreen: React.FC = () => {
  const { t } = useMessagesLocale();
  const data = useMessagesData();
  const toast = useToast();
  const nav = useNav();
  const [busy, setBusy] = useState<string | null>(null);
  const respond = async (id: string, decision: 'ACCEPT' | 'DECLINE', conversationId: string) => {
    setBusy(id);
    try {
      await data.respondInvitation(id, decision);
      toast(decision === 'ACCEPT' ? t('invitationAccepted') : t('invitationDeclined'));
      if (decision === 'ACCEPT') window.setTimeout(() => nav.open({ name: 'conversation', id: conversationId }), 0);
    } catch (err) { toast(errText(err, t('actionFailed')), { tone: 'warn' }); } finally { setBusy(null); }
  };
  return (
    <div className="shm-screen shm-screen--grouped">
      <ScreenHeader back grouped scrolled title={t('invitationsTitle')} />
      <div className="shm-scroll shm-scroll--nav-pad">
        {!data.online && <Banner kind="offline">{t('offlineBanner')}</Banner>}
        {!data.invitations.length ? <StateView kind="empty" icon="invite" title={t('invitationsEmpty')} body={t('invitationsHint')} /> : (
          <div className="shm-group" role="list">
            {data.invitations.map((inv) => (
              <div key={inv.id} role="listitem" className="shm-invite">
                <Avatar name={String(inv.groupName || '')} seed={inv.conversationId} size={48} group />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="shm-t-name shm-truncate">{String(inv.groupName || t('groupsTitle'))}</div>
                  <div className="shm-t-secondary">{t('invitedBy', { name: String(inv.inviterName || '') })}</div>
                  {inv.groupDescription ? <div className="shm-t-secondary shm-truncate">{String(inv.groupDescription)}</div> : null}
                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <button type="button" className="shm-btn shm-btn--primary" disabled={busy === inv.id} onClick={() => void respond(inv.id, 'ACCEPT', inv.conversationId)}>{t('accept')}</button>
                    <button type="button" className="shm-btn shm-btn--ghost" disabled={busy === inv.id} onClick={() => void respond(inv.id, 'DECLINE', inv.conversationId)}>{t('decline')}</button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/* ------------------------------------------------------------------ Gestion d'un groupe */

export const GroupManageScreen: React.FC<{ id: string }> = ({ id }) => {
  const { t } = useMessagesLocale();
  const data = useMessagesData();
  const toast = useToast();
  const nav = useNav();
  const conv = data.conversations.find((c) => c.id === id);
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [member, setMember] = useState<Member | null>(null);
  const [confirm, setConfirm] = useState<null | { kind: 'leave' | 'remove' | 'transfer' | 'delete'; m?: Member }>(null);
  const [busy, setBusy] = useState(false);
  const myId = data.me?.id || '';

  const sorted = useMemo(() => {
    if (!conv) return [];
    const rank = (m: Member) => (m.id === conv.createdBy ? 0 : m.conversationRole === 'ADMIN' ? 1 : 2);
    return [...conv.members].sort((a, b) => rank(a) - rank(b) || a.fullName.localeCompare(b.fullName, 'fr'));
  }, [conv]);

  if (!conv) return <div className="shm-screen shm-screen--grouped"><ScreenHeader back title={t('manageGroup')} grouped scrolled /><StateView kind={data.state === 'ready' ? 'forbidden' : 'loading'} /></div>;

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); toast(ok); return true; } catch (err) { toast(errText(err, t('actionFailed')), { tone: 'warn' }); return false; } finally { setBusy(false); }
  };
  const roleLabel = (m: Member) => (m.id === conv.createdBy ? t('groupOwner') : m.conversationRole === 'ADMIN' ? t('groupAdmin') : '');

  return (
    <div className="shm-screen shm-screen--grouped">
      <ScreenHeader back title={t('manageGroup')} grouped scrolled />
      <div className="shm-scroll shm-scroll--nav-pad">
        <div className="shm-hero">
          <Avatar name={conv.title} seed={conv.id} size={96} group />
          <h1 className="shm-t-section" style={{ margin: '8px 0 0' }}>{conv.title}</h1>
          <p className="shm-t-secondary" style={{ margin: 0 }}>{t('groupMembersCount', { n: conv.members.length })}</p>
          {conv.isAdmin && <button type="button" className="shm-link" onClick={() => { setName(conv.name || ''); setDescription(conv.description || ''); setEdit(true); }}>{t('editGroup')}</button>}
        </div>
        {!conv.isAdmin && <Banner kind="info" icon="admin">{t('adminsOnlyAction')}</Banner>}
        <Group header={t('description')}>
          <Cell icon="description" iconBg="#54656F" title={conv.description || t('groupDescriptionEmpty')} onClick={conv.isAdmin ? () => { setName(conv.name || ''); setDescription(conv.description || ''); setEdit(true); } : undefined} chevron={conv.isAdmin} />
        </Group>
        <Group header={t('groupPermissions')} footer={t('groupRolesFooter')}>
          <Cell icon="edit" iconBg="#128C7E" title={t('editInfo')} value={t('adminsOnly')} />
          <Cell icon="addParticipant" iconBg="#128C7E" title={t('addMembers')} value={t('adminsOnly')} />
          <Cell icon="send" iconBg="#128C7E" title={t('sendMessages')} value={t('allMembers')} />
        </Group>
        <Group header={t('members', { n: conv.members.length })}>
          {conv.isAdmin && <Cell icon="addParticipant" title={t('addMembers')} onClick={() => nav.push({ name: 'addMembers', id: conv.id, mode: 'add' })} chevron />}
          {conv.isAdmin && <Cell icon="invite" iconBg="#0E7A6E" title={t('inviteMembers')} subtitle={t('inviteExplainShort')} onClick={() => nav.push({ name: 'addMembers', id: conv.id, mode: 'invite' })} chevron />}
          {sorted.map((m) => (
            <PersonRow key={m.id} p={m} onClick={() => (m.id === myId ? undefined : setMember(m))}
              trailing={<span className="shm-t-caption" style={{ padding: '0 12px', color: 'var(--shm-action-text)' }}>{m.id === myId ? t('you') : roleLabel(m)}</span>} />
          ))}
        </Group>
        <Group>
          {conv.isOwner
            ? <Cell icon="leave" title={t('leaveGroup')} subtitle={t('ownerMustTransfer')} danger onClick={() => toast(t('ownerMustTransfer'), { tone: 'warn' })} />
            : <Cell icon="leave" title={t('leaveGroup')} danger onClick={() => setConfirm({ kind: 'leave' })} />}
          <Cell icon="trash" title={t('deleteChatForMe')} danger onClick={() => setConfirm({ kind: 'delete' })} />
        </Group>
      </div>

      <Sheet open={edit} onClose={() => setEdit(false)} title={t('editGroup')}
        footer={<button type="button" className="shm-btn shm-btn--primary shm-btn--block" disabled={busy || name.trim().length < 2} onClick={async () => { if (await run(() => data.updateGroup(conv.id, { name: name.trim(), description: description.trim() }), t('saved'))) setEdit(false); }}>{t('save')}</button>}>
        <Group header={t('groupName')}><label className="shm-field"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} aria-label={t('groupName')} /></label></Group>
        <Group header={t('description')}><label className="shm-field"><textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={240} rows={3} aria-label={t('description')} /></label></Group>
      </Sheet>

      <Sheet open={Boolean(member)} onClose={() => setMember(null)} title={member?.fullName || ''}>
        {member && (
          <div className="shm-group" role="list" style={{ marginTop: 8 }}>
            <Cell icon="chats" title={t('messageMember')} onClick={async () => { const c = await data.openDirect(member.id).catch(() => null); setMember(null); if (c) nav.open({ name: 'conversation', id: c.id }); }} />
            {conv.isAdmin && member.id !== conv.createdBy && (
              member.conversationRole === 'ADMIN'
                ? <Cell icon="role" title={t('dismissAdmin')} onClick={async () => { await run(() => data.setMemberRole(conv.id, member.id, 'MEMBER'), t('saved')); setMember(null); }} />
                : <Cell icon="admin" title={t('makeAdmin')} onClick={async () => { await run(() => data.setMemberRole(conv.id, member.id, 'ADMIN'), t('saved')); setMember(null); }} />
            )}
            {conv.isOwner && <Cell icon="key" title={t('transferOwnership')} onClick={() => { setConfirm({ kind: 'transfer', m: member }); setMember(null); }} />}
            {conv.isAdmin && member.id !== conv.createdBy && <Cell icon="leave" title={t('removeMember')} danger onClick={() => { setConfirm({ kind: 'remove', m: member }); setMember(null); }} />}
          </div>
        )}
      </Sheet>

      <Sheet open={Boolean(confirm)} onClose={() => setConfirm(null)}
        title={confirm?.kind === 'leave' ? t('leaveGroup') : confirm?.kind === 'remove' ? t('removeMember') : confirm?.kind === 'transfer' ? t('transferOwnership') : t('deleteChatForMe')}
        footer={
          <div style={{ display: 'grid', gap: 8 }}>
            <button type="button" className={`shm-btn shm-btn--block ${confirm?.kind === 'transfer' ? 'shm-btn--primary' : 'shm-btn--danger'}`} disabled={busy} onClick={async () => {
              if (!confirm) return;
              let ok = false;
              if (confirm.kind === 'leave') ok = await run(() => data.removeMember(conv.id, myId), t('leftGroup'));
              else if (confirm.kind === 'remove' && confirm.m) ok = await run(() => data.removeMember(conv.id, confirm.m!.id), t('memberRemoved'));
              else if (confirm.kind === 'transfer' && confirm.m) ok = await run(() => data.transferOwnership(conv.id, confirm.m!.id), t('ownershipTransferred'));
              else if (confirm.kind === 'delete') ok = await run(() => data.setPreference(conv.id, 'deleted', true), t('chatDeleted'));
              setConfirm(null);
              if (ok && (confirm.kind === 'leave' || confirm.kind === 'delete')) nav.popToRoot();
            }}>{t('confirm')}</button>
            <button type="button" className="shm-btn shm-btn--ghost shm-btn--block" onClick={() => setConfirm(null)}>{t('cancel')}</button>
          </div>
        }>
        <p className="shm-t-body" style={{ padding: '8px 16px', margin: 0 }}>
          {confirm?.kind === 'leave' && t('leaveGroupConfirm')}
          {confirm?.kind === 'remove' && t('removeMemberConfirm', { name: confirm.m?.fullName || '' })}
          {confirm?.kind === 'transfer' && t('transferConfirm', { name: confirm.m?.fullName || '' })}
          {confirm?.kind === 'delete' && t('deleteChatConfirm')}
        </p>
      </Sheet>
    </div>
  );
};

