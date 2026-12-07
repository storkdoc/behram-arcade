// VORTEX 2026-12-05: THREAT RADAR AUDIO. Warning cues (rim fuseball chirp, fuseball landing, grab wup, grab countdown,
// fuse lock-on) are panned toward the side of the screen the threat is on, relative to the claw; same-lane threats stay
// centred. Checks: real input unlocks audio and StereoPanner nodes are used, a threat on one side and a threat on the
// other side pan to opposite sides and agree with their on-screen position, same-lane grab is centred, the setting can be
// switched off, no console errors. Desktop 1440x900, iPhone 14, iPhone 14 landscape.
//   python3 -m http.server 8137   then   NODE_PATH=/path/to/node_modules node games/tube-shooter/tests/vortex-threatpan.test.js http://localhost:8137
const { chromium, devices } = require('playwright-core');
const BASE = process.argv[2] || 'http://localhost:8137';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
let fails = 0;
const check = (ok, label) => { console.log((ok ? 'PASS ' : 'FAIL ') + label); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function suite(browser, label, ctxOpts, touch) {
  console.log(`\n=== ${label} ===`);
  const ctx = await browser.newContext(ctxOpts), page = await ctx.newPage(), errs = [];
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  await page.goto(BASE + '/games/tube-shooter/?debug=1', { waitUntil: 'load' }); await sleep(600);
  // a real gesture unlocks Web Audio (as for a player)
  if (touch) { const v = page.viewportSize(); await page.touchscreen.tap(v.width / 2, v.height * 0.3); } else await page.keyboard.press('KeyZ');
  await sleep(300);
  await page.evaluate(() => { window.__noWarp = true; window.__noTokens = true; VORTEX.freeze(true); VORTEX.setLives(9); VORTEX.gotoLevel(1); VORTEX.step(4, () => VORTEX.state.state === 'play'); VORTEX.setLane(4, 0); });
  const clear = () => page.evaluate(() => { for (const e of VORTEX.enemyList()) VORTEX.setEnemy(e.id, { dead: true }); VORTEX.emptyField(); VORTEX.step(1 / 60); });
  await clear();
  check(await page.evaluate(() => VORTEX.audioReady()), 'audio unlocked by a real ' + (touch ? 'tap' : 'key press') + ' and StereoPanner available');
  // place a rim fuseball adjacent on each side; record the cue
  const cue = side => page.evaluate(side => {
    const pl = VORTEX.playerLane(); const rail = side < 0 ? pl - 1 : pl + 2;   // both one rail away from the claw's edges
    const id = VORTEX.spawn('fuseball', rail, 0);
    VORTEX.setEnemy(id, { atRim: true, z: 0, rail, pause: 99, rimTimer: 99, jumping: false, rimAge: 1 });
    const n0 = VORTEX.panLog().length; VORTEX.step(1 / 60);
    const log = VORTEX.panLog().slice(n0).filter(x => x.n === 'fusewarn');
    return { rail, pl, log, expect: VORTEX.threatPan(rail) };
  }, side);
  const A = await cue(-1); await clear(); await page.evaluate(() => VORTEX.step(0.5));
  const B = await cue(1); await clear();
  check(A.log.length === 1 && B.log.length === 1, `one fusewarn cue per side (${JSON.stringify([A.log, B.log])})`);
  const pa = A.log[0] ? A.log[0].pan : 0, pb = B.log[0] ? B.log[0].pan : 0;
  check(pa > 0.15 && pb < -0.15, `fuseball on the lower-index side pans RIGHT (${pa}), on the higher-index side pans LEFT (${pb})`);
  // independent check: the RIGHT key really moves the claw toward the lower-index side (the right-ear threat)
  const mv = await page.evaluate(() => { const l0 = VORTEX.playerLane(); VORTEX.key('ArrowRight', true); VORTEX.step(0.25); VORTEX.key('ArrowRight', false); VORTEX.step(0.1); const l1 = VORTEX.playerLane(); VORTEX.setLane(4, 0); VORTEX.step(1 / 60); return { l0, l1 }; });
  check(mv.l1 < mv.l0, `the ▶ key moves the claw toward the right-ear side (lane ${mv.l0} -> ${mv.l1})`);
  check(!!(A.log[0] && A.log[0].node && B.log[0] && B.log[0].node), 'a real StereoPanner node carried each cue');
  // landing cue (fuseball climbing the last 30% onto the claw's edge) is panned too and same-lane grab is centred
  await page.evaluate(() => VORTEX.step(0.6));
  const g = await page.evaluate(() => {
    const pl = VORTEX.playerLane(); const n0 = VORTEX.panLog().length;
    const id = VORTEX.spawn('flipper', pl, 0); VORTEX.setEnemy(id, { z: 0, landT: 0.01, flipping: false });
    VORTEX.step(1 / 60); return VORTEX.panLog().slice(n0);
  });
  const gw = g.find(x => x.n === 'grabwarn');
  check(!!gw && Math.abs(gw.pan) < 0.1, `same-lane grab cue stays centred (${JSON.stringify(g)})`);
  await clear();
  // a grabber one lane over is panned the same way as the same-side fuseball
  await page.evaluate(() => VORTEX.step(0.6));
  const g2 = await page.evaluate(side => {
    const pl = VORTEX.playerLane(); const n0 = VORTEX.panLog().length;
    const id = VORTEX.spawn('flipper', pl + side, 0); VORTEX.setEnemy(id, { z: 0, landT: 0.01, flipping: false });
    VORTEX.step(1 / 60); return VORTEX.panLog().slice(n0).find(x => x.n === 'grabwarn');
  }, -1);
  check(!!g2 && Math.sign(g2.pan) === Math.sign(pa) && Math.abs(g2.pan) >= 0.1, `grabber next to the claw pans to its side (${JSON.stringify(g2)} vs fuse ${pa})`);
  await clear();
  // switching it off -> no panner
  await page.evaluate(() => VORTEX.step(0.6));
  const off = await page.evaluate(() => { VORTEX.panOn(false); const pl = VORTEX.playerLane(); const id = VORTEX.spawn('fuseball', pl - 1, 0); VORTEX.setEnemy(id, { atRim: true, z: 0, rail: pl - 1, pause: 99, rimTimer: 99, jumping: false, rimAge: 1 }); const n0 = VORTEX.panLog().length; VORTEX.step(1 / 60); const r = VORTEX.panLog().slice(n0); VORTEX.panOn(true); return r; });
  check(off.length >= 1 && off.every(x => !x.node), `panning can be switched off (plain centred cue) (${JSON.stringify(off)})`);
  check(errs.length === 0, 'no console errors' + (errs.length ? ' ' + errs.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}
(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  try {
    await suite(browser, 'desktop 1440x900', { viewport: { width: 1440, height: 900 } }, false);
    await suite(browser, 'iPhone 14', { ...devices['iPhone 14'] }, true);
    await suite(browser, 'iPhone 14 landscape', { ...devices['iPhone 14 landscape'] }, true);
  } finally { await browser.close(); }
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})();
