import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { Response } from 'express';
import { env } from '../config/env.ts';
import { notFound } from '../middleware/errors.ts';

export const UPLOAD_TMP = join(env.STORAGE_DIR, 'tmp');

/** Susunan file satu versi: storage/catalogs/{catalogId}/{publicId}/... */
export const versionFolder = (catalogId: number, publicId: string) => `catalogs/${catalogId}/${publicId}`;
export const pathsOf = (folder: string) => {
  const root = join(env.STORAGE_DIR, folder);
  return {
    root,
    source: join(root, 'source.pdf'),
    document: join(root, 'document.pdf'),
    thumbs: join(root, 'thumbs'),
    work: join(root, 'work'),
  };
};

export async function looksLikePdf(path: string) {
  const file = await open(path);
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(1024), 0, 1024, 0);
    return buffer.subarray(0, bytesRead).includes('%PDF-');
  } finally {
    await file.close();
  }
}

export async function sha256Of(path: string) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

export async function storeSource(tmpPath: string, folder: string) {
  const paths = pathsOf(folder);
  await mkdir(paths.root, { recursive: true });
  await rename(tmpPath, paths.source);
}

export const removeFolder = (folder: string) => rm(join(env.STORAGE_DIR, folder), { recursive: true, force: true });

/** Izin akses harus sudah diperiksa sebelum memanggil ini. */
export function sendStored(res: Response, relativePath: string, headers: Record<string, string>) {
  res.set(headers);
  if (env.X_ACCEL) {
    res.set('X-Accel-Redirect', `/_storage/${relativePath}`).end();
    return;
  }
  res.sendFile(relativePath, { root: env.STORAGE_DIR, cacheControl: false, dotfiles: 'deny' }, (error) => {
    if (!error || res.headersSent) return;
    for (const name of Object.keys(headers)) res.removeHeader(name);
    const { status, code, message } = notFound('File tidak ditemukan');
    res.status(status).json({ error: { code, message } });
  });
}
