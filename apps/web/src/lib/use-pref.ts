import { useState } from 'react';

/** Pilihan tampilan yang diingat di perangkat ini. */
export function usePref<T extends string>(name: string, options: readonly T[], initial: T) {
  const key = `pkh:pref:${name}`;
  const [value, setValue] = useState<T>(() => {
    try {
      return options.find((o) => o === localStorage.getItem(key)) ?? initial;
    } catch {
      return initial; // Penyimpanan diblokir.
    }
  });
  const change = (next: T) => {
    setValue(next);
    try {
      localStorage.setItem(key, next);
    } catch {
      // Tetap berlaku sampai halaman ditutup.
    }
  };
  return [value, change] as const;
}
