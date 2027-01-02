/* Keeps one complete build on the phone so the app opens with no signal. Each build has its own cache, so old and new files never mix. */
const V = '20270102181413';
const C = 'lift-' + V, FILES = ['./', 'lift.css?v=20270102181413', 'store.js?v=20270102181413', 'lift.js?v=20270102181413', 'supabase.js', 'manifest.webmanifest', 'icon-180.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('lift-') && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('version.txt')) return;
  e.respondWith((async () => {
    const c = await caches.open(C);
    if (e.request.mode === 'navigate') {
      const saved = await c.match('./'), net = fetch(e.request); if (!saved) return net;
      return Promise.race([net.then(r => r.ok ? r : saved).catch(() => saved), new Promise(r => setTimeout(r, 2500, saved))]);
    }
    return await c.match(e.request) || fetch(e.request);
  })());
});
