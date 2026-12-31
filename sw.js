/* My Lexico — service worker v8.0.0
   Estratégia: rede primeiro (versão nova chega na hora), cache como
   reserva offline. Cache versionado; o antigo é apagado na ativação,
   então ninguém fica preso numa versão velha. */
const CACHE = 'my-lexico-v8.0.0';
const ASSETS = ['./', 'index.html', 'style.css', 'app.js', 'anki.js',
  'data.json', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(cache => Promise.all(
        ASSETS.map(a => cache.add(a).catch(() => {})))).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith(
    fetch(request)
      .then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request, { ignoreSearch: true })
        .then(cached => cached || caches.match('index.html')))
  );
});
