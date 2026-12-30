import { createHash, randomBytes } from 'node:crypto';
import type { CookieOptions, Request, Response } from 'express';
import { Op, type Transaction } from 'sequelize';
import { isHttps } from '../../config/env.ts';
import { Permission, Role, Session, User } from '../../database/models.ts';

const HOUR = 3_600_000;
const ABSOLUTE_MS = 7 * 24 * HOUR;
const IDLE_MS = 12 * HOUR;
const TOUCH_MS = 5 * 60_000;

// Awalan __Host- membuat browser menolak cookie yang tidak Secure atau diset dari subdomain lain.
const COOKIE = isHttps ? '__Host-pkh_sid' : 'pkh_sid';
const COOKIE_OPTIONS: CookieOptions = { httpOnly: true, secure: isHttps, sameSite: 'lax', path: '/' };

const digest = (token: string) => createHash('sha256').update(token).digest('hex');

export const readSessionToken = (req: Request): string | undefined => {
  const token: unknown = req.cookies?.[COOKIE];
  return typeof token === 'string' ? token : undefined;
};

export async function startSession(res: Response, userId: number) {
  const now = Date.now();
  await Session.destroy({
    where: { [Op.or]: [{ expiresAt: { [Op.lt]: new Date(now) } }, { lastSeenAt: { [Op.lt]: new Date(now - IDLE_MS) } }] },
  });
  const token = randomBytes(32).toString('base64url');
  await Session.create({
    id: digest(token),
    userId,
    lastSeenAt: new Date(now),
    expiresAt: new Date(now + ABSOLUTE_MS),
  });
  res.cookie(COOKIE, token, { ...COOKIE_OPTIONS, maxAge: ABSOLUTE_MS });
}

export async function findSession(token: string) {
  const now = Date.now();
  const session = await Session.findOne({
    where: {
      id: digest(token),
      expiresAt: { [Op.gt]: new Date(now) },
      lastSeenAt: { [Op.gt]: new Date(now - IDLE_MS) },
    },
    include: {
      model: User,
      as: 'user',
      required: true,
      where: { isActive: true },
      include: [{ model: Role, as: 'role', include: [{ model: Permission, as: 'permissions' }] }],
    },
  });
  if (session && now - session.lastSeenAt.getTime() > TOUCH_MS) await session.update({ lastSeenAt: new Date(now) });
  return session;
}

export async function endSession(req: Request, res: Response) {
  if (req.sessionId) await Session.destroy({ where: { id: req.sessionId } });
  res.clearCookie(COOKIE, COOKIE_OPTIONS);
}

export const revokeSessions = (userId: number, options: { except?: string; transaction?: Transaction } = {}) =>
  Session.destroy({
    where: { userId, ...(options.except && { id: { [Op.ne]: options.except } }) },
    transaction: options.transaction ?? null,
  });
