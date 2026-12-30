import type { AdminSettings, Settings } from '@pkh/shared';
import { FormError } from '../../../components/ui/surface.tsx';
import { useSaveSettings } from './queries.ts';

type Flag = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];

/** Langsung tersimpan saat dicentang. */
export function Toggle({ settings, name, label, note, disabled }: { settings: AdminSettings; name: Flag; label: string; note?: string; disabled?: boolean }) {
  const save = useSaveSettings();
  const checked = save.isPending ? !!save.variables[name] : settings[name];
  return (
    <div className="py-2">
      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" checked={checked} disabled={disabled || save.isPending} onChange={(e) => save.mutate({ [name]: e.target.checked })} className="size-5 shrink-0 accent-brand-600" />
        <span>
          <span className="block">{label}</span>
          {note && <span className="block text-sm text-muted">{note}</span>}
        </span>
      </label>
      <FormError>{save.error?.message}</FormError>
    </div>
  );
}
