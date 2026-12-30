import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { env } from '../config/env.ts';
import { AppError } from '../middleware/errors.ts';
import type { BrandImage } from './settings.ts';

const ROOT = join(env.STORAGE_DIR, 'images', 'branding');
const FORMATS = new Set(['jpeg', 'png', 'webp']);
const WHITE = '#ffffff';
const ICON_SIZES = [32, 180, 192, 512] as const;

const files = { logo: ['logo.webp'], icon: [...ICON_SIZES.map((s) => `${s}.png`), 'maskable.png'] };
export const logoUrl = (key: string | null) => key && `/media/branding/${key}-logo.webp`;
export const iconUrl = (key: string | null, size: (typeof ICON_SIZES)[number] | 'maskable') =>
  key ? `/media/branding/${key}-${size}.png` : size === 'maskable' ? '/icon-maskable-512.png' : size === 180 ? '/apple-touch-icon.png' : size === 32 ? '/favicon.svg' : `/icon-${size}.png`;

/** Dikodekan ulang seperti foto. SVG ditolak karena bisa memuat skrip. */
export async function storeBrandImage(name: BrandImage, input: Buffer) {
  const key = randomUUID();
  let outputs: Buffer[];
  try {
    const image = sharp(input, { limitInputPixels: 50_000_000, failOn: 'error' });
    const { format, width, height } = await image.metadata();
    if (!FORMATS.has(format ?? '')) throw new Error('format');
    if (name === 'logo') {
      outputs = [await image.resize({ width: 640, height: 144, fit: 'inside', withoutEnlargement: true }).webp({ quality: 90 }).toBuffer()];
    } else {
      if (width !== height || width < 192) {
        throw new AppError(422, 'ICON_SIZE', 'Ikon harus persegi dan minimal 192 x 192 piksel. Ukuran 512 x 512 paling tajam.');
      }
      const square = (size: number) => image.clone().resize(size, size).png().toBuffer();
      // Android memotong ikon menjadi lingkaran, jadi gambarnya diberi tepi. iPhone tidak mendukung latar transparan.
      const maskable = await image.clone().resize(410, 410).flatten({ background: WHITE }).extend({ top: 51, bottom: 51, left: 51, right: 51, background: WHITE }).png().toBuffer();
      outputs = [
        ...(await Promise.all(ICON_SIZES.map(async (s) => (s === 180 ? sharp(await square(s)).flatten({ background: WHITE }).png().toBuffer() : square(s))))),
        maskable,
      ];
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(422, 'INVALID_IMAGE', 'File harus berupa gambar JPG, PNG, atau WebP yang utuh');
  }
  await mkdir(ROOT, { recursive: true });
  await Promise.all(outputs.map((data, i) => writeFile(join(ROOT, `${key}-${files[name][i]!}`), data)));
  return key;
}

export async function removeBrandImage(name: BrandImage, key: string | null) {
  if (key) await Promise.all(files[name].map((f) => rm(join(ROOT, `${key}-${f}`), { force: true })));
}
