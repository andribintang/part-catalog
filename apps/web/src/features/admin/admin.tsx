import type { RouteObject } from 'react-router';
import { NotFoundPage } from '../public/pages.tsx';
import { AccountPage } from './account.tsx';
import { ActivityPage } from './activity.tsx';
import { LoginPage } from './auth-pages.tsx';
import { AdminLayout, RequirePermission } from './layout.tsx';
import { OverviewPage } from './overview.tsx';
import { UsersPage } from './users.tsx';

// Nama berkas ini menentukan nama chunk "admin-*", yang dikecualikan dari precache PWA.
export const adminRoutes: RouteObject[] = [
  { path: 'login', element: <LoginPage /> },
  {
    element: <AdminLayout />,
    children: [
      { element: <RequirePermission permission="dashboard.view" />, children: [{ index: true, element: <OverviewPage /> }] },
      { element: <RequirePermission permission="users.manage" />, children: [{ path: 'pengguna', element: <UsersPage /> }] },
      { element: <RequirePermission permission="logs.view" />, children: [{ path: 'aktivitas', element: <ActivityPage /> }] },
      { path: 'akun', element: <AccountPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
