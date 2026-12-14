// Service Worker for CloudCLI PWA
// Cache only manifest (needed for PWA install). HTML and JS are never pre-cached
// so a rebuild + refresh always picks up the latest assets.
//
// The build writes its own id over the placeholder below (vite-plugins/serviceWorkerBuildId.js). Each build's worker
// therefore has new bytes, the browser installs it, and its activate deletes every cache an older build filled: the
// hashed chunks a browser keeps are the ones of the build it is served, never every build it ever opened.
const BUILD_ID = '__BUILD_ID__';
const CACHE_NAME = `claude-ui-assets-${BUILD_ID}`;
const urlsToCache = [
  '/manifest.json'
];

// Install event
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(urlsToCache))
  );
  self.skipWaiting();
});

// Fetch event — network-first for everything except hashed assets
self.addEventListener('fetch', event => {
  const url = event.request.url;

  // Never intercept API requests or WebSocket upgrades
  if (url.includes('/api/') || url.includes('/ws')) {
    return;
  }

  // A request that asked for no-store (the page's check of which build is served) is the network's alone.
  if (event.request.cache === 'no-store') {
    return;
  }

  // Navigation requests (HTML) — always go to network, no caching
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(() => caches.match('/manifest.json').then(() =>
        new Response('<h1>Offline</h1><p>Please check your connection.</p>', {
          headers: { 'Content-Type': 'text/html' }
        })
      ))
    );
    return;
  }

  // Hashed assets (JS/CSS in /assets/) — cache-first since filenames change per build
  if (url.includes('/assets/')) {
    event.respondWith(
      caches.match(event.request).then(cached => {
        if (cached) return cached;
        return fetch(event.request).then(response => {
          if (isBuildAsset(response)) {
            const clone = response.clone();
            event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone)));
          }
          return response;
        });
      })
    );
    return;
  }

  // Everything else — network-first
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});

// A chunk name the server no longer has comes back 404, or 200 with the app's page (vite preview's fallback on :5184).
// Neither is the asset, and a stored one would be served under that .js name from then on.
function isBuildAsset(response) {
  if (!response.ok) return false;
  const contentType = response.headers.get('content-type') || '';
  return !contentType.includes('text/html');
}

// Activate event — purge every cache but this build's
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames =>
      Promise.all(
        cacheNames
          .filter(name => name !== CACHE_NAME)
          .map(name => caches.delete(name))
      )
    )
  );
  self.clients.claim();
});

// Push notification event
self.addEventListener('push', event => {
  if (!event.data) return;

  let payload;
  try {
    payload = event.data.json();
  } catch {
    payload = { title: 'CloudCLI', body: event.data.text() };
  }

  const options = {
    body: payload.body || '',
    icon: '/logo-256.png',
    badge: '/logo-128.png',
    data: payload.data || {},
    tag: payload.data?.tag || `${payload.data?.sessionId || 'global'}:${payload.data?.code || 'default'}`,
    renotify: true
  };

  event.waitUntil(
    self.registration.showNotification(payload.title || 'CloudCLI', options)
  );
});

// Notification click event
self.addEventListener('notificationclick', event => {
  event.notification.close();

  // The payload's own landing path when it carries one — a plan's prompt opens the Runner on that
  // plan's card — and the session otherwise, for a push from before the payload had a landing.
  // Only a rooted path is opened: a payload built by another box is not trusted with an absolute or
  // protocol-relative URL (`//host/x`, `/\host/x`), which would leave this origin.
  const data = event.notification.data || {};
  const sessionId = data.sessionId;
  const provider = data.provider || null;
  const path = typeof data.path === 'string' && /^\/(?!\/)[^\s\\]*$/.test(data.path) ? data.path : null;
  const urlPath = path || (sessionId ? `/session/${sessionId}` : '/');

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async clientList => {
      for (const client of clientList) {
        if (client.url.includes(self.location.origin)) {
          await client.focus();
          client.postMessage({
            type: 'notification:navigate',
            sessionId: sessionId || null,
            provider,
            urlPath
          });
          return;
        }
      }
      return self.clients.openWindow(urlPath);
    })
  );
});
