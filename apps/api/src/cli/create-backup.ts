import { sequelize } from '../database/connection.ts';
import { createBackup } from '../services/backups.ts';

try {
  console.log(`Backup dibuat: ${await createBackup('manual')}`);
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
