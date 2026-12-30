import type { BackupStatus, AdminSettings } from '@pkh/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { DatabaseBackup, Download } from 'lucide-react';
import { Link } from 'react-router';
import { Button, buttonClass } from '../../../components/ui/button.tsx';
import { Card, ErrorState, FormError, Skeleton } from '../../../components/ui/surface.tsx';
import { api } from '../../../lib/api.ts';
import { formatDateTime, formatSize } from '../../../lib/format.ts';
import { useCurrentUser } from '../layout.tsx';
import { can } from '../session.ts';
import { useBackups } from './queries.ts';
import { Toggle } from './toggle.tsx';

const problemOf = (data: BackupStatus) =>
  data.error ? `Backup terakhir gagal. ${data.error}` : data.overdue ? 'Belum ada backup baru dalam dua hari terakhir. Periksa apakah worker berjalan.' : null;

/** Backup yang gagal diam-diam baru ketahuan saat dibutuhkan, jadi masalahnya ditampilkan di Ringkasan. */
export function BackupAlert() {
  const { data } = useBackups(can(useCurrentUser(), 'settings.manage'));
  const problem = data && problemOf(data);
  if (!problem) return null;
  return (
    <div className="mb-6">
      <FormError>
        <span className="min-w-0 break-words">{problem} <Link to="/admin/pengaturan#backup" className="underline underline-offset-4">Buka pengaturan backup</Link></span>
      </FormError>
    </div>
  );
}

const KINDS: Record<string, string> = { otomatis: 'Otomatis', manual: 'Manual', 'pra-pulih': 'Sebelum pemulihan' };

export function BackupSection({ settings }: { settings: AdminSettings }) {
  const client = useQueryClient();
  const { data, error, refetch } = useBackups();
  const start = useMutation({
    mutationFn: () => api.post<BackupStatus>('/admin/backups'),
    onSuccess: (status) => client.setQueryData(['admin', 'backups'], status),
  });
  return (
    <Card className="p-5">
      <div id="backup" className="flex scroll-mt-24 flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-72">
          <h2 className="text-lg font-bold">Backup database</h2>
          <p className="mt-1 text-sm text-muted">
            Berisi seluruh data, termasuk harga dan akun. File PDF dan foto tidak ikut, jadi folder penyimpanan perlu disalin terpisah. Unduh dan simpan salinannya di luar server ini.
          </p>
        </div>
        <Button variant="secondary" loading={start.isPending || data?.running} onClick={() => start.mutate()}>
          {!data?.running && <DatabaseBackup className="size-4" aria-hidden />} {data?.running ? 'Sedang dibuat' : 'Buat backup'}
        </Button>
      </div>
      <Toggle settings={settings} name="backupDaily" label="Backup otomatis setiap hari pukul 02.00 WIB" note="Disimpan 7 backup harian dan 4 mingguan. Yang lebih lama dihapus." />
      {error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <Skeleton className="h-24" />
      ) : (
        <>
          <FormError>{start.error?.message ?? (data.running ? null : problemOf(data))}</FormError>
          {data.files.length ? (
            <ul className="mt-2 divide-y divide-line">
              {data.files.map((f) => (
                <li key={f.name} className="flex items-center justify-between gap-4 py-2">
                  <span className="min-w-0">
                    <span className="block font-medium">{formatDateTime(f.createdAt)}</span>
                    <span className="block text-sm text-muted">{KINDS[f.name.replace(/-\d{8}-.*/, '')]}, {formatSize(f.size)}</span>
                  </span>
                  <a href={`/api/v1/admin/backups/${f.name}`} download aria-label={`Unduh backup ${formatDateTime(f.createdAt)}`} className={buttonClass('ghost')}>
                    <Download className="size-4" aria-hidden /> Unduh
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted">Belum ada backup.</p>
          )}
        </>
      )}
    </Card>
  );
}
