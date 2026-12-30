import type { AdminModelDetail, Variant } from '@pkh/shared';
import { useMutation } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../../components/ui/button.tsx';
import { ConfirmButton } from '../../../components/ui/confirm-button.tsx';
import { Dialog } from '../../../components/ui/dialog.tsx';
import { SelectField, TextField } from '../../../components/ui/field.tsx';
import { Badge, Card, FormError } from '../../../components/ui/surface.tsx';
import { api } from '../../../lib/api.ts';
import { numberOrNull } from '../../../lib/form.ts';
import { formatYears } from '../../../lib/format.ts';
import { fieldsOf, formMessage } from '../auth-pages.tsx';
import { useCurrentUser } from '../layout.tsx';
import { can } from '../session.ts';
import { useRefreshMotorcycles } from './queries.ts';

function VariantForm({ modelId, variant, onDone }: { modelId: number; variant: Variant | null; onDone: () => void }) {
  const user = useCurrentUser();
  const refresh = useRefreshMotorcycles();
  const onSuccess = () => {
    void refresh();
    onDone();
  };
  const save = useMutation({
    mutationFn: (body: object) => (variant ? api.patch(`/admin/variants/${variant.id}`, body) : api.post(`/admin/models/${modelId}/variants`, body)),
    onSuccess,
  });
  const remove = useMutation({ mutationFn: (id: number) => api.delete(`/admin/variants/${id}`), onSuccess });
  const fields = fieldsOf(save.error);
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        save.mutate({
          name: form.get('name'),
          variantCode: form.get('variantCode'),
          yearStart: numberOrNull(form.get('yearStart')),
          yearEnd: numberOrNull(form.get('yearEnd')),
          isActive: form.get('isActive') === 'true',
        });
      }}
    >
      <FormError>{formMessage(save.error) ?? remove.error?.message}</FormError>
      <TextField label="Nama varian" name="name" defaultValue={variant?.name} error={fields.name} />
      <TextField label="Kode varian (opsional)" name="variantCode" defaultValue={variant?.variantCode ?? ''} error={fields.variantCode} />
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Tahun mulai" name="yearStart" inputMode="numeric" defaultValue={variant?.yearStart ?? ''} error={fields.yearStart} />
        <TextField label="Tahun akhir" name="yearEnd" inputMode="numeric" defaultValue={variant?.yearEnd ?? ''} error={fields.yearEnd} />
      </div>
      <SelectField label="Status" name="isActive" defaultValue={String(variant?.isActive ?? true)}>
        <option value="true">Aktif</option>
        <option value="false">Nonaktif</option>
      </SelectField>
      <Button type="submit" loading={save.isPending} className="w-full">
        Simpan varian
      </Button>
      {variant && can(user, 'models.delete') && (
        <ConfirmButton label="Hapus varian" confirmLabel="Ya, hapus permanen" loading={remove.isPending} onConfirm={() => remove.mutate(variant.id)} className="w-full" />
      )}
    </form>
  );
}

export function VariantSection({ model }: { model: AdminModelDetail }) {
  const user = useCurrentUser();
  const [editing, setEditing] = useState<Variant | 'new' | null>(null);
  return (
    <Card>
      <div className="flex items-center justify-between gap-4 p-5">
        <h2 className="text-lg font-bold">Tipe dan varian</h2>
        {can(user, 'models.create') && (
          <Button variant="secondary" onClick={() => setEditing('new')}>
            <Plus className="size-4" aria-hidden /> Tambah varian
          </Button>
        )}
      </div>
      {model.variants.length === 0 ? (
        <p className="border-t border-line px-5 py-8 text-center text-muted">Belum ada varian.</p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {model.variants.map((v) => (
            <li key={v.id} className="flex min-h-16 items-center gap-4 px-5 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {v.name} {!v.isActive && <Badge tone="warning">Nonaktif</Badge>}
                </p>
                <p className="text-sm text-muted">{[v.variantCode, formatYears(v.yearStart, v.yearEnd)].filter(Boolean).join(' · ') || 'Tahun belum diisi'}</p>
              </div>
              {can(user, 'models.update') && (
                <button type="button" aria-label={`Ubah ${v.name}`} onClick={() => setEditing(v)} className="-mr-2 grid size-11 place-items-center rounded-xl text-muted hover:bg-canvas hover:text-ink">
                  <Pencil className="size-5" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <Dialog title={editing === 'new' ? 'Tambah varian' : 'Ubah varian'} onClose={() => setEditing(null)}>
          <VariantForm modelId={model.id} variant={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />
        </Dialog>
      )}
    </Card>
  );
}
