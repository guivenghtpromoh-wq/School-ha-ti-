import { useNavigate } from 'react-router-dom';
import type { Post } from '../lib/types';
import { formatCount, formatDuration, useT } from '../i18n';
import { Icon } from './Icon';

export function PostGrid({ items, showStatus = false }: { items: Post[]; showStatus?: boolean }) {
  const nav = useNavigate();
  const { t, lang } = useT();
  return (
    <div className="cl-grid">
      {items.map((p) => (
        <button key={p.id} className="cl-thumb" onClick={() => nav(`/campuslink/p/${p.id}`)} aria-label={p.title || p.description.slice(0, 80) || p.author.displayName}>
          {p.cover ? <img src={p.cover.url} alt="" loading="lazy" />
            : p.kind === 'IMAGE' && p.media ? <img src={p.media.url} alt="" loading="lazy" />
            : p.kind === 'VIDEO' && p.media ? <video src={`${p.media.url}#t=0.5`} preload="metadata" muted playsInline />
            : <div className="cl-thumb-text">{(p.title || p.description).slice(0, 140)}</div>}
          <span className="cl-thumb-meta">
            {showStatus && p.status !== 'AVAILABLE' ? <span className="cl-tag cl-tag-yellow">{t(`post.status.${p.status}`)}</span> : (
              <><Icon name="video/play" size={14} />{formatCount(p.counts.views, lang)}{p.durationMs ? ` · ${formatDuration(p.durationMs)}` : ''}</>
            )}
          </span>
          {p.visibility === 'PRIVATE' && <span style={{ position: 'absolute', top: 6, right: 6 }}><Icon name="profile/lock" size={16} /></span>}
        </button>
      ))}
    </div>
  );
}
