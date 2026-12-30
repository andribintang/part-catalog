import type { RouteObject } from 'react-router';
import { NotFoundPage } from '../public/pages.tsx';
import { AccountPage } from './account.tsx';
import { ActivityPage } from './activity.tsx';
import { AnalyticsPage } from './analytics.tsx';
import { LoginPage } from './auth-pages.tsx';
import { CatalogEditPage, NewCatalogPage } from './catalogs/catalog-edit.tsx';
import { CatalogsPage } from './catalogs/catalogs.tsx';
import { AdminLayout, RequirePermission } from './layout.tsx';
import { CategoriesPage } from './motorcycles/categories.tsx';
import { ModelEditPage, NewModelPage } from './motorcycles/model-edit.tsx';
import { ModelsPage } from './motorcycles/models.tsx';
import { OverviewPage } from './overview.tsx';
import { PartCategoriesPage } from './parts/part-categories.tsx';
import { NewPartPage, PartEditPage } from './parts/part-edit.tsx';
import { SearchSynonymsPage } from './parts/search-synonyms.tsx';
import { PartsPage } from './parts/parts.tsx';
import { ImportPage } from './prices/import-page.tsx';
import { PriceListPage } from './prices/price-list-detail.tsx';
import { NewPriceListPage, PriceListsPage } from './prices/price-lists.tsx';
import { SettingsPage } from './settings/settings.tsx';
import { UsersPage } from './users.tsx';

// Nama berkas ini menentukan nama chunk "admin-*", yang dikecualikan dari precache PWA.
export const adminRoutes: RouteObject[] = [
  { path: 'login', element: <LoginPage /> },
  {
    element: <AdminLayout />,
    children: [
      { element: <RequirePermission permission="dashboard.view" />, children: [{ index: true, element: <OverviewPage /> }] },
      { element: <RequirePermission permission="analytics.view" />, children: [{ path: 'statistik', element: <AnalyticsPage /> }] },
      { element: <RequirePermission permission="settings.manage" />, children: [{ path: 'pengaturan', element: <SettingsPage /> }] },
      { element: <RequirePermission permission="users.manage" />, children: [{ path: 'pengguna', element: <UsersPage /> }] },
      { element: <RequirePermission permission="logs.view" />, children: [{ path: 'aktivitas', element: <ActivityPage /> }] },
      {
        path: 'motor',
        element: <RequirePermission permission="models.view" />,
        children: [
          { index: true, element: <ModelsPage /> },
          { path: 'kategori', element: <CategoriesPage /> },
          { path: ':id', element: <ModelEditPage /> },
          { element: <RequirePermission permission="models.create" />, children: [{ path: 'baru', element: <NewModelPage /> }] },
        ],
      },
      {
        path: 'katalog',
        element: <RequirePermission permission="catalogs.view" />,
        children: [
          { index: true, element: <CatalogsPage /> },
          { path: ':id', element: <CatalogEditPage /> },
          { element: <RequirePermission permission="catalogs.create" />, children: [{ path: 'baru', element: <NewCatalogPage /> }] },
        ],
      },
      {
        path: 'part',
        element: <RequirePermission permission="parts.view" />,
        children: [
          { index: true, element: <PartsPage /> },
          { path: 'kategori', element: <PartCategoriesPage /> },
          { path: 'istilah', element: <SearchSynonymsPage /> },
          { path: ':id', element: <PartEditPage /> },
          { element: <RequirePermission permission="parts.create" />, children: [{ path: 'baru', element: <NewPartPage /> }] },
        ],
      },
      {
        path: 'harga',
        element: <RequirePermission permission="prices.view" />,
        children: [
          { index: true, element: <PriceListsPage /> },
          { path: ':id', element: <PriceListPage /> },
          { path: 'impor/:id', element: <ImportPage /> },
          { element: <RequirePermission permission="prices.update" />, children: [{ path: 'baru', element: <NewPriceListPage /> }] },
        ],
      },
      { path: 'akun', element: <AccountPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
