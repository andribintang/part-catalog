import { type ComparisonRow, IMPORT_MAX_MB, LARGE_CHANGE_PERCENT, type PriceListDetail } from '@pkh/shared';
import { useMutation } from '@tanstack/react-query';
import { FileUp, Pencil, Plus, TriangleAlert } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Button } from '../../../components/ui/button.tsx';
import { ConfirmButton } from '../../../components/ui/confirm-button.tsx';
import { Dialog } from '../../../components/ui/dialog.tsx';
import { TextField } from '../../../components/ui/field.tsx';
import { Pagination } from '../../../components/ui/pagination.tsx';
import { Card, ErrorState, FormError, PageHeader, Skeleton } from '../../../components/ui/surface.tsx';
import { ApiError, api, uploadWithProgress } from '../../../lib/api.ts';
import { numberOrNull } from '../../../lib/form.ts';
import { formatDate, formatDateTime, formatDiff, formatNumber, formatPercent, formatPeriod, formatRupiah } from '../../../lib/format.ts';
import { useFilters } from '../../../lib/use-filters.ts';
import { useTitle } from '../../../lib/use-title.ts';
import { NotFoundPage } from '../../public/pages.tsx';
import { fieldsOf, formMessage } from '../auth-pages.tsx';
import { useCurrentUser } from '../layout.tsx';
import { BackLink } from '../parts/part-edit.tsx';
import { useRefreshParts } from '../parts/queries.ts';
import { can } from '../session.ts';
import { ListStatus, PriceListForm } from './price-lists.tsx';
import { useComparison, usePriceList } from './queries.ts';

const KINDS = [
  ['', 'Semua'],
  ['up', 'Naik'],
  ['down', 'Turun'],
  ['large', `Berubah ${LARGE_CHANGE_PERCENT}% ke atas`],
  ['new', 'Part baru'],
  ['same', 'Tetap'],
  ['missing', 'Tidak ada di daftar ini'],
] as const;

function ItemForm({ list, item, onDone }: { list: PriceListDetail; item: ComparisonRow | null; onDone: () => void }) {
  const refresh = useRefreshParts();
  const onSuccess = () => {
    void refresh();
    onDone();
  };
  const save = useMutation({ mutationFn: (body: object) => api.put(`/admin/price-lists/${list.id}/items`, body), onSuccess });
  const remove = useMutation({ mutationFn: (partId: number) => api.delete(`/admin/price-lists/${list.id}/items/${partId}`), onSuccess });
  const fields = fieldsOf(save.error);
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        save.mutate({ partNumber: item?.partNumber ?? form.get('partNumber'), name: form.get('name') ?? '', het: numberOrNull(String(form.get('het')).replace(/[.\s]/g, '')) });
      }}
    >
      <FormError>{formMessage(save.error) ?? remove.error?.message}</FormError>
      {item ? (
        <p><span className="font-mono font-semibold">{item.partNumber}</span> {item.name}</p>
      ) : (
        <>
          <TextField label="Part Number" name="partNumber" autoComplete="off" error={fields.partNumber} />
          <TextField label="Nama part" name="name" hint="Hanya perlu diisi untuk Part Number baru." error={fields.name} />
        </>
      )}
      <TextField label="HET (Rp)" name="het" inputMode="numeric" defaultValue={item?.newHet ?? ''} error={fields.het} />
      {list.status === 'published' && !list.scheduled && <p className="text-sm text-muted">Daftar ini sudah terbit, jadi koreksi langsung berlaku dan tercatat di riwayat harga.</p>}
      <Button type="submit" loading={save.isPending} className="w-full">Simpan harga</Button>
      {item && item.newHet !== null && list.status !== 'published' && (
        <ConfirmButton label="Keluarkan dari daftar" confirmLabel="Ya, keluarkan" loading={remove.isPending} onConfirm={() => remove.mutate(item.partId)} className="w-full" />
      )}
    </form>
  );
}

function Comparison({ list, canEdit }: { list: PriceListDetail; canEdit: boolean }) {
  const { query, get, change } = useFilters();
  const { data, error, refetch } = useComparison(list.id, query, list.imports.map((b) => b.status).join());
  const [editing, setEditing] = useState<ComparisonRow | 'new' | null>(null);
  const kind = get('kind');
  return (
    <Card>
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold">Perbandingan dengan harga sebelumnya</h2>
          {canEdit && <Button variant="secondary" onClick={() => setEditing('new')}><Plus className="size-4" aria-hidden /> Isi manual</Button>}
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Saring perubahan">
          {KINDS.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={kind === value} onClick={() => change('kind', value)} className={`min-h-11 rounded-full border px-4 text-sm font-medium ${kind === value ? 'border-ink bg-ink text-white' : 'border-line hover:border-zinc-400'}`}>
              {label} <span className="tabular-nums opacity-70">{formatNumber(value ? list.comparison[value] : list.itemCount)}</span>
            </button>
          ))}
        </div>
        <TextField label="Cari Part Number atau nama" type="search" maxLength={100} value={get('q')} onChange={(e) => change('q', e.target.value)} />
      </div>
      {error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <Skeleton className="m-5 h-64" />
      ) : data.data.length ? (
        <div className="border-t border-line">
          <ul className="divide-y divide-line">
            {data.data.map((r) => (
              <li key={r.partId} className="flex items-center gap-3 px-5 py-3">
                <div className="grid min-w-0 flex-1 gap-x-6 gap-y-1 sm:grid-cols-[1fr_auto] sm:items-center">
                  <p className="min-w-0"><span className="block font-mono text-sm font-semibold">{r.partNumber}</span><span className="break-words">{r.name}</span></p>
                  <p className="tabular-nums sm:text-right">
                    {r.kind === 'missing' ? (
                      <span className="text-muted">Harga terakhir {formatRupiah(r.oldHet!)}</span>
                    ) : (
                      <>
                        {r.oldHet !== null && r.kind !== 'same' && <span className="text-sm text-muted">{formatRupiah(r.oldHet)} menjadi </span>}
                        <span className="font-semibold">{formatRupiah(r.newHet!)}</span>
                        <span className="block text-sm text-muted">
                          {r.kind === 'new' ? 'Part baru' : r.kind === 'same' ? 'Tetap' : `${formatDiff(r.diffAmount!)} (${formatPercent(r.diffPercent!)})`}
                        </span>
                      </>
                    )}
                  </p>
                </div>
                {canEdit && (
                  <button type="button" aria-label={`Ubah harga ${r.partNumber}`} onClick={() => setEditing(r)} className="-mr-2 grid size-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-canvas hover:text-ink">
                    <Pencil className="size-5" aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="px-5 pb-5"><Pagination meta={data.meta} onPage={(p) => change('page', String(p))} /></div>
        </div>
      ) : (
        <p className="border-t border-line px-5 py-10 text-center text-muted">{list.itemCount ? 'Tidak ada part pada saringan ini.' : 'Daftar ini masih kosong. Impor file atau isi manual.'}</p>
      )}
      {editing && (
        <Dialog title={editing === 'new' ? 'Isi harga manual' : 'Ubah harga'} onClose={() => setEditing(null)}>
          <ItemForm list={list} item={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />
        </Dialog>
      )}
    </Card>
  );
}

const IMPORT_STATUS = { uploaded: 'Perlu memilih kolom', validating: 'Sedang diproses', ready: 'Siap diperiksa', committed: 'Sudah masuk draft', failed: 'Gagal dibaca' };

function Imports({ list }: { list: PriceListDetail }) {
  const user = useCurrentUser();
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const upload = useMutation({
    mutationFn: (file: File) => {
      if (file.size > IMPORT_MAX_MB * 1024 * 1024) throw new Error(`Ukuran file maksimal ${IMPORT_MAX_MB} MB`);
      const body = new FormData();
      body.set('file', file);
      return uploadWithProgress<{ id: number }>(`/admin/price-lists/${list.id}/imports`, body, () => {});
    },
    onSuccess: (batch) => navigate(`/admin/harga/impor/${batch.id}`),
  });
  const allowed = can(user, 'prices.import') && list.status !== 'published';
  if (!allowed && !list.imports.length) return null;
  return (
    <Card className="p-5">
      <h2 className="text-lg font-bold">Impor file</h2>
      {allowed && (
        <div className="mt-3 space-y-2">
          <FormError>{upload.error?.message}</FormError>
          <input ref={input} type="file" accept=".xlsx,.csv" aria-label="Pilih file harga" className="sr-only" tabIndex={-1} onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) upload.mutate(file);
          }} />
          <Button variant={list.itemCount ? 'secondary' : 'primary'} className="w-full" loading={upload.isPending} onClick={() => input.current?.click()}><FileUp className="size-4" aria-hidden /> Pilih Excel atau CSV</Button>
          <p className="text-sm text-muted">Isi file diperiksa dahulu. Maksimal {IMPORT_MAX_MB} MB.</p>
        </div>
      )}
      {list.imports.length > 0 && (
        <ul className="mt-3 divide-y divide-line">
          {list.imports.map((b) => (
            <li key={b.id}>
              <Link to={`/admin/harga/impor/${b.id}`} className="block py-3 text-sm hover:underline">
                <span className="block font-medium break-all">{b.originalName}</span>
                <span className="text-muted">{IMPORT_STATUS[b.status]}, {formatDateTime(b.createdAt)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Publication({ list }: { list: PriceListDetail }) {
  const user = useCurrentUser();
  const navigate = useNavigate();
  const refresh = useRefreshParts();
  const [editing, setEditing] = useState(false);
  const published = list.status === 'published';
  const toggle = useMutation({ mutationFn: () => api.post(`/admin/price-lists/${list.id}/${published ? 'unpublish' : 'publish'}`), onSuccess: refresh });
  const deactivate = useMutation({ mutationFn: () => api.post<{ total: number }>(`/admin/price-lists/${list.id}/deactivate-missing`), onSuccess: refresh });
  const remove = useMutation({
    mutationFn: () => api.delete(`/admin/price-lists/${list.id}`),
    onSuccess: async () => {
      await navigate('/admin/harga', { replace: true });
      void refresh();
    },
  });
  const canPublish = can(user, 'prices.publish');
  return (
    <Card className="space-y-3 p-5">
      <h2 className="flex items-center justify-between text-lg font-bold">Publikasi <ListStatus list={list} /></h2>
      <dl className="space-y-1.5 text-sm">
        {[['Periode', formatPeriod(list.period)], ['Berlaku mulai', formatDate(list.effectiveFrom)], ['Isi file', list.scope === 'full' ? 'Seluruh part' : 'Hanya yang berubah']].map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
        ))}
      </dl>
      {list.comparison.large > 0 && !published && (
        <p className="flex gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {formatNumber(list.comparison.large)} harga berubah {LARGE_CHANGE_PERCENT}% ke atas. Periksa sebelum mempublikasikan.
        </p>
      )}
      {list.newerList && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">"{list.newerList}" berlaku lebih baru. Harga dari daftar ini hanya dipakai untuk part yang tidak ada di sana.</p>}
      <FormError>{(toggle.error ?? remove.error ?? deactivate.error)?.message}</FormError>
      {canPublish &&
        (published ? (
          <ConfirmButton label="Batalkan publikasi" confirmLabel="Ya, kembali ke harga lama" loading={toggle.isPending} onConfirm={() => toggle.mutate()} className="w-full" />
        ) : (
          <Button className="w-full" disabled={!list.itemCount} loading={toggle.isPending} onClick={() => toggle.mutate()}>Publikasikan harga</Button>
        ))}
      {canPublish && published && !list.scheduled && list.comparison.missing > 0 && (
        <div className="border-t border-line pt-3">
          <p className="text-sm text-muted">{formatNumber(list.comparison.missing)} part tidak ada di daftar ini. Part itu tetap tampil dengan harga terakhirnya.</p>
          <ConfirmButton label="Nonaktifkan part tersebut" confirmLabel="Ya, sembunyikan dari publik" loading={deactivate.isPending} onConfirm={() => deactivate.mutate()} className="mt-2 w-full" />
        </div>
      )}
      {can(user, 'prices.update') && !published && (
        <>
          <Button variant="secondary" className="w-full" onClick={() => setEditing(true)}>Ubah periode dan tanggal</Button>
          {list.status === 'draft' && <ConfirmButton label="Hapus draft" confirmLabel="Ya, hapus permanen" loading={remove.isPending} onConfirm={() => remove.mutate()} className="w-full" />}
        </>
      )}
      {editing && <Dialog title="Ubah daftar harga" onClose={() => setEditing(false)}><PriceListForm list={list} onSaved={() => setEditing(false)} /></Dialog>}
    </Card>
  );
}

export function PriceListPage() {
  const { id = '' } = useParams();
  const user = useCurrentUser();
  const { data: list, error, refetch } = usePriceList(id);
  useTitle(list?.name);
  if (error && !list) {
    if (error instanceof ApiError && [404, 422].includes(error.status)) return <NotFoundPage />;
    return <ErrorState error={error} onRetry={() => void refetch()} />;
  }
  if (!list) return <Skeleton className="h-96" />;
  const canEdit = can(user, 'prices.update') && (list.status !== 'published' || can(user, 'prices.publish'));
  return (
    <>
      <BackLink to="/admin/harga">Daftar harga</BackLink>
      <PageHeader title={list.name} description={`${formatNumber(list.itemCount)} part`} />
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-5 lg:order-2"><Publication list={list} /><Imports list={list} /></div>
        <div className="min-w-0 lg:order-1"><Comparison list={list} canEdit={canEdit} /></div>
      </div>
    </>
  );
}
