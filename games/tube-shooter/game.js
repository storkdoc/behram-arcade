/* VORTEX — a vector tube shooter in the spirit of the 1981 arcade classic.
   Plain canvas + Web Audio, no dependencies. (c) 2026 Behram Arcade */
(() => {
'use strict';

/* ============================== setup ============================== */
const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug') && params.get('debug') !== '0';
const canvas = document.getElementById('screen');
const ctx = canvas.getContext('2d', { alpha: false });
const bx1 = document.createElement('canvas').getContext('2d');
const FILTER_OK = new URLSearchParams(location.search).has('nofilter') ? false : (() => { try { bx1.filter = 'blur(2px)'; const ok = bx1.filter === 'blur(2px)'; bx1.filter = 'none'; return ok; } catch (e) { return false; } })();
let W = 0, H = 0, DPR = 1, U = 1;
let SA = { l: 0, r: 0, t: 0, b: 0 };   // safe-area insets (notch / home indicator) in canvas px; 0 on desktop
let viewBoxHook = null;                 // touch layout: returns the screen box the tube must fit in (between the thumb controls)

const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const sgn = v => v > 0 ? 1 : v < 0 ? -1 : 0;
const easeOut3 = t => 1 - Math.pow(1 - t, 3);
const easeIO = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
const store = {
  get(k, d) { try { const v = localStorage.getItem('vortex.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('vortex.' + k, JSON.stringify(v)); } catch (e) {} }
};

/* ============================== vector font ============================== */
const FONT_SRC = {
  A:'0602204246|0444', B:'06003041423303|3344453606', C:'40000646', D:'00204244260600', E:'40000646|0333', F:'400006|0333',
  G:'400006464323', H:'0006|4046|0343', I:'0040|2026|0646', J:'40460604', K:'0006|400346', L:'000646', M:'0600224046',
  N:'06004640', O:'0040460600', P:'0600404303', Q:'0040460600|2446', R:'0600404303|1346', S:'400003434606', T:'0040|2026',
  U:'00064640', V:'002640', W:'0016233640', X:'0046|4006', Y:'002240|2226', Z:'00400646',
  '0':'0040460600|0640', '1':'112026|1636', '2':'004043030646', '3':'00404606|0343', '4':'000343|4046', '5':'400003434606',
  '6':'400006464303', '7':'004016', '8':'0040460600|0343', '9':'4303004046',
  '-':'0343', '.':'2526', ':':'2122|2526', '!':'2024|2526', '/':'0640', '?':'0040422324|2526', '=':'0242|0444',
  '<':'400346', '>':'004306', "'":'2021', ',':'2517', '(':'30121436', ')':'10323416', '+':'2125|0343', '_':'0646',
  '←':'0343|0321|0325', '→':'0343|4321|4325', '↑':'2026|2002|2042', '↓':'2026|2604|2644', '#':'1016|3036|0242|0444'
};
const FONT = {};
for (const k in FONT_SRC) FONT[k] = FONT_SRC[k].split('|').map(s => { const p = []; for (let i = 0; i < s.length; i += 2) p.push([+s[i], +s[i + 1]]); return p; });

function text(str, x, y, size, color, align = 'left', alpha = 1, lw) {
  str = String(str).toUpperCase();
  const s = size / 6, adv = size;
  const width = str.length * adv - 2 * s;
  let x0 = align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = lw || Math.max(1, size * 0.085);
  ctx.beginPath();
  for (let i = 0; i < str.length; i++) {
    const g = FONT[str[i]];
    if (g) for (const pl of g) {
      ctx.moveTo(x0 + pl[0][0] * s, y + pl[0][1] * s);
      for (let j = 1; j < pl.length; j++) ctx.lineTo(x0 + pl[j][0] * s, y + pl[j][1] * s);
      if (pl.length === 1) ctx.lineTo(x0 + pl[0][0] * s + 0.5, y + pl[0][1] * s);
    }
    x0 += adv;
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
  return width;
}

/* ============================== webs ============================== */
function buildCorners(poly, n, closed) {
  const edges = []; const m = closed ? poly.length : poly.length - 1; let total = 0;
  for (let i = 0; i < m; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; const len = Math.hypot(b[0] - a[0], b[1] - a[1]); edges.push({ a, b, len }); total += len; }
  const c = edges.map(e => Math.max(1, Math.floor(e.len / total * n)));
  let sum = c.reduce((a, b) => a + b, 0);
  while (sum < n) { let bi = 0, bv = -1; edges.forEach((e, i) => { const v = e.len / c[i]; if (v > bv + 1e-9) { bv = v; bi = i; } }); c[bi]++; sum++; }
  while (sum > n) { let bi = -1, bv = 1e9; edges.forEach((e, i) => { if (c[i] > 1) { const v = e.len / (c[i] - 1); if (v < bv) { bv = v; bi = i; } } }); c[bi]--; sum--; }
  const out = [];
  edges.forEach((e, i) => { for (let k = 0; k < c[i]; k++) { const t = k / c[i]; out.push([lerp(e.a[0], e.b[0], t), lerp(e.a[1], e.b[1], t)]); } });
  if (!closed) out.push(poly[poly.length - 1].slice());
  return out;
}
function buildSmooth(fn, n, closed) {
  const S = 4000, pts = [];
  for (let i = 0; i <= S; i++) pts.push(fn(i / S));
  const cum = [0];
  for (let i = 1; i <= S; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = cum[S], step = total / n, count = closed ? n : n + 1, out = [];
  let j = 0;
  for (let k = 0; k < count; k++) {
    const target = Math.min(k * step, total);
    while (j < S - 1 && cum[j + 1] < target) j++;
    const seg = cum[j + 1] - cum[j], t = seg > 0 ? (target - cum[j]) / seg : 0;
    out.push([lerp(pts[j][0], pts[j + 1][0], t), lerp(pts[j][1], pts[j + 1][1], t)]);
  }
  return out;
}
function stepsPoly() {
  const u = 0.4, p = [[0, 0]]; let x = 0, y = 0;
  const seq = ['V', 'H', 'V', 'H', 'V', 'H', 'V'];
  for (const s of seq) { if (s === 'V') y += u; else x += u; p.push([x, y]); }
  x += u; p.push([x, y]);
  for (let i = seq.length - 1; i >= 0; i--) { if (seq[i] === 'V') y -= u; else x += u; p.push([x, y]); }
  return p;
}
const WEB_DEFS = [
  { name: 'CIRCLE', closed: true, fn: t => { const a = Math.PI / 2 + Math.PI / 16 - t * TAU; return [Math.cos(a), Math.sin(a)]; } },
  { name: 'SQUARE', closed: true, poly: [[-1, 1], [1, 1], [1, -1], [-1, -1]] },
  { name: 'PLUS', closed: true, poly: [[-1, 2], [1, 2], [1, 1], [2, 1], [2, -1], [1, -1], [1, -2], [-1, -2], [-1, -1], [-2, -1], [-2, 1], [-1, 1]] },
  { name: 'BOWTIE', closed: true, poly: [[-1, 0.8], [0, 0.32], [1, 0.8], [1, -0.8], [0, -0.32], [-1, -0.8]] },
  { name: 'CROSS', closed: true, poly: [[-0.75, 1.3], [0.75, 1.3], [0.35, 0.35], [1.3, 0.75], [1.3, -0.75], [0.35, -0.35], [0.75, -1.3], [-0.75, -1.3], [-0.35, -0.35], [-1.3, -0.75], [-1.3, 0.75], [-0.35, 0.35]] },
  { name: 'TRIANGLE', closed: true, poly: [[-1.15, 0.85], [1.15, 0.85], [0, -1.15]] },
  { name: 'CLOVER', closed: true, fn: t => { const a = Math.PI / 2 - t * TAU; const r = 0.64 - 0.36 * Math.cos(4 * a); return [r * Math.cos(a), r * Math.sin(a)]; } },
  { name: 'V', closed: false, camY: -1.05, poly: [[-1.3, -0.95], [0, 0.95], [1.3, -0.95]] },
  { name: 'STEPS', closed: false, camY: -1.1, poly: stepsPoly() },
  { name: 'U', closed: false, camY: -1.05, fn: t => {
      const L1 = 1.1, L2 = Math.PI, tot = 2 * L1 + L2, d = t * tot;
      if (d < L1) return [-1, -1 + d];
      if (d < L1 + L2) { const a = Math.PI - (d - L1); return [Math.cos(a), 0.1 + Math.sin(a) * 0.9]; }
      return [1, 0.1 - (d - L1 - L2)];
    } },
  { name: 'FLAT', closed: false, camY: -1.5, poly: [[-1.5, 0.6], [1.5, 0.6]] },
  { name: 'HEART', closed: true, fn: t => { const a = Math.PI - t * TAU; const s = Math.sin(a); return [16 * s * s * s / 17, -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 17]; } },
  { name: 'STAR', closed: true, poly: Array.from({ length: 16 }, (_, k) => { const a = Math.PI / 2 - k * TAU / 16; const r = k % 2 ? 0.52 : 1; return [r * Math.cos(a), r * Math.sin(a)]; }) },
  { name: 'W', closed: false, camY: -1.05, poly: [[-1.5, -0.9], [-0.75, 0.9], [0, -0.2], [0.75, 0.9], [1.5, -0.9]] },
  { name: 'BROKEN V', closed: false, camY: -1.05, poly: [[-1.5, -0.95], [-0.45, 0.95], [0.55, 0.15], [1.5, -0.95]] },
  { name: 'INFINITY', closed: true, noCenterBias: true, inwardFn: m => [sgn(m[0]) * 0.6, 0], fn: t => { const a = Math.PI / 2 - t * TAU; const d = 1 + Math.sin(a) * Math.sin(a); return [Math.cos(a) / d, Math.sin(a) * Math.cos(a) / d * 1.25]; } },
];
function finishWeb(d) {
  const n = d.closed ? 16 : 15;
  let pts = d.poly ? buildCorners(d.poly, n, d.closed) : buildSmooth(d.fn, n, d.closed);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, s = 1 / Math.max((x1 - x0) / 2, (y1 - y0) / 2);
  pts = pts.map(p => [(p[0] - cx) * s, (p[1] - cy) * s]);
  const P = i => pts[d.closed ? ((i % n) + n) % n : i];
  const lowest = () => { let best = 0, bv = -1e9; for (let i = 0; i < n; i++) { const a = P(i), b = P(i + 1); const v = (a[1] + b[1]) / 2 - (d.noCenterBias ? 0 : 0.12) * Math.abs((a[0] + b[0]) / 2); if (v > bv + 1e-6) { bv = v; best = i; } } return best; };
  let start;
  if (d.closed) { start = lowest(); if (P(start + 1)[0] < P(start)[0]) { pts.reverse(); start = lowest(); } }
  else { if (pts[0][0] > pts[n][0]) pts.reverse(); start = Math.floor(n / 2); }
  const w = { name: d.name, closed: d.closed, pts, n, camY: d.camY || 0, start, inward: [], railIn: [] };
  // inward normals per lane
  for (let i = 0; i < n; i++) {
    const a = P(i), b = P(i + 1), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let nx = -(b[1] - a[1]), ny = b[0] - a[0]; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    const tgt = d.closed ? (d.inwardFn ? d.inwardFn(m) : [0, 0]) : [0, -3];
    if (nx * (tgt[0] - m[0]) + ny * (tgt[1] - m[1]) < 0) { nx = -nx; ny = -ny; }
    w.inward.push([nx, ny]);
  }
  const rails = d.closed ? n : n + 1;
  for (let r = 0; r < rails; r++) {
    const A = w.inward[d.closed ? ((r - 1 + n) % n) : Math.max(0, r - 1)], B = w.inward[d.closed ? r % n : Math.min(n - 1, r)];
    let x = A[0] + B[0], y = A[1] + B[1]; const l = Math.hypot(x, y) || 1; w.railIn.push([x / l, y / l]);
  }
  return w;
}
const WEBS = WEB_DEFS.map(finishWeb);

/* ============================== palettes ============================== */
const PALETTES = [
  { web: '#2f5dff', lane: '#ffe81a', claw: '#ffe81a', flipper: '#ff2a2a', tanker: '#c23cff', spiker: '#21ff4a', spike: '#21ff4a', pulsar: '#3cf6ff', eshot: '#ffffff', shot: '#fffb9a' },
  { web: '#ff2b2b', lane: '#39ff52', claw: '#39ff52', flipper: '#c23cff', tanker: '#36d8ff', spiker: '#ffe81a', spike: '#36d8ff', pulsar: '#ffe81a', eshot: '#ffffff', shot: '#d6ff9a' },
  { web: '#ffe11c', lane: '#3e74ff', claw: '#3e74ff', flipper: '#29ff46', tanker: '#ff3030', spiker: '#36e6ff', spike: '#ff3a3a', pulsar: '#ff47e6', eshot: '#ffffff', shot: '#b8ccff' },
  { web: '#2ff0ff', lane: '#4b66ff', claw: '#ffe81a', flipper: '#2bff4c', tanker: '#c23cff', spiker: '#ff3333', spike: '#ff3333', pulsar: '#ffe81a', eshot: '#ffffff', shot: '#fffb9a' },
  { web: '#1a2140', lane: '#ffe81a', claw: '#ffe81a', flipper: '#ff2a2a', tanker: '#c23cff', spiker: '#21ff4a', spike: '#21ff4a', pulsar: '#3cf6ff', eshot: '#ffffff', shot: '#fffb9a' },
  { web: '#25ff48', lane: '#ff3030', claw: '#ff3030', flipper: '#ffe81a', tanker: '#3e74ff', spiker: '#ff47e6', spike: '#ff47e6', pulsar: '#36e6ff', eshot: '#ffffff', shot: '#ffc0c0' },
];
// v4 enemies: fixed colours (distinct from every palette's classic enemies), intro level, attract-screen tip
const NEWE = {
  phaser: { col: '#ffa33d', ghost: '#ffd29a', intro: 4, name: 'PHASER', pts: 250, tip: 'BLINKS 2-3 LANES. SHOOT WHERE THE GHOST IS' },
  warden: { col: '#9fb4ff', shield: '#36e6ff', intro: 5, name: 'WARDEN', pts: 300, tip: 'SHOOT IT WHILE IT VENTS TO OVERLOAD IT' },
  spark: { col: '#bffcff', core: '#36e6ff', intro: 7, name: 'SPARK', pts: 150, tip: 'HOMES IN. DODGE LATE OR LURE IT ONTO RIM FOES' },
  layer: { col: '#ff4fd8', mine: '#ff3a3a', intro: 8, name: 'MINE LAYER', pts: 350, tip: 'ITS MINES ARM ON THE RIM AND WALL OFF LANES' },
};
const RAINBOW = ['#ff2a2a', '#ffe81a', '#2bff4c', '#36e6ff', '#3e74ff', '#ff47e6', '#ffffff'];

/* ============================== projection ============================== */
const DD = 1.0, LL = 4.2;
let camZ = 0, rot = 0;
let view = { F: 100, cx: 0, cy: 0, camY: 0 };
let web = WEBS[0], pal = PALETTES[0];

function computeView(w, box) {
  const [ax0, ay0, ax1, ay1] = box || (viewBoxHook && viewBoxHook()) || [SA.l + W * 0.035, SA.t + H * 0.115, W - SA.r - W * 0.035, H - SA.b - H * 0.035];
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const p of w.pts) for (const zw of [-0.18, LL]) {
    const s = 1 / (DD + zw), x = p[0] * s, y = (p[1] - w.camY) * s;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const F = Math.min((ax1 - ax0) / (x1 - x0), (ay1 - ay0) / (y1 - y0));
  return { F, cx: (ax0 + ax1) / 2 - F * (x0 + x1) / 2, cy: (ay0 + ay1) / 2 - F * (y0 + y1) / 2, camY: w.camY };
}
function proj(x, y, zw) {
  const d = DD + zw - camZ;
  if (d < 0.06) return null;
  if (rot) { const c = Math.cos(rot), s = Math.sin(rot); const nx = x * c - y * s; y = x * s + y * c; x = nx; }
  const s = view.F / d;
  return [view.cx + x * s, view.cy + (y - view.camY) * s];
}
function scaleAt(zw) { const d = DD + zw - camZ; return d < 0.06 ? 0 : view.F / d; }
function seg3(x1, y1, z1, x2, y2, z2) {
  const N = 0.1; const d1 = DD + z1 - camZ, d2 = DD + z2 - camZ;
  if (d1 < N && d2 < N) return;
  if (d1 < N) { const t = (N - d1) / (d2 - d1); x1 += (x2 - x1) * t; y1 += (y2 - y1) * t; z1 += (z2 - z1) * t; }
  else if (d2 < N) { const t = (N - d2) / (d1 - d2); x2 += (x1 - x2) * t; y2 += (y1 - y2) * t; z2 += (z1 - z2) * t; }
  const a = proj(x1, y1, z1), b = proj(x2, y2, z2);
  if (!a || !b) return;
  ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
}
const wrapLane = l => web.closed ? ((l % web.n) + web.n) % web.n : clamp(l, 0, web.n - 1);
const wrapRail = r => web.closed ? ((r % web.n) + web.n) % web.n : clamp(r, 0, web.n);
const rail = i => web.pts[web.closed ? ((i % web.n) + web.n) % web.n : clamp(i, 0, web.n)];
function laneDiff(a, b) { let d = b - a; if (web.closed) { d = ((d % web.n) + web.n) % web.n; if (d > web.n / 2) d -= web.n; } return d; }
function railF(f) { const i = Math.floor(f), t = f - i, a = rail(i), b = rail(i + 1); return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]; }
function threatPan(f) {   // f = rail position of the threat (lane centre = lane + 0.5). Left ear = the threat lies the way
  // the LEFT key (◀ / ArrowLeft, higher lane index) moves the claw; right ear = the way the RIGHT key moves it. Louder to
  // one side the closer it is along the rim; a threat in the claw's own lane is centred. (Screen-x panning was tried
  // first and rejected: at the side of a round tube both neighbours are on the same side of the screen.)
  if (!web || !web.n) return 0;
  const c = player.pos != null ? player.pos : player.lane + 0.5;
  let d = f - c; if (web.closed) { const n = web.n; d = ((d % n) + n) % n; if (d > n / 2) d -= n; }
  if (Math.abs(d) < 0.75) return 0;
  return -Math.sign(d) * Math.min(0.85, 0.3 + 0.22 * Math.abs(d));
}
function laneMid(l) { const a = rail(l), b = rail(l + 1); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
function inwardF(f) { const i = Math.floor(f), t = f - i; const a = web.inward[wrapLane(i)], b = web.inward[wrapLane(i + 1)] || a; let x = lerp(a[0], b[0], t), y = lerp(a[1], b[1], t); const l = Math.hypot(x, y) || 1; return [x / l, y / l]; }

function flipSpan(lane, dir, t) {
  let pi, ai, bi;
  if (dir > 0) { pi = lane + 1; ai = lane; bi = lane + 2; } else { pi = lane; ai = lane + 1; bi = lane - 1; }
  const P = rail(pi), A = rail(ai), B = rail(bi);
  const a0 = Math.atan2(A[1] - P[1], A[0] - P[0]), a1 = Math.atan2(B[1] - P[1], B[0] - P[0]);
  let da = a1 - a0; while (da > Math.PI) da -= TAU; while (da <= -Math.PI) da += TAU;
  const inw = web.railIn[web.closed ? wrapRail(pi) : clamp(pi, 0, web.n)];
  const am = a0 + da / 2;
  if (Math.cos(am) * inw[0] + Math.sin(am) * inw[1] < 0) da = da - sgn(da || 1) * TAU;
  const e = easeIO(t);
  const r = lerp(Math.hypot(A[0] - P[0], A[1] - P[1]), Math.hypot(B[0] - P[0], B[1] - P[1]), e), ang = a0 + da * e;
  return [P, [P[0] + Math.cos(ang) * r, P[1] + Math.sin(ang) * r]];
}
function spanOf(e) { return e.flipping ? flipSpan(e.lane, e.dir, e.ft) : [rail(e.lane), rail(e.lane + 1)]; }
// draw closed/open polygon of local (u, dz) points on a span at depth z
function shape(E0, E1, z, pts, close = true, su = 1) {
  let first = true;
  for (const q of pts) {
    const u = 0.5 + (q[0] - 0.5) * su;
    const p = proj(E0[0] + (E1[0] - E0[0]) * u, E0[1] + (E1[1] - E0[1]) * u, (z + q[1] * su) * LL);
    if (!p) return;
    if (first) { ctx.moveTo(p[0], p[1]); first = false; } else ctx.lineTo(p[0], p[1]);
  }
  if (close) ctx.closePath();
}

/* ============================== haptics (day 3, 2026-10-30) ==============================
   Rumble on gamepads (Gamepad API vibrationActuator 'dual-rumble', Chrome/Edge/Safari pads; Firefox hapticActuators) and
   short buzzes on touch devices that support navigator.vibrate (Android; iOS Safari has no vibration API, so iPhones get
   the audio + visual cues only). Driven by the same event names as Sound.play, so every big moment has a feel: death,
   rim grab, Superzapper, warp, kills, bonus life, mine/spark blasts, wall bumps and the incoming-shot warning.
   Only the device you are playing with buzzes (last input wins). H toggles haptics (stored); independent of mute. */
const HAPTIC = {   // name: [ms, strong, weak]
  die: [460, 1, 0.8], capture: [380, 0.75, 0.5], zap: [720, 0.9, 1], zap2: [260, 0.5, 0.65], zkill: [40, 0.15, 0.45],
  hit: [35, 0, 0.4], fusefizz: [240, 0.2, 0.6], fusetick: [25, 0, 0.3], tanker: [70, 0.35, 0.45], bump: [70, 0.45, 0], flipbump: [90, 0.6, 0.35], notch: [55, 0.55, 0.2], life: [220, 0.2, 0.7], warp: [900, 0.15, 0.45],
  mineboom: [200, 0.6, 0.6], sparkboom: [260, 0.75, 0.6], shotwarn: [90, 0.3, 0.7], pack: [160, 0.3, 0.8], newenemy: [120, 0.2, 0.5], pup: [180, 0.3, 0.8],
  jump: [90, 0.2, 0.55], land: [50, 0.35, 0.1], dodge: [140, 0.15, 0.7], grabwarn: [110, 0.45, 0.25], grabimminent: [180, 0.7, 0.55], fusewarn: [85, 0.35, 0.55], zapwarn: [130, 0.4, 0.35], zapcharge: [60, 0.15, 0.4], zaprecharge: [240, 0.35, 0.8], spikewarn: [45, 0.1, 0.35], overheat: [70, 0.25, 0.15], parry: [60, 0.2, 0.6], shortout: [90, 0.45, 0.6], rimshot: [45, 0.5, 0.3], rimclutch: [110, 0.8, 0.5], spikecut: [30, 0.1, 0.4], vswarn: [160, 0.5, 0.5], vsland: [260, 0.8, 0.5], vssend: [60, 0.1, 0.5], vscounter: [90, 0.2, 0.7], cleantube: [160, 0.5, 0.6], fuseboom: [90, 0.45, 0.35], fusechain: [260, 0.8, 0.7]
};
const Haptics = {
  on: store.get('haptics', true), src: 'kbm', pad: null, lastT: {}, log: [],
  fire(n) {
    const h = HAPTIC[n]; if (!h || !this.on) return;
    const now = performance.now(); if (now - (this.lastT[n] || -1e9) < (n === 'hit' || n === 'zkill' ? 60 : 30)) return; this.lastT[n] = now;
    let dev = null;
    try {
      if (this.src === 'pad' && this.pad) {
        const g = this.pad, va = g.vibrationActuator;
        if (va && va.playEffect) { va.playEffect(va.type === 'vibration' ? 'vibration' : 'dual-rumble', { startDelay: 0, duration: h[0], strongMagnitude: h[1], weakMagnitude: h[2] }).catch(() => {}); dev = 'pad'; }
        else if (g.hapticActuators && g.hapticActuators[0] && g.hapticActuators[0].pulse) { g.hapticActuators[0].pulse(Math.max(h[1], h[2]), h[0]); dev = 'pad'; }
      } else if (this.src === 'touch' && navigator.vibrate) { navigator.vibrate(Math.min(h[0], 120) | 0); dev = 'touch'; }
    } catch (e) {}
    if (this.log.length > 200) this.log.shift(); this.log.push({ n, dev, ms: h[0] });
  },
  toggle() { this.on = !this.on; store.set('haptics', this.on); if (this.on) this.fire('pack'); return this.on; }
};
addEventListener('keydown', () => { Haptics.src = 'kbm'; }, true);
addEventListener('pointerdown', e => { Haptics.src = e.pointerType === 'touch' ? 'touch' : 'kbm'; }, true);

/* ============================== sound ============================== */
const Sound = {
  ac: null, out: null, noiseBuf: null, humGain: null, muted: !!store.get('muted', false),
  init() {
    if (this.ac) { if (this.ac.state === 'suspended') this.ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ac = this.ac = new AC();
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.connect(ac.destination);
    this.out = ac.createGain(); this.out.gain.value = this.muted ? 0 : 0.6; this.out.connect(comp);
    const len = ac.sampleRate * 2, b = ac.createBuffer(1, len, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = b;
    const hum = ac.createOscillator(); hum.type = 'sawtooth'; hum.frequency.value = 62;
    const lfo = ac.createOscillator(); lfo.frequency.value = 9; const lg = ac.createGain(); lg.gain.value = 18; lfo.connect(lg); lg.connect(hum.frequency); lfo.start();
    const hf = ac.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 1100;
    this.humGain = ac.createGain(); this.humGain.gain.value = 0;
    hum.connect(hf); hf.connect(this.humGain); this.humGain.connect(this.out); hum.start();
  },
  // iOS / Android only start Web Audio inside a user gesture (touchend / pointerup / click / keydown):
  // resume the context there and play one silent sample so later sounds are allowed
  unlock() {
    this.init(); const ac = this.ac; if (!ac) return; Voice.unlock();
    if (ac.state !== 'running') { try { ac.resume(); } catch (e) {} }
    if (!this.unlocked) { try { const b = ac.createBuffer(1, 1, 22050), s = ac.createBufferSource(); s.buffer = b; s.connect(ac.destination); s.start(0); this.unlocked = true; } catch (e) {} }
  },
  toggle() {
    this.muted = !this.muted; store.set('muted', this.muted);
    if (this.out) this.out.gain.setTargetAtTime(this.muted ? 0 : 0.6, this.ac.currentTime, 0.02);
  },
  hum(v) { if (this.humGain) this.humGain.gain.setTargetAtTime(v, this.ac.currentTime, 0.03); },
  tone(type, f0, f1, dur, vol = 0.15, delay = 0) {
    const ac = this.ac; if (!ac) return; const t = ac.currentTime + delay;
    const o = ac.createOscillator(), g = ac.createGain(); o.type = type;
    o.frequency.setValueAtTime(f0, t); if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.dest || this.out); o.start(t); o.stop(t + dur + 0.05);
  },
  // noise burst into an arbitrary node (used by the layered superzapper / spark sounds)
  nz(dest, t, dur, vol, type, f0, f1, q = 1) {
    const ac = this.ac, s = ac.createBufferSource(); s.buffer = this.noiseBuf;
    const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  },
  osc(dest, type, t, dur, vol, pts, att = 0.006) {   // pts: [[time offset, freq], ...] exponential glide
    const ac = this.ac, o = ac.createOscillator(), g = ac.createGain(); o.type = type;
    o.frequency.setValueAtTime(pts[0][1], t + pts[0][0]); for (let i = 1; i < pts.length; i++) o.frequency.exponentialRampToValueAtTime(Math.max(1, pts[i][1]), t + pts[i][0]);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05); return o;
  },
  crunchBus(gain) {   // soft-clip bus: tanh waveshaper for a gritty, loud-but-safe electric crack
    const ac = this.ac;
    if (!this.crunch) { const n = 1024, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * 3.2) / Math.tanh(3.2); } this.crunch = c; }
    const ws = ac.createWaveShaper(); ws.curve = this.crunch; ws.oversample = '2x';
    const g = ac.createGain(); g.gain.value = gain; g.connect(ws); ws.connect(this.out);
    setTimeout(() => { try { g.disconnect(); ws.disconnect(); } catch (e) {} }, 2500);
    return g;
  },
  // SUPERZAPPER: sub drop + thunder crack + detuned electric buzz through a sweeping band-pass + charge/discharge sweep
  // + a cloud of random high crackles + a shimmering tail. ~1.3 s.
  zapBig() {
    const ac = this.ac, t = ac.currentTime + 0.005, out = this.out, bus = this.crunchBus(0.85);
    this.osc(out, 'sine', t, 1.25, 0.55, [[0, 170], [1.1, 24]], 0.004);                 // sub drop (clean)
    this.osc(out, 'triangle', t, 0.5, 0.25, [[0, 95], [0.45, 38]], 0.003);
    this.nz(bus, t, 0.95, 0.55, 'lowpass', 9500, 160, 0.7);                              // thunder crack
    this.nz(bus, t, 0.12, 0.5, 'highpass', 3000, 9000, 0.7);                             // initial snap
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 5;
    bp.frequency.setValueAtTime(260, t); bp.frequency.exponentialRampToValueAtTime(3800, t + 0.28); bp.frequency.exponentialRampToValueAtTime(420, t + 1.2);
    const bg = ac.createGain(); bg.gain.setValueAtTime(0.0001, t); bg.gain.exponentialRampToValueAtTime(0.5, t + 0.02); bg.gain.exponentialRampToValueAtTime(0.0001, t + 1.25);
    bp.connect(bg); bg.connect(bus);
    for (const f of [55, 58.3, 110.6]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(bp); o.start(t); o.stop(t + 1.3); }
    this.osc(bus, 'square', t, 0.24, 0.07, [[0, 90], [0.22, 3400]]);                     // charge...
    this.osc(bus, 'sawtooth', t + 0.2, 1.0, 0.08, [[0, 3400], [0.95, 45]]);               // ...discharge
    for (let i = 0; i < 26; i++) {                                                        // crackle cloud, densest at the start
      const d = Math.pow(Math.random(), 1.7) * 1.1, f = rand(2200, 9500);
      this.nz(bus, t + d, rand(0.012, 0.05), rand(0.12, 0.32) * (1 - d * 0.5), Math.random() < 0.5 ? 'highpass' : 'bandpass', f, f * rand(0.5, 1.2), rand(0.8, 4));
    }
    // shimmer tail with fast vibrato
    const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 13; lg.gain.value = 45; lfo.connect(lg); lfo.start(t); lfo.stop(t + 1.3);
    for (const f of [1760, 2637]) { const o = this.osc(out, 'triangle', t + 0.06, 1.1, 0.045, [[0, f], [1.05, f * 0.7]], 0.03); lg.connect(o.frequency); }
  },
  sparkBoom() {
    const ac = this.ac, t = ac.currentTime + 0.005, bus = this.crunchBus(0.7);
    this.nz(bus, t, 0.7, 0.5, 'lowpass', 7000, 150, 0.7); this.osc(bus, 'sawtooth', t, 0.5, 0.12, [[0, 900], [0.48, 60]]);
    this.osc(this.out, 'sine', t, 0.5, 0.35, [[0, 120], [0.45, 35]]);
    for (let i = 0; i < 9; i++) { const d = Math.random() * 0.45, f = rand(3000, 9000); this.nz(bus, t + d, rand(0.01, 0.04), rand(0.1, 0.25), 'highpass', f, f, 1); }
  },
  noise(dur, vol, f0, f1, q = 1, type = 'bandpass', delay = 0) {
    const ac = this.ac; if (!ac) return; const t = ac.currentTime + delay;
    const s = ac.createBufferSource(); s.buffer = this.noiseBuf;
    const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.dest || this.out); s.start(t, Math.random() * 1.0); s.stop(t + dur + 0.05);
  },
  // bonus-warp gate: a bright chime that climbs a pentatonic scale with the streak (Tempest 2000 bonus round)
  gate(k) {
    Haptics.fire('pup');
    if (!this.ac || this.muted) return;
    const P = [0, 2, 4, 7, 9], st = P[k % 5] + 12 * Math.min(2, Math.floor(k / 5)), f = 523.25 * Math.pow(2, st / 12);
    this.tone('triangle', f, f, 0.2, 0.09); this.tone('sine', f * 2, f * 2.01, 0.14, 0.05, 0.02); this.tone('sine', f * 0.5, f * 0.5, 0.25, 0.05);
  },
  // warp spike guide: a 'parking sensor' blip, higher and faster as the spike tip gets closer (k: 0 far .. 1 at the tip)
  spikeBeep(k) {
    Haptics.fire('spikewarn');
    if (!this.ac || this.muted) return;
    const f = 520 * Math.pow(2, 1.6 * k);
    this.tone('triangle', f, f * 1.03, 0.05, 0.075); this.tone('sine', f * 2, f * 2, 0.03, 0.03);
  },
  /* THREAT RADAR AUDIO (2026-12-05): rim warning cues are panned (StereoPannerNode) to the ear on the side of the
     move key that leads TOWARD the threat along the rim (left ear = toward ◀, right ear = toward ▶), stronger when
     closer; same-lane threats stay centred. With headphones or stereo speakers the chirp says which way to dodge.
     Plain centred cue where StereoPanner is missing or when turned off (B key / VORTEX.panOn). */
  dest: null, panLog: [], panOn: store.get('pan3d', true),
  playAt(n, pan) {
    pan = Math.max(-1, Math.min(1, +pan || 0)); let node = false;
    if (this.ac && !this.muted && this.panOn && this.ac.createStereoPanner && Math.abs(pan) > 0.02) {
      try { const p = this.ac.createStereoPanner(); p.pan.value = pan; p.connect(this.out); this.dest = p; node = true; setTimeout(() => { try { p.disconnect(); } catch (e) {} }, 1600); } catch (e) { this.dest = null; }
    }
    try { this.play(n); } finally { this.dest = null; }
    this.panLog.push({ n, pan: +pan.toFixed(2), node }); if (this.panLog.length > 40) this.panLog.shift();
  },
  play(n) {
    Haptics.fire(n);
    if (!this.ac || this.muted) return;
    switch (n) {
      case 'shoot': this.tone('square', 1500, 300, 0.075, 0.045); break;
      case 'overheat': this.noise(0.32, 0.09, 7000, 2200, 2, 'highpass'); this.tone('sawtooth', 620, 180, 0.22, 0.05); break;   // steam hiss + droop: barrel just overheated
      case 'sputter': this.tone('square', 700, 160, 0.06, 0.04); this.noise(0.05, 0.05, 3000, 1200, 2); break;   // weak 'pfft' shot from a hot barrel
      case 'hit': this.noise(0.42, 0.38, 3200, 160, 0.8); this.tone('triangle', 340, 50, 0.3, 0.16); break;
      case 'tanker': this.noise(0.5, 0.42, 1800, 90, 0.7); this.tone('sawtooth', 220, 40, 0.4, 0.12); break;
      case 'spike': this.tone('square', 2600, 1900, 0.035, 0.035); break;
      case 'stop': this.tone('triangle', 2200, 3300, 0.05, 0.05); this.noise(0.04, 0.05, 9000, 4000, 2, 'highpass'); break;   // enemy shot shot down: glassy tick
      case 'parry': this.tone('triangle', 1568, 1568, 0.12, 0.07); this.tone('triangle', 2349, 2349, 0.14, 0.06, 0.03); this.tone('sine', 3136, 4186, 0.16, 0.05, 0.06); this.noise(0.08, 0.08, 9000, 3000, 2, 'highpass'); break;   // BLOCK: bright chord
      case 'spikecut': this.tone('triangle', 2637, 1760, 0.07, 0.07); this.tone('square', 3520, 3520, 0.03, 0.03, 0.03); this.noise(0.05, 0.08, 9000, 5000, 2, 'highpass'); break;   // CLEAN TUBE: a lane's spike snapped off at the root
      case 'fusetick': this.tone('square', 1320, 1320, 0.025, 0.04); this.noise(0.05, 0.03, 6000, 3000, 2, 'bandpass'); break;   // BURNING FUSE: last 3 s (crackly tick)
      case 'fusefizz': this.noise(0.6, 0.12, 5000, 400, 1.4, 'bandpass'); this.tone('sine', 660, 90, 0.5, 0.07); this.tone('triangle', 1760, 220, 0.35, 0.03, 0.05); break;   // BURNING FUSE: the leftover fuseballs fizzle out (hiss + falling whine)
      case 'fuseboom': this.noise(0.28, 0.16, 900, 120, 1.2, 'lowpass'); this.tone('sine', 140, 48, 0.3, 0.13); this.noise(0.12, 0.06, 7000, 2500, 2, 'bandpass', 0.01); break;   // FUSE CHAIN: a lone fuseball pops (thump + crackle)
      case 'fusechain': this.noise(0.5, 0.2, 1400, 90, 1.1, 'lowpass'); this.tone('sine', 120, 36, 0.55, 0.17); this.tone('sawtooth', 1800, 160, 0.34, 0.05, 0.02); this.noise(0.3, 0.08, 9000, 3000, 2.2, 'bandpass', 0.03); [784, 988, 1175, 1568].forEach((f, i) => this.tone('triangle', f, f * 1.01, 0.12, 0.05, 0.08 + i * 0.045)); break;   // FUSE CHAIN with victims: deep blast, electric tear, rising chord
      case 'zaprecharge': this.tone('sawtooth', 220, 1760, 0.32, 0.05); this.tone('sine', 110, 880, 0.34, 0.08); [1319, 1760, 2637].forEach((f, i) => this.tone('triangle', f, f, 0.14, 0.06, 0.28 + i * 0.05)); this.noise(0.3, 0.07, 9000, 3500, 2, 'bandpass', 0.05); break;   // ZAP RECHARGE: rising charge sweep + bright 3-note ping
      case 'cleantube': [1047, 1319, 1568, 2093].forEach((f, i) => { this.tone('triangle', f, f, 0.16, 0.07, i * 0.06); this.tone('sine', f * 2, f * 2, 0.1, 0.03, i * 0.06 + 0.02); }); this.noise(0.4, 0.06, 12000, 6000, 1.5, 'highpass'); break;   // CLEAN TUBE bonus: bright rising arpeggio + air
      case 'rimshot': this.noise(0.09, 0.2, 3800, 2200, 1.4, 'bandpass'); this.tone('triangle', 1760, 1240, 0.05, 0.09); this.tone('sine', 210, 120, 0.12, 0.12); break;   // RIM SHOT: snare-style rim crack (stick on rim) + body thump
      case 'rimclutch': this.noise(0.12, 0.24, 4200, 2000, 1.4, 'bandpass'); this.tone('triangle', 1976, 1320, 0.06, 0.1); this.tone('sine', 180, 90, 0.18, 0.15); [988, 1319, 1976].forEach((f, i) => this.tone('square', f, f, 0.06, 0.045, 0.06 + i * 0.045)); break;   // CLUTCH RIM SHOT: harder crack + rising sting
      case 'shortout': this.tone('sawtooth', 2400, 90, 0.32, 0.07); this.noise(0.3, 0.12, 6000, 400, 2.5, 'bandpass'); this.tone('triangle', 1318, 1318, 0.1, 0.06, 0.02); this.tone('triangle', 1976, 1976, 0.14, 0.05, 0.06); break;   // SHORT-CIRCUIT: crackle + falling arc + chord
      case 'fuselock': this.tone('sine', 1250, 2500, 0.07, 0.06); this.tone('triangle', 2500, 2500, 0.04, 0.03, 0.07); break;   // fuseball crossing a lane near you: shootable now
      case 'flip': this.tone('triangle', 520, 880, 0.05, 0.05); break;
      case 'eshot': this.tone('sawtooth', 260, 900, 0.09, 0.035); break;
      case 'die': this.noise(1.6, 0.6, 5000, 60, 0.6, 'lowpass'); this.tone('sawtooth', 500, 30, 1.4, 0.2); break;
      case 'capture': this.tone('sawtooth', 300, 40, 1.3, 0.16); this.tone('square', 150, 30, 1.3, 0.08); break;
      case 'killcam': this.tone('sine', 82, 41, 0.5, 0.16); this.tone('square', 1320, 1320, 0.05, 0.03, 0.02); this.tone('square', 990, 990, 0.05, 0.03, 0.09); break;
      case 'zap': this.zapBig(); break;
      case 'zap2': { const b = this.crunchBus(0.7), t = this.ac.currentTime; this.nz(b, t, 0.45, 0.45, 'lowpass', 8000, 300, 0.7); this.osc(b, 'sawtooth', t, 0.4, 0.1, [[0, 140], [0.12, 2400], [0.38, 90]]); this.osc(this.out, 'sine', t, 0.4, 0.35, [[0, 130], [0.38, 40]]); for (let i = 0; i < 8; i++) { const f = rand(3000, 9000); this.nz(b, t + Math.random() * 0.35, 0.025, 0.2, 'highpass', f, f, 1); } break; }
      case 'zkill': this.noise(0.2, 0.22, 5200, 700, 1.2); this.tone('square', 1900, 180, 0.12, 0.04); break;
      case 'phaseout': this.tone('sine', 700, 2600, 0.12, 0.09); this.tone('triangle', 1400, 3800, 0.12, 0.04); break;
      case 'phasein': this.tone('sine', 2600, 480, 0.15, 0.1); this.noise(0.12, 0.08, 6000, 1500, 3); break;
      case 'ping': this.tone('sine', 2400, 2350, 0.2, 0.1); this.tone('sine', 3720, 3700, 0.15, 0.05); this.tone('square', 1200, 900, 0.03, 0.03); break;
      case 'wbreak': this.noise(0.38, 0.38, 4200, 300, 0.9); this.tone('triangle', 900, 110, 0.32, 0.13); this.tone('sine', 3000, 1200, 0.2, 0.05); break;
      case 'wvent': this.tone('sawtooth', 320, 110, 0.26, 0.05); this.noise(0.25, 0.05, 1200, 400, 2); break;
      case 'drop': this.tone('square', 240, 230, 0.06, 0.07); this.tone('square', 160, 150, 0.08, 0.07, 0.075); break;
      case 'arm': this.tone('square', 1800, 1800, 0.05, 0.05); this.tone('square', 1800, 1800, 0.05, 0.05, 0.11); break;
      case 'fizz': this.noise(0.32, 0.12, 2500, 9000, 2, 'highpass'); break;
      case 'bump': this.tone('triangle', 140, 60, 0.09, 0.14); break;
      case 'flipbump': this.tone('square', 620, 240, 0.06, 0.08); this.tone('triangle', 1900, 1500, 0.09, 0.05); this.tone('sine', 120, 80, 0.14, 0.12); this.noise(0.05, 0.08, 3200, 900, 3); break;   // FLIP CLASH: metallic clank as the claw and a flipping flipper meet on the rail
      case 'notch': this.tone('square', 300, 180, 0.045, 0.07); this.tone('sine', 110, 70, 0.11, 0.12); this.noise(0.04, 0.05, 1800, 600, 2); break;   // FUSE NOTCH: dull wooden 'tock' of a spinner detent
      case 'shotwarn': this.tone('square', 980, 620, 0.07, 0.06); this.tone('square', 980, 620, 0.07, 0.05, 0.085); break;   // incoming shot in your lane
      case 'grabwarn': this.tone('sawtooth', 190, 300, 0.09, 0.055); this.tone('sawtooth', 240, 380, 0.09, 0.05, 0.1); this.tone('sine', 95, 95, 0.2, 0.05); break;   // a rim grabber next to the claw (low 'wup-wup', unlike the high shot beep)
      case 'grabimminent': this.tone('square', 220, 90, 0.22, 0.12); this.tone('sawtooth', 340, 160, 0.18, 0.08, 0.04); this.tone('sine', 70, 55, 0.28, 0.07); break;   // same-lane grab countdown past 40%: sharper 'bwaah' than grabwarn
      case 'fusehop': this.tone('triangle', 520, 1560, 0.2, 0.06); this.tone('sine', 1040, 2600, 0.16, 0.035, 0.06); break;   // a rim fuseball COILING to hop onto your edge: rising 'boing'
      case 'fusewarn': this.tone('triangle', 1680, 2400, 0.07, 0.055); this.tone('sine', 2400, 3200, 0.06, 0.04, 0.05); this.tone('square', 880, 1320, 0.05, 0.03, 0.09); break;   // rim fuseball nearby (bright chirp, not the low grab wup or high shot beep)
      case 'zapcharge': this.tone('sine', 240, 960, 0.4, 0.06); this.tone('triangle', 480, 1920, 0.36, 0.035, 0.03); this.tone('square', 120, 120, 0.05, 0.03); break;   // a pulsar in your lane is CHARGING: rising whine, time to step aside
      case 'zapwarn': this.tone('sawtooth', 520, 1800, 0.11, 0.07); this.tone('square', 1600, 400, 0.09, 0.05, 0.04); this.noise(0.12, 0.1, 5000, 1200, 2); break;   // your lane is about to take a pulsar zap
      case 'mineboom': this.noise(0.6, 0.5, 2600, 90, 0.7); this.tone('sawtooth', 300, 40, 0.4, 0.12); break;
      case 'sparkspawn': this.noise(0.28, 0.08, 9000, 3000, 4); this.tone('sawtooth', 2200, 3300, 0.1, 0.02); break;
      case 'sparkwarn': this.tone('square', 1400, 2300, 0.1, 0.05); this.tone('square', 1400, 2300, 0.1, 0.05, 0.13); break;
      case 'sparkboom': this.sparkBoom(); break;
      case 'chain': [1047, 1319, 1568].forEach((f, i) => this.tone('square', f, f, 0.07, 0.06, i * 0.05)); break;
      case 'newenemy': [523, 784, 1047, 1568].forEach((f, i) => this.tone('triangle', f, f, 0.12, 0.09, i * 0.07)); break;
      case 'nozap': this.tone('square', 110, 100, 0.18, 0.09); break;
      case 'warp': this.tone('sawtooth', 70, 1800, 2.2, 0.12); this.noise(2.2, 0.16, 150, 7000, 0.5); break;
      case 'zoom': this.tone('sawtooth', 1600, 120, 1.2, 0.07); this.noise(1.1, 0.08, 6000, 300, 0.6); break;
      case 'life': [880, 1109, 1319, 1760, 1319, 1760].forEach((f, i) => this.tone('square', f, f, 0.09, 0.07, i * 0.085)); break;
      case 'start': [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone('square', f, f, 0.1, 0.07, i * 0.07)); break;
      case 'tick': this.tone('square', 900, 900, 0.03, 0.05); break;
      case 'select': this.tone('square', 660, 1320, 0.14, 0.08); break;
      case 'fuse': this.noise(0.25, 0.2, 7000, 2000, 2); break;
      case 'swarm': [196, 247, 294].forEach((f, i) => this.tone('sawtooth', f, f * 0.7, 0.09, 0.05, i * 0.055)); break;
      case 'vssend': [523, 784, 1175, 1568].forEach((f, i) => this.tone('sawtooth', f, f * 1.5, 0.09, 0.05, i * 0.04)); this.noise(0.25, 0.08, 3000, 9000, 2); break;   // ONLINE VS: surge launched up and away
      case 'vswarn': for (let i = 0; i < 3; i++) { this.tone('square', 220, 180, 0.11, 0.08, i * 0.16); this.tone('sawtooth', 440, 330, 0.09, 0.04, i * 0.16 + 0.02); } break;   // incoming surge klaxon
      case 'vsland': this.tone('sawtooth', 160, 55, 0.5, 0.12); this.tone('square', 80, 40, 0.45, 0.08); this.noise(0.5, 0.14, 1800, 200, 1.5); break;   // surge climbs out of the far end
      case 'vscounter': [659, 988, 1319].forEach((f, i) => this.tone('triangle', f, f, 0.12, 0.08, i * 0.05)); this.tone('square', 1976, 1976, 0.08, 0.03, 0.16); this.noise(0.18, 0.06, 9000, 5000, 2, 'highpass'); break;   // surge cancelled
      case 'vsgo': this.tone('sine', 330, 660, 0.35, 0.08); this.tone('triangle', 495, 990, 0.35, 0.05, 0.05); break;
      case 'vswin': [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone('triangle', f, f, 0.2, 0.08, i * 0.09)); break;
      case 'vslose': [392, 330, 262, 196].forEach((f, i) => this.tone('triangle', f, f * 0.98, 0.24, 0.08, i * 0.12)); break;
      case 'spiralstep': [784, 1175].forEach((f, i) => this.tone('sine', f, f, 0.12, 0.055, i * 0.035)); break;
      case 'spiralwind': [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => this.tone('triangle', f, f * 1.01, 0.22, 0.065, i * 0.045)); this.tone('sine', 160, 640, 0.4, 0.09); this.noise(0.38, 0.07, 1200, 8500, 2); break;
      case 'spiralreverse': [1568, 1319, 1047, 784, 659, 523].forEach((f, i) => this.tone('triangle', f, f * 0.99, 0.22, 0.065, i * 0.045)); this.tone('sine', 520, 110, 0.4, 0.1); this.noise(0.38, 0.07, 8500, 1200, 2); break;
      case 'pincerbreak': this.tone('sawtooth', 320, 1280, 0.16, 0.045); this.tone('sine', 180, 70, 0.32, 0.14, 0.08); [659, 988, 1319, 1976].forEach((f, i) => this.tone('triangle', f, f, 0.14, 0.07, 0.06 + i * 0.04)); this.noise(0.28, 0.09, 3000, 9000, 2); break;
      case 'pack': [784, 988, 1175, 1568, 1976].forEach((f, i) => this.tone('square', f, f, 0.07, 0.065, i * 0.045)); this.noise(0.3, 0.1, 8000, 2500, 3); break;
      case 'jump': this.tone('sine', 180, 980, 0.22, 0.13); this.tone('triangle', 360, 1960, 0.18, 0.05, 0.02); this.noise(0.25, 0.06, 6000, 1200, 2); break;
      case 'land': this.tone('sine', 420, 90, 0.12, 0.12); this.noise(0.08, 0.08, 1500, 200, 1); break;
      case 'dodge': [1320, 1760, 2640].forEach((f, i) => this.tone('triangle', f, f * 1.01, 0.09, 0.06, i * 0.04)); break;
      case 'nojump': this.tone('square', 160, 120, 0.06, 0.04); break;
      case 'pupdrop': [660, 880, 1320].forEach((f, i) => this.tone('sine', f, f * 1.02, 0.1, 0.06, i * 0.06)); break;
      case 'pup': [784, 1175, 1568, 2349, 3136].forEach((f, i) => this.tone('triangle', f, f, 0.12, 0.09, i * 0.05)); this.noise(0.4, 0.08, 9000, 3000, 3); this.tone('sine', 200, 900, 0.3, 0.1); break;
      case 'lshoot': this.tone('sawtooth', 2600, 700, 0.07, 0.05); this.tone('sine', 1500, 3200, 0.05, 0.03); break;
      case 'dshoot': this.tone('square', 1600, 1100, 0.04, 0.025); break;
      case 'bonus': [392, 523, 659, 784].forEach((f, i) => this.tone('triangle', f, f, 0.14, 0.12, i * 0.1)); break;
      case 'token': [1047, 1568, 2093].forEach((f, i) => this.tone('sine', f, f * 1.005, 0.16, 0.08, i * 0.07)); this.tone('triangle', 523, 1047, 0.25, 0.05); break;
      case 'bonusin': this.tone('sawtooth', 110, 880, 1.1, 0.08); this.tone('sine', 220, 1760, 1.1, 0.07); [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => this.tone('triangle', f, f, 0.16, 0.07, 0.5 + i * 0.08)); this.noise(1.2, 0.07, 400, 9000, 0.7); break;
      case 'gmiss': this.tone('square', 196, 92, 0.22, 0.07); this.noise(0.15, 0.05, 900, 200, 1); break;
      case 'bonusend': [784, 988, 1175, 1568, 1976, 2349].forEach((f, i) => this.tone('square', f, f, 0.1, 0.07, i * 0.07)); this.tone('sine', 98, 49, 0.9, 0.12); break;
    }
  }
};


/* ============================== music ==============================
   Procedural chiptune / synthwave. Each level gets its own track (16 styles per
   16-level cycle, transposed + faster in later cycles). Low volume, routed through
   Sound.out so M mutes it too. Look-ahead scheduler for sample-accurate loops. */
const Music = {
  VOL: 0.26, bus: null, track: null, pending: null, step: 0, nextT: 0, timer: null, level: 0, cur: 0, offFor: 0,
  PROGS: [
    [[0, 0], [8, 1], [3, 1], [10, 1]], [[0, 0], [5, 0], [10, 1], [3, 1]], [[0, 0], [10, 1], [8, 1], [7, 1]], [[0, 0], [3, 1], [5, 0], [8, 1]],
    [[0, 0], [0, 0], [8, 1], [10, 1]], [[0, 0], [7, 0], [8, 1], [5, 0]], [[0, 0], [8, 1], [5, 0], [7, 1]], [[0, 0], [1, 1], [0, 0], [10, 1]],
  ],
  BASS: [
    [0, null, 0, null, 0, null, 0, null, 0, null, 0, null, 0, null, 12, null],
    [0, 0, 12, 0, 0, 0, 12, 0, 0, 0, 12, 0, 0, 12, 0, 12],
    [0, null, null, 0, null, null, 0, null, 0, null, null, 0, null, 12, null, null],
    [0, null, 7, null, 12, null, 7, null, 0, null, 7, null, 12, 10, 7, null],
  ],
  ARPS: [
    [0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3],
    [0, 1, 2, 3, 4, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 1],
    [0, 2, 1, 3, 2, 4, 3, 5, 0, 2, 1, 3, 2, 4, 3, 5],
    [4, 2, 0, 2, 4, 2, 0, 2, 5, 3, 1, 3, 5, 3, 1, 3],
  ],
  DRUMS: [ // k = kick, s = snare, h = hat, o = open hat
    'k.h.s.h.k.h.s.hh', 'k.hhs.hkk.hhs.ho', 'k..hs..hk.k.s..h', 'k.h.k.h.s.h.k.ho',
  ],
  ensure() {
    const ac = Sound.ac; if (!ac) return false;
    if (!this.bus) {
      this.bus = ac.createGain(); this.bus.gain.value = 0;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7000; this.lp = lp;
      this.bus.connect(lp); lp.connect(Sound.out);
      // echo send for the arpeggio
      this.dly = ac.createDelay(1); this.fb = ac.createGain(); this.fb.gain.value = 0.32; this.send = ac.createGain(); this.send.gain.value = 0.5;
      this.send.connect(this.dly); this.dly.connect(this.fb); this.fb.connect(this.dly); this.dly.connect(this.bus);
    }
    return true;
  },
  makeTrack(L) {
    const i = (L - 1) % 16, cyc = Math.floor((L - 1) / 16);
    let seed = 1234 + i * 7919 + cyc * 104729; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const bpm = Math.min(152, 112 + (i % 4) * 6 + (i >> 3) * 4 + cyc * 4);
    const root = 45 + [0, 5, -2, 3, 7, -4, 2, -5][i % 8] + (cyc % 3) * 2;
    const scale = [0, 3, 5, 7, 10];
    const lead = []; for (let k = 0; k < 64; k++) lead.push(k % 2 === 0 && rnd() < 0.55 ? scale[Math.floor(rnd() * 5)] + 12 * (rnd() < 0.3 ? 2 : 1) : null);
    return {
      L, bpm, root, s16: 60 / bpm / 4,
      prog: this.PROGS[i % 8], bass: this.BASS[(i + (i >> 3)) % 4], arp: this.ARPS[(i * 3 + cyc) % 4], drum: this.DRUMS[(i >> 1) % 4],
      bassWave: ['sawtooth', 'square', 'sawtooth', 'triangle'][i % 4], arpWave: i % 2 ? 'square' : 'sawtooth', lead, leadOn: i % 3 !== 1,
    };
  },
  play(L) {
    if (!this.ensure()) { this.level = L; return; }
    this.level = L; const t = this.makeTrack(L);
    if (!this.timer) { this.track = t; this.step = 0; this.nextT = Sound.ac.currentTime + 0.08; this.timer = setInterval(() => this.tick(), 25); }
    else this.pending = t;
  },
  // Day 44 (2026-12-10): THREAT-REACTIVE MUSIC. heat (0..1, from musicHeat(): enemies on/near the rim close to the
  // claw, an enemy shot closing in its lane, last life) opens the music filter (7 kHz calm -> 13 kHz) and fades in a
  // DRIVE layer (16th-note muted saw bass, off-beat hats) and, above 0.65, a DANGER stab on each bar. Calm play
  // sounds exactly as before. Smoothed: fast attack (0.18 s), slow release (1.1 s), so it swells with the threat and
  // settles after you clear it.
  heat: 0, heatRaw: 0, heatPeak: 0, driveNotes: 0, stabs: 0,
  updateHeat(dt) {
    const raw = musicHeat(); this.heatRaw = raw;
    const tau = raw > this.heat ? 0.18 : 1.1; this.heat += (raw - this.heat) * (1 - Math.exp(-dt / tau));
    if (this.heat < 0.002) this.heat = 0; if (this.heat > this.heatPeak) this.heatPeak = this.heat;
    if (this.lp && Sound.ac) this.lp.frequency.setTargetAtTime(7000 + 6000 * this.heat, Sound.ac.currentTime, 0.08);
  },
  // called every frame: decide target loudness from game state
  update(dt) {
    this.updateHeat(dt);
    let want = 0;
    if (!paused) { if (state === 'zoom' || state === 'play') want = 1; else if (state === 'dying') want = 0.3; else if (state === 'warp') want = 0; }
    if (want > 0 && !this.timer && Sound.ac && this.level) this.play(this.level);
    if (this.bus && want !== this.cur) { this.cur = want; this.bus.gain.setTargetAtTime(want * this.VOL, Sound.ac.currentTime, want > 0 ? 0.35 : 0.25); }
    if (want === 0) { this.offFor += dt; if (this.offFor > 2 && this.timer) { clearInterval(this.timer); this.timer = null; } } else this.offFor = 0;
  },
  tick() {
    const ac = Sound.ac; if (!ac || !this.track) return;
    if (this.nextT < ac.currentTime - 0.05) this.nextT = ac.currentTime + 0.05; // recover after throttling
    while (this.nextT < ac.currentTime + 0.14) {
      if (this.pending && this.step % 16 === 0) { this.track = this.pending; this.pending = null; this.step = 0; }
      if (this.pending && this.cur === 0) { this.track = this.pending; this.pending = null; this.step = 0; }
      this.sched(this.track, this.step, this.nextT);
      this.nextT += this.track.s16; this.step = (this.step + 1) % 128;
    }
  },
  hz(m) { return 440 * Math.pow(2, (m - 69) / 12); },
  voice(type, f, t, dur, vol, { cut = 0, cutEnd = 0, q = 1, att = 0.004, dest = null, det = 0 } = {}) {
    const ac = Sound.ac, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f; if (det) o.detune.value = det;
    let n = o;
    if (cut) { const fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = q; fl.frequency.setValueAtTime(cut, t); if (cutEnd) fl.frequency.exponentialRampToValueAtTime(cutEnd, t + dur); o.connect(fl); n = fl; }
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(g); g.connect(dest || this.bus); o.start(t); o.stop(t + dur + 0.05);
    return g;
  },
  hit(t, dur, vol, type, f, q) {
    const ac = Sound.ac, s = ac.createBufferSource(); s.buffer = Sound.noiseBuf;
    const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(this.bus); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  },
  sched(tr, step, t) {
    const bar = Math.floor(step / 16) % 4, s = step % 16, loop = Math.floor(step / 64);
    const [cr, minor] = [tr.prog[bar][0], tr.prog[bar][1] === 0];
    const chordRoot = tr.root + cr, tones = [0, minor ? 3 : 4, 7, 12, minor ? 15 : 16, 19];
    const S = tr.s16;
    // pad: once per bar, soft detuned saws
    if (s === 0) for (const iv of [12, 12 + tones[1], 19]) for (const dt of [-9, 9]) this.voice('sawtooth', this.hz(chordRoot + iv), t, S * 16 * 0.98, 0.018, { cut: 1400, cutEnd: 700, att: S * 3, det: dt });
    // bass
    const b = tr.bass[s]; if (b != null) this.voice(tr.bassWave, this.hz(chordRoot - 12 + b), t, S * 0.95, 0.2, { cut: 1600, cutEnd: 220, q: 6 });
    // arpeggio (with echo)
    const a = tr.arp[s]; if (a != null && (loop > 0 || bar > 0 || s >= 8)) {
      const g = this.voice(tr.arpWave, this.hz(chordRoot + 12 + tones[a]), t, S * 0.9, 0.05, { cut: 3200, cutEnd: 900, q: 3 }); g.connect(this.send);
    }
    // lead melody every other loop half
    if (tr.leadOn && (loop % 2 === 1)) { const n = tr.lead[step % 64]; if (n != null) this.voice('triangle', this.hz(tr.root + 12 + n), t, S * 1.8, 0.07, { att: 0.01 }); }
    // drums
    const d = tr.drum[s];
    if (d === 'k') { const ac = Sound.ac, o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      g.gain.setValueAtTime(0.32, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22); o.connect(g); g.connect(this.bus); o.start(t); o.stop(t + 0.25); }
    else if (d === 's') { this.hit(t, 0.14, 0.13, 'bandpass', 1900, 0.9); this.voice('triangle', 200, t, 0.08, 0.06); }
    else if (d === 'h') this.hit(t, 0.03, 0.045, 'highpass', 8000, 0.7);
    else if (d === 'o') this.hit(t, 0.16, 0.04, 'highpass', 7000, 0.7);
    if (s % 4 === 2 && d === '.') this.hit(t, 0.025, 0.022, 'highpass', 9000, 0.7);
    // threat layers (see updateHeat)
    const hv = this.heat;
    if (hv > 0.25) {
      const k = Math.min(1, (hv - 0.25) / 0.5);
      this.voice('sawtooth', this.hz(chordRoot - 12), t, S * 0.55, 0.11 * k, { cut: 900 + 1400 * k, cutEnd: 160, q: 8 }); this.driveNotes++;
      if (s % 2 === 1) this.hit(t, 0.022, 0.035 * k, 'highpass', 10000, 0.8);
    }
    if (hv > 0.65 && s === 0) {
      const k = Math.min(1, (hv - 0.65) / 0.3);
      for (const iv of [0, 6, 12]) for (const dt of [-14, 14]) this.voice('square', this.hz(chordRoot + 12 + iv), t, S * 3, 0.03 * k, { cut: 2600, cutEnd: 500, q: 4, det: dt });
      this.hit(t, S * 4, 0.05 * k, 'bandpass', 3200, 1.5); this.stabs++;
    }
  },
};
/* heat for the threat-reactive music: 0 calm .. 1 the claw is in real danger. Read-only, never changes play. */
function musicHeat() {
  if (state !== 'play' || !player.alive) return 0;
  let h = 0; const pl = player.lane;
  for (const e of enemies) {
    if (e.spawnT < 0.5) continue;
    const d = zap2Dist(e);
    if (e.atRim || e.z <= 0) h += d <= 2 ? 0.34 : 0.16;
    else if (e.z < 0.3) h += (d <= 1 ? 0.22 : 0.08) * (1 - e.z / 0.3);
  }
  for (const sh of eshots) if (sh.lane === pl && sh.z < SHOT_WARN_Z) h += 0.18;
  if (lives <= 1) h += 0.1;
  return Math.min(1, h);
}

/* ============================== input ============================== */
const keys = {};
const touch = { on: false, fire: false, fireBtn: false, fireZone: false, pend: 0, auto: store.get('touchAuto', true) };   // touch controls: FIRE held, smart auto-fire
const mouse = { fire: false, used: false };
const GAME_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'KeyZ', 'KeyX', 'ControlLeft', 'ControlRight', 'Enter', 'NumpadEnter', 'KeyP', 'KeyM', 'KeyF', 'Escape', 'Backspace', 'KeyJ', 'ShiftLeft', 'ShiftRight', 'KeyV']);
addEventListener('keydown', e => {
  if (GAME_KEYS.has(e.code) || (state === 'initials' && /^Key[A-Z]$/.test(e.code))) e.preventDefault();
  Sound.init();
  const was = keys[e.code]; keys[e.code] = true;
  if (!was) onPress(e.code);
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.fire = false; if (inGame()) paused = true; });
/* Mouse (desktop): the claw tracks the pointer's position around the rim (absolute, eased by the same 20 ms filter as
   every other input); hold the left button to fire, right button = Superzapper. Ignored while touch controls are on. */
const isMouse = e => e.pointerType === 'mouse' && !touch.on;
addEventListener('pointermove', e => {
  if (!isMouse(e) || !inGame() || paused || window.__freeze_input) return;
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : null, last = evs && evs.length ? evs[evs.length - 1] : e;
  const q = rimCoordAt(last.clientX * DPR, last.clientY * DPR, player.aim); if (!q) return;
  if (web.closed && q.r < q.R * 0.18) return;          // too close to the centre: direction is ambiguous
  mouse.used = true; aimTo(q.c);
});
addEventListener('pointerdown', e => {
  if (!isMouse(e) || e.target.closest && e.target.closest('a')) return;
  if (inGame() && !paused) { if (e.button === 0) mouse.fire = true; else if (e.button === 2) onPress('Enter'); else if (e.button === 1) doJump(); e.preventDefault(); }
  else if (e.button === 0 && e.target === canvas) {
    Sound.unlock();
    if (state === 'attract' || state === 'gameover' || state === 'continue') onPress('Space');
    else if (state === 'select') {
      const px = e.clientX * DPR, py = e.clientY * DPR, r = selRects.find(r => px >= r[0] && px <= r[0] + r[2] && py >= r[1] && py <= r[1] + r[3]);
      if (r) { if (r[4] === select.idx) startGame(); else { select.idx = r[4]; Sound.play('tick'); } }
    } else if (paused && inGame()) paused = false;
  }
});
addEventListener('pointerup', e => { if (e.pointerType === 'mouse' && e.button === 0) mouse.fire = false; });
addEventListener('contextmenu', e => { if (inGame()) e.preventDefault(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && inGame()) paused = true; });
addEventListener('mousemove', () => { if (inGame() && !paused) return; document.body.classList.add('showcursor'); clearTimeout(window.__ct); window.__ct = setTimeout(() => document.body.classList.remove('showcursor'), 1500); });
addEventListener('pointerdown', () => Sound.init());
for (const ev of ['pointerup', 'touchend', 'click']) addEventListener(ev, () => Sound.unlock(), true);
/* Day 25 (2026-11-21): ANNOUNCER (Tempest 2000 style). A deep synthetic voice calls out the big moments: "SUPERZAPPER
   RECHARGE" on each new level, "EXCELLENT!" for a clean level, "BONUS WARP", "YES! YES! YES!" for a perfect warp, the
   power-up names, "SHORT CIRCUIT!", "BROKE FREE!", "EXTRA LIFE", "AVOID SPIKES", "GAME OVER" and "NEW HIGH SCORE".
   It uses the browser's speechSynthesis (no files to download); the deepest/most robotic English voice installed is
   picked (Zarvox / Fred / Daniel / Google UK English Male...), pitched down, and the music ducks while it talks.
   One line at a time: a higher-priority line cuts a lower one, a line of the same key is not repeated within 4 s, and
   nothing queues up behind a line still speaking. Muted sound (M) silences it too. Toggle: V key, pad R3 (right stick
   click), or HOLD the touch mute button for 0.6 s and release. Stored as 'voice' (default ON). Hook: VORTEX.voice(). */
const Voice = {
  on: store.get('voice', true) !== false, ok: typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance !== 'undefined',
  v: null, picked: false, cur: null, last: {}, log: [], said: 0, dropped: 0, unlocked: false,
  pick() {
    if (!this.ok) return null;
    let vs = []; try { vs = speechSynthesis.getVoices() || []; } catch (e) {}
    if (!vs.length) return null;
    this.picked = true;
    const en = vs.filter(v => /^en/i.test(v.lang || ''));
    const pref = [/zarvox/i, /trinoids/i, /fred/i, /ralph/i, /daniel/i, /google uk english male/i, /\bmale\b/i, /alex/i, /aaron/i, /arthur/i];
    for (const re of pref) { const v = en.find(v => re.test(v.name)); if (v) return (this.v = v); }
    return (this.v = en.find(v => v.localService) || en[0] || vs[0]);
  },
  // iOS only lets speech start inside a user gesture: say one silent blank there once
  unlock() {
    if (!this.ok || this.unlocked) return; this.unlocked = true;
    try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) {}
  },
  toggle() { this.on = !this.on; store.set('voice', this.on); if (!this.on && this.ok) { try { speechSynthesis.cancel(); } catch (e) {} this.duck(false); } return this.on; },
  duck(d) { if (Sound.out && Sound.ac && !Sound.muted) Sound.out.gain.setTargetAtTime(d ? 0.38 : 0.6, Sound.ac.currentTime, d ? 0.05 : 0.25); },
  // prio: 1 = flavour, 2 = event, 3 = must-hear (game over / high score)
  say(key, text, prio = 2) {
    if (!this.on || Sound.muted || !this.ok) return false;
    const now = performance.now();
    if (this.last[key] && now - this.last[key] < 4000) return false;
    let busy = false; try { busy = speechSynthesis.speaking || speechSynthesis.pending; } catch (e) {}
    if (busy && this.cur) { if (prio <= this.cur.prio) { this.dropped++; return false; } try { speechSynthesis.cancel(); } catch (e) {} }
    if (!this.picked) this.pick();
    let u; try { u = new SpeechSynthesisUtterance(text); } catch (e) { return false; }
    if (this.v) { u.voice = this.v; u.lang = this.v.lang; } else u.lang = 'en-US';
    const robo = this.v && /zarvox|trinoids|fred|ralph/i.test(this.v.name);
    u.pitch = robo ? 0.9 : 0.35; u.rate = robo ? 1.0 : 1.05; u.volume = 1;
    const me = this.cur = { key, prio, text };
    u.onstart = () => this.duck(true);
    u.onend = u.onerror = () => { if (this.cur === me) { this.cur = null; this.duck(false); } };
    this.last[key] = now; this.said++;
    if (this.log.length > 40) this.log.shift(); this.log.push({ key, text, prio, level });
    try { speechSynthesis.speak(u); } catch (e) { this.cur = null; return false; }
    setTimeout(() => { if (this.cur === me) { this.cur = null; this.duck(false); } }, 3500);   // some engines never fire onend
    return true;
  },
};
if (Voice.ok) { try { speechSynthesis.addEventListener('voiceschanged', () => { Voice.picked = false; Voice.pick(); }); } catch (e) {} }
const pad = { prev: {}, ax: 0, lastAx: 0, rx: 0, ry: 0, rm: 0, rmPk: 0 };
/* Day 48 (2026-12-14): RIGHT-STICK POINT AIM (the gamepad gets a Tempest knob). The left stick stays a velocity spin;
   the RIGHT stick (standard axes 2/3) is absolute, like the mouse: point it at the part of the tube you want and the claw
   goes there (closed webs: by angle around the rim's centre; open webs: stick left/right = rim left/right). It feeds the
   same aimTo -> constrainMove -> fuse notch path as mouse/touch, so mine walls and the FUSE NOTCH apply unchanged. Only
   a firm push (>= RS.on) moves the claw, and a stick springing back to centre is ignored (deflection below its recent peak), so letting
   go never yanks the claw. Hook: VORTEX.rightStick(). */
const RS = { on: 0.55 };
let rsStats = { aims: 0, frames: 0, last: null };
function pollPad() {
  const gps = navigator.getGamepads ? navigator.getGamepads() : []; const g = gps && [...gps].find(x => x);
  if (!g) return;
  const b = i => g.buttons[i] && g.buttons[i].pressed;
  if (g.buttons.some(x => x && x.pressed) || g.axes.some(a => Math.abs(a) > 0.3)) { Haptics.src = 'pad'; Haptics.pad = g; } else if (Haptics.src === 'pad') Haptics.pad = g;
  const ax = g.axes[0] || 0, steer = state === 'play' || state === 'zoom' || state === 'warp';
  // in game the left stick is analog (speed proportional to deflection, 0.2 dead zone); in menus it acts like the d-pad
  const dz = 0.2, m = Math.abs(ax) > dz ? sgn(ax) * Math.pow((Math.abs(ax) - dz) / (1 - dz), 1.5) : 0;
  pad.ax = steer ? m : 0; if (m) pad.lastAx = m;
  { const rx = g.axes.length > 3 ? (g.axes[2] || 0) : 0, ry = g.axes.length > 3 ? (g.axes[3] || 0) : 0; pad.rx = rx; pad.ry = ry; pad.rm = steer ? Math.hypot(rx, ry) : 0; pad.rmPk = Math.max(pad.rm, pad.rmPk * 0.9); }
  const map = { ArrowLeft: (!steer && ax < -0.5) || b(14), ArrowRight: (!steer && ax > 0.5) || b(15), ArrowUp: (g.axes[1] || 0) < -0.5 || b(12), ArrowDown: (g.axes[1] || 0) > 0.5 || b(13), Space: b(0) || b(7), Enter: b(1) || b(2) || b(6) || b(9), KeyP: b(8), KeyJ: b(3) || (state !== 'attract' && (b(4) || b(5))), Digit2: state === 'attract' && (b(4) || b(5)), KeyV: b(11) };
  for (const k in map) { const v = !!map[k]; if (v !== !!pad.prev[k]) { keys[k] = v; if (v) { Sound.init(); onPress(k); } } pad.prev[k] = v; }
}

/* ============================== game state ============================== */
let state = 'attract', paused = false, T = 0;
let score = 0, lives = 3, level = 1, nextLife = 20000, bonusPending = 0, startLevel = 1;
let hiscores = store.get('hiscores', null);
if (!Array.isArray(hiscores)) hiscores = [['VTX', 50000, 20], ['ACE', 40000, 17], ['NEO', 30000, 13], ['ZAP', 25000, 11], ['ARC', 20000, 9], ['CRT', 15000, 7], ['PIX', 10000, 5], ['BIT', 8000, 4], ['SYN', 6000, 3], ['RAD', 5000, 2]];
let bestLevel = store.get('bestLevel', 1);
/* CONTINUE (day 12, Tempest 2000 style): after GAME OVER on level >= CONT_MIN (and after any high-score initials), a 9-second
   countdown offers to carry on from the level you died on with 3 fresh lives. The score resets to 0 (so the high-score table
   stays honest) and no ladder bonus is granted. Fire / Space / Enter / tap / pad A continues; Esc, ← ARCADE or the countdown
   running out goes to the attract screen. */
const CONT_MIN = 3, CONT_SEC = 9;
let cont = { level: 0, t: 0, used: 0, tick: 0, offers: 0, taken: 0 };
const player = { lane: 0, vis: 0, z: 0, alive: true, fireCd: 0, sub: 0, lean: 0, heat: 0, overheat: false, pos: 0.5, aim: 0.5 };
let enemies = [], pool = [], eshots = [], pshots = [], fx = [], msgs = [], spikes = [], mines = [], shards = [], bolts = [];
let zfx = null, seenTypes = new Set(), bumpT = 0, packClears = 0;
let shotsFired = 0;
/* Day 4 (2026-10-31): Tempest 2000-style POWER-UPS. From level 2, a shot kill drops a green
   crystal that drifts up its lane; catch it at the rim with the claw (it waits ~2.6 s on the rim). In order:
   1 PARTICLE LASER (faster shots that pierce one enemy, burn through enemy shots, crack Warden shields 2 at a time,
   less barrel heat; kept until you lose a life), 2 AI DROID (a helper that rides the rim and shoots the enemy closest
   to the rim, for 12 s and at most until the end of the level), 3+ BONUS 2500. After the first crystal, one drops
   every 16-21 shot kills (about one per level), so the droid is a treat, not a permanent wingman. Losing a life loses them all. */
let pups = [], power = { laser: false, droid: null, jump: false, n: 0 }, pupKills = 0, pupNext = 8, pupStats = { dropped: 0, caught: 0, missed: 0, droidKills: 0 }, seenPup = new Set();
/* Day 5 (2026-11-01): JUMP, the Tempest 2000 power-up, is now the 2nd crystal (laser -> JUMP -> droid -> bonus).
   Enemy shots were the #1 bot/player death on days 2-4, so JUMP gives a skilful answer: SHIFT or J, gamepad Y / LB / RB,
   mouse middle button, or the JUMP touch button. The claw springs up off the rim for JUMP_P.dur s: enemy shots pass under it,
   rim grabbers / pulsar zaps / fuseballs / sparks / mines in its lane miss, and it can hop over armed mine walls. It can
   still steer and fire in the air. JUMP_P.cd s recharge after landing; kept until you lose a life. */
const JUMP_P = { dur: 0.75, cd: 1.5, h: 0.55 };
let jump = { t: -1, cd: 0, n: 0, dodged: 0, lastDodge: -9 };
const airborne = () => jump.t >= 0;
const jumpH = () => airborne() ? Math.sin(Math.PI * Math.min(1, jump.t / JUMP_P.dur)) : 0;
const JUMP_DODGE = new Set(['shot', 'capture', 'zap', 'fuse', 'spark', 'mine']);
function doJump() {
  if (state !== 'play' || paused || !player.alive) return;
  if (!power.jump) { if (!seenPup.has('nojump')) { seenPup.add('nojump'); msg('NO JUMP YET: CATCH A 2ND GREEN CRYSTAL', 1.8, 0.68, '#3dff8a', 1.4); } return; }
  if (airborne() || jump.cd > 0) { Sound.play('nojump'); return; }
  jump.t = 0; jump.n++; Sound.play('jump');
}
function updJump(dt) {
  if (jump.t >= 0) {
    jump.t += dt;
    if (jump.t >= JUMP_P.dur) {
      jump.t = -1; jump.cd = JUMP_P.cd; Sound.play('land');
      const cw = clawWorld(); shardBurst([cw[0], cw[1]], cw[2], [pal.claw, '#ffffff'], 6, 0.35);
      player.aim = constrainMove(player.pos, player.aim, true);   // landing inside a mine wall is not allowed: slide to the rail
    }
  } else if (jump.cd > 0) jump.cd -= dt;
}
function jumpDodge(kind) {
  jump.dodged++;
  if (T - jump.lastDodge > 0.4) { jump.lastDodge = T; Sound.play('dodge'); addScore(50); msg(kind === 'shot' ? 'DODGED!' : 'JUMPED IT!', 0.9, 0.3, '#3dff8a', 2.6); }
}
/* Day 23 (2026-11-19): SHOT-STOPPER. Enemy shots have been the #1 or #2 killer in most daily bot evals, and shooting one
   down used to give nothing but a tiny white puff, so players never learned it is the main answer (the death tip even said
   "SHOOT IT", which reads as the enemy). Now every enemy shot your own fire destroys pays STOP.pts with a pink/cyan shard
   burst and a crisp glassy 'stop' tick. Stopping a shot that is already in YOUR lane inside the red warning zone
   (z < SHOT_WARN_Z) is a BLOCK: STOP.closePts, a bigger burst + shock ring, a bright 'parry' chord, a pad/phone tick and
   a 'BLOCKED! +100' pop. The first stop of a game also shows 'SHOOT THEIR SHOTS DOWN' once. AI DROID shots stop bullets
   but score nothing (no free points). The RUN REPORT lists SHOTS STOPPED. Rules, timing and inputs are otherwise unchanged,
   so it works the same for keyboard, mouse, touch and gamepad. */
const STOP = { pts: 25, closePts: 100 };
let stopStats = { n: 0, close: 0, droid: 0, tip: false, lastPop: -9, pts: 0 };
function shotStopped(es, s) {
  const c = laneMid(es.lane), zw = es.z * LL;
  if (s.droid) { stopStats.droid++; fx.push({ x: c[0], y: c[1], zw, t: 0, dur: 0.3, size: 0.2, rays: 8, colors: ['#fff'], seed: 0 }); return; }
  const close = player.alive && es.lane === player.lane && es.z < SHOT_WARN_Z;
  stopStats.n++; run.stops = (run.stops || 0) + 1;
  const pts = close ? STOP.closePts : STOP.pts; addScore(pts); stopStats.pts += pts;
  if (close) {
    stopStats.close++;
    fx.push({ x: c[0], y: c[1], zw, t: 0, dur: 0.45, size: 0.42, rays: 12, colors: ['#36e6ff', '#ffffff', '#ff6af0'], seed: stopStats.n });
    shardBurst(c, zw, ['#36e6ff', '#ff6af0', '#ffffff'], 12, 0.9);
    Sound.play('parry');
    if (T - stopStats.lastPop > 0.5) { stopStats.lastPop = T; msg('BLOCKED!  +' + STOP.closePts, 0.9, 0.3, '#36e6ff', 2.6); }
  } else {
    fx.push({ x: c[0], y: c[1], zw, t: 0, dur: 0.32, size: 0.26, rays: 10, colors: ['#ff6af0', '#ffffff'], seed: stopStats.n });
    shardBurst(c, zw, ['#ff6af0', '#ffffff'], 5, 0.5);
    Sound.play('stop');
  }
  if (!stopStats.tip) { stopStats.tip = true; msg('SHOT STOPPED! SHOOT THEIR SHOTS DOWN', 2.2, 0.38, '#ff6af0', 1.6); }
}
/* Day 6 (2026-11-02): WARP TOKENS + BONUS WARP, after Tempest 2000's bonus round. Earn a WARP TOKEN by clearing a level
   (from level 3) without losing a life ("EXCELLENT!"), or from every green crystal after the AI DROID. Tokens are kept when
   you die. With 3 tokens, the next level clear opens a BONUS WARP before the flight: BONUS.gates glowing gates race up the tube
   and you steer the claw into each gate's lane as it reaches the rim (no shooting, nothing can kill you). Every gate pays
   gatePts x streak multiplier (x1..x4) with a climbing chime; 75 % or better = EXCELLENT + goodPts, all of them =
   PERFECT + perfectPts + an extra life. Steering is the normal claw steering, so keyboard, mouse, touch spinner and gamepad all work. */
const BONUS = { need: 3, gates: 16, travel: 1.7, lead: 1.6, gap0: 1.15, gap1: 0.72, gatePts: 250, perfectPts: 10000, goodPts: 5000, goodFrac: 0.75, tail: 1.2 };
let tokens = 0, cleanLevel = true, bonusStats = { rounds: 0, best: 0, last: null };
function giveToken(why) {
  if (tokens >= BONUS.need) return;
  tokens++; Sound.play('token');
  msg(tokens >= BONUS.need ? 'BONUS WARP READY: CLEAR THE LEVEL' : 'WARP TOKEN ' + tokens + '/' + BONUS.need, 2.2, 0.29, '#7dffcf', 3.2);
  if (why && !seenPup.has('token')) { seenPup.add('token'); msg('3 TOKENS OPEN A BONUS WARP', 2.6, 0.81, '#ffffff', 1.4); }
}
function makeBonus() {
  const n = web.n, g = [], r = Math.random;
  let lane = player.lane, t = BONUS.lead;
  for (let i = 0; i < BONUS.gates; i++) {
    if (i) {
      const k = i / (BONUS.gates - 1), maxStep = k < 0.35 ? 1 : k < 0.7 ? 2 : 3;
      let st = 0; while (!st) st = Math.round((r() * 2 - 1) * maxStep);
      let nl = lane + st;
      if (!web.closed) { if (nl < 0 || nl >= n) nl = lane - st; nl = clamp(nl, 0, n - 1); }
      lane = wrapLane(nl);
      t += lerp(BONUS.gap0, BONUS.gap1, k);
    }
    g.push({ lane, at: t, res: 0, fx: 0 });
  }
  return { t: 0, gates: g, passed: 0, missed: 0, streak: 0, bestStreak: 0, pts: 0, end: t + BONUS.tail, done: false };
}
function bonusMult(streak) { return Math.min(4, 1 + Math.floor(streak / 4)); }
function updBonus(b, dt) {
  b.t += dt;
  for (const g of b.gates) {
    if (g.res) { g.fx += dt; continue; }
    if (b.t >= g.at) {
      if (player.lane === g.lane) {
        g.res = 1; b.passed++; b.streak++; b.bestStreak = Math.max(b.bestStreak, b.streak);
        const pts = BONUS.gatePts * bonusMult(b.streak); b.pts += pts; addScore(pts); Sound.gate(b.streak - 1);
        const cw = clawWorld(); shardBurst([cw[0], cw[1]], cw[2], ['#7dffcf', '#ffffff', '#3dff8a'], 10, 0.7);
        if (b.streak % 4 === 0 && b.streak <= 12) msg('STREAK x' + bonusMult(b.streak), 0.9, 0.3, '#7dffcf', 3);
      } else { g.res = -1; b.missed++; b.streak = 0; Sound.play('gmiss'); shake = Math.max(shake, 0.25); }
    }
  }
  if (!b.done && b.t >= b.end) {
    b.done = true; const N = b.gates.length;
    let line;
    if (b.passed === N) { addScore(BONUS.perfectPts); if (lives < 6) lives++; line = 'PERFECT! +' + BONUS.perfectPts + ' + EXTRA LIFE'; Sound.play('life'); Voice.say('perfect', 'Yes! Yes! Yes!', 3); }
    else if (b.passed >= Math.ceil(N * BONUS.goodFrac)) { addScore(BONUS.goodPts); line = 'EXCELLENT! +' + BONUS.goodPts; Voice.say('bexcellent', 'Excellent!', 3); }
    else line = 'KEEP CLOSER TO THE GATES';
    msg('BONUS WARP ' + b.passed + '/' + N + '  +' + b.pts, 2.6, 0.42, '#7dffcf', 4.4);
    msg(line, 2.6, 0.5, '#ffffff', 3);
    Sound.play('bonusend');
    bonusStats.rounds++; bonusStats.best = Math.max(bonusStats.best, b.passed); bonusStats.last = { passed: b.passed, n: N, pts: b.pts, bestStreak: b.bestStreak };
    window.MoodSticker && window.MoodSticker.event(b.passed >= Math.ceil(N * BONUS.goodFrac) ? 'win' : 'big');
    warp.bonus = null; warp.t = 0; Sound.play('warp');
  }
}
const PUP = { rise: 0.34, rimWait: 2.6, laserSpeed: 1.45, laserHeat: 0.7, droidV: 9, droidCd: 0.45, droidLife: 12, every: [16, 21] };
let LP = null, spawnTimer = 0, zapUses = 0, zap = { active: false, t: 0, next: 0, flash: 0 }, pulseT = 0, pulseAmt = 0, pulsing = false;
let autofire = store.get('autofire2', false), invincible = false, fireLock = false;
let zoom = null, warp = null, death = null, eid = 0;
let move = { dir: 0, hold: 0, padOn: false };
let attract = { t: 0, web: 0, mode: 0, modeT: 0 };
let select = { idx: 0, t: 10, lastTick: 10 };
let initials = { chars: ['A', 'A', 'A'], pos: 0, rank: 0 };
let gameOverT = 0, shake = 0, flash = 0, flashColor = '#fff';
const inGame = () => ['zoom', 'play', 'warp', 'dying'].includes(state);

// arcade starting-level ladder and bonus values
const LADDER = [[1, 0], [3, 6000], [5, 16000], [7, 32000], [9, 54000], [11, 74000], [13, 94000], [15, 114000], [17, 134000], [20, 152000], [22, 170000], [24, 188000], [26, 208000], [28, 228000], [31, 248000], [33, 266000], [36, 284000], [38, 302000], [40, 320000], [42, 340000], [44, 360000], [47, 380000], [49, 400000], [52, 422000], [54, 442000], [56, 462000], [58, 482000], [60, 502000], [63, 522000], [65, 542000], [68, 562000], [70, 584000], [72, 606000], [74, 626000], [76, 646000], [79, 666000], [81, 688000], [84, 710000], [86, 732000], [88, 752000], [90, 774000], [92, 796000], [95, 818000], [97, 842000], [99, 868000]];

// v3 difficulty: steeper, arcade-like ramp (see README). s = level - 1
function levelParams(L) {
  const s = Math.min(L, 99) - 1;
  return {
    flipSpeed: Math.min(0.17 + 0.016 * s, 0.75),      // climb speed (tube lengths / s)
    flipRate: Math.min(0.45 + 0.07 * s, 2.2),          // in-tube flips per second
    flipDur: Math.max(0.13, 0.3 - 0.007 * s),
    rimFlipDur: Math.max(0.09, 0.22 - 0.006 * s),      // rim hunting: one lane flip
    rimPause: Math.max(0.02, 0.16 - 0.007 * s),        // rim hunting: pause between flips
    chaseBias: Math.min(0.4 + 0.04 * s, 0.92),
    tankerSpeed: Math.min(0.11 + 0.01 * s, 0.45),
    spikerSpeed: Math.min(0.18 + 0.011 * s, 0.55),
    spikerTurnMin: Math.max(0.12, 0.45 - 0.015 * s),
    fuseSpeed: Math.min(0.2 + 0.008 * s, 0.5),
    fuseRimPause: Math.max(0.12, 0.3 - 0.008 * s),
    pulsarSpeed: Math.min(0.13 + 0.01 * s, 0.5),
    pulsePeriod: Math.max(1.1, 2.2 - 0.04 * s),
    eshotSpeed: Math.min(0.5 + 0.015 * s, 1.1),
    fireRate: Math.min(0.22 + 0.05 * s, 1.2),
    maxEShots: Math.min(2 + Math.floor(s / 3), 6),
    maxActive: Math.min(4 + Math.floor(L / 2), 12),
    spawnGap: Math.max(0.25, 1.05 - 0.04 * s),
    grabDelay: Math.max(0.18, 0.28 - 0.0075 * s),     // rim enemy settled in your lane: time before it grabs (day 11: was max(0.1,0.25-…); floor raised so high-level grabs stay readable)
    phaseGone: Math.max(0.24, 0.44 - 0.006 * s),       // phaser: time between vanishing and re-appearing (ghost telegraph)
    sparkSpeed: Math.min(0.24 + 0.009 * s, 0.55),      // spark climb speed
    sparkLat: Math.min(1.9 + 0.045 * s, 3.6),          // spark max lateral speed (lanes / s) ...
    sparkAcc: Math.min(4.5 + 0.1 * s, 9),              // ... and steering acceleration: momentum makes a late dodge work
    mineSpeed: Math.min(0.17 + 0.005 * s, 0.34),       // mines drift up the lane at this speed
    mineLife: Math.max(5, 7.5 - 0.05 * s),             // armed rim mine lifetime
  };
}
function poolCounts(L) {
  const total = Math.min(14 + Math.floor(L * 1.5), 44);
  const tankers = L >= 2 ? Math.min(1 + Math.floor((L - 2) / 3), 6) : 0;
  const spikers = L >= 3 ? Math.min(1 + Math.floor((L - 3) / 4), 5) : 0;
  const fuses = L >= 6 ? Math.min(1 + Math.floor((L - 6) / 4), 5) : 0;
  const pulsars = L >= 9 ? Math.min(1 + Math.floor((L - 9) / 4), 6) : 0;
  const phasers = L >= 4 ? Math.min(1 + Math.floor((L - 4) / 4), 4) : 0;
  const wardens = L >= 5 ? Math.min(1 + Math.floor((L - 5) / 5), 3) : 0;
  const sparks = L >= 7 ? Math.min(1 + Math.floor((L - 7) / 3), 5) : 0;
  const layers = L >= 8 ? Math.min(1 + Math.floor((L - 8) / 6), 2) : 0;
  const flippers = Math.max(4, total - tankers - spikers - fuses - pulsars - phasers - wardens - sparks - layers);
  return { total: flippers + tankers + spikers + fuses + pulsars + phasers + wardens + sparks + layers, flippers, tankers, spikers, fuses, pulsars, phasers, wardens, sparks, layers };
}
function buildPool(L) {
  const c = poolCounts(L);
  const cargo = ['flipper']; if (L >= 17) cargo.push('fuseball'); if (L >= 25) cargo.push('pulsar');
  const list = [];
  for (let i = 0; i < c.tankers; i++) list.push({ type: 'tanker', cargo: cargo[randi(0, cargo.length - 1)] });
  for (let i = 0; i < c.spikers; i++) list.push({ type: 'spiker' });
  for (let i = 0; i < c.fuses; i++) list.push({ type: 'fuseball' });
  for (let i = 0; i < c.pulsars; i++) list.push({ type: 'pulsar' });
  for (const t of ['phaser', 'warden', 'spark', 'layer']) for (let i = 0; i < c[t + 's']; i++) list.push({ type: t });
  for (let i = 0; i < c.flippers - 2; i++) list.push({ type: 'flipper' });
  for (let i = list.length - 1; i > 0; i--) { const j = randi(0, i); [list[i], list[j]] = [list[j], list[i]]; }
  list.unshift({ type: 'flipper' }, { type: 'flipper' });
  return list;
}
function makeEnemy(type, lane, z, cargo) {
  const e = { id: ++eid, type, lane, z, cargo, dir: 1, flipping: false, ft: 0, flipDur: 0.3, spawnT: 0, pause: 0, landT: 0, spMul: rand(0.9, 1.12), mdir: -1, runs: 0, turnZ: 0.5, rail: lane, jumping: false, jt: 0, jdir: 1, jumpDur: 0.35, atRim: false, rimTimer: 0, phase: Math.random() * TAU };
  if (type === 'spiker') e.turnZ = rand(LP.spikerTurnMin, 0.72);
  if (type === 'fuseball') { e.rail = lane; }
  if (type === 'phaser') { e.ph = null; e.phT = 0; e.cd = rand(0.6, 1.4); e.tgt = lane; }
  if (type === 'warden') { e.shield = 3; e.vent = 0; e.ventCd = rand(1.4, 2.8); e.hitT = 0; }
  if (type === 'spark') { e.x = lane + 0.5; e.vx = 0; e.warned = false; }
  if (type === 'layer') { e.mode = 'dive'; e.cruiseZ = rand(0.5, 0.68); e.crawlT = rand(5.5, 7.5); e.dropCd = rand(0.6, 1.2); e.cdir = Math.random() < 0.5 ? -1 : 1; e.pause = 0.3; }
  return e;
}
function addScore(v) {
  score += v;
  while (score >= nextLife) { nextLife += 20000; if (lives < 6) { lives++; Sound.play('life'); msg('BONUS LIFE', 1.6, 0.36, pal.claw); Voice.say('life', 'Extra life', 2); } }
}
function msg(t, dur = 2, y = 0.5, color = '#fff', size = 5) { msgs = msgs.filter(m => m.y !== y); msgs.push({ t: 0, text: t, dur, y, color, size }); }

/* ============================== flow ============================== */
function startGame() {
  wardenTold = false;
  fireLock = true; zrcReset();
  deathTipCount = {}; spikeGuide.tipShown = false; fuseWarnFrames = 0; fuseWarnCues = 0; fuseWarnCd = 0; grabImminentCues = 0; zapWarnCues = 0; zapWarnCd = 0; zapWarnArmed = false;
  pups = []; power = { laser: false, droid: null, jump: false, n: 0 }; jump = { t: -1, cd: 0, n: 0, dodged: 0, lastDodge: -9 }; stopStats = { n: 0, close: 0, droid: 0, tip: false, lastPop: -9, pts: 0 }; shortStats = { n: 0, tip: false, lastPop: -9, pts: 0, charging: 0, zapping: 0 }; rimStats = { n: 0, clutch: 0, tip: false, lastPop: -9, pts: 0 }; rimFlash = null; chainStats = { n: 0, kills: 0, best: 0, pts: 0, roots: 0, shots: 0, tip: false, hint: 0, lastPop: -9, last: null }; chainRings = []; tube = { laid: false, cuts: 0, n: 0, pts: 0, hint: false, hintShown: 0, last: null }; pupKills = 0; pupNext = randi(7, 9); seenPup = new Set(); pupStats = { dropped: 0, caught: 0, missed: 0, droidKills: 0 };
  score = 0; lives = 3; nextLife = 20000; tokens = 0; bonusStats = { rounds: 0, best: 0, last: null }; seenTypes = new Set(); seenWaves = new Set(); packClears = 0; zap2.told = false; startLevel = LADDER[select.idx][0]; bonusPending = LADDER[select.idx][1];
  store.set('lastStart', select.idx); cont.used = 0; heatStats = { overheats: 0, sputter: 0, tip: false };
  Sound.play('start');
  runReset(startLevel);
  beginLevel(startLevel);
}
function beginLevel(L) {
  level = L; web = WEBS[(L - 1) % 16]; pal = PALETTES[Math.floor((L - 1) / 16) % PALETTES.length];
  LP = levelParams(L); spikes = new Array(web.n).fill(0); pool = buildPool(L);
  enemies = []; eshots = []; pshots = []; mines = []; shards = []; bolts = []; zfx = null; zapUses = 0; zap.active = false; rot = 0; graceT = 0; zrc.levelRefills = 0;
  jump.t = -1; jump.cd = 0; cleanLevel = true; tube.laid = false; tube.hint = false;
  placeClaw(web.start, 0); player.z = 0; player.alive = true; player.heat = 0; player.overheat = false;
  pups = []; if (power.droid && power.droid.until < L) power.droid = null; if (power.droid) power.droid.pos = player.pos + web.n / 2;
  Music.play(L);
  if (L > bestLevel) { bestLevel = L; store.set('bestLevel', L); }
  beginZoom(-18, 1.5, true);
  msg('LEVEL ' + L, 2.2, 0.5, '#fff', 5.5);
  if (L > startLevel) { msg('SUPERZAPPER RECHARGE', 2.2, 0.6, pal.claw, 3); Voice.say('recharge', 'Superzapper recharge', 1); }
  else Voice.say('level', 'Level ' + L + '. Go!', 2);
  waveReset(waveKind(L));
  if (wave.kind !== 'stream') { const W = WAVES[wave.kind]; msg('WAVE: ' + W.name, 2.6, 0.67, W.col, 2.8); if (!seenWaves.has(wave.kind)) { seenWaves.add(wave.kind); msg(W.tip, 2.8, 0.72, '#ffffff', 1.4); } }
}
function beginZoom(from, dur, full) {
  view = computeView(web); camZ = from; zoom = { t: 0, dur, from, full };
  spawnTimer = 1.4; state = 'zoom'; Sound.play('zoom');
}
function startWarp() {
  state = 'warp'; warp = { t: 0 }; eshots = []; player.z = 0; window.MoodSticker && window.MoodSticker.event('big'); window.MoodSticker && window.MoodSticker.screen('warp');
  Sound.play('warp');
  if (bonusPending > 0) { addScore(bonusPending); msg('BONUS ' + bonusPending, 2.4, 0.42, '#fff', 4.5); Sound.play('bonus'); bonusPending = 0; }
  cleanTubeCheck();
  if (spikes.some(s => s > 0.02)) { msg('AVOID SPIKES', 2.0, 0.58, pal.spike, 4); Voice.say('spikes', 'Avoid spikes', 1); }
  while (pups.length) { pups.shift(); collectPup(); }   // a crystal still in the tube is yours when the level clears
  if (cleanLevel && level >= 3 && !window.__noTokens) { msg('EXCELLENT! NO LIVES LOST', 2.0, 0.22, '#ffffff', 3.4); giveToken(true); Voice.say('excellent', 'Excellent!', 2); duelEarn(DUEL.earn.clean, 'clean'); }
  if (tokens >= BONUS.need && !window.__noBonus) {
    tokens = 0; warp.bonus = makeBonus(); Sound.play('bonusin');
    msg('BONUS WARP', 2.4, 0.36, '#7dffcf', 6); msg('STEER INTO EVERY GATE', 2.4, 0.5, '#ffffff', 2.6); Voice.say('bonuswarp', 'Bonus warp!', 3);
    window.MoodSticker && window.MoodSticker.screen('bonus');
  }
}
function killPlayer(kind, captor, src) {
  if (invincible || graceT > 0 || !player.alive) return;
  if (airborne() && JUMP_DODGE.has(kind)) { jumpDodge(kind); return; }
  player.alive = false; eshots = []; cleanLevel = false;
  jump.t = -1; jump.cd = 0;
  const hadPower = power.laser || power.droid || power.jump, savedPower = power;
  if (hadPower && kind !== 'capture') msg('POWER-UPS LOST', 2.2, 0.76, '#3dff8a', 1.6);
  power = { laser: false, droid: null, jump: false, n: 0 }; pups = [];
  death = { kind, t: 0, captor, exploded: false, inWarp: state === 'warp', savedPower: kind === 'capture' && hadPower ? savedPower : null };
  death.cam = makeKillCam(kind, captor || src);
  state = 'dying'; window.MoodSticker && window.MoodSticker.event('hit');
  if (kind === 'capture') {
    Sound.play('capture');
    if (canBreakFree()) { breakFreeStats.offers++; msg(touch.on ? 'TAP ZAP TO BREAK FREE!' : 'ZAP TO BREAK FREE!', 1.3, 0.62, '#ff47e6', 3.4); if (zapUses === 1) msg('USES YOUR LAST ZAP', 1.3, 0.69, '#ffe81a', 2); }
  } else explodePlayer();
}
/* Day 16 (2026-11-12): BREAK FREE. Captures are the #1 killer in the bot eval (13 of 42 deaths today) and, unlike every
   other death, the player watched it coming for a whole second while being dragged down the tube with nothing to do.
   Now, while a grabber is dragging the claw down (before it reaches BREAK_FREE_Z), the Superzapper (Enter / right click /
   ZAP button / gamepad zap) blasts the captor and springs the claw back to the rim. It spends the level's BIG zap (the
   small second zap is still left), so it is at most once per level and a real resource decision; once the big zap is
   used the capture is fatal as before. Power-ups survive a break-free. Brief 0.9 s invulnerability so the next rim enemy can't re-grab instantly. */
/* Day 19 (2026-11-15): LAST-ZAP BREAK FREE. Captures were still the #1 bot killer (12 of 36 lives), yet break-free was only
   offered on 4 of them: by the time a grabber struck, the big zap was usually already spent on a rim emergency. The small
   second zap was still lit on the HUD / ZAP button, so pressing ZAP while dragged just buzzed 'nozap', which read as a bug.
   Now either remaining zap breaks free: the big one first, else the small one (prompt adds USES YOUR LAST ZAP). With both
   zaps gone a capture is fatal as before, so it is at most twice per level and still a resource decision. */
const BREAK_FREE_Z = 0.8, BREAK_FREE_GRACE = 0.9;
let breakFreeStats = { offers: 0, used: 0, failed: 0, lastZap: 0 }, graceT = 0;
function canBreakFree() { return state === 'dying' && death && death.kind === 'capture' && !death.exploded && player.z < BREAK_FREE_Z && zapUses < 2; }
function breakFree() {
  if (!canBreakFree()) { if (state === 'dying' && death && death.kind === 'capture' && !death.exploded) Sound.play('nozap'); return false; }
  const c = death.captor; breakFreeStats.used++;
  const last = zapUses === 1; zapUses++; if (last) breakFreeStats.lastZap++;
  zap.flash = 0.45; zapFxStart(false); Sound.play(last ? 'zap2' : 'zap');
  if (c && !c.dead) { const p = centerOf(c); boltTo(p); shardBurst([p[0], p[1]], p[2], [enemyColor(c), '#ffffff', '#ff47e6'], 26, 1); zap.kill = true; killEnemy(c, false); zap.kill = false; }
  enemies = enemies.filter(e => !e.dead);
  if (death.savedPower) power = death.savedPower;
  player.alive = true; state = 'play'; death = null; graceT = BREAK_FREE_GRACE; shake = Math.max(shake, 0.25);
  zrcTry();
  msg('BROKE FREE!', 1.4, 0.62, '#ff47e6', 4); Voice.say('brokefree', 'Broke free!', 3); window.MoodSticker && window.MoodSticker.event('big');
  return true;
}
function explodePlayer() {
  if (death.kind === 'capture' && death.savedPower) msg('POWER-UPS LOST', 2.2, 0.76, '#3dff8a', 1.6);
  if (death.kind === 'capture' && zapUses < 2) breakFreeStats.failed++;
  death.exploded = true; Sound.play('die'); shake = 0.6; flash = 0.35; flashColor = '#fff';
  const f = player.vis, E0 = railF(f), E1 = railF(f + 1);
  fx.push({ x: (E0[0] + E1[0]) / 2, y: (E0[1] + E1[1]) / 2, zw: player.z * LL, t: 0, dur: 1.5, size: 0.75, rays: 30, colors: RAINBOW, seed: Math.random() * 6, big: true });
}
/* Day 21 (2026-11-17): KILL CAM. Bot eval today (8 games from level 8): lives lost to grabs 14, fuseballs 13, pulsar zaps 11,
   shots 8, spikes 5. Every one of those already has a warning, but when a life is lost the claw just explodes and the cause
   is only named in text 2.2 s later, after the field has reset, so the player never sees WHICH object killed them or where
   it was. Now, for the whole death sequence, the killer is frozen in place inside red lock-on brackets that snap in, with
   "KILLED BY" + its name next to it (GRABBER: FLIPPER, FUSEBALL, PULSAR, ENEMY SHOT + its lane, SPIKE, MINE, SPARK), a red
   trace from the killer to the claw, and a low "lock" thud. Pure presentation: no timing, hit box or rule changes. */
const KILLCAM_SEC = 2.0;
const KILLCAM_NAME = { shot: 'ENEMY SHOT', zap: 'PULSAR', fuse: 'FUSEBALL', spark: 'SPARK', mine: 'MINE', spike: 'SPIKE', capture: 'GRABBER' };
let killCamStats = { shown: 0, frames: 0, last: null };
function enemyName(e) { return e ? (NEWE[e.type] ? NEWE[e.type].name : String(e.type || '').toUpperCase()) : ''; }
function makeKillCam(kind, who) {
  if (!who) return null;
  const cam = { kind, who, t0: T, label: KILLCAM_NAME[kind] || kind.toUpperCase(), sub: '', lane: who.lane != null ? who.lane : -1, frozen: null, drawn: 0, scr: null };
  if (kind === 'capture') cam.sub = enemyName(who);
  else if (kind === 'zap' && who.type && who.type !== 'pulsar') cam.sub = enemyName(who);
  if (who.type) { cam.frozen = centerOf(who); if (who.type === 'fuseball') cam.lane = wrapLane(Math.round(who.rail)); }
  else { const m = laneMid(who.lane); cam.frozen = [m[0], m[1], (who.z || 0) * LL]; }
  killCamStats.shown++; killCamStats.last = { kind, label: cam.label, sub: cam.sub, lane: cam.lane };
  Sound.play('killcam');
  return cam;
}
function drawKillCam() {
  if (state !== 'dying' || !death || !death.cam) return;
  const c = death.cam, age = death.t;
  if (age > KILLCAM_SEC) return;
  // a grabber is still dragging the claw down: follow it; everything else is frozen where it struck
  const w = c.kind === 'capture' && c.who && !c.who.dead && !death.exploded ? centerOf(c.who) : c.frozen;
  const p = proj(w[0], w[1], w[2]); if (!p) return;
  const fade = Math.min(1, age / 0.08) * Math.min(1, (KILLCAM_SEC - age) / 0.35);
  const lw = c.lane >= 0 ? laneWidthPx(c.lane, w[2]) : U * 6;
  const snap = 1 + 1.4 * Math.max(0, 1 - age / 0.2), R = Math.max(U * 2.4, lw * 0.55) * snap, b = R * 0.42;
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  // trace from the killer to where the claw was
  if (c.lane >= 0) {
    const f = player.vis, E0 = railF(f), E1 = railF(f + 1), cp = proj((E0[0] + E1[0]) / 2, (E0[1] + E1[1]) / 2, player.z * LL);
    if (c.who && c.who.shot) {   // a shot came up its lane: light the lane it travelled
      const m = laneMid(c.lane); ctx.globalAlpha = 0.55 * fade; ctx.strokeStyle = '#ff3a3a'; ctx.shadowColor = '#ff2020'; ctx.shadowBlur = 12 * DPR;
      ctx.lineWidth = LW(2.2); ctx.beginPath(); seg3(m[0], m[1], LL, m[0], m[1], 0); ctx.stroke();
    }
    if (cp && Math.hypot(cp[0] - p[0], cp[1] - p[1]) > R * 0.8) {
      ctx.globalAlpha = 0.5 * fade; ctx.strokeStyle = '#ff6060'; ctx.lineWidth = LW(1.2); ctx.setLineDash([U * 0.8, U * 0.8]);
      ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(cp[0], cp[1]); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  // lock-on brackets
  ctx.globalAlpha = fade * (0.8 + 0.2 * Math.sin(T * 30)); ctx.strokeStyle = '#ff3030'; ctx.shadowColor = '#ff0000'; ctx.shadowBlur = 16 * DPR; ctx.lineWidth = LW(2.4);
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    ctx.beginPath(); ctx.moveTo(p[0] + sx * R, p[1] + sy * (R - b)); ctx.lineTo(p[0] + sx * R, p[1] + sy * R); ctx.lineTo(p[0] + sx * (R - b), p[1] + sy * R); ctx.stroke();
  }
  ctx.globalAlpha = fade * 0.35; ctx.lineWidth = LW(1); ctx.beginPath(); ctx.arc(p[0], p[1], R * 0.28, 0, TAU); ctx.stroke();
  ctx.shadowBlur = 0;
  // label: placed toward the screen centre so it never leaves the screen
  // label: OUTSIDE the brackets, away from the screen centre (the centre is where level / break-free / tip messages
  // sit), clamped on screen, on a dark plate so it reads over the explosion
  const name = c.kind === 'capture' ? (c.sub || c.label) : c.sub ? c.label + ': ' + c.sub : c.label;
  const sz = Math.min(U * 2.6, (W * 0.9) / Math.max(8, name.length + 1)), dx = p[0] - W / 2, dy = p[1] - H / 2, dl = Math.hypot(dx, dy) || 1;
  let lx = p[0] + dx / dl * (R + sz * 2.6), ly = p[1] + dy / dl * (R + sz * 2.6) + sz * 0.5;
  const half = (name.length * sz) / 2; lx = clamp(lx, half + U, W - half - U); ly = clamp(ly, sz * 2.4 + U * 6, H - sz * 1.6);
  ctx.save(); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.6 * fade; ctx.fillStyle = '#000';
  ctx.fillRect(lx - half - sz * 0.5, ly - sz * 2.1, half * 2 + sz, sz * 3.2); ctx.restore();
  c.head = c.kind === 'capture' && !death.exploded ? 'GRABBED BY' : 'KILLED BY';
  text(c.head, lx, ly - sz * 1.5, sz * 0.6, '#ffb0b0', 'center', fade);
  text(name, lx, ly, sz, '#ff3a3a', 'center', fade);
  ctx.restore();
  c.drawn++; killCamStats.frames++; c.scr = { x: p[0], y: p[1], R, lx, ly, sz, name, head: c.head };
}
// Day 2 eval: most bot deaths were enemy shots, and nothing told the player what killed them. One-line cause + tip.
const DEATH_TIPS = {
  shot: ['HIT BY AN ENEMY SHOT', 'ENEMY GLOWS, THEN FIRES. SHOOT THE SHOT DOWN OR STEP ASIDE'],
  capture: ['GRABBED AT THE RIM', 'ORANGE RIM FLASH = GRAB. SHOOT/JUMP, OR ZAP TO BREAK FREE'],
  spike: ['HIT A SPIKE IN THE WARP', 'SHOOT SPIKES DOWN BEFORE YOU CLEAR THE LEVEL'],
  zap: ['PULSAR ZAP', 'WHITE LANE + RISING BUZZ = ZAP COMING. STEP ASIDE OR JUMP'],
  spark: ['SPARK', 'IT HOMES IN. DODGE LATE OR LURE IT ONTO RIM FOES'],
  mine: ['MINE', 'SHOOT MINES ON THE WAY UP, BEFORE THEY ARM'],
  fuse: ['FUSEBALL', 'WHITE RIM SPARKS = DODGE OR JUMP. CYAN BRACKETS = SHOOT IT NOW'],
};
let deathTipCount = {};
/* Day 18 (2026-11-14): RUN REPORT. The last life's cause was never shown (finishDeath went straight to GAME OVER before
   deathTip), and GAME OVER was a bare title for 4 s, so a player never learned what kept ending their runs. Now the GAME
   OVER screen is a short debrief: what took the final life, the levels covered and score, every life lost by cause, the
   top killer with its counter-play tip (always shown here, even after the in-game tips have stopped), kills / JUMP dodges /
   break-frees, and NEW BEST LEVEL. It stays up to GAMEOVER_SEC (skip with fire / Enter / tap / pad A after 1.2 s). */
const GAMEOVER_SEC = 8;
/* Day 29 (2026-11-25): CLEAN TUBE. Spikes are the one threat the player builds up all level and then meets blind at
   warp speed, and spike deaths rose on the Nov 24 bot eval (7 of 38, two on L3). Shooting a spike only paid 1 point, so
   nobody bothered; the classic counter-play (cut the spikes down while enemies are still alive) had no reward.
   Now, on any level where spikers left spikes, warping out with EVERY spike cut to the root pays CLEAN TUBE
   (250 + 150 x level, max 3000), with a bright arpeggio, rim flash, 'CLEAN TUBE! +N' and announcer 'Clean tube!'.
   Each lane cut to the root gives a crisp 'snap' and a pop. The level still ends the instant the last enemy dies, so
   it is a real choice: leave a straggler alive and sweep the spikes, or take the kill and dodge the spikes in the warp.
   While the pool is empty and 3 or fewer enemies remain, leftover spike tips pulse white-hot; the first time per game a
   tip says 'CUT EVERY SPIKE BEFORE THE LAST KILL: CLEAN TUBE BONUS'. RUN REPORT lists CLEAN TUBES. Rules otherwise unchanged. */
let tube = { laid: false, cuts: 0, n: 0, pts: 0, hint: false, hintShown: 0, last: null };
const cleanTubePts = L => Math.min(3000, 250 + 150 * L);
function spikeCut(l) {
  tube.cuts++; Sound.play('spikecut');
  const m = laneMid(l); fx.push({ x: m[0], y: m[1], zw: LL, t: 0, dur: 0.4, size: 0.3, rays: 10, colors: [pal.spike, '#ffffff'], seed: 0 });
  if (tube.hint) { const left = spikes.filter(v => v > 0.02).length; msg(left ? 'SPIKES LEFT: ' + left : 'TUBE CLEAN! NOW FINISH THEM', 1.2, 0.8, left ? pal.spike : '#ffffff', 2.4); }
}
function cleanTubeCheck() {
  if (!tube.laid || spikes.some(v => v > 0.02)) { tube.last = tube.laid ? { L: level, clean: false, left: spikes.filter(v => v > 0.02).length } : null; return false; }
  const pts = cleanTubePts(level); addScore(pts); duelEarn(DUEL.earn.tube, 'tube'); tube.n++; tube.pts += pts; run.tubes = (run.tubes || 0) + 1; tube.last = { L: level, clean: true, pts };
  msg('CLEAN TUBE! +' + pts, 2.4, 0.3, '#ffffff', 4); Sound.play('cleantube'); Voice.say('cleantube', 'Clean tube!', 2);
  rimFlash = { lane: player.lane, t: 0, clutch: true };
  window.MoodSticker && window.MoodSticker.event('big');
  return true;
}
function cleanTubeHint() {
  const live = !pool.length && enemies.length > 0 && enemies.length <= 3 && tube.laid && spikes.some(v => v > 0.02);
  if (live && !tube.hint) {
    tube.hint = true;
    if (!tube.hintShown) { tube.hintShown = 1; msg('CUT EVERY SPIKE BEFORE THE LAST KILL', 3, 0.8, pal.spike, 2.2); msg('CLEAN TUBE BONUS +' + cleanTubePts(level), 3, 0.85, '#ffffff', 2.2); }
  }
}
const DEATH_SHORT = { shot: 'SHOT', capture: 'GRAB', spike: 'SPIKE', zap: 'ZAP', spark: 'SPARK', mine: 'MINE', fuse: 'FUSEBALL' };
let run = { deaths: {}, order: [], kills: 0, from: 1, best0: 1, bf0: 0, last: null };
function runReset(L) { run = { deaths: {}, order: [], kills: 0, from: L, best0: bestLevel, bf0: breakFreeStats.used, last: null }; }
function runReport() {
  const ks = Object.keys(run.deaths), total = ks.reduce((a, k) => a + run.deaths[k], 0);
  let top = null; for (const k of run.order) if (!top || run.deaths[k] >= run.deaths[top]) top = k;   // ties: the most recent
  const lost = ks.sort((a, b) => run.deaths[b] - run.deaths[a]).map(k => (DEATH_SHORT[k] || k.toUpperCase()) + ' ' + run.deaths[k]).join('   ');
  const extra = ['KILLS ' + run.kills]; if (run.stops) extra.push('SHOTS STOPPED ' + run.stops); if (run.shorts) extra.push('PULSARS SHORTED ' + run.shorts); if (run.rims) extra.push('RIM SHOTS ' + run.rims); if (run.chains) extra.push('FUSE CHAINS ' + run.chains); if (run.tubes) extra.push('CLEAN TUBES ' + run.tubes); if (run.zrc) extra.push('ZAPS RECHARGED ' + run.zrc); if (run.overloads) extra.push('WARDEN OVERLOADS ' + run.overloads); if (run.pincers) extra.push('PINCERS BROKEN ' + run.pincers); if (run.spirals) extra.push('SPIRALS UNWOUND ' + run.spirals); if (jump.dodged) extra.push('JUMP DODGES ' + jump.dodged);
  const bf = breakFreeStats.used - run.bf0; if (bf > 0) extra.push('BREAK-FREES ' + bf);
  return { total, last: run.last, top, from: run.from, stops: run.stops || 0, to: level, score, kills: run.kills, newBest: level > run.best0 && run.from < level,
    lines: { final: run.last && DEATH_TIPS[run.last] ? 'FINAL LIFE: ' + DEATH_TIPS[run.last][0] : '', levels: 'LEVEL ' + run.from + (level > run.from ? ' → ' + level : '') + '   SCORE ' + score,
      lost: total ? 'LIVES LOST:   ' + lost : '', topLabel: top ? (total > 1 ? 'TOP KILLER: ' + (DEATH_SHORT[top] || top.toUpperCase()) : 'HOW TO SURVIVE IT') : '',
      tip: top && DEATH_TIPS[top] ? DEATH_TIPS[top][1] : '', extra: extra.join('   ') } };
}
function drawGameOver() {
  const a = Math.min(1, gameOverT * 2), r = runReport(), L = r.lines;
  const fit = (str, size) => Math.min(size, W * 0.94 / Math.max(1, str.length));
  ctx.save(); ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(0,0,0,' + (0.72 * Math.min(1, gameOverT * 1.5)).toFixed(3) + ')'; ctx.fillRect(0, 0, W, H); ctx.restore();
  text('GAME OVER', W / 2, H * 0.2, fit('GAME OVER', U * 7), '#ff2a2a', 'center', a);
  const b = Math.min(1, Math.max(0, gameOverT - 0.35) * 2.5);   // the report fades in just after the title
  if (b <= 0) return;
  let y = H * 0.33; const row = (str, size, col, gap, al = b) => { if (!str) return; text(str, W / 2, y, fit(str, size), col, 'center', al); y += H * gap; };
  row(L.final, U * 2.3, '#ff5a5a', 0.075);
  row(L.levels, U * 2.4, '#ffe81a', 0.075);
  row(L.lost, U * 1.8, '#36e6ff', 0.085);
  row(L.topLabel, U * 1.9, '#ff47e6', 0.05);
  row(L.tip, U * 1.7, '#ffffff', 0.075);
  row(L.extra, U * 1.6, '#2bff4c', 0.07);
  if (r.newBest) row('NEW BEST LEVEL!', U * 2.4, '#ff47e6', 0.07, b * (0.7 + 0.3 * Math.sin(T * 7)));
  if (gameOverT > 1.2) text(touch.on ? 'TAP TO GO ON' : 'FIRE / ENTER TO GO ON', W / 2, H * 0.9, fit('FIRE / ENTER TO GO ON', U * 1.6), '#888', 'center', 0.6 + 0.4 * Math.sin(T * 4));
}
function deathTip(kind) {
  const d = DEATH_TIPS[kind]; if (!d) return;
  msg(d[0], 2.6, 0.62, pal.eshot || '#f44', 3);
  deathTipCount[kind] = (deathTipCount[kind] || 0) + 1;
  if (deathTipCount[kind] <= 2) msg(d[1], 3.2, 0.69, '#ffffff', 1.4);   // the tip only the first two times per cause
}
function finishDeath() {
  lives--;
  if (death) { const k = death.kind; run.deaths[k] = (run.deaths[k] || 0) + 1; run.order = run.order.filter(x => x !== k).concat(k); run.last = k; }
  if (lives <= 0) { state = 'gameover'; gameOverT = 0; cont.level = level; Sound.hum(0); Voice.say(qualifies(score) ? 'hiscore' : 'gameover', qualifies(score) ? 'Game over. New high score!' : 'Game over', 3); window.MoodSticker && window.MoodSticker.event('lose'); window.MoodSticker && window.MoodSticker.screen('gameover'); return; }
  if (death) deathTip(death.kind);
  if (death.inWarp) { beginLevel(level + 1); return; }
  // remaining enemies return to the far end
  for (const e of enemies) pool.unshift(e.type === 'tanker' ? { type: 'tanker', cargo: e.cargo } : { type: e.type, surge: e.surge });
  enemies = []; eshots = []; pshots = []; mines = []; waveReset();
  player.alive = true; player.z = 0; placeClaw(player.lane, 0);
  beginZoom(-7, 0.9, false);
}
function qualifies(s) { return s > 0 && (hiscores.length < 10 || s > hiscores[hiscores.length - 1][1]); }

/* ============================== key events ============================== */
function voiceToggle() {
  const on = Voice.toggle();
  msg(on ? 'ANNOUNCER ON' : 'ANNOUNCER OFF', 1.2, 0.68, '#9ff', 2.6); Sound.play('tick');
  if (on) Voice.say('voiceon', 'Announcer on', 3);
}
const INITIAL_SET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ .-'.split('');
function onPress(k) {
  if (k === 'KeyM') { Sound.toggle(); return; }
  if (k === 'KeyV') { voiceToggle(); return; }
  if (k === 'KeyB') { Sound.panOn = !Sound.panOn; store.set('pan3d', Sound.panOn); if (inGame()) msg(Sound.panOn ? 'STEREO RADAR ON' : 'STEREO RADAR OFF', 1.2, 0.68, '#9ff', 2.6); return; }
  if (k === 'KeyH') { const on = Haptics.toggle(); if (inGame()) msg(on ? 'RUMBLE ON' : 'RUMBLE OFF', 1.2, 0.68, '#9ff', 2.6); return; }
  if (k === 'KeyF' && inGame()) { autofire = !autofire; store.set('autofire2', autofire); msg(autofire ? 'AUTOFIRE ON' : 'AUTOFIRE OFF', 1.2, 0.68, '#9ff', 2.6); return; }
  if (duel && duelKey(k)) return;
  if (!duel && state === 'attract' && (k === 'Digit2' || k === 'Numpad2')) { duelHost(); return; }
  if (!duel && state === 'attract' && k === 'KeyJ') { duelJoin(); return; }
  const confirm = k === 'Enter' || k === 'NumpadEnter';
  if (DEBUG && inGame()) {
    if (k === 'KeyN') { pool = []; enemies = []; eshots = []; if (state === 'play') startWarp(); return; }
    if (k === 'KeyK') { for (const e of enemies) killEnemy(e, false); return; }
    if (k === 'KeyI') { invincible = !invincible; msg(invincible ? 'INVINCIBLE' : 'MORTAL', 1, 0.68, '#f0f', 2.5); return; }
    if (k === 'KeyS') { for (let i = 0; i < web.n; i++) spikes[i] = rand(0.2, 0.6); return; }
  }
  switch (state) {
    case 'attract':
      if (confirm || k === 'Space' || k === 'KeyZ') { state = 'select'; select.t = 10; select.lastTick = 10; select.idx = clamp(store.get('lastStart', 0), 0, LADDER.length - 1); const pl = parseInt(params.get('level')); if (pl) { const i = LADDER.findIndex(r => r[0] >= pl); if (i >= 0) select.idx = i; } Sound.play('select'); }
      else if (k === 'Escape') location.href = '../../index.html';
      break;
    case 'select':
      if (k === 'ArrowLeft' || k === 'ArrowDown') { select.idx = Math.max(0, select.idx - 1); Sound.play('tick'); }
      else if (k === 'ArrowRight' || k === 'ArrowUp') { select.idx = Math.min(LADDER.length - 1, select.idx + 1); Sound.play('tick'); }
      else if (confirm || k === 'KeyZ' || k === 'Space' || k === 'ControlLeft' || k === 'ControlRight') startGame();
      else if (k === 'Escape') state = 'attract';
      break;
    case 'zoom': case 'play': case 'warp': case 'dying':
      if (k === 'KeyP' || k === 'Escape') { paused = !paused; return; }
      if (paused) { if (confirm || k === 'Space') paused = false; return; }
      if (confirm && state === 'play') superzap();
      else if (confirm && state === 'dying') breakFree();
      if (k === 'KeyJ' || k === 'ShiftLeft' || k === 'ShiftRight') doJump();
      break;
    case 'gameover':
      if (gameOverT > 1.2 && (confirm || k === 'Space')) endGameOver();
      break;
    case 'continue':
      if (cont.t > 0.35 && (confirm || k === 'Space' || k === 'KeyZ' || k === 'ControlLeft' || k === 'ControlRight')) doContinue();
      else if (k === 'Escape' || k === 'Backspace') { Sound.play('tick'); toAttract(); }
      break;
    case 'initials': {
      const I = initials; let ci = INITIAL_SET.indexOf(I.chars[I.pos]);
      if (k === 'ArrowUp' || k === 'ArrowRight') { I.chars[I.pos] = INITIAL_SET[(ci + 1) % INITIAL_SET.length]; Sound.play('tick'); }
      else if (k === 'ArrowDown' || k === 'ArrowLeft') { I.chars[I.pos] = INITIAL_SET[(ci - 1 + INITIAL_SET.length) % INITIAL_SET.length]; Sound.play('tick'); }
      else if (/^Key[A-Z]$/.test(k)) { I.chars[I.pos] = k[3]; Sound.play('tick'); if (I.pos < 2) I.pos++; }
      else if (k === 'Backspace') { if (I.pos > 0) I.pos--; }
      else if (confirm || k === 'Space' || k === 'ControlLeft') {
        Sound.play('select');
        if (I.pos < 2) I.pos++;
        else { hiscores.splice(I.rank, 0, [I.chars.join(''), score, level]); hiscores = hiscores.slice(0, 10); store.set('hiscores', hiscores); offerContinue(); }
      }
      break;
    }
  }
}
function endGameOver() {
  if (duel && duel.ui === 'play') { duelGameOver(); return; }   // ONLINE VS: no initials / continue
  if (qualifies(score)) { state = 'initials'; initials = { chars: ['A', 'A', 'A'], pos: 0, rank: hiscores.findIndex(h => score > h[1]) }; if (initials.rank < 0) initials.rank = hiscores.length; }
  else offerContinue();
}
function toAttract() { state = 'attract'; attract.mode = 1; attract.modeT = 0; }
function offerContinue() {
  if (cont.level >= CONT_MIN) { state = 'continue'; cont.t = 0; cont.tick = CONT_SEC; cont.offers++; fireLock = true; window.MoodSticker && window.MoodSticker.screen('continue'); }
  else toAttract();
}
function doContinue() {
  const L = cont.level; cont.used++; cont.taken++;
  fireLock = true;
  score = 0; lives = 3; nextLife = 20000; tokens = 0; startLevel = L; bonusPending = 0;
  pups = []; power = { laser: false, droid: null, jump: false, n: 0 }; jump = { t: -1, cd: 0, n: 0, dodged: 0, lastDodge: -9 };
  Sound.play('start'); window.MoodSticker && window.MoodSticker.screen('play');
  runReset(L);
  beginLevel(L);
  msg('CONTINUE ' + cont.used + ': LEVEL ' + L, 2.4, 0.6, '#2bff4c', 3);
}

/* ============================== player ============================== */
function verticalDir(sign) {
  const cur = player.lane, cands = [-1, 1]; let best = 0, bv = 0;
  const yOf = l => { const m = laneMid(l); const p = proj(m[0], m[1], 0); return p ? p[1] : 0; };
  const y0 = yOf(cur); const a = rail(cur), b = rail(cur + 1); const lw = Math.hypot(b[0] - a[0], b[1] - a[1]) * scaleAt(0);
  for (const d of cands) {
    const nl = cur + d; if (!web.closed && (nl < 0 || nl >= web.n)) continue;
    const dy = (yOf(wrapLane(nl)) - y0) * sign;
    if (dy > lw * 0.2 && dy > bv) { bv = dy; best = d; }
  }
  return best;
}
/* Continuous rim position (v4). player.pos is a real-valued lane coordinate (lane + fraction; unwrapped on closed
   webs so there is never a wrap-around jump). Every input device writes player.aim; pos eases toward aim with a ~20 ms
   exponential filter, so motion is analog, interpolated and jitter-free at any frame rate. Derived each tick:
   lane = floor(pos); sub (-1 / 0 / +1 edge-centre-edge, with hysteresis) for the rim-grab rule; vis + lean for drawing
   (the claw rests in its lane and only hops across a rail in the last 14 % of the lane). Keyboard / d-pad taps step
   one third of a lane, holds accelerate smoothly; the stick is proportional; mouse and touch track the rim directly. */
const MOVE = { tau: 0.02, keyV0: 5.5, keyVmax: 17, keyAcc: 26, padVmax: 15, edge: 0.14 };
const laneOfPos = p => web.closed ? wrapLane(Math.floor(p)) : clamp(Math.floor(p), 0, web.n - 1);
function placeClaw(l, sub) { player.pos = player.aim = Math.floor(l) + 0.5 + (sub || 0) / 3; player.sub = sub || 0; player.lane = laneOfPos(player.pos); updateVis(); }
function mineAt(l) { for (const m of mines) if (m.armed && !m.dead && m.lane === l) return m; return null; }
// move a -> b along the rim, stopping at the rail before a lane walled off by an armed rim mine
function constrainMove(a, b, quiet) {
  if (!web.closed) b = clamp(b, MOVE.edge + 0.01, web.n - MOVE.edge - 0.01);
  if (!mines.length || airborne()) return b;
  const dir = sgn(b - a); if (!dir) return b;
  let l = Math.floor(a);
  for (let k = 0; k < 64; k++) {
    const rl = dir > 0 ? l + 1 : l;
    if (dir > 0 ? b < rl : b >= rl) return b;
    const next = dir > 0 ? l + 1 : l - 1;
    if (mineAt(laneOfPos(next))) { if (!quiet) bumpWall(laneOfPos(next)); return dir > 0 ? rl - 0.03 : rl + 0.03; }
    l = next;
  }
  return b;
}
function bumpWall(l) { if (T - bumpT > 0.35) { bumpT = T; Sound.play('bump'); const m = mineAt(l); if (m) m.bump = 0.25; } }
/* FUSE NOTCH (2026-12-11). Bot eval Dec 10: fuseballs were the #1 killer (24 of 51 deaths) and 13 of those 24 were the
   claw WALKING INTO a fuseball already sitting (or just landed) on the rim: chase 'walkin' 9 + 4 arrivals where the claw
   stepped onto the landing rail. A rim fuseball has no safe side, so stepping into a lane that shares its rail is never
   a play, just an overshoot (spinner/knob/mouse swing or a held key). Now the rim has a soft detent in front of such a
   lane: the claw stops at the rail with a dull 'tock' + rumble and the fuseball's rail flashes red. Keep pushing for
   FUSE_NOTCH s (key held, stick held, mouse/finger still moving that way) and it goes through, so nothing is a wall.
   Leaving a lethal lane is never held, airborne (JUMP) is never held, mine walls unchanged. ?notch=0 turns it off. */
const FUSE_NOTCH = 0.22, FUSE_NOTCH_ON = params.get('notch') !== '0';
const fuseNotch = { holds: 0, through: 0, t: 0, last: -9, flash: 0, rail: -1 };
function liveRimFuseOn(l) {   // a settled or landing rim fuseball on either rail of lane l
  const r0 = web.closed ? wrapRail(l) : l, r1 = web.closed ? wrapRail(l + 1) : l + 1;
  for (const e of enemies) if (!e.dead && e.type === 'fuseball' && e.spawnT >= 1 && e.atRim && !e.jumping && (e.rail === r0 || e.rail === r1)) return e;
  return null;
}
function fuseNotchMove(a, b, dt) {
  if (!FUSE_NOTCH_ON || state !== 'play' || !player.alive || airborne()) return b;
  const dir = sgn(b - a); if (!dir) return b;
  if (liveRimFuseOn(laneOfPos(a))) return b;   // escaping a lethal lane is always free
  let l = Math.floor(a);
  for (let k = 0; k < 64; k++) {
    const rl = dir > 0 ? l + 1 : l;
    if (dir > 0 ? b < rl : b >= rl) return b;
    const next = dir > 0 ? l + 1 : l - 1;
    if (!web.closed && (next < 0 || next >= web.n)) return b;
    const e = liveRimFuseOn(laneOfPos(next));
    if (e) {
      if (gameClock - fuseNotch.last > 0.1) { fuseNotch.t = 0; fuseNotch.holds++; Sound.playAt('notch', threatPan(e.rail)); }
      fuseNotch.t += dt; fuseNotch.last = gameClock; fuseNotch.flash = 0.3; fuseNotch.rail = e.rail;
      if (fuseNotch.t >= FUSE_NOTCH) { fuseNotch.through++; fuseNotch.t = -1e9; return b; }   // pushed through on purpose
      return dir > 0 ? rl - 0.03 : rl + 0.03;
    }
    l = next;
  }
  return b;
}
function aimAdd(d) { if (d) player.aim = constrainMove(player.aim, player.aim + d); }
function aimTo(c) {   // absolute rim coordinate (mouse): nearest equivalent to the current aim on closed webs
  if (web.closed) c += Math.round((player.aim - c) / web.n) * web.n;
  player.aim = constrainMove(player.aim, c);
}
// next third-of-a-lane stop in direction d (stops at lane + 1/6, 1/2, 5/6 = sub -1, 0, +1)
function subStop(p, d) { const x = p * 3 - 0.5; return ((d > 0 ? Math.floor(x + 1e-6) + 1 : Math.ceil(x - 1e-6) - 1) + 0.5) / 3; }
function settle(d) { const x = player.pos * 3 - 0.5;   // from the visible position: no lurch forward on release
  player.aim = constrainMove(player.aim, ((d > 0 ? Math.ceil(x - 1e-6) : Math.floor(x + 1e-6)) + 0.5) / 3, true); }
function verticalDir(sign) {
  const cur = player.lane, cands = [-1, 1]; let best = 0, bv = 0;
  const yOf = l => { const m = laneMid(l); const p = proj(m[0], m[1], 0); return p ? p[1] : 0; };
  const y0 = yOf(cur); const a = rail(cur), b = rail(cur + 1); const lw = Math.hypot(b[0] - a[0], b[1] - a[1]) * scaleAt(0);
  for (const d of cands) {
    const nl = cur + d; if (!web.closed && (nl < 0 || nl >= web.n)) continue;
    const dy = (yOf(wrapLane(nl)) - y0) * sign;
    if (dy > lw * 0.2 && dy > bv) { bv = dy; best = d; }
  }
  return best;
}
function handleMove(dt) {
  // keyboard / d-pad (arrow sense reversed since v2: Left = toward higher lane index)
  let d = 0;
  if (keys.ArrowLeft && !keys.ArrowRight) d = 1; else if (keys.ArrowRight && !keys.ArrowLeft) d = -1;
  else if (keys.ArrowUp) d = -verticalDir(-1); else if (keys.ArrowDown) d = -verticalDir(1);
  if (d !== move.dir) {
    if (move.dir && move.hold > 0.14) settle(move.dir);           // release after a hold: glide on to the next stop
    move.dir = d; move.hold = 0;
    if (d) player.aim = constrainMove(player.aim, subStop(player.aim, d));   // tap = exactly one third of a lane
  } else if (d) {
    move.hold += dt;
    if (move.hold > 0.14) aimAdd(d * Math.min(MOVE.keyVmax, MOVE.keyV0 + MOVE.keyAcc * (move.hold - 0.14)) * dt);
  }
  // right stick: absolute point-aim (Day 48)
  rightStickAim();
  // analog stick: speed proportional to deflection
  if (pad.ax) { aimAdd(-pad.ax * MOVE.padVmax * dt); move.padOn = true; }
  else if (move.padOn) { move.padOn = false; settle(-sgn(pad.lastAx)); }
  // critically-damped-ish exponential ease toward the aim (frame-rate independent)
  const k = 1 - Math.exp(-dt / MOVE.tau);
  let np = player.pos + (player.aim - player.pos) * k;
  if (Math.abs(player.aim - np) < 1e-4) np = player.aim;
  const cp = fuseNotchMove(player.pos, constrainMove(player.pos, np, true), dt);
  if (cp !== np) player.aim = cp;
  player.pos = cp;
  if (web.closed && Math.abs(player.pos) > web.n * 4) { const s = Math.round(player.pos / web.n) * web.n; player.pos -= s; player.aim -= s; }
  { const nl = laneOfPos(player.pos); if (nl !== player.lane) player.laneAt = gameClock; player.lane = nl; }
  updateVis();
}
function updateVis() {
  const p = player.pos, l = Math.floor(p), f = p - l, E = MOVE.edge;
  let o = 0, lean;
  if (f < E) { o = -(E - f) / E * 0.5; lean = -f / E; }
  else if (f > 1 - E) { o = (f - (1 - E)) / E * 0.5; lean = (1 - f) / E; }
  else lean = (f - E) / (1 - 2 * E) * 2 - 1;
  player.vis = web.closed ? (((l + o) % web.n) + web.n) % web.n : l + o;
  player.lean = lean;
  const s = player.sub, h = 0.04, lo = 1 / 3 + (s === -1 ? h : -h), hi = 2 / 3 + (s === 1 ? -h : h);
  player.sub = f < lo ? -1 : f > hi ? 1 : 0;
}
// screen point (canvas px) -> rim coordinate. Closed webs: by angle around the rim's centre; open webs: by x.
// Multi-valued shapes (infinity, cross...) pick the crossing nearest to `ref`, so tracking is continuous.
function rimCoordAt(px, py, ref) {
  const N = web.n * 10, S = [];
  let cx = 0, cy = 0;
  for (let i = 0; i <= N; i++) { const c = i / 10, q = railF(c), p = proj(q[0], q[1], 0); if (!p) return null; S.push([c, p[0], p[1]]); if (i < N) { cx += p[0]; cy += p[1]; } }
  cx /= N; cy /= N;
  const g = web.closed ? (x, y) => Math.atan2(y - cy, x - cx) : (x) => x;
  const wrapA = a => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
  const gf = g(px, py); let best = null, bd = 1e9;
  const dist = c => { let d = c - ref; if (web.closed) { d = ((d % web.n) + web.n) % web.n; if (d > web.n / 2) d -= web.n; } return Math.abs(d); };
  for (let i = 0; i < N; i++) {
    const g0 = g(S[i][1], S[i][2]), g1 = g(S[i + 1][1], S[i + 1][2]);
    const dg = web.closed ? wrapA(g1 - g0) : g1 - g0; if (Math.abs(dg) < 1e-9) continue;
    const t = (web.closed ? wrapA(gf - g0) : gf - g0) / dg;
    if (t < 0 || t > 1) continue;
    const c = S[i][0] + t * (S[i + 1][0] - S[i][0]), dd = dist(c);
    if (dd < bd) { bd = dd; best = c; }
  }
  if (best == null) { if (web.closed) return null; let bx = 1e9; for (const s of S) { const dx = Math.abs(s[1] - px); if (dx < bx) { bx = dx; best = s[0]; } } }
  let R = 0; for (let i = 0; i < N; i += 5) R += Math.hypot(S[i][1] - cx, S[i][2] - cy); R /= Math.ceil(N / 5);
  return { c: best, r: Math.hypot(px - cx, py - cy), R };
}
// Day 48: right stick -> absolute rim coordinate (same screen mapping as the mouse, via rimCoordAt)
function rimCentre() {
  const N = web.n * 4; let cx = 0, cy = 0, x0 = 1e9, x1 = -1e9;
  for (let i = 0; i < N + (web.closed ? 0 : 1); i++) { const q = railF(i / 4), p = proj(q[0], q[1], 0); if (!p) return null; if (i < N) { cx += p[0]; cy += p[1]; } x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); }
  return { cx: cx / N, cy: cy / N, x0, x1 };
}
function rightStickAim() {
  const m = pad.rm; if (m < RS.on || !inGame() || paused || window.__freeze_input) return false;
  if (m < pad.rmPk - 0.08 && m < 0.9) return false;               // springing back toward centre (below its recent peak): not an aim
  const C = rimCentre(); if (!C) return false;
  let px, py;
  if (web.closed) { const big = Math.max(W, H) * 2; px = C.cx + pad.rx / m * big; py = C.cy + pad.ry / m * big; }
  else { const t = Math.max(-1, Math.min(1, pad.rx / 0.85)); px = (C.x0 + C.x1) / 2 + t * (C.x1 - C.x0) / 2; py = C.cy; }
  const q = rimCoordAt(px, py, player.aim); if (!q) return false;
  aimTo(Math.max(0, Math.min(web.closed ? 1e9 : web.n, q.c)));
  rsStats.frames++; const ln = Math.floor(((q.c % web.n) + web.n) % web.n); if (ln !== rsStats.last) { rsStats.aims++; rsStats.last = ln; }
  return true;
}
const rimDiff = (a, b) => { let d = b - a; if (web.closed) { d = ((d % web.n) + web.n) % web.n; if (d > web.n / 2) d -= web.n; } return d; };
function handleFire(dt) {
  player.fireCd -= dt;
  let manual = keys.Space || keys.KeyZ || keys.KeyX || keys.ControlLeft || keys.ControlRight || touch.fire || mouse.fire;
  if (fireLock) { if (!manual) fireLock = false; manual = false; }
  // rapid-fire cap (v3): max 8 shots on screen + barrel heat. Holding fire gives ~5-shot bursts with a cool-down gap,
  // so a held button can't keep a solid wall of shots in the lane; deliberate taps at a human rate never overheat.
  player.heat = Math.max(0, (player.heat || 0) - FIRE.cool * dt);
  if (player.overheat && player.heat <= FIRE.resume) player.overheat = false;
  // smart auto-fire (F key / touch AUTO): only shoots while something shootable is *down the tube* in the claw's lane
  // (or about to flip into it), so it never burns barrel heat on an empty tube. It deliberately ignores enemies already
  // on the rim: the timed rim shot stays a manual skill and the anti-camping rule still bites.
  const auto = (touch.on ? touch.auto : autofire) && player.fireCd <= 0 && laneHasTarget(player.lane);
  // 2026-11-09 SPUTTER: an overheated barrel no longer goes silent. Bot deaths to enemy shots were 9 of 13 while
  // overheated (held fire = ~0.7 s burst, then 0.5 s with no way to answer a shot already at the rim). While hot it
  // still spits one weak orange shot every FIRE.sputter s (no extra heat, no laser), so you can always answer one
  // bullet, but a held button still can't build a wall of shots.
  // A sputter shot also passes through enemies already on the rim, so it never rescues a rim camper.
  if ((auto || manual) && player.fireCd <= 0 && ownShots() < FIRE.maxShots) {
    const hot = player.overheat;
    pshots.push(power.laser && !hot ? { lane: player.lane, z: player.z, pz: player.z, born: T, laser: true, pierce: 1 } : { lane: player.lane, z: player.z, pz: player.z, born: T, hot }); shotsFired++;
    if (hot) { player.fireCd = FIRE.sputter; heatStats.sputter++; Sound.play('sputter'); }
    else {
      player.fireCd = manual ? FIRE.cd : 0.11;
      player.heat += power.laser ? PUP.laserHeat : 1;
      if (player.heat >= FIRE.max) { player.overheat = true; heatStats.overheats++; Sound.play('overheat');
        if (!heatStats.tip && state === 'play') { heatStats.tip = true; msg('BARREL HOT: FIRE IN BURSTS', 2.2, 0.8, '#ff8a3d', 2.4); } }
      Sound.play(power.laser ? 'lshoot' : 'shoot');
    }
    checkShotHits();
  }
}
const ownShots = () => { let n = 0; for (const s of pshots) if (!s.droid) n++; return n; };
const FIRE = { maxShots: 8, cd: 0.07, cool: 6, max: 6, resume: 3, speed: 2.3, sputter: 0.3 };
let heatStats = { overheats: 0, sputter: 0, tip: false };
function laneHasTarget(l) {
  if (spikes[l] > 0.02) return true;
  for (const s of eshots) if (s.lane === l) return true;
  for (const m of mines) if (!m.armed && m.lane === l) return true;
  for (const e of enemies) {
    if (e.spawnT < 0.5) continue;
    const hl = hittableLane(e);
    if (hl === l && (e.z > 0 || e.type === 'fuseball')) return true;
    if (e.type !== 'fuseball' && e.z > 0 && e.z < 0.5 && e.lane !== l && Math.abs(laneDiff(e.lane, l)) === 1) return true;  // likely to flip in
  }
  return false;
}
/* ZAP LOCK-ON (day 49, 2026-12-15): the small second Superzapper used to kill one RANDOM enemy (arcade rule), so saving
   it for an emergency was a dice roll - it usually vaporised something harmless deep in the tube while the flipper on the
   rim next to you grabbed you anyway. Now it locks on to the most dangerous enemy: on the rim, nearest the claw first;
   then whatever is closest to the rim in the claw's lane; then neighbours about to flip in; then the rest by depth.
   That makes the 2nd zap a real tactical panic button you can plan around. ?zap2=random restores the arcade rule. */
const ZAP2_SMART = params.get('zap2') !== 'random';
let zap2 = { n: 0, told: false, last: null };
function zap2Dist(e) {
  if (e.type === 'fuseball') return e.jumping && e.atRim && fuseJumpLane(e) === player.lane ? 0 : fuseRailDist(e);
  return Math.abs(laneDiff(e.lane, player.lane));
}
function zap2Threat(e) {
  const d = zap2Dist(e), z = Math.max(0, e.z);
  if (e.z <= 0.02 || (e.type === 'fuseball' && e.atRim)) return 100 - 12 * Math.min(d, 6) + (e.type === 'fuseball' && d === 0 ? 2 : 0);
  if (d === 0) return 60 + 30 * (1 - z) + (e.type === 'pulsar' ? 8 : 0);
  if (d === 1) return 20 + 25 * (1 - z);
  return 15 * (1 - z) - d;
}
function zap2Pick(live) {
  if (!ZAP2_SMART) return live[randi(0, live.length - 1)];
  let best = live[0], bs = -1e9; for (const e of live) { const t = zap2Threat(e); if (t > bs) { bs = t; best = e; } } return best;
}
/* ZAP SIGHT (day 50, 2026-12-16): ZAP LOCK-ON made the 2nd zap pick the most dangerous enemy, but the player still had to
   guess WHICH one it would take. Now, while the last zap is in hand and a real threat is close (on the rim within 4 lanes
   of the claw, in the claw's lane, or a neighbour about to flip in: zap2Threat >= ZSIGHT_MIN), a small magenta diamond
   sight sits on exactly the enemy the zap would destroy. You can see the panic button's target before you press it, and
   decide to shoot / step away yourself and save the zap, or spend it now. Purely visual, never changes play. The first
   sight of a game also says "LAST ZAP TARGET" once. Off with ?zapsight=0 and with ?zap2=random (random zap has no target). */
const ZSIGHT_MIN = 45, ZSIGHT_ON = ZAP2_SMART && params.get('zapsight') !== '0';
const ZSIGHT_CALM = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
let zapSight = { frames: 0, shows: 0, told: false, tgt: null, threat: 0 };
function zapSightTarget() {
  if (!ZSIGHT_ON || zapUses !== 1 || state !== 'play' || !player.alive) return null;
  const live = enemies.filter(e => e.spawnT >= 1 && !e.dead); if (!live.length) return null;
  const t = zap2Pick(live), th = zap2Threat(t); return th >= ZSIGHT_MIN ? { e: t, th } : null;
}
function drawZapSight() {
  const r = paused ? null : zapSightTarget();
  if (!r) { zapSight.tgt = null; return; }
  const e = r.e, c = centerOf(e), zw = Math.max(0, e.z) * LL, p = proj(c[0], c[1], zw); if (!p) return;
  if (zapSight.tgt !== e) { zapSight.shows++; if (!zapSight.told) { zapSight.told = true; msg('\u25C7 = LAST ZAP TARGET', 1.4, 0.69, '#ff6af0', 2.4); } }
  zapSight.tgt = e; zapSight.threat = r.th; zapSight.frames++;
  const lw = laneWidthPx(wrapLane(Math.floor(e.type === 'fuseball' ? e.rail : e.lane)), zw);
  const pulse = ZSIGHT_CALM ? 1 : 0.85 + 0.15 * Math.sin(T * 12), R = Math.max(9 * DPR, lw * 0.62) * pulse, g = R * 0.32;
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  ctx.strokeStyle = '#ff6af0'; ctx.shadowColor = '#ff47e6'; ctx.shadowBlur = 12 * DPR; ctx.globalAlpha = 0.9; ctx.lineWidth = LW(1.6);
  ctx.beginPath();   // a diamond with gaps at the tips, plus four ticks pointing in
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    const ax = p[0] + dx * R, ay = p[1] + dy * R, nx = -dy, ny = dx;
    ctx.moveTo(ax - dx * g + nx * g, ay - dy * g + ny * g); ctx.lineTo(ax + nx * g * 0.15 - dx * g * 0.15, ay + ny * g * 0.15 - dy * g * 0.15);
    ctx.moveTo(ax - dx * g - nx * g, ay - dy * g - ny * g); ctx.lineTo(ax - nx * g * 0.15 - dx * g * 0.15, ay - ny * g * 0.15 - dy * g * 0.15);
    ctx.moveTo(ax + dx * g * 0.6, ay + dy * g * 0.6); ctx.lineTo(ax + dx * g * 1.5, ay + dy * g * 1.5);
  }
  ctx.stroke(); ctx.restore();
}
function superzap() {
  if (zapUses === 0) {
    zapUses = 1; zap.active = true; zap.t = 0; zap.next = 0.05; zap.flash = 0.75; Sound.play('zap');
    zapFxStart(true);
    for (const s of eshots) shardBurst(laneMid(s.lane), s.z * LL, ['#ffffff', '#ff6af0'], 5, 0.5);
    eshots = [];
    for (const m of mines) { const c = laneMid(m.lane); shardBurst(c, m.z * LL, [NEWE.layer.mine, '#ffffff'], 8, 0.8); boltTo([c[0], c[1], m.z * LL]); }
    mines = [];
  } else if (zapUses === 1) {
    zapUses = 2; Sound.play('zap2'); zap.flash = 0.25; zapFxStart(false);
    const live = enemies.filter(e => e.spawnT >= 1 && !e.dead);
    if (live.length) {
      const tgt = zap2Pick(live); const tl = tgt.type === 'fuseball' ? wrapLane(Math.round(tgt.rail)) : tgt.lane; zap2.last = { type: tgt.type, lane: tl, z: +tgt.z.toFixed(3), d: zap2Dist(tgt), threat: +zap2Threat(tgt).toFixed(1), smart: ZAP2_SMART };
      zap2.n++; const c = centerOf(tgt); boltTo([c[0], c[1], Math.max(0, tgt.z) * LL]);
      zap.kill = true; killEnemy(tgt, false); zap.kill = false;
      if (ZAP2_SMART && !zap2.told) { zap2.told = true; msg('ZAP LOCK-ON: CLOSEST THREAT DESTROYED', 1.6, 0.62, '#ff6af0', 2.6); }
    }
    zrcTry();
  } else Sound.play('nozap');
}
/* ---------- superzapper / disintegration effects ----------
   zfx: one timeline per zap (arcs race down every rail, rim + far-ring crackle, chromatic tube-ring and screen
   shockwave, white flash, bloom surge). shards: 3D line fragments from disintegrated enemies, drawn in a handful
   of batched paths. bolts: jagged lightning from the claw to each zapped enemy. All capped for phones. */
const SHARD_MAX = 420;
function zapFxStart(big) { zfx = { t: 0, big }; if (big) shake = Math.max(shake, 0.32); }
function shardBurst(c, zw, cols, n, power = 1) {
  const s = scaleAt(Math.max(0, zw)) || 1;
  for (let i = 0; i < n; i++) {
    if (shards.length >= SHARD_MAX) shards.shift();
    const a = Math.random() * TAU, sp = rand(0.25, 1.1) * power, el = rand(-1, 1);
    shards.push({ x: c[0], y: c[1], z: zw, vx: Math.cos(a) * sp * 0.6, vy: Math.sin(a) * sp * 0.6, vz: el * sp * 1.6 + 0.6 * power,
      a: Math.random() * TAU, va: rand(-14, 14), len: rand(0.018, 0.05) * (1 + power * 0.4), t: 0, dur: rand(0.5, 1.05), c: cols[i % cols.length] });
  }
}
function clawWorld() { const c = railF(player.vis + 0.5); return [c[0], c[1], player.z * LL]; }
function boltTo(p) { if (bolts.length < 24) bolts.push({ a: clawWorld(), b: p, t: 0, dur: 0.2 }); }
function updFxParts(dt) {
  if (zfx) { zfx.t += dt; if (zfx.t > 1.4) zfx = null; }
  if (shards.length) {
    const damp = Math.exp(-2.2 * dt);
    for (const s of shards) { s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.vx *= damp; s.vy *= damp; s.vz = s.vz * damp + 0.9 * dt; s.a += s.va * dt; }
    shards = shards.filter(s => s.t < s.dur);
  }
  if (bolts.length) { for (const b of bolts) b.t += dt; bolts = bolts.filter(b => b.t < b.dur); }
  for (const m of mines) if (m.bump > 0) m.bump -= dt;
  if (fuseNotch.flash > 0) fuseNotch.flash -= dt;
}

/* ============================== enemies ============================== */
function centerOf(e) {
  if (e.type === 'spark') { const p = railF(e.x); return [p[0], p[1], e.z * LL]; }
  if (e.type === 'fuseball') { const r = e.jumping ? e.rail + e.jdir * e.jt : e.rail; const p = railF(r); return [p[0], p[1], e.z * LL]; }
  const [A, B] = spanOf(e); return [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, e.z * LL];
}
function enemyColor(e) { return e.type === 'fuseball' ? '#fff' : NEWE[e.type] ? NEWE[e.type].col : pal[e.type] || '#fff'; }
/* Day 24 (2026-11-20): SHORT-CIRCUIT. Pulsar zaps were the #1 bot death cause today (15 of 48) and #2-3 on most days.
   Every cue so far (charge whine, rim charge bar, STEP ASIDE arrow, buzz) teaches only stepping away. The other answer, shooting
   the pulsar before its charge lands, gave the same 200 as any pulsar kill. Now a pulsar YOUR shot destroys while it is
   charging or zapping in YOUR lane (within the lethal depth, z < 0.8) is a SHORT-CIRCUIT: +SHORT.pts on top of the kill,
   a yellow/cyan electric burst, a crackle + falling-arc + chord ('shortout') with a pad/phone rumble, and a
   'SHORT-CIRCUIT! +300' pop. The first one in a game shows 'PULSAR SHORTED! SHOOT IT BEFORE IT ZAPS' once. The RUN REPORT
   lists PULSARS SHORTED. Superzapper and AI DROID kills do not count. Rules, timing and inputs are unchanged, so it works
   the same with keyboard, mouse, touch and gamepad. */
const SHORT = { pts: 300, maxZ: 0.8 };
let shortStats = { n: 0, tip: false, lastPop: -9, pts: 0, charging: 0, zapping: 0 };
function pulsarShorted(e, c) {
  shortStats.n++; run.shorts = (run.shorts || 0) + 1; if (pulsing) shortStats.zapping++; else shortStats.charging++;
  addScore(SHORT.pts); shortStats.pts += SHORT.pts; duelEarn(DUEL.earn.short, 'short'); zrcGain(ZRC.short, 'short');
  fx.push({ x: c[0], y: c[1], zw: c[2], t: 0, dur: 0.6, size: 0.55, rays: 14, colors: ['#fff7b0', '#7df9ff', '#ffffff'], seed: shortStats.n });
  shardBurst(c, c[2], ['#ffe81a', '#7df9ff', '#ffffff'], 16, 1.05);
  Sound.play('shortout');
  if (T - shortStats.lastPop > 0.5) { shortStats.lastPop = T; msg('SHORT-CIRCUIT!  +' + SHORT.pts, 0.9, 0.3, '#ffe81a', 2.6); Voice.say('short', 'Short circuit!', 2); }
  if (!shortStats.tip) { shortStats.tip = true; msg('PULSAR SHORTED! SHOOT IT BEFORE IT ZAPS', 2.2, 0.38, '#ffe81a', 1.6); }
}
/* Day 26 (2026-11-22): RIM SHOT. Bot eval with pulsar dodging (Nov 21): rim GRABS were the #1 way lives were lost
   (12 of 44), ahead of fuseballs 11, shots 11, zaps 7. The grab already has four telegraphs (chevrons, burning rim
   countdown, wup-wup + 'bwaah' cues, haptics), but the counter-play they teach (shoot the grabber in the short window
   after it settles in your lane) paid the same as any mid-tube kill, so nothing told the player that this window was
   the skill. Now YOUR shot killing a grabber that has settled on the rim in YOUR lane is a RIM SHOT: +RIM.pts on top
   of the kill; inside the last part of the countdown (the rim already flashing white, k >= RIM.clutchK) it is a
   CLUTCH RIM SHOT: +RIM.clutchPts. It plays a snare-style rim shot crack (+ rumble), an orange/white ring burst on the
   rim, a 'RIM SHOT! +250' / 'CLUTCH! +500' pop, the announcer says 'Clutch!' on clutch ones, the first one in a game
   shows 'RIM SHOT! HIT GRABBERS THE MOMENT THEY LAND' once, and the RUN REPORT lists RIM SHOTS. Superzapper and AI DROID
   kills do not count. Rules, timing and inputs are unchanged (keyboard, mouse, touch and gamepad all fire the same shot). */
const RIM = { pts: 250, clutchPts: 500, clutchK: 0.4 };
let rimStats = { n: 0, clutch: 0, tip: false, lastPop: -9, pts: 0 };
function isRimShot(e, byShot) {
  return byShot === true && !(zap.active || zap.kill) && player.alive && state === 'play' && GRABBERS.has(e.type)
    && e.z <= 0 && !e.flipping && !e.ph && e.lane === player.lane && e.spawnT >= 1;
}
/* Day 43 (2026-12-09): ZAP RECHARGE. The Superzapper was the one resource no skill could earn back: once both zaps were
   spent, a rim grab was simply fatal (captures were the #2 bot killer today, 14 of 50) and break-free was off the table.
   Meanwhile the skill shots the game already rewards with points (RIM SHOT, CLUTCH RIM SHOT, SHORT-CIRCUIT, FUSE CHAIN
   victims) changed nothing tactically. Now each one charges a ZAP RECHARGE meter (rim 1, clutch 2, short-circuit 1, each
   chain victim 1; full at ZRC.need). A full meter gives back the SMALL zap, once per level (ZRC.perLevel), the moment
   both zaps are spent: straight away if it is already full, or later if you bank it first ('RECHARGE READY'). The big
   tube-clearing zap is never refunded, and the meter carries over between levels and lives. So playing the rim
   aggressively buys a second break-free or an emergency kill: a risk/reward decision, not a free life. Feel: a cyan
   4-segment meter under the ZAP pips (pulses when full), a rising charge sweep + 3-note ping ('zaprecharge') with a
   pad/phone rumble, a cyan ring on the rim, 'ZAPPER RECHARGED!' + announcer, MoodSticker 'big', a one-time tip and a RUN
   REPORT line. Every input that fires (keyboard, mouse, touch FIRE, gamepad A) can earn it; the touch ZAP button glows
   when the meter is full. VORTEX.zapRecharge() reports it. */
const ZRC = { need: 4, perLevel: 1, rim: 1, clutch: 2, short: 1, chain: 1 };
let zrc = null;
function zrcReset() { zrc = { meter: 0, refills: 0, levelRefills: 0, gains: { rim: 0, clutch: 0, short: 0, chain: 0 }, tip: false, flash: 0, banked: 0, last: null }; }
zrcReset();
function zrcGain(n, why) {
  if (!zrc || !inGame()) return;
  zrc.gains[why] = (zrc.gains[why] || 0) + n;
  const was = zrc.meter; zrc.meter = Math.min(ZRC.need, zrc.meter + n);
  if (!zrc.tip && zrc.meter > 0) { zrc.tip = true; msg('SKILL SHOTS RECHARGE YOUR ZAPPER', 2.2, 0.45, '#5adfff', 1.5); }
  if (was < ZRC.need && zrc.meter >= ZRC.need && !zrcTry()) { zrc.banked++; if (zrc.levelRefills < ZRC.perLevel) msg('RECHARGE READY', 1.2, 0.45, '#5adfff', 2.4); Sound.play('pup'); }
}
function zrcTry() {
  if (!zrc || zrc.meter < ZRC.need || zapUses < 2 || zrc.levelRefills >= ZRC.perLevel) return false;
  zapUses = 1; zrc.meter = 0; zrc.refills++; zrc.levelRefills++; zrc.flash = 0.8; zrc.last = { L: level, t: +gameClock.toFixed(2) };
  run.zrc = (run.zrc || 0) + 1;
  msg('ZAPPER RECHARGED!', 1.6, 0.52, '#5adfff', 4); Sound.play('zaprecharge'); Voice.say('zaprecharge', 'Zapper recharged!', 2);
  shake = Math.max(shake, 0.12); window.MoodSticker && window.MoodSticker.event('big');
  return true;
}
function drawZrcRing() {
  if (!zrc || !(zrc.flash > 0)) return;
  const k = zrc.flash / 0.8, n = web.n;
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  ctx.globalAlpha = k; ctx.strokeStyle = k > 0.6 ? '#ffffff' : '#5adfff'; ctx.shadowColor = '#5adfff'; ctx.shadowBlur = 24 * DPR; ctx.lineWidth = LW(1.5 + 4 * k);
  const zw = (1 - k) * LL * 0.5; ctx.beginPath();
  for (let i = 0; i < n; i++) { const a = rail(i), b = rail(wrapRail(i + 1)); seg3(a[0], a[1], zw, b[0], b[1], zw); }
  ctx.stroke(); ctx.restore();
}
function rimShot(e, c) {
  const k = clamp((e.landT || 0) / Math.max(0.01, LP.grabDelay), 0, 1), clutch = k >= RIM.clutchK, pts = clutch ? RIM.clutchPts : RIM.pts;
  rimStats.n++; if (clutch) rimStats.clutch++; rimStats.pts += pts; rimStats.lastK = k; run.rims = (run.rims || 0) + 1;
  addScore(pts); zrcGain(clutch ? ZRC.clutch : ZRC.rim, clutch ? 'clutch' : 'rim');
  const a = rail(e.lane), b = rail(e.lane + 1);
  fx.push({ x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, zw: 0, t: 0, dur: clutch ? 0.7 : 0.5, size: clutch ? 0.7 : 0.5, rays: clutch ? 18 : 12, colors: clutch ? ['#ffffff', '#ff5a1a', '#fff2c0'] : ['#ff8a1a', '#ffffff', '#ffd27a'], seed: rimStats.n * 7 });
  shardBurst(c, 0, clutch ? ['#ffffff', '#ff5a1a', '#ffe81a'] : ['#ff8a1a', '#ffffff'], clutch ? 18 : 10, clutch ? 1.1 : 0.8);
  rimFlash = { lane: e.lane, t: 0, clutch };
  Sound.play(clutch ? 'rimclutch' : 'rimshot');
  if (clutch) shake = Math.max(shake, 0.18);
  if (T - rimStats.lastPop > 0.5) { rimStats.lastPop = T; msg(clutch ? 'CLUTCH RIM SHOT!  +' + pts : 'RIM SHOT!  +' + pts, 0.9, 0.3, clutch ? '#ffffff' : '#ff9a3a', 2.6); if (clutch) Voice.say('clutch', 'Clutch!', 2); }
  if (!rimStats.tip) { rimStats.tip = true; msg('RIM SHOT! HIT GRABBERS THE MOMENT THEY LAND', 2.2, 0.38, '#ff9a3a', 1.6); }
}
let rimFlash = null;
function drawRimFlash() {
  if (!rimFlash) return;
  const f = rimFlash, a = rail(f.lane), b = rail(f.lane + 1), k = 1 - f.t / 0.35;
  if (k <= 0) { rimFlash = null; return; }
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  ctx.globalAlpha = k; ctx.strokeStyle = f.clutch ? '#ffffff' : '#ffb060'; ctx.shadowColor = f.clutch ? '#ff3a00' : '#ff8a1a'; ctx.shadowBlur = 22 * DPR;
  ctx.lineWidth = LW(3 + 5 * k); ctx.beginPath(); seg3(a[0], a[1], 0, b[0], b[1], 0); ctx.stroke();
  ctx.restore();
}
/* Day 30 (2026-11-26): FUSE CHAIN. Fuseballs were again the #1 way the eval bot lost lives (20 of 52 today, 15 of 46 on
   Nov 25), and every fuseball feature so far (rim sparks, landing flare, lock-on brackets, one hop then drop) only says
   "get away". The one counter-play, shooting it in the short mid-hop window, paid 250-750 like any kill. Now a fuseball
   YOUR shot kills mid-hop in the tube DETONATES: everything within CHAIN.reach lanes (the lane it was crossing and one
   each side) and CHAIN.dz depth is destroyed too: enemies (tankers still split), and enemy shots in the blast. A
   fuseball caught in the blast detonates in turn (a cascade, at most CHAIN.maxGen deep). Each extra kill pays its usual
   points plus CHAIN.pts x its place in the chain (200, 400, 600, ... capped at x5). So the fuseball becomes a bomb to
   time: let it hop beside a pack, then hit it. Rim fuseballs stay invulnerable and are never caught in a blast (arcade
   rule), Superzapper and AI DROID kills never detonate. Visuals: a white/magenta shock ring along the rails at the
   blast depth, lightning to every victim, a flash and shards; audio: 'fuseboom' (lone pop) / 'fusechain' (blast with
   victims), haptics, 'FUSE CHAIN xN!  +P' pop, announcer 'Chain reaction!', one-time tip, RUN REPORT 'FUSE CHAINS'.
   Hook: VORTEX.fuseChain(). Same shot on keyboard, mouse, touch FIRE and gamepad. */
const CHAIN = { reach: 1.6, dz: 0.18, pts: 200, maxK: 5, maxGen: 4 };
let chainStats = { n: 0, kills: 0, best: 0, pts: 0, roots: 0, shots: 0, tip: false, hint: 0, lastPop: -9, last: null };
let chainRings = [], chainGen = 0, chainCur = null;
function railDist(a, b) { let d = b - a; if (web.closed) { const n = web.n; d = ((d % n) + n) % n; if (d > n / 2) d -= n; } return Math.abs(d); }
function chainPos(o) { return o.type === 'fuseball' ? (o.jumping ? o.rail + o.jdir * o.jt : o.rail) : o.type === 'spark' ? o.x : (o.flipping ? o.lane + 0.5 + o.dir * o.ft : o.lane + 0.5); }
function isFuseBlast(e, byShot) {
  if (e.type !== 'fuseball' || e.atRim || !(state === 'play' || state === 'dying')) return false;
  if (byShot === 'chain') return chainGen > 0 && chainGen < CHAIN.maxGen;
  return byShot === true && !(zap.active || zap.kill) && fuseOpen(e);
}
function fuseChain(e, c) {
  const root = chainGen === 0;
  if (root) { chainCur = { n: 0, pts: 0, gens: 1 }; chainStats.roots++; }
  chainGen++; chainCur.gens = Math.max(chainCur.gens, chainGen);
  const cf = chainPos(e), z = e.z;
  chainRings.push({ cf, z, t: 0, dur: 0.55, gen: chainGen });
  fx.push({ x: c[0], y: c[1], zw: c[2], t: 0, dur: 0.6, size: 0.75, rays: 16, colors: ['#ffffff', '#ff47e6', '#7df9ff'], seed: chainStats.roots * 3 + chainGen });
  shardBurst(c, c[2], ['#ffffff', '#ff47e6', '#ffe81a'], 14, 1.15);
  for (const es of eshots) if (!es.dead && Math.abs(es.z - z) <= CHAIN.dz && railDist(es.lane + 0.5, cf) <= CHAIN.reach) { es.dead = true; chainStats.shots++; }
  const victims = chainVictims(e);   // the same rule CHAIN SIGHT previews
  for (const o of victims) {
    if (o.dead) continue;
    chainCur.n++; const k = Math.min(CHAIN.maxK, chainCur.n), pts = CHAIN.pts * k;
    addScore(pts); chainCur.pts += pts; chainStats.kills++; chainStats.pts += pts; zrcGain(ZRC.chain, 'chain');
    const oc = centerOf(o); if (bolts.length < 24) bolts.push({ a: [c[0], c[1], c[2]], b: oc, t: 0, dur: 0.28 });
    killEnemy(o, 'chain');
  }
  chainGen--;
  if (!root) return;
  const n = chainCur.n;
  chainStats.last = { n, pts: chainCur.pts, gens: chainCur.gens, L: level };
  if (n > 0) {
    chainStats.n++; chainStats.best = Math.max(chainStats.best, n); run.chains = (run.chains || 0) + 1; duelEarn(Math.min(DUEL.earn.chainMax, n * DUEL.earn.chain), 'chain');
    Sound.play('fusechain'); shake = Math.max(shake, Math.min(0.34, 0.12 + 0.05 * n));
    if (T - chainStats.lastPop > 0.4) { chainStats.lastPop = T; msg('FUSE CHAIN x' + n + '!  +' + chainCur.pts, 1.2, 0.3, '#ff9af5', 2.8 + Math.min(1.2, 0.3 * n)); }
    Voice.say('chain', n >= 3 ? 'Chain reaction! Excellent!' : 'Chain reaction!', 2);
    window.MoodSticker && window.MoodSticker.event('big');
  } else Sound.play('fuseboom');
  if (!chainStats.tip) { chainStats.tip = true; msg(n > 0 ? 'FUSEBALLS BLOW UP THEIR NEIGHBOURS' : 'FUSEBALL BLAST! HIT ONE NEXT TO A CROWD', 2.4, 0.38, '#ff9af5', 1.7); }
  chainCur = null;
}
// onboarding: the first time in a game a fuseball opens for a shot close to the claw WITH something beside it, say so
function chainHint(e) {
  if (chainStats.hint || chainStats.roots || !player.alive || state !== 'play') return;
  if (Math.abs(laneDiff(fuseOpenLane(e), player.lane)) > 2) return;
  const cf = chainPos(e), nb = enemies.some(o => !o.dead && o !== e && !(o.type === 'fuseball' && o.atRim) && Math.abs(Math.max(0, o.z) - e.z) <= CHAIN.dz && railDist(chainPos(o), cf) <= CHAIN.reach);
  if (!nb) return;
  chainStats.hint = 1; msg('SHOOT THE FUSEBALL: IT BLOWS UP ITS NEIGHBOURS', 2.4, 0.38, '#ff9af5', 1.7);
}
function drawChainRings() {
  if (!chainRings.length) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const r of chainRings) {
    const k = r.t / r.dur, grow = Math.min(1, r.t / 0.12), fade = 1 - k, reach = CHAIN.reach * grow, zw = r.z * LL, N = 14;
    for (const [col, glow, w] of [['#ff47e6', '#ff47e6', 7], ['#ffffff', '#7df9ff', 2.5]]) {
      ctx.globalAlpha = fade * (col === '#ffffff' ? 1 : 0.55); ctx.strokeStyle = col; ctx.shadowColor = glow; ctx.shadowBlur = 18 * DPR * fade;
      ctx.lineWidth = LW(w * (0.6 + fade)); ctx.beginPath();
      let first = true;
      for (let i = 0; i <= N; i++) {
        const f = r.cf - reach + 2 * reach * i / N; if (!web.closed && (f < 0 || f > web.n)) continue;
        const q = railF(web.closed ? ((f % web.n) + web.n) % web.n : f), jit = (i % 2 ? 1 : -1) * 0.012 * fade * Math.sin(T * 60 + i + r.gen);
        const p = proj(q[0] * (1 + jit), q[1] * (1 + jit), zw); if (!p) { first = true; continue; }
        if (first) { ctx.moveTo(p[0], p[1]); first = false; } else ctx.lineTo(p[0], p[1]);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}
/* Day 31 (2026-11-27): CHAIN SIGHT. FUSE CHAIN (Day 30) made a fuseball in the tube a bomb, but the only sign of it was
   a one-time text hint, and the shootable mid-hop window is ~0.26 s, too short to notice a crowd and line up. Now any
   fuseball in the tube with enemies inside its blast (same reach/depth rule as fuseChain) shows its BOMB SIGHT: a dashed
   magenta arc along the rails at its depth, covering CHAIN.reach each side, and a small magenta diamond on every enemy
   that would go up with it. While it can be shot (mid-hop) the arc goes solid and bright and 'xN' is drawn beside it, so
   the player can read the board early, slide under it and fire when it hops. Pure drawing: no rule, timing or score
   change, and the same for keyboard, mouse, touch and gamepad. Hook: VORTEX.chainSight(). */
const chainSight = { frames: 0, open: 0, best: 0, now: [] };
let renderN = 0;   // real rendered frames (tests wait on it instead of wall-clock sleeps)
function chainVictims(e) {
  const cf = chainPos(e), z = e.z;
  return enemies.filter(o => !o.dead && o !== e && o.spawnT >= 0.5 && !(o.type === 'fuseball' && o.atRim) && !(o.type === 'phaser' && o.ph)
    && Math.abs(Math.max(0, o.z) - z) <= CHAIN.dz && railDist(chainPos(o), cf) <= CHAIN.reach);
}
function drawChainSight() {
  chainSight.now = [];
  if (state !== 'play' || !player.alive) return;
  let any = false;
  for (const e of enemies) {
    if (e.dead || e.type !== 'fuseball' || e.atRim || e.z < 0.04 || e.spawnT < 1) continue;
    const vs = chainVictims(e); if (!vs.length) continue;
    const open = fuseOpen(e); chainSight.now.push({ id: e.id, n: vs.length, open, victims: vs.map(o => o.id) });
    chainSight.best = Math.max(chainSight.best, vs.length);
    if (!any) { any = true; chainSight.frames++; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; }
    if (open) chainSight.open++;
    const cf = chainPos(e), zw = e.z * LL, N = 12, pulse = 0.5 + 0.5 * Math.sin(T * 14);
    ctx.setLineDash(open ? [] : [LW(5), LW(5)]); ctx.lineDashOffset = -T * 40 * DPR;
    ctx.strokeStyle = open ? '#ffffff' : '#ff47e6'; ctx.shadowColor = '#ff47e6'; ctx.shadowBlur = (open ? 16 : 8) * DPR;
    ctx.globalAlpha = open ? 0.9 : 0.32 + 0.18 * pulse; ctx.lineWidth = LW(open ? 2.4 : 1.4); ctx.beginPath();
    let first = true;
    for (let i = 0; i <= N; i++) {
      const f = cf - CHAIN.reach + 2 * CHAIN.reach * i / N; if (!web.closed && (f < 0 || f > web.n)) { first = true; continue; }
      const q = railF(web.closed ? ((f % web.n) + web.n) % web.n : f), pp = proj(q[0], q[1], zw); if (!pp) { first = true; continue; }
      if (first) { ctx.moveTo(pp[0], pp[1]); first = false; } else ctx.lineTo(pp[0], pp[1]);
    }
    ctx.stroke(); ctx.setLineDash([]);
    ctx.globalAlpha = open ? 1 : 0.55 + 0.25 * pulse; ctx.strokeStyle = open ? '#ffffff' : '#ff9af5'; ctx.lineWidth = LW(open ? 1.8 : 1.2);
    for (const o of vs) {
      const c = centerOf(o), pp = proj(c[0], c[1], Math.max(0.05, c[2])); if (!pp) continue;
      const r = Math.max(4 * DPR, laneWidthPx(wrapLane(Math.floor(chainPos(o))), Math.max(0.05, c[2])) * (open ? 0.34 : 0.28));
      ctx.beginPath(); ctx.moveTo(pp[0], pp[1] - r); ctx.lineTo(pp[0] + r, pp[1]); ctx.lineTo(pp[0], pp[1] + r); ctx.lineTo(pp[0] - r, pp[1]); ctx.closePath(); ctx.stroke();
    }
    if (open) {
      const c = centerOf(e), pp = proj(c[0], c[1], c[2]);
      if (pp) { ctx.shadowBlur = 10 * DPR; ctx.fillStyle = '#ff9af5'; ctx.font = 'bold ' + Math.round(Math.max(11 * DPR, U * 1.9)) + 'px monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText('x' + vs.length, pp[0] + laneWidthPx(wrapLane(Math.floor(e.rail)), c[2]) * 0.55, pp[1]); }
    }
  }
  if (any) ctx.restore();
}
function killEnemy(e, byShot) {
  if (e.dead) return;
  const blast = isFuseBlast(e, byShot);
  e.dead = true; run.kills++; if (e.clashed) flipClashStats.survived++;
  const c = centerOf(e);
  const shorted = e.type === 'pulsar' && byShot === true && !(zap.active || zap.kill) && player.alive && state === 'play'
    && !e.flipping && e.lane === player.lane && e.z < SHORT.maxZ && pulseAmt > 0;
  const rimHit = isRimShot(e, byShot);
  let pts = 0;
  switch (e.type) {
    case 'flipper': pts = 150; break;
    case 'tanker': pts = 100; break;
    case 'spiker': pts = 50; break;
    case 'pulsar': pts = 200; break;
    case 'fuseball': pts = e.z > 0.66 ? 250 : e.z > 0.33 ? 500 : 750; fuseLock.kills++; break;
    default: if (NEWE[e.type]) pts = NEWE[e.type].pts;
  }
  addScore(pts);
  const zapped = zap.active || zap.kill;
  fx.push({ x: c[0], y: c[1], zw: c[2], t: 0, dur: 0.55, size: 0.42, rays: 12, colors: ['#fff', enemyColor(e), '#ffe81a'], seed: Math.random() * 6 });
  // disintegration: line shards in the enemy's colour (a big cloud for zapped enemies, a few for normal kills)
  shardBurst(c, c[2], [enemyColor(e), '#ffffff', zapped ? '#7df9ff' : enemyColor(e)], zapped ? 22 : 7, zapped ? 1.25 : 0.7);
  if (zapped) boltTo(c);
  if (byShot && !zapped) maybeDropPup(e, c);
  if (shorted) pulsarShorted(e, c);
  if (rimHit) rimShot(e, c);
  if (e.type === 'warden') wardenOverload(e, c, byShot);
  if (blast) fuseChain(e, c);
  if (e.pack) packKill(e, zapped);
  if (e.pincer) pincerKill(e, byShot, c);
  if (e.spiral) spiralKill(e, byShot, c);
  if (e.type === 'tanker' && byShot) { splitTanker(e); Sound.play('tanker'); } else Sound.play(zapped ? 'zkill' : 'hit');
}
/* 2026-12-29: WARDEN OVERLOAD. Breaking a warden's shield by force and waiting for its vent used to give the same kill.
   Now your own shot into a venting warden overloads it: +300, your barrel cools
   completely, and its pulse clears every enemy shot in its lane and the two neighbouring lanes. Killing it outside the vent,
   hitting it mid-flip, droid kills and Superzappers give the normal kill. ?wardenoverload=0 turns it off. */
const WARDEN_OVERLOAD_ON = params.get('wardenoverload') !== '0';
let wardenTold = false;
function wardenOverload(e, c, byShot) {
  if (!WARDEN_OVERLOAD_ON || byShot !== true || zap.active || zap.kill || state !== 'play' || !player.alive) return;
  if (!(e.vent > 0) || e.flipping || e.z <= 0) return;
  addScore(300); run.overloads = (run.overloads || 0) + 1;
  player.heat = 0; player.overheat = false; player.fireCd = Math.min(player.fireCd, 0);
  for (const es of eshots) {
    if (es.dead || Math.abs(laneDiff(es.lane, e.lane)) > 1) continue;
    es.dead = true;
    const m = laneMid(es.lane);
    if (bolts.length < 24) bolts.push({ a: [c[0], c[1], c[2]], b: [m[0], m[1], es.z * LL], t: 0, dur: 0.35 });
    shardBurst(m, es.z * LL, [NEWE.warden.shield, '#ffffff'], 8, 0.7);
  }
  fx.push({ x: c[0], y: c[1], zw: c[2], t: 0, dur: 0.7, size: 1.0, rays: 24, colors: ['#ffffff', NEWE.warden.shield, '#9fb4ff'], seed: 3, big: true });
  shardBurst(c, c[2], [NEWE.warden.shield, '#ffffff', '#9fb4ff'], 20, 1.2);
  Sound.playAt('parry', threatPan(e.lane + 0.5));
  msg('WARDEN OVERLOAD +300', 1.6, 0.4, NEWE.warden.shield, 3.2);
  if (!wardenTold) { wardenTold = true; msg('BARREL COOLED · NEARBY ENEMY SHOTS CLEARED', 2.6, 0.46, '#ffffff', 1.5); }
}
function startFlip(e, dir, dur) {
  let t = e.lane + dir;
  if (!web.closed && (t < 0 || t >= web.n)) { dir = -dir; t = e.lane + dir; if (t < 0 || t >= web.n) return false; }
  e.flipping = true; e.dir = dir; e.ft = 0; e.flipDur = dur; e.flipAtClaw = player.alive && wrapLane(t) === player.lane; e.clashed = false; return true;
}
function splitTanker(e) {
  const z = Math.max(0, e.z), c = e.cargo || 'flipper';
  if (c === 'fuseball') {
    for (const r of [e.lane, e.lane + 1]) { const f = makeEnemy('fuseball', wrapRail(r), z); f.spawnT = 1; f.mdir = z <= 0 ? 1 : -1; if (z <= 0) f.z = 0.01; enemies.push(f); }
  } else {
    for (const d of [-1, 1]) { const ch = makeEnemy(c, e.lane, z); ch.spawnT = 1; ch.pause = LP.rimPause; startFlip(ch, d, LP.flipDur * 0.85); enemies.push(ch); }
  }
}
// Day 10 eval: enemy shots were still the #1 killer, and they appeared with no warning. Now a shooter "charges" for
// ESHOT_CHARGE s first (a growing white/magenta muzzle glow on the enemy) and only then releases the shot. A flip
// during the charge cancels it. Same fire rate and shot speed, so the challenge stays; the shot is just readable.
const ESHOT_CHARGE = 0.3;
let eshotCharges = 0;   // test hook: number of charge-ups started
function maybeFire(e, dt) {
  if (e.charge > 0) {
    if (e.flipping || e.dead) { e.charge = 0; return; }
    e.charge -= dt;
    if (e.charge <= 0) { e.charge = 0; if (eshots.length < LP.maxEShots + 1) { eshots.push({ lane: e.lane, z: e.z, pz: e.z, spin: Math.random() * 6 }); Sound.play('eshot'); } }
    return;
  }
  if (e.z > 0.12 && e.z < 0.92 && !e.flipping && eshots.length < LP.maxEShots && Math.random() < LP.fireRate * dt) {
    e.charge = ESHOT_CHARGE; eshotCharges++;
  }
}
function drawShotCharge() {
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const e of enemies) {
    if (!(e.charge > 0) || e.dead) continue;
    if (e.z <= 0.02) { e.charge = 0; continue; }
    const m = laneMid(e.lane), p = proj(m[0], m[1], e.z * LL); if (!p) continue;
    const k = 1 - e.charge / ESHOT_CHARGE, R = Math.max(3, laneWidthPx(e.lane, e.z * LL) * (0.12 + 0.22 * k));
    const mine = e.lane === player.lane;
    ctx.globalAlpha = 0.35 + 0.6 * k;
    ctx.shadowColor = mine ? '#ff3030' : '#ff6af0'; ctx.shadowBlur = 12 * DPR * k;
    ctx.strokeStyle = mine ? '#ffd0d0' : '#ffffff'; ctx.lineWidth = LW(1 + 1.5 * k);
    ctx.beginPath(); ctx.arc(p[0], p[1], R, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#ff6af0'; ctx.beginPath(); ctx.arc(p[0], p[1], R * 0.35 * k + 1, 0, TAU); ctx.fill();
  }
  ctx.restore();
}
const grabStats = { flip: 0, settle: 0 };
function rimGrab(e, how) { if (how && e.type !== 'pulsar') grabStats[how]++; if (e.type === 'pulsar') zapKill.rim++; if (e.type === 'pulsar') killPlayer('zap', null, e); else killPlayer('capture', e); }
function updFlipper(e, dt) {
  const pl = player.lane;
  if (e.flipping) {
    e.ft += dt / e.flipDur;
    // a rim flipper flipping into the claw's lane pivots on the shared rail; if the claw sits on that edge
    // (sub-position facing the incoming flipper) it is grabbed as soon as the flipper swings past vertical
    if (e.z <= 0 && player.alive && state === 'play' && e.ft >= 0.5 && wrapLane(e.lane + e.dir) === pl && player.sub === -e.dir) {
      if (e.flipAtClaw || !FLIP_CLASH_ON) { rimGrab(e, 'flip'); return; }
      if (!e.clashed) flipClash(e);   // the claw moved into the landing lane mid-flip: no blind grab, a rim duel instead
    }
    if (e.z > 0) e.z = Math.max(0, e.z - (e.type === 'pulsar' ? LP.pulsarSpeed : LP.flipSpeed) * e.spMul * dt * 0.35);
    if (e.ft >= 1) { e.flipping = false; e.lane = wrapLane(e.lane + e.dir); e.ft = 0; e.landT = 0; e.flipEndT = pulseT; if (e.z <= 0) e.pause = LP.rimPause; if (e.z <= 0) Sound.play('flip'); }
    return;
  }
  if (e.z > 0) {
    e.z -= (e.type === 'pulsar' ? LP.pulsarSpeed : LP.flipSpeed) * e.spMul * dt;
    if (e.z <= 0) { e.z = 0; e.pause = LP.rimPause * 0.6; e.landT = 0; }
    else {
      if (Math.random() < LP.flipRate * dt && e.z < 0.97) {
        const toward = sgn(laneDiff(e.lane, pl));
        const d = Math.random() < LP.chaseBias && toward ? toward : (Math.random() < 0.5 ? -1 : 1);
        startFlip(e, d, LP.flipDur);
      }
      maybeFire(e, dt);
    }
    return;
  }
  // on the rim (v3): hunt the claw along the rim, shortest way round on closed webs, never parking.
  if (!player.alive) return;
  if (e.lane === pl) {
    // settled in the claw's lane: short grab delay = the only window in which it can be shot
    e.landT += dt;
    if (e.landT >= LP.grabDelay) rimGrab(e, 'settle');
    return;
  }
  e.landT = 0;
  // PIVOT TELL (2026-12-03): time spent sitting in the lane next to the claw (resets when it or the claw moves away)
  if (Math.abs(laneDiff(e.lane, pl)) === 1) e.adjT = (e.adjT || 0) + dt; else e.adjT = 0;
  e.pause -= dt;
  if (e.pause <= 0) {
    let d = sgn(laneDiff(e.lane, pl));
    // armed rim mines wall off lanes for enemies too: go the other way round (closed webs) or wait
    if (d && mines.length && mineAt(wrapLane(e.lane + d))) d = web.closed && !mineAt(wrapLane(e.lane - d)) ? -d : 0;
    const into = d && wrapLane(e.lane + d) === pl;
    if (into && e.adjT < RIM_TELL.wind) { if (!e.told) { e.told = true; RIM_TELL.waits++; } e.pause = 0; return; }   // winding up on the pivot rail
    if (d) { startFlip(e, d, into ? Math.max(LP.rimFlipDur, RIM_TELL.flip) : LP.rimFlipDur); e.pause = LP.rimPause; e.adjT = 0; e.told = false; if (into) RIM_TELL.flips++; } else e.pause = LP.rimPause;
  }
}
/* PIVOT TELL (2026-12-03). Dec 3 bot eval: rim grabs were the #1 death (21 of 50), and 52 of 59 grabs were FLIP grabs:
   a rim flipper next to the claw flips over the shared rail and grabs half-way through the flip. From L10 up the rim
   pause (~0.08 s) plus half a 0.09 s flip left ~0.12 s from the adjacency warning to the grab: under human reaction time,
   so the Day 7/11 telegraphs could be seen but not answered (the settle grab already had a 0.18 s floor; this path did not).
   Now a rim grabber must sit next to the claw for RIM_TELL.wind s before it may flip INTO the claw's lane, and that one
   flip takes at least RIM_TELL.flip s. During the wind-up the pivot rail it will swing over charges up orange -> white.
   Answers: slide off the facing edge (it lands in your lane and the 0.18 s settle window lets you rim-shoot it), step
   away, JUMP, or ZAP. Flips that are not into the claw's lane, climb speed, grab delay and scoring are unchanged. */
const RIM_TELL = { wind: 0.24, flip: 0.16, waits: 0, flips: 0 };
/* FLIP CLASH (2026-12-12). Today's bot (12 games from L1, reacting to the PIVOT TELL: it centres and holds while a flipper
   winds up next to it): rim flip-grabs were still the #1 killer (43 of 112 deaths), and 42 of 43 happened while the claw
   was MOVING with NO pivot tell on screen. They were flips that started toward an empty lane (a rim hunter flipping
   toward a claw 2+ lanes away), and the claw then slid into that landing lane on the facing edge mid-flip, so it was
   grabbed in 0.05-0.11 s with no tell at all: the PIVOT TELL only covers flips that START into the claw's lane.
   Now a flip-grab needs the flip to have started into the claw's lane (those always had the wind-up tell). If the claw
   moves into the landing lane mid-flip, the two clash on the rail: a metallic clank (panned, 'flipbump' rumble), the
   flipper lands in the claw's lane and the normal settle window (LP.grabDelay) applies, so a RIM SHOT kills it, or you
   step away. Flips into the claw's lane, settle grabs and everything else are unchanged. ?clash=0 restores the old rule. */
const FLIP_CLASH_ON = params.get('clash') !== '0';
const flipClashStats = { clashes: 0, survived: 0 };
function flipClash(e) {
  e.clashed = true; flipClashStats.clashes++;
  Sound.playAt('flipbump', threatPan(e.lane + 0.5)); shake = Math.max(shake, 0.12);
}
/* PHASER: climbs like a flipper but blinks 2-3 lanes sideways (biased toward the claw). It vanishes (invulnerable),
   a flickering ghost marks the destination lane, then it re-forms there. On the rim it blinks next to a distant claw. */
function startPhase(e, t, gone) { e.ph = 'out'; e.phT = 0; e.tgt = t; e.goneDur = gone; e.flipping = false; Sound.play('phaseout'); }
function updPhaser(e, dt) {
  if (e.ph) {
    e.phT += dt;
    if (e.z > 0) e.z = Math.max(0, e.z - LP.flipSpeed * 0.75 * e.spMul * dt);
    if (e.ph === 'out' && e.phT >= 0.16) { e.ph = 'gone'; e.phT = 0; }
    else if (e.ph === 'gone' && e.phT >= e.goneDur) { e.ph = 'in'; e.phT = 0; e.lane = e.tgt; Sound.play('phasein'); }
    else if (e.ph === 'in' && e.phT >= 0.14) { e.ph = null; e.phT = 0; e.cd = rand(0.9, 1.8); e.landT = 0; if (e.z <= 0) e.pause = LP.rimPause * 1.5; }
    return;
  }
  e.cd -= dt;
  const pl = player.lane;
  if (e.cd <= 0 && !e.flipping && player.alive) {
    if (e.z > 0.08) {
      const toward = sgn(laneDiff(e.lane, pl)) || (Math.random() < 0.5 ? -1 : 1);
      let t = e.lane + (Math.random() < LP.chaseBias ? toward : -toward) * randi(2, 3);
      if (!web.closed) t = clamp(t, 0, web.n - 1);
      t = wrapLane(t);
      if (t !== e.lane) { startPhase(e, t, LP.phaseGone); return; }
      e.cd = 0.4;
    } else if (e.z <= 0 && Math.abs(laneDiff(e.lane, pl)) >= 3) {
      const side = -sgn(laneDiff(e.lane, pl)); let t = pl + side;
      if (!web.closed && (t < 0 || t >= web.n)) t = pl - side;
      t = wrapLane(t);
      if (!mineAt(t) && t !== pl) { startPhase(e, t, LP.phaseGone + 0.12); return; }
      e.cd = 0.4;
    }
  }
  updFlipper(e, dt);
}
/* WARDEN: slow climber carrying a 3-hit shield facing the rim. Shots in its lane hit the shield (ping) - and the shield
   also covers enemies behind it in that lane. Openings: mid-flip (the shield swings aside) and each time it vents to
   fire (the shield drops for half a second first). Breaking the shield takes 3 hits. On the rim the shield is spent. */
function updWarden(e, dt) {
  if (e.hitT > 0) e.hitT -= dt;
  if (e.z <= 0) { e.shield = 0; e.vent = 0; updFlipper(e, dt); return; }
  if (e.flipping) { e.ft += dt / e.flipDur; if (e.ft >= 1) { e.flipping = false; e.lane = wrapLane(e.lane + e.dir); e.ft = 0; } return; }
  e.z -= LP.tankerSpeed * 1.05 * e.spMul * dt;
  if (e.z <= 0) { e.z = 0; e.pause = LP.rimPause; e.landT = 0; e.shield = 0; Sound.play('flip'); return; }
  if (e.vent > 0) {
    e.vent -= dt;
    if (e.vent <= 0) { if (eshots.length < LP.maxEShots + 1) { eshots.push({ lane: e.lane, z: e.z, pz: e.z, spin: 0 }); Sound.play('eshot'); } e.ventCd = rand(2.0, 3.4); }
    return;
  }
  e.ventCd -= dt;
  if (e.ventCd <= 0 && e.z > 0.15 && e.z < 0.92) { e.vent = 0.55; Sound.play('wvent'); return; }
  if (Math.random() < 0.34 * dt && e.z < 0.96) {
    const toward = sgn(laneDiff(e.lane, player.lane));
    startFlip(e, toward && Math.random() < 0.6 ? toward : (Math.random() < 0.5 ? -1 : 1), LP.flipDur * 1.8);
  }
}
const shieldUp = e => e.type === 'warden' && e.shield > 0 && e.z > 0 && !e.flipping && !(e.vent > 0);
/* SPARK: fast homing star. Steers sideways toward the claw with limited acceleration (momentum), stops steering in the
   last stretch, and detonates when it reaches the rim: deadly in its own lane, and it blows up rim enemies and mines in
   its lane and both neighbours - lure it onto them for a chain bonus. */
function updSpark(e, dt) {
  if (e.z > 0.14 && player.alive) {
    const d = rimDiff(e.x, player.pos), want = clamp(d * 3.2, -LP.sparkLat, LP.sparkLat);
    e.vx += clamp(want - e.vx, -LP.sparkAcc * dt, LP.sparkAcc * dt);
  } else e.vx *= Math.exp(-1.5 * dt);
  e.x += e.vx * dt;
  if (web.closed) e.x = ((e.x % web.n) + web.n) % web.n;
  else if (e.x < 0.5 || e.x > web.n - 0.5) { e.x = clamp(e.x, 0.5, web.n - 0.5); e.vx = 0; }
  e.lane = laneOfPos(e.x);
  e.z -= LP.sparkSpeed * e.spMul * dt;
  if (!e.warned && e.z < 0.3) { e.warned = true; Sound.play('sparkwarn'); }
  if (e.z <= 0) sparkBlast(e);
}
function sparkBlast(e) {
  e.dead = true; e.z = 0;
  const c = centerOf(e);
  fx.push({ x: c[0], y: c[1], zw: 0, t: 0, dur: 0.8, size: 0.75, rays: 22, colors: ['#ffffff', NEWE.spark.core, NEWE.spark.col], seed: Math.random() * 6, big: true });
  shardBurst(c, 0, ['#ffffff', NEWE.spark.core], 16, 1.1);
  Sound.play('sparkboom'); shake = Math.max(shake, 0.25);
  let chain = 0;
  for (const o of enemies) if (!o.dead && o !== e && o.spawnT >= 1 && (o.type === 'fuseball' ? o.z <= 0.12 && Math.abs(laneDiff(wrapLane(o.rail), e.lane)) <= 1 : o.z <= 0.1 && Math.abs(laneDiff(o.lane, e.lane)) <= 1)) { killEnemy(o, false); chain++; }
  for (const m of mines) if (m.armed && Math.abs(laneDiff(m.lane, e.lane)) <= 1) { m.dead = true; chain++; shardBurst(laneMid(m.lane), 0, [NEWE.layer.mine, '#fff'], 8, 0.8); }
  if (chain) { addScore(250 * chain); msg('CHAIN ' + chain + '  +' + 250 * chain, 1.4, 0.64, NEWE.spark.core, 2.6); Sound.play('chain'); }
  if (player.alive && state === 'play' && player.lane === e.lane) killPlayer('spark', null, e);
}
/* MINE LAYER: dives to mid-tube, then crawls sideways from lane to lane dropping mines, then climbs and hunts like a
   flipper. Mines drift up their lane (one shot kills them). A mine that reaches the rim in the claw's lane explodes;
   elsewhere it ARMS: for a few seconds the lane is walled off - neither the claw nor rim enemies can enter it. */
function updLayer(e, dt) {
  if (e.mode === 'climb') { updFlipper(e, dt); return; }
  if (e.flipping) { e.ft += dt / e.flipDur; if (e.ft >= 1) { e.flipping = false; e.lane = wrapLane(e.lane + e.dir); e.ft = 0; } return; }
  if (e.mode === 'dive') { e.z -= LP.flipSpeed * 1.2 * dt; if (e.z <= e.cruiseZ) { e.z = e.cruiseZ; e.mode = 'crawl'; } return; }
  e.crawlT -= dt; e.dropCd -= dt; e.pause -= dt;
  if (e.dropCd <= 0) {
    if (mines.filter(m => !m.armed).length < 4) { mines.push({ lane: e.lane, z: e.z - 0.02, armed: false, t: 0, life: 0, bump: 0 }); Sound.play('drop'); }
    e.dropCd = rand(1.7, 2.5);
  }
  if (e.crawlT <= 0) { e.mode = 'climb'; return; }
  if (e.pause <= 0) { if (startFlip(e, e.cdir, 0.3)) e.cdir = e.dir; e.pause = 0.38; }
}
function updMines(dt) {
  for (const m of mines) {
    if (m.dead) continue;
    m.t += dt;
    if (!m.armed) {
      m.z -= LP.mineSpeed * dt;
      if (m.z <= 0) {
        m.z = 0;
        if (player.alive && state === 'play' && m.lane === player.lane) {
          m.dead = true; const c = laneMid(m.lane);
          fx.push({ x: c[0], y: c[1], zw: 0, t: 0, dur: 0.6, size: 0.5, rays: 14, colors: [NEWE.layer.mine, '#fff'], seed: 1 });
          Sound.play('mineboom'); killPlayer('mine', null, { lane: m.lane, z: 0 }); return;
        }
        m.armed = true; m.life = LP.mineLife; Sound.play('arm');
        const armed = mines.filter(x => x.armed && !x.dead);
        if (armed.length > 3) armed[0].dead = true;          // at most 3 walls: the rim can never be sealed for long
      }
    } else {
      m.life -= dt;
      if (m.life <= 0) { m.dead = true; shardBurst(laneMid(m.lane), 0, [NEWE.layer.mine], 5, 0.4); Sound.play('fizz'); }
    }
  }
  mines = mines.filter(m => !m.dead);
}
function updTanker(e, dt) {
  e.z -= LP.tankerSpeed * e.spMul * dt; maybeFire(e, dt);
  if (e.z <= 0) { e.z = 0; e.dead = true; splitTanker(e); Sound.play('flip'); }
}
function updSpiker(e, dt) {
  if (e.mdir < 0) {
    e.z -= LP.spikerSpeed * dt;
    spikes[e.lane] = Math.max(spikes[e.lane], 1 - e.z); if (spikes[e.lane] > 0.02) tube.laid = true;
    if (e.z <= e.turnZ) e.mdir = 1;
  } else {
    e.z += LP.spikerSpeed * dt;
    if (e.z >= 1) {
      e.z = 1; e.runs++;
      if (e.runs >= 2) { e.type = 'flipper'; e.spMul = 1; e.mdir = -1; }
      else { e.lane = randi(0, web.n - 1); e.mdir = -1; e.turnZ = rand(LP.spikerTurnMin, 0.72); }
    }
  }
}
/* FUSEBALL HOP TELL (2026-12-08). Dec 7 same-seed bot: fuseballs were still the #1 killer (27 of 53), and 13 were rim
   CHASES; 7 of those were 'hopon': a rim fuseball one rail away hopped straight onto the claw's edge after only the
   short rim pause (0.12 s at L23+), so the hop itself was the first and only tell. Now a rim hop that would LAND ON one
   of the claw's rails first coils for FUSE_HOP_TELL.wind s: a cyan arc charges (cyan -> white-hot) from the fuseball to
   a pulsing landing ring on the target rail, with a rising 'boing' panned to its side. Step one lane away and the coil
   resets (it re-coils if you come back). Hops elsewhere, the one-hop-then-drop rule, the end-of-round hunt (it still
   coils before each hop onto you) and the landing kill itself are unchanged. VORTEX.fuseHopTell() reports the counts. */
const FUSE_HOP_TELL = { wind: 0.26, waits: 0, hops: 0, frames: 0 };
function fuseHopTarget(e, d) { let t = e.rail + d; if (!web.closed && (t < 0 || t > web.n)) t = e.rail - d; return wrapRail(t); }
function drawFuseHopTell() {
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  for (const e of enemies) {
    if (e.dead || e.type !== 'fuseball' || !e.atRim || e.jumping || !(e.hopWind > 0) || e.hopTo < 0) continue;
    FUSE_HOP_TELL.frames++;
    const k = clamp(e.hopWind / FUSE_HOP_TELL.wind, 0, 1), a = rail(e.rail), b = rail(e.hopTo), pls = 0.6 + 0.4 * Math.sin(T * (30 + 30 * k));
    ctx.globalAlpha = 0.5 + 0.5 * k * pls; ctx.strokeStyle = k > 0.7 ? '#ffffff' : (k > 0.35 ? '#c8fbff' : '#5adfff');
    ctx.shadowColor = '#5adfff'; ctx.shadowBlur = (10 + 18 * k) * DPR; ctx.lineWidth = LW(1.6 + 2.4 * k);
    ctx.beginPath(); let px = a[0], py = a[1], pz = 0;
    for (let i = 1; i <= 12; i++) { const u = i / 12 * (0.35 + 0.65 * k), x = lerp(a[0], b[0], u), y = lerp(a[1], b[1], u), z = LL * 0.12 * Math.sin(Math.PI * u); seg3(px, py, pz, x, y, z); px = x; py = y; pz = z; }
    ctx.stroke();
    const c = proj(b[0], b[1], 0), sc = scaleAt(0);
    if (c && sc) { const r = Math.max(4 * DPR, sc * 0.05 * (1.5 - 0.7 * k)); ctx.lineWidth = LW(1.4 + 1.6 * k); ctx.beginPath(); ctx.arc(c[0], c[1], r, 0, Math.PI * 2); ctx.stroke(); }
  }
  ctx.restore();
}
function startJump(e, d) {
  let t = e.rail + d;
  if (!web.closed && (t < 0 || t > web.n)) { d = -d; t = e.rail + d; }
  e.jumping = true; e.jdir = d; e.jt = 0; e.jumpDur = e.atRim ? 0.42 : 0.32;
}
/* FUSEBALL LOCK-ON (2026-11-13). Bot eval today: fuseballs were again the #1 killer (10 of ~17 deaths), and the only way
   to kill one before it reaches the rim is to shoot it MID-JUMP between rails, a window players could not see (the tip
   text said "shoot them mid-jump", nothing on screen did). Now, while a fuseball in the tube is crossing a lane and can be
   hit, cyan lock-on brackets snap around it and its lane floor glows; if that lane is the claw's or next to it, a short
   rising "lock" blip plays once per jump. The window is also a bit wider (10-90% of the hop instead of 15-85%).
   Rim fuseballs stay invulnerable (arcade rule); nothing else changes. */
const FUSE_OPEN = [0.1, 0.9];
/* Day 27 (2026-11-23): ONE HOP, THEN DROP (arcade fuseball rule). The Nov 23 bot run from level 1 lost 14 of 44 lives to
   fuseballs (#1 again, ahead of shots 10 and zaps 8), 6 of them to rim CHASES: a rim fuseball here hopped rail to rail
   after the claw for 3-5 s at any point of a level. In the 1981 coin-op, fuseballs "only cross one space at a time before
   dropping back down (until the end of the round when they start chasing you)" (Eric Clayberg's Tempest tips, vectorlist
   2000). Now a rim fuseball makes FUSE_HOP.hops hop(s) along the rim, lingers FUSE_HOP.linger s, then drops back into the
   tube and sinks to depth FUSE_HOP.retreat before it may turn and climb again (shootable mid-jump on the way). Once the round's pool is empty and only fuseballs are left (fuseHunt()),
   they hunt as before, with a one-time 'LAST FUSEBALLS HUNT YOU! KEEP MOVING' callout. Landing, rim-contact and mid-hop
   kills are unchanged. */
const FUSE_HOP = { hops: 1, linger: 0.3, retreat: [0.35, 0.6], drops: 0, hunts: 0, toldL: 0 };
function fuseHunt() { return !pool.length && enemies.every(o => o.dead || o.type === 'fuseball'); }
/* Day 51 (2026-12-17): BURNING FUSE (the end-of-round hunt gets a clock). Bot eval today (6 games from L1, pulsar dodge,
   break-free, spike guide, chain aim): the hunt (pool empty, only fuseballs left, rim fuseballs invulnerable and chasing)
   was 5% of play time but 13 of 52 lives lost, a death rate about 6x the rest of the level, and some hunts dragged on for
   10-30 s with nothing on the rim you could shoot. Now, once the hunt starts, the rim itself becomes a lit fuse: a spark
   burns around the rim over HUNT_FUSE.sec (7) s, the last 3 s tick, and when it reaches the end every fuseball left
   FIZZLES out (no points) and the warp starts. So the hunt is a choice with a clock: catch them mid-hop for 250-750 (and
   FUSE CHAIN) or just outlast the fuse. The clock only runs while the claw is alive. ?huntfuse=0 = the old endless hunt. */
const HUNT_FUSE = { sec: 7, on: params.get('huntfuse') !== '0' };
const huntFuse = { t: 0, L: -1, burns: 0, fizzled: 0, frames: 0, ticks: 0, labelFrames: 0, label: '' };
function huntFuseLive() { return HUNT_FUSE.on && state === 'play' && huntFuse.L === level && enemies.some(e => !e.dead) && fuseHunt(); }
function huntFuseUpdate(dt) {
  if (!HUNT_FUSE.on || !player.alive || zap.active || !enemies.some(e => !e.dead) || !fuseHunt()) return;
  if (huntFuse.L !== level) { huntFuse.L = level; huntFuse.t = 0; }
  const prev = HUNT_FUSE.sec - huntFuse.t; huntFuse.t += dt;
  const left = HUNT_FUSE.sec - huntFuse.t;
  if (left > 0) { if (Math.ceil(left) < Math.ceil(prev) && Math.ceil(left) <= 3) { huntFuse.ticks++; Sound.play('fusetick'); } return; }
  fizzleFuses();
}
function fizzleFuses() {
  let n = 0;
  for (const e of enemies) {
    if (e.dead || e.type !== 'fuseball') continue;
    e.dead = true; n++;
    const c = centerOf(e);
    fx.push({ x: c[0], y: c[1], zw: c[2], t: 0, dur: 0.7, size: 0.5, rays: 10, colors: ['#ffffff', '#ffb000', '#7df9ff'], seed: Math.random() * 6 });
    shardBurst(c, c[2], ['#ffd27a', '#ffffff', '#7df9ff'], 14, 0.9);
  }
  enemies = enemies.filter(e => !e.dead);
  if (!n) return;
  huntFuse.burns++; huntFuse.fizzled += n;
  msg('FUSE BURNED OUT!  NO POINTS', 1.8, 0.36, '#ffd27a', 2.6); Sound.play('fusefizz');
}
function drawHuntFuse() {
  if (!huntFuseLive() || huntFuse.t <= 0) return;
  huntFuse.frames++;
  const segs = web.closed ? web.n : web.n - 1, frac = clamp(huntFuse.t / HUNT_FUSE.sec, 0, 1), u = segs * frac;
  const left = HUNT_FUSE.sec - huntFuse.t, urgent = left < 3;
  // burnt part: charred rim
  ctx.globalAlpha = 0.75; ctx.strokeStyle = '#4a3320'; ctx.lineWidth = LW(1.6); ctx.beginPath();
  for (let i = 0; i < Math.floor(u); i++) { const a = rail(i), b = rail(i + 1); seg3(a[0], a[1], 0, b[0], b[1], 0); }
  const i0 = Math.floor(u), f = u - i0, a0 = rail(i0), b0 = rail(i0 + 1);
  const sx = lerp(a0[0], b0[0], f), sy = lerp(a0[1], b0[1], f);
  if (f > 0) seg3(a0[0], a0[1], 0, sx, sy, 0);
  ctx.stroke();
  // unburnt part: glowing fuse cord
  const flick = 0.75 + 0.25 * Math.sin(T * (urgent ? 40 : 22));
  for (const [col, w, al] of [['#ff7a00', 4.2, 0.28], ['#ffd27a', 1.7, 0.95]]) {
    ctx.globalAlpha = al * flick; ctx.strokeStyle = col; ctx.lineWidth = LW(w); ctx.beginPath();
    if (f < 1) seg3(sx, sy, 0, b0[0], b0[1], 0);
    for (let i = i0 + 1; i < segs; i++) { const a = rail(i), b = rail(i + 1); seg3(a[0], a[1], 0, b[0], b[1], 0); }
    ctx.stroke();
  }
  // the spark
  const p = proj(sx, sy, 0);
  if (p) {
    const r = LW(urgent ? 9 : 7) * (0.8 + 0.4 * Math.random());
    const g = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], r * 2.2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,210,122,0.9)'); g.addColorStop(1, 'rgba(255,90,0,0)');
    ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p[0], p[1], r * 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff2c0'; ctx.lineWidth = LW(1); ctx.beginPath();
    for (let k = 0; k < 6; k++) { const ang = Math.random() * Math.PI * 2, d = r * (1.2 + Math.random() * 1.8); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0] + Math.cos(ang) * d, p[1] + Math.sin(ang) * d); }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Day 58 (2026-12-27): FUSE COUNTDOWN. The burning rim shows how far the fuse has burned, but not how many seconds are
  // left, and on a phone the spark is small; a player deciding whether to chase a hopping fuseball or dodge and outlast
  // the fuse could not read the time. A small 'FUSE n' readout under LEVEL counts the whole seconds left (7..1), turns
  // red and pulses on each of the last 3 s ticks. Purely visual: the 7 s clock and the fizzle are unchanged.
  if (HUNT_FUSE.label !== false) {
    const secs = Math.max(1, Math.ceil(left - 1e-6)), lab = 'FUSE ' + secs;
    const pulse = urgent ? 0.7 + 0.3 * Math.abs(Math.sin(T * 8)) : 1;
    text(lab, W / 2, SA.t + U * 8.0, U * 2.0, urgent ? '#ff4a3a' : '#ffd27a', 'center', pulse);
    huntFuse.labelFrames++; huntFuse.label = lab;
  }
}
const fuseLock = { opens: 0, cues: 0, frames: 0, kills: 0 };
function fuseOpen(e) { return e.type === 'fuseball' && !e.atRim && e.jumping && e.jt >= FUSE_OPEN[0] && e.jt <= FUSE_OPEN[1]; }
function fuseOpenLane(e) { return e.jdir > 0 ? e.rail : wrapLane(e.rail - 1); }
function updFuse(e, dt) {
  const pl = player.lane;
  if (e.jumping) {
    const was = fuseOpen(e);
    e.jt += dt / e.jumpDur;
    if (!was && fuseOpen(e)) { fuseLock.opens++; if (player.alive && Math.abs(laneDiff(fuseOpenLane(e), pl)) <= 1) { fuseLock.cues++; Sound.playAt('fuselock', threatPan(fuseOpenLane(e) + 0.5)); } chainHint(e); }
    if (e.atRim && player.alive && e.jt > 0.42 && e.jt < 0.58) {
      const lane = e.jdir > 0 ? e.rail : wrapLane(e.rail - 1);
      if (lane === pl) { killPlayer('fuse', null, e); if (!player.alive) fuseDeaths.rimjump++; return; }   // count real deaths only (not jump dodges / respawn grace)
    }
    if (e.jt >= 1) {
      e.jumping = false; e.rail = wrapRail(e.rail + e.jdir); e.jt = 0; e.hopAt = gameClock;
      // ONE HOP, THEN DROP: outside the end-of-round hunt a rim fuseball crosses one lane, lingers briefly, then goes back down
      if (e.atRim) { e.rimHops = (e.rimHops || 0) + 1; if (!fuseHunt() && e.rimHops >= FUSE_HOP.hops) { e.rimTimer = Math.min(e.rimTimer, FUSE_HOP.linger); e.dropping = true; } }
    }
    return;
  }
  if (!e.atRim) {
    e.z += e.mdir * LP.fuseSpeed * dt;
    if (e.z >= 1) { e.z = 1; e.mdir = -1; }
    if (e.z <= 0) { e.z = 0; e.landSat = player.alive && fuseRailDist(e) === 0; e.landWarn = e.warnT || 0; e.warnT = 0; e.atRim = true; e.rimAge = 0; if (e.landSat && e.landWarn + FUSE_LAND_GRACE < FUSE_MIN_TELL) { e.rimAge = e.landWarn + FUSE_LAND_GRACE - FUSE_MIN_TELL; fuseFair.extended++; } e.rimTimer = rand(3, 5); e.pause = LP.fuseRimPause; Sound.playAt('fuse', threatPan(e.rail)); return; }
    if (e.retreat && (e.z >= e.retreat || fuseHunt())) e.retreat = 0;   // a dropped fuseball really goes back down before it may climb again
    if (Math.random() < 0.9 * dt) { const d = Math.random() < 0.5 ? -1 : 1; if (lateHopOntoClaw(e, d)) fuseFair.lateHops++; else startJump(e, d); }
    else if (Math.random() < 0.3 * dt && e.z < 0.85 && !e.retreat) e.mdir = -e.mdir;
    return;
  }
  // on the rim
  // landing flare: a fuseball that has just reached the rim needs FUSE_LAND_GRACE s to settle before it is lethal
  e.rimAge = (e.rimAge || 0) + dt;
  const gr = FUSE_LAND_GRACE;
  if (player.alive && e.rimAge >= gr && (e.rail === pl || e.rail === wrapRail(pl + 1))) { const k = e.rimAge < gr + 0.05 ? 'arrive' : 'chase'; killPlayer('fuse', null, e); if (!player.alive) { fuseDeaths[k]++; if (k === 'chase') { const ck = gameClock - (e.hopAt || -9) < 0.05 ? 'hopon' : gameClock - (player.laneAt || -9) < 0.12 ? 'walkin' : 'sat'; fuseChase[ck]++; if (ck === 'hopon') fuseChase[e.coiledHop ? 'hopCoiled' : 'hopUncoiled']++; } if (k === 'arrive') fuseArrive.push({ sat: !!e.landSat, warn: +(e.landWarn || 0).toFixed(2), L: level, spd: +LP.fuseSpeed.toFixed(2) }); } return; }
  e.rimTimer -= dt;
  if (e.rimTimer <= 0) { if (e.dropping) { FUSE_HOP.drops++; e.retreat = rand(FUSE_HOP.retreat[0], FUSE_HOP.retreat[1]); } e.atRim = false; e.mdir = 1; e.z = 0.01; e.rimHops = 0; e.dropping = false; return; }
  if (e.dropping && fuseHunt()) { e.dropping = false; e.rimTimer = Math.max(e.rimTimer, rand(2, 3.5)); }   // the round just ended: it hunts after all
  e.pause -= dt;
  if (!(e.pause <= 0 && player.alive && !e.dropping)) { e.hopTo = -1; e.hopWind = 0; }
  if (e.pause <= 0 && player.alive && !e.dropping) {
    if (fuseHunt() && FUSE_HOP.toldL !== level) { FUSE_HOP.toldL = level; FUSE_HOP.hunts++; msg(HUNT_FUSE.on ? 'LAST FUSEBALLS HUNT YOU!  OUTLAST THE FUSE' : 'LAST FUSEBALLS HUNT YOU!  KEEP MOVING', 2.2, 0.36, '#ffffff', 2.1); Sound.play('fusewarn'); }
    const d1 = laneDiff(e.rail, pl), d2 = laneDiff(e.rail, pl + 1);
    const d = Math.abs(d1) < Math.abs(d2) ? d1 : d2;
    // HOP TELL: a hop that would land ON one of the claw's rails first coils for FUSE_HOP_TELL.wind s (arc + ring + chirp)
    const tr = d ? fuseHopTarget(e, sgn(d)) : -1;
    if (d && (tr === pl || tr === wrapRail(pl + 1))) {
      if (e.hopTo !== tr) { e.hopTo = tr; e.hopWind = 0; FUSE_HOP_TELL.waits++; Sound.playAt('fusehop', threatPan(tr)); }
      e.hopWind += dt;
      if (e.hopWind < FUSE_HOP_TELL.wind) { e.pause = 0; return; }
      FUSE_HOP_TELL.hops++; e.coiledHop = true;
    } else e.coiledHop = false;
    e.hopTo = -1; e.hopWind = 0;
    if (d) startJump(e, sgn(d));
    e.pause = LP.fuseRimPause;
  }
}
function hittableLane(e) {
  if (e.type === 'phaser' && e.ph && !(e.ph === 'in' && e.phT > 0.07)) return -1;   // phased out: shots pass through
  if (e.type === 'fuseball') {
    if (e.atRim) return -1;               // arcade rule: fuseballs on the rim are invulnerable, dodge them
    if (!fuseOpen(e)) return -1;
    return e.jdir > 0 ? e.rail : wrapLane(e.rail - 1);
  }
  if (e.flipping) {
    if (e.z <= 0) return -1;              // mid-flip on the rim: can't be hit (no free kills from a held trigger)
    return e.ft < 0.5 ? e.lane : wrapLane(e.lane + e.dir);
  }
  return e.lane;
}
function checkShotHits() {
  for (const s of pshots) {
    if (s.dead) continue;
    const z0 = Math.min(s.pz, s.z) - 0.03, z1 = Math.max(s.pz, s.z) + 0.03;
    for (const es of eshots) if (!es.dead && es.lane === s.lane && es.z >= z0 - 0.02 && es.z <= z1 + 0.02) { es.dead = true; if (!s.laser) s.dead = true; shotStopped(es, s); break; }
    if (s.dead) continue;
    for (const e of enemies) {
      if (e.dead || e.spawnT < 0.5) continue;
      if (hittableLane(e) !== s.lane) continue;
      if (e.z <= 0 && e.type !== 'fuseball' && !s.droid && (e.lane !== player.lane || !player.alive)) continue; // rim: only while settled in the claw's lane (the droid guards its own lane)
      if (s.hot && e.z <= 0.02) continue;   // sputter shots answer bullets, not rim enemies: holding fire while camping on the rim must still lose (anti-camping)
      if (shieldUp(e) && e.z - 0.035 >= z0 - 0.01 && e.z - 0.035 <= z1) {   // shield (sits just in front of the warden)
        s.dead = true; e.shield = Math.max(0, e.shield - (s.laser ? 2 : 1)); e.hitT = 0.15; addScore(10);
        const c = centerOf(e);
        shardBurst(c, c[2] - 0.035 * LL, [NEWE.warden.shield, '#ffffff'], e.shield ? 4 : 14, e.shield ? 0.4 : 0.9);
        Sound.play(e.shield ? 'ping' : 'wbreak'); break;
      }
      if (e.z >= z0 && e.z <= z1) { killEnemy(e, s.droid ? 'droid' : true); if (s.droid) pupStats.droidKills++; if (s.pierce > 0) s.pierce--; else s.dead = true; break; }
    }
    if (s.dead) continue;
    for (const m of mines) if (!m.armed && !m.dead && m.lane === s.lane && m.z >= z0 && m.z <= z1) {
      m.dead = true; s.dead = true; addScore(50); Sound.play('hit');
      const c = laneMid(m.lane); fx.push({ x: c[0], y: c[1], zw: m.z * LL, t: 0, dur: 0.35, size: 0.25, rays: 8, colors: [NEWE.layer.mine, '#fff'], seed: 0 });
      shardBurst(c, m.z * LL, [NEWE.layer.mine, '#ffffff'], 5, 0.5); break;
    }
    if (s.dead) continue;
    const sp = spikes[s.lane];
    if (sp > 0 && s.z >= 1 - sp) {
      spikes[s.lane] = Math.max(0, sp - 0.055); if (spikes[s.lane] < 0.03) spikes[s.lane] = 0;
      s.dead = true; addScore(1); if (spikes[s.lane] === 0) spikeCut(s.lane); else Sound.play('spike');
      fx.push({ x: laneMid(s.lane)[0], y: laneMid(s.lane)[1], zw: (1 - sp) * LL, t: 0, dur: 0.22, size: 0.18, rays: 6, colors: [pal.spike, '#fff'], seed: 0 });
    }
  }
  pshots = pshots.filter(s => !s.dead); eshots = eshots.filter(s => !s.dead); enemies = enemies.filter(e => !e.dead);
  if (mines.length) mines = mines.filter(m => !m.dead);
}
function updShots(dt) {
  const v = FIRE.speed;
  for (const s of pshots) { s.pz = s.z; s.z += (s.laser ? v * PUP.laserSpeed : v) * dt; if (s.z > 1.02) s.dead = true; }
  pshots = pshots.filter(s => !s.dead);
  for (const s of eshots) {
    s.pz = s.z; s.z -= LP.eshotSpeed * dt; s.spin += dt * 9;
    if (s.z <= 0) { s.dead = true; if (state === 'play' && player.alive && s.lane === player.lane) killPlayer('shot', null, { lane: s.lane, z: 0, shot: true }); }
    // day 3: the red-rim warning also beeps and buzzes once per shot, so you can hear/feel it without looking at the rim
    else if (!s.warned && state === 'play' && player.alive && s.lane === player.lane && s.z < SHOT_WARN_Z) { s.warned = true; shotWarnCues++; Sound.playAt('shotwarn', 0); }
  }
  eshots = eshots.filter(s => !s.dead);
}
/* Day 20 (2026-11-16): PULSAR CHARGE-UP. Pulsar zaps took 11 of ~51 lives in today's bot eval (2nd after fuseballs), and
   the only sound, 'zapwarn', played the instant the lane was ALREADY lethal, so it announced the death instead of warning.
   The visible charge phase was 25 % of the pulse period (about 0.3-0.5 s, a dim lane tint). Now the charge starts at 45 %
   of the period (0.4-0.8 s of warning, still shorter at higher levels), and while a pulsar in the claw's lane charges:
   a rising whine plays at charge start ('zapcharge', + light rumble), the claw's rim segment fills with a yellow-to-white
   charge bar, and a STEP ASIDE arrow points to the nearest pulsar-free lane. Lethal window and rules are unchanged. */
const PULSE_CHARGE = 0.45;
/* Day 38 (2026-12-04): PULSE FAIRNESS. Same-seed bot today: zaps were the #1 killer (16 of 54 deaths). Classifying them
   (VORTEX.zapKill) showed most had no answerable tell: 'landed' = a pulsar finished a flip into the claw's lane while its
   pulse was already live (instant death, no charge cue), 'walked' = the claw died the very frame it slid THROUGH a live
   lane on its way to a safe one. Now (1) a pulsar that lands mid-pulse comes in COLD: its lane stays dim and harmless until
   that pulse ends, so it must charge in your lane (zapcharge whine + rim bar + STEP ASIDE) before it can kill; (2) the
   claw may cross a live lane: it dies only after ZAP_DWELL s inside it (a deliberate stop still dies). Staying in a
   charged lane is exactly as lethal as before. */
const ZAP_DWELL = 0.1;
let zapKill = { warned: 0, walked: 0, landed: 0, rim: 0 }, zapSpare = { cold: 0, crossed: 0 }, plLaneT = { lane: -1, t: 0 }, crossLane = -1;
let zapCharge = { cues: 0, lead: [], startT: -1, prog: 0, safe: 0, label: '', drawn: 0 };
function updPulse(dt) {
  const hasP = enemies.some(e => e.type === 'pulsar');
  pulseT += dt; const ph = (pulseT % LP.pulsePeriod) / LP.pulsePeriod;
  pulsing = false; pulseAmt = 0;
  if (hasP) {
    if (ph > PULSE_CHARGE && ph < 0.8) pulseAmt = (ph - PULSE_CHARGE) / (0.8 - PULSE_CHARGE) * 0.6;
    else if (ph >= 0.8) { pulseAmt = 1; pulsing = true; }
  }
  Sound.hum(hasP ? pulseAmt * 0.07 : 0);
  if (player.lane !== plLaneT.lane) { plLaneT.lane = player.lane; plLaneT.t = pulseT; }
  if (!pulsing) { for (const e of enemies) if (e.cold) e.cold = false; crossLane = -1; }
  if (pulsing && player.alive && state === 'play') {
    const pStart = pulseT - (ph - 0.8) * LP.pulsePeriod;
    for (const e of enemies) if (e.type === 'pulsar' && !e.flipping && !e.cold && e.spawnT >= 1 && (e.flipEndT || -1) >= pStart - 1e-6) { e.cold = true; if (e.lane === player.lane && e.z < 0.8) zapSpare.cold++; }
    for (const e of enemies) if (e.type === 'pulsar' && !e.flipping && !e.cold && e.spawnT >= 1 && e.lane === player.lane && e.z < 0.8) {
      const walkedIn = plLaneT.t > pStart + 1e-6 && !zapCharge.armed;
      if (walkedIn && pulseT - plLaneT.t < ZAP_DWELL) { if (crossLane !== player.lane) { crossLane = player.lane; zapSpare.crossed++; } break; }
      killPlayer('zap', null, e); if (!player.alive) zapKill[walkedIn ? 'walked' : 'warned']++; break; }
  }
}
function updEnemies(dt) {
  grabWarnUpdate(dt);
  fuseWarnUpdate(dt);
  zapWarnUpdate(dt);
  for (const e of enemies) {
    if (e.dead) continue;
    if (e.spawnT < 1) { e.spawnT = Math.min(1, e.spawnT + dt / 0.4); continue; }
    if (e.type === 'flipper' || e.type === 'pulsar') updFlipper(e, dt);
    else if (e.type === 'tanker') updTanker(e, dt);
    else if (e.type === 'spiker') updSpiker(e, dt);
    else if (e.type === 'fuseball') updFuse(e, dt);
    else if (e.type === 'phaser') updPhaser(e, dt);
    else if (e.type === 'warden') updWarden(e, dt);
    else if (e.type === 'spark') updSpark(e, dt);
    else if (e.type === 'layer') updLayer(e, dt);
    if (state !== 'play') break;
  }
  enemies = enemies.filter(e => !e.dead);
  pincerUpdate();
  spiralUpdate();
}
/* ---------- power-ups (day 4) ---------- */
function maybeDropPup(e, c) {
  if (state !== 'play' || level < 2 || pups.length || window.__noPups) return;
  if (++pupKills < pupNext) return;
  pupKills = 0; pupNext = randi(PUP.every[0], PUP.every[1]);
  // Day 55 (2026-12-21): a fuseball's e.lane is the rail it SPAWNED on and never follows its hops, so a crystal dropped by a
  // mid-jump fuseball kill rose in a lane somewhere else on the web. Fuseballs are only hittable mid-jump, in the lane they
  // are crossing (fuseOpenLane), so the crystal now rises in that lane, where the kill happened.
  const src = e.type === 'fuseball' ? (e.jumping ? fuseOpenLane(e) : e.rail) : e.lane;
  const lane = wrapLane(Math.floor(Number.isFinite(src) ? src : player.lane));
  pups.push({ lane, z: clamp(e.z, 0.12, 0.95), t: 0, rimT: 0, spin: Math.random() * TAU }); pupStats.dropped++;
  Sound.play('pupdrop');
  if (!seenPup.has('drop')) { seenPup.add('drop'); msg('POWER-UP! CATCH THE GREEN CRYSTAL AT THE RIM', 3, 0.8, '#3dff8a', 1.5); }
}
function collectPup() {
  power.n++; pupStats.caught++;
  let name, tip;
  if (!power.laser) { power.laser = true; name = 'PARTICLE LASER'; tip = 'SHOTS FLY FASTER, PIERCE AND BURN THROUGH ENEMY FIRE'; }
  else if (!power.jump) { power.jump = true; name = 'JUMP'; tip = touch.on ? 'TAP JUMP TO HOP OVER SHOTS, GRABBERS AND MINE WALLS' : 'SHIFT / J (PAD Y) HOPS OVER SHOTS, GRABBERS AND MINE WALLS'; }
  else if (!power.droid) { power.droid = { pos: player.pos + web.n / 2, cd: 0.4, until: state === 'warp' ? level + 1 : level, lane: -1, life: PUP.droidLife }; name = 'AI DROID'; tip = 'IT GUARDS THE RIM FOR ' + PUP.droidLife + ' SECONDS'; }
  else { addScore(1000); name = 'WARP TOKEN +1000'; giveToken(true); }
  msg(name, 2.2, 0.36, '#3dff8a', 4.2);
  Voice.say('pup', name === 'AI DROID' ? 'A.I. droid' : name === 'JUMP' ? 'Jump enabled' : name.startsWith('WARP') ? 'Warp token' : 'Particle laser', 2);
  if (tip && !seenPup.has(name)) { seenPup.add(name); msg(tip, 2.8, 0.43, '#ffffff', 1.4); }
  Sound.play('pup'); flash = Math.max(flash, 0.12); flashColor = '#3dff8a';
  const cw = clawWorld(); shardBurst([cw[0], cw[1]], cw[2], ['#3dff8a', '#ffffff', '#b6ffd2'], 16, 0.9);
  window.MoodSticker && window.MoodSticker.event('big');
}
function updPups(dt) {
  for (const p of pups) {
    p.t += dt; p.spin += dt * 3.2;
    if (p.z > 0) p.z = Math.max(0, p.z - PUP.rise * dt);
    if (p.z <= 0.04 && player.alive && player.lane === p.lane) { p.dead = true; collectPup(); continue; }
    if (p.z <= 0) { p.rimT += dt; if (p.rimT > PUP.rimWait) { p.dead = true; pupStats.missed++; Sound.play('fizz'); } }
  }
  pups = pups.filter(p => !p.dead);
}
// AI droid: flies just above the rim, slides to the lane of the enemy closest to the rim and shoots it (own shots,
// outside the claw's 8-shot / heat budget). It can hit rim enemies in its own lane, never the claw.
function droidTarget() {
  let best = -1, bz = 9;
  for (const e of enemies) {
    if (e.dead || e.spawnT < 0.5) continue;
    const hl = hittableLane(e); if (hl < 0) continue;
    const z = e.z + Math.abs(laneDiff(hl, player.lane)) * 0.004;   // tie-break toward the claw
    if (z < bz) { bz = z; best = hl; }
  }
  if (best < 0) for (let l = 0; l < web.n; l++) if (spikes[l] > 0.02 && 1 - spikes[l] < bz) { bz = 1 - spikes[l]; best = l; }
  return best;
}
function updDroid(dt) {
  const d = power.droid; if (!d) return;
  d.cd -= dt; d.life -= dt;
  if (d.life <= 0) { power.droid = null; msg('DROID OFFLINE', 1.6, 0.76, '#ffb02e', 1.6); Sound.play('fizz'); return; }
  const tl = droidTarget(); d.lane = tl;
  if (tl < 0) return;
  const want = tl + 0.5, diff = web.closed ? rimDiff(d.pos, want) : want - d.pos, stepV = PUP.droidV * dt;
  d.pos += Math.abs(diff) <= stepV ? diff : Math.sign(diff) * stepV;
  if (web.closed) d.pos = ((d.pos % web.n) + web.n) % web.n; else d.pos = clamp(d.pos, 0.5, web.n - 0.5);
  if (d.cd <= 0 && Math.abs(web.closed ? rimDiff(d.pos, want) : want - d.pos) < 0.08) {
    pshots.push({ lane: tl, z: 0, pz: 0, born: T, droid: true }); d.cd = PUP.droidCd; Sound.play('dshoot'); checkShotHits();
  }
}
/* Wave formations (v5): every level from 3 on has a spawn pattern, named at the level intro, so waves differ in
   rhythm and geometry, not only in enemy mix. The enemy pool and count are unchanged; only WHERE and WHEN they enter.
   - STREAM: one at a time, random lane (the classic feel).
   - SWARM:  packs of 3 in adjacent lanes, then a long lull. Destroy a whole pack with shots (not the Superzapper) for
             a PACK CLEAR bonus of 200 per member.
   - PINCER: pairs that enter on both sides of the claw (about a quarter of the web away), converging on you.
   - SPIRAL: entries sweep around the web lane by lane at a steady beat, so you can read the next lane and pre-aim. */
const WAVES = {
  stream: { name: 'STREAM', tip: '' },
  swarm: { name: 'SWARM', tip: 'PACKS OF 3. SHOOT A WHOLE PACK FOR A BONUS', col: '#ff9a3c' },
  pincer: { name: 'PINCER', tip: params.get('pincerbreak') !== '0' ? 'SHOOT BOTH LINKED ENEMIES BEFORE EITHER REACHES THE RIM' : 'THEY ENTER ON BOTH SIDES OF YOU', col: '#ff5ad1' },
  spiral: { name: 'SPIRAL', tip: params.get('spiralchain') !== '0' ? '1-2-3: CLEAR SHOTS · 3-2-1: CLEAR MINES & CUT SPIKES' : 'ENTRIES SWEEP AROUND THE WEB. PRE-AIM THE NEXT LANE', col: '#5affc8' },
};
const SPIRAL_CHAIN_ON = params.get('spiralchain') !== '0';
const PINCER_BREAK_ON = params.get('pincerbreak') !== '0';
const WAVE_CYCLE = ['swarm', 'stream', 'pincer', 'spiral', 'stream', 'swarm', 'spiral', 'pincer'];
const waveKind = L => L < 3 ? 'stream' : WAVE_CYCLE[(L - 3) % WAVE_CYCLE.length];
let wave = { kind: 'stream', q: [], sweep: 0, sdir: 1, packs: {}, packId: 0, log: [] }, seenWaves = new Set();
function waveReset(kind) { wave = { kind: kind || wave.kind, q: [], sweep: randi(0, web.n - 1), sdir: Math.random() < 0.5 ? -1 : 1, packs: {}, packId: 0, log: [] }; }
function uniqLanes(ls) { const out = []; for (const l of ls) { const w = wrapLane(l); if (!out.includes(w)) out.push(w); } return out; }
function planWave() {
  const n = web.n, g = LP.spawnGap, room = LP.maxActive - enemies.length;
  const single = () => wave.q.push({ lane: randi(0, n - 1), gap: g * rand(0.6, 1.3) });
  if (wave.kind === 'swarm' && pool.length >= 2 && room >= 2) {
    const c = randi(0, n - 1); let ls = uniqLanes([c, c - 1, c + 1]);
    if (ls.length < 3 && !web.closed) ls = uniqLanes(c <= 0 ? [0, 1, 2] : [n - 1, n - 2, n - 3]);
    ls = ls.slice(0, Math.min(3, pool.length, room));
    const id = ++wave.packId; wave.packs[id] = { n: ls.length, left: ls.length, clean: true };
    ls.forEach((l, i) => wave.q.push({ lane: l, pack: id, gap: i < ls.length - 1 ? 0.14 : g * rand(2.2, 2.7) }));
  } else if (wave.kind === 'pincer' && pool.length >= 2 && room >= 2) {
    const off = Math.max(2, Math.round(n / 4)) + randi(0, 1), pl = player.lane;
    let ls = uniqLanes([pl - off, pl + off]);
    if (!web.closed) ls = uniqLanes([clamp(pl - off, 0, n - 1), clamp(pl + off, 0, n - 1)]);
    // Fuseballs enter on random rails and can only be shot mid-jump, so a pair containing one is not a linked pincer.
    const linked = PINCER_BREAK_ON && ls.length === 2 && pool[0].type !== 'fuseball' && pool[1].type !== 'fuseball';
    const pair = linked ? { active: true, killed: 0, first: null, members: [] } : null;
    if (pair) (wave.pincers || (wave.pincers = [])).push(pair);
    ls.forEach((l, i) => wave.q.push({ lane: l, pincer: pair, gap: i < ls.length - 1 ? 0.06 : g * rand(1.7, 2.1) }));
  } else if (wave.kind === 'spiral') {
    const step = n >= 14 ? 2 : 1;
    let l = wave.sweep + wave.sdir * step;
    if (web.closed) l = wrapLane(l);
    else if (l < 0 || l > n - 1) { wave.sdir = -wave.sdir; l = clamp(wave.sweep + wave.sdir * step, 0, n - 1); }
    wave.sweep = l; wave.q.push({ lane: l, gap: g * rand(0.78, 0.9) });
  } else single();
}
function spawnEnemies(dt) {
  spawnTimer -= dt;
  if (spawnTimer > 0 || !pool.length || zap.active) return;
  if (enemies.length >= LP.maxActive) return;
  if (!wave.q.length) planWave();
  const s = wave.q.shift(), p = pool.shift();
  const e = makeEnemy(p.type, p.type === 'fuseball' ? randi(0, web.closed ? web.n - 1 : web.n) : s.lane, 1, p.cargo);
  if (s.pack && wave.packs[s.pack]) e.pack = s.pack;
  if (s.pincer) { e.pincer = s.pincer; s.pincer.members.push(e); }
  if (SPIRAL_CHAIN_ON && wave.kind === 'spiral' && e.type !== 'fuseball' && !p.surge) {
    let P = wave.spiralOpen;
    if (!P) {
      const rest = pool.filter(x => x.type !== 'fuseball' && !x.surge).length;
      if (rest >= 2) { P = { active: true, members: [], path: [], dir: 0, last: null, owner: wave }; wave.spiralOpen = P; (wave.spirals || (wave.spirals = [])).push(P); }
    }
    if (P) {
      e.spiralIdx = P.members.length; P.members.push(e); e.spiral = P;
      if (P.members.length === 3) wave.spiralOpen = null;
    }
  }
  if (p.surge) e.surge = true;
  enemies.push(e); wave.log.push({ t: T, lane: s.lane, type: p.type, pack: s.pack || 0 }); if (wave.log.length > 80) wave.log.shift();
  if (s.pack && wave.packs[s.pack] && !wave.packs[s.pack].started) { wave.packs[s.pack].started = true; Sound.play('swarm'); }
  if (e.type === 'spark') Sound.play('sparkspawn');
  const ne = NEWE[e.type];
  if (ne && !seenTypes.has(e.type)) {   // first one this game: name it and say how to beat it
    seenTypes.add(e.type); Sound.play('newenemy');
    msg('NEW: ' + ne.name, 3.2, 0.25, ne.col, 3.4); msg(ne.tip, 3.2, 0.31, '#ffffff', 1.5);
  }
  spawnTimer = s.gap;
}
// a pack member died: a pack destroyed entirely by the player's own shots (or a lured spark chain) pays a bonus
function packKill(e, zapped) {
  const P = wave.packs[e.pack]; if (!P) return;
  if (zapped) P.clean = false;
  if (--P.left > 0) return;
  delete wave.packs[e.pack];
  if (!P.clean || P.n < 2) return;
  const b = 200 * P.n; addScore(b); packClears++; duelEarn(DUEL.earn.pack, 'pack');
  msg('PACK CLEAR +' + b, 1.6, 0.4, WAVES.swarm.col, 3.2); Sound.play('pack');
  const c = centerOf(e); shardBurst(c, c[2], [WAVES.swarm.col, '#ffffff', '#ffe81a'], 16, 1);
}

/* 2026-12-30: PINCER BREAK. SWARM rewarded clearing a pack, but PINCER pairs gave no reason to take both sides early.
   Shoot both linked members (not the Superzapper, droid or a chain) before either reaches the rim: +400, then +600,
   then +800 for consecutive breaks within a wave. The break pushes climbing enemies back and cancels their charging shots.
   ?pincerbreak=0 turns it off. */
function pincerFail(P) {
  if (!P || !P.active) return;
  P.active = false;
  wave.pincerStreak = 0;
}
function pincerUpdate() {
  if (!wave.pincers) return;
  for (const P of wave.pincers) {
    if (P.active && P.members.some(e => !e.dead && (e.z <= 0 || e.atRim))) pincerFail(P);
  }
  wave.pincers = wave.pincers.filter(P => P.active);
}
function pincerKill(e, byShot, c) {
  const P = e.pincer;
  if (!P || !P.active) return;
  if (P.members.some(o => o.z <= 0 || o.atRim)) { pincerFail(P); return; }
  if (byShot !== true || zap.active || zap.kill || state !== 'play' || !player.alive) { pincerFail(P); return; }
  P.killed++;
  if (P.killed < 2) { P.first = [c[0], c[1], c[2]]; return; }
  P.active = false;
  wave.pincerStreak = (wave.pincerStreak || 0) + 1;
  const b = 400 + 200 * Math.min(2, wave.pincerStreak - 1);
  addScore(b); run.pincers = (run.pincers || 0) + 1;
  const col = WAVES.pincer.col;
  for (const o of enemies) {
    if (o.dead || o.z <= 0 || o.atRim) continue;
    o.charge = 0;
    if (['flipper', 'pulsar', 'tanker', 'warden', 'phaser'].includes(o.type) && o.spawnT >= 1) {
      const from = centerOf(o);
      o.z = Math.min(1, o.z + 0.12);
      if (bolts.length < 24) bolts.push({ a: [c[0], c[1], c[2]], b: from, t: 0, dur: 0.3 });
    }
  }
  if (P.first && bolts.length < 24) bolts.push({ a: P.first, b: [c[0], c[1], c[2]], t: 0, dur: 0.55 });
  fx.push({ x: c[0], y: c[1], zw: c[2], t: 0, dur: 0.7, size: 1.0, rays: 20, colors: ['#ffffff', col, '#9ff6ff'], seed: 2, big: true });
  shardBurst(c, c[2], [col, '#ffffff', '#9ff6ff'], 22, 1.2);
  Sound.playAt('pincerbreak', threatPan(e.lane + 0.5));
  msg('PINCER BREAK +' + b + (wave.pincerStreak > 1 ? '  x' + wave.pincerStreak : ''), 1.6, 0.4, col, 3.2);
  if (!wave.pincerTold) { wave.pincerTold = true; msg('ENEMIES PUSHED BACK · THEIR SHOT CHARGES CANCELLED', 2.6, 0.46, '#ffffff', 1.5); }
  window.MoodSticker && window.MoodSticker.event('big');
}
function drawPincers() {
  if (!PINCER_BREAK_ON || !wave.pincers || state !== 'play') return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const col = WAVES.pincer.col;
  for (const P of wave.pincers) {
    if (!P.active) continue;
    const live = P.members.filter(e => !e.dead);
    const pts = [];
    for (const e of live) {
      const c = centerOf(e), p = proj(c[0], c[1], c[2]);
      if (!p) continue;
      pts.push(p);
      if (e.type === 'phaser' && e.ph && e.ph !== 'in') continue;
      const R = Math.max(7 * DPR, Math.min(30 * DPR, laneWidthPx(wrapLane(e.lane), c[2]) * 0.48));
      const pulse = 0.5 + 0.5 * Math.sin(T * 6);
      ctx.strokeStyle = P.killed ? '#ffffff' : col;
      ctx.globalAlpha = Math.min(1, e.spawnT + 0.3) * (P.killed ? 0.75 + 0.25 * pulse : 0.65);
      ctx.lineWidth = LW(P.killed ? 1.5 : 1.1);
      ctx.beginPath();
      for (const d of [-1, 1]) {
        ctx.moveTo(p[0] + d * R * 0.55, p[1] - R * 0.8);
        ctx.lineTo(p[0] + d * R, p[1] - R * 0.8);
        ctx.lineTo(p[0] + d * R, p[1] + R * 0.8);
        ctx.lineTo(p[0] + d * R * 0.55, p[1] + R * 0.8);
      }
      ctx.stroke();
    }
    if (pts.length === 2) {
      ctx.globalAlpha = 0.28 + 0.1 * Math.sin(T * 4);
      ctx.strokeStyle = col; ctx.lineWidth = LW(0.9);
      ctx.setLineDash([5 * DPR, 6 * DPR]); ctx.lineDashOffset = -T * 18 * DPR;
      const [a, b] = pts;
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]);
      ctx.quadraticCurveTo(mx + (view.cx - mx) * 0.55, my + (view.cy - my) * 0.55, b[0], b[1]);
      ctx.stroke(); ctx.setLineDash([]);
    }
  }
  ctx.restore();
}

/* 2026-12-31: SPIRAL UNWIND. Three numbered SPIRAL enemies offer a choice before any reaches the rim:
   1 -> 2 -> 3 clears enemy shots and cools the barrel; 3 -> 2 -> 1 removes mines and halves every spike.
   Only the player's own shots count. ?spiralchain=0 disables it. */
function spiralFail(P) {
  if (!P || !P.active) return;
  P.active = false;
  if (P.owner === wave) wave.spiralStreak = 0;
}
function spiralUpdate() {
  if (!wave.spirals) return;
  for (const P of wave.spirals) if (P.active && P.members.some(e => !e.dead && (e.z <= 0 || e.atRim))) spiralFail(P);
}
function spiralNext(P, idx) {
  if (!P.path.length) return idx === 0 || idx === 2;
  return idx === P.path[P.path.length - 1] + P.dir;
}
function spiralKill(e, byShot, c) {
  const P = e.spiral;
  if (!P || !P.active) return;
  if (P.owner !== wave) { P.active = false; return; }
  if (byShot !== true || zap.active || zap.kill || state !== 'play' || !player.alive || P.members.some(o => !o.dead && (o.z <= 0 || o.atRim)) || e.z <= 0 || e.atRim || !spiralNext(P, e.spiralIdx)) { spiralFail(P); return; }
  if (!P.path.length) P.dir = e.spiralIdx === 0 ? 1 : -1;
  P.path.push(e.spiralIdx);
  if (P.last && bolts.length < 24) bolts.push({ a: P.last, b: [c[0], c[1], c[2]], t: 0, dur: 0.55 });
  P.last = [c[0], c[1], c[2]];
  const reverse = P.dir < 0, col = reverse ? '#ffc65a' : WAVES.spiral.col;
  if (P.path.length < 3) {
    Sound.playAt('spiralstep', threatPan(e.lane + 0.5));
    return;
  }
  P.active = false;
  wave.spiralStreak = (wave.spiralStreak || 0) + 1;
  const b = 500 + 200 * Math.min(2, wave.spiralStreak - 1);
  addScore(b); run.spirals = (run.spirals || 0) + 1;
  if (reverse) {
    for (const m of mines) {
      if (m.dead) continue;
      m.dead = true; const q = laneMid(wrapLane(m.lane));
      if (bolts.length < 24) bolts.push({ a: [c[0], c[1], c[2]], b: [q[0], q[1], m.z * LL], t: 0, dur: 0.35 });
    }
    mines = mines.filter(m => !m.dead);
    for (let l = 0; l < spikes.length; l++) {
      if (spikes[l] <= 0) continue;
      spikes[l] *= 0.5;
      if (spikes[l] < 0.03) { spikes[l] = 0; spikeCut(l); }
      else { const q = laneMid(l); fx.push({ x: q[0], y: q[1], zw: (1 - spikes[l]) * LL, t: 0, dur: 0.55, size: 0.45, rays: 10, colors: [col, '#ffffff'], seed: l }); }
    }
  } else {
    for (const es of eshots) {
      if (es.dead) continue;
      es.dead = true; const q = laneMid(wrapLane(es.lane));
      if (bolts.length < 24) bolts.push({ a: [c[0], c[1], c[2]], b: [q[0], q[1], es.z * LL], t: 0, dur: 0.35 });
      shardBurst([q[0], q[1], es.z * LL], es.z * LL, [col, '#ffffff'], 6, 0.7);
    }
    eshots = eshots.filter(es => !es.dead);
    for (const o of enemies) if (!o.dead) o.charge = 0;
    player.heat = 0; player.overheat = false; player.fireCd = Math.min(player.fireCd, 0);
  }
  fx.push({ x: c[0], y: c[1], zw: c[2], t: 0, dur: 0.8, size: 1.1, rays: 24, colors: ['#ffffff', col, reverse ? '#fff0b3' : '#9ff6ff'], seed: 3, big: true });
  shardBurst(c, c[2], [col, '#ffffff', '#9ff6ff'], 24, 1.25);
  Sound.playAt(reverse ? 'spiralreverse' : 'spiralwind', threatPan(e.lane + 0.5));
  msg((reverse ? 'COUNTER-SPIRAL +' : 'SPIRAL UNWIND +') + b + (wave.spiralStreak > 1 ? '  x' + wave.spiralStreak : ''), 1.6, 0.4, col, 3.2);
  msg(reverse ? 'MINES CLEARED · SPIKES HALVED' : 'ENEMY SHOTS CLEARED · BARREL COOLED', 2.2, 0.46, '#ffffff', 1.5);
  window.MoodSticker && window.MoodSticker.event('big');
}
function drawSpirals() {
  if (!SPIRAL_CHAIN_ON || !wave.spirals || state !== 'play') return;
  ctx.save();
  const calm = ZSIGHT_CALM, pulse = calm ? 1 : 0.5 + 0.5 * Math.sin(T * 6);
  for (const P of wave.spirals) {
    if (!P.active) continue;
    const col = P.dir < 0 ? '#ffc65a' : WAVES.spiral.col;
    const pts = [];
    for (const e of P.members) {
      if (e.dead || (e.type === 'phaser' && e.ph && e.ph !== 'in')) { pts.push(null); continue; }
      const c = centerOf(e), p = proj(c[0], c[1], c[2]);
      pts.push(p);
      if (!p) continue;
      const next = spiralNext(P, e.spiralIdx);
      const R = Math.max(10 * DPR, Math.min(28 * DPR, laneWidthPx(wrapLane(e.lane), c[2]) * 0.42));
      ctx.globalAlpha = Math.min(1, e.spawnT + 0.3) * (next ? 1 : 0.55);
      ctx.strokeStyle = next && P.path.length ? '#ffffff' : col;
      ctx.lineWidth = LW(next ? 1.35 : 0.8);
      ctx.beginPath();
      const rotA = calm ? 0 : T * (P.dir || 1) * 1.4;
      for (let k = 0; k < 3; k++) { const a = rotA + k * Math.PI * 2 / 3; ctx.moveTo(p[0] + Math.cos(a) * R, p[1] + Math.sin(a) * R); ctx.arc(p[0], p[1], R, a, a + 1.35); }
      ctx.stroke();
      const dx = p[0] - view.cx, dy = p[1] - view.cy, d = Math.hypot(dx, dy) || 1;
      const br = 9.5 * DPR, bx = p[0] + dx / d * (R + br + 2 * DPR), by = p[1] + dy / d * (R + br + 2 * DPR);
      ctx.globalAlpha = Math.min(1, e.spawnT + 0.3);
      ctx.fillStyle = next ? col : '#071a19';
      ctx.globalCompositeOperation = 'source-over';
      ctx.beginPath(); ctx.arc(bx, by, br + (next && !calm ? pulse * DPR : 0), 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = LW(0.9); ctx.stroke();
      ctx.fillStyle = next ? '#03100e' : col;
      ctx.font = 'bold ' + Math.round(13 * DPR) + 'px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(e.spiralIdx + 1), bx, by + 0.5 * DPR);
    }
    ctx.globalAlpha = 0.3; ctx.strokeStyle = col; ctx.lineWidth = LW(0.9);
    ctx.setLineDash([3 * DPR, 6 * DPR]); ctx.lineDashOffset = calm ? 0 : -T * 16 * DPR * (P.dir || 1);
    ctx.beginPath();
    let started = false;
    for (let k = 0; k < pts.length; k++) { const i = P.dir < 0 ? pts.length - 1 - k : k, p = pts[i]; if (!p) continue; if (!started) { ctx.moveTo(p[0], p[1]); started = true; } else ctx.lineTo(p[0], p[1]); }
    ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.restore();
}

/* ============================== state updates ============================== */
function update(dt) {
  gameClock += dt;
  T += dt;
  if (graceT > 0) graceT = Math.max(0, graceT - dt);
  if (state === 'play' && player.alive && player.z > 0) player.z = Math.max(0, player.z - dt * 3.2);   // break-free spring back to the rim
  switch (state) {
    case 'attract': {
      attract.t += dt; attract.modeT += dt;
      if (attract.modeT > (attract.mode === 1 ? 6 : 9)) { attract.mode = (attract.mode + 1) % 3; attract.modeT = 0; }
      const wi = Math.floor(attract.t / 5) % 16; if (wi !== attract.web) attract.web = wi;
      break;
    }
    case 'select':
      select.t -= dt;
      if (Math.ceil(select.t) < select.lastTick) { select.lastTick = Math.ceil(select.t); if (select.lastTick <= 3 && select.lastTick > 0) Sound.play('tick'); }
      if (select.t <= 0) startGame();
      break;
    case 'zoom':
      zoom.t += dt / zoom.dur; handleMove(dt);
      camZ = zoom.from * (1 - easeOut3(Math.min(1, zoom.t)));
      if (zoom.t >= 1) { camZ = 0; state = 'play'; window.MoodSticker && window.MoodSticker.screen('play'); }
      break;
    case 'play':
      handleMove(dt); handleFire(dt); updJump(dt);
      updShots(dt); checkShotHits(); if (state !== 'play') break;
      updPups(dt); updDroid(dt); if (state !== 'play') break;
      updPulse(dt); if (state !== 'play') break;
      spawnEnemies(dt); updEnemies(dt); if (state !== 'play') break;
      huntFuseUpdate(dt);
      if (mines.length) { updMines(dt); if (state !== 'play') break; }
      checkShotHits();
      if (zap.active) {
        zap.t += dt; zap.next -= dt;
        if (zap.next <= 0) { const live = enemies.filter(e => !e.dead); if (live.length) killEnemy(live[randi(0, live.length - 1)], false); enemies = enemies.filter(e => !e.dead); zap.next = 0.055; }
        if (zap.t > 0.7) zap.active = false;
      }
      if (!pool.length && !enemies.length && !zap.active && !window.__noWarp) { mines = []; startWarp(); }
      else cleanTubeHint();
      break;
    case 'warp': {
      if (warp.bonus) { handleMove(dt); updBonus(warp.bonus, dt); Sound.hum(0); break; }
      handleMove(dt); handleFire(dt); updShots(dt); checkShotHits();
      warp.t += dt; const v = 0.13 + 0.6 * warp.t;
      player.z += v * dt; camZ = player.z * LL * 0.9;
      if (player.z <= 1 && spikes[player.lane] > 0 && player.z >= 1 - spikes[player.lane] - 0.01) { killPlayer('spike', null, { lane: player.lane, z: player.z, spike: true }); break; }
      spikeGuideUpdate(dt);
      if (player.z >= 1.42) { player.z = 0; beginLevel(level + 1); }
      Sound.hum(0);
      break;
    }
    case 'dying':
      death.t += dt; Sound.hum(0);
      if (death.kind === 'capture' && !death.exploded) {
        player.z = Math.min(1, death.t * 0.8);
        if (death.captor) { death.captor.z = player.z; death.captor.lane = player.lane; death.captor.flipping = false; }
        if (player.z >= 1) { explodePlayer(); if (death.captor) death.captor.dead = true; enemies = enemies.filter(e => !e.dead); death.t2 = death.t; }
      }
      updShots(dt);
      if (death.exploded && death.t - (death.t2 || 0) > (death.kind === 'capture' ? 1.6 : 2.2) && (death.kind !== 'capture' || death.t2)) finishDeath();
      break;
    case 'gameover':
      gameOverT += dt; if (gameOverT > GAMEOVER_SEC) endGameOver();
      break;
    case 'continue': {
      cont.t += dt; const left = Math.ceil(CONT_SEC - cont.t);
      if (left < cont.tick && left >= 0) { cont.tick = left; if (left > 0) Sound.play(left <= 3 ? 'select' : 'tick'); }
      if (cont.t >= CONT_SEC) toAttract();
      break;
    }
  }
  // effects
  for (const f of fx) f.t += dt;
  if (rimFlash) rimFlash.t += dt;
  if (zrc && zrc.flash > 0) zrc.flash -= dt;
  if (chainRings.length) { for (const r of chainRings) r.t += dt; chainRings = chainRings.filter(r => r.t < r.dur); }
  fx = fx.filter(f => f.t < f.dur);
  for (const m of msgs) m.t += dt;
  msgs = msgs.filter(m => m.t < m.dur);
  if (zap.flash > 0) zap.flash -= dt;
  if (shake > 0) shake -= dt;
  if (flash > 0) flash -= dt;
  updFxParts(dt);
  updStars(dt);
}

/* ============================== rendering ============================== */
const stars = Array.from({ length: 260 }, () => ({ x: rand(-8, 8), y: rand(-8, 8), z: rand(0.3, 30), c: Math.random() }));
let starSpeed = 2;
function updStars(dt) {
  const target = state === 'warp' ? (warp && warp.bonus ? 16 + 10 * Math.min(1, warp.bonus.t / 4) : 42) : state === 'zoom' ? (zoom && zoom.full ? 30 : 12) : (state === 'attract' || state === 'select' || state === 'initials') ? 2.2 : 0;
  starSpeed = lerp(starSpeed, target, Math.min(1, dt * 3));
  for (const s of stars) { s.pz = s.z; s.z -= starSpeed * dt; if (s.z < 0.3) { s.z = 30; s.pz = 30; s.x = rand(-8, 8); s.y = rand(-8, 8); } }
}
let starsPass = false;
function drawStars() {
  if (!starsPass || starSpeed < 0.05) return; // stars are drawn after the glow pass (no blotchy halos)
  const F = Math.min(W, H) * 0.6, cx = W / 2, cy = H / 2;
  const alpha = inGame() ? clamp(starSpeed / 6, 0, 1) : clamp(starSpeed / 4, 0.25, 1);
  ctx.lineWidth = Math.max(1, 1.3 * DPR);
  for (let g = 0; g < 3; g++) {
    ctx.strokeStyle = ['#ffffff', '#8fb6ff', '#ffd2fb'][g]; ctx.globalAlpha = alpha;
    ctx.beginPath();
    for (let i = g; i < stars.length; i += 3) {
      const s = stars[i]; const z1 = s.z, z0 = Math.min(30, s.z + Math.max(0.05, starSpeed * 0.035));
      const x1 = cx + s.x * F / z1, y1 = cy + s.y * F / z1, x0 = cx + s.x * F / z0, y0 = cy + s.y * F / z0;
      ctx.moveTo(x0, y0); ctx.lineTo(x1 + 0.6 * DPR, y1);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
function LW(m = 1) { return Math.max(DPR * 0.9, U * 0.19 * m); }

function drawWeb(color, laneColor, highlight = true) {
  const p = web.pts, n = web.n, segs = web.closed ? n : n;
  ctx.strokeStyle = color; ctx.lineWidth = LW(0.95);
  ctx.beginPath();
  for (let i = 0; i < segs; i++) {
    const a = p[i], b = web.closed ? p[(i + 1) % n] : p[i + 1];
    seg3(a[0], a[1], 0, b[0], b[1], 0);
    seg3(a[0], a[1], LL, b[0], b[1], LL);
  }
  const rails = web.closed ? n : n + 1;
  for (let i = 0; i < rails; i++) { const a = p[i]; seg3(a[0], a[1], 0, a[0], a[1], LL); }
  ctx.stroke();
  if (highlight && laneColor) {
    const l = player.lane, a = rail(l), b = rail(l + 1);
    ctx.strokeStyle = laneColor; ctx.lineWidth = LW(1.1);
    ctx.beginPath();
    seg3(a[0], a[1], 0, a[0], a[1], LL); seg3(b[0], b[1], 0, b[0], b[1], LL);
    seg3(a[0], a[1], 0, b[0], b[1], 0); seg3(a[0], a[1], LL, b[0], b[1], LL);
    ctx.stroke();
  }
}
// Day 2 eval: incoming-shot warning. An enemy shot in the last 35 % of the claw's own lane lights the lane's rim edge
// and the near ends of its rails red, brighter as it closes. Purely a cue: it does not change the shot.
const SHOT_WARN_Z = 0.35;
let shotWarnFrames = 0, shotWarnCues = 0;   // frames on which the warning was drawn (test hook)
function shotWarnLevel() {
  if (state !== 'play' || !player.alive) return 0;
  let w = 0; for (const s of eshots) if (!s.dead && s.lane === player.lane && s.z < SHOT_WARN_Z) w = Math.max(w, 1 - s.z / SHOT_WARN_Z);
  return w;
}
function drawShotWarn() {
  const w = shotWarnLevel(); if (w <= 0) return;
  shotWarnFrames++;
  const l = player.lane, a = rail(l), b = rail(l + 1), z = LL * 0.22;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = (0.35 + 0.55 * w) * (0.75 + 0.25 * Math.sin(T * 40));
  ctx.strokeStyle = '#ff2a2a'; ctx.lineWidth = LW(1.4 + 2.2 * w);
  ctx.shadowColor = '#ff3030'; ctx.shadowBlur = 14 * DPR * w;
  ctx.beginPath(); seg3(a[0], a[1], 0, b[0], b[1], 0); seg3(a[0], a[1], 0, a[0], a[1], z); seg3(b[0], b[1], 0, b[0], b[1], z); ctx.stroke();
  ctx.restore();
}
/* GRAB WARNING (2026-11-03). Rim grabs became the joint #1 death cause in the bot eval once JUMP took the edge off
   enemy shots (13 of 36 deaths). A grabber on the rim (flipper, pulsar, phaser, warden, or a climbing mine layer) within
   2 lanes of the claw draws pulsing orange chevrons on the rim rail it will flip over, pointing at the claw (>> = next
   lane, > = 2 lanes). In the claw's own lane the rim edge burns hot with the grab countdown. A low 'wup-wup' (+ a pad
   rumble) plays once when it reaches the next lane. It only telegraphs: shooting it in time is still the skill. */
const GRABBERS = new Set(['flipper', 'pulsar', 'phaser', 'warden', 'layer']), GRAB_WARN_LANES = 2;
let grabWarnFrames = 0, grabWarnCues = 0, grabWarnCd = 0; let pivotFrames = 0;
function isRimGrabber(e) { return !e.dead && GRABBERS.has(e.type) && e.z <= 0 && e.spawnT >= 1 && !e.ph && (e.type !== 'layer' || e.mode === 'climb'); }
function rimThreats() {
  if (state !== 'play' || !player.alive) return [];
  const out = [];
  for (const e of enemies) { if (!isRimGrabber(e)) continue; const d = laneDiff(player.lane, e.lane); if (Math.abs(d) <= GRAB_WARN_LANES) out.push({ e, d }); }
  return out;
}
let grabImminentCues = 0;
function grabWarnUpdate(dt) {
  grabWarnCd = Math.max(0, grabWarnCd - dt);
  if (state !== 'play' || !player.alive) return;
  for (const e of enemies) {
    if (!isRimGrabber(e)) { e.gwarned = false; e.gimminent = false; continue; }
    const d = Math.abs(laneDiff(player.lane, e.lane));
    if (d >= 2) { e.gwarned = false; e.gimminent = false; continue; }
    if (!e.gwarned) { e.gwarned = true; if (grabWarnCd <= 0) { grabWarnCd = 0.35; grabWarnCues++; Sound.playAt('grabwarn', threatPan(e.lane + 0.5)); } }
    // Day 11: same-lane grabbers past 40% of grabDelay get a sharper cue + haptic. Captures were the #1/#2 killer
    // after the shot charge-up (16 of ~51 deaths in the day-10 bot). The soft wup-wup alone was easy to miss.
    if (d === 0 && e.landT > 0) {
      const k = e.landT / Math.max(0.01, LP.grabDelay);
      if (k >= 0.4 && !e.gimminent) { e.gimminent = true; grabImminentCues++; Sound.playAt('grabimminent', threatPan(e.lane + 0.5)); }
      if (k < 0.25) e.gimminent = false;   // reset if they leave and return
    } else e.gimminent = false;
  }
}
function drawGrabWarn() {
  const th = rimThreats(); if (!th.length) return;
  grabWarnFrames++;
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const { e, d } of th) {
    const s = d > 0 ? -1 : 1;                       // rim direction from the grabber toward the claw
    const near = Math.abs(d) <= 1, pulse = 0.7 + 0.3 * Math.sin(T * (near ? 34 : 18));
    if (d === 0) {                                  // in the claw's lane: the grab countdown burns along the rim edge
      const k = clamp((e.landT || 0) / Math.max(0.01, LP.grabDelay), 0, 1), a = rail(e.lane), b = rail(e.lane + 1);
      const hot = k >= 0.4;                          // day 11: past 40% the whole lane flashes hard
      ctx.globalAlpha = (0.55 + 0.45 * k) * (hot ? 0.85 + 0.15 * Math.sin(T * 48) : pulse);
      ctx.strokeStyle = hot ? '#ffffff' : (k > 0.6 ? '#fff2c0' : '#ff8a1a');
      ctx.shadowColor = hot ? '#ff2200' : '#ff7a00'; ctx.shadowBlur = (hot ? 26 : 16) * DPR; ctx.lineWidth = LW(2 + 2.5 * k + (hot ? 1.5 : 0));
      ctx.beginPath(); seg3(a[0], a[1], 0, b[0], b[1], 0); ctx.stroke();
      if (hot) {                                    // second inset rim so the claw seat itself reads as "LEAVE / SHOOT"
        const inn = 0.08 * LL;
        ctx.strokeStyle = '#ff6622'; ctx.lineWidth = LW(4); ctx.globalAlpha = 0.35 + 0.25 * Math.sin(T * 48);
        ctx.beginPath(); seg3(a[0], a[1], inn, b[0], b[1], inn); ctx.stroke();
      }
      continue;
    }
    const r = s < 0 ? e.lane : e.lane + 1;          // the shared rail it will flip over
    const n = near ? 2 : 1, r0 = rail(r), r1 = rail(r + s);
    if (near && e.adjT > 0) {                       // PIVOT TELL: the rail it will swing over charges up, orange -> white-hot
      const k = clamp(e.adjT / RIM_TELL.wind, 0, 1), h = LL * (0.04 + 0.16 * k);
      ctx.globalAlpha = 0.5 + 0.5 * k; ctx.strokeStyle = k >= 1 ? '#ffffff' : (k > 0.6 ? '#ffd27a' : '#ff8a1a');
      ctx.shadowColor = '#ff5a00'; ctx.shadowBlur = (10 + 16 * k) * DPR; ctx.lineWidth = LW(2 + 2.5 * k);
      ctx.beginPath(); seg3(r0[0], r0[1], 0, r0[0], r0[1], h); ctx.stroke(); pivotFrames++;
    }
    let tx = r1[0] - r0[0], ty = r1[1] - r0[1]; const lw = Math.hypot(tx, ty) || 1; tx /= lw; ty /= lw;   // along the rim, toward the claw
    const nx = -ty, ny = tx, a = lw * 0.2, cz = LL * 0.06;   // just inside the rim, so they sit in the lane          // chevrons lie flat on the rim plane, sized to the lane
    ctx.globalAlpha = (near ? 0.95 : 0.55) * pulse; ctx.strokeStyle = '#ff8a1a'; ctx.shadowColor = '#ff6a00'; ctx.shadowBlur = (near ? 14 : 8) * DPR;
    ctx.lineWidth = LW(near ? 2.2 : 1.5);
    ctx.beginPath();
    for (let k = 0; k < n; k++) {
      const off = lw * (0.06 + 0.24 * k + 0.04 * Math.sin(T * 9)), px = r0[0] - tx * off, py = r0[1] - ty * off;   // in the grabber's lane, tips at the rail
      seg3(px - tx * a + nx * a, py - ty * a + ny * a, cz, px, py, cz); seg3(px, py, cz, px - tx * a - nx * a, py - ty * a - ny * a, cz);
    }
    ctx.stroke();
  }
  ctx.restore();
}
/* FUSEBALL RIM WARNING (2026-11-05). Bot eval day 8/9: fuseballs were ~1 in 5 deaths (9 of 47 today; 10 of 45
   yesterday), second only to shots/zaps, and unlike grabs/shots/spikes they had no on-rim telegraph. A rim fuseball
   (invulnerable; dodge only) within 2 rail-steps of the claw draws pulsing white/cyan sparks on its rail, denser when
   adjacent; on a lethal rail the rim edge burns white-hot. A bright chirp (+ pad rumble) plays once when it first comes
   within 1 rail. Jumping fuseballs that would cross the claw's lane are flagged the same way. Mid-tube fuseballs and
   grabbers are not. It only telegraphs: dodging / JUMP / a mid-jump shot is still the skill. */
const FUSE_WARN_RAILS = 2;
/* FUSEBALL LANDING WARNING (2026-11-11). Bot eval: fuseballs were the #1 killer (11 of 36 deaths; 10 of 18 for the
   average bot) and about half of those were ARRIVALS: a fuseball climbing a rail that is the claw's own lane edge
   reached the rim and killed in the same frame, with no tell at all (mid-tube fuseballs were never flagged).
   Now a fuseball climbing the last FUSE_LAND_Z of the tube on a lethal rail draws a white-hot streak up its rail to a
   pulsing landing ring on the rim and fires the fusewarn chirp, and on landing it flares for FUSE_LAND_GRACE s before
   it is lethal. Fuseballs elsewhere, and rim chases (already warned above), are unchanged. */
const FUSE_LAND_Z = 0.3, FUSE_LAND_GRACE = 0.2;
/* FUSEBALL FAIR TELL (2026-12-06). Today's same-seed bot (8 games from L1, reacting to the landing streak): fuseballs
   were again the #1 killer (24 of 56 deaths), 13 of them ARRIVALS, and 5 of those 13 had shown the landing streak for
   0.25 s or less (0.00-0.24 s). Two causes: (1) a fuseball inside the last FUSE_LAND_Z of the tube could still hop
   sideways ONTO one of the claw's rails a few frames before reaching the rim, so the streak and chirp came too late
   to react to; (2) a landing on a lethal rail with a short streak got only the 0.2 s flare. Now (1) a climbing fuseball in
   the landing stretch never hops onto a rail of the claw (it may still hop elsewhere, and still lands on the claw's rail
   if it was already climbing it, with the full streak), and (2) a landing on the claw's rail always gives at least
   FUSE_MIN_TELL s of warning in total (streak + flare): a short streak gets a longer flare. Standing on the rail still
   dies; this only makes every arrival answerable. VORTEX.fuseFair() counts blocked hops / lengthened flares. */
const FUSE_MIN_TELL = 0.55, fuseFair = { lateHops: 0, extended: 0 };
function lateHopOntoClaw(e, d) {
  if (!player.alive || e.atRim || e.mdir >= 0 || e.z > FUSE_LAND_Z + 0.05) return false;
  let t = e.rail + d; if (!web.closed && (t < 0 || t > web.n)) t = e.rail - d;   // startJump bounces off the ends of an open web
  t = wrapRail(t);
  const pl = player.lane; return t === pl || t === wrapRail(pl + 1);
}
/* FUSE DEATH SORTING (2026-12-05, diagnostics only): VORTEX.fuseArrive() lists arrival deaths ({sat: claw was on the
   lethal edge when it landed, warn: seconds of landing streak it had shown, L, spd}); VORTEX.fuseChase() splits rim
   'chase' deaths into hopon (it hopped onto the claw's edge), walkin (the claw moved onto its rail) and sat. Today's
   human-like bot (reacts to the landing streak) showed most arrivals had a full >= 0.6 s tell, so rules are unchanged. */
let fuseLandFrames = 0, fuseLandCues = 0;
function isLandingFuse(e) {
  return !e.dead && e.type === 'fuseball' && e.spawnT >= 1 && !e.atRim && !e.jumping && e.mdir < 0 && e.z <= FUSE_LAND_Z && fuseRailDist(e) === 0;
}
let fuseWarnFrames = 0, fuseWarnCues = 0, fuseWarnCd = 0;
const fuseDeaths = { arrive: 0, chase: 0, rimjump: 0 };
const fuseArrive = [], fuseChase = { hopon: 0, walkin: 0, sat: 0, hopCoiled: 0, hopUncoiled: 0 };   // hopCoiled: it coiled (HOP TELL) first; hopUncoiled: the claw moved under a hop already in the air
let gameClock = 0;
function fuseRailDist(e) {
  // fuseball kills when its rail equals the claw's left or right rim rail
  const pl = player.lane, r0 = pl, r1 = wrapRail(pl + 1);
  return Math.min(Math.abs(laneDiff(e.rail, r0)), Math.abs(laneDiff(e.rail, r1)));
}
function fuseJumpLane(e) {
  if (!e.jumping || !e.atRim) return -1;
  return e.jdir > 0 ? e.rail : wrapLane(e.rail - 1);
}
function isRimFuse(e) {
  return !e.dead && e.type === 'fuseball' && e.spawnT >= 1 && (e.atRim || (e.jumping && e.z <= 0.12));
}
function fuseThreats() {
  if (state !== 'play' || !player.alive) return [];
  const out = [];
  for (const e of enemies) {
    if (!isRimFuse(e)) continue;
    if (e.jumping) {
      const jl = fuseJumpLane(e);
      if (jl === player.lane) out.push({ e, d: 0, jump: true });
      continue;
    }
    const d = fuseRailDist(e);
    if (d <= FUSE_WARN_RAILS) out.push({ e, d, jump: false, landing: e.rimAge < FUSE_LAND_GRACE });
  }
  for (const e of enemies) if (isLandingFuse(e)) out.push({ e, d: 0, jump: false, landing: true, climbing: true });
  return out;
}
function fuseWarnUpdate(dt) {
  fuseWarnCd = Math.max(0, fuseWarnCd - dt);
  if (state !== 'play' || !player.alive) return;
  for (const e of enemies) {
    if (isLandingFuse(e)) { e.warnT = (e.warnT || 0) + dt; if (!e.fwarned) { e.fwarned = true; fuseLandCues++; if (fuseWarnCd <= 0) { fuseWarnCd = 0.4; fuseWarnCues++; Sound.playAt('fusewarn', threatPan(e.rail)); } } continue; }
    if (!isRimFuse(e)) { e.fwarned = false; continue; }
    const d = e.jumping ? (fuseJumpLane(e) === player.lane ? 0 : 99) : fuseRailDist(e);
    if (d > 1) e.fwarned = false;
    else if (!e.fwarned) { e.fwarned = true; if (fuseWarnCd <= 0) { fuseWarnCd = 0.4; fuseWarnCues++; Sound.playAt('fusewarn', threatPan(e.jumping ? fuseJumpLane(e) + 0.5 : e.rail)); } }
  }
}
function drawFuseNotch() {
  if (fuseNotch.flash <= 0 || state !== 'play') return;
  const k = fuseNotch.flash / 0.3, rp = railF(fuseNotch.rail), c = proj(rp[0], rp[1], 0), sc = scaleAt(0); if (!c || !sc) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  ctx.globalAlpha = 0.35 + 0.65 * k; ctx.strokeStyle = '#ff3b3b'; ctx.shadowColor = '#ff2a2a'; ctx.shadowBlur = 14 * DPR; ctx.lineWidth = LW(2.4);
  ctx.beginPath(); seg3(rp[0], rp[1], 0, rp[0], rp[1], LL * 0.12); ctx.stroke();
  const r = Math.max(5 * DPR, sc * 0.045) * (1.15 - 0.15 * k); ctx.beginPath(); ctx.moveTo(c[0] - r, c[1] - r); ctx.lineTo(c[0] + r, c[1] + r); ctx.moveTo(c[0] + r, c[1] - r); ctx.lineTo(c[0] - r, c[1] + r); ctx.stroke();
  ctx.restore();
}
function drawFuseWarn() {
  drawFuseNotch();
  const th = fuseThreats(); if (!th.length) return;
  fuseWarnFrames++;
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const { e, d, jump, landing, climbing } of th) {
    if (landing) {
      // white-hot streak from the climbing fuseball up its rail to a pulsing landing ring on the rim
      fuseLandFrames++;
      const rp = railF(e.rail), zf = climbing ? e.z * LL : 0, urg = climbing ? 1 - e.z / FUSE_LAND_Z : 1;
      const pl2 = 0.6 + 0.4 * Math.sin(T * (24 + 30 * urg));
      ctx.globalAlpha = 0.45 + 0.5 * pl2; ctx.strokeStyle = '#ffffff'; ctx.shadowColor = '#7fdfff'; ctx.shadowBlur = 16 * DPR;
      ctx.lineWidth = LW(1.6 + 1.6 * urg);
      if (climbing) { ctx.beginPath(); seg3(rp[0], rp[1], zf, rp[0], rp[1], 0); ctx.stroke(); }
      const c = proj(rp[0], rp[1], 0), sc = scaleAt(0);
      if (c && sc) {
        const r = Math.max(4 * DPR, sc * 0.05 * (1.4 - 0.6 * urg));
        ctx.beginPath(); ctx.arc(c[0], c[1], r, 0, Math.PI * 2); ctx.stroke();
        ctx.lineWidth = LW(1.2); ctx.strokeStyle = '#9fefff'; ctx.beginPath();
        for (let k = 0; k < 6; k++) { const an = k * Math.PI / 3 + T * 3; ctx.moveTo(c[0] + Math.cos(an) * r * 1.2, c[1] + Math.sin(an) * r * 1.2); ctx.lineTo(c[0] + Math.cos(an) * r * (1.5 + 0.4 * pl2), c[1] + Math.sin(an) * r * (1.5 + 0.4 * pl2)); }
        ctx.stroke();
      }
      if (climbing) continue;
    }
    const near = d <= 1, pulse = 0.65 + 0.35 * Math.sin(T * (near ? 40 : 22));
    const a = rail(e.rail), b = rail(e.rail + 1);
    if (d === 0) {
      ctx.globalAlpha = (0.6 + 0.4 * pulse); ctx.strokeStyle = '#ffffff'; ctx.shadowColor = '#7fdfff'; ctx.shadowBlur = 18 * DPR;
      ctx.lineWidth = LW(2.4 + (jump ? 1.2 : 0));
      ctx.beginPath(); seg3(a[0], a[1], 0, b[0], b[1], 0); ctx.stroke();
      // short radial sparks into both lanes
      let tx = b[0] - a[0], ty = b[1] - a[1]; const lw = Math.hypot(tx, ty) || 1; tx /= lw; ty /= lw; const nx = -ty, ny = tx;
      ctx.lineWidth = LW(1.4); ctx.strokeStyle = '#9fefff'; ctx.beginPath();
      for (let k = 0; k < 3; k++) {
        const u = 0.2 + 0.3 * k, px = a[0] + tx * lw * u, py = a[1] + ty * lw * u, s = lw * 0.12 * pulse;
        seg3(px, py, 0, px + nx * s, py + ny * s, LL * 0.04); seg3(px, py, 0, px - nx * s, py - ny * s, LL * 0.04);
      }
      ctx.stroke();
      continue;
    }
    // chevron-like sparks pointing along the rim toward the claw
    const toward = laneDiff(e.rail, player.lane); // sign toward claw (approx)
    const sdir = toward === 0 ? 1 : (toward > 0 ? 1 : -1);
    let tx = b[0] - a[0], ty = b[1] - a[1]; const lw = Math.hypot(tx, ty) || 1; tx /= lw; ty /= lw;
    if (sdir < 0) { tx = -tx; ty = -ty; }
    const nx = -ty, ny = tx, n = near ? 2 : 1, cz = LL * 0.05;
    ctx.globalAlpha = (near ? 0.95 : 0.55) * pulse; ctx.strokeStyle = '#dffffa'; ctx.shadowColor = '#5adfff';
    ctx.shadowBlur = (near ? 14 : 8) * DPR; ctx.lineWidth = LW(near ? 2.0 : 1.4);
    ctx.beginPath();
    for (let k = 0; k < n; k++) {
      const off = lw * (0.15 + 0.28 * k), px = (a[0] + b[0]) / 2 - tx * (off - lw * 0.2), py = (a[1] + b[1]) / 2 - ty * (off - lw * 0.2);
      const a2 = lw * 0.18;
      seg3(px - tx * a2 + nx * a2, py - ty * a2 + ny * a2, cz, px, py, cz);
      seg3(px, py, cz, px - tx * a2 - nx * a2, py - ty * a2 - ny * a2, cz);
    }
    ctx.stroke();
  }
  ctx.restore();
}
/* PULSAR ZAP CUE (2026-11-05). Bot eval: pulsar zaps tied enemy shots for #1 death cause (12 of 47). The lane already
   flashes white, but nothing beeped the way a shot or grab does, so a player staring at the claw could miss it. When
   a pulsar in the claw's own lane enters the lethal pulse window a rising buzz plays once per pulse (throttled), and
   the tip names it. Visual telegraph unchanged; stepping aside / JUMP is still the skill. */
let zapWarnCues = 0, zapWarnCd = 0, zapWarnArmed = false;
function zapWarnUpdate(dt) {
  zapWarnCd = Math.max(0, zapWarnCd - dt);
  if (state !== 'play' || !player.alive) { zapWarnArmed = false; return; }
  let threat = false;
  for (const e of enemies) {
    if (e.dead || e.type !== 'pulsar' || e.flipping || e.cold || e.spawnT < 1) continue;
    if (e.lane === player.lane && e.z < 0.8 && pulseAmt > 0) { threat = true; break; }
  }
  if (!threat) { zapWarnArmed = false; zapCharge.prog = 0; zapCharge.armed = false; return; }
  if (!pulsing) {   // charging: warn at the START of the charge, not when it is already lethal
    zapCharge.prog = Math.min(1, pulseAmt / 0.6);
    if (!zapCharge.armed) { zapCharge.armed = true; zapCharge.cues++; zapCharge.startT = pulseT; zapCharge.safe = pulsarSafeDir(); Sound.play('zapcharge'); }
  } else { if (zapCharge.armed && zapCharge.startT >= 0) { if (zapCharge.lead.length > 30) zapCharge.lead.shift(); zapCharge.lead.push(+(pulseT - zapCharge.startT).toFixed(3)); zapCharge.startT = -1; } zapCharge.prog = 1; }
  if (pulsing && !zapWarnArmed && zapWarnCd <= 0) {
    zapWarnArmed = true; zapWarnCd = 0.55; zapWarnCues++; Sound.play('zapwarn');
  }
  if (!pulsing) zapWarnArmed = false;
}
// nearest lane (−1 / +1) without a charging pulsar; 0 if none within 3 steps
function pulsarSafeDir() {
  const N = web.n, bad = l => enemies.some(e => !e.dead && e.type === 'pulsar' && !e.flipping && e.spawnT >= 1 && e.lane === l && e.z < 0.8);
  for (let d = 1; d <= 3; d++) for (const s of [-1, 1]) { let l = player.lane + s * d; if (web.closed) l = (l + N) % N; else if (l < 0 || l >= N) continue; if (!bad(l)) return s; }
  return 0;
}
function drawZapCharge() {
  if (state !== 'play' || !player.alive || zapCharge.prog <= 0 || !zapCharge.armed) return;
  const a = rail(player.lane), b = rail(player.lane + 1), k = zapCharge.prog, mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const col = pulsing ? '#ffffff' : k > 0.7 ? '#fff7b0' : '#ffe81a';
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 14 * DPR; ctx.lineWidth = LW(3.2);
  ctx.globalAlpha = 0.65 + 0.35 * Math.sin(T * (20 + 40 * k));
  ctx.beginPath();   // charge bar fills in from both rails toward the middle of the claw's rim segment
  seg3(a[0], a[1], 0, lerp(a[0], mid[0], k), lerp(a[1], mid[1], k), 0); seg3(b[0], b[1], 0, lerp(b[0], mid[0], k), lerp(b[1], mid[1], k), 0);
  ctx.stroke(); ctx.restore();
  const dir = zapCharge.safe = pulsarSafeDir();
  if (dir) {   // the nearest pulsar-free neighbour lane lights green on the rim, like the warp spike guide
    let l = player.lane + dir; if (web.closed) l = (l + web.n) % web.n;
    const c = rail(l), d = rail(l + 1);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#2bff4c'; ctx.shadowColor = '#2bff4c'; ctx.shadowBlur = 12 * DPR; ctx.lineWidth = LW(2.6);
    ctx.globalAlpha = 0.55 + 0.35 * Math.sin(T * 18); ctx.beginPath(); seg3(c[0], c[1], 0, d[0], d[1], 0); ctx.stroke(); ctx.restore();
  }
  const p = proj(mid[0], mid[1], 0); if (!p) return;
  zapCharge.label = dir ? 'STEP ASIDE' : 'JUMP!'; zapCharge.drawn++;
  const o = proj(0, 0, 0); let dx = 0, dy = -1; if (o) { const L0 = Math.hypot(p[0] - o[0], p[1] - o[1]) || 1; dx = (p[0] - o[0]) / L0; dy = (p[1] - o[1]) / L0; }
  const lx = clamp(p[0] + dx * U * 12, U * 10, W - U * 10), ly = clamp(p[1] + dy * U * 6, U * 4, H - U * 4);   // outside the rim, clear of the claw
  text(zapCharge.label, lx, ly, U * 1.8, col, 'center', 0.7 + 0.3 * Math.sin(T * 25));
}

function drawPulseLanes() {
  if (pulseAmt <= 0) return;
  for (const e of enemies) {
    if (e.type !== 'pulsar' || e.flipping || e.spawnT < 1) continue;
    const a = rail(e.lane), b = rail(e.lane + 1), z = e.z * LL, live = pulsing && !e.cold;
    ctx.globalAlpha = live ? (0.6 + 0.4 * Math.sin(T * 60)) : e.cold ? 0.18 : pulseAmt * 0.6;
    ctx.strokeStyle = live ? '#ffffff' : pal.pulsar; ctx.lineWidth = LW(live ? 1.8 : 1.2);
    ctx.beginPath(); seg3(a[0], a[1], 0, a[0], a[1], z); seg3(b[0], b[1], 0, b[0], b[1], z); seg3(a[0], a[1], 0, b[0], b[1], 0);
    if (live) { // electrified zigzag down the lane
      const N = 14; let prev = null;
      for (let k = 0; k <= N; k++) { const t = k / N, u = (k % 2 ? 0.25 : 0.75) + rand(-0.08, 0.08); const pt = proj(lerp(a[0], b[0], u), lerp(a[1], b[1], u), z * t); if (!pt) continue; if (prev) { ctx.moveTo(prev[0], prev[1]); ctx.lineTo(pt[0], pt[1]); } prev = pt; }
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
/* Day 47 (2026-12-13): LIVING WEB. The tube was a static wireframe in play; the music (Day 44: threat-reactive) had no
   picture. Now a faint cross-section ring of the web leaves the rim on every quarter-note beat of the level soundtrack and
   sinks down the tube (2 beats, easing out), the bar's downbeat ring brighter. The segment across the claw's lane is drawn
   in the lane colour, so the claw's lane reads as a lit runway. The rings follow the same danger score as the music: calm
   = dim web colour; as rim threats close in they brighten and run hot red, so a muted player (Tesla, phone on silent)
   still sees the swell. Beat clock: the scheduled Web Audio track (bpm/step/nextT) when music is running, else a visual
   clock at the level's bpm. Purely visual, never changes play. Off with ?pulse=0 and with prefers-reduced-motion. */
const WEB_PULSE_ON = params.get('pulse') !== '0' && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const webPulse = { frames: 0, rings: 0, beat: -1, beats: 0, src: '', hot: 0 };
function webPulseClock() {
  const ac = Sound.ac, tr = Music.track;
  if (ac && tr && Music.timer && Music.cur > 0) { webPulse.src = 'music'; return (Music.step + (ac.currentTime - Music.nextT) / tr.s16) / 4; }
  const bpm = tr ? tr.bpm : Music.makeTrack(Math.max(1, level)).bpm; webPulse.src = 'clock'; return T * bpm / 60;
}
function drawWebPulse() {
  if (!WEB_PULSE_ON || paused || !(state === 'play' || state === 'zoom')) return;
  const q = webPulseClock(); if (!isFinite(q)) return;
  const bi = Math.floor(q), fr = q - bi;
  if (bi !== webPulse.beat) { webPulse.beat = bi; webPulse.beats++; }
  const heat = Music.heat || 0, hot = clamp((heat - 0.35) / 0.5, 0, 1); webPulse.hot = hot;
  const n = web.n, segs = web.closed ? n : n - 1, pl = player.lane, drawLane = state === 'play' && player.alive;
  webPulse.frames++;
  for (let k = 0; k < 2; k++) {
    const age = (fr + k) / 2;                       // 0 at the beat, 1 two beats later
    const z = LL * (1 - Math.pow(1 - age, 2)) * 0.92, down = ((bi - k) % 4 + 4) % 4 === 0;
    const a = (1 - age) * (1 - age) * (down ? 1.5 : 1) * (0.22 + 0.4 * heat);
    if (a < 0.01) continue;
    webPulse.rings++;
    ctx.lineWidth = LW(down ? 1.25 : 0.9);
    for (const [col, w] of [[pal.web, 1 - hot], ['#ff3a2a', hot]]) {
      if (w <= 0.01) continue;
      ctx.globalAlpha = clamp(a * w, 0, 1); ctx.strokeStyle = col; ctx.beginPath();
      for (let i = 0; i < segs; i++) { if (drawLane && i === pl) continue; const p0 = rail(i), p1 = rail(i + 1); seg3(p0[0], p0[1], z, p1[0], p1[1], z); }
      ctx.stroke();
    }
    if (drawLane) { const p0 = rail(pl), p1 = rail(pl + 1); ctx.globalAlpha = clamp(a * 1.6, 0, 1); ctx.strokeStyle = pal.lane; ctx.lineWidth = LW(down ? 1.5 : 1.1); ctx.beginPath(); seg3(p0[0], p0[1], z, p1[0], p1[1], z); ctx.stroke(); }
  }
  ctx.globalAlpha = 1;
}
/* WARP SPIKE GUIDE (2026-11-04). Daily bot eval: about 1 death in 9 was a spike hit in the warp, right after clearing
   the level ("since 0"), the most deflating way to lose a life, and the only cue was a generic AVOID SPIKES line. Now,
   while you fly the warp, the spike in the claw's lane burns red-hot and pulses faster as its tip gets closer, a
   parking-sensor blip rises in pitch and rate (plus a light rumble on pads / Android), and the nearest spike-free lane on
   each side lights green so you know which way to steer. Steering or shooting the spike down are both still on you;
   nothing is removed. Not shown in the BONUS WARP gate round (it has no spikes). */
const SPIKE_GUIDE = { minGap: 0.07, maxGap: 0.4, far: 0.75 };
const spikeGuide = { ahead: false, dz: 0, lane: -1, frames: 0, beeps: 0, next: 0, steered: 0, wasLane: -1, safe: [], tipShown: false };
function spikeTip(l) { const s = spikes[l]; return s > 0.02 ? 1 - s : null; }
function spikeSafeLanes() {
  const out = [], me = player.lane;
  for (const dir of [-1, 1]) for (let d = 1; d <= Math.floor(web.n / 2); d++) {
    let l = me + dir * d; if (web.closed) l = wrapLane(l); else if (l < 0 || l >= web.n) break;
    const tip = spikeTip(l); if (tip === null || tip <= player.z) { out.push(l); break; }
  }
  return out;
}
function spikeGuideUpdate(dt) {
  const G = spikeGuide, live = state === 'warp' && warp && !warp.bonus && player.alive;
  const tip = live ? spikeTip(player.lane) : null, ahead = tip !== null && tip > player.z;
  if (!ahead) {
    if (G.ahead && live && player.lane !== G.wasLane) G.steered++;   // left a spiked lane in time
    G.ahead = false; G.dz = 0; G.lane = -1; G.next = 0; G.safe = []; return;
  }
  G.dz = tip - player.z; G.lane = player.lane; G.wasLane = player.lane; G.safe = spikeSafeLanes();
  if (!G.ahead && !G.tipShown) { G.tipShown = true; msg('SPIKE AHEAD! STEER TO A GREEN LANE', 2.4, 0.36, '#ff6a4a', 2.1); }
  G.ahead = true;
  G.next -= dt;
  if (G.next <= 0) { const k = 1 - clamp(G.dz / SPIKE_GUIDE.far, 0, 1); Sound.spikeBeep(k); G.beeps++; G.next = lerp(SPIKE_GUIDE.maxGap, SPIKE_GUIDE.minGap, k); }
}
function drawSpikeGuide() {
  const G = spikeGuide; if (!G.ahead || state !== 'warp' || G.lane < 0) return;
  G.frames++;
  const k = 1 - clamp(G.dz / SPIKE_GUIDE.far, 0, 1), pulse = 0.6 + 0.4 * Math.sin(T * (14 + 40 * k));
  const m = laneMid(G.lane), tz = (G.dz + player.z) * LL;
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  // the spike in your lane: red-hot core, white-hot as it closes
  ctx.globalAlpha = 0.55 + 0.45 * pulse; ctx.strokeStyle = k > 0.7 ? '#ffe0d0' : '#ff3a2a'; ctx.shadowColor = '#ff2a10'; ctx.shadowBlur = (10 + 14 * k) * DPR;
  ctx.lineWidth = LW(2.2 + 2.2 * k); ctx.beginPath(); seg3(m[0], m[1], LL, m[0], m[1], tz); ctx.stroke();
  const p = proj(m[0], m[1], tz); if (p) { const r = Math.max(3 * DPR, scaleAt(tz) * (0.03 + 0.03 * k)); ctx.fillStyle = '#fff'; ctx.globalAlpha = pulse; ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, TAU); ctx.fill(); }
  // the nearest clear lane each way: green rails just ahead of the claw
  const z0 = player.z * LL + LL * 0.02, z1 = Math.min(LL, z0 + LL * 0.35);
  ctx.strokeStyle = '#3dff8a'; ctx.shadowColor = '#00ff66'; ctx.shadowBlur = 10 * DPR; ctx.lineWidth = LW(2.6); ctx.globalAlpha = 0.75 + 0.25 * Math.sin(T * 10);
  ctx.beginPath();
  for (const l of G.safe) { const a = rail(l), b = rail(l + 1); seg3(a[0], a[1], z0, a[0], a[1], z1); seg3(b[0], b[1], z0, b[0], b[1], z1); seg3(a[0], a[1], z0, b[0], b[1], z0); }
  ctx.stroke();
  ctx.restore();
}
function drawSpikes() {
  ctx.strokeStyle = pal.spike; ctx.lineWidth = LW(1.15);
  ctx.beginPath();
  const tips = [];
  for (let i = 0; i < web.n; i++) {
    const s = spikes[i]; if (s <= 0) continue;
    const m = laneMid(i); seg3(m[0], m[1], LL, m[0], m[1], (1 - s) * LL);
    tips.push([m, (1 - s) * LL]);
  }
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  const hot = tube.hint && state === 'play', k = hot ? 1 + 0.9 * (0.5 + 0.5 * Math.sin(performance.now() / 95)) : 1;
  if (hot) { ctx.save(); ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 10 * DPR * k; }
  for (const [m, zw] of tips) { const p = proj(m[0], m[1], zw); if (p) { const r = Math.max(1.5 * DPR, scaleAt(zw) * 0.018) * k; ctx.fillRect(p[0] - r, p[1] - r, r * 2, r * 2); } }
  if (hot) ctx.restore();
}
const FLIPPER = [[0, -0.032], [1, 0.032], [1, -0.032], [0, 0.032]];
const FLIPPER_IN = [[0.2, 0], [0.5, -0.016], [0.8, 0], [0.5, 0.016]];
const TANKER = [[0.06, 0], [0.5, -0.05], [0.94, 0], [0.5, 0.05]];
const TANKER_IN = [[0.28, 0], [0.5, -0.028], [0.72, 0], [0.5, 0.028]];
const CLAW = [[0, 0], [0.2, 0.3], [0.5, 0.44], [0.8, 0.3], [1, 0], [0.74, 0.17], [0.6, 0.09], [0.4, 0.09], [0.26, 0.17]];
function drawSpiral(cx, cy, R, color, spin) {
  ctx.strokeStyle = color; ctx.beginPath();
  const N = 26;
  for (let k = 0; k <= N; k++) { const t = k / N, a = spin + t * TAU * 2.2, r = R * t; const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.85; k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
  ctx.stroke();
}
function laneWidthPx(l, zw) { const a = rail(l), b = rail(l + 1); return Math.hypot(b[0] - a[0], b[1] - a[1]) * scaleAt(zw); }
function drawFuseLock(e, p, R) {
  fuseLock.frames++;
  const lane = fuseOpenLane(e), near = Math.abs(laneDiff(lane, player.lane)) <= 1, k = (e.jt - FUSE_OPEN[0]) / (FUSE_OPEN[1] - FUSE_OPEN[0]);
  const snap = 1 + 0.6 * Math.max(0, 1 - k * 5), r = R * 1.35 * snap, b = r * 0.45;
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  // the lane it is crossing: a faint floor glow from its depth up to the rim, so you know where to aim
  const m = laneMid(lane); ctx.globalAlpha = near ? 0.35 : 0.18; ctx.strokeStyle = '#7dffea'; ctx.shadowColor = '#2affd5'; ctx.shadowBlur = 10 * DPR;
  ctx.lineWidth = LW(near ? 2.4 : 1.4); ctx.beginPath(); seg3(m[0], m[1], e.z * LL, m[0], m[1], 0); ctx.stroke();
  // lock-on brackets
  ctx.globalAlpha = (near ? 1 : 0.7) * (0.75 + 0.25 * Math.sin(T * 50)); ctx.lineWidth = LW(near ? 2.2 : 1.5); ctx.shadowBlur = 14 * DPR;
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    ctx.beginPath(); ctx.moveTo(p[0] + sx * r, p[1] + sy * (r - b)); ctx.lineTo(p[0] + sx * r, p[1] + sy * r); ctx.lineTo(p[0] + sx * (r - b), p[1] + sy * r); ctx.stroke();
  }
  ctx.restore();
}
function drawFuse(cx, cy, R, t) {
  const cols = ['#ff2a2a', '#ffe81a', '#2bff4c', '#3e9bff', '#ff47e6'];
  for (let i = 0; i < 5; i++) {
    ctx.strokeStyle = cols[i]; ctx.beginPath(); ctx.moveTo(cx, cy);
    const base = i / 5 * TAU + t * 1.7;
    for (let k = 1; k <= 5; k++) { const r = R * k / 5, a = base + Math.sin(t * 9 + i * 1.7 + k) * 0.55 + k * 0.32; ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
    ctx.stroke();
  }
}
function drawEnemy(e) {
  const sp = e.spawnT < 1 ? easeOut3(e.spawnT) : 1;
  ctx.lineWidth = LW(1.15);
  if (e.type === 'flipper' || e.type === 'tanker' || e.type === 'pulsar') {
    const [A, B] = spanOf(e);
    const z = Math.max(e.z, e.type === 'tanker' ? 0.05 : 0.034);
    e = Object.assign({}, e, { z });
    ctx.strokeStyle = pal[e.type]; ctx.beginPath();
    if (e.type === 'flipper') { shape(A, B, e.z, FLIPPER, true, sp); shape(A, B, e.z, FLIPPER_IN, true, sp); }
    else if (e.type === 'tanker') {
      shape(A, B, e.z, TANKER, true, sp); shape(A, B, e.z, TANKER_IN, true, sp);
      ctx.stroke(); ctx.beginPath();
      ctx.strokeStyle = e.cargo === 'pulsar' ? pal.pulsar : e.cargo === 'fuseball' ? '#ffffff' : pal.flipper;
      if (e.cargo === 'pulsar') shape(A, B, e.z, [[0.36, 0], [0.43, -0.014], [0.5, 0.014], [0.57, -0.014], [0.64, 0]], false, sp);
      else if (e.cargo === 'fuseball') { shape(A, B, e.z, [[0.4, -0.012], [0.6, 0.012]], false, sp); shape(A, B, e.z, [[0.4, 0.012], [0.6, -0.012]], false, sp); }
      else shape(A, B, e.z, [[0.38, -0.01], [0.62, 0.01], [0.62, -0.01], [0.38, 0.01]], true, sp);
    } else {
      const amp = 0.012 + 0.03 * pulseAmt, pts = [];
      for (let k = 0; k <= 8; k++) pts.push([k / 8, k === 0 || k === 8 ? 0 : (k % 2 ? -amp : amp)]);
      if (pulsing && !e.cold) ctx.strokeStyle = Math.sin(T * 50) > 0 ? '#ffffff' : pal.pulsar;
      shape(A, B, e.z, pts, false, sp);
    }
    ctx.stroke();
  } else if (e.type === 'spiker') {
    const m = laneMid(e.lane), p = proj(m[0], m[1], e.z * LL); if (!p) return;
    drawSpiral(p[0], p[1], laneWidthPx(e.lane, e.z * LL) * 0.36 * sp, pal.spiker, -T * 7 + e.phase);
  } else if (e.type === 'fuseball') {
    const c = centerOf(e), p = proj(c[0], c[1], c[2]); if (!p) return;
    const lw = laneWidthPx(wrapLane(Math.floor(e.rail)), c[2]);
    drawFuse(p[0], p[1], lw * 0.42 * sp, T + e.phase);
    if (fuseOpen(e)) drawFuseLock(e, p, lw * 0.42 * sp);
  } else if (NEWE[e.type]) drawNewEnemy(e, sp);
}
const PHASER = [[0, 0], [0.25, -0.034], [0.5, 0], [0.75, -0.034], [1, 0], [0.75, 0.034], [0.5, 0], [0.25, 0.034]];
const PHASER_IN = [[0.4, 0], [0.5, -0.012], [0.6, 0], [0.5, 0.012]];
const WARDEN = [[0.16, 0.004], [0.3, -0.03], [0.7, -0.03], [0.84, 0.004], [0.7, 0.04], [0.3, 0.04]];
const WARDEN_IN = [[0.38, 0.004], [0.5, -0.012], [0.62, 0.004], [0.5, 0.02]];
const LAYER = [[0.08, 0.01], [0.3, -0.026], [0.7, -0.026], [0.92, 0.01], [0.72, 0.034], [0.28, 0.034]];
const LAYER_LEGS = [[[0.24, 0.026], [0.12, 0.06]], [[0.42, 0.034], [0.38, 0.07]], [[0.58, 0.034], [0.62, 0.07]], [[0.76, 0.026], [0.88, 0.06]]];
function drawStar(x, y, R, spin, n, inner) {
  ctx.beginPath();
  for (let k = 0; k <= n * 2; k++) { const a = spin + k * Math.PI / n, r = k % 2 ? R * inner : R; const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r; k ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
  ctx.stroke();
}
function drawNewEnemy(e, sp) {
  const d = NEWE[e.type];
  if (e.type === 'phaser') {
    const flick = e.ph ? (e.ph === 'gone' ? 0 : e.ph === 'out' ? 1 - e.phT / 0.16 : e.phT / 0.14) : 1;
    const z = Math.max(e.z, 0.034);
    if (e.ph === 'gone' || e.ph === 'out') {   // ghost telegraph at the destination lane
      const g = e.ph === 'gone' ? 0.35 + 0.45 * (Math.sin(T * 60) > 0 ? 1 : 0.4) * (e.phT / e.goneDur) : 0.2;
      ctx.globalAlpha = g; ctx.strokeStyle = d.ghost; ctx.setLineDash([U * 0.6, U * 0.5]); ctx.beginPath();
      shape(rail(e.tgt), rail(e.tgt + 1), z, PHASER, true, 0.9); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    if (flick <= 0.02) return;
    const [A, B] = spanOf(e);
    ctx.globalAlpha = e.ph ? flick * (0.6 + 0.4 * Math.random()) : 1;
    ctx.strokeStyle = d.col; ctx.beginPath();
    const su = sp * (e.ph ? 0.4 + 0.6 * flick : 1);
    shape(A, B, z, PHASER, true, su); shape(A, B, z, PHASER_IN, true, su); ctx.stroke();
    if (e.ph) { ctx.strokeStyle = '#ffffff'; ctx.beginPath(); shape(A, B, z, [[0, 0], [1, 0]], false, 1.2 - flick * 0.4); ctx.stroke(); }
    ctx.globalAlpha = 1;
  } else if (e.type === 'warden') {
    const [A, B] = spanOf(e), z = Math.max(e.z, 0.045);
    const venting = e.vent > 0;
    ctx.strokeStyle = d.col; ctx.beginPath(); shape(A, B, z, WARDEN, true, sp); ctx.stroke();
    ctx.strokeStyle = venting ? (Math.sin(T * 70) > 0 ? '#ffffff' : '#ff3a3a') : d.col; ctx.beginPath(); shape(A, B, z, WARDEN_IN, true, sp); ctx.stroke();
    if (e.shield > 0 && e.z > 0) {
      // shield: one curved bar per remaining hit, in front of the body; swings aside while flipping, opens while venting
      const open = e.flipping ? 0.5 : venting ? Math.min(1, (0.55 - e.vent) / 0.12) * 0.7 : 0;
      ctx.strokeStyle = e.hitT > 0 ? '#ffffff' : d.shield; ctx.globalAlpha = open ? 0.45 : 1;
      ctx.beginPath();
      for (let k = 0; k < e.shield; k++) {
        const dz = -0.036 - k * 0.011, w = 0.46 - k * 0.04;
        const L = [[0.5 - w, dz + 0.012], [0.5 - w * 0.5, dz], [0.5 - w * 0.12 - open * 0.3, dz - 0.002]];
        const R = [[0.5 + w * 0.12 + open * 0.3, dz - 0.002], [0.5 + w * 0.5, dz], [0.5 + w, dz + 0.012]];
        shape(A, B, z, L, false, sp); shape(A, B, z, R, false, sp);
      }
      ctx.stroke(); ctx.globalAlpha = 1;
    }
  } else if (e.type === 'spark') {
    const c = centerOf(e), p = proj(c[0], c[1], c[2]); if (!p) return;
    const lw = laneWidthPx(e.lane, c[2]), R = lw * 0.3 * sp;
    // trail: where it was a moment ago (shows its lateral momentum)
    const q = railF(web.closed ? ((e.x - e.vx * 0.12) % web.n + web.n) % web.n : clamp(e.x - e.vx * 0.12, 0, web.n)), pq = proj(q[0], q[1], c[2] + 0.12 * LL);
    if (pq) { ctx.globalAlpha = 0.5; ctx.strokeStyle = d.core; ctx.beginPath(); ctx.moveTo(pq[0], pq[1]); ctx.lineTo(p[0], p[1]); ctx.stroke(); ctx.globalAlpha = 1; }
    ctx.strokeStyle = d.col; drawStar(p[0], p[1], R, T * 9 + e.phase, 4, 0.28);
    ctx.strokeStyle = e.z < 0.3 && Math.sin(T * 50) > 0 ? '#ffffff' : d.core; drawStar(p[0], p[1], R * 0.62, -T * 13, 4, 0.35);
    ctx.lineWidth = LW(0.8); ctx.beginPath();
    for (let k = 0; k < 3; k++) { const a = Math.random() * TAU; ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0] + Math.cos(a) * R * 0.6, p[1] + Math.sin(a) * R * 0.6); ctx.lineTo(p[0] + Math.cos(a + 0.5) * R * 1.15, p[1] + Math.sin(a + 0.5) * R * 1.15); }
    ctx.stroke();
  } else if (e.type === 'layer') {
    const [A, B] = spanOf(e), z = Math.max(e.z, 0.04);
    ctx.strokeStyle = d.col; ctx.beginPath(); shape(A, B, z, LAYER, true, sp);
    const wig = Math.sin(T * 14 + e.phase) * 0.008;
    for (const [a, b] of LAYER_LEGS) shape(A, B, z, [a, [b[0], b[1] + wig]], false, sp);
    ctx.stroke();
    ctx.strokeStyle = e.dropCd < 0.35 && e.mode === 'crawl' ? '#ffffff' : d.mine; ctx.beginPath();
    shape(A, B, z, [[0.44, 0.004], [0.5, -0.01], [0.56, 0.004], [0.5, 0.018]], true, sp); ctx.stroke();
  }
}
function drawMines() {
  if (!mines.length) return;
  const col = NEWE.layer.mine;
  ctx.lineWidth = LW(1);
  for (const m of mines) {
    if (!m.armed) {
      const c = laneMid(m.lane), zw = m.z * LL, p = proj(c[0], c[1], zw); if (!p) continue;
      const R = Math.max(2, laneWidthPx(m.lane, zw) * 0.17);
      ctx.strokeStyle = Math.sin(T * 20 + m.lane) > 0 ? col : '#ffffff'; ctx.beginPath();
      ctx.moveTo(p[0], p[1] - R); ctx.lineTo(p[0] + R, p[1]); ctx.lineTo(p[0], p[1] + R); ctx.lineTo(p[0] - R, p[1]); ctx.closePath();
      for (let k = 0; k < 4; k++) { const a = T * 3 + k * TAU / 4 + 0.785; ctx.moveTo(p[0] + Math.cos(a) * R * 0.7, p[1] + Math.sin(a) * R * 0.7); ctx.lineTo(p[0] + Math.cos(a) * R * 1.4, p[1] + Math.sin(a) * R * 1.4); }
      ctx.stroke();
    } else {
      // armed: a crackling gate across the lane mouth and a short fence down the rails
      const blink = m.life < 1.5 ? (Math.sin(T * 40) > 0 ? 1 : 0.25) : 1;
      ctx.globalAlpha = blink * (m.bump > 0 ? 1 : 0.85); ctx.strokeStyle = m.bump > 0 ? '#ffffff' : col;
      const A = rail(m.lane), B = rail(m.lane + 1);
      ctx.beginPath();
      shape(A, B, 0, [[0, 0], [1, 0.07], [1, 0], [0, 0.07]], true);
      const jag = [];
      for (let k = 0; k <= 6; k++) jag.push([k / 6, 0.035 + (k % 2 ? 1 : -1) * 0.02 * Math.random()]);
      shape(A, B, 0, jag, false);
      ctx.stroke(); ctx.globalAlpha = 1;
    }
  }
}
function drawShards() {
  if (!shards.length) return;
  // batch by colour and 4 alpha levels: a few stroke() calls for hundreds of fragments
  const groups = new Map();
  for (const s of shards) {
    const q = Math.min(3, Math.floor(s.t / s.dur * 4)), key = s.c + q;
    let g = groups.get(key); if (!g) { g = { c: s.c, a: 1 - q * 0.26, list: [] }; groups.set(key, g); }
    g.list.push(s);
  }
  ctx.lineWidth = LW(0.9);
  for (const g of groups.values()) {
    ctx.strokeStyle = g.c; ctx.globalAlpha = g.a; ctx.beginPath();
    for (const s of g.list) {
      const dx = Math.cos(s.a) * s.len, dy = Math.sin(s.a) * s.len;
      const p0 = proj(s.x - dx, s.y - dy, s.z), p1 = proj(s.x + dx, s.y + dy, s.z + dx * 0.5); if (!p0 || !p1) continue;
      ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
function jagLine(x0, y0, x1, y1, n, amp) {
  const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
  ctx.moveTo(x0, y0);
  for (let k = 1; k < n; k++) { const t = k / n, o = (Math.random() * 2 - 1) * amp; ctx.lineTo(x0 + dx * t + nx * o, y0 + dy * t + ny * o); }
  ctx.lineTo(x1, y1);
}
function drawBolts() {
  if (!bolts.length) return;
  for (const b of bolts) {
    const p0 = proj(b.a[0], b.a[1], b.a[2]), p1 = proj(b.b[0], b.b[1], b.b[2]); if (!p0 || !p1) continue;
    const k = b.t / b.dur, l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
    ctx.globalAlpha = 1 - k * k;
    ctx.lineWidth = LW(1.4); ctx.strokeStyle = '#7df9ff'; ctx.beginPath(); jagLine(p0[0], p0[1], p1[0], p1[1], 9, l * 0.06); ctx.stroke();
    ctx.lineWidth = LW(0.7); ctx.strokeStyle = '#ffffff'; ctx.beginPath(); jagLine(p0[0], p0[1], p1[0], p1[1], 7, l * 0.035); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
// superzapper burst, drawn in the 3D scene (arcs, crackle, chromatic tube ring) and in screen space (chromatic shockwave)
function drawZapFx() {
  if (!zfx) return;
  const t = zfx.t, big = zfx.big, head = Math.min(1, t / 0.34), fade = t < 0.5 ? 1 : Math.max(0, 1 - (t - 0.5) / 0.7);
  if (fade <= 0) return;
  const nR = web.closed ? web.n : web.n + 1, cols = ['#ffffff', '#7df9ff', '#ff6af0'];
  const seg = IS_MOBILE ? 10 : 16;
  ctx.lineWidth = LW(big ? 1.3 : 0.9);
  for (let c = 0; c < 3; c++) {
    ctx.strokeStyle = cols[c]; ctx.globalAlpha = fade * (big ? 1 : 0.6) * (t > 0.34 && Math.random() < 0.3 ? 0.3 : 1);
    ctx.beginPath();
    for (let i = c; i < nR; i += 3) {
      const r = rail(i), zEnd = head * LL;
      let first = true;
      for (let k = 0; k <= seg; k++) {
        const zw = zEnd * k / seg, s = scaleAt(zw), j = k && k < seg ? (Math.random() * 2 - 1) * 0.035 * (big ? 1 : 0.6) : 0;
        const p = proj(r[0], r[1], zw); if (!p || !s) break;
        const x = p[0] + j * s, y = p[1] + (Math.random() * 2 - 1) * 0.035 * s * (k && k < seg ? 1 : 0);
        if (first) { ctx.moveTo(x, y); first = false; } else ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  }
  // rim crackle (jagged ring around the mouth of the tube) and a bright head ring racing to the far end
  ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = fade * 0.9; ctx.beginPath();
  for (let i = 0; i < web.n; i++) { const a = rail(i), b = rail(i + 1); const pa = proj(a[0], a[1], 0), pb = proj(b[0], b[1], 0); if (pa && pb) jagLine(pa[0], pa[1], pb[0], pb[1], 4, U * 0.9); }
  ctx.stroke();
  // chromatic tube-ring shockwave: the web's cross-section racing down the tube, split into R / G / B depths
  const zs = Math.min(1.2, t / 0.55) * LL;
  if (t < 0.7) {
    const rgb = ['#ff2848', '#28ff6a', '#3a6bff'];
    ctx.lineWidth = LW(big ? 2.2 : 1.4);
    for (let c = 0; c < 3; c++) {
      ctx.strokeStyle = rgb[c]; ctx.globalAlpha = (1 - t / 0.7) * (big ? 1 : 0.6); ctx.beginPath();
      const zw = zs + (c - 1) * 0.12 * (1 + t * 2);
      let first = true;
      for (let i = 0; i <= (web.closed ? web.n : web.n); i++) { const r = rail(i), p = proj(r[0], r[1], Math.max(0, zw)); if (!p) continue; if (first) { ctx.moveTo(p[0], p[1]); first = false; } else ctx.lineTo(p[0], p[1]); }
      if (web.closed) ctx.closePath();
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}
function drawZapScreen() {
  if (!zfx || !zfx.big || zfx.t > 0.75) return;
  const k = zfx.t / 0.75, c = proj(0, 0, 0) || [W / 2, H / 2], R = easeOut3(k) * Math.hypot(W, H) * 0.75, rgb = ['#ff2848', '#28ff6a', '#3a6bff'];
  ctx.lineWidth = Math.max(1, U * 1.1 * (1 - k));
  for (let i = 0; i < 3; i++) {
    ctx.strokeStyle = rgb[i]; ctx.globalAlpha = (1 - k) * 0.9;
    ctx.beginPath(); ctx.arc(c[0], c[1], Math.max(1, R + (i - 1) * U * (1.2 + 3 * k)), 0, TAU); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
function guideIcon(k, x, y, s) {
  ctx.lineWidth = LW(1); const d = NEWE[k];
  const poly = (pts, close) => { ctx.beginPath(); pts.forEach(([u, v], i) => { const px = x + (u - 0.5) * s * 2, py = y + v * s * 12; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }); if (close) ctx.closePath(); ctx.stroke(); };
  ctx.strokeStyle = d.col;
  if (k === 'phaser') { poly(PHASER, true); ctx.globalAlpha = 0.4; ctx.setLineDash([U * 0.5, U * 0.4]); const x0 = x; x += s * 2.4; poly(PHASER, true); x = x0; ctx.setLineDash([]); ctx.globalAlpha = 1; }
  else if (k === 'warden') { poly(WARDEN, true); ctx.strokeStyle = d.shield; poly([[0.05, -0.024], [0.3, -0.036], [0.7, -0.036], [0.95, -0.024]], false); }
  else if (k === 'spark') { drawStar(x, y, s * 0.6, T * 9, 4, 0.28); ctx.strokeStyle = d.core; drawStar(x, y, s * 0.36, -T * 13, 4, 0.35); }
  else { poly(LAYER, true); for (const [a, b] of LAYER_LEGS) poly([a, b], false); ctx.strokeStyle = d.mine; const R = s * 0.22, my = y + s * 1.1; ctx.beginPath(); ctx.moveTo(x, my - R); ctx.lineTo(x + R, my); ctx.lineTo(x, my + R); ctx.lineTo(x - R, my); ctx.closePath(); ctx.stroke(); }
}
function drawShots() {
  drawPincers();
  drawSpirals();
  drawShotCharge();
  // enemy shots
  ctx.lineWidth = LW(1);
  for (const s of eshots) {
    const m = laneMid(s.lane), zw = s.z * LL, p = proj(m[0], m[1], zw); if (!p) continue;
    const R = Math.max(2, laneWidthPx(s.lane, zw) * 0.16);
    ctx.strokeStyle = pal.eshot; ctx.beginPath();
    for (let k = 0; k < 4; k++) { const a = s.spin + k * TAU / 4; ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0] + Math.cos(a) * R, p[1] + Math.sin(a) * R); }
    ctx.stroke();
    ctx.fillStyle = '#ff6af0';
    for (let k = 0; k < 4; k++) { const a = s.spin + (k + 0.5) * TAU / 4; ctx.fillRect(p[0] + Math.cos(a) * R * 0.8 - 1.5 * DPR, p[1] + Math.sin(a) * R * 0.8 - 1.5 * DPR, 3 * DPR, 3 * DPR); }
  }
  // player shots
  ctx.strokeStyle = '#7df9ff'; ctx.lineWidth = LW(1.6); ctx.beginPath();   // particle laser: bright streaks
  for (const s of pshots) {
    if (!s.laser) continue;
    const m = laneMid(s.lane), p0 = proj(m[0], m[1], s.z * LL), p1 = proj(m[0], m[1], Math.max(0, s.z - 0.07) * LL); if (!p0 || !p1) continue;
    ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p0[0], p0[1]);
  }
  ctx.stroke(); ctx.lineWidth = LW(1);
  ctx.strokeStyle = pal.shot; ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  for (const s of pshots) {
    const m = laneMid(s.lane), zw = s.z * LL, p = proj(m[0], m[1], zw); if (!p) continue;
    const R = Math.max(1.5, laneWidthPx(s.lane, zw) * 0.11);
    ctx.moveTo(p[0], p[1] - R); ctx.lineTo(p[0] + R, p[1]); ctx.lineTo(p[0], p[1] + R); ctx.lineTo(p[0] - R, p[1]); ctx.closePath();
  }
  ctx.stroke();
  for (const s of pshots) { const m = laneMid(s.lane), p = proj(m[0], m[1], s.z * LL); if (p) { ctx.fillStyle = s.hot ? '#ff9a3d' : '#ffffff'; ctx.fillRect(p[0] - 1.2 * DPR, p[1] - 1.2 * DPR, 2.4 * DPR, 2.4 * DPR); } }
}
function clawPoints(f, zw, lean = 0, lift = 0) {
  const E0 = railF(f), E1 = railF(f + 1), n = inwardF(f + 0.5 - 0.5);
  const len = Math.hypot(E1[0] - E0[0], E1[1] - E0[1]);
  const out = [];
  for (const [u0, w0] of CLAW) {
    // lean: slide the claw's peak toward one rail and tilt it (taller on the leaning side)
    const u = clamp(u0 + lean * (0.04 + 0.19 * w0 / 0.44) * (1 - Math.abs(u0 - 0.5) * 0.9), 0, 1);
    const w = w0 * (1 + lean * (u0 - 0.5) * 0.5);
    const x = E0[0] + (E1[0] - E0[0]) * u + n[0] * (w - lift) * len, y = E0[1] + (E1[1] - E0[1]) * u + n[1] * (w - lift) * len;
    const p = proj(x, y, zw + w * 0.22); if (!p) return null; out.push(p);
  }
  return out;
}
function drawPups() {
  for (const p of pups) {
    const m = laneMid(p.lane), zw = p.z * LL, q = proj(m[0], m[1], zw); if (!q) continue;
    if (p.rimT > PUP.rimWait - 0.9 && Math.floor(p.rimT * 12) % 2) continue;   // blinks before it fizzles
    const R = Math.max(3 * DPR, laneWidthPx(p.lane, zw) * 0.3) * (1 + 0.12 * Math.sin(p.t * 9));
    ctx.lineWidth = LW(1.2);
    for (let k = 0; k < 2; k++) {
      const a0 = p.spin * (k ? -1 : 1) + k * Math.PI / 4;
      ctx.strokeStyle = k ? '#b6ffd2' : '#3dff8a'; ctx.beginPath();
      for (let i = 0; i <= 4; i++) { const a = a0 + i * TAU / 4, r = k ? R * 0.62 : R; i ? ctx.lineTo(q[0] + Math.cos(a) * r, q[1] + Math.sin(a) * r) : ctx.moveTo(q[0] + Math.cos(a) * r, q[1] + Math.sin(a) * r); }
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff'; ctx.fillRect(q[0] - 1.5 * DPR, q[1] - 1.5 * DPR, 3 * DPR, 3 * DPR);
    if (p.z <= 0) {   // on the rim: a beacon line pointing at it from the claw's side of the screen
      ctx.globalAlpha = 0.35 + 0.25 * Math.sin(p.t * 14); ctx.strokeStyle = '#3dff8a'; ctx.beginPath(); ctx.arc(q[0], q[1], R * 1.7, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
    }
  }
}
// BONUS WARP gates: a glowing frame across the gate's lane, racing up the tube; the next gate also lights its lane's rim edge.
function drawBonusGates() {
  const b = state === 'warp' && warp && warp.bonus; if (!b) return;
  let next = null; for (const g of b.gates) if (!g.res) { next = g; break; }
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = b.gates.length - 1; i >= 0; i--) {
    const g = b.gates[i], z = (g.at - b.t) / BONUS.travel;
    if (!g.res && (z > 1 || z < -0.02)) continue;
    if (g.res && g.fx > 0.45) continue;
    const A = rail(g.lane), B = rail(g.lane + 1), zw = Math.max(0, z) * LL, d = LL * 0.045, isNext = g === next;
    const col = g.res > 0 ? '#ffffff' : g.res < 0 ? '#ff3a3a' : isNext ? '#7dffcf' : '#3dff8a';
    const fade = g.res ? 1 - g.fx / 0.45 : Math.min(1, (1 - z) * 4);
    ctx.globalAlpha = fade * (isNext ? 0.9 + 0.1 * Math.sin(T * 30) : 0.6);
    ctx.strokeStyle = col; ctx.lineWidth = LW(isNext ? 2.2 : 1.4); ctx.shadowColor = col; ctx.shadowBlur = (isNext ? 16 : 8) * DPR;
    const zb = g.res ? zw - g.fx * LL * 0.4 : zw;   // a passed gate flies on past the claw
    ctx.beginPath(); seg3(A[0], A[1], zb, B[0], B[1], zb); seg3(A[0], A[1], zb + d, B[0], B[1], zb + d); seg3(A[0], A[1], zb, A[0], A[1], zb + d); seg3(B[0], B[1], zb, B[0], B[1], zb + d); ctx.stroke();
    // inner diamond so the gate reads as a ring you fly through
    const m = laneMid(g.lane), c = proj(m[0], m[1], zb + d / 2);
    if (c) { const R = laneWidthPx(g.lane, zb) * 0.22; ctx.beginPath(); ctx.moveTo(c[0], c[1] - R); ctx.lineTo(c[0] + R, c[1]); ctx.lineTo(c[0], c[1] + R); ctx.lineTo(c[0] - R, c[1]); ctx.closePath(); ctx.stroke(); }
  }
  if (next) {   // rim cue for the next gate, brighter as it closes
    const z = clamp((next.at - b.t) / BONUS.travel, 0, 1), A = rail(next.lane), B = rail(next.lane + 1);
    ctx.globalAlpha = 0.25 + 0.6 * (1 - z); ctx.strokeStyle = '#7dffcf'; ctx.lineWidth = LW(1.2 + 1.8 * (1 - z)); ctx.shadowBlur = 10 * DPR;
    ctx.beginPath(); seg3(A[0], A[1], 0, B[0], B[1], 0); ctx.stroke();
  }
  ctx.restore();
}
function drawDroid() {
  const d = power.droid; if (!d || !(state === 'play' || state === 'zoom' || state === 'warp')) return;
  const c = railF(d.pos), zw = (0.035 + Math.sin(T * 5) * 0.01) * LL, q = proj(c[0], c[1], zw); if (!q) return;
  const R = Math.max(4 * DPR, laneWidthPx(Math.floor(d.pos), 0) * 0.3), a = T * 7;
  ctx.lineWidth = LW(1.1); ctx.strokeStyle = '#ffb02e'; ctx.beginPath();
  ctx.moveTo(q[0], q[1] - R); ctx.lineTo(q[0] + R * 0.8, q[1]); ctx.lineTo(q[0], q[1] + R * 0.55); ctx.lineTo(q[0] - R * 0.8, q[1]); ctx.closePath(); ctx.fillStyle = 'rgba(255,176,46,0.28)'; ctx.fill(); ctx.stroke();
  ctx.fillStyle = Math.floor(T * 8) % 2 ? '#ff3a2a' : '#fff3c4'; ctx.fillRect(q[0] - 1.5 * DPR, q[1] - 1.5 * DPR, 3 * DPR, 3 * DPR);
  ctx.strokeStyle = '#fff3c4'; ctx.beginPath();
  for (let k = 0; k < 2; k++) { const b = a + k * Math.PI; ctx.moveTo(q[0] - Math.cos(b) * R * 1.3, q[1] - R * 1.1 - Math.sin(b) * R * 0.25); ctx.lineTo(q[0] + Math.cos(b) * R * 1.3, q[1] - R * 1.1 + Math.sin(b) * R * 0.25); }
  ctx.stroke();
}
function drawClaw() {
  const jh = state === 'play' ? jumpH() : 0;
  if (jh > 0) {   // JUMP: a dim shadow stays on the rim, the claw springs up and out toward the viewer
    const sh = clawPoints(player.vis, 0, player.lean);
    if (sh) { ctx.globalAlpha = 0.28 * (1 - jh * 0.5); ctx.strokeStyle = pal.claw; ctx.lineWidth = LW(1); ctx.beginPath(); sh.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.stroke(); ctx.globalAlpha = 1; }
  }
  const pts = clawPoints(player.vis, player.z * LL - jh * JUMP_P.h * 0.12, player.lean, jh * JUMP_P.h * 0.22); if (!pts) return;
  if (jh > 0) {   // thrust trail between rim and claw
    const tip = pts[2], base = clawPoints(player.vis, 0, player.lean);
    if (base) { const g = ctx.createLinearGradient(base[2][0], base[2][1], tip[0], tip[1]); g.addColorStop(0, 'rgba(61,255,138,0)'); g.addColorStop(1, 'rgba(61,255,138,0.7)'); ctx.strokeStyle = g; ctx.lineWidth = LW(2.2); ctx.beginPath(); ctx.moveTo(base[2][0], base[2][1]); ctx.lineTo(tip[0], tip[1]); ctx.stroke(); }
  }
  ctx.strokeStyle = jh > 0 ? '#b6ffd2' : pal.claw; ctx.lineWidth = LW(1.35 + jh * 0.5);
  ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath();
  ctx.moveTo(pts[2][0], pts[2][1]); ctx.lineTo(pts[7][0], pts[7][1]); ctx.moveTo(pts[2][0], pts[2][1]); ctx.lineTo(pts[6][0], pts[6][1]);
  ctx.stroke();
  // barrel heat (2026-11-09): the claw glows orange as heat builds; overheated = pulsing red-orange with heat shimmer
  const hk = state === 'play' ? clamp(((player.heat || 0) - 2.5) / (FIRE.max - 2.5), 0, 1) : 0;
  if (hk > 0 || player.overheat) {
    const a = player.overheat ? 0.65 + 0.25 * Math.sin(T * 26) : hk * 0.7;
    ctx.save(); ctx.globalAlpha = clamp(a, 0, 1); ctx.strokeStyle = player.overheat ? '#ff5a2a' : '#ff9a3d'; ctx.lineWidth = LW(2.6);
    ctx.shadowColor = '#ff6a1a'; ctx.shadowBlur = 10 * DPR * (player.overheat ? 1.4 : hk);
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.stroke();
    if (player.overheat) { ctx.globalAlpha = 0.6; ctx.fillStyle = '#ffb36a'; for (let i = 0; i < 3; i++) { const q = pts[(i * 3 + Math.floor(T * 12)) % pts.length], up = ((T * 2.3 + i * 0.33) % 1); ctx.fillRect(q[0] - DPR, q[1] - up * 14 * DPR, 2 * DPR, 2 * DPR); } }
    ctx.restore();
  }
  if (graceT > 0 && state === 'play') {   // break-free: magenta shield shimmer while the 0.9 s grace lasts
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = clamp(graceT / BREAK_FREE_GRACE, 0, 1) * (0.55 + 0.35 * Math.sin(T * 40));
    ctx.strokeStyle = '#ff47e6'; ctx.lineWidth = LW(3); ctx.shadowColor = '#ff47e6'; ctx.shadowBlur = 14 * DPR;
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.stroke();
    ctx.restore();
  }
}
function drawBreakFreeHint() {
  const c = clawWorld(), p = proj(c[0], c[1], c[2]); if (!p) return;
  const k = player.z / BREAK_FREE_Z, R = (10 + 18 * (1 - k)) * DPR * (1 + 0.15 * Math.sin(T * 30));
  const col = zapUses === 1 ? '#ffe81a' : '#ff47e6';   // yellow = this break-free spends the last zap
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.85 - 0.5 * k; ctx.strokeStyle = col; ctx.lineWidth = LW(2);
  ctx.shadowColor = col; ctx.shadowBlur = 12 * DPR;
  ctx.beginPath(); ctx.arc(p[0], p[1], R, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - k)); ctx.stroke();   // the ring drains as the window closes
  ctx.restore();
}
function drawFx() {
  for (const f of fx) {
    const p = proj(f.x, f.y, f.zw); if (!p) continue;
    const k = f.t / f.dur, s = scaleAt(f.zw), R = f.size * s * (0.25 + 1.1 * easeOut3(k));
    ctx.globalAlpha = 1 - k * k; ctx.lineWidth = LW(f.big ? 1.6 : 1.1);
    for (let i = 0; i < f.rays; i++) {
      const a = f.seed + i / f.rays * TAU + (i % 2) * 0.15, r0 = R * (f.big ? 0.15 + 0.5 * k : 0.3 + 0.4 * k), r1 = R * (i % 2 ? 0.7 : 1);
      ctx.strokeStyle = f.colors[(i + Math.floor(f.t * 30)) % f.colors.length];
      ctx.beginPath(); ctx.moveTo(p[0] + Math.cos(a) * r0, p[1] + Math.sin(a) * r0); ctx.lineTo(p[0] + Math.cos(a) * r1, p[1] + Math.sin(a) * r1); ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}
function drawClawIcon(x, y, w, color) {
  ctx.strokeStyle = color; ctx.lineWidth = LW(0.9); ctx.beginPath();
  CLAW.forEach(([u, v], i) => { const px = x + u * w, py = y - v * w; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }); ctx.closePath(); ctx.stroke();
}
function drawHUD() {
  const sz = U * 3.6, lx = SA.l + U * 3, ty = SA.t;
  text(String(score), lx, ty + U * 2.4, sz, pal.claw === '#ffe81a' ? '#3cf6ff' : pal.claw, 'left');
  for (let i = 0; i < Math.min(lives - (inGame() ? 1 : 0), 7); i++) drawClawIcon(lx + i * U * 4.2, ty + U * 10, U * 3.4, pal.claw);
  const hi = Math.max(score, hiscores[0] ? hiscores[0][1] : 0);
  text(String(hi), W / 2, ty + U * 2.4, U * 2.4, '#ffffff', 'center');
  text('LEVEL ' + level, W / 2, ty + U * 5.6, U * 1.7, pal.web === '#1a2140' ? '#5c6ab0' : pal.web, 'center');
  const zx = W - SA.r - U * 3;
  text('ZAP', zx - U * 6.5, ty + U * 2.4, U * 1.7, '#ffffff', 'right', 0.85);
  for (let i = 0; i < 2; i++) {
    const on = zapUses <= i; ctx.globalAlpha = on ? 1 : 0.25; ctx.strokeStyle = on ? '#ff47e6' : '#888'; ctx.lineWidth = LW(1);
    const cx = zx - U * 4.6 + i * U * 2.6, cy = ty + U * 3.25, r = U * 0.9;
    ctx.beginPath(); for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } ctx.stroke();
  }
  if (zrc && inGame()) {   // ZAP RECHARGE meter: ZRC.need cyan segments under the zap pips
    const full = zrc.meter >= ZRC.need, spent = zrc.levelRefills >= ZRC.perLevel, sw = U * 5.2 / ZRC.need, y0 = ty + U * 4.9, x0 = zx - U * 5.9;
    ctx.lineWidth = Math.max(1, U * 0.55); ctx.lineCap = 'round';
    for (let i = 0; i < ZRC.need; i++) {
      const on = i < zrc.meter; ctx.globalAlpha = on ? (full ? 0.65 + 0.35 * Math.sin(T * 9) : 0.95) : 0.22;
      ctx.strokeStyle = on ? (full && !spent ? '#ffffff' : '#5adfff') : '#5a6a80';
      ctx.beginPath(); ctx.moveTo(x0 + i * sw + sw * 0.18, y0); ctx.lineTo(x0 + (i + 1) * sw - sw * 0.18, y0); ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.lineCap = 'butt';
  }
  ctx.globalAlpha = 1;
  if (Sound.muted && !touch.on) text('SOUND OFF  M', W - U * 3, H - U * 3.2, U * 1.3, '#888', 'right', 0.8);
  if (invincible) text('INVINCIBLE', zx, ty + U * 6.2, U * 1.3, '#f0f', 'right');
  if (inGame() && (power.laser || power.droid || power.jump)) text([power.laser ? 'LASER' : '', power.jump ? 'JUMP' : '', power.droid ? 'DROID' : ''].filter(Boolean).join(' + '), zx, ty + U * 8.4, U * 1.4, '#3dff8a', 'right', 0.9);
  if (inGame() && tokens > 0) { ctx.lineWidth = LW(1); for (let i = 0; i < BONUS.need; i++) { const cx = zx - U * 0.9 - (BONUS.need - 1 - i) * U * 2.2, cy = ty + U * 12.6, r = U * 0.75; ctx.globalAlpha = i < tokens ? 1 : 0.3; ctx.strokeStyle = '#7dffcf'; ctx.beginPath(); ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy); ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r, cy); ctx.closePath(); ctx.stroke(); if (i < tokens) { ctx.fillStyle = 'rgba(125,255,207,0.45)'; ctx.fill(); } } ctx.globalAlpha = 1; text('WARP', zx - U * 7.6, ty + U * 13.1, U * 1.2, '#7dffcf', 'right', 0.8); }
  if (state === 'warp' && warp && warp.bonus) { const b = warp.bonus; text('BONUS WARP  ' + b.passed + '/' + b.gates.length + (b.streak >= 4 ? '  x' + bonusMult(b.streak) : ''), W / 2, ty + U * 9.6, U * 2.2, '#7dffcf', 'center', 0.95); }
  if (inGame() && power.jump) { const ready = !airborne() && jump.cd <= 0, k = ready ? 1 : airborne() ? 0 : 1 - jump.cd / JUMP_P.cd;
    ctx.globalAlpha = 0.85; ctx.strokeStyle = '#3dff8a'; ctx.lineWidth = LW(1); ctx.strokeRect(zx - U * 9, ty + U * 10.4, U * 9, U * 0.6);
    ctx.fillStyle = ready ? '#3dff8a' : 'rgba(61,255,138,0.45)'; ctx.fillRect(zx - U * 9, ty + U * 10.4, U * 9 * k, U * 0.6); ctx.globalAlpha = 1; }
}
/* Day 22 (2026-11-18): MESSAGES CLEAR OF THE TOUCH CONTROLS. In portrait the touch control deck (MODE, AUTO / full screen /
   sound / pause bar, ZAP, spinner knob, FIRE) starts at ~67 % of the screen height on every phone (iPhone SE 667 px and an
   iPhone 14's 664 px Safari viewport alike), but centre messages sit at 58-81 %: WAVE: <NAME> + its tip, TAP ZAP TO BREAK
   FREE / USES YOUR LAST ZAP, POWER-UPS LOST, jump / power-up tips were drawn over the buttons and the knob, half hidden at
   the moment they matter most. Now, on touch portrait screens, the band from MSG_Y0 down is squeezed so the lowest slot
   (MSG_Y1) ends above the deck. Order, spacing ratios and text size are kept; desktop and landscape are unchanged. */
const MSG_Y0 = 0.35, MSG_Y1 = 0.84;
let msgDrawn = [];
function msgBand() {
  if (!touch.on || W >= H || !touch.ctrlTop) return null;
  const lim = touch.ctrlTop * DPR - U * 1.5, y0 = H * MSG_Y0, y1 = H * MSG_Y1;
  return lim < y1 && lim > y0 ? { y0, k: (lim - y0) / (y1 - y0), lim } : null;
}
function msgCentreY(y, band) { const py = H * y; return band && py > band.y0 ? band.y0 + (py - band.y0) * band.k : py; }
function drawMsgs() {
  const band = msgBand(); msgDrawn = [];
  for (const m of msgs) {
    const a = m.t < 0.15 ? m.t / 0.15 : m.t > m.dur - 0.4 ? (m.dur - m.t) / 0.4 : 1, sz = U * m.size, top = msgCentreY(m.y, band) - sz / 2;
    text(m.text, W / 2, top, sz, m.color, 'center', clamp(a, 0, 1));
    msgDrawn.push({ text: m.text, top, bottom: top + sz, size: sz });
  }
}
function drawGameScene() {
  let webColor = pal.web;
  if (zap.flash > 0) webColor = RAINBOW[Math.floor(T * 40) % RAINBOW.length];
  const showClaw = state === 'play' || state === 'warp' || (state === 'zoom' && zoom.t > 0.78) || (state === 'dying' && !death.exploded);
  drawWeb(webColor, showClaw && state !== 'dying' ? pal.lane : null, true);
  drawWebPulse();
  drawHuntFuse();
  drawPulseLanes();
  drawZapCharge();
  drawShotWarn();
  drawGrabWarn();
  drawRimFlash(); drawZrcRing();
  drawChainRings();
  drawChainSight();
  drawFuseWarn(); drawFuseHopTell();
  drawBonusGates();
  drawSpikes();
  drawSpikeGuide();
  drawMines();
  for (const e of enemies) drawEnemy(e);
  drawZapSight();
  drawSurgeMarks();
  drawPups();
  drawShots();
  if (showClaw) drawClaw();
  if (canBreakFree()) drawBreakFreeHint();
  drawKillCam();
  drawDroid();
  drawFx();
  drawShards();
  drawZapFx();
  drawBolts();
}

/* ---------- screens ---------- */
function drawTitleLogo(cy, size) {
  const t = 'VORTEX';
  const jitter = Math.sin(T * 2) * U * 0.15;
  text(t, W / 2 + U * 0.5, cy + U * 0.5, size, '#36e6ff', 'center', 0.55, size * 0.07);
  text(t, W / 2 + jitter, cy, size, '#ff47e6', 'center', 1, size * 0.075);
}
function drawAttract() {
  drawStars();
  // rotating web backdrop
  const w = WEBS[attract.web];
  const saveWeb = web, savePal = pal; web = w; pal = PALETTES[Math.floor(attract.t / 80) % 4];
  view = computeView(w, [W * 0.1, H * 0.12, W * 0.9, H * 0.98]);
  const local = (attract.t % 5) / 5;
  camZ = local < 0.15 ? -10 * (1 - easeOut3(local / 0.15)) : local > 0.9 ? (local - 0.9) / 0.1 * 4.8 : 0;
  rot = w.closed ? attract.t * 0.25 : 0;
  ctx.globalAlpha = 0.38; drawWeb(pal.web, null, false); ctx.globalAlpha = 1;
  rot = 0; camZ = 0; web = saveWeb; pal = savePal;
  // panel
  const size = Math.min(U * 16, W / 7.5);
  drawTitleLogo(H * 0.12, size);
  text('A VECTOR TUBE SHOOTER', W / 2, H * 0.12 + size * 1.25, U * 1.9, '#ffe81a', 'center');
  if (attract.mode === 0) {
    const rows = touch.on ? [['RIM', 'DRAG ALONG THE TUBE RIM'], ['KNOB', 'DRAG OR CIRCLE TO SPIN'], ['FIRE', 'HOLD THE FIRE PAD'], ['AUTO', 'SMART AUTO-FIRE ' + (touch.auto ? '(ON)' : '(OFF)')], ['ZAP', 'SUPERZAPPER'], ['MODE', 'SPINNER OR ARROWS'], ['SOUND', 'HOLD = ANNOUNCER ' + (Voice.on ? '(ON)' : '(OFF)')]] : [['MOUSE', 'POINT AT THE RIM, CLICK FIRE'], ['← →', 'MOVE CLAW  (HOLD = FASTER)'], ['SPACE', 'FIRE  (HOLD FOR RAPID FIRE)'], ['ENTER', 'SUPERZAPPER  (RIGHT CLICK)'], ['PAD', 'L STICK SPIN, R POINT, A FIRE'], ['F', 'SMART AUTOFIRE  ' + (autofire ? '(ON)' : '(OFF)')], ['P', 'PAUSE'], ['M', 'SOUND + MUSIC ON / OFF'], ['H', 'PAD RUMBLE  ' + (Haptics.on ? '(ON)' : '(OFF)')], ['V', 'ANNOUNCER  ' + (Voice.on ? '(ON)' : '(OFF)')]];
    const top = H * 0.44, lh = U * 3.6, cs = U * 1.9;
    text('CONTROLS', W / 2, top - lh * 1.4, U * 2.4, '#36e6ff', 'center');
    rows.forEach(([k, d], i) => { text(k, W / 2 - U * 2, top + i * lh, cs, '#ffe81a', 'right'); text(d, W / 2 + U * 2, top + i * lh, cs, '#ffffff', 'left'); });
  } else if (attract.mode === 2) {
    // enemy guide: the four v4 enemies, drawn live, with their counter-play
    const top = H * 0.42, lh = Math.min(U * 9, H * 0.11), cs = U * 1.75;
    text('KNOW YOUR ENEMY', W / 2, top - U * 5, U * 2.4, '#36e6ff', 'center');
    const keys = ['phaser', 'warden', 'spark', 'layer'];
    keys.forEach((k, i) => {
      const d = NEWE[k], y = top + i * lh, x0 = W / 2 - U * 36;
      guideIcon(k, x0 + U * 4, y + U * 1.4, U * 3.4);
      text(d.name + '  L' + d.intro + '+  ' + d.pts, x0 + U * 10, y, cs * 1.15, d.col, 'left');
      text(d.tip, x0 + U * 10, y + U * 2.9, cs * 0.82, '#ffffff', 'left', 0.9);
    });
  } else {
    const top = H * 0.42, lh = U * 3.7, cs = U * 2.3;
    text('HIGH SCORES', W / 2, top - lh * 1.5, U * 2.8, '#36e6ff', 'center');
    hiscores.slice(0, 10).forEach((h, i) => {
      const c = i === 0 ? '#ffe81a' : '#ffffff';
      text((i + 1) + '.', W / 2 - U * 15, top + i * lh, cs, '#ff47e6', 'right');
      text(h[0], W / 2 - U * 12, top + i * lh, cs, c, 'left');
      text(String(h[1]), W / 2 + U * 10, top + i * lh, cs, c, 'right');
      text('L' + h[2], W / 2 + U * 17, top + i * lh, cs * 0.8, '#7fa0ff', 'right');
    });
  }
  if (Math.floor(T * 2) % 2 === 0) text(touch.on ? 'TAP TO START' : 'PRESS SPACE OR ENTER TO START', W / 2, H * 0.9 - SA.b * 0.5, U * 2.8, '#ff47e6', 'center');
  text('(C) 2026 BEHRAM ARCADE', W / 2, H * 0.955 - SA.b * 0.7, U * 1.3, '#6a78c0', 'center');
  if (Sound.muted && !touch.on) text('SOUND OFF  M', W - U * 3, H - U * 3.2, U * 1.3, '#888', 'right', 0.8);
}
const selRects = [];   // level boxes on RATE YOURSELF (canvas px), for tap selection
function drawSelect() {
  drawStars();
  text('RATE YOURSELF', W / 2, H * 0.1, U * 5, '#ff2a2a', 'center');
  text(touch.on ? 'TAP OR SWIPE TO CHOOSE A LEVEL   TAP START' : '← → TO CHOOSE A STARTING LEVEL   SPACE / ENTER TO START', W / 2, H * 0.1 + U * 7.5, U * 1.6, '#36e6ff', 'center');
  selRects.length = 0;
  const vis = 5, half = 2;
  let first = clamp(select.idx - half, 0, LADDER.length - vis);
  // narrow (portrait) screens: shrink the boxes so the LEVEL / HOLE / BONUS labels stay on screen
  const lab = U * 10, room = W - SA.l - SA.r - U * 2;
  let bw = Math.min(U * 18, W * 0.17), total = vis * bw * 1.12 - bw * 0.12, x0 = W / 2 - total / 2;
  if (x0 - lab < SA.l + U) { bw = Math.min(bw, (room - lab) / (vis * 1.12 - 0.12)); total = vis * bw * 1.12 - bw * 0.12; x0 = SA.l + U + lab + (room - lab - total) / 2; }
  const gap = bw * 0.12, top = H * 0.33, bh = bw * 1.25;
  text('LEVEL', x0 - U * 2, top + U * 1.2, U * 1.7, '#ffe81a', 'right');
  text('HOLE', x0 - U * 2, top + bh * 0.45, U * 1.7, '#ffe81a', 'right');
  text('BONUS', x0 - U * 2, top + bh - U * 2.2, U * 1.7, '#ffe81a', 'right');
  const saveWeb = web, savePal = pal, saveView = view;
  for (let i = 0; i < vis; i++) {
    const idx = first + i, [L, bonus] = LADDER[idx], x = x0 + i * (bw + gap);
    const sel = idx === select.idx;
    const pw = PALETTES[Math.floor((L - 1) / 16) % PALETTES.length];
    selRects.push([x, top - U * 0.8, bw, bh + U * 1.6, idx]);
    if (sel) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = LW(1.3 + 0.4 * Math.sin(T * 8)); ctx.strokeRect(x, top - U * 0.8, bw, bh + U * 1.6); }
    text(String(L), x + bw / 2, top + U * 0.6, U * 2.6, sel ? '#ffffff' : '#36e6ff', 'center');
    web = WEBS[(L - 1) % 16]; pal = pw; camZ = 0; rot = 0;
    view = computeView(web, [x + bw * 0.14, top + U * 5, x + bw * 0.86, top + bh - U * 5]);
    drawWeb(pw.web === '#1a2140' ? '#3a4680' : pw.web, null, false);
    text(String(bonus), x + bw / 2, top + bh - U * 2.6, U * 1.7, sel ? '#ffffff' : '#2bff4c', 'center');
  }
  web = saveWeb; pal = savePal; view = saveView;
  text('NOVICE', x0, top + bh + U * 4, U * 1.8, '#ff47e6', 'left');
  text('EXPERT', x0 + total, top + bh + U * 4, U * 1.8, '#ff47e6', 'right');
  // ladder overview bar
  const by = top + bh + U * 9, bx0 = x0, bx1 = x0 + total;
  ctx.strokeStyle = '#3a4680'; ctx.lineWidth = LW(0.8); ctx.beginPath(); ctx.moveTo(bx0, by); ctx.lineTo(bx1, by); ctx.stroke();
  const px = lerp(bx0, bx1, select.idx / (LADDER.length - 1));
  ctx.strokeStyle = '#ffe81a'; ctx.lineWidth = LW(1.4); ctx.beginPath(); ctx.moveTo(px, by - U); ctx.lineTo(px, by + U); ctx.stroke();
  const yb = touch.on && touch.ctrlTop ? Math.min(H, touch.ctrlTop * DPR) : H;   // touch portrait: stay above the START / arrow buttons
  text('TIME ' + Math.max(0, Math.ceil(select.t)), W / 2, Math.min(H * 0.86, yb - U * 9), U * 2.6, '#ffffff', 'center');
  text('HIGHER STARTS EARN THE BONUS WHEN THAT LEVEL IS CLEARED', W / 2, Math.min(H * 0.93, yb - U * 4), U * 1.3, '#6a78c0', 'center');
}
function drawContinue() {
  drawStars();
  const left = Math.max(0, Math.ceil(CONT_SEC - cont.t)), frac = 1 - (cont.t % 1), pulse = 0.75 + 0.25 * Math.sin(T * 8);
  text('CONTINUE?', W / 2, H * 0.2, U * 6, '#ff2a2a', 'center', pulse);
  text(String(left), W / 2, H * 0.44, U * (9 + 4 * frac), left <= 3 ? '#ff47e6' : '#ffe81a', 'center', 0.55 + 0.45 * frac);
  const r = U * 11, a0 = -Math.PI / 2, a1 = a0 + Math.PI * 2 * Math.max(0, 1 - cont.t / CONT_SEC);   // ring drains with the countdown
  ctx.strokeStyle = left <= 3 ? '#ff47e6' : '#36e6ff'; ctx.lineWidth = LW(1.6); ctx.beginPath(); ctx.arc(W / 2, H * 0.44, r, a0, a1); ctx.stroke();
  text('LEVEL ' + cont.level + '   3 LIVES   SCORE STARTS AT 0', W / 2, H * 0.66, U * 2.1, '#2bff4c', 'center');
  text(touch.on ? 'TAP TO CONTINUE' : 'FIRE / SPACE / ENTER TO CONTINUE   ESC TO QUIT', W / 2, H * 0.74, U * 1.7, '#ffffff', 'center');
  if (cont.used) text('CONTINUES USED ' + cont.used, W / 2, H * 0.81, U * 1.4, '#888', 'center');
}
function drawInitials() {
  drawStars();
  const H = touch.on && touch.kbTop ? Math.min(canvas.height, touch.kbTop * DPR) : canvas.height;   // touch: fit above the letter pad
  text('GREAT SCORE!', W / 2, H * 0.16, U * 5, '#ff47e6', 'center');
  text(String(score), W / 2, H * 0.28, U * 3.6, '#ffe81a', 'center');
  text('ENTER YOUR INITIALS', W / 2, H * 0.4, U * 2.6, '#36e6ff', 'center');
  const cs = U * 7, gap = U * 3, total = 3 * cs + 2 * gap, x0 = W / 2 - total / 2;
  for (let i = 0; i < 3; i++) {
    const x = x0 + i * (cs + gap), on = i === initials.pos;
    text(initials.chars[i], x + cs / 2, H * 0.5, cs, on ? '#ffffff' : '#ffe81a', 'center', on ? 0.75 + 0.25 * Math.sin(T * 10) : 1);
    ctx.strokeStyle = on ? '#ff47e6' : '#3a4680'; ctx.lineWidth = LW(1.2); ctx.beginPath(); ctx.moveTo(x, H * 0.5 + cs * 1.25); ctx.lineTo(x + cs, H * 0.5 + cs * 1.25); ctx.stroke();
  }
  text(touch.on ? 'TAP LETTERS OR ↑ ↓   OK TO CONFIRM' : '↑ ↓ OR TYPE TO CHANGE   ENTER TO CONFIRM', W / 2, H * 0.76, U * 1.7, '#ffffff', 'center');
  text('RANK ' + (initials.rank + 1), W / 2, H * 0.83, U * 2, '#2bff4c', 'center');
}
// Glow. Built from a progressive half-size downsample chain (each step is an exact 2:1 box
// filter, so thin lines never alias into dotted/ghosted copies), blurred at two small levels and
// added back faintly. The full-resolution strokes are left untouched, so the crisp core stays on top.
// Browsers without ctx.filter (Safari) get an equivalent multi-tap blur instead of unblurred
// upscaled copies -- that fallback was what smeared and ghosted text on Safari.
const mips = [];
let glowA = null, glowB = null;
function mkCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); return { c, x, w, h }; }
function buildMips(cssW) {
  mips.length = 0; let w = W, h = H;
  while (w > cssW / 3.5 && mips.length < 8) { w = Math.max(1, Math.round(w / 2)); h = Math.max(1, Math.round(h / 2)); mips.push(mkCanvas(w, h)); }
  glowA = mips.find(m => m.w <= cssW * 0.6) || mips[mips.length - 1];   // ~css/2: tight halo
  glowB = mips.find(m => m.w <= cssW * 0.3) || mips[mips.length - 1];  // ~css/4: soft ambient
  glowA.tmp = mkCanvas(glowA.w, glowA.h); glowB.tmp = mkCanvas(glowB.w, glowB.h);
}
function blurLevel(m, px) {
  if (FILTER_OK) {
    m.tmp.x.globalCompositeOperation = 'copy'; m.tmp.x.filter = `blur(${px}px)`; m.tmp.x.drawImage(m.c, 0, 0); m.tmp.x.filter = 'none';
    return m.tmp.c;
  }
  // separable-ish 5-tap blur, two passes (r=1 then r=2) ~ gaussian of similar radius
  let src = m, dst = m.tmp;
  // additive 9-tap kernel (centre + 4 axis + 4 diagonal), weights sum to 1, applied at growing radii
  for (const r of px > 1.6 ? [1, 2, 3, 4] : [1, 1.5]) {
    dst.x.globalCompositeOperation = 'copy'; dst.x.globalAlpha = 0.2; dst.x.drawImage(src.c, 0, 0);
    dst.x.globalCompositeOperation = 'lighter';
    dst.x.globalAlpha = 0.12; for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) dst.x.drawImage(src.c, dx, dy);
    dst.x.globalAlpha = 0.08; for (const [dx, dy] of [[r, r], [-r, r], [r, -r], [-r, -r]]) dst.x.drawImage(src.c, dx, dy);
    dst.x.globalAlpha = 1; dst.x.globalCompositeOperation = 'source-over'; const t = src; src = dst; dst = t;
  }
  return src.c;
}
function bloomPass(boost = 0) {
  if (!mips.length) return;
  let prev = canvas;
  for (const m of mips) { m.x.globalCompositeOperation = 'copy'; m.x.imageSmoothingEnabled = true; m.x.drawImage(prev, 0, 0, m.w, m.h); prev = m.c; }
  const a = blurLevel(glowA, 1.4), b = blurLevel(glowB, 4);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingEnabled = true;
  ctx.globalAlpha = 0.95; ctx.drawImage(a, 0, 0, W, H);
  ctx.globalAlpha = 1; ctx.drawImage(b, 0, 0, W, H);
  if (boost > 0.02) { ctx.globalAlpha = Math.min(1, boost); ctx.drawImage(b, 0, 0, W, H); ctx.drawImage(a, 0, 0, W, H); if (boost > 1) { ctx.globalAlpha = boost - 1; ctx.drawImage(b, 0, 0, W, H); } }
  ctx.restore();
}
function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (shake > 0) ctx.setTransform(1, 0, 0, 1, rand(-1, 1) * shake * U * 1.2, rand(-1, 1) * shake * U * 1.2);
  ctx.globalCompositeOperation = 'lighter';
  if (state === 'attract') drawAttract();
  else if (state === 'select') drawSelect();
  else if (state === 'initials') drawInitials();
  else if (state === 'continue') drawContinue();
  else {
    drawStars();
    drawGameScene();
    drawHUD();
    drawDuelHUD();
    drawZapScreen();
    drawMsgs();
    if (state === 'gameover') drawGameOver();
    if (paused) { ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'lighter'; text('PAUSED', W / 2, H * 0.44, U * 6, '#ffffff', 'center'); text(touch.on ? 'TAP TO RESUME' : 'P TO RESUME', W / 2, H * 0.56, U * 2, '#36e6ff', 'center'); }
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (flash > 0) { ctx.fillStyle = flashColor; ctx.globalAlpha = flash * 0.35; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
  let boost = 0;
  if (zfx && inGame()) {
    // superzapper: white flash (before bloom, so it blooms too) and a bloom surge that decays over ~0.9 s
    if (zfx.t < 0.2) { ctx.fillStyle = '#ffffff'; ctx.globalAlpha = (zfx.big ? 0.55 : 0.2) * (1 - zfx.t / 0.2); ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
    boost = (zfx.big ? 1.3 : 0.5) * Math.max(0, 1 - zfx.t / 0.9);
  }
  bloomPass(boost);
  if (!paused) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; starsPass = true; drawStars(); starsPass = false; ctx.restore(); }
}

/* ============================== touch controls ==============================
   Shown automatically on phones / tablets (coarse pointer or mobile UA, or on the first real touch);
   hidden on desktop. ?touch=1 forces them on, ?touch=0 off. The controls are DOM elements laid out
   here in CSS px (safe-area aware) over the canvas, and the tube's view box shrinks to sit between them.
   - Spinner: drag (or circle) anywhere on the left half; sub-steps proportional to drag distance.
     Drag right / circle clockwise = turn the knob clockwise (same as the → key). MODE swaps in ◀ ▶ buttons.
   - FIRE (hold = rapid fire, same heat limit), ZAP, pause, mute, fullscreen (where supported).
   - Menus: tap to start, tap / swipe levels + START, letter pad for initials, tap to resume. */
const TOUCH_PARAM = params.get('touch');
const UA = navigator.userAgent || '';
const mq = q => !!(window.matchMedia && matchMedia(q).matches);
const IS_MOBILE = /iPhone|iPad|iPod|Android|Mobile|Silk|Kindle/i.test(UA) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform || '')) || (mq('(pointer: coarse)') && !mq('(hover: hover)'));
const TC = { E: {}, mode: store.get('touchMode', 'spin') === 'arrows' ? 'arrows' : 'spin', stepPx: 8, knobR: 60, box: null, ts: null, sa: { l: 0, r: 0, t: 0, b: 0 }, sync: {}, akeys: new Set(), built: false };
const mk = (tag, id, cls, html) => { const e = document.createElement(tag); if (id) e.id = id; if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const ICON = {
  pause: '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg>',
  snd: '<svg viewBox="0 0 24 24"><path d="M3 9h4l5-4v14l-5-4H3z"/><path d="M16 8.5a5 5 0 0 1 0 7M19 5.5a9 9 0 0 1 0 13"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M3 9h4l5-4v14l-5-4H3z"/><path d="M16 9l6 6M22 9l-6 6"/></svg>',
  fs: '<svg viewBox="0 0 24 24"><path d="M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6"/></svg>',
  left: '<svg viewBox="0 0 24 24"><path d="M16 4L6 12l10 8z"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="M8 4l10 8-10 8z"/></svg>',
};
const probe = mk('div', 'tprobe'); document.body.appendChild(probe);   // reads env(safe-area-inset-*)
function readSafe() { const cs = getComputedStyle(probe), f = v => parseFloat(v) || 0; return { t: f(cs.paddingTop), r: f(cs.paddingRight), b: f(cs.paddingBottom), l: f(cs.paddingLeft) }; }
function fsSupported() { const d = document, el = d.documentElement; return !!((d.fullscreenEnabled || d.webkitFullscreenEnabled) && (el.requestFullscreen || el.webkitRequestFullscreen)) && !navigator.standalone && !mq('(display-mode: standalone)'); }
function fsToggle() {
  const d = document, el = d.documentElement;
  try {
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    else { const r = (el.requestFullscreen || el.webkitRequestFullscreen).call(el, { navigationUI: 'hide' }); if (r && r.catch) r.catch(() => {}); }
  } catch (e) {}
}
// press-and-hold helper: pointer capture per finger, so several controls work at once (multi-touch)
function hold(el, down, up) {
  const ids = new Set();
  el.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation();
    try { el.setPointerCapture(e.pointerId); } catch (_) {}
    ids.add(e.pointerId); el.classList.add('on'); if (down) down(e);
  });
  const end = e => { if (!ids.delete(e.pointerId)) return; if (!ids.size) { el.classList.remove('on'); if (up) up(e); } };
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, end);
}
function setMode(m) {
  TC.mode = m; store.set('touchMode', m);
  for (const k of TC.akeys) keys[k] = false; TC.akeys.clear();
  document.body.classList.toggle('arrows', m === 'arrows');
  if (TC.E.mode) TC.E.mode.textContent = m === 'arrows' ? 'MODE: ARROWS' : 'MODE: SPINNER';
}
const sp = { id: null, x: 0, y: 0, ux: 0, uy: 0, has: false, turn: 0, ang: 0 };
function spinMove(x, y) {
  const dx = x - sp.x, dy = y - sp.y, len = Math.hypot(dx, dy);
  if (len < 3) return;
  sp.x = x; sp.y = y;
  const ux = dx / len, uy = dy / len;
  if (sp.has) {
    const a = Math.atan2(sp.ux * uy - sp.uy * ux, sp.ux * ux + sp.uy * uy);   // turn between segments, + = clockwise on screen
    if (Math.abs(a) > 2.2) sp.turn = 0;                // sharp reversal: a back-and-forth scrub, not a circle
    else sp.turn = sp.turn * Math.exp(-len / 90) + a;  // curvature accumulated over the last ~90 px of path
  }
  sp.ux = ux; sp.uy = uy; sp.has = true;
  // horizontal drag: distance along x (right = clockwise). Small circles: path length, signed by the turning direction
  const d = Math.abs(sp.turn) > 1.4 ? len * sgn(sp.turn) : dx;
  sp.ang += d / TC.knobR;
  TC.E.dial.style.transform = 'rotate(' + sp.ang.toFixed(3) + 'rad)';
  if (canSteer()) aimAdd(-d / (3 * TC.stepPx));   // analog: one third of a lane per stepPx; clockwise = lower lane index (→ key)
}
const canSteer = () => (state === 'zoom' || state === 'play' || state === 'warp') && !paused && !window.__freeze_input;
/* Rim tracking (v4): put a finger anywhere over the tube and slide it along (or around) the rim - the claw follows the
   finger's rim position *relatively* (so the finger never hides the claw and there is no jump on touch-down), with a
   small gain. On closed webs, motion near the centre of the tube is damped (the angle is unstable there). */
const rt = { id: null, c: 0, x: 0, y: 0 };
function rimMove(x, y) {
  if (!canSteer()) return;
  const q = rimCoordAt(x * DPR, y * DPR, rt.c); if (!q) return;
  const w = web.closed ? clamp((q.r - 0.12 * q.R) / (0.25 * q.R), 0, 1) : 1;
  const d = rimDiff(rt.c, q.c); rt.c = q.c;
  if (Math.abs(d) < web.n / 3) aimAdd(d * w * 1.15);
  rt.x = x; rt.y = y;
}
function fireSync() { touch.fire = touch.fireBtn || touch.fireZone; }
function initialsKey(c) {
  if (c === '↑') onPress('ArrowUp'); else if (c === '↓') onPress('ArrowDown');
  else if (c === 'DEL') onPress('Backspace'); else if (c === 'OK') onPress('Enter');
  else if (state === 'initials') { initials.chars[initials.pos] = c; Sound.play('tick'); if (initials.pos < 2) initials.pos++; }
}
function touchBuild() {
  if (TC.built) return; TC.built = true;
  const root = mk('div', 'tc'), E = TC.E;
  E.spin = mk('div', 'tspin');
  E.knob = mk('div', 'tknob', 'tctl', '<i></i><b>SPIN</b>'); E.dial = E.knob.firstChild;
  E.left = mk('div', 'tleft', 'tctl', ICON.left); E.right = mk('div', 'tright', 'tctl', ICON.right);
  E.mode = mk('div', 'tmode', 'tctl');
  E.rim = mk('div', 'trim'); E.fz = mk('div', 'tfz', null, '<span>FIRE ZONE</span>'); E.auto = mk('div', 'tauto', 'tctl tsq', 'AUTO');
  E.ring = mk('div', 'tring');
  E.zap = mk('div', 'tzap', 'tctl', 'ZAP'); E.jump = mk('div', 'tjump', 'tctl', 'JUMP'); E.fire = mk('div', 'tfire', 'tctl', 'FIRE'); E.start = mk('div', 'tstart', 'tctl', 'START');
  E.pause = mk('div', 'tpause', 'tctl tsq', ICON.pause); E.mute = mk('div', 'tmute', 'tctl tsq', ICON.snd); E.fs = mk('div', 'tfs', 'tctl tsq', ICON.fs);
  E.keys = mk('div', 'tkeys');
  for (const c of [...INITIAL_SET, '↑', '↓', 'DEL', 'OK']) { const k = mk('div', null, 'tkey' + (c.length > 1 || c === '↑' || c === '↓' ? ' fn' : ''), c === ' ' ? 'SPC' : c); k.dataset.c = c; E.keys.appendChild(k); }
  for (const k of ['rim', 'ring', 'fz', 'spin', 'knob', 'left', 'right', 'mode', 'zap', 'jump', 'fire', 'start', 'auto', 'pause', 'mute', 'fs', 'keys']) root.appendChild(E[k]);
  document.body.appendChild(root);
  E.spin.setAttribute('aria-label', 'spinner'); E.fire.setAttribute('aria-label', 'fire'); E.zap.setAttribute('aria-label', 'superzapper'); E.jump.setAttribute('aria-label', 'jump');
  if (fsSupported()) document.body.classList.add('fsok');
  // spinner zone
  E.spin.addEventListener('pointerdown', e => {
    e.preventDefault(); if (sp.id != null) return;
    try { E.spin.setPointerCapture(e.pointerId); } catch (_) {}
    sp.id = e.pointerId; sp.x = e.clientX; sp.y = e.clientY; sp.has = false; sp.turn = 0; E.knob.classList.add('on');
  });
  E.spin.addEventListener('pointermove', e => {
    if (e.pointerId !== sp.id) return; e.preventDefault();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    if (evs && evs.length) for (const c of evs) spinMove(c.clientX, c.clientY); else spinMove(e.clientX, e.clientY);
  });
  const spinEnd = e => { if (e.pointerId !== sp.id) return; sp.id = null; E.knob.classList.remove('on'); };
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) E.spin.addEventListener(ev, spinEnd);
  // rim-tracking zone over the tube
  E.rim.addEventListener('pointerdown', e => {
    e.preventDefault(); if (rt.id != null) return;
    try { E.rim.setPointerCapture(e.pointerId); } catch (_) {}
    rt.id = e.pointerId; rt.x = e.clientX; rt.y = e.clientY;
    const q = rimCoordAt(e.clientX * DPR, e.clientY * DPR, player.pos); rt.c = q ? q.c : player.pos;
    E.ring.classList.add('on'); placeRing(e.clientX, e.clientY);
  });
  E.rim.addEventListener('pointermove', e => {
    if (e.pointerId !== rt.id) return; e.preventDefault();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    if (evs && evs.length) for (const c of evs) rimMove(c.clientX, c.clientY); else rimMove(e.clientX, e.clientY);
    placeRing(e.clientX, e.clientY);
  });
  const rimEnd = e => { if (e.pointerId !== rt.id) return; rt.id = null; E.ring.classList.remove('on'); };
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) E.rim.addEventListener(ev, rimEnd);
  // big fire pad (the whole thumb area around FIRE / ZAP): hold anywhere = fire
  hold(E.fz, () => { touch.fireZone = true; fireSync(); }, () => { touch.fireZone = false; fireSync(); });
  hold(E.auto, () => { touch.auto = !touch.auto; store.set('touchAuto', touch.auto); autoSync(); msg(touch.auto ? 'SMART AUTO-FIRE ON' : 'AUTO-FIRE OFF', 1.2, 0.68, '#9ff', 2.4); Sound.play('tick'); });
  // arrow buttons (alternative to the spinner; also pick the level on RATE YOURSELF) behave like the arrow keys
  for (const [el, k] of [[E.left, 'ArrowLeft'], [E.right, 'ArrowRight']]) hold(el, () => { keys[k] = true; TC.akeys.add(k); onPress(k); }, () => { keys[k] = false; TC.akeys.delete(k); });
  hold(E.mode, () => setMode(TC.mode === 'spin' ? 'arrows' : 'spin'));
  hold(E.fire, () => { touch.fireBtn = true; fireSync(); }, () => { touch.fireBtn = false; fireSync(); });
  hold(E.zap, () => onPress('Enter'));
  hold(E.jump, () => doJump());
  hold(E.start, null, () => { if (state === 'select') onPress('Enter'); });
  hold(E.pause, () => onPress('KeyP'));
  // tap = sound on/off (instant, as before); HOLD 0.6 s = announcer on/off (the sound state is put back)
  // (judged on the events' own timestamps at release, so a slow frame can never turn a tap into a hold)
  let muteDownTs = -1;
  hold(E.mute, e => { Sound.unlock(); onPress('KeyM'); muteDownTs = e.timeStamp; }, e => {
    if (muteDownTs >= 0 && e.type === 'pointerup' && e.timeStamp - muteDownTs >= 600) { onPress('KeyM'); voiceToggle(); }
    muteDownTs = -1;
  });
  // fullscreen needs a real activation: touchend for fingers, pointerup for mouse / pen
  hold(E.fs, null, e => { if (e.pointerType !== 'touch') fsToggle(); });
  E.fs.addEventListener('touchend', e => { e.preventDefault(); fsToggle(); });
  E.keys.addEventListener('pointerdown', e => {
    const k = e.target.closest && e.target.closest('.tkey'); if (!k) return;
    e.preventDefault(); k.classList.add('on'); setTimeout(() => k.classList.remove('on'), 130);
    initialsKey(k.dataset.c);
  });
  setMode(TC.mode); autoSync();
}
function autoSync() { if (TC.E.auto) { TC.E.auto.classList.toggle('off', !touch.auto); TC.E.auto.classList.toggle('lit', touch.auto); } }
function placeRing(x, y) { const s = TC.E.ring.style; s.transform = 'translate(' + Math.round(x - 30) + 'px,' + Math.round(y - 30) + 'px)'; }
// taps / swipes on the canvas drive the menus
const ct = { id: null, x0: 0, y0: 0, ax: 0, swiped: false };
canvas.addEventListener('pointerdown', e => {
  if (!touch.on) return; e.preventDefault();
  ct.id = e.pointerId; ct.x0 = ct.ax = e.clientX; ct.y0 = e.clientY; ct.swiped = false;
});
canvas.addEventListener('pointermove', e => {
  if (e.pointerId !== ct.id || state !== 'select') return;
  const stepW = Math.max(28, Math.min(innerWidth, innerHeight) * 0.09), n = Math.trunc((e.clientX - ct.ax) / stepW);
  if (n) { const i = clamp(select.idx - n, 0, LADDER.length - 1); ct.ax += n * stepW; ct.swiped = true; if (i !== select.idx) { select.idx = i; Sound.play('tick'); } }
});
canvas.addEventListener('pointerup', e => {
  if (e.pointerId !== ct.id) return; ct.id = null;
  if (ct.swiped || Math.hypot(e.clientX - ct.x0, e.clientY - ct.y0) > 16) return;
  Sound.unlock();
  if (state === 'attract' || state === 'gameover' || state === 'continue') onPress('Space');
  else if (state === 'select') {
    const px = e.clientX * DPR, py = e.clientY * DPR;
    const r = selRects.find(r => px >= r[0] && px <= r[0] + r[2] && py >= r[1] && py <= r[1] + r[3]);
    if (r) { if (r[4] === select.idx) startGame(); else { select.idx = r[4]; Sound.play('tick'); } }
  } else if (paused && inGame()) paused = false;
});
canvas.addEventListener('pointercancel', () => { ct.id = null; });
// no page scroll, pinch zoom, double-tap zoom, callout or text selection on the game page
document.addEventListener('touchstart', e => { if (e.target.closest && e.target.closest('a,#errbar')) return; if (e.cancelable) e.preventDefault(); }, { passive: false });
document.addEventListener('touchmove', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
for (const ev of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(ev, e => e.preventDefault(), { passive: false });
document.addEventListener('contextmenu', e => { if (touch.on) e.preventDefault(); });
function touchEnable(on) {
  if (touch.on === on) return;
  touch.on = on; document.body.classList.toggle('touch', on);
  if (on) touchBuild();
  TC.ts = null; touchSync(); resize();
}
// a real finger on a device that wasn't detected as touch (e.g. a touchscreen laptop) switches the controls on
addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && TOUCH_PARAM !== '0') touchEnable(true); }, true);
const place = (el, x, y, w, h) => { const s = el.style; s.left = Math.round(x) + 'px'; s.top = Math.round(y) + 'px'; s.width = Math.round(w) + 'px'; s.height = Math.round(h) + 'px'; };
function touchLayout() {
  if (!TC.built) return;
  const E = TC.E, sa = TC.sa, iw = innerWidth, ih = innerHeight, m = Math.min(iw, ih), land = iw >= ih;
  const ts = TC.ts || 'menu', game = ts === 'game' || ts === 'paused';
  TC.stepPx = clamp(m * 0.022, 6, 12);
  const bot = ih - Math.max(sa.b, 8), hudH = sa.t + m * 0.14;
  const sq = clamp(m * 0.1, 36, 46);
  let barX, barY, ctrlTop = ih;
  if (land) {
    const side = clamp(iw * 0.22, 150, 300), lx = sa.l, rx = iw - sa.r - side;
    const fireD = clamp(Math.min(side - 30, ih * 0.34), 84, 160), zapD = Math.round(fireD * 0.62);
    const knobD = clamp(Math.min(side - 20, (bot - hudH - 50) * 0.85), 96, 230);
    place(E.spin, 0, hudH, lx + side + 2, ih - hudH);
    place(E.fz, rx - 2, hudH, iw - rx + 2, ih - hudH);
    place(E.knob, lx + (side - knobD) / 2, bot - 8 - knobD, knobD, knobD);
    const ab = clamp((side - 34) / 2, 58, 120);
    place(E.left, lx + side / 2 - ab - 6, bot - 8 - ab, ab, ab); place(E.right, lx + side / 2 + 6, bot - 8 - ab, ab, ab);
    // below the feedback sticker's top-left spot (48px + up to 46px tall), so the two never overlap (2026-11-04)
    place(E.mode, lx + 10, Math.max(hudH + 4, sa.t + 100), Math.min(side - 20, 150), 32);
    const fx = iw - sa.r - 14 - fireD, fy = bot - 8 - fireD;
    place(E.fire, fx, fy, fireD, fireD); place(E.start, fx, fy, fireD, fireD);
    place(E.zap, Math.max(rx + 6, fx - zapD * 0.3), fy - zapD - 12, zapD, zapD);
    // JUMP sits above ZAP, below the square button bar (bar top = sa.t + m * 0.09 in game)
    const zTop = fy - zapD - 12, bBot = sa.t + m * 0.09 + sq + 6, jD = Math.round(clamp(Math.min(zapD * 0.82, zTop - 6 - bBot), 38, 80));
    place(E.jump, Math.max(rx + 6, fx - zapD * 0.3) + (zapD - jD) / 2, Math.max(bBot, zTop - 6 - jD), jD, jD);
    barX = iw - sa.r - 10; barY = game ? sa.t + m * 0.09 : sa.t + 6;
    TC.box = [lx + side + 4, sa.t + ih * 0.115, rx - 4, ih - sa.b - ih * 0.035];
    TC.knobR = knobD / 2;
    place(E.rim, lx + side + 2, hudH * 0.6, rx - lx - side - 4, ih - hudH * 0.6);
  } else {
    const ctrlH = clamp(ih * 0.33, 200, 330), cy0 = ih - sa.b - ctrlH; ctrlTop = cy0;
    const knobD = clamp(Math.min(iw * 0.44, ctrlH - 64), 110, 240);
    place(E.spin, 0, cy0 - 10, iw * 0.56, ih - cy0 + 10);
    place(E.fz, iw * 0.56, cy0 - 10, iw * 0.44, ih - cy0 + 10);
    place(E.knob, sa.l + Math.max(12, iw * 0.25 - knobD / 2), bot - 10 - knobD, knobD, knobD);
    const ab = clamp(iw * 0.2, 60, 110);
    place(E.left, sa.l + 12, bot - 10 - ab, ab, ab); place(E.right, sa.l + 24 + ab, bot - 10 - ab, ab, ab);
    place(E.mode, sa.l + 12, cy0 + 4, 150, 32);
    const fireD = clamp(Math.min(iw * 0.32, ctrlH * 0.5), 90, 160), zapD = Math.round(fireD * 0.62);
    const fx = iw - sa.r - 14 - fireD, fy = bot - 14 - fireD;
    place(E.fire, fx, fy, fireD, fireD); place(E.start, fx, fy, fireD, fireD);
    barX = iw - sa.r - 10; barY = game ? cy0 : sa.t + 4;
    // ZAP sits up-left of FIRE, below the button bar and clear of the knob
    place(E.zap, fx - zapD * 0.78, Math.max(fy - zapD * 0.55, cy0 + sq + 10), zapD, zapD);
    // JUMP: left of FIRE, under ZAP, clear of the spinner knob
    const kR = sa.l + Math.max(12, iw * 0.25 - knobD / 2) + knobD, zBot = Math.max(fy - zapD * 0.55, cy0 + sq + 10) + zapD;
    const jD = Math.round(clamp(Math.min(fireD * 0.46, fx - 4 - (kR + 4), bot - 14 - (zBot + 6)), 36, 76));
    place(E.jump, fx - 4 - jD, bot - 14 - jD, jD, jD);
    TC.box = [sa.l + iw * 0.035, sa.t + m * 0.14, iw - sa.r - iw * 0.035, cy0 - 12];
    TC.knobR = knobD / 2;
    place(E.rim, 0, sa.t + m * 0.1, iw, cy0 - 10 - sa.t - m * 0.1);
  }
  // small square buttons, right-aligned: [fullscreen] [mute] [pause]
  const bar = [E.pause, E.mute, E.fs, E.auto].filter(el => getComputedStyle(el).display !== 'none');
  bar.forEach((el, i) => place(el, barX - (i + 1) * sq - i * 8, barY, sq, sq));
  // day 22: portrait MODE button shares the row with the square bar; on 320-px phones (iPhone SE 1st gen) it ran under AUTO
  if (!land && bar.length) { const bl = barX - bar.length * sq - (bar.length - 1) * 8; place(E.mode, sa.l + 12, ctrlTop + 4, clamp(bl - 8 - (sa.l + 12), 96, 150), 32); }
  // initials letter pad along the bottom
  const cols = land ? 17 : 9, rows = Math.ceil(E.keys.children.length / cols);
  const kw = Math.min(54, (iw - sa.l - sa.r - 20) / cols), kh = clamp(kw * 0.95, 36, 50);
  const kx = (iw - kw * cols) / 2, ky = bot - 8 - rows * kh;
  place(E.keys, kx, ky, kw * cols, rows * kh); E.keys.style.gridTemplateColumns = 'repeat(' + cols + ', 1fr)';
  touch.kbTop = ky - 6; touch.ctrlTop = ctrlTop;
}
function touchSync() {
  const ts = !touch.on ? '' : inGame() ? (paused ? 'paused' : 'game') : (state === 'attract' || state === 'gameover' || state === 'continue') ? 'menu' : state;
  if (ts !== TC.ts) {
    TC.ts = ts; document.body.dataset.ts = ts;
    if (ts !== 'game') { touch.fireBtn = touch.fireZone = false; fireSync(); rt.id = null; if (TC.E.ring) TC.E.ring.classList.remove('on'); }
    touchLayout();
  }
  if (!touch.on || !TC.built) return;
  const E = TC.E, S = TC.sync;
  if (player.overheat !== S.hot) { S.hot = player.overheat; E.fire.classList.toggle('hot', S.hot); }
  const hj = !!power.jump && inGame(), jr = hj && !airborne() && jump.cd <= 0;
  if (hj !== S.hj) { S.hj = hj; document.body.classList.toggle('hasjump', hj); }
  if (jr !== S.jr) { S.jr = jr; E.jump.classList.toggle('used', !jr); }
  if (zapUses !== S.zap) { S.zap = zapUses; E.zap.classList.toggle('used', zapUses >= 2); }
  const zf = !!(zrc && zrc.meter >= ZRC.need && zrc.levelRefills < ZRC.perLevel && inGame()); if (zf !== S.zf) { S.zf = zf; E.zap.classList.toggle('zfull', zf); }
  if (Sound.muted !== S.mute) { S.mute = Sound.muted; E.mute.innerHTML = S.mute ? ICON.mute : ICON.snd; E.mute.classList.toggle('off', S.mute); }
  if (paused !== S.pause) { S.pause = paused; E.pause.innerHTML = paused ? ICON.play : ICON.pause; }
}
viewBoxHook = () => touch.on && TC.box ? TC.box.map(v => v * DPR) : null;
if (TOUCH_PARAM === '1' || (TOUCH_PARAM !== '0' && IS_MOBILE)) { touch.on = true; document.body.classList.add('touch'); touchBuild(); touchSync(); }

/* ============================== ONLINE VS (Day 32, 2026-11-28) ==============================
   True online head-to-head over WebRTC (PeerJS, net.js; the same matchmaking as Star Invaders / Astro Shatter, in its
   own namespace behram-vtx-v1-*). Player 1 picks TWO-PLAYER GAME (ONLINE) and waits; player 2, anywhere else, picks
   JOIN TWO-PLAYER GAME IN PROGRESS (no code needed; a 5-letter backup code also works). Each player flies their OWN
   tube: nothing about a tube ever crosses the wire, only score / level / lives / phase and attack calls, so neither
   player can see the other's play field.
   The duel: the best play in VORTEX now attacks. A PACK CLEAR (+1), a FUSE CHAIN (+1 per enemy caught, max 3), a
   CLEAN TUBE (+2), a SHORT-CIRCUIT (+1) or a level cleared without losing a life (+1) earns SURGE flippers. Earned
   surge first CANCELS surge that is on its way to you ('COUNTERED'), Puyo / Tetris style; the rest is sent. Incoming
   surge is telegraphed for DUEL.warn seconds ('SURGE x3 IN 2') and then climbs out of the far end of your tube (up to
   DUEL.live at once, the rest join the front of the spawn queue). They must be killed to finish the level, so a surge
   slows the rival down and threatens their lives. Higher final score wins. No continues in a duel. */
const DUEL = { warn: 3.2, maxPend: 8, live: 3, stEvery: 0.25, earn: { pack: 1, chain: 1, chainMax: 3, tube: 2, short: 1, clean: 1 } };
let duel = null;
const duelLive = () => !!duel && duel.ui === 'play' && !duel.over;
function duelNew(role) {
  duel = { role, ui: role === 'host' ? 'hostwait' : 'connecting', rival: { sc: 0, L: 1, lv: 3, ph: 'wait' }, rivalOver: false, rivalLeft: false,
    mineAgain: false, theirAgain: false, countdown: 0, stT: 0, pend: [], over: false, idx: 0, earned: 0, sent: 0, recv: 0, countered: 0, landed: 0,
    why: {}, focus: 0, sig: '', code: '', matches: duel ? duel.matches : 0, log: [] };
}
function duelHost() { Sound.unlock(); duelNew('host'); Net.host(); duelSet('hostwait'); }
function duelJoin() { Sound.unlock(); duelNew('guest'); Net.joinAny(); duelSet('connecting'); }
function duelJoinCode(c) { Sound.unlock(); duelNew('guest'); Net.join(c); duelSet('connecting'); }
function duelQuit() {
  if (duel) { try { Net.leave(); } catch (e) {} }
  duel = null; paused = false; duelUI(); if (state !== 'attract') toAttract(); touchSync();
}
function duelSet(ui) { if (!duel) return; duel.ui = ui; duel.focus = 0; duel.sig = ''; duelUI(); window.MoodSticker && window.MoodSticker.screen('vs-' + ui); }
function duelGo(idx) {
  const d = duel; if (!d) return;
  d.idx = clamp(idx | 0, 0, LADDER.length - 1); d.rival = { sc: 0, L: LADDER[d.idx][0], lv: 3, ph: 'ready' }; d.rivalOver = false; d.over = false;
  d.mineAgain = d.theirAgain = false; d.pend = []; d.earned = d.sent = d.recv = d.countered = d.landed = 0; d.why = {}; d.log = [];
  d.countdown = 3.2; d.cdNow = 0; d.lastTick = 4; if (state !== 'attract') toAttract(); duelSet('ready'); Sound.play('vsgo');
}
function duelStart() {
  const d = duel; select.idx = d.idx; d.matches++;
  startGame(); d.ui = 'play'; d.sig = ''; duelUI();
  msg('ONLINE VS: OUTSCORE YOUR RIVAL', 2.6, 0.17, '#7df9ff', 2.6);
  if (d.matches === 1) msg('PACKS, CHAINS + CLEAN TUBES SEND SURGES', 3.2, 0.79, '#ffffff', 1.4);
}
Net.onMessage = m => {
  const d = duel; if (!d || !m || typeof m !== 'object') return;
  if (m.t === 'hello') { if (d.role === 'host') { const idx = clamp(store.get('lastStart', 0) | 0, 0, LADDER.length - 1); Net.send({ t: 'go', idx }); duelGo(idx); } return; }
  if (m.t === 'go') { if (d.role === 'guest') duelGo(m.idx); return; }
  if (m.t === 'st') { d.rival = { sc: Math.max(0, m.sc | 0), L: Math.max(1, m.L | 0), lv: clamp(m.lv | 0, 0, 9), ph: String(m.ph || '').slice(0, 10) }; return; }
  if (m.t === 'surge') { duelIncoming(clamp(m.n | 0, 0, 4), String(m.why || '').slice(0, 10)); return; }
  if (m.t === 'over') {
    d.rivalOver = true; d.rival.sc = Math.max(0, m.sc | 0); d.rival.L = Math.max(1, m.L | 0); d.rival.ph = 'over';
    if (d.ui === 'play' && !d.over) { msg('RIVAL IS OUT AT ' + d.rival.sc + '!', 2.4, 0.17, '#ffe81a', 3); Voice.say('vsout', 'Rival is out', 2); }
    if (d.ui === 'wait') duelSet('end');
    return;
  }
  if (m.t === 'again') { d.theirAgain = true; duelMaybeRematch(); d.sig = ''; return; }
};
function duelMaybeRematch() { const d = duel; if (d && d.mineAgain && d.theirAgain && d.role === 'host') { const idx = d.idx; Net.send({ t: 'go', idx }); duelGo(idx); } }
// you earned n surge: cancel incoming first, send the rest
function duelEarn(n, why) {
  if (!duelLive() || !(n > 0)) return 0;
  const d = duel; d.earned += n; d.why[why] = (d.why[why] || 0) + n;
  let c = 0;
  while (n > 0 && d.pend.length) { const p = d.pend[0], k = Math.min(n, p.n); p.n -= k; n -= k; c += k; if (p.n <= 0) d.pend.shift(); }
  if (c) { d.countered += c; msg('COUNTERED ' + c + '!', 1.4, 0.14, '#ffe81a', 3.2); Sound.play('vscounter'); }
  // only count and announce surge that really goes out: after the rival has left there is nobody to send it to
  if (n > 0 && Net.st.status === 'connected' && !d.rivalLeft) {
    d.sent += n; d.log.push({ t: T, out: n, why });
    Net.send({ t: 'surge', n, why });
    msg('SURGE SENT x' + n, 1.4, c ? 0.2 : 0.14, '#7df9ff', 3.2); Sound.play('vssend');
  }
  return n;
}
function duelIncoming(n, why) {
  const d = duel; if (!duelLive() || n <= 0) return;
  const room = DUEL.maxPend - d.pend.reduce((a, p) => a + p.n, 0); n = Math.min(n, Math.max(0, room)); if (!n) return;
  d.recv += n; d.pend.push({ n, t: DUEL.warn, why }); d.log.push({ t: T, in: n, why });
  msg('SURGE INCOMING x' + n + '!', 1.6, 0.2, '#ff3d6e', 3.2); Sound.play('vswarn');
}
function duelLand(n) {
  const d = duel; d.landed += n; const N = web.n;
  const base = randi(0, N - 1), step = Math.max(1, Math.floor(N / Math.max(2, n)));
  let live = enemies.filter(e => e.surge && !e.dead).length;
  for (let i = 0; i < n; i++) {
    const lane = web.closed ? wrapLane(base + i * step) : clamp(base + i * step, 0, N - 1) % N;
    if (live < DUEL.live && enemies.length < LP.maxActive + DUEL.live) { const e = makeEnemy('flipper', lane, 1); e.surge = true; enemies.push(e); live++; }
    else pool.unshift({ type: 'flipper', surge: true });
  }
  msg('SURGE! x' + n, 1.4, 0.2, '#ff3d6e', 4); Sound.play('vsland'); shake = Math.max(shake, 0.18);
  window.MoodSticker && window.MoodSticker.event('hit');
}
function duelStatus() { return { t: 'st', sc: score, L: level, lv: lives, ph: duel.over ? 'over' : paused ? 'paused' : state === 'warp' ? 'warp' : state === 'dying' ? 'hit' : 'play' }; }
// real time (runs while paused too): network status, countdown, status packets, surge timers
function duelTick(dt) {
  const d = duel; if (!d) return;
  const ns = Net.st.status;
  if (d.ui === 'connecting' && ns === 'nogame') duelSet('nogame');
  if ((d.ui === 'connecting' || d.ui === 'hostwait') && ns === 'error') duelSet('neterr');
  if (ns === 'error' && !d.rivalLeft && ['ready', 'play', 'wait', 'end'].includes(d.ui)) {
    d.rivalLeft = true;
    if (d.ui === 'ready') duelSet('neterr');
    else if (d.ui === 'play') { msg('RIVAL DISCONNECTED: PLAY ON', 2.6, 0.17, '#ff3d6e', 2.8); d.sig = ''; }
    else if (d.ui === 'wait') duelSet('end');
    else d.sig = '';
  }
  if (d.ui === 'ready') {
    // wall clock, not the capped frame dt: both players start together even if one device renders slowly
    const now = performance.now(); d.countdown -= Math.min(1, Math.max(0, (now - (d.cdNow || now)) / 1000)); d.cdNow = now; const k = Math.ceil(d.countdown);
    if (k < d.lastTick && k > 0) { d.lastTick = k; Sound.play('select'); d.sig = ''; }
    if (d.countdown <= 0) duelStart();
  }
  if (d.ui === 'play') {
    if (!d.over && state === 'gameover') {
      d.over = true; d.pend = [];
      if (ns === 'connected') { Net.send(duelStatus()); Net.send({ t: 'over', sc: score, L: level }); }
    }
    d.stT -= dt; if (d.stT <= 0) { d.stT = DUEL.stEvery; if (ns === 'connected') Net.send(duelStatus()); }
    if (!paused && !window.__freeze && !d.over) for (const p of d.pend) p.t = Math.max(0, p.t - dt);
    if (state === 'play' && player.alive && !d.over) while (d.pend.length && d.pend[0].t <= 0) duelLand(d.pend.shift().n);
  }
  duelUI();
}
// game over in a duel: no initials or continue, go to the result (or wait for the rival)
function duelGameOver() { const d = duel; toAttract(); duelSet(d.rivalOver || d.rivalLeft ? 'end' : 'wait'); Sound.play(duelResult() > 0 ? 'vswin' : 'vslose'); }
function duelResult() { const d = duel; if (!d) return 0; if (d.rivalLeft && !d.rivalOver) return 1; if (!d.rivalOver) return 0; return score > d.rival.sc ? 1 : score < d.rival.sc ? -1 : 0; }
const fmtN = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
/* ---- DOM panel (lobby, countdown, wait, result) + attract-screen buttons; works with mouse, touch, keys, pad ---- */
let duelEl = null, duelBtns = null, duelActs = [];
function duelBuild() {
  if (duelEl) return;
  duelEl = document.createElement('div'); duelEl.id = 'vsui'; document.body.appendChild(duelEl);
  duelBtns = document.createElement('div'); duelBtns.id = 'vsbtns';
  duelBtns.innerHTML = '<div class="row"><button type="button" class="vsb" data-a="host">TWO-PLAYER GAME (ONLINE)</button><button type="button" class="vsb alt" data-a="join">JOIN TWO-PLAYER GAME IN PROGRESS</button></div><small></small>';
  document.body.appendChild(duelBtns);
  const stop = e => { e.stopPropagation(); };
  for (const el of [duelEl, ...duelBtns.querySelectorAll('button')]) for (const ev of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown']) el.addEventListener(ev, stop);
  duelBtns.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; e.preventDefault(); if (b.dataset.a === 'host') duelHost(); else duelJoin(); });
  duelEl.addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (!b) return; e.preventDefault(); const a = duelActs[+b.dataset.i]; if (a) { Sound.play('tick'); a.fn(); } });
  duelEl.addEventListener('keydown', e => { if (e.target.tagName === 'INPUT') { e.stopPropagation(); if (e.key === 'Enter') { const v = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); if (v.length === 5) duelJoinCode(v); } if (e.key === 'Escape') duelQuit(); } });
}
function duelPanel() {
  const d = duel, st = Net.st, acts = [], P = (t, c) => '<p' + (c ? ' class="' + c + '"' : '') + '>' + t + '</p>';
  const back = { label: 'BACK', fn: duelQuit, alt: true };
  let h = '', clear = false;
  switch (d.ui) {
    case 'hostwait':
      h = '<h2>TWO-PLAYER GAME (ONLINE)</h2>' + (st.status === 'waiting'
        ? P('WAITING FOR A RIVAL...') + P('ON ANOTHER PHONE, TABLET OR COMPUTER, ANYWHERE: OPEN VORTEX AND PICK <b>JOIN TWO-PLAYER GAME IN PROGRESS</b>. NO CODE NEEDED.', 'dim') + (st.code ? P('BACKUP CODE') + '<div class="code">' + st.code + '</div>' : '')
        : P('OPENING A GAME ON THE MATCHMAKING SERVER...'));
      h += P('START LEVEL ' + LADDER[clamp(store.get('lastStart', 0) | 0, 0, LADDER.length - 1)][0] + '. EACH OF YOU FLIES YOUR OWN TUBE.', 'dim');
      acts.push({ label: 'CANCEL', fn: duelQuit, alt: true }); break;
    case 'connecting':
      h = '<h2>JOIN TWO-PLAYER GAME</h2>' + P(st.via === 'code' ? 'LOOKING FOR GAME ' + st.code + '...' : 'LOOKING FOR A WAITING GAME...'); acts.push({ label: 'CANCEL', fn: duelQuit, alt: true }); break;
    case 'nogame':
      h = '<h2>NO GAME WAITING</h2>' + P(st.error || 'ASK YOUR RIVAL TO PICK TWO-PLAYER GAME (ONLINE) FIRST, THEN TRY AGAIN.', 'dim');
      acts.push({ label: 'RETRY', fn: duelJoin }, { label: 'ENTER CODE INSTEAD', fn: () => duelSet('code') }, back); break;
    case 'code':
      h = '<h2>ENTER THE 5-LETTER CODE</h2>' + P('SHOWN ON YOUR RIVAL\u2019S SCREEN', 'dim') + '<input id="vscode" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false">';
      acts.push({ label: 'JOIN', fn: () => { const i = document.getElementById('vscode'), v = i ? i.value.toUpperCase().replace(/[^A-Z]/g, '') : ''; if (v.length === 5) duelJoinCode(v); } }, back); break;
    case 'neterr':
      h = '<h2>CONNECTION PROBLEM</h2>' + P(st.error || 'SOMETHING WENT WRONG.', 'dim'); acts.push({ label: 'MENU', fn: duelQuit }); break;
    case 'ready': {
      const k = Math.max(1, Math.ceil(d.countdown));
      h = '<h2>RIVAL CONNECTED</h2><div class="big">' + k + '</div>' + P('HIGHER SCORE WINS. EACH OF YOU FLIES YOUR OWN TUBE.') +
        P('CLEAR A PACK, CHAIN FUSEBALLS, CLEAN THE TUBE OR CLEAR A LEVEL UNHURT TO SEND SURGE FLIPPERS INTO YOUR RIVAL\u2019S TUBE. SURGE YOU EARN CANCELS SURGE COMING AT YOU.', 'dim') +
        (st.ping != null ? P('PING ' + st.ping + ' MS', 'dim') : '');
      break;
    }
    case 'play':
      if (!paused) return null;
      clear = true; h = '<h2>PAUSED</h2>' + P('YOUR RIVAL KEEPS PLAYING.', 'dim');
      acts.push({ label: 'RESUME', fn: () => { paused = false; } }, { label: 'LEAVE MATCH', fn: duelQuit, alt: true }); break;
    case 'wait':
      h = '<h2>GAME OVER</h2>' + P('YOUR SCORE ' + fmtN(score)) + P(d.rivalLeft ? 'YOUR RIVAL LEFT.' : 'RIVAL STILL PLAYING: ' + fmtN(d.rival.sc) + '  L' + d.rival.L + '  LIVES ' + d.rival.lv, 'dim');
      acts.push({ label: 'LEAVE', fn: duelQuit, alt: true }); break;
    case 'end': {
      const r = duelResult(), res = d.rivalLeft && !d.rivalOver ? 'YOUR RIVAL LEFT' : r > 0 ? 'YOU WIN!' : r < 0 ? 'RIVAL WINS' : 'A TIE!';
      h = '<h2>' + res + '</h2><table><tr><td></td><td>YOU</td><td>RIVAL</td></tr><tr><td>SCORE</td><td>' + fmtN(score) + '</td><td>' + fmtN(d.rival.sc) + '</td></tr><tr><td>LEVEL</td><td>' + level + '</td><td>' + d.rival.L + '</td></tr></table>' +
        P('SURGE SENT ' + d.sent + '   COUNTERED ' + d.countered + '   TAKEN ' + d.landed, 'dim');
      if (!d.rivalLeft && st.status === 'connected') acts.push({ label: d.mineAgain ? (d.theirAgain ? 'STARTING...' : 'WAITING FOR RIVAL...') : (d.theirAgain ? 'REMATCH (RIVAL IS READY)' : 'REMATCH'), fn: () => { if (!d.mineAgain) { d.mineAgain = true; Net.send({ t: 'again' }); duelMaybeRematch(); d.sig = ''; } } });
      acts.push({ label: 'MENU', fn: duelQuit, alt: true }); break;
    }
  }
  return { h, acts, clear };
}
function duelUI() {
  duelBuild();
  const menu = !duel && state === 'attract';
  if (document.body.classList.contains('vsmenu') !== menu) document.body.classList.toggle('vsmenu', menu);
  if (menu) { const sm = duelBtns.querySelector('small'), t = touch.on ? '' : 'KEYS: 2 = HOST  J = JOIN    PAD: LB = HOST  Y = JOIN'; if (sm.textContent !== t) sm.textContent = t; }
  const p = duel ? duelPanel() : null;
  if (!p) { if (duelEl.classList.contains('on')) { duelEl.className = ''; duelEl.innerHTML = ''; duelActs = []; } return; }
  const sig = duel.ui + '|' + p.h + '|' + p.acts.map(a => a.label).join(',') + '|' + duel.focus;
  if (sig === duel.sig) return;
  const keepInput = duel.ui === 'code' && document.getElementById('vscode') && duel.sig.startsWith('code|');
  duel.sig = sig; duelActs = p.acts; duel.focus = clamp(duel.focus, 0, Math.max(0, p.acts.length - 1));
  duelEl.className = 'on' + (p.clear ? ' clear' : '');
  const btns = p.acts.map((a, i) => '<button type="button" class="vsb' + (a.alt ? ' alt' : '') + (i === duel.focus ? ' on' : '') + '" data-i="' + i + '">' + a.label + '</button>').join('');
  if (keepInput) { duelEl.querySelectorAll('.acts button').forEach((b, i) => b.classList.toggle('on', i === duel.focus)); return; }
  duelEl.innerHTML = '<div class="vsp">' + p.h + (btns ? '<div class="acts">' + btns + '</div>' : '') + '</div>';
  if (duel.ui === 'code') { const i = document.getElementById('vscode'); if (i) setTimeout(() => i.focus(), 30); }
}
// keyboard / gamepad while a duel panel is up (returns true when it took the key)
function duelKey(k) {
  const d = duel; if (!d) return false;
  if (d.ui === 'play' && !paused) return false;
  if (d.ui === 'play' && paused && (k === 'KeyP' || k === 'Escape')) return false;   // normal unpause
  const n = duelActs.length;
  if (k === 'ArrowLeft' || k === 'ArrowUp') { if (n) { d.focus = (d.focus - 1 + n) % n; Sound.play('tick'); } }
  else if (k === 'ArrowRight' || k === 'ArrowDown') { if (n) { d.focus = (d.focus + 1) % n; Sound.play('tick'); } }
  else if (k === 'Enter' || k === 'NumpadEnter' || k === 'Space' || k === 'KeyZ') { const a = duelActs[d.focus]; if (a) { Sound.play('tick'); a.fn(); } }
  else if (k === 'Escape' || k === 'Backspace') { if (d.ui !== 'play') duelQuit(); }
  d.sig = ''; return true;
}
function drawDuelHUD() {
  const d = duel; if (!d || d.ui !== 'play') return;
  const ty = SA.t, y = ty + U * 8.4, sz = U * 1.6, col = '#ff6ad5';
  const rv = d.rivalLeft ? 'RIVAL LEFT' : 'RIVAL ' + d.rival.sc + '  L' + d.rival.L + (d.rival.ph === 'over' ? '  OUT' : d.rival.ph === 'warp' ? '  WARP' : '');
  text(rv, W / 2, y, sz, col, 'center', 0.95);
  if (!d.rivalLeft && d.rival.ph !== 'over') { const n = Math.min(d.rival.lv, 6), w = U * 2.4; for (let i = 0; i < n; i++) drawClawIcon(W / 2 - (n - 1) * w / 2 + i * w, y + U * 2.6, U * 1.9, col); }
  const tot = d.pend.reduce((a, p) => a + p.n, 0);
  if (tot > 0 && !d.over) {
    const tmin = Math.min(...d.pend.map(p => p.t)), pulse = 0.6 + 0.4 * Math.sin(T * 16);
    text('SURGE x' + tot + (tmin > 0 ? '  IN ' + Math.ceil(tmin) : '  NOW'), W / 2, y + U * 5.6, U * 2.1, '#ff3d6e', 'center', pulse);
    // the far end of the tube flickers red where they will climb out
    if (inGame() && web && web.pts) { ctx.save(); ctx.globalAlpha = 0.25 + 0.35 * pulse * (1 - Math.min(1, tmin / DUEL.warn)); ctx.strokeStyle = '#ff3d6e'; ctx.lineWidth = LW(1.4); ctx.beginPath();
      for (let i = 0; i <= web.n - (web.closed ? 0 : 1); i++) { const q = rail(i), pp = proj(q[0], q[1], LL); if (!pp) continue; if (i === 0) ctx.moveTo(pp[0], pp[1]); else ctx.lineTo(pp[0], pp[1]); }
      if (web.closed) ctx.closePath(); ctx.stroke(); ctx.restore(); }
  }
}
// surge flippers wear a hot pink diamond so you know where the attack is
function drawSurgeMarks() {
  if (!duel) return;
  let any = false;
  for (const e of enemies) {
    if (!e.surge || e.dead || e.spawnT < 0.3) continue;
    const c = centerOf(e), pp = proj(c[0], c[1], Math.max(0.02, c[2])); if (!pp) continue;
    if (!any) { any = true; ctx.save(); ctx.strokeStyle = '#ff3d6e'; ctx.lineWidth = LW(1.1); ctx.globalAlpha = 0.85; }
    const r = Math.max(3 * DPR, laneWidthPx(wrapLane(e.lane), Math.max(0.02, c[2])) * 0.22);
    ctx.beginPath(); ctx.moveTo(pp[0], pp[1] - r); ctx.lineTo(pp[0] + r, pp[1]); ctx.lineTo(pp[0], pp[1] + r); ctx.lineTo(pp[0] - r, pp[1]); ctx.closePath(); ctx.stroke();
  }
  if (any) ctx.restore();
}

/* ============================== loop ============================== */
// Rendering resolution: full devicePixelRatio x supersampling (default 2x), capped at
// ~9.4 MP (~5 MP on phones / tablets, to hold 60 fps) for performance; the browser downsamples the canvas for anti-aliased, crisp lines.
// Adaptive: if the frame rate sags the supersample factor steps down. ?ss=1..3 overrides.
const SS_FIXED = parseFloat(params.get('ss')) || 0;
let SS = SS_FIXED || 2, slowT = 0, fastT = 0;
const MAX_PIX = IS_MOBILE ? 5e6 : 9.4e6;
function resize() {
  const cw = Math.max(1, innerWidth), ch = Math.max(1, innerHeight), dpr = window.devicePixelRatio || 1;
  canvas.style.width = cw + 'px'; canvas.style.height = ch + 'px';   // exactly the visible viewport (iOS 100vh includes hidden toolbars)
  // never below native device resolution (dpr capped at 3); the pixel cap only limits supersampling
  const nat = Math.min(Math.max(dpr, 1), 3);
  let s = nat * SS; s = Math.min(s, Math.sqrt(MAX_PIX / (cw * ch))); s = Math.max(s, nat);
  DPR = s;
  W = Math.max(1, Math.round(cw * s)); H = Math.max(1, Math.round(ch * s));
  canvas.width = W; canvas.height = H;
  // glow buffers sized from CSS pixels so the bloom looks the same at any internal resolution
  buildMips(cw);
  U = Math.min(W, H) / 100;
  const sa = readSafe(); TC.sa = sa; SA = { l: sa.l * s, r: sa.r * s, t: sa.t * s, b: sa.b * s };
  touchLayout();
  if (inGame() || state === 'gameover') view = computeView(web);
}
addEventListener('resize', resize);
addEventListener('orientationchange', () => { resize(); setTimeout(resize, 350); });   // iOS updates safe-area insets a moment later
resize();
let last = performance.now(), fps = 60;
let frameErrs = 0;
function frame(now) {
  requestAnimationFrame(frame);
  try { frameBody(now); frameErrs = 0; }
  catch (err) {
    // never a silent black screen: report it (banner with RELOAD) and keep the loop alive in case it was transient
    console.error(err);
    if (++frameErrs >= 3 && window.__vortexError) window.__vortexError((err && err.message) || String(err));
    paused = paused || frameErrs >= 3;
  }
}
function frameBody(now) {
  let dt = (now - last) / 1000; last = now; if (dt > 0.1) dt = 0.1; if (dt > 0) fps = lerp(fps, 1 / dt, 0.05);
  pollPad();
  if (duel) duelTick(dt); else duelUI();
  Music.update(dt);
  if (!SS_FIXED && !document.hidden && dt > 0) {
    // only step down for sustained slowness (fps < 45 for 3 s of real, non-hitch frames); never below native res
    if (fps < 45 && SS > 1 && dt < 0.09) { slowT += dt; if (slowT > 3) { SS = Math.max(1, SS - 0.5); resize(); slowT = 0; fps = 60; } } else slowT = Math.max(0, slowT - dt * 2);
  }
  if (!paused && !window.__freeze) { let rem = dt; while (rem > 1e-6) { const h = Math.min(rem, 1 / 120); update(h); rem -= h; } }
  render(); renderN++;
  touchSync();
  if (DEBUG) text(Math.round(fps) + ' FPS', W - U * 2, H - U * 6, U * 1.3, '#0f0', 'right');
}
requestAnimationFrame(frame);

// hooks for automated testing / debugging
window.VORTEX = {
  get state() { return { touch: touch.on, touchMode: TC.mode, fire: touch.fire, auto: touch.on ? touch.auto : autofire, pos: player.pos, aim: player.aim, mines: mines.length, armed: mines.filter(m => m.armed).length, shards: shards.length, zfx: !!zfx, dpr: DPR, ss: SS, res: W + 'x' + H, sub: player.sub, lean: player.lean, music: Music.track ? Music.track.L : 0, musicOn: !!Music.timer, state, paused, level, score, lives, zapUses, enemies: enemies.length, pool: pool.length, spikes: spikes.slice(), web: web.name, lane: player.lane, pz: player.z, camZ }; },
  debug: DEBUG,
  setInvincible(v) { invincible = !!v; },
  clearLevel() { pool = []; enemies = []; eshots = []; if (state === 'play') startWarp(); },
  spawn(type, lane, z) { const e = makeEnemy(type, lane, z == null ? 1 : z); e.spawnT = 1; enemies.push(e); return e.id; },
  setSpikes(v) { for (let i = 0; i < web.n; i++) spikes[i] = v; },
  setSpike(l, v) { spikes[wrapLane(l)] = v; if (v > 0.02) tube.laid = true; },   // as if a spiker laid it
  hiscores: () => hiscores.slice(),
  setLives(v) { lives = v; },
  addScore(v) { addScore(v); },
  freeze(v) { window.__freeze = !!v; },
  attractMode(m) { attract.mode = m; attract.modeT = 0; },
  // test harness: deterministic fast-forward (call freeze(true) first so the rAF loop doesn't also advance)
  key(code, down) { keys[code] = !!down; },
  step(sec, until, noRender) { const n = Math.round(sec * 120); let done = sec; for (let i = 0; i < n; i++) { update(1 / 120); if (until && until()) { done = i / 120; break; } } if (!noRender) { render(); touchSync(); } return done; }, // noRender: fast headless bots
  clearEShots() { eshots = []; },
  wardenTest(id, o) {
    const e = enemies.find(x => x.id === id);
    if (e && o) Object.assign(e, o);
    return e ? { id: e.id, z: e.z, lane: e.lane, vent: e.vent, shield: e.shield, flipping: e.flipping, dead: e.dead } : null;
  },
  spiralTest: {
    spawn(types) {
      pool = (types || ['flipper', 'flipper', 'flipper']).map(type => type === 'tanker' ? { type, cargo: 'flipper' } : { type });
      waveReset('spiral');
      wave.sweep = wrapLane(player.lane - (web.n >= 14 ? 2 : 1)); wave.sdir = 1;
      const before = new Set(enemies.map(e => e.id));
      for (let i = 0; pool.length && i < 30; i++) { spawnTimer = 0; spawnEnemies(0); }
      return enemies.filter(e => !before.has(e.id)).map(e => { e.spawnT = 1; e.z = 0.6; return e.id; });
    },
    info(id) { const e = enemies.find(x => x.id === id); return e ? { lane: e.lane, linked: !!e.spiral, idx: e.spiralIdx, active: !!(e.spiral && e.spiral.active), path: e.spiral ? e.spiral.path.slice() : [] } : null; },
    get: () => ({ score, streak: wave.spiralStreak || 0, count: run.spirals || 0, heat: player.heat, eshots: eshots.filter(x => !x.dead).length, mines: mines.filter(x => !x.dead).length, spikes: spikes.slice() }),
    hazards() { eshots.push({ lane: wrapLane(player.lane + 3), z: 0.8, pz: 0.8, spin: 0 }); mines.push({ lane: wrapLane(player.lane + 4), z: 0, armed: true, t: 0, life: 7, bump: 0 }); },
    shot(how, id) { const e = enemies.find(x => x.id === id); if (e) killEnemy(e, how); enemies = enemies.filter(x => !x.dead); },
    update() { spiralUpdate(); },
    clearShots() { pshots = []; },
    keepStreak(n) { wave.spiralStreak = n; },
    holdHazards() { for (const es of eshots) { es.z = 0.8; es.pz = 0.8; } }
  },
  pincerTest: {
    spawn(types) {
      pool = (types || ['flipper', 'flipper']).map(type => type === 'tanker' ? { type, cargo: 'flipper' } : { type });
      var oldP = (wave.pincers || []).filter(P => P.active), oldS = wave.pincerStreak || 0; waveReset('pincer'); wave.pincers = oldP; wave.pincerStreak = oldS; spawnTimer = 0;
      const before = new Set(enemies.map(e => e.id));
      for (let i = 0; pool.length && i < 20; i++) { spawnTimer = 0; spawnEnemies(0); }
      // leave the rest of the field as tests need it
      return enemies.filter(e => !before.has(e.id)).map(e => { e.spawnT = 1; e.z = 0.6; return e.id; });
    },
    set(id, o) { const e = enemies.find(x => x.id === id); if (e && o) Object.assign(e, o); return e ? { id: e.id, lane: e.lane, z: e.z, dead: e.dead, charge: e.charge || 0, linked: !!e.pincer, active: !!(e.pincer && e.pincer.active) } : null; },
    other(id, how) { const e = enemies.find(x => x.id === id); if (e) killEnemy(e, how); enemies = enemies.filter(x => !x.dead); },
    update() { pincerUpdate(); },
    get: () => ({ score, streak: wave.pincerStreak || 0, breaks: run.pincers || 0 }),
    clear() { if (wave.pincers) wave.pincers = []; wave.pincerStreak = 0; }
  },
  overloadTest: {
    setup(o) { if (o.heat != null) { player.heat = o.heat; player.overheat = !!o.overheat; } for (const l of o.shots || []) eshots.push({ lane: wrapLane(l), z: 0.8, pz: 0.8, spin: 0 }); },
    get: () => ({ heat: player.heat, overheat: !!player.overheat, score, eshots: eshots.filter(x => !x.dead).map(x => x.lane), bolts: bolts.length, overloads: run.overloads || 0, lanes: web.n, closed: web.closed }),
    clearShots(l) { eshots.forEach(x => { if (x.lane === l) x.dead = true; }); eshots = eshots.filter(x => !x.dead); }
  },
  emptyField() { pool = []; enemies = []; eshots = []; pshots = []; mines = []; pups = []; spikes.fill(0); },
  pups: () => pups.map(p => ({ lane: p.lane, z: p.z, rimT: p.rimT })),
  dropPup(lane, z) { pups.push({ lane: wrapLane(lane), z: z == null ? 0.5 : z, t: 0, rimT: 0, spin: 0 }); pupStats.dropped++; },
  shortCircuit: () => Object.assign({ pts: SHORT.pts, maxZ: SHORT.maxZ }, shortStats),
  cleanTube: () => ({ laid: tube.laid, cuts: tube.cuts, n: tube.n, pts: tube.pts, hint: tube.hint, hintShown: tube.hintShown, last: tube.last, next: cleanTubePts(level), left: spikes.filter(v => v > 0.02).length }),
  fuseChain: () => Object.assign({ reach: CHAIN.reach, dz: CHAIN.dz, per: CHAIN.pts, rings: chainRings.length }, chainStats),
  renderFrames: () => renderN,
  chainSight: () => ({ frames: chainSight.frames, open: chainSight.open, best: chainSight.best, drawn: chainSight.now.length,
    now: state === 'play' && player.alive ? enemies.filter(e => !e.dead && e.type === 'fuseball' && !e.atRim && e.z >= 0.04 && e.spawnT >= 1).map(e => ({ id: e.id, open: fuseOpen(e), victims: chainVictims(e).map(o => o.id) })).filter(x => x.victims.length).map(x => ({ ...x, n: x.victims.length })) : [] }),
  zapRecharge: () => Object.assign({}, ZRC, zrc ? JSON.parse(JSON.stringify(zrc)) : {}, { zapUses }),
  zrcGain: (n, why) => { zrcGain(n || 1, why || 'rim'); return zrc.meter; },
  rimShot: () => Object.assign({ pts: RIM.pts, clutchPts: RIM.clutchPts, clutchK: RIM.clutchK, flash: !!rimFlash }, rimStats),
  shotStop: () => Object.assign({ pts: STOP.pts, closePts: STOP.closePts, warnZ: SHOT_WARN_Z }, stopStats),
  jump: () => ({ has: power.jump, air: airborne(), h: jumpH(), cd: jump.cd, n: jump.n, dodged: jump.dodged }),
  doJump: () => doJump(),
  bonus: () => { const b = warp && warp.bonus; return { tokens, clean: cleanLevel, active: !!(state === 'warp' && b), stats: JSON.parse(JSON.stringify(bonusStats)),
    b: b ? { t: b.t, passed: b.passed, missed: b.missed, streak: b.streak, pts: b.pts, end: b.end, gates: b.gates.map(g => ({ lane: g.lane, at: g.at, res: g.res, z: (g.at - b.t) / BONUS.travel })) } : null }; },
  giveToken: () => giveToken(false),
  setTokens: v => { tokens = clamp(v | 0, 0, BONUS.need); },
  bonusCfg: () => Object.assign({}, BONUS),
  power: () => ({ laser: power.laser, jump: power.jump, droid: power.droid ? { pos: power.droid.pos, lane: power.droid.lane, until: power.droid.until } : null, n: power.n, kills: pupKills, next: pupNext, stats: Object.assign({}, pupStats) }),
  shotList: () => pshots.map(s => ({ lane: s.lane, z: s.z, laser: !!s.laser, droid: !!s.droid, pierce: s.pierce || 0 })),
  setLane(l, sub) { placeClaw(wrapLane(l), sub || 0); },
  setAuto(v) { if (touch.on) { touch.auto = !!v; autoSync(); } else autofire = !!v; },
  mineList: () => mines.map(m => ({ lane: m.lane, z: m.z, armed: m.armed })),
  addMine(lane, z, armed) { mines.push({ lane, z: armed ? 0 : z, armed: !!armed, t: 0, life: armed ? 7 : 0, bump: 0 }); },
  enemy: id => { const e = enemies.find(e => e.id === id); return e ? { dead: !!e.dead, type: e.type, lane: e.lane, z: e.z, ph: e.ph, shield: e.shield, vent: e.vent, x: e.x, mode: e.mode, flipping: e.flipping } : null; },
  setEnemy(id, o) { const e = enemies.find(e => e.id === id); if (e) Object.assign(e, o); },
  rimPoint(c) { const q = railF(c), p = proj(q[0], q[1], 0); return p ? { x: p[0] / DPR, y: p[1] / DPR } : null; },
  rimCenter() { let x = 0, y = 0; for (let i = 0; i < web.n; i++) { const q = railF(i), p = proj(q[0], q[1], 0); x += p[0]; y += p[1]; } return { x: x / web.n / DPR, y: y / web.n / DPR }; },
  superzap() { superzap(); },
  params: L => L ? levelParams(L) : Object.assign({}, LP),
  poolCounts: L => poolCounts(L),
  grabStats: () => ({ ...grabStats }),
  fuseHopTell: () => ({ wind: FUSE_HOP_TELL.wind, waits: FUSE_HOP_TELL.waits, hops: FUSE_HOP_TELL.hops, frames: FUSE_HOP_TELL.frames, coiling: enemies.filter(e => !e.dead && e.type === 'fuseball' && e.hopWind > 0).map(e => ({ id: e.id, rail: e.rail, to: e.hopTo, w: +e.hopWind.toFixed(3) })) }),
  rimTell: () => ({ wind: RIM_TELL.wind, flip: RIM_TELL.flip, waits: RIM_TELL.waits, flips: RIM_TELL.flips, frames: pivotFrames, adj: enemies.filter(e => e.z <= 0 && e.adjT > 0).map(e => ({ id: e.id, lane: e.lane, adjT: +e.adjT.toFixed(3) })) }),
  enemyList: () => enemies.map(e => ({ id: e.id, type: e.type, lane: e.lane, z: e.z, flipping: e.flipping, ft: e.ft, dir: e.dir, landT: e.landT, atRim: e.atRim, rail: e.rail, jumping: e.jumping })),
  fire: () => ({ heat: player.heat, overheat: player.overheat, shots: pshots.length, cd: player.fireCd, sputter: heatStats.sputter, overheats: heatStats.overheats, tip: heatStats.tip }),
  deathKind: () => death ? death.kind : null,
  killCam: () => ({ shown: killCamStats.shown, frames: killCamStats.frames, last: killCamStats.last, active: !!(state === 'dying' && death && death.cam && death.t <= KILLCAM_SEC), cur: death && death.cam ? { kind: death.cam.kind, label: death.cam.label, sub: death.cam.sub, lane: death.cam.lane, drawn: death.cam.drawn, scr: death.cam.scr } : null, sec: KILLCAM_SEC, W, H }),
  runReport: () => runReport(),
  breakFree: () => ({ ...breakFreeStats, can: canBreakFree(), grace: graceT, z: player.z, windowZ: BREAK_FREE_Z }),
  tryBreakFree() { return breakFree(); },
  cont: () => Object.assign({ state, min: CONT_MIN, sec: CONT_SEC }, cont),
  shotWarn: () => shotWarnLevel(),
  shotWarnCues: () => shotWarnCues,
  eshotCharges: () => eshotCharges,
  chargingList: () => enemies.filter(e => e.charge > 0).map(e => ({ lane: e.lane, z: e.z, charge: e.charge })),
  eshotList: () => eshots.map(s => ({ lane: s.lane, z: s.z, warned: !!s.warned })),
  haptics: () => ({ on: Haptics.on, src: Haptics.src, log: Haptics.log.slice(), padHeld: Object.keys(pad.prev).filter(k => pad.prev[k]) }),
  shotWarnFrames: () => shotWarnFrames,
  spikeGuide: () => ({ ahead: spikeGuide.ahead, dz: spikeGuide.dz, lane: spikeGuide.lane, safe: spikeGuide.safe.slice(), frames: spikeGuide.frames, beeps: spikeGuide.beeps, steered: spikeGuide.steered }),
  grabWarn: () => ({ threats: rimThreats().map(t => ({ id: t.e.id, type: t.e.type, d: t.d, landT: t.e.landT, imminent: !!t.e.gimminent })), frames: grabWarnFrames, cues: grabWarnCues, imminent: grabImminentCues }),
  deathTips: () => Object.assign({}, deathTipCount),
  fuseDeaths: () => Object.assign({}, fuseDeaths),
  fuseFair: () => Object.assign({ minTell: FUSE_MIN_TELL }, fuseFair),
  fuseNotch: () => Object.assign({ on: FUSE_NOTCH_ON, hold: FUSE_NOTCH }, fuseNotch),
  flipClash: () => Object.assign({ on: FLIP_CLASH_ON }, flipClashStats),
  webPulse: () => Object.assign({ on: WEB_PULSE_ON, heat: Music.heat }, webPulse),
  aimTo: c => aimTo(c),
  rightStick: () => ({ on: RS.on, ax: pad.ax, rx: pad.rx, ry: pad.ry, rm: pad.rm, aims: rsStats.aims, frames: rsStats.frames, aim: player.aim, pos: player.pos, lane: player.lane, closed: web.closed, n: web.n }),   // the mouse / touch absolute-aim path (tests)
  fuseArrive: () => fuseArrive.slice(), panLog: () => Sound.panLog.slice(), threatPan: f => threatPan(f), panOn: v => { if (v != null) { Sound.panOn = !!v; store.set('pan3d', Sound.panOn); } return Sound.panOn; }, audioReady: () => !!(Sound.ac && Sound.ac.createStereoPanner), fuseChase: () => Object.assign({}, fuseChase),
  huntFuse: () => ({ on: HUNT_FUSE.on, label: huntFuse.label, labelFrames: huntFuse.labelFrames, sec: HUNT_FUSE.sec, t: +huntFuse.t.toFixed(3), L: huntFuse.L, live: huntFuseLive(), left: huntFuse.L === level ? Math.max(0, HUNT_FUSE.sec - huntFuse.t) : HUNT_FUSE.sec, burns: huntFuse.burns, fizzled: huntFuse.fizzled, frames: huntFuse.frames, ticks: huntFuse.ticks }),
  fuseHop: () => ({ hops: FUSE_HOP.hops, linger: FUSE_HOP.linger, drops: FUSE_HOP.drops, hunts: FUSE_HOP.hunts, told: FUSE_HOP.toldL === level, hunting: fuseHunt() }),
  fuseLock: () => Object.assign({ window: FUSE_OPEN.slice() }, fuseLock),
  fuseOpen: id => { const e = enemies.find(e => e.id === id); return !!(e && fuseOpen(e)); },
  fuseWarn: () => ({ threats: fuseThreats().map(t => ({ id: t.e.id, type: t.e.type, d: t.d, jump: !!t.jump, landing: !!t.landing, climbing: !!t.climbing })), frames: fuseWarnFrames, cues: fuseWarnCues, landFrames: fuseLandFrames, landCues: fuseLandCues, grace: FUSE_LAND_GRACE, landZ: FUSE_LAND_Z }),
  zapKill: () => Object.assign({}, zapKill), zapSpare: () => Object.assign({ dwell: ZAP_DWELL }, zapSpare),
  zapWarn: () => ({ cues: zapWarnCues, pulsing, pulseAmt, armed: zapWarnArmed, chargeCues: zapCharge.cues, lead: zapCharge.lead.slice(), prog: zapCharge.prog, safe: zapCharge.safe, label: zapCharge.label, drawn: zapCharge.drawn, period: LP && LP.pulsePeriod, chargeFrac: PULSE_CHARGE }),
  addEShot(lane, z) { eshots.push({ lane, z, pz: z, spin: 0 }); },
  messages: () => msgs.map(m => m.text),
  msgLayout: () => ({ band: msgBand(), drawn: msgDrawn.slice(), W, H, DPR, ctrlTop: touch.ctrlTop, touch: touch.on }),
  // touch-test helpers (CSS px)
  selectIdx: () => select.idx,
  selectBoxes: () => selRects.map(r => ({ x: (r[0] + r[2] / 2) / DPR, y: (r[1] + r[3] / 2) / DPR, idx: r[4] })),
  webBounds() { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const q of web.pts) for (const zw of [-0.18, LL]) { const a = proj(q[0], q[1], zw); if (!a) continue; x0 = Math.min(x0, a[0]); x1 = Math.max(x1, a[0]); y0 = Math.min(y0, a[1]); y1 = Math.max(y1, a[1]); } return { x0: x0 / DPR, x1: x1 / DPR, y0: y0 / DPR, y1: y1 / DPR }; },
  touchStepPx: () => TC.stepPx,
  shotsFired: () => shotsFired,
  muted: () => Sound.muted,
  fps: () => Math.round(fps),
  wave: () => ({ kind: wave.kind, queued: wave.q.length, packs: Object.keys(wave.packs).length, packClears, log: wave.log.slice() }),
  waveKind: L => waveKind(L),
  kill(id, zapped) { const e = enemies.find(e => e.id === id); if (!e) return false; if (zapped) zap.kill = true; killEnemy(e, !zapped); zap.kill = false; enemies = enemies.filter(e => !e.dead); return true; },
  score: () => score,
  playerLane: () => player.lane,
  laneHasTarget: l => laneHasTarget(l == null ? player.lane : l),
  webInfo: () => ({ n: web.n, closed: web.closed }),
  voice: () => ({ on: Voice.on, ok: Voice.ok, name: Voice.v ? Voice.v.name : null, said: Voice.said, dropped: Voice.dropped, log: Voice.log.slice(), speaking: !!Voice.cur }),
  voiceToggle: () => voiceToggle(),
  gotoLevel(L) { startLevel = L; bonusPending = 0; beginLevel(L); touchSync(); },
  music(dt) { if (dt) Music.updateHeat(dt); return { heat: Music.heat, raw: Music.heatRaw, peak: Music.heatPeak, target: musicHeat(), cut: Music.lp ? Music.lp.frequency.value : null, drive: Music.driveNotes, stabs: Music.stabs, timer: !!Music.timer, cur: Music.cur }; },
  // ONLINE VS
  duel: () => duel ? { role: duel.role, ui: duel.ui, rival: Object.assign({}, duel.rival), rivalOver: duel.rivalOver, rivalLeft: duel.rivalLeft, over: duel.over, idx: duel.idx,
    pend: duel.pend.map(p => ({ n: p.n, t: p.t })), earned: duel.earned, sent: duel.sent, recv: duel.recv, countered: duel.countered, landed: duel.landed, why: Object.assign({}, duel.why),
    focus: duel.focus, cd: duel.countdown, acts: duelActs.map(a => a.label), result: duelResult(), mineAgain: duel.mineAgain, theirAgain: duel.theirAgain, surgeLive: enemies.filter(e => e.surge && !e.dead).length,
    surgePool: pool.filter(p => p.surge).length, net: { status: Net.st.status, code: Net.st.code, slot: Net.st.slot, role: Net.st.role } } : null,
  duelHost: () => duelHost(), duelJoin: () => duelJoin(), duelJoinCode: c => duelJoinCode(c), duelQuit: () => duelQuit(), duelAct(label) { const a = duelActs.find(a => a.label === label); if (!a) throw new Error('no ' + label + ' in ' + duelActs.map(a => a.label).join('|')); a.fn(); if (duel) duel.sig = ''; },
  duelEarn: (n, why) => duelEarn(n, why || 'test'), duelConst: DUEL,
  setPaused(v) { paused = !!v; },
  zap2: () => ({ smart: ZAP2_SMART, n: zap2.n, told: zap2.told, last: zap2.last }),
  zapSight: () => { const r = zapSightTarget(); return { on: ZSIGHT_ON, min: ZSIGHT_MIN, frames: zapSight.frames, shows: zapSight.shows, told: zapSight.told, target: r ? { id: r.e.id, type: r.e.type, lane: r.e.type === 'fuseball' ? wrapLane(Math.round(r.e.rail)) : r.e.lane, z: +r.e.z.toFixed(3), threat: +r.th.toFixed(1) } : null }; },
  surgeIds: () => enemies.filter(e => e.surge && !e.dead).map(e => e.id),
};
})();
