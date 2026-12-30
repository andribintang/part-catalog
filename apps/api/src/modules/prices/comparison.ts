import { createHash } from 'node:crypto';
import { type ComparisonRow, LARGE_CHANGE_PERCENT, type PriceListDetail, type comparisonQuerySchema } from '@pkh/shared';
import type { Transaction } from 'sequelize';
import type { z } from 'zod';
import { sequelize } from '../../database/connection.ts';
import type { PriceList } from '../../database/models.ts';
import { execute, select } from '../../services/db.ts';
import { offsetOf, pageMeta } from '../../services/pagination.ts';
import { partFilter } from '../parts/queries.ts';
import { NEWEST_FIRST } from './current-prices.ts';

/** Panggil setiap isi daftar berubah, agar perbandingan yang memakainya dihitung ulang. */
export const markChanged = (listId: number, transaction: Transaction) =>
  execute('UPDATE price_lists SET baseline_key = NULL, updated_at = NOW(3) WHERE id = :listId', { listId }, transaction);

/** Daftar terbit yang berlaku tepat sebelum daftar ini, dari yang terbaru. */
const listsBefore = (list: PriceList, transaction?: Transaction) =>
  select<{ id: number; updatedAt: Date }>(
    `SELECT l.id, l.updated_at AS updatedAt FROM price_lists l WHERE l.status = 'published' AND l.id <> :id AND ${
      list.status === 'published'
        ? '(l.effective_from < :from OR (l.effective_from = :from AND (l.published_at < :publishedAt OR (l.published_at = :publishedAt AND l.id < :id))))'
        : 'l.effective_from <= :from'
    } ORDER BY ${NEWEST_FIRST}`,
    { id: list.id, from: list.effectiveFrom, publishedAt: list.publishedAt },
    transaction,
  );

/** Mengisi previous_het setiap part di daftar ini, hanya bila daftar pembandingnya berubah. */
async function ensureBaseline(list: PriceList): Promise<number[]> {
  const before = await listsBefore(list);
  const ids = before.map((l) => l.id);
  const key = createHash('sha256').update(JSON.stringify(before)).digest('hex');
  const stored = () => select<{ key: string | null }>('SELECT baseline_key AS `key` FROM price_lists WHERE id = :id', { id: list.id });
  if ((await stored())[0]?.key === key) return ids;
  await sequelize.transaction(async (transaction) => {
    const [current] = await select<{ key: string | null }>('SELECT baseline_key AS `key` FROM price_lists WHERE id = :id FOR UPDATE', { id: list.id }, transaction);
    if (!current || current.key === key) return;
    await execute('UPDATE price_list_items SET previous_het = NULL WHERE price_list_id = :id AND previous_het IS NOT NULL', { id: list.id }, transaction);
    for (const from of ids) {
      await execute(
        `UPDATE price_list_items i JOIN price_list_items b ON b.price_list_id = :from AND b.spare_part_id = i.spare_part_id
         SET i.previous_het = b.het WHERE i.price_list_id = :id AND i.previous_het IS NULL`,
        { id: list.id, from },
        transaction,
      );
      const [left] = await select('SELECT 1 FROM price_list_items WHERE price_list_id = :id AND previous_het IS NULL LIMIT 1', { id: list.id }, transaction);
      if (!left) break;
    }
    // updated_at sengaja dipertahankan: isi daftarnya sendiri tidak berubah.
    await execute('UPDATE price_lists SET baseline_key = :key, updated_at = updated_at WHERE id = :id', { id: list.id, key }, transaction);
  });
  return ids;
}

const DIFF = '(CAST(i.het AS SIGNED) - CAST(i.previous_het AS SIGNED))';
const PERCENT = `ROUND(${DIFF} * 100 / i.previous_het, 2)`;
const KIND = {
  up: 'i.het > i.previous_het',
  down: 'i.het < i.previous_het',
  same: 'i.het = i.previous_het',
  new: 'i.previous_het IS NULL',
  large: `ABS(${PERCENT}) >= :large`,
};

/** Part aktif yang pernah ada harganya, tetapi tidak ada lagi di daftar lengkap ini. */
const MISSING = `FROM spare_parts p LEFT JOIN price_list_items i ON i.price_list_id = :id AND i.spare_part_id = p.id
  WHERE p.is_active AND i.id IS NULL AND EXISTS (SELECT 1 FROM price_list_items b WHERE b.spare_part_id = p.id AND b.price_list_id IN (:before))`;

export async function countComparison(list: PriceList): Promise<PriceListDetail['comparison']> {
  const before = await ensureBaseline(list);
  const values = { id: list.id, large: LARGE_CHANGE_PERCENT, before };
  const sums = Object.entries(KIND).map(([kind, sql]) => `COALESCE(SUM(${sql}), 0) AS \`${kind}\``);
  const [[row], [missing]] = await Promise.all([
    select<Record<string, string | number>>(`SELECT ${sums.join(', ')} FROM price_list_items i WHERE i.price_list_id = :id`, values),
    list.scope === 'full' && before.length ? select<{ total: number }>(`SELECT COUNT(*) AS total ${MISSING}`, values) : [],
  ]);
  const count = (kind: keyof typeof KIND) => Number(row![kind]);
  return { up: count('up'), down: count('down'), same: count('same'), new: count('new'), large: count('large'), missing: missing?.total ?? 0 };
}

type RawRow = Omit<ComparisonRow, 'diffPercent'> & { diffPercent: string | null };

export async function comparePrices(list: PriceList, query: z.infer<typeof comparisonQuerySchema>) {
  const before = await ensureBaseline(list);
  const filter = await partFilter(query.q);
  const values = { id: list.id, large: LARGE_CHANGE_PERCENT, before, ...filter.values, ...offsetOf(query) };
  if (query.kind === 'missing') {
    if (list.scope !== 'full' || !before.length) return { data: [], meta: pageMeta(query, 0) };
    const [rows, [count]] = await Promise.all([
      select<ComparisonRow>(
        `SELECT p.id AS partId, p.part_number AS partNumber, p.name, NULL AS newHet, NULL AS diffAmount, NULL AS diffPercent, 'missing' AS kind,
           (SELECT b.het FROM price_list_items b JOIN price_lists l ON l.id = b.price_list_id
            WHERE b.spare_part_id = p.id AND b.price_list_id IN (:before) ORDER BY ${NEWEST_FIRST} LIMIT 1) AS oldHet
         ${MISSING} ${filter.sql} ORDER BY p.part_number_norm LIMIT :limit OFFSET :offset`,
        values,
      ),
      select<{ total: number }>(`SELECT COUNT(*) AS total ${MISSING} ${filter.sql}`, values),
    ]);
    return { data: rows, meta: pageMeta(query, count!.total) };
  }
  const from = `FROM price_list_items i JOIN spare_parts p ON p.id = i.spare_part_id
    WHERE i.price_list_id = :id ${query.kind ? `AND ${KIND[query.kind]}` : ''} ${filter.sql}`;
  const [rows, [count]] = await Promise.all([
    select<RawRow>(
      `SELECT p.id AS partId, p.part_number AS partNumber, p.name, i.previous_het AS oldHet, i.het AS newHet, ${DIFF} AS diffAmount, ${PERCENT} AS diffPercent,
         CASE WHEN ${KIND.new} THEN 'new' WHEN ${KIND.up} THEN 'up' WHEN ${KIND.down} THEN 'down' ELSE 'same' END AS kind
       ${from} ORDER BY ABS(${PERCENT}) DESC, p.part_number_norm LIMIT :limit OFFSET :offset`,
      values,
    ),
    select<{ total: number }>(`SELECT COUNT(*) AS total ${from}`, values),
  ]);
  const data: ComparisonRow[] = rows.map((r) => ({ ...r, diffPercent: r.diffPercent === null ? null : Number(r.diffPercent) }));
  return { data, meta: pageMeta(query, count!.total) };
}
