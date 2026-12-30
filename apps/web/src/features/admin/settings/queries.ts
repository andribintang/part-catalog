import type { AdminSettings, BackupStatus, Settings } from '@pkh/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api.ts';
import { CONFIG_KEY } from '../../../lib/config.ts';

const KEY = ['admin', 'settings'];
export const useSettings = () => useQuery({ queryKey: KEY, queryFn: () => api.get<AdminSettings>('/admin/settings') });

export function useRefreshSettings() {
  const client = useQueryClient();
  return () => Promise.all([KEY, CONFIG_KEY, ['admin', 'backups'], ['admin', 'activity']].map((queryKey) => client.invalidateQueries({ queryKey })));
}

export function useSaveSettings() {
  const refresh = useRefreshSettings();
  return useMutation({ mutationFn: (values: Partial<Settings>) => api.patch<AdminSettings>('/admin/settings', values), onSuccess: refresh });
}

export const useBackups = (enabled = true) =>
  useQuery({
    queryKey: ['admin', 'backups'],
    queryFn: () => api.get<BackupStatus>('/admin/backups'),
    refetchInterval: ({ state }) => (state.data?.running ? 2000 : false),
    enabled,
  });
