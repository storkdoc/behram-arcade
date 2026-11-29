const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 800, height: 500 } });
  await p.goto('http://localhost:8231/games/potomac/', { waitUntil: 'load', timeout: 120000 });
  await p.waitForFunction(() => window.PQ && PQ.mode === 'title', null, { timeout: 150000 });
  await p.evaluate(() => { PQ.newGame(true); }); await p.waitForTimeout(5000);
  console.log(await p.evaluate(() => { const out = []; const rc = new PQ.THREE.Raycaster(); for (const c of PQ.G.cars) { const ph = c.phys; rc.set(new PQ.THREE.Vector3(ph.x, ph.y + 50, ph.z), new PQ.THREE.Vector3(0, -1, 0)); const hits = rc.intersectObjects(PQ.scene.children, true).filter(h => !c.mesh.getObjectById(h.object.id)); out.push({ y: ph.y, hit: hits.slice(0, 4).map(h => [(h.object.name || h.object.type) + ":" + (h.object.material && h.object.material.name), +h.point.y.toFixed(2)]) }); } return JSON.stringify(out); }).catch(e => 'ERR ' + e.message));
  await b.close();
})();
