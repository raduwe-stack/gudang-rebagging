/* ============================================================
   FILE: siap.js — Daftar siap rebagging (semua peran, termasuk Viewer tanpa login)
   ------------------------------------------------------------
   Data diambil dari server lewat aksi "siap" (tanpa login), disimpan di HP
   supaya tetap bisa dilihat saat offline.
   Isi: batch QC PASS berjenis SB / FG sak sementara + bahan baku berstatus Ready.
   Yang sudah direbagging tetap tampil (abu-abu, ditandai) beberapa hari terakhir.
   ============================================================ */
const Siap = (() => {
  const JL = { SB: 'SB', FG_SEMENTARA: 'FG sak sementara' };
  let st = { tab: 'batch', q: '', semua: true };

  async function ambil() {
    try {
      const d = await Api.publik('siap');
      d._diambil = Date.now();
      await DB.kv('siap', d);
      return d;
    } catch (e) {
      const c = await DB.kv('siap');
      if (c) return { ...c, _offline: true };
      throw e;
    }
  }

  async function page(el) {
    el.innerHTML = `<div class="view"><div class="view-head"><h1>Siap rebagging</h1><p>Memuat…</p></div>${skeleton()}</div>`;
    let d;
    try { d = await ambil(); }
    catch (e) { el.innerHTML = `<div class="view">${emptyState('cloudOff', 'Daftar belum bisa dimuat', 'Butuh sinyal internet untuk membuka pertama kali.')}</div>`; return; }
    draw(el, d);
  }

  function draw(el, d) {
    const q = prodKey(st.q || '');
    const batch = d.batch.filter((b) => (st.semua || !b.selesai) && (!q || b.produk.includes(q)));
    const bahan = d.bahan.map((k) => ({ ...k, tier: k.tier.filter((t) => st.semua || !t.selesai) }))
      .filter((k) => k.tier.length && (!q || k.bahan.includes(q)));
    const nB = d.batch.filter((b) => !b.selesai).length;
    const nJB = d.bahan.reduce((s, k) => s + k.tier.filter((t) => !t.selesai).length, 0);

    // kelompokkan batch per produk
    const per = {};
    batch.forEach((b) => { (per[b.produk] = per[b.produk] || []).push(b); });
    const produk = Object.keys(per).sort();

    el.innerHTML = `<div class="view">
      <div class="view-head"><h1>${App.ctx.user?.peran === 'ADMIN' ? 'Data' : 'Siap rebagging'}</h1><p>${d._offline ? '<span class="badge warn">offline</span> data terakhir ' : 'Diperbarui '}${fmt.ago(d._diambil)}</p></div>
      <div class="seg" style="margin-bottom:12px">
        <button data-tab="batch" class="${st.tab === 'batch' ? 'on' : ''}">Produk (${nB} batch)</button>
        <button data-tab="bahan" class="${st.tab === 'bahan' ? 'on' : ''}">Bahan baku (${nJB} JB)</button></div>
      <div class="card filters"><div class="row2">
        <div class="field"><label>Cari ${st.tab === 'batch' ? 'produk' : 'bahan'}</label><input class="input" data-q placeholder="mis. 10/15" value="${esc(st.q)}"></div>
        <label class="small" style="display:flex;align-items:center;gap:8px;cursor:pointer;align-self:end;min-height:44px"><input type="checkbox" data-semua ${st.semua ? 'checked' : ''} style="width:20px;height:20px"> Tampilkan yang sudah direbagging (${d.tampilHari} hari terakhir)</label>
      </div></div>
      ${st.tab === 'batch' ? (produk.length ? produk.map((p) => {
        const L = per[p].sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.sl.localeCompare(b.sl));
        const sisa = L.reduce((s, b) => s + b.sisa, 0);
        return `<div class="card"><div class="card-h"><h3>${esc(p)}</h3><span class="badge ${sisa > 0 ? 'ok' : ''}">${fmt.kg(sisa)}</span></div>
          ${L.map((b) => `<div class="item siap ${b.selesai ? 'selesai' : ''}"><div class="body">
            <div class="t">${fmt.date(b.tanggal)} · ${esc(Data.fixSL(b.sl) || '-')}</div>
            <div class="s"><span class="tag">${esc(JL[b.jenis] || b.jenis)}</span> ${b.ambil > 0 && !b.selesai ? 'sebagian diambil · ' : ''}dari ${fmt.kg(b.qtt)}</div></div>
            <div class="r">${b.selesai ? '<span class="badge">Sudah direbagging</span>' : `<b>${fmt.kg(b.sisa)}</b><br><span class="small muted">sisa</span>`}</div></div>`).join('')}</div>`;
      }).join('') : emptyState('layers', 'Tidak ada batch', q ? 'Tidak ada yang cocok dengan pencarian.' : 'Belum ada batch QC PASS yang menunggu rebagging.'))
      : (bahan.length ? bahan.map((k) => `<div class="card"><div class="card-h"><h3>${esc(k.bahan)}</h3><span class="small muted">${fmt.date(k.tanggal)}${k.plat ? ' · ' + esc(k.plat) : ''}</span></div>
          <div class="chips">${k.tier.map((t) => `<span class="chip siap ${t.selesai ? 'selesai' : ''}" title="${t.selesai ? 'Sudah dikerjakan' + (t.dikerjakan ? ' ' + t.dikerjakan : '') : ''}"><b>${esc(t.kode)}</b> ${fmt.kg(t.berat)}${t.selesai ? ' ✓' : ''}</span>`).join('')}</div>
          <p class="small muted" style="margin:8px 0 0">${k.tier.filter((t) => !t.selesai).length} JB siap · ${fmt.kg(k.tier.filter((t) => !t.selesai).reduce((s, t) => s + t.berat, 0))}</p></div>`).join('')
        : emptyState('truck', 'Tidak ada bahan Ready', q ? 'Tidak ada yang cocok dengan pencarian.' : 'Belum ada kedatangan berstatus Ready.'))}
    </div>`;

    el.onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) { st.tab = b.dataset.tab; draw(el, d); } };
    el.onchange = (e) => { if (e.target.matches('[data-semua]')) { st.semua = e.target.checked; draw(el, d); } };
    const qi = $('[data-q]', el);
    qi.oninput = () => { st.q = qi.value; clearTimeout(qi._t); qi._t = setTimeout(() => { draw(el, d); const n = $('[data-q]', el); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 300); };
  }

  return { page };
})();
