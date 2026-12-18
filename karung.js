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
   KPI 6 = 100% − Σ|fisik − sistem| ÷ Σ sistem (opname bulanan) · ACC atasan 13 Des 2026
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
      if (it.type === 'sortir_bast') bast.push({ ...d, _pending: true });
      if (it.type === 'opname') d.items.forEach((x) => opname.push({ ...x, Periode: d.Bulan, Tanggal: d.Tanggal, _pending: true }));
      if (it.type === 'laporan_harian') {
        (d.tim || []).forEach((tm) => (tm.bagian || []).forEach((g) => (g.blok || []).forEach((k) => {
          if (!k.IDKerja) return; const kr = kerja.find((x) => x.IDKerja === k.IDKerja);
          mut.push({ IDKerja: k.IDKerja, Tanggal: d.Tanggal, Jenis: 'PAKAI', Lembar: toNum(k.QttHasil) / (toNum(kr && kr.IsiSak) || 25), Keterangan: k.Produk, _pending: true });
        })));
        (d.karungRusak || []).forEach((x) => { if (toNum(x.Lembar)) mut.push({ IDKerja: x.IDKerja, Tanggal: d.Tanggal, Jenis: 'RUSAK', Lembar: x.Lembar, _pending: true }); });
        (d.sortir || []).forEach((x) => { if (toNum(x.Lembar)) sortir.push({ ...x, Tanggal: d.Tanggal, _pending: true }); });
      }
    });
    return { kerja: hitung(kerja, mut).filter((k) => !k.batal), mut, sortir, bast, opname };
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
      const b = c.bast.filter((x) => d10(x.Tanggal).slice(0, 7) === ym);
      if (b.length) out.k5[m] = b.reduce((s, x) => s + toNum(x.Lembar), 0);
      const op = c.opname.filter((x) => String(x.Periode || '').slice(0, 7) === ym);
      const sis = op.reduce((s, x) => s + toNum(x.Sistem), 0);
      if (op.length && sis) out.k6[m] = Math.max(0, 100 - op.reduce((s, x) => s + Math.abs(toNum(x.Fisik) - toNum(x.Sistem)), 0) / sis * 100);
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
    const fgSortir = c.sortir.filter((x) => x.Jenis === 'SAK_FG_SABLON' && d10(x.Tanggal).startsWith(y)).reduce((s, x) => s + toNum(x.Lembar), 0);
    const sbSortir = c.sortir.filter((x) => x.Jenis === 'SAK_BEKAS_PRODUKSI' && d10(x.Tanggal).startsWith(y)).reduce((s, x) => s + toNum(x.Lembar), 0);
    const bastY = c.bast.filter((x) => d10(x.Tanggal).startsWith(y)).reduce((s, x) => s + toNum(x.Lembar), 0);
    const n = (v) => fmt.num(r2(v));

    el.innerHTML = `<div class="view">
      <div class="view-head"><h1>Karung &amp; sortir</h1><p>Pekerjaan karung per jenis karung · ${M ? 'Master' : 'hanya lihat'}</p></div>
      <div class="seg" style="margin-bottom:12px">
        <button data-tab="kerja" class="${tab === 'kerja' ? 'on' : ''}">Pekerjaan (${buka.length})</button>
        <button data-tab="riwayat" class="${tab === 'riwayat' ? 'on' : ''}">Riwayat</button>
        <button data-tab="sortir" class="${tab === 'sortir' ? 'on' : ''}">Sortir</button>
        <button data-tab="opname" class="${tab === 'opname' ? 'on' : ''}">Opname</button></div>
      ${tab === 'kerja' ? `
        ${M ? `<button class="btn primary" data-act="buka" style="margin-bottom:12px">${icon('plus')} Buka pekerjaan karung</button>` : ''}
        ${buka.length ? buka.map((k) => kartu(k, M)).join('') : emptyState('box', 'Tidak ada pekerjaan terbuka', M ? 'Buka pekerjaan saat karung diambil dari gudang sablon.' : '')}
        ${tutup.length ? `<h3 style="margin:18px 0 8px">Sudah ditutup (BAST)</h3>${tutup.map((k) => kartu(k, false)).join('')}` : ''}`
      : tab === 'riwayat' ? await riwayatHtml(c)
      : tab === 'sortir' ? `
        <div class="stats">
          <div class="stat"><div class="lbl">BAST sortir ke sablon ${y}</div><div class="val">${n(bastY)}</div><div class="sub">lembar layak · KPI 5 (target 1.000)</div></div>
          <div class="stat"><div class="lbl">Sortir sak FG → sablon ${y}</div><div class="val">${n(fgSortir)}</div><div class="sub">dari laporan foreman</div></div>
          <div class="stat"><div class="lbl">Sortir sak bekas → produksi ${y}</div><div class="val">${n(sbSortir)}</div><div class="sub">tidak masuk KPI foreman</div></div></div>
        ${M ? `<button class="btn primary" data-act="bast" style="margin:12px 0">${icon('plus')} Input BAST sortir ke sablon</button>` : ''}
        <div class="card" data-more><h3>BAST sortir</h3>${c.bast.length ? [...c.bast].sort((a, b) => d10(b.Tanggal).localeCompare(d10(a.Tanggal))).map((x) => `<div class="item"><div class="body"><div class="t">${fmt.date(d10(x.Tanggal))}${x.NoBAST ? ' · ' + esc(x.NoBAST) : ''}</div><div class="s">${esc(x.Keterangan || '')}${x._pending ? ' · antrean' : ''}</div></div><div class="r"><b>${n(x.Lembar)}</b> lembar</div></div>`).join('') : '<p class="small muted">Belum ada.</p>'}</div>
        <div class="card" data-more><h3>Sortir dari laporan</h3>${c.sortir.length ? [...c.sortir].sort((a, b) => d10(b.Tanggal).localeCompare(d10(a.Tanggal))).map((x) => `<div class="item"><div class="body"><div class="t">${fmt.date(d10(x.Tanggal))}</div><div class="s">${esc(SORTIR[x.Jenis] || x.Jenis)}</div></div><div class="r"><b>${n(x.Lembar)}</b> lembar</div></div>`).join('') : '<p class="small muted">Belum ada. Foreman mengisi sortir di laporan harian.</p>'}</div>`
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
      if (a.dataset.act === 'bast') return formBast();
      if (a.dataset.act === 'opname') return formOpname(c);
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
      <div class="field"><label>Alasan (wajib)</label><input class="input" id="ka" placeholder="mis. salah jenis karung"></div>
      <button class="btn danger block" id="ksave">Batalkan pekerjaan</button>`, (sh) => {
      $('#ksave', sh).onclick = () => { const alasan = $('#ka', sh).value.trim(); if (!alasan) return toast('Isi alasan pembatalan', 'bad');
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
  function formBast() {
    openSheet(`<h3>BAST sortir ke sablon</h3><p class="small muted">Karung sak FG hasil sortir yang diserahkan ke sablon dan dinyatakan layak. Masuk KPI 5.</p>
      <div class="row2"><div class="field"><label>Tanggal BAST</label><input class="input" type="date" id="kd" value="${todayISO()}" max="${todayISO()}"></div>
        <div class="field"><label>No. BAST</label><input class="input" id="kno" placeholder="opsional"></div></div>
      <div class="field"><label>Karung layak (lembar)</label><input class="input" type="number" inputmode="numeric" id="kb"></div>
      <div class="field"><label>Keterangan</label><input class="input" id="kk" placeholder="opsional"></div>
      <button class="btn primary block" id="ksave">Simpan</button>`, (sh) => {
      $('#ksave', sh).onclick = () => { const L = Math.round(toNum($('#kb', sh).value)); if (!(L > 0)) return toast('Isi jumlah karung layak', 'bad');
        kirim('sortir_bast', { Tanggal: $('#kd', sh).value, Lembar: L, NoBAST: $('#kno', sh).value.trim(), Keterangan: $('#kk', sh).value.trim() }, `BAST sortir · ${L} lembar`); };
    });
  }

  function opnameList(rows) {
    const per = {}; rows.forEach((x) => { const p = String(x.Periode || '').slice(0, 7); (per[p] = per[p] || []).push(x); });
    const ps = Object.keys(per).sort().reverse();
    if (!ps.length) return emptyState('list', 'Belum ada opname', 'Opname dilakukan bulanan oleh Master.');
    return ps.map((p) => { const L = per[p]; const sis = L.reduce((s, x) => s + toNum(x.Sistem), 0), sel = L.reduce((s, x) => s + Math.abs(toNum(x.Fisik) - toNum(x.Sistem)), 0);
      return `<div class="card"><div class="card-h"><h3>${esc(p)}</h3><span class="badge">${sis ? fmt.pct(Math.max(0, 1 - sel / sis), 1) : '–'} akurat</span></div>
        <table class="tbl small"><tr><th>Item</th><th>Sistem</th><th>Fisik</th><th>Selisih</th></tr>${L.map((x) => `<tr><td>${esc(x.Item)} <span class="tag">${esc(x.Jenis)}</span></td><td>${fmt.num(toNum(x.Sistem))}</td><td>${fmt.num(toNum(x.Fisik))}</td><td>${fmt.num(toNum(x.Fisik) - toNum(x.Sistem))} ${esc(x.Satuan || '')}</td></tr>`).join('')}</table></div>`; }).join('');
  }

  function formOpname(c) {
    // baris awal: sisa sistem setiap pekerjaan karung yang masih buka
    const rows = c.kerja.filter((k) => !k.tutup && !k.pending).map((k) => ({ Item: k.nama, Jenis: 'KARUNG', Sistem: k.sisa, Fisik: '', Satuan: 'lembar' }));
    if (!rows.length) rows.push({ Item: '', Jenis: 'KARUNG', Sistem: '', Fisik: '', Satuan: 'lembar' });
    const now = todayISO();
    const draw = () => rows.map((r, i) => `<div class="sub-card"><div class="row2"><div class="field"><label>Item</label><input class="input" data-r="${i}" data-f="Item" value="${esc(r.Item)}"></div>
        <div class="field"><label>Jenis</label><select class="input" data-r="${i}" data-f="Jenis"><option value="KARUNG" ${r.Jenis === 'KARUNG' ? 'selected' : ''}>Karung (lembar)</option><option value="FG" ${r.Jenis === 'FG' ? 'selected' : ''}>FG menunggu rebagging (kg)</option></select></div></div>
        <div class="row2"><div class="field"><label>Sistem</label><input class="input" type="number" inputmode="decimal" data-r="${i}" data-f="Sistem" value="${esc(r.Sistem)}"></div>
        <div class="field"><label>Fisik (hitung)</label><input class="input" type="number" inputmode="decimal" data-r="${i}" data-f="Fisik" value="${esc(r.Fisik)}"></div></div></div>`).join('');
    openSheet(`<h3>Opname bulanan</h3><p class="small muted">Isi jumlah fisik hasil hitung. Angka sistem karung terisi dari pekerjaan yang masih buka; FG menunggu rebagging bisa diisi dari halaman Siap rebagging.</p>
      <div class="row2"><div class="field"><label>Bulan</label><input class="input" type="month" id="ob" value="${now.slice(0, 7)}"></div><div class="field"><label>Tanggal opname</label><input class="input" type="date" id="od" value="${now}" max="${now}"></div></div>
      <div id="orows" style="max-height:45vh;overflow:auto">${draw()}</div>
      <button class="btn sm ghost" id="oadd">${icon('plus')} Tambah baris</button>
      <button class="btn primary block" id="osave" style="margin-top:12px">Simpan opname</button>`, (sh) => {
      $('#orows', sh).oninput = $('#orows', sh).onchange = (e) => { const i = e.target.dataset.r; if (i === undefined) return; rows[+i][e.target.dataset.f] = e.target.value; if (e.target.dataset.f === 'Jenis') rows[+i].Satuan = e.target.value === 'FG' ? 'kg' : 'lembar'; };
      $('#oadd', sh).onclick = () => { rows.push({ Item: '', Jenis: 'FG', Sistem: '', Fisik: '', Satuan: 'kg' }); $('#orows', sh).innerHTML = draw(); };
      $('#osave', sh).onclick = () => {
        const items = rows.filter((r) => String(r.Item).trim() && r.Fisik !== '');
        if (!items.length) return toast('Isi minimal satu baris (item + fisik)', 'bad');
        kirim('opname', { Bulan: $('#ob', sh).value, Tanggal: $('#od', sh).value, items: items.map((r) => ({ ...r, Sistem: toNum(r.Sistem), Fisik: toNum(r.Fisik) })) }, `Opname ${$('#ob', sh).value} · ${items.length} item`);
      };
    });
  }

  return { page, load, terbuka, kpi, SORTIR };
})();
