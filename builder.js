/* CSPACK box maker: build a corrugated box, turn it, print on it, save it as a spec sheet image.
 * No libraries: the 3D view is a plain canvas. Each face is a texture mapped with an affine
 * transform, which is exact under the orthographic projection used here. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fmt = (n, d = 0) => Number(n).toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------- Reference data (typical industry values, approximate) ---------- */
  const LINERS = {
    K: { name: 'K지', full: 'K지 (크라프트)', color: '#b98b5b' },
    S: { name: 'S지', full: 'S지 (재생 원단)', color: '#a68d72' },
    W: { name: 'W지', full: 'W지 (백색 표면)', color: '#efebe3' },
  };
  // h: flute height, pitch: crest to crest, per30: flutes per 300 mm, take: medium take-up factor
  const FLUTE = {
    E: { h: 1.2, pitch: 3.3, per30: 93, take: 1.27 },
    B: { h: 2.7, pitch: 6.1, per30: 50, take: 1.36 },
    C: { h: 3.6, pitch: 7.3, per30: 38, take: 1.48 },
    A: { h: 4.7, pitch: 8.6, per30: 34, take: 1.56 },
  };
  const BOARDS = {
    E: { label: 'E골', layers: ['E'], t: 1.5 },
    B: { label: 'B골', layers: ['B'], t: 3 },
    C: { label: 'C골', layers: ['C'], t: 4 },
    A: { label: 'A골', layers: ['A'], t: 5 },
    EB: { label: 'EB 이중골', layers: ['E', 'B'], t: 4.5 },
    BB: { label: 'BB 이중골', layers: ['B', 'B'], t: 6 },
    AB: { label: 'AB 이중골', layers: ['B', 'A'], t: 8 },
  };
  const PAINTS = { white: '#f7f7f4', black: '#1d1f22', navy: '#053f64', blue: '#1a6c99', sky: '#23a9d8', red: '#c8332d', green: '#2f7d4f' };
  const PAINT_NAMES = { none: '원단색 그대로', white: '흰색', black: '검정', navy: '남색', blue: '파랑', sky: '하늘색', red: '빨강', green: '초록', custom: '직접 고른 색' };
  const TAPES = { none: { name: '없음' }, clear: { name: '투명 테이프', c: 'rgba(255,255,255,0.30)' }, kraft: { name: '크라프트 테이프', c: '#c49a62' }, white: { name: '흰색 테이프', c: '#f3f2ee' } };
  const FONTS = {
    gothic: { name: '고딕', css: '"IBM Plex Sans KR", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif' },
    serif: { name: '명조', css: '"Noto Serif KR", "Batang", "AppleMyungjo", serif' },
    display: { name: '굵은 제목체', css: '"Black Han Sans", "Malgun Gothic", sans-serif' },
    latin: { name: '영문 고딕', css: '"Bricolage Grotesque", "Segoe UI", "Helvetica Neue", sans-serif' },
    hand: { name: '손글씨', css: '"Nanum Pen Script", "Malgun Gothic", cursive' },
  };
  const FACES = { front: '앞면', back: '뒷면', left: '왼쪽 옆면', right: '오른쪽 옆면', top: '윗면' };
  const POST = [['1호', 220, 190, 90], ['2호', 270, 180, 150], ['3호', 340, 250, 210], ['4호', 410, 310, 280], ['5호', 480, 380, 340], ['6호', 520, 480, 400]];
  const ANGLES = { iso: [-0.65, 0.42], front: [0, 0.06], side: [-Math.PI / 2, 0.06], top: [0, 1.4] };
  const ALL = ['front', 'back', 'left', 'right', 'top', 'bottom'];

  /* ---------- State ---------- */
  const params = new URLSearchParams(location.search);
  const pnum = (k, d, lo, hi) => { const v = Math.round(+params.get(k)); return v >= lo && v <= hi ? v : d; };
  let uid = 0;
  const newText = (o) => ({ id: ++uid, type: 'text', face: 'front', x: 0.5, y: 0.45, rot: 0, size: 30, text: '회사 이름', font: 'gothic', bold: true, color: '#1d1f22', ...o });
  const fresh = () => {
    const s = { liner: 'K', linerG: '', inner: '', innerG: '', mediumG: '', board: 'B', paint: 'none', custom: '#e8b04a', tape: 'kraft',
      l: 300, w: 200, h: 150, items: [], sel: null, view: '3d', yaw: ANGLES.iso[0], pitch: ANGLES.iso[1], spin: false, dims: true };
    return s;
  };
  let state = fresh();
  state.l = pnum('l', 300, 50, 1500); state.w = pnum('w', 200, 50, 1500); state.h = pnum('h', 150, 20, 1500);
  if (BOARDS[params.get('flute')]) state.board = params.get('flute');
  const seedItems = () => { const it = newText({ size: Math.round(clamp(Math.min(state.h * 0.2, state.l * 0.1), 8, 60)) }); state.items = [it]; state.sel = it.id; };
  seedItems();

  const board = () => BOARDS[state.board];
  const selected = () => state.items.find((i) => i.id === state.sel) || null;
  const boardColor = () => state.paint === 'none' ? LINERS[state.liner].color : state.paint === 'custom' ? state.custom : PAINTS[state.paint];
  const faceDims = (f) => (f === 'front' || f === 'back') ? [state.l, state.h] : (f === 'left' || f === 'right') ? [state.w, state.h] : [state.l, state.w];

  // Paper weights and the inner liner may be left 미정 (''); weight totals then stay 미정 too
  const TBD = '미정';
  const gTxt = (g, sp = ' ') => g ? `${g}${sp}g/m²` : TBD;
  const innerName = () => state.inner ? LINERS[state.inner].name : TBD;
  const paper = (name, g) => name === TBD && !g ? TBD : name === TBD ? `${TBD}, ${g}g/m²` : g ? `${name} ${g}g/m²` : `${name}, 평량 ${TBD}`;
  const calc = () => {
    const b = board(), t = b.t, { l, w, h } = state;
    const blankL = 2 * (l + w) + 35 + 4 * t;     // four panels + glue flap + allowance for board thickness
    const blankW = h + w + 2 * t;                // height + two half-width flaps + allowance
    const area = blankL * blankW / 1e6;
    const known = state.linerG && state.innerG && state.mediumG;
    const liners = state.linerG + state.innerG + (b.layers.length === 2 ? state.innerG : 0);
    const medium = b.layers.reduce((s, k) => s + state.mediumG * FLUTE[k].take, 0);
    const gsm = known ? liners + medium : null;
    return { t, outer: [l + 2 * t, w + 2 * t, h + 4 * t], blankL, blankW, area, gsm, weight: known ? gsm * area : null };
  };

  /* ---------- Colour helpers ---------- */
  const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const lum = (hex) => { const [r, g, b] = rgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
  const shade = (hex, k) => { const [r, g, b] = rgb(hex); const f = (v) => Math.round(clamp(k < 0 ? v * (1 + k) : v + (255 - v) * k, 0, 255)); return `rgb(${f(r)},${f(g)},${f(b)})`; };

  /* ---------- Fibre noise, made once ---------- */
  const noise = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 180; const g = c.getContext('2d');
    let s = 12345; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 3200; i++) {
      const v = rnd();
      g.fillStyle = v > 0.5 ? `rgba(255,250,240,${((v - 0.5) * 0.28).toFixed(3)})` : `rgba(70,40,12,${(v * 0.22).toFixed(3)})`;
      g.fillRect(rnd() * 180, rnd() * 180, 0.8 + rnd() * 2.2, 0.5 + rnd() * 0.9);
    }
    return c;
  })();
  const measure = document.createElement('canvas').getContext('2d');

  /* ---------- Print items ---------- */
  const fontOf = (it, px) => `${it.bold ? 700 : 400} ${px}px ${FONTS[it.font].css}`;
  const itemDims = (it) => {
    if (it.type === 'image') { const r = (it.img.naturalHeight / it.img.naturalWidth) || 1; return [it.size, it.size * r]; }
    const lines = (it.text || ' ').split('\n');
    measure.font = fontOf(it, 100);
    const w = Math.max(...lines.map((s) => measure.measureText(s || ' ').width)) / 100 * it.size;
    return [w, lines.length * it.size * 1.2];
  };
  function drawItem(g, it, fw, fh) {
    g.save();
    g.translate(it.x * fw, it.y * fh);
    g.rotate(it.rot * Math.PI / 180);
    if (it.type === 'image') {
      const [w, h] = itemDims(it);
      g.drawImage(it.img, -w / 2, -h / 2, w, h);
    } else {
      const lines = (it.text || '').split('\n'), lh = it.size * 1.2;
      g.font = fontOf(it, it.size); g.fillStyle = it.color; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.globalAlpha = 0.96;
      lines.forEach((s, i) => g.fillText(s, 0, (i - (lines.length - 1) / 2) * lh));
    }
    g.restore();
  }

  /* ---------- Face textures ---------- */
  const TEX = {}, FLAT = {};
  function drawTape(g, face, fw, fh) {
    const tp = TAPES[state.tape]; if (!tp.c) return;
    // one width for the whole box, so the tape is the same on the top and down the sides
    const tw = Math.min(48, Math.min(state.l, state.w, state.h) * 0.4);
    const rects = [];
    if (face === 'top' || face === 'bottom') rects.push([0, fh / 2 - tw / 2, fw, tw, true]);
    else if (face === 'left' || face === 'right') { const d = Math.min(60, fh * 0.3); rects.push([fw / 2 - tw / 2, 0, tw, d, false], [fw / 2 - tw / 2, fh - d, tw, d, false]); }
    rects.forEach(([x, y, w, h, along]) => {
      g.fillStyle = tp.c; g.fillRect(x, y, w, h);
      // gloss across the tape, the same from either edge, so it lines up over the fold
      const gl = along ? g.createLinearGradient(0, y, 0, y + h) : g.createLinearGradient(x, 0, x + w, 0);
      gl.addColorStop(0, 'rgba(60,40,20,0.10)'); gl.addColorStop(0.5, 'rgba(255,255,255,0.10)'); gl.addColorStop(1, 'rgba(60,40,20,0.10)');
      g.fillStyle = gl; g.fillRect(x, y, w, h);
      // edges only along the tape, none where it turns over the fold
      g.fillStyle = 'rgba(60,40,20,0.22)';
      if (along) { g.fillRect(x, y, w, 0.5); g.fillRect(x, y + h - 0.5, w, 0.5); }
      else { g.fillRect(x, y, 0.5, h); g.fillRect(x + w - 0.5, y, 0.5, h); }
    });
  }
  function paintFace(c, face, fw, fh, withTape) {
    const g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height);
    g.setTransform(c.width / fw, 0, 0, c.height / fh, 0, 0);
    const base = boardColor(), painted = state.paint !== 'none';
    g.fillStyle = base; g.fillRect(0, 0, fw, fh);
    // flutes show faintly through the liner; on an A-type box they run top to bottom
    const pitch = FLUTE[board().layers[0]].pitch;
    g.fillStyle = lum(base) > 0.45 ? `rgba(70,45,15,${painted ? 0.025 : 0.055})` : 'rgba(255,255,255,0.018)';
    for (let x = pitch / 2; x < fw; x += pitch) g.fillRect(x - pitch * 0.17, 0, pitch * 0.34, fh);
    if (!painted) {
      const p = g.createPattern(noise, 'repeat'); p.setTransform(new DOMMatrix([fw / c.width, 0, 0, fh / c.height, 0, 0]));
      g.fillStyle = p; g.globalAlpha = state.liner === 'W' ? 0.45 : 1; g.fillRect(0, 0, fw, fh); g.globalAlpha = 1;
    }
    const grad = g.createLinearGradient(0, 0, 0, fh); grad.addColorStop(0, 'rgba(255,255,255,0.06)'); grad.addColorStop(1, 'rgba(0,0,0,0.05)');
    g.fillStyle = grad; g.fillRect(0, 0, fw, fh);
    if (face === 'top' || face === 'bottom') { // the two outer flaps meet down the middle
      g.fillStyle = 'rgba(30,20,10,0.38)'; g.fillRect(0, fh / 2 - 0.6, fw, 1.2);
      g.fillStyle = 'rgba(255,255,255,0.16)'; g.fillRect(0, fh / 2 + 0.6, fw, 0.8);
    }
    state.items.filter((it) => it.face === face).forEach((it) => drawItem(g, it, fw, fh));
    if (withTape) drawTape(g, face, fw, fh);
  }
  function rebuild(faces = ALL) {
    const K = Math.min(3, 1300 / Math.max(state.l, state.w, state.h));
    faces.forEach((f) => {
      const [fw, fh] = faceDims(f);
      [[TEX, true], [FLAT, false]].forEach(([store, tape]) => {
        const c = store[f] || (store[f] = document.createElement('canvas'));
        const W = Math.max(2, Math.round(fw * K)), H = Math.max(2, Math.round(fh * K));
        if (c.width !== W) c.width = W;
        if (c.height !== H) c.height = H;
        paintFace(c, f, fw, fh, tape);
      });
    });
  }

  /* ---------- 3D ---------- */
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = (a) => { const m = Math.hypot(...a); return a.map((v) => v / m); };
  const LIGHT = norm([-0.45, 0.75, 0.6]);
  const rotator = (yaw, pitch) => {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    return ([x, y, z]) => { const x1 = x * cy + z * sy, z1 = -x * sy + z * cy; return [x1, y * cp - z1 * sp, y * sp + z1 * cp]; };
  };
  const faceDefs = (L, D, H) => {
    const x = L / 2, y = H / 2, z = D / 2;
    return {
      front: { o: [-x, y, z], u: [L, 0, 0], v: [0, -H, 0], n: [0, 0, 1] },
      back: { o: [x, y, -z], u: [-L, 0, 0], v: [0, -H, 0], n: [0, 0, -1] },
      right: { o: [x, y, z], u: [0, 0, -D], v: [0, -H, 0], n: [1, 0, 0] },
      left: { o: [-x, y, -z], u: [0, 0, D], v: [0, -H, 0], n: [-1, 0, 0] },
      top: { o: [-x, y, -z], u: [L, 0, 0], v: [0, 0, D], n: [0, 1, 0] },
      bottom: { o: [-x, -y, z], u: [L, 0, 0], v: [0, 0, -D], n: [0, -1, 0] },
    };
  };
  function pill(g, text, x, y, dpr, opt = {}) {
    g.font = `600 ${Math.round((opt.size || 12) * dpr)}px ${FONTS.gothic.css}`;
    const w = g.measureText(text).width + 14 * dpr, h = (opt.size || 12) * dpr + 10 * dpr;
    g.fillStyle = 'rgba(255,255,255,0.94)'; g.strokeStyle = '#23a9d8'; g.lineWidth = 1 * dpr;
    g.beginPath(); g.roundRect ? g.roundRect(x - w / 2, y - h / 2, w, h, 3 * dpr) : g.rect(x - w / 2, y - h / 2, w, h); g.fill(); g.stroke();
    g.fillStyle = '#16324a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x, y + 0.5 * dpr);
  }
  function render3D(g, W, H, { dpr = 1, dims = state.dims, yaw = state.yaw, pitch = state.pitch, fill = 0.4 } = {}) {
    const [L, D, HH] = calc().outer;
    const rot = rotator(yaw, pitch);
    const s = Math.min(W, H) * fill / (Math.hypot(L, D, HH) / 2);
    const cx = W / 2, cy = H / 2;
    const P = (p) => { const r = rot(p); return [cx + r[0] * s, cy - r[1] * s]; };
    const defs = faceDefs(L, D, HH);
    const quad = (f) => [f.o, f.o.map((v, i) => v + f.u[i]), f.o.map((v, i) => v + f.u[i] + f.v[i]), f.o.map((v, i) => v + f.v[i])];

    // soft shadow on the floor
    g.save();
    const fb = quad(defs.bottom).map((p) => P([p[0] * 1.04, p[1] - HH * 0.02, p[2] * 1.04]));
    g.filter = `blur(${Math.round(16 * dpr)}px)`; g.fillStyle = 'rgba(5,40,70,0.26)';
    g.beginPath(); fb.forEach(([x, y], i) => i ? g.lineTo(x, y + 10 * dpr) : g.moveTo(x, y + 10 * dpr)); g.closePath(); g.fill();
    g.restore();

    Object.entries(defs).forEach(([k, f]) => {
      const n = rot(f.n); if (n[2] <= 0.002) return;
      const t = TEX[k], O = P(f.o), u = rot(f.u), v = rot(f.v);
      g.setTransform(u[0] * s / t.width, -u[1] * s / t.width, v[0] * s / t.height, -v[1] * s / t.height, O[0], O[1]);
      g.drawImage(t, 0, 0);
      const d = Math.max(0, dot(n, LIGHT));
      g.fillStyle = `rgba(8,24,40,${(0.42 * (1 - d)).toFixed(3)})`; g.fillRect(0, 0, t.width, t.height);
      if (d > 0.75) { g.fillStyle = `rgba(255,255,255,${((d - 0.75) * 0.35).toFixed(3)})`; g.fillRect(0, 0, t.width, t.height); }
      g.setTransform(1, 0, 0, 1, 0, 0);
      const q = quad(f).map(P);
      g.beginPath(); q.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath();
      g.strokeStyle = 'rgba(45,30,15,0.38)'; g.lineWidth = 1.1 * dpr; g.lineJoin = 'round'; g.stroke();
    });

    if (!dims) return;
    const fz = rot([0, 0, 1])[2] >= 0 ? 1 : -1, rx = rot([1, 0, 0])[2] >= 0 ? 1 : -1, by = rot([0, 1, 0])[2] >= 0 ? -1 : 1;
    const edges = [
      [[-L / 2, by * HH / 2, fz * D / 2], [L / 2, by * HH / 2, fz * D / 2], `가로 ${fmt(state.l)}`],
      [[rx * L / 2, by * HH / 2, -D / 2], [rx * L / 2, by * HH / 2, D / 2], `세로 ${fmt(state.w)}`],
      [[rx * L / 2, -HH / 2, fz * D / 2], [rx * L / 2, HH / 2, fz * D / 2], `높이 ${fmt(state.h)}`],
    ];
    edges.forEach(([a, b, label]) => {
      const A = P(a), B = P(b); if (Math.hypot(B[0] - A[0], B[1] - A[1]) < 24 * dpr) return;
      const m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], dx = m[0] - cx, dy = m[1] - cy, dl = Math.hypot(dx, dy) || 1;
      pill(g, `${label} mm`, m[0] + dx / dl * 30 * dpr, m[1] + dy / dl * 30 * dpr, dpr);
    });
  }

  /* ---------- Dieline (펼친 원단) ---------- */
  function renderFlat(g, W, H, { dpr = 1 } = {}) {
    const c = calc(), t = board().t, L = state.l, D = state.w, HH = state.h, gf = 35, fh = D / 2, slot = Math.max(t, 3) / 2;
    const totalW = gf + 2 * L + 2 * D, totalH = HH + D;
    const pad = 64 * dpr, s = Math.min((W - pad * 2) / totalW, (H - pad * 2.2) / totalH);
    const ox = (W - totalW * s) / 2, oy = (H - totalH * s) / 2 - 6 * dpr;
    const X = (mm) => ox + mm * s, Y = (mm) => oy + mm * s;
    const base = boardColor();
    const panels = [['front', gf, L], ['right', gf + L, D], ['back', gf + L + D, L], ['left', gf + 2 * L + D, D]];
    const tw = FLAT.top.width, th = FLAT.top.height, bw = FLAT.bottom.width, bh = FLAT.bottom.height;

    // glue flap
    const tap = Math.min(10, HH * 0.1);
    g.beginPath(); g.moveTo(X(gf), Y(fh)); g.lineTo(X(0), Y(fh + tap)); g.lineTo(X(0), Y(fh + HH - tap)); g.lineTo(X(gf), Y(fh + HH)); g.closePath();
    g.fillStyle = shade(base, -0.06); g.fill(); g.strokeStyle = '#1c2a38'; g.lineWidth = 1.3 * dpr; g.stroke();

    panels.forEach(([f, x, w]) => {
      g.drawImage(FLAT[f], X(x), Y(fh), w * s, HH * s);
      const fx = x + slot, fwid = w - 2 * slot, rw = fwid * s, rh = fh * s;
      const flap = (y, draw) => { g.save(); g.beginPath(); g.rect(X(fx), Y(y), rw, rh); g.clip(); draw(); g.restore(); };
      if (f === 'front') {
        flap(0, () => g.drawImage(FLAT.top, 0, th / 2, tw, th / 2, X(fx), Y(0), rw, rh));
        flap(fh + HH, () => g.drawImage(FLAT.bottom, 0, 0, bw, bh / 2, X(fx), Y(fh + HH), rw, rh));
      } else if (f === 'back') {
        flap(0, () => { g.translate(X(fx) + rw / 2, Y(0) + rh / 2); g.rotate(Math.PI); g.drawImage(FLAT.top, 0, 0, tw, th / 2, -rw / 2, -rh / 2, rw, rh); });
        flap(fh + HH, () => { g.translate(X(fx) + rw / 2, Y(fh + HH) + rh / 2); g.rotate(Math.PI); g.drawImage(FLAT.bottom, 0, bh / 2, bw, bh / 2, -rw / 2, -rh / 2, rw, rh); });
      } else {
        [0, fh + HH].forEach((y) => { g.fillStyle = base; g.fillRect(X(fx), Y(y), rw, rh); g.fillStyle = 'rgba(0,0,0,0.07)'; g.fillRect(X(fx), Y(y), rw, rh); });
      }
      // cut lines: three outer edges of each flap
      g.strokeStyle = '#1c2a38'; g.lineWidth = 1.3 * dpr; g.setLineDash([]);
      g.beginPath();
      g.moveTo(X(fx), Y(fh)); g.lineTo(X(fx), Y(0)); g.lineTo(X(fx + fwid), Y(0)); g.lineTo(X(fx + fwid), Y(fh));
      g.moveTo(X(fx), Y(fh + HH)); g.lineTo(X(fx), Y(totalH)); g.lineTo(X(fx + fwid), Y(totalH)); g.lineTo(X(fx + fwid), Y(fh + HH));
      g.stroke();
      // panel name
      g.font = `500 ${Math.round(11 * dpr)}px ${FONTS.gothic.css}`; g.fillStyle = lum(base) > 0.45 ? 'rgba(28,42,56,0.55)' : 'rgba(255,255,255,0.7)';
      g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(FACES[f], X(x) + 6 * dpr, Y(fh) + 6 * dpr);
    });
    // body: outer cut edges and folds
    g.strokeStyle = '#1c2a38'; g.lineWidth = 1.3 * dpr;
    g.beginPath(); g.moveTo(X(totalW), Y(fh)); g.lineTo(X(totalW), Y(fh + HH));
    g.moveTo(X(gf), Y(fh)); g.lineTo(X(gf + slot), Y(fh)); g.moveTo(X(totalW - slot), Y(fh)); g.lineTo(X(totalW), Y(fh));
    g.moveTo(X(gf), Y(fh + HH)); g.lineTo(X(gf + slot), Y(fh + HH)); g.moveTo(X(totalW - slot), Y(fh + HH)); g.lineTo(X(totalW), Y(fh + HH));
    g.stroke();
    g.strokeStyle = '#1a6c99'; g.lineWidth = 1.3 * dpr; g.setLineDash([6 * dpr, 4 * dpr]);
    g.beginPath();
    g.moveTo(X(gf), Y(fh)); g.lineTo(X(totalW), Y(fh)); g.moveTo(X(gf), Y(fh + HH)); g.lineTo(X(totalW), Y(fh + HH));
    [gf, gf + L, gf + L + D, gf + 2 * L + D].forEach((x) => { g.moveTo(X(x), Y(fh)); g.lineTo(X(x), Y(fh + HH)); });
    g.stroke(); g.setLineDash([]);

    // dimensions
    const ink = '#16324a';
    g.strokeStyle = ink; g.fillStyle = ink; g.lineWidth = 1 * dpr;
    const dimH = (x1, x2, y, label) => {
      g.beginPath(); g.moveTo(x1, y); g.lineTo(x2, y); g.moveTo(x1, y - 5 * dpr); g.lineTo(x1, y + 5 * dpr); g.moveTo(x2, y - 5 * dpr); g.lineTo(x2, y + 5 * dpr); g.stroke();
      if (label) pill(g, label, (x1 + x2) / 2, y, dpr, { size: 11 });
    };
    dimH(X(0), X(totalW), Y(0) - 26 * dpr, `펼친 원단 가로 약 ${fmt(c.blankL)} mm`);
    const xr = X(totalW) + 26 * dpr;
    g.beginPath(); g.moveTo(xr, Y(0)); g.lineTo(xr, Y(totalH)); g.moveTo(xr - 5 * dpr, Y(0)); g.lineTo(xr + 5 * dpr, Y(0)); g.moveTo(xr - 5 * dpr, Y(totalH)); g.lineTo(xr + 5 * dpr, Y(totalH)); g.stroke();
    g.save(); g.translate(xr, Y(totalH / 2)); g.rotate(-Math.PI / 2); pill(g, `세로 약 ${fmt(c.blankW)} mm`, 0, 0, dpr, { size: 11 }); g.restore();
    const yb = Y(totalH) + 18 * dpr;
    g.font = `500 ${Math.round(10.5 * dpr)}px ${FONTS.gothic.css}`; g.fillStyle = '#4b5a68'; g.textAlign = 'center'; g.textBaseline = 'top';
    [[0, gf], ...panels.map(([, x, w]) => [x, w])].forEach(([x, w]) => { if (w * s > 22 * dpr) g.fillText(fmt(w), X(x + w / 2), yb); });
    // legend
    const ly = 18 * dpr; g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = `500 ${Math.round(11 * dpr)}px ${FONTS.gothic.css}`;
    g.strokeStyle = '#1c2a38'; g.beginPath(); g.moveTo(16 * dpr, ly); g.lineTo(40 * dpr, ly); g.stroke(); g.fillStyle = '#4b5a68'; g.fillText('자르는 선', 46 * dpr, ly);
    g.strokeStyle = '#1a6c99'; g.setLineDash([6 * dpr, 4 * dpr]); g.beginPath(); g.moveTo(116 * dpr, ly); g.lineTo(140 * dpr, ly); g.stroke(); g.setLineDash([]); g.fillText('접는 선 (mm)', 146 * dpr, ly);
  }

  /* ---------- Cross-section (단면) ---------- */
  function renderSection(g, W, H, { dpr = 1 } = {}) {
    const b = board(), fl = b.layers.map((k) => ({ k, ...FLUTE[k] })), liner = 0.3, span = 30;
    const total = fl.reduce((s, f) => s + f.h, 0) + liner * (fl.length + 1);
    const names = [`겉지  ${paper(LINERS[state.liner].name, state.linerG)}${state.paint !== 'none' ? ', 바탕 인쇄' : ''}`];
    fl.forEach((f, i) => { names.push(`${f.k}골 골심지  ${gTxt(state.mediumG, '')}`); names.push(`${i < fl.length - 1 ? '중간지' : '속지'}  ${paper(innerName(), state.innerG)}`); });
    const fs = Math.round(clamp(W / dpr / 55, 10, 13) * dpr);
    g.font = `500 ${fs}px ${FONTS.gothic.css}`;
    const labelW = Math.max(...names.map((n) => g.measureText(n).width)) + 40 * dpr;
    const x0 = W * 0.1, dx = W * 0.07, dy = -H * 0.11;
    const s = Math.min(Math.min(W * 0.55, W - x0 - dx - labelW) / span, (H * 0.3) / total);
    const x1 = x0 + span * s, y0 = H * 0.5 - (total * s) / 2;
    const outer = LINERS[state.liner].color, innerC = LINERS[state.inner || 'K'].color, base = boardColor(), medium = '#a98258';
    const T = (() => { let y = 0; return [liner, ...fl.flatMap((f) => [f.h, liner])].map((h) => { const r = [y, Math.max(h * s, h === liner ? 2.5 * dpr : 0)]; y += r[1]; return r; }); })();
    const bottom = y0 + T[T.length - 1][0] + T[T.length - 1][1];

    // top surface and end face
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y0); g.lineTo(x1 + dx, y0 + dy); g.lineTo(x0 + dx, y0 + dy); g.closePath();
    g.fillStyle = base; g.fill();
    g.save(); g.clip(); g.strokeStyle = lum(base) > 0.45 ? 'rgba(70,45,15,0.12)' : 'rgba(255,255,255,0.1)'; g.lineWidth = 1.5 * dpr;
    for (let x = x0; x < x1 + dx; x += fl[0].pitch * s) { g.beginPath(); g.moveTo(x, y0); g.lineTo(x + dx, y0 + dy); g.stroke(); }
    g.restore();
    g.beginPath(); g.moveTo(x1, y0); g.lineTo(x1 + dx, y0 + dy); g.lineTo(x1 + dx, bottom + dy); g.lineTo(x1, bottom); g.closePath();
    g.fillStyle = shade(LINERS[state.liner].color, -0.3); g.fill();

    // cut face: liners and fluted medium
    let li = 0;
    T.forEach(([y, h], i) => {
      const top = y0 + y;
      if (i % 2 === 0) { // liner
        g.fillStyle = i === 0 ? outer : (i === T.length - 1 ? innerC : shade(innerC, -0.05));
        g.fillRect(x0, top, x1 - x0, h);
        if (i === 0 && state.paint !== 'none') { g.fillStyle = base; g.fillRect(x0, top, x1 - x0, Math.max(1.5 * dpr, h * 0.35)); }
      } else {
        const f = fl[li++];
        g.fillStyle = 'rgba(52,34,18,0.78)'; g.fillRect(x0, top, x1 - x0, h);
        const amp = h / 2, mid = top + h / 2, lw = Math.max(0.3 * s, 2 * dpr);
        g.beginPath();
        for (let x = 0; x <= span; x += 0.2) { const yy = mid - (amp - lw / 2) * Math.cos((2 * Math.PI * x) / f.pitch); x ? g.lineTo(x0 + x * s, yy) : g.moveTo(x0, yy); }
        g.strokeStyle = medium; g.lineWidth = lw; g.stroke();
      }
    });
    g.strokeStyle = 'rgba(28,42,56,0.5)'; g.lineWidth = 1 * dpr; g.strokeRect(x0, y0, x1 - x0, bottom - y0);

    // labels with leaders
    g.font = `500 ${fs}px ${FONTS.gothic.css}`; g.textAlign = 'left'; g.textBaseline = 'middle';
    const lx = x1 + dx + 24 * dpr, gap = Math.max(fs * 1.7, (bottom - y0 + 40 * dpr) / names.length);
    const startY = (y0 + bottom) / 2 - gap * (names.length - 1) / 2 + 10 * dpr;
    T.forEach(([y, h], i) => {
      const ty = startY + i * gap, my = y0 + y + h / 2;
      g.strokeStyle = 'rgba(22,50,74,0.45)'; g.lineWidth = 1 * dpr;
      g.beginPath(); g.moveTo(x1 + 4 * dpr, my); g.lineTo(lx - 8 * dpr, ty); g.stroke();
      g.fillStyle = '#16324a'; g.fillText(names[i], lx, ty);
    });
    // thickness, pitch, height
    const xl = x0 - 18 * dpr;
    g.strokeStyle = '#16324a'; g.beginPath(); g.moveTo(xl, y0); g.lineTo(xl, bottom); g.moveTo(xl - 5 * dpr, y0); g.lineTo(xl + 5 * dpr, y0); g.moveTo(xl - 5 * dpr, bottom); g.lineTo(xl + 5 * dpr, bottom); g.stroke();
    g.save(); g.translate(xl - 16 * dpr, (y0 + bottom) / 2); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.fillStyle = '#16324a'; g.fillText(`두께 약 ${b.t}mm`, 0, 0); g.restore();
    const last = fl[fl.length - 1], pb = bottom + 18 * dpr, px = x0 + last.pitch * s * 1;
    g.beginPath(); g.moveTo(px, pb); g.lineTo(px + last.pitch * s, pb); g.moveTo(px, pb - 5 * dpr); g.lineTo(px, pb + 5 * dpr); g.moveTo(px + last.pitch * s, pb - 5 * dpr); g.lineTo(px + last.pitch * s, pb + 5 * dpr); g.stroke();
    g.textAlign = 'left'; g.textBaseline = 'top'; g.fillStyle = '#4b5a68';
    fl.forEach((f, i) => g.fillText(`${f.k}골: 골 간격 약 ${f.pitch}mm, 골 높이 약 ${f.h}mm, 30cm당 약 ${f.per30}개`, x0, pb + 14 * dpr + i * fs * 1.5));
    g.fillStyle = '#7a8794'; g.fillText(`${b.label} 단면, 30mm 구간을 확대`, x0, 16 * dpr);
  }

  /* ---------- Stage ---------- */
  const stage = $('#stage'), sctx = stage.getContext('2d'), stageWrap = $('#stage-wrap');
  const fitCanvas = (c) => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(10, Math.round(c.clientWidth * dpr)), h = Math.max(10, Math.round(c.clientHeight * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    return dpr;
  };
  function drawStage() {
    const dpr = fitCanvas(stage);
    sctx.setTransform(1, 0, 0, 1, 0, 0); sctx.clearRect(0, 0, stage.width, stage.height);
    if (state.view === '3d') render3D(sctx, stage.width, stage.height, { dpr });
    else if (state.view === 'flat') renderFlat(sctx, stage.width, stage.height, { dpr });
    else renderSection(sctx, stage.width, stage.height, { dpr });
  }

  /* ---------- Face editor ---------- */
  const fc = $('#face-canvas'), fctx = fc.getContext('2d');
  function drawFaceEditor() {
    const it = selected(); if (!it) return;
    const [fw, fh] = faceDims(it.face);
    fc.style.aspectRatio = `${fw} / ${fh}`;
    fc.style.width = `min(100%, ${Math.round(260 * fw / fh)}px)`;
    const dpr = fitCanvas(fc);
    const W = fc.width, H = fc.height;
    fctx.setTransform(1, 0, 0, 1, 0, 0); fctx.clearRect(0, 0, W, H);
    fctx.drawImage(TEX[it.face], 0, 0, W, H);
    fctx.setTransform(W / fw, 0, 0, H / fh, 0, 0);
    fctx.strokeStyle = 'rgba(35,169,216,0.5)'; fctx.lineWidth = fw / W * dpr; fctx.setLineDash([4 * fw / W * dpr, 4 * fw / W * dpr]);
    fctx.beginPath(); fctx.moveTo(fw / 2, 0); fctx.lineTo(fw / 2, fh); fctx.moveTo(0, fh / 2); fctx.lineTo(fw, fh / 2); fctx.stroke();
    const [w, h] = itemDims(it);
    fctx.save(); fctx.translate(it.x * fw, it.y * fh); fctx.rotate(it.rot * Math.PI / 180);
    fctx.setLineDash([]); fctx.strokeStyle = '#1a6c99'; fctx.lineWidth = 2 * fw / W * dpr; fctx.strokeRect(-w / 2 - 2, -h / 2 - 2, w + 4, h + 4);
    fctx.restore();
  }
  const hitItem = (face, mx, my) => {
    const list = state.items.filter((i) => i.face === face);
    const [fw, fh] = faceDims(face);
    for (let i = list.length - 1; i >= 0; i--) {
      const it = list[i], [w, h] = itemDims(it), a = -it.rot * Math.PI / 180;
      const dx = mx - it.x * fw, dy = my - it.y * fh;
      const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
      if (Math.abs(lx) <= w / 2 + 4 && Math.abs(ly) <= h / 2 + 4) return it;
    }
    return null;
  };
  let drag = null;
  fc.addEventListener('pointerdown', (e) => {
    const it0 = selected(); if (!it0) return;
    const face = it0.face, [fw, fh] = faceDims(face), r = fc.getBoundingClientRect();
    const mx = (e.clientX - r.left) / r.width * fw, my = (e.clientY - r.top) / r.height * fh;
    const it = hitItem(face, mx, my) || it0;
    if (it.id !== state.sel) { state.sel = it.id; syncEditor(); renderLayers(); }
    drag = { id: it.id, ox: mx - it.x * fw, oy: my - it.y * fh };
    fc.setPointerCapture(e.pointerId);
  });
  fc.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const it = selected(); const [fw, fh] = faceDims(it.face), r = fc.getBoundingClientRect();
    it.x = clamp(((e.clientX - r.left) / r.width * fw - drag.ox) / fw, 0, 1);
    it.y = clamp(((e.clientY - r.top) / r.height * fh - drag.oy) / fh, 0, 1);
    syncEditor(true); update([it.face]);
  });
  const endDrag = () => { if (drag) { drag = null; update(null, true); } };
  fc.addEventListener('pointerup', endDrag); fc.addEventListener('pointercancel', endDrag);

  /* ---------- Render scheduling ---------- */
  let raf = 0; const dirty = new Set(); let specsDirty = true;
  function update(faces, specs = false) {
    (faces || ALL).forEach((f) => dirty.add(f));
    if (specs || !faces) specsDirty = true;
    if (!raf) raf = requestAnimationFrame(flush);
  }
  function flush() {
    raf = 0;
    if (dirty.size) { rebuild([...dirty]); dirty.clear(); }
    drawStage(); drawFaceEditor();
    if (specsDirty) { specsDirty = false; renderSpecs(); }
  }
  const redraw = () => { if (!raf) raf = requestAnimationFrame(flush); };

  /* ---------- Specs ---------- */
  function specRows() {
    const c = calc(), b = board(), fl = b.layers.map((k) => FLUTE[k]), dbl = b.layers.length === 2;
    const paint = state.paint === 'none' ? `원단색 그대로 (${LINERS[state.liner].name})` : `${PAINT_NAMES[state.paint]} ${(state.paint === 'custom' ? state.custom : PAINTS[state.paint]).toUpperCase()}`;
    const rows = [
      ['상자 형식', 'A형 일반 상자 (RSC)'],
      ['규격', `${fmt(state.l)} × ${fmt(state.w)} × ${fmt(state.h)} mm`],
      ['외치수 (약)', `${c.outer.map((v) => fmt(v, v % 1 ? 1 : 0)).join(' × ')} mm`],
      ['펼친 원단 (약)', `${fmt(c.blankL)} × ${fmt(c.blankW)} mm`],
      ['원단 면적 (약)', `${fmt(c.area, 2)} m²`],
      ['골 종류', `${b.label}, ${dbl ? '이중양면' : '양면'} 골판지`],
      ['두께 (약)', `${b.t} mm`],
      ['골 높이 (약)', fl.map((f) => `${f.h}mm`).join(' + ')],
      ['골 간격 (약)', fl.map((f) => `${f.pitch}mm`).join(' / ')],
      ['30cm당 골 수 (약)', fl.map((f) => `${f.per30}개`).join(' / ')],
      ['겉지', `${LINERS[state.liner].full}, ${state.linerG ? gTxt(state.linerG) : '평량 ' + TBD}`],
    ];
    const innerRow = (state.inner ? LINERS[state.inner].full : TBD) + ', ' + (state.innerG ? gTxt(state.innerG) : '평량 ' + TBD);
    if (dbl) rows.push(['중간지', innerRow]);
    rows.push(
      ['속지', innerRow],
      ['골심지', gTxt(state.mediumG)],
      ['원단 평량 (약)', c.gsm ? `${fmt(c.gsm)} g/m²` : `${TBD} (평량을 모두 고르면 계산)`],
      ['상자 무게 (약)', c.weight ? `${fmt(c.weight)} g` : `${TBD} (평량을 모두 고르면 계산)`],
      ['바탕색', paint],
      ['테이프', TAPES[state.tape].name],
      ['인쇄 항목', state.items.length ? `${state.items.length}개` : '없음'],
    );
    return rows;
  }
  const printLines = () => state.items.map((it, i) => {
    const where = `가로 ${Math.round(it.x * 100)}%, 세로 ${Math.round(it.y * 100)}%${it.rot ? `, 회전 ${it.rot}°` : ''}`;
    return it.type === 'text'
      ? `${i + 1}. ${FACES[it.face]}: 글자 "${(it.text || '').replace(/\n/g, ' / ')}", ${FONTS[it.font].name}${it.bold ? ' 굵게' : ''}, 크기 ${it.size}mm, ${it.color.toUpperCase()}, ${where}`
      : `${i + 1}. ${FACES[it.face]}: 그림 ${it.name}, 너비 ${it.size}mm, ${where}`;
  });
  function renderSpecs() {
    $('#specs').innerHTML = specRows().map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
    const b = board();
    $('#flute-info').innerHTML = [
      ['구조', b.layers.length === 2 ? '이중양면 골판지' : '양면 골판지'],
      ['두께', `약 ${b.t} mm`],
      ['골 높이', b.layers.map((k) => `약 ${FLUTE[k].h}mm`).join(' + ')],
      ['골 간격', b.layers.map((k) => `약 ${FLUTE[k].pitch}mm`).join(' / ')],
      ['30cm당 골 수', b.layers.map((k) => `약 ${FLUTE[k].per30}개`).join(' / ')],
      ['원단 평량', calc().gsm ? `약 ${fmt(calc().gsm)} g/m²` : TBD],
    ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    $('#pt-none + label').style.setProperty('--sw', LINERS[state.liner].color);
    const b2 = BOARDS[state.board];
    const size = `${state.l} × ${state.w} × ${state.h} mm, ${b2.label}`;
    const msg = `박스 만들어 보기 시안: 겉지 ${paper(LINERS[state.liner].name, state.linerG)}, 속지 ${paper(innerName(), state.innerG)}, 골심지 ${gTxt(state.mediumG, '')}, 바탕색 ${PAINT_NAMES[state.paint]}, ${TAPES[state.tape].name === '없음' ? '테이프 없음' : TAPES[state.tape].name}` + (state.items.length ? `\n인쇄: ${printLines().join('\n')}` : '');
    $('#to-quote').href = `index.html?size=${encodeURIComponent(size)}&msg=${encodeURIComponent(msg)}#quote`;
  }

  /* ---------- Layers and editor ---------- */
  const list = $('#layers'), editor = $('#editor');
  function renderLayers() {
    list.innerHTML = '';
    if (!state.items.length) { const li = document.createElement('li'); li.className = 'layers__empty'; li.textContent = '아직 인쇄할 항목이 없습니다. 글자를 추가하거나 그림을 첨부하세요.'; list.append(li); }
    state.items.forEach((it) => {
      const li = document.createElement('li');
      const b = document.createElement('button'); b.type = 'button'; b.className = 'layer'; b.setAttribute('aria-pressed', it.id === state.sel);
      b.innerHTML = `<span class="tag">${it.type === 'text' ? '글자' : '그림'}</span><span class="layer__name"></span><span class="layer__face">${FACES[it.face]}</span>`;
      b.querySelector('.layer__name').textContent = it.type === 'text' ? (it.text || '(빈 글자)').replace(/\n/g, ' ') : it.name;
      b.addEventListener('click', () => { state.sel = it.id; renderLayers(); syncEditor(); redraw(); });
      const d = document.createElement('button'); d.type = 'button'; d.className = 'layer-del'; d.setAttribute('aria-label', `${it.type === 'text' ? '글자' : '그림'} 항목 지우기`); d.textContent = '×';
      d.addEventListener('click', () => removeItem(it.id));
      li.append(b, d); list.append(li);
    });
  }
  const F = (id) => $(`#${id}`);
  function syncEditor(posOnly = false) {
    const it = selected(); editor.hidden = !it; if (!it) return;
    F('it-x').value = (it.x * 100).toFixed(1); F('it-x-out').textContent = `${Math.round(it.x * 100)}%`;
    F('it-y').value = (it.y * 100).toFixed(1); F('it-y-out').textContent = `${Math.round(it.y * 100)}%`;
    if (posOnly) return;
    F('it-face').value = it.face;
    $$('.only-text', editor).forEach((el) => { el.hidden = it.type !== 'text'; });
    if (it.type === 'text') { F('it-text').value = it.text; F('it-font').value = it.font; F('it-bold').checked = it.bold; F('it-color').value = it.color; }
    const [fw, fh] = faceDims(it.face);
    F('it-size').max = Math.round(Math.max(fw, fh)); F('it-size').value = it.size;
    F('it-size-label').textContent = it.type === 'text' ? '글자 크기' : '그림 너비';
    F('it-size-out').textContent = `${it.size} mm`;
    F('it-rot').value = it.rot; F('it-rot-out').textContent = `${it.rot}°`;
  }
  const edit = (fn, specs = true) => { const it = selected(); if (!it) return; const prev = it.face; fn(it); update(prev === it.face ? [it.face] : [prev, it.face], specs); };
  F('it-face').addEventListener('change', (e) => { edit((it) => { it.face = e.target.value; const [fw, fh] = faceDims(it.face); it.size = Math.min(it.size, Math.round(Math.max(fw, fh))); if (it.face === 'top' && Math.abs(it.y - 0.5) < 0.2) it.y = 0.24; }); renderLayers(); syncEditor(); });
  F('it-text').addEventListener('input', (e) => { edit((it) => { it.text = e.target.value; }); renderLayers(); });
  F('it-font').addEventListener('change', (e) => { edit((it) => { it.font = e.target.value; }); loadFont(selected()); });
  F('it-bold').addEventListener('change', (e) => edit((it) => { it.bold = e.target.checked; }));
  F('it-color').addEventListener('input', (e) => edit((it) => { it.color = e.target.value; }));
  F('it-size').addEventListener('input', (e) => { edit((it) => { it.size = +e.target.value; }); F('it-size-out').textContent = `${e.target.value} mm`; });
  F('it-x').addEventListener('input', (e) => { edit((it) => { it.x = e.target.value / 100; }); syncEditor(true); });
  F('it-y').addEventListener('input', (e) => { edit((it) => { it.y = e.target.value / 100; }); syncEditor(true); });
  F('it-rot').addEventListener('input', (e) => { edit((it) => { it.rot = +e.target.value; }); F('it-rot-out').textContent = `${e.target.value}°`; });
  F('it-center').addEventListener('click', () => { edit((it) => { it.x = 0.5; it.y = 0.5; it.rot = 0; }); syncEditor(); });
  F('it-del').addEventListener('click', () => { const it = selected(); if (it) removeItem(it.id); });
  function removeItem(id) {
    const it = state.items.find((i) => i.id === id); if (!it) return;
    state.items = state.items.filter((i) => i.id !== id);
    if (state.sel === id) state.sel = state.items.length ? state.items[state.items.length - 1].id : null;
    renderLayers(); syncEditor(); update([it.face], true);
  }
  const currentFace = () => (selected() || {}).face || 'front';
  F('add-text').addEventListener('click', () => {
    const face = currentFace(), [, fh] = faceDims(face);
    const it = newText({ face, text: '새 글자', bold: false, size: Math.round(clamp(fh * 0.12, 8, 40)), y: 0.62, color: lum(boardColor()) < 0.4 ? '#ffffff' : '#1d1f22' });
    state.items.push(it); state.sel = it.id; renderLayers(); syncEditor(); update([face], true);
    F('it-text').focus(); F('it-text').select();
  });
  F('add-img').addEventListener('change', (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    if (!/^image\//.test(file.type)) { status('그림 파일만 첨부할 수 있습니다.'); return; }
    if (file.size > 15 * 1024 * 1024) { status('15MB보다 작은 그림을 첨부해 주세요.'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const face = currentFace(), [fw] = faceDims(face);
        const it = { id: ++uid, type: 'image', face, x: 0.5, y: 0.4, rot: 0, size: Math.round(clamp(fw * 0.35, 10, 200)), img, name: file.name };
        state.items.push(it); state.sel = it.id; renderLayers(); syncEditor(); update([face], true);
        status(`${file.name}을(를) ${FACES[face]}에 넣었습니다.`);
      };
      img.onerror = () => status('그림을 읽지 못했습니다. PNG나 JPG 파일로 다시 시도해 주세요.');
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
  const loadFont = (it) => { if (it && it.type === 'text' && document.fonts) document.fonts.load(fontOf(it, 40), it.text || '가').then(() => update([it.face])).catch(() => {}); };

  /* ---------- Panel controls ---------- */
  const panel = $('#panel');
  panel.addEventListener('submit', (e) => e.preventDefault());
  const radios = (name, key, after) => $$(`input[name="${name}"]`).forEach((r) => r.addEventListener('change', () => { state[key] = r.value; update(null); if (after) after(); }));
  // text still in the default ink follows the background, so it stays readable on dark boxes
  const INK = '#1d1f22', PAPER = '#ffffff';
  const fitInk = () => { const dark = lum(boardColor()) < 0.4; state.items.forEach((it) => { if (it.type === 'text' && (it.color === INK || it.color === PAPER)) it.color = dark ? PAPER : INK; }); syncEditor(); };
  radios('liner', 'liner'); radios('board', 'board'); radios('paint', 'paint', fitInk); radios('tape', 'tape');
  [['liner-g', 'linerG'], ['inner-g', 'innerG'], ['medium-g', 'mediumG']].forEach(([id, k]) => F(id).addEventListener('change', (e) => { state[k] = e.target.value ? +e.target.value : ''; update(null); }));
  F('inner').addEventListener('change', (e) => { state.inner = e.target.value; update(null); });
  F('paint-custom').addEventListener('input', (e) => {
    state.custom = e.target.value; state.paint = 'custom'; F('pt-custom').checked = true;
    $('#pt-custom + label').style.setProperty('--sw', state.custom); fitInk(); update(null);
  });
  const dimInputs = [['d-l', 'l', 50], ['d-w', 'w', 50], ['d-h', 'h', 20]];
  dimInputs.forEach(([id, k, lo]) => {
    const el = F(id);
    el.addEventListener('input', () => { const v = Math.round(+el.value); if (v >= lo && v <= 1500) { state[k] = v; el.removeAttribute('aria-invalid'); update(null); syncEditor(); } });
    el.addEventListener('change', () => { const v = clamp(Math.round(+el.value) || state[k], lo, 1500); el.value = v; state[k] = v; update(null); syncEditor(); });
  });
  const presets = $('#presets');
  POST.forEach(([name, l, w, h]) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = `${name} ${l}×${w}×${h}`;
    b.addEventListener('click', () => { Object.assign(state, { l, w, h }); F('d-l').value = l; F('d-w').value = w; F('d-h').value = h; update(null); syncEditor(); });
    presets.append(b);
  });

  /* ---------- View tabs, angles, spin, drag to turn ---------- */
  const hints = { '3d': '끌어서 돌려 보세요', flat: '펼친 원단을 바깥쪽에서 본 모습입니다', section: '원단을 잘라 본 단면입니다' };
  $$('.tabs [role="tab"]').forEach((t) => t.addEventListener('click', () => setView(t.dataset.view)));
  $('.tabs').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const tabs = $$('.tabs [role="tab"]'), i = tabs.findIndex((t) => t.dataset.view === state.view);
    const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; setView(n.dataset.view); n.focus();
  });
  function setView(v) {
    state.view = v;
    $$('.tabs [role="tab"]').forEach((t) => { const on = t.dataset.view === v; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; });
    stageWrap.dataset.view = v; stageWrap.setAttribute('aria-labelledby', `tab-${v}`);
    $('[data-tools="3d"]').hidden = v !== '3d';
    $('#stage-hint').textContent = hints[v];
    stage.setAttribute('aria-label', v === '3d' ? '만든 상자를 입체로 보여 주는 그림' : v === 'flat' ? '상자를 펼친 전개도' : '골판지 원단의 단면 그림');
    redraw(); if (v === '3d' && state.spin) spinLoop();
  }
  function turnTo([yaw, pitch]) {
    stopSpin();
    if (still) { state.yaw = yaw; state.pitch = pitch; redraw(); return; }
    const y0 = state.yaw, p0 = state.pitch, t0 = performance.now();
    const dy = ((((yaw - y0) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 650), e = 1 - Math.pow(1 - k, 3);
      state.yaw = y0 + dy * e; state.pitch = p0 + (pitch - p0) * e; drawStage();
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  $$('[data-angle]').forEach((b) => b.addEventListener('click', () => turnTo(ANGLES[b.dataset.angle])));
  let spinning = false;
  function spinLoop() {
    if (spinning) return; spinning = true;
    const tick = () => { if (!state.spin || state.view !== '3d') { spinning = false; return; } state.yaw += 0.006; drawStage(); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }
  const stopSpin = () => { state.spin = false; F('spin').checked = false; };
  F('spin').addEventListener('change', (e) => { state.spin = e.target.checked; if (state.spin) spinLoop(); });
  F('show-dims').addEventListener('change', (e) => { state.dims = e.target.checked; redraw(); });
  let turn = null;
  stage.addEventListener('pointerdown', (e) => { if (state.view !== '3d') return; turn = { x: e.clientX, y: e.clientY, yaw: state.yaw, pitch: state.pitch }; stopSpin(); stage.setPointerCapture(e.pointerId); });
  stage.addEventListener('pointermove', (e) => {
    if (!turn) return;
    state.yaw = turn.yaw + (e.clientX - turn.x) * 0.01;
    state.pitch = clamp(turn.pitch + (e.clientY - turn.y) * 0.01, -1.45, 1.45);
    redraw();
  });
  const endTurn = () => { turn = null; };
  stage.addEventListener('pointerup', endTurn); stage.addEventListener('pointercancel', endTurn);
  stage.addEventListener('keydown', (e) => {
    const k = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, -0.12], ArrowDown: [0, 0.12] }[e.key];
    if (!k || state.view !== '3d') return; e.preventDefault(); stopSpin();
    state.yaw += k[0]; state.pitch = clamp(state.pitch + k[1], -1.45, 1.45); redraw();
  });
  stage.tabIndex = 0;
  addEventListener('resize', redraw);

  /* ---------- Export ---------- */
  const status = (t) => { $('#status').textContent = t; };
  const wrap = (g, text, maxW) => {
    const out = []; let line = '';
    [...text].forEach((ch) => { const t = line + ch; if (g.measureText(t).width > maxW && line) { out.push(line); line = ch.trimStart(); } else line = t; });
    if (line) out.push(line); return out;
  };
  const sheetName = () => `CSPACK-box-${state.l}x${state.w}x${state.h}-${state.board}.png`;
  async function makeSheet() {
      if (document.fonts) await document.fonts.ready;
      rebuild();
      const logo = new Image(); logo.src = window.CSPACK_LOGO; await logo.decode();
      const W = 2400, H = 1640, c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d');
      const sans = FONTS.gothic.css, disp = '"Bricolage Grotesque", "Black Han Sans", "Malgun Gothic", sans-serif';
      g.fillStyle = '#f6f9fb'; g.fillRect(0, 0, W, H);
      // header
      g.drawImage(logo, 70, 44, 96 * 318 / 141, 96);
      g.textAlign = 'right'; g.textBaseline = 'alphabetic'; g.fillStyle = '#16324a';
      g.font = `800 52px ${disp}`; g.fillText('박스 시안 제원서', W - 70, 100);
      const d = new Date();
      g.font = `500 22px ${sans}`; g.fillStyle = '#5b6b7a';
      g.fillText(`CSPACK 박스 만들어 보기에서 저장, ${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`, W - 70, 138);
      g.fillStyle = '#1a6c99'; g.fillRect(70, 170, W - 140, 5);
      const label = (t, x, y) => { g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.font = `700 24px ${sans}`; g.fillStyle = '#1a6c99'; g.fillText(t, x, y); };
      const panelBox = (x, y, w, h, bg) => { g.fillStyle = bg; g.fillRect(x, y, w, h); g.strokeStyle = '#d5dde4'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, w - 2, h - 2); };
      const sub = (w, h, fn) => { const s = document.createElement('canvas'); s.width = w; s.height = h; fn(s.getContext('2d'), w, h); return s; };
      // 3D
      label('입체', 70, 222);
      const g3 = g.createRadialGradient(70 + 590, 240 + 360, 40, 70 + 590, 240 + 360, 700); g3.addColorStop(0, '#ffffff'); g3.addColorStop(1, '#e3f1f9');
      panelBox(70, 240, 1180, 780, g3);
      g.drawImage(sub(1180, 780, (s, w, h) => render3D(s, w, h, { dpr: 1.7, dims: true, fill: 0.36 })), 70, 240);
      // specs
      label('제원', 1310, 222);
      let y = 272;
      specRows().forEach(([k, v]) => {
        g.textAlign = 'left'; g.font = `500 23px ${sans}`; g.fillStyle = '#5b6b7a'; g.fillText(k, 1310, y);
        g.font = `600 25px ${sans}`; g.fillStyle = '#16324a';
        const lines = wrap(g, v, W - 70 - 1600); lines.forEach((ln, i) => g.fillText(ln, 1600, y + i * 30));
        y += 8 + Math.max(1, lines.length) * 30;
        g.fillStyle = '#e1e7ec'; g.fillRect(1310, y - 24, W - 70 - 1310, 1.5);
      });
      // dieline, section, prints
      const ry = 1095, rh = 440;
      label('전개도', 70, ry - 18); panelBox(70, ry, 1000, rh, '#ffffff');
      g.drawImage(sub(1000, rh, (s, w, h) => renderFlat(s, w, h, { dpr: 1.35 })), 70, ry);
      label('단면', 1110, ry - 18); panelBox(1110, ry, 720, rh, '#ffffff');
      g.drawImage(sub(720, rh, (s, w, h) => renderSection(s, w, h, { dpr: 1.3 })), 1110, ry);
      label('인쇄 항목', 1870, ry - 18); panelBox(1870, ry, W - 70 - 1870, rh, '#ffffff');
      g.textAlign = 'left'; g.font = `500 20px ${sans}`; g.fillStyle = '#16324a';
      let py = ry + 40; const maxPy = ry + rh - 20;
      const pl = printLines();
      if (!pl.length) { g.fillStyle = '#5b6b7a'; g.fillText('인쇄 없음', 1895, py); }
      for (let i = 0; i < pl.length; i++) {
        const lines = wrap(g, pl[i], W - 70 - 1895 - 24);
        if (py + lines.length * 27 > maxPy) { g.fillStyle = '#5b6b7a'; g.fillText(`외 ${pl.length - i}개 항목`, 1895, py); break; }
        lines.forEach((ln) => { g.fillText(ln, 1895, py); py += 27; }); py += 10;
      }
      // footer
      g.fillStyle = '#d5dde4'; g.fillRect(70, H - 76, W - 140, 2);
      g.font = `500 21px ${sans}`; g.fillStyle = '#5b6b7a'; g.textAlign = 'left';
      g.fillText('참고용 시뮬레이션입니다. 실제 사양과 단가는 견적 때 확정합니다. 수치에 (약)이 붙은 항목은 대략값입니다.', 70, H - 36);
      g.textAlign = 'right'; g.fillText('주식회사 씨에스팩 (CSPACK)   경기도 안성시 원곡면 원암로 142-15', W - 70, H - 36);

      return new Promise((res, rej) => c.toBlob((b) => b ? res(b) : rej(new Error('blob')), 'image/png'));
  }
  async function exportImage() {
    const btn = F('save-img');
    btn.disabled = true; btn.setAttribute('aria-busy', 'true'); status('이미지를 만드는 중입니다.');
    try {
      const blob = await makeSheet();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = sheetName();
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      status(`${a.download} 파일로 저장했습니다.`);
    } catch (err) {
      status('이미지를 저장하지 못했습니다. 다른 브라우저에서 다시 시도해 주세요.');
    } finally {
      btn.disabled = false; btn.removeAttribute('aria-busy');
    }
  }
  F('save-img').addEventListener('click', exportImage);

  // Quote: make the spec image, hand it to the quote form, then go there
  F('to-quote').addEventListener('click', async (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || !window.CSPACK_HANDOFF) return; // new tab: text only
    e.preventDefault();
    const link = e.currentTarget; if (link.getAttribute('aria-busy')) return;
    link.setAttribute('aria-busy', 'true'); status('견적 문의에 붙일 제원서 이미지를 만드는 중입니다.');
    let ok = false;
    try { ok = await CSPACK_HANDOFF.put(await makeSheet(), sheetName()); } catch (err) { ok = false; }
    link.removeAttribute('aria-busy');
    const url = new URL(link.href, location.href);
    if (ok) url.searchParams.set('img', '1');
    location.href = url.href;
  });

  /* ---------- Reset ---------- */
  function applyStateToForm() {
    const set = (name, v) => { const r = $(`input[name="${name}"][value="${v}"]`); if (r) r.checked = true; };
    set('liner', state.liner); set('board', state.board); set('paint', state.paint); set('tape', state.tape);
    F('liner-g').value = state.linerG; F('inner-g').value = state.innerG; F('medium-g').value = state.mediumG; F('inner').value = state.inner;
    F('d-l').value = state.l; F('d-w').value = state.w; F('d-h').value = state.h;
    F('paint-custom').value = state.custom; $('#pt-custom + label').style.setProperty('--sw', state.custom);
    F('spin').checked = state.spin; F('show-dims').checked = state.dims;
  }
  F('reset').addEventListener('click', () => {
    const view = state.view; state = fresh(); state.view = view; seedItems();
    applyStateToForm(); renderLayers(); syncEditor(); setView(view); update(null);
    status('처음 상태로 되돌렸습니다.');
  });

  /* ---------- Nav (shared look with the main page) ---------- */
  const nav = $('#nav'), toTop = $('.to-top'), menuBtn = nav.querySelector('.menu-btn'), menu = $('#menu');
  const setMenu = (open) => { nav.classList.toggle('is-open', open); menuBtn.setAttribute('aria-expanded', open); menuBtn.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기'); };
  menuBtn.addEventListener('click', () => setMenu(!nav.classList.contains('is-open')));
  menu.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('is-open')) { setMenu(false); menuBtn.focus(); } });
  const onScroll = () => {
    const y = scrollY, max = document.documentElement.scrollHeight - innerHeight, p = max > 0 ? y / max : 0;
    nav.classList.toggle('is-scrolled', y > 8); nav.style.setProperty('--p', p.toFixed(4));
    toTop.style.setProperty('--p', p.toFixed(4)); toTop.classList.toggle('is-shown', y > innerHeight * 0.8);
  };
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  /* ---------- Start ---------- */
  applyStateToForm(); renderLayers(); syncEditor(); setView('3d'); update(null);
  if (document.fonts) document.fonts.ready.then(() => update(null));
})();
