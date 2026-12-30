// mind-os — service worker: stale-while-revalidate offline cache
const CACHE = 'mind-os-v20';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './favicon.svg',
  './icon-192.png',
  './apple-touch-icon.png',
  './fonts/fonts.css',
  './js/theme-boot.js',
  './css/base.css',
  './css/shell.css',
  './css/workspace.css',
  './css/editor.css',
  './css/panels.css',
  './css/welcome.css',
  './css/intro.css',
  './css/polish.css',
  './vault-utils.js',
  './js/config.js',
  './js/i18n.js',
  './js/math3d.js',
  './js/demo.js',
  './js/store.js',
  './js/vault.js',
  './js/shared.js',
  './js/graph-build.js',
  './js/graph-render.js',
  './js/editor.js',
  './js/explorer.js',
  './js/drawer.js',
  './js/next-steps.js',
  './js/welcome.js',
  './js/actions.js',
  './js/controls.js',
  './js/boot.js',
  './fonts/inter-cyrillic-ext-wght-normal.woff2',
  './fonts/inter-cyrillic-wght-normal.woff2',
  './fonts/inter-latin-ext-wght-normal.woff2',
  './fonts/inter-latin-wght-normal.woff2',
  './fonts/jetbrains-mono-cyrillic-ext-wght-normal.woff2',
  './fonts/jetbrains-mono-cyrillic-wght-normal.woff2',
  './fonts/jetbrains-mono-latin-ext-wght-normal.woff2',
  './fonts/jetbrains-mono-latin-wght-normal.woff2'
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
