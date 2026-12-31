import type { AdminCategory, AdminModel, AdminModelDetail } from '@pkh/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api.ts';

export const useAdminCategories = () =>
  useQuery({ queryKey: ['admin', 'categories'], queryFn: () => api.get<AdminCategory[]>('/admin/categories') });

export const useAdminModels = (query: string) =>
  useQuery({
    queryKey: ['admin', 'models', query],
    queryFn: () => api.page<AdminModel>(`/admin/models?${query}`),
    placeholderData: keepPreviousData,
  });

/** Semua model untuk pilihan filter, tanpa terpotong batas satu halaman. */
export const useAllModels = () =>
  useQuery({
    queryKey: ['admin', 'models', 'all'],
    queryFn: async () => {
      const models: AdminModel[] = [];
      for (let page = 1, last = 1; page <= last; page++) {
        const { data, meta } = await api.page<AdminModel>(`/admin/models?limit=100&page=${page}`);
        models.push(...data);
        last = meta.totalPages;
      }
      return models.sort((a, b) => a.name.localeCompare(b.name));
    },
  });

export const useAdminModel = (id: string) =>
  useQuery({ queryKey: ['admin', 'model', id], enabled: id !== '', queryFn: () => api.get<AdminModelDetail>(`/admin/models/${id}`) });

/** Setelah data motor berubah, tampilan admin maupun publik di tab ini ikut disegarkan. */
export function useRefreshMotorcycles() {
  const client = useQueryClient();
  return () =>
    Promise.all([['admin'], ['categories'], ['models'], ['model']].map((queryKey) => client.invalidateQueries({ queryKey })));
}
