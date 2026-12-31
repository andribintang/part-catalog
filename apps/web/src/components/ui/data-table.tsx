import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import type { ReactNode } from 'react';

export const TH = 'sticky top-0 z-[1] h-11 border-b border-line bg-canvas px-3 text-left text-xs font-semibold whitespace-nowrap text-muted';
export const TD = 'h-14 border-b border-line px-3 whitespace-nowrap group-last:border-0';

/** Tabel desktop: satu data satu baris. Kolom teks panjang diberi lebar tersisa dan dipotong rapi. */
export const DataTable = ({ label, className = '', children }: { label: string; className?: string; children: ReactNode }) => (
  // `clip`, bukan `hidden`: judul kolom tetap menempel di atas layar saat digulir.
  <div className={`overflow-clip rounded-2xl border border-line bg-white ${className}`}>
    <table aria-label={label} className="w-full table-fixed border-separate border-spacing-0 text-sm">{children}</table>
  </div>
);

/** Judul kolom yang bisa diklik: klik pertama memakai `first`, klik berikutnya membalik arahnya. */
export function SortHeader({ children, asc, desc, first = asc, value, onSort, className = '' }: { children: string; asc: string; desc: string; first?: string; value: string; onSort: (sort: string) => void; className?: string }) {
  const active = value === asc ? 'ascending' : value === desc ? 'descending' : undefined;
  const Icon = active === 'ascending' ? ArrowUp : active ? ArrowDown : ArrowUpDown;
  return (
    <th scope="col" aria-sort={active} className={`${TH} ${className}`}>
      <button
        type="button"
        onClick={() => onSort(active ? (value === asc ? desc : asc) : first)}
        className={`-mx-2 inline-flex min-h-9 items-center gap-1.5 rounded-xl px-2 hover:bg-black/5 hover:text-ink ${active ? 'text-ink' : ''}`}
      >
        {children} <Icon className={`size-3.5 ${active ? 'text-brand-600' : 'text-zinc-400'}`} aria-hidden />
      </button>
    </th>
  );
}
