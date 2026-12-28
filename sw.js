// mind-os — service worker: stale-while-revalidate offline cache
const CACHE = 'mind-os-v16';
const ASSETS = [
  './',
  './index.html',
  './vault-utils.js',
  './manifest.json',
  './favicon.svg',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable.png',
  './apple-touch-icon.png',
  './fonts/fonts.css',
  './fonts/inter-latin-wght-normal.woff2',
  './fonts/inter-latin-ext-wght-normal.woff2',
  './fonts/inter-cyrillic-wght-normal.woff2',
  './fonts/inter-cyrillic-ext-wght-normal.woff2',
  './fonts/jetbrains-mono-latin-wght-normal.woff2',
  './fonts/jetbrains-mono-latin-ext-wght-normal.woff2',
  './fonts/jetbrains-mono-cyrillic-wght-normal.woff2',
  './fonts/jetbrains-mono-cyrillic-ext-wght-normal.woff2'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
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
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  event.respondWith(
    caches.open(CACHE).then(async cache => {
      const cached = await cache.match(event.request);
      const network = fetch(event.request)
        .then(res => {
          if (res && (res.ok || res.type === 'opaque')) {
            cache.put(event.request, res.clone()).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
