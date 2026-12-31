import type { PageMeta } from '@pkh/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatNumber } from '../../lib/format.ts';
import { Button } from './button.tsx';

interface Props {
  meta: PageMeta;
  onPage: (page: number) => void;
  /** Pilihan jumlah baris per halaman; tanpa ini jumlahnya tetap. */
  limits?: number[];
  onLimit?: (limit: number) => void;
}

export function Pagination({ meta, onPage, limits, onLimit }: Props) {
  if (meta.totalPages <= 1 && meta.total <= (limits?.[0] ?? Infinity)) return null;
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      {limits && onLimit && (
        <label className="flex items-center gap-2 text-sm text-muted">
          <select value={meta.limit} onChange={(e) => onLimit(Number(e.target.value))} aria-label="Jumlah per halaman" className="min-h-11 rounded-xl border border-zinc-300 bg-white px-2 text-ink">
            {[...new Set([...limits, meta.limit])].sort((a, b) => a - b).map((l) => <option key={l}>{l}</option>)}
          </select>
          per halaman, {formatNumber((meta.page - 1) * meta.limit + 1)}–{formatNumber(Math.min(meta.total, meta.page * meta.limit))} dari {formatNumber(meta.total)}
        </label>
      )}
      {meta.totalPages > 1 && (
        <nav aria-label="Halaman" className="flex grow items-center justify-between gap-3 data-compact:sm:grow-0" data-compact={limits && ''}>
          <Button variant="secondary" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>
            <ChevronLeft className="size-4" aria-hidden /> Sebelumnya
          </Button>
          <span className="text-sm text-muted">
            {formatNumber(meta.page)} / {formatNumber(meta.totalPages)}
          </span>
          <Button variant="secondary" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)}>
            Berikutnya <ChevronRight className="size-4" aria-hidden />
          </Button>
        </nav>
      )}
    </div>
  );
}
