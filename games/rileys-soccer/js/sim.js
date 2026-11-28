/* ==========================================================================
   RILEY'S SOCCER — sim.js   the match: pitch, ball physics (gravity, bounce,
   spin that curves the ball), possession and dribbling, passing, shooting,
   skill moves, tackles, keeper AI that reads the striker, team AI, items,
   restarts, golden goal and a penalty shootout. No rendering in here.
   Coordinates: x across (screen right = +x), z along the pitch. Riley's team
   (team 0) attacks the goal at z = -HL where Jaxon keeps goal.
   ========================================================================== */
export const P = { HW: 15, HL: 23, GW: 6.4, GH: 2.25, ND: 1.7, R: 0.16, BOX: 9, BOXW: 16, SPOT: 7 };
export const DIFF = {
  easy:   { name: 'Rookie',   def: 4.4, tackle: 0.22, gkReact: 0.32, gkReach: 1.0, gkDive: 5.6, read: 0.25, gkRush: 5.0, shotPow: 15, shotAcc: 1.3, keeperSave: 0.6, aiShoot: 0.25 },
  medium: { name: 'Pro',      def: 5.0, tackle: 0.36, gkReact: 0.27, gkReach: 1.05, gkDive: 6.4, read: 0.55, gkRush: 5.8, shotPow: 17, shotAcc: 1.0, keeperSave: 0.62, aiShoot: 0.4 },
  hard:   { name: 'Legend',   def: 5.6, tackle: 0.5,  gkReact: 0.19, gkReach: 1.15, gkDive: 7.2, read: 0.85, gkRush: 6.6, shotPow: 19, shotAcc: 0.75, keeperSave: 0.7, aiShoot: 0.55 },
};
export const ROSTER = [
  { kid: 'riley', team: 0, role: 'ST',  name: 'RILEY', f: 5,     x: 0 },
  { kid: 'ava',   team: 0, role: 'MID', name: 'AVA',   f: -3,    x: -7 },
  { kid: 'sofia', team: 0, role: 'DEF', name: 'SOFIA', f: -12,   x: 6 },
  { kid: 'maya',  team: 0, role: 'GK',  name: 'MAYA',  f: -22.4, x: 0 },
  { kid: 'jaxon', team: 1, role: 'GK',  name: 'JAXON', f: -22.4, x: 0 },
  { kid: 'leo',   team: 1, role: 'DEF', name: 'LEO',   f: -12,   x: -5 },
  { kid: 'theo',  team: 1, role: 'DEF', name: 'THEO',  f: -13,   x: 5 },
  { kid: 'nico',  team: 1, role: 'MID', name: 'NICO',  f: -2,    x: 2 },
];
export const ITEMS = {
  rocket:  { name: 'ROCKET SHOT', color: '#ff7a1f', desc: 'Your next shot is a missile' },
  banana:  { name: 'BANANA KICK', color: '#ffe23a', desc: 'Your next shot bends around Jaxon' },
  speed:   { name: 'SPEED BURST', color: '#3cf0ff', desc: 'Six seconds of top speed, tackles bounce off' },
  bicycle: { name: 'BICYCLE KICK', color: '#c77dff', desc: 'Flick it up and finish overhead' },
};
const G = 9.8, clamp = (v, a, b) => v < a ? a : v > b ? b : v, hyp = Math.hypot;
const adirOf = t => t === 0 ? -1 : 1;               // attack direction along z
const ownGoalZ = t => -adirOf(t) * P.HL;
const atkGoalZ = t => adirOf(t) * P.HL;

export class Match {
  constructor(o = {}) {
    this.diffKey = o.diff || 'medium'; this.D = DIFF[this.diffKey];
    this.duration = o.duration || 150; this.t = this.duration; this.extra = false; this.rnd = o.rnd || Math.random;
    this.score = [0, 0]; this.events = []; this.items = []; this.itemT = 6; this.held = null; this.armed = null; this.speedT = 0; this.star = 0;
    this.stats = { shots: 0, onTarget: 0, goals: 0, saves: 0, skills: 0, tackles: 0, passes: 0, jSaves: 0 };
    this.players = ROSTER.map((r, i) => ({ ...r, i, adir: adirOf(r.team), x: 0, z: 0, vx: 0, vz: 0, face: 0, v: 0, phase: 0, stun: 0, act: null, y: 0, kcd: 0, hold: 0, dt: 0, mark: -1, react: -1, pre: 0, celebrate: null }));
    this.human = this.players[0]; this.jaxon = this.players[4]; this.maya = this.players[3];
    this.ball = { x: 0, y: P.R, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, owner: -1, last: -1, shot: null, inNet: false };
    this.input = { mx: 0, mz: 0, sprint: false, shoot: false, pass: false, skill: false, item: false };
    this.prevIn = {}; this.charge = 0; this.charging = false; this.lastSkillT = -9; this.clock = 0; this.callT = -9; this.auto = false;
    this.phase = 'kickoff'; this.phaseT = 0; this.pens = null; this.ended = false;
    this.kickoff(0);
  }
  ev(type, o = {}) { this.events.push(Object.assign({ type }, o)); }
  form(p, pushF = 0) { // formation spot for a player, slid with the ball
    const b = this.ball, ad = p.adir; let f = p.f, x = p.x;
    if (p.role !== 'GK') { const bf = b.z * ad; f = f + pushF + bf * 0.42; x = x * 0.85 + b.x * 0.35; }
    return { x: clamp(x, -P.HW + 1, P.HW - 1), z: clamp(ad * f, -P.HL + 0.6, P.HL - 0.6) };
  }
  kickoff(team) {
    this.phase = 'kickoff'; this.phaseT = 1.2; const b = this.ball;
    Object.assign(b, { x: 0, y: P.R, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, owner: -1, shot: null, inNet: false });
    for (const p of this.players) {
      const s = this.form(p); p.x = s.x; p.z = s.z * 0.9; if (p.role !== 'GK') p.z = clamp(p.z, p.adir < 0 ? 1.2 : -P.HL, p.adir < 0 ? P.HL : -1.2);
      p.vx = p.vz = 0; p.face = p.adir < 0 ? Math.PI : 0; p.stun = 0; p.act = null; p.celebrate = null; p.react = -1; p.hold = 0; p.y = 0;
    }
    const taker = team === 0 ? this.human : this.players[7];
    taker.x = 0; taker.z = -taker.adir * 0.5; b.x = 0; b.z = 0; b.owner = taker.i; b.last = taker.i;
    this.ev('whistle', {});
  }
  dist(a, b) { return hyp(a.x - b.x, a.z - b.z); }
  owner() { return this.ball.owner >= 0 ? this.players[this.ball.owner] : null; }
  possTeam() { const o = this.owner(); return o ? o.team : (this.ball.last >= 0 ? this.players[this.ball.last].team : -1); }

  /* ---------------- main step ---------------- */
  step(dt) {
    this.clock += dt; if (this.events.length > 300) this.events.splice(0, 100);
    const ph = this.phase;
    if (ph === 'kickoff') { this.phaseT -= dt; this.updatePlayers(dt, true); this.ballStep(dt); if (this.phaseT <= 0) this.phase = 'play'; return; }
    if (ph === 'play') {
      this.t -= dt;
      if (this.t <= 0 && !(this.ball.shot && this.clock - this.ball.shot.t < 2.2)) { this.t = 0; return this.fullTime(); }
      this.itemTick(dt); this.updatePlayers(dt, false); this.ballStep(dt); this.checkPickups(); return;
    }
    if (ph === 'pens') { this.pensStep(dt); return; }
    if (ph === 'dead') { this.phaseT -= dt; this.updatePlayers(dt, true); this.ballStep(dt); if (this.phaseT <= 0 && this.restart) { const r = this.restart; this.restart = null; r(); } return; }
    if (ph === 'goal' || ph === 'ended') { this.updatePlayers(dt, true); this.ballStep(dt); }
  }
  fullTime() {
    this.ev('whistle', { long: true });
    if (this.score[0] !== this.score[1]) { this.phase = 'ended'; this.ended = true; this.winner = this.score[0] > this.score[1] ? 0 : 1; this.ev('end', { winner: this.winner }); return; }
    if (!this.extra) { this.extra = true; this.t = 60; this.ev('golden', {}); this.phase = 'dead'; this.phaseT = 2.2; this.restart = () => this.kickoff(this.rnd() < 0.5 ? 0 : 1); return; }
    this.startPens();
  }

  /* ---------------- items ---------------- */
  itemTick(dt) {
    this.speedT = Math.max(0, this.speedT - dt);
    this.itemT -= dt;
    if (this.itemT <= 0 && this.items.length < 1 && !this.held) {
      const keys = Object.keys(ITEMS); const k = keys[Math.floor(this.rnd() * keys.length)];
      this.items.push({ k, x: (this.rnd() * 2 - 1) * 10, z: -4 - this.rnd() * 13, t: 0 }); this.itemT = 11 + this.rnd() * 6; this.ev('itemSpawn', {});
    }
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i]; it.t += dt;
      if (this.dist(it, this.human) < 1.05) { this.items.splice(i, 1); this.give(it.k); }
      else if (it.t > 16) this.items.splice(i, 1);
    }
  }
  give(k) { if (this.held) return; this.held = k; this.ev('item', { k }); }
  addStar(n) { this.star = Math.min(100, this.star + n); if (this.star >= 100 && !this.held) { this.star = 0; const ks = Object.keys(ITEMS); this.give(ks[Math.floor(this.rnd() * ks.length)]); this.ev('starFull', {}); } }
  useItem() {
    const k = this.held; if (!k) return; this.held = null;
    if (k === 'speed') { this.speedT = 6; this.ev('speed', {}); }
    else { this.armed = k; this.ev('armed', { k }); }
  }

  /* ---------------- players ---------------- */
  speedOf(p) {
    if (p.role === 'GK') return 4.6 + (p.team === 1 ? this.D.gkDive * 0.1 : 0.2);
    if (p === this.human) return (this.input.sprint && !this.charging ? 7.6 : 6.3) * (this.speedT > 0 ? 1.32 : 1) * (this.ball.owner === p.i ? 0.92 : 1);
    if (p.team === 1) return this.D.def + (p.role === 'MID' ? 0.3 : 0);
    return 5.2 + (p.role === 'MID' ? 0.3 : 0);
  }
  updatePlayers(dt, frozen) {
    const b = this.ball;
    for (const p of this.players) {
      p.kcd = Math.max(0, p.kcd - dt); p.stun = Math.max(0, p.stun - dt);
      let tx = 0, tz = 0, spd = this.speedOf(p), want = false;
      if (p.act) { p.act.t += dt; this.actStep(p, dt); if (p.act && p.act.t >= p.act.dur) { const a = p.act; p.act = null; if (a.end) a.end(); } }
      if (p.act && p.act.lock) { /* action moves the player */ }
      else if (p.stun > 0) { p.vx *= 1 - dt * 5; p.vz *= 1 - dt * 5; }
      else if (frozen) { if (p.celebrate) { tx = p.celebrate.x - p.x; tz = p.celebrate.z - p.z; want = hyp(tx, tz) > 0.4; spd = 5; } else if (this.phase === 'kickoff' || this.phase === 'dead') { const s = this.restartSpot ? this.restartSpot(p) : null; if (s) { tx = s.x - p.x; tz = s.z - p.z; want = hyp(tx, tz) > 0.3; spd = 6; } } }
      else if (p === this.human && !this.auto) { const m = this.humanControl(p, dt); tx = m.x; tz = m.z; want = m.want; }
      else { const m = p.role === 'GK' ? this.gkAI(p, dt) : this.fieldAI(p, dt); tx = m.x; tz = m.z; want = m.want; if (m.spd) spd = m.spd; }
      if (!(p.act && p.act.lock) && p.stun <= 0) {
        const d = hyp(tx, tz); let dvx = 0, dvz = 0;
        if (want && d > 0.01) { const s = Math.min(spd, d * 4 + 0.5); dvx = tx / d * s; dvz = tz / d * s; }
        const acc = (p === this.human ? 34 : 24) * dt;
        const ex = dvx - p.vx, ez = dvz - p.vz, el = hyp(ex, ez);
        if (el > acc) { p.vx += ex / el * acc; p.vz += ez / el * acc; } else { p.vx = dvx; p.vz = dvz; }
      }
      p.x += p.vx * dt; p.z += p.vz * dt;
      const lim = p.role === 'GK' ? 0 : 0.3;
      p.x = clamp(p.x, -P.HW - 1.5 + lim, P.HW + 1.5 - lim); p.z = clamp(p.z, -P.HL - 0.4, P.HL + 0.4);
      p.v = hyp(p.vx, p.vz); p.phase += p.v * dt * 0.75;
      if (p.v > 0.4 && !(p.act && p.act.keepFace)) { const tf = Math.atan2(p.vx, p.vz); let df = tf - p.face; df = Math.atan2(Math.sin(df), Math.cos(df)); p.face += df * Math.min(1, dt * 14); }
      if (p.act && p.act.keepFace && p.act.face !== undefined) p.face = p.act.face;
      if (b.owner === p.i && !p.act?.flick) this.dribble(p, dt);
    }
    // simple separation so kids don't overlap
    const ps = this.players;
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i], c = ps[j], dx = c.x - a.x, dz = c.z - a.z, d = hyp(dx, dz);
      if (d < 0.62 && d > 0.001) { const push = (0.62 - d) * 0.5; a.x -= dx / d * push; a.z -= dz / d * push; c.x += dx / d * push; c.z += dz / d * push; }
    }
  }
  dribble(p, dt) {
    const b = this.ball, fx = Math.sin(p.face), fz = Math.cos(p.face);
    const lead = 0.42 + Math.min(0.35, p.v * 0.04) + Math.max(0, Math.sin(p.phase * 2.1)) * 0.12;
    const tx = p.x + fx * lead, tz = p.z + fz * lead, k = Math.min(1, dt * 16);
    const nx = b.x + (tx - b.x) * k, nz = b.z + (tz - b.z) * k;
    b.vx = (nx - b.x) / dt; b.vz = (nz - b.z) / dt; b.x = nx; b.z = nz; b.y = P.R; b.vy = 0; b.spin = 0;
    p.hold += dt;
    if (Math.abs(b.x) > P.HW - 0.2) b.x = clamp(b.x, -P.HW + 0.2, P.HW - 0.2);
  }
  actStep(p, dt) {
    const a = p.act;
    if (a.type === 'cut') { const f = 1 - a.t / a.dur; p.vx = a.vx * (0.4 + f); p.vz = a.vz * (0.4 + f); }
    else if (a.type === 'tackle') { const f = Math.max(0, 1 - a.t / 0.45); p.vx = a.vx * f; p.vz = a.vz * f;
      const o = this.owner(); if (!a.done && o && o.team !== p.team && this.dist(o, p) < 1.05 && o.role !== 'GK') {
        a.done = true; o.stun = 0.9; this.ball.owner = -1; const ax = Math.sin(p.face), az = Math.cos(p.face); this.kickBall(p, ax * 4.5 + o.vx * 0.2, 0.6, az * 4.5 + o.vz * 0.2, 0, 'tackle'); p.kcd = 0.3; this.ev('tackle', { p: p.i, won: true }); this.stats.tackles++; if (p === this.human) this.addStar(8);
      } }
    else if (a.type === 'dive') { const dx = a.tx - p.x; p.vx = clamp(dx * 9, -a.spd, a.spd); p.vz = (a.tz - p.z) * 6; p.y = Math.sin(Math.min(1, a.t / 0.65) * Math.PI) * 0.5; if (a.t > 0.75) { p.vx *= 0.2; } }
    else if (a.type === 'bicycle') {
      const b = this.ball; p.vx *= 0.9; p.vz *= 0.9;
      if (!a.kicked && a.t < 0.42) { b.owner = -1; b.x += (p.x + Math.sin(p.face) * 0.25 - b.x) * 0.3; b.z += (p.z + Math.cos(p.face) * 0.25 - b.z) * 0.3; b.y = P.R + Math.sin(a.t / 0.42 * Math.PI * 0.5) * 1.35; b.vx = b.vz = b.vy = 0; }
      if (!a.kicked && a.t >= 0.42) { a.kicked = true; this.shootAt(p, a.aim, 1, { bicycle: true }); }
    }
    else if (a.type === 'kick' || a.type === 'pass' || a.type === 'header' || a.type === 'volley') { p.vx *= 1 - dt * 6; p.vz *= 1 - dt * 6; }
    else if (a.type === 'flick') { }
  }

  /* ---------------- human ---------------- */
  edge(k) { return this.input[k] && !this.prevIn[k]; }
  humanControl(p, dt) {
    const I = this.input, b = this.ball, own = b.owner === p.i;
    let mx = I.mx, mz = I.mz; const ml = hyp(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
    if (this.edge('item')) this.useItem();
    // shooting / tackling
    if (I.shoot && !this.prevIn.shoot) {
      const o = this.owner();
      if (own && this.armed === 'bicycle') { this.armed = null; this.startBicycle(p); }
      else if (o && o.team !== p.team && this.dist(o, p) < 3.6 && !p.act) this.startTackle(p, o);
      else { this.charging = true; this.charge = 0; }
    }
    if (this.charging) { this.charge += dt / 0.85; if (this.charge > 1.6) this.charge = 1.6; }
    if (this.charging && !I.shoot) { this.charging = false; this.release(p, Math.min(1.25, this.charge), mx); }
    if (this.edge('pass')) { if (own) this.humanPass(p, mx, mz); else { this.callT = this.clock; this.ev('call', {}); } }
    if (this.edge('skill') && own && this.clock - this.lastSkillT > 0.75 && !p.act) this.skillMove(p, mx, mz);
    for (const k of ['shoot', 'pass', 'skill', 'item']) this.prevIn[k] = I[k];
    return { x: mx, z: mz, want: ml > 0.12 };
  }
  aimFor(p, mx) {
    // where in Jaxon's goal Riley is aiming: stick left/right picks a corner, otherwise the facing ray, softly assisted
    const gz = atkGoalZ(p.team), fx = Math.sin(p.face), fz = Math.cos(p.face);
    let ax;
    if (Math.abs(mx) > 0.25) ax = Math.sign(mx) * (P.GW / 2 - 0.45) * Math.min(1, Math.abs(mx) * 1.3);
    else { const tt = (gz - p.z) / (fz || 1e-3); ax = tt > 0 ? p.x + fx * tt : 0; ax = clamp(ax, -P.GW / 2 - 1.5, P.GW / 2 + 1.5) * 0.8; }
    return ax;
  }
  release(p, pow, mx) {
    const b = this.ball, d = hyp(b.x - p.x, b.z - p.z);
    if (b.owner === p.i) return this.shootAt(p, this.aimFor(p, mx), pow, { curveIn: mx });
    if (b.owner < 0 && d < 1.9) { // first-time strike: header, volley or bicycle
      const gz = atkGoalZ(p.team), toGoal = Math.atan2(0 - p.x, gz - p.z); let df = Math.abs(Math.atan2(Math.sin(toGoal - p.face), Math.cos(toGoal - p.face)));
      const kind = b.y > 1.25 && df > 1.6 ? 'bicycle' : b.y > 1.3 ? 'header' : b.y > 0.55 ? 'volley' : 'first';
      if (kind === 'bicycle') return this.startBicycle(p, true);
      b.x = p.x + Math.sin(toGoal) * 0.4; b.z = p.z + Math.cos(toGoal) * 0.4; p.face = toGoal;
      return this.shootAt(p, this.aimFor(p, mx), Math.max(0.55, pow), { curveIn: mx, kind });
    }
  }
  startBicycle(p, fromAir) {
    const gz = atkGoalZ(p.team); const jx = this.jaxon.x; const aim = (jx > 0 ? -1 : 1) * (P.GW / 2 - 0.6);
    p.act = { type: 'bicycle', t: 0, dur: 1.1, lock: true, keepFace: true, face: Math.atan2(p.x - 0, p.z - gz), aim };
    this.ball.owner = -1; this.ball.last = p.i; this.ev('bicycleStart', { p: p.i }); if (fromAir) p.act.t = 0.3;
  }
  startTackle(p, o) {
    const dx = o.x + o.vx * 0.25 - p.x, dz = o.z + o.vz * 0.25 - p.z, d = hyp(dx, dz) || 1;
    p.face = Math.atan2(dx, dz); p.act = { type: 'tackle', t: 0, dur: 0.75, lock: true, keepFace: true, face: p.face, vx: dx / d * 10, vz: dz / d * 10 };
    this.ev('slide', { p: p.i });
  }
  skillMove(p, mx, mz) {
    this.lastSkillT = this.clock; this.stats.skills++;
    const ml = hyp(mx, mz); let name;
    if (ml > 0.3) { // stepover cut: burst sideways relative to the run
      const fx = Math.sin(p.face), fz = Math.cos(p.face); let lx = -fz, lz = fx; const side = Math.sign(mx * lx + mz * lz) || 1; lx *= side; lz *= side;
      const dx = lx * 0.85 + fx * 0.45, dz = lz * 0.85 + fz * 0.45; p.act = { type: 'cut', t: 0, dur: 0.3, lock: true, vx: dx * 9, vz: dz * 9 };
      name = ['STEPOVER', 'ELASTICO', 'ROULETTE', 'CRUYFF TURN'][Math.floor(this.rnd() * 4)];
    } else { // rainbow flick over a defender
      const b = this.ball; b.owner = -1; b.last = p.i; const fx = Math.sin(p.face), fz = Math.cos(p.face); b.vx = fx * 5.2 + p.vx * 0.6; b.vz = fz * 5.2 + p.vz * 0.6; b.vy = 5.6; b.y = 0.3; p.kcd = 0.55;
      name = 'RAINBOW FLICK';
    }
    let bit = 0;
    for (const d of this.players) if (d.team !== p.team && d.role !== 'GK' && d.stun <= 0 && this.dist(d, p) < 2.9) { d.stun = 0.95; d.act = null; d.vx *= 0.3; d.vz *= 0.3; bit++; this.ev('bite', { p: d.i }); }
    if (bit) this.addStar(14 * bit);
    this.ev('skill', { p: p.i, name, bit });
  }
  humanPass(p, mx, mz) {
    let dx = mx, dz = mz; if (hyp(dx, dz) < 0.2) { dx = Math.sin(p.face); dz = Math.cos(p.face); }
    const dl = hyp(dx, dz); dx /= dl; dz /= dl; let best = null, bs = -9;
    for (const q of this.players) { if (q.team !== p.team || q === p) continue; const qx = q.x - p.x, qz = q.z - p.z, d = hyp(qx, qz); const s = (qx * dx + qz * dz) / d - d * 0.015 - (q.role === 'GK' ? 0.4 : 0); if (s > bs) { bs = s; best = q; } }
    if (best) { this.passTo(p, best); best.oneTwo = this.clock; }
  }

  /* ---------------- kicking ---------------- */
  kickBall(p, vx, vy, vz, spin, kind) {
    const b = this.ball; b.owner = -1; b.last = p.i; b.vx = vx; b.vy = vy; b.vz = vz; b.spin = spin || 0; b.y = Math.max(b.y, P.R); p.kcd = 0.28; p.hold = 0;
    if (kind !== 'tackle') this.ev('kick', { p: p.i, pw: hyp(vx, vz) / 26, kind });
  }
  passTo(p, q, lob) {
    const b = this.ball; const lx = q.x + q.vx * 0.45, lz = q.z + q.vz * 0.45; const dx = lx - b.x, dz = lz - b.z, d = hyp(dx, dz) || 1;
    // lob if someone is in the lane
    if (lob === undefined) { lob = false; for (const o of this.players) { if (o.team === p.team) continue; const t = ((o.x - b.x) * dx + (o.z - b.z) * dz) / (d * d); if (t > 0.1 && t < 0.9) { const px = b.x + dx * t, pz = b.z + dz * t; if (hyp(o.x - px, o.z - pz) < 0.9) lob = true; } } }
    p.act = { type: 'pass', t: 0, dur: 0.3, keepFace: true, face: Math.atan2(dx, dz) }; p.face = p.act.face;
    if (lob) { const T = clamp(d / 11, 0.7, 1.6); this.kickBall(p, dx / T, G * T * 0.5 + (q === this.human ? 0.9 : 0), dz / T, 0, 'lob'); }
    else { const s = clamp(d * 1.05 + 5, 8, 17); this.kickBall(p, dx / d * s, 0.4, dz / d * s, 0, 'pass'); }
    this.stats.passes += p.team === 0 ? 1 : 0; this.ev('pass', { p: p.i, q: q.i, lob });
  }
  shootAt(p, aimX, pow, o = {}) {
    const b = this.ball, gz = atkGoalZ(p.team), isH = p === this.human;
    let armed = isH ? this.armed : null; if (o.bicycle) armed = 'bicycle';
    if (isH && this.armed && this.armed !== 'bicycle') this.armed = null;
    const perfect = pow >= 0.68 && pow <= 0.92; const over = Math.max(0, pow - 1);
    let speed = 11 + Math.min(1, pow) * 15 + (perfect ? 2 : 0);
    const dist = hyp(gz - b.z, aimX - b.x);
    let err = (0.22 + over * 3.5 + dist / 30 * 0.6 + (p.v > 6.5 ? 0.15 : 0)) * (perfect ? 0.45 : 1) * (isH ? 1 : this.D.shotAcc);
    let aimY = 0.3 + Math.min(1, pow) * 1.05 + over * 3.2 + (this.rnd() - 0.5) * 0.3;
    let curve = isH ? clamp(o.curveIn || 0, -1, 1) * 0.55 : (this.rnd() - 0.5) * 0.4;
    const gk = p.team === 0 ? this.jaxon : this.maya;
    if (!o.bicycle && pow < 0.42 && Math.abs(gk.z - ownGoalZ(gk.team)) > 2.3 && dist < 16) { o.chip = true; aimY = 1.6; speed = 0; }
    if (armed === 'rocket') { speed = 34; aimY = 0.45 + this.rnd() * 0.9; err *= 0.35; curve = 0; }
    if (armed === 'banana') { aimX = (gk.x > 0 ? -1 : 1) * (P.GW / 2 - 0.5); curve = -Math.sign(aimX) * 1.5; speed = Math.max(speed, 22); aimY = Math.min(aimY, 1.4); err *= 0.3; }
    if (armed === 'bicycle') { speed = 25; aimY = 0.6 + this.rnd() * 0.9; err *= 0.4; }
    aimX += (this.rnd() * 2 - 1) * err; aimY += (this.rnd() - 0.5) * err * 0.8;
    const tx = aimX - b.x, tz = gz - b.z, dh = hyp(tx, tz) || 1;
    let vx, vz, vy, spin = 0;
    if (o.chip) { const T = clamp(dh / 12, 0.9, 1.5); vx = tx / T; vz = tz / T; vy = (aimY - b.y) / T + 0.5 * G * T; }
    else {
      const T = dh / speed;
      // curve: aim outside, let spin bend it back in. accel a gives offset 0.5 a T^2
      const a = curve * (armed === 'banana' ? 9 : 8); const off = 0.5 * Math.abs(a) * T * T * Math.sign(a);
      const px = -tz / dh, pz = tx / dh; // left-hand perpendicular
      const sx = tx - px * off, sz = tz - pz * off, sl = hyp(sx, sz);
      vx = sx / sl * speed; vz = sz / sl * speed; vy = (aimY - b.y) / T + 0.5 * G * T * 0.92;
      spin = a / speed; // accel = spin * (-vz, vx) has magnitude a and points along +perp
    }
    if (!o.bicycle) p.act = { type: o.kind === 'header' ? 'header' : o.kind === 'volley' ? 'volley' : 'kick', t: 0.3, dur: 0.75, keepFace: true, face: p.face };
    this.kickBall(p, vx, vy, vz, spin, armed || o.kind || (o.chip ? 'chip' : 'shot'));
    b.shot = { by: p.i, team: p.team, t: this.clock, armed, chip: !!o.chip, perfect, feint: isH && this.clock - this.lastSkillT < 0.9, pow, speed: hyp(vx, vz) };
    this.stats.shots += p.team === 0 ? 1 : 0;
    this.ev('shot', { p: p.i, armed, perfect, pow, chip: !!o.chip, kind: o.kind });
    if (isH) { this.addStar(perfect ? 7 : 4); }
  }

  /* ---------------- AI ---------------- */
  openness(q) { let m = 99; for (const o of this.players) if (o.team !== q.team && o.role !== 'GK') m = Math.min(m, this.dist(o, q)); return m; }
  laneClear(a, q) { const dx = q.x - a.x, dz = q.z - a.z, d2 = dx * dx + dz * dz || 1; for (const o of this.players) { if (o.team === a.team) continue; const t = ((o.x - a.x) * dx + (o.z - a.z) * dz) / d2; if (t > 0.08 && t < 0.95) { if (hyp(o.x - (a.x + dx * t), o.z - (a.z + dz * t)) < 0.95) return false; } } return true; }
  fieldAI(p, dt) {
    const b = this.ball, o = this.owner(), D = this.D, gz = atkGoalZ(p.team);
    if (o === p) return this.carrierAI(p, dt);
    // loose ball: closest of each team chases
    if (!o) {
      const px = b.x + b.vx * 0.3, pz = b.z + b.vz * 0.3;
      let best = null, bd = 1e9; for (const q of this.players) if (q.team === p.team && q.role !== 'GK' && q.stun <= 0 && (q !== this.human || this.auto)) { const d = hyp(q.x - px, q.z - pz); if (d < bd) { bd = d; best = q; } }
      if (best === p || (p === this.human && this.auto)) return { x: px - p.x, z: pz - p.z, want: true };
      return this.supportSpot(p, o);
    }
    if (o.team === p.team) return this.supportSpot(p, o);
    // defend: nearest presses, others mark goal-side
    let pressers = this.players.filter(q => q.team === p.team && q.role !== 'GK' && q.stun <= 0 && (q !== this.human || this.auto)).sort((a, c) => this.dist(a, o) - this.dist(c, o));
    if (pressers[0] === p) {
      const og = ownGoalZ(p.team); const gx = o.x * 0.85, gzz = o.z + Math.sign(og - o.z) * 0.7;
      const d = this.dist(p, o);
      if (d < 1.15 && p.kcd <= 0 && o.role !== 'GK') {
        p.tackleT = (p.tackleT || 0) - dt;
        if (p.tackleT <= 0) { p.tackleT = 0.55; this.aiTackle(p, o); }
      }
      return { x: (d < 2.2 ? o.x : gx) - p.x, z: (d < 2.2 ? o.z : gzz) - p.z, want: true, spd: this.speedOf(p) * (p.team === 1 ? 1 : 0.95) };
    }
    // mark: Riley is always marked by a defender when the other team has it
    let tgt = null;
    if (p.team === 1) { tgt = p.role === 'DEF' && pressers.indexOf(p) === 1 ? this.human : this.players[1]; }
    else { tgt = p.role === 'DEF' ? this.players[7] : this.players[5]; }
    const og = ownGoalZ(p.team); const mx = tgt.x * 0.8 + 0, mz = tgt.z + Math.sign(og - tgt.z) * 1.4;
    return { x: mx - p.x, z: mz - p.z, want: true, spd: this.speedOf(p) * 0.92 };
  }
  aiTackle(p, o) {
    const D = this.D; const isH = o === this.human;
    if (isH && (o.act?.type === 'cut' || this.clock - this.lastSkillT < 0.35)) { p.stun = 0.9; this.ev('bite', { p: p.i }); return; }
    if (isH && this.speedT > 0) { p.stun = 0.7; this.ev('bounce', { p: p.i }); return; }
    let chance = p.team === 1 ? D.tackle : 0.32; if (isH && o.v > 6.8) chance *= 0.75;
    if (this.rnd() < chance) {
      const b = this.ball; b.owner = -1; const ad = p.adir; this.kickBall(p, (this.rnd() - 0.5) * 4, 0.5, ad * (3 + this.rnd() * 2), 0, 'tackle'); o.stun = 0.5; p.kcd = 0.15; this.ev('tackle', { p: p.i, won: true, on: o.i });
    } else { p.stun = 0.45; this.ev('tackle', { p: p.i, won: false }); }
  }
  supportSpot(p, o) {
    // attack shape: push up and spread; Ava makes runs for one-twos
    const push = o && o.team === p.team ? 6 : 0; const s = this.form(p, push);
    if (p.team === 0 && p.role === 'MID' && o === this.human) { s.x = clamp(this.human.x + (this.human.x > 0 ? -6 : 6), -12, 12); s.z = clamp(this.human.z + 1.5, -P.HL + 6, P.HL - 2); }
    if (p.team === 1 && p.role === 'MID' && o && o.team === 1 && o !== p) { s.z = clamp(o.z + 6, -P.HL, P.HL - 5); }
    return { x: s.x - p.x, z: s.z - p.z, want: hyp(s.x - p.x, s.z - p.z) > 0.6, spd: this.speedOf(p) * 0.8 };
  }
  carrierAI(p, dt) {
    const b = this.ball, gz = atkGoalZ(p.team), D = this.D, H = this.human;
    p.dt -= dt; const dg = hyp(p.x, gz - p.z); let near = 99, nearO = null;
    for (const o of this.players) if (o.team !== p.team && o.role !== 'GK') { const d = this.dist(o, p); if (d < near) { near = d; nearO = o; } }
    if (p.dt <= 0) {
      p.dt = 0.18;
      if (p.role === 'GK') { if (p.hold > 0.9) { const mates = this.players.filter(q => q.team === p.team && q.role !== 'GK').sort((a, c) => this.openness(c) - this.openness(a)); const q = (p.team === 0 && this.openness(H) > 3) ? H : mates[0]; this.passTo(p, q, this.openness(q) < 3 || this.dist(p, q) > 16); return { x: 0, z: 0, want: false }; } return { x: 0, z: 0, want: false }; }
      if (p.team === 0 && p !== H) {
        const called = this.clock - this.callT < 1.2; const oneTwo = p.oneTwo && this.clock - p.oneTwo < 3;
        const hOpen = this.openness(H) > 2.2, inBox = Math.abs(H.z - atkGoalZ(0)) < 12;
        if ((p.hold > 0.55 && (hOpen || called || oneTwo)) || (near < 1.6 && p.hold > 0.25)) {
          if (hOpen || called || oneTwo || this.rnd() < 0.6) { this.passTo(p, H, inBox && !this.laneClear(p, H) ? true : undefined); if (this.callT) this.callT = -9; p.oneTwo = 0; return { x: 0, z: 0, want: false }; }
          const mates = this.players.filter(q => q.team === 0 && q !== p && q.role !== 'GK'); const q = mates.sort((a, c) => this.openness(c) - this.openness(a))[0]; this.passTo(p, q); return { x: 0, z: 0, want: false };
        }
        if (dg < 10 && p.hold > 1.2 && this.rnd() < 0.3) { this.shootAt(p, (this.rnd() < 0.5 ? -1 : 1) * 2.4, 0.75); return { x: 0, z: 0, want: false }; }
      } else if (p !== H || this.auto) {
        const shootRange = p === H ? 12 : 13.5;
        if (dg < shootRange && (p === H || this.rnd() < D.aiShoot + (dg < 8 ? 0.4 : 0))) { const side = (this.rnd() < 0.5 ? -1 : 1); this.shootAt(p, side * (P.GW / 2 - 0.4 - this.rnd() * 1.2), p === H ? 0.8 : clamp(D.shotPow / 22 + this.rnd() * 0.15, 0.5, 0.95)); return { x: 0, z: 0, want: false }; }
        if (p !== H && near < 1.5 && p.hold > 0.4 && this.rnd() < 0.5) { const mates = this.players.filter(q => q.team === p.team && q !== p && q.role !== 'GK'); const q = mates.sort((a, c) => this.openness(c) - this.openness(a))[0]; if (q && this.openness(q) > 2) { this.passTo(p, q); return { x: 0, z: 0, want: false }; } }
      }
    }
    // dribble toward goal, sliding away from the nearest opponent
    let tx = (p.team === 0 ? 0 : 0) - p.x, tz = gz - p.z; const tl = hyp(tx, tz) || 1; tx /= tl; tz /= tl;
    if (nearO && near < 3.2) { const ax = p.x - nearO.x, az = p.z - nearO.z, al = hyp(ax, az) || 1; tx += ax / al * (3.2 - near) * 0.5; tz += az / al * (3.2 - near) * 0.2; }
    if (p !== H && p.team === 0 && p.role === 'DEF' && p.hold > 2) { this.passTo(p, this.players[1]); return { x: 0, z: 0, want: false }; }
    return { x: tx, z: tz, want: true, spd: this.speedOf(p) * 0.88 };
  }
  gkAI(p, dt) {
    const b = this.ball, D = this.D, isJ = p.team === 1, og = ownGoalZ(p.team), ad = p.adir;
    const reach = isJ ? D.gkReach : 0.95, react = isJ ? D.gkReact : 0.3, dive = isJ ? D.gkDive : 6.0, read = isJ ? D.read : 0.35;
    if (b.owner === p.i) return this.carrierAI(p, dt);
    // shot incoming?
    const toward = (og - b.z) * Math.sign(og - b.z) > 0 ? b.vz * Math.sign(og - b.z) : 0;
    if (b.owner < 0 && toward > 6 && Math.abs(og - b.z) < 30 && b.shot && b.shot.team !== p.team) {
      const T = Math.abs((og - b.z) / b.vz);
      if (p.react < 0) { const s = b.shot || {}; let r = react; if (s.feint) r += 0.22; if (s.armed === 'rocket') r += 0.1; if (s.armed === 'bicycle') r += 0.15; if (s.armed === 'banana') r += 0.06; p.react = r; p.readSpin = s.armed === 'banana' ? read * 0.25 : read; }
      p.react -= dt;
      if (p.react <= 0 && !p.act) {
        // predict where it crosses (with partial knowledge of the curve)
        const curveOff = 0.5 * (b.spin * -b.vz) * T * T * p.readSpin; let cx = b.x + b.vx * T + curveOff, cy = b.y + b.vy * T - 0.5 * G * T * T;
        cx = clamp(cx, -P.GW / 2 - 0.4, P.GW / 2 + 0.4);
        const dx = cx - p.x;
        if (Math.abs(cx) < P.GW / 2 + 0.6 && cy < P.GH + 0.4) {
          if (Math.abs(dx) > 0.55 || cy > 1.8) { p.act = { type: 'dive', t: 0, dur: 1.1, lock: true, keepFace: true, face: ad > 0 ? 0 : Math.PI, side: Math.sign(dx) * (ad > 0 ? 1 : -1), tx: cx, tz: og + ad * 0.4, spd: dive, ty: cy }; this.ev('dive', { p: p.i }); }
          else p.act = { type: 'set', t: 0, dur: 0.5, keepFace: true, face: ad > 0 ? 0 : Math.PI };
        }
      }
      return { x: 0, z: 0, want: false };
    }
    p.react = -1;
    if (p.act && p.act.type === 'dive') return { x: 0, z: 0, want: false };
    // rush out to smother a breakaway
    const o = this.owner();
    if (o && o.team !== p.team) {
      const dGoal = hyp(o.x, og - o.z);
      let cover = false; for (const q of this.players) if (q.team === p.team && q !== p && Math.abs(q.z - og) < Math.abs(o.z - og) && Math.abs(q.x - o.x) < 2) cover = true;
      if (dGoal < 8.5 && !cover && Math.abs(o.x) < 7) {
        if (this.dist(p, o) < 0.95 && !(o === this.human && this.clock - this.lastSkillT < 0.4)) { b.owner = p.i; b.last = p.i; o.stun = 0.4; p.hold = 0; b.shot = null; this.ev('save', { p: p.i, smother: true }); if (isJ) this.stats.jSaves++; return { x: 0, z: 0, want: false }; }
        return { x: o.x - p.x, z: o.z - p.z, want: true, spd: isJ ? D.gkRush : 5 };
      }
    }
    // angle play: on the ball-goal line, further out as the ball gets closer; anticipate Riley's aim when she winds up
    const bd = hyp(b.x, og - b.z); const out = clamp(0.5 + (24 - bd) * 0.09, 0.5, 2.6);
    let tx = clamp(b.x * out / Math.max(bd, 1) * 1.6, -P.GW / 2 + 0.5, P.GW / 2 - 0.5);
    if (isJ && this.charging && b.owner === 0) { const H = this.human; const aim = this.aimFor(H, this.input.mx); let pre = clamp(aim - tx, -1, 1) * 0.45 * read; if (this.clock - this.lastSkillT < 0.9) pre = -pre; tx += pre; p.pre = pre; }
    const tz = og + ad * out;
    return { x: tx - p.x, z: tz - p.z, want: hyp(tx - p.x, tz - p.z) > 0.08, spd: 4.2 };
  }
  trySave(p, reach) {
    const b = this.ball; if (b.owner >= 0 || !b.shot || b.shot.team === p.team || b.shot.saved) return;
    if (b.shot.beat) return; const dz = Math.abs(b.z - p.z); if (dz > 0.55) return;
    const diving = p.act && p.act.type === 'dive'; const s = b.shot;
    let hr = reach + (diving ? 0.55 : 0.1), hh = diving ? 1.75 : 2.05;
    if (s.armed === 'rocket') hr -= 0.25; if (s.armed === 'banana') hr -= 0.3;
    const dx = Math.abs(b.x - p.x);
    if (dx < hr && b.y < hh + p.y) {
      // high corners and pace beat a keeper sometimes
      const cornerPen = (dx > hr * 0.75 ? 0.25 : 0) + (b.y > 1.6 ? 0.2 : 0) + (s.speed > 24 ? 0.1 : 0) + (s.perfect ? 0.08 : 0);
      const base = p.team === 1 ? this.D.keeperSave + 0.3 : 0.75; if (this.rnd() > base - cornerPen) { s.beat = true; return; }
      s.saved = true; const sp = hyp(b.vx, b.vz, b.vy); const ad = p.adir;
      if (sp > 17 || s.armed === 'rocket' || diving) { // parry
        b.vz = ad * (4 + this.rnd() * 5); b.vx = (b.x > p.x ? 1 : -1) * (3 + this.rnd() * 5); b.vy = 2 + this.rnd() * 3; b.spin = 0; b.last = p.i;
        if (s.armed === 'rocket') { p.stun = 1; }
        this.ev('save', { p: p.i, parry: true });
      } else { b.owner = p.i; b.last = p.i; p.hold = 0; this.ev('save', { p: p.i, catch: true }); }
      if (p.team === 1) this.stats.jSaves++; b.shot = null;
    }
  }

  /* ---------------- ball ---------------- */
  ballStep(dt) {
    const b = this.ball; if (b.owner >= 0) { this.checkLines(); return; }
    const sub = 3, h = dt / sub;
    for (let s = 0; s < sub; s++) {
      b.vx += b.spin * (-b.vz) * h; b.vz += b.spin * b.vx * h; b.spin *= 1 - h * 0.15;
      if (b.y > P.R + 0.001 || b.vy > 0) b.vy -= G * h;
      b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
      if (b.y < P.R) { b.y = P.R; if (b.vy < -1.2) { b.vy = -b.vy * 0.52; this.ev('bounce', { v: -b.vy }); } else b.vy = 0; b.vx *= 0.97; b.vz *= 0.97; b.spin *= 0.6; }
      const onG = b.y <= P.R + 0.01; const fr = onG ? 0.85 : 0.06; b.vx *= 1 - fr * h; b.vz *= 1 - fr * h;
      if (b.shot) { this.trySave(this.jaxon, this.D.gkReach); this.trySave(this.maya, 0.95); if (b.owner >= 0) break; }
      this.posts(); if (this.netCollide()) break;
    }
    this.checkLines();
  }
  posts() {
    const b = this.ball, r = P.R + 0.06;
    for (const gz of [-P.HL, P.HL]) {
      for (const px of [-P.GW / 2, P.GW / 2]) { const dx = b.x - px, dz = b.z - gz, d = hyp(dx, dz); if (d < r && b.y < P.GH + 0.06) { const nx = dx / d, nz = dz / d, vn = b.vx * nx + b.vz * nz; if (vn < 0) { b.vx -= 1.7 * vn * nx; b.vz -= 1.7 * vn * nz; b.x = px + nx * r; b.z = gz + nz * r; this.ev('post', {}); if (b.shot) b.shot.post = true; } } }
      const dz = b.z - gz, dy = b.y - P.GH, d = hyp(dz, dy); if (Math.abs(b.x) < P.GW / 2 && d < r) { const nz = dz / d, ny = dy / d, vn = b.vz * nz + b.vy * ny; if (vn < 0) { b.vz -= 1.7 * vn * nz; b.vy -= 1.7 * vn * ny; b.z = gz + nz * r; b.y = P.GH + ny * r; this.ev('post', { bar: true }); if (b.shot) b.shot.post = true; } }
    }
  }
  netCollide() {
    const b = this.ball; if (!b.inNet) return false;
    const gz = b.inNet, s = Math.sign(gz), back = gz + s * P.ND;
    if ((b.z - back) * s > -P.R) { b.z = back - s * P.R; if (Math.abs(b.vz) > 1) this.ev('net', { x: b.x, y: b.y, z: gz, v: Math.abs(b.vz) }); b.vz = -b.vz * 0.12; b.vx *= 0.4; b.vy *= 0.4; }
    if (Math.abs(b.x) > P.GW / 2 - P.R) { b.x = Math.sign(b.x) * (P.GW / 2 - P.R); b.vx = -b.vx * 0.2; this.ev('net', { x: b.x, y: b.y, z: gz, v: 3, side: true }); }
    if (b.y > P.GH - P.R) { b.y = P.GH - P.R; b.vy = -Math.abs(b.vy) * 0.2; }
    return false;
  }
  checkLines() {
    if (this.phase !== 'play' && this.phase !== 'pens') return;
    const b = this.ball;
    if (!b.inNet) for (const gz of [-P.HL, P.HL]) {
      if ((b.z - gz) * Math.sign(gz) > 0) {
        if (Math.abs(b.x) < P.GW / 2 - 0.02 && b.y < P.GH) { b.inNet = gz; b.owner = -1; const team = gz < 0 ? 0 : 1; return this.goal(team); }
        if (Math.abs(b.x) < P.GW / 2 + 2.5 && b.shot) this.ev('miss', { team: b.shot.team, wide: Math.abs(b.x) >= P.GW / 2, over: b.y >= P.GH });
        if (this.phase === 'pens') { this.penResult(false); return; }
        return this.out(gz);
      }
    }
    if (Math.abs(b.x) > P.HW + 0.1 && !b.inNet) { if (this.phase === 'pens') return this.penResult(false); return this.throwIn(); }
  }
  goal(team) {
    const s = this.ball.shot; const by = s ? s.by : this.ball.last;
    if (this.phase === 'pens') { this.penResult(true); return; }
    this.score[team]++; if (team === 0) { this.stats.goals++; this.addStar(20); }
    this.phase = 'goal'; this.phaseT = 0; this.lastGoal = { team, by, armed: s?.armed, chip: s?.chip, perfect: s?.perfect, kind: s ? null : 'scramble', t: this.clock };
    this.ev('goal', { team, by, armed: s?.armed, chip: s?.chip, perfect: s?.perfect, golden: this.extra });
    if (this.extra) { this.ended = true; this.winner = team; }
  }
  afterGoal() { // called by the game once the celebration and replay are done
    if (this.ended) { this.phase = 'ended'; this.ev('end', { winner: this.winner }); return; }
    this.kickoff(this.lastGoal.team === 0 ? 1 : 0);
  }
  out(gz) {
    const b = this.ball, last = b.last >= 0 ? this.players[b.last] : null, defTeam = gz < 0 ? 1 : 0;
    this.phase = 'dead'; this.phaseT = 1.1; b.shot = null; this.ev('out', {});
    if (last && last.team !== defTeam) { // goal kick
      const gk = defTeam === 1 ? this.jaxon : this.maya;
      this.restart = () => { Object.assign(b, { x: 0, z: gz - Math.sign(gz) * 3, y: P.R, vx: 0, vy: 0, vz: 0, spin: 0 }); gk.x = 0; gk.z = b.z + Math.sign(gz) * 0.5; b.owner = gk.i; b.last = gk.i; gk.hold = 0.3; this.phase = 'play'; this.ev('whistle', {}); };
    } else { // corner: attacking team crosses into the box
      const atk = 1 - defTeam, cx = Math.sign(b.x || 1) * (P.HW - 0.4);
      const taker = atk === 0 ? this.players[1] : this.players[7];
      this.restart = () => {
        Object.assign(b, { x: cx, z: gz - Math.sign(gz) * 0.4, y: P.R, vx: 0, vy: 0, vz: 0, spin: 0 }); taker.x = cx + Math.sign(cx) * 0.5; taker.z = b.z + Math.sign(gz) * 0.4; b.owner = taker.i; b.last = taker.i;
        const tgt = atk === 0 ? this.human : this.players[5]; this.phase = 'play'; this.ev('whistle', {}); this.ev('corner', { team: atk });
        const pz = gz - Math.sign(gz) * 6; tgt.x = (this.rnd() - 0.5) * 3; tgt.z = pz;
        taker.hold = 0; taker.cornerT = this.clock;
        this.passTo(taker, tgt, true);
      };
    }
  }
  throwIn() {
    const b = this.ball, last = b.last >= 0 ? this.players[b.last] : null, team = last ? 1 - last.team : 0;
    this.phase = 'dead'; this.phaseT = 0.9; b.shot = null; const sx = Math.sign(b.x) * (P.HW - 0.3), sz = clamp(b.z, -P.HL + 2, P.HL - 2); this.ev('out', {});
    this.restart = () => {
      let best = null, bd = 1e9; for (const q of this.players) if (q.team === team && q.role !== 'GK' && (q !== this.human || team === 1 || true)) { const d = hyp(q.x - sx, q.z - sz); if (d < bd) { bd = d; best = q; } }
      Object.assign(b, { x: sx, z: sz, y: P.R, vx: 0, vy: 0, vz: 0, spin: 0 }); best.x = sx - Math.sign(sx) * 0.4; best.z = sz; best.vx = best.vz = 0; b.owner = best.i; b.last = best.i; best.hold = 0; this.phase = 'play'; this.ev('whistle', {});
    };
  }
  checkPickups() {
    const b = this.ball; if (b.owner >= 0 || b.inNet) return;
    const sp = hyp(b.vx, b.vz); let best = null, bd = 1e9;
    for (const p of this.players) {
      if (p.kcd > 0 || p.stun > 0 || (p.act && (p.act.type === 'bicycle'))) continue;
      const d = hyp(b.x - p.x, b.z - p.z); const r = p.role === 'GK' ? 0.9 : 0.62;
      if (d > r) continue;
      if (b.y > (p.role === 'GK' ? 2.0 : 1.5)) continue;
      if (p === this.human && this.charging && !this.auto) continue; // she is winding up a first-time finish
      if (p.role !== 'GK' && b.y > 0.7 && sp > 9) continue;
      if (p.role === 'GK' && Math.abs(p.z - ownGoalZ(p.team)) > P.BOX) continue;
      if (b.shot && p.role === 'GK' && b.shot.team !== p.team) { this.trySave(p, 1.0); continue; }
      if (d < bd) { bd = d; best = p; }
    }
    if (best) {
      const prevTeam = b.last >= 0 ? this.players[b.last].team : -1;
      if (b.shot && b.shot.team !== best.team && best.role !== 'GK') this.ev('block', { p: best.i });
      b.owner = best.i; b.last = best.i; best.hold = 0; b.shot = null; b.spin = 0;
      if (prevTeam !== best.team && prevTeam >= 0) this.ev('turnover', { team: best.team, p: best.i }); else this.ev('touch', { p: best.i });
    }
  }

  /* ---------------- penalty shootout ---------------- */
  startPens() {
    this.phase = 'pens'; this.pens = { kicks: [[], []], turn: 0, state: 'setup', timer: 1.8 }; this.ev('pens', {}); this.setupPen();
  }
  setupPen() {
    const pn = this.pens, team = pn.turn, b = this.ball; pn.state = 'setup'; pn.timer = 1.6;
    const gz = atkGoalZ(team), sz = gz - Math.sign(gz) * P.SPOT, shooter = team === 0 ? this.human : this.players[7], gk = team === 0 ? this.jaxon : this.maya;
    Object.assign(b, { x: 0, y: P.R, z: sz, vx: 0, vy: 0, vz: 0, spin: 0, owner: shooter.i, last: shooter.i, shot: null, inNet: false });
    for (const p of this.players) { p.act = null; p.stun = 0; p.vx = p.vz = 0; p.y = 0; p.react = -1; if (p !== shooter && p !== gk) { p.x = (p.i - 3.5) * 1.6; p.z = 0; p.face = Math.PI; } }
    shooter.x = 0; shooter.z = sz - Math.sign(gz) * 0.55; shooter.face = gz < 0 ? Math.PI : 0; gk.x = 0; gk.z = gz - Math.sign(gz) * 0.4; gk.face = gz < 0 ? 0 : Math.PI;
    pn.shooter = shooter; pn.gk = gk; this.ev('penSetup', { team });
  }
  pensStep(dt) {
    const pn = this.pens, b = this.ball; pn.timer -= dt;
    const sh = pn.shooter, gk = pn.gk;
    if (pn.state === 'setup') { if (pn.timer <= 0) { pn.state = 'live'; pn.timer = 8; this.ev('whistle', {}); } this.dribblePen(sh); return; }
    if (pn.state === 'live') {
      if (b.owner === sh.i) {
        this.dribblePen(sh);
        if (sh === this.human && !this.auto) { const I = this.input; if (I.shoot && !this.prevIn.shoot) { this.charging = true; this.charge = 0; } if (this.charging) this.charge = Math.min(1.6, this.charge + dt / 0.85); if (this.charging && !I.shoot) { this.charging = false; this.shootAt(sh, this.aimFor(sh, I.mx), Math.min(1.25, this.charge), { curveIn: I.mx * 0.4 }); } this.prevIn.shoot = I.shoot; }
        else if (pn.timer < 6.6) { const side = this.rnd() < 0.5 ? -1 : 1; this.shootAt(sh, side * (P.GW / 2 - 0.5 - this.rnd() * 1.5), sh === this.human ? 0.8 : 0.7 + this.rnd() * 0.25); }
        if (pn.timer <= 0) this.penResult(false);
      }
      // keeper
      if (gk.act) { gk.act.t += dt; this.actStep(gk, dt); if (gk.act.t >= gk.act.dur) gk.act = null; }
      gk.x += gk.vx * dt; gk.z += gk.vz * dt;
      if (b.owner < 0) { this.gkAI(gk, dt); this.ballStep(dt); if (b.owner === gk.i || (b.shot === null && b.owner < 0 && hyp(b.vx, b.vz) < 3)) this.penResult(false); if (pn.state === 'live' && this.clock - (pn.shotT || (pn.shotT = this.clock)) > 3) this.penResult(false); }
      else if (b.owner === gk.i) this.penResult(false);
      for (const p of this.players) if (p.act && p !== gk) { p.act.t += dt; if (p.act.t >= p.act.dur) p.act = null; }
      return;
    }
    if (pn.state === 'result') { this.ballStep(dt); if (gk.act) { gk.act.t += dt; this.actStep(gk, dt); gk.x += gk.vx * dt; gk.z += gk.vz * dt; if (gk.act.t >= gk.act.dur) gk.act = null; } if (pn.timer <= 0) this.nextPen(); }
  }
  dribblePen(sh) { const b = this.ball; if (b.owner === sh.i) { b.x = 0; b.y = P.R; b.vx = b.vz = 0; } }
  penResult(scored) {
    const pn = this.pens; if (!pn || pn.state !== 'live') return;
    pn.kicks[pn.turn].push(scored); pn.state = 'result'; pn.timer = 2.4; pn.shotT = 0;
    this.ev('penResult', { team: pn.turn, scored, kicks: pn.kicks.map(k => k.slice()) });
  }
  nextPen() {
    const pn = this.pens, [a, c] = pn.kicks, ga = a.filter(Boolean).length, gc = c.filter(Boolean).length;
    const na = a.length, nc = c.length, R = 3;
    let done = false;
    if (na <= R && nc <= R) { if (ga > gc + (R - nc) || gc > ga + (R - na)) done = true; }
    if (!done && na === nc && na >= R && ga !== gc) done = true;
    if (done) { this.phase = 'ended'; this.ended = true; this.winner = ga > gc ? 0 : 1; this.score[this.winner] += 0; this.ev('end', { winner: this.winner, pens: [ga, gc] }); return; }
    pn.turn = na > nc ? 1 : 0; this.setupPen();
  }
}
