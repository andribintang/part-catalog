export const PERMISSIONS = {
  'dashboard.view': 'Melihat dashboard',
  'analytics.view': 'Melihat statistik',
  'models.view': 'Melihat model motor',
  'models.create': 'Menambah model motor',
  'models.update': 'Mengubah model motor',
  'models.delete': 'Menghapus model motor',
  'catalogs.view': 'Melihat katalog',
  'catalogs.create': 'Menambah katalog',
  'catalogs.update': 'Mengubah katalog',
  'catalogs.publish': 'Mempublikasikan katalog',
  'catalogs.delete': 'Menghapus katalog',
  'parts.view': 'Melihat data part',
  'parts.create': 'Menambah data part',
  'parts.update': 'Mengubah data part',
  'parts.delete': 'Menghapus data part',
  'prices.view': 'Melihat harga',
  'prices.update': 'Mengubah harga',
  'prices.import': 'Mengimpor harga',
  'prices.publish': 'Mempublikasikan harga',
  'users.manage': 'Mengelola pengguna',
  'logs.view': 'Melihat log aktivitas',
  'settings.manage': 'Mengelola pengaturan sistem',
} as const;

export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

const VIEW: Permission[] = [
  'dashboard.view',
  'analytics.view',
  'models.view',
  'catalogs.view',
  'parts.view',
  'prices.view',
];

export const ROLE_CODES = ['super_admin', 'catalog_admin', 'price_admin', 'editor', 'viewer'] as const;
export type RoleCode = (typeof ROLE_CODES)[number];

/**
 * Hak akses setiap role. Editor boleh mengubah katalog, tetapi pembatasan
 * "hanya draft" ditegakkan di service katalog, bukan lewat permission.
 */
export const ROLES: Record<RoleCode, { name: string; description: string; permissions: Permission[] }> = {
  super_admin: {
    name: 'Super Admin',
    description: 'Akses penuh, termasuk pengguna dan pengaturan sistem.',
    permissions: ALL_PERMISSIONS,
  },
  catalog_admin: {
    name: 'Admin Katalog',
    description: 'Mengelola model motor, katalog PDF, dan data part.',
    permissions: [
      ...VIEW,
      'models.create',
      'models.update',
      'models.delete',
      'catalogs.create',
      'catalogs.update',
      'catalogs.publish',
      'catalogs.delete',
      'parts.create',
      'parts.update',
      'parts.delete',
    ],
  },
  price_admin: {
    name: 'Admin Price List',
    description: 'Mengimpor dan mempublikasikan harga, serta mengelola data part.',
    permissions: [
      ...VIEW,
      'parts.create',
      'parts.update',
      'parts.delete',
      'prices.update',
      'prices.import',
      'prices.publish',
    ],
  },
  editor: {
    name: 'Editor',
    description: 'Melengkapi data dan draft katalog tanpa hak publikasi.',
    permissions: [...VIEW, 'models.update', 'catalogs.create', 'catalogs.update', 'parts.create', 'parts.update'],
  },
  viewer: {
    name: 'Viewer',
    description: 'Hanya melihat data di dashboard.',
    permissions: VIEW,
  },
};
