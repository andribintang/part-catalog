import {
  type AdminCatalog,
  type AdminCatalogDetail,
  type CatalogChoice,
  type CatalogDetail,
  type CatalogSpots,
  type CatalogSummary,
  type CatalogVersion as VersionView,
  type PageHit,
  type PageSpots,
  type TextStatus,
  type ViewerDocument,
  type adminCatalogQuerySchema,
  isYear,
} from '@pkh/shared';
import type { z } from 'zod';
import { CatalogVersion } from '../../database/models.ts';
import { notFound } from '../../middleware/errors.ts';
import { photoUrls } from '../../services/images.ts';
import { uploadMaxMb } from '../../services/settings.ts';
import { select } from '../../services/db.ts';
import { likePattern, offsetOf, pageMeta } from '../../services/pagination.ts';
import { partsOfPage } from '../parts/queries.ts';
import { isOcrAvailable } from '../../services/run-tool.ts';

interface CatalogRow {
  id: number;
  title: string;
  slug: string;
  periodStart: number | null;
  periodEnd: number | null;
  status: AdminCatalog['status'];
  allowDownload: number;
  photoPath: string | null;
  publishedAt: Date | null;
  modelId: number;
  modelName: string;
  modelSlug: string;
  publicId: string | null;
  versionLabel: string | null;
  processStatus: VersionView['processStatus'] | null;
  pageCount: number | null;
  fileSize: number | null;
  textStatus: TextStatus | null;
  versionId: number | null;
  variants: { id: number; name: string }[] | null;
}
type AdminCatalogRow = CatalogRow & { views: number; createdAt: Date };

const COLUMNS = `k.id, k.title, k.slug, k.period_start AS periodStart, k.period_end AS periodEnd, k.status,
  k.allow_download AS allowDownload, k.photo_path AS photoPath, k.published_at AS publishedAt,
  m.id AS modelId, m.name AS modelName, m.slug AS modelSlug,
  v.id AS versionId, v.public_id AS publicId, v.version_label AS versionLabel, v.process_status AS processStatus,
  v.page_count AS pageCount, v.file_size AS fileSize, v.text_status AS textStatus,
  (SELECT JSON_ARRAYAGG(JSON_OBJECT('id', mv.id, 'name', mv.name)) FROM catalog_variants cv
    JOIN motorcycle_variants mv ON mv.id = cv.variant_id WHERE cv.catalog_id = k.id) AS variants`;
const ADMIN_COLUMNS = `${COLUMNS}, k.created_at AS createdAt, COALESCE((SELECT CAST(SUM(a.total) AS SIGNED) FROM analytics_daily a
    WHERE a.catalog_id = k.id AND a.metric = 'catalog'), 0) AS views`;
const FROM = `FROM catalogs k
  JOIN motorcycle_models m ON m.id = k.model_id
  JOIN motorcycle_categories c ON c.id = m.category_id
  LEFT JOIN catalog_versions v ON v.id = k.current_version_id`;
/** Satu-satunya definisi "katalog boleh dilihat publik". */
const PUBLIC = "k.status = 'published' AND m.is_active AND c.is_active AND v.process_status = 'ready'";

const publicFile = (publicId: string) => `/api/v1/files/catalogs/${publicId}`;
const adminFile = (catalogId: number, versionId: number) => `/api/v1/admin/catalogs/${catalogId}/versions/${versionId}`;

const summary = (r: CatalogRow, filesAt: string | null): CatalogSummary => ({
  id: r.id,
  title: r.title,
  slug: r.slug,
  periodStart: r.periodStart,
  periodEnd: r.periodEnd,
  publishedAt: r.publishedAt?.toISOString() ?? null,
  pageCount: r.pageCount,
  fileSize: r.fileSize === null ? null : Number(r.fileSize),
  coverUrl: photoUrls(r.photoPath)?.small ?? (filesAt && r.pageCount ? `${filesAt}/thumbs/1.webp` : null),
  model: { id: r.modelId, name: r.modelName, slug: r.modelSlug },
  variants: (r.variants ?? []).sort((a, b) => a.name.localeCompare(b.name)),
});
const publicSummary = (r: CatalogRow) => summary(r, publicFile(r.publicId!));
const adminSummary = (r: AdminCatalogRow): AdminCatalog => ({
  ...summary(r, r.versionId ? adminFile(r.id, r.versionId) : null),
  hasPhoto: r.photoPath !== null,
  status: r.status,
  versionLabel: r.versionLabel,
  processStatus: r.processStatus,
  views: r.views,
  createdAt: r.createdAt.toISOString(),
});

/* ---------- Publik ---------- */

export async function listPublicCatalogs(query: { page: number; limit: number }) {
  const [rows, [count]] = await Promise.all([
    select<CatalogRow>(`SELECT ${COLUMNS} ${FROM} WHERE ${PUBLIC} ORDER BY k.published_at DESC, k.id DESC LIMIT :limit OFFSET :offset`, offsetOf(query)),
    select<{ total: number }>(`SELECT COUNT(*) AS total ${FROM} WHERE ${PUBLIC}`),
  ]);
  return { data: rows.map(publicSummary), meta: pageMeta(query, count!.total) };
}

export const publicCatalogsOfModel = async (modelId: number) =>
  (
    await select<CatalogRow>(
      `SELECT ${COLUMNS} ${FROM} WHERE ${PUBLIC} AND k.model_id = :modelId ORDER BY k.period_start DESC, k.title, k.id`,
      { modelId },
    )
  ).map(publicSummary);

/** Tahun di dalam periode katalog, atau di dalam tahun modelnya bila periodenya kosong. */
const coversYearSql = (year: string) =>
  `(COALESCE(k.period_start, m.year_start) <= ${year} AND COALESCE(IF(k.period_start IS NULL, m.year_end, k.period_end), 9999) >= ${year})`;

/** Tiap kata harus ada di judul katalog atau nama modelnya. Tahun boleh juga berada di dalam periodenya. */
export async function findPublicCatalogs(words: string[], limit: number) {
  const named = words.some((w) => !isYear(w));
  const conditions = words.map((w, i) => `(k.title LIKE :word${i} OR m.name LIKE :word${i}${named && isYear(w) ? ` OR ${coversYearSql(`:year${i}`)}` : ''})`);
  return (
    await select<CatalogRow>(
      `SELECT ${COLUMNS} ${FROM} WHERE ${PUBLIC} AND ${conditions.join(' AND ')}
       ORDER BY k.published_at DESC, k.id DESC LIMIT :limit`,
      { limit, ...Object.fromEntries(words.flatMap((w, i) => [[`word${i}`, likePattern(w)], [`year${i}`, Number(w) || 0]])) },
    )
  ).map(publicSummary);
}

/** Pilihan motor untuk menyaring harga: satu per katalog terbit, karena katalog membedakan tahunnya. */
export const listCatalogChoices = () =>
  select<CatalogChoice>(`SELECT k.slug, k.title AS name, k.period_start AS yearStart, k.period_end AS yearEnd ${FROM} WHERE ${PUBLIC} ORDER BY k.title, k.period_start, k.id`);

/** Katalog terbit beserta varian yang dicakupnya. */
export async function findCatalogTarget(slug: string) {
  const rows = await select<{ id: number; variantId: number | null }>(
    `SELECT k.id, cv.variant_id AS variantId ${FROM} LEFT JOIN catalog_variants cv ON cv.catalog_id = k.id WHERE ${PUBLIC} AND k.slug = :slug`,
    { slug },
  );
  return { models: [], catalogs: rows.slice(0, 1).map((r) => r.id), variants: rows.flatMap((r) => r.variantId ?? []) };
}

async function findPublic(slug: string) {
  const [row] = await select<CatalogRow>(`SELECT ${COLUMNS} ${FROM} WHERE ${PUBLIC} AND k.slug = :slug`, { slug });
  if (!row) throw notFound('Katalog tidak ditemukan');
  return row;
}

export async function getPublicCatalog(slug: string): Promise<CatalogDetail> {
  const row = await findPublic(slug);
  const base = publicFile(row.publicId!);
  return {
    ...publicSummary(row),
    document: {
      title: row.title,
      fileUrl: `${base}.pdf`,
      thumbUrl: `${base}/thumbs/{page}.webp`,
      searchPath: `/catalogs/${row.slug}/search`,
      partsPath: `/catalogs/${row.slug}/pages/{page}/parts`,
      spotsPath: `/catalogs/${row.slug}/spots`,
      pageCount: row.pageCount!,
      fileSize: Number(row.fileSize),
      textStatus: row.textStatus!,
      downloadUrl: row.allowDownload ? `${base}.pdf?unduh=1` : null,
    },
  };
}

/** File hanya boleh dibuka lewat alamat publik bila ini versi yang sedang dipakai katalog terbit. */
export async function findPublicFile(publicId: string) {
  const [row] = await select<{ filePath: string; slug: string; allowDownload: number }>(
    `SELECT v.file_path AS filePath, k.slug, k.allow_download AS allowDownload ${FROM} WHERE ${PUBLIC} AND v.public_id = :publicId`,
    { publicId },
  );
  if (!row) throw notFound('File tidak ditemukan');
  return row;
}

/* ---------- Pencarian teks di dalam satu versi ---------- */

const SNIPPET = 60;

function snippetOf(text: string, q: string) {
  const flat = text.replace(/\s+/g, ' ');
  // Bagian antarhuruf boleh dipisah tanda hubung atau spasi, sama seperti di query.
  const pattern = [...q.replace(/[\s-]/g, '')].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s-]*');
  const at = pattern ? flat.search(new RegExp(pattern, 'i')) : 0;
  const start = Math.max(0, at - SNIPPET);
  const end = Math.max(0, at) + q.length + SNIPPET;
  return `${start > 0 ? '…' : ''}${flat.slice(start, end)}${end < flat.length ? '…' : ''}`;
}

const squash = (column: string) => `REGEXP_REPLACE(${column}, '[[:space:]-]+', '')`;

async function searchVersion(versionId: number, q: string): Promise<PageHit[]> {
  const compact = q.replace(/[\s-]/g, '');
  if (!compact) return [];
  const rows = await select<{ page: number; text: string }>(
    `SELECT page_number AS page, text_content AS text FROM catalog_pages
     WHERE version_id = :versionId AND ${squash('text_content')} LIKE :pattern ORDER BY page_number LIMIT 200`,
    { versionId, pattern: likePattern(compact) },
  );
  return rows.map((r) => ({ page: r.page, snippet: snippetOf(r.text, q) }));
}

export const searchPublicCatalog = async (slug: string, q: string) => searchVersion((await findPublic(slug)).versionId!, q);

async function spotsOf(versionId: number): Promise<CatalogSpots> {
  const rows = await select<{ page: number; spots: PageSpots }>(
    'SELECT page_number AS page, spots FROM catalog_pages WHERE version_id = :versionId AND spots IS NOT NULL ORDER BY page_number',
    { versionId },
  );
  return Object.fromEntries(rows.map((r) => [r.page, r.spots]));
}

export const publicSpots = async (slug: string) => spotsOf((await findPublic(slug)).versionId!);
export const publicPageParts = async (slug: string, page: number) => partsOfPage((await findPublic(slug)).versionId!, page);

/* ---------- Admin ---------- */

const SORT = {
  newest: 'k.id DESC',
  oldest: 'k.id',
  title: 'k.title, k.id',
  '-title': 'k.title DESC, k.id DESC',
  views: 'views, k.id',
  '-views': 'views DESC, k.id DESC',
};

export async function listAdminCatalogs(query: z.infer<typeof adminCatalogQuerySchema>) {
  const conditions = ['TRUE'];
  if (query.q) conditions.push('(k.title LIKE :q OR m.name LIKE :q)');
  if (query.model) conditions.push('k.model_id = :model');
  // Katalog tanpa varian berlaku untuk semua varian modelnya.
  if (query.variant) {
    conditions.push(`(EXISTS (SELECT 1 FROM catalog_variants cv WHERE cv.catalog_id = k.id AND cv.variant_id = :variant)
      OR (k.model_id = (SELECT model_id FROM motorcycle_variants WHERE id = :variant) AND NOT EXISTS (SELECT 1 FROM catalog_variants cv WHERE cv.catalog_id = k.id)))`);
  }
  if (query.status) conditions.push('k.status = :status');
  const where = `WHERE ${conditions.join(' AND ')}`;
  const values = { q: likePattern(query.q), model: query.model, variant: query.variant, status: query.status };
  const [rows, [count]] = await Promise.all([
    select<AdminCatalogRow>(`SELECT ${ADMIN_COLUMNS} ${FROM} ${where} ORDER BY ${SORT[query.sort]} LIMIT :limit OFFSET :offset`, { ...values, ...offsetOf(query) }),
    select<{ total: number }>(`SELECT COUNT(*) AS total ${FROM} ${where}`, values),
  ]);
  return { data: rows.map(adminSummary), meta: pageMeta(query, count!.total) };
}

export async function getAdminCatalog(id: number): Promise<AdminCatalogDetail> {
  const [row] = await select<AdminCatalogRow>(`SELECT ${ADMIN_COLUMNS} ${FROM} WHERE k.id = :id`, { id });
  if (!row) throw notFound('Katalog tidak ditemukan');
  const [versions, parts] = await Promise.all([
    CatalogVersion.findAll({ where: { catalogId: id }, order: [['id', 'DESC']] }),
    select<{ versionId: number; total: number }>(
      `SELECT g.version_id AS versionId, COUNT(DISTINCT r.spare_part_id) AS total FROM catalog_part_refs r JOIN catalog_pages g ON g.id = r.page_id
       JOIN catalog_versions v ON v.id = g.version_id WHERE v.catalog_id = :id GROUP BY g.version_id`,
      { id },
    ),
  ]);
  const partCounts = new Map(parts.map((p) => [p.versionId, p.total]));
  return {
    ...adminSummary(row),
    allowDownload: !!row.allowDownload,
    ocrAvailable: await isOcrAvailable(),
    uploadMaxMb: await uploadMaxMb(),
    versions: versions.map((v) => ({
      id: v.id,
      versionLabel: v.versionLabel,
      originalName: v.originalName,
      fileSize: Number(v.fileSize),
      pageCount: v.pageCount,
      partsFromPage: v.partsFromPage,
      textStatus: v.textStatus,
      partCount: partCounts.get(v.id) ?? 0,
      refsTotal: v.refsTotal,
      refsFound: v.refsFound,
      processStatus: v.processStatus,
      processError: v.processError,
      isCurrent: v.id === row.versionId,
      createdAt: v.createdAt.toISOString(),
    })),
  };
}

export async function findVersion(catalogId: number, versionId: number) {
  const version = await CatalogVersion.findOne({ where: { id: versionId, catalogId } });
  if (!version) throw notFound('Versi katalog tidak ditemukan');
  return version;
}

export const adminSpots = async (catalogId: number, versionId: number) => spotsOf((await findVersion(catalogId, versionId)).id);
export const adminPageParts = async (catalogId: number, versionId: number, page: number) => partsOfPage((await findVersion(catalogId, versionId)).id, page);

export async function getPreview(catalogId: number, versionId: number): Promise<ViewerDocument> {
  const [{ title }, version] = await Promise.all([getAdminCatalog(catalogId), findVersion(catalogId, versionId)]);
  if (version.processStatus !== 'ready') throw notFound('Versi ini belum selesai diproses');
  const base = adminFile(catalogId, versionId);
  return {
    title: `${title} (${version.versionLabel})`,
    fileUrl: `${base}/file.pdf`,
    thumbUrl: `${base}/thumbs/{page}.webp`,
    searchPath: `/admin/catalogs/${catalogId}/versions/${versionId}/search`,
    partsPath: `/admin/catalogs/${catalogId}/versions/${versionId}/pages/{page}/parts`,
    spotsPath: `/admin/catalogs/${catalogId}/versions/${versionId}/spots`,
    pageCount: version.pageCount!,
    fileSize: Number(version.fileSize),
    textStatus: version.textStatus!,
    downloadUrl: null,
  };
}

export const searchAdminVersion = async (catalogId: number, versionId: number, q: string) =>
  searchVersion((await findVersion(catalogId, versionId)).id, q);
