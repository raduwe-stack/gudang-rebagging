/* ============================================================
   FILE: sw.js — Service worker: aplikasi tetap terbuka tanpa sinyal
   ------------------------------------------------------------
   - File aplikasi (HTML/CSS/JS/ikon) disimpan di HP saat pertama dibuka.
   - Permintaan ke API (POST ke script.google.com) TIDAK di-cache di sini;
     data & antrean offline dikelola di IndexedDB oleh sync.js.
   - Naikkan VERSION setiap kali file aplikasi diubah agar HP mengambil versi baru.
   ============================================================ */
const VERSION = 'rb-v2.2.1';
const SHELL = [
  './', 'index.html', 'styles.css', 'config.js', 'ui.js', 'db.js', 'auth.js', 'api.js',
  'sync.js', 'forms.js', 'data.js', 'charts.js', 'views.js', 'dash.js', 'kpi.js', 'produksi.js', 'laporan.js', 'versi.js', 'app.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'
];

self.addEventListener('install', (e) => {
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

  // File aplikasi sendiri: ambil dari cache dulu (cepat), perbarui di belakang
  if (url.origin === self.location.origin) {
    e.respondWith(
      caches.open(VERSION).then((cache) =>
        cache.match(req).then((hit) => {
          const net = fetch(req).then((res) => {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          }).catch(() => hit);
          return hit || net;
        })
      )
    );
  }
  // Domain lain (Google Sign-In) → biarkan browser yang menangani
});
