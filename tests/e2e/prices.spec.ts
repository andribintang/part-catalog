import { type Page, expect, test } from '@playwright/test';
import { makeXlsx } from '../../apps/api/test/xlsx.ts';
import { ADMIN, E2E_PASSWORD } from './accounts.ts';

// Nomor, nama, dan harga di sini rekaan khusus tes.
async function importFile(page: Page, rows: (string | number)[][]) {
  await page.getByLabel('Pilih file harga').setInputFiles({
    name: 'harga.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: makeXlsx([['Part Number', 'Nama Part', 'HET'], ...rows]),
  });
  await expect(page.getByRole('heading', { name: 'Ringkasan' })).toBeVisible({ timeout: 15_000 });
}
async function createList(page: Page, period: string, name: string) {
  await page.goto('/admin/harga/baru');
  await page.getByLabel('Periode').fill(period);
  await page.getByLabel('Nama', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Simpan dan lanjutkan' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

test('harga dari file Excel sampai publik, lalu bulan berikutnya', async ({ page }, info) => {
  test.setTimeout(60_000);
  const mobile = info.project.name === 'mobile';
  const p = (n: number) => `UJI-${mobile ? 'M' : 'D'}${info.repeatEachIndex}0-A0${n}`;
  const year = (mobile ? 2010 : 2000) + info.repeatEachIndex;
  await page.goto('/admin/harga');
  await page.getByLabel('Email').fill(ADMIN.email);
  await page.getByLabel('Kata sandi').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Masuk' }).click();
  await expect(page.getByRole('heading', { name: 'Daftar harga', level: 1 })).toBeVisible();

  await createList(page, `${year}-01`, `Harga ${year} pertama`);
  await importFile(page, [[p(1), 'PAD CONTOH', 52000], [p(2), 'KABEL CONTOH', 'Rp 18.500'], [p(2), 'KABEL CONTOH', 19000], [p(3), 'BAUT CONTOH', 0]]);
  const commit = page.getByRole('button', { name: /Masukkan \d+ harga ke draft/ });
  await expect(commit).toBeDisabled();
  await page.getByRole('button', { name: /^Gagal/ }).click();
  await page.getByRole('listitem').filter({ hasText: '19.000' }).getByRole('button', { name: 'Pakai harga ini' }).click();
  await expect(page.getByText('Harga harus lebih dari 0')).toBeVisible();
  await page.getByLabel('Lewati 1 baris gagal').check();
  await commit.click();
  await expect(page.getByRole('button', { name: /^Part baru 2/ })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Publikasikan harga' }).click();
  await expect(page.getByRole('button', { name: 'Batalkan publikasi' })).toBeVisible();

  await page.goto(`/harga?q=${p(2)}`);
  await page.getByRole('button', { name: 'Sembunyikan discontinue' }).click();
  await expect(page).toHaveURL(/hideDiscontinued=1/);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Tampilkan discontinue' })).toBeVisible();
  await page.getByRole('link', { name: new RegExp(p(2)) }).click();
  await expect(page.getByRole('heading', { name: 'KABEL CONTOH' })).toBeVisible();
  await expect(page.getByText('Rp 19.000')).toBeVisible();

  // Pencarian dari halaman mana pun, dengan salah ketik.
  await page.goto('/cari?q=kable+contoh');
  await expect(page.getByText('Menampilkan hasil untuk kabel contoh')).toBeVisible();
  await page.goto(`/cari?q=${p(2).replaceAll('-', '')}`);
  await expect(page.getByRole('link', { name: new RegExp(`${p(2)}.*Rp 19.000`) })).toBeVisible();

  await createList(page, `${year}-02`, `Harga ${year} kedua`);
  await importFile(page, [[p(1), 'PAD CONTOH', 80000]]);
  await commit.click();
  await expect(page.getByText(/1 harga berubah 30% ke atas/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('+Rp 28.000 (+53,85%)')).toBeVisible();
  await page.getByRole('button', { name: 'Publikasikan harga' }).click();
  await page.getByRole('button', { name: 'Batalkan publikasi' }).waitFor();
  await page.goto(`/part/${p(1)}`);
  await expect(page.getByText('Rp 80.000')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  await page.goto(`/admin/part?q=${p(1)}`);
  await page.getByRole('link', { name: new RegExp(p(1)) }).click();
  await expect(page.getByText(/Publikasi, Harga \d+ kedua/)).toBeVisible();
});

test('istilah Indonesia dan label Discontinue', async ({ page }, info) => {
  test.setTimeout(60_000);
  const code = `${info.project.name === 'mobile' ? 'M' : 'D'}${info.repeatEachIndex}`;
  const number = `UJI-S${code}-A01`;
  const term = `klimis${code.toLowerCase()}`;
  await page.goto('/admin/harga');
  await page.getByLabel('Email').fill(ADMIN.email);
  await page.getByLabel('Kata sandi').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Masuk' }).click();
  await expect(page.getByRole('heading', { name: 'Daftar harga', level: 1 })).toBeVisible();

  const year = (info.project.name === 'mobile' ? 2012 : 2002) + info.repeatEachIndex;
  await createList(page, `${year}-05`, `Harga ${year} status`);
  await page.getByLabel('Pilih file harga').setInputFiles({
    name: 'harga.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: makeXlsx([['Part Number', 'Part Name', 'HET', 'Status Aktif'], [number, `ZWEIG${code} CONTOH`, 7000, 'Discontinue'], [`UJI-S${code}-B01`, number, 5000, 'Discontinue']]),
  });
  await page.getByRole('button', { name: /Masukkan 2 harga ke draft/ }).click({ timeout: 15_000 });
  await page.getByRole('button', { name: /^Part baru 2/ }).waitFor({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Publikasikan harga' }).click();
  await page.getByRole('button', { name: 'Batalkan publikasi' }).waitFor();

  await page.goto(`/admin/part?q=UJI-S${code}`);
  await expect(page.getByRole('link', { name: new RegExp(number) }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Sembunyikan discontinue' }).click();
  await expect(page.getByText('Part tidak ditemukan')).toBeVisible();
  await page.getByRole('button', { name: 'Tampilkan discontinue' }).click();
  await expect(page.getByRole('link', { name: new RegExp(number) }).first()).toBeVisible();

  await page.goto('/admin/part/istilah');
  await page.getByRole('button', { name: 'Tambah istilah' }).click();
  await page.getByLabel('Istilah yang diketik pelanggan').fill(term);
  await page.getByRole('button', { name: 'Simpan istilah' }).click();
  await expect(page.getByText('Isi minimal satu padanan')).toBeVisible();
  await page.getByLabel('Padanan di nama part').fill(`ZWEIG${code}`);
  await page.getByRole('button', { name: 'Simpan istilah' }).click();
  await page.getByLabel('Cari istilah').fill(term);
  await page.getByRole('link', { name: `Coba cari ${term}` }).click();
  await expect(page.getByText(`"${term}" dicari juga sebagai zweig${code.toLowerCase()}.`)).toBeVisible();
  const row = page.getByRole('link', { name: new RegExp(number) });
  await expect(row).toContainText('Discontinue');
  await row.click();
  await expect(page.getByText('part ini tidak diproduksi lagi')).toBeVisible();
  await page.goto(`/part/UJI-S${code}-B01`);
  await expect(page.getByRole('heading', { name: `Digantikan oleh ${number}` })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.getByRole('link', { name: /Nomor pengganti/ }).click();
  await expect(page.getByRole('heading', { name: `ZWEIG${code} CONTOH` })).toBeVisible();

  await page.goto('/admin/part/istilah');
  await page.getByLabel('Cari istilah').fill(term);
  await page.getByRole('button', { name: `Ubah ${term}` }).click();
  await page.getByRole('button', { name: 'Hapus istilah' }).click();
  await page.getByRole('button', { name: 'Ya, hapus istilah' }).click();
  await expect(page.getByText('Istilah tidak ditemukan')).toBeVisible();
});
