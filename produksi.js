/* ============================================================
   FILE: produksi.js — Produksi & QC, Kedatangan & Tier, Histori (tahap 6)
   ------------------------------------------------------------
   - Input produksi, QC, ubah/hapus, tindakan reject: KHUSUS MASTER.
   - Semua peran bisa melihat daftar batch & kedatangan.
   - Semua perubahan lewat antrean offline (Sync.enqueue), jadi tetap bisa
     dipakai tanpa sinyal. Sisa & status batch dihitung, tidak diketik.
   ============================================================ */
const Prod = (() => {
  const T_PROD = ['produksi', 'riwayatQc', 'batchDiambil', 'laporan', 'tim', 'blok'];
  const T_KED = ['kedatangan', 'tier', 'tierDiambil', 'riwayatTier', 'blok', 'tim', 'laporan'];
  const isMaster = () => ((typeof App !== 'undefined' && App.ctx.user) || {}).peran === 'MASTER';
  const pendingItems = async () => (await DB.all('outbox')).filter((x) => x.status === 'menunggu');
  const STATUS_CLS = {
    'Menunggu QC': 'warn', 'Siap rebagging': 'ok', 'Selesai': '', 'Reject': 'bad', 'Rework': 'bad',
    'Reject dialihkan': 'bad', 'FG siap kirim': 'ok', 'Dialihkan ke FG': 'warn', 'Boleh direbagging': 'warn'
  };
  const badge = (s) => `<span class="badge ${STATUS_CLS[s] || ''}">${esc(s)}</span>`;
  const iso30 = () => { const d = new Date(Date.now() - 29 * 864e5); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const SAK = 25;
  let pilihMode = false;   // 3.21.1: mode centang di tab Semua batch

  /** Stiker lapangan per batch dari laporan (BatchDiambil.Kategori). */
  function stikerMap(t) {
    const lap = {}; (t.laporan || []).forEach((l) => { lap[l.IDLaporan] = l; });
    const tim = {}; (t.tim || []).forEach((x) => { tim[x.IDTim] = x; });
    const blok = {}; (t.blok || []).forEach((b) => { blok[b.IDBlok] = b; });
    const m = {};
    (t.batchDiambil || []).forEach((x) => {
      if (!x.IDBatch) return;
      const b = blok[x.IDBlok] || {}, tm = tim[b.IDTim] || {}, l = lap[tm.IDLaporan] || {};
      (m[x.IDBatch] = m[x.IDBatch] || []).push({ kategori: String(x.Kategori || '').toUpperCase(), qtt: toNum(x.QttDiambil), tanggal: String(l.Tanggal || '').slice(0, 10),
        tim: tm.NamaTim || '', foreman: l.Foreman || '', idLap: tm.IDLaporan || '', lama: x.IDBlok === 'LAMA-A', hitung: String(x.Hitung).toUpperCase() !== 'TIDAK' });
    });
    Object.values(m).forEach((arr) => arr.sort((a, b) => a.tanggal.localeCompare(b.tanggal)));
    return m;
  }
  const lastStiker = (arr) => (arr || []).filter((s) => s.kategori).slice(-1)[0];
  /** Lab pass tetapi stiker M (atau reject tetapi stiker H) → perlu dicek Master. */
  const stikerBeda = (b) => b.stikerDiubah && b.stikerAuto && b.stiker !== b.stikerAuto;   // 3.26: stiker batch diubah dan berbeda dengan hasil QC lab

  // ================================================================ HALAMAN PRODUKSI & QC
  async function page(el, ctx) {
    const tab = ctx.query.tab || (isMaster() ? 'qc' : 'batch');
    const t = await DB.tables(T_PROD);
    const pend = await pendingItems();
    const all = Data.batches(t, pend);
    const stk = stikerMap(t);
    const tdk = tindakanMap(t, pend);
    const f = Object.assign({ dari: iso30(), sampai: todayISO(), q: '', status: '', jenis: '', stiker: '' }, (await DB.kv('prodFilter')) || {});
    // "Sampai" mengikuti hari ini; tanggal yang dipilih sendiri hanya berlaku di hari itu (agar batch baru, mis. Januari 2027, tidak tersembunyi)
    if (f.sampaiPada !== todayISO()) { f.sampai = todayISO(); delete f.sampaiPada; }
    const SIAP = f.status === 'Siap rebagging';   // status Siap rebagging: semua sisa dari tanggal berapa pun
    const menunggu = all.filter((b) => b.status === 'Menunggu QC').sort((a, b) => a.tanggal.localeCompare(b.tanggal));
    const reject = all.filter((b) => b.qc === 'REJECT' && b.asal !== 'DIALIHKAN').sort((a, b) => b.tanggal.localeCompare(a.tanggal));
    const siap = all.filter((b) => b.bisaRebag);
    const q = prodKey(f.q);
    const list = all.filter((b) => (SIAP || (b.tanggal >= f.dari && b.tanggal <= f.sampai)) && (!q || b.produk.includes(q) || b.id.toUpperCase() === q) &&
      (!f.status || b.status === f.status) && (!f.jenis || b.jenis === f.jenis) &&
      (!f.stiker || (f.stiker === 'BEDA' ? stikerBeda(b) : b.stiker === f.stiker)))
      .sort((a, b) => b.tanggal.localeCompare(a.tanggal) || a.sl.localeCompare(b.sl));

    const row = (b, check, cls = 'qc-cb') => { const s = b.stiker ? { kategori: b.stiker } : null;
      const td = tdk[b.id] && (tdk[b.id].pending || b.tindakan || b.perluRebag) ? tdk[b.id] : null;   // 3.20.1: tindakan yang sudah dibatalkan (koreksi QC) tidak ditampilkan
      return `<div class="item" data-batch="${esc(b.id)}" style="cursor:pointer">
        ${check ? `<input type="checkbox" class="${cls}" value="${esc(b.id)}" style="width:20px;height:20px" onclick="event.stopPropagation()">` : `<div class="ic">${icon('layers')}</div>`}
        <div class="body"><div class="t">${esc(b.produk)} · ${fmt.num(b.qtt)} kg</div>
          <div class="s">${fmt.date(b.tanggal)} · ${esc(b.sl)} · ${esc(b.jenisLabel)}${b.tanda ? ' · ' + esc(b.tanda) : ''}${b.status === 'Siap rebagging' || b.status === 'Boleh direbagging' || b.ambil ? ' · sisa ' + fmt.num(b.sisa) : ''}${b.qc === 'REJECT' && b.rwk + b.sel > 0.001 && b.sisaRj > 0.5 ? ' · sisa reject <b>' + fmt.num(b.sisaRj) + '</b>' : ''}
          ${s ? ` · stiker <b>${esc(s.kategori)}</b>` : ''}${stikerBeda(b) ? ' <span class="badge warn">cek stiker</span>' : ''}${b.pending ? ' · <i>antrean</i>' : ''}</div>
          ${td ? `<div class="s"><b>${esc(b.rwk + b.sel > 0.001 && /^Rework|^Selisih|^Edit/.test(td.lbl) ? rwkTeks(b) : td.lbl)}</b>${td.ket ? ' · ' + esc(td.ket) : ''}${td.tgl ? ' · ' + fmt.date(td.tgl) : ''}${td.pending ? ' · <i>antrean</i>' : ''}</div>` : ''}</div>
        <div class="r">${badge(b.status)}</div></div>`; };
    const rjBelum = reject.filter((b) => b.status === 'Reject' && !(tdk[b.id] && tdk[b.id].pending)), rjSudah = reject.filter((b) => !rjBelum.includes(b));

    el.innerHTML = `<div class="view">
      <div class="view-head pq-head"><div><h1>Produksi & QC</h1><p>Batch hasil produksi · sisa & status dihitung otomatis</p></div>
        ${isMaster() ? `<a class="btn primary sm hp-only" href="#/input/produksi">${icon('plus')} Input</a>` : ''}</div>
      <div class="pq-ring hp-only">
        <button class="${menunggu.length ? 'warn' : ''}" data-ring="qc"><b>Menunggu ${menunggu.length}</b></button>
        <button class="ok" data-ring="siap"><b>Siap ${siap.length}</b> · ${fmt.ton(siap.reduce((s, b) => s + b.sisa, 0))}</button>
        <button class="${reject.filter((b) => b.status === 'Reject').length ? 'bad' : ''}" data-ring="reject"><b>Reject ${reject.filter((b) => b.status === 'Reject').length}</b></button>
      </div>
      <div class="stats hp-hide">
        <div class="stat ${menunggu.length ? 'warn' : ''}"><div class="lbl">Menunggu QC</div><div class="val">${menunggu.length}</div><div class="sub">${fmt.ton(menunggu.reduce((s, b) => s + b.qtt, 0))}</div></div>
        <div class="stat"><div class="lbl">Siap rebagging</div><div class="val">${siap.length}</div><div class="sub">${fmt.ton(siap.reduce((s, b) => s + b.sisa, 0))}</div></div>
        <div class="stat ${reject.filter((b) => b.status === 'Reject').length ? 'bad' : ''}"><div class="lbl">Reject belum ditindak</div><div class="val">${reject.filter((b) => b.status === 'Reject').length}</div><div class="sub">${reject.length} reject total</div></div>
      </div>
      ${isMaster() ? `<div class="hp-hide" style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap"><a class="btn primary" href="#/input/produksi">${icon('plus')} Input produksi</a></div>` : ''}
      <div class="seg" style="margin-bottom:12px">
        ${isMaster() ? `<button class="${tab === 'qc' ? 'on' : ''}" data-tab="qc">Menunggu QC (${menunggu.length})</button>` : ''}
        <button class="${tab === 'batch' ? 'on' : ''}" data-tab="batch">Semua batch</button>
        <button class="${tab === 'reject' ? 'on' : ''}" data-tab="reject">Reject (${reject.length})</button>
      </div>
      ${tab === 'qc' && isMaster() ? `<div class="card">
        ${menunggu.length ? `<div class="row2" style="align-items:end">
            <div class="field"><label>Tanggal QC</label><input class="input" type="date" id="qcTgl" value="${todayISO()}" max="${todayISO()}"></div>
            <div class="field"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="qcAll" style="width:18px;height:18px"> Pilih semua</label></div></div>
          <div class="list">${menunggu.map((b) => row(b, true)).join('')}</div>
          <div class="row2" style="margin-top:12px"><button class="btn danger" data-act="qc" data-h="REJECT">${icon('x')} Reject</button><button class="btn primary" data-act="qc" data-h="PASS">${icon('check')} Pass</button></div>`
          : emptyState('check', 'Tidak ada batch menunggu QC', 'Batch baru muncul di sini setelah input produksi.')}
      </div>` : tab === 'reject' ? `<div class="card">
        <h3 style="margin:0 0 8px">Belum ditindak (${rjBelum.length})</h3>
        ${rjBelum.length ? `${isMaster() ? `<div class="field"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="rjAll" style="width:18px;height:18px"> Pilih semua</label></div>` : ''}
          <div class="list">${rjBelum.map((b) => row(b, isMaster())).join('')}</div>
          ${isMaster() ? `<div class="row2" style="margin-top:12px"><button class="btn" data-act="rjmassal" data-p="UJI_ULANG_LOLOS">${icon('check')} Uji ulang lolos</button><button class="btn primary" data-act="rjmassal" data-p="REWORK">${icon('alert')} Rework</button></div>
          <button class="btn block" data-act="rjmassal" data-p="DIALIHKAN" style="margin-top:8px">${icon('layers')} Dialihkan ke FG</button>
          <p class="small muted" style="margin:8px 0 0">Centang batch lalu pilih tindakan. Rework diisi per kg: batch terlama terambil lebih dulu, pembagiannya bisa diubah. Dialihkan: seluruh sisa reject tiap batch.</p>` : ''}`
          : '<p class="small muted">Semua batch reject sudah ditindak.</p>'}
        ${rjSudah.length ? `<details style="margin-top:14px"><summary><b>Sudah ditindak (${rjSudah.length})</b></summary>${isMaster() ? `<div class="field" style="margin-top:8px"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="sdAll" style="width:18px;height:18px"> Pilih semua</label></div>` : ''}<div class="list" style="margin-top:8px">${rjSudah.map((b) => row(b, isMaster(), 'sd-cb')).join('')}</div>${isMaster() ? `<button class="btn danger block" data-act="sdbatal" style="margin-top:10px">${icon('x')} Batalkan tindakan</button>` : ''}</details>` : ''}
        <p class="small muted" style="margin:10px 0 0">Ketuk batch untuk melihat rincian. Baris reject tidak dihapus.</p>
      </div>` : `<div class="card">
        ${SIAP ? '<p class="small muted" style="margin:0 0 8px">Siap rebagging: semua sisa, tanpa batas tanggal.</p>' : `<div class="row2">
          <div class="field"><label>Dari</label><input class="input" type="date" data-f="dari" value="${esc(f.dari)}"></div>
          <div class="field"><label>Sampai</label><input class="input" type="date" data-f="sampai" value="${esc(f.sampai)}"></div>
        </div>`}
        <div class="field"><label>Cari produk atau ID batch</label><input class="input" data-f="q" value="${esc(f.q)}" placeholder="mis. ZNCU 10/15"></div>
        <div class="row3">
          <div class="field"><label>Status</label><select class="input" data-f="status"><option value="">Semua</option>${Object.keys(STATUS_CLS).map((s) => `<option ${f.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
          <div class="field"><label>Jenis hasil</label><select class="input" data-f="jenis"><option value="">Semua</option>${Object.entries(Data.JENIS).map(([k, v]) => `<option value="${k}" ${f.jenis === k ? 'selected' : ''}>${esc(v.short)}</option>`).join('')}</select></div>
          <div class="field"><label>Stiker lapangan</label><select class="input" data-f="stiker"><option value="">Semua</option>${['SBH', 'SBM', 'FGH', 'FGM'].map((s) => `<option ${f.stiker === s ? 'selected' : ''}>${s}</option>`).join('')}<option value="BEDA" ${f.stiker === 'BEDA' ? 'selected' : ''}>Beda dengan QC lab</option></select></div>
        </div>
        <div class="lekat" style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin:4px 0 10px"><span class="small muted">${SIAP ? 'Siap rebagging · ' : f.status ? esc(f.status) + ' · ' : ''}${list.length} batch · ${SIAP ? 'sisa ' + fmt.ton(list.reduce((s, b) => s + b.sisa, 0)) : fmt.ton(list.reduce((s, b) => s + b.qtt, 0))}</span>
          ${isMaster() && list.length ? `<button class="btn sm ${pilihMode ? 'primary' : ''}" data-act="pilih">${pilihMode ? 'Selesai memilih' : 'Pilih'}</button>` : ''}</div>
        ${pilihMode && isMaster() && list.length ? `<div class="field"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="sbAll" style="width:18px;height:18px"> Pilih semua (${Math.min(list.length, 300)})</label></div>` : ''}
        ${list.length ? `<div class="list">${list.slice(0, 300).map((b) => row(b, pilihMode && isMaster(), 'sb-cb')).join('')}</div>` : emptyState('search', 'Tidak ada batch', 'Ubah filter tanggal atau pencarian.')}
        ${pilihMode && isMaster() && list.length ? `<div class="card" style="position:sticky;bottom:72px;z-index:5;padding:10px;margin-top:10px"><div class="small muted" id="sbN" style="margin-bottom:6px">0 dipilih</div>
          <div class="row2"><button class="btn" data-act="sbmassal" data-p="qc">${icon('check')} Ubah status QC</button><button class="btn danger" data-act="sbmassal" data-p="hapus">${icon('trash')} Hapus</button></div>
          <div class="row2" style="margin-top:8px"><button class="btn" data-act="sbmassal" data-p="perlu">${icon('alert')} Perlu rebagging</button><button class="btn" data-act="sbmassal" data-p="perlubatal">${icon('x')} Batal perlu rebag</button></div></div>` : ''}
      </div>`}
    </div>`;

    el.onchange = el.oninput = async (e) => {
      const k = e.target.dataset.f;
      if (k) { f[k] = e.target.value; if (k === 'sampai') f.sampaiPada = todayISO(); await DB.kv('prodFilter', f); if (e.type === 'change') App.refreshView({ tetapGulir: true }); return; }
      if (e.target.id === 'qcAll' || e.target.id === 'rjAll') $$('.qc-cb', el).forEach((c) => { c.checked = e.target.checked; });
      if (e.target.id === 'sdAll') $$('.sd-cb', el).forEach((c) => { c.checked = e.target.checked; });
      if (e.target.id === 'sbAll') $$('.sb-cb', el).forEach((c) => { c.checked = e.target.checked; });
      const n = $('#sbN', el); if (n) n.textContent = `${$$('.sb-cb:checked', el).length} dipilih`;
    };
    el.onclick = async (e) => {
      const tb = e.target.closest('[data-tab]'); if (tb) { location.hash = '#/produksi?tab=' + tb.dataset.tab; return; }
      const rg = e.target.closest('[data-ring]');
      if (rg) {   // ringkasan 1 baris (HP): buka daftarnya
        const r = rg.dataset.ring;
        if (r === 'reject') { location.hash = '#/produksi?tab=reject'; return; }
        if (r === 'qc' && isMaster()) { location.hash = '#/produksi?tab=qc'; return; }
        f.status = r === 'qc' ? 'Menunggu QC' : 'Siap rebagging'; await DB.kv('prodFilter', f);
        if (tab === 'batch') App.refreshView({ tetapGulir: true }); else location.hash = '#/produksi?tab=batch';
        return;
      }
      const qb = e.target.closest('[data-act=qc]');
      if (qb) {
        const ids = $$('.qc-cb:checked', el).map((c) => c.value);
        if (!ids.length) return toast('Centang batch yang akan di-QC', 'bad');
        if (ids.some((id) => id.startsWith('antrean:'))) return toast('Ada batch yang belum terkirim. Tunggu sampai terkirim lalu QC.', 'bad');
        const h = qb.dataset.h, tgl = $('#qcTgl', el).value;
        if (!(await confirmSheet(`${h === 'PASS' ? 'Pass' : 'Reject'} ${ids.length} batch?`, `Tanggal QC ${fmt.date(tgl)}.`, h === 'PASS' ? 'Pass' : 'Reject', h === 'REJECT'))) return;
        await Sync.enqueue('qc', { Tanggal: tgl, items: ids.map((id) => ({ IDBatch: id, Hasil: h })) }, `QC ${h} · ${ids.length} batch · ${fmt.date(tgl)}`);
        toast('Hasil QC disimpan', 'ok'); App.refreshView(); return;
      }
      if (e.target.closest('[data-act=pilih]')) { pilihMode = !pilihMode; App.refreshView(); return; }
      const sdb = e.target.closest('[data-act=sdbatal]');
      if (sdb) { const ids = $$('.sd-cb:checked', el).map((c) => c.value); if (!ids.length) return toast('Centang batch yang tindakannya dibatalkan', 'bad');
        return batalMassal(rjSudah.filter((b) => ids.includes(b.id))); }
      const sbm = e.target.closest('[data-act=sbmassal]');
      if (sbm) { const ids = $$('.sb-cb:checked', el).map((c) => c.value); if (!ids.length) return toast('Centang batch dulu', 'bad');
        const bs = list.filter((b) => ids.includes(b.id)), p = sbm.dataset.p;
        return p === 'qc' ? qcMassal(bs) : p === 'hapus' ? hapusMassal(bs) : perluMassal(bs, p === 'perlu'); }
      const rm = e.target.closest('[data-act=rjmassal]');
      if (rm) {
        const ids = $$('.qc-cb:checked', el).map((c) => c.value);
        if (!ids.length) return toast('Centang batch reject yang akan ditindak', 'bad');
        if (ids.some((id) => id.startsWith('antrean:'))) return toast('Ada batch yang belum terkirim. Tunggu sampai terkirim.', 'bad');
        const bs = reject.filter((b) => ids.includes(b.id));
        return rm.dataset.p === 'REWORK' ? reworkSheet(bs) : rm.dataset.p === 'DIALIHKAN' ? dialihkanMassal(bs) : tindakanMassal(bs, rm.dataset.p);
      }
      const it = e.target.closest('[data-batch]');
      if (it) detail(it.dataset.batch);
    };
  }

  /** 3.20: tindakan terakhir per batch (Riwayat QC jenis TINDAKAN + antrean kirim) → { lbl, ket, tgl, pending } */
  function tindakanMap(t, pend) {
    const LBL = { REWORK: 'Rework', SELISIH: 'Selisih', DIALIHKAN: 'Dialihkan ke FG', 'UJI ULANG LOLOS': 'Uji ulang lolos', UJI_ULANG_LOLOS: 'Uji ulang lolos', 'PERLU REBAGGING': 'Perlu rebagging', 'BOLEH REBAGGING': 'Boleh direbagging' };
    const m = {};
    (t.riwayatQc || []).filter((r) => String(r.Jenis).toUpperCase() === 'TINDAKAN')
      .sort((a, c) => String(a.Waktu || a.Tanggal).localeCompare(String(c.Waktu || c.Tanggal)))
      .forEach((r) => { const h = String(r.Hasil || '').toUpperCase();
        if (h === 'BATAL TINDAKAN' || h === 'BATAL PERLU REBAGGING' || h === 'BATAL BOLEH REBAGGING') { delete m[r.IDBatch]; return; }
        if (h === 'HASIL REWORK' && m[r.IDBatch]) return;   // tetap tampilkan keterangan rework
        m[r.IDBatch] = { lbl: LBL[h] || r.Hasil, ket: r.Keterangan || '', tgl: String(r.Tanggal || '').slice(0, 10) }; });
    (pend || []).filter((x) => x.type === 'tindakan_reject').forEach((x) => { const d = x.data || x.payload || {};
      if (d.IDBatch) m[d.IDBatch] = { lbl: LBL[d.Tindakan] || d.Tindakan, ket: d.Keterangan || '', tgl: d.Tanggal || '', pending: true }; });
    (pend || []).forEach((x) => { const d = x.data || x.payload || {};
      if (x.type === 'rework' || x.type === 'rework_edit') (d.alokasi || []).forEach((a) => { m[a.IDBatch] = { lbl: x.type === 'rework' ? 'Rework' : 'Edit pembagian', ket: d.Keterangan || '', tgl: d.Tanggal || '', pending: true }; });
      if (x.type === 'tindakan_batal') m[d.IDBatch] = { lbl: 'Batalkan tindakan', ket: d.Keterangan || '', tgl: '', pending: true };
      if (x.type === 'perlu_rebag') m[d.IDBatch] = { lbl: d.Aktif ? 'Perlu rebagging' : 'Batal perlu rebagging', ket: d.Keterangan || '', tgl: '', pending: true };
      if (x.type === 'izin_rebag') m[d.IDBatch] = { lbl: 'Boleh direbagging', ket: d.Keterangan || '', tgl: '', pending: true };
      if (x.type === 'izin_rebag_batal') m[d.IDBatch] = { lbl: 'Batal boleh direbagging', ket: d.Keterangan || '', tgl: '', pending: true }; });
    return m;
  }

  /** 3.20: Rework / Uji ulang lolos untuk beberapa batch sekaligus (satu item antrean per batch). */
  function tindakanMassal(bs, pilih) {
    const lbl = { UJI_ULANG_LOLOS: 'Uji ulang lolos', REWORK: 'Rework' }[pilih];
    openSheet(`<h3>${lbl} · ${bs.length} batch</h3>
      <div class="list" style="max-height:28vh;overflow:auto;margin-bottom:10px">${bs.map((b) => `<div class="item"><div class="body"><div class="t">${esc(b.produk)} · ${fmt.num(b.qtt)} kg</div><div class="s">${fmt.date(b.tanggal)} · ${esc(b.sl)}</div></div></div>`).join('')}</div>
      <div class="field"><label>Tanggal</label><input class="input" type="date" id="tmTgl" value="${todayISO()}" max="${todayISO()}"></div>
      <div class="field"><label>Keterangan (opsional, berlaku untuk semua)</label><textarea class="input" id="tmKet" placeholder="${pilih === 'REWORK' ? 'mis. Redryer' : 'mis. hasil resampling lab'}"></textarea></div>
      <div class="row2"><button class="btn" id="tmX">Batal</button><button class="btn primary" id="tmOk">${icon('check')} Simpan ${bs.length} batch</button></div>`, (sh) => {
      $('#tmX', sh).onclick = () => closeSheet();
      $('#tmOk', sh).onclick = async () => {
        const tgl = $('#tmTgl', sh).value, ket = $('#tmKet', sh).value.trim();
        if (!tgl) return toast('Isi tanggal', 'bad');
        for (const b of bs) await Sync.enqueue('tindakan_reject', { IDBatch: b.id, Tindakan: pilih, Tanggal: tgl, Keterangan: ket }, `${lbl} · ${b.produk} ${fmt.date(b.tanggal)} ${b.sl}`);
        closeSheet(); toast(`${lbl} disimpan · ${bs.length} batch`, 'ok'); App.refreshView();
      };
    });
  }

  // ================================================================ 3.21.1: TINDAKAN MASSAL
  /** Sheet konfirmasi massal: daftar batch yang ikut + yang dilewati (dengan alasan). */
  function daftarMassal(ikut, lewat) {
    return `<div class="list" style="max-height:26vh;overflow:auto;margin-bottom:8px">${ikut.map((b) => `<div class="item"><div class="body"><div class="t">${esc(b.produk)} · ${fmt.num(b.qtt)} kg</div><div class="s">${fmt.date(b.tanggal)} · ${esc(b.sl)} · ${esc(b.status)}</div></div></div>`).join('')}</div>
      ${lewat.length ? `<p class="small" style="color:var(--warn)">${lewat.length} dilewati: ${lewat.map(([b, why]) => `${esc(b.produk)} ${fmt.date(b.tanggal)} ${esc(b.sl)} (${esc(why)})`).join('; ')}</p>` : ''}`;
  }
  const pisah = (bs, cek) => { const ikut = [], lewat = []; bs.forEach((b) => { const why = b.pending ? 'masih di antrean' : cek(b); if (why) lewat.push([b, why]); else ikut.push(b); }); return { ikut, lewat }; };

  function qcMassal(bs) {
    const L = { BATAL: 'Menunggu QC', PASS: 'Pass', REJECT: 'Reject' };
    let pilih = 'PASS';
    openSheet(`<h3>Ubah status QC · ${bs.length} batch</h3>
      <div class="seg" id="mqSeg" style="margin-bottom:10px">${['BATAL', 'PASS', 'REJECT'].map((k) => `<button data-q="${k}" class="${k === pilih ? 'on' : ''}">${L[k]}</button>`).join('')}</div>
      <div class="field"><label>Tanggal QC</label><input class="input" type="date" id="mqTgl" value="${todayISO()}" max="${todayISO()}"></div>
      <div id="mqList"></div>
      <div class="field"><label>Alasan <span class="muted">(opsional)</span></label><input class="input" id="mqKet" placeholder="mis. hasil resampling lab"></div>
      <button class="btn primary block" id="mqOk">${icon('check')} Simpan</button>`, (sh) => {
      let grp;
      const hitung = () => {
        const tgl = $('#mqTgl', sh).value;
        grp = pisah(bs, (b) => b.asal === 'DIALIHKAN' || b.tindakan === 'DIALIHKAN' ? 'sudah dialihkan'
          : pilih !== 'PASS' && b.ambil > 0 ? 'sudah diambil laporan'
          : pilih === 'BATAL' && !b.qc ? 'memang menunggu QC'
          : (b.qc || 'BATAL') === pilih && (pilih === 'BATAL' || b.tglQc === tgl) ? 'status sudah sama' : '');
        $('#mqList', sh).innerHTML = daftarMassal(grp.ikut, grp.lewat);
        $('#mqOk', sh).textContent = `Simpan ${grp.ikut.length} batch → ${L[pilih]}`;
      };
      hitung();
      $('#mqSeg', sh).onclick = (e) => { const q = e.target.closest('[data-q]'); if (!q) return; pilih = q.dataset.q; $$('#mqSeg button', sh).forEach((x) => x.classList.toggle('on', x === q)); hitung(); };
      $('#mqTgl', sh).onchange = hitung;
      $('#mqOk', sh).onclick = async () => {
        if (!grp.ikut.length) return toast('Tidak ada batch yang bisa diubah', 'bad');
        const tgl = $('#mqTgl', sh).value || todayISO(), ket = $('#mqKet', sh).value.trim();
        await Sync.enqueue('qc', { Tanggal: tgl, Koreksi: true, items: grp.ikut.map((b) => ({ IDBatch: b.id, Hasil: pilih, Keterangan: ket })) }, `Ubah QC → ${L[pilih]} · ${grp.ikut.length} batch · ${fmt.date(tgl)}`);
        closeSheet(); toast(`Status QC ${grp.ikut.length} batch diubah`, 'ok'); App.refreshView();
      };
    });
  }

  function hapusMassal(bs) {
    const { ikut, lewat } = pisah(bs, (b) => b.ambil > 0 ? 'sudah diambil laporan' : '');
    openSheet(`<h3>Hapus ${ikut.length} batch?</h3>${daftarMassal(ikut, lewat)}
      <p class="small muted">Baris tidak dihapus dari spreadsheet, hanya ditandai Dihapus dan tercatat di Histori.</p>
      <div class="field"><label>Alasan <span class="muted">(opsional)</span></label><input class="input" id="mhAl" placeholder="mis. salah input, dobel"></div>
      <div class="row2"><button class="btn" onclick="closeSheet()">Batal</button><button class="btn primary danger" id="mhOk">Hapus ${ikut.length} batch</button></div>`, (sh) => {
      $('#mhOk', sh).onclick = async () => {
        if (!ikut.length) return toast('Tidak ada batch yang bisa dihapus', 'bad');
        const al = $('#mhAl', sh).value.trim();
        const its = []; for (const b of ikut) its.push(await Sync.enqueue('produksi_hapus', { IDBatch: b.id, Alasan: al }, `Hapus batch ${b.produk} ${fmt.date(b.tanggal)} ${b.sl}`, { tunda: TUNDA_HAPUS }));
        closeSheet(); toastUrungkan(`${ikut.length} batch ditandai dihapus`, its); App.refreshView();
      };
    });
  }

  function perluMassal(bs, aktif) {
    const { ikut, lewat } = pisah(bs, aktif
      ? (b) => b.jenis !== 'FG_BARU' ? 'bukan FG sak baru' : b.qc !== 'PASS' ? 'belum lolos QC' : b.asal === 'DIALIHKAN' ? 'hasil pengalihan' : b.perluRebag ? 'sudah ditandai' : ''
      : (b) => !b.perluRebag ? 'tidak bertanda' : b.ambil > 0 ? 'sudah diambil laporan' : '');
    openSheet(`<h3>${aktif ? 'Perlu rebagging' : 'Batal perlu rebagging'} · ${ikut.length} batch</h3>${daftarMassal(ikut, lewat)}
      <div class="field"><label>Keterangan <span class="muted">(opsional)</span></label><input class="input" id="mpKet" placeholder="${aktif ? 'mis. hasil lab: harus ganti sak' : 'mis. salah tandai'}"></div>
      <div class="row2"><button class="btn" onclick="closeSheet()">Batal</button><button class="btn primary" id="mpOk">${icon('check')} Simpan ${ikut.length} batch</button></div>`, (sh) => {
      $('#mpOk', sh).onclick = async () => {
        if (!ikut.length) return toast('Tidak ada batch yang memenuhi syarat', 'bad');
        const ket = $('#mpKet', sh).value.trim();
        for (const b of ikut) await Sync.enqueue('perlu_rebag', { IDBatch: b.id, Aktif: aktif, Keterangan: ket }, `${aktif ? 'Perlu rebagging' : 'Batal perlu rebagging'} · ${b.produk} ${fmt.date(b.tanggal)} ${b.sl}`);
        closeSheet(); toast('Tersimpan', 'ok'); App.refreshView();
      };
    });
  }

  function batalMassal(bs) {
    const { ikut, lewat } = pisah(bs, (b) => b.tindakan === 'DIALIHKAN' || b.asal === 'DIALIHKAN' ? 'dialihkan: hapus batch pengalihannya' : '');
    openSheet(`<h3>Batalkan tindakan · ${ikut.length} batch</h3>${daftarMassal(ikut, lewat)}
      <p class="small">Batch kembali ke "Belum ditindak". Riwayat lama tetap tercatat dengan tanda "dibatalkan".</p>
      <div class="field"><label>Alasan <span class="muted">(opsional)</span></label><input class="input" id="mbKet" placeholder="mis. salah input"></div>
      <div class="row2"><button class="btn" onclick="closeSheet()">Kembali</button><button class="btn primary danger" id="mbOk">Batalkan ${ikut.length} tindakan</button></div>`, (sh) => {
      $('#mbOk', sh).onclick = async () => {
        if (!ikut.length) return toast('Tidak ada tindakan yang bisa dibatalkan', 'bad');
        const ket = $('#mbKet', sh).value.trim();
        for (const b of ikut) await Sync.enqueue('tindakan_batal', { IDBatch: b.id, Keterangan: ket }, `Batalkan tindakan · ${b.produk} ${fmt.date(b.tanggal)} ${b.sl}`);
        closeSheet(); toast(`${ikut.length} tindakan dibatalkan`, 'ok'); App.refreshView();
      };
    });
  }

  function dialihkanMassal(bs) {
    const { ikut, lewat } = pisah(bs, (b) => !(b.sisaRj > 0.5) ? 'tidak ada sisa reject' : '');
    const tot = ikut.reduce((s, b) => s + b.sisaRj, 0);
    openSheet(`<h3>Dialihkan ke FG · ${ikut.length} batch</h3>${daftarMassal(ikut, lewat)}
      <p class="small muted">Jumlah tiap batch = seluruh sisa reject (total ${fmt.kg(tot)}).</p>
      <div class="field"><label>Tanggal</label><input class="input" type="date" id="mdTgl" value="${todayISO()}" max="${todayISO()}"></div>
      <div class="field"><label>Produk tujuan</label><input class="input" id="mdProd" value="${esc((ikut[0] || {}).produk || '')}"></div>
      <div class="row2"><div class="field"><label>Masuk sebagai</label><select class="input" id="mdJenis"><option value="FG_BARU">FG sak baru</option><option value="FG_SEMENTARA">FG sak sementara</option></select></div>
        <div class="field"><label>Disetujui oleh</label><input class="input" id="mdSetuju" placeholder="nama penyetuju"></div></div>
      <div class="field"><label>Keterangan <span class="muted">(opsional)</span></label><input class="input" id="mdKet"></div>
      <div class="row2"><button class="btn" onclick="closeSheet()">Batal</button><button class="btn primary" id="mdOk">${icon('check')} Simpan ${ikut.length} batch</button></div>`, (sh) => {
      $('#mdOk', sh).onclick = async () => {
        if (!ikut.length) return toast('Tidak ada batch yang bisa dialihkan', 'bad');
        const d0 = { Tindakan: 'DIALIHKAN', Tanggal: $('#mdTgl', sh).value, ProdukTujuan: prodKey($('#mdProd', sh).value), JenisHasil: $('#mdJenis', sh).value, Penyetuju: $('#mdSetuju', sh).value.trim(), Keterangan: $('#mdKet', sh).value.trim() };
        if (!d0.Tanggal || !d0.ProdukTujuan) return toast('Tanggal dan produk tujuan wajib diisi', 'bad');
        if (!d0.Penyetuju) return toast('Nama penyetuju wajib diisi', 'bad');
        for (const b of ikut) await Sync.enqueue('tindakan_reject', { ...d0, IDBatch: b.id, Jumlah: Math.round(b.sisaRj * 100) / 100 }, `Dialihkan · ${b.produk} ${fmt.date(b.tanggal)} ${b.sl}`);
        closeSheet(); toast(`${ikut.length} batch dialihkan`, 'ok'); App.refreshView();
      };
    });
  }

  /** 3.21: "Rework 21.300 kg · selisih 225 kg · sisa reject 0 kg" */
  function rwkTeks(b) {
    return `Rework ${fmt.num(b.rwk)} kg` + (b.sel > 0.001 ? ` · selisih ${fmt.num(b.sel)} kg` : '') + (b.sisaRj > 0.5 ? ` · sisa reject ${fmt.num(b.sisaRj)} kg` : '');
  }

  /** 3.21: Rework per kg. Isi bahan dirework → dibagi FIFO (terlama dulu) ke batch terpilih; kg per batch bisa diubah. */
  function reworkSheet(bs0) {
    const bs = bs0.slice().sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.sl.localeCompare(b.sl));
    const maks = bs.map((b) => Math.max(0, b.sisaRj || 0));
    const total = maks.reduce((s, x) => s + x, 0);
    let alok = maks.slice();
    const fifo = (n) => { let r = n; alok = maks.map((m) => { const k = Math.max(0, Math.min(m, r)); r -= k; return k; }); };
    const r2 = (n) => Math.round(n * 100) / 100;
    openSheet(`<h3>Rework · ${bs.length} batch</h3>
      <p class="small muted" style="margin-top:-6px">Sisa reject terpilih <b>${fmt.kg(total)}</b>. Batch terlama terambil lebih dulu.</p>
      <div class="row2"><div class="field"><label>Tanggal</label><input class="input" type="date" id="rwTgl" value="${todayISO()}" max="${todayISO()}"></div>
        <div class="field"><label>Bahan dirework (kg)</label><input class="input" type="number" inputmode="decimal" id="rwTot" value="${r2(total)}"></div></div>
      <div class="list" id="rwList" style="max-height:34vh;overflow:auto">${bs.map((b, i) => `<div class="item"><div class="body"><div class="t">${esc(b.produk)} · ${fmt.date(b.tanggal)} · ${esc(b.sl)}</div>
        <div class="s">sisa reject ${fmt.num(maks[i])} kg${b.rwk ? ' · sudah rework ' + fmt.num(b.rwk) : ''}</div></div>
        <input class="input sm" type="number" inputmode="decimal" data-i="${i}" value="${r2(alok[i])}" style="width:110px;text-align:right"></div>`).join('')}</div>
      <div class="calc" id="rwSum" style="margin:8px 0"></div>
      <div id="rwSisa" class="card" style="padding:10px;margin-bottom:8px">
        <div class="seg" id="rwSeg"><button data-s="REJECT" class="on">Sisa tetap reject</button><button data-s="SELISIH">Tutup sebagai selisih</button></div>
        <p class="small muted" id="rwSisaTx" style="margin:6px 0 0"></p>
        <div class="field" id="rwKsWrap" hidden style="margin-top:6px"><label>Keterangan selisih <span class="muted">(opsional)</span></label><input class="input" id="rwKs" placeholder="mis. susut redryer"></div></div>
      <div class="field"><label>Keterangan <span class="muted">(opsional)</span></label><textarea class="input" id="rwKet" placeholder="mis. Redryer"></textarea></div>
      <div class="row2"><button class="btn" id="rwX">Batal</button><button class="btn primary" id="rwOk">${icon('check')} Simpan rework</button></div>`, (sh) => {
      let sisaMode = 'REJECT';
      const tampil = (dariTotal) => {
        $$('[data-i]', sh).forEach((inp) => { if (dariTotal) inp.value = r2(alok[+inp.dataset.i]); });
        const dirw = alok.reduce((s, x) => s + x, 0), sisa = total - dirw;
        $('#rwSum', sh).innerHTML = `Dirework <b>${fmt.kg(r2(dirw))}</b> · sisa <b>${fmt.kg(r2(Math.max(0, sisa)))}</b>`;
        $('#rwSisa', sh).hidden = !(sisa > 0.5);
        $('#rwSisaTx', sh).textContent = sisaMode === 'REJECT' ? `${fmt.num(r2(sisa))} kg tetap di "Belum ditindak" dan bisa ditindak nanti.` : `${fmt.num(r2(sisa))} kg ditutup sebagai selisih (losses), batch dianggap selesai.`;
        $('#rwKsWrap', sh).hidden = sisaMode !== 'SELISIH';
      };
      tampil(true);
      $('#rwTot', sh).oninput = (e) => { fifo(Math.min(total, toNum(e.target.value))); tampil(true); };
      $('#rwList', sh).oninput = (e) => { const i = e.target.dataset.i; if (i === undefined) return; alok[+i] = Math.max(0, toNum(e.target.value)); $('#rwTot', sh).value = r2(alok.reduce((s, x) => s + x, 0)); tampil(false); };
      $('#rwSeg', sh).onclick = (e) => { const q = e.target.closest('[data-s]'); if (!q) return; sisaMode = q.dataset.s; $$('#rwSeg button', sh).forEach((x) => x.classList.toggle('on', x === q)); tampil(false); };
      $('#rwX', sh).onclick = () => closeSheet();
      $('#rwOk', sh).onclick = async () => {
        const tgl = $('#rwTgl', sh).value; if (!tgl) return toast('Isi tanggal', 'bad');
        const lebih = bs.findIndex((b, i) => alok[i] > maks[i] + 0.5);
        if (lebih >= 0) return toast(`${bs[lebih].produk} ${fmt.date(bs[lebih].tanggal)} ${bs[lebih].sl}: maksimal ${fmt.num(maks[lebih])} kg`, 'bad');
        const alokasi = bs.map((b, i) => ({ IDBatch: b.id, Jumlah: r2(alok[i]) })).filter((x) => x.Jumlah > 0);
        if (!alokasi.length) return toast('Isi bahan dirework', 'bad');
        const tutup = sisaMode === 'SELISIH' ? bs.map((b, i) => ({ IDBatch: b.id, Jumlah: r2(maks[i] - alok[i]) })).filter((x) => x.Jumlah > 0.001) : [];
        const tot = alokasi.reduce((s, x) => s + x.Jumlah, 0);
        await Sync.enqueue('rework', { Tanggal: tgl, Keterangan: $('#rwKet', sh).value.trim(), alokasi, tutup, KetSelisih: $('#rwKs', sh).value.trim() },
          `Rework ${fmt.kg(tot)} · ${alokasi.length} batch${tutup.length ? ' · selisih ' + fmt.kg(tutup.reduce((s, x) => s + x.Jumlah, 0)) : ''}`);
        closeSheet(); toast('Rework disimpan', 'ok'); App.refreshView();
      };
    });
  }

  /** 3.21: Master mengubah pembagian rework antar batch reject (total tetap). */
  function reworkEdit(b, refs, all) {
    const produk = new Set((b.asal === 'REWORK' && refs.length ? refs : [b]).map((x) => x.produk));
    const bs = all.filter((x) => x.qc === 'REJECT' && produk.has(x.produk) && x.asal !== 'DIALIHKAN' && x.tindakan !== 'DIALIHKAN' && (x.rwk > 0.001 || x.sisaRj > 0.5))
      .sort((a, c) => a.tanggal.localeCompare(c.tanggal) || a.sl.localeCompare(c.sl));
    if (bs.some((x) => x.pending)) return toast('Ada perubahan batch reject yang belum terkirim. Tunggu sampai terkirim.', 'bad');
    const lama = bs.map((x) => x.rwk), totLama = lama.reduce((s, x) => s + x, 0);
    const baru = lama.slice(), r2 = (n) => Math.round(n * 100) / 100;
    openSheet(`<h3>Edit pembagian rework</h3>
      <p class="small muted" style="margin-top:-6px">Total rework tetap <b>${fmt.kg(r2(totLama))}</b>. Batch yang dikurangi kembali ke "Belum ditindak"; selisih yang sudah ditutup ikut pindah.</p>
      <div class="list" id="reList" style="max-height:44vh;overflow:auto">${bs.map((x, i) => `<div class="item"><div class="body"><div class="t">${esc(x.produk)} · ${fmt.date(x.tanggal)} · ${esc(x.sl)}</div>
        <div class="s">batch ${fmt.num(x.qtt)} kg · rework ${fmt.num(x.rwk)}${x.sel ? ' · selisih ' + fmt.num(x.sel) : ''}${x.sisaRj > 0.5 ? ' · sisa reject ' + fmt.num(x.sisaRj) : ''}${refs.some((r) => r.id === x.id) ? ' · <b>asal hasil ini</b>' : ''}</div></div>
        <input class="input sm" type="number" inputmode="decimal" data-i="${i}" value="${r2(x.rwk)}" style="width:110px;text-align:right"></div>`).join('')}</div>
      <div class="calc" id="reSum" style="margin:8px 0"></div>
      <div class="field"><label>Keterangan <span class="muted">(opsional)</span></label><input class="input" id="reKet" placeholder="mis. info lapangan: sisa 225 kg dari batch 14 Des 1/2"></div>
      <div class="row2"><button class="btn" id="reX">Batal</button><button class="btn primary" id="reOk">${icon('check')} Simpan pembagian</button></div>`, (sh) => {
      const sum = () => { const n = baru.reduce((s, x) => s + x, 0), beda = r2(n - totLama);
        $('#reSum', sh).innerHTML = `Total baru <b>${fmt.kg(r2(n))}</b>${Math.abs(beda) >= 0.5 ? ` · <span style="color:var(--bad)">${beda > 0 ? 'lebih' : 'kurang'} ${fmt.kg(Math.abs(beda))}</span>` : ' · sama ✓'}`; };
      sum();
      $('#reList', sh).oninput = (e) => { const i = e.target.dataset.i; if (i === undefined) return; baru[+i] = Math.max(0, toNum(e.target.value)); sum(); };
      $('#reX', sh).onclick = () => closeSheet();
      $('#reOk', sh).onclick = async () => {
        const n = baru.reduce((s, x) => s + x, 0);
        if (Math.abs(n - totLama) >= 0.5) return toast(`Total harus tetap ${fmt.kg(r2(totLama))}`, 'bad');
        const lewat = bs.findIndex((x, i) => baru[i] > x.qtt + 0.001); if (lewat >= 0) return toast(`${bs[lewat].produk} ${fmt.date(bs[lewat].tanggal)}: maksimal ${fmt.num(bs[lewat].qtt)} kg`, 'bad');
        if (!bs.some((x, i) => Math.abs(baru[i] - lama[i]) > 0.001)) return toast('Tidak ada perubahan', 'bad');
        await Sync.enqueue('rework_edit', { Tanggal: todayISO(), Keterangan: $('#reKet', sh).value.trim(), alokasi: bs.map((x, i) => ({ IDBatch: x.id, Jumlah: r2(baru[i]) })) }, `Edit pembagian rework · ${bs.length} batch`);
        closeSheet(); toast('Pembagian rework diubah', 'ok'); App.refreshView();
      };
    });
  }

  /** 3.21: Master membatalkan tindakan reject (rework/selisih, uji ulang lolos). Alasan opsional. */
  function tindakanBatal(b) {
    const apa = b.tindakan === 'UJI ULANG LOLOS' ? 'Uji ulang lolos (batch kembali Reject)' : b.rwk + b.sel > 0.001 ? rwkTeks(b) : (b.tindakan || '').toLowerCase();
    openSheet(`<h3>Batalkan tindakan?</h3><p class="small muted">${esc(b.produk)} · ${fmt.date(b.tanggal)} · ${esc(b.sl)} · ${fmt.num(b.qtt)} kg</p>
      <p class="small">Dibatalkan: <b>${esc(apa)}</b>. Batch kembali ke "Belum ditindak". Riwayat lama tetap tercatat dengan tanda "dibatalkan".</p>
      <div class="field"><label>Alasan <span class="muted">(opsional)</span></label><input class="input" id="tbKet" placeholder="mis. salah input"></div>
      <div class="row2"><button class="btn" onclick="closeSheet()">Kembali</button><button class="btn primary danger" id="tbOk">Batalkan tindakan</button></div>`, (sh) => {
      $('#tbOk', sh).onclick = async () => {
        await Sync.enqueue('tindakan_batal', { IDBatch: b.id, Keterangan: $('#tbKet', sh).value.trim() }, `Batalkan tindakan · ${b.produk} ${fmt.date(b.tanggal)} ${b.sl}`);
        closeSheet(); toast('Tindakan dibatalkan', 'ok'); App.refreshView();
      };
    });
  }

  /** 3.21: FG sak baru (lolos QC) ditandai perlu rebagging → masuk Siap rebagging dan bisa dipilih di laporan. */
  function perluRebag(b, aktif) {
    openSheet(`<h3>${aktif ? 'Perlu rebagging?' : 'Batalkan perlu rebagging?'}</h3><p class="small muted">${esc(b.produk)} · ${fmt.date(b.tanggal)} · ${esc(b.sl)} · ${fmt.num(b.qtt)} kg · FG sak baru</p>
      <p class="small">${aktif ? 'Batch akan tampil di <b>Siap rebagging</b> dengan label "FG perlu rebagging" dan bisa dipilih di laporan tim.' : 'Batch kembali menjadi FG siap kirim dan hilang dari Siap rebagging.'}</p>
      <div class="field"><label>Keterangan <span class="muted">(opsional)</span></label><input class="input" id="prKet" placeholder="${aktif ? 'mis. hasil lab: harus ganti sak' : 'mis. salah tandai'}"></div>
      <div class="row2"><button class="btn" onclick="closeSheet()">Kembali</button><button class="btn primary" id="prOk">${icon('check')} ${aktif ? 'Tandai perlu rebagging' : 'Batalkan tanda'}</button></div>`, (sh) => {
      $('#prOk', sh).onclick = async () => {
        await Sync.enqueue('perlu_rebag', { IDBatch: b.id, Aktif: aktif, Keterangan: $('#prKet', sh).value.trim() }, `${aktif ? 'Perlu rebagging' : 'Batal perlu rebagging'} · ${b.produk} ${fmt.date(b.tanggal)} ${b.sl}`);
        closeSheet(); toast('Tersimpan', 'ok'); App.refreshView();
      };
    });
  }

  // ---------------------------------------------------------------- 3.23 penyesuaian stok batch (opname)
  function sesuaiStok(b) {
    openSheet(`<h3>Sesuaikan stok · ${esc(b.produk)}</h3>
      <p class="small muted">${fmt.date(b.tanggal)} · ${esc(b.sl)} · ${esc(b.jenisLabel)} · sisa aplikasi <b>${fmt.num(b.sisa)} kg</b></p>
      <p class="small">Pakai hanya bila hitungan fisik sudah benar tetapi berbeda dengan aplikasi dan penyebabnya tidak ditemukan. Bila penyebabnya diketahui, perbaiki laporan atau data produksinya. Selisih tidak dihitung sebagai losses rebagging, dan KPI 6 tetap memakai angka opname.</p>
      <div class="row2"><div class="field"><label>Tanggal</label><input class="input" type="date" id="sd" value="${todayISO()}" max="${todayISO()}"></div>
        <div class="field"><label>Sisa fisik (kg)</label><input class="input" type="number" inputmode="decimal" id="sf" placeholder="0 = habis"></div></div>
      <p class="small" id="ssel"></p>
      <div class="field"><label>Alasan (wajib)</label><input class="input" id="sa" placeholder="mis. opname 31 Des, selisih tidak ditemukan"></div>
      <button class="btn primary block" id="ssave">Simpan penyesuaian</button>`, (sh) => {
      $('#sf', sh).oninput = () => { const v = $('#sf', sh).value, s = Math.round((toNum(v) - b.sisa) * 1000) / 1000;
        $('#ssel', sh).innerHTML = v === '' ? '' : Math.abs(s) < 0.5 ? 'Sama dengan aplikasi.' : `Selisih <b>${s > 0 ? '+' : ''}${fmt.num(s)} kg</b> · sisa batch menjadi ${fmt.num(toNum(v))} kg${toNum(v) === 0 ? ' (habis, hilang dari Siap rebagging)' : ''}`; };
      $('#ssave', sh).onclick = async () => {
        const v = $('#sf', sh).value, a = $('#sa', sh).value.trim();
        if (v === '' || toNum(v) < 0) return toast('Isi sisa fisik (0 atau lebih)', 'bad');
        if (Math.abs(toNum(v) - b.sisa) < 0.5) return toast('Sisa fisik sama dengan aplikasi', 'bad');
        if (!a) return toast('Isi alasan penyesuaian', 'bad');
        const sel = Math.round((toNum(v) - b.sisa) * 1000) / 1000;
        await Sync.enqueue('stok_sesuai', { IDBatch: b.id, Tanggal: $('#sd', sh).value, SisaAplikasi: b.sisa, Fisik: toNum(v), Selisih: sel, Alasan: a }, `Penyesuaian stok ${b.produk} ${fmt.date(b.tanggal)} · ${sel > 0 ? '+' : ''}${fmt.num(sel)} kg`);
        closeSheet(); toast(navigator.onLine ? 'Disimpan dan sedang dikirim' : 'Tersimpan di HP', 'ok'); App.refreshView();
      };
    });
  }
  function sesuaiBatal(b, x) {
    if (!x) return;
    openSheet(`<h3>Batalkan penyesuaian stok</h3><p class="small muted">${esc(b.produk)} · ${fmt.date(x.tanggal)} · selisih ${x.jumlah > 0 ? '+' : ''}${fmt.num(x.jumlah)} kg. Sisa batch kembali seperti sebelum penyesuaian; catatannya tetap ada.</p>
      <div class="field"><label>Alasan (wajib)</label><input class="input" id="sa" placeholder="mis. salah batch"></div>
      <button class="btn danger block" id="ssave">Batalkan penyesuaian</button>`, (sh) => {
      $('#ssave', sh).onclick = async () => { const a = $('#sa', sh).value.trim(); if (!a) return toast('Isi alasan pembatalan', 'bad');
        await Sync.enqueue('stok_sesuai_batal', { IDBatch: b.id, IDQC: x.id, Alasan: a }, `Batalkan penyesuaian stok ${b.produk} ${fmt.date(b.tanggal)}`);
        closeSheet(); toast(navigator.onLine ? 'Disimpan dan sedang dikirim' : 'Tersimpan di HP', 'ok'); App.refreshView(); };
    });
  }

  // ---------------------------------------------------------------- detail batch
  async function detail(id) {
    const t = await DB.tables(T_PROD);
    const pend = await pendingItems();
    const all = Data.batches(t, pend);
    const b = all.find((x) => x.id === id); if (!b) return toast('Batch tidak ditemukan', 'bad');
    const stk = stikerMap(t)[id] || [];
    const qc = (t.riwayatQc || []).filter((r) => r.IDBatch === id && String(r.Jenis).toUpperCase() !== 'PENYESUAIAN').sort((a, c) => String(a.Waktu || a.Tanggal).localeCompare(String(c.Waktu || c.Tanggal)));
    const refs = String(b.ref || '').split(',').filter(Boolean).map((r) => all.find((x) => x.id === r)).filter(Boolean);
    const turunan = all.filter((x) => String(x.ref || '').split(',').includes(id));
    const m = isMaster() && !b.pending;
    openSheet(`<h3>${esc(b.produk)} · ${fmt.num(b.qtt)} kg</h3>
      <p class="small muted" style="margin-top:-6px">${fmt.date(b.tanggal)} · ${esc(b.sl)} · ${esc(b.jenisLabel)}${b.tanda ? ' · ' + esc(b.tanda) : ''} · ID ${esc(b.id)}</p>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">${badge(b.status)}${b.qc ? `<span class="badge">QC ${esc(b.qc)}${b.tglQc ? ' · ' + fmt.date(b.tglQc) : ''}</span>` : ''}${b.lama ? '<span class="badge">dari aplikasi lama</span>' : ''}</div>
      <div class="stats" style="margin-bottom:8px"><div class="stat"><div class="lbl">Diambil rebagging</div><div class="val">${fmt.num(b.ambil)}</div></div><div class="stat"><div class="lbl">Sisa</div><div class="val">${fmt.num(b.sisa)}</div>${b.adj ? `<div class="sub">termasuk penyesuaian ${b.adj > 0 ? '+' : ''}${fmt.num(b.adj)}</div>` : ''}</div></div>
      ${(b.adjRows || []).length ? `<h4 style="margin:12px 0 6px">Penyesuaian stok (opname)</h4><div class="list">${b.adjRows.map((x) => `<div class="item" style="${x.batal ? 'opacity:.55' : ''}"><div class="body">
        <div class="t">${fmt.date(x.tanggal)} · selisih <b>${x.jumlah > 0 ? '+' : ''}${fmt.num(x.jumlah)} kg</b>${x.batal ? ' <span class="badge bad">dibatalkan</span>' : ''}${x.pending ? ' · <i>antrean</i>' : ''}</div>
        <div class="s">${esc(x.ket)}${x.oleh ? ' · ' + esc(x.oleh) : ''}${x.batal && x.alasanBatal ? ' · dibatalkan: ' + esc(x.alasanBatal) : ''}</div>
        ${isMaster() && !x.batal && !x.pending ? `<button class="btn sm ghost" data-adjbatal="${esc(x.id)}" style="margin-top:6px">Batalkan penyesuaian</button>` : ''}</div></div>`).join('')}</div>
        <p class="small muted">Selisih opname tidak dihitung sebagai losses rebagging.</p>` : ''}
      ${b.ket ? `<p class="small"><b>Keterangan:</b> ${esc(b.ket)}</p>` : ''}${b.peringatan ? `<p class="small" style="color:var(--warn)">${esc(b.peringatan)}</p>` : ''}
      ${b.qc === 'REJECT' && b.rwk + b.sel > 0.001 ? `<p class="small"><b>${esc(rwkTeks(b))}</b></p>` : ''}
      ${refs.length ? `<p class="small">Berasal dari batch reject ${refs.map((ref) => `<a href="#" data-open="${esc(ref.id)}">${fmt.date(ref.tanggal)} · ${esc(ref.sl)} · ${esc(ref.produk)}${ref.rwk ? ' (rework ' + fmt.num(ref.rwk) + ' kg)' : ''}</a>`).join(', ')}${refs.length > 1 ? ` · total rework <b>${fmt.num(refs.reduce((s, x) => s + x.rwk, 0))} kg</b>` : ''}</p>` : ''}
      ${turunan.length ? `<p class="small">Turunan: ${turunan.map((x) => `<a href="#" data-open="${esc(x.id)}">${esc(x.asal === 'DIALIHKAN' ? 'dialihkan' : 'rework')} ${fmt.date(x.tanggal)} · ${esc(x.produk)} ${fmt.num(x.qtt)} kg</a>`).join(', ')}</p>` : ''}
      <h4 style="margin:12px 0 6px">Riwayat QC & tindakan</h4>
      ${qc.length ? `<div class="list">${qc.map((r, i) => `<div class="item"><div class="body"><div class="t">${esc(r.Jenis)} · ${esc(r.Hasil)}${/^(REWORK|SELISIH|UJI ULANG|DIALIHKAN|PERLU)/.test(String(r.Hasil).toUpperCase()) && qc.slice(i + 1).some((x) => { const h = String(x.Hasil).toUpperCase(); return h === 'BATAL TINDAKAN' || h === 'BATAL PERLU REBAGGING' || (String(x.Jenis).toUpperCase() !== 'TINDAKAN' && h.indexOf('REJECT') !== 0); }) ? ' <span class="badge">dibatalkan</span>' : ''}</div>
        <div class="s">${r.Tanggal ? fmt.date(r.Tanggal) : 'tanggal tidak tercatat'} · ${esc(r.Oleh || '')}${r.ProdukTujuan ? ' · ke ' + esc(r.ProdukTujuan) + ' ' + fmt.num(r.Jumlah) + ' kg' : /^(REWORK|SELISIH)$/i.test(r.Hasil) && String(r.Jumlah ?? '').trim() !== '' ? ' · ' + fmt.num(r.Jumlah) + ' kg' : ''}${r.Penyetuju ? ' · disetujui ' + esc(r.Penyetuju) : ''}</div>
        ${r.Keterangan ? `<div class="s">${esc(r.Keterangan)}</div>` : ''}</div></div>`).join('')}</div>` : '<p class="small muted">Belum ada.</p>'}
      ${b.izin > 0 ? `<p class="small" style="background:#FFF6E6;border-radius:10px;padding:8px 10px"><span class="badge bad">Reject · boleh direbagging</span> ${fmt.num(b.izin)} kg${b.izinPenyetuju ? ' · disetujui ' + esc(b.izinPenyetuju) : ''}${b.izinKet ? '<br>' + esc(b.izinKet) : ''}</p>` : ''}
      <h4 style="margin:12px 0 6px">Diambil laporan & stiker lapangan</h4>
      ${b.stikerAuto ? `<p class="small" style="margin:0 0 6px">Stiker batch: <b>${esc(b.stiker)}</b> ${stikerBeda(b) ? `<span class="badge warn">diubah</span> · otomatis ${esc(b.stikerAuto)}${b.stikerKet ? '<br>Ket: ' + esc(b.stikerKet) : ''}${b.stikerOleh ? ' · ' + esc(b.stikerOleh) : ''}` : '<span class="tag">otomatis</span>'}</p>` : ''}
      ${stk.length ? `<div class="list">${stk.map((s) => `<div class="item"><div class="body"><div class="t">${s.lama ? 'Rebagging aplikasi A' : fmt.date(s.tanggal) + ' · tim ' + esc(s.tim)} · ${fmt.num(s.qtt)} kg${s.kategori ? ' · stiker <b>' + esc(s.kategori) + '</b>' : ''}</div>
        <div class="s">${esc(s.foreman)}${s.hitung ? '' : ' · riwayat aplikasi B (sudah termasuk di rebagging aplikasi A)'}</div></div></div>`).join('')}</div>` : '<p class="small muted">Belum diambil.</p>'}
      ${m ? `<div class="row2" style="margin-top:14px">
          <button class="btn" data-a="ubah">${icon('note')} Ubah data</button><button class="btn danger" data-a="hapus">${icon('trash')} Hapus</button></div>
        <button class="btn block" data-a="ubahqc" style="margin-top:8px">${icon('check')} Ubah status QC</button>
        ${b.qc === 'PASS' && (b.status === 'Siap rebagging' || b.status === 'Selesai') ? `<button class="btn block" data-a="sesuai" style="margin-top:8px">${icon('note')} Sesuaikan stok (opname)</button>` : ''}
        ${b.qc === 'REJECT' && b.asal !== 'DIALIHKAN' && b.tindakan !== 'DIALIHKAN' && b.sisaRj > 0.5 ? `<button class="btn primary block" data-a="tindakan" style="margin-top:8px">${icon('alert')} Catat tindakan reject${b.rwk + b.sel > 0.001 ? ' (sisa ' + fmt.num(b.sisaRj) + ' kg)' : ''}</button>` : ''}
        ${(b.qc === 'REJECT' && b.rwk > 0.001) || (b.asal === 'REWORK' && refs.length) ? `<button class="btn block" data-a="rwedit" style="margin-top:8px">${icon('note')} Edit pembagian rework</button>` : ''}
        ${(b.qc === 'REJECT' && b.tindakan !== 'DIALIHKAN' && (b.rwk + b.sel > 0.001 || b.tindakan)) || (b.tindakan === 'UJI ULANG LOLOS' && !(b.ambil > 0)) ? `<button class="btn danger block" data-a="tdbatal" style="margin-top:8px">${icon('x')} Batalkan tindakan</button>` : ''}
        ${b.qc === 'REJECT' && b.asal !== 'DIALIHKAN' && b.tindakan !== 'DIALIHKAN' && !(b.izin > 0) && b.sisaRj > 0.5 ? `<button class="btn block" data-a="izin" style="margin-top:8px">${icon('check')} Boleh direbagging</button>` : ''}
        ${b.izin > 0 && !(b.ambil > 0) ? `<button class="btn block" data-a="izinbatal" style="margin-top:8px">${icon('x')} Batalkan boleh direbagging</button>` : ''}
        ${b.stikerAuto ? `<button class="btn block" data-a="stiker" style="margin-top:8px">${icon('note')} Ubah stiker batch</button>` : ''}
        ${b.jenis === 'FG_BARU' && b.qc === 'PASS' && b.asal !== 'DIALIHKAN' && !b.perluRebag ? `<button class="btn block" data-a="perlu" style="margin-top:8px">${icon('alert')} Perlu rebagging</button>` : ''}
        ${b.perluRebag && !(b.ambil > 0) ? `<button class="btn block" data-a="perlubatal" style="margin-top:8px">${icon('x')} Batalkan perlu rebagging</button>` : ''}
        ${b.qc === 'REJECT' && b.rwk > 0.001 ? `<p class="small muted" style="margin-top:8px">Hasil rework diinput lewat Input produksi → centang "Hasil rework dari batch reject", lalu centang batch asalnya.</p>` : ''}` : ''}
      ${b.pending ? '<p class="small muted" style="margin-top:12px">Masih di antrean HP. Ubah/hapus bisa setelah terkirim.</p>' : ''}`, (sh) => {
      sh.onclick = (e) => {
        const o = e.target.closest('[data-open]'); if (o) { e.preventDefault(); detail(o.dataset.open); return; }
        const ab = e.target.closest('[data-adjbatal]'); if (ab) return sesuaiBatal(b, b.adjRows.find((x) => x.id === ab.dataset.adjbatal));
        const a = e.target.closest('[data-a]'); if (!a) return;
        if (a.dataset.a === 'sesuai') sesuaiStok(b);
        if (a.dataset.a === 'ubah') ubahBatch(b);
        if (a.dataset.a === 'hapus') hapusBatch(b);
        if (a.dataset.a === 'tindakan') tindakan(b);
        if (a.dataset.a === 'ubahqc') ubahQc(b);
        if (a.dataset.a === 'rwedit') reworkEdit(b, refs, all);
        if (a.dataset.a === 'tdbatal') tindakanBatal(b);
        if (a.dataset.a === 'perlu') perluRebag(b, true);
        if (a.dataset.a === 'perlubatal') perluRebag(b, false);
        if (a.dataset.a === 'izin') izinRebag(b);
        if (a.dataset.a === 'izinbatal') izinBatal(b);
        if (a.dataset.a === 'stiker') stikerSheet(b, async (data) => { await Sync.enqueue('stiker', data, `Ubah stiker ${b.produk} ${fmt.date(b.tanggal)} ${b.sl}: ${b.stiker} → ${data.Stiker}`); closeSheet(); toast('Stiker diubah', 'ok'); App.refreshView(); });
      };
    });
  }

  /** 3.26 · Master: batch reject boleh direbagging (QC tetap Reject). */
  function izinRebag(b) {
    openSheet(`<h3>Boleh direbagging</h3>
      <p class="small muted" style="margin-top:-6px">${esc(b.produk)} · ${fmt.num(b.qtt)} kg · ${fmt.date(b.tanggal)} · ${esc(b.sl)} · ${esc(b.jenisLabel)}</p>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px"><span class="badge bad">QC REJECT${b.tglQc ? ' · ' + fmt.date(b.tglQc) : ''}</span>${b.stikerAuto ? `<span class="badge">stiker ${esc(b.stiker)}</span>` : ''}</div>
      <p class="small" style="background:#FFF6E6;border-radius:10px;padding:8px 10px;margin:0 0 10px">Hasil QC <b>tetap Reject</b>. Izin ini membuat batch muncul di Siap rebagging untuk semua pengguna dan bisa dipilih di laporan harian.</p>
      <div class="field"><label>Jumlah yang boleh direbagging (kg)</label><input class="input" type="number" inputmode="decimal" id="izKg" value="${Math.round(b.sisaRj * 1000) / 1000}"><div class="small muted">Bawaan: seluruh sisa reject (${fmt.num(b.sisaRj)} kg)</div></div>
      <div class="field"><label>Disetujui oleh</label><input class="input" id="izP" placeholder="mis. Kepala Produksi"></div>
      <div class="field"><label>Keterangan <span style="color:var(--bad)">*wajib</span></label><textarea class="input" id="izK" rows="3" placeholder="mis. instruksi rebagging ke sak baru"></textarea></div>
      <button class="btn primary block" id="izS">${icon('check')} Simpan izin</button>
      <p class="small muted" style="margin:10px 0 0">Izin bisa dibatalkan selama batch belum diambil laporan.</p>`, (sh) => {
      $('#izS', sh).onclick = async () => {
        const kg = toNum($('#izKg', sh).value), p = $('#izP', sh).value.trim(), k = $('#izK', sh).value.trim();
        if (!(kg > 0) || kg > b.sisaRj + 0.5) return toast(`Jumlah harus 1–${fmt.num(b.sisaRj)} kg`, 'bad');
        if (!p || !k) return toast('Isi penyetuju dan keterangan', 'bad');
        await Sync.enqueue('izin_rebag', { IDBatch: b.id, Jumlah: kg, Penyetuju: p, Keterangan: k }, `Boleh direbagging ${b.produk} ${fmt.date(b.tanggal)} ${b.sl} · ${fmt.num(kg)} kg`);
        closeSheet(); toast('Batch boleh direbagging', 'ok'); App.refreshView();
      };
    });
  }
  async function izinBatal(b) {
    if (!(await confirmSheet('Batalkan boleh direbagging?', `${b.produk} ${fmt.date(b.tanggal)} ${b.sl} kembali menjadi reject biasa dan hilang dari Siap rebagging.`, 'Batalkan izin', true))) return;
    await Sync.enqueue('izin_rebag_batal', { IDBatch: b.id, Keterangan: '' }, `Batal boleh direbagging ${b.produk} ${fmt.date(b.tanggal)} ${b.sl}`);
    toast('Izin dibatalkan', 'ok'); App.refreshView();
  }
  /** 3.26 · Ubah stiker seluruh batch (keterangan wajib). simpan(data) dipanggil dengan { IDBatch, Stiker, Keterangan }. */
  function stikerSheet(b, simpan) {
    let pilih = b.stiker;
    openSheet(`<h3>Ubah stiker batch</h3><p class="small muted" style="margin-top:-6px">${esc(b.produk)} · ${fmt.date(b.tanggal)} · ${esc(b.sl)} · QC ${esc(b.qc)} · otomatis <b>${esc(b.stikerAuto)}</b></p>
      <div class="seg" id="stSeg" style="margin-bottom:10px">${['SBH', 'SBM', 'FGH', 'FGM'].map((k) => `<button data-s="${k}" class="${k === pilih ? 'on' : ''}">${k}</button>`).join('')}</div>
      <div class="field"><label>Keterangan <span style="color:var(--bad)">*wajib</span></label><input class="input" id="stK" placeholder="mis. Stiker di sak SBH"></div>
      <p class="small muted">Berlaku untuk seluruh batch. Status QC, stok, hasil, losses, dan KPI tidak berubah.</p>
      <button class="btn primary block" id="stS">${icon('check')} Simpan stiker</button>`, (sh) => {
      $('#stSeg', sh).onclick = (e) => { const q = e.target.closest('[data-s]'); if (!q) return; pilih = q.dataset.s; $$('#stSeg button', sh).forEach((x) => x.classList.toggle('on', x === q)); };
      $('#stS', sh).onclick = () => { const k = $('#stK', sh).value.trim();
        if (pilih === b.stiker) return toast('Stiker tidak berubah', 'bad');
        if (!k) return toast('Keterangan wajib diisi', 'bad');
        simpan({ IDBatch: b.id, Stiker: pilih, Keterangan: k }); };
    });
  }

  /** Master: ganti status QC (Pass / Reject / kembali Menunggu QC). Tercatat di Riwayat QC & Histori. */
  function ubahQc(b) {
    const now = b.qc || 'BATAL';
    let pilih = now;
    const L = { BATAL: 'Menunggu QC', PASS: 'Pass', REJECT: 'Reject' };
    openSheet(`<h3>Ubah status QC</h3><p class="small muted">${esc(b.produk)} · ${fmt.date(b.tanggal)} · ${esc(b.sl)} · ${fmt.num(b.qtt)} kg · sekarang <b>${L[now]}</b></p>
      ${b.ambil > 0 ? `<p class="small" style="color:var(--warn)">Batch ini sudah diambil laporan ${fmt.num(b.ambil)} kg, jadi hanya bisa Pass.</p>` : ''}
      <div class="seg" id="qSeg" style="margin-bottom:10px">${['BATAL', 'PASS', 'REJECT'].map((k) => `<button data-q="${k}" class="${k === pilih ? 'on' : ''}" ${b.ambil > 0 && k !== 'PASS' ? 'disabled' : ''}>${L[k]}</button>`).join('')}</div>
      <div class="field"><label>Tanggal QC</label><input class="input" type="date" id="qTgl" value="${esc(b.tglQc || todayISO())}" max="${todayISO()}"></div>
      <div class="field"><label>Alasan / keterangan <span class="muted">(opsional)</span></label><textarea class="input" id="qKet" placeholder="mis. salah input saat uji coba / hasil resampling lab"></textarea></div>
      <button class="btn primary block" id="qSave">${icon('check')} Simpan status QC</button>`, (sh) => {
      $('#qSeg', sh).onclick = (e) => { const q = e.target.closest('[data-q]'); if (!q || q.disabled) return; pilih = q.dataset.q; $$('#qSeg button', sh).forEach((x) => x.classList.toggle('on', x === q)); };
      $('#qSave', sh).onclick = async () => {
        const ket = $('#qKet', sh).value.trim();
        const tgl = $('#qTgl', sh).value || todayISO();
        // 3.20.1: boleh ganti tanggal QC saja (status sama); alasan opsional
        if (pilih === now && (now === 'BATAL' || tgl === String(b.tglQc || '').slice(0, 10))) return toast('Status dan tanggal QC tidak berubah', 'bad');
        await Sync.enqueue('qc', { Tanggal: tgl, Koreksi: !!b.qc, items: [{ IDBatch: b.id, Hasil: pilih, Keterangan: ket }] }, `Ubah QC ${pilih === now ? L[now] + ' · tanggal ' + fmt.date(tgl) : L[now] + ' → ' + L[pilih]} · ${b.produk} ${fmt.date(b.tanggal)} ${b.sl}`);
        closeSheet(); toast('Status QC diubah', 'ok'); App.refreshView();
      };
    });
  }

  function ubahBatch(b) {
    const r = b.raw, crh = /^CRH/i.test(b.sl);
    openSheet(`<h3>Ubah batch</h3><p class="small muted">${esc(b.produk)} · ${fmt.date(b.tanggal)} · ${esc(b.sl)}</p>
      <div class="field"><label>Tanggal</label><input class="input" type="date" id="uTgl" value="${esc(b.tanggal)}" max="${todayISO()}"></div>
      ${crh ? `<p class="small muted">Barang curah (${esc(b.sl)}).</p>` : `<div class="row2">
        <div class="field"><label>Shift</label><select class="input" id="uShift">${['1', '2'].map((x) => `<option ${b.shift === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <div class="field"><label>Line</label><select class="input" id="uLine">${['1', '2', '3', '4', '5'].map((x) => `<option ${b.line === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div>`}
      <div class="field"><label>Produk</label><input class="input" id="uProd" value="${esc(b.produk)}"></div>
      <div class="field"><label>Jenis hasil</label><select class="input" id="uJenis">${Object.entries(Data.JENIS).map(([k, v]) => `<option value="${k}" ${b.jenis === k ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select></div>
      <div class="field"><label>Qtt (kg)</label><input class="input" type="number" inputmode="decimal" id="uQtt" value="${b.qtt}"></div>
      <div class="field"><label>Keterangan</label><input class="input" id="uKet" value="${esc(b.ket)}"></div>
      <button class="btn primary block" id="uSave">${icon('check')} Simpan perubahan</button>`, (sh) => {
      $('#uSave', sh).onclick = async () => {
        const ubah = { Tanggal: $('#uTgl', sh).value, Shift: crh ? '' : $('#uShift', sh).value, Line: crh ? b.sl : $('#uLine', sh).value,
          Produk: prodKey($('#uProd', sh).value), JenisHasil: $('#uJenis', sh).value, Qtt: toNum($('#uQtt', sh).value), Keterangan: $('#uKet', sh).value };
        if (!ubah.Produk || !(ubah.Qtt > 0)) return toast('Produk dan Qtt wajib diisi', 'bad');
        if (ubah.Qtt < b.ambil) return toast(`Qtt tidak boleh di bawah yang sudah direbagging (${fmt.num(b.ambil)} kg)`, 'bad');
        await Sync.enqueue('produksi_ubah', { IDBatch: b.id, lama: { Tanggal: b.tanggal, 'Shift/Line': r['Shift/Line'], Produk: r.Produk, Qtt: r.Qtt }, ubah },
          `Ubah batch ${b.produk} ${fmt.date(b.tanggal)} ${b.sl}`);
        closeSheet(); toast('Perubahan disimpan', 'ok'); App.refreshView();
      };
    });
  }

  function hapusBatch(b) {
    if (b.ambil > 0) return toast('Batch sudah direbagging sebagian, tidak bisa dihapus', 'bad');
    openSheet(`<h3>Hapus batch?</h3><p class="muted">${esc(b.produk)} · ${fmt.date(b.tanggal)} · ${esc(b.sl)} · ${fmt.num(b.qtt)} kg. Baris tidak dihapus dari spreadsheet, hanya ditandai Dihapus dan tercatat di Histori.</p>
      <div class="field"><label>Alasan <span class="muted">(opsional)</span></label><input class="input" id="hAl" placeholder="mis. salah input, dobel"></div>
      <div class="row2"><button class="btn" onclick="closeSheet()">Batal</button><button class="btn primary danger" id="hOk">Hapus</button></div>`, (sh) => {
      $('#hOk', sh).onclick = async () => {
        const al = $('#hAl', sh).value.trim();
        const it = await Sync.enqueue('produksi_hapus', { IDBatch: b.id, Alasan: al }, `Hapus batch ${b.produk} ${fmt.date(b.tanggal)} ${b.sl}`, { tunda: TUNDA_HAPUS });
        closeSheet(); toastUrungkan('Batch ditandai dihapus', [it]); App.refreshView();
      };
    });
  }

  function tindakan(b) {
    let pilih = 'REWORK';
    const render = (sh) => {
      $('#tdBody', sh).innerHTML = `
        ${pilih === 'DIALIHKAN' ? `<div class="field"><label>Produk tujuan</label><input class="input" id="tdProd" value="${esc(b.produk)}"></div>
          <div class="row2"><div class="field"><label>Jumlah (kg)</label><input class="input" type="number" inputmode="decimal" id="tdQtt" value="${b.qtt}"></div>
          <div class="field"><label>Masuk sebagai</label><select class="input" id="tdJenis"><option value="FG_BARU">FG sak baru</option><option value="FG_SEMENTARA">FG sak sementara</option></select></div></div>
          <div class="field"><label>Disetujui oleh (manajemen)</label><input class="input" id="tdSetuju" placeholder="nama penyetuju"></div>` : ''}
        <div class="field"><label>Keterangan <span class="muted">(opsional)</span></label><textarea class="input" id="tdKet" placeholder="${pilih === 'REWORK' ? 'mis. diolah ulang di line 3, oleh tim produksi' : pilih === 'DIALIHKAN' ? 'alasan dialihkan' : 'mis. hasil resampling lab'}"></textarea></div>`;
    };
    openSheet(`<h3>Tindakan batch reject</h3><p class="small muted">${esc(b.produk)} · ${fmt.date(b.tanggal)} · ${esc(b.sl)} · ${fmt.num(b.qtt)} kg</p>
      <div class="field"><label>Tanggal</label><input class="input" type="date" id="tdTgl" value="${todayISO()}" max="${todayISO()}"></div>
      <div class="seg" id="tdSeg" style="margin-bottom:10px"><button data-p="UJI_ULANG_LOLOS">Uji ulang lolos</button><button data-p="REWORK" class="on">Rework</button><button data-p="DIALIHKAN">Dialihkan ke FG</button></div>
      <div id="tdBody"></div>
      <button class="btn primary block" id="tdSave">${icon('check')} Simpan tindakan</button>`, (sh) => {
      render(sh);
      $('#tdSeg', sh).onclick = (e) => { const p = e.target.closest('[data-p]'); if (!p) return; pilih = p.dataset.p; $$('#tdSeg button', sh).forEach((x) => x.classList.toggle('on', x === p)); render(sh); };
      $('#tdSave', sh).onclick = async () => {
        if (pilih === 'REWORK') return reworkSheet([b]);   // 3.21: rework per kg
        const d = { IDBatch: b.id, Tindakan: pilih, Tanggal: $('#tdTgl', sh).value, Keterangan: $('#tdKet', sh).value.trim() };
        if (pilih === 'DIALIHKAN') {
          Object.assign(d, { ProdukTujuan: prodKey($('#tdProd', sh).value), Jumlah: toNum($('#tdQtt', sh).value), JenisHasil: $('#tdJenis', sh).value, Penyetuju: $('#tdSetuju', sh).value.trim() });
          if (!d.ProdukTujuan || !(d.Jumlah > 0) || d.Jumlah > b.qtt) return toast('Produk tujuan dan jumlah (maks. Qtt batch) wajib benar', 'bad');
          if (!d.Penyetuju) return toast('Nama penyetuju wajib diisi', 'bad');
        }
        const lbl = { UJI_ULANG_LOLOS: 'Uji ulang lolos', REWORK: 'Rework', DIALIHKAN: 'Dialihkan' }[pilih];
        await Sync.enqueue('tindakan_reject', d, `${lbl} · ${b.produk} ${fmt.date(b.tanggal)} ${b.sl}`);
        closeSheet(); toast('Tindakan disimpan', 'ok'); App.refreshView();
      };
    });
  }

  // ================================================================ FORM INPUT PRODUKSI (Master)
  const newBaris = (prev) => ({ Shift: prev ? prev.Shift : '1', Line: prev ? prev.Line : '1', Produk: prev ? prev.Produk : '', JenisHasil: prev ? prev.JenisHasil : 'SB', Qtt: '', QC: '', RefBatch: '', Keterangan: '', rework: false });
  const newProduksi = () => ({ Tanggal: (() => { const d = new Date(Date.now() - 864e5); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); })(), baris: [newBaris()] });

  async function form(el, boot, prefill) {
    let st = prefill || (await DB.kv('draft_produksi')) || newProduksi();
    const t = await DB.tables(['produksi', 'batchDiambil']);
    const all = Data.batches(t, await pendingItems());
    const prodList = () => ((typeof App !== 'undefined' && App.ctx.boot) || boot).produk || [];
    const save = () => DB.kv('draft_produksi', st);
    const t2 = await DB.tables(['riwayatQc']); t.riwayatQc = t2.riwayatQc;
    const all2 = Data.batches(t, await pendingItems());
    const punyaHasil = (id) => all2.some((x) => String(x.ref || '').split(',').includes(id));
    // 3.21: batch reject yang sudah dirework (sebagian/seluruh), produk sama; kalau tidak ada, semua produk
    const rejectOf = (p) => { const rw = all2.filter((b) => b.qc === 'REJECT' && b.rwk > 0.001).sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.sl.localeCompare(b.sl));
      const sama = rw.filter((b) => !p || b.produk === prodKey(p)); return sama.length ? sama : rw; };
    const refsOf = (b) => (b.Refs = Array.isArray(b.Refs) ? b.Refs : b.RefBatch ? [b.RefBatch] : []);

    const totText = () => {
      const isi = st.baris.filter((b) => toNum(b.Qtt) > 0);
      return `${st.baris.length} baris · ${isi.length} terisi · total <b>${fmt.kg(isi.reduce((s, b) => s + toNum(b.Qtt), 0))}</b>`;
    };
    function render() {
      el.innerHTML = `<div class="view form-wrap">
        <div class="view-head"><h1>Input Produksi</h1><p>Hasil produksi per shift/line dari Resume Harian Produksi · khusus Master</p></div>
        <datalist id="dl-prod2">${prodList().map((p) => `<option value="${esc(p.Produk)}">`).join('')}</datalist>
        <div class="card"><div class="field"><label>Tanggal produksi</label><input class="input" type="date" data-k="Tanggal" value="${esc(st.Tanggal)}" max="${todayISO()}"></div>
          <p class="small muted" style="margin:0">Satu baris = satu hasil (produk + kemasan) per shift/line. Shift/line yang sama boleh punya sak baru dan sak bekas.</p></div>
        ${st.baris.map((b, i) => barisHtml(b, i)).join('')}
        <button class="btn block" data-act="add">${icon('plus')} Tambah baris</button>
        <div class="calc" style="margin:12px 0"><span id="prodTot">${totText()}</span></div>
        <div class="form-actions">
          <button class="btn" data-act="reset">${icon('trash')}</button>
          <button class="btn primary block" data-act="save">${icon('check')} Simpan produksi</button>
        </div></div>`;
    }
    function barisHtml(b, i) {
      const crh = b.Line === 'CRH';
      const rj = b.rework ? rejectOf(b.Produk) : [];
      return `<div class="card">
        <div class="hd" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><b>Baris ${i + 1}</b>
          ${st.baris.length > 1 ? `<button class="icon-btn" data-del="${i}" aria-label="Hapus baris">${icon('x')}</button>` : ''}</div>
        <div class="row2">
          <div class="field"><label>Shift</label><div class="seg">${['1', '2'].map((x) => `<button type="button" data-b="${i}" data-set="Shift" data-v="${x}" class="${!crh && b.Shift === x ? 'on' : ''}" ${crh ? 'disabled' : ''}>${x}</button>`).join('')}</div></div>
          <div class="field"><label>Line</label><select class="input" data-b="${i}" data-f="Line">${['1', '2', '3', '4', '5'].map((x) => `<option ${b.Line === x ? 'selected' : ''}>${x}</option>`).join('')}<option value="CRH" ${crh ? 'selected' : ''}>Curah (CRH)</option></select></div>
        </div>
        <div class="field"><label>Produk</label><input class="input" list="dl-prod2" data-b="${i}" data-f="Produk" value="${esc(b.Produk)}" placeholder="tanpa tulisan 'sak bekas'" autocomplete="off"></div>
        <div class="field"><label>Jenis hasil</label><select class="input" data-b="${i}" data-f="JenisHasil">${Object.entries(Data.JENIS).map(([k, v]) => `<option value="${k}" ${b.JenisHasil === k ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select></div>
        <div class="row2">
          <div class="field"><label>Qtt (kg)</label><input class="input" type="number" inputmode="decimal" data-b="${i}" data-f="Qtt" value="${esc(b.Qtt)}"></div>
          <div class="field"><label>QC langsung</label><select class="input" data-b="${i}" data-f="QC"><option value="">Belum (on process)</option><option value="PASS" ${b.QC === 'PASS' ? 'selected' : ''}>Pass</option><option value="REJECT" ${b.QC === 'REJECT' ? 'selected' : ''}>Reject</option></select></div>
        </div>
        <label class="small" style="display:flex;gap:8px;align-items:center;margin:4px 0 8px"><input type="checkbox" data-b="${i}" data-f="rework" ${b.rework ? 'checked' : ''} style="width:18px;height:18px"> Hasil rework dari batch reject</label>
        ${b.rework ? (() => { const rf = refsOf(b), bahan = rj.filter((x) => rf.includes(x.id)).reduce((s, x) => s + x.rwk, 0);
          return `<div class="field"><label>Batch reject asal <span class="muted">(boleh lebih dari satu)</span></label>
          ${rj.length ? `<div class="list" style="max-height:36vh;overflow:auto">${rj.map((x) => `<label class="item" style="cursor:pointer"><input type="checkbox" data-b="${i}" data-ref="${esc(x.id)}" ${rf.includes(x.id) ? 'checked' : ''} style="width:20px;height:20px">
            <div class="body"><div class="t">${esc(x.produk)} · rework ${fmt.num(x.rwk)} kg</div><div class="s">${fmt.date(x.tanggal)} · ${esc(x.sl)} · batch ${fmt.num(x.qtt)} kg${punyaHasil(x.id) ? ' · sudah punya hasil' : ''}</div></div></label>`).join('')}</div>
            <div class="calc" style="margin-top:6px">Bahan dirework dari batch terpilih <b>${fmt.kg(bahan)}</b>${toNum(b.Qtt) > 0 && bahan ? ` · hasil ${fmt.kg(toNum(b.Qtt))} · selisih <b>${fmt.kg(bahan - toNum(b.Qtt))}</b>` : ''}</div>`
          : '<div class="small muted">Belum ada batch reject yang dicatat Rework. Catat dulu di Produksi & QC → Reject → Rework.</div>'}</div>`; })() : ''}
        <div class="field"><label>Keterangan</label><input class="input" data-b="${i}" data-f="Keterangan" value="${esc(b.Keterangan)}" placeholder="opsional"></div>
      </div>`;
    }
    el.oninput = el.onchange = (e) => {
      const d = e.target.dataset;
      if (d.k) { st[d.k] = e.target.value; save(); return; }
      if (d.b !== undefined && d.ref) { const b = st.baris[+d.b], rf = refsOf(b); b.Refs = e.target.checked ? [...new Set(rf.concat(d.ref))] : rf.filter((x) => x !== d.ref); save(); if (e.type === 'change') render(); return; }
      if (d.b === undefined || !d.f) return;
      const b = st.baris[+d.b];
      if (d.f === 'rework') {
        b.rework = e.target.checked;
        if (b.rework && !refsOf(b).length) b.Refs = rejectOf(b.Produk).filter((x) => !punyaHasil(x.id)).map((x) => x.id);
        if (!b.rework) { b.Refs = []; b.RefBatch = ''; }
        save(); return render();
      }
      b[d.f] = e.target.value; save();
      if (d.f === 'Qtt') { const tt = $('#prodTot', el); if (tt) tt.innerHTML = totText(); }
      if (e.type === 'change' && (d.f === 'Line' || d.f === 'Produk' && b.rework)) render();
    };
    el.onclick = async (e) => {
      const sb = e.target.closest('[data-set]');
      if (sb) { st.baris[+sb.dataset.b][sb.dataset.set] = sb.dataset.v; save(); return render(); }
      const del = e.target.closest('[data-del]');
      if (del) { st.baris.splice(+del.dataset.del, 1); save(); return render(); }
      const a = e.target.closest('[data-act]'); if (!a) return;
      if (a.dataset.act === 'add') {
        st.baris.push(newBaris(st.baris[st.baris.length - 1])); save(); render();
        const i = st.baris.length - 1, card = $(`[data-f="Produk"][data-b="${i}"]`, el);   // langsung ke baris baru
        if (card) { card.closest('.card').scrollIntoView({ behavior: 'smooth', block: 'start' }); setTimeout(() => { card.focus({ preventScroll: true }); card.select(); }, 350); }
        return;
      }
      if (a.dataset.act === 'reset') {
        if (!(await confirmSheet('Kosongkan form?', 'Draf input produksi akan dihapus.', 'Kosongkan', true))) return;
        st = newProduksi(); await DB.kv('draft_produksi', null); return render();
      }
      if (a.dataset.act === 'save') {
        if (!st.Tanggal) return toast('Tanggal wajib diisi', 'bad');
        const bad = st.baris.findIndex((b) => !String(b.Produk).trim() || !(toNum(b.Qtt) > 0));
        if (bad >= 0) { const bb = st.baris[bad]; return salahKolom(el.querySelector(`[data-b="${bad}"][data-f="${String(bb.Produk).trim() ? 'Qtt' : 'Produk'}"]`), `Baris ${bad + 1}: produk dan Qtt wajib diisi`); }   // 3.27
        const badRef = st.baris.findIndex((b) => b.rework && !refsOf(b).length);
        if (badRef >= 0) return toast(`Baris ${badRef + 1}: pilih batch reject asal`, 'bad');
        // peringatan seperti aplikasi A: data ganda & Qtt bukan kelipatan 25 (tidak untuk curah)
        const warn = [];
        st.baris.forEach((b, i) => {
          b._w = [];
          if (b.Line === 'CRH') return;
          const sl = b.Shift + '/' + b.Line, p = prodKey(b.Produk);
          const dup = all.filter((x) => x.tanggal === st.Tanggal && x.sl === sl && x.produk === p && x.jenis === b.JenisHasil);
          const dupForm = st.baris.filter((y, j) => j < i && y.Line !== 'CRH' && y.Shift + '/' + y.Line === sl && prodKey(y.Produk) === p && y.JenisHasil === b.JenisHasil);
          if (dup.length || dupForm.length) b._w.push(`Data ganda: ${p} ${fmt.date(st.Tanggal)} shift ${b.Shift} line ${b.Line} (${Data.JENIS[b.JenisHasil].short}) sudah ada`);
          if (toNum(b.Qtt) % SAK !== 0) b._w.push(`Qtt ${fmt.num(toNum(b.Qtt))} kg bukan kelipatan 25`);
          b._w.forEach((w) => warn.push(`Baris ${i + 1}: ${w}`));
        });
        if (warn.length && !(await confirmSheet('Periksa dulu', warn.join(' · '), 'Tetap simpan'))) return;
        const data = { Tanggal: st.Tanggal, baris: st.baris.map((b) => ({ Shift: b.Line === 'CRH' ? '' : b.Shift, Line: b.Line, Produk: prodKey(b.Produk), JenisHasil: b.JenisHasil,
          Qtt: toNum(b.Qtt), QC: b.QC, RefBatch: b.rework ? refsOf(b).join(',') : '', Keterangan: b.Keterangan, Peringatan: (b._w || []).length ? 'Tetap disimpan meski ada peringatan: ' + b._w.join('; ') : '' })) };
        await Sync.enqueue('produksi', data, `Produksi ${fmt.date(st.Tanggal)} · ${data.baris.length} batch · ${fmt.kg(data.baris.reduce((s, b) => s + b.Qtt, 0))}`);
        await DB.kv('draft_produksi', null);
        if (navigator.onLine) sukses('Produksi disimpan'); else toast('Tersimpan di HP. Akan dikirim saat ada sinyal', 'ok');   // 3.27
        location.hash = '#/produksi?tab=qc';
      }
    };
    render();
  }

  // ================================================================ HALAMAN KEDATANGAN & TIER
  async function kedatanganPage(el, ctx) {
    const t = await DB.tables(T_KED);
    const f = Object.assign({ status: '', q: '' }, (await DB.kv('kedFilter')) || {});
    const pend = await pendingItems();
    const used = new Set((t.tierDiambil || []).map((x) => x.IDKedatangan + '|' + x.KodeTier));
    pend.filter((x) => x.type === 'laporan_harian').forEach((x) => (x.data.tim || []).forEach((tm) => tm.bagian.forEach((g) => (g.blok || []).forEach((k) => (k.tierDiambil || []).forEach((y) => used.add(y.IDKedatangan + '|' + y.KodeTier))))));
    const tierBy = Data.groupBy(t.tier.filter((x) => !Data.isDel(x)), (x) => x['ID Kedatangan']);
    const ked = t.kedatangan.filter((k) => !Data.isDel(k)).map((k) => {
      const tr = tierBy.get(k.ID) || [];
      const done = tr.filter((x) => String(x.Dikerjakan || '').trim() || used.has(k.ID + '|' + x['Kode tier'])).length;
      const kosong = tr.filter((x) => !(toNum(x['Berat (kg)']) > 0)).length;
      return { ...k, tr, done, kosong, berat: tr.reduce((s, x) => s + toNum(x['Berat (kg)']), 0) };
    }).sort((a, b) => String(b['Tanggal datang']).localeCompare(String(a['Tanggal datang'])) || String(b.ID).localeCompare(String(a.ID)));
    const q = prodKey(f.q);
    const list = ked.filter((k) => (!f.status || (f.status === 'Tuntas' ? k.done === k.tr.length && k.tr.length : f.status === 'Belum tuntas' ? k.done < k.tr.length : String(k.Status) === f.status)) &&
      (!q || prodKey(k.Bahan).includes(q) || String(k.Plat).toUpperCase().includes(q) || String(k.ID).toUpperCase().includes(q)));
    const M = isMaster();

    el.innerHTML = `<div class="view">
      <div class="view-head"><h1>Kedatangan Bahan</h1><p>Truk, tier/JB, status Ready/Pending, riwayat pengerjaan</p></div>
      <div class="stats">
        <div class="stat"><div class="lbl">Ready, belum tuntas</div><div class="val">${ked.filter((k) => k.Status === 'Ready' && k.done < k.tr.length).length}</div></div>
        <div class="stat ${ked.filter((k) => k.Status !== 'Ready').length ? 'warn' : ''}"><div class="lbl">Pending</div><div class="val">${ked.filter((k) => k.Status !== 'Ready').length}</div></div>
        <div class="stat ${ked.some((k) => k.kosong) ? 'bad' : ''}"><div class="lbl">Tier tanpa berat</div><div class="val">${ked.reduce((s, k) => s + k.kosong, 0)}</div></div>
      </div>
      ${ctx.user.peran === 'MASTER' ? `<div style="margin-bottom:12px"><a class="btn primary" href="#/input/kedatangan">${icon('plus')} Input kedatangan</a></div>` : ''}
      <div class="card">
        <div class="row2">
          <div class="field"><label>Cari bahan / plat / ID</label><input class="input" data-f="q" value="${esc(f.q)}"></div>
          <div class="field"><label>Status</label><select class="input" data-f="status">${['', 'Ready', 'Pending', 'Belum tuntas', 'Tuntas'].map((s) => `<option value="${s}" ${f.status === s ? 'selected' : ''}>${s || 'Semua'}</option>`).join('')}</select></div>
        </div>
        ${M ? `<div style="display:flex;gap:8px;margin:4px 0 10px;flex-wrap:wrap"><span class="small muted" style="align-self:center">Centang lalu:</span>
          <button class="btn sm" data-st="Ready">Jadikan Ready</button><button class="btn sm" data-st="Pending">Jadikan Pending</button></div>` : ''}
        ${list.length ? perBulanHtml(list, (k) => String(k['Tanggal datang'] || ''), (k) => `<div class="item" data-ked="${esc(k.ID)}" style="cursor:pointer">
          ${M ? `<input type="checkbox" class="kd-cb" value="${esc(k.ID)}" style="width:20px;height:20px" onclick="event.stopPropagation()">` : `<div class="ic">${icon('truck')}</div>`}
          <div class="body"><div class="t">${esc(k.Bahan)} · ${esc(k.Plat)}</div>
            <div class="s">${fmt.date(k['Tanggal datang'])} · ${k.tr.length} JB · ${fmt.kg(k.berat)} · dikerjakan ${k.done}/${k.tr.length}${k.kosong ? ` · <span style="color:var(--bad)">${k.kosong} tier tanpa berat</span>` : ''}</div></div>
          <div class="r"><span class="badge ${k.Status === 'Ready' ? 'ok' : 'warn'}">${esc(k.Status || 'Pending')}</span></div></div>`,
            (xs) => `${xs.length} truk · ${fmt.kg(xs.reduce((a, k) => a + k.berat, 0))}`)   /* 3.16: per bulan */
          : emptyState('truck', 'Tidak ada kedatangan', 'Ubah filter atau input kedatangan baru.')}
      </div></div>`;

    el.oninput = el.onchange = async (e) => {
      const k = e.target.dataset.f;
      if (k) { f[k] = e.target.value; await DB.kv('kedFilter', f); if (e.type === 'change') App.refreshView(); }
    };
    el.onclick = async (e) => {
      const sb = e.target.closest('[data-st]');
      if (sb) {
        const ids = $$('.kd-cb:checked', el).map((c) => c.value);
        if (!ids.length) return toast('Centang kedatangan dulu', 'bad');
        if (sb.dataset.st === 'Ready') {
          const kos = ked.filter((k) => ids.includes(k.ID) && k.kosong);
          if (kos.length) return toast(`${kos.map((k) => k.ID).join(', ')} masih punya tier tanpa berat. Isi berat dulu.`, 'bad');
        }
        await Sync.enqueue('kedatangan_status', { ids, Status: sb.dataset.st }, `Status ${sb.dataset.st} · ${ids.length} kedatangan`);
        toast('Status disimpan', 'ok'); App.refreshView(); return;
      }
      const it = e.target.closest('[data-ked]');
      if (it) kedDetail(it.dataset.ked);
    };
  }

  async function kedDetail(id) {
    const t = await DB.tables(T_KED);
    const k = t.kedatangan.find((x) => x.ID === id); if (!k) return;
    const tr = t.tier.filter((x) => x['ID Kedatangan'] === id && !Data.isDel(x)).sort((a, b) => toNum(a.Urutan) - toNum(b.Urutan));
    const lap = {}; t.laporan.forEach((l) => { lap[l.IDLaporan] = l; });
    const tim = {}; t.tim.forEach((x) => { tim[x.IDTim] = x; });
    const blok = {}; t.blok.forEach((b) => { blok[b.IDBlok] = b; });
    const pakai = {};
    t.tierDiambil.filter((x) => x.IDKedatangan === id).forEach((x) => { const b = blok[x.IDBlok] || {}, tm = tim[b.IDTim] || {}, l = lap[tm.IDLaporan] || {};
      pakai[x.KodeTier] = `${fmt.date(l.Tanggal)} · tim ${esc(tm.NamaTim || '-')}`; });
    const hist = (t.riwayatTier || []).filter((r) => r['ID Kedatangan'] === id).sort((a, b) => String(b.Waktu || b.Tanggal).localeCompare(String(a.Waktu || a.Tanggal)));
    const M = isMaster();
    // 3.16: tier sebagai kotak 1A 1B 1C per baris + riwayat dikelompokkan per tanggal & kejadian
    const dk = new Set(tr.filter((x) => String(x.Dikerjakan || '').trim()).map((x) => String(x.Urutan)));
    const nLap = tr.filter((x) => pakai[x['Kode tier']]).length, nDk = tr.filter((x) => !pakai[x['Kode tier']] && String(x.Dikerjakan || '').trim()).length;
    const nKos = tr.filter((x) => !(toNum(x['Berat (kg)']) > 0)).length, nSisa = tr.length - nLap - nDk;
    const items = tr.map((x) => ({ kode: x['Kode tier'], x }));
    const cell = (y) => { const x = y.x, u = String(x.Urutan), kos = !(toNum(x['Berat (kg)']) > 0), pk = pakai[x['Kode tier']];
      const cls = pk ? 'lap' : dk.has(u) ? 'appa' : kos ? 'used' : '';
      const lbl = pk ? pk : dk.has(u) ? (String(x.Dikerjakan || '').trim() ? 'dikerjakan ' + fmt.date(x.Dikerjakan) : 'akan ditandai') : kos ? 'belum ditimbang' : 'sisa';
      return `<button type="button" class="tbox ${cls}" data-u="${esc(u)}" ${!M || pk ? 'disabled' : ''}><b>${esc(x['Kode tier'])}${kos ? '' : ' · ' + fmt.num(x['Berat (kg)'])}</b><small>${lbl}</small></button>`; };
    const drawGrid = (sh) => { $('#kdGrid', sh).innerHTML = tierGrid(items, cell, M); };
    const ringkasKode = (arr) => arr.length <= 4 ? arr.join(', ') : arr[0] + '–' + arr[arr.length - 1];
    const gm = new Map();
    hist.forEach((r) => { const key = [String(r.Tanggal).slice(0, 10), r.Aksi, r.Tim || '', r.Keterangan || ''].join('|');
      const g = gm.get(key) || { tgl: String(r.Tanggal).slice(0, 10), aksi: r.Aksi || '', tim: r.Tim || '', ket: r.Keterangan || '', oleh: r.Oleh || '', kode: [] };
      g.kode.push(r['Kode tier']); gm.set(key, g); });
    const grup = [...gm.values()];
    openSheet(`<h3>${esc(k.Bahan)} · ${esc(k.Plat)}</h3>
      <p class="small muted" style="margin-top:-6px">${esc(k.ID)} · datang ${fmt.date(k['Tanggal datang'])} · <span class="badge ${k.Status === 'Ready' ? 'ok' : 'warn'}">${esc(k.Status || 'Pending')}</span></p>
      ${k.Keterangan ? `<p class="small">${esc(k.Keterangan)}</p>` : ''}
      <div class="tb-legend small" style="margin:6px 0 8px"><span class="tbox-mini"></span> sisa ${nSisa} <span class="tbox-mini lap"></span> dipakai laporan ${nLap} <span class="tbox-mini appa"></span> dikerjakan ${nDk}${nKos ? ` <span class="tbox-mini used"></span> belum ditimbang ${nKos}` : ''}</div>
      <div id="kdGrid"></div>
      ${M ? '<p class="small muted" style="margin:6px 0 0">Ketuk tier (atau nomor baris) untuk menandai / membatalkan dikerjakan, lalu Simpan.</p>' : ''}
      ${M ? `<div class="row2" style="margin-top:10px;align-items:end"><div class="field"><label>Tanggal dikerjakan</label><input class="input" type="date" id="dkTgl" value="${todayISO()}" max="${todayISO()}"></div>
          <div class="field"><label>Tim / keterangan</label><input class="input" id="dkKet" placeholder="mis. produksi line 1"></div></div>
        <button class="btn block" id="dkSave">${icon('check')} Simpan tanda dikerjakan</button>
        <div class="row2" style="margin-top:8px"><button class="btn" id="kdUbah">${icon('note')} Ubah / berat</button><button class="btn danger" id="kdHapus">${icon('trash')} Hapus</button></div>` : ''}
      <h4 style="margin:14px 0 6px">Riwayat pengerjaan</h4>
      ${grup.length ? `<div class="list">${grup.map((g, i) => `<div class="item tap" data-hg="${i}"><div class="body"><div class="t">${fmt.date(g.tgl)} · ${esc(g.aksi)}</div>
        <div class="s">${esc(g.tim ? 'tim ' + g.tim + ' · ' : '')}${g.kode.length} tier · ${esc(ringkasKode(g.kode))}${g.ket ? ' · ' + esc(g.ket) : ''}</div></div><div class="r small muted">${esc(g.oleh)} ›</div></div>
        <div data-hgd="${i}" hidden class="small" style="padding:4px 12px 8px;border-left:3px solid var(--line)">${esc(g.kode.join(', '))}</div>`).join('')}</div>` : '<p class="small muted">Belum ada.</p>'}`, (sh) => {
      drawGrid(sh);
      sh.addEventListener('click', (e) => { const h = e.target.closest('[data-hg]'); if (h) { const d = sh.querySelector(`[data-hgd="${h.dataset.hg}"]`); if (d) d.hidden = !d.hidden; } });
      if (!M) return;
      sh.addEventListener('click', (e) => {
        const rw = e.target.closest('[data-row]');
        if (rw) { const us = tr.filter((x) => tierRow(x['Kode tier']) === +rw.dataset.row && !pakai[x['Kode tier']]).map((x) => String(x.Urutan));
          const all = us.every((u) => dk.has(u)); us.forEach((u) => (all ? dk.delete(u) : dk.add(u))); return drawGrid(sh); }
        const b = e.target.closest('[data-u]'); if (b && !b.disabled) { const u = b.dataset.u; if (dk.has(u)) dk.delete(u); else dk.add(u); drawGrid(sh); }
      });
      $('#dkSave', sh).onclick = async () => {
        const items = tr.filter((x) => !pakai[x['Kode tier']]).map((x) => ({ Urutan: String(x.Urutan), Dikerjakan: dk.has(String(x.Urutan)) }))
          .filter((x) => { const r = tr.find((y) => String(y.Urutan) === String(x.Urutan)); return !!String(r.Dikerjakan || '').trim() !== x.Dikerjakan; });
        if (!items.length) return toast('Tidak ada perubahan', 'bad');
        const tgl = $('#dkTgl', sh).value;
        if (items.some((x) => x.Dikerjakan) && tgl < String(k['Tanggal datang']).slice(0, 10)) return toast('Tanggal dikerjakan tidak boleh sebelum tanggal datang', 'bad');
        if (items.some((x) => x.Dikerjakan && !(toNum(tr.find((y) => String(y.Urutan) === String(x.Urutan))['Berat (kg)']) > 0))) return toast('Tier tanpa berat belum bisa ditandai dikerjakan', 'bad');
        await Sync.enqueue('tier_dikerjakan', { ID: id, Tanggal: tgl, items, Keterangan: $('#dkKet', sh).value.trim() }, `Tier dikerjakan · ${k.Bahan} ${k.Plat}`);
        closeSheet(); toast('Tersimpan', 'ok'); App.refreshView();
      };
      $('#kdUbah', sh).onclick = () => kedUbah(k, tr, pakai);
      $('#kdHapus', sh).onclick = () => {
        if (tr.some((x) => String(x.Dikerjakan || '').trim() || pakai[x['Kode tier']])) return toast('Sudah ada tier yang dikerjakan/dipakai, tidak bisa dihapus', 'bad');
        openSheet(`<h3>Hapus kedatangan?</h3><p class="muted">${esc(k.ID)} · ${esc(k.Bahan)} · ${esc(k.Plat)}. Ditandai Dihapus, tercatat di Histori.</p>
          <div class="field"><label>Alasan <span class="muted">(opsional)</span></label><input class="input" id="khAl"></div>
          <div class="row2"><button class="btn" onclick="closeSheet()">Batal</button><button class="btn primary danger" id="khOk">Hapus</button></div>`, (s2) => {
          $('#khOk', s2).onclick = async () => { const al = $('#khAl', s2).value.trim();
            const it = await Sync.enqueue('kedatangan_hapus', { ID: id, Alasan: al }, `Hapus kedatangan ${k.ID}`, { tunda: TUNDA_HAPUS }); closeSheet(); toastUrungkan('Kedatangan ditandai dihapus', [it]); App.refreshView(); };
        });
      };
    });
  }

  function kedUbah(k, tr, pakai) {
    const tambah = [];
    const render = (sh) => {
      $('#kuTambah', sh).innerHTML = tambah.map((b, i) => `<div class="row2" style="grid-template-columns:72px 1fr;margin-bottom:6px"><span class="badge" style="justify-self:center;align-self:center">baru</span>
        <input class="input" type="number" inputmode="decimal" data-tb="${i}" value="${esc(b)}" placeholder="Berat kg"></div>`).join('');
    };
    openSheet(`<h3>Ubah kedatangan</h3><p class="small muted">${esc(k.ID)}</p>
      <div class="row2"><div class="field"><label>Tanggal datang</label><input class="input" type="date" id="kuTgl" value="${esc(String(k['Tanggal datang']).slice(0, 10))}" max="${todayISO()}"></div>
        <div class="field"><label>Plat</label><input class="input" id="kuPlat" value="${esc(k.Plat)}"></div></div>
      <div class="field"><label>Bahan</label><input class="input" id="kuBahan" value="${esc(k.Bahan)}"></div>
      <div class="field"><label>Keterangan</label><input class="input" id="kuKet" value="${esc(k.Keterangan || '')}"></div>
      <h4 style="margin:10px 0 6px">Berat tier</h4>
      ${tr.map((x) => `<div class="row3" style="grid-template-columns:72px 1fr 44px;align-items:center;margin-bottom:6px"><b style="text-align:center">${esc(x['Kode tier'])}</b>
        <input class="input" type="number" inputmode="decimal" data-u="${esc(x.Urutan)}" value="${toNum(x['Berat (kg)']) > 0 ? toNum(x['Berat (kg)']) : ''}" placeholder="wajib">
        ${!String(x.Dikerjakan || '').trim() && !pakai[x['Kode tier']] ? `<label title="hapus tier"><input type="checkbox" data-h="${esc(x.Urutan)}"> ${icon('trash')}</label>` : '<span></span>'}</div>`).join('')}
      <div id="kuTambah"></div>
      <button class="btn sm ghost" id="kuAdd">${icon('plus')} Tambah tier</button>
      <button class="btn primary block" id="kuSave" style="margin-top:12px">${icon('check')} Simpan</button>`, (sh) => {
      render(sh);
      sh.oninput = (e) => { if (e.target.dataset.tb !== undefined) tambah[+e.target.dataset.tb] = e.target.value; };
      $('#kuAdd', sh).onclick = () => { tambah.push(''); render(sh); };
      $('#kuSave', sh).onclick = async () => {
        const berat = {}; let kosong = false;
        $$('[data-u]', sh).forEach((i) => { const h = $(`[data-h="${i.dataset.u}"]`, sh); if (h && h.checked) return;
          const v = toNum(i.value); const r = tr.find((x) => String(x.Urutan) === i.dataset.u);
          if (!(v > 0)) kosong = true; else if (v !== toNum(r['Berat (kg)'])) berat[i.dataset.u] = v; });
        if (kosong) return toast('Berat semua tier wajib diisi (atau centang hapus untuk tier yang salah)', 'bad');
        if (tambah.some((b) => !(toNum(b) > 0))) return toast('Berat tier tambahan wajib diisi', 'bad');
        const hapus = $$('[data-h]:checked', sh).map((c) => c.dataset.h);
        if (hapus.length >= tr.length && !tambah.length) return toast('Minimal satu tier harus tersisa', 'bad');
        const ubah = { 'Tanggal datang': $('#kuTgl', sh).value, Plat: $('#kuPlat', sh).value.trim().toUpperCase(), Bahan: prodKey($('#kuBahan', sh).value), Keterangan: $('#kuKet', sh).value };
        await Sync.enqueue('kedatangan_ubah', { ID: k.ID, ubah, berat, tambah: tambah.map(toNum), hapus }, `Ubah kedatangan ${k.ID}`);
        closeSheet(); toast('Perubahan disimpan', 'ok'); App.refreshView();
      };
    });
  }

  // ================================================================ HISTORI (Master)
  async function histori(el, ctx) {
    const rows = (await DB.table('histori')).slice().sort((a, b) => String(b.Waktu).localeCompare(String(a.Waktu)));
    const q = String(ctx.query.q || '').toLowerCase();
    const list = rows.filter((r) => !q || [r.Aksi, r.Data, r.Detail, r.Oleh].join(' ').toLowerCase().includes(q));
    el.innerHTML = `<div class="view"><div class="view-head"><h1>Histori</h1><p>Catatan perubahan data · disimpan 30 hari, yang lebih lama dihapus otomatis setiap malam</p></div>
      <div class="card"><div class="field"><label>Cari</label><input class="input" id="hq" value="${esc(ctx.query.q || '')}" placeholder="mis. Hapus, ZNCU, KD-261210"></div>
      <div class="small muted" style="margin-bottom:8px">${list.length} catatan</div>
      ${list.length ? `<div class="list" id="hList">${list.map((r) => `<div class="item"><div class="body"><div class="t">${esc(r.Aksi)} · ${esc(r.Data)}</div>
        <div class="s">${esc(r.Waktu)} · ${esc(r.Oleh || '')}</div>${r.Detail ? `<div class="s">${esc(r.Detail)}</div>` : ''}</div></div>`).join('')}</div>` : emptyState('list', 'Belum ada histori', '')}
      </div></div>`;
    moreDom($('#hList', el), '.item', 10);   // 3.16: 10 baris + Tampilkan 10 lagi
    $('#hq', el).onchange = (e) => { const v = e.target.value.trim(); location.hash = '#/histori' + (v ? '?q=' + encodeURIComponent(v) : ''); };
  }

  return { page, detail, form, kedatanganPage, kedDetail, histori, stikerSheet };
})();
