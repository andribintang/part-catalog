import { ROLES, ROLE_CODES, type RoleCode, type UserRow } from '@pkh/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Pencil, Plus, Users } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/button.tsx';
import { Dialog } from '../../components/ui/dialog.tsx';
import { SelectField, TextField } from '../../components/ui/field.tsx';
import { Pagination } from '../../components/ui/pagination.tsx';
import { Badge, Card, EmptyState, ErrorState, FormError, PageHeader, Skeleton } from '../../components/ui/surface.tsx';
import { api } from '../../lib/api.ts';
import { formatDateTime } from '../../lib/format.ts';
import { useTitle } from '../../lib/use-title.ts';
import { fieldsOf, formMessage } from './auth-pages.tsx';
import { useCurrentUser } from './layout.tsx';

type View = { kind: 'create' } | { kind: 'edit'; user: UserRow } | { kind: 'password'; email: string; password: string };

function TemporaryPassword({ email, password, onClose }: { email: string; password: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Kirim kata sandi ini ke {email} lewat jalur yang aman. Kata sandi <strong className="text-ink">hanya tampil sekali</strong> dan wajib diganti saat pertama masuk.
      </p>
      <div className="flex items-center justify-between gap-3 rounded-xl bg-canvas p-3 pl-4">
        <code className="font-mono text-base break-all select-all" data-testid="temp-password">{password}</code>
        <Button
          variant="secondary"
          onClick={() => void navigator.clipboard.writeText(password).then(() => setCopied(true), () => setCopied(false))}
        >
          {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          {copied ? 'Tersalin' : 'Salin'}
        </Button>
      </div>
      <Button className="w-full" onClick={onClose}>Selesai</Button>
    </div>
  );
}

function UserForm({ user, onDone, onPassword }: { user?: UserRow; onDone: () => void; onPassword: (email: string, password: string) => void }) {
  const me = useCurrentUser();
  const client = useQueryClient();
  const isSelf = user?.id === me.id;
  const [role, setRole] = useState<RoleCode>(user?.role.code ?? 'viewer');
  const [confirmReset, setConfirmReset] = useState(false);
  const refresh = () => client.invalidateQueries({ queryKey: ['admin'] });

  const save = useMutation({
    mutationFn: async (form: FormData) => {
      const name = form.get('name');
      if (user) {
        await api.patch(`/admin/users/${user.id}`, isSelf ? { name } : { name, roleCode: role, isActive: form.get('isActive') === 'true' });
        return null;
      }
      return api.post<{ user: UserRow; temporaryPassword: string }>('/admin/users', { name, email: form.get('email'), roleCode: role });
    },
    onSuccess: (created) => {
      void refresh();
      if (isSelf) void client.invalidateQueries({ queryKey: ['me'] });
      if (created) onPassword(created.user.email, created.temporaryPassword);
      else onDone();
    },
  });
  const reset = useMutation({
    mutationFn: (target: UserRow) => api.post<{ temporaryPassword: string }>(`/admin/users/${target.id}/reset-password`),
    onSuccess: (result, target) => {
      void refresh();
      onPassword(target.email, result.temporaryPassword);
    },
  });
  const fields = fieldsOf(save.error);

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(new FormData(e.currentTarget));
      }}
    >
      <FormError>{formMessage(save.error) ?? reset.error?.message}</FormError>
      <TextField label="Nama" name="name" defaultValue={user?.name} autoComplete="off" error={fields.name} />
      <TextField label="Email" name="email" type="email" defaultValue={user?.email} disabled={!!user} autoComplete="off" error={fields.email} />
      <SelectField label="Role" value={role} disabled={isSelf} onChange={(e) => setRole(e.target.value as RoleCode)} hint={isSelf ? 'Role milik sendiri tidak bisa diubah.' : ROLES[role].description} error={fields.roleCode}>
        {ROLE_CODES.map((code) => (
          <option key={code} value={code}>{ROLES[code].name}</option>
        ))}
      </SelectField>
      {user && !isSelf && (
        <SelectField label="Status" name="isActive" defaultValue={String(user.isActive)} hint="Pengguna nonaktif langsung keluar dari semua perangkat.">
          <option value="true">Aktif</option>
          <option value="false">Nonaktif</option>
        </SelectField>
      )}
      <Button type="submit" loading={save.isPending} className="w-full">
        {user ? 'Simpan perubahan' : 'Tambah pengguna'}
      </Button>
      {user && !isSelf && (
        <Button variant="ghost" loading={reset.isPending} className="w-full" onClick={() => (confirmReset ? reset.mutate(user) : setConfirmReset(true))}>
          {confirmReset ? 'Ya, reset dan keluarkan dari semua perangkat' : 'Reset kata sandi'}
        </Button>
      )}
    </form>
  );
}

export function UsersPage() {
  useTitle('Pengguna');
  const me = useCurrentUser();
  const [query, setQuery] = useState({ q: '', page: 1 });
  const [view, setView] = useState<View | null>(null);
  const { data, error, refetch } = useQuery({
    queryKey: ['admin', 'users', query],
    queryFn: () => api.page<UserRow>(`/admin/users?${new URLSearchParams({ q: query.q, page: String(query.page) })}`),
    placeholderData: keepPreviousData,
  });
  const close = () => setView(null);

  return (
    <>
      <PageHeader
        title="Pengguna"
        description="Atur siapa yang bisa masuk ke dashboard dan apa yang boleh dilakukan."
        action={<Button onClick={() => setView({ kind: 'create' })}><Plus className="size-4" aria-hidden /> Tambah pengguna</Button>}
      />
      <div className="mb-4 max-w-sm">
        <TextField label="Cari nama atau email" type="search" value={query.q} maxLength={100} onChange={(e) => setQuery({ q: e.target.value, page: 1 })} />
      </div>
      {error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <Skeleton className="h-64" />
      ) : data.data.length === 0 ? (
        <EmptyState icon={Users} title="Pengguna tidak ditemukan">Coba kata kunci lain.</EmptyState>
      ) : (
        <>
          <Card>
            <ul className="divide-y divide-line">
              {data.data.map((u) => (
                <li key={u.id} className="flex items-center gap-4 px-5 py-4">
                  <div className="min-w-0 flex-1 md:grid md:grid-cols-[1.4fr_1fr] md:items-center md:gap-4">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{u.name}{u.id === me.id && <span className="font-normal text-muted"> (Anda)</span>}</p>
                      <p className="truncate text-sm text-muted">{u.email}</p>
                    </div>
                    <div className="mt-2 md:mt-0">
                      <div className="flex flex-wrap gap-1.5">
                        <Badge>{u.role.name}</Badge>
                        {!u.isActive ? <Badge tone="warning">Nonaktif</Badge> : u.mustChangePassword ? <Badge tone="warning">Sandi sementara</Badge> : <Badge tone="success">Aktif</Badge>}
                      </div>
                      <p className="mt-1.5 text-xs text-muted">{u.lastLoginAt ? `Terakhir masuk ${formatDateTime(u.lastLoginAt)}` : 'Belum pernah masuk'}</p>
                    </div>
                  </div>
                  <button type="button" aria-label={`Ubah ${u.name}`} onClick={() => setView({ kind: 'edit', user: u })} className="-mr-2 grid size-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-canvas hover:text-ink">
                    <Pencil className="size-5" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </Card>
          <Pagination meta={data.meta} onPage={(page) => setQuery({ ...query, page })} />
        </>
      )}
      {view && (
        <Dialog title={{ create: 'Tambah pengguna', edit: 'Ubah pengguna', password: 'Kata sandi sementara' }[view.kind]} onClose={close}>
          {view.kind === 'password' ? (
            <TemporaryPassword email={view.email} password={view.password} onClose={close} />
          ) : (
            <UserForm {...(view.kind === 'edit' && { user: view.user })} onDone={close} onPassword={(email, password) => setView({ kind: 'password', email, password })} />
          )}
        </Dialog>
      )}
    </>
  );
}
