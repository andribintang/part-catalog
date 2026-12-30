import { type Options, ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { env } from '../config/env.ts';
import { AppError } from './errors.ts';

// Hitungan disimpan di memori proses: cukup untuk satu instance API.
const MINUTE = 60_000;

const limiter = (options: Partial<Options>) =>
  rateLimit({
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(new AppError(429, 'RATE_LIMITED', 'Terlalu banyak percobaan. Tunggu beberapa menit lalu coba lagi.')),
    ...options,
  });

export const createLimiters = () => ({
  api: limiter({
    windowMs: MINUTE,
    limit: env.API_RATE_LIMIT,
    // Pratinjau admin memuat banyak potongan PDF; endpoint-nya sudah wajib login.
    skip: (req) => /^\/admin\/catalogs\/\d+\/versions\/\d+\/(file\.pdf|thumbs\/)/.test(req.path),
  }),
  /** Aplikasinya tetap terbuka saat batas terlampaui, hanya tanpa keterangan dari database. */
  pages: limiter({
    windowMs: MINUTE,
    limit: env.API_RATE_LIMIT,
    handler: (_req, res, next) => {
      res.locals.limited = true;
      next();
    },
  }),
  /** Gambar pratinjau dan sitemap lebih berat untuk server. */
  preview: limiter({ windowMs: MINUTE, limit: 120 }),
  /** Tanpa login dan menulis ke database. */
  events: limiter({ windowMs: MINUTE, limit: Math.ceil(env.API_RATE_LIMIT / 5) }),
  files: limiter({ windowMs: MINUTE, limit: 3000 }),
  credentials: [
    limiter({ windowMs: 15 * MINUTE, limit: 10, skipSuccessfulRequests: true }),
    // Menahan tebakan ke satu akun dari banyak IP. Ambang lebih longgar agar
    // orang lain tidak mudah mengunci akun admin.
    limiter({
      windowMs: 15 * MINUTE,
      limit: 30,
      skipSuccessfulRequests: true,
      keyGenerator: (req) => {
        const email: unknown = req.body?.email;
        return typeof email === 'string' ? `email:${email.trim().toLowerCase()}` : ipKeyGenerator(req.ip ?? '');
      },
    }),
  ],
});
export type Limiters = ReturnType<typeof createLimiters>;
