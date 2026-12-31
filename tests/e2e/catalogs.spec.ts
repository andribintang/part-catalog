import { readFileSync } from 'node:fs';
import { type Page, expect, test } from '@playwright/test';
import { makePdf } from '../../apps/api/test/pdf.ts';
import { ADMIN, E2E_PASSWORD } from './accounts.ts';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
// Judul, teks, dan nomor di sini rekaan khusus tes.
const PAGES = Array.from({ length: 30 }, (_, i) =>
  i === 24
    ? { title: 'F-7 CONTOH', marks: [[1, 100, 600], [12, 300, 650], [1, 400, 560]] as [number, number, number][], rows: [['1', '99999-UJI-E01', 'PENUTUP CONTOH'], ['12', '99999-UJI-E12', 'TANPA HARGA']] as [string, string, string][] }
    : i === 19 ? 'Tabel komponen rekaan\nUJI-000-A20 KAMPAS CONTOH' : `Halaman contoh rekaan nomor ${i + 1}`,
);

/** Memastikan kanvas benar-benar berisi gambar, bukan hanya ada. */
const inkOnPage = (page: Page, n: number) =>
  page.evaluate((n) => {
    const canvas = document.querySelector<HTMLCanvasElement>(`.page[data-page-number="${n}"] canvas`);
    if (!canvas?.width) return 0;
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    let dark = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i]! < 100 && data[i + 3]! > 0) dark++;
    return dark;
  }, n);

const jpegSize = (file: Buffer) => {
  for (let i = 2; i < file.length; ) {
    const marker = file[i + 1]!;
    if (marker >= 0xc0 && marker <= 0xc2) return { height: file.readUInt16BE(i + 5), width: file.readUInt16BE(i + 7) };
    i += 2 + file.readUInt16BE(i + 2);
  }
  throw new Error('Bukan JPEG');
};

test('katalog dari unggah PDF sampai dibaca dan dibagikan', async ({ page, isMobile }, info) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  const unique = `${info.project.name}${info.repeatEachIndex}`;
  const model = `Motor Katalog ${unique}`;
  const title = `Katalog Uji ${unique}`;

  await page.goto('/admin/motor/baru');
  await page.getByLabel('Email').fill(ADMIN.email);
  await page.getByLabel('Kata sandi').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Masuk' }).click();
  await page.getByLabel('Nama model').fill(model);
  await page.getByLabel('Kategori').selectOption({ label: 'Matic' });
  await page.getByRole('button', { name: 'Simpan dan lanjutkan' }).click();
  await expect(page.getByRole('heading', { name: model, level: 1 })).toBeVisible();

  // Proyek tes lain mungkin sudah mendaftarkannya.
  for (const data of [{ partNumber: 'UJI-000-A20', name: 'KAMPAS CONTOH' }, { partNumber: '99999-UJI-E01', name: 'PENUTUP CONTOH' }]) {
    const part = await page.request.post('/api/v1/admin/parts', { headers: { Origin: new URL(page.url()).origin }, data });
    expect([201, 409, 422]).toContain(part.status());
  }

  await page.goto('/admin/katalog');
  await page.getByRole('link', { name: 'Tambah katalog' }).click();
  await page.getByLabel('Judul katalog').fill(title);
  await page.getByLabel('Model motor').selectOption({ label: model });
  await page.getByRole('button', { name: 'Simpan dan lanjutkan' }).click();
  await expect(page.getByRole('button', { name: 'Publikasikan' })).toBeDisabled();

  await page.getByRole('button', { name: 'Unggah PDF' }).click();
  const upload = page.getByRole('dialog');
  await upload.getByLabel('File PDF').setInputFiles({ name: 'uji.pdf', mimeType: 'application/pdf', buffer: makePdf(PAGES) });
  await upload.getByRole('button', { name: 'Unggah' }).click();
  await expect(page.getByText('30 halaman')).toBeVisible({ timeout: 20_000 });
  // Sampul: halaman pertama PDF, sampai admin mengunggah gambar
  const cover = page.getByTestId('cover').locator('img');
  await expect(cover).toHaveAttribute('src', /thumbs\/1\.webp$/);
  await page.getByLabel('Pilih gambar').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG });
  await expect(cover).toHaveAttribute('src', /^\/media\/catalogs\//);
  await page.getByRole('button', { name: 'Hapus gambar' }).click();
  await page.getByRole('button', { name: 'Ya, hapus gambar' }).click();
  await expect(cover).toHaveAttribute('src', /thumbs\/1\.webp$/);
  await page.getByRole('link', { name: 'Pratinjau' }).click();
  await expect.poll(() => inkOnPage(page, 1)).toBeGreaterThan(50);
  await page.getByRole('link', { name: 'Kembali' }).click();
  await page.getByRole('button', { name: 'Publikasikan' }).click();
  await page.getByRole('link', { name: 'Buka halaman publik' }).click();

  // Membaca
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect.poll(() => inkOnPage(page, 1)).toBeGreaterThan(50);
  const number = page.getByLabel('Nomor halaman');
  await number.fill('12');
  await number.press('Enter');
  await expect.poll(() => inkOnPage(page, 12)).toBeGreaterThan(50);
  await expect(page).toHaveURL(/hal=12$/);
  await page.reload();
  await expect(number).toHaveValue('12');
  expect(await page.locator('.page canvas').count()).toBeLessThan(15);

  // Mencari dan berpindah halaman selagi PDF masih dibuka tidak boleh hilang
  await page.route('**/*.pdf', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.continue();
  });
  await page.reload();
  await page.getByRole('button', { name: 'Cari di katalog' }).click();
  await page.getByLabel('Kata atau Part Number').fill('uji000a20');
  await page.getByRole('button', { name: 'Cari', exact: true }).click();
  await page.getByRole('button', { name: /Halaman 20/ }).click();
  await expect(number).toHaveValue('20');
  await expect.poll(() => inkOnPage(page, 20)).toBeGreaterThan(50);
  await expect.poll(() => page.evaluate(() => CSS.highlights.get('pdf-search')?.size ?? 0)).toBe(1);

  await page.unroute('**/*.pdf');

  // Part & harga di halaman yang dibaca; halaman tetap terlihat dan "Kembali" tidak kehilangan tempat
  await page.getByRole('button', { name: 'Tutup cari di katalog' }).click({ timeout: 1000 }).catch(() => {});
  await page.getByRole('button', { name: 'Part & harga', exact: true }).click();
  const panel = page.getByRole('complementary', { name: 'Part & harga' });
  await expect(panel.getByText('1 part di halaman 20')).toBeVisible();
  await expect(page).toHaveURL(/hal=20&part=1$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await panel.getByRole('link', { name: /UJI-000-A20/ }).click();
  await expect(page.getByRole('heading', { name: 'KAMPAS CONTOH' })).toBeVisible();
  // Motor pemakai part tampil sebagai popup, tanpa pindah halaman
  const partUrl = page.url();
  await page.getByRole('button', { name: model }).click();
  const motor = page.getByRole('dialog', { name: model });
  await expect(motor.getByRole('link', { name: 'Halaman 20' })).toBeVisible();
  await expect(motor.getByRole('link', { name: `Semua katalog ${model}` })).toBeVisible();
  expect(page.url()).toBe(partUrl);
  await motor.getByRole('button', { name: 'Tutup' }).click();
  await expect(motor).toBeHidden();
  await page.goBack();
  await expect(number).toHaveValue('20');
  await expect(panel.getByRole('link', { name: /UJI-000-A20/ })).toBeVisible();
  await number.fill('19');
  await number.press('Enter');
  await panel.getByRole('button', { name: 'Buka halaman 20' }).click();
  await expect(panel.getByText('1 part di halaman 20')).toBeVisible();
  await number.fill('5');
  await number.press('Enter');
  await expect(panel.getByText(/Tidak ada part/)).toBeVisible();

  // Angka di gambar dan baris daftar menyorot part beserta harganya, dan sebaliknya
  await panel.getByRole('button', { name: 'Tutup part & harga' }).click();
  await number.fill('25');
  await number.press('Enter');
  const sheet = page.locator('.page[data-page-number="25"]');
  await expect(sheet.locator('.mark')).toHaveCount(3);
  const tap = async (x: number, y: number) => {
    await sheet.evaluate((e, top) => e.parentElement!.parentElement!.scrollBy(0, e.getBoundingClientRect().top + top * e.clientHeight - 200), 1 - y / 842);
    const box = (await sheet.boundingBox())!;
    const at = [box.x + (x / 595) * box.width, box.y + (1 - y / 842) * box.height] as const;
    await (isMobile ? page.touchscreen.tap(...at) : page.mouse.click(...at));
  };
  const chosen = panel.locator('[data-selected]');
  await tap(102, 602);
  await expect(chosen).toContainText('99999-UJI-E01');
  await expect(sheet.locator('.mark[data-selected]')).toHaveCount(2);
  await expect(sheet.locator('.row')).toHaveCount(1);
  await tap(304, 652);
  await expect(chosen).toHaveText('Nomor 12: 99999UJIE12 belum ada di daftar harga.');
  await panel.getByRole('button', { name: 'Tunjukkan nomor 1 di gambar' }).click();
  await expect(sheet.locator('.mark[data-selected]')).toHaveCount(2);
  await expect(chosen).toContainText('99999-UJI-E01');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await panel.getByRole('button', { name: 'Tutup part & harga' }).click();
  await expect(sheet.locator('[data-selected]')).toHaveCount(0);
  await tap(120, 356);
  await expect(chosen).toContainText('99999UJIE12');
  await number.fill('20');
  await number.press('Enter');
  await panel.getByRole('button', { name: 'Tutup part & harga' }).click();
  await expect(panel).toHaveCount(0);
  await expect(page).toHaveURL(/hal=20$/);
  await expect.poll(() => inkOnPage(page, 20)).toBeGreaterThan(50);

  // Zoom
  const width = () => page.locator('.page[data-page-number="20"]').evaluate((e) => e.getBoundingClientRect().width);
  const before = await width();
  await page.getByRole('button', { name: 'Perbesar' }).click();
  await expect.poll(width).toBeGreaterThan(before);
  await page.getByRole('button', { name: 'Sesuaikan lebar' }).click();
  await expect.poll(async () => Math.abs((await width()) - before)).toBeLessThan(3);
  await expect(number).toHaveValue('20');

  // Membagikan JPG
  await page.getByRole('button', { name: 'JPG' }).click();
  const share = page.getByRole('dialog');
  const save = async () => {
    const [file] = await Promise.all([page.waitForEvent('download'), share.getByRole('link', { name: 'Unduh JPG' }).click()]);
    return { name: file.suggestedFilename(), ...jpegSize(readFileSync(await file.path())) };
  };
  const full = await save();
  expect(full.name).toMatch(/-hal-20\.jpg$/);
  expect(full.height).toBe(2400);
  await share.getByRole('button', { name: 'Pilih area saja' }).click();
  const box = (await share.getByTestId('crop-area').boundingBox())!;
  await page.mouse.move(box.x + 5, box.y + 5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.width * 0.3, { steps: 4 });
  await page.mouse.up();
  await share.getByRole('button', { name: 'Pakai area ini' }).click();
  const crop = await save();
  expect(crop.width).toBe(2400);
  expect(crop.height).toBeLessThan(1500);
  await page.keyboard.press('Escape');

  // Simpan offline: halaman yang belum pernah dibuka pun terbaca tanpa internet
  await page.getByRole('button', { name: 'Unduh atau simpan offline' }).click();
  await page.getByRole('button', { name: /Simpan offline/ }).click();
  await expect(page.getByText('Bisa dibuka tanpa internet')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.goto('/tersimpan');
  await expect(page.getByRole('heading', { name: /Tersedia offline/ })).toBeVisible();
  await page.context().setOffline(true);
  const offlineFrom = errors.length;
  await page.goto('/tersimpan');
  await page.getByRole('link', { name: title }).first().click();
  await expect(page.getByText(/^Offline, \d/)).toBeVisible();
  await number.fill('27');
  await number.press('Enter');
  await expect.poll(() => inkOnPage(page, 27)).toBeGreaterThan(50);
  await page.getByRole('button', { name: 'Cari di katalog' }).click();
  await page.getByLabel('Kata atau Part Number').fill('uji000a20');
  await page.getByRole('button', { name: 'Cari', exact: true }).click();
  await page.getByRole('button', { name: /Halaman 20/ }).click();
  await expect(number).toHaveValue('20');
  await expect(page).toHaveURL(/hal=20$/);
  await page.context().setOffline(false);
  errors.length = offlineFrom; // Kegagalan jaringan selama offline memang diharapkan.
  await page.reload();
  await expect(page.getByText(/^Offline, \d/)).toBeHidden();
  await expect.poll(() => inkOnPage(page, 20)).toBeGreaterThan(50);

  // Daftar halaman dan jalan kembali ke model
  await page.getByRole('button', { name: 'Semua halaman' }).click();
  await page.getByRole('button', { name: 'Halaman 21', exact: true }).click();
  await expect(number).toHaveValue('21');
  if (isMobile) await expect(page.getByRole('complementary')).toHaveCount(0);
  await page.getByRole('link', { name: 'Kembali' }).click();
  await expect(page.getByRole('link', { name: title })).toBeVisible();
  // Katalog yang ditarik admin ikut hilang dari perangkat saat aplikasi dibuka lagi
  const headers = { Origin: new URL(page.url()).origin };
  const list = await (await page.request.get(`/api/v1/admin/catalogs?q=${encodeURIComponent(title)}`)).json();
  expect((await page.request.post(`/api/v1/admin/catalogs/${list.data[0].id}/unpublish`, { headers })).ok()).toBe(true);
  await page.goto('/tersimpan');
  await expect(page.getByRole('heading', { name: /Tersedia offline/ })).toBeHidden();
  expect(await page.evaluate(async () => (await (await caches.open('offline-catalogs')).keys()).length)).toBe(0);

  // 401 dari pemeriksaan sesi sebelum login; 404 dari katalog yang baru saja ditarik.
  expect(errors.filter((e) => !/401|404/.test(e))).toEqual([]);
});

test('daftar katalog admin: grid, ubah nama di tempat, dan tindakan massal', async ({ page, isMobile }, info) => {
  const unique = `Kelola ${info.project.name}${info.repeatEachIndex}`;
  await page.goto('/admin/katalog');
  await page.getByLabel('Email').fill(ADMIN.email);
  await page.getByLabel('Kata sandi').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Masuk' }).click();
  await expect(page.getByRole('heading', { name: 'Katalog PDF', level: 1 })).toBeVisible();
  const headers = { Origin: new URL(page.url()).origin };
  const post = async (path: string, data: object) => (await (await page.request.post(`/api/v1/admin/${path}`, { headers, data })).json()).data;
  const [from, to] = [await post('models', { name: `${unique} lama`, categoryId: 1 }), await post('models', { name: `${unique} baru`, categoryId: 1 })];
  await post(`models/${to.id}/variants`, { name: 'Varian CBS' });
  for (const name of ['B', 'A']) await post('catalogs', { modelId: from.id, title: `${unique} ${name}` });

  await page.goto(`/admin/katalog?q=${encodeURIComponent(unique)}`);
  const titles = page.getByRole('link', { name: new RegExp(`^${unique}`) });
  await expect(titles).toHaveText([`${unique} A`, `${unique} B`]);
  await page.getByLabel('Urutkan').selectOption('-title');
  await expect(titles).toHaveText([`${unique} B`, `${unique} A`]);

  // Ubah nama: Esc membatalkan, nama terlalu pendek ditolak, Enter menyimpan
  await page.getByRole('button', { name: `Ubah nama ${unique} A` }).click();
  const input = page.getByLabel('Nama katalog', { exact: true });
  await input.fill('batal');
  await input.press('Escape');
  await expect(titles).toHaveCount(2);
  await page.getByRole('button', { name: `Ubah nama ${unique} A` }).click();
  await input.fill('x');
  await input.press('Enter');
  await expect(page.getByText('Judul minimal 3 karakter')).toBeVisible();
  await input.fill(`${unique} C`);
  await input.press('Enter');
  await expect(titles).toHaveText([`${unique} C`, `${unique} B`]);

  await page.getByRole('button', { name: 'Tampilan grid' }).click();
  await expect(titles).toHaveCount(2);
  const columns = () => page.getByRole('list', { name: 'Katalog PDF' }).evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length);
  expect(await columns()).toBe(isMobile ? 2 : 4);
  if (!isMobile) {
    await page.getByLabel('Kolom').selectOption('6');
    expect(await columns()).toBe(6);
  }
  await page.reload();
  expect(await columns()).toBe(isMobile ? 2 : 6);

  // Massal: tanpa PDF tidak bisa terbit, tetapi motornya bisa diganti
  await page.getByRole('button', { name: 'Pilih semua' }).click();
  const bar = page.getByRole('region', { name: 'Tindakan massal' });
  await expect(bar).toContainText('2 dipilih');
  await bar.getByRole('button', { name: 'Publikasikan' }).click();
  await bar.getByRole('button', { name: 'Ya, publikasikan 2' }).click();
  await expect(page.getByRole('status').filter({ hasText: '2 gagal' })).toContainText('Unggah PDF');
  await bar.getByRole('button', { name: 'Ubah model & varian' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Model motor').selectOption({ label: `${unique} baru` });
  await dialog.getByLabel('Varian CBS').check();
  await dialog.getByRole('button', { name: 'Terapkan ke 2 katalog' }).click();
  await expect(page.getByText('2 katalog diubah motornya')).toBeVisible();
  await expect(bar).toBeHidden();

  await page.getByLabel('Model motor').selectOption({ label: `${unique} baru` });
  await page.getByLabel('Varian').selectOption({ label: 'Varian CBS' });
  await expect(titles).toHaveCount(2);
  await page.getByLabel('Model motor').selectOption({ label: `${unique} lama` });
  await expect(page.getByText('Katalog tidak ditemukan')).toBeVisible();
  await page.getByRole('button', { name: 'Hapus filter' }).click();
  await expect(titles).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
