import { post } from './api';

const VAPID_PUBLIC_KEY = String(import.meta.env.VITE_CAMPUSLINK_VAPID_PUBLIC_KEY || '').trim();

function applicationServerKey(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(normalized + '='.repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

export function campusLinkPushSupported(): boolean {
  return typeof window !== 'undefined'
    && 'Notification' in window
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && Boolean(VAPID_PUBLIC_KEY);
}

export async function localCampusLinkPushSubscription(): Promise<PushSubscription | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration('/');
  return registration?.pushManager.getSubscription() || null;
}

export async function enableCampusLinkPush(): Promise<void> {
  if (!campusLinkPushSupported()) throw new Error('Les notifications push ne sont pas prises en charge ou ne sont pas configurées sur cet appareil.');
  let permission = Notification.permission;
  if (permission === 'default') permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Autorisez les notifications dans les paramètres du navigateur pour les activer.');
  const registration = await navigator.serviceWorker.register('/campuslink-sw.js', { scope: '/' });
  const subscription = await registration.pushManager.getSubscription()
    || await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: new Uint8Array(applicationServerKey(VAPID_PUBLIC_KEY)).buffer as ArrayBuffer,
    });
  const data = subscription.toJSON();
  if (!data.endpoint || !data.keys?.p256dh || !data.keys?.auth) throw new Error('Le navigateur a retourné un abonnement push incomplet.');
  await post('/notifications/push/subscribe', {
    endpoint: data.endpoint,
    keys: { p256dh: data.keys.p256dh, auth: data.keys.auth },
  });
}

export async function disableCampusLinkPush(): Promise<void> {
  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return;
  await post('/notifications/push/unsubscribe', { endpoint: subscription.endpoint });
  await subscription.unsubscribe();
}
