import type { AdminCatalogDetail } from '@pkh/shared';
import { useMutation } from '@tanstack/react-query';
import { ChevronLeft, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Button, buttonClass } from '../../../components/ui/button.tsx';
import { ConfirmButton } from '../../../components/ui/confirm-button.tsx';
import { SelectField, TextField } from '../../../components/ui/field.tsx';
import { Card, ErrorState, FormError, PageHeader, Skeleton } from '../../../components/ui/surface.tsx';
import { ApiError, api } from '../../../lib/api.ts';
import { numberOrNull } from '../../../lib/form.ts';
import { useTitle } from '../../../lib/use-title.ts';
import { Cover } from '../../public/catalogs.tsx';
import { NotFoundPage } from '../../public/pages.tsx';
import { fieldsOf, formMessage } from '../auth-pages.tsx';
import { useCurrentUser } from '../layout.tsx';
import { useAdminModel } from '../motorcycles/queries.ts';
import { PhotoCard } from '../photo-card.tsx';
import { can } from '../session.ts';
import { StatusBadge } from './catalogs.tsx';
import { useAdminCatalog, useModelOptions, useRefreshCatalogs } from './queries.ts';
import { VersionSection } from './versions.tsx';

const BackLink = () => (
  <Link to="/admin/katalog" className="mb-2 -ml-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-muted hover:text-ink">
    <ChevronLeft className="size-4" aria-hidden /> Katalog PDF
  </Link>
);

function VariantChoices({ modelId, selected }: { modelId: string; selected: number[] }) {
  const { data } = useAdminModel(modelId);
  if (!data?.variants.length) return null;
  return (
    <fieldset>
      <legend className="text-sm font-medium">Varian yang tercakup</legend>
      <p className="mb-2 text-sm text-muted">Kosongkan bila berlaku untuk semua varian.</p>
      <div className="grid gap-x-4 sm:grid-cols-2">
        {data.variants.map((v) => (
          <label key={v.id} className="flex min-h-11 items-center gap-3">
            <input type="checkbox" name="variantIds" value={v.id} defaultChecked={selected.includes(v.id)} className="size-5 accent-brand-600" />
            {v.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function CatalogForm({ catalog, canEdit, onSaved }: { catalog?: AdminCatalogDetail; canEdit: boolean; onSaved: (c: AdminCatalogDetail) => void }) {
  const refresh = useRefreshCatalogs();
  const [modelId, setModelId] = useState(String(catalog?.model.id ?? ''));
  const [modelQuery, setModelQuery] = useState('');
  const [saved, setSaved] = useState(false);
  const { data: models, error, refetch } = useModelOptions(modelQuery.trim());
  const save = useMutation({
    mutationFn: (body: object) => (catalog ? api.patch<AdminCatalogDetail>(`/admin/catalogs/${catalog.id}`, body) : api.post<AdminCatalogDetail>('/admin/catalogs', body)),
    onSuccess: (result) => {
      void refresh();
      setSaved(true);
      onSaved(result);
    },
  });
  const fields = fieldsOf(save.error);
  if (error && !models) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!models) return <Skeleton className="h-96" />;
  const chosenListed = models.data.some((m) => String(m.id) === modelId);
  return (
    <Card className="p-5">
      <form
        noValidate
        onChange={() => setSaved(false)}
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          save.mutate({
            modelId: Number(modelId),
            title: form.get('title'),
            periodStart: numberOrNull(form.get('periodStart')),
            periodEnd: numberOrNull(form.get('periodEnd')),
            allowDownload: form.get('allowDownload') === 'on',
            variantIds: form.getAll('variantIds').map(Number),
          });
        }}
      >
        <fieldset disabled={!canEdit} className="space-y-4">
          <FormError>{formMessage(save.error)}</FormError>
          <TextField label="Judul katalog" name="title" defaultValue={catalog?.title} error={fields.title} />
          {models.meta.totalPages > 1 || modelQuery ? (
            <TextField label="Saring daftar model" type="search" value={modelQuery} onChange={(e) => setModelQuery(e.target.value)} />
          ) : null}
          <SelectField
            label="Model motor"
            value={modelId}
            onChange={(e) => setModelId(e.target.value)}
            error={fields.modelId ?? fields.variantIds}
            hint={models.data.length || modelQuery ? undefined : <Link to="/admin/motor/baru" className="font-medium underline">Tambahkan model motor terlebih dahulu.</Link>}
          >
            <option value="" disabled>Pilih model</option>
            {catalog && modelId === String(catalog.model.id) && !chosenListed && <option value={modelId}>{catalog.model.name}</option>}
            {models.data.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </SelectField>
          {modelId && <VariantChoices key={modelId} modelId={modelId} selected={catalog?.variants.map((v) => v.id) ?? []} />}
          <div className="grid grid-cols-2 gap-4">
            <TextField label="Tahun awal" name="periodStart" inputMode="numeric" defaultValue={catalog?.periodStart ?? ''} error={fields.periodStart} />
            <TextField label="Tahun akhir" name="periodEnd" inputMode="numeric" defaultValue={catalog?.periodEnd ?? ''} error={fields.periodEnd} />
          </div>
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" name="allowDownload" defaultChecked={catalog?.allowDownload ?? true} className="size-5 accent-brand-600" />
            Izinkan pengunjung mengunduh PDF
          </label>
        </fieldset>
        {canEdit && (
          <div className="mt-5 flex items-center gap-4">
            <Button type="submit" loading={save.isPending}>{catalog ? 'Simpan perubahan' : 'Simpan dan lanjutkan'}</Button>
            {saved && catalog && <span role="status" className="text-sm font-medium text-emerald-800">Tersimpan</span>}
          </div>
        )}
      </form>
    </Card>
  );
}

function CoverSection({ catalog, canEdit }: { catalog: AdminCatalogDetail; canEdit: boolean }) {
  const refresh = useRefreshCatalogs();
  return (
    <PhotoCard title="Gambar sampul" noun="gambar" photo={catalog.hasPhoto} path={`/admin/catalogs/${catalog.id}/photo`} canEdit={canEdit} onChanged={refresh}>
      <Cover url={catalog.coverUrl} className="w-full" />
      <p className="mt-3 text-sm text-muted">
        {catalog.hasPhoto ? 'Memakai gambar yang Anda unggah.' : catalog.coverUrl ? 'Memakai halaman pertama PDF, karena belum ada gambar yang diunggah.' : 'Tanpa gambar, halaman pertama PDF yang ditampilkan.'} Sebaiknya mendatar 16:9.
      </p>
    </PhotoCard>
  );
}

function PublishSection({ catalog }: { catalog: AdminCatalogDetail }) {
  const user = useCurrentUser();
  const navigate = useNavigate();
  const refresh = useRefreshCatalogs();
  const published = catalog.status === 'published';
  const ready = catalog.processStatus === 'ready';
  const toggle = useMutation({ mutationFn: () => api.post(`/admin/catalogs/${catalog.id}/${published ? 'unpublish' : 'publish'}`), onSuccess: refresh });
  const remove = useMutation({
    mutationFn: () => api.delete(`/admin/catalogs/${catalog.id}`),
    onSuccess: async () => {
      await navigate('/admin/katalog', { replace: true });
      void refresh();
    },
  });
  return (
    <Card className="space-y-3 p-5">
      <h2 className="flex items-center justify-between text-lg font-bold">
        Publikasi <StatusBadge status={catalog.status} />
      </h2>
      <p className="text-sm text-muted">
        {published ? 'Katalog ini bisa dibuka semua orang.' : ready ? 'Periksa pratinjau sebelum mempublikasikan.' : 'Unggah PDF dan tunggu sampai selesai diproses.'}
      </p>
      <FormError>{(toggle.error ?? remove.error)?.message}</FormError>
      {published && (
        <Link to={`/baca/${catalog.slug}`} className={`${buttonClass('secondary')} w-full`}>
          <ExternalLink className="size-4" aria-hidden /> Buka halaman publik
        </Link>
      )}
      {can(user, 'catalogs.publish') &&
        (published ? (
          <ConfirmButton label="Batalkan publikasi" confirmLabel="Ya, sembunyikan dari publik" loading={toggle.isPending} onConfirm={() => toggle.mutate()} className="w-full" />
        ) : (
          <Button className="w-full" disabled={!ready} loading={toggle.isPending} onClick={() => toggle.mutate()}>Publikasikan</Button>
        ))}
      {can(user, 'catalogs.delete') && !published && (
        <ConfirmButton label="Hapus katalog" confirmLabel="Ya, hapus permanen" loading={remove.isPending} onConfirm={() => remove.mutate()} className="w-full" />
      )}
    </Card>
  );
}

export function NewCatalogPage() {
  useTitle('Tambah katalog');
  const navigate = useNavigate();
  return (
    <div className="max-w-2xl">
      <BackLink />
      <PageHeader title="Tambah katalog" description="PDF dan gambar sampul diunggah setelah data ini disimpan." />
      <CatalogForm canEdit onSaved={(c) => void navigate(`/admin/katalog/${c.id}`, { replace: true })} />
    </div>
  );
}

export function CatalogEditPage() {
  const { id = '' } = useParams();
  const user = useCurrentUser();
  const { data: catalog, error, refetch } = useAdminCatalog(id);
  useTitle(catalog?.title);
  if (error && !catalog) {
    if (error instanceof ApiError && [404, 422].includes(error.status)) return <NotFoundPage />;
    return <ErrorState error={error} onRetry={() => void refetch()} />;
  }
  if (!catalog) return <Skeleton className="h-96" />;
  const canEdit = can(user, 'catalogs.update') && (catalog.status === 'draft' || can(user, 'catalogs.publish'));
  return (
    <>
      <BackLink />
      <PageHeader title={catalog.title} description={catalog.model.name} />
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_18rem]">
        <div className="space-y-5 lg:order-1">
          <VersionSection catalog={catalog} canEdit={canEdit} />
          <CatalogForm key={catalog.id} catalog={catalog} canEdit={canEdit} onSaved={() => {}} />
        </div>
        <div className="space-y-5 lg:order-2">
          <PublishSection catalog={catalog} />
          <CoverSection catalog={catalog} canEdit={canEdit} />
        </div>
      </div>
    </>
  );
}
