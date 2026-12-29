import type { RoleCode, UserRow } from '@pkh/shared';
import type { Request } from 'express';
import { Op, type Transaction, type WhereOptions } from 'sequelize';
import type { z } from 'zod';
import type { createUserSchema, updateUserSchema, userListQuerySchema } from '@pkh/shared';
import { sequelize } from '../../database/connection.ts';
import { Role, User } from '../../database/models.ts';
import { AppError, notFound } from '../../middleware/errors.ts';
import { logActivity } from '../../services/activity.ts';
import { offsetOf, pageMeta } from '../../services/pagination.ts';
import { hashPassword, temporaryPassword } from '../../services/passwords.ts';
import { revokeSessions } from '../auth/sessions.ts';

const present = (u: User): UserRow => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: { code: u.role!.code, name: u.role!.name },
  isActive: u.isActive,
  mustChangePassword: u.mustChangePassword,
  lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
  createdAt: u.createdAt.toISOString(),
});

async function findRole(code: RoleCode, transaction: Transaction) {
  const role = await Role.findOne({ where: { code }, transaction });
  if (!role) throw new Error(`Role ${code} belum ada. Jalankan migrasi.`);
  return role;
}

/**
 * Mengunci baris role Super Admin sehingga dua perubahan bersamaan tidak bisa
 * sama-sama menghilangkan Super Admin aktif terakhir.
 */
async function lockSuperAdminRole(transaction: Transaction) {
  return (await Role.findOne({ where: { code: 'super_admin' }, transaction, lock: transaction.LOCK.UPDATE }))!;
}

async function load(id: number, transaction: Transaction) {
  const user = await User.findByPk(id, { include: [{ model: Role, as: 'role' }], transaction });
  if (!user) throw notFound('Pengguna tidak ditemukan');
  return user;
}

export async function listUsers(query: z.infer<typeof userListQuerySchema>) {
  const term = `%${query.q.replace(/[\\%_]/g, '\\$&')}%`;
  const where: WhereOptions<User> = query.q
    ? { [Op.or]: [{ name: { [Op.like]: term } }, { email: { [Op.like]: term } }] }
    : {};
  const { rows, count } = await User.findAndCountAll({
    where,
    include: [{ model: Role, as: 'role' }],
    order: [['name', 'ASC'], ['id', 'ASC']],
    ...offsetOf(query),
  });
  return { data: rows.map(present), meta: pageMeta(query, count) };
}

export async function createUser(req: Request, input: z.infer<typeof createUserSchema>) {
  const password = temporaryPassword();
  const passwordHash = await hashPassword(password);
  const user = await sequelize.transaction(async (transaction) => {
    const role = await findRole(input.roleCode, transaction);
    if (await User.count({ where: { email: input.email }, transaction })) {
      const message = 'Email sudah dipakai pengguna lain';
      throw new AppError(409, 'CONFLICT', message, { email: message });
    }
    const created = await User.create(
      { name: input.name, email: input.email, roleId: role.id, passwordHash, mustChangePassword: true },
      { transaction },
    );
    await logActivity(
      req,
      { action: 'user.created', entityType: 'user', entityId: created.id, after: input },
      transaction,
    );
    return load(created.id, transaction);
  });
  return { user: present(user), temporaryPassword: password };
}

export async function updateUser(req: Request, id: number, input: z.infer<typeof updateUserSchema>) {
  return sequelize.transaction(async (transaction) => {
    const superAdmin = await lockSuperAdminRole(transaction);
    const user = await load(id, transaction);
    const before = { name: user.name, roleCode: user.role!.code, isActive: user.isActive };
    const after = { ...before, ...input };

    const losesSuperAdmin =
      before.isActive && before.roleCode === 'super_admin' && (after.roleCode !== 'super_admin' || !after.isActive);
    if (losesSuperAdmin) {
      if (id === req.user!.id) {
        throw new AppError(409, 'SELF_LOCKOUT', 'Anda tidak bisa mencabut akses Super Admin milik sendiri');
      }
      const active = await User.count({ where: { roleId: superAdmin.id, isActive: true }, transaction });
      if (active <= 1) throw new AppError(409, 'LAST_SUPER_ADMIN', 'Harus ada minimal satu Super Admin aktif');
    }

    const role = await findRole(after.roleCode, transaction);
    await user.update({ name: after.name, roleId: role.id, isActive: after.isActive }, { transaction });
    if (!after.isActive) await revokeSessions(id, { transaction });
    await logActivity(req, { action: 'user.updated', entityType: 'user', entityId: id, before, after }, transaction);
    return present(await load(id, transaction));
  });
}

export async function resetPassword(req: Request, id: number) {
  if (id === req.user!.id) {
    throw new AppError(409, 'USE_CHANGE_PASSWORD', 'Gunakan menu Ganti Kata Sandi untuk akun sendiri');
  }
  const password = temporaryPassword();
  const passwordHash = await hashPassword(password);
  await sequelize.transaction(async (transaction) => {
    const user = await load(id, transaction);
    await user.update({ passwordHash, mustChangePassword: true }, { transaction });
    await revokeSessions(id, { transaction });
    await logActivity(req, { action: 'user.password_reset', entityType: 'user', entityId: id }, transaction);
  });
  return { temporaryPassword: password };
}
