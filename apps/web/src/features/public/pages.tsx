import { BookOpen, Bookmark, SearchX, Tag, TriangleAlert } from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router';
import { SearchForm } from '../../components/search-form.tsx';
import { buttonClass } from '../../components/ui/button.tsx';
import { Card, EmptyState, ErrorState, PageHeader, Skeleton } from '../../components/ui/surface.tsx';
import { formatDate } from '../../lib/format.ts';
import { useTitle } from '../../lib/use-title.ts';
import { CategoryGrid } from './categories.tsx';
import { InstallCard } from './install-card.tsx';
import { useCategories, useConfig } from './queries.ts';

const BrowseLink = () => (
  <Link to="/katalog" className={buttonClass('secondary')}>
    Jelajahi katalog
  </Link>
);

export function HomePage() {
  useTitle();
  const { data: config } = useConfig();
  const updated = (value: string | null | undefined) => (value ? `Diperbarui ${formatDate(value)}` : 'Belum ada data');
  return (
    <div className="space-y-10">
      <section className="pt-2 md:pt-6">
        <h1 className="max-w-xl text-3xl font-extrabold tracking-tight text-balance md:text-4xl">
          Temukan part motor Honda dan harganya
        </h1>
        <div className="mt-6 max-w-2xl">
          <SearchForm large />
        </div>
      </section>

      <section aria-label="Menu cepat" className="grid gap-3 sm:grid-cols-2">
        {[
          { to: '/katalog', icon: BookOpen, title: 'Katalog part', note: updated(config?.lastCatalogUpdate) },
          { to: '/harga', icon: Tag, title: 'Daftar harga (HET)', note: updated(config?.lastPriceUpdate) },
        ].map(({ to, icon: Icon, title, note }) => (
          <Link key={to} to={to} className="flex items-center gap-4 rounded-2xl bg-brand-600 p-5 text-white transition-colors hover:bg-brand-700">
            <Icon className="size-7 shrink-0" aria-hidden />
            <span>
              <span className="block text-lg font-bold">{title}</span>
              <span className="text-sm text-white/90">{note}</span>
            </span>
          </Link>
        ))}
      </section>

      <section>
        <h2 className="mb-4 text-xl font-bold tracking-tight">Pilih jenis motor</h2>
        <CategoryGrid />
      </section>

      <InstallCard />
    </div>
  );
}

export function CatalogPage() {
  useTitle('Katalog');
  return (
    <>
      <PageHeader title="Katalog part" description="Pilih jenis motor untuk melihat model dan katalognya." />
      <CategoryGrid />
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
      <EmptyState icon={BookOpen} title="Belum ada model" action={<BrowseLink />}>
        Model motor untuk kategori ini belum ditambahkan.
      </EmptyState>
    </>
  );
}

export function SearchPage() {
  const [params] = useSearchParams();
  const q = params.get('q')?.trim() ?? '';
  useTitle(q ? `Cari "${q}"` : 'Cari');
  return (
    <>
      <PageHeader title="Cari part" />
      <div className="mb-6 max-w-2xl">
        <SearchForm large defaultValue={q} autoFocus={!q} />
      </div>
      {q && (
        <EmptyState icon={SearchX} title="Data part belum tersedia" action={<BrowseLink />}>
          Pencarian "{q}" belum bisa diproses karena data spare part belum dimuat ke aplikasi.
        </EmptyState>
      )}
    </>
  );
}

export function PricesPage() {
  useTitle('Daftar harga');
  return (
    <>
      <PageHeader title="Daftar harga" description="Harga Eceran Tertinggi (HET) spare part Honda." />
      <EmptyState icon={Tag} title="Belum ada daftar harga">
        Harga akan tampil di sini setelah daftar harga resmi dipublikasikan.
      </EmptyState>
    </>
  );
}

export function SavedPage() {
  useTitle('Tersimpan');
  return (
    <>
      <PageHeader title="Tersimpan" description="Katalog yang Anda simpan di perangkat ini." />
      <EmptyState icon={Bookmark} title="Belum ada yang disimpan" action={<BrowseLink />}>
        Katalog yang Anda simpan akan muncul di sini.
      </EmptyState>
    </>
  );
}

export function AboutPage() {
  useTitle('Tentang');
  return (
    <div className="max-w-2xl space-y-4">
      <PageHeader title="Tentang aplikasi" />
      <Card className="space-y-4 p-6 leading-relaxed">
        <p>
          PART KATALOG HONDA membantu mekanik, bengkel, toko, dan pemilik motor menemukan Part Number, katalog, dan Harga
          Eceran Tertinggi spare part sepeda motor Honda.
        </p>
        <p className="text-muted">
          Honda adalah merek dagang milik pemegang haknya. Pastikan kembali Part Number dan harga ke dealer resmi sebelum
          bertransaksi.
        </p>
        <p className="text-sm text-muted">Versi {__APP_VERSION__}</p>
      </Card>
      <InstallCard />
    </div>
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
