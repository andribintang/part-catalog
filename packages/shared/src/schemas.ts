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

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Maksimal ${max} karakter`)
    .nullish()
    .transform((v) => v || null);
const year = z.int('Tahun harus berupa angka').min(1950, 'Tahun minimal 1950').max(2100, 'Tahun maksimal 2100');
const years = { yearStart: year.nullable().default(null), yearEnd: year.nullable().default(null) };

function checkYears(v: { yearStart: number | null; yearEnd: number | null }, ctx: z.RefinementCtx) {
  if (v.yearEnd === null) return;
  if (v.yearStart === null) {
    ctx.addIssue({ code: 'custom', path: ['yearStart'], message: 'Isi tahun mulai terlebih dahulu' });
  } else if (v.yearEnd < v.yearStart) {
    ctx.addIssue({ code: 'custom', path: ['yearEnd'], message: 'Tahun akhir tidak boleh sebelum tahun mulai' });
  }
}

export const categorySchema = z.object({
  name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(80, 'Nama maksimal 80 karakter'),
  sortOrder: z.int('Urutan harus berupa angka').min(0, 'Urutan minimal 0').max(999, 'Urutan maksimal 999').default(0),
  isActive: z.boolean().default(true),
});

export const modelSchema = z
  .object({
    categoryId: z.int('Pilih kategori').positive('Pilih kategori'),
    name,
    modelCode: optionalText(40),
    engineCc: z
      .number('Kapasitas mesin harus berupa angka')
      .min(1, 'Kapasitas mesin minimal 1 cc')
      .max(9999, 'Kapasitas mesin maksimal 9999 cc')
      .multipleOf(0.1, 'Maksimal satu angka di belakang koma')
      .nullable()
      .default(null),
    ...years,
    isActive: z.boolean().default(true),
  })
  .superRefine(checkYears);

export const variantSchema = z
  .object({ name, variantCode: optionalText(40), ...years, isActive: z.boolean().default(true) })
  .superRefine(checkYears);

const slugText = z.string().trim().max(210);

export const adminModelQuerySchema = pageQuerySchema.extend({
  q: z.string().trim().max(100).default(''),
  category: z.coerce.number().int().positive().optional(),
  status: z.enum(['active', 'inactive']).optional(),
});
export const publicModelQuerySchema = pageQuerySchema.extend({
  q: z.string().trim().max(100).default(''),
  category: slugText.optional(),
  year: z.coerce.number().int().min(1950).max(2100).optional(),
  sort: z.enum(['name', 'newest']).default('name'),
});
export const slugParamSchema = z.object({ slug: slugText });

export const PHOTO_MAX_MB = 5;

export const catalogSchema = z
  .object({
    modelId: z.int('Pilih model motor').positive('Pilih model motor'),
    title: z.string().trim().min(3, 'Judul minimal 3 karakter').max(190, 'Judul maksimal 190 karakter'),
    periodStart: year.nullable().default(null),
    periodEnd: year.nullable().default(null),
    allowDownload: z.boolean().default(true),
    variantIds: z.array(z.int().positive()).max(200).default([]),
  })
  .superRefine((v, ctx) => {
    if (v.periodEnd === null) return;
    if (v.periodStart === null) {
      ctx.addIssue({ code: 'custom', path: ['periodStart'], message: 'Isi tahun awal terlebih dahulu' });
    } else if (v.periodEnd < v.periodStart) {
      ctx.addIssue({ code: 'custom', path: ['periodEnd'], message: 'Tahun akhir tidak boleh sebelum tahun awal' });
    }
  });

export const versionLabelSchema = z.object({
  versionLabel: z.string('Label versi wajib diisi').trim().min(1, 'Label versi wajib diisi').max(40, 'Maksimal 40 karakter'),
});

export const adminCatalogQuerySchema = pageQuerySchema.extend({
  q: z.string().trim().max(100).default(''),
  model: z.coerce.number().int().positive().optional(),
  status: z.enum(['draft', 'published']).optional(),
});
export const publicCatalogQuerySchema = pageQuerySchema;
export const pageSearchSchema = z.object({ q: z.string().trim().min(2, 'Ketik minimal 2 karakter').max(100) });
