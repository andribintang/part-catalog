import type { CatalogSummary } from '@pkh/shared';
import { BookOpen } from 'lucide-react';
import { Link } from 'react-router';
import { SaveButton } from '../../components/save-button.tsx';
import { formatNumber, formatSize, formatYears } from '../../lib/format.ts';
import type { LibraryItem } from '../../lib/library.ts';

/** Sampul tampil utuh: judul ada di tepi atas dan gambar motornya sampai ke tepi bawah. */
export const Cover = ({ url, className = '' }: { url: string | null; className?: string }) => (
  <span data-testid="cover" className={`relative grid aspect-video shrink-0 place-items-center overflow-hidden rounded-lg border border-line ${url ? 'bg-white' : 'bg-canvas'} ${className}`}>
    {url ? <img src={url} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full object-contain" /> : <BookOpen className="size-6 text-zinc-300" aria-hidden />}
  </span>
);

export const catalogItem = (c: CatalogSummary): LibraryItem => ({ kind: 'catalog', url: `/baca/${c.slug}`, title: c.title, detail: c.model.name });

export const CatalogList = ({ catalogs }: { catalogs: CatalogSummary[] }) => (
  <ul className="grid gap-3 md:grid-cols-[repeat(auto-fit,minmax(26rem,1fr))]">
    {catalogs.map((c) => (
      <li key={c.id} className="race-card flex items-center pr-2">
        <Link to={`/baca/${c.slug}`} className="flex h-full min-w-0 flex-1 items-center gap-4 p-3">
          <Cover url={c.coverUrl} className="w-32 sm:w-44" />
          <span className="min-w-0 flex-1">
            <span className="display block text-xl break-words normal-case">{c.title}</span>
            <span className="mt-0.5 block text-sm text-muted">{[c.model.name, formatYears(c.periodStart, c.periodEnd)].filter(Boolean).join(' · ')}</span>
            {c.variants.length > 0 && <span className="mt-0.5 line-clamp-1 text-sm text-muted">{c.variants.map((v) => v.name).join(', ')}</span>}
            <span className="mt-1.5 block text-sm text-muted">
              {formatNumber(c.pageCount ?? 0)} halaman{c.fileSize !== null && `, ${formatSize(c.fileSize)}`}
            </span>
          </span>
        </Link>
        <SaveButton compact item={catalogItem(c)} />
      </li>
    ))}
  </ul>
);
