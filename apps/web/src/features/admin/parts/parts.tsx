import { Cog, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { buttonClass } from '../../../components/ui/button.tsx';
import { SelectField, TextField } from '../../../components/ui/field.tsx';
import { Pagination } from '../../../components/ui/pagination.tsx';
import { Badge, Card, EmptyState, ErrorState, PageHeader, Skeleton } from '../../../components/ui/surface.tsx';
import { formatPeriod, formatRupiah } from '../../../lib/format.ts';
import { useFilters } from '../../../lib/use-filters.ts';
import { useTitle } from '../../../lib/use-title.ts';
import { DiscontinuedBadge } from '../../public/parts.tsx';
import { useCurrentUser } from '../layout.tsx';
import { can } from '../session.ts';
import { useAdminPartCategories, useAdminParts } from './queries.ts';

export function PartsPage() {
  useTitle('Data part');
  const user = useCurrentUser();
  const { query, get, change } = useFilters();
  const { data: categories } = useAdminPartCategories();
  const { data, error, refetch } = useAdminParts(query);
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
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-[2fr_1fr_1fr]">
        <div className="col-span-2 md:col-span-1">
          <TextField label="Cari Part Number atau nama" type="search" maxLength={100} value={get('q')} onChange={(e) => change('q', e.target.value)} />
        </div>
        <SelectField label="Kategori" value={get('category')} onChange={(e) => change('category', e.target.value)}>
          <option value="">Semua</option>
          {categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </SelectField>
        <SelectField label="Status" value={get('status')} onChange={(e) => change('status', e.target.value)}>
          <option value="">Semua</option>
          <option value="active">Aktif</option>
          <option value="no-price">Belum ada harga</option>
          <option value="discontinued">Discontinue</option>
          <option value="inactive">Nonaktif</option>
        </SelectField>
      </div>
      {error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <Skeleton className="h-96" />
      ) : !data.data.length ? (
        <EmptyState icon={Cog} title={query ? 'Part tidak ditemukan' : 'Belum ada data part'}>
          {query ? 'Ubah kata kunci atau filter.' : 'Part bertambah otomatis saat daftar harga diimpor, atau tambahkan satu per satu.'}
        </EmptyState>
      ) : (
        <>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-line">
              {data.data.map((p) => (
                <li key={p.id}>
                  <Link to={`/admin/part/${p.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-canvas">
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2 font-mono text-sm font-semibold">
                        {p.partNumber} {!p.isActive && <Badge tone="warning">Nonaktif</Badge>} {p.isDiscontinued && <DiscontinuedBadge />}
                      </span>
                      <span className="mt-0.5 block break-words">{p.name}</span>
                      {p.category && <span className="block text-sm text-muted">{p.category.name}</span>}
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block font-semibold tabular-nums">{p.het === null ? '-' : formatRupiah(p.het)}</span>
                      {p.period && <span className="block text-sm text-muted">{formatPeriod(p.period)}</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
          <Pagination meta={data.meta} onPage={(p) => change('page', String(p))} />
        </>
      )}
    </>
  );
}
