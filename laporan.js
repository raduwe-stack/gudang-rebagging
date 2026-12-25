/* ============================================================
   FILE: laporan.js — Halaman Laporan: cari tanggal, per bulan, detail laporan
   ============================================================ */
const Lap = (() => {
  /** 3.26: stiker batch yang diubah (berbeda dari otomatis) → { lama, baru, ket, oleh } atau null. */
  const stkUbah = (p) => { if (!p) return null; const baru = String(p.Stiker || '').trim().toUpperCase(), auto = Data.stikerAuto(p);
    return baru && auto && baru !== auto ? { lama: auto, baru, ket: p.StikerKet || '', oleh: p.StikerOleh || '' } : null; };
  const T = ['laporan', 'tim', 'blok', 'kehadiran', 'batchDiambil', 'tierDiambil', 'simpananPakai', 'lain', 'catatan', 'produksi', 'simpananHapus'];
  // 3.15: losses yang ditutup saldo excess bahan baku, per IDBlok (hanya Master/Captain)
  const tutupMap = (t) => { const m = {}; if (!Data.pakaiSaldo()) return m; Data.rebagRows({ ...t, rebaggingLog: [] }).rows.forEach((r) => { if (r.tutup) m[r.IDBlok] = r.tutup; }); return m; };
  const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const bulanLabel = (ym) => BULAN[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4);
  const d10 = (v) => String(v || '').slice(0, 10);
  let cache = null;

  /** Ringkasan per laporan: bahan, hasil, jumlah tim & orang. */
  function ringkas(t) {
    const tm0 = tutupMap(t);
    const timBy = Data.groupBy(t.tim, (x) => x.IDLaporan);
    const blokBy = Data.groupBy(t.blok, (x) => x.IDTim);
    const hadirBy = Data.groupBy(t.kehadiran, (x) => x.IDTim);
    return t.laporan.filter((l) => d10(l.Tanggal)).map((l) => {
      const tims = timBy.get(l.IDLaporan) || [];
      let b = 0, h = 0, ex = 0, orang = new Set(), produk = new Set();
      tims.forEach((tm) => {
        (blokBy.get(tm.IDTim) || []).forEach((x) => { b += toNum(x.QttBahan) - toNum(x.SisaSimpan); h += toNum(x.QttHasil); if (toNum(x.QttBahan) > 0) ex += Math.max(0, toNum(x.QttHasil) - toNum(x.QttBahan)); ex -= tm0[x.IDBlok] || 0; if (x.Produk) produk.add(prodKey(x.Produk)); });
        (hadirBy.get(tm.IDTim) || []).forEach((x) => { if (x.Nama) orang.add(String(x.Nama).trim().toUpperCase()); });
      });
      return { l, tanggal: d10(l.Tanggal), tim: tims.length, orang: orang.size, produk: [...produk], b, h, ex, loss: b - h + ex, pct: b ? (b - h + ex) / b : 0 };
    }).sort((a, b) => b.tanggal.localeCompare(a.tanggal) || String(b.l.Dibuat || '').localeCompare(String(a.l.Dibuat || '')));
  }

  // ================================================================ DAFTAR
  // ---- 3.13: "Laporan harian · tanggal · Buka laporan" seperti aplikasi B
  const isiDraft = (d) => d && (d.tim || []).some((t) => (t.bagian || []).some((g) => (g.orang || []).length || (g.blok || []).some((k) => String(k.Produk || '').trim() || toNum(k.QttHasil))));
  async function bukaInfo(tgl) {
    if (!tgl) return '';
    const d = await DB.kv('draft_laporan');
    const ada = ringkas(await DB.tables(T)).filter((x) => x.tanggal === tgl);
    const pend = (await DB.all('outbox')).filter((x) => x.status === 'menunggu' && x.type === 'laporan_harian' && x.data && x.data.Tanggal === tgl);
    const bag = [];
    if (isiDraft(d) && d.Tanggal === tgl) bag.push(`<b>Draft</b> · ${d.tim.length} tim${d._diubah ? ' · diubah ' + new Date(d._diubah).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : ''}`);
    if (pend.length) bag.push(`<b>${pend.length} menunggu dikirim</b>`);
    ada.forEach((x) => bag.push(`${esc(x.l.Foreman || '-')} · ${x.tim} tim · <b>${esc(x.l.Status || '')}</b>`));
    if (isiDraft(d) && d.Tanggal !== tgl) bag.push(`<span class="muted">Ada draft tanggal ${fmt.date(d.Tanggal)}</span>`);
    return `Laporan ${fmt.date(tgl)}: ${bag.length ? bag.join(' · ') : 'belum ada'}`;
  }
  async function bukaHtml() {
    const tgl = todayISO();
    return `<div class="card"><h3 style="margin-top:0">Laporan harian</h3>
      <div class="row2"><input class="input" type="date" id="bukaTgl" value="${tgl}" max="${tgl}"><button class="btn primary" data-act="buka">${icon('clipboard')} Buka laporan</button></div>
      <p class="small muted" id="bukaInfo" style="margin:8px 0 0">${await bukaInfo(tgl)}</p></div>`;
  }
  async function buka(tgl) {
    if (!tgl) return toast('Pilih tanggal dulu', 'bad');
    const d = await DB.kv('draft_laporan');
    if (isiDraft(d) && d.Tanggal !== tgl) {
      if (!(await confirmSheet(`Ada draft tanggal ${fmt.date(d.Tanggal)}`, `Draft itu belum dikirim. Pindahkan draft ke tanggal ${fmt.date(tgl)}? Pilih Batal untuk membuka draft ${fmt.date(d.Tanggal)} dan mengirimnya dulu.`, 'Pindahkan'))) { location.hash = '#/input/laporan'; return; }
      d.Tanggal = tgl; d._diubah = Date.now(); await DB.kv('draft_laporan', d);
    }
    location.hash = '#/input/laporan?tgl=' + tgl;
  }

  async function page(el, ctx) {
    const t = await DB.tables(T);
    cache = t;
    const all = ringkas(t);
    const months = [...new Set(all.map((x) => x.tanggal.slice(0, 7)))].sort().reverse();
    const q = ctx.query;
    const cari = q.tgl || '';
    const ym = cari ? cari.slice(0, 7) : (q.bulan && months.includes(q.bulan) ? q.bulan : months[0] || todayISO().slice(0, 7));
    const list = all.filter((x) => (cari ? x.tanggal === cari : x.tanggal.slice(0, 7) === ym))
      .filter((x) => !q.p || x.produk.some((p) => p.includes(prodKey(q.p))));
    const S = list.reduce((s, x) => ({ b: s.b + x.b, h: s.h + x.h }), { b: 0, h: 0 });
    const pctAll = S.b ? (S.b - S.h) / S.b : 0;
    const i = months.indexOf(ym);
    const prev = months[i + 1], next = i > 0 ? months[i - 1] : null;
    const go = (o) => { const p = new URLSearchParams({ ...(q.p ? { p: q.p } : {}), ...o }); location.hash = '#/laporan?' + p.toString(); };

    el.innerHTML = `<div class="view">
      <div class="view-head"><h1>Laporan</h1><p>Laporan harian rebagging · ketuk untuk melihat detail</p></div>
      ${['MASTER', 'ADMIN'].includes(ctx.user.peran) ? await bukaHtml() : ''}
      <div class="card filters">
        <div class="row2">
          <div class="field"><label>Cari tanggal</label><input class="input" type="date" data-f="tgl" value="${esc(cari)}"></div>
          <div class="field"><label>Produk</label><input class="input" data-f="p" placeholder="mis. 10/15" value="${esc(q.p || '')}"></div>
        </div>
        ${cari ? `<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" data-act="clear">${icon('x')} Hapus pencarian tanggal</button>
          ${ctx.user.peran === 'MASTER' && list.length ? `<button class="btn sm" data-act="cetak">${icon('note')} Cetak PDF ${fmt.date(cari)}</button>` : ''}</div>` : `
        <div class="pager"><button class="btn sm" data-m="${prev || ''}" ${prev ? '' : 'disabled'}>‹</button>
          <select class="input" data-f="bulan">${(months.length ? months : [ym]).map((m) => `<option value="${m}" ${m === ym ? 'selected' : ''}>${bulanLabel(m)}</option>`).join('')}</select>
          <button class="btn sm" data-m="${next || ''}" ${next ? '' : 'disabled'}>›</button></div>`}
      </div>
      <div class="stats">
        <div class="stat"><div class="lbl">${cari ? fmt.date(cari) : bulanLabel(ym)}</div><div class="val">${list.length}</div><div class="sub">laporan</div></div>
        <div class="stat"><div class="lbl">Hasil</div><div class="val">${fmt.ton(S.h)}</div><div class="sub">bahan ${fmt.ton(S.b)}</div></div>
        <div class="stat ${Data.lossBad(pctAll) ? 'bad' : 'good'}"><div class="lbl">Losses</div><div class="val">${fmt.pct(pctAll, 3)}</div><div class="sub">${fmt.kg(S.b - S.h)}</div></div>
      </div>
      <div class="card">${list.length ? `<div class="lekat small muted">${cari ? fmt.date(cari) : bulanLabel(ym)} · ${list.length} laporan · hasil ${fmt.ton(S.h)}</div><div class="list" id="lapList">${list.map((x) => `
        <div class="item tap" data-id="${esc(x.l.IDLaporan)}"><div class="ic">${icon('clipboard')}</div>
          <div class="body"><div class="t">${fmt.date(x.tanggal)} · ${esc(x.l.Foreman || '-')}${x.l.Divisi ? ` · <span class="badge">${esc(x.l.Divisi)}</span>` : ''}</div>
            <div class="s">${x.tim} tim · ${x.orang} orang · ${esc(x.produk.slice(0, 3).join(', '))}${x.produk.length > 3 ? ' …' : ''}</div>
            <div class="s">Bahan ${fmt.num(x.b)} · hasil <b>${fmt.num(x.h)}</b> kg · losses ${fmt.pct(x.pct, 3)}</div></div>
          <div class="r">${Views.statusBadge(x.l)}</div></div>`).join('')}</div>`
        : emptyState('clipboard', 'Tidak ada laporan', cari ? 'Tidak ada laporan pada tanggal ini.' : 'Belum ada laporan pada bulan ini.')}</div>
    </div>`;

    moreDom($('#lapList', el), '.item', 10);   // 3.16: 10 laporan + Tampilkan 10 lagi
    tandai();                                   // 3.17: tanda laporan terakhir dibuka
    if (q.id && t.laporan.some((x) => x.IDLaporan === q.id)) {   // 3.17: link dari Telegram, dibuka sekali lalu id dibuang dari alamat
      history.replaceState(null, '', location.hash.replace(/([?&])id=[^&]*&?/, '$1').replace(/[?&]$/, ''));
      setTimeout(() => detail(q.id), 0);
    }
    el.onclick = (e) => {
      if (e.target.closest('[data-act=buka]')) return buka($('#bukaTgl', el).value);
      const it = e.target.closest('[data-id]'); if (it) return detail(it.dataset.id);
      const m = e.target.closest('[data-m]'); if (m && m.dataset.m) return go({ bulan: m.dataset.m });
      if (e.target.closest('[data-act=clear]')) return go({ bulan: ym });
      if (e.target.closest('[data-act=cetak]')) return Pdf.harian(cari);   // 3.9.0
    };
    el.onchange = async (e) => {
      if (e.target.id === 'bukaTgl') { const s = $('#bukaInfo', el); if (s) s.innerHTML = await bukaInfo(e.target.value); return; }
      const k = e.target.dataset.f;
      if (k === 'tgl') return go(e.target.value ? { tgl: e.target.value } : { bulan: ym });
      if (k === 'bulan') return go({ bulan: e.target.value });
      if (k === 'p') { const p = new URLSearchParams({ ...(cari ? { tgl: cari } : { bulan: ym }), ...(e.target.value.trim() ? { p: e.target.value.trim() } : {}) }); location.hash = '#/laporan?' + p.toString(); }
    };
  }

  // ================================================================ DETAIL
  /** 3.17: tandai laporan yang sedang / terakhir dibuka di daftar. */
  let dibuka = '';
  function tandai() { document.querySelectorAll('#lapList [data-id], #view .item[data-id]').forEach((x) => x.classList.toggle('sel', x.dataset.id === dibuka)); }
  // 3.17: di laptop, klik di luar panel rincian menutupnya (klik laporan lain langsung mengganti isinya)
  document.addEventListener('mousedown', (e) => {
    if (!document.body.classList.contains('lap-open')) return;
    const sh = document.getElementById('sheet'); if (!sh || sh.contains(e.target)) return;
    if (e.target.closest('[data-id], #pilSh, .toast, .topbar, header')) return;
    closeSheet();
  });

  async function detail(id) {
    const t = cache || await DB.tables(T);
    dibuka = id; tandai();
    const l = t.laporan.find((x) => x.IDLaporan === id); if (!l) return toast('Laporan tidak ditemukan', 'bad');
    const tims = t.tim.filter((x) => x.IDLaporan === id);
    const bat = Data.groupBy(t.batchDiambil, (x) => x.IDBlok), tie = Data.groupBy(t.tierDiambil, (x) => x.IDBlok);
    const simp = Data.groupBy(t.simpananPakai || [], (x) => x.IDBlok);
    const prod = {}; (t.produksi || []).forEach((p) => { prod[p.IDBatch] = p; });
    const tgl = d10(l.Tanggal);
    const tmap = tutupMap(t);
    const cat = (t.catatan || []).filter((c) => d10(c.Tanggal) === tgl);
    let B = 0, H = 0, EX = 0;

    const timArr = tims.map((tm) => {
      const hadir = t.kehadiran.filter((x) => x.IDTim === tm.IDTim);
      const bloks = t.blok.filter((x) => x.IDTim === tm.IDTim).sort((a, b) => toNum(a.Urutan) - toNum(b.Urutan));
      const lain = (t.lain || []).filter((x) => x.IDTim === tm.IDTim);
      const bagL = Data.bagianTim(hadir, bloks);   // 3.13.1: bagian tanpa anggota tetap tampil dengan jamnya
      const bagian = bagL.map((x) => String(x.Bagian));
      const blokRow = (b) => {
        const bb = toNum(b.QttBahan), hh = toNum(b.QttHasil), sp = toNum(b.SisaSimpan); B += bb - sp; H += hh;
        const ex = bb > 0 && hh > bb + 0.001 ? hh - bb : 0, tt = tmap[b.IDBlok] || 0; EX += ex - tt;   // 3.13.1 / 3.15
        const bs = bat.get(b.IDBlok) || [], ts = tie.get(b.IDBlok) || [], ss = simp.get(b.IDBlok) || [];
        // 3.17: tampilan ringkas — plat sekali (di judul bila satu truk), tier/batch dalam kotak kecil
        const plats = [...new Set(ts.map((x) => String(x.Plat || '').trim()))];
        const chip = (a, b2) => `<span class="tchip"><i>${a}</i>${b2}</span>`;
        const tierHtml = !ts.length ? '' : plats.length <= 1 ? `<div class="tchips">${ts.map((x) => chip(esc(x.KodeTier), fmt.num(x.Berat))).join('')}</div>`
          : plats.map((pl) => `<div class="tchips"><span class="tplat">${esc(pl || '-')}</span>${ts.filter((x) => String(x.Plat || '').trim() === pl).map((x) => chip(esc(x.KodeTier), fmt.num(x.Berat))).join('')}</div>`).join('');
        return `<div class="lap-blok">
          <div class="lap-blok-h"><b>${esc(prodKey(b.Produk))}</b>${plats.length === 1 && plats[0] ? ` <b class="muted">(${esc(plats[0])})</b>` : ''}${b.ProdukHasil && prodKey(b.ProdukHasil) !== prodKey(b.Produk) ? ` → <b>${esc(prodKey(b.ProdukHasil))}</b>` : ''}
            <span class="small muted">${esc(b.Jenis || '')}${b.KgSak ? ' · ' + esc(b.KgSak) + ' kg/sak' : ''}${b.PesananKhusus ? ' · ' + esc(b.PesananKhusus) : ''}</span></div>
          <div class="lap-nums"><span>Bahan <b>${fmt.num(bb)}</b></span><span>Hasil <b>${fmt.num(hh)}</b></span>${ex ? `<span class="badge warn">Excess ${fmt.num(ex)}${Data.pakaiSaldo() && String(b.Jenis || '').toLowerCase() === 'bahan baku' ? ' → saldo' : ''}</span><span>Losses <b>0</b></span>` : tt ? `<span>Losses <s class="muted">${fmt.num(bb - hh - sp)}</s> <b>${fmt.num(bb - hh - sp - tt)}</b> (${fmt.pct(bb - sp > 0 ? (bb - hh - sp - tt) / (bb - sp) : 0, 3)})</span><span class="badge ok">ditutup saldo excess ${fmt.num(tt)}</span>` : `<span>Losses <b>${fmt.num(bb - hh - sp)}</b> (${fmt.pct(bb - sp > 0 ? (bb - hh - sp) / (bb - sp) : 0, 3)})</span>`}
            ${toNum(b.SisaSimpan) ? `<span>Disimpan <b>${fmt.num(b.SisaSimpan)}</b></span>` : ''}</div>
          ${ex && b.KetExcess ? `<div class="small"><b>Keterangan excess:</b> ${esc(b.KetExcess)}</div>` : ''}
          ${bs.length ? `<div class="tchips">${bs.map((x) => { const p = prod[x.IDBatch];
            const lbl = p ? `${fmt.date(p.Tanggal)} ${esc(Data.fixSL(p['Shift/Line']))}` : `${fmt.date(x.Tanggal)} ${esc(x.Line || '')}`;
            const ubah = stkUbah(p);   // 3.26: stiker batch diubah di lapangan
            return chip(lbl, `${fmt.num(x.QttDiambil)}${(ubah ? ubah.baru : x.Kategori) ? ' · ' + esc(ubah ? ubah.baru : x.Kategori) : ''}${ubah ? ' <span class="badge warn">diubah</span>' : ''}${String(x.Hitung).toUpperCase() === 'TIDAK' ? ' · arsip' : ''}`); }).join('')}</div>
            ${bs.map((x) => { const p = prod[x.IDBatch], u = stkUbah(p); if (!u) return '';
              return `<div class="small" style="background:#FFF6E6;border-radius:10px;padding:6px 10px;margin:4px 0"><b>Stiker diubah</b> · ${fmt.date(p.Tanggal)} ${esc(Data.fixSL(p['Shift/Line']))} · ${fmt.num(x.QttDiambil)} kg: <b>${esc(u.lama)} → ${esc(u.baru)}</b><br>Ket: ${esc(u.ket)}${u.oleh ? ' · ' + esc(u.oleh) : ''}</div>`; }).join('')}` : ''}
          ${tierHtml}
          ${ss.length ? `<div class="small"><b>Simpanan dipakai:</b> ${ss.map((x) => `<span class="tag">${fmt.date(x.AsalTanggal)} · ${fmt.num(x.Qtt)}</span>`).join(' ')}</div>` : ''}
        </div>`;
      };
      const perBag = bagian.length > 1;
      // 3.7.0: divisi, target, lembur
      const dv = Data.divisiOf(tm, l), ton = Data.targetTon(tm);
      const bagObj = bagL.filter((g) => g.orang.length).map((g) => ({ JamMulai: g.JamMulai, JamSelesai: g.JamSelesai, IstirahatLembur: g.IstirahatLembur, orang: g.orang }));
      const kgOrang = ton >= 4 ? Data.targetFor(tgl) : ton * 1000;
      const tx = Data.timTarget(kgOrang, ton < 4 ? bagObj.map((g) => ({ ...g, orang: g.orang.map((o) => ({ ...o, Tipe: '' })) })) : bagObj);
      const lemburJam = (h) => { const j = toNum(h.JamLembur) || Data.jamLembur(h); return j ? ` · lembur ${fmt.num(j)} jam` : ''; };
      const tgtLine = String(tm.PekerjaanTim || '').trim() ? `<div class="small"><b>Pekerjaan lain:</b> ${esc(tm.PekerjaanTim)} · tidak masuk target &amp; KPI</div>` : dv !== Data.UTAMA ? `<div class="small"><span class="badge">${esc(dv)}</span> divisi lain · tidak masuk KPI &amp; target</div>`
        : `<div class="small">Target ${fmt.num(ton)} t/orang${tx.orang ? ` · ${fmt.kg(tx.kg)}${tx.lembur ? ` (lembur ${fmt.num(tx.lembur)} orang·jam)` : ''}` : ''}${ton < 4 || String(tm.Skema || '').toLowerCase() === 'training' ? ' · <span class="muted">tidak masuk KPI produktivitas</span>' : ''}${tm.AlasanSkema ? ` · <span class="muted">${esc(tm.AlasanSkema)}</span>` : ''}</div>`;
      return `<div class="lap-tim">
        <div class="lap-tim-h"><b>Tim ${esc(tm.NamaTim || '-')}</b><span class="small muted">${dv === Data.UTAMA ? esc(tm.Skema || '') : ''}${tm.Forklift ? ' · forklift ' + esc(tm.Forklift) : ''}${toNum(tm.InnerJumlah) ? ' · inner ' + fmt.num(tm.InnerJumlah) : ''}${toNum(tm.SakPolosJumlah) ? ' · sak polos ' + fmt.num(tm.SakPolosJumlah) : ''}</span></div>
        ${tgtLine}
        ${(perBag ? bagL : [bagL[0] || { orang: hadir, blok: bloks }]).map((g) => {
          const hh = perBag ? g.orang : hadir;
          const bk = perBag ? g.blok : bloks;
          const jm = g.JamMulai ? `${esc(g.JamMulai)}–${esc(g.JamSelesai)}${lemburJam({ ...g, JamLembur: g.JamLembur })}` : '';
          const plg = hh.filter((x) => Data.pulangAwal(g, x));   // 3.13.1
          return `${perBag ? `<div class="small muted" style="margin-top:6px">Bagian ${esc(String(g.Bagian))}${jm ? ` · ${jm}` : ''}</div>` : ''}
            <div class="small" style="margin:4px 0">${icon('users')} ${hh.length ? hh.map((x) => `${esc(x.Nama)}${String(x.Pekerjaan || '').trim() ? ` <span class="muted">(pekerjaan lain: ${esc(x.Pekerjaan)}${x.Alasan ? ', ' + esc(x.Alasan) : ''})</span>` : x.Tipe && x.Tipe !== 'Borongan' ? ` <span class="muted">(${esc(x.Tipe)})</span>` : ''}`).join(', ') : `<span class="muted">${dv === Data.UTAMA ? 'tidak ada data personel' : 'tanpa nama anggota'}</span>`}
            ${!perBag && jm ? `<span class="muted"> · ${jm}</span>` : ''}</div>
            ${plg.length ? `<div class="small" style="margin:-2px 0 4px">${plg.map((x) => `<span class="tag">${esc(x.Nama)} pulang ${esc(String(x.JamPulang).slice(0, 5))}${x.AlasanPulang ? ' · ' + esc(x.AlasanPulang) : ''}</span>`).join(' ')}</div>` : ''}
            ${bk.map(blokRow).join('')}`;
        }).join('')}
        ${lain.length ? `<div class="small"><b>Pekerjaan lain:</b> ${lain.map((x) => `${esc(x.Nama)} · ${esc(x.Pekerjaan)}`).join('; ')}</div>` : ''}
      </div>`;
    });
    // 3.3.0: satu tim per halaman
    const timHtml = timArr.map((h, i) => `<div class="lap-page" data-pg="${i}" ${i ? 'hidden' : ''}>${h}</div>`).join('');
    const tabs = tims.length > 1 ? `<div class="tim-tabs">${tims.map((tm, i) => `<button type="button" class="${i ? '' : 'on'}" data-pgb="${i}"><b>Tim ${esc(tm.NamaTim || i + 1)}</b></button>`).join('')}</div>` : '';
    const me = (typeof App !== 'undefined' && App.ctx.user) || {};
    const final = String(l.Rekap).toLowerCase() === 'direkap', balik = l.Status === 'Dikembalikan';
    const lama = !!String(l.SumberLama || '').trim();   // laporan hasil pindahan data lama tidak diedit di sini
    const bisaSetuju = me.peran === 'MASTER' && l.Status !== 'Draft' && !final && !balik;
    const bisaEdit = !lama && (me.peran === 'MASTER' || (!final && me.nama && me.nama === l.Foreman));

    openSheet(`<h3>Laporan ${fmt.date(tgl)}</h3>
      <p class="small muted">${esc(l.Foreman || '-')}${l.Divisi ? ' · ' + esc(l.Divisi) : ''} · ${esc(l.IDLaporan)} ${Views.statusBadge(l)}</p>
      ${langkah(l)}
      ${tabs}<div class="lap-wrap">${timHtml || emptyState('clipboard', 'Tidak ada rincian tim', '')}</div>
      ${tims.length > 1 ? `<div class="tim-nav"><button class="btn sm" data-pgn="-1">← Sebelumnya</button><span class="small muted" id="pgInfo">Tim 1 dari ${tims.length}</span><button class="btn sm" data-pgn="1">Berikutnya →</button></div>` : ''}
      <div class="lap-total"><span>Total bahan <b>${fmt.num(B)}</b></span><span>Hasil <b>${fmt.num(H)}</b></span><span>Losses <b>${fmt.num(B - H + EX)}</b> · ${fmt.pct(B ? (B - H + EX) / B : 0, 3)}</span>${EX > 0.001 ? `<span>Excess / saldo <b>${fmt.num(EX)}</b></span>` : ''}</div>
      ${cat.length || me.peran === 'MASTER' ? `<h4 style="margin:14px 0 6px;display:flex;justify-content:space-between;align-items:center">Catatan per divisi ${fmt.date(tgl)}${me.peran === 'MASTER' ? ` <a class="btn sm" href="#/input/catatan?tgl=${esc(tgl)}" data-a="catat">+ Catatan</a>` : ''}</h4>
        ${cat.map((c) => `<div class="small"><span class="badge">${esc(c.Kategori || '-')}</span> ${esc(c.Isi)} <span class="muted">· ${esc(c.Oleh || '')}</span></div>`).join('') || '<p class="small muted" style="margin:0">Belum ada catatan. Catatan tercetak di PDF di bawah divisinya.</p>'}` : ''}
      ${l.DirekapOleh ? `<p class="small muted" style="margin-top:10px">Disetujui ${esc(l.DirekapOleh)}${l.DirekapWaktu ? ' · ' + esc(l.DirekapWaktu) : ''}</p>` : ''}
      ${balik && l.CatatanMaster ? `<div class="card" style="border:1px solid var(--bad);margin-top:12px"><b>Dikembalikan Master:</b> ${esc(l.CatatanMaster)}</div>` : ''}
      ${bisaSetuju ? `<div class="row2" style="margin-top:14px"><button class="btn" data-a="kembali">${icon('refresh')} Kembalikan</button><button class="btn primary" data-a="setuju">${icon('check')} Final</button></div>` : ''}
      ${bisaEdit ? `<button class="btn block" style="margin-top:10px" data-a="edit">${icon('note')} ${me.peran === 'MASTER' ? (final ? 'Edit laporan Final (dengan keterangan)' : 'Edit laporan') : 'Perbaiki laporan'}</button>` : ''}
      ${me.peran === 'MASTER' && final ? `<button class="btn block" style="margin-top:10px" data-a="cetak">${icon('note')} Cetak PDF laporan ini</button>` : ''}
      <button class="btn block" style="margin-top:10px" data-a="close">Tutup</button>`, (sh) => {
      sh.classList.add('lapside'); document.body.classList.add('lap-open');   // 3.16: di laptop rincian di samping daftar
      sh.querySelector('[data-a=close]').onclick = closeSheet; const ct = sh.querySelector('[data-a=catat]'); if (ct) ct.onclick = () => closeSheet();
      let pg = 0;
      const show = (i) => { pg = Math.max(0, Math.min(tims.length - 1, i));
        sh.querySelectorAll('[data-pg]').forEach((x) => { x.hidden = +x.dataset.pg !== pg; });
        sh.querySelectorAll('[data-pgb]').forEach((x) => x.classList.toggle('on', +x.dataset.pgb === pg));
        const inf = sh.querySelector('#pgInfo'); if (inf) inf.textContent = `Tim ${pg + 1} dari ${tims.length}`; };
      sh.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-pgb]'); if (b) return show(+b.dataset.pgb);
        const n = e.target.closest('[data-pgn]'); if (n) return show(pg + +n.dataset.pgn);
        if (e.target.closest('[data-a=edit]')) return bukaEdit(l);
        if (e.target.closest('[data-a=cetak]')) { closeSheet(); return Pdf.laporan(l.IDLaporan); }   // 3.17: satu PDF per laporan
        if (e.target.closest('[data-a=kembali]')) return kembalikan(l);
        if (e.target.closest('[data-a=setuju]')) {
          const bt = e.target.closest('[data-a=setuju]'); if (bt.disabled) return;
          const anim = tombolBeres(bt, 'Final');   // 3.29: terkunci seketika, tidak bisa Final dua kali
          await Sync.enqueue('setujui_laporan', { ids: [l.IDLaporan] }, `Final laporan ${fmt.date(tgl)}`); await anim;
          closeSheet(); sukses('Laporan Final'); App.refreshView();   // 3.27
        }
      });
    });
  }

  /** 3.29: langkah laporan Draft → Terkirim → Final. Dikembalikan = kembali ke Draft dengan tanda. */
  /** 3.13.1: waktu "yyyy-MM-dd HH:mm(:ss)" atau teks tanggal lain → milidetik (0 bila kosong). */
  const msWaktu = (v) => { const m = String(v || '').match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/); if (m) return new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime(); const d = Date.parse(v); return isNaN(d) ? 0 : d; };
  /** 3.13.1: keadaan cetak PDF: 'belum' (belum Final) · 'siap' (Final, belum dicetak) · 'ok' (sudah) · 'ulang' (diedit setelah dicetak). */
  function pdfState(l) {
    if (String(l.Rekap).toLowerCase() !== 'direkap') return 'belum';
    const c = msWaktu(l.Dicetak); if (!c) return 'siap';
    return msWaktu(l.Diubah) > c + 1000 ? 'ulang' : 'ok';
  }
  function langkah(l) {
    if (String(l.SumberLama || '').trim()) return '';
    const final = String(l.Rekap).toLowerCase() === 'direkap', balik = l.Status === 'Dikembalikan';
    const k = final ? 3 : balik || l.Status === 'Draft' ? 0 : 1;
    const ps = pdfState(l);
    const ck = '<svg viewBox="0 0 24 24"><path d="M5 13l4 4L19 7"/></svg>';
    const jamCetak = l.Dicetak ? String(l.Dicetak).replace(/^'/, '').slice(11, 16) : '';
    const pdfLbl = ps === 'ok' ? `PDF${jamCetak ? ' ' + jamCetak : ''}` : ps === 'ulang' ? 'Cetak ulang' : ps === 'siap' ? 'Belum dicetak' : 'PDF';
    const pdfCls = ps === 'ok' ? 'done' : ps === 'ulang' ? 'kini ulang' : ps === 'siap' ? 'kini' : '';
    const aria = balik ? 'dikembalikan' : ['Draft', 'Terkirim', 'Final', 'Final'][k] + (ps === 'ok' ? ', PDF sudah dicetak' : ps === 'ulang' ? ', perlu cetak ulang' : ps === 'siap' ? ', PDF belum dicetak' : '');
    return `<div class="langkah lk4${balik ? ' balik' : ''}" role="img" aria-label="Status laporan: ${aria}">${['Draft', 'Terkirim', 'Final'].map((t, i) =>
      `<div class="lk ${i < k ? 'done' : i === k && k < 3 ? 'kini' : ''}" style="--i:${i}"><div class="bul">${i < k ? ck : i + 1}</div>${i === 0 && balik ? 'Dikembalikan' : t}</div>`).join('')}<div class="lk ${pdfCls}" style="--i:3"><div class="bul">${ps === 'ok' ? ck : ps === 'ulang' ? '↻' : 4}</div>${pdfLbl}</div></div>`;
  }

  // ================================================================ EDIT (3.3.0, khusus Master)
  /** Susun ulang isi laporan terkirim ke bentuk form, lalu buka form dalam mode edit. */
  async function bukaEdit(l) {
    const t = await DB.tables(['tim', 'kehadiran', 'blok', 'batchDiambil', 'tierDiambil', 'karungMutasi', 'sortir', 'simpananPakai']);
    const id = l.IDLaporan;
    const jam = (v) => { const m = String(v || '').match(/(\d{1,2}):(\d{2})/); return m ? m[1].padStart(2, '0') + ':' + m[2] : ''; };
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const pakai = {}; t.karungMutasi.forEach((m) => { if (m.IDLaporan === id && m.Jenis === 'PAKAI' && m.IDBlok) pakai[m.IDBlok] = m.IDKerja; });
    const rusak = {}; t.karungMutasi.forEach((m) => { if (m.IDLaporan === id && m.Jenis === 'RUSAK') rusak[m.IDKerja] = (toNum(rusak[m.IDKerja]) + toNum(m.Lembar)) || ''; });
    const sortirIn = {}, sortirFG = []; t.sortir.forEach((x) => { if (x.IDLaporan !== id) return;   // 3.23: sortir sak FG per produk
      if (x.Jenis === 'SAK_FG_SABLON') sortirFG.push({ Prod: x.Produk || '', Lembar: String(toNum(x.Lembar)) }); else sortirIn[x.Jenis] = toNum(sortirIn[x.Jenis]) + toNum(x.Lembar); });
    if (!sortirFG.length) sortirFG.push({ Prod: '', Lembar: '' });
    const tims = t.tim.filter((x) => x.IDLaporan === id);
    if (!tims.length) return toast('Rincian laporan belum termuat. Muat ulang data lalu coba lagi.', 'bad');
    const st = { Tanggal: d10(l.Tanggal), Status: l.Status === 'Draft' ? 'Draft' : 'Final', Divisi: l.Divisi || '',
      _editId: id, _foreman: l.Foreman || '', _alasan: '', rusak, sortirIn, sortirFG,
      _final: String(l.Rekap).toLowerCase() === 'direkap', _catatan: l.Status === 'Dikembalikan' ? (l.CatatanMaster || '') : '',
      tim: tims.map((tm) => {
        const had = t.kehadiran.filter((x) => x.IDTim === tm.IDTim);
        const bl = t.blok.filter((x) => x.IDTim === tm.IDTim).sort((a, b) => toNum(a.Urutan) - toNum(b.Urutan));
        const bag = Data.bagianTim(had, bl);   // 3.13.1: jam bagian tanpa anggota dari Blok
        return { NamaTim: str(tm.NamaTim), Divisi: str(tm.Divisi), PekerjaanTim: str(tm.PekerjaanTim), Mode: str(tm.PekerjaanTim) ? 'lain' : '', Skema: str(tm.Skema), Target: str(tm.Target), Inner: str(tm.Inner), InnerJumlah: str(tm.InnerJumlah), Forklift: str(tm.Forklift),
          AlasanSkema: str(tm.AlasanSkema), SakPolos: str(tm.SakPolos), SakPolosJumlah: str(tm.SakPolosJumlah),
          bagian: bag.map((gb, j) => { const h = gb.orang, bid = gb.IDBagian;
            return { Bagian: gb.Bagian || j + 1, JamMulai: jam(gb.JamMulai), JamSelesai: jam(gb.JamSelesai), IstirahatLembur: str(gb.IstirahatLembur),
              orang: h.map((o) => ({ Nama: str(o.Nama), Tipe: str(o.Tipe) || 'Borongan', Skema: str(o.Skema), Pekerjaan: str(o.Pekerjaan), Alasan: str(o.Alasan),
                ...(jam(o.JamPulang) ? { JamPulang: jam(o.JamPulang), AlasanPulang: str(o.AlasanPulang) } : {}) })),
              blok: bl.filter((b) => b.IDBagian === bid).map((b) => ({ Produk: str(b.Produk), QttBahan: str(b.QttBahan), QttHasil: str(b.QttHasil), Jenis: str(b.Jenis) || 'Produk jadi',
                KgSak: str(b.KgSak), PesananKhusus: str(b.PesananKhusus), HasilKotor: str(b.HasilKotor), SisaSimpan: str(b.SisaSimpan), ProdukHasil: str(b.ProdukHasil), KetExcess: str(b.KetExcess),
                IDKerja: pakai[b.IDBlok] || '', _kerjaManual: true,
                simpananPakai: t.simpananPakai.filter((x) => x.IDBlok === b.IDBlok).map((x) => ({ IDBlokAsal: x.IDBlokAsal, Qtt: toNum(x.Qtt), AsalTanggal: d10(x.AsalTanggal), AsalTim: str(x.AsalTim), Bahan: str(x.Bahan) })),
                batchDiambil: t.batchDiambil.filter((x) => x.IDBlok === b.IDBlok && String(x.Hitung).toUpperCase() !== 'TIDAK').map((x) => ({ IDBatch: x.IDBatch, Tanggal: d10(x.Tanggal), Line: str(x.Line),
                  Produk: str(x.Produk), QttDiambil: toNum(x.QttDiambil), SisaA: x.SisaA, Status: str(x.Status), Kategori: str(x.Kategori),
                  _auto: /^CRH/i.test(str(x.Line)) && !str(x.Kategori) })),   // 3.7.2: curah dihitung ulang otomatis saat edit
                tierDiambil: t.tierDiambil.filter((x) => x.IDBlok === b.IDBlok).map((x) => ({ IDKedatangan: x.IDKedatangan, KodeTier: str(x.KodeTier), Urutan: x.Urutan, Bahan: str(x.Bahan),
                  Plat: str(x.Plat), TglDatang: d10(x.TglDatang), Berat: toNum(x.Berat) })) })) };
          }) };
      }) };
    st.tim.forEach((tm) => { if (!tm.bagian.length) tm.bagian.push({ Bagian: 1, JamMulai: '', JamSelesai: '', orang: [], blok: [] }); });
    st.tim.forEach((tm) => tm.bagian.forEach((g) => { if (!g.blok.length && !tm.PekerjaanTim) g.blok.push({ Produk: '', QttBahan: '', QttHasil: '', Jenis: 'Produk jadi', KgSak: '', PesananKhusus: '' }); }));
    await DB.kv('draft_edit_laporan', st);
    closeSheet(); location.hash = '#/input/laporan?edit=1';
  }

  /** 3.5.0: Master mengembalikan laporan ke penulis dengan catatan. */
  function kembalikan(l) {
    openSheet(`<h3>Kembalikan ke penulis</h3><p class="small muted">${esc(l.Foreman || '-')} · ${fmt.date(d10(l.Tanggal))} · ${esc(l.IDLaporan)}. Penulis memperbaiki lalu mengirim ulang.</p>
      <div class="field"><label>Apa yang harus diperbaiki? <span class="muted">(opsional)</span></label><textarea class="input" id="kc" rows="3" placeholder="mis. Tim B batch belum dipilih, hasil INABOR10 BGA salah"></textarea></div>
      <button class="btn primary block" id="ks">Kembalikan</button>`, (sh) => {
      $('#ks', sh).onclick = async () => { const c = $('#kc', sh).value.trim();
        await Sync.enqueue('laporan_kembalikan', { IDLaporan: l.IDLaporan, Catatan: c }, `Kembalikan laporan ${fmt.date(d10(l.Tanggal))} · ${l.Foreman || ''}`);
        closeSheet(); toast('Laporan dikembalikan ke penulis', 'ok'); App.refreshView(); };
    });
  }

  return { page, detail };
})();
