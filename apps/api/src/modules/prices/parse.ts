import { readFile } from 'node:fs/promises';
import { HET_MAX, type ImportMapping, isPartNumber, normalizePartNumber } from '@pkh/shared';
import { parse } from 'csv-parse/sync';
import { readSheet } from 'read-excel-file/node';

export type Cell = string | number | null;
export class FileProblem extends Error {}

const toCell = (value: unknown): Cell => {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return value;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).trim() || null;
};

/** Karakter ke-128 sampai 191 pada kode halaman DOS (CP437). */
const DOS = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐';

/**
 * Sebagian nama di file harga resmi pernah salah dibaca sebagai teks DOS: spasi khusus menjadi "┬á",
 * derajat menjadi "┬░", tanda kali menjadi "├ù". Dikembalikan ke karakter aslinya, lalu spasinya dirapikan.
 */
export const cleanName = (text: string) =>
  text
    .replace(/([┬├])(.)/gu, (pair, lead: string, next: string) => {
      const at = DOS.indexOf(next);
      return at < 0 ? pair : String.fromCharCode(at + (lead === '┬' ? 0x80 : 0xc0));
    })
    .replace(/\s+/g, ' ')
    .trim();

function parseCsv(buffer: Buffer): string[][] {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    text = new TextDecoder('windows-1252').decode(buffer);
  }
  const sample = text.split(/\r?\n/, 20).join('\n');
  const delimiter = [';', '\t', ','].map((d) => [d, sample.split(d).length] as const).reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  return parse(text, { delimiter, relax_column_count: true, relax_quotes: true, skip_empty_lines: false, bom: true });
}

export async function readTable(path: string): Promise<Cell[][]> {
  try {
    const buffer = await readFile(path);
    const rows: unknown[][] = path.endsWith('.csv') ? parseCsv(buffer) : await readSheet(buffer);
    return rows.map((row) => row.map(toCell));
  } catch {
    throw new FileProblem('File tidak dapat dibaca. Simpan ulang sebagai .xlsx atau .csv lalu unggah lagi.');
  }
}

const ALIASES: Record<keyof ImportMapping, RegExp> = {
  partNumber: /^(part\s*(no|number|num)|no(mor)?\s*part|kode\s*(part|barang)|part\s*code|partno|pn)\b/i,
  het: /^(het|harga|price|retail)\b/i,
  name: /^(part\s*(name|desc)|nama|desc|deskripsi|keterangan|description)/i,
  category: /^(kategori|category|group|kelompok|jenis)\b/i,
  status: /^(status|discontinued?)\b/i,
};

const clean = (cell: Cell | undefined) => String(cell ?? '').replace(/[_.\s]+/g, ' ').trim();

function guess(columns: string[]): ImportMapping | null {
  const find = (key: keyof ImportMapping) => {
    const at = columns.findIndex((c) => ALIASES[key].test(c));
    return at < 0 ? null : at;
  };
  const [partNumber, het] = [find('partNumber'), find('het')];
  return partNumber === null || het === null ? null : { partNumber, het, name: find('name'), category: find('category'), status: find('status') };
}

/** Mencari baris judul di bagian atas file; sering ada kop surat sebelum tabelnya. */
export function detectColumns(rows: Cell[][]) {
  const top = rows.slice(0, 30);
  const titled = top.findIndex((row) => guess(row.map(clean)) !== null);
  const headerRow = titled >= 0 ? titled : top.findIndex((row) => row.filter((c) => c !== null).length >= 2);
  if (headerRow < 0) throw new FileProblem('File kosong atau hanya berisi satu kolom.');
  const columns = rows[headerRow]!.map(clean);
  const width = Math.min(200, Math.max(...rows.slice(headerRow, headerRow + 50).map((r) => r.length)));
  while (columns.length < width) columns.push('');
  const samples = rows.slice(headerRow + 1, headerRow + 4).map((row) => columns.map((_, i) => String(row[i] ?? '').slice(0, 60)));
  return { headerRow, columns: columns.map((c, i) => c || `Kolom ${i + 1}`), samples, mapping: guess(columns) };
}

/** Mengembalikan harga Rupiah bulat, atau pesan kesalahan. */
export function parseHet(cell: Cell): number | string {
  if (cell === null) return 'Harga kosong';
  let value: number;
  if (typeof cell === 'number') value = Math.abs(cell - Math.round(cell)) < 1e-6 ? Math.round(cell) : cell;
  else {
    const text = cell.replace(/^rp\.?\s*/i, '').replace(/,-$/, '').replace(/\s/g, '');
    const match = /^(-?)(\d{1,3}(?:([.,])\d{3}(?:\3\d{3})*)?|\d+)(?:([.,])(\d{1,2}))?$/.exec(text);
    if (!match || (match[4] && match[4] === match[3])) return `Harga "${cell}" tidak dikenali`;
    value = Number(match[2]!.replace(/[.,]/g, '')) + Number(`0.${match[5] ?? 0}`);
    if (match[1]) value = -value;
  }
  if (value <= 0) return 'Harga harus lebih dari 0';
  if (!Number.isInteger(value)) return `Harga "${cell}" berupa pecahan. Periksa pemisah ribuan di file`;
  if (value > HET_MAX) return 'Harga terlalu besar';
  return value;
}

/** true: tidak diproduksi lagi, false: masih, null: tidak disebutkan. Teks berarti nilainya tidak dikenal. */
export function parseStatus(cell: Cell): boolean | null | string {
  if (cell === null) return null;
  const text = String(cell).trim();
  if (/^(dis[ck]ontinue?d?|disc|tidak aktif|non[\s-]?aktif|inactive|stop produksi)$/i.test(text)) return true;
  if (/^(aktif|active|continued?|tersedia)$/i.test(text)) return false;
  return `Status "${text.slice(0, 40)}" tidak dikenali dan diabaikan`;
}

export function parsePartNumber(cell: Cell): { norm: string; warning?: string } | { error: string } {
  if (cell === null) return { error: 'Part Number kosong' };
  if (typeof cell === 'number') {
    if (!Number.isSafeInteger(cell) || cell >= 1e15) return { error: 'Part Number berubah menjadi angka di Excel dan sebagian digitnya hilang. Format kolomnya sebagai Teks' };
    const norm = String(cell);
    return isPartNumber(norm)
      ? { norm, warning: 'Part Number tersimpan sebagai angka di Excel; nol di depan bisa hilang' }
      : { error: `Part Number "${cell}" tidak valid` };
  }
  if (/^\d+([.,]\d+)?E\+\d+$/i.test(cell)) return { error: `Part Number berubah menjadi notasi ilmiah (${cell}). Format kolomnya sebagai Teks` };
  const norm = normalizePartNumber(cell);
  return isPartNumber(norm) ? { norm } : { error: `Part Number "${cell.slice(0, 40)}" tidak valid` };
}
