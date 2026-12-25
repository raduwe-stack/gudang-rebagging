/* ============================================================
   FILE: charts.js — Grafik SVG ringan (tanpa library, jalan offline)
   Warna diambil dari variabel CSS, jadi otomatis ikut mode terang/gelap.
   ============================================================ */
const Charts = (() => {
  let uid = 0;
  const short = (n) => {
    const a = Math.abs(n);
    if (a >= 1e6) return (n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' jt';
    if (a >= 1e3) return (n / 1e3).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' rb';
    return n.toLocaleString('id-ID', { maximumFractionDigits: 1 });
  };

  /** Batang + garis target opsional. data: [{label, value, target?}] */
  /** 3.13.1: d.b = nilai pembanding (batang samar di belakang); warna = [..] + d.vals = beberapa anggota berdampingan. */
  function bars(data, { h = 200, unit = 'kg', showTarget = false, warna = null } = {}) {
    if (!data.length) return '';
    const id = 'c' + (++uid), W = 640, padL = 44, padB = 26, padT = 10, ch = h - padB - padT;
    const max = Math.max(1, ...data.map((d) => Math.max(d.value, d.b || 0, ...(d.vals || []), showTarget ? d.target || 0 : 0))) * 1.1;
    const bw = (W - padL) / data.length;
    const y = (v) => padT + ch - ch * v / max;
    let s = `<svg class="chart" viewBox="0 0 ${W} ${h}" role="img" aria-label="Grafik batang"><defs>
      <linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--chart-1)"/><stop offset="1" stop-color="var(--chart-1)" stop-opacity=".35"/></linearGradient></defs>`;
    for (let i = 0; i <= 4; i++) {
      const v = max * i / 4, yy = y(v);
      s += `<line x1="${padL}" x2="${W}" y1="${yy}" y2="${yy}" class="grid"/><text x="${padL - 6}" y="${yy + 3}" class="ax" text-anchor="end">${short(v)}</text>`;
    }
    const every = Math.ceil(data.length / (window.innerWidth < 640 ? 6 : 12));
    data.forEach((d, i) => {
      const x = padL + i * bw + bw * 0.18, w = Math.max(2, bw * 0.64), yy = y(d.value);
      if (d.b) { const yb = y(d.b); s += `<rect class="bar-b" x="${x - w * 0.12}" y="${yb}" width="${w * 1.24}" height="${padT + ch - yb}" rx="${Math.min(4, w / 3)}"/>`; }
      if (warna && d.vals) {
        const n = d.vals.length, wi = Math.max(1.5, w / n);
        d.vals.forEach((v, j) => { const yv = y(v); s += `<rect class="bar" data-i="${i}" x="${x + j * wi}" y="${yv}" width="${Math.max(1, wi - 1)}" height="${padT + ch - yv}" rx="${Math.min(3, wi / 3)}" fill="${warna[j]}"/>`; });
        if (i % every === 0) s += `<text x="${x + w / 2}" y="${h - 8}" class="ax" text-anchor="middle">${esc(d.label)}</text>`;
        return;
      }
      s += `<rect class="bar" data-i="${i}" x="${x}" y="${yy}" width="${w}" height="${padT + ch - yy}" rx="${Math.min(4, w / 3)}" fill="url(#${id}g)"><title>${esc(d.label)}: ${fmt.num(d.value)} ${unit}${showTarget && d.target ? ' · target ' + fmt.num(Math.round(d.target)) : ''}</title></rect>`;
      if (i % every === 0) s += `<text x="${x + w / 2}" y="${h - 8}" class="ax" text-anchor="middle">${esc(d.label)}</text>`;
    });
    if (showTarget && data.some((d) => d.target)) {
      const pts = data.map((d, i) => (d.target ? `${padL + i * bw + bw / 2},${y(d.target)}` : null)).filter(Boolean).join(' ');
      s += `<polyline points="${pts}" class="tline"/>`;
    }
    return s + '</svg>';
  }

  /** Garis persentase dengan batas (mis. losses maks 0,1%). data: [{label, value(0..1)}] */
  function line(data, { h = 170, limit = null, limitLabel = '' } = {}) {
    if (!data.length) return '';
    const id = 'l' + (++uid), W = 640, padL = 44, padB = 26, padT = 12, ch = h - padB - padT;
    const max = Math.max(limit || 0, ...data.map((d) => d.value)) * 1.25 || 0.01;
    const step = data.length > 1 ? (W - padL - 10) / (data.length - 1) : 0;
    const X = (i) => padL + 5 + i * step, Y = (v) => padT + ch - ch * v / max;
    let s = `<svg class="chart" viewBox="0 0 ${W} ${h}" role="img" aria-label="Grafik tren"><defs>
      <linearGradient id="${id}a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--chart-3)" stop-opacity=".3"/><stop offset="1" stop-color="var(--chart-3)" stop-opacity="0"/></linearGradient></defs>`;
    for (let i = 0; i <= 3; i++) {
      const v = max * i / 3;
      s += `<line x1="${padL}" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${padL - 6}" y="${Y(v) + 3}" class="ax" text-anchor="end">${fmt.pct(v, 2)}</text>`;
    }
    const p = data.map((d, i) => `${i ? 'L' : 'M'}${X(i)} ${Y(d.value)}`).join('');
    s += `<path d="${p}L${X(data.length - 1)} ${padT + ch}L${X(0)} ${padT + ch}Z" fill="url(#${id}a)"/><path d="${p}" class="lline"/>`;
    if (limit !== null) s += `<line x1="${padL}" x2="${W}" y1="${Y(limit)}" y2="${Y(limit)}" class="limit"/><text x="${W - 4}" y="${Y(limit) - 4}" class="ax bad" text-anchor="end">${esc(limitLabel)}</text>`;
    const every = Math.ceil(data.length / (window.innerWidth < 640 ? 6 : 12));
    data.forEach((d, i) => {
      s += `<circle cx="${X(i)}" cy="${Y(d.value)}" r="3.2" class="dot ${limit !== null && d.value > limit ? 'over' : ''}"><title>${esc(d.label)}: ${fmt.pct(d.value, 3)}</title></circle>`;
      if (i % every === 0) s += `<text x="${X(i)}" y="${h - 8}" class="ax" text-anchor="middle">${esc(d.label)}</text>`;
    });
    return s + '</svg>';
  }

  /** Cincin persentase (pencapaian). */
  function ring(pct, label, size = 140) {
    const r = size / 2 - 10, C = 2 * Math.PI * r, p = Math.max(0, Math.min(pct, 1));
    return `<svg class="chart ring" viewBox="0 0 ${size} ${size}" style="max-width:${size}px">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-bg"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="ring-fg ${pct >= 1 ? 'ok' : ''}" stroke-dasharray="${C * p} ${C}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
      <text x="50%" y="50%" class="ring-v" text-anchor="middle">${Math.round(pct * 100)}%</text>
      <text x="50%" y="64%" class="ax" text-anchor="middle">${esc(label)}</text></svg>`;
  }

  /** 3.29: setengah lingkaran. v = 0..1 (boleh > 1). Merah < 80%, kuning 80–94%, hijau 95–100%, emas > 100%. */
  let gid = 0;
  function gauge(v, { besar = false } = {}) {
    const p = Math.max(0, Math.min(v, 1)), w = v > 1 + 1e-9 ? 'emas' : v < 0.8 ? 'bad' : v < 0.95 ? 'warn' : 'ok', id = 'gEm' + (++gid);
    const arc = 'M20,100 A80,80 0 0 1 180,100';
    return `<svg class="gauge ${w}${besar ? ' besar' : ''}" viewBox="0 0 200 108" aria-hidden="true">
      <defs><linearGradient id="${id}" x1="0" x2="1"><stop offset="0" stop-color="#b8860b"/><stop offset=".5" stop-color="#f7d76b"/><stop offset="1" stop-color="#c99712"/></linearGradient></defs>
      <path d="${arc}" class="g-bg" pathLength="100"/>
      <path d="${arc}" class="g-fg" pathLength="100" style="--p:${(p * 100).toFixed(1)}" ${w === 'emas' ? `stroke="url(#${id})"` : ''}/>
      <g class="g-jarum" style="--r:${(-90 + p * 180).toFixed(1)}deg"><line x1="100" y1="100" x2="100" y2="42"/><circle cx="100" cy="100" r="7"/></g></svg>`;
  }
  const warnaCapai = (v) => (v > 1 + 1e-9 ? 'emas' : v < 0.8 ? 'bad' : v < 0.95 ? 'warn' : 'ok');

  /** Batang horizontal (HTML). items: [{label, value, sub?}] */
  function hbars(items, { unit = 'kg', max: maxIn } = {}) {
    const max = maxIn || Math.max(1, ...items.map((i) => i.value));
    return `<div class="hbars">${items.map((i) => `<div class="hb"><span class="hb-l" title="${esc(i.label)}">${esc(i.label)}</span>
      <div class="hb-t"><div class="hb-f" style="width:${Math.max(0, i.value) / max * 100}%"></div></div>
      <b class="hb-v">${unit === 'ton' ? fmt.ton(i.value) : fmt.num(i.value)}</b></div>${i.sub ? `<div class="hb-s">${i.sub}</div>` : ''}`).join('')}</div>`;
  }

  return { bars, line, ring, hbars, gauge, warnaCapai };
})();
