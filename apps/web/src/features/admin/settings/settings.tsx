import type { AdminSettings, Settings } from '@pkh/shared';
import { type ReactNode, useEffect, useState } from 'react';
import { Button } from '../../../components/ui/button.tsx';
import { ConfirmButton } from '../../../components/ui/confirm-button.tsx';
import { TextField } from '../../../components/ui/field.tsx';
import { Badge, Card, ErrorState, FormError, PageHeader, Skeleton } from '../../../components/ui/surface.tsx';
import { useTitle } from '../../../lib/use-title.ts';
import { fieldsOf, formMessage } from '../auth-pages.tsx';
import { PhotoCard } from '../photo-card.tsx';
import { BackupSection } from './backups.tsx';
import { useRefreshSettings, useSaveSettings, useSettings } from './queries.ts';
import { Toggle } from './toggle.tsx';

type TextKey = { [K in keyof Settings]: Settings[K] extends string ? K : never }[keyof Settings];
interface Field {
  name: TextKey;
  label: string;
  hint?: string;
  type?: string;
}

/** Kumpulan isian teks dengan satu tombol simpan. */
function TextSection({ title, note, settings, fields, children }: { title: string; note?: string; settings: AdminSettings; fields: Field[]; children?: ReactNode }) {
  const save = useSaveSettings();
  const [saved, setSaved] = useState(false);
  const errors = fieldsOf(save.error);
  return (
    <Card className="p-5">
      <h2 className="text-lg font-bold">{title}</h2>
      {note && <p className="mt-1 text-sm text-muted">{note}</p>}
      <form
        noValidate
        className="mt-4 space-y-4"
        onChange={() => setSaved(false)}
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate(Object.fromEntries(new FormData(e.currentTarget)), { onSuccess: () => setSaved(true) });
        }}
      >
        <FormError>{formMessage(save.error)}</FormError>
        {fields.map(({ name, ...field }) => <TextField key={name} name={name} defaultValue={settings[name]} error={errors[name]} {...field} />)}
        <div className="flex items-center gap-4">
          <Button type="submit" loading={save.isPending}>Simpan</Button>
          {saved && <span role="status" className="text-sm font-medium text-emerald-800">Tersimpan</span>}
        </div>
      </form>
      {children}
    </Card>
  );
}

function UploadSection({ settings }: { settings: AdminSettings }) {
  const save = useSaveSettings();
  const [saved, setSaved] = useState(false);
  return (
    <Card className="p-5">
      <h2 className="text-lg font-bold">Unggahan PDF</h2>
      <form
        noValidate
        className="mt-4 space-y-4"
        onChange={() => setSaved(false)}
        onSubmit={(e) => {
          e.preventDefault();
          const value = String(new FormData(e.currentTarget).get('uploadMaxMb')).trim();
          save.mutate({ uploadMaxMb: value ? Number(value) : null }, { onSuccess: () => setSaved(true) });
        }}
      >
        <FormError>{formMessage(save.error)}</FormError>
        <TextField label="Ukuran maksimal (MB)" name="uploadMaxMb" inputMode="numeric" defaultValue={settings.uploadMaxMb ?? ''} hint={`Kosongkan untuk memakai batas server, ${settings.serverUploadMaxMb} MB.`} error={fieldsOf(save.error).uploadMaxMb} />
        <div className="flex items-center gap-4">
          <Button type="submit" loading={save.isPending}>Simpan</Button>
          {saved && <span role="status" className="text-sm font-medium text-emerald-800">Tersimpan</span>}
        </div>
      </form>
    </Card>
  );
}

function MaintenanceSection({ settings }: { settings: AdminSettings }) {
  const toggle = useSaveSettings();
  return (
    <TextSection
      title="Mode perbaikan"
      note="Menutup halaman publik untuk pengunjung. Dashboard tetap bisa dipakai, dan pengguna yang sudah masuk tetap bisa membuka halaman publik."
      settings={settings}
      fields={[{ name: 'maintenanceMessage', label: 'Pesan untuk pengunjung (opsional)', hint: 'Misalnya kapan aplikasi bisa dibuka kembali.' }]}
    >
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-4">
        {settings.maintenance ? <Badge tone="warning">Aktif, pengunjung tidak bisa masuk</Badge> : <Badge tone="success">Tidak aktif</Badge>}
        {settings.maintenance ? (
          <Button loading={toggle.isPending} onClick={() => toggle.mutate({ maintenance: false })}>Buka kembali aplikasi</Button>
        ) : (
          <ConfirmButton label="Aktifkan mode perbaikan" confirmLabel="Ya, tutup untuk pengunjung" loading={toggle.isPending} onConfirm={() => toggle.mutate({ maintenance: true })} />
        )}
      </div>
      <FormError>{toggle.error?.message}</FormError>
    </TextSection>
  );
}

const Preview = ({ src, empty, className }: { src: string | null; empty: string; className: string }) => (
  <div className="grid h-28 place-items-center rounded-xl bg-canvas p-4">
    {src ? <img src={src} alt="" className={className} /> : <span className="text-sm text-muted">{empty}</span>}
  </div>
);

export function SettingsPage() {
  useTitle('Pengaturan');
  const { data, error, refetch } = useSettings();
  const refresh = useRefreshSettings();
  const ready = !!data;
  useEffect(() => {
    if (ready && window.location.hash === '#backup') document.getElementById('backup')?.scrollIntoView();
  }, [ready]);
  if (error && !data) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) return <Skeleton className="h-96" />;
  return (
    <div className="max-w-3xl xl:max-w-none">
      <PageHeader title="Pengaturan" />
      <div className="grid gap-4 xl:grid-cols-2 xl:items-start">
        <div className="min-w-0 space-y-4">
          <TextSection
            title="Identitas aplikasi"
            settings={data}
            fields={[
              { name: 'appName', label: 'Nama aplikasi', hint: 'Tampil di judul halaman, hasil pencarian Google, dan pratinjau tautan.' },
              { name: 'shortName', label: 'Nama pendek', hint: 'Tampil di bawah ikon pada layar utama HP. Maksimal 15 karakter.' },
              { name: 'description', label: 'Deskripsi', hint: 'Tampil di hasil pencarian Google dan pratinjau tautan.' },
            ]}
          >
            <div className="mt-4 border-t border-line pt-2">
              <Toggle settings={data} name="searchIndexing" label="Izinkan Google menampilkan aplikasi ini" note="Matikan selama data belum siap untuk umum." />
            </div>
          </TextSection>
          <div className="grid gap-4 sm:grid-cols-2">
            <PhotoCard title="Logo" noun="logo" photo={data.logo} path="/admin/settings/images/logo" canEdit onChanged={refresh}>
              <Preview src={data.logo} empty="Memakai logo bawaan" className="max-h-16 max-w-full object-contain" />
            </PhotoCard>
            <PhotoCard title="Ikon aplikasi" noun="ikon" photo={data.icon} path="/admin/settings/images/icon" canEdit onChanged={refresh}>
              <Preview src={data.icon ?? '/icon-192.png'} empty="" className="size-20 rounded-2xl" />
              <p className="mt-3 text-sm text-muted">Persegi, sebaiknya 512 x 512 piksel. Dipakai di tab browser, layar utama HP, dan notifikasi.</p>
            </PhotoCard>
          </div>
          <TextSection
            title="Informasi perusahaan"
            note="Tampil di halaman Tentang. Isian yang kosong tidak ditampilkan."
            settings={data}
            fields={[
              { name: 'companyName', label: 'Nama perusahaan' },
              { name: 'companyAddress', label: 'Alamat' },
              { name: 'companyPhone', label: 'Telepon', type: 'tel' },
              { name: 'companyEmail', label: 'Email', type: 'email' },
            ]}
          />
        </div>
        <div className="min-w-0 space-y-4">
          <UploadSection settings={data} />
          <Card className="p-5">
            <h2 className="text-lg font-bold">Notifikasi</h2>
            {!data.pushConfigured && <p className="mt-1 text-sm text-muted">Belum aktif karena kunci VAPID belum diisi di server.</p>}
            <Toggle settings={data} name="notifyCatalogs" label="Kabari pelanggan saat katalog terbit atau diganti" disabled={!data.pushConfigured} />
            <Toggle settings={data} name="notifyPrices" label="Kabari pelanggan saat daftar harga terbit" disabled={!data.pushConfigured} />
          </Card>
          <MaintenanceSection settings={data} />
          <BackupSection settings={data} />
        </div>
      </div>
    </div>
  );
}
