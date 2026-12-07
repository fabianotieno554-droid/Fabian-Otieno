/* SafariQuest Browser Push Notification Service Worker Handler */

self.addEventListener('push', function (event) {
  let payload = {
    id: 'safariquest-alert-' + Date.now(),
    title: 'SafariQuest Tours & Travel Alert',
    body: 'New update on tour package availability, price drops, or special offers.',
    url: '/#packages',
    category: 'special_offer',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = Object.assign(payload, parsed);
      }
    } catch {
      const text = event.data.text();
      if (text) {
        payload.body = text;
      }
    }
  }

  const options = {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: payload.id || 'safariquest-alert',
    renotify: true,
    vibrate: [120, 60, 120],
    data: {
      url: payload.url || '/#packages',
      packageId: payload.packageId || null,
      category: payload.category || 'special_offer',
      id: payload.id,
    },
    actions: [
      {
        action: 'view',
        title: 'View Package',
      },
    ],
  };

  event.waitUntil(
    self.registration.showNotification(payload.title || 'SafariQuest Alert', options)
  );
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const targetUrl = typeof data.url === 'string' && data.url ? data.url : '/#packages';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clientList) {
      for (let i = 0; i < clientList.length; i++) {
        const client = clientList[i];
        if ('focus' in client) {
          client.postMessage({
            type: 'SAFARIQUEST_NOTIFICATION_CLICK',
            url: targetUrl,
            packageId: data.packageId || null,
            id: data.id || null,
          });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
