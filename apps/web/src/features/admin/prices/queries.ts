import type { ComparisonRow, ImportBatch, ImportRow, PriceList, PriceListDetail } from '@pkh/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../../../lib/api.ts';

const POLL_MS = 1500;
const isBusy = (batch: ImportBatch | undefined) => batch?.status === 'validating';

export const usePriceLists = (query: string) =>
  useQuery({ queryKey: ['admin', 'price-lists', query], queryFn: () => api.page<PriceList>(`/admin/price-lists?${query}`), placeholderData: keepPreviousData });
export const usePriceList = (id: string) =>
  useQuery({
    queryKey: ['admin', 'price-list', id],
    queryFn: () => api.get<PriceListDetail>(`/admin/price-lists/${id}`),
    refetchInterval: (q) => (q.state.data?.imports.some(isBusy) ? POLL_MS : false),
  });
/** `version` berubah saat impor selesai di worker, agar tabel ikut dimuat ulang. */
export const useComparison = (id: number, query: string, version: string) =>
  useQuery({
    queryKey: ['admin', 'comparison', id, query, version],
    queryFn: () => api.page<ComparisonRow>(`/admin/price-lists/${id}/comparison?${query}`),
    placeholderData: keepPreviousData,
  });
export const useImport = (id: string) =>
  useQuery({
    queryKey: ['admin', 'import', id],
    queryFn: () => api.get<ImportBatch>(`/admin/imports/${id}`),
    refetchInterval: (q) => (isBusy(q.state.data) ? POLL_MS : false),
  });
export const useImportRows = (id: number, query: string, enabled: boolean) =>
  useQuery({
    queryKey: ['admin', 'import-rows', id, query],
    queryFn: () => api.page<ImportRow>(`/admin/imports/${id}/rows?${query}`),
    placeholderData: keepPreviousData,
    enabled,
  });
