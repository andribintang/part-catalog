import type { CurrentUser, Permission } from '@pkh/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, api } from '../../lib/api.ts';
import { CONFIG_KEY } from '../../lib/config.ts';

const KEY = ['me'];

/** null berarti belum login. */
export const useSession = () =>
  useQuery({
    queryKey: KEY,
    queryFn: () =>
      api.get<CurrentUser>('/auth/me').catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }),
  });

export function useSetSession() {
  const client = useQueryClient();
  return (user: CurrentUser | null) => {
    // Data milik pengguna sebelumnya tidak boleh terlihat oleh pengguna berikutnya.
    client.removeQueries({ queryKey: ['admin'] });
    client.setQueryData(KEY, user);
    // Akses saat mode perbaikan bergantung pada status login.
    void client.invalidateQueries({ queryKey: CONFIG_KEY });
  };
}

export const can = (user: CurrentUser, permission: Permission) => user.permissions.includes(permission);
