import type { AdminCatalog, BulkResult, CatalogBulk } from '@pkh/shared';
import { useMutation } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../../components/ui/button.tsx';
import { ConfirmButton } from '../../../components/ui/confirm-button.tsx';
import { Dialog } from '../../../components/ui/dialog.tsx';
import { SelectField } from '../../../components/ui/field.tsx';
import { FormError } from '../../../components/ui/surface.tsx';
import { api } from '../../../lib/api.ts';
import { fieldsOf, formMessage } from '../auth-pages.tsx';
import { useAllModels } from '../motorcycles/queries.ts';
import { useCurrentUser } from '../layout.tsx';
import { can } from '../session.ts';
import { useRefreshCatalogs } from './queries.ts';
import { VariantChoices } from './shared.tsx';

const DONE = { publish: 'dipublikasikan', unpublish: 'disembunyikan dari publik', assign: 'diubah motornya' };
export type BulkOutcome = BulkResult & { action: CatalogBulk['action'] };

export const BulkNotice = ({ result, onClose }: { result: BulkOutcome; onClose: () => void }) => (
  <div role="status" className={`mb-4 flex items-start gap-3 rounded-xl px-4 py-3 text-sm ${result.failed.length ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-800'}`}>
    <div className="min-w-0 flex-1">
      <p className="font-semibold">{result.done} katalog {DONE[result.action]}{result.failed.length > 0 && `, ${result.failed.length} gagal`}</p>
      {result.failed.map((f) => <p key={f.id} className="mt-1 break-words">{f.title}: {f.message}</p>)}
    </div>
    <button type="button" aria-label="Tutup pemberitahuan" onClick={onClose} className="-my-2 -mr-2 grid size-9 shrink-0 place-items-center rounded-xl hover:bg-black/5">
      <X className="size-4" aria-hidden />
    </button>
  </div>
);

function AssignDialog({ count, run, onClose }: { count: number; run: ReturnType<typeof useBulk>; onClose: () => void }) {
  const { data: models } = useAllModels();
  const [modelId, setModelId] = useState('');
  const fields = fieldsOf(run.error);
  return (
    <Dialog title="Ubah model & varian" onClose={onClose}>
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          run.mutate({ action: 'assign', modelId: Number(modelId), variantIds: new FormData(e.currentTarget).getAll('variantIds').map(Number) }, { onSuccess: onClose });
        }}
      >
        <p className="text-sm text-muted">Model dan varian {count} katalog terpilih diganti dengan pilihan ini.</p>
        <FormError>{formMessage(run.error)}</FormError>
        <SelectField label="Model motor" value={modelId} onChange={(e) => setModelId(e.target.value)} error={fields.modelId ?? fields.variantIds}>
          <option value="" disabled>Pilih model</option>
          {models?.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </SelectField>
        {modelId && <VariantChoices key={modelId} modelId={modelId} selected={[]} />}
        <Button type="submit" className="w-full" disabled={!modelId} loading={run.isPending}>Terapkan ke {count} katalog</Button>
      </form>
    </Dialog>
  );
}

type BulkAction = CatalogBulk extends infer T ? (T extends CatalogBulk ? Omit<T, 'ids'> : never) : never;
const useBulk = (ids: number[], onDone: (result: BulkOutcome) => void) => {
  const refresh = useRefreshCatalogs();
  return useMutation({
    mutationFn: (action: BulkAction) => api.post<BulkResult>('/admin/catalogs/bulk', { ...action, ids }),
    onSuccess: async (result, { action }) => {
      await refresh();
      onDone({ ...result, action });
    },
  });
};

export function BulkBar({ selected, onClear, onDone }: { selected: AdminCatalog[]; onClear: () => void; onDone: (result: BulkOutcome) => void }) {
  const user = useCurrentUser();
  const [assigning, setAssigning] = useState(false);
  const run = useBulk(selected.map((c) => c.id), onDone);
  const drafts = selected.filter((c) => c.status !== 'published').length;
  const pending = (action: string) => run.isPending && run.variables.action === action;
  return (
    <div role="region" aria-label="Tindakan massal" className="sticky bottom-3 z-10 mt-4 rounded-2xl border border-zinc-300 bg-white p-3 shadow-lg">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto px-2 text-sm font-semibold">{selected.length} dipilih</p>
        {can(user, 'catalogs.publish') && drafts > 0 && (
          <ConfirmButton label="Publikasikan" confirmLabel={`Ya, publikasikan ${drafts}`} loading={pending('publish')} onConfirm={() => run.mutate({ action: 'publish' })} />
        )}
        {can(user, 'catalogs.publish') && drafts < selected.length && (
          <ConfirmButton label="Batalkan publikasi" confirmLabel={`Ya, sembunyikan ${selected.length - drafts}`} loading={pending('unpublish')} onConfirm={() => run.mutate({ action: 'unpublish' })} />
        )}
        {can(user, 'catalogs.update') && (
          <Button
            variant="secondary"
            onClick={() => {
              run.reset();
              setAssigning(true);
            }}
          >
            Ubah model & varian
          </Button>
        )}
        <Button variant="ghost" onClick={onClear}>Batal pilih</Button>
      </div>
      {!assigning && run.error && <div className="mt-2"><FormError>{run.error.message}</FormError></div>}
      {assigning && <AssignDialog count={selected.length} run={run} onClose={() => setAssigning(false)} />}
    </div>
  );
}
