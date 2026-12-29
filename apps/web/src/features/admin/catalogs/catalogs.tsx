import type { AdminCatalog } from '@pkh/shared';
import { BookOpen, ChevronRight, Plus } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { buttonClass } from '../../../components/ui/button.tsx';
import { SelectField, TextField } from '../../../components/ui/field.tsx';
import { Pagination } from '../../../components/ui/pagination.tsx';
import { Badge, Card, EmptyState, ErrorState, PageHeader, Skeleton } from '../../../components/ui/surface.tsx';
import { formatNumber } from '../../../lib/format.ts';
import { useTitle } from '../../../lib/use-title.ts';
import { Cover } from '../../public/catalogs.tsx';
import { useCurrentUser } from '../layout.tsx';
import { can } from '../session.ts';
import { useAdminCatalogs } from './queries.ts';

export const StatusBadge = ({ status }: { status: AdminCatalog['status'] }) =>
  status === 'published' ? <Badge tone="success">Terbit</Badge> : <Badge>Draft</Badge>;

export function CatalogsPage() {
  useTitle('Katalog PDF');
  const user = useCurrentUser();
  const [params, setParams] = useSearchParams();
  const { data, error, refetch } = useAdminCatalogs(params.toString());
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
  const filtered = params.get('q') || params.get('status');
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
      <div className="mb-4 grid grid-cols-[1fr_8.5rem] gap-3 md:grid-cols-[1fr_12rem]">
        <TextField label="Cari judul atau model" type="search" maxLength={100} value={params.get('q') ?? ''} onChange={(e) => change('q', e.target.value)} />
        <SelectField label="Status" value={params.get('status') ?? ''} onChange={(e) => change('status', e.target.value)}>
          <option value="">Semua</option>
          <option value="published">Terbit</option>
          <option value="draft">Draft</option>
        </SelectField>
      </div>
      {error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <Skeleton className="h-64" />
      ) : !data.data.length ? (
        <EmptyState icon={BookOpen} title={filtered ? 'Katalog tidak ditemukan' : 'Belum ada katalog'}>
          {filtered ? 'Ubah kata kunci atau status.' : 'Buat katalog, unggah PDF-nya, lalu publikasikan.'}
        </EmptyState>
      ) : (
        <>
          <Card>
            <ul className="divide-y divide-line">
              {data.data.map((c) => (
                <li key={c.id}>
                  <Link to={`/admin/katalog/${c.id}`} className="flex items-center gap-4 px-4 py-3 hover:bg-canvas">
                    <Cover url={c.coverUrl} className="h-16 w-12" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold break-words">{c.title}</span>
                      <span className="mt-0.5 block text-sm text-muted">{c.model.name}</span>
                      <span className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted">
                        <StatusBadge status={c.status} />
                        {c.versionLabel ? `Versi ${c.versionLabel}, ${formatNumber(c.pageCount ?? 0)} halaman` : 'Belum ada PDF siap'}
                      </span>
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
