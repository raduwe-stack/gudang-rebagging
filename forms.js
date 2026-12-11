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
  const saveDraft = (key, state) => { clearTimeout(draftTimer); draftTimer = setTimeout(() => DB.kv(key, state), 400); };

  function datalist(id, items) {
    return `<datalist id="${id}">${items.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>`;
  }

  // ================================================================ LAPORAN HARIAN
  const newBlok = () => ({ Produk: '', QttBahan: '', QttHasil: '', Jenis: 'Produk jadi', KgSak: '', PesananKhusus: '' });
  const newBagian = (n) => ({ Bagian: n, JamMulai: '07:00', JamSelesai: '16:00', orang: [], blok: [newBlok()] });
  const newTim = (name) => ({ NamaTim: name, Skema: '', Target: '', Inner: '', InnerJumlah: '', Forklift: '', AlasanSkema: '', SakPolos: '', SakPolosJumlah: '', bagian: [newBagian(1)] });
  const newLaporan = () => ({ Tanggal: todayISO(), Status: 'Final', tim: [newTim('A')] });

  function blokCalc(k) {
    const b = toNum(k.QttBahan), h = toNum(k.QttHasil), loss = b - h;
    const sak = toNum(k.KgSak) ? h / toNum(k.KgSak) : 0;
    return { b, h, loss, pct: b ? loss / b : 0, sak };
  }
  function totals(st) {
    let b = 0, h = 0, orang = new Set();
    st.tim.forEach((t) => t.bagian.forEach((g) => {
      g.orang.forEach((o) => orang.add(o.Nama));
      g.blok.forEach((k) => { b += toNum(k.QttBahan); h += toNum(k.QttHasil); });
    }));
    return { b, h, loss: b - h, pct: b ? (b - h) / b : 0, orang: orang.size };
  }
  const calcHtml = (c) => `<span>Losses <b>${fmt.kg(c.loss)}</b></span><span class="${c.pct > 0.001 ? 'badge bad' : 'badge ok'}">${fmt.pct(c.pct, 3)}</span>${c.sak ? `<span>≈ <b>${fmt.num(Math.round(c.sak))}</b> sak</span>` : ''}`;

  async function laporan(el, boot, prefill) {
    let st = prefill || (await DB.kv('draft_laporan')) || newLaporan();
    const produk = boot.produk || [];
    const timOpts = Array.from(new Set(['A', 'B', 'C', 'D', 'E', 'F'].concat(boot.tim || [])));

    function render() {
      const T = totals(st);
      el.innerHTML = `
      <div class="view form-wrap">
        <div class="view-head"><h1>Laporan Harian</h1><p>Rebagging per tim · tersimpan otomatis sebagai draf</p></div>
        ${datalist('dl-produk', produk.map((p) => p.Produk))}
        <div class="card">
          <div class="row2">
            <div class="field"><label>Tanggal</label><input class="input" type="date" data-path="Tanggal" value="${esc(st.Tanggal)}" max="${todayISO()}"></div>
            <div class="field"><label>Status</label>
              <div class="seg">${['Final', 'Draft'].map((s) => `<button type="button" data-status="${s}" class="${st.Status === s ? 'on' : ''}">${s}</button>`).join('')}</div>
            </div>
          </div>
        </div>
        ${st.tim.map((t, ti) => timHtml(t, ti, timOpts)).join('')}
        <button class="btn block" data-act="addTim" style="margin:4px 0 14px">${icon('plus')} Tambah tim</button>
        <div class="card" id="lapTotals">${totalsHtml(T)}</div>
        <div class="form-actions">
          <button class="btn" data-act="reset">${icon('trash')}</button>
          <button class="btn primary block" data-act="save">${icon('check')} Simpan laporan</button>
        </div>
      </div>`;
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
        ${t.bagian.map((g, gi) => bagianHtml(g, `${p}.bagian.${gi}`, ti, gi, t.bagian.length)).join('')}
        <button class="btn sm ghost" data-act="addBagian" data-t="${ti}">${icon('plus')} Tambah bagian (ganti jam/shift)</button>
        <details class="more"><summary>Detail lainnya (inner, sak polos, forklift, skema)</summary>
          <div class="row2">
            <div class="field"><label>Inner (kg)</label><input class="input" type="number" inputmode="decimal" data-path="${p}.Inner" value="${esc(t.Inner)}"></div>
            <div class="field"><label>Jumlah inner</label><input class="input" type="number" inputmode="numeric" data-path="${p}.InnerJumlah" value="${esc(t.InnerJumlah)}"></div>
            <div class="field"><label>Sak polos</label><input class="input" data-path="${p}.SakPolos" value="${esc(t.SakPolos)}"></div>
            <div class="field"><label>Jumlah sak polos</label><input class="input" type="number" inputmode="numeric" data-path="${p}.SakPolosJumlah" value="${esc(t.SakPolosJumlah)}"></div>
            <div class="field"><label>Forklift</label><input class="input" data-path="${p}.Forklift" value="${esc(t.Forklift)}" placeholder="mis. D2"></div>
            <div class="field"><label>Skema</label><input class="input" data-path="${p}.Skema" value="${esc(t.Skema)}" placeholder="Borongan / Harian"></div>
          </div>
          <div class="field"><label>Alasan skema</label><input class="input" data-path="${p}.AlasanSkema" value="${esc(t.AlasanSkema)}"></div>
        </details>
      </div>`;
    }

    function bagianHtml(g, p, ti, gi, n) {
      return `<div class="sub-card">
        <div class="hd"><span>Bagian ${gi + 1}</span>${n > 1 ? `<button class="icon-btn" data-act="delBagian" data-t="${ti}" data-g="${gi}">${icon('x')}</button>` : ''}</div>
        <div class="row2">
          <div class="field"><label>Jam mulai</label><input class="input" type="time" data-path="${p}.JamMulai" value="${esc(g.JamMulai)}"></div>
          <div class="field"><label>Jam selesai</label><input class="input" type="time" data-path="${p}.JamSelesai" value="${esc(g.JamSelesai)}"></div>
        </div>
        <div class="field"><label>Personel hadir (${g.orang.length})</label>
          <div class="chips">
            ${g.orang.map((o, oi) => `<button type="button" class="chip on" data-act="delOrang" data-t="${ti}" data-g="${gi}" data-o="${oi}">${esc(o.Nama)} <span class="x">✕</span></button>`).join('')}
            <button type="button" class="chip" data-act="pickOrang" data-t="${ti}" data-g="${gi}">${icon('plus')} Pilih</button>
          </div>
        </div>
        ${g.blok.map((k, ki) => blokHtml(k, `${p}.blok.${ki}`, ti, gi, ki, g.blok.length)).join('')}
        <button class="btn sm ghost" data-act="addBlok" data-t="${ti}" data-g="${gi}">${icon('plus')} Tambah produk</button>
      </div>`;
    }

    function blokHtml(k, p, ti, gi, ki, n) {
      return `<div style="border-top:1px solid var(--line);padding-top:12px;margin-top:4px">
        <div class="field"><label style="display:flex;justify-content:space-between">Produk ${ki + 1}
          ${n > 1 ? `<a href="#" data-act="delBlok" data-t="${ti}" data-g="${gi}" data-k="${ki}" class="small" style="color:var(--bad)">hapus</a>` : ''}</label>
          <input class="input" list="dl-produk" data-path="${p}.Produk" value="${esc(k.Produk)}" placeholder="mis. 10/15 ASP" autocomplete="off"></div>
        <div class="row2">
          <div class="field"><label>Bahan (kg)</label><input class="input" type="number" inputmode="decimal" data-path="${p}.QttBahan" value="${esc(k.QttBahan)}"></div>
          <div class="field"><label>Hasil (kg)</label><input class="input" type="number" inputmode="decimal" data-path="${p}.QttHasil" value="${esc(k.QttHasil)}"></div>
        </div>
        <div class="calc" data-calc="${p}">${calcHtml(blokCalc(k))}</div>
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
        $('#pdone', sh).onclick = () => { closeSheet(); saveDraft('draft_laporan', st); render(); };
      });
    }

    function validate() {
      if (!st.Tanggal) return 'Tanggal wajib diisi.';
      for (const t of st.tim) {
        if (!t.NamaTim) return 'Nama tim belum dipilih.';
        for (const g of t.bagian) {
          if (!g.orang.length) return `Tim ${t.NamaTim}: personel hadir belum dipilih.`;
          for (const k of g.blok) {
            if (!k.Produk.trim()) return `Tim ${t.NamaTim}: produk belum diisi.`;
            if (toNum(k.QttBahan) <= 0) return `Tim ${t.NamaTim}: bahan ${k.Produk} harus > 0.`;
            if (toNum(k.QttHasil) > toNum(k.QttBahan)) return `Tim ${t.NamaTim}: hasil ${k.Produk} melebihi bahan.`;
          }
        }
      }
      return null;
    }

    // ---- event
    el.oninput = el.onchange = (e) => {
      const path = e.target.dataset.path; if (!path) return;
      setPath(st, path, e.target.value);
      if (/\.Produk$/.test(path)) {
        const pr = produk.find((x) => x.Produk === e.target.value);
        const base = path.replace(/\.Produk$/, '');
        if (pr) { if (pr.Jenis) setPath(st, base + '.Jenis', pr.Jenis); const kg = pr.KgSak || pr.KgPerSak; if (kg) setPath(st, base + '.KgSak', kg); }
      }
      const m = path.match(/^(.*\.blok\.\d+)\./);
      if (m) { const c = el.querySelector(`[data-calc="${m[1]}"]`); if (c) c.innerHTML = calcHtml(blokCalc(getPath(st, m[1]))); }
      $('#lapTotals', el).innerHTML = totalsHtml(totals(st));
      saveDraft('draft_laporan', st);
    };
    el.onclick = async (e) => {
      const s = e.target.closest('[data-status]');
      if (s) { st.Status = s.dataset.status; saveDraft('draft_laporan', st); return render(); }
      const tc = e.target.closest('[data-tim]');
      if (tc) { st.tim[+tc.dataset.tim].NamaTim = tc.dataset.val; saveDraft('draft_laporan', st); return render(); }
      const a = e.target.closest('[data-act]'); if (!a) return;
      e.preventDefault();
      const d = a.dataset, t = st.tim[+d.t];
      switch (d.act) {
        case 'addTim': { const used = st.tim.map((x) => x.NamaTim); st.tim.push(newTim(timOpts.find((o) => !used.includes(o)) || '')); break; }
        case 'delTim': if (!(await confirmSheet('Hapus tim?', 'Semua isian tim ini akan dihapus.', 'Hapus', true))) return; st.tim.splice(+d.i, 1); break;
        case 'addBagian': t.bagian.push(newBagian(t.bagian.length + 1)); t.bagian[t.bagian.length - 1].orang = t.bagian[0].orang.map((o) => ({ ...o })); break;
        case 'delBagian': t.bagian.splice(+d.g, 1); break;
        case 'addBlok': t.bagian[+d.g].blok.push(newBlok()); break;
        case 'delBlok': t.bagian[+d.g].blok.splice(+d.k, 1); break;
        case 'delOrang': t.bagian[+d.g].orang.splice(+d.o, 1); break;
        case 'pickOrang': return pickOrang(+d.t, +d.g);
        case 'reset':
          if (!(await confirmSheet('Kosongkan form?', 'Draf laporan ini akan dihapus dari HP.', 'Kosongkan', true))) return;
          st = newLaporan(); await DB.kv('draft_laporan', null); break;
        case 'save': {
          const err = validate(); if (err) return toast(err, 'bad');
          const T = totals(st);
          await Sync.enqueue('laporan_harian', JSON.parse(JSON.stringify(st)),
            `Laporan ${fmt.date(st.Tanggal)} · ${st.tim.length} tim · hasil ${fmt.kg(T.h)}`);
          await DB.kv('draft_laporan', null);
          toast(navigator.onLine ? 'Laporan disimpan dan sedang dikirim' : 'Tersimpan di HP. Akan dikirim otomatis saat ada sinyal', 'ok');
          location.hash = '#/riwayat';
          return;
        }
      }
      saveDraft('draft_laporan', st); render();
    };
    render();
  }

  // ================================================================ KEDATANGAN BAHAN
  const nextTier = (i) => Math.floor(i / 3) + 1 + 'ABC'[i % 3];   // 1A,1B,1C,2A,...
  const newKedatangan = () => ({ 'Tanggal datang': todayISO(), Bahan: '', Plat: '', Keterangan: '', tier: [{ 'Kode tier': '1A', 'Berat (kg)': '' }] });

  async function kedatangan(el, boot, prefill) {
    let st = prefill || (await DB.kv('draft_kedatangan')) || newKedatangan();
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
        </div>
        <div class="card">
          <h3>Tier / JB <span class="badge">${st.tier.length} JB · ${fmt.kg(total())}</span></h3>
          ${st.tier.map((t, i) => `<div class="row3" style="grid-template-columns:72px 1fr 44px;align-items:center;margin-bottom:8px">
              <input class="input" data-t="${i}" data-f="Kode tier" value="${esc(t['Kode tier'])}" style="text-align:center;font-weight:700">
              <input class="input" type="number" inputmode="decimal" data-t="${i}" data-f="Berat (kg)" value="${esc(t['Berat (kg)'])}" placeholder="Berat kg" enterkeyhint="next">
              <button class="icon-btn" data-del="${i}" aria-label="Hapus">${icon('x')}</button></div>`).join('')}
          <button class="btn block" data-act="addTier">${icon('plus')} Tambah JB (${nextTier(st.tier.length)})</button>
          <p class="small muted">Tip: tekan Enter/Next di keyboard setelah mengisi berat untuk langsung menambah JB berikutnya.</p>
        </div>
        <div class="form-actions">
          <button class="btn" data-act="reset">${icon('trash')}</button>
          <button class="btn primary block" data-act="save">${icon('check')} Simpan kedatangan</button>
        </div></div>`;
      if (focusLast) $$('[data-f="Berat (kg)"]', el).pop()?.focus();
    }
    el.oninput = (e) => {
      const d = e.target.dataset;
      if (d.k) st[d.k] = e.target.value;
      else if (d.t !== undefined) st.tier[+d.t][d.f] = e.target.value;
      else return;
      if (d.f === 'Berat (kg)') { const b = $('.badge', el); if (b) b.textContent = `${st.tier.length} JB · ${fmt.kg(total())}`; }
      saveDraft('draft_kedatangan', st);
    };
    el.onkeydown = (e) => {
      if (e.key === 'Enter' && e.target.dataset.f === 'Berat (kg)') {
        e.preventDefault();
        const i = +e.target.dataset.t;
        if (i === st.tier.length - 1) { st.tier.push({ 'Kode tier': nextTier(st.tier.length), 'Berat (kg)': '' }); render(true); }
        else $$('[data-f="Berat (kg)"]', el)[i + 1]?.focus();
      }
    };
    el.onclick = async (e) => {
      const del = e.target.closest('[data-del]');
      if (del) { if (st.tier.length > 1) st.tier.splice(+del.dataset.del, 1); saveDraft('draft_kedatangan', st); return render(); }
      const a = e.target.closest('[data-act]'); if (!a) return;
      if (a.dataset.act === 'addTier') { st.tier.push({ 'Kode tier': nextTier(st.tier.length), 'Berat (kg)': '' }); saveDraft('draft_kedatangan', st); return render(true); }
      if (a.dataset.act === 'reset') {
        if (!(await confirmSheet('Kosongkan form?', 'Draf kedatangan akan dihapus.', 'Kosongkan', true))) return;
        st = newKedatangan(); await DB.kv('draft_kedatangan', null); return render();
      }
      if (a.dataset.act === 'save') {
        st.tier = st.tier.filter((t) => toNum(t['Berat (kg)']) > 0);
        if (!st['Tanggal datang']) return toast('Tanggal wajib diisi', 'bad');
        if (!st.Bahan.trim()) return toast('Bahan wajib diisi', 'bad');
        if (!st.Plat.trim()) return toast('Plat nomor wajib diisi', 'bad');
        if (!st.tier.length) { st.tier = [{ 'Kode tier': '1A', 'Berat (kg)': '' }]; render(); return toast('Isi minimal satu berat JB', 'bad'); }
        const data = JSON.parse(JSON.stringify(st));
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
    const st = prefill || (await DB.kv('draft_catatan')) || { Tanggal: todayISO(), Kategori: 'Umum', Isi: '' };
    const KAT = ['Umum', 'HC', 'Mesin', 'K3', 'Material', 'Lainnya'];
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
