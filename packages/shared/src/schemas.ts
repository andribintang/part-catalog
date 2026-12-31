import { z } from 'zod';
import { isPartNumber, normalizePartNumber } from './part-number.ts';
import { ROLE_CODES } from './permissions.ts';
import { wordsOf } from './search-words.ts';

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

const catalogMotor = {
  modelId: z.int('Pilih model motor').positive('Pilih model motor'),
  variantIds: z.array(z.int().positive()).max(200).default([]),
};
export const catalogSchema = z
  .object({
    ...catalogMotor,
    title: z.string().trim().min(3, 'Judul minimal 3 karakter').max(190, 'Judul maksimal 190 karakter'),
    periodStart: year.nullable().default(null),
    periodEnd: year.nullable().default(null),
    allowDownload: z.boolean().default(true),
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

export const partsFromPageSchema = z.object({
  partsFromPage: z.coerce.number('Isi nomor halaman').int('Isi nomor halaman').min(1, 'Minimal halaman 1'),
});

export const adminCatalogQuerySchema = pageQuerySchema.extend({
  q: z.string().trim().max(100).default(''),
  model: z.coerce.number().int().positive().optional(),
  variant: z.coerce.number().int().positive().optional(),
  status: z.enum(['draft', 'published']).optional(),
  sort: z.enum(['newest', 'oldest', 'title', '-title', 'views', '-views']).default('newest'),
});
const bulkIds = z.array(z.int().positive()).min(1, 'Pilih minimal satu katalog').max(100, 'Maksimal 100 katalog sekaligus');
export const catalogBulkSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('publish'), ids: bulkIds }),
  z.object({ action: z.literal('unpublish'), ids: bulkIds }),
  z.object({ action: z.literal('assign'), ids: bulkIds, ...catalogMotor }),
]);
export type CatalogBulk = z.input<typeof catalogBulkSchema>;
export const publicCatalogQuerySchema = pageQuerySchema;
export const searchQuerySchema = pageQuerySchema.extend({ q: z.string().trim().min(2, 'Ketik minimal 2 karakter').max(100) });
export const pageSearchSchema = z.object({ q: z.string().trim().min(2, 'Ketik minimal 2 karakter').max(100) });

export const searchSynonymSchema = z.object({
  term: z
    .string('Istilah wajib diisi')
    .max(60, 'Maksimal 60 karakter')
    .transform((v) => wordsOf(v).join(' '))
    .refine((v) => v.length >= 2, 'Istilah minimal 2 huruf')
    .refine((v) => v.split(' ').length <= 4, 'Maksimal 4 kata'),
  matches: z
    .string('Padanan wajib diisi')
    .max(400, 'Maksimal 400 karakter')
    .transform((v) => [...new Set(v.split(',').map((m) => wordsOf(m).join(' ')).filter(Boolean))])
    .refine((v) => v.length > 0, 'Isi minimal satu padanan')
    .refine((v) => v.length <= 10, 'Maksimal 10 padanan'),
});

const partNumber = z
  .string('Part Number wajib diisi')
  .trim()
  .toUpperCase()
  .max(40, 'Part Number maksimal 40 karakter')
  .refine((v) => isPartNumber(normalizePartNumber(v)), 'Part Number berisi minimal 4 huruf atau angka; pemisahnya hanya spasi atau tanda hubung');
const partName = z.string('Nama part wajib diisi').trim().min(2, 'Nama minimal 2 karakter').max(190, 'Nama maksimal 190 karakter');
export const HET_MAX = 1_000_000_000;
const het = z.int('Harga harus berupa angka bulat').min(1, 'Harga harus lebih dari 0').max(HET_MAX, 'Harga terlalu besar');

export const partSchema = z.object({
  partNumber,
  name: partName,
  categoryId: z.int().positive().nullable().default(null),
  /** Part Number pengganti, bila part ini sudah digantikan. */
  supersededBy: z.preprocess((v) => (v === '' ? null : v), partNumber.nullable().default(null)),
  isActive: z.boolean().default(true),
});
export const partCategorySchema = categorySchema.pick({ name: true, sortOrder: true });
export const compatibilitySchema = z.object({ variantIds: z.array(z.int().positive()).max(1000) });
export const adminPartQuerySchema = pageQuerySchema.extend({
  q: z.string().trim().max(100).default(''),
  category: z.coerce.number().int().positive().optional(),
  status: z.enum(['active', 'inactive', 'no-price', 'discontinued']).optional(),
  model: z.coerce.number().int().positive().optional(),
  hideDiscontinued: z.literal('1').optional(),
  sort: z.enum(['name', '-name', 'number', '-number', 'het', '-het']).default('name'),
});

const period = z.string('Periode wajib diisi').regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Pilih bulan dan tahun');
export const publicPriceQuerySchema = pageQuerySchema.extend({
  q: z.string().trim().max(100).default(''),
  category: slugText.optional(),
  /** Slug katalog; hanya part motor itu yang ditampilkan. */
  catalog: slugText.optional(),
  hideDiscontinued: z.literal('1').optional(),
  period: period.optional(),
  sort: z.enum(['name', '-name', 'het', '-het']).default('name'),
});
export const partNumberParamSchema = z.object({ partNumber: z.string().max(80).transform(normalizePartNumber) });

export const priceListSchema = z.object({
  name: z.string().trim().min(3, 'Nama minimal 3 karakter').max(120, 'Nama maksimal 120 karakter'),
  period,
  effectiveFrom: z.iso.date('Tanggal berlaku tidak valid'),
  /** full: file berisi seluruh part. partial: hanya part yang berubah. */
  scope: z.enum(['full', 'partial']).default('full'),
});
export const priceItemSchema = z.object({
  partNumber,
  /** Wajib hanya bila Part Number belum terdaftar. */
  name: z.preprocess((v) => (v === '' ? null : v), partName.nullable().default(null)),
  het,
});
export const COMPARISON_KINDS = ['up', 'down', 'same', 'new', 'missing'] as const;
export const comparisonQuerySchema = pageQuerySchema.extend({
  q: z.string().trim().max(100).default(''),
  kind: z.enum([...COMPARISON_KINDS, 'large']).optional(),
});
/** Perubahan harga sebesar ini (persen) disorot karena mungkin salah ketik. */
export const LARGE_CHANGE_PERCENT = 30;

const column = z.int().min(0).max(200);
export const importMappingSchema = z.object({
  partNumber: column,
  het: column,
  name: column.nullable().default(null),
  category: column.nullable().default(null),
  status: column.nullable().default(null),
});
export const importRowsQuerySchema = pageQuerySchema.extend({ status: z.enum(['valid', 'warning', 'error', 'skipped']).optional() });
export const importCommitSchema = z.object({ skipErrors: z.boolean().default(false), replace: z.boolean().default(false) });
export const priceSettingsSchema = z.object({ allowExport: z.boolean() });
export const IMPORT_MAX_MB = 20;

/** Catatan pemakaian tanpa data pribadi: tidak ada ID perangkat, akun, atau alamat IP. */
export const usageEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('visit') }),
  z.object({ type: z.literal('catalog'), slug: slugText }),
  z.object({ type: z.literal('search'), q: z.string().trim().min(2).max(100), found: z.boolean() }),
]);
export type UsageEvent = z.input<typeof usageEventSchema>;
export const ANALYTICS_DAYS = [7, 30, 90] as const;
export const analyticsQuerySchema = z.object({ days: z.coerce.number().pipe(z.literal(ANALYTICS_DAYS)).default(30) });

// Server mengirim permintaan ke alamat ini, jadi hanya layanan push milik browser yang diterima.
const PUSH_HOSTS = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*(push\.apple\.com|notify\.windows\.com))$/;
export const pushEndpointSchema = z.object({
  endpoint: z
    .url({ protocol: /^https$/ })
    .max(1000)
    .refine((v) => {
      const { hostname, port, username, password } = new URL(v);
      return PUSH_HOSTS.test(hostname) && !port && !username && !password;
    }, 'Layanan notifikasi browser ini tidak didukung'),
});
export const pushSubscriptionSchema = pushEndpointSchema.extend({
  keys: z.object({ p256dh: z.base64url().length(87), auth: z.base64url().length(22) }),
});

const line = (max: number, label: string) => z.string().trim().max(max, `${label} maksimal ${max} karakter`);
export const DEFAULT_APP_NAME = 'PART KATALOG HONDA';
/** Semua pengaturan yang bisa diubah dari dashboard. Nilai bawaan dipakai sampai admin mengubahnya. */
export const settingsSchema = z.object({
  appName: line(60, 'Nama').min(3, 'Nama minimal 3 karakter').default(DEFAULT_APP_NAME),
  /** Teks di bawah ikon pada layar utama HP. */
  shortName: line(15, 'Nama pendek').min(2, 'Nama pendek minimal 2 karakter').default('Part Katalog'),
  description: line(200, 'Deskripsi').min(10, 'Deskripsi minimal 10 karakter').default('Katalog spare part dan Harga Eceran Tertinggi (HET) sepeda motor Honda di Indonesia.'),
  companyName: line(100, 'Nama').default(''),
  companyAddress: line(300, 'Alamat').default(''),
  companyPhone: line(30, 'Nomor telepon').regex(/^[+\d\s()-]*$/, 'Nomor telepon hanya boleh berisi angka').default(''),
  companyEmail: z.union([z.literal(''), z.string().trim().pipe(z.email('Email tidak valid').max(190))]).default(''),
  searchIndexing: z.boolean().default(true),
  /** Null berarti mengikuti batas server. */
  uploadMaxMb: z.int('Isi dengan angka bulat').min(1, 'Minimal 1 MB').nullable().default(null),
  notifyCatalogs: z.boolean().default(true),
  notifyPrices: z.boolean().default(true),
  backupDaily: z.boolean().default(true),
  maintenance: z.boolean().default(false),
  maintenanceMessage: line(300, 'Pesan').default(''),
});
export type Settings = z.output<typeof settingsSchema>;
/** Tanpa nilai bawaan, supaya isian yang tidak dikirim tidak ikut berubah. */
export const settingsPatchSchema = z
  .strictObject(Object.fromEntries(Object.entries(settingsSchema.shape).map(([key, field]) => [key, field.unwrap().optional()])))
  .transform((v) => v as Partial<Settings>);
