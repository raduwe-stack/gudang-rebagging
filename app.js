/* ============================================================
   FILE: app.js — Inti aplikasi: login, navigasi, status online, router
   ============================================================ */
/* 3.18.2: animasi pembuka. Logo tumbuh ±1,4 dtk; bila data belum siap, logo berkilau + keterangan proses sampai siap.
   Data dianggap siap = pemeriksaan/muat data pertama ke server selesai (atau offline → pakai data tersimpan). */
const Intro = (() => {
  const el = () => document.getElementById('intro');
  const MIN = 1400;
  let t0 = performance.now(), aktif = !!document.getElementById('intro'), tLama = null, tLewati = null, tBatas = null, tDetik = null, teksNow = '';
  function teks(t, sub) {
    if (!aktif) return; teksNow = t;
    const a = document.getElementById('introTx'), b = document.getElementById('introSub');
    if (a) a.textContent = t; if (b && sub !== undefined) b.textContent = sub || '\u00a0';
  }
  function jadwal(lama) {
    clearTimeout(tLama); clearTimeout(tLewati); clearTimeout(tBatas); clearInterval(tDetik);
    tLama = setTimeout(() => { if (aktif) el()?.classList.add('lama'); }, lama ? 0 : 1500);
    tLewati = setTimeout(() => { const b = document.getElementById('introLewati'); if (aktif && b) b.hidden = false; }, 8000);
    tBatas = setTimeout(() => { if (aktif) selesai('Jaringan lambat · membuka data tersimpan', true); }, 45000);
    const mulai = Date.now();
    tDetik = setInterval(() => { const b = document.getElementById('introSub'); if (aktif && b && Date.now() - mulai > 2500) b.textContent = `${Math.round((Date.now() - mulai) / 1000)} detik${Date.now() - mulai > 10000 ? ' · sinyal lambat, tetap memuat' : ''}`; }, 500);
  }
  /** Tampilkan lagi (mis. sesudah login pertama: muat semua data). */
  function mulai(t) {
    const e = el(); if (!e) return;
    aktif = true; t0 = performance.now() - MIN;   // logo langsung utuh (tanpa animasi tumbuh)
    e.classList.remove('hidden', 'keluar', 'siap');
    e.querySelectorAll('.lg img').forEach((i) => { i.style.animation = 'none'; i.style.clipPath = 'none'; i.style.opacity = 1; i.style.transform = 'none'; });
    teks(t || 'Memuat data…', ''); jadwal(true);
  }
  function selesai(pesan, cepat) {
    if (!aktif) return; aktif = false;
    clearTimeout(tLama); clearTimeout(tLewati); clearTimeout(tBatas); clearInterval(tDetik);
    const e = el(); if (!e) return;
    const sisa = Math.max(0, MIN - (performance.now() - t0));
    setTimeout(() => {
      e.classList.add('siap'); e.classList.remove('lama');
      const a = document.getElementById('introTx'), b = document.getElementById('introSub'), lw = document.getElementById('introLewati');
      if (a) a.textContent = pesan || '✓ Data siap'; if (b) b.textContent = '\u00a0'; if (lw) lw.hidden = true;
      setTimeout(() => { e.classList.add('keluar'); setTimeout(() => { e.classList.add('hidden'); e.classList.remove('keluar'); }, 400); }, cepat || pesan ? 900 : 250);
    }, sisa);
  }
  if (aktif) {
    jadwal(false);
    document.getElementById('introLewati')?.addEventListener('click', () => selesai('Membuka data tersimpan…', true));
  }
  return { teks, mulai, selesai, get aktif() { return aktif; } };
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

  // ---------------------------------------------------------------- render shell
  function renderNav() {
    const route = currentRoute();
    $('#sidebar').innerHTML = `<div class="brand"><div class="logo"><img class="lg-c" src="icons/logo.png" alt="URP Agro Industry"><img class="lg-w" src="icons/logo-white.png" alt="URP Agro Industry"></div><div><b>Gudang Rebagging</b><span>URP AGRO · v${esc(APP_BUILD)}</span></div></div>
      ${canInput() ? `<button class="btn primary btn-input" id="sideInput">${icon('plus')} Input</button>` : ''}
      ${NAV.filter(can).map((n) => n.sec ? `<div class="sec">${n.sec}</div>`
        : `<a href="#/${n.id}" class="${route === n.id ? 'active' : ''}">${icon(n.icon)}${esc(lbl(n))}</a>`).join('')}`;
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
    $('#sideInput')?.addEventListener('click', openInputMenu);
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
  }

  // ---------------------------------------------------------------- login / logout
  function showLogin(msg) {
    Intro.selesai();   // 3.18.2: layar login tidak boleh tertutup animasi
    $('#app').classList.add('hidden'); $('#login').classList.remove('hidden');
    const m = $('#loginMsg');
    m.classList.toggle('hidden', !msg); m.textContent = msg || '';
    if (!navigator.onLine) { $('#gbtn').innerHTML = '<span class="muted small">Butuh sinyal internet untuk login pertama kali.</span>'; return; }
    if (!Auth.renderButton($('#gbtn'))) {
      $('#gbtn').innerHTML = '<span class="spinner dark"></span>';
      document.addEventListener('gsi-ready', () => Auth.renderButton($('#gbtn')), { once: true });
    }
  }

  async function onLogin() {
    const wasLoggedIn = !!ctx.user;
    if (wasLoggedIn) { updateNet(); Sync.run({ refreshData: false }); return; } // hanya perpanjang token
    $('#gbtn').innerHTML = '<span class="spinner dark"></span>';
    try {
      localStorage.removeItem('rb_viewer');
      const me = await Api.call('me');
      const prev = await DB.kv('user');
      if (prev && prev.email !== me.email) { await DB.clear('cache'); await DB.kv('boot', null); } // data pengguna lain tidak terbawa
      await DB.kv('user', me);
      await enterApp(me);
      DB.persist();
      Intro.mulai('Memuat semua data (login pertama)…');   // 3.18.2
      Sync.refresh({ penuh: true }).then(async () => { ctx.boot = await DB.kv('boot'); Data.setBatas(ctx.boot && ctx.boot.batasLosses); refreshView(); Intro.selesai(); }).catch((e) => { Intro.selesai('Gagal memuat data', true); handleError(e); });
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
      await enterApp(saved);                                   // buka langsung, walau offline
      if (navigator.onLine) {
        // 3.18.2: layar pembuka tetap tampil sampai pemeriksaan data pertama selesai
        Intro.teks('Memeriksa data terbaru…');
        const lepas = Sync.on((e) => {
          if (!Intro.aktif) return lepas();
          if (e.type === 'start' && e.kirim) Intro.teks(`Mengirim ${e.kirim} data dari perangkat…`);
          if (e.type === 'muat') Intro.teks('Memuat data dari server…');
          if (e.type === 'done') { lepas(); Intro.selesai(e.error ? 'Gagal memuat · membuka data tersimpan' : ''); }
        });
        const go = () => Sync.run().catch(handleError);
        if (Auth.ready || Auth.sesi()) go(); else document.addEventListener('gsi-ready', go, { once: true });
        setTimeout(() => { if (!Auth.ready) go(); }, 4000);
      }
      else Intro.selesai('Offline · memakai data tersimpan');
    } else if (localStorage.getItem('rb_viewer')) {
      await enterViewer(); Intro.selesai();
    } else {
      showLogin(); Intro.selesai();
    }
  }

  return { start, refreshView, openInputMenu, handleError, logout, ctx, toggleTheme, theme };
})();

document.addEventListener('DOMContentLoaded', App.start);
