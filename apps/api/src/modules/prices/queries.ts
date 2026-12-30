import {
  type ImportBatch,
  type ImportRow,
  type PriceInfo,
  type PriceList as PriceListView,
  type PriceListDetail,
  type importRowsQuerySchema,
  type publicPriceQuerySchema,
} from '@pkh/shared';
import type { z } from 'zod';
import { PriceImport, PriceList, SystemSetting } from '../../database/models.ts';
import { DUPLICATE } from '../../jobs/price-import.ts';
import { notFound } from '../../middleware/errors.ts';
import { select } from '../../services/db.ts';
import { offsetOf, pageMeta } from '../../services/pagination.ts';
import { todayWib } from '../../services/wib.ts';
import { type PartRow, partFilter, partsOfMotor, presentParts } from '../parts/queries.ts';
import { findCatalogTarget, listCatalogChoices } from '../catalogs/queries.ts';
import { countComparison } from './comparison.ts';
import { NEWEST_FIRST } from './current-prices.ts';

export const EXPORT_SETTING = 'prices.allow_export';
export const isExportAllowed = async () => (await SystemSetting.findByPk(EXPORT_SETTING))?.valueJson === true;

/* ---------- Publik ---------- */

const sortOf = (price: string) => ({ name: 'p.name, p.id', '-name': 'p.name DESC, p.id DESC', het: `${price}, p.id`, '-het': `${price} DESC, p.id DESC` });

export async function listPublicPrices(query: z.infer<typeof publicPriceQuerySchema>) {
  const [filter, motor] = await Promise.all([partFilter(query.q), query.catalog ? findCatalogTarget(query.catalog).then(partsOfMotor) : null]);
  const values: Record<string, unknown> = { ...filter.values, ...motor?.values, category: query.category, period: query.period, today: todayWib() };
  const where = `WHERE p.is_active ${filter.sql} ${query.category ? 'AND c.slug = :category' : ''}
    ${motor ? `AND ${motor.sql}` : ''} ${query.hideDiscontinued ? 'AND NOT p.is_discontinued' : ''}`;
  let from = `FROM spare_parts p JOIN price_lists l ON l.id = p.current_price_list_id LEFT JOIN spare_part_categories c ON c.id = p.category_id ${where}`;
  let price = 'p.current_het';
  if (query.period) {
    const lists = await select<{ id: number }>(
      `SELECT l.id FROM price_lists l WHERE l.status = 'published' AND l.period = :period AND l.effective_from <= :today ORDER BY ${NEWEST_FIRST}`,
      values,
    );
    if (!lists.length) return { data: [], meta: pageMeta(query, 0) };
    // Bila satu bulan memiliki beberapa daftar, harga dari daftar terbaru yang dipakai.
    Object.assign(values, { lists: lists.map((l) => l.id) });
    const newest = `AND NOT EXISTS (SELECT 1 FROM price_list_items n WHERE n.spare_part_id = i.spare_part_id AND n.price_list_id IN (:lists)
      AND FIELD(n.price_list_id, :lists) < FIELD(i.price_list_id, :lists))`;
    from = `FROM price_list_items i JOIN price_lists l ON l.id = i.price_list_id JOIN spare_parts p ON p.id = i.spare_part_id
      LEFT JOIN spare_part_categories c ON c.id = p.category_id ${where} AND i.price_list_id IN (:lists) ${lists.length > 1 ? newest : ''}`;
    price = 'i.het';
  }
  const [rows, [count]] = await Promise.all([
    select<PartRow>(
      `SELECT p.id, p.part_number AS partNumber, p.name, p.image_path AS imagePath, c.id AS categoryId, c.name AS categoryName,
         ${price} AS het, l.effective_from AS effectiveFrom, l.period, p.is_discontinued AS isDiscontinued, p.superseded_by_id AS supersededById ${from} ORDER BY ${sortOf(price)[query.sort]} LIMIT :limit OFFSET :offset`,
      { ...values, ...offsetOf(query) },
    ),
    select<{ total: number }>(`SELECT COUNT(*) AS total ${from}`, values),
  ]);
  return { data: await presentParts(rows), meta: pageMeta(query, count!.total) };
}

export async function getPriceInfo(): Promise<PriceInfo> {
  const lists = await select<{ period: string; effectiveFrom: string; publishedAt: Date }>(
    `SELECT period, effective_from AS effectiveFrom, published_at AS publishedAt FROM price_lists l
     WHERE status = 'published' AND effective_from <= :today ORDER BY ${NEWEST_FIRST}`,
    { today: todayWib() },
  );
  return {
    periods: [...new Set(lists.map((l) => l.period))].sort().reverse(),
    effectiveFrom: lists[0]?.effectiveFrom ?? null,
    updatedAt: lists.length ? new Date(Math.max(...lists.map((l) => l.publishedAt.getTime()))).toISOString() : null,
    allowExport: await isExportAllowed(),
    catalogs: await listCatalogChoices(),
  };
}

export const exportPage = (afterId: number) =>
  select<{ id: number; partNumber: string; name: string; category: string | null; het: number; isDiscontinued: number; effectiveFrom: string }>(
    `SELECT p.id, p.part_number AS partNumber, p.name, c.name AS category, p.current_het AS het, p.is_discontinued AS isDiscontinued, p.current_het_from AS effectiveFrom
     FROM spare_parts p LEFT JOIN spare_part_categories c ON c.id = p.category_id
     WHERE p.id > :afterId AND p.is_active AND p.current_het IS NOT NULL ORDER BY p.id LIMIT 5000`,
    { afterId },
  );

/* ---------- Admin: daftar harga ---------- */

const present = (l: PriceList, itemCount: number): PriceListView => ({
  id: l.id,
  name: l.name,
  period: l.period,
  effectiveFrom: l.effectiveFrom,
  scope: l.scope,
  status: l.status,
  scheduled: l.status === 'published' && l.effectiveFrom > todayWib(),
  publishedAt: l.publishedAt?.toISOString() ?? null,
  itemCount,
});

async function countItems(ids: number[]) {
  if (!ids.length) return new Map<number, number>();
  const rows = await select<{ id: number; total: number }>(
    'SELECT price_list_id AS id, COUNT(*) AS total FROM price_list_items WHERE price_list_id IN (:ids) GROUP BY price_list_id',
    { ids },
  );
  return new Map(rows.map((r) => [r.id, r.total]));
}

export async function listPriceLists(query: { page: number; limit: number }) {
  const { rows, count } = await PriceList.findAndCountAll({ order: [['effectiveFrom', 'DESC'], ['id', 'DESC']], ...offsetOf(query) });
  const items = await countItems(rows.map((l) => l.id));
  return { data: rows.map((l) => present(l, items.get(l.id) ?? 0)), meta: pageMeta(query, count) };
}

export async function findPriceList(id: number) {
  const list = await PriceList.findByPk(id);
  if (!list) throw notFound('Daftar harga tidak ditemukan');
  return list;
}

const presentImport = (b: PriceImport): ImportBatch => ({
  id: b.id,
  priceListId: b.priceListId,
  originalName: b.originalName,
  status: b.status,
  error: b.errorMessage,
  columns: b.mappingJson?.columns ?? [],
  samples: b.mappingJson?.samples ?? [],
  mapping: b.mappingJson?.mapping ?? null,
  summary: b.summaryJson,
  createdAt: b.createdAt.toISOString(),
});

export async function getPriceList(id: number): Promise<PriceListDetail> {
  const list = await findPriceList(id);
  const [items, comparison, [newer], imports] = await Promise.all([
    countItems([id]),
    countComparison(list),
    select<{ name: string }>(
      `SELECT l.name FROM price_lists l WHERE l.status = 'published' AND l.id <> :id AND l.effective_from > :from ORDER BY ${NEWEST_FIRST} LIMIT 1`,
      { id, from: list.effectiveFrom },
    ),
    PriceImport.findAll({ where: { priceListId: id }, order: [['id', 'DESC']], limit: 20 }),
  ]);
  return { ...present(list, items.get(id) ?? 0), comparison, newerList: newer?.name ?? null, imports: imports.map(presentImport) };
}

/* ---------- Admin: impor ---------- */

export async function findImport(id: number) {
  const batch = await PriceImport.findByPk(id);
  if (!batch) throw notFound('Impor tidak ditemukan');
  return batch;
}
export const getImport = async (id: number) => presentImport(await findImport(id));

const ROWS = `SELECT r.row_no AS rowNo, COALESCE(r.raw_json->>'$.partNumber', '') AS partNumber, COALESCE(r.name, r.raw_json->>'$.name') AS name,
    r.raw_json->>'$.het' AS rawHet, r.het, p.current_het AS currentHet, r.status, r.message
  FROM import_rows r LEFT JOIN spare_parts p ON p.part_number_norm = r.part_number_norm WHERE r.batch_id = :id`;
const orEmpty = (v: string | null) => (v === null || v === 'null' ? '' : v);
const presentRow = (r: Omit<ImportRow, 'canChoose'>): ImportRow => ({
  ...r,
  partNumber: orEmpty(r.partNumber),
  name: orEmpty(r.name),
  rawHet: orEmpty(r.rawHet),
  canChoose: r.status === 'error' && !!r.message?.startsWith(DUPLICATE),
});

export async function listImportRows(id: number, query: z.infer<typeof importRowsQuerySchema>) {
  await findImport(id);
  const status = query.status ? 'AND r.status = :status' : '';
  const values = { id, status: query.status };
  const [rows, [count]] = await Promise.all([
    select<ImportRow>(`${ROWS} ${status} ORDER BY r.row_no LIMIT :limit OFFSET :offset`, { ...values, ...offsetOf(query) }),
    select<{ total: number }>(`SELECT COUNT(*) AS total FROM import_rows r WHERE r.batch_id = :id ${status}`, values),
  ]);
  return { data: rows.map(presentRow), meta: pageMeta(query, count!.total) };
}

export const importReportPage = async (id: number, afterRow: number) =>
  (await select<ImportRow>(`${ROWS} AND r.row_no > :afterRow ORDER BY r.row_no LIMIT 5000`, { id, afterRow })).map(presentRow);
