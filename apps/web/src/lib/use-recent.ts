import { useEffect } from 'react';
import { type LibraryItem, recent } from './library.ts';

/** Mencatat halaman ini di "Terakhir dilihat" begitu datanya tersedia. */
export function useRecent(item: LibraryItem | undefined) {
  const key = item && JSON.stringify(item);
  useEffect(() => {
    if (key) recent.add(JSON.parse(key) as LibraryItem);
  }, [key]);
}
