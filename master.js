/* ============================================================
   FILE: master.js — Master data: Master produk & Roster (3.9.0, khusus Master; roster massal 3.10.0)
   ------------------------------------------------------------
   Master produk : pilihan produk/bahan di semua input. Bila sudah diisi, input hanya
                   menawarkan produk aktif dari daftar ini (nama ganda tidak muncul lagi).
   Roster        : nama personel. Nama baru dari laporan menunggu persetujuan Master.
                   Ganti nama / gabung ikut mengubah nama di kehadiran lama (KPI tetap satu orang).
   Perubahan dikirim lewat antrean (bisa offline) dan tercatat di Histori.
   ============================================================ */
const MasterData = (() => {
  const KAT = ['Produk jadi', 'Bahan baku'];
  const TIPE = ['Borongan', 'Harian', 'Training'];
  const nk = (v) => String(v == null ? '' : v).trim().replace(/\s+/g, ' ').toUpperCase();
  const aktif = (r) => String(r.Aktif).toUpperCase() !== 'TIDAK';
  let pilih = false; const dipilih = new Set();   // 3.10.0: mode pilih banyak di Roster
  const kirim = async (type, data, label) => {
    await Sync.enqueue(type, data, label); closeSheet();
    toast(navigator.onLine ? 'Disimpan dan sedang dikirim' : 'Tersimpan di HP, dikirim saat online', 'ok'); App.refreshView();
  };
  const seg = (id, opts, cur) => `<div class="seg" id="${id}">${opts.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o];
    return `<button type="button" data-v="${esc(v)}" class="${String(cur) === String(v) ? 'on' : ''}">${esc(l)}</button>`; }).join('')}</div>`;
  const segVal = (sh, id) => $(`#${id} button.on`, sh)?.dataset.v ?? '';
  const segWire = (sh) => sh.addEventListener('click', (e) => { const b = e.target.closest('.seg button'); if (!b) return;
    $$('button', b.parentElement).forEach((x) => x.classList.toggle('on', x === b)); b.parentElement.dispatchEvent(new Event('change', { bubbles: true })); });

  /** 3.16: saringan skema (Borongan / Harian / Training) */
  const SKEMA = ['', 'Borongan', 'Harian', 'Training'];
  const chipF = (route, ctx, extra = {}) => `<div class="chips" style="margin-top:10px">${SKEMA.map((v) => {
    const p = new URLSearchParams({ ...extra, ...(ctx.query.q ? { q: ctx.query.q } : {}), ...(v ? { f: v } : {}) }).toString();
    return `<a class="chip ${(ctx.query.f || '') === v ? 'on' : ''}" href="#/${route}${p ? '?' + p : ''}">${v || 'Semua'}</a>`; }).join('')}</div>`;
  const cocokF = (r, ctx) => !ctx.query.f || String(r.Tipe || 'Borongan').toLowerCase() === String(ctx.query.f).toLowerCase();

  async function page(el, ctx) {
    const tab = ['roster', 'hari'].includes(ctx.query.tab) ? ctx.query.tab : 'produk';
    if (tab !== 'roster') { pilih = false; dipilih.clear(); }
    const t = await DB.tables(['master', 'roster', 'kehadiran', 'tim', 'laporan']);
    const pend = (await Sync.pending()).filter((x) => ['master_produk', 'roster', 'roster_banyak', 'hari_khusus'].includes(x.type));
    const nBaru = t.roster.filter((r) => String(r.Status).toLowerCase() === 'baru').length;
    el.innerHTML = `<div class="view">
      <div class="view-head"><h1>Master data</h1><p>Daftar produk dan nama personel yang dipakai sebagai pilihan di semua input</p></div>
      <div class="tim-tabs" style="margin-bottom:12px"><button class="${tab === 'produk' ? 'on' : ''}" data-tab="produk"><b>Master produk</b></button>
        <button class="${tab === 'roster' ? 'on' : ''}" data-tab="roster"><b>Roster${nBaru ? ` (${nBaru} baru)` : ''}</b></button>
        <button class="${tab === 'hari' ? 'on' : ''}" data-tab="hari"><b>Hari khusus</b></button></div>
      ${pend.length ? `<div class="banner">${icon('cloudOff')}<span><b>${pend.length} perubahan</b> belum terkirim. Daftar di bawah berubah setelah terkirim.</span></div>` : ''}
      <div id="mdBody"></div></div>`;
    el.onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) location.hash = '#/master?tab=' + b.dataset.tab; };
    const body = $('#mdBody', el);
    if (tab === 'produk') produkTab(body, t, ctx); else if (tab === 'hari') await hariTab(body, pend); else rosterTab(body, t, ctx);
  }

  // ================================================================ 3.13.1 HARI KHUSUS (tampil di layar masuk)
  const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const tglTx = (k) => { const [y, m, d] = String(k).split('-'); return `${+d} ${BLN[+m - 1]} ${y}`; };
  async function hariTab(body, pend) {
    const boot = (await DB.kv('boot')) || {};
    const hapusTunda = new Set(pend.filter((x) => x.type === 'hari_khusus' && x.data.aksi === 'hapus').map((x) => x.data.ID));
    const tambahTunda = pend.filter((x) => x.type === 'hari_khusus' && x.data.aksi === 'tambah').map((x) => ({ ...x.data, tunda: true }));
    const isi = [...(boot.hariKhusus || []).filter((r) => !hapusTunda.has(r.ID)), ...tambahTunda].sort((a, b) => String(a.Tanggal).localeCompare(String(b.Tanggal)));
    const tetap = (typeof Masuk !== 'undefined' && Masuk.KHUSUS) || [];
    const baris = (r) => `<div class="item"><div class="body"><div class="t">${esc(r.Nama)}</div>
      <div class="s">${tglTx(r.Tanggal)}${r.Sampai && r.Sampai !== r.Tanggal ? ' – ' + tglTx(r.Sampai) : ''} · ${r.Jenis === 'nama' ? 'nama saja' : 'dengan ucapan'}${r.tunda ? ' · belum terkirim' : ''}</div></div>
      <div class="r">${r.ID && !r.tunda ? `<button class="btn ghost sm" data-hk-hapus="${esc(r.ID)}">Hapus</button>` : ''}</div></div>`;
    body.innerHTML = `<div class="card"><div class="row" style="justify-content:space-between;align-items:center"><div><h3 style="margin:0">Acara sendiri</h3>
        <p class="small muted" style="margin:4px 0 0">Tampil di layar masuk pada tanggalnya, untuk semua pengguna.</p></div>
        <button class="btn primary sm" id="hkTambah">+ Tambah</button></div>
        <div class="list" style="margin-top:10px">${isi.length ? isi.map(baris).join('') : '<p class="small muted">Belum ada acara.</p>'}</div></div>
      <div class="card"><h3>Hari nasional dan hari besar Islam</h3><p class="small muted">Sudah ada di aplikasi. Hari yang khidmat hanya menampilkan namanya.</p>
        <div class="list">${tetap.map(([tg, sp, teks, n]) => `<div class="item"><div class="body"><div class="t">${esc(teks)}</div><div class="s">${tglTx(tg)}${sp ? ' – ' + tglTx(sp) : ''}${n ? ' · nama saja' : ''}</div></div></div>`).join('')}</div></div>`;
    body.onclick = async (e) => {
      const h = e.target.closest('[data-hk-hapus]');
      if (h) { e.stopPropagation(); const r = isi.find((x) => x.ID === h.dataset.hkHapus); if (r && confirm(`Hapus "${r.Nama}"?`)) await kirim('hari_khusus', { aksi: 'hapus', ID: r.ID }, 'Hapus hari khusus ' + r.Nama); return; }
      if (e.target.closest('#hkTambah')) formHari();
    };
  }
  function formHari() {
    const hariIni = new Date(Date.now() - 4 * 36e5 + 7 * 36e5).toISOString().slice(0, 10);
    openSheet(`<h3>Tambah hari khusus</h3>
      <div class="field"><label>Nama acara</label><input class="input" id="hkNama" maxlength="80" placeholder="mis. HUT Perusahaan ke-30" autocomplete="off"></div>
      <div class="field"><label>Tanggal</label><input class="input" type="date" id="hkTgl" value="${hariIni}"></div>
      <div class="field"><label>Sampai (opsional, untuk lebih dari 1 hari)</label><input class="input" type="date" id="hkSampai"></div>
      <div class="field"><label>Tampilan</label>${seg('hkJenis', [['ucapan', 'Dengan ucapan'], ['nama', 'Nama saja']], 'ucapan')}
        <p class="small muted" style="margin:6px 0 0">"Nama saja" untuk hari duka atau peringatan yang khidmat.</p></div>
      <button class="btn primary block" id="hkSimpan">Simpan</button>`, (sh) => {
      segWire(sh);
      $('#hkSimpan', sh).onclick = () => {
        const Nama = $('#hkNama', sh).value.trim().replace(/\s+/g, ' '), Tanggal = $('#hkTgl', sh).value, Sampai = $('#hkSampai', sh).value;
        if (Nama.length < 3) return toast('Isi nama acara (minimal 3 huruf)', 'bad');
        if (!Tanggal) return toast('Isi tanggal', 'bad');
        if (Sampai && Sampai < Tanggal) return toast('Tanggal "sampai" tidak boleh sebelum tanggal mulai', 'bad');
        kirim('hari_khusus', { aksi: 'tambah', Tanggal, Sampai: Sampai || '', Nama, Jenis: segVal(sh, 'hkJenis') || 'ucapan' }, 'Tambah hari khusus ' + Nama);
      };
    });
  }

  // ================================================================ MASTER PRODUK
  function produkTab(body, t, ctx) {
    const rows = t.master.filter((r) => nk(r.Produk)).sort((a, b) => nk(a.Produk).localeCompare(nk(b.Produk)));
    const q = nk(ctx.query.q || '');
    const list = rows.filter((r) => !q || nk(r.Produk).includes(q));
    const grp = (k) => list.filter((r) => (r.Kategori || 'Produk jadi') === k);
    const row = (r) => `<div class="item tap" data-p="${esc(nk(r.Produk))}"><div class="body"><div class="t">${esc(nk(r.Produk))}</div>
      <div class="s">${r.Target ? `target ${fmt.num(r.Target)} t/orang` : 'target bawaan'}${r.KgPerSak ? ` · ${fmt.num(r.KgPerSak)} kg/sak` : ''}</div></div>
      <div class="r">${aktif(r) ? '<span class="badge ok">Aktif</span>' : '<span class="badge">Nonaktif</span>'}</div></div>`;
    body.innerHTML = `${!rows.length ? `<div class="card"><h3>Master produk masih kosong</h3>
        <p class="small muted">Selama kosong, pilihan produk diambil dari semua nama yang pernah dipakai (termasuk nama ganda seperti "INABOR10" dan "INABOR 10").
        Isi sekali dari data yang ada, lalu pilihan input hanya memakai daftar ini.</p>
        <button class="btn primary block" data-a="isi">${icon('list')} Isi dari data yang ada</button></div>` : ''}
      <div class="card"><div class="row2"><input class="input" id="mq" placeholder="Cari produk" value="${esc(ctx.query.q || '')}"><button class="btn" data-a="tambah">+ Tambah produk</button></div>
        ${rows.length ? KAT.map((k) => grp(k).length ? `<h4 style="margin:14px 0 6px">${k} <span class="muted small">(${grp(k).length})</span></h4><div class="list" data-more>${grp(k).map(row).join('')}</div>` : '').join('')
          : ''}
        ${rows.length && !list.length ? emptyState('box', 'Tidak ada yang cocok', '') : ''}
        ${rows.length ? `<p class="small muted" style="margin-top:10px">Nama produk tidak bisa diganti karena dipakai data lama. Jika salah tulis, nonaktifkan lalu tambah nama yang benar.</p>` : ''}
      </div>`;
    $('#mq', body).onchange = (e) => { const v = e.target.value.trim(); location.hash = '#/master?tab=produk' + (v ? '&q=' + encodeURIComponent(v) : ''); };
    body.onclick = (e) => {
      const p = e.target.closest('[data-p]'); if (p) return produkSheet(rows.find((r) => nk(r.Produk) === p.dataset.p));
      const a = e.target.closest('[data-a]'); if (!a) return;
      if (a.dataset.a === 'tambah') produkSheet(null, rows);
      if (a.dataset.a === 'isi') isiDariData();
    };
  }

  function produkSheet(r, rows) {
    const baru = !r; r = r || { Kategori: 'Produk jadi', Aktif: 'Ya' };
    const kat = r.Kategori || 'Produk jadi';
    openSheet(`<h3>${baru ? 'Tambah produk' : esc(nk(r.Produk))}</h3>
      ${baru ? `<div class="field"><label>Nama produk</label><input class="input" id="pn" placeholder="mis. INABOR10 BGA" autocomplete="off"></div>` : ''}
      <div class="field"><label>Kategori</label>${seg('pk', KAT, kat)}</div>
      <div class="field"><label>Target bawaan (ton/orang/hari)</label>${seg('pt', [['4', '4 ton'], ['2', '2 ton'], ['1', '1 ton'], ['', 'ikut aturan']], r.Target ? String(toNum(r.Target)) : '')}
        <p class="small muted" style="margin:6px 0 0">Dipakai sebagai pilihan awal target tim di laporan. "Ikut aturan" = produk jadi 4 ton, bahan baku dipilih saat laporan.</p></div>
      <div class="field"><label>Isi sak (kg)</label>${seg('ps', [['25', '25 kg'], ['50', '50 kg'], ['', 'kosong']], r.KgPerSak ? String(toNum(r.KgPerSak)) : '')}</div>
      <div class="field"><label>Status</label>${seg('pa', [['Ya', 'Aktif'], ['Tidak', 'Nonaktif']], aktif(r) ? 'Ya' : 'Tidak')}
        <p class="small muted" style="margin:6px 0 0">Nonaktif = tidak muncul di pilihan input. Data lama tetap ada.</p></div>
      <button class="btn primary block" id="psave">Simpan</button>`, (sh) => {
      segWire(sh);
      $('#psave', sh).onclick = () => {
        const nama = baru ? nk($('#pn', sh).value) : nk(r.Produk);
        if (!nama) return toast('Nama produk wajib diisi', 'bad');
        if (baru && (rows || []).some((x) => nk(x.Produk) === nama)) return toast(nama + ' sudah ada di master', 'bad');
        const item = { Produk: nama, Kategori: segVal(sh, 'pk'), Target: segVal(sh, 'pt'), KgPerSak: segVal(sh, 'ps'), Aktif: segVal(sh, 'pa') !== 'Tidak' };
        kirim('master_produk', { items: [item] }, `${baru ? 'Tambah' : 'Ubah'} master produk ${nama}`);
      };
    });
  }

  /** Master kosong: tawarkan semua nama produk/bahan yang pernah dipakai, Master memilih yang benar. */
  async function isiDariData() {
    const boot = App.ctx.boot || {};
    const bahan = new Set((boot.bahan || []).map(nk));
    const t = await DB.tables(['blok', 'produksi']);
    const pakai = {}; const tambah = (p, n = 1) => { const k = nk(p); if (k) pakai[k] = (pakai[k] || 0) + n; };
    t.blok.forEach((b) => tambah(b.Produk)); t.produksi.forEach((b) => { if (!Data.isDel(b)) tambah(b.Produk); });
    const nama = [...new Set((boot.produk || []).map((p) => nk(p.Produk)).concat([...bahan]))].filter(Boolean).sort();
    const jenisBlok = {}; t.blok.forEach((b) => { if (b.Jenis) jenisBlok[nk(b.Produk)] = b.Jenis; });
    openSheet(`<h3>Isi master dari data yang ada</h3>
      <p class="small muted">Centang nama yang benar. Nama ganda atau salah tulis jangan dicentang (datanya tetap ada, hanya tidak muncul di pilihan). Kategori bisa diubah nanti.</p>
      <div style="max-height:52vh;overflow:auto">${nama.map((n, i) => { const bb = bahan.has(n) || jenisBlok[n] === 'Bahan baku';
        return `<label class="pick"><input type="checkbox" data-i="${i}" checked><span><b>${esc(n)}</b><br><span class="small muted">${bb ? 'Bahan baku' : 'Produk jadi'} · dipakai ${pakai[n] || 0}×</span></span></label>`; }).join('')}</div>
      <button class="btn primary block" id="isave" style="margin-top:12px">Simpan ke master (<span id="icnt">${nama.length}</span>)</button>`, (sh) => {
      sh.onchange = () => { $('#icnt', sh).textContent = $$('input[type=checkbox]:checked', sh).length; };
      $('#isave', sh).onclick = () => {
        const items = $$('input[type=checkbox]:checked', sh).map((c) => { const n = nama[+c.dataset.i]; const bb = bahan.has(n) || jenisBlok[n] === 'Bahan baku';
          return { Produk: n, Kategori: bb ? 'Bahan baku' : 'Produk jadi', Target: '', KgPerSak: '', Aktif: true }; });
        if (!items.length) return toast('Belum ada yang dicentang', 'bad');
        kirim('master_produk', { items }, `Isi master produk (${items.length})`);
      };
    });
  }

  // ================================================================ ROSTER
  function rosterTab(body, t, ctx) {
    const st = (r) => String(r.Status || '').toLowerCase();
    // jumlah hari hadir per nama (laporan versi lama yang diganti tidak dihitung)
    const lap = {}; t.laporan.forEach((l) => { lap[l.IDLaporan] = l; });
    const timLap = {}; t.tim.forEach((x) => { timLap[x.IDTim] = lap[x.IDLaporan]; });
    const hari = {}, akhir = {};
    t.kehadiran.forEach((k) => { const l = timLap[k.IDTim]; if (!l) return; const n = nk(k.Nama), d = String(l.Tanggal || '').slice(0, 10);
      (hari[n] = hari[n] || new Set()).add(d); if (!akhir[n] || d > akhir[n]) akhir[n] = d; });
    const q = nk(ctx.query.q || '');
    const all = t.roster.filter((r) => nk(r.Nama)).sort((a, b) => nk(a.Nama).localeCompare(nk(b.Nama)));
    const list = all.filter((r) => (!q || nk(r.Nama).includes(q)) && cocokF(r, ctx));
    const baru = list.filter((r) => st(r) === 'baru');
    const akt = list.filter((r) => st(r) !== 'baru' && st(r) !== 'ditolak' && st(r) !== 'digabung' && aktif(r));
    const non = list.filter((r) => st(r) !== 'baru' && (st(r) === 'ditolak' || st(r) === 'digabung' || !aktif(r)));
    const info = (r) => { const n = nk(r.Nama); return `${esc(r.Tipe || 'Borongan')}${r.TimDefault ? ' · tim ' + esc(r.TimDefault) : ''} · ${hari[n] ? hari[n].size + ' hari, terakhir ' + fmt.date(akhir[n]) : 'belum pernah hadir'}`; };
    const cek = (r) => pilih ? `<input type="checkbox" class="rcek" data-c="${esc(r.Nama)}" ${dipilih.has(r.Nama) ? 'checked' : ''} style="width:22px;height:22px;margin-right:10px;flex:none">` : '';
    const row = (r) => `<div class="item tap" data-n="${esc(r.Nama)}">${cek(r)}<div class="body"><div class="t">${esc(r.Nama)}</div><div class="s">${info(r)}</div>
      ${r.Catatan && st(r) === 'digabung' ? `<div class="s">${esc(r.Catatan)}</div>` : ''}</div>
      <div class="r">${st(r) === 'digabung' ? '<span class="badge">Digabung</span>' : st(r) === 'ditolak' ? '<span class="badge bad">Ditolak</span>' : aktif(r) ? '' : '<span class="badge">Nonaktif</span>'}</div></div>`;
    body.innerHTML = `<div class="card"><div class="row2"><input class="input" id="rq" placeholder="Cari nama" value="${esc(ctx.query.q || '')}"><button class="btn" data-a="tambah">+ Tambah nama</button></div>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">${pilih
          ? `<button class="btn sm" data-a="semua">Pilih semua</button><button class="btn sm" data-a="batal">Selesai memilih</button><span class="small muted" style="align-self:center">${dipilih.size} dipilih</span>`
          : `<button class="btn sm" data-a="pilih">${icon('check')} Pilih beberapa (aktifkan / nonaktifkan)</button>`}</div>
        ${pilih && dipilih.size ? `<div class="row2" style="margin-top:10px"><button class="btn primary" data-a="on">Aktifkan (${dipilih.size})</button><button class="btn danger" data-a="off">Nonaktifkan (${dipilih.size})</button></div>` : ''}</div>
      ${baru.length ? `<div class="card" style="border:1px solid var(--warn)"><h3>Nama baru dari laporan (${baru.length})</h3>
        <p class="small muted">Nama yang diketik manual di laporan. Setujui jika benar, gabungkan jika sebenarnya orang yang sudah ada (salah tulis), tolak jika keliru.</p>
        ${baru.length > 1 ? `<button class="btn sm primary" data-a="setujuiSemua" style="margin-bottom:8px">Setujui semua (${baru.length})</button>` : ''}
        <div class="list">${baru.map((r) => `<div class="item"><div class="body"><div class="t">${esc(r.Nama)}</div><div class="s">${info(r)}${r.Catatan ? ' · ' + esc(r.Catatan) : ''}</div>
          <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm primary" data-ok="${esc(r.Nama)}">Setujui</button><button class="btn sm" data-gab="${esc(r.Nama)}">Gabungkan…</button><button class="btn sm danger" data-tolak="${esc(r.Nama)}">Tolak</button></div></div></div>`).join('')}</div></div>` : ''}
      <div class="card"><h3>Aktif (${akt.length})</h3>${akt.length ? `<div class="list" data-more ${pilih ? 'data-per="9999"' : ''}>${akt.map(row).join('')}</div>` : emptyState('users', 'Tidak ada nama', '')}</div>
      ${non.length ? `<div class="card"><details${pilih ? ' open' : ''}><summary><b>Nonaktif, digabung, ditolak (${non.length})</b></summary><div class="list" data-more ${pilih ? 'data-per="9999"' : ''} style="margin-top:8px">${non.map(row).join('')}</div></details></div>` : ''}
      <p class="small muted">Nama tidak pernah dihapus agar riwayat kehadiran & KPI tetap utuh. Ganti nama dan gabung ikut mengubah nama di laporan lama.</p>`;
    $('#rq', body).onchange = (e) => { const v = e.target.value.trim(); location.hash = '#/master?tab=roster' + (v ? '&q=' + encodeURIComponent(v) : '') + (ctx.query.f ? '&f=' + ctx.query.f : ''); };
    $('#rq', body).closest('.card').insertAdjacentHTML('beforeend', chipF('master', ctx, { tab: 'roster' }));
    const find = (n) => all.find((r) => r.Nama === n);
    const ulang = () => rosterTab(body, t, ctx);
    body.onclick = async (e) => {
      const c = e.target.closest('[data-c]');
      if (pilih && (c || e.target.closest('[data-n]'))) {   // mode pilih: ketuk baris = centang
        const n = c ? c.dataset.c : e.target.closest('[data-n]').dataset.n;
        if (dipilih.has(n)) dipilih.delete(n); else dipilih.add(n);
        return ulang();
      }
      const ab = e.target.closest('[data-a]')?.dataset.a;
      if (ab === 'pilih') { pilih = true; dipilih.clear(); return ulang(); }
      if (ab === 'batal') { pilih = false; dipilih.clear(); return ulang(); }
      if (ab === 'semua') { const semua = [...akt, ...non.filter((r) => !['ditolak', 'digabung'].includes(st(r)))];
        if (semua.every((r) => dipilih.has(r.Nama))) dipilih.clear(); else semua.forEach((r) => dipilih.add(r.Nama)); return ulang(); }
      if (ab === 'on' || ab === 'off') {
        const nama = [...dipilih], kata = ab === 'on' ? 'Aktifkan' : 'Nonaktifkan';
        if (!(await confirmSheet(`${kata} ${nama.length} nama?`, nama.slice(0, 30).join(', ') + (nama.length > 30 ? ` dan ${nama.length - 30} lainnya` : '') + (ab === 'off' ? '. Nama nonaktif tidak muncul di pilihan personel laporan. Riwayat tetap utuh.' : ''), kata, ab === 'off'))) return;
        pilih = false; dipilih.clear();
        return kirim('roster_banyak', { aksi: ab === 'on' ? 'aktifkan' : 'nonaktifkan', Nama: nama }, `${kata} ${nama.length} nama`);
      }
      if (ab === 'setujuiSemua') {
        if (!(await confirmSheet(`Setujui ${baru.length} nama baru?`, baru.map((r) => r.Nama).join(', ') + '. Periksa dulu nama yang mirip dengan nama lama; yang salah tulis sebaiknya digabungkan.', 'Setujui semua'))) return;
        return kirim('roster_banyak', { aksi: 'setujui', Nama: baru.map((r) => r.Nama) }, `Setujui ${baru.length} nama baru`);
      }
      const ok = e.target.closest('[data-ok]'); if (ok) return kirim('roster', { aksi: 'setujui', Nama: ok.dataset.ok }, `Setujui nama ${ok.dataset.ok}`);
      const gb = e.target.closest('[data-gab]'); if (gb) return gabungSheet(find(gb.dataset.gab), all);
      const tl = e.target.closest('[data-tolak]');
      if (tl) { if (await confirmSheet(`Tolak ${tl.dataset.tolak}?`, 'Nama tidak muncul lagi di pilihan personel. Laporan yang sudah memakai nama ini tidak berubah. Jika orangnya sebenarnya sudah ada, pakai "Gabungkan".', 'Tolak', true))
        kirim('roster', { aksi: 'tolak', Nama: tl.dataset.tolak }, `Tolak nama ${tl.dataset.tolak}`); return; }
      const it = e.target.closest('[data-n]'); if (it) return rosterSheet(find(it.dataset.n), all);
      if (ab === 'tambah') tambahBanyakSheet(all);
    };
  }

  function rosterSheet(r, all) {
    const baru = !r; r = r || { Tipe: 'Borongan', Aktif: 'Ya' };
    const tutup = ['ditolak', 'digabung'].includes(String(r.Status || '').toLowerCase());
    openSheet(`<h3>${baru ? 'Tambah nama' : esc(r.Nama)}</h3>
      <div class="field"><label>Nama</label><input class="input" id="rn" value="${esc(r.Nama || '')}" autocomplete="off">
        ${baru ? '' : '<p class="small muted" style="margin:6px 0 0">Mengganti nama juga mengganti nama ini di semua laporan lama.</p>'}</div>
      <div class="field"><label>Tipe bawaan</label>${seg('rt', TIPE, r.Tipe || 'Borongan')}</div>
      <div class="field"><label>Tim bawaan (opsional)</label><input class="input" id="rtim" value="${esc(r.TimDefault || '')}" placeholder="mis. A"></div>
      <div class="field"><label>Status</label>${seg('ra', [['Ya', 'Aktif'], ['Tidak', 'Nonaktif']], aktif(r) && !tutup ? 'Ya' : 'Tidak')}</div>
      <button class="btn primary block" id="rsave">Simpan</button>
      ${baru || tutup ? '' : `<button class="btn block" id="rgab" style="margin-top:10px">${icon('users')} Gabungkan ke nama lain (orang yang sama)</button>`}`, (sh) => {
      segWire(sh);
      const g = $('#rgab', sh); if (g) g.onclick = () => gabungSheet(r, all);
      $('#rsave', sh).onclick = () => {
        const nama = $('#rn', sh).value.trim().replace(/\s+/g, ' ');
        if (!nama) return toast('Nama wajib diisi', 'bad');
        const bentrok = all.find((x) => nk(x.Nama) === nk(nama) && x !== r);
        if (bentrok) return toast(`${bentrok.Nama} sudah ada. Pakai "Gabungkan" jika orangnya sama.`, 'bad');
        const d = { Tipe: segVal(sh, 'rt'), TimDefault: $('#rtim', sh).value.trim(), Aktif: segVal(sh, 'ra') !== 'Tidak' };
        if (baru) return kirim('roster', { aksi: 'tambah', Nama: nama, ...d }, `Tambah nama ${nama}`);
        kirim('roster', { aksi: 'ubah', Nama: r.Nama, NamaBaru: nama !== r.Nama ? nama : '', ...d }, nama !== r.Nama ? `Ganti nama ${r.Nama} → ${nama}` : `Ubah roster ${r.Nama}`);
      };
    });
  }

  /** 3.10.0: tambah banyak nama sekaligus, satu nama per baris (bisa tempel dari WhatsApp/Excel). */
  function tambahBanyakSheet(all) {
    const ada = new Set(all.map((x) => nk(x.Nama)));
    openSheet(`<h3>Tambah nama</h3>
      <div class="field"><label>Nama (satu nama per baris)</label>
        <textarea class="input" id="tbn" rows="8" placeholder="Andi&#10;Budi Santoso&#10;Joko" style="resize:vertical"></textarea>
        <p class="small muted" style="margin:6px 0 0">Bisa tempel daftar dari WhatsApp atau Excel. Nomor urut di depan nama (1. / 1) / -) dibuang otomatis.</p></div>
      <div class="field"><label>Tipe bawaan (untuk semua nama di atas)</label>${seg('tbt', TIPE, 'Borongan')}</div>
      <div class="field"><label>Tim bawaan (opsional)</label><input class="input" id="tbtim" placeholder="mis. A"></div>
      <div id="tbinfo" class="small muted" style="margin-bottom:10px"></div>
      <button class="btn primary block" id="tbsave">Simpan</button>`, (sh) => {
      segWire(sh);
      const urai = () => {
        const lihat = new Set(), baru = [], sudah = [], ganda = [];
        $('#tbn', sh).value.split(/[\n;]+/).forEach((x) => {
          const n = x.replace(/^\s*(\d+\s*[.)\-:]|[-•*])\s*/, '').trim().replace(/\s+/g, ' ');
          if (!n) return;
          const k = nk(n);
          if (ada.has(k)) sudah.push(n); else if (lihat.has(k)) ganda.push(n); else { lihat.add(k); baru.push(n); }
        });
        return { baru, sudah, ganda };
      };
      const info = () => { const u = urai();
        $('#tbinfo', sh).innerHTML = !u.baru.length && !u.sudah.length ? '' : `<b>${u.baru.length} nama baru</b>${u.sudah.length ? ` · ${u.sudah.length} sudah ada, dilewati (${esc(u.sudah.slice(0, 8).join(', '))}${u.sudah.length > 8 ? '…' : ''})` : ''}${u.ganda.length ? ` · ${u.ganda.length} ganda di daftar dibuang` : ''}`;
        $('#tbsave', sh).textContent = u.baru.length ? `Simpan ${u.baru.length} nama` : 'Simpan'; };
      $('#tbn', sh).oninput = info;
      $('#tbsave', sh).onclick = () => {
        const u = urai();
        if (!u.baru.length) return toast(u.sudah.length ? 'Semua nama sudah ada di roster' : 'Isi minimal satu nama', 'bad');
        const d = { Tipe: segVal(sh, 'tbt'), TimDefault: $('#tbtim', sh).value.trim() };
        if (u.baru.length === 1) return kirim('roster', { aksi: 'tambah', Nama: u.baru[0], Aktif: true, ...d }, `Tambah nama ${u.baru[0]}`);
        kirim('roster_banyak', { aksi: 'tambah', Nama: u.baru, ...d }, `Tambah ${u.baru.length} nama`);
      };
    });
  }

  function gabungSheet(r, all) {
    const tujuan = all.filter((x) => x !== r && aktif(x) && !['ditolak', 'digabung'].includes(String(x.Status || '').toLowerCase()));
    openSheet(`<h3>Gabungkan ${esc(r.Nama)}</h3>
      <p class="small muted">Pilih nama yang benar. Semua kehadiran "${esc(r.Nama)}" diganti menjadi nama itu, lalu "${esc(r.Nama)}" ditandai digabung.</p>
      <input class="input" id="gq" placeholder="Cari nama…" autocomplete="off" style="margin-bottom:10px">
      <div class="chips" id="glist" style="max-height:44vh;overflow:auto"></div>`, (sh) => {
      const draw = (q) => { $('#glist', sh).innerHTML = tujuan.filter((x) => !q || nk(x.Nama).includes(nk(q))).map((x) => `<button type="button" class="chip" data-ke="${esc(x.Nama)}">${esc(x.Nama)}</button>`).join('') || '<span class="muted small">Tidak ada nama cocok</span>'; };
      draw('');
      $('#gq', sh).oninput = (e) => draw(e.target.value);
      $('#glist', sh).onclick = async (e) => {
        const b = e.target.closest('[data-ke]'); if (!b) return;
        if (await confirmSheet(`Gabungkan ke ${b.dataset.ke}?`, `"${r.Nama}" di semua laporan menjadi "${b.dataset.ke}". Tidak bisa dibatalkan otomatis.`, 'Gabungkan'))
          kirim('roster', { aksi: 'gabung', Nama: r.Nama, Ke: b.dataset.ke }, `Gabung ${r.Nama} → ${b.dataset.ke}`);
      };
    });
  }

  // 3.13: Roster lihat saja (Admin/Captain) — tanpa kolom tim karena anggota tim berubah-ubah
  async function lihat(el, ctx) {
    const t = await DB.tables(['roster']);
    const q = nk(ctx.query.q || '');
    const st = (r) => String(r.Status || '').toLowerCase();
    const all = t.roster.filter((r) => nk(r.Nama) && aktif(r) && !['ditolak', 'digabung'].includes(st(r)))
      .sort((a, b) => nk(a.Nama).localeCompare(nk(b.Nama)));
    const list = all.filter((r) => (!q || nk(r.Nama).includes(q)) && cocokF(r, ctx));
    el.innerHTML = `<div class="view"><div class="view-head"><h1>Roster</h1><p>${all.length} nama aktif · lihat saja</p></div>
      <div class="card"><input class="input" id="rq" placeholder="Cari nama" value="${esc(ctx.query.q || '')}">${chipF('roster', ctx)}
        <p class="small muted" style="margin:8px 0 0">Nama baru cukup diketik di laporan. Master yang menyetujui.</p></div>
      <div class="card list" data-more>${list.length ? list.map((r) => `<div class="item"><div class="body"><div class="t">${esc(r.Nama)}</div><div class="s">${esc(r.Tipe || 'Borongan')}</div></div>
        <div class="r">${st(r) === 'baru' ? '<span class="badge warn">Menunggu Master</span>' : ''}</div></div>`).join('') : '<p class="muted">Tidak ada nama.</p>'}</div></div>`;
    $('#rq', el).onchange = (e) => { const v = e.target.value.trim(); location.hash = '#/roster' + (v ? '?q=' + encodeURIComponent(v) + (ctx.query.f ? '&f=' + ctx.query.f : '') : ctx.query.f ? '?f=' + ctx.query.f : ''); };
  }

  return { page, lihat };
})();
