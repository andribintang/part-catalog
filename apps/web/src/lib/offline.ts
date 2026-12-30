import type { CatalogDetail } from '@pkh/shared';
import { ApiError, api } from './api.ts';
import { deviceList } from './library.ts';
import { OFFLINE_CACHE } from './offline-cache.ts';

export interface OfflineCatalog {
  slug: string;
  title: string;
  detail: string;
  fileUrl: string;
  size: number;
  /** Disimpan atas permintaan pengguna, jadi tidak pernah dihapus otomatis. */
  pinned: boolean;
}

const AUTO_MAX = 15 * 1024 * 1024;
const AUTO_TOTAL = 100 * 1024 * 1024;

const isRecord = (v: unknown): v is OfflineCatalog => {
  const r = v as OfflineCatalog | null;
  return typeof r === 'object' && r !== null && [r.slug, r.title, r.detail, r.fileUrl].every((t) => typeof t === 'string') && typeof r.size === 'number' && typeof r.pinned === 'boolean';
};
/** Yang paling baru dibuka ada di depan. */
export const offlineCatalogs = deviceList('offline', 200, isRecord, (a, b) => a.slug === b.slug);

export const canSaveOffline = () => 'caches' in window && !!navigator.serviceWorker?.controller;
const jsonUrl = (slug: string) => `/api/v1/catalogs/${slug}`;
const openCache = () => caches.open(OFFLINE_CACHE);

export async function removeOffline(record: OfflineCatalog) {
  offlineCatalogs.remove(record);
  const cache = await openCache();
  await Promise.all([cache.delete(record.fileUrl), cache.delete(jsonUrl(record.slug))]);
}

/** Menghapus simpanan otomatis yang paling lama tidak dibuka sampai cukup untuk `incoming` byte. */
async function makeRoom(incoming: number, except: string) {
  let total = incoming;
  for (const r of offlineCatalogs.get().filter((r) => !r.pinned && r.slug !== except)) {
    total += r.size;
    if (total > AUTO_TOTAL) await removeOffline(r);
  }
}

const running = new Map<string, Promise<void>>();

async function download(catalog: CatalogDetail, pinned: boolean, onProgress?: (percent: number) => void) {
  const { slug, document: doc } = catalog;
  const cache = await openCache();
  const previous = offlineCatalogs.get().find((r) => r.slug === slug);
  if (previous?.fileUrl !== doc.fileUrl || !(await cache.match(doc.fileUrl))) {
    if (!pinned) await makeRoom(doc.fileSize, slug);
    const response = await fetch(doc.fileUrl);
    if (!response.ok || !response.body) throw new Error('Katalog gagal diunduh. Coba lagi.');
    let received = 0;
    const counted = response.body.pipeThrough(
      new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
        transform(chunk, controller) {
          received += chunk.byteLength;
          onProgress?.(Math.min(99, Math.floor((received / doc.fileSize) * 100)));
          controller.enqueue(chunk);
        },
      }),
    );
    try {
      await cache.put(doc.fileUrl, new Response(counted, { headers: { 'Content-Type': 'application/pdf', 'Content-Length': String(doc.fileSize), 'Accept-Ranges': 'bytes' } }));
      if (received !== doc.fileSize) throw new Error('Unduhan terputus. Coba lagi.');
    } catch (error) {
      await cache.delete(doc.fileUrl);
      if ((error as Error).name === 'QuotaExceededError') throw new Error('Penyimpanan perangkat penuh. Hapus katalog lain lalu coba lagi.', { cause: error });
      throw new Error('Unduhan terputus. Coba lagi.', { cause: error });
    }
    if (previous && previous.fileUrl !== doc.fileUrl) await cache.delete(previous.fileUrl);
  }
  // Data katalog disimpan bersama filenya, supaya keduanya selalu dari versi yang sama.
  await cache.put(jsonUrl(slug), new Response(JSON.stringify({ data: catalog }), { headers: { 'Content-Type': 'application/json', Date: new Date().toUTCString() } }));
  offlineCatalogs.add({ slug, title: catalog.title, detail: catalog.model.name, fileUrl: doc.fileUrl, size: doc.fileSize, pinned: pinned || !!previous?.pinned });
}

/** Satu unduhan per katalog; permintaan kedua menunggu yang pertama selesai. */
export async function saveOffline(catalog: CatalogDetail, pinned: boolean, onProgress?: (percent: number) => void) {
  await running.get(catalog.slug)?.catch(() => {});
  const work = download(catalog, pinned, onProgress).finally(() => running.delete(catalog.slug));
  running.set(catalog.slug, work);
  await work;
}

const saveData = () => {
  const c = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !!c?.saveData || /2g/.test(c?.effectiveType ?? '');
};

/** Dipanggil setelah katalog dibaca beberapa saat. Simpanan yang sudah ada diperbarui bila versinya berganti. */
export async function keepForOffline(catalog: CatalogDetail) {
  if (!navigator.onLine || !canSaveOffline()) return;
  const saved = offlineCatalogs.get().find((r) => r.slug === catalog.slug);
  if (!saved?.pinned && (saveData() || catalog.document.fileSize > AUTO_MAX)) return;
  await saveOffline(catalog, false).catch(() => {}); // Hanya usaha tambahan; pembacaan tidak terganggu.
}

let synced = false;
/** Sekali tiap aplikasi dibuka: ganti yang versinya lama, hapus yang sudah ditarik admin. */
export async function syncOffline() {
  if (synced || !navigator.onLine || !canSaveOffline()) return;
  synced = true;
  for (const record of offlineCatalogs.get().toReversed()) {
    try {
      const catalog = await api.get<CatalogDetail>(`/catalogs/${record.slug}`);
      if (catalog.document.fileUrl === record.fileUrl) continue;
      if (saveData()) continue;
      await saveOffline(catalog, record.pinned);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) await removeOffline(record);
    }
  }
}
