import { categorySchema, modelSchema, variantSchema } from '@pkh/shared';
import type { Request } from 'express';
import { Op, type Transaction, UniqueConstraintError } from 'sequelize';
import { sequelize } from '../../database/connection.ts';
import { MotorcycleCategory, MotorcycleModel, MotorcycleVariant } from '../../database/models.ts';
import { AppError, notFound } from '../../middleware/errors.ts';
import { logActivity } from '../../services/activity.ts';
import { removeImage, saveImage } from '../../services/images.ts';
import { uniqueSlug } from '../../services/slug.ts';

const fieldError = (status: number, code: string, field: string, message: string) =>
  new AppError(status, code, message, { [field]: message });

/** Mengunci baris agar perubahan bersamaan pada data yang sama diproses bergantian. */
const locked = (transaction: Transaction) => ({ transaction, lock: transaction.LOCK.UPDATE });

async function findCategory(id: number, transaction: Transaction) {
  const row = await MotorcycleCategory.findByPk(id, locked(transaction));
  if (!row) throw notFound('Kategori tidak ditemukan');
  return row;
}
async function findModel(id: number, transaction: Transaction) {
  const row = await MotorcycleModel.findByPk(id, locked(transaction));
  if (!row) throw notFound('Model motor tidak ditemukan');
  return row;
}
async function findVariant(id: number, transaction: Transaction) {
  const row = await MotorcycleVariant.findByPk(id, locked(transaction));
  if (!row) throw notFound('Varian tidak ditemukan');
  return row;
}

// Slug dibuat sekali dan tidak ikut berubah saat nama diubah, supaya tautan yang sudah dibagikan tetap hidup.

/* ---------- Kategori ---------- */

async function assertCategoryNameFree(name: string, exceptId: number, transaction: Transaction) {
  if (await MotorcycleCategory.count({ where: { name, id: { [Op.ne]: exceptId } }, transaction })) {
    throw fieldError(409, 'CONFLICT', 'name', 'Nama kategori sudah dipakai');
  }
}

export const createCategory = (req: Request) =>
  sequelize.transaction(async (transaction) => {
    const input = categorySchema.parse(req.body);
    await assertCategoryNameFree(input.name, 0, transaction);
    const slug = await uniqueSlug(input.name, async (s) => (await MotorcycleCategory.count({ where: { slug: s }, transaction })) > 0);
    const row = await MotorcycleCategory.create({ ...input, slug }, { transaction });
    await logActivity(req, { action: 'category.created', entityType: 'category', entityId: row.id, after: input }, transaction);
    return { id: row.id };
  });

export const updateCategory = (req: Request, id: number) =>
  sequelize.transaction(async (transaction) => {
    const row = await findCategory(id, transaction);
    const before = categorySchema.parse(row.get());
    const input = categorySchema.parse({ ...before, ...req.body });
    await assertCategoryNameFree(input.name, id, transaction);
    await row.update(input, { transaction });
    await logActivity(req, { action: 'category.updated', entityType: 'category', entityId: id, before, after: input }, transaction);
    return { id };
  });

export const deleteCategory = (req: Request, id: number) =>
  sequelize.transaction(async (transaction) => {
    const row = await findCategory(id, transaction);
    await row.destroy({ transaction });
    await logActivity(req, { action: 'category.deleted', entityType: 'category', entityId: id, before: { name: row.name } }, transaction);
  });

/* ---------- Model ---------- */

async function assertCategoryExists(id: number, transaction: Transaction) {
  if (!(await MotorcycleCategory.count({ where: { id }, transaction }))) {
    throw fieldError(422, 'VALIDATION', 'categoryId', 'Kategori tidak ditemukan');
  }
}

export const createModel = (req: Request) =>
  sequelize.transaction(async (transaction) => {
    const input = modelSchema.parse(req.body);
    await assertCategoryExists(input.categoryId, transaction);
    const slug = await uniqueSlug(input.name, async (s) => (await MotorcycleModel.count({ where: { slug: s }, transaction })) > 0);
    const row = await MotorcycleModel.create({ ...input, slug }, { transaction });
    await logActivity(req, { action: 'model.created', entityType: 'model', entityId: row.id, after: input }, transaction);
    return row.id;
  });

export const updateModel = (req: Request, id: number) =>
  sequelize.transaction(async (transaction) => {
    const row = await findModel(id, transaction);
    const before = modelSchema.parse(row.get());
    // Digabung dulu dengan data lama agar aturan antar-isian (tahun) tetap diperiksa.
    const input = modelSchema.parse({ ...before, ...req.body });
    await assertCategoryExists(input.categoryId, transaction);
    await row.update(input, { transaction });
    await logActivity(req, { action: 'model.updated', entityType: 'model', entityId: id, before, after: input }, transaction);
  });

/** Hanya berhasil bila model belum dipakai katalog; foreign key menolak sisanya. */
export async function deleteModel(req: Request, id: number) {
  const photo = await sequelize.transaction(async (transaction) => {
    const row = await findModel(id, transaction);
    await MotorcycleVariant.destroy({ where: { modelId: id }, transaction });
    await row.destroy({ transaction });
    await logActivity(req, { action: 'model.deleted', entityType: 'model', entityId: id, before: { name: row.name } }, transaction);
    return row.photoPath;
  });
  await removeImage(photo);
}

export async function setModelPhoto(req: Request, id: number, file: Buffer | null) {
  const key = file && (await saveImage('models', file));
  let previous: string | null;
  try {
    previous = await sequelize.transaction(async (transaction) => {
      const row = await findModel(id, transaction);
      const old = row.photoPath;
      await row.update({ photoPath: key }, { transaction });
      const action = key ? 'model.photo_updated' : 'model.photo_removed';
      await logActivity(req, { action, entityType: 'model', entityId: id }, transaction);
      return old;
    });
  } catch (error) {
    await removeImage(key);
    throw error;
  }
  // File lama baru dihapus setelah database pasti memakai yang baru.
  await removeImage(previous);
}

/* ---------- Varian ---------- */

async function friendlyDuplicate<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof UniqueConstraintError) {
      throw fieldError(409, 'CONFLICT', 'name', 'Varian dengan nama dan tahun mulai yang sama sudah ada');
    }
    throw error;
  }
}

export const createVariant = (req: Request, modelId: number) =>
  friendlyDuplicate(
    sequelize.transaction(async (transaction) => {
      const input = variantSchema.parse(req.body);
      await findModel(modelId, transaction);
      const row = await MotorcycleVariant.create({ ...input, modelId }, { transaction });
      const after = { ...input, modelId };
      await logActivity(req, { action: 'variant.created', entityType: 'variant', entityId: row.id, after }, transaction);
      return { id: row.id };
    }),
  );

export const updateVariant = (req: Request, id: number) =>
  friendlyDuplicate(
    sequelize.transaction(async (transaction) => {
      const row = await findVariant(id, transaction);
      const before = variantSchema.parse(row.get());
      const input = variantSchema.parse({ ...before, ...req.body });
      await row.update(input, { transaction });
      await logActivity(req, { action: 'variant.updated', entityType: 'variant', entityId: id, before, after: input }, transaction);
      return { id };
    }),
  );

export const deleteVariant = (req: Request, id: number) =>
  sequelize.transaction(async (transaction) => {
    const row = await findVariant(id, transaction);
    await row.destroy({ transaction });
    await logActivity(req, { action: 'variant.deleted', entityType: 'variant', entityId: id, before: { name: row.name, modelId: row.modelId } }, transaction);
  });
