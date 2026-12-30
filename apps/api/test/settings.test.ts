import { existsSync } from 'node:fs';
import { readFile, readdir, rm, stat, truncate, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { AdminSettings, BackupStatus, PublicConfig } from '@pkh/shared';
import sharp from 'sharp';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { env } from '../src/config/env.ts';
import { sequelize } from '../src/database/connection.ts';
import { migrate } from '../src/database/migrate.ts';
import { SystemSetting } from '../src/database/models.ts';
import { scheduleBackup } from '../src/jobs/backup.ts';
import { handlers } from '../src/jobs/handlers.ts';
import { processNextJob } from '../src/jobs/queue.ts';
import { renderPage } from '../src/modules/seo/html.ts';
import { describePage } from '../src/modules/seo/pages.ts';
import { BACKUP_DIR, createBackup, expiredBackups, restoreBackup } from '../src/services/backups.ts';
import { execute, select } from '../src/services/db.ts';
import { loadSettings } from '../src/services/settings.ts';
import { client, loginAs, makeUser, resetUsers } from './helpers.ts';

const TEMPLATE = '<head><title>x</title><meta name="description" content="y" /><link rel="icon" href="/favicon.svg" /><link rel="apple-touch-icon" href="/a.png" /></head><body><noscript>JS</noscript></body>';
const BRANDING = join(env.STORAGE_DIR, 'images', 'branding');
const API = '/api/v1/admin';

async function reset() {
  await SystemSetting.destroy({ where: {} });
  await execute('DELETE FROM jobs');
  await resetUsers();
  await rm(BACKUP_DIR, { recursive: true, force: true });
  await rm(BRANDING, { recursive: true, force: true });
}
const superAdmin = async () => {
  await makeUser('super_admin');
  return loginAs('super_admin@uji.test');
};
const config = async (agent = client()) => ((await agent.get('/api/v1/config').expect(200)).body as { data: PublicConfig }).data;
const picture = (width: number, height = width) => sharp({ create: { width, height, channels: 4, background: 'red' } }).png().toBuffer();

beforeEach(reset);
afterAll(reset);

describe('pengaturan', () => {
  it('hanya untuk Super Admin', async () => {
    await makeUser('catalog_admin');
    const agent = await loginAs('catalog_admin@uji.test');
    await agent.get(`${API}/settings`).expect(403);
    await agent.patch(`${API}/settings`).send({ maintenance: true }).expect(403);
    await agent.get(`${API}/backups`).expect(403);
    await agent.post(`${API}/backups`).expect(403);
    await agent.get(`${API}/backups/manual-20250101-000000.sql.gz`).expect(403);
    await client().get(`${API}/settings`).expect(401);
  });

  it('menyimpan yang dikirim saja, dan langsung berlaku di halaman publik', async () => {
    const agent = await superAdmin();
    await agent.patch(`${API}/settings`).send({ appName: 'Toko <Uji>', companyPhone: '021 555' }).expect(200);
    await agent.patch(`${API}/settings`).send({ shortName: 'Uji' }).expect(200);
    expect(await config()).toMatchObject({ appName: 'Toko <Uji>', company: { name: '', phone: '021 555' }, maintenance: null });
    const html = renderPage(TEMPLATE, await describePage('/tentang', new URLSearchParams()), await loadSettings());
    expect(html).toContain('<title>Tentang | Toko &lt;Uji&gt;</title>');
    expect(html).toContain('/icon-512.png');
    const manifest = await client().get('/manifest.webmanifest').expect(200);
    expect(JSON.parse(manifest.text)).toMatchObject({ name: 'Toko <Uji>', short_name: 'Uji' });
    const logs = await select<{ action: string }>("SELECT action FROM activity_logs WHERE action LIKE 'settings.%'");
    expect(logs).toHaveLength(2);
  });

  it.each([
    [{ appName: 'a' }, 'appName'],
    [{ companyEmail: 'bukan-email' }, 'companyEmail'],
    [{ companyPhone: '<b>' }, 'companyPhone'],
    [{ uploadMaxMb: 100_000 }, 'uploadMaxMb'],
    [{ uploadMaxMb: 0 }, 'uploadMaxMb'],
    [{ tidakDikenal: 1 }, '_'],
  ])('menolak %j', async (body, field) => {
    const res = await (await superAdmin()).patch(`${API}/settings`).send(body).expect(422);
    expect(Object.keys(res.body.error.fields)).toEqual([field]);
  });

  it('nilai rusak di database kembali ke bawaan', async () => {
    await SystemSetting.create({ key: 'app.appName', valueJson: 5 });
    expect((await config()).appName).toBe('PART KATALOG HONDA');
  });

  it('pengindeksan yang dimatikan memberi noindex tanpa menghapus pratinjau tautan', async () => {
    await (await superAdmin()).patch(`${API}/settings`).send({ searchIndexing: false }).expect(200);
    const html = renderPage(TEMPLATE, await describePage('/harga', new URLSearchParams()), await loadSettings());
    expect(html).toContain('noindex');
    expect(html).toContain('og:title');
    expect((await client().get('/robots.txt')).text).not.toContain('Sitemap');
  });

  it('logo dan ikon diproses, dipakai, dan file lama dihapus', async () => {
    const agent = await superAdmin();
    const send = (name: string, file: Buffer) => agent.post(`${API}/settings/images/${name}`).attach('photo', file, 'gambar.png');
    await send('icon', await picture(300, 200)).expect(422);
    await send('icon', await picture(100)).expect(422);
    await send('logo', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"/>')).expect(422);
    await send('lain', await picture(300)).expect(422);

    const { data } = (await send('icon', await picture(600)).expect(200)).body as { data: AdminSettings };
    await client().get(data.icon!).expect(200);
    const { icons } = JSON.parse((await client().get('/manifest.webmanifest')).text) as { icons: { src: string; sizes: string }[] };
    for (const { src, sizes } of icons) {
      const { width, height } = await sharp((await client().get(src).expect(200)).body as Buffer).metadata();
      expect(`${width}x${height}`).toBe(sizes);
    }
    const html = renderPage(TEMPLATE, await describePage('/harga', new URLSearchParams()), await loadSettings());
    expect(html).toMatch(/rel="icon" href="\/media\/branding\/[\w-]+-32\.png"/);
    const og = /content="[^"]*(\/og\/ikon\/[^"]+)"/.exec(html)![1]!;
    await client().get(og).expect(200).expect('Content-Type', 'image/jpeg');

    await send('logo', await picture(900, 200)).expect(200);
    expect((await config()).logo).toMatch(/-logo\.webp$/);
    expect(await readdir(BRANDING)).toHaveLength(6);
    await send('logo', await picture(400, 200)).expect(200);
    expect(await readdir(BRANDING)).toHaveLength(6);
    await agent.delete(`${API}/settings/images/logo`).expect(204);
    await agent.delete(`${API}/settings/images/icon`).expect(204);
    expect(await readdir(BRANDING)).toHaveLength(0);
    expect((await config()).logo).toBeNull();
  });
});

describe('mode perbaikan', () => {
  it('menutup API publik untuk pengunjung, tidak untuk pengelola atau proses masuk', async () => {
    const agent = await superAdmin();
    await agent.patch(`${API}/settings`).send({ maintenance: true, maintenanceMessage: 'Kembali pukul 10.00' }).expect(200);
    const closed = await client().get('/api/v1/prices').expect(503);
    expect(closed.body.error).toEqual({ code: 'MAINTENANCE', message: 'Kembali pukul 10.00' });
    expect(closed.headers['retry-after']).toBe('600');
    expect((await config()).maintenance).toEqual({ message: 'Kembali pukul 10.00', bypass: false });
    expect((await config(agent)).maintenance!.bypass).toBe(true);
    await agent.get('/api/v1/prices').expect(200);
    await loginAs('super_admin@uji.test');
    await agent.patch(`${API}/settings`).send({ maintenance: false }).expect(200);
    await client().get('/api/v1/prices').expect(200);
  });
});

describe('backup', () => {
  it('dibuat worker, bisa diunduh, dan hanya bisa dibaca pemilik proses', async () => {
    const agent = await superAdmin();
    await agent.post(`${API}/backups`).expect(202);
    const again = await agent.post(`${API}/backups`).expect(202);
    expect((again.body as { data: BackupStatus }).data).toMatchObject({ running: true, files: [] });
    expect(await processNextJob(handlers)).toBe(true);
    expect(await processNextJob(handlers)).toBe(false);
    const { data } = (await agent.get(`${API}/backups`).expect(200)).body as { data: BackupStatus };
    expect(data).toMatchObject({ running: false, error: null, overdue: false });
    expect(data.files).toHaveLength(1);
    const { name } = data.files[0]!;
    expect((await stat(join(BACKUP_DIR, name))).mode & 0o077).toBe(0);
    const file = await agent.get(`${API}/backups/${name}`).buffer().parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c)).on('end', () => done(null, Buffer.concat(chunks)));
    });
    expect(gunzipSync(file.body as Buffer).toString()).toContain('CREATE TABLE `spare_parts`');
    await agent.get(`${API}/backups/manual-20200101-000000.sql.gz`).expect(404);
    await agent.get(`${API}/backups/..%2f..%2f.env`).expect(422);
  });

  it('kegagalan terlihat admin dan tidak meninggalkan file setengah jadi', async () => {
    const agent = await superAdmin();
    await agent.post(`${API}/backups`).expect(202);
    const { DB_PASSWORD } = env;
    Object.assign(env, { DB_PASSWORD: 'salah' });
    await processNextJob(handlers);
    Object.assign(env, { DB_PASSWORD });
    const { data } = (await agent.get(`${API}/backups`)).body as { data: BackupStatus };
    expect(data.error).toContain('mysqldump gagal');
    expect(await readdir(BACKUP_DIR)).toEqual([]);
  });

  it('dijadwalkan sekali per hari di production, kecuali dimatikan', async () => {
    const queued = async () => (await select("SELECT id FROM jobs WHERE type = 'backup.run'")).length;
    await scheduleBackup();
    expect(await queued()).toBe(0);
    const { NODE_ENV } = env;
    Object.assign(env, { NODE_ENV: 'production' });
    try {
      await scheduleBackup();
      expect(await queued()).toBe(1);
      await processNextJob(handlers);
      await scheduleBackup();
      expect(await queued()).toBe(1);
      await rm(BACKUP_DIR, { recursive: true });
      await SystemSetting.create({ key: 'app.backupDaily', valueJson: false });
      await scheduleBackup();
      expect(await queued()).toBe(1);
    } finally {
      Object.assign(env, { NODE_ENV });
    }
  });

  it('menyisakan 7 harian, 4 mingguan, dan 5 manual', () => {
    const day = (i: number) => new Date(Date.UTC(2025, 5, 30) - i * 86_400_000).toISOString().slice(0, 10).replaceAll('-', '');
    const automatic = Array.from({ length: 60 }, (_, i) => `otomatis-${day(i)}-020000.sql.gz`);
    const manual = Array.from({ length: 8 }, (_, i) => `manual-${day(i)}-090000.sql.gz`);
    const expired = new Set(expiredBackups([...automatic, ...manual]));
    // 30 Juni 2025 adalah Senin: minggu ini, lalu backup hari Minggu 29, 22, dan 15 Juni.
    expect(automatic.filter((n) => !expired.has(n)).map((n) => n.slice(9, 17))).toEqual([0, 1, 2, 3, 4, 5, 6, 8, 15].map(day));
    expect(manual.filter((n) => !expired.has(n))).toEqual(manual.slice(0, 5));
  });

  it('pemulihan mengembalikan isi lama, membuang tabel yang lebih baru, dan mengeluarkan semua pengguna', async () => {
    const agent = await superAdmin();
    await agent.patch(`${API}/settings`).send({ appName: 'Nama Lama é' }).expect(200);
    const path = join(BACKUP_DIR, await createBackup('manual'));
    await agent.patch(`${API}/settings`).send({ appName: 'Nama Baru' }).expect(200);
    await sequelize.query('CREATE TABLE tabel_baru (id INT)');

    const safety = await restoreBackup(path);
    await migrate();
    expect((await config()).appName).toBe('Nama Lama é');
    expect(await select("SHOW TABLES LIKE 'tabel_baru'")).toEqual([]);
    await agent.get('/api/v1/auth/me').expect(401);
    await loginAs('super_admin@uji.test');
    expect(gunzipSync(await readFile(join(BACKUP_DIR, safety))).toString()).toContain('Nama Baru');
  });

  it('backup rusak ditolak sebelum database disentuh', async () => {
    const path = join(BACKUP_DIR, await createBackup('manual'));
    await truncate(path, (await stat(path)).size - 100);
    await expect(restoreBackup(path)).rejects.toThrow('rusak');
    await writeFile(path, gzipSync('DROP TABLE users;'));
    await expect(restoreBackup(path)).rejects.toThrow('rusak');
    expect(existsSync(path)).toBe(true);
    expect(await select('SELECT 1 FROM roles LIMIT 1')).toHaveLength(1);
  });
});
