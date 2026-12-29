import type { PageMeta } from '@pkh/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatNumber } from '../../lib/format.ts';
import { Button } from './button.tsx';

export function Pagination({ meta, onPage }: { meta: PageMeta; onPage: (page: number) => void }) {
  if (meta.totalPages <= 1) return null;
  return (
    <nav aria-label="Halaman" className="mt-4 flex items-center justify-between gap-3">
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
  );
}
