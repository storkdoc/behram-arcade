// VORTEX 2026-12-08: FUSEBALL HOP TELL. (1) A rim fuseball one rail off the claw's edge coils for FUSE_HOP_TELL.wind s
// (arc + landing ring drawn, 'fusehop' cue) before it hops onto the claw's rail; (2) standing still is still lethal;
// (3) stepping one lane away during the coil survives and the coil is cancelled; (4) a hop that does NOT land on the
// claw's rails happens at the normal pace (no coil). Desktop, iPhone 14 (+ landscape), no console errors.
//   python3 -m http.server 8137   then   NODE_PATH=/path/to/node_modules node games/tube-shooter/tests/vortex-hoptell.test.js http://localhost:8137
const { chromium, devices } = require('playwright-core');
const BASE = process.argv[2] || 'http://localhost:8137';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
let fails = 0;
const check = (ok, label) => { console.log((ok ? 'PASS ' : 'FAIL ') + label); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function suite(browser, label, ctxOpts) {
  console.log(`\n=== ${label} ===`);
  const ctx = await browser.newContext(ctxOpts), page = await ctx.newPage(), errs = [];
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  await page.goto(BASE + '/games/tube-shooter/?debug=1', { waitUntil: 'load' }); await sleep(500);
  await page.evaluate(() => { window.__noWarp = true; window.__noTokens = true; VORTEX.freeze(true); VORTEX.setLives(9); VORTEX.gotoLevel(6); VORTEX.step(4, () => VORTEX.state.state === 'play'); });
  const fresh = () => page.evaluate(() => {
    VORTEX.setInvincible(false); VORTEX.setLives(9);
    if (VORTEX.state.state !== 'play') { VORTEX.step(8, () => VORTEX.state.state === 'play'); }
    for (const e of VORTEX.enemyList()) VORTEX.setEnemy(e.id, { dead: true }); VORTEX.emptyField(); VORTEX.setLane(3, 0); VORTEX.step(1 / 60);
  });
  await page.evaluate(() => { window.__fd = () => { const d = VORTEX.fuseDeaths(); return d.arrive + d.chase + d.rimjump; }; });
  await fresh();
  // put a rim fuseball on rail `rail`, settled (no landing flare), ready to hop
  await page.evaluate(() => { window.__rim = (rail) => { const id = VORTEX.spawn('fuseball', ((rail % 16) + 16) % 16, 0); VORTEX.setEnemy(id, { rail, z: 0, atRim: true, jumping: false, rimAge: 9, rimTimer: 9, pause: 0, dropping: false, rimHops: 0, mdir: 1 }); return id; }; });
  // 1 + 2. coil then hop onto the claw's left rail; standing still dies
  let r = await page.evaluate(() => {
    const pl = VORTEX.playerLane(), id = window.__rim(pl - 1), h0 = VORTEX.fuseHopTell(), d0 = window.__fd(), c0 = VORTEX.fuseChase().hopon;
    let t = 0, jumpT = -1, coilSeen = false, frames0 = h0.frames;
    for (let i = 0; i < 240 && window.__fd() === d0; i++) { VORTEX.setEnemy(id, { rimTimer: 9 }); VORTEX.step(1 / 120, null, i % 4 !== 0); t += 1 / 120;
      const h = VORTEX.fuseHopTell(); if (h.coiling.some(c => c.id === id && c.to === pl)) coilSeen = true;
      const e = VORTEX.enemyList().find(x => x.id === id); if (jumpT < 0 && h.hops > h0.hops) jumpT = t; }
    const h1 = VORTEX.fuseHopTell();
    return { jumpT, killT: window.__fd() > d0 ? t : -1, coilSeen, wind: h1.wind, frames: h1.frames - frames0, waits: h1.waits - h0.waits, hopon: VORTEX.fuseChase().hopon - c0 };
  });
  check(r.coilSeen && r.jumpT >= r.wind - 0.01, `the fuseball coils >= ${r.wind}s before hopping onto the claw's rail (${JSON.stringify(r)})`);
  check(r.frames > 0 && r.waits === 1, `the coil arc is drawn and cued once (frames ${r.frames}, cues ${r.waits})`);
  check(r.killT > 0 && r.killT < r.wind + 0.6 && r.hopon === 1, `standing still is still lethal (killed at ${r.killT.toFixed(2)} s, hopon ${r.hopon})`);
  await page.evaluate(() => VORTEX.step(8, () => VORTEX.state.state === 'play'));
  await fresh();
  // 3. step away during the coil: survive, coil cancelled
  r = await page.evaluate(() => {
    const pl = VORTEX.playerLane(), id = window.__rim(pl - 1), d0 = window.__fd(), lives0 = VORTEX.state.lives;
    for (let i = 0; i < 18; i++) { VORTEX.setEnemy(id, { rimTimer: 9 }); VORTEX.step(1 / 120); }   // 0.15 s into the coil
    const mid = VORTEX.fuseHopTell().coiling.some(c => c.id === id);
    VORTEX.setLane(pl + 1, 0);
    for (let i = 0; i < 120; i++) { VORTEX.setEnemy(id, { rimTimer: 9, pause: 99 }); VORTEX.step(1 / 120); }
    return { mid, died: window.__fd() - d0, lives: VORTEX.state.lives - lives0, coiling: VORTEX.fuseHopTell().coiling.length, st: VORTEX.state.state };
  });
  check(r.mid && r.died === 0 && r.lives === 0 && r.coiling === 0 && r.st === 'play', `stepping one lane away mid-coil survives and cancels the coil (${JSON.stringify(r)})`);
  await fresh();
  // 4. a hop that lands two rails off the claw is not delayed
  r = await page.evaluate(() => {
    const pl = VORTEX.playerLane(), id = window.__rim(pl - 3), h0 = VORTEX.fuseHopTell(); let t = 0, hopT = -1;
    for (let i = 0; i < 120; i++) { VORTEX.setEnemy(id, { rimTimer: 9 }); VORTEX.step(1 / 120); t += 1 / 120; const e = VORTEX.enemyList().find(x => x.id === id); if (hopT < 0 && e && (e.rail !== pl - 3)) { hopT = t; break; } }
    const h = VORTEX.fuseHopTell();
    return { hopT, waits: h.waits - h0.waits };
  });
  check(r.hopT > 0 && r.hopT < 0.6 && r.waits === 0, `a hop that lands off the claw's rails is not delayed (${JSON.stringify(r)})`);
  check(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}
(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    await suite(browser, 'desktop 1440x900', { viewport: { width: 1440, height: 900 } });
    await suite(browser, 'iPhone 14', devices['iPhone 14']);
    await suite(browser, 'iPhone 14 landscape', devices['iPhone 14 landscape']);
  } finally { await browser.close(); }
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})();
