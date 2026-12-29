import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: './test/global-setup.ts',
    env: { NODE_ENV: 'test', DB_NAME: 'part_katalog_test', APP_ORIGIN: 'http://localhost:5173', STORAGE_DIR: 'storage/test' },
    // Semua berkas memakai satu database, jadi dijalankan bergantian.
    fileParallelism: false,
  },
});
