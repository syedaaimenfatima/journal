// Offline support for the web (iPhone Home Screen) version. The Android app doesn't use this.
// It only caches the app's own files. Journal entries never pass through here.
const C = 'journal-dev';
const FILES = ['./', 'index.html', 'app.js', 'jszip.min.js', 'manifest.webmanifest', 'icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'fonts/newsreader.woff2', 'fonts/newsreader-italic.woff2', 'fonts/geist.woff2', 'fonts/bricolage.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
// Show the saved copy straight away (works offline), and refresh it in the background for next time.
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(caches.open(C).then(async c => {
    const hit = await c.match(r, { ignoreSearch: true });
    const net = fetch(r).then(res => { if (res.ok) c.put(r, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
});
