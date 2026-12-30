import { DEFAULT_APP_NAME, type PublicConfig } from '@pkh/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './api.ts';

export const CONFIG_KEY = ['config'];
export const useConfig = () =>
  useQuery({
    queryKey: CONFIG_KEY,
    queryFn: () => api.get<PublicConfig>('/config'),
    // Selama perbaikan, halaman terbuka kembali sendiri begitu selesai.
    refetchInterval: ({ state }) => (state.data?.maintenance ? 30_000 : false),
  });

/** Disisipkan server ke HTML, supaya nama dan logo sudah benar sebelum data apa pun dimuat. */
const fromServer = (name: string) => document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content ?? null;
const initial = { appName: fromServer('application-name') ?? DEFAULT_APP_NAME, logo: fromServer('pkh-logo') };

export function useBrand() {
  const { appName, logo } = useConfig().data ?? initial;
  return { appName, logo };
}
