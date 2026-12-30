import type { SearchSynonym } from '@pkh/shared';
import { useMutation } from '@tanstack/react-query';
import { Languages, Pencil, Plus, SearchX } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button, buttonClass } from '../../../components/ui/button.tsx';
import { ConfirmButton } from '../../../components/ui/confirm-button.tsx';
import { Dialog } from '../../../components/ui/dialog.tsx';
import { TextField } from '../../../components/ui/field.tsx';
import { Card, EmptyState, ErrorState, FormError, PageHeader, Skeleton } from '../../../components/ui/surface.tsx';
import { api } from '../../../lib/api.ts';
import { useTitle } from '../../../lib/use-title.ts';
import { fieldsOf, formMessage } from '../auth-pages.tsx';
import { useCurrentUser } from '../layout.tsx';
import { can } from '../session.ts';
import { BackLink } from './part-edit.tsx';
import { useRefreshParts, useSearchSynonyms } from './queries.ts';

function SynonymForm({ synonym, onDone }: { synonym: SearchSynonym | null; onDone: () => void }) {
  const user = useCurrentUser();
  const refresh = useRefreshParts();
  const onSuccess = () => {
    void refresh();
    onDone();
  };
  const save = useMutation({
    mutationFn: (body: object) => (synonym ? api.put(`/admin/search-synonyms/${synonym.id}`, body) : api.post('/admin/search-synonyms', body)),
    onSuccess,
  });
  const remove = useMutation({ mutationFn: (id: number) => api.delete(`/admin/search-synonyms/${id}`), onSuccess });
  const fields = fieldsOf(save.error);
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        save.mutate({ term: form.get('term'), matches: form.get('matches') });
      }}
    >
      <FormError>{formMessage(save.error) ?? remove.error?.message}</FormError>
      <TextField label="Istilah yang diketik pelanggan" name="term" defaultValue={synonym?.term} error={fields.term} autoComplete="off" />
      <TextField
        label="Padanan di nama part"
        name="matches"
        defaultValue={synonym?.matches.join(', ')}
        hint="Pisahkan dengan koma, termasuk singkatannya. Contoh: battery, batt"
        error={fields.matches}
        autoComplete="off"
      />
      <Button type="submit" loading={save.isPending} className="w-full">Simpan istilah</Button>
      {synonym && can(user, 'parts.delete') && (
        <ConfirmButton label="Hapus istilah" confirmLabel="Ya, hapus istilah" loading={remove.isPending} onConfirm={() => remove.mutate(synonym.id)} className="w-full" />
      )}
    </form>
  );
}

export function SearchSynonymsPage() {
  useTitle('Istilah pencarian');
  const user = useCurrentUser();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<SearchSynonym | 'new' | null>(null);
  const { data, error, refetch } = useSearchSynonyms();
  const text = q.trim().toLowerCase();
  const rows = data?.filter((s) => [s.term, ...s.matches].some((v) => v.includes(text)));
  return (
    <div className="max-w-2xl">
      <BackLink />
      <PageHeader
        title="Istilah pencarian"
        description="Menghubungkan istilah pelanggan dengan nama part resmi yang berbahasa Inggris."
        action={can(user, 'parts.create') && <Button onClick={() => setEditing('new')}><Plus className="size-4" aria-hidden /> Tambah istilah</Button>}
      />
      {error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !rows ? (
        <Skeleton className="h-96" />
      ) : !data!.length ? (
        <EmptyState icon={Languages} title="Belum ada istilah">Tambahkan kata yang sering diketik pelanggan, misalnya aki.</EmptyState>
      ) : (
        <>
          <div className="mb-4"><TextField label="Cari istilah" type="search" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {rows.length ? (
            <Card>
              <ul className="divide-y divide-line">
                {rows.map((s) => (
                  <li key={s.id} className="flex min-h-16 items-center gap-2 px-5 py-2.5">
                    <span className="min-w-0 flex-1"><span className="block font-semibold">{s.term}</span><span className="block text-sm break-words text-muted">{s.matches.join(', ')}</span></span>
                    <Link to={`/cari?${new URLSearchParams({ q: s.term })}`} aria-label={`Coba cari ${s.term}`} className={buttonClass('ghost')}>Coba</Link>
                    {can(user, 'parts.update') && (
                      <button type="button" aria-label={`Ubah ${s.term}`} onClick={() => setEditing(s)} className="-mr-2 grid size-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-canvas hover:text-ink">
                        <Pencil className="size-5" aria-hidden />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </Card>
          ) : (
            <EmptyState icon={SearchX} title="Istilah tidak ditemukan">Tambahkan bila pelanggan sering mengetiknya.</EmptyState>
          )}
        </>
      )}
      {editing && (
        <Dialog title={editing === 'new' ? 'Tambah istilah' : 'Ubah istilah'} onClose={() => setEditing(null)}>
          <SynonymForm synonym={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />
        </Dialog>
      )}
    </div>
  );
}
