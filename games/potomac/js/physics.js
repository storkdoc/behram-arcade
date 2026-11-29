/* POTOMAC QUEST: physics.js  heavy AWD electric SUV handling (instant torque, regen braking,
   weight transfer feel), walking/swimming, a small river boat, and collisions with real
   OSM building footprints and traffic. */
import { W, H, ground, waterAt, nearRoad } from './data.js';
import { clamp, wrapA } from './util.js';
export const Col = { grid: new Map(), C: 25 };
export function addFootprints(tileKey, list) { // list of [ [x,z]... ] world coords
  const ids = []; for (const poly of list) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of poly) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    for (let cx = Math.floor(x0 / Col.C); cx <= Math.floor(x1 / Col.C); cx++) for (let cz = Math.floor(z0 / Col.C); cz <= Math.floor(z1 / Col.C); cz++) { const k = cx * 100000 + cz; let l = Col.grid.get(k); if (!l) Col.grid.set(k, l = []); l.push(poly); ids.push([k, poly]); } }
  return ids;
}
export function dropFootprints(ids) { for (const [k, p] of ids) { const l = Col.grid.get(k); if (!l) continue; const i = l.indexOf(p); if (i >= 0) l.splice(i, 1); if (!l.length) Col.grid.delete(k); } }
function inPoly(x, z, p) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1] + 1e-12) + a[0]) c = !c; } return c; }
// push a circle out of building walls; returns {nx, nz, depth} or null
export function collide(x, z, r, y = null) {
  const l = Col.grid.get(Math.floor(x / Col.C) * 100000 + Math.floor(z / Col.C)); if (!l) return null; let best = null;
  for (const p of l) {
    if (y !== null && p.top !== undefined && (y > p.top + 0.5 || y < p.bot - 3)) continue;
    let md = 1e9, mx = 0, mz = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[j], b = p[i]; const dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz || 1e-9; let t = ((x - a[0]) * dx + (z - a[1]) * dz) / L; t = clamp(t, 0, 1); const qx = a[0] + dx * t, qz = a[1] + dz * t, d = Math.hypot(x - qx, z - qz); if (d < md) { md = d; mx = qx; mz = qz; } }
    const inside = inPoly(x, z, p); if (!inside && md >= r) continue;
    let nx = (x - mx) / (md || 1), nz = (z - mz) / (md || 1); let depth = r - md; if (inside) { nx = -nx; nz = -nz; depth = r + md; }
    if (!best || depth > best.depth) best = { nx, nz, depth };
  }
  return best;
}
export class Car {
  constructor(o = {}) { Object.assign(this, { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, vy: 0, yawRate: 0, steer: 0, pitch: 0, roll: 0, speed: 0, air: false, regen: true, gear: 'P', battery: 0.86, odo: 0, bumps: 0, lastSafe: null, kind: 'car', mass: 2500, power: 500000, top: 66, grip: 9, brakeA: 9.5, wheelbase: 2.97, len: 5.06 }, o); }
  get fwd() { return this.vx * Math.cos(this.yaw) + this.vz * Math.sin(this.yaw); }
  step(dt, inp, env) {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw); let vF = this.vx * c + this.vz * s, vL = -this.vx * s + this.vz * c;
    const thr = clamp(inp.throttle || 0, 0, 1), brk = clamp(inp.brake || 0, 0, 1), hb = !!inp.handbrake; const launch = !!inp.boost;
    // gear logic: brake at standstill engages reverse
    if (this.gear === 'P' && (thr > 0.05 || brk > 0.05)) this.gear = thr > 0.05 ? 'D' : 'R';
    if (Math.abs(vF) < 0.6 && brk > 0.3 && thr < 0.05 && this.gear === 'D' && this.stopT > 0.35) this.gear = 'R'; if (Math.abs(vF) < 0.6 && thr > 0.3 && this.gear === 'R') this.gear = 'D';
    this.stopT = Math.abs(vF) < 0.6 ? (this.stopT || 0) + dt : 0;
    let a = 0; const v = Math.abs(vF);
    const drive = this.gear === 'R' ? (brk > 0.05 ? -brk : 0) : thr; const pedalBrake = this.gear === 'R' ? thr : brk;
    if (this.battery <= 0.001) { /* flat battery: limp mode */ }
    const pmax = this.battery > 0.001 ? this.power * (launch ? 1.25 : 1) : 15000;
    if (drive !== 0) { const F = Math.min(this.mass * (launch ? 10.5 : 7.5), pmax / Math.max(v, 2)) * drive; a += F / this.mass; if (this.gear === 'R') a = Math.max(a, -4) ; }
    if (pedalBrake > 0) a -= Math.sign(vF || 1) * this.brakeA * pedalBrake * (this.gear === 'R' ? -1 : 1) * (this.gear === 'R' ? -1 : 1);
    if (drive === 0 && pedalBrake === 0) a -= Math.sign(vF) * (this.regen ? Math.min(2.2, v * 0.6) : 0.25);
    a -= Math.sign(vF) * (0.012 + 0.00042 * v * v); // rolling + aero
    a -= 9.81 * Math.sin(this.pitch) * 0.9; // hills
    if (v > this.top && Math.sign(a) === Math.sign(vF)) a = 0;
    let nvF = vF + a * dt; if (pedalBrake > 0 && Math.sign(nvF) !== Math.sign(vF) && Math.abs(vF) > 0) nvF = 0; if (drive === 0 && Math.abs(nvF) < 0.08) nvF = 0;
    this.braking = pedalBrake > 0.05 || (drive === 0 && this.regen && v > 1);
    // battery: ~ 330 mile pack, regen returns energy (game-scaled x6 so charging matters on long trips)
    const pw = a * vF * this.mass; this.battery = clamp(this.battery - (pw > 0 ? pw : pw * 0.65) * dt / (3.6e6 * 100 / 6) - v * dt * 2e-7, 0, 1);
    // steering
    const maxSteer = 0.6 / (1 + v / 14); this.steer += (clamp(inp.steer || 0, -1, 1) * maxSteer - this.steer) * Math.min(1, dt * 7);
    let grip = this.grip * (env.wet ? 0.7 : 1) * (this.air ? 0.02 : 1); if (hb) grip *= 0.22;
    const yawT = this.air ? this.yawRate : nvF * Math.tan(this.steer) / this.wheelbase * (hb ? 1.35 : 1);
    this.yawRate += (yawT - this.yawRate) * Math.min(1, dt * (this.air ? 0.5 : 9)); this.yaw = wrapA(this.yaw + this.yawRate * dt);
    vL *= Math.exp(-grip * dt); if (hb && v > 6) nvF *= Math.exp(-0.5 * dt);
    const c2 = Math.cos(this.yaw), s2 = Math.sin(this.yaw); this.vx = nvF * c2 - vL * s2; this.vz = nvF * s2 + vL * c2;
    this.slip = Math.abs(vL); this.speed = nvF;
    // integrate + collide
    let nx = this.x + this.vx * dt, nz = this.z + this.vz * dt; this.hit = 0;
    for (const off of [1.6, 0, -1.6]) { const px = nx + c2 * off, pz = nz + s2 * off; const h = collide(px, pz, 1.05, this.y); if (h) { nx += h.nx * h.depth; nz += h.nz * h.depth; const vn = this.vx * h.nx + this.vz * h.nz; if (vn < 0) { this.vx -= vn * h.nx * 1.35; this.vz -= vn * h.nz * 1.35; this.hit = Math.max(this.hit, -vn); } } }
    if (env.cars) for (const o of env.cars) { const dx = nx - o.x, dz = nz - o.z, d = Math.hypot(dx, dz); if (d < 2.6 && d > 0.01) { const k = (2.6 - d); nx += dx / d * k * 0.6; nz += dz / d * k * 0.6; const vn = (this.vx * dx + this.vz * dz) / d; if (vn < 0) { this.vx -= vn * dx / d * 1.2; this.vz -= vn * dz / d * 1.2; this.hit = Math.max(this.hit, -vn); o.bumped = 1.5; } } }
    if (this.hit > 2) { this.bumps++; this.vx *= 0.75; this.vz *= 0.75; }
    nx = clamp(nx, W.x0 + 20, W.x1 - 20); nz = clamp(nz, W.z0 + 20, W.z1 - 20);
    this.odo += Math.hypot(nx - this.x, nz - this.z); this.x = nx; this.z = nz;
    // ground follow: sample four wheels
    const L = this.wheelbase / 2, T = 0.86; const g = (ox, oz) => ground(this.x + c2 * ox - s2 * oz, this.z + s2 * ox + c2 * oz, this.y);
    const gf = (g(L, T) + g(L, -T)) / 2, gr = (g(-L, T) + g(-L, -T)) / 2, gl = (g(L, -T) + g(-L, -T)) / 2, grt = (g(L, T) + g(-L, T)) / 2; const gy = (gf + gr) / 2;
    const tp = Math.atan2(gf - gr, this.wheelbase), tr = Math.atan2(grt - gl, 1.72);
    if (this.air) { this.vy -= 9.81 * dt; this.y += this.vy * dt; if (this.y <= gy) { this.y = gy; this.air = false; this.land = Math.abs(this.vy); this.vy = 0; } }
    else { const prevY = this.y; if (gy < this.y - 0.45 && v > 12) { this.air = true; this.vy = (this.y - prevY) / dt; } else { this.vy = (gy - this.y) / Math.max(dt, 1e-3); this.y = gy; } }
    this.pitch += (tp - this.pitch) * Math.min(1, dt * 10); this.roll += (tr - this.roll + clamp(-vL * 0.01 - this.yawRate * nvF * 0.004, -0.06, 0.06)) * Math.min(1, dt * 8);
    // water: the SUV can't swim; tow it back to the last safe spot on a road
    const ws = waterAt(this.x, this.z); this.inWater = ws !== null && ws > gy + 0.6;
    if (!this.inWater && !this.air) { const nr = env.frame % 20 === 0 ? nearRoad(this.x, this.z, 8) : null; if (nr) this.lastSafe = { x: nr.x, z: nr.z, yaw: Math.atan2(nr.dz, nr.dx) + (Math.cos(Math.atan2(nr.dz, nr.dx) - this.yaw) < 0 ? Math.PI : 0) }; }
  }
  place(x, z, yaw) { this.x = x; this.z = z; this.yaw = yaw; this.vx = this.vz = this.vy = 0; this.yawRate = 0; this.y = ground(x, z, null); this.air = false; this.gear = 'P'; }
}
export class Walker {
  constructor() { Object.assign(this, { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, vy: 0, ground: true, swim: false, speed: 0 }); }
  step(dt, inp) {
    const run = inp.run, spd = this.swim ? 1.6 : run ? 5.2 : 2.0; const mx = inp.mx || 0, mz = inp.mz || 0, m = Math.min(1, Math.hypot(mx, mz));
    const tvx = mx * spd, tvz = mz * spd; const k = Math.min(1, dt * (this.ground ? 10 : 2)); this.vx += (tvx - this.vx) * k; this.vz += (tvz - this.vz) * k;
    if (m > 0.1) { const ty = Math.atan2(mz, mx); this.yaw += wrapA(ty - this.yaw) * Math.min(1, dt * 10); }
    let nx = this.x + this.vx * dt, nz = this.z + this.vz * dt; const h = collide(nx, nz, 0.35, this.y); if (h) { nx += h.nx * h.depth; nz += h.nz * h.depth; }
    this.x = clamp(nx, W.x0 + 10, W.x1 - 10); this.z = clamp(nz, W.z0 + 10, W.z1 - 10);
    const gy = ground(this.x, this.z, this.y); const ws = waterAt(this.x, this.z);
    this.swim = ws !== null && ws > gy + 1.1;
    if (this.swim) { this.y += ((ws - 1.25) - this.y) * Math.min(1, dt * 4); this.vy = 0; this.ground = true; }
    else { if (inp.jump && this.ground) { this.vy = 4.6; this.ground = false; } this.vy -= 9.81 * dt; this.y += this.vy * dt; if (this.y <= gy) { this.y = gy; this.vy = 0; this.ground = true; } else if (this.y - gy > 0.3) this.ground = false; }
    this.speed = Math.hypot(this.vx, this.vz);
  }
}
export class Boat {
  constructor() { Object.assign(this, { x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 0, speed: 0, kind: 'boat', pitch: 0, roll: 0 }); }
  step(dt, inp, env) {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw); let vF = this.vx * c + this.vz * s, vL = -this.vx * s + this.vz * c;
    vF += ((inp.throttle || 0) * 7.5 - (inp.brake || 0) * 4) * dt; vF *= Math.exp(-0.35 * dt); vF = clamp(vF, -4, 17); vL *= Math.exp(-2.2 * dt);
    this.yaw = wrapA(this.yaw + (inp.steer || 0) * dt * (0.35 + Math.min(1, Math.abs(vF) / 6)) * 0.9 * Math.sign(vF || 1));
    this.vx = vF * Math.cos(this.yaw) - vL * Math.sin(this.yaw); this.vz = vF * Math.sin(this.yaw) + vL * Math.cos(this.yaw);
    const nx = this.x + this.vx * dt, nz = this.z + this.vz * dt; const ws = waterAt(nx, nz);
    if (ws === null || ground(nx, nz, null) > ws - 0.35) { this.vx *= -0.3; this.vz *= -0.3; this.hit = 1; } else { this.x = nx; this.z = nz; this.hit = 0; }
    const w = waterAt(this.x, this.z); const t = env.t || 0; this.y = (w ?? this.y) + 0.12 + Math.sin(t * 1.7 + this.x * 0.3) * 0.08; this.pitch = Math.sin(t * 1.3) * 0.03 - vF * 0.006; this.roll = Math.sin(t * 1.1 + 1) * 0.04; this.speed = vF;
  }
}
