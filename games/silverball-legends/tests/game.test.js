/* Silverball Legends: browser smoke test (Playwright + SwiftShader WebGL).
   Every table loads and renders in landscape and portrait, the menu has PLAY / online duel / join-in-progress /
   high scores / how-to (no local two-player), keyboard flippers + plunger work, touch halves flip, the touch
   plunger launches, nudge -> danger -> tilt, attract mode plays itself, a played game ends in initials entry
   and the per-table leaderboard + grand champion update, no page errors.
   Run from the repo root:  python3 -m http.server 8731 &   then
     NODE_PATH=<dir with playwright-core> node games/silverball-legends/tests/game.test.js */
const { chromium } = require('playwright-core');
const URL = process.env.URL || 'http://localhost:8731/games/silverball-legends/';
let fails = 0; const check = (ok, msg, extra) => { if (!ok) fails++; console.log((ok ? '  PASS ' : '  FAIL ') + msg + (extra !== undefined && !ok ? ' ' + JSON.stringify(extra) : '')); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const open = async (vp, touch) => { const c = await b.newContext({ viewport: vp, hasTouch: !!touch, isMobile: !!touch }); const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/404|Failed to load resource/.test(m.text())) errs.push(m.text()); }); await p.goto(URL); await p.waitForFunction(() => window.SBL && SBL.api && SBL.world); return p; };
  const p = await open({ width: 1280, height: 800 });
  const labels = await p.$$eval('#menu button.b', bs => bs.map(b => b.textContent.trim()));
  check(['PLAY', 'TWO-PLAYER DUEL (ONLINE)', 'JOIN TWO-PLAYER GAME IN PROGRESS', 'HIGH SCORES', 'HOW TO PLAY'].every(l => labels.includes(l)) && !labels.some(l => /LOCAL|SAME|SPLIT/.test(l)), 'menu: play, online duel, join in progress, high scores, how to play (no local 2P)', labels);
  check(await p.$eval('#home', a => a.getAttribute('href') === '../../' && /ARCADE/.test(a.textContent)) && await p.evaluate(() => !!window.MOOD_STICKER_CONFIG), 'arcade link + mood sticker present');
  check(!(await p.content()).match(/jurassic|williams|bally|stern|<video/i), 'no film/brand names and no <video> in the page');
  // attract mode plays itself
  await p.waitForTimeout(4000); check(await p.evaluate(() => SBL.mode === 'attract' && SBL.world.balls.some(b => b.y > 0.15)), 'attract mode: the demo plunges and plays');
  for (const id of ['park', 'manor', 'nova']) {
    await p.evaluate(t => SBL.api.loadTable(t, 'attract'), id); await p.waitForTimeout(400);
    const px = await p.evaluate(() => { const g = SBL.render.r.getContext(); const c = document.querySelector('#gl'); const w = c.width, h = c.height, buf = new Uint8Array(4); SBL.render.r.render(SBL.render.scene, SBL.render.camera); let lit = 0; for (let i = 0; i < 40; i++) { g.readPixels(Math.floor(w * (0.3 + 0.4 * (i % 8) / 7)), Math.floor(h * (0.15 + 0.7 * Math.floor(i / 8) / 4)), 1, 1, g.RGBA, g.UNSIGNED_BYTE, buf); if (buf[0] + buf[1] + buf[2] > 40) lit++; } return lit; });
    check(px > 20, `${id}: the 3-D table renders (${px}/40 sample pixels lit)`);
    // play: keyboard flippers + plunger
    await p.evaluate(() => SBL.api.startGame()); await p.waitForTimeout(300);
    const a0 = await p.evaluate(() => SBL.world.flippers.map(f => f.a)); await p.keyboard.down('ShiftLeft'); await p.keyboard.down('Slash'); await p.waitForFunction(() => SBL.world.flippers.every(f => f.on), null, { timeout: 3000 }).catch(() => {}); await p.waitForTimeout(700);
    const a1 = await p.evaluate(() => SBL.world.flippers.map(f => f.a)); await p.keyboard.up('ShiftLeft'); await p.keyboard.up('Slash');
    check(Math.abs(a1[0] - a0[0]) > 0.5 && Math.abs(a1[1] - a0[1]) > 0.5, `${id}: Shift and / raise both flippers`);
    await p.keyboard.down('Space'); await p.waitForTimeout(1200); await p.keyboard.up('Space'); await p.waitForTimeout(1500);
    check(await p.evaluate(() => SBL.game.phase === 'play' && SBL.world.balls.some(b => b.y > 0.3 || b.rail)), `${id}: holding Space pulls the plunger and launches the ball`);
    // let it play a while with random flips; nothing explodes
    for (let i = 0; i < 12; i++) { await p.keyboard.down(i % 2 ? 'ShiftLeft' : 'Slash'); await p.waitForTimeout(120); await p.keyboard.up(i % 2 ? 'ShiftLeft' : 'Slash'); await p.waitForTimeout(150); }
    check(await p.evaluate(() => SBL.world.balls.every(b => isFinite(b.x) && b.x > -0.02 && b.x < SBL.world.W + 0.02)), `${id}: ball stays on the table during play`);
  }
  // nudge -> tilt
  await p.evaluate(() => SBL.api.startGame()); await p.waitForTimeout(200); for (let i = 0; i < 10; i++) { await p.keyboard.press('ArrowUp'); await p.waitForTimeout(30); }
  check(await p.evaluate(() => SBL.game.tilted && SBL.world.flippers.every(f => f.dead)), 'rapid nudging: DANGER warnings then TILT kills the flippers');
  // game over -> initials -> leaderboard
  await p.evaluate(() => { localStorage.removeItem('sbl-hs-park'); SBL.api.loadTable('park', 'attract'); SBL.api.startGame(); SBL.game.score = 99999990; SBL.world.balls.length = 0; SBL.game.gameOver(); });
  await p.waitForFunction(() => SBL.screen === 'initials', null, { timeout: 15000 }).catch(() => {});
  check(await p.evaluate(() => SBL.screen === 'initials'), 'a high score asks for initials');
  await p.keyboard.press('KeyZ').catch(() => {}); // Z is a flipper key: changes the letter
  await p.keyboard.press('KeyQ'); await p.keyboard.press('KeyA'); await p.keyboard.press('KeyZ');
  await p.waitForTimeout(300);
  const top = await p.evaluate(() => SBL.api.scores('park')[0]); check(top.s === 99999990 && top.n.length === 3, 'score saved as the new GRAND CHAMPION', top);
  check(await p.evaluate(() => SBL.screen === 'over' && /GRAND CHAMPION/.test(document.querySelector('#overRank').textContent)), 'game-over screen announces the grand champion');
  await p.evaluate(() => SBL.api.menu()); await p.click('#bScores'); check(/GRAND CHAMPION/.test(await p.textContent('#hslist')) && /99,999,990/.test(await p.textContent('#hslist')), 'HIGH SCORES lists the grand champion per table');
  await p.click('#hs .back'); await p.click('#bHelp'); check(/TWO-PLAYER DUEL/.test(await p.textContent('#help')) && /Touch/.test(await p.textContent('#help')), 'HOW TO PLAY explains controls, tables and the duel'); await p.click('#help .back');
  // portrait phone with touch
  const q = await open({ width: 390, height: 844 }, true);
  check(await q.evaluate(() => document.body.classList.contains('portrait') && document.querySelector('#dmd').getBoundingClientRect().top < 5), 'portrait: DMD on top, table below');
  await q.evaluate(() => SBL.api.startGame()); await q.waitForTimeout(400);
  check(await q.isVisible('#plunger'), 'touch: plunger knob shown while the ball waits in the shooter lane');
  const kb = await q.$eval('#plunger', e => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + 30 }; });
  const cdp = await q.context().newCDPSession(q);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: kb.x, y: kb.y }] }); for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: kb.x, y: kb.y + i * 12 }] }); await q.waitForTimeout(30); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await q.waitForTimeout(1500);
  check(await q.evaluate(() => SBL.game.phase === 'play' && SBL.world.balls.some(b => b.y > 0.25 || b.rail)), 'touch: dragging the plunger down and letting go launches the ball');
  const fa = await q.evaluate(() => SBL.world.flippers.map(f => f.a));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 60, y: 600, id: 1 }, { x: 330, y: 600, id: 2 }] }); await q.waitForTimeout(600);
  const fb = await q.evaluate(() => SBL.world.flippers.map(f => f.a)), fon = await q.evaluate(() => SBL.world.flippers.map(f => f.on)); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  check((fon[0] && fon[1]) || (Math.abs(fb[0] - fa[0]) > 0.5 && Math.abs(fb[1] - fa[1]) > 0.5), 'touch: left and right halves work the flippers');
  await q.setViewportSize({ width: 844, height: 390 }); await q.waitForTimeout(400); check(await q.evaluate(() => !document.body.classList.contains('portrait')), 'rotating to landscape re-lays out');
  check(errs.length === 0, 'no page errors', errs.slice(0, 5));
  await b.close(); console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
