// Fine sweep of flip timing from a cradle and from a live inlane feed; prints how many ms of timing window make each shot.
import { World } from '../js/physics.js';
import { TABLES } from '../js/tables.js';
const name = process.argv[2] || 'nova';
const T = TABLES[name].build();
function first(side, d, mode) {
  const w = new World(T); const st = side === 'L' ? T.inL : T.inR; const f0 = w.flippers[side === 'L' ? 0 : 1]; const b = mode === 'cradle' ? w.addBall(f0.px + (side === 'L' ? 0.03 : -0.03), f0.py + 0.04, 0, 0) : w.addBall(st[0], st[1], 0, -0.25);
  const f = w.flippers[side === 'L' ? 0 : 1]; let t = 0;
  if (mode === 'cradle') { f.on = true; for (let i = 0; i < 1200 * 1.6; i++) w.step(1 / 1200); f.on = false; }
  const got = [];
  while (t < 2.5) { t += 1 / 1200; f.on = t >= d && t < d + 0.35; w.step(1 / 1200); if (!w.balls.includes(b)) break;
    for (const e of w.takeEvents()) {
      if (e.type === 'ramp') got.push('RAMP:' + e.id); else if (e.type === 'rampfail') got.push('rampfail:' + e.id);
      else if (e.type === 'line' && /^orb/.test(e.id) && e.vy > 0 && !got.length) got.push('ORBIT-UP:' + e.id);
      else if (e.type === 'saucer') got.push('SCOOP:' + e.id); else if (e.type === 'drop' || e.type === 'target') got.push(e.type + ':' + e.id); else if (e.type === 'spin') {} }
    if (got.length) break; }
  return got[0] || '-';
}
for (const mode of ['cradle', 'live']) for (const side of ['L', 'R']) {
  const win = {}; const step = 0.003;
  for (let d = mode === 'cradle' ? 0.25 : 0.05; d <= (mode === 'cradle' ? 0.95 : 0.7); d += step) { const r = first(side, d, mode); win[r] = (win[r] || 0) + step * 1000; }
  console.log(mode.padEnd(6), side, Object.entries(win).filter(([k]) => k !== '-').sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + v.toFixed(0) + 'ms').join(' | '));
}
