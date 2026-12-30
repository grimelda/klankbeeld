/*
 * Keeps Klankbeeld working offline. The network wins, and each file is checked with the
 * server on every load: the browser's own ten-minute cache could otherwise mix the files
 * of two versions.
 */
const CACHE = 'klankbeeld-3.1';
const FILES = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png',
  'js/main.js', 'js/i18n.js', 'js/edition.js', 'js/dress.js', 'js/ui.js', 'js/settings.js', 'js/palettes.js', 'js/take.js', 'js/render.js', 'js/features.js', 'js/stage.js', 'js/tuner.js', 'js/chroma.js', 'js/scope.js', 'js/audio.js', 'js/sounds.js', 'js/files.js',
  'js/dsp.js', 'js/music.js', 'js/analysis-worker.js', 'js/encode-worker.js', 'js/capture-worklet.js', 'vendor/mp3.wasm'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k.startsWith('klankbeeld-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then((r) => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
