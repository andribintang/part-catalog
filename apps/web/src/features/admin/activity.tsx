import type { ActivityRow } from '@pkh/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { History } from 'lucide-react';
import { useState } from 'react';
import { Pagination } from '../../components/ui/pagination.tsx';
import { Card, EmptyState, ErrorState, PageHeader, Skeleton } from '../../components/ui/surface.tsx';
import { api } from '../../lib/api.ts';
import { formatDateTime } from '../../lib/format.ts';
import { useTitle } from '../../lib/use-title.ts';

const LABELS: Record<string, string> = {
  'auth.login': 'Masuk ke dashboard',
  'auth.login_failed': 'Gagal masuk',
  'auth.logout': 'Keluar',
  'auth.password_changed': 'Mengganti kata sandi',
  'category.created': 'Menambah kategori motor',
  'category.updated': 'Mengubah kategori motor',
  'category.deleted': 'Menghapus kategori motor',
  'model.created': 'Menambah model motor',
  'model.updated': 'Mengubah model motor',
  'model.deleted': 'Menghapus model motor',
  'model.photo_updated': 'Mengganti foto model motor',
  'model.photo_removed': 'Menghapus foto model motor',
  'variant.created': 'Menambah varian',
  'variant.updated': 'Mengubah varian',
  'variant.deleted': 'Menghapus varian',
  'catalog.created': 'Menambah katalog',
  'catalog.updated': 'Mengubah katalog',
  'catalog.deleted': 'Menghapus katalog',
  'catalog.photo_updated': 'Mengganti gambar sampul katalog',
  'catalog.photo_removed': 'Menghapus gambar sampul katalog',
  'catalog.published': 'Mempublikasikan katalog',
  'catalog.unpublished': 'Membatalkan publikasi katalog',
  'catalog.version_uploaded': 'Mengunggah PDF katalog',
  'catalog.parts_page_changed': 'Mengubah awal daftar part katalog',
  'catalog.version_activated': 'Mengganti versi katalog',
  'catalog.version_deleted': 'Menghapus versi katalog',
  'catalog.ocr_requested': 'Menjalankan OCR katalog',
  'part.created': 'Menambah part',
  'part.updated': 'Mengubah part',
  'part.deleted': 'Menghapus part',
  'part.photo_updated': 'Mengganti foto part',
  'part.photo_removed': 'Menghapus foto part',
  'part.compatibility_updated': 'Mengubah kecocokan part',
  'part_category.created': 'Menambah kategori part',
  'part_category.updated': 'Mengubah kategori part',
  'part_category.deleted': 'Menghapus kategori part',
  'search_synonym.created': 'Menambah istilah pencarian',
  'search_synonym.updated': 'Mengubah istilah pencarian',
  'search_synonym.deleted': 'Menghapus istilah pencarian',
  'price_list.created': 'Membuat daftar harga',
  'price_list.updated': 'Mengubah daftar harga',
  'price_list.deleted': 'Menghapus draft harga',
  'price_list.published': 'Mempublikasikan harga',
  'price_list.unpublished': 'Membatalkan publikasi harga',
  'price_list.item_saved': 'Mengisi harga manual',
  'price_list.item_removed': 'Mengeluarkan part dari daftar harga',
  'price_list.missing_deactivated': 'Menonaktifkan part di luar daftar',
  'price_list.file_uploaded': 'Mengunggah file harga',
  'price_list.imported': 'Mengimpor harga ke draft',
  'settings.price_export': 'Mengubah izin unduh harga',
  'settings.updated': 'Mengubah pengaturan',
  'settings.maintenance_on': 'Mengaktifkan mode perbaikan',
  'settings.maintenance_off': 'Menonaktifkan mode perbaikan',
  'settings.logo_updated': 'Mengganti logo',
  'settings.logo_removed': 'Menghapus logo',
  'settings.icon_updated': 'Mengganti ikon aplikasi',
  'settings.icon_removed': 'Menghapus ikon aplikasi',
  'backup.requested': 'Membuat backup',
  'backup.downloaded': 'Mengunduh backup',
  'user.created': 'Menambah pengguna',
  'user.updated': 'Mengubah pengguna',
  'user.password_reset': 'Mereset kata sandi pengguna',
};

export function ActivityList({ limit, paginate }: { limit: number; paginate?: boolean }) {
  const [page, setPage] = useState(1);
  const { data, error, refetch } = useQuery({
    queryKey: ['admin', 'activity', limit, page],
    queryFn: () => api.page<ActivityRow>(`/admin/activity-logs?limit=${limit}&page=${page}`),
    placeholderData: keepPreviousData,
  });
  if (error && !data) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) return <Skeleton className="h-64" />;
  if (!data.data.length) return <EmptyState icon={History} title="Belum ada aktivitas" />;
  return (
    <>
      <Card>
        <ul className="divide-y divide-line">
          {data.data.map((r) => (
            <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-5 py-3.5 text-sm">
              <span>
                <span className="font-medium">{LABELS[r.action] ?? r.action}</span>
                <span className="text-muted">
                  {r.entityId !== null && ` #${r.entityId}`} oleh {r.userName ?? 'pengguna terhapus'}
                </span>
              </span>
              <time dateTime={r.createdAt} className="text-muted">{formatDateTime(r.createdAt)}</time>
            </li>
          ))}
        </ul>
      </Card>
      {paginate && <Pagination meta={data.meta} onPage={setPage} />}
    </>
  );
}

export function ActivityPage() {
  useTitle('Log aktivitas');
  return (
    <>
      <PageHeader title="Log aktivitas" description="Catatan tindakan pengguna di dashboard." />
      <ActivityList limit={25} paginate />
    </>
  );
}
