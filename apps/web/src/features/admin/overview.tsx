import type { Overview } from '@pkh/shared';
import { useQuery } from '@tanstack/react-query';
import { ErrorState, PageHeader, Skeleton } from '../../components/ui/surface.tsx';
import { api } from '../../lib/api.ts';
import { formatNumber } from '../../lib/format.ts';
import { useTitle } from '../../lib/use-title.ts';
import { VisitsSummary } from './analytics.tsx';
import { ActivityList } from './activity.tsx';
import { useCurrentUser } from './layout.tsx';
import { BackupAlert } from './settings/backups.tsx';
import { can } from './session.ts';

const STATS: [keyof Overview, string][] = [
  ['models', 'Model motor'],
  ['variants', 'Varian'],
  ['catalogs', 'Katalog PDF'],
  ['parts', 'Part Number'],
  ['prices', 'Data harga'],
  ['users', 'Pengguna'],
];

export function OverviewPage() {
  useTitle('Ringkasan');
  const user = useCurrentUser();
  const { data, error, refetch } = useQuery({
    queryKey: ['admin', 'overview'],
    queryFn: () => api.get<Overview>('/admin/overview'),
  });
  return (
    <>
      <PageHeader title="Ringkasan" />
      <BackupAlert />
      {error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : (
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
          {STATS.map(([key, label]) =>
            data ? (
              <div key={key} className="flex flex-col-reverse rounded-2xl border border-line bg-white p-5">
                <dt className="mt-1 text-sm text-muted">{label}</dt>
                <dd className="text-3xl font-bold tracking-tight tabular-nums">{formatNumber(data[key])}</dd>
              </div>
            ) : (
              <Skeleton key={key} className="h-26" />
            ),
          )}
        </dl>
      )}
      <div className="grid gap-x-8 xl:grid-cols-2">
        {can(user, 'analytics.view') && <VisitsSummary />}
        {can(user, 'logs.view') && (
          <section className="mt-10">
            <h2 className="mb-4 text-lg font-bold">Aktivitas terbaru</h2>
            <ActivityList limit={6} />
          </section>
        )}
      </div>
    </>
  );
}
