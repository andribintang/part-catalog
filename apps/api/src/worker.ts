import { setPriority } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import { logger } from './config/logger.ts';
import { sequelize } from './database/connection.ts';
import { backupDate, scheduleBackup } from './jobs/backup.ts';
import { handlers } from './jobs/handlers.ts';
import { enqueueMissingSpots, processNextJob, requeueInterrupted } from './jobs/queue.ts';
import { pruneSearchLogs } from './modules/analytics/routes.ts';
import { refreshPrices } from './modules/prices/current-prices.ts';
import { todayWib } from './services/wib.ts';

// Jalankan tepat satu worker (lihat requeueInterrupted).
const IDLE_MS = 2000;
// Mengalah pada API dan aplikasi lain di server yang sama; program PDF dan OCR yang dipanggil ikut mewarisinya.
setPriority(10);
let running = true;
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => (running = false));

await requeueInterrupted();
await enqueueMissingSpots();
logger.info('Worker siap');
let pricesDate = '';
let lastBackupDate = '';
while (running) {
  try {
    // Harga terjadwal mulai berlaku saat tanggal WIB berganti, atau saat worker baru menyala.
    const today = todayWib();
    if (pricesDate !== today) {
      await refreshPrices();
      await pruneSearchLogs();
      pricesDate = today;
    }
    if (lastBackupDate !== backupDate()) {
      await scheduleBackup();
      lastBackupDate = backupDate();
    }
    if (!(await processNextJob(handlers))) await sleep(IDLE_MS);
  } catch (error) {
    logger.error({ err: error }, 'Worker tidak dapat mengambil tugas');
    await sleep(IDLE_MS * 5);
  }
}
await sequelize.close();
