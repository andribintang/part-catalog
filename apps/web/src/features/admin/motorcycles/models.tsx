import { Bike, ChevronRight, Plus } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { MotorPhoto } from '../../../components/motor-photo.tsx';
import { buttonClass } from '../../../components/ui/button.tsx';
import { SelectField, TextField } from '../../../components/ui/field.tsx';
import { Pagination } from '../../../components/ui/pagination.tsx';
import { Badge, Card, EmptyState, ErrorState, PageHeader, Skeleton } from '../../../components/ui/surface.tsx';
import { formatCc, formatNumber, formatYears } from '../../../lib/format.ts';
import { useTitle } from '../../../lib/use-title.ts';
import { useCurrentUser } from '../layout.tsx';
import { can } from '../session.ts';
import { useAdminCategories, useAdminModels } from './queries.ts';

export function ModelsPage() {
  useTitle('Model motor');
  const user = useCurrentUser();
  const [params, setParams] = useSearchParams();
  const { data: categories } = useAdminCategories();
  const { data, error, refetch } = useAdminModels(params.toString());
  const change = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (key !== 'page') next.delete('page');
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: key !== 'page', preventScrollReset: key !== 'page' },
    );
  const filtered = ['q', 'category', 'status'].some((k) => params.get(k));

  return (
    <>
      <PageHeader
        title="Model motor"
        action={
          <div className="flex flex-wrap gap-2">
            <Link to="/admin/motor/kategori" className={buttonClass('secondary')}>
              Kategori
            </Link>
            {can(user, 'models.create') && (
              <Link to="/admin/motor/baru" className={buttonClass()}>
                <Plus className="size-4" aria-hidden /> Tambah model
              </Link>
            )}
          </div>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-[1fr_12rem_10rem]">
        <div className="col-span-2 md:col-span-1">
          <TextField label="Cari nama atau kode" type="search" maxLength={100} value={params.get('q') ?? ''} onChange={(e) => change('q', e.target.value)} />
        </div>
        <SelectField label="Kategori" value={params.get('category') ?? ''} onChange={(e) => change('category', e.target.value)}>
          <option value="">Semua</option>
          {categories?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </SelectField>
        <SelectField label="Status" value={params.get('status') ?? ''} onChange={(e) => change('status', e.target.value)}>
          <option value="">Semua</option>
          <option value="active">Aktif</option>
          <option value="inactive">Nonaktif</option>
        </SelectField>
      </div>
      {error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <Skeleton className="h-64" />
      ) : data.data.length === 0 ? (
        <EmptyState icon={Bike} title={filtered ? 'Model tidak ditemukan' : 'Belum ada model motor'}>
          {filtered ? 'Ubah kata kunci atau filter.' : 'Model yang ditambahkan akan tampil di sini dan di halaman publik.'}
        </EmptyState>
      ) : (
        <>
          <Card>
            <ul className="divide-y divide-line">
              {data.data.map((m) => (
                <li key={m.id}>
                  <Link to={`/admin/motor/${m.id}`} className="flex items-center gap-4 px-4 py-3 hover:bg-canvas">
                    <MotorPhoto photo={m.photo} name={m.name} className="h-14 w-18 shrink-0 rounded-lg" />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-semibold break-words">{m.name}</span>
                        {!m.isActive && <Badge tone="warning">Nonaktif</Badge>}
                      </span>
                      <span className="mt-0.5 block text-sm text-muted">
                        {[m.category.name, m.modelCode, formatCc(m.engineCc), formatYears(m.yearStart, m.yearEnd)].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="hidden text-right text-sm text-muted sm:block">
                      {formatNumber(m.variantCount)} varian
                      <br />
                      {formatNumber(m.catalogCount)} katalog
                    </span>
                    <ChevronRight className="size-5 shrink-0 text-zinc-400" aria-hidden />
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
