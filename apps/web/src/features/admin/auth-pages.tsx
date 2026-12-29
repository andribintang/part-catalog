import { type CurrentUser, PASSWORD_MIN } from '@pkh/shared';
import { useMutation } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { Logo } from '../../components/logo.tsx';
import { Button } from '../../components/ui/button.tsx';
import { TextField } from '../../components/ui/field.tsx';
import { Card, FormError } from '../../components/ui/surface.tsx';
import { ApiError, api } from '../../lib/api.ts';
import { useTitle } from '../../lib/use-title.ts';
import { useSession, useSetSession } from './session.ts';

export const fieldsOf = (error: unknown) => (error instanceof ApiError ? error.fields : {});
/** Pesan umum hanya ditampilkan bila galatnya tidak menempel di salah satu isian. */
export const formMessage = (error: Error | null) =>
  error && Object.keys(fieldsOf(error)).length === 0 ? error.message : undefined;

const Centered = ({ children }: { children: ReactNode }) => (
  <main className="grid min-h-dvh place-items-center px-4 py-10">
    <div className="w-full max-w-sm">
      <div className="mb-8 flex justify-center">
        <Logo />
      </div>
      {children}
    </div>
  </main>
);

export function LoginPage() {
  useTitle('Masuk');
  const { data: user } = useSession();
  const setSession = useSetSession();
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/admin';
  const login = useMutation({
    mutationFn: (body: object) => api.post<CurrentUser>('/auth/login', body),
    onSuccess: setSession,
  });
  const fields = fieldsOf(login.error);
  if (user) return <Navigate to={from} replace />;
  return (
    <Centered>
      <Card className="p-6">
        <h1 className="mb-5 text-xl font-bold">Masuk ke dashboard</h1>
        <form
          noValidate
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            login.mutate(Object.fromEntries(new FormData(e.currentTarget)));
          }}
        >
          <FormError>{formMessage(login.error)}</FormError>
          <TextField label="Email" name="email" type="email" autoComplete="username" autoFocus error={fields.email} />
          <TextField label="Kata sandi" name="password" type="password" autoComplete="current-password" error={fields.password} />
          <Button type="submit" loading={login.isPending} className="w-full">
            Masuk
          </Button>
        </form>
      </Card>
      <p className="mt-6 text-center">
        <Link to="/" className="inline-flex min-h-11 items-center text-sm font-medium text-muted hover:text-ink">
          Kembali ke katalog
        </Link>
      </p>
    </Centered>
  );
}

export function PasswordForm({ onDone }: { onDone?: () => void }) {
  const setSession = useSetSession();
  const [mismatch, setMismatch] = useState(false);
  const change = useMutation({
    mutationFn: (body: object) => api.post<CurrentUser>('/auth/change-password', body),
    onSuccess: (user) => {
      setSession(user);
      onDone?.();
    },
  });
  const fields = fieldsOf(change.error);
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const { confirm, ...body } = Object.fromEntries(new FormData(form));
        const differs = confirm !== body.newPassword;
        setMismatch(differs);
        if (!differs) change.mutate(body, { onSuccess: () => form.reset() });
      }}
    >
      <FormError>{formMessage(change.error)}</FormError>
      <TextField label="Kata sandi saat ini" name="currentPassword" type="password" autoComplete="current-password" error={fields.currentPassword} />
      <TextField label="Kata sandi baru" name="newPassword" type="password" autoComplete="new-password" hint={`Minimal ${PASSWORD_MIN} karakter.`} error={fields.newPassword} />
      <TextField label="Ulangi kata sandi baru" name="confirm" type="password" autoComplete="new-password" error={mismatch ? 'Kata sandi tidak sama' : undefined} />
      <Button type="submit" loading={change.isPending} className="w-full">
        Simpan kata sandi
      </Button>
    </form>
  );
}

export function ForcedPasswordPage() {
  useTitle('Ganti kata sandi');
  return (
    <Centered>
      <Card className="p-6">
        <h1 className="text-xl font-bold">Buat kata sandi baru</h1>
        <p className="mt-1.5 mb-5 text-sm text-muted">Anda masuk dengan kata sandi sementara. Ganti dulu untuk melanjutkan.</p>
        <PasswordForm />
      </Card>
    </Centered>
  );
}
