import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Crop, Download, Share2 } from 'lucide-react';
import { type PointerEvent, useEffect, useRef, useState } from 'react';
import { Button, buttonClass } from '../../components/ui/button.tsx';
import { Dialog } from '../../components/ui/dialog.tsx';
import { FormError, Skeleton } from '../../components/ui/surface.tsx';
import { FULL_PAGE, type Region, pageToJpeg } from './page-image.ts';

const MIN_REGION = 0.04;

/** Gambar dibuat begitu dialog terbuka, karena Web Share hanya diizinkan sesaat setelah tombol disentuh. */
function useJpeg(pdf: PDFDocumentProxy, page: number, region: Region, fileName: string) {
  const [state, setState] = useState<{ file: File; url: string } | { error: string } | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    let url: string | undefined;
    pageToJpeg(pdf, page, region, abort.signal).then(
      (blob) => {
        if (abort.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setState({ file: new File([blob], fileName, { type: 'image/jpeg' }), url });
      },
      (error: Error) => !abort.signal.aborted && setState({ error: error.message }),
    );
    return () => {
      abort.abort();
      if (url) URL.revokeObjectURL(url);
      setState(null);
    };
  }, [pdf, page, region, fileName]);
  return state;
}

function CropArea({ url, onSelect }: { url: string; onSelect: (region: Region) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [start, setStart] = useState<{ x: number; y: number } | null>(null);
  const [region, setRegion] = useState<Region | null>(null);
  const at = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
  };
  return (
    <>
      <p className="mb-3 text-sm text-muted">Geser pada gambar untuk memilih area.</p>
      <div
        ref={box}
        data-testid="crop-area"
        className="relative touch-none overflow-hidden rounded-xl border border-line select-none"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setStart(at(e));
          setRegion(null);
        }}
        onPointerMove={(e) => {
          if (!start) return;
          const p = at(e);
          setRegion({ x: Math.min(p.x, start.x), y: Math.min(p.y, start.y), width: Math.abs(p.x - start.x), height: Math.abs(p.y - start.y) });
        }}
        onPointerUp={() => setStart(null)}
        onPointerCancel={() => setStart(null)}
      >
        <img src={url} alt="Halaman katalog" draggable={false} className="block w-full" />
        {region && (
          <span
            className="absolute border-2 border-brand-600 bg-brand-600/10"
            style={{ left: `${region.x * 100}%`, top: `${region.y * 100}%`, width: `${region.width * 100}%`, height: `${region.height * 100}%` }}
          />
        )}
      </div>
      <Button
        className="mt-4 w-full"
        disabled={!region || !!start || region.width < MIN_REGION || region.height < MIN_REGION}
        onClick={() => region && onSelect(region)}
      >
        Pakai area ini
      </Button>
    </>
  );
}

export function ShareDialog({ pdf, page, slug, title, onClose }: { pdf: PDFDocumentProxy; page: number; slug: string; title: string; onClose: () => void }) {
  const [region, setRegion] = useState(FULL_PAGE);
  const [cropping, setCropping] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const jpeg = useJpeg(pdf, page, region, `${slug}-hal-${page}.jpg`);
  const ready = jpeg && 'file' in jpeg ? jpeg : null;
  const canShare = ready && navigator.canShare?.({ files: [ready.file] });

  async function share(file: File) {
    setShareError(null);
    try {
      await navigator.share({ files: [file], title: `${title}, halaman ${page}` });
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setShareError('Gambar gagal dibagikan. Gunakan tombol unduh.');
    }
  }

  return (
    <Dialog title={cropping ? 'Pilih area' : `Bagikan halaman ${page}`} onClose={cropping ? () => setCropping(false) : onClose}>
      {jpeg && 'error' in jpeg ? (
        <FormError>{jpeg.error}</FormError>
      ) : !ready ? (
        <div role="status" aria-label="Menyiapkan gambar">
          <Skeleton className="h-72" />
        </div>
      ) : cropping ? (
        <CropArea
          url={ready.url}
          onSelect={(r) => {
            setRegion(r);
            setCropping(false);
          }}
        />
      ) : (
        <div className="space-y-3">
          <img src={ready.url} alt={`Gambar halaman ${page}`} className="mx-auto max-h-[45dvh] rounded-xl border border-line" />
          <FormError>{shareError}</FormError>
          {canShare && (
            <Button className="w-full" onClick={() => void share(ready.file)}>
              <Share2 className="size-4" aria-hidden /> Kirim gambar
            </Button>
          )}
          <a href={ready.url} download={ready.file.name} className={`${buttonClass(canShare ? 'secondary' : 'primary')} w-full`}>
            <Download className="size-4" aria-hidden /> Unduh JPG
          </a>
          <Button variant="ghost" className="w-full" onClick={() => (region === FULL_PAGE ? setCropping(true) : setRegion(FULL_PAGE))}>
            <Crop className="size-4" aria-hidden /> {region === FULL_PAGE ? 'Pilih area saja' : 'Kembali ke satu halaman'}
          </Button>
          {region === FULL_PAGE && <p className="text-sm text-muted">WhatsApp mengecilkan foto. Pilih area bila tulisan perlu terbaca jelas.</p>}
        </div>
      )}
    </Dialog>
  );
}
