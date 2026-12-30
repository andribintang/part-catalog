import type { CatalogDetail, CatalogSpots, PageHit, ViewerDocument } from '@pkh/shared';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronLeft, ChevronUp, Download, Expand, ImageDown, LayoutGrid, Link2, type LucideIcon, Maximize, MoveHorizontal, Search, Shrink, Tag, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { SaveButton } from '../../components/save-button.tsx';
import { ErrorState, Skeleton } from '../../components/ui/surface.tsx';
import { ApiError, api } from '../../lib/api.ts';
import { formatNumber, formatShortDate } from '../../lib/format.ts';
import { useConnectivity } from '../../lib/connectivity.ts';
import { keepForOffline } from '../../lib/offline.ts';
import { countUsage } from '../../lib/usage.ts';
import { useRecent } from '../../lib/use-recent.ts';
import { useTitle } from '../../lib/use-title.ts';
import { catalogItem } from '../public/catalogs.tsx';
import { useCatalog } from '../public/queries.ts';
import { DownloadDialog } from './download-dialog.tsx';
import { PartsPanel, SearchPanel, ThumbnailPanel } from './panels.tsx';
import { type Engine, MAX_SCALE, MIN_SCALE, openPdf } from './pdf-engine.ts';
import { type Selection, isPageVisible } from './spots.ts';
import { ShareDialog } from './share-dialog.tsx';

const ToolButton = ({ icon: Icon, label, onClick, disabled, pressed, className = '' }: { icon: LucideIcon; label: string; onClick: () => void; disabled?: boolean; pressed?: boolean; className?: string }) => (
  <button type="button" aria-label={label} title={label} aria-pressed={pressed} disabled={disabled} onClick={onClick} className={`grid size-11 shrink-0 place-items-center rounded-xl hover:bg-canvas disabled:opacity-35 ${pressed ? 'bg-brand-50 text-brand-700' : ''} ${className}`}>
    <Icon className="size-5" aria-hidden />
  </button>
);

function PageInput({ page, total, onGo }: { page: number; total: number; onGo: (page: number) => void }) {
  return (
    <form
      className="flex items-center gap-1.5 text-sm tabular-nums"
      onSubmit={(e) => {
        e.preventDefault();
        const input = e.currentTarget.elements.namedItem('page') as HTMLInputElement;
        const value = Number(input.value);
        if (Number.isInteger(value) && value >= 1 && value <= total) onGo(value);
        else input.value = String(page);
        input.blur();
      }}
    >
      <input key={page} name="page" defaultValue={page} inputMode="numeric" aria-label="Nomor halaman" onFocus={(e) => e.target.select()} className="h-11 w-12 rounded-lg border border-zinc-300 text-center text-base focus:outline-2 focus:outline-brand-600 md:text-sm" />
      <span className="whitespace-nowrap text-muted">/ {formatNumber(total)}</span>
    </form>
  );
}

/** Pencarian di perangkat, dipakai saat server tidak terjangkau. */
async function searchInPdf(engine: Engine | null, q: string): Promise<PageHit[]> {
  if (!engine) throw new Error('PDF belum terbuka');
  const squash = (s: string) => s.toLowerCase().replace(/[\s-]/g, '');
  const hits: PageHit[] = [];
  for (let page = 1; page <= engine.pdf.numPages; page++) {
    const { items } = await (await engine.pdf.getPage(page)).getTextContent();
    const text = items.map((i) => ('str' in i ? i.str : '')).join(' ');
    if (squash(text).includes(squash(q))) hits.push({ page, snippet: text.slice(0, 120) });
  }
  return hits;
}

function Viewer({ doc, catalog, slug, backTo, initialPage, partsOpen, onView }: { doc: ViewerDocument; catalog?: CatalogDetail; slug: string; backTo: string; initialPage: number; partsOpen: boolean; onView: (page: number, partsOpen: boolean) => void }) {
  const { savedAt } = useConnectivity();
  const [downloading, setDownloading] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [error, setError] = useState(false);
  const [page, setPage] = useState(initialPage);
  const [zoom, setZoom] = useState({ scale: 1, mode: 'page-width' });
  const [panel, setPanel] = useState<'pages' | 'search' | 'parts' | null>(partsOpen && doc.partsPath ? 'parts' : null);
  const [sharing, setSharing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [query, setQuery] = useState(() => new URLSearchParams(window.location.search).get('cari') ?? '');
  const [selection, setSelection] = useState<Selection | null>(null);
  const { data: spots } = useQuery({
    // Alamat file ikut menjadi kunci, supaya letaknya selalu dari versi yang sedang dibaca.
    queryKey: ['spots', doc.spotsPath, doc.fileUrl],
    queryFn: () => api.get<CatalogSpots>(doc.spotsPath!),
    enabled: !!doc.spotsPath && doc.textStatus !== 'none',
    staleTime: Infinity,
  });
  /** Halaman yang dituju saat PDF selesai dibuka; bisa berubah selama menunggu. */
  const start = useRef(initialPage);
  useTitle(doc.title);

  useEffect(() => {
    const abort = new AbortController();
    const box = container.current!;
    const showPage = (n: number) => {
      setPage(n);
      // Sorotan dilepas setelah pembaca berpindah dari gambar itu.
      setSelection((s) => (s && !isPageVisible(box, s.page) ? null : s));
    };
    openPdf(box, doc.fileUrl, () => start.current, { onPage: showPage, onScale: (scale, mode) => setZoom({ scale, mode }) }, abort.signal).then(
      (e) => !abort.signal.aborted && setEngine(e),
      () => !abort.signal.aborted && setError(true),
    );
    return () => {
      abort.abort();
      setEngine(null);
    };
  }, [doc.fileUrl]);

  useEffect(() => onView(page, panel === 'parts'), [page, panel, onView]);
  useEffect(() => engine?.search(query), [engine, query]);
  useEffect(() => {
    if (!spots) return;
    engine?.spots.set(spots, (picked) => {
      setSelection(picked);
      setPanel('parts');
    });
  }, [engine, spots]);
  useEffect(() => {
    // Menunggu panel terbuka: lebar halaman ikut berubah.
    const timer = setTimeout(() => engine?.spots.select(selection), 60);
    return () => clearTimeout(timer);
  }, [engine, selection]);
  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 2500);
    return () => clearTimeout(timer);
  }, [notice]);

  const goTo = (n: number) => {
    setSelection(null);
    if (engine) engine.goTo(n);
    else {
      start.current = n;
      setPage(n);
    }
    // Di HP panel menutupi halaman, jadi ditutup setelah memilih.
    if (window.innerWidth < 768 && panel !== 'parts') setPanel(null);
  };
  const toggleFullscreen = () => void (fullscreen ? document.exitFullscreen() : root.current!.requestFullscreen()).catch(() => {});
  const closePanel = () => {
    setPanel(null);
    setSelection(null);
  };
  const togglePanel = (name: 'pages' | 'search' | 'parts') => {
    setPanel(panel === name ? null : name);
    setSelection(null);
  };

  async function shareLink() {
    const url = `${window.location.origin}/baca/${slug}?hal=${page}`;
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: doc.title, url });
      else {
        await navigator.clipboard.writeText(url);
        setNotice('Tautan disalin');
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setNotice('Tautan gagal dibagikan');
    }
  }

  return (
    <div ref={root} className="flex h-dvh flex-col bg-white">
      <header className="flex h-14 shrink-0 items-center gap-1 border-b border-line px-1">
        <Link to={backTo} aria-label="Kembali" className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-canvas">
          <ChevronLeft className="size-6" aria-hidden />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-semibold md:text-base">{doc.title}</h1>
          {savedAt && <p role="status" className="truncate text-xs text-muted">Offline, {formatShortDate(savedAt)}</p>}
        </div>
        <ToolButton icon={Search} label="Cari di katalog" pressed={panel === 'search'} onClick={() => togglePanel('search')} />
        <ToolButton icon={Link2} label="Bagikan tautan" onClick={() => void shareLink()} />
        {/* Di HP judul sudah sempit; katalog disimpan dari daftarnya. */}
        {catalog && <SaveButton compact item={catalogItem(catalog)} className="hidden md:grid" />}
        {catalog && <ToolButton icon={Download} label="Unduh atau simpan offline" onClick={() => setDownloading(true)} />}
        <button type="button" disabled={!engine} onClick={() => setSharing(true)} className="mr-1 ml-1 flex h-10 shrink-0 items-center gap-2 rounded-xl bg-brand-600 px-3 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50">
          <ImageDown className="size-4" aria-hidden /> <span>JPG</span>
        </button>
      </header>

      <div className="relative flex min-h-0 flex-1">
        {panel === 'pages' && <ThumbnailPanel doc={doc} page={page} onSelect={goTo} onClose={() => setPanel(null)} />}
        {panel === 'search' && (
          <SearchPanel doc={doc} onQuery={setQuery} onSelect={goTo} onClose={() => setPanel(null)} searchOffline={(q) => searchInPdf(engine, q)} />
        )}
        {panel === 'parts' && doc.partsPath && <PartsPanel path={doc.partsPath} page={page} spots={spots} selection={selection} onSelection={setSelection} onSelect={goTo} onClose={closePanel} />}
        <div className="relative min-w-0 flex-1 bg-zinc-200">
          {/* PDF.js mewajibkan wadah berposisi absolut. */}
          <div ref={container} tabIndex={0} aria-label="Isi katalog" className={`absolute inset-0 touch-pan-x touch-pan-y overflow-auto overscroll-contain outline-none ${panel === 'parts' ? 'max-md:bottom-[60%]' : ''}`}>
            <div className="pdfViewer" />
          </div>
          {error ? (
            <div className="absolute inset-0 overflow-auto bg-canvas p-4">
              <ErrorState error={navigator.onLine ? new ApiError(0, 'PDF', 'Katalog gagal dibuka. Mungkin baru saja diperbarui; coba muat ulang.') : new ApiError(0, 'NETWORK', '')} onRetry={() => window.location.reload()} />
            </div>
          ) : (
            !engine && <Skeleton className="absolute inset-3 rounded-lg md:inset-x-1/4" />
          )}
          {engine && !error && doc.partsPath && doc.textStatus !== 'none' && panel !== 'parts' && (
            <button type="button" onClick={() => setPanel('parts')} className="absolute right-3 bottom-3 z-10 flex min-h-12 items-center gap-2 rounded-full bg-ink px-5 font-semibold text-white shadow-lg hover:bg-zinc-700 md:right-6 md:bottom-6">
              <Tag className="size-5" aria-hidden /> Part & harga
            </button>
          )}
          {notice && <p role="status" className="absolute top-4 left-1/2 -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-sm text-white">{notice}</p>}
        </div>
      </div>

      <footer className="flex shrink-0 items-center justify-between gap-1 border-t border-line px-1 pt-1 pb-[calc(0.25rem+env(safe-area-inset-bottom))] md:justify-center md:gap-4">
        <ToolButton icon={LayoutGrid} label="Semua halaman" pressed={panel === 'pages'} onClick={() => togglePanel('pages')} />
        <div className="flex items-center">
          <ToolButton icon={ChevronUp} label="Halaman sebelumnya" disabled={page <= 1} onClick={() => goTo(page - 1)} className="hidden sm:grid" />
          <PageInput page={page} total={doc.pageCount} onGo={goTo} />
          <ToolButton icon={ChevronDown} label="Halaman berikutnya" disabled={page >= doc.pageCount} onClick={() => goTo(page + 1)} className="hidden sm:grid" />
        </div>
        <div className="flex items-center">
          <ToolButton icon={ZoomOut} label="Perkecil" disabled={!engine || zoom.scale <= MIN_SCALE} onClick={() => engine?.zoomOut()} />
          <span className="hidden w-12 text-center text-sm text-muted tabular-nums sm:block" data-testid="zoom">{Math.round(zoom.scale * 100)}%</span>
          <ToolButton icon={ZoomIn} label="Perbesar" disabled={!engine || zoom.scale >= MAX_SCALE} onClick={() => engine?.zoomIn()} />
        </div>
        {zoom.mode === 'page-width' ? (
          <ToolButton icon={Maximize} label="Sesuaikan satu halaman" onClick={() => engine?.fit('page-fit')} />
        ) : (
          <ToolButton icon={MoveHorizontal} label="Sesuaikan lebar" onClick={() => engine?.fit('page-width')} />
        )}
        {document.fullscreenEnabled && <ToolButton icon={fullscreen ? Shrink : Expand} label={fullscreen ? 'Keluar dari layar penuh' : 'Layar penuh'} onClick={toggleFullscreen} />}
      </footer>
      {downloading && catalog && <DownloadDialog catalog={catalog} onClose={() => setDownloading(false)} />}
      {sharing && engine && <ShareDialog pdf={engine.pdf} page={page} slug={slug} title={doc.title} onClose={() => setSharing(false)} />}
    </div>
  );
}

const Loading = () => <Skeleton className="m-4 h-[80dvh]" />;
const Failed = ({ error, onRetry }: { error: unknown; onRetry: () => void }) => (
  <main className="mx-auto max-w-lg p-4 pt-20">
    <ErrorState error={error} onRetry={onRetry} />
    <p className="mt-4 text-center">
      <Link to="/katalog" className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline">Jelajahi katalog</Link>
    </p>
  </main>
);

/** Halaman dan panel part disimpan di URL, agar tautannya bisa dibagikan dan "Kembali" dari halaman part tidak kehilangan tempat. */
function useViewInUrl() {
  const [params] = useSearchParams();
  const [initial] = useState(() => ({ page: Math.max(1, Math.trunc(Number(params.get('hal'))) || 1), partsOpen: params.has('part') }));
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const [path] = useState(() => window.location.pathname);
  const [update] = useState(() => (page: number, partsOpen: boolean) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      // Tidak lewat router: navigate() di sini bisa membatalkan "Kembali" yang baru ditekan.
      if (window.location.pathname === path) window.history.replaceState(window.history.state, '', `?hal=${page}${partsOpen ? '&part=1' : ''}`);
    }, 400);
  });
  return [initial, update] as const;
}

/** Menunggu sebentar supaya halaman yang sedang dibaca dimuat lebih dulu. */
const OFFLINE_AFTER_MS = 5000;

export function CatalogReaderPage() {
  const { slug = '' } = useParams();
  const { data, error, refetch } = useCatalog(slug);
  const [initial, setView] = useViewInUrl();
  const item = data && catalogItem(data);
  useRecent(item);
  useEffect(() => {
    if (!data) return;
    countUsage({ type: 'catalog', slug: data.slug });
    const timer = setTimeout(() => void keepForOffline(data), OFFLINE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [data]);
  if (error && !data) return <Failed error={error} onRetry={() => void refetch()} />;
  if (!data) return <Loading />;
  return <Viewer key={data.document.fileUrl} catalog={data} doc={data.document} slug={data.slug} backTo={`/motor/${data.model.slug}`} initialPage={initial.page} partsOpen={initial.partsOpen} onView={setView} />;
}

export function PreviewPage() {
  const { id, versionId } = useParams();
  const { data, error, refetch } = useQuery({
    queryKey: ['admin', 'preview', id, versionId],
    queryFn: () => api.get<ViewerDocument>(`/admin/catalogs/${id}/versions/${versionId}/preview`),
  });
  const [initial, setView] = useViewInUrl();
  if (error && !data) return <Failed error={error} onRetry={() => void refetch()} />;
  if (!data) return <Loading />;
  return <Viewer key={data.fileUrl} doc={data} slug={`pratinjau-${id}`} backTo={`/admin/katalog/${id}`} initialPage={initial.page} partsOpen={initial.partsOpen} onView={setView} />;
}
