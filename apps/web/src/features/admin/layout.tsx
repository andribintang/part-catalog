import type { CurrentUser, Permission } from '@pkh/shared';
import { useMutation } from '@tanstack/react-query';
import { BarChart3, Bike, BookOpen, Cog, ExternalLink, History, LayoutDashboard, type LucideIcon, LogOut, Menu, Settings, Tag, UserRound, Users, X } from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useOutletContext } from 'react-router';
import { Logo } from '../../components/logo.tsx';
import { EmptyState, ErrorState } from '../../components/ui/surface.tsx';
import { api } from '../../lib/api.ts';
import { ForcedPasswordPage } from './auth-pages.tsx';
import { can, useSession, useSetSession } from './session.ts';

interface Item {
  to?: string;
  label: string;
  icon: LucideIcon;
  permission: Permission;
}

// Item tanpa `to` belum dibangun: ditampilkan sebagai "Segera", bukan tautan kosong.
const NAV: Item[] = [
  { to: '/admin', label: 'Ringkasan', icon: LayoutDashboard, permission: 'dashboard.view' },
  { to: '/admin/motor', label: 'Model motor', icon: Bike, permission: 'models.view' },
  { to: '/admin/katalog', label: 'Katalog PDF', icon: BookOpen, permission: 'catalogs.view' },
  { to: '/admin/part', label: 'Data part', icon: Cog, permission: 'parts.view' },
  { to: '/admin/harga', label: 'Daftar harga', icon: Tag, permission: 'prices.view' },
  { to: '/admin/statistik', label: 'Statistik', icon: BarChart3, permission: 'analytics.view' },
  { to: '/admin/pengguna', label: 'Pengguna', icon: Users, permission: 'users.manage' },
  { to: '/admin/aktivitas', label: 'Log aktivitas', icon: History, permission: 'logs.view' },
  { label: 'Pengaturan', icon: Settings, permission: 'settings.manage' },
];

const ROW = 'flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium';

function Sidebar({ user }: { user: CurrentUser }) {
  const setSession = useSetSession();
  const logout = useMutation({ mutationFn: () => api.post('/auth/logout'), onSuccess: () => setSession(null) });
  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto p-4">
      <Link to="/admin" className="hidden rounded-lg px-2 pt-1 lg:block">
        <Logo />
      </Link>
      <nav aria-label="Menu admin" className="flex-1 space-y-1">
        {NAV.filter((i) => can(user, i.permission)).map(({ to, label, icon: Icon }) =>
          to ? (
            <NavLink
              key={label}
              to={to}
              end={to === '/admin'}
              className={({ isActive }) => `${ROW} ${isActive ? 'bg-brand-50 text-brand-700' : 'text-zinc-700 hover:bg-canvas'}`}
            >
              <Icon className="size-5" aria-hidden /> {label}
            </NavLink>
          ) : (
            <span key={label} className={`${ROW} text-zinc-500`}>
              <Icon className="size-5" aria-hidden /> {label}
              <span className="ml-auto text-xs">Segera</span>
            </span>
          ),
        )}
      </nav>
      <div className="space-y-1 border-t border-line pt-4">
        <NavLink to="/admin/akun" className={({ isActive }) => `${ROW} ${isActive ? 'bg-brand-50 text-brand-700' : 'text-zinc-700 hover:bg-canvas'}`}>
          <UserRound className="size-5 shrink-0" aria-hidden />
          <span className="min-w-0 py-1.5">
            <span className="block truncate">{user.name}</span>
            <span className="block text-xs font-normal text-muted">{user.role.name}</span>
          </span>
        </NavLink>
        <Link to="/" className={`${ROW} text-zinc-700 hover:bg-canvas`}>
          <ExternalLink className="size-5" aria-hidden /> Lihat situs
        </Link>
        <button type="button" disabled={logout.isPending} onClick={() => logout.mutate()} className={`${ROW} text-zinc-700 hover:bg-canvas`}>
          <LogOut className="size-5" aria-hidden /> Keluar
        </button>
        {logout.error && <p role="alert" className="px-3 text-sm text-red-700">{logout.error.message}</p>}
      </div>
    </div>
  );
}

export function AdminLayout() {
  const { pathname } = useLocation();
  const { data: user, error, refetch } = useSession();
  // Menyimpan halaman tempat menu dibuka: berpindah halaman otomatis menutupnya.
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const open = menuPath === pathname;

  if (user === undefined) {
    return error ? (
      <main className="mx-auto max-w-lg p-4 pt-20"><ErrorState error={error} onRetry={() => void refetch()} /></main>
    ) : (
      <p role="status" className="grid min-h-dvh place-items-center text-muted">Memuat…</p>
    );
  }
  if (user === null) return <Navigate to="/admin/login" state={{ from: pathname }} replace />;
  if (user.mustChangePassword) return <ForcedPasswordPage />;

  return (
    <div className="min-h-dvh lg:pl-64">
      <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-line bg-white px-4 lg:hidden">
        <Logo />
        <button type="button" aria-expanded={open} aria-label={open ? 'Tutup menu' : 'Buka menu'} onClick={() => setMenuPath(open ? null : pathname)} className="-mr-2 grid size-11 place-items-center rounded-xl hover:bg-canvas">
          {open ? <X className="size-6" aria-hidden /> : <Menu className="size-6" aria-hidden />}
        </button>
      </header>
      <aside className={`fixed inset-x-0 top-16 bottom-0 z-10 bg-white lg:inset-x-auto lg:top-0 lg:left-0 lg:block lg:w-64 lg:border-r lg:border-line ${open ? 'block' : 'hidden'}`}>
        <Sidebar user={user} />
      </aside>
      <main className="mx-auto max-w-5xl px-4 py-6 lg:px-8 lg:py-10">
        <Outlet context={user} />
      </main>
    </div>
  );
}

export const useCurrentUser = () => useOutletContext<CurrentUser>();

export function RequirePermission({ permission }: { permission: Permission }) {
  const user = useCurrentUser();
  return can(user, permission) ? (
    <Outlet context={user} />
  ) : (
    <EmptyState icon={UserRound} title="Tidak ada akses">
      Role {user.role.name} tidak memiliki akses ke halaman ini. Hubungi Super Admin bila Anda memerlukannya.
    </EmptyState>
  );
}
