/* POTOMAC QUEST: landmarks.js  hand-modelled public landmarks along the river: Great Falls Tavern,
   Lock 20 and Lock 7 on the C&O Canal with mitre gates and a canal channel, the Olmsted Island
   boardwalk and overlook, the Smithsonian Castle and the Kennedy Center. Positions from OSM/NPS. */
import * as THREE from '../vendor/three/three.module.min.js';
import { H, waterAt } from './data.js';

const M = (c, r = 0.8, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const B = (w, h, d, x, y, z, mat) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); o.position.set(x, y + h / 2, z); return o; };
const hipRoof = (w, d, h, mat) => { const g = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4); g.scale(w, h, d); const o = new THREE.Mesh(g, mat); return o; };
function pyramid(w, h, mat) { const o = new THREE.Mesh(new THREE.ConeGeometry(w * Math.SQRT1_2, h, 4).rotateY(Math.PI / 4), mat); return o; }

export function addRiverLandmarks(group, waterMat, opts = {}) {
  const out = {};
  const place = (o, x, z, yaw = 0, dy = 0) => { o.position.set(x, H(x, z) + dy, z); o.rotation.y = yaw; o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); group.add(o); return o; };
  const white = M(0xeae6dc, 0.85), stone = M(0x9d9484, 0.95), roofG = M(0x4b4f55, 0.7), timber = M(0x3b2c20, 0.9), redSand = M(0x8e3f31, 0.9), redRoof = M(0x5d3a33, 0.8), bronze = M(0xb08d57, 0.4, 0.7), kcWhite = M(0xf3f0ea, 0.6), glassD = M(0x1e262c, 0.15, 0.3), deck = M(0x8a6e4e, 0.9), rail = M(0x5a4634, 0.8);
  // ---- Great Falls Tavern (1828-31): whitewashed lockhouse/hotel with a long porch and a rooftop lookout
  {
    const T = opts.tavern || { x: -3478, z: 1973 }; const o = new THREE.Group(); o.name = 'Great Falls Tavern';
    o.add(B(16, 9.5, 11, 0, 0, 0, white)); o.add(B(11, 6.5, 10, 13.5, 0, 0.5, white)); o.add(B(11, 6.5, 10, -13.5, 0, 0.5, white));
    const r1 = hipRoof(17, 12, 3.6, roofG); r1.position.set(0, 9.5 + 1.8, 0); o.add(r1); for (const s of [1, -1]) { const r = hipRoof(12, 11, 2.6, roofG); r.position.set(s * 13.5, 6.5 + 1.3, 0.5); o.add(r); }
    o.add(B(3.2, 2.6, 3.2, 0, 12.4, 0, white)); const cr = pyramid(3.8, 1.8, roofG); cr.position.set(0, 15.9, 0); o.add(cr);
    for (const s of [1, -1]) o.add(B(1, 2.4, 1, s * 5, 11, 2.5, M(0x7b4a38)));
    // porch facing the canal
    o.add(B(38, 0.4, 3.4, 0, 0.4, -7.2, M(0x6f6a62))); o.add(B(38, 0.3, 3.8, 0, 3.6, -7.2, roofG)); for (let i = 0; i < 12; i++) o.add(B(0.25, 3.2, 0.25, -18.5 + i * 3.36, 0.4, -8.7, white));
    // windows (dark green shutters), doors
    for (const [x, y, w] of [[-5, 1.5, 16], [-5, 5, 16], [5, 1.5, 16], [5, 5, 16], [0, 5, 16], [-15, 1.5, 11], [-12, 1.5, 11], [12, 1.5, 11], [15, 1.5, 11], [-15, 4, 11], [15, 4, 11], [-12, 4, 11], [12, 4, 11]]) { o.add(B(1.1, 1.7, 0.1, x, y, -5.56 - (Math.abs(x) > 9 ? -0.5 : 0), glassD)); for (const s of [1, -1]) o.add(B(0.45, 1.7, 0.08, x + s * 0.8, y, -5.6 - (Math.abs(x) > 9 ? -0.5 : 0), M(0x223a2c))); }
    o.add(B(1.4, 2.4, 0.1, 0, 0.4, -5.56, M(0x223a2c)));
    out.tavern = place(o, T.x + 14, T.z + 4, Math.PI / 2 - 0.1, -0.3);
  }
  // ---- C&O Canal locks: stone chamber walls, timber mitre gates with balance beams, water inside
  const lock = (x, z, yaw, name) => {
    const o = new THREE.Group(); o.name = name; const L = 30, w = 4.6;
    for (const s of [1, -1]) { o.add(B(L + 8, 3.4, 1.6, 0, -2.6, s * (w / 2 + 0.8), stone)); o.add(B(L + 8, 0.35, 1.9, 0, 0.8, s * (w / 2 + 0.95), M(0xb3ab9c))); }
    for (const e of [1, -1]) { for (const s of [1, -1]) { const gate = B(0.35, 3.0, w / 2 + 0.2, e * L / 2, -2.4, s * (w / 4) - s * 0.05, timber); gate.rotation.y = s * e * 0.18; o.add(gate); const beam = B(5.5, 0.32, 0.32, e * (L / 2 + 2.8), 0.9, s * (w / 2 + 0.9), timber); o.add(beam); } }
    const wg = new THREE.Mesh(new THREE.PlaneGeometry(L + 8, w).rotateX(-Math.PI / 2), waterMat); wg.position.y = -1.5; wg.renderOrder = 1; o.add(wg);
    // canal prism upstream and downstream
    for (const e of [1, -1]) { const ch = new THREE.Mesh(new THREE.PlaneGeometry(220, 15).rotateX(-Math.PI / 2), waterMat); ch.position.set(e * (L / 2 + 4 + 110), e > 0 ? -0.9 : -2.1, 0); ch.renderOrder = 1; o.add(ch); for (const s of [1, -1]) { const bank = B(220, 1.8, 3, e * (L / 2 + 4 + 110), -2.6, s * 9, M(0x5d5240, 1)); o.add(bank); } }
    return place(o, x, z, yaw, 0.2);
  };
  out.lock20 = lock(-3500, 1968, Math.PI / 2 - 0.2, 'Lock 20');
  out.lock7 = lock(5975, 5937, -Math.atan2(0.82, 0.57), 'Lock 7');
  // ---- Olmsted Island boardwalk and the Great Falls overlook
  {
    const pts = [[-3512, 2010], [-3560, 2085], [-3610, 2150], [-3680, 2215], [-3745, 2290], [-3809, 2361]]; const o = new THREE.Group(); o.name = 'Olmsted Island boardwalk';
    const y = (x, z) => { const w = waterAt(x, z); return Math.max(H(x, z), w === null ? -1e9 : w) + 1.6; };
    for (let i = 0; i < pts.length - 1; i++) { const [x1, z1] = pts[i], [x2, z2] = pts[i + 1]; const L = Math.hypot(x2 - x1, z2 - z1), n = Math.ceil(L / 6);
      for (let k = 0; k < n; k++) { const f = (k + 0.5) / n, x = x1 + (x2 - x1) * f, z = z1 + (z2 - z1) * f, yy = y(x, z); const seg = new THREE.Group(); seg.position.set(x, yy, z); seg.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
        seg.add(B(L / n + 0.05, 0.18, 2.4, 0, 0, 0, deck)); for (const s of [1, -1]) { seg.add(B(L / n, 0.1, 0.12, 0, 1.0, s * 1.2, rail)); seg.add(B(0.14, 1.1, 0.14, 0, 0, s * 1.2, rail)); } const gy = H(x, z); if (yy - gy > 0.4) seg.add(B(0.3, yy - gy + 1, 0.3, 0, -(yy - gy) - 1, 0, timber));
        seg.traverse(m => { if (m.isMesh) m.castShadow = true; }); o.add(seg); } }
    const [ox, oz] = pts[pts.length - 1]; const plat = new THREE.Group(); plat.position.set(ox, y(ox, oz), oz); plat.add(B(9, 0.2, 7, 0, 0, 0, deck)); for (const [a, b, w, d] of [[0, 3.5, 9, 0.12], [0, -3.5, 9, 0.12], [4.5, 0, 0.12, 7]]) plat.add(B(w, 0.1, d, a, 1.0, b, rail)); o.add(plat);
    group.add(o); out.boardwalk = o;
  }
  // ---- Smithsonian Institution Building ("the Castle", 1855): red Seneca sandstone, nine towers
  {
    const C = opts.castle || { x: 15700, z: 14420 }; const o = new THREE.Group(); o.name = 'Smithsonian Castle';
    o.add(B(60, 17, 26, 0, 0, 0, redSand)); for (const s of [1, -1]) { o.add(B(22, 12, 20, s * 41, 0, 0, redSand)); o.add(B(18, 14, 24, s * 59, 0, 0, redSand)); }
    const r = hipRoof(61, 27, 5, redRoof); r.position.set(0, 19.5, 0); o.add(r); for (const s of [1, -1]) { const r2 = hipRoof(23, 21, 3.5, redRoof); r2.position.set(s * 41, 13.75, 0); o.add(r2); const r3 = hipRoof(19, 25, 4, redRoof); r3.position.set(s * 59, 16, 0); o.add(r3); }
    const tower = (x, z, w, h, cap) => { o.add(B(w, h, w, x, 0, z, redSand)); const p = pyramid(w * 1.05, cap, redRoof); p.position.set(x, h + cap / 2, z); o.add(p); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; o.add(B(w * 0.22, 2.2, 0.15, x + Math.cos(a) * w * 0.501, h - 5, z + Math.sin(a) * w * 0.501, glassD)).rotation.y = a; } };
    tower(-8, -14, 9, 44, 10); tower(10, -14, 7, 33, 9); tower(-2, 14, 8, 38, 9); tower(24, 10, 6, 28, 6); tower(-26, -11, 5, 26, 6); tower(-70, 0, 6, 22, 6); tower(70, 6, 5, 24, 7);
    for (let i = 0; i < 18; i++) for (const [yy, zz] of [[3, -13.05], [9, -13.05], [3, 13.05], [9, 13.05]]) o.add(B(1.3, 3.2, 0.12, -27 + i * 3.2, yy, zz, glassD));
    out.castle = place(o, C.x, C.z, 0, -0.2);
  }
  // ---- John F. Kennedy Center for the Performing Arts (1971): white marble box, slender bronze columns, flat overhang
  {
    const K = opts.kc || { x: 13182, z: 13540 }; const o = new THREE.Group(); o.name = 'Kennedy Center';
    o.add(B(190, 4, 92, 0, 0, 0, M(0xd9d4ca, 0.8))); o.add(B(176, 26, 78, 0, 4, 0, kcWhite)); o.add(B(194, 2.2, 96, 0, 30, 0, kcWhite)); o.add(B(160, 4, 60, 0, 32.2, 0, kcWhite));
    const colG = new THREE.CylinderGeometry(0.55, 0.55, 26, 8); const n1 = 46, n2 = 22; const inst = new THREE.InstancedMesh(colG, bronze, 2 * n1 + 2 * n2); let k = 0; const m4 = new THREE.Matrix4();
    for (let i = 0; i < n1; i++) for (const s of [1, -1]) { m4.makeTranslation(-92 + i * 184 / (n1 - 1), 17, s * 46); inst.setMatrixAt(k++, m4); } for (let i = 0; i < n2; i++) for (const s of [1, -1]) { m4.makeTranslation(s * 94, 17, -44 + i * 88 / (n2 - 1)); inst.setMatrixAt(k++, m4); } o.add(inst);
    for (let i = 0; i < 9; i++) o.add(B(8, 22, 0.15, -64 + i * 16, 5, -39.05, glassD));
    out.kc = place(o, K.x, K.z, -Math.PI / 2 + 0.35, 0);
  }
  return out;
}
