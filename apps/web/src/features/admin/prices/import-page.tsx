import type { ImportBatch, ImportRow, ImportSummary } from '@pkh/shared';
import { LARGE_CHANGE_PERCENT } from '@pkh/shared';
import { useMutation } from '@tanstack/react-query';
import { Download, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Button, buttonClass } from '../../../components/ui/button.tsx';
import { SelectField } from '../../../components/ui/field.tsx';
import { Pagination } from '../../../components/ui/pagination.tsx';
import { Badge, Card, ErrorState, FormError, PageHeader, Skeleton } from '../../../components/ui/surface.tsx';
import { ApiError, api } from '../../../lib/api.ts';
import { formatNumber, formatRupiah } from '../../../lib/format.ts';
import { useFilters } from '../../../lib/use-filters.ts';
import { useTitle } from '../../../lib/use-title.ts';
import { NotFoundPage } from '../../public/pages.tsx';
import { useCurrentUser } from '../layout.tsx';
import { BackLink } from '../parts/part-edit.tsx';
import { useRefreshParts } from '../parts/queries.ts';
import { can } from '../session.ts';
import { useImport, useImportRows, usePriceList } from './queries.ts';

const FIELDS = [
  ['partNumber', 'Part Number', true],
  ['het', 'Harga (HET)', true],
  ['name', 'Nama part', false],
  ['category', 'Kategori', false],
  ['status', 'Status (Aktif atau Discontinue)', false],
] as const;

function MappingForm({ batch, onDone }: { batch: ImportBatch; onDone: () => void }) {
  const refresh = useRefreshParts();
  const save = useMutation({
    mutationFn: (body: object) => api.patch(`/admin/imports/${batch.id}/mapping`, body),
    onSuccess: async () => {
      await refresh();
      onDone();
    },
  });
  return (
    <Card className="p-5">
      <h2 className="text-lg font-bold">Pilih kolom</h2>
      <p className="mt-1 text-muted">Pilihan ini diingat untuk file berikutnya yang judul kolomnya sama.</p>
      <form
        className="mt-4 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          save.mutate(Object.fromEntries(FIELDS.map(([key]) => [key, form.get(key) === '' ? null : Number(form.get(key))])));
        }}
      >
        <FormError>{save.error?.message}</FormError>
        <div className="grid gap-4 sm:grid-cols-2">
          {FIELDS.map(([key, label, required]) => (
            <SelectField key={key} label={label} name={key} required={required} defaultValue={batch.mapping?.[key] ?? ''}>
              <option value="">{required ? 'Pilih kolom' : 'Tidak ada'}</option>
              {batch.columns.map((c, i) => <option key={i} value={i}>{c}{batch.samples[0]?.[i] ? ` (contoh: ${batch.samples[0][i]})` : ''}</option>)}
            </SelectField>
          ))}
        </div>
        <Button type="submit" loading={save.isPending}>Periksa isi file</Button>
      </form>
    </Card>
  );
}

const STATUS: Record<ImportRow['status'], [string, 'success' | 'warning' | 'neutral']> = {
  valid: ['Siap', 'success'],
  warning: ['Perlu dicek', 'warning'],
  error: ['Gagal', 'warning'],
  skipped: ['Dilewati', 'neutral'],
};

function Rows({ batch, canImport }: { batch: ImportBatch; canImport: boolean }) {
  const { query, get, change } = useFilters();
  const refresh = useRefreshParts();
  const { data, error, refetch } = useImportRows(batch.id, query, true);
  const choose = useMutation({ mutationFn: (rowNo: number) => api.post(`/admin/imports/${batch.id}/rows/${rowNo}/choose`), onSuccess: refresh });
  const s = batch.summary!;
  const status = get('status');
  return (
    <Card>
      <div className="flex flex-wrap gap-2 p-5" role="group" aria-label="Saring baris">
        {([['', 'Semua', s.valid + s.warning + s.error + s.skipped], ['error', 'Gagal', s.error], ['warning', 'Perlu dicek', s.warning], ['valid', 'Siap', s.valid], ['skipped', 'Dilewati', s.skipped]] as const).map(([value, label, total]) => (
          <button key={value} type="button" aria-pressed={status === value} onClick={() => change('status', value)} className={`min-h-11 rounded-full border px-4 text-sm font-medium ${status === value ? 'border-ink bg-ink text-white' : 'border-line hover:border-zinc-400'}`}>
            {label} <span className="tabular-nums opacity-70">{formatNumber(total)}</span>
          </button>
        ))}
      </div>
      <FormError>{choose.error?.message}</FormError>
      {error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <Skeleton className="m-5 h-64" />
      ) : (
        <div className="border-t border-line">
          <ul className="divide-y divide-line">
            {data.data.map((r) => (
              <li key={r.rowNo} className="flex items-center gap-4 px-5 py-3">
                <span className="w-12 shrink-0 text-sm text-muted tabular-nums">{r.rowNo}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-sm font-semibold">{r.partNumber || '-'}</p>
                  <p className="break-words">{r.name}</p>
                  {r.message && <p className={`mt-0.5 text-sm ${r.status === 'error' ? 'text-red-700' : 'text-muted'}`}>{r.message}</p>}
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-semibold tabular-nums">{r.het === null ? r.rawHet || '-' : formatRupiah(r.het)}</p>
                  {r.currentHet !== null && r.het !== null && r.currentHet !== r.het && <p className="text-sm text-muted tabular-nums">sebelumnya {formatRupiah(r.currentHet)}</p>}
                  {r.canChoose && canImport && batch.status === 'ready' ? (
                    <Button variant="secondary" className="mt-1" disabled={choose.isPending} onClick={() => choose.mutate(r.rowNo)}>Pakai harga ini</Button>
                  ) : (
                    <span className="mt-1 inline-block"><Badge tone={STATUS[r.status][1]}>{STATUS[r.status][0]}</Badge></span>
                  )}
                </div>
              </li>
            ))}
            {!data.data.length && <li className="px-5 py-10 text-center text-muted">Tidak ada baris pada saringan ini.</li>}
          </ul>
          <div className="px-5 pb-5"><Pagination meta={data.meta} onPage={(p) => change('page', String(p))} /></div>
        </div>
      )}
    </Card>
  );
}

const CHANGES: [keyof ImportSummary, string][] = [
  ['up', 'Harga naik'],
  ['down', 'Harga turun'],
  ['same', 'Harga tetap'],
  ['new', 'Belum punya harga'],
  ['large', `Berubah ${LARGE_CHANGE_PERCENT}% ke atas`],
  ['discontinued', 'Berstatus Discontinue'],
];

function Commit({ batch, onRemap }: { batch: ImportBatch; onRemap: () => void }) {
  const navigate = useNavigate();
  const refresh = useRefreshParts();
  const { data: list } = usePriceList(String(batch.priceListId));
  const [skipErrors, setSkipErrors] = useState(false);
  const [replace, setReplace] = useState(true);
  const s = batch.summary!;
  const commit = useMutation({
    mutationFn: () => api.post(`/admin/imports/${batch.id}/commit`, { skipErrors, replace: replace && !!list?.itemCount }),
    onSuccess: async () => {
      await refresh();
      await navigate(`/admin/harga/${batch.priceListId}`);
    },
  });
  const total = s.valid + s.warning;
  return (
    <Card className="space-y-3 p-5">
      <h2 className="text-lg font-bold">Ringkasan</h2>
      <dl className="space-y-1.5 text-sm">
        {CHANGES.map(([key, label]) => (
          <div key={key} className="flex justify-between gap-4"><dt className="text-muted">{label}</dt><dd className="font-medium tabular-nums">{formatNumber(s[key] ?? 0)}</dd></div>
        ))}
      </dl>
      <FormError>{commit.error?.message}</FormError>
      {s.error > 0 && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" checked={skipErrors} onChange={(e) => setSkipErrors(e.target.checked)} className="size-5 shrink-0 accent-brand-600" /> Lewati {formatNumber(s.error)} baris gagal
        </label>
      )}
      {!!list?.itemCount && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} className="size-5 shrink-0 accent-brand-600" /> Ganti {formatNumber(list.itemCount)} harga yang sudah ada di draft
        </label>
      )}
      <Button className="w-full" disabled={!total || (s.error > 0 && !skipErrors)} loading={commit.isPending} onClick={() => commit.mutate()}>Masukkan {formatNumber(total)} harga ke draft</Button>
      <p className="text-sm text-muted">Harga publik belum berubah sampai daftarnya dipublikasikan.</p>
      <Button variant="ghost" className="w-full" onClick={onRemap}>Ubah pilihan kolom</Button>
    </Card>
  );
}

export function ImportPage() {
  const { id = '' } = useParams();
  const user = useCurrentUser();
  const { data: batch, error, refetch } = useImport(id);
  const [remap, setRemap] = useState(false);
  useTitle('Impor harga');
  if (error && !batch) {
    if (error instanceof ApiError && [404, 422].includes(error.status)) return <NotFoundPage />;
    return <ErrorState error={error} onRetry={() => void refetch()} />;
  }
  if (!batch) return <Skeleton className="h-96" />;
  const canImport = can(user, 'prices.import');
  const mapping = canImport && (batch.status === 'uploaded' || (remap && batch.status === 'ready'));
  return (
    <>
      <BackLink to={`/admin/harga/${batch.priceListId}`}>Kembali ke daftar harga</BackLink>
      <PageHeader
        title="Impor harga"
        description={<span className="break-all">{batch.originalName}</span>}
        action={batch.summary && <a href={`/api/v1/admin/imports/${batch.id}/report`} className={buttonClass('secondary')}><Download className="size-4" aria-hidden /> Unduh laporan</a>}
      />
      {batch.status === 'validating' ? (
        <Card className="flex items-center justify-center gap-3 p-14 text-muted"><LoaderCircle className="size-5 animate-spin" aria-hidden /> <span role="status">Sedang memproses file</span></Card>
      ) : batch.status === 'failed' ? (
        <Card className="space-y-4 p-5">
          <FormError>{batch.error}</FormError>
          <Link to={`/admin/harga/${batch.priceListId}`} className={buttonClass('secondary')}>Unggah file lain</Link>
        </Card>
      ) : mapping ? (
        <MappingForm batch={batch} onDone={() => setRemap(false)} />
      ) : batch.summary ? (
        <div className="grid items-start gap-5 lg:grid-cols-[1fr_20rem]">
          <div className="space-y-5 lg:order-2">
            <FormError>{batch.error}</FormError>
            {canImport && batch.status === 'ready' && <Commit batch={batch} onRemap={() => setRemap(true)} />}
          </div>
          <div className="min-w-0 lg:order-1"><Rows batch={batch} canImport={canImport} /></div>
        </div>
      ) : (
        <Card className="p-10 text-center text-muted">File ini menunggu pilihan kolom.</Card>
      )}
    </>
  );
}
