self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', function (event) {
  const payload = event.data.json();
  const title = payload.title || 'Daily Insight Desk';
  const body = payload.body || '';
  const icon = payload.icon || '/android-chrome-192x192.png';
  const badge = payload.badge;
  const url = payload.url || '/';

  const options = {
    body: body,
    icon: icon,
    badge: badge,
    vibrate: [200, 100, 200],
    tag: 'daily-insight-desk',
    data: {
      url: url,
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();

  const url = event.notification.data?.url || '/';
  event.waitUntil(
    clients.matchAll({ type: 'window' }).then((windowClients) => {
      let focusedWindow = null;
      for (const client of windowClients) {
        if (client.url === url && 'focus' in client) {
          focusedWindow = client;
          break;
        }
      }
      if (focusedWindow) {
        return focusedWindow.focus();
      }
      const existing = windowClients[0];
      if (existing && 'navigate' in existing) {
        return existing.navigate(url).then((c) => c && c.focus()).catch(() => clients.openWindow(url));
      }
      return clients.openWindow(url);
    })
  );
});