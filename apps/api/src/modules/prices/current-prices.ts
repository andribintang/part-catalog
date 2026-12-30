import type { Transaction } from 'sequelize';
import { sequelize } from '../../database/connection.ts';
import { execute, select } from '../../services/db.ts';
import { todayWib } from '../../services/wib.ts';

type Action = 'publish' | 'unpublish' | 'correction';

/**
 * Urutan harga terbaru: tanggal berlaku, lalu yang terakhir dipublikasikan.
 * Dipakai juga oleh perbandingan harga, jadi definisinya hanya di sini.
 */
export const NEWEST_FIRST = 'l.effective_from DESC, l.published_at DESC, l.id DESC';

/** Mengunci semua daftar harga agar dua perubahan harga tidak berjalan bersamaan. Panggil paling awal dalam transaksi. */
export const lockPrices = (transaction: Transaction) => select('SELECT id FROM price_lists ORDER BY id FOR UPDATE', {}, transaction);

/** Bagian mana yang dihitung ulang: semua part, isi satu daftar, atau satu part. */
type Scope = { listId: number } | { partId: number } | 'all';

/**
 * Menyamakan salinan harga dan status discontinue di spare_parts dengan daftar terbit yang sudah berlaku,
 * dan mencatat setiap perubahannya di price_history. Harus dipanggil setelah lockPrices.
 *
 * Daftar dibaca dari yang terbaru dan berhenti begitu semua part mendapat harga,
 * sehingga waktunya tidak bertambah seiring banyaknya riwayat bulanan.
 */
export async function recalculate(transaction: Transaction, action: Action, actorId: number | null, scope: Scope) {
  const today = todayWib();
  const run = (sql: string, values: Record<string, unknown> = {}) => execute(sql, values, transaction);
  await run(
    `CREATE TEMPORARY TABLE tmp_current (part_id INT UNSIGNED PRIMARY KEY, het INT UNSIGNED NULL, list_id INT UNSIGNED NULL, effective_from DATE NULL, discontinued BOOLEAN NULL)`,
  );
  if (scope === 'all') await run('INSERT INTO tmp_current (part_id) SELECT id FROM spare_parts');
  else if ('listId' in scope) await run('INSERT INTO tmp_current (part_id) SELECT spare_part_id FROM price_list_items WHERE price_list_id = :listId', scope);
  else await run('INSERT INTO tmp_current (part_id) VALUES (:partId)', scope);

  const lists = await select<{ id: number }>(
    `SELECT l.id FROM price_lists l WHERE l.status = 'published' AND l.effective_from <= :today ORDER BY ${NEWEST_FIRST}`,
    { today },
    transaction,
  );
  for (const { id } of lists) {
    await run(
      `UPDATE tmp_current t JOIN price_list_items i ON i.price_list_id = :id AND i.spare_part_id = t.part_id JOIN price_lists l ON l.id = i.price_list_id
       SET t.het = i.het, t.list_id = l.id, t.effective_from = l.effective_from WHERE t.list_id IS NULL`,
      { id },
    );
    const [left] = await select('SELECT 1 FROM tmp_current WHERE list_id IS NULL LIMIT 1', {}, transaction);
    if (!left) break;
  }

  // Statusnya dicari terpisah: daftar terbaru bisa berisi harga saja, tanpa kolom status.
  const stated = await select<{ id: number }>(
    `SELECT l.id FROM price_lists l WHERE l.status = 'published' AND l.effective_from <= :today
       AND EXISTS (SELECT 1 FROM price_list_items i WHERE i.price_list_id = l.id AND i.discontinued IS NOT NULL) ORDER BY ${NEWEST_FIRST}`,
    { today },
    transaction,
  );
  for (const { id } of stated) {
    await run(
      `UPDATE tmp_current t JOIN price_list_items i ON i.price_list_id = :id AND i.spare_part_id = t.part_id
       SET t.discontinued = i.discontinued WHERE t.discontinued IS NULL AND i.discontinued IS NOT NULL`,
      { id },
    );
    const [left] = await select('SELECT 1 FROM tmp_current WHERE discontinued IS NULL LIMIT 1', {}, transaction);
    if (!left) break;
  }

  await run(
    `INSERT INTO price_history (spare_part_id, price_list_id, old_het, new_het, diff_amount, diff_percent, effective_from, action, actor_id)
     SELECT p.id, COALESCE(c.list_id, p.current_price_list_id), p.current_het, c.het,
       CAST(c.het AS SIGNED) - CAST(p.current_het AS SIGNED),
       ROUND((CAST(c.het AS SIGNED) - CAST(p.current_het AS SIGNED)) * 100 / p.current_het, 2),
       COALESCE(c.effective_from, :today), :action, COALESCE(:actorId, l.published_by)
     FROM tmp_current c JOIN spare_parts p ON p.id = c.part_id LEFT JOIN price_lists l ON l.id = c.list_id
     WHERE NOT (p.current_het <=> c.het)`,
    { today, action, actorId },
  );
  await run(
    `UPDATE tmp_current c JOIN spare_parts p ON p.id = c.part_id
     SET p.current_het = c.het, p.current_het_from = c.effective_from, p.current_price_list_id = c.list_id,
       p.is_discontinued = COALESCE(c.discontinued, FALSE)
     WHERE NOT (p.current_price_list_id <=> c.list_id AND p.current_het <=> c.het AND p.current_het_from <=> c.effective_from
       AND p.is_discontinued = COALESCE(c.discontinued, FALSE))`,
  );
  await run('DROP TEMPORARY TABLE tmp_current');
}

/** Dipanggil worker setiap pergantian hari dan saat menyala. */
export const refreshPrices = () =>
  sequelize.transaction(async (transaction) => {
    await lockPrices(transaction);
    await recalculate(transaction, 'publish', null, 'all');
  });
