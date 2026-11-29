/* POTOMAC QUEST: nav.js  in-game GPS: search real streets and places from OpenStreetMap,
   edge-based A* on the real road graph (one-ways, turn restrictions, signals, turn costs),
   turn-by-turn instructions, ETA, off-route detection and rerouting. */
import { W, nearRoad, wayName } from './data.js';

class Heap { constructor() { this.k = []; this.v = []; } push(key, val) { const k = this.k, v = this.v; let i = k.length; k.push(key); v.push(val); while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= k[i]) break; [k[p], k[i]] = [k[i], k[p]]; [v[p], v[i]] = [v[i], v[p]]; i = p; } }
  pop() { const k = this.k, v = this.v; const top = v[0]; const lk = k.pop(), lv = v.pop(); if (k.length) { k[0] = lk; v[0] = lv; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < k.length && k[l] < k[m]) m = l; if (r < k.length && k[r] < k[m]) m = r; if (m === i) break; [k[m], k[i]] = [k[i], k[m]]; [v[m], v[i]] = [v[i], v[m]]; i = m; } } return top; } get size() { return this.k.length; } }
const MPS = mph => mph * 0.44704;
const drivable = e => { const w = W.ways[W.eW[e]]; return !(w[6] & 2 && false); };
const allowed = (e, d) => { const o = W.ways[W.eW[e]][5]; return o === 0 || (o === 1 && d === 0) || (o === -1 && d === 1); };
const endV = h => (h & 1) ? W.eA[h >> 1] : W.eB[h >> 1];
const startV = h => (h & 1) ? W.eB[h >> 1] : W.eA[h >> 1];
// heading leaving/entering a vertex along a half-edge
function hdOut(h) { const e = h >> 1, P = W.P; const i = (h & 1) ? W.eO[e + 1] - 1 : W.eO[e], j = (h & 1) ? i - 1 : i + 1; return Math.atan2(P[j * 3 + 1] - P[i * 3 + 1], P[j * 3] - P[i * 3]); }
function hdIn(h) { const e = h >> 1, P = W.P; const i = (h & 1) ? W.eO[e] : W.eO[e + 1] - 1, j = (h & 1) ? i + 1 : i - 1; return Math.atan2(P[i * 3 + 1] - P[j * 3 + 1], P[i * 3] - P[j * 3]); }
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
function edgeCost(e) { const w = W.ways[W.eW[e]]; let v = MPS(w[4]) * (w[2] <= 1 ? 0.95 : w[2] >= 6 ? 0.8 : 0.88); if (w[2] === 7) v = MPS(10); return W.eLen[e] / v; }
function snap(x, z) { return nearRoad(x, z, 400, e => { const w = W.ways[W.eW[e]]; return !(w[6] & 2) && w[2] !== 7 || ((w[6] & 16) === 0 && w[2] === 7 && !(w[6] & 32)); }) || nearRoad(x, z, 800); }
function along(e, i, t) { const P = W.P; let s = 0; for (let k = W.eO[e]; k < i; k++) s += Math.hypot(P[k * 3 + 3] - P[k * 3], P[k * 3 + 4] - P[k * 3 + 1]); return s + Math.hypot(P[i * 3 + 3] - P[i * 3], P[i * 3 + 4] - P[i * 3 + 1]) * t; }

export function route(fx, fz, tx, tz, opts = {}) {
  return route1(fx, fz, tx, tz, opts, snap) || route1(fx, fz, tx, tz, opts, (x, z) => nearRoad(x, z, 900, e => { const w = W.ways[W.eW[e]]; return w[2] <= 5 && !(w[6] & 34); }));
}
function route1(fx, fz, tx, tz, opts, snapF) {
  const s = snapF(fx, fz), g = snapF(tx, tz); if (!s || !g) return null;
  const sAl = along(s.e, s.i, s.t), gAl = along(g.e, g.i, g.t);
  const ne = W.ne, best = new Float64Array(ne * 2).fill(Infinity), prev = new Int32Array(ne * 2).fill(-1);
  const heap = new Heap(); const tgtX = tx, tgtZ = tz; const hv = 31; // heuristic speed m/s
  const H = h => { const v = endV(h); return Math.hypot(W.V[v * 3] - tgtX, W.V[v * 3 + 1] - tgtZ) / hv; };
  const startH = [];
  for (const d of [0, 1]) { if (!allowed(s.e, d) && !opts.ignoreOneway) continue; if (opts.heading !== undefined && !opts.any) { /* prefer forward */ }
    const h = s.e * 2 + d; const rem = d === 0 ? W.eLen[s.e] - sAl : sAl; let c = rem / (edgeCost(s.e) ? W.eLen[s.e] / edgeCost(s.e) : 10);
    if (opts.heading !== undefined) { const hd = Math.atan2(s.dz, s.dx) + (d ? Math.PI : 0); if (Math.abs(wrap(hd - opts.heading)) > 1.9) c += 25; }
    best[h] = c; heap.push(c + H(h), h); startH.push(h); }
  // same-edge trip
  let bestGoal = Infinity, goalH = -1, sameEdge = null;
  if (s.e === g.e) { const d = gAl >= sAl ? 0 : 1; if (allowed(s.e, d)) { sameEdge = d; bestGoal = Math.abs(gAl - sAl) / (W.eLen[s.e] / edgeCost(s.e)); } }
  let pops = 0;
  while (heap.size) {
    const h = heap.pop(); const c = best[h]; if (c + H(h) - 0.001 > bestGoal) break; if (++pops > 900000) break;
    const v = endV(h), e = h >> 1, wIn = W.eW[e];
    const rs = W.rest.get(v); let only = null; if (rs) for (const r of rs) if (r[0] === wIn && r[2] === 1) only = r[1];
    const inHd = hdIn(h);
    for (let k = W.adjO[v]; k < W.adjO[v + 1]; k++) {
      const h2 = W.adj[k], e2 = h2 >> 1, d2 = h2 & 1; if (!allowed(e2, d2)) continue;
      const w2 = W.ways[W.eW[e2]]; if ((w2[6] & 32 || (w2[6] & 16)) && e2 !== g.e) continue;
      if (e2 === e && W.adjO[v + 1] - W.adjO[v] > 1) continue; // no U-turns except at dead ends
      if (only !== null && W.eW[e2] !== only) continue;
      if (rs && rs.some(r => r[0] === wIn && r[1] === W.eW[e2] && r[2] === 0)) continue;
      const turn = wrap(hdOut(h2) - inHd); let tc = Math.abs(turn) < 0.5 ? 0 : turn < 0 ? 4 : 9; if (Math.abs(turn) > 2.6) tc = 30;
      if (W.vf[v] & 1) tc += 9; else if (W.vf[v] & 2) tc += 4;
      // reaching the goal edge: pay the partial distance and stop there
      if (e2 === g.e) { const part = d2 === 0 ? gAl : W.eLen[e2] - gAl; const tot = c + tc + part / (W.eLen[e2] / edgeCost(e2)); if (tot < bestGoal) { bestGoal = tot; goalH = h2; prev[h2] = h; best[h2] = Math.min(best[h2], tot); } continue; }
      const nc = c + tc + edgeCost(e2); if (nc < best[h2]) { best[h2] = nc; prev[h2] = h; heap.push(nc + H(h2), h2); }
    }
  }
  if (sameEdge === null && goalH < 0) return null;
  // reconstruct
  const hs = []; if (goalH >= 0 && !(sameEdge !== null && bestGoal === Math.abs(gAl - sAl) / (W.eLen[s.e] / edgeCost(s.e)))) { let h = goalH; while (h >= 0) { hs.push(h); h = prev[h]; if (hs.length > 20000) break; } hs.reverse(); } else hs.push(s.e * 2 + sameEdge);
  return buildRoute(hs, s, g, sAl, gAl, bestGoal, { x: tx, z: tz });
}
function edgePts(h) { const e = h >> 1, P = W.P, a = []; for (let i = W.eO[e]; i < W.eO[e + 1]; i++) a.push([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]); return (h & 1) ? a.reverse() : a; }
function cut(pts, from, to) { // keep the part of a polyline between arc lengths from..to
  const out = []; let s = 0; for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); const s0 = s, s1 = s + L;
    const lerp = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    if (s1 >= from && s0 <= to) { if (!out.length) out.push(lerp(Math.max(0, (from - s0) / (L || 1)))); if (s1 <= to) out.push(b); else { out.push(lerp((to - s0) / (L || 1))); break; } }
    s = s1; } return out; }
function buildRoute(hs, s, g, sAl, gAl, cost, dest) {
  const pts = [], segs = []; // segs: {h, i0 (index into pts), name}
  hs.forEach((h, k) => {
    let p = edgePts(h); const e = h >> 1, L = W.eLen[e];
    if (k === 0 && e === s.e) p = (h & 1) ? cut(p, L - sAl, L) : cut(p, sAl, L);
    if (k === hs.length - 1 && e === g.e) { if (hs.length === 1) { const a = Math.min(sAl, gAl), b = Math.max(sAl, gAl); p = edgePts(e * 2); p = cut(p, a, b); if (gAl < sAl) p.reverse(); } else p = (h & 1) ? cut(p, 0, L - gAl) : cut(p, 0, gAl); }
    if (pts.length && p.length) p = p.slice(1);
    segs.push({ h, i0: Math.max(0, pts.length - 1), name: wayName(W.ways[W.eW[e]]), w: W.ways[W.eW[e]] }); pts.push(...p);
  });
  const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  // maneuvers
  const man = [{ type: 'depart', i: 0, s: 0, name: segs[0] ? segs[0].name : '' }];
  for (let k = 1; k < segs.length; k++) {
    const a = segs[k - 1], b = segs[k]; const v = endV(a.h); const deg = W.adjO[v + 1] - W.adjO[v];
    const turn = wrap(hdOut(b.h) - hdIn(a.h)); const nameChange = b.name !== a.name; const ramp = (b.w[6] & 8) && !(a.w[6] & 8); const exitRamp = (a.w[6] & 8) && !(b.w[6] & 8);
    if (deg <= 2 && !nameChange) continue;
    if (!nameChange && Math.abs(turn) < 0.6 && !ramp) continue;
    let type = Math.abs(turn) < 0.35 ? 'straight' : Math.abs(turn) < 0.9 ? (turn < 0 ? 'slight left' : 'slight right') : Math.abs(turn) < 2.4 ? (turn < 0 ? 'left' : 'right') : (turn < 0 ? 'sharp left' : 'sharp right');
    if (ramp) type = turn < -0.1 ? 'ramp left' : 'ramp right'; if (exitRamp && Math.abs(turn) < 0.6) type = 'merge';
    if (b.w[6] & 4 && !(a.w[6] & 4)) type = 'roundabout';
    if (type === 'straight' && !nameChange) continue;
    if (man.length && man[man.length - 1].i === b.i0 ) continue;
    man.push({ type, i: b.i0, s: cum[b.i0], name: b.name || (b.w[1] >= 0 ? W.names[b.w[1]] : ''), ref: b.w[1] >= 0 ? W.names[b.w[1]] : '' });
  }
  man.push({ type: 'arrive', i: pts.length - 1, s: cum[cum.length - 1], name: '' });
  const names = []; for (const sg of segs) if (sg.name && names[names.length - 1] !== sg.name) names.push(sg.name);
  return { pts, cum, man, segs, len: cum[cum.length - 1], time: cost, dest, names };
}
// --- route following ---
export class Guide {
  constructor() { this.r = null; this.idx = 0; this.off = 0; this.spoken = new Set(); this.voice = true; this.onReroute = null; }
  set(r) { this.r = r; this.idx = 0; this.off = 0; this.spoken = new Set(); this.arrived = false; }
  update(x, z, speed, dt) {
    const r = this.r; if (!r) return null; let best = 1e9, bi = this.idx;
    for (let i = Math.max(0, this.idx - 5); i < Math.min(r.pts.length - 1, this.idx + 60); i++) { const a = r.pts[i], b = r.pts[i + 1]; const dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz || 1e-9; let t = ((x - a[0]) * dx + (z - a[1]) * dz) / L; t = Math.max(0, Math.min(1, t)); const d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); if (d < best) { best = d; bi = i; this.t = t; } }
    this.idx = bi; const sNow = r.cum[bi] + (r.cum[bi + 1] - r.cum[bi]) * (this.t || 0);
    this.off = best > 45 ? this.off + dt : 0;
    const next = r.man.find(m => m.s > sNow + 2) || r.man[r.man.length - 1]; const dNext = next.s - sNow; const remain = r.len - sNow;
    const eta = remain / Math.max(8, Math.min(25, r.len / Math.max(1, r.time)));
    const arrived = remain < 25 && Math.hypot(x - r.dest.x, z - r.dest.z) < 90;
    if (arrived && !this.arrived) { this.arrived = true; say('You have arrived at your destination.'); }
    // voice prompts
    if (this.voice && next.type !== 'depart') { const key = next.i + ':'; const bands = speed > 20 ? [1600, 500, 150] : [400, 150, 40];
      for (let k = 0; k < bands.length; k++) if (dNext < bands[k] && !this.spoken.has(key + k) && (k === 2 || dNext > bands[k + 1])) { this.spoken.add(key + k); for (let j = k + 1; j < 3; j++); if (k === 2) say(phrase(next)); else say('In ' + spokenDist(dNext) + ', ' + phrase(next)); break; } }
    return { next, dNext, remain, eta, off: best, needReroute: this.off > 2.5 || (best > 300 && this.off > 0.25), sNow, arrived };
  }
}
export function phrase(m) { const on = m.name ? ' onto ' + expand(m.name) : '';
  switch (m.type) { case 'arrive': return 'arrive at your destination'; case 'roundabout': return 'enter the traffic circle' + (m.name ? ' toward ' + expand(m.name) : ''); case 'merge': return 'merge' + on; case 'ramp left': case 'ramp right': return 'take the ramp on the ' + m.type.split(' ')[1] + (m.ref ? ' to ' + m.ref : on); case 'straight': return 'continue' + on; default: return (m.type.includes('slight') ? 'bear ' + m.type.split(' ')[1] : 'turn ' + m.type) + on; } }
const expand = n => n.replace(/\bNW\b/, 'Northwest').replace(/\bNE\b/, 'Northeast').replace(/\bSW\b/, 'Southwest').replace(/\bSE\b/, 'Southeast').replace(/\bI-(\d+)/, 'Interstate $1');
export function fmtDist(m) { const ft = m * 3.28084; if (ft < 1000) return Math.max(10, Math.round(ft / 50) * 50) + ' ft'; const mi = m / 1609.34; return (mi < 10 ? mi.toFixed(1) : Math.round(mi)) + ' mi'; }
function spokenDist(m) { const mi = m / 1609.34; if (mi >= 0.9) return mi.toFixed(1).replace('.0', '') + ' miles'; if (mi >= 0.4) return 'half a mile'; if (mi >= 0.2) return 'a quarter mile'; return Math.round(m * 3.28084 / 100) * 100 + ' feet'; }
export function say(t) { try { if (!window.speechSynthesis || say.muted) return; const u = new SpeechSynthesisUtterance(t); u.rate = 1.02; u.pitch = 1; u.volume = 0.9; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) { } say.last = t; }
// --- search ---
const ABBR = { road: 'rd', street: 'st', avenue: 'ave', boulevard: 'blvd', drive: 'dr', lane: 'ln', court: 'ct', parkway: 'pkwy', place: 'pl', terrace: 'ter', circle: 'cir', highway: 'hwy', northwest: 'nw', northeast: 'ne', southwest: 'sw', southeast: 'se', north: 'n', south: 's', east: 'e', west: 'w', mount: 'mt', saint: 'st', way: 'way', square: 'sq', trail: 'trl', expressway: 'expy', memorial: 'mem' };
export const norm = s => s.toLowerCase().replace(/[.,'’#]/g, ' ').replace(/&/g, ' and ').split(/\s+/).filter(Boolean).map(w => ABBR[w] || w).join(' ');
export const S = { pois: null, streets: null };
export async function loadSearch(base) { if (S.pois) return; const j = await (await fetch(base + 'search.json')).json(); S.pois = j.pois.map(p => ({ name: p[0], cat: p[1], x: p[2], z: p[3], n: norm(p[0]) })); S.streets = j.streets.map(p => ({ name: p[0], x: p[1], z: p[2], n: norm(p[0]) })); }
export function search(q, px, pz, limit = 12) {
  const n = norm(q); if (!n) return []; const out = []; const m = n.match(/^(\d+[a-z]?)\s+(.+)$/);
  const sc = (t) => t === n ? 5 : t.startsWith(n) ? 4 : (' ' + t).includes(' ' + n) ? 3 : t.includes(n) ? 2 : n.split(' ').every(w => t.includes(w)) ? 1 : 0;
  if (S.pois) { for (const p of S.pois) { const s = sc(p.n); if (s) out.push({ ...p, score: s + (/tourism|historic/.test(p.cat) ? 0.5 : 0) }); } for (const p of S.streets) { const s = sc(p.n); if (s) out.push({ ...p, cat: 'street', score: s + 0.3 }); } }
  for (const o of out) o.d = Math.hypot(o.x - px, o.z - pz);
  out.sort((a, b) => b.score - a.score || a.d - b.d); const seen = new Set(); const res = [];
  for (const o of out) { const k = o.name + '|' + Math.round(o.x / 200) + '|' + Math.round(o.z / 200); if (seen.has(k)) continue; seen.add(k); res.push(o); if (res.length >= limit) break; }
  return res;
}
export function placeName(x, z) { // nearest settlement label for display
  if (!S.pois) return ''; let best = null, bd = 1e9; for (const p of S.pois) if (/^place:(suburb|neighbourhood|town|village|hamlet|city|quarter)/.test(p.cat)) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } } return best ? best.name : ''; }
