import { World, R } from '../js/physics.js';
import { draw } from './draw.mjs';
const name = process.argv[2] || 'bare', side = process.argv[3] || 'L', mode = process.argv[4] || 'cradle';
const mod = await import('../js/tables.js').catch(e => (console.log(e.message), null));
let T;
if (mod && mod.TABLES && mod.TABLES[name]) T = mod.TABLES[name].build(); else {
  const { Builder, standardFrame } = await import('../js/layout.js'); const B = new Builder(0.52, 1.07); const F = standardFrame(B, {}); T = B.build({ plunger: { x: F.LANE + 0.017, y: 0.06 }, G: 1.25, inL: F.inL, inR: F.inR });
}
export function shoot(T, side, d, mode) {
  const w = new World(T); const st = side === 'L' ? T.inL : T.inR; const f0 = w.flippers[side === 'L' ? 0 : 1]; const b = mode === 'cradle' ? w.addBall(f0.px + (side === 'L' ? 0.03 : -0.03), f0.py + 0.04, 0, 0) : w.addBall(st[0], st[1], 0, -0.25);
  const f = w.flippers[side === 'L' ? 0 : 1];
  let t = 0, path = [], evs = [], cross = null, tf;
  if (mode === 'cradle') { f.on = true; for (let i = 0; i < 1200 * 1.6; i++) w.step(1 / 1200); f.on = false; tf = d; } else tf = d;
  while (t < 2.4) { t += 1 / 1200; if (t >= tf && t < tf + 0.35) f.on = true; else f.on = false; w.step(1 / 1200);
    if (!w.balls.includes(b) || b.held) break; if (((t * 1200) | 0) % 10 === 0) path.push([b.x, b.y]); if (!cross && b.y > 0.5 && !b.rail) cross = [b.x, (Math.atan2(b.vy, b.vx) * 180 / Math.PI), Math.hypot(b.vx, b.vy)];
    for (const e of w.takeEvents()) if (!/flipperhit|rubber|post|clack|line/.test(e.type) || (e.type === 'line' && !/^(in|out)/.test(e.id))) evs.push(e.type + ':' + e.id); }
  return { path, evs: [...new Set(evs)], cross };
}
if (process.argv[1].endsWith('shots.mjs')) {
  const paths = [], lines = [];
  for (let d = +(process.env.D0||0); d <= +(process.env.D1||0.7); d += +(process.env.DS||0.025)) { const r = shoot(T, side, d, mode); paths.push(r.path); lines.push(d.toFixed(3) + ' ' + (r.cross ? `x=${r.cross[0].toFixed(3)} ang=${r.cross[1].toFixed(0)} v=${r.cross[2].toFixed(2)}` : '-') + ' ' + r.evs.join(' ')); }
  console.log(lines.join('\n'));
  draw(T, '/tmp/sb-' + name + '-' + side + '-' + mode, paths);
}
