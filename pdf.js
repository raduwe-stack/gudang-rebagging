/* ============================================================
   FILE: pdf.js — PDF laporan harian & rekap (3.9.0, khusus Master)
   ------------------------------------------------------------
   HP menyusun dokumen (HTML sederhana: tabel + gaya inline) dari data yang sama
   dengan tampilan aplikasi, lalu server mengubahnya menjadi PDF dan menyimpannya di
   folder Drive "Gudang Rebagging - PDF" (subfolder Laporan Harian / Rekap).
   Tidak ada unduhan otomatis: hasilnya cukup tersimpan di Drive (link ditampilkan).

   Laporan harian = gabungan semua laporan FINAL pada satu tanggal (seperti aplikasi B):
   ringkasan FG/BB · Gudang (per blok, batch/JB) · HC (tim & personel) · Sak · Transportasi ·
   catatan · tanda tangan. Laporan yang belum Final tidak ikut dicetak (disebutkan jumlahnya).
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

  async function simpan(jenis, nama, html) {
    const tunggu = openSheet(`<h3>Membuat PDF…</h3><p class="small muted">${esc(nama)} sedang diubah menjadi PDF dan disimpan ke Drive. Biasanya 10–30 detik.</p><div class="skel line"></div>`);
    try {
      const r = await Api.call('pdf', { jenis, nama, html }, { timeout: 120000 });
      closeSheet();
      openSheet(`<h3>PDF tersimpan di Drive</h3><p class="small muted">${esc(r.nama)} · folder ${jenis === 'rekap' ? 'Rekap' : 'Laporan Harian'}</p>
        <a class="btn primary block" href="${esc(r.url)}" target="_blank" rel="noopener">${icon('note')} Buka PDF</a>
        <a class="btn block" style="margin-top:10px" href="${esc(r.folder)}" target="_blank" rel="noopener">Buka folder</a>
        <button class="btn block" style="margin-top:10px" onclick="closeSheet()">Tutup</button>`);
    } catch (err) {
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
  async function harian(tgl) {
    if (!(await segarkan())) return;
    const t = await DB.tables(['laporan', 'tim', 'blok', 'kehadiran', 'batchDiambil', 'tierDiambil', 'simpananPakai', 'catatan', 'produksi']);
    const hari = t.laporan.filter((l) => d10(l.Tanggal) === tgl && l.Status !== 'Draft');
    const Ls = hari.filter((l) => String(l.Rekap).toLowerCase() === 'direkap');
    if (!Ls.length) return toast(`Belum ada laporan Final pada ${fmt.date(tgl)}. Finalkan dulu laporannya.`, 'bad');
    const R = data(t, tgl, Ls);
    R.dilewati = hari.length - Ls.length;
    await simpan('harian', tglPanjang(tgl), dok('Laporan ' + tglPanjang(tgl), isiHarian(R)));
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
      const bagian = [...Data.groupBy(had, (x) => x.IDBagian || '-').values()].sort((a, b) => toNum(a[0].Bagian) - toNum(b[0].Bagian)).map((rr, i) => {
        const g = { JamMulai: rr[0].JamMulai, JamSelesai: rr[0].JamSelesai, IstirahatLembur: rr[0].IstirahatLembur };
        return { no: toNum(rr[0].Bagian) || i + 1, mulai: rr[0].JamMulai || '', selesai: rr[0].JamSelesai || '', lembur: toNum(rr[0].JamLembur) || Data.jamLembur(g),
          orang: rr.map((o) => ({ nama: o.Nama, tipe: o.Tipe || 'Borongan', pekerjaan: String(o.Pekerjaan || '').trim() })) };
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

  function isiHarian(R) {
    const kotakCat = (k) => (R.cat[k] || []).length ? tbl([td(`<b style="color:#92400e">Catatan ${k}</b><br>${R.cat[k].map((x) => '•&nbsp;&nbsp;' + esc(x)).join('<br>')}`, 'background:#fff7d6;border-color:#e9d98a')], 'margin-top:3px') : '';
    const kpi = (lab, val) => td(`<span style="font-size:7pt;color:${GR}">${lab}</span><br><b style="font-size:11pt">${val}</b>`, `background:${ABU}`);
    const ringkas = (kode, nama, warna, j) => `<tr>${td(`<b style="font-size:14pt;color:#fff">${kode}</b><br><span style="font-size:7pt;color:#fff">${nama}</span>`, `background:${warna};text-align:center;width:12%`)}
      ${kpi('TOTAL BAHAN', n(j.bahan) + ' Kg')}${kpi('TOTAL HASIL', n(j.hasil) + ' Kg')}${kpi('HASIL KOTOR', n(j.kotor) + ' Kg')}
      ${kpi('LOSSES', ((l) => n(l) + ' Kg · ' + pct(l, j.bahan - j.simpan))(j.bahan - j.hasil - j.simpan + (j.ex || 0)))}${kpi('TIM · ORANG', j.tim.size + ' · ' + j.orang.size)}</tr>`;

    // ---- Gudang: satu kartu per blok
    const kartuBlok = R.blok.map((k, i) => {
      const ls = k.bahan - k.hasil - k.simpan + k.ex;
      const kh = (x, al = 'left') => td(x, `font-size:7.5pt;color:${GR};background:#fafafa;text-align:${al}`);
      let isi;
      if (k.bb && k.tier.length) {
        let lastId = '';
        isi = [`${kh('No plat · Tgl')}${kh('Tier', 'center')}${kh('Qtt (Kg)', 'right')}`].concat(k.tier.map((x) => { const awal = x.id !== lastId; lastId = x.id;
          return `${td(awal ? `<b>${esc(x.plat)}</b><br><span style="font-size:7pt;color:${GR}">${x.tgl}</span>` : '')}${td(esc(x.kode), 'text-align:center')}${td(n(x.berat), 'text-align:right')}`; }));
      } else {
        isi = [`${kh('Tgl produksi')}${kh('Line · Kat', 'center')}${kh('Bahan (Kg)', 'right')}`].concat(k.batch.length
          ? k.batch.map((x) => `${td(x.curahGrup ? '<b>Curah</b>' : x.tgl)}${td(kat(x.line, [x.kat]), 'text-align:center')}${td(n(x.qty), 'text-align:right')}`)
          : [`${td('Input manual')}${td('—', 'text-align:center')}${td(n(k.bahan), 'text-align:right')}`]);
      }
      if (k.masuk > 0) isi.push(`${td('Simpanan masuk', `color:${GR}`)}${td('')}${td(n(k.masuk), 'text-align:right')}`);
      isi.push(`${td('<b>Total Bahan</b>', `background:${KUNING}`)}${td('', `background:${KUNING}`)}${td(`<b>${n(k.bahan)}</b>`, `background:${KUNING};text-align:right`)}`);
      isi.push(`${td('Qtt Hasil')}${td('')}${td(n(k.hasil), 'text-align:right')}`);
      if (k.kotor > 0) isi.push(`${td('Hasil kotor')}${td('')}${td(n(k.kotor), 'text-align:right')}`);
      if (k.simpan > 0) isi.push(`${td('Sisa disimpan')}${td('')}${td(n(k.simpan), 'text-align:right')}`);
      isi.push(`${td('Losses')}${td('')}${td(n(ls) + ' · ' + pct(ls, k.bahan - k.simpan), 'text-align:right')}`);
      if (k.ex) isi.push(`${td('Excess')}${td(esc(k.ketEx))}${td(n(k.ex), 'text-align:right')}`);   // 3.13.1
      return tbl([`${td(`<b>${kat('Blok ' + (i + 1) + ' · ' + k.produk, k.kats)}</b>${k.hasilProduk ? `<br><span style="font-size:7pt">→ ${esc(k.hasilProduk)}</span>` : ''}`, `background:${ABU}`)}${td(esc(lblTim(k.tim)) + ' · ' + (k.bb ? 'BB' : 'FG'), `background:${ABU};text-align:right;color:${GR};font-size:7.5pt;width:38%`)}`])
        + tbl(isi);
    });
    const tBlok = R.blok.map((k) => (k.bb && k.tier.length ? k.tier.length : Math.max(1, k.batch.length)) + 6 + (k.kotor > 0) + (k.masuk > 0) + (k.simpan > 0));
    const ringProduk = [];
    for (let i = 0; i < R.gudang.length; i += 2) ringProduk.push([R.gudang[i], R.gudang[i + 1]].map((g) => { if (!g) return td('', 'border:0');
      const ls = g.bahan - g.hasil - g.simpan + (g.ex || 0);
      return td(`<b>${kat(g.produk, [...g.kats])} (${g.bb ? 'BB' : 'FG'})</b>&nbsp;&nbsp; Bahan ${n(g.bahan)} · Hasil ${n(g.hasil)}${g.kotor > 0 ? ' · Kotor ' + n(g.kotor) : ''}${g.simpan > 0 ? ' · Disimpan ' + n(g.simpan) : ''} · Losses ${n(ls)} (${pct(ls, g.bahan - g.simpan)})`, `background:${ABU};width:50%`); }).join(''));

    // ---- HC: satu kartu per tim
    const kartuTim = R.timList.map((x, i) => {
      const w = x.hasil > 0 ? WARNA_TIM[i % WARNA_TIM.length] : ['#e5e7eb', '#374151'];
      const ket = x.lain ? `Pekerjaan lain: ${esc(x.lain)}` : !Data.isUtama(x.divisi) ? `Divisi ${esc(x.divisi)}` : `${esc(x.tm.Skema || 'Borongan')} · target ${n(x.ton)} t/org`;
      const bag = x.bagian.map((b) => tbl([td(`Bagian ${b.no} · ${esc(b.mulai)}–${esc(b.selesai)}${b.lembur ? ` (lembur ${n(b.lembur)} jam)` : ''}`, `font-size:7.5pt;color:${GR};background:#fafafa`)])
        + tbl(b.orang.map((o) => { const kd = o.pekerjaan ? 'L' : KODE_TIPE[o.tipe] || 'B', wt = WARNA_TIPE[kd] || ['#e5e7eb', '#374151'];
          return `${td(esc(o.nama) + (o.pekerjaan ? ` <span style="color:${GR};font-size:7pt">(${esc(o.pekerjaan)})</span>` : ''))}${td(`<b>${kd}</b>`, `text-align:center;width:16%;background:${wt[0]};color:${wt[1]}`)}`; }))).join('');
      return tbl([`${td(`<b>${esc(lblTim(x.nama))}</b>`, `background:${ABU}`)}${td('PIC ' + esc(x.foreman || ''), `background:${ABU};text-align:right;color:${GR};font-size:7.5pt`)}`])
        + tbl([td(ket, `font-size:7.5pt;color:${GR}`)]) + bag
        + tbl([`${td(`<span style="font-size:7pt">Org</span><br><b style="font-size:11pt">${x.orang}</b>`, `background:${w[0]};color:${w[1]};width:38%`)}${td(`<span style="font-size:7pt">Qtt Hasil (Kg)</span><br><b style="font-size:11pt">${x.hasil > 0 ? n(x.hasil) : '—'}</b>${x.hasil > 0 && x.orang ? `<br><span style="font-size:7pt">${n(x.hasil / x.orang)}/org</span>` : ''}`, `background:${w[0]};color:${w[1]};text-align:right`)}`]);
    });
    const tTim = R.timList.map((x) => 5 + x.bagian.reduce((s, b) => s + 1 + b.orang.length, 0));

    // ---- Sak & transportasi
    const ringTim = (a) => (a.length === 1 ? a[0].n : a.map((o) => o.n + ' ' + n(o.q)).join(', '));
    const sakRows = [`${td('Produk', `color:${GR};background:#fafafa`)}${td('Hasil (Kg)', `color:${GR};background:#fafafa;text-align:right`)}${td('Sak (lbr)', `color:${GR};background:#fafafa;text-align:right`)}`]
      .concat(R.sak.map((s) => `${td(esc(s.produk) + ` <span style="color:${GR}">· ${n(s.kg)} kg/sak</span>`)}${td(n(s.hasil), 'text-align:right')}${td(n(s.jumlah), 'text-align:right')}`))
      .concat([`${td('<b>Total sak</b>', `background:${KUNING}`)}${td('', `background:${KUNING}`)}${td(`<b>${n(R.sak.reduce((a, s) => a + s.jumlah, 0))}</b>`, `background:${KUNING};text-align:right`)}`]);
    const lain = (R.inner.length ? R.inner.map((x) => `${td('Inner ' + esc(x.kg) + ' Kg')}${td(`<b>${n(x.ball)} ball (${esc(ringTim(x.tim))})</b>`, 'text-align:right')}`) : [`${td('Inner')}${td('tidak ada', `color:${GR};text-align:right`)}`])
      .concat(R.polos.length ? R.polos.map((x) => `${td('Sak polos ' + esc(x.kg) + ' Kg')}${td(`<b>${n(x.jumlah)} (${esc(ringTim(x.tim))})</b>`, 'text-align:right')}`) : [`${td('Sak polos')}${td('tidak ada', `color:${GR};text-align:right`)}`]);
    const fork = R.timList.filter((x) => x.tm.Forklift);
    const tanpa = R.timList.filter((x) => !x.tm.Forklift).map((x) => lblTim(x.nama));
    const forkRows = fork.length ? fork.map((x) => td(`<b>${esc(lblTim(x.nama))} · ${esc(x.tm.Forklift)}</b>`, 'background:#f3e8ff;color:#6b21a8;text-align:center')) : [td('Tidak ada pemakaian forklift', `color:${GR}`)];

    const ttd = (judul, nama) => td(`<span style="font-size:7pt;color:${GR}">${judul}</span><br><br><b style="font-size:10pt">${esc(nama)}</b><br><span style="color:${GR}">_______________________________</span>`, `background:${ABU};width:48%`);
    return `
      <table style="width:100%;border-collapse:collapse"><tr>
        <td style="vertical-align:top"><b style="font-size:10pt;color:#475569">PT. AGROFARM NUSA RAYA · DAILY REPORT</b><br><b style="font-size:19pt;color:#0f172a">DAILY REPORT REBAGGING</b></td>
        <td style="vertical-align:top;text-align:right;font-size:11pt"><b>Hari: ${namaHari(R.tgl)}<br>Tanggal: ${tglPanjang(R.tgl)}<br>Foreman (PIC): ${esc(R.pic.join(', '))}</b></td></tr></table>
      <table style="width:100%;border-collapse:collapse;margin:3px 0 6px"><tr><td style="background:#0f172a;height:2px;font-size:1pt">&nbsp;</td></tr></table>
      <table style="width:100%;border-collapse:collapse">${ringkas('FG', 'PRODUK JADI', '#0e7490', R.J.fg)}${ringkas('BB', 'BAHAN BAKU', '#b45309', R.J.bb)}</table>
      ${bar('#1d4ed8', 'GUDANG', 'Total bahan dan hasil per blok produk, riwayat per batch')}
      ${kolom(kartuBlok, tBlok)}
      ${ringProduk.length ? tbl(ringProduk, 'margin-top:4px') : ''}${kotakCat('Gudang')}
      ${bar('#9a3412', 'HC', 'Anggota tim, tipe kerja, dan hasil per tim')}
      ${kolom(kartuTim, tTim)}
      ${tbl([`${td('<b>Keterangan</b>', `background:${ABU}`)}${['B', 'H', 'T'].map((k) => td(`<b>${k} = ${{ B: 'Borongan', H: 'Harian', T: 'Training (non target)' }[k]}</b>`, `background:${WARNA_TIPE[k][0]};color:${WARNA_TIPE[k][1]};text-align:center`)).join('')}${td('<b>L = Pekerjaan lain</b>', 'background:#e5e7eb;text-align:center')}`], 'margin-top:4px')}
      ${kotakCat('HC')}
      <table style="width:100%;border-collapse:collapse;margin-top:6px"><tr>
        <td style="width:50%;vertical-align:top;padding-right:4px">${bar('#15803d', 'SAK', 'Sak = Qtt Hasil ÷ kg per sak')}${tbl(sakRows)}${tbl(lain, 'margin-top:3px')}${kotakCat('Sak')}</td>
        <td style="width:50%;vertical-align:top;padding-left:4px">${bar('#7e22ce', 'TRANSPORTASI', 'Forklift dipakai')}${tbl(forkRows)}
          ${tbl([td('1 unit per tim · ' + (tanpa.length ? 'tanpa forklift: ' + esc(tanpa.join(', ')) : 'semua tim memakai forklift'), `color:${GR};border:0`)])}${kotakCat('Transportasi')}</td></tr></table>
      ${R.pesanan.length ? tbl([td('Pesanan khusus: ' + esc(R.pesanan.join('; ')), 'background:#fff7d6;border-color:#e9d98a')], 'margin-top:6px') : ''}
      ${R.dilewati ? tbl([td(`Catatan: ${R.dilewati} laporan belum Final tidak ikut dicetak.`, 'background:#fff7d6;border-color:#e9d98a')], 'margin-top:4px') : ''}
      <table style="width:100%;border-collapse:collapse;margin-top:10px"><tr>${ttd('DIBUAT OLEH (ADMIN)', R.pic.join(', '))}<td style="width:4%"></td>${ttd('DICEK OLEH (MASTER)', R.dicek.join(', ') || '________')}</tr></table>
      <p style="text-align:center;color:#9ca3af;font-size:7pt;margin-top:6px">No. laporan RB-${R.tgl.replace(/-/g, '')}${R.waktuRekap ? ' · Final ' + esc(R.waktuRekap) : ''} · Dicetak ${new Date().toLocaleString('id-ID')} · Gudang Rebagging v${esc(APP_BUILD)}</p>`;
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
        ${stat('LOSSES', fmt.pct(S.pct, 3), n(S.loss) + ' kg · batas 0,1%')}${stat('PENCAPAIAN TARGET', T && T.pct !== null ? fmt.pct(T.pct, 1) : '–', T && T.target ? fmt.ton(T.hasil) + ' dari ' + fmt.ton(T.target) : 'tanpa data kehadiran')}</tr></table>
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

  return { harian, rekap, tglPanjang };
})();
