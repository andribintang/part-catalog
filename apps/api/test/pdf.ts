/** Halaman gambar katalog: judul besar, angka berupa garis (bukan teks, seperti PDF asli), lalu daftar part. Posisi dari kiri bawah. */
export interface DrawingPage {
  title: string;
  marks: [ref: number, x: number, y: number][];
  rows: [ref: string, partNumber: string, name: string][];
}

/** 2 dan 7 dari Liberation Sans (lisensi SIL OFL); 1 tanpa kaki seperti di katalog. 1000 satuan per em. */
const GLYPHS: Record<string, string> = {
  1: '359 0 m 271 0 l 271 505 l 101 505 l 101 568 l 236 580 270 610 290 709 c 359 709 l h',
  2: '50 0 m 50 62 l 67 100 87 134 111 163 c 135 192 160 218 187 242 c 213 266 239 287 265 308 c 291 328 314 348 335 368 c 356 388 373 410 385 432 c 398 454 405 479 405 507 c 405 526 402 544 396 558 c 390 573 382 586 371 596 c 360 606 346 613 331 618 c 315 623 298 626 279 626 c 262 626 245 624 230 619 c 214 614 201 606 188 597 c 176 587 167 575 159 560 c 151 546 146 529 144 510 c 54 518 l 57 543 64 566 75 588 c 85 610 100 629 119 645 c 138 662 161 675 187 684 c 214 694 244 698 279 698 c 313 698 344 694 371 686 c 397 678 420 666 438 650 c 457 634 471 614 480 591 c 490 567 495 540 495 510 c 495 487 491 465 483 444 c 474 423 463 403 449 384 c 436 365 420 347 401 330 c 383 312 364 295 344 278 c 324 261 304 245 284 228 c 264 212 245 195 227 179 c 210 162 194 145 180 128 c 166 111 155 93 147 75 c 506 75 l 506 0 l h',
  7: '506 617 m 471 564 440 513 411 465 c 382 416 357 367 336 318 c 315 268 299 218 287 166 c 276 114 270 59 270 0 c 178 0 l 178 55 185 109 198 162 c 211 215 228 267 250 318 c 273 369 298 419 328 468 c 357 517 388 565 421 613 c 51 613 l 51 688 l 506 688 l h',
};
const MARK_SIZE = 6.5;

function drawPage({ title, marks, rows }: DrawingPage) {
  const text = (size: number, x: number, y: number, value: string) => `BT /F1 ${size} Tf ${x} ${y} Td (${value}) Tj ET`;
  return [
    text(26, 60, 770, title),
    '60 500 m 260 700 l S',
    ...marks.flatMap(([ref, x, y]) =>
      [...String(ref)].map((digit, i) => `q ${MARK_SIZE / 1000} 0 0 ${MARK_SIZE / 1000} ${x + i * MARK_SIZE * 0.556} ${y} cm ${GLYPHS[digit]} f Q`),
    ),
    ...rows.flatMap(([ref, number, name], i) => [text(9, 60, 380 - i * 24, ref), text(9, 90, 380 - i * 24, number), text(9, 180, 380 - i * 24, name)]),
  ].join('\n');
}

/** Membuat PDF kecil untuk tes. Halaman bernilai null hanya berisi gambar kotak, meniru hasil scan. */
export function makePdf(pages: (string | DrawingPage | null)[]) {
  const objects: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  pages.forEach((page, i) => {
    const lines = typeof page === 'string' && page.split('\n').map((l) => `(${l.replace(/[\\()]/g, '\\$&')}) Tj 0 -24 Td`).join('\n');
    const body = lines ? `BT /F1 16 Tf 60 760 Td\n${lines}\nET` : page && typeof page === 'object' ? drawPage(page) : '0.8 g 60 300 400 400 re f';
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`);
    objects.push(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
  });
  let out = '%PDF-1.4\n';
  const offsets = objects.map((o, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
