# Panduan admin

Buka `https://alamat-aplikasi/admin`, lalu masuk dengan email dan kata sandi. Saat pertama masuk, Anda diminta mengganti kata sandi sementara. Di HP, buka menu lewat tombol di kanan atas.

## Siapa boleh melakukan apa

| Role | Bisa |
|---|---|
| **Super Admin** | Semuanya, termasuk pengguna, pengaturan, dan log aktivitas |
| **Admin Katalog** | Model motor, katalog PDF, dan data part |
| **Admin Price List** | Harga dan data part |
| **Editor** | Melengkapi data dan menyiapkan draft katalog, tanpa mempublikasikan |
| **Viewer** | Hanya melihat |

## Urutan pengisian pertama kali

1. **Model motor**: tambahkan model dan variannya.
2. **Daftar harga**: impor file harga. Data part ikut terbentuk dari file ini.
3. **Katalog PDF**: unggah katalog, periksa, lalu publikasikan.

Setelah itu, aplikasi mencocokkan sendiri Part Number di halaman katalog dengan data part. Model yang memakai suatu part juga muncul otomatis dari katalog yang terbit.

## Harga setiap bulan

1. Buka **Daftar harga** → **Buat daftar harga**.
2. Isi **Periode** dan **Berlaku mulai**. Bila tanggalnya belum tiba, harga berganti otomatis pada hari itu.
3. Tentukan isi file:
   - **Seluruh part**: file memuat daftar harga lengkap.
   - **Hanya part yang harganya berubah**: part lain tetap memakai harga sebelumnya.
4. Pilih **Pilih Excel atau CSV**. Bila judul kolom tidak dikenali, tunjukkan kolom Part Number dan harga. Pilihan ini diingat untuk file berikutnya.
5. Periksa hasilnya sebelum melanjutkan:
   - Baris **Gagal** tidak akan masuk. **Unduh laporan** berisi alasannya.
   - Baris **Perlu dicek** ikut masuk, jadi baca dulu. Yang paling sering: nol di depan nomor hilang karena Excel menganggapnya angka. Atur kolom itu sebagai Teks di Excel, lalu unggah ulang.
   - Nomor yang muncul dua kali dengan harga berbeda harus dipilih salah satu, dengan **Pakai harga ini**.
6. Lihat **Perbandingan dengan harga sebelumnya**, terutama perubahan yang besar.
7. **Publikasikan harga**. Sebelum tombol ini ditekan, pengunjung masih melihat harga lama.

**Salah harga setelah terbit?** Untuk satu part, ubah langsung di daftarnya. Untuk seluruh daftar, pilih **Batalkan publikasi**; harga sebelumnya langsung berlaku lagi. Riwayat harga tidak pernah dihapus.

## Katalog PDF

1. Buka **Katalog PDF** → **Tambah katalog**, pilih model, isi judul dan tahun.
2. **Unggah PDF**. File besar diproses dulu; Anda boleh meninggalkan halaman ini.
3. Pilih **Pratinjau** dan periksa beberapa halaman, lalu **Publikasikan**.

- **Mengatur daftar.** Pilih tampilan daftar atau grid; jumlah kolom grid bisa diatur dan pilihan Anda diingat di perangkat itu. Saring menurut model, varian, dan status, atau urutkan menurut waktu ditambah, nama, dan jumlah dilihat.
- **Mengubah nama** cukup dari daftar: tekan ikon pensil, ketik, lalu Enter. Esc membatalkan. Alamat katalog di situs tidak ikut berubah.
- **Mengubah banyak katalog sekaligus.** Centang katalognya, lalu pilih **Publikasikan**, **Batalkan publikasi**, atau **Ubah model & varian**. Katalog yang tidak bisa diproses disebutkan beserta alasannya, sedangkan yang lain tetap diproses.
- **Gambar sampul (opsional).** Unggah gambar di halaman katalog itu untuk dipakai sebagai thumbnail, sebaiknya mendatar 16:9. Tanpa gambar, yang tampil adalah halaman pertama PDF. **Hapus gambar** mengembalikannya ke halaman pertama PDF.
- **Periksa awal daftar part.** Halaman petunjuk di depan katalog memuat contoh nomor milik motor lain. Aplikasi mengenali awal daftar part ("KELOMPOK MESIN") dan mengabaikan halaman sebelumnya. Bila angkanya salah, atau tertulis halaman 1 padahal ada halaman petunjuk, pilih **Ubah awal daftar part**.
- **PDF hasil scan** tidak memiliki teks, sehingga nomor di dalamnya tidak bisa dicari. Pilih **Jalankan OCR** di halaman katalog itu. Prosesnya bisa lama, dan hasilnya bisa salah membaca angka.
- **PDF terkunci** ditolak. Mintalah versi tanpa kunci.
- **Edisi baru dari katalog yang sama** diunggah sebagai versi baru, bukan katalog baru. Pengunjung tetap melihat versi lama sampai Anda memakai versi baru itu.

## Data part

Harga tidak diisi di sini, melainkan lewat **Daftar harga**. Di menu ini Anda bisa menambah foto, kategori, kecocokan motor, dan **Digantikan oleh Part Number** bila nomornya sudah berganti. Part yang tidak dijual lagi sebaiknya dinonaktifkan, bukan dihapus.

**Discontinue.** Label ini berasal dari kolom status di file harga, dan ikut berubah saat daftar harga dipublikasikan. Bila file bulan berikutnya tidak memiliki kolom status, label terakhir tetap dipakai. Pilih saringan Status **Discontinue** untuk melihat semuanya, atau **Sembunyikan discontinue** untuk menyisihkannya.

**Nomor pengganti.** Pada part Discontinue, file harga resmi kadang menulis nomor penggantinya di kolom nama. Bila nomor itu terdaftar, pengunjung otomatis diarahkan ke sana. Bila keliru, isi **Digantikan oleh Part Number** pada part itu; isian Anda yang dipakai.

**Part & harga di katalog.** Saat membaca katalog, pengunjung bisa membuka **Part & harga** untuk melihat part di halaman itu beserta HET terbarunya. Tombol yang sama ada di **Pratinjau**, jadi Anda bisa memeriksanya sebelum katalog dipublikasikan. Nomor yang tidak ada di daftar harga tidak tampil.

**Angka di gambar.** Pengunjung bisa mengetuk angka di gambar atau baris daftar part, lalu harganya disorot. Angka dikenali otomatis beberapa saat setelah PDF diproses; jumlahnya tertulis di versi katalog. Bila jumlahnya jauh dari total, buka **Pratinjau**: angka yang bisa diklik diberi latar biru muda. Baris daftarnya tetap bisa diklik walau angkanya tidak dikenali.

**Tahun.** Isi periode katalog (atau tahun model dan varian). Pencarian "pcx 2013" lalu hanya menampilkan katalog dan part untuk tahun itu, pilihan **Model** di Daftar harga menampilkan katalog itu beserta tahunnya, dan halaman part menulis motornya beserta tahunnya, misalnya "PCX 150 (2012–2013)".

**Istilah pencarian.** Nama part resmi berbahasa Inggris, sedangkan pelanggan mengetik "kampas rem" atau "aki". Daftar ini menghubungkan keduanya. Tambahkan istilah yang sering dicari tetapi tidak ditemukan, lalu pilih **Coba** untuk melihat hasilnya. Tulis padanannya persis seperti di nama part, termasuk singkatannya; pisahkan dengan koma.

## Statistik

Lihat **Dicari tetapi tidak ditemukan** secara berkala. Isinya kata yang dicari pelanggan tetapi tidak ada hasilnya, jadi berguna untuk menentukan katalog, harga, atau istilah pencarian yang perlu dilengkapi.

## Untuk Super Admin

**Pengguna.** Buat satu akun untuk setiap orang dan jangan berbagi akun, karena log aktivitas mencatat siapa yang mengubah apa. Kata sandi sementara hanya tampil sekali. Bila seseorang berhenti, nonaktifkan akunnya; ia langsung keluar dari semua perangkat.

**Pengaturan.**

- **Izinkan Google menampilkan aplikasi ini**: nyalakan setelah data asli siap.
- **Mode perbaikan**: pengunjung melihat pesan perbaikan, sedangkan admin yang sudah masuk tetap bisa bekerja.
- **Notifikasi**: dikirim sekitar 10 menit setelah publikasi. Bila keliru, batalkan publikasinya dalam waktu itu.
- **Backup database**: dibuat otomatis pukul 02.00 WIB. Pilih **Buat backup** sebelum perubahan besar. File yang diunduh berisi data akun, jadi jangan dikirim lewat WhatsApp atau email.

## Bila ada masalah

| Masalah | Yang dilakukan |
|---|---|
| Lupa kata sandi | Minta Super Admin memilih **Reset kata sandi** di menu Pengguna |
| "Terlalu banyak percobaan" | Tunggu 15 menit |
| Katalog lama "Sedang diproses" | Lebih dari 30 menit untuk PDF biasa berarti proses di server terhenti; hubungi pengelola server |
| Unggahan ditolak karena terlalu besar | Perkecil PDF, atau minta batasnya dinaikkan |
| Pelanggan melihat harga lama | Mereka mungkin sedang offline; aplikasi menampilkan tanggal data yang tersimpan |
