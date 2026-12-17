import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { get } from '../lib/api';
import type { Post } from '../lib/types';
import { useCl } from '../context';
import { useT } from '../i18n';
import { Icon } from '../ui/Icon';
import { ErrorState, Spinner } from '../ui/kit';
import { PostSlide } from './PostSlide';

/** Lien direct vers une publication: le serveur applique les mêmes règles de visibilité que dans le fil. */
export default function PostDetail() {
  const { id = '' } = useParams();
  const { t } = useT();
  const nav = useNavigate();
  const { settings } = useCl();
  const [post, setPost] = useState<Post | null>(null);
  const [error, setError] = useState<any>(null);
  const [muted, setMuted] = useState(settings.startMuted !== false);
  const load = () => { setError(null); get(`/posts/${id}`).then((r) => setPost(r.post)).catch(setError); };
  useEffect(() => { setPost(null); load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [id]);
  return (
    <div style={{ position: 'absolute', inset: 0, background: '#000' }}>
      <button className="cl-iconbtn" style={{ position: 'absolute', top: 6, left: 6, zIndex: 7, color: '#fff' }} aria-label={t('app.back')} onClick={() => (window.history.length > 1 ? nav(-1) : nav('/campuslink'))}>
        <Icon name="navigation/back" />
      </button>
      {error ? <div style={{ background: 'var(--cl-bg)', height: '100%', paddingTop: 56 }}><ErrorState error={error} onRetry={load} /></div>
        : !post ? <div className="cl-slide"><Spinner /></div>
        : post.status !== 'AVAILABLE' ? (
          <div style={{ background: 'var(--cl-bg)', height: '100%', paddingTop: 72 }} className="cl-page cl-col">
            <span className="cl-tag cl-tag-yellow" style={{ alignSelf: 'flex-start' }}>{t(`post.status.${post.status}`)}</span>
            <h1 className="cl-h2">{post.title || t('publish.textPost')}</h1>
            {post.failureReason && <div className="cl-error-box">{post.failureReason}</div>}
            {post.viewer.isOwner && post.status === 'DRAFT' && <button className="cl-btn cl-btn-primary" onClick={() => nav(`/campuslink/create?draft=${post.id}`)}>{t('app.edit')}</button>}
          </div>
        ) : (
          <div className="cl-feed" style={{ scrollSnapType: 'none' }}>
            <PostSlide post={post} active near={false} muted={muted} setMuted={setMuted} onChange={setPost} onRemove={() => nav('/campuslink')} />
          </div>
        )}
    </div>
  );
}
