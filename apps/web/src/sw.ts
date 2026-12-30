import type { PushMessage } from '@pkh/shared';
import { clientsClaim } from 'workbox-core';
import { ExpirationPlugin } from 'workbox-expiration';
import { type PrecacheEntry, cleanupOutdatedCaches, matchPrecache, precacheAndRoute } from 'workbox-precaching';
import { createPartialResponse } from 'workbox-range-requests';
import { registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst } from 'workbox-strategies';

import { OFFLINE_CACHE } from './lib/offline-cache.ts';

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

// Alamat foto dan thumbnail berganti setiap kali isinya diganti, jadi salinan di cache tidak pernah usang.
registerRoute(
  ({ url, sameOrigin }) => sameOrigin && (url.pathname.startsWith('/media/') || /^\/api\/v1\/files\/.+\.webp$/.test(url.pathname)),
  new CacheFirst({ cacheName: 'images', plugins: [new ExpirationPlugin({ maxEntries: 400, purgeOnQuotaError: true })] }),
);

// Katalog yang tersimpan offline dibaca dari perangkat, per potongan seperti dari server.
registerRoute(
  ({ url, sameOrigin }) => sameOrigin && !url.search && /^\/api\/v1\/files\/catalogs\/[^/]+\.pdf$/.test(url.pathname),
  async ({ request }) => {
    const saved = await (await caches.open(OFFLINE_CACHE)).match(request.url);
    if (!saved) return fetch(request);
    return request.headers.has('Range') ? createPartialResponse(request, saved) : saved;
  },
);

// Berkas aplikasi yang tidak ikut precache, terutama PDF Viewer. Namanya memuat hash atau versi.
registerRoute(
  ({ url, sameOrigin }) => sameOrigin && /^\/(assets|pdfjs)\//.test(url.pathname) && !url.pathname.startsWith('/assets/admin-'),
  new CacheFirst({ cacheName: 'app-files', plugins: [new ExpirationPlugin({ maxEntries: 80, purgeOnQuotaError: true })] }),
);

const PRIVATE_API = /^\/api\/v1\/(admin|auth|me)(\/|$)/;

/**
 * Jaringan selalu didahulukan; cache hanya dipakai saat jaringan gagal. Tidak ada
 * batas waktu yang diam-diam beralih ke cache, karena harga lama bisa menyesatkan.
 */
registerRoute(
  ({ url, sameOrigin }) =>
    sameOrigin && url.pathname.startsWith('/api/v1/') && !PRIVATE_API.test(url.pathname) && !url.pathname.startsWith('/api/v1/files/'),
  new NetworkFirst({
    cacheName: 'api-public',
    plugins: [
      new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 60 * 24 * 3600, purgeOnQuotaError: true }),
      {
        // Menandai jawaban dari cache supaya aplikasi bisa memberi tahu pengguna.
        // Data katalog yang tersimpan bersama PDF-nya didahulukan, agar versinya selalu sama.
        cachedResponseWillBeUsed: async ({ request, cachedResponse: recent }) => {
          const cachedResponse = (await (await caches.open(OFFLINE_CACHE)).match(request.url)) ?? recent;
          if (!cachedResponse) return null;
          const headers = new Headers(cachedResponse.headers);
          headers.set('X-Cached-At', cachedResponse.headers.get('Date') ?? '');
          return new Response(cachedResponse.body, { status: cachedResponse.status, headers });
        },
      },
    ],
  }),
);

// Pembaruan yang lebih baru menggantikan notifikasi lama yang belum dibuka.
self.addEventListener('push', (event) => {
  const { title, body, url } = event.data?.json() as PushMessage;
  event.waitUntil(self.registration.showNotification(title, { body, tag: 'pembaruan', icon: '/icon-192.png', data: { url }, lang: 'id' }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { url } = event.notification.data as { url: string };
  event.waitUntil(
    (async () => {
      const target = new URL(url, self.location.origin).href;
      const open = await self.clients.matchAll({ type: 'window' });
      const same = open.find((c) => c.url === target);
      return same ? same.focus() : self.clients.openWindow(target);
    })(),
  );
});
