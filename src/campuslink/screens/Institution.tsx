import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useT, formatDate } from '../i18n';
import { Icon } from '../ui/Icon';
import { Empty, ErrorState, Field, Sheet, Spinner, Tabs, TopBar, UserRow, errorMessage } from '../ui/kit';
import { PostGrid } from '../ui/PostGrid';
import { CommunityRow, EventRow } from '../ui/Cards';
import { useCl } from '../context';
import { del, get, patch, put, uploadMedia } from '../lib/api';
import { MAX_IMAGE_BYTES } from '../lib/media';
import type { ClEvent, Community, MiniUser, Post } from '../lib/types';

interface Inst {
  id: string; name: string; description: string; presentation: string; logoUrl: string | null; coverUrl: string | null; publicLocation: string;
  isVerified: boolean; verifiedAt: string | null; stats: { official_posts: number; clubs: number; upcoming_events: number };
  viewer: { isMember: boolean; canEdit: boolean; canPublish: boolean; canManagePublishers: boolean };
}
type Tab = 'posts' | 'clubs' | 'events' | 'about' | 'publishers';

export default function Institution() {
  const { orgId = '' } = useParams();
  const { t, lang } = useT();
  const [inst, setInst] = useState<Inst | null>(null);
  const [error, setError] = useState<any>(null);
  const [tab, setTab] = useState<Tab>('posts');
  const [editing, setEditing] = useState(false);
  const load = useCallback(() => { setError(null); get<{ institution: Inst }>(`/institutions/${orgId}`).then((r) => setInst(r.institution)).catch(setError); }, [orgId]);
  useEffect(load, [load]);

  if (error) return <div className="cl-main"><TopBar title="" /><ErrorState error={error} onRetry={load} /></div>;
  if (!inst) return <div className="cl-main"><TopBar title="" /><Spinner /></div>;

  const tabs: { id: Tab; label: string }[] = [
    { id: 'posts', label: t('inst.official') }, { id: 'clubs', label: t('inst.clubs') }, { id: 'events', label: t('inst.events') }, { id: 'about', label: t('inst.about') },
  ];
  if (inst.viewer.canManagePublishers) tabs.push({ id: 'publishers', label: t('inst.publishers') });

  return (
    <div className="cl-main">
      <TopBar title={inst.name} right={inst.viewer.canEdit ? <button className="cl-iconbtn" aria-label={t('inst.edit')} onClick={() => setEditing(true)}><Icon name="profile/edit" /></button> : undefined} />
      {inst.coverUrl && <img src={inst.coverUrl} alt="" style={{ width: '100%', maxHeight: 180, objectFit: 'cover', display: 'block' }} />}
      <section className="cl-page cl-row" style={{ alignItems: 'flex-start' }}>
        <span className="cl-avatar" style={{ width: 64, height: 64, borderRadius: 8 }}>{inst.logoUrl ? <img src={inst.logoUrl} alt="" /> : <Icon name="education/school" />}</span>
        <div className="cl-col cl-grow" style={{ gap: 4 }}>
          <h2 className="cl-h2">{inst.name}</h2>
          {/* Le badge n'apparaît que si l'établissement a réellement été vérifié par l'administration. */}
          {inst.isVerified
            ? <span className="cl-row cl-small" style={{ gap: 4, color: 'var(--cl-green)' }}><Icon name="moderation/shield-check" size={16} />{t('inst.verified')}{inst.verifiedAt ? ` · ${formatDate(inst.verifiedAt, lang)}` : ''}</span>
            : <span className="cl-xs">{t('inst.notVerified')}</span>}
          {inst.publicLocation && <span className="cl-row cl-small" style={{ gap: 4 }}><Icon name="education/location" size={16} />{inst.publicLocation}</span>}
          {inst.description && <p style={{ margin: 0 }}>{inst.description}</p>}
          <span className="cl-xs">{t('inst.statsLine', { p: inst.stats.official_posts, c: inst.stats.clubs, e: inst.stats.upcoming_events })}</span>
        </div>
      </section>
      <Tabs<Tab> label={inst.name} value={tab} onChange={setTab} items={tabs} />
      {tab === 'posts' && <ListOf<Post> url={`/institutions/${orgId}/posts`} empty={t('inst.noPosts')} render={(items) => <PostGrid items={items} />} />}
      {tab === 'clubs' && <ListOf<Community> url={`/institutions/${orgId}/clubs`} empty={t('inst.noClubs')} render={(items) => items.map((c) => <CommunityRow key={c.id} c={c} />)} />}
      {tab === 'events' && <ListOf<ClEvent> url={`/institutions/${orgId}/events`} empty={t('events.empty')} render={(items) => items.map((e) => <EventRow key={e.id} e={e} />)} />}
      {tab === 'about' && <div className="cl-page"><p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{inst.presentation || t('inst.noPresentation')}</p></div>}
      {tab === 'publishers' && <Publishers orgId={orgId} />}
      {editing && <EditSheet inst={inst} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); load(); }} />}
    </div>
  );
}

function ListOf<T>({ url, empty, render }: { url: string; empty: string; render: (items: T[]) => React.ReactNode }) {
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState<any>(null);
  const load = () => { setItems(null); setError(null); get<{ items: T[] }>(url).then((r) => setItems(r.items)).catch((e) => { setError(e); setItems([]); }); };
  useEffect(load, [url]); // eslint-disable-line react-hooks/exhaustive-deps
  if (items === null) return <Spinner />;
  if (error) return <ErrorState error={error} onRetry={load} />;
  if (!items.length) return <Empty icon="system/info" title={empty} />;
  return <>{render(items)}</>;
}

function Publishers({ orgId }: { orgId: string }) {
  const { t, lang } = useT();
  const { toast } = useCl();
  const [items, setItems] = useState<{ id: string; fullName: string; role: string; handle: string | null; since: string }[] | null>(null);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<MiniUser[]>([]);
  const load = () => get<{ items: any[] }>(`/institutions/${orgId}/publishers`).then((r) => setItems(r.items)).catch(() => setItems([]));
  useEffect(() => { load(); }, [orgId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const term = q.trim(); if (term.length < 2) { setFound([]); return; }
    const id = window.setTimeout(() => get<{ results: { users?: MiniUser[] } }>(`/search?type=users&q=${encodeURIComponent(term)}`).then((r) => setFound(r.results.users || [])).catch(() => setFound([])), 250);
    return () => window.clearTimeout(id);
  }, [q]);
  const grant = async (u: MiniUser) => { try { await put(`/institutions/${orgId}/publishers/${u.id}`); setQ(''); load(); } catch (err) { toast(errorMessage(err, t), 'error'); } };
  const revoke = async (id: string) => { try { await del(`/institutions/${orgId}/publishers/${id}`); load(); } catch (err) { toast(errorMessage(err, t), 'error'); } };
  return (
    <div className="cl-col" style={{ gap: 0 }}>
      <p className="cl-hint" style={{ padding: '8px 16px', margin: 0 }}>{t('inst.publishersHint')}</p>
      {items === null ? <Spinner /> : items.length === 0 ? <p className="cl-small" style={{ padding: '0 16px' }}>{t('inst.noPublishers')}</p> : items.map((p) => (
        <div key={p.id} className="cl-item">
          <span className="cl-grow"><b>{p.fullName}</b><br /><span className="cl-xs">{p.role}{p.handle ? ` · @${p.handle}` : ''} · {formatDate(p.since, lang)}</span></span>
          <button className="cl-btn cl-btn-ghost cl-btn-sm" onClick={() => revoke(p.id)}>{t('inst.removePublisher')}</button>
        </div>
      ))}
      <div className="cl-page"><input aria-label={t('chat.searchPeople')} placeholder={t('inst.searchStaff')} value={q} onChange={(e) => setQ(e.target.value)} style={{ width: '100%' }} /></div>
      {found.map((u) => <UserRow key={u.id} user={u} right={<button className="cl-btn cl-btn-primary cl-btn-sm" onClick={() => grant(u)}>{t('inst.addPublisher')}</button>} />)}
    </div>
  );
}

function EditSheet({ inst, onClose, onSaved }: { inst: Inst; onClose: () => void; onSaved: () => void }) {
  const { t } = useT();
  const [description, setDescription] = useState(inst.description);
  const [presentation, setPresentation] = useState(inst.presentation);
  const [publicLocation, setPublicLocation] = useState(inst.publicLocation);
  const [logo, setLogo] = useState<string | null | undefined>(undefined);
  const [cover, setCover] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const upload = async (f: File, set: (id: string) => void) => {
    if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size > MAX_IMAGE_BYTES) { setError(t('create.badFile')); return; }
    setBusy(true);
    try { set((await uploadMedia(f, 'INSTITUTION').promise).id); } catch (err) { setError(errorMessage(err, t)); } finally { setBusy(false); }
  };
  const save = async () => {
    setBusy(true); setError('');
    const body: Record<string, any> = { description, presentation, publicLocation };
    if (logo !== undefined) body.logoMediaId = logo;
    if (cover !== undefined) body.coverMediaId = cover;
    try { await patch(`/institutions/${inst.id}`, body); onSaved(); } catch (err) { setError(errorMessage(err, t)); } finally { setBusy(false); }
  };
  return (
    <Sheet title={t('inst.edit')} onClose={onClose}>
      <div className="cl-col" style={{ padding: '0 16px 16px' }}>
        {error && <div className="cl-error-box" role="alert">{error}</div>}
        <div className="cl-row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <label className="cl-btn cl-btn-secondary cl-btn-sm" style={{ cursor: 'pointer' }}><Icon name="media/upload" size={18} />{t('inst.logo')}{logo ? <Icon name="system/check" size={16} /> : null}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="cl-sr" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload(f, setLogo); }} /></label>
          <label className="cl-btn cl-btn-secondary cl-btn-sm" style={{ cursor: 'pointer' }}><Icon name="media/image" size={18} />{t('communities.cover')}{cover ? <Icon name="system/check" size={16} /> : null}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="cl-sr" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload(f, setCover); }} /></label>
        </div>
        <Field label={t('communities.description')} htmlFor="in-desc"><textarea id="in-desc" rows={2} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <Field label={t('inst.about')} htmlFor="in-pres"><textarea id="in-pres" rows={6} maxLength={4000} value={presentation} onChange={(e) => setPresentation(e.target.value)} /></Field>
        <Field label={t('inst.location')} hint={t('inst.locationHint')} htmlFor="in-loc"><input id="in-loc" maxLength={200} value={publicLocation} onChange={(e) => setPublicLocation(e.target.value)} /></Field>
        <button className="cl-btn cl-btn-primary cl-btn-block" onClick={save} disabled={busy}>{busy ? t('app.loading') : t('app.save')}</button>
      </div>
    </Sheet>
  );
}
