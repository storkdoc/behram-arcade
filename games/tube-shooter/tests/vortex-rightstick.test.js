// VORTEX Day 48 (2026-12-14): RIGHT-STICK POINT AIM. The gamepad's right stick is absolute (like the mouse): point it and the
// claw goes to that part of the rim (closed webs by angle, open webs by left/right). Firm push only (>= 0.55); a stick
// springing back to centre never moves the claw; mine walls still block; the left stick is still the velocity spin;
// menus ignore it. Desktop 1280x800 + iPhone 14 landscape (pad paired to the phone).
//   python3 -m http.server 8137   then   NODE_PATH=/path/to/node_modules node games/tube-shooter/tests/vortex-rightstick.test.js http://localhost:8137
const { chromium, devices } = require('playwright-core');
const BASE = process.argv[2] || 'http://localhost:8137';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
let fails = 0;
const check = (ok, label) => { console.log((ok ? 'PASS ' : 'FAIL ') + label); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const FAKE = () => {
  window.__ax = [0, 0, 0, 0]; window.__padOn = false;
  const pad = { id: 'Fake pad', index: 0, connected: true, mapping: 'standard', timestamp: 0,
    get axes() { return window.__ax.slice(); }, get buttons() { return Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })); } };
  navigator.getGamepads = () => [window.__padOn ? pad : null, null, null, null];
};
async function suite(browser, label, ctxOpts) {
  console.log(`\n=== ${label} ===`);
  const ctx = await browser.newContext(ctxOpts), errs = [];
  await ctx.addInitScript(FAKE);
  const page = await ctx.newPage();
  await page.route(/textdb\.dev|ntfy\.sh/, r => r.abort());
  page.on('console', m => { if (m.type() === 'error' && !/textdb|ntfy|ERR_FAILED/.test(m.text())) errs.push(m.text()); });
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  await page.goto(BASE + '/games/tube-shooter/?debug=1', { waitUntil: 'load' }); await sleep(500);
  const E = (f, a) => page.evaluate(f, a);
  // menus: a right-stick push on the attract screen does nothing (and throws nothing)
  await E(() => { window.__padOn = true; window.__ax = [0, 0, 1, 0]; }); await sleep(150);
  check((await E(() => VORTEX.rightStick())).rm === 0, 'attract screen: right stick ignored outside play');
  await E(() => { window.__ax = [0, 0, 0, 0]; }); await sleep(100);
  // find a closed and an open web
  const lv = await E(() => { let c = 0, o = 0; window.__noWarp = true; window.__noPups = true; VORTEX.freeze(true);
    for (let L = 1; L <= 16 && (!c || !o); L++) { VORTEX.gotoLevel(L); const w = VORTEX.webInfo(); if (w.closed && !c) c = L; if (!w.closed && !o) o = L; } return { c, o }; });
  const setup = L => E(L => { VORTEX.gotoLevel(L); VORTEX.step(4, () => VORTEX.state.state === 'play'); VORTEX.emptyField(); VORTEX.setAuto(false); VORTEX.setLane(0, 0); VORTEX.step(0.4); VORTEX.emptyField(); }, L);
  // wait until the game's own pad poll (rAF) has seen the new axes, then fast-forward
  const seen = (rx, ry) => page.waitForFunction(a => { const r = VORTEX.rightStick(); return Math.abs(r.rx - a[0]) < 1e-6 && Math.abs(r.ry - a[1]) < 1e-6; }, [rx, ry], { timeout: 8000, polling: 20 }).catch(() => console.log('   (poll wait timed out)'));
  const stick = async (rx, ry, ms = 60) => { await E(a => { window.__ax = [0, 0, a[0], a[1]]; }, [rx, ry]); await seen(rx, ry); await sleep(ms); await E(() => { VORTEX.step(0.4); VORTEX.emptyField(); }); };
  const lane = () => E(() => VORTEX.playerLane());
  // ---- closed web: point at lanes by angle
  await setup(lv.c);
  const n = (await E(() => VORTEX.webInfo())).n;
  const targets = [Math.floor(n / 4), Math.floor(n / 2), Math.floor(3 * n / 4), 1];
  let hits = 0;
  for (const t of targets) {
    const d = await E(t => { const p = VORTEX.rimPoint(t + 0.5), c = VORTEX.rimCenter(); const dx = p.x - c.x, dy = p.y - c.y, m = Math.hypot(dx, dy); return [dx / m, dy / m]; }, t);
    await stick(d[0] * 0.95, d[1] * 0.95); const l = await lane(); if (l === t) hits++; else console.log('   target', t, 'got', l);
  }
  check(hits === targets.length, `closed web (L${lv.c}, ${n} lanes): pointing the right stick puts the claw in the pointed lane (${hits}/${targets.length})`);
  // release: hold the stick on the current lane, then let it spring back (0.7 / 0.45 / 0.2 / 0) wobbling 35 degrees off-axis
  // (a real stick does not return in a straight line) -> the claw stays put
  { const before = await lane(); const d = await E(t => { const p = VORTEX.rimPoint(t + 0.5), c = VORTEX.rimCenter(); const dx = p.x - c.x, dy = p.y - c.y, m = Math.hypot(dx, dy); return [dx / m, dy / m]; }, before);
    await stick(d[0], d[1]); const held = await lane(); const co = Math.cos(0.61), si = Math.sin(0.61), w = [d[0] * co - d[1] * si, d[0] * si + d[1] * co];
    for (const m of [0.7, 0.45, 0.2, 0]) { const a = [w[0] * m, w[1] * m]; await E(a => { window.__ax = [0, 0, a[0], a[1]]; }, a); await seen(a[0], a[1]); await E(() => VORTEX.step(1 / 60)); }
    await E(() => VORTEX.step(0.4)); check(held === before && await lane() === before, `letting go of the stick never yanks the claw (lane ${before} -> ${await lane()})`);
  }
  { const before = await lane(); const d = await E(t => { const p = VORTEX.rimPoint(t + 0.5), c = VORTEX.rimCenter(); const dx = p.x - c.x, dy = p.y - c.y, m = Math.hypot(dx, dy); return [dx / m, dy / m]; }, (before + Math.floor(n / 2)) % n);
    await stick(d[0] * 0.4, d[1] * 0.4); check(await lane() === before, 'a light touch (0.4) below the threshold does not move the claw'); }
  // mine wall blocks the right stick like every other input
  { await stick(0, 0); await E(() => { VORTEX.setLane(0, 0); VORTEX.step(0.3); VORTEX.addMine(2, 0, true); });
    const d = await E(() => { const p = VORTEX.rimPoint(3.5), c = VORTEX.rimCenter(); const dx = p.x - c.x, dy = p.y - c.y, m = Math.hypot(dx, dy); return [dx / m, dy / m]; });
    await E(a => { window.__ax = [0, 0, a[0], a[1]]; }, d); await seen(d[0], d[1]); await E(() => VORTEX.step(0.4));
    const l = await lane(); check(l !== 3 && l !== 2, `armed mine wall still blocks the right-stick aim (claw stopped at lane ${l})`);
    await stick(0, 0); await E(() => VORTEX.emptyField()); }
  // left stick still spins (velocity)
  { await E(() => { VORTEX.setLane(0, 0); VORTEX.step(0.3); }); const p0 = (await E(() => VORTEX.rightStick())).pos;
    await E(() => { window.__ax = [0.9, 0, 0, 0]; }); await page.waitForFunction(() => VORTEX.rightStick().ax > 0.5, null, { timeout: 8000, polling: 20 }).catch(() => {}); await E(() => VORTEX.step(0.3)); const p1 = (await E(() => VORTEX.rightStick())).pos;
    await E(() => { window.__ax = [0, 0, 0, 0]; }); await sleep(80);
    check(Math.abs(p1 - p0) > 1, `left stick still spins the claw (moved ${(p1 - p0).toFixed(2)} lanes)`); }
  // ---- open web: stick left / right = rim left / right
  if (lv.o) {
    await setup(lv.o); const no = (await E(() => VORTEX.webInfo())).n;
    const ends = await E(n => { const a = VORTEX.rimPoint(0.5).x, b = VORTEX.rimPoint(n - 0.5).x; return a < b ? [0, n - 1] : [n - 1, 0]; }, no);
    await stick(-1, 0); const L = await lane(); await stick(1, 0); const R = await lane(); await stick(0, 0, 60);
    check(L === ends[0] && R === ends[1], `open web (L${lv.o}, ${no} lanes): full left -> lane ${L} (want ${ends[0]}), full right -> lane ${R} (want ${ends[1]})`);
    await stick(0, -1); const M = await lane(); check(Math.abs(M - (no - 1) / 2) <= 1, `open web: stick straight up -> middle of the web (lane ${M})`);
  } else check(false, 'found an open web');
  const rs = await E(() => VORTEX.rightStick()); check(rs.aims >= 4, `hook reports aims (${rs.aims})`);
  // render once with the help screen to make sure the new control line draws without errors
  await E(() => { VORTEX.freeze(false); }); await sleep(300);
  check(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}
(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await suite(browser, 'desktop 1280x800', { viewport: { width: 1280, height: 800 } });
  const ip = devices['iPhone 14 landscape'] || devices['iPhone 14'];
  await suite(browser, 'iPhone 14 landscape + paired pad', ip);
  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})();
