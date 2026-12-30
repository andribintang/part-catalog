import { Wrench } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { Logo } from '../../components/logo.tsx';
import { EmptyState } from '../../components/ui/surface.tsx';
import { useConfig } from '../../lib/config.ts';
import { useConnectivity } from '../../lib/connectivity.ts';

/** Menggantikan halaman publik selama perbaikan. Dashboard dan pengelola yang sudah masuk tidak terpengaruh. */
export function MaintenanceGate({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { online } = useConnectivity();
  const maintenance = useConfig().data?.maintenance;
  // Saat offline, status di cache bisa sudah usang dan katalog tersimpan tetap boleh dibaca.
  if (!maintenance || !online || pathname.startsWith('/admin')) return children;
  if (maintenance.bypass) {
    return (
      <>
        <p role="status" className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-950">
          Mode perbaikan aktif. Pengunjung belum bisa membuka aplikasi.{' '}
          <Link to="/admin/pengaturan" className="font-semibold underline underline-offset-4">Pengaturan</Link>
        </p>
        {children}
      </>
    );
  }
  return (
    <main className="mx-auto grid min-h-dvh max-w-lg content-center gap-8 px-4 py-10">
      <div className="flex justify-center"><Logo /></div>
      <EmptyState icon={Wrench} title="Sedang dalam perbaikan">{maintenance.message}</EmptyState>
    </main>
  );
}
