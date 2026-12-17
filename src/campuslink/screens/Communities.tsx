import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../i18n';
import { Icon } from '../ui/Icon';
import { Empty, ErrorState, Spinner, Tabs, TopBar } from '../ui/kit';
import { CommunityRow } from '../ui/Cards';
import { get, qs } from '../lib/api';
import type { Community } from '../lib/types';

type Tab = 'mine' | 'explore';
type Kind = 'ALL' | 'COMMUNITY' | 'CLUB';

export default function Communities() {
  const { t } = useT();
  const [tab, setTab] = useState<Tab>('mine');
  const [kind, setKind] = useState<Kind>('ALL');
  const [items, setItems] = useState<Community[] | null>(null);
  const [error, setError] = useState<any>(null);

  const load = () => {
    setItems(null); setError(null);
    get<{ items: Community[] }>(`/communities${qs({ mine: tab === 'mine' ? 1 : undefined, kind: kind === 'ALL' ? undefined : kind })}`)
      .then((r) => setItems(r.items)).catch((e) => { setError(e); setItems([]); });
  };
  useEffect(load, [tab, kind]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="cl-main">
      <TopBar title={t('communities.title')} right={<Link to="/campuslink/communities/new" className="cl-iconbtn" aria-label={t('communities.create')}><Icon name="system/plus" /></Link>} />
      <Tabs<Tab> label={t('communities.title')} value={tab} onChange={setTab} items={[{ id: 'mine', label: t('communities.mine') }, { id: 'explore', label: t('communities.explore') }]} />
      <div className="cl-chips" role="group" aria-label={t('communities.kindFilter')} style={{ padding: '8px 16px' }}>
        {(['ALL', 'COMMUNITY', 'CLUB'] as Kind[]).map((k) => (
          <button key={k} className="cl-chip" aria-pressed={kind === k} onClick={() => setKind(k)}>{k === 'ALL' ? t('inbox.cat.ALL') : t(`communities.kind.${k}`)}</button>
        ))}
      </div>
      {items === null ? <Spinner /> : error ? <ErrorState error={error} onRetry={load} /> : items.length === 0 ? (
        <Empty icon="education/community" title={tab === 'mine' ? t('communities.mineEmpty') : t('communities.empty')}
          action={<Link to="/campuslink/communities/new" className="cl-btn cl-btn-primary">{t('communities.create')}</Link>} />
      ) : items.map((c) => <CommunityRow key={c.id} c={c} />)}
    </div>
  );
}
