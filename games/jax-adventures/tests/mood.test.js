// Jax's Adventures 2026-12-05: MoodSticker hooks (real screen names + reactions) so player ratings show where the
// player was. Desktop + iPhone 13, no console errors.  python3 -m http.server 8080 &  NODE_PATH=... node games/jax-adventures/tests/mood.test.js http://localhost:8080
const { chromium, devices } = require('playwright-core');
const B = (process.argv[2] || "http://localhost:8080").replace(/\/$/, ""); let fails = 0; const check = (ok, l, x) => { console.log((ok ? 'PASS ' : 'FAIL ') + l + (x ? ' ' + JSON.stringify(x) : '')); if (!ok) fails++; };
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  for (const [name, opt] of [['desktop', { viewport: { width: 1280, height: 800 } }], ['iPhone 13', devices['iPhone 13']]]) {
    const ctx = await b.newContext(opt); const pg = await ctx.newPage(); const errs = [];
    pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => m.type() === 'error' && errs.push(m.text()));
    // record what the sticker is told
    await pg.addInitScript(() => { window.__ms = []; let real; Object.defineProperty(window, 'MoodSticker', { configurable: true, get() { return real; }, set(v) { real = v; const s = v.screen, e = v.event; v.screen = n => { window.__ms.push('S:' + n); return s.call(v, n); }; v.event = n => { window.__ms.push('E:' + n); return e.call(v, n); }; } }); });
    await pg.goto(`${B}/games/jax-adventures/?fresh=1`); await pg.waitForFunction('window.JAX && (JAX.mode === "title" || JAX.fatal)', null, { timeout: 90000 });
    await pg.waitForTimeout(600);
    let log = await pg.evaluate(() => window.__ms.slice());
    check(log.includes('S:title'), name + ': title screen reported', log);
    await pg.evaluate(() => JAX.start(true, true)); await pg.waitForTimeout(800);
    log = await pg.evaluate(() => window.__ms.slice()); check(log.includes('S:play'), name + ': play reported');
    await pg.evaluate(() => JAX.ui('map')); await pg.waitForTimeout(600);
    log = await pg.evaluate(() => window.__ms.slice()); check(log.includes('S:menu-map'), name + ': map menu reported');
    await pg.evaluate(() => JAX.ui(null)); await pg.waitForTimeout(400);
    // ranger catch -> lose reaction + caught screen
    await pg.evaluate(() => { const r = JAX.S.G.npcs.find(n => n.kind === 'ranger'); JAX.S.G.ev.push({ t: 'sfx', name: 'caught' }); JAX.S.G.ev.push({ t: 'sfx', name: 'fanfare' }); JAX.S.G.ev.push({ t: 'sfx', name: 'catch' }); });
    await pg.waitForFunction(() => JAX.S.G.ev.length === 0, null, { timeout: 30000 }).catch(() => {}); await pg.waitForTimeout(300);
    log = await pg.evaluate(() => window.__ms.slice()); check(log.includes('E:lose') && log.includes('E:win') && log.includes('E:big'), name + ': caught/fanfare/catch -> lose/win/big reactions', log.slice(-6));
    const rec = await pg.evaluate(() => { try { return JSON.parse(localStorage.getItem('moodSticker.log') || '[]').length; } catch (e) { return -1; } });
    check(errs.length === 0, name + ': no console errors', errs.slice(0, 3));
    await ctx.close();
  }
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
