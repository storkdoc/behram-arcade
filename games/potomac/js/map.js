/* POTOMAC QUEST: map.js  full-screen map (pre-rendered from OSM land cover + roads, pan/zoom,
   rotate-with-heading option, tap to navigate) and the rotating minimap. */
import { W, roadWidth } from './data.js';
import { S as SEARCH } from './nav.js';
import { LANDMARKS } from './render.js';
const LC = ['#dfe3d2', '#9cc3e6', '#b9d3a0', '#c8e0ab', '#bde3a4', '#e9e7e0', '#ece3dc', '#e2ddd8', '#efecc9', '#dcdcdc', '#c4d6b4', '#e8e0c8', '#cbdcb5', '#b5dba0', '#d0d0d0', '#e9e2d6', '#9cc3e6'];
const RC = ['#f1a55e', '#f6c26b', '#fbd77f', '#fff1a8', '#ffffff', '#ffffff', '#ffffff', '#f6f6f6', '#ffffff'];
let base = null; const MPP = 14; // metres per pixel of the pre-rendered map
function buildBase() {
  const w = Math.ceil((W.x1 - W.x0) / MPP), h = Math.ceil((W.z1 - W.z0) / MPP); const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  const img = g.createImageData(w, h); const pal = LC.map(s => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)]);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const li = Math.min(W.lw - 1, Math.floor(i * MPP / W.ls)), lj = Math.min(W.lh - 1, Math.floor(j * MPP / W.ls)); let k = W.land[lj * W.lw + li]; const di = Math.min(W.dw - 1, Math.round(i * MPP / W.ds)), dj = Math.min(W.dh - 1, Math.round(j * MPP / W.ds)); if (W.wat[dj * W.dw + di]) k = 1; const p = pal[k] || pal[0]; const hh = W.h[dj * W.dw + di]; const sh = 0.92 + Math.min(0.08, hh / 1500); const o = (j * w + i) * 4; img.data[o] = p[0] * sh; img.data[o + 1] = p[1] * sh; img.data[o + 2] = p[2] * sh; img.data[o + 3] = 255; }
  g.putImageData(img, 0, 0); g.lineCap = 'round'; g.lineJoin = 'round';
  const P = W.P; for (const pass of [0, 1]) for (let cls = 8; cls >= 0; cls--) { g.beginPath(); for (let e = 0; e < W.ne; e++) { const wy = W.ways[W.eW[e]]; if (wy[2] !== cls) continue; for (let i = W.eO[e]; i < W.eO[e + 1]; i++) { const x = (P[i * 3] - W.x0) / MPP, y = (P[i * 3 + 1] - W.z0) / MPP; if (i === W.eO[e]) g.moveTo(x, y); else g.lineTo(x, y); } }
    const wd = Math.max(0.6, [2.6, 2.2, 1.9, 1.6, 1.3, 1, 0.9, 0.5, 0.8][cls]); g.lineWidth = pass ? wd : wd + 1.2; g.strokeStyle = pass ? RC[cls] : 'rgba(120,110,100,0.55)'; g.stroke(); }
  base = c; return c;
}
export class MapView {
  constructor(canvas, o) { this.c = canvas; this.o = o; this.cx = 0; this.cz = 0; this.scale = 4; this.ptr = new Map();
    const pd = e => { this.c.setPointerCapture(e.pointerId); this.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() }); };
    const pm = e => { const p = this.ptr.get(e.pointerId); if (!p) return; if (this.ptr.size === 1) { this.cx -= (e.clientX - p.x) * this.scale; this.cz -= (e.clientY - p.y) * this.scale; } else if (this.ptr.size === 2) { const [a, b] = [...this.ptr.values()]; const d0 = Math.hypot(a.x - b.x, a.y - b.y); p.x = e.clientX; p.y = e.clientY; const d1 = Math.hypot(a.x - b.x, a.y - b.y); if (d0 > 0) this.scale = Math.min(40, Math.max(0.4, this.scale * d0 / d1)); } p.x = e.clientX; p.y = e.clientY; this.draw(); };
    const pu = e => { const p = this.ptr.get(e.pointerId); this.ptr.delete(e.pointerId); if (p && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 8 && performance.now() - p.t < 500 && this.ptr.size === 0) { const r = this.c.getBoundingClientRect(); const x = this.cx + (e.clientX - r.left - r.width / 2) * this.scale, z = this.cz + (e.clientY - r.top - r.height / 2) * this.scale; this.o.onPick(x, z); } };
    canvas.addEventListener('pointerdown', pd); canvas.addEventListener('pointermove', pm); canvas.addEventListener('pointerup', pu); canvas.addEventListener('pointercancel', e => this.ptr.delete(e.pointerId));
    canvas.addEventListener('wheel', e => { e.preventDefault(); this.scale = Math.min(40, Math.max(0.4, this.scale * Math.exp(e.deltaY * 0.0015))); this.draw(); }, { passive: false }); }
  open(p, G, story) { this.G = G; this.story = story; if (!base) buildBase(); this.cx = p.x; this.cz = p.z; this.p = p; this.scale = 4; this.draw(); }
  center(x, z) { this.cx = x; this.cz = z; this.draw(); }
  draw() {
    const c = this.c, dpr = Math.min(2, devicePixelRatio || 1); const w = c.clientWidth, h = c.clientHeight; if (c.width !== w * dpr) { c.width = w * dpr; c.height = h * dpr; } const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#9cc3e6'; g.fillRect(0, 0, w, h);
    const s = this.scale, sx = x => w / 2 + (x - this.cx) / s, sz = z => h / 2 + (z - this.cz) / s;
    g.imageSmoothingEnabled = s > MPP / 2; g.drawImage(base, sx(W.x0), sz(W.z0), base.width * MPP / s, base.height * MPP / s);
    // detailed roads when zoomed in
    if (s < 6) { const P = W.P; const x0 = this.cx - w / 2 * s, x1 = this.cx + w / 2 * s, z0 = this.cz - h / 2 * s, z1 = this.cz + h / 2 * s; g.lineCap = 'round'; const seen = new Set();
      for (let cx = Math.floor(x0 / 50); cx <= Math.floor(x1 / 50); cx++) for (let cz = Math.floor(z0 / 50); cz <= Math.floor(z1 / 50); cz++) { const l = W.seg.get(cx * 100000 + cz); if (!l) continue; for (let n = 0; n < l.length; n += 2) { const e = l[n], i = l[n + 1]; const key = i; if (seen.has(key)) continue; seen.add(key); const wy = W.ways[W.eW[e]]; g.strokeStyle = RC[wy[2]]; g.lineWidth = Math.max(1, roadWidth(wy) / s); g.beginPath(); g.moveTo(sx(P[i * 3]), sz(P[i * 3 + 1])); g.lineTo(sx(P[i * 3 + 3]), sz(P[i * 3 + 4])); g.stroke(); } }
      // street names
      if (s < 2.5) { g.font = '600 11px sans-serif'; g.fillStyle = '#334'; g.textAlign = 'center'; const done = new Set(); for (let e = 0; e < W.ne; e++) { const wy = W.ways[W.eW[e]]; if (wy[0] < 0 || W.eLen[e] < 60 * s) continue; const m = Math.floor((W.eO[e] + W.eO[e + 1]) / 2); const x = P[m * 3], z = P[m * 3 + 1]; if (x < x0 || x > x1 || z < z0 || z > z1) continue; const k = wy[0] + ':' + Math.round(x / (300 * s)) + ':' + Math.round(z / (300 * s)); if (done.has(k)) continue; done.add(k); const a = Math.atan2(P[m * 3 + 4] - P[m * 3 + 1], P[m * 3 + 3] - P[m * 3]); g.save(); g.translate(sx(x), sz(z)); g.rotate(Math.abs(a) > Math.PI / 2 ? a + Math.PI : a); g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 3; g.strokeText(W.names[wy[0]], 0, -3); g.fillText(W.names[wy[0]], 0, -3); g.restore(); } } }
    // places
    g.textAlign = 'center'; for (const p of SEARCH.pois || []) { const big = /place:(city|town|village)/.test(p.cat), mid = /place:(suburb|neighbourhood|locality|quarter)/.test(p.cat); if (!(big || (mid && s < 10))) continue; g.font = big ? '800 15px sans-serif' : '600 11px sans-serif'; g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 3; g.fillStyle = big ? '#223' : '#445'; g.strokeText(p.name, sx(p.x), sz(p.z)); g.fillText(p.name, sx(p.x), sz(p.z)); }
    for (const l of LANDMARKS) { if (!l.x) continue; g.fillStyle = '#7a4fd8'; g.beginPath(); g.arc(sx(l.x), sz(l.z), 5, 0, 7); g.fill(); g.font = '700 11px sans-serif'; g.fillStyle = '#3b2a6a'; g.fillText(l.name, sx(l.x), sz(l.z) - 9); }
    // route, mission markers, player
    const G = this.G; if (G.route) { g.strokeStyle = '#2b6fe0'; g.lineWidth = 5; g.beginPath(); G.route.pts.forEach((q, i) => i ? g.lineTo(sx(q[0]), sz(q[1])) : g.moveTo(sx(q[0]), sz(q[1]))); g.stroke(); }
    if (this.story) for (const m of this.story.markers()) { g.fillStyle = m.color || '#ffb020'; g.beginPath(); g.arc(sx(m.x), sz(m.z), 7, 0, 7); g.fill(); g.strokeStyle = '#000'; g.lineWidth = 1.5; g.stroke(); }
    const p = window.PQ.player(); g.save(); g.translate(sx(p.x), sz(p.z)); g.rotate(p.yaw + Math.PI / 2); g.fillStyle = '#1d5fd1'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -10); g.lineTo(7, 8); g.lineTo(0, 4); g.lineTo(-7, 8); g.closePath(); g.fill(); g.stroke(); g.restore();
    // scale bar
    const mi = s * 120 / 1609; g.fillStyle = '#223'; g.font = '11px sans-serif'; g.textAlign = 'left'; g.fillRect(14, h - 70, 120, 3); g.fillText(mi < 0.2 ? Math.round(mi * 5280) + ' ft' : mi.toFixed(1) + ' mi', 14, h - 76); g.fillText('© OpenStreetMap contributors', 14, h - 52);
  }
}
export function drawMini(c, p, G, story, r, guide) {
  const dpr = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight; if (!w) return; if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
  const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); const night = window.PQ.world && window.PQ.world.u.uNight.value > 0.5;
  g.fillStyle = night ? '#1c232b' : '#e8eadf'; g.fillRect(0, 0, w, h);
  const scale = Math.max(0.7, Math.min(2.4, 0.8 + Math.abs(p.v) * 0.05)); // m per px
  g.save(); g.translate(w / 2, h * 0.62); g.rotate(-p.yaw - Math.PI / 2); g.scale(1 / scale, 1 / scale); g.translate(-p.x, -p.z);
  const R = Math.max(w, h) * scale; const P = W.P; g.lineCap = 'round';
  // water + parks from land cover (coarse)
  const st = 20; for (let z = p.z - R; z < p.z + R; z += st) for (let x = p.x - R; x < p.x + R; x += st) { const i = Math.floor((x - W.x0) / W.ls), j = Math.floor((z - W.z0) / W.ls); if (i < 0 || j < 0 || i >= W.lw || j >= W.lh) continue; const k = W.land[j * W.lw + i]; const di = Math.round((x - W.x0) / W.ds), dj = Math.round((z - W.z0) / W.ds); const wat = W.wat[dj * W.dw + di]; if (wat || k === 1) { g.fillStyle = night ? '#203a55' : '#a7cbe8'; g.fillRect(x, z, st + 1, st + 1); } else if (k === 2 || k === 3 || k === 4) { g.fillStyle = night ? '#22302a' : '#cfe3bd'; g.fillRect(x, z, st + 1, st + 1); } }
  const seen = new Set(); for (let cx = Math.floor((p.x - R) / 50); cx <= Math.floor((p.x + R) / 50); cx++) for (let cz = Math.floor((p.z - R) / 50); cz <= Math.floor((p.z + R) / 50); cz++) { const l = W.seg.get(cx * 100000 + cz); if (!l) continue; for (let n = 0; n < l.length; n += 2) { const e = l[n], i = l[n + 1]; if (seen.has(i)) continue; seen.add(i); const wy = W.ways[W.eW[e]]; g.strokeStyle = night ? (wy[2] <= 3 ? '#7a6a4a' : '#56606c') : (wy[2] <= 1 ? '#f1a55e' : wy[2] <= 3 ? '#fbd77f' : '#ffffff'); g.lineWidth = Math.max(2 * scale, roadWidth(wy)); g.beginPath(); g.moveTo(P[i * 3], P[i * 3 + 1]); g.lineTo(P[i * 3 + 3], P[i * 3 + 4]); g.stroke(); } }
  if (r) { g.strokeStyle = '#2b7cff'; g.lineWidth = 6 * scale; g.beginPath(); const i0 = Math.max(0, (guide && guide.idx) || 0); for (let i = i0; i < r.pts.length && i < i0 + 400; i++) { const q = r.pts[i]; i === i0 ? g.moveTo(q[0], q[1]) : g.lineTo(q[0], q[1]); } g.stroke(); }
  for (const car of G.cars) { if (G.mode === 'car' && car === G.cars[G.active]) continue; g.fillStyle = car.paint === 'light' ? '#c9cdd1' : '#50545a'; g.fillRect(car.phys.x - 3 * scale, car.phys.z - 3 * scale, 6 * scale, 6 * scale); }
  if (story) for (const m of story.markers()) { let x = m.x, z = m.z; const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), lim = R * 0.42; if (d > lim) { x = p.x + dx / d * lim; z = p.z + dz / d * lim; } g.fillStyle = m.color || '#ffb020'; g.beginPath(); g.arc(x, z, 6 * scale, 0, 7); g.fill(); g.strokeStyle = '#000'; g.lineWidth = 1.5 * scale; g.stroke(); }
  g.restore();
  g.fillStyle = '#1d5fd1'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(w / 2, h * 0.62 - 9); g.lineTo(w / 2 + 7, h * 0.62 + 7); g.lineTo(w / 2, h * 0.62 + 3); g.lineTo(w / 2 - 7, h * 0.62 + 7); g.closePath(); g.fill(); g.stroke();
}
