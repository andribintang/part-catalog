# Memasang di server (VPS)

Panduan untuk satu server dengan Nginx, PM2, dan MySQL. Langkahnya sudah dicoba pada server tiruan, kecuali yang membutuhkan domain asli: sertifikat Let's Encrypt dan notifikasi.

## Kebutuhan

- **Ubuntu 26.04 LTS**, 2 vCPU, RAM 4 GB, SSD 80 GB. Versi ini membawa MySQL 8.4 dan Node.js 22 langsung dari paket resminya. Ubuntu 24.04 hanya membawa MySQL 8.0.
- Domain yang sudah diarahkan (A record) ke alamat IP server.
- Tempat penyimpanan lain untuk salinan backup, misalnya Google Drive, Cloudflare R2, atau Backblaze B2.

Contoh di bawah memakai domain `DOMAIN_ANDA`, folder `/srv/part-katalog`, dan pengguna server `pkh`. Perintah dengan `sudo` dijalankan dari akun administrator; perintah lain dari pengguna `pkh`.

## 1. Siapkan server

```bash
sudo apt update && sudo apt upgrade -y
```

```bash
sudo apt install -y nginx mysql-server mysql-client nodejs npm git curl qpdf poppler-utils ocrmypdf tesseract-ocr-ind certbot rclone unattended-upgrades
```

```bash
sudo npm install -g pm2
```

Firewall. Hanya SSH dan web yang terbuka; API dan MySQL hanya mendengarkan di dalam server.

```bash
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable
```

Pengguna khusus aplikasi, tanpa hak administrator:

```bash
sudo adduser --disabled-password --gecos "" pkh && sudo install -d -o pkh -g pkh /srv/part-katalog
```

Masuk SSH sebaiknya memakai kunci, dengan `PasswordAuthentication no`.

## 2. Ambil kode

Bila repo privat, buat kunci khusus server (`sudo -iu pkh ssh-keygen -t ed25519`), lalu tambahkan isi `~/.ssh/id_ed25519.pub` di GitHub: repo → Settings → Deploy keys, tanpa izin tulis.

```bash
sudo -iu pkh git clone git@github.com:andribintang/part-catalog.git /srv/part-katalog
```

## 3. Database

```bash
sudo cp /srv/part-katalog/deploy/mysql.cnf /etc/mysql/mysql.conf.d/part-katalog.cnf && sudo systemctl restart mysql
```

Pengaturan ini **harus** terpasang sebelum tabel dibuat, karena memengaruhi indeks pencarian. Buka `sudo mysql`, lalu jalankan dengan kata sandi panjang dan acak:

```sql
CREATE DATABASE part_katalog;
CREATE USER 'pkh'@'127.0.0.1' IDENTIFIED BY 'KATA_SANDI_DATABASE';
GRANT ALL ON part_katalog.* TO 'pkh'@'127.0.0.1';
```

## 4. Konfigurasi dan pemasangan pertama

Sebagai pengguna `pkh` (`sudo -iu pkh`, lalu `cd /srv/part-katalog`):

```bash
cp .env.example .env && chmod 600 .env && nano .env
```

Yang perlu diubah:

```ini
NODE_ENV=production
APP_ORIGIN=https://DOMAIN_ANDA
TRUST_PROXY=1
X_ACCEL=true
DB_USER=pkh
DB_PASSWORD=KATA_SANDI_DATABASE
```

`VAPID_*` untuk notifikasi diisi setelah `npm ci`, dari hasil `npm run vapid`. Buat sekali saja dan simpan salinannya.

```bash
npm ci
```

```bash
npm run build && npm run db:migrate
```

```bash
npm run admin:create -- --name "Nama Anda" --email anda@domain.com
```

```bash
pm2 start deploy/ecosystem.config.cjs && pm2 save
```

Catat kata sandi sementara yang tampil. Agar aplikasi menyala sendiri setelah server dinyalakan ulang, jalankan dari akun administrator:

```bash
sudo env PATH=$PATH pm2 startup systemd -u pkh --hp /home/pkh
```

Agar log tidak memenuhi disk, sebagai `pkh`:

```bash
pm2 install pm2-logrotate
```

## 5. HTTPS dan Nginx

Sertifikat diambil lewat situs bawaan Nginx, jadi lakukan sebelum menggantinya:

```bash
sudo certbot certonly --webroot -w /var/www/html -d DOMAIN_ANDA --deploy-hook "systemctl reload nginx"
```

```bash
sudo cp /srv/part-katalog/deploy/nginx-proxy.conf /etc/nginx/snippets/part-katalog-proxy.conf
```

```bash
sudo sed 's/DOMAIN_ANDA/katalog.contoh.com/g' /srv/part-katalog/deploy/nginx.conf | sudo tee /etc/nginx/sites-available/part-katalog >/dev/null
```

Ganti `katalog.contoh.com` di perintah itu dengan domain Anda. Lalu:

```bash
sudo rm /etc/nginx/sites-enabled/default && sudo ln -s /etc/nginx/sites-available/part-katalog /etc/nginx/sites-enabled/ && sudo nginx -t && sudo systemctl reload nginx
```

Buka `https://DOMAIN_ANDA/health`; hasilnya harus `{"status":"ok"}`. Sertifikat diperpanjang otomatis; uji dengan `sudo certbot renew --dry-run`.

Bila memakai Cloudflare atau proxy lain di depan Nginx, atur dulu modul `real_ip` Nginx. Tanpa itu semua pengunjung terlihat berasal dari satu alamat, dan pembatasan login ikut mengenai semua orang.

## 6. Backup di luar server

Aplikasi membuat backup database setiap pukul 02.00 WIB **di server yang sama**. Skrip berikut menyalinnya ke tempat lain, bersama PDF dan foto. Backup berisi data akun, jadi pakai tujuan terenkripsi.

Sebagai `pkh`, jalankan `rclone config` dan buat dua *remote*: tempat penyimpanannya (misalnya `pkh-drive`), lalu satu berjenis `crypt` bernama `pkh-aman` yang menunjuk ke `pkh-drive:part-katalog`. **Simpan kata sandi enkripsinya di luar server.** Tanpa itu, backup tidak bisa dibuka.

```bash
BACKUP_TUJUAN=pkh-aman: bash deploy/backup-luar.sh
```

Jadwalkan lewat `crontab -e` sebagai `pkh`. Pukul 20.30 UTC sama dengan 03.30 WIB:

```cron
30 20 * * * BACKUP_TUJUAN=pkh-aman: bash /srv/part-katalog/deploy/backup-luar.sh >> /home/pkh/backup-luar.log 2>&1
```

File yang terhapus di server tidak langsung hilang di tujuan; disimpan dulu 60 hari di folder `dihapus`. Skrip berhenti dengan pesan galat bila tidak ada backup baru dalam 26 jam.

### Memulihkan ke server baru

1. Kerjakan langkah 1 sampai 4 tanpa `admin:create` dan tanpa menyalakan PM2.
2. Ambil salinannya:

   ```bash
   rclone copy pkh-aman:backups storage/backups && rclone copy pkh-aman:catalogs storage/catalogs && rclone copy pkh-aman:images storage/images
   ```

3. Pulihkan database dari file terbaru:

   ```bash
   npm run backup:restore -- storage/backups/NAMA-FILE.sql.gz --ya
   ```

4. Nyalakan PM2 dan kerjakan langkah 5.

Lakukan latihan ini sekali sebelum rilis dan setiap beberapa bulan. Backup yang belum pernah dipulihkan belum tentu bisa dipakai.

## Memasang versi baru

```bash
bash deploy/perbarui.sh
```

Skrip ini membuat backup, mengambil kode terbaru, membangun ulang, menjalankan migrasi, memuat ulang aplikasi, lalu memastikan aplikasi merespons. Ada gangguan beberapa detik; untuk perubahan besar nyalakan dulu mode perbaikan di menu Pengaturan.

**Kembali ke versi sebelumnya.** Kode versi lama ditampilkan skrip di baris terakhir:

```bash
git checkout KODE_VERSI_LAMA && npm ci && npm run build && pm2 reload deploy/ecosystem.config.cjs
```

Bila versi baru sempat mengubah struktur database, pulihkan juga backup `manual-*` yang dibuat skrip tadi, dengan PM2 dimatikan (`pm2 stop all`). Perubahan data setelah backup itu akan hilang. Sebelum memperbarui lagi, jalankan `git checkout main`.

## Memantau

| Yang dilihat | Caranya |
|---|---|
| Aplikasi hidup | Pasang pemantau gratis (misalnya UptimeRobot) ke `https://DOMAIN_ANDA/health` |
| Log | `pm2 logs pkh-api` dan `pm2 logs pkh-worker` |
| Sisa disk | `df -h /srv` |
| Backup | Kartu di menu Ringkasan dan isi `/home/pkh/backup-luar.log` |

| Gejala | Kemungkinan penyebab |
|---|---|
| Katalog terus "Sedang diproses" | `pkh-worker` tidak berjalan |
| Tidak bisa masuk, "Asal permintaan tidak diizinkan" | `APP_ORIGIN` tidak sama persis dengan alamat di browser |
| PDF tidak terbuka, 403 atau 404 dari Nginx | Nginx tidak bisa membaca `storage/catalogs`, atau alamat folder di konfigurasi Nginx salah |
| Unggahan ditolak dengan 413 | Naikkan `client_max_body_size` di Nginx dan `UPLOAD_MAX_MB` bersamaan |

## Hasil pengujian

Diukur pada mesin uji 4 vCPU dengan data rekaan, bukan di VPS. Ulangi di server Anda.

| Ukuran | Target | Hasil |
|---|---|---|
| Konten utama beranda (HP kelas menengah, 4G, simulasi) | ≤ 2,5 detik | ± 1 detik |
| JavaScript awal halaman publik | ≤ 200 KB | 157 KB |
| Pencarian p95, 100 ribu part, 30 permintaan per detik campuran | ≤ 300 ms | 156 ms |
| Halaman pertama PDF, 300 halaman/124 MB, kunjungan pertama | ≤ 3 detik | **3,5 detik**, mengunduh 1 MB |
| JPG siap dibagikan | ≤ 2 detik | 1,2 detik |

## Sebelum diumumkan

- [ ] Izin menampilkan katalog PDF dan merek Honda sudah jelas
- [ ] Satu katalog asli dan satu file harga asli berjalan dari unggah sampai tampil di publik
- [ ] Beberapa harga dicocokkan dengan sumber resminya
- [ ] HP Android kelas bawah: pasang aplikasi, buka PDF besar, perbesar, kirim JPG ke WhatsApp dan baca nomornya, buka katalog tersimpan dalam mode pesawat
- [ ] iPhone: pasang lewat Bagikan → Tambah ke Layar Utama, buka PDF, kirim JPG
- [ ] Tautan part dan katalog dikirim ke WhatsApp, pratinjaunya tampil
- [ ] Notifikasi diterima di HP setelah publikasi
- [ ] Salinan backup di luar server berhasil dipulihkan
- [ ] `sitemap.xml` didaftarkan di Google Search Console, dan izin Google dinyalakan di Pengaturan
