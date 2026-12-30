import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PDFViewer } from 'pdfjs-dist/web/pdf_viewer.mjs';
import 'pdfjs-dist/web/pdf_viewer.css';
import { attachSpots } from './spots.ts';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
// Komponen viewer PDF.js mencari pustaka intinya di sini.
(globalThis as { pdfjsLib?: typeof pdfjs }).pdfjsLib = pdfjs;
// Diunduh bersamaan sejak awal, bukan berurutan setelah data katalog tiba.
const loadViewer = () => import('pdfjs-dist/web/pdf_viewer.mjs');
void loadViewer().catch(() => {});
const worker = new pdfjs.PDFWorker();

export type Engine = Awaited<ReturnType<typeof openPdf>>;
export const MIN_SCALE = 0.25;
export const MAX_SCALE = 6;

const HIGHLIGHT = 'pdf-search';

/** Menandai kata yang dicari di lapisan teks tanpa mengubah isinya, supaya salin teks tetap normal. */
function highlight(root: HTMLElement, query: string) {
  if (!('highlights' in CSS)) return;
  const letters = [...query.toLowerCase().replace(/[\s-]/g, '')];
  if (!letters.length) {
    CSS.highlights.delete(HIGHLIGHT);
    return;
  }
  const pattern = new RegExp(letters.map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s-]*'), 'gi');
  const ranges: Range[] = [];
  for (const layer of root.querySelectorAll('.textLayer')) {
    const nodes: [Text, number][] = [];
    let text = '';
    const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      nodes.push([node, text.length]);
      text += node.data;
    }
    const locate = (offset: number) => nodes.findLast(([, start]) => start <= offset)!;
    for (const match of text.matchAll(pattern)) {
      const range = new Range();
      const [first, firstAt] = locate(match.index);
      const [last, lastAt] = locate(match.index + match[0].length - 1);
      range.setStart(first, match.index - firstAt);
      range.setEnd(last, match.index + match[0].length - lastAt);
      ranges.push(range);
    }
  }
  CSS.highlights.set(HIGHLIGHT, new Highlight(...ranges));
}

interface Handlers {
  onPage: (page: number) => void;
  onScale: (scale: number, mode: string) => void;
}

export async function openPdf(container: HTMLDivElement, url: string, initialPage: () => number, handlers: Handlers, signal: AbortSignal) {
  const { EventBus, PDFLinkService, PDFViewer: Viewer } = await loadViewer();
  signal.throwIfAborted();
  const assets = `/pdfjs/${pdfjs.version}`;
  const task = pdfjs.getDocument({
    url,
    worker,
    // Hanya potongan yang dibutuhkan yang diunduh, bukan seluruh file.
    rangeChunkSize: 128 * 1024,
    disableStream: true,
    disableAutoFetch: true,
    wasmUrl: `${assets}/wasm/`,
    iccUrl: `${assets}/iccs/`,
    cMapUrl: `${assets}/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${assets}/standard_fonts/`,
  });
  signal.addEventListener('abort', () => void task.destroy());
  const pdf = await task.promise;
  signal.throwIfAborted();

  const eventBus = new EventBus();
  const linkService = new PDFLinkService({ eventBus });
  const viewer: PDFViewer = new Viewer({
    container,
    eventBus,
    linkService,
    // Halaman memakai seluruh lebar layar; di HP setiap milimeter berarti.
    removePageBorders: true,
    annotationMode: pdfjs.AnnotationMode.ENABLE,
    annotationEditorMode: pdfjs.AnnotationEditorType.DISABLE,
    // Membatasi memori kanvas di HP; bagian yang diperbesar digambar terpisah agar tetap tajam.
    maxCanvasPixels: matchMedia('(pointer: coarse)').matches ? 2 ** 23 : 2 ** 25,
  });
  linkService.setViewer(viewer);

  let query = '';
  const refresh = () => highlight(container, query);
  eventBus.on('textlayerrendered', refresh);
  eventBus.on('pagesinit', () => {
    viewer.currentScaleValue = 'page-width';
    const page = Math.min(initialPage(), pdf.numPages);
    if (page > 1) viewer.currentPageNumber = page;
  });
  eventBus.on('pagechanging', (e: { pageNumber: number }) => handlers.onPage(e.pageNumber));
  eventBus.on('scalechanging', (e: { scale: number; presetValue?: string }) => handlers.onScale(e.scale, e.presetValue ?? ''));
  viewer.setDocument(pdf);
  linkService.setDocument(pdf);

  const keepFit = new ResizeObserver(() => {
    // Lebar 0 berarti viewer sedang ditutup dan sudah dilepas dari halaman.
    if (!container.clientWidth) return;
    const mode = viewer.currentScaleValue;
    if (viewer.pagesCount && (mode === 'page-width' || mode === 'page-fit')) viewer.currentScaleValue = mode;
  });
  keepFit.observe(container);
  signal.addEventListener('abort', () => {
    keepFit.disconnect();
    viewer.setDocument(null as never);
    if ('highlights' in CSS) CSS.highlights.delete(HIGHLIGHT);
  });
  attachPinch(container, viewer, signal);
  const spots = attachSpots(container, signal);
  eventBus.on('pagerendered', (e: { source: { div: HTMLElement } }) => spots.draw(e.source.div));

  return {
    pdf,
    spots,
    goTo(page: number) {
      viewer.currentPageNumber = page;
    },
    fit(mode: 'page-width' | 'page-fit') {
      viewer.currentScaleValue = mode;
    },
    zoomIn: () => viewer.increaseScale(),
    zoomOut: () => viewer.decreaseScale(),
    search(text: string) {
      query = text;
      refresh();
    },
  };
}

function attachPinch(container: HTMLDivElement, viewer: PDFViewer, signal: AbortSignal) {
  const zoom = (factor: number, x: number, y: number) => {
    const target = Math.min(MAX_SCALE, Math.max(MIN_SCALE, viewer.currentScale * factor));
    // drawingDelay: gambar yang ada diperbesar dulu, digambar ulang tajam setelah gerakan berhenti.
    viewer.updateScale({ scaleFactor: target / viewer.currentScale, drawingDelay: 300, origin: [x, y] });
  };
  let distance = 0;
  const measure = ([a, b]: TouchList | Touch[]) => Math.hypot(a!.clientX - b!.clientX, a!.clientY - b!.clientY);
  container.addEventListener(
    'touchstart',
    (e) => {
      distance = e.touches.length === 2 ? measure(e.touches) : 0;
    },
    { passive: true, signal },
  );
  container.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length !== 2 || !distance) return;
      e.preventDefault();
      const next = measure(e.touches);
      if (Math.abs(next - distance) < 2) return;
      const [a, b] = [e.touches[0]!, e.touches[1]!];
      zoom(next / distance, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
      distance = next;
    },
    { passive: false, signal },
  );
  // Pinch di touchpad dan Ctrl + roda mouse sama-sama datang sebagai wheel dengan ctrlKey.
  container.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoom(Math.exp(-e.deltaY / (e.deltaMode === 1 ? 10 : 300)), e.clientX, e.clientY);
    },
    { passive: false, signal },
  );
}
