/* ============================================================
   FILE: sync.js — Antrean offline & sinkronisasi
   ------------------------------------------------------------
   Alur satu transaksi:
     input → disimpan di HP (status "menunggu", UUID dibuat di HP)
           → saat online: dikirim per kelompok maks. 20
           → server balas: ok / duplikat → "terkirim"
                            ditolak     → "ditolak" (tidak dikirim ulang, tampil alasannya)
                            gagal/jaringan → tetap "menunggu", dicoba lagi otomatis
   Pemicu sinkron: aplikasi dibuka, sinyal kembali, aplikasi kembali ke layar,
   setiap 60 detik saat online, dan langsung setelah menyimpan input.
   ============================================================ */
/** Tabel yang disimpan di HP untuk dibaca offline (tabel khusus Master hanya dikirim server untuk Master). */
const DATA_TABLES = ['laporan', 'tim', 'blok', 'kehadiran', 'lain', 'simpananPakai', 'kedatangan', 'tier', 'riwayatTier', 'tierDiambil', 'batchDiambil', 'catatan',
  'rebaggingLog', 'produksi', 'riwayatQc', 'histori', 'simpananHapus', 'pwaTarget', 'pwaKpi', 'pwaKpiNilai', 'targetLama',
  'karungKerja', 'karungMutasi', 'sortir', 'sortirBast', 'opname', 'master', 'roster', 'pembersihan'];

/** 3.8.3: muat ulang pintar. Server memberi cap versi per tabel; HP hanya mengambil tabel yang capnya berubah.
    Muat ulang penuh: tombol "Muat ulang data", login, dan otomatis sekali seminggu (menangkap ubahan langsung di spreadsheet). */
const PENUH_TIAP = 7 * 24 * 3600 * 1000;

const Sync = (() => {
  let running = false, lagi = false;
  // 3.12: cek perubahan berkala (HP & laptop akun sama cepat sinkron)
  let lastCek = Date.now(), lastUbah = Date.now();
  const CEPAT = 55 * 1000, LAMBAT = 180 * 1000, DIAM_SETELAH = 10 * 60 * 1000;
  const listeners = new Set();
  const emit = (e) => listeners.forEach((f) => f(e));

  // 3.27: id baris yang baru diubah, supaya baris itu menyala sebentar setelah halaman digambar ulang
  const baru = new Map(), mulai = new Map();   // id → waktu diubah; id → pertama kali digambar menyala
  function catatBaru(d) {
    const now = Date.now();
    [d && d.IDBatch, d && d.ID, d && d.IDLaporan, ...((d && d.ids) || []), ...((d && d.IDs) || [])].filter(Boolean).forEach((k) => { baru.set(String(k), now); mulai.delete(String(k)); });
  }
  /** [id, umur ms]: dipakai selama 1,8 detik supaya gambar ulang berikutnya (jawaban server) tetap menyala. */
  function ambilBaru() {
    const now = Date.now(), r = [];
    for (const [k, t] of [...baru]) {
      if (now - t > 15000) { baru.delete(k); mulai.delete(k); continue; }
      if (!mulai.has(k)) mulai.set(k, now);
      const u = now - mulai.get(k);
      if (u < 1800) r.push([k, u]); else { baru.delete(k); mulai.delete(k); }
    }
    return r;
  }

  async function enqueue(type, data, label, opt = {}) {
    const user = await DB.kv('user');
    const item = {
      uuid: uuid(), type, data, label: label || type,
      email: user?.email || '', clientTime: new Date().toISOString(),
      status: 'menunggu', tries: 0, createdAt: Date.now()
    };
    if (opt.tunda) item.tundaHingga = Date.now() + opt.tunda;   // 3.27: hapus bisa diurungkan sebelum dikirim
    await DB.put('outbox', item);
    catatBaru(data);
    emit({ type: 'queue' });
    setTimeout(() => run({ refreshData: false }), opt.tunda ? opt.tunda + 200 : 100);   // 3.8.2: kirim segera, muat ulang hanya tabel yang berubah
    return item;
  }
  /** 3.27: batalkan item yang masih ditunda (Urungkan). true bila berhasil. */
  async function urungkan(id) {
    const it = (await DB.all('outbox')).find((x) => x.uuid === id);
    if (!it || it.status !== 'menunggu' || !(it.tundaHingga > Date.now())) return false;
    await DB.del('outbox', id); emit({ type: 'queue' }); return true;
  }

  async function pending() {
    const user = await DB.kv('user');
    return (await DB.all('outbox')).filter((x) => x.status === 'menunggu' && (!user || x.email === user.email));
  }

  async function run({ refreshData = true, diam = false } = {}) {
    if (!navigator.onLine) return;
    if (running) { lagi = true; return; }   // 3.8.2: input baru saat sedang kirim → langsung dikirim setelahnya (tidak menunggu 1 menit)
    if (typeof App !== 'undefined' && (!App.ctx.user || App.ctx.user.peran === 'VIEWER')) return;   // Viewer tanpa login: tidak ada sinkron
    running = true;
    let sent = 0, rejected = 0, error = null;
    try {
      const kini = Date.now(), items = (await pending()).filter((x) => !(x.tundaHingga > kini)).sort((a, b) => a.createdAt - b.createdAt);
      if (!diam || items.length) emit({ type: 'start', kirim: items.length });   // 3.8.3: label "Mengirim…" hanya bila memang ada data dikirim
      if (refreshData) lastCek = Date.now();
      let segarIkut = null;   // 3.21.1: data yang berubah ikut di jawaban kirim (tanpa permintaan "Memuat data" terpisah)
      for (let i = 0; i < items.length; i += 20) {
        const batch = items.slice(i, i + 20), akhirBatch = i + 20 >= items.length;
        const sg = akhirBatch ? await segarParam() : null;
        const res = await Api.call('sync', {
          items: batch.map((x) => ({ uuid: x.uuid, type: x.type, data: x.data, clientTime: x.clientTime })),
          ...(sg ? { segar: sg.p } : {})
        });
        if (sg && res.segar) segarIkut = { sg, res: res.segar };
        for (const r of res.results) {
          const it = batch.find((x) => x.uuid === r.uuid);
          if (!it) continue;
          it.tries++; it.lastTry = Date.now();
          if (r.status === 'ok' || r.status === 'duplikat') { it.status = 'terkirim'; it.ref = r.ref; it.sentAt = Date.now(); sent++; }
          else if (r.status === 'ditolak') { it.status = 'ditolak'; it.pesan = r.pesan; rejected++; }
          else { it.pesan = r.pesan; }
          await DB.put('outbox', it);
        }
      }
      await prune();
      if (sent || rejected) emit({ type: 'sent', sent, rejected });   // langsung tampil "Terkirim"
      if (segarIkut) await terapkan(segarIkut.sg, segarIkut.res);
      else if (refreshData || sent) { if (!diam || sent) emit({ type: 'muat' }); await refresh(); }
      await DB.kv('lastSync', Date.now());
    } catch (e) {
      error = e;
    } finally {
      running = false;
      emit({ type: 'done', sent, rejected, error });
      if (lagi) { lagi = false; setTimeout(() => run({ refreshData: false }), 0); }
    }
  }

  /** Ambil data dari server ke HP. Default pintar (hanya tabel berubah); { penuh: true } = semua tabel. */
  async function refresh({ penuh = false } = {}) {
    if (!navigator.onLine) return;
    const sg = await segarParam(penuh);
    const res = await Api.call('segar', sg.p);
    return terapkan(sg, res);
  }

  /** 3.21.1: parameter permintaan data (dipakai aksi segar & ikut di aksi sync). */
  async function segarParam(penuh = false) {
    const lastFull = (await DB.kv('lastFull')) || 0;
    if (Date.now() - lastFull > PENUH_TIAP) penuh = true;
    const tv = penuh ? {} : Object.assign({}, (await DB.kv('tv')) || {});
    for (const n of Object.keys(tv)) if (!(await DB.get('cache', n))) delete tv[n];   // tabel yang tidak ada di HP selalu diambil
    const bootVersi = penuh || !(await DB.kv('boot')) ? '' : ((await DB.kv('bootVersi')) || '');
    // 3.17: kirim nomor baris terakhir per tabel → server cukup mengirim baris baru & baris yang diubah
    const akhir = {};
    if (!penuh) for (const n of Object.keys(tv)) { const r = await DB.get('cache', n); if (r) akhir[n] = r.akhir || r.rows.reduce((m, x) => Math.max(m, toNum(x._row)), 0); }
    return { penuh, p: { tables: DATA_TABLES, versi: tv, bootVersi, penuh, sebagian: true, akhir } };
  }

  /** Simpan jawaban data dari server ke HP. */
  async function terapkan({ penuh }, res) {
    if (res.boot) { await DB.kv('boot', res.boot); await DB.kv('user', res.boot.user); }
    for (const [name, rows] of Object.entries(res.data || {})) await DB.saveTable(name, rows);
    for (const [name, d] of Object.entries(res.sebagian || {})) {
      const lama = await DB.table(name), by = new Map(lama.map((x) => [x._row, x]));
      d.rows.forEach((x) => by.set(x._row, x));
      await DB.saveTable(name, [...by.values()].sort((a, b) => a._row - b._row), d.akhir);
    }
    await DB.kv('tv', res.versi || {});              // cap disimpan SETELAH tabel tersimpan
    await DB.kv('bootVersi', res.bootVersi || '');
    if (penuh) await DB.kv('lastFull', Date.now());
    await DB.kv('lastRefresh', Date.now());
    const berubah = Object.keys(res.data || {}).length + Object.keys(res.sebagian || {}).length;
    if (berubah || res.boot) lastUbah = Date.now();
    if (berubah || res.boot) emit({ type: 'data', berubah });
    return { berubah, boot: !!res.boot };
  }

  /** 3.12: dipanggil berkala & saat jendela difokuskan. Tiap ±1 menit; setelah 10 menit tanpa perubahan, tiap 3 menit. */
  async function cekBerkala(fokus) {
    if (document.visibilityState !== 'visible' || !navigator.onLine || running) return;
    const now = Date.now(), jeda = fokus ? 10 * 1000 : (now - lastUbah > DIAM_SETELAH ? LAMBAT : CEPAT);
    if ((await pending()).length) return run({ refreshData: true, diam: true });
    if (now - lastCek < jeda) return;
    lastCek = now;
    return run({ refreshData: true, diam: true });
  }

  /** Simpan riwayat "terkirim" maksimal 200 terakhir agar HP tidak penuh. */
  async function prune() {
    const sent = (await DB.all('outbox')).filter((x) => x.status === 'terkirim').sort((a, b) => b.sentAt - a.sentAt);
    for (const x of sent.slice(200)) await DB.del('outbox', x.uuid);
  }

  return {
    enqueue, run, refresh, pending, urungkan, ambilBaru,
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    get running() { return running; },
    start() {
      window.addEventListener('online', () => run());
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') run(); });   // 3.8.3: cek perubahan (murah: hanya tabel berubah)
      setInterval(() => cekBerkala(false), 15 * 1000);
      window.addEventListener('focus', () => cekBerkala(true));
    }
  };
})();
