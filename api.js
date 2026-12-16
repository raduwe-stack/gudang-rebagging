/* ============================================================
   FILE: api.js — Pemanggil Apps Script Web App
   ------------------------------------------------------------
   Content-Type text/plain dipakai sengaja: permintaan "sederhana"
   tidak memicu CORS preflight yang tidak didukung Apps Script.
   ============================================================ */
const Api = {
  /** Aksi tanpa login (Viewer): hanya "siap". */
  publik(action, payload = {}) { return this.call(action, payload, { publik: true }); },

  async call(action, payload = {}, { timeout = 45000, publik = false } = {}) {
    if (!navigator.onLine) throw Object.assign(new Error('Sedang offline'), { code: 'OFFLINE' });
    const idToken = publik ? '' : await Auth.ensureFresh().catch(() => { throw Object.assign(new Error('Sesi login habis. Silakan login ulang.'), { code: 'AUTH' }); });
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    let res;
    try {
      res = await fetch(APP_CONFIG.API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action, idToken, payload }),
        redirect: 'follow',
        signal: ctrl.signal
      });
    } catch (e) {
      throw Object.assign(new Error(e.name === 'AbortError' ? 'Server terlalu lama merespons' : 'Gagal terhubung ke server'), { code: 'NETWORK' });
    } finally {
      clearTimeout(timer);
    }
    let j;
    try { j = await res.json(); } catch (e) { throw Object.assign(new Error('Balasan server tidak terbaca (cek URL API di config.js)'), { code: 'NETWORK' }); }
    if (!j.ok) {
      if (j.code === 'AUTH' && String(idToken).indexOf('app.') === 0) Auth.hapusSesi();   // sesi tidak berlaku → pakai login Google lagi
      throw Object.assign(new Error(j.error || 'Terjadi kesalahan'), { code: j.code || 'ERROR' });
    }
    if (j.sesi) Auth.simpanSesi(j.sesi);   // 3.8.2: sesi aplikasi 30 hari
    return j.data;
  }
};
