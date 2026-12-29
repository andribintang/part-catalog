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
