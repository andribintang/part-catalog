import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import { type PrecacheEntry, cleanupOutdatedCaches, matchPrecache, precacheAndRoute } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst } from 'workbox-strategies';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (string | PrecacheEntry)[] };

// Versi baru menunggu sampai aplikasi memintanya (lihat lib/service-worker.ts).
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') void self.skipWaiting();
});
clientsClaim();
cleanupOutdatedCaches();

// Didaftarkan sebelum precache agar "/" selalu dicek ke server, bukan diambil dari precache.
registerRoute(
  ({ request }) => request.mode === 'navigate',
  async ({ request }) => {
    try {
      return await fetch(request);
    } catch {
      return (await matchPrecache('/index.html')) ?? Response.error();
    }
  },
);

precacheAndRoute(self.__WB_MANIFEST);

// Nama gambar berganti setiap kali fotonya diganti, jadi salinan di cache tidak pernah usang.
registerRoute(
  ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/media/'),
  new CacheFirst({ cacheName: 'images', plugins: [new ExpirationPlugin({ maxEntries: 150, purgeOnQuotaError: true })] }),
);

const PRIVATE_API = /^\/api\/v1\/(admin|auth|me)(\/|$)/;

/**
 * Jaringan selalu didahulukan; cache hanya dipakai saat jaringan gagal. Tidak ada
 * batas waktu yang diam-diam beralih ke cache, karena harga lama bisa menyesatkan.
 */
registerRoute(
  ({ url, sameOrigin }) =>
    sameOrigin && url.pathname.startsWith('/api/v1/') && !PRIVATE_API.test(url.pathname),
  new NetworkFirst({
    cacheName: 'api-public',
    plugins: [
      new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 60 * 24 * 3600, purgeOnQuotaError: true }),
      {
        // Menandai jawaban dari cache supaya aplikasi bisa memberi tahu pengguna.
        cachedResponseWillBeUsed: async ({ cachedResponse }) => {
          if (!cachedResponse) return null;
          const headers = new Headers(cachedResponse.headers);
          headers.set('X-Cached-At', cachedResponse.headers.get('Date') ?? '');
          return new Response(cachedResponse.body, { status: cachedResponse.status, headers });
        },
      },
    ],
  }),
);
