// VORTEX day 38 (2026-12-04): PULSE FAIRNESS. Checks: (1) a pulsar that finishes a flip INTO the claw's lane while its
// pulse is already live comes in cold (no death, dim lane) for the rest of that pulse, then charges with a cue on the next
// pulse and staying still dies to 'zap'; (2) sliding THROUGH a live lane (in and out within ZAP_DWELL) survives;
// (3) stopping in a live lane still dies; (4) the classic case (sitting in a charged lane) still dies.
// Desktop + iPhone 14 (+ landscape), L9 / L20 / L40, no console errors.
//   python3 -m http.server 8137   then   NODE_PATH=/path/to/node_modules node games/tube-shooter/tests/vortex-pulsefair.test.js http://localhost:8137
const { chromium, devices } = require('playwright-core');
const BASE = process.argv[2] || 'http://localhost:8137';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
let fails = 0;
const check = (ok, label, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + label, extra === undefined ? '' : JSON.stringify(extra)); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const RUN = ({ L, mode }) => {
  const V = VORTEX; window.__noWarp = true; window.__noTokens = true; window.__noPups = true; V.freeze(true); V.setLives(9);
  if (V.setAuto) V.setAuto(false);
  V.setInvincible(true); V.gotoLevel(L); V.step(4, () => V.state.state === 'play'); V.emptyField(); V.setLane(3, 0); V.step(1 / 60);
  const pl = V.playerLane(), start = mode === 'sit' ? pl : pl + 1;
  const id = V.spawn('pulsar', start, 0.3); let landed = false, flipping = false, lane = V.enemy(id).lane;
  V.setEnemy(id, { pause: 99, flipping: false, z: 0.3, spMul: 0 });
  const tick = () => { V.step(1 / 120, null, true); V.clearEShots(); const e = V.enemy(id); if (!e) return; if (flipping && !e.flipping) { flipping = false; lane = e.lane; } if (!flipping) V.setEnemy(id, { flipping: false, ft: 0, z: 0.3, lane }); };
  for (let i = 0; i < 1200 && (V.zapWarn().pulseAmt > 0 || V.zapWarn().pulsing); i++) tick();
  if (mode === 'sit') V.setInvincible(false);
  for (let i = 0; i < 1200 && !V.zapWarn().pulsing; i++) tick();          // now the pulse is live
  for (let i = 0; i < 3 && V.state.state === 'play'; i++) tick();
  V.setInvincible(false); const sp0 = V.zapSpare(), c0 = V.zapWarn().chargeCues;
  const out = { L, mode, pl, died: null, diedPhase: null, nextCue: false, crossed: 0, coldN: 0, t: 0 };
  if (mode === 'land') { flipping = true; V.setEnemy(id, { flipping: true, ft: 0.9, dir: -1 }); }
  if (mode === 'cross' || mode === 'stop') V.setLane(pl + 1, 0);
  let t = 0, pulseOver = false;
  for (let i = 0; i < 2400; i++) {
    if (V.state.state !== 'play') { out.died = V.deathKind(); out.diedPhase = pulseOver ? 'next-pulse' : 'same-pulse'; out.t = +t.toFixed(3); break; }
    tick(); t += 1 / 120; const z = V.zapWarn();
    if (mode === 'cross' && Math.abs(t - 4 / 120) < 1e-6) V.setLane(pl + 2, 0);
    if (mode === 'land' && !landed && V.enemy(id) && !V.enemy(id).flipping) { landed = true; out.landedLane = V.enemy(id).lane; }
    if (!z.pulsing && !pulseOver) { pulseOver = true; out.coldEnd = t; }
    if (pulseOver && z.chargeCues > c0) out.nextCue = true;
    if (pulseOver && z.pulsing && t - out.coldEnd > 2.5) break;
    if (mode === 'cross' && pulseOver) break;
  }
  const sp = V.zapSpare(); out.crossed = sp.crossed - sp0.crossed; out.coldN = sp.cold - sp0.cold; out.dwell = sp.dwell;
  return out;
};
async function suite(browser, label, ctxOpts) {
  console.log(`\n=== ${label} ===`); const errs = [];
  for (const L of [9, 20, 40]) for (const mode of ['land', 'cross', 'stop', 'sit']) {
    const ctx = await browser.newContext(ctxOpts), page = await ctx.newPage();
    page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', e => errs.push('pageerror: ' + e.message));
    await page.goto(BASE + '/games/tube-shooter/?debug=1', { waitUntil: 'load' }); await sleep(300);
    const r = await page.evaluate(RUN, { L, mode });
    if (mode === 'land') {
      check(r.landedLane === r.pl && r.coldN === 1, `L${L}: pulsar lands in the claw's lane mid-pulse and comes in cold`, r);
      check(r.diedPhase !== 'same-pulse', `L${L}: no death for the rest of that pulse`);
      check(r.nextCue && r.died === 'zap' && r.diedPhase === 'next-pulse', `L${L}: next pulse charges with a cue, staying dies to 'zap'`);
    } else if (mode === 'cross') check(r.died === null && r.crossed === 1, `L${L}: sliding through a live lane (4 frames at 120 Hz) survives`, r);
    else if (mode === 'stop') check(r.died === 'zap' && r.t <= 0.2, `L${L}: stopping in a live lane dies within ${r.t}s (dwell ${r.dwell})`, r);
    else check(r.died === 'zap', `L${L}: sitting in a charged lane still dies`, r);
    await ctx.close();
  }
  check(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
}
(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await suite(browser, 'desktop 1440x900', { viewport: { width: 1440, height: 900 } });
  await suite(browser, 'iPhone 14', devices['iPhone 14']);
  await suite(browser, 'iPhone 14 landscape', devices['iPhone 14 landscape']);
  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})();
