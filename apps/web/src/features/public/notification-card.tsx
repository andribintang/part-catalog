import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellOff } from 'lucide-react';
import { Button } from '../../components/ui/button.tsx';
import { Card, FormError } from '../../components/ui/surface.tsx';
import { ApiError } from '../../lib/api.ts';
import { useConfig } from '../../lib/config.ts';
import { isSubscribed, pushSupported, subscribe, unsubscribe } from '../../lib/push.ts';

/** Di beranda hanya ajakan; tombol mematikan ada di halaman Tentang. */
export function NotificationCard({ invite = false }: { invite?: boolean }) {
  const { data: config } = useConfig();
  const queryClient = useQueryClient();
  const key = config?.pushKey;
  const enabled = !!key && pushSupported();
  const { data: active } = useQuery({ queryKey: ['push'], queryFn: isSubscribed, enabled, staleTime: Infinity });
  const toggle = useMutation({
    mutationFn: async () => (active ? unsubscribe() : subscribe(key!)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['push'] }),
  });
  if (!enabled || active === undefined) return null;
  const blocked = Notification.permission === 'denied';
  if (invite && (blocked || (active && !toggle.isSuccess))) return null;
  return (
    <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
      <div className="min-w-0 flex-1 basis-64">
        <h2 className="font-semibold">{active ? 'Notifikasi aktif' : 'Kabari saat ada pembaruan'}</h2>
        <p className="mt-1 text-sm text-muted">
          {blocked
            ? 'Notifikasi diblokir di browser ini. Izinkan lewat pengaturan situs di browser, lalu buka lagi halaman ini.'
            : active
              ? 'Anda akan diberi tahu saat ada katalog atau daftar harga baru.'
              : 'Terima notifikasi saat ada katalog atau daftar harga baru.'}
        </p>
        {toggle.error && (
          <div className="mt-3">
            <FormError>{toggle.error instanceof ApiError ? toggle.error.message : 'Browser ini gagal mengaktifkan notifikasi. Coba lagi nanti.'}</FormError>
          </div>
        )}
      </div>
      {!blocked && !(invite && active) && (
        <Button variant="secondary" loading={toggle.isPending} onClick={() => toggle.mutate()}>
          {active ? <BellOff className="size-4" aria-hidden /> : <Bell className="size-4" aria-hidden />}
          {active ? 'Matikan' : 'Aktifkan'}
        </Button>
      )}
    </Card>
  );
}
