# Tahap 2 — PWA (tampilan, offline, input cepat)

Semua file di folder `pwa/` di-upload apa adanya ke GitHub Pages (panduan di tahap 5).

| File | Isi |
|---|---|
| `index.html` | Kerangka halaman, layar login |
| `styles.css` | Desain: putih, aksen navy, glass halus, bottom nav HP, sidebar di komputer |
| `config.js` | **Isi 2 nilai**: URL API Apps Script dan Google Client ID |
| `manifest.webmanifest` + `icons/` | Agar bisa di-install ke layar utama HP |
| `sw.js` | Service worker: aplikasi terbuka tanpa sinyal |
| `ui.js` | Format angka Indonesia/Rupiah, ikon, toast, bottom sheet, empty state |
| `db.js` | Penyimpanan di HP (IndexedDB): cache data, antrean, draf |
| `auth.js` | Login Google & perpanjangan sesi |
| `api.js` | Pemanggil API Apps Script |
| `sync.js` | Antrean offline & sinkronisasi otomatis |
| `forms.js` | Form Laporan harian, Kedatangan bahan, Catatan |
| `views.js` | Beranda, Riwayat, Akun & kelola pengguna (Master) |
| `app.js` | Navigasi, status online/offline, router, hak akses menu |

## Perilaku penting
- **Offline**: setelah login sekali, aplikasi terbuka tanpa sinyal. Input disimpan di HP dengan UUID, lalu dikirim otomatis saat sinyal kembali (juga saat app dibuka, kembali ke layar, dan setiap 60 detik).
- **Draf otomatis**: isian form tersimpan terus; app tertutup tidak menghilangkan isian.
- **Ditolak server** (mis. data tidak valid): tampil di Riwayat dengan alasan, tombol *Perbaiki* membuka kembali isiannya.
- **Peran**: Lapangan tidak melihat tombol +Input dan menu input; menu KPI hanya untuk Master (server juga menolak, bukan hanya disembunyikan).
- **Losses** dihitung langsung saat mengetik, dengan penanda merah jika di atas 0,1%.

## Batasan yang perlu diketahui
- Sesi Google berlaku ±1 jam. Saat online, aplikasi mencoba memperpanjang diam-diam; jika browser menolak (sering di iPhone), muncul tombol *Login*. Data antrean tidak hilang.
- iPhone tidak mendukung sinkron di latar belakang: data terkirim saat aplikasi dibuka dan ada sinyal.
- Login pertama kali di HP baru wajib online.
