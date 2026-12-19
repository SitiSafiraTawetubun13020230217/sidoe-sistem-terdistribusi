# Menyiapkan Google Sheets untuk SIDOE

SIDOE mengakses Google Sheets API langsung dari browser dengan Google Identity Services. Tidak ada backend atau server aplikasi yang perlu dikelola. Data tetap tersimpan di spreadsheet Google dan salinan kerja lokal ada di penyimpanan browser.

## Konfigurasi Google Cloud

1. Buat atau pilih project di [Google Cloud Console](https://console.cloud.google.com/).
2. Aktifkan **Google Sheets API** untuk project tersebut.
3. Siapkan layar persetujuan OAuth. Untuk pengujian dengan status aplikasi **Testing**, tambahkan akun Google yang akan dipakai sebagai test user.
4. Buat OAuth Client ID dengan tipe **Web application**.
5. Tambahkan origin tempat SIDOE dijalankan ke **Authorized JavaScript origins**. Contoh untuk Live Server VS Code: `http://127.0.0.1:5500` atau `http://localhost:5500`. Nilainya harus sama persis dengan origin di address bar.
6. Jalankan aplikasi melalui server lokal atau HTTPS. `file://` tidak didukung untuk OAuth.
7. Atur Client ID aplikasi satu kali pada `config.js` di properti `googleClientId`. OAuth Client ID adalah pengenal aplikasi publik; jangan menaruh Client Secret di frontend.
8. Di SIDOE, buka **Google Sheets**, masukkan ID/URL spreadsheet yang sudah ada lalu tekan **Simpan & hubungkan**, atau pilih **Buat spreadsheet baru otomatis**. Pengguna kemudian memilih akun Google dan mengizinkan akses.

Pengelola SIDOE mengatur OAuth Client ID satu kali di `config.js`; pengguna tidak perlu memasukkannya atau membuat proyek Google Cloud sendiri. Untuk situs publik, tambahkan origin HTTPS situs (tanpa path) ke Authorized JavaScript origins di Google Cloud. OAuth Client ID adalah pengenal aplikasi publik. SIDOE tidak menggunakan atau menyimpan client secret. Token akses hanya ada di memori selama halaman aktif; setelah memuat ulang halaman, hubungkan kembali untuk memberi izin sesi baru.

## Spreadsheet

Bagikan spreadsheet dengan akun Google yang memberi izin di SIDOE. Aplikasi membuat tab bernama `SIDOE` jika belum ada. Jangan mengubah baris header atau nama kolom tab tersebut; format yang digunakan:

`record_type`, `id`, `title`, `category`, `amount`, `saved`, `date`, `monthly`, `planning_mode`, `target_months`, `wallet_id`, `frequency`, `next_due`, `budget_period`, `opening_balance`

Setiap baris menyimpan transaksi, target, anggaran, transaksi rutin, atau dompet. Target menyimpan metode perhitungan, nominal per bulan, dan target waktu jika menggunakan metode batas waktu. SIDOE tetap dapat membaca format lama dengan delapan atau sepuluh kolom pertama; saat data ditulis, format tab diperbarui ke lima belas kolom.

Saat pertama kali terhubung, SIDOE meminta konfirmasi sebelum mengirim data lokal ke tab kosong atau mengganti data lokal dengan data dari spreadsheet. Perubahan berikutnya disimpan lokal terlebih dahulu lalu disinkronkan ke Google Sheets.

Jika spreadsheet berubah sejak sinkronisasi terakhir, SIDOE mencegah penimpaan otomatis. Gunakan **Ambil data dari Google** untuk memuat perubahan tersebut, atau **Kirim data lokal** untuk secara sadar mengganti isi tab dengan data di browser. Hindari mengedit spreadsheet bersamaan dari beberapa perangkat; SIDOE mendeteksi perubahan sebelum menulis, tetapi tidak menyediakan penggabungan konflik per baris.

## Fitur tambahan dan privasi

Anggaran, dompet, jadwal transaksi rutin, dan target tabungan ikut disimpan pada tab `SIDOE`. Jadwal rutin dicatat ketika aplikasi dibuka setelah tanggal jatuh tempo; SIDOE tidak berjalan sebagai proses latar belakang ketika browser tertutup. Setiap jadwal menghasilkan ID transaksi deterministik agar pembukaan ulang aplikasi tidak menggandakan catatan.

Impor CSV menerima kolom `Tanggal`, `Nama transaksi`, `Tipe`, dan `Jumlah`; kolom `Kategori` dan `Dompet` opsional. Ekspor JSON mencadangkan semua transaksi, target, anggaran, jadwal rutin, dan dompet. Pulihkan cadangan akan mengganti data lokal, jadi buat cadangan terlebih dahulu.

Data lokal browser tidak dienkripsi oleh aplikasi. SIDOE belum memiliki akun pengguna atau kontrol akses server, jadi jangan gunakan perangkat bersama untuk data sensitif. Aplikasi menggunakan Google OAuth untuk memberi akses ke spreadsheet; keamanan akses cloud tetap mengikuti pengaturan akun dan berbagi spreadsheet Google.
