/* ============================================================
   FILE: pdf.js — PDF laporan harian & rekap (3.9.0, khusus Master)
   ------------------------------------------------------------
   HP menyusun dokumen (HTML sederhana: tabel + gaya inline) dari data yang sama
   dengan tampilan aplikasi, lalu server mengubahnya menjadi PDF dan menyimpannya di
   folder Drive "Gudang Rebagging - PDF" (subfolder Laporan Harian / Rekap).
   Tidak ada unduhan otomatis: hasilnya cukup tersimpan di Drive (link ditampilkan).

   3.17 Laporan harian: SATU PDF PER LAPORAN (atau gabungan satu tanggal bila dipilih), kertas F4 berwarna.
   HP menghitung isinya (susun), server menyusun Google Doc lalu mengekspor PDF (Pdf.gs).
   ringkasan FG/BB · Gudang (per blok, tier per truk) · HC (tim & personel) · Sak · Transportasi ·
   catatan · tanda tangan. Hanya laporan FINAL yang bisa dicetak.
   ============================================================ */
const Pdf = (() => {
  const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const tglPanjang = (t) => { const [y, m, d] = String(t).slice(0, 10).split('-'); return `${+d} ${BULAN[+m - 1]} ${y}`; };
  const namaHari = (t) => { const [y, m, d] = String(t).slice(0, 10).split('-').map(Number); return HARI[new Date(y, m - 1, d).getDay()]; };
  const d10 = (v) => String(v || '').slice(0, 10);
  const n = (x) => fmt.num(x);
  const pct = (a, b) => (b ? fmt.pct(a / b, 3) : '0%');
  const lblTim = (x) => { const s = String(x || '').trim(); return /^tim\b/i.test(s) ? s : 'Tim ' + s; };
  const KAT_CATATAN = ['Gudang', 'HC', 'Sak', 'Transportasi'];
  const KODE_TIPE = { Borongan: 'B', Harian: 'H', Training: 'T' };
  const WARNA_TIPE = { B: ['#dbeafe', '#1e3a8a'], H: ['#1f2937', '#ffffff'], T: ['#fde68a', '#78350f'] };
  const WARNA_TIM = [['#dbeafe', '#1e3a8a'], ['#dcfce7', '#14532d'], ['#fef3c7', '#78350f'], ['#fce7f3', '#831843'], ['#e0e7ff', '#312e81'], ['#ccfbf1', '#134e4a']];
  const WARNA_KAT = { SBH: '#15803d', FGH: '#15803d', SBM: '#b91c1c', FGM: '#b91c1c' };
  const GR = '#6b7280', ABU = '#f1f3f5', KUNING = '#fdf1c7', GARIS = '#cbd5e1';

  // ---------------------------------------------------------------- HTML kecil
  const td = (isi, st = '') => `<td style="padding:2px 4px;border:0.5pt solid ${GARIS};vertical-align:middle;${st}">${isi}</td>`;
  const tbl = (rows, st = '') => `<table style="width:100%;border-collapse:collapse;${st}">${rows.map((r) => `<tr>${r}</tr>`).join('')}</table>`;
  const bar = (warna, judul, ket) => `<table style="width:100%;border-collapse:collapse;margin-top:8px"><tr><td style="background:${warna};color:#fff;padding:3px 6px;font-size:10.5pt"><b>${judul}</b>&nbsp;&nbsp;&nbsp;<span style="font-size:8pt">${ket}</span></td></tr></table>`;
  /** Susun kartu ke 3 kolom seperti batu bata: kartu masuk ke kolom yang paling pendek. */
  function kolom(kartu, tinggi) {
    const kol = [[], [], []], h = [0, 0, 0];
    kartu.forEach((k, i) => { const j = h.indexOf(Math.min(...h)); kol[j].push(k); h[j] += tinggi[i] + 1; });
    return `<table style="width:100%;border-collapse:collapse;margin-top:3px"><tr>${kol.map((c) => `<td style="width:33.3%;vertical-align:top;padding:0 3px 0 0">${c.join('<div style="height:5px"></div>')}</td>`).join('')}</tr></table>`;
  }
  const dok = (judul, isi) => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(judul)}</title></head>
    <body style="font-family:Arial,Helvetica,sans-serif;font-size:8.5pt;color:#111827;margin:0">${isi}</body></html>`;
  const kat = (teks, kats) => esc(teks) + (kats || []).filter(Boolean).map((k) => ` <b style="color:${WARNA_KAT[k] || '#111827'}">${esc(k)}</b>`).join('');

  async function simpan(jenis, nama, html, R) {
    // 3.17.4: loading beranimasi + penghitung detik, lalu tanda ✓ saat tersimpan
    const tunggu = openSheet(`<div class="pdf-load"><div class="pdf-ic">${icon('note')}</div><h3 style="margin:0">Membuat PDF…</h3>
      <p class="small muted" style="margin:4px 0 0">${esc(nama)}</p><div class="pdf-bar"><i></i></div>
      <div class="pdf-det"><span id="pdfDet">0 detik</span> · biasanya 10–40 detik, jangan tutup aplikasi</div></div>`);
    const t0 = Date.now();
    const jam = setInterval(() => { const e = document.getElementById('pdfDet'); if (!e) return clearInterval(jam); e.textContent = `${Math.round((Date.now() - t0) / 1000)} detik…`; }, 1000);
    try {
      const r = await Api.call('pdf', R ? { jenis, nama, R } : { jenis, nama, html }, { timeout: 180000 });
      clearInterval(jam); closeSheet();
      if (R && R.ids) Sync.refresh().then(() => App.refreshView && App.refreshView({ tetapGulir: true })).catch(() => {});   // 3.13.1: langkah PDF ikut berubah
      openSheet(`<div class="pdf-load"><div class="pdf-ok">✓</div><h3 style="margin:0">Tersimpan di Drive</h3>
        <p class="small muted" style="margin:4px 0 12px">${esc(r.nama)} · folder ${jenis === 'rekap' ? 'Rekap' : 'Laporan Harian'} · ${Math.round((Date.now() - t0) / 1000)} detik</p></div>
        <a class="btn primary block" href="${esc(r.url)}" target="_blank" rel="noopener">${icon('note')} Buka PDF</a>
        <a class="btn block" style="margin-top:10px" href="${esc(r.folder)}" target="_blank" rel="noopener">Buka folder</a>
        <button class="btn block" style="margin-top:10px" onclick="closeSheet()">Tutup</button>`);
    } catch (err) {
      clearInterval(jam);
      if (tunggu) closeSheet();
      App.handleError(err);
    }
  }
  async function segarkan() {
    if (!navigator.onLine) { toast('Membuat PDF butuh koneksi internet', 'bad'); return false; }
    try { await Sync.run({ refreshData: false }); await Sync.refresh(); } catch (e) { /* tetap pakai data di HP */ }
    return true;
  }

  // ================================================================ LAPORAN HARIAN
  const TABEL = ['laporan', 'tim', 'blok', 'kehadiran', 'batchDiambil', 'tierDiambil', 'simpananPakai', 'catatan', 'produksi'];
  const isFinal = (l) => String(l.Rekap).toLowerCase() === 'direkap';
  /** 3.17: cari tanggal → pilih laporan yang dicetak (satu PDF per laporan) atau gabungan. */
  async function harian(tgl) {
    if (!(await segarkan())) return;
    const t = await DB.tables(TABEL);
    const hari = t.laporan.filter((l) => d10(l.Tanggal) === tgl && l.Status !== 'Draft');
    const Ls = hari.filter(isFinal);
    if (!Ls.length) return toast(`Belum ada laporan Final pada ${fmt.date(tgl)}. Finalkan dulu laporannya.`, 'bad');
    if (Ls.length === 1) return cetak(t, tgl, Ls, Ls[0].IDLaporan, hari.length - 1);
    openSheet(`<h3>Cetak PDF ${fmt.date(tgl)}</h3><p class="small muted">Ada ${Ls.length} laporan Final. Setiap laporan menjadi satu file PDF.${hari.length > Ls.length ? ` ${hari.length - Ls.length} laporan belum Final tidak ikut.` : ''}</p>
      <div class="list">${Ls.map((l) => `<button class="item" style="width:100%;text-align:left" data-pdf="${esc(l.IDLaporan)}"><div class="body"><div class="t">${esc(l.IDLaporan)}</div>
        <div class="s">${esc(l.Foreman || '')} · ${t.tim.filter((x) => x.IDLaporan === l.IDLaporan).length} tim</div></div><div class="r">${icon('note')}</div></button>`).join('')}</div>
      <button class="btn block" style="margin-top:10px" data-pdf="*">Gabungan ${Ls.length} laporan (satu file)</button>
      <button class="btn block" style="margin-top:8px" onclick="closeSheet()">Batal</button>`, (sh) => sh.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pdf]'); if (!b) return;
      closeSheet();
      if (b.dataset.pdf === '*') cetak(t, tgl, Ls, 'Gabungan', hari.length - Ls.length);
      else cetak(t, tgl, Ls.filter((l) => l.IDLaporan === b.dataset.pdf), b.dataset.pdf, 0);
    }));
  }
  /** 3.17: Cetak dari rincian laporan → hanya laporan itu. */
  async function laporan(id) {
    if (!(await segarkan())) return;
    const t = await DB.tables(TABEL);
    const l = t.laporan.find((x) => x.IDLaporan === id);
    if (!l) return toast('Laporan tidak ditemukan. Muat ulang data.', 'bad');
    if (!isFinal(l)) return toast('Laporan belum Final. Finalkan dulu sebelum dicetak.', 'bad');
    return cetak(t, d10(l.Tanggal), [l], id, 0);
  }
  async function cetak(t, tgl, Ls, id, dilewati) {
    const R = susun(data(t, tgl, Ls), id === 'Gabungan' ? `Gabungan ${Ls.length} laporan` : id);
    R.dilewati = dilewati || 0;
    R.ids = Ls.map((l) => l.IDLaporan);   // 3.13.1: server mencatat waktu cetak per laporan (langkah PDF)
    await simpan('harian', `${tglPanjang(tgl)} - ${id}`, null, R);
  }

  /** 3.17: data laporan → isi PDF ringkas (disusun menjadi dokumen di server). */
  function susun(D, id) {
    const pctS = (a, b) => (b ? String(Math.round(a / b * 100000) / 1000).replace('.', ',') + '%' : '0%');
    const lsOf = (k) => (k.ex > 0.001 ? 0 : Math.max(0, k.bahan - k.hasil - k.simpan));
    const blok = D.blok.map((k, i) => {
      const truk = [];
      k.tier.forEach((x) => { let g = truk[truk.length - 1]; if (!g || g.id !== x.id) { g = { id: x.id, plat: x.plat || 'Tanpa plat', tgl: x.tgl, tier: [] }; truk.push(g); } g.tier.push([x.kode, x.berat]); });
      return { judul: `Blok ${i + 1} · ${k.produk}`, ke: k.hasilProduk, kats: k.kats, tim: `${lblTim(k.tim)} · ${k.bb ? 'BB' : 'FG'}`, bb: k.bb,
        truk: truk.map((g) => ({ plat: g.plat, tgl: g.tgl, tier: g.tier })),
        batch: k.batch.map((x) => ({ t: x.curahGrup ? 'Curah' : `${x.tgl} · ${x.line}`, kat: x.kat, q: x.qty })),
        masuk: k.masuk, bahan: k.bahan, hasil: k.hasil, kotor: k.kotor, simpan: k.simpan, ex: k.ex, ls: lsOf(k), ketEx: k.ketEx };
    });
    const ringkas = [['FG', 'PRODUK JADI', '#0e7490', false], ['BB', 'BAHAN BAKU', '#b45309', true]].map(([kode, nama, warna, bb]) => {
      const j = bb ? D.J.bb : D.J.fg, bl = blok.filter((k) => k.bb === bb);
      return j.tim.size ? { kode, nama, warna, bahan: j.bahan, hasil: j.hasil, ls: bl.reduce((s, k) => s + k.ls, 0), ex: bl.reduce((s, k) => s + k.ex, 0), tim: j.tim.size, orang: j.orang.size } : null;
    }).filter(Boolean);
    const gp = new Map();
    D.blok.forEach((k, i) => { const nm = (k.hasilProduk || k.produk) + (k.bb ? ' (BB)' : ' (FG)'); const g = gp.get(nm) || { nama: nm, b: 0, h: 0, ls: 0, ex: 0, s: 0 };
      g.b += k.bahan; g.h += k.hasil; g.s += k.simpan; g.ls += blok[i].ls; g.ex += k.ex; gp.set(nm, g); });
    const produk = [...gp.values()].map((g) => ({ nama: g.nama, ket: `Bahan ${n(g.b)} · Hasil ${n(g.h)}` + (g.ex > 0.5 && g.ls < 0.5 ? ` · Hasil lebih +${n(g.ex)}` : ` · Losses ${n(g.ls)} (${pctS(g.ls, g.b - g.s)})${g.ex > 0.5 ? ` · lebih +${n(g.ex)}` : ''}`) }));
    const exk = new Map();
    blok.forEach((k, i) => { if (k.ex > 0.5) { const key = k.ketEx || 'tanpa keterangan'; exk.set(key, (exk.get(key) || []).concat(i + 1)); } });
    const exNote = [...exk.entries()].map(([k, v]) => `Blok ${v.join(', ')}: ${k}`).join('  ·  ');
    const tim = D.timList.map((x, i) => {
      const utama = Data.isUtama(x.divisi) && !x.lain, skema = x.tm.Skema || 'Borongan';
      const ket = (b) => `Bagian ${b.no} · ${b.mulai}–${b.selesai}${b.lembur ? ` (lembur ${n(b.lembur)} jam)` : ''}` +
        (x.lain ? ` · Pekerjaan lain: ${x.lain}` : utama ? ` · ${skema} · target ${n(x.ton * 1000)}/org` : '');
      return { nama: lblTim(x.nama), div: Data.isUtama(x.divisi) ? '' : x.divisi, pic: x.foreman || '', org: x.orang, hasil: x.hasil,
        warna: x.hasil > 0 ? WARNA_TIM[i % WARNA_TIM.length] : ['#e5e7eb', '#374151'],
        bagian: x.bagian.map((b) => ({ ket: ket(b), orang: b.orang.map((o) => ({ nama: o.nama, ket: o.pekerjaan || '',
          kode: o.pekerjaan ? 'L' : utama || x.lain ? KODE_TIPE[o.tipe] || 'B' : '' })) })) };
    });
    const ringTim = (a) => (a.length === 1 ? a[0].n : a.map((o) => o.n + ' ' + n(o.q)).join(', '));
    return {
      id, tgl: D.tgl, hari: namaHari(D.tgl), tglPanjang: tglPanjang(D.tgl), pic: D.pic, dicek: D.dicek, waktuRekap: D.waktuRekap,
      ringkas, blok, produk, exNote, tim,
      sak: D.sak.map((s) => ({ p: s.produk, kg: s.kg, h: s.hasil, j: s.jumlah })),
      inner: D.inner.map((x) => [`Inner ${x.kg} Kg`, `${n(x.ball)} ball (${ringTim(x.tim)})`]),
      polos: D.polos.map((x) => [`Sak polos ${x.kg} Kg`, `${n(x.jumlah)} (${ringTim(x.tim)})`]),
      fork: D.timList.filter((x) => x.tm.Forklift).map((x) => `${lblTim(x.nama)} · ${x.tm.Forklift}`),
      tanpaFork: D.timList.filter((x) => !x.tm.Forklift).map((x) => lblTim(x.nama)),
      cat: D.cat, pesanan: D.pesanan
    };
  }

  function data(t, tgl, Ls) {
    const prod = {}; (t.produksi || []).forEach((p) => { prod[p.IDBatch] = p; });
    const bat = Data.groupBy(t.batchDiambil.filter((x) => String(x.Hitung).toUpperCase() !== 'TIDAK'), (x) => x.IDBlok);
    const tie = Data.groupBy(t.tierDiambil, (x) => x.IDBlok), simp = Data.groupBy(t.simpananPakai || [], (x) => x.IDBlok);
    const J = { fg: { bahan: 0, hasil: 0, kotor: 0, simpan: 0, tim: new Set(), orang: new Set() }, bb: { bahan: 0, hasil: 0, kotor: 0, simpan: 0, tim: new Set(), orang: new Set() } };
    const blok = [], timList = [], gud = {}, sak = {}, inner = {}, polos = {}, pesanan = [];
    Ls.forEach((L) => t.tim.filter((x) => x.IDLaporan === L.IDLaporan).forEach((tm) => {
      const had = t.kehadiran.filter((x) => x.IDTim === tm.IDTim);
      const bl = t.blok.filter((x) => x.IDTim === tm.IDTim).sort((a, b) => toNum(a.Urutan) - toNum(b.Urutan));
      const bagian = Data.bagianTim(had, bl).map((gb, i) => {   // 3.13.1: bagian tanpa anggota tetap membawa jamnya
        const g = { JamMulai: gb.JamMulai, JamSelesai: gb.JamSelesai, IstirahatLembur: gb.IstirahatLembur };
        return { no: gb.Bagian || i + 1, mulai: gb.JamMulai || '', selesai: gb.JamSelesai || '', lembur: toNum(gb.JamLembur) || Data.jamLembur(g),
          orang: gb.orang.map((o) => ({ nama: o.Nama + (Data.pulangAwal(g, o) ? ` (pulang ${String(o.JamPulang).slice(0, 5)})` : ''), tipe: o.Tipe || 'Borongan', pekerjaan: String(o.Pekerjaan || '').trim() })) };
      });
      const orang = new Set(had.map((o) => prodKey(o.Nama)).filter(Boolean));
      let hasil = 0, bahan = 0;
      bl.forEach((b) => {
        const bb = String(b.Jenis || '').toLowerCase() === 'bahan baku', j = bb ? J.bb : J.fg;
        const P = prodKey(b.ProdukHasil || b.Produk), qb = toNum(b.QttBahan), qh = toNum(b.QttHasil), kt = toNum(b.HasilKotor), sp = toNum(b.SisaSimpan);
        const ex = qb > 0 && qh > qb + 0.001 ? qh - qb : 0;   // 3.13.1: excess, losses blok ini 0
        hasil += qh; bahan += qb;
        j.bahan += qb; j.hasil += qh; j.kotor += kt; j.simpan += sp; j.ex = (j.ex || 0) + ex; j.tim.add(tm.IDTim); orang.forEach((o) => j.orang.add(o));
        const batch = (bat.get(b.IDBlok) || []).map((x) => { const p = prod[x.IDBatch];
          return { tgl: p ? fmt.date(p.Tanggal) : fmt.date(x.Tanggal), line: p ? Data.fixSL(p['Shift/Line']) : String(x.Line || ''), qty: toNum(x.QttDiambil), kat: x.Kategori || '', curah: /^CRH/i.test(String(x.Line || '')) }; });
        const curah = batch.filter((x) => x.curah), biasa = batch.filter((x) => !x.curah);
        if (curah.length) biasa.push({ tgl: 'Curah', line: 'CRH', qty: curah.reduce((s, x) => s + x.qty, 0), kat: '', curahGrup: true });
        const tier = (tie.get(b.IDBlok) || []).map((x) => ({ plat: x.Plat || '', tgl: fmt.date(x.TglDatang), kode: x.KodeTier, berat: toNum(x.Berat), id: x.IDKedatangan, urut: toNum(x.Urutan) }))
          .sort((a, c) => String(a.id).localeCompare(String(c.id)) || a.urut - c.urut);
        const masuk = (simp.get(b.IDBlok) || []).reduce((s, x) => s + toNum(x.Qtt), 0);
        const kats = [...new Set(batch.map((x) => x.kat).filter(Boolean))];
        blok.push({ tim: tm.NamaTim, produk: prodKey(b.Produk), hasilProduk: P !== prodKey(b.Produk) ? P : '', bb, bahan: qb, hasil: qh, kotor: kt, simpan: sp, ex, ketEx: b.KetExcess || '', masuk, batch: biasa, tier, kats });
        const gk = (bb ? 'b|' : 'f|') + P, g = gud[gk] = gud[gk] || { produk: P, bb, bahan: 0, hasil: 0, kotor: 0, simpan: 0, kats: new Set() };
        g.bahan += qb; g.hasil += qh; g.kotor += kt; g.simpan += sp; g.ex = (g.ex || 0) + ex; kats.forEach((k) => g.kats.add(k));
        const kg = toNum(b.KgSak) || 25, sk = P + '|' + kg, s = sak[sk] = sak[sk] || { produk: P, bb, kg, hasil: 0 };
        s.hasil += qh;
        if (String(b.PesananKhusus || '').trim()) pesanan.push(`${P} (${lblTim(tm.NamaTim)}): ${b.PesananKhusus}`);
      });
      if (tm.Inner) { const x = inner[tm.Inner] = inner[tm.Inner] || { kg: tm.Inner, ball: 0, tim: [] }; x.ball += toNum(tm.InnerJumlah); x.tim.push({ n: lblTim(tm.NamaTim), q: toNum(tm.InnerJumlah) }); }
      if (tm.SakPolos) { const x = polos[tm.SakPolos] = polos[tm.SakPolos] || { kg: tm.SakPolos, jumlah: 0, tim: [] }; x.jumlah += toNum(tm.SakPolosJumlah); x.tim.push({ n: lblTim(tm.NamaTim), q: toNum(tm.SakPolosJumlah) }); }
      timList.push({ nama: tm.NamaTim, foreman: L.Foreman, tm, bagian, orang: orang.size, hasil, bahan, divisi: Data.divisiOf(tm, L), lain: String(tm.PekerjaanTim || '').trim(), ton: Data.targetTon(tm) });
    }));
    const urut = (a, b) => (a.bb === b.bb ? 0 : a.bb ? 1 : -1);
    const cat = {}; KAT_CATATAN.forEach((k) => { cat[k] = (t.catatan || []).filter((c) => d10(c.Tanggal) === tgl && (c.Kategori || 'Gudang') === k).map((c) => c.Isi); });
    return {
      tgl, J, blok: blok.sort(urut), timList,
      gudang: Object.values(gud).sort((a, b) => urut(a, b) || a.produk.localeCompare(b.produk)),
      sak: Object.values(sak).map((s) => ({ ...s, jumlah: Math.ceil(s.hasil / s.kg - 1e-9) })).sort((a, b) => urut(a, b) || a.produk.localeCompare(b.produk)),
      inner: Object.values(inner), polos: Object.values(polos), pesanan, cat,
      pic: [...new Set(Ls.map((l) => l.Foreman).filter(Boolean))], dicek: [...new Set(Ls.map((l) => l.DirekapOleh).filter(Boolean))],
      waktuRekap: Ls.map((l) => String(l.DirekapWaktu || '')).sort().pop() || ''
    };
  }

  // ================================================================ REKAP (Dashboard)
  /** x = { f, all, rows, hd, S, T, byProd, byTim, belumFinal, periodLabel } dari halaman Dashboard. */
  async function rekap(x) {
    if (!navigator.onLine) return toast('Membuat PDF butuh koneksi internet', 'bad');
    const { f, all, rows, hd, S, T } = x;
    const per = [...Data.groupBy(rows, (r) => r.Tanggal).entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([d, rr]) => {
      const s = Data.sum(rr), tg = T ? Data.target(all, rr, hd, f) : null;
      return { d, ...s, tgt: tg ? tg.target : 0, cap: tg ? tg.pct : null };
    });
    const hd2 = (cols) => `<tr>${cols.map((c, i) => `<td style="padding:3px 5px;background:#0f172a;color:#fff;font-weight:bold;${i ? 'text-align:right' : ''}">${c}</td>`).join('')}</tr>`;
    const r = (cols, st = '') => `<tr>${cols.map((c, i) => td(c, (i ? 'text-align:right;' : '') + st)).join('')}</tr>`;
    const tab = (head, body) => `<table style="width:100%;border-collapse:collapse;margin-top:4px">${hd2(head)}${body.join('')}</table>`;
    const lossCell = (s) => `${n(s.loss)} · ${fmt.pct(s.pct, 3)}`;
    const filt = [f.produk && 'produk ' + f.produk, f.tim && 'tim ' + f.tim, f.divisi && 'divisi ' + f.divisi].filter(Boolean).join(' · ');
    const stat = (lab, val, sub) => td(`<span style="font-size:7.5pt;color:${GR}">${lab}</span><br><b style="font-size:13pt">${val}</b>${sub ? `<br><span style="font-size:7.5pt;color:${GR}">${sub}</span>` : ''}`, `background:${ABU};width:25%`);
    const isi = `
      <table style="width:100%;border-collapse:collapse"><tr>
        <td style="vertical-align:top"><b style="font-size:10pt;color:#475569">PT. AGROFARM NUSA RAYA · GUDANG &amp; LOGISTIK</b><br><b style="font-size:19pt;color:#0f172a">REKAP REBAGGING</b></td>
        <td style="vertical-align:top;text-align:right;font-size:11pt"><b>Periode: ${esc(x.periodLabel)}</b>${filt ? `<br><span style="font-size:9pt">${esc(filt)}</span>` : ''}</td></tr></table>
      <table style="width:100%;border-collapse:collapse;margin:3px 0 6px"><tr><td style="background:#0f172a;height:2px;font-size:1pt">&nbsp;</td></tr></table>
      <table style="width:100%;border-collapse:collapse"><tr>${stat('HASIL REBAGGING', fmt.ton(S.h), n(S.h) + ' kg')}${stat('TOTAL BAHAN', fmt.ton(S.b), n(S.b) + ' kg')}
        ${stat('LOSSES', fmt.pct(S.pct, 3), n(S.loss) + ' kg · ' + Data.batasTeks())}${stat('PENCAPAIAN TARGET', T && T.pct !== null ? fmt.pct(T.pct, 1) : '–', T && T.target ? fmt.ton(T.hasil) + ' dari ' + fmt.ton(T.target) : 'tanpa data kehadiran')}</tr></table>
      ${x.belumFinal ? tbl([td(`Termasuk ${n(x.belumFinal)} kg hasil dari laporan yang belum Final.`, 'background:#fff7d6;border-color:#e9d98a')], 'margin-top:4px') : ''}
      ${bar('#1d4ed8', 'PER TANGGAL', 'Hasil, losses, dan pencapaian target harian (tim Rebagging 4 ton)')}
      ${tab(['Tanggal', 'Bahan (kg)', 'Hasil (kg)', 'Losses (kg · %)', 'Target (kg)', 'Capaian'], per.map((p) => r([fmt.date(p.d), n(p.b), n(p.h), lossCell(p), p.tgt ? n(p.tgt) : '–', p.cap === null ? '–' : fmt.pct(p.cap, 1)]))
        .concat([r(['<b>Total</b>', `<b>${n(S.b)}</b>`, `<b>${n(S.h)}</b>`, `<b>${lossCell(S)}</b>`, T && T.target ? `<b>${n(T.target)}</b>` : '–', T && T.pct !== null ? `<b>${fmt.pct(T.pct, 1)}</b>` : '–'], `background:${KUNING}`)]))}
      <table style="width:100%;border-collapse:collapse;margin-top:6px"><tr>
        <td style="width:58%;vertical-align:top;padding-right:4px">${bar('#15803d', 'PER PRODUK', 'Produk jadi (hasil)')}
          ${tab(['Produk', 'Bahan', 'Hasil', 'Losses'], x.byProd.map((p) => r([esc(p.produk), n(p.b), n(p.h), lossCell(p)])))}</td>
        <td style="width:42%;vertical-align:top;padding-left:4px">${bar('#9a3412', 'PER TIM', 'Laporan harian')}
          ${x.byTim.length ? tab(['Tim', 'Hasil', 'Losses'], x.byTim.map((p) => r([esc(lblTim(p.tim)), n(p.h), fmt.pct(p.pct, 3)]))) : tbl([td('Tidak ada data per tim', `color:${GR}`)])}</td></tr></table>
      <table style="width:100%;border-collapse:collapse;margin-top:12px"><tr><td style="width:52%"></td>${td(`<span style="font-size:7pt;color:${GR}">DIBUAT OLEH (MASTER)</span><br><br><b style="font-size:10pt">${esc(App.ctx.user.nama)}</b><br><span style="color:${GR}">_______________________________</span>`, `background:${ABU}`)}</tr></table>
      <p style="text-align:center;color:#9ca3af;font-size:7pt;margin-top:6px">Dicetak ${new Date().toLocaleString('id-ID')} · Gudang Rebagging v${esc(APP_BUILD)}</p>`;
    const nama = 'Rekap ' + (f.dari === f.sampai ? tglPanjang(f.dari) : `${tglPanjang(f.dari)} - ${tglPanjang(f.sampai)}`) + (filt ? ' (' + filt.replace(/\//g, '-') + ')' : '');
    await simpan('rekap', nama, dok(nama, isi));
  }

  return { harian, laporan, rekap, tglPanjang, susun, data, hariTgl: (t) => { const [, m, d] = String(t).slice(0, 10).split('-'); return `${namaHari(t)}, ${+d} ${BULAN[+m - 1].slice(0, 3)}`; } };
})();
