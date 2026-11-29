/* POTOMAC QUEST: trees.js  instanced woodland trees built from alpha-tested foliage cards on real trunks and
   branches: oaks/maples/beeches in late-autumn colour, bare November trees, Virginia pines and understory.
   One procedurally painted atlas (leaf clusters, twig clusters, pine needles, bark) so every tree is one draw call per kind. */
import * as THREE from '../vendor/three/three.module.min.js';
import { rng } from './util.js';

// atlas layout (u ranges): leaves 0-0.5 (top half v .5-1), twigs 0.5-1 (top), needles 0-0.5 (bottom), bark 0.5-1 (bottom)
export function treeAtlas() {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); const r = rng(7);
  const blob = (ox, oy, sz, n, draw) => { for (let i = 0; i < n; i++) { const a = r() * Math.PI * 2, d = Math.pow(r(), 0.6) * sz * 0.46; const x = ox + sz / 2 + Math.cos(a) * d, y = oy + sz / 2 + Math.sin(a) * d * 0.9; draw(x, y, d / (sz * 0.46)); } };
  // leaf clusters: four irregular, lobed clusters (2x2 in the leaf quadrant) of many small leaves, lit from above
  for (let q = 0; q < 4; q++) { const qx = (q & 1) * 256, qy = (q >> 1) * 256; const lobes = []; for (let k = 0; k < 5 + (r() * 3 | 0); k++) { const a = r() * 6.28, d = k ? 40 + r() * 50 : 0; lobes.push([qx + 128 + Math.cos(a) * d, qy + 128 + Math.sin(a) * d * 0.85, 38 + r() * 34]); }
    for (let i = 0; i < 1500; i++) { const [lx, ly, lr] = lobes[r() * lobes.length | 0]; const a = r() * 6.28, d = Math.pow(r(), 0.55) * lr; const x = lx + Math.cos(a) * d, y = ly + Math.sin(a) * d; if (x < qx + 6 || y < qy + 6 || x > qx + 250 || y > qy + 250) continue;
      const lit = 1 - (y - qy) / 256; const l = 105 + (r() * 80 + lit * 70 + (d / lr) * 20) | 0; g.fillStyle = `rgb(${l},${l},${l})`; g.save(); g.translate(x, y); g.rotate(r() * 6.28); g.beginPath(); g.ellipse(0, 0, 4.5 + r() * 4, 2.2 + r() * 2, 0, 0, Math.PI * 2); g.fill(); g.restore(); } }
  // twigs: fractal branchlets on transparent
  g.strokeStyle = '#3a2d22'; g.lineCap = 'round';
  const twig = (x, y, a, l, w, d) => { if (d > 6 || l < 4) return; const x2 = x + Math.cos(a) * l, y2 = y + Math.sin(a) * l; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke(); twig(x2, y2, a - 0.35 - r() * 0.3, l * 0.72, w * 0.7, d + 1); twig(x2, y2, a + 0.3 + r() * 0.3, l * 0.7, w * 0.7, d + 1); };
  for (let i = 0; i < 6; i++) twig(768 + (r() - 0.5) * 80, 500, -Math.PI / 2 + (r() - 0.5) * 1.4, 110, 7, 0);
  // a few lingering brown leaves on the twigs
  for (let i = 0; i < 260; i++) { const x = 560 + r() * 420, y = 60 + r() * 400; if (Math.hypot(x - 768, y - 256) > 220) continue; const l = 120 + r() * 60 | 0; g.fillStyle = `rgba(${l},${l * 0.8 | 0},${l * 0.55 | 0},1)`; g.beginPath(); g.ellipse(x, y, 5, 3, r() * 6, 0, 7); g.fill(); }
  // pine needle sprays: a soft dark mass with drooping needle strokes over it
  for (let i = 0; i < 900; i++) { const x = 40 + r() * 432, t = (x - 256) / 216, y = 560 + Math.abs(t) * 120 + r() * (330 - Math.abs(t) * 150); const l = 90 + r() * 40 | 0; g.fillStyle = `rgb(${l},${l},${l})`; g.beginPath(); g.ellipse(x, y, 9, 6, 0, 0, 7); g.fill(); }
  for (let i = 0; i < 2600; i++) { const x = 30 + r() * 452, t = (x - 256) / 226; const y = 550 + Math.abs(t) * 120 + r() * (340 - Math.abs(t) * 150); const l = 140 + r() * 80 | 0; g.strokeStyle = `rgb(${l},${l},${l})`; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 8, y + 7 + r() * 9); g.stroke(); }
  // bark: opaque streaked grey-brown
  for (let y = 512; y < 1024; y += 2) for (let x = 512; x < 1024; x += 8) { const l = 70 + r() * 40 | 0; g.fillStyle = `rgb(${l + 10},${l},${l - 12})`; g.fillRect(x, y, 8, 2 + (r() * 4 | 0)); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}
const LEAF = [0, 0.5, 0.5, 1], LEAFQ = [[0, 0.75, 0.25, 1], [0.25, 0.75, 0.5, 1], [0, 0.5, 0.25, 0.75], [0.25, 0.5, 0.5, 0.75]], TWIG = [0.5, 0.5, 1, 1], NEED = [0, 0, 0.5, 0.5], BARK = [0.52, 0.02, 0.98, 0.48];
class GB { constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.i = []; }
  quad(cx, cy, cz, ax, ay, az, bx, by, bz, nrm, uvr, col) { const k = this.p.length / 3; const P = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; for (const [s, t] of P) { this.p.push(cx + ax * s + bx * t, cy + ay * s + by * t, cz + az * s + bz * t); this.n.push(...nrm); this.uv.push(uvr[0] + (s + 1) / 2 * (uvr[2] - uvr[0]), uvr[1] + (t + 1) / 2 * (uvr[3] - uvr[1])); this.c.push(...col); } this.i.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  cyl(x0, y0, z0, x1, y1, z1, r0, r1, seg, col) { const d = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0); const L = d.length(); d.normalize(); const a = Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0); const u = new THREE.Vector3().crossVectors(d, a).normalize(), v = new THREE.Vector3().crossVectors(d, u); const k = this.p.length / 3;
    for (let e = 0; e < 2; e++) for (let s = 0; s <= seg; s++) { const an = s / seg * Math.PI * 2, rr = e ? r1 : r0; const nx = u.x * Math.cos(an) + v.x * Math.sin(an), ny = u.y * Math.cos(an) + v.y * Math.sin(an), nz = u.z * Math.cos(an) + v.z * Math.sin(an); this.p.push((e ? x1 : x0) + nx * rr, (e ? y1 : y0) + ny * rr, (e ? z1 : z0) + nz * rr); this.n.push(nx, ny, nz); this.uv.push(BARK[0] + s / seg * (BARK[2] - BARK[0]), BARK[1] + e * Math.min(1, L / 8) * (BARK[3] - BARK[1])); this.c.push(...col); }
    for (let s = 0; s < seg; s++) { const a = k + s, b = k + seg + 1 + s; this.i.push(a, b, a + 1, a + 1, b, b + 1); } }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); g.computeBoundingSphere(); return g; } }
const W1 = [1, 1, 1], BK = [0.85, 0.8, 0.75];
// foliage cards scattered in a crown ellipsoid, normals bent outward from the crown centre for soft volumetric light
function crown(b, r, cx, cy, cz, rx, ry, n, sz, uvr, col) { for (let i = 0; i < n; i++) { const u = r() * 2 - 1, th = r() * Math.PI * 2, rad = Math.pow(r(), 0.35); const s = Math.sqrt(1 - u * u); const ox = Math.cos(th) * s * rad, oy = u * rad, oz = Math.sin(th) * s * rad;
    const x = cx + ox * rx, y = cy + oy * ry, z = cz + oz * rx; const nrm = new THREE.Vector3(ox, oy * 0.8 + 0.35, oz).normalize(); const t1 = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(); const a = new THREE.Vector3().crossVectors(t1, new THREE.Vector3(0, 1, 0)).normalize(); if (a.lengthSq() < 0.1) a.set(1, 0, 0); const bb = new THREE.Vector3().crossVectors(t1, a).normalize(); const k = sz * (0.75 + r() * 0.5);
    const sh = (0.62 + 0.28 * (oy + 1) / 2 + 0.16 * rad) * (0.9 + r() * 0.2); const uv = uvr === LEAF ? LEAFQ[r() * 4 | 0] : uvr;
    b.quad(x, y, z, a.x * k, a.y * k, a.z * k, bb.x * k, bb.y * k, bb.z * k, [nrm.x, nrm.y, nrm.z], uv, [col[0] * sh, col[1] * sh, col[2] * sh]); } }
function broadleaf(seed, cards, bare) { const r = rng(seed), b = new GB(); const h = 7 + r() * 2;
  b.cyl(0, -0.3, 0, (r() - 0.5) * 0.6, h, (r() - 0.5) * 0.6, 0.36, 0.2, 7, BK);
  const nb = bare ? 9 : 5; const tips = []; for (let i = 0; i < nb; i++) { const a = i / nb * 6.28 + r(), y0 = h * (0.55 + r() * 0.4), l = 3 + r() * 3, el = 0.5 + r() * 0.6; const x1 = Math.cos(a) * l * Math.cos(el), z1 = Math.sin(a) * l * Math.cos(el), y1 = y0 + Math.sin(el) * l; b.cyl(0, y0, 0, x1, y1, z1, 0.16, 0.06, 5, BK); tips.push([x1, y1, z1]); if (bare) for (let j = 0; j < 2; j++) { const a2 = a + (r() - 0.5) * 1.6, l2 = 1.5 + r() * 1.8; b.cyl(x1, y1, z1, x1 + Math.cos(a2) * l2, y1 + 0.8 + r() * 1.2, z1 + Math.sin(a2) * l2, 0.06, 0.025, 4, BK); } }
  if (bare) { for (const [x, y, z] of tips) crown(b, r, x, y + 0.6, z, 1.6, 1.4, Math.max(2, cards / 6 | 0), 1.5, TWIG, W1); crown(b, r, 0, h + 2.5, 0, 3.6, 2.8, cards / 3 | 0, 1.8, TWIG, W1); }
  else { const cs = cards > 30 ? 1.35 : 2.0; crown(b, r, 0, h + 2.4, 0, 4.4, 3.6, cards, cs, LEAF, W1); for (const [x, y, z] of tips) crown(b, r, x * 0.9, y + 0.4, z * 0.9, 1.9, 1.5, Math.max(2, cards / 7 | 0), cs * 0.85, LEAF, W1); }
  return b.geo(); }
function pine(seed, tiers) { const r = rng(seed), b = new GB(); const h = 15; b.cyl(0, -0.3, 0, 0, h, 0, 0.3, 0.08, 6, BK);
  for (let t = 0; t < tiers; t++) { const y = 3.5 + t * (h - 4) / tiers, rad = 3.6 * (1 - t / tiers) + 0.7; const n = 7; for (let k = 0; k < n; k++) { const a = k / n * 6.28 + t * 0.7 + r() * 0.4; const dx = Math.cos(a), dz = Math.sin(a); const cx = dx * rad * 0.55, cz = dz * rad * 0.55; b.quad(cx, y, cz, dx * rad * 0.55, -0.35, dz * rad * 0.55, -dz * 1.1, 0.25, dx * 1.1, [dx * 0.6, 0.75, dz * 0.6], NEED, [0.55, 0.75, 0.5]); b.quad(cx, y + 0.2, cz, dx * rad * 0.55, 0.25, dz * rad * 0.55, 0, 1.0, 0, [dx * 0.6, 0.6, dz * 0.6], NEED, [0.5, 0.7, 0.45]); } }
  return b.geo(); }
function shrub(seed, cards) { const r = rng(seed), b = new GB(); b.cyl(0, -0.2, 0, 0, 2.2, 0, 0.12, 0.06, 5, BK); crown(b, r, 0, 3.2, 0, 2.4, 1.9, cards, 1.3, LEAF, W1); return b.geo(); }
// kinds: 0 broadleaf (coloured), 1 pine, 2 understory/small, 3 bare November tree
export function makeTreeSet(season, far) { const c = far ? 16 : 70; return [broadleaf(11, c, false), pine(5, far ? 4 : 7), shrub(3, far ? 8 : 26), broadleaf(19, far ? 14 : 34, true)]; }
export function treeMaterial(u, atlas) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, map: atlas, alphaTest: 0.45, side: THREE.DoubleSide }); m.name = 'foliage';
  m.onBeforeCompile = sh => { sh.uniforms.uTime = u.uTime; sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n if (position.y > 2.0) { vec4 ip = instanceMatrix*vec4(0.0,0.0,0.0,1.0); float w = sin(uTime*1.3 + ip.x*0.1 + ip.z*0.07)*0.03 + sin(uTime*3.1 + position.x + ip.z)*0.012; transformed.x += w*position.y; transformed.z += w*0.6*position.y; }'); };
  const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: atlas, alphaTest: 0.45, side: THREE.DoubleSide });
  return { mat: m, depth: dm };
}
