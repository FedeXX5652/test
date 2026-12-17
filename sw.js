// Compendio · service worker offline-first.
// App shell: red primero con límite de 3 s y caída a caché (siempre la última versión, funciona offline).
// Google Fonts: cache-first. APIs de datos: siempre red; cada vista maneja su propia caché.
const CACHE_NAME = 'compendio-v6';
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
// Dibujos de gorras (Talles → Gorra)
const CAP_SVGS = [
  './icons/gorras_svg/19twenty/19twenty/01.svg',
  './icons/gorras_svg/19twenty/19twenty/02.svg',
  './icons/gorras_svg/19twenty/19twenty/03.svg',
  './icons/gorras_svg/39thirty/39thirty/01.svg',
  './icons/gorras_svg/39thirty/39thirty/02.svg',
  './icons/gorras_svg/39thirty/39thirty/03.svg',
  './icons/gorras_svg/59fifty/59fifty/01.svg',
  './icons/gorras_svg/59fifty/59fifty/02.svg',
  './icons/gorras_svg/59fifty/59fifty/03.svg',
  './icons/gorras_svg/59fifty/low_profile/01.svg',
  './icons/gorras_svg/59fifty/low_profile/02.svg',
  './icons/gorras_svg/59fifty/low_profile/03.svg',
  './icons/gorras_svg/59fifty/retro_crown/01.svg',
  './icons/gorras_svg/59fifty/retro_crown/02.svg',
  './icons/gorras_svg/59fifty/retro_crown/03.svg',
  './icons/gorras_svg/59fifty/retro_crown/04.svg',
  './icons/gorras_svg/59fifty/retro_crown_a_frame/01.svg',
  './icons/gorras_svg/59fifty/retro_crown_a_frame/02.svg',
  './icons/gorras_svg/59fifty/retro_crown_a_frame/03.svg',
  './icons/gorras_svg/9fifty/9fifty/01.svg',
  './icons/gorras_svg/9fifty/9fifty/02.svg',
  './icons/gorras_svg/9fifty/9fifty/03.svg',
  './icons/gorras_svg/9fifty/9fifty/04.svg',
  './icons/gorras_svg/9fifty/a_frame/01.svg',
  './icons/gorras_svg/9fifty/a_frame/02.svg',
  './icons/gorras_svg/9fifty/a_frame/03.svg',
  './icons/gorras_svg/9fifty/original_fit/01.svg',
  './icons/gorras_svg/9fifty/original_fit/02.svg',
  './icons/gorras_svg/9fifty/original_fit/03.svg',
  './icons/gorras_svg/9fifty/retro_crown/01.svg',
  './icons/gorras_svg/9fifty/retro_crown/02.svg',
  './icons/gorras_svg/9fifty/retro_crown/03.svg',
  './icons/gorras_svg/9fifty/retro_crown/04.svg',
  './icons/gorras_svg/9forty/a_frame/01.svg',
  './icons/gorras_svg/9forty/a_frame/02.svg',
  './icons/gorras_svg/9forty/a_frame/03.svg',
  './icons/gorras_svg/9forty/k_frame/01.svg',
  './icons/gorras_svg/9forty/k_frame/02.svg',
  './icons/gorras_svg/9forty/k_frame/03.svg',
  './icons/gorras_svg/9forty/original/01.svg',
  './icons/gorras_svg/9forty/original/02.svg',
  './icons/gorras_svg/9forty/original/03.svg',
  './icons/gorras_svg/9forty/original/04.svg',
  './icons/gorras_svg/9forty/snapback/01.svg',
  './icons/gorras_svg/9forty/snapback/02.svg',
  './icons/gorras_svg/9forty/snapback/03.svg',
  './icons/gorras_svg/9forty/snapback/04.svg',
  './icons/gorras_svg/9forty/unstructured/01.svg',
  './icons/gorras_svg/9forty/unstructured/02.svg',
  './icons/gorras_svg/9forty/unstructured/03.svg',
  './icons/gorras_svg/9forty/unstructured/04.svg',
  './icons/gorras_svg/9twenty/9twenty/01.svg',
  './icons/gorras_svg/9twenty/9twenty/02.svg',
  './icons/gorras_svg/9twenty/9twenty/03.svg',
  './icons/gorras_svg/9twenty/casual_classic/01.svg',
  './icons/gorras_svg/9twenty/casual_classic/02.svg',
  './icons/gorras_svg/9twenty/casual_classic/03.svg',
  './icons/gorras_svg/generica/clasica/01.svg',
  './icons/gorras_svg/generica/clasica/02.svg',
  './icons/gorras_svg/generica/clasica/03.svg'
];
const RATE_HOSTS = ['exchangerate-api.com', 'dolarapi.com'];
const PASSTHROUGH_HOSTS = ['nominatim.openstreetmap.org', 'cdn.jsdelivr.net'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    // cache: 'reload' evita precachear copias viejas de la caché HTTP (GitHub Pages usa max-age=600)
    caches.open(CACHE_NAME).then((cache) => cache.addAll([...APP_SHELL, ...CAP_SVGS].map((u) => new Request(u, { cache: 'reload' }))))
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
