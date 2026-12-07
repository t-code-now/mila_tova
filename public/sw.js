// Service worker: lets the app be installed on a tablet/phone and still open when the
// network drops for a moment. Always asks the server for the newest files first
// (bypassing the browser cache), so an update reaches every screen right away.
const CACHE = 'mila-tova-v10';
const SHELL = ['./', './css/style.css', './js/app.js', './js/options.js', './js/config.js', './js/shabbat.js', './js/requests.js', './js/poster.js', './vendor/qrcode.js', './icon.svg', './manifest.webmanifest'];
const INDEX = new URL('./', self.location).href;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const nav = e.request.mode === 'navigate';
  const key = nav ? INDEX : e.request;
  e.respondWith(
    fetch(url.href, { cache: 'no-cache', credentials: 'same-origin' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(key, copy));
        }
        return res;
      })
      .catch(() => caches.match(key)),
  );
});
