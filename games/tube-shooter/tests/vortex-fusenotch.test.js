// VORTEX 2026-12-11: FUSE NOTCH. A settled rim fuseball makes the lanes on both sides of its rail lethal; the claw now
// stops at the rail in front of such a lane (soft detent, 'notch' cue, red rail flash) instead of overshooting into it.
// (1) a real key tap / short press stops at the rail and the claw lives; (2) keep holding the key past FUSE_NOTCH s and
// it goes through (and dies: nothing is a wall); (3) a fast mouse/touch-style aim flick past the fuseball stops at the
// rail; (4) leaving a lethal lane is never held; (5) JUMP (airborne) is never held; (6) ?notch=0 restores the old
// overshoot. Desktop (real keyboard), iPhone 14 (+ landscape, key hook), no console errors.
//   python3 -m http.server 8137   then   NODE_PATH=/path/to/node_modules node games/tube-shooter/tests/vortex-fusenotch.test.js http://localhost:8137
const { chromium, devices } = require('playwright-core');
const BASE = process.argv[2] || 'http://localhost:8137';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
let fails = 0;
const check = (ok, label) => { console.log((ok ? 'PASS ' : 'FAIL ') + label); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function suite(browser, label, ctxOpts, realKeys, qs = '') {
  console.log(`\n=== ${label} ===`);
  const ctx = await browser.newContext(ctxOpts), page = await ctx.newPage(), errs = [];
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  await page.goto(BASE + '/games/tube-shooter/?debug=1' + qs, { waitUntil: 'load' }); await sleep(500);
  await page.evaluate(() => { window.__noWarp = true; window.__noTokens = true; window.__noPups = true; VORTEX.freeze(true); VORTEX.setLives(9); VORTEX.gotoLevel(6); VORTEX.step(4, () => VORTEX.state.state === 'play'); });
  const fresh = () => page.evaluate(() => {
    VORTEX.setInvincible(false); VORTEX.setLives(9);
    for (const k of ['ArrowLeft', 'ArrowRight']) VORTEX.key(k, false);
    if (VORTEX.state.state !== 'play') { VORTEX.step(8, () => VORTEX.state.state === 'play'); }
    for (const e of VORTEX.enemyList()) VORTEX.setEnemy(e.id, { dead: true }); VORTEX.emptyField(); VORTEX.setLane(3, 0); VORTEX.step(1 / 60);
  });
  await page.evaluate(() => {
    window.__fd = () => { const d = VORTEX.fuseDeaths(); return d.arrive + d.chase + d.rimjump; };
    // a settled rim fuseball on `rail` that stays put (no hop, no drop)
    window.__rim = (rail, age = 9) => { const id = VORTEX.spawn('fuseball', ((rail % 16) + 16) % 16, 0); VORTEX.setEnemy(id, { rail, z: 0, atRim: true, jumping: false, rimAge: age, rimTimer: 99, pause: 99, dropping: false, rimHops: 0, mdir: 1 }); return id; };
    window.__hold = (id, s, fn) => { for (let i = 0; i < Math.round(s * 120); i++) { VORTEX.setEnemy(id, { rimTimer: 99, pause: 99 }); if (fn) fn(); VORTEX.step(1 / 120, null, i % 8 !== 0); } };   // render every 8th step (fast under SwiftShader)
  });
  const on = await page.evaluate(() => VORTEX.fuseNotch().on);
  // 1. ArrowLeft = toward the higher lane. Fuseball on rail pl+2: lane pl+1 is lethal, lane pl is safe.
  await fresh();
  let id = await page.evaluate(() => { const pl = VORTEX.playerLane(); window.__pl = pl; window.__n0 = VORTEX.fuseNotch(); window.__d0 = window.__fd(); return window.__rim(pl + 2); });
  if (realKeys) { for (let i = 0; i < 4; i++) { await page.keyboard.down('ArrowLeft'); await page.evaluate(id => window.__hold(id, 1 / 60), id); await page.keyboard.up('ArrowLeft'); await page.evaluate(id => window.__hold(id, 0.06), id); } }   // the sim is frozen: hold each tap for one step
  else await page.evaluate(id => { for (let i = 0; i < 4; i++) { VORTEX.key('ArrowLeft', true); window.__hold(id, 1 / 60); VORTEX.key('ArrowLeft', false); window.__hold(id, 0.06); } }, id);
  let r = await page.evaluate(id => { window.__hold(id, 0.4); const n = VORTEX.fuseNotch(); return { lane: VORTEX.playerLane(), pl: window.__pl, pos: +VORTEX.state.pos.toFixed(3), died: window.__fd() - window.__d0, alive: VORTEX.state.state === 'play', holds: n.holds - window.__n0.holds, through: n.through - window.__n0.through }; }, id);
  if (on) check(r.lane === r.pl && r.died === 0 && r.alive && r.holds >= 1 && r.through === 0 && r.pos > r.pl + 0.9, `${realKeys ? 'real ' : ''}key taps stop at the rail before the fuseball's lane (${JSON.stringify(r)})`);
  else check(r.died === 1 && r.holds === 0, `?notch=0: key taps walk into the fuseball as before (${JSON.stringify(r)})`);
  // 2. holding the key pushes through after FUSE_NOTCH s
  if (on) {
    await fresh();
    id = await page.evaluate(() => { const pl = VORTEX.playerLane(); window.__pl = pl; window.__n0 = VORTEX.fuseNotch(); window.__d0 = window.__fd(); return window.__rim(pl + 2); });
    r = await page.evaluate(id => { let t = 0, holdT = -1, crossT = -1; VORTEX.key('ArrowLeft', true);
      for (let i = 0; i < 120 && window.__fd() === window.__d0; i++) { window.__hold(id, 1 / 120); t += 1 / 120; const n = VORTEX.fuseNotch(); if (holdT < 0 && n.holds > window.__n0.holds) holdT = t; if (crossT < 0 && VORTEX.playerLane() !== window.__pl) crossT = t; }
      VORTEX.key('ArrowLeft', false); const n = VORTEX.fuseNotch(); return { holdT: +holdT.toFixed(3), crossT: +crossT.toFixed(3), hold: n.hold, through: n.through - window.__n0.through, died: window.__fd() - window.__d0 }; }, id);
    check(r.holdT > 0 && r.crossT - r.holdT >= r.hold - 0.02 && r.through === 1 && r.died === 1, `holding the key pushes through after ${r.hold}s and the fuseball still kills (${JSON.stringify(r)})`);
    await page.evaluate(() => VORTEX.step(8, () => VORTEX.state.state === 'play'));
    // 3. mouse/touch absolute aim flicked 3 lanes past the fuseball stops at the rail; a still pointer stays stopped
    await fresh();
    id = await page.evaluate(() => { const pl = VORTEX.playerLane(); window.__pl = pl; window.__n0 = VORTEX.fuseNotch(); window.__d0 = window.__fd(); return window.__rim(pl + 2); });
    r = await page.evaluate(id => { VORTEX.aimTo(window.__pl + 4.5); window.__hold(id, 0.6); const n = VORTEX.fuseNotch(); return { lane: VORTEX.playerLane(), pl: window.__pl, died: window.__fd() - window.__d0, holds: n.holds - window.__n0.holds }; }, id);
    check(r.lane === r.pl && r.died === 0 && r.holds === 1, `an aim flick past the fuseball stops at the rail and stays (${JSON.stringify(r)})`);
    r = await page.evaluate(id => { let c = window.__pl + 1; window.__hold(id, 0.5, () => { c += 0.06; VORTEX.aimTo(c); }); return { lane: VORTEX.playerLane(), pl: window.__pl, died: window.__fd() - window.__d0 }; }, id);
    check(r.died === 1, `a pointer that keeps moving that way goes through (${JSON.stringify(r)})`);
    await page.evaluate(() => VORTEX.step(8, () => VORTEX.state.state === 'play'));
    // 4. escaping: a fuseball still landing on the claw's left rail; moving away (through the other lethal lane) is free
    await fresh();
    id = await page.evaluate(() => { const pl = VORTEX.playerLane(); window.__pl = pl; window.__n0 = VORTEX.fuseNotch(); window.__d0 = window.__fd(); return window.__rim(pl + 1, -1.5); });
    r = await page.evaluate(id => { VORTEX.key('ArrowLeft', true); window.__hold(id, 0.35); VORTEX.key('ArrowLeft', false); window.__hold(id, 0.3); const n = VORTEX.fuseNotch(); return { lane: VORTEX.playerLane(), pl: window.__pl, holds: n.holds - window.__n0.holds, died: window.__fd() - window.__d0 }; }, id);
    check(r.holds === 0 && r.died === 0 && r.lane !== r.pl, `leaving a lethal lane is never held (${JSON.stringify(r)})`);
    // 5. airborne: JUMP over is never held
    await fresh();
    id = await page.evaluate(() => { const pl = VORTEX.playerLane(); window.__pl = pl; window.__n0 = VORTEX.fuseNotch(); const l = VORTEX.playerLane(); VORTEX.dropPup(l, 0.02); VORTEX.step(0.3); VORTEX.dropPup(l, 0.02); VORTEX.step(0.3); VORTEX.setLane(window.__pl, 0); VORTEX.step(0.05); return window.__rim(pl + 2); });
    r = await page.evaluate(id => { const j = VORTEX.jump(); if (!j.has) return { skip: true }; VORTEX.doJump(); window.__hold(id, 0.05); VORTEX.aimTo(window.__pl + 1.5); window.__hold(id, 0.12); const n = VORTEX.fuseNotch(); return { air: VORTEX.jump().air, lane: VORTEX.playerLane(), pl: window.__pl, holds: n.holds - window.__n0.holds }; }, id);
    check(r.skip || (r.holds === 0 && r.lane === r.pl + 1), `an airborne claw is never held (${JSON.stringify(r)})`);
  }
  check(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}
(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    await suite(browser, 'desktop 1440x900 (real keyboard)', { viewport: { width: 1440, height: 900 } }, true);
    await suite(browser, 'iPhone 14', devices['iPhone 14'], false);
    await suite(browser, 'iPhone 14 landscape', devices['iPhone 14 landscape'], false);
    await suite(browser, 'desktop ?notch=0', { viewport: { width: 1440, height: 900 } }, true, '&notch=0');
  } finally { await browser.close(); }
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})();
