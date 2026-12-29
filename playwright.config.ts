import { defineConfig, devices } from '@playwright/test';

const PORT = 4100;
const DB_NAME = 'part_katalog_e2e_test';

// Menguji hasil build production, karena service worker hanya aktif di sana.
// Jalankan `npm run build` lebih dulu.
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 20_000,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, screenshot: 'only-on-failure', locale: 'id-ID' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'npx tsx tests/e2e/prepare.ts && node apps/api/dist/server.js',
    url: `http://localhost:${PORT}/health`,
    env: { NODE_ENV: 'production', PORT: String(PORT), DB_NAME, APP_ORIGIN: `http://localhost:${PORT}` },
  },
});
