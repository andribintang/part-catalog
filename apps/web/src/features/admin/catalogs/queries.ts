import type { AdminCatalog, AdminCatalogDetail, AdminModel } from '@pkh/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api.ts';

export const useAdminCatalogs = (query: string) =>
  useQuery({
    queryKey: ['admin', 'catalogs', query],
    queryFn: () => api.page<AdminCatalog>(`/admin/catalogs?${query}`),
    placeholderData: keepPreviousData,
  });

export const useAdminCatalog = (id: string) =>
  useQuery({
    queryKey: ['admin', 'catalog', id],
    queryFn: () => api.get<AdminCatalogDetail>(`/admin/catalogs/${id}`),
    // Memantau kemajuan worker hanya selama masih ada versi yang diproses.
    refetchInterval: (q) => (q.state.data?.versions.some((v) => ['pending', 'processing'].includes(v.processStatus) || (v.processStatus === 'ready' && v.refsTotal === null)) ? 2000 : false),
  });

export const useModelOptions = (q: string) =>
  useQuery({
    queryKey: ['admin', 'models', 'options', q],
    queryFn: () => api.page<AdminModel>(`/admin/models?${new URLSearchParams({ q, limit: '100' })}`),
    placeholderData: keepPreviousData,
  });

export function useRefreshCatalogs() {
  const client = useQueryClient();
  return () => Promise.all([['admin'], ['catalogs'], ['catalog'], ['model'], ['models'], ['config']].map((queryKey) => client.invalidateQueries({ queryKey })));
}
