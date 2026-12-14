// VORTEX Day 47 (2026-12-13): LIVING WEB. Beat-synced cross-section rings sink down the tube (downbeat brighter, the
// claw's lane segment in the lane colour), brightening and running red with the threat-reactive music heat. Purely
// visual. Checks: rings drawn in play, the beat clock follows the scheduled music track once audio is unlocked by real
// input (key / mouse / touch), the hot tint rises with rim threats and falls back, play state untouched, ?pulse=0 and
// prefers-reduced-motion turn it off, no console errors. Desktop + iPhone 14 portrait/landscape.
//   python3 -m http.server 8137   then   NODE_PATH=/path/to/node_modules node games/tube-shooter/tests/vortex-webpulse.test.js http://localhost:8137
const { chromium, devices } = require('playwright-core');
const BASE = process.argv[2] || 'http://localhost:8137';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const SHOT = process.env.SHOT || '';
let fails = 0;
const check = (ok, label) => { console.log((ok ? 'PASS ' : 'FAIL ') + label); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function suite(browser, label, ctxOpts, unlock, qs = '', expectOn = true) {
  console.log(`\n=== ${label} ===`);
  const ctx = await browser.newContext(ctxOpts), errs = [];
  const page = await ctx.newPage();
  await page.route(/textdb\.dev|ntfy\.sh/, r => r.abort());
  page.on('console', m => { if (m.type() === 'error' && !/textdb|ntfy|ERR_FAILED/.test(m.text())) errs.push(m.text()); });
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  await page.goto(BASE + '/games/tube-shooter/' + qs, { waitUntil: 'load' }); await sleep(600);
  const E = (f, a) => page.evaluate(f, a);
  await unlock(page); await sleep(300);
  await E(() => { window.__noWarp = true; window.__noPups = true; VORTEX.freeze(true); VORTEX.gotoLevel(3); VORTEX.step(4, () => VORTEX.state.state === 'play'); VORTEX.emptyField(); VORTEX.setLane(3, 0); VORTEX.setAuto(false); VORTEX.setInvincible(true); });
  // drive frames ourselves (a loaded SwiftShader box can render < 5 real frames/s); the beat clock still runs on audio time
  const t0 = Date.now(); let nf = 0; while ((Date.now() - t0 < 2000 || nf < 8) && Date.now() - t0 < 20000) { nf++; await E(() => VORTEX.step(1 / 30)); await sleep(15); }
  let w = await E(() => VORTEX.webPulse());
  if (!expectOn) {
    check(!w.on && w.rings === 0 && w.frames === 0, `off: no rings drawn (on ${w.on}, rings ${w.rings})`);
  } else {
    check(w.on && w.frames >= 8 && w.rings >= 8, `rings drawn in play (frames ${w.frames}, rings ${w.rings})`);
    check(w.beats >= 2, `beat clock advances (${w.beats} beats in ~2 s)`);
    check(w.src === 'music', `beat clock follows the music track (${w.src})`);
    check(w.hot < 0.05, `calm tube = no hot tint (${w.hot.toFixed(2)})`);
    if (SHOT) await page.screenshot({ path: SHOT + '-calm.png' });
    const before = await E(() => { const l = VORTEX.playerLane();
      for (const d of [1, -1]) { const id = VORTEX.spawn('flipper', l + d, 0); VORTEX.setEnemy(id, { lane: (l + d + VORTEX.webInfo().n) % VORTEX.webInfo().n, z: 0, atRim: true, spawnT: 9, pause: 99, flipping: false }); }
      VORTEX.addEShot(l, 0.2); for (let i = 0; i < 40; i++) VORTEX.music(0.05); return JSON.stringify(VORTEX.enemyList()); });
    await E(() => VORTEX.step(0, null));   // one render, nothing advances
    w = await E(() => VORTEX.webPulse());
    check(w.hot > 0.7, `rim threats run the rings hot (hot ${w.hot.toFixed(2)}, heat ${w.heat.toFixed(2)})`);
    if (SHOT) await page.screenshot({ path: SHOT + '-hot.png' });
    check(await E(() => JSON.stringify(VORTEX.enemyList())) === before, 'drawing the pulse never changes play (enemies identical)');
    await E(() => { VORTEX.emptyField(); for (let i = 0; i < 120; i++) VORTEX.music(0.05); VORTEX.step(0, null); });
    w = await E(() => VORTEX.webPulse());
    check(w.hot < 0.05, `cools back down after the threat is gone (${w.hot.toFixed(2)})`);
    const r0 = await E(() => { VORTEX.setPaused(true); return VORTEX.webPulse().rings; }); await E(() => { VORTEX.step(0, null); VORTEX.step(0, null); });   // read after pausing: the live rAF loop may draw a ring between two evaluate calls
    check((await E(() => VORTEX.webPulse())).rings === r0, 'no rings while paused');
  }
  check(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}
(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  await suite(browser, 'desktop 1280x800 (keyboard unlock)', { viewport: { width: 1280, height: 800 } }, async p => { await p.keyboard.press('KeyM'); await p.keyboard.press('KeyM'); });
  await suite(browser, 'desktop 1280x800 (mouse unlock)', { viewport: { width: 1280, height: 800 } }, async p => { await p.mouse.click(640, 400); });
  await suite(browser, 'iPhone 14 portrait (touch unlock)', { ...devices['iPhone 14'] }, async p => { await p.touchscreen.tap(195, 420); });
  await suite(browser, 'iPhone 14 landscape (touch unlock)', { ...devices['iPhone 14 landscape'] }, async p => { await p.touchscreen.tap(420, 195); });
  await suite(browser, 'desktop ?pulse=0', { viewport: { width: 1280, height: 800 } }, async p => { await p.mouse.click(640, 400); }, '?pulse=0', false);
  await suite(browser, 'desktop prefers-reduced-motion', { viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }, async p => { await p.mouse.click(640, 400); }, '', false);
  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
  process.exit(fails ? 1 : 0);
})();
