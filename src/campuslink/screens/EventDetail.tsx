import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useT, formatDate } from '../i18n';
import { Icon } from '../ui/Icon';
import { ErrorState, MenuItem, Sheet, Spinner, TopBar, UserRow, Verified, errorMessage } from '../ui/kit';
import { useCl } from '../context';
import { del, get, post, put } from '../lib/api';
import type { ClEvent, MiniUser } from '../lib/types';

export default function EventDetail() {
  const { id = '' } = useParams();
  const { t, lang } = useT();
  const nav = useNavigate();
  const { toast, openReport } = useCl();
  const [e, setE] = useState<ClEvent | null>(null);
  const [error, setError] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [people, setPeople] = useState<{ items: MiniUser[]; hidden: boolean; total: number } | null>(null);

  const load = useCallback(() => {
    setError(null);
    get<{ event: ClEvent }>(`/events/${id}`).then((r) => setE(r.event)).catch(setError);
    get<{ items: MiniUser[]; hidden: boolean; total: number }>(`/events/${id}/participants`).then(setPeople).catch(() => setPeople(null));
  }, [id]);
  useEffect(load, [load]);

  if (error) return <div className="cl-main"><TopBar title={t('events.title')} /><ErrorState error={error} onRetry={load} /></div>;
  if (!e) return <div className="cl-main"><TopBar title={t('events.title')} /><Spinner /></div>;

  const full = Boolean(e.capacity && e.participantCount >= e.capacity);
  const open = e.status === 'SCHEDULED' && e.timeline !== 'PAST';
  const toggle = async () => {
    setBusy(true);
    try {
      const r = e.viewer.going ? await del<{ going: boolean; participantCount: number }>(`/events/${id}/participation`) : await put<{ going: boolean; participantCount: number }>(`/events/${id}/participation`);
      setE({ ...e, participantCount: r.participantCount, viewer: { ...e.viewer, going: r.going } });
      get(`/events/${id}/participants`).then(setPeople).catch(() => {});
    } catch (err) { toast(errorMessage(err, t), 'error'); } finally { setBusy(false); }
  };
  const cancel = async () => {
    setMenu(false);
    const reason = window.prompt(t('events.cancelReason'));
    if (reason === null) return;
    try { await post(`/events/${id}/cancel`, { reason }); load(); } catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  const safeUrl = /^https:\/\//i.test(e.onlineUrl) ? e.onlineUrl : '';

  return (
    <div className="cl-main">
      <TopBar title={t('events.title')} right={<button className="cl-iconbtn" aria-label={t('app.more')} onClick={() => setMenu(true)}><Icon name="navigation/more-vertical" /></button>} />
      {e.coverUrl && <img src={e.coverUrl} alt="" style={{ width: '100%', maxHeight: 200, objectFit: 'cover', display: 'block' }} />}
      <div className="cl-page cl-col">
        <div className="cl-row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <span className="cl-tag">{t(`events.type.${e.eventType}`)}</span>
          {e.isOfficial && e.institution && <span className="cl-tag cl-tag-green">{t('events.official')}</span>}
          {e.timeline === 'CANCELLED' && <span className="cl-tag cl-tag-red">{t('events.cancelled')}</span>}
          {e.timeline === 'ONGOING' && <span className="cl-tag cl-tag-green">{t('events.ongoing')}</span>}
          {e.timeline === 'PAST' && <span className="cl-tag">{t('events.ended')}</span>}
        </div>
        <h2 className="cl-h2">{e.title}</h2>
        <div className="cl-col" style={{ gap: 6 }}>
          <span className="cl-row" style={{ gap: 8 }}><Icon name="system/calendar" size={18} />{formatDate(e.startsAt, lang, true)}{e.endsAt ? ` → ${formatDate(e.endsAt, lang, true)}` : ''}</span>
          <span className="cl-row" style={{ gap: 8 }}><Icon name={e.mode === 'ONLINE' ? 'education/online' : 'education/location'} size={18} />{t(`events.mode.${e.mode}`)}{e.location ? ` · ${e.location}` : ''}</span>
          {e.viewer.going && safeUrl && e.mode !== 'IN_PERSON' && <a href={safeUrl} target="_blank" rel="noopener noreferrer" className="cl-row" style={{ gap: 8, color: 'var(--cl-green)' }}><Icon name="engagement/link" size={18} />{t('events.onlineLink')}</a>}
          {!e.viewer.going && e.mode !== 'IN_PERSON' && <span className="cl-xs">{t('events.linkAfterJoin')}</span>}
          <span className="cl-row" style={{ gap: 8 }}><Icon name="education/users" size={18} />{t('events.participants', { n: e.participantCount })}{e.capacity ? ` · ${t('events.capacity', { n: e.capacity })}` : ''}</span>
        </div>
        <div className="cl-row" style={{ gap: 8 }}>
          <span className="cl-small">{t('events.organizer')}</span>
          <Link to={`/campuslink/u/${e.organizer.handle}`} className="cl-row" style={{ gap: 4 }}><b>{e.organizer.displayName}</b>{e.organizer.isVerified && <Verified size={14} />}</Link>
          {e.institution && <Link className="cl-tag" to={`/campuslink/institution/${e.institution.id}`}>{e.institution.name}</Link>}
          {e.community && <Link className="cl-tag" to={`/campuslink/c/${e.community.slug}`}>{e.community.name}</Link>}
        </div>
        {open && (
          <button className={`cl-btn ${e.viewer.going ? 'cl-btn-secondary' : 'cl-btn-primary'} cl-btn-block`} onClick={toggle} disabled={busy || (!e.viewer.going && full)} aria-pressed={e.viewer.going}>
            {e.viewer.going ? t('events.notGoing') : full ? t('events.full') : t('events.going')}
          </button>
        )}
        {e.description && <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{e.description}</p>}
        {e.rules && <><h3 className="cl-section-title">{t('communities.rules')}</h3><p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{e.rules}</p></>}
        <h3 className="cl-section-title">{t('events.participantsTitle')}</h3>
        {!people ? <Spinner /> : people.hidden ? <p className="cl-small">{t('events.participantsHidden')}</p> : people.items.length === 0 ? <p className="cl-small">{t('events.noParticipants')}</p> : null}
      </div>
      {people && !people.hidden && people.items.map((u) => <UserRow key={u.id} user={u} onClick={() => nav(`/campuslink/u/${u.handle}`)} />)}

      {menu && (
        <Sheet title={e.title} onClose={() => setMenu(false)}>
          <MenuItem icon="engagement/link" label={t('post.copyLink')} onClick={() => { setMenu(false); navigator.clipboard?.writeText(`${window.location.origin}/campuslink/e/${e.id}`).then(() => toast(t('post.linkCopied'))); }} />
          {e.viewer.canManage && e.status === 'SCHEDULED' && <MenuItem icon="profile/edit" label={t('events.edit')} onClick={() => nav(`/campuslink/e/${e.id}/edit`)} />}
          {e.viewer.canManage && e.status === 'SCHEDULED' && <MenuItem icon="navigation/close" label={t('events.cancel')} danger onClick={cancel} />}
          <MenuItem icon="moderation/flag" label={t('events.report')} onClick={() => { setMenu(false); openReport({ targetType: 'EVENT', targetId: e.id }); }} />
        </Sheet>
      )}
    </div>
  );
}
