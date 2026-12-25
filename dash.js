/* ============================================================
   FILE: dash.js — Halaman Dashboard (filter) & Stok
   ------------------------------------------------------------
   Pencapaian vs target hanya tampil untuk MASTER (bagian dari KPI).
   ============================================================ */
const Dash = (() => {
  const TABLES = ['laporan', 'tim', 'blok', 'kehadiran', 'kedatangan', 'tier', 'tierDiambil', 'batchDiambil', 'rebaggingLog', 'produksi', 'simpananPakai', 'simpananHapus', 'pembersihan', 'riwayatQc', 'targetLama', 'roster'];
  const isDel = (r) => Data.isDel(r);

  // ---------------------------------------------------------------- periode
  function iso(d) { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); }
  function preset(key) {
    const now = new Date(), y = now.getFullYear(), m = now.getMonth();
    switch (key) {
      case 'hari': return [todayISO(), todayISO()];
      case '7h': return [iso(new Date(now - 6 * 864e5)), todayISO()];
      case 'bulan': return [iso(new Date(y, m, 1)), todayISO()];
      case 'bulanLalu': return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))];
      case 'tahun': return [iso(new Date(y, 0, 1)), todayISO()];
      case 'semua': return ['2000-01-01', todayISO()];
      default: return null;
    }
  }
  const PRESETS = [['hari', 'Hari ini'], ['7h', '7 hari'], ['bulan', 'Bulan ini'], ['bulanLalu', 'Bulan lalu'], ['tahun', 'Tahun ini'], ['semua', 'Semua']];
  const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

  const BULANP = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  /** 3.28: periode pembanding untuk ▲▼. Hasil [dari, sampai, label] atau null. */
  function sebelum(f) {
    if (f.preset === 'semua') return null;
    const d0 = new Date(f.dari + 'T00:00'), d1 = new Date(f.sampai + 'T00:00'), y = d0.getFullYear(), m = d0.getMonth();
    const akhirBulan = (yy, mm) => new Date(yy, mm + 1, 0).getDate();
    const sebulanPenuh = d0.getDate() === 1 && d1.getDate() === akhirBulan(d1.getFullYear(), d1.getMonth()) && d0.getMonth() === d1.getMonth() && y === d1.getFullYear();
    if (f.preset === 'bulan') { const ak = Math.min(d1.getDate(), akhirBulan(y, m - 1)); return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m - 1, ak)), `1–${ak} ${BULANP[(m + 11) % 12]}`]; }
    if (f.preset === 'bulanLalu' || sebulanPenuh) return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0)), BULANP[(m + 11) % 12]];
    if (f.preset === 'tahun') return [iso(new Date(y - 1, 0, 1)), iso(new Date(y - 1, d1.getMonth(), d1.getDate())), `periode sama ${y - 1}`];
    const n = Math.round((d1 - d0) / 864e5) + 1;
    return [iso(new Date(d0.getTime() - n * 864e5)), iso(new Date(d0.getTime() - 864e5)), n === 1 ? 'kemarin' : `${n} hari sebelumnya`];
  }
  /** 3.28: ▲▼ dibanding periode lalu. jenis 'rel' = persen perubahan, 'poin' = selisih persen. naikBaik: true/false/null (netral). */
  function banding(a, b, jenis, naikBaik, label, dp = 1) {
    if (b == null || (!b && jenis === 'rel')) return '';   // 3.13.1: tidak menulis "belum ada data …"
    const sel = jenis === 'poin' ? (a - b) * 100 : (a - b) / b * 100, naik = sel >= 0, kecil = Math.abs(sel) < (jenis === 'poin' ? 0.005 : 0.5);
    const cls = naikBaik == null || kecil ? 'netral' : naik === naikBaik ? 'baik' : 'buruk';
    const tx = jenis === 'poin' ? `${fmt.num(Math.abs(sel), dp)} poin` : `${fmt.num(Math.abs(sel), 0)}%`;
    return `<div class="cmp ${cls}">${kecil ? '=' : naik ? '▲' : '▼'} ${kecil ? 'sama dengan' : tx + ' dari'} ${esc(label)}</div>`;
  }
  /** 3.28: grafik mini (laptop). */
  function spark(v) {
    v = v.filter((x) => Number.isFinite(x)).slice(-24); if (v.length < 2) return '';
    const mn = Math.min(...v), mx = Math.max(...v);
    return `<svg class="spark" viewBox="0 0 100 28" preserveAspectRatio="none"><path d="${v.map((y, i) => `${i ? 'L' : 'M'}${(i / (v.length - 1) * 100).toFixed(1)},${(25 - (mx > mn ? (y - mn) / (mx - mn) : 0.5) * 22).toFixed(1)}`).join('')}"/></svg>`;
  }
  // ================================================================ 3.13.1
  const LAPTOP = () => matchMedia('(min-width: 1024px)').matches;
  const akhirBln = (y, m) => iso(new Date(y, m + 1, 0));
  /** 3.13.1: tombol ‹ › menggeser periode. Bulan penuh → bulan, tahun → tahun, lainnya → sepanjang periode. null = tidak bisa. */
  function geser(f, arah) {
    const T = todayISO(), D = (s) => new Date(s + 'T00:00');
    let a = f.dari, b = f.sampai; const d0 = D(a), d1 = D(b);
    const satuTahun = a.slice(5) === '01-01' && a.slice(0, 4) === b.slice(0, 4) && (b.slice(5) === '12-31' || b === T);
    const blnPenuh = d0.getDate() === 1 && (b === akhirBln(d1.getFullYear(), d1.getMonth()) || b === T);
    if (f.preset === 'tahun' || satuTahun) { const y = +a.slice(0, 4) + arah; a = `${y}-01-01`; b = `${y}-12-31`; }
    else if (blnPenuh) { const n = (d1.getFullYear() - d0.getFullYear()) * 12 + d1.getMonth() - d0.getMonth() + 1, na = new Date(d0.getFullYear(), d0.getMonth() + n * arah, 1); a = iso(na); b = akhirBln(na.getFullYear(), na.getMonth() + n - 1); }
    else { const n = Math.round((d1 - d0) / 864e5) + 1; a = iso(new Date(d0.getTime() + n * arah * 864e5)); b = iso(new Date(d1.getTime() + n * arah * 864e5)); }
    if (a > T) return null;
    if (b > T) b = T;
    for (const k of ['hari', '7h', 'bulan', 'bulanLalu', 'tahun']) { const p = preset(k); if (p[0] === a && p[1] === b) return { preset: k, naik: '' }; }
    return { preset: 'custom', dari: a, sampai: b, naik: '' };
  }
  /** 3.13.1: nama periode yang mudah dibaca: "Desember 2026", "2026", "1–25 Des 2026". */
  function labelP(a, b) {
    const A = new Date(a + 'T00:00'), B = new Date(b + 'T00:00'), T = todayISO();
    if (a === b) return fmt.date(a);
    if (a.slice(5) === '01-01' && a.slice(0, 4) === b.slice(0, 4) && (b.slice(5) === '12-31' || b === T)) return a.slice(0, 4) + (b === T && b.slice(5) !== '12-31' ? ' (sampai hari ini)' : '');
    if (A.getDate() === 1 && A.getMonth() === B.getMonth() && A.getFullYear() === B.getFullYear() && (b === akhirBln(B.getFullYear(), B.getMonth()) || b === T)) return `${BULANP[A.getMonth()]} ${A.getFullYear()}`;
    return `${fmt.date(a)} – ${fmt.date(b)}`;
  }
  /** 3.13.1: periode B untuk "Bandingkan periode". Periode yang belum selesai dibandingkan dengan jumlah hari yang sama. */
  function rentangB(f) {
    if (f.bJenis === 'tahunlalu') {
      const m = (s) => { const d = new Date(s + 'T00:00'); d.setFullYear(d.getFullYear() - 1); return iso(d); };
      return [m(f.dari), m(f.sampai), 'tanggal sama ' + (+f.dari.slice(0, 4) - 1)];
    }
    return sebelum(f);
  }
  const WARNA_NAMA = () => (document.documentElement.dataset.theme === 'dark' ? ['#F39A1E', '#3FD0A4', '#b9a4ff'] : ['#0B5A4A', '#F39A1E', '#5b45b0']);
  const WARNA_DIV = ['var(--chart-1)', '#F39A1E', '#5b8def', '#b07cc6', '#9aa5b1', '#d6705a'];
  let NONAKTIF = new Set(), curT = null, curAll = null, tahunW = null;
  const tagAng = (a) => `${NONAKTIF.has(a.nama.toLowerCase()) ? '<span class="tg ta">tidak aktif</span>' : ''}${a.hari && a.hari < 5 ? '<span class="tg ds">data sedikit</span>' : ''}`;
  /** 3.13.1: angka untuk 1–3 anggota terpilih: hasil & bahan sesuai porsi orang di timnya, target 4 t × hari kerja (sesuai jam). */
  function statAng(rows, ang, nama) {
    const bahanTim = new Map();
    rows.forEach((r) => { if (r.src !== 'laporan' || !r.kpi || r.bb) return; const k = r.IDLaporan + '|' + r.NamaTim; bahanTim.set(k, (bahanTim.get(k) || 0) + r.bahan); });
    const pilih = nama.map((n) => ang.find((a) => a.nama.toLowerCase() === n.toLowerCase()) || null);
    let h = 0, b = 0, tg = 0;
    pilih.forEach((a) => { if (a) a.per.forEach((p) => { h += p.kg; b += p.hasilTim ? p.kg / p.hasilTim * (bahanTim.get(p.IDLaporan + '|' + p.tim) || 0) : 0; tg += Data.TARGET_KG_PER_ORANG * p.f; }); });
    return { h, b, tg, pilih, capai: tg ? h / tg : null };
  }
  /** 3.13.1 (laptop): gambar kecil di kartu. */
  function cincin(list, uk = 54, tb = 9) {
    const tot = list.reduce((s, x) => s + x[1], 0) || 1, r = (uk - tb) / 2, c = uk / 2; let ofs = 0;
    const seg = list.map(([, v], i) => { const p = v / tot * 100, s = `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${WARNA_DIV[i % WARNA_DIV.length]}" stroke-width="${tb}" pathLength="100" stroke-dasharray="${Math.max(p - 0.8, 0.1)} ${100 - p + 0.8}" stroke-dashoffset="${-ofs}" transform="rotate(-90 ${c} ${c})"/>`; ofs += p; return s; }).join('');
    return `<svg class="cincin" viewBox="0 0 ${uk} ${uk}" aria-hidden="true"><circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="var(--line)" stroke-width="${tb}"/>${seg}</svg>`;
  }
  function gaugeBatas(v, batas) {
    const maks = batas * 2, p = Math.max(0, Math.min(100, v / maks * 100)), cls = v > batas + 1e-12 ? 'bad' : 'ok';
    const ang = Math.PI * 0.5, x1 = 100 + 64 * Math.cos(ang), y1 = 100 - 64 * Math.sin(ang), x2 = 100 + 96 * Math.cos(ang), y2 = 100 - 96 * Math.sin(ang);
    return `<svg class="gauge gb ${cls}" viewBox="0 0 200 108" aria-hidden="true"><path d="M20,100 A80,80 0 0 1 180,100" class="g-bg" pathLength="100"/><path d="M20,100 A80,80 0 0 1 180,100" class="g-fg" pathLength="100" style="--p:${p.toFixed(1)}"/>
      <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="g-batas"/><text x="100" y="${y1 + 26}" text-anchor="middle" class="g-bt">batas ${fmt.pct(batas, 1)}</text></svg>`;
  }
  const hbarT = (list, fv = (v) => fmt.ton(v)) => {
    const mx = Math.max(1, ...list.map((x) => x[1]));
    return `<div class="hbars">${list.map(([n, v, sub]) => `<div class="hb"><span class="hb-l" title="${esc(String(n))}">${esc(String(n))}</span><div class="hb-t"><div class="hb-f" style="width:${Math.max(0, v) / mx * 100}%"></div></div><b class="hb-v">${fv(v)}${sub ? ` <small class="muted">${sub}</small>` : ''}</b></div>`).join('')}</div>`;
  };
  /** 3.13.1 (laptop): garis waktu 12 bulan. Tekan satu bulan, atau tarik untuk beberapa bulan. */
  function waktuHtml(all, f) {
    const y = tahunW, T = todayISO(), rr = Data.filterRows(all, { ...f, dari: `${y}-01-01`, sampai: `${y}-12-31` }), per = Array(12).fill(0);
    rr.forEach((r) => { per[+r.Tanggal.slice(5, 7) - 1] += r.hasil; });
    const mx = Math.max(1, ...per), thnMin = Math.min(...all.map((r) => +r.Tanggal.slice(0, 4)).filter(Boolean), y);
    const on = (m) => { const a = `${y}-${String(m + 1).padStart(2, '0')}-01`; return a <= f.sampai && akhirBln(y, m) >= f.dari; };
    return `<div class="w-thn"><button class="btn sm" data-wth="-1" ${y <= thnMin ? 'disabled' : ''} aria-label="Tahun sebelumnya">‹</button><b>${y}</b><button class="btn sm" data-wth="1" ${y >= +T.slice(0, 4) ? 'disabled' : ''} aria-label="Tahun berikutnya">›</button></div>
      <div class="w-bln">${per.map((v, m) => { const depan = `${y}-${String(m + 1).padStart(2, '0')}-01` > T; return `<div class="wb ${on(m) ? 'on' : ''} ${depan ? 'kosong' : ''}" data-wm="${m}" title="${BULANP[m]} ${y}: ${fmt.ton(v)}"><div class="wt"><i style="height:${v / mx * 100}%"></i></div><span>${BULAN[m]}</span></div>`; }).join('')}</div>
      <p class="small muted" style="margin:4px 0 0">Tekan satu bulan, atau tarik untuk beberapa bulan.</p>`;
  }
  /** 3.13.1: pilih 1–3 anggota (urut abjad). Daftar nama mengikuti periode. */
  function pilihAnggota(ang, f, simpan) {
    const dipilih = [...(f.ang || [])];
    const lain = dipilih.filter((n) => !ang.some((a) => a.nama.toLowerCase() === n.toLowerCase())).map((n) => ({ nama: n, hari: 0, avg: 0, tot: 0 }));
    const semua = [...ang, ...lain].sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
    const isi = (q) => semua.filter((a) => !q || a.nama.toLowerCase().includes(q)).map((a) => {
      const on = dipilih.some((n) => n.toLowerCase() === a.nama.toLowerCase()), mati = !on && dipilih.length >= 3;
      return `<label class="pa ${mati ? 'mati' : ''}"><input type="checkbox" value="${esc(a.nama)}" ${on ? 'checked' : ''} ${mati ? 'disabled' : ''}><span class="pa-n">${esc(a.nama)}${tagAng(a)}</span><small>${a.hari ? `${fmt.ton(a.avg)}/hari · ${a.hari} hari` : 'tidak bekerja di periode ini'}</small></label>`;
    }).join('') || '<p class="small muted">Tidak ada nama yang cocok.</p>';
    openSheet(`<h3>Pilih anggota</h3><p class="small muted" style="margin:0">Pilih 1–3 nama untuk dilihat atau dibandingkan. Hanya tim Rebagging, nama yang bekerja di periode ini.</p>${cariHtml('Cari nama…')}
      <div class="pa-ls" id="paLs">${isi('')}</div>
      <div class="pa-ft"><span id="paJml">${dipilih.length}/3 dipilih</span><span><button class="btn sm" data-a="semua">Semua anggota</button> <button class="btn sm primary" data-a="selesai">Selesai</button></span></div>`, (sh) => {
      const inp = sh.querySelector('[data-cari]'), ls = sh.querySelector('#paLs');
      inp.oninput = () => { ls.innerHTML = isi(inp.value.trim().toLowerCase()); };
      ls.onchange = (e) => {
        const n = e.target.value; if (e.target.checked) { if (dipilih.length < 3) dipilih.push(n); } else dipilih.splice(dipilih.findIndex((x) => x.toLowerCase() === n.toLowerCase()), 1);
        if (dipilih.length === 3) { closeSheet(); toast('3 nama dipilih'); return simpan(dipilih); }
        sh.querySelector('#paJml').textContent = `${dipilih.length}/3 dipilih`; ls.innerHTML = isi(inp.value.trim().toLowerCase());
      };
      sh.querySelector('[data-a=semua]').onclick = () => { closeSheet(); simpan([]); };
      sh.querySelector('[data-a=selesai]').onclick = () => { closeSheet(); simpan(dipilih); };
    });
  }
  let lalu = null;   // 3.28: nilai & filter gambar sebelumnya (angka bergerak halus, losses berdenyut)

  async function getFilter() {
    const f = (await DB.kv('dashFilter')) || { preset: 'bulan', produk: '', tim: '', divisi: '' };
    if (f.divisi && Data.isUtama(f.divisi)) f.divisi = Data.UTAMA;   // 3.7.1: Opersak → Rebagging
    if (f.preset !== 'custom') { const p = preset(f.preset); f.dari = p[0]; f.sampai = p[1]; }
    return f;
  }

  // ================================================================ DASHBOARD
  async function dashboard(el, ctx) {
    const isMaster = ['MASTER', 'CAPTAIN'].includes(ctx.user.peran);   // pencapaian = bagian KPI
    if (isMaster) await Kpi.loadTargets();
    const t = await DB.tables(TABLES);
    const f = await getFilter();
    const lap = LAPTOP();
    if (isMaster) f.tim = '';   // 3.13.1: Master & Captain memilih anggota, bukan tim
    f.ang = isMaster ? (f.ang || []).slice(0, 3) : [];
    const adaAng = f.ang.length > 0, band = lap && !!f.banding && f.preset !== 'semua';
    NONAKTIF = new Set((t.roster || []).filter((r) => String(r.Aktif).toUpperCase() === 'TIDAK').map((r) => String(r.Nama || '').trim().replace(/\s+/g, ' ').toLowerCase()));
    const { rows: all, cutover } = Data.rebagRows(t);
    curT = t; curAll = all;
    const hd = Data.hadir(t);
    const rows = Data.filterRows(all, f);
    const S = Data.sum(rows);
    // 3.5.0: hasil dari laporan yang belum Final (Terkirim/Dikembalikan) ditandai
    const finalLap = new Set((t.laporan || []).filter((l) => String(l.Rekap).toLowerCase() === 'direkap').map((l) => l.IDLaporan));
    const belumFinal = rows.filter((r) => r.src === 'laporan' && !finalLap.has(r.IDLaporan)).reduce((s, r) => s + r.hasil, 0);
    const T = isMaster ? Data.target(all, rows, hd, f) : null;
    const produkList = [...new Set(all.map((r) => r.Produk))].filter(Boolean).sort();
    const timList = [...new Set(all.map((r) => r.NamaTim))].filter((x) => x && x !== '-').sort();
    const divList = [...new Set(all.map((r) => (Data.isUtama(r.Divisi) ? Data.UTAMA : r.Divisi)))].sort((a, b) => (a === Data.UTAMA ? -1 : b === Data.UTAMA ? 1 : a.localeCompare(b)));

    // Kedatangan dalam periode
    const kedIn = t.kedatangan.filter((k) => { if (isDel(k)) return false; const d = String(k['Tanggal datang']).slice(0, 10); return d >= f.dari && d <= f.sampai; });
    const kedIds = new Set(kedIn.map((k) => k.ID));
    const masuk = t.tier.filter((x) => !isDel(x) && kedIds.has(x['ID Kedatangan'])).reduce((s, x) => s + toNum(x['Berat (kg)']), 0);

    // Deret waktu: ≤ 62 hari → harian, selain itu → bulanan
    const days = (new Date(f.sampai) - new Date(f.dari)) / 864e5;
    const daily = days <= 62;
    const g = Data.groupBy(rows, (r) => (daily ? r.Tanggal : r.Tanggal.slice(0, 7)));
    // 3.13.1: saat Bandingkan periode, semua tanggal/bulan ditampilkan supaya A dan B sejajar
    const kalender = (a, b) => { const o = []; if (daily) for (let d = new Date(a + 'T00:00'); iso(d) <= b; d.setDate(d.getDate() + 1)) o.push(iso(d)); else for (let d = new Date(a.slice(0, 7) + '-01T00:00'); iso(d).slice(0, 7) <= b.slice(0, 7); d.setMonth(d.getMonth() + 1)) o.push(iso(d).slice(0, 7)); return o; };
    const keys = band && !adaAng ? kalender(f.dari, f.sampai) : [...g.keys()].sort();
    const series = keys.map((k) => {
      const rr = g.get(k) || [], s = Data.sum(rr);
      const tg = isMaster ? Data.target(all, rr, hd, f).target : 0;
      const label = daily ? String(+k.slice(8, 10)) + ' ' + BULAN[+k.slice(5, 7) - 1] : BULAN[+k.slice(5, 7) - 1] + ' ' + k.slice(2, 4);
      return { label, value: s.h, target: tg, pct: s.pct };
    });

    // 3.28: pembanding periode lalu
    const P = band ? rentangB(f) : sebelum(f);
    const masukDi = (a, b) => { const ids = new Set(t.kedatangan.filter((k) => { if (isDel(k)) return false; const d = String(k['Tanggal datang']).slice(0, 10); return d >= a && d <= b; }).map((k) => k.ID)); return t.tier.filter((x) => !isDel(x) && ids.has(x['ID Kedatangan'])).reduce((s, x) => s + toNum(x['Berat (kg)']), 0); };
    let SP = null, TP = null, masukP = null;
    if (P) { const fP = { ...f, dari: P[0], sampai: P[1] }, rP = Data.filterRows(all, fP); SP = Data.sum(rP); TP = isMaster ? Data.target(all, rP, hd, fP) : null; masukP = masukDi(P[0], P[1]); }
    const PL = P ? (band ? 'periode B' : P[2]) : '';
    // 3.13.1: anggota terpilih (1–3 nama)
    const ang = isMaster ? Data.perAnggota(t, rows) : [];   // 3.28-p1: hanya tim Rebagging 4 ton, urut rata-rata per hari kerja
    const SA = adaAng ? statAng(rows, ang, f.ang) : null;
    const SAP = adaAng && P ? (() => { const rP = Data.filterRows(all, { ...f, dari: P[0], sampai: P[1] }); return statAng(rP, Data.perAnggota(t, rP), f.ang); })() : null;
    let keysH = keys, seriesH = series;
    const warnaN = WARNA_NAMA();
    if (adaAng) {
      const mp = SA.pilih.map((a) => { const m = new Map(); (a ? a.per : []).forEach((p) => { const k = daily ? p.tgl : p.tgl.slice(0, 7); m.set(k, (m.get(k) || 0) + p.kg); }); return m; });
      const ks = new Set(); mp.forEach((m) => m.forEach((_, k) => ks.add(k))); keysH = [...ks].sort();
      seriesH = keysH.map((k) => { const vals = mp.map((m) => m.get(k) || 0); return { label: daily ? String(+k.slice(8, 10)) + ' ' + BULAN[+k.slice(5, 7) - 1] : BULAN[+k.slice(5, 7) - 1] + ' ' + k.slice(2, 4), value: vals.reduce((x, y) => x + y, 0), vals, target: 0, pct: 0 }; });
    } else if (band && P) {
      const rB = Data.filterRows(all, { ...f, dari: P[0], sampai: P[1] }), gB = Data.groupBy(rB, (r) => (daily ? r.Tanggal : r.Tanggal.slice(0, 7))), kB = kalender(P[0], P[1]);
      seriesH = series.map((x, i) => ({ ...x, b: kB[i] ? Data.sum(gB.get(kB[i]) || []).h : 0, kb: kB[i] || '' }));
    }
    // 3.13.1: bahan masuk yang sudah dikerjakan (JB diambil laporan atau ditandai dikerjakan)
    const diambil = new Set((t.tierDiambil || []).map((x) => x.IDKedatangan + '|' + x.KodeTier));
    const terpakai = lap ? t.tier.filter((x) => !isDel(x) && kedIds.has(x['ID Kedatangan']) && (diambil.has(x['ID Kedatangan'] + '|' + x['Kode tier']) || String(x.Dikerjakan || '').trim())).reduce((s, x) => s + toNum(x['Berat (kg)']), 0) : 0;
    // 3.28: bahan masuk per titik grafik (grafik mini)
    // 3.28: peta kalender (laptop): tahun dari tanggal akhir periode, saringan produk/tim/divisi tetap berlaku
    const thn = f.sampai.slice(0, 4), petaRows = lap ? Data.filterRows(all, { ...f, dari: thn + '-01-01', sampai: thn + '-12-31' }) : [];   // 3.13.1: HP tidak menghitung peta
    const peta = new Map(); petaRows.forEach((r) => peta.set(r.Tanggal, (peta.get(r.Tanggal) || 0) + r.hasil));
    const petaMax = Math.max(1, ...peta.values());
    let petaHtml = '<span></span>'.repeat((new Date(+thn, 0, 1).getDay() + 6) % 7);
    if (lap) for (let d = new Date(+thn, 0, 1); d.getFullYear() === +thn; d.setDate(d.getDate() + 1)) {
      const k = iso(d), v = peta.get(k) || 0, lv = v ? 1 + Math.min(3, Math.floor(v / petaMax * 4)) : 0;
      petaHtml += `<button class="pk l${lv}" data-hari="${k}" title="${fmt.date(k)}: ${fmt.num(v)} kg" aria-label="${fmt.date(k)}: ${fmt.num(v)} kg"></button>`;
    }

    const byProd = [...Data.groupBy(rows, (r) => r.Produk).entries()].map(([p, rr]) => ({ produk: p, ...Data.sum(rr) })).sort((a, b) => b.h - a.h);
    // 3.28-p1: per anggota (Master & Captain), hanya tim Rebagging 4 ton, urut rata-rata per hari kerja
    const byTim = [...Data.groupBy(rows.filter((r) => r.NamaTim !== '-'), (r) => r.NamaTim).entries()].map(([n, rr]) => ({ tim: n, ...Data.sum(rr) })).sort((a, b) => b.h - a.h);
    const pctAch = T ? T.pct : null;
    const lossCls = Data.lossBad(S.pct) ? 'bad' : 'good';
    const periodLabel = f.dari === f.sampai ? fmt.date(f.dari) : `${fmt.date(f.dari)} – ${fmt.date(f.sampai)}`;
    if (tahunW == null || !lalu || lalu.f !== JSON.stringify([f.preset, f.dari, f.sampai, f.produk, f.tim, f.divisi, f.ang, !!f.banding, f.bJenis])) tahunW = +f.sampai.slice(0, 4);
    const bisaMaju = f.preset !== 'semua' && f.sampai < todayISO();
    // 3.13.1: angka kartu (anggota terpilih: hasil, bahan, capaian sesuai porsi mereka; losses & bahan masuk tetap semua tim)
    const vH = adaAng ? SA.h : S.h, vB = adaAng ? SA.b : S.b, vC = adaAng ? SA.capai : pctAch;
    const pH = P ? (adaAng ? SAP.h : SP.h) : null, pB = P ? (adaAng ? SAP.b : SP.b) : null, pC = P ? (adaAng ? SAP.capai : (TP && TP.target ? TP.pct : null)) : null;
    const bL = (tx) => (band && P ? `<div class="vB">B: ${tx}</div>` : '');
    const rinc = '<span class="rinc" aria-hidden="true">Rincian ›</span>', nmA = adaAng ? ' · anggota' : '';
    const perDiv = [...Data.groupBy(rows, (r) => (Data.isUtama(r.Divisi) ? Data.UTAMA : r.Divisi)).entries()].map(([d, rr]) => [d, rr.reduce((x, r) => x + r.hasil, 0)]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]);
    const gfHasil = !lap ? '' : adaAng ? `<div class="gf">${hbarT(SA.pilih.map((a, i) => [f.ang[i], a ? a.tot : 0]))}</div>`
      : perDiv.length ? `<div class="gf"><div class="ring-row">${cincin(perDiv)}<ul>${perDiv.slice(0, 3).map(([d, v], i) => `<li><i style="background:${WARNA_DIV[i]}"></i>${esc(d)} ${fmt.num(v / (S.h || 1) * 100, 0)}%</li>`).join('')}</ul></div></div>` : '';
    const gfBahan = lap && vB ? `<div class="gf dua"><div class="r"><span>Bahan</span><i style="width:100%"></i></div><div class="r"><span>Hasil</span><i class="h" style="width:${Math.min(100, vH / vB * 100)}%"></i></div></div>` : '';
    const gfLoss = lap && S.b ? `<div class="gf gfl">${gaugeBatas(S.pct, Data.batasLosses())}</div>` : '';
    const gfMasuk = lap && masuk ? `<div class="gf tumpuk"><div class="bar"><i style="width:${terpakai / masuk * 100}%"></i><i class="s" style="width:${(masuk - terpakai) / masuk * 100}%"></i></div><div class="k"><span>Dikerjakan ${fmt.ton(terpakai)}</span><span>Sisa ${fmt.ton(masuk - terpakai)}</span></div></div>` : '';

    el.innerHTML = `<div class="view">
      <div class="view-head"><h1>Dashboard</h1><p>Produksi rebagging, losses, dan bahan masuk · ${periodLabel}</p></div>
      ${lap ? `<div class="card waktu desk-only" id="waktu">${waktuHtml(all, f)}</div>` : ''}
      <div class="card filters">
        <div class="geser-p"><button class="btn sm" data-geser="-1" ${f.preset === 'semua' ? 'disabled' : ''} aria-label="Periode sebelumnya">‹</button><b>${esc(f.preset === 'semua' ? 'Semua data' : labelP(f.dari, f.sampai))}</b><button class="btn sm" data-geser="1" ${bisaMaju ? '' : 'disabled'} aria-label="Periode berikutnya">›</button></div>
        <div class="chips" style="margin-bottom:10px">${PRESETS.map(([k, l]) => `<button class="chip ${f.preset === k ? 'on' : ''}" data-preset="${k}">${l}</button>`).join('')}
          <button class="chip ${f.preset === 'custom' ? 'on' : ''}" data-preset="custom">Pilih tanggal</button></div>
        <div class="filter-row">
          ${f.preset === 'custom' ? `<input class="input" type="date" data-f="dari" value="${f.dari}"><input class="input" type="date" data-f="sampai" value="${f.sampai}">` : ''}
          ${f.produk ? `<button class="chip on" data-act="hapusProduk" title="Hapus saringan produk">Produk ${esc(f.produk)} ✕</button>` : ''}
          <select class="input" data-f="produk"><option value="">Semua produk</option>${produkList.map((p) => `<option ${f.produk === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
          ${isMaster ? `<button class="btn sm ${adaAng ? 'on' : ''}" data-act="anggota">${icon('users')} ${adaAng ? f.ang.length + ' anggota' : 'Semua anggota'} ▾</button>${f.ang.map((n, i) => `<span class="chip on ang-chip" style="background:${warnaN[i]}">${esc(n)}<button data-hapusang="${esc(n)}" aria-label="Hapus ${esc(n)}">✕</button></span>`).join('')}`
            : `<select class="input" data-f="tim"><option value="">Semua tim</option>${timList.map((p) => `<option ${f.tim === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>`}
          ${divList.length > 1 || f.divisi ? `<select class="input" data-f="divisi"><option value="">Semua divisi</option>${divList.map((p) => `<option ${f.divisi === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>` : ''}
          <button class="btn sm desk-only ${band ? 'on' : ''}" data-act="banding" ${f.preset === 'semua' ? 'disabled title="Pilih periode selain Semua"' : ''}>⇄ Bandingkan periode</button>
          <button class="btn sm" data-act="csv" title="Unduh data terfilter (CSV)">${icon('list')} CSV</button>
          ${ctx.user.peran === 'MASTER' ? `<button class="btn sm" data-act="rekappdf" title="Simpan rekap periode ini sebagai PDF di Drive">${icon('note')} Rekap PDF</button>` : ''}
          ${isMaster ? `<button class="btn sm" data-act="rwbatch" title="Spreadsheet riwayat rebagging per batch, satu file per tahun">${icon('list')} Riwayat per batch</button>` : ''}
        </div>
      </div>
      ${band && P ? `<div class="band-info desk-only"><span><i class="sw"></i><b>A:</b> ${esc(labelP(f.dari, f.sampai))}</span><span><i class="sw b"></i><b>B:</b> ${esc(labelP(P[0], P[1]))}</span>
        <select class="input" data-f="bJenis"><option value="sebelum" ${f.bJenis !== 'tahunlalu' ? 'selected' : ''}>Periode sebelumnya</option><option value="tahunlalu" ${f.bJenis === 'tahunlalu' ? 'selected' : ''}>Tanggal sama tahun lalu</option></select><span class="small muted">Tekan kartu untuk rincian A dan B.</span></div>` : ''}
      ${!rows.length && !kedIn.length ? `<div class="card">${emptyState('chart', 'Tidak ada data pada filter ini', 'Coba ubah periode atau pilih "Semua produk".')}</div>` : `
      <div class="stats" id="stats">
        <div class="stat tap" data-k="hasil" tabindex="0" role="button"><div class="lbl">Hasil rebagging${nmA}${rinc}</div><div class="val" data-n="h" data-v="${vH}">${fmt.ton(vH)}</div><div class="sub">${adaAng ? `${f.ang.length} anggota · porsi di timnya` : fmt.kg(S.h)}${!adaAng && belumFinal ? ` · <span class="badge warn">${fmt.kg(belumFinal)} belum Final</span>` : ''}</div>${P ? banding(vH, pH, 'rel', true, PL) : ''}${bL(fmt.ton(pH || 0))}${gfHasil}</div>
        <div class="stat tap" data-k="bahan" tabindex="0" role="button"><div class="lbl">Total bahan${nmA}${rinc}</div><div class="val" data-n="b" data-v="${vB}">${fmt.ton(vB)}</div><div class="sub">${adaAng ? 'porsi anggota di timnya' : S.n + ' catatan'}</div>${P ? banding(vB, pB, 'rel', null, PL) : ''}${bL(fmt.ton(pB || 0))}${gfBahan}</div>
        <div class="stat tap ${lossCls}" id="statLoss" data-k="loss" tabindex="0" role="button"><div class="lbl">Losses${adaAng ? ' · semua tim' : ''}${rinc}</div><div class="val" data-n="l" data-v="${S.pct}">${fmt.pct(S.pct, 3)}</div><div class="sub">${fmt.kg(S.loss)} · ${Data.batasTeks()}${S.tt ? ` · ditutup saldo excess ${fmt.kg(S.tt)}` : ''}${S.ex ? ` · excess ${fmt.kg(S.ex)}` : ''}</div>${P ? banding(S.pct, SP.b ? SP.pct : null, 'poin', false, PL, 2) : ''}${bL(SP && SP.b ? fmt.pct(SP.pct, 3) : '–')}${gfLoss}</div>
        ${isMaster ? `<div class="stat stat-g tap" data-k="capai" tabindex="0" role="button"><div class="lbl">Pencapaian target${nmA}${rinc}</div>${vC == null ? '<div class="val">–</div>' : `<div class="gw">${Charts.gauge(vC)}<div class="val g-${Charts.warnaCapai(vC)}" data-n="c" data-v="${vC}">${fmt.pct(vC, 1)}</div></div>`}<div class="sub">${adaAng ? (SA.tg ? fmt.ton(SA.h) + ' dari target ' + fmt.ton(SA.tg) : 'tidak bekerja di periode ini') : T.target ? fmt.ton(T.hasil) + ' dari target ' + fmt.ton(T.target) : 'belum ada data kehadiran'}${vC > 1 ? ` · <b class="g-t-emas">▲ ${fmt.num((vC - 1) * 100, 1)}% di atas target</b>` : ''}</div>${P && vC != null ? banding(vC, pC, 'poin', true, PL) : ''}${bL(pC == null ? '–' : fmt.pct(pC, 1))}</div>` : ''}
        <div class="stat tap" data-k="masuk" tabindex="0" role="button"><div class="lbl">Bahan masuk${adaAng ? ' · semua' : ''}${rinc}</div><div class="val" data-n="m" data-v="${masuk}">${fmt.ton(masuk)}</div><div class="sub">${kedIn.length} truk</div>${P ? banding(masuk, masukP, 'rel', null, PL) : ''}${bL(fmt.ton(masukP || 0))}${gfMasuk}</div>
      </div>
      <div class="grid two">
        <div class="card"><h3>${adaAng ? 'Hasil per anggota' : 'Hasil rebagging'} ${daily ? 'per hari' : 'per bulan'}${isMaster && !adaAng ? ' vs target' : ''}</h3>
          ${adaAng ? `<div class="legend">${f.ang.map((n, i) => `<span><i class="lg-bar" style="background:${warnaN[i]}"></i>${esc(n)}</span>`).join('')}</div>` : band && P ? '<div class="legend"><span><i class="lg-bar"></i>A (periode ini)</span><span><i class="lg-bar b"></i>B (pembanding)</span></div>' : ''}
          ${f.naik ? `<button class="btn sm" data-act="naik" style="margin:2px 0 6px">‹ Kembali ke ${esc((PRESETS.find((x) => x[0] === f.naik) || [, 'periode sebelumnya'])[1])}</button>` : ''}
          ${seriesH.length ? `<p class="small muted" style="margin:0 0 4px">${daily ? 'Geser jari di grafik untuk melihat angka. Tekan batang untuk membuka laporan hari itu.' : 'Geser jari di grafik untuk melihat angka. Tekan batang bulan untuk melihat harinya.'}</p>
          <div class="cwrap" id="hasilChart">${Charts.bars(seriesH, { showTarget: isMaster && !adaAng, warna: adaAng ? warnaN : null })}<div class="ctip" id="ctip"></div></div>` : emptyState('chart', 'Belum ada hasil', '')}
          ${isMaster && !adaAng ? '<div class="legend"><span><i class="lg-bar"></i>Hasil</span><span><i class="lg-line"></i>Target (tim Rebagging 4 ton: orang × target + lembur)</span></div>' : ''}</div>
        <div class="card"><h3>Tren losses</h3>${series.length ? Charts.line(series.map((s) => ({ label: s.label, value: s.pct })), { limit: Data.batasLosses(), limitLabel: Data.batasTeks() }) : emptyState('chart', 'Belum ada data', '')}</div>
      </div>
      <div class="grid two" style="margin-top:12px">
        <div class="card"><h3>Hasil per produk</h3>${byProd.length ? `<p class="small muted" style="margin:0 0 4px">${f.produk ? 'Tekan lagi untuk kembali ke semua produk.' : 'Tekan produk untuk menyaring semua angka dan grafik.'}</p>` : ''}<div id="perProduk">${byProd.length ? daftarProduk(byProd, f, 4) : emptyState('box', 'Belum ada data', '')}</div></div>
        ${isMaster && adaAng ? `<div class="card" id="perAnggota"><h3>Anggota dipilih</h3><p class="small muted" style="margin:0 0 4px">Rata-rata ton per hari kerja, hanya tim Rebagging. Tekan nama untuk rinciannya.</p>
          ${SA.pilih.map((a, i) => a ? `<div class="ag-row tap" data-angp="${i}" tabindex="0" role="button"><i class="dot" style="background:${warnaN[i]}"></i><div class="grow"><b>${esc(a.nama)}</b>${tagAng(a)}<div class="small muted">${a.hari} hari kerja · total ${fmt.ton(a.tot)}${a.pulang ? ` · ${a.pulang} kali pulang awal` : ''} · capaian ${fmt.pct(a.tot / (Data.TARGET_KG_PER_ORANG * (a.hk || a.hari)), 1)}</div></div><b class="nw">${fmt.ton(a.avg)}<small class="muted"> /hari</small></b></div>`
            : `<div class="ag-row"><i class="dot" style="background:${warnaN[i]}"></i><div class="grow"><b>${esc(f.ang[i])}</b>${NONAKTIF.has(f.ang[i].toLowerCase()) ? '<span class="tg ta">tidak aktif</span>' : ''}<div class="small muted">Tidak bekerja di periode ini</div></div><b>–</b></div>`).join('')}
          <p class="small muted" style="margin:8px 0 0">Losses dan Bahan masuk tetap untuk semua tim, karena losses dihitung per tim.</p></div>`
        : isMaster ? `<div class="card" id="perAnggota"><h3>Per anggota</h3>${ang.length ? `<p class="small muted" style="margin:0 0 4px">Rata-rata hasil per hari kerja, hanya tim Rebagging. Tekan nama untuk rinciannya.</p>${daftarAnggota(ang, 4)}` : emptyState('users', 'Belum ada data anggota', 'Nama anggota tersedia sejak memakai laporan harian (akhir November 2026).')}</div>` : `<div class="card"><h3>Per tim</h3>${byTim.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Tim</th><th class="n">Bahan</th><th class="n">Hasil</th><th class="n">Losses</th></tr></thead><tbody>
          ${byTim.map((x) => `<tr><td><b>${esc(x.tim)}</b></td><td class="n">${fmt.num(x.b)}</td><td class="n">${fmt.num(x.h)}</td><td class="n"><span class="badge ${Data.lossBad(x.pct) ? 'bad' : 'ok'}">${fmt.pct(x.pct, 3)}</span></td></tr>`).join('')}
          </tbody></table></div>` : emptyState('users', 'Belum ada data per tim', 'Data per tim tersedia sejak memakai laporan harian.')}</div>`}
      </div>
      <div class="card desk-only peta-card" style="margin-top:12px"><h3>Peta hasil per tanggal ${thn}</h3><p class="small muted" style="margin:0 0 8px">Makin gelap makin banyak hasil. Kotak terang = tidak ada rebagging. Tekan kotak untuk membuka laporan hari itu.</p>
        <div class="peta">${petaHtml}</div><div class="peta-k">Sedikit <i class="pk l0"></i><i class="pk l1"></i><i class="pk l2"></i><i class="pk l3"></i><i class="pk l4"></i> Banyak</div></div>
      <div class="card" style="margin-top:12px">${rekap(rows, S, f)}
      <p class="small muted" style="margin:10px 0 0">Sumber: ${cutover ? `Rebagging_Log sebelum ${fmt.date(cutover)}, laporan harian sejak ${fmt.date(cutover)}` : 'Rebagging_Log'}.</p></div>`}
    </div>`;

    const save = async (patch) => { await DB.kv('dashFilter', { ...f, ...patch }); App.refreshView(); };
    // 3.28: angka bergerak halus ke nilai baru & batang tumbuh saat periode/saringan diganti; losses berdenyut bila lewat batas
    const kunciF = JSON.stringify([f.preset, f.dari, f.sampai, f.produk, f.tim, f.divisi, f.ang, !!f.banding, f.bJenis]), ganti = !lalu || lalu.f !== kunciF;
    const FMT = { h: (v) => fmt.ton(v), b: (v) => fmt.ton(v), m: (v) => fmt.ton(v), l: (v) => fmt.pct(v, 3), c: (v) => fmt.pct(v, 1) };
    const kurangGerak = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (ganti && lalu && !kurangGerak) el.querySelectorAll('[data-n]').forEach((v) => {
      const k = v.dataset.n, ke = +v.dataset.v, dari = lalu.v[k]; if (dari == null || dari === ke) return;
      const t0 = performance.now(), step = (tm) => { if (!v.isConnected) return; const p = Math.min(1, (tm - t0) / 450), q = 1 - (1 - p) ** 3; v.textContent = FMT[k](dari + (ke - dari) * q); if (p < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
    if (ganti && !kurangGerak) el.querySelector('#hasilChart svg')?.classList.add('tumbuh');
    const buruk = Data.lossBad(S.pct);
    if (buruk && (ganti || !lalu.buruk)) { const sl = el.querySelector('#statLoss'); if (sl) { sl.classList.remove('denyut'); void sl.offsetWidth; sl.classList.add('denyut'); } }
    lalu = { f: kunciF, buruk, v: Object.fromEntries([...el.querySelectorAll('[data-n]')].map((v) => [v.dataset.n, +v.dataset.v])) };
    // 3.28: produk di "Hasil per produk" bisa ditekan untuk menyaring
    // 3.28: geser jari di grafik → angka tiap titik; tekan → bulan (perincian) / hari (laporan)
    const cw = el.querySelector('#hasilChart');
    const titik = (cx) => { const sv = cw.querySelector('svg'), r = sv.getBoundingClientRect(), x = (cx - r.left) / r.width * 640, bw = (640 - 44) / seriesH.length; return Math.max(0, Math.min(seriesH.length - 1, Math.floor((x - 44) / bw))); };
    const tampilTip = (cx) => {
      const i = titik(cx), s = seriesH[i], tip = cw.querySelector('#ctip'), sv = cw.querySelector('svg'), r = sv.getBoundingClientRect(), bw = (640 - 44) / series.length;
      tip.innerHTML = adaAng ? `<b>${esc(s.label)}</b> · ${f.ang.map((n, j) => `${esc(n)} ${fmt.num(Math.round(s.vals[j]))} kg`).join(' · ')}`
        : `<b>${esc(s.label)}</b> · ${fmt.num(s.value)} kg${isMaster && s.target ? ` · ${fmt.pct(s.value / s.target, 0)} target` : ''} · losses ${fmt.pct(s.pct, 2)}${s.kb != null && band ? ` · B ${s.kb ? (daily ? fmt.date(s.kb) : s.kb) : ''} ${fmt.num(s.b || 0)} kg` : ''}`;
      const px = (44 + (i + 0.5) * (640 - 44) / seriesH.length) / 640 * r.width;
      tip.style.left = Math.max(tip.offsetWidth / 2, Math.min(r.width - tip.offsetWidth / 2, px)) + 'px'; tip.classList.add('on');
      sv.querySelectorAll('.bar').forEach((b) => b.classList.toggle('aktif', +b.dataset.i === i));
    };
    const lepasTip = () => { cw.querySelector('#ctip').classList.remove('on'); cw.querySelectorAll('.bar.aktif').forEach((b) => b.classList.remove('aktif')); };
    if (cw) {
      cw.addEventListener('pointermove', (e) => tampilTip(e.clientX)); cw.addEventListener('pointerdown', (e) => tampilTip(e.clientX));
      cw.addEventListener('pointerleave', lepasTip); cw.addEventListener('pointercancel', lepasTip);
      cw.addEventListener('click', (e) => {
        const k = keysH[titik(e.clientX)]; if (!k) return;
        if (daily) return hariSheet(k, all, f);
        const [yy, mm] = k.split('-').map(Number);
        save({ preset: 'custom', dari: `${k}-01`, sampai: iso(new Date(yy, mm, 0)), naik: f.preset === 'custom' ? (f.naik || '') : f.preset });
      });
    }
    const X = { t, f, all, rows, hd, S, T, isMaster, adaAng, SA, SAP, band, P, SP, TP, masuk, masukP, kedIn, terpakai, byProd, byTim, belumFinal, perDiv, series, daily, ang, pH, pB, pC, vH, vB, vC };
    // 3.13.1 (laptop): garis waktu 12 bulan — tekan satu bulan / tarik beberapa bulan
    const wk = el.querySelector('#waktu');
    if (wk) {
      let m0 = null, m1 = null;
      const tandai = () => wk.querySelectorAll('.wb').forEach((c) => c.classList.toggle('on', +c.dataset.wm >= Math.min(m0, m1) && +c.dataset.wm <= Math.max(m0, m1)));
      wk.onpointerdown = (e) => { const c = e.target.closest('.wb'); if (!c || c.classList.contains('kosong')) return; m0 = m1 = +c.dataset.wm; wk.setPointerCapture(e.pointerId); tandai(); };
      wk.onpointermove = (e) => { if (m0 == null) return; const c = document.elementFromPoint(e.clientX, e.clientY)?.closest('.wb'); if (c && !c.classList.contains('kosong') && +c.dataset.wm !== m1) { m1 = +c.dataset.wm; tandai(); } };
      wk.onpointerup = () => {
        if (m0 == null) return; const a = Math.min(m0, m1), z = Math.max(m0, m1), y = tahunW; m0 = null;
        const dari = `${y}-${String(a + 1).padStart(2, '0')}-01`; let sampai = akhirBln(y, z); if (sampai > todayISO()) sampai = todayISO();
        const pr = ['bulan', 'bulanLalu', 'tahun'].find((k) => { const q = preset(k); return q[0] === dari && q[1] === sampai; });
        if (a !== z) toast(`${z - a + 1} bulan dipilih: ${BULAN[a]}–${BULAN[z]} ${y}`);
        save(pr ? { preset: pr, naik: '' } : { preset: 'custom', dari, sampai, naik: '' });
      };
      wk.onclick = (e) => { const b = e.target.closest('[data-wth]'); if (b) { tahunW += +b.dataset.wth; wk.innerHTML = waktuHtml(all, f); } };
    }
    el.onclick = (e) => {
      const gs = e.target.closest('[data-geser]'); if (gs) { const pt = geser(f, +gs.dataset.geser); return pt ? save(pt) : null; }
      if (e.target.closest('[data-act=anggota]')) return pilihAnggota(ang, f, (n) => save({ ang: n }));
      const ha = e.target.closest('[data-hapusang]'); if (ha) return save({ ang: f.ang.filter((n) => n !== ha.dataset.hapusang) });
      if (e.target.closest('[data-act=banding]')) { if (!f.banding) toast('Bandingkan periode: angka B tampil di bawah tiap kartu'); return save({ banding: !f.banding }); }
      const ap = e.target.closest('[data-angp]'); if (ap) return anggotaSheet(SA.pilih[+ap.dataset.angp], all);
      const kt = e.target.closest('.stat[data-k]'); if (kt) return rincian(kt.dataset.k, X);
      const pf = e.target.closest('[data-prodf]'); if (pf) return save({ produk: prodKey(f.produk || '') === pf.dataset.prodf ? '' : pf.dataset.prodf });
      const sm = e.target.closest('[data-semua]'); if (sm) return sm.dataset.semua === 'produk' ? semuaProduk(byProd, f, (p) => save({ produk: p })) : semuaAnggota(ang, urutAng);
      const ag = e.target.closest('[data-ang]'); if (ag) return anggotaSheet(ang[+ag.dataset.ang], all);
      if (e.target.closest('[data-act=hapusProduk]')) return save({ produk: '' });
      if (e.target.closest('[data-act=naik]')) return save({ preset: f.naik, naik: '' });
      const pk = e.target.closest('[data-hari]'); if (pk) return hariSheet(pk.dataset.hari, all, f);
      const rk = e.target.closest('[data-rk]');
      if (rk) {                                   // buka/tutup rincian (hanya satu yang terbuka)
        const k = rk.dataset.rk, open = rk.classList.contains('open');
        el.querySelectorAll('.rk-row.open').forEach((x) => x.classList.remove('open'));
        el.querySelectorAll('.rk-sub').forEach((x) => { x.hidden = true; });
        if (!open) { rk.classList.add('open'); el.querySelectorAll(`.rk-sub[data-of="${CSS.escape(k)}"]`).forEach((x) => { x.hidden = false; }); }
        return;
      }
      const md = e.target.closest('[data-rkmode]'); if (md) return save({ rk: md.dataset.rkmode });
      const p = e.target.closest('[data-preset]');
      if (p) return save(p.dataset.preset === 'custom' ? { preset: 'custom', dari: f.dari, sampai: f.sampai, naik: '' } : { preset: p.dataset.preset, naik: '' });
      if (e.target.closest('[data-act=csv]')) downloadCSV(rows, f);
      if (e.target.closest('[data-act=rekappdf]')) return Pdf.rekap({ f, all, rows, hd, S, T, byProd, byTim, belumFinal, periodLabel });   // 3.9.0
      if (e.target.closest('[data-act=rwbatch]')) return riwayatBatch(ctx);   // 3.22
    };
    el.onchange = (e) => { const k = e.target.dataset.f; if (k) save({ [k]: e.target.value, ...(k === 'dari' || k === 'sampai' ? { naik: '' } : {}) }); };
    el.onkeydown = (e) => { if (e.key === 'Enter' && (e.target.dataset.prodf || e.target.dataset.ang || e.target.dataset.semua || e.target.dataset.k || e.target.dataset.angp)) e.target.click(); };
    const rkPg = pageDom(el.querySelector('#rkWrap'), '.rk-row', 10, '.rk-sub');   // 3.16: 10 baris per halaman, Total di atas
    const rq = el.querySelector('[data-rkq]');
    if (rq) rq.oninput = () => {                  // cari produk/tanggal tanpa memuat ulang halaman
      const q = rq.value.trim().toUpperCase();
      el.querySelectorAll('.rk-row').forEach((r) => { if (q && !r.dataset.rk.toUpperCase().includes(q) && !(r.dataset.lbl || '').toUpperCase().includes(q)) r.dataset.fx = '1'; else delete r.dataset.fx; });
      rkPg.reset();
      el.querySelectorAll('.rk-sub').forEach((x) => { x.hidden = true; });
      el.querySelectorAll('.rk-row.open').forEach((x) => x.classList.remove('open'));
    };
  }

  // ---- 3.28-p1: 4 terbesar + "Lainnya" + panel "Lihat semua"
  const barisHb = (attr, no, label, nilai, lebar, sub, on, cls = '') => `<div class="hb hb4 ${cls}${on ? ' on' : ''}" ${attr} tabindex="0" role="button"><span class="hb-no">${no}</span><span class="hb-l">${esc(label)}</span><b class="hb-v">${nilai}</b><div class="hb-t"><div class="hb-f" style="width:${Math.max(0, Math.min(100, lebar))}%"></div></div><div class="hb-s">${sub}</div></div>`;
  const subProd = (p) => `losses ${fmt.pct(p.pct, 3)}${Data.lossBad(p.pct) ? ' · <b class="bad-t">lewat batas</b>' : ''}`;
  function daftarProduk(list, f, n) {
    const mx = Math.max(1, list[0].h), sel = prodKey(f.produk || ''), top = n ? list.slice(0, n) : list, sisa = n ? list.slice(n) : [];
    return `<div class="hbars">${top.map((p, i) => barisHb(`data-prodf="${esc(p.produk)}"`, i + 1, p.produk, fmt.ton(p.h), p.h / mx * 100, subProd(p), sel === p.produk)).join('')}
      ${sisa.length ? barisHb('data-semua="produk"', '+', `Lainnya (${sisa.length} produk)`, fmt.ton(sisa.reduce((s, p) => s + p.h, 0)), 0, 'tekan untuk melihat semua', false, 'lain') : ''}</div>
      ${sisa.length ? `<button class="btn block sm hb-semua" data-semua="produk">Lihat semua ${list.length} produk ›</button>` : ''}`;
  }
  const subAng = (a, k) => `${k === 'tot' ? fmt.ton(a.avg) + '/hari' : 'total ' + fmt.ton(a.tot)} · ${a.hari} hari · tim ${esc(a.timUtama.join(', '))}${a.avg >= Data.TARGET_KG_PER_ORANG ? ' · ✓ target' : ''}${a.pulang ? ` · ${a.pulang}× pulang awal` : ''}${tagAng(a)}`;
  function daftarAnggota(list, n, k = 'avg', idx) {
    const v = (a) => (k === 'tot' ? a.tot : a.avg), mx = Math.max(1, ...list.map(v)), top = n ? list.slice(0, n) : list, sisa = n ? list.slice(n) : [];
    return `<div class="hbars">${top.map((a, i) => barisHb(`data-ang="${idx ? idx(a) : i}"`, i + 1, a.nama, k === 'tot' ? fmt.ton(a.tot) : fmt.ton(a.avg) + '/hari', v(a) / mx * 100, subAng(a, k), false)).join('')}
      ${sisa.length ? barisHb('data-semua="anggota"', '+', `Lainnya (${sisa.length} orang)`, `rata-rata ${fmt.ton(sisa.reduce((s, a) => s + a.avg, 0) / sisa.length)}/hari`, 0, 'tekan untuk melihat semua', false, 'lain') : ''}</div>
      ${sisa.length ? `<button class="btn block sm hb-semua" data-semua="anggota">Lihat semua ${list.length} anggota ›</button>` : ''}`;
  }
  const cariHtml = (ph) => `<input class="input" type="search" data-cari placeholder="${ph}" autocomplete="off" style="margin:6px 0 8px">`;
  const pasangCari = (sh) => { const inp = sh.querySelector('[data-cari]'); inp.oninput = () => { const q = inp.value.trim().toLowerCase(); let ada = 0; sh.querySelectorAll('.daftar-semua .hb').forEach((r) => { const ok = !q || r.querySelector('.hb-l').textContent.toLowerCase().includes(q); r.style.display = ok ? '' : 'none'; ada += ok; }); sh.querySelector('.kosong-cari').hidden = !!ada; }; };
  function semuaProduk(list, f, pilih) {
    openSheet(`<h3>Semua produk (${list.length})</h3><p class="small muted" style="margin:0">Tekan produk untuk menyaring Dashboard.</p>${cariHtml('Cari produk…')}
      <div class="daftar-semua">${daftarProduk(list, f, 0)}</div><p class="small muted kosong-cari" hidden>Tidak ada produk yang cocok.</p>
      <button class="btn block" style="margin-top:12px" onclick="closeSheet()">Tutup</button>`, (sh) => {
      pasangCari(sh);
      sh.onclick = (e) => { const p = e.target.closest('[data-prodf]'); if (p) { closeSheet(); pilih(prodKey(f.produk || '') === p.dataset.prodf ? '' : p.dataset.prodf); } };
    });
  }
  let urutAng = 'avg';
  function semuaAnggota(list, k) {
    const URUT = { avg: (a, b) => b.avg - a.avg, tot: (a, b) => b.tot - a.tot, az: (a, b) => a.nama.localeCompare(b.nama, 'id') };
    const s = [...list].sort(URUT[k]);
    openSheet(`<h3>Semua anggota (${list.length})</h3><p class="small muted" style="margin:0">Hanya tim Rebagging. Hasil tiap orang = hasil tim dibagi rata jumlah anggota hari itu.</p>${cariHtml('Cari nama…')}
      <div class="chips" style="margin-bottom:6px">${[['avg', 'Rata-rata/hari'], ['tot', 'Total'], ['az', 'Nama A–Z']].map(([v, l]) => `<button class="chip ${k === v ? 'on' : ''}" data-urut="${v}">${l}</button>`).join('')}</div>
      <div class="daftar-semua">${daftarAnggota(s, 0, k === 'tot' ? 'tot' : 'avg', (a) => list.indexOf(a))}</div><p class="small muted kosong-cari" hidden>Tidak ada nama yang cocok.</p>
      <button class="btn block" style="margin-top:12px" onclick="closeSheet()">Tutup</button>`, (sh) => {
      pasangCari(sh);
      sh.onclick = (e) => {
        const u = e.target.closest('[data-urut]'); if (u) { urutAng = u.dataset.urut; return semuaAnggota(list, urutAng); }
        const a = e.target.closest('[data-ang]'); if (a) anggotaSheet(list[+a.dataset.ang], null, () => semuaAnggota(list, k));
      };
    });
  }
  /** 3.13.1: jumlah hari kerja orang ini per tahun (semua data, bukan hanya periode). */
  function perTahun(a) {
    if (!curT || !curAll) return '';
    const x = Data.perAnggota(curT, curAll).find((q) => q.nama.toLowerCase() === a.nama.toLowerCase()); if (!x) return '';
    const th = new Map(); new Set(x.per.map((p) => p.tgl)).forEach((d) => th.set(d.slice(0, 4), (th.get(d.slice(0, 4)) || 0) + 1));
    return `<p class="small muted" style="margin:4px 0">Hari kerja per tahun: ${[...th.entries()].sort().map(([y, n]) => `<b>${y}</b> ${n} hari`).join(' · ')}</p>`;
  }
  function anggotaSheet(a, _all, kembali) {
    if (!a) return;
    const per = [...a.per].sort((x, y) => (x.tgl < y.tgl ? -1 : 1)), T = Data.TARGET_KG_PER_ORANG, mx = Math.max(T * 1.25, ...per.map((p) => p.kg));
    openSheet(`${kembali ? '<button class="btn sm" data-act="kembali" style="margin-bottom:6px">‹ Semua anggota</button>' : ''}<h3>${esc(a.nama)}</h3>
      <p class="small muted" style="margin:0">Tim ${esc(a.timUtama.join(', '))} · periode Dashboard</p>
      <div class="stat3"><div><b>${fmt.ton(a.avg)}</b><span>rata-rata/hari</span></div><div><b>${fmt.ton(a.tot)}</b><span>total</span></div><div><b>${a.hari}</b><span>hari kerja</span></div></div>
      ${tagAng(a) ? `<p style="margin:4px 0">${tagAng(a)}</p>` : ''}${a.pulang ? `<p class="small" style="margin:4px 0"><b>${a.pulang} kali pulang awal</b> <span class="muted">· hanya catatan, tidak menurunkan KPI. Rata-rata dihitung per 8 jam kerja.</span></p>` : ''}
      ${perTahun(a)}
      <div class="small muted">Hasil per hari (oranye = di bawah ${fmt.ton(T)})</div>
      <div class="mini-bar">${per.slice(-31).map((p) => `<i class="${p.kg < T - 0.5 ? 'kurang' : ''}" style="height:${p.kg / mx * 100}%" title="${fmt.date(p.tgl)}: ${fmt.num(p.kg)} kg"></i>`).join('')}</div>
      <div class="list">${per.slice().reverse().map((p) => `<div class="item tap" data-lap="${esc(p.IDLaporan)}"><div class="grow"><b>${fmt.date(p.tgl)}</b><div class="small muted">tim ${esc(p.tim)} · ${p.n} orang · hasil tim ${fmt.num(p.hasilTim)} kg${p.pulang ? ` · <b>pulang ${esc(p.pulang)}</b>` : ''} · buka laporan ›</div></div><b style="white-space:nowrap">${fmt.num(Math.round(p.kg))} kg</b></div>`).join('')}</div>
      <p class="small muted">Hasil per hari = hasil tim dibagi rata jumlah anggota tim hari itu. Losses tidak dihitung per orang.</p>
      <button class="btn block" style="margin-top:8px" onclick="closeSheet()">Tutup</button>`, (sh) => {
      sh.onclick = (e) => {
        if (e.target.closest('[data-act=kembali]')) return kembali();
        const l = e.target.closest('[data-lap]'); if (l) { closeSheet(); Lap.detail(l.dataset.lap); }
      };
    });
  }

  /** 3.13.1: rincian kartu Dashboard (dihitung saat ditekan). Bandingkan periode → angka B ikut tampil. */
  function rincian(k, X) {
    const { f, rows, S, T, adaAng, SA, band, P, SP, TP } = X, B = band && P;
    const sub = `${f.preset === 'semua' ? 'Semua data' : labelP(f.dari, f.sampai)}${adaAng ? ' · ' + f.ang.join(', ') : ''}${B ? ' · B: ' + labelP(P[0], P[1]) : ''}`;
    const bdg = (a, b, d) => (B && b != null ? `<p class="small muted" style="margin:2px 0 0">B: <b>${d(b)}</b> · selisih ${a - b >= 0 ? '+' : '−'}${d(Math.abs(a - b))}</p>` : '');
    const bln = (m) => BULANP[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4);
    let j = '', h = '';
    if (k === 'hasil') {
      j = 'Hasil rebagging' + (adaAng ? ' anggota' : '');
      if (adaAng) {
        h = `<div class="stat-big">${fmt.ton(SA.h)}</div>${bdg(SA.h, X.pH, fmt.ton)}<h4>Per anggota</h4>${hbarT(SA.pilih.map((a, i) => [f.ang[i], a ? a.tot : 0, a ? `${a.hari} hari` : '–']))}
          <p class="small muted">Hasil tiap orang = hasil timnya dibagi sesuai jam kerja anggota hari itu. Hanya tim Rebagging.</p>`;
      } else {
        const perBln = [...Data.groupBy(rows, (r) => r.Tanggal.slice(0, 7)).entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
        const waktu = perBln.length > 1 ? perBln.map(([m, rr]) => [bln(m), Data.sum(rr).h]) : [...Data.groupBy(rows, (r) => r.Tanggal).entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([d, rr]) => [fmt.date(d), Data.sum(rr).h]);
        h = `<div class="stat-big">${fmt.ton(S.h)}</div>${bdg(S.h, SP && SP.h, fmt.ton)}${X.belumFinal ? `<p class="small"><span class="badge warn">${fmt.kg(X.belumFinal)} belum Final</span></p>` : ''}
          ${X.perDiv.length ? `<h4>Per divisi</h4><div class="ring-row besar">${cincin(X.perDiv, 96, 15)}<div class="grow">${hbarT(X.perDiv.map(([d, v]) => [d, v, fmt.num(v / (S.h || 1) * 100, 0) + '%']))}</div></div>` : ''}
          <h4>${perBln.length > 1 ? 'Per bulan' : 'Per hari'}</h4>${hbarT(waktu)}
          <h4>Per produk</h4>${hbarT(X.byProd.slice(0, 10).map((p) => [p.produk, p.h]))}${X.byProd.length > 10 ? `<p class="small muted">${X.byProd.length - 10} produk lain ada di "Hasil per produk".</p>` : ''}
          ${X.byTim.length ? `<h4>Per tim</h4>${hbarT(X.byTim.slice(0, 10).map((x) => [x.tim, x.h]))}` : ''}`;
      }
    } else if (k === 'bahan') {
      j = 'Total bahan' + (adaAng ? ' anggota' : '');
      const vB = adaAng ? SA.b : S.b, vH = adaAng ? SA.h : S.h;
      const fg = rows.filter((r) => !r.bb), bb = rows.filter((r) => r.bb), sF = Data.sum(fg), sBb = Data.sum(bb);
      const perP = [...Data.groupBy(rows, (r) => r.Produk).entries()].map(([p, rr]) => [p, Data.sum(rr).b]).sort((a, b) => b[1] - a[1]);
      h = `<div class="stat-big">${fmt.ton(vB)}</div>${bdg(vB, X.pB, fmt.ton)}
        <h4>Bahan dibanding hasil</h4>${hbarT([['Bahan', vB], ['Hasil', vH, vB ? fmt.pct(vH / vB, 1) : '']])}
        ${adaAng ? '<p class="small muted">Porsi bahan anggota = bahan timnya dibagi sesuai porsi hasilnya.</p>' : `<h4>Produk jadi dan bahan baku</h4>
        <div class="table-wrap"><table class="tbl"><thead><tr><th>Jenis</th><th class="n">Bahan</th><th class="n">Hasil</th><th class="n">Porsi</th></tr></thead><tbody>
          <tr><td>Produk jadi</td><td class="n">${fmt.ton(sF.b)}</td><td class="n">${fmt.ton(sF.h)}</td><td class="n">${fmt.pct(sF.b / (S.b || 1), 0)}</td></tr>
          <tr><td>Bahan baku</td><td class="n">${fmt.ton(sBb.b)}</td><td class="n">${fmt.ton(sBb.h)}</td><td class="n">${fmt.pct(sBb.b / (S.b || 1), 0)}</td></tr></tbody></table></div>
        <h4>Per produk</h4>${hbarT(perP.slice(0, 10))}`}`;
    } else if (k === 'loss') {
      j = 'Losses · semua tim';
      const batas = Data.batasLosses();
      const lp = X.byProd.filter((p) => p.b > 0).sort((a, b) => b.pct - a.pct).slice(0, 5).map((p) => [p.produk, p.pct, fmt.kg(p.loss)]);
      const lh = [...Data.groupBy(rows, (r) => r.Tanggal).entries()].map(([d, rr]) => [fmt.date(d), Data.sum(rr).loss]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 5);
      h = `<div class="ring-row besar"><div style="width:170px;flex:none">${gaugeBatas(S.pct, batas)}</div><div><div class="stat-big ${Data.lossBad(S.pct) ? 'bad-t' : ''}">${fmt.pct(S.pct, 3)}</div>
        <p class="small muted" style="margin:0">${fmt.kg(S.loss)} dari ${fmt.ton(S.b)} bahan<br>Batas KPI ${fmt.pct(batas, 1)} · ${Data.lossBad(S.pct) ? '<b class="bad-t">di atas batas</b>' : '<b class="ok-t">dalam batas</b>'}</p></div></div>
        ${bdg(S.pct * 100, SP && SP.b ? SP.pct * 100 : null, (v) => fmt.num(v, 3) + '%')}
        ${lp.length ? `<h4>Produk dengan losses terbesar</h4>${hbarT(lp, (v) => fmt.pct(v, 3))}` : ''}
        ${lh.length ? `<h4>Hari dengan losses terbanyak</h4>${hbarT(lh, (v) => fmt.kg(v))}` : ''}
        <p class="small muted">Losses selalu untuk semua tim, karena dihitung per tim, bukan per orang.</p>`;
    } else if (k === 'capai') {
      j = 'Pencapaian target' + (adaAng ? ' anggota' : '');
      if (adaAng) {
        h = `<div class="stat-big">${SA.capai == null ? '–' : fmt.pct(SA.capai, 1)}</div>${bdg((SA.capai || 0) * 100, X.pC == null ? null : X.pC * 100, (v) => fmt.num(v, 1) + '%')}
          <p class="small muted">Capaian = hasil anggota ÷ target. Target = 4 t × hari kerja (pulang awal dihitung sesuai jam kerja).</p>
          ${hbarT(SA.pilih.map((a, i) => [f.ang[i], a ? a.tot / (Data.TARGET_KG_PER_ORANG * (a.hk || a.hari)) : 0, a ? fmt.ton(a.tot) : '–']), (v) => fmt.pct(v, 1))}`;
      } else {
        const perBln = [...Data.groupBy(rows, (r) => r.Tanggal.slice(0, 7)).entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([m, rr]) => { const x = Data.target(X.all, rr, X.hd, f); return [m, x]; }).filter(([, x]) => x.target);
        h = `<div class="stat-big">${T && T.pct != null ? fmt.pct(T.pct, 1) : '–'}</div>${bdg((T && T.pct || 0) * 100, TP && TP.target ? TP.pct * 100 : null, (v) => fmt.num(v, 1) + '%')}
          <p class="small muted">Capaian = hasil tim Rebagging 4 ton ÷ target. Target = jumlah orang × 4 t per hari (sesuai jam kerja) + lembur 0,5 t per orang per jam.${T && T.target ? ` Periode ini: ${fmt.ton(T.hasil)} ÷ ${fmt.ton(T.target)}.` : ''}</p>
          ${perBln.length ? `<h4>Per bulan</h4><div class="table-wrap"><table class="tbl"><thead><tr><th>Bulan</th><th class="n">Hasil</th><th class="n">Target</th><th class="n">Capaian</th></tr></thead><tbody>
            ${perBln.map(([m, x]) => `<tr><td>${bln(m)}</td><td class="n">${fmt.ton(x.hasil)}</td><td class="n">${fmt.ton(x.target)}</td><td class="n"><b class="g-${Charts.warnaCapai(x.pct)}">${fmt.pct(x.pct, 1)}</b></td></tr>`).join('')}</tbody></table></div>` : ''}`;
      }
    } else if (k === 'masuk') {
      j = 'Bahan masuk · semua';
      const tierKed = Data.groupBy(X.t.tier.filter((x) => !isDel(x)), (x) => x['ID Kedatangan']);
      const truk = X.kedIn.map((kd) => { const tt = tierKed.get(kd.ID) || []; return { kd, kg: tt.reduce((s, x) => s + toNum(x['Berat (kg)']), 0), jb: tt.length }; }).sort((a, b) => (String(a.kd['Tanggal datang']) < String(b.kd['Tanggal datang']) ? 1 : -1));
      const perB = [...Data.groupBy(truk, (x) => prodKey(x.kd.Bahan) || '-').entries()].map(([b, xs]) => [b, xs.reduce((s, x) => s + x.kg, 0), xs.length + ' truk']).sort((a, b) => b[1] - a[1]);
      const pakai = X.terpakai || (() => { const ids = new Set(X.kedIn.map((k) => k.ID)), dm = new Set((X.t.tierDiambil || []).map((x) => x.IDKedatangan + '|' + x.KodeTier)); return X.t.tier.filter((x) => !isDel(x) && ids.has(x['ID Kedatangan']) && (dm.has(x['ID Kedatangan'] + '|' + x['Kode tier']) || String(x.Dikerjakan || '').trim())).reduce((s, x) => s + toNum(x['Berat (kg)']), 0); })();
      h = `<div class="stat-big">${fmt.ton(X.masuk)}</div>${bdg(X.masuk, X.masukP, fmt.ton)}
        <p class="small muted" style="margin:4px 0 0">${X.kedIn.length} truk · sudah dikerjakan ${fmt.ton(pakai)} · sisa ${fmt.ton(X.masuk - pakai)}</p>
        ${X.masuk ? `<div class="gf tumpuk" style="margin-top:8px"><div class="bar"><i style="width:${pakai / X.masuk * 100}%"></i><i class="s" style="width:${(X.masuk - pakai) / X.masuk * 100}%"></i></div><div class="k"><span>Dikerjakan</span><span>Sisa</span></div></div>` : ''}
        ${perB.length ? `<h4>Per bahan</h4>${hbarT(perB.slice(0, 10))}` : ''}
        ${truk.length ? `<h4>Daftar truk</h4><div class="list">${truk.slice(0, 40).map((x) => `<div class="item tap" data-ked="${esc(x.kd.ID)}"><div class="grow"><b>${esc(x.kd.Bahan || '-')}</b><div class="small muted">${fmt.date(String(x.kd['Tanggal datang']).slice(0, 10))} · ${esc(x.kd.Plat || '')} · ${x.jb} JB</div></div><b class="nw">${fmt.kg(x.kg)}</b></div>`).join('')}</div>${truk.length > 40 ? `<p class="small muted">${truk.length - 40} truk lain ada di menu Kedatangan bahan.</p>` : ''}` : ''}`;
    }
    openSheet(`<h3>${esc(j)}</h3><p class="small muted" style="margin:0 0 8px">${esc(sub)}</p><div class="rinc-isi">${h}</div>
      <button class="btn block" style="margin-top:12px" onclick="closeSheet()">Tutup</button>`, (sh) => {
      sh.onclick = (e) => { const kd = e.target.closest('[data-ked]'); if (kd && typeof Prod !== 'undefined' && Prod.kedDetail) { closeSheet(); Prod.kedDetail(kd.dataset.ked); } };
    });
  }

  /** 3.28: rincian satu hari (dari grafik atau peta): per tim/laporan, tekan untuk membuka laporannya. */
  function hariSheet(tgl, all, f) {
    const rs = Data.filterRows(all, { ...f, dari: tgl, sampai: tgl }), S = Data.sum(rs);
    const g = [...Data.groupBy(rs, (r) => (r.IDLaporan || 'lama') + '|' + r.NamaTim + '|' + r.Produk).values()].map((rr) => ({ r: rr[0], ...Data.sum(rr) }));
    openSheet(`<h3>${fmt.date(tgl)}</h3><p class="small muted">${rs.length ? `Hasil ${fmt.kg(S.h)} · bahan ${fmt.kg(S.b)} · losses ${fmt.pct(S.pct, 3)}` : 'Tidak ada rebagging di tanggal ini'}${f.produk ? ' · produk ' + esc(f.produk) : ''}${f.tim ? ' · tim ' + esc(f.tim) : ''}</p>
      ${g.length ? `<div class="list">${g.map((x) => `<div class="item ${x.r.IDLaporan ? 'tap' : ''}" ${x.r.IDLaporan ? `data-lap="${esc(x.r.IDLaporan)}"` : ''}><div class="grow"><b>Tim ${esc(x.r.NamaTim || '-')} · ${esc(x.r.Produk)}</b><div class="small muted">bahan ${fmt.num(x.b)} · hasil ${fmt.num(x.h)}${x.r.IDLaporan ? ' · buka laporan ›' : ' · data lama'}</div></div><span class="badge ${Data.lossBad(x.pct) ? 'bad' : 'ok'}">${fmt.pct(x.pct, 2)}</span></div>`).join('')}</div>` : ''}
      <button class="btn block" style="margin-top:12px" onclick="closeSheet()">Tutup</button>`, (sh) => {
      sh.onclick = (e) => { const l = e.target.closest('[data-lap]'); if (l) { closeSheet(); Lap.detail(l.dataset.lap); } };
    });
  }

  /** Rekap bertingkat: per produk → rincian per tanggal, atau per tanggal → rincian per produk. */
  // 3.22: file "Riwayat Rebagging per Batch <tahun>" (dibuat & diperbarui server setiap malam)
  async function riwayatBatch(ctx, perbarui) {
    if (!navigator.onLine) { toast('Butuh koneksi internet', 'bad'); return; }
    const master = ctx.user.peran === 'MASTER';
    openSheet(`<div class="pdf-load"><div class="pdf-ic">${icon('list')}</div><h3 style="margin:0">${perbarui ? 'Memperbarui riwayat…' : 'Memuat…'}</h3>
      ${perbarui ? '<div class="pdf-bar"><i></i></div><div class="pdf-det">biasanya 20–60 detik, jangan tutup aplikasi</div>' : ''}</div>`);
    try {
      const L = await Api.call('riwayat_batch', perbarui ? { perbarui: true } : {}, { timeout: 300000 });
      closeSheet();
      openSheet(`<h3>Riwayat rebagging per batch</h3>
        <p class="small muted">Satu spreadsheet per tahun. Isinya produk jadi dari laporan Final, semua tim (kolom Tim: Rebagging, Granul, Supply, …), satu baris per batch per tanggal rebagging per tim. Diperbarui otomatis setiap malam (±01.00).</p>
        ${L.length ? L.map((x) => `<div class="item" style="display:block">
            <b>${esc(x.tahun)}</b> · ${fmt.num(x.baris)} baris · bahan ${fmt.kg(x.bahan)} · hasil ${fmt.kg(x.hasil)}
            <div class="small muted">${x.diperbarui ? 'Diperbarui ' + esc(x.diperbarui) : 'Belum diperbarui'}</div>
            ${x.url ? `<a class="btn primary block" style="margin-top:8px" href="${esc(x.url)}" target="_blank" rel="noopener">${icon('list')} Buka file ${esc(x.tahun)}</a>` : ''}</div>`).join('')
          : '<p class="small muted">File belum dibuat. Akan dibuat otomatis malam ini' + (master ? ', atau tekan "Perbarui sekarang".' : '.') + '</p>'}
        ${master ? '<button class="btn block" style="margin-top:10px" id="rwbNow">Perbarui sekarang</button>' : ''}
        <button class="btn block" style="margin-top:10px" onclick="closeSheet()">Tutup</button>`, (sh) => {
        const b = sh.querySelector('#rwbNow'); if (b) b.onclick = () => { closeSheet(); riwayatBatch(ctx, true); };
      });
    } catch (err) { closeSheet(); App.handleError(err); }
  }

  function rekap(rows, S, f) {
    const mode = f.rk === 'tanggal' ? 'tanggal' : 'produk';
    const groupKey = mode === 'produk' ? (r) => r.Produk : (r) => r.Tanggal;
    const subKey = mode === 'produk' ? (r) => r.Tanggal : (r) => r.Produk;
    const groups = [...Data.groupBy(rows, groupKey).entries()].map(([k, rr]) => {
      const subs = [...Data.groupBy(rr, subKey).entries()].map(([sk, sr]) => ({ k: sk, ...Data.sum(sr) }));
      subs.sort((a, b) => (mode === 'produk' ? b.k.localeCompare(a.k) : b.h - a.h));
      const tgl = rr.map((r) => r.Tanggal).sort();
      return { k, ...Data.sum(rr), subs, terakhir: tgl[tgl.length - 1] };
    });
    groups.sort((a, b) => (mode === 'produk' ? b.h - a.h : b.k.localeCompare(a.k)));
    const badge = (x) => `<span class="badge ${Data.lossBad(x.pct) ? 'bad' : 'ok'}">${fmt.pct(x.pct, 3)}</span>`;
    const lbl = (k) => (mode === 'produk' ? esc(k) : fmt.date(k));
    const subLbl = (k) => (mode === 'produk' ? fmt.date(k) : esc(k));
    return `<div class="card-h"><h3>Rekap ${mode === 'produk' ? 'per produk' : 'per tanggal'}</h3>
        <div class="seg sm"><button class="${mode === 'produk' ? 'on' : ''}" data-rkmode="produk">Per produk</button><button class="${mode === 'tanggal' ? 'on' : ''}" data-rkmode="tanggal">Per tanggal</button></div></div>
      <input class="input" data-rkq placeholder="${mode === 'produk' ? 'Cari produk, mis. 10/15' : 'Cari tanggal, mis. 2026-12-0 atau 10 Des'}" style="margin-bottom:8px">
      <p class="small muted" style="margin:0 0 8px">Ketuk baris untuk melihat rincian ${mode === 'produk' ? 'tanggal rebagging' : 'produk'}.</p>
      <div class="table-wrap" id="rkWrap"><table class="tbl rk"><thead><tr><th>${mode === 'produk' ? 'Produk' : 'Tanggal'}</th><th class="n">Bahan</th><th class="n">Hasil</th><th class="n">Losses</th></tr></thead><tbody>
      <tr class="tot tot-top"><td><b>Total</b><div class="small muted">${groups.length} ${mode === 'produk' ? 'produk' : 'hari'}</div></td><td class="n"><b>${fmt.num(S.b)}</b></td><td class="n"><b>${fmt.num(S.h)}</b></td><td class="n"><b>${fmt.pct(S.pct, 3)}</b><div class="small muted">${fmt.num(S.loss)} kg</div></td></tr>
      ${groups.map((g) => `<tr class="rk-row" data-rk="${esc(g.k)}" data-lbl="${esc(mode === 'tanggal' ? fmt.date(g.k) : '')}"><td><b>${lbl(g.k)}</b>
            <div class="small muted">${mode === 'produk' ? `${g.subs.length} hari · terakhir ${fmt.date(g.terakhir)}` : `${g.subs.length} produk`}</div></td>
          <td class="n">${fmt.num(g.b)}</td><td class="n">${fmt.num(g.h)}</td><td class="n">${badge(g)}<div class="small muted">${fmt.num(g.loss)} kg</div></td></tr>
        ${g.subs.map((x) => `<tr class="rk-sub" data-of="${esc(g.k)}" hidden><td>${subLbl(x.k)}</td>
          <td class="n">${fmt.num(x.b)}</td><td class="n">${fmt.num(x.h)}</td><td class="n">${badge(x)}</td></tr>`).join('')}`).join('')}
      </tbody></table></div>`;
  }

  function downloadCSV(rows, f) {
    const head = ['Tanggal', 'Produk', 'Tim', 'Bahan (kg)', 'Hasil (kg)', 'Losses (kg)', 'Sumber'];
    const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [head.join(';')].concat(rows.map((r) => [r.Tanggal, q(r.Produk), q(r.NamaTim), r.bahan, r.hasil, r.bahan - r.hasil + (r.excess || 0), r.src].join(';')));
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `rebagging_${f.dari}_${f.sampai}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ================================================================ STOK
  async function stok(el, ctx) {
    const t = await DB.tables(TABLES);
    const tab = ctx.query.tab || 'bahan';
    const bahan = Data.stokBahan(t);
    const prod = Data.stokProduksi(t);
    const totB = bahan.reduce((s, x) => s + x.saldo, 0), totP = prod.reduce((s, x) => s + x.saldo, 0);
    // 3.7.0: simpanan bahan (sisa < 1 sak) yang belum dipakai; Master bisa menghapus → jadi losses
    const pend = (await DB.all('outbox')).filter((x) => x.status === 'menunggu');
    const simp = Data.simpanan(t, pend);
    const isMaster = ctx.user.peran === 'MASTER';
    const saldoEx = Data.pakaiSaldo() ? Object.values(Data.rebagRows({ ...t, rebaggingLog: [] }).saldo) : [];   // 3.15
    const exBy = {}; saldoEx.forEach((x) => { exBy[x.bahan] = x.saldo; });   // 3.17: badge "perlu pembersihan"

    el.innerHTML = `<div class="view">
      <div class="view-head"><h1>Stok</h1><p>Dihitung otomatis dari transaksi · tidak bisa diedit manual</p></div>
      <div class="stats">
        <div class="stat"><div class="lbl">Saldo bahan baku</div><div class="val">${fmt.ton(totB)}</div><div class="sub">${bahan.length} jenis bahan</div></div>
        <div class="stat"><div class="lbl">Produksi menunggu rebagging</div><div class="val">${fmt.ton(totP)}</div><div class="sub">${prod.reduce((s, x) => s + x.sisaBatch, 0)} batch tersisa</div></div>
      </div>
      <div class="seg" style="margin-bottom:12px">
        <button class="${tab === 'bahan' ? 'on' : ''}" data-tab="bahan">Bahan baku</button>
        <button class="${tab === 'produksi' ? 'on' : ''}" data-tab="produksi">Produksi</button>
        <button class="${tab === 'simpanan' ? 'on' : ''}" data-tab="simpanan">Simpanan${simp.length + saldoEx.length ? ` (${simp.length + saldoEx.length})` : ''}</button>
      </div>
      ${tab === 'simpanan' ? `<div class="card">
        ${simp.length ? `<div class="list" data-more>${simp.map((x) => `<div class="item"><div class="ic">${icon('box')}</div>
          <div class="body"><div class="t">${esc(x.produk)} · <b>${fmt.kg(x.sisa)}</b></div><div class="s">disimpan ${fmt.date(x.tanggal)} · Tim ${esc(x.tim)}${x.sisa < x.simpan ? ` · awal ${fmt.kg(x.simpan)}` : ''}</div></div>
          ${isMaster ? `<div class="r"><button class="btn sm" data-hapus="${esc(x.id)}" data-lbl="${esc(x.produk + ' ' + fmt.kg(x.sisa))}">${icon('trash')} Hapus</button></div>` : ''}</div>`).join('')}</div>`
          : emptyState('box', 'Tidak ada simpanan', 'Sisa bahan di bawah 1 sak yang ditulis "Disimpan" di laporan akan muncul di sini.')}
        ${Data.pakaiSaldo() ? `<h3 style="margin:16px 0 6px">Saldo excess bahan baku</h3>
          ${saldoEx.length ? `<div class="list" data-more>${saldoEx.map((x) => `<div class="item"><div class="ic">${icon('box')}</div>
            <div class="body"><div class="t">${esc(x.bahan)} · <b>${fmt.kg(x.saldo)}</b></div><div class="s">sejak ${fmt.date(x.sejak)} · menutup losses ${esc(x.bahan)} berikutnya</div></div>
            ${isMaster ? `<div class="r"><button class="btn sm" data-bersih="${esc(x.bahan)}">Pembersihan</button></div>` : ''}</div>`).join('')}</div>`
            : '<p class="small muted">Tidak ada saldo excess.</p>'}
          <p class="small muted" style="margin:6px 0 12px">Excess bahan baku (hasil lebih dari bahan) disimpan sebagai saldo per nama bahan dan menutup losses bahan yang sama di hari berikutnya. Hanya terlihat oleh Master dan Captain. Saldo kembali 0 saat pembersihan area kadar itu dan saat ganti tahun.</p>` : ''}
        <p class="small muted" style="margin:10px 0 0">Simpanan dipakai di laporan berikutnya lewat "Simpanan dipakai". Simpanan belum dihitung losses. ${isMaster ? 'Jika dihapus, seluruh sisanya dihitung sebagai losses pada tanggal penghapusan.' : 'Hanya Master yang bisa menghapus simpanan.'}</p>
      </div>` : tab === 'bahan' ? `<div class="card">
        ${bahan.length ? (() => {   // 3.17: hanya stok yang masih tersedia; yang habis di balik tombol, minus tetap tampil
          const head = `<thead><tr><th>Bahan</th><th class="n">Masuk</th><th class="n">Keluar</th><th class="n">Saldo</th><th class="n">JB sisa</th><th>Datang terakhir</th></tr></thead>`;
          const row = (s) => `<tr class="tap" data-bahan="${esc(s.bahan)}"><td><b>${esc(s.bahan)}</b> <span class="small muted">›</span><div class="small muted">${s.truk} truk${s.saldo < -0.5 ? ' · <span class="badge bad">perlu dicek</span>' : ''}${Math.abs(s.saldo) <= 0.5 && exBy[s.bahan] ? ' · <span class="badge warn">habis · perlu pembersihan</span>' : ''}</div></td><td class="n">${fmt.num(s.masuk)}</td><td class="n">${fmt.num(s.keluar)}</td>
            <td class="n"><b>${fmt.num(s.saldo)}</b></td><td class="n">${s.jbMasuk - s.jbKeluar}</td><td>${fmt.date(s.terakhir)}</td></tr>`;
          const ada = bahan.filter((s) => Math.abs(s.saldo) > 0.5), habis = bahan.filter((s) => Math.abs(s.saldo) <= 0.5);
          return `${ada.length ? `<div class="table-wrap"><table class="tbl">${head}<tbody>${ada.map(row).join('')}</tbody></table></div>` : '<p class="small muted">Semua bahan baku sudah habis.</p>'}
            ${habisBox(habis.length, `<div class="table-wrap"><table class="tbl">${head}<tbody>${habis.map(row).join('')}</tbody></table></div>`)}`; })() : emptyState('truck', 'Belum ada kedatangan bahan', 'Stok muncul setelah ada input kedatangan.')}
        <p class="small muted" style="margin:10px 0 0">Ketuk nama bahan untuk melihat kedatangan dan riwayat pemakaian. Masuk = berat tier dari Kedatangan. Keluar = tier yang diambil di laporan harian (TierDiambil / kolom Dikerjakan) + blok "Bahan baku" dengan nama sama. Satuan kg.</p>
      </div>` : `<div class="card">
        ${prod.length ? Charts.hbars(prod.filter((p) => p.saldo > 0.5).slice(0, 12).map((p) => ({ label: p.produk, value: p.saldo, sub: `${p.sisaBatch} dari ${p.batch} batch belum habis` }))) +
          (() => {   // 3.17: hanya yang masih tersisa
            const head = `<thead><tr><th>Produk</th><th class="n">Produksi (lolos QC)</th><th class="n">Sudah direbagging</th><th class="n">Sisa</th></tr></thead>`;
            const row = (s) => `<tr class="tap" data-prod="${esc(s.produk)}"><td><b>${esc(s.produk)}</b> <span class="small muted">›</span>${s.saldo < -0.5 ? ' <span class="badge bad">perlu dicek</span>' : ''}</td><td class="n">${fmt.num(s.masuk)}</td><td class="n">${fmt.num(s.keluar)}</td><td class="n"><b>${fmt.num(s.saldo)}</b></td></tr>`;
            const ada = prod.filter((s) => Math.abs(s.saldo) > 0.5), habis = prod.filter((s) => Math.abs(s.saldo) <= 0.5);
            return `<div class="table-wrap" style="margin-top:12px"><table class="tbl">${head}<tbody>${ada.map(row).join('')}</tbody></table></div>
              ${habisBox(habis.length, `<div class="table-wrap"><table class="tbl">${head}<tbody>${habis.map(row).join('')}</tbody></table></div>`)}`; })()
          : emptyState('layers', 'Belum ada data produksi', 'Data diambil dari tab Produksi.')}
        <p class="small muted" style="margin:10px 0 0">Ketuk nama produk untuk melihat batch dan riwayat rebagging. Produksi = Qtt batch SB dan FG sak sementara yang tidak reject (termasuk menunggu QC). Sudah direbagging = jumlah yang diambil laporan per ID batch, termasuk kolom Rebagging aplikasi A. FG sak baru tidak dihitung karena tidak perlu rebagging. Satuan kg.</p>
      </div>`}
    </div>`;
    // 3.18: dari Beranda (panel stok) langsung membuka rincian satu produk / kadar, sekali saja
    if (ctx.query.buka) { const nm = ctx.query.buka; history.replaceState(null, '', '#/stok?tab=' + tab); if (tab === 'bahan') riwayatBahan(t, nm); else riwayatProduk(t, nm); }
    el.onclick = async (e) => {
      const b = e.target.closest('[data-tab]'); if (b) { location.hash = '#/stok?tab=' + b.dataset.tab; return; }
      const pr = e.target.closest('[data-prod]'); if (pr) return riwayatProduk(t, pr.dataset.prod);
      const bh = e.target.closest('[data-bahan]'); if (bh) return riwayatBahan(t, bh.dataset.bahan);
      const bs = e.target.closest('[data-bersih]');
      if (bs && isMaster) return pembersihan(t, bs.dataset.bersih);
      const h = e.target.closest('[data-hapus]');
      if (h && isMaster) {
        if (!(await confirmSheet('Hapus simpanan?', `${h.dataset.lbl} akan dihitung sebagai losses hari ini. Tidak bisa dibatalkan.`, 'Hapus jadi losses', true))) return;
        await Sync.enqueue('simpanan_hapus', { IDBlokAsal: h.dataset.hapus, Alasan: 'dijadikan losses' }, `Hapus simpanan ${h.dataset.lbl}`);
        toast('Simpanan dihapus · dihitung losses', 'ok'); App.refreshView();
      }
    };
  }

  // ================================================================ 3.7.2 RIWAYAT
  /** Asal setiap blok laporan: { tanggal, tim, divisi, IDLaporan, status, hasil } */
  function asalBlok(t) {
    const lap = {}; t.laporan.forEach((l) => { lap[l.IDLaporan] = l; });
    const tim = {}; t.tim.forEach((x) => { tim[x.IDTim] = x; });
    const m = {};
    t.blok.forEach((b) => { const tm = tim[b.IDTim]; if (!tm) return; const l = lap[tm.IDLaporan]; if (!l) return;
      m[b.IDBlok] = { tanggal: String(l.Tanggal || '').slice(0, 10), tim: tm.NamaTim || '-', divisi: Data.divisiOf(tm, l), IDLaporan: l.IDLaporan, l,
        hasil: b.ProdukHasil && prodKey(b.ProdukHasil) !== prodKey(b.Produk) ? prodKey(b.ProdukHasil) : '' }; });
    return m;
  }
  const riwayatRow = (r) => `<div class="item ${r.id ? 'tap' : ''}" ${r.id ? `data-lap="${esc(r.id)}"` : ''}>
      <div class="body"><div class="t">${r.tanggal ? fmt.date(r.tanggal) : '<span class="muted">tanpa tanggal</span>'} · ${esc(r.judul)}</div><div class="s">${r.sub}</div></div>
      <div class="r"><b class="num">${fmt.num(r.qtt)}</b>${r.badge || ''}</div></div>`;
  /** 3.8.1: riwayat dikelompokkan per tanggal; ketuk tanggal untuk membuka rinciannya. */
  function perTanggal(rows) {   // 3.16: dikelompokkan per bulan (bulan terbaru terbuka, 5 hari + Tampilkan lagi)
    const g = Data.groupBy(rows, (r) => r.tanggal || '');
    const keys = [...g.keys()].sort((a, b) => (!a ? 1 : !b ? -1 : b.localeCompare(a)));
    const days = keys.map((k, i) => ({ k, i, rr: g.get(k) }));
    const dayHtml = ({ k, i, rr }) => { const tim = new Set(rr.filter((r) => r.id).map((r) => r.judul)).size;
      return `<div class="item tap" data-tgl="${i}"><div class="body"><div class="t">${k ? fmt.date(k) : '<span class="muted">tanpa tanggal</span>'}</div>
          <div class="s">${tim ? tim + ' tim · ' : ''}${rr.length} catatan</div></div>
          <div class="r"><b class="num">${fmt.num(rr.reduce((a, r) => a + r.qtt, 0))}</b> <span class="small muted" data-pan="${i}">›</span></div></div>
        <div data-tgld="${i}" hidden style="padding-left:12px;border-left:3px solid var(--line)">${rr.map(riwayatRow).join('')}</div>`; };
    return perBulanHtml(days, (d) => d.k, dayHtml, (xs) => `${xs.length} hari · ${fmt.num(xs.reduce((a, d) => a + d.rr.reduce((b, r) => b + r.qtt, 0), 0))} kg`);
  }
  function bukaRiwayat(html, extra) {
    openSheet(html, (sh) => {
      if (extra) extra(sh);
      sh.addEventListener('click', (e) => {
        const tg = e.target.closest('[data-tgl]');
        if (tg) { const d = sh.querySelector(`[data-tgld="${tg.dataset.tgl}"]`); d.hidden = !d.hidden; const p = sh.querySelector(`[data-pan="${tg.dataset.tgl}"]`); if (p) p.textContent = d.hidden ? '›' : '⌄'; return; }
        const x = e.target.closest('[data-lap]'); if (x) { closeSheet(); setTimeout(() => Lap.detail(x.dataset.lap), 50); return; }
        const tb = e.target.closest('[data-rtab]');
        if (tb) { sh.querySelectorAll('[data-rtab]').forEach((b) => b.classList.toggle('on', b === tb)); sh.querySelectorAll('[data-rpane]').forEach((p) => { p.hidden = p.dataset.rpane !== tb.dataset.rtab; }); }
        if (e.target.closest('[data-a=close]')) closeSheet();
      });
    });
  }
  /** Stok → Produksi → produk: daftar batch + riwayat rebagging (kapan, tim, qtt, batch asal). */
  function riwayatProduk(t, P) {
    const bs = Data.batches(t).filter((b) => b.produk === P && b.qc !== 'REJECT' && (b.jenis !== 'FG_BARU' || b.perluRebag) && b.asal !== 'DIALIHKAN').sort((a, b) => b.tanggal.localeCompare(a.tanggal));
    const byId = {}; bs.forEach((b) => { byId[b.id] = b; });
    const asal = asalBlok(t);
    const rows = (t.batchDiambil || []).filter((x) => byId[x.IDBatch] && String(x.Hitung).toUpperCase() !== 'TIDAK').map((x) => {
      const b = byId[x.IDBatch], a = asal[x.IDBlok];
      const bl = `batch ${fmt.date(b.tanggal)} ${esc(b.sl || b.line)}`;
      if (!a) return { bid: x.IDBatch, tanggal: '', judul: 'data lama aplikasi A', sub: bl, qtt: toNum(x.QttDiambil), sort: b.tanggal };
      return { bid: x.IDBatch, tanggal: a.tanggal, sort: a.tanggal, id: a.IDLaporan, judul: `Tim ${a.tim}${a.divisi !== Data.UTAMA ? ' · ' + a.divisi : ''}`, qtt: toNum(x.QttDiambil),
        sub: `${bl}${a.hasil ? ` · jadi <b>${esc(a.hasil)}</b>` : ''}`, badge: `<div>${Views.statusBadge(a.l)}</div>` };
    }).sort((a, b) => b.sort.localeCompare(a.sort));
    const masuk = bs.reduce((s, b) => s + b.qtt, 0), keluar = bs.reduce((s, b) => s + Math.min(b.ambil, b.qtt), 0);
    // 3.16: riwayat kedatangan curah (batch CRH) per tanggal: berapa masuk, sisa, dan laporan yang memakainya
    const crh = bs.filter((b) => /^CRH/i.test(String(b.sl || b.line || '')));
    const gK = Data.groupBy(crh, (b) => b.tanggal || '');
    const pakaiDari = {}; rows.forEach((x) => { (pakaiDari[x.bid] = pakaiDari[x.bid] || []).push(x); });
    const kDays = [...gK.keys()].sort((a, b) => b.localeCompare(a)).map((k, j) => ({ k, i: 1000 + j, bb: gK.get(k) }));
    const kDay = ({ k, i, bb }) => { const sisa = bb.reduce((a, b) => a + b.sisa, 0), pk = bb.flatMap((b) => pakaiDari[b.id] || []);
      return `<div class="item tap" data-tgl="${i}"><div class="body"><div class="t">${fmt.date(k)}</div><div class="s">CRH · ${bb.length} batch${bb.some((b) => b.status === 'Menunggu QC') ? ' · ada yang menunggu QC' : ''}</div></div>
        <div class="r"><b class="num">${fmt.num(bb.reduce((a, b) => a + b.qtt, 0))}</b><div class="small muted">${sisa > 0.0001 ? 'sisa ' + fmt.num(sisa) : 'habis'}</div> <span class="small muted" data-pan="${i}">›</span></div></div>
        <div data-tgld="${i}" hidden style="padding-left:12px;border-left:3px solid var(--line)">
          ${bb.map((b) => `<div class="item"><div class="body"><div class="t">${esc(b.sl || b.line)}</div><div class="s">${esc(b.status)}</div></div><div class="r"><b class="num">${fmt.num(b.qtt)}</b><div class="small muted">sisa ${fmt.num(b.sisa)}</div></div></div>`).join('')}
          ${pk.length ? `<div class="small" style="font-weight:700;color:#B07A1F;margin:8px 0 2px">DIPAKAI DARI KEDATANGAN INI</div>${pk.map(riwayatRow).join('')}` : ''}</div>`; };
    bukaRiwayat(`<h3>${esc(P)}</h3>
      <div class="row3 small" style="margin-bottom:10px"><div><div class="muted">Masuk</div><b class="num">${fmt.kg(masuk)}</b></div><div><div class="muted">Direbagging</div><b class="num">${fmt.kg(keluar)}</b></div><div><div class="muted">Sisa</div><b class="num">${fmt.kg(masuk - keluar)}</b></div></div>
      <div class="seg" style="margin-bottom:10px"><button class="on" data-rtab="r">Rebagging (${rows.length})</button>${crh.length ? `<button data-rtab="k">Kedatangan curah (${kDays.length})</button>` : ''}<button data-rtab="b">Batch (${bs.length})</button></div>
      <div data-rpane="r" style="max-height:55vh;overflow:auto">${rows.length ? perTanggal(rows) : '<p class="small muted">Belum ada rebagging.</p>'}</div>
      ${crh.length ? `<div data-rpane="k" hidden style="max-height:55vh;overflow:auto">${perBulanHtml(kDays, (d) => d.k, kDay, (xs) => `${xs.length} hari masuk · ${fmt.num(xs.reduce((a, d) => a + d.bb.reduce((b, x) => b + x.qtt, 0), 0))} kg`)}</div>` : ''}
      <div data-rpane="b" hidden style="max-height:55vh;overflow:auto">${(() => { const row = (b) => `<div class="item"><div class="body"><div class="t">${fmt.date(b.tanggal)} · ${esc(b.sl || b.line)}</div>
        <div class="s">${esc(b.jenisLabel)} · qtt ${fmt.num(b.qtt)} · diambil ${fmt.num(b.ambil)}</div></div><div class="r"><b class="num">${fmt.num(b.sisa)}</b><div><span class="badge ${b.sisa > 0.0001 ? 'warn' : 'ok'}">${esc(b.status)}</span></div></div></div>`;
        const ada = bs.filter((b) => Math.abs(b.sisa) > 0.0001), habis = bs.filter((b) => Math.abs(b.sisa) <= 0.0001);   // 3.17
        return `${ada.length ? `<div class="list" data-more>${ada.map(row).join('')}</div>` : '<p class="small muted">Tidak ada batch yang masih bersisa.</p>'}${habisBox(habis.length, `<div class="list" data-more>${habis.map(row).join('')}</div>`)}`; })()}</div>
      <p class="small muted">Ketuk tanggal untuk melihat rinciannya, lalu ketuk rincian untuk membuka laporannya.</p>
      <button class="btn block" data-a="close">Tutup</button>`);
  }
  /** Stok → Bahan baku → bahan: kedatangan + riwayat pemakaian JB/tier per laporan. */
  function riwayatBahan(t, B) {
    const ked = t.kedatangan.filter((k) => !isDel(k) && (prodKey(k.Bahan) || '-') === B).sort((a, b) => String(b['Tanggal datang']).localeCompare(String(a['Tanggal datang'])));
    const kedIds = new Set(ked.map((k) => k.ID));
    const taken = new Set((t.tierDiambil || []).map((x) => x.IDKedatangan + '|' + x.KodeTier));
    const tiers = t.tier.filter((x) => !isDel(x) && kedIds.has(x['ID Kedatangan']));
    const asal = asalBlok(t);
    const grup = new Map();
    (t.tierDiambil || []).filter((x) => (prodKey(x.Bahan) || '-') === B || kedIds.has(x.IDKedatangan)).forEach((x) => {
      const g = grup.get(x.IDBlok) || { kode: [], qtt: 0 }; g.kode.push(x.KodeTier); g.qtt += toNum(x.Berat); grup.set(x.IDBlok, g); });
    const rows = [...grup.entries()].map(([id, g]) => { const a = asal[id];
      const sub = `${g.kode.length} JB · ${esc(g.kode.join(', '))}`;
      return a ? { tanggal: a.tanggal, sort: a.tanggal, id: a.IDLaporan, judul: `Tim ${a.tim}${a.divisi !== Data.UTAMA ? ' · ' + a.divisi : ''}`, qtt: g.qtt, sub, badge: `<div>${Views.statusBadge(a.l)}</div>` }
        : { tanggal: '', sort: '', judul: 'data lama', qtt: g.qtt, sub }; });
    tiers.forEach((x) => { const dk = String(x.Dikerjakan || '').trim();
      if (dk && !taken.has(x['ID Kedatangan'] + '|' + x['Kode tier'])) rows.push({ tanggal: dk.slice(0, 10), sort: dk.slice(0, 10), judul: 'dikerjakan (aplikasi lama)', qtt: toNum(x['Berat (kg)']), sub: `JB ${esc(x['Kode tier'])}` }); });
    rows.sort((a, b) => b.sort.localeCompare(a.sort));
    const s = Data.stokBahan(t).find((x) => x.bahan === B) || { masuk: 0, keluar: 0, saldo: 0 };
    const bersihList = (t.pembersihan || []).filter((p) => prodKey(p.Bahan) === B).sort((a, b) => String(b.Tanggal).localeCompare(String(a.Tanggal)));
    const sisaKed = (k) => tiers.filter((x) => x['ID Kedatangan'] === k.ID && !taken.has(k.ID + '|' + x['Kode tier']) && !String(x.Dikerjakan || '').trim()).length;
    const kedRow = (k) => { const ts = tiers.filter((x) => x['ID Kedatangan'] === k.ID);
      const sisa = ts.filter((x) => !taken.has(k.ID + '|' + x['Kode tier']) && !String(x.Dikerjakan || '').trim());
      return `<div class="item tap" data-ked="${esc(k.ID)}" style="cursor:pointer"><div class="body"><div class="t">${fmt.date(k['Tanggal datang'])}${k.Plat ? ' · ' + esc(k.Plat) : ''} <span class="small muted">›</span></div>
        <div class="s">${ts.length} JB · ${fmt.kg(ts.reduce((a, x) => a + toNum(x['Berat (kg)']), 0))}${k.Status ? ' · ' + esc(k.Status) : ''}</div></div>
        <div class="r"><b class="num">${fmt.num(sisa.reduce((a, x) => a + toNum(x['Berat (kg)']), 0))}</b><div class="small muted">${sisa.length} JB sisa</div></div></div>`; };
    bukaRiwayat(`<h3>${esc(B)}</h3>
      <div class="row3 small" style="margin-bottom:10px"><div><div class="muted">Masuk</div><b class="num">${fmt.kg(s.masuk)}</b></div><div><div class="muted">Keluar</div><b class="num">${fmt.kg(s.keluar)}</b></div><div><div class="muted">Saldo</div><b class="num">${fmt.kg(s.saldo)}</b></div></div>
      <div class="seg" style="margin-bottom:10px"><button class="on" data-rtab="r">Riwayat pemakaian (${rows.length})</button><button data-rtab="b">Kedatangan (${ked.length})</button></div>
      <div data-rpane="r" style="max-height:55vh;overflow:auto">${rows.length ? perTanggal(rows) : '<p class="small muted">Belum ada pemakaian.</p>'}</div>
      <div data-rpane="b" hidden style="max-height:55vh;overflow:auto">${(() => { const ada = ked.filter((k) => sisaKed(k) > 0), habis = ked.filter((k) => !sisaKed(k));   // 3.17
        return `${ada.length ? `<div class="list" data-more>${ada.map(kedRow).join('')}</div>` : `<p class="small muted">${ked.length ? 'Semua kedatangan sudah habis.' : 'Tidak ada kedatangan.'}</p>`}${habisBox(habis.length, `<div class="list" data-more>${habis.map(kedRow).join('')}</div>`)}`; })()}</div>
      ${bersihList.length ? `<h4 style="margin:12px 0 4px">Pembersihan area</h4><div class="list">${bersihList.map((p) => { const z = totBersih(t, B, p); return `<div class="item"><div class="body"><div class="t">${fmt.date(p.Tanggal)} · sisa fisik ${fmt.kg(p.SisaFisik)}</div>
        <div class="s"><b>${esc(z)}</b></div>
        <div class="s">stok aplikasi ${fmt.kg(p.StokAplikasi)}${toNum(p.TierDitutup) ? ` · ${fmt.num(p.TierDitutup)} JB ditutup` : ''} · penyesuaian ${fmt.kg(p.Penyesuaian)}${p.Keterangan ? ' · ' + esc(p.Keterangan) : ''}</div></div>
        <div class="r"><b class="num">${toNum(p.Bersih) >= 0 ? '+' : '−'}${fmt.num(Math.abs(toNum(p.Bersih)))}</b><div class="small muted">${toNum(p.Bersih) >= 0 ? 'excess' : 'losses'} bersih</div></div></div>`; }).join('')}</div>` : ''}
      <p class="small muted">Ketuk tanggal untuk melihat rinciannya, lalu ketuk rincian untuk membuka laporannya.</p>
      ${App.ctx.user.peran === 'MASTER' ? `<button class="btn block" data-bersih="${esc(B)}" style="margin-bottom:8px">Pembersihan area ${esc(B)}</button>` : ''}
      <button class="btn block" data-a="close">Tutup</button>`, (sh) => sh.addEventListener('click', (e) => { const b = e.target.closest('[data-bersih]'); if (b) { closeSheet(); setTimeout(() => pembersihan(t, B), 50); return; }
      const kd = e.target.closest('[data-ked]'); if (kd) { closeSheet(); setTimeout(() => Prod.kedDetail(kd.dataset.ked), 50); } }));   // 3.25: rincian tier dari Stok
  }

  /** 3.17.3: ringkasan periode satu pembersihan. Data tersimpan dipakai bila ada; pembersihan lama dihitung ulang dari laporan. */
  function totBersih(t, B, p) {
    const d10 = (v) => String(v || '').slice(0, 10);
    const sx = (v) => (v >= 0 ? 'Excess ' : 'Losses ') + fmt.num(Math.abs(v));
    let n, b, h, a, z;
    if (String(p.TotalBahan ?? '') !== '') { n = toNum(p.JumlahLaporan); b = toNum(p.TotalBahan); h = toNum(p.TotalHasil); a = d10(p.Dari); z = d10(p.Sampai); }
    else { const r = Data.sejakBersih(t, B, d10(p.Tanggal)); n = r.n; b = r.b; h = r.h; a = r.awal; z = r.akhir; }
    return `${Data.periodeTeks(a, z)} · ${n} laporan · Bahan ${fmt.num(b)} · Hasil ${fmt.num(h)} · ${sx(h - b)}`;
  }

  /** 3.17: pembersihan area satu kadar (Master). Mini opname: sisa fisik dibanding stok aplikasi, saldo excess kembali 0. */
  const BESAR = 1000;   // 3.13.2: menutup ≥ 1 ton stok aplikasi → peringatan tambahan (kasus 53 JB ZNCU 7/4)
  function pembersihan(t, B) {
    const s = Data.stokBahan(t).find((x) => x.bahan === B) || { saldo: 0, jbMasuk: 0, jbKeluar: 0 };
    const r = Data.sejakBersih(t, B), stok = Math.round(s.saldo * 1000) / 1000, jb = s.jbMasuk - s.jbKeluar;
    const tanda = (v) => (v >= 0 ? 'Excess ' : 'Losses ') + fmt.kg(Math.abs(v));
    openSheet(`<h3>Pembersihan area · ${esc(B)}</h3>
      <p class="small muted">Lakukan saat kadar ini selesai dikerjakan dan area sudah dibersihkan. Hasilnya dicatat permanen dan saldo excess ${esc(B)} kembali 0.</p>
      <div class="row3 small" style="margin:8px 0"><div><div class="muted">Stok aplikasi</div><b class="num">${fmt.kg(stok)}</b><div class="muted">${jb} JB sisa</div></div>
        <div><div class="muted">Excess sejak ${r.last ? fmt.date(r.last) : 'awal tahun'}</div><b class="num">${fmt.kg(r.ex)}</b></div>
        <div><div class="muted">Losses sejak ${r.last ? fmt.date(r.last) : 'awal tahun'}</div><b class="num">${fmt.kg(r.ls)}</b></div></div>
      <p class="small" style="margin:4px 0 8px"><b>${esc(Data.periodeTeks(r.awal, r.akhir))} · ${r.n} laporan · Bahan ${fmt.num(r.b)} · Hasil ${fmt.num(r.h)} · ${r.h - r.b >= 0 ? 'Excess' : 'Losses'} ${fmt.num(Math.abs(r.h - r.b))}</b></p>
      ${r.saldo > 0.5 ? `<p class="small">Saldo excess saat ini <b>${fmt.kg(r.saldo)}</b> (sejak ${fmt.date(r.sejak)}).</p>` : ''}
      <div class="field"><label>Tanggal pembersihan</label><input class="input" type="date" id="pbTgl" value="${todayISO()}"></div>
      <div class="field"><label>Sisa fisik di area (kg)</label><input class="input" type="number" inputmode="decimal" id="pbFisik" placeholder="0 jika area sudah kosong"></div>
      ${jb > 0 ? `<label style="display:flex;gap:8px;align-items:center;margin-bottom:14px"><input type="checkbox" id="pbTutup" checked> Tutup ${jb} JB yang masih tercatat sisa (dianggap sudah habis)</label>` : ''}
      <div class="field"><label>Keterangan</label><input class="input" id="pbKet" placeholder="wajib bila sisa fisik berbeda"></div>
      <div class="card" id="pbHasil" style="margin-top:10px;padding:10px"></div>
      <button class="btn primary block" id="pbOk" style="margin-top:10px">Simpan pembersihan</button>
      <button class="btn block" style="margin-top:8px" onclick="closeSheet()">Batal</button>`, (sh) => {
      const hitung = () => {
        const v = sh.querySelector('#pbFisik').value, f = toNum(v), sel = f - stok, bersih = r.ex - r.ls + sel;
        sh.querySelector('#pbHasil').innerHTML = v === '' ? '<span class="small muted">Isi sisa fisik untuk melihat hasilnya.</span>'
          : `<div class="small">Selisih fisik − aplikasi: <b>${sel >= 0 ? '+' : '−'}${fmt.kg(Math.abs(sel))}</b>${sel > 0.5 ? ' (temuan, menambah stok)' : sel < -0.5 ? ' (tidak ada di area)' : ''}</div>
             <div style="margin-top:4px">Hasil bersih ${esc(B)}: <b>${tanda(bersih)}</b></div>
             ${-sel >= BESAR ? `<div class="banner bad" style="margin:8px 0 0">${icon('alert')}<span><b>Stok yang ditutup besar: ${fmt.kg(-sel)}${jb > 0 ? ` (${jb} JB)` : ''}.</b> Jumlah ini menjadi losses. Pastikan ${esc(B)} memang sudah habis direbagging dan area sudah kosong. Bila masih ada JB di area, hitung dulu sisanya.</span></div>` : ''}`;
        const ok = sh.querySelector('#pbOk'); if (ok.dataset.yakin && ok.dataset.yakin !== v) { delete ok.dataset.yakin; ok.textContent = 'Simpan pembersihan'; ok.classList.remove('danger'); ok.classList.add('primary'); }
      };
      sh.querySelector('#pbFisik').addEventListener('input', hitung); hitung();
      sh.querySelector('#pbOk').onclick = async () => {
        const v = sh.querySelector('#pbFisik').value, ket = sh.querySelector('#pbKet').value.trim(), tgl = sh.querySelector('#pbTgl').value;
        if (v === '' || toNum(v) < 0) return toast('Isi sisa fisik (0 jika area sudah kosong)', 'bad');
        if (Math.abs(toNum(v) - stok) >= 0.5 && !ket) return toast('Keterangan wajib bila sisa fisik berbeda dengan stok aplikasi', 'bad');
        if (!tgl) return toast('Isi tanggal pembersihan', 'bad');
        const tutup = !!sh.querySelector('#pbTutup')?.checked;
        const ok = sh.querySelector('#pbOk');   // 3.13.2: stok besar yang ditutup perlu tekan dua kali
        if (stok - toNum(v) >= BESAR && ok.dataset.yakin !== v) { ok.dataset.yakin = v; ok.textContent = `Ya, tutup ${fmt.kg(stok - toNum(v))} sebagai losses`; ok.classList.add('danger'); ok.classList.remove('primary'); return toast('Stok yang ditutup besar. Periksa lagi, lalu tekan tombol sekali lagi.', 'bad'); }
        await Sync.enqueue('pembersihan', { Tanggal: tgl, Bahan: B, SisaFisik: toNum(v), TutupTier: tutup, Keterangan: ket, StokAplikasi: stok,
          ExcessSejak: Math.round(r.ex * 1000) / 1000, LossesSejak: Math.round(r.ls * 1000) / 1000, SaldoExcess: Math.round(r.saldo * 1000) / 1000, Sejak: r.dari,
          TotalBahan: Math.round(r.b * 1000) / 1000, TotalHasil: Math.round(r.h * 1000) / 1000, JumlahLaporan: r.n, Dari: r.awal, Sampai: r.akhir }, `Pembersihan area ${B}`);
        closeSheet(); toast('Pembersihan area disimpan', 'ok'); App.refreshView();
      };
    });
  }

  return { dashboard, stok };
})();
