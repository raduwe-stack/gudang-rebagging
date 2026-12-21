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
    'Reject dialihkan': 'bad', 'FG siap kirim': 'ok', 'Dialihkan ke FG': 'warn'
  };
  const badge = (s) => `<span class="badge ${STATUS_CLS[s] || ''}">${esc(s)}</span>`;
  const iso30 = () => { const d = new Date(Date.now() - 29 * 864e5); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
  const SAK = 25;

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
  const stikerBeda = (b, s) => s && ((b.qc === 'PASS' && /M$/.test(s.kategori)) || (b.qc === 'REJECT' && /H$/.test(s.kategori)));

  // ================================================================ HALAMAN PRODUKSI & QC
  async function page(el, ctx) {
    const tab = ctx.query.tab || (isMaster() ? 'qc' : 'batch');
    const t = await DB.tables(T_PROD);
    const pend = await pendingItems();
    const all = Data.batches(t, pend);
    const stk = stikerMap(t);
    const tdk = tindakanMap(t, pend);
    const f = Object.assign({ dari: iso30(), sampai: todayISO(), q: '', status: '', jenis: '', stiker: '' }, (await DB.kv('prodFilter')) || {});
    const menunggu = all.filter((b) => b.status === 'Menunggu QC').sort((a, b) => a.tanggal.localeCompare(b.tanggal));
    const reject = all.filter((b) => b.qc === 'REJECT' && b.asal !== 'DIALIHKAN').sort((a, b) => b.tanggal.localeCompare(a.tanggal));
    const siap = all.filter((b) => b.bisaRebag);
    const q = prodKey(f.q);
    const list = all.filter((b) => b.tanggal >= f.dari && b.tanggal <= f.sampai && (!q || b.produk.includes(q) || b.id.toUpperCase() === q) &&
      (!f.status || b.status === f.status) && (!f.jenis || b.jenis === f.jenis) &&
      (!f.stiker || (f.stiker === 'BEDA' ? stikerBeda(b, lastStiker(stk[b.id])) : (stk[b.id] || []).some((s) => s.kategori === f.stiker))))
      .sort((a, b) => b.tanggal.localeCompare(a.tanggal) || a.sl.localeCompare(b.sl));

    const row = (b, check) => { const s = lastStiker(stk[b.id]);
      const td = tdk[b.id] && (tdk[b.id].pending || b.tindakan) ? tdk[b.id] : null;   // 3.20.1: tindakan yang sudah dibatalkan (koreksi QC) tidak ditampilkan
      return `<div class="item" data-batch="${esc(b.id)}" style="cursor:pointer">
        ${check ? `<input type="checkbox" class="qc-cb" value="${esc(b.id)}" style="width:20px;height:20px" onclick="event.stopPropagation()">` : `<div class="ic">${icon('layers')}</div>`}
        <div class="body"><div class="t">${esc(b.produk)} · ${fmt.num(b.qtt)} kg</div>
          <div class="s">${fmt.date(b.tanggal)} · ${esc(b.sl)} · ${esc(b.jenisLabel)}${b.tanda ? ' · ' + esc(b.tanda) : ''}${b.status === 'Siap rebagging' || b.ambil ? ' · sisa ' + fmt.num(b.sisa) : ''}
          ${s ? ` · stiker <b>${esc(s.kategori)}</b>` : ''}${stikerBeda(b, s) ? ' <span class="badge warn">cek stiker</span>' : ''}${b.pending ? ' · <i>antrean</i>' : ''}</div>
          ${td ? `<div class="s"><b>${esc(td.lbl)}</b>${td.ket ? ' · ' + esc(td.ket) : ''}${td.tgl ? ' · ' + fmt.date(td.tgl) : ''}${td.pending ? ' · <i>antrean</i>' : ''}</div>` : ''}</div>
        <div class="r">${badge(b.status)}</div></div>`; };
    const rjBelum = reject.filter((b) => b.status === 'Reject' && !(tdk[b.id] && tdk[b.id].pending)), rjSudah = reject.filter((b) => !rjBelum.includes(b));

    el.innerHTML = `<div class="view">
      <div class="view-head"><h1>Produksi & QC</h1><p>Batch hasil produksi · sisa & status dihitung otomatis</p></div>
      <div class="stats">
        <div class="stat ${menunggu.length ? 'warn' : ''}"><div class="lbl">Menunggu QC</div><div class="val">${menunggu.length}</div><div class="sub">${fmt.ton(menunggu.reduce((s, b) => s + b.qtt, 0))}</div></div>
        <div class="stat"><div class="lbl">Siap rebagging</div><div class="val">${siap.length}</div><div class="sub">${fmt.ton(siap.reduce((s, b) => s + b.sisa, 0))}</div></div>
        <div class="stat ${reject.filter((b) => b.status === 'Reject').length ? 'bad' : ''}"><div class="lbl">Reject belum ditindak</div><div class="val">${reject.filter((b) => b.status === 'Reject').length}</div><div class="sub">${reject.length} reject total</div></div>
      </div>
      ${isMaster() ? `<div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap"><a class="btn primary" href="#/input/produksi">${icon('plus')} Input produksi</a></div>` : ''}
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
          <p class="small muted" style="margin:8px 0 0">Centang beberapa batch lalu pilih tindakan; tanggal dan keterangan diisi sekali untuk semua. "Dialihkan ke FG" tetap per batch: ketuk batchnya.</p>` : ''}`
          : '<p class="small muted">Semua batch reject sudah ditindak.</p>'}
        ${rjSudah.length ? `<details style="margin-top:14px"><summary><b>Sudah ditindak (${rjSudah.length})</b></summary><div class="list" style="margin-top:8px">${rjSudah.map((b) => row(b)).join('')}</div></details>` : ''}
        <p class="small muted" style="margin:10px 0 0">Ketuk batch untuk melihat rincian. Baris reject tidak dihapus.</p>
      </div>` : `<div class="card">
        <div class="row2">
          <div class="field"><label>Dari</label><input class="input" type="date" data-f="dari" value="${esc(f.dari)}"></div>
          <div class="field"><label>Sampai</label><input class="input" type="date" data-f="sampai" value="${esc(f.sampai)}"></div>
        </div>
        <div class="field"><label>Cari produk atau ID batch</label><input class="input" data-f="q" value="${esc(f.q)}" placeholder="mis. ZNCU 10/15"></div>
        <div class="row3">
          <div class="field"><label>Status</label><select class="input" data-f="status"><option value="">Semua</option>${Object.keys(STATUS_CLS).map((s) => `<option ${f.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
          <div class="field"><label>Jenis hasil</label><select class="input" data-f="jenis"><option value="">Semua</option>${Object.entries(Data.JENIS).map(([k, v]) => `<option value="${k}" ${f.jenis === k ? 'selected' : ''}>${esc(v.short)}</option>`).join('')}</select></div>
          <div class="field"><label>Stiker lapangan</label><select class="input" data-f="stiker"><option value="">Semua</option>${['SBH', 'SBM', 'FGH', 'FGM'].map((s) => `<option ${f.stiker === s ? 'selected' : ''}>${s}</option>`).join('')}<option value="BEDA" ${f.stiker === 'BEDA' ? 'selected' : ''}>Beda dengan QC lab</option></select></div>
        </div>
        <div class="small muted" style="margin:4px 0 10px">${list.length} batch · ${fmt.ton(list.reduce((s, b) => s + b.qtt, 0))}</div>
        ${list.length ? `<div class="list">${list.slice(0, 300).map((b) => row(b)).join('')}</div>` : emptyState('search', 'Tidak ada batch', 'Ubah filter tanggal atau pencarian.')}
      </div>`}
    </div>`;

    el.onchange = el.oninput = async (e) => {
      const k = e.target.dataset.f;
      if (k) { f[k] = e.target.value; await DB.kv('prodFilter', f); if (e.type === 'change') App.refreshView(); return; }
      if (e.target.id === 'qcAll' || e.target.id === 'rjAll') $$('.qc-cb', el).forEach((c) => { c.checked = e.target.checked; });
    };
    el.onclick = async (e) => {
      const tb = e.target.closest('[data-tab]'); if (tb) { location.hash = '#/produksi?tab=' + tb.dataset.tab; return; }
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
      const rm = e.target.closest('[data-act=rjmassal]');
      if (rm) {
        const ids = $$('.qc-cb:checked', el).map((c) => c.value);
        if (!ids.length) return toast('Centang batch reject yang akan ditindak', 'bad');
        if (ids.some((id) => id.startsWith('antrean:'))) return toast('Ada batch yang belum terkirim. Tunggu sampai terkirim.', 'bad');
        return tindakanMassal(reject.filter((b) => ids.includes(b.id)), rm.dataset.p);
      }
      const it = e.target.closest('[data-batch]');
      if (it) detail(it.dataset.batch);
    };
  }

  /** 3.20: tindakan terakhir per batch (Riwayat QC jenis TINDAKAN + antrean kirim) → { lbl, ket, tgl, pending } */
  function tindakanMap(t, pend) {
    const LBL = { REWORK: 'Rework', DIALIHKAN: 'Dialihkan ke FG', 'UJI ULANG LOLOS': 'Uji ulang lolos', UJI_ULANG_LOLOS: 'Uji ulang lolos' };
    const m = {};
    (t.riwayatQc || []).filter((r) => String(r.Jenis).toUpperCase() === 'TINDAKAN')
      .sort((a, c) => String(a.Waktu || a.Tanggal).localeCompare(String(c.Waktu || c.Tanggal)))
      .forEach((r) => { const h = String(r.Hasil || '').toUpperCase(); m[r.IDBatch] = { lbl: LBL[h] || r.Hasil, ket: r.Keterangan || '', tgl: String(r.Tanggal || '').slice(0, 10) }; });
    (pend || []).filter((x) => x.type === 'tindakan_reject').forEach((x) => { const d = x.data || x.payload || {};
      if (d.IDBatch) m[d.IDBatch] = { lbl: LBL[d.Tindakan] || d.Tindakan, ket: d.Keterangan || '', tgl: d.Tanggal || '', pending: true }; });
    return m;
  }

  /** 3.20: Rework / Uji ulang lolos untuk beberapa batch sekaligus (satu item antrean per batch). */
  function tindakanMassal(bs, pilih) {
    const lbl = { UJI_ULANG_LOLOS: 'Uji ulang lolos', REWORK: 'Rework' }[pilih];
    openSheet(`<h3>${lbl} · ${bs.length} batch</h3>
      <div class="list" style="max-height:28vh;overflow:auto;margin-bottom:10px">${bs.map((b) => `<div class="item"><div class="body"><div class="t">${esc(b.produk)} · ${fmt.num(b.qtt)} kg</div><div class="s">${fmt.date(b.tanggal)} · ${esc(b.sl)}</div></div></div>`).join('')}</div>
      <div class="field"><label>Tanggal</label><input class="input" type="date" id="tmTgl" value="${todayISO()}" max="${todayISO()}"></div>
      <div class="field"><label>Keterangan ${pilih === 'UJI_ULANG_LOLOS' ? '(opsional)' : '(wajib, berlaku untuk semua)'}</label><textarea class="input" id="tmKet" placeholder="${pilih === 'REWORK' ? 'mis. Redryer' : 'mis. hasil resampling lab'}"></textarea></div>
      <div class="row2"><button class="btn" id="tmX">Batal</button><button class="btn primary" id="tmOk">${icon('check')} Simpan ${bs.length} batch</button></div>`, (sh) => {
      $('#tmX', sh).onclick = () => closeSheet();
      $('#tmOk', sh).onclick = async () => {
        const tgl = $('#tmTgl', sh).value, ket = $('#tmKet', sh).value.trim();
        if (!tgl) return toast('Isi tanggal', 'bad');
        if (pilih === 'REWORK' && !ket) return toast('Keterangan wajib diisi', 'bad');
        for (const b of bs) await Sync.enqueue('tindakan_reject', { IDBatch: b.id, Tindakan: pilih, Tanggal: tgl, Keterangan: ket }, `${lbl} · ${b.produk} ${fmt.date(b.tanggal)} ${b.sl}`);
        closeSheet(); toast(`${lbl} disimpan · ${bs.length} batch`, 'ok'); App.refreshView();
      };
    });
  }

  // ---------------------------------------------------------------- detail batch
  async function detail(id) {
    const t = await DB.tables(T_PROD);
    const pend = await pendingItems();
    const all = Data.batches(t, pend);
    const b = all.find((x) => x.id === id); if (!b) return toast('Batch tidak ditemukan', 'bad');
    const stk = stikerMap(t)[id] || [];
    const qc = (t.riwayatQc || []).filter((r) => r.IDBatch === id).sort((a, c) => String(a.Waktu || a.Tanggal).localeCompare(String(c.Waktu || c.Tanggal)));
    const ref = b.ref ? all.find((x) => x.id === b.ref) : null;
    const turunan = all.filter((x) => x.ref === id);
    const m = isMaster() && !b.pending;
    openSheet(`<h3>${esc(b.produk)} · ${fmt.num(b.qtt)} kg</h3>
      <p class="small muted" style="margin-top:-6px">${fmt.date(b.tanggal)} · ${esc(b.sl)} · ${esc(b.jenisLabel)}${b.tanda ? ' · ' + esc(b.tanda) : ''} · ID ${esc(b.id)}</p>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">${badge(b.status)}${b.qc ? `<span class="badge">QC ${esc(b.qc)}${b.tglQc ? ' · ' + fmt.date(b.tglQc) : ''}</span>` : ''}${b.lama ? '<span class="badge">dari aplikasi lama</span>' : ''}</div>
      <div class="stats" style="margin-bottom:8px"><div class="stat"><div class="lbl">Diambil rebagging</div><div class="val">${fmt.num(b.ambil)}</div></div><div class="stat"><div class="lbl">Sisa</div><div class="val">${fmt.num(b.sisa)}</div></div></div>
      ${b.ket ? `<p class="small"><b>Keterangan:</b> ${esc(b.ket)}</p>` : ''}${b.peringatan ? `<p class="small" style="color:var(--warn)">${esc(b.peringatan)}</p>` : ''}
      ${ref ? `<p class="small">Berasal dari batch reject <a href="#" data-open="${esc(ref.id)}">${fmt.date(ref.tanggal)} · ${esc(ref.sl)} · ${esc(ref.produk)}</a></p>` : ''}
      ${turunan.length ? `<p class="small">Turunan: ${turunan.map((x) => `<a href="#" data-open="${esc(x.id)}">${esc(x.asal === 'DIALIHKAN' ? 'dialihkan' : 'rework')} ${fmt.date(x.tanggal)} · ${esc(x.produk)} ${fmt.num(x.qtt)} kg</a>`).join(', ')}</p>` : ''}
      <h4 style="margin:12px 0 6px">Riwayat QC & tindakan</h4>
      ${qc.length ? `<div class="list">${qc.map((r, i) => `<div class="item"><div class="body"><div class="t">${esc(r.Jenis)} · ${esc(r.Hasil)}${String(r.Jenis).toUpperCase() === 'TINDAKAN' && qc.slice(i + 1).some((x) => String(x.Jenis).toUpperCase() === 'KOREKSI') ? ' <span class="badge">dibatalkan</span>' : ''}</div>
        <div class="s">${r.Tanggal ? fmt.date(r.Tanggal) : 'tanggal tidak tercatat'} · ${esc(r.Oleh || '')}${r.ProdukTujuan ? ' · ke ' + esc(r.ProdukTujuan) + ' ' + fmt.num(r.Jumlah) + ' kg' : ''}${r.Penyetuju ? ' · disetujui ' + esc(r.Penyetuju) : ''}</div>
        ${r.Keterangan ? `<div class="s">${esc(r.Keterangan)}</div>` : ''}</div></div>`).join('')}</div>` : '<p class="small muted">Belum ada.</p>'}
      <h4 style="margin:12px 0 6px">Diambil laporan & stiker lapangan</h4>
      ${stk.length ? `<div class="list">${stk.map((s) => `<div class="item"><div class="body"><div class="t">${s.lama ? 'Rebagging aplikasi A' : fmt.date(s.tanggal) + ' · tim ' + esc(s.tim)} · ${fmt.num(s.qtt)} kg${s.kategori ? ' · stiker <b>' + esc(s.kategori) + '</b>' : ''}</div>
        <div class="s">${esc(s.foreman)}${s.hitung ? '' : ' · riwayat aplikasi B (sudah termasuk di rebagging aplikasi A)'}</div></div></div>`).join('')}</div>` : '<p class="small muted">Belum diambil.</p>'}
      ${m ? `<div class="row2" style="margin-top:14px">
          <button class="btn" data-a="ubah">${icon('note')} Ubah data</button><button class="btn danger" data-a="hapus">${icon('trash')} Hapus</button></div>
        <button class="btn block" data-a="ubahqc" style="margin-top:8px">${icon('check')} Ubah status QC</button>
        ${b.qc === 'REJECT' && b.asal !== 'DIALIHKAN' && !b.tindakan ? `<button class="btn primary block" data-a="tindakan" style="margin-top:8px">${icon('alert')} Catat tindakan reject</button>` : ''}
        ${b.qc === 'REJECT' && b.tindakan === 'REWORK' ? `<p class="small muted" style="margin-top:8px">Hasil rework diinput lewat Input produksi → Hasil rework, pilih batch ini sebagai asal.</p>` : ''}` : ''}
      ${b.pending ? '<p class="small muted" style="margin-top:12px">Masih di antrean HP. Ubah/hapus bisa setelah terkirim.</p>' : ''}`, (sh) => {
      sh.onclick = (e) => {
        const o = e.target.closest('[data-open]'); if (o) { e.preventDefault(); detail(o.dataset.open); return; }
        const a = e.target.closest('[data-a]'); if (!a) return;
        if (a.dataset.a === 'ubah') ubahBatch(b);
        if (a.dataset.a === 'hapus') hapusBatch(b);
        if (a.dataset.a === 'tindakan') tindakan(b);
        if (a.dataset.a === 'ubahqc') ubahQc(b);
      };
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
      <div class="field"><label>Alasan / keterangan <span class="muted">(wajib bila mengubah QC yang sudah ada)</span></label><textarea class="input" id="qKet" placeholder="mis. salah input saat uji coba / hasil resampling lab"></textarea></div>
      <button class="btn primary block" id="qSave">${icon('check')} Simpan status QC</button>`, (sh) => {
      $('#qSeg', sh).onclick = (e) => { const q = e.target.closest('[data-q]'); if (!q || q.disabled) return; pilih = q.dataset.q; $$('#qSeg button', sh).forEach((x) => x.classList.toggle('on', x === q)); };
      $('#qSave', sh).onclick = async () => {
        if (pilih === now) return toast('Status tidak berubah', 'bad');
        const ket = $('#qKet', sh).value.trim();
        if (b.qc && !ket) return toast('Isi alasan perubahan QC', 'bad');
        const tgl = $('#qTgl', sh).value || todayISO();
        await Sync.enqueue('qc', { Tanggal: tgl, Koreksi: !!b.qc, items: [{ IDBatch: b.id, Hasil: pilih, Keterangan: ket }] }, `Ubah QC ${L[now]} → ${L[pilih]} · ${b.produk} ${fmt.date(b.tanggal)} ${b.sl}`);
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
      <div class="field"><label>Alasan</label><input class="input" id="hAl" placeholder="mis. salah input, dobel"></div>
      <div class="row2"><button class="btn" onclick="closeSheet()">Batal</button><button class="btn primary danger" id="hOk">Hapus</button></div>`, (sh) => {
      $('#hOk', sh).onclick = async () => {
        const al = $('#hAl', sh).value.trim(); if (!al) return toast('Isi alasan', 'bad');
        await Sync.enqueue('produksi_hapus', { IDBatch: b.id, Alasan: al }, `Hapus batch ${b.produk} ${fmt.date(b.tanggal)} ${b.sl}`);
        closeSheet(); toast('Batch ditandai dihapus', 'ok'); App.refreshView();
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
        <div class="field"><label>Keterangan ${pilih === 'UJI_ULANG_LOLOS' ? '(opsional)' : ''}</label><textarea class="input" id="tdKet" placeholder="${pilih === 'REWORK' ? 'mis. diolah ulang di line 3, oleh tim produksi' : pilih === 'DIALIHKAN' ? 'alasan dialihkan' : 'mis. hasil resampling lab'}"></textarea></div>`;
    };
    openSheet(`<h3>Tindakan batch reject</h3><p class="small muted">${esc(b.produk)} · ${fmt.date(b.tanggal)} · ${esc(b.sl)} · ${fmt.num(b.qtt)} kg</p>
      <div class="field"><label>Tanggal</label><input class="input" type="date" id="tdTgl" value="${todayISO()}" max="${todayISO()}"></div>
      <div class="seg" id="tdSeg" style="margin-bottom:10px"><button data-p="UJI_ULANG_LOLOS">Uji ulang lolos</button><button data-p="REWORK" class="on">Rework</button><button data-p="DIALIHKAN">Dialihkan ke FG</button></div>
      <div id="tdBody"></div>
      <button class="btn primary block" id="tdSave">${icon('check')} Simpan tindakan</button>`, (sh) => {
      render(sh);
      $('#tdSeg', sh).onclick = (e) => { const p = e.target.closest('[data-p]'); if (!p) return; pilih = p.dataset.p; $$('#tdSeg button', sh).forEach((x) => x.classList.toggle('on', x === p)); render(sh); };
      $('#tdSave', sh).onclick = async () => {
        const d = { IDBatch: b.id, Tindakan: pilih, Tanggal: $('#tdTgl', sh).value, Keterangan: $('#tdKet', sh).value.trim() };
        if (pilih !== 'UJI_ULANG_LOLOS' && !d.Keterangan) return toast('Keterangan wajib diisi', 'bad');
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
    const rejectOf = (p) => all.filter((b) => b.qc === 'REJECT' && b.tindakan === 'REWORK' && (!p || b.produk === prodKey(p))).sort((a, b) => a.tanggal.localeCompare(b.tanggal));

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
        ${b.rework ? `<div class="field"><label>Batch reject asal</label><select class="input" data-b="${i}" data-f="RefBatch"><option value="">— pilih —</option>${rj.map((x) => `<option value="${esc(x.id)}" ${b.RefBatch === x.id ? 'selected' : ''}>${fmt.date(x.tanggal)} · ${esc(x.sl)} · ${esc(x.produk)} · ${fmt.num(x.qtt)} kg</option>`).join('')}</select>
          <div class="small muted" style="margin-top:4px">${rj.length ? 'Urut dari yang terlama. Batch terlama dipilih otomatis bila laporan rework tidak menyebut batch.' : 'Tidak ada batch reject bertindakan rework untuk produk ini.'}</div></div>` : ''}
        <div class="field"><label>Keterangan</label><input class="input" data-b="${i}" data-f="Keterangan" value="${esc(b.Keterangan)}" placeholder="opsional"></div>
      </div>`;
    }
    el.oninput = el.onchange = (e) => {
      const d = e.target.dataset;
      if (d.k) { st[d.k] = e.target.value; save(); return; }
      if (d.b === undefined || !d.f) return;
      const b = st.baris[+d.b];
      if (d.f === 'rework') {
        b.rework = e.target.checked;
        if (b.rework && !b.RefBatch) b.RefBatch = (rejectOf(b.Produk)[0] || {}).id || '';
        if (!b.rework) b.RefBatch = '';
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
        if (bad >= 0) return toast(`Baris ${bad + 1}: produk dan Qtt wajib diisi`, 'bad');
        const badRef = st.baris.findIndex((b) => b.rework && !b.RefBatch);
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
          Qtt: toNum(b.Qtt), QC: b.QC, RefBatch: b.rework ? b.RefBatch : '', Keterangan: b.Keterangan, Peringatan: (b._w || []).length ? 'Tetap disimpan meski ada peringatan: ' + b._w.join('; ') : '' })) };
        await Sync.enqueue('produksi', data, `Produksi ${fmt.date(st.Tanggal)} · ${data.baris.length} batch · ${fmt.kg(data.baris.reduce((s, b) => s + b.Qtt, 0))}`);
        await DB.kv('draft_produksi', null);
        toast(navigator.onLine ? 'Produksi disimpan dan sedang dikirim' : 'Tersimpan di HP. Akan dikirim saat ada sinyal', 'ok');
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
          <div class="field"><label>Alasan</label><input class="input" id="khAl"></div>
          <div class="row2"><button class="btn" onclick="closeSheet()">Batal</button><button class="btn primary danger" id="khOk">Hapus</button></div>`, (s2) => {
          $('#khOk', s2).onclick = async () => { const al = $('#khAl', s2).value.trim(); if (!al) return toast('Isi alasan', 'bad');
            await Sync.enqueue('kedatangan_hapus', { ID: id, Alasan: al }, `Hapus kedatangan ${k.ID}`); closeSheet(); toast('Ditandai dihapus', 'ok'); App.refreshView(); };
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

  return { page, detail, form, kedatanganPage, histori };
})();
