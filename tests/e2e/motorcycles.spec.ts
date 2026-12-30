import { expect, test } from '@playwright/test';
import { ADMIN, E2E_PASSWORD, VIEWER } from './accounts.ts';

// PNG 1x1 yang sah; nama motor di tes ini rekaan.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('model motor dari input admin sampai halaman publik', async ({ page }, info) => {
  const name = `Motor Uji ${info.project.name}`;
  await page.goto('/admin/motor');
  await page.getByLabel('Email').fill(ADMIN.email);
  await page.getByLabel('Kata sandi').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Masuk' }).click();

  await page.getByRole('link', { name: 'Tambah model' }).click();
  await page.getByRole('button', { name: 'Simpan dan lanjutkan' }).click();
  await expect(page.getByText('Pilih kategori').last()).toBeVisible();
  await page.getByLabel('Nama model').fill(name);
  await page.getByLabel('Kategori').selectOption({ label: 'Matic' });
  await page.getByLabel('Kapasitas mesin (cc)').fill('124,8');
  await page.getByLabel('Tahun mulai').fill('2022');
  await page.getByLabel('Tahun akhir').fill('2020');
  await page.getByRole('button', { name: 'Simpan dan lanjutkan' }).click();
  await expect(page.getByText('Tahun akhir tidak boleh sebelum tahun mulai')).toBeVisible();
  await page.getByLabel('Tahun akhir').fill('');
  await page.getByRole('button', { name: 'Simpan dan lanjutkan' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();

  await page.getByLabel('Pilih foto').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByRole('img', { name: `Foto ${name}` })).toBeVisible();

  await page.getByRole('button', { name: 'Tambah varian' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nama varian').fill('Varian Uji');
  await dialog.getByRole('button', { name: 'Simpan varian' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Varian Uji')).toBeVisible();

  await page.getByRole('link', { name: 'Lihat halaman publik' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  await expect(page.getByText('124,8 cc')).toBeVisible();
  await expect(page.getByText('Varian Uji')).toBeHidden();
  await page.getByRole('heading', { name: 'Tipe dan varian' }).click();
  await expect(page.getByText('Varian Uji')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  await page.getByRole('link', { name: 'Matic' }).click();
  await page.getByLabel('Cari model').fill(info.project.name);
  await expect(page.getByRole('link', { name })).toBeVisible();
  await page.getByLabel('Tahun').selectOption('2021');
  await expect(page.getByText('Model tidak ditemukan')).toBeVisible();
  await page.getByLabel('Tahun').selectOption('2023');
  await page.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel('Cari model')).toHaveValue(info.project.name);

  await page.goto(`/cari?q=${encodeURIComponent(name)}`);
  await expect(page.getByRole('link', { name })).toBeVisible();

  await page.goto('/admin/motor');
  await page.getByRole('link', { name }).click();
  await page.getByRole('button', { name: 'Hapus model' }).click();
  await page.getByRole('button', { name: 'Ya, hapus permanen' }).click();
  await expect(page).toHaveURL('/admin/motor');
  await expect(page.getByRole('link', { name })).toHaveCount(0);
});

test('viewer melihat model tanpa tombol ubah', async ({ page }) => {
  await page.goto('/admin/motor');
  await page.getByLabel('Email').fill(VIEWER.email);
  await page.getByLabel('Kata sandi').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Masuk' }).click();
  await expect(page.getByRole('heading', { name: 'Model motor', level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Tambah model' })).toHaveCount(0);
  await page.goto('/admin/motor/baru');
  await expect(page.getByText('Tidak ada akses')).toBeVisible();
  await page.goto('/admin/motor/kategori');
  await expect(page.getByText('Matic')).toBeVisible();
  await expect(page.getByRole('button', { name: /Ubah|Tambah/ })).toHaveCount(0);
});
