import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { PageSpots, SpotBox } from '@pkh/shared';
import { sequelize } from '../database/connection.ts';
import { CatalogVersion } from '../database/models.ts';
import { UPLOAD_TMP, pathsOf } from '../services/catalog-files.ts';
import { type Box, type GrayImage, readDiagram } from '../services/read-diagram.ts';
import { runTool } from '../services/run-tool.ts';
import { inspect } from './process-catalog.ts';

/** Angka di gambar menjadi sekitar 39 piksel: cukup tajam dibedakan, dan satu halaman hanya sekitar 35 MB di memori. */
const DPI = 600;
const PX = DPI / 72;
const PART_NUMBER = /^(?=(?:.*\d){3})[0-9A-Z]{5}-[0-9A-Z]{3,5}(?:-[0-9A-Z]{2,5})?$/;
const REF = /^\d{1,2}$/;

interface Word extends Box {
  text: string;
}
interface TextPage {
  width: number;
  height: number;
  words: Word[];
}

async function readWords(path: string): Promise<TextPage[]> {
  // Ukuran dari pdftotext tertukar pada halaman yang diputar, jadi diambil dari pdfinfo.
  const [html, sizes] = await Promise.all([runTool('pdftotext', ['-bbox', '-cropbox', '-enc', 'UTF-8', path, '-'], { timeoutMinutes: 10 }), inspect(path)]);
  return html
    .split('<page ')
    .slice(1)
    .map((page, i) => {
      const words = [...page.matchAll(/<word xMin="([-\d.]+)" yMin="([-\d.]+)" xMax="([-\d.]+)" yMax="([-\d.]+)">([^<]*)</g)].map(([, x0, y0, x1, y1, text]) => ({
        x: Number(x0),
        y: Number(y0),
        w: Number(x1) - Number(x0),
        h: Number(y1) - Number(y0),
        text: text!.trim(),
      }));
      return { ...sizes[i]!, words };
    });
}

const middle = (b: Box) => b.y + b.h / 2;
const sameLine = (a: Box, b: Box) => Math.abs(middle(a) - middle(b)) < Math.min(a.h, b.h) * 0.35;

/** Kode kelompok di judul halaman, misalnya "F-20-40". Daftar yang bersambung memakai kode yang sama. */
function groupOf({ words, height }: TextPage) {
  // Judul berhuruf besar; tulisan kecil seperti "E-14" di gambar atau tabel hanya rujukan.
  for (const start of words.filter((w) => w.y < height * 0.3 && w.h > height * 0.025 && /^[EF](-|$)/.test(w.text))) {
    const line = words.filter((w) => w.x >= start.x && sameLine(w, start)).sort((a, b) => a.x - b.x);
    const code = /^[EF](?:-\d{1,3})+(?=\s|$)/.exec(line.map((w) => w.text).join(' ').replace(/\s*-\s*/g, '-'));
    if (code) return code[0];
  }
  return null;
}

interface Row extends Box {
  ref: number | null;
  number: string;
}

/** Baris daftar part. Nomor yang tidak memakai tanda hubung ("HB6204") dikenali dari kolomnya. */
function rowsOf({ words }: TextPage, inGroup: boolean): Row[] {
  const numbers = words.filter((w) => PART_NUMBER.test(w.text));
  if (!numbers.length) return [];
  if (inGroup) {
    const column = numbers[0]!.x;
    const top = Math.min(...numbers.map((n) => n.y));
    for (const w of words) if (Math.abs(w.x - column) < 1.5 && w.y > top && /^(?=.*\d)[0-9A-Z]{6,}$/.test(w.text)) numbers.push(w);
  }
  let ref: number | null = null;
  return numbers
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((n) => {
      const line = words.filter((w) => w !== n && sameLine(w, n));
      const mark = inGroup ? line.filter((w) => w.x < n.x && n.x - w.x < 70 && REF.test(w.text)).sort((a, b) => b.x - a.x)[0] : undefined;
      // Baris tanpa angka adalah pilihan lain untuk angka di atasnya.
      if (mark) ref = Number(mark.text);
      let right = n.x + n.w;
      for (const w of line.filter((w) => w.x > n.x).sort((a, b) => a.x - b.x)) {
        if (w.x - right > 60 || PART_NUMBER.test(w.text)) break;
        right = Math.max(right, w.x + w.w);
      }
      const left = mark?.x ?? n.x;
      return { ref, number: n.text, x: left, y: n.y, w: right - left, h: n.h };
    });
}

async function renderPage(path: string, page: number, height: number, work: string): Promise<GrayImage> {
  const out = join(work, 'page');
  await runTool('pdftoppm', ['-gray', '-cropbox', '-r', String(DPI), '-f', String(page), '-l', String(page), '-x', '0', '-y', '0', '-W', '0', '-H', String(Math.ceil(height * PX)), '-singlefile', path, out], { timeoutMinutes: 2 });
  const file = await readFile(`${out}.pgm`);
  const header = /^P5\s+(\d+)\s+(\d+)\s+255\s/.exec(file.subarray(0, 64).toString('latin1'))!;
  return { width: Number(header[1]), height: Number(header[2]), data: file.subarray(header[0].length) };
}

/** Letak tiap angka di gambar dan tiap baris daftar part, sebagai bagian dari lebar dan tinggi halaman. */
export async function locateSpots(path: string, work: string, fromPage = 1) {
  const pages = (await readWords(path)).map((page, i) => {
    const group = i + 1 >= fromPage ? groupOf(page) : null;
    return { ...page, number: i + 1, group, rows: i + 1 >= fromPage ? rowsOf(page, group !== null) : [] };
  });
  // Baris pertama halaman sambungan bisa tanpa angka: itu lanjutan angka terakhir di halaman sebelumnya.
  for (const [i, page] of pages.entries()) {
    const before = pages[i - 1];
    if (page.group && before?.group === page.group) for (const row of page.rows) row.ref ??= before.rows.at(-1)?.ref ?? null;
  }
  const refsOf = new Map<string, Set<number>>();
  for (const { group, rows } of pages) {
    if (!group) continue;
    const refs = refsOf.get(group) ?? new Set();
    for (const r of rows) if (r.ref) refs.add(r.ref);
    refsOf.set(group, refs);
  }
  const seen = new Set<string>();
  const result: { page: number; spots: PageSpots }[] = [];
  for (const page of pages) {
    const refs = page.group ? refsOf.get(page.group)! : null;
    const scale = ({ x, y, w, h }: Box): SpotBox => [x / page.width, y / page.height, w / page.width, h / page.height].map((n) => Math.round(n * 1e4) / 1e4) as SpotBox;
    const marks: PageSpots['marks'] = [];
    if (refs?.size) {
      const bottom = page.rows.length ? Math.min(...page.rows.map((r) => r.y)) : page.height;
      const image = await renderPage(path, page.number, bottom, work);
      const text = page.words.map((w) => ({ x: w.x * PX, y: w.y * PX, w: w.w * PX, h: w.h * PX }));
      for (const { ref, ...box } of readDiagram(image, DPI, refs, text)) {
        marks.push([ref, ...scale({ x: box.x / PX, y: box.y / PX, w: box.w / PX, h: box.h / PX })]);
        seen.add(`${page.group}:${ref}`);
      }
    }
    const rows = page.rows.map(({ ref, number, ...box }): PageSpots['rows'][number] => [ref, number, ...scale(box)]);
    if (marks.length || rows.length) result.push({ page: page.number, spots: { group: page.group, marks, rows } });
  }
  return { pages: result, refsTotal: [...refsOf.values()].reduce((sum, refs) => sum + refs.size, 0), refsFound: seen.size };
}

export async function findSpots({ versionId }: { versionId: number }) {
  const version = await CatalogVersion.findByPk(versionId);
  if (version?.processStatus !== 'ready') return;
  const work = await mkdtemp(join(UPLOAD_TMP, 'spots-'));
  try {
    const { pages, refsTotal, refsFound } = version.textStatus === 'none' ? { pages: [], refsTotal: 0, refsFound: 0 } : await locateSpots(pathsOf(version.filePath).document, work, version.partsFromPage);
    await sequelize.transaction(async (transaction) => {
      await sequelize.query('UPDATE catalog_pages SET spots = NULL WHERE version_id = ?', { replacements: [versionId], transaction });
      for (const { page, spots } of pages) {
        await sequelize.query('UPDATE catalog_pages SET spots = ? WHERE version_id = ? AND page_number = ?', { replacements: [JSON.stringify(spots), versionId, page], transaction });
      }
      await version.update({ refsTotal, refsFound }, { transaction });
    });
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
