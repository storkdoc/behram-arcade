// VORTEX 2026-12-03: PIVOT TELL. A rim grabber next to the claw must wind up RIM_TELL.wind s before it may flip INTO the
// claw's lane, that flip takes >= RIM_TELL.flip s, the pivot rail is drawn charging, and the answer (slide off the facing
// edge with a real key tap, then rim-shoot it when it lands) works. Flips that are not into the claw's lane are unchanged.
// NODE_PATH=... node games/tube-shooter/tests/vortex-pivottell.test.js http://localhost:18472
const { chromium, devices } = require('playwright-core');
const BASE = process.argv[2] || 'http://localhost:18472';
let fails = 0;
const check = (ok, label, extra) => { console.log((ok ? 'PASS ' : 'FAIL ') + label, extra === undefined ? '' : JSON.stringify(extra)); if (!ok) fails++; };
const setup = (L) => {   // claw in lane 4 on the edge facing lane 5; a flipper settled on the rim in lane 5
  const V = VORTEX; V.freeze(true); V.gotoLevel(L); V.step(3, () => V.state.state === 'play', true);
  V.emptyField(); V.setInvincible(false); V.setLane(4, 1);
  const id = V.spawn('flipper', 5, 0); V.setEnemy(id, { z: 0, spawnT: 1, landT: 0, flipping: false, pause: 0, adjT: 0 });
  return id;
};
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const dev of ['desktop', 'iPhone 14', 'iPhone 14 landscape']) {
    console.log('\n===', dev, '===');
    const opts = dev === 'desktop' ? { viewport: { width: 1440, height: 900 } } : { ...devices[dev] };
    const ctx = await b.newContext(opts); const pg = await ctx.newPage(); const errs = [];
    pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await pg.goto(BASE + '/games/tube-shooter/?debug=1'); await pg.waitForFunction(() => window.VORTEX);
    await pg.waitForTimeout(400);
    const r = await pg.evaluate((setupSrc) => {
      const setup = eval(setupSrc), V = VORTEX, out = {};
      out.P = V.params(13); out.tell = V.rimTell();
      // 1) stand still on the facing edge: the grab now comes after the wind-up, not ~0.12 s after it arrives
      let id = setup(13); const f0 = V.rimTell().frames;
      V.step(0.15); out.mid = { e: V.enemy(id), alive: V.deathKind() === null, adj: V.rimTell().adj, framesDrawn: V.rimTell().frames - f0 };
      id = setup(13); out.grabAt = V.step(1.5, () => V.deathKind() === 'capture', true) ; out.kind = V.deathKind();
      // 2) a flipper two lanes away still hops at the normal rim speed (only the flip INTO the claw's lane is held)
      id = setup(13); V.setEnemy(id, { lane: 7 }); out.farHop = V.step(0.5, () => V.enemy(id) && V.enemy(id).flipping, true);
      return out;
    }, `(${setup.toString()})`);
    const oldGrab = r.P.rimPause + r.P.rimFlipDur * 0.5;
    check(r.tell.wind >= 0.22 && r.tell.flip >= 0.15, 'RIM_TELL constants', r.tell);
    check(r.mid.alive && r.mid.e && !r.mid.e.flipping && r.mid.e.lane === 5, 'L13: 0.15 s next to the claw it is still winding up (old rule grabbed by ~' + oldGrab.toFixed(2) + ' s)', r.mid);
    check(r.mid.framesDrawn > 0 && r.mid.adj.length === 1, 'pivot rail charge is drawn', r.mid);
    check(r.kind === 'capture' && r.grabAt >= r.tell.wind + r.tell.flip * 0.5 - 0.02 && r.grabAt < 0.6, `standing still on the facing edge is still a grab, at ${r.grabAt.toFixed(3)} s`, r.grabAt);
    check(r.farHop <= r.P.rimPause + 0.02, `a flipper 3 lanes away hops at the normal rim pace (${r.farHop.toFixed(3)} s)`, r.farHop);
    if (dev === 'desktop') {
      // 3) the answer with real keys: tap → to slide off the facing edge during the wind-up, let it land, rim-shoot it
      await pg.evaluate((setupSrc) => { const setup = eval(setupSrc); window.__pid = setup(13); VORTEX.step(0.08, null, true); }, `(${setup.toString()})`);
      await pg.keyboard.down('ArrowRight'); await pg.evaluate(() => VORTEX.step(0.02, null, true)); await pg.keyboard.up('ArrowRight');
      const s1 = await pg.evaluate(() => { const V = VORTEX; V.step(0.36, null, true); return { sub: V.state.sub, lane: V.state.lane, e: V.enemy(window.__pid), dead: V.state.state === 'dying', st: V.state.state, lives: V.state.lives }; });
      await pg.keyboard.down('Space');
      const s2 = await pg.evaluate(() => { const V = VORTEX; V.step(0.15, null, true); return { e: V.enemy(window.__pid), dead: V.state.state === 'dying', st: V.state.state, lives: V.state.lives }; });
      await pg.keyboard.up('Space');
      check(s1.lane === 4 && s1.sub !== 1 && !s1.dead && s1.e && s1.e.lane === 4, 'real → tap slid off the edge; the flipper landed in the claw lane without grabbing', s1);
      check(!s2.e && !s2.dead && s2.lives === s1.lives, 'real Space rim-shot killed it inside the settle window', s2);
    }
    check(!errs.length, 'no console errors ' + errs.join(' | '));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASS'); process.exit(fails ? 1 : 0);
})();
