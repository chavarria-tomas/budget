/// <reference lib="webworker" />
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';

declare let self: ServiceWorkerGlobalScope;

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// Navigation: try the network first (picks up a new deploy promptly while online),
// falling back to the cached shell when offline. Short timeout so a flaky connection
// degrades to the cache quickly instead of hanging.
registerRoute(
  ({ request }) => request.mode === 'navigate',
  new NetworkFirst({
    cacheName: 'app-shell',
    networkTimeoutSeconds: 3,
  }),
);

// Hashed JS/CSS filenames change whenever their content does, so caching aggressively
// is safe — a stale cache entry would simply never be requested again.
registerRoute(
  ({ request }) => request.destination === 'script' || request.destination === 'style',
  new CacheFirst({
    cacheName: 'static-assets',
    plugins: [new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 })],
  }),
);

registerRoute(
  ({ request }) => request.destination === 'image' || request.destination === 'font',
  new CacheFirst({
    cacheName: 'assets',
    plugins: [new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 })],
  }),
);

// Deliberately does NOT call self.skipWaiting() unconditionally — a waiting worker
// only takes over once the page explicitly asks it to (see main.tsx's update prompt),
// so an update never swaps the running app out from under someone mid-session.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  // waitUntil so the browser doesn't consider activation finished — and tear the
  // worker down — before clients.claim() has actually resolved.
  event.waitUntil(self.clients.claim());
});
