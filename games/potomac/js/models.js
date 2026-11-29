/* POTOMAC QUEST: models.js  Tesla Model X (light grey + dark grey) with opening falcon-wing doors,
   frunk, panoramic windshield and a live centre screen; generic original traffic cars; people; boat. */
import * as THREE from '../vendor/three/three.module.min.js';

export { makeModelX, animModelX, PAINTS, MX, setCarEnv, setCarEnvLevel } from './modelx.js';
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
