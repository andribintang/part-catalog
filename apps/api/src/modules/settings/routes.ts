import { type AdminSettings, type BackupStatus, PHOTO_MAX_MB, settingsPatchSchema } from '@pkh/shared';
import { type Request, Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { env } from '../../config/env.ts';
import { sequelize } from '../../database/connection.ts';
import { enqueue } from '../../jobs/queue.ts';
import { requirePermission } from '../../middleware/auth.ts';
import { AppError, notFound } from '../../middleware/errors.ts';
import { logActivity } from '../../services/activity.ts';
import { BACKUP_DIR, BACKUP_NAME, listBackups } from '../../services/backups.ts';
import { iconUrl, logoUrl, removeBrandImage, storeBrandImage } from '../../services/branding.ts';
import { execute, select } from '../../services/db.ts';
import { type BrandImage, loadSettings, saveBrandImage, saveSettings } from '../../services/settings.ts';
import { pushConfigured } from '../push/config.ts';

async function adminSettings(): Promise<AdminSettings> {
  const { images, ...settings } = await loadSettings();
  return {
    ...settings,
    logo: logoUrl(images.logo),
    icon: images.icon && iconUrl(images.icon, 192),
    serverUploadMaxMb: env.UPLOAD_MAX_MB,
    pushConfigured: pushConfigured(),
  };
}

async function updateSettings(req: Request) {
  const input = settingsPatchSchema.parse(req.body);
  if (input.uploadMaxMb && input.uploadMaxMb > env.UPLOAD_MAX_MB) {
    const message = `Batas server ini ${env.UPLOAD_MAX_MB} MB`;
    throw new AppError(422, 'VALIDATION', message, { uploadMaxMb: message });
  }
  await sequelize.transaction(async (transaction) => {
    const old = await loadSettings(transaction);
    const keys = (Object.keys(input) as (keyof typeof input)[]).filter((k) => input[k] !== old[k]);
    if (!keys.length) return;
    const pick = (from: object) => Object.fromEntries(keys.map((k) => [k, (from as Record<string, unknown>)[k]]));
    await saveSettings(pick(input), transaction);
    const action = keys.includes('maintenance') ? (input.maintenance ? 'settings.maintenance_on' : 'settings.maintenance_off') : 'settings.updated';
    await logActivity(req, { action, before: pick(old), after: pick(input) }, transaction);
  });
}

async function changeImage(req: Request, name: BrandImage, input: Buffer | null) {
  const key = input && (await storeBrandImage(name, input));
  const old = await sequelize.transaction(async (transaction) => {
    const { images } = await loadSettings(transaction);
    await saveBrandImage(name, key, transaction);
    await logActivity(req, { action: `settings.${name}_${key ? 'updated' : 'removed'}` }, transaction);
    return images[name];
  });
  await removeBrandImage(name, old);
}

const OVERDUE_MS = 2 * 86_400_000;

async function backupStatus(): Promise<BackupStatus> {
  const [files, [job], { backupDaily }] = await Promise.all([
    listBackups(),
    select<{ status: string; error: string | null }>("SELECT status, last_error AS error FROM jobs WHERE type = 'backup.run' ORDER BY id DESC LIMIT 1"),
    loadSettings(),
  ]);
  const last = files[0] ? Date.parse(files[0].createdAt) : 0;
  return {
    files,
    running: job?.status === 'queued' || job?.status === 'running',
    error: job && job.status !== 'done' ? job.error : null,
    overdue: backupDaily && env.NODE_ENV === 'production' && Date.now() - last > OVERDUE_MS,
  };
}

const imageParam = z.object({ name: z.enum(['logo', 'icon']) });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: PHOTO_MAX_MB * 1024 * 1024, files: 1, fields: 0 } }).single('photo');

export const settingsRoutes = Router()
  .use(['/settings', '/backups'], requirePermission('settings.manage'))
  .get('/settings', async (_req, res) => {
    res.json({ data: await adminSettings() });
  })
  .patch('/settings', async (req, res) => {
    await updateSettings(req);
    res.json({ data: await adminSettings() });
  })
  .post('/settings/images/:name', upload, async (req, res) => {
    const { name } = imageParam.parse(req.params);
    if (!req.file) throw new AppError(422, 'VALIDATION', 'Pilih gambar terlebih dahulu');
    await changeImage(req, name, req.file.buffer);
    res.json({ data: await adminSettings() });
  })
  .delete('/settings/images/:name', async (req, res) => {
    await changeImage(req, imageParam.parse(req.params).name, null);
    res.status(204).end();
  })
  .get('/backups', async (_req, res) => {
    res.json({ data: await backupStatus() });
  })
  .post('/backups', async (req, res) => {
    // Permintaan berulang tidak menumpuk tugas; yang sedang menunggu percobaan ulang langsung dijalankan.
    await execute("UPDATE jobs SET run_after = NOW(3) WHERE type = 'backup.run' AND status = 'queued'");
    if (!(await backupStatus()).running) {
      await enqueue('backup.run', { kind: 'manual' });
      await logActivity(req, { action: 'backup.requested' });
    }
    res.status(202).json({ data: await backupStatus() });
  })
  .get('/backups/:name', async (req, res) => {
    const { name } = z.object({ name: z.string().regex(BACKUP_NAME) }).parse(req.params);
    if (!(await listBackups()).some((f) => f.name === name)) throw notFound('File backup tidak ditemukan');
    // Isinya mencakup data akun, jadi setiap unduhan dicatat.
    await logActivity(req, { action: 'backup.downloaded', after: { name } });
    // Tidak lewat Nginx: folder backup sengaja hanya bisa dibaca aplikasi.
    res.set({ 'Content-Type': 'application/gzip', 'Content-Disposition': `attachment; filename="${name}"` });
    res.sendFile(name, { root: BACKUP_DIR, cacheControl: false });
  });
