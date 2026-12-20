/**
 * Push notifications — same flow as the existing messaging client:
 * service worker `/messaging-sw.js`, VAPID key from GET /messaging/push/config,
 * subscription stored with POST/DELETE /messaging/push/subscriptions.
 * Notification payloads never contain message content (it is end-to-end encrypted).
 */
import { apiFetch } from '../../../api/client';

export const pushSupported = () => typeof window !== 'undefined' && typeof Notification !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window;

const localKey = (userId: string) => 'sh-message-notifications:' + userId;

export async function registerMessagingWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  try { return await navigator.serviceWorker.register('/messaging-sw.js', { scope: '/' }); } catch { return null; }
}

export async function getPushStatus(): Promise<{ supported: boolean; enabled: boolean; serverEnabled: boolean }> {
  if (!pushSupported()) return { supported: false, enabled: false, serverEnabled: false };
  try {
    const registration = await navigator.serviceWorker.getRegistration('/');
    const subscription = registration ? await registration.pushManager.getSubscription() : null;
    const endpoint = subscription?.endpoint || '';
    const config = await apiFetch<{ enabled: boolean; subscribed: boolean }>('/messaging/push/config?endpoint=' + encodeURIComponent(endpoint));
    return { supported: true, serverEnabled: Boolean(config.enabled), enabled: Boolean(endpoint) && config.enabled && config.subscribed && Notification.permission === 'granted' };
  } catch {
    return { supported: true, enabled: false, serverEnabled: false };
  }
}

export type PushResult = 'enabled' | 'disabled' | 'denied' | 'unsupported' | 'notConfigured';

export async function enablePush(userId: string): Promise<PushResult> {
  if (!pushSupported()) return 'unsupported';
  const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (permission !== 'granted') return 'denied';
  const config = await apiFetch<{ enabled: boolean; publicKey: string | null }>('/messaging/push/config');
  if (!config.enabled || !config.publicKey) {
    // Server push is not configured: in-app polling alerts still work while the app is open.
    try { localStorage.setItem(localKey(userId), 'true'); } catch { /* private mode */ }
    return 'notConfigured';
  }
  await navigator.serviceWorker.register('/messaging-sw.js', { scope: '/' });
  const registration = await navigator.serviceWorker.ready;
  const applicationServerKey = Uint8Array.from(
    atob(config.publicKey.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(config.publicKey.length / 4) * 4, '=')),
    (c) => c.charCodeAt(0),
  );
  const subscription = await registration.pushManager.getSubscription() || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
  await apiFetch('/messaging/push/subscriptions', { method: 'POST', body: JSON.stringify(subscription.toJSON()) });
  try { localStorage.setItem(localKey(userId), 'true'); } catch { /* private mode */ }
  return 'enabled';
}

export async function disablePush(userId: string): Promise<PushResult> {
  try { localStorage.setItem(localKey(userId), 'false'); } catch { /* private mode */ }
  if (!pushSupported()) return 'disabled';
  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await apiFetch('/messaging/push/subscriptions', { method: 'DELETE', body: JSON.stringify({ endpoint: subscription.endpoint }) });
    await subscription.unsubscribe();
  }
  return 'disabled';
}

export function localAlertsEnabled(userId: string): boolean {
  try { return localStorage.getItem(localKey(userId)) === 'true' && typeof Notification !== 'undefined' && Notification.permission === 'granted'; } catch { return false; }
}

/** System notification fallback (no push subscription, app in background). Title/body come from the server, never message text. */
export async function showSystemNotification(title: string, body: string, id: string, link: string): Promise<void> {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const options: NotificationOptions = { body, tag: id, data: { link }, icon: '/school-haiti.svg', badge: '/school-haiti.svg' };
  const registration = await registerMessagingWorker();
  if (registration) {
    try { await registration.showNotification(title, options); return; } catch { /* fall back */ }
  }
  try {
    const n = new Notification(title, options);
    n.onclick = () => { window.focus(); if (link) window.location.assign(link); n.close(); };
  } catch { /* some mobile browsers require a service worker */ }
}
