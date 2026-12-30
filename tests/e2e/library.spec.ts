import { expect, test } from '@playwright/test';
import { ADMIN, E2E_PASSWORD } from './accounts.ts';

test('favorit, terakhir dilihat, dan riwayat pencarian tersimpan di perangkat', async ({ page, playwright, baseURL }, info) => {
  const tag = `${info.project.name === 'mobile' ? 'M' : 'D'}${info.repeatEachIndex}`;
  const number = `UJI-F${tag}-A01`;
  const admin = await playwright.request.newContext({ baseURL: baseURL!, extraHTTPHeaders: { Origin: baseURL! } });
  expect((await admin.post('/api/v1/auth/login', { data: { email: ADMIN.email, password: E2E_PASSWORD } })).ok()).toBe(true);
  expect((await admin.post('/api/v1/admin/parts', { data: { partNumber: number, name: `FAVORIT CONTOH ${tag}`, isActive: true } })).status()).toBe(201);
  await admin.dispose();

  await page.goto('/cari');
  await page.getByRole('searchbox').last().fill(number);
  await page.getByRole('searchbox').last().press('Enter');
  await page.getByRole('link', { name: new RegExp(number) }).click();
  await page.getByRole('button', { name: 'Simpan' }).click();
  await expect(page.getByRole('button', { name: 'Tersimpan' })).toHaveAttribute('aria-pressed', 'true');

  await page.goto('/tersimpan');
  const links = page.getByRole('link', { name: new RegExp(number) });
  await expect(links).toHaveCount(2);
  await page.getByRole('button', { name: `Hapus FAVORIT CONTOH ${tag}` }).first().click();
  await expect(links).toHaveCount(1);
  await page.getByRole('button', { name: 'Hapus riwayat' }).click();
  await expect(links).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Belum ada yang disimpan')).toBeVisible();

  await page.goto('/cari');
  await page.getByRole('link', { name: number }).click();
  await expect(page).toHaveURL(new RegExp(`q=${number}`));
  await page.goto('/cari');
  await page.getByRole('button', { name: 'Hapus semua' }).click();
  await expect(page.getByText('Pencarian terakhir')).toBeHidden();

  // Isi penyimpanan yang rusak tidak boleh membuat aplikasi gagal.
  await page.evaluate(() => localStorage.setItem('pkh:favorites', '[{"url":"https://jahat.test"},1,null'));
  await page.goto('/tersimpan');
  await expect(page.getByText('Belum ada yang disimpan')).toBeVisible();
});
