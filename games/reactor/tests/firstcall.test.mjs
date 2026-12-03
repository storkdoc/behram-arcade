// FIRST CALL test (2026-12-03): a fresh shift gives the player something to do in the first 15 s (grid dispatch at
// 10-15 s; Trainee first fault 15 s later), later shifts keep their timing, and the shift-start / dispatch hints name
// the controls of the device in use (keyboard, touch, gamepad).
// usage: node games/reactor/tests/firstcall.test.mjs [baseURL ending in /games/reactor/]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright-core'); } catch (e) { pw = require('/workspace/tools/node_modules/playwright-core'); }
const base = process.argv[2] || 'http://localhost:8765/games/reactor/';
const browser = await pw.chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const toasts = p => p.evaluate(() => [...document.querySelectorAll('#toasts .toast')].map(t => t.textContent).join(' || '));
async function open(dev) {
  const ctx = await browser.newContext(dev === 'iphone' ? { viewport: { width: 360, height: 644 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: 1440, height: 900 } });
  if (dev === 'pad') await ctx.addInitScript(() => {
    const btn = () => ({ pressed: false, value: 0 }); window.__pad = { id: 'test pad', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, btn), timestamp: 0 };
    navigator.getGamepads = () => [window.__pad];
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(base + '?fast', { waitUntil: 'load' });
  await page.waitForFunction(() => window.RX && window.RX.booted, null, { timeout: 45000 });
  await page.waitForTimeout(500);
  return { ctx, page, errs };
}
// desktop keyboard
{
  const { ctx, page, errs } = await open('desktop');
  await page.keyboard.press('Space'); await page.waitForFunction(() => RX.mode === 'shift', null, { timeout: 15000 });
  const g0 = await page.evaluate(() => ({ d: RX.g.nextDispatch, f: RX.g.nextFault, diff: RX.g.diff, dem: RX.g.demandTarget }));
  ok(g0.d >= 10 && g0.d <= 15, `desktop: first dispatch at ${g0.d.toFixed(1)} s (10-15)`);
  ok(g0.diff !== 0 || Math.abs(g0.f - (g0.d + 15)) < 1e-6, `desktop: Trainee first fault 15 s after it (${g0.f.toFixed(1)} s)`);
  ok(/Space acknowledges/.test(await toasts(page)), 'desktop: shift card names the Space key');
  await page.evaluate(() => { RX.g.nextFault = 1e9; RX.sim(16); });
  const g1 = await page.evaluate(() => ({ dem: RX.g.demandTarget, first: RX.g.firstCall }));
  const t1 = await toasts(page);
  ok(Math.abs(g1.dem - g0.dem) > 0.04 && g1.first === false, `desktop: grid dispatch arrived by 16 s (${g0.dem} -> ${g1.dem})`);
  ok(/Ramp with ← \/ →/.test(t1) && /AUTO/.test(t1), 'desktop: dispatch names ← / → and explains AUTO rods once');
  await page.evaluate(() => RX.startShift(true));
  const g2 = await page.evaluate(() => ({ d: RX.g.nextDispatch, f: RX.g.nextFault, first: !!RX.g.firstCall }));
  ok(g2.d >= 50 && g2.d <= 80 && g2.f === 20 && !g2.first, `desktop: next shift keeps its timing (dispatch ${g2.d.toFixed(1)}, fault ${g2.f})`);
  ok(errs.length === 0, 'desktop: no console errors ' + errs.slice(0, 2).join(' | '));
  await ctx.close();
}
// iPhone touch
{
  const { ctx, page, errs } = await open('iphone');
  const b = await page.locator('[data-act="shift"]').first().boundingBox();
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  await page.waitForFunction(() => RX.mode === 'shift', null, { timeout: 15000 });
  ok(/Tap ACK/.test(await toasts(page)), 'iPhone: shift card says Tap ACK (not Space)');
  await page.evaluate(() => { RX.g.nextFault = 1e9; RX.sim(16); });
  const t = await toasts(page);
  ok(/LOAD − \/ LOAD \+/.test(t) && !/← \/ →/.test(t), 'iPhone: dispatch names the LOAD − / LOAD + buttons');
  ok(errs.length === 0, 'iPhone: no console errors ' + errs.slice(0, 2).join(' | '));
  await ctx.close();
}
// gamepad
{
  const { ctx, page, errs } = await open('pad');
  await page.evaluate(() => { window.__pad.buttons[0] = { pressed: true, value: 1 }; });
  await page.waitForFunction(() => RX.mode === 'shift', null, { timeout: 15000 });
  await page.evaluate(() => { window.__pad.buttons[0] = { pressed: false, value: 0 }; });
  ok(/Press A/.test(await toasts(page)), 'gamepad: shift card says Press A');
  await page.waitForTimeout(300);
  await page.evaluate(() => { RX.g.nextFault = 1e9; RX.sim(16); });
  ok(/D-pad/.test(await toasts(page)), 'gamepad: dispatch names the D-pad');
  ok(errs.length === 0, 'gamepad: no console errors ' + errs.slice(0, 2).join(' | '));
  await ctx.close();
}
await browser.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
