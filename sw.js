/* ============================================================
   FILE: sw.js — Service worker: aplikasi tetap terbuka tanpa sinyal
   ------------------------------------------------------------
   - File aplikasi (HTML/CSS/JS/ikon) disimpan di HP; saat ada sinyal selalu diambil dari jaringan
     (versi terbaru), salinan tersimpan dipakai saat offline.
   - Permintaan ke API (POST ke script.google.com) TIDAK di-cache di sini;
     data & antrean offline dikelola di IndexedDB oleh sync.js.
   - Naikkan VERSION setiap kali file aplikasi diubah agar HP mengambil versi baru.
   ============================================================ */
const VERSION = 'rb-v3.13.3';
const SHELL = [
  './', 'index.html', 'styles.css', 'tema.css', 'config.js', 'ui.js', 'db.js', 'auth.js', 'api.js',
  'sync.js', 'forms.js', 'data.js', 'charts.js', 'views.js', 'dash.js', 'kpi.js', 'produksi.js', 'laporan.js', 'siap.js', 'karung.js', 'master.js', 'pdf.js', 'rekap.js', 'versi.js', 'login.js', 'app.js', 'manifest.webmanifest',
  'icons/tunas-192.png', 'icons/tunas-512.png', 'icons/tunas-maskable-512.png', 'icons/tunas-apple-180.png', 'icons/tunas-favicon-32.png',
  'icons/logo.png', 'icons/logo-urp-gelap.png',
  'icons/tunas-l.png', 'icons/tunas-c.png', 'icons/tunas-r.png', 'icons/urp-teks.png'
];

self.addEventListener('install', (e) => {
  self.skipWaiting();                               // versi baru langsung aktif
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;                 // POST API → langsung ke jaringan
  const url = new URL(req.url);

  // Halaman: coba jaringan, jika offline pakai index.html dari cache
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match('index.html')));
    return;
  }

  // File aplikasi sendiri: ambil dari JARINGAN dulu (selalu versi terbaru, tidak tercampur);
  // jika offline / sinyal lambat (> 5 detik) pakai salinan tersimpan.
  if (url.origin === self.location.origin) {
    e.respondWith(
      caches.open(VERSION).then((cache) => {
        const simpanan = () => cache.match(req, { ignoreSearch: true });
        const net = fetch(req).then((res) => {
          if (res && res.ok) cache.put(new Request(url.origin + url.pathname), res.clone());
          return res;
        });
        const batas = new Promise((ok) => setTimeout(ok, 5000)).then(simpanan);
        return Promise.race([net.catch(simpanan), batas.then((h) => h || net)])
          .then((r) => r || net);
      })
    );
  }
  // Domain lain (Google Sign-In) → biarkan browser yang menangani
});
