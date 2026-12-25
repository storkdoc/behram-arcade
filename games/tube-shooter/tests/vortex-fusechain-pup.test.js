// VORTEX Day 56 (2026-12-22): POWER-UP FROM A FUSE-CHAIN KILL OF A HOPPED FUSEBALL RISES AT ITS LIVE RAIL.
// Day 55 fixed maybeDropPup() for mid-jump fuseball kills (!e.atRim && e.jumping), but a fuseball caught in a
// neighbour's Fuse Chain blast while climbing a rail (!e.jumping) still fell back to its stale spawn e.lane.
// Checks: a hopped, non-jumping fuseball killed by a Fuse Chain drops its crystal at wrapLane(e.rail), not spawn e.lane;
// desktop 1280x800 keyboard, iPhone 14 portrait + landscape touch, 0 console errors.
//   NODE_PATH=/path/to/node_modules node games/tube-shooter/tests/vortex-fusechain-pup.test.js http://127.0.0.1:8772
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
    // Arm pupKills so the 2nd kill (the chain victim, not the root shot fuseball) triggers maybeDropPup.
    const armForSecond = () => {
      for (let g = 0; g < 80; g++) {
        const pw = V.power();
        if (pw.next - pw.kills === 2) return true;
        V.emptyField();
        V.kill(V.spawn('flipper', 6, 0.6));
      }
      return false;
    };
    for (const spawn of [2, 9, 14, 5, 11, 3, 8, 12, 0, 7, 1, 13]) {
      const armed = armForSecond(); V.emptyField(); V.setLane(0, 0);
      const idA = V.spawn('fuseball', spawn, 0.55);
      // Let A hop away from its spawn rail and settle on a different rail (not jumping, not at rim)
      let settled = null;
      for (let k = 0; k < 4000; k++) {
        V.step(1 / 120, null, true);
        const a = V.enemyList().find(x => x.id === idA);
        if (!a) break;
        if (!a.atRim && !a.jumping && a.rail !== spawn && a.z > 0.15 && a.z < 0.88) {
          settled = { rail: a.rail, z: a.z };
          break;
        }
      }
      if (!settled) { out.push({ spawn, note: 'A never hopped' }); continue; }
      // Spawn root fuseball B on the same rail and depth; wait until B is fuseOpen while A is still non-jumping & off spawn
      const idB = V.spawn('fuseball', settled.rail, settled.z);
      let rec = null;
      for (let k = 0; k < 4000 && !rec; k++) {
        const list = V.enemyList();
        const a = list.find(x => x.id === idA), b = list.find(x => x.id === idB);
        if (!a || !b) { rec = { spawn, note: 'gone' }; break; }
        const dist = Math.min(Math.abs(a.rail - b.rail), N - Math.abs(a.rail - b.rail));
        if (V.fuseOpen(idB) && !a.atRim && !a.jumping && a.rail !== spawn && Math.abs(a.z - b.z) <= 0.14 && dist <= 1) {
          const aRail = a.rail;
          V.kill(idB); // triggers fuseChain -> killEnemy(A, 'chain') -> maybeDropPup(A)
          const aDead = !V.enemyList().some(x => x.id === idA);
          const pup = V.pups()[0] ? V.pups()[0].lane : null;
          rec = { spawn, armed, aRail, aDead, pup };
        } else V.step(1 / 120, null, true);
      }
      out.push(rec || { spawn, note: 'no window' });
    }
    return { out, touch: V.state.touch };
  });

  const hits = r.out.filter(x => x.aDead && x.pup != null);
  check(hits.length >= 2, 'hopped non-jumping fuseballs killed by fuse chain that dropped a crystal: ' + hits.length + ' ' + JSON.stringify(r.out));
  check(hits.length > 0 && hits.every(x => x.pup === (x.aRail % 16)), 'every crystal rose at live rail (not stale spawn lane): ' + hits.map(x => 'spawn ' + x.spawn + ' liveRail ' + x.aRail + ' -> pup ' + x.pup).join('; '));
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
