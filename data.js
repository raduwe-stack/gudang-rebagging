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
      return { Tanggal: d10(l.Tanggal), Produk: prodKey(b.ProdukHasil || b.Produk), NamaTim: tm.NamaTim || '-', Jenis: b.Jenis || '',
        IDLaporan: tm.IDLaporan, bahan: toNum(b.QttBahan), hasil: toNum(b.QttHasil), src: 'laporan' };
    }).filter((r) => r.Tanggal);
    const log = (t.rebaggingLog || []).map((r) => ({
      Tanggal: d10(r['Tanggal Rebagging']), Produk: prodKey(r.Produk), NamaTim: '-', Jenis: '',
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
        const part = dayRows.filter((r) => r.Produk === prodKey(f.produk)).reduce((s, r) => s + r.hasil, 0);
        dayT = tot ? dayT * part / tot : 0;
      }
      tgt += dayT;
    });
    // pencapaian hanya membandingkan hari yang punya data kehadiran (data historis tanpa absensi diabaikan)
    return { target: tgt, orangHari, hasil, pct: tgt ? hasil / tgt : null };
  }

  function filterRows(rows, f) {
    return rows.filter((r) => r.Tanggal >= f.dari && r.Tanggal <= f.sampai &&
      (!f.produk || r.Produk === prodKey(f.produk)) && (!f.tim || r.NamaTim === f.tim));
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
          Produk: prodKey(b.Produk), ...j, Asal: b.RefBatch ? 'REWORK' : 'PRODUKSI', RefBatch: b.RefBatch || '', Qtt: b.Qtt, QC: b.QC || '', Keterangan: b.Keterangan, _pending: true };
        prod.push(r); byId[r.IDBatch] = r;
      });
      if (it.type === 'qc') (d.items || []).forEach((x) => { const r = byId[x.IDBatch]; if (r) { const bt = x.Hasil === 'BATAL'; r.QC = bt ? '' : x.Hasil; r.TglQC = bt ? '' : d.Tanggal; if (bt || x.Hasil === 'PASS') r.Tindakan = ''; r._pending = true; } });
      if (it.type === 'tindakan_reject') { const r = byId[d.IDBatch]; if (r) { r.Tindakan = d.Tindakan === 'UJI_ULANG_LOLOS' ? 'UJI ULANG LOLOS' : d.Tindakan; if (d.Tindakan === 'UJI_ULANG_LOLOS') r.QC = 'PASS'; r._pending = true; } }
      if (it.type === 'produksi_hapus') { const r = byId[d.IDBatch]; if (r) r.Dihapus = 'antrean'; }
      if (it.type === 'produksi_ubah') { const r = byId[d.IDBatch]; const u = d.ubah || {}; if (r) {
        const crh = String(u.Line).toUpperCase().indexOf('CRH') === 0;
        Object.assign(r, { Tanggal: u.Tanggal, Produk: prodKey(u.Produk), Qtt: u.Qtt, Keterangan: u.Keterangan, 'Shift/Line': crh ? r['Shift/Line'] : u.Shift + '/' + u.Line,
          Jenis: u.JenisHasil === 'SB' ? 'SB' : 'FG', Kemasan: u.JenisHasil === 'FG_BARU' ? 'SAK BARU' : 'SAK BEKAS', _pending: true }); } }
    });
    return prod.filter((r) => r.IDBatch && !isDel(r)).map((r) => {
      const qtt = toNum(r.Qtt), qc = String(r.QC || '').toUpperCase(), tdk = String(r.Tindakan || '').toUpperCase();
      const jk = jenisKey(r), fgBaru = jk === 'FG_BARU', asal = String(r.Asal || 'PRODUKSI').toUpperCase();
      const a = ambil[r.IDBatch] || 0;
      let status, sisa = 0;
      if (asal === 'DIALIHKAN') status = 'Dialihkan ke FG';
      else if (qc === 'REJECT') status = tdk === 'REWORK' ? 'Rework' : tdk === 'DIALIHKAN' ? 'Reject dialihkan' : 'Reject';
      else if (fgBaru) status = 'FG siap kirim';
      else { sisa = Math.max(0, qtt - a); status = !qc ? 'Menunggu QC' : sisa > 0.0001 ? 'Siap rebagging' : 'Selesai'; }
      return {
        id: r.IDBatch, tanggal: d10(r.Tanggal), sl: String(r['Shift/Line'] || ''), shift: String(r.Shift || ''), line: String(r.Line || ''),
        produk: prodKey(r.Produk), jenis: jk, jenisLabel: JENIS[jk].short, kemasan: r.Kemasan, tanda: String(r.Tanda || ''), asal, ref: r.RefBatch || '',
        qtt, qc, tglQc: d10(r.TglQC), tindakan: tdk, ambil: a, sisa, status,
        bisaRebag: qc === 'PASS' && !fgBaru && asal !== 'DIALIHKAN' && sisa > 0.0001,
        ket: r.Keterangan || '', peringatan: r.Peringatan || '', pending: !!r._pending, lama: !!String(r.SumberLama || '').trim(), raw: r
      };
    });
  }

  /**
   * Stok bahan baku per bahan:
   *   masuk  = Σ berat Tier dari Kedatangan (yang tidak dihapus)
   *   keluar = Σ TierDiambil.Berat  +  Σ Tier yang kolom "Dikerjakan" terisi (jika tidak ada di TierDiambil)
   *            + Σ Blok berjenis "Bahan baku" yang nama produknya sama dengan nama bahan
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
    t.blok.forEach((b) => {
      if (String(b.Jenis || '').toLowerCase() !== 'bahan baku') return;
      const name = prodKey(b.Produk);
      if (m[name]) m[name].keluar += toNum(b.QttBahan);
    });
    return Object.values(m).map((s) => ({ ...s, truk: s.truk.size, saldo: s.masuk - s.keluar })).sort((a, b) => b.saldo - a.saldo);
  }

  /**
   * Stok produksi menunggu rebagging per produk (dari Data.batches):
   *   masuk  = Σ Qtt batch SB / FG sak sementara yang tidak reject (termasuk yang menunggu QC)
   *   keluar = Σ yang sudah diambil laporan (BatchDiambil, termasuk kolom Rebagging aplikasi A)
   */
  function stokProduksi(t) {
    const m = {};
    batches(t).forEach((b) => {
      if (b.qc === 'REJECT' || b.jenis === 'FG_BARU' || b.asal === 'DIALIHKAN') return;
      const s = (m[b.produk] = m[b.produk] || { produk: b.produk, masuk: 0, keluar: 0, batch: 0, sisaBatch: 0 });
      s.masuk += b.qtt; s.keluar += Math.min(b.ambil, b.qtt); s.batch++;
      if (b.sisa > 0.0001) s.sisaBatch++;
    });
    return Object.values(m).map((s) => ({ ...s, saldo: s.masuk - s.keluar })).filter((s) => s.masuk > 0).sort((a, b) => b.saldo - a.saldo);
  }

  return { TARGET_KG_PER_ORANG, setTargets, targetFor, getTargets: () => targets, rebagRows, hadir, sum, target, filterRows, groupBy, stokBahan, stokProduksi, batches, jenisKey, JENIS, isDel };
})();
