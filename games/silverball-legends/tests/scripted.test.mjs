// Deterministic rules + physics checks (no luck involved):
//  * scripted switch events walk every table through modes, locks, multiball, jackpots, super jackpot,
//    wizard mode, extra ball, tilt, ball save and match
//  * a tunnelling soak fires thousands of fast balls around each playfield and checks the ball centre
//    never crosses a solid wall or leaves the cabinet
// Run: node games/silverball-legends/tests/scripted.test.mjs
import { World, R as BR } from '../js/physics.js';
import { TABLES } from '../js/tables.js';
import { RULES } from '../js/tablerules.js';
import { Game } from '../js/rules.js';
let fails = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fails++; };
let seed = 777; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function fresh(id) {
  const T = TABLES[id].build(); const w = new World(T); const g = new Game(TABLES[id], w, RULES[id]);
  g.start(); const b = w.ballInLane(); w.launch(b, 2.2); tick(g, 0.3); return { g, w, T };
}
function tick(g, sec) { for (let t = 0; t < sec; t += 1 / 60) { g.w.advance(1 / 60); g.update(1 / 60); } }
const ev = (g, type, id, extra) => { const b = g.w.balls[0]; g.handle(Object.assign({ type, id, ball: b && b.id }, extra)); g.update(0); };
const shot = (g, id) => { if (/^(orbit|ramp)/.test(id)) { if (id.startsWith('ramp')) ev(g, 'ramp', id); else { g.stats.orbits++; g.major(id, { id, ball: g.w.balls[0] && g.w.balls[0].id }); g.update(0); } } else if (['hyper', 'crypt', 'mouth'].includes(id)) ev(g, 'saucer', id); else if (id === 'pop') ev(g, 'bumper', 'pop1'); else if (id === 'lane') g.shot('lane', { id: 'x' }); else if (id.startsWith('spin:')) ev(g, 'spin', id.slice(5)); else if (id.startsWith('drop:')) { g.shot(id, {}); } else if (id.startsWith('target:')) ev(g, 'target', id.slice(7)); else g.shot(id, {}); };
const START = { nova: 'hyper', manor: 'crypt', park: 'mouth' };
function clearBank(g) { const bank = g.R.banks[0]; for (const s of g.w.segs) if (bank.ids.includes(s.id)) s.on = false; ev(g, 'drop', bank.ids[0]); for (let i = 0; i < 4; i++) { g.t += 0.5; g.update(0); } }
function playMode(g) { // complete the running mode with its own shots
  const m = g.running()[0]; if (!m) return false; let n = 0;
  while (g.modes[m.id].state === 'run' && n++ < 80) { const s = g.modes[m.id]; const id = m.litShots ? (s.target || m.litShots(g, s)[0]) : Object.keys(m.shots)[n % Object.keys(m.shots).length]; shot(g, id); }
  return g.modes[m.id].state === 'done';
}

for (const id of Object.keys(TABLES)) {
  console.log('== ' + TABLES[id].name);
  // ---- modes -> wizard
  { const { g } = fresh(id); let done = 0;
    for (let k = 0; k < g.R.modes.length; k++) { clearBank(g); const lit = g.modeLit > 0; shot(g, START[id]); const ran = g.running().length > 0; if (lit && ran && playMode(g)) done++; tick(g, 0.2); }
    ok(done === g.R.modes.length, `${id}: every mode can be lit, started and completed (${done}/${g.R.modes.length})`);
    ok(g.wizLit, `${id}: wizard mode is lit after all modes`); if (g.mb) g.endMB(); shot(g, START[id]); ok(!!g.wiz, `${id}: ${g.R.wizard.name} starts at ${g.R.wizard.at}`);
    tick(g, 4); ok(g.w.balls.length >= 3, `${id}: wizard adds balls (${g.w.balls.length} on the table)`);
    const s0 = g.score; shot(g, g.R.shots[0]); ok(g.score > s0, `${id}: wizard shots score`);
  }
  // ---- locks -> multiball -> jackpots -> super
  { const { g, w } = fresh(id);
    const lightAndLock = () => { if (id === 'nova') { for (const t of ['tI', 'tO', 'tN']) ev(g, 'target', t); shot(g, 'hyper'); } else if (id === 'manor') { shot(g, 'rampL'); shot(g, 'rampR'); shot(g, 'crypt'); } else { shot(g, 'rampL'); shot(g, 'rampR'); } tick(g, 0.1); };
    const need = id === 'manor' ? 3 : 2; let n = 0; while (!g.mb && n++ < need + 1) lightAndLock();
    ok(!!g.mb && n === need, `${id}: ${need} locks start ${g.mb && g.mb.name} multiball`);
    tick(g, 4); ok(w.balls.length >= 2, `${id}: multiball serves extra balls (${w.balls.length})`);
    const jp0 = g.stats.jackpots; for (let k = 0; k < (g.R.superEvery || 3); k++) { const lit = g.R.shots.concat(['orbitL', 'orbitR']).find(s => g.R.jackpotLit(g, s)); if (lit) shot(g, lit); }
    ok(g.stats.jackpots - jp0 === (g.R.superEvery || 3), `${id}: lit shots score jackpots (${g.stats.jackpots - jp0})`);
    ok(g.mb && g.mb.superLit, `${id}: super jackpot lights`); const s0 = g.stats.supers; shot(g, g.R.superShot); ok(g.stats.supers === s0 + 1, `${id}: super jackpot collected at ${g.R.superName}`);
  }
  // ---- extra ball, tilt, ball save, match, game over
  { const { g, w } = fresh(id); g.lightEB(); const lit = g.ebLit; const collect = id === 'nova' ? 'orbitR' : START[id]; shot(g, collect); ok(lit && g.extra === 1, `${id}: extra ball lights and is collected`);
    g.saveUntil = g.t + 5; const n0 = w.balls.length; w.balls.length = 0; ev(g, 'drain', 'drain'); ok(w.balls.length === 1 && !g.over && g.phase !== 'end', `${id}: ball save re-serves a drained ball`);
    tick(g, 2); for (let i = 0; i < 12 && !g.tilted; i++) { g.nudge(0.2, 0.1); g.t += 0.05; } ok(g.tilted && g.warnings === 3, `${id}: repeated nudging warns twice then TILTs`);
    ok(g.w.flippers.every(f => f.dead), `${id}: tilt kills the flippers`); const sc = g.score; g.add(1000); ok(g.score === sc, `${id}: no scoring while tilted`);
    let guard = 0; while (!g.over && guard++ < 20) { w.balls.length = 0; g.saveUntil = 0; ev(g, 'drain', 'drain'); tick(g, 4); }
    ok(g.over && g.match && typeof g.match.hit === 'boolean', `${id}: game ends with a match draw (match ${g.match && g.match.n})`);
  }
  // ---- tunnelling soak
  { const T = TABLES[id].build(); const w = new World(T); const solid = w.segs.filter(s => s.kind !== 'gate' && !s.oneway);
    const cross = (p, q, s) => { const d = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); const d1 = d(s.ax, s.ay, s.bx, s.by, p[0], p[1]), d2 = d(s.ax, s.ay, s.bx, s.by, q[0], q[1]), d3 = d(p[0], p[1], q[0], q[1], s.ax, s.ay), d4 = d(p[0], p[1], q[0], q[1], s.bx, s.by); return d1 * d2 < 0 && d3 * d4 < 0; };
    // starting spots: where balls actually travel during random play
    const spots = []; { const b = w.serve(); w.launch(b, 2.4); for (let i = 0; i < 1200 * 120; i++) { for (const f of w.flippers) f.on = Math.random() < (f.on ? 0.995 : 0.004); w.step(1 / 1200); if (!w.balls.length) { const n = w.serve(); w.launch(n, 1.6 + Math.random()); } const c = w.balls[0]; if (c && !c.rail && !c.held && !c.inLane && i % 300 === 0) spots.push([c.x, c.y]); } }
    let bad = 0, out = 0, steps = 0, first = '';
    for (let k = 0; k < 600; k++) { w.balls.length = 0; for (const s of w.segs) if (s.kind === 'drop') s.on = true; const [x, y] = spots[k % spots.length]; const a = Math.random() * 6.283, v = 1.5 + Math.random() * 3.1; const b = w.addBall(x, y, Math.cos(a) * v, Math.sin(a) * v);
      for (let i = 0; i < 1800 && w.balls.includes(b); i++) { for (const f of w.flippers) f.on = Math.random() < (f.on ? 0.99 : 0.01); const p = [b.x, b.y], wasFree = !b.rail && !b.held; w.step(1 / 1200); steps++;
        if (!wasFree || b.rail || b.held || !w.balls.includes(b)) continue; const q = [b.x, b.y];
        for (const s of solid) if (s.on !== false && cross(p, q, s)) { bad++; if (!first) first = `${s.kind || 'wall'} ${s.id || ''} (${s.ax.toFixed(3)},${s.ay.toFixed(3)})-(${s.bx.toFixed(3)},${s.by.toFixed(3)}) at ${q.map(v => v.toFixed(3))}`; }
        if (b.x < -BR || b.x > w.W + BR || b.y > w.H + BR) out++; } }
    ok(bad === 0 && out === 0, `${id}: no tunnelling through walls in ${steps.toLocaleString()} fast-ball steps (crossings ${bad}, escapes ${out}) ${first}`);
  }
}
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
