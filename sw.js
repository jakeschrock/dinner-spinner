// Offline support.
// Online: always get the latest files from the network (and save a copy).
// Offline, or the network is very slow: use the saved copy.
// Bump CACHE (and APP_VERSION in app.js) when you change files.
const CACHE = 'dinner-spinner-v38';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './sides.js',
  './app.js',
  './manifest.webmanifest',
  './fonts/CiudadNuevaCAPS.ttf',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];
const NETWORK_TIMEOUT_MS = 4000;

self.addEventListener('install', (e) => {
  // cache: 'reload' skips the browser's HTTP cache, so we never save stale files.
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const fromNetwork = fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    });
    fromNetwork.catch(() => {}); // avoid an unhandled rejection when offline
    const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT_MS));
    try {
      const res = await Promise.race([fromNetwork, timeout]);
      if (res) return res;
    } catch (err) { /* offline: fall through to the saved copy */ }
    const cached = await cache.match(req, { ignoreSearch: true });
    return cached || fromNetwork;
  })());
});
