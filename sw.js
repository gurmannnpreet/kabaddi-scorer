/* Offline cache: network-first so updates show up, cache fallback when offline */
const CACHE = 'kabaddi-v3';
const FILES = ['./', 'index.html', 'css/style.css', 'js/engine.js', 'js/tournament.js', 'js/presets.js', 'js/store.js', 'js/ui.js',
  'js/views-home.js', 'js/views-tournament.js', 'js/views-match.js', 'js/app.js', 'manifest.json', 'icon.svg'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html')))
  );
});
