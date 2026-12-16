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
  'rebaggingLog', 'produksi', 'riwayatQc', 'histori', 'simpananHapus', 'pwaTarget', 'pwaKpi', 'pwaKpiNilai',
  'karungKerja', 'karungMutasi', 'sortir', 'sortirBast', 'opname'];

/** 3.8.2: tabel yang berubah per jenis transaksi → setelah kirim cukup tabel ini yang dimuat ulang (jauh lebih cepat).
    boot = daftar produk/bahan/tim ikut diperbarui. Jenis yang tidak ada di sini → muat ulang semua. */
const H = 'histori';
const PRODUKSI_T = ['produksi', 'riwayatQc', 'batchDiambil', H];
const LAPORAN_T = ['laporan', 'tim', 'blok', 'kehadiran', 'lain', 'simpananPakai', 'simpananHapus', 'batchDiambil', 'tierDiambil', 'riwayatTier', 'tier', 'karungMutasi', 'karungKerja', 'sortir', H];
const KED_T = ['kedatangan', 'tier', 'riwayatTier', H];
const KARUNG_T = ['karungKerja', 'karungMutasi', 'sortir', 'sortirBast', 'opname', H];
const REFRESH_TIPE = {
  produksi: { t: PRODUKSI_T, boot: true }, produksi_ubah: { t: PRODUKSI_T, boot: true }, produksi_hapus: { t: PRODUKSI_T }, qc: { t: PRODUKSI_T }, tindakan_reject: { t: PRODUKSI_T, boot: true },
  laporan_harian: { t: LAPORAN_T, boot: true }, laporan_edit: { t: LAPORAN_T.concat(['batchDiambil']), boot: true }, laporan_kembalikan: { t: ['laporan', H] }, setujui_laporan: { t: ['laporan', H] },
  simpanan_hapus: { t: ['simpananHapus', H] },
  kedatangan: { t: KED_T, boot: true }, kedatangan_status: { t: KED_T }, kedatangan_ubah: { t: KED_T, boot: true }, kedatangan_hapus: { t: KED_T }, tier_dikerjakan: { t: KED_T },
  target_produktivitas: { t: ['pwaTarget'] }, kpi_nilai: { t: ['pwaKpiNilai'] }, kpi_definisi: { t: ['pwaKpi'] }, catatan: { t: ['catatan'] },
  karung_buka: { t: KARUNG_T }, karung_tambah: { t: KARUNG_T }, karung_koreksi: { t: KARUNG_T }, karung_batal: { t: KARUNG_T }, karung_tutup: { t: KARUNG_T }, sortir_bast: { t: KARUNG_T }, opname: { t: KARUNG_T }
};

const Sync = (() => {
  let running = false, lagi = false;
  const listeners = new Set();
  const emit = (e) => listeners.forEach((f) => f(e));

  async function enqueue(type, data, label) {
    const user = await DB.kv('user');
    const item = {
      uuid: uuid(), type, data, label: label || type,
      email: user?.email || '', clientTime: new Date().toISOString(),
      status: 'menunggu', tries: 0, createdAt: Date.now()
    };
    await DB.put('outbox', item);
    emit({ type: 'queue' });
    setTimeout(() => run({ refreshData: false }), 100);   // 3.8.2: kirim segera, muat ulang hanya tabel yang berubah
    return item;
  }

  async function pending() {
    const user = await DB.kv('user');
    return (await DB.all('outbox')).filter((x) => x.status === 'menunggu' && (!user || x.email === user.email));
  }

  async function run({ refreshData = true } = {}) {
    if (!navigator.onLine) return;
    if (running) { lagi = true; return; }   // 3.8.2: input baru saat sedang kirim → langsung dikirim setelahnya (tidak menunggu 1 menit)
    if (typeof App !== 'undefined' && (!App.ctx.user || App.ctx.user.peran === 'VIEWER')) return;   // Viewer tanpa login: tidak ada sinkron
    running = true; emit({ type: 'start' });
    let sent = 0, rejected = 0, error = null;
    const tipe = new Set();
    try {
      const items = (await pending()).sort((a, b) => a.createdAt - b.createdAt);
      for (let i = 0; i < items.length; i += 20) {
        const batch = items.slice(i, i + 20);
        const res = await Api.call('sync', {
          items: batch.map((x) => ({ uuid: x.uuid, type: x.type, data: x.data, clientTime: x.clientTime }))
        });
        for (const r of res.results) {
          const it = batch.find((x) => x.uuid === r.uuid);
          if (!it) continue;
          it.tries++; it.lastTry = Date.now();
          if (r.status === 'ok' || r.status === 'duplikat') { it.status = 'terkirim'; it.ref = r.ref; it.sentAt = Date.now(); sent++; tipe.add(it.type); }
          else if (r.status === 'ditolak') { it.status = 'ditolak'; it.pesan = r.pesan; rejected++; }
          else { it.pesan = r.pesan; }
          await DB.put('outbox', it);
        }
      }
      await prune();
      if (sent || rejected) emit({ type: 'sent', sent, rejected });   // langsung tampil "Terkirim"
      if (refreshData) await refresh();
      else if (sent) await refresh(sebagian(tipe));
      await DB.kv('lastSync', Date.now());
    } catch (e) {
      error = e;
    } finally {
      running = false;
      emit({ type: 'done', sent, rejected, error });
      if (lagi) { lagi = false; setTimeout(() => run({ refreshData: false }), 0); }
    }
  }

  /** Gabungan tabel yang perlu dimuat ulang untuk jenis transaksi yang baru terkirim (null = semua). */
  function sebagian(tipe) {
    const t = new Set(); let boot = false;
    for (const x of tipe) { const r = REFRESH_TIPE[x]; if (!r) return null; r.t.forEach((n) => t.add(n)); if (r.boot) boot = true; }
    return { tables: [...t], boot };
  }

  /** Ambil ulang data referensi & tabel dari server ke HP. */
  async function refresh(part) {
    if (!navigator.onLine) return;
    const tables = part ? part.tables.filter((n) => DATA_TABLES.includes(n)) : DATA_TABLES;
    const [boot, data] = await Promise.all([   // 3.8.2: dua permintaan berjalan bersamaan
      !part || part.boot ? Api.call('bootstrap') : null,
      Api.call('read', { tables })
    ]);
    if (boot) { await DB.kv('boot', boot); await DB.kv('user', boot.user); }
    for (const [name, rows] of Object.entries(data)) await DB.saveTable(name, rows);
    await DB.kv('lastRefresh', Date.now());
    emit({ type: 'data' });
  }

  /** Simpan riwayat "terkirim" maksimal 200 terakhir agar HP tidak penuh. */
  async function prune() {
    const sent = (await DB.all('outbox')).filter((x) => x.status === 'terkirim').sort((a, b) => b.sentAt - a.sentAt);
    for (const x of sent.slice(200)) await DB.del('outbox', x.uuid);
  }

  return {
    enqueue, run, refresh, pending,
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    get running() { return running; },
    start() {
      window.addEventListener('online', () => run());
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') run({ refreshData: false }); });
      setInterval(() => run({ refreshData: false }), APP_CONFIG.SYNC_INTERVAL);
    }
  };
})();
