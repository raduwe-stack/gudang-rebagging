# Tahap 3 — Dashboard, Stok, Mode gelap (v1.1.0)

File baru: `data.js` (perhitungan), `charts.js` (grafik SVG offline), `dash.js` (halaman Dashboard & Stok).
File diubah: `index.html`, `styles.css`, `app.js`, `views.js`, `config.js`, `sw.js` (versi cache naik → HP otomatis ambil versi baru).
Backend Apps Script **tidak berubah**.

## Dashboard
- Filter periode (hari ini, 7 hari, bulan ini, bulan lalu, tahun ini, semua, pilih tanggal), produk, tim. Filter diingat di HP.
- Kartu: hasil, total bahan, losses (merah jika > 0,1%), bahan masuk & jumlah truk.
- **Khusus Master**: pencapaian target + garis target di grafik. Target harian = personel hadir × 4.000 kg (rumus file Dashboard Monitor Rebagging). Hanya hari yang punya data kehadiran yang dihitung.
- Grafik hasil (harian jika ≤ 62 hari, bulanan jika lebih), tren losses dengan garis batas 0,1%, hasil per produk, tabel per tim, rekap per produk, unduh CSV.
- Sumber data: Rebagging_Log untuk tanggal **sebelum** laporan harian pertama, laporan harian (Blok) **sejak** tanggal itu, agar tidak terhitung dua kali. Bisa diubah di `data.js` → `CUTOVER_MODE`.

## Stok (dihitung, tidak bisa diedit)
- **Bahan baku**: masuk = berat tier Kedatangan; keluar = TierDiambil / tier yang kolom *Dikerjakan* terisi / blok "Bahan baku" bernama sama.
- **Produksi menunggu rebagging**: Qtt batch Sheet1 yang lolos QC − BatchDiambil yang cocok (tanggal + line + produk).
- Per bahan/produk, karena belum ada kolom lokasi di sheet mana pun.

## Mode gelap
Tombol bulan/matahari di kanan atas, atau menu Akun → Tampilan. Pilihan disimpan per HP.
