/* POTOMAC QUEST: modelx.js  a procedural Tesla Model X-style SUV built from real published dimensions
   (length 5.05 m, width 2.00 m body / 2.27 m with mirrors, height 1.68 m, wheelbase 2.96 m).
   One smooth lofted shell is cut into panels: front doors (normal hinge), double-hinged falcon-wing
   rear doors that hinge at the roof spine, frunk, panoramic windshield, wraparound lamps.
   No logos or trademarks. x forward, y up, z right; origin on the ground between the axles' midpoint. */
import * as THREE from '../vendor/three/three.module.min.js';

export const MX = { L: 5.05, W: 2.0, Wm: 2.27, H: 1.68, WB: 2.96, FA: 1.535, RA: -1.425, TR: 0.385 };
export const PAINTS = { light: { name: 'Light Grey', hex: '#b4b8bc', wheel: 0xc8ccd0, inch: 20 }, dark: { name: 'Dark Grey', hex: '#3e4145', wheel: 0x2e3135, inch: 22 } };

// Catmull-Rom through a [x, v] table sorted by descending x
function curve(t) {
  return x => { if (x >= t[0][0]) return t[0][1]; if (x <= t[t.length - 1][0]) return t[t.length - 1][1];
    let i = 0; while (i < t.length - 2 && x < t[i + 1][0]) i++;
    const p0 = t[Math.max(0, i - 1)], p1 = t[i], p2 = t[i + 1], p3 = t[Math.min(t.length - 1, i + 2)]; const u = (p1[0] - x) / (p1[0] - p2[0]);
    const u2 = u * u, u3 = u2 * u; return 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3); };
}
const HL = 2.525;
// profile traced from side-view reference photos of the Model X, rescaled to the published 5.05 m / 1.68 m / 2.96 m
// (axle-to-nose 0.99 m, axle-to-tail 1.10 m): tall nose, short rising hood, ~24 deg panoramic windshield, long arched roof,
// high rising beltline, short near-vertical tailgate with a spoiler lip
const yTop = curve([[2.525, 0.64], [2.515, 0.76], [2.49, 0.85], [2.44, 0.915], [2.34, 0.96], [2.15, 0.99], [1.8, 1.035], [1.4, 1.08], [1.1, 1.115], [0.75, 1.3], [0.33, 1.5], [-0.12, 1.645], [-0.5, 1.68], [-1.0, 1.666], [-1.4, 1.628], [-1.85, 1.545], [-2.2, 1.455], [-2.37, 1.405], [-2.45, 1.37], [-2.49, 1.33], [-2.508, 1.25], [-2.518, 1.12], [-2.523, 0.98], [-2.525, 0.9]]);
const yBot = curve([[2.525, 0.52], [2.515, 0.42], [2.49, 0.35], [2.44, 0.3], [2.3, 0.275], [2.0, 0.25], [-2.0, 0.25], [-2.3, 0.275], [-2.44, 0.31], [-2.49, 0.38], [-2.513, 0.47], [-2.522, 0.58], [-2.525, 0.68]]);
const hwC = curve([[2.525, 0.42], [2.521, 0.62], [2.515, 0.75], [2.49, 0.84], [2.44, 0.895], [2.3, 0.925], [2.0, 0.965], [1.535, 0.995], [1.0, 0.985], [0, 0.98], [-1.0, 0.99], [-1.425, 1.0], [-1.9, 0.99], [-2.2, 0.965], [-2.4, 0.92], [-2.49, 0.85], [-2.51, 0.77], [-2.52, 0.64], [-2.525, 0.45]]);
const beltC = curve([[2.525, 0.8], [1.3, 1.06], [1.1, 1.07], [-0.19, 1.12], [-1.33, 1.2], [-1.9, 1.26], [-2.3, 1.32], [-2.525, 1.3]]);
export const MXP = { WB: 1.1, DF: 1.12, DB: -0.19, DR: -1.38, yTop, beltC };
const WB = 1.1, DF = 1.12, DB = -0.19, DR = -1.38;
const sec = x => { const yt = yTop(x), yb = yBot(x), hw = hwC(x); const belt = Math.min(beltC(x), yt - 0.012); const yc = Math.min(belt - 0.2, yb + 0.55); return { yt, yb, hw, belt, yc }; };
const NA = 20, NB = 8, NC = 20, R = NA + NB + NC; // ring samples per side
function ringPt(s, k) { // right side, k = 0 (bottom centre) .. R (roof centre)
  const { yt, yb, hw, belt, yc } = s; const gw = hw * 0.95;
  if (k <= NA) { const th = (-1 + k / NA) * Math.PI / 2, c = Math.cos(th), sn = Math.sin(th); return [hw * Math.pow(Math.abs(c), 2 / 6.5) * (0.97 + 0.03 * Math.pow(Math.abs(c), 4)), yc - (yc - yb) * Math.pow(Math.abs(sn), 2 / 6.5)]; }
  if (k <= NA + NB) { const t = (k - NA) / NB; return [hw + (gw - hw) * (1 - Math.cos(t * Math.PI / 2)), yc + (belt - yc) * Math.sin(t * Math.PI / 2)]; }
  // greenhouse: flat side glass leaning in ~14 deg, tight radius into a wide, gently crowned roof
  const t = (k - NA - NB) / NC; const hgt = yt - belt;
  if (hgt < 0.15) { const th = t * Math.PI / 2, c = Math.cos(th), sn = Math.sin(th), m = 3.8; return [gw * Math.pow(c, 2 / m), belt + hgt * Math.pow(sn, 2 / m)]; }
  const rr = Math.min(0.09, hgt * 0.5 + 0.02), lean = Math.min(0.27, hgt * 0.44), rw = gw - lean;
  const NS = 0.45; // share of samples on the side glass
  if (t <= NS) { const u = t / NS; return [gw - lean * u, belt + (hgt - rr) * u]; }
  const u = (t - NS) / (1 - NS); const a = u * Math.PI / 2; // quarter-round corner then crown
  if (u < 0.35) { const v = u / 0.35, an = v * Math.PI / 2 * 0.85; return [rw - rr * 0.6 * (1 - Math.cos(an)) - 0 * a, yt - rr + rr * 0.92 * Math.sin(an)]; }
  const v = (u - 0.35) / 0.65; const zc = (rw - rr * 0.6 * (1 - Math.cos(Math.PI / 2 * 0.85))) * (1 - v); return [zc, yt - rr * 0.08 * Math.pow(1 - v, 1.5) * 0 - (rr * 0.08) * (1 - v) * (1 - v)];
}
const WHEELS = [[MX.FA, 1], [MX.FA, -1], [MX.RA, 1], [MX.RA, -1]]; const RA = 0.415;
// which panel/material a quad belongs to
function classify(x, y, z, k, belt) {
  const az = Math.abs(z), side = z >= 0 ? 1 : -1, up = y > belt + 0.012 && k > NA + NB && x < WB + 0.03;
  if (y < 0.26 && k < 14) return ['body', 'black'];
  if (x > 2.4 && y < 0.42 && y > 0.32 && az < 0.62) return ['body', 'black']; // lower intake
  if (x > 2.33 && y > 0.45 && y < 0.6 && az > 0.66 && az < 0.79) return ['body', 'black']; // corner vents
  if (x > 2.46 && y > 0.64 && y < 0.685 && az < 0.46 - (y - 0.64) * 2) return ['body', 'black']; // the thin dark 'smile' under the nose cone
  { const hy = 0.8 + (az - 0.5) * 0.16, th = 0.075 - (az - 0.5) * 0.09; if (x > 2.18 && az > 0.5 && az < 0.92 && y > hy - th * 0.35 && y < hy + th) return ['body', y < hy + th * 0.1 && az > 0.56 ? 'hl' : 'black']; } // swept headlamps
  if (x < -2.0 && y > 1.19 && az < 0.72 && k > NA) return ['body', x < -2.43 && y < 1.24 ? 'black' : 'glass']; // tailgate glass
  { const tb = 1.04 + Math.max(0, x + 2.3) * 0.35, tt = 1.165 - Math.max(0, -x - 2.42) * 0.25; if (x < -2.08 && y > tb && y < tt && az > 0.4) return ['body', y > tt - 0.03 && az < 0.85 ? 'tl' : 'tl']; } // wraparound tail lamps at the shoulder
  if (x < -2.44 && y > 1.1 && y < 1.122 && az <= 0.4) return ['body', 'chrome']; // bright bar across the tailgate
  if (x < -2.5 && y > 0.72 && y < 0.86 && az < 0.25) return ['body', 'black']; // plate recess
  if (x < -2.4 && y > 0.45 && y < 0.5 && az > 0.6) return ['body', 'tl']; // bumper reflectors
  // bright DLO surround: beltline strip and window frame edge
  if (k > NA + NB - 1 && k <= NA + NB + 1 && x < WB - 0.05 && x > -2.3 && y > belt - 0.02) return [x > DB && x < DF ? 'fd' + side : x < DB && x > DR ? 'fu' + side : 'body', 'chrome'];
  // panel gaps
  const gap = (a, b) => Math.abs(x - a) < 0.01 && (b === undefined || b);
  if (k > 10 && k < R - 3 && (gap(DF) || gap(DB) || gap(DR)) && y > 0.36) return ['body', 'gap'];
  if (k > NA + NB && x > WB && (gap(WB + 0.03) || gap(2.36)) && az < 0.8) return ['body', 'gap'];
  if (x > WB + 0.03 && x < 2.36 && k > NA + NB && Math.abs(az - 0.8) < 0.012) return ['body', 'gap'];
  if (x < DB && x > DR && k >= R - 3 && k <= R - 2) return ['body', 'black'];
  // front doors (normal hinge at the front edge)
  if (x > DB && x < DF && y > 0.36 && k > 10 && k < R - 4) return ['fd' + side, up ? (x < DB + 0.07 ? 'black' : 'glass') : 'paint'];
  // falcon-wing doors: lower panel (below the beltline) and upper panel (glass + painted roof skin)
  if (x < DB && x > DR && y > 0.36 && k > 10 && k < R - 3) { if (!up) return ['fl' + side, 'paint']; return ['fu' + side, k > R - 6 ? 'paint' : x > DB - 0.06 ? 'black' : 'glass']; }
  // frunk lid
  if (x > WB + 0.03 && x < 2.36 && k > NA + NB && az < 0.8) return ['frunk', 'paint'];
  if (up) {
    if (x > DB) return ['body', 'glass']; // panoramic windshield
    if (x < DR && x > -2.42) { // rear quarter: small window whose trailing edge rakes forward into a thick body-colour D-pillar
      const qe = -2.02 + (y - belt) * 1.35; if (k < R - 6 && x > qe) return ['body', x > qe + 0.025 ? 'glass' : 'black'];
      if (k >= R - 9 && x < -1.95 - (R - k) * 0.012 && az < 0.72) return ['body', 'glass']; return ['body', 'paint']; }
    if (k > R - 3) return ['body', 'paint'];
  }
  return ['body', 'paint'];
}
function buildShell(step) {
  const xs = []; for (let x = HL; x > -HL - 1e-6; x -= step) { xs.push(x); if (Math.abs(x) > 2.47) for (let j = 1; j < 4; j++) { const xx = x - step * j / 4; if (Math.abs(xx) > 2.47) xs.push(xx); } } if (xs[xs.length - 1] > -HL) xs.push(-HL);
  const NR = 2 * R; const pos = new Float32Array(xs.length * (NR + 1) * 3); const secs = [];
  xs.forEach((x, i) => { const s = sec(x); secs.push(s); for (let k = 0; k <= NR; k++) { const kk = k <= R ? k : NR - k; let [z, y] = ringPt(s, kk); if (k > R) z = -z;
      let px = x; if (kk >= 3) for (const [wx] of WHEELS) { const d = Math.hypot(x - wx, y - MX.TR); if (d < RA) { if (y >= MX.TR) { px = wx + (x - wx) * RA / Math.max(d, 1e-4); y = MX.TR + (y - MX.TR) * RA / Math.max(d, 1e-4); } else px = wx + (x >= wx ? 1 : -1) * Math.sqrt(RA * RA - (y - MX.TR) ** 2); } }
      const o = (i * (NR + 1) + k) * 3; pos[o] = px; pos[o + 1] = y; pos[o + 2] = z; } });
  const idx = []; for (let i = 0; i < xs.length - 1; i++) for (let k = 0; k < NR; k++) { const a = i * (NR + 1) + k, b = a + NR + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const nor = g.attributes.normal.array; const parts = {};
  const put = (part, mat, vs) => { const P = parts[part] || (parts[part] = {}); const M = P[mat] || (P[mat] = { p: [], n: [] }); for (const v of vs) { M.p.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); M.n.push(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]); } };
  for (let i = 0; i < xs.length - 1; i++) for (let k = 0; k < NR; k++) { const a = i * (NR + 1) + k, b = a + NR + 1; const cx = (xs[i] + xs[i + 1]) / 2; const cy = (pos[a * 3 + 1] + pos[b * 3 + 1] + pos[(a + 1) * 3 + 1] + pos[(b + 1) * 3 + 1]) / 4, cz = (pos[a * 3 + 2] + pos[(a + 1) * 3 + 2]) / 2;
    const kk = k < R ? k : NR - 1 - k; const [part, mat] = classify(cx, cy, cz, kk + 0.5, (secs[i].belt + secs[i + 1].belt) / 2); put(part, mat, [a, a + 1, b, a + 1, b + 1, b]); }
  // end caps (nose and tail)
  for (const [i, flip] of [[0, true], [xs.length - 1, false]]) { const c = [xs[i], 0, 0]; let n = 0; for (let k = 0; k <= NR; k++) { c[1] += pos[(i * (NR + 1) + k) * 3 + 1]; n++; } c[1] /= n;
    const nx = flip ? 1 : -1; const P = parts.body; const M = P.paint; for (let k = 0; k < NR; k++) { const a = i * (NR + 1) + k, b = a + 1; const tri = flip ? [b, a] : [a, b]; M.p.push(...c); M.n.push(nx, 0, 0); for (const v of tri) { M.p.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); M.n.push(nx, 0, 0); } } }
  return parts;
}
const shellCache = {};
function geo(M, pivot) { const g = new THREE.BufferGeometry(); const p = new Float32Array(M.p); if (pivot) for (let i = 0; i < p.length; i += 3) { p[i] -= pivot[0]; p[i + 1] -= pivot[1]; p[i + 2] -= pivot[2]; } g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(M.n), 3)); g.computeBoundingSphere(); return g; }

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
  // turbine-style face: curved blades from hub to rim
  const face = new THREE.Group(); const NBL = 14; const bl = new THREE.Shape(); const r0 = 0.075, r1 = rr - 0.012;
  const pts = []; for (let i = 0; i <= 8; i++) { const t = i / 8, rad = r0 + (r1 - r0) * t, a = t * 0.55 - 0.05; pts.push([rad * Math.cos(a), rad * Math.sin(a)]); }
  const pts2 = []; for (let i = 8; i >= 0; i--) { const t = i / 8, rad = r0 + (r1 - r0) * t, a = t * 0.55 + 0.11 + t * 0.06; pts2.push([rad * Math.cos(a), rad * Math.sin(a)]); }
  bl.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) bl.lineTo(p[0], p[1]); for (const p of pts2) bl.lineTo(p[0], p[1]);
  const bg = new THREE.ExtrudeGeometry(bl, { depth: 0.028, bevelEnabled: hq, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 1, curveSegments: 4 });
  const merged = []; for (let i = 0; i < NBL; i++) { const c = bg.clone().rotateZ(i / NBL * Math.PI * 2); merged.push(c); }
  const blades = mergeG(merged); face.add(new THREE.Mesh(blades, rimM));
  const lip = new THREE.Mesh(new THREE.TorusGeometry(rr - 0.006, 0.012, 6, hq ? 40 : 20), rimM); lip.position.z = 0.03; face.add(lip);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.085, 0.05, 20).rotateX(Math.PI / 2), rimM); hub.position.z = 0.02; face.add(hub);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.02, 16).rotateX(Math.PI / 2), discM); cap.position.z = 0.05; face.add(cap);
  face.position.z = w / 2 - 0.05; g.add(face);
  return g;
}
function mergeG(gs) { const pos = [], nor = [], idx = []; for (const g of gs) { const k = pos.length / 3; pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); if (g.index) for (const i of g.index.array) idx.push(k + i); else for (let i = 0; i < g.attributes.position.count; i++) idx.push(k + i); } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); o.setIndex(idx); return o; }

export function makeModelX(paint = 'light', hq = true) {
  const car = new THREE.Group(); car.userData.kind = 'modelx'; car.userData.dims = { ...MX };
  const step = hq ? 0.0125 : 0.03; const parts = shellCache[step] || (shellCache[step] = buildShell(step));
  const P = hq ? new THREE.MeshPhysicalMaterial({ color: PAINTS[paint].hex, metalness: 0.62, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.25, side: THREE.DoubleSide }) : new THREE.MeshStandardMaterial({ color: PAINTS[paint].hex, metalness: 0.6, roughness: 0.3, side: THREE.DoubleSide });
  P.name = 'paint';
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x030405, metalness: 0.35, roughness: 0.04, transparent: true, opacity: 0.965, clearcoat: hq ? 1 : 0, envMapIntensity: 1.9, side: THREE.DoubleSide }); glass.name = 'glass';
  const black = new THREE.MeshStandardMaterial({ color: 0x101113, roughness: 0.5, metalness: 0.2 }); black.name = 'trim';
  const gapM = new THREE.MeshStandardMaterial({ color: new THREE.Color(PAINTS[paint].hex).multiplyScalar(0.35), roughness: 0.6 });
  const well = new THREE.MeshStandardMaterial({ color: 0x0a0a0b, roughness: 0.95, side: THREE.DoubleSide });
  const hl = new THREE.MeshStandardMaterial({ color: 0xdfe6ee, emissive: 0xe8f0ff, emissiveIntensity: 0.5, roughness: 0.08, metalness: 0.3 }); hl.name = 'headlamp';
  const tl = new THREE.MeshStandardMaterial({ color: 0x3a0306, emissive: 0xff1418, emissiveIntensity: 0.5, roughness: 0.15 }); tl.name = 'taillamp';
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd8dade, metalness: 1, roughness: 0.18, envMapIntensity: 1.4 }); chrome.name = 'chrome';
  const MATS = { paint: P, glass, black, gap: gapM, well, hl, tl, chrome };
  car.userData.hl = hl; car.userData.tl = tl; car.userData.paintMat = P;
  const addPart = (grp, part, pivot) => { const order = ['paint', 'glass', 'black', 'gap', 'well', 'hl', 'tl', 'chrome']; for (const m of order) if (parts[part] && parts[part][m]) { const mesh = new THREE.Mesh(geo(parts[part][m], pivot), MATS[m]); mesh.name = part + ':' + m; if (m === 'glass') mesh.renderOrder = 2; grp.add(mesh); } };
  addPart(car, 'body'); // children[0] is the painted body shell
  // front doors (hinge vertical at the A-pillar base)
  car.userData.doors = []; car.userData.frontDoors = [];
  for (const side of [1, -1]) { const hx = DF, hz = side * hwC(DF) * 0.97; const h = new THREE.Group(); h.position.set(hx, 0, hz); h.name = 'frontDoor' + side; addPart(h, 'fd' + side, [hx, 0, hz]); car.add(h); car.userData.frontDoors.push({ g: h, side, open: 0 }); }
  // falcon-wing doors: roof hinge + mid hinge at the beltline (double-hinged)
  for (const side of [1, -1]) {
    const yr = yTop(-0.78) - 0.01, zr = side * 0.17; const hu = new THREE.Group(); hu.position.set(0, yr, zr); hu.name = 'falconWing' + side; addPart(hu, 'fu' + side, [0, yr, zr]);
    const yb = beltC(-0.78) + 0.01, zb = side * hwC(-0.78) * 0.955; const hlw = new THREE.Group(); hlw.position.set(0, yb - yr, zb - zr); addPart(hlw, 'fl' + side, [0, yb, zb]); hu.add(hlw);
    car.add(hu); car.userData.doors.push({ g: hu, low: hlw, side, open: 0 });
  }
  // frunk
  { const fx = WB + 0.03, fy = yTop(WB + 0.03) - 0.02; const fr = new THREE.Group(); fr.position.set(fx, fy, 0); fr.name = 'frunk'; addPart(fr, 'frunk', [fx, fy, 0]); car.add(fr); car.userData.frunk = { g: fr, open: 0 }; }
  // tailgate spoiler: a thin aerofoil lip at the top of the rear glass (paint on top, dark underside)
  { const sp = new THREE.Shape(); sp.moveTo(0.06, 0); sp.quadraticCurveTo(0, 0.03, -0.13, 0.012); sp.lineTo(-0.13, -0.004); sp.quadraticCurveTo(-0.02, 0.0, 0.06, -0.02); sp.closePath();
    const sg = new THREE.ExtrudeGeometry(sp, { depth: 1.34, bevelEnabled: false, curveSegments: 6 }); sg.translate(0, 0, -0.67); const spm = new THREE.Mesh(sg, P); spm.position.set(-2.43, yTop(-2.43) - 0.005, 0); spm.name = 'spoiler'; car.add(spm); }
  // wheel-well liners
  for (const [x, s] of WHEELS) { const lg = new THREE.CylinderGeometry(RA - 0.01, RA - 0.01, 0.42, 24, 1, true, -Math.PI / 2 - 0.9, Math.PI + 1.8).rotateX(Math.PI / 2); const l = new THREE.Mesh(lg, well); l.position.set(x, MX.TR, s * 0.8); car.add(l); }
  // mirrors
  for (const s of [1, -1]) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), P); m.scale.set(1.0, 0.55, 1.0); m.position.set(1.12, 1.12, s * 1.035); car.add(m); const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 0.1), black); arm.position.set(1.16, 1.09, s * 0.95); car.add(arm); const mg = new THREE.Mesh(new THREE.CircleGeometry(0.075, 14), glass); mg.scale.set(1, 0.5, 1); mg.rotation.y = -Math.PI / 2; mg.position.set(1.07, 1.12, s * 1.035); car.add(mg); }
  // wheels
  car.userData.wheels = [];
  const rimM = new THREE.MeshStandardMaterial({ color: PAINTS[paint].wheel, metalness: 0.85, roughness: 0.28, envMapIntensity: 1.3 }), tireM = new THREE.MeshStandardMaterial({ color: 0x161617, roughness: 0.88 }), discM = new THREE.MeshStandardMaterial({ color: 0x2b2c2e, metalness: 0.6, roughness: 0.5 });
  for (const [x, s] of WHEELS) { const w = new THREE.Group(); w.position.set(x, MX.TR, s * 0.85); const spin = makeWheel(paint, hq, rimM, tireM, discM); if (s < 0) spin.rotation.y = Math.PI; const steerG = new THREE.Group(); steerG.add(spin); w.add(steerG); w.name = 'wheel'; car.add(w); car.userData.wheels.push({ g: w, spin, front: x > 0, side: s }); }
  // interior: white seats in 2-2-2, dash, yoke and a landscape centre screen showing the GPS
  const seatM = new THREE.MeshStandardMaterial({ color: 0xe9e7e2, roughness: 0.65 }), darkI = new THREE.MeshStandardMaterial({ color: 0x1d1d1f, roughness: 0.7 });
  const seat = new THREE.Group(); { const c = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.18, 4, 8).rotateZ(Math.PI / 2), seatM); c.scale.set(1, 0.4, 1.15); c.position.y = 0.06; seat.add(c); const bk = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.32, 4, 8), seatM); bk.scale.set(0.45, 1, 1.15); bk.position.set(-0.2, 0.36, 0); bk.rotation.z = 0.16; seat.add(bk); const hr = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.24), seatM); hr.position.set(-0.27, 0.7, 0); seat.add(hr); }
  for (const [x, zs] of [[0.38, [0.42, -0.42]], [-0.55, [0.42, -0.42]], [-1.48, [0.38, -0.38]]]) for (const z of zs) { const s = seat.clone(); s.position.set(x, 0.6, z); car.add(s); }
  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 1.78), darkI); dash.position.set(0.72, 1.02, 0); car.add(dash);
  const scr = document.createElement('canvas'); scr.width = 512; scr.height = 320; const st = new THREE.CanvasTexture(scr); st.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.25), new THREE.MeshBasicMaterial({ map: st, toneMapped: false })); screen.position.set(0.5, 1.2, 0); screen.rotation.set(0, -Math.PI / 2, 0); screen.rotateX(-0.22); screen.name = 'centreScreen'; car.add(screen);
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.265, 0.415), darkI); bezel.position.set(0.515, 1.2, 0); bezel.rotation.z = 0.22; car.add(bezel);
  car.userData.screen = { canvas: scr, tex: st };
  const yoke = new THREE.Group(); const ym = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 8, 20, Math.PI), darkI); ym.rotation.z = Math.PI; yoke.add(ym); const ybar = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 0.05), darkI); yoke.add(ybar); yoke.position.set(0.48, 1.12, -0.42); yoke.rotation.y = Math.PI / 2; yoke.rotateX(-0.3); car.add(yoke); car.userData.yoke = yoke;
  // contact shadow so the car sits on the road even without shadow maps
  blobTex = blobTex || blobTexture(); const blob = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 0.75 })); blob.position.y = 0.03; blob.renderOrder = 1; blob.name = 'contactShadow'; car.add(blob);
  car.traverse(o => { if (o.isMesh && o !== blob) { o.castShadow = o.material !== glass; o.receiveShadow = true; } });
  return car;
}
export function animModelX(car, dt, st) {
  const k = Math.min(1, dt * 1.8);
  for (const d of car.userData.doors) { d.open += ((st.doors ? 1 : 0) - d.open) * k; const e = d.open * d.open * (3 - 2 * d.open); d.g.rotation.x = -d.side * e * 1.45; d.low.rotation.x = d.side * Math.max(0, e - 0.15) * 1.2; }
  for (const d of car.userData.frontDoors || []) { d.open += ((st.doors ? 1 : 0) - d.open) * k; d.g.rotation.y = d.side * d.open * 0.95; }
  const f = car.userData.frunk; f.open += ((st.frunk ? 1 : 0) - f.open) * Math.min(1, dt * 2.5); f.g.rotation.z = f.open * 0.95;
  for (const w of car.userData.wheels) { w.spin.rotation.z -= w.side * (st.speed || 0) * dt / MX.TR; if (w.front) w.g.rotation.y = (st.steer || 0) * 0.5; }
  car.userData.hl.emissiveIntensity = st.lights ? 4 : 0.6; car.userData.tl.emissiveIntensity = st.brake ? 4 : st.lights ? 1.4 : 0.35;
  if (car.userData.yoke) car.userData.yoke.rotation.x = -0.3 - (st.steer || 0) * 1.2;
}
