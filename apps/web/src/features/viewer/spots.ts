import { type CatalogSpots, type SpotBox, normalizePartNumber } from '@pkh/shared';

/** Yang sedang disorot: satu angka di gambar beserta part-partnya, atau satu baris daftar. */
export interface Selection {
  page: number;
  ref: number | null;
  /** Nomor part dalam bentuk pencocokan. */
  numbers: string[];
}

/** Halaman berurutan dengan kode gambar yang sama memakai satu daftar part. */
export function groupPages(spots: CatalogSpots, page: number) {
  const pages = [page];
  const group = spots[page]?.group;
  if (!group) return pages;
  while (spots[pages[0]! - 1]?.group === group) pages.unshift(pages[0]! - 1);
  while (spots[pages.at(-1)! + 1]?.group === group) pages.push(pages.at(-1)! + 1);
  return pages;
}

const rowsOf = (spots: CatalogSpots, page: number) => groupPages(spots, page).flatMap((p) => (spots[p]?.rows ?? []).map(([ref, number]) => ({ ref, number: normalizePartNumber(number) })));

/** Angka gambar untuk tiap nomor part di kelompok halaman ini. */
export function refsByNumber(spots: CatalogSpots, page: number) {
  const refs = new Map<string, number>();
  for (const { ref, number } of rowsOf(spots, page)) if (ref !== null && !refs.has(number)) refs.set(number, ref);
  return refs;
}

export const selectRef = (spots: CatalogSpots, page: number, ref: number): Selection => ({
  page,
  ref,
  numbers: [...new Set(rowsOf(spots, page).filter((r) => r.ref === ref).map((r) => r.number))],
});

/** Jari lebih besar daripada angka di gambar, jadi sentuhan di dekatnya ikut dihitung. */
const REACH = { mouse: 5, touch: 18 };

const pageOf = (target: EventTarget | null) => (target as Element | null)?.closest?.<HTMLElement>('.page') ?? null;
const pageElement = (container: HTMLElement, page: number) => container.querySelector<HTMLElement>(`.page[data-page-number="${page}"]`);

export function isPageVisible(container: HTMLElement, page: number) {
  const box = pageElement(container, page)?.getBoundingClientRect();
  const view = container.getBoundingClientRect();
  return !!box && box.bottom > view.top && box.top < view.bottom;
}

function hitTest(spots: CatalogSpots, target: EventTarget | null, x: number, y: number, reach: number): Selection | null {
  const element = pageOf(target);
  const page = Number(element?.dataset.pageNumber);
  const here = spots[page];
  if (!element || !here) return null;
  const rect = element.getBoundingClientRect();
  const distance = ([bx, by, bw, bh]: SpotBox) => {
    const dx = Math.max(rect.left + bx * rect.width - x, x - rect.left - (bx + bw) * rect.width, 0);
    const dy = Math.max(rect.top + by * rect.height - y, y - rect.top - (by + bh) * rect.height, 0);
    return Math.hypot(dx, dy);
  };
  let best: { distance: number; pick: () => Selection } | null = null;
  const consider = (d: number, pick: () => Selection) => {
    if (d <= reach && (!best || d < best.distance)) best = { distance: d, pick };
  };
  for (const [ref, ...box] of here.marks) consider(distance(box), () => selectRef(spots, page, ref));
  for (const [ref, number, ...box] of here.rows) consider(distance(box), () => ({ page, ref, numbers: [normalizePartNumber(number)] }));
  return (best as { pick: () => Selection } | null)?.pick() ?? null;
}

/** Lapisan sorotan di atas halaman PDF. Tidak menangkap sentuhan, jadi menggulir, mencubit, dan menyalin teks tetap normal. */
export function attachSpots(container: HTMLElement, signal: AbortSignal) {
  let spots: CatalogSpots = {};
  let selection: Selection | null = null;
  let onPick: (selection: Selection) => void = () => {};

  const draw = (element: HTMLElement) => {
    element.querySelector(':scope > .spots')?.remove();
    const page = Number(element.dataset.pageNumber);
    const here = spots[page];
    // Halaman yang belum digambar masih kosong; lapisannya dibuat setelah digambar.
    if (!here || !element.querySelector('canvas')) return;
    const chosen = selection && groupPages(spots, selection.page).includes(page) ? selection : null;
    const layer = document.createElement('div');
    layer.className = 'spots';
    layer.setAttribute('aria-hidden', 'true');
    const add = (kind: string, [x, y, w, h]: SpotBox, selected: boolean) => {
      const spot = document.createElement('span');
      spot.className = kind;
      if (selected) spot.dataset.selected = '';
      spot.style.cssText = `left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%`;
      layer.append(spot);
    };
    for (const [ref, ...box] of here.marks) add('mark', box, chosen?.ref === ref);
    for (const [, number, ...box] of here.rows) if (chosen?.numbers.includes(normalizePartNumber(number))) add('row', box, true);
    element.append(layer);
  };
  const drawAll = () => container.querySelectorAll<HTMLElement>('.page').forEach(draw);

  container.addEventListener(
    'click',
    (e) => {
      if (!window.getSelection()?.isCollapsed || (e.target as Element).closest('a')) return;
      const touch = (e as PointerEvent).pointerType === 'touch';
      const hit = hitTest(spots, e.target, e.clientX, e.clientY, touch ? REACH.touch : REACH.mouse);
      if (hit) onPick(hit);
    },
    { signal },
  );
  container.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'mouse' && !e.buttons) container.classList.toggle('on-spot', !!hitTest(spots, e.target, e.clientX, e.clientY, REACH.mouse));
    },
    { passive: true, signal },
  );

  return {
    draw,
    set(next: CatalogSpots, handler: (selection: Selection) => void) {
      spots = next;
      onPick = handler;
      drawAll();
    },
    select(next: Selection | null) {
      selection = next;
      drawAll();
      if (!next) return;
      // Yang paling berguna terlihat adalah letaknya di gambar; bila tidak ada, barisnya di daftar.
      const places = groupPages(spots, next.page).flatMap((page) => [
        ...(spots[page]?.marks ?? []).filter(([ref]) => ref === next.ref).map(([, ...box]) => ({ page, box, mark: true })),
        ...(spots[page]?.rows ?? []).filter(([, number]) => next.numbers.includes(normalizePartNumber(number))).map(([, , ...box]) => ({ page, box, mark: false })),
      ]);
      const spotRect = ({ page, box: [x, y, w, h] }: (typeof places)[number]) => {
        const rect = pageElement(container, page)!.getBoundingClientRect();
        return { left: rect.left + x * rect.width, top: rect.top + y * rect.height, width: w * rect.width, height: h * rect.height };
      };
      const view = container.getBoundingClientRect();
      const visible = (r: { left: number; top: number; height: number }) => r.top >= view.top && r.top + r.height <= view.bottom && r.left >= view.left && r.left < view.right;
      const target = places.find((p) => p.mark) ?? places[0];
      if (!target || places.some((p) => p.mark === target.mark && visible(spotRect(p)))) return;
      const rect = spotRect(target);
      container.scrollBy({
        top: rect.top + rect.height / 2 - view.top - view.height / 2,
        left: rect.left >= view.left && rect.left < view.right ? 0 : rect.left - view.left - view.width / 3,
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
    },
  };
}
