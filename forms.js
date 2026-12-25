/* ============================================================
   FILE: forms.js — Form input cepat (Laporan harian, Kedatangan, Catatan)
   ------------------------------------------------------------
   - Isian otomatis tersimpan sebagai draf di HP (tidak hilang jika app tertutup).
   - Tombol Simpan → masuk antrean offline → dikirim otomatis saat online.
   ============================================================ */
const Forms = (() => {

  // ---------------------------------------------------------------- util path
  const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
  /** 3.23: sortir sak FG per produk. Draf lama (satu total tanpa produk) jadi satu baris yang produknya harus dipilih. */
  function sortirNorm(st) {
    if (!Array.isArray(st.sortirFG)) { const lama = toNum((st.sortirIn || {}).SAK_FG_SABLON); st.sortirFG = lama > 0 ? [{ Prod: '', Lembar: String(lama) }] : []; }
    if (st.sortirIn) delete st.sortirIn.SAK_FG_SABLON;
    if (!st.sortirFG.length) st.sortirFG.push({ Prod: '', Lembar: '' });
    return st;
  }
  const sortirTotal = (st) => (st.sortirFG || []).reduce((s, x) => s + Math.max(0, Math.round(toNum(x.Lembar))), 0);
  function setPath(o, p, v) {
    const ks = p.split('.'); let a = o;
    for (let i = 0; i < ks.length - 1; i++) a = a[ks[i]];
    a[ks[ks.length - 1]] = v;
  }
  let draftTimer;
  const saveDraft = (key, state) => {
    if (key === 'draft_laporan') { state._diubah = Date.now(); DS.jadwal(state); }   // 3.11.0: ikut disimpan di server
    clearTimeout(draftTimer); draftTimer = setTimeout(() => DB.kv(key, state), 400);
  };

  /** 3.11.0: draft laporan baru disimpan juga di server (satu per akun) supaya bisa dilanjutkan di perangkat lain. */
  const perangkat = () => { const u = navigator.userAgent;
    return (/Android/i.test(u) ? 'HP Android' : /iPhone|iPad/i.test(u) ? 'iPhone/iPad' : /Windows/i.test(u) ? 'Laptop Windows' : /Mac/i.test(u) ? 'Mac' : /Linux/i.test(u) ? 'Linux' : 'Perangkat lain'); };
  const DS = {
    timer: null, pending: null,
    jadwal(st) { this.pending = st; clearTimeout(this.timer); this.timer = setTimeout(() => this.unggah(), 15000); },
    batal() { clearTimeout(this.timer); this.pending = null; },
    async unggah() {
      clearTimeout(this.timer);
      const st = this.pending; this.pending = null;
      if (!st) return;
      if (!navigator.onLine) { await DB.kv('draft_laporan_belum', true); return; }
      try {
        const r = await Api.call('draft', { aksi: 'simpan', isi: JSON.stringify(st), diubah: st._diubah, perangkat: perangkat() }, { timeout: 25000 });
        await DB.kv('draft_laporan_belum', false);
        if (r && r.ok === false) toast('Draft di perangkat lain lebih baru. Buka ulang form laporan untuk memakainya.', 'bad');
      } catch (e) { await DB.kv('draft_laporan_belum', true); }
    },
    async hapus() { this.batal(); await DB.kv('draft_laporan_belum', false);
      if (navigator.onLine) Api.call('draft', { aksi: 'hapus', diubah: Date.now(), perangkat: perangkat() }).catch(() => {}); },
    ambil() { return navigator.onLine ? Api.call('draft', { aksi: 'ambil' }, { timeout: 15000 }) : Promise.reject(new Error('offline')); }
  };
  window.addEventListener('hashchange', () => { if (DS.pending) DS.unggah(); });   // keluar dari form → langsung diunggah
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && DS.pending) DS.unggah(); });

  function datalist(id, items) {
    return `<datalist id="${id}">${items.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>`;
  }

  // ================================================================ LAPORAN HARIAN
  const newBlok = () => ({ Produk: '', QttBahan: '', QttHasil: '', Jenis: 'Produk jadi', KgSak: '', PesananKhusus: '' });
  const newBagian = (n) => ({ Bagian: n, JamMulai: '07:00', JamSelesai: '16:00', IstirahatLembur: '', orang: [], blok: [newBlok()] });
  const newTim = (name) => ({ NamaTim: name, Divisi: '', Skema: '', Target: '', Inner: '', InnerJumlah: '', Forklift: '', AlasanSkema: '', SakPolos: '', SakPolosJumlah: '', bagian: [newBagian(1)] });
  const newLaporan = () => ({ Tanggal: todayISO(), Status: 'Final', tim: [newTim('A')], rusak: {}, sortirIn: {}, sortirFG: [{ Prod: '', Lembar: '' }] });   // 3.11.0: rusak/sortirIn ikut (tombol Kosongkan dulu error)

  // 3.7.0: losses = bahan − hasil − disimpan (simpanan belum dihitung losses sampai dihapus Master)
  function blokCalc(k) {
    const b = toNum(k.QttBahan), h = toNum(k.QttHasil), s = toNum(k.SisaSimpan);
    const ex = b > 0 && h > b + 0.001 ? h - b : 0;   // 3.13.1: excess dicatat, losses dihitung 0
    const loss = ex ? 0 : b - h - s;
    const sak = toNum(k.KgSak) ? h / toNum(k.KgSak) : 0;
    return { b, h, s, ex, loss, pct: b - s > 0 ? loss / (b - s) : 0, sak };
  }
  function totals(st) {
    let b = 0, h = 0, s = 0, ex = 0, orang = new Set();
    st.tim.forEach((t) => t.bagian.forEach((g) => {
      g.orang.forEach((o) => orang.add(o.Nama));
      g.blok.forEach((k) => { b += toNum(k.QttBahan); h += toNum(k.QttHasil); s += toNum(k.SisaSimpan); ex += blokCalc(k).ex; });
    }));
    const loss = b - h - s + ex;   // 3.13.1: excess tidak menutupi losses blok lain
    return { b, h, s, ex, loss, pct: b - s > 0 ? loss / (b - s) : 0, orang: orang.size };
  }
  const calcHtml = (c) => c.ex ? `<span>Excess <b>${fmt.kg(c.ex)}</b></span><span class="badge warn">${fmt.pct(c.ex / c.b, 2)}</span><span class="small muted">losses dihitung 0</span>${c.sak ? `<span>≈ <b>${fmt.num(Math.round(c.sak))}</b> sak</span>` : ''}` : `<span>Losses <b>${fmt.kg(c.loss)}</b></span><span class="${Data.lossBad(c.pct) ? 'badge bad' : 'badge ok'}">${fmt.pct(c.pct, 3)}</span>${c.s ? `<span>disimpan <b>${fmt.kg(c.s)}</b></span>` : ''}${c.sak ? `<span>≈ <b>${fmt.num(Math.round(c.sak))}</b> sak</span>` : ''}`;
  const isLainTim = (t) => t.Mode === 'lain' || !!String(t.PekerjaanTim || '').trim();   // 3.8.0: tim pekerjaan lain (tanpa produk)
  const hasBahanBaku = (t) => t.bagian.some((g) => g.blok.some((k) => String(k.Jenis || '').toLowerCase() === 'bahan baku'));
  /** 3.7.0: target tim dalam kg + status tercapai. Tim 2/1 ton: semua personel (kecuali pekerjaan lain) dihitung. */
  function timTargetInfo(t, tanggal) {
    const ton = Data.targetTon(t), kgOrang = ton >= 4 ? Data.targetFor(tanggal || todayISO()) : ton * 1000;
    const bag = ton < 4 ? t.bagian.map((g) => ({ ...g, orang: g.orang.map((o) => ({ ...o, Tipe: '' })) })) : t.bagian;
    const x = Data.timTarget(kgOrang, bag);
    const hasil = t.bagian.reduce((s, g) => s + g.blok.reduce((a, k) => a + toNum(k.QttHasil), 0), 0);
    return { ...x, ton, kgOrang, hasil, capai: x.kg > 0 && hasil >= x.kg - 0.001 };
  }

  async function laporan(el, boot, prefill, modeEdit) {
    // 3.3.0: mode edit (Master) memakai draf terpisah agar draf laporan baru tidak tertimpa
    const DK = modeEdit ? 'draft_edit_laporan' : 'draft_laporan';
    let st = prefill || (await DB.kv(DK)) || (modeEdit ? null : newLaporan());
    if (!st) { location.hash = '#/laporan'; return; }
    const qTgl = !modeEdit && !prefill && typeof App !== 'undefined' && App.ctx.query.tgl;   // 3.13: dari "Buka laporan"
    if (qTgl && /^\d{4}-\d{2}-\d{2}$/.test(qTgl) && st.Tanggal !== qTgl) { st.Tanggal = qTgl; st._diubah = Date.now(); }
    // daftar produk dibaca saat dipakai, supaya ikut terbarui jika data selesai dimuat setelah form dibuka
    const prodList = () => ((typeof App !== 'undefined' && App.ctx.boot) || boot).produk || [];
    // 3.19: nama tim = pilihan A–G + nama yang pernah dipakai; awalan "Tim " dibuang (tampilan sudah menulis "Tim …")
    const bersihTim = (s) => { const n = String(s || '').trim().replace(/^tim\s+/i, '').replace(/\s+/g, ' '); return n.length === 1 ? n.toUpperCase() : n; };
    const TIM_UTAMA = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
    const timOpts = TIM_UTAMA.concat([...new Set((boot.tim || []).map(bersihTim))]
      .filter((n) => n && !TIM_UTAMA.includes(n.toUpperCase())).sort((a, b) => a.localeCompare(b, 'id', { numeric: true })));
    // 3.0.0: pekerjaan karung yang masih buka (dipilih per baris produk), karung rusak, sortir
    const kerjaBuka = await Karung.terbuka().catch(() => []);
    // 3.6.0: stok akhir per produk (semua batch dijumlahkan); curah CRH diambil otomatis FIFO
    let stokB = [];
    const isCrh = (b) => String(b.line).toUpperCase() === 'CRH' || String(b.sl).toUpperCase().startsWith('CRH');
    const stokProduk = (P) => { const bs = stokB.filter((b) => b.produk === P && b.status === 'Siap rebagging');
      return { total: bs.reduce((s, b) => s + b.sisa, 0), n: bs.length, crh: bs.filter(isCrh).reduce((s, b) => s + b.sisa, 0) }; };
    let bahanB = [];   // 3.13: bahan baku dari kedatangan Ready yang masih punya tier
    const muatStok = async () => { try { const x = await terpakai(null); stokB = x.batches;
      const ked = {}; x.t.kedatangan.forEach((k) => { if (!Data.isDel(k) && String(k.Status).trim() === 'Ready') ked[k.ID] = k; });
      const per = {};
      x.t.tier.forEach((r) => { const kd = ked[r['ID Kedatangan']]; if (!kd || Data.isDel(r) || !(toNum(r['Berat (kg)']) > 0)) return;
        const id = r['ID Kedatangan'] + '|' + r['Kode tier']; if (x.tier.has(id) || String(r.Dikerjakan || '').trim()) return;
        const B = prodKey(kd.Bahan); const o = per[B] = per[B] || { nama: B, ked: new Set(), tier: 0, kg: 0 }; o.ked.add(kd.ID); o.tier++; o.kg += toNum(r['Berat (kg)']); });
      bahanB = Object.values(per).map((o) => ({ ...o, ked: o.ked.size })).sort((a, b) => a.nama.localeCompare(b.nama));
    } catch (e) { stokB = []; } };
    const bahanOpsi = (cur) => { const l = bahanB.slice(); const C = prodKey(cur || ''); if (C && !l.some((b) => b.nama === C)) l.unshift({ nama: C, ked: 0 }); return l; };
    st.rusak = st.rusak || {}; st.sortirIn = st.sortirIn || {}; sortirNorm(st);
    // 3.7.0: divisi per tim (Master), simpanan bahan, target 4/2/1 ton
    const me = ((typeof App !== 'undefined' && App.ctx.user) || {});
    const isMaster = me.peran === 'MASTER';
    let divisiList = Data.DIVISI.slice();
    try { (await DB.tables(['tim'])).tim.forEach((x) => { const v = String(x.Divisi || '').trim(); if (v && !divisiList.some((d) => d.toLowerCase() === v.toLowerCase())) divisiList.push(v); }); } catch (e) {}
    st.tim.forEach((t) => { const v = String(t.Divisi || '').trim(); if (v && !divisiList.some((d) => d.toLowerCase() === v.toLowerCase())) divisiList.push(v); });
    // 3.13: pilihan forklift / sak polos dari laporan sebelumnya
    const pilihanLalu = { Forklift: [], SakPolos: [] };
    try { const tt = (await DB.tables(['tim'])).tim; ['Forklift', 'SakPolos'].forEach((c) => { pilihanLalu[c] = [...new Set(tt.map((x) => String(x[c] || '').trim()).filter(Boolean))].sort(); }); } catch (e) {}
    let simpB = [];
    const muatSimpanan = async () => {
      try {
        const ts = await DB.tables(['laporan', 'tim', 'blok', 'simpananPakai', 'simpananHapus']);
        const pend = (await DB.all('outbox')).filter((x) => x.status === 'menunggu');
        simpB = Data.simpanan(ts, pend, st._editId);
      } catch (e) { simpB = []; }
    };
    /** Simpanan produk P yang masih bisa dipakai blok k (dikurangi pemakaian blok lain di form ini). */
    const simpananUntuk = (P, k) => {
      const lain = {};
      st.tim.forEach((t) => t.bagian.forEach((g) => g.blok.forEach((x) => { if (x !== k) (x.simpananPakai || []).forEach((y) => { lain[y.IDBlokAsal] = (lain[y.IDBlokAsal] || 0) + toNum(y.Qtt); }); })));
      return simpB.filter((x) => x.produk === P).map((x) => ({ ...x, sisa: Math.max(0, x.sisa - (lain[x.id] || 0)) })).filter((x) => x.sisa > 0.001);
    };
    const pakaiSimpanan = (k) => (k.simpananPakai || []).reduce((a, x) => a + toNum(x.Qtt), 0);
    const isProdukJadi = (k) => String(k.Jenis || 'Produk jadi').toLowerCase() !== 'bahan baku';
    function autoKerja(k) {
      if (!isProdukJadi(k)) { k.IDKerja = ''; return; }
      if (k.IDKerja && !kerjaBuka.some((x) => x.id === k.IDKerja)) k.IDKerja = '';   // pekerjaan sudah ditutup
      if (k.IDKerja || k._kerjaManual) return;
      const P = prodKey(k.Produk);
      const cocok = P ? kerjaBuka.filter((x) => x.produkRencana.split(',').map(prodKey).includes(P)) : [];
      if (cocok.length) k.IDKerja = cocok[0].id;   // 3.17: yang sesuai produk (teratas) langsung terpilih
      else if (kerjaBuka.length === 1) k.IDKerja = kerjaBuka[0].id;
    }

    // 3.3.0: satu tim per halaman (tab Tim A | Tim B | …)
    let aktif = Math.min(st._aktif || 0, st.tim.length - 1);
    const SKEMA = ['Borongan', 'Harian', 'Training'];
    const timTot = (t) => totals({ tim: [t] });
    function render() {
      st.tim.forEach((t) => t.bagian.forEach((g) => g.blok.forEach(autoKerja)));
      aktif = Math.max(0, Math.min(aktif, st.tim.length - 1)); st._aktif = aktif;
      const T = totals(st);
      el.innerHTML = `
      <div class="view form-wrap">
        <div class="view-head"><h1>${st._editId ? 'Edit Laporan' : 'Laporan Harian'}</h1><p>${st._editId ? `Mengganti ${esc(st._editId)} · foreman ${esc(st._foreman || '-')} · versi lama tetap tersimpan` : 'Rebagging per tim · tersimpan otomatis sebagai draf'}</p></div>
        ${st._catatan ? `<div class="card" style="border:1px solid var(--bad)"><b>Catatan Master:</b> ${esc(st._catatan)}</div>` : ''}
        ${st._editId ? `<div class="card" style="border:1px solid var(--warn)"><div class="field" style="margin:0"><label>${st._final ? 'Keterangan edit (wajib, laporan Final)' : 'Keterangan perbaikan (opsional)'}</label><input class="input" data-path="_alasan" value="${esc(st._alasan || '')}" placeholder="mis. hasil tim B salah ketik"></div></div>` : ''}
        ${datalist('dl-produk', prodList().map((p) => p.Produk))}
        <div class="card">
          <div class="row2">
            <div class="field"><label>Tanggal</label><input class="input" type="date" data-path="Tanggal" value="${esc(st.Tanggal)}" max="${todayISO()}"></div>
            <div class="field"><label>Status</label><div class="small muted" style="padding-top:10px">${st._editId ? (st._final ? 'Final · edit Master' : 'Perbaikan → kirim ulang') : 'Draft · tersimpan di HP sampai dikirim'}</div></div>
          </div>
        </div>
        <div class="tim-tabs">${st.tim.map((t, ti) => { const c = timTot(t);
          return `<button type="button" class="${ti === aktif ? 'on' : ''}" data-ttab="${ti}"><b>Tim ${esc(t.NamaTim || ti + 1)}</b><span>${isLainTim(t) ? esc(t.PekerjaanTim || 'pekerjaan lain') : c.h ? fmt.ton(c.h) : 'kosong'}</span></button>`; }).join('')}
          <button type="button" class="add" data-act="addTim">${icon('plus')} Tim</button></div>
        ${timHtml(st.tim[aktif], aktif)}
        ${st.tim.length > 1 ? `<div class="tim-nav">
          <button class="btn sm" data-ttab="${aktif - 1}" ${aktif === 0 ? 'disabled' : ''}>← Tim ${esc(st.tim[aktif - 1]?.NamaTim || '')}</button>
          <span class="small muted">Tim ${aktif + 1} dari ${st.tim.length}</span>
          <button class="btn sm" data-ttab="${aktif + 1}" ${aktif === st.tim.length - 1 ? 'disabled' : ''}>Tim ${esc(st.tim[aktif + 1]?.NamaTim || '')} →</button></div>` : ''}
        ${karungHtml()}
        <div class="card" id="lapTotals">${totalsHtml(T)}</div>
        <div class="form-actions">
          <button class="btn" data-act="reset">${icon('trash')}</button>
          <button class="btn primary block" data-act="save">${icon('check')} ${st._final ? 'Review & simpan' : 'Review & kirim'}</button>
        </div>
      </div>`;
    }
    function karungHtml() {
      return `<div class="card"><h3>Karung &amp; sortir</h3>
        ${kerjaBuka.length ? `<p class="small muted" style="margin:0 0 8px">Karung rusak hari ini per pekerjaan (lembar). Karung terpakai dihitung otomatis dari hasil.</p>
          ${kerjaBuka.map((x) => `<div class="field"><label>Rusak · ${esc(x.nama)} <span class="small muted">(sisa ${fmt.num(x.sisa)})</span></label>
            <input class="input" type="number" inputmode="numeric" data-path="rusak.${esc(x.id)}" value="${esc(st.rusak[x.id] || '')}" placeholder="0"></div>`).join('')}`
          : '<p class="small muted" style="margin:0 0 8px">Belum ada pekerjaan karung yang dibuka Master.</p>'}
        <p class="small" style="margin:6px 0 6px"><b>Sortir sak FG → sablon</b> <span class="small muted">(per produk, lembar)</span></p>
        ${st.sortirFG.length ? `<div class="sr-row sr-head"><label>Produk</label><label>Lembar</label><span></span></div>` : ''}
        ${st.sortirFG.map((x, i) => `<div class="sr-row"><input class="input" list="dl-produk" data-path="sortirFG.${i}.Prod" value="${esc(x.Prod || '')}" placeholder="mis. 10/10/10" autocomplete="off" aria-label="Produk">
          <input class="input" type="number" inputmode="numeric" data-path="sortirFG.${i}.Lembar" value="${esc(x.Lembar || '')}" placeholder="0" aria-label="Lembar">
          <button class="btn sm ghost" data-act="delSortir" data-i="${i}" title="Hapus baris">${icon('x')}</button></div>`).join('')}
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px"><button class="btn sm ghost" data-act="addSortir">${icon('plus')} Tambah produk</button>
          <span class="small">Total <b data-sortir-total>${fmt.num(sortirTotal(st))}</b> lembar</span></div>
        <div class="field"><label>Sortir sak bekas → produksi <span class="small muted">(lembar, tanpa BAST)</span></label><input class="input" type="number" inputmode="numeric" data-path="sortirIn.SAK_BEKAS_PRODUKSI" value="${esc(st.sortirIn.SAK_BEKAS_PRODUKSI || '')}" placeholder="lembar"></div>
        </div>`;
    }
    const totalsHtml = (T) => `<h3>Ringkasan</h3><div class="row3 small">
        <div><div class="muted">Bahan</div><b class="num">${fmt.kg(T.b)}</b></div>
        <div><div class="muted">Hasil</div><b class="num">${fmt.kg(T.h)}</b></div>
        <div><div class="muted">Losses</div><b class="num">${fmt.kg(T.loss)}</b> <span class="${Data.lossBad(T.pct) ? 'badge bad' : 'badge ok'}">${fmt.pct(T.pct, 3)}</span></div>
      </div><div class="small muted" style="margin-top:8px">${T.orang} orang hadir · target KPI losses maks. ${fmt.pct(Data.batasLosses(), 3)}</div>`;

    // 3.14: pilihan tetap seperti aplikasi B
    const FORKLIFT = ['D1', 'D2', 'L1', 'L2', 'L3', 'L4', 'L5'], ISI = ['25', '50'];
    const selOpsi = (opsi, cur, kosong = '—') => { const c = String(cur ?? '').trim(); const l = c && !opsi.includes(c) ? [c, ...opsi] : opsi;
      return `<option value="">${kosong}</option>` + l.map((o) => `<option value="${esc(o)}" ${o === c ? 'selected' : ''}>${esc(o)}</option>`).join(''); };
    /** 3.14: kartu tim ringkas: judul + ringkasan, Jenis kerja | Skema | Divisi (pilihan), bagian, lalu kotak Target/Forklift/Inner/Sak polos. */
    function timHtml(t, ti) {
      const p = `tim.${ti}`, c = timTot(t), lain = isLainTim(t);
      const nOrang = new Set(t.bagian.flatMap((g) => g.orang.map((o) => o.Nama))).size;
      const div = Data.divisiOf(t), utama = div === Data.UTAMA;   // 3.17: divisi lain tanpa skema & target
      const skemaOk = utama && !(Data.targetTon(t) < 4 && !lain);
      return `<div class="card tim-card">
        <div class="tim-hd"><div><b class="tim-nm">Tim ${esc(t.NamaTim || ti + 1)}</b> <span class="small muted">· ${esc(div)} · ${nOrang} orang${lain ? '' : ` · bahan ${fmt.kg(c.b)}`}</span></div>
          ${st.tim.length > 1 ? `<button class="icon-btn" data-act="delTim" data-i="${ti}" aria-label="Hapus tim">${icon('trash')}</button>` : ''}</div>
        <div class="row2">
          <div class="field"><label>Jenis kerja</label><select class="input" data-sel="mode" data-t="${ti}"><option value="produk" ${lain ? '' : 'selected'}>Rebagging</option><option value="lain" ${lain ? 'selected' : ''}>Pekerjaan lain</option></select></div>
          ${skemaOk ? `<div class="field"><label>Skema</label><select class="input" data-sel="skema" data-t="${ti}">${selOpsi(SKEMA, SKEMA.find((x) => x.toLowerCase() === String(t.Skema || '').toLowerCase()) || '', '— pilih —')}</select></div>` : ''}
          ${isMaster ? `<div class="field"><label>Divisi <span class="small muted">(Master)</span></label><select class="input" data-sel="divisi" data-t="${ti}">${divisiList.map((d) => `<option value="${esc(d)}" ${div.toLowerCase() === d.toLowerCase() ? 'selected' : ''}>${esc(d)}</option>`).join('')}<option value="__baru">+ Divisi lain…</option></select></div>` : ''}
        </div>
        ${div !== Data.UTAMA ? `<div class="small muted" style="margin:-4px 0 10px">Divisi ${esc(div)}: tidak masuk KPI &amp; target, stok tetap berkurang.</div>` : ''}
        ${lain ? `<div class="field"><label>Pekerjaan (wajib)</label><input class="input" data-path="tim.${ti}.PekerjaanTim" value="${esc(t.PekerjaanTim || '')}" placeholder="mis. sortir sak, bersih gudang"></div>
          <div class="small muted" style="margin:-4px 0 10px">Tanpa baris produk. Personel tercatat hadir sesuai skema, tidak masuk target &amp; KPI.</div>` : ''}
        ${t.bagian.map((g, gi) => bagianHtml(g, `${p}.bagian.${gi}`, ti, gi, t.bagian.length)).join('')}
        <div class="btn-row"><button class="btn sm ghost" data-act="addBagian" data-t="${ti}">${icon('plus')} Bagian (ganti jam/shift)</button></div>
        ${lain ? '' : `<div class="sub-card set-card">
          <div class="row2">
            ${utama ? targetSel(t, ti) : ''}
            <div class="field"><label>Forklift</label><select class="input" data-path="${p}.Forklift">${selOpsi(FORKLIFT, t.Forklift)}</select></div>
            <div class="field"><label>Inner (kg)</label><select class="input" data-path="${p}.Inner">${selOpsi(ISI, t.Inner)}</select></div>
            <div class="field"><label>Jumlah inner (ball)</label><input class="input" type="number" inputmode="numeric" data-path="${p}.InnerJumlah" value="${esc(t.InnerJumlah)}"></div>
            <div class="field"><label>Sak polos (kg)</label><select class="input" data-path="${p}.SakPolos">${selOpsi(ISI, t.SakPolos)}</select></div>
            <div class="field"><label>Jumlah sak polos</label><input class="input" type="number" inputmode="numeric" data-path="${p}.SakPolosJumlah" value="${esc(t.SakPolosJumlah)}"></div>
          </div>
          ${utama ? targetHtml(t, ti) : ''}</div>`}
        ${!utama || (Data.targetTon(t) < 4 && !hasBahanBaku(t)) ? '' : `<details class="more"><summary>Alasan skema</summary><div class="field"><label>Alasan skema</label><input class="input" data-path="${p}.AlasanSkema" value="${esc(t.AlasanSkema)}"></div></details>`}
      </div>`;
    }

    /** 3.7.0: Divisi per tim. Hanya Master yang memilih; tim divisi lain tidak masuk KPI & target, stok tetap berkurang. */
    function divisiHtml(t, ti) {
      const cur = Data.divisiOf(t);
      const note = cur !== Data.UTAMA ? `<div class="small muted" style="margin-top:6px">Divisi ${esc(cur)}: tidak masuk KPI &amp; target, stok tetap berkurang.</div>` : '';
      if (!isMaster) return cur !== Data.UTAMA ? `<div class="field"><label>Divisi</label><div><span class="badge">${esc(cur)}</span></div>${note}</div>` : '';
      return `<div class="field"><label>Divisi <span class="small muted">(diisi Master)</span></label>
        <div class="chips">${divisiList.map((d) => `<button type="button" class="chip ${cur.toLowerCase() === d.toLowerCase() ? 'on' : ''}" data-divisi="${esc(d)}" data-t="${ti}">${esc(d)}</button>`).join('')}
          <button type="button" class="chip" data-act="addDivisi" data-t="${ti}">${icon('plus')} Divisi lain</button></div>${note}</div>`;
    }
    /** 3.7.0: target ton/orang/hari. Produk: 4 (bawaan), bisa diturunkan ke 2/1 dengan keterangan. Bahan baku: wajib 2 atau 1. 3.14: berupa pilihan. */
    function targetSel(t, ti) {
      const bb = hasBahanBaku(t), ton = Data.targetTon(t), dipilih = String(t.Target || '') !== '';
      const opsi = (bb ? [2, 1] : [4, 2, 1]);
      const cur = opsi.includes(ton) && (!bb || dipilih) ? ton : '';   // 3.14.1: nilai di luar pilihan (mis. 4 ton di bahan baku) → minta dipilih, jangan tampil seolah 2 ton
      return `<div class="field"><label>Target per orang</label><select class="input" data-sel="target" data-t="${ti}">${cur === '' ? '<option value="" selected>— pilih —</option>' : ''}${opsi.map((v) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${v} ton</option>`).join('')}</select></div>`;
    }
    function targetHtml(t, ti) {
      const bb = hasBahanBaku(t), ton = Data.targetTon(t), dipilih = String(t.Target || '') !== '';
      const x = timTargetInfo(t, st.Tanggal);
      let info = '';
      if (x.orang) {
        info = `Target tim <b>${fmt.kg(x.kg)}</b> (${x.orang} × ${fmt.num(x.kgOrang)} kg${x.lembur ? ` + lembur ${fmt.num(x.lembur)} orang·jam` : ''}) · hasil <b>${fmt.kg(x.hasil)}</b>`;
        if (ton < 4) info += ` · ${x.capai ? '<span class="badge ok">tercapai → Harian</span>' : '<span class="badge warn">belum tercapai → Training</span>'}`;
        if (x.training || x.lain) info += `<div class="muted">${x.training ? `${x.training} training` : ''}${x.training && x.lain ? ' · ' : ''}${x.lain ? `${x.lain} pekerjaan lain` : ''} tidak dihitung target</div>`;
      }
      return `${bb && !(dipilih && ton < 4) ? '<div class="small" style="color:var(--warn)">Bahan baku: pilih target 2 atau 1 ton.</div>' : ''}
        ${ton < 4 ? '<div class="small muted">Skema tidak dipilih: target 2/1 ton tercapai → Harian, tidak tercapai → Training.</div>' : ''}
        ${ton < 4 && !bb ? `<div class="field" style="margin:4px 0 6px"><label>Keterangan target lebih rendah (wajib)</label><input class="input" data-path="tim.${ti}.AlasanSkema" value="${esc(t.AlasanSkema || '')}" placeholder="mis. FG perlu penanganan khusus (caking)"></div>` : ''}
        ${info ? `<div class="small" data-tinfo="${ti}">${info}</div>` : `<div data-tinfo="${ti}"></div>`}
        ${ton < 4 || (bb && dipilih) ? `<div class="small muted" style="margin-top:4px">Target 2/1 ton: tercapai → Harian, tidak → Training; tidak masuk KPI produktivitas.</div>` : ''}`;
    }

    function bagianHtml(g, p, ti, gi, n) {
      return `<div class="sub-card bag-card">
        <div class="hd"><span>Bagian ${gi + 1} · ${esc(g.JamMulai || '?')}–${esc(g.JamSelesai || '?')}${g.JamMulai && g.JamSelesai && g.JamSelesai < g.JamMulai ? ' (besok)' : ''}${g.JamMulai ? ' · Shift ' + Data.shiftNo(g.JamMulai) : ''}</span>
          <span class="small muted" style="font-weight:400">${g.orang.length} orang${n > 1 ? ` <button class="icon-btn" data-act="delBagian" data-t="${ti}" data-g="${gi}" aria-label="Hapus bagian">${icon('x')}</button>` : ''}</span></div>
        ${Data.jamLuar(g.JamMulai, g.JamSelesai) ? `<div class="row2">
          <div class="field"><label>Istirahat lembur (jam)</label><input class="input" type="number" inputmode="decimal" step="0.25" min="0" data-path="${p}.IstirahatLembur" value="${esc(g.IstirahatLembur ?? '')}" placeholder="1"></div>
          <div class="field"><label>Lembur efektif</label><div style="padding-top:10px"><b data-lembur="${p}">${fmt.num(Data.jamLembur(g))} jam</b> <span class="small muted">/ orang</span></div></div>
        </div>` : ''}
        <div class="chips orang-chips">
          ${g.orang.map((o, oi) => `<button type="button" class="chip on" data-act="orang" data-t="${ti}" data-g="${gi}" data-o="${oi}">${esc(o.Nama)}${String(o.Pekerjaan || '').trim() ? ` <small>(${esc(o.Pekerjaan)})</small>` : String(o.Tipe || '').toLowerCase() === 'training' ? ' <small>(Training)</small>' : ''}${Data.pulangAwal(g, o) ? ` <small>(pulang ${esc(o.JamPulang)})</small>` : ''} <span class="x" data-act="delOrang" data-t="${ti}" data-g="${gi}" data-o="${oi}">✕</span></button>`).join('')}
          ${g.orang.length ? '' : `<span class="small muted">${Data.divisiOf(st.tim[ti]) === Data.UTAMA ? 'Belum ada anggota.' : 'Anggota opsional untuk divisi lain.'}</span>`}
        </div>
        <button type="button" class="btn sm" data-act="pickOrang" data-t="${ti}" data-g="${gi}" style="margin-top:6px">${icon('users')} Ubah anggota &amp; jam</button>
        ${isLainTim(st.tim[ti]) ? '' : `${g.blok.map((k, ki) => blokHtml(k, `${p}.blok.${ki}`, ti, gi, ki, g.blok.length)).join('')}
        <button class="btn sm ghost" data-act="addBlok" data-t="${ti}" data-g="${gi}">${icon('plus')} Produk atau bahan</button>`}
      </div>`;
    }

    function blokHtml(k, p, ti, gi, ki, n) {
      const kc = blokCalc(k);
      const stok = isProdukJadi(k) && k.Produk.trim() ? (() => { const s0 = stokProduk(prodKey(k.Produk)); const auto = (k.batchDiambil || []).length && k.batchDiambil.every((x) => x._auto);
        return ` · stok akhir ${fmt.kg(s0.total)}${s0.crh ? ` (curah ${fmt.kg(s0.crh)}, <span class="badge ok">FIFO</span>)` : ''}${auto ? ' · diambil otomatis saat kirim' : ''}`; })() : '';
      return `<div class="blok-card">
        <div class="blok-hd"><div class="seg seg-jenis sm"><button type="button" data-jenis="Produk jadi" data-t="${ti}" data-g="${gi}" data-k="${ki}" class="${isProdukJadi(k) ? 'on' : ''}">Produk jadi</button><button type="button" data-jenis="Bahan baku" data-t="${ti}" data-g="${gi}" data-k="${ki}" class="${isProdukJadi(k) ? '' : 'on'}">Bahan baku</button></div>
          ${n > 1 ? `<a href="#" data-act="delBlok" data-t="${ti}" data-g="${gi}" data-k="${ki}" class="small" style="color:var(--bad)">hapus</a>` : ''}</div>
        ${isProdukJadi(k) ? `<div class="row2"><div class="field"><label>Produk (bahan)</label><input class="input" list="dl-produk" data-path="${p}.Produk" value="${esc(k.Produk)}" placeholder="mis. INABOR10" autocomplete="off"></div>
          <div class="field"><label>Jadi produk</label><input class="input" list="dl-produk" data-path="${p}.ProdukHasil" value="${esc(k.ProdukHasil || '')}" placeholder="kosong = sama" autocomplete="off"></div></div>`
          : `<select class="input" data-path="${p}.Produk" aria-label="Bahan baku"><option value="">— pilih bahan baku —</option>
            ${bahanOpsi(k.Produk).map((b) => `<option value="${esc(b.nama)}" ${prodKey(k.Produk) === b.nama ? 'selected' : ''}>${esc(b.nama)}${b.ked ? ` — ${b.ked} kedatangan · ${b.tier} tier (${fmt.num(b.kg)} kg)` : ''}</option>`).join('')}</select>`}
        ${sumberHtml(k, ti, gi, ki)}
        <div class="row3">
          <div class="field"><label>Bahan (kg)</label><input class="input" type="number" inputmode="decimal" data-path="${p}.QttBahan" value="${esc(k.QttBahan)}"></div>
          <div class="field"><label>Hasil (kg)</label><input class="input" type="number" inputmode="decimal" data-path="${p}.QttHasil" value="${esc(k.QttHasil)}"></div>
          <div class="field"><label>Disimpan (kg)</label><input class="input" type="number" inputmode="decimal" data-path="${p}.SisaSimpan" value="${esc(k.SisaSimpan || '')}" placeholder="0"></div>
        </div>
        <div class="calc" data-calc="${p}">${calcHtml(kc)}</div>
        <div class="field" data-exc="${p}" style="${kc.ex ? '' : 'display:none'}"><label>Keterangan excess <span class="small muted">(wajib: hasil lebih dari bahan)</span></label>
          <input class="input" data-path="${p}.KetExcess" value="${esc(k.KetExcess || '')}" placeholder="mis. berat tier lebih ringan dari isi sak" autocomplete="off"></div>
        ${simpananHtml(k, ti, gi, ki)}
        ${isProdukJadi(k) && kerjaBuka.length ? `<div class="field"><label>Karung dari pekerjaan</label><select class="input" data-path="${p}.IDKerja" data-kerja="1">
          <option value="">— tanpa karung FG —</option>
          ${(() => { const P = prodKey(k.Produk), cocok = (x) => !!P && String(x.produkRencana || '').split(',').map(prodKey).includes(P);   // 3.17: sesuai produk di atas
            const opt = (x) => `<option value="${esc(x.id)}" ${k.IDKerja === x.id ? 'selected' : ''}>${esc(x.nama)} · ${x.isi} kg/sak</option>`;
            const a = kerjaBuka.filter(cocok), b2 = kerjaBuka.filter((x) => !cocok(x));
            return a.length ? `<optgroup label="Sesuai produk">${a.map(opt).join('')}</optgroup>${b2.length ? `<optgroup label="Pekerjaan lain">${b2.map(opt).join('')}</optgroup>` : ''}` : kerjaBuka.map(opt).join(''); })()}</select>
          ${k.IDKerja && toNum(k.QttHasil) ? `<div class="small muted" style="margin-top:4px">≈ ${fmt.num(Math.round(toNum(k.QttHasil) / (kerjaBuka.find((x) => x.id === k.IDKerja) || { isi: 25 }).isi * 100) / 100)} lembar terpakai</div>` : ''}</div>` : ''}
        <div class="small muted blok-ft">${k.KgSak ? `${esc(k.KgSak)} kg/sak` : 'kg/sak belum diisi'}${k.ProdukHasil ? ` · jadi <b>${esc(prodKey(k.ProdukHasil))}</b>` : ''}${k.PesananKhusus ? ` · pesanan: ${esc(k.PesananKhusus)}` : ''}${stok}</div>
        <details class="more"><summary>Kg/sak, pesanan khusus</summary>
          <div class="row2">
            <div class="field"><label>Kg per sak</label><input class="input" type="number" inputmode="decimal" data-path="${p}.KgSak" value="${esc(k.KgSak)}"></div>
          </div>
          <div class="field"><label>Pesanan khusus</label><input class="input" data-path="${p}.PesananKhusus" value="${esc(k.PesananKhusus)}"></div>
        </details>
      </div>`;
    }

    /** 3.7.0: simpanan hari sebelumnya untuk produk ini (dipakai sebagai bahan). */
    function simpananHtml(k, ti, gi, ki) {
      const P = prodKey(k.Produk || ''); if (!P) return '';
      const ada = simpananUntuk(P, k), pk = k.simpananPakai || [];
      if (!ada.length && !pk.length) return '';
      const tot = ada.reduce((a, x) => a + x.sisa, 0);
      return `<div class="field"><label style="display:flex;justify-content:space-between;align-items:center">Simpanan dipakai
          <a href="#" data-act="pickSimpanan" data-t="${ti}" data-g="${gi}" data-k="${ki}" class="small">${pk.length ? 'ubah' : 'pakai'}</a></label>
        ${pk.length ? `<div class="chips">${pk.map((x) => `<span class="chip">${fmt.date(x.AsalTanggal)} · Tim ${esc(x.AsalTim)} · ${fmt.num(toNum(x.Qtt))}</span>`).join('')}</div>
          <div class="small muted" style="margin-top:6px">Termasuk dalam bahan. Sisa bahan diambil dari stok: ${fmt.kg(Math.max(0, toNum(k.QttBahan) - pakaiSimpanan(k)))}</div>`
          : `<div class="small muted">Ada simpanan ${esc(P)} ${fmt.kg(tot)} (${ada.length} catatan). Ketuk "pakai" jika dipakai hari ini.</div>`}</div>`;
    }
    function pickSimpanan(ti, gi, ki) {
      const k = st.tim[ti].bagian[gi].blok[ki];
      const P = prodKey(k.Produk || '');
      const ada = simpananUntuk(P, k);
      const cur = {}; (k.simpananPakai || []).forEach((x) => { cur[x.IDBlokAsal] = toNum(x.Qtt); });
      // simpanan yang sudah dipilih tetap tampil walau sisanya tidak terbaca lagi
      openSheet(`<h3>Simpanan ${esc(P)}</h3><p class="small muted">Centang simpanan yang dipakai hari ini. Jumlahnya ikut dihitung dalam bahan.</p>
        <div class="list">${ada.map((x, i) => `<div class="item"><input type="checkbox" data-i="${i}" ${cur[x.id] ? 'checked' : ''} style="width:22px;height:22px;flex:none">
          <div class="body"><div class="t">${fmt.date(x.tanggal)} · Tim ${esc(x.tim)}</div><div class="s">sisa ${fmt.kg(x.sisa)}</div></div>
          <div class="r"><input class="input" type="number" inputmode="decimal" data-q="${i}" value="${cur[x.id] || x.sisa}" style="width:110px"></div></div>`).join('') || '<p class="small muted">Tidak ada simpanan tersedia.</p>'}</div>
        <button class="btn primary block" id="sdone" style="margin-top:12px">Simpan pilihan</button>`, (sh) => {
        $('#sdone', sh).onclick = () => {
          const pilih = []; let err = '';
          $$('input[type=checkbox]:checked', sh).forEach((c) => { const i = +c.dataset.i, x = ada[i], q = toNum($(`[data-q="${i}"]`, sh).value);
            if (q <= 0) return; if (q > x.sisa + 0.001) err = `Simpanan ${fmt.date(x.tanggal)} tinggal ${fmt.kg(x.sisa)}`;
            pilih.push({ IDBlokAsal: x.id, Qtt: q, AsalTanggal: x.tanggal, AsalTim: x.tim, Bahan: P }); });
          if (err) return toast(err, 'bad');
          k.simpananPakai = pilih;
          const tot = pakaiSimpanan(k);
          if (tot > toNum(k.QttBahan)) k.QttBahan = String(tot);
          closeSheet(); saveDraft(DK, st); render();
        };
      });
    }
    /** 3.7.0: status personel: normal / Training / pekerjaan lain (dengan keterangan). */
    /** 3.13.1: pilihan jam per 30 menit setelah jam mulai dan sebelum jam selesai bagian (lewat tengah malam ikut). */
    function jamOpsiAntara(mulai, selesai) {
      const mn = (v) => { const m = String(v || '').match(/(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
      const a = mn(mulai), b = mn(selesai); if (a === null) return [];
      const dur = b === null ? 16 * 60 : ((b - a + 1440) % 1440 || 1440), out = [];
      for (let d = 30; d < dur; d += 30) { const x = (a + d) % 1440; out.push(String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0')); }
      return out;
    }
    function aturOrang(ti, gi, oi) {
      const o = st.tim[ti].bagian[gi].orang[oi];
      const lain = !!String(o.Pekerjaan || '').trim(), tr = String(o.Tipe || '').toLowerCase() === 'training';
      const mode0 = lain ? 'lain' : tr ? 'training' : 'normal';
      openSheet(`<h3>${esc(o.Nama)}</h3>
        <div class="seg" id="om">${[['normal', 'Ikut target'], ['training', 'Training'], ['lain', 'Pekerjaan lain']].map(([v, l]) => `<button type="button" data-m="${v}" class="${mode0 === v ? 'on' : ''}">${l}</button>`).join('')}</div>
        <p class="small muted" id="oh" style="margin:8px 0"></p>
        <div id="ol" ${mode0 === 'lain' ? '' : 'hidden'}>
          <div class="field"><label>Pekerjaan (wajib)</label><input class="input" id="op" value="${esc(o.Pekerjaan || '')}" placeholder="mis. bongkar truk, bersih gudang"></div>
          <div class="field"><label>Keterangan</label><input class="input" id="oa" value="${esc(o.Alasan || '')}"></div></div>
        <div class="field" style="margin-top:6px"><label>Jam pulang</label>${(() => { const g = st.tim[ti].bagian[gi]; const opsi = jamOpsiAntara(g.JamMulai, g.JamSelesai);
          return `<select class="input" id="opl"><option value="">Sesuai jam tim (${esc(g.JamSelesai || '-')})</option>${opsi.map((j) => `<option ${o.JamPulang === j ? 'selected' : ''}>${j}</option>`).join('')}</select>`; })()}
          <p class="small muted" style="margin:4px 0 0">Isi bila pulang awal. Target dan bagian hasilnya mengikuti jam kerja (0,5 ton/jam); pulang awal hanya catatan, tidak menurunkan KPI.</p></div>
        <div class="field" id="oplA" ${o.JamPulang ? '' : 'hidden'}><label>Alasan pulang (boleh kosong)</label><input class="input" id="opa" value="${esc(o.AlasanPulang || '')}" placeholder="mis. izin keluarga"></div>
        <button class="btn primary block" id="ok">Simpan</button>`, (sh) => {
        $('#opl', sh).onchange = (e) => { $('#oplA', sh).hidden = !e.target.value; };
        let m = mode0;
        const HINT = { normal: 'Dihitung dalam target tim.', training: 'Hadir, tidak dihitung target dan KPI produktivitas.', lain: 'Hadir tapi mengerjakan pekerjaan lain, tidak dihitung target.' };
        const upd = () => { $$('#om button', sh).forEach((b) => b.classList.toggle('on', b.dataset.m === m)); $('#ol', sh).hidden = m !== 'lain'; $('#oh', sh).textContent = HINT[m]; };
        upd();
        $('#om', sh).onclick = (e) => { const b = e.target.closest('[data-m]'); if (b) { m = b.dataset.m; upd(); } };
        $('#ok', sh).onclick = () => {
          if (m === 'lain') { const pk = $('#op', sh).value.trim(); if (!pk) return toast('Isi pekerjaannya', 'bad'); o.Pekerjaan = pk; o.Alasan = $('#oa', sh).value.trim(); if (o.Tipe === 'Training') o.Tipe = 'Harian'; }
          else { o.Pekerjaan = ''; o.Alasan = ''; o.Tipe = m === 'training' ? 'Training' : (o.Tipe === 'Training' ? (o.Skema || 'Borongan') : o.Tipe || 'Borongan'); }
          const jp = $('#opl', sh).value;   // 3.13.1: jam pulang per orang
          if (jp) { o.JamPulang = jp; o.AlasanPulang = $('#opa', sh).value.trim(); } else { delete o.JamPulang; delete o.AlasanPulang; }
          closeSheet(); saveDraft(DK, st); render();
        };
      });
    }
    function addDivisi(ti) {
      openSheet(`<h3>Divisi lain</h3><div class="field"><label>Nama divisi</label><input class="input" id="dv" placeholder="mis. Redryer"></div>
        <button class="btn primary block" id="dvok">Pakai</button>`, (sh) => {
        $('#dvok', sh).onclick = () => { const v = $('#dv', sh).value.trim(); if (!v) return;
          if (!divisiList.some((d) => d.toLowerCase() === v.toLowerCase())) divisiList.push(v);
          st.tim[ti].Divisi = Data.isUtama(v) ? '' : v; closeSheet(); saveDraft(DK, st); render(); };
      });
    }

    // ---- sumber bahan: batch produksi (Produk jadi) atau JB/tier kedatangan (Bahan baku)
    const isBahanBaku = (k) => String(k.Jenis || '').toLowerCase() === 'bahan baku';
    function sumberHtml(k, ti, gi, ki) {   // 3.14: satu-dua baris seperti aplikasi B
      const bb = isBahanBaku(k);
      const list = bb ? (k.tierDiambil || []) : (k.batchDiambil || []);
      const tot = bb ? list.reduce((s, x) => s + toNum(x.Berat), 0) : list.reduce((s, x) => s + toNum(x.QttDiambil), 0);
      const link = `<a href="#" data-act="pickSumber" data-t="${ti}" data-g="${gi}" data-k="${ki}" class="small">${list.length ? 'ubah' : bb ? 'pilih tier' : 'pilih batch'}</a>`;
      if (!list.length) return `<div class="sumber small muted">${bb ? 'Tier' : 'Batch'} belum dipilih, stok ${bb ? 'bahan' : 'produksi'} berkurang otomatis setelah dipilih. ${link}</div>`;
      let isi;
      if (bb) {
        const per = new Map(); list.forEach((x) => { const a = per.get(x.IDKedatangan) || { plat: x.Plat || x.IDKedatangan, tgl: x.TglDatang, t: [] }; a.t.push(x); per.set(x.IDKedatangan, a); });
        isi = [...per.values()].map((a) => `<div><span class="muted">${esc(a.plat)}${a.tgl ? ' · ' + fmt.date(a.tgl) : ''} (${a.t.length} tier · ${fmt.num(a.t.reduce((s, x) => s + toNum(x.Berat), 0))} kg)</span><br>${a.t.map((x) => `<b>${esc(x.KodeTier)}</b> ${fmt.num(toNum(x.Berat))}`).join(' · ')}</div>`).join('');
      } else isi = list.map((x) => `${fmt.date(x.Tanggal)} <b>${esc(x.Line)}</b> ${fmt.num(toNum(x.QttDiambil))}${x.Kategori ? ' ' + esc(x.Kategori) : ''}`).join(' · ');
      return `<div class="sumber small"><div style="display:flex;justify-content:space-between;gap:8px"><span class="muted">${list.length} ${bb ? 'tier' : 'batch'} · ${fmt.kg(tot)}</span>${link}</div>${isi}</div>`;
    }

    /** Jumlah yang sudah terpakai: data di sheet + antrean HP + isian lain di form ini. */
    async function terpakai(skip) {
      const t = await DB.tables(['produksi', 'batchDiambil', 'kedatangan', 'tier', 'tierDiambil', 'riwayatQc']);
      if (st._editId) {   // mode edit: ambilan versi lama dianggap sudah dilepas
        const tb = await DB.tables(['tim', 'blok']);
        const timL = new Set(tb.tim.filter((x) => x.IDLaporan === st._editId).map((x) => x.IDTim));
        const blokL = new Set(tb.blok.filter((x) => timL.has(x.IDTim)).map((x) => x.IDBlok));
        t.batchDiambil = t.batchDiambil.filter((x) => !blokL.has(x.IDBlok)); t.tierDiambil = t.tierDiambil.filter((x) => !blokL.has(x.IDBlok));
      }
      const pend = (await DB.all('outbox')).filter((x) => x.status === 'menunggu');
      const tier = new Set();
      t.tierDiambil.forEach((x) => tier.add(x.IDKedatangan + '|' + x.KodeTier));
      const lain = {};   // diambil blok lain di form ini, per IDBatch
      const addBlok = (k) => {
        (k.batchDiambil || []).forEach((x) => { if (x.IDBatch) lain[x.IDBatch] = (lain[x.IDBatch] || 0) + toNum(x.QttDiambil); });
        (k.tierDiambil || []).forEach((x) => tier.add(x.IDKedatangan + '|' + x.KodeTier));
      };
      pend.filter((x) => x.type === 'laporan_harian' || x.type === 'laporan_edit').forEach((x) => (x.data.tim || []).forEach((tm) => tm.bagian.forEach((g) => (g.blok || []).forEach((k) => (k.tierDiambil || []).forEach((y) => tier.add(y.IDKedatangan + '|' + y.KodeTier))))));
      st.tim.forEach((tm) => tm.bagian.forEach((g) => g.blok.forEach((k) => { if (k !== skip) addBlok(k); })));
      const batches = Data.batches(t, pend).map((b) => ({ ...b, sisa: Math.max(0, b.sisa - (lain[b.id] || 0)) }));
      return { t, tier, batches };
    }

    /** 3.13: pemilih sumber bahan seperti aplikasi B.
        Bahan baku: kotak tier per kedatangan (tersedia / dipilih / sudah dikerjakan / dipakai tim lain), Semua, pindah kedatangan.
        Produk jadi: per batch kotak 1 ton + sisa < 1 ton dipilih per 25 kg, stiker kategori per batch, Pilih semua. */
    async function pickSumber(ti, gi, ki) {
      const k = st.tim[ti].bagian[gi].blok[ki];
      if (!k.Produk.trim()) return toast(isBahanBaku(k) ? 'Pilih bahan baku dulu' : 'Isi nama produk dulu', 'bad');
      const P = prodKey(k.Produk);
      const { t, tier, batches } = await terpakai(k);
      // siapa yang memakai: tim di laporan lain (lewat blok → tim) dan tim lain di form ini
      const tb = await DB.tables(['blok', 'tim']).catch(() => ({ blok: [], tim: [] }));
      const timById = {}; tb.tim.forEach((x) => { timById[x.IDTim] = x.NamaTim; });
      const timByBlok = {}; tb.blok.forEach((x) => { timByBlok[x.IDBlok] = timById[x.IDTim]; });
      const diForm = {};
      st.tim.forEach((x) => x.bagian.forEach((g) => g.blok.forEach((b) => { if (b === k) return;
        (b.tierDiambil || []).forEach((y) => { diForm[y.IDKedatangan + '|' + y.KodeTier] = x.NamaTim; }); })));
      const kgSakHtml = `<div class="field" style="margin-top:10px"><label>Kg per sak</label><input class="input" type="number" inputmode="decimal" id="skg" value="${esc(k.KgSak || '')}" placeholder="${isBahanBaku(k) ? '50' : '25'}"></div>`;

      if (isBahanBaku(k)) {
        const kedL = t.kedatangan.filter((kd) => prodKey(kd.Bahan) === P && !Data.isDel(kd) && String(kd.Status).trim() === 'Ready')
          .sort((a, b) => String(a['Tanggal datang']).localeCompare(String(b['Tanggal datang'])));
        const pakaiLain = {}; t.tierDiambil.forEach((x) => { pakaiLain[x.IDKedatangan + '|' + x.KodeTier] = timByBlok[x.IDBlok] || 'laporan lain'; });
        const chosen = new Map((k.tierDiambil || []).map((x) => [x.IDKedatangan + '|' + x.KodeTier, x]));
        const info = kedL.map((kd) => {
          const tiers = t.tier.filter((x) => x['ID Kedatangan'] === kd.ID && !Data.isDel(x)).sort((a, b) => toNum(a.Urutan) - toNum(b.Urutan)).map((x) => {
            const id = kd.ID + '|' + x['Kode tier'], berat = toNum(x['Berat (kg)']);
            let state = 'ok', lbl = fmt.num(berat);
            if (chosen.has(id)) state = 'on';
            else if (diForm[id]) { state = 'form'; lbl = 'Tim ' + diForm[id]; }
            else if (pakaiLain[id]) { state = 'used'; lbl = pakaiLain[id] === 'laporan lain' ? 'dipakai' : 'Tim ' + pakaiLain[id]; }
            else if (String(x.Dikerjakan || '').trim()) { state = 'used'; lbl = fmt.date(x.Dikerjakan); }
            else if (!(berat > 0)) { state = 'used'; lbl = 'blm timbang'; }
            return { id, kode: x['Kode tier'], berat, state, lbl, kd };
          });
          return { kd, tiers, sisa: tiers.filter((x) => x.state === 'ok' || x.state === 'on').length, kg: tiers.filter((x) => x.state === 'ok' || x.state === 'on').reduce((a, x) => a + x.berat, 0) };
        }).filter((x) => x.tiers.length);
        if (!info.length) return toast(`Tidak ada kedatangan ${P} berstatus Ready`, 'bad');
        const sel = new Set(chosen.keys());
        let cur = Math.max(0, info.findIndex((x) => x.tiers.some((y) => sel.has(y.id))));
        if (cur < 0 || !info[cur].sisa) cur = Math.max(0, info.findIndex((x) => x.sisa));
        const draw = (sh) => {
          const I = info[cur];
          $('#tkd', sh).innerHTML = info.map((x, i) => { const n = x.tiers.filter((y) => sel.has(y.id)).length;
            return `<button type="button" class="chip ${i === cur ? 'on' : ''}" data-kd="${i}">${esc(x.kd.Plat || x.kd.ID)}${n ? ` <b>${n}</b>` : ''}<small style="display:block">${fmt.date(x.kd['Tanggal datang'])} · sisa ${x.sisa}</small></button>`; }).join('');
          $('#tbody', sh).innerHTML = `<div class="tb-head"><b>${esc(I.kd.Plat || I.kd.ID)} · datang ${fmt.date(I.kd['Tanggal datang'])}</b><button type="button" class="btn sm" data-semua="1">Semua</button></div>
            <div class="small muted" style="margin:2px 0 8px">${I.tiers.filter((y) => y.state === 'used').length}/${I.tiers.length} tier sudah dikerjakan · tersedia ${I.sisa} (${fmt.kg(I.kg)})${I.kd.Supplier ? ' · ' + esc(I.kd.Supplier) : ''}</div>
            ${tierGrid(I.tiers, (y) => `<button type="button" class="tbox ${sel.has(y.id) ? 'on' : y.state === 'ok' ? '' : y.state}" data-tier="${esc(y.id)}" ${y.state === 'used' || y.state === 'form' ? 'disabled' : ''}><b>${esc(y.kode)}</b><small>${esc(y.lbl)}</small></button>`)}
            <p class="small muted" style="margin:6px 0 0">Ketuk nomor baris untuk memilih satu baris sekaligus.</p>
            <div class="tb-nav"><button type="button" class="btn sm" data-nav="-1" ${cur === 0 ? 'disabled' : ''}>← Sebelumnya</button><span class="small muted">Kedatangan ${cur + 1} dari ${info.length}</span><button type="button" class="btn sm" data-nav="1" ${cur === info.length - 1 ? 'disabled' : ''}>Berikutnya →</button></div>`;
          const semua = info.flatMap((x) => x.tiers).filter((y) => sel.has(y.id));
          $('#ttot', sh).innerHTML = `<b>${semua.length} tier · ${fmt.kg(semua.reduce((a, y) => a + y.berat, 0))}</b> dipilih`;
        };
        openSheet(`<h3>Pilih tier · ${esc(P)}</h3>
          <p class="small muted" style="margin-top:0">Ketuk tier yang dikerjakan. Qtt bahan terisi otomatis dari berat timbang. Satu baris boleh berisi beberapa kedatangan dengan bahan yang sama.</p>
          <div class="tb-legend small"><span class="tbox-mini"></span> tersedia (kg) <span class="tbox-mini on"></span> dipilih <span class="tbox-mini used"></span> sudah dikerjakan <span class="tbox-mini form"></span> dipakai tim lain di laporan ini</div>
          <div class="chips" id="tkd" style="margin:8px 0"></div>
          <div id="tbody"></div>
          ${kgSakHtml}
          <div id="ttot" style="margin:6px 0 10px"></div>
          <div class="row2"><button class="btn" id="sx">Batal</button><button class="btn primary" id="sdone">Simpan</button></div>`, (sh) => {
          sh.classList.add('side');   // 3.16: di laptop tampil sebagai panel di samping form
          draw(sh);
          sh.addEventListener('click', (e) => {
            const kd = e.target.closest('[data-kd]'); if (kd) { cur = +kd.dataset.kd; return draw(sh); }
            const nv = e.target.closest('[data-nav]'); if (nv) { cur = Math.max(0, Math.min(info.length - 1, cur + +nv.dataset.nav)); return draw(sh); }
            const sm = e.target.closest('[data-semua]');
            if (sm) { const bisa = info[cur].tiers.filter((y) => y.state === 'ok' || y.state === 'on'); const all = bisa.every((y) => sel.has(y.id)); bisa.forEach((y) => (all ? sel.delete(y.id) : sel.add(y.id))); return draw(sh); }
            const rw = e.target.closest('[data-row]');
            if (rw) { const bisa = info[cur].tiers.filter((y) => (y.state === 'ok' || y.state === 'on') && tierRow(y.kode) === +rw.dataset.row); const all = bisa.every((y) => sel.has(y.id)); bisa.forEach((y) => (all ? sel.delete(y.id) : sel.add(y.id))); return draw(sh); }
            const tbx = e.target.closest('[data-tier]'); if (tbx && !tbx.disabled) { const id = tbx.dataset.tier; if (sel.has(id)) sel.delete(id); else sel.add(id); return draw(sh); }
          });
          $('#sx', sh).onclick = () => closeSheet();
          $('#sdone', sh).onclick = () => {
            const ys = info.flatMap((x) => x.tiers).filter((y) => sel.has(y.id));
            k.tierDiambil = ys.map((y, n) => ({ IDKedatangan: y.kd.ID, KodeTier: y.kode, Urutan: n + 1, Bahan: y.kd.Bahan, Plat: y.kd.Plat, TglDatang: String(y.kd['Tanggal datang']).slice(0, 10), Berat: y.berat }));
            if (ys.length) k.QttBahan = ys.reduce((a, y) => a + y.berat, 0);
            const kg = $('#skg', sh).value; if (kg !== '') k.KgSak = kg;
            closeSheet(); saveDraft(DK, st); muatStok().then(render);
          };
        });
      } else {
        const chosen = new Map((k.batchDiambil || []).filter((x) => x.IDBatch).map((x) => [x.IDBatch, x]));
        const avail = batches.filter((x) => x.produk === P && (x.bisaRebag || chosen.has(x.id)))
          .sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.sl.localeCompare(b.sl));
        if (!avail.length) return toast(`Tidak ada batch ${k.Produk} yang lolos QC dan masih bersisa`, 'bad');
        const STIKER = ['', 'SBH', 'SBM', 'FGH', 'FGM'];
        // status per batch: n kotak 1 ton dipilih (set indeks) + sisa (kg) dipilih
        const S = avail.map((x) => {
          const full = Math.floor((x.sisa + 1e-6) / 1000), rem = Math.round((x.sisa - full * 1000) * 1000) / 1000;
          const c = chosen.get(x.id), q = c ? toNum(c.QttDiambil) : 0;
          const nOn = Math.min(full, Math.floor((q + 1e-6) / 1000));
          let rq = Math.round((q - nOn * 1000) * 1000) / 1000; if (rq > rem) rq = rem;
          return { x, full, rem, on: new Set([...Array(nOn).keys()]), remOn: rq > 0, remQ: rq > 0 ? rq : rem, kat: x.stiker || (c && c.Kategori) || '', ket: '' };   // 3.26: stiker otomatis dari batch
        });
        const qOf = (b) => b.on.size * 1000 + (b.remOn ? b.remQ : 0);
        const remOpsi = (b) => { const o = []; for (let v = 25; v < b.rem; v += 25) o.push(v); o.push(b.rem); if (!o.includes(b.remQ)) o.push(b.remQ); return [...new Set(o)].sort((a, c) => a - c); };
        const rowHtml = (b, i) => `<div class="bt-row" data-b="${i}">
            <div class="tb-head"><b>${fmt.date(b.x.tanggal)} · ${esc(b.x.sl)}</b>
              <span style="display:flex;align-items:center;gap:6px">${b.x.stikerAuto ? `<select class="input sm" data-kat="${i}" aria-label="Stiker" ${b.kat !== b.x.stiker ? 'style="border:2px solid #F39A1E"' : ''}>${STIKER.filter(Boolean).map((v) => `<option value="${v}" ${b.kat === v ? 'selected' : ''}>${v}</option>`).join('')}</select>
                ${b.kat !== b.x.stiker ? '<span class="badge warn">diubah</span>' : b.x.stikerDiubah && b.x.stiker !== b.x.stikerAuto ? '<span class="badge warn">diubah</span>' : '<span class="tag">otomatis</span>'}` : ''}</span>
              <span class="small muted">sisa ${fmt.num(b.x.sisa)}</span></div>
            ${b.x.izin > 0 ? '<div style="margin:4px 0"><span class="badge bad">Reject · boleh direbagging</span></div>' : ''}
            ${b.kat !== b.x.stiker ? `<div class="field" style="margin:8px 0 0"><label>Keterangan stiker <span style="color:var(--bad)">*wajib</span></label><input class="input" data-ket="${i}" value="${esc(b.ket)}" placeholder="mis. Stiker di sak ${esc(b.kat)}"><div class="small muted">Stiker batch sekarang: ${esc(b.x.stiker)}. Berlaku untuk seluruh batch.</div></div>` : ''}
            <div class="tbox-row">${[...Array(b.full).keys()].map((j) => `<button type="button" class="tbox ton ${b.on.has(j) ? 'on' : ''}" data-ton="${i}:${j}" aria-label="1 ton"></button>`).join('')}
              ${b.rem > 0 ? `<button type="button" class="tbox ton ${b.remOn ? 'on' : ''}" data-rem="${i}" aria-label="sisa"></button>
                <select class="input sm" data-remq="${i}">${remOpsi(b).map((v) => `<option value="${v}" ${v === b.remQ ? 'selected' : ''}>${fmt.num(v)}</option>`).join('')}</select><span class="small muted">kg</span>` : ''}</div>
            <button type="button" class="btn sm" data-bsemua="${i}" style="margin-top:6px">Semua</button></div>`;
        const tot = (sh) => { const n = S.filter((b) => qOf(b) > 0).length; $('#ttot', sh).innerHTML = `<b>${fmt.kg(S.reduce((a, b) => a + qOf(b), 0))}</b> dipilih${n ? ` · ${n} batch` : ''}`; };
        openSheet(`<h3>Pilih batch · ${esc(P)}</h3>
          <p class="small muted" style="margin-top:0">Batch lolos QC yang masih bersisa (sisa sudah dikurangi pengambilan yang belum direkap). Kotak = 1 ton; sisa di bawah 1 ton dipilih per 25 kg. Stiker terisi otomatis dari jenis produk dan hasil QC; ubah bila stiker di sak berbeda, dengan keterangan.</p>
          <button type="button" class="btn sm" id="bsAll">Pilih semua</button>
          <div id="blist" style="max-height:48vh;overflow:auto;margin-top:8px">${S.map(rowHtml).join('')}</div>
          ${kgSakHtml}
          <div id="ttot" style="margin:6px 0 10px"></div>
          <div class="row2"><button class="btn" id="sx">Batal</button><button class="btn primary" id="sdone">Simpan</button></div>`, (sh) => {
          const redraw = (i) => { const el = $(`[data-b="${i}"]`, sh); el.outerHTML = rowHtml(S[i], i); tot(sh); };
          tot(sh);
          sh.addEventListener('click', (e) => {
            const tn = e.target.closest('[data-ton]'); if (tn) { const [i, j] = tn.dataset.ton.split(':').map(Number); const b = S[i]; if (b.on.has(j)) b.on.delete(j); else b.on.add(j); return redraw(i); }
            const rm = e.target.closest('[data-rem]'); if (rm) { const b = S[+rm.dataset.rem]; b.remOn = !b.remOn; return redraw(+rm.dataset.rem); }
            const bs = e.target.closest('[data-bsemua]'); if (bs) { const i = +bs.dataset.bsemua, b = S[i]; const all = b.on.size === b.full && (b.rem <= 0 || (b.remOn && b.remQ === b.rem));
              if (all) { b.on.clear(); b.remOn = false; } else { b.on = new Set([...Array(b.full).keys()]); b.remOn = b.rem > 0; b.remQ = b.rem; } return redraw(i); }
            if (e.target.id === 'bsAll') { const all = S.every((b) => b.on.size === b.full && (b.rem <= 0 || b.remOn));
              S.forEach((b, i) => { if (all) { b.on.clear(); b.remOn = false; } else { b.on = new Set([...Array(b.full).keys()]); b.remOn = b.rem > 0; b.remQ = b.rem; } $(`[data-b="${i}"]`, sh).outerHTML = rowHtml(b, i); }); tot(sh); }
          });
          sh.addEventListener('change', (e) => {
            if (e.target.dataset.kat !== undefined) { const i = +e.target.dataset.kat; S[i].kat = e.target.value; redraw(i); }
            if (e.target.dataset.remq !== undefined) { const i = +e.target.dataset.remq; S[i].remQ = toNum(e.target.value); S[i].remOn = true; redraw(i); }
          });
          sh.addEventListener('input', (e) => { if (e.target.dataset.ket !== undefined) S[+e.target.dataset.ket].ket = e.target.value; });
          $('#sx', sh).onclick = () => closeSheet();
          $('#sdone', sh).onclick = async () => {
            // 3.26: stiker yang diubah berlaku untuk seluruh batch → dikirim terpisah dengan keterangan wajib
            const ubahStk = S.filter((b) => b.x.stikerAuto && b.kat && b.kat !== b.x.stiker);
            if (ubahStk.some((b) => !String(b.ket || '').trim())) return toast('Isi keterangan untuk stiker yang diubah', 'bad');
            for (const b of ubahStk) await Sync.enqueue('stiker', { IDBatch: b.x.id, Stiker: b.kat, Keterangan: b.ket.trim() }, `Ubah stiker ${P} ${fmt.date(b.x.tanggal)} ${b.x.sl}: ${b.x.stiker} → ${b.kat}`);
            k.batchDiambil = S.filter((b) => qOf(b) > 0).map((b) => ({ IDBatch: b.x.id, Tanggal: b.x.tanggal, Line: b.x.sl, Produk: P, QttDiambil: Math.round(qOf(b) * 1000) / 1000, SisaA: b.x.sisa, Kategori: b.kat }));
            if (k.batchDiambil.length) k.QttBahan = k.batchDiambil.reduce((a, x) => a + x.QttDiambil, 0);
            const kg = $('#skg', sh).value; if (kg !== '') k.KgSak = kg;
            closeSheet(); saveDraft(DK, st); muatStok().then(render);
          };
        });
      }
    }

    /** 3.13: pilihan jam per 30 menit (seperti aplikasi B). Nilai lama di luar kelipatan 30 tetap ditampilkan. */
    function jamSelect(path, cur, id) {
      const opsi = []; for (let h = 0; h <= 23; h++) for (const m of ['00', '30']) opsi.push(String(h).padStart(2, '0') + ':' + m);
      if (cur && !opsi.includes(cur)) opsi.push(cur);
      return `<select class="input" ${path ? `data-path="${path}"` : ''} ${id ? `id="${id}"` : ''}>${cur ? '' : '<option value="">Pilih jam</option>'}${opsi.sort().map((o) => `<option ${o === cur ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
    }

    /** 3.13: jendela Tambah tim / Ubah anggota & jam seperti aplikasi B: nama tim, jam, centang anggota hadir, tambah nama baru.
        ti = null → tim baru. Nama yang sudah dipakai tim lain hari ini ditandai. */
    function timSheet(ti, gi) {
      const baru = ti === null;
      const t = baru ? newTim('') : st.tim[ti], g = t.bagian[gi];
      const lama = new Map(g.orang.map((o) => [o.Nama, o]));
      const pilih = new Set(g.orang.map((o) => o.Nama));
      const diTim = {};   // nama → tim lain di laporan ini
      st.tim.forEach((x, xi) => { if (xi === ti) return; x.bagian.forEach((b) => b.orang.forEach((o) => { (diTim[o.Nama] = diTim[o.Nama] || new Set()).add(x.NamaTim); })); });
      const roster = (boot.roster || []).slice();
      const tambahan = [...new Set([...pilih, ...Object.keys(diTim)])].filter((n) => n && !roster.some((r) => r.Nama === n)).map((n) => ({ Nama: n, Tipe: lama.get(n)?.Tipe || 'Harian' }));
      let daftar = roster.concat(tambahan).sort((a, b) => a.Nama.localeCompare(b.Nama));
      const used = st.tim.map((x) => x.NamaTim);
      const namaAwal = baru ? (timOpts.find((o) => !used.includes(o)) || '') : t.NamaTim;
      const listHtml = (q) => daftar.filter((r) => !q || r.Nama.toLowerCase().includes(q.toLowerCase())).map((r) => {
        const lain = diTim[r.Nama] ? [...diTim[r.Nama]].filter(Boolean) : [];
        return `<label class="pick"><input type="checkbox" value="${esc(r.Nama)}" ${pilih.has(r.Nama) ? 'checked' : ''}><span>${esc(r.Nama)}${lain.length ? ` <span class="badge warn">di Tim ${esc(lain.join(', '))}</span>` : ''}</span><span class="small muted">${esc(r.Tipe || '')}</span></label>`; }).join('')
        || '<p class="muted small">Tidak ada nama cocok. Tambahkan di bawah.</p>';
      openSheet(`<h3>${baru ? 'Tambah tim' : `Tim ${esc(t.NamaTim)} · bagian ${gi + 1}`}</h3>
        <div class="field"><label>Nama tim</label>
          <div class="chips">${timOpts.map((o) => `<button type="button" class="chip ${o === namaAwal ? 'on' : ''}" data-tn="${esc(o)}" ${!baru && gi > 0 ? 'disabled' : ''}>${esc(o)}</button>`).join('')}${!baru && gi > 0 ? '' : `<button type="button" class="chip ${namaAwal && !timOpts.includes(namaAwal) ? 'on' : ''}" data-tnl>+ Lainnya</button>`}</div>
          <input class="input" id="tsn" value="${esc(namaAwal)}" placeholder="Ketik nama tim, mis. H" autocomplete="off" style="margin-top:8px" ${namaAwal && !timOpts.includes(namaAwal) ? '' : 'hidden'} ${!baru && gi > 0 ? 'disabled' : ''}></div>
        <div class="chips" id="tshift" style="margin-bottom:6px">${[['07:00', '16:00', 'Shift 1 · 07:00–16:00'], ['16:00', '01:00', 'Shift 2 · 16:00–01:00']].map(([m, x, l]) => `<button type="button" class="chip ${(g.JamMulai || '07:00') === m && (g.JamSelesai || '16:00') === x ? 'on' : ''}" data-sm="${m}" data-sx="${x}">${l}</button>`).join('')}</div>
        <div class="row2"><div class="field"><label>Jam mulai</label>${jamSelect('', g.JamMulai || '07:00', 'tsm')}</div>
          <div class="field"><label>Jam selesai</label>${jamSelect('', g.JamSelesai || '16:00', 'tss')}</div></div>
        <p class="small muted" style="margin:-4px 0 10px">Jam per 30 menit. Jam normal Shift 1 07:00–16:00, Shift 2 16:00–01:00 (9 jam termasuk istirahat 1 jam); kelebihannya dihitung lembur. Jam selesai lebih kecil dari jam mulai = lewat tengah malam.</p>
        <div class="field"><label>Anggota yang hadir (<span id="tsc">${pilih.size}</span>)</label>
          <input class="input" id="tsq" placeholder="Cari nama…" autocomplete="off" style="margin-bottom:8px">
          <div id="tsl" style="max-height:34vh;overflow:auto;border:1px solid var(--line);border-radius:12px;padding:0 10px">${listHtml('')}</div></div>
        <div class="row2"><input class="input" id="tsb" placeholder="Nama orang baru" autocomplete="off"><button class="btn" id="tsa">Tambah</button></div>
        <div class="row2" style="margin-top:14px"><button class="btn" id="tsx">Batal</button><button class="btn primary" id="tsok">Simpan</button></div>`, (sh) => {
        const cnt = () => { $('#tsc', sh).textContent = pilih.size; };
        sh.addEventListener('click', (e) => {
          if ($('#tsn', sh).disabled) return;
          const l = e.target.closest('[data-tnl]');
          if (l) { const inp = $('#tsn', sh); inp.hidden = false; inp.value = ''; $$('[data-tn],[data-tnl]', sh).forEach((x) => x.classList.toggle('on', x === l)); inp.focus(); return; }
          const c = e.target.closest('[data-tn]'); if (!c) return;
          $('#tsn', sh).value = c.dataset.tn; $('#tsn', sh).hidden = true; $$('[data-tn],[data-tnl]', sh).forEach((x) => x.classList.toggle('on', x === c)); });
        // 3.13.1: jam otomatis per shift, tetap bisa diubah lewat pilihan jam
        const tandaShift = () => $$('#tshift [data-sm]', sh).forEach((c) => c.classList.toggle('on', c.dataset.sm === $('#tsm', sh).value && c.dataset.sx === $('#tss', sh).value));
        $('#tshift', sh).onclick = (e) => { const c = e.target.closest('[data-sm]'); if (!c) return; e.stopPropagation(); $('#tsm', sh).value = c.dataset.sm; $('#tss', sh).value = c.dataset.sx; tandaShift(); };
        $('#tsm', sh).addEventListener('change', tandaShift); $('#tss', sh).addEventListener('change', tandaShift);
        $('#tsq', sh).oninput = (e) => { $('#tsl', sh).innerHTML = listHtml(e.target.value); };
        $('#tsl', sh).onchange = (e) => { const c = e.target; if (c.type !== 'checkbox') return; if (c.checked) pilih.add(c.value); else pilih.delete(c.value); cnt(); };
        $('#tsa', sh).onclick = () => {
          const n = $('#tsb', sh).value.trim().replace(/\s+/g, ' '); if (!n) return;
          const ada = daftar.find((r) => r.Nama.toLowerCase() === n.toLowerCase());
          const nama = ada ? ada.Nama : n;
          if (!ada) daftar = daftar.concat([{ Nama: n, Tipe: 'Harian' }]).sort((a, b) => a.Nama.localeCompare(b.Nama));
          pilih.add(nama); $('#tsb', sh).value = ''; $('#tsq', sh).value = ''; $('#tsl', sh).innerHTML = listHtml(''); cnt();
          toast(ada ? `${nama} dicentang` : `${nama} ditambahkan (nama baru, disetujui Master)`);
        };
        $('#tsx', sh).onclick = () => closeSheet();
        $('#tsok', sh).onclick = () => {
          const nama = bersihTim($('#tsn', sh).value);
          if (!nama) return toast('Pilih atau ketik nama tim', 'bad');
          if (st.tim.some((x, xi) => xi !== ti && x.NamaTim.toLowerCase() === nama.toLowerCase())) return toast(`Tim ${nama} sudah ada di laporan ini`, 'bad');
          const jm = $('#tsm', sh).value, js = $('#tss', sh).value;
          if (!jm || !js) return toast('Pilih jam mulai dan jam selesai', 'bad');
          const dur = Data.durasi(jm, js);
          if (!dur) return toast('Jam selesai tidak boleh sama dengan jam mulai', 'bad');
          if (dur > 16 * 60) return toast(`Lama kerja ${fmt.num(dur / 60)} jam, terlalu panjang. Periksa jam mulai dan selesai.`, 'bad');
          g.JamMulai = jm; g.JamSelesai = js;
          g.orang = [...pilih].map((n) => lama.get(n) || (() => { const r = daftar.find((x) => x.Nama === n) || {}; return { Nama: n, Tipe: r.Tipe || 'Harian', Skema: roster.some((x) => x.Nama === n) ? (r.Tipe || '') : '' }; })());
          if (!baru || gi === 0) t.NamaTim = nama;
          if (baru) { st.tim.push(t); aktif = st.tim.length - 1; }
          closeSheet(); saveDraft(DK, st); render();
          if (baru) toast(`Tim ${nama} ditambahkan`, 'ok');
        };
      });
    }

    function pickOrang(ti, gi) {
      const g = st.tim[ti].bagian[gi];
      const roster = boot.roster || [];
      const chosen = new Set(g.orang.map((o) => o.Nama));
      const listHtml = (q) => roster.filter((r) => !q || r.Nama.toLowerCase().includes(q.toLowerCase()))
        .map((r) => `<button type="button" class="chip ${chosen.has(r.Nama) ? 'on' : ''}" data-n="${esc(r.Nama)}" data-tp="${esc(r.Tipe || '')}">${esc(r.Nama)}</button>`).join('')
        || '<span class="muted small">Tidak ada nama cocok. Tambahkan manual di bawah.</span>';
      openSheet(`<h3>Pilih personel · Tim ${esc(st.tim[ti].NamaTim)}</h3>
        <input class="input" id="pq" placeholder="Cari nama…" autocomplete="off" style="margin-bottom:12px">
        <div class="chips" id="plist" style="max-height:40vh;overflow:auto">${listHtml('')}</div>
        <div class="row2" style="margin-top:14px"><input class="input" id="pmanual" placeholder="Nama manual"><button class="btn" id="padd">Tambah</button></div>
        <button class="btn primary block" id="pdone" style="margin-top:12px">Selesai (<span id="pcount">${chosen.size}</span> orang)</button>`, (sh) => {
        const sync = () => { $('#pcount', sh).textContent = chosen.size; };
        $('#pq', sh).oninput = (e) => { $('#plist', sh).innerHTML = listHtml(e.target.value); };
        $('#plist', sh).onclick = (e) => {
          const b = e.target.closest('[data-n]'); if (!b) return;
          const n = b.dataset.n;
          if (chosen.has(n)) { chosen.delete(n); g.orang = g.orang.filter((o) => o.Nama !== n); b.classList.remove('on'); }
          else { chosen.add(n); g.orang.push({ Nama: n, Tipe: b.dataset.tp || 'Borongan', Skema: b.dataset.tp || '' }); b.classList.add('on'); }
          sync();
        };
        $('#padd', sh).onclick = () => {
          const n = $('#pmanual', sh).value.trim(); if (!n || chosen.has(n)) return;
          chosen.add(n); g.orang.push({ Nama: n, Tipe: 'Harian', Skema: '' }); $('#pmanual', sh).value = ''; sync();
          toast(n + ' ditambahkan');
        };
        $('#pdone', sh).onclick = () => { closeSheet(); saveDraft(DK, st); render(); };
      });
    }

    /** 3.6.0: baris produk jadi yang belum memilih batch → ambil otomatis dari batch curah (CRH) produk itu, urut tanggal tertua.
        Baris yang batch-nya dipilih manual tidak disentuh. Pilihan otomatis dihitung ulang setiap kali simpan. */
    async function autoCurah() {
      st.tim.forEach((t) => t.bagian.forEach((g) => g.blok.forEach((k) => { if ((k.batchDiambil || []).length && k.batchDiambil.every((x) => x._auto)) k.batchDiambil = []; })));
      for (const t of st.tim.filter((x) => !isLainTim(x))) for (const g of t.bagian) for (const k of g.blok) {
        if (!isProdukJadi(k) || (k.batchDiambil || []).length || !k.Produk.trim()) continue;
        const P = prodKey(k.Produk);
        const { batches } = await terpakai(k);   // sudah dikurangi ambilan baris lain di form ini
        const crh = batches.filter((b) => b.produk === P && b.status === 'Siap rebagging' && isCrh(b) && b.sisa > 0).sort((a, b) => a.tanggal.localeCompare(b.tanggal));
        let perlu = toNum(k.QttBahan) - pakaiSimpanan(k); const ambil = [];   // 3.7.0: simpanan yang dipakai tidak diambil dari batch
        for (const b of crh) { if (perlu <= 0) break; const q = Math.min(perlu, b.sisa); ambil.push({ IDBatch: b.id, Tanggal: b.tanggal, Line: b.sl, Produk: P, QttDiambil: Math.round(q * 1000) / 1000, SisaA: b.sisa, Kategori: '', _auto: true }); perlu -= q; }
        k.batchDiambil = ambil;
        k._kurang = perlu > 0.001 && ambil.length ? perlu : 0;
      }
      saveDraft(DK, st);
    }

    /** 3.5.0: layar review sebelum kirim. Hasil: true = kirim, false = kembali mengedit. */
    async function review() {
      const bt = Data.batches(await DB.tables(['produksi', 'batchDiambil', 'riwayatQc']), (await DB.all('outbox')).filter((x) => x.status === 'menunggu'));
      const warn = [];
      const timRows = st.tim.map((t) => {
        if (isLainTim(t)) { const org = [...new Set(t.bagian.flatMap((g) => g.orang.map((o) => o.Nama)))];   // 3.8.0
          return `<div class="sub-card"><div class="hd"><span>Tim ${esc(t.NamaTim)} · ${esc(t.Skema || '')}</span><span class="small muted">${org.length} orang</span></div>
            <div class="small"><b>Pekerjaan lain:</b> ${esc(t.PekerjaanTim || '')} · tidak masuk target</div><div class="small muted">${esc(org.join(', '))}</div></div>`; }
        const c = timTot(t);
        const orang = [...new Set(t.bagian.flatMap((g) => g.orang.map((o) => o.Nama)))];
        const prod = t.bagian.flatMap((g) => g.blok.map((k) => {
          const P = prodKey(k.Produk), H = k.ProdukHasil && prodKey(k.ProdukHasil) !== P ? ' → ' + prodKey(k.ProdukHasil) : '';
          const nb = (isBahanBaku(k) ? k.tierDiambil : k.batchDiambil) || [];
          if (isProdukJadi(k) && !nb.length && toNum(k.QttBahan) - pakaiSimpanan(k) > 0.001) {
            const ada = bt.filter((b) => b.produk === P && b.status === 'Siap rebagging').reduce((s, b) => s + b.sisa, 0);
            if (ada > 0) warn.push(`Tim ${t.NamaTim} · ${P}: batch produksi belum dipilih (stok ${fmt.kg(ada)}). Stok tidak akan berkurang.`);
          }
          if (((typeof App !== 'undefined' && App.ctx.boot) || boot).masterProduk && P && !prodList().some((x) => prodKey(x.Produk) === P)) warn.push(`Tim ${t.NamaTim} · ${P}: belum ada di Master produk (cek salah tulis).`);   // 3.9.0
          if (isBahanBaku(k) && !nb.length) warn.push(`Tim ${t.NamaTim} · ${P}: JB bahan belum dipilih.`);
          if (isProdukJadi(k) && nb.length && !nb.every((x) => x._auto)) {   // 3.7.2: batch manual harus sama dengan bahan
            const tb = nb.reduce((a, x) => a + toNum(x.QttDiambil), 0) + pakaiSimpanan(k);
            if (Math.abs(tb - toNum(k.QttBahan)) > 0.5) warn.push(`Tim ${t.NamaTim} · ${P}: batch dipilih ${fmt.kg(tb)}, bahan ${fmt.kg(toNum(k.QttBahan))}. Stok hanya berkurang sesuai batch.`);
          }
          if (k._kurang) warn.push(`Tim ${t.NamaTim} · ${P}: stok curah kurang ${fmt.kg(k._kurang)} dari bahan yang ditulis.`);
          const autoTxt = nb.length && nb.every((x) => x._auto) ? `<div class="small muted">otomatis FIFO: ${nb.map((x) => `${fmt.date(x.Tanggal)} ${esc(x.Line)} ${fmt.num(x.QttDiambil)}`).join(' + ')}</div>` : '';
          return `<tr><td>${esc(P + H)}${autoTxt}</td><td class="n">${fmt.num(toNum(k.QttBahan))}</td><td class="n">${fmt.num(toNum(k.QttHasil))}</td><td class="n">${nb.length ? nb.length + (isBahanBaku(k) ? ' JB' : ' batch') : '<span class="badge bad">0</span>'}</td></tr>`;
        })).join('');
        const x = timTargetInfo(t, st.Tanggal), dv = Data.divisiOf(t);
        const lemburTxt = t.bagian.map((g) => Data.jamLembur(g)).filter((v) => v > 0).map((v) => fmt.num(v) + ' jam').join(' + ');
        const tgtTxt = dv !== Data.UTAMA ? `<span class="badge">${esc(dv)}</span> tidak masuk KPI`
          : `Target ${x.ton} t/orang · ${fmt.kg(x.kg)}${lemburTxt ? ` · lembur ${lemburTxt}` : ''}${x.ton < 4 ? ` · ${x.capai ? 'tercapai → <b>Harian</b>' : 'belum tercapai → <b>Training</b>'}` : ''}`;
        return `<div class="sub-card"><div class="hd"><span>Tim ${esc(t.NamaTim)}${t.Skema && x.ton >= 4 && dv === Data.UTAMA ? ' · ' + esc(t.Skema) : ''}</span><span class="small muted">${orang.length} orang</span></div>
          <div class="small" style="margin-bottom:4px">${tgtTxt}</div>
          <div class="small muted" style="margin-bottom:6px">${esc(orang.join(', '))}</div>
          <div class="table-wrap"><table class="tbl small"><thead><tr><th>Produk</th><th class="n">Bahan</th><th class="n">Hasil</th><th class="n">Sumber</th></tr></thead><tbody>${prod}</tbody></table></div>
          <div class="small" style="margin-top:6px">Losses <b>${fmt.kg(c.loss)}</b> · ${fmt.pct(c.pct, 3)}${c.s ? ` · disimpan ${fmt.kg(c.s)}` : ''}</div></div>`;
      }).join('');
      const T = totals(st);
      return new Promise((resolve) => {
        openSheet(`<h3>Review laporan ${fmt.date(st.Tanggal)}</h3>
          <p class="small muted">Periksa sekali lagi. Setelah dikirim, laporan menunggu keputusan Master; jika ada yang salah Master akan mengembalikannya ke Anda.</p>
          ${warn.length ? `<div class="card" style="border:1px solid var(--bad);padding:10px 12px">${warn.map((w) => `<div class="small">⚠️ ${esc(w)}</div>`).join('')}</div>` : ''}
          <div style="max-height:50vh;overflow:auto">${timRows}</div>
          <div class="small" style="margin:8px 0">Total bahan <b>${fmt.kg(T.b)}</b> · hasil <b>${fmt.kg(T.h)}</b> · losses <b>${fmt.pct(T.pct, 3)}</b> · ${T.orang} orang</div>
          <div class="row2"><button class="btn" data-a="no">Kembali edit</button><button class="btn primary" data-a="ok">${st._final ? 'Simpan' : 'Kirim laporan'}</button></div>`, (sh) => {
          sh.querySelector('[data-a=no]').onclick = () => { closeSheet(); resolve(false); };
          sh.querySelector('[data-a=ok]').onclick = async (e) => { if (!(await tombolBeres(e.currentTarget, st._final ? 'Tersimpan' : 'Terkirim'))) return; closeSheet(); resolve(true); };   // 3.29
        });
      });
    }

    let vPath = null;   // 3.27: kolom yang salah (data-path)
    function validate() {
      vPath = null; const E = (m, p) => { vPath = p || null; return m; };
      if (!st.Tanggal) return E('Tanggal wajib diisi.', 'Tanggal');
      if ((st.sortirFG || []).some((x) => toNum(x.Lembar) > 0 && !prodKey(x.Prod || ''))) return 'Sortir sak FG: pilih produk untuk setiap baris yang berisi lembar.';   // 3.23
      if ((st.sortirFG || []).some((x) => toNum(x.Lembar) < 0)) return 'Sortir sak FG tidak boleh negatif.';
      for (const [ti, t] of st.tim.entries()) {
        if (!t.NamaTim) return 'Nama tim belum dipilih.';
        if (isLainTim(t)) {   // 3.8.0
          if (!String(t.PekerjaanTim || '').trim()) return E(`Tim ${t.NamaTim}: isi nama pekerjaannya.`, `tim.${ti}.PekerjaanTim`);
          if (!t.bagian.some((g) => g.orang.length)) return `Tim ${t.NamaTim}: personel hadir belum dipilih.`;
          continue;
        }
        for (const [gi, g] of t.bagian.entries()) {
          if (!g.orang.length && Data.divisiOf(t) === Data.UTAMA) return `Tim ${t.NamaTim}: personel hadir belum dipilih.`;
          for (const [ki, k] of g.blok.entries()) {
            const p = `tim.${ti}.bagian.${gi}.blok.${ki}`;
            if (!k.Produk.trim()) return E(`Tim ${t.NamaTim}: produk belum diisi.`, `${p}.Produk`);
            if (toNum(k.QttBahan) <= 0) return E(`Tim ${t.NamaTim}: bahan ${k.Produk} harus > 0.`, `${p}.QttBahan`);
            const ex = blokCalc(k).ex;   // 3.13.1: excess boleh, keterangan wajib
            if (ex && !String(k.KetExcess || '').trim()) return E(`Tim ${t.NamaTim}: hasil ${k.Produk} lebih ${fmt.kg(ex)} dari bahan. Isi keterangan excess.`, `${p}.KetExcess`);
            if (toNum(k.SisaSimpan) < 0) return E(`Tim ${t.NamaTim}: disimpan ${k.Produk} tidak boleh negatif.`, `${p}.SisaSimpan`);
            if (ex && toNum(k.SisaSimpan)) return E(`Tim ${t.NamaTim}: hasil ${k.Produk} excess, disimpan harus 0.`, `${p}.SisaSimpan`);
            if (!ex && toNum(k.QttHasil) + toNum(k.SisaSimpan) > toNum(k.QttBahan) + 0.001) return E(`Tim ${t.NamaTim}: hasil + disimpan ${k.Produk} melebihi bahan.`, `${p}.QttHasil`);
            if (pakaiSimpanan(k) > toNum(k.QttBahan) + 0.001) return `Tim ${t.NamaTim}: simpanan dipakai ${k.Produk} melebihi bahan.`;
          }
        }
        // 3.7.0: target tim (3.17: hanya divisi Rebagging)
        if (Data.divisiOf(t) !== Data.UTAMA) continue;
        const bb = hasBahanBaku(t), ton = Data.targetTon(t);
        if (bb && (String(t.Target || '') === '' || ton >= 4)) return `Tim ${t.NamaTim}: bahan baku, pilih target 2 ton atau 1 ton per orang.`;
        if (!bb && ton < 4 && !String(t.AlasanSkema || '').trim()) return E(`Tim ${t.NamaTim}: isi keterangan target ${ton} ton.`, `tim.${ti}.AlasanSkema`);
      }
      return null;
    }

    // ---- event
    el.oninput = el.onchange = (e) => {
      const path = e.target.dataset.path; if (!path) return;
      setPath(st, path, e.target.value);
      if (e.target.dataset.kerja) { getPath(st, path.replace(/\.IDKerja$/, ''))._kerjaManual = true; saveDraft(DK, st); return; }
      if (/\.Produk$/.test(path)) {
        const pr = prodList().find((x) => prodKey(x.Produk) === prodKey(e.target.value));
        const base = path.replace(/\.Produk$/, '');
        if (pr) { const jn = pr.Kategori || pr.Jenis; if (jn) setPath(st, base + '.Jenis', jn); const kg = pr.KgSak || pr.KgPerSak; if (kg) setPath(st, base + '.KgSak', kg);
          // 3.9.0: target bawaan dari Master produk (hanya bila target tim belum dipilih)
          const ti = +(path.match(/^tim\.(\d+)\./) || [])[1]; if (pr.Target && st.tim[ti] && !st.tim[ti].Target && !/ProdukHasil$/.test(path)) st.tim[ti].Target = String(toNum(pr.Target)); }
      }
      const mm = path.match(/^(.*\.blok\.\d+)\.(Produk|Jenis)$/);
      if (mm && e.type === 'change') {
        const k = getPath(st, mm[1]);
        if (!k._kerjaManual) k.IDKerja = '';   // pilih ulang pekerjaan karung otomatis
        if ((k.batchDiambil || []).length || (k.tierDiambil || []).length) { k.batchDiambil = []; k.tierDiambil = []; toast('Pilihan batch/JB dikosongkan karena produk atau jenis berubah'); }
        saveDraft(DK, st); return render();
      }
      if (e.type === 'change' && /\.(JamMulai|JamSelesai)$/.test(path)) { saveDraft(DK, st); return render(); }   // 3.7.0: kolom istirahat lembur muncul/hilang
      const m = path.match(/^(.*\.blok\.\d+)\./);
      if (m) { const c = el.querySelector(`[data-calc="${m[1]}"]`), kc = blokCalc(getPath(st, m[1])); if (c) c.innerHTML = calcHtml(kc);
        const xe = el.querySelector(`[data-exc="${m[1]}"]`); if (xe) xe.style.display = kc.ex ? '' : 'none'; }
      const lb = path.match(/^(tim\.\d+\.bagian\.\d+)\.(IstirahatLembur|JamMulai|JamSelesai)$/);
      if (lb) { const x = el.querySelector(`[data-lembur="${lb[1]}"]`); if (x) x.textContent = fmt.num(Data.jamLembur(getPath(st, lb[1]))) + ' jam'; }
      const tm = path.match(/^tim\.(\d+)\./);
      if (tm && e.type === 'change' && /QttHasil$|IstirahatLembur$/.test(path)) { const ti = +tm[1], x = el.querySelector(`[data-tinfo="${ti}"]`); if (x) { const tmp = document.createElement('div'); tmp.innerHTML = targetHtml(st.tim[ti], ti); const n = tmp.querySelector(`[data-tinfo="${ti}"]`); if (n) x.innerHTML = n.innerHTML; } }
      if (/^sortirFG\./.test(path)) { const x = el.querySelector('[data-sortir-total]'); if (x) x.textContent = fmt.num(sortirTotal(st)); saveDraft(DK, st); return; }
      $('#lapTotals', el).innerHTML = totalsHtml(totals(st));
      saveDraft(DK, st);
    };
    if (el._selH) el.removeEventListener('change', el._selH);
    el.addEventListener('change', el._selH = (e) => {   // 3.14: pilihan Jenis kerja / Skema / Divisi / Target
      const x = e.target.closest('[data-sel]'); if (!x) return;
      const t0 = st.tim[+x.dataset.t], v = x.value;
      if (x.dataset.sel === 'mode') { t0.Mode = v; if (v !== 'lain') t0.PekerjaanTim = ''; else if (!t0.Skema) t0.Skema = 'Harian'; }
      if (x.dataset.sel === 'skema') t0.Skema = v;
      if (x.dataset.sel === 'target') t0.Target = v;
      if (x.dataset.sel === 'divisi') { if (v === '__baru') return addDivisi(+x.dataset.t); t0.Divisi = Data.isUtama(v) ? '' : v; }
      saveDraft(DK, st); render();
    });
    el.onclick = async (e) => {
      const s = e.target.closest('[data-status]');
      if (s) { st.Status = s.dataset.status; saveDraft(DK, st); return render(); }
      const tt = e.target.closest('[data-ttab]');
      if (tt) { if (tt.disabled) return; aktif = +tt.dataset.ttab; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      const sk = e.target.closest('[data-skema]');
      const jn = e.target.closest('[data-jenis]');   // 3.13: Produk jadi | Bahan baku
      if (jn) { const k0 = st.tim[+jn.dataset.t].bagian[+jn.dataset.g].blok[+jn.dataset.k];
        if (k0.Jenis !== jn.dataset.jenis) { k0.Jenis = jn.dataset.jenis; k0.batchDiambil = []; k0.tierDiambil = []; k0.Produk = ''; k0.ProdukHasil = ''; k0.QttBahan = ''; }
        saveDraft(DK, st); return render(); }
      if (sk) { const t0 = st.tim[+sk.dataset.t]; t0.Skema = t0.Skema === sk.dataset.skema ? '' : sk.dataset.skema; saveDraft(DK, st); return render(); }
      const dv = e.target.closest('[data-divisi]');
      if (dv) { const v = dv.dataset.divisi; st.tim[+dv.dataset.t].Divisi = Data.isUtama(v) ? '' : v; saveDraft(DK, st); return render(); }
      const md = e.target.closest('[data-mode]');
      if (md) { const t0 = st.tim[+md.dataset.t]; t0.Mode = md.dataset.mode; if (t0.Mode !== 'lain') t0.PekerjaanTim = ''; else if (!t0.Skema) t0.Skema = 'Harian'; saveDraft(DK, st); return render(); }
      const tg = e.target.closest('[data-target]');
      if (tg) { st.tim[+tg.dataset.t].Target = tg.dataset.target; saveDraft(DK, st); return render(); }
      const tc = e.target.closest('[data-tim]');
      if (tc) { st.tim[+tc.dataset.tim].NamaTim = tc.dataset.val; saveDraft(DK, st); return render(); }
      const a = e.target.closest('[data-act]'); if (!a) return;
      e.preventDefault();
      const d = a.dataset, t = st.tim[+d.t];
      switch (d.act) {
        case 'addTim': return timSheet(null, 0);   // 3.13: seperti aplikasi B
        case 'delTim': if (!(await confirmSheet('Hapus tim?', 'Semua isian tim ini akan dihapus.', 'Hapus', true))) return; st.tim.splice(+d.i, 1); aktif = Math.max(0, +d.i - 1); break;
        case 'addBagian': t.bagian.push(newBagian(t.bagian.length + 1)); t.bagian[t.bagian.length - 1].orang = t.bagian[0].orang.map((o) => ({ ...o })); break;
        case 'delBagian': t.bagian.splice(+d.g, 1); break;
        case 'addBlok': t.bagian[+d.g].blok.push(newBlok()); break;
        case 'addSortir': st.sortirFG.push({ Prod: '', Lembar: '' }); break;   // 3.23
        case 'delSortir': st.sortirFG.splice(+d.i, 1); if (!st.sortirFG.length) st.sortirFG.push({ Prod: '', Lembar: '' }); break;
        case 'delBlok': t.bagian[+d.g].blok.splice(+d.k, 1); break;
        case 'delOrang': t.bagian[+d.g].orang.splice(+d.o, 1); break;
        case 'pickOrang': return timSheet(+d.t, +d.g);
        case 'orang': return aturOrang(+d.t, +d.g, +d.o);
        case 'pickSimpanan': return pickSimpanan(+d.t, +d.g, +d.k);
        case 'addDivisi': return addDivisi(+d.t);
        case 'pickSumber': return pickSumber(+d.t, +d.g, +d.k);
        case 'reset':
          if (!(await confirmSheet('Kosongkan form?', 'Draf laporan ini akan dihapus dari HP.', 'Kosongkan', true))) return;
          st = newLaporan(); await DB.kv(DK, null); if (DK === 'draft_laporan') DS.hapus(); break;
        case 'save': {
          if (st._final && !String(st._alasan || '').trim()) { window.scrollTo({ top: 0, behavior: 'smooth' }); return toast('Isi keterangan edit di bagian atas', 'bad'); }
          const err = validate();
          if (err) { const bad = st.tim.findIndex((t) => err.startsWith(`Tim ${t.NamaTim}:`)); if (bad >= 0 && bad !== aktif) { aktif = bad; render(); }
            const kol = vPath && el.querySelector(`[data-path="${vPath}"]`); if (kol) return salahKolom(kol, err); return toast(err, 'bad'); }
          await autoCurah();               // 3.6.0: curah CRH tanpa pilih manual
          if (!(await review())) return;   // 3.5.0: penulis memeriksa ringkasan dulu, baru kirim
          const T = totals(st);
          // 3.7.0: tim 2/1 ton → tercapai = Harian, tidak = Training (tim & personel). Target disimpan sebagai angka ton.
          st.tim.forEach((t) => {
            if (isLainTim(t)) { t.bagian.forEach((g) => { g.blok = []; }); if (!isMaster) delete t.Divisi; return; }   // 3.8.0
            t.PekerjaanTim = '';
            if (Data.divisiOf(t) !== Data.UTAMA) {   // 3.17: divisi lain tanpa skema & target
              t.Skema = ''; t.Target = ''; t.AlasanSkema = '';
              t.bagian.forEach((g) => g.orang.forEach((o) => { if (!String(o.Pekerjaan || '').trim()) o.Tipe = ''; }));
              if (!isMaster) delete t.Divisi; return;
            }
            const x = timTargetInfo(t, st.Tanggal);
            t.Target = String(x.ton);
            if (!isMaster) delete t.Divisi;
            if (x.ton < 4) { const sk = x.capai ? 'Harian' : 'Training'; t.Skema = sk; t.bagian.forEach((g) => g.orang.forEach((o) => { if (!String(o.Pekerjaan || '').trim()) o.Tipe = sk; })); }
          });
          const out = JSON.parse(JSON.stringify(st));
          out.tim.forEach((t) => { delete t.Mode; });
          out.tim.forEach((t) => t.bagian.forEach((g) => g.blok.forEach((k) => { k.Produk = prodKey(k.Produk); delete k._kerjaManual; delete k._kurang; if (!k.IDKerja) delete k.IDKerja; })));
          out.karungRusak = Object.entries(st.rusak || {}).filter(([id, v]) => toNum(v) > 0 && kerjaBuka.some((x) => x.id === id)).map(([IDKerja, v]) => ({ IDKerja, Lembar: Math.round(toNum(v)) }));
          out.sortir = (st.sortirFG || []).filter((x) => toNum(x.Lembar) > 0).map((x) => ({ Jenis: 'SAK_FG_SABLON', Produk: prodKey(x.Prod), Lembar: Math.round(toNum(x.Lembar)) }))   // 3.23: per produk
            .concat(toNum((st.sortirIn || {}).SAK_BEKAS_PRODUKSI) > 0 ? [{ Jenis: 'SAK_BEKAS_PRODUKSI', Lembar: Math.round(toNum(st.sortirIn.SAK_BEKAS_PRODUKSI)) }] : []);
          delete out.rusak; delete out.sortirIn; delete out.sortirFG; delete out._aktif;
          if (st._editId) {
            out.IDLaporan = st._editId; out.Alasan = String(st._alasan || '').trim();
            delete out._editId; delete out._alasan; delete out._foreman; delete out._final; delete out._catatan;
            await Sync.enqueue('laporan_edit', out, `Edit laporan ${fmt.date(st.Tanggal)} · ${st._foreman || ''} · hasil ${fmt.kg(T.h)}`);
          } else { DS.batal(); await Sync.enqueue('laporan_harian', out,
            `Laporan ${fmt.date(st.Tanggal)} · ${st.tim.length} tim · hasil ${fmt.kg(T.h)}`); }
          await DB.kv(DK, null);
          if (navigator.onLine) sukses('Laporan dikirim'); else toast('Tersimpan di HP. Akan dikirim otomatis saat ada sinyal', 'ok');   // 3.27
          location.hash = '#/riwayat';
          return;
        }
      }
      saveDraft(DK, st); render();
    };
    await muatStok();
    await muatSimpanan();
    render();
    if (!modeEdit && !prefill) cekDraftServer();

    /** 3.11.0: ambil draft dari server; pakai jika lebih baru dan form belum diubah sejak dibuka. */
    async function cekDraftServer() {
      const awal = st._diubah || 0;
      let sv;
      try { sv = await DS.ambil(); } catch (e) { return; }
      if (!location.hash.startsWith('#/input/laporan') || (st._diubah || 0) !== awal) return;   // sudah pindah halaman / sudah mengetik
      const svT = Number(sv && sv.diubah) || 0;
      if (svT > awal) {
        const jam = new Date(svT).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
        if (!sv.isi) {   // draft sudah dikirim / dikosongkan di perangkat lain
          if (!awal) return;
          st = newLaporan(); await DB.kv(DK, null); aktif = 0;
          toast(`Draft lama sudah dikirim atau dikosongkan di ${sv.perangkat === 'terkirim' ? 'perangkat lain' : (sv.perangkat || 'perangkat lain')} (${jam}). Form dimulai baru.`);
        } else {
          try { st = JSON.parse(sv.isi); } catch (e) { return; }
          st.rusak = st.rusak || {}; st.sortirIn = st.sortirIn || {}; sortirNorm(st);
          await DB.kv(DK, st); aktif = st._aktif || 0;
          toast(`Draft dilanjutkan dari ${sv.perangkat || 'perangkat lain'}, diubah ${jam}`, 'ok');
        }
        await muatSimpanan(); render();
      } else if (awal > svT && (await DB.kv('draft_laporan_belum'))) { DS.jadwal(st); DS.unggah(); }   // draft offline belum terunggah
    }
  }

  // ================================================================ KEDATANGAN BAHAN
  const nextTier = (i) => Math.floor(i / 3) + 1 + 'ABC'[i % 3];   // 1A,1B,1C,2A,...
  const newKedatangan = () => ({ 'Tanggal datang': todayISO(), Bahan: '', Plat: '', Keterangan: '', Status: '', tier: [{ 'Kode tier': '1A', 'Berat (kg)': '' }] });

  async function kedatangan(el, boot, prefill) {
    let st = prefill || (await DB.kv('draft_kedatangan')) || newKedatangan();
    const isMaster = ((typeof App !== 'undefined' && App.ctx.user) || {}).peran === 'MASTER';
    const total = () => st.tier.reduce((s, t) => s + toNum(t['Berat (kg)']), 0);
    function render(focusLast) {
      el.innerHTML = `<div class="view form-wrap">
        <div class="view-head"><h1>Kedatangan Bahan</h1><p>Satu truk = satu input · berat per JB/tier</p></div>
        ${datalist('dl-bahan', boot.bahan || [])}
        <div class="card">
          <div class="row2">
            <div class="field"><label>Tanggal datang</label><input class="input" type="date" data-k="Tanggal datang" value="${esc(st['Tanggal datang'])}" max="${todayISO()}"></div>
            <div class="field"><label>Plat nomor</label><input class="input" data-k="Plat" value="${esc(st.Plat)}" placeholder="K 1234 AB" style="text-transform:uppercase"></div>
          </div>
          <div class="field"><label>Bahan</label><input class="input" list="dl-bahan" data-k="Bahan" value="${esc(st.Bahan)}" placeholder="mis. ZnCu 10/4" autocomplete="off"></div>
          <div class="field"><label>Keterangan</label><input class="input" data-k="Keterangan" value="${esc(st.Keterangan)}" placeholder="opsional"></div>
          ${isMaster ? `<div class="field"><label>Status rebagging <span class="muted">(wajib dipilih)</span></label>
            <div class="seg">${['Ready', 'Pending'].map((x) => `<button type="button" data-st="${x}" class="${st.Status === x ? 'on' : ''}">${x}</button>`).join('')}</div>
            <div class="small muted" style="margin-top:6px">Hanya JB dari kedatangan Ready yang bisa dipilih foreman di laporan.</div></div>`
          : `<p class="small muted" style="margin:0">Status awal Pending. Master yang menetapkan Ready.</p>`}
        </div>
        <div class="card">
          <h3>Tier / JB <span class="badge" id="kedTot">${st.tier.length} JB · ${fmt.kg(total())}</span></h3>
          <div class="field"><label>Jumlah JB</label><input class="input" type="number" inputmode="numeric" min="1" max="300" data-jml value="${st.tier.length}" enterkeyhint="next">
            <div class="small muted" style="margin-top:4px">Isi jumlah JB dulu. Kode tier dibuat otomatis (3 JB per tier: 1A 1B 1C 2A …), lalu isi berat dan tekan Enter untuk pindah ke JB berikutnya.</div></div>
          ${st.tier.map((t, i) => `<div class="row3" style="grid-template-columns:72px 1fr 44px;align-items:center;margin-bottom:8px">
              <input class="input" data-t="${i}" data-f="Kode tier" value="${esc(t['Kode tier'])}" style="text-align:center;font-weight:700">
              <input class="input" type="number" inputmode="decimal" data-t="${i}" data-f="Berat (kg)" value="${esc(t['Berat (kg)'])}" placeholder="Berat kg" enterkeyhint="next">
              <button class="icon-btn" data-del="${i}" aria-label="Hapus">${icon('x')}</button></div>`).join('')}
          <button class="btn block" data-act="addTier">${icon('plus')} Tambah JB (${nextTier(st.tier.length)})</button>
          <p class="small muted">Berat semua JB wajib diisi.</p>
        </div>
        <div class="form-actions">
          <button class="btn" data-act="reset">${icon('trash')}</button>
          <button class="btn primary block" data-act="save">${icon('check')} Simpan kedatangan</button>
        </div></div>`;
      if (focusLast === 'first') $$('[data-f="Berat (kg)"]', el).find((x) => !x.value)?.focus();
      else if (focusLast) $$('[data-f="Berat (kg)"]', el).pop()?.focus();
    }
    /** Ubah jumlah JB: berat yang sudah diisi dipertahankan, kode tier diurutkan ulang otomatis. */
    function setJumlah(n) {
      n = Math.max(1, Math.min(300, Math.floor(toNum(n)) || 1));
      if (n < st.tier.length && st.tier.slice(n).some((t) => String(t['Berat (kg)']).trim())) {
        toast(`JB ${st.tier.slice(n).filter((t) => String(t['Berat (kg)']).trim()).map((t) => t['Kode tier']).join(', ')} sudah ada beratnya. Hapus satu per satu dengan tombol ×.`, 'bad');
        n = st.tier.length;
      }
      const old = st.tier;
      st.tier = Array.from({ length: n }, (_, i) => ({ 'Kode tier': nextTier(i), 'Berat (kg)': old[i] ? old[i]['Berat (kg)'] : '' }));
      saveDraft('draft_kedatangan', st);
      render('first');
    }
    el.oninput = (e) => {
      const d = e.target.dataset;
      if (d.k) st[d.k] = e.target.value;
      else if (d.t !== undefined) st.tier[+d.t][d.f] = e.target.value;
      else return;
      if (d.f === 'Berat (kg)') { const b = $('#kedTot', el); if (b) b.textContent = `${st.tier.length} JB · ${fmt.kg(total())}`; }
      saveDraft('draft_kedatangan', st);
    };
    el.onchange = (e) => { if (e.target.dataset.jml !== undefined && toNum(e.target.value) !== st.tier.length) setJumlah(e.target.value); };
    el.onkeydown = (e) => {
      if (e.key === 'Enter' && e.target.dataset.jml !== undefined) { e.preventDefault(); setJumlah(e.target.value); return; }
      if (e.key === 'Enter' && e.target.dataset.f === 'Berat (kg)') {
        e.preventDefault();
        const i = +e.target.dataset.t;
        if (i < st.tier.length - 1) $$('[data-f="Berat (kg)"]', el)[i + 1]?.focus();
        else { e.target.blur(); $('[data-act=save]', el)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }   // JB terakhir: selesai
      }
    };
    el.onclick = async (e) => {
      const sb = e.target.closest('[data-st]');
      if (sb) { st.Status = sb.dataset.st; saveDraft('draft_kedatangan', st); return render(); }
      const del = e.target.closest('[data-del]');
      if (del) {
        if (st.tier.length > 1) { st.tier.splice(+del.dataset.del, 1); st.tier.forEach((t, i) => { t['Kode tier'] = nextTier(i); }); }
        saveDraft('draft_kedatangan', st); return render();
      }
      const a = e.target.closest('[data-act]'); if (!a) return;
      if (a.dataset.act === 'addTier') { st.tier.push({ 'Kode tier': nextTier(st.tier.length), 'Berat (kg)': '' }); saveDraft('draft_kedatangan', st); return render(true); }
      if (a.dataset.act === 'reset') {
        if (!(await confirmSheet('Kosongkan form?', 'Draf kedatangan akan dihapus.', 'Kosongkan', true))) return;
        st = newKedatangan(); await DB.kv('draft_kedatangan', null); return render();
      }
      if (a.dataset.act === 'save') {
        // semua JB (sesuai Jumlah JB) wajib ada beratnya
        const kolK = (k) => el.querySelector(`[data-k="${k}"]`);   // 3.27: kolom salah bergoyang
        if (!st['Tanggal datang']) return salahKolom(kolK('Tanggal datang'), 'Tanggal wajib diisi');
        if (!st.Bahan.trim()) return salahKolom(kolK('Bahan'), 'Bahan wajib diisi');
        if (!st.Plat.trim()) return salahKolom(kolK('Plat'), 'Plat nomor wajib diisi');
        const kosong = st.tier.filter((t) => !(toNum(t['Berat (kg)']) > 0));
        if (kosong.length) { render(); return toast(`Berat JB ${kosong.map((t) => t['Kode tier']).join(', ')} belum diisi. Tier kosong tidak bisa disimpan.`, 'bad'); }
        if (isMaster && !st.Status) return toast('Pilih status Ready atau Pending', 'bad');
        const data = JSON.parse(JSON.stringify(st));
        data.Bahan = prodKey(data.Bahan);
        data.tier = data.tier.map((t) => ({ 'Kode tier': t['Kode tier'], 'Berat (kg)': toNum(t['Berat (kg)']) }));
        await Sync.enqueue('kedatangan', data, `Kedatangan ${data.Bahan} · ${data.Plat.toUpperCase()} · ${data.tier.length} JB`);
        await DB.kv('draft_kedatangan', null);
        if (navigator.onLine) sukses('Kedatangan disimpan'); else toast('Tersimpan di HP. Akan dikirim saat ada sinyal', 'ok');   // 3.27
        location.hash = '#/riwayat';
      }
    };
    render();
  }

  // ================================================================ CATATAN
  async function catatan(el, boot, prefill) {
    const st = prefill || (await DB.kv('draft_catatan')) || { Tanggal: todayISO(), Kategori: 'Gudang', Isi: '' };
    const KAT = ['Gudang', 'HC', 'Sak', 'Transportasi'];
    function render() {
      el.innerHTML = `<div class="view form-wrap">
        <div class="view-head"><h1>Catatan Lapangan</h1><p>Kejadian, kendala, atau info penting</p></div>
        <div class="card">
          <div class="field"><label>Tanggal</label><input class="input" type="date" data-k="Tanggal" value="${esc(st.Tanggal)}" max="${todayISO()}"></div>
          <div class="field"><label>Kategori</label><div class="chips">${KAT.map((k) => `<button type="button" class="chip ${st.Kategori === k ? 'on' : ''}" data-kat="${k}">${k}</button>`).join('')}</div></div>
          <div class="field"><label>Isi catatan</label><textarea class="input" data-k="Isi" placeholder="mis. produk 4/8/20 caking">${esc(st.Isi)}</textarea></div>
        </div>
        <div class="form-actions"><button class="btn primary block" data-act="save">${icon('check')} Simpan catatan</button></div></div>`;
    }
    el.oninput = (e) => { const k = e.target.dataset.k; if (k) { st[k] = e.target.value; saveDraft('draft_catatan', st); } };
    el.onclick = async (e) => {
      const k = e.target.closest('[data-kat]');
      if (k) { st.Kategori = k.dataset.kat; saveDraft('draft_catatan', st); return render(); }
      if (e.target.closest('[data-act=save]')) {
        if (!st.Isi.trim()) return toast('Isi catatan masih kosong', 'bad');
        await Sync.enqueue('catatan', { ...st }, `Catatan ${st.Kategori} · ${st.Isi.slice(0, 40)}`);
        await DB.kv('draft_catatan', null);
        toast('Catatan disimpan', 'ok');
        location.hash = '#/riwayat';
      }
    };
    render();
  }

  return { laporan, kedatangan, catatan };
})();
