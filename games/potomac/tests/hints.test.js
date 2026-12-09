// POTOMAC QUEST 2026-12-09: input-aware hints + phone layout. On an iPhone the Free Drive toast names the on-screen GPS
// button (not the G key) and sits above the touch button grid instead of on top of it; the title logo clears the feedback
// sticker; story prompts map E/F/V to ACT / IN/OUT / SUMMON. On desktop the keyboard text is unchanged.
//   python3 -m http.server 8137   then   NODE_PATH=/path/to/node_modules node games/potomac/tests/hints.test.js http://localhost:8137
const { chromium, devices } = require('playwright-core');
const BASE = process.argv[2] || 'http://localhost:8137';
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const over = (a, b) => a && b && !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
async function run(b, label, opts, phone) {
  console.log(`\n=== ${label} ===`);
  const ctx = await b.newContext(opts); const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/textdb|ntfy|ERR_|Failed to load/.test(m.text())) errs.push(m.text()); });
  await p.route(/textdb\.dev|ntfy\.sh/, r => r.abort());
  await p.goto(`${BASE}/games/potomac/`, { waitUntil: 'load' });
  await p.waitForFunction(() => window.PQ && PQ.mode === 'title', null, { timeout: 180000 }); await p.waitForTimeout(3000);
  if (phone) {
    const t = await p.evaluate(() => { const s = document.getElementById('mood-sticker').shadowRoot.querySelector('.stk').getBoundingClientRect(); const rg = document.createRange(); rg.selectNodeContents(document.querySelector('#title .logo')); const r = rg.getBoundingClientRect();
      return { s: { left: s.left, right: s.right, top: s.top, bottom: s.bottom }, r: { left: r.left, right: r.right, top: r.top, bottom: r.bottom } }; });
    check(!over(t.s, t.r), `title logo clears the feedback sticker (sticker bottom ${Math.round(t.s.bottom)}, logo top ${Math.round(t.r.top)})`);
    await p.tap('#freeBtn');
  } else await p.click('#freeBtn');
  await p.waitForFunction(() => PQ.mode === 'play', null, { timeout: 20000 }); await p.waitForTimeout(600);
  const q = await p.evaluate(() => { const t = document.getElementById('toast'), r = t.getBoundingClientRect(); const btns = [...document.querySelectorAll('#touchUI .topbtns button')].filter(x => x.getBoundingClientRect().width).map(x => { const b = x.getBoundingClientRect(); return { k: x.dataset.k, left: b.left, right: b.right, top: b.top, bottom: b.bottom }; });
    return { text: t.textContent, r: { left: r.left, right: r.right, top: r.top, bottom: r.bottom }, btns, hint: PQ.keyHint('Get out (F) and walk closer | Press E to talk | or press V to summon it') }; });
  if (phone) {
    check(/Tap GPS to navigate/.test(q.text) && !/Press G/.test(q.text), `toast names the GPS button: "${q.text}"`);
    const hit = q.btns.filter(x => over(q.r, x)).map(x => x.k);
    check(q.btns.length >= 6 && hit.length === 0, `toast does not cover the touch buttons (${q.btns.length} buttons, covered: ${hit.join(',') || 'none'})`);
    check(q.hint === 'Get out (IN/OUT) and walk closer | Tap ACT to talk | or tap SUMMON to summon it', `story prompts map to buttons: "${q.hint}"`);
  } else {
    check(/Press G to navigate/.test(q.text), `desktop keeps the keyboard hint: "${q.text}"`);
    check(q.hint === 'Get out (F) and walk closer | Press E to talk | or press V to summon it', 'desktop story prompts unchanged');
  }
  check(errs.length === 0, 'no console errors ' + JSON.stringify(errs.slice(0, 2)));
  await ctx.close();
}
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    await run(b, 'iPhone 14 (touch)', devices['iPhone 14'], true);
    await run(b, 'desktop 1280x800 (keyboard)', { viewport: { width: 1280, height: 800 } }, false);
  } catch (e) { console.log('FAIL exception ' + e.stack); fails++; }
  await b.close(); console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})();
