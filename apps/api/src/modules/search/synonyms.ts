import { type SearchSynonym, searchSynonymSchema } from '@pkh/shared';
import type { Request } from 'express';
import type { Transaction } from 'sequelize';
import { sequelize } from '../../database/connection.ts';
import { SearchSynonymRow } from '../../database/models.ts';
import { AppError, notFound } from '../../middleware/errors.ts';
import { logActivity } from '../../services/activity.ts';
import { likePattern } from '../../services/pagination.ts';

export type Synonyms = Map<string, string[]>;

export const listSynonyms = async (): Promise<SearchSynonym[]> =>
  (await SearchSynonymRow.findAll({ order: [['term', 'ASC']] })).map((s) => ({ id: s.id, term: s.term, matches: s.matches.split(', ') }));

export const loadSynonyms = async (): Promise<Synonyms> => new Map((await listSynonyms()).map((s) => [s.term, s.matches]));

/** Satu bagian pencarian: satu kata biasa, atau satu istilah beserta padanannya di nama part. */
export interface Unit {
  words: string[];
  matches: string[] | null;
}

/** Memecah pencarian menjadi istilah terpanjang yang dikenal: "kampas rem depan" menjadi "kampas rem" dan "depan". */
export function toUnits(tokens: string[], synonyms: Synonyms): Unit[] {
  const longest = Math.max(1, ...[...synonyms.keys()].map((term) => term.split(' ').length));
  const units: Unit[] = [];
  for (let i = 0; i < tokens.length; ) {
    let size = Math.min(longest, tokens.length - i);
    while (size > 1 && !synonyms.has(tokens.slice(i, i + size).join(' '))) size--;
    const words = tokens.slice(i, i + size);
    units.push({ words, matches: synonyms.get(words.join(' ')) ?? null });
    i += size;
  }
  return units;
}

/**
 * Syarat SQL per bagian, memakai alias `p` (part) dan, bila diminta, `c` (kategori).
 * Istilah yang punya padanan dicocokkan sebagai kata utuh: "ban" tidak boleh menemukan BAND, "oil" tidak boleh menemukan COIL.
 */
export function unitConditions(units: Unit[], withCategory: boolean) {
  const values: Record<string, string> = {};
  const bind = (value: string) => {
    const name = `w${Object.keys(values).length}`;
    values[name] = value;
    return `:${name}`;
  };
  // Kata hanya berisi huruf dan angka, jadi aman di dalam pola. LIKE menyaring dulu karena jauh lebih cepat.
  const whole = (column: string, word: string) => `(${column} LIKE ${bind(likePattern(word))} AND REGEXP_LIKE(${column}, ${bind(`\\b${word}s?\\b`)}))`;
  const phrase = (column: string, text: string) => `(${text.split(' ').map((w) => whole(column, w)).join(' AND ')})`;
  const conditions = units.map(({ words, matches }) => {
    if (matches) {
      const term = words.join(' ');
      const options = [...new Set([term, ...matches])].map((m) => phrase('p.name', m));
      if (withCategory) options.push(phrase('c.name', term));
      return `(${options.join(' OR ')})`;
    }
    const word = words[0]!;
    const like = bind(likePattern(word));
    const options = [`p.name LIKE ${like}`];
    if (withCategory) {
      options.push(`c.name LIKE ${like}`);
      if (/^[a-z0-9]{3,}$/.test(word) && /\d/.test(word)) options.push(`p.part_number_norm LIKE UPPER(${like})`);
    }
    return `(${options.join(' OR ')})`;
  });
  return { conditions, values };
}

/** Pola untuk mendahulukan nama yang diawali kata yang dicari: SPARK PLUG sebelum WRENCH, SPARK PLUG. */
export function startPattern(unit: Unit) {
  if (!unit.matches) return `^${unit.words[0]}`;
  return `^(${[...new Set([...unit.words, ...unit.matches.flatMap((m) => m.split(' '))])].join('|')})s?\\b`;
}

/* ---------- Admin ---------- */

async function findSynonym(id: number, transaction: Transaction) {
  const row = await SearchSynonymRow.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
  if (!row) throw notFound('Istilah tidak ditemukan');
  return row;
}

async function parseInput(req: Request, id: number | null, transaction: Transaction) {
  const { term, matches } = searchSynonymSchema.parse(req.body);
  const same = await SearchSynonymRow.findOne({ where: { term }, transaction });
  if (same && same.id !== id) throw new AppError(409, 'CONFLICT', 'Istilah ini sudah ada', { term: 'Istilah ini sudah ada' });
  return { term, matches: matches.join(', ') };
}
const entry = (row: SearchSynonymRow) => ({ entityType: 'search_synonym', entityId: row.id });

export const createSynonym = (req: Request) =>
  sequelize.transaction(async (transaction) => {
    const after = await parseInput(req, null, transaction);
    const row = await SearchSynonymRow.create(after, { transaction });
    await logActivity(req, { action: 'search_synonym.created', ...entry(row), after }, transaction);
  });

export const updateSynonym = (req: Request, id: number) =>
  sequelize.transaction(async (transaction) => {
    const row = await findSynonym(id, transaction);
    const before = { term: row.term, matches: row.matches };
    const after = await parseInput(req, id, transaction);
    await row.update(after, { transaction });
    await logActivity(req, { action: 'search_synonym.updated', ...entry(row), before, after }, transaction);
  });

export const deleteSynonym = (req: Request, id: number) =>
  sequelize.transaction(async (transaction) => {
    const row = await findSynonym(id, transaction);
    await row.destroy({ transaction });
    await logActivity(req, { action: 'search_synonym.deleted', ...entry(row), before: { term: row.term, matches: row.matches } }, transaction);
  });
