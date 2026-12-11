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
  const CUTOVER_MODE = 'auto';   // 'auto' | 'blok-saja' | 'log-saja'

  const d10 = (v) => String(v || '').slice(0, 10);

  function index(rows, key) { const m = {}; rows.forEach((r) => { m[r[key]] = r; }); return m; }

  /** Baris rebagging terpadu: {Tanggal, Produk, NamaTim, Jenis, bahan, hasil, src} */
  function rebagRows(t) {
    const lap = index(t.laporan, 'IDLaporan');
    const tim = index(t.tim, 'IDTim');
    const blok = t.blok.map((b) => {
      const tm = tim[b.IDTim] || {}; const l = lap[tm.IDLaporan] || {};
      return { Tanggal: d10(l.Tanggal), Produk: String(b.Produk || '').trim(), NamaTim: tm.NamaTim || '-', Jenis: b.Jenis || '',
        IDLaporan: tm.IDLaporan, bahan: toNum(b.QttBahan), hasil: toNum(b.QttHasil), src: 'laporan' };
    }).filter((r) => r.Tanggal);
    const log = (t.rebaggingLog || []).map((r) => ({
      Tanggal: d10(r['Tanggal Rebagging']), Produk: String(r.Produk || '').trim(), NamaTim: '-', Jenis: '',
      bahan: toNum(r['Bahan (Kg)']), hasil: toNum(r['Hasil (Kg)']), src: 'log'
    })).filter((r) => r.Tanggal);

    if (CUTOVER_MODE === 'blok-saja') return { rows: blok, cutover: null };
    if (CUTOVER_MODE === 'log-saja') return { rows: log, cutover: null };
    const cutover = blok.length ? blok.reduce((m, r) => (r.Tanggal < m ? r.Tanggal : m), '9999') : null;
    const rows = cutover ? log.filter((r) => r.Tanggal < cutover).concat(blok) : log;
    return { rows, cutover };
  }

  /** Personel hadir per tanggal (dan per tim): { '2026-12-01': { all:Set, tim:{A:Set} } } */
  function hadir(t) {
    const lap = index(t.laporan, 'IDLaporan');
    const tim = index(t.tim, 'IDTim');
    const out = {};
    t.kehadiran.forEach((k) => {
      const tm = tim[k.IDTim]; if (!tm) return;
      const l = lap[tm.IDLaporan]; if (!l) return;
      const d = d10(l.Tanggal);
      out[d] = out[d] || { all: new Set(), tim: {} };
      out[d].all.add(k.Nama);
      (out[d].tim[tm.NamaTim] = out[d].tim[tm.NamaTim] || new Set()).add(k.Nama);
    });
    return out;
  }

  function sum(rows) {
    const b = rows.reduce((s, r) => s + r.bahan, 0), h = rows.reduce((s, r) => s + r.hasil, 0);
    return { b, h, loss: b - h, pct: b ? (b - h) / b : 0, n: rows.length };
  }

  /** Target sesuai filter. Produk dipilih → target dibagi sesuai porsi hasil produk itu pada hari tsb. */
  function target(allRows, fRows, hd, f) {
    const days = new Set(fRows.map((r) => r.Tanggal));
    let tgt = 0, orangHari = 0, hasil = 0;
    days.forEach((d) => {
      const h = hd[d]; if (!h) return;
      hasil += fRows.filter((r) => r.Tanggal === d).reduce((s, r) => s + r.hasil, 0);
      const n = f.tim ? (h.tim[f.tim]?.size || 0) : h.all.size;
      orangHari += n;
      let dayT = n * targetFor(d);
      if (f.produk) {
        const dayRows = allRows.filter((r) => r.Tanggal === d && (!f.tim || r.NamaTim === f.tim));
        const tot = dayRows.reduce((s, r) => s + r.hasil, 0);
        const part = dayRows.filter((r) => r.Produk === f.produk).reduce((s, r) => s + r.hasil, 0);
        dayT = tot ? dayT * part / tot : 0;
      }
      tgt += dayT;
    });
    // pencapaian hanya membandingkan hari yang punya data kehadiran (data historis tanpa absensi diabaikan)
    return { target: tgt, orangHari, hasil, pct: tgt ? hasil / tgt : null };
  }

  function filterRows(rows, f) {
    return rows.filter((r) => r.Tanggal >= f.dari && r.Tanggal <= f.sampai &&
      (!f.produk || r.Produk === f.produk) && (!f.tim || r.NamaTim === f.tim));
  }

  function groupBy(rows, keyFn) {
    const m = new Map();
    rows.forEach((r) => { const k = keyFn(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
    return m;
  }

  // ---------------------------------------------------------------- STOK
  /**
   * Stok bahan baku per bahan:
   *   masuk  = Σ berat Tier dari Kedatangan
   *   keluar = Σ TierDiambil.Berat  +  Σ Tier yang kolom "Dikerjakan" terisi (jika tidak ada di TierDiambil)
   *            + Σ Blok berjenis "Bahan baku" yang nama produknya sama dengan nama bahan
   */
  function stokBahan(t) {
    const ked = index(t.kedatangan, 'ID');
    const taken = new Set((t.tierDiambil || []).map((x) => x.IDKedatangan + '|' + x.KodeTier));
    const m = {};
    const get = (b) => (m[b] = m[b] || { bahan: b, masuk: 0, keluar: 0, jbMasuk: 0, jbKeluar: 0, truk: new Set(), terakhir: '' });
    t.tier.forEach((x) => {
      const k = ked[x['ID Kedatangan']]; if (!k) return;
      const s = get(String(k.Bahan || '-').trim());
      const w = toNum(x['Berat (kg)']);
      s.masuk += w; s.jbMasuk++; s.truk.add(k.ID);
      const tg = d10(k['Tanggal datang']); if (tg > s.terakhir) s.terakhir = tg;
      if (String(x.Dikerjakan || '').trim() && !taken.has(k.ID + '|' + x['Kode tier'])) { s.keluar += w; s.jbKeluar++; }
    });
    (t.tierDiambil || []).forEach((x) => { const s = get(String(x.Bahan || '-').trim()); s.keluar += toNum(x.Berat); s.jbKeluar++; });
    t.blok.forEach((b) => {
      if (String(b.Jenis || '').toLowerCase() !== 'bahan baku') return;
      const name = String(b.Produk || '').trim();
      if (m[name]) m[name].keluar += toNum(b.QttBahan);
    });
    return Object.values(m).map((s) => ({ ...s, truk: s.truk.size, saldo: s.masuk - s.keluar })).sort((a, b) => b.saldo - a.saldo);
  }

  /**
   * Stok produksi menunggu rebagging per produk:
   *   masuk  = Σ Qtt batch produksi (Sheet1) yang QC-nya bukan "reject"
   *   keluar = Σ BatchDiambil.QttDiambil yang cocok (Tanggal + Line + Produk)
   *   Batch tanpa catatan BatchDiambil memakai kolom "Rebagging" di Sheet1.
   */
  function stokProduksi(t) {
    const taken = {};
    (t.batchDiambil || []).forEach((x) => {
      const k = d10(x.Tanggal) + '|' + String(x.Line).trim() + '|' + String(x.Produk).trim();
      taken[k] = (taken[k] || 0) + toNum(x.QttDiambil);
    });
    const m = {};
    (t.produksi || []).forEach((r) => {
      if (String(r.QC || '').toLowerCase() === 'reject') return;
      const p = String(r.Produk || '').trim(); if (!p) return;
      const k = d10(r.Tanggal) + '|' + String(r['Shift/Line']).trim() + '|' + p;
      const qtt = toNum(r.Qtt);
      const out = taken[k] !== undefined ? taken[k] : toNum(r.Rebagging);
      const s = (m[p] = m[p] || { produk: p, masuk: 0, keluar: 0, batch: 0, sisaBatch: 0 });
      s.masuk += qtt; s.keluar += Math.min(out, qtt); s.batch++;
      if (qtt - out > 0) s.sisaBatch++;
    });
    return Object.values(m).map((s) => ({ ...s, saldo: s.masuk - s.keluar })).filter((s) => s.masuk > 0).sort((a, b) => b.saldo - a.saldo);
  }

  return { TARGET_KG_PER_ORANG, setTargets, targetFor, getTargets: () => targets, rebagRows, hadir, sum, target, filterRows, groupBy, stokBahan, stokProduksi };
})();
