import { type SearchResult, type Years, coversYear, isYear, normalizePartNumber, type searchQuerySchema, wordsOf } from '@pkh/shared';
import type { z } from 'zod';
import { select } from '../../services/db.ts';
import { offsetOf, pageMeta } from '../../services/pagination.ts';
import { findPublicCatalogs } from '../catalogs/queries.ts';
import { findPublicModels } from '../motorcycles/queries.ts';
import { PART_COLUMNS, PART_FROM, type PartRow, presentParts, successorsIn, usageOfParts } from '../parts/queries.ts';
import { type Unit, loadSynonyms, startPattern, toUnits, unitConditions } from './synonyms.ts';
import { correctWords } from './words.ts';

const MAX_WORDS = 8;
const TOP = 6;
/** Huruf dan angka yang sering tertukar saat disalin dari kemasan atau hasil scan. */
const FOLD = (column: string) => `REPLACE(REPLACE(${column}, 'O', '0'), 'I', '1')`;
const fold = (text: string) => text.replace(/O/g, '0').replace(/I/g, '1');

/** Yang bisa dituju kata pencarian: model, varian, atau katalog. "PCX 150" bisa berupa varian atau judul katalog dari model "PCX". */
interface Target extends Years {
  modelId: number;
  variantId: number | null;
  catalogId: number | null;
  words: string[];
}
const loadTargets = async (): Promise<Target[]> =>
  (
    await select<Omit<Target, 'words'> & { text: string }>(
      `WITH m AS (SELECT m.id, CONCAT_WS(' ', m.name, m.model_code) AS text, m.year_start, m.year_end FROM motorcycle_models m JOIN motorcycle_categories c ON c.id = m.category_id
         WHERE m.is_active AND c.is_active)
       SELECT m.id AS modelId, NULL AS variantId, NULL AS catalogId, m.text, m.year_start AS yearStart, m.year_end AS yearEnd FROM m
       UNION ALL SELECT m.id, v.id, NULL, CONCAT_WS(' ', m.text, v.name), COALESCE(v.year_start, m.year_start), IF(v.year_start IS NULL, m.year_end, v.year_end) FROM m JOIN motorcycle_variants v ON v.model_id = m.id AND v.is_active
       UNION ALL SELECT m.id, NULL, k.id, CONCAT_WS(' ', m.text, k.title, (SELECT GROUP_CONCAT(v.name SEPARATOR ' ') FROM catalog_variants cv
         JOIN motorcycle_variants v ON v.id = cv.variant_id WHERE cv.catalog_id = k.id)),
         COALESCE(k.period_start, m.year_start), IF(k.period_start IS NULL, m.year_end, k.period_end) FROM m JOIN catalogs k ON k.model_id = m.id AND k.status = 'published'`,
    )
  ).map(({ text, ...t }) => ({ ...t, words: wordsOf(text) }));

/** Sasaran yang paling banyak cocok dengan kata pencarian, dan kata mana saja yang menunjuknya. */
function matchTargets(targets: Target[], tokens: string[]) {
  let covered: boolean[] = [];
  let best = 0;
  let found: Target[] = [];
  let byYear = false;
  for (const t of targets) {
    const named = tokens.map((token) => t.words.some((w) => w.startsWith(token)));
    // Tahun baru berarti bila motornya disebut: "pcx 2013", bukan "2013" saja.
    const mentioned = named.some((hit, i) => hit && !isYear(tokens[i]!));
    const hits = tokens.map((token, i) => named[i]! || (mentioned && isYear(token) && coversYear(t, Number(token))));
    const count = hits.filter(Boolean).length;
    if (!count || count < best) continue;
    if (count > best) {
      best = count;
      found = [];
      covered = tokens.map(() => false);
      byYear = false;
    }
    found.push(t);
    covered = covered.map((c, i) => c || hits[i]!);
    byYear ||= hits.some((hit, i) => hit && !named[i]);
  }
  return { found, models: [...new Set(found.map((t) => t.modelId))], covered, byYear, all: best === tokens.length };
}

const PARTS_OF_TARGETS = `SELECT s.spare_part_id AS id FROM spare_part_compatibilities s JOIN motorcycle_variants mv ON mv.id = s.variant_id
    WHERE mv.is_active AND (mv.model_id IN (:models) OR mv.id IN (:variants))
  UNION SELECT r.spare_part_id FROM catalog_part_refs r JOIN catalog_pages g ON g.id = r.page_id
  JOIN catalogs k ON k.current_version_id = g.version_id AND k.status = 'published' WHERE k.model_id IN (:models) OR k.id IN (:catalogs)`;

/**
 * Tiap kata harus cocok dengan nama, kategori, atau nomor part. Kata yang menunjuk motor
 * ("kampas vario 125") boleh juga dipenuhi oleh part yang dipakai motor itu, atau penggantinya.
 */
async function partCondition(units: Unit[], targets: ReturnType<typeof matchTargets>) {
  const { conditions, values } = unitConditions(units, true);
  let at = 0;
  const covered = units.map((u) => u.words.map(() => targets.covered[at++] ?? false).every(Boolean));
  const rest = conditions.filter((_, i) => !covered[i]);
  const ofTarget = conditions.filter((_, i) => covered[i]);
  if (!ofTarget.length) return { sql: rest.join(' AND ') || 'FALSE', values };
  // Daftar kosong bukan SQL yang sah; 0 tidak pernah menjadi ID.
  const ids = {
    // Bila tahun disebut, hanya varian dan katalog tahun itu yang dipakai, bukan semua katalog modelnya.
    models: [0, ...(targets.byYear ? [] : targets.found.filter((t) => !t.variantId && !t.catalogId).map((t) => t.modelId))],
    variants: [0, ...targets.found.flatMap((t) => t.variantId ?? [])],
    catalogs: [0, ...targets.found.flatMap((t) => t.catalogId ?? [])],
  };
  const successors = [0, ...(await successorsIn(PARTS_OF_TARGETS, ids))];
  // Tabel turunan membuat MySQL menghitung daftarnya sekali; UNION langsung di dalam IN diulang untuk setiap part.
  rest.push(`((${ofTarget.join(' AND ')}) OR p.id IN (SELECT u.id FROM (${PARTS_OF_TARGETS}) u) OR p.id IN (:successors))`);
  return { sql: rest.join(' AND '), values: { ...values, ...ids, successors } };
}

async function findParts(query: z.infer<typeof searchQuerySchema>, condition: string, values: Record<string, unknown>, order: string) {
  const where = `WHERE p.is_active AND (${condition})`;
  const [rows, [count]] = await Promise.all([
    select<PartRow>(`SELECT ${PART_COLUMNS} ${PART_FROM} ${where} ORDER BY ${order} LIMIT :limit OFFSET :offset`, { ...values, ...offsetOf(query) }),
    select<{ total: number }>(`SELECT COUNT(*) AS total FROM spare_parts p LEFT JOIN spare_part_categories c ON c.id = p.category_id ${where}`, values),
  ]);
  return { rows, total: count!.total };
}

export async function search(query: z.infer<typeof searchQuerySchema>): Promise<SearchResult> {
  let tokens = wordsOf(query.q).slice(0, MAX_WORDS);
  const [targets, synonyms] = await Promise.all([loadTargets(), loadSynonyms()]);
  let units: Unit[] = [];
  let matched = matchTargets(targets, tokens);
  let corrected: string | null = null;
  let parts = { rows: [] as PartRow[], total: 0 };

  // Nomor didahulukan: utuh, lalu awalan, lalu potongan di tengah.
  const number = normalizePartNumber(query.q);
  const numeric = /^[A-Z0-9]{3,40}$/.test(number) && /\d/.test(number);
  if (numeric) {
    const values = { number, prefix: `${number}%`, contains: `%${number}%`, folded: `%${fold(number)}%` };
    const order = 'p.part_number_norm = :number DESC, p.part_number_norm LIKE :prefix DESC, p.part_number_norm';
    parts = await findParts(query, 'p.part_number_norm LIKE :contains', values, order);
    if (!parts.total) parts = await findParts(query, `${FOLD('p.part_number_norm')} LIKE :folded`, values, 'p.part_number_norm');
  }

  const byWords = async () => {
    units = toUnits(tokens, synonyms);
    const { sql, values } = await partCondition(units, matched);
    return findParts(query, sql, { ...values, start: startPattern(units[0]!) }, 'REGEXP_LIKE(p.name, :start) DESC, p.is_discontinued, p.name, p.id');
  };
  if (!parts.total && tokens.length) {
    parts = await byWords();
    if (!parts.total && !matched.all) {
      const better = await correctWords(tokens, [...targets.flatMap((t) => t.words), ...[...synonyms.keys()].flatMap((term) => term.split(' '))]);
      if (better) {
        const before = { tokens, matched };
        tokens = better;
        matched = matchTargets(targets, tokens);
        parts = await byWords();
        if (parts.total || matched.all) corrected = tokens.join(' ');
        else ({ tokens, matched } = before);
      }
    }
  }

  const [found, usage, foundModels, catalogs] = await Promise.all([
    presentParts(parts.rows),
    usageOfParts(parts.rows),
    query.page === 1 && matched.all && tokens.length ? findPublicModels(matched.models.slice(0, TOP)) : [],
    query.page === 1 && tokens.length ? findPublicCatalogs(tokens, TOP) : [],
  ]);
  return {
    parts: found.map((p) => ({ ...p, ...usage.get(p.id)! })),
    meta: pageMeta(query, parts.total),
    models: foundModels,
    catalogs,
    corrected,
    synonyms: parts.total ? units.flatMap(({ words, matches }) => (matches ? [{ term: words.join(' '), matches }] : [])) : [],
  };
}
