import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../i18n';
import { Icon } from '../ui/Icon';
import { Empty, ErrorState, Spinner, Tabs, TopBar } from '../ui/kit';
import { EventRow } from '../ui/Cards';
import { get } from '../lib/api';
import type { ClEvent } from '../lib/types';

type Scope = 'upcoming' | 'institution' | 'mine' | 'past';

export default function Events() {
  const { t } = useT();
  const [scope, setScope] = useState<Scope>('upcoming');
  const [items, setItems] = useState<ClEvent[] | null>(null);
  const [error, setError] = useState<any>(null);
  const load = () => { setItems(null); setError(null); get<{ items: ClEvent[] }>(`/events?scope=${scope}`).then((r) => setItems(r.items)).catch((e) => { setError(e); setItems([]); }); };
  useEffect(load, [scope]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="cl-main">
      <TopBar title={t('events.title')} right={<Link to="/campuslink/events/new" className="cl-iconbtn" aria-label={t('events.create')}><Icon name="system/plus" /></Link>} />
      <Tabs<Scope> label={t('events.title')} value={scope} onChange={setScope} items={[
        { id: 'upcoming', label: t('events.upcoming') }, { id: 'institution', label: t('events.institution') }, { id: 'mine', label: t('events.mine') }, { id: 'past', label: t('events.past') },
      ]} />
      {items === null ? <Spinner /> : error ? <ErrorState error={error} onRetry={load} /> : items.length === 0 ? (
        <Empty icon="education/event" title={t('events.empty')} action={scope !== 'past' ? <Link to="/campuslink/events/new" className="cl-btn cl-btn-primary">{t('events.create')}</Link> : undefined} />
      ) : items.map((e) => <EventRow key={e.id} e={e} />)}
    </div>
  );
}
