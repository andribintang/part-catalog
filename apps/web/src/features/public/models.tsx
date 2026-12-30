import type { ModelDetail, ModelSummary } from '@pkh/shared';
import { BookOpen, ChevronDown, ChevronLeft, SearchX } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { MotorPhoto } from '../../components/motor-photo.tsx';
import { SelectField, TextField } from '../../components/ui/field.tsx';
import { Pagination } from '../../components/ui/pagination.tsx';
import { Badge, EmptyState, ErrorState, SectionTitle, Skeleton } from '../../components/ui/surface.tsx';
import { ApiError } from '../../lib/api.ts';
import { formatCc, formatYears } from '../../lib/format.ts';
import type { LibraryItem } from '../../lib/library.ts';
import { useRecent } from '../../lib/use-recent.ts';
import { useTitle } from '../../lib/use-title.ts';
import { CatalogList } from './catalogs.tsx';
import { SaveButton } from '../../components/save-button.tsx';
import { NotFoundPage } from './pages.tsx';
import { useModel, useModels } from './queries.ts';

export const facts = (m: ModelSummary) => [formatCc(m.engineCc), formatYears(m.yearStart, m.yearEnd)].filter(Boolean).join(' · ');

export const ModelGrid = ({ models }: { models: ModelSummary[] }) => (
  <ul className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 2xl:grid-cols-6">
    {models.map((m) => (
      <li key={m.id}>
        <Link
          to={`/motor/${m.slug}`}
          className="race-card flex h-full items-center gap-4 p-3 sm:flex-col sm:items-stretch"
        >
          <MotorPhoto photo={m.photo} name={m.name} className="size-28 shrink-0 rounded-xl sm:aspect-video sm:h-auto sm:w-full" />
          <span className="min-w-0 flex-1 sm:px-1 sm:pb-1">
            <span className="display block text-2xl break-words normal-case">{m.name}</span>
            <span className="mt-0.5 block text-sm text-muted">{facts(m) || m.category.name}</span>
            <span className="mt-2 block">
              {m.catalogCount ? <Badge tone="success">Katalog tersedia</Badge> : <Badge>Belum ada katalog</Badge>}
            </span>
          </span>
        </Link>
      </li>
    ))}
  </ul>
);

const THIS_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: THIS_YEAR - 1979 }, (_, i) => THIS_YEAR - i);

/** Filter disimpan di URL, jadi tidak hilang saat kembali dari halaman detail. */
export function ModelBrowser({ category }: { category: string }) {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const year = params.get('tahun') ?? '';
  const { data, error, refetch } = useModels({ category, q: q.trim(), year, page: params.get('hal') ?? undefined });
  const change = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (key !== 'hal') next.delete('hal');
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: key !== 'hal', preventScrollReset: key !== 'hal' },
    );
  return (
    <>
      <div className="mb-5 grid max-w-xl grid-cols-[1fr_8.5rem] gap-3">
        <TextField label="Cari model" type="search" maxLength={100} value={q} onChange={(e) => change('q', e.target.value)} />
        <SelectField label="Tahun" value={year} onChange={(e) => change('tahun', e.target.value)}>
          <option value="">Semua</option>
          {YEARS.map((y) => (
            <option key={y}>{y}</option>
          ))}
        </SelectField>
      </div>
      {error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <Skeleton className="h-64" />
      ) : data.data.length ? (
        <>
          <ModelGrid models={data.data} />
          <Pagination meta={data.meta} onPage={(p) => change('hal', String(p))} />
        </>
      ) : (
        <EmptyState icon={SearchX} title="Model tidak ditemukan">
          Coba kata kunci lain atau pilih tahun "Semua".
        </EmptyState>
      )}
    </>
  );
}

function ModelCatalogs({ model }: { model: ModelDetail }) {
  const [variantId, setVariantId] = useState('');
  if (!model.catalogs.length) {
    return (
      <EmptyState icon={BookOpen} title="Katalog belum tersedia">
        Katalog untuk model ini belum dipublikasikan.
      </EmptyState>
    );
  }
  // Katalog tanpa daftar varian berlaku untuk semua varian.
  const matching = model.catalogs.filter((c) => !variantId || !c.variants.length || c.variants.some((v) => String(v.id) === variantId));
  return (
    <>
      {model.variants.length > 1 && (
        <div className="mb-4 max-w-xs">
          <SelectField label="Tipe atau varian motor Anda" value={variantId} onChange={(e) => setVariantId(e.target.value)}>
            <option value="">Semua varian</option>
            {model.variants.map((v) => (
              <option key={v.id} value={v.id}>
                {[v.name, formatYears(v.yearStart, v.yearEnd)].filter(Boolean).join(', ')}
              </option>
            ))}
          </SelectField>
        </div>
      )}
      {matching.length ? (
        <CatalogList catalogs={matching} />
      ) : (
        <EmptyState icon={BookOpen} title="Belum ada katalog untuk varian ini" />
      )}
    </>
  );
}

export function ModelPage() {
  const { model: slug = '' } = useParams();
  const { data: m, error, refetch } = useModel(slug);
  useTitle(m?.name);
  const item: LibraryItem | undefined = m && { kind: 'model', url: `/motor/${m.slug}`, title: m.name, detail: m.category.name };
  useRecent(item);
  if (error && !m) {
    if (error instanceof ApiError && error.status === 404) return <NotFoundPage />;
    return <ErrorState error={error} onRetry={() => void refetch()} />;
  }
  if (!m) return <Skeleton className="h-96" />;
  return (
    <>
      <Link to={`/katalog/${m.category.slug}`} className="mb-3 -ml-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-muted hover:text-ink">
        <ChevronLeft className="size-4" aria-hidden /> {m.category.name}
      </Link>
      <div className="grid gap-8 lg:grid-cols-[24rem_1fr] lg:grid-rows-[auto_1fr] lg:gap-x-10">
        <div className="flex items-center gap-4 md:gap-6 lg:gap-5">
          <div className="w-32 shrink-0 overflow-hidden rounded-2xl border border-line md:w-52 lg:w-40">
            <MotorPhoto photo={m.photo} name={m.name} className="aspect-4/3 w-full" />
            <div className="livery h-1.5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="display text-4xl break-words normal-case md:text-6xl lg:text-4xl">{m.name}</h1>
            <p className="mt-1.5 text-muted">{[m.modelCode && `Kode ${m.modelCode}`, facts(m)].filter(Boolean).join(' · ')}</p>
            <SaveButton item={item!} className="mt-3" />
          </div>
        </div>
        <section className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <SectionTitle>Katalog part</SectionTitle>
          <ModelCatalogs model={m} />
        </section>
        {m.variants.length > 0 && (
          <details className="group self-start rounded-2xl border border-line bg-white">
            <summary className="flex min-h-14 list-none items-center gap-3 px-5 [&::-webkit-details-marker]:hidden">
              <h2 className="display text-xl">Tipe dan varian</h2>
              <span className="text-sm text-muted">{m.variants.length}</span>
              <ChevronDown className="ml-auto size-5 text-muted transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <ul className="divide-y divide-line border-t border-line">
              {m.variants.map((v) => (
                <li key={v.id} className="flex flex-wrap justify-between gap-x-4 px-5 py-3.5">
                  <span className="font-medium">
                    {v.name}
                    {v.variantCode && <span className="ml-2 font-mono text-sm font-normal text-muted">{v.variantCode}</span>}
                  </span>
                  <span className="text-sm text-muted">{formatYears(v.yearStart, v.yearEnd)}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </>
  );
}
