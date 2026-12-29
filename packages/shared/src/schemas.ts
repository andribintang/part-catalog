import { z } from 'zod';
import { ROLE_CODES } from './permissions.ts';

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(190, 'Email terlalu panjang')
  .pipe(z.email('Format email tidak valid'));
const name = z.string().trim().min(2, 'Nama minimal 2 karakter').max(120, 'Nama maksimal 120 karakter');

export const PASSWORD_MIN = 10;

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Kata sandi wajib diisi').max(200),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Kata sandi saat ini wajib diisi').max(200),
    newPassword: z
      .string()
      .min(PASSWORD_MIN, `Kata sandi baru minimal ${PASSWORD_MIN} karakter`)
      .max(200, 'Kata sandi baru maksimal 200 karakter'),
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    path: ['newPassword'],
    message: 'Kata sandi baru harus berbeda dari yang lama',
  });

const roleCode = z.enum(ROLE_CODES, 'Role tidak valid');

export const createUserSchema = z.object({ name, email, roleCode });
export const updateUserSchema = z
  .object({ name, roleCode, isActive: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Tidak ada perubahan yang dikirim');

export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export const userListQuerySchema = pageQuerySchema.extend({ q: z.string().trim().max(100).default('') });
export const idParamSchema = z.object({ id: z.coerce.number().int().positive() });
