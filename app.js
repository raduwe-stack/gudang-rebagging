/* ============================================================
   FILE: app.js — Inti aplikasi: login, navigasi, status online, router
   ============================================================ */
/* 3.18.2 / 3.13.1: animasi pembuka. Logo tumbuh ±1,4 dtk lalu berkilau sampai data siap. Tanpa tulisan memuat (3.13.1).
   Dibuka dari ikon aplikasi terpasang di HP: tunas menguncup sebentar lalu tumbuh lagi (melanjutkan layar pembuka Android). */
const Intro = (() => {
  const el = () => document.getElementById('intro');
  const MIN = 1400;
  let t0 = performance.now(), aktif = !!document.getElementById('intro'), tLama = null, tBatas = null, tCatat = null;
  if (aktif && matchMedia('(display-mode: standalone)').matches && matchMedia('(max-width: 900px)').matches) el().classList.add('dariIkon');
  /** Keterangan kecil di bawah logo setelah ms (mis. "📶 Sinyal lambat"). */
  function catat(t, ms = 3000) {
    clearTimeout(tCatat);
    tCatat = setTimeout(() => { if (!aktif) return; const c = document.getElementById('introLambat'); if (c) { c.innerHTML = t; c.classList.add('on'); } }, ms);
  }
  function jadwal() {
    clearTimeout(tLama); clearTimeout(tBatas);
    tLama = setTimeout(() => { if (aktif) el()?.classList.add('lama'); }, 1500);
    tBatas = setTimeout(() => { if (aktif) selesai(); }, 45000);
  }
  function teks() {}   // 3.13.1: logo pembuka tanpa tulisan memuat (dipertahankan agar pemanggil lama tidak error)
  /** Tampilkan lagi (mis. sesudah login Google pertama: muat semua data). */
  function mulai(ket) {
    const e = el(); if (!e) return;
    aktif = true; t0 = performance.now() - MIN;   // logo langsung utuh (tanpa animasi tumbuh)
    e.classList.remove('hidden', 'keluar', 'siap', 'dariIkon');
    e.querySelectorAll('.lg img').forEach((i) => { i.style.animation = 'none'; i.style.clipPath = 'none'; i.style.opacity = 1; i.style.transform = 'none'; });
    document.getElementById('introLambat')?.classList.remove('on');
    jadwal(); if (ket) catat(ket, 3000);
  }
  /** Selesai menumbuhkan logo (minimal 1,4 dtk sejak dibuka). */
  const utuh = () => new Promise((r) => setTimeout(r, Math.max(0, MIN + 300 - (performance.now() - t0))));
  function selesai() {
    if (!aktif) return; aktif = false;
    clearTimeout(tLama); clearTimeout(tBatas); clearTimeout(tCatat);
    const e = el(); if (!e) return;
    const sisa = Math.max(0, MIN - (performance.now() - t0));
    setTimeout(() => { e.classList.add('keluar'); setTimeout(() => { e.classList.add('hidden'); e.classList.remove('keluar', 'lama'); }, 400); }, sisa);
  }
  if (aktif) jadwal();
  return { teks, catat, mulai, utuh, selesai, get aktif() { return aktif; } };
})();

const App = (() => {
  const ctx = { user: null, boot: null, query: {} };

  // Menu: roles = siapa yang melihat menu ini
  // Peran (2.3.0): VIEWER tanpa login · ADMIN = Viewer + laporan · CAPTAIN = lihat semua tanpa input · MASTER = penuh
  const MC = ['MASTER', 'CAPTAIN'], LOGIN = ['MASTER', 'ADMIN', 'CAPTAIN'], INP = ['MASTER', 'ADMIN'];
  const NAV = [
    { sec: 'UMUM' },
    { id: 'beranda', label: 'Beranda', icon: 'home', mobile: true, roles: LOGIN },   // 3.16: Admin juga punya Beranda
    { id: 'siap', label: 'Siap rebagging', labelPeran: { ADMIN: 'Data' }, icon: 'layers', mobile: ['ADMIN', 'VIEWER'] },
    { id: 'laporan', label: 'Laporan', icon: 'clipboard', mobile: true, roles: LOGIN },
    { id: 'dashboard', label: 'Dashboard', icon: 'chart', mobile: true, roles: MC },
    { id: 'roster', label: 'Roster', icon: 'users', roles: ['ADMIN', 'CAPTAIN'] },   // 3.13: lihat saja (Master memakai Master data)
    { id: 'stok', label: 'Stok', icon: 'box', roles: MC },
    { sec: 'OPERASIONAL', roles: LOGIN },
    { id: 'riwayat', label: 'Antrean kirim', icon: 'list', roles: INP },
    { id: 'produksi', label: 'Produksi & QC', icon: 'layers', roles: MC },
    { id: 'kedatangan', label: 'Kedatangan bahan', icon: 'truck', roles: MC },
    { id: 'karung', label: 'Karung FG', icon: 'box', roles: MC },
    { id: 'input/laporan', label: 'Buat laporan harian', icon: 'plus', roles: INP },
    { id: 'input/catatan', label: 'Catatan', icon: 'note', roles: ['MASTER'] },   // 3.16: catatan hanya Master (seperti aplikasi B)
    { sec: 'MASTER', roles: MC },
    { id: 'kpi', label: 'KPI & Persetujuan', icon: 'target', roles: MC },
    { id: 'rekap', label: 'Rekap laporan', icon: 'clipboard', roles: MC },   // 3.25: laporan final, KPI, rekap per bulan (unduh PDF/spreadsheet)
    { id: 'master', label: 'Master data', icon: 'list', roles: ['MASTER'] },
    { id: 'histori', label: 'Histori', icon: 'clock', roles: MC },
    { sec: 'AKUN' },
    { id: 'akun', label: 'Akun', icon: 'user', roles: LOGIN },
    { id: 'masuk', label: 'Masuk (login)', icon: 'user', roles: ['VIEWER'] },
    { id: 'versi', label: 'Riwayat versi', icon: 'clock' }
  ];
  const can = (item) => !item.roles || item.roles.includes(ctx.user?.peran);
  const lbl = (n) => (n.labelPeran && n.labelPeran[ctx.user?.peran]) || n.label;   // 3.13: Admin melihat "Data" seperti aplikasi B
  const isMob = (n) => can(n) && (n.mobile === true || (Array.isArray(n.mobile) && n.mobile.includes(ctx.user?.peran)));
  const canInput = () => INP.includes(ctx.user?.peran);
  const home = () => (LOGIN.includes(ctx.user?.peran) ? 'beranda' : 'siap');

  const ROUTES = {
    beranda: (el) => Views.beranda(el, ctx),
    siap: (el) => Siap.page(el, ctx),
    karung: (el) => Karung.page(el, ctx),
    masuk: () => keluarViewer(),
    dashboard: (el) => Dash.dashboard(el, ctx),
    stok: (el) => Dash.stok(el, ctx),
    riwayat: (el) => Views.riwayat(el, ctx),
    laporan: (el) => Lap.page(el, ctx),
    versi: (el) => Versi.page(el, ctx),
    akun: (el) => Views.akun(el, ctx),
    kpi: (el) => Kpi.page(el, ctx),
    produksi: (el) => Prod.page(el, ctx),
    kedatangan: (el) => Prod.kedatanganPage(el, ctx),
    histori: (el) => Prod.histori(el, ctx),
    rekap: (el) => Rekap.page(el, ctx),
    master: (el) => MasterData.page(el, ctx),
    roster: (el) => MasterData.lihat(el, ctx),
    'input/produksi': (el) => Prod.form(el, ctx.boot || {}),
    'input/laporan': (el) => Forms.laporan(el, ctx.boot || {}, null, !!ctx.query.edit),
    'input/kedatangan': (el) => Forms.kedatangan(el, ctx.boot || {}),
    'input/catatan': (el) => Forms.catatan(el, ctx.boot || {}, ctx.query.tgl ? { Tanggal: ctx.query.tgl, Kategori: 'Gudang', Isi: '' } : undefined)
  };
  const ROUTE_ROLES = { 'input/produksi': ['MASTER'], 'input/kedatangan': ['MASTER'] };
  NAV.forEach((n) => { if (n.id && n.roles) ROUTE_ROLES[n.id] = n.roles; });

  // ---------------------------------------------------------------- 3.13.1 sidebar laptop
  // ciut jadi ikon (diingat), grup bisa dilipat (diingat), + Input menempel, akun di bawah, penanda bergeser,
  // ikon bergerak kecil saat disorot, nama menu saat diciutkan, intip angka merah saat baris disorot.
  const IK = {
    home: '<g class="ik-home"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/></g>',
    layers: '<g class="ik-layers"><path class="atas" d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/><path d="M3 17.5l9 5 9-5" opacity=".5"/></g>',
    clip: '<g class="ik-clip"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9z"/><path class="l1" d="M9 11h6" pathLength="1"/><path class="l2" d="M9 15h4" pathLength="1"/></g>',
    chart: '<g class="ik-chart"><path d="M3 21h18"/><rect class="b" x="5" y="12" width="3.2" height="7" rx="1"/><rect class="b" x="10.4" y="7" width="3.2" height="12" rx="1"/><rect class="b" x="15.8" y="10" width="3.2" height="9" rx="1"/></g>',
    box: '<g class="ik-box"><path d="M4 10v10h16V10"/><path d="M10 14h4"/><path class="tutup" d="M3 6h18v4H3z"/></g>',
    send: '<g class="ik-send"><g class="pswt"><path d="M4 12l16-8-6 16-3-7z"/><path d="M11 13l9-9"/></g></g>',
    truck: '<g class="ik-truck"><g class="trk"><rect x="2" y="6" width="12" height="10" rx="1.5"/><path d="M14 9.5h4l3 3.5V16h-7z"/><circle cx="6.5" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></g></g>',
    sak: '<g class="ik-sak"><g class="isi"><path d="M7 4h10l-1 3 2 13H6L8 7z"/><path d="M8 7h8"/></g></g>',
    plus: '<g class="ik-plus"><rect x="3" y="3" width="18" height="18" rx="5"/><path d="M12 8v8M8 12h8"/></g>',
    note: '<g class="ik-note"><path d="M5 3h10l4 4v14H5z"/><path d="M15 3v4h4M8 11h8"/><path class="tulis" d="M8 15.5h7" pathLength="1"/><g class="pensil"><path d="M14 18.5l5-5 1.6 1.6-5 5H14z" class="isi-side"/></g></g>',
    target: '<g class="ik-target"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle class="tt" cx="12" cy="12" r="1.4" fill="currentColor"/></g>',
    folder: '<g class="ik-folder"><path d="M3 6h6l2 2h10v11H3z"/><path class="map isi-side" d="M3 19l2-8h18l-2 8z"/></g>',
    db: '<g class="ik-db"><g class="d3"><path d="M4 17.5c0 1.7 3.6 3 8 3s8-1.3 8-3v-3.5"/></g><g class="d2"><path d="M4 14v-3.5M20 14v-3.5M4 14c0 1.7 3.6 3 8 3s8-1.3 8-3"/></g><g class="d1"><ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v4.5c0 1.7 3.6 3 8 3s8-1.3 8-3V6"/></g><path d="M4 14v3.5M20 14v3.5"/></g>',
    clock: '<g class="ik-clock"><circle cx="12" cy="12" r="9"/><path class="jr" d="M12 7v5"/><path d="M12 12l3 2"/></g>',
    users: '<g class="ik-users"><circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5"/><path d="M16 4.5a3.5 3.5 0 010 7M22 20c0-2.6-1.7-4.4-4.2-5.1"/></g>'
  };
  const IK_NAV = { beranda: 'home', siap: 'layers', laporan: 'clip', dashboard: 'chart', roster: 'users', stok: 'box', riwayat: 'send', produksi: 'layers', kedatangan: 'truck', karung: 'sak', 'input/laporan': 'plus', 'input/catatan': 'note', kpi: 'target', rekap: 'folder', master: 'db', histori: 'clock' };
  const PERAN_TX = { MASTER: 'Master', CAPTAIN: 'Captain', ADMIN: 'Admin', VIEWER: 'Viewer' };
  const ls = (k, d) => { try { const v = JSON.parse(localStorage.getItem('rb_side_' + k)); return v == null ? d : v; } catch (e) { return d; } };
  const lsSet = (k, v) => localStorage.setItem('rb_side_' + k, JSON.stringify(v));
  let navKey = '';
  function grupNav() {
    const out = []; let g = null;
    NAV.filter(can).forEach((n) => {
      if (n.sec) { g = { sec: n.sec, id: n.sec.toLowerCase(), items: [] }; out.push(g); return; }
      if (g) g.items.push(n);
    });
    return out.filter((x) => x.items.length && x.id !== 'akun');
  }
  function sidebarHtml(route) {
    const u = ctx.user || {}, lipat = ls('lipat', {}), viewer = u.peran === 'VIEWER';
    const ikon = (n) => (IK_NAV[n.id] ? `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${IK[IK_NAV[n.id]]}</svg>` : icon(n.icon));
    return `<div class="brand"><div class="logo"><img class="lg-c" src="icons/logo.png" alt="URP Agro Industry"><img class="lg-w" src="icons/logo-urp-gelap.png" alt="URP Agro Industry"></div><div class="bt"><b>Gudang Rebagging</b><span>URP AGRO · v${esc(APP_BUILD)}</span></div>
        <button class="ciut-btn" id="ciutBtn" title="Ciutkan sidebar" aria-label="Ciutkan sidebar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M15 6l-6 6 6 6"/></svg></button></div>
      ${canInput() ? `<div class="input-wrap" id="inputWrap"><button class="btn primary btn-input" id="sideInput" data-tip="Input baru">${icon('plus')}<span class="lb">Input</span></button></div>` : ''}
      <nav class="snav" id="snav"><div class="penanda" id="penanda"></div>${grupNav().map((g) => `<button class="sec ${lipat[g.id] ? 'lipat' : ''}" data-g="${g.id}" aria-expanded="${!lipat[g.id]}"><svg class="pnh" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg><span class="lb">${g.sec}</span></button>
        <div class="grp" data-grp="${g.id}" style="height:${lipat[g.id] ? '0px' : 'auto'}">${g.items.map((n) => `<a href="#/${n.id}" class="${route === n.id ? 'active' : ''}" data-tip="${esc(lbl(n))}" data-k="${n.id}">${ikon(n)}<span class="lb">${esc(lbl(n))}</span>${lencanaHtml(lencanaKini[n.id])}</a>`).join('')}</div>`).join('')}</nav>
      <div class="akun-f" id="akunF"><div class="akun-menu" id="akunMenu">
          ${viewer ? `<button data-m="masuk">${icon('user')}Masuk (login)</button>` : `<button data-m="akun">${icon('user')}Akun</button>`}
          <button data-m="versi">${icon('clock')}Riwayat versi</button>
          ${viewer ? '' : `<button data-m="keluar">${icon('logout')}Keluar</button>`}</div>
        <button class="akun-btn" id="akunBtn" data-tip="${esc(u.nama || 'Akun')} · ${PERAN_TX[u.peran] || ''}" aria-haspopup="menu"><span class="av">${u.picture ? `<img src="${esc(u.picture)}" alt="">` : esc((u.nama || '?')[0].toUpperCase())}<i class="on ${navigator.onLine ? '' : 'off'}" id="akunDot"></i></span>
          <span class="akun-tx lb"><b>${esc(u.nama || 'Tamu')}</b><span>${PERAN_TX[u.peran] || ''} · <i id="akunOn" class="${navigator.onLine ? '' : 'off'}">● ${navigator.onLine ? 'Online' : 'Offline'}</i></span></span>
          <svg class="pnh2 lb" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 15l6-6 6 6"/></svg></button></div>`;
  }
  function geserPenanda(anim = true) {
    const p = $('#penanda'), a = $('#snav a.active');
    if (!p) return;
    if (!a || a.closest('.grp').style.height === '0px') { p.style.opacity = 0; return; }
    if (!anim) { p.style.transition = 'none'; requestAnimationFrame(() => requestAnimationFrame(() => { p.style.transition = ''; })); }
    p.style.opacity = 1; p.style.top = a.offsetTop + 'px'; p.style.height = a.offsetHeight + 'px';
  }
  /** Angka merah di judul grup yang dilipat (jumlah angka menu di dalamnya). */
  function lencanaGrup() {
    $$('#snav .sec').forEach((s) => {
      s.querySelector('.lencana')?.remove();
      if (!s.classList.contains('lipat')) return;
      const as = [...$$(`#snav [data-grp="${s.dataset.g}"] a`)], n = as.reduce((t, a) => t + (lencanaKini[a.dataset.k] || 0), 0);
      if (n) { const k = as.find((a) => lencanaKini[a.dataset.k]).dataset.k; s.insertAdjacentHTML('beforeend', lencanaHtml(n).replace('class="lencana', `data-l="${k}" class="lencana`)); }
    });
  }
  async function isiIntip(k) {
    const p = ctx.user?.peran, t = await DB.tables(['laporan', 'tim', 'produksi', 'batchDiambil', 'riwayatQc']);
    const dg = (l) => String(l.Status).toLowerCase() === 'diganti', final = (l) => String(l.Rekap).toLowerCase() === 'direkap';
    const timL = Data.groupBy(t.tim || [], (x) => x.IDLaporan);
    const namaL = (l) => [...new Set((timL.get(l.IDLaporan) || []).map((x) => (Data.isUtama(x.Divisi || l.Divisi) ? 'Tim ' + (x.NamaTim || '-') : x.Divisi)))].join(', ') || l.Divisi || 'Laporan';
    if (k === 'laporan') {
      const ls = p === 'MASTER' ? t.laporan.filter((l) => !dg(l) && !final(l) && l.Status !== 'Draft' && l.Status !== 'Dikembalikan' && !String(l.SumberLama || '').trim())
        : t.laporan.filter((l) => !dg(l) && l.Status === 'Dikembalikan' && (!ctx.user.nama || l.Foreman === ctx.user.nama));
      ls.sort((a, b) => (String(a.Tanggal) < String(b.Tanggal) ? 1 : -1));
      return { j: p === 'MASTER' ? `${ls.length} laporan menunggu Final` : `${ls.length} laporan dikembalikan`, ls: ls.slice(0, 4).map((l) => [`${namaL(l)} · ${fmt.date(String(l.Tanggal).slice(0, 10))}`, l.Status]), lagi: Math.max(0, ls.length - 4), bk: 'Buka Laporan', ke: 'laporan' };
    }
    if (k === 'produksi') {
      const bs = Data.batches(t).filter((b) => b.status === 'Menunggu QC');
      return { j: `${bs.length} batch menunggu QC`, ls: bs.slice(0, 4).map((b) => [`${b.produk} · ${b.sl || b.id}`, fmt.date(b.tanggal)]), lagi: Math.max(0, bs.length - 4), bk: 'Buka Produksi & QC', ke: 'produksi' };
    }
    return null;
  }
  let sideSiap = false, intipT = null, barisT = null;
  function pasangSidebar() {
    const side = $('#sidebar'); if (!side) return;
    side.classList.toggle('ciut', !!ls('ciut', false));
    $('#ciutBtn').onclick = () => {
      side.classList.toggle('ciut'); const c = side.classList.contains('ciut'); lsSet('ciut', c);
      $('#ciutBtn').title = c ? 'Lebarkan sidebar' : 'Ciutkan sidebar'; tipSembunyi();
      setTimeout(() => geserPenanda(false), 10); setTimeout(() => { geserPenanda(false); window.dispatchEvent(new Event('resize')); }, 280);
    };
    const nav = $('#snav');
    nav.onscroll = () => $('#inputWrap')?.classList.toggle('bayang', nav.scrollTop > 2);
    nav.onclick = (e) => {
      const s = e.target.closest('.sec');
      if (s) {
        clearTimeout(barisT); $('#intip')?.classList.remove('on');
        if (side.classList.contains('ciut')) return;
        const lipat = ls('lipat', {}), id = s.dataset.g, g = nav.querySelector(`[data-grp="${id}"]`), tinggi = g.scrollHeight;
        lipat[id] = !lipat[id]; lsSet('lipat', lipat);
        g.style.height = tinggi + 'px'; void g.offsetHeight; g.style.height = lipat[id] ? '0px' : tinggi + 'px';
        if (!lipat[id]) setTimeout(() => { if (!ls('lipat', {})[id]) g.style.height = 'auto'; geserPenanda(); }, 260);
        s.classList.toggle('lipat', lipat[id]); s.setAttribute('aria-expanded', String(!lipat[id]));
        lencanaGrup(); setTimeout(geserPenanda, 10); setTimeout(geserPenanda, 270);
      }
    };
    // akun di bawah
    $('#akunBtn').onclick = (e) => { e.stopPropagation(); $('#akunMenu').classList.toggle('on'); tipSembunyi(); };
    $('#akunMenu').onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return; e.stopPropagation(); $('#akunMenu').classList.remove('on');
      if (b.dataset.m === 'keluar') logout(); else if (b.dataset.m === 'masuk') keluarViewer(); else location.hash = '#/' + b.dataset.m;
    };
    // nama menu saat diciutkan + intip angka merah saat baris disorot
    side.onmouseover = (e) => {
      const l = e.target.closest('.lencana') || e.target.closest('#snav a, #snav .sec')?.querySelector('.lencana');
      if (l && l.offsetParent) { clearTimeout(barisT); clearTimeout(intipT); barisT = setTimeout(() => tampilIntip(l), e.target.closest('.lencana') ? 0 : 250); return; }
      if (!side.classList.contains('ciut')) return;
      const t = e.target.closest('[data-tip]'); if (!t) return;
      const tip = tipEl(), r = t.getBoundingClientRect();
      tip.textContent = t.dataset.tip; tip.style.left = r.right + 12 + 'px'; tip.style.top = r.top + r.height / 2 - 16 + 'px'; tip.classList.add('on');
    };
    side.onmouseout = (e) => {
      if (!e.relatedTarget || !side.contains(e.relatedTarget) || !e.relatedTarget.closest('[data-tip]')) tipSembunyi();
      const asal = e.target.closest('#snav a, #snav .sec, .lencana');
      if (asal && !(e.relatedTarget && asal.contains(e.relatedTarget))) { clearTimeout(barisT); intipT = setTimeout(() => $('#intip')?.classList.remove('on'), 220); }
    };
    side.addEventListener('click', (e) => { const l = e.target.closest('.lencana'); if (l) { e.preventDefault(); e.stopPropagation(); tampilIntip(l); } }, true);
    if (!sideSiap) {
      sideSiap = true;
      document.addEventListener('click', (e) => {
        if (!e.target.closest('.akun-f')) $('#akunMenu')?.classList.remove('on');
        if (!e.target.closest('#intip') && !e.target.closest('.lencana')) $('#intip')?.classList.remove('on');
      });
      window.addEventListener('resize', () => geserPenanda(false));
    }
    requestAnimationFrame(() => geserPenanda(false));
  }
  const tipEl = () => $('#sideTip') || document.body.appendChild(Object.assign(document.createElement('div'), { id: 'sideTip', className: 'side-tip' }));
  const tipSembunyi = () => $('#sideTip')?.classList.remove('on');
  async function tampilIntip(l) {
    clearTimeout(intipT); tipSembunyi();
    const k = l.dataset.l || l.closest('a')?.dataset.k; if (!k) return;
    const d = await isiIntip(k); if (!d || !d.ls.length) return;
    let ip = $('#intip'); if (!ip) { ip = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'intip', className: 'intip' })); ip.onmouseenter = () => clearTimeout(intipT); ip.onmouseleave = () => ip.classList.remove('on'); ip.onclick = (e) => { const b = e.target.closest('[data-ke]'); if (b) { ip.classList.remove('on'); location.hash = '#/' + b.dataset.ke; } }; }
    ip.innerHTML = `<b>${esc(d.j)}</b><ul>${d.ls.map(([a, b]) => `<li>${esc(a)}<span>${esc(b)}</span></li>`).join('')}${d.lagi ? `<li class="muted">dan ${d.lagi} lainnya</li>` : ''}</ul><button class="bk" data-ke="${d.ke}">${esc(d.bk)} ›</button>`;
    const r = (l.closest('a, .sec') || l).getBoundingClientRect();
    ip.style.left = Math.min(Math.max(r.right, $('#sidebar').getBoundingClientRect().right) + 10, innerWidth - 270) + 'px'; ip.style.top = Math.max(8, Math.min(r.top - 10, innerHeight - 180)) + 'px';
    ip.classList.add('on');
  }
  // ---------------------------------------------------------------- render shell
  function renderNav() {
    const route = currentRoute();
    // 3.13.1: sidebar digambar sekali per akun; pindah halaman cukup memindahkan penanda (bergeser halus)
    const u0 = ctx.user || {}, kunci = [u0.peran, u0.nama, u0.picture, canInput(), APP_BUILD].join('|');
    if (kunci !== navKey || !$('#snav')) { navKey = kunci; $('#sidebar').innerHTML = sidebarHtml(route); pasangSidebar(); $('#sideInput')?.addEventListener('click', openInputMenu); }
    else { $$('#snav a').forEach((a) => a.classList.toggle('active', a.dataset.k === route)); geserPenanda(); }
    const mob = NAV.filter(isMob);
    if (ctx.user?.peran === 'ADMIN') mob.sort((a, b) => ['beranda', 'laporan', 'siap'].indexOf(a.id) - ['beranda', 'laporan', 'siap'].indexOf(b.id));   // 3.16: Beranda | Laporan | + | Data | Menu
    const left = mob.slice(0, 2), right = mob.slice(2);
    const link = (n) => `<a href="#/${n.id}" class="${route === n.id ? 'active' : ''}">${icon(n.icon)}<span>${esc(lbl(n))}</span></a>`;
    const inMob = mob.some((n) => n.id === route);
    $('#bottomnav').innerHTML = left.map(link).join('') +
      (canInput() ? `<button class="fab" id="fab" aria-label="Input baru">${icon('plus')}</button>` : `<span class="fab-placeholder"></span>`) +
      right.map(link).join('') +
      `<a href="javascript:void 0" id="mobMenu" class="${inMob ? '' : 'active'}">${icon('list')}<span>Menu</span></a>`;
    $('#mobMenu')?.addEventListener('click', openMenu);
    pasangLencana();   // 3.29
    $('#fab')?.addEventListener('click', openInputMenu);
    const u = ctx.user;
    $('#avatar').innerHTML = u.picture ? `<img src="${esc(u.picture)}" alt="">` : esc((u.nama || '?')[0].toUpperCase());
  }

  /** 3.29: angka merah = pekerjaan yang menunggu peran ini.
      Master: Laporan = Terkirim belum Final; Produksi & QC = batch menunggu QC. Admin: Laporan = dikembalikan Master.
      Di HP, menu yang tidak ada di menu bawah dijumlahkan ke tombol Menu. Angka berdenyut sekali saat bertambah. */
  let lencanaLalu = {}, lencanaKini = {};
  async function hitungLencana() {
    const p = ctx.user?.peran, n = {};
    if (p !== 'MASTER' && p !== 'ADMIN') return n;
    const t = await DB.tables(p === 'MASTER' ? ['laporan', 'produksi', 'batchDiambil', 'riwayatQc'] : ['laporan']);
    const dg = (l) => String(l.Status).toLowerCase() === 'diganti', final = (l) => String(l.Rekap).toLowerCase() === 'direkap';
    if (p === 'MASTER') {
      n.laporan = t.laporan.filter((l) => !dg(l) && !final(l) && l.Status !== 'Draft' && l.Status !== 'Dikembalikan' && !String(l.SumberLama || '').trim()).length;
      n.produksi = Data.batches(t).filter((b) => b.status === 'Menunggu QC').length;
    } else n.laporan = t.laporan.filter((l) => !dg(l) && l.Status === 'Dikembalikan' && (!ctx.user.nama || l.Foreman === ctx.user.nama)).length;
    return n;
  }
  const lencanaHtml = (v, cls = '') => (v > 0 ? `<span class="lencana ${cls}">${v > 99 ? '99+' : v}</span>` : '');
  async function pasangLencana() {
    let n; try { n = await hitungLencana(); } catch (e) { return; }
    lencanaKini = n;
    const naik = (k) => (lencanaLalu[k] != null && n[k] > lencanaLalu[k] ? 'naik' : '');
    $$('#sidebar a[href^="#/"]').forEach((a) => { const k = a.getAttribute('href').slice(2); a.querySelector('.lencana')?.remove(); if (n[k]) a.insertAdjacentHTML('beforeend', lencanaHtml(n[k], naik(k))); });
    lencanaGrup();   // 3.13.1
    const diBawah = new Set();
    $$('#bottomnav a[href^="#/"]').forEach((a) => { const k = a.getAttribute('href').slice(2); diBawah.add(k); a.querySelector('.lencana')?.remove(); if (n[k]) a.insertAdjacentHTML('beforeend', lencanaHtml(n[k], naik(k))); });
    const sisa = Object.keys(n).filter((k) => !diBawah.has(k)).reduce((s, k) => s + (n[k] || 0), 0), m = $('#mobMenu');
    if (m) { m.querySelector('.lencana')?.remove(); const sl = Object.keys(lencanaLalu).filter((k) => !diBawah.has(k)).reduce((s, k) => s + (lencanaLalu[k] || 0), 0); if (sisa) m.insertAdjacentHTML('beforeend', lencanaHtml(sisa, Object.keys(lencanaLalu).length && sisa > sl ? 'naik' : '')); }
    lencanaLalu = n;
  }

  /** Menu lengkap untuk HP (bottom nav hanya memuat 4 menu utama). */
  function openMenu() {
    const route = currentRoute();
    openSheet(`<h3>Menu</h3><div class="menu-grid">${NAV.filter(can).map((n) => n.sec ? `<div class="sec">${n.sec}</div>`
      : `<a href="#/${n.id}" class="${route === n.id ? 'active' : ''}">${icon(n.icon)}<span>${esc(lbl(n))}</span>${lencanaHtml(lencanaKini[n.id])}</a>`).join('')}</div>
      <p class="small muted" style="text-align:center;margin:10px 0 0">v${esc(APP_BUILD)}</p>`, (sh) => {
      sh.onclick = (e) => { if (e.target.closest('a')) closeSheet(); };
    });
  }

  function openInputMenu() {
    if (!canInput()) return;
    const M = ctx.user?.peran === 'MASTER';
    openSheet(`<h3>Input baru</h3>
      ${M ? `<button class="choice" data-go="produksi"><div class="ic">${icon('layers')}</div><div><b>Produksi harian</b><span>Hasil per shift/line: SB, FG sak baru, FG sak sementara</span></div></button>` : ''}
      <button class="choice" data-go="laporan"><div class="ic">${icon('clipboard')}</div><div><b>Laporan harian rebagging</b><span>Tim, personel, bahan & hasil per produk</span></div></button>
      ${M ? `<button class="choice" data-go="kedatangan"><div class="ic">${icon('truck')}</div><div><b>Kedatangan bahan</b><span>Truk, plat, berat per JB/tier</span></div></button>` : ''}
      ${M ? `<button class="choice" data-go="catatan"><div class="ic">${icon('note')}</div><div><b>Catatan per divisi</b><span>Gudang, HC, Sak, Transportasi · tercetak di PDF</span></div></button>` : ''}
      <p class="small muted" style="text-align:center;margin:6px 0 0">${navigator.onLine ? 'Online · data langsung dikirim' : 'Offline · data disimpan di HP dulu'}</p>`, (sh) => {
      sh.onclick = (e) => { const b = e.target.closest('[data-go]'); if (b) { closeSheet(); location.hash = '#/input/' + b.dataset.go; } };
    });
  }

  function currentRoute() {
    const h = location.hash.replace(/^#\/?/, '');
    const [path, qs] = h.split('?');
    ctx.query = Object.fromEntries(new URLSearchParams(qs || ''));
    return ROUTES[path] ? path : home();
  }

  let lastHash = null;
  async function refreshView(opt) {
    if (!ctx.user) return;
    // saringan diganti, atau halaman yang sama digambar ulang (data baru / setelah simpan): layar tetap di tempat (3.27)
    const samaHal = location.hash === lastHash; lastHash = location.hash;
    const tetap = (opt && opt.tetapGulir) || samaHal ? window.scrollY : null;
    const route = currentRoute();
    const el = $('#view');
    el.oninput = el.onchange = el.onclick = el.onkeydown = null;
    if (ROUTE_ROLES[route] && !ROUTE_ROLES[route].includes(ctx.user.peran)) { location.hash = '#/' + home(); return; }
    renderNav();
    const label = NAV.find((n) => n.id === route)?.label || '';
    $('#crumb').classList.remove('hai'); $('#crumb').textContent = 'Sistem Gudang & Rebagging' + (label ? ' › ' + label : '');
    // 3.27: bila halaman lambat digambar, tampilkan kerangka abu-abu (bukan layar kosong)
    const sk = tetap == null ? setTimeout(() => { el.innerHTML = `<div class="view"><div class="view-head"><h1>${esc(label || '')}</h1></div>${skeleton()}</div>`; }, 160) : null;
    try { await ROUTES[route](el); clearTimeout(sk); moreAll(el); nyalakan(el); } catch (err) {
      clearTimeout(sk); console.error(err); el.innerHTML = `<div class="view">${emptyState('alert', 'Halaman gagal dimuat', String(err.message || err))}</div>`; }
    window.scrollTo({ top: tetap == null ? 0 : tetap });
  }

  /** 3.27: baris yang baru diubah menyala kuning sebentar. */
  function nyalakan(el) {
    const ids = Sync.ambilBaru(); if (!ids.length) return;
    const css = (k) => k.replace(/["\\]/g, '');
    ids.forEach(([k, u]) => el.querySelectorAll(`[data-batch="${css(k)}"],[data-ked="${css(k)}"],[data-id="${css(k)}"]`).forEach((r) => { r.style.animationDelay = `-${u}ms`; r.classList.add('nyala'); }));
  }
  /** 3.27: tombol bulat kembali ke atas di halaman panjang. */
  function tombolAtas() {
    const b = document.createElement('button'); b.className = 'ke-atas'; b.id = 'keAtas'; b.setAttribute('aria-label', 'Kembali ke atas');
    b.innerHTML = '<svg class="i" viewBox="0 0 24 24"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
    b.onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });
    document.body.appendChild(b);
    let t = 0; window.addEventListener('scroll', () => { if (t) return; t = requestAnimationFrame(() => { t = 0; b.classList.toggle('on', window.scrollY > 700 && !$('#sheet')); }); }, { passive: true });
    // tinggi judul atas yang menempel → daftar yang menempel berhenti tepat di bawahnya
    const tb = document.querySelector('.topbar');
    const ukur = () => { const s = tb ? getComputedStyle(tb) : null; document.documentElement.style.setProperty('--atas', (s && /sticky|fixed/.test(s.position) && s.display !== 'none' ? tb.offsetHeight : 0) + 'px'); };
    ukur(); if (tb && window.ResizeObserver) new ResizeObserver(ukur).observe(tb); window.addEventListener('resize', ukur);
  }

  // ---------------------------------------------------------------- tema terang (A) / gelap (B)
  const ICON_SUN = '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  const ICON_MOON = '<svg class="i" viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/></svg>';
  function theme() { return document.documentElement.getAttribute('data-theme') || 'light'; }
  function setTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    localStorage.setItem('rb_theme', t);
    document.querySelector('meta[name=theme-color]').setAttribute('content', t === 'dark' ? '#062A22' : '#0B5A4A');
    $('#themeBtn').innerHTML = t === 'dark' ? ICON_SUN : ICON_MOON;
    $('#themeBtn').title = t === 'dark' ? 'Mode terang' : 'Mode gelap';
  }
  const toggleTheme = () => setTheme(theme() === 'dark' ? 'light' : 'dark');

  // ---------------------------------------------------------------- status jaringan
  async function updateNet(state) {
    const n = $('#net'), t = $('#netText');
    const pend = ctx.user ? (await Sync.pending()).length : 0;
    n.classList.toggle('off', !navigator.onLine);
    n.classList.toggle('syncing', !!state?.syncing);
    // 3.21.1: saat kirim/muat cukup titik berkedip, tulisan tetap "Online" (tidak berganti-ganti)
    t.textContent = !navigator.onLine ? (pend ? `Offline · ${pend}` : 'Offline') : state?.syncing ? 'Online' : (pend ? `${pend} menunggu` : 'Online');
    const ao = $('#akunOn'); if (ao) { ao.textContent = '● ' + (navigator.onLine ? 'Online' : 'Offline'); ao.classList.toggle('off', !navigator.onLine); $('#akunDot')?.classList.toggle('off', !navigator.onLine); }
  }

  // ---------------------------------------------------------------- login / logout
  /** 3.13.1: layar masuk baru (gambar gudang, sapaan, tombol Google lewat FedCM; popup tetap cadangan). */
  async function showLogin(msg) {
    Intro.selesai();   // 3.18.2: layar login tidak boleh tertutup animasi
    $('#app').classList.add('hidden');
    const saved = await DB.kv('user'), boot = await DB.kv('boot');
    Masuk.tampil({ user: saved && saved.peran !== 'VIEWER' ? saved : null, harian: false, pesan: msg, boot, onViewer: enterViewer });
    pasangGoogle();
  }
  function pasangGoogle() {
    const g = $('#gbtn'); if (!g) return;
    if (!navigator.onLine) { g.innerHTML = ''; return; }
    if (!Auth.renderButton(g)) {
      g.innerHTML = '<span class="spinner dark"></span>';
      document.addEventListener('gsi-ready', () => Auth.renderButton($('#gbtn')), { once: true });
    }
  }

  async function onLogin() {
    const wasLoggedIn = !!ctx.user;
    if (wasLoggedIn) { updateNet(); Sync.run({ refreshData: false }); return; } // hanya perpanjang token
    Masuk.periksa();
    try {
      localStorage.removeItem('rb_viewer');
      const me = await Api.call('me');
      const prev = await DB.kv('user');
      if (prev && prev.email !== me.email) { await DB.clear('cache'); await DB.kv('boot', null); } // data pengguna lain tidak terbawa
      await DB.kv('user', me);
      Masuk.berhasil(me.nama); Masuk.tandai();   // 3.13.1: login Google = menu harian hari ini sudah dilewati
      await new Promise((r) => setTimeout(r, 600));
      await enterApp(me);
      Masuk.tutup();
      DB.persist();
      Intro.mulai('Memuat semua data untuk pertama kali…');   // 3.18.2 / 3.13.1: perangkat baru menunggu data
      Sync.refresh({ penuh: true }).then(async () => { ctx.boot = await DB.kv('boot'); Data.setBatas(ctx.boot && ctx.boot.batasLosses); refreshView(); Intro.selesai(); }).catch((e) => { Intro.selesai(); handleError(e); });
    } catch (err) {
      Auth.signOut();
      showLogin(err.message);
    }
  }

  /** Viewer: tanpa login, hanya daftar siap rebagging. */
  async function enterViewer() {
    localStorage.setItem('rb_viewer', '1');
    location.hash = '#/siap';
    await enterApp({ peran: 'VIEWER', nama: 'Viewer', email: '' });
  }
  function keluarViewer() {
    localStorage.removeItem('rb_viewer');
    ctx.user = null;
    history.replaceState(null, '', location.pathname);
    showLogin();
  }

  async function enterApp(user) {
    ctx.user = user; Data.setSaldo(['MASTER', 'CAPTAIN'].includes(user && user.peran));   // 3.15: losses setelah saldo excess hanya untuk Master/Captain
    ctx.boot = (await DB.kv('boot')) || { produk: [], bahan: [], tim: [], roster: [] };
    Data.setBatas(ctx.boot.batasLosses);
    $('#login').classList.add('hidden'); $('#app').classList.remove('hidden');
    await refreshView();
    updateNet();
  }

  async function logout() {
    const pend = (await Sync.pending()).length;
    if (pend && !(await confirmSheet('Masih ada data belum terkirim', `${pend} data di HP ini belum masuk spreadsheet. Data tetap tersimpan di HP dan akan terkirim saat kamu login lagi dengan akun yang sama.`, 'Tetap keluar', true))) return;
    Auth.signOut();
    ctx.user = null;
    await DB.kv('user', null);
    await DB.clear('cache');
    showLogin();
  }

  function handleError(err) {
    if (!err) return;
    if (err.code === 'OFFLINE') return;
    if (err.code === 'AUTH') {
      toast('Sesi login habis. Login ulang untuk mengirim data.', 'bad', { label: 'Login', fn: () => Auth.refresh().catch(() => { Auth.signOut(); showLogin('Silakan login ulang. Data antrean di HP tetap aman.'); }) });
      return;
    }
    if (err.code === 'NOT_REGISTERED' || err.code === 'INACTIVE') { Auth.signOut(); showLogin(err.message); return; }
    toast(err.message || 'Terjadi kesalahan', 'bad');
  }

  // ---------------------------------------------------------------- service worker & update
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    const adaSebelumnya = !!navigator.serviceWorker.controller;   // kunjungan pertama: jangan muat ulang
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW gagal:', e));
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloaded || !adaSebelumnya) return;
      if (currentRoute().startsWith('input/')) {               // jangan hilangkan isian form
        toast('Versi baru tersedia', '', { label: 'Muat ulang', fn: () => location.reload() });
        return;
      }
      reloaded = true; location.reload();
    });
  }

  // ---------------------------------------------------------------- start
  async function start() {
    registerSW();
    tombolAtas();   // 3.27
    // 3.16: daftar panjang (data-more / data-bln) dipasang otomatis, juga saat halaman menggambar ulang sendiri (ganti tab)
    let moT = null; new MutationObserver(() => { clearTimeout(moT); moT = setTimeout(() => moreAll($('#view')), 0); }).observe($('#view'), { childList: true, subtree: true });
    Auth.setOnLogin(onLogin);
    Sync.start();
    Sync.on(async (e) => {
      if (e.type === 'start') updateNet({ syncing: true, kirim: e.kirim });
      if (e.type === 'muat') updateNet({ syncing: true, kirim: 0 });
      if (e.type === 'queue') { updateNet(); if (currentRoute() === 'beranda') refreshView(); }   // 3.16: laporan baru langsung tampil "sedang dikirim"
      if (e.type === 'data') {
        ctx.boot = await DB.kv('boot'); Data.setBatas(ctx.boot && ctx.boot.batasLosses);
        // 3.18: nama pengguna yang diubah di spreadsheet langsung terpakai (dulu baru setelah aplikasi ditutup penuh)
        const u = await DB.kv('user');
        if (u && ctx.user && u.email === ctx.user.email && (u.nama !== ctx.user.nama || u.peran !== ctx.user.peran)) {
          ctx.user = { ...ctx.user, ...u, picture: u.picture || ctx.user.picture }; await DB.kv('user', ctx.user); renderNav();
        }
        if (!currentRoute().startsWith('input/')) refreshView();   // jangan ganggu form yang sedang diisi
      }
      if (e.type === 'sent') {   // 3.8.2: langsung saat server menerima, sebelum data dimuat ulang
        if (e.sent && !e.rejected) { const n = $('#net'); n.classList.add('ok-flash'); setTimeout(() => n.classList.remove('ok-flash'), 1200); }   // 3.21.1: tanpa toast kedua; tombol Online berkedip ✓
        if (e.rejected) toast(`${e.rejected} data ditolak server. Cek di Riwayat.`, 'bad', { label: 'Lihat', fn: () => { location.hash = '#/riwayat'; } });
        if (e.sent || e.rejected) { const r = currentRoute(); if (!r.startsWith('input/')) refreshView(); }
      }
      if (e.type === 'done') {
        updateNet();
        if (e.error) handleError(e.error);
      }
    });
    window.addEventListener('hashchange', refreshView);
    window.addEventListener('online', () => { updateNet(); toast('Sinyal kembali · mengirim data…', 'ok'); });
    window.addEventListener('offline', () => { updateNet(); toast('Offline · input tetap bisa, disimpan di HP'); });
    $('#net').addEventListener('click', () => { location.hash = '#/riwayat'; });
    $('#avatar').addEventListener('click', () => { location.hash = ctx.user?.peran === 'VIEWER' ? '#/masuk' : '#/akun'; });
    $('#viewerBtn')?.addEventListener('click', enterViewer);
    setTheme(theme());
    $('#themeBtn').addEventListener('click', toggleTheme);

    const saved = await DB.kv('user');
    if (saved && Auth.adaLogin()) {
      await enterApp(saved);                                   // buka langsung di belakang logo, walau offline
      // 3.13.1: data disiapkan sejak logo tampil. Hasil: 'ok' | 'gagal' | 'offline'
      const dataSiap = new Promise((res) => {
        if (!navigator.onLine) return res('offline');
        const lepas = Sync.on((e) => { if (e.type === 'done') { lepas(); res(e.error ? 'gagal' : 'ok'); } });
        let jalan = false; const go = () => { if (jalan) return; jalan = true; Sync.run().catch(handleError); };
        if (Auth.ready || Auth.sesi()) go(); else document.addEventListener('gsi-ready', go, { once: true });
        setTimeout(() => { if (!Auth.ready) go(); }, 4000);
      });
      let sudah = false; dataSiap.then(() => { sudah = true; });
      const tunggu = (ms) => new Promise((r) => setTimeout(() => r('lewat'), ms));
      if (!Masuk.sudahHariIni()) {
        // pembukaan pertama hari ini (mulai 04:00): logo berkilau, lalu menu "Lanjutkan sebagai …" (1 tekan, bisa tanpa internet)
        await Intro.utuh();
        Masuk.tampil({ user: saved, harian: true, boot: ctx.boot, onViewer: enterViewer,
          onLain: async () => {   // akun lain: keluar dulu (antrean tetap aman), lalu login Google
            const pend = (await Sync.pending()).length;
            if (pend && !(await confirmSheet('Masih ada data belum terkirim', `${pend} data di HP ini belum masuk spreadsheet. Data tetap tersimpan dan terkirim saat akun ini login lagi.`, 'Tetap ganti akun', true))) return;
            Auth.signOut(); ctx.user = null; await DB.kv('user', null); await DB.clear('cache'); showLogin();
          },
          onLanjut: async () => {
            if (Masuk._tekan) return; Masuk._tekan = true; Masuk.tandai();
            if (!sudah && navigator.onLine) { Masuk.tunggu(dataSiap); await Promise.race([dataSiap, tunggu(8000)]); }
            Masuk.berhasil(saved.nama);
            await tunggu(450);
            Masuk.tutup();
            if (!sudah) Masuk.segar(dataSiap);   // 8 detik lewat: masuk dengan data di HP, angka berganti sendiri saat data baru masuk
          } });
        Intro.selesai();
      } else {
        // buka lagi di hari yang sama: hanya logo berkilau; 3 dtk → "Sinyal lambat"; 8 dtk → masuk dengan data di HP
        if (navigator.onLine) Intro.catat('📶 Sinyal lambat<small>Membuka dengan data terakhir di HP…</small>', 3000);
        const r = await Promise.race([dataSiap, tunggu(8000)]);
        Intro.selesai();
        if (r === 'lewat') Masuk.segar(dataSiap);
        else if (r === 'offline') toast('Offline · memakai data tersimpan');
      }
    } else if (localStorage.getItem('rb_viewer')) {
      await enterViewer(); Intro.selesai();
    } else {
      await Intro.utuh(); showLogin();
    }
  }

  return { start, refreshView, openInputMenu, handleError, logout, ctx, toggleTheme, theme };
})();

document.addEventListener('DOMContentLoaded', App.start);
