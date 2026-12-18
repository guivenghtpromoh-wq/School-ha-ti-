import React, { useEffect, useState } from 'react';
import { useLanguage } from '../context/LanguageContext';

const readOnlineState = (): boolean => {
  try {
    return typeof navigator === 'undefined' ? true : navigator.onLine;
  } catch {
    return true;
  }
};

/**
 * Announces connectivity changes without claiming that offline actions are queued.
 * Sensitive school data is never cached or persisted by this component.
 */
const NetworkStatusBanner: React.FC = () => {
  const { language } = useLanguage();
  const [isOnline, setIsOnline] = useState<boolean>(readOnlineState);
  const [showReconnected, setShowReconnected] = useState(false);

  useEffect(() => {
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;

    const handleOffline = () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      setShowReconnected(false);
      setIsOnline(false);
    };

    const handleOnline = () => {
      setIsOnline(true);
      setShowReconnected(true);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => setShowReconnected(false), 4500);
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      if (reconnectTimer) clearTimeout(reconnectTimer);
    };
  }, []);

  if (isOnline && !showReconnected) return null;

  const message = !isOnline
    ? language === 'ht'
      ? 'Koneksyon entènèt la koupe. Aksyon ki bezwen sèvè a pap valide. Rekonekte anvan ou konfime.'
      : 'Connexion réseau interrompue. Les actions nécessitant le serveur ne peuvent pas être confirmées. Reconnectez-vous avant de valider.'
    : language === 'ht'
      ? 'Koneksyon entènèt la retounen.'
      : 'Connexion réseau rétablie.';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-network-status={!isOnline ? 'offline' : 'online'}
      className="w-full border-b px-4 py-3 text-center text-sm font-medium"
      style={{
        backgroundColor: 'var(--sh-surface-raised)',
        color: 'var(--sh-text)',
        borderColor: 'var(--sh-border)',
      }}
    >
      {message}
    </div>
  );
};

export default NetworkStatusBanner;
