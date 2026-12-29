import { type Page, expect, test } from '@playwright/test';
import { ADMIN, E2E_PASSWORD, VIEWER } from './accounts.ts';

async function login(page: Page, email: string, password = E2E_PASSWORD) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Kata sandi').fill(password);
  await page.getByRole('button', { name: 'Masuk' }).click();
}

async function openMenu(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole('button', { name: 'Buka menu' }).click();
}

test('mengarahkan ke login lalu kembali ke halaman yang dituju', async ({ page }) => {
  await page.goto('/admin/pengguna');
  await expect(page).toHaveURL('/admin/login');
  await login(page, ADMIN.email, 'salah');
  await expect(page.getByRole('alert')).toHaveText('Email atau kata sandi salah');
  await login(page, ADMIN.email);
  await expect(page).toHaveURL('/admin/pengguna');
  await expect(page.getByText(VIEWER.email)).toBeVisible();
});

test('pengguna baru wajib mengganti sandi sementara', async ({ page, browser, isMobile }, info) => {
  await page.goto('/admin/login');
  await login(page, ADMIN.email);
  await openMenu(page, isMobile);
  await page.getByRole('link', { name: 'Pengguna', exact: true }).click();
  await page.getByRole('button', { name: 'Tambah pengguna' }).click();

  const dialog = page.getByRole('dialog');
  const email = `baru-${info.project.name}@e2e.test`;
  await dialog.getByRole('button', { name: 'Tambah pengguna' }).click();
  await expect(dialog.getByText('Nama minimal 2 karakter')).toBeVisible();
  await dialog.getByLabel('Nama').fill('Orang Baru');
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByLabel('Role').selectOption('editor');
  await dialog.getByRole('button', { name: 'Tambah pengguna' }).click();
  const password = await dialog.getByTestId('temp-password').innerText();
  await dialog.getByRole('button', { name: 'Selesai' }).click();
  await expect(page.getByText(email)).toBeVisible();

  const other = await (await browser.newContext()).newPage();
  await other.goto('/admin/login');
  await login(other, email, password);
  await expect(other.getByRole('heading', { name: 'Buat kata sandi baru' })).toBeVisible();
  await other.getByLabel('Kata sandi saat ini').fill(password);
  await other.getByLabel('Kata sandi baru', { exact: true }).fill('sandi-pilihan-saya');
  await other.getByLabel('Ulangi kata sandi baru').fill('sandi-pilihan-saya');
  await other.getByRole('button', { name: 'Simpan kata sandi' }).click();
  await expect(other.getByRole('heading', { name: 'Ringkasan' })).toBeVisible();
  await other.context().close();
});

test('viewer hanya melihat menu sesuai haknya dan bisa keluar', async ({ page, isMobile }) => {
  await page.goto('/admin/login');
  await login(page, VIEWER.email);
  await expect(page.getByRole('heading', { name: 'Ringkasan' })).toBeVisible();
  await expect(page.getByText('Aktivitas terbaru')).toBeHidden();
  await page.goto('/admin/pengguna');
  await expect(page.getByText('Tidak ada akses')).toBeVisible();
  await openMenu(page, isMobile);
  await expect(page.getByRole('link', { name: 'Pengguna', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Keluar' }).click();
  await expect(page).toHaveURL('/admin/login');
});
