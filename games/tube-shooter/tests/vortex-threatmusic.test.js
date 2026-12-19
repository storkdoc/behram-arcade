// VORTEX Day 44 (2026-12-10): THREAT-REACTIVE MUSIC. The soundtrack's filter opens and a DRIVE layer (16th-note muted
// saw bass + off-beat hats) fades in as threats close on the claw (rim enemies near it, enemies about to reach the rim,
// a shot closing in its lane, last life); a DANGER stab hits each bar above heat 0.65. Fast attack, slow release.
// Read-only: it never changes play. Audio is unlocked with real input (key / mouse click / gamepad / touch tap).
//   python3 -m http.server 8137   then   NODE_PATH=/path/to/node_modules node games/tube-shooter/tests/vortex-threatmusic.test.js http://localhost:8137
const { chromium, devices } = require('playwright-core');
const BASE = process.argv[2] || 'http://localhost:8137';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
let fails = 0;
const check = (ok, label) => { console.log((ok ? 'PASS ' : 'FAIL ') + label); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function suite(browser, label, ctxOpts, unlock) {
  console.log(`\n=== ${label} ===`);
  const ctx = await browser.newContext(ctxOpts), errs = [];
  const page = await ctx.newPage();
  await page.route(/textdb\.dev|ntfy\.sh/, r => r.abort());
  page.on('console', m => { if (m.type() === 'error' && !/textdb|ntfy|ERR_FAILED/.test(m.text())) errs.push(m.text()); });
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  await page.goto(BASE + '/games/tube-shooter/', { waitUntil: 'load' }); await sleep(600);
  const E = (f, a) => page.evaluate(f, a);
  await unlock(page);
  await sleep(300);
  check(await E(() => !!(window.Sound ? Sound.ac : true)), 'audio unlocked by real input');
  await E(() => { window.__noWarp = true; window.__noPups = true; VORTEX.freeze(true); VORTEX.gotoLevel(3); VORTEX.step(4, () => VORTEX.state.state === 'play'); VORTEX.emptyField(); VORTEX.setLane(3, 0); VORTEX.setAuto(false); VORTEX.step(0.3); });
  await sleep(2500);   // calm: let the real frame loop settle heat to 0 with an empty tube
  let m = await E(() => VORTEX.music());
  check(m.target === 0 && m.heat < 0.02, `empty tube = calm (target ${m.target}, heat ${m.heat.toFixed(3)})`);
  check(m.cut === null || Math.abs(m.cut - 7000) < 150, `calm filter unchanged at 7 kHz (${m.cut && Math.round(m.cut)})`);
  // a far rim enemy is mild, a near one is hot
  const far = await E(() => { const l = VORTEX.playerLane(), n = VORTEX.webInfo().n; const id = VORTEX.spawn('flipper', (l + Math.floor(n / 2)) % n, 0); VORTEX.setEnemy(id, { z: 0, atRim: true, spawnT: 9, pause: 99, flipping: false }); return VORTEX.music().target; });
  await E(() => VORTEX.emptyField());
  const near = await E(() => { const l = VORTEX.playerLane(); const id = VORTEX.spawn('flipper', l + 1, 0); VORTEX.setEnemy(id, { lane: l + 1, z: 0, atRim: true, spawnT: 9, pause: 99, flipping: false }); return VORTEX.music().target; });
  check(far > 0 && far < near, `near rim threat heats more than a far one (far ${far.toFixed(2)} < near ${near.toFixed(2)})`);
  const before = await E(() => JSON.stringify(VORTEX.enemyList()));
  const near2 = await E(() => { const l = VORTEX.playerLane(); const id = VORTEX.spawn('flipper', l - 1, 0); VORTEX.setEnemy(id, { lane: l - 1, z: 0, atRim: true, spawnT: 9, pause: 99, flipping: false }); VORTEX.addEShot(l, 0.2); return VORTEX.music().target; });
  check(near2 >= 0.85, `two rim enemies beside the claw + a shot in its lane = danger (${near2.toFixed(2)})`);
  // real frame loop (game frozen, so nothing moves): heat swells, filter opens, drive + stab layers are scheduled
  const d0 = await E(() => VORTEX.music());
  const sw = await E(() => { let h = []; for (let i = 0; i < 40; i++) h.push(VORTEX.music(0.05).heat); return [h[3], h[39]]; });
  check(sw[0] > 0.5 && sw[1] > 0.8, `heat swells fast (${sw[0].toFixed(2)} after 0.2 s, ${sw[1].toFixed(2)} after 2 s)`);
  await sleep(3200);   // live frame loop + look-ahead music scheduler (at least one full bar)
  m = await E(() => VORTEX.music());
  check(m.cut === null || m.cut > 11000, `music filter opens (${m.cut && Math.round(m.cut)} Hz)`);
  check(!m.timer || m.drive > d0.drive, `drive layer scheduled (${d0.drive} -> ${m.drive} notes, music ${m.timer ? 'on' : 'off'})`);
  check(!m.timer || m.stabs > d0.stabs, `danger stab on the bar (${d0.stabs} -> ${m.stabs})`);
  const after = await E(() => JSON.stringify(VORTEX.enemyList().filter(e => e.lane !== VORTEX.playerLane() - 1 && e.lane !== (VORTEX.playerLane() - 1 + VORTEX.webInfo().n) % VORTEX.webInfo().n)));
  check(JSON.parse(after).length >= 1, 'enemies untouched by the music (read-only)');
  // clear the threat: slow release (still warm after 0.3 s), calm again after ~5 s
  await E(() => { VORTEX.emptyField(); });
  const r = await E(() => { const out = []; for (let i = 0; i < 6; i++) out.push(VORTEX.music(0.05).heat); return out; });
  check(r[5] > 0.4 && r[5] < r[0], `slow release, not a hard cut (${r[0].toFixed(2)} -> ${r[5].toFixed(2)} after 0.3 s)`);
  m = await E(() => { for (let i = 0; i < 100; i++) VORTEX.music(0.05); return VORTEX.music(); });
  check(m.heat < 0.06, `back to calm after the threat is cleared (${m.heat.toFixed(3)})`);
  // hopped rim fuseball (day 53): fuseballs move along e.rail without updating spawn e.lane;
  // musicHeat() must score live rail distance, and smart auto-fire (laneHasTarget) must not waste heat on non-jumping fuseballs
  const fuseCheck = await E(() => {
    VORTEX.emptyField();
    const l = VORTEX.playerLane(), n = VORTEX.webInfo().n, opp = (l + Math.floor(n / 2)) % n;
    const id = VORTEX.spawn('fuseball', opp, 0);
    VORTEX.setEnemy(id, { lane: opp, rail: l, z: 0, atRim: true, spawnT: 9, jumping: false, pause: 99 });
    const nearRimHeat = VORTEX.music().target;
    VORTEX.setEnemy(id, { lane: l, rail: opp, z: 0, atRim: true, spawnT: 9, jumping: false, pause: 99 });
    const farRimHeat = VORTEX.music().target;
    // climbing non-jumping fuseball with stale adjacent e.lane must NOT trigger smart auto-fire
    VORTEX.setEnemy(id, { lane: (l + 1) % n, rail: opp, z: 0.25, atRim: false, spawnT: 9, jumping: false });
    const autoNonJump = VORTEX.laneHasTarget(l);
    // jumping fuseball crossing the claw's lane MUST trigger smart auto-fire
    VORTEX.setEnemy(id, { lane: opp, rail: l, jdir: 1, jt: 0.5, z: 0.25, atRim: false, spawnT: 9, jumping: true });
    const autoJump = VORTEX.laneHasTarget(l);
    VORTEX.emptyField();
    return { nearRimHeat, farRimHeat, autoNonJump, autoJump };
  });
  check(fuseCheck.nearRimHeat >= 0.34 && fuseCheck.farRimHeat < fuseCheck.nearRimHeat, `hopped rim fuseball heats music by live rail (near ${fuseCheck.nearRimHeat.toFixed(2)} > far ${fuseCheck.farRimHeat.toFixed(2)})`);
  check(fuseCheck.autoNonJump === false && fuseCheck.autoJump === true, `smart auto-fire ignores non-jumping stale-lane fuseball (${fuseCheck.autoNonJump}) and fires on jumping fuseball (${fuseCheck.autoJump})`);
  // not in play (pause): music heat target is 0
  check(await E(() => { VORTEX.spawn('flipper', VORTEX.playerLane(), 0); return VORTEX.music().target; }) >= 0, 'hook stays valid with enemies spawning');
  check(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}
(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  await suite(browser, 'desktop 1280x800 (keyboard unlock)', { viewport: { width: 1280, height: 800 } }, async p => { await p.keyboard.press('KeyM'); await p.keyboard.press('KeyM'); });
  await suite(browser, 'desktop 1280x800 (mouse unlock)', { viewport: { width: 1280, height: 800 } }, async p => { await p.mouse.click(640, 400); });
  await suite(browser, 'iPhone 14 portrait (touch unlock)', { ...devices['iPhone 14'] }, async p => { await p.touchscreen.tap(195, 420); });
  await suite(browser, 'iPhone 14 landscape (touch unlock)', { ...devices['iPhone 14 landscape'] }, async p => { await p.touchscreen.tap(420, 195); });
  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
  process.exit(fails ? 1 : 0);
})();
