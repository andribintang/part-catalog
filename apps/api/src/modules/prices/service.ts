import { randomUUID } from 'node:crypto';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  type Permission,
  importCommitSchema,
  importMappingSchema,
  normalizePartNumber,
  priceItemSchema,
  priceListSchema,
  priceSettingsSchema,
} from '@pkh/shared';
import type { Request } from 'express';
import type { Transaction } from 'sequelize';
import { env } from '../../config/env.ts';
import { sequelize } from '../../database/connection.ts';
import { PriceImport, PriceList, SparePart, SystemSetting } from '../../database/models.ts';
import { summarize } from '../../jobs/price-import.ts';
import { announce } from '../../jobs/announce.ts';
import { enqueue } from '../../jobs/queue.ts';
import { AppError, notFound } from '../../middleware/errors.ts';
import { logActivity } from '../../services/activity.ts';
import { execute, select } from '../../services/db.ts';
import { todayWib } from '../../services/wib.ts';
import { markChanged } from './comparison.ts';
import { lockPrices, recalculate } from './current-prices.ts';
import { EXPORT_SETTING } from './queries.ts';

const conflict = (code: string, message: string) => new AppError(409, code, message);
const has = (req: Request, code: Permission) => !!req.user?.role?.permissions?.some((p) => p.code === code);

async function findList(id: number, transaction: Transaction) {
  const list = await PriceList.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
  if (!list) throw notFound('Daftar harga tidak ditemukan');
  return list;
}
async function findDraft(id: number, transaction: Transaction) {
  const list = await findList(id, transaction);
  if (list.status === 'published') throw conflict('PUBLISHED', 'Batalkan publikasi daftar harga sebelum mengubahnya');
  return list;
}
const entry = (list: PriceList) => ({ entityType: 'price_list', entityId: list.id });

export const createPriceList = (req: Request) =>
  sequelize.transaction(async (transaction) => {
    const input = priceListSchema.parse(req.body);
    const list = await PriceList.create(input, { transaction });
    await logActivity(req, { action: 'price_list.created', ...entry(list), after: input }, transaction);
    return list.id;
  });

export const updatePriceList = (req: Request, id: number) =>
  sequelize.transaction(async (transaction) => {
    const list = await findDraft(id, transaction);
    const before = priceListSchema.parse(list.get());
    const after = priceListSchema.parse({ ...before, ...req.body });
    await list.update(after, { transaction });
    await logActivity(req, { action: 'price_list.updated', ...entry(list), before, after }, transaction);
  });

/** Hanya draft yang belum pernah terbit; daftar yang memiliki riwayat harga ditolak. */
export async function deletePriceList(req: Request, id: number) {
  const files = await sequelize.transaction(async (transaction) => {
    const list = await findDraft(id, transaction);
    const used = await select('SELECT 1 FROM price_history WHERE price_list_id = :id LIMIT 1', { id }, transaction);
    if (list.status !== 'draft' || used.length) {
      throw conflict('HAS_HISTORY', 'Daftar harga yang pernah terbit disimpan sebagai riwayat dan tidak bisa dihapus');
    }
    const imports = await PriceImport.findAll({ where: { priceListId: id }, transaction });
    await PriceImport.destroy({ where: { priceListId: id }, transaction });
    await execute('DELETE FROM price_list_items WHERE price_list_id = :id', { id }, transaction);
    await list.destroy({ transaction });
    await logActivity(req, { action: 'price_list.deleted', ...entry(list), before: { name: list.name } }, transaction);
    return imports.map((i) => i.filePath);
  });
  for (const file of files) await rm(join(env.STORAGE_DIR, file), { force: true });
}

export const publishPriceList = (req: Request, id: number) =>
  sequelize.transaction(async (transaction) => {
    await lockPrices(transaction);
    const list = await findList(id, transaction);
    if (list.status === 'published') return;
    const items = await select('SELECT 1 FROM price_list_items WHERE price_list_id = :id LIMIT 1', { id }, transaction);
    if (!items.length) throw conflict('EMPTY', 'Isi daftar harga sebelum mempublikasikannya');
    const busy = await PriceImport.count({ where: { priceListId: id, status: 'validating' }, transaction });
    if (busy) throw conflict('IMPORT_RUNNING', 'Tunggu sampai impor selesai');
    const publishedAt = new Date();
    await list.update({ status: 'published', publishedAt, publishedBy: req.user!.id }, { transaction });
    await announce(publishedAt, transaction);
    await recalculate(transaction, 'publish', req.user!.id, { listId: id });
    await logActivity(req, { action: 'price_list.published', ...entry(list), after: { name: list.name, effectiveFrom: list.effectiveFrom } }, transaction);
  });

export const unpublishPriceList = (req: Request, id: number) =>
  sequelize.transaction(async (transaction) => {
    await lockPrices(transaction);
    const list = await findList(id, transaction);
    if (list.status !== 'published') return;
    await list.update({ status: 'unpublished' }, { transaction });
    await recalculate(transaction, 'unpublish', req.user!.id, { listId: id });
    await logActivity(req, { action: 'price_list.unpublished', ...entry(list), before: { name: list.name } }, transaction);
  });

/** Input manual. Pada daftar yang sudah terbit, ini adalah koreksi dan langsung berlaku. */
export const saveItem = (req: Request, id: number) =>
  sequelize.transaction(async (transaction) => {
    const input = priceItemSchema.parse(req.body);
    await lockPrices(transaction);
    const list = await findList(id, transaction);
    const published = list.status === 'published';
    if (published && !has(req, 'prices.publish')) throw new AppError(403, 'FORBIDDEN', 'Mengoreksi harga yang sudah terbit memerlukan hak publikasi');
    const partNumberNorm = normalizePartNumber(input.partNumber);
    let part = await SparePart.findOne({ where: { partNumberNorm }, transaction });
    if (!part) {
      const message = 'Part Number belum terdaftar. Isi namanya untuk menambahkan part baru';
      if (!input.name) throw new AppError(422, 'NEW_PART', message, { name: message });
      part = await SparePart.create({ partNumber: input.partNumber, partNumberNorm, name: input.name }, { transaction });
    }
    const values = { id, partId: part.id, het: input.het, name: input.name ?? part.name };
    const [old] = await select<{ het: number }>('SELECT het FROM price_list_items WHERE price_list_id = :id AND spare_part_id = :partId', values, transaction);
    await execute(
      `INSERT INTO price_list_items (price_list_id, spare_part_id, het, name_snapshot) VALUES (:id, :partId, :het, :name)
       ON DUPLICATE KEY UPDATE het = :het, name_snapshot = :name`,
      values,
      transaction,
    );
    await markChanged(id, transaction);
    if (published) await recalculate(transaction, 'correction', req.user!.id, { partId: part.id });
    const log = { action: 'price_list.item_saved', ...entry(list), after: { partNumber: part.partNumber, het: input.het } };
    await logActivity(req, old ? { ...log, before: { partNumber: part.partNumber, het: old.het } } : log, transaction);
  });

export const removeItem = (req: Request, id: number, partId: number) =>
  sequelize.transaction(async (transaction) => {
    const list = await findDraft(id, transaction);
    const values = { id, partId };
    const [old] = await select<{ het: number }>('SELECT het FROM price_list_items WHERE price_list_id = :id AND spare_part_id = :partId', values, transaction);
    if (!old) throw notFound('Harga tidak ditemukan di daftar ini');
    await execute('DELETE FROM price_list_items WHERE price_list_id = :id AND spare_part_id = :partId', values, transaction);
    await logActivity(req, { action: 'price_list.item_removed', ...entry(list), before: { partId, het: old.het } }, transaction);
  });

/** Menonaktifkan part yang tidak ada lagi di daftar lengkap yang sudah berlaku. Tidak pernah dijalankan otomatis. */
export const deactivateMissing = (req: Request, id: number) =>
  sequelize.transaction(async (transaction) => {
    const list = await findList(id, transaction);
    if (list.scope !== 'full' || list.status !== 'published' || list.effectiveFrom > todayWib()) {
      throw conflict('NOT_APPLICABLE', 'Hanya untuk daftar lengkap yang sudah terbit dan berlaku');
    }
    const [result] = await execute(
      `UPDATE spare_parts p JOIN price_lists l ON l.id = p.current_price_list_id
       LEFT JOIN price_list_items i ON i.price_list_id = :id AND i.spare_part_id = p.id
       SET p.is_active = FALSE WHERE p.is_active AND i.id IS NULL AND l.effective_from <= :from`,
      { id, from: list.effectiveFrom },
      transaction,
    );
    const total = (result as unknown as { affectedRows: number }).affectedRows;
    await logActivity(req, { action: 'price_list.missing_deactivated', ...entry(list), after: { total } }, transaction);
    return total;
  });

export const saveSettings = async (req: Request) => {
  const { allowExport } = priceSettingsSchema.parse(req.body);
  await SystemSetting.upsert({ key: EXPORT_SETTING, valueJson: allowExport, isPublic: true });
  await logActivity(req, { action: 'settings.price_export', after: { allowExport } });
};

/* ---------- Impor ---------- */

export async function uploadImport(req: Request, listId: number, file: Express.Multer.File) {
  const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8').slice(0, 255);
  const extension = /\.(xlsx|csv)$/i.exec(originalName)?.[1]?.toLowerCase();
  const filePath = `imports/${randomUUID()}.${extension}`;
  const target = join(env.STORAGE_DIR, filePath);
  try {
    if (!extension) throw invalidFile();
    const handle = await open(file.path);
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(4096), 0, 4096, 0).finally(() => handle.close());
    const isZip = buffer.readUInt32LE(0) === 0x04034b50;
    if (!bytesRead || isZip !== (extension === 'xlsx') || (!isZip && buffer.subarray(0, bytesRead).includes(0))) throw invalidFile();
    await mkdir(dirname(target), { recursive: true });
    return await sequelize.transaction(async (transaction) => {
      const list = await findDraft(listId, transaction);
      const batch = await PriceImport.create({ priceListId: listId, originalName, filePath, status: 'validating', createdBy: req.user!.id }, { transaction });
      await enqueue('import.validate', { batchId: batch.id }, transaction);
      await logActivity(req, { action: 'price_list.file_uploaded', ...entry(list), after: { file: originalName } }, transaction);
      await rename(file.path, target);
      return batch.id;
    });
  } catch (error) {
    await rm(file.path, { force: true });
    await rm(target, { force: true });
    throw error;
  }
}
const invalidFile = () => new AppError(422, 'INVALID_FILE', 'File harus .xlsx atau .csv. File .xls lama perlu disimpan ulang sebagai .xlsx', { file: 'File harus .xlsx atau .csv' });

async function findOpenImport(id: number, transaction: Transaction) {
  const batch = await PriceImport.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
  if (!batch) throw notFound('Impor tidak ditemukan');
  if (batch.status === 'committed') throw conflict('COMMITTED', 'Impor ini sudah dimasukkan ke draft');
  if (batch.status === 'validating') throw conflict('BUSY', 'File sedang diproses');
  return batch;
}

export const setMapping = (req: Request, id: number) =>
  sequelize.transaction(async (transaction) => {
    const mapping = importMappingSchema.parse(req.body);
    const batch = await findOpenImport(id, transaction);
    const info = batch.mappingJson;
    const chosen = Object.values(mapping).filter((v) => v !== null);
    if (!info || chosen.some((v) => v >= info.columns.length) || new Set(chosen).size !== chosen.length) {
      throw new AppError(422, 'VALIDATION', 'Setiap data harus memakai kolom yang berbeda');
    }
    await batch.update({ mappingJson: { ...info, mapping }, status: 'validating', errorMessage: null }, { transaction });
    await enqueue('import.validate', { batchId: id }, transaction);
  });

export const chooseRow = (id: number, rowNo: number) =>
  sequelize.transaction(async (transaction) => {
    const batch = await findOpenImport(id, transaction);
    const values = { id, rowNo };
    const [row] = await select<{ norm: string }>(
      "SELECT part_number_norm AS norm FROM import_rows WHERE batch_id = :id AND row_no = :rowNo AND status = 'error' AND message LIKE 'Duplikat%'",
      values,
      transaction,
    );
    if (!row) throw notFound('Baris duplikat tidak ditemukan');
    await execute(
      `UPDATE import_rows SET status = IF(row_no = :rowNo, 'valid', 'skipped'), message = IF(row_no = :rowNo, 'Dipilih dari duplikat', :other)
       WHERE batch_id = :id AND part_number_norm = :norm AND message LIKE 'Duplikat%'`,
      { ...values, norm: row.norm, other: `Tidak dipilih; memakai baris ${rowNo}` },
      transaction,
    );
    await batch.update({ summaryJson: await summarize(id, transaction) }, { transaction });
  });

export const commitImport = (req: Request, id: number) =>
  sequelize.transaction(async (transaction) => {
    const { skipErrors, replace } = importCommitSchema.parse(req.body);
    const batch = await findOpenImport(id, transaction);
    const list = await findDraft(batch.priceListId, transaction);
    const summary = batch.summaryJson;
    if (batch.status !== 'ready' || !summary) throw conflict('NOT_READY', 'File belum selesai diperiksa');
    if (summary.error && !skipErrors) throw conflict('HAS_ERRORS', `Ada ${summary.error} baris gagal. Perbaiki filenya atau pilih untuk melewati baris itu`);
    if (!summary.valid && !summary.warning) throw conflict('EMPTY', 'Tidak ada baris yang bisa diimpor');
    await batch.update({ status: 'validating', errorMessage: null }, { transaction });
    await enqueue('import.commit', { batchId: id, replace }, transaction);
    const after = { file: batch.originalName, rows: summary.valid + summary.warning, skippedErrors: summary.error };
    await logActivity(req, { action: 'price_list.imported', ...entry(list), after }, transaction);
  });
