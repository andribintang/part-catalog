import { type CatalogSpots, type PageHit, type PageParts, type ViewerDocument, normalizePartNumber } from '@pkh/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/button.tsx';
import { Skeleton } from '../../components/ui/surface.tsx';
import { api } from '../../lib/api.ts';
import { formatNumber } from '../../lib/format.ts';
import { PartRow } from '../public/parts.tsx';
import { type Selection, refsByNumber, selectRef } from './spots.ts';

const FULL = 'inset-0 md:w-72';
/** Di HP hanya menutupi bagian bawah, supaya gambar di katalog tetap terlihat. */
const SHEET = 'inset-x-0 bottom-0 h-3/5 rounded-t-2xl border-t border-line shadow-[0_-8px_24px_rgb(0_0_0/0.15)] md:h-auto md:w-96 md:rounded-none md:border-t-0 md:shadow-none';

const Panel = ({ title, onClose, children, sheet = false }: { title: string; onClose: () => void; children: ReactNode; sheet?: boolean }) => (
  <aside aria-label={title} className={`absolute z-20 flex flex-col bg-white md:static md:shrink-0 md:border-r md:border-line ${sheet ? SHEET : FULL}`}>
    <div className="flex h-14 shrink-0 items-center justify-between border-b border-line pr-1 pl-4">
      <h2 className="font-semibold">{title}</h2>
      <button type="button" aria-label={`Tutup ${title.toLowerCase()}`} onClick={onClose} className="grid size-11 place-items-center rounded-xl hover:bg-canvas">
        <X className="size-5" aria-hidden />
      </button>
    </div>
    {children}
  </aside>
);

/** Pengganti thumbnail yang belum tersimpan saat offline. */
const BLANK = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E";

export function ThumbnailPanel({ doc, page, onSelect, onClose }: { doc: ViewerDocument; page: number; onSelect: (page: number) => void; onClose: () => void }) {
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Jangan dikembalikan: di Chrome terbaru hasilnya Promise, sedangkan React mengira itu fungsi pembersih.
    void current.current?.scrollIntoView({ block: 'nearest' });
  }, [page]);
  return (
    <Panel title="Halaman" onClose={onClose}>
      <ol className="grid flex-1 auto-rows-min grid-cols-3 gap-1 overflow-y-auto p-3 md:grid-cols-2">
        {Array.from({ length: doc.pageCount }, (_, i) => i + 1).map((n) => (
          <li key={n} className="[content-visibility:auto] [contain-intrinsic-size:auto_11rem] p-1">
            <button ref={n === page ? current : null} type="button" aria-label={`Halaman ${n}`} aria-current={n === page ? 'page' : undefined} onClick={() => onSelect(n)} className="w-full text-center">
              <img
                src={doc.thumbUrl.replace('{page}', String(n))}
                alt=""
                loading="lazy"
                decoding="async"
                onError={(e) => (e.currentTarget.src = BLANK)}
                className={`aspect-3/4 w-full rounded-lg border bg-canvas object-contain ${n === page ? 'border-brand-600 ring-2 ring-brand-600' : 'border-line'}`}
              />
              <span className={`mt-1 block text-xs ${n === page ? 'font-bold text-brand-700' : 'text-muted'}`}>{n}</span>
            </button>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

/** Selama digulir nomor halaman terus berubah; daftar baru diminta setelah berhenti. */
const SETTLE_MS = 300;

const joinPages = (pages: number[]) => (pages.length > 1 ? `${pages.slice(0, -1).join(', ')} dan ${pages.at(-1)}` : String(pages[0]));

export function PartsPanel({ path, page: visiblePage, spots, selection, onSelection, onSelect, onClose }: {
  path: string;
  page: number;
  spots: CatalogSpots | undefined;
  selection: Selection | null;
  onSelection: (selection: Selection) => void;
  onSelect: (page: number) => void;
  onClose: () => void;
}) {
  // Angka yang diketuk bisa berada di halaman lain yang juga terlihat di layar.
  const page = selection?.page ?? visiblePage;
  const [settled, setSettled] = useState(page);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(page), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [page]);
  const shown = selection?.page ?? settled;
  const { data, error, isPlaceholderData, refetch } = useQuery({
    queryKey: ['page-parts', path, shown],
    queryFn: () => api.get<PageParts>(path.replace('{page}', String(shown))),
    placeholderData: keepPreviousData,
  });
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const chosen = list.current?.querySelector('[data-selected]');
    // Jangan dikembalikan, alasannya sama dengan scrollIntoView di atas.
    if (chosen) void chosen.scrollIntoView({ block: 'center' });
    else if (!selection) void list.current?.scrollTo(0, 0);
  }, [data, selection]);
  const refs = spots ? refsByNumber(spots, shown) : new Map<string, number>();
  const isChosen = (partNumber: string) => !!selection?.numbers.includes(normalizePartNumber(partNumber));
  const unlisted = data && !isPlaceholderData ? (selection?.numbers.filter((n) => !data.parts.some((p) => normalizePartNumber(p.partNumber) === n)) ?? []) : [];
  return (
    <Panel sheet title="Part & harga" onClose={onClose}>
      <div ref={list} aria-live="polite" aria-busy={isPlaceholderData || shown !== page} className={`flex-1 overflow-y-auto overscroll-contain ${isPlaceholderData ? 'opacity-50' : ''}`}>
        {error ? (
          <div className="p-4 text-sm">
            <p>{navigator.onLine ? 'Daftar part gagal dimuat.' : 'Harga perlu koneksi internet. Katalognya tetap bisa dibaca.'}</p>
            <Button variant="secondary" className="mt-3" onClick={() => void refetch()}>Coba lagi</Button>
          </div>
        ) : !data ? (
          <Skeleton className="m-4 h-32" />
        ) : data.parts.length || unlisted.length ? (
          <>
            {unlisted.length > 0 && (
              <div data-selected className="border-b border-line bg-amber-50 px-4 py-3 text-sm text-amber-950 md:px-5">
                {unlisted.map((n) => (
                  <p key={n}>
                    {selection!.ref !== null && `Nomor ${selection!.ref}: `}<span className="font-mono font-semibold">{n}</span> belum ada di daftar harga.
                  </p>
                ))}
              </div>
            )}
            <div className="border-b border-line bg-canvas px-4 py-2 text-sm text-muted md:px-5">
              {!data.parts.length || data.page === shown ? (
                <>
                  {formatNumber(data.parts.length)} part di halaman {joinPages(data.pages?.length ? data.pages : [data.page])}
                  {refs.size > 0 && <span className="block">Ketuk angka di gambar atau baris daftar untuk melihat harganya.</span>}
                </>
              ) : (
                <>
                  Daftar part ada di halaman berikutnya.{' '}
                  <button type="button" onClick={() => onSelect(data.page)} className="min-h-11 font-medium text-ink underline underline-offset-4">Buka halaman {data.page}</button>
                </>
              )}
            </div>
            <ul className="divide-y divide-line">
              {data.parts.map((p) => {
                const ref = refs.get(normalizePartNumber(p.partNumber));
                const chosen = isChosen(p.partNumber);
                return (
                  <li key={p.id} data-selected={chosen || undefined} aria-current={chosen || undefined} className={`flex items-stretch ${chosen ? 'bg-amber-100 shadow-[inset_4px_0_0_var(--color-brand-600)]' : ''}`}>
                    {ref !== undefined && (
                      <button type="button" aria-label={`Tunjukkan nomor ${ref} di gambar`} onClick={() => onSelection(selectRef(spots!, shown, ref))} className="group/ref grid w-12 shrink-0 place-items-center">
                        <span className={`grid size-8 place-items-center rounded-full text-sm font-semibold tabular-nums ${chosen ? 'bg-brand-600 text-white' : 'bg-canvas text-ink group-hover/ref:bg-line'}`}>{ref}</span>
                      </button>
                    )}
                    <div className={`min-w-0 flex-1 ${ref !== undefined ? '[&>a]:pl-1' : ''}`}><PartRow part={p} /></div>
                  </li>
                );
              })}
            </ul>
            <p className="border-t border-line p-4 text-sm text-muted md:px-5">Harga adalah HET terbaru. Nomor yang tidak ada di daftar harga tidak ditampilkan di sini.</p>
          </>
        ) : (
          <p className="p-4 text-sm text-muted">Tidak ada part berharga di halaman ini. Buka halaman yang memuat daftar Part Number.</p>
        )}
      </div>
    </Panel>
  );
}

export function SearchPanel({ doc, onQuery, onSelect, onClose, searchOffline }: {
  doc: ViewerDocument;
  onQuery: (q: string) => void;
  onSelect: (page: number) => void;
  onClose: () => void;
  searchOffline: (q: string) => Promise<PageHit[]>;
}) {
  const [q, setQ] = useState('');
  const { data, error, isFetching } = useQuery({
    queryKey: ['page-search', doc.searchPath, q],
    // Saat server tidak terjangkau, teks dibaca langsung dari PDF di perangkat.
    queryFn: () => api.get<PageHit[]>(`${doc.searchPath}?${new URLSearchParams({ q })}`).catch(() => searchOffline(q)),
    enabled: q.length >= 2,
    staleTime: Infinity,
  });
  return (
    <Panel title="Cari di katalog" onClose={onClose}>
      <form
        role="search"
        className="flex gap-2 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          const text = String(new FormData(e.currentTarget).get('q')).trim();
          setQ(text);
          onQuery(text);
        }}
      >
        <input name="q" type="search" enterKeyHint="search" autoFocus minLength={2} maxLength={100} aria-label="Kata atau Part Number" placeholder="Kata atau Part Number" className="min-h-11 min-w-0 flex-1 rounded-xl border border-zinc-300 px-3.5 text-base focus:outline-2 focus:outline-brand-600 md:text-sm" />
        <Button type="submit">Cari</Button>
      </form>
      <div className="flex-1 overflow-y-auto px-4 pb-4" aria-live="polite">
        {doc.textStatus === 'none' ? (
          <p className="text-sm text-muted">Katalog ini hasil scan, jadi teksnya belum bisa dicari atau disalin.</p>
        ) : isFetching ? (
          <Skeleton className="h-32" />
        ) : error ? (
          <p className="text-sm text-red-700">Pencarian gagal. Coba lagi.</p>
        ) : data ? (
          <>
            <p className="mb-2 text-sm text-muted">{data.length ? `Ditemukan di ${formatNumber(data.length)} halaman` : `"${q}" tidak ditemukan.`}</p>
            <ul className="divide-y divide-line">
              {data.map((hit) => (
                <li key={hit.page}>
                  <button type="button" onClick={() => onSelect(hit.page)} className="w-full py-3 text-left text-sm hover:text-brand-700">
                    <span className="font-semibold">Halaman {hit.page}</span>
                    <span className="mt-0.5 line-clamp-2 break-words text-muted">{hit.snippet}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </Panel>
  );
}
