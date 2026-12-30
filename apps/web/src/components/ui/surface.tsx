import type { LucideIcon } from 'lucide-react';
import { CloudOff, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { ApiError } from '../../lib/api.ts';
import { Button } from './button.tsx';

export const Card = ({ className = '', children }: { className?: string; children: ReactNode }) => (
  <div className={`rounded-2xl border border-line bg-white ${className}`}>{children}</div>
);

const TONES = {
  neutral: 'bg-zinc-100 text-zinc-700',
  success: 'bg-emerald-50 text-emerald-800',
  warning: 'bg-amber-50 text-amber-900',
};

export const Badge = ({ tone = 'neutral', children }: { tone?: keyof typeof TONES; children: ReactNode }) => (
  <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap ${TONES[tone]}`}>
    {children}
  </span>
);

export function PageHeader({ title, description, action }: { title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="display text-4xl break-words">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export const SectionTitle = ({ children }: { children: ReactNode }) => (
  <h2 className="display mb-4 flex items-center gap-2.5 text-2xl">
    <span className="h-5 w-2 -skew-x-12 bg-brand-600" aria-hidden />
    <span>{children}</span>
  </h2>
);

interface StateProps {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}

export const EmptyState = ({ icon: Icon, title, children, action }: StateProps) => (
  <Card className="flex flex-col items-center px-6 py-14 text-center">
    <span className="mb-4 grid size-12 place-items-center rounded-full bg-canvas text-muted">
      <Icon className="size-6" aria-hidden />
    </span>
    <h2 className="text-lg font-semibold">{title}</h2>
    {children && <p className="mt-1.5 max-w-md text-muted">{children}</p>}
    {action && <div className="mt-5">{action}</div>}
  </Card>
);

export function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const offline = error instanceof ApiError && error.code === 'NETWORK';
  return (
    <EmptyState
      icon={offline ? CloudOff : TriangleAlert}
      title={offline ? 'Anda sedang offline' : 'Data gagal dimuat'}
      action={
        <Button variant="secondary" onClick={onRetry}>
          Coba lagi
        </Button>
      }
    >
      {offline
        ? 'Halaman ini belum tersimpan di perangkat. Sambungkan internet lalu coba lagi.'
        : error instanceof ApiError
          ? error.message
          : 'Terjadi gangguan yang tidak terduga.'}
    </EmptyState>
  );
}

export const Skeleton = ({ className = '' }: { className?: string }) => (
  <div className={`animate-pulse rounded-2xl bg-zinc-200/70 ${className}`} aria-hidden />
);

export const FormError = ({ children }: { children?: ReactNode }) =>
  children ? (
    <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 px-3.5 py-3 text-sm font-medium text-red-800">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      {children}
    </p>
  ) : null;
