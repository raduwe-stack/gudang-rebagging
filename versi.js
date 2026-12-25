/* ============================================================
   FILE: versi.js — Riwayat versi (satu-satunya sumber nomor versi aplikasi)
   ------------------------------------------------------------
   Aturan nomor versi X.Y.Z:
     X = perubahan besar (struktur data / spreadsheet berubah, perlu langkah khusus)
     Y = urutan TANGGAL pemasangan dalam X (naik 1 setiap hari ada pemasangan)
     Z = urutan pemasangan pada tanggal itu (1, 2, 3 …). Contoh 3.13.2 = tanggal ke-13 sejak 3.x, pemasangan kedua hari itu.
     X naik → Y dan Z mulai lagi dari 1 (mis. 4.1.1). Perbaikan kecil karena kesalahan pembuatan tidak menambah nomor (hanya kunci cache tersembunyi).
     "lama" = nomor sebelum aturan ini (25 Des 2026), hanya untuk penelusuran.
   Apps Script memakai nomor yang sama (Config.gs → VERSION dan baris 1 setiap file).
   ============================================================ */
const CHANGELOG = [
  { v: '3.13.4', tgl: '2026-12-25', jenis: 'Tampilan', isi: [
    'KPI → Lihat / cetak PDF: pratinjau PDF di dalam aplikasi dengan tulisan jelas dan tombol perbesar (+ / −), di HP dan laptop.',
    'PDF KPI langsung A4 lanskap. Tombol Simpan PDF menyimpan file "KPI Foreman Oper Sak <tahun>.pdf"; tombol Cetak membuka file itu di penampil PDF untuk dicetak.',
    'Tabel PDF berwarna: sel bulan hijau bila mencapai target bulan itu dan merah bila belum; Nilai Mid dan Nilai End juga diberi warna.',
  ] },
  { v: '3.13.3', tgl: '2026-12-25', jenis: 'Fitur', isi: [
    'KPI → Kunci nilai otomatis: pilih banyak bulan sekaligus dengan centang. Tahun lalu semua bulan tercentang; tahun berjalan hanya bulan yang sudah selesai (Desember ikut tercentang), bulan berjalan boleh dicentang sendiri, bulan yang belum datang tidak bisa dipilih.',
    'Bulan yang sudah terkunci ditandai dan nilainya tidak ditimpa. Tekan "lihat" untuk melihat nilai yang akan dikunci tiap bulan.',
  ] },
  { v: '3.13.2', tgl: '2026-12-25', jenis: 'Fitur', isi: [
    'Opname bulanan: saat dibuka, semua karung (pekerjaan yang masih buka) dan FG menunggu rebagging sudah tampil dengan angka sistem. Cukup isi Fisik.',
    'Opname: tekan nama produk untuk melihat rincian batchnya (tanggal, shift/line, sisa).',
    'Opname: barang yang ada di lapangan tetapi tidak ada di aplikasi ditambahkan sebagai "temuan" dengan pilihan dari Master produk, jadi tidak ada salah ketik nama.',
    'Opname: angka boleh ditulis dengan titik (20.450 dibaca 20450). Selisih langsung terlihat berwarna sebelum disimpan, dan baris yang belum diisi diberi peringatan.',
    'KPI 6: akurasi karung dan akurasi FG dihitung terpisah lalu dirata-rata.',
    'Pembersihan area: peringatan tambahan dan tekan dua kali bila stok yang akan ditutup 1 ton atau lebih.',
    'Target KPI bisa diubah mulai bulan tertentu (Target & KPI → Ubah → Berlaku mulai bulan). Bulan sebelumnya tetap dinilai dengan target lamanya, dan batas losses di Dashboard mengikuti target bulan berjalan.',
  ] },
  { v: '3.13.1', lama: '3.30', tgl: '2026-12-25', jenis: 'Fitur', isi: [
    'Laporan: divisi tanpa nama anggota (Granul, Supply, CRF, dll.) tetap menyimpan jam tiap bagian. Jam otomatis per shift: Shift 1 07:00–16:00, Shift 2 16:00–01:00, tetap bisa diubah.',
    'Laporan: jam pulang per orang dengan alasan (boleh kosong). Target dan hasil orang itu mengikuti jam kerjanya (0,5 ton/jam); keterangan "pulang awal" tidak menurunkan KPI. Laporan lama tidak berubah.',
    'Langkah laporan sekarang 4: Draft → Terkirim → Final → PDF. Langkah PDF menunjukkan belum dicetak, sudah dicetak (dengan jam), atau perlu cetak ulang bila laporan diubah sesudah dicetak.',
    'Dashboard: 5 kotak angka bisa ditekan untuk melihat rincian (per divisi, bahan vs hasil, losses dengan garis batas, rumus pencapaian per bulan, bahan masuk dikerjakan/sisa). Tombol ‹ › untuk pindah periode.',
    'Dashboard (Master & Captain): saringan "Semua tim" diganti "Semua anggota": pilih 1–3 nama (urut abjad, mengikuti periode), tanda "tidak aktif" dan "data sedikit", jumlah hari kerja per tahun di detail anggota.',
    'Dashboard (laptop): gambar di kotak angka, garis waktu 12 bulan yang bisa digeser, dan "Bandingkan periode". Tulisan "belum ada data periode yang sama" dihilangkan. Di HP Dashboard tidak lebih lambat.',
    'Menu samping laptop: bisa diciutkan jadi ikon (diingat), grup bisa dilipat (diingat), tombol + Input selalu terlihat, kotak akun di bawah (Akun, Riwayat versi, Keluar), penanda menu bergeser, ikon bergerak saat disorot, nama menu muncul saat diciutkan, dan intip isi saat baris menu disorot.',
    'Layar masuk baru dengan gambar gudang bergerak, pas satu layar di HP dan laptop. Sekali sehari (mulai jam 04:00) cukup tekan "Lanjutkan sebagai …", juga tanpa internet. Data disiapkan di belakang; maksimal 8 detik, lalu masuk dengan data di HP dan "Memperbarui data…".',
    'Buka lagi di hari yang sama: hanya logo berkilau. Bila lambat muncul "📶 Sinyal lambat" setelah 3 detik, dan aplikasi terbuka dengan data di HP pada detik ke-8.',
    'Hari khusus di layar masuk: hari nasional dan hari besar Islam, ditambah acara sendiri yang diisi Master di Master data → Hari khusus.',
    'Ikon aplikasi baru (tunas di hijau polos) dan logo URP bersih tanpa garis putih di semua tempat. Dari ikon HP, tunas menguncup lalu tumbuh menjadi logo.',
    'Nomor versi sekarang per tanggal: X perubahan besar, Y urutan tanggal pemasangan, Z pemasangan ke berapa hari itu. Semua riwayat dihitung ulang (nomor lama tetap tertulis sebagai "dulu …"), jadi versi ini 3.13.1 (dulu 3.30).',
    'Login Google di Chrome memakai jendela pilih akun di dalam aplikasi (tidak membuka tab baru); browser lain tetap memakai jendela kecil seperti dulu.',
  ] },
  { v: '3.12.4', lama: '3.29', tgl: '2026-12-24', jenis: 'Tampilan', isi: [
    'Angka merah di menu: Master melihat jumlah laporan yang menunggu Final (Laporan) dan batch menunggu QC (Produksi & QC, di HP lewat tombol Menu). Admin melihat jumlah laporan yang dikembalikan. Angka berdenyut sekali saat bertambah dan hilang bila 0.',
    'Tombol Kirim laporan dan Final langsung terkunci saat ditekan, berputar sebentar, lalu berubah hijau "✓ Terkirim" / "✓ Final", jadi tidak terkirim dua kali.',
    'Setengah lingkaran untuk Pencapaian target (Dashboard) dan Total Final Skor (KPI): merah di bawah 80%, kuning 80–94%, hijau 95–100%, emas di atas 100% dengan keterangan "▲ x% di atas target".',
    'Detail laporan menampilkan langkah Draft → Terkirim → Final; laporan yang dikembalikan kembali ke langkah pertama dengan tanda merah.',
  ] },
  { v: '3.12.3', lama: '3.28.1', tgl: '2026-12-24', jenis: 'Fitur', isi: [
    'Dashboard (Master & Captain): kotak "Per tim" diganti "Per anggota". Hanya tim Rebagging, diurutkan menurut rata-rata hasil per hari kerja. Hasil tiap orang = hasil tim dibagi rata jumlah anggota hari itu; losses tidak dihitung per orang.',
    'Dashboard: "Hasil per produk" dan "Per anggota" menampilkan 4 terbesar dan baris "Lainnya". Tombol "Lihat semua" membuka daftar lengkap dengan pencarian (anggota juga bisa diurutkan menurut rata-rata, total, atau nama).',
    'Tekan nama anggota untuk melihat rata-rata, total, hari kerja, grafik per hari, dan laporan tiap harinya.',
    'Panel bawah: menggeser jari di panel tidak lagi ikut menggulir halaman di belakangnya, juga saat isi panel pendek atau sudah mentok.',
  ] },
  { v: '3.12.2', lama: '3.28', tgl: '2026-12-24', jenis: 'Fitur', isi: [
    'Dashboard: setiap kotak angka menampilkan ▲▼ dibanding periode sebelumnya (hijau = membaik, merah = memburuk). Misalnya Bulan ini dibanding hari yang sama bulan lalu, Tahun ini dibanding periode sama tahun lalu.',
    'Dashboard: produk di "Hasil per produk" bisa ditekan untuk menyaring semua angka dan grafik. Tekan lagi atau tombol ✕ untuk kembali.',
    'Dashboard: saat periode atau saringan diganti, angka bergerak ke nilai baru dan batang grafik tumbuh, tanpa layar berkedip.',
    'Dashboard: geser jari di grafik hasil untuk melihat angka tiap tanggal. Tekan batang hari untuk membuka laporan hari itu; di Tahun ini, tekan batang bulan untuk melihat harinya (tombol Kembali tersedia).',
    'Dashboard: kotak losses berdenyut merah sekali bila losses melewati batas KPI.',
    'Dashboard (laptop): grafik mini di kotak angka dan peta hasil per tanggal setahun. Tekan kotak tanggal untuk membuka laporan hari itu.',
  ] },
  { v: '3.12.1', lama: '3.27', tgl: '2026-12-24', jenis: 'Tampilan', isi: [
    'Daftar panjang: baris ringkas (status, jumlah, total) menempel di atas saat digulir di Produksi & QC dan Laporan. Tombol bulat ↑ muncul untuk kembali ke atas, dan layar tidak lagi melompat ke atas saat data diperbarui atau setelah menyimpan.',
    'Kerangka abu-abu berkilau tampil saat halaman sedang dimuat, bukan layar kosong.',
    'Centang bergerak saat laporan dikirim, laporan dijadikan Final, kedatangan disimpan, dan produksi disimpan.',
    'Kolom yang salah atau belum diisi kini berwarna merah, bergoyang, dan layar bergeser ke kolom itu.',
    'Baris yang baru diubah menyala kuning sebentar, jadi terlihat mana yang berubah.',
    'Hapus batch dan hapus kedatangan bisa diurungkan selama 5 detik lewat tombol Urungkan. Penghapusan baru dikirim ke server setelah 5 detik.',
    'Di HP, panel bawah (rincian batch, laporan, dan lainnya) bisa ditutup dengan digeser ke bawah.',
  ] },
  { v: '3.11.2', lama: '3.26', tgl: '2026-12-23', jenis: 'Fitur', isi: [
    'Stiker lapangan otomatis per batch dari jenis produk dan hasil QC: sak bekas + QC pass = SBH, sak bekas + reject = SBM, FG + pass = FGH, FG + reject = FGM. Curah dan batch yang menunggu QC tidak memakai stiker.',
    'Stiker bisa diubah bila stiker di sak berbeda: Admin di pilih batch laporan harian, Master di laporan atau rincian batch. Keterangan wajib (mis. "Stiker di sak SBH"), dan perubahan berlaku untuk seluruh batch. Laporan dan rincian batch menampilkan tanda "diubah", stiker awal, keterangan, dan nama yang mengubah. Status QC, stok, hasil, losses, dan KPI tidak berubah.',
    'Boleh direbagging: Master bisa mengizinkan batch reject direbagging (jumlah kg, nama penyetuju, keterangan wajib). Hasil QC tetap Reject. Batch muncul di Siap rebagging untuk semua pengguna dengan tanda merah "Reject · boleh direbagging" dan bisa dipilih di laporan harian. Viewer hanya melihat tandanya. Izin bisa dibatalkan selama batch belum diambil laporan.',
  ] },
  { v: '3.11.1', lama: '3.25', tgl: '2026-12-23', jenis: 'Fitur', isi: [
    'Menu baru "Rekap laporan" untuk Captain dan Master: Laporan final, Laporan KPI, dan rekap per bulan Januari–Desember. Setiap file bisa diunduh sebagai PDF atau spreadsheet (rekap bulanan: satu spreadsheet setahun, satu tab per bulan) dan PDF bulanan bisa dibuka langsung di aplikasi. Semua PDF bulanan bisa diunduh sekaligus (ZIP).',
    'File rekap disimpan di server dan diunduh lewat aplikasi, jadi tidak perlu izin Google Drive dan email berbeda tetap bisa. Hanya Master yang mengunggah atau mengganti file; PDF tetap acuan resmi. Butuh koneksi internet.',
    'KPI: target kini berlaku per tahun. Halaman KPI → Atur punya pilihan tahun; mengubah target untuk tahun baru (misalnya 2027) tidak mengubah skor 2026.',
    'KPI: nilai tiap KPI di skor dibatasi maksimal 100%, juga untuk 2026. Capaian aslinya tetap ditulis bila lebih dari 100%.',
    'Stok → Bahan baku: baris kedatangan kini bisa ditekan untuk membuka rincian tier dan jumbo bag.',
    'Form laporan: kotak "Produk (bahan)" dan "Jadi produk" sejajar, dan pilihan jenis kerja tidak terpotong lagi.',
    'Perubahan shortcut menu di Beranda: ubin "Master data" (Master) dan "Roster" (Captain) diganti "Rekap laporan". Master data dan Roster tetap ada di menu samping.',
  ] },
  { v: '3.10.5', lama: '3.24', tgl: '2026-12-22', jenis: 'Fitur', isi: [
    'Target per tim 5 Januari–22 November 2026 kini terisi dari laporan PDF (tab baru "Target Lama": orang-hari dan hasil tim Rebagging 4 ton per hari). Garis target di Dashboard dan KPI produktivitas Januari–November ikut terisi; hasil, stok, dan losses tidak berubah.',
    'Tim Supply: bahan yang tidak direbagging (keluar ke produksi sebagai bahan) tidak lagi dihitung losses di Dashboard, KPI, dan PDF rekap. Laporan, stok, dan batch tetap apa adanya.',
  ] },
  { v: '3.10.4', lama: '3.23', tgl: '2026-12-22', jenis: 'Fitur', isi: [
    'Menu "Karung & sortir" berganti nama menjadi "Karung FG", dengan tab Pekerjaan, Hasil sortir, Riwayat, dan Opname.',
    'Laporan harian: sortir sak FG → sablon diisi per produk (tombol "+ Tambah produk"), totalnya dihitung otomatis. Sak bekas → produksi tetap satu angka tanpa BAST.',
    'Hasil sortir dari laporan Final otomatis masuk ke Karung FG → Hasil sortir sebagai "Belum diserahkan". Master mencentang produk lalu menekan "Tutup BAST"; jumlahnya sudah terisi dan bisa diubah sesuai yang diterima sablon (alasan wajib bila berbeda). Jumlah diterima masuk KPI 5; selisihnya tidak dihitung hilang.',
    'BAST sortir yang salah bisa dibatalkan Master dengan alasan; catatannya tetap ada. Laporan yang diedit setelah BAST tetap terhitung benar (angka minus ditandai "perlu dicek").',
    'Opname: Master bisa mengubah angka satu item (alasan wajib) atau membatalkan satu opname. Yang dibatalkan tetap terlihat dengan tanda "dibatalkan" dan tidak dihitung di KPI 6.',
    'Penyesuaian stok batch FG/SB: di rincian batch, Master menekan "Sesuaikan stok (opname)", mengisi sisa fisik dan alasan. Selisih tercatat di riwayat batch, bisa dibatalkan, tidak dihitung sebagai losses rebagging, dan KPI 6 tetap memakai angka opname. Sisa fisik 0 = batch habis.'] },
  { v: '3.10.3', lama: '3.22.2', tgl: '2026-12-22', jenis: 'Perbaikan', isi: [
    'Batas losses di Dashboard (kotak Losses, garis tren, tabel per tim), Laporan, rincian KPI, form laporan, dan Rekap PDF kini mengikuti target KPI losses di halaman KPI (sekarang 1%), tidak lagi angka tetap 0,1%.',
    'Admin ikut memakai batas yang sama. Bila target KPI diubah, cukup di satu tempat.'] },
  { v: '3.10.2', lama: '3.22.1', tgl: '2026-12-22', jenis: 'Perbaikan', isi: [
    'Riwayat Rebagging per Batch kini memuat produk jadi yang dikerjakan semua tim (Rebagging, Granul, Supply, …), agar total stok bisa dicek. Bahan baku tetap tidak ikut.',
    'Kolom baru "Tim" di ujung kanan. Batch yang sama di tanggal yang sama dari tim berbeda menjadi baris terpisah.',
    'Nama produk memakai Produk hasil bila diisi di laporan (misalnya INABOR10 BGA).',
    'Tab Ringkasan ditambah rekap per tim. Baris diurutkan per tanggal rebagging.',
    'Tim Supply: di file riwayat bahan dicatat sama dengan hasil (sisa bahan yang dibawa ke produksi tidak dihitung). Laporan dan stok aplikasi tidak berubah.',
    'Tampilan awal: logo URP dibuat ulang lebih tajam, garis putih bergerigi di sekitar daun tunas hilang.'] },
  { v: '3.10.1', lama: '3.22', tgl: '2026-12-22', jenis: 'Fitur', isi: [
    'Spreadsheet baru "Riwayat Rebagging per Batch <tahun>", satu file per tahun di folder Drive "Gudang Rebagging - Riwayat Rebagging per Batch". Tahun 2027 dibuat otomatis.',
    'Isi tab Data Lengkap: Tanggal Produksi, Shift/Line, Nama Produk, Qtt bahan, Tanggal rebagging, Qtt hasil. Hanya produk jadi yang dikerjakan tim Rebagging dari laporan Final; satu baris per batch per tanggal rebagging (tim digabung); hasil kelipatan 25 kg dan tidak melebihi bahan.',
    'Tab Ringkasan: rekap per bulan dan per produk, dihitung ulang otomatis.',
    'File 2026 berisi rekap Juni–17 Desember yang sudah dicek, lalu ditambah otomatis dari laporan sesudahnya.',
    'Diperbarui setiap malam (±01.00). Master dan Captain membuka file lewat Dashboard → "Riwayat per batch"; Master bisa menekan "Perbarui sekarang".'] },
  { v: '3.9.4', lama: '3.21.1', tgl: '2026-12-21', jenis: 'Perbaikan', isi: [
    'Lebih cepat: kirim data dan muat data perubahan kini satu kali jalan ke server (tahap "Memuat data" terpisah hilang).',
    'Server lebih ringan saat mencatat kiriman (tab Sync ditulis sekali per data).',
    'Tampilan tenang: tombol Online tidak lagi berganti tulisan "Mengirim/Memuat"; cukup titik berkedip lalu tanda ✓.',
    'Tindakan massal di Produksi & QC: Dialihkan ke FG (seluruh sisa reject), Batalkan tindakan di "Sudah ditindak", dan tombol Pilih di Semua batch untuk Ubah status QC, Perlu rebagging / batal, dan Hapus. Batch yang tidak memenuhi syarat dilewati dan disebutkan.'] },
  { v: '3.9.3', lama: '3.21', tgl: '2026-12-21', jenis: 'Fitur', isi: [
    'Rework per kg: centang batch reject, isi "Bahan dirework (kg)", lalu batch terlama terambil lebih dulu (FIFO). Kg per batch bisa diubah sebelum disimpan.',
    'Sisa reject setelah rework bisa tetap reject (tetap di "Belum ditindak") atau ditutup sebagai selisih (losses).',
    'Input produksi hasil rework: satu hasil bisa tertaut ke beberapa batch asal (centang), lengkap dengan total bahan dirework dan selisihnya.',
    'Edit pembagian rework (Master): ubah kg per batch dengan total tetap; batch yang dikurangi kembali ke "Belum ditindak", selisih ikut pindah.',
    'Tombol "Batalkan tindakan" (Master) di rincian batch reject; alasan opsional, riwayat tetap tercatat.',
    'Tombol "Perlu rebagging" untuk batch FG sak baru yang lolos QC: batch masuk Siap rebagging dan bisa dipilih di laporan. Bisa dibatalkan.'] },
  { v: '3.9.2', lama: '3.20.1', tgl: '2026-12-21', jenis: 'Perbaikan', isi: [
    'Tindakan reject yang sudah dibatalkan (lewat Ubah status QC) tidak lagi tampil di daftar batch.',
    'Di rincian batch, tindakan yang sudah dibatalkan diberi tanda "dibatalkan"; catatannya tetap disimpan di Riwayat QC.',
    'Ubah status QC: bisa mengganti tanggal QC saja (status tetap), tercatat sebagai KOREKSI "Tanggal QC lama → baru".',
    'Alasan/keterangan kini boleh kosong di: Ubah status QC, Hapus batch, Hapus kedatangan, Batalkan pekerjaan karung, Tindakan reject (Rework/Dialihkan), Kembalikan laporan.'] },
  { v: '3.9.1', lama: '3.20', tgl: '2026-12-21', jenis: 'Fitur', isi: [
    'Produksi & QC → Reject: dibagi "Belum ditindak" dan "Sudah ditindak" (dilipat).',
    'Tindakan massal: centang beberapa batch reject (atau Pilih semua), lalu Rework atau Uji ulang lolos dengan tanggal dan keterangan diisi sekali. Dialihkan ke FG tetap per batch.',
    'Tindakan dan keterangannya tampil di daftar batch, mis. "Rework · Redryer · 21 Des".'] },
  { v: '3.8.2', lama: '3.19', tgl: '2026-12-20', jenis: 'Fitur', isi: [
    'Tahap 9 dimulai: aplikasi baru menjadi satu-satunya sumber data. Data 14–20 Desember sudah dicocokkan dengan aplikasi lama A dan B.',
    'Nama tim di form laporan: pilihan cepat A–G, tombol "+ Lainnya" untuk mengetik nama sendiri (mis. H, I, J). Nama yang pernah dipakai muncul sebagai pilihan berikutnya. Awalan "Tim" yang diketik dibuang otomatis, nama ganda dalam satu laporan ditolak.',
    'Fungsi pindah data dari aplikasi lama dikunci agar tidak bisa dijalankan tanpa sengaja.'] },
  { v: '3.8.1', lama: '3.18.3', tgl: '2026-12-20', jenis: 'Perbaikan', isi: [
    'Server (Apps Script) pindah ke proyek mandiri "Gudang Rebagging - Server", tidak lagi menempel di spreadsheet Bank Data PWA. Data tetap di Gudang Rebagging - Data Aplikasi.',
    'Data rebagging 5 Januari–1 April 2026 (100 baris) dari Dashboard Monitor dimasukkan ke Rebagging Lama.'] },
  { v: '3.7.8', lama: '3.18.2', tgl: '2026-12-19', jenis: 'Perbaikan', isi: [
    'Animasi pembuka di HP dan laptop: tunas URP tumbuh dari bawah, bercabang 3, lalu tulisan URP muncul.',
    'Layar pembuka tetap tampil dengan keterangan proses (memeriksa / mengirim / memuat data, hitungan detik) dan logo berkilau sampai data terbaru siap, jadi saat masuk aplikasi data sudah terbaru. Offline langsung membuka data tersimpan; tombol "Masuk sekarang" muncul setelah 8 detik; batas tunggu 45 detik.',
    'Login pertama: layar yang sama tampil selama semua data dimuat.',
    'Warna layar awal Android (splash) disamakan hijau.'] },
  { v: '3.7.7', lama: '3.18.1', tgl: '2026-12-19', jenis: 'Perbaikan', isi: [
    'Siap rebagging terbuka seketika: untuk Master, Captain, dan Admin daftar dihitung dari data yang sudah ada di perangkat (dulu menunggu server ±7 detik).',
    'Viewer: salinan terakhir langsung tampil ("memperbarui…"), lalu diperbarui di belakang.',
    'Server menyimpan hasil daftar sementara dan baru menghitung ulang bila ada data yang berubah.'] },
  { v: '3.7.6', lama: '3.18', tgl: '2026-12-19', jenis: 'Fitur', isi: [
    'Beranda Master di laptop muat satu layar (tata letak 4B): kartu Laporan terakhir dan daftar Perlu tindakan di atas, 12 kotak menu di kiri bawah, panel Stok belum direbagging + Laporan masuk di kanan. Sapaan pindah ke bilah hijau atas.',
    'Kotak menu gaya baru (Master & Captain): judul, angka utama besar, keterangan, dan ikon besar samar di pojok.',
    'Panel "Stok belum direbagging" dengan tab Produk jadi (SB + FG sak sementara, bagian oranye = menunggu QC) dan Bahan baku (per kadar). 4 teratas + "n lainnya"; ketuk baris untuk membuka rinciannya di Stok. Tab terakhir diingat.',
    'Efek timbul saat kursor di atas kotak, kartu Laporan terakhir, baris tindakan, stok, dan laporan; di HP efek tekan.',
    'Perbaikan: nama pengguna yang diubah di spreadsheet langsung tampil di HP tanpa harus menutup aplikasi.'] },
  { v: '3.7.5', lama: '3.17.4', tgl: '2026-12-19', jenis: 'Perbaikan', isi: [
    'Daftar laporan: laporan yang sedang/terakhir dibuka kini hijau tua penuh dengan tulisan putih, jelas berbeda dari laporan lain.',
    'Cetak PDF: tampilan menunggu beranimasi (ikon bergerak, bar berjalan, penghitung detik) dan tanda ✓ "Tersimpan di Drive" saat selesai.'] },
  { v: '3.7.4', lama: '3.17.3', tgl: '2026-12-19', jenis: 'Perbaikan', isi: [
    'Pembersihan area: form dan riwayat menampilkan periode, jumlah laporan, total bahan, total hasil, dan excess/losses sejak pembersihan sebelumnya (mis. "1–19 Des · 8 laporan · Bahan 24.806 · Hasil 24.950 · Excess 144"). Total itu ikut dicatat di tab Pembersihan; pembersihan yang sudah tersimpan dihitung ulang dari laporan.'] },
  { v: '3.7.3', lama: '3.17.2', tgl: '2026-12-19', jenis: 'Perbaikan', isi: [
    'Beranda Master: kartu Laporan terakhir dibuat ringkas (hasil · losses · losses bulan ini) dengan lencana oranye "⚠ n perlu tindakan". Ketuk lencana untuk daftar tindakan: laporan menunggu Final, laporan Final 7 hari terakhir yang belum dicetak PDF, kadar yang perlu pembersihan area, dan stok minus. Lencana hilang bila tidak ada tindakan. Kartu Captain dan Admin tidak berubah.'] },
  { v: '3.7.2', lama: '3.17.1', tgl: '2026-12-19', jenis: 'Perbaikan', isi: [
    'Beranda: kartu "Hari ini" diganti "Laporan terakhir". Isinya memakai tanggal laporan terbaru (mis. laporan kemarin yang dibuat pagi ini) dan bisa diketuk untuk membuka laporan tanggal itu.'] },
  { v: '3.7.1', lama: '3.17', tgl: '2026-12-19', jenis: 'Fitur', isi: [
    'Tim divisi selain Rebagging tidak lagi punya skema dan target (tidak masuk KPI). Skema otomatis Harian/Training hanya untuk tim Rebagging.',
    'Rincian laporan lebih ringkas: plat truk ditulis sekali, tier tampil sebagai kotak kecil "1A · 1.006", batch juga ringkas.',
    'Daftar laporan menandai laporan yang sedang/terakhir dibuka. Di laptop, klik di luar panel rincian menutupnya.',
    'Stok bahan baku dan produksi hanya menampilkan yang masih tersedia; yang sudah habis di balik tombol "Tampilkan yang sudah habis". Saldo minus diberi tanda "perlu dicek".',
    'Karung dari pekerjaan: pekerjaan yang produknya sama tampil paling atas dan dipilih otomatis; pilihan kosong bernama "— tanpa karung FG —".',
    'Tema terang: garis latar yang berulang di setiap halaman dihilangkan. Halaman Versi kini daftar ringkas, ketuk untuk melihat isinya.',
    'PDF laporan harian: satu file per laporan, kertas F4, berwarna, format ringkas seperti aplikasi lama (tier per truk, hasil lebih berwarna oranye, tabel anggota dengan kolom kecil B/H/T). Cetak dari tanggal bisa pilih per laporan atau gabungan. Cetak ulang mengganti file lama.',
    'Notifikasi Telegram ke bot Master setiap laporan terkirim atau diperbaiki: ringkasan per produk, bahan baku per kadar dan per truk, dan link langsung ke laporan.',
    'Pembersihan area per kadar bahan baku (Master, Stok → Bahan baku → ketuk bahan): isi sisa fisik, tier sisa bisa ditutup, selisih dan hasil bersih excess/losses dicatat permanen, saldo excess kembali 0. Menggantikan tombol Hapus saldo excess.',
    'Sinkron lebih ringan: aplikasi hanya mengambil baris baru dan baris yang diubah, bukan seluruh tabel.',
    'Setiap malam laporan versi lama (Diganti) yang lebih dari 30 hari dipindah ke spreadsheet arsip. Tab "Laporan Pindah Data" diarsipkan. Log tetap ditulis.'] },
  { v: '3.6.2', lama: '3.16.1', tgl: '2026-12-18', jenis: 'Perbaikan', isi: [
    'Stok bahan baku: pemakaian bahan dulu terhitung dua kali (dari tier yang dipilih dan dari isian bahan baku di blok yang sama), sehingga saldo tampak minus, mis. ZnCu 15/4. Sekarang isian bahan baku hanya dihitung bila blok tidak memilih tier.',
    'Kotak pilihan kecil (Kategori, sisa kg) tidak lagi tertimpa panah ▼.',
    'Kolom Produk (bahan), Jadi produk, Bahan kedatangan, dan Produk di input produksi kini dibuka dengan ketuk: muncul daftar dengan kotak cari (dulu tombol ▼ tidak berfungsi di HP Android). Nama baru tetap bisa diketik di kotak cari.'] },
  { v: '3.6.1', lama: '3.16', tgl: '2026-12-18', jenis: 'Fitur', isi: [
    'Beranda jadi pintasan (menu ubin) sesuai peran. Master 12 ubin, Captain 9 ubin (lihat saja), Admin kini punya Beranda: kartu laporan hari ini + 5 ubin, menu bawah Beranda | Laporan | + | Data | Menu.',
    'Laporan yang baru dikirim langsung tampil di Beranda sebagai "sedang dikirim" (garis putus-putus); tombol Final aktif setelah tersimpan di server.',
    'Jam laporan 00:00–23:30 dan boleh lewat tengah malam (Shift 2 16:00–01:00). Jam normal per shift 9 jam termasuk istirahat 1 jam: Shift 1 07:00–16:00, Shift 2 16:00–01:00; lembur dihitung di luar itu.',
    'Pilih tier di laporan dan rincian kedatangan memakai kotak per baris seperti aplikasi lama (1A 1B 1C / 2A 2B 2C …); ketuk nomor baris untuk memilih satu baris. Riwayat kedatangan dikelompokkan per tanggal & kejadian.',
    'Tampilan panjang: Dashboard rekap 10 baris per halaman ("1 dari 2") dengan Total di atas, chart tetap; Laporan, Histori, Antrean, Sortir, Persetujuan, Simpanan "Tampilkan 10 lagi"; riwayat Stok dan Kedatangan per bulan; Roster cari + saring skema.',
    'Catatan per divisi (Gudang, HC, Sak, Transportasi) hanya ditulis Master, juga lewat tombol "+ Catatan" di rincian laporan; tercetak di PDF di bawah divisinya.',
    'Karung & sortir: tab Riwayat per tanggal, ketuk tanggal untuk semua kejadian hari itu (pakai, rusak, tambahan, BAST, sortir). Stok → produk curah: tab Kedatangan curah per tanggal (batch CRH masuk, sisa, laporan yang memakai).',
    'Laptop: rincian laporan tampil di samping daftar, pilih tier tampil sebagai panel di samping form. Perbaikan menu kiri yang susah diklik (hiasan tema menutupi menu bagian bawah).'] },
  { v: '3.5.5', lama: '3.15', tgl: '2026-12-17', jenis: 'Fitur', isi: [
    'Saldo excess bahan baku: excess (hasil lebih dari bahan) disimpan sebagai saldo per nama bahan (kadar sama) dan menutup losses bahan yang sama di hari berikutnya. Contoh: hari 1 excess 70, hari 2 losses 100 → tercatat 30, hari 3 losses 50 → tetap 50.',
    'Pembuat laporan cukup mengisi hasil nyata. Losses setelah ditutup saldo hanya terlihat oleh Master dan Captain (Beranda, Dashboard, KPI, daftar dan detail laporan); Admin tetap melihat angka nyata.',
    'Stok → Simpanan: daftar saldo excess per bahan; Master bisa menghapusnya. Saldo di-reset saat ganti tahun. Excess produk jadi tetap seperti 3.13.1 (losses 0, tidak menutupi yang lain).'] },
  { v: '3.5.4', lama: '3.13.2', tgl: '2026-12-17', jenis: 'Perbaikan', isi: [
    'Target per orang: tim bahan baku yang targetnya masih 4 ton (bawaan) dulu tampil seolah "2 ton". Sekarang tampil "— pilih —" sampai 2 atau 1 ton benar-benar dipilih, jadi hitungan target tim langsung ikut.',
    'Saat target 2/1 ton, ada keterangan kenapa Skema tidak muncul (Harian/Training ditentukan otomatis dari tercapai atau tidak).',
    'Kolom "Jadi produk" kembali selalu tampil di sebelah Produk (kosong = hasil sama dengan produk), untuk kasus INABOR10 → INABOR10 BGA.'] },
  { v: '3.5.3', lama: '3.14', tgl: '2026-12-17', jenis: 'Fitur', isi: [
    'Form laporan lebih ringkas seperti aplikasi B: Jenis kerja, Skema dan Divisi (Master) jadi pilihan bersebelahan; nama tim cukup diatur dari "Ubah anggota & jam"; jam bagian tertulis di judul bagian.',
    'Tier/batch yang dipakai ditulis satu-dua baris ("1C 953 · 2A 961 …"), Bahan | Hasil | Disimpan bersebelahan, kg/sak, stok akhir dan pesanan khusus jadi satu baris kecil.',
    'Forklift jadi pilihan D1 D2 L1 L2 L3 L4 L5; Inner dan Sak polos pilihan 25 atau 50 kg dengan jumlahnya tepat di sebelahnya. Target per orang ikut di kotak yang sama.'] },
  { v: '3.5.2', lama: '3.13.1', tgl: '2026-12-17', jenis: 'Perbaikan', isi: [
    'Hasil rebagging boleh lebih dari bahan (excess), misalnya bahan baku 12.423 kg menjadi 13.000 kg. Form meminta Keterangan excess (wajib) dan saat excess tidak boleh ada bahan disimpan.',
    'Excess dicatat dan tampil di form, detail laporan, PDF laporan harian, Dashboard dan detail KPI. Losses blok itu dihitung 0, jadi excess tidak menutupi losses tim atau produk lain.',
    'Stok tetap mengikuti angka yang dilaporkan: bahan berkurang sebesar bahan, hasil bertambah sebesar hasil.'] },
  { v: '3.5.1', lama: '3.13', tgl: '2026-12-17', jenis: 'Fitur', isi: [
    'Form laporan dibuat mirip aplikasi B: tim ditambah lewat satu lembar (nama tim, jam mulai & selesai, centang anggota). Nama yang sudah dipakai tim lain diberi tanda "di Tim X". Jam dipilih per 30 menit.',
    'Setiap blok punya pilihan Produk jadi | Bahan baku. Bahan baku memilih kedatangan yang Ready, lalu tier dipilih lewat kotak-kotak per kedatangan (tier yang sudah dipakai tim lain atau laporan lain diberi tanda).',
    'Produk jadi: batch dipilih lewat kotak per 1 ton, sisa di bawah 1 ton dipilih per 25 kg, plus Kategori stiker per batch dan tombol Pilih semua.',
    'Forklift, Inner, Jumlah inner, Sak polos dan Jumlah sak polos tampil langsung di kartu tim, dengan saran isian dari laporan sebelumnya.',
    'Menu Admin: Data | Laporan | + | Roster. Halaman Laporan untuk Admin dan Master punya kartu "Laporan harian" dengan tanggal dan tombol Buka laporan, plus status laporan tanggal itu.',
    'Roster bisa dilihat Admin dan Captain (lihat saja). Nama baru tetap cukup diketik di laporan dan disetujui Master.'] },
  { v: '3.4.6', lama: '3.12', tgl: '2026-12-16', jenis: 'Fitur', isi: [
    'HP dan laptop dengan akun sama cepat sinkron: selama aplikasi tampil di layar, perubahan dicek sekitar tiap 1 menit dan langsung saat jendela diklik. Setelah 10 menit tanpa perubahan, cek melambat ke tiap 3 menit, lalu cepat lagi begitu ada perubahan.',
    'Server lebih ringan saat menyimpan: rumus ditulis sekaligus per kolom, baris terakhir tabel dan cek data ganda tidak lagi membaca tabel penuh, dan Log tidak dibaca ulang setiap laporan.',
    'Sheet Sync (penanda anti-kirim-ganda) dirapikan setiap malam: baris lebih dari 60 hari dihapus, supaya kirim data tidak makin lambat dari bulan ke bulan.'] },
  { v: '3.4.5', lama: '3.11.0', tgl: '2026-12-16', jenis: 'Fitur', isi: [
    'Draft laporan baru tersimpan juga di server (tab baru "Draft Laporan", satu draft per akun), sekitar 15 detik setelah berhenti mengetik dan saat keluar dari form.',
    'Buka form laporan di perangkat lain dengan akun yang sama: draft yang lebih baru otomatis dilanjutkan ("Draft dilanjutkan dari HP Android, diubah 14.20").',
    'Setelah laporan dikirim atau form dikosongkan, draft di server ikut dihapus, jadi perangkat lain mulai dari form baru.',
    'Draft tidak masuk sheet Laporan: tidak mengurangi stok dan tidak masuk KPI. Draft Edit laporan tetap hanya di perangkat.'] },
  { v: '3.4.4', lama: '3.10.0', tgl: '2026-12-16', jenis: 'Fitur', isi: [
    'Roster: "+ Tambah nama" bisa banyak nama sekaligus, satu nama per baris (bisa tempel dari WhatsApp/Excel). Pratinjau menunjukkan jumlah nama baru; nama yang sudah ada dan nama ganda dilewati.',
    'Roster: tombol "Pilih beberapa" untuk mencentang banyak nama (ada "Pilih semua"), lalu Aktifkan atau Nonaktifkan sekaligus.',
    'Roster: tombol "Setujui semua" untuk nama baru dari laporan.'] },
  { v: '3.4.3', lama: '3.9.0', tgl: '2026-12-16', jenis: 'Fitur', isi: [
    'Menu baru Master data (khusus Master): Master produk dan Roster.',
    'Master produk: daftar produk/bahan baku beserta kategori, target bawaan (4/2/1 ton), dan isi sak. Bisa diisi sekali dari nama yang sudah pernah dipakai. Setelah diisi, pilihan produk di semua input hanya dari daftar ini, dan laporan memberi peringatan bila produk belum ada di master.',
    'Roster: nama yang diketik manual di laporan otomatis masuk sebagai "nama baru". Master bisa menyetujui, menolak, mengganti nama, menggabungkan nama ganda, atau menonaktifkan. Ganti nama dan gabung ikut mengubah nama di laporan lama, jadi riwayat KPI tetap satu orang. Nama tidak pernah dihapus.',
    'PDF laporan harian (Master): tombol "Cetak PDF" di rincian laporan Final dan di pencarian tanggal Laporan. Berisi semua laporan Final tanggal itu (format seperti aplikasi B) dan tersimpan di folder Drive "Gudang Rebagging - PDF / Laporan Harian".',
    'Rekap PDF (Master): tombol "Rekap PDF" di Dashboard, sesuai periode dan filter yang dipilih. Tersimpan di folder "Gudang Rebagging - PDF / Rekap".',
    'Backup otomatis setiap malam (±01.00): salinan spreadsheet disimpan 30 hari, backup tanggal 1 setiap bulan disimpan seterusnya, di folder "Gudang Rebagging - Backup".',
    'Histori: 20 catatan per halaman. Catatan yang lebih lama dari 30 hari dihapus otomatis setiap malam.',
    'Antrean kirim: 20 per halaman, yang sudah terkirim hanya ditampilkan 30 hari terakhir.'] },
  { v: '3.4.2', lama: '3.8.3', tgl: '2026-12-16', jenis: 'Perbaikan', isi: [
    'Buka aplikasi jauh lebih cepat: server mencatat kapan setiap tabel berubah, jadi HP hanya mengambil tabel yang berubah sejak terakhir dimuat (dulu selalu 25 tabel).',
    'Saat aplikasi kembali ke layar, perubahan dari pengguna lain ikut dimuat (hanya yang berubah).',
    'Tulisan status jujur: "Mengirim…" hanya saat ada data dikirim, selain itu "Memuat data…". Aplikasi tetap bisa dipakai selama memuat.',
    'Menu Akun → "Waktu permintaan terakhir": lama setiap permintaan dalam detik (total dan kerja server).',
    'Tombol "Muat ulang data" tetap mengambil semua tabel. Muat ulang penuh juga berjalan otomatis seminggu sekali, untuk menangkap data yang diubah langsung di spreadsheet.'] },
  { v: '3.4.1', lama: '3.8.2', tgl: '2026-12-16', jenis: 'Perbaikan', isi: [
    'Kirim data jauh lebih cepat: data langsung dikirim dan tampil "Terkirim" begitu server menerima. Setelah itu hanya data yang berubah yang dimuat ulang (dulu semua tabel dimuat ulang setiap kali kirim).',
    'Server membaca setiap sheet cukup sekali per permintaan.',
    'Sesi login 30 hari: setelah sekali login Google, HP tidak perlu login ulang setiap jam. Akun yang dinonaktifkan Master tetap langsung tidak bisa masuk.'] },
  { v: '3.3.4', lama: '3.8.1', tgl: '2026-12-15', jenis: 'Perbaikan', isi: [
    'Riwayat rebagging (Stok → Produksi) dan riwayat pemakaian (Stok → Bahan baku) dikelompokkan per tanggal dengan total qtt. Ketuk tanggal untuk melihat rincian tim hari itu.'] },
  { v: '3.3.3', lama: '3.8.0', tgl: '2026-12-15', jenis: 'Fitur', isi: [
    'Laporan: setiap tim punya pilihan Jenis kerja, "Rebagging produk" atau "Pekerjaan lain" (mis. sortir sak). Tim pekerjaan lain cukup diisi nama pekerjaan, skema, dan personel, tanpa baris produk.',
    'Tim pekerjaan lain tidak masuk target dan KPI produktivitas. Di rincian laporan tampil sebagai "Pekerjaan lain".',
    'Kolom baru PekerjaanTim di sheet Tim (ditambahkan otomatis).'] },
  { v: '3.3.2', lama: '3.7.3', tgl: '2026-12-15', jenis: 'Perbaikan', isi: [
    'Menu samping di laptop bisa digulir, jadi menu di bawah Kedatangan bahan (Karung, KPI, dll.) terlihat.',
    'Shift/line batch pindahan aplikasi A tidak lagi tampil sebagai tanggal mentah ("MON FEB 02 2026 …"), tetapi kembali seperti aslinya (mis. 2/2).'] },
  { v: '3.3.1', lama: '3.7.2', tgl: '2026-12-15', jenis: 'Perbaikan', isi: [
    'Stok → Produksi: ketuk nama produk untuk melihat riwayat rebagging (tanggal, tim, divisi, qtt, batch asal, hasil, status laporan) dan daftar batch beserta sisanya.',
    'Stok → Bahan baku: ketuk nama bahan untuk melihat riwayat pemakaian JB/tier per laporan dan daftar kedatangan beserta JB yang tersisa.',
    'Edit laporan: batch curah yang dulu diambil otomatis dihitung ulang sesuai bahan yang baru.',
    'Review laporan: peringatan jika total batch yang dipilih tidak sama dengan bahan.'] },
  { v: '3.2.7', lama: '3.7.1', tgl: '2026-12-14', jenis: 'Perbaikan', isi: [
    'Divisi utama "Opersak" sekarang bernama "Rebagging" (data lama otomatis ikut).',
    'Tim divisi lain (Granul, Supply, CRF, dll.) tidak wajib mengisi nama personel.'] },
  { v: '3.2.6', lama: '3.7.0', tgl: '2026-12-14', jenis: 'Fitur', isi: [
    'Divisi per tim (diisi Master): Opersak (bawaan), Granul, Supply, CRF, atau divisi lain baru. Tim divisi lain mengurangi stok tetapi tidak masuk KPI dan target. Dashboard punya filter divisi.',
    'Target per tim: 4 ton/orang/hari (bawaan), 2 atau 1 ton. Bahan baku wajib memilih 2 atau 1 ton; produk boleh diturunkan dengan keterangan. Tim 2/1 ton: tercapai → Harian, tidak tercapai → Training (otomatis saat kirim). Tim ini tidak masuk KPI produktivitas, losses tetap dihitung.',
    'Personel: ketuk nama untuk menandai Training atau Pekerjaan lain (dengan keterangan). Keduanya hadir tetapi tidak dihitung target.',
    'Lembur: jam di luar 07:00–16:00 dikurangi istirahat lembur (bawaan 1 jam, bisa diubah). Target tim bertambah jam lembur × 500 kg/orang (4 ton ÷ 8 jam efektif).',
    'Simpanan bahan: kolom "Disimpan (kg)" untuk sisa di bawah 1 sak. Besoknya bisa dipakai lewat "Simpanan dipakai". Simpanan tidak dihitung losses sampai dihapus Master (menu Stok → Simpanan).',
    'Termasuk versi 3.6.0 (stok akhir per produk dan curah CRH otomatis FIFO).'] },
  { v: '3.2.5', lama: '3.6.0', tgl: '2026-12-14', jenis: 'Fitur', isi: [
    'Laporan: setiap baris produk menampilkan stok akhir produk itu (semua batch dijumlahkan, dikurangi yang sudah direbagging).',
    'Curah (CRH): tidak perlu memilih batch. Saat kirim, bahan diambil otomatis dari batch curah tertua (FIFO); rinciannya tampil di layar Review.',
    'Batch selain curah tetap bisa dipilih manual seperti biasa (untuk stiker QC per batch).'] },
  { v: '3.2.4', lama: '3.5.0', tgl: '2026-12-14', jenis: 'Fitur', isi: [
    'Alur laporan baru: Draft (di HP, belum dikirim) → Terkirim (menunggu keputusan Master) → Final (diputuskan Master).',
    'Sebelum kirim ada layar Review: ringkasan per tim, produk, batch/JB, losses, dan peringatan jika batch belum dipilih.',
    'Master: tombol Final atau Kembalikan (dengan catatan) di rincian laporan. Penulis memperbaiki laporan yang dikembalikan lalu kirim ulang.',
    'Laporan Final hanya bisa diedit Master dengan keterangan. KPI memakai laporan Final; dashboard menandai hasil yang belum Final.',
    'Kolom baru CatatanMaster di sheet Laporan (ditambahkan otomatis).'] },
  { v: '3.2.3', lama: '3.4.0', tgl: '2026-12-14', jenis: 'Fitur', isi: [
    'Laporan: kolom "Jadi produk" untuk hasil yang namanya beda dari bahan (mis. INABOR10 direbagging jadi INABOR10 BGA). Batch tetap dipilih dari produk bahan, dashboard memakai nama hasil.',
    'Saat simpan laporan, aplikasi mengingatkan jika batch produksi belum dipilih padahal stoknya ada (tanpa batch, stok tidak berkurang).'] },
  { v: '3.2.2', lama: '3.3.0', tgl: '2026-12-14', jenis: 'Fitur', isi: [
    'Input laporan harian: satu tim per halaman (tab Tim A | Tim B | …) dengan tombol tim sebelumnya/berikutnya. Ringkasan dan karung tetap untuk seluruh laporan.',
    'Rincian laporan juga satu tim per halaman.',
    'Skema tim jadi 3 pilihan: Borongan, Harian, Training.',
    'Master bisa menyetujui laporan langsung dari rinciannya (tombol "Setujui laporan ini").',
    'Edit laporan terkirim (khusus Master): tombol "Edit laporan" di rincian, wajib isi alasan. Versi lama tidak dihapus (Status Diganti di sheet Laporan), versi baru menggantikannya di semua hitungan: stok batch/JB, karung, KPI. Foreman dan persetujuan ikut versi lama.'] },
  { v: '3.2.1', lama: '3.2.0', tgl: '2026-12-14', jenis: 'Fitur', isi: [
    'Karung: Master bisa Ubah atau Hapus jumlah karung diambil/tambahan yang salah (Riwayat → Ubah/Hapus). Wajib isi alasan.',
    'Koreksi tidak menghapus catatan lama: tercatat sebagai baris baru (Jenis KOREKSI) beserta alasan dan nama Master, juga di Histori.',
    'Pekerjaan karung yang salah input dan belum dipakai di laporan bisa dibatalkan (Status BATAL, tidak masuk KPI).'] },
  { v: '3.1.3', lama: '3.1.0', tgl: '2026-12-13', jenis: 'Fitur', isi: [
    'Tampilan baru "Panen Emas" sesuai logo URP Agro Industry: hijau tua + oranye, mode cerah dan mode gelap.',
    'Logo URP tampil di menu samping, bilah atas, dan layar login.',
    'Hiasan di laptop: banner judul dengan daun dan gelombang oranye, siluet tanaman di menu samping.',
    'Ikon aplikasi baru (RB + tunas + gelombang Panen Emas).'] },
  { v: '3.1.2', lama: '3.0.1', tgl: '2026-12-13', jenis: 'Perbaikan', isi: [
    'Pilihan yang aktif (shift 1/2, status, tab) kini berwarna gelap dengan tulisan putih supaya jelas terlihat di lapangan.'] },
  { v: '3.1.1', lama: '3.0.0', tgl: '2026-12-13', jenis: 'Besar', isi: [
    'Tab baru di spreadsheet (dibuat otomatis): Karung Pekerjaan, Karung Mutasi, Sortir, Sortir BAST, Opname.',
    'Pekerjaan karung per jenis karung (bisa dipakai beberapa produk): Master buka, tambah, tutup dengan BAST. Input ton atau lembar, isi sak 25/50 kg.',
    'Laporan harian: pilih pekerjaan karung per produk (otomatis jika hanya satu), karung rusak, sortir sak FG → sablon dan sak bekas → produksi.',
    'Halaman Karung & sortir: sisa per pekerjaan, BAST sortir, opname bulanan.',
    'KPI 1 (akurasi karung), 4 (rusak + hilang), 5 (sortir layak, akumulatif) dan 6 (opname) dihitung otomatis. KPI 6 sudah ACC: "Akurasi stok karung dan FG menunggu rebagging di area Opersak".'] },
  { v: '2.2.6', lama: '2.3.0', tgl: '2026-12-13', jenis: 'Fitur', isi: [
    'Peran baru: Viewer tanpa login (daftar siap rebagging), Captain (lihat semua termasuk KPI, tanpa input).',
    'Admin: daftar siap rebagging + laporan harian + catatan.',
    'Input produksi, kedatangan, dan QC khusus Master (dikunci juga di server).',
    'Halaman Siap rebagging: batch SB & FG sak sementara + bahan baku Ready; yang sudah direbagging ditandai.',
    'Pemilih batch/JB di laporan menampilkan yang sudah direbagging (ditandai, tidak bisa dipilih).'] },
  { v: '2.2.5', lama: '2.2.2', tgl: '2026-12-13', jenis: 'Perbaikan', isi: [
    'Layar putih saat refresh diperbaiki: file versi lama dan baru tidak lagi tercampur.',
    'Aplikasi selalu mengambil file terbaru saat ada sinyal; file tersimpan dipakai hanya saat offline.',
    'Jika aplikasi gagal dimuat, muncul tombol "Muat ulang versi terbaru" (antrean data tetap aman).'] },
  { v: '2.2.4', lama: '2.2.1', tgl: '2026-12-13', jenis: 'Perbaikan', isi: [
    'Tulisan versi disatukan: menu, halaman Akun, dan Apps Script memakai nomor yang sama.',
    'Halaman Riwayat versi (menu Akun).'] },
  { v: '2.2.3', lama: '2.2.0', tgl: '2026-12-13', jenis: 'Fitur', isi: [
    'Ubah status QC batch (Pass / Reject / kembali Menunggu QC) dengan alasan, tercatat di Riwayat QC dan Histori.'] },
  { v: '2.2.2', lama: '2.1.1', tgl: '2026-12-13', jenis: 'Perbaikan', isi: [
    'Batas pindah data diubah ke 12 Des 2026 untuk uji paralel mulai 14 Des.'] },
  { v: '2.2.1', lama: '2.1.0', tgl: '2026-12-13', jenis: 'Fitur', isi: [
    'Halaman Laporan: cari tanggal, per bulan, detail laporan (tim, personel, batch, stiker, tier, catatan).',
    'Dashboard: rekap bertingkat per produk / per tanggal.',
    'Tombol Menu di HP untuk membuka semua halaman.',
    'Input produksi langsung pindah ke baris baru, total langsung terhitung.',
    'Kedatangan: isi Jumlah JB dulu, kode tier otomatis, Enter pindah JB.',
    'Riwayat menjadi Antrean kirim.',
    'Pindah data: batas tanggal (PINDAH_SAMPAI) dan tanggal data terakhir per sumber.',
    'Apps Script terpasang otomatis lewat GitHub (repo gudang-rebagging-script).'] },
  { v: '2.1.1', lama: '2.0.0', tgl: '2026-12-12', jenis: 'Besar', isi: [
    'Satu spreadsheet baru "Gudang Rebagging - Data Aplikasi" + skrip pindah data dari aplikasi A & B.',
    'Produksi & QC: input produksi (SB, FG sak baru, FG sak sementara), QC, tindakan reject, histori.',
    'Kedatangan bahan: berat semua JB wajib, status Ready/Pending oleh Master, riwayat tier.',
    'Pemilih batch di laporan memakai ID batch + stiker SBH/SBM/FGH/FGM.'] },
  { v: '1.2.2', lama: '1.3.0', tgl: '2026-12-11', jenis: 'Fitur', isi: ['Laporan memilih batch produksi dan JB/tier.'] },
  { v: '1.2.1', lama: '1.2.1', tgl: '2026-12-11', jenis: 'Perbaikan', isi: ['Nama produk/bahan tidak membedakan huruf besar-kecil.'] },
  { v: '1.1.3', lama: '1.2.0', tgl: '2026-12-10', jenis: 'Fitur', isi: ['KPI, persetujuan laporan, target produktivitas.'] },
  { v: '1.1.2', lama: '1.1.0', tgl: '2026-12-10', jenis: 'Fitur', isi: ['Dashboard, stok, mode gelap.'] },
  { v: '1.1.1', lama: '1.0.0', tgl: '2026-12-10', jenis: 'Besar', isi: ['Versi pertama: login Google, laporan harian, kedatangan, catatan, offline.'] }
];
const APP_BUILD = CHANGELOG[0].v;

const Versi = (() => {
  function page(el, ctx) {
    const srv = (ctx.boot && ctx.boot.versi) || '';
    const cls = { Besar: 'bad', Fitur: 'ok', Perbaikan: '' };
    el.innerHTML = `<div class="view form-wrap">
      <div class="view-head"><h1>Riwayat versi</h1><p>Aplikasi v${esc(APP_BUILD)}${srv ? ` · Apps Script v${esc(srv)}` : ''}${srv && srv !== APP_BUILD ? ' <span class="badge warn">berbeda, muat ulang aplikasi</span>' : ''}</p></div>
      <div class="card"><p class="small muted" style="margin:0">Nomor versi X.Y.Z: <b>X</b> perubahan besar, <b>Y</b> urutan tanggal pemasangan, <b>Z</b> pemasangan ke berapa pada tanggal itu. Contoh 3.12.4 = tanggal ke-12, pemasangan ke-4 hari itu.</p></div>
      <div class="card ver-list">${CHANGELOG.map((c) => `<details class="ver"><summary><b>v${esc(c.v)}</b><span class="small muted">${fmt.date(c.tgl)}${c.lama ? ` · dulu ${esc(c.lama)}` : ''}</span><span class="badge ${cls[c.jenis] || ''}">${esc(c.jenis)}</span></summary>
        <ul class="small">${c.isi.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>`).join('')}</div>
    </div>`;
  }
  return { page };
})();
