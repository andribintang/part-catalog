import type { ApiErrorBody } from '@pkh/shared';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { MulterError } from 'multer';
import { ForeignKeyConstraintError, UniqueConstraintError } from 'sequelize';
import { ZodError } from 'zod';
import { logger } from '../config/logger.ts';

export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export const notFound = (message = 'Data tidak ditemukan') => new AppError(404, 'NOT_FOUND', message);

export const apiNotFound: RequestHandler = () => {
  throw notFound('Alamat API tidak ditemukan');
};

function toAppError(err: unknown): AppError | null {
  if (err instanceof AppError) return err;
  if (err instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of err.issues) fields[issue.path.join('.') || '_'] ??= issue.message;
    return new AppError(422, 'VALIDATION', Object.values(fields)[0] ?? 'Data tidak valid', fields);
  }
  if (err instanceof UniqueConstraintError) return new AppError(409, 'CONFLICT', 'Data yang sama sudah ada');
  if (err instanceof ForeignKeyConstraintError) {
    return new AppError(409, 'IN_USE', 'Data masih dipakai oleh data lain, jadi tidak bisa dihapus. Nonaktifkan saja.');
  }
  if (err instanceof MulterError) {
    return err.code === 'LIMIT_FILE_SIZE'
      ? new AppError(413, 'FILE_TOO_LARGE', 'Ukuran file melebihi batas')
      : new AppError(400, 'BAD_UPLOAD', 'File tidak dapat diterima');
  }
  // Galat dari parser body Express (JSON rusak, terlalu besar) membawa status 4xx.
  const status = (err as { status?: unknown } | null)?.status;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return new AppError(status, 'BAD_REQUEST', 'Permintaan tidak dapat dibaca');
  }
  return null;
}

export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  const known = toAppError(err);
  if (!known) logger.error({ err, method: req.method, path: req.path }, 'Galat tak terduga');
  const e = known ?? new AppError(500, 'INTERNAL', 'Terjadi gangguan pada server. Coba lagi nanti.');
  const body: ApiErrorBody = { error: { code: e.code, message: e.message, ...(e.fields && { fields: e.fields }) } };
  res.status(e.status).json(body);
};
