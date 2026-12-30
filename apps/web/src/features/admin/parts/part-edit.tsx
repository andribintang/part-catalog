import type { AdminPartDetail } from '@pkh/shared';
import { useMutation } from '@tanstack/react-query';
import { ChevronLeft, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { PartPhoto } from '../../../components/part-photo.tsx';
import { Button, buttonClass } from '../../../components/ui/button.tsx';
import { ConfirmButton } from '../../../components/ui/confirm-button.tsx';
import { SelectField, TextField } from '../../../components/ui/field.tsx';
import { Card, ErrorState, FormError, PageHeader, Skeleton } from '../../../components/ui/surface.tsx';
import { ApiError, api } from '../../../lib/api.ts';
import { formatDate, formatDateTime, formatDiff, formatPercent, formatRupiah } from '../../../lib/format.ts';
import { useTitle } from '../../../lib/use-title.ts';
import { NotFoundPage } from '../../public/pages.tsx';
import { DiscontinuedBadge, partUrl } from '../../public/parts.tsx';
import { fieldsOf, formMessage } from '../auth-pages.tsx';
import { useModelOptions } from '../catalogs/queries.ts';
import { useCurrentUser } from '../layout.tsx';
import { useAdminModel } from '../motorcycles/queries.ts';
import { PhotoCard } from '../photo-card.tsx';
import { can } from '../session.ts';
import { useAdminPart, useAdminPartCategories, useRefreshParts } from './queries.ts';

export const BackLink = ({ to = '/admin/part', children = 'Data part' }: { to?: string; children?: string }) => (
  <Link to={to} className="mb-2 -ml-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-muted hover:text-ink">
    <ChevronLeft className="size-4" aria-hidden /> {children}
  </Link>
);

function PartForm({ part, canEdit, onSaved }: { part?: AdminPartDetail; canEdit: boolean; onSaved: (p: AdminPartDetail) => void }) {
  const refresh = useRefreshParts();
  const [saved, setSaved] = useState(false);
  const { data: categories } = useAdminPartCategories();
  const save = useMutation({
    mutationFn: (body: object) => (part ? api.patch<AdminPartDetail>(`/admin/parts/${part.id}`, body) : api.post<AdminPartDetail>('/admin/parts', body)),
    onSuccess: (result) => {
      void refresh();
      setSaved(true);
      onSaved(result);
    },
  });
  const fields = fieldsOf(save.error);
  if (!categories) return <Skeleton className="h-80" />;
  return (
    <Card className="p-5">
      <form
        noValidate
        onChange={() => setSaved(false)}
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          save.mutate({
            partNumber: form.get('partNumber'),
            name: form.get('name'),
            categoryId: Number(form.get('categoryId')) || null,
            supersededBy: form.get('supersededBy'),
            isActive: form.get('isActive') === 'true',
          });
        }}
      >
        <fieldset disabled={!canEdit} className="space-y-4">
          <FormError>{formMessage(save.error)}</FormError>
          <TextField label="Part Number" name="partNumber" defaultValue={part?.partNumber} error={fields.partNumber} autoCapitalize="characters" autoComplete="off" />
          <TextField label="Nama part" name="name" defaultValue={part?.name} error={fields.name} />
          <SelectField label="Kategori" name="categoryId" defaultValue={part?.category?.id ?? ''} error={fields.categoryId}>
            <option value="">Tanpa kategori</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </SelectField>
          <TextField label="Digantikan oleh Part Number (opsional)" name="supersededBy" defaultValue={part?.supersededBy?.partNumber ?? ''} error={fields.supersededBy} hint={part?.supersededBy?.name ?? (part?.replacements[0] && `Otomatis dari daftar harga: ${part.replacements[0].partNumber}. Isi hanya bila berbeda.`)} autoComplete="off" />
          <SelectField label="Status" name="isActive" defaultValue={String(part?.isActive ?? true)}>
            <option value="true">Aktif</option>
            <option value="false">Nonaktif, tidak tampil di publik</option>
          </SelectField>
        </fieldset>
        {canEdit && (
          <div className="mt-5 flex items-center gap-4">
            <Button type="submit" loading={save.isPending}>{part ? 'Simpan perubahan' : 'Simpan part'}</Button>
            {saved && part && <span role="status" className="text-sm font-medium text-emerald-800">Tersimpan</span>}
          </div>
        )}
      </form>
    </Card>
  );
}

function Compatibility({ part, canEdit }: { part: AdminPartDetail; canEdit: boolean }) {
  const refresh = useRefreshParts();
  const [q, setQ] = useState('');
  const [modelId, setModelId] = useState('');
  const { data: models } = useModelOptions(q.trim());
  const { data: model } = useAdminModel(modelId);
  const save = useMutation({ mutationFn: (variantIds: number[]) => api.put(`/admin/parts/${part.id}/compatibilities`, { variantIds }), onSuccess: refresh });
  const current = part.compatibilities.map((c) => c.variantId);
  const toggle = (id: number) => save.mutate(current.includes(id) ? current.filter((v) => v !== id) : [...current, id]);
  return (
    <Card className="p-5">
      <h2 className="text-lg font-bold">Kecocokan motor</h2>
      <FormError>{save.error?.message}</FormError>
      {part.compatibilities.length ? (
        <ul className="mt-3 divide-y divide-line">
          {part.compatibilities.map((c) => (
            <li key={c.variantId} className="flex min-h-12 items-center justify-between gap-4 py-1.5">
              <span>{c.modelName} <span className="text-muted">{c.variantName}</span></span>
              {canEdit && <Button variant="ghost" disabled={save.isPending} onClick={() => toggle(c.variantId)} aria-label={`Lepas ${c.modelName} ${c.variantName}`}>Lepas</Button>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-muted">Belum ada kecocokan yang ditetapkan.</p>
      )}
      {canEdit && (
        <div className="mt-4 space-y-3 border-t border-line pt-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="Cari model" type="search" value={q} onChange={(e) => setQ(e.target.value)} />
            <SelectField label="Model motor" value={modelId} onChange={(e) => setModelId(e.target.value)}>
              <option value="">Pilih model</option>
              {models?.data.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </SelectField>
          </div>
          {modelId && model && !model.variants.length && (
            <p className="text-sm text-muted">Model ini belum memiliki varian. <Link to={`/admin/motor/${modelId}`} className="font-medium text-ink underline">Tambahkan varian</Link></p>
          )}
          {modelId && model?.variants.map((v) => (
            <label key={v.id} className="flex min-h-11 items-center gap-3">
              <input type="checkbox" checked={current.includes(v.id)} disabled={save.isPending} onChange={() => toggle(v.id)} className="size-5 accent-brand-600" /> {v.name}
            </label>
          ))}
        </div>
      )}
    </Card>
  );
}

const ACTION = { publish: 'Publikasi', unpublish: 'Publikasi dibatalkan', correction: 'Koreksi' };

const History = ({ part }: { part: AdminPartDetail }) => (
  <Card className="p-5">
    <h2 className="text-lg font-bold">Riwayat harga</h2>
    {part.priceHistory.length ? (
      <ol className="mt-3 divide-y divide-line">
        {part.priceHistory.map((h) => (
          <li key={h.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
            <div>
              <p className="font-semibold tabular-nums">
                {h.oldHet !== null && <span className="font-normal text-muted line-through">{formatRupiah(h.oldHet)}</span>} {h.newHet === null ? 'Tanpa harga' : formatRupiah(h.newHet)}
              </p>
              <p className="text-sm text-muted">{ACTION[h.action]}, {h.listName}. Berlaku {formatDate(h.effectiveFrom)}</p>
              <p className="text-sm text-muted">{[h.actor, formatDateTime(h.createdAt)].filter(Boolean).join(', ')}</p>
            </div>
            {h.diffAmount !== null && h.diffPercent !== null && <p className="text-sm font-medium tabular-nums">{formatDiff(h.diffAmount)} ({formatPercent(h.diffPercent)})</p>}
          </li>
        ))}
      </ol>
    ) : (
      <p className="mt-2 text-muted">Belum ada perubahan harga.</p>
    )}
  </Card>
);

export function NewPartPage() {
  useTitle('Tambah part');
  const navigate = useNavigate();
  return (
    <div className="max-w-2xl">
      <BackLink />
      <PageHeader title="Tambah part" description="Harganya diisi lewat menu Daftar harga." />
      <PartForm canEdit onSaved={(p) => void navigate(`/admin/part/${p.id}`, { replace: true })} />
    </div>
  );
}

export function PartEditPage() {
  const { id = '' } = useParams();
  const user = useCurrentUser();
  const navigate = useNavigate();
  const refresh = useRefreshParts();
  const { data: part, error, refetch } = useAdminPart(id);
  useTitle(part?.partNumber);
  const remove = useMutation({
    mutationFn: () => api.delete(`/admin/parts/${id}`),
    onSuccess: async () => {
      await navigate('/admin/part', { replace: true });
      void refresh();
    },
  });
  if (error && !part) {
    if (error instanceof ApiError && [404, 422].includes(error.status)) return <NotFoundPage />;
    return <ErrorState error={error} onRetry={() => void refetch()} />;
  }
  if (!part) return <Skeleton className="h-96" />;
  const canEdit = can(user, 'parts.update');
  return (
    <>
      <BackLink />
      <PageHeader
        title={part.name}
        description={<span className="flex flex-wrap items-center gap-2 font-mono">{part.partNumber} {part.isDiscontinued && <DiscontinuedBadge />}</span>}
        action={part.isActive && <Link to={partUrl(part.partNumber)} className={buttonClass('secondary')}><ExternalLink className="size-4" aria-hidden /> Lihat halaman publik</Link>}
      />
      <div className="grid items-start gap-5 lg:grid-cols-[1fr_18rem]">
        <div className="space-y-5">
          <PartForm key={part.id} part={part} canEdit={canEdit} onSaved={() => {}} />
          <Compatibility part={part} canEdit={canEdit} />
          <History part={part} />
        </div>
        <div className="space-y-5">
          <PhotoCard title="Foto part" photo={part.photo} path={`/admin/parts/${part.id}/photo`} canEdit={canEdit} onChanged={refresh}>
            <PartPhoto photo={part.photo} name={part.name} size="large" className="aspect-4/3 w-full rounded-xl" />
          </PhotoCard>
          {can(user, 'parts.delete') && part.het === null && !part.priceHistory.length && (
            <Card className="space-y-3 p-5">
              <h2 className="font-bold">Hapus part</h2>
              <FormError>{remove.error?.message}</FormError>
              <ConfirmButton label="Hapus part" confirmLabel="Ya, hapus permanen" loading={remove.isPending} onConfirm={() => remove.mutate()} className="w-full" />
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
