import { type Page, expect, test } from '@playwright/test';
import { ADMIN, E2E_PASSWORD } from './accounts.ts';

const waitForServiceWorker = (page: Page) =>
  page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
  });

test('pencarian pengunjung muncul di statistik admin', async ({ page, browser }, info) => {
  const q = `tidak ada ${info.project.name}${info.repeatEachIndex}`;
  const visitor = await (await browser.newContext()).newPage();
  const sent = visitor.waitForResponse((r) => r.url().endsWith('/events') && r.request().postData()!.includes('search'));
  await visitor.goto(`/cari?q=${q}`);
  expect((await sent).status()).toBe(204);
  // Halaman yang dimuat ulang di hari yang sama tidak dihitung lagi.
  let repeated = 0;
  visitor.on('request', (r) => (repeated += Number(r.url().endsWith('/events'))));
  await visitor.reload();
  await expect(visitor.getByText('Tidak ada hasil')).toBeVisible();
  expect(repeated).toBe(0);
  await visitor.context().close();

  await page.goto('/admin/login');
  await page.getByLabel('Email').fill(ADMIN.email);
  await page.getByLabel('Kata sandi', { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Masuk' }).click();
  await expect(page.getByRole('heading', { name: 'Ringkasan' })).toBeVisible();
  await expect(page.getByText('Pemakaian 30 hari terakhir')).toBeVisible();
  await page.goto('/admin/statistik');
  await expect(page.getByRole('link', { name: q })).toHaveCount(2);

  await page.getByRole('button', { name: /^Pencarian/ }).click();
  const chart = page.getByRole('group', { name: /Grafik pencarian/ });
  await chart.press('ArrowLeft');
  await expect(page.locator('figcaption strong')).toHaveText(/^[1-9]/);
  await page.getByRole('button', { name: '90 hari' }).click();
  await expect(chart.locator('[data-day]')).toHaveCount(90);
  await page.getByText('Lihat sebagai tabel').click();
  await expect(page.getByRole('row')).toHaveCount(91);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('notifikasi bisa diaktifkan, diterima, dan dimatikan', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['notifications']);
  // Layanan push milik browser tidak terjangkau dari tes, jadi langganannya ditiru.
  await page.addInitScript(() => {
    const endpoint = `https://fcm.googleapis.com/fcm/send/uji-${Math.random()}`;
    let current: object | null = null;
    Object.assign(PushManager.prototype, {
      getSubscription: async () => current,
      subscribe: async () =>
        (current = {
          endpoint,
          options: {},
          toJSON: () => ({ endpoint, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } }),
          unsubscribe: async () => ((current = null), true),
        }),
    });
  });
  await page.goto('/tentang');
  await waitForServiceWorker(page);
  const saved = page.waitForResponse((r) => r.url().endsWith('/push/subscriptions') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Aktifkan' }).click();
  expect((await saved).status()).toBe(204);
  await expect(page.getByText('Notifikasi aktif')).toBeVisible();

  const cdp = await context.newCDPSession(page);
  const registration = new Promise<string>((resolve) =>
    cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => registrations[0] && resolve(registrations[0].registrationId)),
  );
  await cdp.send('ServiceWorker.enable');
  const data = JSON.stringify({ title: 'Katalog diperbarui', body: 'Contoh Uji', url: '/harga', icon: '/icon-192.png' });
  // getNotifications membuang notifikasi yang sudah tercatat tetapi belum sempat ditampilkan Chromium,
  // jadi baru dibaca setelah service worker selesai menampilkannya.
  const worker = context.serviceWorkers()[0]!;
  await worker.evaluate(() => {
    const scope = globalThis as unknown as { registration: ServiceWorkerRegistration; shown: Promise<void> };
    const show = scope.registration.showNotification.bind(scope.registration);
    scope.shown = new Promise((resolve, reject) => {
      scope.registration.showNotification = (...args) => {
        const result = show(...args);
        result.then(resolve, reject);
        return result;
      };
    });
  });
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: baseURL!, registrationId: await registration, data });
  await worker.evaluate(() => (globalThis as unknown as { shown: Promise<void> }).shown);
  await expect
    .poll(() => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => [n.title, n.body, n.data.url])))
    .toEqual([['Katalog diperbarui', 'Contoh Uji', '/harga']]);

  const removed = page.waitForResponse((r) => r.url().endsWith('/push/subscriptions') && r.request().method() === 'DELETE');
  await page.getByRole('button', { name: 'Matikan' }).click();
  expect((await removed).status()).toBe(204);
  await expect(page.getByRole('button', { name: 'Aktifkan' })).toBeVisible();
});
