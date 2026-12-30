import { createConnection } from 'mysql2/promise';

const DB = 'part_katalog_test';

/** Membuat ulang database tes dari nol, sehingga migrasi ikut teruji setiap kali. */
export default async function setup() {
  process.env.DB_NAME = DB;
  const { env } = await import('../src/config/env.ts');
  const connection = await createConnection({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    allowPublicKeyRetrieval: true,
  });
  await connection.query(`DROP DATABASE IF EXISTS ${DB}`);
  await connection.query(`CREATE DATABASE ${DB} CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
  await connection.end();

  const { migrate } = await import('../src/database/migrate.ts');
  const { sequelize } = await import('../src/database/connection.ts');
  await migrate();
  await migrate();
  await sequelize.close();
}
