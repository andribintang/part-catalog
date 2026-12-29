import type { AdminCategory } from '@pkh/shared';
import { useMutation } from '@tanstack/react-query';
import { ChevronLeft, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '../../../components/ui/button.tsx';
import { ConfirmButton } from '../../../components/ui/confirm-button.tsx';
import { Dialog } from '../../../components/ui/dialog.tsx';
import { SelectField, TextField } from '../../../components/ui/field.tsx';
import { Badge, Card, ErrorState, FormError, PageHeader, Skeleton } from '../../../components/ui/surface.tsx';
import { api } from '../../../lib/api.ts';
import { numberOrNull } from '../../../lib/form.ts';
import { formatNumber } from '../../../lib/format.ts';
import { useTitle } from '../../../lib/use-title.ts';
import { fieldsOf, formMessage } from '../auth-pages.tsx';
import { useCurrentUser } from '../layout.tsx';
import { can } from '../session.ts';
import { useAdminCategories, useRefreshMotorcycles } from './queries.ts';

function CategoryForm({ category, onDone }: { category: AdminCategory | null; onDone: () => void }) {
  const user = useCurrentUser();
  const refresh = useRefreshMotorcycles();
  const onSuccess = () => {
    void refresh();
    onDone();
  };
  const save = useMutation({
    mutationFn: (body: object) => (category ? api.patch(`/admin/categories/${category.id}`, body) : api.post('/admin/categories', body)),
    onSuccess,
  });
  const remove = useMutation({ mutationFn: (id: number) => api.delete(`/admin/categories/${id}`), onSuccess });
  const fields = fieldsOf(save.error);
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        save.mutate({ name: form.get('name'), sortOrder: numberOrNull(form.get('sortOrder')) ?? 0, isActive: form.get('isActive') === 'true' });
      }}
    >
      <FormError>{formMessage(save.error) ?? remove.error?.message}</FormError>
      <TextField label="Nama kategori" name="name" defaultValue={category?.name} error={fields.name} />
      <TextField label="Urutan tampil" name="sortOrder" inputMode="numeric" defaultValue={category?.sortOrder ?? 0} hint="Angka kecil tampil lebih dulu." error={fields.sortOrder} />
      <SelectField label="Status" name="isActive" defaultValue={String(category?.isActive ?? true)} hint="Kategori nonaktif beserta modelnya tidak tampil di halaman publik.">
        <option value="true">Aktif</option>
        <option value="false">Nonaktif</option>
      </SelectField>
      <Button type="submit" loading={save.isPending} className="w-full">
        Simpan kategori
      </Button>
      {category && can(user, 'models.delete') && (
        <ConfirmButton label="Hapus kategori" confirmLabel="Ya, hapus permanen" loading={remove.isPending} onConfirm={() => remove.mutate(category.id)} className="w-full" />
      )}
    </form>
  );
}

export function CategoriesPage() {
  useTitle('Kategori motor');
  const user = useCurrentUser();
  const { data, error, refetch } = useAdminCategories();
  const [editing, setEditing] = useState<AdminCategory | 'new' | null>(null);
  const canEdit = can(user, 'models.update');
  return (
    <>
      <Link to="/admin/motor" className="mb-2 -ml-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-muted hover:text-ink">
        <ChevronLeft className="size-4" aria-hidden /> Model motor
      </Link>
      <PageHeader
        title="Kategori motor"
        action={can(user, 'models.create') && <Button onClick={() => setEditing('new')}><Plus className="size-4" aria-hidden /> Tambah kategori</Button>}
      />
      {error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <Skeleton className="h-64" />
      ) : (
        <Card>
          <ul className="divide-y divide-line">
            {data.map((c) => (
              <li key={c.id} className="flex min-h-16 items-center gap-4 px-5 py-2.5">
                <div className="flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    {c.name} {!c.isActive && <Badge tone="warning">Nonaktif</Badge>}
                  </p>
                  <p className="text-sm text-muted">{formatNumber(c.modelCount)} model</p>
                </div>
                {canEdit && (
                  <button type="button" aria-label={`Ubah ${c.name}`} onClick={() => setEditing(c)} className="-mr-2 grid size-11 place-items-center rounded-xl text-muted hover:bg-canvas hover:text-ink">
                    <Pencil className="size-5" aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {editing && (
        <Dialog title={editing === 'new' ? 'Tambah kategori' : 'Ubah kategori'} onClose={() => setEditing(null)}>
          <CategoryForm category={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />
        </Dialog>
      )}
    </>
  );
}
