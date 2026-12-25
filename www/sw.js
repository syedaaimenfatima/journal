// Offline cache for the web (PWA) version. The Android app doesn't need this.
const C = 'journal-v3', FILES = ['./', 'index.html', 'app.js', 'jszip.min.js', 'manifest.webmanifest', 'icon.svg', 'fonts/newsreader.woff2', 'fonts/newsreader-italic.woff2', 'fonts/geist.woff2', 'fonts/bricolage.woff2'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => { if (e.request.method === 'GET') e.respondWith(caches.match(e.request).then(r => r || fetch(e.request))); });
