// Compendio · service worker offline-first.
// App shell: red primero con límite de 3 s y caída a caché (siempre la última versión, funciona offline).
// Google Fonts: cache-first. APIs de datos: siempre red; cada vista maneja su propia caché.
const CACHE_NAME = 'compendio-v5';
const FONT_CACHE = 'compendio-fonts-v1';
const APP_SHELL = [
  './',
  './index.html',
  './fx.html',
  './worldtime.html',
  './jetlag.html',
  './sizes.html',
  './theme.css',
  './shared.js',
  './manifest.json',
  './icons/favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];
const RATE_HOSTS = ['exchangerate-api.com', 'dolarapi.com'];
const PASSTHROUGH_HOSTS = ['nominatim.openstreetmap.org', 'cdn.jsdelivr.net'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    // cache: 'reload' evita precachear copias viejas de la caché HTTP (GitHub Pages usa max-age=600)
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL.map((u) => new Request(u, { cache: 'reload' }))))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_NAME && key !== FONT_CACHE).map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (RATE_HOSTS.some((h) => url.hostname.includes(h))) {
    event.respondWith(
      fetch(request).catch(() => new Response(JSON.stringify({ offline: true }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' }
      }))
    );
    return;
  }

  if (PASSTHROUGH_HOSTS.some((h) => url.hostname.includes(h))) return;

  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(
      caches.open(FONT_CACHE).then((cache) =>
        cache.match(request).then((cached) => cached || fetch(request).then((res) => {
          if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone());
          return res;
        }))
      )
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Red primero (máx. 3 s) para que cada deploy se vea al instante; sin red o lenta, caché.
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      // no-cache: siempre revalida con el servidor (ETag) en vez de usar la caché HTTP
      const network = fetch(new Request(request.url, { cache: 'no-cache', credentials: 'same-origin' })).then((res) => {
        if (res && res.status === 200) cache.put(request, res.clone());
        return res;
      });
      const timeout = new Promise((resolve) => setTimeout(() => resolve(null), 3000));
      try {
        const res = await Promise.race([network, timeout]);
        if (res) return res;
      } catch (_) {}
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return cached;
      if (request.mode === 'navigate') {
        const shell = await cache.match('./fx.html');
        if (shell) return shell;
      }
      try { return await network; } catch (_) { return Response.error(); }
    })
  );
});
