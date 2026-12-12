// VORTEX 2026-12-12: FLIP CLASH. A rim flipper that starts a flip toward an EMPTY lane (hunting a claw 2+ lanes away) no
// longer grabs a claw that slides into that landing lane mid-flip (that grab had no tell: the PIVOT TELL only covers flips
// that start into the claw's lane). They clash instead (metallic 'flipbump' clank, rumble), the flipper lands in the claw's
// lane and the normal settle window applies, so a RIM SHOT kills it. (1) clash: alive, cue played, flipper lands in the
// claw's lane, a rim shot (keyboard Space / gamepad A on desktop, touch FIRE on iPhone) kills it; (2) left alone after the
// clash it still settle-grabs; (3) a flip that STARTS into the claw's lane (after the pivot wind-up) still flip-grabs;
// (4) ?clash=0 restores the old blind grab; no console errors.
//   python3 -m http.server 8137   then   NODE_PATH=/path/to/node_modules node games/tube-shooter/tests/vortex-flipclash.test.js http://localhost:8137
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
async function suite(browser, label, ctxOpts, kinds, qs = '') {
  console.log(`\n=== ${label} ===`);
  const ctx = await browser.newContext(ctxOpts), errs = [];
  await ctx.addInitScript(FAKE);
  const page = await ctx.newPage();
  await page.route(/textdb\.dev|ntfy\.sh/, r => r.abort());
  page.on('console', m => { if (m.type() === 'error' && !/textdb|ntfy|ERR_FAILED/.test(m.text())) errs.push(m.text()); });
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  await page.goto(BASE + '/games/tube-shooter/?debug=1' + qs, { waitUntil: 'load' }); await sleep(500);
  const E = (f, a) => page.evaluate(f, a);
  await E(() => { window.__noWarp = true; window.__noPups = true; window.__noTokens = true; VORTEX.freeze(true); VORTEX.setLives(9); VORTEX.gotoLevel(3); VORTEX.step(4, () => VORTEX.state.state === 'play'); VORTEX.setAuto(false); });
  const touch = kinds.includes('touch'), cdp = touch ? await ctx.newCDPSession(page) : null;
  const fireBox = touch ? await (async () => { await page.waitForFunction(() => { const b = document.getElementById('tfire'); return b && getComputedStyle(b).display !== 'none' && b.getBoundingClientRect().width > 0; }, null, { timeout: 15000 }).catch(() => {}); return page.locator('#tfire').boundingBox(); })() : null;
  const down = async k => { if (k === 'key') await page.keyboard.down('Space'); else if (k === 'pad') await E(() => { window.__padOn = true; window.__padA = true; }); else await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: fireBox.x + fireBox.width / 2, y: fireBox.y + fireBox.height / 2, id: 7 }] }); };
  const up = async k => { if (k === 'key') await page.keyboard.up('Space'); else if (k === 'pad') await E(() => { window.__padA = false; }); else await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  // a rim flipper at lane B-2 hunting the claw at lane B (sub -1); once it starts its flip toward lane B-1 (empty), the claw
  // slides into B-1 onto the facing edge (sub -1 = the rail the flipper pivots over)
  const clashSetup = () => E(() => {
    VORTEX.emptyField(); VORTEX.step(0.2); VORTEX.emptyField();
    const B = 6; VORTEX.setLane(B, -1); VORTEX.step(0.4);
    const id = VORTEX.spawn('flipper', B - 2, 0); VORTEX.setEnemy(id, { lane: B - 2, z: 0, flipping: false, pause: 0, landT: 0 });
    const c0 = VORTEX.flipClash(), g0 = VORTEX.grabStats();
    let started = false; for (let i = 0; i < 240 && !started; i++) { VORTEX.step(1 / 120, null, true); const e = VORTEX.enemy(id); started = !!(e && e.flipping); }
    const e0 = VORTEX.enemy(id); VORTEX.setLane(B - 1, -1);   // slide into the landing lane, facing edge
    VORTEX.step(0.02, null, true);
    const sub = VORTEX.state.sub, laneNow = VORTEX.playerLane();
    for (let i = 0; i < 120; i++) { VORTEX.step(1 / 120, null, true); const e = VORTEX.enemy(id); if (!e || !e.flipping || VORTEX.state.state !== 'play') break; }
    const e1 = VORTEX.enemy(id), c1 = VORTEX.flipClash();
    return { id, started, dir: e0 && e0.flipping ? 1 : 0, sub, laneNow, state: VORTEX.state.state, kind: VORTEX.deathKind(), clashes: c1.clashes - c0.clashes, flipGrabs: VORTEX.grabStats().flip - g0.flip,
      landed: e1 ? e1.lane : null, flipping: e1 ? e1.flipping : null, pl: VORTEX.playerLane(), pan: VORTEX.panLog().map(p => p.n), on: c1.on };
  });
  if (!qs) {
    for (const k of kinds) {
      const r = await clashSetup();
      check(r.started && r.laneNow === 5 && r.sub === -1, `${k}: setup - flip toward the empty lane started, claw moved onto its facing edge (${JSON.stringify({ s: r.started, l: r.laneNow, sub: r.sub })})`);
      check(r.state === 'play' && r.clashes === 1 && r.flipGrabs === 0, `${k}: no blind flip-grab - they clash (${r.state} ${r.kind || ''}, clashes ${r.clashes}, flip grabs ${r.flipGrabs})`);
      check(r.pan.includes('flipbump'), `${k}: clash clank played (${r.pan.slice(-4).join(',')})`);
      check(r.landed === r.pl && r.flipping === false, `${k}: flipper landed in the claw's lane (${r.landed} vs ${r.pl})`);
      const f0 = await E(() => VORTEX.shotsFired());
      await down(k);
      await page.waitForFunction(n => VORTEX.shotsFired() > n, f0, { timeout: 8000 }).catch(() => {});
      await E(() => VORTEX.step(0.15, () => !VORTEX.enemyList().length));
      await up(k);
      const q = await E(id => ({ alive: VORTEX.state.state === 'play', left: VORTEX.enemy(id), surv: VORTEX.flipClash().survived, rim: VORTEX.rimShot().n }), r.id);
      check(q.alive && !q.left && q.surv >= 1, `${k}: rim shot answers the clash (alive ${q.alive}, flipper ${q.left ? 'still there' : 'killed'}, clash kills ${q.surv}, rim shots ${q.rim})`);
      await sleep(80); await E(() => VORTEX.step(0.5));
    }
    // 2. left alone after a clash, it still settle-grabs
    let r = await clashSetup();
    const r2 = await E(() => { for (let i = 0; i < 120 && VORTEX.state.state === 'play'; i++) VORTEX.step(1 / 60); return { state: VORTEX.state.state, kind: VORTEX.deathKind(), g: VORTEX.grabStats() }; });
    check(r.clashes === 1 && r2.state === 'dying' && r2.kind === 'capture', `left alone after the clash, the settle grab still happens (${r2.state} ${r2.kind})`);
    await E(() => { VORTEX.step(6, () => VORTEX.state.state === 'play'); VORTEX.step(2, () => VORTEX.state.state === 'play'); });
    // 3. a flip that starts INTO the claw's lane (after the pivot wind-up) still flip-grabs
    r = await E(() => {
      VORTEX.step(3, () => VORTEX.state.state === 'play'); VORTEX.emptyField(); VORTEX.step(0.2); VORTEX.emptyField();
      VORTEX.setLane(6, -1); VORTEX.step(0.4); const g0 = VORTEX.grabStats(), c0 = VORTEX.flipClash();
      const id = VORTEX.spawn('flipper', 5, 0); VORTEX.setEnemy(id, { lane: 5, z: 0, flipping: false, pause: 0, landT: 0 });
      for (let i = 0; i < 240 && VORTEX.state.state === 'play'; i++) VORTEX.step(1 / 120, null, true);
      return { state: VORTEX.state.state, kind: VORTEX.deathKind(), flip: VORTEX.grabStats().flip - g0.flip, clashes: VORTEX.flipClash().clashes - c0.clashes };
    });
    check(r.state === 'dying' && r.kind === 'capture' && r.flip === 1 && r.clashes === 0, `a told flip into the claw's lane still flip-grabs (${JSON.stringify(r)})`);
  } else {
    const r = await clashSetup();
    check(!r.on && r.state === 'dying' && r.kind === 'capture' && r.flipGrabs === 1 && r.clashes === 0, `?clash=0: the old blind flip-grab (${r.state} ${r.kind}, flip grabs ${r.flipGrabs})`);
  }
  check(errs.length === 0, 'no console errors ' + JSON.stringify(errs.slice(0, 3)));
  await ctx.close();
}
(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  try {
    await suite(browser, 'desktop 1280x800 (keyboard Space, gamepad A)', { viewport: { width: 1280, height: 800 } }, ['key', 'pad']);
    await suite(browser, 'iPhone 14 (touch FIRE)', devices['iPhone 14'], ['touch']);
    await suite(browser, 'iPhone 14 landscape (touch FIRE)', devices['iPhone 14 landscape'], ['touch']);
    await suite(browser, 'desktop ?clash=0', { viewport: { width: 1280, height: 800 } }, ['key'], '&clash=0');
  } catch (e) { console.log('FAIL exception ' + e.stack); fails++; }
  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
  process.exit(fails ? 1 : 0);
})();
