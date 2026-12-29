import type {
  AdminCategory,
  AdminModel,
  AdminModelDetail,
  CategoryRow,
  ModelDetail,
  Variant,
  adminModelQuerySchema,
  publicModelQuerySchema,
} from '@pkh/shared';
import { QueryTypes } from 'sequelize';
import type { z } from 'zod';
import { sequelize } from '../../database/connection.ts';
import { MotorcycleVariant } from '../../database/models.ts';
import { notFound } from '../../middleware/errors.ts';
import { photoUrls } from '../../services/images.ts';
import { publicCatalogsOfModel } from '../catalogs/queries.ts';
import { likePattern, offsetOf, pageMeta } from '../../services/pagination.ts';

const select = <T extends object>(sql: string, replacements: Record<string, unknown> = {}) =>
  sequelize.query<T>(sql, { replacements, type: QueryTypes.SELECT });

export const listPublicCategories = () =>
  select<CategoryRow>(
    `SELECT c.id, c.name, c.slug, COUNT(m.id) AS modelCount
     FROM motorcycle_categories c
     LEFT JOIN motorcycle_models m ON m.category_id = c.id AND m.is_active
     WHERE c.is_active GROUP BY c.id ORDER BY c.sort_order, c.name`,
  );

export async function listAdminCategories(): Promise<AdminCategory[]> {
  const rows = await select<Omit<AdminCategory, 'isActive'> & { isActive: number }>(
    `SELECT c.id, c.name, c.slug, c.sort_order AS sortOrder, c.is_active AS isActive, COUNT(m.id) AS modelCount
     FROM motorcycle_categories c
     LEFT JOIN motorcycle_models m ON m.category_id = c.id
     GROUP BY c.id ORDER BY c.sort_order, c.name`,
  );
  return rows.map((r) => ({ ...r, isActive: !!r.isActive }));
}

interface ModelRow {
  id: number;
  name: string;
  slug: string;
  modelCode: string | null;
  engineCc: string | null;
  yearStart: number | null;
  yearEnd: number | null;
  photoPath: string | null;
  isActive: number;
  categoryId: number;
  categoryName: string;
  categorySlug: string;
  variantCount: number;
  catalogCount: number;
}

/** `publicOnly` hanya menghitung varian aktif dan katalog yang sudah dipublikasikan. */
const columns = (publicOnly: boolean) => `
  m.id, m.name, m.slug, m.model_code AS modelCode, m.engine_cc AS engineCc,
  m.year_start AS yearStart, m.year_end AS yearEnd, m.photo_path AS photoPath, m.is_active AS isActive,
  c.id AS categoryId, c.name AS categoryName, c.slug AS categorySlug,
  (SELECT COUNT(*) FROM motorcycle_variants v WHERE v.model_id = m.id ${publicOnly ? 'AND v.is_active' : ''}) AS variantCount,
  (SELECT COUNT(*) FROM catalogs k WHERE k.model_id = m.id ${publicOnly ? "AND k.status = 'published'" : ''}) AS catalogCount`;
const FROM = 'FROM motorcycle_models m JOIN motorcycle_categories c ON c.id = m.category_id';

const present = ({ photoPath, engineCc, isActive, categoryId, categoryName, categorySlug, ...r }: ModelRow): AdminModel => ({
  ...r,
  engineCc: engineCc === null ? null : Number(engineCc),
  isActive: !!isActive,
  photo: photoUrls(photoPath),
  category: { id: categoryId, name: categoryName, slug: categorySlug },
});

async function page(
  query: { page: number; limit: number },
  publicOnly: boolean,
  conditions: string[],
  values: Record<string, unknown>,
  order: string,
) {
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const [rows, [count]] = await Promise.all([
    select<ModelRow>(`SELECT ${columns(publicOnly)} ${FROM} ${where} ORDER BY ${order} LIMIT :limit OFFSET :offset`, {
      ...values,
      ...offsetOf(query),
    }),
    select<{ total: number }>(`SELECT COUNT(*) AS total ${FROM} ${where}`, values),
  ]);
  return { data: rows.map(present), meta: pageMeta(query, count!.total) };
}

const MATCHES = '(m.name LIKE :q OR m.model_code LIKE :q)';

export function listAdminModels(query: z.infer<typeof adminModelQuerySchema>) {
  const conditions: string[] = [];
  if (query.q) conditions.push(MATCHES);
  if (query.category) conditions.push('m.category_id = :category');
  if (query.status) conditions.push(query.status === 'active' ? 'm.is_active' : 'NOT m.is_active');
  return page(query, false, conditions, { q: likePattern(query.q), category: query.category }, 'm.name, m.id');
}

export function listPublicModels(query: z.infer<typeof publicModelQuerySchema>) {
  const conditions = ['m.is_active', 'c.is_active'];
  if (query.q) conditions.push(MATCHES);
  if (query.category) conditions.push('c.slug = :category');
  // Model tanpa tahun akhir dianggap masih diproduksi.
  if (query.year) conditions.push('m.year_start <= :year AND (m.year_end IS NULL OR m.year_end >= :year)');
  return page(
    query,
    true,
    conditions,
    { q: likePattern(query.q), category: query.category, year: query.year },
    query.sort === 'newest' ? 'm.created_at DESC, m.id DESC' : 'm.name, m.id',
  );
}

export const findPublicModels = async (ids: number[]) =>
  (await select<ModelRow>(`SELECT ${columns(true)} ${FROM} WHERE m.id IN (:ids) AND m.is_active AND c.is_active ORDER BY m.name, m.id`, { ids })).map(present);

const presentVariant = (v: MotorcycleVariant): Variant => ({
  id: v.id,
  name: v.name,
  variantCode: v.variantCode,
  yearStart: v.yearStart,
  yearEnd: v.yearEnd,
  isActive: v.isActive,
});

const variantsOf = async (modelId: number, activeOnly: boolean) =>
  (
    await MotorcycleVariant.findAll({
      where: { modelId, ...(activeOnly && { isActive: true }) },
      order: [['name', 'ASC'], ['yearStart', 'ASC'], ['id', 'ASC']],
    })
  ).map(presentVariant);

export async function getAdminModel(id: number): Promise<AdminModelDetail> {
  const [row] = await select<ModelRow>(`SELECT ${columns(false)} ${FROM} WHERE m.id = :id`, { id });
  if (!row) throw notFound('Model motor tidak ditemukan');
  return { ...present(row), variants: await variantsOf(row.id, false) };
}

export async function getPublicModel(slug: string): Promise<ModelDetail> {
  const [row] = await select<ModelRow>(
    `SELECT ${columns(true)} ${FROM} WHERE m.slug = :slug AND m.is_active AND c.is_active`,
    { slug },
  );
  if (!row) throw notFound('Model motor tidak ditemukan');
  const [variants, catalogs] = await Promise.all([variantsOf(row.id, true), publicCatalogsOfModel(row.id)]);
  return { ...present(row), variants, catalogs };
}
