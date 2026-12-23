/* ============================================================
   FILE: siap.js — Daftar siap rebagging (semua peran, termasuk Viewer tanpa login)
   ------------------------------------------------------------
   Data diambil dari server lewat aksi "siap" (tanpa login), disimpan di HP
   supaya tetap bisa dilihat saat offline.
   Isi: batch QC PASS berjenis SB / FG sak sementara + bahan baku berstatus Ready.
   Yang sudah direbagging tetap tampil (abu-abu, ditandai) beberapa hari terakhir.
   ============================================================ */
const Siap = (() => {
  const JL = { SB: 'SB', FG_SEMENTARA: 'FG sak sementara', FG_PERLU: 'FG perlu rebagging', FG_BARU: 'FG sak baru' };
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

  // 3.18.1: Master/Captain/Admin — dihitung dari data yang sudah ada di perangkat (sama dengan aturan server Viewer.gs), tanpa menunggu server
  const TAMPIL_HARI = 14;
  const d10 = (v) => String(v || '').slice(0, 10);
  async function lokal() {
    const t = await DB.tables(['produksi', 'batchDiambil', 'kedatangan', 'tier', 'tierDiambil', 'laporan', 'tim', 'blok', 'riwayatQc']);
    const adj = Data.penyesuaian(t, (await DB.all('outbox')).filter((x) => x.status === 'menunggu'));   // 3.23
    if (!t.produksi.length && !t.kedatangan.length) return null;   // cache belum terisi → pakai server
    const del = (r) => !!String(r.Dihapus || '').trim();
    const bd = new Date(Date.now() - TAMPIL_HARI * 864e5), batas = `${bd.getFullYear()}-${String(bd.getMonth() + 1).padStart(2, '0')}-${String(bd.getDate()).padStart(2, '0')}`;
    const ambil = {}, ambilTgl = {};
    t.batchDiambil.forEach((x) => { if (String(x.Hitung).toUpperCase() === 'TIDAK') return;
      ambil[x.IDBatch] = (ambil[x.IDBatch] || 0) + toNum(x.QttDiambil); const tg = d10(x.Tanggal); if (tg > (ambilTgl[x.IDBatch] || '')) ambilTgl[x.IDBatch] = tg; });
    const batch = [];
    t.produksi.forEach((r) => {
      if (!r.IDBatch || del(r)) return;
      const jenis = String(r.Jenis).toUpperCase(), kemasan = String(r.Kemasan).toUpperCase(), asal = String(r.Asal || 'PRODUKSI').toUpperCase();
      const izin = String(r.QC).toUpperCase() === 'REJECT' ? Math.max(0, toNum(r.IzinKg)) : 0;   // 3.26: reject yang boleh direbagging
      if ((String(r.QC).toUpperCase() !== 'PASS' && !(izin > 0)) || asal === 'DIALIHKAN') return;
      const perlu = /PERLU REBAGGING/i.test(String(r.Tanda || ''));   // 3.21
      if (jenis === 'FG' && kemasan === 'SAK BARU' && !perlu && !(izin > 0)) return;
      const qtt = toNum(r.Qtt), a = ambil[r.IDBatch] || 0, sisa = Math.max(0, (izin > 0 ? izin : qtt) - a + ((adj[r.IDBatch] || {}).net || 0)), selesai = sisa <= 0.0001;
      if (selesai && (ambilTgl[r.IDBatch] || d10(r.Tanggal)) < batas) return;
      batch.push({ id: r.IDBatch, tanggal: d10(r.Tanggal), sl: String(r['Shift/Line'] || ''), produk: prodKey(r.Produk), jenis: jenis === 'SB' ? 'SB' : perlu ? 'FG_PERLU' : izin > 0 && kemasan === 'SAK BARU' ? 'FG_BARU' : 'FG_SEMENTARA', qtt, ambil: a, sisa, selesai,
        stiker: String(r.Stiker || '').trim().toUpperCase() || Data.stikerAuto(r), izin: izin > 0, penyetuju: r.IzinPenyetuju || '', izinKet: r.IzinKet || '' });
    });
    const ked = {};
    t.kedatangan.forEach((k) => { if (!k.ID || del(k) || String(k.Status).trim().toLowerCase() !== 'ready') return;
      ked[k.ID] = { id: k.ID, tanggal: d10(k['Tanggal datang']), bahan: prodKey(k.Bahan), plat: String(k.Plat || ''), tier: [] }; });
    const diambil = new Set(t.tierDiambil.map((x) => x.IDKedatangan + '|' + x.KodeTier));
    t.tier.forEach((x) => { const k = ked[x['ID Kedatangan']]; if (!k || del(x)) return;
      const dk = d10(x.Dikerjakan), kode = String(x['Kode tier'] || '');
      k.tier.push({ kode, urutan: toNum(x.Urutan), berat: toNum(x['Berat (kg)']), selesai: !!dk || diambil.has(k.id + '|' + kode), dikerjakan: dk }); });
    const bahan = Object.values(ked).filter((k) => {
      if (!k.tier.length) return false;
      k.tier.sort((a, b) => a.urutan - b.urutan);
      const terakhir = k.tier.reduce((m, x) => (x.dikerjakan > m ? x.dikerjakan : m), k.tanggal);
      return k.tier.some((x) => !x.selesai) || terakhir >= batas;
    });
    return { batch, bahan, tampilHari: TAMPIL_HARI, _diambil: (await DB.kv('lastRefresh')) || Date.now(), _lokal: true };
  }

  async function page(el) {
    const login = App.ctx.user && App.ctx.user.peran !== 'VIEWER';
    if (login) { const d = await lokal().catch(() => null); if (d) return draw(el, d); }
    // Viewer (atau cache belum ada): salinan terakhir langsung tampil, lalu diperbarui di belakang
    const c = await DB.kv('siap');
    const diSiap = () => /^#\/siap/.test(location.hash) || (!location.hash && !login);
    if (c) {
      draw(el, { ...c, _baru: true });
      ambil().then((d) => { if (!d._offline && diSiap() && el.querySelector('[data-q]') !== document.activeElement) draw(el, d); }).catch(() => {});
      return;
    }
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
      <div class="view-head"><h1>${App.ctx.user?.peran === 'ADMIN' ? 'Data' : 'Siap rebagging'}</h1><p>${d._offline ? '<span class="badge warn">offline</span> data terakhir ' : 'Diperbarui '}${fmt.ago(d._diambil)}${d._baru ? ' · memperbarui…' : ''}</p></div>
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
            ${b.izin ? '<div style="margin:3px 0"><span class="badge bad">Reject · boleh direbagging</span></div>' : ''}
            <div class="s"><span class="tag">${esc(JL[b.jenis] || b.jenis)}</span>${b.stiker ? ` <span class="tag">stiker ${esc(b.stiker)}</span>` : ''} ${b.ambil > 0 && !b.selesai ? 'sebagian diambil · ' : ''}dari ${fmt.kg(b.qtt)}</div>
            ${b.izin && b.penyetuju ? `<div class="s">Disetujui ${esc(b.penyetuju)}${b.izinKet ? ' · ' + esc(b.izinKet) : ''}</div>` : ''}</div>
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

  return { page, lokal };
})();
