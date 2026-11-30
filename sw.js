// Offline copy for the installed app. Network first: while the dev server runs you always get
// fresh files (so live reload keeps working); when it isn't running, the last copy is served.
const CACHE = 'live-lesson';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // only this app's own files; not Google/Soniox, not the dev server's reload channel
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/__')) return;
  e.respondWith(
    fetch(e.request)
      .then(r => {
        if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(url.pathname, copy)); }
        return r;
      })
      .catch(() => caches.match(url.pathname))   // keyed by path: ?t= cache-busting from live reload still hits
  );
});
