const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1100, height: 700 } });
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto('http://localhost:8231/games/potomac/', { waitUntil: 'load', timeout: 120000 });
  await p.waitForFunction(() => window.PQ && PQ.mode === 'title', null, { timeout: 150000 });
  await p.evaluate(() => { PQ.newGame(true); });
  await p.waitForTimeout(3000);
  const st = () => p.evaluate(() => { const c = PQ.G.cars[PQ.G.active].phys; const d = PQ.story.st && PQ.story.st.dock; return { carD: d ? +Math.hypot(c.x - d.x, c.z - d.z).toFixed(1) : null, walkD: d ? +Math.hypot(PQ.G.walker.x - d.x, PQ.G.walker.z - d.z).toFixed(1) : null, safe: c.lastSafe && d ? +Math.hypot(c.lastSafe.x - d.x, c.lastSafe.z - d.z).toFixed(1) : null, mode: PQ.G.mode, spd: +c.speed.toFixed(2), cy: +c.y.toFixed(2), log: PQ.log.slice(-4), toast: (document.querySelector('#toast') || {}).textContent, fps: PQ.fps }; });
  await p.evaluate(() => { PQ.story.cleanupStep(); PQ.story.startMission(5, 2); });
  await p.waitForFunction(() => PQ.story.st && PQ.story.st.dock, null, { timeout: 10000 }).catch(() => console.log('no dock'));
  await p.evaluate(() => { const d = PQ.story.st.dock; const c = PQ.G.cars[PQ.G.active].phys; c.place(d.x + 20, d.z + 20, 0); });
  for (let i = 0; i < 6; i++) { await p.waitForTimeout(250); console.log('after place', JSON.stringify(await st())); }
  await p.evaluate(() => { PQ.input.once = { enter: true }; }); await p.waitForTimeout(800); console.log('after enter1', JSON.stringify(await st()));
  await p.evaluate(() => { const d = PQ.story.st.dock; PQ.G.walker.x = d.x + 2; PQ.G.walker.z = d.z + 2; }); await p.waitForTimeout(500);
  console.log('nearBoat', await p.evaluate(() => JSON.stringify(PQ.story.nearBoat && PQ.story.nearBoat())));
  await p.evaluate(() => { PQ.input.once = { enter: true }; }); await p.waitForTimeout(1500); console.log('after enter2', JSON.stringify(await st()));
  const fr = await p.evaluate(() => new Promise(r => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else r(n / 2); }; requestAnimationFrame(f); }));
  console.log('fps', fr);
  await b.close();
})();
