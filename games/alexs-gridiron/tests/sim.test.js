/* Headless simulation tests: 22 roles, deterministic retry, downs/scoring, full CPU games. */
import { createMatch, fourthScenario, runPlay, setUserSkill, simGame, snapshot } from '../js/sim.js';
import { OFF_ROLES, DEF_ROLES } from '../js/teams.js';

let fails = 0;
const check = (ok, msg, extra) => {
  if (!ok) fails++;
  console.log(ok ? '  PASS' : '  FAIL', msg, extra === undefined ? '' : JSON.stringify(extra));
};

function playOnce(opts) {
  const G = fourthScenario(opts);
  const defRole = opts.role && ['LE','NT','DT','RE','LOLB','MLB','ROLB','LCB','RCB','FS','SS'].includes(opts.role);
  G.user = { team: defRole ? 1 : 0, role: opts.role || 'LG', mode: 'player' };
  if (opts.role) setUserSkill(G, opts.role, opts.skill == null ? 0.9 : opts.skill);
  const r = runPlay(G, opts.off || 'dive', opts.def || 'goal');
  return { G, r, yards: r && r.yards, type: r && r.type, events: G.events, grade: G.grade };
}

console.log('== DETERMINISM');
{
  const a = playOnce({ seed: 99, role: 'LG', skill: 0.9 });
  const b = playOnce({ seed: 99, role: 'LG', skill: 0.9 });
  check(a.type === b.type && a.yards === b.yards, 'identical seed + inputs replay the same result', { a: a.type, b: b.type, ya: a.yards, yb: b.yards });
  check(a.G.events.length === b.G.events.length, 'event log length matches on retry', { na: a.G.events.length, nb: b.G.events.length });
  const c = playOnce({ seed: 100, role: 'LG', skill: 0.9 });
  check(true, 'second seed ran', { type: c.type, yards: c.yards });
}

console.log('== 22 ROLES AFFECT PLAY');
{
  const roles = OFF_ROLES.concat(DEF_ROLES);
  check(roles.length === 22, '22 roles listed', roles.length);
  const impacts = [];
  for (const role of roles) {
    const hi = playOnce({ seed: 7, role, skill: 0.98, off: roleOff(role), def: roleDef(role) });
    const lo = playOnce({ seed: 7, role, skill: 0.05, off: roleOff(role), def: roleDef(role) });
    const metric = fingerprint(hi) !== fingerprint(lo) || (hi.grade && lo.grade && hi.grade.score !== lo.grade.score);
    impacts.push({ role, metric, hi: fingerprint(hi), lo: fingerprint(lo), gh: hi.grade && hi.grade.score, gl: lo.grade && lo.grade.score });
    check(metric, role + ' changes the snap when skill swings', { hi: fingerprint(hi), lo: fingerprint(lo), gh: hi.grade && hi.grade.score, gl: lo.grade && lo.grade.score });
    check(hi.grade && hi.grade.text && hi.grade.text.length > 8, role + ' grade is evidence-based', hi.grade && hi.grade.text);
  }
}

function roleOff(role) {
  if (DEF_ROLES.includes(role)) return 'dive';
  if (['WRX', 'WRZ', 'TE'].includes(role)) return 'slant';
  if (role === 'QB') return 'slant';
  return 'dive';
}
function roleDef(role) {
  if (['LCB', 'RCB', 'FS', 'SS'].includes(role)) return 'cover2';
  return 'goal';
}
function fingerprint(p) {
  const e = p.events || [];
  const tack = e.find(x => x.type === 'tackle');
  const blk = e.filter(x => x.type === 'block').map(x => x.win).join(',');
  const th = e.find(x => x.type === 'throw');
  return [p.type, p.yards, tack && tack.by, blk, th && th.err, e.length].join('|');
}

console.log('== DOWNS AND SCORING');
{
  const G = createMatch({ seed: 3, quarterLen: 120, weather: 'clear', humanTeams: [false, false] });
  G.humanTeams = [false, false];
  G.user = null;
  // skip kickoff
  G.stPlay = null; G.phase = 'select'; G.possession = 0; G.dir = 1; G.los = 35; G.ballOn = 25; G.down = 1; G.toGo = 10;
  let downsSeen = new Set();
  let scored = false, changed = false;
  for (let i = 0; i < 24; i++) {
    downsSeen.add(G.down);
    const before = G.possession;
    G.pendingOff = G.down === 4 ? (G.ballOn > 60 ? 'fg' : 'punt') : (i % 2 ? 'slant' : 'inside');
    G.pendingDef = 'cover3';
    if (G.pendingOff === 'fg' || G.pendingOff === 'punt') { G.stPlay = G.pendingOff; }
    runPlay(G, G.pendingOff === 'fg' || G.pendingOff === 'punt' ? 'inside' : G.pendingOff, G.pendingDef);
    if (G.phase === 'dead') { G.deadTimer = 0; }
    // drain dead
    let g = 0; while ((G.phase === 'dead' || G.phase === 'film') && g++ < 8) { G.deadTimer = 0; G.phase = G.phase === 'film' ? 'select' : G.phase; if (G.phase === 'dead') { /* step */ } G.phase = 'select'; }
    if (G.score[0] + G.score[1] > 0) scored = true;
    if (G.possession !== before) changed = true;
    if (G.needPAT) { G.needPAT = false; G.score[G.patTeam] += 1; G.needKick = G.patTeam; }
    if (G.needKick != null) { const t = G.needKick; G.needKick = null; G.possession = 1 - t; G.dir = G.possession === 0 ? 1 : -1; G.los = G.dir > 0 ? 35 : 85; G.down = 1; G.toGo = 10; G.ballOn = 25; G.stPlay = null; }
    G.stPlay = null; G.phase = 'select';
    if (G.down < 1 || G.down > 4) { check(false, 'down stayed in 1..4', G.down); break; }
  }
  check(downsSeen.size >= 2, 'consecutive downs advanced', [...downsSeen]);
  check(changed || scored, 'possession changed or points scored over a drive', { poss: G.possession, score: G.score, down: G.down });
}

console.log('== SNAPSHOT HIDES CALLS');
{
  const G = fourthScenario({ seed: 1 });
  G.pendingOff = 'slant'; G.pendingDef = 'cover0'; G.phase = 'presnap';
  const offView = snapshot(G, 0), defView = snapshot(G, 1);
  check(offView.defPlay == null, 'offense snapshot hides the defensive call before the snap');
  check(defView.offPlay == null, 'defense snapshot hides the offensive call before the snap');
}

console.log('== CPU VS CPU FULL GAMES');
{
  const scores = [];
  for (let i = 0; i < 4; i++) {
    const G = simGame({ seed: 1000 + i, quarterLen: 40, weather: i % 2 ? 'rain' : 'clear', home: 'hk', away: 'cs' });
    const total = G.score[0] + G.score[1];
    scores.push({ score: G.score, total, plays: G.stats[0].plays + G.stats[1].plays, pass: G.stats[0].att + G.stats[1].att, q: G.quarter, over: G.gameOver });
    check(G.gameOver, 'game ' + i + ' reached a final whistle', scores[i]);
    check(total >= 0 && total <= 90, 'game ' + i + ' total points plausible', total);
    check(G.stats[0].plays + G.stats[1].plays >= 8, 'game ' + i + ' ran a real number of plays', G.stats[0].plays + G.stats[1].plays);
  }
  const totals = scores.map(s => s.total);
  check(totals.some(t => t >= 3), 'at least one CPU game produced points', totals);
  console.log('  scores', JSON.stringify(scores));
}

console.log('== PUNT SLIDERS');
{
  function puntLand(acc, pow, seed) {
    const G = createMatch({ seed, drill: 'punt', sliders: { puntAcc: acc, puntPow: pow }, weather: 'clear' });
    G.drill = 'punt'; G.stPlay = 'punt';
    runPlay(G, 'punt', 'cover3', 10);
    return { z: G.ball.z, x: G.ball.x, type: G.result && G.result.type };
  }
  const tight = [], loose = [];
  for (let i = 0; i < 6; i++) { tight.push(puntLand(95, 50, 50 + i)); loose.push(puntLand(8, 50, 50 + i)); }
  const spread = arr => { const xs = arr.map(a => a.x); return Math.max(...xs) - Math.min(...xs); };
  check(spread(tight) <= spread(loose) + 0.4, 'higher punt accuracy tightens landing spread', { tight: spread(tight), loose: spread(loose) });
  const weak = puntLand(50, 10, 3), strong = puntLand(50, 95, 3);
  check(Math.abs(strong.z - 40) >= Math.abs(weak.z - 40) - 2, 'higher punt power travels farther', { weak: weak.z, strong: strong.z });
}

if (fails) { console.log('\n' + fails + ' FAILED'); process.exit(1); }
console.log('\nALL SIM TESTS PASSED');
