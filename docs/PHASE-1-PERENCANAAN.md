# PART KATALOG HONDA: Phase 1, Analisis & Perencanaan

Status: **disetujui 29 Desember 2026** beserta seluruh rekomendasi di bagian 14.

Daftar isi: [1 Analisis](#1-analisis-kebutuhan) · [2 Keputusan teknis](#2-keputusan-teknis) · [3 Arsitektur](#3-arsitektur-sistem) · [4 Database](#4-rancangan-database) · [5 Struktur folder](#5-struktur-folder) · [6 API](#6-daftar-api) · [7 Sitemap](#7-sitemap) · [8 User flow](#8-user-flow) · [9 UI/UX](#9-arah-uiux) · [10 Role](#10-role--hak-akses) · [11 Risiko](#11-risiko) · [12 Keamanan & operasional](#12-keamanan-performa-dan-operasional) · [13 Roadmap](#13-roadmap) · [14 Persetujuan](#14-yang-perlu-disetujui)

---

## 1. Analisis kebutuhan

**Audit repo:** kosong, belum ada commit. Tidak ada sistem lama yang harus dijaga.

**Tiga pekerjaan utama pengguna:**

| Pengguna | Pertanyaan yang dibawa | Yang harus cepat |
|---|---|---|
| Mekanik, bengkel | "Nomor part komponen ini berapa?" | Motor → PDF → halaman → salin atau kirim JPG |
| Toko part, dealer | "HET nomor ini berapa sekarang?" | Ketik nomor → harga dan tanggal berlaku |
| Pemilik motor | "Part motor saya apa dan berapa?" | Pilih motor atau ketik nama part |

**Inti sistem ada pada hubungan datanya:** Part Number menghubungkan harga, halaman katalog, dan model motor. Hubungan itu tidak tersedia di file harga, jadi harus dibangun dari teks PDF (bagian 4.4).

**Kebutuhan yang belum terjawab di brief:**

1. Katalog PDF berupa teks atau hasil scan? Ini menentukan apakah salin teks, cari, dan tautan part ke halaman bisa berjalan.
2. File harga bulanan berisi seluruh part atau hanya yang berubah? Ini menentukan arti "part tidak ditemukan di data terbaru".
3. Apakah masyarakat umum perlu login?
4. Apakah ada izin memakai logo Honda dan menyebarkan PDF katalog?

Rekomendasi untuk keempatnya ada di [bagian 14](#14-yang-perlu-disetujui).

---

## 2. Keputusan teknis

Usulan stack Anda sudah tepat dan dipertahankan. Bagian yang saya ubah atau pertajam:

| # | Topik | Rekomendasi | Alternatif | Alasan |
|---|---|---|---|---|
| K1 | Bahasa | **TypeScript** di frontend dan backend | JavaScript | Bentuk data harga dan part dipakai di kedua sisi; salah tipe ketahuan sebelum rilis |
| K2 | SEO | **React + Vite; Express menyisipkan meta, JSON-LD, dan isi ringkas ke HTML** | Next.js (SSR penuh) | Pratinjau link WhatsApp tidak menjalankan JavaScript, jadi SPA murni akan tampil kosong. Penyisipan server cukup tanpa mengganti framework |
| K3 | Pencarian | **MySQL FULLTEXT ngram + penilaian ulang kemiripan di Node** | Meilisearch | Tanpa layanan tambahan di VPS. Dibungkus satu `SearchService`, jadi bisa diganti bila datanya membesar |
| K4 | Login admin | **Session di cookie httpOnly, tersimpan di MySQL** | JWT | Akses admin bisa dicabut seketika; token tidak terbaca JavaScript |
| K5 | Halaman → JPG | **Dibuat di perangkat pengguna** | Dibuat di server | Halaman sudah dimuat; bisa offline; server tidak terbebani |
| K6 | Proses PDF dan impor | **Worker terpisah + tabel antrean `jobs`** | Redis + BullMQ | PDF besar tidak memperlambat situs, tanpa menambah Redis |
| K7 | Baca Excel | **`read-excel-file`** | `xlsx`, `exceljs` | Lihat catatan di bawah |
| K8 | Database | **MySQL 8.4 LTS, bukan MariaDB** | – | MariaDB tidak punya parser ngram yang dipakai K3. Banyak panel VPS memasang MariaDB secara default |

**Catatan K7:** `npm audit` pada 29-12-2026 menunjukkan `xlsx` 0.18.5 punya dua celah *high* tanpa perbaikan di npm, dan `exceljs` 4.4.0 membawa celah *high* dari dependensinya. `read-excel-file` 9.3.33 bersih. Karena file ini diunggah lewat web, risikonya nyata.

**Catatan ORM:** Sequelize 6 dipakai. Saat ini ia membawa peringatan *moderate* dari `uuid` (fungsi v3/v5/v6 dengan parameter `buf`); akan diatasi dengan `overrides` dan diuji di Phase 2. Query pencarian dan laporan memakai SQL berparameter langsung.

**Versi acuan:** Node 24 LTS, React 19, Vite 8, Tailwind 4, pdfjs-dist 6, Express 5, Zod 4, React Router 8, TanStack Query 5, vite-plugin-pwa 2. Kecocokan antarversi diuji di awal Phase 2, lalu dikunci lewat lockfile.

---

## 3. Arsitektur sistem

```mermaid
flowchart TB
  U["Browser / PWA<br/>React + Service Worker + PDF.js"]
  N["Nginx<br/>HTTPS, kompresi, file statis"]
  A["API Express (PM2)<br/>REST, RBAC, HTML ber-meta SEO"]
  W["Worker (PM2)<br/>proses PDF, impor harga, jadwal"]
  D[("MySQL 8.4")]
  S[("Storage di luar webroot<br/>PDF, gambar")]
  B[("Backup di lokasi lain")]
  U --> N --> A
  A --> D
  A -- "cek izin, lalu X-Accel-Redirect" --> N
  N -- "PDF per potongan (HTTP Range)" --> S
  W -- "ambil antrean jobs" --> D
  W --> S
  D -. "harian" .-> B
  S -. "harian" .-> B
```

- **Satu domain, satu aplikasi.** `/` publik, `/admin` dashboard, `/api/v1` API. Kode admin dimuat terpisah sehingga pengunjung publik tidak mengunduhnya. Domain diatur lewat konfigurasi, termasuk bila nanti admin dipindah ke subdomain.
- **PDF tidak pernah punya URL langsung ke disk.** Express memeriksa status publikasi, lalu Nginx mengirim filenya. Katalog draft tidak bisa ditebak alamatnya.
- **Storage lewat satu antarmuka** (`StorageService`), awalnya disk lokal, bisa pindah ke S3/R2.

### 3.1 Alur upload PDF

1. Admin mengunggah; server memeriksa ukuran, isi awal file (`%PDF`), dan membuka strukturnya. File terkunci atau rusak ditolak dengan alasan jelas.
2. Worker mengoptimalkan file untuk pembacaan per potongan (disusun ulang dengan `qpdf`).
3. Worker membuat thumbnail WebP setiap halaman.
4. Worker mengambil teks setiap halaman. Bila tidak ada teks, katalog ditandai **hasil scan** dan bisa diproses OCR (`ocrmypdf`).
5. Worker mencocokkan teks dengan Part Number yang **sudah ada** di database. Tidak ada nomor yang dikarang; nomor tak dikenal masuk daftar tinjauan admin.
6. Admin melihat pratinjau, lalu mempublikasikan.

### 3.2 PDF Viewer

- PDF dibaca per potongan (Range), tidak diunduh utuh. Hanya halaman yang terlihat dan tetangganya yang digambar; kanvas lama dilepas dari memori.
- Pinch-zoom memperbesar gambar yang ada secara instan, lalu menggambar ulang tajam ketika jari dilepas.
- Thumbnail diambil dari server, jadi HP tidak perlu menggambar ratusan halaman.
- Cari dalam PDF memakai teks per halaman dari server; saat offline memakai PDF.js.

### 3.3 Halaman → JPG

1. Tombol Bagikan membuka panel dan **langsung** membuat JPG, dari render terpisah, bukan tangkapan layar sesuai zoom.
2. Sisi terpanjang sekitar 2.400 px, turun otomatis bila memori perangkat kurang.
3. Setelah siap, tombol "Kirim" aktif dan memanggil Web Share. Urutan ini penting: browser hanya mengizinkan Web Share sesaat setelah sentuhan, jadi render lambat sesudah sentuhan akan menggagalkannya.
4. Tanpa dukungan berbagi file: tombol Download JPG dan Salin Link.

**Usulan tambahan: pilih area.** WhatsApp mengecilkan foto yang dikirim, sehingga tabel satu halaman penuh bisa tetap sulit dibaca. Memotong area gambar atau tabel yang dibutuhkan menghasilkan teks lebih besar.

### 3.4 Cache dan data terbaru

| Data | Strategi | Akibat |
|---|---|---|
| JS, CSS, ikon | Precache dengan nama ber-hash | Buka cepat, bisa offline |
| `index.html` | Selalu cek server | Versi baru langsung terdeteksi |
| Harga, hasil pencarian | Jaringan dulu, cache hanya saat gagal | Saat offline tampil label "Data tersimpan per {tanggal}" |
| Data katalog, model | Jaringan dulu, cache cadangan | Perubahan admin segera terlihat |
| PDF, thumbnail | URL memuat ID versi, isinya tidak pernah berubah | Ganti PDF = URL baru; file lama mustahil tampil sebagai versi baru |
| `/api/v1/admin` | Tidak pernah dicache | Data admin tidak tertinggal di perangkat |

- **PDF offline:** potongan Range tidak bisa disimpan langsung oleh Cache Storage. Katalog yang dibuka dan berukuran kecil (usul ≤ 15 MB) disimpan utuh di latar belakang saat bukan mode hemat data; yang besar lewat tombol "Simpan offline". Yang paling lama tidak dibuka dihapus lebih dulu.
- **Update aplikasi:** otomatis pada perpindahan halaman berikutnya, tidak memuat ulang saat pengguna sedang membaca katalog.

---

## 4. Rancangan database

Semua tabel memiliki primary key, `created_at`, dan `updated_at` (tabel log hanya `created_at`). Charset `utf8mb4`. Harga disimpan sebagai bilangan bulat Rupiah. Waktu disimpan UTC; tanggal berlaku harga dihitung menurut WIB.

### 4.1 ERD inti

```mermaid
erDiagram
  roles ||--o{ users : memiliki
  roles ||--o{ role_permissions : diberi
  permissions ||--o{ role_permissions : bagian
  motorcycle_categories ||--o{ motorcycle_models : mengelompokkan
  motorcycle_models ||--o{ motorcycle_variants : punya
  motorcycle_models ||--o{ catalogs : punya
  catalogs ||--o{ catalog_variants : mencakup
  motorcycle_variants ||--o{ catalog_variants : dicakup
  catalogs ||--o{ catalog_versions : punya
  catalog_versions ||--o{ catalog_pages : berisi
  catalog_pages ||--o{ catalog_part_refs : memuat
  spare_parts ||--o{ catalog_part_refs : dirujuk
  spare_part_categories ||--o{ spare_parts : mengelompokkan
  spare_parts ||--o{ spare_part_compatibilities : cocok
  motorcycle_variants ||--o{ spare_part_compatibilities : memakai
  price_lists ||--o{ price_list_items : berisi
  spare_parts ||--o{ price_list_items : dihargai
  spare_parts ||--o{ price_history : riwayat
  price_lists ||--o{ price_history : sumber
  price_lists ||--o{ import_batches : diimpor
  import_batches ||--o{ import_rows : berisi
  users ||--o{ user_favorites : menyimpan
  catalogs ||--o{ user_favorites : disimpan
  users ||--o{ activity_logs : melakukan
```

### 4.2 Tabel yang Anda minta (18)

| Tabel | Kolom utama | Index dan aturan |
|---|---|---|
| `users` | role_id, name, email, password_hash, is_active, last_login_at | UK email |
| `roles` | code, name, is_system | UK code |
| `permissions` | code, description | UK code |
| `motorcycle_categories` | name, slug, sort_order, is_active | UK slug |
| `motorcycle_models` | category_id, name, slug, model_code, engine_cc (NULL untuk EV), year_start, year_end, photo_path, is_active | UK slug; (category_id, is_active, name) |
| `motorcycle_variants` | model_id, name, variant_code, year_start, year_end, is_active | UK (model_id, name, year_start) |
| `catalogs` | model_id, title, slug, period_start, period_end, current_version_id, status (draft/published/archived), allow_download, published_at | UK slug; (status, published_at) |
| `catalog_versions` | catalog_id, version_label, public_id, file_path, file_size, sha256, page_count, text_status (native/ocr/none), process_status, uploaded_by | UK public_id; UK (catalog_id, version_label) |
| `spare_parts` | part_number, part_number_norm, name, category_id, image_path, superseded_by_id, is_active, current_het, current_het_from, current_price_list_id | UK part_number_norm; FULLTEXT ngram (name); (is_active, name), (is_active, current_het), (category_id, name) |
| `spare_part_categories` | name, slug, sort_order | UK slug |
| `spare_part_compatibilities` | spare_part_id, variant_id, source (catalog/manual/import), note | UK (spare_part_id, variant_id); (variant_id) |
| `price_lists` | name, period (YYYY-MM), effective_from, scope (full/partial), status (draft/published/unpublished), published_at, published_by | (status, effective_from) |
| `price_list_items` | price_list_id, spare_part_id, het, name_snapshot | UK (price_list_id, spare_part_id) |
| `price_history` | spare_part_id, price_list_id, old_het, new_het, diff_amount, diff_percent, effective_from, action (publish/unpublish/correction), actor_id | (spare_part_id, effective_from); hanya tambah, tidak pernah diubah |
| `user_favorites` | user_id, catalog_id | UK (user_id, catalog_id) |
| `search_logs` | query_norm, result_count, source, tanpa IP mentah | (created_at), (query_norm) |
| `activity_logs` | user_id, action, entity_type, entity_id, before_json, after_json, ip | (entity_type, entity_id), (user_id, created_at) |
| `system_settings` | key, value_json, is_public, updated_by | UK key |

### 4.3 Tabel tambahan yang diperlukan (10)

| Tabel | Kegunaan |
|---|---|
| `role_permissions` | Relasi banyak-ke-banyak role dan permission |
| `sessions` | Session login; cabut akses seketika |
| `catalog_variants` | Satu PDF bisa berlaku untuk beberapa varian |
| `catalog_pages` | Teks dan thumbnail per halaman, untuk cari di PDF |
| `catalog_part_refs` | Part X muncul di halaman Y; sumber "referensi katalog dan halaman asal" |
| `import_batches`, `import_rows` | Penampungan pratinjau impor sebelum masuk data resmi, juga laporan berhasil/gagal |
| `jobs` | Antrean worker |
| `analytics_daily` | Jumlah buka per katalog per hari, tanpa menyimpan data pribadi |
| `push_subscriptions` | Notifikasi (Phase 4) |

### 4.4 Aturan data penting

**Part Number.** Disimpan dua bentuk: seperti tertulis dan versi normal (huruf besar, tanpa spasi atau tanda hubung). Pencarian dan pencocokan memakai versi normal, sehingga menulis dengan atau tanpa tanda hubung menghasilkan part yang sama.

**Harga aktif.** Sumber kebenaran adalah `price_list_items` dari daftar yang *published* dengan `effective_from` ≤ hari ini, yang terbaru per part. `spare_parts.current_het` hanyalah salinan untuk sorting cepat, dihitung ulang dalam transaksi saat publish/unpublish dan oleh worker setiap pergantian hari WIB serta saat worker menyala.

**Unpublish** mengembalikan harga ke daftar sebelumnya tanpa menghapus apa pun; kejadiannya tetap tercatat di riwayat.

**Kompatibilitas.** Part yang nomornya ditemukan di sebuah katalog diusulkan cocok dengan varian katalog itu, lalu disetujui admin (bisa massal). Bila satu PDF mencakup beberapa varian, usulan perlu dicek karena sebagian part bisa khusus satu varian.

> **Perubahan saat Phase 3e, disetujui pemilik 30 Desember 2026:** model yang memakai part diambil langsung dari katalog terbit yang memuat nomornya, tanpa persetujuan admin. Kecocokan per varian tetap diisi manual di halaman part.

**Penghapusan.** Data yang sudah punya relasi atau riwayat dinonaktifkan atau diarsipkan, bukan dihapus fisik.

**Pencarian ngram.** Daftar stopword bawaan MySQL membuang potongan yang mengandung huruf seperti "a" dan "i". `innodb_ft_enable_stopword` harus OFF saat index dibuat; tanpa itu banyak nama part tidak akan ditemukan. Akan dijaga dengan tes otomatis.

---

## 5. Struktur folder

```text
part-catalog/
├── package.json                 # npm workspaces
├── apps/
│   ├── web/                     # React + Vite
│   │   ├── public/              # ikon, offline.html
│   │   └── src/
│   │       ├── app/             # router, provider, layout publik & admin
│   │       ├── components/ui/   # design system: Button, Input, Card, Table, Sheet...
│   │       ├── features/
│   │       │   ├── home/  motorcycles/  search/  prices/  favorites/
│   │       │   ├── pdf-viewer/  # render, zoom, thumbnail, cari, bagikan JPG
│   │       │   └── admin/       # overview, models, catalogs, prices, users, settings
│   │       ├── lib/             # api client, format Rupiah/tanggal, storage lokal
│   │       └── sw.ts            # service worker
│   └── api/                     # Express
│       └── src/
│           ├── server.ts        # proses web
│           ├── worker.ts        # proses latar belakang
│           ├── config/          # env tervalidasi
│           ├── middleware/      # auth, permission, rate limit, error
│           ├── modules/         # tiap modul: routes, controller, service, schema
│           │   ├── auth/  users/  motorcycles/  catalogs/  parts/
│           │   └── prices/  search/  analytics/  settings/  seo/
│           ├── services/        # storage, pdf, jobs, audit log
│           └── database/        # models, migrations, seeders (role & kategori saja)
├── packages/shared/             # skema Zod + tipe untuk web dan api
├── deploy/                      # nginx, pm2, skrip backup & restore
├── docs/                        # perencanaan, instalasi, panduan admin
├── tests/e2e/                   # Playwright, data dummy khusus tes
└── storage/                     # tidak masuk git
    ├── catalogs/{catalogId}/{versionId}/   # source.pdf, thumbs/
    ├── images/                  # foto motor & part (WebP beberapa ukuran)
    └── imports/                 # file harga asli sebagai arsip
```

---

## 6. Daftar API

Prefix `/api/v1`. Semua daftar memakai `page`, `limit` (maks. 100), dan `sort`. Input divalidasi Zod.
Sukses: `{ data, meta? }`. Gagal: `{ error: { code, message, fields? } }`.

### Publik

| Method | Endpoint | Fungsi |
|---|---|---|
| GET | `/config` | Nama, logo, versi, tanggal update, status maintenance |
| GET | `/home` | Data beranda dalam satu permintaan |
| GET | `/categories` | Kategori motor |
| GET | `/models` | Filter `category`, `q`, `year` |
| GET | `/models/:slug` | Detail, varian, katalog |
| GET | `/catalogs`, `/catalogs/:slug` | Daftar (terbaru) dan detail katalog |
| GET | `/catalogs/:slug/pages` | Thumbnail dan metadata halaman |
| GET | `/catalogs/:slug/search?q=` | Cari teks di dalam katalog |
| GET | `/files/catalogs/:publicId.pdf` | Isi PDF, mendukung Range |
| GET | `/search?q=&type=` | Pencarian global |
| GET | `/search/suggest?q=` | Saran saat mengetik |
| GET | `/parts/:partNumber` | Detail part, harga, model, halaman katalog |
| GET | `/prices` | Filter `q`, `category`, `period`; sort nama atau harga |
| GET | `/prices/periods` | Periode yang tersedia |
| GET | `/prices/export` | Unduh CSV; 403 bila tidak diizinkan admin |
| POST | `/events` | Catat buka katalog (rate limited) |
| POST, DELETE | `/push/subscriptions` | Notifikasi |

### Autentikasi dan favorit

| Method | Endpoint | Fungsi |
|---|---|---|
| POST | `/auth/login`, `/auth/logout` | Masuk, keluar |
| GET | `/auth/me` | Profil dan permission |
| POST | `/auth/change-password` | Ganti kata sandi; mencabut session lain |
| GET, PUT, DELETE | `/me/favorites[/:catalogId]` | Favorit tersinkron untuk pengguna yang login |

### Admin (`/admin/...`, wajib login dan permission)

| Method | Endpoint | Permission |
|---|---|---|
| GET | `/overview` | `dashboard.view` |
| GET | `/analytics` | `analytics.view` |
| GET, POST, PATCH, DELETE | `/categories`, `/models`, `/variants` | `models.*` |
| POST | `/models/:id/photo` | `models.update` |
| GET, POST, PATCH, DELETE | `/catalogs` | `catalogs.*` |
| POST | `/catalogs/:id/versions` | `catalogs.update` (unggah/ganti PDF) |
| GET | `/catalogs/:id/versions/:vid/preview` | `catalogs.view` |
| POST | `/catalogs/:id/publish`, `/unpublish` | `catalogs.publish` |
| GET, POST | `/catalogs/:id/part-matches` | `parts.update` (tinjau hasil pencocokan) |
| GET, POST, PATCH, DELETE | `/parts`, `/part-categories` | `parts.*` |
| PUT | `/parts/:id/compatibilities` | `parts.update` |
| GET | `/parts/:id/price-history` | `prices.view` |
| GET, POST, PATCH | `/price-lists`, `/price-lists/:id/items` | `prices.*` |
| POST | `/price-lists/:id/imports` | `prices.import` |
| GET | `/imports/:id` | `prices.view` (status dan ringkasan) |
| PATCH | `/imports/:id/mapping` | `prices.import` (pemetaan kolom) |
| GET | `/imports/:id/rows?status=` | `prices.view` (pratinjau per baris) |
| POST | `/imports/:id/commit` | `prices.import` |
| GET | `/imports/:id/report` | `prices.view` (unduh laporan CSV) |
| GET | `/price-lists/:id/comparison` | `prices.view` |
| POST | `/price-lists/:id/publish`, `/unpublish` | `prices.publish` |
| GET, POST, PATCH | `/users`, `/roles` | `users.manage` |
| GET | `/activity-logs` | `logs.view` |
| GET, PATCH | `/settings` | `settings.manage` |
| GET, POST | `/backups` | `settings.manage` |

Selain API: `/sitemap.xml`, `/robots.txt`, `/manifest.webmanifest`, dan `/health`.

---

## 7. Sitemap

```text
PUBLIK
/                               Beranda
/katalog                        Semua kategori & model
/katalog/:kategori              Model per kategori
/motor/:model                   Detail model, varian, daftar katalog
/baca/:katalog?hal=12           PDF Viewer (link langsung ke halaman)
/cari?q=                        Hasil pencarian global
/part/:partNumber               Detail part
/harga                          Price List HET
/tersimpan                      Favorit, terakhir dilihat, tersimpan offline
/tentang                        Informasi, sumber data, disclaimer
/offline, /404, /maintenance

ADMIN
/admin/login
/admin                          Overview
/admin/motor                    Model, varian, kategori
/admin/katalog, /admin/katalog/:id
/admin/part, /admin/part/:id    Part, kompatibilitas, riwayat harga
/admin/harga, /admin/harga/:id  Daftar harga, impor, perbandingan
/admin/pengguna                 Pengguna & role
/admin/statistik
/admin/aktivitas
/admin/pengaturan
```

---

## 8. User flow

### 8.1 Mekanik mencari part lewat katalog

```mermaid
flowchart LR
  A[Beranda] --> B[Kategori] --> C[Model] --> D{Lebih dari<br/>satu varian?}
  D -- Ya --> E[Pilih varian] --> F[Detail katalog]
  D -- Tidak --> F
  F --> G[PDF Viewer] --> H[Salin teks]
  G --> I[Bagikan JPG]
  G --> J[Detail part & HET]
```

### 8.2 Mencari harga

```mermaid
flowchart LR
  A[Kolom cari di semua halaman] --> B{Ada hasil?}
  B -- Ya --> C[Kartu part: nomor, nama, HET, tanggal]
  C --> D[Detail part] --> E[Buka halaman katalog]
  B -- Mirip --> F[Mungkin maksud Anda...] --> C
  B -- Tidak --> G[Saran pencarian & jelajah katalog]
```

### 8.3 Admin memperbarui harga bulanan

```mermaid
flowchart TB
  A[Buat daftar: periode, tanggal berlaku, lengkap/sebagian] --> B[Unggah XLSX/CSV]
  B --> C[Petakan kolom, tersimpan untuk bulan berikutnya]
  C --> D[Validasi per baris]
  D --> E{Ada baris gagal?}
  E -- Ya --> F[Perbaiki, atau lewati baris gagal] --> D
  E -- Tidak --> G[Perbandingan: naik, turun, tetap, baru, tidak ditemukan]
  G --> H[Impor ke draft]
  H --> I[Publish dengan konfirmasi]
  I --> J{Tanggal berlaku}
  J -- Hari ini --> K[Harga publik berubah]
  J -- Mendatang --> L[Terjadwal, berubah otomatis]
```

Pemeriksaan impor:

- Part Number yang terlanjur diubah Excel menjadi angka, kehilangan nol di depan, atau menjadi notasi ilmiah ditandai.
- Format harga seperti `Rp 12.500`, `12,500`, dan `12500` dibaca benar; nilai kosong, nol, negatif, atau pecahan ditolak.
- Nomor duplikat berharga sama digabung dengan peringatan. Bila harganya berbeda, admin harus memilih.
- Perubahan di atas ambang (usul 30%, bisa diatur) disorot agar salah ketik tidak lolos.

---

## 9. Arah UI/UX

- **Warna:** putih dominan; merah hanya untuk tindakan utama, penanda aktif, dan merek. Status galat memakai ikon dan teks agar tidak tertukar dengan merah merek. Teks abu gelap dengan kontras minimal WCAG AA.
- **Mobile:** navigasi bawah berisi Beranda, Katalog, Cari, Harga, Tersimpan. Daftar harga berupa kartu, bukan tabel yang dikecilkan. Area sentuh minimal 44 px.
- **Desktop:** navigasi atas dengan pencarian selalu terlihat; daftar harga berupa tabel.
- **Viewer:** layar penuh; kontrol di bawah dalam jangkauan jempol dan bisa disembunyikan dengan ketukan. Desktop memakai panel thumbnail di kiri.
- **Admin:** sidebar, halaman kerja penuh untuk impor dan katalog; modal hanya untuk konfirmasi dan edit kecil.
- **Part Number** tampil dengan huruf monospace dan tombol salin di mana pun muncul.
- Setiap halaman memiliki keadaan memuat, kosong, galat, dan offline.

---

## 10. Role & hak akses

| Kemampuan | Super Admin | Admin Katalog | Admin Price List | Editor | Viewer |
|---|:-:|:-:|:-:|:-:|:-:|
| Lihat dashboard & data | ✓ | ✓ | ✓ | ✓ | ✓ |
| Kelola model & varian | ✓ | ✓ | – | ubah saja | – |
| Unggah & ubah katalog | ✓ | ✓ | – | draft saja | – |
| Publish & hapus katalog | ✓ | ✓ | – | – | – |
| Kelola data part & kecocokan | ✓ | ✓ | ✓ | ✓ | – |
| Impor & ubah harga | ✓ | – | ✓ | – | – |
| Publish harga | ✓ | – | ✓ | – | – |
| Pengguna, pengaturan, backup | ✓ | – | – | – | – |
| Log aktivitas | ✓ | – | – | – | – |

Server selalu memeriksa permission; menyembunyikan menu hanya untuk kenyamanan. Super Admin aktif terakhir tidak bisa dinonaktifkan.

---

## 11. Risiko

| # | Risiko | Tingkat | Dampak | Penanganan |
|---|---|---|---|---|
| R1 | Hak cipta PDF katalog dan merek/logo Honda | **Kritis** | Permintaan penurunan konten atau tuntutan | Pastikan izin sebelum rilis publik; logo netral sampai izin ada; disclaimer; opsi matikan download per katalog |
| R2 | PDF hasil scan tanpa teks | **Tinggi** | Salin, cari, dan pencocokan part tidak berjalan | Deteksi otomatis + OCR. OCR bisa salah baca nomor (0/O, 1/I, 8/B), jadi hanya kecocokan persis yang ditautkan |
| R3 | PDF besar di HP memori kecil | **Tinggi** | Lambat atau aplikasi tertutup | Range, render halaman terlihat saja, batas ukuran kanvas, uji di HP Android kelas bawah |
| R4 | Harga salah terpublikasi | **Tinggi** | Pengguna memakai harga keliru | Pratinjau, sorotan perubahan besar, publish terpisah dari impor, unpublish mengembalikan harga lama |
| R5 | Web Share gagal atau berbeda antarbrowser | Sedang | JPG tidak terkirim | JPG siap sebelum tombol disentuh; fallback unduh |
| R6 | JPG tidak terbaca setelah dikompres WhatsApp | Sedang | Part Number buram | Resolusi tinggi dan fitur pilih area |
| R7 | Urutan teks PDF berantakan saat disalin | Sedang | Hasil salin kacau | Tombol salin nomor dari daftar part di halaman itu |
| R8 | Cache menampilkan data lama | Sedang | Harga atau katalog usang | Strategi di bagian 3.4 dan tes otomatis |
| R9 | Pengikisan data oleh bot | Sedang | Beban server, data disalin | Rate limit dan cache. Data publik tidak bisa sepenuhnya dicegah disalin |
| R10 | iPhone: dukungan PWA lebih terbatas | Rendah | Pemasangan manual, penyimpanan bisa dihapus sistem | Panduan pasang khusus iOS; fitur inti tetap jalan di browser |

R2 dan R3 baru bisa dipastikan dengan **file asli**. Karena itu uji viewer dengan 2–3 PDF asli dijadwalkan di akhir Phase 2, sebelum modul viewer dibangun penuh.

---

## 12. Keamanan, performa, dan operasional

**Keamanan:** kata sandi Argon2id; cookie httpOnly, Secure, SameSite; pemeriksaan Origin untuk CSRF; pembatasan percobaan login per akun dan IP; Helmet dan CSP; query berparameter; file diperiksa dari isinya dan diberi nama acak; ekspor CSV aman dari formula injection; log aktivitas tidak memuat kata sandi. Verifikasi dua langkah untuk Super Admin disarankan sebagai opsi.

**Target performa** (diukur di Phase 5, HP kelas menengah, 4G):

| Ukuran | Target |
|---|---|
| Konten utama beranda tampil (LCP) | ≤ 2,5 detik |
| JavaScript awal halaman publik | ≤ 200 KB gzip, PDF.js dimuat hanya saat viewer dibuka |
| Respons API pencarian (p95, 100 ribu part) | ≤ 300 ms |
| Halaman pertama PDF tampil | ≤ 3 detik |
| JPG siap dibagikan | ≤ 2 detik |

**VPS awal yang disarankan** (perkiraan, disesuaikan dengan ukuran PDF): 2 vCPU, RAM 4 GB, SSD 80 GB, Ubuntu LTS. OCR adalah proses terberat dan dijalankan satu per satu.

**Backup:** dump database dan salinan storage harian ke lokasi di luar VPS, simpan 7 harian dan 4 mingguan, dengan uji pemulihan sebelum rilis.

**Pemeriksaan otomatis:** GitHub Actions menjalankan lint, typecheck, tes, dan build pada setiap pull request.

---

## 13. Roadmap

Setiap phase ditutup dengan tes, laporan, dan persetujuan Anda.

| Phase | Isi | Selesai bila |
|---|---|---|
| **1 Planning** | Dokumen ini | Bagian 14 disetujui |
| **2 Foundation** | 2a Monorepo, CI, database & migration<br>2b Login, RBAC, log aktivitas<br>2c Design system, layout publik & admin<br>2d Dasar PWA<br>2e Uji teknis viewer dengan PDF asli | Bisa login sesuai role; aplikasi bisa dipasang di Android; hasil uji PDF dilaporkan |
| **3 Core** | 3a Master model motor<br>3b Manajemen katalog & worker PDF<br>3c PDF Viewer<br>3d Data part & Price List, impor, perbandingan<br>3e Pencarian global & pencocokan part–halaman | Satu katalog asli dan satu file harga asli berjalan dari unggah sampai tampil publik |
| **4 Advanced** | 4a Bagikan JPG<br>4b Favorit, terakhir dilihat, riwayat cari<br>4c Offline penuh<br>4d SEO<br>4e Analytics & notifikasi<br>4f Pengaturan sistem, maintenance, backup | Semua menu berfungsi; pratinjau link tampil di WhatsApp |
| **5 Testing & rilis** | E2E, perangkat Android asli, keamanan, beban, uji pemulihan backup, deployment, panduan admin | Target bagian 12 tercapai; aplikasi aktif di domain Anda |

Data part dan harga (3d) didahulukan dari pencarian (3e) karena pencarian dan pencocokan katalog bergantung padanya.

---

## 14. Yang perlu disetujui

### A. Keputusan teknis
Setujui K1–K8 di [bagian 2](#2-keputusan-teknis), atau sebutkan nomor yang ingin diubah.

### B. Keputusan bisnis

| # | Pertanyaan | Rekomendasi saya |
|---|---|---|
| B1 | Apakah pengunjung umum perlu login? | **Tidak.** Semua fitur publik terbuka; favorit disimpan di perangkat. Tabel `user_favorites` dipakai pengguna yang login, dan pendaftaran publik bisa ditambah nanti |
| B2 | Part yang tidak ada di file harga terbaru diapakan? | **Tetap tampil** dengan harga terakhir dan label periodenya. Admin bisa menonaktifkan massal; sistem tidak menonaktifkan sendiri |
| B3 | Izin PDF dan logo Honda? | Mulai dengan **logo netral**; PDF tidak dirilis publik sebelum izin jelas |

### C. Bahan yang diperlukan

| Bahan | Paling lambat |
|---|---|
| 2–3 PDF katalog asli, termasuk yang terbesar dan yang hasil scan bila ada | Uji 2e |
| 1–2 file harga asli (`.xlsx`/`.csv`), sebaiknya dua bulan berurutan | Awal 3d |
| Akses VPS dan domain, serta info aplikasi lain di VPS yang sama | Phase 5 |

**Repo ini saat ini publik.** PDF katalog, file harga, dan kredensial tidak boleh dimasukkan ke dalamnya. Disarankan mengubah repo menjadi privat sebelum Phase 2.
