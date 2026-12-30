import { useEffect } from 'react';
import { Outlet, ScrollRestoration, createBrowserRouter, useLocation } from 'react-router';
import { ErrorState } from '../components/ui/surface.tsx';
import { PublicLayout } from '../features/public/layout.tsx';
import { AboutPage, CatalogPage, CategoryPage, HomePage, NotFoundPage, SearchPage } from '../features/public/pages.tsx';
import { MaintenanceGate } from '../features/public/maintenance.tsx';
import { SavedPage } from '../features/public/saved.tsx';
import { PartPage, PricesPage } from '../features/public/parts.tsx';
import { ModelPage } from '../features/public/models.tsx';
import { ApiError } from '../lib/api.ts';
import { applyPendingUpdate } from '../lib/service-worker.ts';
import { countUsage } from '../lib/usage.ts';

function Root() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!pathname.startsWith('/admin')) countUsage({ type: 'visit' });
    // Menu bagikan di browser memakai alamat ini, jadi harus mengikuti halaman yang sedang dibuka.
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', window.location.origin + pathname);
    // Jangan memuat ulang tepat ketika pengguna mulai membaca katalog.
    if (!pathname.startsWith('/baca/')) applyPendingUpdate();
  }, [pathname]);
  return (
    <>
      <MaintenanceGate>
        <Outlet />
      </MaintenanceGate>
      <ScrollRestoration />
    </>
  );
}

function CrashPage() {
  const error = navigator.onLine ? null : new ApiError(0, 'NETWORK', '');
  return (
    <main className="mx-auto max-w-lg p-4 pt-20">
      <ErrorState error={error} onRetry={() => window.location.reload()} />
    </main>
  );
}

const Loading = () => <p role="status" className="grid min-h-dvh place-items-center text-muted">Memuat…</p>;

export const router = createBrowserRouter(
  [
  {
    id: 'root',
    element: <Root />,
    errorElement: <CrashPage />,
    hydrateFallbackElement: <Loading />,
    children: [
      {
        element: <PublicLayout />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'katalog', element: <CatalogPage /> },
          { path: 'katalog/:kategori', element: <CategoryPage /> },
          { path: 'motor/:model', element: <ModelPage /> },
          { path: 'cari', element: <SearchPage /> },
          { path: 'harga', element: <PricesPage /> },
          { path: 'part/:partNumber', element: <PartPage /> },
          { path: 'tersimpan', element: <SavedPage /> },
          { path: 'tentang', element: <AboutPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
      { path: 'baca/:slug', lazy: async () => ({ Component: (await import('../features/viewer/viewer.tsx')).CatalogReaderPage }) },
      {
        path: 'admin/katalog/:id/pratinjau/:versionId',
        lazy: async () => ({ Component: (await import('../features/viewer/viewer.tsx')).PreviewPage }),
      },
    ],
  },
  ],
  {
    // Kode dashboard hanya diunduh ketika /admin dibuka.
    patchRoutesOnNavigation: async ({ path, patch }) => {
      if (!/^\/admin(\/|$)/.test(path)) return;
      const { adminRoutes } = await import('../features/admin/admin.tsx');
      patch('root', [{ path: 'admin', children: adminRoutes }]);
    },
  },
);
