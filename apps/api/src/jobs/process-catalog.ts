import { mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { TextStatus } from '@pkh/shared';
import { QueryTypes } from 'sequelize';
import sharp from 'sharp';
import { sequelize } from '../database/connection.ts';
import { Catalog, CatalogVersion } from '../database/models.ts';
import { pathsOf } from '../services/catalog-files.ts';
import { isOcrAvailable, runTool } from '../services/run-tool.ts';
import { enqueue } from './queue.ts';

const MAX_PAGES = 3000;
/** Halaman dengan huruf atau angka kurang dari ini dianggap tidak memiliki teks. */
const MIN_CHARS = 20;

/** Masalah pada filenya sendiri: pesan ditampilkan ke admin dan tidak dicoba ulang. */
class FileProblem extends Error {}

interface PageInfo {
  width: number;
  height: number;
}

/** Ukuran tiap halaman seperti yang terlihat, sudah termasuk putarannya. */
export async function inspect(path: string): Promise<PageInfo[]> {
  let info: string;
  try {
    info = await runTool('pdfinfo', ['-l', '-1', path], { timeoutMinutes: 2 });
  } catch (error) {
    if ((error as { code?: unknown }).code === 'ENOENT') throw error;
    const stderr = String((error as { stderr?: unknown }).stderr ?? '');
    throw new FileProblem(/password/i.test(stderr) ? 'PDF dikunci kata sandi.' : 'PDF rusak atau tidak dapat dibaca.');
  }
  if (/^Encrypted:\s+yes/m.test(info)) throw new FileProblem('PDF terkunci atau dibatasi hak aksesnya. Unggah versi yang tidak dikunci.');

  const pages: PageInfo[] = [];
  for (const [, number, w, h] of info.matchAll(/^Page\s+(\d+) size:\s+([\d.]+) x ([\d.]+)/gm)) {
    pages[Number(number) - 1] = { width: Math.round(Number(w)), height: Math.round(Number(h)) };
  }
  for (const [, number, angle] of info.matchAll(/^Page\s+(\d+) rot:\s+(\d+)/gm)) {
    const page = pages[Number(number) - 1];
    if (page && Number(angle) % 180 === 90) pages[Number(number) - 1] = { width: page.height, height: page.width };
  }
  if (!pages.length) throw new FileProblem('PDF tidak memiliki halaman.');
  if (pages.length > MAX_PAGES) throw new FileProblem(`PDF melebihi batas ${MAX_PAGES} halaman.`);
  return pages;
}

/**
 * Menyusun file agar viewer cukup mengunduh potongan yang dibaca. PDF.js memeriksa halaman terakhir saat membuka file
 * dan untuk itu membaca keterangan semua halaman, jadi keterangannya dikumpulkan dalam object stream. Jangan memakai
 * --linearize: keterangan halaman jadi tersebar, dan membuka katalog 300 halaman mengunduh hampir seluruh isinya.
 */
const arrange = (from: string, to: string) =>
  // Kode 3 = berhasil dengan peringatan.
  runTool('qpdf', ['--object-streams=generate', from, to], { okCodes: [0, 3] });

async function extractText(path: string, pageCount: number) {
  const output = await runTool('pdftotext', ['-enc', 'UTF-8', path, '-'], { timeoutMinutes: 10 });
  const pages = output.split('\f');
  // eslint-disable-next-line no-control-regex
  return Array.from({ length: pageCount }, (_, i) => (pages[i] ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim());
}

async function makeThumbnails(path: string, folder: string, work: string) {
  await runTool('pdftoppm', ['-jpeg', '-jpegopt', 'quality=90', '-scale-to', '400', path, join(work, 'p')], { timeoutMinutes: 30 });
  await mkdir(folder, { recursive: true });
  for (const file of await readdir(work)) {
    const page = /^p-(\d+)\.jpg$/.exec(file)?.[1];
    if (page) await writeFile(join(folder, `${Number(page)}.webp`), await sharp(join(work, file)).webp({ quality: 70 }).toBuffer());
  }
}

const hasText = (text: string) => (text.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= MIN_CHARS;

/**
 * Katalog Honda diawali petunjuk pemakaian yang memuat contoh tabel part milik motor lain. Daftar part sebenarnya
 * dimulai dari halaman berjudul "KELOMPOK MESIN" yang memuat kode kelompok (E-1, F-1). Bila tidak ada, semua halaman dipakai.
 */
const PARTS_START = /^KELOMPOK\s+(MESIN|RANGKA)\s[\s\S]*\b[EF]-\d/;
const findPartsStart = (texts: string[]) => Math.max(0, texts.findIndex((text) => PARTS_START.test(text))) + 1;

async function savePages(version: CatalogVersion, pages: PageInfo[], texts: string[], textStatus: TextStatus) {
  const { size } = await stat(pathsOf(version.filePath).document);
  await sequelize.transaction(async (transaction) => {
    await sequelize.query('DELETE FROM catalog_pages WHERE version_id = ?', { replacements: [version.id], transaction });
    for (let start = 0; start < pages.length; start += 100) {
      const rows = pages.slice(start, start + 100).map((p, i) => [version.id, start + i + 1, p.width, p.height, texts[start + i] || null]);
      await sequelize.query('INSERT INTO catalog_pages (version_id, page_number, width, height, text_content) VALUES ?', {
        replacements: [rows],
        type: QueryTypes.RAW,
        transaction,
      });
    }
    await version.update(
      { pageCount: pages.length, partsFromPage: findPartsStart(texts), fileSize: size, textStatus, refsTotal: null, refsFound: null, processStatus: 'ready', processError: null },
      { transaction },
    );
    await enqueue('catalog.match', { versionId: version.id }, transaction);
    await enqueue('catalog.spots', { versionId: version.id }, transaction);
    // Versi pertama langsung dipakai; versi berikutnya menunggu dipilih admin.
    await Catalog.update({ currentVersionId: version.id }, { where: { id: version.catalogId, currentVersionId: null }, transaction });
  });
}

async function withVersion(versionId: number, work: (version: CatalogVersion) => Promise<void>, onProblem: 'failed' | 'ready') {
  const version = await CatalogVersion.findByPk(versionId);
  if (!version) return; // Sudah dihapus admin sebelum sempat diproses.
  const paths = pathsOf(version.filePath);
  await version.update({ processStatus: 'processing', processError: null });
  await rm(paths.work, { recursive: true, force: true });
  await mkdir(paths.work, { recursive: true });
  try {
    await work(version);
  } catch (error) {
    const known = error instanceof FileProblem;
    await version.update({
      processStatus: onProblem,
      processError: known ? error.message : 'Pemrosesan gagal. Sistem akan mencoba lagi; bila tetap gagal, unggah ulang file.',
    });
    if (!known) throw error;
  } finally {
    await rm(paths.work, { recursive: true, force: true });
  }
}

export const processCatalog = ({ versionId }: { versionId: number }) =>
  withVersion(
    versionId,
    async (version) => {
      const paths = pathsOf(version.filePath);
      const pages = await inspect(paths.source);
      const arranged = join(paths.work, 'arranged.pdf');
      try {
        await arrange(paths.source, arranged);
      } catch (error) {
        if ((error as { code?: unknown }).code === 2) throw new FileProblem('PDF rusak atau tidak dapat dibaca.');
        throw error;
      }
      const texts = await extractText(arranged, pages.length);
      await makeThumbnails(arranged, paths.thumbs, paths.work);
      await rename(arranged, paths.document);
      const readable = texts.filter(hasText).length;
      await savePages(version, pages, texts, readable * 2 >= pages.length ? 'native' : 'none');
      await rm(paths.source, { force: true });
    },
    'failed',
  );

/** Menambahkan lapisan teks pada katalog hasil scan. Bila gagal, versi lama tetap bisa dipakai. */
export const ocrCatalog = ({ versionId }: { versionId: number }) =>
  withVersion(
    versionId,
    async (version) => {
      if (!(await isOcrAvailable())) throw new FileProblem('OCR belum terpasang di server.');
      const paths = pathsOf(version.filePath);
      const output = join(paths.work, 'ocr.pdf');
      const arranged = join(paths.work, 'arranged.pdf');
      try {
        await runTool(
          'ocrmypdf',
          ['--skip-text', '--rotate-pages', '--optimize', '1', '--output-type', 'pdf', '-l', 'ind+eng', '--jobs', '1', paths.document, output],
          { timeoutMinutes: 180 },
        );
      } catch {
        throw new FileProblem('OCR gagal membaca file ini. Katalog tetap bisa dibuka tanpa pencarian teks.');
      }
      await arrange(output, arranged);
      const pages = await inspect(arranged);
      const texts = await extractText(arranged, pages.length);
      await makeThumbnails(arranged, paths.thumbs, paths.work);
      await rename(arranged, paths.document);
      await savePages(version, pages, texts, texts.some(hasText) ? 'ocr' : 'none');
    },
    'ready',
  );
