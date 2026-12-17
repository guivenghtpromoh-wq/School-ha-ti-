import { useCallback, useEffect, useState } from 'react';
import { Link, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { useT, formatDate } from '../i18n';
import { Icon } from '../ui/Icon';
import { Empty, ErrorState, Field, Spinner, Tabs, TopBar, errorMessage } from '../ui/kit';
import { useCl } from '../context';
import { get, post } from '../lib/api';

/** Espace de modération séparé. L'accès est vérifié côté serveur (requireModerator) à chaque requête. */
export default function Moderation() {
  return (
    <Routes>
      <Route index element={<Queue />} />
      <Route path="r/:id" element={<ReportDetail />} />
      <Route path="*" element={<ErrorState error={{ status: 404 }} />} />
    </Routes>
  );
}

const STATUSES = ['OPEN', 'RECEIVED', 'IN_REVIEW', 'ACTION_REQUIRED', 'RESOLVED', 'REJECTED', 'APPEALED'] as const;
const ACTIONS = ['DISMISS', 'REMOVE_CONTENT', 'RESTORE_CONTENT', 'WARN_USER', 'RESTRICT_USER', 'SUSPEND_USER', 'REINSTATE_USER'] as const;

interface Overview { scopes: { scope: string; organizationId?: string; organizationName?: string }[]; reports: Record<string, number>; pendingAppeals: number; canSuspend: boolean }

function useOverview() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<any>(null);
  const load = useCallback(() => { setError(null); get<Overview>('/moderation/overview').then(setData).catch(setError); }, []);
  useEffect(load, [load]);
  return { data, error, load };
}

function Queue() {
  const { t, lang } = useT();
  const nav = useNavigate();
  const { me } = useCl();
  const { data, error, load } = useOverview();
  const [tab, setTab] = useState<'queue' | 'appeals'>('queue');
  const [status, setStatus] = useState<(typeof STATUSES)[number]>('OPEN');
  const [items, setItems] = useState<any[] | null>(null);
  const [listError, setListError] = useState<any>(null);

  useEffect(() => {
    if (!data || tab !== 'queue') return;
    setItems(null); setListError(null);
    get<{ items: any[] }>(`/moderation/reports?status=${status}`).then((r) => setItems(r.items)).catch((e) => { setListError(e); setItems([]); });
  }, [data, status, tab]);

  const back = me?.scope === 'PLATFORM' ? () => nav('/campuslink/admin') : undefined;
  if (error) return <div className="cl-main"><TopBar title={t('modc.title')} onBack={back} />{error.status === 403 ? <Empty icon="moderation/shield" title={t('admin.noPermission')} /> : <ErrorState error={error} onRetry={load} />}</div>;
  if (!data) return <div className="cl-main"><TopBar title={t('modc.title')} onBack={back} /><Spinner /></div>;

  const open = (data.reports.RECEIVED || 0) + (data.reports.IN_REVIEW || 0) + (data.reports.ACTION_REQUIRED || 0);
  return (
    <div className="cl-main">
      <TopBar title={t('modc.title')} onBack={back} />
      <div className="cl-page cl-col" style={{ gap: 8 }}>
        <div className="cl-row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <span className="cl-small">{t('modc.scope')} :</span>
          {data.scopes.map((s, i) => <span key={i} className="cl-tag">{t(`modc.scope.${s.scope}`)}{s.organizationName ? ` · ${s.organizationName}` : ''}</span>)}
        </div>
        <div className="cl-info-box cl-xs"><Icon name="messaging/lock-chat" size={14} /> {t('modc.privacyNote')}</div>
      </div>
      <Tabs label={t('modc.title')} value={tab} onChange={(v) => setTab(v as 'queue' | 'appeals')} items={[{ id: 'queue', label: t('modc.queue'), badge: open }, { id: 'appeals', label: t('modc.appeals'), badge: data.pendingAppeals }]} />
      {tab === 'queue' ? (
        <>
          <div className="cl-chips" role="group" aria-label={t('modc.queue')} style={{ padding: '8px 16px', overflowX: 'auto' }}>
            {STATUSES.map((s) => <button key={s} className="cl-chip" aria-pressed={status === s} onClick={() => setStatus(s)}>{s === 'OPEN' ? t('modc.open') : t(`report.s.${s}`)}{s !== 'OPEN' && data.reports[s] ? ` (${data.reports[s]})` : ''}</button>)}
          </div>
          {items === null ? <Spinner /> : listError ? <ErrorState error={listError} /> : items.length === 0 ? <Empty icon="moderation/queue" title={t('modc.empty')} /> : items.map((r) => (
            <Link key={r.id} to={`r/${r.id}`} className="cl-item">
              <Icon name="moderation/flag" />
              <span className="cl-grow">
                <span className="cl-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <b>{t(`report.r.${r.reason}`)}</b><span className="cl-small">· {t(`report.t.${r.targetType}`)}</span>
                  {r.priority > 0 && <span className="cl-tag cl-tag-red">{t('modc.priority')}</span>}
                  {r.owner?.isMinor && <span className="cl-tag cl-tag-yellow">{t('modc.minor')}</span>}
                </span>
                <span className="cl-xs">{formatDate(r.createdAt, lang, true)} · {t('modc.reports', { n: r.totalReports })}{r.institution ? ` · ${r.institution}` : ''}{r.owner ? ` · @${r.owner.handle}` : ''}</span>
              </span>
              <span className="cl-tag">{t(`report.s.${r.status}`)}</span>
            </Link>
          ))}
        </>
      ) : <Appeals onDone={load} />}
    </div>
  );
}

function ReportDetail() {
  const { id = '' } = useParams();
  const { t, lang } = useT();
  const nav = useNavigate();
  const { toast } = useCl();
  const { data: overview } = useOverview();
  const [d, setD] = useState<any>(null);
  const [error, setError] = useState<any>(null);
  const [action, setAction] = useState<(typeof ACTIONS)[number]>('DISMISS');
  const [reason, setReason] = useState('');
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { setError(null); get(`/moderation/reports/${id}`).then(setD).catch(setError); }, [id]);
  useEffect(load, [load]);

  if (error) return <div className="cl-main"><TopBar title={t('modc.title')} onBack={() => nav('/campuslink/moderation')} /><ErrorState error={error} onRetry={load} /></div>;
  if (!d) return <div className="cl-main"><TopBar title={t('modc.title')} onBack={() => nav('/campuslink/moderation')} /><Spinner /></div>;

  const r = d.report; const target = d.target;
  const closed = !['RECEIVED', 'IN_REVIEW', 'ACTION_REQUIRED'].includes(r.status);
  const allowed = ACTIONS.filter((a) => (a !== 'SUSPEND_USER' || overview?.canSuspend) && (r.targetType !== 'MESSAGE' || ['DISMISS', 'WARN_USER', 'RESTRICT_USER', 'SUSPEND_USER'].includes(a)));
  const setStatus = async (status: 'IN_REVIEW' | 'ACTION_REQUIRED') => {
    try { await post(`/moderation/reports/${id}/status`, { status }); load(); } catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  const decide = async () => {
    setBusy(true);
    try {
      await post(`/moderation/reports/${id}/decision`, { action, reason: reason.trim(), days: action === 'RESTRICT_USER' || action === 'SUSPEND_USER' ? days : undefined });
      toast(t('modc.applied')); load();
    } catch (err) { toast(errorMessage(err, t), 'error'); } finally { setBusy(false); }
  };

  return (
    <div className="cl-main">
      <TopBar title={`${t('report.title')} · ${t(`report.t.${r.targetType}`)}`} onBack={() => nav('/campuslink/moderation')} />
      <div className="cl-page cl-col">
        <div className="cl-row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <span className="cl-tag">{t(`report.s.${r.status}`)}</span>
          <span className="cl-tag cl-tag-yellow">{t(`report.r.${r.reason}`)}</span>
          {r.priority > 0 && <span className="cl-tag cl-tag-red">{t('modc.priority')}</span>}
          <span className="cl-xs">{formatDate(r.createdAt, lang, true)}</span>
        </div>
        {r.details && <div className="cl-panel"><p className="cl-small" style={{ margin: 0 }}>{t('report.details')}</p><p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{r.details}</p></div>}

        <h2 className="cl-section-title">{t('modc.target')}</h2>
        {!target ? <p className="cl-small">{t('modc.targetGone')}</p> : (
          <div className="cl-panel cl-col" style={{ gap: 6 }}>
            {r.targetType === 'POST' && (
              <>
                {target.mediaUrl && target.kind === 'VIDEO' && <video src={target.mediaUrl} controls preload="metadata" style={{ width: '100%', maxHeight: 360, background: '#000' }} />}
                {target.mediaUrl && target.kind === 'IMAGE' && <img src={target.mediaUrl} alt="" style={{ maxWidth: '100%', maxHeight: 360 }} />}
                <b>{target.title}</b><p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{target.description}</p>
                <span className="cl-xs">{t(`post.status.${target.status}`)} · {t(`post.vis.${target.visibility}`)}</span>
              </>
            )}
            {r.targetType === 'COMMENT' && <><p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{target.body}</p><Link className="cl-small" to={`/campuslink/p/${target.postId}`}>{t('modc.openPost')}</Link></>}
            {r.targetType === 'PROFILE' && <><b>{target.displayName} · @{target.handle}</b><p style={{ margin: 0 }}>{target.bio}</p><span className="cl-xs">{target.accountStatus}</span></>}
            {r.targetType === 'COMMUNITY' && <><b>{target.name}</b><p style={{ margin: 0 }}>{target.description}</p></>}
            {r.targetType === 'EVENT' && <><b>{target.title}</b><p style={{ margin: 0 }}>{target.description}</p></>}
            {r.targetType === 'MESSAGE' && <p className="cl-small" style={{ margin: 0 }}>{target.note}</p>}
          </div>
        )}
        {r.evidence && (
          <>
            <h2 className="cl-section-title">{t('modc.evidence')}</h2>
            <pre className="cl-panel" style={{ whiteSpace: 'pre-wrap', margin: 0, fontFamily: 'inherit' }}>{r.evidence}</pre>
          </>
        )}
        {d.ownerHistory.length > 0 && (
          <>
            <h2 className="cl-section-title">{t('modc.history')}</h2>
            {d.ownerHistory.map((h: any, i: number) => <div key={i} className="cl-small">{formatDate(h.createdAt, lang)} · {t(`mod.a.${h.action}`)} · {t(`report.t.${h.targetType}`)} — {h.reason}</div>)}
          </>
        )}
        {d.actions.length > 0 && (
          <>
            <h2 className="cl-section-title">{t('modc.actionsTaken')}</h2>
            {d.actions.map((a: any) => <div key={a.id} className="cl-small">{formatDate(a.createdAt, lang, true)} · {t(`mod.a.${a.action}`)} — {a.reason}</div>)}
          </>
        )}

        {!closed && (
          <>
            <div className="cl-row" style={{ gap: 8 }}>
              {r.status === 'RECEIVED' && <button className="cl-btn cl-btn-secondary cl-grow" onClick={() => setStatus('IN_REVIEW')}>{t('modc.take')}</button>}
              {r.status !== 'ACTION_REQUIRED' && <button className="cl-btn cl-btn-secondary cl-grow" onClick={() => setStatus('ACTION_REQUIRED')}>{t('modc.needsAction')}</button>}
            </div>
            <h2 className="cl-section-title">{t('modc.decision')}</h2>
            <div className="cl-chips" role="radiogroup" aria-label={t('modc.decision')} style={{ flexWrap: 'wrap' }}>
              {allowed.map((a) => <button key={a} role="radio" aria-checked={action === a} className="cl-chip" aria-pressed={action === a} onClick={() => setAction(a)}>{t(`mod.a.${a}`)}</button>)}
            </div>
            {(action === 'RESTRICT_USER' || action === 'SUSPEND_USER') && (
              <Field label={t('modc.days')} htmlFor="md-days"><input id="md-days" type="number" min={1} max={90} value={days} onChange={(e) => setDays(Math.max(1, Math.min(90, Number(e.target.value) || 1)))} /></Field>
            )}
            <Field label={t('modc.reasonField')} hint={t('modc.reasonHint')} htmlFor="md-reason"><textarea id="md-reason" rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
            <button className={`cl-btn ${action === 'DISMISS' ? 'cl-btn-secondary' : 'cl-btn-danger'} cl-btn-block`} disabled={busy || reason.trim().length < 5} onClick={decide}><Icon name="moderation/gavel" size={18} />{t('modc.apply')}</button>
          </>
        )}
      </div>
    </div>
  );
}

function Appeals({ onDone }: { onDone: () => void }) {
  const { t, lang } = useT();
  const { toast } = useCl();
  const [items, setItems] = useState<any[] | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const load = () => get<{ items: any[] }>('/moderation/appeals').then((r) => setItems(r.items)).catch(() => setItems([]));
  useEffect(() => { load(); }, []);
  const decide = async (id: string, decision: 'UPHELD' | 'OVERTURNED') => {
    try { await post(`/moderation/appeals/${id}/decide`, { decision, reason: (reasons[id] || '').trim() }); toast(t('modc.applied')); load(); onDone(); }
    catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  if (items === null) return <Spinner />;
  if (!items.length) return <Empty icon="moderation/appeal" title={t('modc.noAppeals')} />;
  return (
    <>
      <p className="cl-hint" style={{ padding: '8px 16px', margin: 0 }}>{t('modc.appealHint')}</p>
      {items.map((a) => (
        <div key={a.id} className="cl-panel cl-col" style={{ margin: '8px 16px', gap: 6 }}>
          <div className="cl-row" style={{ justifyContent: 'space-between' }}><b>{t(`mod.a.${a.action.action}`)} · {t(`report.t.${a.action.targetType}`)}</b><span className="cl-xs">{formatDate(a.createdAt, lang)}</span></div>
          <span className="cl-small">{t('modc.initialReason')} : {a.action.reason}</span>
          <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>@{a.user.handle} : {a.message}</p>
          <label className="cl-sr" htmlFor={`apr-${a.id}`}>{t('modc.reasonField')}</label>
          <textarea id={`apr-${a.id}`} rows={2} maxLength={1000} placeholder={t('modc.reasonField')} value={reasons[a.id] || ''} onChange={(e) => setReasons({ ...reasons, [a.id]: e.target.value })} />
          <div className="cl-row">
            <button className="cl-btn cl-btn-secondary cl-grow" disabled={(reasons[a.id] || '').trim().length < 5} onClick={() => decide(a.id, 'UPHELD')}>{t('modc.uphold')}</button>
            <button className="cl-btn cl-btn-primary cl-grow" disabled={(reasons[a.id] || '').trim().length < 5} onClick={() => decide(a.id, 'OVERTURNED')}>{t('modc.overturn')}</button>
          </div>
        </div>
      ))}
    </>
  );
}
