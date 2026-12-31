/* My Lexico service worker v9.2.0: rede com timeout, cache atômico por
   versão e ativação só quando a pessoa aceita atualizar. */
const CACHE = 'my-lexico-v9.2.0';
const ASSETS = ['./', 'index.html', 'privacy.html', 'boot.js', 'style.css', 'core.js', 'drive-config.js',
  'app.js', 'anki.js', 'data.json', 'manifest.webmanifest', 'icon.svg',
  'icon-192.png', 'icon-512.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache =>
    Promise.all(ASSETS.map(asset => cache.add(asset).catch(() => {})))));
});
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  const network = fetch(request).then(response => {
    if (response.ok) {
      const copy = response.clone();
      caches.open(CACHE).then(cache => cache.put(request, copy));
    }
    return response;
  });
  const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3500));
  event.respondWith(Promise.race([network, timeout]).catch(() =>
    caches.match(request, { ignoreSearch: true })
      .then(cached => cached || caches.match('index.html'))));
});
