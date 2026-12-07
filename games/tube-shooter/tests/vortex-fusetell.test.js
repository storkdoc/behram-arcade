// VORTEX 2026-12-06: FUSEBALL FAIR TELL. (1) A fuseball climbing the last stretch of the tube never hops sideways onto
// one of the claw's rails (it may still hop elsewhere); (2) a landing on the claw's rail always shows at least
// FUSE_MIN_TELL s of warning (streak + flare) before it can kill; (3) a full-streak landing still kills after the normal
// 0.2 s flare; (4) standing still is still lethal; (5) stepping off during the longer flare survives. Desktop, iPhone 14
// (+ landscape), no console errors.
//   python3 -m http.server 8137   then   NODE_PATH=/path/to/node_modules node games/tube-shooter/tests/vortex-fusetell.test.js http://localhost:8137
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
  // 1. late hop onto a claw rail is refused; the same hop away from the claw still happens
  let r = await page.evaluate(() => {
    const pl = VORTEX.playerLane(), R = Math.random; const f0 = VORTEX.fuseFair();
    // rail pl-1 is one off the claw's left edge; Math.random -> 0.9 makes every jump roll fire and pick +1 (toward rail pl)
    const id = VORTEX.spawn('fuseball', pl - 1, 0.2); VORTEX.setEnemy(id, { rail: pl - 1, z: 0.2, atRim: false, jumping: false, mdir: -1 });
    let hopped = false; Math.random = () => 0.0;   // 0 < 0.9*dt -> jump roll fires; 0 < 0.5 -> d = -1 ... set below per case
    try { Math.random = (() => { let k = 0; return () => (k++ % 2 === 0 ? 0 : 0.9); })(); for (let i = 0; i < 6; i++) { VORTEX.step(1 / 120); const e = VORTEX.enemyList().find(x => x.id === id); if (e && e.rail !== pl - 1) hopped = true; } }
    finally { Math.random = R; }
    const f1 = VORTEX.fuseFair(); const e = VORTEX.enemyList().find(x => x.id === id);
    return { hopped, blocked: f1.lateHops - f0.lateHops, rail: e && e.rail, pl };
  });
  check(!r.hopped && r.blocked >= 1, `a fuseball in the landing stretch does not hop onto the claw's rail (${JSON.stringify(r)})`);
  await fresh();
  r = await page.evaluate(() => {
    const pl = VORTEX.playerLane(), R = Math.random;
    const id = VORTEX.spawn('fuseball', pl - 1, 0.2); VORTEX.setEnemy(id, { rail: pl - 1, z: 0.2, atRim: false, jumping: false, mdir: -1 });
    let jumped = false;
    try { Math.random = () => 0; for (let i = 0; i < 3; i++) { VORTEX.step(1 / 120); const e = VORTEX.enemyList().find(x => x.id === id); if (e && (e.rail !== pl - 1 || VORTEX.fuseOpen(id) !== undefined && e.jumping)) jumped = true; } }
    finally { Math.random = R; }
    Math.random = () => 0.99; try { for (let i = 0; i < 60; i++) VORTEX.step(1 / 120); } finally { Math.random = R; }
    const e = VORTEX.enemyList().find(x => x.id === id);
    return { rail: e && e.rail, pl };
  });
  check(r.rail === r.pl - 2, `the same fuseball may still hop AWAY from the claw (rail ${r.rail}, claw lane ${r.pl})`);
  await fresh();
  // 2. short-streak landing on the claw rail: not lethal before FUSE_MIN_TELL, still lethal if you stay
  r = await page.evaluate(() => {
    const pl = VORTEX.playerLane(); const id = VORTEX.spawn('fuseball', pl, 0.02); VORTEX.setEnemy(id, { rail: pl, z: 0.02, atRim: false, jumping: false, mdir: -1 });
    const R = Math.random; Math.random = () => 0.99; let t = 0, firstWarn = -1, killT = -1, landT = -1; const d0 = window.__fd();
    try { for (let i = 0; i < 240 && window.__fd() === d0; i++) { VORTEX.setEnemy(id, { jumping: false, rimTimer: 9, mdir: -1 }); VORTEX.step(1 / 120); t += 1 / 120;
      const w = VORTEX.fuseWarn().threats.some(x => x.id === id && x.landing); if (w && firstWarn < 0) firstWarn = t;
      const e = VORTEX.enemyList().find(x => x.id === id); if (e && e.atRim && landT < 0) landT = t; } }
    finally { Math.random = R; }
    if (window.__fd() > d0) killT = t;
    return { firstWarn, landT, killT, kind: window.__fd() > d0 ? 'fuse' : null, fair: VORTEX.fuseFair() };
  });
  check(r.kind === 'fuse' && r.killT - r.firstWarn >= r.fair.minTell - 0.02, `a short-streak landing shows >= ${r.fair.minTell}s of warning before it kills (${(r.killT - r.firstWarn).toFixed(3)} s; ${JSON.stringify(r)})`);
  check(r.fair.extended >= 1, `the flare was lengthened (extended ${r.fair.extended})`);
  await page.evaluate(() => VORTEX.step(8, () => VORTEX.state.state === 'play'));
  await fresh();
  // 3. full-streak landing: unchanged 0.2 s flare
  r = await page.evaluate(() => {
    const pl = VORTEX.playerLane(); const id = VORTEX.spawn('fuseball', pl, 0.3); VORTEX.setEnemy(id, { rail: pl, z: 0.3, atRim: false, jumping: false, mdir: -1 });
    const R = Math.random; Math.random = () => 0.99; let t = 0, landT = -1; const x0 = VORTEX.fuseFair().extended, d0 = window.__fd();
    try { for (let i = 0; i < 360 && window.__fd() === d0; i++) { VORTEX.setEnemy(id, { jumping: false, rimTimer: 9, mdir: -1 }); VORTEX.step(1 / 120); t += 1 / 120; const e = VORTEX.enemyList().find(x => x.id === id); if (e && e.atRim && landT < 0) landT = t; } }
    finally { Math.random = R; }
    return { after: t - landT, landT, kind: window.__fd() > d0 ? 'fuse' : null, ext: VORTEX.fuseFair().extended - x0 };
  });
  check(r.kind === 'fuse' && r.landT > 0 && r.after < 0.3 && r.ext === 0, `a full-streak landing still kills after the normal flare (${JSON.stringify(r)})`);
  await page.evaluate(() => VORTEX.step(8, () => VORTEX.state.state === 'play'));
  await fresh();
  // 4. stepping off during the lengthened flare survives
  r = await page.evaluate(() => {
    const pl = VORTEX.playerLane(); const id = VORTEX.spawn('fuseball', pl, 0.02); VORTEX.setEnemy(id, { rail: pl, z: 0.02, atRim: false, jumping: false, mdir: -1 });
    const R = Math.random; Math.random = () => 0.99; const lives0 = VORTEX.state.lives, d0 = window.__fd(); let landed = false;
    try { for (let i = 0; i < 200; i++) { VORTEX.setEnemy(id, { jumping: false, rimTimer: 9, pause: 99, mdir: -1 }); VORTEX.step(1 / 120); const e = VORTEX.enemyList().find(x => x.id === id); if (e && e.atRim && !landed) { landed = true; for (let k = 0; k < 24; k++) VORTEX.step(1 / 120); VORTEX.setLane(pl + 3, 0); } } }
    finally { Math.random = R; }
    return { landed, died: window.__fd() - d0, lives: VORTEX.state.lives - lives0, st: VORTEX.state.state };
  });
  check(r.landed && r.died === 0 && r.lives === 0 && r.st === 'play', `stepping off 0.2 s after a short-streak landing survives (${JSON.stringify(r)})`);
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
