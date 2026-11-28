import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto('http://127.0.0.1:8765/games/jaxons-blockworld/');
await page.evaluate(() => JB.start('quest', { seed: 12345, diff: 1 }));
await page.waitForFunction(() => JB.ready, null, { timeout: 120000 });
const views = JSON.parse(process.argv[2] || '[]');
for (const [i, v] of views.entries()) {
  await page.evaluate(v => { const p = JB.player; if (v.pos) p.pos.set(...v.pos); p.vel.set(0,0,0); if (v.yaw !== undefined) JB.look(v.yaw, v.pitch); if (v.time !== undefined) JB.setTime(v.time); if (v.cam) JB.G.cam = v.cam; if (v.fly) p.fly = true; if (v.give) JB.give(...v.give); if (v.sel !== undefined) JB.G.sel = v.sel; if (v.js) eval(v.js); }, v);
  await page.waitForTimeout(v.wait || 1500);
  await page.screenshot({ path: `/tmp/jbwv${i}.png` });
}
console.log('errors', errors);
await browser.close();
