/* ============================================================
   FILE: data.js — Olah data cache menjadi angka dashboard & stok
   ------------------------------------------------------------
   SEMUA angka dihitung dari transaksi; tidak ada stok yang diketik manual.

   Sumber rebagging (hasil, bahan, losses):
     - Sebelum tanggal laporan harian pertama → sheet Rebagging_Log (data historis)
     - Sejak laporan harian pertama          → Laporan + Tim + Blok (daily report)
     Ini mencegah data terhitung dua kali jika Rebagging_Log juga berisi rekap
     dari daily report. (Asumsi — bisa diubah di CUTOVER_MODE di bawah.)

   Target harian = jumlah personel hadir × TARGET_KG_PER_ORANG
   (sama dengan rumus file "Dashboard Monitor Rebagging": man power × 4.000).
   ============================================================ */
const Data = (() => {
  let TARGET_KG_PER_ORANG = 4000;          // bawaan jika tab PWA_Target belum ada
  let targets = [];                         // [{dari:'2026-01-01', kg:4000}] urut naik
  let BATAS_LOSSES = 0.001;                 // 3.22.2: batas losses = target KPI losses (boot.batasLosses / tab KPI)
  function setBatas(v) { const x = Number(v); if (x > 0 && x < 1) BATAS_LOSSES = x; }
  /** Riwayat target dari tab PWA_Target (+ antrean yang belum terkirim). */
  function setTargets(rows) {
    targets = (rows || []).filter((r) => r.BerlakuMulai && toNum(r.TargetKgPerOrangHari) > 0)
      .map((r) => ({ dari: String(r.BerlakuMulai).slice(0, 10), kg: toNum(r.TargetKgPerOrangHari), catatan: r.Catatan, oleh: r.Oleh }))
      .sort((a, b) => a.dari.localeCompare(b.dari));
  }
  function targetFor(date) {
    let kg = TARGET_KG_PER_ORANG;
    for (const t of targets) { if (t.dari <= date) kg = t.kg; else break; }
    return kg;
  }
  const KELUAR_TANPA_LOSSES = ['supply'];   // divisi yang sisa bahannya keluar ke produksi (sama dengan RIWAYAT_BAHAN_SAMA_HASIL di server)
  const CUTOVER_MODE = 'auto';   // 'auto' | 'blok-saja' | 'log-saja'

  const d10 = (v) => String(v || '').slice(0, 10);

  function index(rows, key) { const m = {}; rows.forEach((r) => { m[r[key]] = r; }); return m; }

  // ---------------------------------------------------------------- 3.7.0 aturan target
  //   Divisi per tim (kosong = Rebagging, dulu bernama Opersak). Divisi lain: stok berkurang, tapi tidak masuk KPI & target.
  //   Target tim (ton/orang/hari): 4 (bawaan produk) · 2 / 1 (bahan baku atau penanganan khusus).
  //     Tim 2/1 ton dan personel Training / "pekerjaan lain" tidak masuk KPI produktivitas. Losses tetap dihitung.
  //   Jam normal Shift 1 07:00–16:00, Shift 2 16:00–01:00 (istirahat 1 jam → 8 jam efektif). Di luar itu = lembur − istirahat lembur;
  //     target bertambah jam lembur × (target/orang/hari ÷ 8) per orang.
  const UTAMA = 'Rebagging';   // 3.7.1: divisi utama (dulu "Opersak")
  const isUtama = (v) => !String(v || '').trim() || /^(opersak|rebagging)$/i.test(String(v).trim());
  const DIVISI = [UTAMA, 'Granul', 'Supply', 'CRF'];
  const JAM_EFEKTIF = 8;
  function divisiOf(tm, l) { const v = String((tm && tm.Divisi) || (l && l.Divisi) || '').trim(); return isUtama(v) ? UTAMA : v; }
  /** Target tim dalam ton/orang/hari. Data lama yang tertulis dalam kg (mis. 4000) ikut dibaca. */
  function targetTon(tm) {
    const v = toNum(tm && tm.Target);
    if (v >= 100) return v / 1000;
    return v > 0 && v < 4 ? v : 4;
  }
  const menit = (v) => { const m = String(v || '').match(/(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
  /** 3.16: jam normal per shift (9 jam termasuk istirahat 1 jam). Mulai sebelum 12:00 = Shift 1 07:00–16:00,
      selain itu Shift 2 16:00–01:00 (lewat tengah malam). */
  const shiftJendela = (a) => { const w0 = a < 12 * 60 ? 7 * 60 : 16 * 60; return [w0, w0 + 9 * 60]; };
  const shiftNo = (mulai) => { const a = menit(mulai); return a === null ? 1 : a < 12 * 60 ? 1 : 2; };
  /** Lama kerja dalam menit; jam selesai lebih kecil dari jam mulai = hari berikutnya. */
  function durasi(mulai, selesai) { const a = menit(mulai), b = menit(selesai); if (a === null || b === null) return 0; return ((b - a) + 24 * 60) % (24 * 60); }
  /** Jam di luar jam normal shiftnya (belum dikurangi istirahat). */
  function jamLuar(mulai, selesai) {
    const a = menit(mulai); let b = menit(selesai);
    if (a === null || b === null) return 0;
    if (b <= a) b += 24 * 60;
    const [w0, w1] = shiftJendela(a);
    return (Math.max(0, b - Math.max(a, w1)) + Math.max(0, Math.min(b, w0) - a)) / 60;
  }
  /** Jam lembur efektif satu bagian (istirahat lembur kosong = 1 jam). */
  function jamLembur(g) {
    const luar = jamLuar(g.JamMulai, g.JamSelesai); if (!luar) return 0;
    const ist = g.IstirahatLembur === '' || g.IstirahatLembur === undefined || g.IstirahatLembur === null ? 1 : toNum(g.IstirahatLembur);
    return Math.max(0, Math.round((luar - ist) * 100) / 100);
  }
  const isTraining = (o) => String(o.Tipe || '').toLowerCase() === 'training';
  const isLain = (o) => !!String(o.Pekerjaan || '').trim();
  /**
   * Target satu tim. bagian = [{ JamMulai, JamSelesai, IstirahatLembur, orang:[{Nama,Tipe,Pekerjaan}] }].
   * kgOrang = target kg/orang/hari untuk tim ini. Hasil: { kg, orang (dihitung), nama:Set, lembur (orang·jam), lain, training }
   */
  /** 3.13.1: jam kerja efektif dari lama kerja (jam). Istirahat 1 jam setelah 5 jam kerja; 9 jam = 8 jam efektif. */
  const kerjaEfektif = (j) => (j <= 5 ? j : j <= 6 ? 5 : Math.min(JAM_EFEKTIF, j - 1));
  /** 3.13.1: orang pulang awal = JamPulang diisi dan lebih awal dari jam selesai bagiannya. */
  function pulangAwal(g, o) {
    const p = String((o && o.JamPulang) || '').trim(); if (!p || !g || !g.JamMulai) return false;
    const dp = durasi(g.JamMulai, p), ds = g.JamSelesai ? durasi(g.JamMulai, g.JamSelesai) : 24 * 60;
    return dp > 0 && dp < ds;
  }
  /** 3.13.1: bagian hari kerja normal seorang anggota (1 = penuh 8 jam). Pulang awal 07:00→12:00 = 5/8. */
  function faktorOrang(g, o) {
    if (!pulangAwal(g, o)) return 1;
    return Math.max(0, Math.min(1, kerjaEfektif(durasi(g.JamMulai, o.JamPulang) / 60) / JAM_EFEKTIF));
  }
  /** 3.13.1: daftar bagian satu tim dari baris Kehadiran + Blok. Bagian tanpa anggota memakai jam yang disimpan di Blok
      (kolom Bagian/JamMulai/JamSelesai/IstirahatLembur); data lama tanpa kolom itu tetap terbaca seperti dulu. */
  function bagianTim(had, bloks) {
    const ids = [...new Set((had || []).map((x) => x.IDBagian).concat((bloks || []).map((x) => x.IDBagian)).filter((x) => x !== undefined && x !== null))];
    return ids.map((id, j) => {
      const h = (had || []).filter((x) => x.IDBagian === id), b = (bloks || []).filter((x) => x.IDBagian === id);
      const src = h[0] && (h[0].JamMulai || !b[0] || !b[0].JamMulai) ? h[0] : b[0] || {};
      return { IDBagian: id, Bagian: toNum((h[0] || {}).Bagian) || toNum((b[0] || {}).Bagian) || j + 1, JamMulai: src.JamMulai || '', JamSelesai: src.JamSelesai || '',
        IstirahatLembur: src.IstirahatLembur ?? '', JamLembur: (h[0] || {}).JamLembur || '', orang: h, blok: b };
    }).sort((x, y) => x.Bagian - y.Bagian);
  }
  function timTarget(kgOrang, bagian) {
    const per = {}, fak = {}; let lain = 0, training = 0;
    (bagian || []).forEach((g) => {
      const lb = jamLembur(g);
      (g.orang || []).forEach((o) => {
        const n = String(o.Nama || '').trim(); if (!n) return;
        if (isLain(o)) { lain++; return; }
        if (isTraining(o)) { training++; return; }
        const pa = pulangAwal(g, o);
        per[n] = (per[n] || 0) + (pa ? jamLembur({ ...g, JamSelesai: o.JamPulang }) : lb);
        fak[n] = Math.min(fak[n] === undefined ? 1 : fak[n], faktorOrang(g, o));
      });
    });
    const nama = new Set(Object.keys(per));
    const lembur = Object.values(per).reduce((s, x) => s + x, 0);
    const hari = Object.values(fak).reduce((s, x) => s + x, 0);   // orang·hari penuh (pulang awal dihitung sebagian)
    return { kg: hari * kgOrang + lembur * kgOrang / JAM_EFEKTIF, orang: nama.size, nama, lembur, lain, training, fak };
  }
  /** Tim masuk KPI produktivitas: divisi Rebagging, target 4 ton, skema bukan Training. */
  const timKpi = (tm, l) => divisiOf(tm, l) === UTAMA && targetTon(tm) >= 4 && String(tm.Skema || '').toLowerCase() !== 'training' && !String(tm.PekerjaanTim || '').trim();   // 3.8.0: tim pekerjaan lain tidak masuk KPI

  /** Baris rebagging terpadu: {Tanggal, Produk, NamaTim, Divisi, Jenis, bahan, hasil, simpan, kpi, src}
      bahan = bahan dikerjakan − disimpan (simpanan belum dihitung losses). Simpanan yang dihapus Master = baris losses. */
  function rebagRows(t) {
    const lap = index(t.laporan, 'IDLaporan');
    const tim = index(t.tim, 'IDTim');
    const blokById = index(t.blok, 'IDBlok');
    const blok = t.blok.map((b) => {
      const tm = tim[b.IDTim] || {}; const l = lap[tm.IDLaporan] || {};
      const simpan = toNum(b.SisaSimpan);
      return { Tanggal: d10(l.Tanggal), Produk: prodKey(b.ProdukHasil || b.Produk), NamaTim: tm.NamaTim || '-', Divisi: divisiOf(tm, l), Jenis: b.Jenis || '',
        IDLaporan: tm.IDLaporan, IDBlok: b.IDBlok, Bahan: prodKey(b.Produk), bb: String(b.Jenis || '').toLowerCase() === 'bahan baku',
        bahan: toNum(b.QttBahan) - simpan, hasil: toNum(b.QttHasil), simpan, kpi: timKpi(tm, l), src: 'laporan', keluar: 0,
        excess: toNum(b.QttBahan) > 0 && toNum(b.QttHasil) > toNum(b.QttBahan) + 0.001 ? toNum(b.QttHasil) - toNum(b.QttBahan) : 0, KetExcess: b.KetExcess || '' };   // 3.13.1
    }).filter((r) => r.Tanggal);
    // 22 Des: tim Supply hanya merebagging sebagian; sisanya keluar ke produksi sebagai bahan, bukan losses.
    //   Untuk hitungan rebagging bahan = hasil; r.keluar menyimpan selisihnya. Laporan, stok, dan batch tetap apa adanya.
    blok.forEach((r) => { if (!r.bb && KELUAR_TANPA_LOSSES.includes(String(r.Divisi).toLowerCase()) && r.hasil < r.bahan) { r.keluar = r.bahan - r.hasil; r.bahan = r.hasil; } });
    const saldo = saldoExcess(blok, t.simpananHapus);   // 3.15: r.tutup = losses yang ditutup saldo excess bahan baku
    (t.simpananHapus || []).forEach((x) => {
      const b = blokById[x.IDBlokAsal]; if (!b) return;
      const tm = tim[b.IDTim] || {}; const l = lap[tm.IDLaporan] || {};
      const tg = d10(x.Waktu) || d10(l.Tanggal); if (!tg) return;
      blok.push({ Tanggal: tg, Produk: prodKey(b.ProdukHasil || b.Produk), NamaTim: tm.NamaTim || '-', Divisi: divisiOf(tm, l), Jenis: 'Simpanan dihapus',
        IDLaporan: tm.IDLaporan, bahan: toNum(x.Qtt), hasil: 0, simpan: 0, kpi: false, src: 'simpanan' });
    });
    const log = (t.rebaggingLog || []).map((r) => ({
      Tanggal: d10(r['Tanggal Rebagging']), Produk: prodKey(r.Produk), NamaTim: '-', Divisi: UTAMA, Jenis: '',
      bahan: toNum(r['Bahan (Kg)']), hasil: toNum(r['Hasil (Kg)']), simpan: 0, kpi: true, src: 'log'
    })).filter((r) => r.Tanggal);

    if (CUTOVER_MODE === 'blok-saja') return { rows: blok, cutover: null, saldo };
    if (CUTOVER_MODE === 'log-saja') return { rows: log, cutover: null, saldo };
    const cutover = blok.length ? blok.reduce((m, r) => (r.Tanggal < m ? r.Tanggal : m), '9999') : null;
    const rows = cutover ? log.filter((r) => r.Tanggal < cutover).concat(blok) : log;
    return { rows, cutover, saldo };
  }

  /** 3.28-p1: hasil per anggota, hanya tim Rebagging target 4 ton (timKpi). Laporan mencatat hasil per tim, jadi
      hasil tiap orang = hasil tim hari itu dibagi rata jumlah anggota yang dihitung (tanpa Training / pekerjaan lain).
      rows = baris rebagRows yang sudah disaring (periode, produk, tim). Hasil diurutkan rata-rata kg per hari kerja.
      Nama yang sebenarnya divisi/bagian (mis. "Produksi", "Supply") tidak dihitung sebagai orang. */
  const BUKAN_ORANG = ['produksi', 'supply', 'granul', 'crf', 'rebagging', 'opersak', 'gudang', 'qc', 'lab', 'lainnya', '-'];
  function perAnggota(t, rows) {
    const lap = index(t.laporan, 'IDLaporan');
    const hasilTim = new Map();
    rows.forEach((r) => { if (r.src !== 'laporan' || !r.kpi || r.bb) return; const k = r.IDLaporan + '|' + r.NamaTim; hasilTim.set(k, (hasilTim.get(k) || 0) + r.hasil); });
    const bag = groupBy(t.kehadiran, (k) => k.IDTim), out = new Map();
    t.tim.forEach((tm) => {
      const k = tm.IDLaporan + '|' + (tm.NamaTim || '-'); if (!hasilTim.has(k)) return;
      const l = lap[tm.IDLaporan]; if (!l || !timKpi(tm, l)) return;
      const nama = new Map(), fk = new Map(), plg = new Map();
      (bag.get(tm.IDTim) || []).forEach((o) => { const n = String(o.Nama || '').trim().replace(/\s+/g, ' '); if (!n || isLain(o) || isTraining(o) || BUKAN_ORANG.includes(n.toLowerCase())) return;
        const key = n.toLowerCase(), g = { JamMulai: o.JamMulai, JamSelesai: o.JamSelesai };
        nama.set(key, n); fk.set(key, Math.min(fk.has(key) ? fk.get(key) : 1, faktorOrang(g, o)));   // 3.13.1: pulang awal → bagian hasil sesuai jam kerja
        if (pulangAwal(g, o)) plg.set(key, String(o.JamPulang).slice(0, 5)); });
      if (!nama.size) return;
      const sumF = [...fk.values()].reduce((s, x) => s + x, 0) || nama.size, tgl = d10(l.Tanggal);
      nama.forEach((n, key) => {
        const f = fk.get(key), kg = hasilTim.get(k) * f / sumF;
        const a = out.get(key) || { nama: n, tot: 0, hari: new Set(), hk: 0, pulang: 0, tim: new Map(), per: [] };
        a.tot += kg; a.hari.add(tgl); a.hk += f; if (plg.has(key)) a.pulang++; a.tim.set(tm.NamaTim || '-', (a.tim.get(tm.NamaTim || '-') || 0) + 1);
        a.per.push({ tgl, kg, tim: tm.NamaTim || '-', n: nama.size, hasilTim: hasilTim.get(k), IDLaporan: tm.IDLaporan, pulang: plg.get(key) || '', f });
        out.set(key, a);
      });
    });
    // 3.13.1: rata-rata per hari kerja penuh (8 jam). Tanpa pulang awal hk = jumlah hari, jadi angka lama tidak berubah.
    return [...out.values()].map((a) => ({ ...a, hari: a.hari.size, avg: a.tot / (a.hk || a.hari.size), timUtama: [...a.tim.entries()].sort((x, y) => y[1] - x[1]).map((x) => x[0]) }))
      .sort((a, b) => b.avg - a.avg || b.tot - a.tot);
  }

  /** Personel yang DIHITUNG untuk target per tanggal (dan per tim), beserta target kg-nya:
      { '2026-12-01': { all:Set, tim:{A:Set}, tgt:kg, timTgt:{A:kg}, lembur:orang·jam } }
      Hanya tim yang masuk KPI (lihat timKpi); Training & pekerjaan lain tidak dihitung. */
  function hadir(t) {
    const lap = index(t.laporan, 'IDLaporan');
    const bag = groupBy(t.kehadiran, (k) => k.IDTim);
    const out = {};
    t.tim.forEach((tm) => {
      const l = lap[tm.IDLaporan]; if (!l) return;
      const d = d10(l.Tanggal); if (!d) return;
      const ks = bag.get(tm.IDTim); if (!ks || !timKpi(tm, l)) return;
      const per = groupBy(ks, (k) => k.IDBagian || '-');
      const lama = !!String(tm.SumberLama || '').trim();   // data pindahan aplikasi lama: tanpa lembur (aturan 3.7.0 berlaku untuk input baru)
      const bagian = [...per.values()].map((rows) => ({ JamMulai: lama ? '' : rows[0].JamMulai, JamSelesai: lama ? '' : rows[0].JamSelesai, IstirahatLembur: rows[0].IstirahatLembur, orang: rows }));
      const x = timTarget(targetFor(d), bagian);
      const o = (out[d] = out[d] || { all: new Set(), tim: {}, tgt: 0, timTgt: {}, lembur: 0 });
      const n = tm.NamaTim || '-';
      x.nama.forEach((nm) => { o.all.add(nm); (o.tim[n] = o.tim[n] || new Set()).add(nm); });
      o.tgt += x.kg; o.timTgt[n] = (o.timTgt[n] || 0) + x.kg; o.lembur += x.lembur;
    });
    // 22 Des: target harian sebelum absensi ada di aplikasi (tab Target Lama, dari laporan PDF; tim Rebagging 4 ton).
    //   Hanya untuk tanggal tanpa data kehadiran. Pembanding = HasilKpi (hasil tim 4 ton saja, tim harian tidak ikut).
    (t.targetLama || []).forEach((r) => {
      const d = d10(r.Tanggal), n = toNum(r.OrangHari), kg = toNum(r.TargetKg); if (!d || !(n > 0) || !(kg > 0)) return;
      if (out[d] && !out[d].lama) return;
      const o = (out[d] = out[d] || { all: new Set(), tim: {}, tgt: 0, timTgt: {}, lembur: 0, lama: true, n: 0, hasilKpi: 0 });
      o.n += n; o.tgt += kg; o.hasilKpi += toNum(r.HasilKpi);
      String(r.Anggota || '').split(',').map((x) => x.trim()).filter(Boolean).forEach((x) => o.all.add(x));
    });
    return out;
  }

  /** 3.15: saldo excess bahan baku (kadar/nama bahan sama). Urut tanggal; per hari: saldo + excess hari itu menutup losses hari itu,
      sisanya terbawa ke hari berikut. Reset tiap tahun (tutup buku) dan saat Master menghapus (simpananHapus IDBlokAsal = 'EXCESS|<bahan>').
      Mengisi r.tutup di baris blok dan mengembalikan saldo akhir per bahan. Hanya Master/Captain yang melihat losses setelah ditutup. */
  const EXC = 'EXCESS|';
  function saldoExcess(rows, hapus) {
    const byKey = groupBy(rows.filter((r) => r.bb && r.src === 'laporan' && r.Bahan), (r) => r.Bahan);
    const hps = groupBy((hapus || []).filter((x) => String(x.IDBlokAsal || '').startsWith(EXC)), (x) => String(x.IDBlokAsal).slice(EXC.length));
    const akhir = {};
    byKey.forEach((rr, key) => {
      const hp = (hps.get(key) || []).map((x) => d10(x.Waktu)).filter(Boolean).sort();
      const hari = [...groupBy(rr, (r) => r.Tanggal).entries()].sort((a, b) => a[0].localeCompare(b[0]));
      let saldo = 0, thn = '', sejak = '', hi = 0;
      hari.forEach(([tg, list]) => {
        while (hi < hp.length && hp[hi] < tg) { saldo = 0; hi++; }   // dihapus Master sebelum tanggal ini
        if (tg.slice(0, 4) !== thn) { thn = tg.slice(0, 4); saldo = 0; }
        const E = list.reduce((s, r) => s + (r.excess || 0), 0);
        let avail = saldo + E;
        list.forEach((r) => { r.tutup = 0; const ls = r.excess ? 0 : Math.max(0, r.bahan - r.hasil); const c = Math.min(ls, avail); if (c > 0) { r.tutup = c; avail -= c; } });
        if (avail > 0.001 && saldo <= 0.001) sejak = tg;
        saldo = avail > 0.001 ? avail : 0;
      });
      while (hi < hp.length) { saldo = 0; hi++; }
      if (saldo > 0.001) akhir[key] = { bahan: key, saldo, sejak };
    });
    return akhir;
  }
  let PAKAI_SALDO = false;   // diset App sesuai peran (Master/Captain)
  const setSaldo = (v) => { PAKAI_SALDO = !!v; };
  function sum(rows) {
    const b = rows.reduce((s, r) => s + r.bahan, 0), h = rows.reduce((s, r) => s + r.hasil, 0), ex = rows.reduce((s, r) => s + (r.excess || 0), 0);
    const tt = PAKAI_SALDO ? rows.reduce((s, r) => s + (r.tutup || 0), 0) : 0;
    const loss = b - h + ex - tt;   // 3.13.1: excess tidak mengurangi losses blok lain; 3.15: kecuali saldo excess bahan baku (Master)
    return { b, h, ex, tt, loss, pct: b ? loss / b : 0, n: rows.length };
  }

  /** Jumlah orang-hari yang dihitung (data lama: dari laporan PDF, satu orang di dua tim terhitung dua). */
  const orangHari = (h) => (h ? (h.lama ? h.n : h.all.size) : 0);
  /** Hasil pembanding target satu hari: tim KPI saja. Data lama memakai HasilKpi dari Target Lama. */
  const hasilKpiHari = (h, dayRows) => (h && h.lama ? h.hasilKpi : dayRows.filter((r) => r.kpi).reduce((s, r) => s + r.hasil, 0));

  /** Target sesuai filter. Hanya tim yang masuk KPI. Produk dipilih → target dibagi sesuai porsi hasil produk itu pada hari tsb. */
  function target(allRows, fRows, hd, f) {
    const days = new Set(fRows.map((r) => r.Tanggal));
    let tgt = 0, oh = 0, hasil = 0;
    if (f.divisi && !isUtama(f.divisi)) return { target: 0, orangHari: 0, hasil: 0, pct: null };
    days.forEach((d) => {
      const h = hd[d]; if (!h) return;
      if (h.lama && f.tim) return;   // data lama tidak dipisah per tim A–G
      let dayH = h.lama ? h.hasilKpi : fRows.filter((r) => r.Tanggal === d && r.kpi).reduce((s, r) => s + r.hasil, 0);
      const n = f.tim ? (h.tim[f.tim]?.size || 0) : orangHari(h);
      oh += n;
      let dayT = f.tim ? (h.timTgt[f.tim] || 0) : h.tgt;
      if (f.produk) {
        const dayRows = allRows.filter((r) => r.Tanggal === d && r.kpi && (!f.tim || r.NamaTim === f.tim));
        const tot = dayRows.reduce((s, r) => s + r.hasil, 0);
        const part = dayRows.filter((r) => r.Produk === prodKey(f.produk)).reduce((s, r) => s + r.hasil, 0);
        dayT = tot ? dayT * part / tot : 0;
        if (h.lama) dayH = tot ? dayH * part / tot : 0;
      }
      hasil += dayH; tgt += dayT;
    });
    // pencapaian hanya membandingkan hari yang punya data kehadiran (data historis tanpa absensi diabaikan)
    return { target: tgt, orangHari: oh, hasil, pct: tgt ? hasil / tgt : null };
  }

  /**
   * 3.7.0 · Simpanan bahan yang masih ada: [{ id (IDBlok asal), produk, tanggal, tim, simpan, sisa }]
   * pend = antrean HP; abaikanLaporan = ID laporan yang sedang diedit (pemakaiannya dianggap dilepas).
   */
  function simpanan(t, pend = [], abaikanLaporan) {
    const lap = index(t.laporan, 'IDLaporan'), tim = index(t.tim, 'IDTim');
    const m = {};
    const blokLaporan = (b) => (tim[b.IDTim] || {}).IDLaporan;
    t.blok.forEach((b) => {
      const q = toNum(b.SisaSimpan); if (q <= 0) return;
      const tm = tim[b.IDTim]; if (!tm) return;
      const l = lap[tm.IDLaporan] || {};
      if (abaikanLaporan && tm.IDLaporan === abaikanLaporan) return;
      m[b.IDBlok] = { id: b.IDBlok, produk: prodKey(b.Produk), tanggal: d10(l.Tanggal), tim: tm.NamaTim || '-', simpan: q, sisa: q };
    });
    const blokById = index(t.blok, 'IDBlok');
    (t.simpananPakai || []).forEach((x) => {
      const b = blokById[x.IDBlok]; if (abaikanLaporan && b && blokLaporan(b) === abaikanLaporan) return;
      if (m[x.IDBlokAsal]) m[x.IDBlokAsal].sisa -= toNum(x.Qtt);
    });
    (t.simpananHapus || []).forEach((x) => { if (m[x.IDBlokAsal]) m[x.IDBlokAsal].sisa -= toNum(x.Qtt); });
    pend.forEach((it) => {
      const d = it.data || {};
      if (it.type === 'simpanan_hapus' && m[d.IDBlokAsal]) m[d.IDBlokAsal].sisa = 0;
      if ((it.type === 'laporan_harian' || it.type === 'laporan_edit') && !(abaikanLaporan && d.IDLaporan === abaikanLaporan))
        (d.tim || []).forEach((tm) => (tm.bagian || []).forEach((g) => (g.blok || []).forEach((k) => (k.simpananPakai || []).forEach((x) => { if (m[x.IDBlokAsal]) m[x.IDBlokAsal].sisa -= toNum(x.Qtt); }))));
    });
    return Object.values(m).map((x) => ({ ...x, sisa: Math.max(0, Math.round(x.sisa * 1000) / 1000) })).filter((x) => x.sisa > 0.001)
      .sort((a, b) => a.tanggal.localeCompare(b.tanggal));
  }

  function filterRows(rows, f) {
    return rows.filter((r) => r.Tanggal >= f.dari && r.Tanggal <= f.sampai &&
      (!f.produk || r.Produk === prodKey(f.produk)) && (!f.tim || r.NamaTim === f.tim) && (!f.divisi || (isUtama(f.divisi) ? isUtama(r.Divisi) : r.Divisi === f.divisi)));
  }

  function groupBy(rows, keyFn) {
    const m = new Map();
    rows.forEach((r) => { const k = keyFn(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
    return m;
  }

  // ---------------------------------------------------------------- STOK
  // ---------------------------------------------------------------- BATCH PRODUKSI (tahap 6)
  /** Jenis hasil produksi: kombinasi Jenis + Kemasan + tanda sak sementara. */
  const JENIS = {
    SB: { label: 'SB (sak bekas, resting)', short: 'SB' },
    FG_BARU: { label: 'FG sak baru (siap kirim)', short: 'FG sak baru' },
    FG_SEMENTARA: { label: 'FG sak sementara (kehabisan sak)', short: 'FG sak sementara' }
  };
  const isDel = (r) => !!String(r.Dihapus || '').trim();
  /** 3.7.3: data pindahan aplikasi A — Shift/Line "1/2" terbaca Sheets sebagai tanggal ("SUN FEB 01 2026 …") → kembalikan ke "1/2". */
  const BLN = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  function fixSL(v) {
    const s = String(v || '').trim();
    const m = s.match(/^[A-Z]{3} ([A-Z]{3}) (\d{2}) \d{4} /i);
    if (m && BLN.includes(m[1].toUpperCase())) return `${+m[2]}/${BLN.indexOf(m[1].toUpperCase()) + 1}`;
    return s;
  }
  function jenisKey(r) {
    if (String(r.Jenis).toUpperCase() !== 'FG') return 'SB';
    return String(r.Kemasan).toUpperCase() === 'SAK BARU' ? 'FG_BARU' : 'FG_SEMENTARA';
  }

  /**
   * Semua batch produksi dengan sisa & status yang DIHITUNG (tidak disimpan di sheet).
   *   sisa   = Qtt − Σ BatchDiambil (yang Hitung-nya bukan TIDAK) − yang sedang di antrean HP
   *   status = Menunggu QC · Siap rebagging · Selesai · Reject · Rework · Reject dialihkan · FG siap kirim · Dialihkan ke FG
   * pend = item antrean HP (outbox) yang belum terkirim, supaya perubahan offline langsung terlihat.
   */
  /** 3.26: stiker lapangan otomatis: SB/FG + H (QC pass) / M (QC reject). Curah dan batch menunggu QC tanpa stiker. Sama dengan stikerAuto_ di Rework.gs. */
  function stikerAuto(r) {
    const qc = String(r.QC || '').toUpperCase(), sl = String(r['Shift/Line'] || r.Line || '').toUpperCase();
    if (/^CRH/.test(sl) || (qc !== 'PASS' && qc !== 'REJECT')) return '';
    return (String(r.Jenis).toUpperCase() === 'SB' ? 'SB' : 'FG') + (qc === 'PASS' ? 'H' : 'M');
  }
  function batches(t, pend = []) {
    const prod = (t.produksi || []).map((r) => ({ ...r }));
    const byId = {}; prod.forEach((r) => { byId[r.IDBatch] = r; });
    const ambil = {};
    const addAmbil = (id, q) => { if (id) ambil[id] = (ambil[id] || 0) + toNum(q); };
    (t.batchDiambil || []).forEach((x) => { if (String(x.Hitung).toUpperCase() !== 'TIDAK') addAmbil(x.IDBatch, x.QttDiambil); });
    pend.forEach((it) => {
      const d = it.data || {};
      if (it.type === 'laporan_harian' || it.type === 'laporan_edit') (d.tim || []).forEach((tm) => (tm.bagian || []).forEach((g) => (g.blok || []).forEach((k) => (k.batchDiambil || []).forEach((x) => addAmbil(x.IDBatch, x.QttDiambil)))));
      if (it.type === 'produksi') (d.baris || []).forEach((b, i) => {
        const crh = String(b.Line).toUpperCase() === 'CRH';
        const j = b.JenisHasil === 'SB' ? { Jenis: 'SB', Kemasan: 'SAK BEKAS' } : b.JenisHasil === 'FG_BARU' ? { Jenis: 'FG', Kemasan: 'SAK BARU' } : { Jenis: 'FG', Kemasan: 'SAK BEKAS', Tanda: 'SAK SEMENTARA' };
        const r = { IDBatch: 'antrean:' + it.uuid + ':' + i, Tanggal: d.Tanggal, Shift: crh ? '' : b.Shift, Line: crh ? 'CRH' : b.Line, 'Shift/Line': crh ? 'CRH' : b.Shift + '/' + b.Line,
          Produk: prodKey(b.Produk), ...j, Asal: b.RefBatch ? 'REWORK' : 'PRODUKSI', RefBatch: [].concat(b.RefBatch || []).join(','), Qtt: b.Qtt, QC: b.QC || '', Keterangan: b.Keterangan, _pending: true };
        prod.push(r); byId[r.IDBatch] = r;
      });
      if (it.type === 'qc') (d.items || []).forEach((x) => { const r = byId[x.IDBatch]; if (r) { const bt = x.Hasil === 'BATAL'; if (String(r.QC || '').toUpperCase() !== (bt ? '' : x.Hasil)) r.IzinKg = ''; r.QC = bt ? '' : x.Hasil; r.TglQC = bt ? '' : d.Tanggal; if (bt || x.Hasil === 'PASS') r.Tindakan = ''; r._pending = true; } });
      if (it.type === 'tindakan_reject') { const r = byId[d.IDBatch]; if (r) { r.Tindakan = d.Tindakan === 'UJI_ULANG_LOLOS' ? 'UJI ULANG LOLOS' : d.Tindakan; if (d.Tindakan === 'UJI_ULANG_LOLOS') r.QC = 'PASS'; r._pending = true; } }
      if (it.type === 'tindakan_batal') { const r = byId[d.IDBatch]; if (r) { if (String(r.Tindakan).toUpperCase() === 'UJI ULANG LOLOS') r.QC = 'REJECT'; r.Tindakan = ''; r._pending = true; } }
      if (it.type === 'perlu_rebag') { const r = byId[d.IDBatch]; if (r) { const tn = String(r.Tanda || '').split(/,\s*/).filter((x) => x && x !== 'PERLU REBAGGING'); if (d.Aktif) tn.push('PERLU REBAGGING'); r.Tanda = tn.join(', '); r._pending = true; } }
      if (['rework', 'rework_edit'].includes(it.type)) (d.alokasi || []).concat(d.tutup || []).forEach((x) => { if (byId[x.IDBatch]) byId[x.IDBatch]._pending = true; });
      if (it.type === 'produksi_hapus') { const r = byId[d.IDBatch]; if (r) r.Dihapus = 'antrean'; }
      // 3.26: izin rebagging batch reject + stiker batch (antrean)
      if (it.type === 'izin_rebag') { const r = byId[d.IDBatch]; if (r) Object.assign(r, { IzinKg: d.Jumlah, IzinPenyetuju: d.Penyetuju, IzinKet: d.Keterangan, _pending: true }); }
      if (it.type === 'izin_rebag_batal') { const r = byId[d.IDBatch]; if (r) Object.assign(r, { IzinKg: '', IzinPenyetuju: '', IzinKet: '', _pending: true }); }
      if (it.type === 'stiker') { const r = byId[d.IDBatch]; if (r) Object.assign(r, { Stiker: d.Stiker, StikerKet: d.Keterangan, StikerOleh: 'antrean', _pending: true }); }
      if (it.type === 'produksi_ubah') { const r = byId[d.IDBatch]; const u = d.ubah || {}; if (r) {
        const crh = String(u.Line).toUpperCase().indexOf('CRH') === 0;
        Object.assign(r, { Tanggal: u.Tanggal, Produk: prodKey(u.Produk), Qtt: u.Qtt, Keterangan: u.Keterangan, 'Shift/Line': crh ? r['Shift/Line'] : u.Shift + '/' + u.Line,
          Jenis: u.JenisHasil === 'SB' ? 'SB' : 'FG', Kemasan: u.JenisHasil === 'FG_BARU' ? 'SAK BARU' : 'SAK BEKAS', _pending: true }); } }
    });
    const net = reworkNet(t, pend || [], prod), adj = penyesuaian(t, pend || []);
    return prod.filter((r) => r.IDBatch && !isDel(r)).map((r) => {
      const qtt = toNum(r.Qtt), qc = String(r.QC || '').toUpperCase(), tdk = String(r.Tindakan || '').toUpperCase();
      const perluRebag = /PERLU REBAGGING/i.test(String(r.Tanda || ''));   // 3.21: FG sak baru ditandai perlu rebagging = seperti FG sak sementara
      const jk = jenisKey(r), fgBaru = jk === 'FG_BARU' && !perluRebag, asal = String(r.Asal || 'PRODUKSI').toUpperCase();
      const izin = qc === 'REJECT' ? Math.max(0, toNum(r.IzinKg)) : 0;   // 3.26: kg reject yang boleh direbagging (QC tetap REJECT)
      const n = net[r.IDBatch] || { rwk: 0, sel: 0 }, sisaRj = qc === 'REJECT' ? Math.max(0, qtt - n.rwk - n.sel - izin) : 0;
      const a = ambil[r.IDBatch] || 0, ps = adj[r.IDBatch] || { net: 0, rows: [] };   // 3.23: penyesuaian stok (opname)
      let status, sisa = 0;
      if (asal === 'DIALIHKAN') status = 'Dialihkan ke FG';
      else if (qc === 'REJECT' && izin > 0 && tdk !== 'DIALIHKAN') { sisa = Math.max(0, izin - a + ps.net); status = sisaRj > 0.5 ? 'Reject' : sisa > 0.0001 ? 'Boleh direbagging' : 'Selesai'; }
      else if (qc === 'REJECT') status = tdk === 'DIALIHKAN' ? 'Reject dialihkan' : (n.rwk + n.sel > 0.001 && sisaRj <= 0.5) ? 'Rework' : 'Reject';
      else if (fgBaru) status = 'FG siap kirim';
      else { sisa = Math.max(0, qtt - a + ps.net); status = !qc ? 'Menunggu QC' : sisa > 0.0001 ? 'Siap rebagging' : 'Selesai'; }
      return {
        id: r.IDBatch, tanggal: d10(r.Tanggal), sl: fixSL(r['Shift/Line']), shift: String(r.Shift || ''), line: fixSL(r.Line),
        produk: prodKey(r.Produk), jenis: jk, jenisLabel: JENIS[jk].short, kemasan: r.Kemasan, tanda: String(r.Tanda || ''), asal, ref: r.RefBatch || '',
        qtt, qc, tglQc: d10(r.TglQC), tindakan: tdk, ambil: a, sisa, status, adj: ps.net, adjRows: ps.rows, perluRebag: perluRebag && jk === 'FG_BARU', rwk: n.rwk, sel: n.sel, sisaRj,
        bisaRebag: ((qc === 'PASS' && !fgBaru) || izin > 0) && asal !== 'DIALIHKAN' && sisa > 0.0001,
        izin, izinPenyetuju: r.IzinPenyetuju || '', izinKet: r.IzinKet || '',
        stikerAuto: stikerAuto(r), stiker: String(r.Stiker || '').trim().toUpperCase() || stikerAuto(r), stikerDiubah: !!String(r.Stiker || '').trim(), stikerKet: r.StikerKet || '', stikerOleh: r.StikerOleh || '',
        ket: r.Keterangan || '', peringatan: r.Peringatan || '', pending: !!r._pending, lama: !!String(r.SumberLama || '').trim(), raw: r
      };
    });
  }

  /**
   * 3.23: penyesuaian stok batch FG/SB dari opname (Riwayat QC Jenis PENYESUAIAN, Hasil STOK, Jumlah = fisik − sisa aplikasi).
   * Dibatalkan dengan baris PENYESUAIAN / BATAL yang RefBatch-nya = IDQC baris yang dibatalkan. Tidak dihitung sebagai losses rebagging.
   */
  function penyesuaian(t, pend) {
    const m = {}, get = (id) => (m[id] = m[id] || { net: 0, rows: [] });
    const rows = (t.riwayatQc || []).filter((r) => String(r.Jenis).toUpperCase() === 'PENYESUAIAN');
    (pend || []).forEach((it) => { const d = it.data || {};
      if (it.type === 'stok_sesuai') rows.push({ IDQC: 'antrean:' + it.uuid, IDBatch: d.IDBatch, Tanggal: d.Tanggal, Jenis: 'PENYESUAIAN', Hasil: 'STOK', Jumlah: d.Selisih, Keterangan: d.Alasan, _pending: true });
      if (it.type === 'stok_sesuai_batal') rows.push({ IDBatch: d.IDBatch, Jenis: 'PENYESUAIAN', Hasil: 'BATAL', RefBatch: d.IDQC, Keterangan: d.Alasan, _pending: true }); });
    const batal = {}; rows.forEach((r) => { if (String(r.Hasil).toUpperCase() === 'BATAL') batal[r.RefBatch] = r; });
    rows.forEach((r) => { if (String(r.Hasil).toUpperCase() !== 'STOK' || !r.IDBatch) return; const x = get(r.IDBatch), b = batal[r.IDQC];
      x.rows.push({ id: r.IDQC, tanggal: d10(r.Tanggal), jumlah: toNum(r.Jumlah), ket: r.Keterangan || '', oleh: r.Oleh || '', batal: !!b, alasanBatal: b ? (b.Keterangan || '') : '', pending: !!(r._pending || (b && b._pending)) });
      if (!b) x.net += toNum(r.Jumlah); });
    return m;
  }

  /**
   * 3.21: jumlah rework & selisih per batch reject dari Riwayat QC (+ antrean). Sama dengan reworkNet_ di Rework.gs.
   * Diulang dari 0 setelah BATAL TINDAKAN atau setelah QC berubah ke selain REJECT. REWORK tanpa Jumlah (data lama) = seluruh Qtt.
   */
  function reworkNet(t, pend, prod) {
    const qtt = {}; (prod || t.produksi || []).forEach((r) => { qtt[r.IDBatch] = toNum(r.Qtt); });
    const m = {}, get = (id) => (m[id] = m[id] || { rwk: 0, sel: 0 });
    const rows = (t.riwayatQc || []).filter((r) => !['PENYESUAIAN', 'STIKER'].includes(String(r.Jenis).toUpperCase()));   // 3.23 · 3.26: stiker bukan tindakan reject
    if (!t.riwayatQc) (prod || t.produksi || []).forEach((r) => { const td = String(r.Tindakan || '').toUpperCase(); if (td === 'REWORK') get(r.IDBatch).rwk = toNum(r.Qtt); });
    const pakai = (r) => { const id = r.IDBatch; if (!id) return; const j = String(r.Jenis || '').toUpperCase(), h = String(r.Hasil || '').toUpperCase(), x = get(id);
      if (h === 'BATAL TINDAKAN' || (j !== 'TINDAKAN' && h.indexOf('REJECT') !== 0)) { x.rwk = 0; x.sel = 0; return; }
      if (j !== 'TINDAKAN') return;
      const v = String(r.Jumlah === undefined || r.Jumlah === null ? '' : r.Jumlah).trim();
      if (h === 'REWORK') x.rwk += v === '' ? (qtt[id] || 0) : toNum(v);
      if (h === 'SELISIH') x.sel += toNum(v); };
    rows.forEach(pakai);
    (pend || []).forEach((it) => { const d = it.data || it.payload || {};
      if (it.type === 'rework') { (d.alokasi || []).forEach((x) => pakai({ IDBatch: x.IDBatch, Jenis: 'TINDAKAN', Hasil: 'REWORK', Jumlah: toNum(x.Jumlah) })); (d.tutup || []).forEach((x) => pakai({ IDBatch: x.IDBatch, Jenis: 'TINDAKAN', Hasil: 'SELISIH', Jumlah: toNum(x.Jumlah) })); }
      if (it.type === 'rework_edit') (d.alokasi || []).forEach((x) => { get(x.IDBatch).rwk = toNum(x.Jumlah); });
      if (it.type === 'tindakan_batal') pakai({ IDBatch: d.IDBatch, Jenis: 'TINDAKAN', Hasil: 'BATAL TINDAKAN' });
      if (it.type === 'tindakan_reject' && d.Tindakan === 'REWORK') { const x = get(d.IDBatch); x.rwk = Math.max(0, (qtt[d.IDBatch] || 0) - x.sel); }
      if (it.type === 'qc') (d.items || []).forEach((x) => { if (x.Hasil !== 'REJECT') pakai({ IDBatch: x.IDBatch, Jenis: 'KOREKSI', Hasil: x.Hasil }); }); });
    return m;
  }

  /**
   * Stok bahan baku per bahan:
   *   masuk  = Σ berat Tier dari Kedatangan (yang tidak dihapus)
   *   keluar = Σ TierDiambil.Berat  +  Σ Tier yang kolom "Dikerjakan" terisi (jika tidak ada di TierDiambil)
   *            + Σ Blok berjenis "Bahan baku" yang nama produknya sama dengan nama bahan
   *              (hanya blok yang TIDAK memilih tier; yang memilih tier sudah masuk lewat TierDiambil)
   */
  function stokBahan(t) {
    const ked = {}; t.kedatangan.forEach((k) => { if (!isDel(k)) ked[k.ID] = k; });
    const taken = new Set((t.tierDiambil || []).map((x) => x.IDKedatangan + '|' + x.KodeTier));
    const m = {};
    const get = (b) => (m[b] = m[b] || { bahan: b, masuk: 0, keluar: 0, jbMasuk: 0, jbKeluar: 0, truk: new Set(), terakhir: '' });
    t.tier.forEach((x) => {
      if (isDel(x)) return;
      const k = ked[x['ID Kedatangan']]; if (!k) return;
      const s = get(prodKey(k.Bahan) || '-');
      const w = toNum(x['Berat (kg)']);
      s.masuk += w; s.jbMasuk++; s.truk.add(k.ID);
      const tg = d10(k['Tanggal datang']); if (tg > s.terakhir) s.terakhir = tg;
      if (String(x.Dikerjakan || '').trim() && !taken.has(k.ID + '|' + x['Kode tier'])) { s.keluar += w; s.jbKeluar++; }
    });
    (t.tierDiambil || []).forEach((x) => { const s = get(prodKey(x.Bahan) || '-'); s.keluar += toNum(x.Berat); s.jbKeluar++; });
    // 3.16.1: blok yang sudah memilih tier (TierDiambil) jangan dihitung lagi — dulu terhitung dua kali
    const blokTier = new Set((t.tierDiambil || []).map((x) => x.IDBlok));
    t.blok.forEach((b) => {
      if (String(b.Jenis || '').toLowerCase() !== 'bahan baku') return;
      if (blokTier.has(b.IDBlok)) return;
      const name = prodKey(b.Produk);
      if (m[name]) m[name].keluar += toNum(b.QttBahan);
    });
    // 3.17: pembersihan area: penyesuaian sisa fisik (plus = temuan → masuk, minus = hilang → keluar)
    (t.pembersihan || []).forEach((p) => { const s = get(prodKey(p.Bahan) || '-'), v = toNum(p.Penyesuaian);
      if (v > 0) s.masuk += v; else s.keluar -= v;
      const tg = d10(p.Tanggal); if (tg > (s.bersih || '')) s.bersih = tg; });
    return Object.values(m).map((s) => ({ ...s, truk: s.truk.size, saldo: s.masuk - s.keluar })).sort((a, b) => b.saldo - a.saldo);
  }
  /** 3.17: ringkasan satu kadar sejak pembersihan terakhir (atau awal tahun): excess & losses laporan, saldo excess saat ini. */
  function sejakBersih(t, B, sampai) {   // 3.17.3: sampai = tanggal pembersihan yang sudah tersimpan (periode = sejak pembersihan sebelumnya s/d tanggal itu)
    const last = (t.pembersihan || []).filter((p) => prodKey(p.Bahan) === B && (!sampai || d10(p.Tanggal) < sampai)).map((p) => d10(p.Tanggal)).sort().pop() || '';
    const rr = rebagRows({ ...t, rebaggingLog: [] });
    const thn = (sampai || todayISO()).slice(0, 4) + '-01-01';
    const dari = last || thn;
    const rows = rr.rows.filter((r) => r.bb && r.src === 'laporan' && r.Bahan === B && (last ? r.Tanggal > last : r.Tanggal >= thn) && (!sampai || r.Tanggal <= sampai));
    const ex = rows.reduce((s, r) => s + (r.excess || 0), 0);
    const ls = rows.reduce((s, r) => s + (r.excess ? 0 : Math.max(0, r.bahan - r.hasil)), 0);
    const b = rows.reduce((s, r) => s + r.bahan, 0), h = rows.reduce((s, r) => s + r.hasil, 0);
    const tg = rows.map((r) => r.Tanggal).sort();
    const sx = rr.saldo[B];
    return { last, dari, n: new Set(rows.map((r) => r.IDLaporan)).size, ex, ls, b, h, awal: tg[0] || '', akhir: tg[tg.length - 1] || '', saldo: sx ? sx.saldo : 0, sejak: sx ? sx.sejak : '' };
  }
  /** 3.17.3: "1–19 Des · 8 laporan · Bahan 24.806 · Hasil 24.950 · Excess 144" */
  function periodeTeks(a, b) {
    if (!a) return 'belum ada laporan';
    const [ya, ma, da] = a.split('-'), [yb, mb, db] = b.split('-'), BL = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    if (a === b) return `${+da} ${BL[+ma - 1]}`;
    return ya === yb && ma === mb ? `${+da}–${+db} ${BL[+mb - 1]}` : `${+da} ${BL[+ma - 1]} – ${+db} ${BL[+mb - 1]}`;
  }

  /**
   * Stok produksi menunggu rebagging per produk (dari Data.batches):
   *   masuk  = Σ Qtt batch SB / FG sak sementara yang tidak reject (termasuk yang menunggu QC)
   *   keluar = Σ yang sudah diambil laporan (BatchDiambil, termasuk kolom Rebagging aplikasi A)
   */
  function stokProduksi(t) {
    const m = {};
    batches(t).forEach((b) => {
      if (b.qc === 'REJECT' || (b.jenis === 'FG_BARU' && !b.perluRebag) || b.asal === 'DIALIHKAN') return;
      const s = (m[b.produk] = m[b.produk] || { produk: b.produk, masuk: 0, keluar: 0, batch: 0, sisaBatch: 0 });
      s.masuk += b.qtt; s.keluar += Math.min(b.ambil, b.qtt); s.batch++;
      if (b.sisa > 0.0001) s.sisaBatch++;
    });
    return Object.values(m).map((s) => ({ ...s, saldo: s.masuk - s.keluar })).filter((s) => s.masuk > 0).sort((a, b) => b.saldo - a.saldo);
  }

  return { bagianTim, pulangAwal, faktorOrang, kerjaEfektif, stikerAuto, TARGET_KG_PER_ORANG, setTargets, setBatas, batasLosses: () => BATAS_LOSSES, lossBad: (p) => p > BATAS_LOSSES + 1e-9, batasTeks: () => 'batas ' + fmt.pct(BATAS_LOSSES, 3), targetFor, getTargets: () => targets, rebagRows, hadir, perAnggota, orangHari, hasilKpiHari, sum, target, filterRows, groupBy,
    fixSL, saldoExcess, setSaldo, pakaiSaldo: () => PAKAI_SALDO, DIVISI, UTAMA, isUtama, JAM_EFEKTIF, divisiOf, targetTon, jamLuar, jamLembur, durasi, shiftNo, timTarget, timKpi, simpanan, stokBahan, sejakBersih, periodeTeks, stokProduksi, batches, reworkNet, penyesuaian, jenisKey, JENIS, isDel };
})();
