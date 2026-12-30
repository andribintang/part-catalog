import { ANALYTICS_DAYS, type Analytics } from '@pkh/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { BarChart3 } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import { Card, EmptyState, ErrorState, PageHeader, Skeleton } from '../../components/ui/surface.tsx';
import { api } from '../../lib/api.ts';
import { formatDayMonth, formatNumber } from '../../lib/format.ts';
import { useTitle } from '../../lib/use-title.ts';
import { type Metric, UsageChart } from './usage-chart.tsx';

const METRICS: [Metric, string][] = [
  ['visits', 'Kunjungan'],
  ['catalogs', 'Katalog dibuka'],
  ['searches', 'Pencarian'],
];
const isEmpty = (data: Analytics) => data.daily.every((d) => !d.visits && !d.catalogs && !d.searches);

const useAnalytics = (days: number) =>
  useQuery({
    queryKey: ['admin', 'analytics', days],
    queryFn: () => api.get<Analytics>(`/admin/analytics?days=${days}`),
    placeholderData: keepPreviousData,
  });

/** Grafik singkat di Ringkasan; baru muncul setelah ada data. */
export function VisitsSummary() {
  const { data } = useAnalytics(30);
  if (!data || isEmpty(data)) return null;
  return (
    <section className="mt-10">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="text-lg font-bold">Pemakaian 30 hari terakhir</h2>
        <Link to="/admin/statistik" className="-my-3 inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline">Lihat statistik</Link>
      </div>
      <Card className="p-5"><UsageChart daily={data.daily} metric="visits" label="Kunjungan" /></Card>
    </section>
  );
}

function Ranking({ title, note, rows }: { title: string; note?: ReactNode; rows: { key: string | number; label: ReactNode; total: number }[] }) {
  return (
    <Card className="p-5">
      <h2 className="font-semibold">{title}</h2>
      {note && <p className="mt-1 text-sm text-muted">{note}</p>}
      {rows.length ? (
        <ol className="mt-3 divide-y divide-line">
          {rows.map((r) => (
            <li key={r.key} className="flex min-h-12 items-center justify-between gap-4 py-2">
              <span className="min-w-0 break-words">{r.label}</span>
              <span className="font-semibold tabular-nums">{formatNumber(r.total)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-3 text-sm text-muted">Belum ada data pada rentang ini.</p>
      )}
    </Card>
  );
}

const searchRows = (rows: Analytics['topSearches']) =>
  rows.map(({ q, total }) => ({
    key: q,
    label: <Link to={`/cari?${new URLSearchParams({ q })}`} className="underline-offset-4 hover:underline">{q}</Link>,
    total,
  }));

export function AnalyticsPage() {
  useTitle('Statistik');
  const [days, setDays] = useState<number>(30);
  const [metric, setMetric] = useState<Metric>('visits');
  const { data, error, refetch, isPlaceholderData } = useAnalytics(days);
  const label = METRICS.find(([m]) => m === metric)![1];
  return (
    <>
      <PageHeader title="Statistik" description="Tiap perangkat dihitung sekali per hari untuk kegiatan yang sama. Pengelola yang sedang masuk tidak dihitung." />
      <div role="group" aria-label="Rentang waktu" className="mb-4 flex gap-1">
        {ANALYTICS_DAYS.map((d) => (
          <button key={d} type="button" aria-pressed={d === days} onClick={() => setDays(d)} className={`min-h-11 rounded-xl px-4 text-sm font-medium ${d === days ? 'bg-ink text-white' : 'text-muted hover:bg-black/5'}`}>
            {d} hari
          </button>
        ))}
      </div>
      {error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <Skeleton className="h-96" />
      ) : isEmpty(data) ? (
        <EmptyState icon={BarChart3} title="Belum ada data pada rentang ini">
          Angka muncul setelah pengunjung mulai membuka aplikasi. Kunjungan Anda sendiri tidak dihitung selama Anda masuk sebagai pengelola.
        </EmptyState>
      ) : (
        <div className={`space-y-4 transition-opacity ${isPlaceholderData ? 'opacity-60' : ''}`}>
          <Card className="overflow-hidden">
            <div role="group" aria-label="Pilih data grafik" className="grid grid-cols-3 border-b border-line">
              {METRICS.map(([m, name]) => (
                <button key={m} type="button" aria-pressed={m === metric} onClick={() => setMetric(m)} className={`border-b-2 px-3 py-4 text-left md:px-5 ${m === metric ? 'border-brand-600' : 'border-transparent hover:bg-canvas'}`}>
                  <span className="block text-sm text-muted">{name}</span>
                  <span className="mt-1 block text-2xl font-bold tracking-tight">{formatNumber(data.daily.reduce((sum, d) => sum + d[m], 0))}</span>
                </button>
              ))}
            </div>
            <div className="p-5">
              <UsageChart key={`${metric}-${data.daily.length}`} daily={data.daily} metric={metric} label={label} />
              <details className="mt-4 text-sm">
                <summary className="w-fit py-3 font-medium">Lihat sebagai tabel</summary>
                <div className="max-h-80 overflow-y-auto">
                  <table className="w-full text-right tabular-nums">
                    <thead className="sticky top-0 bg-white text-muted">
                      <tr>
                        <th scope="col" className="py-2 text-left font-medium">Tanggal</th>
                        {METRICS.map(([m, name]) => <th key={m} scope="col" className="py-2 pl-3 font-medium">{name}</th>)}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {data.daily.toReversed().map((d) => (
                        <tr key={d.day}>
                          <th scope="row" className="py-2 text-left font-normal">{formatDayMonth(d.day)}</th>
                          {METRICS.map(([m]) => <td key={m} className="py-2 pl-3">{formatNumber(d[m])}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </div>
          </Card>
          <Ranking
            title="Katalog paling sering dibuka"
            rows={data.topCatalogs.map((c) => ({
              key: c.id,
              label: (
                <Link to={`/admin/katalog/${c.id}`} className="block underline-offset-4 hover:underline">
                  <span className="block font-medium">{c.title}</span>
                  <span className="block text-sm text-muted">{c.modelName}</span>
                </Link>
              ),
              total: c.total,
            }))}
          />
          <div className="grid gap-4 md:grid-cols-2">
            <Ranking title="Paling sering dicari" note="Kata pencarian disimpan paling lama 180 hari." rows={searchRows(data.topSearches)} />
            <Ranking title="Dicari tetapi tidak ditemukan" note={<>Tambahkan part atau katalognya, atau daftarkan katanya di <Link to="/admin/part/istilah" className="font-medium text-ink underline">Istilah pencarian</Link>.</>} rows={searchRows(data.missedSearches)} />
          </div>
        </div>
      )}
      {data && (
        <p className="mt-6 text-sm text-muted">
          {data.subscribers === null ? 'Notifikasi belum dikonfigurasi di server.' : `${formatNumber(data.subscribers)} perangkat mengaktifkan notifikasi.`}
        </p>
      )}
    </>
  );
}
