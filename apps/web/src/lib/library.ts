import { useSyncExternalStore } from 'react';

/**
 * Favorit dan riwayat, hanya di perangkat ini. Harga sengaja tidak disimpan:
 * nilainya selalu diambil ulang saat halamannya dibuka.
 */
export interface LibraryItem {
  kind: 'part' | 'model' | 'catalog';
  url: string;
  title: string;
  detail: string;
}

const isItem = (v: unknown): v is LibraryItem =>
  typeof v === 'object' && v !== null && ['url', 'title', 'detail', 'kind'].every((k) => typeof (v as Record<string, unknown>)[k] === 'string') && /^\/(?!\/)/.test((v as LibraryItem).url);
const isText = (v: unknown): v is string => typeof v === 'string';

export function deviceList<T>(name: string, max: number, valid: (v: unknown) => v is T, same: (a: T, b: T) => boolean) {
  const key = `pkh:${name}`;
  const listeners = new Set<() => void>();
  const load = (): T[] => {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
      return Array.isArray(value) ? value.filter(valid) : [];
    } catch {
      return []; // Penyimpanan diblokir atau isinya rusak.
    }
  };
  let items = load();
  const set = (next: T[]) => {
    items = next.slice(0, max);
    try {
      localStorage.setItem(key, JSON.stringify(items));
    } catch {
      // Mode privat atau penuh: tetap berlaku sampai aplikasi ditutup.
    }
    listeners.forEach((l) => l());
  };
  window.addEventListener('storage', (e) => {
    if (e.key !== key && e.key !== null) return;
    items = load();
    listeners.forEach((l) => l());
  });
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  return {
    get: () => items,
    use: () => useSyncExternalStore(subscribe, () => items),
    add: (item: T) => set([item, ...items.filter((i) => !same(i, item))]),
    remove: (item: T) => set(items.filter((i) => !same(i, item))),
    clear: () => set([]),
  };
}

const sameUrl = (a: LibraryItem, b: LibraryItem) => a.url === b.url;
export const favorites = deviceList('favorites', 500, isItem, sameUrl);
export const recent = deviceList('recent', 20, isItem, sameUrl);
export const searches = deviceList('searches', 10, isText, (a, b) => a.toLowerCase() === b.toLowerCase());
