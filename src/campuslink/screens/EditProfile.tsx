import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useT } from '../i18n';
import { Icon } from '../ui/Icon';
import { Avatar, Field, Spinner, Switch, TopBar, errorMessage } from '../ui/kit';
import { useCl } from '../context';
import { patch, uploadMedia } from '../lib/api';
import { prepareImageUpload } from '../lib/media';

export default function EditProfile() {
  const { t } = useT();
  const nav = useNavigate();
  const { me, reloadMe, toast } = useCl();
  const p = me?.profile;
  const minor = Boolean(me?.capabilities.isMinor);
  const [displayName, setDisplayName] = useState(p?.displayName || '');
  const [handle, setHandle] = useState(p?.handle || '');
  const [bio, setBio] = useState(p?.bio || '');
  const [links, setLinks] = useState<{ label: string; url: string }[]>(p?.links || []);
  const [isPrivate, setIsPrivate] = useState(Boolean(p?.isPrivate));
  const [showInstitution, setShowInstitution] = useState(p?.showInstitution ?? true);
  const [showRole, setShowRole] = useState(p?.showRole ?? true);
  const [avatar, setAvatar] = useState<{ id: string | null; url: string | null } | undefined>(undefined);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { if (p) { setDisplayName(p.displayName); setHandle(p.handle); } }, [p?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p) return <div className="cl-main"><TopBar title={t('edit.title')} /><Spinner /></div>;

  const pickAvatar = async (file: File) => {
    setError('');
    setUploading(true);
    try {
      const image = await prepareImageUpload(file);
      const m = await uploadMedia(image.blob, 'AVATAR', { width: image.width, height: image.height }).promise;
      setAvatar({ id: m.id, url: m.url });
    } catch (err: any) {
      setError(err?.message === 'image_source_too_large' ? t('create.tooBig', { mb: 32 }) : err?.message === 'image_too_large_after_compression' ? t('create.tooBig', { mb: 8 }) : errorMessage(err, t));
    } finally { setUploading(false); }
  };

  const save = async () => {
    setSaving(true); setError('');
    const clean = links.map((l) => ({ label: l.label.trim(), url: l.url.trim() })).filter((l) => l.url);
    if (clean.some((l) => !/^https:\/\/[^\s]+\.[^\s]+/i.test(l.url))) { setError(t('edit.badLink')); setSaving(false); return; }
    const body: Record<string, any> = { bio, isPrivate, showInstitution, showRole };
    if (!p.isVerified) body.displayName = displayName.trim();
    if (handle.trim() !== p.handle) body.handle = handle.trim();
    if (!minor) body.links = clean;
    if (avatar !== undefined) body.avatarMediaId = avatar.id;
    try { await patch('/me/profile', body); await reloadMe(); toast(t('edit.saved')); nav(`/campuslink/u/${body.handle || p.handle}`, { replace: true }); }
    catch (err) { setError(errorMessage(err, t)); } finally { setSaving(false); }
  };

  const avatarUrl = avatar !== undefined ? avatar.url : p.avatarUrl;
  return (
    <div className="cl-main">
      <TopBar title={t('edit.title')} right={<button className="cl-btn cl-btn-primary cl-btn-sm" style={{ marginRight: 8 }} onClick={save} disabled={saving || uploading}>{saving ? t('app.loading') : t('app.save')}</button>} />
      <div className="cl-page cl-col">
        <div className="cl-row" style={{ gap: 16 }}>
          <Avatar url={avatarUrl} name={displayName} size={80} />
          <div className="cl-col" style={{ gap: 8 }}>
            <label className="cl-btn cl-btn-secondary cl-btn-sm" style={{ cursor: 'pointer' }}>
              {uploading ? <span className="cl-spinner" /> : <Icon name="media/upload" size={18} />}{uploading ? 'Téléversement…' : t('edit.photo')}
              <input type="file" accept="image/*" className="cl-sr" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) pickAvatar(f); }} />
            </label>
            {avatar !== undefined && <span className="cl-xs" role="status">Photo sélectionnée. Appuie sur « Enregistrer » pour l’appliquer.</span>}
            {avatarUrl && <button className="cl-btn cl-btn-ghost cl-btn-sm" onClick={() => setAvatar({ id: null, url: null })}>{t('edit.removePhoto')}</button>}
          </div>
        </div>
        {error && <div className="cl-error-box" role="alert">{error}</div>}
        <div className="cl-info-box cl-small">{t('edit.identityHint')}</div>
        {minor && <div className="cl-info-box cl-small"><Icon name="moderation/shield-check" size={16} /> {t('edit.minorHint')}</div>}
        <Field label={t('edit.displayName')} htmlFor="ed-name" hint={p.isVerified ? t('edit.verifiedLocked') : undefined}>
          <input id="ed-name" value={displayName} maxLength={60} disabled={p.isVerified} onChange={(e) => setDisplayName(e.target.value)} />
        </Field>
        <Field label={t('edit.handle')} htmlFor="ed-handle" hint={t('edit.handleHint')}>
          <input id="ed-handle" value={handle} maxLength={30} pattern="[a-zA-Z0-9_]{3,30}" autoCapitalize="none" onChange={(e) => setHandle(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))} />
        </Field>
        <Field label={`${t('edit.bio')} (${bio.length}/300)`} htmlFor="ed-bio">
          <textarea id="ed-bio" rows={3} maxLength={300} value={bio} onChange={(e) => setBio(e.target.value)} />
        </Field>
        {!minor && (
          <fieldset className="cl-field" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend style={{ marginBottom: 8 }}>{t('edit.links')}</legend>
            {links.map((l, i) => (
              <div key={i} className="cl-row" style={{ gap: 8, marginBottom: 8 }}>
                <input aria-label={t('edit.linkLabel')} placeholder={t('edit.linkLabel')} maxLength={40} value={l.label} onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} style={{ width: '35%' }} />
                <input aria-label={t('edit.linkUrl')} placeholder={t('edit.linkUrl')} type="url" maxLength={300} value={l.url} onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} className="cl-grow" />
                <button className="cl-iconbtn" aria-label={t('app.delete')} onClick={() => setLinks(links.filter((_, j) => j !== i))}><Icon name="system/trash" size={18} /></button>
              </div>
            ))}
            {links.length < 3 && <button className="cl-btn cl-btn-ghost cl-btn-sm" onClick={() => setLinks([...links, { label: '', url: 'https://' }])}><Icon name="system/plus" size={18} />{t('edit.addLink')}</button>}
          </fieldset>
        )}
        <Switch label={t('edit.private')} hint={minor ? t('edit.minorPrivate') : t('edit.privateHint')} checked={isPrivate || minor} disabled={minor} onChange={setIsPrivate} />
        <Switch label={t('edit.showInstitution')} checked={showInstitution} onChange={setShowInstitution} />
        <Switch label={t('edit.showRole')} checked={showRole} onChange={setShowRole} />
      </div>
    </div>
  );
}
