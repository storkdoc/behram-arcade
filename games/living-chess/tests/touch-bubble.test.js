/* THE LIVING BOARD: a piece's speech bubble must never swallow the tap that plays the move.
   Player report (2026-11-28, phone 360x644, touch): "Won't let me move a pawn". Cause: `#hud > *` set
   pointer-events:auto on the floating speech bubble (and toast), so after the first tap on a target the pawn's
   bubble ("exd4 — I die in three moves") hung over e3/e4 and the confirming second tap landed on the bubble.
   Real CDP touch taps (not synthetic PointerEvents on the canvas) on two phone sizes, plus a desktop mouse click
   with a bubble forced over the target square.
     python3 -m http.server 8080 &   NODE_PATH=... node games/living-chess/tests/touch-bubble.test.js [baseUrl] */
const pw = require('playwright-core');
const BASE = process.argv[2] || 'http://localhost:8080';
let fails = 0; const check = (ok, msg, x) => { if (!ok) fails++; console.log(ok ? '  PASS' : '  FAIL', msg, x === undefined ? '' : JSON.stringify(x).slice(0, 300)); };
(async () => {
  const b = await pw.chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const dev of [{ n: 'android 360x644', w: 360, h: 644, touch: true }, { n: 'iphone 390x844', w: 390, h: 844, touch: true }, { n: 'desktop 1280x800', w: 1280, h: 800 }]) {
    console.log('== ' + dev.n);
    const ctx = await b.newContext(dev.touch ? { viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: 3, hasTouch: true, isMobile: true } : { viewport: { width: dev.w, height: dev.h } });
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/textdb|ntfy|ERR_|Failed to load/.test(m.text())) errs.push(m.text()); });
    await p.route(/textdb\.dev|ntfy\.sh/, r => r.abort());
    await p.goto(BASE + '/games/living-chess/?fast=1', { timeout: 180000 });
    await p.waitForFunction(() => window.LCG && LCG.booted && LCG.screen === 'title', null, { timeout: 150000 });
    await p.click('[data-act=solo]'); await p.waitForTimeout(200); await p.click('[data-act=startSolo]');
    await p.waitForFunction(() => { const s = LCG.api.state(); return s.turn === s.me && s.hasThoughts && !s.busy; }, null, { timeout: 150000 });
    const pe = await p.evaluate(() => [getComputedStyle(document.getElementById('bubble')).pointerEvents, getComputedStyle(document.getElementById('toast')).pointerEvents]);
    check(pe[0] === 'none' && pe[1] === 'none', 'bubble + toast are click-through', pe);
    const e2 = await p.evaluate(() => LCG.api.pieceScreen('e2'));
    const tap = async q => dev.touch ? p.touchscreen.tap(q.x, q.y) : p.mouse.click(q.x, q.y);
    await tap(e2); await p.waitForTimeout(300);
    check(await p.evaluate(() => LCG.api.state().sel) === 12, 'pawn e2 selected');
    // keep a speech bubble hanging right over e4 (what happened on the player's phone)
    await p.evaluate(() => { LCG.bubble = { id: LCG.chess.ids[12], text: 'exd4 — I die in three moves.', t: 60, emo: 'horror' }; });
    await p.waitForFunction(() => !document.getElementById('bubble').classList.contains('hidden'), null, { timeout: 15000 }).catch(() => {});
    await p.waitForTimeout(300);
    const e4 = await p.evaluate(() => { const q = LCG.api.screenOf('e4'), r = document.getElementById('bubble').getBoundingClientRect();
      const x = Math.min(Math.max(q.x, r.left + 4), r.right - 4), y = Math.min(Math.max(q.y, r.top + 4), r.bottom - 4);
      const X = Math.abs(x - q.x) < 14 ? x : q.x, Y = Math.abs(y - q.y) < 14 ? y : q.y;
      return { x: X, y: Y, bubble: !document.getElementById('bubble').classList.contains('hidden'), covers: X >= r.left && X <= r.right && Y >= r.top && Y <= r.bottom, under: (document.elementFromPoint(X, Y) || {}).id }; });
    check(e4.bubble, 'speech bubble is up', e4);
    check(e4.under === 'gl', 'the board canvas, not the bubble, is the hit target on e4', e4);
    await tap(e4); await p.waitForTimeout(400);
    if (dev.touch) { check(/TAP AGAIN/.test(await p.evaluate(() => LCG.api.dialog().pv)), 'first tap previews: TAP AGAIN TO PLAY'); await tap(e4); }
    let ok = true; try { await p.waitForFunction(() => LCG.api.state().ply >= 1, null, { timeout: 20000 }); } catch { ok = false; }
    const fen = await p.evaluate(() => LCG.api.state().fen);
    check(ok && /4P3/.test(fen.split(' ')[0]), 'e2-e4 played through the bubble by ' + (dev.touch ? 'tap, tap again' : 'click'), fen);
    check(!errs.length, 'no console errors', errs);
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `FAILED ${fails}` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
