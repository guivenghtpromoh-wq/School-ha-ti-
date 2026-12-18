self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = {}; }
  const title = typeof data.title === 'string' ? data.title : 'CampusLink';
  const options = {
    body: typeof data.body === 'string' ? data.body : 'Vous avez une nouvelle notification.',
    icon: '/school-haiti.svg',
    badge: '/school-haiti.svg',
    tag: 'campuslink-activity',
    renotify: false,
    data: { url: typeof data.url === 'string' && data.url.startsWith('/campuslink/') ? data.url : '/campuslink/inbox' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = event.notification.data?.url || '/campuslink/inbox';
  event.waitUntil((async () => {
    const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clientsList) {
      if ('focus' in client) {
        await client.navigate(target);
        return client.focus();
      }
    }
    return self.clients.openWindow(target);
  })());
});
