import type { Connection } from 'mysql2';
import { createApp } from './app.ts';
import { env } from './config/env.ts';
import { logger } from './config/logger.ts';
import { sequelize } from './database/connection.ts';

// Satu SELECT yang terlalu berat dihentikan MySQL, supaya tidak menghabiskan koneksi untuk pengunjung lain.
// Hanya di API; worker memang menjalankan query panjang.
sequelize.addHook('afterConnect', async (connection) => {
  await (connection as Connection).promise().query('SET SESSION max_execution_time = 15000');
});

const server = createApp().listen(env.PORT, env.HOST, (error) => {
  if (error) throw error;
  logger.info(`API berjalan di ${env.HOST}:${env.PORT}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close(() => void sequelize.close().then(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
