import type { CategoryRow, PublicConfig } from '@pkh/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api.ts';

export const useConfig = () => useQuery({ queryKey: ['config'], queryFn: () => api.get<PublicConfig>('/config') });
export const useCategories = () =>
  useQuery({ queryKey: ['categories'], queryFn: () => api.get<CategoryRow[]>('/categories') });
