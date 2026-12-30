import type { Request, RequestHandler } from 'express';
import { findSession, readSessionToken } from '../modules/auth/sessions.ts';
import { loadSettings } from '../services/settings.ts';
import { AppError } from './errors.ts';

export const MAINTENANCE_MESSAGE = 'Aplikasi sedang dalam perbaikan. Silakan coba lagi beberapa saat lagi.';

export async function isStaff(req: Request) {
  const token = readSessionToken(req);
  return !!token && (await findSession(token)) !== null;
}

/** Menutup API publik selama perbaikan, kecuali untuk pengelola yang sedang masuk. */
export const maintenanceGate: RequestHandler = async (req, res, next) => {
  if (/^\/(admin|auth|config)(\/|$)/.test(req.path)) return next();
  const { maintenance, maintenanceMessage } = await loadSettings();
  if (!maintenance || (await isStaff(req))) return next();
  res.set('Retry-After', '600');
  throw new AppError(503, 'MAINTENANCE', maintenanceMessage || MAINTENANCE_MESSAGE);
};
