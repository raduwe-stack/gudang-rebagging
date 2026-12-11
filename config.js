/* ============================================================
   FILE: config.js — ISI 2 NILAI INI (lihat panduan setup tahap 5)
   ============================================================ */
window.APP_CONFIG = {
  // URL Web App dari Apps Script (Deploy → Web app → URL berakhiran /exec)
  API_URL: 'https://script.google.com/macros/s/AKfycbyPDXTPUE6GMw546OZfUdyM2oewVtOeFLo0m9PdpvEZTcEzREbXiTl9qTacaIQvhDQt/exec',

  // OAuth Client ID (Google Cloud Console). HARUS sama dengan GOOGLE_CLIENT_ID di Config.gs
  GOOGLE_CLIENT_ID: '805899081207-pc5b0tb9urlt9e5jf3akpc52eoc1qmtd.apps.googleusercontent.com805899081207-pc5b0tb9urlt9e5jf3akpc52eoc1qmtd.apps.googleusercontent.com',

  APP_VERSION: '1.2.0',

  // Tabel yang disimpan di HP agar bisa dibaca saat offline
  CACHE_TABLES: ['laporan', 'tim', 'blok', 'kehadiran', 'kedatangan', 'tier', 'tierDiambil', 'batchDiambil', 'catatan', 'rebaggingLog', 'produksi', 'pwaTarget', 'pwaKpi', 'pwaKpiNilai'], // 3 terakhir hanya dikirim server untuk Master

  // Interval sinkron otomatis saat online (ms)
  SYNC_INTERVAL: 60000
};
