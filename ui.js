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
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action.label)}</button>` : ''}`;
  if (action) el.querySelector('button').onclick = () => { action.fn(); el.remove(); };
  const wrap = $('#toasts');
  wrap.appendChild(el);
  while (wrap.children.length > 2) wrap.firstElementChild.remove();   // maks. 2 toast sekaligus
  setTimeout(() => { el.style.transition = 'opacity .3s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, action ? 8000 : 3200);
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
  if (onMount) onMount(sh);
  return sh;
}
function closeSheet() { $('#sheet')?.remove(); $('#sheetBd')?.remove(); }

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
