import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { chmod, mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip, createGzip } from 'node:zlib';
import type { BackupFile } from '@pkh/shared';
import { env } from '../config/env.ts';
import { sequelize } from '../database/connection.ts';
import { execute, select } from './db.ts';

export const BACKUP_DIR = join(env.STORAGE_DIR, 'backups');
export type BackupKind = 'otomatis' | 'manual' | 'pra-pulih';
export const BACKUP_NAME = /^(otomatis|manual|pra-pulih)-(\d{8})-\d{6}\.sql\.gz$/;

const DAILY = 7;
const WEEKLY = 4;
const OTHER = 5;
const DAY = 86_400_000;

const clock = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta', dateStyle: 'short', timeStyle: 'medium' });
/** "20250131-020000" menurut WIB. */
const stamp = (at: Date) => clock.format(at).replace(/[-:]/g, '').replace(' ', '-');
export const backupDay = (at: Date) => stamp(at).slice(0, 8);

/** Kata sandi lewat environment, supaya tidak terlihat di daftar proses. */
function mysqlTool(command: 'mysqldump' | 'mysql', args: string[]) {
  const connection = [
    '--no-defaults',
    '--protocol=TCP',
    `--host=${env.DB_HOST}`,
    `--port=${env.DB_PORT}`,
    `--user=${env.DB_USER}`,
    '--default-character-set=utf8mb4',
    ...(env.DB_SSL ? ['--ssl-mode=VERIFY_IDENTITY', '--ssl-ca=/etc/ssl/certs/ca-certificates.crt'] : []),
  ];
  const child = spawn(command, [...connection, ...args], { env: { PATH: process.env.PATH, MYSQL_PWD: env.DB_PASSWORD }, stdio: ['pipe', 'pipe', 'pipe'] });
  let message = '';
  child.stderr.setEncoding('utf8').on('data', (text: string) => (message = (message + text).slice(-2000)));
  const finished = new Promise<void>((resolve, reject) => {
    child.on('error', (error: NodeJS.ErrnoException) => reject(error.code === 'ENOENT' ? new Error(`Program ${command} belum terpasang di server.`) : error));
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${command} gagal: ${message.trim() || `kode ${code}`}`))));
  });
  return { stdin: child.stdin as Writable, stdout: child.stdout as Readable, finished };
}

/** Pesan dari mysqldump lebih menjelaskan daripada "pipa terputus". */
async function both(stream: Promise<unknown>, finished: Promise<void>) {
  const [streamed, ended] = await Promise.allSettled([stream, finished]);
  if (ended.status === 'rejected') throw ended.reason;
  if (streamed.status === 'rejected') throw streamed.reason;
}

export async function listBackups(): Promise<BackupFile[]> {
  const names = await readdir(BACKUP_DIR).catch(() => []);
  const files = await Promise.all(
    names
      .filter((name) => BACKUP_NAME.test(name))
      .map(async (name) => {
        const info = await stat(join(BACKUP_DIR, name));
        return { name, size: info.size, createdAt: info.mtime.toISOString() };
      }),
  );
  return files.sort((a, b) => stampOf(b.name).localeCompare(stampOf(a.name)));
}
const stampOf = (name: string) => name.replace(/^.*?(\d{8}-\d{6}).*$/, '$1');
const kindOf = (name: string) => BACKUP_NAME.exec(name)![1] as BackupKind;

/** Yang dihapus dari daftar terurut baru ke lama: otomatis disisakan 7 harian dan 4 mingguan, jenis lain 5 terakhir. */
export function expiredBackups(names: string[]) {
  const keep = new Set<string>();
  const automatic = names.filter((n) => kindOf(n) === 'otomatis');
  const firstPer = (period: (day: number) => number, limit: number) => {
    const seen = new Set<number>();
    for (const name of automatic) {
      const [, , d] = BACKUP_NAME.exec(name)!;
      const key = period(Date.UTC(Number(d!.slice(0, 4)), Number(d!.slice(4, 6)) - 1, Number(d!.slice(6))) / DAY);
      if (seen.has(key)) continue;
      if (seen.size === limit) return;
      seen.add(key);
      keep.add(name);
    }
  };
  firstPer((day) => day, DAILY);
  // 1 Januari 1970 adalah hari Kamis; +3 membuat minggu dimulai pada hari Senin.
  firstPer((day) => Math.floor((day + 3) / 7), WEEKLY);
  for (const kind of ['manual', 'pra-pulih']) names.filter((n) => kindOf(n) === kind).slice(0, OTHER).forEach((n) => keep.add(n));
  return names.filter((n) => !keep.has(n));
}

export async function createBackup(kind: BackupKind) {
  await mkdir(BACKUP_DIR, { recursive: true, mode: 0o700 });
  await chmod(BACKUP_DIR, 0o700);
  // Sisa proses yang terputus.
  for (const name of await readdir(BACKUP_DIR)) if (name.endsWith('.tmp')) await rm(join(BACKUP_DIR, name), { force: true });
  const name = `${kind}-${stamp(new Date())}.sql.gz`;
  const path = join(BACKUP_DIR, name);
  const dump = mysqlTool('mysqldump', ['--single-transaction', '--quick', '--no-tablespaces', '--set-gtid-purged=OFF', env.DB_NAME]);
  dump.stdin.end();
  try {
    await both(pipeline(dump.stdout, createGzip(), createWriteStream(`${path}.tmp`, { mode: 0o600 })), dump.finished);
    await assertComplete(`${path}.tmp`);
    await rename(`${path}.tmp`, path);
  } catch (error) {
    await rm(`${path}.tmp`, { force: true });
    throw error;
  }
  for (const old of expiredBackups((await listBackups()).map((f) => f.name))) await rm(join(BACKUP_DIR, old), { force: true });
  return name;
}

/** gzip memeriksa keutuhan isi; baris penutup memastikan dump tidak berhenti di tengah. */
export async function assertComplete(path: string) {
  let tail = '';
  try {
    for await (const chunk of createReadStream(path).pipe(createGunzip())) tail = (tail + (chunk as Buffer).toString('latin1')).slice(-200);
  } catch (error) {
    throw new Error('File backup rusak atau tidak lengkap.', { cause: error });
  }
  if (!tail.includes('-- Dump completed')) throw new Error('File backup rusak atau tidak lengkap.');
}

/** Mengganti seluruh isi database. API dan worker harus dimatikan dahulu. */
export async function restoreBackup(path: string) {
  await assertComplete(path);
  const safety = await createBackup('pra-pulih');
  // Tabel yang lebih baru dari backup ikut dihapus, supaya migrasi bisa membuatnya kembali.
  const tables = await select<{ name: string }>('SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()');
  await sequelize.transaction(async (transaction) => {
    await execute('SET SESSION foreign_key_checks = 0', {}, transaction);
    try {
      for (const { name } of tables) await execute(`DROP TABLE \`${name}\``, {}, transaction);
    } finally {
      await execute('SET SESSION foreign_key_checks = 1', {}, transaction);
    }
  });
  // Indeks teks dibuat ulang di sini; tanpa setelan ini kata yang memuat "a" atau "i" tidak terindeks (lihat migrasi 003).
  const load = mysqlTool('mysql', ['--init-command=SET SESSION innodb_ft_enable_stopword = OFF', env.DB_NAME]);
  await both(pipeline(createReadStream(path), createGunzip(), load.stdin), load.finished);
  // Login lama tidak boleh hidup lagi, dan pekerjaan yang sudah lewat tidak perlu diulang.
  await execute('DELETE FROM sessions');
  await execute("DELETE FROM jobs WHERE type IN ('backup.run', 'push.announce') AND status IN ('queued', 'running')");
  return safety;
}
