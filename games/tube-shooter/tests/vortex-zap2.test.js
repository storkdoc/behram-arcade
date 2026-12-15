// VORTEX day 49: ZAP LOCK-ON - the second Superzapper kills the most dangerous enemy (rim, nearest the claw), not a random one.
// NODE_PATH=... node games/tube-shooter/tests/vortex-zap2.test.js http://localhost:18472
const { chromium, devices } = require('playwright-core');
const BASE = process.argv[2] || 'http://localhost:18472';
let fails = 0;
const check = (ok, label, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + label, extra === undefined ? '' : JSON.stringify(extra)); if (!ok) fails++; };
const setup = (V, near) => {
  window.__noWarp = true; V.freeze(true); V.gotoLevel(6); V.step(3, () => V.state.state === 'play'); V.emptyField(); V.setInvincible(true); V.setLane(4, 0);
  V.superzap(); V.step(1.2); V.emptyField();                    // spend the big zap on an empty field
  const ids = {};
  ids.deep = []; for (const l of [9, 10, 11, 12, 13]) ids.deep.push(V.spawn('flipper', l, 0.85));
  ids.lane = V.spawn('tanker', 4, 0.55);                       // in the claw's lane, mid-tube
  if (near) { ids.rim = V.spawn('flipper', 5, 0); V.setEnemy(ids.rim, { z: 0, atRim: true, spawnT: 1, landT: 0, flipping: false }); }
  return ids;
};
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const dev of ['desktop', 'iPhone 14', 'random']) {
    console.log('\n===', dev, '===');
    const opts = dev === 'iPhone 14' ? { ...devices[dev] } : { viewport: { width: 1280, height: 800 } };
    const ctx = await b.newContext(opts); const pg = await ctx.newPage(); const errs = [];
    pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !/textdb|ntfy|peer|Failed to load/i.test(m.text())) errs.push(m.text()); });
    await pg.goto(BASE + '/games/tube-shooter/?debug=1' + (dev === 'random' ? '&zap2=random' : '')); await pg.waitForFunction(() => window.VORTEX);
    await pg.waitForTimeout(400);
    if (dev === 'random') {
      const r = await pg.evaluate(setup => { const V = VORTEX; const f = eval('(' + setup + ')'); let rimKilled = 0; const T = 30;
        for (let i = 0; i < T; i++) { const ids = f(V, true); V.superzap(); V.step(0.05); if (!V.enemy(ids.rim) || V.enemy(ids.rim).dead) rimKilled++; }
        return { smart: V.zap2().smart, rimKilled, T }; }, setup.toString());
      check(r.smart === false, '?zap2=random turns lock-on off', r);
      check(r.rimKilled < r.T * 0.6, 'random rule rarely picks the rim flipper (arcade behaviour kept)', r);
    } else {
      // first zap (big) via the real control, then the 2nd via the real control too
      if (dev === 'desktop') await pg.mouse.move(5, 5); else await pg.touchscreen.tap(195, 160);   // first gesture unlocks audio
      await pg.waitForTimeout(300);
      const ids = await pg.evaluate(setup => { const f = eval('(' + setup + ')'); const ids = f(VORTEX, false); VORTEX.freeze(false); return ids; }, setup.toString());
      const press = async () => { if (dev === 'desktop') await pg.keyboard.press('Enter'); else { const bx = await pg.locator('#tzap').boundingBox(); await pg.touchscreen.tap(bx.x + bx.width / 2, bx.y + bx.height / 2); } };
      const mid = await pg.evaluate(ids => { const V = VORTEX; V.freeze(true); V.emptyField(); V.setLane(4, 0);
        const deep = [9, 10, 11, 12, 13].map(l => V.spawn('flipper', l, 0.85)); const lane = null;
        const rim = V.spawn('flipper', 6, 0); V.setEnemy(rim, { z: 0, atRim: true, spawnT: 1, landT: 0, flipping: false });
        const rim2 = V.spawn('flipper', 5, 0); V.setEnemy(rim2, { z: 0, atRim: true, spawnT: 1, landT: 0, flipping: false });
        V.freeze(false); return { deep, lane, rim, rim2, zu: V.state.zapUses }; }, ids);
      await press(); await pg.waitForTimeout(500);
      const r = await pg.evaluate(m => { const V = VORTEX; V.freeze(true); const alive = id => { const e = V.enemy(id); return !!e && !e.dead; };
        return { z2: V.zap2(), rim2: alive(m.rim2), rim: alive(m.rim), deep: m.deep.filter(alive).length, zu: V.state.zapUses }; }, mid);
      check(r.z2.smart && r.z2.n === 1, '2nd zap fired once via ' + (dev === 'desktop' ? 'Enter key' : 'touch ZAP button'), r.z2);
      check((r.rim2 !== r.rim) && r.deep === 5, 'killed one rim flipper (the nearer one; rim flippers move live), no deep enemy', r);
      check(r.z2.last && r.z2.last.d <= 1 && r.z2.last.z === 0, 'lock-on target was on the rim next to the claw', r.z2.last);
      check(r.z2.told, 'first lock-on message shown', r.z2);
      // no rim enemy: the claw-lane enemy closest to the rim wins over deeper ones
      const r2 = await pg.evaluate(setup => { const V = VORTEX; const f = eval('(' + setup + ')'); const ids = f(V, false); V.superzap(); V.step(0.05);
        const e = V.enemy(ids.lane); return { laneDead: !e || e.dead, last: V.zap2().last }; }, setup.toString());
      check(r2.laneDead && r2.last.d === 0, 'no rim threat: claw-lane enemy is the target', r2);
    }
    check(!errs.length, 'no page/console errors ' + errs.slice(0, 2).join(' | '));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})();
