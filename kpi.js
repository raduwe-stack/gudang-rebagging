/* ============================================================
   FILE: kpi.js — KPI Foreman Oper Sak, persetujuan laporan, target (KHUSUS MASTER)
   ------------------------------------------------------------
   Rumus skor SAMA dengan file "KPI foreman oper sak.xlsx":
     Realisasi Mid-Year (c) = Jan–Jun  (Akumulatif: jumlah · Rata-rata: rata-rata · lainnya: nilai terakhir)
     Nilai Mid-Year     (d) = c / target periode   (Akumulatif: target × 0,5)
                              Polaritas Negatif: target / c  (c = 0 → 1)
     Skor Mid-Year      (e) = d × bobot
     End-Year (f,g,h)       = sama, Jan–Des, target penuh.
   Nilai bulanan otomatis:
     KPI losses        = Σ(bahan − hasil) ÷ Σ bahan × 100   (%)
     KPI produktivitas = Σ hasil (ton) ÷ Σ orang-hari        (ton/orang/hari)
                         Jika target berubah di tengah tahun (PWA_Target), nilai dihitung
                         per bulan terhadap target bulan itu lalu dirata-rata (hasilnya sama
                         dengan rumus Excel bila target tidak berubah).
   KPI lain diisi manual oleh Master per bulan.
   ============================================================ */
const Kpi = (() => {
  const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const TABLES = ['laporan', 'tim', 'blok', 'kehadiran', 'rebaggingLog', 'simpananHapus', 'pwaTarget', 'pwaKpi', 'pwaKpiNilai', 'targetLama'];

  // ---------------------------------------------------------------- data + antrean lokal
  async function pendingOf(type) {
    return (await DB.all('outbox')).filter((x) => x.type === type && x.status === 'menunggu');
  }
  /** Muat target dari sheet + yang masih di antrean HP. */
  async function loadTargets() {
    const rows = (await DB.table('pwaTarget')).slice();
    (await pendingOf('target_produktivitas')).forEach((x) => rows.push({ ...x.data, Oleh: 'antrean HP' }));
    Data.setTargets(rows);
    return Data.getTargets();
  }
  async function load() {
    const t = await DB.tables(TABLES);
    await loadTargets();
    // 3.25: definisi per tahun. Baris berlaku untuk tahun ≥ kolom Tahun (kosong = sejak awal); per No dipakai Tahun terbesar ≤ tahun dilihat,
    //   bila sama dipakai baris terakhir. Mengubah target 2027 tidak mengubah nilai 2026.
    //   3.13.2: juga BulanMulai (1–12, kosong = Januari): target yang diubah di tengah tahun hanya berlaku mulai bulan itu.
    const kunci = (r) => (toNum(r.Tahun) ? toNum(r.Tahun) * 100 + (toNum(r.BulanMulai) || 1) : 0);
    const semua = t.pwaKpi.map((r, i) => ({ r, i, th: toNum(r.Tahun), k: kunci(r) }));
    (await pendingOf('kpi_definisi')).forEach((x, j) => semua.push({ r: x.data.kpi, i: 1e6 + j, th: toNum(x.data.kpi.Tahun), k: kunci(x.data.kpi) }));
    const defsFor = (year, bulan = 12) => {
      const defMap = new Map(), batas = year * 100 + bulan;
      semua.filter((x) => x.k <= batas).forEach((x) => { const no = toNum(x.r.No), cur = defMap.get(no); if (!cur || x.k > cur.k || (x.k === cur.k && x.i > cur.i)) defMap.set(no, x); });
      return [...defMap.values()].map((x) => ({ ...x.r, _th: x.th, _bln: x.th ? (toNum(x.r.BulanMulai) || 1) : 0 })).filter((d) => String(d.Aktif ?? 'YA').toUpperCase() !== 'TIDAK').sort((a, b) => toNum(a.No) - toNum(b.No))
        .map((d) => ({ ...d, No: toNum(d.No), Bobot: toNum(d.Bobot), Target: toNum(d.Target), Sumber: sumberEff(d),
          KPI: toNum(d.No) === 6 && d.KPI === 'Akurasi stok karung dan FG di area Opersak' ? 'Akurasi stok karung dan FG menunggu rebagging di area Opersak' : d.KPI }));   // KPI 6 di-ACC 13 Des 2026
    };
    /** 3.13.2: target tiap bulan (Jan–Des) per No KPI untuk satu tahun. */
    const targetBulan = (year) => { const out = {}; for (let m = 1; m <= 12; m++) defsFor(year, m).forEach((d) => { (out[d.No] = out[d.No] || Array(12).fill(null))[m - 1] = d.Target; }); return out; };
    const defs = defsFor(new Date().getFullYear(), new Date().getMonth() + 1);
    const dLoss = defs.find((d) => d.Sumber === 'OTOMATIS_LOSSES'); if (dLoss && dLoss.Satuan === 'Persentase') Data.setBatas(dLoss.Target / 100);   // 3.22.2
    // nilai: baris terakhir per Tahun|Bulan|No
    const nilai = {};
    const putN = (n, pending) => { nilai[`${toNum(n.Tahun)}|${toNum(n.Bulan)}|${toNum(n.No)}`] = { v: n.Nilai === '' || n.Nilai === null || n.Nilai === undefined ? null : toNum(n.Nilai), jenis: n.Jenis || 'MANUAL', catatan: n.Catatan, oleh: n.Oleh, pending }; };
    t.pwaKpiNilai.forEach((n) => putN(n, false));
    (await pendingOf('kpi_nilai')).forEach((x) => x.data.nilai.forEach((n) => putN(n, true)));
    // persetujuan yang masih di antrean dianggap sudah disetujui di tampilan
    const pendApprove = new Set();
    (await pendingOf('setujui_laporan')).forEach((x) => x.data.ids.forEach((id) => pendApprove.add(id)));
    return { t, defs, defsFor, targetBulan, nilai, pendApprove };
  }

  // 3.0.0: KPI 1, 4, 5, 6 otomatis dari data karung/sortir/opname (definisi lama di sheet masih MANUAL)
  const AUTO_NO = { 1: 'OTOMATIS_KARUNG_AKURASI', 4: 'OTOMATIS_KARUNG_RUSAK', 5: 'OTOMATIS_SORTIR', 6: 'OTOMATIS_OPNAME' };
  const AUTO_KEY = { OTOMATIS_KARUNG_AKURASI: 'k1', OTOMATIS_KARUNG_RUSAK: 'k4', OTOMATIS_SORTIR: 'k5', OTOMATIS_OPNAME: 'k6' };
  function sumberEff(d) { const s = String(d.Sumber || 'MANUAL'); return s === 'MANUAL' && AUTO_NO[toNum(d.No)] ? AUTO_NO[toNum(d.No)] : s; }

  const isApproved = (l, pend) => String(l.Rekap).toLowerCase() === 'direkap' || pend.has(l.IDLaporan);

  /** Nilai otomatis per bulan untuk satu tahun. */
  function autoValues(ctx, year, onlyApproved) {
    const { t, pendApprove } = ctx;
    const lapOk = new Set(t.laporan.filter((l) => isApproved(l, pendApprove)).map((l) => l.IDLaporan));
    // 3.7.0: hanya divisi Rebagging (dulu Opersak); hapus simpanan (keputusan Master) selalu dihitung
    const rows = Data.rebagRows(t).rows.filter((r) => r.Tanggal.slice(0, 4) === String(year) && r.Divisi === Data.UTAMA &&
      (!onlyApproved || r.src === 'log' || r.src === 'simpanan' || lapOk.has(r.IDLaporan)));
    const hd = Data.hadir(t);
    const out = { losses: Array(12).fill(null), prod: Array(12).fill(null), prodTarget: Array(12).fill(null), detail: Array(12).fill(null) };
    for (let m = 0; m < 12; m++) {
      const mm = `${year}-${String(m + 1).padStart(2, '0')}`;
      const rr = rows.filter((r) => r.Tanggal.slice(0, 7) === mm);
      if (!rr.length) continue;
      const s = Data.sum(rr);
      if (s.b) out.losses[m] = s.pct * 100;
      // produktivitas: hanya hari yang punya data kehadiran; hanya tim 4 ton (bukan Training), tanpa personel Training / pekerjaan lain.
      // Target harian ikut lembur, jadi nilai dibandingkan per bulan dengan target bulan itu.
      let hasil = 0, oh = 0, tgtSum = 0;
      [...new Set(rr.map((r) => r.Tanggal))].forEach((d) => {
        const h = hd[d]; if (!Data.orangHari(h)) return;
        hasil += Data.hasilKpiHari(h, rr.filter((r) => r.Tanggal === d));   // 22 Des: data lama memakai HasilKpi (Target Lama)
        oh += Data.orangHari(h); tgtSum += h.tgt;
      });
      if (oh) { out.prod[m] = hasil / 1000 / oh; out.prodTarget[m] = tgtSum / 1000 / oh; }
      out.detail[m] = { bahan: s.b, hasil: s.h, orangHari: oh };
    }
    return out;
  }

  // ---------------------------------------------------------------- rumus Excel
  function agg(vals, tipe) {
    const v = vals.filter((x) => x !== null && x !== undefined && !isNaN(x));
    if (tipe === 'Akumulatif') return v.reduce((a, b) => a + b, 0);
    if (tipe === 'Rata - Rata') return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
    return v.length ? v[v.length - 1] : 0;
  }
  function nilaiOf(c, F, pol, tipe, count, half) {
    if (!count) return 0;
    const tgt = F * (tipe === 'Akumulatif' && half ? 0.5 : 1);
    if (pol === 'Positif') return tgt ? c / tgt : 0;
    return c === 0 ? 1 : (c ? tgt / c : 0);
  }

  function scorecard(ctx, year, onlyApproved) {
    const auto = autoValues(ctx, year, onlyApproved);
    const tb = ctx.targetBulan ? ctx.targetBulan(year) : {};
    const rows = (ctx.defsFor ? ctx.defsFor(year) : ctx.defs).map((d) => {
      const months = [];
      for (let m = 0; m < 12; m++) {
        const saved = ctx.nilai[`${year}|${m + 1}|${d.No}`];
        let v = null, src = 'kosong';
        if (saved && saved.v !== null) { v = saved.v; src = saved.jenis === 'KUNCI_OTOMATIS' ? 'kunci' : 'manual'; }
        else if (d.Sumber === 'OTOMATIS_LOSSES' && auto.losses[m] !== null) { v = auto.losses[m]; src = 'auto'; }
        else if (d.Sumber === 'OTOMATIS_PRODUKTIVITAS' && auto.prod[m] !== null) { v = auto.prod[m]; src = 'auto'; }
        else if (AUTO_KEY[d.Sumber] && ctx.karung && ctx.karung[AUTO_KEY[d.Sumber]][m] !== null) { v = ctx.karung[AUTO_KEY[d.Sumber]][m]; src = 'auto'; }
        months.push({ v, src, pending: saved?.pending, catatan: saved?.catatan });
      }
      const vals = months.map((x) => x.v);
      const mid = vals.slice(0, 6), cntMid = mid.filter((x) => x !== null).length, cntEnd = vals.filter((x) => x !== null).length;
      const c = agg(mid, d.TipePenjumlahan), f = agg(vals, d.TipePenjumlahan);
      // 3.13.2: target bisa berubah di tengah tahun (BulanMulai). Bila target sama sepanjang bulan berisi nilai, cara hitung tetap seperti dulu.
      const tm = (tb[d.No] || []).map((x) => (x === null || x === undefined ? d.Target : x));
      const tAkhir = (to) => { for (let m = to - 1; m >= 0; m--) if (vals[m] !== null) return tm[m] ?? d.Target; return tm[to - 1] ?? d.Target; };
      const beda = (to) => new Set(vals.slice(0, to).map((v, m) => (v === null ? null : tm[m] ?? d.Target)).filter((x) => x !== null)).size > 1;
      const nilaiP = (to, cg, cnt, half) => {
        if (!beda(to) || d.TipePenjumlahan !== 'Rata - Rata') return nilaiOf(cg, tAkhir(to), d.Polaritas, d.TipePenjumlahan, cnt, half);
        const r = []; for (let m = 0; m < to; m++) if (vals[m] !== null) r.push(nilaiOf(vals[m], tm[m] ?? d.Target, d.Polaritas, d.TipePenjumlahan, 1, false));   // rata-rata (capaian bulan ÷ target bulan itu)
        return r.length ? r.reduce((a, b) => a + b, 0) / r.length : 0;
      };
      let dMid = nilaiP(6, c, cntMid, true);
      let gEnd = nilaiP(12, f, cntEnd, false);
      // Produktivitas dengan target berubah: nilai = rata-rata (realisasi bulan ÷ target bulan)
      if (d.Sumber === 'OTOMATIS_PRODUKTIVITAS') {
        const ratio = (from, to) => {
          const r = [];
          for (let m = from; m < to; m++) if (vals[m] !== null) r.push(vals[m] / ((auto.prodTarget[m] ?? (Data.targetFor(`${year}-${String(m + 1).padStart(2, '0')}-15`) / 1000)) || d.Target));
          return r.length ? r.reduce((a, b) => a + b, 0) / r.length : 0;
        };
        // 3.7.0: target bulanan bisa berbeda (lembur, perubahan target) → selalu rata-rata (realisasi ÷ target bulan)
        dMid = ratio(0, 6); gEnd = ratio(0, 12);
      }
      // 3.25: nilai tiap KPI maksimal 100% di skor, supaya KPI yang melebihi target tidak menutupi KPI yang kurang. Capaian asli tetap ditampilkan.
      const dMidRaw = dMid, gEndRaw = gEnd; dMid = Math.min(dMid, 1); gEnd = Math.min(gEnd, 1);
      return { def: d, tm, tTeks: tgtTeks(d, tm), months, c, f, dMid, gEnd, dMidRaw, gEndRaw, eMid: dMid * d.Bobot, hEnd: gEnd * d.Bobot };
    });
    return { rows, auto, totMid: rows.reduce((a, r) => a + r.eMid, 0), totEnd: rows.reduce((a, r) => a + r.hEnd, 0), bobot: rows.reduce((a, r) => a + r.def.Bobot, 0) };
  }

  /** 3.13.2: teks target; bila berubah di tengah tahun, mis. "0,5% Jan–Mei · 0,7% mulai Jun". */
  function tgtTeks(d, tm) {
    const t = (tm && tm.length === 12) ? tm : Array(12).fill(d.Target), seg = [];
    t.forEach((v, m) => { if (!seg.length || seg[seg.length - 1].v !== v) seg.push({ v, a: m, b: m }); else seg[seg.length - 1].b = m; });
    if (seg.length === 1) return fv(seg[0].v, d);
    return seg.map((s, i) => `${fv(s.v, d)} ${i === seg.length - 1 ? 'mulai ' + BLN[s.a] : BLN[s.a] + (s.b > s.a ? '–' + BLN[s.b] : '')}`).join(' · ');
  }

  // ---------------------------------------------------------------- format nilai KPI
  function fv(v, d) {
    if (v === null || v === undefined) return '–';
    const dec = d.Satuan === 'Unit' ? 0 : (d.Sumber === 'OTOMATIS_LOSSES' ? 3 : 2);
    return new Intl.NumberFormat('id-ID', { maximumFractionDigits: dec }).format(v) + (d.Satuan === 'Persentase' ? '%' : d.Satuan === 'Ton' ? ' t' : '');
  }
  const pctS = (x) => fmt.pct(x, 1);
  const SRC = { auto: ['otomatis', ''], kunci: ['dikunci', 'ok'], manual: ['manual', 'warn'], kosong: ['', ''] };

  // ================================================================ HALAMAN
  async function page(el, appCtx) {
    const ro = appCtx.user.peran !== 'MASTER';          // Captain: hanya melihat
    const tab = ro ? 'skor' : (appCtx.query.tab || 'skor');
    const c = await load();
    const pendingLap = c.t.laporan.filter((l) => l.Status !== 'Draft' && l.Status !== 'Dikembalikan' && !isApproved(l, c.pendApprove));
    el.innerHTML = `<div class="view">
      <div class="view-head"><h1>KPI &amp; Persetujuan</h1><p>${ro ? 'Hanya lihat (Captain)' : 'Khusus Master'} · KPI Foreman Oper Sak</p></div>
      <div class="seg" style="margin-bottom:14px${ro ? ';display:none' : ''}">
        <button class="${tab === 'skor' ? 'on' : ''}" data-tab="skor">Scorecard</button>
        <button class="${tab === 'setuju' ? 'on' : ''}" data-tab="setuju">Persetujuan${pendingLap.length ? ` (${pendingLap.length})` : ''}</button>
        <button class="${tab === 'atur' ? 'on' : ''}" data-tab="atur">Target &amp; KPI</button>
      </div><div id="kpiBody"></div></div>`;
    el.onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) location.hash = '#/kpi?tab=' + b.dataset.tab; };
    const body = $('#kpiBody', el);
    if (tab === 'skor') return skorTab(body, c, appCtx);
    if (tab === 'setuju') return setujuTab(body, c, pendingLap);
    return aturTab(body, c);
  }

  // ---------------------------------------------------------------- Scorecard
  async function skorTab(body, c, appCtx) {
    const ro = appCtx.user.peran !== 'MASTER';
    const st = (await DB.kv('kpiView')) || { year: new Date().getFullYear(), onlyApproved: true };
    const years = [...new Set([new Date().getFullYear() - 1, new Date().getFullYear(), new Date().getFullYear() + 1, st.year])].sort();
    c.karung = await Karung.kpi(st.year).catch(() => null);
    const S = scorecard(c, st.year, st.onlyApproved);
    const badBobot = Math.abs(S.bobot - 1) > 0.001;
    body.innerHTML = `
      <div class="card"><div class="filter-row" style="grid-template-columns:1fr auto">
        <div class="chips">${years.map((y) => `<button class="chip ${y === st.year ? 'on' : ''}" data-year="${y}">${y}</button>`).join('')}</div>
        <label class="small" style="display:flex;align-items:center;gap:8px;cursor:pointer"><input type="checkbox" id="onlyAp" ${st.onlyApproved ? 'checked' : ''} style="width:20px;height:20px"> Hanya laporan Final</label>
      </div></div>
      ${badBobot ? `<div class="banner" style="margin-top:12px">${icon('alert')} Total bobot KPI ${pctS(S.bobot)} (seharusnya 100%). Atur di tab Target &amp; KPI.</div>` : ''}
      <div class="grid two" style="margin:12px 0">
        <div class="card skor-g"><div class="gw">${Charts.gauge(S.totMid)}</div><div><div class="muted small">Total Final Skor Mid-Year</div><div class="stat-big g-${Charts.warnaCapai(S.totMid)}">${pctS(S.totMid)}</div><div class="small muted">Januari–Juni ${st.year}</div></div></div>
        <div class="card skor-g"><div class="gw">${Charts.gauge(S.totEnd)}</div><div><div class="muted small">Total Final Skor End-Year</div><div class="stat-big g-${Charts.warnaCapai(S.totEnd)}">${pctS(S.totEnd)}</div><div class="small muted">Januari–Desember ${st.year}</div></div></div>
      </div>
      <div class="card kpi-actions">${ro ? '' : `<button class="btn sm" data-act="lock">${icon('check')} Kunci nilai otomatis</button>`}<button class="btn sm" data-act="print">${icon('list')} Lihat / cetak PDF</button>
        ${ro ? '' : '<span class="small muted">Ketuk sel bulan untuk mengisi nilai manual.</span>'}</div>
      <div class="kpi-cards">${S.rows.map((r) => kpiCard(r, st.year)).join('')}</div>
      <div class="card desk-only print-area" style="margin-top:12px">
        <div class="print-only"><h2 style="margin:0 0 6px;text-align:center">KEY PERFORMANCE INDICATOR ${st.year}</h2>
          <div class="small">PT (Entitas): ANR · Divisi/Departemen: Gudang &amp; Logistik · Jabatan: Foreman Oper Sak · Nama: ____________________</div>
          <div class="small" style="margin:4px 0 8px">BAGIAN I – ASPEK HASIL KINERJA (INDIVIDUAL SCORECARD) · data ${st.onlyApproved ? 'laporan Final' : 'semua laporan (termasuk Terkirim)'} · dicetak ${fmt.date(todayISO())}</div></div>
        <h3 class="screen-only">Scorecard ${st.year} · format file KPI</h3>${kpiTable(S, st.year)}
        <div class="print-only sig" style="margin-top:14px;grid-template-columns:1fr 1fr;gap:40px;font-size:11px"><div>Ponorogo, ______________<br>Menyetujui,<br><br><br><br>(____________________)</div><div><br>Menetapkan,<br><br><br><br>(____________________)</div></div>
      </div>
      <p class="small muted">Nilai <span class="badge">otomatis</span> dihitung langsung dari laporan dan berubah jika data berubah. Gunakan <b>Kunci nilai otomatis</b> di akhir bulan untuk membekukannya. Nilai tiap KPI dibatasi maksimal 100% di skor; capaian aslinya tetap ditulis di bawahnya.</p>`;

    body.onclick = async (e) => {
      const y = e.target.closest('[data-year]'); if (y) { await DB.kv('kpiView', { ...st, year: +y.dataset.year }); return App.refreshView(); }
      const cell = !ro && e.target.closest('[data-cell]'); if (cell) { const [no, m] = cell.dataset.cell.split('|').map(Number); return editCell(S.rows.find((r) => r.def.No === no), m, st.year); }
      const a = e.target.closest('[data-act]'); if (!a) return;
      if (a.dataset.act === 'print') return pratinjau(S, st.year, st.onlyApproved);
      if (a.dataset.act === 'lock') lockSheet(S, st.year);
    };
    $('#onlyAp', body).onchange = async (e) => { await DB.kv('kpiView', { ...st, onlyApproved: e.target.checked }); App.refreshView(); };
  }

  function kpiCard(r, year) {
    const d = r.def;
    const auto = d.Sumber.startsWith('OTOMATIS');
    return `<div class="card kpi-card">
      <div class="kpi-hd"><span class="kpi-no">${d.No}</span><div style="flex:1;min-width:0"><b>${esc(d.KPI)}</b>
        <div class="small muted">Bobot ${pctS(d.Bobot)} · target ${d.Polaritas === 'Negatif' ? '≤ ' : '≥ '}${r.tTeks} · ${esc(d.TipePenjumlahan)}${auto ? ' · <span class="badge">otomatis</span>' : ''}</div></div></div>
      <div class="mgrid">${r.months.map((x, m) => `<button class="mcell ${x.src}" data-cell="${d.No}|${m}" title="${esc(x.catatan || '')}">
        <span class="mm">${BLN[m]}</span><span class="mv">${fv(x.v, d)}</span>${x.pending ? '<span class="mp">●</span>' : ''}</button>`).join('')}</div>
      <div class="kpi-ft">
        <div><span>Realisasi Mid</span><b>${fv(r.c, d)}</b></div><div><span>Nilai Mid</span><b>${pctS(r.dMid)}</b>${r.dMidRaw > 1.00001 ? `<small class="muted">capaian ${pctS(r.dMidRaw)}</small>` : ''}</div><div><span>Skor Mid</span><b>${pctS(r.eMid)}</b></div>
        <div><span>Realisasi End</span><b>${fv(r.f, d)}</b></div><div><span>Nilai End</span><b>${pctS(r.gEnd)}</b>${r.gEndRaw > 1.00001 ? `<small class="muted">capaian ${pctS(r.gEndRaw)}</small>` : ''}</div><div><span>Skor End</span><b>${pctS(r.hEnd)}</b></div>
      </div></div>`;
  }

  function kpiTable(S, year) {
    return `<div class="table-wrap"><table class="tbl kpi-tbl"><thead><tr><th>No</th><th>Sasaran Strategis</th><th>KPI</th><th class="n">Bobot</th><th>Satuan</th><th class="n">Target</th><th>Polaritas</th><th>Tipe</th>
      ${BLN.map((b) => `<th class="n">${b}</th>`).join('')}<th class="n">Realisasi Mid</th><th class="n">Nilai Mid</th><th class="n">Skor Mid</th><th class="n">Realisasi End</th><th class="n">Nilai End</th><th class="n">Skor End</th></tr></thead><tbody>
      ${S.rows.map((r) => { const d = r.def; return `<tr><td>${d.No}</td><td>${esc(d.SasaranStrategis || '')}</td><td>${esc(d.KPI)}</td><td class="n">${pctS(d.Bobot)}</td><td>${esc(d.Satuan)}</td><td class="n">${r.tTeks}</td><td>${esc(d.Polaritas)}</td><td>${esc(d.TipePenjumlahan)}</td>
        ${r.months.map((x) => `<td class="n ${x.src === 'auto' ? 'auto' : ''}">${x.v === null ? '' : fv(x.v, d)}</td>`).join('')}
        <td class="n">${fv(r.c, d)}</td><td class="n">${pctS(r.dMid)}${r.dMidRaw > 1.00001 ? `<div class="small muted">capaian ${pctS(r.dMidRaw)}</div>` : ''}</td><td class="n"><b>${pctS(r.eMid)}</b></td><td class="n">${fv(r.f, d)}</td><td class="n">${pctS(r.gEnd)}${r.gEndRaw > 1.00001 ? `<div class="small muted">capaian ${pctS(r.gEndRaw)}</div>` : ''}</td><td class="n"><b>${pctS(r.hEnd)}</b></td></tr>`; }).join('')}
      <tr class="tot"><td colspan="3"><b>Total Skor Bagian I</b></td><td class="n"><b>${pctS(S.bobot)}</b></td><td colspan="18"></td><td class="n"><b>${pctS(S.totMid)}</b></td><td colspan="2"></td><td class="n"><b>${pctS(S.totEnd)}</b></td></tr>
      </tbody></table></div>`;
  }

  function editCell(r, m, year) {
    const d = r.def, x = r.months[m];
    const auto = d.Sumber.startsWith('OTOMATIS');
    openSheet(`<h3>${esc(d.KPI)}</h3><p class="muted small">${BLN[m]} ${year} · satuan ${esc(d.Satuan)} · target ${fv(r.tm ? r.tm[m] : d.Target, d)}</p>
      ${auto ? `<div class="banner info">${icon('alert')} KPI ini dihitung otomatis${x.src === 'auto' ? ` (saat ini ${fv(x.v, d)})` : ''}. Mengisi manual akan menimpa nilai otomatis untuk bulan ini.</div>` : ''}
      <div class="field"><label>Nilai ${esc(d.Satuan === 'Persentase' ? '(%)' : d.Satuan === 'Ton' ? '(ton/orang/hari)' : '(' + d.Satuan + ')')}</label>
        <input class="input" id="kv" type="number" inputmode="decimal" step="any" value="${x.src === 'manual' || x.src === 'kunci' ? x.v : ''}" placeholder="${x.src === 'auto' ? fv(x.v, d) : ''}"></div>
      <div class="field"><label>Catatan / sumber data</label><input class="input" id="kc" value="${esc(x.catatan || '')}" placeholder="mis. hasil stock opname 28 Des"></div>
      <div class="row2"><button class="btn" id="kclear">${x.src === 'manual' || x.src === 'kunci' ? 'Kosongkan' : 'Batal'}</button><button class="btn primary" id="ksave">Simpan</button></div>`, (sh) => {
      $('#kv', sh).focus();
      const send = async (val) => {
        await Sync.enqueue('kpi_nilai', { nilai: [{ Tahun: year, Bulan: m + 1, No: d.No, Nilai: val, Jenis: 'MANUAL', Catatan: $('#kc', sh).value.trim() }] }, `KPI ${d.No} · ${BLN[m]} ${year} · ${val === '' ? 'dikosongkan' : fv(toNum(val), d)}`);
        closeSheet(); toast('Nilai KPI disimpan', 'ok'); App.refreshView();
      };
      $('#ksave', sh).onclick = () => { const v = $('#kv', sh).value; if (v === '') return toast('Isi nilainya dulu', 'bad'); send(toNum(v)); };
      $('#kclear', sh).onclick = () => (x.src === 'manual' || x.src === 'kunci' ? send('') : closeSheet());
    });
  }

  /** 3.13.3: kunci banyak bulan sekaligus. Tahun lalu: semua bulan tercentang. Tahun berjalan: bulan yang sudah selesai tercentang,
   *  bulan berjalan boleh dicentang sendiri (Desember ikut tercentang), bulan yang belum datang tidak bisa dipilih.
   *  Yang dikunci hanya nilai yang masih otomatis; nilai yang sudah terkunci atau diisi manual tidak ditimpa. */
  function lockSheet(S, year) {
    const now = new Date(), thn = now.getFullYear(), bln = now.getMonth();
    const auto = S.rows.filter((r) => r.def.Sumber.startsWith('OTOMATIS'));
    const info = BLN.map((b, m) => {
      const masih = auto.filter((r) => r.months[m].src === 'auto' && r.months[m].v !== null), kunci = auto.filter((r) => r.months[m].src === 'kunci');
      const nanti = year > thn || (year === thn && m > bln), berjalan = year === thn && m === bln;
      return { m, masih, kunci, nanti, berjalan, cek: !nanti && masih.length > 0 && (!berjalan || m === 11) };
    });
    let lihat = -1;
    const baris = (x) => {
      const ket = x.nanti ? 'belum datang' : !x.masih.length ? (x.kunci.length ? '✓ sudah terkunci' : 'tidak ada nilai otomatis') : `${x.masih.length} nilai akan dikunci${x.kunci.length ? ` · ${x.kunci.length} sudah terkunci` : ''}${x.berjalan ? ' · bulan berjalan' : ''}`;
      return `<label class="kb-row ${x.nanti || !x.masih.length ? 'mati' : ''}"><input type="checkbox" data-kb="${x.m}" ${x.cek ? 'checked' : ''} ${x.nanti || !x.masih.length ? 'disabled' : ''}>
        <b>${BLN[x.m]} ${year}</b><span class="small muted">${ket}</span>${x.masih.length ? `<button type="button" class="lnk-sm" data-kl="${x.m}">${lihat === x.m ? 'tutup' : 'lihat'}</button>` : ''}</label>
        ${lihat === x.m ? `<div class="kb-det">${x.masih.map((r) => `<div><span>${esc(r.def.KPI)}</span><b>${fv(r.months[x.m].v, r.def)}</b></div>`).join('')}</div>` : ''}`;
    };
    const jumlah = () => info.filter((x) => x.cek).length;
    openSheet(`<h3>Kunci nilai otomatis ${year}</h3><p class="muted small">Membekukan nilai KPI otomatis (losses, produktivitas, karung, sortir, opname) sehingga tidak berubah walau data diedit belakangan. Nilai yang sudah terkunci atau diisi manual tidak ditimpa.</p>
      <div class="row2" style="margin:6px 0"><button class="btn sm ghost" id="kbSemua" type="button">Centang semua</button><button class="btn sm ghost" id="kbKosong" type="button">Kosongkan</button></div>
      <div id="kbList" class="kb-list">${info.map(baris).join('')}</div>
      <button class="btn primary block" id="lgo" style="margin-top:12px"></button>`, (sh) => {
      const list = $('#kbList', sh), go = $('#lgo', sh);
      const tombol = () => { const n = jumlah(); go.textContent = n ? (n === 1 ? `Kunci ${BLN[info.find((x) => x.cek).m]} ${year}` : `Kunci ${n} bulan`) : 'Pilih bulan dulu'; go.disabled = !n; };
      const gambar = () => { list.innerHTML = info.map(baris).join(''); tombol(); };
      list.onchange = (e) => { const i = e.target.dataset.kb; if (i === undefined) return; info[+i].cek = e.target.checked; tombol(); };
      list.onclick = (e) => { const l = e.target.closest('[data-kl]'); if (!l) return; e.preventDefault(); lihat = lihat === +l.dataset.kl ? -1 : +l.dataset.kl; gambar(); };
      $('#kbSemua', sh).onclick = () => { info.forEach((x) => { if (!x.nanti && x.masih.length) x.cek = true; }); gambar(); };
      $('#kbKosong', sh).onclick = () => { info.forEach((x) => { x.cek = false; }); gambar(); };
      tombol();
      go.onclick = async () => {
        const pilih = info.filter((x) => x.cek);
        const nilai = pilih.flatMap((x) => x.masih.map((r) => ({ Tahun: year, Bulan: x.m + 1, No: r.def.No, Nilai: Math.round(r.months[x.m].v * 10000) / 10000, Jenis: 'KUNCI_OTOMATIS', Catatan: 'Dikunci dari data laporan' })));
        if (!nilai.length) return toast('Tidak ada nilai otomatis yang bisa dikunci', 'bad');
        await Sync.enqueue('kpi_nilai', { nilai }, pilih.length === 1 ? `Kunci KPI otomatis ${BLN[pilih[0].m]} ${year}` : `Kunci KPI otomatis ${pilih.length} bulan ${year} (${BLN[pilih[0].m]}–${BLN[pilih[pilih.length - 1].m]})`);
        closeSheet(); toast(`${pilih.length} bulan dikunci`, 'ok'); App.refreshView();
      };
    });
  }

  // ---------------------------------------------------------------- 3.13.4: PDF KPI (A4 lanskap) dengan pratinjau di aplikasi
  let jspdfP = null;
  function muatJspdf() {
    if (window.jspdf && window.jspdf.jsPDF && window.jspdf.jsPDF.API.autoTable) return Promise.resolve(window.jspdf.jsPDF);
    const js = (src) => new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = src; sc.onload = ok; sc.onerror = () => no(new Error('Pembuat PDF gagal dimuat. Periksa sinyal lalu coba lagi.')); document.head.appendChild(sc); });
    return jspdfP || (jspdfP = js('vendor/jspdf/jspdf.umd.min.js?v=4.2.1').then(() => js('vendor/jspdf/jspdf.plugin.autotable.min.js?v=5.0.9')).then(() => window.jspdf.jsPDF).catch((e) => { jspdfP = null; throw e; }));
  }
  const pdfTx = (x) => String(x ?? '').replace(/[–—]/g, '-').replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '');
  async function buatPdf(S, year, onlyApproved) {
    const JsPDF = await muatJspdf();
    const doc = new JsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
    doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text(`KEY PERFORMANCE INDICATOR ${year}`, W / 2, 13, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
    doc.text('PT (Entitas): ANR  |  Divisi/Departemen: Gudang & Logistik  |  Jabatan: Foreman Oper Sak  |  Nama: ______________________', 10, 20);
    doc.text(pdfTx(`BAGIAN I - ASPEK HASIL KINERJA (INDIVIDUAL SCORECARD)  |  data ${onlyApproved ? 'laporan Final' : 'semua laporan (termasuk Terkirim)'}  |  dicetak ${fmt.date(todayISO())}`), 10, 25);
    const HIJ = [214, 240, 224], MER = [253, 226, 224], hijT = [16, 110, 60], merT = [180, 35, 24];
    const capai = (v, t, d) => (v === null || v === undefined ? null : d.Polaritas === 'Negatif' ? v <= t + 1e-9 : v >= t - 1e-9);
    const body = S.rows.map((r) => { const d = r.def;
      return [d.No, pdfTx(d.KPI), pctS(d.Bobot), pdfTx(r.tTeks), d.Polaritas === 'Negatif' ? 'Neg' : 'Pos', ...r.months.map((x) => (x.v === null ? '' : pdfTx(fv(x.v, d)))),
        pdfTx(fv(r.c, d)), pctS(r.dMid), pctS(r.eMid), pdfTx(fv(r.f, d)), pctS(r.gEnd), pctS(r.hEnd)]; });
    body.push([{ content: 'Total Skor Bagian I', colSpan: 2, styles: { fontStyle: 'bold' } }, pctS(S.bobot), { content: '', colSpan: 16 }, { content: pctS(S.totMid), styles: { fontStyle: 'bold' } }, { content: '', colSpan: 2 }, { content: pctS(S.totEnd), styles: { fontStyle: 'bold' } }]);
    doc.autoTable({
      startY: 29, margin: { left: 8, right: 8 }, theme: 'grid',
      head: [['No', 'KPI', 'Bobot', 'Target', 'Pol.', ...BLN, 'Real. Mid', 'Nilai Mid', 'Skor Mid', 'Real. End', 'Nilai End', 'Skor End']],
      body,
      styles: { font: 'helvetica', fontSize: 7, cellPadding: 1.3, valign: 'middle', lineColor: [200, 200, 200], lineWidth: 0.15, textColor: [30, 30, 30] },
      headStyles: { fillColor: [11, 90, 74], textColor: 255, fontStyle: 'bold', halign: 'center', fontSize: 7 },
      columnStyles: { 0: { cellWidth: 7, halign: 'center' }, 1: { cellWidth: 52 }, 2: { cellWidth: 11, halign: 'right' }, 3: { cellWidth: 20 }, 4: { cellWidth: 8, halign: 'center' } },
      didParseCell: (h) => {
        if (h.section !== 'body' || h.row.index >= S.rows.length) return;
        const r = S.rows[h.row.index], d = r.def, ci = h.column.index;
        if (ci >= 5) h.cell.styles.halign = 'right';
        if (ci >= 5 && ci < 17 && d.TipePenjumlahan !== 'Akumulatif') {   // bulan: hijau = mencapai target bulan itu, merah = belum
          const m = ci - 5, ok = capai(r.months[m].v, r.tm ? r.tm[m] : d.Target, d);
          if (ok !== null) { h.cell.styles.fillColor = ok ? HIJ : MER; h.cell.styles.textColor = ok ? hijT : merT; }
        }
        if (ci === 18 || ci === 21) { const v = ci === 18 ? r.dMid : r.gEnd, ada = r.months.slice(0, ci === 18 ? 6 : 12).some((x) => x.v !== null);
          if (ada) { h.cell.styles.fillColor = v >= 0.9999 ? HIJ : MER; h.cell.styles.textColor = v >= 0.9999 ? hijT : merT; h.cell.styles.fontStyle = 'bold'; } }
      },
    });
    let y = doc.lastAutoTable.finalY + 6;
    doc.setFontSize(7); doc.setTextColor(90);
    doc.text('Hijau = mencapai target bulan itu, merah = belum. Nilai tiap KPI dibatasi maksimal 100% di skor. KPI akumulatif (sortir) dinilai dari jumlah setahun.', 8, y);
    doc.setTextColor(30); doc.setFontSize(9);
    if (y + 34 > H - 8) { doc.addPage(); y = 14; }
    y += 8; doc.text('Ponorogo, ________________', 20, y); doc.text('Menyetujui,', 20, y + 5); doc.text('Menetapkan,', W / 2 + 20, y + 5);
    doc.text('(________________________)', 20, y + 28); doc.text('(________________________)', W / 2 + 20, y + 28);
    return doc.output('blob');
  }
  async function pratinjau(S, year, onlyApproved) {
    const nama = `KPI Foreman Oper Sak ${year}.pdf`;
    let blob = null, zoom = 1;
    openSheet(`<h3>Pratinjau PDF KPI ${year}</h3><p class="small muted" style="margin:0 0 8px">A4 lanskap · ${onlyApproved ? 'laporan Final' : 'semua laporan'}. Perbesar dengan tombol + untuk membaca angkanya.</p>
      <div class="row" style="gap:8px;align-items:center;margin-bottom:8px"><button class="btn sm" data-z="-1" type="button">−</button><span class="small" id="kpZ">100%</span><button class="btn sm" data-z="1" type="button">+</button></div>
      <div id="kpPrev" style="height:58vh;overflow:auto;background:#525659;border-radius:10px;padding:8px;-webkit-overflow-scrolling:touch"><p class="small" style="text-align:center;margin:30px 0;color:#fff">Membuat PDF…</p></div>
      <div class="row2" style="margin-top:12px"><button class="btn primary block" id="kpSimpan" disabled>Simpan PDF</button><button class="btn block" id="kpCetak" disabled>Cetak</button></div>
      <p class="small muted" style="margin:8px 0 0">Cetak membuka file PDF di penampil bawaan; pilih Cetak di sana. Ukuran kertas sudah A4 lanskap.</p>`, (sh) => {
      const gambar = async () => { const box = $('#kpPrev', sh); if (!box || !blob) return;
        const lib = await Rekap.muatPdfjs(); const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
        box.innerHTML = ''; const lebar = Math.max(240, box.clientWidth - 16) * zoom, dpr = Math.min(window.devicePixelRatio || 1, 2) * Math.min(zoom, 2);
        for (let i = 1; i <= doc.numPages; i++) { if (!document.body.contains(box)) return;
          const pg = await doc.getPage(i), v0 = pg.getViewport({ scale: 1 }), sc = lebar / v0.width, vp = pg.getViewport({ scale: sc * dpr });
          const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
          cv.style.cssText = `width:${lebar}px;height:${Math.round(v0.height * sc)}px;display:block;margin:0 auto 8px;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.35)`;
          box.appendChild(cv); await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise; } };
      sh.addEventListener('click', (e) => { const z = e.target.closest('[data-z]'); if (!z || !blob) return;
        zoom = Math.min(3, Math.max(1, zoom + (+z.dataset.z) * 0.5)); $('#kpZ', sh).textContent = Math.round(zoom * 100) + '%'; gambar(); });
      $('#kpSimpan', sh).onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nama; document.body.appendChild(a); a.click(); a.remove(); toast('PDF disimpan ke folder unduhan', 'ok'); };
      $('#kpCetak', sh).onclick = () => { const u = URL.createObjectURL(blob); const w = window.open(u, '_blank'); if (!w) location.href = u; };
      buatPdf(S, year, onlyApproved).then((b) => { blob = b; $('#kpSimpan', sh).disabled = false; $('#kpCetak', sh).disabled = false; return gambar(); })
        .catch((e) => { const box = $('#kpPrev', sh); if (box) box.innerHTML = `<p class="small" style="color:#fff;padding:12px">${esc(e.message || 'Gagal membuat PDF')}</p>`; });
    });
  }

  // ---------------------------------------------------------------- Persetujuan laporan
  function setujuTab(body, c, list) {
    const t = c.t;
    const rows = Data.rebagRows(t).rows;
    const timBy = Data.groupBy(t.tim, (x) => x.IDLaporan);
    const hd = Data.hadir(t);
    const sel = new Set();
    list.sort((a, b) => String(b.Tanggal).localeCompare(String(a.Tanggal)));
    const det = (l) => {
      const rr = rows.filter((r) => r.IDLaporan === l.IDLaporan), s = Data.sum(rr);
      const tims = timBy.get(l.IDLaporan) || [];
      const timIds = new Set(tims.map((x) => x.IDTim));
      const orang = new Set(t.kehadiran.filter((k) => timIds.has(k.IDTim)).map((k) => k.Nama)).size;
      return { rr, s, tims, orang };
    };
    body.innerHTML = list.length ? `
      <div class="card"><div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer"><input type="checkbox" id="selAll" style="width:20px;height:20px"> Pilih semua</label>
        <span class="small muted" style="flex:1">${list.length} laporan terkirim menunggu keputusan (Final)</span>
        <button class="btn primary sm" id="apv" disabled>${icon('check')} <span>Final (<b id="nsel">0</b>)</span></button></div></div>
      <div class="card" style="margin-top:12px"><div class="list" data-more>${list.map((l) => { const x = det(l); return `
        <div class="item apv-item"><input type="checkbox" class="apv-ck" data-id="${esc(l.IDLaporan)}" style="width:22px;height:22px;flex:none">
          <div class="body"><div class="t">${fmt.date(l.Tanggal)} · ${esc(l.Foreman)}</div>
            <div class="s">${x.tims.length} tim · ${x.orang} orang · bahan ${fmt.kg(x.s.b)} · hasil ${fmt.kg(x.s.h)}</div>
            <details class="more"><summary>Rincian</summary><div class="table-wrap"><table class="tbl"><thead><tr><th>Tim</th><th>Produk</th><th class="n">Bahan</th><th class="n">Hasil</th><th class="n">Losses</th></tr></thead><tbody>
              ${x.rr.map((r) => `<tr><td>${esc(r.NamaTim)}</td><td>${esc(r.Produk)}</td><td class="n">${fmt.num(r.bahan)}</td><td class="n">${fmt.num(r.hasil)}</td><td class="n">${fmt.pct(r.bahan ? (r.bahan - r.hasil + (r.excess || 0) - (r.tutup || 0)) / r.bahan : 0, 3)}${r.excess ? `<div class="small muted">excess ${fmt.num(r.excess)}</div>` : ''}${r.tutup ? `<div class="small muted">ditutup saldo ${fmt.num(r.tutup)}</div>` : ''}</td></tr>`).join('')}</tbody></table></div></details></div>
          <div class="r"><span class="badge ${Data.lossBad(x.s.pct) ? 'bad' : 'ok'}">${fmt.pct(x.s.pct, 3)}</span></div></div>`; }).join('')}</div></div>
      <p class="small muted">Menyetujui mengisi kolom Rekap = "Direkap", DirekapOleh, DirekapWaktu di sheet Laporan (sama seperti aplikasi lama). Laporan Draft tidak muncul di sini.</p>`
      : `<div class="card">${emptyState('check', 'Tidak ada laporan menunggu', 'Laporan yang dikirim penulis akan muncul di sini. Untuk mengembalikan laporan, buka rinciannya di halaman Laporan.')}</div>`;
    if (!list.length) return;
    const upd = () => { $('#nsel', body).textContent = sel.size; $('#apv', body).disabled = !sel.size; };
    body.onchange = (e) => {
      if (e.target.id === 'selAll') { $$('.apv-ck', body).filter((c2) => !c2.closest('.item').hidden).forEach((c2) => {   // 3.16: hanya yang tampil
 c2.checked = e.target.checked; c2.checked ? sel.add(c2.dataset.id) : sel.delete(c2.dataset.id); }); return upd(); }
      if (e.target.classList.contains('apv-ck')) { e.target.checked ? sel.add(e.target.dataset.id) : sel.delete(e.target.dataset.id); upd(); }
    };
    body.onclick = async (e) => {
      if (!e.target.closest('#apv')) return;
      if (!(await confirmSheet(`Jadikan ${sel.size} laporan Final?`, 'Laporan Final masuk perhitungan KPI dan hanya bisa diedit Master dengan keterangan.', 'Final'))) return;
      await Sync.enqueue('setujui_laporan', { ids: [...sel] }, `Final ${sel.size} laporan`);
      toast(`${sel.size} laporan Final`, 'ok'); App.refreshView();
    };
  }

  // ---------------------------------------------------------------- Target & definisi KPI
  async function aturTab(body, c) {
    const tg = Data.getTargets();
    const st = (await DB.kv('kpiView')) || { year: new Date().getFullYear(), onlyApproved: true };
    const year = st.year, defs = c.defsFor(year), tbl = c.targetBulan(year);   // 3.25: definisi per tahun · 3.13.2: target per bulan
    const years = [...new Set([new Date().getFullYear() - 1, new Date().getFullYear(), new Date().getFullYear() + 1, year])].sort();
    const tot = defs.reduce((a, d) => a + d.Bobot, 0);
    body.innerHTML = `
      <div class="card"><h3>Target produktivitas (per orang per hari)</h3>
        <p class="small muted">Dipakai untuk target harian di dashboard (orang hadir × target) dan KPI produktivitas. Saat mesin bertambah, tambahkan target baru dengan tanggal berlakunya, riwayat lama tetap tersimpan.</p>
        ${tg.length ? `<div class="list">${tg.slice().reverse().map((x, i) => `<div class="item"><div class="ic">${icon('target')}</div><div class="body"><div class="t">${fmt.kg(x.kg)} / orang / hari</div><div class="s">Berlaku mulai ${fmt.date(x.dari)}${x.catatan ? ' · ' + esc(x.catatan) : ''}</div></div><div class="r">${i === 0 ? '<span class="badge ok">Terbaru</span>' : ''}</div></div>`).join('')}</div>` : emptyState('target', 'Belum ada target', 'Bawaan: 4.000 kg/orang/hari')}
        <button class="btn block" data-act="addTarget" style="margin-top:10px">${icon('plus')} Tambah target baru</button></div>
      <div class="card"><h3>Definisi KPI ${year} <span class="badge ${Math.abs(tot - 1) > 0.001 ? 'bad' : 'ok'}">Total bobot ${pctS(tot)}</span></h3>
        <div class="chips" style="margin:4px 0 6px">${years.map((y) => `<button class="chip ${y === year ? 'on' : ''}" data-dyear="${y}">${y}</button>`).join('')}</div>
        <p class="small muted" style="margin:0 0 8px">Target dan bobot berlaku per tahun. Target juga bisa diubah mulai bulan tertentu: bulan sebelumnya tetap dinilai dengan target lamanya. Tahun sebelumnya tidak berubah.</p>
        <div class="list">${defs.map((d) => `<div class="item"><span class="kpi-no">${d.No}</span><div class="body"><div class="t" style="white-space:normal">${esc(d.KPI)}</div>
          <div class="s">Bobot ${pctS(d.Bobot)} · target ${tgtTeks(d, tbl[d.No])} · ${esc(d.Polaritas)} · ${esc(d.TipePenjumlahan)} · ${d.Sumber.startsWith('OTOMATIS') ? 'otomatis' : 'manual'}${d._th ? ` · berlaku sejak ${d._th}` : ''}</div></div>
          <button class="btn sm" data-edit="${d.No}">Ubah</button></div>`).join('')}</div></div>`;
    body.onclick = async (e) => {
      if (e.target.closest('[data-act=addTarget]')) return targetSheet();
      const y = e.target.closest('[data-dyear]'); if (y) { await DB.kv('kpiView', { ...st, year: +y.dataset.dyear }); return App.refreshView(); }
      const ed = e.target.closest('[data-edit]'); if (ed) defSheet(defs.find((d) => d.No === +ed.dataset.edit), year);
    };
  }

  function targetSheet() {
    openSheet(`<h3>Target produktivitas baru</h3>
      <div class="field"><label>Berlaku mulai</label><input class="input" type="date" id="tdate" value="${todayISO()}"></div>
      <div class="field"><label>Target (kg per orang per hari)</label><input class="input" type="number" inputmode="numeric" id="tkg" placeholder="4000"></div>
      <div class="field"><label>Catatan</label><input class="input" id="tnote" placeholder="mis. penambahan mesin jahit 2 unit"></div>
      <button class="btn primary block" id="tsave">Simpan target</button>`, (sh) => {
      $('#tsave', sh).onclick = async () => {
        const kg = toNum($('#tkg', sh).value), dt = $('#tdate', sh).value;
        if (!dt || kg <= 0) return toast('Isi tanggal dan target', 'bad');
        await Sync.enqueue('target_produktivitas', { BerlakuMulai: dt, TargetKgPerOrangHari: kg, Catatan: $('#tnote', sh).value.trim() }, `Target ${fmt.kg(kg)}/orang/hari mulai ${fmt.date(dt)}`);
        closeSheet(); toast('Target disimpan', 'ok'); App.refreshView();
      };
    });
  }

  function defSheet(d, year) {
    const now = new Date(), bulanAwal = year === now.getFullYear() ? now.getMonth() + 1 : 1;
    openSheet(`<h3>Ubah KPI ${d.No} · ${year}</h3>
      <div class="field"><label>Nama KPI</label><input class="input" id="dn" value="${esc(d.KPI)}"></div>
      <div class="row2"><div class="field"><label>Bobot (%)</label><input class="input" type="number" id="db" value="${Math.round(d.Bobot * 1000) / 10}"></div>
        <div class="field"><label>Target (${esc(d.Satuan)})</label><input class="input" type="number" step="any" id="dt" value="${d.Target}"></div></div>
      <div class="row2"><div class="field"><label>Polaritas</label><select class="input" id="dp">${['Positif', 'Negatif'].map((x) => `<option ${d.Polaritas === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <div class="field"><label>Tipe penjumlahan</label><select class="input" id="dtp">${['Rata - Rata', 'Akumulatif', 'Terakhir'].map((x) => `<option ${d.TipePenjumlahan === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div>
      <p class="small muted">Positif = makin besar makin baik. Negatif = makin kecil makin baik (losses, karung rusak).</p>
      <div class="field"><label>Berlaku mulai bulan</label><select class="input" id="dbm">${BLN.map((b, i) => `<option value="${i + 1}" ${i + 1 === bulanAwal ? 'selected' : ''}>${b} ${year}</option>`).join('')}</select>
        <p class="small muted" style="margin:6px 0 0">Bulan sebelumnya tetap dinilai dengan target lama. Pilih Jan bila berlaku setahun penuh.</p></div>
      <p class="small muted">Nilai tahun sebelumnya tidak berubah. Bobot, nama, polaritas dan tipe dipakai untuk seluruh tahun ${year}.</p>
      <button class="btn primary block" id="dsave">Simpan</button>`, (sh) => {
      $('#dsave', sh).onclick = async () => {
        const { _th, _bln, ...d0 } = d;
        const bm = toNum($('#dbm', sh).value) || 1;
        const kpi = { ...d0, Tahun: year, BulanMulai: bm > 1 ? bm : '', KPI: $('#dn', sh).value.trim(), Bobot: toNum($('#db', sh).value) / 100, Target: toNum($('#dt', sh).value), Polaritas: $('#dp', sh).value, TipePenjumlahan: $('#dtp', sh).value };
        await Sync.enqueue('kpi_definisi', { kpi }, `Ubah KPI ${d.No} (mulai ${BLN[bm - 1]} ${year})`);
        closeSheet(); toast('Definisi KPI disimpan', 'ok'); App.refreshView();
      };
    });
  }

  return { page, load, scorecard, loadTargets, agg, nilaiOf };
})();
