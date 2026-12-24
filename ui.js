/* ============================================================
   FILE: ui.js — Utilitas tampilan: ikon, format angka, toast, sheet
   ============================================================ */
// APP_BUILD (nomor versi) ada di versi.js
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));

/** Escape HTML — semua data dari sheet/pengguna WAJIB lewat ini sebelum masuk innerHTML. */
function esc(v) {
  return String(v === undefined || v === null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ---------------------------------------------------------------- format
const nfID = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const fmt = {
  num: (n) => nfID.format(Number(n) || 0),
  kg: (n) => nfID.format(Number(n) || 0) + ' kg',
  ton: (kg) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format((Number(kg) || 0) / 1000) + ' ton',
  rp: (n) => 'Rp ' + new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(Math.round(Number(n) || 0)), // Rp 20.810.000
  pct: (x, d = 2) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: d, minimumFractionDigits: 0 }).format((Number(x) || 0) * 100) + '%',
  date: (iso) => {
    if (!iso) return '-';
    const d = new Date(String(iso).slice(0, 10) + 'T00:00:00');
    if (isNaN(d)) return esc(iso);
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  },
  dateLong: (iso) => new Date(String(iso).slice(0, 10) + 'T00:00:00').toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
  ago: (ts) => {
    if (!ts) return 'belum pernah';
    const s = Math.round((Date.now() - ts) / 1000);
    if (s < 60) return 'baru saja';
    if (s < 3600) return Math.floor(s / 60) + ' menit lalu';
    if (s < 86400) return Math.floor(s / 3600) + ' jam lalu';
    return Math.floor(s / 86400) + ' hari lalu';
  }
};
const todayISO = () => {
  const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
};
/** Angka dari input type=number ("1000.5") atau teks gaya Indonesia ("1.000,5"). */
/** Nama produk/bahan disamakan: huruf besar-kecil & spasi ganda diabaikan (INABOR10 = Inabor10). */
const prodKey = (v) => String(v == null ? '' : v).trim().replace(/\s+/g, ' ').toUpperCase();

const toNum = (v) => {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  let s = String(v ?? '').trim();
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return isFinite(n) ? n : 0;
};

// ---------------------------------------------------------------- ikon (SVG garis sederhana)
const ICONS = {
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  box: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5"/><path d="M16 4.5a3.5 3.5 0 010 7M22 20c0-2.6-1.7-4.4-4.2-5.1"/>',
  truck: '<path d="M1 6h13v10H1z"/><path d="M14 9h4l3 3v4h-7"/><circle cx="5.5" cy="17.5" r="2"/><circle cx="17.5" cy="17.5" r="2"/>',
  clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M9 10h6M9 14h6M9 18h3"/>',
  note: '<path d="M4 4h16v12l-4 4H4z"/><path d="M16 20v-4h4"/><path d="M8 9h8M8 13h5"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  cloud: '<path d="M7 18a5 5 0 01-.6-10A7 7 0 0120 10a4 4 0 01-1 8z"/>',
  cloudOff: '<path d="M2 2l20 20"/><path d="M5.8 8.2A5 5 0 007 18h11M20.6 16.2A4 4 0 0019 10a7 7 0 00-9.9-5.4"/>',
  check: '<path d="M4 12l5 5L20 6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3"/>',
  refresh: '<path d="M20 11a8 8 0 10-2.3 5.7"/><path d="M20 4v7h-7"/>',
  logout: '<path d="M9 21H5V3h4"/><path d="M16 17l5-5-5-5M21 12H9"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>'
};
const icon = (name, cls = 'i') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;

// ---------------------------------------------------------------- toast
function toast(msg, type = '', action) {
  if (type === 'bad' && /^Isi |wajib/i.test(msg)) cariKosong();   // 3.27: kolom kosong yang dimaksud ikut bergoyang
  const el = document.createElement('div');
  el.className = 'toast ' + (type === 'bad-x' ? 'bad' : type);
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action.label)}</button>` : ''}`;
  if (action) el.querySelector('button').onclick = () => { action.fn(); el.remove(); };
  const wrap = $('#toasts');
  wrap.appendChild(el);
  while (wrap.children.length > 2) wrap.firstElementChild.remove();   // maks. 2 toast sekaligus
  setTimeout(() => { el.style.transition = 'opacity .3s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, action ? 8000 : 3200);
}

/** 3.27: hapus bisa diurungkan 5 detik (item antrean ditunda, baru dikirim setelah 5 detik). */
const TUNDA_HAPUS = 5000;
function toastUrungkan(msg, items) {
  const el = document.createElement('div');
  el.className = 'toast ok toast-urung';
  el.innerHTML = `<span>${esc(msg)}</span><button>Urungkan</button><i class="sisa"></i>`;
  const wrap = $('#toasts'); wrap.appendChild(el);
  while (wrap.children.length > 2) wrap.firstElementChild.remove();
  const bar = el.querySelector('.sisa'); requestAnimationFrame(() => { bar.style.transition = `width ${TUNDA_HAPUS}ms linear`; bar.style.width = '0'; });
  const tutup = () => { el.style.transition = 'opacity .3s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 300); };
  const tm = setTimeout(tutup, TUNDA_HAPUS - 150);
  el.querySelector('button').onclick = async () => {
    clearTimeout(tm); el.remove();
    let n = 0; for (const it of items) if (await Sync.urungkan(it.uuid)) n++;
    toast(n === items.length ? 'Penghapusan dibatalkan' : n ? `${n} dari ${items.length} dibatalkan, sisanya sudah terkirim` : 'Sudah terkirim, tidak bisa dibatalkan', n ? 'ok' : 'bad-x');
    App.refreshView();
  };
}
/** 3.27: tandai kolom salah: merah, bergoyang, layar bergeser halus ke kolom itu. */
function salahKolom(input, pesan) {
  if (pesan) toast(pesan, 'bad-x');
  if (!input) return;
  const f = input.closest('.field') || input;
  f.classList.remove('goyang'); void f.offsetWidth; f.classList.add('salah', 'goyang');
  const hapus = () => { f.classList.remove('salah'); input.removeEventListener('input', hapus); input.removeEventListener('change', hapus); };
  input.addEventListener('input', hapus); input.addEventListener('change', hapus);
  input.scrollIntoView({ behavior: 'smooth', block: 'center' });
  setTimeout(() => { try { input.focus({ preventScroll: true }); } catch (e) { /* */ } }, 350);
}
/** 3.27: pesan "Isi …/wajib" tanpa kolom yang jelas: kolom kosong pertama di panel (atau halaman) ikut ditandai. */
function cariKosong() {
  const root = $('#sheet') || $('#view'); if (!root) return;
  const el = [...root.querySelectorAll('input.input:not([type=checkbox]):not([type=radio]):not([disabled]):not([readonly]), textarea.input:not([disabled]), select.input:not([disabled])')]
    .find((x) => x.offsetParent !== null && !String(x.value || '').trim());
  if (el) salahKolom(el);
}
/** 3.29: tombol kirim/Final: langsung terkunci (tidak bisa ditekan dua kali), berputar sebentar, lalu hijau "✓ teks". */
function tombolBeres(btn, teks, lama = 550) {
  if (!btn || btn.disabled) return Promise.resolve(false);
  btn.disabled = true; btn.style.minWidth = btn.offsetWidth + 'px';
  btn.classList.add('tb-proses'); btn.innerHTML = '<span class="tb-spin"></span>';
  return new Promise((ok) => setTimeout(() => {
    btn.classList.remove('tb-proses'); btn.classList.add('tb-beres');
    btn.innerHTML = `<svg class="tb-ck" viewBox="0 0 24 24"><path d="M5 13l4 4L19 7"/></svg>${esc(teks)}`;
    setTimeout(() => ok(true), lama);
  }, 300));
}
/** 3.27: centang bergerak untuk aksi penting (laporan terkirim / Final, kedatangan, input produksi). */
function sukses(teks) {
  $('#suksesOv')?.remove();
  document.querySelectorAll('#toasts .toast.bad').forEach((t) => t.remove());   // pesan salah sebelumnya tidak relevan lagi
  const ov = document.createElement('div'); ov.id = 'suksesOv'; ov.className = 'sukses-ov';
  ov.innerHTML = `<div class="sukses-kartu"><svg class="ck" viewBox="0 0 58 58"><circle cx="29" cy="29" r="26"/><path d="M17 30l8 8 16-17"/></svg><b>${esc(teks)}</b></div>`;
  document.body.appendChild(ov);
  requestAnimationFrame(() => ov.classList.add('on'));
  ov.onclick = () => ov.remove();
  setTimeout(() => { ov.classList.remove('on'); setTimeout(() => ov.remove(), 250); }, 1500);
}

// ---------------------------------------------------------------- bottom sheet / modal
function openSheet(html, onMount) {
  closeSheet();
  const bd = document.createElement('div'); bd.className = 'backdrop'; bd.id = 'sheetBd';
  const sh = document.createElement('div'); sh.className = 'sheet'; sh.id = 'sheet';
  sh.setAttribute('role', 'dialog');
  sh.innerHTML = '<div class="grab"></div>' + html;
  bd.onclick = closeSheet;
  document.body.append(bd, sh);
  geserTutup(sh, bd);
  document.documentElement.classList.add('sheet-buka');   // 3.27-p1: tanpa tarik-untuk-muat-ulang selama panel terbuka
  kunciGulir();   // 3.28-p1
  if (onMount) onMount(sh);
  moreAll(sh);   // 3.16
  return sh;
}
/** 3.28-p1: selama panel terbuka, guliran jari tidak boleh menggerakkan halaman di belakang.
    Penyebab bug: bila isi panel pendek (tidak bisa digulir) atau sudah mentok di ujung, browser meneruskan
    guliran ke halaman (scroll chaining); overscroll-behavior tidak berlaku untuk elemen yang tidak bisa digulir.
    Penjaga: setiap gerakan vertikal hanya dibiarkan bila ada elemen di dalam panel yang memang masih bisa
    bergulir ke arah itu; selain itu dibatalkan. Gerakan di area gelap selalu dibatalkan.
    Panel samping laptop yang membiarkan halaman tetap dipakai (.lapside) tidak dikunci. */
let gulirTerkunci = false, sentuhY = 0, sentuhX = 0, arahSentuh = '';
function bisaGulir(el, dy, batas) {
  for (let n = el; n && n !== batas.parentNode; n = n.parentElement) {
    const st = getComputedStyle(n), oy = st.overflowY;
    if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 1) {
      if (dy < 0 && n.scrollTop + n.clientHeight < n.scrollHeight - 1) return true;   // jari naik → isi turun
      if (dy > 0 && n.scrollTop > 0) return true;
    }
    if (n === batas) break;
  }
  return false;
}
function kunciGulir() {
  if (gulirTerkunci) return; gulirTerkunci = true;
  document.addEventListener('touchstart', (e) => { if (e.touches.length === 1) { sentuhY = e.touches[0].clientY; sentuhX = e.touches[0].clientX; arahSentuh = ''; } }, { passive: true, capture: true });
  document.addEventListener('touchmove', (e) => {
    const sh = document.getElementById('pilSh') || document.getElementById('sheet'); if (!sh || sh.classList.contains('lapside') || e.touches.length !== 1) return;
    const t = e.touches[0], dy = t.clientY - sentuhY, dx = t.clientX - sentuhX;
    if (!arahSentuh) { if (Math.abs(dy) < 3 && Math.abs(dx) < 3) return; arahSentuh = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'; }
    if (!sh.contains(e.target)) { if (e.cancelable) e.preventDefault(); return; }
    if (arahSentuh === 'x') return;   // geser ke samping (tabel lebar, deretan pilihan) tetap jalan
    const step = t.clientY - (kunciGulir.yLalu ?? sentuhY); kunciGulir.yLalu = t.clientY;
    if (!bisaGulir(e.target, step || dy, sh) && e.cancelable) e.preventDefault();
  }, { passive: false, capture: true });
  document.addEventListener('touchend', () => { kunciGulir.yLalu = null; }, { passive: true, capture: true });
  // roda tetikus / touchpad di atas panel tengah (laptop): jangan menggulir halaman di belakang
  document.addEventListener('wheel', (e) => {
    const sh = document.getElementById('pilSh') || document.getElementById('sheet'); if (!sh || sh.classList.contains('lapside') || sh.classList.contains('side') || !sh.contains(e.target)) return;
    if (!bisaGulir(e.target, -e.deltaY, sh) && e.cancelable) e.preventDefault();
  }, { passive: false, capture: true });
}
/** 3.27: panel bawah (HP) bisa ditutup dengan digeser ke bawah dari garis atas / bagian atas panel. */
function geserTutup(sh, bd) {
  // 3.27-p1: garis DAN bagian atas panel (judul) bisa digeser; sentuhan dipegang sendiri (bukan diambil browser),
  // jadi tidak memicu tarik-untuk-muat-ulang. Isi panel yang panjang tetap bisa digulir.
  let y0 = null, dy = 0, tahanKlik = false;
  const zona = (t, y) => innerWidth < 1024 && (t.closest('.grab') || (y - sh.getBoundingClientRect().top < 72 && sh.scrollTop <= 0 && !t.closest('input,select,textarea')));
  const mulai = (y) => { y0 = y; dy = 0; sh.classList.add('seret'); };
  const gerak = (y) => { dy = Math.max(0, y - y0); sh.style.transform = `translateY(${dy}px)`; bd.style.opacity = String(Math.max(0.15, 1 - dy / 320)); };
  const lepas = () => {
    if (y0 == null) return; y0 = null; sh.classList.remove('seret');
    if (dy > 8) { tahanKlik = true; setTimeout(() => { tahanKlik = false; }, 350); }
    if (dy > 80) { sh.style.transition = 'transform .2s'; sh.style.transform = 'translateY(110%)'; setTimeout(() => { if ($('#sheet') === sh) closeSheet(); }, 180); }
    else { sh.style.transform = ''; bd.style.opacity = ''; }
  };
  sh.addEventListener('touchstart', (e) => { if (e.touches.length === 1 && zona(e.target, e.touches[0].clientY)) mulai(e.touches[0].clientY); }, { passive: true });
  sh.addEventListener('touchmove', (e) => { if (y0 == null) return; e.preventDefault(); gerak(e.touches[0].clientY); }, { passive: false });
  sh.addEventListener('touchend', lepas); sh.addEventListener('touchcancel', lepas);
  sh.addEventListener('click', (e) => { if (tahanKlik) { e.preventDefault(); e.stopPropagation(); tahanKlik = false; } }, true);   // seret di atas tombol bukan klik
  // mouse (laptop kecil / uji)
  const mm = (e) => { if (y0 != null) gerak(e.clientY); }, mu = () => { removeEventListener('mousemove', mm); removeEventListener('mouseup', mu); lepas(); };
  sh.addEventListener('mousedown', (e) => { if (e.button === 0 && zona(e.target, e.clientY)) { mulai(e.clientY); e.preventDefault(); addEventListener('mousemove', mm); addEventListener('mouseup', mu); } });
  bd.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });   // geser di area gelap tidak memuat ulang
}
function closeSheet() { $('#sheet')?.remove(); $('#sheetBd')?.remove(); document.body.classList.remove('lap-open'); document.documentElement.classList.remove('sheet-buka'); }

function confirmSheet(title, text, okLabel = 'Ya', danger = false) {
  return new Promise((resolve) => {
    openSheet(`<h3>${esc(title)}</h3><p class="muted">${esc(text)}</p>
      <div class="row2" style="margin-top:16px"><button class="btn" data-a="no">Batal</button>
      <button class="btn primary ${danger ? 'danger' : ''}" data-a="ok">${esc(okLabel)}</button></div>`, (sh) => {
      sh.querySelector('[data-a=no]').onclick = () => { closeSheet(); resolve(false); };
      sh.querySelector('[data-a=ok]').onclick = () => { closeSheet(); resolve(true); };
    });
  });
}

function emptyState(ic, title, text, btnHtml = '') {
  return `<div class="empty"><div class="ill">${icon(ic)}</div><b>${esc(title)}</b><div class="small">${esc(text)}</div>${btnHtml ? `<div style="margin-top:14px">${btnHtml}</div>` : ''}</div>`;
}
function skeleton(n = 4) {
  return `<div class="stats">${'<div class="skel box"></div>'.repeat(n)}</div><div class="card">${'<div class="skel line"></div>'.repeat(5)}</div>`;
}

/** 3.9.0: halaman daftar (20 per halaman). Hasil { rows, html } — html = tombol ‹ Hal n/N › dengan data-hal. */
function paginate(list, page, per = 20) {
  const n = Math.max(1, Math.ceil(list.length / per)), p = Math.min(Math.max(1, +page || 1), n);
  const html = n > 1 ? `<div class="pager" style="justify-content:center;margin-top:12px"><button class="btn sm" data-hal="${p - 1}" ${p > 1 ? '' : 'disabled'}>‹ Sebelumnya</button>
    <span class="small muted">Hal ${p} dari ${n}</span><button class="btn sm" data-hal="${p + 1}" ${p < n ? '' : 'disabled'}>Berikutnya ›</button></div>` : '';
  return { rows: list.slice((p - 1) * per, p * per), html, page: p };
}

/** 3.16: tier dalam kotak per baris seperti aplikasi lama: 1A 1B 1C / 2A 2B 2C / …
    items: [{ kode, ... }] · cell(item) → HTML kotak. Nomor baris = tombol [data-row] (pilih satu baris). */
function tierGrid(items, cell, rowBtn = true) {
  const rows = new Map(), lain = [], huruf = new Set();
  items.forEach((x) => { const m = String(x.kode || '').trim().match(/^(\d+)\s*([A-Za-z]+)$/);
    if (!m) { lain.push(x); return; } const n = +m[1], h = m[2].toUpperCase(); huruf.add(h);
    if (!rows.has(n)) rows.set(n, {}); rows.get(n)[h] = x; });
  const H = [...huruf].sort((a, b) => a.length - b.length || a.localeCompare(b));
  const cols = Math.max(1, H.length);
  const rn = (n) => rowBtn ? `<button type="button" class="tg-rn" data-row="${n}">${n}</button>` : `<span class="tg-rn">${n}</span>`;
  let html = `<div class="tgrid" style="grid-template-columns:32px repeat(${cols},minmax(0,1fr))">`;
  [...rows.keys()].sort((a, b) => a - b).forEach((n) => { html += rn(n) + H.map((h) => rows.get(n)[h] ? cell(rows.get(n)[h]) : '<span></span>').join(''); });
  if (lain.length) { html += `<span class="tg-rn">–</span>`; lain.forEach((x, i) => { if (i && i % cols === 0) html += '<span></span>'; html += cell(x); }); }
  return html + '</div>';
}
/** Nomor baris tier (untuk "pilih satu baris"). */
function tierRow(kode) { const m = String(kode || '').trim().match(/^(\d+)\s*[A-Za-z]+$/); return m ? +m[1] : null; }

/* ---------- 3.16 tampilan panjang ---------- */
/** Pola A: tampil `per` baris pertama + tombol "Tampilkan 10 lagi (x dari n)". Baris dengan data-fx (tersaring) disembunyikan. */
function moreDom(box, sel, per = 10, step = 10) {
  if (!box) return { draw() {}, reset() {} };
  let shown = per;
  const ctl = document.createElement('button'); ctl.type = 'button'; ctl.className = 'btn block more-btn';
  box.after(ctl);
  const draw = () => {
    const all = [...box.querySelectorAll(sel)];
    const ok = all.filter((r) => !r.dataset.fx);
    all.forEach((r) => { r.hidden = !!r.dataset.fx; });
    ok.forEach((r, i) => { r.hidden = i >= shown; });
    ctl.hidden = ok.length <= shown;
    ctl.innerHTML = `Tampilkan ${Math.min(step, ok.length - shown)} lagi <span class="small muted">(${Math.min(shown, ok.length)} dari ${ok.length})</span>`;
  };
  ctl.onclick = (e) => { e.stopPropagation(); shown += step; draw(); };
  draw();
  return { draw, reset() { shown = per; draw(); } };
}
/** Tabel 10 baris per halaman: ‹ Sebelumnya · 1 dari 2 · Berikutnya ›. sub = baris rincian yang ikut disembunyikan saat pindah halaman. */
function pageDom(box, sel, per = 10, sub = '') {
  if (!box) return { draw() {}, reset() {} };
  let p = 1;
  const ctl = document.createElement('div'); ctl.className = 'pager pager-dom';
  box.after(ctl);
  const draw = () => {
    const all = [...box.querySelectorAll(sel)], ok = all.filter((r) => !r.dataset.fx);
    const n = Math.max(1, Math.ceil(ok.length / per)); p = Math.min(Math.max(1, p), n);
    all.forEach((r) => { r.hidden = true; });
    ok.slice((p - 1) * per, p * per).forEach((r) => { r.hidden = false; });
    if (sub) box.querySelectorAll(sub).forEach((r) => { r.hidden = true; });
    ctl.hidden = n <= 1;
    ctl.innerHTML = `<button type="button" class="btn sm" data-pg="-1" ${p > 1 ? '' : 'disabled'}>‹ Sebelumnya</button><b class="small">${p} dari ${n}</b><button type="button" class="btn sm" data-pg="1" ${p < n ? '' : 'disabled'}>Berikutnya ›</button>`;
  };
  ctl.onclick = (e) => { const b = e.target.closest('[data-pg]'); if (!b) return; e.stopPropagation(); p += +b.dataset.pg; draw(); };
  draw();
  return { draw, reset() { p = 1; draw(); } };
}
const BULAN_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const namaBulan = (ym) => { const m = String(ym || '').match(/^(\d{4})-(\d{2})/); return m ? `${BULAN_ID[+m[2] - 1]} ${m[1]}` : 'Tanpa tanggal'; };
/** Pola B: kelompok per bulan (terbaru terbuka). items sudah urut terbaru dulu. ringkas(list) → teks kecil di judul bulan. */
function perBulanHtml(items, tglFn, itemHtml, ringkas) {
  const g = new Map(); items.forEach((x) => { const k = String(tglFn(x) || '').slice(0, 7); if (!g.has(k)) g.set(k, []); g.get(k).push(x); });
  return [...g.entries()].map(([ym, xs], i) => `<details class="bln" ${i === 0 ? 'open' : ''}><summary><span><b>${namaBulan(ym)}</b><small>${ringkas ? ringkas(xs) : xs.length + ' catatan'}</small></span></summary>
    <div class="bln-b" data-bln>${xs.map(itemHtml).join('')}</div></details>`).join('');
}
/** Pasang "Tampilkan lagi" di setiap bulan (5 baris pertama). */
function perBulanMore(root, sel, per = 5) { root.querySelectorAll('[data-bln]').forEach((b) => moreDom(b, `:scope > ${sel}`, per, 10)); }
/** 3.16: pasang pola A (data-more) dan pola B (data-bln, 5 baris per bulan) di semua daftar dalam root. */
/** 3.16.1: kolom dengan saran (datalist) → ketuk membuka lembar pilihan + kotak cari.
 *  Alasan: tombol ▼ datalist tidak berfungsi di Chrome Android. Nilai baru tetap bisa diketik di kotak cari. */
function pilihAll(root) {
  root.querySelectorAll('input[list]').forEach((inp) => {
    inp.dataset.pilih = inp.getAttribute('list'); inp.removeAttribute('list');
    inp.readOnly = true; inp.classList.add('pilih-in'); inp.setAttribute('inputmode', 'none');
    inp.addEventListener('click', () => pilihSheet(inp));
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') { e.preventDefault(); pilihSheet(inp); } });
  });
}
function pilihTutup() { $('#pilSh')?.remove(); $('#pilBd')?.remove(); }
function pilihSheet(inp) {
  pilihTutup();
  const dl = document.getElementById(inp.dataset.pilih);
  const opsi = dl ? [...new Set([...dl.options].map((o) => o.value).filter(Boolean))] : [];
  const lbl = (inp.closest('.field')?.querySelector('label')?.textContent || 'Pilih').trim();
  const cur = inp.value || '';
  const bd = document.createElement('div'); bd.className = 'backdrop'; bd.id = 'pilBd'; bd.onclick = pilihTutup;
  const sh = document.createElement('div'); sh.className = 'sheet pilih-sheet'; sh.id = 'pilSh'; sh.setAttribute('role', 'dialog');
  sh.innerHTML = `<div class="grab"></div><h3>${esc(lbl)}</h3>
    <input class="input" id="pilQ" placeholder="Cari atau ketik nama…" autocomplete="off" value="">
    <div class="pilih-list" id="pilL"></div>
    <div class="row2" style="margin-top:12px"><button class="btn" data-pa="tutup">Batal</button><button class="btn" data-pa="kosong" ${cur ? '' : 'disabled'}>Kosongkan</button></div>`;
  document.body.append(bd, sh); kunciGulir();   // 3.28-p1
  const q = sh.querySelector('#pilQ'), L = sh.querySelector('#pilL');
  const draw = () => {
    const k = q.value.trim().toLowerCase();
    const cocok = opsi.filter((v) => !k || v.toLowerCase().includes(k));
    const persis = opsi.some((v) => v.toLowerCase() === k);
    L.innerHTML = (k && !persis ? `<button data-v="${esc(q.value.trim())}">Pakai “<b>${esc(q.value.trim())}</b>”</button>` : '')
      + cocok.map((v) => `<button data-v="${esc(v)}" class="${v.toLowerCase() === cur.toLowerCase() ? 'on' : ''}">${esc(v)}</button>`).join('')
      + (!cocok.length && !k ? '<p class="small muted">Belum ada daftar. Ketik nama di kotak cari.</p>' : '');
  };
  const pilih = (v) => {
    pilihTutup(); inp.value = v;
    inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }));
  };
  q.oninput = draw;
  q.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); const b = L.querySelector('button'); if (b) pilih(b.dataset.v); } else if (e.key === 'Escape') pilihTutup(); };
  L.onclick = (e) => { const b = e.target.closest('button[data-v]'); if (b) pilih(b.dataset.v); };
  sh.querySelector('[data-pa=tutup]').onclick = pilihTutup;
  sh.querySelector('[data-pa=kosong]').onclick = () => pilih('');
  draw();
  if (!matchMedia('(pointer: coarse)').matches) q.focus();
}

function moreAll(root) {
  if (!root) return;
  pilihAll(root);   // 3.16.1
  root.querySelectorAll('[data-more]:not([data-more-on])').forEach((b) => { b.dataset.moreOn = '1'; moreDom(b, ':scope > ' + (b.dataset.more || '.item'), +b.dataset.per || 10); });
  root.querySelectorAll('[data-bln]:not([data-more-on])').forEach((b) => { b.dataset.moreOn = '1'; moreDom(b, ':scope > ' + (b.dataset.bln || '.item'), 5, 10); });
}

/** 3.17: daftar yang sudah habis disembunyikan di balik tombol "Tampilkan yang sudah habis (n)". */
function habisBox(n, html) {
  if (!n) return '';
  return `<button type="button" class="btn sm ghost habis-tgl" data-habis-tgl="${n}" style="margin-top:8px">Tampilkan yang sudah habis (${n})</button><div class="habis-box" hidden>${html}</div>`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-habis-tgl]'); if (!b) return;
  const box = b.nextElementSibling; if (!box) return;
  box.hidden = !box.hidden;
  b.textContent = box.hidden ? `Tampilkan yang sudah habis (${b.dataset.habisTgl})` : 'Sembunyikan yang sudah habis';
});
