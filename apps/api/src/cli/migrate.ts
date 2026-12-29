import { sequelize } from '../database/connection.ts';
import { migrate } from '../database/migrate.ts';

try {
  await migrate(console.log);
  console.log('Database sudah versi terbaru.');
} finally {
  await sequelize.close();
}
