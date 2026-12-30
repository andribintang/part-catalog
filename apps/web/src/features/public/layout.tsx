import { BookOpen, Bookmark, CloudOff, House, Search, Tag } from 'lucide-react';
import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { Logo } from '../../components/logo.tsx';
import { SearchForm } from '../../components/search-form.tsx';
import { useBrand, useConfig } from '../../lib/config.ts';
import { useConnectivity } from '../../lib/connectivity.ts';
import { formatDateTime } from '../../lib/format.ts';
import { syncOffline } from '../../lib/offline.ts';
import { syncPush } from '../../lib/push.ts';

const NAV = [
  { to: '/', label: 'Beranda', icon: House },
  { to: '/katalog', label: 'Katalog', icon: BookOpen },
  { to: '/cari', label: 'Cari', icon: Search },
  { to: '/harga', label: 'Harga', icon: Tag },
  { to: '/tersimpan', label: 'Tersimpan', icon: Bookmark },
];

function OfflineBanner() {
  const { online, savedAt } = useConnectivity();
  if (online && savedAt === null) return null;
  return (
    <p role="status" className="flex items-center justify-center gap-2 bg-ink px-4 py-2 text-center text-sm text-white">
      <CloudOff className="size-4 shrink-0" aria-hidden />
      {savedAt ? `Offline. Menampilkan data tersimpan per ${formatDateTime(savedAt)}.` : 'Anda sedang offline.'}
    </p>
  );
}

export function PublicLayout() {
  const { pathname } = useLocation();
  useEffect(() => void syncOffline(), []);
  const { appName } = useBrand();
  const pushKey = useConfig().data?.pushKey;
  useEffect(() => {
    if (pushKey) void syncPush(pushKey).catch(() => {});
  }, [pushKey]);
  const hasOwnSearch = pathname === '/' || pathname === '/cari';
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip">
      <a href="#konten" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3">
        Langsung ke konten
      </a>
      <OfflineBanner />
      <header className="sticky top-0 z-20 bg-carbon text-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4">
          <Link to="/" aria-label={`${appName}, beranda`} className="shrink-0 rounded-lg">
            <Logo dark />
          </Link>
          <nav aria-label="Menu utama" className="hidden gap-1 md:flex">
            {NAV.filter((n) => n.to !== '/cari').map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.to === '/'}
                className={({ isActive }) =>
                  `relative flex h-16 items-center px-3.5 text-sm font-semibold after:absolute after:inset-x-2 after:bottom-0 after:h-1 after:-skew-x-24 ${isActive ? 'text-white after:bg-brand-500' : 'text-zinc-300 hover:text-white hover:after:bg-carbon-line'}`
                }
              >
                {n.label}
              </NavLink>
            ))}
          </nav>
          {!hasOwnSearch && (
            <div className="ml-auto hidden w-full max-w-xs md:block">
              <SearchForm />
            </div>
          )}
        </div>
        <div className="livery h-1" aria-hidden />
      </header>

      <main id="konten" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:py-10">
        <Outlet />
      </main>

      <footer className="border-t border-line bg-white pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-6 text-sm text-muted">
          <p>Versi {__APP_VERSION__}</p>
          <Link to="/tentang" className="-my-3 inline-flex min-h-11 items-center font-medium text-ink underline-offset-4 hover:underline">
            Tentang aplikasi
          </Link>
        </div>
      </footer>

      <nav
        aria-label="Menu bawah"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-carbon-line bg-carbon pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <ul className="grid grid-cols-5">
          {NAV.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  `relative flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium before:absolute before:top-0 before:h-1 before:w-10 before:-skew-x-24 ${isActive ? 'text-white before:bg-brand-500' : 'text-zinc-400'}`
                }
              >
                <Icon className="size-5.5" aria-hidden />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
