import type { RequestHandler } from 'express';
import { env } from '../config/env.ts';
import { AppError } from './errors.ts';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Proteksi CSRF: permintaan yang mengubah data harus berasal dari situs sendiri. */
export const requireSameOrigin: RequestHandler = (req, _res, next) => {
  if (!SAFE.has(req.method) && req.get('origin') !== env.APP_ORIGIN) {
    throw new AppError(403, 'BAD_ORIGIN', 'Asal permintaan tidak diizinkan');
  }
  next();
};
