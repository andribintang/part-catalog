import { type Page, expect, test } from '@playwright/test';

test('tulisan di kotak pencarian header terbaca', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Di HP pencarian ada di halaman Cari');
  await page.goto('/harga');
  const box = page.getByRole('searchbox', { name: /^Cari Part Number/ });
  await box.fill('kampas');
  expect(await box.evaluate((e) => getComputedStyle(e).color)).toBe(await page.locator('body').evaluate((e) => getComputedStyle(e).color));
});

const PAGES = ['/', '/katalog', '/katalog/matic', '/cari?q=kampas', '/harga', '/tersimpan', '/tentang', '/tidak-ada', '/admin/login'];

const waitForServiceWorker = (page: Page) =>
  page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
    }
  });

test('semua halaman publik tampil tanpa galat dan tanpa geser mendatar', async ({ page }) => {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  // Galat console mencakup pelanggaran CSP. 401 dari /auth/me memang wajar sebelum login.
  page.on('console', (m) => {
    // 404 untuk halaman yang memang tidak ada juga wajar.
    if (m.type() === 'error' && !/\/(auth\/me|tidak-ada)$/.test(m.location().url)) problems.push(m.text());
  });
  for (const width of [320, null]) {
    if (width) await page.setViewportSize({ width, height: 640 });
    else await page.setViewportSize(test.info().project.use.viewport!);
    for (const path of PAGES) {
      await page.goto(path);
      await expect(page.locator('h1, h2').first()).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${path} pada lebar ${width}`).toBeLessThanOrEqual(0);
    }
  }
  expect(problems).toEqual([]);
});

test('pencarian dari beranda membuka halaman hasil', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('searchbox').fill('kampas rem');
  await page.getByRole('searchbox').press('Enter');
  await expect(page).toHaveURL(/\/cari\?q=kampas/);
  await expect(page.getByRole('searchbox')).toHaveValue('kampas rem');
});

test('menu utama berpindah halaman', async ({ page, isMobile }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: isMobile ? 'Menu bawah' : 'Menu utama' });
  for (const [label, url] of [['Katalog', '/katalog'], ['Harga', '/harga'], ['Tersimpan', '/tersimpan'], ['Beranda', '/']] as const) {
    await nav.getByRole('link', { name: label }).click();
    await expect(page).toHaveURL(url);
  }
});

test('memenuhi syarat pemasangan PWA', async ({ page }) => {
  await page.goto('/');
  await waitForServiceWorker(page);
  const cdp = await page.context().newCDPSession(page);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  // Jendela tes Playwright selalu berjenis incognito; syarat lainnya harus terpenuhi.
  expect(installabilityErrors.map((e) => e.errorId).filter((id) => id !== 'in-incognito')).toEqual([]);
});

test('halaman yang pernah dibuka tetap tampil saat offline, dengan label data tersimpan', async ({ page, context }) => {
  await page.goto('/');
  await waitForServiceWorker(page);
  await page.reload();
  await expect(page.getByRole('link', { name: /^Matic/ })).toBeVisible();

  await context.setOffline(true);
  await page.goto('/katalog');
  await expect(page.getByRole('link', { name: /^Matic/ })).toBeVisible();
  await expect(page.getByText(/Menampilkan data tersimpan per/)).toBeVisible();

  await page.goto('/admin');
  await expect(page.getByText('Anda sedang offline')).toBeVisible();

  await context.setOffline(false);
  await page.goto('/katalog');
  await expect(page.getByRole('link', { name: /^Matic/ })).toBeVisible();
  await expect(page.getByText(/Menampilkan data tersimpan per/)).toBeHidden();
});

test('data admin tidak pernah masuk cache dan kode admin tidak ikut di-precache', async ({ page }) => {
  await page.goto('/');
  await waitForServiceWorker(page);
  await page.goto('/admin/login');
  await expect(page.getByLabel('Email')).toBeVisible();
  const urls = await page.evaluate(async () => {
    const found: string[] = [];
    for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) found.push(r.url);
    return found;
  });
  expect(urls.length).toBeGreaterThan(5);
  expect(urls.filter((u) => /\/api\/v1\/(admin|auth|me)|admin-/.test(u))).toEqual([]);
});

test('pratinjau tautan tersedia tanpa JavaScript dan alamat utama mengikuti navigasi', async ({ page, request }) => {
  const html = await (await request.get('/katalog/matic')).text();
  expect(html).toMatch(/<title>Matic \| PART KATALOG HONDA<\/title>/);
  const image = /property="og:image" content="([^"]+)"/.exec(html)![1]!;
  expect((await request.get(image)).headers()['content-type']).toBe('image/jpeg');
  expect((await request.get('/tidak-ada')).status()).toBe(404);

  await page.goto('/');
  await page.getByRole('link', { name: /^Matic/ }).click();
  await expect(page).toHaveTitle(/^Matic/);
  expect(await page.locator('link[rel="canonical"]').getAttribute('href')).toMatch(/\/katalog\/matic$/);
});

test('halaman publik memakai lebar monitor tanpa meluber', async ({ page, isMobile }) => {
  test.skip(isMobile);
  for (const width of [1024, 1366, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/', '/katalog', '/harga', '/tersimpan', '/tentang']) {
      await page.goto(path);
      await expect(page.locator('h1')).toBeVisible();
      const [content, overflow] = await page.evaluate(() => [
        document.querySelector('#konten')!.clientWidth / window.innerWidth,
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ]);
      expect(content, `${path} di ${width}`).toBeGreaterThan(0.85);
      expect(overflow, `${path} di ${width}`).toBeLessThanOrEqual(0);
    }
  }
});
