// MELTDOWN Day 56 (2026-12-22): touch-aware turbine trip arm, MSIV latch, and tutorial CONTINUE prompts.
// Desktop keyboard copy stays identical; touch devices name tap/buttons instead of (T), (M), (Space).
// usage: NODE_PATH=/workspace/arcade-tools/node_modules node games/reactor/tests/touch-hints.test.mjs [baseURL ending in /games/reactor/]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright-core'); } catch (e) { pw = require('/workspace/tools/node_modules/playwright-core'); }
const base = process.argv[2] || 'http://127.0.0.1:8772/games/reactor/';
const browser = await pw.chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const toasts = p => p.evaluate(() => [...document.querySelectorAll('#toasts .toast')].map(t => t.textContent).join(' || '));

async function open(dev) {
  const ctx = await browser.newContext(dev === 'iphone' ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(base + '?fast', { waitUntil: 'load' });
  await page.waitForFunction(() => window.RX && window.RX.booted, null, { timeout: 30000 });
  await page.waitForTimeout(300);
  return { ctx, page, errs };
}

// Desktop keyboard: unchanged keyboard hints
{
  const { ctx, page, errs } = await open('desktop');
  await page.keyboard.press('Space');
  await page.waitForFunction(() => RX.mode === 'shift', null, { timeout: 15000 });
  await page.keyboard.press('KeyT');
  const t1 = await toasts(page);
  ok(/Press TURBINE \(T\) again to trip it/.test(t1), 'desktop: turbine arm toast keeps "Press TURBINE (T) again to trip it" (' + t1 + ')');
  await page.keyboard.press('KeyM'); // closes MSIVs & trips turbine
  await page.evaluate(() => RX.sim(3));
  await page.keyboard.press('KeyT'); // try to latch while MSIVs closed
  const t2 = await toasts(page);
  ok(/Open the MSIVs first \(M\)/.test(t2), 'desktop: MSIV latch toast keeps "Open the MSIVs first (M)" (' + t2 + ')');
  await page.evaluate(() => RX.startTutorial());
  await page.waitForTimeout(150);
  const tutBtn = await page.locator('[data-act="tutnext"]').textContent();
  ok(/CONTINUE \(Space\)/.test(tutBtn || ''), 'desktop: tutorial button keeps "CONTINUE (Space)" (' + tutBtn + ')');
  ok(errs.length === 0, 'desktop: no console errors ' + errs.slice(0, 2).join(' | '));
  await ctx.close();
}

// iPhone touch: touch-aware hints (no (T), (M), (Space))
{
  const { ctx, page, errs } = await open('iphone');
  const b = await page.locator('[data-act="shift"]').first().boundingBox();
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  await page.waitForFunction(() => RX.mode === 'shift', null, { timeout: 15000 });
  await page.evaluate(() => document.querySelector('[data-act="turb"]').click());
  const t1 = await toasts(page);
  ok(/Tap TURBINE again to trip it/.test(t1) && !/\(T\)/.test(t1), 'iPhone: turbine arm toast says "Tap TURBINE again to trip it" without (T) (' + t1 + ')');
  await page.evaluate(() => document.querySelector('[data-act="msiv"]').click());
  await page.evaluate(() => RX.sim(3));
  await page.evaluate(() => document.querySelector('[data-act="turb"]').click());
  const t2 = await toasts(page);
  ok(/Tap MSIVs to open them first/.test(t2) && !/\(M\)/.test(t2), 'iPhone: MSIV latch toast says "Tap MSIVs to open them first" without (M) (' + t2 + ')');
  await page.evaluate(() => RX.startTutorial());
  await page.waitForTimeout(150);
  const tutBtn = await page.locator('[data-act="tutnext"]').textContent();
  ok((tutBtn || '').trim() === 'CONTINUE', 'iPhone: tutorial button says "CONTINUE" without (Space) (' + tutBtn + ')');
  ok(errs.length === 0, 'iPhone: no console errors ' + errs.slice(0, 2).join(' | '));
  await ctx.close();
}

await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED');
process.exit(fails ? 1 : 0);
