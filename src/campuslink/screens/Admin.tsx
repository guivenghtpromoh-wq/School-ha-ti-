import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useT, formatCount, formatDate } from '../i18n';
import { Icon } from '../ui/Icon';
import { Empty, ErrorState, Field, Sheet, Spinner, Tabs, TopBar, UserRow, errorMessage } from '../ui/kit';
import { useCl } from '../context';
import { del, get, post, put, qs } from '../lib/api';

/**
 * Administration CampusLink. Réservée aux comptes disposant de la permission explicite `campuslink.admin`
 * (vérifiée côté serveur). Toutes les statistiques proviennent de requêtes réelles ; aucun message privé n'est lisible.
 */
type TabId = 'stats' | 'users' | 'moderators' | 'institutions' | 'communities' | 'audit';

export default function Admin() {
  const { t } = useT();
  const nav = useNavigate();
  const { me } = useCl();
  const [tab, setTab] = useState<TabId>('stats');
  if (!me?.capabilities.isPlatformAdmin) {
    return <div className="cl-main"><TopBar title={t('admin.title')} onBack={() => nav('/campuslink')} /><Empty icon="moderation/shield" title={t('admin.noPermission')} /></div>;
  }
  return (
    <div className="cl-main">
      <TopBar title={t('admin.title')} onBack={() => nav('/campuslink')} right={<Link className="cl-iconbtn" to="/campuslink/moderation" aria-label={t('modc.title')}><Icon name="moderation/queue" /></Link>} />
      <div style={{ overflowX: 'auto' }}>
        <Tabs label={t('admin.title')} value={tab} onChange={(v) => setTab(v as TabId)} items={[
          { id: 'stats', label: t('admin.stats') }, { id: 'users', label: t('admin.users') }, { id: 'moderators', label: t('admin.moderators') },
          { id: 'institutions', label: t('admin.institutions') }, { id: 'communities', label: t('admin.communities') }, { id: 'audit', label: t('admin.audit') },
        ]} />
      </div>
      {tab === 'stats' && <Stats />}
      {tab === 'users' && <Users />}
      {tab === 'moderators' && <Moderators />}
      {tab === 'institutions' && <Institutions />}
      {tab === 'communities' && <CommunitiesAdmin />}
      {tab === 'audit' && <Audit />}
    </div>
  );
}

function useLoad<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<any>(null);
  const load = useCallback(() => { setError(null); get<T>(path).then(setData).catch(setError); }, [path]);
  useEffect(load, [load]);
  return { data, error, load };
}

const STAT_KEYS = ['profiles', 'minor_profiles', 'restricted', 'suspended', 'active_viewers_7d', 'active_creators_30d', 'posts_7d', 'comments_7d', 'communities', 'upcoming_events', 'messages_7d', 'pending_appeals'];

function Stats() {
  const { t, lang } = useT();
  const { data, error, load } = useLoad<any>('/admin/stats');
  if (error) return <ErrorState error={error} onRetry={load} />;
  if (!data) return <Spinner />;
  const breakdown = (title: string, obj: Record<string, number>, prefix: string) => (
    <>
      <h2 className="cl-section-title">{title}</h2>
      {Object.keys(obj).length === 0 ? <p className="cl-small">{t('admin.noData')}</p> : Object.entries(obj).map(([k, n]) => (
        <div key={k} className="cl-row" style={{ justifyContent: 'space-between', minHeight: 32 }}><span>{t(`${prefix}${k}`)}</span><b>{formatCount(n, lang)}</b></div>
      ))}
    </>
  );
  return (
    <div className="cl-page cl-col">
      <p className="cl-hint" style={{ margin: 0 }}>{t('admin.statsNote')}</p>
      <div className="cl-stats" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
        {STAT_KEYS.map((k) => (
          <div key={k} className="cl-stat cl-panel"><b style={{ fontSize: 22 }}>{formatCount(data[k] ?? 0, lang)}</b><span className="cl-small">{t(`admin.st.${k}`)}</span></div>
        ))}
      </div>
      {breakdown(t('admin.postsByStatus'), data.postsByStatus || {}, 'post.status.')}
      {breakdown(t('admin.reportsByStatus'), data.reportsByStatus || {}, 'report.s.')}
      {breakdown(t('admin.reasons30d'), Object.fromEntries((data.reportReasons30d || []).map((r: any) => [r.reason, r.n])), 'report.r.')}
      <button className="cl-btn cl-btn-secondary" onClick={load}><Icon name="system/refresh" size={18} />{t('app.retry')}</button>
    </div>
  );
}

/** Feuille demandant un motif obligatoire (journalisé) avant une action d'administration. */
function ReasonSheet({ title, withDays, onClose, onSubmit }: { title: string; withDays?: boolean; onClose: () => void; onSubmit: (reason: string, days?: number) => Promise<void> }) {
  const { t } = useT();
  const { toast } = useCl();
  const [reason, setReason] = useState('');
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try { await onSubmit(reason.trim(), withDays ? days : undefined); toast(t('app.saved')); onClose(); }
    catch (err) { toast(errorMessage(err, t), 'error'); } finally { setBusy(false); }
  };
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="cl-col" style={{ padding: 16 }}>
        {withDays && <Field label={t('modc.days')} htmlFor="ad-days"><input id="ad-days" type="number" min={1} max={90} value={days} onChange={(e) => setDays(Math.max(1, Math.min(90, Number(e.target.value) || 1)))} /></Field>}
        <Field label={t('admin.reasonPrompt')} htmlFor="ad-reason"><textarea id="ad-reason" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <button className="cl-btn cl-btn-primary cl-btn-block" disabled={busy || reason.trim().length < 5} onClick={submit}>{t('app.confirm')}</button>
      </div>
    </Sheet>
  );
}

function SearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useT();
  return (
    <div style={{ padding: '8px 16px' }}>
      <label className="cl-sr" htmlFor="ad-q">{t('admin.search')}</label>
      <input id="ad-q" type="search" placeholder={t('admin.search')} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function useDebounced(v: string, ms = 300) {
  const [d, setD] = useState(v);
  useEffect(() => { const h = setTimeout(() => setD(v), ms); return () => clearTimeout(h); }, [v, ms]);
  return d;
}

function Users() {
  const { t, lang } = useT();
  const nav = useNavigate();
  const { toast } = useCl();
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const { data, error, load } = useLoad<{ items: any[] }>(`/admin/users${qs({ q: dq || undefined })}`);
  const [sheet, setSheet] = useState<{ user: any; status: 'ACTIVE' | 'RESTRICTED' | 'SUSPENDED' } | null>(null);
  const verify = async (u: any) => {
    try { await post(`/admin/users/${u.id}/verify`, { verified: !u.isVerified }); toast(t('app.saved')); load(); } catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  return (
    <>
      <SearchBox value={q} onChange={setQ} />
      {error ? <ErrorState error={error} onRetry={load} /> : !data ? <Spinner /> : data.items.length === 0 ? <Empty icon="search/search" title={t('admin.noResults')} /> : data.items.map((u) => (
        <div key={u.id} style={{ borderBottom: '1px solid var(--cl-border)' }}>
          <UserRow user={u} onClick={() => nav(`/campuslink/u/${u.handle}`)} sub={
            <span className="cl-xs">{[u.institution, u.schoolRole, u.isMinor ? t('modc.minor') : null, t(`settings.status.${u.accountStatus}`), `${formatCount(u.posts, lang)} ${t('profile.posts')}`, u.reports ? t('modc.reports', { n: u.reports }) : null].filter(Boolean).join(' · ')}{u.restrictedUntil ? ` · ${t('settings.until', { d: formatDate(u.restrictedUntil, lang) })}` : ''}</span>
          } />
          <div className="cl-row" style={{ gap: 6, padding: '0 16px 8px', flexWrap: 'wrap' }}>
            <button className="cl-btn cl-btn-secondary cl-btn-sm" onClick={() => verify(u)}>{u.isVerified ? t('admin.unverify') : t('admin.verify')}</button>
            {u.accountStatus !== 'ACTIVE' && <button className="cl-btn cl-btn-secondary cl-btn-sm" onClick={() => setSheet({ user: u, status: 'ACTIVE' })}>{t('admin.reactivate')}</button>}
            {u.accountStatus !== 'RESTRICTED' && <button className="cl-btn cl-btn-secondary cl-btn-sm" onClick={() => setSheet({ user: u, status: 'RESTRICTED' })}>{t('admin.restrict')}</button>}
            {u.accountStatus !== 'SUSPENDED' && <button className="cl-btn cl-btn-danger cl-btn-sm" onClick={() => setSheet({ user: u, status: 'SUSPENDED' })}>{t('admin.suspend')}</button>}
          </div>
        </div>
      ))}
      {sheet && (
        <ReasonSheet title={`@${sheet.user.handle}`} withDays={sheet.status !== 'ACTIVE'} onClose={() => setSheet(null)}
          onSubmit={async (reason, days) => { await post(`/admin/users/${sheet.user.id}/status`, { status: sheet.status, reason, days }); load(); }} />
      )}
    </>
  );
}

function Moderators() {
  const { t, lang } = useT();
  const { toast } = useCl();
  const { data, error, load } = useLoad<{ items: any[] }>('/admin/moderators');
  const [userId, setUserId] = useState('');
  const [scope, setScope] = useState<'GLOBAL' | 'ORGANIZATION'>('ORGANIZATION');
  const [orgId, setOrgId] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    try { await put('/admin/moderators', { userId: userId.trim(), scope, organizationId: scope === 'ORGANIZATION' && orgId.trim() ? orgId.trim() : undefined }); toast(t('app.saved')); setUserId(''); setOrgId(''); load(); }
    catch (err) { toast(errorMessage(err, t), 'error'); } finally { setBusy(false); }
  };
  const revoke = async (m: any) => {
    if (!window.confirm(t('admin.revokeConfirm'))) return;
    try { await del('/admin/moderators', { userId: m.userId, scope: m.scope, organizationId: m.organizationId || undefined }); load(); } catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  return (
    <div className="cl-page cl-col">
      <p className="cl-hint" style={{ margin: 0 }}>{t('admin.modHint')}</p>
      <div className="cl-panel cl-col">
        <b>{t('admin.addModerator')}</b>
        <Field label={t('admin.userId')} htmlFor="am-user"><input id="am-user" value={userId} onChange={(e) => setUserId(e.target.value)} autoComplete="off" /></Field>
        <div className="cl-chips" role="radiogroup" aria-label={t('modc.scope')}>
          {(['ORGANIZATION', 'GLOBAL'] as const).map((s) => <button key={s} role="radio" aria-checked={scope === s} aria-pressed={scope === s} className="cl-chip" onClick={() => setScope(s)}>{t(`modc.scope.${s}`)}</button>)}
        </div>
        {scope === 'ORGANIZATION' && <Field label={t('admin.orgId')} hint={t('admin.orgIdHint')} htmlFor="am-org"><input id="am-org" value={orgId} onChange={(e) => setOrgId(e.target.value)} autoComplete="off" /></Field>}
        <button className="cl-btn cl-btn-primary" disabled={busy || !userId.trim()} onClick={add}>{t('admin.addModerator')}</button>
      </div>
      {error ? <ErrorState error={error} onRetry={load} /> : !data ? <Spinner /> : data.items.length === 0 ? <p className="cl-small">{t('admin.noModerators')}</p> : data.items.map((m) => (
        <div key={`${m.userId}-${m.scope}-${m.organizationId}`} className="cl-item">
          <Icon name="moderation/shield" />
          <span className="cl-grow"><b>{m.fullName}</b>{m.handle ? ` · @${m.handle}` : ''}<br /><span className="cl-xs">{t(`modc.scope.${m.scope}`)}{m.institution ? ` · ${m.institution}` : ''} · {formatDate(m.since, lang)}</span></span>
          <button className="cl-btn cl-btn-secondary cl-btn-sm" onClick={() => revoke(m)}>{t('admin.revoke')}</button>
        </div>
      ))}
    </div>
  );
}

function Institutions() {
  const { t, lang } = useT();
  const { toast } = useCl();
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const { data, error, load } = useLoad<{ items: any[] }>(`/admin/institutions${qs({ q: dq || undefined })}`);
  const [sheet, setSheet] = useState<{ org: any; status: 'ACTIVE' | 'SUSPENDED' } | null>(null);
  const verify = async (o: any) => {
    try { await post(`/admin/institutions/${o.id}/verify`, { verified: !o.isVerified }); toast(t('app.saved')); load(); } catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  return (
    <>
      <SearchBox value={q} onChange={setQ} />
      {error ? <ErrorState error={error} onRetry={load} /> : !data ? <Spinner /> : data.items.length === 0 ? <Empty icon="search/search" title={t('admin.noResults')} /> : data.items.map((o) => (
        <div key={o.id} className="cl-item" style={{ flexWrap: 'wrap' }}>
          <Icon name="education/school" />
          <span className="cl-grow">
            <Link to={`/campuslink/i/${o.id}`}><b>{o.name}</b></Link>{o.isVerified && <> <Icon name="profile/verified" size={14} /></>}<br />
            <span className="cl-xs">{formatCount(o.members, lang)} {t('admin.members')} · {formatCount(o.publishers, lang)} {t('admin.publishers')} · {o.spaceStatus === 'SUSPENDED' ? t('admin.spaceSuspended') : t('admin.spaceActive')}</span>
          </span>
          <button className="cl-btn cl-btn-secondary cl-btn-sm" onClick={() => verify(o)}>{o.isVerified ? t('admin.unverify') : t('admin.verify')}</button>
          <button className={`cl-btn ${o.spaceStatus === 'SUSPENDED' ? 'cl-btn-secondary' : 'cl-btn-danger'} cl-btn-sm`} onClick={() => setSheet({ org: o, status: o.spaceStatus === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED' })}>{o.spaceStatus === 'SUSPENDED' ? t('admin.reactivate') : t('admin.suspend')}</button>
        </div>
      ))}
      {sheet && <ReasonSheet title={sheet.org.name} onClose={() => setSheet(null)} onSubmit={async (reason) => { await post(`/admin/institutions/${sheet.org.id}/status`, { status: sheet.status, reason }); load(); }} />}
    </>
  );
}

const COMMUNITY_STATUSES = ['ACTIVE', 'RESTRICTED', 'ARCHIVED', 'REMOVED'] as const;

function CommunitiesAdmin() {
  const { t, lang } = useT();
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const { data, error, load } = useLoad<{ items: any[] }>(`/admin/communities${qs({ q: dq || undefined })}`);
  const [sheet, setSheet] = useState<{ c: any; status: (typeof COMMUNITY_STATUSES)[number] } | null>(null);
  return (
    <>
      <SearchBox value={q} onChange={setQ} />
      {error ? <ErrorState error={error} onRetry={load} /> : !data ? <Spinner /> : data.items.length === 0 ? <Empty icon="search/search" title={t('admin.noResults')} /> : data.items.map((c) => (
        <div key={c.id} style={{ borderBottom: '1px solid var(--cl-border)', padding: '8px 16px' }}>
          <Link to={`/campuslink/c/${c.slug}`}><b>{c.name}</b></Link>
          <div className="cl-xs">{[t(`communities.kind.${c.kind}`), c.institution, `${formatCount(c.members, lang)} ${t('admin.members')}`, c.reports ? t('modc.reports', { n: c.reports }) : null, t(`admin.cstatus.${c.status}`)].filter(Boolean).join(' · ')}</div>
          <div className="cl-row" style={{ gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
            {COMMUNITY_STATUSES.filter((s) => s !== c.status).map((s) => (
              <button key={s} className={`cl-btn ${s === 'REMOVED' ? 'cl-btn-danger' : 'cl-btn-secondary'} cl-btn-sm`} onClick={() => setSheet({ c, status: s })}>{t(`admin.cset.${s}`)}</button>
            ))}
          </div>
        </div>
      ))}
      {sheet && <ReasonSheet title={sheet.c.name} onClose={() => setSheet(null)} onSubmit={async (reason) => { await post(`/admin/communities/${sheet.c.id}/status`, { status: sheet.status, reason }); load(); }} />}
    </>
  );
}

function Audit() {
  const { t, lang } = useT();
  const [action, setAction] = useState('');
  const da = useDebounced(action);
  const [items, setItems] = useState<any[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<any>(null);
  const fetchPage = useCallback(async (c: string | null) => {
    try {
      const r = await get<{ items: any[]; nextCursor: string | null }>(`/admin/audit${qs({ action: da || undefined, cursor: c || undefined })}`);
      setItems((prev) => (c && prev ? [...prev, ...r.items] : r.items)); setCursor(r.nextCursor);
    } catch (err) { setError(err); setItems((p) => p || []); }
  }, [da]);
  useEffect(() => { setItems(null); setError(null); fetchPage(null); }, [fetchPage]);
  return (
    <>
      <div style={{ padding: '8px 16px' }}>
        <label className="cl-sr" htmlFor="ad-action">{t('admin.auditFilter')}</label>
        <input id="ad-action" type="search" placeholder={t('admin.auditFilter')} value={action} onChange={(e) => setAction(e.target.value)} />
      </div>
      {error && <ErrorState error={error} onRetry={() => { setError(null); fetchPage(null); }} />}
      {items === null ? <Spinner /> : items.length === 0 ? <Empty icon="security/audit" title={t('admin.noAudit')} /> : (
        <>
          {items.map((a) => (
            <div key={a.id} style={{ borderBottom: '1px solid var(--cl-border)', padding: '8px 16px' }}>
              <div className="cl-row" style={{ justifyContent: 'space-between', gap: 8 }}><code style={{ fontSize: 13 }}>{a.action}</code><span className="cl-xs">{formatDate(a.createdAt, lang, true)}</span></div>
              <div className="cl-xs">{a.actor?.name || '—'}{a.actor?.scope ? ` (${a.actor.scope})` : ''} · {a.entityType} {a.entityId}{a.result && a.result !== 'SUCCESS' ? ` · ${a.result}` : ''}</div>
              {a.reason && <div className="cl-small">{a.reason}</div>}
            </div>
          ))}
          {cursor && <div style={{ padding: 16 }}><button className="cl-btn cl-btn-secondary cl-btn-block" onClick={() => fetchPage(cursor)}>{t('app.loadMore')}</button></div>}
        </>
      )}
    </>
  );
}
