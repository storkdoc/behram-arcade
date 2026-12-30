/* Headless simulation tests: 22 roles, deterministic retry, downs/scoring, full CPU games. */
import { createMatch, fourthScenario, lockAndSnap, runPlay, setInput, setUserSkill, simGame, snap, snapshot, step } from '../js/sim.js';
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

console.log('== 22 ROLES CHANGE EXPECTED RESULT');
{
  const roles = OFF_ROLES.concat(DEF_ROLES);
  check(roles.length === 22, '22 roles listed', roles.length);
  const n = 48;
  for (const role of roles) {
    const defense = DEF_ROLES.includes(role);
    const hi = roleSample(role, 0.98, n);
    const lo = roleSample(role, 0.05, n);
    const hiValue = hi.td + hi.avg;
    const loValue = lo.td + lo.avg;
    const better = defense ? hiValue < loValue - 0.8 : hiValue > loValue + 0.8;
    check(better, role + ' good play improves the expected result', { hi, lo, off: roleOff(role), def: roleDef(role) });
    check(hi.deftd === 0 && lo.deftd === 0, role + ' sample has no defensive touchdown without a counted turnover path', { hi: hi.deftd, lo: lo.deftd });
    const graded = playOnce({ seed: 7, role, skill: 0.9, off: roleOff(role), def: roleDef(role) });
    check(graded.grade && graded.grade.text && graded.grade.text.length > 8, role + ' grade is evidence-based', graded.grade && graded.grade.text);
  }
}

console.log('== FOURTH AND ONE ODDS');
{
  const calls = ['dive', 'boot', 'slant', 'sneak'];
  const defs = ['goal', 'cover0', 'cover2', 'contain'];
  const n = 40;
  const odds = {};
  for (const off of calls) {
    odds[off] = {};
    for (const def of defs) {
      let td = 0;
      for (let i = 0; i < n; i++) {
        const G = fourthScenario({ seed: 3000 + i });
        const r = runPlay(G, off, def);
        if (r && r.type === 'td') td++;
        if (r && r.type === 'deftd') check(false, off + ' vs ' + def + ' produced a defensive touchdown', r);
      }
      odds[off][def] = td;
      check(td >= 6 && td <= 38, off + ' vs ' + def + ' is a contested Fourth and One call', td + '/' + n);
    }
  }
  check(odds.sneak.goal >= 20, 'QB sneak at the one converts more often than it fails', odds.sneak);
  check(odds.dive.goal < odds.dive.cover2, 'dive is harder into a goal-line front than into Cover 2', odds.dive);
  check(odds.slant.cover0 > odds.slant.cover2, 'slant beats Cover 0 more often than Cover 2', odds.slant);
  check(odds.boot.cover0 < 40, 'boot against Cover 0 is not automatic', odds.boot);
  console.log('  odds', JSON.stringify(odds));
}

function roleSample(role, skill, n) {
  const defense = DEF_ROLES.includes(role);
  let td = 0, yards = 0, deftd = 0;
  for (let i = 0; i < n; i++) {
    const G = fourthScenario({ seed: 7000 + i });
    G.user = { team: defense ? 1 : 0, role, mode: 'player' };
    setUserSkill(G, role, skill);
    const r = runPlay(G, roleOff(role), roleDef(role));
    if (r && r.type === 'td') td++;
    if (r && r.type === 'deftd') deftd++;
    yards += (r && r.yards) || 0;
  }
  return { td, deftd, avg: +(yards / n).toFixed(2) };
}

function roleOff(role) {
  if (['TE', 'SS'].includes(role)) return 'boot';
  if (['QB', 'WRX', 'WRZ', 'LCB', 'RCB', 'FS'].includes(role)) return 'slant';
  if (role === 'HB') return 'inside';
  return 'dive';
}
function roleDef(role) {
  if (['QB', 'WRX', 'WRZ', 'TE', 'LCB', 'RCB', 'FS', 'SS'].includes(role)) return 'cover2';
  return 'goal';
}

function actionSample(role, mode, n) {
  const defense = DEF_ROLES.includes(role);
  let td = 0, yards = 0;
  for (let i = 0; i < n; i++) {
    const G = fourthScenario({ seed: 9600 + i });
    G.user = { team: defense ? 1 : 0, role, mode: 'player' };
    setUserSkill(G, role, 0.72);
    G.pendingOff = roleOff(role); G.pendingDef = roleDef(role);
    lockAndSnap(G); snap(G);
    while (G.phase === 'live' && G.playTime < 6) {
      setInput(G, 0, actionInput(G, role, mode));
      step(G);
    }
    if (G.result && G.result.type === 'td') td++;
    yards += (G.result && G.result.yards) || 0;
  }
  return { td, avg: +(yards / n).toFixed(2) };
}

function actionInput(G, role, mode) {
  const defense = DEF_ROLES.includes(role);
  const p = G.players.find(q => q.role === role && q.team === (defense ? 1 : 0));
  if (!p || mode === 'bad') return { mx: 0, mz: defense ? G.dir : -G.dir, sprint: false, act: false, aim: 0 };
  if (role === 'QB') return { mx: 0, mz: 0, sprint: false, act: G.playTime > 1.26 && G.playTime < 1.36, aim: 0 };
  if (['LT', 'LG', 'C', 'RG', 'RT'].includes(role)) return { mx: 0, mz: 0, sprint: false, act: true, aim: 0 };
  if (p.hasBall) return { mx: 0, mz: G.dir, sprint: true, act: G.playTime > 0.55, aim: 0 };
  if (!defense) return { mx: 0, mz: 0, sprint: false, act: true, aim: 0 };
  const manRole = { LCB: 'WRX', RCB: 'WRZ', SS: 'TE', FS: 'WRX', MLB: 'HB', LOLB: 'FB', ROLB: 'TE' }[role];
  const man = manRole ? G.players.find(q => q.role === manRole && q.side === 'off') : null;
  const car = G.ball.carrier >= 0 ? G.players[G.ball.carrier] : null;
  const runner = car && car.side === 'off' && (car.role !== 'QB' || (G.offPlay && G.offPlay.sneak)) ? car : null;
  let tgt = man || runner;
  if (G.offPlay && G.offPlay.type === 'run') tgt = runner || G.players.find(q => q.role === (G.offPlay.carrier || 'FB') && q.side === 'off') || man;
  else if (G.ball.thrown) tgt = G.players[G.ball.target] || runner || man;
  if (!tgt) return { mx: 0, mz: -G.dir, sprint: true, act: true, aim: 0 };
  return {
    mx: Math.max(-1, Math.min(1, (tgt.x - p.x) * 0.8)),
    mz: Math.max(-1, Math.min(1, (tgt.z - p.z) * 0.8)),
    sprint: true,
    act: true,
    aim: 0,
  };
}
console.log('== PLAYER ACTION CHANGES THE SNAP');
{
  const roles = OFF_ROLES.concat(DEF_ROLES);
  const n = 28;
  for (const role of roles) {
    const good = actionSample(role, 'good', n);
    const bad = actionSample(role, 'bad', n);
    const defense = DEF_ROLES.includes(role);
    const goodValue = good.td + good.avg;
    const badValue = bad.td + bad.avg;
    const better = defense ? goodValue < badValue - 0.8 : goodValue > badValue + 0.8;
    check(better, role + ' good action improves the expected result', { good, bad, off: roleOff(role), def: roleDef(role) });
  }
}

console.log('== OPEN FIELD FOOTBALL');
{
  function openSample(off, def, n) {
    let yards = 0, comps = 0, max = -99;
    const types = {};
    for (let i = 0; i < n; i++) {
      const G = createMatch({ seed: 4100 + i, weather: 'clear', humanTeams: [false, false] });
      G.stPlay = null; G.phase = 'select'; G.possession = 0; G.dir = 1;
      G.los = 40; G.ballOn = 30; G.down = 1; G.toGo = 10; G.user = null;
      const r = runPlay(G, off, def);
      const y = (r && r.yards) || 0;
      yards += y; if (y > max) max = y;
      types[r.type] = (types[r.type] || 0) + 1;
      if (r && (r.type === 'tackle' || r.type === 'td')) comps++;
    }
    return { avg: +(yards / n).toFixed(2), max, comps, types };
  }
  const inside = openSample('inside', 'cover3', 24);
  const curl = openSample('curl', 'cover3', 24);
  const post = openSample('post', 'cover3', 24);
  check(inside.avg >= 2.5 && inside.avg <= 7.5 && inside.max >= 5, 'inside zone gains ordinary open-field yards', inside);
  check(curl.comps >= 8 && curl.avg >= 3, 'curl can be completed in the open field', curl);
  check(post.comps >= 8 && post.avg >= 8, 'post can be completed in the open field', post);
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
