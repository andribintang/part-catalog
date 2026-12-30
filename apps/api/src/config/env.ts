import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

// Berkas ini berjalan dari src/config (tsx) maupun dist (hasil build).
const ROOT = ['../../../', '../../../../']
  .map((path) => fileURLToPath(new URL(path, import.meta.url)))
  .find((dir) => existsSync(join(dir, 'package-lock.json')));
if (!ROOT) throw new Error('Akar proyek tidak ditemukan.');

const envFile = join(ROOT, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  /** Hanya bisa dihubungi dari mesin ini; pengunjung masuk lewat reverse proxy. */
  HOST: z.string().min(1).default('127.0.0.1'),
  APP_ORIGIN: z
    .url()
    .transform((v) => new URL(v).origin)
    .default('http://localhost:5173'),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  STORAGE_DIR: z
    .string()
    .min(1)
    .default('storage')
    .transform((dir) => resolve(ROOT, dir)),
  /** Permintaan API per menit per alamat IP. Pengguna seluler sering berbagi satu IP operator. */
  API_RATE_LIMIT: z.coerce.number().int().min(60).default(600),
  UPLOAD_MAX_MB: z.coerce.number().int().min(1).max(2000).default(200),
  /** Serahkan pengiriman file ke Nginx lewat X-Accel-Redirect (lokasi internal /_storage/). */
  X_ACCEL: z.stringbool().default(false),
  /** Sepasang kunci untuk notifikasi. Kosong berarti notifikasi tidak ditawarkan. */
  VAPID_PUBLIC_KEY: z.string().default(''),
  VAPID_PRIVATE_KEY: z.string().default(''),
  DB_HOST: z.string().default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().default(3306),
  /** Wajib untuk database di server lain; sertifikat server diperiksa. */
  DB_SSL: z.stringbool().default(false),
  DB_NAME: z.string().min(1),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string(),
}).refine((v) => !v.VAPID_PUBLIC_KEY === !v.VAPID_PRIVATE_KEY, 'VAPID_PUBLIC_KEY dan VAPID_PRIVATE_KEY harus diisi keduanya');

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(`Konfigurasi .env tidak valid:\n${z.prettifyError(parsed.error)}`);
}

export const env = parsed.data;
export const isHttps = env.APP_ORIGIN.startsWith('https://');

if (env.NODE_ENV === 'production' && !isHttps && new URL(env.APP_ORIGIN).hostname !== 'localhost') {
  throw new Error('APP_ORIGIN harus memakai https:// di production.');
}
