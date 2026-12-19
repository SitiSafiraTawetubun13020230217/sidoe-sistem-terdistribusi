# SIDOE | Sistem Manajemen Keuangan Pribadi

**SIDOE** adalah aplikasi web untuk membantu pengguna mencatat, mengelola, dan memantau keuangan pribadi dalam satu antarmuka. Aplikasi ini menyediakan penyimpanan lokal di browser serta integrasi opsional dengan Google Sheets untuk menyimpan dan menyinkronkan data melalui Google Sheets API.

**Website:** https://sidoe-sistem-keuangan-pribadi.netlify.app/  
**Repository:** https://github.com/SitiSafiraTawetubun13020230217/sidoe-sistem-terdistribusi

## Fitur Utama

- **Dashboard keuangan:** ringkasan saldo, pemasukan, dan pengeluaran.
- **Transaksi:** pencatatan dan pengelolaan transaksi keuangan.
- **Anggaran:** pengelolaan anggaran pengeluaran.
- **Transaksi rutin:** pencatatan transaksi yang berulang sesuai jadwal ketika aplikasi dibuka.
- **Target tabungan:** pengaturan dan pemantauan target menabung.
- **Laporan:** tampilan informasi keuangan untuk membantu evaluasi.
- **Dompet:** pengelolaan sumber atau tempat penyimpanan dana.
- **Impor dan pencadangan:** impor transaksi dari CSV serta ekspor dan pemulihan cadangan JSON.
- **Google Sheets:** sinkronisasi data melalui Google OAuth dan Google Sheets API setelah pengguna memberikan izin.

## Teknologi

| Teknologi | Penggunaan |
| --- | --- |
| HTML5 | Struktur halaman aplikasi |
| CSS3 | Tampilan dan tata letak |
| JavaScript | Logika dan interaksi aplikasi |
| Browser Local Storage | Penyimpanan data lokal |
| Google Identity Services (OAuth 2.0) | Otorisasi akses Google |
| Google Sheets API | Penyimpanan dan sinkronisasi data spreadsheet |
| Netlify | Hosting website |
| Git & GitHub | Pengelolaan versi dan repository kode |

## Struktur Project

```text
sidoe-sistem-terdistribusi/
├── assets/
│   └── sidoe-mark.png
├── .gitignore
├── GOOGLE_SHEETS_SETUP.md
├── app.js
├── config.js
├── index.html
├── styles.css
└── README.md
```

## Cara Menjalankan Secara Lokal

1. Clone repository:
   ```bash
   git clone https://github.com/SitiSafiraTawetubun13020230217/sidoe-sistem-terdistribusi.git
   ```
2. Buka folder `sidoe-sistem-terdistribusi` di Visual Studio Code.
3. Jalankan `index.html` melalui server lokal, misalnya ekstensi **Live Server** di VS Code.
4. Akses alamat lokal yang diberikan oleh server.

Aplikasi dapat digunakan dengan penyimpanan lokal tanpa menghubungkan Google Sheets. Untuk fitur Google OAuth, gunakan server lokal atau HTTPS, bukan alamat `file://`.

## Integrasi Google Sheets

SIDOE mengakses Google Sheets API langsung dari browser. Integrasi ini **opsional** dan memerlukan konfigurasi Google Cloud:

1. Aktifkan **Google Sheets API** pada project Google Cloud.
2. Konfigurasikan OAuth consent screen dan OAuth Client ID bertipe **Web application**.
3. Tambahkan origin aplikasi yang digunakan ke **Authorized JavaScript origins**, termasuk domain Netlify jika fitur ini digunakan pada website online.
4. Atur `googleClientId` pada `config.js`.
5. Di dalam SIDOE, buka pengaturan **Google Sheets**, kemudian hubungkan spreadsheet dengan akun Google yang memiliki akses.

Panduan lebih lengkap tersedia pada [`GOOGLE_SHEETS_SETUP.md`](GOOGLE_SHEETS_SETUP.md).

> **Keamanan:** Jangan menaruh OAuth Client Secret, password, atau token rahasia dalam repository publik. Penyimpanan lokal browser tidak dienkripsi oleh aplikasi. Sinkronisasi Google Sheets bukan sistem kolaborasi real-time dan dapat memerlukan penanganan konflik perubahan data.

## Deployment

Website SIDOE telah dipublikasikan melalui **Netlify**:

**https://sidoe-sistem-keuangan-pribadi.netlify.app/**

Repository GitHub ini digunakan untuk menyimpan dan mengelola source code. Koneksi deployment otomatis antara GitHub dan Netlify belum dikonfirmasi.

## Konteks Akademik

Project ini didokumentasikan sebagai bagian dari kegiatan perkuliahan **Teknik Informatika**, pada mata kuliah **Sistem Terdistribusi**.

**Anggota kelompok:**

- [Nama anggota 1]
- [Nama anggota 2]
- [Nama anggota 3]

**Program studi / universitas:** [Isi sesuai identitas kelompok]

## Catatan

Aplikasi menggunakan penyimpanan lokal dan menyediakan integrasi opsional dengan layanan Google Sheets. Penggunaan API melalui jaringan tidak dengan sendirinya membuktikan bahwa aplikasi menerapkan seluruh karakteristik arsitektur sistem terdistribusi. Penjelasan arsitektur dan evaluasi sistem dapat ditambahkan sesuai kebutuhan laporan mata kuliah.
