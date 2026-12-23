/* ============================================================
   FILE: dash.js — Halaman Dashboard (filter) & Stok
   ------------------------------------------------------------
   Pencapaian vs target hanya tampil untuk MASTER (bagian dari KPI).
   ============================================================ */
const Dash = (() => {
  const TABLES = ['laporan', 'tim', 'blok', 'kehadiran', 'kedatangan', 'tier', 'tierDiambil', 'batchDiambil', 'rebaggingLog', 'produksi', 'simpananPakai', 'simpananHapus', 'pembersihan', 'riwayatQc', 'targetLama'];
  const isDel = (r) => Data.isDel(r);

  // ---------------------------------------------------------------- periode
  function iso(d) { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); }
  function preset(key) {
    const now = new Date(), y = now.getFullYear(), m = now.getMonth();
    switch (key) {
      case 'hari': return [todayISO(), todayISO()];
      case '7h': return [iso(new Date(now - 6 * 864e5)), todayISO()];
      case 'bulan': return [iso(new Date(y, m, 1)), todayISO()];
      case 'bulanLalu': return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))];
      case 'tahun': return [iso(new Date(y, 0, 1)), todayISO()];
      case 'semua': return ['2000-01-01', todayISO()];
      default: return null;
    }
  }
  const PRESETS = [['hari', 'Hari ini'], ['7h', '7 hari'], ['bulan', 'Bulan ini'], ['bulanLalu', 'Bulan lalu'], ['tahun', 'Tahun ini'], ['semua', 'Semua']];
  const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

  async function getFilter() {
    const f = (await DB.kv('dashFilter')) || { preset: 'bulan', produk: '', tim: '', divisi: '' };
    if (f.divisi && Data.isUtama(f.divisi)) f.divisi = Data.UTAMA;   // 3.7.1: Opersak → Rebagging
    if (f.preset !== 'custom') { const p = preset(f.preset); f.dari = p[0]; f.sampai = p[1]; }
    return f;
  }

  // ================================================================ DASHBOARD
  async function dashboard(el, ctx) {
    const isMaster = ['MASTER', 'CAPTAIN'].includes(ctx.user.peran);   // pencapaian = bagian KPI
    if (isMaster) await Kpi.loadTargets();
    const t = await DB.tables(TABLES);
    const f = await getFilter();
    const { rows: all, cutover } = Data.rebagRows(t);
    const hd = Data.hadir(t);
    const rows = Data.filterRows(all, f);
    const S = Data.sum(rows);
    // 3.5.0: hasil dari laporan yang belum Final (Terkirim/Dikembalikan) ditandai
    const finalLap = new Set((t.laporan || []).filter((l) => String(l.Rekap).toLowerCase() === 'direkap').map((l) => l.IDLaporan));
    const belumFinal = rows.filter((r) => r.src === 'laporan' && !finalLap.has(r.IDLaporan)).reduce((s, r) => s + r.hasil, 0);
    const T = isMaster ? Data.target(all, rows, hd, f) : null;
    const produkList = [...new Set(all.map((r) => r.Produk))].filter(Boolean).sort();
    const timList = [...new Set(all.map((r) => r.NamaTim))].filter((x) => x && x !== '-').sort();
    const divList = [...new Set(all.map((r) => (Data.isUtama(r.Divisi) ? Data.UTAMA : r.Divisi)))].sort((a, b) => (a === Data.UTAMA ? -1 : b === Data.UTAMA ? 1 : a.localeCompare(b)));

    // Kedatangan dalam periode
    const kedIn = t.kedatangan.filter((k) => { if (isDel(k)) return false; const d = String(k['Tanggal datang']).slice(0, 10); return d >= f.dari && d <= f.sampai; });
    const kedIds = new Set(kedIn.map((k) => k.ID));
    const masuk = t.tier.filter((x) => !isDel(x) && kedIds.has(x['ID Kedatangan'])).reduce((s, x) => s + toNum(x['Berat (kg)']), 0);

    // Deret waktu: ≤ 62 hari → harian, selain itu → bulanan
    const days = (new Date(f.sampai) - new Date(f.dari)) / 864e5;
    const daily = days <= 62;
    const g = Data.groupBy(rows, (r) => (daily ? r.Tanggal : r.Tanggal.slice(0, 7)));
    const keys = [...g.keys()].sort();
    const series = keys.map((k) => {
      const rr = g.get(k), s = Data.sum(rr);
      const tg = isMaster ? Data.target(all, rr, hd, f).target : 0;
      const label = daily ? String(+k.slice(8, 10)) + ' ' + BULAN[+k.slice(5, 7) - 1] : BULAN[+k.slice(5, 7) - 1] + ' ' + k.slice(2, 4);
      return { label, value: s.h, target: tg, pct: s.pct };
    });

    const byProd = [...Data.groupBy(rows, (r) => r.Produk).entries()].map(([p, rr]) => ({ produk: p, ...Data.sum(rr) })).sort((a, b) => b.h - a.h);
    const byTim = [...Data.groupBy(rows.filter((r) => r.NamaTim !== '-'), (r) => r.NamaTim).entries()].map(([n, rr]) => ({ tim: n, ...Data.sum(rr) })).sort((a, b) => b.h - a.h);
    const pctAch = T ? T.pct : null;
    const lossCls = Data.lossBad(S.pct) ? 'bad' : 'good';
    const periodLabel = f.dari === f.sampai ? fmt.date(f.dari) : `${fmt.date(f.dari)} – ${fmt.date(f.sampai)}`;

    el.innerHTML = `<div class="view">
      <div class="view-head"><h1>Dashboard</h1><p>Produksi rebagging, losses, dan bahan masuk · ${periodLabel}</p></div>
      <div class="card filters">
        <div class="chips" style="margin-bottom:10px">${PRESETS.map(([k, l]) => `<button class="chip ${f.preset === k ? 'on' : ''}" data-preset="${k}">${l}</button>`).join('')}
          <button class="chip ${f.preset === 'custom' ? 'on' : ''}" data-preset="custom">Pilih tanggal</button></div>
        <div class="filter-row">
          ${f.preset === 'custom' ? `<input class="input" type="date" data-f="dari" value="${f.dari}"><input class="input" type="date" data-f="sampai" value="${f.sampai}">` : ''}
          <select class="input" data-f="produk"><option value="">Semua produk</option>${produkList.map((p) => `<option ${f.produk === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
          <select class="input" data-f="tim"><option value="">Semua tim</option>${timList.map((p) => `<option ${f.tim === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
          ${divList.length > 1 || f.divisi ? `<select class="input" data-f="divisi"><option value="">Semua divisi</option>${divList.map((p) => `<option ${f.divisi === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>` : ''}
          <button class="btn sm" data-act="csv" title="Unduh data terfilter (CSV)">${icon('list')} CSV</button>
          ${ctx.user.peran === 'MASTER' ? `<button class="btn sm" data-act="rekappdf" title="Simpan rekap periode ini sebagai PDF di Drive">${icon('note')} Rekap PDF</button>` : ''}
          ${isMaster ? `<button class="btn sm" data-act="rwbatch" title="Spreadsheet riwayat rebagging per batch, satu file per tahun">${icon('list')} Riwayat per batch</button>` : ''}
        </div>
      </div>
      ${!rows.length && !kedIn.length ? `<div class="card">${emptyState('chart', 'Tidak ada data pada filter ini', 'Coba ubah periode atau pilih "Semua produk".')}</div>` : `
      <div class="stats">
        <div class="stat"><div class="lbl">Hasil rebagging</div><div class="val">${fmt.ton(S.h)}</div><div class="sub">${fmt.kg(S.h)}${belumFinal ? ` · <span class="badge warn">${fmt.kg(belumFinal)} belum Final</span>` : ''}</div></div>
        <div class="stat"><div class="lbl">Total bahan</div><div class="val">${fmt.ton(S.b)}</div><div class="sub">${S.n} catatan</div></div>
        <div class="stat ${lossCls}"><div class="lbl">Losses</div><div class="val">${fmt.pct(S.pct, 3)}</div><div class="sub">${fmt.kg(S.loss)} · ${Data.batasTeks()}${S.tt ? ` · ditutup saldo excess ${fmt.kg(S.tt)}` : ''}${S.ex ? ` · excess ${fmt.kg(S.ex)}` : ''}</div></div>
        ${isMaster ? `<div class="stat ${pctAch === null ? '' : pctAch >= 1 ? 'good' : 'warn'}"><div class="lbl">Pencapaian target</div><div class="val">${pctAch === null ? '–' : fmt.pct(pctAch, 1)}</div><div class="sub">${T.target ? fmt.ton(T.hasil) + ' dari target ' + fmt.ton(T.target) : 'belum ada data kehadiran'}</div></div>` : ''}
        <div class="stat"><div class="lbl">Bahan masuk</div><div class="val">${fmt.ton(masuk)}</div><div class="sub">${kedIn.length} truk</div></div>
      </div>
      <div class="grid two">
        <div class="card"><h3>Hasil rebagging ${daily ? 'per hari' : 'per bulan'}${isMaster ? ' vs target' : ''}</h3>
          ${series.length ? Charts.bars(series, { showTarget: isMaster }) : emptyState('chart', 'Belum ada hasil', '')}
          ${isMaster ? '<div class="legend"><span><i class="lg-bar"></i>Hasil</span><span><i class="lg-line"></i>Target (tim Rebagging 4 ton: orang × target + lembur)</span></div>' : ''}</div>
        <div class="card"><h3>Tren losses</h3>${series.length ? Charts.line(series.map((s) => ({ label: s.label, value: s.pct })), { limit: Data.batasLosses(), limitLabel: Data.batasTeks() }) : emptyState('chart', 'Belum ada data', '')}</div>
      </div>
      <div class="grid two" style="margin-top:12px">
        <div class="card"><h3>Hasil per produk</h3>${byProd.length ? Charts.hbars(byProd.slice(0, 10).map((p) => ({ label: p.produk, value: p.h, sub: `losses ${fmt.pct(p.pct, 3)}` })), { unit: 'ton' }) : emptyState('box', 'Belum ada data', '')}</div>
        <div class="card"><h3>Per tim</h3>${byTim.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Tim</th><th class="n">Bahan</th><th class="n">Hasil</th><th class="n">Losses</th></tr></thead><tbody>
          ${byTim.map((x) => `<tr><td><b>${esc(x.tim)}</b></td><td class="n">${fmt.num(x.b)}</td><td class="n">${fmt.num(x.h)}</td><td class="n"><span class="badge ${Data.lossBad(x.pct) ? 'bad' : 'ok'}">${fmt.pct(x.pct, 3)}</span></td></tr>`).join('')}
          </tbody></table></div>` : emptyState('users', 'Belum ada data per tim', 'Data per tim tersedia sejak memakai laporan harian.')}</div>
      </div>
      <div class="card" style="margin-top:12px">${rekap(rows, S, f)}
      <p class="small muted" style="margin:10px 0 0">Sumber: ${cutover ? `Rebagging_Log sebelum ${fmt.date(cutover)}, laporan harian sejak ${fmt.date(cutover)}` : 'Rebagging_Log'}.</p></div>`}
    </div>`;

    const save = async (patch) => { await DB.kv('dashFilter', { ...f, ...patch }); App.refreshView(); };
    el.onclick = (e) => {
      const rk = e.target.closest('[data-rk]');
      if (rk) {                                   // buka/tutup rincian (hanya satu yang terbuka)
        const k = rk.dataset.rk, open = rk.classList.contains('open');
        el.querySelectorAll('.rk-row.open').forEach((x) => x.classList.remove('open'));
        el.querySelectorAll('.rk-sub').forEach((x) => { x.hidden = true; });
        if (!open) { rk.classList.add('open'); el.querySelectorAll(`.rk-sub[data-of="${CSS.escape(k)}"]`).forEach((x) => { x.hidden = false; }); }
        return;
      }
      const md = e.target.closest('[data-rkmode]'); if (md) return save({ rk: md.dataset.rkmode });
      const p = e.target.closest('[data-preset]');
      if (p) return save(p.dataset.preset === 'custom' ? { preset: 'custom', dari: f.dari, sampai: f.sampai } : { preset: p.dataset.preset });
      if (e.target.closest('[data-act=csv]')) downloadCSV(rows, f);
      if (e.target.closest('[data-act=rekappdf]')) return Pdf.rekap({ f, all, rows, hd, S, T, byProd, byTim, belumFinal, periodLabel });   // 3.9.0
      if (e.target.closest('[data-act=rwbatch]')) return riwayatBatch(ctx);   // 3.22
    };
    el.onchange = (e) => { const k = e.target.dataset.f; if (k) save({ [k]: e.target.value }); };
    const rkPg = pageDom(el.querySelector('#rkWrap'), '.rk-row', 10, '.rk-sub');   // 3.16: 10 baris per halaman, Total di atas
    const rq = el.querySelector('[data-rkq]');
    if (rq) rq.oninput = () => {                  // cari produk/tanggal tanpa memuat ulang halaman
      const q = rq.value.trim().toUpperCase();
      el.querySelectorAll('.rk-row').forEach((r) => { if (q && !r.dataset.rk.toUpperCase().includes(q) && !(r.dataset.lbl || '').toUpperCase().includes(q)) r.dataset.fx = '1'; else delete r.dataset.fx; });
      rkPg.reset();
      el.querySelectorAll('.rk-sub').forEach((x) => { x.hidden = true; });
      el.querySelectorAll('.rk-row.open').forEach((x) => x.classList.remove('open'));
    };
  }

  /** Rekap bertingkat: per produk → rincian per tanggal, atau per tanggal → rincian per produk. */
  // 3.22: file "Riwayat Rebagging per Batch <tahun>" (dibuat & diperbarui server setiap malam)
  async function riwayatBatch(ctx, perbarui) {
    if (!navigator.onLine) { toast('Butuh koneksi internet', 'bad'); return; }
    const master = ctx.user.peran === 'MASTER';
    openSheet(`<div class="pdf-load"><div class="pdf-ic">${icon('list')}</div><h3 style="margin:0">${perbarui ? 'Memperbarui riwayat…' : 'Memuat…'}</h3>
      ${perbarui ? '<div class="pdf-bar"><i></i></div><div class="pdf-det">biasanya 20–60 detik, jangan tutup aplikasi</div>' : ''}</div>`);
    try {
      const L = await Api.call('riwayat_batch', perbarui ? { perbarui: true } : {}, { timeout: 300000 });
      closeSheet();
      openSheet(`<h3>Riwayat rebagging per batch</h3>
        <p class="small muted">Satu spreadsheet per tahun. Isinya produk jadi dari laporan Final, semua tim (kolom Tim: Rebagging, Granul, Supply, …), satu baris per batch per tanggal rebagging per tim. Diperbarui otomatis setiap malam (±01.00).</p>
        ${L.length ? L.map((x) => `<div class="item" style="display:block">
            <b>${esc(x.tahun)}</b> · ${fmt.num(x.baris)} baris · bahan ${fmt.kg(x.bahan)} · hasil ${fmt.kg(x.hasil)}
            <div class="small muted">${x.diperbarui ? 'Diperbarui ' + esc(x.diperbarui) : 'Belum diperbarui'}</div>
            ${x.url ? `<a class="btn primary block" style="margin-top:8px" href="${esc(x.url)}" target="_blank" rel="noopener">${icon('list')} Buka file ${esc(x.tahun)}</a>` : ''}</div>`).join('')
          : '<p class="small muted">File belum dibuat. Akan dibuat otomatis malam ini' + (master ? ', atau tekan "Perbarui sekarang".' : '.') + '</p>'}
        ${master ? '<button class="btn block" style="margin-top:10px" id="rwbNow">Perbarui sekarang</button>' : ''}
        <button class="btn block" style="margin-top:10px" onclick="closeSheet()">Tutup</button>`, (sh) => {
        const b = sh.querySelector('#rwbNow'); if (b) b.onclick = () => { closeSheet(); riwayatBatch(ctx, true); };
      });
    } catch (err) { closeSheet(); App.handleError(err); }
  }

  function rekap(rows, S, f) {
    const mode = f.rk === 'tanggal' ? 'tanggal' : 'produk';
    const groupKey = mode === 'produk' ? (r) => r.Produk : (r) => r.Tanggal;
    const subKey = mode === 'produk' ? (r) => r.Tanggal : (r) => r.Produk;
    const groups = [...Data.groupBy(rows, groupKey).entries()].map(([k, rr]) => {
      const subs = [...Data.groupBy(rr, subKey).entries()].map(([sk, sr]) => ({ k: sk, ...Data.sum(sr) }));
      subs.sort((a, b) => (mode === 'produk' ? b.k.localeCompare(a.k) : b.h - a.h));
      const tgl = rr.map((r) => r.Tanggal).sort();
      return { k, ...Data.sum(rr), subs, terakhir: tgl[tgl.length - 1] };
    });
    groups.sort((a, b) => (mode === 'produk' ? b.h - a.h : b.k.localeCompare(a.k)));
    const badge = (x) => `<span class="badge ${Data.lossBad(x.pct) ? 'bad' : 'ok'}">${fmt.pct(x.pct, 3)}</span>`;
    const lbl = (k) => (mode === 'produk' ? esc(k) : fmt.date(k));
    const subLbl = (k) => (mode === 'produk' ? fmt.date(k) : esc(k));
    return `<div class="card-h"><h3>Rekap ${mode === 'produk' ? 'per produk' : 'per tanggal'}</h3>
        <div class="seg sm"><button class="${mode === 'produk' ? 'on' : ''}" data-rkmode="produk">Per produk</button><button class="${mode === 'tanggal' ? 'on' : ''}" data-rkmode="tanggal">Per tanggal</button></div></div>
      <input class="input" data-rkq placeholder="${mode === 'produk' ? 'Cari produk, mis. 10/15' : 'Cari tanggal, mis. 2026-12-0 atau 10 Des'}" style="margin-bottom:8px">
      <p class="small muted" style="margin:0 0 8px">Ketuk baris untuk melihat rincian ${mode === 'produk' ? 'tanggal rebagging' : 'produk'}.</p>
      <div class="table-wrap" id="rkWrap"><table class="tbl rk"><thead><tr><th>${mode === 'produk' ? 'Produk' : 'Tanggal'}</th><th class="n">Bahan</th><th class="n">Hasil</th><th class="n">Losses</th></tr></thead><tbody>
      <tr class="tot tot-top"><td><b>Total</b><div class="small muted">${groups.length} ${mode === 'produk' ? 'produk' : 'hari'}</div></td><td class="n"><b>${fmt.num(S.b)}</b></td><td class="n"><b>${fmt.num(S.h)}</b></td><td class="n"><b>${fmt.pct(S.pct, 3)}</b><div class="small muted">${fmt.num(S.loss)} kg</div></td></tr>
      ${groups.map((g) => `<tr class="rk-row" data-rk="${esc(g.k)}" data-lbl="${esc(mode === 'tanggal' ? fmt.date(g.k) : '')}"><td><b>${lbl(g.k)}</b>
            <div class="small muted">${mode === 'produk' ? `${g.subs.length} hari · terakhir ${fmt.date(g.terakhir)}` : `${g.subs.length} produk`}</div></td>
          <td class="n">${fmt.num(g.b)}</td><td class="n">${fmt.num(g.h)}</td><td class="n">${badge(g)}<div class="small muted">${fmt.num(g.loss)} kg</div></td></tr>
        ${g.subs.map((x) => `<tr class="rk-sub" data-of="${esc(g.k)}" hidden><td>${subLbl(x.k)}</td>
          <td class="n">${fmt.num(x.b)}</td><td class="n">${fmt.num(x.h)}</td><td class="n">${badge(x)}</td></tr>`).join('')}`).join('')}
      </tbody></table></div>`;
  }

  function downloadCSV(rows, f) {
    const head = ['Tanggal', 'Produk', 'Tim', 'Bahan (kg)', 'Hasil (kg)', 'Losses (kg)', 'Sumber'];
    const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [head.join(';')].concat(rows.map((r) => [r.Tanggal, q(r.Produk), q(r.NamaTim), r.bahan, r.hasil, r.bahan - r.hasil + (r.excess || 0), r.src].join(';')));
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `rebagging_${f.dari}_${f.sampai}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ================================================================ STOK
  async function stok(el, ctx) {
    const t = await DB.tables(TABLES);
    const tab = ctx.query.tab || 'bahan';
    const bahan = Data.stokBahan(t);
    const prod = Data.stokProduksi(t);
    const totB = bahan.reduce((s, x) => s + x.saldo, 0), totP = prod.reduce((s, x) => s + x.saldo, 0);
    // 3.7.0: simpanan bahan (sisa < 1 sak) yang belum dipakai; Master bisa menghapus → jadi losses
    const pend = (await DB.all('outbox')).filter((x) => x.status === 'menunggu');
    const simp = Data.simpanan(t, pend);
    const isMaster = ctx.user.peran === 'MASTER';
    const saldoEx = Data.pakaiSaldo() ? Object.values(Data.rebagRows({ ...t, rebaggingLog: [] }).saldo) : [];   // 3.15
    const exBy = {}; saldoEx.forEach((x) => { exBy[x.bahan] = x.saldo; });   // 3.17: badge "perlu pembersihan"

    el.innerHTML = `<div class="view">
      <div class="view-head"><h1>Stok</h1><p>Dihitung otomatis dari transaksi · tidak bisa diedit manual</p></div>
      <div class="stats">
        <div class="stat"><div class="lbl">Saldo bahan baku</div><div class="val">${fmt.ton(totB)}</div><div class="sub">${bahan.length} jenis bahan</div></div>
        <div class="stat"><div class="lbl">Produksi menunggu rebagging</div><div class="val">${fmt.ton(totP)}</div><div class="sub">${prod.reduce((s, x) => s + x.sisaBatch, 0)} batch tersisa</div></div>
      </div>
      <div class="seg" style="margin-bottom:12px">
        <button class="${tab === 'bahan' ? 'on' : ''}" data-tab="bahan">Bahan baku</button>
        <button class="${tab === 'produksi' ? 'on' : ''}" data-tab="produksi">Produksi</button>
        <button class="${tab === 'simpanan' ? 'on' : ''}" data-tab="simpanan">Simpanan${simp.length + saldoEx.length ? ` (${simp.length + saldoEx.length})` : ''}</button>
      </div>
      ${tab === 'simpanan' ? `<div class="card">
        ${simp.length ? `<div class="list" data-more>${simp.map((x) => `<div class="item"><div class="ic">${icon('box')}</div>
          <div class="body"><div class="t">${esc(x.produk)} · <b>${fmt.kg(x.sisa)}</b></div><div class="s">disimpan ${fmt.date(x.tanggal)} · Tim ${esc(x.tim)}${x.sisa < x.simpan ? ` · awal ${fmt.kg(x.simpan)}` : ''}</div></div>
          ${isMaster ? `<div class="r"><button class="btn sm" data-hapus="${esc(x.id)}" data-lbl="${esc(x.produk + ' ' + fmt.kg(x.sisa))}">${icon('trash')} Hapus</button></div>` : ''}</div>`).join('')}</div>`
          : emptyState('box', 'Tidak ada simpanan', 'Sisa bahan di bawah 1 sak yang ditulis "Disimpan" di laporan akan muncul di sini.')}
        ${Data.pakaiSaldo() ? `<h3 style="margin:16px 0 6px">Saldo excess bahan baku</h3>
          ${saldoEx.length ? `<div class="list" data-more>${saldoEx.map((x) => `<div class="item"><div class="ic">${icon('box')}</div>
            <div class="body"><div class="t">${esc(x.bahan)} · <b>${fmt.kg(x.saldo)}</b></div><div class="s">sejak ${fmt.date(x.sejak)} · menutup losses ${esc(x.bahan)} berikutnya</div></div>
            ${isMaster ? `<div class="r"><button class="btn sm" data-bersih="${esc(x.bahan)}">Pembersihan</button></div>` : ''}</div>`).join('')}</div>`
            : '<p class="small muted">Tidak ada saldo excess.</p>'}
          <p class="small muted" style="margin:6px 0 12px">Excess bahan baku (hasil lebih dari bahan) disimpan sebagai saldo per nama bahan dan menutup losses bahan yang sama di hari berikutnya. Hanya terlihat oleh Master dan Captain. Saldo kembali 0 saat pembersihan area kadar itu dan saat ganti tahun.</p>` : ''}
        <p class="small muted" style="margin:10px 0 0">Simpanan dipakai di laporan berikutnya lewat "Simpanan dipakai". Simpanan belum dihitung losses. ${isMaster ? 'Jika dihapus, seluruh sisanya dihitung sebagai losses pada tanggal penghapusan.' : 'Hanya Master yang bisa menghapus simpanan.'}</p>
      </div>` : tab === 'bahan' ? `<div class="card">
        ${bahan.length ? (() => {   // 3.17: hanya stok yang masih tersedia; yang habis di balik tombol, minus tetap tampil
          const head = `<thead><tr><th>Bahan</th><th class="n">Masuk</th><th class="n">Keluar</th><th class="n">Saldo</th><th class="n">JB sisa</th><th>Datang terakhir</th></tr></thead>`;
          const row = (s) => `<tr class="tap" data-bahan="${esc(s.bahan)}"><td><b>${esc(s.bahan)}</b> <span class="small muted">›</span><div class="small muted">${s.truk} truk${s.saldo < -0.5 ? ' · <span class="badge bad">perlu dicek</span>' : ''}${Math.abs(s.saldo) <= 0.5 && exBy[s.bahan] ? ' · <span class="badge warn">habis · perlu pembersihan</span>' : ''}</div></td><td class="n">${fmt.num(s.masuk)}</td><td class="n">${fmt.num(s.keluar)}</td>
            <td class="n"><b>${fmt.num(s.saldo)}</b></td><td class="n">${s.jbMasuk - s.jbKeluar}</td><td>${fmt.date(s.terakhir)}</td></tr>`;
          const ada = bahan.filter((s) => Math.abs(s.saldo) > 0.5), habis = bahan.filter((s) => Math.abs(s.saldo) <= 0.5);
          return `${ada.length ? `<div class="table-wrap"><table class="tbl">${head}<tbody>${ada.map(row).join('')}</tbody></table></div>` : '<p class="small muted">Semua bahan baku sudah habis.</p>'}
            ${habisBox(habis.length, `<div class="table-wrap"><table class="tbl">${head}<tbody>${habis.map(row).join('')}</tbody></table></div>`)}`; })() : emptyState('truck', 'Belum ada kedatangan bahan', 'Stok muncul setelah ada input kedatangan.')}
        <p class="small muted" style="margin:10px 0 0">Ketuk nama bahan untuk melihat kedatangan dan riwayat pemakaian. Masuk = berat tier dari Kedatangan. Keluar = tier yang diambil di laporan harian (TierDiambil / kolom Dikerjakan) + blok "Bahan baku" dengan nama sama. Satuan kg.</p>
      </div>` : `<div class="card">
        ${prod.length ? Charts.hbars(prod.filter((p) => p.saldo > 0.5).slice(0, 12).map((p) => ({ label: p.produk, value: p.saldo, sub: `${p.sisaBatch} dari ${p.batch} batch belum habis` }))) +
          (() => {   // 3.17: hanya yang masih tersisa
            const head = `<thead><tr><th>Produk</th><th class="n">Produksi (lolos QC)</th><th class="n">Sudah direbagging</th><th class="n">Sisa</th></tr></thead>`;
            const row = (s) => `<tr class="tap" data-prod="${esc(s.produk)}"><td><b>${esc(s.produk)}</b> <span class="small muted">›</span>${s.saldo < -0.5 ? ' <span class="badge bad">perlu dicek</span>' : ''}</td><td class="n">${fmt.num(s.masuk)}</td><td class="n">${fmt.num(s.keluar)}</td><td class="n"><b>${fmt.num(s.saldo)}</b></td></tr>`;
            const ada = prod.filter((s) => Math.abs(s.saldo) > 0.5), habis = prod.filter((s) => Math.abs(s.saldo) <= 0.5);
            return `<div class="table-wrap" style="margin-top:12px"><table class="tbl">${head}<tbody>${ada.map(row).join('')}</tbody></table></div>
              ${habisBox(habis.length, `<div class="table-wrap"><table class="tbl">${head}<tbody>${habis.map(row).join('')}</tbody></table></div>`)}`; })()
          : emptyState('layers', 'Belum ada data produksi', 'Data diambil dari tab Produksi.')}
        <p class="small muted" style="margin:10px 0 0">Ketuk nama produk untuk melihat batch dan riwayat rebagging. Produksi = Qtt batch SB dan FG sak sementara yang tidak reject (termasuk menunggu QC). Sudah direbagging = jumlah yang diambil laporan per ID batch, termasuk kolom Rebagging aplikasi A. FG sak baru tidak dihitung karena tidak perlu rebagging. Satuan kg.</p>
      </div>`}
    </div>`;
    // 3.18: dari Beranda (panel stok) langsung membuka rincian satu produk / kadar, sekali saja
    if (ctx.query.buka) { const nm = ctx.query.buka; history.replaceState(null, '', '#/stok?tab=' + tab); if (tab === 'bahan') riwayatBahan(t, nm); else riwayatProduk(t, nm); }
    el.onclick = async (e) => {
      const b = e.target.closest('[data-tab]'); if (b) { location.hash = '#/stok?tab=' + b.dataset.tab; return; }
      const pr = e.target.closest('[data-prod]'); if (pr) return riwayatProduk(t, pr.dataset.prod);
      const bh = e.target.closest('[data-bahan]'); if (bh) return riwayatBahan(t, bh.dataset.bahan);
      const bs = e.target.closest('[data-bersih]');
      if (bs && isMaster) return pembersihan(t, bs.dataset.bersih);
      const h = e.target.closest('[data-hapus]');
      if (h && isMaster) {
        if (!(await confirmSheet('Hapus simpanan?', `${h.dataset.lbl} akan dihitung sebagai losses hari ini. Tidak bisa dibatalkan.`, 'Hapus jadi losses', true))) return;
        await Sync.enqueue('simpanan_hapus', { IDBlokAsal: h.dataset.hapus, Alasan: 'dijadikan losses' }, `Hapus simpanan ${h.dataset.lbl}`);
        toast('Simpanan dihapus · dihitung losses', 'ok'); App.refreshView();
      }
    };
  }

  // ================================================================ 3.7.2 RIWAYAT
  /** Asal setiap blok laporan: { tanggal, tim, divisi, IDLaporan, status, hasil } */
  function asalBlok(t) {
    const lap = {}; t.laporan.forEach((l) => { lap[l.IDLaporan] = l; });
    const tim = {}; t.tim.forEach((x) => { tim[x.IDTim] = x; });
    const m = {};
    t.blok.forEach((b) => { const tm = tim[b.IDTim]; if (!tm) return; const l = lap[tm.IDLaporan]; if (!l) return;
      m[b.IDBlok] = { tanggal: String(l.Tanggal || '').slice(0, 10), tim: tm.NamaTim || '-', divisi: Data.divisiOf(tm, l), IDLaporan: l.IDLaporan, l,
        hasil: b.ProdukHasil && prodKey(b.ProdukHasil) !== prodKey(b.Produk) ? prodKey(b.ProdukHasil) : '' }; });
    return m;
  }
  const riwayatRow = (r) => `<div class="item ${r.id ? 'tap' : ''}" ${r.id ? `data-lap="${esc(r.id)}"` : ''}>
      <div class="body"><div class="t">${r.tanggal ? fmt.date(r.tanggal) : '<span class="muted">tanpa tanggal</span>'} · ${esc(r.judul)}</div><div class="s">${r.sub}</div></div>
      <div class="r"><b class="num">${fmt.num(r.qtt)}</b>${r.badge || ''}</div></div>`;
  /** 3.8.1: riwayat dikelompokkan per tanggal; ketuk tanggal untuk membuka rinciannya. */
  function perTanggal(rows) {   // 3.16: dikelompokkan per bulan (bulan terbaru terbuka, 5 hari + Tampilkan lagi)
    const g = Data.groupBy(rows, (r) => r.tanggal || '');
    const keys = [...g.keys()].sort((a, b) => (!a ? 1 : !b ? -1 : b.localeCompare(a)));
    const days = keys.map((k, i) => ({ k, i, rr: g.get(k) }));
    const dayHtml = ({ k, i, rr }) => { const tim = new Set(rr.filter((r) => r.id).map((r) => r.judul)).size;
      return `<div class="item tap" data-tgl="${i}"><div class="body"><div class="t">${k ? fmt.date(k) : '<span class="muted">tanpa tanggal</span>'}</div>
          <div class="s">${tim ? tim + ' tim · ' : ''}${rr.length} catatan</div></div>
          <div class="r"><b class="num">${fmt.num(rr.reduce((a, r) => a + r.qtt, 0))}</b> <span class="small muted" data-pan="${i}">›</span></div></div>
        <div data-tgld="${i}" hidden style="padding-left:12px;border-left:3px solid var(--line)">${rr.map(riwayatRow).join('')}</div>`; };
    return perBulanHtml(days, (d) => d.k, dayHtml, (xs) => `${xs.length} hari · ${fmt.num(xs.reduce((a, d) => a + d.rr.reduce((b, r) => b + r.qtt, 0), 0))} kg`);
  }
  function bukaRiwayat(html, extra) {
    openSheet(html, (sh) => {
      if (extra) extra(sh);
      sh.addEventListener('click', (e) => {
        const tg = e.target.closest('[data-tgl]');
        if (tg) { const d = sh.querySelector(`[data-tgld="${tg.dataset.tgl}"]`); d.hidden = !d.hidden; const p = sh.querySelector(`[data-pan="${tg.dataset.tgl}"]`); if (p) p.textContent = d.hidden ? '›' : '⌄'; return; }
        const x = e.target.closest('[data-lap]'); if (x) { closeSheet(); setTimeout(() => Lap.detail(x.dataset.lap), 50); return; }
        const tb = e.target.closest('[data-rtab]');
        if (tb) { sh.querySelectorAll('[data-rtab]').forEach((b) => b.classList.toggle('on', b === tb)); sh.querySelectorAll('[data-rpane]').forEach((p) => { p.hidden = p.dataset.rpane !== tb.dataset.rtab; }); }
        if (e.target.closest('[data-a=close]')) closeSheet();
      });
    });
  }
  /** Stok → Produksi → produk: daftar batch + riwayat rebagging (kapan, tim, qtt, batch asal). */
  function riwayatProduk(t, P) {
    const bs = Data.batches(t).filter((b) => b.produk === P && b.qc !== 'REJECT' && (b.jenis !== 'FG_BARU' || b.perluRebag) && b.asal !== 'DIALIHKAN').sort((a, b) => b.tanggal.localeCompare(a.tanggal));
    const byId = {}; bs.forEach((b) => { byId[b.id] = b; });
    const asal = asalBlok(t);
    const rows = (t.batchDiambil || []).filter((x) => byId[x.IDBatch] && String(x.Hitung).toUpperCase() !== 'TIDAK').map((x) => {
      const b = byId[x.IDBatch], a = asal[x.IDBlok];
      const bl = `batch ${fmt.date(b.tanggal)} ${esc(b.sl || b.line)}`;
      if (!a) return { bid: x.IDBatch, tanggal: '', judul: 'data lama aplikasi A', sub: bl, qtt: toNum(x.QttDiambil), sort: b.tanggal };
      return { bid: x.IDBatch, tanggal: a.tanggal, sort: a.tanggal, id: a.IDLaporan, judul: `Tim ${a.tim}${a.divisi !== Data.UTAMA ? ' · ' + a.divisi : ''}`, qtt: toNum(x.QttDiambil),
        sub: `${bl}${a.hasil ? ` · jadi <b>${esc(a.hasil)}</b>` : ''}`, badge: `<div>${Views.statusBadge(a.l)}</div>` };
    }).sort((a, b) => b.sort.localeCompare(a.sort));
    const masuk = bs.reduce((s, b) => s + b.qtt, 0), keluar = bs.reduce((s, b) => s + Math.min(b.ambil, b.qtt), 0);
    // 3.16: riwayat kedatangan curah (batch CRH) per tanggal: berapa masuk, sisa, dan laporan yang memakainya
    const crh = bs.filter((b) => /^CRH/i.test(String(b.sl || b.line || '')));
    const gK = Data.groupBy(crh, (b) => b.tanggal || '');
    const pakaiDari = {}; rows.forEach((x) => { (pakaiDari[x.bid] = pakaiDari[x.bid] || []).push(x); });
    const kDays = [...gK.keys()].sort((a, b) => b.localeCompare(a)).map((k, j) => ({ k, i: 1000 + j, bb: gK.get(k) }));
    const kDay = ({ k, i, bb }) => { const sisa = bb.reduce((a, b) => a + b.sisa, 0), pk = bb.flatMap((b) => pakaiDari[b.id] || []);
      return `<div class="item tap" data-tgl="${i}"><div class="body"><div class="t">${fmt.date(k)}</div><div class="s">CRH · ${bb.length} batch${bb.some((b) => b.status === 'Menunggu QC') ? ' · ada yang menunggu QC' : ''}</div></div>
        <div class="r"><b class="num">${fmt.num(bb.reduce((a, b) => a + b.qtt, 0))}</b><div class="small muted">${sisa > 0.0001 ? 'sisa ' + fmt.num(sisa) : 'habis'}</div> <span class="small muted" data-pan="${i}">›</span></div></div>
        <div data-tgld="${i}" hidden style="padding-left:12px;border-left:3px solid var(--line)">
          ${bb.map((b) => `<div class="item"><div class="body"><div class="t">${esc(b.sl || b.line)}</div><div class="s">${esc(b.status)}</div></div><div class="r"><b class="num">${fmt.num(b.qtt)}</b><div class="small muted">sisa ${fmt.num(b.sisa)}</div></div></div>`).join('')}
          ${pk.length ? `<div class="small" style="font-weight:700;color:#B07A1F;margin:8px 0 2px">DIPAKAI DARI KEDATANGAN INI</div>${pk.map(riwayatRow).join('')}` : ''}</div>`; };
    bukaRiwayat(`<h3>${esc(P)}</h3>
      <div class="row3 small" style="margin-bottom:10px"><div><div class="muted">Masuk</div><b class="num">${fmt.kg(masuk)}</b></div><div><div class="muted">Direbagging</div><b class="num">${fmt.kg(keluar)}</b></div><div><div class="muted">Sisa</div><b class="num">${fmt.kg(masuk - keluar)}</b></div></div>
      <div class="seg" style="margin-bottom:10px"><button class="on" data-rtab="r">Rebagging (${rows.length})</button>${crh.length ? `<button data-rtab="k">Kedatangan curah (${kDays.length})</button>` : ''}<button data-rtab="b">Batch (${bs.length})</button></div>
      <div data-rpane="r" style="max-height:55vh;overflow:auto">${rows.length ? perTanggal(rows) : '<p class="small muted">Belum ada rebagging.</p>'}</div>
      ${crh.length ? `<div data-rpane="k" hidden style="max-height:55vh;overflow:auto">${perBulanHtml(kDays, (d) => d.k, kDay, (xs) => `${xs.length} hari masuk · ${fmt.num(xs.reduce((a, d) => a + d.bb.reduce((b, x) => b + x.qtt, 0), 0))} kg`)}</div>` : ''}
      <div data-rpane="b" hidden style="max-height:55vh;overflow:auto">${(() => { const row = (b) => `<div class="item"><div class="body"><div class="t">${fmt.date(b.tanggal)} · ${esc(b.sl || b.line)}</div>
        <div class="s">${esc(b.jenisLabel)} · qtt ${fmt.num(b.qtt)} · diambil ${fmt.num(b.ambil)}</div></div><div class="r"><b class="num">${fmt.num(b.sisa)}</b><div><span class="badge ${b.sisa > 0.0001 ? 'warn' : 'ok'}">${esc(b.status)}</span></div></div></div>`;
        const ada = bs.filter((b) => Math.abs(b.sisa) > 0.0001), habis = bs.filter((b) => Math.abs(b.sisa) <= 0.0001);   // 3.17
        return `${ada.length ? `<div class="list" data-more>${ada.map(row).join('')}</div>` : '<p class="small muted">Tidak ada batch yang masih bersisa.</p>'}${habisBox(habis.length, `<div class="list" data-more>${habis.map(row).join('')}</div>`)}`; })()}</div>
      <p class="small muted">Ketuk tanggal untuk melihat rinciannya, lalu ketuk rincian untuk membuka laporannya.</p>
      <button class="btn block" data-a="close">Tutup</button>`);
  }
  /** Stok → Bahan baku → bahan: kedatangan + riwayat pemakaian JB/tier per laporan. */
  function riwayatBahan(t, B) {
    const ked = t.kedatangan.filter((k) => !isDel(k) && (prodKey(k.Bahan) || '-') === B).sort((a, b) => String(b['Tanggal datang']).localeCompare(String(a['Tanggal datang'])));
    const kedIds = new Set(ked.map((k) => k.ID));
    const taken = new Set((t.tierDiambil || []).map((x) => x.IDKedatangan + '|' + x.KodeTier));
    const tiers = t.tier.filter((x) => !isDel(x) && kedIds.has(x['ID Kedatangan']));
    const asal = asalBlok(t);
    const grup = new Map();
    (t.tierDiambil || []).filter((x) => (prodKey(x.Bahan) || '-') === B || kedIds.has(x.IDKedatangan)).forEach((x) => {
      const g = grup.get(x.IDBlok) || { kode: [], qtt: 0 }; g.kode.push(x.KodeTier); g.qtt += toNum(x.Berat); grup.set(x.IDBlok, g); });
    const rows = [...grup.entries()].map(([id, g]) => { const a = asal[id];
      const sub = `${g.kode.length} JB · ${esc(g.kode.join(', '))}`;
      return a ? { tanggal: a.tanggal, sort: a.tanggal, id: a.IDLaporan, judul: `Tim ${a.tim}${a.divisi !== Data.UTAMA ? ' · ' + a.divisi : ''}`, qtt: g.qtt, sub, badge: `<div>${Views.statusBadge(a.l)}</div>` }
        : { tanggal: '', sort: '', judul: 'data lama', qtt: g.qtt, sub }; });
    tiers.forEach((x) => { const dk = String(x.Dikerjakan || '').trim();
      if (dk && !taken.has(x['ID Kedatangan'] + '|' + x['Kode tier'])) rows.push({ tanggal: dk.slice(0, 10), sort: dk.slice(0, 10), judul: 'dikerjakan (aplikasi lama)', qtt: toNum(x['Berat (kg)']), sub: `JB ${esc(x['Kode tier'])}` }); });
    rows.sort((a, b) => b.sort.localeCompare(a.sort));
    const s = Data.stokBahan(t).find((x) => x.bahan === B) || { masuk: 0, keluar: 0, saldo: 0 };
    const bersihList = (t.pembersihan || []).filter((p) => prodKey(p.Bahan) === B).sort((a, b) => String(b.Tanggal).localeCompare(String(a.Tanggal)));
    const sisaKed = (k) => tiers.filter((x) => x['ID Kedatangan'] === k.ID && !taken.has(k.ID + '|' + x['Kode tier']) && !String(x.Dikerjakan || '').trim()).length;
    const kedRow = (k) => { const ts = tiers.filter((x) => x['ID Kedatangan'] === k.ID);
      const sisa = ts.filter((x) => !taken.has(k.ID + '|' + x['Kode tier']) && !String(x.Dikerjakan || '').trim());
      return `<div class="item tap" data-ked="${esc(k.ID)}" style="cursor:pointer"><div class="body"><div class="t">${fmt.date(k['Tanggal datang'])}${k.Plat ? ' · ' + esc(k.Plat) : ''} <span class="small muted">›</span></div>
        <div class="s">${ts.length} JB · ${fmt.kg(ts.reduce((a, x) => a + toNum(x['Berat (kg)']), 0))}${k.Status ? ' · ' + esc(k.Status) : ''}</div></div>
        <div class="r"><b class="num">${fmt.num(sisa.reduce((a, x) => a + toNum(x['Berat (kg)']), 0))}</b><div class="small muted">${sisa.length} JB sisa</div></div></div>`; };
    bukaRiwayat(`<h3>${esc(B)}</h3>
      <div class="row3 small" style="margin-bottom:10px"><div><div class="muted">Masuk</div><b class="num">${fmt.kg(s.masuk)}</b></div><div><div class="muted">Keluar</div><b class="num">${fmt.kg(s.keluar)}</b></div><div><div class="muted">Saldo</div><b class="num">${fmt.kg(s.saldo)}</b></div></div>
      <div class="seg" style="margin-bottom:10px"><button class="on" data-rtab="r">Riwayat pemakaian (${rows.length})</button><button data-rtab="b">Kedatangan (${ked.length})</button></div>
      <div data-rpane="r" style="max-height:55vh;overflow:auto">${rows.length ? perTanggal(rows) : '<p class="small muted">Belum ada pemakaian.</p>'}</div>
      <div data-rpane="b" hidden style="max-height:55vh;overflow:auto">${(() => { const ada = ked.filter((k) => sisaKed(k) > 0), habis = ked.filter((k) => !sisaKed(k));   // 3.17
        return `${ada.length ? `<div class="list" data-more>${ada.map(kedRow).join('')}</div>` : `<p class="small muted">${ked.length ? 'Semua kedatangan sudah habis.' : 'Tidak ada kedatangan.'}</p>`}${habisBox(habis.length, `<div class="list" data-more>${habis.map(kedRow).join('')}</div>`)}`; })()}</div>
      ${bersihList.length ? `<h4 style="margin:12px 0 4px">Pembersihan area</h4><div class="list">${bersihList.map((p) => { const z = totBersih(t, B, p); return `<div class="item"><div class="body"><div class="t">${fmt.date(p.Tanggal)} · sisa fisik ${fmt.kg(p.SisaFisik)}</div>
        <div class="s"><b>${esc(z)}</b></div>
        <div class="s">stok aplikasi ${fmt.kg(p.StokAplikasi)}${toNum(p.TierDitutup) ? ` · ${fmt.num(p.TierDitutup)} JB ditutup` : ''} · penyesuaian ${fmt.kg(p.Penyesuaian)}${p.Keterangan ? ' · ' + esc(p.Keterangan) : ''}</div></div>
        <div class="r"><b class="num">${toNum(p.Bersih) >= 0 ? '+' : '−'}${fmt.num(Math.abs(toNum(p.Bersih)))}</b><div class="small muted">${toNum(p.Bersih) >= 0 ? 'excess' : 'losses'} bersih</div></div></div>`; }).join('')}</div>` : ''}
      <p class="small muted">Ketuk tanggal untuk melihat rinciannya, lalu ketuk rincian untuk membuka laporannya.</p>
      ${App.ctx.user.peran === 'MASTER' ? `<button class="btn block" data-bersih="${esc(B)}" style="margin-bottom:8px">Pembersihan area ${esc(B)}</button>` : ''}
      <button class="btn block" data-a="close">Tutup</button>`, (sh) => sh.addEventListener('click', (e) => { const b = e.target.closest('[data-bersih]'); if (b) { closeSheet(); setTimeout(() => pembersihan(t, B), 50); return; }
      const kd = e.target.closest('[data-ked]'); if (kd) { closeSheet(); setTimeout(() => Prod.kedDetail(kd.dataset.ked), 50); } }));   // 3.25: rincian tier dari Stok
  }

  /** 3.17.3: ringkasan periode satu pembersihan. Data tersimpan dipakai bila ada; pembersihan lama dihitung ulang dari laporan. */
  function totBersih(t, B, p) {
    const d10 = (v) => String(v || '').slice(0, 10);
    const sx = (v) => (v >= 0 ? 'Excess ' : 'Losses ') + fmt.num(Math.abs(v));
    let n, b, h, a, z;
    if (String(p.TotalBahan ?? '') !== '') { n = toNum(p.JumlahLaporan); b = toNum(p.TotalBahan); h = toNum(p.TotalHasil); a = d10(p.Dari); z = d10(p.Sampai); }
    else { const r = Data.sejakBersih(t, B, d10(p.Tanggal)); n = r.n; b = r.b; h = r.h; a = r.awal; z = r.akhir; }
    return `${Data.periodeTeks(a, z)} · ${n} laporan · Bahan ${fmt.num(b)} · Hasil ${fmt.num(h)} · ${sx(h - b)}`;
  }

  /** 3.17: pembersihan area satu kadar (Master). Mini opname: sisa fisik dibanding stok aplikasi, saldo excess kembali 0. */
  function pembersihan(t, B) {
    const s = Data.stokBahan(t).find((x) => x.bahan === B) || { saldo: 0, jbMasuk: 0, jbKeluar: 0 };
    const r = Data.sejakBersih(t, B), stok = Math.round(s.saldo * 1000) / 1000, jb = s.jbMasuk - s.jbKeluar;
    const tanda = (v) => (v >= 0 ? 'Excess ' : 'Losses ') + fmt.kg(Math.abs(v));
    openSheet(`<h3>Pembersihan area · ${esc(B)}</h3>
      <p class="small muted">Lakukan saat kadar ini selesai dikerjakan dan area sudah dibersihkan. Hasilnya dicatat permanen dan saldo excess ${esc(B)} kembali 0.</p>
      <div class="row3 small" style="margin:8px 0"><div><div class="muted">Stok aplikasi</div><b class="num">${fmt.kg(stok)}</b><div class="muted">${jb} JB sisa</div></div>
        <div><div class="muted">Excess sejak ${r.last ? fmt.date(r.last) : 'awal tahun'}</div><b class="num">${fmt.kg(r.ex)}</b></div>
        <div><div class="muted">Losses sejak ${r.last ? fmt.date(r.last) : 'awal tahun'}</div><b class="num">${fmt.kg(r.ls)}</b></div></div>
      <p class="small" style="margin:4px 0 8px"><b>${esc(Data.periodeTeks(r.awal, r.akhir))} · ${r.n} laporan · Bahan ${fmt.num(r.b)} · Hasil ${fmt.num(r.h)} · ${r.h - r.b >= 0 ? 'Excess' : 'Losses'} ${fmt.num(Math.abs(r.h - r.b))}</b></p>
      ${r.saldo > 0.5 ? `<p class="small">Saldo excess saat ini <b>${fmt.kg(r.saldo)}</b> (sejak ${fmt.date(r.sejak)}).</p>` : ''}
      <div class="field"><label>Tanggal pembersihan</label><input class="input" type="date" id="pbTgl" value="${todayISO()}"></div>
      <div class="field"><label>Sisa fisik di area (kg)</label><input class="input" type="number" inputmode="decimal" id="pbFisik" placeholder="0 jika area sudah kosong"></div>
      ${jb > 0 ? `<label style="display:flex;gap:8px;align-items:center;margin-bottom:14px"><input type="checkbox" id="pbTutup" checked> Tutup ${jb} JB yang masih tercatat sisa (dianggap sudah habis)</label>` : ''}
      <div class="field"><label>Keterangan</label><input class="input" id="pbKet" placeholder="wajib bila sisa fisik berbeda"></div>
      <div class="card" id="pbHasil" style="margin-top:10px;padding:10px"></div>
      <button class="btn primary block" id="pbOk" style="margin-top:10px">Simpan pembersihan</button>
      <button class="btn block" style="margin-top:8px" onclick="closeSheet()">Batal</button>`, (sh) => {
      const hitung = () => {
        const v = sh.querySelector('#pbFisik').value, f = toNum(v), sel = f - stok, bersih = r.ex - r.ls + sel;
        sh.querySelector('#pbHasil').innerHTML = v === '' ? '<span class="small muted">Isi sisa fisik untuk melihat hasilnya.</span>'
          : `<div class="small">Selisih fisik − aplikasi: <b>${sel >= 0 ? '+' : '−'}${fmt.kg(Math.abs(sel))}</b>${sel > 0.5 ? ' (temuan, menambah stok)' : sel < -0.5 ? ' (tidak ada di area)' : ''}</div>
             <div style="margin-top:4px">Hasil bersih ${esc(B)}: <b>${tanda(bersih)}</b></div>`;
      };
      sh.querySelector('#pbFisik').addEventListener('input', hitung); hitung();
      sh.querySelector('#pbOk').onclick = async () => {
        const v = sh.querySelector('#pbFisik').value, ket = sh.querySelector('#pbKet').value.trim(), tgl = sh.querySelector('#pbTgl').value;
        if (v === '' || toNum(v) < 0) return toast('Isi sisa fisik (0 jika area sudah kosong)', 'bad');
        if (Math.abs(toNum(v) - stok) >= 0.5 && !ket) return toast('Keterangan wajib bila sisa fisik berbeda dengan stok aplikasi', 'bad');
        if (!tgl) return toast('Isi tanggal pembersihan', 'bad');
        const tutup = !!sh.querySelector('#pbTutup')?.checked;
        await Sync.enqueue('pembersihan', { Tanggal: tgl, Bahan: B, SisaFisik: toNum(v), TutupTier: tutup, Keterangan: ket, StokAplikasi: stok,
          ExcessSejak: Math.round(r.ex * 1000) / 1000, LossesSejak: Math.round(r.ls * 1000) / 1000, SaldoExcess: Math.round(r.saldo * 1000) / 1000, Sejak: r.dari,
          TotalBahan: Math.round(r.b * 1000) / 1000, TotalHasil: Math.round(r.h * 1000) / 1000, JumlahLaporan: r.n, Dari: r.awal, Sampai: r.akhir }, `Pembersihan area ${B}`);
        closeSheet(); toast('Pembersihan area disimpan', 'ok'); App.refreshView();
      };
    });
  }

  return { dashboard, stok };
})();
