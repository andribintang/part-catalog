import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { type BulkResult, type Permission, catalogBulkSchema, catalogSchema, partsFromPageSchema, versionLabelSchema } from '@pkh/shared';
import type { Request } from 'express';
import { QueryTypes, type Transaction } from 'sequelize';
import { sequelize } from '../../database/connection.ts';
import { Catalog, CatalogVersion, MotorcycleModel, MotorcycleVariant } from '../../database/models.ts';
import { announce } from '../../jobs/announce.ts';
import { enqueue } from '../../jobs/queue.ts';
import { AppError, notFound } from '../../middleware/errors.ts';
import { logActivity } from '../../services/activity.ts';
import { looksLikePdf, removeFolder, sha256Of, storeSource, versionFolder } from '../../services/catalog-files.ts';
import { removeImage, saveImage } from '../../services/images.ts';
import { isOcrAvailable } from '../../services/run-tool.ts';
import { uniqueSlug } from '../../services/slug.ts';

const fieldError = (status: number, code: string, field: string, message: string) =>
  new AppError(status, code, message, { [field]: message });

const has = (req: Request, code: Permission) => !!req.user?.role?.permissions?.some((p) => p.code === code);

async function findCatalog(id: number, transaction: Transaction) {
  const row = await Catalog.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
  if (!row) throw notFound('Katalog tidak ditemukan');
  return row;
}

/** Editor hanya boleh menyentuh katalog draft; yang sudah terbit perlu hak publikasi. */
async function findEditable(req: Request, id: number, transaction: Transaction) {
  const row = await findCatalog(id, transaction);
  if (row.status !== 'draft' && !has(req, 'catalogs.publish')) {
    throw new AppError(403, 'FORBIDDEN', 'Katalog yang sudah terbit hanya bisa diubah oleh Admin Katalog');
  }
  return row;
}

async function findVersion(catalogId: number, id: number, transaction: Transaction) {
  const row = await CatalogVersion.findOne({ where: { id, catalogId }, transaction, lock: transaction.LOCK.UPDATE });
  if (!row) throw notFound('Versi katalog tidak ditemukan');
  return row;
}

async function variantIdsOf(catalogId: number, transaction: Transaction) {
  const rows = await sequelize.query<{ id: number }>('SELECT variant_id AS id FROM catalog_variants WHERE catalog_id = ? ORDER BY variant_id', {
    replacements: [catalogId],
    transaction,
    type: QueryTypes.SELECT,
  });
  return rows.map((r) => r.id);
}

async function saveVariants(catalogId: number, modelId: number, ids: number[], transaction: Transaction) {
  const unique = [...new Set(ids)];
  if (unique.length !== (await MotorcycleVariant.count({ where: { id: unique, modelId }, transaction }))) {
    throw fieldError(422, 'VALIDATION', 'variantIds', 'Ada varian yang bukan milik model ini');
  }
  await sequelize.query('DELETE FROM catalog_variants WHERE catalog_id = ?', { replacements: [catalogId], transaction });
  if (unique.length) {
    await sequelize.query('INSERT INTO catalog_variants (catalog_id, variant_id) VALUES ?', {
      replacements: [unique.map((id) => [catalogId, id])],
      transaction,
    });
  }
}

async function assertModel(id: number, transaction: Transaction) {
  if (!(await MotorcycleModel.count({ where: { id }, transaction }))) {
    throw fieldError(422, 'VALIDATION', 'modelId', 'Model motor tidak ditemukan');
  }
}

export const createCatalog = (req: Request) =>
  sequelize.transaction(async (transaction) => {
    const { variantIds, ...input } = catalogSchema.parse(req.body);
    await assertModel(input.modelId, transaction);
    const slug = await uniqueSlug(input.title, async (s) => (await Catalog.count({ where: { slug: s }, transaction })) > 0);
    const row = await Catalog.create({ ...input, slug }, { transaction });
    await saveVariants(row.id, input.modelId, variantIds, transaction);
    const after = { ...input, variantIds };
    await logActivity(req, { action: 'catalog.created', entityType: 'catalog', entityId: row.id, after }, transaction);
    return row.id;
  });

export const updateCatalog = (req: Request, id: number, input: unknown = req.body) =>
  sequelize.transaction(async (transaction) => {
    const row = await findEditable(req, id, transaction);
    const before = catalogSchema.parse({ ...row.get(), variantIds: await variantIdsOf(id, transaction) });
    const after = catalogSchema.parse({ ...before, ...(input as object) });
    await assertModel(after.modelId, transaction);
    const { variantIds, ...columns } = after;
    await row.update(columns, { transaction });
    await saveVariants(id, columns.modelId, variantIds, transaction);
    await logActivity(req, { action: 'catalog.updated', entityType: 'catalog', entityId: id, before, after }, transaction);
  });

export async function deleteCatalog(req: Request, id: number) {
  const photo = await sequelize.transaction(async (transaction) => {
    const row = await findCatalog(id, transaction);
    if (row.status === 'published') throw new AppError(409, 'PUBLISHED', 'Batalkan publikasi katalog sebelum menghapusnya');
    await row.update({ currentVersionId: null }, { transaction });
    await CatalogVersion.destroy({ where: { catalogId: id }, transaction });
    await row.destroy({ transaction });
    await logActivity(req, { action: 'catalog.deleted', entityType: 'catalog', entityId: id, before: { title: row.title } }, transaction);
    return row.photoPath;
  });
  await removeFolder(`catalogs/${id}`);
  await removeImage(photo);
}

export async function setCatalogPhoto(req: Request, id: number, file: Buffer | null) {
  const key = file && (await saveImage('catalogs', file));
  let previous: string | null;
  try {
    previous = await sequelize.transaction(async (transaction) => {
      const row = await findEditable(req, id, transaction);
      const old = row.photoPath;
      await row.update({ photoPath: key }, { transaction });
      const action = key ? 'catalog.photo_updated' : 'catalog.photo_removed';
      await logActivity(req, { action, entityType: 'catalog', entityId: id }, transaction);
      return old;
    });
  } catch (error) {
    await removeImage(key);
    throw error;
  }
  // File lama baru dihapus setelah database pasti memakai yang baru.
  await removeImage(previous);
}

export const publishCatalog = (req: Request, id: number) =>
  sequelize.transaction(async (transaction) => {
    const row = await findCatalog(id, transaction);
    const version = row.currentVersionId && (await CatalogVersion.findByPk(row.currentVersionId, { transaction }));
    if (!version || version.processStatus !== 'ready') {
      throw new AppError(409, 'NOT_READY', 'Unggah PDF dan tunggu sampai selesai diproses sebelum mempublikasikan');
    }
    if (row.status === 'published') return;
    const publishedAt = new Date();
    await row.update({ status: 'published', publishedAt }, { transaction });
    await announce(publishedAt, transaction);
    await logActivity(req, { action: 'catalog.published', entityType: 'catalog', entityId: id }, transaction);
  });

export const unpublishCatalog = (req: Request, id: number) =>
  sequelize.transaction(async (transaction) => {
    const row = await findCatalog(id, transaction);
    if (row.status !== 'published') return;
    await row.update({ status: 'draft' }, { transaction });
    await logActivity(req, { action: 'catalog.unpublished', entityType: 'catalog', entityId: id }, transaction);
  });

/** Tiap katalog disimpan sendiri-sendiri dengan aturan yang sama seperti tombolnya, jadi satu yang gagal tidak membatalkan yang lain. */
export async function bulkCatalogs(req: Request): Promise<BulkResult> {
  const { action, ids, ...motor } = catalogBulkSchema.parse(req.body);
  if (!has(req, action === 'assign' ? 'catalogs.update' : 'catalogs.publish')) {
    throw new AppError(403, 'FORBIDDEN', 'Anda tidak memiliki akses untuk tindakan ini');
  }
  const run = {
    publish: (id: number) => publishCatalog(req, id),
    unpublish: (id: number) => unpublishCatalog(req, id),
    assign: (id: number) => updateCatalog(req, id, motor),
  }[action];
  const unique = [...new Set(ids)];
  const titles = new Map((await Catalog.findAll({ where: { id: unique }, attributes: ['id', 'title'] })).map((c) => [c.id, c.title]));
  const result: BulkResult = { done: 0, failed: [] };
  for (const id of unique) {
    try {
      await run(id);
      result.done++;
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      result.failed.push({ id, title: titles.get(id) ?? `Katalog ${id}`, message: error.message });
    }
  }
  return result;
}

/** Memindahkan file unggahan ke tempat tetap dan mengantrekan pemrosesannya. */
export async function addVersion(req: Request, catalogId: number, file: Express.Multer.File) {
  const publicId = randomUUID();
  const folder = versionFolder(catalogId, publicId);
  try {
    const { versionLabel } = versionLabelSchema.parse(req.body);
    if (!(await looksLikePdf(file.path))) throw fieldError(422, 'INVALID_PDF', 'file', 'File bukan PDF');
    const sha256 = await sha256Of(file.path);
    await sequelize.transaction(async (transaction) => {
      await findEditable(req, catalogId, transaction);
      if (await CatalogVersion.count({ where: { catalogId, versionLabel }, transaction })) {
        throw fieldError(409, 'CONFLICT', 'versionLabel', 'Label versi ini sudah dipakai');
      }
      const same = await CatalogVersion.findOne({ where: { catalogId, sha256 }, transaction });
      if (same) throw fieldError(409, 'CONFLICT', 'file', `File yang sama sudah diunggah sebagai versi ${same.versionLabel}`);
      const version = await CatalogVersion.create(
        {
          catalogId,
          versionLabel,
          publicId,
          // Multer membaca nama file sebagai latin1.
          originalName: Buffer.from(file.originalname, 'latin1').toString('utf8').slice(0, 255),
          filePath: folder,
          fileSize: file.size,
          sha256,
          uploadedBy: req.user!.id,
        },
        { transaction },
      );
      await enqueue('catalog.process', { versionId: version.id }, transaction);
      await logActivity(
        req,
        { action: 'catalog.version_uploaded', entityType: 'catalog', entityId: catalogId, after: { versionLabel, size: file.size } },
        transaction,
      );
      // Terakhir di dalam transaksi: worker baru bisa melihat tugas setelah file berada di tempatnya.
      await storeSource(file.path, folder);
    });
  } catch (error) {
    await rm(file.path, { force: true });
    await removeFolder(folder);
    throw error;
  }
}

export const activateVersion = (req: Request, catalogId: number, versionId: number) =>
  sequelize.transaction(async (transaction) => {
    const catalog = await findEditable(req, catalogId, transaction);
    const version = await findVersion(catalogId, versionId, transaction);
    if (version.processStatus !== 'ready') throw new AppError(409, 'NOT_READY', 'Versi ini belum selesai diproses');
    // Katalog terbit yang berganti isi tampil lagi sebagai "baru diperbarui".
    const published = catalog.status === 'published' && catalog.currentVersionId !== versionId && { publishedAt: new Date() };
    await catalog.update({ currentVersionId: versionId, ...published }, { transaction });
    if (published) await announce(published.publishedAt, transaction);
    const after = { versionLabel: version.versionLabel };
    await logActivity(req, { action: 'catalog.version_activated', entityType: 'catalog', entityId: catalogId, after }, transaction);
  });

export const setPartsFromPage = (req: Request, catalogId: number, versionId: number) =>
  sequelize.transaction(async (transaction) => {
    const { partsFromPage } = partsFromPageSchema.parse(req.body);
    await findEditable(req, catalogId, transaction);
    const version = await findVersion(catalogId, versionId, transaction);
    if (version.processStatus !== 'ready') throw new AppError(409, 'NOT_READY', 'Versi ini belum selesai diproses');
    if (partsFromPage > version.pageCount!) {
      throw fieldError(422, 'VALIDATION', 'partsFromPage', `Katalog ini hanya memiliki ${version.pageCount} halaman`);
    }
    const before = { partsFromPage: version.partsFromPage };
    await version.update({ partsFromPage, refsTotal: null, refsFound: null }, { transaction });
    await enqueue('catalog.match', { versionId }, transaction);
    await enqueue('catalog.spots', { versionId }, transaction);
    await logActivity(req, { action: 'catalog.parts_page_changed', entityType: 'catalog', entityId: catalogId, before, after: { partsFromPage } }, transaction);
  });

export async function deleteVersion(req: Request, catalogId: number, versionId: number) {
  const folder = await sequelize.transaction(async (transaction) => {
    const catalog = await findEditable(req, catalogId, transaction);
    const version = await findVersion(catalogId, versionId, transaction);
    if (catalog.currentVersionId === versionId) {
      if (catalog.status === 'published') throw new AppError(409, 'IN_USE', 'Versi yang sedang terbit tidak bisa dihapus');
      await catalog.update({ currentVersionId: null }, { transaction });
    }
    await version.destroy({ transaction });
    const before = { versionLabel: version.versionLabel };
    await logActivity(req, { action: 'catalog.version_deleted', entityType: 'catalog', entityId: catalogId, before }, transaction);
    return version.filePath;
  });
  await removeFolder(folder);
}

export async function requestOcr(req: Request, catalogId: number, versionId: number) {
  if (!(await isOcrAvailable())) throw new AppError(409, 'OCR_UNAVAILABLE', 'OCR belum terpasang di server');
  await sequelize.transaction(async (transaction) => {
    const catalog = await findEditable(req, catalogId, transaction);
    const version = await findVersion(catalogId, versionId, transaction);
    if (catalog.status === 'published' && catalog.currentVersionId === versionId) {
      // Alamat file versi terbit dianggap tidak pernah berubah oleh cache pengunjung.
      throw new AppError(409, 'PUBLISHED', 'Batalkan publikasi sebelum menjalankan OCR pada versi yang sedang terbit');
    }
    if (version.processStatus !== 'ready' || version.textStatus !== 'none') {
      throw new AppError(409, 'NOT_READY', 'OCR hanya untuk versi hasil scan yang sudah selesai diproses');
    }
    // Alamat baru, karena isi filenya akan berubah.
    await version.update({ processStatus: 'pending', publicId: randomUUID() }, { transaction });
    await enqueue('catalog.ocr', { versionId }, transaction);
    await logActivity(req, { action: 'catalog.ocr_requested', entityType: 'catalog', entityId: catalogId }, transaction);
  });
}
