/* ============================================================
   FILE: rekap.js — Rekap laporan tahunan (3.25)
   ------------------------------------------------------------
   Laporan final, laporan KPI, dan rekap per bulan (PDF + spreadsheet) untuk Captain & Master.
   File disimpan server di Drive akun server; diunduh lewat aplikasi (bukan izin Drive),
   jadi akun dengan email berbeda tetap bisa mengunduh. Hanya Master yang mengunggah / mengganti.
   Butuh koneksi internet (file tidak disimpan di HP).
   ============================================================ */
const Rekap = (() => {
  const BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const memo = {};   // file yang sudah diunduh di sesi ini: { 'tahun|kunci': {nama, mime, blob} }
  const ukuran = (b) => (b >= 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');

  async function ambil(tahun, kunci, F) {
    const id = tahun + '|' + kunci + '|' + (kunci === 'zip' ? Object.keys(F || {}).filter((k) => /^b\d\d/.test(k)).map((k) => F[k].id).join(',') : ((F || {})[kunci] || {}).id || '');
    if (memo[id]) return memo[id];
    const r = await Api.call('rekap', { aksi: 'unduh', tahun, kunci }, { timeout: 180000 });
    const bin = atob(r.b64), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return (memo[id] = { nama: r.nama, mime: r.mime, blob: new Blob([u8], { type: r.mime }) });
  }
  function simpanKeHp(f) {
    const url = URL.createObjectURL(f.blob), a = document.createElement('a');
    a.href = url; a.download = f.nama; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function unduh(tahun, kunci, btn, F) {
    if (!navigator.onLine) return toast('Mengunduh butuh koneksi internet', 'bad');
    const lama = btn && btn.innerHTML; if (btn) { btn.disabled = true; btn.textContent = 'Mengunduh…'; }
    try { const f = await ambil(tahun, kunci, F); simpanKeHp(f); toast('Diunduh: ' + f.nama, 'ok'); }
    catch (e) { toast(e.message || 'Gagal mengunduh', 'bad'); }
    finally { if (btn) { btn.disabled = false; btn.innerHTML = lama; } }
  }
  const b64Of = (file) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(r.error); r.readAsDataURL(file); });

  async function page(el, ctx) {
    const st = (await DB.kv('rekapTahun')) || { tahun: 2026 };
    const tahun = st.tahun, M = ctx.user.peran === 'MASTER';
    const years = [...new Set([2026, new Date().getFullYear() - 1, new Date().getFullYear(), tahun])].filter((y) => y >= 2026).sort();
    el.innerHTML = `<div class="view rk">
      <div class="view-head"><h1>Rekap laporan ${tahun}</h1><p>Laporan resmi tahun ${tahun} · tekan untuk membuka PDF, unduh PDF atau spreadsheet</p></div>
      ${years.length > 1 ? `<div class="chips" style="margin-bottom:12px">${years.map((y) => `<button class="chip ${y === tahun ? 'on' : ''}" data-th="${y}">${y}</button>`).join('')}</div>` : ''}
      <div id="rkBody"><div class="card">${navigator.onLine ? '<p class="small muted">Memuat daftar file…</p>' : emptyState('cloudOff', 'Butuh koneksi internet', 'Rekap laporan dibuka langsung dari server.')}</div></div></div>`;
    el.onclick = async (e) => { const y = e.target.closest('[data-th]'); if (y) { await DB.kv('rekapTahun', { tahun: +y.dataset.th }); App.refreshView(); } };
    // daftar file disimpan per akun di perangkat: tampil langsung, lalu diperiksa ke server di belakang layar
    const kunciSimpan = 'rekapDaftar|' + (ctx.user.email || ctx.user.nama || '') + '|' + tahun;
    const simpan = await DB.kv(kunciSimpan);
    if (simpan && simpan.file) gambar(el, ctx, tahun, simpan.file, M);
    if (!navigator.onLine) return;
    let L;
    try { L = await Api.call('rekap', { aksi: 'daftar', tahun }, { timeout: 60000 }); }
    catch (e) { if (!simpan) $('#rkBody', el).innerHTML = `<div class="card">${emptyState('alert', 'Gagal memuat', esc(e.message || ''))}</div>`; return; }
    const F = L.file || {};
    await DB.kv(kunciSimpan, { file: F });
    if (!document.body.contains(el) || !$('#rkBody', el)) return;
    if (!simpan || JSON.stringify(simpan.file) !== JSON.stringify(F)) gambar(el, ctx, tahun, F, M);
  }

  function gambar(el, ctx, tahun, F, M) {
    const body = $('#rkBody', el);
    const btn = (k, label, prim) => F[k] ? `<button class="btn sm${prim ? ' primary' : ''}" ${/\.pdf$/.test(k) ? 'data-buka' : 'data-dl'}="${k}">${label}</button>` : `<button class="btn sm" disabled title="Belum diunggah">${label}</button>`;
    const ganti = (k, lbl = 'Ganti') => M ? `<button class="btn sm ghost" data-up="${k}" title="Ganti file (Master)">${lbl}</button>` : '';
    const info = (k) => F[k] ? `<span class="small muted">${esc(F[k].nama)} · ${ukuran(F[k].byte || 0)} · ${esc(String(F[k].waktu || '').slice(0, 10))}</span>` : '<span class="small muted">belum diunggah</span>';
    const tahunan = [['final', 'clipboard', `Laporan final ${tahun}`, 'Ringkasan, KPI per orang, produk jadi, bahan baku'], ['kpi', 'target', `Laporan KPI ${tahun}`, '6 KPI, nilai per bulan & tahunan']];
    const nBulan = Object.keys(F).filter((k) => /^b\d\d\.pdf$/.test(k)).length;
    const kosong = !Object.keys(F).length;
    body.innerHTML = `
      ${M ? `<div class="card"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="btn primary" data-up="*">${icon('plus')} Unggah / ganti file</button>
        <span class="small muted" style="flex:1;min-width:200px">Bisa pilih banyak file sekaligus atau satu ZIP. Nama file dikenali otomatis: "01 Rekap … Januari", "Laporan Rebagging ${tahun} (Final)", "Laporan KPI …", "Rekap Laporan … ${tahun}.xlsx".</span></div></div>` : ''}
      ${kosong && !M ? `<div class="card">${emptyState('clipboard', 'Belum ada file', 'Master belum mengunggah rekap laporan tahun ini.')}</div>` : ''}
      <div class="card" style="margin-top:12px"><h3 style="margin-bottom:6px">Laporan tahunan</h3><div class="list">
        ${tahunan.map(([k, ic, t, s]) => `<div class="item${F[k + '.pdf'] ? ' tap' : ''}" ${F[k + '.pdf'] ? `data-buka="${k}.pdf" style="cursor:pointer"` : ''}><div class="ic">${icon(ic)}</div><div class="body"><div class="t">${t}</div><div class="s">${s}</div>
          <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">${btn(k + '.pdf', 'Lihat PDF')}${btn(k + '.xlsx', 'Spreadsheet')}${ganti(k + '.pdf', 'Ganti PDF')}${ganti(k + '.xlsx', 'Ganti sheet')}</div>
          <div style="margin-top:4px">${info(k + '.pdf')}</div></div></div>`).join('')}</div></div>
      <div class="card" style="margin-top:12px"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h3 style="margin:0">Rekap per bulan</h3>
        ${nBulan ? `<button class="btn sm primary" data-dl="zip">Semua (ZIP)</button>` : ''}</div>
        <p class="small muted" style="margin:6px 0 8px">Spreadsheet: satu file ${tahun}, satu tab per bulan${F['bulan.xlsx'] ? ` · ${ukuran(F['bulan.xlsx'].byte || 0)}` : ' · belum diunggah'}${M ? ' · <a href="#" data-up="bulan.xlsx">ganti</a>' : ''}</p>
        <div class="list">${BLN.map((b, i) => { const k = 'b' + String(i + 1).padStart(2, '0') + '.pdf';
          return `<div class="item${F[k] ? ' tap' : ''}" ${F[k] ? `data-buka="${k}" style="cursor:pointer"` : ''}><div class="body"><div class="t">${b} ${tahun}${F[k] ? ' <span class="small muted">›</span>' : ''}</div>
            <div class="s">${F[k] ? 'Tekan untuk membuka PDF' : 'Belum diunggah'}</div>
            <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">${btn(k, 'Lihat PDF')}${btn('bulan.xlsx', 'Spreadsheet')}${ganti(k)}</div></div></div>`; }).join('')}</div></div>
      <p class="small muted">PDF adalah acuan resmi. Spreadsheet yang diunduh adalah salinan dan boleh diolah; file di aplikasi hanya bisa diganti Master.</p>
      <input type="file" id="rkFile" hidden multiple accept=".pdf,.xlsx,.zip,application/pdf,application/zip">`;

    let kunciUp = '';
    body.onclick = async (e) => {
      const dl = e.target.closest('[data-dl]'); if (dl) { e.stopPropagation(); return unduh(tahun, dl.dataset.dl, dl, F); }
      const up = e.target.closest('[data-up]'); if (up) { e.preventDefault(); e.stopPropagation(); kunciUp = up.dataset.up === '*' ? '' : up.dataset.up;
        const inp = $('#rkFile', body); inp.multiple = !kunciUp; inp.accept = kunciUp ? (kunciUp.endsWith('.pdf') ? '.pdf,application/pdf' : '.xlsx') : '.pdf,.xlsx,.zip,application/pdf,application/zip'; inp.value = ''; inp.click(); return; }
      const bk = e.target.closest('[data-buka]'); if (bk) { e.stopPropagation(); return lihat(tahun, bk.dataset.buka, F); }
    };
    $('#rkFile', body).onchange = async (e) => {
      const files = [...e.target.files]; if (!files.length) return;
      const hasil = [];
      for (const [i, f] of files.entries()) {
        toast(`Mengunggah ${i + 1}/${files.length}: ${f.name}`);
        try { const r = await Api.call('rekap', { aksi: 'unggah', tahun, nama: f.name, kunci: kunciUp, b64: await b64Of(f) }, { timeout: 300000 });
          (r.hasil || []).forEach((x) => hasil.push(x)); Object.assign(F, r.file || {}); }
        catch (err) { hasil.push({ nama: f.name, status: 'gagal: ' + (err.message || '') }); }
      }
      Object.keys(memo).forEach((k) => { if (k.startsWith(tahun + '|')) delete memo[k]; });
      const ok = hasil.filter((x) => x.status === 'ok').length, lain = hasil.filter((x) => x.status !== 'ok');
      toast(`${ok} file tersimpan${lain.length ? `, ${lain.length} dilewati` : ''}`, lain.length ? 'bad' : 'ok');
      if (lain.length) openSheet(`<h3>Hasil unggah</h3><p class="small">${ok} file tersimpan. File berikut tidak disimpan (nama tidak dikenali atau gagal):</p>
        <div class="list">${lain.map((x) => `<div class="item"><div class="body"><div class="t">${esc(x.nama)}</div><div class="s">${esc(x.status)}</div></div></div>`).join('')}</div>
        <p class="small muted">Gunakan tombol "Ganti" pada baris yang tepat untuk mengunggah file dengan nama lain.</p><button class="btn block" data-a="close">Tutup</button>`);
      await DB.kv('rekapDaftar|' + (ctx.user.email || ctx.user.nama || '') + '|' + tahun, { file: F });
      gambar(el, ctx, tahun, F, M);
    };
  }

  /** pdf.js dimuat hanya saat pertama kali melihat PDF (tidak memberatkan pembukaan aplikasi). */
  let pdfjsP = null;
  function muatPdfjs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    return pdfjsP || (pdfjsP = new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'vendor/pdfjs/pdf.min.js?v=3.11.174';
      sc.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js?v=3.11.174'; ok(window.pdfjsLib); };
      sc.onerror = () => { pdfjsP = null; no(new Error('Penampil PDF gagal dimuat')); }; document.head.appendChild(sc); }));
  }
  /** Gambar semua halaman PDF selebar kotak (HP dan laptop sama), halaman demi halaman. */
  async function gambarPdf(box, blob) {
    const lib = await muatPdfjs();
    const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
    box.innerHTML = ''; const lebar = Math.max(240, box.clientWidth - 16), dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (let i = 1; i <= doc.numPages; i++) {
      if (!document.body.contains(box)) return;   // sheet sudah ditutup
      const pg = await doc.getPage(i), v0 = pg.getViewport({ scale: 1 }), sc = lebar / v0.width, vp = pg.getViewport({ scale: sc * dpr });
      const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
      cv.style.cssText = `width:${lebar}px;height:${Math.round(v0.height * sc)}px;display:block;margin:0 auto 8px;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.35)`;
      box.appendChild(cv);
      await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
    }
  }

  /** Lihat PDF di aplikasi (laporan final, KPI, atau rekap bulanan), lalu unduh PDF / spreadsheet dari sini. */
  async function lihat(tahun, k, F) {
    const judul = k === 'final.pdf' ? `Laporan final ${tahun}` : k === 'kpi.pdf' ? `Laporan KPI ${tahun}` : `Rekap ${BLN[Number(k.slice(1, 3)) - 1]} ${tahun}`;
    const sheetK = k === 'final.pdf' ? 'final.xlsx' : k === 'kpi.pdf' ? 'kpi.xlsx' : 'bulan.xlsx';
    const catSheet = sheetK === 'bulan.xlsx' ? 'Spreadsheet berisi 12 bulan (satu tab per bulan) dan boleh diolah' : 'Spreadsheet boleh diolah';
    openSheet(`<h3>${judul}</h3><div id="rkPrev" class="rk-prev" style="height:62vh;overflow:auto;background:#525659;border-radius:10px;padding:8px;-webkit-overflow-scrolling:touch"><p class="small" style="text-align:center;margin:30px 0;color:#fff">Memuat PDF…</p></div>
      <div class="row2" style="margin-top:12px"><button class="btn primary block" data-dl="${k}">Unduh PDF</button><button class="btn block" data-dl="${sheetK}" ${F[sheetK] ? '' : 'disabled'}>Spreadsheet</button></div>
      <p class="small muted" style="margin:10px 0 0">PDF adalah acuan resmi. ${catSheet}; file di aplikasi hanya bisa diganti Master.</p>`, (sh) => {
      sh.addEventListener('click', (e) => { const d = e.target.closest('[data-dl]'); if (d) unduh(tahun, d.dataset.dl, d, F); });
    });
    let f;
    try {
      f = await ambil(tahun, k, F); const box = $('#rkPrev'); if (!box) return;
      await gambarPdf(box, f.blob);
    } catch (e) {
      const box = $('#rkPrev'); if (!box) return;
      if (!f) { box.innerHTML = `<p class="small" style="color:#fff;padding:12px">${esc(e.message || 'Gagal memuat PDF')}</p>`; return; }
      const url = URL.createObjectURL(f.blob);   // cadangan: buka dengan penampil PDF bawaan
      box.innerHTML = `<div style="text-align:center;padding:24px 8px;color:#fff"><div style="margin-bottom:12px">Pratinjau tidak bisa ditampilkan di perangkat ini.</div><a class="btn" href="${url}" target="_blank" rel="noopener">Buka PDF</a></div>`;
    }
  }

  return { page, muatPdfjs };
})();
