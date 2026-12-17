import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useT } from '../i18n';
import { Icon } from '../ui/Icon';
import { ErrorState, Field, Spinner, Switch, TopBar, errorMessage } from '../ui/kit';
import { useCl } from '../context';
import { get, patch, post, uploadMedia } from '../lib/api';
import { MAX_IMAGE_BYTES } from '../lib/media';
import type { ClEvent } from '../lib/types';

const TYPES = ['MEETING', 'CONFERENCE', 'COMPETITION', 'WORKSHOP', 'CULTURE', 'SPORT', 'OTHER'];
const toLocal = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(iso); const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const toIso = (local: string) => (local ? new Date(local).toISOString() : null);

export default function EventForm() {
  const { id } = useParams();
  const editing = Boolean(id);
  const { t } = useT();
  const nav = useNavigate();
  const { me, toast } = useCl();
  const [loaded, setLoaded] = useState<ClEvent | null>(null);
  const [loadError, setLoadError] = useState<any>(null);
  const [f, setF] = useState({
    title: '', description: '', rules: '', eventType: 'MEETING', startsAt: '', endsAt: '', mode: 'IN_PERSON', location: '', onlineUrl: '',
    visibility: me?.profile?.institution ? 'INSTITUTION' : 'PUBLIC', communityId: '', isOfficial: false, capacity: '', showParticipants: true,
  });
  const [cover, setCover] = useState<{ id: string; url: string } | null>(null);
  const [communities, setCommunities] = useState<{ id: string; name: string; status: string; viewer: { canModerate: boolean } }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));

  useEffect(() => {
    get<{ items: any[] }>('/communities?mine=1').then((r) => setCommunities(r.items.filter((c) => c.status === 'ACTIVE' && c.viewer?.canModerate))).catch(() => {});
    if (!id) return;
    get<{ event: ClEvent }>(`/events/${id}`).then(({ event: e }) => {
      if (!e.viewer.canManage) { setLoadError({ status: 403 }); return; }
      setLoaded(e);
      setF({ title: e.title, description: e.description, rules: e.rules, eventType: e.eventType, startsAt: toLocal(e.startsAt), endsAt: toLocal(e.endsAt), mode: e.mode, location: e.location, onlineUrl: e.onlineUrl,
        visibility: e.visibility, communityId: e.community?.id || '', isOfficial: e.isOfficial, capacity: e.capacity ? String(e.capacity) : '', showParticipants: e.showParticipants });
    }).catch(setLoadError);
  }, [id]);

  if (loadError) return <div className="cl-main"><TopBar title={t('events.edit')} /><ErrorState error={loadError} /></div>;
  if (editing && !loaded) return <div className="cl-main"><TopBar title={t('events.edit')} /><Spinner /></div>;

  const pickCover = async (file: File) => {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > MAX_IMAGE_BYTES) { setError(t('create.badFile')); return; }
    setBusy(true);
    try { const m = await uploadMedia(file, 'EVENT').promise; setCover({ id: m.id, url: m.url }); } catch (err) { setError(errorMessage(err, t)); } finally { setBusy(false); }
  };

  const validate = () => {
    if (f.title.trim().length < 3) return t('events.err.title');
    if (!f.startsAt) return t('events.err.start');
    if (!editing && new Date(f.startsAt).getTime() < Date.now() - 60_000) return t('events.err.past');
    if (f.endsAt && new Date(f.endsAt) <= new Date(f.startsAt)) return t('events.err.end');
    if (f.mode !== 'IN_PERSON' && f.onlineUrl && !/^https:\/\//i.test(f.onlineUrl)) return t('edit.badLink');
    if (f.mode !== 'ONLINE' && !f.location.trim()) return t('events.err.location');
    if (f.visibility === 'COMMUNITY' && !f.communityId) return t('events.err.community');
    return '';
  };

  const save = async () => {
    const v = validate(); if (v) { setError(v); return; }
    setBusy(true); setError('');
    const body: Record<string, any> = {
      title: f.title.trim(), description: f.description, rules: f.rules, eventType: f.eventType, startsAt: toIso(f.startsAt), endsAt: toIso(f.endsAt),
      mode: f.mode, location: f.mode === 'ONLINE' ? '' : f.location, onlineUrl: f.mode === 'IN_PERSON' ? '' : f.onlineUrl.trim(),
      visibility: f.visibility, communityId: f.visibility === 'COMMUNITY' ? f.communityId : null, isOfficial: me?.capabilities.canPublishOfficial ? f.isOfficial : false,
      capacity: f.capacity ? Math.max(1, parseInt(f.capacity, 10)) : null, showParticipants: f.showParticipants,
    };
    if (cover) body.coverMediaId = cover.id;
    try {
      if (editing) { await patch(`/events/${id}`, body); toast(t('app.saved')); nav(`/campuslink/e/${id}`, { replace: true }); }
      else { const r = await post<{ event: ClEvent }>('/events', body); toast(t('events.created')); nav(`/campuslink/e/${r.event.id}`, { replace: true }); }
    } catch (err) { setError(errorMessage(err, t)); } finally { setBusy(false); }
  };

  const visOptions = ['PUBLIC', 'INSTITUTION', 'COMMUNITY'].filter((v) => !(v === 'PUBLIC' && me?.capabilities.isMinor) && !(v === 'INSTITUTION' && !me?.profile?.institution) && !(v === 'COMMUNITY' && !communities.length));
  const coverUrl = cover?.url || loaded?.coverUrl;
  return (
    <div className="cl-main">
      <TopBar title={editing ? t('events.edit') : t('events.create')} />
      <div className="cl-page cl-col">
        {error && <div className="cl-error-box" role="alert">{error}</div>}
        <div className="cl-row">
          <span className="cl-avatar" style={{ width: 96, height: 54, borderRadius: 4 }}>{coverUrl ? <img src={coverUrl} alt="" /> : <Icon name="education/event" />}</span>
          <label className="cl-btn cl-btn-secondary cl-btn-sm" style={{ cursor: 'pointer' }}><Icon name="media/upload" size={18} />{t('communities.cover')}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="cl-sr" onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ''; if (x) pickCover(x); }} />
          </label>
        </div>
        <Field label={t('events.field.title')} htmlFor="ev-title"><input id="ev-title" maxLength={120} value={f.title} onChange={(e) => set({ title: e.target.value })} /></Field>
        <Field label={t('events.field.type')} htmlFor="ev-type"><select id="ev-type" value={f.eventType} onChange={(e) => set({ eventType: e.target.value })}>{TYPES.map((x) => <option key={x} value={x}>{t(`events.type.${x}`)}</option>)}</select></Field>
        <Field label={t('events.field.start')} htmlFor="ev-start"><input id="ev-start" type="datetime-local" value={f.startsAt} onChange={(e) => set({ startsAt: e.target.value })} /></Field>
        <Field label={t('events.field.end')} htmlFor="ev-end"><input id="ev-end" type="datetime-local" value={f.endsAt} min={f.startsAt || undefined} onChange={(e) => set({ endsAt: e.target.value })} /></Field>
        <Field label={t('events.field.mode')} htmlFor="ev-mode"><select id="ev-mode" value={f.mode} onChange={(e) => set({ mode: e.target.value })}>{['IN_PERSON', 'ONLINE', 'HYBRID'].map((x) => <option key={x} value={x}>{t(`events.mode.${x}`)}</option>)}</select></Field>
        {f.mode !== 'ONLINE' && <Field label={t('events.field.location')} htmlFor="ev-loc"><input id="ev-loc" maxLength={200} value={f.location} onChange={(e) => set({ location: e.target.value })} /></Field>}
        {f.mode !== 'IN_PERSON' && <Field label={t('events.field.url')} hint={t('events.urlHint')} htmlFor="ev-url"><input id="ev-url" type="url" maxLength={400} placeholder="https://" value={f.onlineUrl} onChange={(e) => set({ onlineUrl: e.target.value })} /></Field>}
        <Field label={t('communities.description')} htmlFor="ev-desc"><textarea id="ev-desc" rows={4} maxLength={3000} value={f.description} onChange={(e) => set({ description: e.target.value })} /></Field>
        <Field label={t('communities.rules')} htmlFor="ev-rules"><textarea id="ev-rules" rows={3} maxLength={2000} value={f.rules} onChange={(e) => set({ rules: e.target.value })} /></Field>
        <Field label={t('events.field.visibility')} htmlFor="ev-vis"><select id="ev-vis" value={f.visibility} onChange={(e) => set({ visibility: e.target.value })}>{visOptions.map((x) => <option key={x} value={x}>{t(`events.vis.${x}`)}</option>)}</select></Field>
        {f.visibility === 'COMMUNITY' && (
          <Field label={t('publish.community')} htmlFor="ev-com"><select id="ev-com" value={f.communityId} onChange={(e) => set({ communityId: e.target.value })}><option value="">—</option>{communities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        )}
        <Field label={t('events.field.capacity')} htmlFor="ev-cap"><input id="ev-cap" type="number" inputMode="numeric" min={1} max={100000} value={f.capacity} onChange={(e) => set({ capacity: e.target.value.replace(/\D/g, '') })} /></Field>
        <Switch label={t('events.field.showParticipants')} checked={f.showParticipants} onChange={(v) => set({ showParticipants: v })} />
        {me?.capabilities.canPublishOfficial && <Switch label={t('events.field.official')} checked={f.isOfficial} onChange={(v) => set({ isOfficial: v })} />}
        <button className="cl-btn cl-btn-primary cl-btn-block" onClick={save} disabled={busy}>{busy ? t('app.loading') : t('app.save')}</button>
      </div>
    </div>
  );
}
