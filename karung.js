/* ============================================================
   FILE: karung.js — Karung per pekerjaan, sortir, BAST, opname (KPI 1, 4, 5, 6)
   ------------------------------------------------------------
   Pekerjaan karung = satu JENIS karung (mis. "Sak 10/15", "Sak 10/15 ASP", "Sak Inabor10"); bisa dipakai beberapa produk.
     diambil   = AMBIL + TAMBAH + KOREKSI (lembar). Koreksi tidak mengubah baris lama:
                 baris KOREKSI berisi selisih, IDBlok = IDMutasi baris yang dikoreksi (hapus = koreksi ke 0).
     Pekerjaan BATAL (salah input, belum dipakai) tidak dihitung di mana pun.
     terpakai  = Σ hasil laporan (kg) ÷ isi sak, untuk baris produk yang memilih pekerjaan ini
     rusak     = diisi foreman di laporan harian
     sisa      = diambil − terpakai − rusak   (terbawa ke hari berikutnya)
     Tutup (BAST ke sablon): selisih = sisa − BAST; hilang = selisih jika > 0
   KPI 1 = 100% − Σ|selisih| ÷ Σ diambil · KPI 4 = (Σ rusak + Σ hilang) ÷ Σ diambil × 100 (bulan BAST)
   KPI 5 = Σ BAST sortir sak FG → sablon (lembar), dijumlah per tahun (Akumulatif)
   KPI 6 = rata-rata akurasi karung dan akurasi FG; akurasi = 100% − Σ|fisik − sistem| ÷ Σ sistem (opname bulanan) · ACC atasan 13 Des 2026, dipisah 3.13.2
   Input pekerjaan/BAST/opname: KHUSUS MASTER. Captain hanya melihat.
   ============================================================ */
const Karung = (() => {
  const T = ['karungKerja', 'karungMutasi', 'sortir', 'sortirBast', 'opname', 'laporan'];
  const SORTIR = { SAK_FG_SABLON: 'Sak FG → sablon', SAK_BEKAS_PRODUKSI: 'Sak bekas → produksi (resting)' };
  const d10 = (v) => String(v || '').slice(0, 10);
  const r2 = (n) => Math.round(n * 100) / 100;
  const isM = () => ((typeof App !== 'undefined' && App.ctx.user) || {}).peran === 'MASTER';

  /** Semua data karung + antrean HP yang belum terkirim. */
  async function load() {
    const t = await DB.tables(T);
    const pend = (await DB.all('outbox')).filter((x) => x.status === 'menunggu');
    const kerja = t.karungKerja.map((r) => ({ ...r }));
    const mut = t.karungMutasi.slice(), sortir = t.sortir.slice(), bast = t.sortirBast.slice(), opname = t.opname.slice();
    pend.forEach((it) => {
      const d = it.data || {}, id = 'antrean:' + it.uuid;
      if (it.type === 'karung_buka') { kerja.push({ IDKerja: id, Dibuka: d.Dibuka, NamaKarung: d.NamaKarung, Produk: (d.Produk || []).join(', '), IsiSak: d.IsiSak, Status: 'BUKA', _pending: true });
        mut.push({ IDKerja: id, Tanggal: d.Dibuka, Jenis: 'AMBIL', Lembar: d.Lembar }); }
      if (it.type === 'karung_tambah') mut.push({ IDKerja: d.IDKerja, Tanggal: d.Tanggal, Jenis: 'TAMBAH', Lembar: d.Lembar, _pending: true });
      if (it.type === 'karung_koreksi') mut.push({ IDKerja: d.IDKerja, Tanggal: '', Jenis: 'KOREKSI', Lembar: d.Delta, IDBlok: d.IDMutasi, Keterangan: (toNum(d.Lembar) ? 'Ubah jadi ' + d.Lembar + ' lembar' : 'Hapus') + ' · ' + d.Alasan, _pending: true });
      if (it.type === 'karung_batal') { const k = kerja.find((x) => x.IDKerja === d.IDKerja); if (k) Object.assign(k, { Status: 'BATAL', _pending: true }); }
      if (it.type === 'karung_tutup') { const k = kerja.find((x) => x.IDKerja === d.IDKerja); if (k) Object.assign(k, { Status: 'TUTUP', Ditutup: d.Ditutup, BASTLembar: d.BASTLembar, NoBAST: d.NoBAST, _pending: true }); }
      if (it.type === 'sortir_bast') { if (Array.isArray(d.items)) d.items.forEach((x) => bast.push({ IDBast: id, Tanggal: d.Tanggal, NoBAST: d.NoBAST, Keterangan: d.Keterangan, Produk: prodKey(x.Produk), Sortir: x.Sortir, Lembar: x.Lembar, Alasan: x.Alasan, _pending: true }));
        else bast.push({ ...d, IDBast: id, _pending: true }); }
      if (it.type === 'sortir_bast_batal') bast.forEach((b) => { if (b.IDBast === d.IDBast) Object.assign(b, { Status: 'BATAL', Alasan: [b.Alasan, 'Dibatalkan: ' + d.Alasan].filter(Boolean).join(' · '), _pending: true }); });
      if (it.type === 'opname') d.items.forEach((x) => opname.push({ ...x, IDOpname: id, Periode: d.Bulan, Tanggal: d.Tanggal, _pending: true }));
      if (it.type === 'opname_ubah') opname.forEach((o) => { if (o.IDOpname === d.IDOpname && String(o.Item).trim() === String(d.Item).trim()) Object.assign(o, { Sistem: d.Sistem, Fisik: d.Fisik, Diubah: [o.Diubah, 'Diubah: ' + d.Alasan].filter(Boolean).join(' | '), _pending: true }); });
      if (it.type === 'opname_batal') opname.forEach((o) => { if (o.IDOpname === d.IDOpname) Object.assign(o, { Status: 'BATAL', Diubah: [o.Diubah, 'Dibatalkan: ' + d.Alasan].filter(Boolean).join(' | '), _pending: true }); });
      if (it.type === 'laporan_harian') {
        (d.tim || []).forEach((tm) => (tm.bagian || []).forEach((g) => (g.blok || []).forEach((k) => {
          if (!k.IDKerja) return; const kr = kerja.find((x) => x.IDKerja === k.IDKerja);
          mut.push({ IDKerja: k.IDKerja, Tanggal: d.Tanggal, Jenis: 'PAKAI', Lembar: toNum(k.QttHasil) / (toNum(kr && kr.IsiSak) || 25), Keterangan: k.Produk, _pending: true });
        })));
        (d.karungRusak || []).forEach((x) => { if (toNum(x.Lembar)) mut.push({ IDKerja: x.IDKerja, Tanggal: d.Tanggal, Jenis: 'RUSAK', Lembar: x.Lembar, _pending: true }); });
        (d.sortir || []).forEach((x) => { if (toNum(x.Lembar)) sortir.push({ ...x, Tanggal: d.Tanggal, _pending: true }); });
      }
    });
    // 3.23: sortir sak FG per produk dari laporan FINAL − BAST yang tidak dibatalkan
    const fin = new Set(t.laporan.filter((l) => String(l.Rekap).toLowerCase() === 'direkap' && String(l.Status).toLowerCase() !== 'diganti').map((l) => l.IDLaporan));
    const pool = {}, gp = (p) => (pool[p] = pool[p] || { produk: p, masuk: 0, ditutup: 0, tunggu: 0 });
    sortir.forEach((x) => { if (x.Jenis !== 'SAK_FG_SABLON') return; const P = prodKey(x.Produk || ''); if (!P) return;
      if (!x._pending && fin.has(x.IDLaporan)) gp(P).masuk += toNum(x.Lembar); else gp(P).tunggu += toNum(x.Lembar); });
    bast.forEach((b) => { if (String(b.Status).toUpperCase() === 'BATAL' || !b.Produk) return; gp(prodKey(b.Produk)).ditutup += toNum(b.Sortir); });
    Object.values(pool).forEach((p) => { p.belum = p.masuk - p.ditutup; });
    return { kerja: hitung(kerja, mut).filter((k) => !k.batal), mut, sortir, bast, opname, pool: Object.values(pool).sort((a, b) => a.produk.localeCompare(b.produk, 'id', { numeric: true })) };
  }

  function hitung(kerja, mut) {
    return kerja.map((k) => {
      const m = mut.filter((x) => x.IDKerja === k.IDKerja);
      const s = (j) => m.filter((x) => j.includes(x.Jenis)).reduce((a, x) => a + toNum(x.Lembar), 0);
      const diambil = s(['AMBIL', 'TAMBAH', 'KOREKSI']), pakai = r2(s(['PAKAI'])), rusak = s(['RUSAK']);
      const sisa = r2(diambil - pakai - rusak);
      const tutup = String(k.Status).toUpperCase() === 'TUTUP', batal = String(k.Status).toUpperCase() === 'BATAL';
      const bast = tutup ? toNum(k.BASTLembar) : null;
      const selisih = tutup ? r2(sisa - bast) : null;
      const produk = [...new Set(m.filter((x) => x.Jenis === 'PAKAI' && x.Keterangan).map((x) => prodKey(x.Keterangan)))];
      return { id: k.IDKerja, nama: k.NamaKarung, produkRencana: String(k.Produk || ''), produk, isi: toNum(k.IsiSak) || 25, dibuka: d10(k.Dibuka), ditutup: d10(k.Ditutup),
        tutup, batal, diambil, pakai, rusak, sisa, bast, selisih, hilang: tutup ? Math.max(0, selisih) : 0, noBast: k.NoBAST || '', ket: k.Keterangan || '', pending: !!k._pending, mut: m };
    }).sort((a, b) => (a.tutup - b.tutup) || b.dibuka.localeCompare(a.dibuka));
  }

  /** Pekerjaan BUKA untuk pilihan di laporan harian. Yang mencantumkan produk itu didahulukan. */
  async function terbuka() {
    const c = await load();
    return c.kerja.filter((k) => !k.tutup && !k.pending);
  }

  /** Nilai KPI per bulan untuk satu tahun (null = belum ada data). */
  /** 3.13.2: KPI 6 = akurasi karung (lembar) dan akurasi FG (kg) dihitung terpisah lalu dirata-rata.
   *  Akurasi satu jenis = 100% − Σ|fisik − sistem| ÷ Σ sistem. Jenis tanpa baris tidak ikut dirata-rata. */
  function akurasiOpname(op) {
    const per = (j) => { const r = op.filter((x) => (String(x.Jenis).toUpperCase() === 'FG' ? 'FG' : 'KARUNG') === j); const sis = r.reduce((s, x) => s + toNum(x.Sistem), 0), sel = r.reduce((s, x) => s + Math.abs(toNum(x.Fisik) - toNum(x.Sistem)), 0);
      if (!r.length) return null; if (!sis) return sel ? 0 : 100; return Math.max(0, 100 - sel / sis * 100); };
    const v = ['KARUNG', 'FG'].map(per).filter((x) => x !== null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }
  async function kpi(year) {
    const c = await load();
    const out = { k1: Array(12).fill(null), k4: Array(12).fill(null), k5: Array(12).fill(null), k6: Array(12).fill(null) };
    for (let m = 0; m < 12; m++) {
      const ym = `${year}-${String(m + 1).padStart(2, '0')}`;
      const tt = c.kerja.filter((k) => k.tutup && k.ditutup.slice(0, 7) === ym);
      const ambil = tt.reduce((s, k) => s + k.diambil, 0);
      if (tt.length && ambil) {
        out.k1[m] = Math.max(0, 100 - tt.reduce((s, k) => s + Math.abs(k.selisih), 0) / ambil * 100);
        out.k4[m] = tt.reduce((s, k) => s + k.rusak + k.hilang, 0) / ambil * 100;
      }
      const b = c.bast.filter((x) => d10(x.Tanggal).slice(0, 7) === ym && String(x.Status).toUpperCase() !== 'BATAL');
      if (b.length) out.k5[m] = b.reduce((s, x) => s + toNum(x.Lembar), 0);
      const op = c.opname.filter((x) => String(x.Periode || '').slice(0, 7) === ym && String(x.Status).toUpperCase() !== 'BATAL');
      out.k6[m] = akurasiOpname(op);
    }
    return out;
  }

  // ================================================================ HALAMAN
  let tab = 'kerja';
  async function page(el) {
    const c = await load();
    const M = isM();
    const buka = c.kerja.filter((k) => !k.tutup), tutup = c.kerja.filter((k) => k.tutup);
    const y = String(new Date().getFullYear());
    const n = (v) => fmt.num(r2(v));

    el.innerHTML = `<div class="view">
      <div class="view-head"><h1>Karung FG</h1><p>Pekerjaan karung dari sablon dan hasil sortir · ${M ? 'Master' : 'hanya lihat'}</p></div>
      <div class="seg" style="margin-bottom:12px">
        <button data-tab="kerja" class="${tab === 'kerja' ? 'on' : ''}">Pekerjaan (${buka.length})</button>
        <button data-tab="sortir" class="${tab === 'sortir' ? 'on' : ''}">Hasil sortir${c.pool.some((p) => p.belum > 0) ? ' (' + c.pool.filter((p) => p.belum > 0).length + ')' : ''}</button>
        <button data-tab="riwayat" class="${tab === 'riwayat' ? 'on' : ''}">Riwayat</button>
        <button data-tab="opname" class="${tab === 'opname' ? 'on' : ''}">Opname</button></div>
      ${tab === 'kerja' ? `
        ${M ? `<button class="btn primary" data-act="buka" style="margin-bottom:12px">${icon('plus')} Buka pekerjaan karung</button>` : ''}
        ${buka.length ? buka.map((k) => kartu(k, M)).join('') : emptyState('box', 'Tidak ada pekerjaan terbuka', M ? 'Buka pekerjaan saat karung diambil dari gudang sablon.' : '')}
        ${tutup.length ? `<h3 style="margin:18px 0 8px">Sudah ditutup (BAST)</h3>${tutup.map((k) => kartu(k, false)).join('')}` : ''}`
      : tab === 'riwayat' ? await riwayatHtml(c)
      : tab === 'sortir' ? sortirHtml(c, M)
      : `
        <p class="small muted" style="margin:0 0 8px">KPI 6 · Akurasi stok karung dan FG menunggu rebagging di area Opersak. FG siap kirim tidak termasuk.</p>
        ${M ? `<button class="btn primary" data-act="opname" style="margin:12px 0">${icon('plus')} Input opname bulanan</button>` : ''}
        ${opnameList(c.opname)}`}
    </div>`;

    el.onclick = (e) => {
      const tb = e.target.closest('[data-tab]'); if (tb) { tab = tb.dataset.tab; return page(el); }
      const hr = e.target.closest('[data-hari]'); if (hr) return hariSheet(hr.dataset.hari);
      const a = e.target.closest('[data-act]'); if (!a) return;
      const k = c.kerja.find((x) => x.id === a.dataset.id);
      if (a.dataset.act === 'buka') return formBuka();
      if (a.dataset.act === 'tambah') return formTambah(k);
      if (a.dataset.act === 'tutup') return formTutup(k);
      if (a.dataset.act === 'detail') return detail(k, M);
      if (a.dataset.act === 'batal') return formBatal(k);
      if (a.dataset.act === 'srall') { $$('.sr-cb', el).forEach((x) => { x.checked = a.checked; }); return; }
      if (a.dataset.act === 'bast') { const ids = $$('.sr-cb:checked', el).map((x) => x.value); if (!ids.length) return toast('Centang produk yang diserahkan ke sablon', 'bad');
        return formTutupBast(c.pool.filter((p) => ids.includes(p.produk))); }
      if (a.dataset.act === 'bastbatal') return formBastBatal(c.bast.filter((b) => b.IDBast === a.dataset.id));
      if (a.dataset.act === 'opname') return formOpname(c);
      if (a.dataset.act === 'opubah') { const o = c.opname.find((x) => x.IDOpname === a.dataset.id && String(x.Item).trim() === a.dataset.item); if (o) return formOpnameUbah(o); }
      if (a.dataset.act === 'opbatal') return formOpnameBatal(c.opname.filter((x) => x.IDOpname === a.dataset.id));
    };
  }

  // ---------------------------------------------------------------- 3.16 Riwayat per tanggal
  let RW = null;   // data hari → kejadian (dipakai sheet rincian)
  async function riwayatHtml(c) {
    const tb = await DB.tables(['blok', 'tim', 'laporan']).catch(() => ({ blok: [], tim: [], laporan: [] }));
    const timById = {}; tb.tim.forEach((x) => { timById[x.IDTim] = x.NamaTim; });
    const timByBlok = {}; tb.blok.forEach((x) => { timByBlok[x.IDBlok] = timById[x.IDTim]; });
    const lapAda = new Set(tb.laporan.map((l) => l.IDLaporan));
    const kerja = {}; c.kerja.forEach((k) => { kerja[k.id] = k; });
    const H = new Map(); const hari = (d) => { if (!H.has(d)) H.set(d, { tgl: d, ev: [], pakai: 0, rusak: 0, ambil: 0, bast: 0, sortir: 0, karung: new Set(), lap: new Set() }); return H.get(d); };
    c.mut.forEach((m) => { const k = kerja[m.IDKerja]; if (!k) return; const h = hari(d10(m.Tanggal)), q = toNum(m.Lembar);
      h.karung.add(k.nama); if (m.IDLaporan) h.lap.add(m.IDLaporan);
      if (m.Jenis === 'PAKAI') h.pakai += q; else if (m.Jenis === 'RUSAK') h.rusak += q; else h.ambil += q;
      h.ev.push({ grp: k.nama, jenis: m.Jenis, judul: m.Jenis === 'PAKAI' ? `Tim ${timByBlok[m.IDBlok] || '-'} · ${m.Keterangan || ''}` : m.Jenis === 'RUSAK' ? 'dicatat foreman' : m.Jenis === 'AMBIL' ? 'buka pekerjaan · diambil dari sablon' : m.Jenis === 'TAMBAH' ? 'tambahan dari sablon' : 'koreksi Master',
        sub: [m.Input, m.Keterangan && m.Jenis !== 'PAKAI' ? m.Keterangan : '', m.Oleh].filter(Boolean).join(' · '), q, lap: m.IDLaporan && lapAda.has(m.IDLaporan) ? m.IDLaporan : '' }); });
    c.kerja.filter((k) => k.tutup).forEach((k) => { const h = hari(k.ditutup); h.karung.add(k.nama); h.bast++;
      h.ev.push({ grp: k.nama + ' (ditutup)', jenis: 'BAST', judul: 'dikembalikan ke sablon', sub: `sisa sistem ${fmt.num(r2(k.sisa))} · fisik ${fmt.num(k.bast)} · selisih ${fmt.num(-k.selisih)}${k.noBast ? ' · ' + k.noBast : ''}`, q: k.bast }); });
    c.sortir.forEach((x) => { const h = hari(d10(x.Tanggal)), q = toNum(x.Lembar); h.sortir += x.Jenis === 'SAK_FG_SABLON' ? q : 0;
      h.ev.push({ grp: 'Sortir', jenis: 'SORTIR', judul: SORTIR[x.Jenis] || x.Jenis, sub: [x.Keterangan, x.Oleh].filter(Boolean).join(' · '), q, lap: x.IDLaporan && lapAda.has(x.IDLaporan) ? x.IDLaporan : '' }); });
    c.bast.forEach((x) => { const h = hari(d10(x.Tanggal)), q = toNum(x.Lembar); h.bast++;
      h.ev.push({ grp: 'BAST sortir ke sablon', jenis: 'BAST', judul: 'layak diserahkan ke sablon', sub: [x.NoBAST, x.Keterangan, x.Oleh].filter(Boolean).join(' · '), q }); });
    RW = H;
    const days = [...H.values()].filter((h) => h.tgl).sort((a, b) => b.tgl.localeCompare(a.tgl));
    if (!days.length) return emptyState('box', 'Belum ada riwayat', 'Riwayat muncul setelah ada pekerjaan karung, laporan, atau sortir.');
    const n = (v) => fmt.num(r2(v));
    const ket = (h) => [...h.karung].slice(0, 2).join(', ') + (h.karung.size > 2 ? ' …' : '') + (h.lap.size ? ` · ${h.lap.size} laporan` : '') + (h.bast ? ' · BAST' : '') + (h.sortir ? ' · sortir' : '');
    return `<p class="small muted" style="margin:0 0 8px">Satu baris per tanggal. Ketuk tanggal untuk melihat semua kejadian karung &amp; sortir di hari itu.</p>` +
      perBulanHtml(days, (h) => h.tgl, (h) => `<div class="item tap" data-hari="${h.tgl}"><div class="body"><div class="t">${fmt.date(h.tgl)}</div><div class="s">${esc(ket(h) || '-')}</div></div>
        <div class="r"><b class="num">${h.pakai ? n(h.pakai) + ' lbr' : h.ambil ? n(h.ambil) + ' lbr' : ''}</b><div class="small muted">${h.pakai ? 'pakai' : h.ambil ? 'diambil' : ''}${h.rusak ? ' · rusak ' + n(h.rusak) : ''}</div></div></div>`,
      (xs) => `pakai ${n(xs.reduce((a, h) => a + h.pakai, 0))} lembar · rusak ${n(xs.reduce((a, h) => a + h.rusak, 0))}${xs.some((h) => h.bast) ? ' · ' + xs.reduce((a, h) => a + h.bast, 0) + ' BAST' : ''}`);
  }
  function hariSheet(tgl) {
    const h = RW && RW.get(tgl); if (!h) return;
    const n = (v) => fmt.num(r2(v));
    const PILL = { PAKAI: 'out', RUSAK: 'rs', BAST: 'bs', SORTIR: 'in', AMBIL: 'in', TAMBAH: 'in', KOREKSI: 'bs' };
    const grp = new Map(); h.ev.forEach((e) => { if (!grp.has(e.grp)) grp.set(e.grp, []); grp.get(e.grp).push(e); });
    openSheet(`<h3>${fmt.dateLong(tgl)}</h3><p class="small muted" style="margin-top:-6px">Semua kejadian karung &amp; sortir di hari ini</p>
      ${[...grp.entries()].map(([g, es]) => `<div class="kr-sec">${esc(g)}</div><div class="list">${es.map((e) => `<div class="item ${e.lap ? 'tap' : ''}" ${e.lap ? `data-lap="${esc(e.lap)}"` : ''}>
        <div class="body"><div class="t"><span class="pill ${PILL[e.jenis] || ''}">${esc(e.jenis)}</span>${esc(e.judul)}</div><div class="s">${esc(e.sub || '')}</div></div><div class="r"><b class="num">${n(e.q)}</b> <span class="small muted">lbr</span></div></div>`).join('')}</div>`).join('')}
      <div class="row3 small" style="margin-top:10px"><div><div class="muted">Pakai</div><b>${n(h.pakai)}</b></div><div><div class="muted">Rusak</div><b>${n(h.rusak)}</b></div><div><div class="muted">Sortir FG → sablon</div><b>${n(h.sortir)}</b></div></div>
      <p class="small muted">Ketuk baris yang berasal dari laporan untuk membuka laporannya.</p>
      <button class="btn block" data-a="close">Tutup</button>`, (sh) => {
      sh.addEventListener('click', (e) => {
        const x = e.target.closest('[data-lap]'); if (x) { closeSheet(); setTimeout(() => Lap.detail(x.dataset.lap), 50); return; }
        if (e.target.closest('[data-a=close]')) closeSheet();
      });
    });
  }

  function kartu(k, M) {
    const n = (v) => fmt.num(r2(v));
    return `<div class="card"><div class="card-h"><h3>${esc(k.nama)}</h3><span class="badge ${k.tutup ? '' : 'ok'}">${k.tutup ? 'Ditutup ' + fmt.date(k.ditutup) : 'Buka'}${k.pending ? ' · antrean' : ''}</span></div>
      <p class="small muted" style="margin:0 0 8px">${esc(k.id)} · dibuka ${fmt.date(k.dibuka)} · isi ${k.isi} kg/sak${k.produk.length ? ' · dipakai: ' + esc(k.produk.join(', ')) : k.produkRencana ? ' · rencana: ' + esc(k.produkRencana) : ''}</p>
      <div class="row3 small"><div><div class="muted">Diambil</div><b>${n(k.diambil)}</b></div><div><div class="muted">Terpakai</div><b>${n(k.pakai)}</b></div><div><div class="muted">Rusak</div><b>${n(k.rusak)}</b></div></div>
      <div class="row3 small" style="margin-top:8px"><div><div class="muted">Sisa sistem</div><b>${n(k.sisa)}</b></div>
        ${k.tutup ? `<div><div class="muted">BAST</div><b>${n(k.bast)}</b></div><div><div class="muted">Selisih</div><b class="${Math.abs(k.selisih) > 0.5 ? 'bad' : ''}">${n(k.selisih)}</b>${k.hilang > 0 ? ' <span class="badge bad">hilang</span>' : ''}</div>` : ''}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
        <button class="btn sm" data-act="detail" data-id="${esc(k.id)}">Riwayat</button>
        ${M && !k.tutup && !k.pending ? `<button class="btn sm" data-act="tambah" data-id="${esc(k.id)}">${icon('plus')} Tambah karung</button><button class="btn sm primary" data-act="tutup" data-id="${esc(k.id)}">Tutup (BAST)</button>` : ''}
        ${M && !k.tutup && !k.pending && !k.pakai && !k.rusak ? `<button class="btn sm ghost" data-act="batal" data-id="${esc(k.id)}">Batalkan pekerjaan</button>` : ''}</div>
      ${M && !k.tutup && !k.pending ? '<p class="small muted" style="margin:8px 0 0">Salah isi jumlah diambil/tambahan? Buka Riwayat → Ubah atau Hapus.</p>' : ''}</div>`;
  }

  function detail(k, M) {
    const L = { AMBIL: 'Diambil', TAMBAH: 'Tambahan', PAKAI: 'Terpakai', RUSAK: 'Rusak' };
    const bisaUbah = M && !k.tutup && !k.pending;
    const kor = (x) => k.mut.filter((m) => m.Jenis === 'KOREKSI' && x.IDMutasi && m.IDBlok === x.IDMutasi);
    const efektif = (x) => toNum(x.Lembar) + kor(x).reduce((a, m) => a + toNum(m.Lembar), 0);
    const rows = k.mut.filter((x) => x.Jenis !== 'KOREKSI').sort((a, b) => d10(a.Tanggal).localeCompare(d10(b.Tanggal)));
    const baris = (x, i) => {
      const masuk = x.Jenis === 'AMBIL' || x.Jenis === 'TAMBAH', ks = masuk ? kor(x) : [], ef = masuk ? efektif(x) : toNum(x.Lembar);
      const ubahOk = bisaUbah && masuk && x.IDMutasi && !x._pending && !ks.some((m) => m._pending);
      return `<div class="item" style="${masuk && ef === 0 && ks.length ? 'opacity:.55' : ''}"><div class="body"><div class="t">${fmt.date(d10(x.Tanggal))} · ${L[x.Jenis] || x.Jenis}${masuk && ef === 0 && ks.length ? ' <span class="badge bad">dihapus</span>' : ''}</div>
        <div class="s">${esc([x.Keterangan, x.Input].filter(Boolean).join(' · '))}${x._pending ? ' · antrean' : ''}</div>
        ${ks.map((m) => `<div class="s" style="color:var(--warn)">↳ ${esc(m.Keterangan || 'Koreksi')}${m.Oleh ? ' · ' + esc(m.Oleh) : ''}${m._pending ? ' · antrean' : ''}</div>`).join('')}
        ${ubahOk ? `<div style="display:flex;gap:8px;margin-top:6px"><button class="btn sm" data-kor="${i}">Ubah</button>${ef > 0 ? `<button class="btn sm ghost" data-hapus="${i}">Hapus</button>` : ''}</div>` : ''}</div>
        <div class="r"><b>${masuk ? '+' : '−'}${fmt.num(r2(ef))}</b>${ks.length ? `<div class="small muted"><s>${fmt.num(r2(toNum(x.Lembar)))}</s></div>` : ''}</div></div>`;
    };
    openSheet(`<h3>${esc(k.nama)}</h3><p class="small muted">${esc(k.id)}${k.noBast ? ' · BAST ' + esc(k.noBast) : ''} · diambil total ${fmt.num(r2(k.diambil))} lembar</p>
      <div style="max-height:55vh;overflow:auto">${rows.map(baris).join('')}</div>
      ${bisaUbah ? '<p class="small muted">Ubah/Hapus tidak menghapus catatan lama: koreksi dicatat sebagai baris baru beserta alasan dan nama Master.</p>' : ''}`, (sh) => {
      sh.onclick = (e) => {
        const b = e.target.closest('[data-kor],[data-hapus]'); if (!b) return;
        const x = rows[+(b.dataset.kor || b.dataset.hapus)];
        formKoreksi(k, x, efektif(x), b.dataset.hapus !== undefined);
      };
    });
  }

  function formKoreksi(k, x, sekarang, hapus) {
    const jenis = x.Jenis === 'AMBIL' ? 'karung diambil' : 'tambahan karung';
    openSheet(`<h3>${hapus ? 'Hapus' : 'Ubah'} ${jenis}</h3>
      <p class="small muted">${esc(k.nama)} · ${fmt.date(d10(x.Tanggal))} · sekarang <b>${fmt.num(sekarang)}</b> lembar (${fmt.num(r2(sekarang * k.isi / 1000))} ton)</p>
      ${hapus ? `<p class="small">Jumlah ini akan menjadi <b>0</b>. Catatan lama tetap tersimpan sebagai riwayat.</p>` : `<p class="small" style="margin:0 0 6px"><b>Jumlah yang benar</b></p>${qtyField()}`}
      <div class="field"><label>Alasan (wajib)</label><input class="input" id="ka" placeholder="mis. salah ketik, seharusnya 80 ton"></div>
      <button class="btn ${hapus ? 'danger' : 'primary'} block" id="ksave">${hapus ? 'Hapus' : 'Simpan koreksi'}</button>`, (sh) => {
      const q = hapus ? null : qtyWire(sh, () => k.isi);
      $('#ksave', sh).onclick = () => {
        const L = hapus ? 0 : q.lembar(), alasan = $('#ka', sh).value.trim();
        if (!hapus && ($('#kq', sh).value === '' || L < 0)) return toast('Isi jumlah yang benar', 'bad');
        if (L === sekarang) return toast('Jumlahnya sama dengan sekarang', 'bad');
        if (!alasan) return toast('Isi alasan koreksi', 'bad');
        kirim('karung_koreksi', { IDKerja: k.id, IDMutasi: x.IDMutasi, Lembar: L, Delta: L - sekarang, Input: hapus ? '' : q.input(), Alasan: alasan },
          `${hapus ? 'Hapus' : 'Koreksi'} ${jenis} ${k.nama} · ${sekarang} → ${L} lembar`);
      };
    });
  }

  function formBatal(k) {
    openSheet(`<h3>Batalkan pekerjaan · ${esc(k.nama)}</h3>
      <p class="small muted">${esc(k.id)} · diambil ${fmt.num(r2(k.diambil))} lembar. Pekerjaan belum dipakai di laporan, jadi bisa dibatalkan. Pekerjaan hilang dari daftar dan tidak masuk KPI; catatannya tetap ada di spreadsheet (Status BATAL).</p>
      <div class="field"><label>Alasan <span class="muted">(opsional)</span></label><input class="input" id="ka" placeholder="mis. salah jenis karung"></div>
      <button class="btn danger block" id="ksave">Batalkan pekerjaan</button>`, (sh) => {
      $('#ksave', sh).onclick = () => { const alasan = $('#ka', sh).value.trim();
        kirim('karung_batal', { IDKerja: k.id, Alasan: alasan }, `Batalkan pekerjaan karung ${k.nama}`); };
    });
  }

  // ---- input lembar atau ton
  const qtyField = (isi) => `<div class="row2"><div class="field"><label>Jumlah</label><input class="input" type="number" inputmode="decimal" id="kq"></div>
    <div class="field"><label>Satuan</label><div class="seg" id="ksat"><button type="button" data-s="lembar" class="on">Lembar</button><button type="button" data-s="ton">Ton</button></div></div></div>
    <p class="small muted" id="kconv" style="margin:-4px 0 10px">${isi ? '' : ''}</p>`;
  function qtyWire(sh, getIsi) {
    let sat = 'lembar';
    const conv = () => { const q = toNum($('#kq', sh).value), isi = getIsi();
      $('#kconv', sh).textContent = sat === 'ton' ? `= ${fmt.num(Math.round(q * 1000 / isi))} lembar (isi ${isi} kg/sak, 1 ton = ${1000 / isi} lembar)` : ''; };
    $('#ksat', sh).onclick = (e) => { const b = e.target.closest('[data-s]'); if (!b) return; sat = b.dataset.s; $$('#ksat button', sh).forEach((x) => x.classList.toggle('on', x === b)); conv(); };
    $('#kq', sh).oninput = conv;
    return { lembar: () => { const q = toNum($('#kq', sh).value); return sat === 'ton' ? Math.round(q * 1000 / getIsi()) : Math.round(q); },
      input: () => `${$('#kq', sh).value} ${sat}`, conv };
  }
  const kirim = async (type, data, label) => { await Sync.enqueue(type, data, label); closeSheet(); toast(navigator.onLine ? 'Disimpan dan sedang dikirim' : 'Tersimpan di HP', 'ok'); App.refreshView(); };

  function formBuka() {
    let isi = 25;
    openSheet(`<h3>Buka pekerjaan karung</h3>
      <div class="field"><label>Tanggal</label><input class="input" type="date" id="kd" value="${todayISO()}" max="${todayISO()}"></div>
      <div class="field"><label>Nama / jenis karung</label><input class="input" id="kn" placeholder="mis. Sak 10/15 ASP"></div>
      <div class="field"><label>Rencana produk (opsional, pisahkan koma)</label><input class="input" id="kp" placeholder="mis. 10/15/6 ASP, ZnCuS"></div>
      <div class="field"><label>Isi per sak</label><div class="seg" id="kisi"><button type="button" data-i="25" class="on">25 kg (1 ton = 40 lembar)</button><button type="button" data-i="50">50 kg (1 ton = 20 lembar)</button></div></div>
      <p class="small" style="margin:0 0 6px"><b>Karung diambil</b></p>${qtyField()}
      <div class="field"><label>Keterangan</label><input class="input" id="kk" placeholder="opsional"></div>
      <button class="btn primary block" id="ksave">Simpan</button>`, (sh) => {
      const q = qtyWire(sh, () => isi);
      $('#kisi', sh).onclick = (e) => { const b = e.target.closest('[data-i]'); if (!b) return; isi = +b.dataset.i; $$('#kisi button', sh).forEach((x) => x.classList.toggle('on', x === b)); q.conv(); };
      $('#ksave', sh).onclick = () => {
        const nama = $('#kn', sh).value.trim(), L = q.lembar();
        if (!nama) return toast('Isi nama/jenis karung', 'bad'); if (!(L > 0)) return toast('Isi jumlah karung diambil', 'bad');
        kirim('karung_buka', { Dibuka: $('#kd', sh).value, NamaKarung: nama, Produk: $('#kp', sh).value.split(',').map((s) => prodKey(s)).filter(Boolean), IsiSak: isi, Lembar: L, Input: q.input(), Keterangan: $('#kk', sh).value.trim() },
          `Buka pekerjaan karung ${nama} · ${L} lembar`);
      };
    });
  }
  function formTambah(k) {
    openSheet(`<h3>Tambah karung · ${esc(k.nama)}</h3>
      <div class="field"><label>Tanggal</label><input class="input" type="date" id="kd" value="${todayISO()}" max="${todayISO()}"></div>${qtyField()}
      <div class="field"><label>Keterangan</label><input class="input" id="kk" placeholder="opsional"></div>
      <button class="btn primary block" id="ksave">Simpan</button>`, (sh) => {
      const q = qtyWire(sh, () => k.isi);
      $('#ksave', sh).onclick = () => { const L = q.lembar(); if (!(L > 0)) return toast('Isi jumlah', 'bad');
        kirim('karung_tambah', { IDKerja: k.id, Tanggal: $('#kd', sh).value, Lembar: L, Input: q.input(), Keterangan: $('#kk', sh).value.trim() }, `Tambah karung ${k.nama} · ${L} lembar`); };
    });
  }
  function formTutup(k) {
    openSheet(`<h3>Tutup pekerjaan · ${esc(k.nama)}</h3>
      <p class="small muted">Sisa menurut sistem: <b>${fmt.num(k.sisa)}</b> lembar (diambil ${fmt.num(k.diambil)} − terpakai ${fmt.num(k.pakai)} − rusak ${fmt.num(k.rusak)}).</p>
      <div class="row2"><div class="field"><label>Tanggal BAST</label><input class="input" type="date" id="kd" value="${todayISO()}" max="${todayISO()}"></div>
        <div class="field"><label>No. BAST</label><input class="input" id="kno" placeholder="opsional"></div></div>
      <div class="field"><label>Karung dikembalikan ke sablon (lembar)</label><input class="input" type="number" inputmode="numeric" id="kb"></div>
      <p class="small" id="ksel"></p>
      <div class="field"><label>Keterangan</label><input class="input" id="kk" placeholder="opsional"></div>
      <button class="btn primary block" id="ksave">Tutup pekerjaan</button>`, (sh) => {
      $('#kb', sh).oninput = () => { const b = toNum($('#kb', sh).value), s = r2(k.sisa - b);
        $('#ksel', sh).innerHTML = $('#kb', sh).value === '' ? '' : `Selisih <b>${fmt.num(s)}</b> lembar${s > 0 ? ' (dihitung hilang)' : s < 0 ? ' (BAST lebih banyak dari sistem)' : ' · cocok'}`; };
      $('#ksave', sh).onclick = () => { if ($('#kb', sh).value === '') return toast('Isi jumlah karung di BAST', 'bad');
        kirim('karung_tutup', { IDKerja: k.id, Ditutup: $('#kd', sh).value, BASTLembar: Math.round(toNum($('#kb', sh).value)), NoBAST: $('#kno', sh).value.trim(), Keterangan: $('#kk', sh).value.trim() }, `Tutup pekerjaan ${k.nama} · BAST ${$('#kb', sh).value} lembar`); };
    });
  }
  // ---------------------------------------------------------------- 3.23 Hasil sortir (per produk) + Tutup BAST
  function sortirHtml(c, M) {
    const n = (v) => fmt.num(r2(v)), y = String(new Date().getFullYear());
    const aktif = (b) => String(b.Status).toUpperCase() !== 'BATAL';
    const bastY = c.bast.filter((x) => aktif(x) && d10(x.Tanggal).startsWith(y)).reduce((s, x) => s + toNum(x.Lembar), 0);
    const belum = c.pool.filter((p) => Math.abs(p.belum) > 0.5 || p.tunggu > 0);
    const totBelum = c.pool.reduce((s, p) => s + Math.max(0, p.belum), 0);
    const sbSortir = c.sortir.filter((x) => x.Jenis === 'SAK_BEKAS_PRODUKSI' && d10(x.Tanggal).startsWith(y)).reduce((s, x) => s + toNum(x.Lembar), 0);
    const tanpaProduk = c.sortir.filter((x) => x.Jenis === 'SAK_FG_SABLON' && !String(x.Produk || '').trim()).reduce((s, x) => s + toNum(x.Lembar), 0);
    const grp = new Map(); [...c.bast].sort((a, b) => d10(b.Tanggal).localeCompare(d10(a.Tanggal))).forEach((b) => { const k = b.IDBast || ('lama:' + d10(b.Tanggal)); if (!grp.has(k)) grp.set(k, []); grp.get(k).push(b); });
    return `<div class="stats">
        <div class="stat"><div class="lbl">Belum diserahkan</div><div class="val">${n(totBelum)}</div><div class="sub">lembar · dari laporan Final</div></div>
        <div class="stat"><div class="lbl">BAST ke sablon ${y}</div><div class="val">${n(bastY)}</div><div class="sub">lembar diterima · KPI 5 (target 1.000)</div></div>
        <div class="stat"><div class="lbl">Sak bekas → produksi ${y}</div><div class="val">${n(sbSortir)}</div><div class="sub">tanpa BAST · tidak masuk KPI</div></div></div>
      <div class="card" style="margin-top:12px"><div class="card-h"><h3>Belum diserahkan</h3>${M && belum.some((p) => p.belum > 0.5) ? `<label class="small" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-act="srall"> semua</label>` : ''}</div>
        ${belum.length ? belum.map((p) => `<div class="item">${M && p.belum > 0.5 ? `<input type="checkbox" class="sr-cb" value="${esc(p.produk)}" style="margin-right:10px">` : ''}
          <div class="body"><div class="t">${esc(p.produk)}</div><div class="s">masuk ${n(p.masuk)} · diserahkan ${n(p.ditutup)}${p.tunggu ? ` · <i>${n(p.tunggu)} menunggu laporan Final</i>` : ''}</div></div>
          <div class="r"><b class="num">${n(p.belum)}</b> lbr${p.belum < -0.5 ? '<div><span class="badge bad">perlu dicek</span></div>' : ''}</div></div>`).join('')
          : '<p class="small muted">Tidak ada. Admin mengisi sortir per produk di laporan harian (bagian Karung &amp; sortir); angkanya masuk ke sini setelah laporan Final.</p>'}
        ${belum.some((p) => p.belum < -0.5) ? '<p class="small muted">Minus = laporan diubah setelah BAST sehingga sortir lebih kecil dari yang sudah diserahkan. Cek laporannya, atau batalkan BAST yang salah.</p>' : ''}
        ${tanpaProduk ? `<p class="small muted">${n(tanpaProduk)} lembar sortir dari laporan sebelum 3.23 tidak punya produk, jadi tidak masuk daftar ini.</p>` : ''}
        ${M && belum.some((p) => p.belum > 0.5) ? `<button class="btn primary block" data-act="bast" style="margin-top:10px">${icon('check')} Tutup BAST (produk dicentang)</button>` : ''}</div>
      <div class="card" data-more><h3>Sudah diserahkan (BAST)</h3>${grp.size ? [...grp.entries()].map(([id, rows]) => { const b0 = rows[0], bt = !aktif(b0);
        return `<div class="item" style="${bt ? 'opacity:.55' : ''}"><div class="body"><div class="t">${fmt.date(d10(b0.Tanggal))}${b0.NoBAST ? ' · ' + esc(b0.NoBAST) : ''}${bt ? ' <span class="badge bad">dibatalkan</span>' : ''}${b0._pending ? ' · <i>antrean</i>' : ''}</div>
          ${rows.map((b) => `<div class="s">${b.Produk ? esc(b.Produk) + ' · sortir ' + n(b.Sortir) + ' → diterima <b>' + n(b.Lembar) + '</b>' : 'tanpa produk · ' + n(b.Lembar) + ' lembar'}${b.Alasan && !bt ? ' · ' + esc(b.Alasan) : ''}</div>`).join('')}
          ${bt && b0.Alasan ? `<div class="s">${esc(b0.Alasan)}</div>` : ''}${b0.Keterangan ? `<div class="s">${esc(b0.Keterangan)}</div>` : ''}
          ${M && !bt && !b0._pending && !String(id).startsWith('lama:') ? `<button class="btn sm ghost" data-act="bastbatal" data-id="${esc(id)}" style="margin-top:6px">Batalkan BAST</button>` : ''}</div>
          <div class="r"><b>${n(rows.reduce((s, b) => s + toNum(b.Lembar), 0))}</b> lbr</div></div>`; }).join('') : '<p class="small muted">Belum ada.</p>'}</div>`;
  }
  function formTutupBast(ps) {
    openSheet(`<h3>Tutup BAST sortir ke sablon</h3><p class="small muted">Jumlah sudah terisi dari hasil sortir yang belum diserahkan. Ubah "Diterima sablon" bila berbeda; alasannya wajib. Jumlah diterima masuk KPI 5; selisihnya tidak dihitung hilang.</p>
      <div class="row2"><div class="field"><label>Tanggal BAST</label><input class="input" type="date" id="kd" value="${todayISO()}" max="${todayISO()}"></div>
        <div class="field"><label>No. BAST</label><input class="input" id="kno" placeholder="opsional"></div></div>
      <div style="max-height:45vh;overflow:auto">${ps.map((p, i) => `<div class="sub-card"><b>${esc(p.produk)}</b> <span class="small muted">belum diserahkan ${fmt.num(r2(p.belum))}</span>
        <div class="row2"><div class="field"><label>Sortir ditutup</label><input class="input" type="number" inputmode="numeric" data-i="${i}" data-f="s" value="${Math.round(p.belum)}"></div>
        <div class="field"><label>Diterima sablon</label><input class="input" type="number" inputmode="numeric" data-i="${i}" data-f="l" value="${Math.round(p.belum)}"></div></div>
        <div class="field" data-al="${i}" hidden><label>Alasan beda</label><input class="input" data-i="${i}" data-f="a" placeholder="mis. 3 lembar sobek"></div></div>`).join('')}</div>
      <div class="field"><label>Keterangan</label><input class="input" id="kk" placeholder="opsional"></div>
      <button class="btn primary block" id="ksave">Simpan BAST</button>`, (sh) => {
      const val = (i, f) => $(`[data-i="${i}"][data-f="${f}"]`, sh).value;
      sh.addEventListener('input', (e) => { const i = e.target.dataset.i; if (i === undefined) return; $(`[data-al="${i}"]`, sh).hidden = toNum(val(i, 's')) === toNum(val(i, 'l')); });
      $('#ksave', sh).onclick = () => {
        const items = [];
        for (let i = 0; i < ps.length; i++) {
          const s = Math.round(toNum(val(i, 's'))), l = Math.round(toNum(val(i, 'l'))), a = val(i, 'a').trim();
          if (!(s > 0)) return toast(`${ps[i].produk}: isi jumlah sortir yang ditutup`, 'bad');
          if (s > Math.round(ps[i].belum)) return toast(`${ps[i].produk}: belum diserahkan hanya ${fmt.num(Math.round(ps[i].belum))}`, 'bad');
          if (val(i, 'l') === '' || l < 0) return toast(`${ps[i].produk}: isi jumlah diterima sablon`, 'bad');
          if (l !== s && !a) return toast(`${ps[i].produk}: isi alasan karena jumlah berbeda`, 'bad');
          items.push({ Produk: ps[i].produk, Sortir: s, Lembar: l, Alasan: l !== s ? a : '' });
        }
        const tot = items.reduce((x, it) => x + it.Lembar, 0);
        kirim('sortir_bast', { Tanggal: $('#kd', sh).value, NoBAST: $('#kno', sh).value.trim(), Keterangan: $('#kk', sh).value.trim(), items }, `BAST sortir · ${items.length} produk · ${tot} lembar`);
      };
    });
  }
  function formBastBatal(rows) {
    if (!rows.length) return;
    const b0 = rows[0];
    openSheet(`<h3>Batalkan BAST sortir</h3><p class="small muted">${fmt.date(d10(b0.Tanggal))}${b0.NoBAST ? ' · ' + esc(b0.NoBAST) : ''} · ${rows.map((b) => esc(b.Produk || '-') + ' ' + fmt.num(toNum(b.Lembar))).join(', ')}. Catatannya tetap ada dengan tanda dibatalkan; jumlahnya kembali ke "Belum diserahkan" dan keluar dari KPI 5.</p>
      <div class="field"><label>Alasan (wajib)</label><input class="input" id="ka" placeholder="mis. salah produk"></div>
      <button class="btn danger block" id="ksave">Batalkan BAST</button>`, (sh) => {
      $('#ksave', sh).onclick = () => { const a = $('#ka', sh).value.trim(); if (!a) return toast('Isi alasan pembatalan', 'bad');
        kirim('sortir_bast_batal', { IDBast: b0.IDBast, Alasan: a }, `Batalkan BAST sortir ${b0.NoBAST || fmt.date(d10(b0.Tanggal))}`); };
    });
  }

  function opnameList(rows) {
    const M = isM(), aktif = (x) => String(x.Status).toUpperCase() !== 'BATAL';
    const per = {}; rows.forEach((x) => { const p = String(x.Periode || '').slice(0, 7); (per[p] = per[p] || []).push(x); });
    const ps = Object.keys(per).sort().reverse();
    if (!ps.length) return emptyState('list', 'Belum ada opname', 'Opname dilakukan bulanan oleh Master.');
    return ps.map((p) => { const L = per[p].filter(aktif); const sis = L.reduce((s, x) => s + toNum(x.Sistem), 0), sel = L.reduce((s, x) => s + Math.abs(toNum(x.Fisik) - toNum(x.Sistem)), 0);
      const sesi = new Map(); per[p].forEach((x) => { const k = x.IDOpname || '-'; if (!sesi.has(k)) sesi.set(k, []); sesi.get(k).push(x); });
      return `<div class="card"><div class="card-h"><h3>${esc(p)}</h3><span class="badge">${sis ? fmt.pct(Math.max(0, 1 - sel / sis), 1) : '–'} akurat</span></div>
        ${[...sesi.entries()].map(([id, xs]) => { const bt = !aktif(xs[0]), bisa = M && !bt && id !== '-' && !xs.some((x) => x._pending);
          return `<div style="${bt ? 'opacity:.55' : ''};margin-bottom:10px"><div class="small muted" style="margin-bottom:4px">${xs[0].Tanggal ? fmt.date(d10(xs[0].Tanggal)) + ' · ' : ''}${esc(id)}${xs[0].Oleh ? ' · ' + esc(xs[0].Oleh) : ''}${bt ? ' <span class="badge bad">dibatalkan</span>' : ''}${xs.some((x) => x._pending) ? ' · <i>antrean</i>' : ''}</div>
          <table class="tbl small"><tr><th>Item</th><th>Sistem</th><th>Fisik</th><th>Selisih</th>${bisa ? '<th></th>' : ''}</tr>${xs.map((x) => `<tr><td>${esc(x.Item)} <span class="tag">${esc(x.Jenis)}</span>${x.Diubah ? `<div class="small muted">${esc(String(x.Diubah).split(' | ').slice(-1)[0])}</div>` : ''}</td><td>${fmt.num(toNum(x.Sistem))}</td><td>${fmt.num(toNum(x.Fisik))}</td><td>${fmt.num(toNum(x.Fisik) - toNum(x.Sistem))} ${esc(x.Satuan || '')}</td>
            ${bisa ? `<td><button class="btn sm" data-act="opubah" data-id="${esc(id)}" data-item="${esc(String(x.Item).trim())}">Ubah</button></td>` : ''}</tr>`).join('')}</table>
          ${bisa ? `<button class="btn sm ghost" data-act="opbatal" data-id="${esc(id)}" style="margin-top:6px">Batalkan opname ini</button>` : ''}</div>`; }).join('')}</div>`; }).join('');
  }
  function formOpnameUbah(o) {
    openSheet(`<h3>Ubah opname · ${esc(o.Item)}</h3><p class="small muted">${esc(String(o.Periode || '').slice(0, 7))} · ${esc(o.IDOpname)} · satuan ${esc(o.Satuan || '')}. Angka lama tetap tercatat di kolom Diubah. Nilai KPI 6 dihitung ulang.</p>
      <div class="row2"><div class="field"><label>Sistem</label><input class="input" type="number" inputmode="decimal" id="os" value="${toNum(o.Sistem)}"></div>
        <div class="field"><label>Fisik</label><input class="input" type="number" inputmode="decimal" id="of" value="${toNum(o.Fisik)}"></div></div>
      <div class="field"><label>Alasan (wajib)</label><input class="input" id="oa" placeholder="mis. salah ketik, seharusnya 1.250"></div>
      <button class="btn primary block" id="osave">Simpan perubahan</button>`, (sh) => {
      $('#osave', sh).onclick = () => { const S = $('#os', sh).value, F = $('#of', sh).value, a = $('#oa', sh).value.trim();
        if (S === '' || F === '' || toNum(S) < 0 || toNum(F) < 0) return toast('Isi angka sistem dan fisik', 'bad');
        if (toNum(S) === toNum(o.Sistem) && toNum(F) === toNum(o.Fisik)) return toast('Angkanya sama dengan sekarang', 'bad');
        if (!a) return toast('Isi alasan perubahan', 'bad');
        kirim('opname_ubah', { IDOpname: o.IDOpname, Item: String(o.Item).trim(), Sistem: toNum(S), Fisik: toNum(F), Alasan: a }, `Ubah opname ${o.Item} · fisik ${fmt.num(toNum(o.Fisik))} → ${fmt.num(toNum(F))}`); };
    });
  }
  function formOpnameBatal(xs) {
    if (!xs.length) return;
    openSheet(`<h3>Batalkan opname</h3><p class="small muted">${esc(xs[0].IDOpname)} · ${xs.length} item (${xs.map((x) => esc(x.Item)).join(', ')}). Catatannya tetap terlihat dengan tanda dibatalkan dan tidak dihitung di KPI 6. Stok tidak berubah.</p>
      <div class="field"><label>Alasan (wajib)</label><input class="input" id="oa" placeholder="mis. terinput dua kali"></div>
      <button class="btn danger block" id="osave">Batalkan opname</button>`, (sh) => {
      $('#osave', sh).onclick = () => { const a = $('#oa', sh).value.trim(); if (!a) return toast('Isi alasan pembatalan', 'bad');
        kirim('opname_batal', { IDOpname: xs[0].IDOpname, Alasan: a }, `Batalkan opname ${xs[0].IDOpname}`); };
    });
  }

  /** 3.13.2: angka boleh ditulis dengan titik ribuan (20.450 = 20450) atau koma desimal (20,5). */
  function angka(v) {
    const t = String(v ?? '').trim().replace(/\s/g, '');
    if (t === '') return null;
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.'));
    if (/^\d+(,\d+)?$/.test(t)) return Number(t.replace(',', '.'));
    if (/^\d*\.\d+$/.test(t)) return Number(t);
    return NaN;
  }

  /** 3.13.2: form opname bulanan. Semua karung (pekerjaan buka) dan FG menunggu rebagging tampil dengan angka sistemnya;
   *  Master hanya mengisi Fisik. Baris tambahan dipilih dari daftar (Master produk / nama karung) dan bertanda "temuan". */
  async function formOpname(c) {
    const siap = await Siap.lokal().catch(() => null);
    const fg = {};
    ((siap && siap.batch) || []).filter((x) => x.sisa > 0.0001).forEach((x) => { const g = (fg[x.produk] = fg[x.produk] || { sistem: 0, batch: [] }); g.sistem += x.sisa; g.batch.push(x); });
    const rows = [
      ...c.kerja.filter((k) => !k.tutup && !k.pending).map((k) => ({ Item: k.nama, Jenis: 'KARUNG', Sistem: r2(k.sisa), Fisik: '', Satuan: 'lembar' })),
      ...Object.keys(fg).sort((a, b) => a.localeCompare(b, 'id', { numeric: true })).map((p) => ({ Item: p, Jenis: 'FG', Sistem: r2(fg[p].sistem), Fisik: '', Satuan: 'kg', batch: fg[p].batch.sort((a, b) => a.tanggal.localeCompare(b.tanggal)) })),
    ];
    const master = (await DB.table('master').catch(() => [])).filter((r) => String(r.Aktif).toUpperCase() !== 'TIDAK' && (r.Kategori || 'Produk jadi') === 'Produk jadi').map((r) => prodKey(r.Produk)).filter(Boolean);
    const daftarFG = [...new Set(master.length ? master : ((App.ctx.boot && App.ctx.boot.produk) || []).map(prodKey))].sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
    const daftarKarung = [...new Set(c.kerja.map((k) => k.nama).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
    const now = todayISO(), n = (v) => fmt.num(r2(v));
    let buka = -1;
    const selisihHtml = (r) => {
      const f = angka(r.Fisik); if (f === null) return '<span class="op-sel muted">–</span>';
      if (!isFinite(f)) return '<span class="op-sel bad">angka?</span>';
      const d = r2(f - toNum(r.Sistem));
      return `<span class="op-sel ${d === 0 ? 'ok' : Math.abs(d) <= Math.max(1, toNum(r.Sistem) * 0.02) ? 'warn' : 'bad'}">${d === 0 ? '✓ cocok' : (d > 0 ? '+' : '') + n(d)}</span>`;
    };
    const draw = () => {
      const grp = (j, judul, sat) => { const rr = rows.map((r, i) => ({ r, i })).filter((x) => x.r.Jenis === j);
        return `<div class="op-grp"><div class="op-gh">${judul}<small>${sat}</small></div>${rr.length ? rr.map(({ r, i }) => `<div class="op-row ${r.temuan ? 'temuan' : ''}">
          <div class="op-it">${r.temuan ? `<select class="input sm" data-r="${i}" data-f="Item"><option value="">Pilih…</option>${(j === 'FG' ? daftarFG : daftarKarung).map((p) => `<option ${p === r.Item ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select><span class="badge warn">temuan</span>`
            : `<button type="button" class="op-nm" data-det="${i}"><b>${esc(r.Item)}</b>${r.batch ? `<small>${r.batch.length} batch ${buka === i ? '▴' : '▾'}</small>` : ''}</button>`}</div>
          <div class="op-n"><small>Sistem</small><b>${n(r.Sistem)}</b></div>
          <div class="op-f"><input class="input" inputmode="decimal" autocomplete="off" placeholder="Fisik" data-r="${i}" data-f="Fisik" value="${esc(r.Fisik)}"></div>
          <div class="op-s" data-s="${i}">${selisihHtml(r)}</div>${r.temuan ? `<button type="button" class="op-x" data-hapus="${i}" aria-label="Hapus baris">✕</button>` : ''}
          ${buka === i && r.batch ? `<div class="op-det">${r.batch.map((b) => `<div><span>${fmt.date(b.tanggal)} · ${esc(b.sl || '-')}${b.izin ? ' · reject boleh direbagging' : ''}</span><b>${n(b.sisa)}</b><small>dari ${n(b.qtt)}</small></div>`).join('')}</div>` : ''}</div>`).join('')
          : '<p class="small muted" style="margin:6px 0">Tidak ada di aplikasi.</p>'}</div>`; };
      return grp('KARUNG', 'Karung FG', 'lembar') + grp('FG', 'FG menunggu rebagging', 'kg');
    };
    const ringkas = () => { const isi = rows.filter((r) => r.Fisik !== '' && isFinite(angka(r.Fisik))), beda = isi.filter((r) => r2(angka(r.Fisik) - toNum(r.Sistem)) !== 0);
      return `${isi.length}/${rows.length} baris terisi${beda.length ? ` · <b class="tx-bad">${beda.length} selisih</b>` : isi.length ? ' · <b class="tx-ok">semua cocok</b>' : ''}`; };
    openSheet(`<h3>Opname bulanan</h3><p class="small muted">Semua karung dan FG menunggu rebagging sudah tampil dengan angka sistem. Isi Fisik hasil hitung (boleh pakai titik, 20.450). Tekan nama produk untuk melihat batchnya.</p>
      <div class="row2"><div class="field"><label>Bulan</label><input class="input" type="month" id="ob" value="${now.slice(0, 7)}"></div><div class="field"><label>Tanggal opname</label><input class="input" type="date" id="od" value="${now}" max="${now}"></div></div>
      <div id="orows" class="op-list">${draw()}</div>
      <div class="row2" style="margin-top:8px"><button class="btn sm ghost" data-add="FG">${icon('plus')} Temuan FG</button><button class="btn sm ghost" data-add="KARUNG">${icon('plus')} Temuan karung</button></div>
      <p class="small muted" style="margin:6px 0 0">Temuan = barang ada di lapangan tetapi tidak ada di aplikasi (sistem 0).</p>
      <div class="small" id="oring" style="margin-top:10px">${ringkas()}</div>
      <button class="btn primary block" id="osave" style="margin-top:8px">Simpan opname</button>`, (sh) => {
      const box = $('#orows', sh), redraw = () => { box.innerHTML = draw(); $('#oring', sh).innerHTML = ringkas(); };
      box.oninput = box.onchange = (e) => { const i = e.target.dataset.r; if (i === undefined) return; rows[+i][e.target.dataset.f] = e.target.value;
        if (e.target.dataset.f === 'Fisik') { const c2 = box.querySelector(`[data-s="${i}"]`); if (c2) c2.innerHTML = selisihHtml(rows[+i]); $('#oring', sh).innerHTML = ringkas(); } };
      box.onclick = (e) => { const d = e.target.closest('[data-det]'); if (d) { const i = +d.dataset.det; if (rows[i].batch) { buka = buka === i ? -1 : i; redraw(); } return; }
        const h = e.target.closest('[data-hapus]'); if (h) { rows.splice(+h.dataset.hapus, 1); buka = -1; redraw(); } };
      sh.addEventListener('click', (e) => { const a = e.target.closest('[data-add]'); if (!a) return; const j = a.dataset.add;
        rows.push({ Item: '', Jenis: j, Sistem: 0, Fisik: '', Satuan: j === 'FG' ? 'kg' : 'lembar', temuan: true }); redraw();
        const sel = box.querySelectorAll('select'); sel[sel.length - 1]?.focus(); });
      $('#osave', sh).onclick = () => {
        const salah = rows.find((r) => r.Fisik !== '' && !isFinite(angka(r.Fisik))); if (salah) return toast(`Angka fisik ${salah.Item || 'temuan'} tidak terbaca`, 'bad');
        const tKosong = rows.find((r) => r.temuan && (!r.Item || r.Fisik === '')); if (tKosong) return toast('Pilih produk dan isi fisik untuk baris temuan, atau hapus barisnya', 'bad');
        const nama = rows.map((r) => r.Jenis + '|' + r.Item); if (new Set(nama).size !== nama.length) return toast('Ada produk yang tercatat dua kali', 'bad');
        const items = rows.filter((r) => r.Fisik !== '');
        if (!items.length) return toast('Isi fisik minimal satu baris', 'bad');
        const kosong = rows.length - items.length;
        const btn = $('#osave', sh);   // baris kosong: tekan sekali lagi untuk menyimpan yang terisi (isi form tidak hilang)
        if (kosong && btn.dataset.yakin !== String(items.length)) { btn.dataset.yakin = String(items.length); btn.textContent = `Simpan ${items.length} baris yang terisi`;
          $('#oring', sh).innerHTML = `<span class="tx-bad">${kosong} baris belum diisi dan tidak ikut disimpan (tidak dihitung di KPI 6). Tekan lagi untuk menyimpan.</span>`; return; }
        kirim('opname', { Bulan: $('#ob', sh).value, Tanggal: $('#od', sh).value,
          items: items.map((r) => ({ Item: r.Item, Jenis: r.Jenis, Satuan: r.Satuan, Sistem: toNum(r.Sistem), Fisik: angka(r.Fisik), Keterangan: r.temuan ? 'Temuan' : '' })) }, `Opname ${$('#ob', sh).value} · ${items.length} item`);
      };
    });
  }

  return { page, load, terbuka, kpi, SORTIR };
})();
