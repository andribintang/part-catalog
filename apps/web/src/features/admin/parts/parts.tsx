import { type AdminPart, partTitle } from '@pkh/shared';
import { Cog, Eye, EyeOff, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { PartPhoto } from '../../../components/part-photo.tsx';
import { buttonClass } from '../../../components/ui/button.tsx';
import { DataTable, SortHeader, TD, TH } from '../../../components/ui/data-table.tsx';
import { SelectField, TextField } from '../../../components/ui/field.tsx';
import { Pagination } from '../../../components/ui/pagination.tsx';
import { Badge, Card, EmptyState, ErrorState, PageHeader, Skeleton } from '../../../components/ui/surface.tsx';
import { formatNumber, formatPeriod, formatRupiah } from '../../../lib/format.ts';
import { useFilters } from '../../../lib/use-filters.ts';
import { useTitle } from '../../../lib/use-title.ts';
import { DiscontinuedBadge } from '../../public/parts.tsx';
import { useCurrentUser } from '../layout.tsx';
import { useAllModels } from '../motorcycles/queries.ts';
import { can } from '../session.ts';
import { useAdminPartCategories, useAdminParts } from './queries.ts';

const LIMITS = [25, 50, 100];
const FILTERS = ['q', 'model', 'category', 'status', 'hideDiscontinued'];

const PartStatus = ({ part }: { part: AdminPart }) => (!part.isActive ? <Badge>Nonaktif</Badge> : part.isDiscontinued ? <DiscontinuedBadge /> : <Badge tone="success">Aktif</Badge>);

const TableView = ({ parts, sort, onSort }: { parts: AdminPart[]; sort: string; onSort: (sort: string) => void }) => (
  <DataTable label="Data part" className="hidden lg:block">
    <thead>
      <tr>
        <th scope="col" className={`${TH} w-16`}>Foto</th>
        <SortHeader asc="number" desc="-number" value={sort} onSort={onSort} className="w-44">Part Number</SortHeader>
        <SortHeader asc="name" desc="-name" value={sort} onSort={onSort}>Nama part</SortHeader>
        <th scope="col" className={`${TH} hidden w-36 xl:table-cell`}>Kategori</th>
        <th scope="col" className={`${TH} w-30`}>Status</th>
        <th scope="col" className={`${TH} hidden w-40 xl:table-cell`}>Periode harga</th>
        <SortHeader asc="het" desc="-het" value={sort} onSort={onSort} className="w-36 text-right">HET</SortHeader>
      </tr>
    </thead>
    <tbody>
      {parts.map((p) => (
        <tr key={p.id} className="group hover:bg-canvas">
          <td className={TD}><PartPhoto photo={p.photo} name={p.name} className="size-10 rounded-lg" /></td>
          <td className={`${TD} truncate font-mono font-semibold`}><Link to={`/admin/part/${p.id}`} className="hover:text-brand-600">{p.partNumber}</Link></td>
          <td className={`${TD} truncate`} title={partTitle(p)}>{partTitle(p)}</td>
          <td className={`${TD} hidden truncate text-muted xl:table-cell`}>{p.category?.name ?? '-'}</td>
          <td className={TD}><PartStatus part={p} /></td>
          <td className={`${TD} hidden text-muted xl:table-cell`}>{p.period ? formatPeriod(p.period) : '-'}</td>
          <td className={`${TD} text-right font-semibold tabular-nums`}>{p.het === null ? <span className="font-normal text-muted">Belum ada</span> : formatRupiah(p.het)}</td>
        </tr>
      ))}
    </tbody>
  </DataTable>
);

const CardList = ({ parts }: { parts: AdminPart[] }) => (
  <Card className="overflow-hidden lg:hidden">
    <ul className="divide-y divide-line">
      {parts.map((p) => (
        <li key={p.id}>
          <Link to={`/admin/part/${p.id}`} className="flex items-center gap-3 px-3 py-3 hover:bg-canvas">
            <PartPhoto photo={p.photo} name={p.name} className="size-12 rounded-lg" />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2 font-mono text-sm font-semibold">
                {p.partNumber} {(!p.isActive || p.isDiscontinued) && <PartStatus part={p} />}
              </span>
              <span className="mt-0.5 block text-sm break-words">{partTitle(p)}</span>
            </span>
            <span className="shrink-0 text-right">
              <span className="block text-sm font-semibold tabular-nums">{p.het === null ? '-' : formatRupiah(p.het)}</span>
              {p.period && <span className="block text-xs text-muted">{formatPeriod(p.period)}</span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  </Card>
);

export function PartsPage() {
  useTitle('Data part');
  const user = useCurrentUser();
  const { query, get, change, update } = useFilters();
  const { data: categories } = useAdminPartCategories();
  const { data: models } = useAllModels();
  const request = new URLSearchParams(query);
  if (!request.has('limit')) request.set('limit', '50');
  const { data, error, refetch } = useAdminParts(request.toString());
  const filtered = FILTERS.some((f) => get(f));
  const hidden = get('hideDiscontinued') === '1';
  const sort = get('sort') || 'name';
  const onSort = (next: string) => change('sort', next === 'name' ? '' : next);
  return (
    <>
      <PageHeader
        title="Data part"
        action={
          <div className="flex flex-wrap gap-2">
            <Link to="/admin/part/kategori" className={buttonClass('secondary')}>Kategori part</Link>
            <Link to="/admin/part/istilah" className={buttonClass('secondary')}>Istilah pencarian</Link>
            {can(user, 'parts.create') && (
              <Link to="/admin/part/baru" className={buttonClass()}><Plus className="size-4" aria-hidden /> Tambah part</Link>
            )}
          </div>
        }
      />
      <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-[2fr_1fr_1fr_1fr_12rem]">
        <div className="col-span-2 md:col-span-4 xl:col-span-1">
          <TextField label="Cari Part Number atau nama" type="search" maxLength={100} value={get('q')} onChange={(e) => change('q', e.target.value)} />
        </div>
        <SelectField label="Dipakai model" value={get('model')} onChange={(e) => change('model', e.target.value)}>
          <option value="">Semua</option>
          {models?.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </SelectField>
        <SelectField label="Kategori" value={get('category')} onChange={(e) => change('category', e.target.value)}>
          <option value="">Semua</option>
          {categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </SelectField>
        <SelectField
          label="Status"
          value={get('status')}
          // Melihat yang discontinue sambil menyembunyikannya selalu kosong.
          onChange={(e) => update({ status: e.target.value, ...(e.target.value === 'discontinued' && { hideDiscontinued: '' }) })}
        >
          <option value="">Semua</option>
          <option value="active">Aktif</option>
          <option value="no-price">Belum ada harga</option>
          <option value="discontinued">Discontinue</option>
          <option value="inactive">Nonaktif</option>
        </SelectField>
        <SelectField label="Urutkan" value={sort} onChange={(e) => onSort(e.target.value)}>
          <option value="name">Nama A sampai Z</option>
          <option value="-name">Nama Z sampai A</option>
          <option value="number">Part Number naik</option>
          <option value="-number">Part Number turun</option>
          <option value="het">Harga terendah</option>
          <option value="-het">Harga tertinggi</option>
        </SelectField>
      </div>
      <div className="mb-3 flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <p className="text-muted">{data ? `${formatNumber(data.meta.total)} part` : 'Memuat…'}</p>
        {filtered && <button type="button" onClick={() => update(Object.fromEntries(FILTERS.map((f) => [f, ''])))} className="min-h-11 font-medium underline">Hapus filter</button>}
        <button
          type="button"
          onClick={() => update({ hideDiscontinued: hidden ? '' : '1', ...(get('status') === 'discontinued' && { status: '' }) })}
          className={`ml-auto ${buttonClass('secondary')} ${hidden ? 'border-brand-600 text-brand-700' : ''}`}
        >
          {hidden ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />}
          {hidden ? 'Tampilkan discontinue' : 'Sembunyikan discontinue'}
        </button>
      </div>
      {error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <Skeleton className="h-96" />
      ) : !data.data.length ? (
        <EmptyState icon={Cog} title={filtered ? 'Part tidak ditemukan' : 'Belum ada data part'}>
          {filtered ? 'Ubah kata kunci atau filter.' : 'Part bertambah otomatis saat daftar harga diimpor, atau tambahkan satu per satu.'}
        </EmptyState>
      ) : (
        <>
          <TableView parts={data.data} sort={sort} onSort={onSort} />
          <CardList parts={data.data} />
          <Pagination meta={data.meta} onPage={(p) => change('page', String(p))} limits={LIMITS} onLimit={(l) => change('limit', String(l))} />
        </>
      )}
    </>
  );
}
