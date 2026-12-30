import { Search } from 'lucide-react';
import { useNavigate } from 'react-router';
import { searches } from '../lib/library.ts';

export function SearchForm({ defaultValue = '', large, autoFocus }: { defaultValue?: string; large?: boolean; autoFocus?: boolean }) {
  const navigate = useNavigate();
  return (
    <form
      role="search"
      className="relative w-full"
      onSubmit={(e) => {
        e.preventDefault();
        const q = String(new FormData(e.currentTarget).get('q')).trim();
        if (!q) return;
        searches.add(q);
        void navigate(`/cari?${new URLSearchParams({ q })}`);
      }}
    >
      <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted" aria-hidden />
      <input
        key={defaultValue}
        name="q"
        type="search"
        enterKeyHint="search"
        maxLength={100}
        defaultValue={defaultValue}
        autoFocus={autoFocus}
        aria-label="Cari Part Number, nama part, atau model motor"
        placeholder="Part, nomor, atau model motor"
        className={`w-full rounded-2xl border border-zinc-300 bg-white pl-12 text-base text-ink placeholder:text-zinc-500 focus:outline-2 focus:outline-brand-600 ${large ? 'h-14 pr-24' : 'h-11 pr-4'}`}
      />
      {large && (
        <button className="absolute top-1.5 right-1.5 h-11 rounded-xl bg-brand-600 px-5 text-sm font-semibold text-white hover:bg-brand-700">
          Cari
        </button>
      )}
    </form>
  );
}
