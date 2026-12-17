import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useT } from '../i18n';
import { Icon } from '../ui/Icon';
import { ErrorState, Field, Spinner, TopBar, errorMessage } from '../ui/kit';
import { useCl } from '../context';
import { get, patch, post, uploadMedia } from '../lib/api';
import { MAX_IMAGE_BYTES } from '../lib/media';
import type { Community } from '../lib/types';

const CATEGORIES = ['EDUCATION', 'SCIENCES', 'TECHNOLOGY', 'CULTURE', 'SPORT', 'ART', 'MUSIC', 'SCHOOL_LIFE', 'OTHER'];

export default function CommunityForm() {
  const { slug } = useParams();
  const editing = Boolean(slug);
  const { t } = useT();
  const nav = useNavigate();
  const { me, toast } = useCl();
  const minor = Boolean(me?.capabilities.isMinor);
  const [loaded, setLoaded] = useState<Community | null>(null);
  const [loadError, setLoadError] = useState<any>(null);
  const [kind, setKind] = useState<'COMMUNITY' | 'CLUB'>('COMMUNITY');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('EDUCATION');
  const [rules, setRules] = useState('');
  const [visibility, setVisibility] = useState(minor ? 'INSTITUTION' : 'PUBLIC');
  const [joinPolicy, setJoinPolicy] = useState('OPEN');
  const [cover, setCover] = useState<{ id: string; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!slug) return;
    get<{ community: Community }>(`/communities/${slug}`).then(({ community: c }) => {
      if (!c.viewer.canManage) { setLoadError({ status: 403, message: t('app.forbidden') }); return; }
      setLoaded(c); setKind(c.kind); setName(c.name); setDescription(c.description); setCategory(c.category); setRules(c.rules); setVisibility(c.visibility); setJoinPolicy(c.joinPolicy);
    }).catch(setLoadError);
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if ((kind === 'CLUB' || minor) && visibility === 'PUBLIC') setVisibility('INSTITUTION'); }, [kind, minor, visibility]);

  if (loadError) return <div className="cl-main"><TopBar title={t('communities.manage')} /><ErrorState error={loadError} /></div>;
  if (editing && !loaded) return <div className="cl-main"><TopBar title={t('communities.manage')} /><Spinner /></div>;

  const pickCover = async (f: File) => {
    if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size > MAX_IMAGE_BYTES) { setError(t('create.badFile')); return; }
    setBusy(true);
    try { const m = await uploadMedia(f, 'COMMUNITY').promise; setCover({ id: m.id, url: m.url }); } catch (err) { setError(errorMessage(err, t)); } finally { setBusy(false); }
  };

  const save = async () => {
    setBusy(true); setError('');
    const body: Record<string, any> = { name, description, category, rules, visibility, joinPolicy };
    if (cover) body.coverMediaId = cover.id;
    try {
      if (editing) { await patch(`/communities/${slug}`, body); toast(t('app.saved')); nav(`/campuslink/c/${slug}`, { replace: true }); }
      else { const r = await post<{ community: Community }>('/communities', { ...body, kind }); toast(t('communities.created')); nav(`/campuslink/c/${r.community.slug}`, { replace: true }); }
    } catch (err) { setError(errorMessage(err, t)); } finally { setBusy(false); }
  };

  const visOptions = ['PUBLIC', 'INSTITUTION', 'PRIVATE'].filter((v) => !(v === 'PUBLIC' && (kind === 'CLUB' || minor)));
  const coverUrl = cover?.url || loaded?.coverUrl;
  return (
    <div className="cl-main">
      <TopBar title={editing ? t('communities.manage') : t('communities.create')} />
      <div className="cl-page cl-col">
        {error && <div className="cl-error-box" role="alert">{error}</div>}
        {!editing && (
          <fieldset className="cl-field" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend style={{ marginBottom: 8 }}>{t('communities.type')}</legend>
            <div className="cl-chips">
              {(['COMMUNITY', 'CLUB'] as const).map((k) => <button key={k} className="cl-chip" aria-pressed={kind === k} onClick={() => setKind(k)} disabled={k === 'CLUB' && !me?.profile?.institution}>{t(`communities.kind.${k}`)}</button>)}
            </div>
            {kind === 'CLUB' && <p className="cl-hint">{t('communities.clubHint')}</p>}
          </fieldset>
        )}
        <div className="cl-row">
          <span className="cl-avatar" style={{ width: 72, height: 72, borderRadius: 8 }}>{coverUrl ? <img src={coverUrl} alt="" /> : <Icon name="education/community" />}</span>
          <label className="cl-btn cl-btn-secondary cl-btn-sm" style={{ cursor: 'pointer' }}>
            <Icon name="media/upload" size={18} />{t('communities.cover')}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="cl-sr" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) pickCover(f); }} />
          </label>
        </div>
        <Field label={`${t('communities.name')} (${name.length}/60)`} htmlFor="cf-name"><input id="cf-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={`${t('communities.description')} (${description.length}/500)`} htmlFor="cf-desc"><textarea id="cf-desc" rows={3} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <Field label={t('publish.category')} htmlFor="cf-cat">
          <select id="cf-cat" value={category} onChange={(e) => setCategory(e.target.value)}>{CATEGORIES.map((c) => <option key={c} value={c}>{t(`cat.${c}`)}</option>)}</select>
        </Field>
        <Field label={t('communities.rules')} htmlFor="cf-rules"><textarea id="cf-rules" rows={4} maxLength={2000} value={rules} onChange={(e) => setRules(e.target.value)} /></Field>
        <Field label={t('communities.visibility')} htmlFor="cf-vis">
          <select id="cf-vis" value={visibility} onChange={(e) => setVisibility(e.target.value)}>{visOptions.map((v) => <option key={v} value={v}>{t(`communities.vis.${v}`)}</option>)}</select>
        </Field>
        <Field label={t('communities.joinPolicy')} htmlFor="cf-join">
          <select id="cf-join" value={joinPolicy} onChange={(e) => setJoinPolicy(e.target.value)}>{['OPEN', 'REQUEST', 'INVITE'].map((v) => <option key={v} value={v}>{t(`communities.join.${v}`)}</option>)}</select>
        </Field>
        <button className="cl-btn cl-btn-primary cl-btn-block" onClick={save} disabled={busy || name.trim().length < 3}>{busy ? t('app.loading') : t('app.save')}</button>
      </div>
    </div>
  );
}
