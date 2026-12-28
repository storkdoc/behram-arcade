
// POTOMAC QUEST 2026-12-28: visible ◀ ▶ turn buttons for touch players (player suggestion "add turn control", Dec 26). Checks visibility, no overlap with minimap/pedals/DRIFT/feedback sticker, and that GO + ▶ / GO + ◀ turn the car opposite ways; desktop mouse keeps them hidden.
//   NODE_PATH=<dir with playwright-core> node games/potomac/tests/turn-buttons.test.cjs http://127.0.0.1:8738
const { chromium, devices } = require('playwright-core');
const BASE = process.argv[2] || 'http://127.0.0.1:8727';
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const over = (a, b) => a && b && !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const dev of ['desktop-touch 1131x856', 'iPhone 14', 'iPhone 14 landscape', 'desktop mouse']) {
    console.log('\n=== ' + dev + ' ===');
    const touch = dev !== 'desktop mouse';
    const opts = dev.startsWith('iPhone') ? { ...devices[dev] } : { viewport: { width: dev.startsWith('desktop-touch') ? 1131 : 1280, height: dev.startsWith('desktop-touch') ? 856 : 800 }, hasTouch: touch };
    const ctx = await b.newContext(opts); const p = await ctx.newPage(); const errs = [];
    await p.route(/textdb\.dev|ntfy\.sh/, r => r.abort());
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/textdb|ntfy|ERR_|Failed to load/.test(m.text())) errs.push(m.text()); });
    await p.goto(BASE + '/games/potomac/'); await p.waitForFunction(() => window.PQ && PQ.mode === 'title', null, { timeout: 180000 }); await p.waitForTimeout(2000);
    await p.evaluate(() => document.getElementById('freeBtn').click());
    await p.waitForFunction(() => PQ.mode === 'play', null, { timeout: 30000 }); await p.waitForTimeout(1200);
    await p.evaluate(() => PQ.setTime(13));
    const vis = await p.evaluate(() => { const q = s => { const e = document.querySelector(s); const r = e.getBoundingClientRect(); return { d: getComputedStyle(e).display, left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width }; };
      const st = document.getElementById('mood-sticker'); const sr = st && st.shadowRoot ? st.shadowRoot.querySelector('.stk').getBoundingClientRect() : null;
      return { sl: q('.steer.sl'), sr: q('.steer.sr'), mini: q('#miniWrap'), gas: q('.gas'), brk: q('.brk'), drift: q('.t3'), street: q('#street'), limit: q('#limit'), stk: sr ? { left: sr.left, right: sr.right, top: sr.top, bottom: sr.bottom } : null, iw: innerWidth, ih: innerHeight, sw: document.documentElement.scrollWidth, ui: getComputedStyle(document.getElementById('touchUI')).display, body: document.body.className }; });
    if (!touch) { console.log('desktop body', vis.body); check(vis.ui === 'none', 'desktop mouse: turn buttons hidden (keyboard A/D unchanged)'); }
    else {
      check(vis.sl.d !== 'none' && vis.sr.d !== 'none' && vis.sl.w > 40, 'touch: ◀ ▶ turn buttons visible', { sl: vis.sl.d, w: vis.sl.w });
      const hits = ['mini', 'gas', 'brk', 'drift', 'stk', 'street', 'limit'].filter(k => over(vis.sl, vis[k]) || over(vis.sr, vis[k]));
      check(hits.length === 0, 'turn buttons do not cover minimap, pedals, DRIFT or the feedback sticker', hits);
      check(vis.sr.right <= vis.iw && vis.sl.left >= 0 && vis.sr.bottom <= vis.ih, 'turn buttons inside the screen', { right: Math.round(vis.sr.right), iw: vis.iw, bottom: Math.round(vis.sr.bottom), ih: vis.ih });
      // drive: hold GO + ▶ via touch, then GO + ◀
      const cdp = await ctx.newCDPSession(p);
      const log = []; const hold = async (sels, ms) => { const pts = []; for (const s of sels) { const r = await p.evaluate(s => { const b = document.querySelector(s).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }, s); pts.push(r); }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts.map((q, i) => ({ x: q.x, y: q.y, id: i + 1 })) }); const f0 = await p.evaluate(() => PQ.frame); const tw = Date.now(); while (Date.now() - tw < 60000) { await p.waitForTimeout(200); const f = await p.evaluate(() => PQ.frame); if (f - f0 >= Math.round(ms / 16.7)) break; }
        const mid = await p.evaluate(() => ({ keys: [...PQ.input.keys], mode: PQ.G.mode, gear: PQ.G.cars[PQ.G.active].phys.gear, dlg: PQ.dialogOpen, steer: PQ.G.cars[PQ.G.active].phys.steer })); log.push([sels.join('+'), mid]); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
      const yaw = () => p.evaluate(() => PQ.player().yaw);
      const spd = () => p.evaluate(() => PQ.player().v);
      const d = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a)); const trial = async (btn) => { await p.reload(); await p.waitForFunction(() => window.PQ && PQ.mode === 'title', null, { timeout: 180000 }); await p.evaluate(() => document.getElementById('freeBtn').click()); await p.waitForFunction(() => PQ.mode === 'play'); await p.waitForTimeout(800);
        const a0 = await yaw(); await hold(['.gas'], 1500); const a1 = await yaw(); await hold(['.gas', btn], 1500); const a2 = await yaw(); const g = await p.evaluate(() => PQ.G.cars[PQ.G.active].phys.gear); return { straight: +d(a0, a1).toFixed(3), turn: +d(a1, a2).toFixed(3), gear: g }; };
      const R = await trial('.steer.sr'), Lf = await trial('.steer.sl');
      console.log('fresh trials', JSON.stringify({ R, Lf }));
      const y1 = 0, y2 = R.turn, y3 = y2 + Lf.turn;
      check(Math.abs(d(y1, y2)) > 0.15, 'holding GO + ▶ turns the car (' + d(y1, y2).toFixed(2) + ' rad)');
      check(Math.abs(d(y2, y3)) > 0.15 && Math.sign(d(y2, y3)) !== Math.sign(d(y1, y2)), 'holding GO + ◀ turns the other way (' + d(y2, y3).toFixed(2) + ' rad)');
      await p.screenshot({ path: '/workspace/daily-1228-eval/turn-' + dev.replace(/[^a-z0-9]/gi, '') + '.png', timeout: 60000 }).catch(() => console.log('shot timeout'));
    }
    check(vis.sw <= vis.iw, 'no horizontal overflow');
    check(!errs.length, 'no page/console errors ' + errs.slice(0, 2).join(' | '));
    await ctx.close();
  }
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
