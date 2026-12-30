import { Bike, ChevronRight, CircleGauge, Mountain, Zap, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { ErrorState, Skeleton } from '../../components/ui/surface.tsx';
import { formatNumber } from '../../lib/format.ts';
import { useCategories } from './queries.ts';

const ICONS: Record<string, LucideIcon> = { sport: CircleGauge, 'big-bike': Mountain, 'electric-vehicle': Zap };

export function CategoryGrid() {
  const { data, error, refetch } = useCategories();
  if (error && !data) return <ErrorState error={error} onRetry={() => void refetch()} />;
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      {!data && Array.from({ length: 5 }, (_, i) => <li key={i}><Skeleton className="h-20" /></li>)}
      {data?.map((c) => {
        const Icon = ICONS[c.slug] ?? Bike;
        return (
          <li key={c.id}>
            <Link
              to={`/katalog/${c.slug}`}
              className={`race-card group flex h-full min-h-20 items-center gap-4 px-4 py-3 ${c.modelCount ? '' : 'text-muted'}`}
            >
              <Icon className={`size-6 ${c.modelCount ? 'text-brand-600' : 'text-zinc-400'}`} aria-hidden />
              <span className="flex-1">
                <span className="display block text-xl">{c.name}</span>
                <span className="text-sm text-muted">
                  {c.modelCount ? `${formatNumber(c.modelCount)} model` : 'Belum ada model'}
                </span>
              </span>
              <ChevronRight className="size-5 text-zinc-400 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
