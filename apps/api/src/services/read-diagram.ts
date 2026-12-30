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
  // Gambar beresolusi 150 dpi: tinggi angkanya hanya sekitar 10 piksel, jadi bentuknya bergerigi.
  ['0', 0.67, '05ffffff5037fdccdf73fff5005ffffd830038dffa000000affa000000affa000000affa000000affa000000affa000000affa000000affa000000affd830038dffff5005fff37fdccdf7305ffffff50'],
  ['0', 0.70, '002ffff200037fbbf73009ff44ff9009d3113d9009d0000da309d0000dff9cd0000dffffd0000dffffd0000dffffd0000dffffd0000dff3ad0000da309d3113d9009ff44ff90037fbbf730002ffff200'],
  ['0', 0.70, '09fffff20009e99bf73009d004ff90ced0013d90ffd0000da3ffd0000dfffa50000dfff600000dfff600000dfffa50000dffffd0000dffffd0000da3ced0013d9009d004ff9003699bf730002ffff200'],
  ['0', 0.60, '000affa000026cf9862005fff05f50cdf730139cfec40000affa000000affa000000affa000000affa000000affa000000affa000000affec40000afcdf50013bf05f5005fff026899bf96000affff50'],
  ['1', 0.28, '000000afff000266cfff0005ffffffcccdffffffccccccefff000000afff000000afff000000afff000000afff000000afff000000afff000000afff000000afff000000afff000000afff000000afff'],
  ['1', 0.44, '00000fffff33333fffffffffffffffffc88fffffff700fffff55200fffff00000fffff00000fffff00000fffff00000fffff00000fffff00000fffff00000fffff00000fffff00000fffff00000fffff'],
  ['1', 0.33, '000affffff333bffffffffffffffff888dffffff000affffff000affffff000affffff000affffff000affffff000affffff000affffff000affffff000affffff000affffff000affffff000affffff'],
  ['1', 0.33, '0000005fff3333337fffffffffffff888888bfff0000005fff0000005fff0000005fff0000005fff0000005fff0000005fff0000005fff0000005fff0000005fff0000005fff0000005fff0000005fff'],
  ['1', 0.44, '00000007ff00233339ff007fffffff77bfffffffffffffffff55555fffff00000fffff00000fffff00000fffff00000fffff00000fffff00000fffff00000fffff00000fffff00000fffff00000fffff'],
  ['2', 0.67, '05ffffff5037fdccdf73fff5005fff88830038df00000000af0000003adf0000005fff00000def6200012fed40000affa000025cfa700005fff000008bf9700000fff5000000fffdccccccffffffffff'],
  ['2', 0.70, '002fffff90037fb99eb609ff400dff09d3100dff07a0000dff0000000dff0000000db60000000d90000004ff90000049fa500000bff200002c633000025f40000009ff4000009cffb99999ffffffffff'],
  ['2', 0.60, '00000fa00002666fc66605ffffffffcdf73333bfccc40000af00000000af00000039df0000005fff0000005f500004667930000affa00004cef3200037fdc00000fff5000000fffb999999ffffffffff'],
  ['2', 0.60, '05ffffffff69fb9999dffff50000affb310000afc8000000af00000000af00000039df0000005fff00000fff5000046fd930000affa00004c633200037f7333333ffffffffffffffffffffffffffffff'],
  ['2', 0.70, '09ffffff9009e9999e9009d0000d90ced0000deccca0000dec0000000d900000039e90000004ff900000bff2000016cd9100002ffb000007cf6200003afc300000ffd0000000ffe9999999ffffffffff'],
  ['2', 0.70, '09ffffff906be9999e90ffd0000d903330000dec0000000dec0000000d900000039e90000004ff900000bff2000016cd9100002ffb000007cf6200003aff633320ffffffff90ffffffff90ffffffff90'],
  ['2', 0.60, '05ffffff5069fb99bf96fff5005ffffb310013bfc8000013bf0000005fff0000005f960000005f5000000fa0000004696000000af0000004c630000037f7333333ffffffffffffffffffffffffffffff'],
  ['2', 0.70, '002fffff90037fb99eb609ff400dff09d3100dff07a0000dff0000000dff0000000db60000000d90000004f2000016679100002ffb000007cf62000009ff40000009ff4000009cffb99999ffffffffff'],
  ['2', 0.60, '000affff50026899bf9605f5005fffcdf50013bfccc40000af00000000af00000039df0000005fff00000fff5000046fd930000affa00004c633200037f7333333ffffffffff69ffffffff05ffffffff'],
  ['2', 0.60, '05ffffa00069fb998620fff5005f50fb31005fdcc800005fff0000005fff0000005f960000005f50000affa000026cf9600005fff00000cdf7300000fff7333310ffffffff50ffffffff50ffffffff50'],
  ['2', 0.67, '000affff500139cccc6305f50000af05f50000af05f50000af02520000af00000000af0000004def0000026fed00000fff5000035fda30000affa000038df7400005fff00000cdfffcccccffffffffff'],
  ['3', 0.60, '05ffffff5069fb99bf96fff5005ffffb31005fffc800005fff0000005fff000699bf96000affff500000005fff00000039df00000000afc8000000affb310013bffff5005fff69fb99bf9605ffffff50'],
  ['3', 0.60, '05ffffa00069fb9fc620fff50fff50fb31037f50c800005f500000005f500006998620000affa00000000fff50000009bf960000005fffc800005ffffb31037fdcfff50fff5069fb9fc62005ffffa000'],
  ['3', 0.70, '09fffff2006be99bf730ffd004ff903330013d900000013d90000004ff9000006bf7300000bff2000000000d900000000db60000000dffc500000dfff830013decffd004ff9066699bf730002ffff200'],
  ['3', 0.55, '000affa000888dffd830ffeeeeef61fa00005fff5400005fff0000037fdc00000fff500007bfff500007bbcf840000005fff00000013bf54000000affa000000afffeeeeee51888dffd830000affa000'],
  ['3', 0.70, '002ffff20003699bf73009d004ff900230013d900000013d90000004ff9000006bf7300000bff200000004ff900000039eb60000000dffcca0000da3ced3113d9009ff44ff90037fbbf730002ffff200'],
  ['3', 0.67, '05ffffff5036ccccdf50fa00005f508600005f500000005f5000000acf5000000fff500009dfff500009ddef620000005fff0000005fff0000005fff8600005ffffa00005ffffeccccdf73ffffffff50'],
  ['4', 0.78, '000004f200000027f2000000bff2000017dff200002ffff200002f88f200002f44f20008c204f20029d004f410ffd004ff90ffe558ffb5ffffffffff777779f877000004f200000004f200000004f200'],
  ['4', 0.67, '00000fff5000000fff5000000fff5000047fff50000affff5003adf58f5005fff05f5005f6205f5026d4005f50fa00005f50fc55558f85ffffffffff77777fff9700000fff500000037f500000005f50'],
  ['4', 0.60, '0000005f500000069f5000000fff500008cfff50000afcdf50000af05f500397605f5005f5005f50fff5005f50fff9669f96ffffffffff37ffffffff04ccccdfdc0000005f500000005f500000005f50'],
  ['4', 0.70, '0000000d900000026e90000004ff9000009dff900000becf900000bb0d900019740d90002f400d9009d0000d906bd0026e90ffd004ff903afccdffec07cccccfec0000000d900000000d900000000d90'],
  ['5', 0.60, 'fffffffffffffb999999fff5000000fb31000000fb33332000ffffffa000ffffffd930ffffffff500000005fff00000039df00000000afc8000000affb310013bffff5005fff69fb99bf9605ffffff50'],
  ['5', 0.70, '09ffffff9009e999995009d000000009d000000009d333300009fffff20009e669fa5009d004ff900000000dff0000000dff0000000dffcca0000dffced3113dec09ff44ff90037fbbf730002ffff200'],
  ['5', 0.67, '05ffffffff05fdcccccc05f500000079f5000000fff5000000fffcaaaa30ffffffff5026f6226fed04d4004def00000000af00000000af00000000af88830038dffff5005fff37fdccdf7305ffffff50'],
  ['5', 0.70, '09ffffff9009ffffff9009ffffff9009d333332009d000000009d000000009e999995009ffffff900000000dff0000000dff0000000dff0000000dff3330000decffd0000d906be9999e9009ffffff90'],
  ['5', 0.67, 'ffffffff50fecccccc40fa00000000fa00000000fa00000000fdaaaa7000ffffffa000fb22226d40d900005f620000005fff0000005fff0000005fff8600005f97fa00005f50feccccdf50ffffffff50'],
  ['5', 0.60, 'ffffffff50fffb999930fff5000000fb31000000fb33332000ffffffa000fff96fd930fff50fff500000005fff0000005fff0000005fffc800005f73fb31037f50fff50fff5069fb9fc62005ffffa000'],
  ['5', 0.60, '05ffffffff05fb99999905f5000000cdf5000000fff7333310ffffffff50fff9669fb9fff5005fff00000000af00000000af00000000afc8000000affb3333339cffffffff50666cffc620000affa000'],
  ['6', 0.60, '05ffffff5069fb99bf96fff5005ffffb31001333fa02333310fa0affff50fd97669fb9fff5005ffffa000000affa000000affa000000affa000000afc93333339c05ffffff50026cffc620000affa000'],
  ['6', 0.67, '05ffffff5037fdccdf73fff5005ffffd83003888fa00000000fa07aa7000fa0affa000fed6226dddfed4004deffa000000affa000000affa000000affd830038dffff5005fff37fdccdf7305ffffff50'],
  ['6', 0.72, '002ffff200037fbaa63009ff400d9009d410042019d0000000ffd0000000ffe7777740ffffffff90ffd3333decffd0000dffffd0000dffffd0000dffbdd0000ddb09d0000d90036aaaae90002fffff90'],
  ['6', 0.70, '002fffff90037fb99eb609ff400dff09d310033309d000000009d00000009ce9999950ffffffff90ffd0000dffffd00008cfffd000006f3ad000006f09d310038f09ff400dff037fb99eb6002fffff90'],
  ['6', 0.78, '002fffff90025fdccf9009ff400d9009e820075009d000000009eaaaa10009fffff200deff522c80fffd400d92ffd0000dffadd0000dff09d0000dff09d0000db709d0000d90025ccccf90002fffff90'],
  ['6', 0.70, '09fffff20009e999963009d0000d90ced0000320fdb3333000f62ffff200fcaf99fa50ffff44ff90f600000d90f600000db6f600000dfffda0000da3ced3113d9009ff44ff90037fbbf730002ffff200'],
  ['6', 0.70, '002fffff90037fb99eb609ff400dff09d31003333ad0233000ffd0bff200ffe979fa50ffff44ff90ffd0000dffffd0000dffffd0000dff3ad0000dff09d3113dec09ff44ff90037fbbf730002ffff200'],
  ['6', 0.60, '000af00000026cf6662005ffffff50c933337fdcfa00004cccfa00000000fd99999930ffffffff50fa00005f50fa00005f96fa00005ffffa00005ffffb31005fdcfff5005f5069fb99bf5005ffffff50'],
  ['6', 0.60, '00000fa00002666fc66605ffffffffcdf73333bffec400008cfa00000000fd99999930ffffffff50fff5005ffffd930039dffa000000affa000000afc9310013bf05f5005fff05fb99bf9605ffffff50'],
  ['6', 0.60, '05ffffff5069fb99bf96fff5005ffffb31001333fa02332000fa0affa000fd9dffd930ffffffff50fa00005ffffa000039dffa000000affa00004cefc933337fdc05ffffff50026cffc620000affa000'],
  ['6', 0.64, '0000bff2000588dff95009feeeef9109d0000dffadd0000555ffd3333320ffffffff90ffd4444d90ffd0000da4ffd0000dffffd0000dffadd0000dff09d0000dff09feeeef910588dd88500000bb0000'],
  ['7', 0.60, 'ffffffffff999999bfff0000005fff0000005fff0000005fdc0000005f50000009bf5000000fff5000000fa00000000fa00000000fa0000008cfa000000afc8000000af00000039df0000005fff00000'],
  ['7', 0.60, 'ffffffffffffffffffffffffffffff3333337fff0000005fdc0000005f50000009bf5000000fff5000000fa00000000fa00000000fa0000008c32000000af00000000af00000039df0000005fff00000'],
  ['7', 0.70, 'ffffffffff9999999ec90000000d900000000d900000013d90000004ff90000004f730000004f2000000bff2000000bd91000000bb00000000bb00000003cb0000002ffb0000002f940000002f400000'],
  ['7', 0.67, 'ffffffffffccccccdfff0000005fff0000005fb80000005f5000000acf5000000fff5000000fb21000000fa00000000fa00000035fa000000affa000000af74000000af0000004cef0000005fff00000'],
  ['7', 0.70, 'ffffffff909cffffffb609ffffffff0233333da30000013d90000004ff90000004f730000004f200000004f200000049f2000000bff2000000bc30000003cb0000002ffb0000002f940000002f400000'],
  ['7', 0.67, 'ffffffffffccccccccef00000000af00000027cf0000005fff0000005f850000005f5000000def5000000fed4000000fa00000000fa00000000fa00000068fa000000affa000000af32000000af00000'],
  ['8', 0.70, '09ffffff9009e9999e9009d0000d9009d0000d9009d3113d9009ff44ff90037fbbf730002ffff20009ff400d906be9300db6ffd0000dffffd0000dffced3113dec09ff44ff90037fbbf730002ffff200'],
  ['8', 0.60, '05ffffff5069fb99bf96fff5005ffffb31005ffffb31005fdcfff5005f5069fb99bf5005ffffff50fff50fff50fd93099976fa000000affa000000affb310013bffff5005fff69fb99bf9605ffffff50'],
  ['8', 0.60, '000affa000026cffc62005ffffff50cdf7337fdcfff5005ffffff5005fff69fb99bf9605ffffff5005ffffff5069fb99bf96fff5005ffffb310013bffb310013bffff5005fff69fb99bf9605ffffff50'],
  ['8', 0.60, '05ffffff5069fb99bf96fff5005ffffff5005fffcdf5005fdc05f5005f5005fb99bf5005ffffff50fff5005ffffd930039dffa000000affa000000affb3333339cffffffff50666cffc620000affa000'],
  ['8', 0.60, '05ffffff5069fb99bf96fff5005ffffff50013bfcdf50013bf05f5005fff05fb99bf9605ffffff5005f5005fff67930039dffa000000affa000000affb310013bffff5005fff69fb99bf9605ffffff50'],
  ['9', 0.60, '05ffffff5069fb99bf96fff5005ffffb310013bffa000000affa000000affd930000affff50000af05ffffffff03999999df00000000afc8000000affb310013bffff5005fff69fb99bf9605ffffff50'],
  ['9', 0.70, '09fffff2006be99bf730ffd004ff90f830013d90f600000da3f600000dfffc80000dffffd0000dff09ffffffff0599999ec90000000d900000000d903330013d90ffd004ff906be99bf73009fffff200'],
  ['9', 0.60, '000affa00066689fc620fff50fff50fb31037fdcfa00004ceffa000000affa000000affa000000afffffffffff999df999df000af000af0002304cef3331005fdcfff5005f5069fb99862005ffffa000'],
  ['9', 0.60, '05ffffa00069fb9fc620fff50fff50fb31037fdcfa00004ceffa000000affa000000affa000000affff5005fff9bf96679df05ffffa0af01333320af32000013bffa00005ffffd9999bf96ffffffff50'],
  ['9', 0.70, '002ffff200037fbbf73009ff44ff9009d3113d903ad0000da3ffd0000dff6bd0000dff09d0000dff09ffffffff0599dd9eff0000bb0dff0000220da30230013d9009d004ff9003699bf730002ffff200'],
] as [string, number, string][]).map(([digit, ratio, cells]) => ({ digit, ratio, ink: inkOf([...cells].map((c) => parseInt(c, 16) / 15)), cells: standardize([...cells].map((c) => parseInt(c, 16))) }));

/** Tinggi angka di katalog sekitar 4,5 sampai 5 poin; rentangnya dilonggarkan untuk ukuran kertas lain. */
const MIN_HEIGHT_PT = 3.2;
const MAX_HEIGHT_PT = 9;
const MIN_LIKENESS = 0.62;
/** Garis arsiran mudah menyerupai angka 1. */
const MIN_LIKENESS_ONE = 0.78;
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
      if (shape.digit !== best.digit) second = best.likeness;
      best = { digit: shape.digit, likeness, ink: shape.ink };
    } else if (shape.digit !== best.digit) second = Math.max(second, likeness);
  }
  return best.likeness >= (best.digit === '1' ? MIN_LIKENESS_ONE : MIN_LIKENESS) && best.likeness - second >= MIN_LEAD && pixels.length / (box.w * box.h) <= best.ink * MAX_INK ? best.digit : '';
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
      return gap > -size * 0.3 && gap < size * 0.7;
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
      if (gap >= 0 && gap < size * 0.65 && next.x + next.w / 2 - last.x - last.w / 2 < size) chain.push(next);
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
