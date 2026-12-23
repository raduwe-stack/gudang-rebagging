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
  /** 3.16: Beranda = pintasan (menu ubin) sesuai peran. Master 12 ubin, Captain 9 (lihat saja), Admin laporan hari ini + 5 ubin.
      Laporan yang masih di antrean HP (belum tersimpan / belum dimuat) langsung tampil sebagai "sedang dikirim". */
  async function beranda(el, ctx) {
    const peran = ctx.user.peran, M = peran === 'MASTER', C = peran === 'CAPTAIN', A = peran === 'ADMIN';
    const t = await DB.tables(['laporan', 'tim', 'blok', 'kehadiran', 'kedatangan', 'tier', 'rebaggingLog', 'simpananHapus', 'produksi', 'batchDiambil', 'roster', 'histori', 'tierDiambil', 'pembersihan', 'catatan', 'master', 'riwayatQc']);
    const outbox = (await DB.all('outbox')).filter((x) => x.email === ctx.user.email);
    const pend = outbox.filter((x) => x.status === 'menunggu').length;
    const lastRefresh = await DB.kv('lastRefresh');
    const ada = new Set(t.laporan.map((l) => l.IDLaporan));
    const kirimLap = outbox.filter((x) => (x.type === 'laporan_harian' || x.type === 'laporan_edit') && (x.status === 'menunggu'
      || (x.status === 'terkirim' && Date.now() - (x.sentAt || 0) < 15 * 60 * 1000 && x.ref && !ada.has(x.ref)))).sort((a, b) => b.createdAt - a.createdAt);
    const rows = Data.rebagRows(t).rows;
    const today = todayISO(), month = today.slice(0, 7);
    // 3.17.1: kartu "Laporan terakhir" = tanggal laporan terbaru (laporan biasanya dibuat keesokan paginya)
    const tglAkhir = t.laporan.filter((l) => l.Status !== 'Draft' && String(l.Status).toLowerCase() !== 'diganti').map((l) => String(l.Tanggal).slice(0, 10)).filter((d) => d && d <= today).sort().pop() || today;
    const sT = sum(rows.filter((r) => r.Tanggal === tglAkhir));
    const lapAkhir = t.laporan.filter((l) => String(l.Tanggal).slice(0, 10) === tglAkhir && l.Status !== 'Draft' && String(l.Status).toLowerCase() !== 'diganti');
    const sM = sum(rows.filter((r) => r.Tanggal.slice(0, 7) === month));
    const kedM = t.kedatangan.filter((k) => !Data.isDel(k) && String(k['Tanggal datang']).slice(0, 7) === month);
    const kedIds = new Set(kedM.map((k) => k.ID));
    const beratM = t.tier.filter((x) => !Data.isDel(x) && kedIds.has(x['ID Kedatangan'])).reduce((s, x) => s + toNum(x['Berat (kg)']), 0);
    const lapToday = t.laporan.filter((l) => String(l.Tanggal).slice(0, 10) === today);
    const final = (l) => String(l.Rekap).toLowerCase() === 'direkap';
    const belumFinal = t.laporan.filter((l) => !final(l) && l.Status !== 'Draft');
    const B = (M || C) ? Data.batches(t) : [];
    const siap = B.filter((b) => b.bisaRebag), tungguQc = B.filter((b) => b.status === 'Menunggu QC');
    const rBaru = t.roster.filter((r) => String(r.Status).toLowerCase() === 'baru').length;
    const rAktif = t.roster.filter((r) => String(r.Aktif).toUpperCase() !== 'TIDAK').length;
    let kerjaBuka = 0; if (M || C) { try { kerjaBuka = (await Karung.load()).kerja.filter((k) => !k.tutup).length; } catch (e) { /* tabel karung belum ada */ } }
    const hariIni = t.histori.filter((h) => String(h.Waktu).slice(0, 10) === today).length;
    // 3.18: Master & Captain — kotak gaya B (judul, angka utama, keterangan, ikon besar samar di pojok)
    const tileB = (href, ic, cl, n, big, v) => `<a class="tile tb t-${cl}" href="${href}"><div class="n">${n}</div><div class="tb-a"><b>${big}</b><span class="v">${v}</span></div><span class="wm">${icon(ic)}</span></a>`;
    const tonS = (kg) => fmt.num(Math.round((Number(kg) || 0) / 100) / 10) + ' t';
    const tungguFinal = belumFinal.filter((l) => l.Status !== 'Dikembalikan' && String(l.Status).toLowerCase() !== 'diganti').length;
    const catHari = (t.catatan || []).filter((c) => String(c.Tanggal).slice(0, 10) === today && !Data.isDel(c)).length;
    const prodAktif = (t.master || []).filter((r) => String(r.Produk || '').trim() && String(r.Aktif).toUpperCase() !== 'TIDAK').length;
    const siapKg = siap.reduce((s, b) => s + b.sisa, 0);
    const T = {
      laporan: tileB('#/laporan', 'clipboard', 'c2', 'Laporan', tungguFinal, tungguFinal ? 'menunggu Final' : 'semua Final'),
      ked: tileB('#/kedatangan', 'truck', 'c1', 'Kedatangan', tonS(beratM), `${kedM.length} truk bulan ini`),
      qc: tileB('#/produksi', 'shield', 'c3', 'Produksi &amp; QC', tungguQc.length, 'batch menunggu QC'),
      stok: tileB('#/stok', 'box', 'c4', 'Stok', tonS(siapKg), 'siap rebagging'),
      dash: tileB('#/dashboard', 'chart', 'c2', 'Dashboard', fmt.pct(sM.pct, 2), 'losses bulan ini'),
      kpi: tileB('#/kpi', 'target', 'c1', 'KPI', tungguFinal, M ? 'menunggu persetujuan' : 'nilai bulanan · belum Final'),
      karung: tileB('#/karung', 'box', 'c4', 'Karung FG', kerjaBuka, 'pekerjaan buka'),
      roster: tileB(M ? '#/master?tab=roster' : '#/roster', 'users', 'c2', 'Roster', rBaru && M ? rBaru : rAktif, rBaru && M ? 'nama baru' : 'nama aktif'),
      antrean: tileB('#/riwayat', 'cloud', 'c5', 'Antrean', pend, pend ? 'belum terkirim' : 'semua terkirim'),
      catatan: tileB('#/input/catatan', 'note', 'c3', 'Catatan', catHari, 'catatan hari ini'),
      master: tileB('#/master', 'list', 'c1', 'Master data', prodAktif, 'produk aktif'),
      rekap: tileB('#/rekap', 'clipboard', 'c1', 'Rekap laporan', '2026', 'final, KPI, per bulan'),   // 3.25: ganti tile Master data (Master) & Roster (Captain)
      histori: tileB('#/histori', 'clock', 'c6', 'Histori', hariIni, 'perubahan hari ini')
    };
    const tile = (href, ic, cl, n, v, bd) => `<a class="tile" href="${href}">${bd ? `<span class="bdg">${bd}</span>` : ''}<div class="ic2 ${cl}">${icon(ic)}</div><div class="n">${n}</div><div class="v">${v}</div></a>`;
    const tiles = M ? ['laporan', 'ked', 'qc', 'stok', 'dash', 'kpi', 'karung', 'roster', 'antrean', 'catatan', 'rekap', 'histori'].map((k) => T[k])
      : C ? ['laporan', 'dash', 'kpi', 'stok', 'qc', 'ked', 'karung', 'rekap', 'histori'].map((k) => T[k])
      : [
      tile('#/input/laporan', 'plus', 'c2', 'Buat laporan', 'hari ini / tanggal lain'),
      tile('#/laporan', 'clipboard', 'c6', 'Laporan', 'laporan saya'),
      tile('#/siap', 'layers', 'c1', 'Data siap rebagging', 'batch &amp; bahan baku'),
      tile('#/roster', 'users', 'c2', 'Roster', `${rAktif} nama`),
      tile('#/riwayat', 'cloud', 'c5', 'Antrean kirim', pend ? `${pend} belum terkirim` : 'semua terkirim', pend)];
    const sKirim = kirimLap.map((x) => { const d = x.data || {};
      return `<div class="att pend"><div class="ic2 c2">${icon('cloud')}</div><div class="b"><div class="t">${fmt.date(d.Tanggal)} · ${x.status === 'menunggu' ? 'sedang dikirim…' : 'tersimpan, memuat…'}</div>
        <div class="s">${esc(x.label || '')}</div></div>${M ? '<button class="btn sm" disabled>Final</button>' : ''}</div>`; }).join('');
    const mine = A ? t.laporan.filter((l) => String(l.Foreman || '').toLowerCase() === String(ctx.user.nama || '').toLowerCase() || l.DibuatOleh === ctx.user.email) : t.laporan;
    const recent = [...mine].sort((a, b) => String(b.Tanggal).localeCompare(String(a.Tanggal))).slice(0, A ? 4 : 5);
    const lapItem = (l) => { const s = sum(rows.filter((r) => r.IDLaporan === l.IDLaporan));
      const aksi = M && !final(l) && l.Status !== 'Draft' && l.Status !== 'Dikembalikan' ? '<button class="btn sm primary">Tinjau &amp; Final</button>' : statusBadge(l);
      return `<div class="att tap" data-lap="${esc(l.IDLaporan)}"><div class="ic2 c6">${icon('clipboard')}</div><div class="b"><div class="t">${fmt.date(l.Tanggal)} · ${esc(l.Foreman)}</div>
        <div class="s">hasil ${fmt.kg(s.h)} · losses ${fmt.pct(s.pct, 2)}${l.Status === 'Dikembalikan' && l.CatatanMaster ? ' · ' + esc(l.CatatanMaster) : ''}</div></div>${aksi}</div>`; };
    // Admin: kartu laporan hari ini
    // 3.17.2: Master — daftar "perlu tindakan" (lencana di kartu Laporan terakhir)
    const tindakan = [];
    if (M) {
      const dg = (l) => String(l.Status).toLowerCase() === 'diganti';
      belumFinal.filter((l) => !dg(l) && l.Status !== 'Dikembalikan').forEach((l) => tindakan.push({ href: `#/laporan?id=${l.IDLaporan}`, t: `Final-kan laporan ${fmt.date(l.Tanggal)}`, s: `${l.Foreman || ''} · ${l.IDLaporan}` }));
      const pdfLog = t.histori.filter((h) => h.Aksi === 'Buat PDF').map((h) => String(h.Data || ''));
      const batas = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
      t.laporan.filter((l) => final(l) && !dg(l) && String(l.Tanggal).slice(0, 10) >= batas).forEach((l) => {
        const tp = Pdf.tglPanjang(l.Tanggal);
        if (pdfLog.some((d) => d.includes(l.IDLaporan) || d.includes(tp + ' - Gabungan') || d.endsWith('· ' + tp + '.pdf'))) return;
        tindakan.push({ href: `#/laporan?id=${l.IDLaporan}`, t: `Cetak PDF laporan ${fmt.date(l.Tanggal)}`, s: `${l.Foreman || ''} · ${l.IDLaporan}` });
      });
      const sx = Data.rebagRows({ ...t, rebaggingLog: [] }).saldo;
      Data.stokBahan(t).forEach((x) => {
        if (x.saldo < -0.5) tindakan.push({ href: '#/stok?tab=bahan', t: `Cek stok ${x.bahan} (minus)`, s: `saldo ${fmt.kg(x.saldo)}` });
        else if (x.saldo <= 0.5 && sx[x.bahan] && sx[x.bahan].saldo > 0.5) tindakan.push({ href: '#/stok?tab=bahan', t: `Pembersihan area ${x.bahan}`, s: `stok habis · saldo excess ${fmt.kg(sx[x.bahan].saldo)}` });
      });
      Data.stokProduksi(t).filter((x) => x.saldo < -0.5).forEach((x) => tindakan.push({ href: '#/stok?tab=produksi', t: `Cek stok ${x.produk} (minus)`, s: `sisa ${fmt.kg(x.saldo)}` }));
    }
    let heroA = '';
    if (A) {
      const draft = await DB.kv('draft_laporan');
      const lapA = lapToday.find((l) => mine.includes(l));
      const kirimHari = kirimLap.find((x) => (x.data || {}).Tanggal === today);
      const st = kirimHari ? 'sedang dikirim' : lapA ? (final(lapA) ? 'Final' : lapA.Status === 'Dikembalikan' ? 'Dikembalikan Master' : 'Terkirim')
        : draft && draft.Tanggal === today ? `Draft · ${(draft.tim || []).length} tim` : 'belum dibuat';
      heroA = `<div class="hero"><small>LAPORAN HARI INI · ${esc(fmt.date(today))}</small><div class="hs">${esc(st)}</div>
        <a class="btn sm hb" href="#/${lapA && !kirimHari ? 'laporan' : 'input/laporan'}">${lapA && !kirimHari ? 'Lihat laporan' : draft && draft.Tanggal === today ? 'Lanjutkan laporan' : 'Buat laporan'} →</a></div>`;
    }
    // 3.18: panel "Stok belum direbagging" (tab Produk jadi | Bahan baku), 4 teratas + "n lainnya"
    const stokPJ = () => { const g = {};
      B.forEach((b) => { if (b.qc === 'REJECT' || (b.jenis === 'FG_BARU' && !b.perluRebag) || b.asal === 'DIALIHKAN' || b.sisa <= 0.0001) return;
        const o = g[b.produk] = g[b.produk] || { nama: b.produk, siap: 0, tunggu: 0, n: 0, jenis: new Set() };
        if (b.bisaRebag) o.siap += b.sisa; else if (b.status === 'Menunggu QC') o.tunggu += b.sisa; else return;
        o.n++; o.jenis.add(b.jenisLabel); });
      return Object.values(g).map((o) => ({ ...o, ket: `${[...o.jenis].join(' + ')} · ${o.n} batch`, href: '#/stok?tab=produksi&buka=' + encodeURIComponent(o.nama) })); };
    const stokBB = () => Data.stokBahan(t).filter((x) => x.saldo > 0.5).map((x) => ({ nama: x.bahan, siap: x.saldo, tunggu: 0,
      ket: `${Math.max(0, x.jbMasuk - x.jbKeluar)} tier tersisa`, href: '#/stok?tab=bahan&buka=' + encodeURIComponent(x.bahan) }));
    const stokHtml = (tab) => {
      const L = (tab === 'bb' ? stokBB() : stokPJ()).sort((a, b) => b.siap + b.tunggu - a.siap - a.tunggu);
      const tot = L.reduce((s, x) => s + x.siap, 0), tg = L.reduce((s, x) => s + x.tunggu, 0), mx = Math.max(1, ...L.map((x) => x.siap + x.tunggu));
      return `<div class="h3x">Stok belum direbagging <a href="#/stok?tab=${tab === 'bb' ? 'bahan' : 'produksi'}">Stok ›</a></div>
        <div class="seg bm-seg"><button type="button" class="${tab === 'bb' ? '' : 'on'}" data-stab="pj">Produk jadi</button><button type="button" class="${tab === 'bb' ? 'on' : ''}" data-stab="bb">Bahan baku</button></div>
        <div class="bm-tot"><b>${tonS(tot).replace(' t', ' ton')}</b><span>${tab === 'bb' ? `${L.length} kadar` : 'siap'}${tg > 0.5 ? ` · <em>+${tonS(tg)} menunggu QC</em>` : ''}</span></div>
        ${L.length ? L.slice(0, 4).map((x) => `<a class="bm-row" href="${esc(x.href)}"><div class="bm-rt"><b>${esc(x.nama)}</b><span><b>${tonS(x.siap)}</b>${x.tunggu > 0.5 ? ` <em>+${tonS(x.tunggu)}</em>` : ''}</span></div>
          <div class="bm-bar"><i style="width:${(x.siap / mx * 100).toFixed(1)}%"></i>${x.tunggu > 0.5 ? `<i class="q" style="width:${(x.tunggu / mx * 100).toFixed(1)}%"></i>` : ''}</div><div class="bm-ket">${esc(x.ket)}</div></a>`).join('')
          : `<p class="small muted" style="margin:10px 0">${tab === 'bb' ? 'Tidak ada bahan baku tersisa.' : 'Tidak ada produk jadi menunggu rebagging.'}</p>`}
        ${L.length > 4 ? `<a class="bm-more" href="#/stok?tab=${tab === 'bb' ? 'bahan' : 'produksi'}">+ ${L.length - 4} lainnya ›</a>` : ''}`; };
    const stokTab = () => (localStorage.getItem('rb_stoktab') === 'bb' ? 'bb' : 'pj');
    const tindHtml = !M ? '' : `<div class="card bm-tind${tindakan.length ? '' : ' nol'}"><div class="h3x">${tindakan.length ? `⚠ Perlu tindakan (${tindakan.length})` : '✓ Tidak ada yang perlu ditindak'}${tindakan.length > 3 ? '<a href="javascript:void 0" data-tindakan>Semua ›</a>' : ''}</div>
      ${tindakan.slice(0, 3).map((x) => `<a class="bm-ti" href="${esc(x.href)}"><span class="ic2 c2">${icon(/PDF/.test(x.t) ? 'note' : 'box')}</span><span class="b"><b>${esc(x.t)}</b><small>${esc(x.s)}</small></span><span class="r">›</span></a>`).join('')}
      ${tindakan.length ? '' : '<p class="small muted" style="margin:0">Semua laporan sudah Final dan dicetak.</p>'}</div>`;
    const heroMC = `<div class="hero hero-m bm-hero" data-href="#/laporan?tgl=${esc(tglAkhir)}"><small>LAPORAN TERAKHIR · ${esc(Pdf.hariTgl(tglAkhir))} ›</small>
        <div class="hm-big">${fmt.ton(sT.h)}</div>
        <div class="hm-st"><div><b>${fmt.pct(sT.pct, 2)}</b><small>losses</small></div><div><b>${fmt.pct(sM.pct, 2)}</b><small>losses bulan ini</small></div><div><b>${lapAkhir.length}</b><small>laporan</small></div></div></div>`;
    if (M || C) {
      const cr = $('#crumb'); if (cr) cr.classList.add('hai'), cr.textContent = `Halo, ${ctx.user.nama} · ${fmt.dateLong(today)} · data diperbarui ${fmt.ago(lastRefresh)}`;
      el.innerHTML = `<div class="view bmv">
      <div class="view-head"><h1>Halo, ${esc(ctx.user.nama)}</h1><p>${fmt.dateLong(today)} · ${C ? 'Captain · lihat saja · ' : ''}data diperbarui ${fmt.ago(lastRefresh)}</p></div>
      ${pend ? `<div class="banner">${icon('cloudOff')}<span><b>${pend} data</b> menunggu dikirim${navigator.onLine ? '' : ' (offline)'}.</span><a class="btn sm" href="#/riwayat">Lihat</a></div>` : ''}
      <div class="bm${M ? '' : ' cap'}">${heroMC}${tindHtml}
        <div class="bm-tiles"><div class="h3x bm-mob">Menu</div><div class="tiles">${tiles.join('')}</div></div>
        <div class="bm-side"><div class="card bm-stok" id="bmStok">${stokHtml(stokTab())}</div>
          <div class="card bm-lap"><div class="h3x">Laporan masuk <a href="#/laporan">Lihat semua</a></div><div class="bm-lapl">${sKirim}${recent.map(lapItem).join('') || (sKirim ? '' : emptyState('clipboard', 'Belum ada laporan', ''))}</div></div></div>
      </div></div>`;
    } else el.innerHTML = `<div class="view">
      <div class="view-head"><h1>Halo, ${esc(ctx.user.nama)}</h1><p>${fmt.dateLong(today)} · ${C ? 'Captain · lihat saja · ' : ''}data diperbarui ${fmt.ago(lastRefresh)}</p></div>
      ${pend ? `<div class="banner">${icon('cloudOff')}<span><b>${pend} data</b> menunggu dikirim${navigator.onLine ? '' : ' (offline)'}.</span><a class="btn sm" href="#/riwayat">Lihat</a></div>` : ''}
      ${M ? `<div class="hero hero-m" data-href="#/laporan?tgl=${esc(tglAkhir)}" style="cursor:pointer"><div class="hm-top"><small>LAPORAN TERAKHIR · ${esc(Pdf.hariTgl(tglAkhir))} ›</small>
          ${tindakan.length ? `<button type="button" class="btn sm hb" data-tindakan>⚠ ${tindakan.length} perlu tindakan</button>` : ''}</div>
        <div class="hm-num"><b>${fmt.ton(sT.h)}</b><span>·</span><b>losses ${fmt.pct(sT.pct, 2)}</b><span>·</span><b>bulan ini ${fmt.pct(sM.pct, 2)}</b></div>
        <small>${lapAkhir.length} laporan · ketuk untuk membuka</small></div>`
      : A ? heroA : `<a class="hero" style="display:block;text-decoration:none" href="#/laporan?tgl=${esc(tglAkhir)}"><small>LAPORAN TERAKHIR · ${esc(Pdf.hariTgl(tglAkhir))} ›</small><div class="r"><div><b>${fmt.ton(sT.h)}</b><small>hasil · ${lapAkhir.length} laporan</small></div>
        <div><b>${fmt.pct(sT.pct, 2)}</b><small>losses tanggal itu</small></div><div><b>${fmt.pct(sM.pct, 2)}</b><small>losses bulan ini</small></div></div></a>`}
      <div class="beranda-cols"><div><div class="h3x">Menu</div><div class="tiles">${tiles.join('')}</div></div>
      <div><div class="h3x">${A ? 'Laporan saya' : 'Laporan masuk'} <a href="#/laporan">Lihat semua</a></div>
        ${sKirim}${recent.map(lapItem).join('') || (sKirim ? '' : emptyState('clipboard', 'Belum ada laporan', ''))}
        ${sKirim && M ? '<p class="small muted">Laporan bergaris putus-putus masih di jalan. Tombol Final aktif setelah tersimpan di server.</p>' : ''}</div></div>
    </div>`;
    el.onclick = (e) => {
      const it = e.target.closest('[data-lap]'); if (it) Lap.detail(it.dataset.lap);
      const st = e.target.closest('[data-stab]');
      if (st) { localStorage.setItem('rb_stoktab', st.dataset.stab); $('#bmStok', el).innerHTML = stokHtml(st.dataset.stab); return; }
      if (e.target.closest('[data-tindakan]')) {
        return openSheet(`<h3>Perlu tindakan (${tindakan.length})</h3><div class="list">${tindakan.map((x) => `<a class="item" href="${esc(x.href)}" data-tutup><div class="body"><div class="t">${esc(x.t)}</div><div class="s">${esc(x.s)}</div></div><div class="r">›</div></a>`).join('')}</div>
          <button class="btn block" style="margin-top:10px" onclick="closeSheet()">Tutup</button>`, (sh) => sh.addEventListener('click', (ev) => { if (ev.target.closest('[data-tutup]')) closeSheet(); }));
      }
      const hm = e.target.closest('.hero-m'); if (hm) location.hash = hm.dataset.href;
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
    const t = await DB.tables(['laporan', 'tim', 'blok']);
    const rows = flatBlok(t);
    const laps = [...t.laporan].sort((a, b) => String(b.Tanggal).localeCompare(String(a.Tanggal))).slice(0, 60);
    const ST = { menunggu: ['warn', 'Menunggu kirim', 'clock'], terkirim: ['ok', 'Terkirim', 'check'], ditolak: ['bad', 'Ditolak', 'alert'] };

    el.innerHTML = `<div class="view">
      <div class="view-head"><h1>Antrean kirim</h1><p>Data yang diinput dari HP ini: menunggu, terkirim (30 hari terakhir), atau ditolak. Daftar laporan ada di menu <a href="#/laporan">Laporan</a>.</p></div>
      ${tab === 'antrean' ? `<div class="card">
        ${out.length ? `<div class="list" id="aqList">${out.map((x) => {
          const s = ST[x.status] || ST.menunggu;
          return `<div class="item"><div class="ic">${icon(s[2])}</div>
            <div class="body"><div class="t">${esc(x.label)}</div>
              <div class="s">${new Date(x.createdAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}${x.ref ? ' · ' + esc(x.ref) : ''}</div>
              ${x.pesan && x.status !== 'terkirim' ? `<div class="s" style="color:var(--bad)">${esc(x.pesan)}</div>` : ''}
              ${x.status === 'ditolak' ? `<div style="margin-top:6px;display:flex;gap:8px"><button class="btn sm" data-fix="${x.uuid}">Perbaiki</button><button class="btn sm danger" data-del="${x.uuid}">Hapus</button></div>` : ''}
            </div><div class="r"><span class="badge ${s[0]}">${s[1]}</span></div></div>`;
        }).join('')}</div>` : emptyState('cloud', 'Antrean kosong', 'Semua input dari HP ini sudah terkirim.')}
        ${out.some((x) => x.status === 'menunggu') ? `<button class="btn primary block" data-act="sync" style="margin-top:12px">${icon('refresh')} Kirim sekarang</button>` : ''}
      </div>` : `<div class="card">
        ${laps.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Tanggal</th><th>Foreman</th><th class="n">Bahan</th><th class="n">Hasil</th><th class="n">Losses</th><th>Status</th></tr></thead><tbody>
        ${laps.map((l) => { const s = sum(rows.filter((r) => r.IDLaporan === l.IDLaporan));
          return `<tr><td>${fmt.date(l.Tanggal)}</td><td>${esc(l.Foreman)}</td><td class="n">${fmt.num(s.b)}</td><td class="n">${fmt.num(s.h)}</td><td class="n">${fmt.pct(s.pct, 3)}</td><td>${statusBadge(l)}</td></tr>`; }).join('')}
        </tbody></table></div>` : emptyState('clipboard', 'Belum ada laporan', 'Tarik data dengan tombol "Muat ulang data" di menu Akun.')}
      </div>`}
    </div>`;

    moreDom($('#aqList', el), '.item', 10);   // 3.16: 10 baris + Tampilkan 10 lagi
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
