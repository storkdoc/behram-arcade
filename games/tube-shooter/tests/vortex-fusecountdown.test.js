// VORTEX day 58: FUSE COUNTDOWN - while the BURNING FUSE hunt clock runs, a 'FUSE n' readout under LEVEL shows the whole
// seconds left (7..1). ?huntfuse=0 (old endless hunt) shows none.
// NODE_PATH=... node games/tube-shooter/tests/vortex-fusecountdown.test.js http://localhost:8796
const { chromium, devices } = require('playwright-core');
const BASE = process.argv[2] || 'http://localhost:8796';
let fails = 0;
const check = (ok, label, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + label, extra === undefined ? '' : JSON.stringify(extra)); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const dev of ['desktop', 'iPhone 14', 'iPhone 14 landscape', 'off']) {
    console.log('\n===', dev, '===');
    const opts = dev.startsWith('iPhone') ? { ...devices[dev] } : { viewport: { width: 1280, height: 800 } };
    const ctx = await b.newContext(opts);
    const pg = await ctx.newPage(); const errs = [];
    await pg.route(/textdb\.dev|ntfy\.sh/, r => r.abort());
    pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !/textdb|ntfy|peer|Failed to load|ERR_FAILED/i.test(m.text())) errs.push(m.text()); });
    await pg.goto(BASE + '/games/tube-shooter/?debug=1' + (dev === 'off' ? '&huntfuse=0' : '')); await pg.waitForFunction(() => window.VORTEX); await pg.waitForTimeout(400);
    if (dev.startsWith('iPhone')) { const vp = pg.viewportSize(); await pg.touchscreen.tap(vp.width / 2, vp.height / 2); await pg.waitForTimeout(300); await pg.touchscreen.tap(vp.width / 2, vp.height / 2); }
    else { await pg.keyboard.press('Space'); await pg.waitForTimeout(300); await pg.keyboard.press('Space'); }
    await pg.waitForTimeout(400);
    const r = await pg.evaluate(() => { const V = VORTEX; window.__noWarp = true; window.__noPups = true; V.freeze(true); V.setLives(9); V.gotoLevel(5); V.step(4, () => V.state.state === 'play');
      V.emptyField(); V.setInvincible(true); V.setLane(2, 0);
      const dec = V.spawn('flipper', 10, 1); V.spawn('fuseball', 6, 0.8); V.spawn('fuseball', 12, 0.8);
      V.step(1, null, true); const before = V.huntFuse();
      V.kill(dec, true);
      const seen = []; const lf0 = V.huntFuse().labelFrames;
      for (let i = 0; i < 64; i++) { V.step(0.1); V.step(0); const h = V.huntFuse(); if (!h.live) break; seen.push([+h.left.toFixed(2), h.label]); }
      const lf1 = V.huntFuse().labelFrames; V.step(1.2, null, true); return { lf0, lf1, before, seen, over: V.huntFuse(), sw: document.documentElement.scrollWidth, iw: innerWidth }; });
    
    if (dev === 'off') {
      check(r.seen.every(s => !/^FUSE/.test(s[1] || '')) && !(r.lf1 > 0), 'off: no countdown without the fuse clock', { labelFrames: r.lf1, n: r.seen.length });
    } else {
      check(!(r.before.labelFrames > 0) || !r.before.live, 'no countdown before the hunt starts', r.before);
      const bad = r.seen.filter(([left, lab]) => lab !== 'FUSE ' + Math.max(1, Math.ceil(left - 1e-6)));
      check(r.seen.length > 20 && bad.length === 0, 'readout shows the whole seconds left on every hunt frame', { frames: r.seen.length, bad: bad.slice(0, 3), first: r.seen[0], last: r.seen[r.seen.length - 1] });
      const nums = [...new Set(r.seen.map(s => s[1]))];
      check(nums.length >= 5, 'readout counts down through the hunt', nums);
      check(r.lf1 - r.lf0 >= 20, 'readout is actually drawn on the canvas', { lf0: r.lf0, lf1: r.lf1 });
      check(r.over.fizzled >= 1, 'fuseballs still fizzle at the end of the 7 s clock', { fizzled: r.over.fizzled });
    }
    check(r.sw <= r.iw, 'no horizontal overflow', { sw: r.sw, iw: r.iw });
    check(!errs.length, 'no page/console errors ' + errs.slice(0, 2).join(' | '));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})();
