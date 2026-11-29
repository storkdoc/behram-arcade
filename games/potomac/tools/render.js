const { chromium } = require('playwright');
const OUT = process.env.OUT || '/workspace/potomac-preview/v';
const views = (process.env.VIEWS || 'side,front34,front,rear34,rear,wings,front34d,rear34d').split(',');
const V = {
  side: 'paint=light&ortho=1', front34: 'paint=light&v=5.2,1.5,4.6', front: 'paint=light&v=9,1.0,0&fov=22', rear34: 'paint=light&v=-5.2,1.7,4.6', rear: 'paint=light&v=-9,1.2,0&fov=22',
  wings: 'paint=dark&ortho=1&doors=1', front34d: 'paint=dark&v=5.2,1.5,4.6', rear34d: 'paint=dark&v=-5.2,1.9,-4.6&doors=1', ofront: 'paint=light&ortho=front', orear: 'paint=light&ortho=rear', oreard: 'paint=dark&ortho=rear&doors=1', top: 'paint=light&v=0.01,12,0.0&fov=28', low: 'paint=light&v=4.6,0.9,1.2&fov=16&shadow=0',
};
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
  p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log('console', m.text().slice(0, 400)); }); p.on('pageerror', e => console.log('PAGEERR', e.message));
  for (const v of views) { await p.goto('http://localhost:8231/games/potomac/tools/carview.html?' + V[v] + '&t=' + Date.now()); await p.waitForFunction(() => window.done, null, { timeout: 60000 }).catch(() => console.log('timeout', v)); await (await p.$('#c')).screenshot({ path: `${OUT}-${v}.png` }); console.log('saved', v); }
  await b.close();
})();
