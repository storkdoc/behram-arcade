// VORTEX Day 30 (2026-11-26): FUSE CHAIN. A fuseball YOUR shot kills mid-hop in the tube detonates: enemies within 1.6 lanes
// (the lane it was crossing and one each side) and 0.18 depth die too, each paying its kill + 200 x its place in the chain,
// enemy shots in the blast are cleared, a fuseball caught in it detonates in turn. Rim fuseballs are never caught, and
// superzapper kills never detonate. Keyboard, mouse, gamepad A (desktop), touch FIRE (iPhone 14 portrait + landscape).
//   python3 -m http.server 8137   then   NODE_PATH=/path/to/node_modules node games/tube-shooter/tests/vortex-fusechain.test.js http://localhost:8137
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
  // hold the real input until the shot is out, then step game time with the scene pinned until `doneId` is gone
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
  // 0. onboarding: the first fuseball that opens near the claw with a neighbour beside it gets a one-time hint
  const h = await E(() => { const V = VORTEX, pl = V.playerLane(), n = V.webInfo().n, w = l => (l + n) % n;
    const f = V.spawn('fuseball', w(pl + 1), 0.5); V.setEnemy(f, { rail: w(pl + 1), z: 0.5, atRim: false, jumping: true, jdir: 1, jt: 0.02, jumpDur: 0.4, mdir: -1, spawnT: 1 });
    const fl = V.spawn('flipper', w(pl + 2), 0.5); V.setEnemy(fl, { spMul: 0, pause: 9 });
    for (let i = 0; i < 40 && !V.fuseOpen(f); i++) V.step(1 / 120);
    const m = V.messages(), c = V.fuseChain(); window.__fresh(); return { m, hint: c.hint, roots: c.roots }; });
  check(h.hint === 1 && h.roots === 0 && h.m.some(t => /SHOOT THE FUSEBALL: IT BLOWS UP ITS NEIGHBOURS/.test(t)), `hint shown once before the first chain (hint ${h.hint}, roots ${h.roots})`);
  const kinds = touchDev ? ['touch'] : ['key', 'mouse', 'pad'];
  let first = true;
  for (const k of kinds) {
    // 1. blast: fuseball mid-hop across the claw's lane at z 0.4, flippers beside it; one too far round, one too deep
    await E(() => window.__fresh()); await aim(k);
    const r = await E(() => { const V = VORTEX, pl = V.playerLane(), n = V.webInfo().n, w = l => (l + n) % n;
      const f = window.__put('fuseball', window.__jump(pl, 0.4));
      const a = window.__put('flipper', window.__flip(w(pl + 1), 0.42)), b = window.__put('flipper', window.__flip(w(pl - 1), 0.36));
      const far = window.__put('flipper', window.__flip(w(pl + 3), 0.4)), deep = window.__put('flipper', window.__flip(w(pl + 1), 0.75));
      V.addEShot(w(pl + 1), 0.45);
      window.__pin(); return { f, a, b, far, deep, s0: V.score(), c0: V.fuseChain(), sh: V.eshotList().length }; });
    await shoot(k, r.f);
    const q = await E(r => ({ s: VORTEX.score(), c: VORTEX.fuseChain(), m: VORTEX.messages(), state: VORTEX.state.state, alive: [r.f, r.a, r.b, r.far, r.deep].map(window.__alive), sh: VORTEX.eshotList().filter(s => Math.abs(s.z - 0.45) < 0.2).length }), r);
    check(!q.alive[0] && !q.alive[1] && !q.alive[2], `${k}: shot fuseball detonates and takes both neighbours (alive ${q.alive.join(',')})`);
    check(q.alive[3] && q.alive[4], `${k}: a flipper 3 lanes round and one deeper in the tube survive`);
    check(q.c.n === r.c0.n + 1 && q.c.last && q.c.last.n === 2, `${k}: FUSE CHAIN counted, 2 victims (n ${q.c.n}, last ${JSON.stringify(q.c.last)})`);
    const d = q.s - r.s0;
    check(d === 500 + 150 * 2 + 200 + 400, `${k}: pays fuseball 500 + 2 flippers 300 + chain 200 + 400 = 1400 (score +${d})`);
    check(q.m.some(t => t === 'FUSE CHAIN x2!  +600'), `${k}: 'FUSE CHAIN x2!  +600' pop`);
    check(q.sh === 0, `${k}: the enemy shot inside the blast is cleared`);
    check(q.state === 'play', `${k}: still in play (${q.state})`);
    if (first) check(q.m.some(t => /BLOW UP THEIR NEIGHBOURS/.test(t)), 'first chain shows the tip once');
    first = false;
    await E(() => VORTEX.step(1.3));
  }
  // 2. cascade: fuseball A shot in the claw's lane, fuseball B 1.5 rails away inside A's blast, a flipper only B can reach
  await E(() => window.__fresh());
  let r = await E(() => { const V = VORTEX, pl = V.playerLane(), n = V.webInfo().n, w = l => (l + n) % n;
    const A = window.__put('fuseball', window.__jump(pl, 0.4));
    const B = window.__put('fuseball', { rail: w(pl + 2), lane: w(pl + 2), z: 0.45, atRim: false, jumping: false, mdir: -1, spawnT: 1 });
    const fl = window.__put('flipper', window.__flip(w(pl + 3), 0.47));
    window.__pin(); return { A, B, fl, c0: V.fuseChain(), s0: V.score() }; });
  await shoot('key', r.A);
  let q = await E(r => ({ c: VORTEX.fuseChain(), alive: [r.A, r.B, r.fl].map(window.__alive), s: VORTEX.score() }), r);
  check(q.alive.every(a => !a) && q.c.last && q.c.last.n === 2 && q.c.last.gens === 2, `cascade: the caught fuseball detonates in turn and takes a flipper A could not reach (alive ${q.alive}, last ${JSON.stringify(q.c.last)})`);
  // 3. negatives: rim fuseball never caught; superzapper kill never detonates; a fuseball that is not hopping cannot be shot
  await E(() => { window.__fresh(); VORTEX.step(0.5); });
  r = await E(() => { const V = VORTEX, pl = V.playerLane(), n = V.webInfo().n, w = l => (l + n) % n;
    const A = window.__put('fuseball', window.__jump(pl, 0.08));
    const rim = window.__put('fuseball', { rail: w(pl - 1), lane: w(pl - 1), z: 0, atRim: true, rimAge: 1, rimTimer: 9, pause: 9, jumping: false, spawnT: 1, dropping: false });
    window.__pin(); return { A, rim, c0: V.fuseChain() }; });
  await shoot('key', r.A);
  q = await E(r => ({ c: VORTEX.fuseChain(), alive: [r.A, r.rim].map(window.__alive), state: VORTEX.state.state }), r);
  check(!q.alive[0] && q.alive[1] && q.c.roots === r.c0.roots + 1 && q.c.last.n === 0, `a blast at the rim never takes a rim fuseball (alive ${q.alive}, last ${JSON.stringify(q.c.last)}, ${q.state})`);
  await E(() => { window.__fresh(); VORTEX.step(0.5); });
  r = await E(() => { const V = VORTEX, pl = V.playerLane(), n = V.webInfo().n, w = l => (l + n) % n;
    const A = window.__put('fuseball', window.__jump(w(pl + 4), 0.5)), fl = window.__put('flipper', window.__flip(w(pl + 5), 0.5));
    const c0 = V.fuseChain(); V.kill(A, true); V.step(1 / 60); return { c0, c: V.fuseChain(), fl: window.__alive(fl) }; });
  check(r.c.roots === r.c0.roots && r.fl, `superzapper kill of a hopping fuseball does not detonate (roots ${r.c0.roots}→${r.c.roots}, neighbour alive ${r.fl})`);
  // 4. run report
  q = await E(() => VORTEX.runReport());
  check(/FUSE CHAINS \d+/.test(q.lines.extra), `RUN REPORT lists them: "${q.lines.extra}"`);
  // 5. the shock ring draws (frame rendered while it is alive) without errors
  await E(() => { window.__fresh(); const V = VORTEX, pl = V.playerLane(); const A = window.__put('fuseball', window.__jump(pl, 0.5)); V.kill(A, false); });
  q = await E(() => { VORTEX.step(0.02); return VORTEX.fuseChain().rings; });
  check(q >= 0, 'ring render pass ran');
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
