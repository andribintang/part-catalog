import type { PartCategory } from '@pkh/shared';
import { useMutation } from '@tanstack/react-query';
import { Pencil, Plus, Tags } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../../components/ui/button.tsx';
import { ConfirmButton } from '../../../components/ui/confirm-button.tsx';
import { Dialog } from '../../../components/ui/dialog.tsx';
import { TextField } from '../../../components/ui/field.tsx';
import { Card, EmptyState, ErrorState, FormError, PageHeader, Skeleton } from '../../../components/ui/surface.tsx';
import { api } from '../../../lib/api.ts';
import { formatNumber } from '../../../lib/format.ts';
import { useTitle } from '../../../lib/use-title.ts';
import { fieldsOf, formMessage } from '../auth-pages.tsx';
import { useCurrentUser } from '../layout.tsx';
import { can } from '../session.ts';
import { BackLink } from './part-edit.tsx';
import { useAdminPartCategories, useRefreshParts } from './queries.ts';

function CategoryForm({ category, onDone }: { category: PartCategory | null; onDone: () => void }) {
  const user = useCurrentUser();
  const refresh = useRefreshParts();
  const onSuccess = () => {
    void refresh();
    onDone();
  };
  const save = useMutation({
    mutationFn: (body: object) => (category ? api.patch(`/admin/part-categories/${category.id}`, body) : api.post('/admin/part-categories', body)),
    onSuccess,
  });
  const remove = useMutation({ mutationFn: (id: number) => api.delete(`/admin/part-categories/${id}`), onSuccess });
  const fields = fieldsOf(save.error);
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        save.mutate({ name: form.get('name'), sortOrder: Number(form.get('sortOrder')) });
      }}
    >
      <FormError>{formMessage(save.error) ?? remove.error?.message}</FormError>
      <TextField label="Nama kategori" name="name" defaultValue={category?.name} error={fields.name} />
      <TextField label="Urutan" name="sortOrder" inputMode="numeric" defaultValue={category?.sortOrder ?? 0} error={fields.sortOrder} />
      <Button type="submit" loading={save.isPending} className="w-full">Simpan kategori</Button>
      {category && !category.partCount && can(user, 'parts.delete') && (
        <ConfirmButton label="Hapus kategori" confirmLabel="Ya, hapus permanen" loading={remove.isPending} onConfirm={() => remove.mutate(category.id)} className="w-full" />
      )}
    </form>
  );
}

export function PartCategoriesPage() {
  useTitle('Kategori part');
  const user = useCurrentUser();
  const [editing, setEditing] = useState<PartCategory | 'new' | null>(null);
  const { data, error, refetch } = useAdminPartCategories();
  return (
    <div className="max-w-2xl">
      <BackLink />
      <PageHeader title="Kategori part" action={can(user, 'parts.create') && <Button onClick={() => setEditing('new')}><Plus className="size-4" aria-hidden /> Tambah kategori</Button>} />
      {error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <Skeleton className="h-64" />
      ) : !data.length ? (
        <EmptyState icon={Tags} title="Belum ada kategori">Kategori juga dibuat otomatis bila file harga memiliki kolom kategori.</EmptyState>
      ) : (
        <Card>
          <ul className="divide-y divide-line">
            {data.map((c) => (
              <li key={c.id} className="flex min-h-16 items-center justify-between gap-4 px-5 py-2.5">
                <span><span className="block font-semibold">{c.name}</span><span className="text-sm text-muted">{formatNumber(c.partCount)} part aktif</span></span>
                {can(user, 'parts.update') && (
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
    </div>
  );
}
