import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Photo } from '@pkh/shared';
import sharp from 'sharp';
import { env } from '../config/env.ts';
import { AppError } from '../middleware/errors.ts';

const SIZES = { small: 480, large: 1200 } as const;
const FORMATS = new Set(['jpeg', 'png', 'webp']);
const ROOT = join(env.STORAGE_DIR, 'images');

const fileOf = (key: string, size: keyof typeof SIZES) => `${key}-${SIZES[size]}.webp`;

export const photoUrls = (key: string | null): Photo =>
  key ? { small: `/media/${fileOf(key, 'small')}`, large: `/media/${fileOf(key, 'large')}` } : null;

/**
 * Menyimpan gambar unggahan sebagai WebP. Gambar selalu dikodekan ulang, sehingga
 * metadata (misalnya lokasi GPS) dan isi berbahaya yang diselipkan ikut terbuang.
 */
export async function saveImage(folder: 'models' | 'parts', input: Buffer): Promise<string> {
  const invalid = () => new AppError(422, 'INVALID_IMAGE', 'File harus berupa gambar JPG, PNG, atau WebP yang utuh');
  const key = `${folder}/${randomUUID()}`;
  let outputs: [string, Buffer][];
  try {
    const image = sharp(input, { limitInputPixels: 50_000_000, failOn: 'error' });
    if (!FORMATS.has((await image.metadata()).format ?? '')) throw invalid();
    outputs = await Promise.all(
      (Object.keys(SIZES) as (keyof typeof SIZES)[]).map(async (size): Promise<[string, Buffer]> => [
        fileOf(key, size),
        await image
          .clone()
          .rotate()
          .resize({ width: SIZES[size], height: SIZES[size], fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 82 })
          .toBuffer(),
      ]),
    );
  } catch {
    throw invalid();
  }
  for (const [name, data] of outputs) {
    const path = join(ROOT, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data);
  }
  return key;
}

export async function removeImage(key: string | null) {
  if (!key) return;
  for (const size of Object.keys(SIZES) as (keyof typeof SIZES)[]) await rm(join(ROOT, fileOf(key, size)), { force: true });
}
