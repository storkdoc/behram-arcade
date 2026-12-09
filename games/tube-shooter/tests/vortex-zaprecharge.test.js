// VORTEX Day 43 (2026-12-09): ZAP RECHARGE. Skill shots (rim shot 1, clutch rim shot 2, short-circuit 1, fuse-chain victim 1)
// fill a 4-step meter; a full meter gives back the SMALL zap once per level, the moment both zaps are spent (straight
// away, or later if banked: 'RECHARGE READY'). The big zap is never refunded. Real input: keyboard / mouse / gamepad A
// fire + Enter / right-click zap (desktop), touch FIRE + ZAP button (iPhone 14 portrait + landscape).
//   python3 -m http.server 8137   then   NODE_PATH=/path/to/node_modules node games/tube-shooter/tests/vortex-zaprecharge.test.js http://localhost:8137
const { chromium, devices } = require('playwright-core');
const BASE = process.argv[2] || 'http://localhost:8137';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
let fails = 0;
const check = (ok, label) => { console.log((ok ? 'PASS ' : 'FAIL ') + label); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const FAKE = () => {
  window.__padA = false;
  const pad = { id: 'Fake pad', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], timestamp: 0,
    get buttons() { return Array.from({ length: 17 }, (_, i) => ({ pressed: i === 0 && window.__padA, value: i === 0 && window.__padA ? 1 : 0 })); } };
  navigator.getGamepads = () => [window.__padOn ? pad : null, null, null, null];
};
async function suite(browser, label, ctxOpts, touchDev) {
  console.log(`\n=== ${label} ===`);
  const ctx = await browser.newContext(ctxOpts), errs = [];
  await ctx.addInitScript(FAKE);
  const page = await ctx.newPage();
  await page.route(/textdb\.dev|ntfy\.sh/, r => r.abort());
  page.on('console', m => { if (m.type() === 'error' && !/textdb|ntfy|ERR_FAILED/.test(m.text())) errs.push(m.text()); });
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  await page.goto(BASE + '/games/tube-shooter/?debug=1', { waitUntil: 'load' }); await sleep(500);
  const E = (f, a) => page.evaluate(f, a);
  await E(() => { window.__noWarp = true; window.__noPups = true; VORTEX.freeze(true); VORTEX.gotoLevel(3); VORTEX.step(4, () => VORTEX.state.state === 'play'); VORTEX.emptyField(); VORTEX.setLane(3, 0); VORTEX.setAuto(false); VORTEX.step(0.6); });
  const cdp = touchDev ? await ctx.newCDPSession(page) : null;
  const box = async id => { await page.waitForFunction(i => { const el = document.getElementById(i); return el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0; }, id, { timeout: 15000 }).catch(() => {}); return page.locator('#' + id).boundingBox(); };
  const fireBox = touchDev ? await box('tfire') : null, zapBox = touchDev ? await box('tzap') : null;
  const touchAt = async (b, down) => cdp.send('Input.dispatchTouchEvent', down ? { type: 'touchStart', touchPoints: [{ x: b.x + b.width / 2, y: b.y + b.height / 2, id: 7 }] } : { type: 'touchEnd', touchPoints: [] });
  const down = async k => { if (k === 'key') await page.keyboard.down('Space'); else if (k === 'mouse') await page.mouse.down(); else if (k === 'pad') await E(() => { window.__padOn = true; window.__padA = true; }); else await touchAt(fireBox, true); };
  const up = async k => { if (k === 'key') await page.keyboard.up('Space'); else if (k === 'mouse') await page.mouse.up(); else if (k === 'pad') await E(() => { window.__padA = false; }); else await touchAt(fireBox, false); };
  const zrc = () => E(() => VORTEX.zapRecharge());
  // one real rim shot on a grabber settled in the claw's lane
  async function rimShotReal(k, clutch) {
    await E(() => { VORTEX.emptyField(); VORTEX.step(0.5); VORTEX.emptyField(); });
    if (k === 'mouse') { const p = await E(() => VORTEX.rimPoint(VORTEX.playerLane() + 0.5)); await page.mouse.move(p.x, p.y); await sleep(60); await E(() => VORTEX.step(0.3)); }
    const n0 = await E(c => { const l = VORTEX.playerLane(), gd = VORTEX.params().grabDelay; const id = VORTEX.spawn('flipper', l, 0);
      VORTEX.setEnemy(id, { lane: l, z: 0, flipping: false, landT: gd * (c ? 0.6 : 0.1), pause: 0 }); return VORTEX.rimShot().n; }, clutch);
    const f0 = await E(() => VORTEX.shotsFired());
    await down(k);
    await page.waitForFunction(n => VORTEX.shotsFired() > n, f0, { timeout: 8000 }).catch(() => {});
    await E(() => VORTEX.step(0.3, () => !VORTEX.enemyList().length));
    await up(k); await sleep(40); await E(() => VORTEX.step(0.3));
    return (await E(() => VORTEX.rimShot().n)) - n0;
  }
  async function zapReal(useMouse) {
    if (touchDev) { await touchAt(zapBox, true); await sleep(50); await touchAt(zapBox, false); }
    else if (useMouse) await page.mouse.click(640, 400, { button: 'right' });
    else await page.keyboard.press('Enter');
    await sleep(80); await E(() => VORTEX.step(1.6));
  }
  const kinds = touchDev ? ['touch', 'touch', 'touch', 'touch'] : ['key', 'mouse', 'pad', 'key'];
  // 1. four rim shots with zaps unspent: the meter fills and banks
  let got = 0;
  let tip = false;
  for (let i = 0; i < 4; i++) { const d = await rimShotReal(kinds[i], false); got += d; const z = await zrc(); if (i === 0) tip = (await E(() => VORTEX.messages())).some(t => /SKILL SHOTS RECHARGE YOUR ZAPPER/.test(t)); if (i < 3) check(z.meter === i + 1, `rim shot ${i + 1} (${kinds[i]}) charges the meter to ${z.meter}/4`); }
  let z = await zrc(), m = await E(() => VORTEX.messages());
  check(got === 4 && z.meter === 4 && z.zapUses === 0 && z.refills === 0, `4 rim shots: meter full (${z.meter}), zaps untouched (uses ${z.zapUses}), banked`);
  check(tip, 'first gain shows the one-time tip');
  check(m.some(t => t === 'RECHARGE READY'), 'full meter shows RECHARGE READY');
  if (touchDev) check(await E(() => document.getElementById('tzap').classList.contains('zfull')), 'touch ZAP button glows (zfull) while the meter is full');
  // 2. spend the big zap, then the small one (real input): the small one comes straight back
  await E(() => { VORTEX.emptyField(); VORTEX.spawn('flipper', (VORTEX.playerLane() + 4) % VORTEX.webInfo().n, 0.7); });
  await zapReal(false);
  z = await zrc(); check(z.zapUses === 1 && z.refills === 0 && z.meter === 4, `big zap spent: no refund for the big zap (uses ${z.zapUses}, meter ${z.meter})`);
  await E(() => { VORTEX.spawn('flipper', (VORTEX.playerLane() + 4) % VORTEX.webInfo().n, 0.7); });
  await zapReal(!touchDev);
  z = await zrc(); m = await E(() => VORTEX.messages());
  check(z.zapUses === 1 && z.refills === 1 && z.meter === 0 && z.levelRefills === 1, `small zap spent with a full meter: ZAPPER RECHARGED (uses ${z.zapUses}, refills ${z.refills}, meter ${z.meter})`);
  check(m.some(t => t === 'ZAPPER RECHARGED!'), 'ZAPPER RECHARGED! pop');
  if (touchDev) check(await E(() => !document.getElementById('tzap').classList.contains('used')), 'touch ZAP button is lit again');
  // 3. once per level: spend it, earn a full meter (clutch = 2), no second refill this level
  await zapReal(false);
  const c1 = await rimShotReal(kinds[0], true), afterClutch = (await zrc()).meter;
  await rimShotReal(kinds[0], true);
  z = await zrc();
  check(c1 === 1 && afterClutch === 2, `a CLUTCH rim shot charges 2 (meter ${afterClutch})`);
  check(z.zapUses === 2 && z.meter === 4 && z.refills === 1, `second full meter in the same level does not refill (uses ${z.zapUses}, meter ${z.meter}, refills ${z.refills})`);
  // 4. next level: the banked meter refills after both zaps are spent; then a break-free path
  await E(() => { VORTEX.gotoLevel(4); VORTEX.step(4, () => VORTEX.state.state === 'play'); VORTEX.emptyField(); VORTEX.step(0.3); });
  z = await zrc(); check(z.zapUses === 0 && z.meter === 4 && z.levelRefills === 0, `meter carries into the next level (meter ${z.meter}, uses ${z.zapUses})`);
  // capture with the big zap spent: break free spends the small zap, and the recharge restores it
  await E(() => { VORTEX.spawn('flipper', (VORTEX.playerLane() + 4) % VORTEX.webInfo().n, 0.7); });
  await zapReal(false);
  const bf = await E(() => { VORTEX.emptyField(); const l = VORTEX.playerLane(); const id = VORTEX.spawn('flipper', l, 0); VORTEX.setEnemy(id, { lane: l, z: 0, flipping: false, landT: 0 });
    for (let i = 0; i < 120 && VORTEX.state.state === 'play'; i++) VORTEX.step(1 / 60); VORTEX.step(0.2); return { st: VORTEX.state.state, k: VORTEX.deathKind() }; });
  check(bf.st === 'dying' && bf.k === 'capture', `grabbed (${bf.st}, ${bf.k})`);
  if (touchDev) { await touchAt(zapBox, true); await sleep(50); await touchAt(zapBox, false); } else await page.keyboard.press('Enter');
  await sleep(80); await E(() => VORTEX.step(0.3));
  z = await zrc(); const st = await E(() => VORTEX.state.state);
  check(st === 'play' && z.zapUses === 1 && z.refills === 2, `break-free with the last zap, then recharged (state ${st}, uses ${z.zapUses}, refills ${z.refills})`);
  // 5. other skill shots charge it too (short-circuit / chain via the shared gain path), zero-skill kills do not
  const g = await E(() => { const m0 = VORTEX.zapRecharge().meter; const l = VORTEX.playerLane(); VORTEX.emptyField(); const id = VORTEX.spawn('flipper', l, 0.5); VORTEX.kill(id, false); const m1 = VORTEX.zapRecharge().meter;
    VORTEX.emptyField(); const id2 = VORTEX.spawn('flipper', l, 0); VORTEX.setEnemy(id2, { lane: l, z: 0, flipping: false, landT: 0.05 }); VORTEX.kill(id2, true); return { m0, m1, m2: VORTEX.zapRecharge().meter }; });
  check(g.m1 === g.m0 && g.m2 === g.m0, `mid-tube and superzapper kills do not charge it (${g.m0} -> ${g.m1} -> ${g.m2})`);
  const q = await E(() => VORTEX.runReport());
  check(/ZAPS RECHARGED 2/.test(q.lines.extra), `RUN REPORT lists them: "${q.lines.extra}"`);
  check(errs.length === 0, 'no console errors ' + JSON.stringify(errs.slice(0, 3)));
  await ctx.close();
}
(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  try {
    await suite(browser, 'desktop 1280x800 (keyboard, mouse, gamepad)', { viewport: { width: 1280, height: 800 } }, false);
    await suite(browser, 'iPhone 14 (touch FIRE + ZAP)', devices['iPhone 14'], true);
    await suite(browser, 'iPhone 14 landscape (touch FIRE + ZAP)', devices['iPhone 14 landscape'], true);
  } catch (e) { console.log('FAIL exception ' + e.stack); fails++; }
  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
  process.exit(fails ? 1 : 0);
})();
