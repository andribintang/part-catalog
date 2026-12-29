# Instalasi dan konfigurasi

## Kebutuhan

- Node.js 24 LTS (minimal 22.13)
- MySQL **8.4**. MariaDB tidak didukung karena tidak memiliki parser ngram untuk pencarian.
- Docker, opsional, untuk menjalankan MySQL di komputer pengembang

## Menjalankan di komputer sendiri

```bash
npm ci
cp .env.example .env
docker compose up -d
npm run db:migrate
npm run admin:create -- --name "Nama Anda" --email anda@domain.com
npm run dev
```

Perintah `admin:create` menampilkan kata sandi sementara **satu kali**. Buka <http://localhost:5173/admin>, masuk, lalu buat kata sandi baru.

## Konfigurasi `.env`

| Variabel | Arti |
|---|---|
| `NODE_ENV` | `development` atau `production` |
| `PORT` | Port API, default 4000 |
| `APP_ORIGIN` | Alamat situs yang dibuka pengguna. Permintaan dari alamat lain ditolak. Wajib `https://` di production |
| `TRUST_PROXY` | Jumlah reverse proxy di depan aplikasi. Isi `1` bila memakai Nginx; bila salah, pembatasan percobaan login tidak akurat |
| `STORAGE_DIR` | Tempat foto dan PDF, default `storage` di folder proyek. Wajib ikut di-backup bersama database |
| `DB_*` | Koneksi MySQL |

## Perintah

| Perintah | Kegunaan |
|---|---|
| `npm run dev` | API dan web dengan muat ulang otomatis |
| `npm run build`, `npm start` | Build dan jalankan versi production; API juga menyajikan web |
| `npm run db:migrate` | Terapkan migrasi baru dan samakan role. Aman diulang |
| `npm run lint`, `npm run typecheck` | Pemeriksaan kode |
| `npm test` | Tes API. Membuat ulang database `part_katalog_test` |
| `npm run test:e2e` | Tes browser terhadap hasil build. Jalankan `npm run build` dahulu |

## Aturan pengembangan

- **Migrasi:** jangan mengubah berkas yang sudah dirilis. Tambahkan berkas baru di `apps/api/src/database/migrations/`. MySQL tidak bisa membatalkan perubahan tabel, jadi backup dahulu di production.
- **Role dan permission:** didefinisikan di `packages/shared/src/permissions.ts`, lalu jalankan `npm run db:migrate`.
- **Service worker** hanya aktif pada hasil build, tidak pada `npm run dev`.
- **Pembatasan percobaan login** disimpan di memori, jadi jalankan satu proses API. Bila nanti perlu beberapa proses, penyimpanannya harus dipindah ke tempat bersama.

Panduan deployment VPS (Nginx, PM2, SSL, backup) dibuat di Phase 5.
