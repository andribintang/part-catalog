import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

// Dari src/config maupun dist, akar repo ditemukan lewat berkas .env terdekat.
for (const path of ['../../../.env', '../../../../.env']) {
  const file = fileURLToPath(new URL(path, import.meta.url));
  if (existsSync(file)) {
    process.loadEnvFile(file);
    break;
  }
}

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  APP_ORIGIN: z
    .url()
    .transform((v) => new URL(v).origin)
    .default('http://localhost:5173'),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  DB_HOST: z.string().default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().default(3306),
  DB_NAME: z.string().min(1),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(`Konfigurasi .env tidak valid:\n${z.prettifyError(parsed.error)}`);
}

export const env = parsed.data;
export const isHttps = env.APP_ORIGIN.startsWith('https://');

if (env.NODE_ENV === 'production' && !isHttps && new URL(env.APP_ORIGIN).hostname !== 'localhost') {
  throw new Error('APP_ORIGIN harus memakai https:// di production.');
}
