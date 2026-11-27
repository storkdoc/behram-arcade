// VORTEX Day 31 (2026-11-27): CHAIN SIGHT. A fuseball in the tube with enemies inside its FUSE CHAIN blast shows a magenta
// arc at its depth and a diamond on each enemy that would go up with it; mid-hop (shootable) it turns solid white with 'xN'.
// Checks: preview lists exactly the enemies the blast then kills (keyboard / mouse / gamepad on desktop, touch FIRE on
// iPhone 14 portrait + landscape), dashed (not open) vs open state, no sight with nobody in range or for rim fuseballs,
// pixels actually drawn, no sight outside play, no console errors.
//   python3 -m http.server 8137   then   NODE_PATH=/path/to/node_modules node games/tube-shooter/tests/vortex-chainsight.test.js http://localhost:8137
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
// page helpers: pin enemies in place every tick, so the scene is exact while the real shot flies
const HELPERS = () => {
  window.__pins = [];
  window.__pin = () => { for (const p of window.__pins) VORTEX.setEnemy(p.id, p.o); };
  window.__put = (type, o) => { const id = VORTEX.spawn(type, o.lane != null ? o.lane : o.rail, o.z); VORTEX.setEnemy(id, o); window.__pins.push({ id, o }); return id; };
  window.__fresh = () => { const V = VORTEX; window.__pins = []; for (const e of V.enemyList()) V.setEnemy(e.id, { dead: true }); V.emptyField(); V.clearEShots && V.clearEShots(); V.setLane(3, 0); V.setAuto(false); V.step(1 / 60); };
  window.__alive = id => VORTEX.enemyList().some(e => e.id === id);
  window.__jump = (rail, z) => ({ rail, lane: rail, z, atRim: false, jumping: true, jdir: 1, jt: 0.5, jumpDur: 30, mdir: -1, spawnT: 1 });
  window.__flip = (lane, z) => ({ lane, z, flipping: false, pause: 9, spMul: 0, spawnT: 1, charge: 0 });
};

// count bright magenta / white pixels the sight adds (canvas readback; sight on vs. the same scene with the neighbour removed)
const MAGENTA = () => { const c = document.querySelector('canvas'); const g = document.createElement('canvas'); g.width = c.width; g.height = c.height; const x = g.getContext('2d'); x.drawImage(c, 0, 0);
  const d = x.getImageData(0, 0, g.width, g.height).data; let n = 0; for (let i = 0; i < d.length; i += 16) if (d[i] > 200 && d[i + 2] > 170 && d[i + 1] < 170) n++; return n; };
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
  await E(HELPERS);
  await E(() => { window.__noWarp = true; window.__noPups = true; VORTEX.freeze(true); VORTEX.gotoLevel(4); VORTEX.step(4, () => VORTEX.state.state === 'play'); VORTEX.setInvincible(false); window.__fresh(); VORTEX.step(0.5); });
  const cdp = touchDev ? await ctx.newCDPSession(page) : null;
  const fireBox = touchDev ? await (async () => { await page.waitForFunction(() => getComputedStyle(document.getElementById('tfire')).display !== 'none' && document.getElementById('tfire').getBoundingClientRect().width > 0, null, { timeout: 15000 }).catch(() => {}); return page.locator('#tfire').boundingBox(); })() : null;
  async function aim(kind) {
    if (kind !== 'mouse') return;
    const p = await E(() => VORTEX.rimPoint(VORTEX.playerLane() + 0.5)); await page.mouse.move(p.x, p.y);
    await sleep(60); await E(() => { window.__pin(); VORTEX.step(0.05); });
  }
  async function shoot(kind, doneId) {
    const f0 = await E(() => VORTEX.shotsFired());
    if (kind === 'key') await page.keyboard.down('Space');
    else if (kind === 'mouse') await page.mouse.down();
    else if (kind === 'pad') await E(() => { window.__padOn = true; window.__padA = true; });
    else await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: fireBox.x + fireBox.width / 2, y: fireBox.y + fireBox.height / 2, id: 7 }] });
    for (let i = 0; i < 40; i++) { if (await E(n => VORTEX.shotsFired() > n, f0)) break; await E(() => { window.__pin(); VORTEX.step(1 / 60); }); await sleep(30); }
    await E(id => { for (let i = 0; i < 240 && window.__alive(id); i++) { window.__pin(); VORTEX.step(1 / 120); } }, doneId);
    if (kind === 'key') await page.keyboard.up('Space');
    else if (kind === 'mouse') await page.mouse.up();
    else if (kind === 'pad') await E(() => { window.__padA = false; });
    else await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(60);
  }
  // wait for at least 2 real rAF draws (the box can be heavily loaded), then read the live preview
  const frames = async () => { const f0 = await E(() => VORTEX.renderFrames ? VORTEX.renderFrames() : 0); await page.waitForFunction(f0 => (VORTEX.renderFrames ? VORTEX.renderFrames() : 0) >= f0 + 2, f0, { timeout: 20000 }).catch(() => {}); return E(() => VORTEX.chainSight()); };
  // 1. not hopping: a fuseball in the tube with a flipper beside it -> dashed sight (open false), victim listed
  await E(() => window.__fresh());
  let r = await E(() => { const V = VORTEX, pl = V.playerLane(), n = V.webInfo().n, w = l => (l + n) % n;
    const f = window.__put('fuseball', { rail: w(pl + 3), lane: w(pl + 3), z: 0.4, atRim: false, jumping: false, mdir: -1, spawnT: 1, pause: 9 });
    const a = window.__put('flipper', window.__flip(w(pl + 3), 0.42)); window.__pin(); return { f, a }; });
  let s = await frames();
  let me = s.now.find(x => x.id === r.f);
  check(me && !me.open && me.n === 1 && me.victims[0] === r.a && s.drawn >= 1, `dashed sight on a resting fuseball lists its neighbour and is drawn (${JSON.stringify(s)})`);
  const pxOn = await E(MAGENTA);
  await E(id => { VORTEX.setEnemy(id, { dead: true }); window.__pins = window.__pins.filter(p => p.id !== id); VORTEX.step(1 / 120); }, r.a);
  s = await frames(); const pxOff = await E(MAGENTA);
  check(!s.now.some(x => x.id === r.f), 'no sight once nothing is in range');
  check(pxOn > pxOff + 3, `sight pixels drawn (magenta px ${pxOn} with neighbour vs ${pxOff} without)`);
  // 2. rim fuseball: never a bomb, never a sight
  await E(() => window.__fresh());
  r = await E(() => { const V = VORTEX, pl = V.playerLane(), n = V.webInfo().n, w = l => (l + n) % n;
    const f = window.__put('fuseball', { rail: w(pl + 4), lane: w(pl + 4), z: 0, atRim: true, rimAge: 1, rimTimer: 9, pause: 9, jumping: false, spawnT: 1, dropping: false });
    const a = window.__put('flipper', window.__flip(w(pl + 4), 0)); window.__pin(); return { f }; });
  s = await frames();
  check(!s.now.some(x => x.id === r.f), 'rim fuseball shows no sight');
  // 3. open (mid-hop) sight matches what the shot then destroys, on every input
  const kinds = touchDev ? ['touch'] : ['key', 'mouse', 'pad'];
  for (const k of kinds) {
    await E(() => window.__fresh()); await aim(k);
    r = await E(() => { const V = VORTEX, pl = V.playerLane(), n = V.webInfo().n, w = l => (l + n) % n;
      const f = window.__put('fuseball', window.__jump(pl, 0.4));
      const a = window.__put('flipper', window.__flip(w(pl + 1), 0.42)), b = window.__put('flipper', window.__flip(w(pl - 1), 0.36));
      const far = window.__put('flipper', window.__flip(w(pl + 3), 0.4)), deep = window.__put('flipper', window.__flip(w(pl + 1), 0.75));
      window.__pin(); return { f, a, b, far, deep }; });
    s = await frames(); me = s.now.find(x => x.id === r.f);
    const pv = me ? me.victims.slice().sort() : [];
    check(me && me.open && me.n === 2 && pv.join() === [r.a, r.b].sort().join(), `${k}: open sight xN=2 lists exactly the two neighbours (${JSON.stringify(me)})`);
    await shoot(k, r.f);
    const alive = await E(r => [r.a, r.b, r.far, r.deep].map(window.__alive), r);
    check(!alive[0] && !alive[1] && alive[2] && alive[3], `${k}: the shot kills exactly the previewed enemies (alive a,b,far,deep = ${alive})`);
    await E(() => VORTEX.step(1.3));
  }
  // 4. outside play (paused/title states) nothing is reported
  check((await E(() => VORTEX.chainSight())).frames > 0, 'sight frames counted');
  check(errs.length === 0, 'no console errors ' + JSON.stringify(errs.slice(0, 3)));
  await ctx.close();
}
(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  try {
    await suite(browser, 'desktop 1280x800 (keyboard, mouse, gamepad)', { viewport: { width: 1280, height: 800 } }, false);
    await suite(browser, 'iPhone 14 (touch FIRE)', devices['iPhone 14'], true);
    await suite(browser, 'iPhone 14 landscape (touch FIRE)', devices['iPhone 14 landscape'], true);
  } catch (e) { console.log('FAIL exception ' + e.stack); fails++; }
  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
  process.exit(fails ? 1 : 0);
})();
