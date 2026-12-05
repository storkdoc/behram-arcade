/* ==========================================================================
   SILVERBALL LEGENDS - physics.js
   Pure-JS pinball physics (no DOM), shared by the game and the Node tests.
   Units are metres and seconds on the playfield plane: x across, y up the
   table (0 = drain end). The ball rolls on a tilted plane, so gravity is a
   constant pull toward -y (G). Ramps and wire habitrails are 1-D tracks
   with real 3-D slope: a weak shot stalls on a ramp and rolls back out.

   Stability:
   - fixed 1/1200 s step, ball speed capped so the ball never moves more
     than ~1/3 of its radius per step: every wall, post and flipper is
     detected before the ball could cross it (no tunnelling)
   - rotating flippers transfer contact-point velocity w x r to the ball
   - a stuck-ball watchdog runs a "ball search" and an out-of-bounds rescue
   ========================================================================== */
export const R = 0.0135;               // ball radius (1 1/16" ball)
export const STEP = 1 / 1200;
const VMAX = 4.6;                      // m/s cap (~0.29 R per step)

const hyp = Math.hypot;
function closestOnSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
  let t = L2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / L2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return [ax + dx * t, ay + dy * t, t];
}
function segCross(p0x, p0y, p1x, p1y, ax, ay, bx, by) { // does p0->p1 cross a->b ? returns side sign of p0
  const d1 = (bx - ax) * (p0y - ay) - (by - ay) * (p0x - ax);
  const d2 = (bx - ax) * (p1y - ay) - (by - ay) * (p1x - ax);
  if ((d1 > 0) === (d2 > 0) || d1 === 0 && d2 === 0) return 0;
  const e1 = (p1x - p0x) * (ay - p0y) - (p1y - p0y) * (ax - p0x);
  const e2 = (p1x - p0x) * (by - p0y) - (p1y - p0y) * (bx - p0x);
  if ((e1 > 0) === (e2 > 0)) return 0;
  return d1 > 0 ? 1 : -1;
}

export class Rail {
  constructor(o) {
    Object.assign(this, o); // id, pts:[[x,y,z]..], apex (index), kind 'ramp'|'wire', exit {x,y,vx,vy}, mouth? {ax,ay,bx,by,nx,ny}
    const P = this.pts; this.cum = [0]; this.tan = [];
    for (let i = 1; i < P.length; i++) {
      const dx = P[i][0] - P[i - 1][0], dy = P[i][1] - P[i - 1][1], dz = P[i][2] - P[i - 1][2], L = Math.hypot(dx, dy, dz) || 1e-6;
      this.cum.push(this.cum[i - 1] + L); this.tan.push([dx / L, dy / L, dz / L]);
    }
    this.len = this.cum[this.cum.length - 1];
    this.sApex = this.cum[Math.min(this.apex == null ? P.length - 1 : this.apex, P.length - 1)];
  }
  at(s) { // position + tangent at arc length s
    const c = this.cum; let i = 1; while (i < c.length - 1 && c[i] < s) i++;
    const P = this.pts, a = P[i - 1], t = this.tan[i - 1], u = Math.max(0, Math.min(1, (s - c[i - 1]) / (c[i] - c[i - 1] || 1)));
    return { x: a[0] + (P[i][0] - a[0]) * u, y: a[1] + (P[i][1] - a[1]) * u, z: a[2] + (P[i][2] - a[2]) * u, t };
  }
}

export class Flipper {
  constructor(o) {
    // side 'L' or 'R'; px,py pivot; len; r1 (base) r2 (tip); rest/up angles in degrees relative to horizontal (pointing to the table centre)
    Object.assign(this, { len: 0.072, r1: 0.0115, r2: 0.0062, restDeg: -30, upDeg: 25, wMax: 38, acc: 2600, wRet: 22, accRet: 1100, strength: 1 }, o);
    const s = this.side === 'L' ? 1 : -1; this.sgn = s;
    const toA = d => s > 0 ? d * Math.PI / 180 : Math.PI - d * Math.PI / 180;
    this.aRest = toA(this.restDeg); this.aUp = toA(this.upDeg); this.a = this.aRest; this.w = 0; this.on = false; this.dead = false; this.slow = 1;
  }
  get up() { return Math.abs(this.a - this.aUp) < 0.02; }
  get lift() { return (this.a - this.aRest) / (this.aUp - this.aRest); } // 0 rest .. 1 up
  update(h) {
    const s = this.sgn, wantUp = this.on && !this.dead;
    const target = wantUp ? this.aUp : this.aRest;
    const dir = wantUp ? s : -s; // +ccw for left going up
    const wm = (wantUp ? this.wMax * this.strength : this.wRet) * this.slow, ac = (wantUp ? this.acc : this.accRet) * this.slow;
    this.w += dir * ac * h; if (Math.abs(this.w) > wm) this.w = Math.sign(this.w) * wm;
    if (Math.sign(this.w) !== dir && Math.abs(this.w) > 0) this.w += dir * ac * h * 2; // reverse quickly
    let na = this.a + this.w * h;
    const past = dir > 0 ? na >= target : na <= target;
    if (past) { na = target; this.w = 0; }
    this.a = na;
  }
  tip() { return [this.px + Math.cos(this.a) * this.len, this.py + Math.sin(this.a) * this.len]; }
}

export class World {
  constructor(t) {
    this.t = t; this.G = t.G || 1.25; this.slope = (t.slopeDeg || 6.5) * Math.PI / 180; this.Gn = this.G / Math.tan(this.slope);
    this.segs = t.segs; this.circs = t.circs; this.lines = t.lines || []; this.saucers = t.saucers || [];
    this.flippers = t.flippers.map(f => new Flipper(f));
    this.rails = {}; for (const r of t.rails || []) this.rails[r.id] = new Rail(r);
    this.mouths = (t.rails || []).filter(r => r.mouth).map(r => ({ rail: r.id, ...r.mouth }));
    this.magnets = t.magnets || [];
    this.spinners = (t.lines || []).filter(l => l.spinner).map(l => (l.spin = 0, l.ang = 0, l));
    this.balls = []; this.events = []; this.time = 0; this.nid = 1; this.diverts = {};
    this.plunger = { x: t.plunger.x, y: t.plunger.y, pull: 0, pulling: false, auto: [] };
    this.drainY = t.drainY || 0.022; this.W = t.W; this.H = t.H;
    this.buildGrid();
  }
  buildGrid() {
    const C = this.cell = 0.05, nx = this.gx = Math.ceil(this.W / C) + 2, ny = this.gy = Math.ceil(this.H / C) + 2; this.grid = Array.from({ length: nx * ny }, () => []);
    const m = R + 0.02;
    const put = (o, x0, y0, x1, y1) => { for (let i = Math.max(0, Math.floor((x0 - m) / C) + 1); i <= Math.min(nx - 1, Math.floor((x1 + m) / C) + 1); i++) for (let j = Math.max(0, Math.floor((y0 - m) / C) + 1); j <= Math.min(ny - 1, Math.floor((y1 + m) / C) + 1); j++) this.grid[j * nx + i].push(o); };
    for (const s of this.segs) { s.t = 's'; put(s, Math.min(s.ax, s.bx), Math.min(s.ay, s.by), Math.max(s.ax, s.bx), Math.max(s.ay, s.by)); const L = hyp(s.bx - s.ax, s.by - s.ay) || 1; s.nx = -(s.by - s.ay) / L; s.ny = (s.bx - s.ax) / L; }
    for (const c of this.circs) { c.t = 'c'; put(c, c.x - c.r, c.y - c.r, c.x + c.r, c.y + c.r); }
  }
  near(x, y) { const i = Math.floor(x / this.cell) + 1, j = Math.floor(y / this.cell) + 1; if (i < 0 || j < 0 || i >= this.gx || j >= this.gy) return []; return this.grid[j * this.gx + i]; }
  emit(type, id, b, extra) { this.events.push(Object.assign({ type, id, ball: b && b.id, at: this.time }, extra)); }

  /* ---------- balls ---------- */
  addBall(x, y, vx = 0, vy = 0) { const b = { id: this.nid++, x, y, vx, vy, z: 0, rail: null, s: 0, v: 0, held: null, still: 0, search: 0, last: {}, plunge: false, glow: 0 }; this.balls.push(b); return b; }
  serve() { // put a new ball on the plunger
    const b = this.addBall(this.plunger.x, this.plunger.y); b.plunge = true; b.inLane = true; return b;
  }
  ballInLane() { return this.balls.find(b => !b.rail && !b.held && b.inLane && b.y < this.plunger.y + 0.03 && Math.abs(b.x - this.plunger.x) < 0.02); }
  autoLaunch(delay = 0.6, speed) { this.plunger.auto.push({ t: this.time + delay, speed: speed || this.t.autoSpeed || 2.25 }); }
  launch(b, speed) { b.vy = speed; b.vx = 0; b.inLane = true; b.plunge = true; b.launchedAt = this.time; this.emit('launch', 'plunger', b, { speed }); }
  hold(b, x, y, dur, eject, id) { b.held = { x, y, until: this.time + dur, ex: eject[0], ey: eject[1], id }; b.x = x; b.y = y; b.vx = b.vy = 0; b.rail = null; b.z = 0; }
  release(b, dur = 0) { if (b.held) b.held.until = this.time + dur; }
  kick(b, vx, vy) { b.vx = vx; b.vy = vy; }
  nudge(dx, dy) { for (const b of this.balls) if (!b.held && !b.rail) { b.vx += dx; b.vy += dy; } }
  railBall(b, id, s = 0, v = 1) { const r = this.rails[id]; b.rail = r; b.s = s; b.v = v; const p = r.at(s); b.x = p.x; b.y = p.y; b.z = p.z; b.held = null; }

  /* ---------- simulation ---------- */
  advance(dt, queue) { // variable frame dt -> fixed steps; queue = [{o: seconds into this frame, fn}] applies inputs at sub-frame accuracy
    dt = Math.min(dt, 0.1); this.acc = (this.acc || 0) + dt;
    let n = 0, el = 0; const q = queue && queue.length ? queue.sort((a, b) => a.o - b.o) : null;
    while (this.acc >= STEP) { this.acc -= STEP; el += STEP; while (q && q.length && q[0].o <= el) q.shift().fn(); this.step(STEP); n++; }
    if (q) while (q.length) q.shift().fn();
    return n;
  }
  step(h) {
    this.time += h;
    for (const f of this.flippers) f.update(h);
    for (const s of this.spinners) { if (Math.abs(s.spin) > 0.01) { const before = Math.floor(s.ang / Math.PI); s.ang += s.spin * h; s.spin *= Math.pow(0.35, h); if (Math.abs(s.spin) < 2.5) s.spin *= Math.pow(0.02, h); const after = Math.floor(s.ang / Math.PI); if (after !== before) this.emit('spin', s.id, null); } else s.spin = 0; }
    // auto plunger
    for (let i = this.plunger.auto.length - 1; i >= 0; i--) { const a = this.plunger.auto[i]; if (this.time >= a.t) { const b = this.ballInLane(); if (b) { this.launch(b, a.speed); this.plunger.auto.splice(i, 1); } else if (this.time > a.t + 3) this.plunger.auto.splice(i, 1); } }
    for (const b of this.balls) {
      if (b.held) { if (this.time >= b.held.until) { const hd = b.held; b.held = null; b.vx = hd.ex; b.vy = hd.ey; b.still = 0; b.skip = hd.id; this.emit('eject', hd.id, b); } continue; }
      if (b.rail) { this.stepRail(b, h); continue; }
      this.stepBall(b, h);
    }
    this.ballBall();
    // drains + rescue
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      if (b.rail || b.held) continue;
      if (b.y < this.drainY) { this.balls.splice(i, 1); this.emit('drain', 'drain', b, { x: b.x }); continue; }
      if (!(b.x > -0.02 && b.x < this.W + 0.02 && b.y < this.H + 0.03) || !isFinite(b.x + b.y + b.vx + b.vy)) { this.emit('rescue', 'oob', b, { x: b.x, y: b.y }); b.x = this.plunger.x; b.y = this.plunger.y; b.vx = b.vy = 0; b.inLane = true; this.autoLaunch(0.5); }
    }
  }
  stepRail(b, h) {
    if (b.railHold) { if (this.time < b.railHold) { b.v = 0; return; } b.railHold = 0; b.v = 0.7; }
    const r = b.rail, p0 = r.at(b.s), t = p0.t;
    const fr = r.kind === 'wire' ? 0.06 : 0.035;
    let a = -(t[1] * this.G + t[2] * this.Gn) - fr * Math.sign(b.v) - 0.04 * b.v * Math.abs(b.v);
    b.v += a * h; b.s += b.v * h;
    if (!b.made && b.s >= r.sApex - 1e-4) { b.made = true; this.emit('ramp', r.id, b); }
    if (b.s <= 0) { // rolled back out of the ramp entrance
      const m = this.mouths.find(m => m.rail === r.id); b.rail = null; b.z = 0;
      const cx = (m.ax + m.bx) / 2, cy = (m.ay + m.by) / 2; b.x = cx - m.nx * (R + 0.004); b.y = cy - m.ny * (R + 0.004);
      const sp = Math.max(0.15, Math.abs(b.v)); b.vx = -m.nx * sp; b.vy = -m.ny * sp; this.emit('rampfail', r.id, b); b.made = false; return;
    }
    if (b.s >= r.len) {
      const alt = this.diverts[r.id]; b.rail = null; b.z = 0; b.made = false;
      const ex = alt || r.exit; b.x = ex.x; b.y = ex.y;
      if (ex.hold) { this.hold(b, ex.x, ex.y, ex.hold, [ex.vx, ex.vy], ex.id || r.id + ':end'); this.emit('lock', ex.id || r.id, b); }
      else if (ex.rail) { this.railBall(b, ex.rail, 0, Math.max(0.5, b.v)); }
      else { b.vx = ex.vx; b.vy = ex.vy; this.emit('railend', r.id, b); }
      return;
    }
    const p = r.at(b.s); b.x = p.x; b.y = p.y; b.z = p.z; b.rvx = (p.x - p0.x) / h; b.rvy = (p.y - p0.y) / h;
  }
  stepBall(b, h) {
    const px = b.x, py = b.y;
    b.vy -= this.G * h;
    for (const m of this.magnets) if (m.on) { const dx = m.x - b.x, dy = m.y - b.y, d = hyp(dx, dy); if (d < m.r && d > 1e-4) { const f = m.k * (1 - d / m.r); b.vx += dx / d * f * h; b.vy += dy / d * f * h; if (m.damp) { b.vx *= 1 - m.damp * h; b.vy *= 1 - m.damp * h; } } }
    const sp0 = hyp(b.vx, b.vy); if (sp0 > 1e-6) { const dec = 0.018 * h + 0.012 * sp0 * sp0 * h; const k = Math.max(0, sp0 - dec) / sp0; b.vx *= k; b.vy *= k; }
    const sp = hyp(b.vx, b.vy); if (sp > VMAX) { b.vx *= VMAX / sp; b.vy *= VMAX / sp; }
    b.x += b.vx * h; b.y += b.vy * h;
    // walls / posts / bumpers
    const list = this.near(b.x, b.y), T = this.time;
    for (let k = 0; k < list.length; k++) {
      const o = list[k]; if (o.on === false) continue;
      if (o.t === 's') {
        const q = closestOnSeg(b.x, b.y, o.ax, o.ay, o.bx, o.by); let dx = b.x - q[0], dy = b.y - q[1]; const d = hyp(dx, dy);
        if (d >= R || d < 1e-9) continue;
        const nx = dx / d, ny = dy / d;
        if (o.one) { if ((b.x - q[0]) * o.one[0] + (b.y - q[1]) * o.one[1] <= 0) continue; if (b.vx * o.one[0] + b.vy * o.one[1] >= 0) continue; }
        b.x += nx * (R - d); b.y += ny * (R - d);
        const vn = b.vx * nx + b.vy * ny; if (vn >= 0) continue;
        this.bounce(b, nx, ny, vn, o.e == null ? 0.45 : o.e, o.mu == null ? 0.08 : o.mu);
        this.contact(b, o, nx, ny, -vn, T);
      } else {
        const dx = b.x - o.x, dy = b.y - o.y, d = hyp(dx, dy), rr = o.r + R;
        if (d >= rr || d < 1e-9) continue;
        const nx = dx / d, ny = dy / d; b.x = o.x + nx * rr; b.y = o.y + ny * rr;
        const vn = b.vx * nx + b.vy * ny;
        if (o.kind === 'bumper') { if (!(o.last > T - 0.05)) { o.last = T; o.flash = 1; const vt = b.vx * -ny + b.vy * nx; const out = Math.max(o.kick || 1.55, -vn * 0.6); b.vx = nx * out - ny * vt * 0.7; b.vy = ny * out + nx * vt * 0.7; this.emit('bumper', o.id, b); } else if (vn < 0) this.bounce(b, nx, ny, vn, 0.5, 0.05); continue; }
        if (vn >= 0) continue;
        this.bounce(b, nx, ny, vn, o.e == null ? 0.7 : o.e, 0.06);
        if (o.id && -vn > 0.15 && !(o.last > T - 0.08)) { o.last = T; this.emit('post', o.id, b, { v: -vn }); }
      }
    }
    // flippers
    for (const f of this.flippers) this.flipperHit(b, f);
    // line sensors (rollovers, gates, spinners, orbits)
    for (const l of this.lines) {
      const s = segCross(px, py, b.x, b.y, l.ax, l.ay, l.bx, l.by); if (!s) continue;
      if (l.dir && s !== l.dir) continue;
      if (l.spinner) { l.spin += Math.sign((b.x - px) * -(l.by - l.ay) + (b.y - py) * (l.bx - l.ax) || 1) * Math.min(60, 9 + hyp(b.vx, b.vy) * 22); b.vx *= 0.94; b.vy *= 0.94; }
      if (l.lane) b.inLane = false;
      this.emit('line', l.id, b, { dir: s, vx: b.vx, vy: b.vy });
    }
    // ramp mouths
    for (const m of this.mouths) {
      const s = segCross(px, py, b.x, b.y, m.ax, m.ay, m.bx, m.by); if (!s) continue;
      const vin = b.vx * m.nx + b.vy * m.ny; if (vin <= 0) continue;
      const r = this.rails[m.rail]; const tz = r.tan[0]; b.made = false; this.railBall(b, m.rail, 0.0005, vin * 0.96 + Math.abs(b.vx * -m.ny + b.vy * m.nx) * 0.25); this.emit('rampenter', m.rail, b);
      return;
    }
    // saucers / scoops
    for (const s of this.saucers) {
      const dx = s.x - b.x, dy = s.y - b.y, d = hyp(dx, dy);
      if (b.skip === s.id) { if (d > s.r + R * 1.6) b.skip = null; continue; }
      if (d < s.r) {
        if (s.scoop || hyp(b.vx, b.vy) < (s.capV || 1.1)) { this.hold(b, s.x, s.y, s.hold || 1.0, s.eject, s.id); this.emit('saucer', s.id, b); return; }
        b.vx += dx / (d || 1) * 3.0 * h; b.vy += dy / (d || 1) * 3.0 * h; // dip in the saucer cup
      }
    }
    if (b.inLane && b.y > (this.t.laneTop || 0.75)) b.inLane = false;
    // watchdog
    if (hyp(b.vx, b.vy) < 0.035 && !b.inLane && !this.flippers.some(f => f.on && hyp(b.x - f.px, b.y - f.py) < f.len + 0.03)) {
      b.still += h;
      if (b.still > 2.6) { b.still = 0; b.search++; this.emit('ballsearch', 'search', b); const a = Math.random() * Math.PI; b.vx += Math.cos(a) * 0.35; b.vy += Math.abs(Math.sin(a)) * 0.45 + 0.1; if (b.search > 4) { b.x = this.plunger.x; b.y = this.plunger.y; b.vx = b.vy = 0; b.inLane = true; b.search = 0; this.autoLaunch(0.4); this.emit('rescue', 'stuck', b); } }
    } else if (hyp(b.vx, b.vy) > 0.2) { b.still = 0; if (b.y < 0.5) b.search = 0; }
  }
  bounce(b, nx, ny, vn, e, mu) {
    const an = -vn; let ee = an < 0.06 ? 0 : e * (an > 1.2 ? 1 - Math.min(0.35, (an - 1.2) * 0.12) : 1);
    b.vx -= (1 + ee) * vn * nx; b.vy -= (1 + ee) * vn * ny;
    if (mu && an > 0.08) { const vt = b.vx * -ny + b.vy * nx, red = Math.min(Math.abs(vt), mu * (1 + ee) * an) * Math.sign(vt); b.vx -= -ny * red; b.vy -= nx * red; }
  }
  contact(b, o, nx, ny, an, T) {
    if (o.kind === 'sling') { if (an > 0.18 && !(o.last > T - 0.12)) { o.last = T; o.flash = 1; const k = o.kick || 1.2; const vn = b.vx * o.nx + b.vy * o.ny; b.vx += o.nx * (k - Math.min(vn, 0) * 0.2); b.vy += o.ny * (k - Math.min(vn, 0) * 0.2); this.emit('sling', o.id, b); } else if (o.id) this.emit('rubber', o.id, b); }
    else if (o.kind === 'drop') { if (an > 0.1) { o.on = false; o.downAt = T; this.emit('drop', o.id, b, { v: an }); } }
    else if (o.kind === 'target') { if (an > 0.1 && !(o.last > T - 0.15)) { o.last = T; o.flash = 1; o.wob = 1; this.emit('target', o.id, b, { v: an }); } }
    else if (o.id && an > 0.25 && !(o.last > T - 0.1)) { o.last = T; this.emit(o.kind || 'wall', o.id, b, { v: an }); }
  }
  flipperHit(b, f) {
    const [tx, ty] = f.tip(); const q = closestOnSeg(b.x, b.y, f.px, f.py, tx, ty), rr = f.r1 + (f.r2 - f.r1) * q[2];
    const dx = b.x - q[0], dy = b.y - q[1], d = hyp(dx, dy); if (d >= R + rr || d < 1e-9) return;
    const nx = dx / d, ny = dy / d; b.x = q[0] + nx * (R + rr); b.y = q[1] + ny * (R + rr);
    const cx = q[0] + nx * rr - f.px, cy = q[1] + ny * rr - f.py; const vcx = -f.w * cy, vcy = f.w * cx; // contact velocity
    if (f.w === 0 && d < R + rr + 0.001) { const k = 1 - 7 * STEP, vt = b.vx * -ny + b.vy * nx; b.vx -= -ny * vt * (1 - k); b.vy -= nx * vt * (1 - k); } // rubber rolling resistance on a resting/held flipper
    const rvx = b.vx - vcx, rvy = b.vy - vcy, vn = rvx * nx + rvy * ny; if (vn >= 0) return;
    const an = -vn; let e = an < 0.35 ? 0.04 : Math.min(0.62, 0.08 + 0.26 * an); // flipper rubber is dead at low speed, lively when struck hard
    let jx = -(1 + e) * vn * nx, jy = -(1 + e) * vn * ny;
    if (an > 0.08) { const vt = rvx * -ny + rvy * nx, red = Math.min(Math.abs(vt), (f.w === 0 ? 0.55 : 0.12) * (1 + e) * an) * Math.sign(vt); jx -= -ny * red; jy -= nx * red; }
    b.vx += jx; b.vy += jy;
    if (an > 0.35) this.emit('flipperhit', f.side, b, { v: an });
  }
  ballBall() {
    const B = this.balls;
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
      const a = B[i], c = B[j]; if (a.held || c.held || a.rail || c.rail) continue;
      const dx = c.x - a.x, dy = c.y - a.y, d = hyp(dx, dy); if (d >= 2 * R || d < 1e-9) continue;
      const nx = dx / d, ny = dy / d, pen = 2 * R - d; a.x -= nx * pen / 2; a.y -= ny * pen / 2; c.x += nx * pen / 2; c.y += ny * pen / 2;
      const vn = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny; if (vn >= 0) continue;
      const j2 = -(1 + 0.9) * vn / 2; a.vx -= j2 * nx; a.vy -= j2 * ny; c.vx += j2 * nx; c.vy += j2 * ny;
      if (-vn > 0.3) this.emit('clack', 'ball', a, { v: -vn });
    }
  }
  takeEvents() { const e = this.events; this.events = []; return e; }
}
