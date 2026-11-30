/* POTOMAC QUEST: modelx.js  a procedural Model X-style SUV (no logos or wordmarks), built from published dimensions
   (length 5.05 m, width 2.00 m body / 2.27 m with mirrors, height 1.68 m, wheelbase 2.96 m, overhangs 0.99 / 1.10 m).
   The body is one smooth parametric surface S(x, piece, t): side-view profile curves traced from reference photos give the
   roof, beltline, window rail, width and floor at every station x; each cross-section is a chain of pieces (underbody,
   lower side, shoulder, side glass, roof/hood crown); the nose and tail are closed by superellipse squashes so they are
   round and blunt. Vertex normals are analytic (finite differences on the surface), so the paint reads as continuous
   curvature with clearcoat reflections. Panels (front doors, two-segment falcon wings, frunk) are patches of the same
   surface, so they line up exactly when closed. Lamps, glass, pillars, trim and shut lines are drawn by the shader from
   car-space position, so their edges are crisp and anti-aliased at any distance.
   x forward, y up, z right; origin on the ground at mid-length. */
import * as THREE from '../vendor/three/three.module.min.js';

export const MX = { L: 5.05, W: 2.0, Wm: 2.27, H: 1.68, WB: 2.96, FA: 1.535, RA: -1.425, TR: 0.385 };
export const PAINTS = { light: { name: 'Light Grey', hex: '#b7bbbf', wheel: 0xc8ccd0, inch: 20, env: 0.85 }, dark: { name: 'Dark Grey', hex: '#46494e', wheel: 0x2e3135, inch: 22, env: 1.5 } };

// Catmull-Rom through a [x, v] table sorted by descending x
function curve(t) {
  return x => { if (x >= t[0][0]) return t[0][1]; if (x <= t[t.length - 1][0]) return t[t.length - 1][1];
    let i = 0; while (i < t.length - 2 && x < t[i + 1][0]) i++;
    const p0 = t[Math.max(0, i - 1)], p1 = t[i], p2 = t[i + 1], p3 = t[Math.min(t.length - 1, i + 2)]; const u = (p1[0] - x) / (p1[0] - p2[0]);
    const u2 = u * u, u3 = u2 * u; return 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3); };
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const TIP = 2.525, TAIL = -2.525, XW = 1.38, DF = 1.1, DB = -0.19, DR = -1.38, XFR = 2.30, SILL = 0.38, XF0 = 2.08, XR0 = -2.3, XP0 = 1.85, XRP0 = -1.95;
const RARCH = 0.396, ARCHES = [MX.FA, MX.RA];
// side-view curves (x descending). ytB: roof/hood centreline; belt: top of the body side (fender line ahead of the windshield);
// dd: crown height of the roof above the window rail; hw: body half-width; yb: floor
const ytB = curve([[2.525, 0.76], [2.2, 0.85], [1.8, 0.905], [1.55, 0.97], [1.38, 1.05], [1.1, 1.26], [0.8, 1.44], [0.45, 1.6], [0.1, 1.668], [-0.3, 1.682], [-0.55, 1.68], [-0.9, 1.672], [-1.3, 1.645], [-1.7, 1.595], [-2.05, 1.505], [-2.3, 1.39], [-2.525, 1.27]]);
const beltC = curve([[2.525, 0.79], [2.2, 0.905], [1.8, 0.96], [1.5, 0.995], [1.38, 1.01], [1.28, 1.02], [0.5, 1.045], [-0.2, 1.075], [-0.8, 1.16], [-1.3, 1.25], [-1.6, 1.31], [-1.85, 1.36], [-2.05, 1.39], [-2.3, 1.33], [-2.525, 1.2]]);
const ddC = curve([[1.38, 0.03], [0.9, 0.05], [0.2, 0.06], [-1.6, 0.06], [-2.2, 0.06], [-2.525, 0.05]]);
const hwC = curve([[2.525, 0.955], [2.14, 0.975], [1.535, 0.999], [1.0, 0.982], [0.3, 0.972], [-0.6, 0.976], [-1.1, 0.99], [-1.425, 1.0], [-1.9, 0.99], [-2.525, 0.955]]);
const ybC = curve([[2.525, 0.32], [1.98, 0.29], [1.6, 0.25], [1.2, 0.215], [-1.1, 0.215], [-1.8, 0.25], [-2.18, 0.28], [-2.525, 0.31]]);
// fender flares: the body side swells over each wheel
const flare = x => 0.016 * Math.exp(-(((x - MX.FA) / 0.42) ** 2)) + 0.02 * Math.exp(-(((x - MX.RA) / 0.46) ** 2));
const YC = 0.62, LEAN = 0.58;
function base(x) {
  const yt = ytB(x), belt = x > XW ? beltC(x) : Math.min(beltC(x), yt - 0.02), hw0 = hwC(x), hw = hw0 + flare(x), yb = ybC(x);
  const yr = x >= XW ? belt : Math.max(belt, yt - ddC(x));
  const gw = hw0 - 0.085 - 0.035 * sstep(XW + 0.25, XW - 0.25, x) - 0.17 * sstep(-0.6, -2.4, x);
  const rw = gw - LEAN * (yr - belt);
  const m = 5, ths = -Math.asin(Math.min(1, Math.pow((YC - SILL) / (YC - yb), m / 2)));
  return { ych: ychJS(x), yt, belt, hw, yb, yr, gw, rw, ths, hood: sstep(XW - 0.15, XW + 0.12, x), hf: sstep(1.45, 1.75, x), ridge: (1 - sstep(1.75, 2.12, x)) * (1 - sstep(-1.95, -2.22, x)) };
}
// side character line (same table as the shader's ych)
const ychJS = (() => { const X = [2.1, 1.3, 0.0, -1.0, -1.6, -2.0, -2.3], Y = [0.9, 0.945, 0.965, 1.0, 1.075, 1.12, 1.09]; return x => { if (x >= X[0]) return Y[0]; for (let i = 0; i < 6; i++) if (x >= X[i + 1]) { const f = (x - X[i + 1]) / (X[i] - X[i + 1]), u = f * f * (3 - 2 * f); return Y[i + 1] + (Y[i] - Y[i + 1]) * u; } return Y[6]; }; })();
const se = (s, p) => Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, s), p)), 1 / p);
// piece: 0 underbody, 1 lower side (sill up to max width), 2 shoulder (up to the belt), 3 side glass (belt to rail), 4 roof/hood crown
function ring(B, pc, t) {
  const { yt, belt, hw, yb, yr, gw, rw, ths } = B;
  if (pc <= 1) { const th = pc === 0 ? -Math.PI / 2 + t * (ths + Math.PI / 2) : ths * (1 - t); const c = Math.abs(Math.cos(th)), s = Math.abs(Math.sin(th)); return [hw * Math.pow(c, 0.4), YC - (YC - yb) * Math.pow(s, 0.4)]; }
  if (pc === 2) { // quadratic Bezier from the widest point (vertical tangent) into the belt, leaving it at the side-glass lean so body and glass flow into each other
    const cy = belt - (1 - B.hood) * Math.min(belt - YC - 0.05, (hw - gw) / LEAN), u = 1 - t;
    const z0 = u * u * hw + 2 * t * u * hw + t * t * gw, y = u * u * YC + 2 * t * u * cy + t * t * belt;
    const yl = B.ych, d = (y - yl) / 0.018, k = B.ridge; return [z0 + k * (0.011 * Math.exp(-d * d) + 0.006 * (1 / (1 + Math.exp(-(y - yl) / 0.006))) - 0.006 * Math.exp(-(((y - yl + 0.045) / 0.035) ** 2))), y]; }
  if (pc === 3) return [gw + (rw - gw) * t + Math.min(0.008, (yr - belt) * 0.03) * Math.sin(Math.PI * t), belt + (yr - belt) * t];
  // hood (B.hf, front of the hood): broader fender domes and a narrower centre valley (g^p), with a ~1 cm roll-over just inside the edge
  const w = B.hood, sn = Math.sin(t * Math.PI / 2), hf = B.hf || 0, g = Math.pow(sn * sn, 1 + 1.0 * hf);
  return [rw * (1 - t), yr + (yt - yr) * ((1 - w) * (1 - (1 - t) * (1 - t)) + w * g) + 0.006 * hf * Math.sin(Math.PI * Math.min(1, t / 0.45))];
}
// rear end: everything above the seam keeps the roof/backlight slope unchanged up to the trailing edge (XTE), then turns sharply
// into the painted tailgate, which is slightly raked (4.5 cm from the edge to the seam at yC) and slightly convex
// Rear end, centreline target profile T(x): roof slope unchanged to the spoiler at XTE; then a raked glass face (the lower backlight)
// down to the glass line GB at XG, where the chrome bar sits; below GB a separate painted tailgate, raked ~10 deg and slightly convex,
// down to the seam yC at the tail. Every section point above yC is scaled by (T - yC) / (ytB - yC), so nothing dives before XG.
const TCB = 0.08; // rear-corner bulge at lamp height (m)
const XTE = -2.44, XG = -2.512, GBL = 1.06, YCS = 0.9, mix1 = (a, b, w) => a + (b - a) * w;
const T_SP = ytB(XTE);
const tailT = x => { if (x >= XTE) return ytB(x); if (x >= XG) { const u = (XTE - x) / (XTE - XG); return T_SP + (GBL - T_SP) * Math.pow(u, 1.5); /* rounded over the spoiler, like the side photos */ } const u = Math.min(1, (XG - x) / (XG - TAIL)); return GBL - (GBL - YCS) * Math.pow(u, 1.4); };
const tgPhi = x => Math.min(1, Math.max(0, (tailT(x) - YCS) / (ytB(x) - YCS)));
function squash(x, z, y) {
  // nose: the bumper face below yC closes with a boxy superellipse (p 7), so the face from the lamps down to the intake stays tall and near-vertical
  if (x > XP0) { const sp = (x - XP0) / (TIP - XP0), zf = 0.3 + 0.7 * se(sp, 2.5); if (x <= XF0) return [z * zf, y]; const s = (x - XF0) / (TIP - XF0), yC = 0.62; const f = se(s, 7.0 + (3.1 - 7.0) * sstep(yC - 0.2, yC + 0.2, y)); return [z * zf, yC + (y - yC) * f]; }
  if (x < XRP0) { const sp = (XRP0 - x) / (XRP0 - TAIL), zf = 0.62 - 0.2 * sstep(1.02, 1.45, y) + (0.38 + 0.2 * sstep(1.02, 1.45, y)) * se(sp, 2.7); if (x >= XR0) return [z * zf, y]; const s = (XR0 - x) / (XR0 - TAIL), yC = 0.9, sd = se(s, 3.0);
    // only the rear-facing panel between the lamps (|z| < ~0.45) gets the backlight face / tailgate profile; the quarters, sail and lamps
    // keep the continuous roof-slope closure, so the side view stays a pointed tail with the lamp on the slope
    const wS = sstep(0.4, 0.66, Math.abs(z * zf)); return [z * zf, yC + (y - yC) * mix1(mix1(sd, tgPhi(x), sstep(yC - 0.05, yC + 0.08, y)), sd, wS)]; }
  return [z, y];
}
// behind XR0 the tail is bent forward at the corners (up to 13 cm at the very end), so the tailgate and trailing edge are convex in plan
// headlamp pocket: inside the lamp outline the body surface is pushed in ~3 cm (towards the nose axis), so the clear cover sits flush
// with the body and the housing/projectors sit inside a real recess; a small valley lets the hood dip between the lamps
const HLD = 0.045, HLX = 1.74; // pocket depth; aft limit of the lamp on the fender
function hlMask(x, y, az) {
  if (x < HLX) return 0; const phi = Math.atan2(az, x - 1.75), k = (phi - HL.phi0) / (HL.phi1 - HL.phi0); if (k < -0.06 || k > 1.04) return 0;
  // rounded inner end: top and bottom close in on an ellipse over the last ~0.18 of k
  const kc = Math.min(1, Math.max(0, k)), th = HL.th(kc), e = Math.sqrt(Math.max(0, 1 - Math.pow((0.12 - Math.min(k, 0.12)) / 0.18, 2))), yc = hlYt(phi) + hlUp(kc) - 0.5 * th, yt = yc + 0.5 * th * e, yb = yc - 0.5 * th * e;
  if (e <= 0) return 0;
  return (1 - sstep(0.94, 1.04, k)) * sstep(yb - 0.006, yb + 0.014, y) * (1 - sstep(yt - 0.016, yt + 0.004, y));
}
// front-fender swell over the front wheel (2019 photo: a highlight runs from the lamp back over the arch); plan-only, so the side outline is unchanged
const fendS = (x, y) => (x > 0.9 && x < 2.3 && y > 0.5 && y < 1.05) ? 0.016 * Math.exp(-Math.pow((x - MX.FA - 0.05) / 0.34, 2)) * Math.exp(-Math.pow((y - 0.8) / 0.12, 2)) : 0;
function S(x, pc, t) { const r = ring(base(x), pc, t); const q = squash(x, r[0], r[1]); let xx = x;
  if (pc === 1 || pc === 2) q[0] += Math.sign(q[0]) * fendS(x, q[1]);
  if (x > HLX) { const az = Math.abs(q[0]), m = hlMask(x, q[1], az); if (m > 0) { const phi = Math.atan2(az, x - 1.75); xx -= HLD * m * Math.cos(phi); q[0] -= Math.sign(q[0]) * HLD * m * Math.sin(phi); }
    if (pc === 4 && x > 1.86) q[1] -= 0.018 * sstep(1.95, 2.3, x) * (1 - sstep(0.06, 0.26, az)); } if (x < XR0) { const rr = Math.min(1, Math.abs(q[0]) / hwC(x)); xx += 0.13 * rr * rr * Math.pow((XR0 - x) / (XR0 - TAIL), 1.2);
    // the rear corner stands proud at lamp height (75D photo: the lamp runs on past the outline); only round the corner, only between ~1.02 and ~1.30 m
    xx -= TCB * sstep(0.3, 0.8, rr) * Math.pow((XR0 - x) / (XR0 - TAIL), 0.8) * Math.exp(-Math.pow((q[1] - 1.16) / 0.065, 2)); } return [xx, q[1], q[0]]; }
// analytic-quality normal by central differences on the surface (one-sided at the ends)
function SN(x, pc, t) {
  const e = 1e-4, xa = Math.min(TIP, x + e), xb = Math.max(TAIL, x - e);
  const a = S(xa, pc, t), b = S(xb, pc, t), c = S(x, pc, Math.min(1, t + e)), d = S(x, pc, Math.max(0, t - e));
  const dx = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dt = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
  let n = [dx[1] * dt[2] - dx[2] * dt[1], dx[2] * dt[0] - dx[0] * dt[2], dx[0] * dt[1] - dx[1] * dt[0]];
  let l = Math.hypot(...n);
  if (l < 1e-12) { const p = S(x, pc, t); n = [Math.sign(x) * 1, 0, 0]; if (Math.abs(x) < 2.5) n = [0, p[1] > 1 ? 1 : -1, 0]; l = 1; }
  return [n[0] / l, n[1] / l, n[2] / l];
}
// side-view profiles exported for tests and the traffic/physics code
const topProfile = x => squash(x, 0, ring(base(x), 4, 1)[1])[1];
export const MXP = { WB: 1.1, DF, DB, DR, yTop: topProfile, beltC };
export const MXDBG = { S, SN, base, squash, XTE, XG, GB: GBL, parts: () => { const p = buildParts(true); return { p, D: buildDetailParts(p) }; } };

// ---------------------------------------------------------------- geometry
const NP_HQ = [8, 40, 72, 14, 24], NP_LQ = [4, 7, 8, 6, 10];
function stations(n) { const xs = []; for (let i = 0; i <= n; i++) { const u = i / n; xs.push(TAIL + (TIP - TAIL) * (u - 0.55 * Math.sin(2 * Math.PI * u) / (2 * Math.PI))); } return xs; }
function inArch(x, y, z) { if (Math.abs(z) < 0.62) return false; for (const ax of ARCHES) if ((x - ax) ** 2 + (y - MX.TR) ** 2 < RARCH * RARCH) return true; return false; }
const newG = () => ({ pos: [], nor: [], aP: [], aV: [], idx: [], idx2: [] });
function addPatch(G, xs, xa, xb, pieces, np, side, pv) {
  const st = [xa, ...xs.filter(x => x > xa + 2e-3 && x < xb - 2e-3), xb];
  for (const pc of pieces) {
    if (pc === 3 && xa >= XW - 1e-6) continue;
    const n = np[pc], k0 = G.pos.length / 3, w = n + 1;
    for (const x of st) for (let j = 0; j <= n; j++) {
      const t = j / n, p = S(x, pc, t), nn = SN(x, pc, t);
      G.aP.push(p[0], p[1], side * p[2]); G.pos.push(p[0] - pv[0], p[1] - pv[1], side * p[2] - pv[2]); G.nor.push(nn[0], nn[1], side * nn[2]); G.aV.push(pc + t * 0.998);
    }
    for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < n; j++) {
      const a = k0 + i * w + j, b = a + w, c = a + 1, d = b + 1;
      if (pc <= 2) { const q = [a, b, c, d].map(k => G.aP.slice(k * 3, k * 3 + 3)); const cx = (q[0][0] + q[3][0]) / 2, cy = (q[0][1] + q[3][1]) / 2, cz = (q[0][2] + q[3][2]) / 2; if (inArch(cx, cy, cz)) continue; }
      const I = pc >= 3 ? G.idx2 : G.idx; if (side > 0) I.push(a, b, c, b, d, c); else I.push(a, c, b, b, c, d);
    }
  }
}
function toGeo(G) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(G.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(G.nor, 3));
  g.setAttribute('aP', new THREE.Float32BufferAttribute(G.aP, 3)); g.setAttribute('aV', new THREE.Float32BufferAttribute(G.aV, 1)); g.setIndex([...G.idx, ...G.idx2]); g.addGroup(0, G.idx.length, 0); g.addGroup(G.idx.length, G.idx2.length, 1); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
}
// give a plain geometry the shader attributes (car-space position + 'painted side' region)
function painted(g, off = [0, 0, 0], v = 2.5) { const p = g.attributes.position, n = p.count, aP = new Float32Array(n * 3), aV = new Float32Array(n).fill(v); for (let i = 0; i < n; i++) { aP[i * 3] = p.getX(i) + off[0]; aP[i * 3 + 1] = p.getY(i) + off[1]; aP[i * 3 + 2] = p.getZ(i) + off[2]; } g.setAttribute('aP', new THREE.BufferAttribute(aP, 3)); g.setAttribute('aV', new THREE.BufferAttribute(aV, 1)); return g; }
function sideZ(x, y) { const B = base(x); let prev = null; for (const pc of [0, 1, 2]) for (let j = 0; j <= 48; j++) { const r = ring(B, pc, j / 48), q = squash(x, r[0], r[1]); if (prev && (prev[1] - y) * (q[1] - y) <= 0) { const f = (y - prev[1]) / ((q[1] - prev[1]) || 1e-9); return prev[0] + (q[0] - prev[0]) * f + fendS(x, y); } prev = q; } return prev[0] + fendS(x, y); }
const gwAt = x => base(x).gw;

// ---- 3D detail parts laid on the body surface (lamp housings, tail lamps, plate recess, ducktail) ----
// Each is a thin shell built by casting rays at the body from outside, so it sits exactly on the surface,
// then offset along the surface normal and closed with side walls so it reads as a raised part with a real edge.
const _rc = new THREE.Raycaster(), C_GB = GBL;
function hitBody(meshes, o, d) { _rc.set(o, d); _rc.far = 6; const h = _rc.intersectObjects(meshes, false)[0]; if (!h) return null; const n = h.face.normal.clone().transformDirection(h.object.matrixWorld); if (n.dot(d) > 0) n.negate(); return { p: h.point, n }; }
// grid nu x nv over (u,v) in [0,1]^2; ray(u,v) -> [origin, dir]; off(u,v) -> offset height; returns geometry (top + walls) or null
function shellPart(meshes, nu, nv, ray, off, grp) {
  const G = []; for (let j = 0; j <= nv; j++) { const row = []; for (let i = 0; i <= nu; i++) { const [o, d] = ray(i / nu, j / nv); const h = hitBody(meshes, o, d); if (!h) return null; row.push(h); } G.push(row); }
  const pos = [], idx = []; const top = (i, j) => { const h = G[j][i]; return h.p.clone().addScaledVector(h.n, off(i / nu, j / nv)); }, base = (i, j) => G[j][i].p.clone().addScaledVector(G[j][i].n, 0.0005);
  const vid = (v) => { pos.push(v.x, v.y, v.z); return pos.length / 3 - 1; };
  const T = []; for (let j = 0; j <= nv; j++) { const r = []; for (let i = 0; i <= nu; i++) r.push(vid(top(i, j))); T.push(r); }
  const idx1 = []; // optional second material group: the cells where grp(k, v) is true
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) (grp && grp((i + 0.5) / nu, (j + 0.5) / nv) ? idx1 : idx).push(T[j][i], T[j][i + 1], T[j + 1][i + 1], T[j][i], T[j + 1][i + 1], T[j + 1][i]);
  const ring = []; for (let i = 0; i <= nu; i++) ring.push([i, 0]); for (let j = 1; j <= nv; j++) ring.push([nu, j]); for (let i = nu - 1; i >= 0; i--) ring.push([i, nv]); for (let j = nv - 1; j > 0; j--) ring.push([0, j]);
  for (let k = 0; k < ring.length; k++) { const [i0, j0] = ring[k], [i1, j1] = ring[(k + 1) % ring.length]; const a = T[j0][i0], b = T[j1][i1], c = vid(base(i0, j0)), d = vid(base(i1, j1)); idx.push(a, c, d, a, d, b); }
  const n0 = idx.length; for (const v of idx1) idx.push(v);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  if (grp) { g.addGroup(0, n0, 0); g.addGroup(n0, idx1.length, 1); } return g;
}
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
// headlamp shape in (k along the lamp 0 inboard .. 1 outboard on the fender, v across 0 lower .. 1 upper)
// top edge follows the actual hood/fender line (found per k in buildDetailParts); th is the full height: big, rounded at the inner end, taller outboard
// lamp top as a function of plan angle (unchanged from the earlier lamp so the top keeps tracking the fender)
const hlYt = phi => 0.765 + 0.1 * Math.pow(Math.min(1, Math.max(0, (phi - 0.38) / 1.04)), 1.3);
// top raised to the 2019 photo (it sat 3-15 px low, most outboard) with the same added height, so the bottom edge does not move
const hlUp = k => 0.0075 + 0.0375 * Math.pow(Math.min(1, Math.max(0, k)), 1.5);
// inner end moved outboard (photo: the black shield starts there), outer end wraps a little further onto the side
export const HL = { phi0: 0.62, phi1: 1.62, th: k => (0.022 + 0.1 * Math.pow(k, 1.1)) * (1 - 0.55 * sstep(0.76, 1, k)) * Math.pow(Math.max(0, 1 - Math.pow(k, 12)), 0.3) + 0.006 + hlUp(k),
  // rounded (never pointed) inner end: the end column keeps ~60% of the height and the corners round off
  cap: k => 0.6 + 0.4 * Math.sqrt(Math.max(0, 1 - Math.pow(1 - Math.min(1, k / 0.08), 2))) };
// tail lamp boomerang in (k 0 inboard on the tailgate .. 1 forward tip on the quarter)
// filled boomerang: inner end ~7 cm tall with its top at the chrome bar (GB), growing to ~20 cm on the corner and wrapping onto the quarter
// rear view (k < 0.62): filled boomerang, ~7 cm at the inner end on the bar, ~21 cm at the corner, rising towards the corner
// side view (k > 0.62): the top falls forward to a low pointed tip while the bottom stays nearly level (1.045 -> 1.015 m), so from the side the
// lamp is a wedge lying on the slope, tallest at the tail edge (75D photo)
// tail lamp (k 0 inboard on the rear face .. 1 forward tip on the side): it peaks at the rounded rear corner (KP, ~21 cm tall in the
// rear view) and from there lies on the side of the sail, its top edge sweeping down and forward to a point (75D side photo)
const KP = 0.42;
const tlTop = k => GBL + 0.02 + 0.19 * sstep(0, KP, k) - 0.25 * Math.pow(Math.max(0, (k - KP) / (1 - KP)), 0.9);
const tlTh = k => k <= KP ? 0.07 + 0.134 * Math.pow(Math.sin(Math.PI * 0.5 * k / KP), 1.2) + 0.006 : Math.max(0.01, tlTop(k) - GBL + 0.03 * sstep(KP, KP + 0.25, k));
export const TLs = { psi0: 0.62, psi1: 1.48, kp: KP, top: tlTop, th: tlTh, yc: k => TLs.top(k) - 0.5 * tlTh(k) };
function buildDetailParts(parts) {
  const ms = [new THREE.Mesh(parts.body, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), new THREE.Mesh(parts.frunk.geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))];
  ms[1].position.set(...parts.frunk.pivot); ms.forEach(m => m.updateMatrixWorld(true));
  const out = {};
  for (const sd of [1, -1]) {
    const topC = new Map();
    const hlTop = k => { const key = Math.round(k * 2000); if (topC.has(key)) return topC.get(key); const ph = HL.phi0 + (HL.phi1 - HL.phi0) * k, d = V3(Math.cos(ph), 0, sd * Math.sin(ph));
      const h = hitBody(ms, V3(1.75, 0.76, 0).addScaledVector(d, 2.5), d.clone().negate()); const xh = h ? h.p.x + HLD * hlMask(h.p.x, h.p.y, Math.abs(h.p.z)) * Math.cos(ph) : 2.3; /* undo the pocket so the lamp top follows the undeformed fender line */ const yt = Math.min(hlYt(ph), Math.max(0.77, S(Math.min(TIP - 0.01, xh), 2, 1)[1] + 0.01)) + hlUp(k); topC.set(key, yt); return yt; };
    const hray = (k, v, dy = 0) => { const ph = HL.phi0 + (HL.phi1 - HL.phi0) * k, y = hlTop(k) - 0.5 * HL.th(k) + (v - 0.5) * HL.th(k) * HL.cap(k) + dy, d = V3(Math.cos(ph), 0, sd * Math.sin(ph)); return [V3(1.75, y, 0).addScaledVector(d, 2.5), d.clone().negate()]; };
    const rec = (k, v) => { const [o, d] = hray(k, v); const h = hitBody(ms, o, d); return h ? HLD * hlMask(h.p.x, h.p.y, Math.abs(h.p.z)) : 0; };
    out['hlCover' + sd] = shellPart(ms, 56, 6, hray, (k, v) => rec(k, v) + 0.002 + 0.002 * Math.sin(Math.PI * v) * Math.sin(Math.PI * Math.min(1, k * 1.15 + 0.04))); // clear cover bulging over the whole lamp height
    // (no separate brow mesh: the pocket's own top edge is the body-colour brow)
    // housing: silver along the bottom and the outer end, a smoked inner chamber above it holding the projectors (2019 photo)
    out['hlHouse' + sd] = shellPart(ms, 72, 6, (k, v) => hray(k, 0.08 + 0.84 * v), () => 0.003);
    // smoked chamber as its own smooth-edged layer (a per-cell split stair-stepped along the diagonal)
    const vlo = k => Math.min(0.9, 0.34 + 1.6 * Math.max(0, k - 0.62));
    out['hlSmoke' + sd] = shellPart(ms, 72, 4, (k, v) => { const kk = k * 0.9; return hray(kk, vlo(kk) + (0.92 - vlo(kk)) * v); }, () => 0.0036);
    const proj = []; for (const k of [0.3, 0.55]) { const [o, d] = hray(k, 0.4); const h = hitBody(ms, o, d); if (h) proj.push({ p: h.p.clone().addScaledVector(h.n, 0.004), n: h.n.clone(), r: 0.0125 + 0.003 * k }); }
    out['hlProj' + sd] = proj;
    const drl = []; for (let i = 0; i <= 30; i++) { const k = 0.12 + 0.83 * i / 30; const [o, d] = hray(k, 0.84); const h = hitBody(ms, o, d); if (h) drl.push(h.p.clone().addScaledVector(d, -Math.max(0.006, rec(k, 0.84) - 0.012))); }
    for (let it = 0; it < 3; it++) for (let i = 1; i < drl.length - 1; i++) drl[i] = drl[i - 1].clone().add(drl[i + 1]).multiplyScalar(0.25).addScaledVector(drl[i], 0.5);
    out['hlDrl' + sd] = drl;
    const tray = (k, v) => { const ps = TLs.psi0 + (TLs.psi1 - TLs.psi0) * k, y = TLs.yc(k) + (v - 0.5) * TLs.th(k), d = V3(-Math.cos(ps), 0, sd * Math.sin(ps)); return [V3(-2.02, y, 0).addScaledVector(d, 2.5), d.clone().negate()]; };
    // amber upper part round the corner and onto the sail, red below it and along the forward point (75D photo)
    out['tl' + sd] = shellPart(ms, 30, 6, tray, (k, v) => 0.006 + 0.008 * Math.sin(Math.PI * v), (k, v) => k > 0.3 && k < 0.86 && v > 0.4);
    const tin = []; for (let i = 0; i <= 30; i++) { const k = 0.01 + 0.88 * i / 30; const [o, d] = tray(k, 0.26); const h = hitBody(ms, o, d); if (h) tin.push(h.p.clone().addScaledVector(h.n, 0.013)); }
    out['tlBar' + sd] = tin;
  }
  // plate recess: a raised frame around a darker inset area on the tailgate, deeper lip on top so it throws a shadow
  const rr = (z, y) => [V3(-4, y, z), V3(1, 0, 0)];
  const fr = [];
  const box = (z0, z1, y0, y1, h) => shellPart(ms, 6, 2, (u, v) => rr(z0 + (z1 - z0) * u, y0 + (y1 - y0) * v), () => h);
  for (const g of [box(-0.31, 0.31, 0.985, 1.006, 0.016), box(-0.31, 0.31, 0.775, 0.79, 0.008), box(-0.31, -0.29, 0.79, 0.985, 0.01), box(0.29, 0.31, 0.79, 0.985, 0.01)]) if (g) fr.push(g);
  out.plateFrame = fr;
  // front: empty plate recess frame in the bumper
  const fbox = (z0, z1, y0, y1, h) => shellPart(ms, 6, 2, (u, v) => [V3(4, y0 + (y1 - y0) * v, z0 + (z1 - z0) * u), V3(-1, 0, 0)], () => h);
  out.fPlate = []; for (const g of [fbox(-0.28, 0.28, 0.6, 0.614, 0.01), fbox(-0.28, 0.28, 0.478, 0.49, 0.007), fbox(-0.28, -0.264, 0.49, 0.6, 0.007), fbox(0.264, 0.28, 0.49, 0.6, 0.007)]) if (g) out.fPlate.push(g);
  // slim bright bar across the tailgate joining the lamps
  out.tbar = []; for (let i = 0; i <= 24; i++) { const z = -0.4 + 0.8 * i / 24; const h = hitBody(ms, V3(-4, C_GB, z), V3(1, 0, 0)); if (h) out.tbar.push(h.p.clone().addScaledVector(h.n, 0.009)); }
  // ducktail lip on the roof's trailing edge (end of the backlight slope, XTE): extends the slope ~4 cm and kicks up, body colour
  { const pos = [], idx = []; const N = 36, rows = [];
    for (let i = 0; i <= N; i++) { const t = i / N; const E = S(XTE, 4, t), U = S(XTE + 0.06, 4, t), F = S(XTE - 0.006, 4, t);
      const d = [E[0] - U[0], E[1] - U[1]], l = Math.hypot(d[0], d[1]); d[0] /= l; d[1] /= l;
      const w = Math.pow(Math.min(1, t / 0.12), 0.5); // tapers out where the crown meets the side glass (t=0), full at the centre (t=1)
      rows.push([[U[0] - 0.02 * d[0], U[1] + 0.001, U[2]], [E[0] + 0.03 * d[0] * w, E[1] + (0.03 * d[1] + 0.004) * w, E[2]], [F[0] - 0.002, F[1] - 0.012 * w, F[2]]]); }
    for (const sd of [1, -1]) { const k0 = pos.length / 3; for (const r of rows) for (const q of r) pos.push(q[0], q[1], sd * q[2]);
      for (let i = 0; i < N; i++) { const q = k0 + i * 3, r = q + 3; idx.push(q, r, q + 1, r, r + 1, q + 1, q + 1, r + 1, q + 2, r + 1, r + 2, q + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); out.duck = g; out.duckY = rows.map(r => r[1][1]); }
  return out;
}

const partCache = {};
function buildParts(hq) {
  const xs = stations(hq ? 270 : 100), np = hq ? NP_HQ : NP_LQ, O = [0, 0, 0];
  const body = newG();
  for (const s of [1, -1]) for (const [a, b, p] of [[TAIL, DR, [0, 1, 2, 3, 4]], [DR, DB, [0]], [DB, DF, [0, 4]], [DF, XW, [0, 1, 2, 3, 4]], [XW, XFR, [0, 1, 2]], [XFR, TIP, [0, 1, 2, 4]]]) addPatch(body, xs, a, b, p, np, s, O);
  const parts = { body: toGeo(body) };
  const xm = (DR + DB) / 2;
  for (const s of [1, -1]) {
    const fp = [DF, 0, s * hwC(DF)]; const fd = newG(); addPatch(fd, xs, DB, DF, [1, 2, 3], np, s, fp); parts['fd' + s] = { geo: toGeo(fd), pivot: fp };
    const up = [xm, 1.665, 0]; const fu = newG(); addPatch(fu, xs, DR, DB, [3, 4], np, s, up); parts['fu' + s] = { geo: toGeo(fu), pivot: up };
    const lp = [xm, beltC(xm), s * gwAt(xm)]; const fl = newG(); addPatch(fl, xs, DR, DB, [1, 2], np, s, lp); parts['fl' + s] = { geo: toGeo(fl), pivot: lp };
  }
  const frp = [XW, beltC(XW), 0]; const fr = newG(); for (const s of [1, -1]) addPatch(fr, xs, XW, XFR, [4], np, s, frp); parts.frunk = { geo: toGeo(fr), pivot: frp };
  // flared wheel-arch lips that follow the body side
  parts.lips = [];
  for (const ax of ARCHES) for (const s of [1, -1]) {
    const pts = []; const N = 40; for (let i = 0; i <= N; i++) { const f = -0.12 + (Math.PI + 0.24) * i / N; const x = ax + RARCH * 1.02 * Math.cos(f), y = MX.TR + RARCH * 1.02 * Math.sin(f); pts.push(new THREE.Vector3(x, y, s * (sideZ(x, y) - 0.004))); }
    // the rear arch's front half belongs to the falcon-wing lower panel
    if (ax < 0) { const a = pts.filter(p => p.x <= DR + 0.004), b = pts.filter(p => p.x >= DR - 0.004); parts.lips.push({ pts: a, door: 0 }, { pts: b, door: s }); }
    else parts.lips.push({ pts, door: 0 });
  }
  return parts;
}

// ---------------------------------------------------------------- paint / glass / lamp shader
const GL_HEAD = `
uniform float uHL; uniform float uTL; uniform float uGlassMat; uniform float uDbg; uniform vec2 uPaint;
varying vec3 vP; varying float vV; varying vec3 vN0;
float aaw(float v) { return max(fwidth(v) * 0.8, 1e-5); }
float stp(float e, float v) { float w = aaw(v); return smoothstep(e - w, e + w, v); }
float bnd(float v, float a, float b) { return stp(a, v) * (1.0 - stp(b, v)); }
// side character line: along the front fender and doors under the windows, kicking up into the rear haunch and ending at the tail lamp
// side of the raked backlight behind the rear quarter window: dark glass above the tail lamps, behind a narrow body-colour D-pillar
// that runs down and back from the quarter-window tip; never on the tailgate face (behind the trailing edge XTE)
float rearGlassSide(vec3 P, vec3 N, float on) {
  // the rear-facing backlight: behind the spoiler (XTE), above the glass line GB, facing backwards, and only BETWEEN the lamps.
  // The side of the body behind the small quarter window is a body-colour sail (as in the side photos); with on>0.5
  // the sail itself is also glass (old experiment, off)
  float face = stp(0.0, ${(XTE + 0.004).toFixed(4)} - P.x) * stp(${(GBL + 0.004).toFixed(4)}, P.y) * stp(0.5, -N.x) * (1.0 - stp(0.4, abs(P.z)));
  return on > 0.5 ? max(face, stp(0.0, -2.0 - P.x) * stp(1.18, P.y)) : face;
}
float ych(float x) {
  float X[7] = float[7](2.1, 1.3, 0.0, -1.0, -1.6, -2.0, -2.3); float Y[7] = float[7](0.9, 0.945, 0.965, 1.0, 1.075, 1.12, 1.09);
  if (x >= X[0]) return Y[0];
  for (int i = 0; i < 6; i++) if (x >= X[i + 1]) { float f = (x - X[i + 1]) / (X[i] - X[i + 1]); return mix(Y[i + 1], Y[i], smoothstep(0.0, 1.0, f)); }
  return Y[6];
}
`;
const C = { DF, DB, DR, XW, XFR, SILL, ARCH_F: MX.FA - RARCH, ARCH_R: MX.RA + RARCH, FAX: MX.FA, RAX: MX.RA, WTR: MX.TR, RARCH, QTIP: -1.93, GB: GBL, XTE, XG, REAR_SIDE_GLASS: 0 };
const cst = Object.entries(C).map(([k, v]) => `const float ${k} = ${v.toFixed(4)};`).join('\n');
const GL_REGIONS = `
{
  vec3 P = vP; float az = abs(P.z); float pc = floor(vV + 0.001); float t = clamp((vV - pc) / 0.998, 0.0, 1.0); vec3 N = normalize(vN0);
  vec3 paintC = diffuseColor.rgb; vec3 col = paintC; float rough = uPaint.y, metal = uPaint.x, alpha = 1.0; vec3 emis = vec3(0.0);
  vec3 BLK = vec3(0.014, 0.015, 0.017), GLS = vec3(0.012, 0.016, 0.02), CHR = vec3(0.75, 0.77, 0.8);
  #define MIXM(m, c, r, me) { float mm_ = clamp(m, 0.0, 1.0); col = mix(col, c, mm_); rough = mix(rough, r, mm_); metal = mix(metal, me, mm_); }
  #define GAP(m) MIXM(m, paintC * 0.08, 0.8, 0.0)
  if (pc < 0.5) {
    float lowb = max(1.0 - stp(0.35, P.y), bnd(P.x, ARCH_R + 0.02, ARCH_F - 0.02));
    MIXM(lowb, vec3(0.018), 0.88, 0.0) // matte black rocker / underbody plastic
    if (P.x < -2.3) MIXM(bnd(P.y, 0.42, 0.46) * stp(0.7, az), vec3(0.08, 0.0, 0.005), 0.3, 0.0)
  } else if (pc < 2.5) {
    float side = stp(SILL + 0.005, P.y);
    float sideOn = stp(0.55, abs(N.z)) * bnd(P.x, -2.3, 2.1);
    // shoulder crease: lit upper edge over a shadowed lower edge
    float dc = P.y - ych(P.x);
    col *= 1.0 + sideOn * (0.28 * bnd(dc, 0.0, 0.007) + 0.06 * bnd(dc, 0.007, 0.05) - 0.3 * bnd(dc, -0.012, 0.0) - 0.08 * bnd(dc, -0.06, -0.012));
    // lower door scoop between the arches
    float dl = P.y - (0.5 + 0.03 * clamp(-P.x, 0.0, 1.5));
    col *= 1.0 + sideOn * bnd(P.x, ARCH_R + 0.05, ARCH_F - 0.05) * (-0.22 * bnd(dl, 0.0, 0.007) + 0.1 * bnd(dl, -0.05, 0.0));
    // black plastic wheel-arch cladding ring
    float ra = min(length(vec2(P.x - FAX, P.y - WTR)), length(vec2(P.x - RAX, P.y - WTR)));
    MIXM(bnd(ra, RARCH - 0.01, RARCH + 0.045) * stp(0.5, az / 1.0) * stp(0.2, abs(N.z)), vec3(0.018, 0.019, 0.02), 0.9, 0.0)
    GAP((bnd(P.x, DF - 0.0045, DF + 0.0045) + bnd(P.x, DB - 0.0045, DB + 0.0045) + bnd(P.x, DR - 0.0045, DR + 0.0045)) * side * step(P.x, XW))
    GAP(bnd(P.y, SILL, SILL + 0.005) * bnd(P.x, DR, DF))
    // flush door handles
    MIXM(bnd(P.x, -0.03, 0.19) * bnd(P.y, 0.978, 0.996) * stp(0.6, N.z * sign(P.z)), CHR * 1.15, 0.1, 1.0)
    MIXM(bnd(P.x, -1.02, -0.82) * bnd(P.y, 1.018, 1.036) * stp(0.6, N.z * sign(P.z)), CHR * 1.15, 0.1, 1.0)
    // soft highlight along the top of the body-colour sail where it rolls into the roof
    col *= 1.0 + stp(1.5, pc) * stp(0.0, QTIP - P.x) * stp(0.0, P.x - XG) * (0.22 * bnd(t, 0.955, 1.0) - 0.1 * bnd(t, 0.85, 0.955));
    float bw2 = rearGlassSide(P, N, REAR_SIDE_GLASS) * stp(1.5, pc);
    MIXM(bw2, GLS * 0.6, 0.03, 0.0) rgGlB = max(rgGlB, bw2); rgGs = max(rgGs, bw2);
  } else if (pc < 3.5) {
    // side glass with pillars, D-pillar and the bright window surround
    float qx = -3.0;
    MIXM(1.0, GLS * 0.6, 0.03, 0.0) alpha = 0.955; // dark privacy tint that still mirrors the sky (fresnel) and lets the seats show faintly
    float pil = max(bnd(P.x, DB - 0.055, DB + 0.006), bnd(P.x, DR - 0.045, DR + 0.03));
    MIXM(pil, BLK, 0.12, 0.0) alpha = mix(alpha, 1.0, pil);
    // rear quarter window: its top edge curves down from the C-pillar to a sharp point at the beltline; above/behind it is the body-colour sail (thick D-pillar)
    float qf = clamp((P.x - QTIP) / (DR - 0.05 - QTIP), 0.0, 1.0), tq = P.x > DR - 0.05 ? 2.0 : 0.93 * pow(qf, 0.4);
    // above and behind the quarter window's chrome is the body-colour C-pillar sail (same paint as the doors), not glass
    float sail = stp(tq, t) * stp(0.0, P.x - QTIP) * REAR_SIDE_GLASS;
    float blw = max(sail, rearGlassSide(P, N, REAR_SIDE_GLASS));
    float dp = (1.0 - blw) * max(stp(tq, t), stp(0.0, QTIP - P.x)); MIXM(dp, paintC, 0.4, 0.62) alpha = mix(alpha, 1.0, dp);
    MIXM(blw, GLS * 0.7, 0.03, 0.0) alpha = mix(alpha, 0.95, blw);
    // one continuous bright strip around the whole side window graphic, meeting in the point of the rear quarter window
    float chr = (bnd(t, -1.0, 0.075) + (P.x > DR - 0.05 ? bnd(t, 0.925, 2.0) : bnd(t, tq - 0.07, tq))) * step(P.x, XW - 0.025) * stp(0.0, P.x - QTIP + 0.02);
    MIXM(chr, CHR, 0.16, 1.0) alpha = mix(alpha, 1.0, clamp(chr, 0.0, 1.0));
        GAP((bnd(P.x, DB - 0.003, DB + 0.003) + bnd(P.x, DR - 0.003, DR + 0.003)) * (1.0 - dp))
  } else {
    if (P.x > XW) {
      GAP(bnd(t, -1.0, 0.014) * step(P.x, XFR) + bnd(P.x, XFR - 0.003, XFR + 0.003) * stp(0.2, N.y))
      MIXM(bnd(P.x, XW - 0.01, XW + 0.035), BLK, 0.4, 0.0)
    } else if (P.x > DB - 0.03) {
      // panoramic windshield, dark ceramic frit at its edges
      MIXM(1.0, GLS, 0.02, 0.0) alpha = 0.9;
      float fr = max(max(bnd(t, -1.0, 0.075), 1.0 - stp(DB + 0.05, P.x)), stp(XW - 0.05, P.x));
      MIXM(fr, BLK, 0.15, 0.0) alpha = mix(alpha, 0.99, fr);
    } else if (P.x > DR - 0.09) {
      float sp = stp(0.0, 0.03 - az) * bnd(P.x, DR, DB);
      MIXM(sp, BLK, 0.3, 0.0)
      // tinted glass in the falcon-wing roof panels
      // the falcon-wing roof is mostly tinted glass: only a thin rail at each edge and the narrow centre spine are body colour
      float rgl = bnd(P.x, DR + 0.03, DB - 0.05) * stp(0.035, az);
      MIXM(rgl, GLS * 0.7, 0.03, 0.0) alpha = mix(alpha, 0.95, rgl);
      float frm = clamp(bnd(P.x, DR - 0.1, DR + 0.035) + bnd(P.x, DB - 0.055, DB + 0.02), 0.0, 1.0) * stp(0.035, az);
      MIXM(frm, BLK, 0.2, 0.0) alpha = mix(alpha, 0.99, frm); // black glass frames at the wing ends (dimmed like the glass)
      GAP(bnd(t, -1.0, 0.012) * bnd(P.x, DR, DB) + bnd(P.x, DR - 0.003, DR + 0.003) + bnd(P.x, DB - 0.033, DB - 0.027))
    } else {
      // raked backlight: the centre of the roof slope from behind the falcon-wing hinge down over the ducktail to the bar (GB).
      // It is narrower than the roof: the outer band of the crown is the body-colour C-pillar sail that runs down the slope
      // round the lamps (2019 / 75D photos); a thin black frit edges the glass
      float wG = mix(0.4, 0.52, smoothstep(${XTE.toFixed(3)}, DR - 0.4, P.x));
      float bl0 = stp(0.0, DR - 0.09 - P.x) * stp(GB + 0.004, P.y), bl = bl0 * (1.0 - stp(wG, az));
      MIXM(bl, GLS * 0.7, 0.03, 0.0) alpha = mix(alpha, 0.95, bl);
      float fri = bl0 * bnd(az, wG - 0.03, wG + 0.004); MIXM(fri, BLK, 0.2, 0.0) alpha = mix(alpha, 1.0, fri);
    }
  }
  if (pc > 3.5 && P.x > XW + 0.15 && P.x < 2.35) {
    float hr = bnd(az, 0.05, 0.075) * 0.5 + bnd(az, 0.58, 0.61) - bnd(az, 0.61, 0.64) * 0.8 - bnd(az, 0.075, 0.1) * 0.4;
    col *= 1.0 + 0.16 * hr * stp(0.0, P.x - XW - 0.15);
  }
  if (pc < 2.5 || (pc > 3.5 && (P.x > XW + 0.3 || P.x < -2.18)) || P.x < -2.3) {
    if (P.x > 1.74) {
      // positions around the rounded nose by plan angle: 0 at the centre of the nose, ~1.35 rad on the fender side
      float phi = atan(az, P.x - 1.75);
      // swept headlamps sitting under the hood/fender line, thin inboard, deeper where they wrap round the corner onto the fender
      // the headlamps themselves are 3D parts (housing, projectors, light guide, clear cover)
      // closed nose: gloss-black panel between the lamps, its lower edge dipping to a shallow V at the centre
      float vb = 0.712 + 0.008 * (phi / 0.53) * (phi / 0.53) + 0.04 * smoothstep(0.4, 0.53, phi), bar = bnd(P.y, vb, 0.765) * stp(0.0, 0.53 - phi);
      MIXM(bar, vec3(0.004), 0.14, 0.0) rgGlB = max(rgGlB, bar);
      MIXM(bnd(P.y, vb - 0.006, vb) * stp(0.0, 0.53 - phi), CHR * 0.9, 0.1, 1.0)
      // headlamp pocket: a dark shut-line just outside the lamp outline so the lamp reads as cut into the fender/bumper
      { float k = (phi - 0.62) / (1.62 - 0.62); float kc = clamp(k, 0.0, 1.0); float up = 0.0075 + 0.0375 * pow(kc, 1.5); float th = (0.022 + 0.1 * pow(kc, 1.1)) * (1.0 - 0.55 * smoothstep(0.76, 1.0, kc)) * pow(max(0.0, 1.0 - pow(kc, 12.0)), 0.3) + 0.006 + up;
        float e = sqrt(max(0.0, 1.0 - pow((0.12 - min(k, 0.12)) / 0.18, 2.0))); float yc = 0.765 + 0.1 * pow(clamp((phi - 0.38) / 1.04, 0.0, 1.0), 1.3) + up - 0.5 * th; float yt = yc + 0.5 * th * e, yb = yc - 0.5 * th * e;
        float ins = step(0.001, e) * (1.0 - stp(1.03, k)) * bnd(P.y, yb - 0.008, yt + 0.005);
        float inner = bnd(k, 0.0, 0.995) * bnd(P.y, yb, yt - 0.002);
        float hp_ = ins * stp(0.0, P.x - 1.74); MIXM(hp_, vec3(0.006), 0.65, 0.0) rgGlB = max(rgGlB, hp_); }
      // bumper crease running round the front under the lamps and nose panel
      float fc = P.y - (0.61 + 0.02 * phi);
      col *= 1.0 + stp(0.0, 1.3 - phi) * stp(0.42, phi) * (0.25 * bnd(fc, 0.0, 0.007) - 0.3 * bnd(fc, -0.012, 0.0) - 0.07 * bnd(fc, -0.07, -0.012));
      // plain recessed plate area: slightly darker paint with a soft shadow along its top edge
      MIXM(stp(0.0, 0.265 - az) * bnd(P.y, 0.49, 0.6) * stp(0.3, N.x), paintC * 0.75, 0.45, 0.4)
      MIXM(stp(0.0, 0.265 - az) * bnd(P.y, 0.588, 0.6) * stp(0.3, N.x), paintC * 0.35, 0.6, 0.2)
      // wide lower intake with a bright lower lip
      MIXM(bnd(P.y, 0.34, 0.462) * stp(0.0, 0.72 - phi) * stp(0.1, N.x), vec3(0.014), 0.35, 0.1)
      MIXM(bnd(P.y, 0.333, 0.34) * stp(0.0, 0.72 - phi) * stp(0.1, N.x), CHR * 0.8, 0.2, 1.0)
      MIXM(bnd(P.y, 0.462, 0.469) * stp(0.0, 0.72 - phi) * stp(0.1, N.x), CHR * 0.6, 0.2, 1.0)
      // small trapezoid corner vents below the lamps (2019 photo): dark recess, slanted inner edge, three thin horizontal chrome fins
      float vu = clamp((phi - 0.8) / 0.17, 0.0, 1.0), vtop = 0.535 - 0.035 * vu, vbot = 0.445 + 0.015 * vu;
      float vin = 0.8 + 0.05 * clamp((P.y - vbot) / 0.09, 0.0, 1.0), vent = stp(vin, phi) * (1.0 - stp(0.97, phi)) * bnd(P.y, vbot, vtop);
      MIXM(vent, vec3(0.014), 0.35, 0.1)
      float vf = (P.y - vbot) / max(vtop - vbot, 0.01);
      MIXM(vent * (bnd(vf, 0.24, 0.3) + bnd(vf, 0.49, 0.55) + bnd(vf, 0.74, 0.8)) * stp(vin + 0.01, phi) * (1.0 - stp(0.96, phi)), CHR, 0.1, 1.0) // horizontal chrome fins
      MIXM(vent * bnd(vf, 0.0, 0.07), CHR * 0.8, 0.12, 1.0) // thin chrome sill under each vent
      MIXM(bnd(phi, 0.74, 0.752) * bnd(P.y, vbot, vtop) + bnd(phi, 0.74, 1.0) * (bnd(P.y, vtop, vtop + 0.008) + bnd(P.y, vbot - 0.008, vbot)), CHR * 0.75, 0.15, 1.0)
    }
    if (P.x < -2.18) {
      // wraparound tail lamps on the shoulders, pointed at the inner end; bright bar across the tailgate between them
      // boomerang tail lamps are 3D lens parts laid on the body
      // slim bright bar across the tailgate between the lamps
      
      MIXM(stp(0.0, 0.29 - az) * bnd(P.y, 0.79, 0.985) * stp(0.6, -N.x), paintC * 0.55, 0.45, 0.3)
      float rf = stp(0.72, az) * bnd(P.y, 0.43, 0.462) * stp(0.0, -2.33 - P.x);
      MIXM(rf, vec3(0.45, 0.01, 0.02), 0.15, 0.0) emis += rf * vec3(0.25, 0.0, 0.0) * uTL;
      float rcz = P.y - 0.585; col *= 1.0 + stp(0.3, -N.x) * (0.22 * bnd(rcz, 0.0, 0.007) - 0.28 * bnd(rcz, -0.012, 0.0));
      float rr = stp(0.3, -N.x); GAP((bnd(az, 0.703, 0.71) * bnd(P.y, 0.64, GB - 0.05) + bnd(P.y, 0.637, 0.644) * stp(0.0, 0.71 - az)) * rr)
      MIXM(bnd(P.y, 0.53, 0.545) * stp(0.5, -N.x), paintC * 0.7, 0.5, 0.4)
    }
  }
  if (!gl_FrontFacing) { col = vec3(0.025); rough = 0.9; metal = 0.0; alpha = 1.0; emis = vec3(0.0); }
  diffuseColor.rgb = col; diffuseColor.a = mix(1.0, alpha, uGlassMat);
  rgGs = max(rgGs, 1.0 - step(0.995, alpha)); rgDk = 1.0 - step(0.06, max(col.r, max(col.g, col.b)));
  rgRough = rough; rgMetal = metal; rgEmis = emis; rgGl = max((1.0 - step(0.995, alpha)) * uGlassMat * 0.2, rgGlB * 0.7);
}
`;
function carMat(Ctor, opts, glassMat) {
  const m = new Ctor(opts); m.shadowSide = THREE.BackSide; m.userData.u = { uHL: { value: 0.5 }, uTL: { value: 0.5 }, uGlassMat: { value: glassMat ? 1 : 0 }, uDbg: { value: 0 }, uPaint: { value: new THREE.Vector2(0.8, 0.34) } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, m.userData.u);
    sh.vertexShader = 'attribute vec3 aP; attribute float aV; varying vec3 vP; varying float vV; varying vec3 vN0;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = aP; vV = aV; vN0 = normal;');
    sh.fragmentShader = GL_HEAD + cst + '\n' + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat rgRough = 0.3, rgMetal = 0.6, rgGl = 0.0, rgGlB = 0.0, rgGs = 0.0, rgDk = 0.0; vec3 rgEmis = vec3(0.0);\n' + GL_REGIONS)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = rgRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = rgMetal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += rgEmis;')
      // tinted glass: keep sky reflections from washing the greenhouse out to white
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= 1.0 - rgGl;\n#endif\nmaterial.specularF90 = mix(material.specularF90, 0.25, rgGl);')
      // low sun behind the car: cap the direct (sun) specular so a grazing glint across the hood doesn't blow out into a headlight-like blob
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(0.8));\n#ifdef USE_CLEARCOAT\nclearcoatSpecularDirect = min(clearcoatSpecularDirect, vec3(0.8));\n#endif')
      .replace('#include <opaque_fragment>', 'outgoingLight *= 1.0 - 0.75 * rgGl;\nif (uDbg > 0.5) { outgoingLight = rgGs > 0.5 ? vec3(0.05, 0.3, 1.0) : (rgDk > 0.5 ? vec3(0.12) : vec3(0.72)); if (!gl_FrontFacing) outgoingLight = vec3(0.0); diffuseColor.a = 1.0; }\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'mxcar' + (glassMat ? 'g' : 'p');
  return m;
}

// ---------------------------------------------------------------- wheels
function blobTexture() { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); return t; }
let blobTex = null;
function makeWheel(paint, hq, rimM, tireM, discM) {
  const g = new THREE.Group(); const r = MX.TR, rr = PAINTS[paint].inch * 0.0254 / 2 + 0.01, w = 0.265;
  // tyre: lathe profile around the axle (z after rotation)
  const prof = []; const n = hq ? 14 : 8; for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + Math.PI * i / n; prof.push(new THREE.Vector2(rr + (r - rr) * (0.55 + 0.45 * Math.pow(Math.cos(a), 0.35)), Math.sin(a) * w / 2)); }
  prof.unshift(new THREE.Vector2(rr - 0.01, -w / 2 + 0.02)); prof.push(new THREE.Vector2(rr - 0.01, w / 2 - 0.02));
  const tire = new THREE.Mesh(new THREE.LatheGeometry(prof, hq ? 40 : 20).rotateX(Math.PI / 2), tireM); g.add(tire);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(rr - 0.005, rr - 0.005, w - 0.03, hq ? 32 : 16, 1, true).rotateX(Math.PI / 2), discM); g.add(barrel);
  // brake disc + caliper
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.8, rr * 0.8, 0.03, 24).rotateX(Math.PI / 2), discM); disc.position.z = -0.03; g.add(disc);
  // spoked face (original geometry, no logos): dark 22-inch split five-spoke (each spoke forks into a V towards the rim),
  // light 20-inch twin five-spoke (pairs of parallel spokes); spokes dish slightly inwards towards the hub
  const face = new THREE.Group(); const r0 = 0.07, r1 = rr - 0.014, split = PAINTS[paint].inch >= 22;
  const spoke = (c, dh, dr, wh, wr) => { // centre angle c; angular offsets at hub/rim; widths in metres at hub/rim
    const sh = new THREE.Shape(), ah = c + dh, ar = c + dr, P = (rad, a, o) => [rad * Math.cos(a) - o * Math.sin(a), rad * Math.sin(a) + o * Math.cos(a)];
    const q = [P(r0, ah, -wh / 2), P(r1, ar, -wr / 2), P(r1, ar, wr / 2), P(r0, ah, wh / 2)]; sh.moveTo(...q[0]); for (const v of q.slice(1)) sh.lineTo(...v); sh.closePath();
    const gg = new THREE.ExtrudeGeometry(sh, { depth: 0.026, bevelEnabled: hq, bevelSize: 0.003, bevelThickness: 0.004, bevelSegments: 1, curveSegments: 2 });
    const pa = gg.attributes.position; for (let k = 0; k < pa.count; k++) { const rad = Math.hypot(pa.getX(k), pa.getY(k)); pa.setZ(k, pa.getZ(k) - 0.035 * (1 - (rad - r0) / (r1 - r0))); } gg.computeVertexNormals(); return gg; };
  const sp = []; for (let i = 0; i < 5; i++) { const c = i / 5 * Math.PI * 2;
    if (split) { sp.push(spoke(c, -0.07, -0.16, 0.052, 0.05), spoke(c, 0.07, 0.16, 0.052, 0.05)); }
    else { sp.push(spoke(c - 0.13, 0, -0.07, 0.042, 0.045), spoke(c + 0.13, 0, 0.07, 0.042, 0.045)); } }
  face.add(new THREE.Mesh(mergeG(sp), rimM));
  const lip = new THREE.Mesh(new THREE.TorusGeometry(rr - 0.008, 0.01, 6, hq ? 48 : 20), rimM); lip.position.z = 0.026; face.add(lip);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.082, 0.04, 24).rotateX(Math.PI / 2), rimM); hub.position.z = -0.005; face.add(hub);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.042, 0.016, 20).rotateX(Math.PI / 2), discM); cap.position.z = 0.018; face.add(cap);
  for (let i = 0; i < 5; i++) { const a = (i + 0.5) / 5 * Math.PI * 2, nut = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.012, 8).rotateX(Math.PI / 2), discM); nut.position.set(0.058 * Math.cos(a), 0.058 * Math.sin(a), 0.016); face.add(nut); }
  face.position.z = w / 2 - 0.05; g.add(face);
  // brake caliper hint behind the spokes (red on the dark Performance car, dark grey on the light one); added to the steering group so it does not spin
  const cal = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.042, 0.04), new THREE.MeshStandardMaterial({ color: PAINTS[paint].inch >= 22 ? 0x5a0c0e : 0x34373c, roughness: 0.55, metalness: 0.2 }));
  cal.position.set(-rr * 0.62 * Math.cos(0.7), rr * 0.62 * Math.sin(0.7), w / 2 - 0.12); cal.rotation.z = -0.7 + Math.PI / 2; g.userData.caliper = cal;
  return g;
}
function mergeG(gs) { const pos = [], nor = [], idx = []; for (const g of gs) { const k = pos.length / 3; pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); if (g.index) for (const i of g.index.array) idx.push(k + i); else for (let i = 0; i < g.attributes.position.count; i++) idx.push(k + i); } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); o.setIndex(idx); return o; }

// Car-only reflection environment: sky gradient, bright horizon band, overhead and side softbox strips, darker ground.
// It is applied to the car's own materials (envMap), so the clearcoat shows crisp reflections like a photo
// without brightening the rest of the world. setCarEnv(renderer) builds it once; setCarEnvLevel scales it for night.
const CAR_ENV = { tex: null, k: 1, mats: new Set() };
export function setCarEnv(renderer) {
  if (CAR_ENV.tex || !renderer) return CAR_ENV.tex;
  try {
    const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene();
    const bm = (c, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide, toneMapped: false });
    const sky = new THREE.SphereGeometry(30, 128, 64), col = [], pos = sky.attributes.position, top = new THREE.Color(0x5d86c0), hor = new THREE.Color(0xdfe8f2), gnd = new THREE.Color(0x2c2c2a), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / 30; if (y >= 0) { c.copy(hor).lerp(top, Math.pow(y, 0.4)).multiplyScalar(y < 0.06 ? 2.0 : 1.45); const az = Math.atan2(pos.getZ(i), pos.getX(i)), th = 0.1 + 0.07 * Math.sin(az * 5 + 1) * Math.sin(az * 11 + 2) + 0.04 * Math.sin(az * 23); const tr = 1 - Math.min(1, Math.max(0, (y - th) / 0.03)); c.lerp(new THREE.Color(0x252b27), tr * 0.92); } else c.copy(gnd).lerp(new THREE.Color(0x7a7870), Math.max(0, 1 + y * 1.6)).multiplyScalar(1.3); /* sunlit ground bounce, so the lower doors pick up a grey band */ col.push(c.r, c.g, c.b); }
    sky.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    // (the irregular dark tree line on the horizon is painted into the sky colours above, so the paint and glass carry broken dark-and-sky reflections)
    es.add(new THREE.Mesh(sky, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, toneMapped: false })));
    for (const z of [-4, 0, 4]) { const st = new THREE.Mesh(new THREE.PlaneGeometry(26, 1.6), bm(0xffffff, 6)); st.rotation.x = Math.PI / 2; st.position.set(0, 14, z); es.add(st); }
    // broad, dim side panels only (the small bright end boxes striped the rounded tail and nose)
    for (const sd of [1, -1]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(30, 7), bm(0xfff6ea, 0.5)); b.position.set(0, 5, sd * 18); es.add(b); }
    const sun = new THREE.Mesh(new THREE.SphereGeometry(1.2, 12, 8), bm(0xfff2d8, 40)); sun.position.set(14, 18, 9); es.add(sun);
    CAR_ENV.tex = pm.fromScene(es, 0.015, 0.1, 100).texture; pm.dispose();
    for (const m of CAR_ENV.mats) { m.envMap = CAR_ENV.tex; m.needsUpdate = true; }
  } catch (e) { console.warn(e); }
  return CAR_ENV.tex;
}
export function setCarEnvLevel(k) { CAR_ENV.k = k; for (const m of CAR_ENV.mats) m.envMapIntensity = (m.userData.envBase || 1) * k; }
function useCarEnv(m, base) { m.userData.envBase = base; m.envMapIntensity = base * CAR_ENV.k; if (CAR_ENV.tex) m.envMap = CAR_ENV.tex; CAR_ENV.mats.add(m); return m; }

export function makeModelX(paint = 'light', hq = true) {
  const car = new THREE.Group(); car.userData.kind = 'modelx'; car.userData.dims = { ...MX };
  const parts = partCache[hq ? 1 : 0] || (partCache[hq ? 1 : 0] = buildParts(hq));
  const Ctor = hq ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const po = { color: PAINTS[paint].hex, metalness: 0.35, roughness: 0.42, envMapIntensity: 1.0, side: THREE.DoubleSide }; if (hq) Object.assign(po, { clearcoat: 1, clearcoatRoughness: 0.08 });
  const P = carMat(Ctor, po, false); P.name = 'paint';
  const glass = carMat(Ctor, { ...po, transparent: true }, true); glass.name = 'glass';
  const M2 = [P, glass];
  const black = new THREE.MeshStandardMaterial({ color: 0x101113, roughness: 0.3, metalness: 0.2 }); black.name = 'trim';
  const well = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.95, side: THREE.DoubleSide });
  const hl = new THREE.MeshStandardMaterial({ color: 0x6c737b, emissive: 0xe8f0ff, emissiveIntensity: 0.05, roughness: 0.3, metalness: 0.2 }); hl.name = 'headlamp'; // light guide: barely visible by day
  const tl = new THREE.MeshStandardMaterial({ color: 0x3a0306, emissive: 0xff1418, emissiveIntensity: 0.5, roughness: 0.15 }); tl.name = 'taillampTube';
  useCarEnv(P, PAINTS[paint].env); // per-paint reflection level: the dark metallic needs more env to show the sky like the 2019 photo
  // glass, trim and lamps stay on the scene environment (as since 23aad17): the car env's overhead strips blotch the windshield in-game
  // useCarEnv(glass, 1.0); useCarEnv(black, 1.0); useCarEnv(hl, 1.2); useCarEnv(tl, 1.0);
  car.userData.hl = hl; car.userData.tl = tl; car.userData.paintMat = P; car.userData.carMats = [P, glass];
  const body = new THREE.Mesh(parts.body, M2); body.name = 'body'; car.add(body);
  car.userData.doors = []; car.userData.frontDoors = [];
  const lipR = hq ? 0.02 : 0.018;
  // matte black textured-plastic arch lips (stand ~2 cm proud of the body), not a glossy grey ring
  const clad = new THREE.MeshStandardMaterial({ color: 0x111213, roughness: 0.88, metalness: 0.0 }); clad.name = 'cladding';
  const lipMesh = (pts, off) => { const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), hq ? 48 : 20, lipR, hq ? 8 : 5, false); if (off) g.translate(-off[0], -off[1], -off[2]); return new THREE.Mesh(g, clad); };
  for (const side of [1, -1]) {
    const f = parts['fd' + side]; const h = new THREE.Group(); h.position.set(...f.pivot); h.name = 'frontDoor' + side; h.add(new THREE.Mesh(f.geo, M2)); car.add(h); car.userData.frontDoors.push({ g: h, side, open: 0 });
    const u = parts['fu' + side], l = parts['fl' + side];
    const hu = new THREE.Group(); hu.position.set(...u.pivot); hu.name = 'falconWing' + side; hu.add(new THREE.Mesh(u.geo, M2));
    const hlw = new THREE.Group(); hlw.position.set(l.pivot[0] - u.pivot[0], l.pivot[1] - u.pivot[1], l.pivot[2] - u.pivot[2]); hlw.add(new THREE.Mesh(l.geo, M2)); hlw.name = 'falconWingLower' + side;
    for (const lp of parts.lips) if (lp.door === side) hlw.add(lipMesh(lp.pts, l.pivot));
    hu.add(hlw); car.add(hu); car.userData.doors.push({ g: hu, low: hlw, side, open: 0 });
  }
  for (const lp of parts.lips) if (!lp.door) car.add(lipMesh(lp.pts));
  { const fr = new THREE.Group(); fr.position.set(...parts.frunk.pivot); fr.name = 'frunk'; fr.add(new THREE.Mesh(parts.frunk.geo, M2)); car.add(fr); car.userData.frunk = { g: fr, open: 0 }; }
  // door-opening structure: roof spine the wings hinge on, B and C pillar jambs and the sills, so the open body is not hollow
  { const spine = new THREE.Mesh(new THREE.BoxGeometry(DB - DR + 0.04, 0.035, 0.12), black); spine.position.set((DB + DR) / 2, topProfile(DR) - 0.05, 0); spine.name = 'roofSpine'; car.add(spine);
    for (const s of [1, -1]) {
      for (const [x, w] of [[DB - 0.03, 0.06], [DR + 0.03, 0.06]]) { const yb = SILL + 0.02, yt = topProfile(x) - 0.14, zb = 0.88, zt = 0.6; const post = new THREE.Mesh(new THREE.BoxGeometry(w, Math.hypot(yt - yb, zb - zt), 0.07), black); post.position.set(x, (yb + yt) / 2, s * (zb + zt) / 2); post.rotation.x = -s * Math.atan2(zb - zt, yt - yb); car.add(post); }
      const sill = new THREE.Mesh(new THREE.BoxGeometry(DB - DR, 0.07, 0.16), black); sill.position.set((DB + DR) / 2, SILL + 0.02, s * 0.86); car.add(sill);
    } }
  // wheel wells
  for (const ax of ARCHES) for (const s of [1, -1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(RARCH - 0.004, RARCH - 0.004, 0.44, hq ? 32 : 14, 1, true, Math.PI / 2 - 0.25, Math.PI + 0.5).rotateX(Math.PI / 2), well); w.position.set(ax, MX.TR, s * 0.78); car.add(w); const ln = new THREE.Mesh(new THREE.CircleGeometry(RARCH, hq ? 32 : 14, -0.3, Math.PI + 0.6), well); ln.position.set(ax, MX.TR, s * 0.58); car.add(ln); }
  // mirrors: body-colour caps on short black stalks at the front corner of the door glass
  for (const s of [1, -1]) {
    const mg = painted(new THREE.SphereGeometry(0.1, hq ? 24 : 12, hq ? 16 : 8).scale(1.05, 0.56, 0.95), [0.99, 1.125, s * 1.035]); const m = new THREE.Mesh(mg, P); m.position.set(0.99, 1.125, s * 1.035); car.add(m);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.035, 0.12), black); arm.position.set(1.0, 1.1, s * 0.94); car.add(arm);
    const gl = new THREE.Mesh(new THREE.CircleGeometry(0.08, 18).scale(1, 0.48, 1), black); gl.rotation.y = -Math.PI / 2; gl.position.set(0.93, 1.125, s * 1.035); car.add(gl);
  }
  // projector lenses and a high-mounted brake light (lamp graphics themselves are drawn by the body shader)
  // 3D lamp housings, boomerang tail lamps, plate recess frame and ducktail lip (shared geometry, built once per quality level)
  { const D = parts.detail || (parts.detail = buildDetailParts(parts));
    const PP = useCarEnv(new Ctor({ ...po, side: THREE.DoubleSide }), 1.0); PP.name = 'paintPlain';
    // ducktail lip: same body colour but a satin finish so its upward face doesn't flash a chrome-like sky streak
    const PD = useCarEnv(new Ctor({ ...po, side: THREE.DoubleSide }), 0.12); PD.name = 'paintLip'; PD.roughness = 0.62; if ('clearcoat' in PD) { PD.clearcoat = 0.0; }
    const cover = useCarEnv(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.02, metalness: 0.0, transparent: true, opacity: 0.05, depthWrite: false, clearcoat: 0.0, clearcoatRoughness: 0.02, side: THREE.DoubleSide }), 0.3); cover.name = 'lampCover';
    const house = useCarEnv(new THREE.MeshStandardMaterial({ color: 0x5c626a, roughness: 0.3, metalness: 0.85, side: THREE.DoubleSide }), 0.9);
    const smoke = useCarEnv(new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: 0.28, metalness: 0.75, side: THREE.DoubleSide }), 0.8); smoke.name = 'hlSmoke'; // silver lamp interior seen through the clear cover
    const reflM = useCarEnv(new THREE.MeshStandardMaterial({ color: 0xc4cad2, roughness: 0.2, metalness: 1.0, side: THREE.DoubleSide }), 1.2); reflM.name = 'reflector';
    const chromeM = useCarEnv(new THREE.MeshStandardMaterial({ color: 0xd8dce0, roughness: 0.12, metalness: 1 }), 1.4);
    const tlg = useCarEnv(new THREE.MeshPhysicalMaterial({ color: 0x3a0205, emissive: 0x900a0e, emissiveIntensity: 0.12, roughness: 0.12, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.06, specularIntensity: 0.5, side: THREE.DoubleSide }), 0.55); // filled dark-red lens, same on both paints
    const tlb = new THREE.MeshStandardMaterial({ color: 0x6a0408, emissive: 0xff1a1a, emissiveIntensity: 0.45, roughness: 0.5, metalness: 0.0 }); tlb.name = 'taillampBar'; car.userData.tlb = tlb; tlg.name = 'taillamp'; car.userData.tlg = tlg;
    const tla = useCarEnv(new THREE.MeshPhysicalMaterial({ color: 0x7a4006, emissive: 0xa05000, emissiveIntensity: 0.1, roughness: 0.12, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.06, specularIntensity: 0.5, side: THREE.DoubleSide }), 0.55); tla.name = 'taillampAmber';
    const projM = useCarEnv(new THREE.MeshStandardMaterial({ color: 0x2a2f36, emissive: 0xe8f0ff, emissiveIntensity: 0.0, roughness: 0.55, metalness: 0.3 }), 0.25);
    // satin smoked-silver reflector cups (no bright chrome rim ring), same family as the housing so the lamp reads as one clear crystal
    const cupM = useCarEnv(new THREE.MeshStandardMaterial({ color: 0x30353c, roughness: 0.3, metalness: 0.8, side: THREE.DoubleSide }), 0.8); cupM.name = 'projCup'; projM.name = 'projector'; car.userData.proj = projM;
    for (const sd of [1, -1]) {
      for (const q of D['hlProj' + sd]) { const g = new THREE.Group(); g.position.copy(q.p); g.lookAt(q.p.clone().add(q.n));
        // 3D reflector cup opening outwards from the back of the pocket, lens sitting inside it (no chrome ring on the surface)
        const cup = []; for (let i = 0; i <= 8; i++) { const u = i / 8; cup.push(new THREE.Vector2(q.r * (0.8 + 0.7 * Math.sqrt(u)), 0.02 * u)); }
        const bowl = new THREE.Mesh(new THREE.LatheGeometry(cup, 24).rotateX(Math.PI / 2), cupM); g.add(bowl);
        const lens = new THREE.Mesh(new THREE.SphereGeometry(q.r * 0.7, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), projM); lens.scale.z = 0.22; lens.position.z = 0.006; g.add(lens); car.add(g); }
      if (D['hlDrl' + sd].length > 3) { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(D['hlDrl' + sd], false, 'centripetal'), 40, 0.003, 5, false), hl); m.name = 'drl' + sd; car.add(m); }
      if (D['hlSmoke' + sd]) car.add(new THREE.Mesh(D['hlSmoke' + sd], smoke));
      if (D['hlHouse' + sd]) { const m = new THREE.Mesh(D['hlHouse' + sd], house); m.name = 'hlHouse' + sd; car.add(m); } // silver housing inside the pocket
      if (D['hlCover' + sd]) { const m = new THREE.Mesh(D['hlCover' + sd], cover); m.name = 'headlamp' + sd; m.renderOrder = 2; car.add(m); }
      if (D['tl' + sd]) { const m = new THREE.Mesh(D['tl' + sd], [tlg, tla]); m.name = 'taillamp' + sd; car.add(m); }
      if (D['tlBar' + sd].length > 3) car.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(D['tlBar' + sd]), 40, 0.0065, 6, false), tlb));
    }
    for (const g of D.plateFrame) car.add(new THREE.Mesh(g, PP));
    // front plate area: a plain shallow recess in the bumper (shader shading only, no raised box frame) like the photos
    if (D.tbar.length > 3) { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(D.tbar), 32, 0.009, 8, false), chromeM); m.name = "tbar"; car.add(m); }
    // bright chrome window surround (DLO) as real tubes: belt line, A-pillar/roof edge, and down to the point of the rear quarter window.
    // Segments ride on the part they belong to: front door, falcon-wing upper panel, or the body.
    { const dlo = useCarEnv(new THREE.MeshStandardMaterial({ color: 0xe4e8ec, roughness: 0.07, metalness: 1 }), 1.7); dlo.name = 'dloChrome';
      const QT = -1.93, tqf = x => x > DR - 0.05 ? 0.95 : 0.93 * Math.pow(Math.min(1, Math.max(0, (x - QT) / (DR - 0.05 - QT))), 0.4) - 0.035;
      const XF = XW - 0.025, pts = []; // window comes to a point at the A-pillar foot
      for (let i = 0; i <= 60; i++) { const x = QT + (XF - QT) * i / 60; pts.push([x, 0.035]); }
      pts.push([XF, 0.5]);
      for (let i = 1; i <= 60; i++) { const x = XF - (XF - QT) * i / 60; pts.push([x, Math.max(0.035, tqf(x))]); }
      pts.push([QT - 0.025, 0.3], [QT - 0.04, 0.62]); // the surround's tip kicks up and back
      const P3 = ([x, t], sd) => { const q = S(x, 3, t), n = SN(x, 3, t); const k = n[2] < 0 ? -1 : 1; return new THREE.Vector3(q[0] + n[0] * k * 0.007, q[1] + n[1] * k * 0.007, sd * (q[2] + n[2] * k * 0.007)); };
      const owner = x => x > DB && x < DF ? 'fd' : x > DR && x < DB ? 'fu' : 'body';
      for (const sd of [1, -1]) {
        let run = [], who = null; const flush = () => { if (run.length > 1) { const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(run.map(p => P3(p, sd)), false, 'centripetal'), run.length * 2, 0.0095, 6, false);
            if (who === 'fd') { const d = car.userData.frontDoors.find(d => d.side === sd); geo.translate(...d.g.position.toArray().map(v => -v)); d.g.add(new THREE.Mesh(geo, dlo)); }
            else if (who === 'fu') { const d = car.userData.doors.find(d => d.side === sd); geo.translate(...d.g.position.toArray().map(v => -v)); d.g.add(new THREE.Mesh(geo, dlo)); }
            else car.add(new THREE.Mesh(geo, dlo)); } };
        for (const p of pts) { const w = owner(p[0]); if (w !== who) { if (run.length) { const last = run[run.length - 1]; flush(); run = [last]; } else run = []; who = w; } run.push(p); }
        flush();
      } }
    if (D.duck) { const m = new THREE.Mesh(D.duck, PD); m.name = 'ducktail'; car.add(m); }
  }
  car.userData.wheels = [];
  const rimM = new THREE.MeshStandardMaterial({ color: PAINTS[paint].wheel, metalness: 0.85, roughness: 0.28, envMapIntensity: 1.2 }); useCarEnv(rimM, 1.2);
  const tireM = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.88 }); const discM = new THREE.MeshStandardMaterial({ color: 0x55585c, metalness: 0.7, roughness: 0.5 });
  for (const [x, s] of [[MX.FA, 1], [MX.FA, -1], [MX.RA, 1], [MX.RA, -1]]) { const w = new THREE.Group(); w.position.set(x, MX.TR, s * 0.872); const spin = makeWheel(paint, hq, rimM, tireM, discM); if (s < 0) spin.rotation.y = Math.PI; const steerG = new THREE.Group(); steerG.add(spin); { const cal = spin.userData.caliper; if (cal) { const cg = new THREE.Group(); cg.add(cal); if (s < 0) cg.rotation.y = Math.PI; steerG.add(cg); } } w.add(steerG); w.name = 'wheel'; car.add(w); car.userData.wheels.push({ g: w, spin, front: x > 0, side: s }); }
  // interior: white seats in 2-2-2, dash, yoke and a landscape centre screen showing the GPS
  const seatM = new THREE.MeshStandardMaterial({ color: 0xe9e7e2, roughness: 0.65 }), darkI = new THREE.MeshStandardMaterial({ color: 0x1d1d1f, roughness: 0.7 });
  const seat = new THREE.Group(); { const c = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.18, 4, 8).rotateZ(Math.PI / 2), seatM); c.scale.set(1, 0.4, 1.15); c.position.y = 0.06; seat.add(c); const bk = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.32, 4, 8), seatM); bk.scale.set(0.45, 1, 1.15); bk.position.set(-0.2, 0.36, 0); bk.rotation.z = 0.16; seat.add(bk); const hr = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.24), seatM); hr.position.set(-0.27, 0.7, 0); seat.add(hr); }
  for (const [x, zs] of [[0.38, [0.42, -0.42]], [-0.55, [0.42, -0.42]], [-1.48, [0.38, -0.38]]]) for (const z of zs) { const s = seat.clone(); s.position.set(x, 0.6, z); car.add(s); }
  { const fl = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.06, 1.7), darkI); fl.position.set(-0.4, 0.42, 0); car.add(fl); const con = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.3, 0.26), darkI); con.position.set(0.1, 0.6, 0); car.add(con); const bulk = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 1.75), darkI); bulk.position.set(-2.0, 0.65, 0); car.add(bulk); }
  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 1.56), darkI); dash.position.set(0.72, 1.02, 0); car.add(dash);
  const scr = document.createElement('canvas'); scr.width = 512; scr.height = 320; const st = new THREE.CanvasTexture(scr); st.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.25), new THREE.MeshBasicMaterial({ map: st, toneMapped: false })); screen.position.set(0.5, 1.2, 0); screen.rotation.set(0, -Math.PI / 2, 0); screen.rotateX(-0.22); screen.name = 'centreScreen'; car.add(screen);
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.265, 0.415), darkI); bezel.position.set(0.515, 1.2, 0); bezel.rotation.z = 0.22; car.add(bezel);
  car.userData.screen = { canvas: scr, tex: st };
  const yoke = new THREE.Group(); const ym = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 8, 20, Math.PI), darkI); ym.rotation.z = Math.PI; yoke.add(ym); const ybar = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.05), darkI); yoke.add(ybar); yoke.position.set(0.48, 1.12, -0.42); yoke.rotation.y = Math.PI / 2; yoke.rotateX(-0.3); car.add(yoke); car.userData.yoke = yoke;
  // contact shadow so the car sits on the road even without shadow maps
  blobTex = blobTex || blobTexture(); const blob = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 0.75 })); blob.position.y = 0.03; blob.renderOrder = 1; blob.name = 'contactShadow'; car.add(blob);
  car.traverse(o => { if (o.isMesh && o !== blob) { o.castShadow = true; o.receiveShadow = true; } });
  return car;
}
// z of the body surface at (x, y) for any x, including the squashed nose and tail
function sideZAt(x, y) { return sideZ(x, y); }
export function animModelX(car, dt, st) {
  const k = Math.min(1, dt * 1.8);
  for (const d of car.userData.doors) { d.open += ((st.doors ? 1 : 0) - d.open) * k; const e = d.open * d.open * (3 - 2 * d.open); d.g.rotation.x = -d.side * e * 1.18; d.low.rotation.x = d.side * e * 1.42; }
  for (const d of car.userData.frontDoors || []) { d.open += ((st.doors ? 1 : 0) - d.open) * k; d.g.rotation.y = d.side * d.open * 0.95; }
  const f = car.userData.frunk; f.open += ((st.frunk ? 1 : 0) - f.open) * Math.min(1, dt * 2.5); f.g.rotation.z = f.open * 0.95;
  for (const w of car.userData.wheels) { w.spin.rotation.z -= w.side * (st.speed || 0) * dt / MX.TR; if (w.front) w.g.rotation.y = (st.steer || 0) * 0.5; }
  car.userData.hl.emissiveIntensity = st.lights ? 4 : 0.05; if (car.userData.proj) car.userData.proj.emissiveIntensity = st.lights ? 3 : 0.0; car.userData.tl.emissiveIntensity = st.brake ? 4 : st.lights ? 1.4 : 0.35; if (car.userData.tlb) car.userData.tlb.emissiveIntensity = st.brake ? 4 : st.lights ? 1.4 : 0.45; if (car.userData.tlg) car.userData.tlg.emissiveIntensity = st.brake ? 1.4 : st.lights ? 0.3 : 0.1;
  for (const m of car.userData.carMats) { m.userData.u.uHL.value = st.lights ? 2.2 : 0.5; m.userData.u.uTL.value = st.brake ? 3 : st.lights ? 1.2 : 0.35; }
  if (car.userData.yoke) car.userData.yoke.rotation.x = -0.3 - (st.steer || 0) * 1.2;
}
