const CACHE_NAME = 'nhiqueladriver-pwa-v3';
const APP_SHELL = ['/', '/index.html', '/manifest.json', '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(APP_SHELL.map((asset) => cache.add(asset).catch(() => {})))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.includes('socket.io')) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const copy = response.clone();
          const shellCopy = request.mode === 'navigate' ? response.clone() : null;
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, copy).catch(() => {});
            if (shellCopy) cache.put('/index.html', shellCopy).catch(() => {});
          }).catch(() => {});
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        const isHtmlNav =
          request.mode === 'navigate' ||
          (request.headers.get('accept') || '').includes('text/html');
        if (isHtmlNav) {
          const shell = (await caches.match('/index.html')) || (await caches.match('/'));
          if (shell) return shell;
          return new Response(
            '<!doctype html><html lang="pt"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sem ligação</title></head><body style="font-family:sans-serif;padding:24px;text-align:center"><h3>Sem ligação à rede</h3><p>Verifique a sua internet e recarregue a página.</p></body></html>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        }
        return new Response('', { status: 504, statusText: 'Network Unavailable' });
      })
  );
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: 'Nhiquela Driver', body: event.data ? event.data.text() : '' };
  }

  const title = payload.title || 'Nhiquela Driver';
  const options = {
    body: payload.body || '',
    icon: payload.icon || '/icon-192.png',
    badge: payload.badge || '/icon-192.png',
    tag: payload.tag || 'nhiqueladriver-notif',
    renotify: true,
    vibrate: [250, 100, 250, 100, 250],
    data: payload.data || { url: '/' },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
      for (const client of clientsList) {
        if ('focus' in client) {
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
