/* ============================================================
   FILE: auth.js — Login Google (Google Identity Services)
   ------------------------------------------------------------
   - ID token Google berlaku ±1 jam. Disimpan di HP agar API bisa dipanggil.
   - Saat offline, aplikasi tetap terbuka memakai profil terakhir; input
     masuk antrean. Token baru diminta saat online sebelum mengirim antrean.
   - Perpanjangan token dicoba diam-diam (auto select). Jika browser tidak
     mengizinkan (mis. iPhone/cooldown), aplikasi menampilkan tombol
     "Login ulang" — data antrean TIDAK hilang.
   ============================================================ */
const Auth = (() => {
  const KEY = 'rb_token';
  const SESI = 'rb_sesi';   // 3.8.2: sesi aplikasi 30 hari dari server (setelah sekali login Google)
  let gsiReady = false;
  let waiters = [];
  let onLogin = null;

  function decode(t) {
    try {
      const p = t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(decodeURIComponent(escape(atob(p))));
    } catch (e) { return null; }
  }

  function handleCredential(resp) {
    if (!resp || !resp.credential) return;
    localStorage.setItem(KEY, resp.credential);
    const w = waiters; waiters = [];
    w.forEach((f) => f.resolve(resp.credential));
    if (onLogin) onLogin(resp.credential);
  }

  return {
    setOnLogin(fn) { onLogin = fn; },

    onGsiLoaded() {
      if (!window.google?.accounts?.id) return;
      google.accounts.id.initialize({
        client_id: APP_CONFIG.GOOGLE_CLIENT_ID,
        callback: handleCredential,
        auto_select: true,
        cancel_on_tap_outside: false,
        itp_support: true,
        use_fedcm_for_prompt: true,
        use_fedcm_for_button: true,   // 3.13.1: Chrome menampilkan pilih akun di dalam aplikasi (FedCM), bukan tab baru; browser lain tetap popup
        button_auto_select: true
      });
      gsiReady = true;
      document.dispatchEvent(new Event('gsi-ready'));
    },
    get ready() { return gsiReady; },

    renderButton(el) {
      if (!gsiReady) return false;
      el.innerHTML = '';
      const gelap = document.documentElement.getAttribute('data-theme') === 'dark';
      google.accounts.id.renderButton(el, { theme: gelap ? 'filled_black' : 'outline', size: 'large', shape: 'pill', text: 'signin_with', locale: 'id', width: Math.min(320, el.offsetWidth || 300) });
      return true;
    },

    token() { return localStorage.getItem(KEY); },
    /** 3.8.2: sesi aplikasi yang masih berlaku (sisa > 1 menit), atau null */
    sesi() {
      const t = localStorage.getItem(SESI); if (!t) return null;
      try { const o = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); return o.x * 1000 > Date.now() + 60000 ? t : null; } catch (e) { return null; }
    },
    simpanSesi(t) { if (t && String(t).indexOf('app.') === 0) localStorage.setItem(SESI, t); },
    hapusSesi() { localStorage.removeItem(SESI); },
    /** Ada login tersimpan (sesi aplikasi atau token Google). */
    adaLogin() { return !!(this.sesi() || this.token()); },
    claims() { const t = this.token(); return t ? decode(t) : null; },
    /** true jika token tidak ada / kedaluwarsa (dengan margin 2 menit) */
    expired() {
      const c = this.claims();
      return !c || !c.exp || c.exp * 1000 < Date.now() + 120000;
    },

    /** Minta token baru tanpa klik (jika browser mengizinkan). */
    refresh(timeoutMs = 10000) {
      return new Promise((resolve, reject) => {
        if (!gsiReady || !navigator.onLine) return reject(new Error('Tidak bisa login ulang saat offline'));
        const w = { resolve, reject };
        waiters.push(w);
        const timer = setTimeout(() => { waiters = waiters.filter((x) => x !== w); reject(new Error('Perlu login ulang')); }, timeoutMs);
        w.resolve = (t) => { clearTimeout(timer); resolve(t); };
        try {
          google.accounts.id.prompt((n) => {
            if (n.isNotDisplayed?.() || n.isSkippedMoment?.()) {
              clearTimeout(timer); waiters = waiters.filter((x) => x !== w);
              reject(new Error('Perlu login ulang'));
            }
          });
        } catch (e) { clearTimeout(timer); reject(e); }
      });
    },

    async ensureFresh() {
      const s = this.sesi(); if (s) return s;   // 3.8.2: tidak perlu minta token Google tiap jam
      if (!this.expired()) return this.token();
      return this.refresh();
    },

    signOut() {
      localStorage.removeItem(KEY); localStorage.removeItem(SESI);
      try { google.accounts.id.disableAutoSelect(); } catch (e) {}
    }
  };
})();
