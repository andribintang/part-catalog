# Memasang di server (VPS)

Aplikasi dipasang di VPS yang juga dipakai aplikasi lain, dengan pola yang sama seperti MBM Service: Nginx, MySQL, dan PM2 milik server, lalu deploy otomatis dari GitHub. Skripnya sudah dicoba pada server tiruan Ubuntu 24.04 dengan MySQL 8.0 dan situs lain di sebelahnya. Yang belum bisa dicoba di sana: Certbot dan timer systemd yang sebenarnya.

| | |
|---|---|
| Alamat | `https://app.partcatalog.my.id` |
| Port | 3020, hanya bisa diakses dari dalam server |
| Kode | `/var/www/part-katalog` |
| Data (PDF, foto, backup) | `/var/lib/part-katalog/storage` |
| Database | `part_katalog`, pengguna `pkh` |
| Proses PM2 | `part-katalog-api` dan `part-katalog-worker`, berjalan sebagai pengguna `pkh`, bukan root |
| Node.js | `/opt/part-katalog-node`, terpisah dari milik aplikasi lain |
| Log | `/var/log/part-katalog/` |

**Kebutuhan:** Ubuntu dengan Nginx, PM2, dan **MySQL 8.0 atau lebih baru**, serta sisa disk minimal 5 GB. MariaDB tidak didukung; skrip berhenti sebelum mengubah apa pun bila menemukannya.

## Pemasangan pertama

1. Di Cloudflare, record `app` harus mengarah ke IP VPS dengan mode **DNS only** (awan abu-abu).
2. Masuk ke VPS sebagai root, lalu jalankan:

   ```bash
   git clone -b main https://github.com/andribintang/part-catalog.git /var/www/part-katalog && bash /var/www/part-katalog/deploy/vps-setup.sh
   ```

3. Lihat login awal, masuk ke `/admin`, ganti kata sandinya, lalu hapus filenya:

   ```bash
   cat /root/part-katalog-admin.txt
   ```

Selama situs ini belum terpasang, alamatnya bisa menampilkan aplikasi lain, karena Nginx memakai situs pertamanya untuk domain yang belum dikenal.

Bila `root` MySQL memakai kata sandi, skrip memakai akun pemeliharaan bawaan Ubuntu, atau menanyakan kata sandinya di terminal.

Skrip aman dijalankan ulang bila berhenti di tengah. Kata sandi database dan kunci notifikasi dibuat acak di server dan hanya disimpan di `/var/www/part-katalog/.env`.

**Bila repo dijadikan privat**, server butuh kunci baca: buat dengan `ssh-keygen`, daftarkan bagian publiknya di GitHub (Settings → Deploy keys, tanpa izin tulis), lalu ubah alamat `origin` ke bentuk SSH.

## Proxy Cloudflare

Mode **DNS only** disarankan. Pada paket gratis dan Pro, proxy Cloudflare (awan oranye) menolak unggahan di atas 100 MB, padahal PDF katalog boleh sampai 200 MB.

Bila tetap ingin dinyalakan, lakukan setelah sertifikat terpasang dan pilih SSL/TLS **Full (strict)**. Mode *Flexible* membuat situs berputar tanpa henti. Alamat asli pengunjung sudah diatur di Nginx.

## Memasang versi baru

Setiap commit baru di `main` dipasang otomatis dalam beberapa menit:

1. Versi baru dibangun di folder terpisah. Bila struktur database berubah, backup dibuat dulu.
2. Versi baru dicoba menyala di port cadangan (4020).
3. Bila berhasil, folder ditukar dan aplikasi dinyalakan ulang, dengan jeda sekitar 2 detik.
4. Bila gagal, versi lama tetap berjalan atau dipasang kembali. Commit yang gagal tidak dicoba lagi sampai ada commit berikutnya.

Migrasi database yang sudah dijalankan tidak dibatalkan otomatis. Karena itu setiap migrasi harus tetap cocok dengan versi kode sebelumnya.

| Keperluan | Perintah |
|---|---|
| Lihat hasil deploy | `tail -50 /var/log/part-katalog/deploy.log` |
| Deploy sekarang, atau ulangi yang gagal | `bash /var/www/part-katalog/deploy/update.sh` |
| Matikan deploy otomatis | `systemctl disable --now part-katalog-deploy.timer` |

## Backup di luar server

Aplikasi membuat backup database setiap pukul 02.00 WIB **di server yang sama**. Skrip berikut menyalinnya ke tempat lain, bersama PDF dan foto. Backup berisi data akun, jadi pakai tujuan terenkripsi.

Pasang rclone (`apt install rclone`), jalankan `rclone config`, dan buat dua *remote*: tempat penyimpanannya (misalnya `pkh-drive`), lalu satu berjenis `crypt` bernama `pkh-aman` yang menunjuk ke `pkh-drive:part-katalog`. **Simpan kata sandi enkripsinya di luar server.** Tanpa itu, backup tidak bisa dibuka.

```bash
BACKUP_TUJUAN=pkh-aman: bash /var/www/part-katalog/deploy/backup-luar.sh
```

Jadwalkan lewat `crontab -e`. Bila jam server UTC, pukul 20.30 sama dengan 03.30 WIB:

```cron
30 20 * * * BACKUP_TUJUAN=pkh-aman: bash /var/www/part-katalog/deploy/backup-luar.sh >> /var/log/part-katalog/backup-luar.log 2>&1
```

File yang terhapus di server tidak langsung hilang di tujuan; disimpan dulu 60 hari di folder `dihapus`. Skrip berhenti dengan pesan galat bila tidak ada backup baru dalam 26 jam.

### Memulihkan

Di server baru, kerjakan dulu pemasangan pertama, lalu salin datanya kembali:

```bash
cd /var/lib/part-katalog/storage && for f in backups catalogs images; do rclone copy pkh-aman:$f $f; done && chown -R pkh:pkh .
```

Pulihkan database. **Isi database sekarang akan diganti** dengan isi backup:

```bash
cd /var/www/part-katalog && . deploy/umum.sh && pm2 stop part-katalog-api part-katalog-worker && app_cli restore-backup /var/lib/part-katalog/storage/backups/NAMA-FILE.sql.gz --ya && restart_app
```

Lakukan latihan ini sekali sebelum rilis dan setiap beberapa bulan. Backup yang belum pernah dipulihkan belum tentu bisa dipakai.

## Memantau

| Yang dilihat | Caranya |
|---|---|
| Aplikasi hidup | Pasang pemantau gratis (misalnya UptimeRobot) ke `https://app.partcatalog.my.id/health` |
| Log | `pm2 logs part-katalog-api` dan `pm2 logs part-katalog-worker` |
| Sisa disk | `df -h /var` |
| Backup | Kartu di menu Ringkasan dan `/var/log/part-katalog/backup-luar.log` |

| Gejala | Kemungkinan penyebab |
|---|---|
| Katalog terus "Sedang diproses" | `part-katalog-worker` tidak berjalan |
| Tidak bisa masuk, "Asal permintaan tidak diizinkan" | `APP_ORIGIN` di `.env` tidak sama persis dengan alamat di browser |
| PDF tidak terbuka, 403 dari Nginx | `/var/lib/part-katalog` harus bisa dibuka grup `www-data` |
| Unggahan ditolak dengan 413 | Proxy Cloudflare menyala, atau file melebihi 200 MB |

Setelah mengubah `.env`, jalankan `bash /var/www/part-katalog/deploy/update.sh`.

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
