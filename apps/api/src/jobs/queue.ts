import { QueryTypes, type Transaction } from 'sequelize';
import { logger } from '../config/logger.ts';
import type { BackupKind } from '../services/backups.ts';
import { sequelize } from '../database/connection.ts';

export interface JobPayloads {
  'catalog.process': { versionId: number };
  'catalog.ocr': { versionId: number };
  'catalog.match': { versionId: number | null };
  'catalog.spots': { versionId: number };
  'push.announce': { since: string };
  'backup.run': { kind: BackupKind };
  'import.validate': { batchId: number };
  'import.commit': { batchId: number; replace: boolean };
}
export type JobType = keyof JobPayloads;
export type JobHandlers = { [T in JobType]: (payload: JobPayloads[T]) => Promise<void> };

const MAX_ATTEMPTS = 3;

export const enqueue = <T extends JobType>(type: T, payload: JobPayloads[T], transaction?: Transaction) =>
  sequelize.query('INSERT INTO jobs (type, payload_json) VALUES (?, ?)', {
    replacements: [type, JSON.stringify(payload)],
    transaction: transaction ?? null,
  });

/** Part bertambah atau nomornya berubah: periksa ulang semua katalog, cukup sekali walau diminta berkali-kali. */
export const rematchAllCatalogs = (transaction: Transaction) =>
  sequelize.query(
    `INSERT INTO jobs (type, payload_json) SELECT 'catalog.match', '{"versionId":null}' FROM DUAL WHERE NOT EXISTS (
       SELECT 1 FROM jobs WHERE type = 'catalog.match' AND status = 'queued' AND JSON_TYPE(payload_json->'$.versionId') = 'NULL')`,
    { transaction },
  );

/** Katalog yang diunggah sebelum angka di gambarnya bisa diklik. Dipanggil saat worker menyala. */
export const enqueueMissingSpots = () =>
  sequelize.query(
    `INSERT INTO jobs (type, payload_json) SELECT 'catalog.spots', JSON_OBJECT('versionId', v.id) FROM catalog_versions v
     WHERE v.process_status = 'ready' AND v.refs_total IS NULL AND NOT EXISTS (
       SELECT 1 FROM jobs j WHERE j.type = 'catalog.spots' AND j.status = 'queued' AND j.payload_json->'$.versionId' = v.id)`,
  );

interface JobRow {
  id: number;
  type: JobType;
  payload: JobPayloads[JobType];
  attempts: number;
}

const claim = () =>
  sequelize.transaction(async (transaction) => {
    const [job] = await sequelize.query<JobRow>(
      `SELECT id, type, payload_json AS payload, attempts FROM jobs
       WHERE status = 'queued' AND run_after <= NOW(3) ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED`,
      { transaction, type: QueryTypes.SELECT },
    );
    if (!job) return null;
    await sequelize.query("UPDATE jobs SET status = 'running', locked_at = NOW(3), attempts = attempts + 1 WHERE id = ?", {
      replacements: [job.id],
      transaction,
    });
    return job;
  });

/** Mengerjakan satu tugas. Mengembalikan false bila antrean kosong. */
export async function processNextJob(handlers: JobHandlers) {
  const job = await claim();
  if (!job) return false;
  try {
    await (handlers[job.type] as (payload: JobPayloads[JobType]) => Promise<void>)(job.payload);
    await sequelize.query("UPDATE jobs SET status = 'done', last_error = NULL WHERE id = ?", { replacements: [job.id] });
  } catch (error) {
    logger.error({ err: error, job: job.id, type: job.type }, 'Tugas gagal');
    const attempts = job.attempts + 1;
    const sql = attempts >= MAX_ATTEMPTS && ABANDONED[job.type];
    if (sql) await sequelize.query(sql, { replacements: { ...job.payload, message: 'Pemrosesan gagal setelah beberapa kali dicoba.' } });
    await sequelize.query(
      'UPDATE jobs SET status = ?, last_error = ?, run_after = DATE_ADD(NOW(3), INTERVAL ? SECOND) WHERE id = ?',
      { replacements: [attempts >= MAX_ATTEMPTS ? 'failed' : 'queued', String(error).slice(0, 1000), attempts * 30, job.id] },
    );
  }
  return true;
}

/** Status yang dilihat admin bila tugasnya menyerah. */
const ABANDONED: Partial<Record<JobType, string>> = {
  'catalog.process': "UPDATE catalog_versions SET process_status = 'failed', process_error = :message WHERE id = :versionId",
  'catalog.ocr': "UPDATE catalog_versions SET process_status = 'ready', process_error = :message WHERE id = :versionId",
  // Katalog tetap terbaca penuh; hanya angkanya yang tidak bisa diklik.
  'catalog.spots': 'UPDATE catalog_versions SET refs_total = 0, refs_found = 0 WHERE id = :versionId',
  'import.validate': "UPDATE import_batches SET status = 'failed', error_message = :message WHERE id = :batchId",
  'import.commit': "UPDATE import_batches SET status = 'ready', error_message = :message WHERE id = :batchId",
};

/**
 * Hanya ada satu worker, jadi tugas "running" saat worker menyala berarti terputus di tengah jalan.
 * Bila sudah berkali-kali terputus, tugas itu sendiri yang mungkin mematikan worker (misalnya memori habis).
 */
export async function requeueInterrupted() {
  const interrupted = await sequelize.query<JobRow>("SELECT id, type, payload_json AS payload, attempts FROM jobs WHERE status = 'running'", {
    type: QueryTypes.SELECT,
  });
  for (const { id, type, payload, attempts } of interrupted) {
    const giveUp = attempts >= MAX_ATTEMPTS;
    const message = 'Pemrosesan berulang kali terhenti. File ini mungkin terlalu berat untuk server.';
    const sql = ABANDONED[type];
    if (giveUp && sql) await sequelize.query(sql, { replacements: { ...payload, message } });
    await sequelize.query('UPDATE jobs SET status = ?, last_error = ? WHERE id = ?', { replacements: [giveUp ? 'failed' : 'queued', giveUp ? message : null, id] });
  }
}
