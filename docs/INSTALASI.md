# Instalasi dan konfigurasi

## Kebutuhan

- Node.js 24 LTS (minimal 22.13)
- MySQL **8.4**. MariaDB tidak didukung karena tidak memiliki parser ngram untuk pencarian.
- `qpdf` dan `poppler-utils`, untuk memproses PDF katalog
- `ocrmypdf` dan `tesseract-ocr-ind`, opsional, agar katalog hasil scan bisa dicari
- Docker, opsional, untuk menjalankan MySQL di komputer pengembang

## Menjalankan di komputer sendiri

```bash
sudo apt-get install qpdf poppler-utils ocrmypdf tesseract-ocr-ind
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
| `UPLOAD_MAX_MB` | Batas ukuran PDF katalog, default 200 |
| `API_RATE_LIMIT` | Permintaan API per menit per alamat IP, default 600 |
| `X_ACCEL` | `true` agar Nginx yang mengirim file PDF. Aktifkan hanya bila lokasi internal `/_storage/` sudah dibuat |
| `VAPID_*` | Sepasang kunci untuk notifikasi, dibuat sekali dengan `npm run vapid`. Kosong berarti tombol notifikasi tidak muncul. Bila kuncinya diganti, langganan lama tidak bisa menerima lagi sampai aplikasinya dibuka ulang di perangkat itu |
| `DB_*` | Koneksi MySQL. Bila database ada di server lain, isi `DB_SSL=true` dan pakai sertifikat yang dipercaya |

## Perintah

| Perintah | Kegunaan |
|---|---|
| `npm run dev` | API, worker, dan web dengan muat ulang otomatis |
| `npm run build`, `npm start` | Build dan jalankan versi production; API juga menyajikan web |
| `npm run start:worker` | Worker production yang memproses PDF. Jalankan tepat satu, di samping `npm start` |
| `npm run db:migrate` | Terapkan migrasi baru dan samakan role. Aman diulang |
| `npm run vapid` | Membuat kunci notifikasi untuk `.env` |
| `npm run lint`, `npm run typecheck` | Pemeriksaan kode |
| `npm test` | Tes API. Membuat ulang database `part_katalog_test` |
| `npm run test:e2e` | Tes browser terhadap hasil build. Jalankan `npm run build` dahulu |

## Aturan pengembangan

- **Migrasi:** jangan mengubah berkas yang sudah dirilis. Tambahkan berkas baru di `apps/api/src/database/migrations/`. MySQL tidak bisa membatalkan perubahan tabel, jadi backup dahulu di production.
- **Role dan permission:** didefinisikan di `packages/shared/src/permissions.ts`, lalu jalankan `npm run db:migrate`.
- **Service worker** hanya aktif pada hasil build, tidak pada `npm run dev`.
- **PDF** yang diunggah diproses worker, bukan API. Bila versi katalog lama berstatus "Sedang diproses", periksa apakah worker berjalan.
- **Pembatasan percobaan login** disimpan di memori, jadi jalankan satu proses API. Bila nanti perlu beberapa proses, penyimpanannya harus dipindah ke tempat bersama.

Setelah domain aktif, daftarkan `https://domain-anda/sitemap.xml` di Google Search Console. Alamat di pratinjau tautan dan sitemap diambil dari `APP_ORIGIN`.

Notifikasi dikirim worker sekitar 10 menit setelah publikasi, dan memerlukan HTTPS serta akses keluar ke layanan push browser (Google, Mozilla, Apple, Microsoft). Di iPhone, aplikasi harus dipasang ke layar utama lebih dulu.

Panduan deployment VPS (Nginx, PM2, SSL, backup) dibuat di Phase 5.
