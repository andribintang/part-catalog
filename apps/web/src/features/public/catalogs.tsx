import type { CatalogSummary } from '@pkh/shared';
import { BookOpen, ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { formatNumber, formatSize, formatYears } from '../../lib/format.ts';

export const Cover = ({ url, className = '' }: { url: string | null; className?: string }) => (
  <span className={`grid shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-canvas ${className}`}>
    {url ? <img src={url} alt="" loading="lazy" decoding="async" className="size-full object-cover object-top" /> : <BookOpen className="size-6 text-zinc-300" aria-hidden />}
  </span>
);

export const CatalogList = ({ catalogs }: { catalogs: CatalogSummary[] }) => (
  <ul className="grid gap-3 md:grid-cols-2">
    {catalogs.map((c) => (
      <li key={c.id}>
        <Link to={`/baca/${c.slug}`} className="group flex h-full items-center gap-4 rounded-2xl border border-line bg-white p-3 pr-4 transition-colors hover:border-zinc-400">
          <Cover url={c.coverUrl} className="h-24 w-18" />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold break-words">{c.title}</span>
            <span className="mt-0.5 block text-sm text-muted">{[c.model.name, formatYears(c.periodStart, c.periodEnd)].filter(Boolean).join(' · ')}</span>
            {c.variants.length > 0 && <span className="mt-0.5 line-clamp-1 text-sm text-muted">{c.variants.map((v) => v.name).join(', ')}</span>}
            <span className="mt-1.5 block text-sm text-muted">
              {formatNumber(c.pageCount ?? 0)} halaman{c.fileSize !== null && `, ${formatSize(c.fileSize)}`}
            </span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-zinc-400 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>
      </li>
    ))}
  </ul>
);
