import { env } from '../config/env.ts';
import { type BackupKind, backupDay, createBackup, listBackups } from '../services/backups.ts';
import { loadSettings } from '../services/settings.ts';
import { enqueue } from './queue.ts';

export async function runBackup({ kind }: { kind: BackupKind }) {
  await createBackup(kind);
}

const TWO_HOURS = 2 * 3_600_000;
/** Berganti pukul 02.00 WIB, saat aplikasi paling sepi. */
export const backupDate = () => backupDay(new Date(Date.now() - TWO_HOURS));

/** Dipanggil saat backupDate berganti dan saat worker menyala. */
export async function scheduleBackup() {
  if (env.NODE_ENV !== 'production' || !(await loadSettings()).backupDaily) return;
  const [last] = (await listBackups()).filter((f) => f.name.startsWith('otomatis-'));
  if (!last || backupDay(new Date(Date.parse(last.createdAt) - TWO_HOURS)) !== backupDate()) await enqueue('backup.run', { kind: 'otomatis' });
}
