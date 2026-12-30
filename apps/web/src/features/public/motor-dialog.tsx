import type { PartDetail } from '@pkh/shared';
import { BookOpen } from 'lucide-react';
import { Link } from 'react-router';
import { MotorPhoto } from '../../components/motor-photo.tsx';
import { buttonClass } from '../../components/ui/button.tsx';
import { Dialog } from '../../components/ui/dialog.tsx';
import { ErrorState, Skeleton } from '../../components/ui/surface.tsx';
import { facts } from './models.tsx';
import type { motorUses } from './parts.tsx';
import { useModel } from './queries.ts';

type Pages = PartDetail['catalogPages'];

export const PageLinks = ({ catalog: c, partNumber }: { catalog: Pages[number]; partNumber: string }) => (
  <p className="mt-2 flex flex-wrap gap-2">
    {c.pages.map((page) => (
      <Link key={page} to={`/baca/${c.slug}?hal=${page}&cari=${encodeURIComponent(c.number ?? partNumber)}`} className={buttonClass('secondary')}>Halaman {page}</Link>
    ))}
  </p>
);

/** Ringkasan motor pemakai part, tanpa meninggalkan halaman part. */
export function MotorDialog({ use, part, onClose }: { use: ReturnType<typeof motorUses>[number]; part: PartDetail; onClose: () => void }) {
  const { data: m, error, refetch } = useModel(use.slug);
  // Satu model bisa punya beberapa katalog; yang periodenya sama dengan pilihan ini didahulukan.
  const ofModel = m?.catalogs.filter((c) => part.catalogPages.some((p) => p.slug === c.slug)) ?? [];
  const sameYears = ofModel.filter((c) => c.periodStart === use.yearStart && c.periodEnd === use.yearEnd);
  const shown = (sameYears.length ? sameYears : ofModel).map((c) => part.catalogPages.find((p) => p.slug === c.slug)!);
  return (
    <Dialog title={use.label} onClose={onClose}>
      {error && !m ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !m ? (
        <Skeleton className="h-48" />
      ) : (
        <div className="space-y-5">
          <div className="flex items-center gap-4">
            <MotorPhoto photo={m.photo} name={m.name} className="aspect-4/3 w-32 shrink-0 rounded-xl border border-line" />
            <div className="min-w-0">
              <p className="display text-2xl break-words normal-case">{m.name}</p>
              <p className="mt-1 text-sm text-muted">{facts(m) || m.category.name}</p>
            </div>
          </div>
          <div>
            <h3 className="font-semibold">Letak part ini di katalog</h3>
            {shown.length ? (
              <ul className="mt-2 space-y-4">
                {shown.map((c) => (
                  <li key={c.slug}>
                    <p className="flex items-center gap-2"><BookOpen className="size-4 text-muted" aria-hidden /> {c.title}</p>
                    <PageLinks catalog={c} partNumber={part.partNumber} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-muted">Belum tercantum di katalog motor ini.</p>
            )}
          </div>
          <Link to={`/motor/${m.slug}`} className={`${buttonClass('ghost')} w-full`}>Semua katalog {m.name}</Link>
        </div>
      )}
    </Dialog>
  );
}
