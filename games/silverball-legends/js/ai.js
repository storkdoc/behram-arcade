/* SILVERBALL LEGENDS - ai.js : an auto-player used by the attract-mode demo and the headless tests.
   It catches the ball on a raised flipper, cradles it, then drops and re-flips with a timing taken from
   a measured shot map (or random timing when no map is given). In multiball it flips reactively. */
export class AutoPlayer {
  constructor(game, shotMap, o = {}) { this.g = game; this.map = shotMap; this.st = [{ s: 'idle', t: 0 }, { s: 'idle', t: 0 }]; this.o = o; this.want = null; this.plungeAt = 0; }
  pickDelay(i) {
    const m = this.map && this.map[i ? 'R' : 'L']; if (!m) return 0.45 + Math.random() * 0.35;
    const g = this.g, lit = new Set(); for (const k in g.lamps) if (g.lamps[k] > 0.5 && k.startsWith('A_')) lit.add(k.slice(2));
    const want = Object.keys(m).filter(s => lit.has(s) || lit.has(s.replace(/^orbit/, 'orb')));
    const pool = want.length && Math.random() < 0.8 ? want : Object.keys(m); const shot = pool[Math.floor(Math.random() * pool.length)];
    const ds = m[shot]; this.want = shot; return ds[Math.floor(Math.random() * ds.length)] + (Math.random() - 0.5) * 0.004 * (this.o.sloppy || 1);
  }
  update(dt) {
    const g = this.g, w = g.w, t = w.time;
    if (g.phase === 'plunge') { const b = w.ballInLane(); if (b && !w.plunger.auto.length) { if (!this.plungeAt) this.plungeAt = t + 0.6; if (t > this.plungeAt) { w.launch(b, 1.5 + Math.random() * 0.9); this.plungeAt = 0; } } }
    const balls = w.balls.filter(b => !b.held && !b.rail);
    for (let i = 0; i < 2; i++) {
      const f = w.flippers[i], S = this.st[i], tipX = f.px + f.sgn * f.len * 0.9;
      const lo = Math.min(f.px, tipX) - 0.025, hi = Math.max(f.px, tipX) + 0.025;
      const coming = balls.filter(b => b.vy < -0.05 && b.y < f.py + 0.22 && b.y > f.py - 0.02 && b.x > lo && b.x < hi);
      const on = balls.map(b => [b, onFlipper(f, b)]).filter(([b, c]) => c.d < 0.004);
      const multi = balls.length > 1 || this.o.reactive;
      if (S.s === 'drop') { const go = t - S.t >= S.d && t - S.t < S.d + 0.3; g.flip(f.side, go); if (t - S.t > S.d + 0.3) S.s = 'idle'; continue; }
      if (S.s === 'shot') { g.flip(f.side, true); if (t - S.t > 0.22) S.s = 'idle'; continue; }
      if (multi) { // reactive: flip when a ball reaches the sweet spot
        // 2026-12-07: only MOVING balls trigger a reactive flip. Balls that came to rest on the raised flipper used to re-trigger
        // it every 0.22 s, so the demo cradled the whole multiball forever (a headless Primeval Park game never ended; the
        // attract demo could freeze the same way). Resting balls now get the flipper dropped so they roll into the sweet spot.
        if (on.some(([b, c]) => c.u > 0.35 && Math.hypot(b.vx, b.vy) > 0.08) || coming.some(b => b.y < f.py + 0.05)) { S.s = 'shot'; S.t = t; g.flip(f.side, true); } else g.flip(f.side, false); continue; }
      if (S.s === 'idle') {
        if (on.some(([b, c]) => c.u > 0.5 && Math.hypot(b.vx, b.vy) > 0.15)) { S.s = 'shot'; S.t = t; g.flip(f.side, true); continue; }
        if (coming.length || on.some(([b, c]) => c.u <= 0.5)) { S.s = 'hold'; S.t = t; }
        g.flip(f.side, S.s === 'hold'); continue;
      }
      if (S.s === 'hold') {
        g.flip(f.side, true); const c = on[0];
        if (c && Math.hypot(c[0].vx, c[0].vy) < 0.04) { if (!S.still) S.still = t; if (t - S.still > 0.35) { S.s = 'drop'; S.t = t; S.d = this.pickDelay(i); S.still = 0; } } else S.still = 0;
        if (!c && !coming.length && t - S.t > 0.5) { S.s = 'idle'; g.flip(f.side, false); }
        if (t - S.t > 4) S.s = 'idle';
      }
    }
  }
}
function onFlipper(f, b) { const tx = f.px + Math.cos(f.a) * f.len, ty = f.py + Math.sin(f.a) * f.len, dx = tx - f.px, dy = ty - f.py; let u = ((b.x - f.px) * dx + (b.y - f.py) * dy) / (dx * dx + dy * dy); u = Math.max(0, Math.min(1, u)); const qx = f.px + dx * u, qy = f.py + dy * u, r = f.r1 + (f.r2 - f.r1) * u; return { u, d: Math.hypot(b.x - qx, b.y - qy) - r - 0.0135 }; }
/* measure which flip delay (after dropping a cradled ball) makes which shot: { L: {shot:[delays]}, R: {...} } */
export function measureShots(World, T, step = 0.004) {
  const out = { L: {}, R: {} };
  for (const side of ['L', 'R']) for (let d = 0.25; d <= 0.95; d += step) {
    const w = new World(T); const f = w.flippers[side === 'L' ? 0 : 1]; const b = w.addBall(f.px + f.sgn * 0.03, f.py + 0.04, 0, 0);
    f.on = true; for (let i = 0; i < 1900; i++) w.step(1 / 1200); f.on = false; w.takeEvents(); let t = 0, got = null;
    while (t < 2.5 && !got) { t += 1 / 1200; f.on = t >= d && t < d + 0.3; w.step(1 / 1200); if (!w.balls.includes(b)) break;
      for (const e of w.takeEvents()) { if (e.type === 'ramp') got = e.id; else if (e.type === 'saucer') got = e.id; else if (e.type === 'line' && /^orb/.test(e.id) && e.vy > 0) got = 'orbit' + e.id.slice(3); else if (e.type === 'drop') got = 'bank'; } }
    if (got) (out[side][got] = out[side][got] || []).push(+d.toFixed(3));
  }
  return out;
}
