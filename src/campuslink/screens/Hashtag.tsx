import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { del, get, put, qs } from '../lib/api';
import type { Post } from '../lib/types';
import { useCl } from '../context';
import { useT } from '../i18n';
import { Empty, ErrorState, Spinner, TopBar, errorMessage } from '../ui/kit';
import { PostGrid } from '../ui/PostGrid';

export default function Hashtag() {
  const { tag = '' } = useParams();
  const { t } = useT();
  const { toast } = useCl();
  const [items, setItems] = useState<Post[] | null>(null);
  const [following, setFollowing] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<any>(null);
  const load = (c: string | null = null) => {
    get(`/hashtags/${encodeURIComponent(tag)}${qs({ cursor: c })}`).then((r) => {
      setItems((x) => (c && x ? [...x, ...r.items] : r.items)); setFollowing(r.following); setCursor(r.nextCursor);
    }).catch(setError);
  };
  useEffect(() => { setItems(null); load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [tag]);
  const toggle = async () => {
    try { if (following) await del(`/hashtags/${encodeURIComponent(tag)}/follow`); else await put(`/hashtags/${encodeURIComponent(tag)}/follow`); setFollowing(!following); }
    catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  return (
    <>
      <TopBar title={`#${tag}`} right={<button className={`cl-btn cl-btn-sm ${following ? 'cl-btn-secondary' : 'cl-btn-primary'}`} style={{ marginRight: 8 }} onClick={toggle} aria-pressed={following}>{following ? t('discover.unfollowTag') : t('discover.followTag')}</button>} />
      {error ? <ErrorState error={error} onRetry={() => load()} /> : !items ? <Spinner /> : items.length === 0 ? <Empty icon="search/hashtag" title={t('discover.noResults', { q: `#${tag}` })} /> : (
        <>
          <PostGrid items={items} />
          {cursor && <div className="cl-page" style={{ paddingTop: 12 }}><button className="cl-btn cl-btn-ghost cl-btn-block" onClick={() => load(cursor)}>{t('app.loadMore')}</button></div>}
        </>
      )}
    </>
  );
}
