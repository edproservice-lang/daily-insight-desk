self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', function (event) {
  let payload = event.data.json();
  if (typeof payload === 'string') { try { payload = JSON.parse(payload); } catch (e) { payload = {}; } }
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
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;
  event.waitUntil(clients.openWindow(url));
});
