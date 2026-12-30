import { defineConfig, devices } from '@playwright/test';
import { generateVAPIDKeys } from 'web-push';

const PORT = 4100;
// Contoh: E2E_CHANNEL=chrome memakai Google Chrome yang sudah terpasang (dipakai di CI).
// Bawaannya Chromium penuh, karena versi headless yang ringkas tidak mendukung notifikasi.
const CHANNEL = process.env.E2E_CHANNEL ?? 'chromium';
const VAPID = generateVAPIDKeys();
const DB_NAME = 'part_katalog_e2e_test';

// Menguji hasil build production, karena service worker hanya aktif di sana.
// Jalankan `npm run build` lebih dulu.
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 20_000,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: { actionTimeout: 8_000, baseURL: `http://localhost:${PORT}`, screenshot: 'only-on-failure', locale: 'id-ID', channel: CHANNEL },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'npx tsx tests/e2e/prepare.ts && npx concurrently -k "node apps/api/dist/worker.js" "node apps/api/dist/server.js"',
    url: `http://localhost:${PORT}/health`,
    env: { NODE_ENV: 'production', API_RATE_LIMIT: '5000', VAPID_PUBLIC_KEY: VAPID.publicKey, VAPID_PRIVATE_KEY: VAPID.privateKey, PORT: String(PORT), DB_NAME, STORAGE_DIR: 'storage/e2e', APP_ORIGIN: `http://localhost:${PORT}` },
  },
});
