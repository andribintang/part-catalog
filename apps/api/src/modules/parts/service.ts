import { compatibilitySchema, normalizePartNumber, partCategorySchema, partSchema } from '@pkh/shared';
import type { Request } from 'express';
import type { Transaction } from 'sequelize';
import { sequelize } from '../../database/connection.ts';
import { MotorcycleVariant, PartCategory, SparePart } from '../../database/models.ts';
import { AppError, notFound } from '../../middleware/errors.ts';
import { rematchAllCatalogs } from '../../jobs/queue.ts';
import { logActivity } from '../../services/activity.ts';
import { execute, select } from '../../services/db.ts';
import { removeImage, saveImage } from '../../services/images.ts';
import { uniqueSlug } from '../../services/slug.ts';

const invalid = (field: string, message: string, status = 422) => new AppError(status, status === 409 ? 'CONFLICT' : 'VALIDATION', message, { [field]: message });

async function findPart(id: number, transaction: Transaction) {
  const row = await SparePart.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
  if (!row) throw notFound('Part tidak ditemukan');
  return row;
}

async function toColumns(input: ReturnType<typeof partSchema.parse>, id: number | null, transaction: Transaction) {
  const { supersededBy, partNumber, ...rest } = input;
  const partNumberNorm = normalizePartNumber(partNumber);
  const taken = await SparePart.findOne({ where: { partNumberNorm }, transaction });
  if (taken && taken.id !== id) throw invalid('partNumber', `Part Number ini sudah terdaftar sebagai ${taken.name}`, 409);
  if (rest.categoryId && !(await PartCategory.count({ where: { id: rest.categoryId }, transaction }))) throw invalid('categoryId', 'Kategori tidak ditemukan');
  let supersededById: number | null = null;
  if (supersededBy) {
    const next = await SparePart.findOne({ where: { partNumberNorm: normalizePartNumber(supersededBy) }, transaction });
    if (!next || next.id === id) throw invalid('supersededBy', 'Part Number pengganti belum terdaftar');
    supersededById = next.id;
  }
  return { ...rest, partNumber, partNumberNorm, supersededById };
}

export const createPart = (req: Request) =>
  sequelize.transaction(async (transaction) => {
    const input = partSchema.parse(req.body);
    const row = await SparePart.create(await toColumns(input, null, transaction), { transaction });
    await rematchAllCatalogs(transaction);
    await logActivity(req, { action: 'part.created', entityType: 'part', entityId: row.id, after: input }, transaction);
    return row.id;
  });

export const updatePart = (req: Request, id: number) =>
  sequelize.transaction(async (transaction) => {
    const row = await findPart(id, transaction);
    const next = row.supersededById && (await SparePart.findByPk(row.supersededById, { transaction }));
    const before = partSchema.parse({ ...row.get(), supersededBy: next ? next.partNumber : null });
    const after = partSchema.parse({ ...before, ...req.body });
    const norm = row.partNumberNorm;
    await row.update(await toColumns(after, id, transaction), { transaction });
    if (row.partNumberNorm !== norm) await rematchAllCatalogs(transaction);
    await logActivity(req, { action: 'part.updated', entityType: 'part', entityId: id, before, after }, transaction);
  });

/** Part yang sudah memiliki harga ditolak supaya riwayatnya tidak hilang; gunakan status nonaktif. */
export async function deletePart(req: Request, id: number) {
  const photo = await sequelize.transaction(async (transaction) => {
    const row = await findPart(id, transaction);
    const used = await select('SELECT 1 FROM price_list_items WHERE spare_part_id = :id UNION SELECT 1 FROM price_history WHERE spare_part_id = :id LIMIT 1', { id }, transaction);
    if (used.length) throw new AppError(409, 'IN_USE', 'Part ini memiliki data harga. Nonaktifkan saja agar riwayatnya tetap ada');
    await row.destroy({ transaction });
    await logActivity(req, { action: 'part.deleted', entityType: 'part', entityId: id, before: { partNumber: row.partNumber, name: row.name } }, transaction);
    return row.imagePath;
  });
  await removeImage(photo);
}

export async function setPartPhoto(req: Request, id: number, file: Buffer | null) {
  const key = file && (await saveImage('parts', file));
  let previous: string | null;
  try {
    previous = await sequelize.transaction(async (transaction) => {
      const row = await findPart(id, transaction);
      const old = row.imagePath;
      await row.update({ imagePath: key }, { transaction });
      await logActivity(req, { action: key ? 'part.photo_updated' : 'part.photo_removed', entityType: 'part', entityId: id }, transaction);
      return old;
    });
  } catch (error) {
    await removeImage(key);
    throw error;
  }
  await removeImage(previous);
}

export const setCompatibilities = (req: Request, id: number) =>
  sequelize.transaction(async (transaction) => {
    const variantIds = [...new Set(compatibilitySchema.parse(req.body).variantIds)];
    await findPart(id, transaction);
    if (variantIds.length !== (await MotorcycleVariant.count({ where: { id: variantIds }, transaction }))) throw invalid('variantIds', 'Varian tidak ditemukan');
    const before = await select<{ id: number }>('SELECT variant_id AS id FROM spare_part_compatibilities WHERE spare_part_id = :id', { id }, transaction);
    await execute(
      `DELETE FROM spare_part_compatibilities WHERE spare_part_id = :id ${variantIds.length ? 'AND variant_id NOT IN (:variantIds)' : ''}`,
      { id, variantIds },
      transaction,
    );
    if (variantIds.length) {
      // IGNORE: kecocokan yang sudah ada mempertahankan asal-usulnya.
      await execute('INSERT IGNORE INTO spare_part_compatibilities (spare_part_id, variant_id, source) VALUES :rows', { rows: variantIds.map((v) => [id, v, 'manual']) }, transaction);
    }
    await logActivity(req, { action: 'part.compatibility_updated', entityType: 'part', entityId: id, before: { variantIds: before.map((b) => b.id) }, after: { variantIds } }, transaction);
  });

/* ---------- Kategori ---------- */

export const createPartCategory = (req: Request) =>
  sequelize.transaction(async (transaction) => {
    const input = partCategorySchema.parse(req.body);
    if (await PartCategory.count({ where: { name: input.name }, transaction })) throw invalid('name', 'Kategori ini sudah ada', 409);
    const slug = await uniqueSlug(input.name, async (s) => (await PartCategory.count({ where: { slug: s }, transaction })) > 0);
    const row = await PartCategory.create({ ...input, slug }, { transaction });
    await logActivity(req, { action: 'part_category.created', entityType: 'part_category', entityId: row.id, after: input }, transaction);
  });

async function findCategory(id: number, transaction: Transaction) {
  const row = await PartCategory.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
  if (!row) throw notFound('Kategori tidak ditemukan');
  return row;
}

export const updatePartCategory = (req: Request, id: number) =>
  sequelize.transaction(async (transaction) => {
    const row = await findCategory(id, transaction);
    const before = partCategorySchema.parse(row.get());
    const after = partCategorySchema.parse({ ...before, ...req.body });
    const same = await PartCategory.findOne({ where: { name: after.name }, transaction });
    if (same && same.id !== id) throw invalid('name', 'Kategori ini sudah ada', 409);
    await row.update(after, { transaction });
    await logActivity(req, { action: 'part_category.updated', entityType: 'part_category', entityId: id, before, after }, transaction);
  });

export const deletePartCategory = (req: Request, id: number) =>
  sequelize.transaction(async (transaction) => {
    const row = await findCategory(id, transaction);
    await row.destroy({ transaction });
    await logActivity(req, { action: 'part_category.deleted', entityType: 'part_category', entityId: id, before: { name: row.name } }, transaction);
  });
