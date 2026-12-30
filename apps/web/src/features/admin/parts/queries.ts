import type { AdminPart, AdminPartDetail, PartCategory, SearchSynonym } from '@pkh/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api.ts';

export const useAdminParts = (query: string) =>
  useQuery({ queryKey: ['admin', 'parts', query], queryFn: () => api.page<AdminPart>(`/admin/parts?${query}`), placeholderData: keepPreviousData });
export const useAdminPart = (id: string) => useQuery({ queryKey: ['admin', 'part', id], queryFn: () => api.get<AdminPartDetail>(`/admin/parts/${id}`) });
export const useAdminPartCategories = () =>
  useQuery({ queryKey: ['admin', 'part-categories'], queryFn: () => api.get<PartCategory[]>('/admin/part-categories') });

export const useSearchSynonyms = () => useQuery({ queryKey: ['admin', 'search-synonyms'], queryFn: () => api.get<SearchSynonym[]>('/admin/search-synonyms') });

/** Setelah part atau harga berubah, data publik di perangkat admin ikut disegarkan. */
export function useRefreshParts() {
  const client = useQueryClient();
  return () =>
    Promise.all([['admin'], ['part'], ['prices'], ['price-info'], ['part-categories'], ['config'], ['search']].map((queryKey) => client.invalidateQueries({ queryKey })));
}
