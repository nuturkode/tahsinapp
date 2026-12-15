/*
 * Service worker IbadahKu — versi statis.
 * __CACHE_VERSION__ diganti hash build oleh tools/build-pwa.mjs; setiap build
 * yang mengubah berkas aplikasi menghasilkan cache baru dan cache lama dihapus.
 *
 * Strategi:
 * - Navigasi: selalu dari cache (index.html) agar aplikasi langsung terbuka
 *   walau sinyal lemah/putus; bila belum ada cache, ambil dari jaringan.
 * - Berkas aplikasi satu asal (app.js, styles.css, ikon): cache dulu, lalu
 *   diperbarui diam-diam di latar belakang saat jaringan tersedia.
 * - Pihak ketiga (font Amiri, library lazy): jaringan dulu, bila gagal pakai
 *   cache; hasil yang berhasil diunduh disimpan untuk dipakai offline.
 */
const VERSION = '__CACHE_VERSION__';
const CACHE = 'ibadahku-' + VERSION;
const SCOPE = self.registration.scope;
const PRECACHE = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png'
].map((path) => new URL(path, SCOPE).href);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('ibadahku-') && key !== CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

function saveResponse(request, response) {
  if (!response) return;
  if (response.ok || response.type === 'opaque') {
    const copy = response.clone();
    caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (request.mode === 'navigate') {
    event.respondWith(
      caches
        .match(new URL('./index.html', SCOPE).href)
        .then((cached) => cached || fetch(request).then((response) => { saveResponse(request, response); return response; }))
    );
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const network = fetch(request)
          .then((response) => {
            saveResponse(request, response);
            return response;
          })
          .catch(() => cached);
        return cached || network;
      })
    );
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        saveResponse(request, response);
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached || Response.error()))
  );
});
