/* ============================================================
   FILE: db.js — Penyimpanan di HP (IndexedDB)
   ------------------------------------------------------------
   store "cache"  : salinan tabel dari spreadsheet (untuk dibaca offline)
   store "outbox" : antrean transaksi yang belum terkirim (kunci = UUID)
   store "kv"     : pengaturan kecil (profil, waktu sinkron terakhir, draf form)
   ============================================================ */
const DB = (() => {
  let dbp;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      const r = indexedDB.open('gudang-rebagging', 1);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('cache')) db.createObjectStore('cache', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('outbox')) {
          const s = db.createObjectStore('outbox', { keyPath: 'uuid' });
          s.createIndex('status', 'status');
        }
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'key' });
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    return dbp;
  }
  async function tx(store, mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const s = t.objectStore(store);
      let out;
      Promise.resolve(fn(s)).then((v) => { out = v; });
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('Transaksi IndexedDB dibatalkan (penyimpanan penuh?)'));
    });
  }
  const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

  return {
    async get(store, key) { const db = await open(); return req(db.transaction(store).objectStore(store).get(key)); },
    async all(store) { const db = await open(); return req(db.transaction(store).objectStore(store).getAll()); },
    put(store, val) { return tx(store, 'readwrite', (s) => { s.put(val); }); },
    del(store, key) { return tx(store, 'readwrite', (s) => { s.delete(key); }); },
    clear(store) { return tx(store, 'readwrite', (s) => { s.clear(); }); },

    // helper
    async kv(key, val) {
      if (val === undefined) { const r = await this.get('kv', key); return r ? r.val : undefined; }
      return this.put('kv', { key, val });
    },
    async table(name) { const r = await this.get('cache', name); return r ? r.rows : []; },
    async tables(names) {
      const o = {}; for (const n of names) o[n] = await this.table(n);
      return this.tanpaDiganti(o, names);
    },
    /** 3.3.0: laporan versi lama (Status "Diganti", atau sedang diedit di antrean) beserta tim/blok/karung/sortir-nya
        disembunyikan dari semua halaman dan hitungan. Catatannya tetap ada di spreadsheet. */
    async tanpaDiganti(o, names) {
      const ANAK = ['laporan', 'tim', 'kehadiran', 'lain', 'blok', 'batchDiambil', 'tierDiambil', 'simpananPakai', 'karungMutasi', 'sortir', 'riwayatTier'];
      if (!names.some((n) => ANAK.includes(n))) return o;
      const lap = o.laporan || await this.table('laporan');
      const batal = new Set(lap.filter((l) => String(l.Status).toLowerCase() === 'diganti').map((l) => l.IDLaporan));
      (await this.all('outbox')).forEach((x) => { if (x.status === 'menunggu' && x.type === 'laporan_edit' && x.data) batal.add(x.data.IDLaporan); });
      if (!batal.size) return o;
      const tim = o.tim || await this.table('tim');
      const timB = new Set(tim.filter((x) => batal.has(x.IDLaporan)).map((x) => x.IDTim));
      const blok = o.blok || await this.table('blok');
      const blokB = new Set(blok.filter((x) => timB.has(x.IDTim)).map((x) => x.IDBlok));
      const by = { laporan: ['IDLaporan', batal], tim: ['IDLaporan', batal], kehadiran: ['IDTim', timB], lain: ['IDTim', timB], blok: ['IDTim', timB],
        batchDiambil: ['IDBlok', blokB], tierDiambil: ['IDBlok', blokB], simpananPakai: ['IDBlok', blokB], karungMutasi: ['IDLaporan', batal], sortir: ['IDLaporan', batal], riwayatTier: ['IDLaporan', batal] };
      Object.keys(o).forEach((n) => { const f = by[n]; if (f && Array.isArray(o[n])) o[n] = o[n].filter((r) => !(r[f[0]] && f[1].has(r[f[0]]))); });
      return o;
    },
    saveTable(name, rows, akhir) { return this.put('cache', { key: name, rows, savedAt: Date.now(), akhir: akhir || rows.reduce((m, x) => Math.max(m, Number(x._row) || 0), 0) }); },

    /** Minta browser tidak menghapus data offline saat memori HP penuh. */
    async persist() { try { if (navigator.storage?.persist) return await navigator.storage.persist(); } catch (e) {} return false; }
  };
})();
