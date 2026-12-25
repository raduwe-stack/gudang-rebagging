/* ============================================================
   FILE: login.js — 3.13.1 layar masuk: gambar gudang bergerak, sapaan, hari khusus,
   "Lanjutkan sebagai …" sekali sehari (mulai jam 04:00), login Google (FedCM) setelah keluar / 30 hari.
   ------------------------------------------------------------
   - Login Google tetap sekali, sesi aplikasi 30 hari (SESI_HARI di Auth.gs) tidak berubah.
   - Menu harian bisa dipakai tanpa internet. Data disiapkan di belakang logo dan menu.
   - Aplikasi yang sedang terbuka tidak pernah disela (pemeriksaan hanya saat aplikasi dibuka).
   ============================================================ */
const Masuk = (() => {
  const $id = (x) => document.getElementById(x);
  const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const KUNCI = 'rb_hariMasuk';
  const isoL = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  /** Hari kerja berganti jam 04:00 (shift 2 selesai 01:00). */
  const hariKey = (d = new Date()) => isoL(new Date(d.getTime() - 4 * 3600e3));
  const sudahHariIni = () => localStorage.getItem(KUNCI) === hariKey();
  const tandai = () => localStorage.setItem(KUNCI, hariKey());
  const salam = (j) => (j >= 4 && j < 11 ? 'Selamat pagi' : j >= 11 && j < 15 ? 'Selamat siang' : j >= 15 && j < 18 ? 'Selamat sore' : 'Selamat malam');
  const shift = (j) => (j >= 7 && j < 16 ? 'Shift 1' : j >= 16 || j < 1 ? 'Shift 2' : 'Di luar shift');
  const PERAN = { MASTER: 'Master', CAPTAIN: 'Captain', ADMIN: 'Admin', VIEWER: 'Viewer' };

  /** Hari nasional dan hari besar Islam (tanpa hari raya agama lain, sesuai keputusan Vrata). n = hanya nama (hari yang khidmat). */
  const KHUSUS = [
    ['2027-01-01', '', '🎉 Selamat Tahun Baru 2027'],
    ['2027-01-05', '', 'Isra Mikraj Nabi Muhammad SAW', 'n'],
    ['2027-03-10', '2027-03-11', '🌙 Selamat Hari Raya Idulfitri 1448 H'],
    ['2027-05-01', '', 'Selamat Hari Buruh'],
    ['2027-05-17', '', '🌙 Selamat Hari Raya Iduladha 1448 H'],
    ['2027-06-01', '', 'Hari Lahir Pancasila', 'n'],
    ['2027-06-06', '', 'Selamat Tahun Baru Islam 1449 H'],
    ['2027-08-15', '', 'Maulid Nabi Muhammad SAW', 'n'],
    ['2027-08-17', '', '🇮🇩 Dirgahayu Republik Indonesia ke-82'],
    ['2027-12-26', '', 'Isra Mikraj Nabi Muhammad SAW', 'n']
  ];
  /** Acara hari ini: dari daftar di atas + acara yang diisi Master (Master data → Hari khusus). */
  function hariKhusus(boot, d = new Date()) {
    const k = isoL(d), out = [];
    KHUSUS.forEach(([a, b, t, j]) => { if (k >= a && k <= (b || a)) out.push({ teks: t, khidmat: j === 'n' }); });
    ((boot && boot.hariKhusus) || []).forEach((x) => { if (k >= x.Tanggal && k <= (x.Sampai || x.Tanggal)) out.push({ teks: x.Nama, khidmat: x.Jenis === 'nama' }); });
    return out;
  }

  // ---------------------------------------------------------------- gambar gudang (digambar dari gambar pilihan Vrata)
  function adegan(D) {
    const c = (l, d) => (D ? d : l);
    const sak = (x, y, w = 50, h = 34, jahit = true) => {
      const f = c('#efdcb4', '#5e5340'), s = c('#c9ad7e', '#3a3428');
      return `<g><path d="M${x + 4} ${y + 6} Q${x} ${y + h / 2} ${x + 3} ${y + h - 2} Q${x + w / 2} ${y + h + 3} ${x + w - 3} ${y + h - 2} Q${x + w} ${y + h / 2} ${x + w - 4} ${y + 6} Q${x + w / 2} ${y} ${x + 4} ${y + 6}Z" fill="${f}" stroke="${s}" stroke-width="1.3"/>${jahit ? `<path d="M${x + 6} ${y + 7} h${w - 12}" stroke="${s}" stroke-width="1.4" stroke-dasharray="2.5 2"/><g transform="translate(${x + w / 2} ${y + h - 9}) scale(.32)"><path d="M0 0 C-1 -10 0 -18 0 -24" stroke="#2f7d5f" stroke-width="4" fill="none"/><path d="M0 -14 C-10 -17 -14 -25 -12 -30 C-5 -28 -1 -22 0 -14Z" fill="#3e9a7a"/><path d="M0 -18 C8 -22 14 -30 12 -35 C5 -33 1 -27 0 -18Z" fill="#F39A1E"/></g>` : ''}</g>`;
    };
    const orang = (x, y, s, o = {}) => {
      const kulit = c('#c98e5f', '#a8764f'), celana = c('#2f3a40', '#20282c');
      return `<g transform="translate(${x} ${y}) scale(${s})"><rect x="-9" y="0" width="7" height="40" rx="3" fill="${celana}"/><rect x="2" y="0" width="7" height="40" rx="3" fill="${celana}"/>
        <rect x="-12" y="-38" width="24" height="42" rx="9" fill="#0B5A4A"/><path d="M-12 -30 h24 v20 h-24z" fill="#F39A1E" opacity=".9"/><path d="M-12 -24 h24 M-12 -16 h24" stroke="#F7E9CF" stroke-width="2"/>
        ${o.tablet ? '<rect x="6" y="-30" width="16" height="20" rx="2" fill="#2A2418" transform="rotate(-14 14 -20)"/><path d="M-10 -32 L10 -22" stroke="#0B5A4A" stroke-width="7" stroke-linecap="round"/>' : ''}
        <g class="${o.angguk ? 'kepala' : ''}"><circle cx="0" cy="-48" r="9" fill="${kulit}"/><path d="M-11 -50 a11 10 0 0122 0 h3 v3 h-28 v-3z" fill="#F5B83A"/></g>
        ${o.angguk ? '<g class="centang" transform="translate(26 -66)"><circle r="9" fill="#22b14c"/><path d="M-4 0 l3 3 l5 -6" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"/></g>' : ''}</g>`;
    };
    let s = `<svg viewBox="0 0 400 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>
      <linearGradient id="mdd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c('#f6ead2', '#0b1e19')}"/><stop offset="1" stop-color="${c('#f3e2c2', '#10302A')}"/></linearGradient>
      <linearGradient id="mcone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c('#fff7dc', '#ffd27a')}" stop-opacity="${c(0.95, 0.45)}"/><stop offset="1" stop-color="${c('#fff7dc', '#ffd27a')}" stop-opacity="0"/></linearGradient>
      <linearGradient id="msorot" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff6dc" stop-opacity="${c(0.8, 0.12)}"/><stop offset="1" stop-color="#fff6dc" stop-opacity="0"/></linearGradient></defs>
      <rect x="-400" y="-900" width="1200" height="1260" fill="url(#mdd)"/><path d="M-400 -900 L-230 -900 L260 360 L-400 360Z" fill="url(#msorot)" opacity=".8"/>`;
    [150, 255, 360].forEach((x, i) => { s += `<path d="M${x} -900v926" stroke="${c('#7d8c84', '#3d524b')}" stroke-width="2.5"/><g class="lampu" style="animation-delay:${0.15 + i * 0.25}s,${2 + i * 0.6}s"><path d="M${x - 40} 44 L${x - 120} 330 L${x + 120} 330 L${x + 40} 44Z" fill="url(#mcone)"/><ellipse cx="${x}" cy="46" rx="14" ry="5" fill="#FFE7A0"/></g><path d="M${x - 22} 44 Q${x} 18 ${x + 22} 44Z" fill="${c('#7d8c84', '#2c3d38')}"/>`; });
    s += `<rect x="-400" y="318" width="1200" height="700" fill="${c('#ecd9b6', '#0e241e')}"/><ellipse cx="185" cy="322" rx="40" ry="5" fill="#000" opacity=".08"/>`;
    s += `<rect x="-6" y="304" width="112" height="9" rx="2" fill="${c('#b07f47', '#4a3720')}"/>${[0, 46, 90].map((x) => `<rect x="${x}" y="313" width="12" height="7" fill="${c('#8f6537', '#3a2b18')}"/>`).join('')}`;
    [[-4, 272], [48, 272], [-4, 240], [48, 240], [22, 208]].forEach(([x, y]) => { s += sak(x, y, 52, 34); });
    s += `<g class="tambah">${sak(48, 208, 52, 34)}</g><g>${orang(122, 282, 0.78)}</g><g class="angkat">${sak(104, 238, 40, 26)}</g>`;
    s += `<g class="mesin"><path d="M268 84 H400 V96 L360 148 H312 L270 96Z" fill="${c('#8fa097', '#3f544d')}" stroke="${c('#73857c', '#2c3d38')}" stroke-width="2"/>
      <rect x="300" y="148" width="72" height="56" rx="8" fill="${c('#94a59c', '#45594f')}"/><rect x="312" y="160" width="30" height="16" rx="5" fill="${c('#b7c4bd', '#5d7268')}"/><circle cx="356" cy="168" r="6" fill="#F39A1E"/>
      <path d="M330 204 h14 v22 l-4 6 h-6 l-4 -6z" fill="${c('#7d8c84', '#344841')}"/></g>`;
    for (let i = 0; i < 8; i++) s += `<circle class="butir" cx="${335 + (i % 3) * 2.5}" cy="230" r="1.9" fill="#F39A1E" style="animation-delay:${-i * 0.11}s"/>`;
    s += `<g>${sak(312, 252, 50, 34, false)}<path d="M318 258 Q337 250 356 258" stroke="${c('#c9ad7e', '#3a3428')}" stroke-width="2" fill="none"/></g>`;
    s += `<rect x="150" y="286" width="262" height="14" rx="7" fill="${c('#5f6f68', '#2b3a35')}"/>`;
    for (let i = 0; i < 9; i++) s += `<g class="roda"><circle cx="${162 + i * 30}" cy="293" r="5" fill="${c('#8a9a92', '#4b5f57')}"/><path d="M${158 + i * 30} 293h8" stroke="${c('#5f6f68', '#2b3a35')}" stroke-width="1.6"/></g>`;
    s += `<rect x="168" y="300" width="8" height="20" fill="${c('#5f6f68', '#2b3a35')}"/><rect x="290" y="300" width="8" height="20" fill="${c('#5f6f68', '#2b3a35')}"/><svg x="150" y="240" width="160" height="50" overflow="hidden"><g class="sakJalan">`;
    for (let i = 0; i < 5; i++) s += sak(i * 64 + 6, 12, 50, 34);
    return s + `</g></svg>${orang(196, 282, 0.9, { tablet: true, angguk: true })}</svg>`;
  }
  const daun = () => '<svg class="daun ki" viewBox="0 0 110 90" aria-hidden="true"><g><path d="M20 90 C10 60 20 30 50 10 C55 40 45 70 20 90Z" fill="#3e9a7a"/></g><g><path d="M10 90 C30 70 60 60 95 62 C80 80 50 92 10 90Z" fill="#8cc63f" opacity=".85"/></g></svg><svg class="daun ka" viewBox="0 0 110 90" aria-hidden="true"><g><path d="M20 90 C10 60 20 30 50 10 C55 40 45 70 20 90Z" fill="#2f7d5f"/></g><g><path d="M10 90 C30 70 60 60 95 62 C80 80 50 92 10 90Z" fill="#8cc63f" opacity=".85"/></g></svg>';

  // ---------------------------------------------------------------- menu
  let st = null;
  /** Gambar layar masuk. o = { user, harian, pesan, boot, onLanjut, onLain, onViewer } */
  function tampil(o) {
    const el = $id('login'); if (!el) return;
    const D = document.documentElement.getAttribute('data-theme') === 'dark', now = new Date(), j = now.getHours(), u = o.user;
    const kh = hariKhusus(o.boot), off = !navigator.onLine;
    el.innerHTML = `<div class="adegan">${adegan(D)}<div class="mlogo"><img class="lg-c" src="icons/logo.png" alt="URP Agro Industry"><img class="lg-w" src="icons/logo-urp-gelap.png" alt="URP Agro Industry"></div></div>
      <div class="menu">${daun()}<div class="isi">
        <h1>${u && u.nama ? `${salam(j)}, ${esc(String(u.nama).split(' ')[0])}` : 'Selamat datang'}</h1>
        <div class="tgl">${HARI[now.getDay()]}, ${now.getDate()} ${BLN[now.getMonth()]} ${now.getFullYear()} · ${shift(j)}</div>
        ${kh.map((x) => `<span class="khusus ${x.khidmat ? 'khidmat' : ''}">${esc(x.teks)}</span>`).join('')}
        <div class="catat ${off ? 'warn' : ''}" id="mCatat">${off ? '📶 Offline · ' + (o.harian ? 'pakai data terakhir di HP' : 'login pertama perlu internet') : ''}</div>
        ${o.harian ? `<button class="utama" id="mLanjut" type="button"><span class="isiB"><i></i></span><span class="av">${u.picture ? `<img src="${esc(u.picture)}" alt="">` : esc((u.nama || '?')[0].toUpperCase())}</span><span class="tx"><b>Lanjutkan sebagai ${esc(String(u.nama || '').split(' ')[0])}</b><small>${esc(PERAN[u.peran] || '')}${u.email ? ' · ' + esc(u.email) : ''}</small></span><span class="p">›</span></button>
          <button class="lnk" id="mLain" type="button">Pakai akun lain</button>`
        : `<div id="gbtn" class="gbtn-wrap"></div>`}
        <div class="pesan bad ${o.pesan ? '' : 'hidden'}" id="loginMsg">${o.pesan ? '⚠️ <span>' + esc(o.pesan) + '</span>' : ''}</div>
        ${o.harian ? '' : '<button type="button" class="lnk kecil" id="viewerBtn">Lihat daftar siap rebagging (tanpa login)</button>'}
      </div><div class="kaki"><span>Gudang Rebagging v${esc(typeof APP_BUILD !== 'undefined' ? APP_BUILD : '')}</span>·<span><i class="dot ${off ? 'off' : ''}"></i>${off ? 'Offline' : 'Online'}</span></div></div>`;
    el.classList.remove('hidden'); el.classList.add('masuk2');
    pasGambar(); requestAnimationFrame(() => el.classList.add('on'));
    $id('viewerBtn')?.addEventListener('click', () => o.onViewer && o.onViewer());
    $id('mLanjut')?.addEventListener('click', () => o.onLanjut && o.onLanjut());
    $id('mLain')?.addEventListener('click', () => {
      if (!navigator.onLine) return pesan('📶 Login pertama perlu internet. Sambungkan internet untuk memakai akun lain.', 'warn');
      o.onLain && o.onLain();
    });
  }
  function pesan(t, cls = 'bad') { const m = $id('loginMsg'); if (!m) return; m.className = 'pesan ' + cls; m.innerHTML = t ? `<span>${esc(t)}</span>` : ''; m.classList.toggle('hidden', !t); }
  function catat(t, warn = true) { const c = $id('mCatat'); if (c) { c.textContent = t || ''; c.classList.toggle('warn', !!warn); } }

  /** Garis "Tunas ke panen" di dalam tombol: terisi halus (rAF) dengan kilau berjalan sejak ditekan sampai aplikasi terbuka. */
  function tunggu(siap) {
    const b = $id('mLanjut'); if (!b) return;
    const bi = b.querySelector('.isiB i'); b.classList.add('tunggu'); b.querySelector('.isiB').classList.add('kilau');
    b.querySelector('small').textContent = 'Menyiapkan data…';
    if (!b.querySelector('.spin')) b.insertAdjacentHTML('beforeend', '<span class="spin"></span>');
    const t0 = performance.now(); st = { siap: false };
    const s = st, langkah = (t) => {
      if (st !== s) return;
      const p = s.siap ? 100 : 92 * (1 - Math.exp(-(t - t0) / 2600));
      bi.style.width = p.toFixed(2) + '%'; bi.style.setProperty('--lebar', bi.parentElement.offsetWidth + 'px');
      if (!s.siap) requestAnimationFrame(langkah);
    };
    requestAnimationFrame(langkah);
    siap.then(() => { s.siap = true; bi.style.width = '100%'; });
  }
  function berhasil(nama) {
    const b = $id('mLanjut');
    if (b) { b.classList.remove('tunggu'); b.querySelector('.spin')?.remove(); b.querySelector('b').textContent = '✓ Selamat bekerja' + (nama ? ', ' + String(nama).split(' ')[0] : ''); b.querySelector('small').textContent = 'Membuka aplikasi…'; }
    const g = $id('gbtn'); if (g && !b) g.innerHTML = '<div class="ok-masuk">✓ Selamat bekerja' + (nama ? ', ' + esc(String(nama).split(' ')[0]) : '') + '</div>';
  }
  function periksa() { const g = $id('gbtn'); if (g) g.innerHTML = '<div class="ok-masuk"><span class="spin gelap"></span> Memeriksa akun…</div>'; }
  /** HP tinggi: gambar tidak diperbesar (tidak terpotong kiri-kanan); dinding & lantai memanjang mengisi sisa layar. */
  function pasGambar() {
    const a = document.querySelector('#login .adegan'), sv = a && a.querySelector('svg'); if (!sv) return;
    sv.setAttribute('preserveAspectRatio', a.offsetHeight / Math.max(1, a.offsetWidth) > 0.9 * 1.1 ? 'xMidYMax meet' : 'xMidYMid slice');
  }
  addEventListener('resize', () => { if (!$id('login')?.classList.contains('hidden')) pasGambar(); });
  function tutup() {
    st = null; const el = $id('login'); if (!el || el.classList.contains('hidden')) return;
    el.classList.add('keluar'); setTimeout(() => { el.classList.add('hidden'); el.classList.remove('keluar', 'on'); }, 400);
  }

  // ---------------------------------------------------------------- "Memperbarui data…" setelah masuk dengan data di HP
  function segar(janji) {
    let b = $id('segarBar'); if (!b) { b = document.createElement('div'); b.id = 'segarBar'; b.className = 'segar-bar'; document.body.appendChild(b); }
    b.className = 'segar-bar on'; b.innerHTML = '<span class="spin kecil"></span> Memperbarui data… <small>sekarang memakai data terakhir di HP</small>';
    janji.then((r) => {
      b.className = 'segar-bar on ' + (r === 'ok' ? 'ok' : 'warn');
      b.textContent = r === 'ok' ? '✓ Data terbaru sudah masuk' : r === 'offline' ? '📶 Offline · memakai data terakhir di HP' : 'Data belum bisa diperbarui · memakai data terakhir di HP';
      setTimeout(() => b.classList.remove('on'), 2600);
    });
  }

  return { hariKey, sudahHariIni, tandai, hariKhusus, tampil, pesan, catat, tunggu, berhasil, periksa, tutup, segar, adegan, KHUSUS };
})();
