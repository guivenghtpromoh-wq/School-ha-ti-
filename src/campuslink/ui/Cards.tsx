import { useNavigate } from 'react-router-dom';
import type { ClEvent, Community } from '../lib/types';
import { formatDate, useT } from '../i18n';
import { Icon } from './Icon';

export function CommunityRow({ c }: { c: Community }) {
  const nav = useNavigate();
  const { t } = useT();
  return (
    <button className="cl-item" onClick={() => nav(`/campuslink/c/${c.slug}`)}>
      <span className="cl-avatar" style={{ width: 48, height: 48, borderRadius: 8 }}>
        {c.coverUrl ? <img src={c.coverUrl} alt="" /> : <Icon name={c.kind === 'CLUB' ? 'education/club' : 'education/community'} />}
      </span>
      <span className="cl-grow">
        <b className="cl-ellipsis" style={{ display: 'block' }}>{c.name}</b>
        <span className="cl-small">{t(`communities.kind.${c.kind}`)} · {t('communities.members', { n: c.memberCount })}{c.institution ? ` · ${c.institution.name}` : ''}</span>
      </span>
      {c.viewer.status === 'ACTIVE' && <span className="cl-tag cl-tag-green">{t(`communities.role.${c.viewer.role || 'MEMBER'}`)}</span>}
      {c.viewer.status === 'PENDING' && <span className="cl-tag">{t('communities.pending')}</span>}
    </button>
  );
}

export function EventRow({ e }: { e: ClEvent }) {
  const nav = useNavigate();
  const { t, lang } = useT();
  const d = new Date(e.startsAt);
  return (
    <button className="cl-item" onClick={() => nav(`/campuslink/e/${e.id}`)}>
      <span className="cl-avatar" style={{ width: 48, height: 48, borderRadius: 8, flexDirection: 'column', lineHeight: 1.1 }}>
        <b style={{ color: 'var(--cl-text)', fontSize: 16 }}>{d.getDate()}</b>
        <span style={{ fontSize: 11 }}>{d.toLocaleDateString(lang === 'ht' ? 'fr-HT' : lang, { month: 'short' })}</span>
      </span>
      <span className="cl-grow">
        <b className="cl-ellipsis" style={{ display: 'block' }}>{e.title}</b>
        <span className="cl-small">{formatDate(e.startsAt, lang, true)} · {t(`events.mode.${e.mode}`)}{e.location ? ` · ${e.location}` : ''}</span>
      </span>
      {e.timeline === 'CANCELLED' ? <span className="cl-tag cl-tag-red">{t('events.cancelled')}</span>
        : e.timeline === 'ONGOING' ? <span className="cl-tag cl-tag-green">{t('events.ongoing')}</span>
        : e.viewer.going ? <span className="cl-tag cl-tag-green"><Icon name="system/check" size={14} /></span> : null}
    </button>
  );
}
