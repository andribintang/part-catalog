import {
  type AdminPart,
  type AdminPartDetail,
  type MotorUse,
  type PageParts,
  type PartCategory,
  type PartDetail,
  type PartReplacement,
  type PartSummary,
  type PriceHistoryRow,
  type Years,
  type adminPartQuerySchema,
  isPartNumber,
  motorUseLabel,
  normalizePartNumber,
  wordsOf,
} from '@pkh/shared';
import type { z } from 'zod';
import { notFound } from '../../middleware/errors.ts';
import { select } from '../../services/db.ts';
import { photoUrls } from '../../services/images.ts';
import { likePattern, offsetOf, pageMeta } from '../../services/pagination.ts';
import { loadSynonyms, toUnits, unitConditions } from '../search/synonyms.ts';

export interface PartRow {
  id: number;
  partNumber: string;
  name: string;
  imagePath: string | null;
  categoryId: number | null;
  categoryName: string | null;
  het: number | null;
  effectiveFrom: string | null;
  period: string | null;
  isDiscontinued: number;
  supersededById: number | null;
}

export const PART_COLUMNS = `p.id, p.part_number AS partNumber, p.name, p.image_path AS imagePath, c.id AS categoryId, c.name AS categoryName,
  p.current_het AS het, p.current_het_from AS effectiveFrom, l.period, p.is_discontinued AS isDiscontinued, p.superseded_by_id AS supersededById`;
export const PART_FROM = `FROM spare_parts p LEFT JOIN spare_part_categories c ON c.id = p.category_id
  LEFT JOIN price_lists l ON l.id = p.current_price_list_id`;

const MAX_STEPS = 10;
type Link = Pick<PartRow, 'id' | 'partNumber' | 'name' | 'isDiscontinued' | 'supersededById'>;
const LINK_COLUMNS = 'id, part_number AS partNumber, part_number_norm AS norm, name, is_discontinued AS isDiscontinued, superseded_by_id AS supersededById';

/** Pilihan admin didahulukan. Selain itu, file harga resmi menulis nomor pengganti di kolom nama part Discontinue. */
function nextOf(part: Omit<Link, 'partNumber'>): number | string | null {
  if (part.supersededById) return part.supersededById;
  const norm = normalizePartNumber(part.name);
  return part.isDiscontinued && isPartNumber(norm) && /\d/.test(norm) ? norm : null;
}

/** Mengikuti nomor pengganti sampai yang terbaru, untuk banyak part sekaligus. Hanya nomor yang terdaftar dan aktif. */
async function replacementsOf(rows: Omit<Link, 'partNumber'>[]) {
  const result = new Map<number, Link[]>(rows.map((r) => [r.id, []]));
  let open = rows.map((r) => ({ id: r.id, seen: new Set([r.id]), next: nextOf(r) }));
  for (let step = 0; step < MAX_STEPS; step++) {
    open = open.filter((o) => o.next !== null);
    if (!open.length) break;
    const keys = open.map((o) => o.next!);
    // Daftar kosong bukan SQL yang sah; 0 dan '' tidak pernah cocok.
    const found = await select<Link & { norm: string }>(
      `SELECT ${LINK_COLUMNS} FROM spare_parts WHERE is_active AND (id IN (:ids) OR part_number_norm IN (:norms))`,
      { ids: [0, ...keys.filter((k) => typeof k === 'number')], norms: ['', ...keys.filter((k) => typeof k === 'string')] },
    );
    const byKey = new Map(found.flatMap((p) => [[p.id, p], [p.norm, p]] as [number | string, (typeof found)[number]][]));
    for (const o of open) {
      const next = byKey.get(o.next!);
      if (!next || o.seen.has(next.id)) o.next = null;
      else {
        o.seen.add(next.id);
        result.get(o.id)!.push(next);
        o.next = nextOf(next);
      }
    }
  }
  return result;
}

export async function presentParts<T extends PartRow>(rows: T[]): Promise<PartSummary[]> {
  const replacements = await replacementsOf(rows);
  return rows.map((r) => presentPart(r, replacements.get(r.id)!));
}

/** Pengganti dari part lama yang tercantum di sebuah motor atau katalog. `source` adalah subquery ID part. */
export async function successorsIn(source: string, values: Record<string, unknown>) {
  const old = await select<Omit<Link, 'partNumber'>>(
    `SELECT p.id, p.name, p.is_discontinued AS isDiscontinued, p.superseded_by_id AS supersededById FROM (${source}) u JOIN spare_parts p ON p.id = u.id
     WHERE p.is_active AND (p.superseded_by_id IS NOT NULL OR (p.is_discontinued AND p.name REGEXP '[0-9]'))`,
    values,
  );
  return [...new Set([...(await replacementsOf(old)).values()].flat().map((p) => p.id))];
}

/** Kebalikannya: part lama yang digantikan tiap part, dari yang paling baru. */
async function replacedBy(rows: Pick<PartRow, 'id' | 'partNumber'>[]) {
  const result = new Map<number, Link[]>(rows.map((r) => [r.id, []]));
  let open = rows.map((r) => ({ root: r.id, id: r.id, partNumber: r.partNumber }));
  for (let step = 0; step < MAX_STEPS && open.length; step++) {
    const names = open.flatMap((o) => [o.partNumber, normalizePartNumber(o.partNumber)]);
    const found = await select<Link>(
      `SELECT ${LINK_COLUMNS} FROM spare_parts WHERE is_active = 1 AND superseded_by_id IN (:ids)
       UNION SELECT ${LINK_COLUMNS} FROM spare_parts WHERE is_active = 1 AND name IN (:names)`,
      { ids: open.map((o) => o.id), names },
    );
    open = open.flatMap((o) => {
      const norm = normalizePartNumber(o.partNumber);
      const old = found.filter((f) => [o.id, norm].includes(nextOf(f)!) && f.id !== o.root && !result.get(o.root)!.some((r) => r.id === f.id));
      result.get(o.root)!.push(...old);
      return old.map((f) => ({ root: o.root, id: f.id, partNumber: f.partNumber }));
    });
  }
  return result;
}

/** Motor dan halaman katalog tiap part. Bila katalog hanya memuat nomor lamanya, halaman nomor lama itu yang dipakai. */
export async function usageOfParts(rows: Pick<PartRow, 'id' | 'partNumber'>[]) {
  const replaced = await replacedBy(rows);
  const ids = [...new Set(rows.flatMap((r) => [r.id, ...replaced.get(r.id)!.map((o) => o.id)]))];
  const [models, pages] = await Promise.all([modelsOfParts(ids), catalogPagesOfParts(ids)]);
  return new Map(
    rows.map((r): [number, Pick<PartDetail, 'models' | 'catalogPages' | 'replaces'>] => {
      const old = replaced.get(r.id)!;
      const all = [r, ...old];
      const catalogPages: PartDetail['catalogPages'] = [];
      for (const part of all) {
        for (const c of pages.get(part.id) ?? []) if (!catalogPages.some((p) => p.slug === c.slug)) catalogPages.push({ ...c, number: part.partNumber });
      }
      return [
        r.id,
        {
          models: mergeModels(all.flatMap((p) => models.get(p.id) ?? [])),
          catalogPages,
          replaces: old.map((o) => o.partNumber),
        },
      ];
    }),
  );
}

const presentPart = (r: PartRow, replacements: Link[]): PartSummary => ({
  id: r.id,
  partNumber: r.partNumber,
  name: r.name,
  photo: photoUrls(r.imagePath),
  category: r.categoryId ? { id: r.categoryId, name: r.categoryName! } : null,
  het: r.het,
  effectiveFrom: r.effectiveFrom,
  period: r.period,
  isDiscontinued: !!r.isDiscontinued,
  replacements: replacements.map((p): PartReplacement => ({ partNumber: p.partNumber, name: p.name, isDiscontinued: !!p.isDiscontinued })),
});

/** Cocok bila nomornya memuat teks itu, atau namanya memuat semua kata atau padanannya. Memakai alias `p`. */
export async function partFilter(q: string) {
  if (!q) return { sql: '', values: {} };
  const { conditions, values } = unitConditions(toUnits(wordsOf(q).slice(0, 8), await loadSynonyms()), false);
  return {
    sql: `AND (p.part_number_norm LIKE :number OR (${conditions.join(' AND ') || 'FALSE'}))`,
    values: {
      number: likePattern(normalizePartNumber(q).replace(/[^\x20-\x7e]/g, '') || q.replace(/[^\x20-\x7e]/g, '?')),
      ...values,
    },
  };
}

export const listPartCategories = () =>
  select<PartCategory>(
    `SELECT c.id, c.name, c.slug, c.sort_order AS sortOrder, COUNT(p.id) AS partCount FROM spare_part_categories c
     LEFT JOIN spare_parts p ON p.category_id = c.id AND p.is_active GROUP BY c.id ORDER BY c.sort_order, c.name`,
  );

/** Nama varian yang sudah memuat nama modelnya tidak perlu diulang: "All New PCX 150", bukan "PCX 150 All New PCX 150". */
const useName = (model: string, variant: string | null) =>
  !variant ? model : variant.toLowerCase().includes(model.toLowerCase()) ? variant : `${model} ${variant}`;

/** Menggabungkan sebutan yang sama. Yang tanpa tahun kalah oleh yang bertahun. */
function mergeUses(uses: MotorUse[]): MotorUse[] {
  const unique = [...new Map(uses.map((u) => [motorUseLabel(u), u])).values()];
  return unique
    .filter((u) => u.yearStart !== null || !unique.some((o) => o.name === u.name && o.yearStart !== null))
    .sort((a, b) => (a.yearStart ?? 0) - (b.yearStart ?? 0) || a.name.localeCompare(b.name));
}

/**
 * Model yang memakai part: dari kecocokan yang disetujui admin, dan dari katalog
 * terbit yang memuat nomornya. Tahunnya mengikuti periode katalog, karena itulah yang membuktikan pemakaiannya.
 */
async function modelsOfParts(partIds: number[]) {
  const result = new Map<number, PartDetail['models']>();
  if (!partIds.length) return result;
  const rows = await select<{ partId: number; id: number; name: string; slug: string; variant: string | null } & Years>(
    `SELECT DISTINCT u.partId, m.id, m.name, m.slug, u.variant, u.yearStart, u.yearEnd FROM (
       SELECT s.spare_part_id AS partId, mv.model_id, mv.name AS variant, mv.year_start AS yearStart, mv.year_end AS yearEnd
       FROM spare_part_compatibilities s JOIN motorcycle_variants mv ON mv.id = s.variant_id
       WHERE s.spare_part_id IN (:partIds) AND mv.is_active
       UNION SELECT r.spare_part_id, k.model_id, mv.name, COALESCE(k.period_start, mv.year_start), IF(k.period_start IS NULL, mv.year_end, k.period_end)
       FROM catalog_part_refs r JOIN catalog_pages g ON g.id = r.page_id
       JOIN catalogs k ON k.current_version_id = g.version_id AND k.status = 'published'
       LEFT JOIN catalog_variants cv ON cv.catalog_id = k.id LEFT JOIN motorcycle_variants mv ON mv.id = cv.variant_id AND mv.is_active
       WHERE r.spare_part_id IN (:partIds)
     ) u JOIN motorcycle_models m ON m.id = u.model_id AND m.is_active
     JOIN motorcycle_categories mc ON mc.id = m.category_id AND mc.is_active ORDER BY m.name`,
    { partIds },
  );
  for (const { partId, id, name, slug, variant, yearStart, yearEnd } of rows) {
    const use = { name: useName(name, variant), yearStart, yearEnd };
    result.set(partId, [...(result.get(partId) ?? []), { id, name, slug, uses: [use] }]);
  }
  return result;
}

/** Satu baris per model, dengan semua varian dan tahunnya. */
function mergeModels(models: PartDetail['models']): PartDetail['models'] {
  const byId = new Map<number, PartDetail['models'][number]>();
  for (const m of models) byId.set(m.id, { ...m, uses: [...(byId.get(m.id)?.uses ?? []), ...m.uses] });
  return [...byId.values()].map((m) => ({ ...m, uses: mergeUses(m.uses) })).sort((a, b) => a.name.localeCompare(b.name));
}

async function catalogPagesOfParts(partIds: number[]) {
  const result = new Map<number, Omit<PartDetail['catalogPages'][number], 'number'>[]>();
  if (!partIds.length) return result;
  const rows = await select<{ partId: number; title: string; slug: string; page: number }>(
    `SELECT r.spare_part_id AS partId, k.title, k.slug, g.page_number AS page FROM catalog_part_refs r
     JOIN catalog_pages g ON g.id = r.page_id JOIN catalogs k ON k.current_version_id = g.version_id AND k.status = 'published'
     JOIN motorcycle_models m ON m.id = k.model_id AND m.is_active JOIN motorcycle_categories mc ON mc.id = m.category_id AND mc.is_active
     WHERE r.spare_part_id IN (:partIds) ORDER BY k.title, k.id, g.page_number`,
    { partIds },
  );
  for (const { partId, page, ...catalog } of rows) {
    const list = result.get(partId) ?? [];
    const last = list.at(-1);
    if (last?.slug === catalog.slug) last.pages.push(page);
    else list.push({ ...catalog, pages: [page] });
    result.set(partId, list);
  }
  return result;
}

const supersederOf = async (id: number | null) =>
  id === null ? null : ((await select<{ partNumber: string; name: string }>('SELECT part_number AS partNumber, name FROM spare_parts WHERE id = :id', { id }))[0] ?? null);

export async function getPublicPart(norm: string): Promise<PartDetail> {
  const [row] = await select<PartRow>(
    `SELECT ${PART_COLUMNS} ${PART_FROM} WHERE p.part_number_norm = :norm AND p.is_active`,
    { norm: norm.replace(/[^\x20-\x7e]/g, '?') },
  );
  if (!row) throw notFound('Part tidak ditemukan');
  const [[part], usage] = await Promise.all([presentParts([row]), usageOfParts([row])]);
  return { ...part!, ...usage.get(row.id)! };
}

/** Daftar satu gambar bisa bersambung ke beberapa halaman berurutan dengan kode kelompok yang sama. */
const MAX_GROUP_PAGES = 8;

async function pagesOfGroup(versionId: number, page: number) {
  const rows = await select<{ page: number; code: string | null }>(
    `SELECT page_number AS page, JSON_UNQUOTE(NULLIF(spots->'$.group', CAST('null' AS JSON))) AS code FROM catalog_pages
     WHERE version_id = :versionId AND page_number BETWEEN :from AND :to`,
    { versionId, from: page - MAX_GROUP_PAGES, to: page + MAX_GROUP_PAGES },
  );
  const codes = new Map(rows.map((r) => [r.page, r.code]));
  const code = codes.get(page);
  const pages = [page];
  if (!code) return pages;
  while (codes.get(pages[0]! - 1) === code) pages.unshift(pages[0]! - 1);
  while (codes.get(pages.at(-1)! + 1) === code) pages.push(pages.at(-1)! + 1);
  return pages;
}

/** Part untuk gambar di satu halaman katalog, sesuai urutan tercetaknya. Halaman yang hanya berisi gambar memakai daftar di halaman sesudahnya. */
export async function partsOfPage(versionId: number, page: number): Promise<PageParts> {
  const group = await pagesOfGroup(versionId, page);
  const rows = await select<PartRow & { page: number; norm: string }>(
    `SELECT ${PART_COLUMNS}, g.page_number AS page, p.part_number_norm AS norm ${PART_FROM}
     JOIN catalog_part_refs r ON r.spare_part_id = p.id JOIN catalog_pages g ON g.id = r.page_id
     WHERE g.version_id = :versionId AND g.page_number IN (:pages) AND p.is_active ORDER BY g.page_number`,
    { versionId, pages: [...group, page + 1] },
  );
  const inGroup = rows.filter((r) => group.includes(r.page));
  const found = inGroup.length ? inGroup : rows;
  const parts = [...new Map(found.toReversed().map((r) => [r.id, r])).values()];
  const pages = [...new Set(found.map((r) => r.page))];
  if (!pages.length) return { page, pages, parts: [] };
  const texts = await select<{ page: number; text: string }>(
    'SELECT page_number AS page, text_content AS text FROM catalog_pages WHERE version_id = :versionId AND page_number IN (:pages)',
    { versionId, pages },
  );
  const squashed = new Map(texts.map((t) => [t.page, normalizePartNumber(t.text)]));
  const position = new Map(parts.map((p) => [p.id, squashed.get(p.page)!.indexOf(p.norm)]));
  parts.sort((a, b) => a.page - b.page || position.get(a.id)! - position.get(b.id)!);
  return { page: pages.includes(page) ? page : pages[0]!, pages, parts: await presentParts(parts) };
}

/* ---------- Admin ---------- */

const STATUS = { active: 'AND p.is_active', inactive: 'AND NOT p.is_active', 'no-price': 'AND p.is_active AND p.current_het IS NULL', discontinued: 'AND p.is_discontinued' };

const SORT = {
  name: 'p.name, p.id',
  '-name': 'p.name DESC, p.id DESC',
  number: 'p.part_number_norm',
  '-number': 'p.part_number_norm DESC',
  // Part tanpa harga selalu di akhir.
  het: 'p.current_het IS NULL, p.current_het, p.id',
  '-het': 'p.current_het DESC, p.id DESC',
};

export async function listAdminParts(query: z.infer<typeof adminPartQuerySchema>) {
  const [filter, motor] = await Promise.all([partFilter(query.q), query.model ? partsOfMotor({ models: [query.model], variants: [], catalogs: [] }) : null]);
  const where = `WHERE TRUE ${filter.sql} ${query.category ? 'AND p.category_id = :category' : ''} ${query.status ? STATUS[query.status] : ''}
    ${motor ? `AND ${motor.sql}` : ''} ${query.hideDiscontinued ? 'AND NOT p.is_discontinued' : ''}`;
  const values = { ...filter.values, ...motor?.values, category: query.category };
  const [rows, [count]] = await Promise.all([
    select<PartRow & { isActive: number }>(`SELECT ${PART_COLUMNS}, p.is_active AS isActive ${PART_FROM} ${where} ORDER BY ${SORT[query.sort]} LIMIT :limit OFFSET :offset`, {
      ...values,
      ...offsetOf(query),
    }),
    select<{ total: number }>(`SELECT COUNT(*) AS total FROM spare_parts p ${where}`, values),
  ]);
  const parts = await presentParts(rows);
  return { data: parts.map((p, i): AdminPart => ({ ...p, isActive: !!rows[i]!.isActive })), meta: pageMeta(query, count!.total) };
}

export async function getAdminPart(id: number): Promise<AdminPartDetail> {
  const [row] = await select<PartRow & { isActive: number }>(
    `SELECT ${PART_COLUMNS}, p.is_active AS isActive ${PART_FROM} WHERE p.id = :id`,
    { id },
  );
  if (!row) throw notFound('Part tidak ditemukan');
  const [[part], supersededBy, compatibilities, history] = await Promise.all([
    presentParts([row]),
    supersederOf(row.supersededById),
    select<AdminPartDetail['compatibilities'][number]>(
      `SELECT mv.id AS variantId, mv.name AS variantName, m.id AS modelId, m.name AS modelName FROM spare_part_compatibilities s
       JOIN motorcycle_variants mv ON mv.id = s.variant_id JOIN motorcycle_models m ON m.id = mv.model_id
       WHERE s.spare_part_id = :id ORDER BY m.name, mv.name`,
      { id },
    ),
    select<Omit<PriceHistoryRow, 'diffPercent' | 'createdAt'> & { diffPercent: string | null; createdAt: Date }>(
      `SELECT h.id, l.name AS listName, h.old_het AS oldHet, h.new_het AS newHet, h.diff_amount AS diffAmount, h.diff_percent AS diffPercent,
         h.effective_from AS effectiveFrom, h.action, u.name AS actor, h.created_at AS createdAt
       FROM price_history h JOIN price_lists l ON l.id = h.price_list_id LEFT JOIN users u ON u.id = h.actor_id
       WHERE h.spare_part_id = :id ORDER BY h.id DESC LIMIT 100`,
      { id },
    ),
  ]);
  return {
    ...part!,
    isActive: !!row.isActive,
    supersededBy,
    compatibilities,
    priceHistory: history.map((h) => ({ ...h, diffPercent: h.diffPercent === null ? null : Number(h.diffPercent), createdAt: h.createdAt.toISOString() })),
  };
}

const PARTS_OF_TARGETS = `SELECT s.spare_part_id AS id FROM spare_part_compatibilities s JOIN motorcycle_variants mv ON mv.id = s.variant_id
    WHERE mv.is_active AND (mv.model_id IN (:models) OR mv.id IN (:variants))
  UNION SELECT r.spare_part_id FROM catalog_part_refs r JOIN catalog_pages g ON g.id = r.page_id
  JOIN catalogs k ON k.current_version_id = g.version_id AND k.status = 'published' WHERE k.model_id IN (:models) OR k.id IN (:catalogs)`;

/** Syarat SQL untuk part yang dipakai motor atau tercantum di katalog tertentu, termasuk nomor penggantinya. */
export async function partsOfMotor(target: { models: number[]; variants: number[]; catalogs: number[] }) {
  // Daftar kosong bukan SQL yang sah; 0 tidak pernah menjadi ID.
  const ids = { models: [0, ...target.models], variants: [0, ...target.variants], catalogs: [0, ...target.catalogs] };
  const successors = [0, ...(await successorsIn(PARTS_OF_TARGETS, ids))];
  // Tabel turunan membuat MySQL menghitung daftarnya sekali; UNION langsung di dalam IN diulang untuk setiap part.
  return { sql: `(p.id IN (SELECT u.id FROM (${PARTS_OF_TARGETS}) u) OR p.id IN (:successors))`, values: { ...ids, successors } };
}
