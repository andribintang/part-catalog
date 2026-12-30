import { useState } from 'react';
import { Card, PageHeader } from '../../components/ui/surface.tsx';
import { useTitle } from '../../lib/use-title.ts';
import { PasswordForm } from './auth-pages.tsx';
import { useCurrentUser } from './layout.tsx';

export function AccountPage() {
  useTitle('Akun saya');
  const user = useCurrentUser();
  const [saved, setSaved] = useState(false);
  return (
    <div className="max-w-md">
      <PageHeader title="Akun saya" description={`${user.email} · ${user.role.name}`} />
      <Card className="p-6">
        <h2 className="mb-4 font-bold">Ganti kata sandi</h2>
        {saved && (
          <p role="status" className="mb-4 rounded-xl bg-emerald-50 px-3.5 py-3 text-sm font-medium text-emerald-800">
            Kata sandi diganti. Perangkat lain sudah dikeluarkan.
          </p>
        )}
        <PasswordForm onDone={() => setSaved(true)} />
      </Card>
    </div>
  );
}
