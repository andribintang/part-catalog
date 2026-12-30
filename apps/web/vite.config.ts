import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import packageJson from './package.json' with { type: 'json' };

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(packageJson.version) },
  server: { port: 5173, strictPort: true, proxy: { '/manifest.webmanifest': 'http://localhost:4000', '/og/': 'http://localhost:4000', '/api': 'http://localhost:4000', '/media': 'http://localhost:4000' } },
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
        globPatterns: ['**/*.{js,css,html,svg}', 'icon-192.png', 'assets/*-latin-wght-normal-*.woff2', 'assets/barlow-condensed-latin-*.woff2'],
        // Dashboard admin tidak ikut diunduh ke perangkat pengunjung publik.
        // PDF Viewer disimpan saat pertama kali dibuka (lihat sw.ts).
        globIgnores: ['assets/admin-*', 'assets/viewer-*', 'assets/pdf*', 'assets/*.svg', 'pdfjs/**'],
      },
      // Disajikan server karena nama dan ikonnya bisa diganti admin.
      manifest: false,
    }),
  ],
});
