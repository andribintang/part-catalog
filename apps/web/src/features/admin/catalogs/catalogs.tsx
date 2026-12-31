import type { AdminCatalog } from '@pkh/shared';
import { BookOpen, LayoutGrid, List, Plus } from 'lucide-react';
import { type CSSProperties, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { buttonClass } from '../../../components/ui/button.tsx';
import { DataTable, SortHeader, TD, TH } from '../../../components/ui/data-table.tsx';
import { SelectField, TextField } from '../../../components/ui/field.tsx';
import { Pagination } from '../../../components/ui/pagination.tsx';
import { Card, EmptyState, ErrorState, PageHeader, Skeleton } from '../../../components/ui/surface.tsx';
import { formatNumber, formatShortDate } from '../../../lib/format.ts';
import { useFilters } from '../../../lib/use-filters.ts';
import { usePref } from '../../../lib/use-pref.ts';
import { useTitle } from '../../../lib/use-title.ts';
import { Cover } from '../../public/catalogs.tsx';
import { useCurrentUser } from '../layout.tsx';
import { useAdminModel, useAllModels } from '../motorcycles/queries.ts';
import { can } from '../session.ts';
import { BulkBar, BulkNotice, type BulkOutcome } from './bulk-bar.tsx';
import { InlineTitle } from './inline-title.tsx';
import { useAdminCatalogs } from './queries.ts';
import { StatusBadge } from './shared.tsx';

/** Habis dibagi 2, 3, 4, 6, dan 8 kolom, jadi baris terakhir grid tidak berlubang. */
const LIMITS = [24, 48, 96];
const COLUMNS = ['2', '3', '4', '5', '6', '7', '8'] as const;
const FILTERS = ['q', 'model', 'variant', 'status'];

interface ViewProps {
  catalogs: AdminCatalog[];
  canEdit: (c: AdminCatalog) => boolean;
  /** Tidak ada bila pengguna tidak boleh mengubah apa pun. */
  select: { has: (id: number) => boolean; toggle: (id: number) => void } | undefined;
}

const Pick = ({ catalog, select, className = '' }: { catalog: AdminCatalog; select: NonNullable<ViewProps['select']>; className?: string }) => (
  <label className={`grid size-11 shrink-0 cursor-pointer place-items-center ${className}`}>
    <input type="checkbox" aria-label={`Pilih ${catalog.title}`} checked={select.has(catalog.id)} onChange={() => select.toggle(catalog.id)} className="size-5 accent-brand-600" />
  </label>
);

const variantNames = (c: AdminCatalog) => (c.variants.length ? c.variants.map((v) => v.name).join(', ') : 'Semua varian');
const period = (c: AdminCatalog) => (c.periodStart === null ? '-' : c.periodEnd === c.periodStart ? c.periodStart : `${c.periodStart}–${c.periodEnd ?? 'kini'}`);
const pages = (c: AdminCatalog) => (c.pageCount === null ? 'Belum ada PDF siap' : `${formatNumber(c.pageCount)} halaman`);

function TableView({ catalogs, canEdit, select, sort, onSort, allPicked, onPickAll }: ViewProps & { sort: string; onSort: (sort: string) => void; allPicked: boolean; onPickAll: () => void }) {
  return (
    <DataTable label="Katalog PDF" className="hidden lg:block">
      <thead>
        <tr>
          {select && (
            <th scope="col" className={`${TH} w-12 rounded-tl-2xl px-0!`}>
              <label className="grid h-11 cursor-pointer place-items-center">
                <input type="checkbox" aria-label="Pilih semua di halaman ini" checked={allPicked} onChange={onPickAll} className="size-5 accent-brand-600" />
              </label>
            </th>
          )}
          <th scope="col" className={`${TH} w-24`}>Sampul</th>
          <SortHeader asc="title" desc="-title" value={sort} onSort={onSort}>Nama katalog</SortHeader>
          <th scope="col" className={`${TH} w-[24%]`}>Model dan varian</th>
          <th scope="col" className={`${TH} hidden w-28 xl:table-cell`}>Tahun</th>
          <th scope="col" className={`${TH} w-24 text-right`}>Halaman</th>
          <SortHeader asc="views" desc="-views" first="-views" value={sort} onSort={onSort} className="hidden w-28 text-right xl:table-cell">Dilihat</SortHeader>
          <SortHeader asc="oldest" desc="newest" first="newest" value={sort} onSort={onSort} className="hidden w-32 xl:table-cell">Ditambah</SortHeader>
          <th scope="col" className={`${TH} w-24`}>Status</th>
        </tr>
      </thead>
      <tbody>
        {catalogs.map((c) => (
          <tr key={c.id} className={`group ${select?.has(c.id) ? 'bg-brand-50' : 'hover:bg-canvas'}`}>
            {select && <td className={`${TD} px-0.5!`}><Pick catalog={c} select={select} /></td>}
            <td className={TD}><Link to={`/admin/katalog/${c.id}`} tabIndex={-1} aria-hidden className="block"><Cover url={c.coverUrl} className="w-18" /></Link></td>
            <td className={TD}><InlineTitle catalog={c} canEdit={canEdit(c)} className="truncate" /></td>
            <td className={`${TD} truncate`} title={`${c.model.name}: ${variantNames(c)}`}>{c.model.name} <span className="text-muted">· {variantNames(c)}</span></td>
            <td className={`${TD} hidden text-muted xl:table-cell`}>{period(c)}</td>
            <td className={`${TD} text-right tabular-nums`}>{c.pageCount === null ? <span className="text-muted">-</span> : formatNumber(c.pageCount)}</td>
            <td className={`${TD} hidden text-right tabular-nums xl:table-cell`}>{formatNumber(c.views)}</td>
            <td className={`${TD} hidden text-muted xl:table-cell`}>{formatShortDate(c.createdAt)}</td>
            <td className={TD}><StatusBadge status={c.status} /></td>
          </tr>
        ))}
      </tbody>
    </DataTable>
  );
}

const CardList = ({ catalogs, canEdit, select }: ViewProps) => (
  <Card className="lg:hidden">
    <ul className="divide-y divide-line">
      {catalogs.map((c) => (
        <li key={c.id} className={`flex items-center gap-3 py-2 pr-2 ${select ? 'pl-1' : 'pl-3'} ${select?.has(c.id) ? 'bg-brand-50' : ''}`}>
          {select && <Pick catalog={c} select={select} className="-mr-2" />}
          <Link to={`/admin/katalog/${c.id}`} tabIndex={-1} aria-hidden><Cover url={c.coverUrl} className="w-20" /></Link>
          <span className="min-w-0 flex-1">
            <InlineTitle catalog={c} canEdit={canEdit(c)} className="flex-1 break-words" />
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
              <StatusBadge status={c.status} /> {c.model.name}, {pages(c)}
            </span>
          </span>
        </li>
      ))}
    </ul>
  </Card>
);

const GridView = ({ catalogs, canEdit, select, columns }: ViewProps & { columns: string }) => (
  <ul
    aria-label="Katalog PDF"
    style={{ '--cols': columns, '--cols-md': Math.min(Number(columns), 4) } as CSSProperties}
    className="grid grid-cols-2 gap-3 md:grid-cols-[repeat(var(--cols-md),minmax(0,1fr))] lg:grid-cols-[repeat(var(--cols),minmax(0,1fr))]"
  >
    {catalogs.map((c) => (
      <li key={c.id} className={`group relative rounded-2xl border bg-white p-2 ${select?.has(c.id) ? 'border-brand-600 bg-brand-50' : 'border-line hover:border-zinc-400'}`}>
        <Link to={`/admin/katalog/${c.id}`} tabIndex={-1} aria-hidden className="block"><Cover url={c.coverUrl} className="w-full" /></Link>
        {select && (
          <span className={`absolute top-3 left-3 rounded-xl bg-white/90 pointer-fine:transition-opacity ${select.has(c.id) ? '' : 'pointer-fine:not-group-hover:not-focus-within:opacity-0'}`}>
            <Pick catalog={c} select={select} className="size-9!" />
          </span>
        )}
        <div className="px-1 pt-1.5">
          <InlineTitle catalog={c} canEdit={canEdit(c)} className="line-clamp-2 flex-1 text-sm" />
          <p className="pb-1 text-xs text-muted">{c.status !== 'published' && 'Draft · '}{pages(c)}</p>
        </div>
      </li>
    ))}
  </ul>
);

export function CatalogsPage() {
  useTitle('Katalog PDF');
  const user = useCurrentUser();
  const { query, get, change, update } = useFilters();
  const [view, setView] = usePref('catalog-view', ['list', 'grid'], 'list');
  const [columns, setColumns] = usePref('catalog-columns', COLUMNS, '4');
  const { data: models } = useAllModels();
  const { data: model } = useAdminModel(get('model'));
  const request = new URLSearchParams(query);
  if (!request.has('limit')) request.set('limit', '48');
  const { data, error, refetch } = useAdminCatalogs(request.toString());
  // Pilihan hanya berlaku untuk daftar yang sedang tampil, supaya tidak ada katalog tak terlihat yang ikut berubah.
  const [picked, setPicked] = useState<{ query: string; ids: number[] }>({ query, ids: [] });
  const [result, setResult] = useState<BulkOutcome | null>(null);
  const publish = can(user, 'catalogs.publish');
  const mayUpdate = can(user, 'catalogs.update');
  const canEdit = (c: AdminCatalog) => mayUpdate && (publish || c.status === 'draft');
  const rows = data?.data ?? [];
  const selected = picked.query === query ? rows.filter((c) => picked.ids.includes(c.id)) : [];
  const ids = selected.map((c) => c.id);
  const pick = (next: number[]) => {
    setPicked({ query, ids: next });
    setResult(null);
  };
  const filtered = FILTERS.some((f) => get(f));
  const sort = get('sort') || 'newest';
  const onSort = (next: string) => change('sort', next === 'newest' ? '' : next);

  // Halaman terakhir bisa menjadi kosong setelah tindakan massal.
  const lastPage = data?.meta.totalPages;
  const beyond = lastPage !== undefined && Number(get('page') || 1) > lastPage;
  useEffect(() => {
    if (beyond) change('page', String(lastPage));
  });

  const props: ViewProps = {
    catalogs: rows,
    canEdit,
    select: publish || mayUpdate ? { has: (id) => ids.includes(id), toggle: (id) => pick(ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]) } : undefined,
  };
  const pickAll = () => pick(ids.length === rows.length ? [] : rows.map((c) => c.id));
  return (
    <>
      <PageHeader
        title="Katalog PDF"
        action={
          can(user, 'catalogs.create') && (
            <Link to="/admin/katalog/baru" className={buttonClass()}>
              <Plus className="size-4" aria-hidden /> Tambah katalog
            </Link>
          )
        }
      />
      <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-[2fr_1fr_1fr_9rem_12rem]">
        <div className="col-span-2 md:col-span-4 xl:col-span-1">
          <TextField label="Cari judul atau model" type="search" maxLength={100} value={get('q')} onChange={(e) => change('q', e.target.value)} />
        </div>
        <SelectField label="Model motor" value={get('model')} onChange={(e) => update({ model: e.target.value, variant: '' })}>
          <option value="">Semua</option>
          {models?.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </SelectField>
        <SelectField label="Varian" disabled={!get('model') || !model?.variants.length} value={get('variant')} onChange={(e) => change('variant', e.target.value)}>
          <option value="">{get('model') ? 'Semua' : 'Pilih model dulu'}</option>
          {model?.variants.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
        </SelectField>
        <SelectField label="Status" value={get('status')} onChange={(e) => change('status', e.target.value)}>
          <option value="">Semua</option>
          <option value="published">Terbit</option>
          <option value="draft">Draft</option>
        </SelectField>
        <SelectField label="Urutkan" value={sort} onChange={(e) => onSort(e.target.value)}>
          <option value="newest">Terbaru</option>
          <option value="oldest">Terlama</option>
          <option value="title">Nama A sampai Z</option>
          <option value="-title">Nama Z sampai A</option>
          <option value="-views">Terbanyak dilihat</option>
          <option value="views">Paling sedikit dilihat</option>
        </SelectField>
      </div>
      <div className="mb-3 flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <p className="text-muted">{data ? `${formatNumber(data.meta.total)} katalog` : 'Memuat…'}</p>
        {filtered && <button type="button" onClick={() => update(Object.fromEntries(FILTERS.map((f) => [f, ''])))} className="min-h-11 font-medium underline">Hapus filter</button>}
        {props.select && rows.length > 0 && (
          <button type="button" onClick={pickAll} className={`min-h-11 font-medium underline ${view === 'list' ? 'lg:hidden' : ''}`}>{ids.length === rows.length ? 'Batal pilih semua' : 'Pilih semua'}</button>
        )}
        <div className="ml-auto flex items-center gap-3">
          {view === 'grid' && (
            <label className="hidden items-center gap-2 lg:flex">
              Kolom
              <select value={columns} onChange={(e) => setColumns(e.target.value as (typeof COLUMNS)[number])} className="min-h-10 rounded-xl border border-zinc-300 bg-white px-2">
                {COLUMNS.map((c) => <option key={c}>{c}</option>)}
              </select>
            </label>
          )}
          <div role="group" aria-label="Tampilan" className="flex rounded-xl border border-line bg-white p-0.5">
            {([['list', 'Tampilan daftar', List], ['grid', 'Tampilan grid', LayoutGrid]] as const).map(([value, label, Icon]) => (
              <button key={value} type="button" aria-label={label} title={label} aria-pressed={view === value} onClick={() => setView(value)} className={`grid size-10 place-items-center rounded-lg ${view === value ? 'bg-ink text-white' : 'text-muted hover:bg-canvas'}`}>
                <Icon className="size-4.5" aria-hidden />
              </button>
            ))}
          </div>
        </div>
      </div>
      {result && <BulkNotice result={result} onClose={() => setResult(null)} />}
      {error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data || beyond ? (
        <Skeleton className="h-96" />
      ) : !rows.length ? (
        <EmptyState icon={BookOpen} title={filtered ? 'Katalog tidak ditemukan' : 'Belum ada katalog'}>
          {filtered ? 'Ubah kata kunci atau filternya.' : 'Buat katalog, unggah PDF-nya, lalu publikasikan.'}
        </EmptyState>
      ) : (
        <>
          {view === 'grid' ? (
            <GridView {...props} columns={columns} />
          ) : (
            <>
              <TableView {...props} sort={sort} onSort={onSort} allPicked={ids.length === rows.length} onPickAll={pickAll} />
              <CardList {...props} />
            </>
          )}
          {selected.length > 0 && (
            <BulkBar
              selected={selected}
              onClear={() => pick([])}
              onDone={(r) => {
                // Yang gagal tetap terpilih supaya bisa langsung ditindaklanjuti.
                setPicked({ query, ids: r.failed.map((f) => f.id) });
                setResult(r);
              }}
            />
          )}
          <Pagination meta={data.meta} onPage={(p) => change('page', String(p))} limits={LIMITS} onLimit={(l) => change('limit', String(l))} />
        </>
      )}
    </>
  );
}
