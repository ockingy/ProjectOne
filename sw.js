/* SailHack service worker: cache the app shell so it runs 100% offline once loaded.
   One worker for the whole site (scope /): the web app lives at /app/ and the landing page at /.
   Bump CACHE when you change any file so phones pick up the new version. */
const CACHE = 'sailhack-v1.31.0-map14';
const WORLD = 'sailhack-overture-v1';  // versioned, bounded world tiles; retained across shell updates
const DATA = 'sailhack-data';   // saved venue maps: managed by the page, kept across app updates
const ASSETS = ['./', './index.html', './site/site.css', './site/site.js', './app/', './app/index.html', './app/currents.html', './app/currents.js', './app/current-data.js', './app/survey-index.js', './app/survey-overview.js', './app/depth-datum.js', './app/overture-map-v14.js', './app/uk-outline.json', './app/world-outline.json',
  './manifest.json', './icon.svg', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(path => new Request(path, {cache:'reload'})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== DATA && k !== WORLD).map(k => caches.delete(k))))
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
  if (url.pathname.endsWith('.mp4')) return;              // landing page video: streamed from the network (range requests)
  // The app opens as app/index.html and the landing page as index.html, whatever ?query or #link they carry;
  // other pages (terms.html) keep their own cache entry.
  const nav = req.mode === 'navigate';
  const key = nav && /\/app\/(index\.html)?$/.test(url.pathname) ? './app/index.html'
            : nav && /^\/(index\.html)?$/.test(url.pathname) ? './index.html' : req;
  // A cached page with a stale script hash cannot run its own update code.
  // Revalidate app navigations, but keep startup bounded on poor connections.
  if (key === './app/index.html') {
    const cache = caches.open(CACHE);
    const fresh = fetch(req, {cache:'no-cache'}).then(res =>
      res.ok && !res.redirected && res.headers.get('content-type')?.includes('text/html') ? res : null
    ).catch(() => null);
    const copy = fresh.then(res => res && res.clone());
    e.waitUntil(copy.then(async res => { if (res) await (await cache).put(key, res); }).catch(() => {}));
    e.respondWith((async () => {
      const saved = await cache.then(c => c.match(key)).catch(() => null);
      if (!saved) return (await fresh) || Response.error();
      return (await Promise.race([fresh, new Promise(resolve => setTimeout(resolve, 1200))])) || saved;
    })());
    return;
  }
  e.respondWith(
    caches.open(CACHE).then(async cache => {
      const cached = await cache.match(key, {ignoreSearch: true});
      const net = fetch(req).then(res => {
        if (res && res.ok && !res.redirected) cache.put(key, res.clone());
        return res;
      }).catch(() => cached);
      return cached || net;
    })
  );
});
