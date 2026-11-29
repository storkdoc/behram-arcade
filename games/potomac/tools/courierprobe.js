// probe: for many random courier stops, compare old placement (stop+5 m east) with curb placement; report which fail to deliver and why
const { chromium } = require('playwright');
(async () => { const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 800, height: 500 } });
await p.goto('http://localhost:8231/games/potomac/index.html'); await p.waitForFunction(() => window.PQ && PQ.mode === 'title', null, { timeout: 150000 });
await p.click('#freeBtn'); await p.waitForFunction(() => PQ.mode === 'play', null, { timeout: 20000 }); await p.waitForTimeout(1500);
const res = [];
for (let r = 0; r < 6; r++) {
  await p.evaluate(() => { PQ.story.cleanupStep && PQ.story.cleanupStep(); PQ.story.st = null; PQ.teleport(0, -60); }); await p.waitForTimeout(800);
  await p.evaluate(() => PQ.story.paperRoute()); await p.waitForTimeout(500);
  for (let k = 0; k < 3; k++) {
    const mode = process.env.MODE || 'old';
    const info = await p.evaluate(mode => { const s = PQ.story.st && PQ.story.st.t === 'deliver' && PQ.story.st.to; if (!s) return null; const ph = PQ.G.cars[PQ.G.active].phys; const c = mode === 'curb' && s.curb ? s.curb : { x: s.x + 5, z: s.z, yaw: 0 }; ph.place(c.x, c.z, c.yaw); window.__n = PQ.log.filter(l => l === 'delivered' || l.startsWith('step:')).length; return { name: s.name, i: PQ.story.st.i }; }, mode);
    if (!info) { res.push({ r, k, none: true, st: await p.evaluate(() => PQ.story.st && PQ.story.st.t) }); break; }
    const ok = await p.waitForFunction(() => PQ.log.filter(l => l === 'delivered' || l.startsWith('step:')).length > window.__n || (PQ.story.st && PQ.story.st.i > 0 && false), null, { timeout: 6000, polling: 200 }).then(() => true, () => false);
    const after = await p.evaluate(() => { const ph = PQ.G.cars[PQ.G.active].phys, s = PQ.story.st && PQ.story.st.to, pl = PQ.player(); return { mode: PQ.G.mode, car: [Math.round(ph.x), Math.round(ph.z), +ph.speed.toFixed(2), +(ph.y || 0).toFixed(1)], player: [Math.round(pl.x), Math.round(pl.z), +(pl.v || 0).toFixed(2)], to: s && [Math.round(s.x), Math.round(s.z)], log: PQ.log.slice(-3) }; });
    res.push({ r, k, name: info.name, ok, ...after });
  }
}
for (const x of res) console.log(JSON.stringify(x));
await b.close(); })();
