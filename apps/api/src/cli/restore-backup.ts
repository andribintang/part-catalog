import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { env } from '../config/env.ts';
import { sequelize } from '../database/connection.ts';
import { migrate } from '../database/migrate.ts';
import { restoreBackup } from '../services/backups.ts';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { ya: { type: 'boolean', default: false } } });
const [file] = positionals;

if (!file || !values.ya) {
  console.error(`Perintah ini MENGGANTI seluruh isi database ${env.DB_NAME}. Matikan API dan worker lebih dulu.`);
  console.error('Pemakaian: npm run backup:restore -- storage/backups/NAMA-FILE.sql.gz --ya');
  process.exit(1);
}

try {
  // npm menjalankan skrip dari folder workspace, sedangkan pengguna menulis alamat dari foldernya sendiri.
  const safety = await restoreBackup(resolve(process.env.INIT_CWD ?? process.cwd(), file));
  await migrate(console.log);
  console.log(`Database dipulihkan. Isi sebelumnya disimpan sebagai ${safety}.`);
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
