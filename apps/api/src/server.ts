import { createApp } from './app.ts';
import { env } from './config/env.ts';
import { logger } from './config/logger.ts';
import { sequelize } from './database/connection.ts';

const server = createApp().listen(env.PORT, (error) => {
  if (error) throw error;
  logger.info(`API berjalan di port ${env.PORT}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close(() => void sequelize.close().then(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
