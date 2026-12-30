import { mkdirSync } from 'node:fs';
import {
  IMPORT_MAX_MB,
  comparisonQuerySchema,
  idParamSchema,
  importRowsQuerySchema,
  pageQuerySchema,
  publicPriceQuerySchema,
} from '@pkh/shared';
import { type Request, type Response, Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { requirePermission } from '../../middleware/auth.ts';
import { AppError } from '../../middleware/errors.ts';
import { UPLOAD_TMP } from '../../services/catalog-files.ts';
import { CSV_BOM, csvLine } from '../../services/csv.ts';
import { todayWib } from '../../services/wib.ts';
import { comparePrices } from './comparison.ts';
import * as queries from './queries.ts';
import * as service from './service.ts';

const idOf = (req: Request) => idParamSchema.parse(req.params).id;
const positive = z.coerce.number().int().positive();

mkdirSync(UPLOAD_TMP, { recursive: true });
const fileUpload = multer({ dest: UPLOAD_TMP, limits: { fileSize: IMPORT_MAX_MB * 1024 * 1024, files: 1, fields: 0 } }).single('file');

/** Dikirim bertahap supaya ratusan ribu baris tidak ditampung di memori. */
async function sendCsv<T>(res: Response, name: string, header: string[], next: (last: T | null) => Promise<T[]>, line: (row: T) => (string | number | null)[]) {
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' });
  res.write(CSV_BOM + csvLine(header));
  for (let rows = await next(null); rows.length; rows = await next(rows.at(-1)!)) {
    if (res.destroyed) return;
    if (!res.write(rows.map((r) => csvLine(line(r))).join(''))) await new Promise((resolve) => res.once('drain', resolve).once('close', resolve));
  }
  res.end();
}

export const pricePublicRoutes = Router()
  .get('/prices', async (req, res) => {
    res.json(await queries.listPublicPrices(publicPriceQuerySchema.parse(req.query)));
  })
  .get('/prices/info', async (_req, res) => {
    res.json({ data: await queries.getPriceInfo() });
  })
  .get('/prices/export', async (_req, res) => {
    if (!(await queries.isExportAllowed())) throw new AppError(403, 'EXPORT_DISABLED', 'Unduhan daftar harga tidak tersedia');
    type Row = Awaited<ReturnType<typeof queries.exportPage>>[number];
    await sendCsv<Row>(
      res,
      `daftar-harga-${todayWib()}.csv`,
      ['Part Number', 'Nama', 'Kategori', 'HET', 'Berlaku sejak', 'Status'],
      (last) => queries.exportPage(last?.id ?? 0),
      (r) => [r.partNumber, r.name, r.category, r.het, r.effectiveFrom, r.isDiscontinued ? 'Discontinue' : null],
    );
  });

const view = requirePermission('prices.view');
const update = requirePermission('prices.update');
const runImport = requirePermission('prices.import');
const publish = requirePermission('prices.publish');

const sendList = async (res: Response, id: number, status = 200) => void res.status(status).json({ data: await queries.getPriceList(id) });
const sendImport = async (res: Response, id: number, status = 200) => void res.status(status).json({ data: await queries.getImport(id) });

export const priceAdminRoutes = Router()
  .put('/price-settings', publish, async (req, res) => {
    await service.saveSettings(req);
    res.status(204).end();
  })
  .get('/price-lists', view, async (req, res) => {
    res.json(await queries.listPriceLists(pageQuerySchema.parse(req.query)));
  })
  .post('/price-lists', update, async (req, res) => sendList(res, await service.createPriceList(req), 201))
  .get('/price-lists/:id', view, async (req, res) => sendList(res, idOf(req)))
  .patch('/price-lists/:id', update, async (req, res) => {
    await service.updatePriceList(req, idOf(req));
    await sendList(res, idOf(req));
  })
  .delete('/price-lists/:id', update, async (req, res) => {
    await service.deletePriceList(req, idOf(req));
    res.status(204).end();
  })
  .get('/price-lists/:id/comparison', view, async (req, res) => {
    res.json(await comparePrices(await queries.findPriceList(idOf(req)), comparisonQuerySchema.parse(req.query)));
  })
  .put('/price-lists/:id/items', update, async (req, res) => {
    await service.saveItem(req, idOf(req));
    res.status(204).end();
  })
  .delete('/price-lists/:id/items/:partId', update, async (req, res) => {
    await service.removeItem(req, idOf(req), positive.parse(req.params.partId));
    res.status(204).end();
  })
  .post('/price-lists/:id/publish', publish, async (req, res) => {
    await service.publishPriceList(req, idOf(req));
    await sendList(res, idOf(req));
  })
  .post('/price-lists/:id/unpublish', publish, async (req, res) => {
    await service.unpublishPriceList(req, idOf(req));
    await sendList(res, idOf(req));
  })
  .post('/price-lists/:id/deactivate-missing', publish, async (req, res) => {
    res.json({ data: { total: await service.deactivateMissing(req, idOf(req)) } });
  })
  .post('/price-lists/:id/imports', runImport, fileUpload, async (req, res) => {
    if (!req.file) throw new AppError(422, 'VALIDATION', 'Pilih file harga', { file: 'Pilih file harga' });
    await sendImport(res, await service.uploadImport(req, idOf(req), req.file), 201);
  })
  .get('/imports/:id', view, async (req, res) => sendImport(res, idOf(req)))
  .patch('/imports/:id/mapping', runImport, async (req, res) => {
    await service.setMapping(req, idOf(req));
    await sendImport(res, idOf(req));
  })
  .get('/imports/:id/rows', view, async (req, res) => {
    res.json(await queries.listImportRows(idOf(req), importRowsQuerySchema.parse(req.query)));
  })
  .post('/imports/:id/rows/:rowNo/choose', runImport, async (req, res) => {
    await service.chooseRow(idOf(req), positive.parse(req.params.rowNo));
    await sendImport(res, idOf(req));
  })
  .post('/imports/:id/commit', runImport, async (req, res) => {
    await service.commitImport(req, idOf(req));
    await sendImport(res, idOf(req));
  })
  .get('/imports/:id/report', view, async (req, res) => {
    const id = idOf(req);
    await queries.findImport(id);
    const labels = { valid: 'Berhasil', warning: 'Berhasil dengan peringatan', error: 'Gagal', skipped: 'Dilewati' };
    type Row = Awaited<ReturnType<typeof queries.importReportPage>>[number];
    await sendCsv<Row>(
      res,
      `laporan-impor-${id}.csv`,
      ['Baris', 'Part Number', 'Nama', 'Harga di file', 'Harga dibaca', 'Hasil', 'Keterangan'],
      (last) => queries.importReportPage(id, last?.rowNo ?? 0),
      (r) => [r.rowNo, r.partNumber, r.name, r.rawHet, r.het, labels[r.status], r.message],
    );
  });
