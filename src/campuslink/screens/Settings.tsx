import { useEffect, useState } from 'react';
import { Link, Route, Routes, useNavigate } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext';
import { useT, formatDate, LOCALES } from '../i18n';
import { Icon } from '../ui/Icon';
import { Empty, ErrorState, Field, Spinner, Switch, TopBar, UserRow, errorMessage } from '../ui/kit';
import { useCl } from '../context';
import { del, get, post } from '../lib/api';
import type { MiniUser } from '../lib/types';

const CATEGORIES = ['EDUCATION', 'SCIENCES', 'TECHNOLOGY', 'CULTURE', 'SPORT', 'ART', 'MUSIC', 'SCHOOL_LIFE', 'OTHER'];

export default function Settings() {
  return (
    <Routes>
      <Route index element={<SettingsHome />} />
      <Route path="privacy" element={<Privacy />} />
      <Route path="playback" element={<Playback />} />
      <Route path="notifications" element={<NotificationsSettings />} />
      <Route path="recommendations" element={<Recommendations />} />
      <Route path="language" element={<Language />} />
      <Route path="blocks" element={<Blocks />} />
      <Route path="hidden" element={<Hidden />} />
      <Route path="reports" element={<MyReports />} />
      <Route path="sanctions" element={<Sanctions />} />
      <Route path="*" element={<ErrorState error={{ status: 404 }} />} />
    </Routes>
  );
}

function Row({ to, icon, label, sub }: { to: string; icon: string; label: string; sub?: string }) {
  return (
    <Link to={to} className="cl-item">
      <Icon name={icon} />
      <span className="cl-grow"><span style={{ display: 'block' }}>{label}</span>{sub && <span className="cl-xs">{sub}</span>}</span>
      <Icon name="system/chevron-right" size={18} />
    </Link>
  );
}

function SettingsHome() {
  const { t } = useT();
  const { me } = useCl();
  const caps = me?.capabilities;
  return (
    <div className="cl-main">
      <TopBar title={t('settings.title')} />
      <section className="cl-section">
        <h2 className="cl-section-title" style={{ padding: '0 16px' }}>{t('settings.account')}</h2>
        {/* Aucun changement de mot de passe ou d'identifiants ici: tout passe par School Haïti. */}
        <p className="cl-small" style={{ padding: '0 16px', margin: '0 0 8px' }}>{t('settings.accountBody')}</p>
        <a href="/" className="cl-item"><Icon name="education/school" /><span className="cl-grow">{t('settings.openSchool')}</span><Icon name="system/chevron-right" size={18} /></a>
        <Row to="/campuslink/me/edit" icon="profile/edit" label={t('profile.edit')} />
      </section>
      <section className="cl-section">
        <Row to="privacy" icon="profile/lock" label={t('settings.privacy')} />
        <Row to="notifications" icon="system/bell" label={t('settings.notifications')} />
        <Row to="playback" icon="video/data-saver" label={t('settings.playback')} />
        <Row to="recommendations" icon="system/why" label={t('settings.recommendations')} />
        <Row to="language" icon="system/language" label={t('settings.language')} />
      </section>
      <section className="cl-section">
        <h2 className="cl-section-title" style={{ padding: '0 16px' }}>{t('settings.safety')}</h2>
        <Row to="blocks" icon="security/block" label={t('settings.blocks')} />
        <Row to="hidden" icon="engagement/eye-hide" label={t('settings.hidden')} />
        <Row to="reports" icon="moderation/flag" label={t('settings.myReports')} />
        <Row to="sanctions" icon="moderation/appeal" label={t('settings.sanctions')} />
      </section>
      {(caps?.canModerate || caps?.isPlatformAdmin || me?.profile?.institution) && (
        <section className="cl-section">
          {me?.profile?.institution && <Row to={`/campuslink/institution/${me.profile.institution.id}`} icon="education/school" label={t('settings.institution')} />}
          {caps?.canModerate && <Row to="/campuslink/moderation" icon="moderation/shield" label={t('settings.moderation')} />}
          {caps?.isPlatformAdmin && <Row to="/campuslink/admin" icon="security/audit" label={t('settings.admin')} />}
        </section>
      )}
    </div>
  );
}

function useSetting() {
  const { settings, updateSettings, toast } = useCl();
  const { t } = useT();
  const set = async (body: Record<string, any>) => {
    try { await updateSettings(body); } catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  return { s: settings as Record<string, any>, set };
}

function Choice({ label, value, options, onChange, hint, disabledOptions = [] }: { label: string; value: string; options: string[]; onChange: (v: string) => void; hint?: string; disabledOptions?: string[] }) {
  const { t } = useT();
  return (
    <fieldset className="cl-field" style={{ border: 0, padding: '8px 16px', margin: 0 }}>
      <legend style={{ marginBottom: 8 }}>{label}</legend>
      <div className="cl-chips" style={{ flexWrap: 'wrap' }}>
        {options.map((o) => <button key={o} className="cl-chip" aria-pressed={value === o} disabled={disabledOptions.includes(o)} onClick={() => onChange(o)}>{t(`settings.opt.${o}`)}</button>)}
      </div>
      {hint && <p className="cl-hint">{hint}</p>}
    </fieldset>
  );
}

function Privacy() {
  const { t } = useT();
  const { me } = useCl();
  const { s, set } = useSetting();
  const minor = Boolean(me?.capabilities.isMinor);
  return (
    <div className="cl-main">
      <TopBar title={t('settings.privacy')} />
      <Choice label={t('settings.whoCanMessage')} value={s.whoCanMessage} options={['EVERYONE', 'FOLLOWERS', 'MUTUAL', 'NOBODY']} disabledOptions={minor ? ['EVERYONE'] : []} hint={minor ? t('settings.minorMessages') : undefined} onChange={(v) => set({ whoCanMessage: v })} />
      <div className="cl-page"><Switch label={t('settings.allowRequests')} hint={t('settings.allowRequestsHint')} checked={Boolean(s.allowMessageRequests) && !minor} disabled={minor} onChange={(v) => set({ allowMessageRequests: v })} /></div>
      <Choice label={t('settings.whoCanComment')} value={s.whoCanComment} options={['EVERYONE', 'FOLLOWERS', 'NOBODY']} onChange={(v) => set({ whoCanComment: v })} />
      <Choice label={t('settings.whoCanMention')} value={s.whoCanMention} options={['EVERYONE', 'FOLLOWERS', 'NOBODY']} disabledOptions={minor ? ['EVERYONE'] : []} onChange={(v) => set({ whoCanMention: v })} />
      <div className="cl-page"><Switch label={t('settings.showActivity')} hint={t('settings.showActivityHint')} checked={Boolean(s.showActivity)} onChange={(v) => set({ showActivity: v })} /></div>
    </div>
  );
}

function Playback() {
  const { t } = useT();
  const { s, set } = useSetting();
  return (
    <div className="cl-main">
      <TopBar title={t('settings.playback')} />
      <div className="cl-page cl-col" style={{ gap: 0 }}>
        <Switch label={t('settings.dataSaver')} hint={t('settings.dataSaverHint')} checked={Boolean(s.dataSaver)} onChange={(v) => set({ dataSaver: v })} />
        <Switch label={t('settings.autoplay')} checked={Boolean(s.autoplay)} disabled={Boolean(s.dataSaver)} onChange={(v) => set({ autoplay: v })} />
        <Switch label={t('settings.autoplayCellular')} checked={Boolean(s.autoplayCellular)} disabled={Boolean(s.dataSaver) || !s.autoplay} onChange={(v) => set({ autoplayCellular: v })} />
        <Switch label={t('settings.preloadNext')} checked={Boolean(s.preloadNext)} disabled={Boolean(s.dataSaver)} onChange={(v) => set({ preloadNext: v })} />
        <Switch label={t('settings.startMuted')} checked={Boolean(s.startMuted)} onChange={(v) => set({ startMuted: v })} />
        <Switch label={t('settings.captionsDefault')} checked={Boolean(s.captionsDefault)} onChange={(v) => set({ captionsDefault: v })} />
        <Switch label={t('settings.reduceMotion')} checked={Boolean(s.reduceMotion)} onChange={(v) => set({ reduceMotion: v })} />
      </div>
      <fieldset className="cl-field" style={{ border: 0, padding: '8px 16px', margin: 0 }}>
        <legend style={{ marginBottom: 8 }}>{t('settings.quality')}</legend>
        <div className="cl-chips">{['AUTO', 'LOW', 'HIGH'].map((q) => <button key={q} className="cl-chip" aria-pressed={s.videoQuality === q} onClick={() => set({ videoQuality: q })}>{t(`settings.quality.${q}`)}</button>)}</div>
        <p className="cl-hint">{t('settings.qualityHint')}</p>
      </fieldset>
      <div className="cl-page">
        <Field label={`${t('settings.textScale')} (${s.textScale || 100} %)`} htmlFor="st-scale">
          <input id="st-scale" type="range" min={85} max={150} step={5} value={s.textScale || 100} onChange={(e) => set({ textScale: Number(e.target.value) })} />
        </Field>
      </div>
    </div>
  );
}

function NotificationsSettings() {
  const { t } = useT();
  const { s, set } = useSetting();
  const keys = ['notifLikes', 'notifComments', 'notifFollows', 'notifMessages', 'notifCommunities', 'notifEvents'];
  return (
    <div className="cl-main">
      <TopBar title={t('settings.notifications')} />
      <div className="cl-page cl-col" style={{ gap: 0 }}>
        {keys.map((k) => <Switch key={k} label={t(`settings.${k}`)} checked={s[k] !== false} onChange={(v) => set({ [k]: v })} />)}
        <Switch label={t('settings.hideLockscreen')} hint={t('settings.hideLockscreenHint')} checked={s.hideLockscreenContent !== false} onChange={(v) => set({ hideLockscreenContent: v })} />
        <div className="cl-info-box cl-small" style={{ marginTop: 12 }}>{t('settings.pushUnavailable')}</div>
        <p className="cl-hint">{t('settings.securityAlways')}</p>
      </div>
    </div>
  );
}

function Recommendations() {
  const { t, lang } = useT();
  const { s, set } = useSetting();
  const { toast, reloadMe } = useCl();
  const interests: string[] = s.declaredInterests || [];
  const langs: string[] = s.preferredLanguages || [];
  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const reset = async () => {
    if (!window.confirm(t('settings.resetRecoConfirm'))) return;
    try { await post('/me/recommendations/reset'); await reloadMe(); toast(t('settings.resetRecoDone')); } catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  return (
    <div className="cl-main">
      <TopBar title={t('settings.recommendations')} />
      <div className="cl-page cl-col">
        <p className="cl-small" style={{ margin: 0 }}>{t('settings.recoExplain')}</p>
        <fieldset className="cl-field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend style={{ marginBottom: 8 }}>{t('settings.interests')}</legend>
          <div className="cl-chips" style={{ flexWrap: 'wrap' }}>
            {CATEGORIES.map((c) => <button key={c} className="cl-chip" aria-pressed={interests.includes(c)} onClick={() => set({ declaredInterests: toggle(interests, c) })}>{t(`cat.${c}`)}</button>)}
          </div>
        </fieldset>
        <fieldset className="cl-field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend style={{ marginBottom: 8 }}>{t('settings.preferredLanguages')}</legend>
          <div className="cl-chips">
            {['fr', 'ht', 'en'].map((l) => <button key={l} className="cl-chip" aria-pressed={langs.includes(l)} onClick={() => set({ preferredLanguages: toggle(langs, l) })}>{t(`lang.${l}`)}</button>)}
          </div>
        </fieldset>
        <Link to="../hidden" relative="path" className="cl-item"><Icon name="engagement/eye-hide" /><span className="cl-grow">{t('settings.hidden')}</span><Icon name="system/chevron-right" size={18} /></Link>
        <button className="cl-btn cl-btn-secondary" onClick={reset}><Icon name="system/refresh" size={18} />{t('settings.resetReco')}</button>
        {s.recommendationsResetAt && <p className="cl-xs" style={{ margin: 0 }}>{t('settings.lastReset', { date: formatDate(s.recommendationsResetAt, lang) })}</p>}
      </div>
    </div>
  );
}

function Language() {
  const { t } = useT();
  const { language, setLanguage } = useLanguage();
  return (
    <div className="cl-main">
      <TopBar title={t('settings.language')} />
      <div className="cl-page cl-col">
        <p className="cl-small" style={{ margin: 0 }}>{t('settings.languageHint')}</p>
        <div role="radiogroup" aria-label={t('settings.language')} className="cl-col" style={{ gap: 0 }}>
          {Object.keys(LOCALES).map((code) => (
            <button key={code} role="radio" aria-checked={language === code} className="cl-item" onClick={() => setLanguage(code as any)}>
              <span className="cl-grow">{t(`lang.${code}`)}</span>{language === code && <Icon name="system/check" />}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function PeopleList({ title, url, empty, action, actionLabel }: { title: string; url: string; empty: string; action: (u: MiniUser) => Promise<any>; actionLabel: string }) {
  const { t } = useT();
  const nav = useNavigate();
  const { toast } = useCl();
  const [items, setItems] = useState<MiniUser[] | null>(null);
  const [error, setError] = useState<any>(null);
  const load = () => get<{ items: MiniUser[] }>(url).then((r) => setItems(r.items)).catch((e) => { setError(e); setItems([]); });
  useEffect(() => { load(); }, [url]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (u: MiniUser) => { try { await action(u); setItems((l) => l?.filter((x) => x.id !== u.id) || l); } catch (err) { toast(errorMessage(err, t), 'error'); } };
  return (
    <div className="cl-main">
      <TopBar title={title} />
      {items === null ? <Spinner /> : error ? <ErrorState error={error} /> : items.length === 0 ? <Empty icon="system/info" title={empty} /> : items.map((u) => (
        <UserRow key={u.id} user={u} onClick={() => nav(`/campuslink/u/${u.handle}`)} right={<button className="cl-btn cl-btn-secondary cl-btn-sm" onClick={() => run(u)}>{actionLabel}</button>} />
      ))}
    </div>
  );
}
function Blocks() {
  const { t } = useT();
  return <PeopleList title={t('settings.blocks')} url="/blocks" empty={t('settings.noBlocks')} actionLabel={t('profile.unblock')} action={(u) => del(`/users/${u.id}/block`)} />;
}
function Hidden() {
  const { t } = useT();
  return <PeopleList title={t('settings.hidden')} url="/hidden-creators" empty={t('settings.noHidden')} actionLabel={t('settings.unhide')} action={(u) => del(`/users/${u.id}/hide`)} />;
}

function MyReports() {
  const { t, lang } = useT();
  const [items, setItems] = useState<any[] | null>(null);
  const [error, setError] = useState<any>(null);
  useEffect(() => { get<{ items: any[] }>('/reports/mine').then((r) => setItems(r.items)).catch((e) => { setError(e); setItems([]); }); }, []);
  return (
    <div className="cl-main">
      <TopBar title={t('settings.myReports')} />
      {items === null ? <Spinner /> : error ? <ErrorState error={error} /> : items.length === 0 ? <Empty icon="moderation/flag" title={t('settings.noReports')} /> : items.map((r) => (
        <div key={r.id} className="cl-item">
          <Icon name="moderation/flag" />
          <span className="cl-grow">
            <span style={{ display: 'block' }}>{t(`report.t.${r.targetType}`)} · {t(`report.r.${r.reason}`)}</span>
            <span className="cl-xs">{formatDate(r.createdAt, lang)}{r.updatedAt && r.updatedAt !== r.createdAt ? ` · ${t('settings.updated', { d: formatDate(r.updatedAt, lang) })}` : ''}</span>
          </span>
          <span className={`cl-tag ${r.status === 'RESOLVED' ? 'cl-tag-green' : r.status === 'REJECTED' ? 'cl-tag-red' : 'cl-tag-yellow'}`}>{t(`report.s.${r.status}`)}</span>
        </div>
      ))}
    </div>
  );
}

function Sanctions() {
  const { t, lang } = useT();
  const { toast } = useCl();
  const [data, setData] = useState<{ accountStatus: string; restrictedUntil: string | null; items: any[] } | null>(null);
  const [error, setError] = useState<any>(null);
  const [appealFor, setAppealFor] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => get('/me/sanctions').then(setData).catch(setError);
  useEffect(() => { load(); }, []);
  const send = async () => {
    if (!appealFor) return;
    setBusy(true);
    try { await post('/appeals', { actionId: appealFor, message }); toast(t('settings.appealSent')); setAppealFor(null); setMessage(''); load(); }
    catch (err) { toast(errorMessage(err, t), 'error'); } finally { setBusy(false); }
  };
  return (
    <div className="cl-main">
      <TopBar title={t('settings.sanctions')} />
      {error ? <ErrorState error={error} onRetry={load} /> : !data ? <Spinner /> : (
        <>
          {data.accountStatus !== 'ACTIVE' && (
            <div className="cl-error-box" style={{ margin: 16 }}>
              {t(`settings.status.${data.accountStatus}`)}{data.restrictedUntil ? ` — ${t('settings.until', { d: formatDate(data.restrictedUntil, lang, true) })}` : ''}
            </div>
          )}
          {data.items.length === 0 ? <Empty icon="moderation/shield-check" title={t('settings.noSanctions')} /> : data.items.map((a) => (
            <div key={a.id} className="cl-panel cl-col" style={{ margin: '8px 16px', gap: 6 }}>
              <div className="cl-row" style={{ justifyContent: 'space-between' }}>
                <b>{t(`mod.a.${a.action}`)}</b><span className="cl-xs">{formatDate(a.createdAt, lang)}</span>
              </div>
              <span className="cl-small">{t(`report.t.${a.targetType}`)} · {a.reason}</span>
              {a.appeal && <span className={`cl-tag ${a.appeal.status === 'OVERTURNED' ? 'cl-tag-green' : a.appeal.status === 'UPHELD' ? 'cl-tag-red' : 'cl-tag-yellow'}`} style={{ alignSelf: 'flex-start' }}>{t(`appeal.s.${a.appeal.status}`)}</span>}
              {a.appeal?.decisionReason && <span className="cl-small">{a.appeal.decisionReason}</span>}
              {a.canAppeal && appealFor !== a.id && <button className="cl-btn cl-btn-secondary cl-btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => { setAppealFor(a.id); setMessage(''); }}><Icon name="moderation/appeal" size={16} />{t('settings.appeal')}</button>}
              {appealFor === a.id && (
                <div className="cl-col" style={{ gap: 8 }}>
                  <Field label={`${t('settings.appealMessage')} (${message.length}/2000)`} htmlFor={`ap-${a.id}`}><textarea id={`ap-${a.id}`} rows={4} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
                  <div className="cl-row"><button className="cl-btn cl-btn-ghost cl-grow" onClick={() => setAppealFor(null)}>{t('app.cancel')}</button><button className="cl-btn cl-btn-primary cl-grow" disabled={busy || message.trim().length < 10} onClick={send}>{t('app.send')}</button></div>
                </div>
              )}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
