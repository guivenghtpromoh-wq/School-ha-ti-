import React, { useState } from 'react';
import { Icon } from '../icons/Icon';
import { iconCategories, icons, type IconName } from '../icons/library';
import { Avatar, Banner, ScreenHeader, Segmented, StateView, StatusRing, type StateKind } from '../components/primitives';
import { Bubble } from '../components/Bubble';
import type { UiMessage } from '../hooks/useMessagesData';
import { useMessagesLocale } from '../i18n/strings';

/**
 * Design Lab — development builds only (guarded by import.meta.env.DEV in MessagesApp and ProfileScreen).
 * Every sample below is an ILLUSTRATIVE fixture used to review visual states that the
 * current backend cannot produce yet (photos, voice notes, reactions…). Nothing here is
 * persisted, sent, or shown in production.
 */
const now = new Date();
const at = (min: number) => new Date(now.getTime() - min * 60000).toISOString();
const sample = (id: string, text: string, senderId: string, min: number, extra: Partial<UiMessage> = {}): UiMessage => ({
  id, conversationId: 'lab', senderId, ciphertext: '', iv: '', createdAt: at(min), env: { text }, localStatus: 'sent', isRead: true, ...extra,
});

const Photo: React.FC = () => (
  <div aria-label="Photo (exemple)" style={{ width: 240, maxWidth: '100%', aspectRatio: '4 / 3', borderRadius: 12, background: 'linear-gradient(135deg, #128C7E, #25D366 60%, #FFD279)', display: 'grid', placeItems: 'center', color: '#fff', marginBottom: 4 }}>
    <Icon name="photo" size={40} />
  </div>
);
const Video: React.FC = () => (
  <div aria-label="Vidéo (exemple)" style={{ position: 'relative', width: 240, maxWidth: '100%', aspectRatio: '16 / 9', borderRadius: 12, background: 'linear-gradient(135deg, #075E54, #111B21)', display: 'grid', placeItems: 'center', color: '#fff', marginBottom: 4 }}>
    <span style={{ width: 48, height: 48, borderRadius: 24, background: 'rgb(0 0 0 / 0.45)', display: 'grid', placeItems: 'center' }}><Icon name="play" size="primary" /></span>
    <span style={{ position: 'absolute', left: 8, bottom: 6, fontSize: 12, display: 'flex', gap: 4, alignItems: 'center' }}><Icon name="video" size="info" />0:42</span>
  </div>
);
const Voice: React.FC = () => (
  <div aria-label="Message vocal (exemple)" style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 220, padding: '4px 0' }}>
    <span style={{ width: 36, height: 36, borderRadius: 18, background: 'var(--shm-action)', color: '#fff', display: 'grid', placeItems: 'center' }}><Icon name="play" size="small" /></span>
    <svg width="140" height="28" viewBox="0 0 140 28" aria-hidden>
      {Array.from({ length: 28 }, (_, i) => { const h = 6 + Math.abs(Math.sin(i * 1.7)) * 18; return <rect key={i} x={i * 5} y={(28 - h) / 2} width="3" height={h} rx="1.5" fill="currentColor" opacity={i < 10 ? 0.9 : 0.35} />; })}
    </svg>
    <span className="shm-t-time">0:18</span>
  </div>
);

export const DesignLabScreen: React.FC = () => {
  const { t } = useMessagesLocale();
  const [section, setSection] = useState<'bubbles' | 'states' | 'icons' | 'status'>('bubbles');
  const me = 'me';
  const noop = () => undefined;
  const states: StateKind[] = ['empty', 'loading', 'error', 'offline', 'forbidden', 'dependency', 'noResults'];

  return (
    <div className="shm-screen shm-screen--grouped">
      <ScreenHeader back title="Design Lab" scrolled />
      <div className="shm-scroll shm-scroll--nav-pad">
        <Banner kind="warn" icon="alertCircle">{t('designLabNote')}</Banner>
        <div style={{ padding: '8px 0' }}>
          <Segmented<typeof section> label="Design Lab" value={section} onChange={setSection}
            options={[{ id: 'bubbles', label: 'Bulles' }, { id: 'states', label: 'États' }, { id: 'status', label: 'Statuts' }, { id: 'icons', label: `Icônes (${Object.keys(icons).length})` }]} />
        </div>

        {section === 'bubbles' && (
          <div className="shm-wallpaper-pattern" style={{ padding: '12px 0', minHeight: 400 }}>
            <div className="shm-day"><span className="shm-glass shm-glass--secondary">Exemple illustratif</span></div>
            <div className="shm-system"><p>Les messages sont chiffrés de bout en bout.</p></div>
            <Bubble msg={sample('1', 'Bonjour, la réunion des parents est confirmée pour jeudi à 15 h.', 'x', 40)} out={false} tail first senderName="Direction" onMenu={noop} />
            <Bubble msg={sample('2', 'Merci, je serai présent.', me, 38, { env: { text: 'Merci, je serai présent.', reply: { id: '1', n: 'Direction', x: 'Bonjour, la réunion des parents est confirmée…' } } })} out tail first onMenu={noop} reactions={['👍']} />
            <Bubble msg={sample('3', 'Voici la photo du tableau.', 'x', 30)} out={false} tail first media={<Photo />} onMenu={noop} />
            <Bubble msg={sample('4', '', me, 25)} out tail first media={<Video />} onMenu={noop} />
            <Bubble msg={sample('5', '', 'x', 20)} out={false} tail first media={<Voice />} onMenu={noop} />
            <Bubble msg={sample('6', 'Programme corrigé, voir https://example.org/programme', me, 15)} out tail first edited onMenu={noop} />
            <Bubble msg={sample('7', '', 'x', 10)} out={false} tail first deleted onMenu={noop} />
            <Bubble msg={sample('8', 'Envoi en cours…', me, 1, { localStatus: 'pending' })} out tail first onMenu={noop} />
            <Bubble msg={sample('9', 'Ce message n’a pas pu être envoyé.', me, 0, { localStatus: 'failed' })} out tail first onMenu={noop} onRetry={noop} />
          </div>
        )}

        {section === 'states' && states.map((k) => (
          <div key={k} style={{ borderBottom: '1px solid var(--shm-separator)', background: 'var(--shm-surface)' }}>
            <p className="shm-t-secondary" style={{ margin: 0, padding: '8px 16px 0' }}>{k}</p>
            <StateView kind={k} compact action={k === 'error' ? { label: t('retry'), onClick: noop } : undefined} />
          </div>
        ))}

        {section === 'status' && (
          <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', padding: 24, background: 'var(--shm-surface)' }}>
            {[1, 3, 5, 8].map((n, i) => (
              <div key={n} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                <StatusRing segments={n} seen={i}><Avatar name={`Exemple ${n}`} seed={`lab${n}`} size={50} /></StatusRing>
                <span className="shm-t-time">{n} · {i} vu{i > 1 ? 's' : ''}</span>
              </div>
            ))}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
              <StatusRing segments={2} seen={2} muted><Avatar name="Masqué" seed="labm" size={50} /></StatusRing>
              <span className="shm-t-time">masqué</span>
            </div>
          </div>
        )}

        {section === 'icons' && Object.entries(iconCategories).map(([cat, names]) => (
          <section key={cat} style={{ background: 'var(--shm-surface)', marginBottom: 12 }}>
            <h2 className="shm-t-headline" style={{ margin: 0, padding: '12px 16px' }}>{cat} · {(names as IconName[]).length}</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(84px, 1fr))', gap: 4, padding: '0 8px 12px' }}>
              {(names as IconName[]).map((n) => (
                <div key={n} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '10px 4px', borderRadius: 12 }}>
                  <span style={{ display: 'flex', gap: 8 }}><Icon name={n} size="primary" /><Icon name={n} size="primary" active style={{ color: 'var(--shm-action)' }} /></span>
                  <span style={{ fontSize: 11, color: 'var(--shm-secondary)', textAlign: 'center', wordBreak: 'break-all' }}>{n}</span>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
};

export default DesignLabScreen;
