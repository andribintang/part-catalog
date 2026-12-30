import type { ModelSummary, PartHit } from '@pkh/shared';
import { BookOpen, History, SearchX, Tag, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { SearchForm } from '../../components/search-form.tsx';
import { Button, buttonClass } from '../../components/ui/button.tsx';
import { Pagination } from '../../components/ui/pagination.tsx';
import { Card, EmptyState, ErrorState, PageHeader, SectionTitle, Skeleton } from '../../components/ui/surface.tsx';
import { useBrand, useConfig } from '../../lib/config.ts';
import { formatDate, formatNumber } from '../../lib/format.ts';
import { searches } from '../../lib/library.ts';
import { countUsage } from '../../lib/usage.ts';
import { useTitle } from '../../lib/use-title.ts';
import { CatalogList } from './catalogs.tsx';
import { CategoryGrid } from './categories.tsx';
import { InstallCard } from './install-card.tsx';
import { ModelBrowser, ModelGrid } from './models.tsx';
import { NotificationCard } from './notification-card.tsx';
import { PartRow, motorUses } from './parts.tsx';
import { useCategories, useLatestCatalogs, useModels, useSearch } from './queries.ts';

const BrowseLink = () => (
  <Link to="/katalog" className={buttonClass('secondary')}>
    Jelajahi katalog
  </Link>
);

/** Foto model punya latar putih, jadi ditaruh di panel putih miring dan bukan langsung di atas warna gelap. */
const Hero = ({ model }: { model: ModelSummary | undefined }) => (
  <section className="relative -mt-6 mb-8 py-9 text-white md:-mt-10 md:py-16">
    <div className="full-bleed overflow-hidden bg-carbon" aria-hidden>
      <span className="absolute inset-y-0 -right-10 w-28 -skew-x-24 bg-brand-600 md:right-[6%] md:w-[37%]" />
      <span className="absolute inset-y-0 right-24 w-3 -skew-x-24 bg-white md:right-[45%] md:w-4" />
      <span className="absolute inset-y-0 right-30 w-6 -skew-x-24 bg-racing md:right-[47.5%] md:w-10" />
    </div>
    <div className="relative grid items-center gap-8 md:grid-cols-[1.15fr_1fr]">
      <div>
        <h1 className="display max-w-[11rem] text-4xl text-balance min-[400px]:max-w-[15rem] min-[400px]:text-5xl md:max-w-md md:text-7xl">Temukan part motor Honda dan harganya</h1>
        <div className="mt-6 max-w-xl text-ink">
          <SearchForm large />
        </div>
      </div>
      {model && (
        <Link to={`/motor/${model.slug}`} className="animate-launch group ml-auto hidden w-[84%] max-w-136 md:block xl:mx-auto">
          <span className="slant block bg-white">
            <img src={model.photo!.large} alt={`Foto ${model.name}`} className="aspect-4/3 w-full object-contain px-[17%] transition-transform duration-300 group-hover:scale-104" />
          </span>
          <span className="display mt-3 block text-3xl normal-case">{model.name}</span>
        </Link>
      )}
    </div>
  </section>
);

export function HomePage() {
  useTitle();
  const { data: config } = useConfig();
  const { data: newest } = useModels({ sort: 'newest', limit: 6 });
  const { data: catalogs } = useLatestCatalogs(6);
  const updated = (value: string | null | undefined) => (value ? `Diperbarui ${formatDate(value)}` : 'Belum ada data');
  return (
    <div className="space-y-10">
      <Hero model={newest?.data.find((m) => m.photo)} />

      <section aria-label="Menu cepat" className="grid gap-3 sm:grid-cols-2">
        {[
          { to: '/katalog', color: 'bg-brand-600 hover:bg-brand-700', icon: BookOpen, title: 'Katalog part', note: updated(config?.lastCatalogUpdate) },
          { to: '/harga', color: 'bg-racing hover:bg-[#0f266e]', icon: Tag, title: 'Daftar harga (HET)', note: updated(config?.lastPriceUpdate) },
        ].map(({ to, color, icon: Icon, title, note }) => (
          <Link key={to} to={to} className={`group relative flex items-center gap-4 overflow-hidden rounded-2xl p-5 text-white transition-colors ${color}`}>
            <span className="absolute inset-y-0 right-8 w-10 -skew-x-24 bg-white/10 transition-transform duration-300 group-hover:translate-x-4" aria-hidden />
            <span className="absolute inset-y-0 right-3 w-3 -skew-x-24 bg-white/10 transition-transform duration-300 group-hover:translate-x-4" aria-hidden />
            <Icon className="size-7 shrink-0" aria-hidden />
            <span>
              <span className="display block text-2xl">{title}</span>
              <span className="text-sm text-white/90">{note}</span>
            </span>
          </Link>
        ))}
      </section>

      <section>
        <SectionTitle>Pilih jenis motor</SectionTitle>
        <CategoryGrid />
      </section>

      {!!catalogs?.data.length && (
        <section>
          <SectionTitle>Katalog terbaru</SectionTitle>
          <CatalogList catalogs={catalogs.data} />
        </section>
      )}

      {!!newest?.data.length && (
        <section>
          <SectionTitle>Model terbaru</SectionTitle>
          <ModelGrid models={newest.data} />
        </section>
      )}

      <div className="grid gap-3 empty:hidden lg:grid-cols-[repeat(auto-fit,minmax(24rem,1fr))]">
        <InstallCard />
        <NotificationCard invite />
      </div>
    </div>
  );
}

export function CatalogPage() {
  useTitle('Katalog');
  const { data: catalogs } = useLatestCatalogs(12);
  return (
    <>
      <PageHeader title="Katalog part" description="Pilih jenis motor untuk melihat model dan katalognya." />
      <CategoryGrid />
      {!!catalogs?.data.length && (
        <section className="mt-10">
          <SectionTitle>Katalog terbaru</SectionTitle>
          <CatalogList catalogs={catalogs.data} />
        </section>
      )}
    </>
  );
}

export function CategoryPage() {
  const { kategori } = useParams();
  const { data, error, refetch } = useCategories();
  const category = data?.find((c) => c.slug === kategori);
  useTitle(category?.name);
  if (error && !data) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) return <Skeleton className="h-64" />;
  if (!category) return <NotFoundPage />;
  return (
    <>
      <PageHeader title={category.name} />
      {category.modelCount ? (
        <ModelBrowser key={category.slug} category={category.slug} />
      ) : (
        <EmptyState icon={BookOpen} title="Belum ada model" action={<BrowseLink />}>
          Model motor untuk kategori ini belum ditambahkan.
        </EmptyState>
      )}
    </>
  );
}

const noteOf = (part: PartHit) => {
  const [catalog] = part.catalogPages;
  const uses = motorUses(part.models).map((u) => u.label);
  const models = uses.slice(0, 3).join(', ') + (uses.length > 3 ? ` dan ${uses.length - 3} lainnya` : '');
  return [part.replaces?.length > 0 && `Pengganti dari ${part.replaces[0]}`, models, catalog && `${catalog.title} hal. ${catalog.pages[0]}`].filter(Boolean).join('. ');
};

function SearchResults({ q }: { q: string }) {
  const [page, setPage] = useState(1);
  const { data, error, refetch } = useSearch(q, page);
  const found = data && data.meta.total + data.models.length + data.catalogs.length > 0;
  useEffect(() => {
    if (found !== undefined && q.length >= 2) countUsage({ type: 'search', q, found });
  }, [q, found]);
  if (q.length < 2) return <p className="text-muted">Ketik minimal 2 karakter.</p>;
  if (error && !data) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) return <Skeleton className="h-48" />;
  if (!found) {
    return (
      <EmptyState icon={SearchX} title={`Tidak ada hasil untuk "${q}"`} action={<BrowseLink />}>
        Periksa penulisan Part Number, atau coba satu kata dari nama part.
      </EmptyState>
    );
  }
  return (
    <div className="space-y-8">
      {data.corrected && (
        <p>Menampilkan hasil untuk <strong>{data.corrected}</strong>. <span className="text-muted">"{q}" tidak ditemukan.</span></p>
      )}
      {!!data.synonyms?.length && (
        <p className="text-muted">
          {data.synonyms.map((s) => (
            <span key={s.term} className="block">"{s.term}" dicari juga sebagai {s.matches.join(', ')}.</span>
          ))}
        </p>
      )}
      {data.models.length > 0 && (
        <section>
          <SectionTitle>Model motor</SectionTitle>
          <ModelGrid models={data.models} />
        </section>
      )}
      {data.catalogs.length > 0 && (
        <section>
          <SectionTitle>Katalog</SectionTitle>
          <CatalogList catalogs={data.catalogs} />
        </section>
      )}
      {data.meta.total > 0 && (
        <section>
          <SectionTitle>Spare part <span className="font-normal text-muted">{formatNumber(data.meta.total)}</span></SectionTitle>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-line">
              {data.parts.map((p) => <li key={p.id}><PartRow part={p} note={noteOf(p)} /></li>)}
            </ul>
          </Card>
          <Pagination meta={data.meta} onPage={setPage} />
        </section>
      )}
    </div>
  );
}

function SearchHistory() {
  const items = searches.use();
  if (!items.length) return null;
  return (
    <section className="max-w-2xl">
      <div className="mb-2 flex items-center justify-between gap-4">
        <h2 className="text-lg font-bold">Pencarian terakhir</h2>
        <Button variant="ghost" onClick={searches.clear}>Hapus semua</Button>
      </div>
      <ul>
        {items.map((q) => (
          <li key={q}>
            <Link to={`/cari?${new URLSearchParams({ q })}`} className="flex min-h-12 items-center gap-3 rounded-xl px-2 hover:bg-black/5">
              <History className="size-5 shrink-0 text-muted" aria-hidden /> <span className="min-w-0 break-words">{q}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SearchPage() {
  const [params] = useSearchParams();
  const q = params.get('q')?.trim().slice(0, 100) ?? '';
  useTitle(q ? `Cari "${q}"` : 'Cari');
  return (
    <>
      <PageHeader title="Cari" />
      <div className="mb-6 max-w-2xl">
        <SearchForm large defaultValue={q} autoFocus={!q} />
      </div>
      {q ? <SearchResults key={q} q={q} /> : <SearchHistory />}
    </>
  );
}

export function AboutPage() {
  useTitle('Tentang');
  const { appName } = useBrand();
  const company = useConfig().data?.company;
  return (
    <>
      <PageHeader title="Tentang aplikasi" />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card className="space-y-4 p-6 leading-relaxed">
          <p>
            {appName} membantu mekanik, bengkel, toko, dan pemilik motor menemukan Part Number, katalog, dan Harga
            Eceran Tertinggi spare part sepeda motor Honda.
          </p>
          <p className="text-muted">
            Honda adalah merek dagang milik pemegang haknya. Pastikan kembali Part Number dan harga ke dealer resmi sebelum
            bertransaksi.
          </p>
          <p className="text-sm text-muted">Versi {__APP_VERSION__}</p>
        </Card>
        {company && Object.values(company).some(Boolean) && (
          <Card className="p-6">
            <h2 className="font-semibold">{company.name || 'Hubungi kami'}</h2>
            {company.address && <p className="mt-1 text-muted">{company.address}</p>}
            <div className="mt-1 flex flex-wrap gap-x-6">
              {company.phone && <a href={`tel:${company.phone.replace(/[^+\d]/g, '')}`} className="inline-flex min-h-11 items-center font-medium underline-offset-4 hover:underline">{company.phone}</a>}
              {company.email && <a href={`mailto:${company.email}`} className="inline-flex min-h-11 min-w-0 items-center font-medium break-all underline-offset-4 hover:underline">{company.email}</a>}
            </div>
          </Card>
        )}
        <InstallCard />
        <NotificationCard />
      </div>
    </>
  );
}

export function NotFoundPage() {
  useTitle('Halaman tidak ditemukan');
  return (
    <EmptyState icon={TriangleAlert} title="Halaman tidak ditemukan" action={<Link to="/" className={buttonClass()}>Ke beranda</Link>}>
      Alamat yang Anda buka salah atau sudah dipindahkan.
    </EmptyState>
  );
}
