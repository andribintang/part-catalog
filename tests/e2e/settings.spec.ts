import { type Page, expect, test } from '@playwright/test';
import { ADMIN, E2E_PASSWORD } from './accounts.ts';

async function login(page: Page) {
  await page.goto('/admin/login');
  await page.getByLabel('Email').fill(ADMIN.email);
  await page.getByLabel('Kata sandi', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Masuk' }).click();
  await expect(page.getByRole('heading', { name: 'Ringkasan' })).toBeVisible();
}

test('admin mengubah pengaturan dan membuat backup', async ({ page }) => {
  await login(page);
  await page.goto('/admin/pengaturan');
  await page.getByLabel('Nama perusahaan').fill('Bengkel Contoh');
  await page.getByLabel('Email').fill('salah');
  const company = page.locator('form').filter({ has: page.getByLabel('Nama perusahaan') });
  await company.getByRole('button', { name: 'Simpan' }).click();
  await expect(page.getByText('Email tidak valid')).toBeVisible();
  await page.getByLabel('Email').fill('halo@contoh.test');
  await company.getByRole('button', { name: 'Simpan' }).click();
  await expect(company.getByText('Tersimpan')).toBeVisible();

  await page.getByRole('button', { name: 'Buat backup' }).click();
  const link = page.getByRole('link', { name: /^Unduh backup/ }).first();
  await expect(link).toBeVisible({ timeout: 15_000 });
  const download = page.waitForEvent('download');
  await link.click();
  expect((await download).suggestedFilename()).toMatch(/^(manual|otomatis)-\d{8}-\d{6}\.sql\.gz$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  await page.goto('/tentang');
  await expect(page.getByRole('heading', { name: 'Bengkel Contoh' })).toBeVisible();
});

test.describe('mode perbaikan', () => {
  // Status ditiru di browser, karena tes lain memakai server yang sama pada saat bersamaan.
  test.use({ serviceWorkers: 'block' });
  test('halaman publik ditutup lalu terbuka sendiri, dashboard tetap bisa dibuka', async ({ page }) => {
    let maintenance: object | null = { message: 'Kembali pukul 10.00', bypass: false };
    const { data } = (await (await page.request.get('/api/v1/config')).json()) as { data: object };
    await page.route('**/api/v1/config', (route) => route.fulfill({ json: { data: { ...data, maintenance } } }));
    await page.goto('/harga');
    await expect(page.getByRole('heading', { name: 'Sedang dalam perbaikan' })).toBeVisible();
    await expect(page.getByText('Kembali pukul 10.00')).toBeVisible();
    await page.goto('/admin/login');
    await expect(page.getByRole('heading', { name: 'Masuk ke dashboard' })).toBeVisible();
    maintenance = { message: '', bypass: true };
    await page.goto('/harga');
    await expect(page.getByText('Mode perbaikan aktif')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Daftar harga', exact: true })).toBeVisible();
    maintenance = null;
    await page.reload();
    await expect(page.getByText('Mode perbaikan aktif')).toBeHidden();
  });
});
