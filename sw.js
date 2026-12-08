/* SailHack service worker: cache the app shell so it runs 100% offline once loaded.
   Bump CACHE when you change any file so phones pick up the new version. */
const CACHE = 'sailhack-v1.25.2';
const DATA = 'sailhack-data';   // saved venue maps: managed by the page, kept across app updates
const ASSETS = ['./', './index.html', './manifest.json', './icon.svg', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== DATA).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Stale-while-revalidate: answer instantly from cache (works offshore with no signal),
// and refresh the cache in the background whenever there is a connection.
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/venues/')) return;   // venue files: the page caches them itself
  if (url.pathname.endsWith('/checkout.html')) return;   // Paddle payment page: always from the network, never cached
  // Only the app itself opens as index.html; other pages (terms.html) keep their own cache entry.
  const app = req.mode === 'navigate' && /\/(index\.html)?$/.test(url.pathname);
  e.respondWith(
    caches.open(CACHE).then(async cache => {
      const key = app ? './index.html' : req;
      const cached = await cache.match(key, {ignoreSearch: true});
      const net = fetch(req).then(res => {
        if (res && res.ok) cache.put(key, res.clone());
        return res;
      }).catch(() => cached);
      return cached || net;
    })
  );
});
