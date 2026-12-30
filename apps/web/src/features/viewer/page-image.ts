import type { PDFDocumentProxy } from 'pdfjs-dist';

/** Bagian halaman dalam pecahan 0..1 terhadap lebar dan tinggi. */
export interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}
export const FULL_PAGE: Region = { x: 0, y: 0, width: 1, height: 1 };

const LONGEST_SIDE = 2400;
const MAX_SCALE = 8;
const QUALITY = 0.9;

const toBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));

/**
 * Menggambar halaman (atau sebagian) langsung dari PDF, bukan menangkap layar,
 * sehingga ketajamannya tidak bergantung pada zoom yang sedang dipakai.
 */
export async function pageToJpeg(pdf: PDFDocumentProxy, pageNumber: number, region: Region, signal: AbortSignal): Promise<Blob> {
  const page = await pdf.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  // Bila memori perangkat tidak cukup, dicoba lagi dengan ukuran lebih kecil.
  for (const side of [LONGEST_SIDE, 1600, 1100]) {
    signal.throwIfAborted();
    const scale = Math.min(MAX_SCALE, side / Math.max(base.width * region.width, base.height * region.height));
    const viewport = page.getViewport({ scale, offsetX: -region.x * base.width * scale, offsetY: -region.y * base.height * scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(base.width * region.width * scale);
    canvas.height = Math.round(base.height * region.height * scale);
    try {
      const task = page.render({ canvas, viewport, background: '#fff' });
      const cancel = () => task.cancel();
      signal.addEventListener('abort', cancel, { once: true });
      await task.promise.finally(() => signal.removeEventListener('abort', cancel));
      const blob = await toBlob(canvas);
      if (blob) return blob;
    } catch (error) {
      if (signal.aborted) throw error;
    } finally {
      // Melepas memori kanvas segera; Safari menahannya bila tidak dikosongkan.
      canvas.width = canvas.height = 0;
    }
  }
  throw new Error('Halaman ini tidak dapat diubah menjadi gambar di perangkat Anda.');
}
