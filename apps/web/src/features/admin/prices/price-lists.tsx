import type { PriceList, PriceListDetail } from '@pkh/shared';
import { useMutation } from '@tanstack/react-query';
import { ChevronRight, Plus, Tag } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Button, buttonClass } from '../../../components/ui/button.tsx';
import { SelectField, TextField } from '../../../components/ui/field.tsx';
import { Pagination } from '../../../components/ui/pagination.tsx';
import { Badge, Card, EmptyState, ErrorState, FormError, PageHeader, Skeleton } from '../../../components/ui/surface.tsx';
import { api } from '../../../lib/api.ts';
import { formatDate, formatNumber, formatPeriod } from '../../../lib/format.ts';
import { useFilters } from '../../../lib/use-filters.ts';
import { useTitle } from '../../../lib/use-title.ts';
import { usePriceInfo } from '../../public/queries.ts';
import { fieldsOf, formMessage } from '../auth-pages.tsx';
import { useCurrentUser } from '../layout.tsx';
import { BackLink } from '../parts/part-edit.tsx';
import { useRefreshParts } from '../parts/queries.ts';
import { can } from '../session.ts';
import { usePriceLists } from './queries.ts';

export const ListStatus = ({ list }: { list: PriceList }) =>
  list.scheduled ? <Badge tone="warning">Terjadwal</Badge> : list.status === 'published' ? <Badge tone="success">Terbit</Badge> : <Badge>{list.status === 'draft' ? 'Draft' : 'Publikasi dibatalkan'}</Badge>;

function ExportSetting() {
  const { data } = usePriceInfo();
  const refresh = useRefreshParts();
  const save = useMutation({ mutationFn: (allowExport: boolean) => api.put('/admin/price-settings', { allowExport }), onSuccess: refresh });
  if (!data) return null;
  return (
    <div className="mt-6">
      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" checked={save.isPending ? save.variables : data.allowExport} disabled={save.isPending} onChange={(e) => save.mutate(e.target.checked)} className="size-5 accent-brand-600" />
        Izinkan pengunjung mengunduh daftar harga (CSV)
      </label>
      <FormError>{save.error?.message}</FormError>
    </div>
  );
}

export function PriceListsPage() {
  useTitle('Daftar harga');
  const user = useCurrentUser();
  const { query, change } = useFilters();
  const { data, error, refetch } = usePriceLists(query);
  return (
    <>
      <PageHeader title="Daftar harga" action={can(user, 'prices.update') && <Link to="/admin/harga/baru" className={buttonClass()}><Plus className="size-4" aria-hidden /> Buat daftar harga</Link>} />
      {error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <Skeleton className="h-64" />
      ) : !data.data.length ? (
        <EmptyState icon={Tag} title="Belum ada daftar harga">Buat satu daftar untuk setiap bulan, lalu impor file Excel atau CSV.</EmptyState>
      ) : (
        <>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-line">
              {data.data.map((l) => (
                <li key={l.id}>
                  <Link to={`/admin/harga/${l.id}`} className="flex items-center gap-4 px-5 py-4 hover:bg-canvas">
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2 font-semibold">{l.name} <ListStatus list={l} /></span>
                      <span className="mt-1 block text-sm text-muted">{formatPeriod(l.period)}, berlaku mulai {formatDate(l.effectiveFrom)}</span>
                    </span>
                    <span className="shrink-0 text-sm text-muted tabular-nums">{formatNumber(l.itemCount)} part</span>
                    <ChevronRight className="size-5 shrink-0 text-zinc-400" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
          <Pagination meta={data.meta} onPage={(p) => change('page', String(p))} />
        </>
      )}
      {can(user, 'prices.publish') && <ExportSetting />}
    </>
  );
}

export function PriceListForm({ list, onSaved }: { list?: PriceListDetail; onSaved: (l: PriceListDetail) => void }) {
  const refresh = useRefreshParts();
  const [period, setPeriod] = useState(list?.period ?? new Date().toLocaleDateString('en-CA').slice(0, 7));
  const save = useMutation({
    mutationFn: (body: object) => (list ? api.patch<PriceListDetail>(`/admin/price-lists/${list.id}`, body) : api.post<PriceListDetail>('/admin/price-lists', body)),
    onSuccess: (result) => {
      void refresh();
      onSaved(result);
    },
  });
  const fields = fieldsOf(save.error);
  // Firefox dan Safari desktop menampilkan input bulan sebagai teks biasa, jadi isinya bisa belum lengkap.
  const complete = /^\d{4}-(0[1-9]|1[0-2])$/.test(period);
  const name = complete ? `HET ${formatPeriod(period)}` : '';
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(Object.fromEntries(new FormData(e.currentTarget)));
      }}
    >
      <FormError>{formMessage(save.error)}</FormError>
      <TextField label="Periode" name="period" type="month" placeholder="2026-01" value={period} onChange={(e) => setPeriod(e.target.value)} error={fields.period} />
      <TextField key={list || !complete ? 'name' : `name-${period}`} label="Nama" name="name" defaultValue={list?.name ?? name} error={fields.name} />
      <TextField key={list || !complete ? 'from' : `from-${period}`} label="Berlaku mulai" name="effectiveFrom" type="date" defaultValue={list?.effectiveFrom ?? (complete ? `${period}-01` : '')} error={fields.effectiveFrom} hint="Bila tanggalnya belum tiba, harga berganti otomatis pada hari itu." />
      <SelectField label="Isi file" name="scope" defaultValue={list?.scope ?? 'full'}>
        <option value="full">Seluruh part</option>
        <option value="partial">Hanya part yang harganya berubah</option>
      </SelectField>
      <Button type="submit" loading={save.isPending}>{list ? 'Simpan perubahan' : 'Simpan dan lanjutkan'}</Button>
    </form>
  );
}

export function NewPriceListPage() {
  useTitle('Buat daftar harga');
  const navigate = useNavigate();
  return (
    <div className="max-w-xl">
      <BackLink to="/admin/harga">Daftar harga</BackLink>
      <PageHeader title="Buat daftar harga" />
      <Card className="p-5"><PriceListForm onSaved={(l) => void navigate(`/admin/harga/${l.id}`, { replace: true })} /></Card>
    </div>
  );
}
