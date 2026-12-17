/* ============================================================
   FILE: views.js — Halaman: Beranda, Riwayat, Akun, (Dashboard/Stok/KPI: tahap 3–4)
   ============================================================ */
const Views = (() => {

  // ---------------------------------------------------------------- olah data cache
  /** Gabungkan Blok → Tim → Laporan menjadi baris datar {Tanggal, Foreman, NamaTim, Produk, bahan, hasil}. */
  function flatBlok(t) {
    const lap = {}; t.laporan.forEach((l) => { lap[l.IDLaporan] = l; });
    const tim = {}; t.tim.forEach((x) => { tim[x.IDTim] = x; });
    const tutup = {}; if (Data.pakaiSaldo()) Data.rebagRows({ ...t, rebaggingLog: [] }).rows.forEach((r) => { if (r.tutup) tutup[r.IDBlok] = r.tutup; });   // 3.15
    return t.blok.map((b) => {
      const tm = tim[b.IDTim] || {}; const l = lap[tm.IDLaporan] || {};
      return { Tanggal: String(l.Tanggal || '').slice(0, 10), Foreman: l.Foreman, Status: l.Status, IDLaporan: tm.IDLaporan,
        NamaTim: tm.NamaTim, Produk: prodKey(b.Produk), Jenis: b.Jenis, bahan: toNum(b.QttBahan), hasil: toNum(b.QttHasil), excess: Math.max(0, toNum(b.QttBahan) > 0 ? toNum(b.QttHasil) - toNum(b.QttBahan) : 0), tutup: tutup[b.IDBlok] || 0 };
    }).filter((r) => r.Tanggal);
  }
  function sum(rows) {
    const b = rows.reduce((s, r) => s + r.bahan, 0), h = rows.reduce((s, r) => s + r.hasil, 0), ex = rows.reduce((s, r) => s + (r.excess || 0), 0);
    const tt = rows.reduce((s, r) => s + (r.tutup || 0), 0);
    return { b, h, ex, loss: b - h + ex - tt, pct: b ? (b - h + ex - tt) / b : 0 };
  }

  // ================================================================ BERANDA
  async function beranda(el, ctx) {
    const t = await DB.tables(['laporan', 'tim', 'blok', 'kehadiran', 'kedatangan', 'tier', 'rebaggingLog', 'simpananHapus']);
    const pend = (await Sync.pending()).length;
    const lastRefresh = await DB.kv('lastRefresh');
    const rows = Data.rebagRows(t).rows;
    const today = todayISO(), month = today.slice(0, 7);
    const sT = sum(rows.filter((r) => r.Tanggal === today));
    const sM = sum(rows.filter((r) => r.Tanggal.slice(0, 7) === month));
    const kedM = t.kedatangan.filter((k) => !Data.isDel(k) && String(k['Tanggal datang']).slice(0, 7) === month);
    const kedIds = new Set(kedM.map((k) => k.ID));
    const beratM = t.tier.filter((x) => !Data.isDel(x) && kedIds.has(x['ID Kedatangan'])).reduce((s, x) => s + toNum(x['Berat (kg)']), 0);
    const lapToday = t.laporan.filter((l) => String(l.Tanggal).slice(0, 10) === today);
    const recent = [...t.laporan].sort((a, b) => String(b.Tanggal).localeCompare(String(a.Tanggal))).slice(0, 6);
    const hasData = rows.length || t.kedatangan.length;
    const canInput = ['MASTER', 'ADMIN'].includes(ctx.user.peran);

    el.innerHTML = `<div class="view">
      <div class="view-head"><h1>Halo, ${esc(ctx.user.nama)}</h1><p>${fmt.dateLong(today)} · data diperbarui ${fmt.ago(lastRefresh)}</p></div>
      ${pend ? `<div class="banner">${icon('cloudOff')}<span><b>${pend} data</b> menunggu dikirim${navigator.onLine ? '' : ' (offline)'}.</span><a class="btn sm" href="#/riwayat">Lihat</a></div>` : ''}
      ${!hasData ? (lastRefresh ? emptyState('layers', 'Belum ada data', 'Data laporan dan kedatangan akan tampil di sini.', canInput ? '<button class="btn primary" data-act="input">+ Input pertama</button>' : '') : skeleton()) : `
      <div class="stats">
        <div class="stat"><div class="lbl">Hasil rebagging hari ini</div><div class="val">${fmt.ton(sT.h)}</div><div class="sub">${lapToday.length} laporan</div></div>
        <div class="stat ${sT.pct > 0.001 ? 'bad' : 'good'}"><div class="lbl">Losses hari ini</div><div class="val">${fmt.pct(sT.pct, 3)}</div><div class="sub">${fmt.kg(sT.loss)}</div></div>
        <div class="stat"><div class="lbl">Hasil bulan ini</div><div class="val">${fmt.ton(sM.h)}</div><div class="sub">bahan ${fmt.ton(sM.b)}</div></div>
        <div class="stat ${sM.pct > 0.001 ? 'warn' : 'good'}"><div class="lbl">Losses bulan ini</div><div class="val">${fmt.pct(sM.pct, 3)}</div><div class="sub">${fmt.kg(sM.loss)}</div></div>
        <div class="stat"><div class="lbl">Truk datang bulan ini</div><div class="val">${kedM.length}</div><div class="sub">${fmt.ton(beratM)}</div></div>
      </div>
      <div class="card"><div class="card-h"><h3>Laporan terbaru</h3><a class="btn sm" href="#/laporan">Lihat semua</a></div>
        ${recent.length ? `<div class="list">${recent.map((l) => {
          const s = sum(rows.filter((r) => r.IDLaporan === l.IDLaporan));
          return `<div class="item tap" data-lap="${esc(l.IDLaporan)}"><div class="ic">${icon('clipboard')}</div>
            <div class="body"><div class="t">${fmt.date(l.Tanggal)} · ${esc(l.Foreman)}</div><div class="s">Hasil ${fmt.kg(s.h)} · losses ${fmt.pct(s.pct, 3)}</div></div>
            <div class="r">${statusBadge(l)}</div></div>`;
        }).join('')}</div>` : emptyState('clipboard', 'Belum ada laporan', '')}
      </div>`}
    </div>`;
    el.onclick = (e) => {
      if (e.target.closest('[data-act=input]')) return App.openInputMenu();
      const it = e.target.closest('[data-lap]'); if (it) Lap.detail(it.dataset.lap);
    };
  }

  /** 3.5.0: Terkirim (menunggu keputusan Master) · Dikembalikan (diperbaiki penulis) · Final (disetujui Master) */
  function statusBadge(l) {
    if (String(l.Rekap).toLowerCase() === 'direkap') return '<span class="badge ok">Final</span>';
    if (l.Status === 'Draft') return '<span class="badge">Draft</span>';
    if (l.Status === 'Dikembalikan') return '<span class="badge bad">Dikembalikan</span>';
    return '<span class="badge warn">Terkirim</span>';
  }

  // ================================================================ RIWAYAT
  async function riwayat(el, ctx) {
    const tab = 'antrean';   // v2.1.0: daftar laporan pindah ke halaman Laporan
    const user = await DB.kv('user');
    // 3.9.0: yang sudah terkirim hanya ditampilkan 30 hari terakhir (data di HP tidak dihapus); 20 per halaman
    const batas = Date.now() - 30 * 864e5;
    const out = (await DB.all('outbox')).filter((x) => x.email === user.email && (x.status !== 'terkirim' || (x.sentAt || x.createdAt) >= batas)).sort((a, b) => b.createdAt - a.createdAt);
    const pg = paginate(out, ctx.query.hal);
    const t = await DB.tables(['laporan', 'tim', 'blok']);
    const rows = flatBlok(t);
    const laps = [...t.laporan].sort((a, b) => String(b.Tanggal).localeCompare(String(a.Tanggal))).slice(0, 60);
    const ST = { menunggu: ['warn', 'Menunggu kirim', 'clock'], terkirim: ['ok', 'Terkirim', 'check'], ditolak: ['bad', 'Ditolak', 'alert'] };

    el.innerHTML = `<div class="view">
      <div class="view-head"><h1>Antrean kirim</h1><p>Data yang diinput dari HP ini: menunggu, terkirim (30 hari terakhir), atau ditolak. Daftar laporan ada di menu <a href="#/laporan">Laporan</a>.</p></div>
      ${tab === 'antrean' ? `<div class="card">
        ${out.length ? `<div class="list">${pg.rows.map((x) => {
          const s = ST[x.status] || ST.menunggu;
          return `<div class="item"><div class="ic">${icon(s[2])}</div>
            <div class="body"><div class="t">${esc(x.label)}</div>
              <div class="s">${new Date(x.createdAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}${x.ref ? ' · ' + esc(x.ref) : ''}</div>
              ${x.pesan && x.status !== 'terkirim' ? `<div class="s" style="color:var(--bad)">${esc(x.pesan)}</div>` : ''}
              ${x.status === 'ditolak' ? `<div style="margin-top:6px;display:flex;gap:8px"><button class="btn sm" data-fix="${x.uuid}">Perbaiki</button><button class="btn sm danger" data-del="${x.uuid}">Hapus</button></div>` : ''}
            </div><div class="r"><span class="badge ${s[0]}">${s[1]}</span></div></div>`;
        }).join('')}</div>${pg.html}` : emptyState('cloud', 'Antrean kosong', 'Semua input dari HP ini sudah terkirim.')}
        ${out.some((x) => x.status === 'menunggu') ? `<button class="btn primary block" data-act="sync" style="margin-top:12px">${icon('refresh')} Kirim sekarang</button>` : ''}
      </div>` : `<div class="card">
        ${laps.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Tanggal</th><th>Foreman</th><th class="n">Bahan</th><th class="n">Hasil</th><th class="n">Losses</th><th>Status</th></tr></thead><tbody>
        ${laps.map((l) => { const s = sum(rows.filter((r) => r.IDLaporan === l.IDLaporan));
          return `<tr><td>${fmt.date(l.Tanggal)}</td><td>${esc(l.Foreman)}</td><td class="n">${fmt.num(s.b)}</td><td class="n">${fmt.num(s.h)}</td><td class="n">${fmt.pct(s.pct, 3)}</td><td>${statusBadge(l)}</td></tr>`; }).join('')}
        </tbody></table></div>` : emptyState('clipboard', 'Belum ada laporan', 'Tarik data dengan tombol "Muat ulang data" di menu Akun.')}
      </div>`}
    </div>`;

    el.onclick = async (e) => {
      const tb = e.target.closest('[data-tab]'); if (tb) { location.hash = '#/riwayat?tab=' + tb.dataset.tab; return; }
      const hal = e.target.closest('[data-hal]'); if (hal) { if (!hal.disabled) location.hash = '#/riwayat?hal=' + hal.dataset.hal; return; }
      if (e.target.closest('[data-act=sync]')) { await Sync.run(); return; }
      const del = e.target.closest('[data-del]');
      if (del && await confirmSheet('Hapus data ini?', 'Data yang ditolak akan dihapus dari HP. Tidak ada yang berubah di spreadsheet.', 'Hapus', true)) {
        await DB.del('outbox', del.dataset.del); App.refreshView();
      }
      const fix = e.target.closest('[data-fix]');
      if (fix) {
        const it = await DB.get('outbox', fix.dataset.fix);
        const route = { laporan_harian: 'laporan', kedatangan: 'kedatangan', catatan: 'catatan', produksi: 'produksi' }[it.type];
        if (!route) { toast('Data jenis ini tidak bisa dibuka ulang. Hapus lalu ulangi dari menunya.', 'bad'); return; }
        await DB.kv('draft_' + route, it.data);   // buka kembali sebagai draf; saat disimpan akan dapat UUID baru
        await DB.del('outbox', it.uuid);
        location.hash = '#/input/' + route;
      }
    };
  }

  // ================================================================ AKUN
  async function akun(el, ctx) {
    const lastSync = await DB.kv('lastSync'), lastRefresh = await DB.kv('lastRefresh');
    const pend = (await Sync.pending()).length;
    const persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : false;
    const est = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
    const ROLE = { MASTER: 'Master · akses penuh & persetujuan', CAPTAIN: 'Captain · lihat semua data & KPI, tanpa input', ADMIN: 'Admin · daftar siap rebagging & buat laporan' };

    el.innerHTML = `<div class="view form-wrap">
      <div class="view-head"><h1>Akun</h1><p>Profil, sinkronisasi, dan pengaturan</p></div>
      <div class="card"><div class="item" style="border:0">
        <div class="avatar" style="width:52px;height:52px">${ctx.user.picture ? `<img src="${esc(ctx.user.picture)}" alt="">` : esc(ctx.user.nama[0] || '?')}</div>
        <div class="body"><div class="t">${esc(ctx.user.nama)}</div><div class="s">${esc(ctx.user.email)}</div><span class="badge" style="margin-top:4px">${esc(ROLE[ctx.user.peran] || ctx.user.peran)}</span></div>
      </div></div>
      <div class="card"><h3>Sinkronisasi</h3>
        <div class="list small">
          <div class="item"><div class="body">Status</div><div class="r">${navigator.onLine ? '<span class="badge ok">Online</span>' : '<span class="badge warn">Offline</span>'}</div></div>
          <div class="item"><div class="body">Menunggu dikirim</div><div class="r"><b>${pend}</b></div></div>
          <div class="item"><div class="body">Kirim terakhir</div><div class="r">${fmt.ago(lastSync)}</div></div>
          <div class="item"><div class="body">Data diperbarui</div><div class="r">${fmt.ago(lastRefresh)}</div></div>
          <div class="item"><div class="body">Penyimpanan offline aman</div><div class="r">${persisted ? '<span class="badge ok">Ya</span>' : '<span class="badge">Standar</span>'}${est ? ` · ${(est.usage / 1048576).toFixed(1)} MB` : ''}</div></div>
        </div>
        <div class="row2" style="margin-top:12px">
          <button class="btn" data-act="sync">${icon('cloud')} Kirim antrean</button>
          <button class="btn" data-act="refresh">${icon('refresh')} Muat ulang data</button>
        </div>
      </div>
      ${waktuCard()}
      <div class="card"><h3>Tampilan</h3>
        <div class="seg" id="themeSeg"><button data-theme-set="light" class="${App.theme() === 'light' ? 'on' : ''}">Terang</button><button data-theme-set="dark" class="${App.theme() === 'dark' ? 'on' : ''}">Gelap (malam)</button></div>
        <p class="small muted" style="margin:8px 0 0">Mode terang paling jelas di bawah matahari. Mode gelap nyaman di kantor/malam dan hemat baterai.</p></div>
      ${ctx.user.peran === 'MASTER' ? `<div class="card"><h3>Pengguna</h3><p class="small muted">Atur siapa yang boleh membuka aplikasi dan perannya.</p>
        <button class="btn block" data-act="users">${icon('shield')} Kelola pengguna</button></div>` : ''}
      <div class="card"><button class="btn block danger" data-act="logout">${icon('logout')} Keluar</button>
        <p class="small muted" style="text-align:center;margin:10px 0 0"><a href="#/versi">Versi ${esc(APP_BUILD)}${App.ctx.boot && App.ctx.boot.versi ? ' · Apps Script ' + esc(App.ctx.boot.versi) : ''} · riwayat versi</a></p></div>
    </div>`;

    el.onclick = async (e) => {
      const th = e.target.closest('[data-theme-set]');
      if (th) { if (App.theme() !== th.dataset.themeSet) App.toggleTheme(); return App.refreshView(); }
      const a = e.target.closest('[data-act]'); if (!a) return;
      if (a.dataset.act === 'sync') { if (!navigator.onLine) return toast('Sedang offline', 'bad'); await Sync.run({ refreshData: false }); App.refreshView(); }
      if (a.dataset.act === 'refresh') {
        if (!navigator.onLine) return toast('Sedang offline', 'bad');
        a.disabled = true; a.innerHTML = '<span class="spinner dark"></span> Memuat…';
        try { await Sync.refresh({ penuh: true }); toast('Data diperbarui', 'ok'); } catch (err) { App.handleError(err); }
        App.refreshView();
      }
      if (a.dataset.act === 'users') usersSheet(ctx);
      if (a.dataset.act === 'logout') App.logout();
    };
  }

  /** 3.8.3: pengukur waktu permintaan ke server. */
  function waktuCard() {
    const NAMA = { segar: 'Muat data', sync: 'Kirim data', me: 'Cek akun', bootstrap: 'Data referensi', read: 'Baca tabel', siap: 'Daftar siap', users: 'Daftar pengguna', saveUser: 'Simpan pengguna' };
    const l = Api.waktu();
    if (!l.length) return '';
    const dt = (ms) => ms == null ? '–' : (ms / 1000).toFixed(1).replace('.', ',') + ' dtk';
    return `<div class="card"><h3>Waktu permintaan terakhir</h3>
      <p class="small muted" style="margin:0 0 8px">Total = dari tombol sampai balasan tiba. Server = kerja Google Apps Script. Selisihnya = internet + menyalakan server.</p>
      <div class="table-wrap"><table class="tbl small"><thead><tr><th>Jam</th><th>Aksi</th><th class="n">Total</th><th class="n">Server</th></tr></thead><tbody>
      ${l.map((x) => `<tr><td>${new Date(x.w).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</td><td>${esc(NAMA[x.a] || x.a)}</td><td class="n">${dt(x.t)}</td><td class="n">${dt(x.s)}</td></tr>`).join('')}
      </tbody></table></div></div>`;
  }

  async function usersSheet(ctx) {
    if (!navigator.onLine) return toast('Kelola pengguna butuh koneksi internet', 'bad');
    const sh = openSheet(`<h3>Kelola pengguna</h3><div id="ulist"><div class="skel line"></div><div class="skel line"></div></div>
      <h3 style="margin-top:18px">Tambah / ubah</h3>
      <div class="field"><input class="input" id="uemail" type="email" placeholder="email@perusahaan.co.id" autocomplete="off"></div>
      <div class="field"><input class="input" id="unama" placeholder="Nama (samakan dengan nama foreman di laporan lama)"></div>
      <div class="field"><div class="seg" id="uperan">${['ADMIN', 'CAPTAIN', 'MASTER'].map((r, i) => `<button type="button" data-r="${r}" class="${i === 0 ? 'on' : ''}">${r[0] + r.slice(1).toLowerCase()}</button>`).join('')}</div></div>
      <button class="btn primary block" id="usave">Simpan pengguna</button>`);
    let peran = 'ADMIN';
    const draw = (users) => {
      $('#ulist', sh).innerHTML = `<div class="list">${users.map((u) => `<div class="item"><div class="body"><div class="t">${esc(u.nama)}</div><div class="s">${esc(u.email)}</div></div>
        <div class="r"><span class="badge ${u.aktif ? '' : 'bad'}">${esc(u.peran)}${u.aktif ? '' : ' · nonaktif'}</span><br>
        ${u.email !== ctx.user.email ? `<a href="#" class="small" data-toggle="${esc(u.email)}" data-p="${esc(u.peran)}" data-n="${esc(u.nama)}" data-a="${u.aktif ? 1 : 0}">${u.aktif ? 'Nonaktifkan' : 'Aktifkan'}</a>` : ''}</div></div>`).join('')}</div>`;
    };
    try { draw(await Api.call('users')); } catch (err) { App.handleError(err); }
    $('#uperan', sh).onclick = (e) => { const b = e.target.closest('[data-r]'); if (!b) return; peran = b.dataset.r; $$('#uperan button', sh).forEach((x) => x.classList.toggle('on', x === b)); };
    $('#usave', sh).onclick = async () => {
      const email = $('#uemail', sh).value.trim();
      if (!email) return toast('Email wajib diisi', 'bad');
      try { draw(await Api.call('saveUser', { email, nama: $('#unama', sh).value.trim(), peran, aktif: true })); toast('Pengguna disimpan', 'ok'); $('#uemail', sh).value = ''; $('#unama', sh).value = ''; }
      catch (err) { App.handleError(err); }
    };
    $('#ulist', sh).onclick = async (e) => {
      const t = e.target.closest('[data-toggle]'); if (!t) return; e.preventDefault();
      try { draw(await Api.call('saveUser', { email: t.dataset.toggle, nama: t.dataset.n, peran: t.dataset.p, aktif: t.dataset.a !== '1' })); }
      catch (err) { App.handleError(err); }
    };
  }

  // ================================================================ placeholder tahap berikut
  function segera(title, sub, stage) {
    return (el) => { el.innerHTML = `<div class="view"><div class="view-head"><h1>${title}</h1><p>${sub}</p></div><div class="card">${emptyState('chart', 'Segera hadir', 'Modul ini dibangun di tahap ' + stage + '.')}</div></div>`; };
  }

  return {
    beranda, riwayat, akun, flatBlok, sum, statusBadge,
  };
})();
