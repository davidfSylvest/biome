// Offline-first service worker: cache the app shell, serve it when the network is gone.
const CACHE = 'biome-v1.0.0';
const SHELL = [
  './', './index.html', './css/style.css', './manifest.webmanifest', './assets/icon.svg',
  './src/ui/app.js', './src/ui/dom.js', './src/ui/graph.js', './src/store.js', './src/net.js',
  './src/sim/sim.js', './src/sim/world.js', './src/sim/species.js', './src/sim/rules.js', './src/sim/rng.js', './src/sim/analysis.js',
  './src/data/biomes.js', './src/data/bots.js', './src/data/journal.js',
  './src/render/renderer.js', './src/render/creature.js', './src/render/preview.js',
];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match('./index.html')))
  );
});
