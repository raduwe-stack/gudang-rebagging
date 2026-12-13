/* ============================================================
   FILE: dash.js — Halaman Dashboard (filter) & Stok
   ------------------------------------------------------------
   Pencapaian vs target hanya tampil untuk MASTER (bagian dari KPI).
   ============================================================ */
const Dash = (() => {
  const TABLES = ['laporan', 'tim', 'blok', 'kehadiran', 'kedatangan', 'tier', 'tierDiambil', 'batchDiambil', 'rebaggingLog', 'produksi'];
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
    const f = (await DB.kv('dashFilter')) || { preset: 'bulan', produk: '', tim: '' };
    if (f.preset !== 'custom') { const p = preset(f.preset); f.dari = p[0]; f.sampai = p[1]; }
    return f;
  }

  // ================================================================ DASHBOARD
  async function dashboard(el, ctx) {
    const isMaster = ctx.user.peran === 'MASTER';
    if (isMaster) await Kpi.loadTargets();
    const t = await DB.tables(TABLES);
    const f = await getFilter();
    const { rows: all, cutover } = Data.rebagRows(t);
    const hd = Data.hadir(t);
    const rows = Data.filterRows(all, f);
    const S = Data.sum(rows);
    const T = isMaster ? Data.target(all, rows, hd, f) : null;
    const produkList = [...new Set(all.map((r) => r.Produk))].filter(Boolean).sort();
    const timList = [...new Set(all.map((r) => r.NamaTim))].filter((x) => x && x !== '-').sort();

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
    const lossCls = S.pct > 0.001 ? 'bad' : 'good';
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
          <button class="btn sm" data-act="csv" title="Unduh data terfilter (CSV)">${icon('list')} CSV</button>
        </div>
      </div>
      ${!rows.length && !kedIn.length ? `<div class="card">${emptyState('chart', 'Tidak ada data pada filter ini', 'Coba ubah periode atau pilih "Semua produk".')}</div>` : `
      <div class="stats">
        <div class="stat"><div class="lbl">Hasil rebagging</div><div class="val">${fmt.ton(S.h)}</div><div class="sub">${fmt.kg(S.h)}</div></div>
        <div class="stat"><div class="lbl">Total bahan</div><div class="val">${fmt.ton(S.b)}</div><div class="sub">${S.n} catatan</div></div>
        <div class="stat ${lossCls}"><div class="lbl">Losses</div><div class="val">${fmt.pct(S.pct, 3)}</div><div class="sub">${fmt.kg(S.loss)} · batas 0,1%</div></div>
        ${isMaster ? `<div class="stat ${pctAch === null ? '' : pctAch >= 1 ? 'good' : 'warn'}"><div class="lbl">Pencapaian target</div><div class="val">${pctAch === null ? '–' : fmt.pct(pctAch, 1)}</div><div class="sub">${T.target ? fmt.ton(T.hasil) + ' dari target ' + fmt.ton(T.target) : 'belum ada data kehadiran'}</div></div>` : ''}
        <div class="stat"><div class="lbl">Bahan masuk</div><div class="val">${fmt.ton(masuk)}</div><div class="sub">${kedIn.length} truk</div></div>
      </div>
      <div class="grid two">
        <div class="card"><h3>Hasil rebagging ${daily ? 'per hari' : 'per bulan'}${isMaster ? ' vs target' : ''}</h3>
          ${series.length ? Charts.bars(series, { showTarget: isMaster }) : emptyState('chart', 'Belum ada hasil', '')}
          ${isMaster ? '<div class="legend"><span><i class="lg-bar"></i>Hasil</span><span><i class="lg-line"></i>Target (orang hadir × target/orang/hari)</span></div>' : ''}</div>
        <div class="card"><h3>Tren losses</h3>${series.length ? Charts.line(series.map((s) => ({ label: s.label, value: s.pct })), { limit: 0.001, limitLabel: 'batas 0,1%' }) : emptyState('chart', 'Belum ada data', '')}</div>
      </div>
      <div class="grid two" style="margin-top:12px">
        <div class="card"><h3>Hasil per produk</h3>${byProd.length ? Charts.hbars(byProd.slice(0, 10).map((p) => ({ label: p.produk, value: p.h, sub: `losses ${fmt.pct(p.pct, 3)}` })), { unit: 'ton' }) : emptyState('box', 'Belum ada data', '')}</div>
        <div class="card"><h3>Per tim</h3>${byTim.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Tim</th><th class="n">Bahan</th><th class="n">Hasil</th><th class="n">Losses</th></tr></thead><tbody>
          ${byTim.map((x) => `<tr><td><b>${esc(x.tim)}</b></td><td class="n">${fmt.num(x.b)}</td><td class="n">${fmt.num(x.h)}</td><td class="n"><span class="badge ${x.pct > 0.001 ? 'bad' : 'ok'}">${fmt.pct(x.pct, 3)}</span></td></tr>`).join('')}
          </tbody></table></div>` : emptyState('users', 'Belum ada data per tim', 'Data per tim tersedia sejak memakai laporan harian.')}</div>
      </div>
      <div class="card" style="margin-top:12px"><h3>Rekap per produk</h3><div class="table-wrap"><table class="tbl"><thead><tr><th>Produk</th><th class="n">Bahan (kg)</th><th class="n">Hasil (kg)</th><th class="n">Losses (kg)</th><th class="n">Losses</th></tr></thead><tbody>
        ${byProd.map((p) => `<tr><td>${esc(p.produk)}</td><td class="n">${fmt.num(p.b)}</td><td class="n">${fmt.num(p.h)}</td><td class="n">${fmt.num(p.loss)}</td><td class="n"><span class="badge ${p.pct > 0.001 ? 'bad' : 'ok'}">${fmt.pct(p.pct, 3)}</span></td></tr>`).join('')}
        <tr class="tot"><td><b>Total</b></td><td class="n"><b>${fmt.num(S.b)}</b></td><td class="n"><b>${fmt.num(S.h)}</b></td><td class="n"><b>${fmt.num(S.loss)}</b></td><td class="n"><b>${fmt.pct(S.pct, 3)}</b></td></tr>
      </tbody></table></div>
      <p class="small muted" style="margin:10px 0 0">Sumber: ${cutover ? `Rebagging_Log sebelum ${fmt.date(cutover)}, laporan harian sejak ${fmt.date(cutover)}` : 'Rebagging_Log'}.</p></div>`}
    </div>`;

    const save = async (patch) => { await DB.kv('dashFilter', { ...f, ...patch }); App.refreshView(); };
    el.onclick = (e) => {
      const p = e.target.closest('[data-preset]');
      if (p) return save(p.dataset.preset === 'custom' ? { preset: 'custom', dari: f.dari, sampai: f.sampai } : { preset: p.dataset.preset });
      if (e.target.closest('[data-act=csv]')) downloadCSV(rows, f);
    };
    el.onchange = (e) => { const k = e.target.dataset.f; if (k) save({ [k]: e.target.value }); };
  }

  function downloadCSV(rows, f) {
    const head = ['Tanggal', 'Produk', 'Tim', 'Bahan (kg)', 'Hasil (kg)', 'Losses (kg)', 'Sumber'];
    const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [head.join(';')].concat(rows.map((r) => [r.Tanggal, q(r.Produk), q(r.NamaTim), r.bahan, r.hasil, r.bahan - r.hasil, r.src].join(';')));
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

    el.innerHTML = `<div class="view">
      <div class="view-head"><h1>Stok</h1><p>Dihitung otomatis dari transaksi · tidak bisa diedit manual</p></div>
      <div class="stats">
        <div class="stat"><div class="lbl">Saldo bahan baku</div><div class="val">${fmt.ton(totB)}</div><div class="sub">${bahan.length} jenis bahan</div></div>
        <div class="stat"><div class="lbl">Produksi menunggu rebagging</div><div class="val">${fmt.ton(totP)}</div><div class="sub">${prod.reduce((s, x) => s + x.sisaBatch, 0)} batch tersisa</div></div>
      </div>
      <div class="seg" style="margin-bottom:12px">
        <button class="${tab === 'bahan' ? 'on' : ''}" data-tab="bahan">Bahan baku</button>
        <button class="${tab === 'produksi' ? 'on' : ''}" data-tab="produksi">Produksi</button>
      </div>
      ${tab === 'bahan' ? `<div class="card">
        ${bahan.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Bahan</th><th class="n">Masuk</th><th class="n">Keluar</th><th class="n">Saldo</th><th class="n">JB sisa</th><th>Datang terakhir</th></tr></thead><tbody>
          ${bahan.map((s) => `<tr><td><b>${esc(s.bahan)}</b><div class="small muted">${s.truk} truk</div></td><td class="n">${fmt.num(s.masuk)}</td><td class="n">${fmt.num(s.keluar)}</td>
            <td class="n"><b>${fmt.num(s.saldo)}</b></td><td class="n">${s.jbMasuk - s.jbKeluar}</td><td>${fmt.date(s.terakhir)}</td></tr>`).join('')}
          </tbody></table></div>` : emptyState('truck', 'Belum ada kedatangan bahan', 'Stok muncul setelah ada input kedatangan.')}
        <p class="small muted" style="margin:10px 0 0">Masuk = berat tier dari Kedatangan. Keluar = tier yang diambil di laporan harian (TierDiambil / kolom Dikerjakan) + blok "Bahan baku" dengan nama sama. Satuan kg.</p>
      </div>` : `<div class="card">
        ${prod.length ? Charts.hbars(prod.slice(0, 12).map((p) => ({ label: p.produk, value: p.saldo, sub: `${p.sisaBatch} dari ${p.batch} batch belum habis` }))) +
          `<div class="table-wrap" style="margin-top:12px"><table class="tbl"><thead><tr><th>Produk</th><th class="n">Produksi (lolos QC)</th><th class="n">Sudah direbagging</th><th class="n">Sisa</th></tr></thead><tbody>
          ${prod.map((s) => `<tr><td>${esc(s.produk)}</td><td class="n">${fmt.num(s.masuk)}</td><td class="n">${fmt.num(s.keluar)}</td><td class="n"><b>${fmt.num(s.saldo)}</b></td></tr>`).join('')}</tbody></table></div>`
          : emptyState('layers', 'Belum ada data produksi', 'Data diambil dari tab Produksi.')}
        <p class="small muted" style="margin:10px 0 0">Produksi = Qtt batch SB dan FG sak sementara yang tidak reject (termasuk menunggu QC). Sudah direbagging = jumlah yang diambil laporan per ID batch, termasuk kolom Rebagging aplikasi A. FG sak baru tidak dihitung karena tidak perlu rebagging. Satuan kg.</p>
      </div>`}
    </div>`;
    el.onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) location.hash = '#/stok?tab=' + b.dataset.tab; };
  }

  return { dashboard, stok };
})();
