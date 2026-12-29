import { type CurrentUser, type Permission as PermissionCode, changePasswordSchema, loginSchema } from '@pkh/shared';
import { Router } from 'express';
import { sequelize } from '../../database/connection.ts';
import { Permission, Role, User } from '../../database/models.ts';
import { requireLogin } from '../../middleware/auth.ts';
import { AppError } from '../../middleware/errors.ts';
import type { Limiters } from '../../middleware/rate-limits.ts';
import { logActivity } from '../../services/activity.ts';
import { hashPassword, verifyPassword } from '../../services/passwords.ts';
import { endSession, revokeSessions, startSession } from './sessions.ts';

const present = (user: User): CurrentUser => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: { code: user.role!.code, name: user.role!.name },
  permissions: (user.role!.permissions ?? []).map((p) => p.code as PermissionCode),
  mustChangePassword: user.mustChangePassword,
});

export function authRoutes(limiters: Limiters) {
  const router = Router();

  router.post('/login', ...limiters.credentials, async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const user = await User.findOne({
      where: { email },
      include: [{ model: Role, as: 'role', include: [{ model: Permission, as: 'permissions' }] }],
    });
    const valid = await verifyPassword(user?.passwordHash, password);
    if (!user || !valid || !user.isActive) {
      if (user) await logActivity(req, { action: 'auth.login_failed' }, undefined, user.id);
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Email atau kata sandi salah');
    }
    await user.update({ lastLoginAt: new Date() });
    await startSession(res, user.id);
    await logActivity(req, { action: 'auth.login' }, undefined, user.id);
    res.json({ data: present(user) });
  });

  router.get('/me', requireLogin, (req, res) => {
    res.json({ data: present(req.user!) });
  });

  router.post('/logout', requireLogin, async (req, res) => {
    await endSession(req, res);
    await logActivity(req, { action: 'auth.logout' });
    res.status(204).end();
  });

  router.post('/change-password', requireLogin, ...limiters.credentials, async (req, res) => {
    const input = changePasswordSchema.parse(req.body);
    const user = req.user!;
    if (!(await verifyPassword(user.passwordHash, input.currentPassword))) {
      const message = 'Kata sandi saat ini salah';
      throw new AppError(422, 'VALIDATION', message, { currentPassword: message });
    }
    const passwordHash = await hashPassword(input.newPassword);
    await sequelize.transaction(async (transaction) => {
      await user.update({ passwordHash, mustChangePassword: false }, { transaction });
      await revokeSessions(user.id, { except: req.sessionId!, transaction });
      await logActivity(req, { action: 'auth.password_changed' }, transaction);
    });
    res.json({ data: present(user) });
  });

  return router;
}
