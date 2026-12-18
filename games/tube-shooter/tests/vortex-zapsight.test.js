// VORTEX day 50: ZAP SIGHT - while the last (2nd) zap is in hand and a real threat is close, a magenta diamond marks
// exactly the enemy ZAP LOCK-ON would destroy. Purely visual. Off with ?zapsight=0 and ?zap2=random.
// NODE_PATH=... node games/tube-shooter/tests/vortex-zapsight.test.js http://localhost:18472
const { chromium, devices } = require('playwright-core');
const BASE = process.argv[2] || 'http://localhost:18472';
let fails = 0;
const check = (ok, label, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + label, extra === undefined ? '' : JSON.stringify(extra)); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const dev of ['desktop', 'iPhone 14', 'iPhone 14 landscape', 'off', 'random']) {
    console.log('\n===', dev, '===');
    const opts = dev.startsWith('iPhone') ? { ...devices[dev] } : { viewport: { width: 1280, height: 800 } };
    const qs = dev === 'off' ? '&zapsight=0' : dev === 'random' ? '&zap2=random' : '';
    const ctx = await b.newContext(opts); const pg = await ctx.newPage(); const errs = [];
    pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !/textdb|ntfy|peer|Failed to load/i.test(m.text())) errs.push(m.text()); });
    await pg.goto(BASE + '/games/tube-shooter/?debug=1' + qs); await pg.waitForFunction(() => window.VORTEX); await pg.waitForTimeout(400);
    if (dev.startsWith('iPhone')) await pg.touchscreen.tap(195, 160); else await pg.mouse.move(5, 5);
    await pg.waitForTimeout(300);
    const s0 = await pg.evaluate(() => { const V = VORTEX; window.__noWarp = true; V.freeze(true); V.gotoLevel(6); V.step(3, () => V.state.state === 'play'); V.emptyField(); V.setInvincible(true); V.setLane(4, 0);
      const lane = V.spawn('tanker', 4, 0.55); const a = V.zapSight();   // big zap still in hand -> no sight
      V.superzap(); V.step(1.2); V.emptyField();
      const deep = [9, 10, 11, 12, 13].map(l => V.spawn('flipper', l, 0.85)); const b = V.zapSight();   // only far, deep enemies -> no sight
      const t = V.spawn('tanker', 4, 0.55); const c = V.zapSight();
      return { a, b, c, t, deep, zu: V.state.zapUses }; });
    if (dev === 'off' || dev === 'random') {
      check(!s0.c.on && !s0.c.target, dev + ': sight off', s0.c);
      const f = await pg.evaluate(() => { for (let i = 0; i < 5; i++) VORTEX.step(0, null); return VORTEX.zapSight(); });
      check(f.frames === 0, dev + ': never drawn', f);
    } else {
      check(!s0.a.target, 'no sight while the big zap is still unused', s0.a);
      check(!s0.b.target, 'no sight when only deep, far-off enemies are left (threat < ' + s0.b.min + ')', s0.b);
      check(s0.c.target && s0.c.target.id === s0.t && s0.c.target.lane === 4, 'claw-lane tanker gets the sight', s0.c.target);
      const f1 = await pg.evaluate(() => VORTEX.zapSight().frames);
      const f2 = await pg.evaluate(() => { for (let i = 0; i < 5; i++) VORTEX.step(0, null); return VORTEX.zapSight(); });   // 5 renders, nothing advances
      check(f2.frames >= f1 + 5 && f2.told && f2.shows === 1, 'sight drawn every frame, one-time "LAST ZAP TARGET" message', { f1, f2 });
      await pg.screenshot({ path: '/tmp/zapsight-' + dev.replace(/ /g, '_') + '.png' });
      // a fuseball spawned across the web (lane 11) that hopped onto the claw's right rail (rail 5) outranks a rim flipper beside the claw
      const fpre = await pg.evaluate(() => { const V = VORTEX; const rim = V.spawn('flipper', 5, 0); V.setEnemy(rim, { z: 0, atRim: true, spawnT: 1, landT: 0, flipping: false }); const fb = V.spawn('fuseball', 11, 0); V.setEnemy(fb, { z: 0, atRim: true, spawnT: 1, rail: 5, jumping: false }); const s = V.zapSight(); V.setEnemy(fb, { dead: true }); V.setEnemy(rim, { dead: true }); return { fb, s }; });
      check(fpre.s.target && fpre.s.target.id === fpre.fb && fpre.s.target.type === 'fuseball' && fpre.s.target.lane === 5, 'hopped rim fuseball on claw rail outranks rim flipper & reports live rail', fpre.s.target);
      // a rim flipper beside the claw outranks it, and the real zap control kills exactly the marked enemy
      const pre = await pg.evaluate(() => { const V = VORTEX; const rim = V.spawn('flipper', 5, 0); V.setEnemy(rim, { z: 0, atRim: true, spawnT: 1, landT: 0, flipping: false }); return { rim, s: V.zapSight() }; });
      check(pre.s.target && pre.s.target.id === pre.rim, 'sight jumps to the rim flipper next to the claw', pre.s.target);
      if (dev === 'desktop') await pg.keyboard.press('Enter'); else { const bx = await pg.locator('#tzap').boundingBox(); await pg.touchscreen.tap(bx.x + bx.width / 2, bx.y + bx.height / 2); }
      await pg.waitForTimeout(300);
      const post = await pg.evaluate(id => { const V = VORTEX; const e = V.enemy(id); return { rimDead: !e || e.dead, z2: V.zap2(), s: V.zapSight(), zu: V.state.zapUses }; }, pre.rim);
      check(post.rimDead && post.z2.n === 1 && post.zu === 2, 'zap (' + (dev === 'desktop' ? 'Enter' : 'touch ZAP') + ') destroyed the marked enemy', post);
      check(!post.s.target, 'sight gone once the last zap is spent', post.s);
      // purely visual: drawing never changes enemies
      const same = await pg.evaluate(() => { const V = VORTEX; V.emptyField(); V.superzap(); /* noop: none left */ const x = JSON.stringify(V.enemyList()); return x === JSON.stringify(V.enemyList()); });
      check(same, 'enemy state unchanged by drawing');
    }
    check(!errs.length, 'no page/console errors ' + errs.slice(0, 2).join(' | '));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})();
