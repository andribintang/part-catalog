import type { CatalogDetail, CatalogSummary, CategoryRow, ModelDetail, ModelSummary, PartCategory, PartDetail, PriceInfo, PriceRow, PublicConfig, SearchResult } from '@pkh/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api.ts';

export const useConfig = () => useQuery({ queryKey: ['config'], queryFn: () => api.get<PublicConfig>('/config') });
export const useCategories = () =>
  useQuery({ queryKey: ['categories'], queryFn: () => api.get<CategoryRow[]>('/categories') });

/** Parameter kosong tidak dikirim, supaya URL (dan kunci cache) tetap ringkas. */
export function useModels(params: Record<string, string | number | undefined>, enabled = true) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, String(value));
  return useQuery({
    queryKey: ['models', query.toString()],
    queryFn: () => api.page<ModelSummary>(`/models?${query}`),
    placeholderData: keepPreviousData,
    enabled,
  });
}
export const useModel = (slug: string) =>
  useQuery({ queryKey: ['model', slug], queryFn: () => api.get<ModelDetail>(`/models/${encodeURIComponent(slug)}`) });

export const useLatestCatalogs = (limit: number) =>
  useQuery({ queryKey: ['catalogs', limit], queryFn: () => api.page<CatalogSummary>(`/catalogs?limit=${limit}`) });
export const useCatalog = (slug: string) =>
  useQuery({ queryKey: ['catalog', slug], queryFn: () => api.get<CatalogDetail>(`/catalogs/${encodeURIComponent(slug)}`) });

export const usePrices = (query: string) =>
  useQuery({ queryKey: ['prices', query], queryFn: () => api.page<PriceRow>(`/prices?${query}`), placeholderData: keepPreviousData });
export const usePriceInfo = () => useQuery({ queryKey: ['price-info'], queryFn: () => api.get<PriceInfo>('/prices/info') });
export const usePartCategories = () => useQuery({ queryKey: ['part-categories'], queryFn: () => api.get<PartCategory[]>('/part-categories') });
export const usePart = (partNumber: string) =>
  useQuery({ queryKey: ['part', partNumber], queryFn: () => api.get<PartDetail>(`/parts/${encodeURIComponent(partNumber)}`) });
export const useSearch = (q: string, page: number) =>
  useQuery({
    queryKey: ['search', q, page],
    queryFn: () => api.get<SearchResult>(`/search?q=${encodeURIComponent(q)}&page=${page}`),
    placeholderData: keepPreviousData,
    enabled: q.length >= 2,
  });
