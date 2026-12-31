import type { AdminCatalog, AdminCatalogDetail } from '@pkh/shared';
import { useMutation } from '@tanstack/react-query';
import { LoaderCircle, Pencil } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { ApiError, api } from '../../../lib/api.ts';
import { useRefreshCatalogs } from './queries.ts';

/** Judul yang bisa diubah di tempat: Enter atau klik di luar menyimpan, Esc membatalkan. */
export function InlineTitle({ catalog, canEdit, className = '' }: { catalog: AdminCatalog; canEdit: boolean; className?: string }) {
  const refresh = useRefreshCatalogs();
  const [editing, setEditing] = useState(false);
  const cancelled = useRef(false);
  const save = useMutation({
    mutationFn: (title: string) => api.patch<AdminCatalogDetail>(`/admin/catalogs/${catalog.id}`, { title }),
    onSuccess: async () => {
      await refresh();
      setEditing(false);
    },
  });
  if (!editing) {
    return (
      <span className="flex min-w-0 items-center gap-1">
        <Link to={`/admin/katalog/${catalog.id}`} title={catalog.title} className={`min-w-0 font-semibold hover:text-brand-600 ${className}`}>{catalog.title}</Link>
        {canEdit && (
          <button
            type="button"
            aria-label={`Ubah nama ${catalog.title}`}
            onClick={() => {
              cancelled.current = false;
              save.reset();
              setEditing(true);
            }}
            className="grid size-11 shrink-0 place-items-center rounded-xl text-zinc-400 hover:bg-black/5 hover:text-ink lg:size-8"
          >
            <Pencil className="size-3.5" aria-hidden />
          </button>
        )}
      </span>
    );
  }
  const submit = (value: string) => {
    if (cancelled.current || save.isPending) return;
    if (value.trim() === catalog.title) setEditing(false);
    else save.mutate(value);
  };
  const problem = save.error && ((save.error instanceof ApiError && save.error.fields.title) || save.error.message);
  return (
    <span className="relative block min-w-0">
      <input
        autoFocus
        aria-label="Nama katalog"
        aria-invalid={problem ? true : undefined}
        maxLength={190}
        defaultValue={catalog.title}
        readOnly={save.isPending}
        onFocus={(e) => e.target.select()}
        onBlur={(e) => submit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') submit(e.currentTarget.value);
          if (e.key === 'Escape') {
            cancelled.current = true;
            setEditing(false);
          }
        }}
        className={`min-h-11 w-full rounded-xl border bg-white px-2.5 text-base font-semibold focus:outline-2 focus:outline-offset-0 focus:outline-brand-600 lg:min-h-9 lg:text-sm ${problem ? 'border-red-600' : 'border-zinc-300'}`}
      />
      {save.isPending && <LoaderCircle className="absolute top-3 right-2.5 size-4 animate-spin bg-white text-muted" aria-hidden />}
      {problem && <span role="alert" className="block text-xs font-medium whitespace-normal text-red-700">{problem}</span>}
    </span>
  );
}
