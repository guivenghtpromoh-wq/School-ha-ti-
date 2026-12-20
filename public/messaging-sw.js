self.addEventListener('push', (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { payload = {}; }
  const title = typeof payload.title === 'string' ? payload.title : 'School Haïti';
  const link = typeof payload.link === 'string' ? payload.link : '/messagerie';
  const options = {
    body: typeof payload.body === 'string' ? payload.body : 'Vous avez une nouvelle notification.',
    tag: typeof payload.id === 'string' ? payload.id : 'school-haiti-message',
    data: { link },
    icon: '/school-haiti.svg',
    badge: '/school-haiti.svg',
  };
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    const appIsVisible = clients.some((client) => client.visibilityState === 'visible');
    if (!appIsVisible) return self.registration.showNotification(title, options);
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  let target;
  try {
    target = new URL(event.notification.data?.link || '/messagerie', self.location.origin);
    if (target.origin !== self.location.origin) target = new URL('/messagerie', self.location.origin);
  } catch {
    target = new URL('/messagerie', self.location.origin);
  }
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
    const existing = windows.find((client) => {
      try { return new URL(client.url).origin === self.location.origin; } catch { return false; }
    });
    if (existing) {
      await existing.navigate(target.href);
      return existing.focus();
    }
    return self.clients.openWindow(target.href);
  }));
});
