import type { Permission, RoleCode } from './permissions.ts';

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiErrorBody {
  error: { code: string; message: string; fields?: Record<string, string> };
}

export interface CurrentUser {
  id: number;
  name: string;
  email: string;
  role: { code: RoleCode; name: string };
  permissions: Permission[];
  mustChangePassword: boolean;
}

export interface UserRow {
  id: number;
  name: string;
  email: string;
  role: { code: RoleCode; name: string };
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface ActivityRow {
  id: number;
  action: string;
  entityType: string | null;
  entityId: number | null;
  userName: string | null;
  createdAt: string;
}

export interface Overview {
  models: number;
  variants: number;
  catalogs: number;
  parts: number;
  prices: number;
  users: number;
}

export interface PublicConfig {
  appName: string;
  version: string;
  lastCatalogUpdate: string | null;
  lastPriceUpdate: string | null;
}

export interface CategoryRow {
  id: number;
  name: string;
  slug: string;
  modelCount: number;
}

/** URL foto dalam dua ukuran, atau null bila belum ada foto. */
export type Photo = { small: string; large: string } | null;

export interface AdminCategory {
  id: number;
  name: string;
  slug: string;
  sortOrder: number;
  isActive: boolean;
  modelCount: number;
}

export interface ModelSummary {
  id: number;
  name: string;
  slug: string;
  modelCode: string | null;
  engineCc: number | null;
  yearStart: number | null;
  yearEnd: number | null;
  photo: Photo;
  category: { id: number; name: string; slug: string };
  variantCount: number;
  catalogCount: number;
}

export interface Variant {
  id: number;
  name: string;
  variantCode: string | null;
  yearStart: number | null;
  yearEnd: number | null;
  isActive: boolean;
}

export type AdminModel = ModelSummary & { isActive: boolean };
export type AdminModelDetail = AdminModel & { variants: Variant[] };
export type ModelDetail = ModelSummary & { variants: Variant[]; catalogs: CatalogSummary[] };

export type TextStatus = 'native' | 'ocr' | 'none';

export interface CatalogSummary {
  id: number;
  title: string;
  slug: string;
  periodStart: number | null;
  periodEnd: number | null;
  publishedAt: string | null;
  pageCount: number | null;
  fileSize: number | null;
  coverUrl: string | null;
  model: { id: number; name: string; slug: string };
  variants: { id: number; name: string }[];
}

/** Semua yang diperlukan PDF Viewer untuk membuka satu file. */
export interface ViewerDocument {
  title: string;
  fileUrl: string;
  /** Alamat thumbnail; `{page}` diganti nomor halaman. */
  thumbUrl: string;
  /** Alamat API pencarian teks, tanpa prefix /api/v1. */
  searchPath: string;
  pageCount: number;
  fileSize: number;
  textStatus: TextStatus;
  downloadUrl: string | null;
}

export type CatalogDetail = CatalogSummary & { document: ViewerDocument };

export interface CatalogVersion {
  id: number;
  versionLabel: string;
  originalName: string;
  fileSize: number;
  pageCount: number | null;
  textStatus: TextStatus | null;
  processStatus: 'pending' | 'processing' | 'ready' | 'failed';
  processError: string | null;
  isCurrent: boolean;
  createdAt: string;
}

export type AdminCatalog = CatalogSummary & {
  status: 'draft' | 'published' | 'archived';
  versionLabel: string | null;
  processStatus: CatalogVersion['processStatus'] | null;
};
export type AdminCatalogDetail = AdminCatalog & {
  allowDownload: boolean;
  versions: CatalogVersion[];
  ocrAvailable: boolean;
  uploadMaxMb: number;
};

export interface PageHit {
  page: number;
  snippet: string;
}
