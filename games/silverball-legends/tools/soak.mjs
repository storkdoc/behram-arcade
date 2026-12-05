// Random-play soak: an auto-flipper plays many balls; reports switch stats, ball searches, rescues and stuck spots.
import { World, R } from '../js/physics.js';
import { TABLES } from '../js/tables.js';
import { draw } from './draw.mjs';
const name = process.argv[2] || 'nova', N = +(process.argv[3] || 60), seed0 = +(process.argv[4] || 1);
let s = seed0; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
const T = TABLES[name].build(); const stats = {}, searches = [], rescues = [], drains = { L: 0, R: 0, C: 0 }; let simT = 0; const paths = [];
for (let n = 0; n < N; n++) {
  const w = new World(T); const b = w.serve(); w.launch(b, 1.6 + Math.random() * 1.2);
  let t = 0, path = []; const fl = w.flippers;
  const plan = [null, null];
  while (t < 90 && w.balls.length) {
    t += 1 / 1200; w.step(1 / 1200);
    for (let i = 0; i < 2; i++) { const f = fl[i]; const d = Math.hypot(b.x - f.px, b.y - f.py);
      if (!plan[i] && d < 0.085 && b.vy < 0.2 && !b.rail && !b.held) plan[i] = t + Math.random() * 0.25;
      if (plan[i] && t >= plan[i]) { f.on = true; if (t > plan[i] + 0.18) { f.on = false; plan[i] = null; } } }
    if (n < 6 && ((t * 1200) | 0) % 24 === 0 && !b.rail) path.push([b.x, b.y]);
    for (const e of w.takeEvents()) { const k = e.type + ':' + e.id; stats[k] = (stats[k] || 0) + 1; if (e.type === 'ballsearch') searches.push([b.x, b.y]); if (e.type === 'rescue') rescues.push([e.x, e.y, e.id]); if (e.type === 'drain') drains[e.x < 0.17 ? 'L' : e.x > 0.33 ? 'R' : 'C']++; }
  }
  simT += t; if (n < 6) paths.push(path);
}
console.log('balls', N, 'avg ball time', (simT / N).toFixed(1) + 's', 'drains', JSON.stringify(drains));
console.log(Object.entries(stats).sort().map(([k, v]) => k + '=' + v).join('  '));
console.log('searches', searches.length, searches.slice(0, 12).map(p => p.map(v => v.toFixed(3)).join(',')).join(' | '));
console.log('rescues', rescues.length, JSON.stringify(rescues.slice(0, 8)));
draw(T, '/tmp/soak-' + name, paths, searches.map(p => [p[0], p[1], '#f00']));
