// MELTDOWN: a failed turbine latch reports every unsatisfied interlock.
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


for (const dev of ['desktop', 'iphone']) {
  const { ctx, page, errs } = await open(dev);
  await page.evaluate(() => RX.startShift(false));
  if (dev === 'desktop') await page.keyboard.press('Shift');
  const cases = [
    { name: 'low power and closed MSIVs', set: { n: 0.02, msiv: 0, msivCmd: 0, Ps: 6 }, want: ['reactor power ≥ 8 %', dev === 'iphone' ? 'Tap MSIVs to open them first' : 'Open the MSIVs first (M)'] },
    { name: 'all three interlocks', set: { n: 0.02, msiv: 0, msivCmd: 0, Ps: 3 }, want: ['reactor power ≥ 8 %', 'MSIVs', 'Steam pressure too low'] },
    { name: 'MSIVs already opening', set: { n: 0.5, msiv: 0.4, msivCmd: 1, Ps: 6 }, want: ['MSIVs opening'] },
    { name: 'closed MSIVs only', set: { n: 0.5, msiv: 0, msivCmd: 0, Ps: 6 }, want: [dev === 'iphone' ? 'Tap MSIVs to open them first' : 'Open the MSIVs first (M)'] },
    { name: 'all conditions met', set: { n: 0.5, msiv: 1, msivCmd: 1, Ps: 6 }, want: [], latch: true }
  ];
  for (const c of cases) {
    await page.evaluate(set => {
      document.querySelector('#toasts').replaceChildren();
      Object.assign(RX.s, set); RX.s.turb.tripped = true;
    }, c.set);
    const result = await page.evaluate(([set, dev]) => {
      Object.assign(RX.s, set); RX.s.turb.tripped = true;
      if (dev === 'desktop') window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyT', key: 't', bubbles: true }));
      else document.querySelector('[data-act="turb"]').click();
      const t = [...document.querySelectorAll('#toasts .toast')].map(t => t.textContent).join(' || ');
      if (dev === 'desktop') window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyT', key: 't', bubbles: true }));
      return { t, tripped: RX.s.turb.tripped };
    }, [c.set, dev]);
    ok(c.latch ? !result.tripped : result.tripped && c.want.every(w => result.t.includes(w)), dev + ': ' + c.name + ' (' + result.t + ')');
  }
  ok(errs.length === 0, dev + ': no console errors ' + errs.slice(0, 2).join(' | '));
  await ctx.close();
}
await browser.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
