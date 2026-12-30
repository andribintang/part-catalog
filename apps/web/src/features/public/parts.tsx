import { type PartDetail, type PartSummary, motorUseLabel, normalizePartNumber, partTitle } from '@pkh/shared';
import { BookOpen, ChevronRight, Download, SearchX, Tag, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { CopyButton } from '../../components/copy-button.tsx';
import { PartPhoto } from '../../components/part-photo.tsx';
import { SaveButton } from '../../components/save-button.tsx';
import { Button, buttonClass } from '../../components/ui/button.tsx';
import { SelectField, TextField } from '../../components/ui/field.tsx';
import { Pagination } from '../../components/ui/pagination.tsx';
import { Badge, Card, EmptyState, ErrorState, PageHeader, SectionTitle, Skeleton } from '../../components/ui/surface.tsx';
import { ApiError } from '../../lib/api.ts';
import { formatDate, formatPeriod, formatRupiah } from '../../lib/format.ts';
import type { LibraryItem } from '../../lib/library.ts';
import { useFilters } from '../../lib/use-filters.ts';
import { useRecent } from '../../lib/use-recent.ts';
import { useTitle } from '../../lib/use-title.ts';
import { MotorDialog, PageLinks } from './motor-dialog.tsx';
import { NotFoundPage } from './pages.tsx';
import { usePart, usePartCategories, usePriceInfo, usePrices } from './queries.ts';

export const partUrl = (partNumber: string) => `/part/${normalizePartNumber(partNumber)}`;

/** Data yang tersimpan untuk offline sebelum pembaruan belum memuat varian. */
export const motorUses = (models: PartDetail['models']) =>
  models.flatMap((m) => (m.uses ?? [{ name: m.name, yearStart: null, yearEnd: null }]).map((u) => ({ ...u, slug: m.slug, label: motorUseLabel(u) })));

export const DiscontinuedBadge = () => <Badge tone="warning"><span className="font-sans tracking-normal">Discontinue</span></Badge>;

export const PartRow = ({ part, note }: { part: PartSummary; note?: string | undefined }) => {
  // Part lama yang namanya berisi nomor pengganti: nama barangnya diambil dari penggantinya.
  const detail = note || (partTitle(part) !== part.name && part.replacements.at(-1)!.name) || part.category?.name;
  return (
    <Link to={partUrl(part.partNumber)} className="group @container block hover:bg-canvas">
      {/* Lebar wadahnya yang menentukan, karena baris ini juga dipakai di panel sempit pembaca PDF. */}
      <span className="flex items-center gap-4 px-4 py-3 md:px-5">
        {part.photo && <PartPhoto photo={part.photo} name={part.name} className="size-14 rounded-lg" />}
        <span className="min-w-0 flex-1 @4xl:grid @4xl:grid-cols-[15rem_1fr_1fr] @4xl:items-center @4xl:gap-6">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-sm font-semibold tracking-tight">
            {part.partNumber} {part.isDiscontinued && <DiscontinuedBadge />}
          </span>
          <span className="mt-0.5 block break-words @4xl:mt-0">{partTitle(part)}</span>
          {detail && <span className="mt-0.5 line-clamp-1 text-sm text-muted @4xl:mt-0 @4xl:line-clamp-2">{detail}</span>}
      </span>
      <span className="shrink-0 text-right">
        <span className="block font-semibold tabular-nums">{part.het === null ? <span className="text-sm font-normal text-muted">Belum ada harga</span> : formatRupiah(part.het)}</span>
        {part.period && <span className="mt-0.5 block text-sm text-muted">{formatPeriod(part.period)}</span>}
      </span>
      <ChevronRight className="hidden size-5 shrink-0 text-zinc-400 sm:block" aria-hidden />
      </span>
    </Link>
  );
};

const partItem = (p: PartSummary): LibraryItem => ({ kind: 'part', url: partUrl(p.partNumber), title: partTitle(p), detail: p.partNumber });

export function PricesPage() {
  useTitle('Daftar harga');
  const { params, query, get, change } = useFilters();
  const { data: info } = usePriceInfo();
  const { data: categories } = usePartCategories();
  const { data, error, refetch } = usePrices(query);
  // Tidak memakai `checked`: URL berubah sesaat setelah diketuk, dan centangnya akan sempat kembali kosong.
  const hide = useRef<HTMLInputElement>(null);
  const hidden = get('hideDiscontinued') === '1';
  useEffect(() => {
    if (hide.current) hide.current.checked = hidden;
  }, [hidden]);
  const filtered = params.has('q') || params.has('category') || params.has('period') || params.has('catalog') || params.has('hideDiscontinued');
  if (info && !info.periods.length && !filtered) {
    return (
      <>
        <PageHeader title="Daftar harga" description="Harga Eceran Tertinggi (HET) spare part Honda." />
        <EmptyState icon={Tag} title="Belum ada daftar harga">Harga akan tampil di sini setelah daftar harga resmi dipublikasikan.</EmptyState>
      </>
    );
  }
  return (
    <>
      <PageHeader
        title="Daftar harga"
        description={
          !info ? (
            // Menahan tempat selama dimuat, supaya isian di bawahnya tidak bergeser saat akan diketuk.
            <span className="invisible" aria-hidden>Harga Eceran Tertinggi (HET), berlaku mulai 1 Desember 2025. Diperbarui 1 Desember 2025.</span>
          ) : info.effectiveFrom && info.updatedAt
            ? `Harga Eceran Tertinggi (HET), berlaku mulai ${formatDate(info.effectiveFrom)}. Diperbarui ${formatDate(info.updatedAt)}.`
            : 'Harga Eceran Tertinggi (HET) spare part Honda.'
        }
        action={
          info?.allowExport && (
            <a href="/api/v1/prices/export" className={buttonClass('secondary')}>
              <Download className="size-4" aria-hidden /> Unduh CSV
            </a>
          )
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-[1.4fr_1.4fr_1fr_1fr_1fr] min-[87.5rem]:grid-cols-[1.4fr_1.4fr_1fr_1fr_1fr_auto]">
        <div className="col-span-2 lg:col-span-1">
          <TextField label="Part Number atau nama" type="search" maxLength={100} value={get('q')} onChange={(e) => change('q', e.target.value)} />
        </div>
        {/* Selalu ada walau pilihannya belum dimuat, supaya isian lain tidak bergeser saat akan diketuk. */}
        <div className="col-span-2 md:col-span-1">
          <SelectField label="Model" value={get('catalog')} onChange={(e) => change('catalog', e.target.value)}>
            <option value="">Semua model</option>
            {/* Info harga yang tersimpan untuk offline sebelum pembaruan belum memuat daftar katalog. */}
            {info?.catalogs?.map((c) => <option key={c.slug} value={c.slug}>{motorUseLabel(c)}</option>)}
          </SelectField>
        </div>
        <SelectField label="Kategori" value={get('category')} onChange={(e) => change('category', e.target.value)}>
          <option value="">Semua</option>
          {categories?.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
        </SelectField>
        <SelectField label="Periode" value={get('period')} onChange={(e) => change('period', e.target.value)}>
          <option value="">Harga terkini</option>
          {info?.periods.map((p) => <option key={p} value={p}>{formatPeriod(p)}</option>)}
        </SelectField>
        <SelectField label="Urutkan" value={get('sort')} onChange={(e) => change('sort', e.target.value)}>
          <option value="">Nama A sampai Z</option>
          <option value="-name">Nama Z sampai A</option>
          <option value="het">Harga terendah</option>
          <option value="-het">Harga tertinggi</option>
        </SelectField>
        <label className="flex min-h-11 items-center gap-3 self-end text-sm font-medium md:col-span-full md:justify-self-start min-[87.5rem]:col-span-1 min-[87.5rem]:pl-2">
          <input ref={hide} type="checkbox" onChange={(e) => change('hideDiscontinued', e.target.checked ? '1' : '')} className="size-5 shrink-0 accent-brand-600" />
          Sembunyikan part discontinue
        </label>
      </div>
      {error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <Skeleton className="h-96" />
      ) : data.data.length ? (
        <>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-line">
              {data.data.map((p) => <li key={p.id}><PartRow part={p} /></li>)}
            </ul>
          </Card>
          <Pagination meta={data.meta} onPage={(p) => change('page', String(p))} />
        </>
      ) : (
        <EmptyState icon={SearchX} title="Part tidak ditemukan">Periksa penulisan Part Number, coba satu kata dari nama part, atau longgarkan filternya.</EmptyState>
      )}
    </>
  );
}

export function PartPage() {
  const { partNumber = '' } = useParams();
  const { data: p, error, refetch } = usePart(partNumber);
  const [motor, setMotor] = useState<ReturnType<typeof motorUses>[number] | null>(null);
  useTitle(p ? `${p.partNumber} ${partTitle(p)}` : undefined);
  const item = p && partItem(p);
  useRecent(item);
  if (error && !p) {
    if (error instanceof ApiError && error.status === 404) return <NotFoundPage />;
    return <ErrorState error={error} onRetry={() => void refetch()} />;
  }
  if (!p) return <Skeleton className="h-96" />;
  const newest = p.replacements?.at(-1);
  const used = p.models.length + p.catalogPages.length > 0;
  return (
    <div className={used ? 'grid gap-8 lg:grid-cols-[24rem_1fr] lg:gap-10 min-[87.5rem]:grid-cols-[28rem_1fr]' : 'max-w-3xl'}>
      <div className={`min-w-0 space-y-8 ${used ? 'lg:sticky lg:top-24 lg:self-start' : ''}`}>
        <div className={`flex flex-col gap-6 sm:flex-row ${used ? 'lg:flex-col' : ''}`}>
          {p.photo && <PartPhoto photo={p.photo} name={p.name} size="large" className="aspect-square w-full rounded-2xl sm:w-64" />}
          <div className="min-w-0 flex-1">
            <h1 className="display text-4xl break-words normal-case">{partTitle(p)}</h1>
            <p className="mt-1 flex items-center gap-1">
              <span className="font-mono text-lg">{p.partNumber}</span>
              <CopyButton text={p.partNumber} label="Salin Part Number" />
            </p>
            {p.category && <p className="text-muted">{p.category.name}</p>}
            <SaveButton item={item!} className="mt-3" />
            <div className="relative mt-4 overflow-hidden rounded-2xl bg-carbon p-5 pb-7 text-white">
              <div className="livery absolute inset-x-0 bottom-0 h-2" aria-hidden />
              <p className="text-sm text-zinc-300">Harga Eceran Tertinggi (HET)</p>
              {p.het === null ? (
                <p className="mt-1 text-lg font-semibold">Belum ada harga</p>
              ) : (
                <>
                  <p className="display mt-2 text-5xl normal-case">{formatRupiah(p.het)}</p>
                  <p className="mt-2 text-sm text-zinc-300">Berlaku mulai {formatDate(p.effectiveFrom!)}, daftar {formatPeriod(p.period!)}</p>
                </>
              )}
            </div>
          </div>
        </div>

        {(p.isDiscontinued || newest) && (
          <div className="rounded-2xl bg-amber-50 p-4 text-amber-950">
            <div className="flex items-start gap-3">
              <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
              <p>
                {p.isDiscontinued && <><strong className="font-semibold">Discontinue.</strong> Menurut daftar harga, part ini tidak diproduksi lagi. </>}
                {newest ? 'Gunakan nomor penggantinya, dan pastikan kecocokannya ke dealer.' : 'Tanyakan sisa stoknya ke dealer sebelum memesan.'}
              </p>
            </div>
            {newest && (
              <Link to={partUrl(newest.partNumber)} className="mt-3 flex min-h-14 items-center gap-3 rounded-xl border border-amber-200 bg-white px-4 py-3 hover:border-amber-400">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-muted">Nomor pengganti</span>
                  <span className="flex flex-wrap items-center gap-2 font-mono font-semibold">{newest.partNumber} {newest.isDiscontinued && <DiscontinuedBadge />}</span>
                  <span className="block break-words text-ink">{newest.name}</span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-zinc-400" aria-hidden />
              </Link>
            )}
            {p.replacements?.length > 1 && (
              <p className="mt-3 text-sm">Urutan nomor: <span className="font-mono">{[p, ...p.replacements].map((r) => r.partNumber).join(' → ')}</span></p>
            )}
          </div>
        )}

        {p.replaces?.length > 0 && (
          <section>
            <SectionTitle>Menggantikan nomor lama</SectionTitle>
            <ul className="flex flex-wrap gap-2">
              {p.replaces.map((number) => (
                <li key={number}><Link to={partUrl(number)} className={`${buttonClass('secondary')} font-mono`}>{number}</Link></li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {used && (
        <div className="min-w-0 space-y-8">
          {p.models.length > 0 && (
            <section>
              <SectionTitle>Dipakai pada motor</SectionTitle>
              <ul className="flex flex-wrap gap-2">
                {motorUses(p.models).map((u) => (
                  <li key={u.label}><Button variant="secondary" aria-haspopup="dialog" onClick={() => setMotor(u)}>{u.label}</Button></li>
                ))}
              </ul>
            </section>
          )}

          {p.catalogPages.length > 0 && (
            <section>
              <SectionTitle>Tercantum di katalog</SectionTitle>
              <ul className="grid gap-3 md:grid-cols-2 min-[87.5rem]:grid-cols-3">
                {p.catalogPages.map((c) => (
                  <li key={c.slug} className="rounded-2xl border border-line bg-white px-5 py-4">
                    <p className="flex items-center gap-2 font-medium"><BookOpen className="size-4 text-muted" aria-hidden /> {c.title}</p>
                    {c.number && c.number !== p.partNumber && <p className="mt-1 text-sm text-muted">Tercetak dengan nomor lama <span className="font-mono">{c.number}</span></p>}
                    <PageLinks catalog={c} partNumber={p.partNumber} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
      {motor && <MotorDialog use={motor} part={p} onClose={() => setMotor(null)} />}
    </div>
  );
}
