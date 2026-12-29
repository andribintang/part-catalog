import { parseArgs } from 'node:util';
import { createUserSchema } from '@pkh/shared';
import { z } from 'zod';
import { sequelize } from '../database/connection.ts';
import { Role, User } from '../database/models.ts';
import { hashPassword, temporaryPassword } from '../services/passwords.ts';

const { values } = parseArgs({ options: { name: { type: 'string' }, email: { type: 'string' } } });
const input = createUserSchema.safeParse({ ...values, roleCode: 'super_admin' });

if (!input.success) {
  console.error('Pemakaian: npm run admin:create -- --name "Nama" --email nama@domain.com');
  console.error(z.prettifyError(input.error));
  process.exit(1);
}

try {
  const { name, email, roleCode } = input.data;
  const role = await Role.findOne({ where: { code: roleCode } });
  if (!role) throw new Error('Role belum ada. Jalankan npm run db:migrate terlebih dahulu.');
  if (await User.count({ where: { email } })) throw new Error('Email sudah terdaftar.');
  const password = temporaryPassword();
  await User.create({ name, email, roleId: role.id, passwordHash: await hashPassword(password), mustChangePassword: true });
  console.log(`Super Admin dibuat: ${email}`);
  console.log(`Kata sandi sementara (hanya tampil sekali): ${password}`);
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
} finally {
  await sequelize.close();
}
