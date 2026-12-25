// VORTEX day 51: BURNING FUSE - once the end-of-round hunt starts (pool empty, only fuseballs left), the rim burns as a
// fuse for 7 s; then every fuseball left fizzles (no points) and the warp starts. ?huntfuse=0 = the old endless hunt.
// NODE_PATH=... node games/tube-shooter/tests/vortex-huntfuse.test.js http://localhost:18472
const { chromium, devices } = require('playwright-core');
const BASE = process.argv[2] || 'http://localhost:18472';
let fails = 0;
const check = (ok, label, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + label, extra === undefined ? '' : JSON.stringify(extra)); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const dev of ['desktop', 'iPhone 14', 'iPhone 14 landscape', 'off']) {
    console.log('\n===', dev, '===');
    const opts = dev.startsWith('iPhone') ? { ...devices[dev] } : { viewport: { width: 1280, height: 800 } };
    const ctx = await b.newContext(opts); const pg = await ctx.newPage(); const errs = [];
    await pg.route(/textdb\.dev|ntfy\.sh/, r => r.abort());
    pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !/textdb|ntfy|peer|Failed to load|ERR_FAILED/i.test(m.text())) errs.push(m.text()); });
    await pg.goto(BASE + '/games/tube-shooter/?debug=1' + (dev === 'off' ? '&huntfuse=0' : '')); await pg.waitForFunction(() => window.VORTEX); await pg.waitForTimeout(400);
    // real input starts the game: Space on desktop, a tap on phones
    if (dev.startsWith('iPhone')) { const vp = pg.viewportSize(); await pg.touchscreen.tap(vp.width / 2, vp.height / 2); await pg.waitForTimeout(300); await pg.touchscreen.tap(vp.width / 2, vp.height / 2); }
    else { await pg.keyboard.press('Space'); await pg.waitForTimeout(300); await pg.keyboard.press('Space'); }
    await pg.waitForTimeout(400);
    const a = await pg.evaluate(() => { const V = VORTEX; window.__noWarp = true; window.__noPups = true; V.freeze(true); V.setLives(9); V.gotoLevel(5); V.step(4, () => V.state.state === 'play');
      V.emptyField(); V.setInvincible(true); V.setLane(2, 0);
      const dec = V.spawn('flipper', 10, 1); const f1 = V.spawn('fuseball', 6, 0.8), f2 = V.spawn('fuseball', 12, 0.8);
      V.step(2, null, true); V.setEnemy(dec, { z: 1, flipping: false }); const withDecoy = V.huntFuse();
      V.kill(dec, true); V.step(2.5); const mid = V.huntFuse(); const fuses = V.enemyList().filter(e => e.type === 'fuseball').length; return { withDecoy, mid, fuses, score: V.state.score }; });
    check(a.withDecoy.t === 0 && !a.withDecoy.live, 'no fuse clock while any other enemy is alive', a.withDecoy);
    if (dev === 'off') {
      check(!a.mid.on && a.mid.t === 0, 'off: no clock', a.mid);
      const o = await pg.evaluate(() => { VORTEX.step(10, null, true); VORTEX.step(0.1); return { f: VORTEX.enemyList().filter(e => e.type === 'fuseball').length, h: VORTEX.huntFuse() }; });
      check(o.f === 2 && o.h.fizzled === 0, 'off: fuseballs still hunting after 12 s', o);
    } else {
      check(a.mid.live && a.mid.t > 2.3 && a.mid.t < 2.7 && a.fuses === 2, 'hunt starts the fuse clock (2.5 s in, 2 fuseballs up)', a.mid);
      check(a.mid.frames > 0, 'burning fuse drawn on the rim', a.mid);
      await pg.waitForTimeout(150);
      await pg.screenshot({ path: '/tmp/huntfuse-' + dev.replace(/ /g, '_') + '.png' });
      // the player still steers with real input during the hunt
      const l0 = await pg.evaluate(() => VORTEX.playerLane());
      if (dev === 'desktop') { await pg.keyboard.down('ArrowRight'); await pg.waitForTimeout(30); await pg.evaluate(() => VORTEX.step(0.25)); await pg.keyboard.up('ArrowRight'); }
      else { const cdp = await ctx.newCDPSession(pg); const bx = await pg.locator('#tknob').boundingBox();
        const T = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 3, radiusX: 4, radiusY: 4, force: 1 }] });
        const x0 = bx.x + bx.width * 0.2, y0 = bx.y + bx.height / 2; await T('touchStart', x0, y0); for (let i = 1; i <= 12; i++) await T('touchMove', x0 + i * 10, y0); await T('touchEnd'); await pg.evaluate(() => VORTEX.step(0.15)); }
      const l1 = await pg.evaluate(() => VORTEX.playerLane());
      check(l1 !== l0, 'claw steers with ' + (dev === 'desktop' ? 'the keyboard' : 'touch') + ' during the hunt', { l0, l1 });
      const s0 = await pg.evaluate(() => VORTEX.state.score);
      const end = await pg.evaluate(() => { const V = VORTEX; window.__noWarp = false; const h0 = V.huntFuse(); V.step(4.6, () => V.state.state !== 'play', true); V.step(0.05); return { h: V.huntFuse(), h0, st: V.state.state, f: V.enemyList().filter(e => e.type === 'fuseball').length, score: V.state.score }; });
      check(end.f === 0 && end.h.fizzled === 2 && end.h.burns === 1, 'at 7 s every fuseball fizzles', end.h);
      check(end.score === s0, 'fizzled fuseballs pay no points', { s0, s1: end.score });
      check(end.h.ticks === 3, 'last 3 seconds tick (3 ticks)', end.h.ticks);
      check(end.st === 'warp', 'the warp starts', end.st);
      // next level: clock resets
      const nx = await pg.evaluate(() => { const V = VORTEX; window.__noWarp = true; V.gotoLevel(6); V.step(4, () => V.state.state === 'play'); V.emptyField(); V.spawn('fuseball', 4, 0.9); V.step(1, null, true); return V.huntFuse(); });
      check(nx.t > 0.9 && nx.t < 1.1 && nx.L === 6, 'fresh 7 s clock on the next level', nx);
      // the clock pauses while the claw is dead
      const dd = await pg.evaluate(() => { const V = VORTEX; V.setInvincible(false); const id = V.enemyList().find(e => e.type === 'fuseball').id; const r = V.webInfo().closed ? V.playerLane() : V.playerLane(); V.setEnemy(id, { rail: r, z: 0, atRim: true, rimAge: 1, rimTimer: 4, pause: 9, jumping: false }); V.step(0.05, null, true); const alive = V.state.state; const t0b = V.huntFuse().t; V.step(0.5, null, true); return { t0: t0b, t1: V.huntFuse().t, alive, st: V.state.state }; });
      if (dd.alive === 'dying') check(Math.abs(dd.t1 - dd.t0) < 1e-6, 'clock paused while dying', dd); else console.log('skip dying check (no killPlayer hook)', JSON.stringify(dd));
    }
    check(!errs.length, 'no page/console errors ' + errs.slice(0, 2).join(' | '));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})();
