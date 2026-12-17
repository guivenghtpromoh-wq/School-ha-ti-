import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useT } from '../i18n';
import { Empty, ErrorState, Spinner, TopBar, UserRow, errorMessage } from '../ui/kit';
import { Icon } from '../ui/Icon';
import { useCl } from '../context';
import { del, get, post } from '../lib/api';
import type { FollowStatus, MiniUser } from '../lib/types';

type Row = MiniUser & { followStatus: FollowStatus };

export default function FollowList() {
  const { key = '', list = 'followers' } = useParams();
  const { t } = useT();
  const nav = useNavigate();
  const { toast } = useCl();
  const kind = list === 'following' ? 'following' : 'followers';
  const [q, setQ] = useState('');
  const [items, setItems] = useState<Row[] | null>(null);
  const [canRemove, setCanRemove] = useState(false);
  const [error, setError] = useState<any>(null);

  const load = (term = q) => {
    setError(null);
    get<{ items: Row[]; canRemove: boolean }>(`/users/${encodeURIComponent(key)}/${kind}${term ? `?q=${encodeURIComponent(term)}` : ''}`)
      .then((r) => { setItems(r.items); setCanRemove(r.canRemove); })
      .catch((e) => { setError(e); setItems([]); });
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setItems(null); load(''); setQ(''); }, [key, kind]);
  useEffect(() => { const id = window.setTimeout(() => load(q.trim()), 300); return () => window.clearTimeout(id); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = async (u: Row) => {
    try {
      const r = u.followStatus === 'NONE' ? await post<{ followStatus: FollowStatus }>(`/users/${u.id}/follow`) : await del<{ followStatus: FollowStatus }>(`/users/${u.id}/follow`);
      setItems((l) => l?.map((x) => (x.id === u.id ? { ...x, followStatus: r.followStatus } : x)) || l);
    } catch (err) { toast(errorMessage(err, t), 'error'); }
  };
  const remove = async (u: Row) => {
    if (!window.confirm(t('profile.removeFollowerConfirm', { name: u.displayName }))) return;
    try { await del(`/followers/${u.id}`); setItems((l) => l?.filter((x) => x.id !== u.id) || l); } catch (err) { toast(errorMessage(err, t), 'error'); }
  };

  return (
    <div className="cl-main">
      <TopBar title={kind === 'following' ? t('profile.following') : t('profile.followers')} />
      <div className="cl-page" style={{ paddingBottom: 8 }}>
        <label className="cl-row cl-field" style={{ gap: 8 }}>
          <span className="cl-sr">{t('discover.search')}</span><Icon name="search/search" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('discover.search')} style={{ flex: 1 }} />
        </label>
      </div>
      {items === null ? <Spinner /> : error ? <ErrorState error={error} onRetry={() => load()} /> : items.length === 0 ? <Empty icon="education/users" title={t('follow.empty')} /> : items.map((u) => (
        <UserRow key={u.id} user={u} onClick={() => nav(`/campuslink/u/${u.handle}`)} right={
          <span className="cl-row" style={{ gap: 8 }}>
            {u.followStatus !== 'SELF' && (
              <button className={`cl-btn cl-btn-sm ${u.followStatus === 'NONE' ? 'cl-btn-primary' : 'cl-btn-secondary'}`} onClick={() => toggle(u)}>
                {u.followStatus === 'ACCEPTED' ? t('profile.unfollow') : u.followStatus === 'PENDING' ? t('profile.requested') : t('profile.follow')}
              </button>
            )}
            {canRemove && <button className="cl-btn cl-btn-ghost cl-btn-sm" onClick={() => remove(u)}>{t('profile.removeFollower')}</button>}
          </span>
        } />
      ))}
    </div>
  );
}
