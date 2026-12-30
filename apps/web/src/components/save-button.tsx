import { Bookmark } from 'lucide-react';
import { type LibraryItem, favorites } from '../lib/library.ts';
import { buttonClass } from './ui/button.tsx';

export function SaveButton({ item, compact, className = '' }: { item: LibraryItem; compact?: boolean; className?: string }) {
  const saved = favorites.use().some((i) => i.url === item.url);
  const label = saved ? 'Hapus dari tersimpan' : 'Simpan';
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={compact ? `Simpan ${item.title}` : undefined}
      title={label}
      onClick={() => (saved ? favorites.remove(item) : favorites.add(item))}
      className={`${compact ? 'size-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-canvas hover:text-ink' : buttonClass('secondary')} ${className || (compact ? 'grid' : '')}`}
    >
      <Bookmark className={`size-5 ${saved ? 'fill-brand-600 text-brand-600' : ''}`} aria-hidden />
      {!compact && (saved ? 'Tersimpan' : 'Simpan')}
    </button>
  );
}
