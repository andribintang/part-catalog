/**
 * Membaca angka penunjuk di gambar rakitan. Di katalog Honda angka itu bagian dari gambar, bukan teks, tetapi hurufnya
 * selalu sama. Karena itu bentuk tiap bercak hitam cukup dicocokkan dengan contoh angka; OCR umum justru sering melewatkan
 * angka tunggal yang tersebar.
 */
const COLS = 10;
const ROWS = 16;
/** Angka, perbandingan lebar terhadap tinggi, lalu kepadatan tinta tiap kotak (0 sampai f). */
const SHAPES = ([
  ['0', 0.62, '004beeb40006ffbbff601ef4004fe16f900009f6af400004fadf100001fdee000000eefe000000effe000000efee000000eedf100001fdaf400004fa6f900008f61ee3003ee105fe99ef50004bffb400'],
  ['1', 0.34, '0000000aff0000007fff00025bffffdeffffffff999999dfff0000009fff0000009fff0000009fff0000009fff0000009fff0000009fff0000009fff0000009fff0000009fff0000009fff0000009fff'],
  ['2', 0.66, '004befd80006ffcbefc11ee4001bf86f800002fd9f400000df58200000fe00000006fa0000005ee200002bfe400007efb20001afd500000afa1000004fb0000000af30000000dfeeeeeeedfffffffffe'],
  ['3', 0.64, '006cffc70009feaaefa03fc1001df38f600007f7af300006f800000009f50000359fc00000fffd200000569fe300000006fb00000000feee000000efcf200002fc7fa0001bf70cfeaaefb0018dffc700'],
  ['4', 0.68, '000000bd00000006fd0000002efd000000beed000006f5dd00002ea0dd0000ae10dd0005f600dd001eb000dd00af3000dd00fd9999ee99ffffffffff222222dd22000000dd00000000dd00000000dd00'],
  ['5', 0.65, '07fffffff309feeeeee30bf00000000dd00000000fa00000002f96ab93004fffffff706fd5016ef436200006fb00000000ee00000000df54000000eecf200003fa7fb1002cf40bfebcff80007cffb500'],
  ['6', 0.63, '0029efd70002efcaefa00cf5001cf44f900005f99f40000000cf10010000ee2aefe910fedea9dfc1ffc1000bf8ff400002fdef000000efbf100000ee7f600004fb2ee3001cf506ffbbefa0004bffc600'],
  ['7', 0.67, 'ffffffffffffffffffff00000004f70000001dc00000008f30000002f90000000ae10000003f80000000af10000001fa00000007f40000000ce00000002fa00000007f60000000bf30000000ef100000'],
  ['8', 0.64, '005cffc60008febbef802fd2002df26f700007f67f700007f74fb0000bf408fb66bf8001cffffc102df8448fd2af600006faef000000fefe000000efdf200002fd7fb1001bf70bfebbefb0006cffc600'],
  ['9', 0.63, '006cfeb40009feabff605fc1003ee1bf300006f7ee000002fbfe000001fdcf300005fe7fc1002dff0bfeabfcef008dfe91fe00000002fc11000005f88f60000bf44fd1006fc009feacfe20007dfe9100'],
] as [string, number, string][]).map(([digit, ratio, cells]) => ({ digit, ratio, ink: inkOf([...cells].map((c) => parseInt(c, 16) / 15)), cells: standardize([...cells].map((c) => parseInt(c, 16))) }));

/** Tinggi angka di katalog sekitar 4,5 sampai 5 poin; rentangnya dilonggarkan untuk ukuran kertas lain. */
const MIN_HEIGHT_PT = 3.2;
const MAX_HEIGHT_PT = 9;
const MIN_LIKENESS = 0.62;
/** Selisih minimal dengan angka lain yang mirip. Ragu berarti ditolak: angka yang tidak bisa diklik lebih baik daripada harga part lain. */
const MIN_LEAD = 0.08;
/** Rujukan ke halaman lain ("E-13") dicetak tebal, sedangkan angka penunjuk selalu tipis. */
const MAX_INK = 1.3;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface GrayImage {
  width: number;
  height: number;
  data: Uint8Array;
}
interface Blob extends Box {
  digit: string;
}

function inkOf(cells: number[]) {
  return cells.reduce((a, b) => a + b, 0) / cells.length;
}

function standardize(cells: number[]) {
  const mean = cells.reduce((a, b) => a + b, 0) / cells.length;
  const length = Math.hypot(...cells.map((c) => c - mean)) || 1;
  return cells.map((c) => (c - mean) / length);
}

function digitOf(pixels: number[], stride: number, box: Box) {
  const cells = new Array<number>(COLS * ROWS).fill(0);
  for (const p of pixels) {
    // Satu piksel dibagi ke kotak yang disentuhnya, supaya angka kecil tidak bergerigi.
    const x0 = (((p % stride) - box.x) * COLS) / box.w;
    const y0 = ((Math.floor(p / stride) - box.y) * ROWS) / box.h;
    const x1 = x0 + COLS / box.w;
    const y1 = y0 + ROWS / box.h;
    for (let r = Math.floor(y0); r < Math.min(ROWS, y1); r++) {
      const height = Math.min(y1, r + 1) - Math.max(y0, r);
      for (let c = Math.floor(x0); c < Math.min(COLS, x1); c++) cells[r * COLS + c]! += height * (Math.min(x1, c + 1) - Math.max(x0, c));
    }
  }
  const seen = standardize(cells);
  const ratio = box.w / box.h;
  let best = { digit: '', likeness: 0, ink: 0 };
  let second = 0;
  for (const shape of SHAPES) {
    if (Math.abs(shape.ratio - ratio) > 0.16) continue;
    const likeness = shape.cells.reduce((sum, c, i) => sum + c * seen[i]!, 0);
    if (likeness > best.likeness) {
      second = best.likeness;
      best = { digit: shape.digit, likeness, ink: shape.ink };
    } else second = Math.max(second, likeness);
  }
  return best.likeness >= MIN_LIKENESS && best.likeness - second >= MIN_LEAD && pixels.length / (box.w * box.h) <= best.ink * MAX_INK ? best.digit : '';
}

/**
 * Mencari angka 1 sampai 99 di gambar abu-abu. `skip` adalah kotak teks PDF yang sudah diketahui, supaya angka di tabel
 * tidak dikira angka di gambar. `refs` adalah angka yang ada di daftar partnya; ukuran huruf dipilih yang paling banyak cocok
 * dengannya, karena kode gambar di pojok memakai huruf lebih kecil. Isi `image.data` ikut terhapus selama pencarian, agar tidak perlu salinan kedua di memori.
 */
export function readDiagram(image: GrayImage, dpi: number, refs: ReadonlySet<number>, skip: Box[] = []): (Box & { ref: number })[] {
  const { width, height, data } = image;
  for (const s of skip) {
    for (let y = Math.max(0, Math.floor(s.y)); y < Math.min(height, s.y + s.h); y++) data.fill(255, y * width + Math.max(0, Math.floor(s.x)), y * width + Math.min(width, Math.ceil(s.x + s.w)));
  }
  const min = (MIN_HEIGHT_PT * dpi) / 72;
  const max = (MAX_HEIGHT_PT * dpi) / 72;
  const blobs: Blob[] = [];
  const dashes: Box[] = [];
  const letters: Box[] = [];
  for (let start = 0; start < data.length; start++) {
    if (data[start]! > 127) continue;
    const pixels = [start];
    data[start] = 255;
    let [left, right, top, bottom] = [width, 0, height, 0];
    for (let i = 0; i < pixels.length; i++) {
      const p = pixels[i]!;
      const x = p % width;
      const y = (p - x) / width;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          const n = ny * width + nx;
          if (data[n]! > 127) continue;
          data[n] = 255;
          pixels.push(n);
        }
      }
    }
    const box = { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
    if (box.w > max * 1.2) continue;
    if (box.h >= min && box.h <= max) {
      letters.push(box);
      const digit = digitOf(pixels, width, box);
      if (digit) blobs.push({ ...box, digit });
    } else if (box.h < min / 2 && box.w > box.h) dashes.push(box);
  }

  let best: (Box & { ref: number })[] = [];
  let most = 0;
  for (const size of new Set(blobs.map((b) => b.h))) {
    const found = joinDigits(blobs.filter((b) => Math.abs(b.h - size) <= size * 0.12), letters, dashes, size).filter((f) => refs.has(f.ref));
    // Selain banyaknya angka berbeda, jumlah kemunculan menentukan bila seri.
    const score = new Set(found.map((f) => f.ref)).size + found.length / 1000;
    if (score > most) [best, most] = [found, score];
  }
  return best;
}

/** Menggabungkan angka yang bersebelahan, dan menolak yang masih menempel dengan huruf atau angka yang tidak terbaca. */
function joinDigits(digits: Blob[], letters: Box[], dashes: Box[], size: number) {
  digits.sort((a, b) => a.x - b.x);
  const level = (a: Box, b: Box) => Math.abs(a.y + a.h / 2 - b.y - b.h / 2) < size * 0.2;
  const touches = (b: Box) =>
    letters.some((l) => {
      if ((l.x >= b.x && l.x + l.w <= b.x + b.w) || !level(l, b) || Math.abs(l.h - b.h) > size * 0.25) return false;
      const gap = l.x > b.x ? l.x - b.x - b.w : b.x - l.x - l.w;
      return gap > -size * 0.3 && gap < size * 0.3;
    });
  /** Rujukan ke halaman lain, misalnya "E-14", bukan angka penunjuk. */
  const afterCode = (b: Box) =>
    dashes.some((d) => {
      const near = b.x - d.x - d.w;
      if (near < 0 || near > size * 0.4 || d.y < b.y || d.y > b.y + b.h || d.w > size * 0.7) return false;
      return letters.some((l) => level(l, b) && d.x - l.x - l.w >= 0 && d.x - l.x - l.w < size * 0.4);
    });
  const used = new Set<Blob>();
  const found: (Box & { ref: number })[] = [];
  for (const first of digits) {
    if (used.has(first)) continue;
    const chain = [first];
    for (const next of digits) {
      const last = chain.at(-1)!;
      const gap = next.x - last.x - last.w;
      if (used.has(next) || next.x <= last.x || Math.abs(next.y - last.y) > size * 0.15) continue;
      if (gap >= 0 && gap < size * 0.5 && next.x + next.w / 2 - last.x - last.w / 2 < size) chain.push(next);
    }
    chain.forEach((b) => used.add(b));
    if (chain.length > 2 || first.digit === '0') continue;
    const last = chain.at(-1)!;
    const box = { x: first.x, y: Math.min(first.y, last.y), w: last.x + last.w - first.x, h: Math.max(first.h, last.h) };
    const inside = (l: Box) => l.x >= box.x && l.x + l.w <= box.x + box.w && level(l, box);
    if (afterCode(first) || touches(box) || letters.some((l) => inside(l) && !chain.some((c) => c.x === l.x && c.y === l.y))) continue;
    found.push({ ref: Number(chain.map((b) => b.digit).join('')), ...box });
  }
  return found;
}
