/* Keeps a copy of the app on the phone so it opens with no signal. Tries the network first, falls back to the copy. */
const C = 'lift-1', FILES = ['./', 'index.html', 'app.js', 'sync.js', 'supabase.js', 'manifest.webmanifest', 'icon-180.png', 'b400.woff2', 'b500.woff2', 'b600.woff2', 'bc700.woff2'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('lift-') && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('version.txt')) return;
  const key = u.origin + u.pathname;
  e.respondWith((async () => {
    const c = await caches.open(C), net = fetch(e.request).then(r => { if (r.ok) c.put(key, r.clone()); return r; });
    const saved = await c.match(key); if (!saved) return net;
    net.catch(() => {}); return Promise.race([net.catch(() => saved), new Promise(r => setTimeout(r, 2500, saved))]);
  })());
});
