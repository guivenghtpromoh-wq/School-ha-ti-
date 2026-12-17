import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useT, formatDuration, timeAgo } from '../i18n';
import { Icon } from '../ui/Icon';
import { ErrorState, Field, Spinner, Switch, TopBar, errorMessage } from '../ui/kit';
import { useCl } from '../context';
import { get, patch, post } from '../lib/api';
import { uploadMedia } from '../lib/api';
import type { Post } from '../lib/types';
import { MAX_IMAGE_BYTES, MAX_VIDEO_BYTES, prepareImageUpload, probeVideo } from '../lib/media';
import { Camera } from './create/Camera';
import { Editor, EditResult, SourceVideo } from './create/Editor';

type Step = 'home' | 'camera' | 'editor' | 'publish';
type Kind = 'VIDEO' | 'IMAGE' | 'TEXT';
const CATEGORIES = ['EDUCATION', 'SCIENCES', 'TECHNOLOGY', 'CULTURE', 'SPORT', 'ART', 'MUSIC', 'SCHOOL_LIFE', 'OTHER'];
const VISIBILITIES = ['PUBLIC', 'INSTITUTION', 'FOLLOWERS', 'COMMUNITY', 'PRIVATE'] as const;

interface Prepared {
  kind: Kind;
  edit?: EditResult;                                  // vidéo prête à envoyer
  image?: { blob: Blob; url: string; width: number; height: number };
  draft?: Post;                                       // brouillon existant (médias déjà enregistrés)
}

export default function Create() {
  const { t } = useT();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const draftId = params.get('draft');
  const [step, setStep] = useState<Step>('home');
  const [source, setSource] = useState<SourceVideo | null>(null);
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [fileError, setFileError] = useState('');
  const [draftLoad, setDraftLoad] = useState<{ loading: boolean; error: any }>({ loading: false, error: null });

  useEffect(() => () => { if (source) URL.revokeObjectURL(source.url); }, [source]);

  useEffect(() => {
    if (!draftId) return;
    setDraftLoad({ loading: true, error: null });
    get<{ post: Post }>(`/posts/${draftId}`)
      .then(({ post: p }) => { setPrepared({ kind: p.kind, draft: p }); setStep('publish'); setDraftLoad({ loading: false, error: null }); })
      .catch((error) => setDraftLoad({ loading: false, error }));
  }, [draftId]);

  const openVideo = async (blob: Blob, knownDurationMs?: number) => {
    setFileError('');
    if (blob.size > MAX_VIDEO_BYTES) { setFileError(t('create.tooBig', { mb: 80 })); return; }
    try {
      const info = await probeVideo(blob);
      const duration = Number.isFinite(info.duration) && info.duration > 0 ? info.duration : (knownDurationMs || 0) / 1000;
      if (!duration) throw new Error('duration');
      if (source) URL.revokeObjectURL(source.url);
      setSource({ blob, url: URL.createObjectURL(blob), duration, width: info.width, height: info.height });
      setStep('editor');
    } catch { setFileError(t('create.badFile')); setStep('home'); }
  };

  const openImage = async (file: File) => {
    setFileError('');
    try {
      const image = await prepareImageUpload(file);
      setPrepared({ kind: 'IMAGE', image: { blob: image.blob, url: URL.createObjectURL(image.blob), width: image.width, height: image.height } });
      setStep('publish');
    } catch (err: any) {
      setFileError(err?.message === 'image_source_too_large' ? t('create.tooBig', { mb: 32 }) : err?.message === 'image_too_large_after_compression' ? t('create.tooBig', { mb: 8 }) : t('create.badFile'));
    }
  };

  const reset = () => {
    setPrepared(null); setSource(null); setStep('home');
    if (draftId) { params.delete('draft'); setParams(params, { replace: true }); }
  };

  if (draftId && (draftLoad.loading || draftLoad.error)) {
    return (
      <div className="cl-main">
        <TopBar title={t('create.drafts')} onBack={reset} />
        {draftLoad.loading ? <Spinner /> : <ErrorState error={draftLoad.error} />}
      </div>
    );
  }

  if (step === 'camera') {
    return <Camera onCancel={() => setStep('home')} onDone={(blob, ms) => openVideo(blob, ms)} />;
  }
  if (step === 'editor' && source) {
    return <Editor source={source} onCancel={() => setStep('home')} onNext={(edit) => { setPrepared({ kind: 'VIDEO', edit }); setStep('publish'); }} />;
  }
  if (step === 'publish' && prepared) {
    return <PublishForm prepared={prepared} onBack={() => (prepared.kind === 'VIDEO' && source ? setStep('editor') : reset())} onNew={reset} />;
  }

  return (
    <div className="cl-main">
      <TopBar title={t('create.title')} onBack={() => nav('/campuslink')} />
      <div className="cl-page cl-col">
        {fileError && <div className="cl-error-box" role="alert">{fileError}</div>}
        <button className="cl-item" onClick={() => setStep('camera')}>
          <Icon name="creation/camera" /><span className="cl-grow"><strong>{t('create.camera')}</strong><br /><span className="cl-small">{t('create.maxDuration')}</span></span><Icon name="system/chevron-right" />
        </button>
        <label className="cl-item" style={{ cursor: 'pointer' }}>
          <Icon name="creation/import" /><span className="cl-grow"><strong>{t('create.import')}</strong><br /><span className="cl-small">MP4, WebM, MOV — 80 Mo</span></span><Icon name="system/chevron-right" />
          <input type="file" accept="video/mp4,video/webm,video/quicktime" className="cl-sr" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) openVideo(f); }} />
        </label>
        <label className="cl-item" style={{ cursor: 'pointer' }}>
          <Icon name="media/image" /><span className="cl-grow"><strong>{t('create.importImage')}</strong><br /><span className="cl-small">JPEG, PNG, WebP — 8 Mo</span></span><Icon name="system/chevron-right" />
          <input type="file" accept="image/jpeg,image/png,image/webp" className="cl-sr" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) openImage(f); }} />
        </label>
        <button className="cl-item" onClick={() => { setPrepared({ kind: 'TEXT' }); setStep('publish'); }}>
          <Icon name="creation/text" /><span className="cl-grow"><strong>{t('publish.textPost')}</strong></span><Icon name="system/chevron-right" />
        </button>
        <Drafts />
      </div>
    </div>
  );
}

function Drafts() {
  const { t, lang } = useT();
  const [state, setState] = useState<{ items: Post[] | null; error: any }>({ items: null, error: null });
  const load = () => { setState({ items: null, error: null }); get<{ items: Post[] }>('/drafts').then((r) => setState({ items: r.items, error: null })).catch((error) => setState({ items: [], error })); };
  useEffect(load, []);
  return (
    <section className="cl-section" aria-labelledby="drafts-title">
      <h2 id="drafts-title" className="cl-section-title">{t('create.drafts')}</h2>
      {state.items === null ? <Spinner /> : state.error ? <ErrorState error={state.error} onRetry={load} /> : state.items.length === 0 ? (
        <p className="cl-small">{t('create.noDrafts')}</p>
      ) : state.items.map((p) => (
        <Link key={p.id} to={`/campuslink/create?draft=${p.id}`} className="cl-item">
          <Icon name={p.kind === 'VIDEO' ? 'media/video' : p.kind === 'IMAGE' ? 'media/image' : 'creation/text'} />
          <span className="cl-grow">
            <span className="cl-ellipsis" style={{ display: 'block' }}>{p.title || p.description.slice(0, 60) || t('publish.textPost')}</span>
            <span className="cl-xs">{timeAgo(p.createdAt, lang)}{p.durationMs ? ` · ${formatDuration(p.durationMs)}` : ''}</span>
          </span>
          <span className={`cl-tag ${p.status === 'FAILED' ? 'cl-tag-red' : 'cl-tag-yellow'}`}>{t(`post.status.${p.status}`)}</span>
        </Link>
      ))}
    </section>
  );
}

type Phase =
  | { s: 'form' }
  | { s: 'uploading'; label: string; pct: number | null }
  | { s: 'processing' }
  | { s: 'done'; post: Post; status: string; reason?: string }
  | { s: 'error'; message: string; requestId?: string; code?: string };

function PublishForm({ prepared, onBack, onNew }: { prepared: Prepared; onBack: () => void; onNew: () => void }) {
  const { t } = useT();
  const nav = useNavigate();
  const { me, toast } = useCl();
  const caps = me?.capabilities;
  const noPublic = !caps || caps.isMinor || !caps.canPostPublic;
  const d = prepared.draft;
  const kind = prepared.kind;
  const [title, setTitle] = useState(d?.title || '');
  const [description, setDescription] = useState(d?.description || '');
  const [category, setCategory] = useState(d?.category || 'EDUCATION');
  const [language, setLanguage] = useState(d?.language || 'fr');
  const [visibility, setVisibility] = useState<string>(d?.visibility || (noPublic ? 'FOLLOWERS' : 'PUBLIC'));
  const [communityId, setCommunityId] = useState<string>(d?.community?.id || '');
  const [isOfficial, setIsOfficial] = useState(Boolean(d?.isOfficial));
  const [allowComments, setAllowComments] = useState(d?.allowComments ?? true);
  const [allowShares, setAllowShares] = useState(d?.allowShares ?? true);
  const [communities, setCommunities] = useState<{ id: string; name: string; status: string }[]>([]);
  const [phase, setPhase] = useState<Phase>({ s: 'form' });
  const uploaded = useRef<{ mediaId?: string; coverMediaId?: string | null; captionsMediaId?: string | null; postId?: string }>({ postId: d?.id });
  const abortRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    get<{ items: { id: string; name: string; status: string; viewer?: { status: string } }[] }>('/communities?mine=1')
      .then((r) => setCommunities(r.items.filter((c) => c.status === 'ACTIVE' && (!c.viewer || c.viewer.status === 'ACTIVE'))))
      .catch(() => setCommunities([]));
  }, []);
  useEffect(() => () => abortRef.current?.(), []);
  useEffect(() => { if (noPublic && visibility === 'PUBLIC') setVisibility('FOLLOWERS'); }, [noPublic, visibility]);

  const objectUrl = useMemo(() => (prepared.edit?.cover ? URL.createObjectURL(prepared.edit.cover) : null), [prepared.edit]);
  useEffect(() => () => { if (objectUrl) URL.revokeObjectURL(objectUrl); }, [objectUrl]);
  const preview = objectUrl || prepared.image?.url || d?.cover?.url || (d?.kind === 'IMAGE' ? d.media?.url : null) || null;

  const canSubmit = (kind !== 'TEXT' || description.trim().length > 0 || title.trim().length > 0) && (visibility !== 'COMMUNITY' || communityId);

  const upload = (blob: Blob, purpose: 'POST' | 'COVER' | 'CAPTIONS', meta: any, label: string) => {
    setPhase({ s: 'uploading', label, pct: purpose === 'POST' ? 0 : null });
    const u = uploadMedia(blob, purpose, meta, purpose === 'POST' ? (pct) => setPhase({ s: 'uploading', label, pct }) : undefined);
    abortRef.current = u.abort;
    return u.promise.finally(() => { abortRef.current = null; });
  };

  const submit = async (publish: boolean) => {
    try {
      const up = uploaded.current;
      // Étapes idempotentes: ce qui a déjà été envoyé n'est pas renvoyé en cas de nouvelle tentative.
      if (kind === 'VIDEO' && prepared.edit && !up.mediaId) {
        const e = prepared.edit;
        const m = await upload(e.blob, 'POST', { durationMs: e.durationMs, width: e.width, height: e.height }, 'publish.uploading');
        up.mediaId = m.id;
      }
      if (kind === 'VIDEO' && prepared.edit && up.coverMediaId === undefined) {
        up.coverMediaId = prepared.edit.cover ? (await upload(prepared.edit.cover, 'COVER', {}, 'publish.uploadingCover')).id : null;
      }
      if (kind === 'VIDEO' && prepared.edit && up.captionsMediaId === undefined) {
        up.captionsMediaId = prepared.edit.captions ? (await upload(prepared.edit.captions, 'CAPTIONS', {}, 'publish.uploadingCaptions')).id : null;
      }
      if (kind === 'IMAGE' && prepared.image && !up.mediaId) {
        const img = prepared.image;
        up.mediaId = (await upload(img.blob, 'POST', { width: img.width, height: img.height }, 'publish.uploading')).id;
      }
      setPhase({ s: 'processing' });
      const fields: Record<string, any> = {
        title: title.trim(), description: description.trim(), language, category, visibility,
        communityId: visibility === 'COMMUNITY' ? communityId : (communityId || null),
        isOfficial: caps?.canPublishOfficial ? isOfficial : false, allowComments, allowShares, publish,
      };
      let res: { post: Post; outcome: { status: string; reason?: string } };
      if (up.postId) {
        const extra: Record<string, any> = {};
        if (up.mediaId) extra.mediaId = up.mediaId;
        if (up.coverMediaId !== undefined) extra.coverMediaId = up.coverMediaId;
        if (up.captionsMediaId !== undefined) extra.captionsMediaId = up.captionsMediaId;
        res = await patch(`/posts/${up.postId}`, { ...fields, ...extra });
      } else {
        res = await post('/posts', {
          kind, ...fields,
          mediaId: up.mediaId || null, coverMediaId: up.coverMediaId || null, captionsMediaId: up.captionsMediaId || null,
          durationMs: prepared.edit?.durationMs ?? null,
          editSpec: prepared.edit ? { ...prepared.edit.spec, rendered: prepared.edit.rendered } : {},
        });
        up.postId = res.post.id;
      }
      if (!publish) toast(t('publish.draftSaved'));
      setPhase({ s: 'done', post: res.post, status: publish ? res.outcome.status : 'DRAFT', reason: res.outcome.reason });
    } catch (err: any) {
      if (err?.name === 'AbortError' || err?.code === 'ABORTED') { setPhase({ s: 'form' }); return; }
      setPhase({ s: 'error', message: errorMessage(err, t), requestId: err?.requestId, code: err?.code });
    }
  };

  if (phase.s === 'done') {
    const { status, reason, post: p } = phase;
    return (
      <div className="cl-main">
        <TopBar title={t('publish.title')} back={false} />
        <div className="cl-page cl-col" style={{ paddingTop: 32, alignItems: 'flex-start' }} role="status" aria-live="polite">
          <span className={`cl-tag ${status === 'AVAILABLE' ? 'cl-tag-green' : status === 'FAILED' || status === 'REJECTED' ? 'cl-tag-red' : 'cl-tag-yellow'}`}>{t(`post.status.${status}`)}</span>
          {status === 'AVAILABLE' && <p>{t('publish.done')}</p>}
          {status === 'DRAFT' && <p>{t('publish.draftSaved')}</p>}
          {status === 'PROCESSING' && <p>{t('publish.processing')}</p>}
          {status === 'FAILED' && <div className="cl-error-box" role="alert">{t('publish.failed', { reason: reason || t('app.error') })}</div>}
          {status === 'REJECTED' && <div className="cl-error-box" role="alert">{t('publish.rejected', { reason: reason || '' })}</div>}
          {status === 'AVAILABLE' && <button className="cl-btn cl-btn-primary" onClick={() => nav(`/campuslink/p/${p.id}`)}>{t('publish.view')}</button>}
          {status === 'FAILED' && <button className="cl-btn cl-btn-primary" onClick={() => submit(true)}><Icon name="video/retry" size={20} />{t('publish.retry')}</button>}
          {(status === 'DRAFT' || status === 'FAILED') && <button className="cl-btn cl-btn-secondary" onClick={() => setPhase({ s: 'form' })}>{t('app.back')}</button>}
          <button className="cl-btn cl-btn-ghost" onClick={onNew}>{t('publish.newPost')}</button>
        </div>
      </div>
    );
  }

  const busy = phase.s === 'uploading' || phase.s === 'processing';
  const titleId = 'pub-title'; const descId = 'pub-desc';

  return (
    <div className="cl-main">
      <TopBar title={t('publish.title')} onBack={busy ? () => {} : onBack} />
      <div className="cl-page cl-col cl-publish-page">
        {preview && (
          <div className="cl-publish-preview">
            <img src={preview} alt="" style={{ width: 96, height: 128, objectFit: 'cover', background: 'var(--cl-surface)', borderRadius: 4 }} />
            <div className="cl-col" style={{ gap: 4 }}>
                            {prepared.edit && <span className="cl-small">{formatDuration(prepared.edit.durationMs)} · {prepared.edit.width}×{prepared.edit.height}</span>}
              {prepared.edit && !prepared.edit.rendered && prepared.edit.spec && <span className="cl-xs">{t('editor.noChanges')}</span>}
              {d && <span className={`cl-tag ${d.status === 'FAILED' ? 'cl-tag-red' : 'cl-tag-yellow'}`}>{t(`post.status.${d.status}`)}</span>}
            </div>
          </div>
        )}
        {d?.failureReason && <div className="cl-error-box">{t('publish.failed', { reason: d.failureReason })}</div>}

        <Field label={`${t('publish.titleField')} (${title.length}/140)`} htmlFor={titleId}>
          <input id={titleId} value={title} maxLength={140} onChange={(e) => setTitle(e.target.value)} disabled={busy} />
        </Field>
        <Field label={`${t('publish.description')} (${description.length}/2200)`} hint={t('publish.descriptionHint')} htmlFor={descId}>
          <textarea id={descId} value={description} maxLength={2200} rows={kind === 'TEXT' ? 8 : 4} onChange={(e) => setDescription(e.target.value)} disabled={busy} />
        </Field>
        <Field label={t('publish.category')} htmlFor="pub-cat">
          <select id="pub-cat" value={category} onChange={(e) => setCategory(e.target.value)} disabled={busy}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{t(`cat.${c}`)}</option>)}
          </select>
        </Field>
        <Field label={t('publish.language')} htmlFor="pub-lang">
          <select id="pub-lang" value={language} onChange={(e) => setLanguage(e.target.value)} disabled={busy}>
            {['fr', 'ht', 'en'].map((l) => <option key={l} value={l}>{t(`lang.${l}`)}</option>)}
          </select>
        </Field>
        <fieldset className="cl-field cl-publish-visibility" style={{ margin: 0 }}>
          <legend style={{ marginBottom: 8 }}>{t('publish.visibility')}</legend>
          <div className="cl-chips" style={{ flexWrap: 'wrap' }}>
            {VISIBILITIES.filter((v) => !(v === 'PUBLIC' && noPublic)).map((v) => (
              <button key={v} type="button" className="cl-chip" aria-pressed={visibility === v} onClick={() => setVisibility(v)} disabled={busy || (v === 'COMMUNITY' && communities.length === 0)}>{t(`post.vis.${v}`)}</button>
            ))}
          </div>
          {noPublic && <p className="cl-hint">{t('publish.minorNoPublic')}</p>}
        </fieldset>
        {(visibility === 'COMMUNITY' || communities.length > 0) && (
          <Field label={t('publish.community')} htmlFor="pub-com">
            <select id="pub-com" value={communityId} onChange={(e) => setCommunityId(e.target.value)} disabled={busy}>
              {visibility !== 'COMMUNITY' && <option value="">{t('publish.noCommunity')}</option>}
              {visibility === 'COMMUNITY' && !communityId && <option value="">—</option>}
              {communities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
        )}
        {caps?.canPublishOfficial && <Switch label={t('publish.official')} checked={isOfficial} onChange={setIsOfficial} disabled={busy} />}
        <Switch label={t('publish.allowComments')} checked={allowComments} onChange={setAllowComments} disabled={busy} />
        <Switch label={t('publish.allowShares')} checked={allowShares} onChange={setAllowShares} disabled={busy} />

        {phase.s === 'uploading' && (
          <div className="cl-info-box" role="status" aria-live="polite">
            <div>{t(phase.label, { p: phase.pct ?? 0 })}</div>
            {phase.pct !== null && <div className="cl-progress" style={{ marginTop: 8 }}><span style={{ width: `${phase.pct}%` }} /></div>}
            <button className="cl-btn cl-btn-ghost cl-btn-sm" onClick={() => abortRef.current?.()}>{t('app.cancel')}</button>
          </div>
        )}
        {phase.s === 'processing' && <div className="cl-info-box" role="status"><Spinner /> {t('publish.processing')}</div>}
        {phase.s === 'error' && <div className="cl-error-box" role="alert"><p>{phase.message}</p>{(phase.code || phase.requestId) && <p className="cl-xs cl-error-reference">Référence : {phase.code || 'UPLOAD_ERROR'}{phase.requestId ? ` · ${phase.requestId}` : ''}</p>}</div>}

        <div className="cl-row cl-publish-actions" style={{ paddingBottom: 24 }}>
          <button className="cl-btn cl-btn-secondary cl-grow" onClick={() => submit(false)} disabled={busy || !canSubmit}><Icon name="creation/draft" size={20} />{t('publish.saveDraft')}</button>
          <button className="cl-btn cl-btn-primary cl-grow" onClick={() => submit(true)} disabled={busy || !canSubmit}>{phase.s === 'error' ? t('publish.retry') : t('publish.publish')}</button>
        </div>
      </div>
    </div>
  );
}
