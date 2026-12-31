import type { AdminCatalog } from '@pkh/shared';
import { Badge } from '../../../components/ui/surface.tsx';
import { useAdminModel } from '../motorcycles/queries.ts';

export const StatusBadge = ({ status }: { status: AdminCatalog['status'] }) =>
  status === 'published' ? <Badge tone="success">Terbit</Badge> : <Badge>Draft</Badge>;

export function VariantChoices({ modelId, selected }: { modelId: string; selected: number[] }) {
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
