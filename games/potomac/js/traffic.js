/* POTOMAC QUEST: traffic.js  AI traffic on the real road graph: keeps right, follows one-ways,
   obeys signal phases at real OSM traffic-signal intersections and stop signs, keeps distance,
   and a rival driver who follows a GPS route. Rendered as one instanced mesh per body type. */
import * as THREE from '../vendor/three/three.module.min.js';
import { W, roadWidth, ground } from './data.js';
import { trafficGeos, TRAFFIC_COLORS } from './models.js';
import { vertexAxis } from './render.js';
import { rng } from './util.js';
const allowed = (e, d) => { const o = W.ways[W.eW[e]][5]; return o === 0 || (o === 1 && d === 0) || (o === -1 && d === 1); };
export function signalState(v, axis, t) { // 0 green, 1 yellow, 2 red for the given approach axis (0 main, 1 cross)
  const cyc = 38, off = (v * 7.31) % cyc; const p = (t + off) % cyc; const main = p < 17 ? 0 : p < 20 ? 1 : 2; if (axis === 0) return main; const q = (p + 19) % cyc; return q < 17 ? 0 : q < 20 ? 1 : 2; }
export class Traffic {
  constructor(scene, n) { this.scene = scene; this.n = n; this.cars = []; this.t = 0; const geos = trafficGeos(); this.meshes = geos.map(g => { const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.3 }), n); m.count = 0; m.castShadow = true; m.frustumCulled = false; scene.add(m); return m; }); this.r = rng(99); this.M = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.axisCache = new Map(); }
  axis(v) { let a = this.axisCache.get(v); if (a === undefined) { a = vertexAxis(v); this.axisCache.set(v, a); } return a; }
  setCount(n) { this.n = Math.min(n, this.meshes[0].instanceMatrix.count); }
  spawn(px, pz) {
    // pick a random drivable edge 120-450 m away
    for (let tries = 0; tries < 30; tries++) {
      const a = this.r() * Math.PI * 2, d = 140 + this.r() * 320; const x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d;
      const l = W.seg.get(Math.floor(x / 50) * 100000 + Math.floor(z / 50)); if (!l || !l.length) continue; const k = Math.floor(this.r() * l.length / 2) * 2; const e = l[k]; const w = W.ways[W.eW[e]]; if (w[2] >= 7 || w[6] & 34) continue;
      let dir = this.r() < 0.5 ? 0 : 1; if (!allowed(e, dir)) dir = 1 - dir; if (!allowed(e, dir)) continue;
      const kind = this.r() < 0.5 ? 0 : this.r() < 0.75 ? 1 : this.r() < 0.93 ? 2 : (w[2] <= 3 ? 3 : 0);
      const c = new THREE.Color(TRAFFIC_COLORS[Math.floor(this.r() * TRAFFIC_COLORS.length)]);
      const car = { e, dir, s: this.r() * W.eLen[e], v: 0, kind, color: c, x: 0, z: 0, y: 0, yaw: 0, len: kind === 3 ? 12 : kind === 2 ? 5.4 : 4.7, wait: 0 }; this.place(car); return car;
    } return null;
  }
  place(c) { const P = W.P, e = c.e, L = W.eLen[e]; let s = c.dir ? L - c.s : c.s; let i = W.eO[e]; for (; i < W.eO[e + 1] - 2; i++) { const sl = Math.hypot(P[i * 3 + 3] - P[i * 3], P[i * 3 + 4] - P[i * 3 + 1]); if (s <= sl) break; s -= sl; }
    const x1 = P[i * 3], z1 = P[i * 3 + 1], x2 = P[i * 3 + 3], z2 = P[i * 3 + 4], sl = Math.hypot(x2 - x1, z2 - z1) || 1, t = Math.min(1, s / sl); let dx = (x2 - x1) / sl, dz = (z2 - z1) / sl; if (c.dir) { dx = -dx; dz = -dz; }
    const w = W.ways[W.eW[e]]; const hw = roadWidth(w) / 2; const lane = w[5] !== 0 ? (w[3] > 1 ? hw * 0.35 : 0) : hw * 0.5; // keep right
    c.x = x1 + (x2 - x1) * t - dz * lane; c.z = z1 + (z2 - z1) * t + dx * lane; c.yaw = Math.atan2(dz, dx); c.y = P[i * 3 + 2] + (P[i * 3 + 5] - P[i * 3 + 2]) * t + 0.1; c.lim = w[4] * 0.44704; }
  update(dt, px, pz, player) {
    this.t += dt; const want = this.n;
    this.cars = this.cars.filter(c => Math.hypot(c.x - px, c.z - pz) < 650); while (this.cars.length < want) { const c = this.spawn(px, pz); if (!c) break; this.cars.push(c); }
    for (const c of this.cars) {
      if (c.bumped > 0) { c.bumped -= dt; c.v *= 0.9; continue; }
      const L = W.eLen[c.e]; const toEnd = L - c.s; const endV = c.dir ? W.eA[c.e] : W.eB[c.e];
      let target = c.lim * (0.85 + (c.e % 7) * 0.03);
      // signals & stops at the end vertex
      if (toEnd < 40) { if (W.vf[endV] & 1) { const hd = c.yaw; const ax = Math.abs(Math.cos(hd - this.axis(endV))) > 0.7 ? 0 : 1; const st = signalState(endV, ax, this.t); if (st === 2 || (st === 1 && toEnd > 12)) target = Math.min(target, Math.max(0, (toEnd - 6) * 0.6)); } else if (W.vf[endV] & 2) { if (c.wait < 1.2) { target = Math.min(target, Math.max(0, (toEnd - 4) * 0.5)); if (toEnd < 6 && c.v < 0.5) c.wait += dt; } } }
      // keep distance from cars ahead (incl. player)
      const fx = Math.cos(c.yaw), fz = Math.sin(c.yaw); const ahead = (o) => { const dx = o.x - c.x, dz = o.z - c.z; const f = dx * fx + dz * fz, l = Math.abs(-dx * fz + dz * fx); return f > 0 && f < 30 && l < 2.6 ? f : 1e9; };
      let near = player ? ahead(player) : 1e9; for (const o of this.cars) if (o !== c) near = Math.min(near, ahead(o)); if (near < 30) target = Math.min(target, Math.max(0, (near - 7) * 0.7));
      c.v += Math.max(-7, Math.min(2.5, (target - c.v) * 1.5)) * dt; if (c.v < 0) c.v = 0;
      c.s += c.v * dt;
      if (c.s >= L) { // choose next edge
        const v = endV, opts = []; for (let k = W.adjO[v]; k < W.adjO[v + 1]; k++) { const h = W.adj[k], e2 = h >> 1, d2 = h & 1; if (e2 === c.e) continue; if (!allowed(e2, d2)) continue; const w2 = W.ways[W.eW[e2]]; if (w2[2] >= 7 || w2[6] & 34) continue; opts.push([e2, d2, w2[2]]); }
        if (!opts.length) { c.dir = 1 - c.dir; c.s = 0; if (!allowed(c.e, c.dir)) c.dead = true; }
        else { opts.sort((a, b) => a[2] - b[2]); const o = this.r() < 0.55 ? opts[0] : opts[Math.floor(this.r() * opts.length)]; c.s -= L; c.e = o[0]; c.dir = o[1]; c.wait = 0; }
      }
      this.place(c);
    }
    this.cars = this.cars.filter(c => !c.dead);
    // draw
    const cnt = [0, 0, 0, 0];
    for (const c of this.cars) { const m = this.meshes[c.kind]; const i = cnt[c.kind]++; this.e.set(0, -c.yaw, 0); this.q.setFromEuler(this.e); this.M.compose(new THREE.Vector3(c.x, c.y, c.z), this.q, new THREE.Vector3(1, 1, 1)); m.setMatrixAt(i, this.M); m.setColorAt(i, c.color); }
    this.meshes.forEach((m, k) => { m.count = cnt[k]; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
  }
}
// rival who drives a precomputed GPS route (used in races)
export class Rival {
  constructor(scene, color = '#d8262e') { const g = trafficGeos()[0]; this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.5, color })); this.mesh.castShadow = true; scene.add(this.mesh); this.s = 0; this.v = 0; this.done = false; }
  setRoute(r) { this.r = r; this.s = 0; this.v = 0; this.i = 0; this.done = false; }
  update(dt, skill = 1, player) {
    const r = this.r; if (!r || this.done) return; while (this.i < r.cum.length - 2 && r.cum[this.i + 1] < this.s) this.i++;
    // look ahead for curvature to choose speed
    let k = this.i; const a0 = Math.atan2(r.pts[Math.min(k + 1, r.pts.length - 1)][1] - r.pts[k][1], r.pts[Math.min(k + 1, r.pts.length - 1)][0] - r.pts[k][0]); let turn = 0; for (let j = k + 1; j < Math.min(r.pts.length - 1, k + 8) && r.cum[j] - this.s < 70; j++) { const a = Math.atan2(r.pts[j + 1][1] - r.pts[j][1], r.pts[j + 1][0] - r.pts[j][0]); let d = Math.abs(a - a0); if (d > Math.PI) d = 2 * Math.PI - d; turn = Math.max(turn, d); }
    const seg = r.segs.find(sg => sg.i0 > this.i) ; const lim = 30 * skill; const target = Math.min(lim, 9 + (1 - Math.min(1, turn / 1.4)) * 30) * skill;
    // rubber band a little toward the player
    let rb = 1; if (player) { const d = player.s - this.s; rb = d > 150 ? 1.12 : d < -250 ? 0.9 : 1; }
    this.v += Math.max(-8, Math.min(5, (target * rb - this.v) * 1.2)) * dt; this.s += this.v * dt; if (this.s >= r.len) { this.s = r.len; this.done = true; }
    const i = this.i, p = r.pts[i], q = r.pts[Math.min(i + 1, r.pts.length - 1)], L = (r.cum[i + 1] - r.cum[i]) || 1, t = Math.min(1, (this.s - r.cum[i]) / L);
    const x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t, yaw = Math.atan2(q[1] - p[1], q[0] - p[0]); const off = 1.8; this.x = x - Math.sin(yaw) * off; this.z = z + Math.cos(yaw) * off; this.yaw = yaw; this.y = ground(this.x, this.z, p[2] + 0.2);
    this.mesh.position.set(this.x, this.y, this.z); this.mesh.rotation.set(0, -yaw, 0);
  }
  remove(scene) { scene.remove(this.mesh); }
}
