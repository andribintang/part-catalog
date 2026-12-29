import { type AdminModelDetail, PHOTO_MAX_MB } from '@pkh/shared';
import { useMutation } from '@tanstack/react-query';
import { ChevronLeft, ExternalLink, ImageUp } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { MotorPhoto } from '../../../components/motor-photo.tsx';
import { Button, buttonClass } from '../../../components/ui/button.tsx';
import { ConfirmButton } from '../../../components/ui/confirm-button.tsx';
import { SelectField, TextField } from '../../../components/ui/field.tsx';
import { Badge, Card, ErrorState, FormError, PageHeader, Skeleton } from '../../../components/ui/surface.tsx';
import { ApiError, api } from '../../../lib/api.ts';
import { numberOrNull } from '../../../lib/form.ts';
import { useTitle } from '../../../lib/use-title.ts';
import { NotFoundPage } from '../../public/pages.tsx';
import { fieldsOf, formMessage } from '../auth-pages.tsx';
import { useCurrentUser } from '../layout.tsx';
import { can } from '../session.ts';
import { useAdminCategories, useAdminModel, useRefreshMotorcycles } from './queries.ts';
import { VariantSection } from './variants.tsx';

const BackLink = () => (
  <Link to="/admin/motor" className="mb-2 -ml-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-muted hover:text-ink">
    <ChevronLeft className="size-4" aria-hidden /> Model motor
  </Link>
);

function ModelForm({ model, onSaved }: { model?: AdminModelDetail; onSaved: (model: AdminModelDetail) => void }) {
  const user = useCurrentUser();
  const refresh = useRefreshMotorcycles();
  const { data: categories, error, refetch } = useAdminCategories();
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: (body: object) =>
      model ? api.patch<AdminModelDetail>(`/admin/models/${model.id}`, body) : api.post<AdminModelDetail>('/admin/models', body),
    onSuccess: (result) => {
      void refresh();
      setSaved(true);
      onSaved(result);
    },
  });
  const fields = fieldsOf(save.error);
  const readOnly = !can(user, model ? 'models.update' : 'models.create');
  if (error && !categories) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!categories) return <Skeleton className="h-96" />;
  return (
    <Card className="p-5">
      <form
        noValidate
        onChange={() => setSaved(false)}
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          save.mutate({
            categoryId: Number(form.get('categoryId')),
            name: form.get('name'),
            modelCode: form.get('modelCode'),
            engineCc: numberOrNull(form.get('engineCc')),
            yearStart: numberOrNull(form.get('yearStart')),
            yearEnd: numberOrNull(form.get('yearEnd')),
            isActive: form.get('isActive') === 'true',
          });
        }}
      >
        <fieldset disabled={readOnly} className="space-y-4">
          <FormError>{formMessage(save.error)}</FormError>
          <TextField label="Nama model" name="name" defaultValue={model?.name} error={fields.name} />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField label="Kategori" name="categoryId" defaultValue={model?.category.id ?? ''} error={fields.categoryId}>
              <option value="" disabled>Pilih kategori</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </SelectField>
            <TextField label="Kode model (opsional)" name="modelCode" defaultValue={model?.modelCode ?? ''} error={fields.modelCode} />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField label="Kapasitas mesin (cc)" name="engineCc" inputMode="decimal" defaultValue={model?.engineCc ?? ''} hint="Kosongkan untuk motor listrik." error={fields.engineCc} />
            <TextField label="Tahun mulai" name="yearStart" inputMode="numeric" defaultValue={model?.yearStart ?? ''} error={fields.yearStart} />
            <TextField label="Tahun akhir" name="yearEnd" inputMode="numeric" defaultValue={model?.yearEnd ?? ''} hint="Kosong berarti masih diproduksi." error={fields.yearEnd} />
          </div>
          <SelectField label="Status" name="isActive" defaultValue={String(model?.isActive ?? true)} hint="Model nonaktif tidak tampil di halaman publik.">
            <option value="true">Aktif</option>
            <option value="false">Nonaktif</option>
          </SelectField>
        </fieldset>
        {!readOnly && (
          <div className="mt-5 flex items-center gap-4">
            <Button type="submit" loading={save.isPending}>{model ? 'Simpan perubahan' : 'Simpan dan lanjutkan'}</Button>
            {saved && model && <span role="status" className="text-sm font-medium text-emerald-800">Tersimpan</span>}
          </div>
        )}
      </form>
    </Card>
  );
}

function PhotoSection({ model }: { model: AdminModelDetail }) {
  const user = useCurrentUser();
  const refresh = useRefreshMotorcycles();
  const input = useRef<HTMLInputElement>(null);
  const upload = useMutation({
    mutationFn: (file: File) => {
      if (file.size > PHOTO_MAX_MB * 1024 * 1024) throw new Error(`Ukuran foto maksimal ${PHOTO_MAX_MB} MB`);
      const body = new FormData();
      body.set('photo', file);
      return api.post(`/admin/models/${model.id}/photo`, body);
    },
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: () => api.delete(`/admin/models/${model.id}/photo`), onSuccess: refresh });
  return (
    <Card className="p-5">
      <h2 className="mb-4 text-lg font-bold">Foto motor</h2>
      <MotorPhoto photo={model.photo} name={model.name} size="large" className="aspect-4/3 w-full rounded-xl" />
      {can(user, 'models.update') && (
        <div className="mt-4 space-y-2">
          <FormError>{(upload.error ?? remove.error)?.message}</FormError>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Pilih foto"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) upload.mutate(file);
            }}
          />
          <Button variant="secondary" loading={upload.isPending} className="w-full" onClick={() => input.current?.click()}>
            <ImageUp className="size-4" aria-hidden /> {model.photo ? 'Ganti foto' : 'Unggah foto'}
          </Button>
          {model.photo && <ConfirmButton label="Hapus foto" confirmLabel="Ya, hapus foto" loading={remove.isPending} onConfirm={() => remove.mutate()} className="w-full" />}
          <p className="text-sm text-muted">JPG, PNG, atau WebP. Maksimal {PHOTO_MAX_MB} MB.</p>
        </div>
      )}
    </Card>
  );
}

function DeleteSection({ model }: { model: AdminModelDetail }) {
  const navigate = useNavigate();
  const refresh = useRefreshMotorcycles();
  const remove = useMutation({
    mutationFn: () => api.delete(`/admin/models/${model.id}`),
    onSuccess: async () => {
      await navigate('/admin/motor', { replace: true });
      void refresh();
    },
  });
  return (
    <Card className="space-y-3 p-5">
      <h2 className="font-bold">Hapus model</h2>
      <p className="text-sm text-muted">Model beserta variannya terhapus permanen. Model yang sudah punya katalog hanya bisa dinonaktifkan.</p>
      <FormError>{remove.error?.message}</FormError>
      <ConfirmButton label="Hapus model" confirmLabel="Ya, hapus permanen" loading={remove.isPending} onConfirm={() => remove.mutate()} className="w-full" />
    </Card>
  );
}

export function NewModelPage() {
  useTitle('Tambah model');
  const navigate = useNavigate();
  return (
    <div className="max-w-2xl">
      <BackLink />
      <PageHeader title="Tambah model" description="Foto dan varian bisa ditambahkan setelah data ini disimpan." />
      <ModelForm onSaved={(m) => void navigate(`/admin/motor/${m.id}`, { replace: true })} />
    </div>
  );
}

export function ModelEditPage() {
  const { id = '' } = useParams();
  const user = useCurrentUser();
  const { data: model, error, refetch } = useAdminModel(id);
  useTitle(model?.name);
  if (error && !model) {
    if (error instanceof ApiError && [404, 422].includes(error.status)) return <NotFoundPage />;
    return <ErrorState error={error} onRetry={() => void refetch()} />;
  }
  if (!model) return <Skeleton className="h-96" />;
  return (
    <>
      <BackLink />
      <PageHeader
        title={model.name}
        description={!model.isActive && <Badge tone="warning">Nonaktif, tidak tampil di publik</Badge>}
        action={
          model.isActive && (
            <Link to={`/motor/${model.slug}`} className={buttonClass('secondary')}>
              <ExternalLink className="size-4" aria-hidden /> Lihat halaman publik
            </Link>
          )
        }
      />
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_18rem]">
        <div className="space-y-5">
          <ModelForm key={model.id} model={model} onSaved={() => {}} />
          <VariantSection model={model} />
        </div>
        <div className="space-y-5">
          <PhotoSection model={model} />
          {can(user, 'models.delete') && <DeleteSection model={model} />}
        </div>
      </div>
    </>
  );
}
