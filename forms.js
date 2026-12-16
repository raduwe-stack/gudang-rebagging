/* ============================================================
   FILE: forms.js — Form input cepat (Laporan harian, Kedatangan, Catatan)
   ------------------------------------------------------------
   - Isian otomatis tersimpan sebagai draf di HP (tidak hilang jika app tertutup).
   - Tombol Simpan → masuk antrean offline → dikirim otomatis saat online.
   ============================================================ */
const Forms = (() => {

  // ---------------------------------------------------------------- util path
  const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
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
  const newLaporan = () => ({ Tanggal: todayISO(), Status: 'Final', tim: [newTim('A')], rusak: {}, sortirIn: {} });   // 3.11.0: rusak/sortirIn ikut (tombol Kosongkan dulu error)

  // 3.7.0: losses = bahan − hasil − disimpan (simpanan belum dihitung losses sampai dihapus Master)
  function blokCalc(k) {
    const b = toNum(k.QttBahan), h = toNum(k.QttHasil), s = toNum(k.SisaSimpan), loss = b - h - s;
    const sak = toNum(k.KgSak) ? h / toNum(k.KgSak) : 0;
    return { b, h, s, loss, pct: b - s > 0 ? loss / (b - s) : 0, sak };
  }
  function totals(st) {
    let b = 0, h = 0, s = 0, orang = new Set();
    st.tim.forEach((t) => t.bagian.forEach((g) => {
      g.orang.forEach((o) => orang.add(o.Nama));
      g.blok.forEach((k) => { b += toNum(k.QttBahan); h += toNum(k.QttHasil); s += toNum(k.SisaSimpan); });
    }));
    return { b, h, s, loss: b - h - s, pct: b - s > 0 ? (b - h - s) / (b - s) : 0, orang: orang.size };
  }
  const calcHtml = (c) => `<span>Losses <b>${fmt.kg(c.loss)}</b></span><span class="${c.pct > 0.001 ? 'badge bad' : 'badge ok'}">${fmt.pct(c.pct, 3)}</span>${c.s ? `<span>disimpan <b>${fmt.kg(c.s)}</b></span>` : ''}${c.sak ? `<span>≈ <b>${fmt.num(Math.round(c.sak))}</b> sak</span>` : ''}`;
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
    // daftar produk dibaca saat dipakai, supaya ikut terbarui jika data selesai dimuat setelah form dibuka
    const prodList = () => ((typeof App !== 'undefined' && App.ctx.boot) || boot).produk || [];
    const timOpts = Array.from(new Set(['A', 'B', 'C', 'D', 'E', 'F'].concat(boot.tim || [])));
    // 3.0.0: pekerjaan karung yang masih buka (dipilih per baris produk), karung rusak, sortir
    const kerjaBuka = await Karung.terbuka().catch(() => []);
    // 3.6.0: stok akhir per produk (semua batch dijumlahkan); curah CRH diambil otomatis FIFO
    let stokB = [];
    const isCrh = (b) => String(b.line).toUpperCase() === 'CRH' || String(b.sl).toUpperCase().startsWith('CRH');
    const stokProduk = (P) => { const bs = stokB.filter((b) => b.produk === P && b.status === 'Siap rebagging');
      return { total: bs.reduce((s, b) => s + b.sisa, 0), n: bs.length, crh: bs.filter(isCrh).reduce((s, b) => s + b.sisa, 0) }; };
    const muatStok = async () => { try { stokB = (await terpakai(null)).batches; } catch (e) { stokB = []; } };
    st.rusak = st.rusak || {}; st.sortirIn = st.sortirIn || {};
    // 3.7.0: divisi per tim (Master), simpanan bahan, target 4/2/1 ton
    const me = ((typeof App !== 'undefined' && App.ctx.user) || {});
    const isMaster = me.peran === 'MASTER';
    let divisiList = Data.DIVISI.slice();
    try { (await DB.tables(['tim'])).tim.forEach((x) => { const v = String(x.Divisi || '').trim(); if (v && !divisiList.some((d) => d.toLowerCase() === v.toLowerCase())) divisiList.push(v); }); } catch (e) {}
    st.tim.forEach((t) => { const v = String(t.Divisi || '').trim(); if (v && !divisiList.some((d) => d.toLowerCase() === v.toLowerCase())) divisiList.push(v); });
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
      if (cocok.length === 1) k.IDKerja = cocok[0].id;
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
        ${timHtml(st.tim[aktif], aktif, timOpts)}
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
        <div class="row2">
          <div class="field"><label>Sortir sak FG → sablon</label><input class="input" type="number" inputmode="numeric" data-path="sortirIn.SAK_FG_SABLON" value="${esc(st.sortirIn.SAK_FG_SABLON || '')}" placeholder="lembar"></div>
          <div class="field"><label>Sortir sak bekas → produksi</label><input class="input" type="number" inputmode="numeric" data-path="sortirIn.SAK_BEKAS_PRODUKSI" value="${esc(st.sortirIn.SAK_BEKAS_PRODUKSI || '')}" placeholder="lembar"></div>
        </div></div>`;
    }
    const totalsHtml = (T) => `<h3>Ringkasan</h3><div class="row3 small">
        <div><div class="muted">Bahan</div><b class="num">${fmt.kg(T.b)}</b></div>
        <div><div class="muted">Hasil</div><b class="num">${fmt.kg(T.h)}</b></div>
        <div><div class="muted">Losses</div><b class="num">${fmt.kg(T.loss)}</b> <span class="${T.pct > 0.001 ? 'badge bad' : 'badge ok'}">${fmt.pct(T.pct, 3)}</span></div>
      </div><div class="small muted" style="margin-top:8px">${T.orang} orang hadir · target KPI losses maks. 0,1%</div>`;

    function timHtml(t, ti, opts) {
      const p = `tim.${ti}`;
      return `<div class="card">
        <div class="sub-card" style="border:0;padding:0;background:none;margin:0">
          <div class="hd"><span>${icon('users')} Tim ${esc(t.NamaTim || ti + 1)}</span>
            ${st.tim.length > 1 ? `<button class="icon-btn" data-act="delTim" data-i="${ti}" aria-label="Hapus tim">${icon('trash')}</button>` : ''}</div>
        </div>
        <div class="field"><label>Nama tim</label>
          <div class="chips">${opts.map((o) => `<button type="button" class="chip ${t.NamaTim === o ? 'on' : ''}" data-tim="${ti}" data-val="${esc(o)}">${esc(o)}</button>`).join('')}</div>
        </div>
        <div class="field"><label>Jenis kerja</label>
          <div class="seg"><button type="button" data-mode="produk" data-t="${ti}" class="${isLainTim(t) ? '' : 'on'}">Rebagging produk</button><button type="button" data-mode="lain" data-t="${ti}" class="${isLainTim(t) ? 'on' : ''}">Pekerjaan lain</button></div></div>
        ${isLainTim(t) ? `<div class="field"><label>Pekerjaan (wajib)</label><input class="input" data-path="tim.${ti}.PekerjaanTim" value="${esc(t.PekerjaanTim || '')}" placeholder="mis. sortir sak, bersih gudang"></div>
          <div class="small muted" style="margin:-4px 0 10px">Tanpa baris produk. Personel tercatat hadir sesuai skema, tidak masuk target &amp; KPI.</div>` : ''}
        ${divisiHtml(t, ti)}
        ${isLainTim(t) ? '' : targetHtml(t, ti)}
        ${Data.targetTon(t) < 4 && !isLainTim(t) ? '' : `<div class="field"><label>Skema</label>
          <div class="seg">${SKEMA.map((s) => `<button type="button" data-skema="${s}" data-t="${ti}" class="${String(t.Skema || '').toLowerCase() === s.toLowerCase() ? 'on' : ''}">${s}</button>`).join('')}</div></div>`}
        ${t.bagian.map((g, gi) => bagianHtml(g, `${p}.bagian.${gi}`, ti, gi, t.bagian.length)).join('')}
        <button class="btn sm ghost" data-act="addBagian" data-t="${ti}">${icon('plus')} Tambah bagian (ganti jam/shift)</button>
        <details class="more"><summary>Detail lainnya (inner, sak polos, forklift, alasan skema)</summary>
          <div class="row2">
            <div class="field"><label>Inner (kg)</label><input class="input" type="number" inputmode="decimal" data-path="${p}.Inner" value="${esc(t.Inner)}"></div>
            <div class="field"><label>Jumlah inner</label><input class="input" type="number" inputmode="numeric" data-path="${p}.InnerJumlah" value="${esc(t.InnerJumlah)}"></div>
            <div class="field"><label>Sak polos</label><input class="input" data-path="${p}.SakPolos" value="${esc(t.SakPolos)}"></div>
            <div class="field"><label>Jumlah sak polos</label><input class="input" type="number" inputmode="numeric" data-path="${p}.SakPolosJumlah" value="${esc(t.SakPolosJumlah)}"></div>
            <div class="field"><label>Forklift</label><input class="input" data-path="${p}.Forklift" value="${esc(t.Forklift)}" placeholder="mis. D2"></div>
          </div>
          ${Data.targetTon(t) < 4 && !hasBahanBaku(t) ? '' : `<div class="field"><label>Alasan skema</label><input class="input" data-path="${p}.AlasanSkema" value="${esc(t.AlasanSkema)}"></div>`}
        </details>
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
    /** 3.7.0: target ton/orang/hari. Produk: 4 (bawaan), bisa diturunkan ke 2/1 dengan keterangan. Bahan baku: wajib 2 atau 1. */
    function targetHtml(t, ti) {
      const bb = hasBahanBaku(t), ton = Data.targetTon(t), dipilih = String(t.Target || '') !== '';
      const x = timTargetInfo(t, st.Tanggal);
      const opsi = (bb ? [2, 1] : [4, 2, 1]);
      const on = (v) => (bb ? dipilih && ton === v : ton === v);
      let info = '';
      if (x.orang) {
        info = `Target tim <b>${fmt.kg(x.kg)}</b> (${x.orang} orang × ${fmt.num(x.kgOrang)} kg${x.lembur ? ` + lembur ${fmt.num(x.lembur)} orang·jam` : ''}) · hasil <b>${fmt.kg(x.hasil)}</b>`;
        if (ton < 4) info += ` · ${x.capai ? '<span class="badge ok">tercapai → Harian</span>' : '<span class="badge warn">belum tercapai → Training</span>'}`;
        if (x.training || x.lain) info += `<div class="muted">${x.training ? `${x.training} training` : ''}${x.training && x.lain ? ' · ' : ''}${x.lain ? `${x.lain} pekerjaan lain` : ''} tidak dihitung target</div>`;
      }
      return `<div class="field"><label>Target per orang per hari ${bb ? '<span class="small muted">(bahan baku: pilih 2 atau 1 ton)</span>' : ''}</label>
        <div class="seg">${opsi.map((v) => `<button type="button" data-target="${v}" data-t="${ti}" class="${on(v) ? 'on' : ''}">${v} ton</button>`).join('')}</div>
        ${ton < 4 || (bb && dipilih) ? `<div class="small muted" style="margin-top:6px">Tercapai → personel dihitung Harian, tidak tercapai → Training. Tim ini tidak masuk KPI produktivitas (losses tetap dihitung).</div>` : ''}
        ${ton < 4 && !bb ? `<div class="field" style="margin:8px 0 0"><label>Keterangan target lebih rendah (wajib)</label><input class="input" data-path="tim.${ti}.AlasanSkema" value="${esc(t.AlasanSkema || '')}" placeholder="mis. FG perlu penanganan khusus (caking)"></div>` : ''}
        ${info ? `<div class="small" style="margin-top:6px" data-tinfo="${ti}">${info}</div>` : `<div data-tinfo="${ti}"></div>`}</div>`;
    }

    function bagianHtml(g, p, ti, gi, n) {
      return `<div class="sub-card">
        <div class="hd"><span>Bagian ${gi + 1}</span>${n > 1 ? `<button class="icon-btn" data-act="delBagian" data-t="${ti}" data-g="${gi}">${icon('x')}</button>` : ''}</div>
        <div class="row2">
          <div class="field"><label>Jam mulai</label><input class="input" type="time" data-path="${p}.JamMulai" value="${esc(g.JamMulai)}"></div>
          <div class="field"><label>Jam selesai</label><input class="input" type="time" data-path="${p}.JamSelesai" value="${esc(g.JamSelesai)}"></div>
        </div>
        ${Data.jamLuar(g.JamMulai, g.JamSelesai) ? `<div class="row2">
          <div class="field"><label>Istirahat lembur (jam)</label><input class="input" type="number" inputmode="decimal" step="0.25" min="0" data-path="${p}.IstirahatLembur" value="${esc(g.IstirahatLembur ?? '')}" placeholder="1"></div>
          <div class="field"><label>Lembur efektif</label><div style="padding-top:10px"><b data-lembur="${p}">${fmt.num(Data.jamLembur(g))} jam</b> <span class="small muted">/ orang</span></div></div>
        </div>` : ''}
        <div class="field"><label>Personel hadir (${g.orang.length})${Data.divisiOf(st.tim[ti]) === Data.UTAMA ? '' : ' <span class="small muted">(opsional untuk divisi lain)</span>'} <span class="small muted">· ketuk nama untuk Training / pekerjaan lain</span></label>
          <div class="chips">
            ${g.orang.map((o, oi) => `<button type="button" class="chip on" data-act="orang" data-t="${ti}" data-g="${gi}" data-o="${oi}">${esc(o.Nama)}${String(o.Pekerjaan || '').trim() ? ` <small>(${esc(o.Pekerjaan)})</small>` : String(o.Tipe || '').toLowerCase() === 'training' ? ' <small>(Training)</small>' : ''} <span class="x" data-act="delOrang" data-t="${ti}" data-g="${gi}" data-o="${oi}">✕</span></button>`).join('')}
            <button type="button" class="chip" data-act="pickOrang" data-t="${ti}" data-g="${gi}">${icon('plus')} Pilih</button>
          </div>
        </div>
        ${isLainTim(st.tim[ti]) ? '' : `${g.blok.map((k, ki) => blokHtml(k, `${p}.blok.${ki}`, ti, gi, ki, g.blok.length)).join('')}
        <button class="btn sm ghost" data-act="addBlok" data-t="${ti}" data-g="${gi}">${icon('plus')} Tambah produk</button>`}
      </div>`;
    }

    function blokHtml(k, p, ti, gi, ki, n) {
      return `<div style="border-top:1px solid var(--line);padding-top:12px;margin-top:4px">
        <div class="field"><label style="display:flex;justify-content:space-between">Produk ${ki + 1}
          ${n > 1 ? `<a href="#" data-act="delBlok" data-t="${ti}" data-g="${gi}" data-k="${ki}" class="small" style="color:var(--bad)">hapus</a>` : ''}</label>
          <input class="input" list="dl-produk" data-path="${p}.Produk" value="${esc(k.Produk)}" placeholder="mis. 10/15 ASP" autocomplete="off"></div>
        ${isProdukJadi(k) ? `<div class="field"><label>Jadi produk <span class="small muted">(isi hanya jika nama hasil beda, mis. INABOR10 BGA)</span></label>
          <input class="input" list="dl-produk" data-path="${p}.ProdukHasil" value="${esc(k.ProdukHasil || '')}" placeholder="sama dengan produk di atas" autocomplete="off"></div>` : ''}
        <div class="row2">
          <div class="field"><label>Bahan (kg)</label><input class="input" type="number" inputmode="decimal" data-path="${p}.QttBahan" value="${esc(k.QttBahan)}"></div>
          <div class="field"><label>Hasil (kg)</label><input class="input" type="number" inputmode="decimal" data-path="${p}.QttHasil" value="${esc(k.QttHasil)}"></div>
        </div>
        <div class="field"><label>Disimpan (kg) <span class="small muted">sisa &lt; 1 sak untuk dipakai besok</span></label><input class="input" type="number" inputmode="decimal" data-path="${p}.SisaSimpan" value="${esc(k.SisaSimpan || '')}" placeholder="0"></div>
        <div class="calc" data-calc="${p}">${calcHtml(blokCalc(k))}</div>
        ${simpananHtml(k, ti, gi, ki)}
        ${isProdukJadi(k) && k.Produk.trim() ? (() => { const s = stokProduk(prodKey(k.Produk)); const auto = (k.batchDiambil || []).length && k.batchDiambil.every((x) => x._auto);
          return `<div class="small" style="margin:-2px 0 8px;color:var(--muted)">Stok akhir ${esc(prodKey(k.Produk))}: <b style="color:var(--text)">${fmt.kg(s.total)}</b> · ${s.n} batch${s.crh ? ` · curah ${fmt.kg(s.crh)} <span class="badge ok">otomatis FIFO</span>` : ''}${auto ? ' · diambil otomatis saat kirim' : ''}</div>`; })() : ''}
        ${sumberHtml(k, ti, gi, ki)}
        ${isProdukJadi(k) && kerjaBuka.length ? `<div class="field"><label>Karung dari pekerjaan</label><select class="input" data-path="${p}.IDKerja" data-kerja="1">
          <option value="">— tidak pakai karung baru —</option>
          ${kerjaBuka.map((x) => `<option value="${esc(x.id)}" ${k.IDKerja === x.id ? 'selected' : ''}>${esc(x.nama)} · ${x.isi} kg/sak</option>`).join('')}</select>
          ${k.IDKerja && toNum(k.QttHasil) ? `<div class="small muted" style="margin-top:4px">≈ ${fmt.num(Math.round(toNum(k.QttHasil) / (kerjaBuka.find((x) => x.id === k.IDKerja) || { isi: 25 }).isi * 100) / 100)} lembar terpakai</div>` : ''}</div>` : ''}
        <details class="more"><summary>Jenis, kg/sak, pesanan khusus</summary>
          <div class="row2">
            <div class="field"><label>Jenis</label><select class="input" data-path="${p}.Jenis">
              ${['Produk jadi', 'Bahan baku'].map((j) => `<option ${k.Jenis === j ? 'selected' : ''}>${j}</option>`).join('')}</select></div>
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
        <button class="btn primary block" id="ok">Simpan</button>`, (sh) => {
        let m = mode0;
        const HINT = { normal: 'Dihitung dalam target tim.', training: 'Hadir, tidak dihitung target dan KPI produktivitas.', lain: 'Hadir tapi mengerjakan pekerjaan lain, tidak dihitung target.' };
        const upd = () => { $$('#om button', sh).forEach((b) => b.classList.toggle('on', b.dataset.m === m)); $('#ol', sh).hidden = m !== 'lain'; $('#oh', sh).textContent = HINT[m]; };
        upd();
        $('#om', sh).onclick = (e) => { const b = e.target.closest('[data-m]'); if (b) { m = b.dataset.m; upd(); } };
        $('#ok', sh).onclick = () => {
          if (m === 'lain') { const pk = $('#op', sh).value.trim(); if (!pk) return toast('Isi pekerjaannya', 'bad'); o.Pekerjaan = pk; o.Alasan = $('#oa', sh).value.trim(); if (o.Tipe === 'Training') o.Tipe = 'Harian'; }
          else { o.Pekerjaan = ''; o.Alasan = ''; o.Tipe = m === 'training' ? 'Training' : (o.Tipe === 'Training' ? (o.Skema || 'Borongan') : o.Tipe || 'Borongan'); }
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
    function sumberHtml(k, ti, gi, ki) {
      const bb = isBahanBaku(k);
      const list = bb ? (k.tierDiambil || []) : (k.batchDiambil || []);
      const tot = bb ? list.reduce((s, x) => s + toNum(x.Berat), 0) : list.reduce((s, x) => s + toNum(x.QttDiambil), 0);
      const label = bb ? 'JB bahan yang dipakai' : 'Batch produksi yang diambil';
      const chips = list.map((x) => bb
        ? `<span class="chip">${esc(x.IDKedatangan)} · ${esc(x.KodeTier)} · ${fmt.num(toNum(x.Berat))}</span>`
        : `<span class="chip">${fmt.date(x.Tanggal)} · ${esc(x.Line)} · ${fmt.num(toNum(x.QttDiambil))}${x.Kategori ? ' · ' + esc(x.Kategori) : ''}</span>`).join('');
      return `<div class="field"><label style="display:flex;justify-content:space-between;align-items:center">${label}
          <a href="#" data-act="pickSumber" data-t="${ti}" data-g="${gi}" data-k="${ki}" class="small">${list.length ? 'ubah' : 'pilih'}</a></label>
        ${list.length ? `<div class="chips">${chips}</div><div class="small muted" style="margin-top:6px">${list.length} ${bb ? 'JB' : 'batch'} · total ${fmt.kg(tot)}</div>`
          : `<div class="small muted">Belum dipilih. Pilih agar stok ${bb ? 'bahan' : 'produksi'} berkurang otomatis.</div>`}</div>`;
    }

    /** Jumlah yang sudah terpakai: data di sheet + antrean HP + isian lain di form ini. */
    async function terpakai(skip) {
      const t = await DB.tables(['produksi', 'batchDiambil', 'kedatangan', 'tier', 'tierDiambil']);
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

    async function pickSumber(ti, gi, ki) {
      const k = st.tim[ti].bagian[gi].blok[ki];
      if (!k.Produk.trim()) return toast('Isi nama produk/bahan dulu', 'bad');
      const P = prodKey(k.Produk);
      const { t, tier, batches } = await terpakai(k);
      if (isBahanBaku(k)) {
        const ked = {}; t.kedatangan.forEach((x) => { ked[x.ID] = x; });
        const chosen = new Map((k.tierDiambil || []).map((x) => [x.IDKedatangan + '|' + x.KodeTier, x]));
        const avail = t.tier.filter((x) => {
          const kd = ked[x['ID Kedatangan']]; if (!kd || prodKey(kd.Bahan) !== P || Data.isDel(kd) || Data.isDel(x)) return false;
          if (String(kd.Status).trim() !== 'Ready' || !(toNum(x['Berat (kg)']) > 0)) return false;
          const id = x['ID Kedatangan'] + '|' + x['Kode tier'];
          return chosen.has(id) || (!tier.has(id) && !String(x.Dikerjakan || '').trim());
        }).sort((a, b) => String(ked[a['ID Kedatangan']]['Tanggal datang']).localeCompare(String(ked[b['ID Kedatangan']]['Tanggal datang'])) || (toNum(a.Urutan) - toNum(b.Urutan)));
        const batas14 = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
        const usedT = t.tier.filter((x) => {
          const kd = ked[x['ID Kedatangan']]; if (!kd || prodKey(kd.Bahan) !== P || Data.isDel(kd) || Data.isDel(x) || String(kd.Status).trim() !== 'Ready') return false;
          const id = x['ID Kedatangan'] + '|' + x['Kode tier'];
          return !chosen.has(id) && (tier.has(id) || String(x.Dikerjakan || '').trim()) && String(kd['Tanggal datang']).slice(0, 10) >= batas14;
        });
        if (!avail.length) return toast(`Tidak ada JB ${k.Produk} dari kedatangan Ready yang tersedia`, 'bad');
        const usedRows = usedT.map((x) => { const kd = ked[x['ID Kedatangan']];
          return `<label class="pick selesai"><input type="checkbox" disabled><span><b>${esc(x['Kode tier'])}</b> · ${fmt.date(kd['Tanggal datang'])} · ${esc(kd.Plat || '')}<br><span class="small muted">sudah direbagging</span></span><b class="num">${fmt.num(toNum(x['Berat (kg)']))} kg</b></label>`; }).join('');
        const rows = usedRows + avail.map((x) => { const kd = ked[x['ID Kedatangan']]; const id = x['ID Kedatangan'] + '|' + x['Kode tier'];
          return `<label class="pick"><input type="checkbox" value="${esc(id)}" ${chosen.has(id) ? 'checked' : ''}>
            <span><b>${esc(x['Kode tier'])}</b> · ${fmt.date(kd['Tanggal datang'])} · ${esc(kd.Plat || '')}<br><span class="small muted">${esc(kd.ID)}</span></span>
            <b class="num">${fmt.num(toNum(x['Berat (kg)']))} kg</b></label>`; }).join('');
        openSheet(`<h3>Pilih JB ${esc(P)}</h3><p class="small muted">JB dari kedatangan berstatus Ready. Yang sudah direbagging ditandai dan tidak bisa dipilih.</p>
          <div style="max-height:50vh;overflow:auto">${rows}</div>
          <button class="btn primary block" id="sdone" style="margin-top:12px"><span>Pakai (<span id="scount">0</span>)</span></button>`, (sh) => {
          const upd = () => { const c = $$('input:checked', sh); const tot = c.reduce((s, i) => s + toNum(avail.find((x) => x['ID Kedatangan'] + '|' + x['Kode tier'] === i.value)['Berat (kg)']), 0);
            $('#scount', sh).textContent = `${c.length} JB · ${fmt.kg(tot)}`; };
          sh.onchange = upd; upd();
          $('#sdone', sh).onclick = () => {
            k.tierDiambil = $$('input:checked', sh).map((i, n) => { const x = avail.find((a) => a['ID Kedatangan'] + '|' + a['Kode tier'] === i.value); const kd = ked[x['ID Kedatangan']];
              return { IDKedatangan: kd.ID, KodeTier: x['Kode tier'], Urutan: n + 1, Bahan: kd.Bahan, Plat: kd.Plat, TglDatang: String(kd['Tanggal datang']).slice(0, 10), Berat: toNum(x['Berat (kg)']) }; });
            if (k.tierDiambil.length) k.QttBahan = k.tierDiambil.reduce((s, x) => s + x.Berat, 0);
            closeSheet(); saveDraft(DK, st); render();
          };
        });
      } else {
        const chosen = new Map((k.batchDiambil || []).filter((x) => x.IDBatch).map((x) => [x.IDBatch, x]));
        const avail = batches.filter((x) => x.produk === P && (x.bisaRebag || chosen.has(x.id)))
          .sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.sl.localeCompare(b.sl));
        const batas14 = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
        const usedB = batches.filter((x) => x.produk === P && x.status === 'Selesai' && !chosen.has(x.id) && x.tanggal >= batas14)
          .sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.sl.localeCompare(b.sl));
        if (!avail.length) return toast(`Tidak ada batch ${k.Produk} yang lolos QC dan masih bersisa`, 'bad');
        const usedRows = usedB.map((x) => `<div class="pick pick-batch selesai"><input type="checkbox" disabled>
            <span><b>${fmt.date(x.tanggal)}</b> · ${esc(x.sl)} · ${esc(x.jenisLabel)}<br><span class="small muted">sudah direbagging · ${fmt.num(x.qtt)} kg</span></span></div>`).join('');
        const STIKER = ['', 'SBH', 'SBM', 'FGH', 'FGM'];
        const rows = avail.map((x, i) => { const c = chosen.get(x.id);
          return `<div class="pick pick-batch"><input type="checkbox" data-i="${i}" ${c ? 'checked' : ''}>
            <span><b>${fmt.date(x.tanggal)}</b> · ${esc(x.sl)} · ${esc(x.jenisLabel)}${x.tanda ? ' · ' + esc(x.tanda) : ''}<br><span class="small muted">sisa ${fmt.num(x.sisa)} dari ${fmt.num(x.qtt)} kg</span></span>
            <span class="pick-in"><input class="input" type="number" inputmode="decimal" data-q="${i}" value="${c ? toNum(c.QttDiambil) : x.sisa}" aria-label="Jumlah diambil">
            <select class="input" data-s="${i}" aria-label="Stiker QC di lapangan">${STIKER.map((v) => `<option value="${v}" ${((c && c.Kategori) || '') === v ? 'selected' : ''}>${v || 'stiker…'}</option>`).join('')}</select></span></div>`; }).join('');
        openSheet(`<h3>Pilih batch ${esc(P)}</h3><p class="small muted">Batch lolos QC (pass) yang masih bersisa; yang sudah direbagging ditandai dan tidak bisa dipilih. Jumlah bisa diubah jika hanya sebagian. Isi stiker QC yang terlihat di lapangan.</p>
          <div style="max-height:52vh;overflow:auto">${usedRows}${rows}</div>
          <button class="btn primary block" id="sdone" style="margin-top:12px"><span>Pakai (<span id="scount">0</span>)</span></button>`, (sh) => {
          const picked = () => $$('input[type=checkbox]:checked', sh).map((c) => { const i = +c.dataset.i; return { x: avail[i], q: toNum($(`[data-q="${i}"]`, sh).value), s: $(`[data-s="${i}"]`, sh).value }; });
          const upd = () => { const p = picked(); $('#scount', sh).textContent = `${p.length} batch · ${fmt.kg(p.reduce((s, y) => s + y.q, 0))}`; };
          sh.oninput = sh.onchange = upd; upd();
          $('#sdone', sh).onclick = () => {
            const p = picked();
            const bad = p.find((y) => y.q <= 0 || y.q > y.x.sisa + 0.0001);
            if (bad) return toast(`Jumlah batch ${fmt.date(bad.x.tanggal)} ${bad.x.sl} melebihi sisa ${fmt.num(bad.x.sisa)} kg`, 'bad');
            k.batchDiambil = p.map((y) => ({ IDBatch: y.x.id, Tanggal: y.x.tanggal, Line: y.x.sl, Produk: P, QttDiambil: y.q, SisaA: y.x.sisa, Kategori: y.s }));
            if (k.batchDiambil.length) k.QttBahan = k.batchDiambil.reduce((s, x) => s + x.QttDiambil, 0);
            closeSheet(); saveDraft(DK, st); muatStok().then(render);
          };
        });
      }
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
      const bt = Data.batches(await DB.tables(['produksi', 'batchDiambil']), (await DB.all('outbox')).filter((x) => x.status === 'menunggu'));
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
        return `<div class="sub-card"><div class="hd"><span>Tim ${esc(t.NamaTim)}${t.Skema && x.ton >= 4 ? ' · ' + esc(t.Skema) : ''}</span><span class="small muted">${orang.length} orang</span></div>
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
          sh.querySelector('[data-a=ok]').onclick = () => { closeSheet(); resolve(true); };
        });
      });
    }

    function validate() {
      if (!st.Tanggal) return 'Tanggal wajib diisi.';
      for (const t of st.tim) {
        if (!t.NamaTim) return 'Nama tim belum dipilih.';
        if (isLainTim(t)) {   // 3.8.0
          if (!String(t.PekerjaanTim || '').trim()) return `Tim ${t.NamaTim}: isi nama pekerjaannya.`;
          if (!t.bagian.some((g) => g.orang.length)) return `Tim ${t.NamaTim}: personel hadir belum dipilih.`;
          continue;
        }
        for (const g of t.bagian) {
          if (!g.orang.length && Data.divisiOf(t) === Data.UTAMA) return `Tim ${t.NamaTim}: personel hadir belum dipilih.`;
          for (const k of g.blok) {
            if (!k.Produk.trim()) return `Tim ${t.NamaTim}: produk belum diisi.`;
            if (toNum(k.QttBahan) <= 0) return `Tim ${t.NamaTim}: bahan ${k.Produk} harus > 0.`;
            if (toNum(k.QttHasil) > toNum(k.QttBahan)) return `Tim ${t.NamaTim}: hasil ${k.Produk} melebihi bahan.`;
            if (toNum(k.SisaSimpan) < 0) return `Tim ${t.NamaTim}: disimpan ${k.Produk} tidak boleh negatif.`;
            if (toNum(k.QttHasil) + toNum(k.SisaSimpan) > toNum(k.QttBahan) + 0.001) return `Tim ${t.NamaTim}: hasil + disimpan ${k.Produk} melebihi bahan.`;
            if (pakaiSimpanan(k) > toNum(k.QttBahan) + 0.001) return `Tim ${t.NamaTim}: simpanan dipakai ${k.Produk} melebihi bahan.`;
          }
        }
        // 3.7.0: target tim
        const bb = hasBahanBaku(t), ton = Data.targetTon(t);
        if (bb && (String(t.Target || '') === '' || ton >= 4)) return `Tim ${t.NamaTim}: bahan baku, pilih target 2 ton atau 1 ton per orang.`;
        if (!bb && ton < 4 && !String(t.AlasanSkema || '').trim()) return `Tim ${t.NamaTim}: isi keterangan target ${ton} ton.`;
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
      if (m) { const c = el.querySelector(`[data-calc="${m[1]}"]`); if (c) c.innerHTML = calcHtml(blokCalc(getPath(st, m[1]))); }
      const lb = path.match(/^(tim\.\d+\.bagian\.\d+)\.(IstirahatLembur|JamMulai|JamSelesai)$/);
      if (lb) { const x = el.querySelector(`[data-lembur="${lb[1]}"]`); if (x) x.textContent = fmt.num(Data.jamLembur(getPath(st, lb[1]))) + ' jam'; }
      const tm = path.match(/^tim\.(\d+)\./);
      if (tm && e.type === 'change' && /QttHasil$|IstirahatLembur$/.test(path)) { const ti = +tm[1], x = el.querySelector(`[data-tinfo="${ti}"]`); if (x) { const tmp = document.createElement('div'); tmp.innerHTML = targetHtml(st.tim[ti], ti); const n = tmp.querySelector(`[data-tinfo="${ti}"]`); if (n) x.innerHTML = n.innerHTML; } }
      $('#lapTotals', el).innerHTML = totalsHtml(totals(st));
      saveDraft(DK, st);
    };
    el.onclick = async (e) => {
      const s = e.target.closest('[data-status]');
      if (s) { st.Status = s.dataset.status; saveDraft(DK, st); return render(); }
      const tt = e.target.closest('[data-ttab]');
      if (tt) { if (tt.disabled) return; aktif = +tt.dataset.ttab; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      const sk = e.target.closest('[data-skema]');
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
        case 'addTim': { const used = st.tim.map((x) => x.NamaTim); st.tim.push(newTim(timOpts.find((o) => !used.includes(o)) || '')); aktif = st.tim.length - 1; break; }
        case 'delTim': if (!(await confirmSheet('Hapus tim?', 'Semua isian tim ini akan dihapus.', 'Hapus', true))) return; st.tim.splice(+d.i, 1); aktif = Math.max(0, +d.i - 1); break;
        case 'addBagian': t.bagian.push(newBagian(t.bagian.length + 1)); t.bagian[t.bagian.length - 1].orang = t.bagian[0].orang.map((o) => ({ ...o })); break;
        case 'delBagian': t.bagian.splice(+d.g, 1); break;
        case 'addBlok': t.bagian[+d.g].blok.push(newBlok()); break;
        case 'delBlok': t.bagian[+d.g].blok.splice(+d.k, 1); break;
        case 'delOrang': t.bagian[+d.g].orang.splice(+d.o, 1); break;
        case 'pickOrang': return pickOrang(+d.t, +d.g);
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
          if (err) { const bad = st.tim.findIndex((t) => err.startsWith(`Tim ${t.NamaTim}:`)); if (bad >= 0 && bad !== aktif) { aktif = bad; render(); } return toast(err, 'bad'); }
          await autoCurah();               // 3.6.0: curah CRH tanpa pilih manual
          if (!(await review())) return;   // 3.5.0: penulis memeriksa ringkasan dulu, baru kirim
          const T = totals(st);
          // 3.7.0: tim 2/1 ton → tercapai = Harian, tidak = Training (tim & personel). Target disimpan sebagai angka ton.
          st.tim.forEach((t) => {
            if (isLainTim(t)) { t.bagian.forEach((g) => { g.blok = []; }); if (!isMaster) delete t.Divisi; return; }   // 3.8.0
            t.PekerjaanTim = '';
            const x = timTargetInfo(t, st.Tanggal);
            t.Target = String(x.ton);
            if (!isMaster) delete t.Divisi;
            if (x.ton < 4) { const sk = x.capai ? 'Harian' : 'Training'; t.Skema = sk; t.bagian.forEach((g) => g.orang.forEach((o) => { if (!String(o.Pekerjaan || '').trim()) o.Tipe = sk; })); }
          });
          const out = JSON.parse(JSON.stringify(st));
          out.tim.forEach((t) => { delete t.Mode; });
          out.tim.forEach((t) => t.bagian.forEach((g) => g.blok.forEach((k) => { k.Produk = prodKey(k.Produk); delete k._kerjaManual; delete k._kurang; if (!k.IDKerja) delete k.IDKerja; })));
          out.karungRusak = Object.entries(st.rusak || {}).filter(([id, v]) => toNum(v) > 0 && kerjaBuka.some((x) => x.id === id)).map(([IDKerja, v]) => ({ IDKerja, Lembar: Math.round(toNum(v)) }));
          out.sortir = Object.entries(st.sortirIn || {}).filter(([, v]) => toNum(v) > 0).map(([Jenis, v]) => ({ Jenis, Lembar: Math.round(toNum(v)) }));
          delete out.rusak; delete out.sortirIn; delete out._aktif;
          if (st._editId) {
            out.IDLaporan = st._editId; out.Alasan = String(st._alasan || '').trim();
            delete out._editId; delete out._alasan; delete out._foreman; delete out._final; delete out._catatan;
            await Sync.enqueue('laporan_edit', out, `Edit laporan ${fmt.date(st.Tanggal)} · ${st._foreman || ''} · hasil ${fmt.kg(T.h)}`);
          } else { DS.batal(); await Sync.enqueue('laporan_harian', out,
            `Laporan ${fmt.date(st.Tanggal)} · ${st.tim.length} tim · hasil ${fmt.kg(T.h)}`); }
          await DB.kv(DK, null);
          toast(navigator.onLine ? 'Laporan dikirim · menunggu keputusan Master' : 'Tersimpan di HP. Akan dikirim otomatis saat ada sinyal', 'ok');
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
          st.rusak = st.rusak || {}; st.sortirIn = st.sortirIn || {};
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
        if (!st['Tanggal datang']) return toast('Tanggal wajib diisi', 'bad');
        if (!st.Bahan.trim()) return toast('Bahan wajib diisi', 'bad');
        if (!st.Plat.trim()) return toast('Plat nomor wajib diisi', 'bad');
        const kosong = st.tier.filter((t) => !(toNum(t['Berat (kg)']) > 0));
        if (kosong.length) { render(); return toast(`Berat JB ${kosong.map((t) => t['Kode tier']).join(', ')} belum diisi. Tier kosong tidak bisa disimpan.`, 'bad'); }
        if (isMaster && !st.Status) return toast('Pilih status Ready atau Pending', 'bad');
        const data = JSON.parse(JSON.stringify(st));
        data.Bahan = prodKey(data.Bahan);
        data.tier = data.tier.map((t) => ({ 'Kode tier': t['Kode tier'], 'Berat (kg)': toNum(t['Berat (kg)']) }));
        await Sync.enqueue('kedatangan', data, `Kedatangan ${data.Bahan} · ${data.Plat.toUpperCase()} · ${data.tier.length} JB`);
        await DB.kv('draft_kedatangan', null);
        toast(navigator.onLine ? 'Kedatangan disimpan dan sedang dikirim' : 'Tersimpan di HP. Akan dikirim saat ada sinyal', 'ok');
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
