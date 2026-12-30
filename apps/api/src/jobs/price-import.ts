import { join } from 'node:path';
import type { ImportMapping, ImportSummary } from '@pkh/shared';
import { LARGE_CHANGE_PERCENT } from '@pkh/shared';
import type { Transaction } from 'sequelize';
import { env } from '../config/env.ts';
import { sequelize } from '../database/connection.ts';
import { PartCategory, PriceImport, PriceList } from '../database/models.ts';
import { markChanged } from '../modules/prices/comparison.ts';
import { type Cell, FileProblem, detectColumns, parseHet, parsePartNumber, parseStatus, readTable } from '../modules/prices/parse.ts';
import { execute, select } from '../services/db.ts';
import { uniqueSlug } from '../services/slug.ts';
import { rematchAllCatalogs } from './queue.ts';

const MAX_ROWS = 300_000;
const CHUNK = 1000;

interface Row {
  rowNo: number;
  raw: { partNumber: Cell; name: Cell; het: Cell; category: Cell; status: Cell };
  norm: string | null;
  name: string | null;
  het: number | null;
  discontinued: boolean | null;
  status: 'valid' | 'warning' | 'error' | 'skipped';
  message: string | null;
}
type Known = Map<string, string>;

function checkRow(cells: Cell[], rowNo: number, m: ImportMapping, known: Known): Row | null {
  const at = (index: number | null) => (index === null ? null : (cells[index] ?? null));
  const raw = { partNumber: at(m.partNumber), name: at(m.name), het: at(m.het), category: at(m.category), status: at(m.status) };
  if (raw.partNumber === null && raw.het === null) {
    // Baris kosong diabaikan; judul kelompok dicatat supaya jumlah barisnya bisa dicocokkan.
    if (raw.name === null) return null;
    return { rowNo, raw, norm: null, name: null, het: null, discontinued: null, status: 'skipped', message: 'Tanpa Part Number dan harga, dianggap judul' };
  }
  const number = parsePartNumber(raw.partNumber);
  const price = parseHet(raw.het);
  const problems: string[] = [];
  const warnings: string[] = [];
  let norm: string | null = null;
  if ('error' in number) problems.push(number.error);
  else {
    norm = number.norm;
    const padded = [1, 2, 3].map((n) => '0'.repeat(n) + number.norm).find((n) => known.has(n));
    if (number.warning && !known.has(norm)) {
      if (padded) problems.push(`Nol di depan hilang; mungkin maksudnya ${padded}`);
      else warnings.push(number.warning);
    }
  }
  if (typeof price === 'string') problems.push(price);
  const discontinued = parseStatus(raw.status);
  if (typeof discontinued === 'string') warnings.push(discontinued);
  const name = (raw.name === null ? null : String(raw.name).replace(/\s+/g, ' ').slice(0, 190)) ?? (norm && known.get(norm)) ?? null;
  if (norm && !name) problems.push('Part baru harus memiliki nama');
  return {
    rowNo,
    raw,
    norm,
    name,
    het: typeof price === 'number' ? price : null,
    discontinued: typeof discontinued === 'string' ? null : discontinued,
    status: problems.length ? 'error' : warnings.length ? 'warning' : 'valid',
    message: [...problems, ...warnings].join('. ') || null,
  };
}

export const DUPLICATE = 'Duplikat dengan harga berbeda';

function markDuplicates(rows: Row[]) {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    if (!row.norm || row.status === 'error') continue;
    const group = groups.get(row.norm);
    if (group) group.push(row);
    else groups.set(row.norm, [row]);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const [first, ...rest] = group as [Row, ...Row[]];
    if (rest.every((r) => r.het === first.het)) {
      // Masih aktif di salah satu baris berarti part itu masih tersedia.
      if (rest.some((r) => r.discontinued === false)) first.discontinued = false;
      for (const r of rest) Object.assign(r, { status: 'skipped', message: `Sama dengan baris ${first.rowNo}` });
    } else {
      const list = group.map((r) => r.rowNo).join(', ');
      for (const r of group) Object.assign(r, { status: 'error', message: `${DUPLICATE} (baris ${list.slice(0, 200)}). Pilih salah satu` });
    }
  }
}

export async function summarize(batchId: number, transaction?: Transaction): Promise<ImportSummary> {
  const [row] = await select<Record<keyof ImportSummary, number | string | null>>(
    `SELECT SUM(r.status = 'valid') AS valid, SUM(r.status = 'warning') AS warning, SUM(r.status = 'error') AS error, SUM(r.status = 'skipped') AS skipped,
       SUM(ok AND r.het > p.current_het) AS up, SUM(ok AND r.het < p.current_het) AS down, SUM(ok AND r.het = p.current_het) AS same,
       SUM(ok AND p.current_het IS NULL) AS \`new\`,
       SUM(ok AND ABS(CAST(r.het AS SIGNED) - CAST(p.current_het AS SIGNED)) * 100 >= p.current_het * :large) AS large,
       SUM(ok AND r.discontinued) AS discontinued
     FROM (SELECT *, status IN ('valid', 'warning') AS ok FROM import_rows WHERE batch_id = :batchId) r
     LEFT JOIN spare_parts p ON p.part_number_norm = r.part_number_norm`,
    { batchId, large: LARGE_CHANGE_PERCENT },
    transaction,
  );
  return Object.fromEntries(Object.entries(row!).map(([k, v]) => [k, Number(v ?? 0)])) as unknown as ImportSummary;
}

/** Pilihan kolom dari impor terakhir dengan judul kolom yang sama. Pilihan lama belum mengenal kolom status. */
async function previousMapping({ columns, mapping }: ReturnType<typeof detectColumns>): Promise<ImportMapping | null> {
  const recent = await PriceImport.findAll({ where: { status: 'committed' }, order: [['id', 'DESC']], limit: 10 });
  const chosen = recent.find((b) => JSON.stringify(b.mappingJson?.columns) === JSON.stringify(columns))?.mappingJson?.mapping;
  return chosen ? { ...chosen, status: chosen.status === undefined ? (mapping?.status ?? null) : chosen.status } : null;
}

async function run(batchId: number, work: (batch: PriceImport) => Promise<void>, onError: 'failed' | 'ready') {
  const batch = await PriceImport.findByPk(batchId);
  if (!batch || batch.status === 'committed') return;
  try {
    await work(batch);
  } catch (error) {
    const known = error instanceof FileProblem;
    await batch.update({ status: onError, errorMessage: known ? error.message : 'Pemrosesan gagal. Sistem akan mencoba lagi otomatis.' });
    if (!known) throw error;
  }
}

export const validateImport = ({ batchId }: { batchId: number }) =>
  run(
    batchId,
    async (batch) => {
      const table = await readTable(join(env.STORAGE_DIR, batch.filePath));
      if (table.length > MAX_ROWS) throw new FileProblem(`File melebihi batas ${MAX_ROWS.toLocaleString('id-ID')} baris.`);
      let info = batch.mappingJson;
      if (!info) {
        const detected = detectColumns(table);
        info = { ...detected, mapping: (await previousMapping(detected)) ?? detected.mapping };
      }
      const mapping = info.mapping;
      if (!mapping) {
        // Judul kolom tidak dikenali: menunggu admin memilih kolomnya.
        await batch.update({ mappingJson: info, status: 'uploaded', errorMessage: null });
        return;
      }
      const parts = await select<{ norm: string; name: string }>('SELECT part_number_norm AS norm, name FROM spare_parts');
      const known: Known = new Map(parts.map((p) => [p.norm, p.name]));
      const rows = table.slice(info.headerRow + 1).flatMap((cells, i) => checkRow(cells, info.headerRow + 2 + i, mapping, known) ?? []);
      if (!rows.length) throw new FileProblem('Tidak ada baris data di bawah judul kolom.');
      markDuplicates(rows);
      await sequelize.transaction(async (transaction) => {
        await execute('DELETE FROM import_rows WHERE batch_id = :batchId', { batchId }, transaction);
        for (let i = 0; i < rows.length; i += CHUNK) {
          const values = rows
            .slice(i, i + CHUNK)
            .map((r) => [batchId, r.rowNo, JSON.stringify(r.raw), r.norm, r.name, r.het, r.discontinued, r.status, r.message?.slice(0, 500) ?? null]);
          await execute(
            'INSERT INTO import_rows (batch_id, row_no, raw_json, part_number_norm, name, het, discontinued, status, message) VALUES :values',
            { values },
            transaction,
          );
        }
        await batch.update({ mappingJson: info, status: 'ready', errorMessage: null, summaryJson: await summarize(batchId, transaction) }, { transaction });
      });
    },
    'failed',
  );

/** Memindahkan baris yang lolos ke draft daftar harga. Harga publik belum berubah sampai daftar dipublikasikan. */
export const commitImport = ({ batchId, replace }: { batchId: number; replace: boolean }) =>
  run(
    batchId,
    (batch) =>
      sequelize.transaction(async (transaction) => {
        const list = await PriceList.findByPk(batch.priceListId, { transaction, lock: transaction.LOCK.UPDATE, rejectOnEmpty: true });
        if (list.status === 'published') throw new FileProblem('Daftar harga sudah dipublikasikan, jadi impor dibatalkan.');
        const names = await select<{ name: string }>(
          `SELECT DISTINCT LEFT(TRIM(r.raw_json->>'$.category'), 80) AS name FROM import_rows r
           WHERE r.batch_id = :batchId AND r.status IN ('valid', 'warning') AND JSON_TYPE(r.raw_json->'$.category') <> 'NULL'`,
          { batchId },
          transaction,
        );
        for (const { name } of names) {
          if (await PartCategory.count({ where: { name }, transaction })) continue;
          const slug = await uniqueSlug(name, async (s) => (await PartCategory.count({ where: { slug: s }, transaction })) > 0);
          await PartCategory.create({ name, slug }, { transaction });
        }
        await execute(
          `INSERT INTO spare_parts (part_number, part_number_norm, name, category_id)
           SELECT LEFT(UPPER(TRIM(r.raw_json->>'$.partNumber')), 40), r.part_number_norm, r.name,
             (SELECT MIN(c.id) FROM spare_part_categories c WHERE c.name = LEFT(TRIM(r.raw_json->>'$.category'), 80))
           FROM import_rows r LEFT JOIN spare_parts p ON p.part_number_norm = r.part_number_norm
           WHERE r.batch_id = :batchId AND r.status IN ('valid', 'warning') AND p.id IS NULL`,
          { batchId },
          transaction,
        );
        if (replace) await execute('DELETE FROM price_list_items WHERE price_list_id = :id', { id: list.id }, transaction);
        await execute(
          `INSERT INTO price_list_items (price_list_id, spare_part_id, het, discontinued, name_snapshot)
           SELECT :id, p.id, r.het, r.discontinued, r.name FROM import_rows r JOIN spare_parts p ON p.part_number_norm = r.part_number_norm
           WHERE r.batch_id = :batchId AND r.status IN ('valid', 'warning')
           ON DUPLICATE KEY UPDATE het = r.het, discontinued = COALESCE(r.discontinued, price_list_items.discontinued), name_snapshot = r.name`,
          { id: list.id, batchId },
          transaction,
        );
        await rematchAllCatalogs(transaction);
        await markChanged(list.id, transaction);
        await batch.update({ status: 'committed', committedAt: new Date(), errorMessage: null }, { transaction });
      }),
    'ready',
  );
