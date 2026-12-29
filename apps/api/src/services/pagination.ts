import type { PageMeta } from '@pkh/shared';

export const offsetOf = ({ page, limit }: { page: number; limit: number }) => ({ limit, offset: (page - 1) * limit });

export const pageMeta = ({ page, limit }: { page: number; limit: number }, total: number): PageMeta => ({
  page,
  limit,
  total,
  totalPages: Math.max(1, Math.ceil(total / limit)),
});
