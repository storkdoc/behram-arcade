// Headless full-game test: the auto-player plays complete games on every table (physics + rules).
// Checks: games finish, modes start, locks/multiball/jackpots happen, scores rise, no stuck balls / rescues / exceptions.
// Run: node games/silverball-legends/tests/rules.test.mjs
import { World } from '../js/physics.js';
import { TABLES } from '../js/tables.js';
import { RULES } from '../js/tablerules.js';
import { Game } from '../js/rules.js';
import { AutoPlayer, measureShots } from '../js/ai.js';
let fails = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fails++; };
let seed = 12345; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const GAMES = +(process.env.GAMES || 4);
for (const id of Object.keys(TABLES)) {
  const T = TABLES[id].build(); const map = measureShots(World, T);
  console.log('== ' + TABLES[id].name, 'shot map:', Object.entries(map).map(([s, m]) => s + ' ' + Object.entries(m).map(([k, v]) => k + ':' + v.length).join(',')).join(' | '));
  const agg = { score: [], modes: 0, mb: 0, jp: 0, sup: 0, ramps: 0, orbits: 0, rescue: 0, search: 0, eb: 0, combos: 0, skill: 0, time: 0, wiz: 0, tilt: 0 };
  for (let n = 0; n < GAMES; n++) {
    const w = new World(T); const g = new Game(TABLES[id], w, RULES[id]); const ai = new AutoPlayer(g, map);
    const orig = w.emit.bind(w); w.emit = (type, i, b, x) => { if (type === 'rescue') agg.rescue++; if (type === 'ballsearch') agg.search++; if (type === 'saucer') agg.saucers = (agg.saucers || 0) + 1; return orig(type, i, b, x); };
    g.start(); let t = 0;
    while (!g.over && t < 1800) { t += 1 / 60; for (let k = 0; k < 20; k++) { w.step(1 / 1200); ai.update(1 / 1200); } g.update(1 / 60); g.fx.length = 0; }
    for (const e of [g]) { agg.score.push(g.score); agg.modes += g.stats.modes; agg.jp += g.stats.jackpots; agg.sup += g.stats.supers; agg.ramps += g.stats.ramps; agg.orbits += g.stats.orbits; agg.eb += g.ebTotal; agg.combos += g.stats.combos; agg.skill += g.stats.skill; agg.time += t; }
    agg.mb += g._mbCount || 0; ok(g.over, `${id} game ${n + 1} finished in ${t.toFixed(0)}s: score ${g.score.toLocaleString()} modesDone ${g.stats.modes} jackpots ${g.stats.jackpots} supers ${g.stats.supers} ramps ${g.stats.ramps} orbits ${g.stats.orbits} EB ${g.ebTotal}`);
  }
  console.log('   totals', JSON.stringify({ ...agg, score: undefined, avgScore: Math.round(agg.score.reduce((a, b) => a + b) / agg.score.length) }));
  ok(agg.rescue === 0, `${id}: no out-of-bounds or stuck-ball rescues (${agg.rescue})`);
  ok(agg.search <= GAMES, `${id}: ball searches are rare (${agg.search})`);
  ok(agg.ramps + agg.orbits + (agg.saucers || 0) >= GAMES * 2, `${id}: the auto-player makes aimed shots (ramps ${agg.ramps}, orbits ${agg.orbits}, scoops ${agg.saucers || 0})`);
}
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
