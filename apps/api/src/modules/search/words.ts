import { wordsOf } from '@pkh/shared';
import { select } from '../../services/db.ts';

/** Jarak salah ketik: huruf kurang, lebih, berbeda, atau dua huruf bersebelahan tertukar. */
export function typoDistance(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let older: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      let cost = Math.min(previous[j]! + 1, row[j - 1]! + 1, previous[j - 1]! + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cost = Math.min(cost, older[j - 2]! + 1);
      row.push(cost);
    }
    if (Math.min(...row) > max) return max + 1;
    older = previous;
    previous = row;
  }
  return previous[b.length]!;
}

let cache: { key: string; words: Map<string, number> } | null = null;

/** Kata yang ada di nama part dan kategori, beserta jumlah kemunculannya. */
async function vocabulary() {
  const [state] = await select<{ total: number; latest: Date | null }>('SELECT COUNT(*) AS total, MAX(updated_at) AS latest FROM spare_parts');
  const key = `${state!.total}:${state!.latest?.getTime()}`;
  if (cache?.key === key) return cache.words;
  const words = new Map<string, number>();
  const rows = await select<{ name: string }>('SELECT name FROM spare_parts WHERE is_active UNION ALL SELECT name FROM spare_part_categories');
  // Angka murni tidak pernah ditebak, jadi tidak perlu disimpan.
  for (const { name } of rows) for (const word of wordsOf(name)) if (!/^\d+$/.test(word)) words.set(word, (words.get(word) ?? 0) + 1);
  cache = { key, words };
  return words;
}

/** Mengganti kata yang tidak dikenal dengan kata terdekat. Null bila tidak ada yang bisa diperbaiki. */
export async function correctWords(tokens: string[], extra: string[]) {
  const known = new Map(await vocabulary());
  for (const word of extra) known.set(word, (known.get(word) ?? 0) + 1);
  const all = [...known];
  let changed = false;
  const corrected = tokens.map((token) => {
    // Angka dan kode tidak ditebak: salah satu digit berarti part yang berbeda.
    if (token.length < 3 || /\d/.test(token) || all.some(([w]) => w.includes(token))) return token;
    // Kata pendek hanya diperbaiki bila hurufnya tertukar. Mengganti satu huruf dari empat hampir selalu menjadi barang lain ("busi", "bush").
    const short = token.length <= 4;
    const letters = [...token].sort().join('');
    const max = short ? 1 : 2;
    let best: { word: string; distance: number; count: number } | null = null;
    for (const [word, count] of all) {
      if (word.length < 3 || /\d/.test(word) || (short && [...word].sort().join('') !== letters)) continue;
      const distance = typoDistance(token, word, max);
      if (distance <= max && (!best || distance < best.distance || (distance === best.distance && count > best.count))) best = { word, distance, count };
    }
    if (!best) return token;
    changed = true;
    return best.word;
  });
  return changed ? corrected : null;
}
