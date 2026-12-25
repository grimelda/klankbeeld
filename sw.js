/* Keeps Klankbeeld working offline. The network wins, so updates arrive at once. */
const CACHE = 'klankbeeld-7';
const FILES = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png',
  'js/main.js', 'js/i18n.js', 'js/ui.js', 'js/settings.js', 'js/palettes.js', 'js/take.js', 'js/render.js', 'js/features.js', 'js/stage.js', 'js/audio.js', 'js/files.js',
  'js/dsp.js', 'js/analysis-worker.js', 'js/encode-worker.js', 'js/capture-worklet.js', 'vendor/WasmMediaEncoder.min.js', 'vendor/mp3.wasm'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k.startsWith('klankbeeld-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
