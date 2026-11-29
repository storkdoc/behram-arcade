// in-game frames: both Model Xs parked at Potomac Village, plus woodland trees. usage: node ingame.js [quality]
const { chromium } = require('playwright');
const Q = process.argv[2] || 'high', OUT = process.env.OUT || '/workspace/potomac-preview/game';
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.addInitScript(q => { localStorage.setItem('pq.quality', JSON.stringify(q)); }, Q);
  await p.goto('http://localhost:8231/games/potomac/', { waitUntil: 'load', timeout: 120000 });
  await p.waitForFunction(() => window.PQ && PQ.mode === 'title', null, { timeout: 150000 });
  await p.evaluate(() => { PQ.newGame(true); PQ.G.clock = 9.5; PQ.G.weather = 0; PQ.G.wxT = 1e9; });
  await p.waitForFunction(() => PQ.world.queue.length === 0 && PQ.world.tiles.size > 15, null, { timeout: 120000 }).catch(() => console.log('tiles timeout'));
  const shots = JSON.parse(process.env.SHOTS || '[["cars", -50, 2.2, 7, 0.9]]');
  for (const [name, ang, h, dist, look] of shots) {
    if (name.startsWith('chase')) { await p.evaluate(() => { PQ.scene.onBeforeRender = () => {}; }); await p.waitForTimeout(2500); await p.screenshot({ path: `${OUT}-${name}.png` }); console.log('saved', name); continue; }
    await p.evaluate(([ang, h, dist, look]) => { const G = PQ.G, a = G.cars[0].phys, b = G.cars[1].phys; const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, my = (a.y + b.y) / 2; const yaw = a.yaw + ang * Math.PI / 180;
      PQ.scene.onBeforeRender = (r, s, c) => { c.position.set(mx + Math.cos(yaw) * dist, my + h, mz + Math.sin(yaw) * dist); c.lookAt(mx, my + look, mz); c.updateMatrixWorld(); }; document.querySelectorAll('.hud, #hud, #toast').forEach(e => e.style.display = 'none'); }, [ang, h, dist, look]);
    await p.waitForTimeout(2500);
    await p.screenshot({ path: `${OUT}-${name}.png` }); console.log('saved', name);
  }
  await b.close();
})();
