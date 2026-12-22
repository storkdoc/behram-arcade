// SUTURE SELF! Day 56 (2026-12-22): touch-aware laparoscopic bleeding prompt.
// On touch devices (iPhone/iPad), laparoscopic bleeding must name the SUCTION pad and touch-and-hold,
// never 'right-click'. Desktop mouse copy stays unchanged.
// usage: NODE_PATH=/workspace/arcade-tools/node_modules node games/dr-behrams-office/surgery/tests/lap-bleed-hint.test.js [baseURL]
const { chromium } = require('playwright-core');
const TP = require('../../office/tests/testpin.js');
const BASE = (process.argv[2] || 'http://127.0.0.1:8772') + '/games/dr-behrams-office/surgery/';
const ARGS = ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'];
const IPHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' };
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

async function runDev(browser, label, opts, touch) {
  const ctx = await browser.newContext(opts);
  const pg = await ctx.newPage();
  const errs = [];
  if (!TP.real) await ctx.route('**/office/js/access.js*', r => r.fulfill({ contentType: 'text/javascript', body: TP.patchedAccessSource() }));
  pg.on('pageerror', e => errs.push('pageerror ' + e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text()); });
  await pg.goto(BASE, { waitUntil: 'load' });
  await pg.waitForFunction(() => window.SG && SG.booted, null, { timeout: 15000 });
  await pg.evaluate(() => COBAccess.makeCode(COBAccess.nyDay()).then(c => localStorage.setItem('cob.access', JSON.stringify({ code: c.code }))));
  await pg.reload({ waitUntil: 'load' });
  await pg.waitForFunction(() => window.SG && SG.booted, null, { timeout: 15000 });
  // Start a laparoscopic case (adnexal) and invoke the laparoscopic bleed mini-game directly
  if (touch) await pg.tap('#t-go'); else await pg.click('#t-go');
  await pg.waitForSelector('#select:not(.hidden)');
  await pg.click('.case[data-id="adnexal"]');
  await pg.waitForSelector('#preop:not(.hidden)');
  if (touch) await pg.tap('#po-go'); else await pg.click('#po-go');
  await pg.waitForTimeout(250);
  if (touch) { await pg.touchscreen.tap(195, 420); } else { await pg.mouse.move(640, 400); await pg.mouse.down(); await pg.mouse.up(); }
  await pg.waitForTimeout(80);
  const promptText = await pg.evaluate(() => {
    window.SM.bleed({ name: 'Laparoscopic bleeder', lap: true, n: 2, secs: 20 }, () => {});
    return document.querySelector('#p-sub') ? document.querySelector('#p-sub').textContent : document.querySelector('#p-txt').textContent;
  });
  if (touch) {
    ok(/hold the SUCTION pad to irrigate/i.test(promptText) && !/right-click/i.test(promptText), label + ': touch lap-bleed prompt names SUCTION pad without right-click (' + promptText + ')');
  } else {
    ok(promptText.includes('right-click / SUCTION pad: irrigate'), label + ': desktop lap-bleed prompt keeps desktop copy (' + promptText + ')');
  }
  ok(errs.length === 0, label + ': no console errors ' + errs.slice(0, 2).join(' | '));
  await ctx.close();
}

(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ARGS });
  await runDev(b, 'desktop', { viewport: { width: 1280, height: 800 } }, false);
  await runDev(b, 'iPhone', IPHONE, true);
  await b.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
