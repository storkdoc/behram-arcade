// usage: node shot.js out.png "query" [out2.png "query2" ...]  renders carview.html with each query
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i += 2) {
    const q = a[i + 1]; const w = +(new URLSearchParams(q).get('w') || 1400), h = +(new URLSearchParams(q).get('h') || 900);
    const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', e => console.log('PAGEERR', e.message));
    await p.goto('http://localhost:8231/games/potomac/tools/carview.html?' + q + '&t=' + Date.now());
    await p.waitForFunction(() => window.done, null, { timeout: 90000 }).catch(() => console.log('timeout'));
    await (await p.$('#c')).screenshot({ path: a[i] }); await p.close(); console.log('saved', a[i]);
  }
  await b.close();
})();
