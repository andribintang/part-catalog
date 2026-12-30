import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import packageJson from './package.json' with { type: 'json' };

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(packageJson.version) },
  server: { port: 5173, strictPort: true, proxy: { '/og/': 'http://localhost:4000', '/api': 'http://localhost:4000', '/media': 'http://localhost:4000' } },
  // CSP melarang font data:, jadi aset kecil tidak disisipkan ke CSS.
  build: { assetsInlineLimit: 0 },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: false,
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg}', 'icon-192.png', 'assets/*-latin-wght-normal-*.woff2'],
        // Dashboard admin tidak ikut diunduh ke perangkat pengunjung publik.
        // PDF Viewer disimpan saat pertama kali dibuka (lihat sw.ts).
        globIgnores: ['assets/admin-*', 'assets/viewer-*', 'assets/pdf*', 'assets/*.svg', 'pdfjs/**'],
      },
      manifest: {
        id: '/',
        name: 'PART KATALOG HONDA',
        short_name: 'Part Katalog',
        description: 'Katalog spare part dan Harga Eceran Tertinggi (HET) sepeda motor Honda di Indonesia.',
        lang: 'id',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#ffffff',
        categories: ['utilities', 'shopping'],
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Cari part', url: '/cari' },
          { name: 'Daftar harga', url: '/harga' },
        ],
      },
    }),
  ],
});
