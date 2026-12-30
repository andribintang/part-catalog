import { QueryTypes, type Transaction } from 'sequelize';
import { sequelize } from './connection.ts';
import { migrations } from './migrations/index.ts';
import { syncRoles } from './sync-roles.ts';

/**
 * Menjalankan migrasi yang belum tercatat, berurutan. MySQL tidak bisa
 * membatalkan DDL lewat transaksi; transaksi di sini hanya mengikat semua
 * perintah ke satu koneksi, supaya SET SESSION dan GET_LOCK berlaku.
 */
export async function migrate(log: (message: string) => void = () => {}) {
  await sequelize.transaction(async (transaction: Transaction) => {
    const run = (sql: string) => sequelize.query(sql, { transaction });
    const lock = await sequelize.query<{ ok: number }>("SELECT GET_LOCK(CONCAT('migrate:', DATABASE()), 30) AS ok", {
      transaction,
      type: QueryTypes.SELECT,
    });
    if (lock[0]?.ok !== 1) throw new Error('Migrasi lain sedang berjalan.');

    try {
      await run(
        'CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(190) PRIMARY KEY, applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)',
      );
      const rows = await sequelize.query<{ name: string }>('SELECT name FROM schema_migrations', {
        transaction,
        type: QueryTypes.SELECT,
      });
      const applied = new Set(rows.map((r) => r.name));
      for (const migration of migrations) {
        if (applied.has(migration.name)) continue;
        for (const statement of migration.up) await run(statement);
        await sequelize.query('INSERT INTO schema_migrations (name) VALUES (?)', {
          transaction,
          replacements: [migration.name],
        });
        log(`Migrasi diterapkan: ${migration.name}`);
      }
    } finally {
      await run("SELECT RELEASE_LOCK(CONCAT('migrate:', DATABASE()))");
    }
  });
  await syncRoles();
}
