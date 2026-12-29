import { isPartNumber } from '@pkh/shared';

/** PDF sering memecah satu nomor menjadi beberapa potong, misalnya "06455 - KVB - 930". */
const MAX_PIECES = 5;
/** Gabungan pendek terlalu mudah cocok kebetulan (nomor urut, jumlah, ukuran). */
const MIN_JOINED = 8;
const DASH = '[\\-‐-―]';
const JOINABLE = new RegExp(`^[ \\t\\u00a0]*${DASH}?[ \\t\\u00a0]*$`);
const GLUED = new RegExp(`^${DASH}$`);

/**
 * Mencari Part Number yang sudah terdaftar di dalam teks. Yang terpanjang didahulukan, dan
 * nomor yang masih bersambung tanda hubung ditolak: "06455-KVB-930ZA" bukan "06455-KVB-930".
 */
export function findPartNumbers<T>(text: string, known: ReadonlyMap<string, T>): Set<T> {
  const found = new Set<T>();
  for (const line of text.toUpperCase().split(/[\r\n\f]+/)) {
    const pieces = [...line.matchAll(/[A-Z0-9]+/g)].map((m) => ({ text: m[0], start: m.index, end: m.index + m[0].length }));
    const gap = (i: number) => line.slice(pieces[i]!.end, pieces[i + 1]?.start ?? line.length);
    let i = 0;
    while (i < pieces.length) {
      let next = i + 1;
      if (i === 0 || !GLUED.test(gap(i - 1))) {
        let joined = '';
        let longest: T | undefined;
        for (let j = i; j < Math.min(pieces.length, i + MAX_PIECES); j++) {
          joined += pieces[j]!.text;
          const id = isPartNumber(joined) && (j === i || joined.length >= MIN_JOINED) ? known.get(joined) : undefined;
          const continues = j + 1 < pieces.length && GLUED.test(gap(j));
          if (id !== undefined && !continues) {
            next = j + 1;
            longest = id;
          }
          if (j + 1 >= pieces.length || !JOINABLE.test(gap(j))) break;
        }
        if (longest !== undefined) found.add(longest);
      }
      i = next;
    }
  }
  return found;
}
