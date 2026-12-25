// VORTEX Day 55 (2026-12-21): POWER-UP FROM A FUSEBALL KILL RISES IN THE LANE OF THE KILL.
// A fuseball's e.lane is its spawn rail and never follows its hops, so a crystal dropped by a mid-jump fuseball kill used to
// rise in the spawn lane, often far from where the fuseball died. Now it rises in the lane the fuseball was crossing.
// Checks: fuseballs killed mid-jump (the shot-kill path) drop the crystal in the lane they were crossing (including ones
// that hopped away from their spawn rail); a plain flipper kill still drops it in its own lane; no console errors.
// Desktop 1280x800 keyboard, iPhone 14 portrait + landscape touch.
//   python3 -m http.server 8137   then   NODE_PATH=/path/to/node_modules node games/tube-shooter/tests/vortex-fusepup.test.js http://localhost:8137
const { chromium, devices } = require('playwright-core');
const BASE = process.argv[2] || 'http://localhost:8137';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
let fails = 0;
const check = (ok, label) => { console.log((ok ? 'PASS ' : 'FAIL ') + label); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function suite(browser, label, ctxOpts, touch) {
  console.log('\n=== ' + label + ' ===');
  const ctx = await browser.newContext(ctxOpts), page = await ctx.newPage(), errs = [];
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  await page.goto(BASE + '/games/tube-shooter/?debug=1&huntfuse=0', { waitUntil: 'load' }); await sleep(500);
  if (touch) { const v = page.viewportSize(); await page.touchscreen.tap(v.width / 2, v.height * 0.3); } else await page.keyboard.press('KeyZ');
  await sleep(300);
  const r = await page.evaluate(() => {
    const V = VORTEX, N = 16, out = [];
    window.__noWarp = true; window.__noTokens = true; V.freeze(true); V.setLives(9); V.gotoLevel(7); V.step(4, () => V.state.state === 'play'); V.setInvincible(true); V.setAuto(false);
    const arm = () => { for (let g = 0; g < 60; g++) { const pw = V.power(); if (pw.kills === pw.next - 1) return true; V.emptyField(); V.kill(V.spawn('flipper', 6, 0.6)); } return false; };
    for (const spawn of [2, 9, 14, 5, 11, 3, 8, 12, 0, 7]) {
      const armed = arm(); V.emptyField(); V.setLane(0, 0);
      const id = V.spawn('fuseball', spawn, 0.6);
      for (let k = 0; k < 700; k++) V.step(1 / 120, null, true);
      let rec = null;
      for (let k = 0; k < 5000 && !rec; k++) {
        const el = V.enemyList().find(x => x.id === id);
        if (!el) { rec = { spawn, note: 'gone' }; break; }
        if (V.fuseOpen(id)) {
          let open = -1;   // the lane the fuseball is crossing is the only lane a shot can hit it in
          for (let l = 0; l < N; l++) { V.setLane(l, 0); if (V.laneHasTarget(l)) { open = l; break; } }
          V.kill(id);   // same killEnemy(e, byShot=true) path a player shot takes
          const killed = !V.enemyList().some(x => x.id === id);
          rec = { spawn, armed, rail: el.rail, open, killed, pup: V.pups()[0] ? V.pups()[0].lane : null };
        } else V.step(1 / 120, null, true);
      }
      out.push(rec || { spawn, note: 'never open' });
    }
    arm(); V.emptyField(); V.kill(V.spawn('flipper', 4, 0.6));
    return { out, flip: V.pups()[0] ? V.pups()[0].lane : null, touch: V.state.touch };
  });
  const moved = r.out.filter(x => x.killed && x.pup != null);
  const hopped = moved.filter(x => x.rail !== x.spawn);
  check(moved.length >= 3, 'fuseball kills that dropped a crystal: ' + moved.length + ' ' + JSON.stringify(r.out));
  check(moved.length > 0 && moved.every(x => x.pup === x.open), 'every crystal rose in the lane the fuseball was crossing: ' + moved.map(x => 'spawn ' + x.spawn + ' rail ' + x.rail + ' lane ' + x.open + ' -> pup ' + x.pup).join('; '));
  check(hopped.length >= 1, 'at least one killed fuseball had hopped away from its spawn rail (' + hopped.length + ')');
  check(r.flip === 4, 'flipper kill still drops the crystal in its own lane (' + r.flip + ')');
  if (touch) check(r.touch, 'touch controls active on this device');
  check(errs.length === 0, 'no console errors ' + errs.slice(0, 3).join(' | '));
  await ctx.close();
}
(async () => {
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  await suite(b, 'desktop 1280x800 keyboard', { viewport: { width: 1280, height: 800 } }, false);
  await suite(b, 'iPhone 14 portrait touch', { ...devices['iPhone 14'] }, true);
  await suite(b, 'iPhone 14 landscape touch', { ...devices['iPhone 14 landscape'] }, true);
  await b.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('ERR', e.stack); process.exit(1); });
