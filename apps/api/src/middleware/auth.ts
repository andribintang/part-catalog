import type { Permission as PermissionCode } from '@pkh/shared';
import type { RequestHandler } from 'express';
import type { User } from '../database/models.ts';
import { findSession, readSessionToken } from '../modules/auth/sessions.ts';
import { AppError } from './errors.ts';

declare module 'express-serve-static-core' {
  interface Request {
    user?: User;
    sessionId?: string;
  }
}

/** Wajib login. Dipakai juga oleh pengguna yang masih harus mengganti kata sandi. */
export const requireLogin: RequestHandler = async (req, _res, next) => {
  const token = readSessionToken(req);
  const session = token ? await findSession(token) : null;
  if (!session?.user) throw new AppError(401, 'UNAUTHENTICATED', 'Silakan masuk terlebih dahulu');
  req.user = session.user;
  req.sessionId = session.id;
  next();
};

/** Permission dibaca dari database di setiap permintaan, jadi perubahan role langsung berlaku. */
export const requirePermission =
  (code: PermissionCode): RequestHandler =>
  (req, _res, next) => {
    if (req.user?.mustChangePassword) {
      throw new AppError(403, 'PASSWORD_CHANGE_REQUIRED', 'Ganti kata sandi sementara Anda terlebih dahulu');
    }
    if (!req.user?.role?.permissions?.some((p) => p.code === code)) {
      throw new AppError(403, 'FORBIDDEN', 'Anda tidak memiliki akses ke fitur ini');
    }
    next();
  };
