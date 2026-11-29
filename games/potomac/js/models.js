/* POTOMAC QUEST: models.js  Tesla Model X (light grey + dark grey) with opening falcon-wing doors,
   frunk, panoramic windshield and a live centre screen; generic original traffic cars; people; boat. */
import * as THREE from '../vendor/three/three.module.min.js';

export const PAINTS = { light: { name: 'Light Grey', hex: '#b7bbbf' }, dark: { name: 'Dark Grey', hex: '#46494e' } };
// side profile of the Model X (x forward, metres). y0 bottom, yb beltline, yr roof, hw half-width
const PROF = [
  [2.53, 0.34, 0.60, 0.60, 0.80], [2.45, 0.24, 0.72, 0.72, 0.92], [2.25, 0.2, 0.84, 0.84, 0.98], [1.9, 0.2, 0.92, 0.92, 1.0], [1.5, 0.2, 0.98, 0.98, 1.0],
  [1.3, 0.2, 1.0, 1.04, 1.0], [1.0, 0.2, 1.02, 1.3, 1.0], [0.6, 0.2, 1.03, 1.52, 1.0], [0.15, 0.2, 1.04, 1.64, 1.0], [-0.4, 0.2, 1.05, 1.68, 1.0], [-1.15, 0.2, 1.06, 1.66, 0.99],
  [-1.7, 0.2, 1.07, 1.6, 0.98], [-2.1, 0.22, 1.07, 1.44, 0.96], [-2.33, 0.26, 1.06, 1.2, 0.93], [-2.45, 0.3, 1.02, 1.06, 0.9], [-2.53, 0.36, 0.92, 0.92, 0.84]];
function sect(x) { for (let i = 0; i < PROF.length - 1; i++) { const a = PROF[i], b = PROF[i + 1]; if (x <= a[0] && x >= b[0]) { const t = (a[0] - x) / (a[0] - b[0]); return a.map((v, k) => v + (b[k] - v) * t); } } return x > 0 ? PROF[0] : PROF[PROF.length - 1]; }
function loft(xs, ring, nA, cap = false) { // ring(sec, u) -> [y, z]
  const pos = [], idx = [], uv = [];
  xs.forEach((x, i) => { const s = sect(x); for (let k = 0; k <= nA; k++) { const [y, z] = ring(s, k / nA); pos.push(x, y, z); uv.push(k / nA, i / (xs.length - 1)); } });
  for (let i = 0; i < xs.length - 1; i++) for (let k = 0; k < nA; k++) { const a = i * (nA + 1) + k, b = a + nA + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  if (cap) for (const [si, flip] of [[0, false], [xs.length - 1, true]]) { const c0 = pos.length / 3; let cy = 0, cz = 0; for (let k = 0; k <= nA; k++) { cy += pos[(si * (nA + 1) + k) * 3 + 1]; cz += pos[(si * (nA + 1) + k) * 3 + 2]; } pos.push(xs[si], cy / (nA + 1), cz / (nA + 1)); uv.push(0.5, 0.5); for (let k = 0; k < nA; k++) { const a = si * (nA + 1) + k; flip ? idx.push(c0, a, a + 1) : idx.push(c0, a + 1, a); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const range = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
const sp = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p);
// body below the beltline: u 0..1 from right belt, under the car, to left belt
const bodyRing = (s, u) => { const th = Math.PI / 2 + u * Math.PI; const c = Math.cos(th), sn = Math.sin(th); return [s[2] + (s[1] - s[2]) * Math.pow(Math.abs(c), 0.45) * (c < 0 ? 1 : 1), s[4] * sp(sn, 0.28)]; };
// greenhouse: u 0..1 from right belt over the roof to left belt (tumblehome)
const glassRing = (a0, a1) => (s, u) => { const th = -Math.PI / 2 + (a0 + (a1 - a0) * u) * Math.PI; const c = Math.cos(th), sn = Math.sin(th); const hw = s[4] * (0.93 - 0.17 * Math.pow(c, 2)); return [s[2] + (s[3] - s[2]) * Math.pow(Math.max(c, 0), 0.42), hw * sp(sn, 0.55)]; };

export function makeModelX(paint = 'light', hq = true) {
  const car = new THREE.Group(); car.userData.kind = 'modelx';
  const P = hq ? new THREE.MeshPhysicalMaterial({ color: PAINTS[paint].hex, metalness: 0.45, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide }) : new THREE.MeshStandardMaterial({ color: PAINTS[paint].hex, metalness: 0.55, roughness: 0.35, side: THREE.DoubleSide });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0c1116, metalness: 0.6, roughness: 0.05, transparent: true, opacity: 0.97, clearcoat: hq ? 1 : 0, side: THREE.DoubleSide });
  const black = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.55 }), trim = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.35, metalness: 0.5 });
  const xsB = range(2.53, -2.53, 30);
  const body = new THREE.Mesh(loft(xsB, bodyRing, 22, true), P); car.add(body);
  // greenhouse split so the falcon-wing doors can lift: front glass, roof spine, rear glass
  const DOOR = [0.12, -1.15];
  car.add(new THREE.Mesh(loft(range(1.32, DOOR[0], 10), glassRing(0, 1), 22), glass));
  car.add(new THREE.Mesh(loft(range(DOOR[1], -2.45, 10), glassRing(0, 1), 22, true), glass));
  { const tail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 1.7), P); const sc = sect(-2.47); tail.position.set(-2.47, (sc[1] + sc[3]) / 2 + 0.05, 0); car.add(tail); }
  car.add(new THREE.Mesh(loft(range(DOOR[0], DOOR[1], 6), glassRing(0.43, 0.57), 4), glass));
  // B-pillar & window trim
  for (const s of [1, -1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.6, 0.04), trim); const sc = sect(DOOR[0]); m.position.set(DOOR[0], sc[2] + 0.28, s * sc[4] * 0.86); m.rotation.x = s * 0.25; car.add(m); }
  // falcon-wing doors (hinge at the roof spine)
  car.userData.doors = [];
  for (const side of [1, -1]) {
    const hinge = new THREE.Group(); const sc = sect(-0.5); hinge.position.set(0, sc[3] - 0.01, side * 0.16); car.add(hinge);
    const a0 = side > 0 ? 0.57 : 0, a1 = side > 0 ? 1.0 : 0.43;
    const up = loft(range(DOOR[0], DOOR[1], 6), glassRing(a0, a1), 8); up.translate(0, -(sc[3] - 0.01), -side * 0.16); const gm = new THREE.Mesh(up, glass); hinge.add(gm);
    const lowRing = (s, u) => { const th = side > 0 ? Math.PI / 2 + u * 0.45 : Math.PI * 1.5 - 0.45 + u * 0.45; const c = Math.cos(th), sn = Math.sin(th); return [s[2] + (s[1] - s[2]) * Math.pow(Math.abs(c), 0.45), s[4] * 1.004 * sp(sn, 0.28)]; };
    const lp = loft(range(DOOR[0] - 0.02, DOOR[1] + 0.02, 6), lowRing, 5); lp.translate(0, -(sc[3] - 0.01), -side * 0.16); hinge.add(new THREE.Mesh(lp, P));
    car.userData.doors.push({ g: hinge, side, open: 0 });
  }
  // frunk lid
  const fr = new THREE.Group(); const fs = sect(1.35); fr.position.set(1.33, fs[2] + 0.012, 0); car.add(fr);
  const lid = loft(range(1.33, 2.4, 8), (s, u) => { const th = Math.PI / 2 + (0.25 + u * 0.5) * Math.PI * 0 + (u - 0.5) * 0.9; const z = s[4] * 0.86 * (u * 2 - 1); return [s[2] + 0.012 - Math.pow(Math.abs(u * 2 - 1), 3) * 0.05, z]; }, 10); lid.translate(-1.33, -(fs[2] + 0.012), 0); fr.add(new THREE.Mesh(lid, P)); car.userData.frunk = { g: fr, open: 0 };
  // lights
  const hl = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdde8ff, emissiveIntensity: 0.4, roughness: 0.1 }); car.userData.hl = hl;
  const tl = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1010, emissiveIntensity: 0.5, roughness: 0.2 }); car.userData.tl = tl;
  for (const s of [1, -1]) { const h = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.42), hl); h.position.set(2.42, 0.68, s * 0.62); h.rotation.y = s * 0.35; car.add(h); const t = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.52), tl); t.position.set(-2.43, 0.94, s * 0.55); t.rotation.y = -s * 0.4; car.add(t); }
  // bumpers, sills, arches, mirrors, handles, charge port
  const lower = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.14, 1.9), black); lower.position.set(0, 0.26, 0); car.add(lower);
  for (const s of [1, -1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.22), P); m.position.set(1.05, 1.05, s * 1.06); car.add(m); const mg = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 0.19), glass); mg.position.set(0.95, 1.05, s * 1.06); car.add(mg); }
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 1.1), black); grille.position.set(2.5, 0.42, 0); car.add(grille);
  // wheels: 22-inch turbine-style rims
  car.userData.wheels = [];
  const tire = new THREE.TorusGeometry(0.3, 0.1, 10, 28).rotateY(Math.PI / 2), rim = new THREE.CylinderGeometry(0.29, 0.29, 0.06, 20).rotateZ(Math.PI / 2);
  const rimM = new THREE.MeshStandardMaterial({ color: 0x8d9298, metalness: 0.8, roughness: 0.3 }), tireM = new THREE.MeshStandardMaterial({ color: 0x111112, roughness: 0.9 });
  for (const [x, z] of [[1.48, 0.86], [1.48, -0.86], [-1.48, 0.86], [-1.48, -0.86]]) {
    const w = new THREE.Group(); w.position.set(x, 0.4, z); const sp2 = new THREE.Group(); w.add(sp2);
    const t = new THREE.Mesh(tire, tireM); t.rotation.y = Math.PI / 2; sp2.add(t); const r = new THREE.Mesh(rim, rimM); r.rotation.y = Math.PI / 2; r.position.z = Math.sign(z) * 0.06; sp2.add(r);
    for (let k = 0; k < 10; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.25, 0.02), trim); b.position.set(0, 0, Math.sign(z) * 0.1); b.rotation.z = k / 10 * Math.PI * 2; b.rotation.y = 0.3; const pv = new THREE.Group(); pv.rotation.x = k / 10 * Math.PI * 2; b.position.set(0, 0.14, Math.sign(z) * 0.1); b.rotation.set(0.35, 0, 0); pv.add(b); sp2.add(pv); }
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.05, 6, 20, Math.PI), black); arch.position.set(x, 0.42, z * 1.13); car.add(arch);
    car.add(w); car.userData.wheels.push({ g: w, spin: sp2, front: x > 0 });
  }
  // interior: seats (3 rows), dash, yoke, 17-inch centre screen showing the GPS
  const seatM = new THREE.MeshStandardMaterial({ color: 0xe8e6e0, roughness: 0.7 });
  for (const [x, zs] of [[0.35, [0.42, -0.42]], [-0.55, [0.45, -0.45]], [-1.45, [0.38, -0.38]]]) for (const z of zs) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.5), seatM); s.position.set(x, 0.62, z); car.add(s); const b = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, 0.48), seatM); b.position.set(x - 0.24, 0.95, z); b.rotation.z = 0.15; car.add(b); }
  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.14, 1.75), new THREE.MeshStandardMaterial({ color: 0x2a2826, roughness: 0.6 })); dash.position.set(1.05, 0.92, 0); car.add(dash);
  const scr = document.createElement('canvas'); scr.width = 512; scr.height = 320; const st = new THREE.CanvasTexture(scr); st.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.26), new THREE.MeshBasicMaterial({ map: st, toneMapped: false })); screen.position.set(0.86, 1.1, 0); screen.rotation.set(0, -Math.PI / 2, 0); screen.rotateX(-0.25); car.add(screen);
  car.userData.screen = { canvas: scr, tex: st };
  const yoke = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 6, 16, Math.PI), black); yoke.position.set(0.85, 1.02, -0.42); yoke.rotation.set(0, Math.PI / 2, Math.PI); car.add(yoke); car.userData.yoke = yoke;
  car.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  // headlight beams (only the player's active car uses a spot light)
  return car;
}
export function animModelX(car, dt, st) {
  for (const d of car.userData.doors) { d.open += ((st.doors ? 1 : 0) - d.open) * Math.min(1, dt * 2.2); d.g.rotation.x = -d.side * d.open * 1.25; }
  const f = car.userData.frunk; f.open += ((st.frunk ? 1 : 0) - f.open) * Math.min(1, dt * 2.5); f.g.rotation.z = f.open * 0.9;
  for (const w of car.userData.wheels) { w.spin.rotation.z -= (st.speed || 0) * dt / 0.4; if (w.front) w.g.rotation.y = (st.steer || 0) * 0.5; }
  car.userData.hl.emissiveIntensity = st.lights ? 3 : 0.4; car.userData.tl.emissiveIntensity = st.brake ? 3 : st.lights ? 1.2 : 0.4;
  if (car.userData.yoke) car.userData.yoke.rotation.x = -(st.steer || 0) * 1.2;
}
// generic original traffic vehicles (merged, vertex coloured, tinted per instance)
export function trafficGeos() {
  const mk = (parts) => { const pos = [], col = [], idx = []; for (const [g, c] of parts) { const k = pos.length / 3; const p = g.attributes.position.array; for (let i = 0; i < p.length; i++) pos.push(p[i]); const cc = new THREE.Color(c); for (let i = 0; i < p.length / 3; i++) col.push(cc.r, cc.g, cc.b); if (g.index) for (const i of g.index.array) idx.push(k + i); else for (let i = 0; i < p.length / 3; i++) idx.push(k + i); } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); o.setIndex(idx); o.computeVertexNormals(); return o; };
  const B = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), Wh = (x, z) => new THREE.CylinderGeometry(0.33, 0.33, 0.25, 10).rotateX(Math.PI / 2).translate(x, 0.33, z);
  const rounded = (L, Wd, H, y, r) => { const s = new THREE.Shape(); const l = L / 2, h = H; s.moveTo(-l, 0); s.lineTo(l - r, 0); s.quadraticCurveTo(l, 0, l, r); s.lineTo(l, h - r); s.quadraticCurveTo(l, h, l - r, h); s.lineTo(-l + r, h); s.quadraticCurveTo(-l, h, -l, h - r); s.lineTo(-l, 0); const g = new THREE.ExtrudeGeometry(s, { depth: Wd, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 2, curveSegments: 4 }); g.translate(0, y, -Wd / 2); return g; };
  const wheels = [Wh(1.35, 0.82), Wh(1.35, -0.82), Wh(-1.35, 0.82), Wh(-1.35, -0.82)].map(g => [g, '#121212']);
  const sedan = mk([[rounded(4.6, 1.75, 0.62, 0.32, 0.25), '#ffffff'], [rounded(2.4, 1.55, 0.55, 0.92, 0.35).translate(-0.25, 0, 0), '#1a1f25'], [B(0.05, 0.12, 1.3, 2.32, 0.7, 0), '#ffffee'], [B(0.05, 0.12, 1.4, -2.32, 0.75, 0), '#aa1010'], ...wheels]);
  const suv = mk([[rounded(4.8, 1.9, 0.85, 0.35, 0.25), '#ffffff'], [rounded(3.1, 1.75, 0.65, 1.15, 0.2).translate(-0.4, 0, 0), '#1a1f25'], [B(0.05, 0.14, 1.4, 2.42, 0.85, 0), '#ffffee'], [B(0.05, 0.14, 1.5, -2.42, 0.95, 0), '#aa1010'], ...wheels]);
  const van = mk([[rounded(5.4, 2.0, 1.9, 0.35, 0.3), '#ffffff'], [B(0.6, 0.6, 1.8, 2.45, 1.6, 0), '#1a1f25'], [B(0.05, 0.14, 1.5, 2.72, 0.85, 0), '#ffffee'], ...[Wh(1.7, 0.86), Wh(1.7, -0.86), Wh(-1.7, 0.86), Wh(-1.7, -0.86)].map(g => [g, '#121212'])]);
  const bus = mk([[rounded(12, 2.5, 2.7, 0.4, 0.3), '#ffffff'], [B(11.2, 0.9, 2.56, 0, 2.2, 0), '#22303a'], ...[Wh(4.2, 1.1), Wh(4.2, -1.1), Wh(-3.8, 1.1), Wh(-3.8, -1.1)].map(g => [g, '#121212'])]);
  return [sedan, suv, van, bus];
}
export const TRAFFIC_COLORS = ['#f2f2f0', '#1c1d20', '#8d9196', '#5a6068', '#2a3b5c', '#7a1d1d', '#c9c3b5', '#3b4a3c', '#b8b2a4', '#20446e', '#e6e1d6', '#6e2430'];
export function makePerson(c = {}) {
  const g = new THREE.Group(); const skin = new THREE.MeshStandardMaterial({ color: c.skin || '#c99a78', roughness: 0.7 }), top = new THREE.MeshStandardMaterial({ color: c.top || '#2d5a88', roughness: 0.8 }), pants = new THREE.MeshStandardMaterial({ color: c.pants || '#2b2f38', roughness: 0.85 }), hair = new THREE.MeshStandardMaterial({ color: c.hair || '#3a2618', roughness: 0.9 }), shoe = new THREE.MeshStandardMaterial({ color: '#f0f0f0', roughness: 0.6 });
  const limb = (r, l, m) => { const p = new THREE.Group(); const mm = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 4, 8), m); mm.position.y = -l / 2 - r; p.add(mm); return p; };
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.42, 4, 10), top); torso.position.y = 1.22; torso.scale.set(1.05, 1, 0.75); g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), skin); head.position.y = 1.7; g.add(head); const hr = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), hair); hr.position.y = 1.72; hr.rotation.x = -0.25; g.add(hr);
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.12), new THREE.MeshStandardMaterial({ color: '#7a5532', roughness: 0.8 })); bag.position.set(0, 1.2, -0.2); g.add(bag);
  const L = [], A = [];
  for (const s of [1, -1]) { const l = limb(0.075, 0.68, pants); l.position.set(0.1 * s, 0.95, 0); g.add(l); const sh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.26), shoe); sh.position.set(0, -0.86, 0.05); l.add(sh); L.push(l); const a = limb(0.055, 0.5, top); a.position.set(0.27 * s, 1.47, 0); g.add(a); A.push(a); }
  g.userData = { L, A, ph: 0 }; g.traverse(o => { if (o.isMesh) o.castShadow = true; }); return g;
}
export function animPerson(p, speed, dt) { const u = p.userData; u.ph += dt * (2 + speed * 1.6); const a = Math.sin(u.ph) * Math.min(0.9, speed * 0.16); u.L[0].rotation.x = a; u.L[1].rotation.x = -a; u.A[0].rotation.x = -a * 0.8; u.A[1].rotation.x = a * 0.8; }
export function makeBoat() {
  const g = new THREE.Group(); const hull = new THREE.Shape(); hull.moveTo(-2.4, -0.9); hull.lineTo(1.6, -0.9); hull.quadraticCurveTo(2.9, -0.4, 3.1, 0); hull.quadraticCurveTo(2.9, 0.4, 1.6, 0.9); hull.lineTo(-2.4, 0.9); hull.lineTo(-2.4, -0.9);
  const geo = new THREE.ExtrudeGeometry(hull, { depth: 0.9, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2 }).rotateX(-Math.PI / 2).translate(0, -0.3, 0);
  g.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.35 })));
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.12, 1.86), new THREE.MeshStandardMaterial({ color: 0x1f4f7a })); stripe.position.set(0.2, 0.32, 0); g.add(stripe);
  const ws = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 1.4), new THREE.MeshPhysicalMaterial({ color: 0x223344, transparent: true, opacity: 0.6, roughness: 0.05 })); ws.position.set(0.6, 0.85, 0); ws.rotation.z = -0.4; g.add(ws);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.4, 1.5), new THREE.MeshStandardMaterial({ color: 0xd9cfb8 })); seat.position.set(-0.8, 0.7, 0); g.add(seat);
  const motor = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.45), new THREE.MeshStandardMaterial({ color: 0x1c1c1c })); motor.position.set(-2.6, 0.5, 0); g.add(motor);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; }); return g;
}
