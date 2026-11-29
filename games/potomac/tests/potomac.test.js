/* POTOMAC QUEST end-to-end test: desktop 1100x700 plus an emulated iPhone 13 with touch.
   From the repo root:  python3 -m http.server 8231 &
   NODE_PATH=<dir containing playwright> node games/potomac/tests/potomac.test.js
   env: BASE (default http://localhost:8231/), CHROME (default /usr/bin/google-chrome) */
let pw; try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
const { chromium, devices } = pw;
const BASE = process.env.BASE || 'http://localhost:8231/'; const GAME = BASE + 'games/potomac/'; const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
let fails = 0, passes = 0; const check = (ok, msg, extra) => { ok ? passes++ : fails++; console.log(ok ? '  PASS' : '  FAIL', msg, extra === undefined ? '' : JSON.stringify(extra)); };
(async () => {
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const open = async (opts) => { const c = await b.newContext(opts); const p = await c.newPage(); p.errs = []; p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); }); p.on('pageerror', e => p.errs.push('PAGEERR ' + e.message)); p.on('response', r => { if (r.status() >= 400) p.errs.push(r.status() + ' ' + r.url()); }); await p.goto(GAME, { waitUntil: 'load', timeout: 90000 }); return p; };
  const wait = (p, fn, arg, t = 60000) => p.waitForFunction(fn, arg, { timeout: t, polling: 200 }).then(() => true, () => false);
  const once = (p, o) => p.evaluate(o => { PQ.input.once = o; }, o);
  const ev = (p, f, a) => p.evaluate(f, a);
  const T0 = Date.now(); const step = async (name, fn) => { try { await fn(); } catch (e) { check(false, name + ' threw', String(e.message || e).slice(0, 300)); } };
  console.log('desktop');
  const p = await open({ viewport: { width: 1100, height: 700 } });
  check(await wait(p, () => window.PQ && PQ.mode === 'title', null, 150000), 'real map loads and title shows', (Date.now() - T0) + 'ms');
  await step('data', async () => {
    const d = await ev(p, () => ({ ne: PQ.W.ne, nv: PQ.W.nv, names: PQ.W.names.length, tiles: PQ.W.tiles.length, attr: PQ.W.attribution }));
    check(d.ne > 100000 && d.names > 5000 && d.tiles > 300, 'OpenStreetMap road graph + building tiles loaded', { ne: d.ne, nv: d.nv, names: d.names, tiles: d.tiles });
    check(/OpenStreetMap/.test(d.attr) && /OpenStreetMap/.test(await p.textContent('#credits')), 'OSM (ODbL) attribution present');
    const geo = await ev(p, () => { const L = (a, o) => PQ.fromLL(a, o); const pv = L(39.0180, -77.2089), gf = L(39.0020, -77.2466), lin = L(38.8893, -77.0502), cap = L(38.8899, -77.0091), rv = L(39.0840, -77.1528), kl = L(39.1229, -77.2355);
      const hav = (a1, o1, a2, o2) => { const R = 6371000, r = Math.PI / 180, da = (a2 - a1) * r, dO = (o2 - o1) * r; const h = Math.sin(da / 2) ** 2 + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin(dO / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
      const wd = (a, b) => Math.hypot(a.x - b.x, a.z - b.z); const W = PQ.W;
      return { pvlin: wd(pv, lin) / hav(39.0180, -77.2089, 38.8893, -77.0502), pvgf: wd(pv, gf) / hav(39.0180, -77.2089, 39.0020, -77.2466), linCap: wd(lin, cap) / hav(38.8893, -77.0502, 38.8899, -77.0091), gfWest: gf.x < pv.x, mallSE: lin.x > pv.x && lin.z > pv.z, capEast: cap.x > lin.x, upcounty: rv.z < pv.z && rv.x > pv.x && kl.z < rv.z && kl.x < rv.x, pvrv: wd(pv, rv) / hav(39.0180, -77.2089, 39.0840, -77.1528), inside: [pv, gf, lin, cap, rv, kl].every(q => q.x > W.x0 && q.x < W.x1 && q.z > W.z0 && q.z < W.z1), pv: [Math.round(pv.x), Math.round(pv.z)], gf: [Math.round(gf.x), Math.round(gf.z)], lin: [Math.round(lin.x), Math.round(lin.z)] }; });
    check(Math.abs(geo.pvlin - 1) < 0.01 && Math.abs(geo.pvgf - 1) < 0.01 && Math.abs(geo.linCap - 1) < 0.01 && Math.abs(geo.pvrv - 1) < 0.01, 'Potomac Village, Great Falls, the National Mall and Rockville at true relative distances (<1% error)', geo);
    check(geo.gfWest && geo.mallSE && geo.capEast && geo.upcounty && geo.inside, 'Great Falls west of the Village, Mall to the southeast, Rockville north-east, Kentlands north-west of Rockville, all on the map', geo);
    const routes = await ev(p, () => { const L = (a, o) => PQ.fromLL(a, o); const pv = L(39.0180, -77.2089); const out = {};
      for (const [k, a, b] of [['pv_lincoln', pv, L(38.8893, -77.0505)], ['pv_rockville', pv, L(39.0840, -77.1528)], ['pv_kentlands', pv, L(39.1229, -77.2355)], ['rockville_capitol', L(39.0840, -77.1528), L(38.8899, -77.0091)], ['pv_capitol', pv, L(38.8899, -77.0091)], ['pv_falls', pv, L(39.0021, -77.2466)], ['bethesda_georgetown', L(38.9807, -77.0965), L(38.9050, -77.0630)]]) { const t = performance.now(); const r = PQ.route(a.x, a.z, b.x, b.z); out[k] = r ? { mi: +(r.len / 1609).toFixed(1), min: Math.round(r.time / 60), names: r.names, ms: Math.round(performance.now() - t), straight: +(Math.hypot(a.x - b.x, a.z - b.z) / 1609).toFixed(1) } : null; } return out; });
    const R = routes;
    check(R.pv_lincoln && R.pv_lincoln.names.includes('River Road') && R.pv_lincoln.names.some(n => /Beltway|Clara Barton|George Washington Memorial|Canal Road|MacArthur/.test(n)) && R.pv_lincoln.names.some(n => /Constitution|Lincoln Memorial Circle|Ohio Drive|23rd/.test(n)), 'GPS: Potomac Village -> Lincoln Memorial on real named roads', R.pv_lincoln);
    check(R.pv_rockville && R.pv_rockville.mi < 14 && R.pv_rockville.names.some(n => /Falls Road|Seven Locks|Montrose|Rockville Pike|I-270|Wootton|Great Falls Road/.test(n)), 'GPS: Potomac Village -> Rockville Town Square', R.pv_rockville);
    check(R.pv_kentlands && R.pv_kentlands.mi < 18 && R.pv_kentlands.names.some(n => /Darnestown|Great Seneca|Quince Orchard|Travilah|Interstate 270|Kentlands|Sam Eig/.test(n)), 'GPS: Potomac Village -> Kentlands (Gaithersburg)', R.pv_kentlands);
    check(R.rockville_capitol && R.rockville_capitol.mi > 12 && R.rockville_capitol.mi < 30, 'GPS: Rockville -> US Capitol', R.rockville_capitol);
    check(R.pv_capitol && R.pv_capitol.mi > 15 && R.pv_capitol.mi < 30, 'GPS: Potomac Village -> US Capitol', R.pv_capitol);
    check(R.pv_falls && R.pv_falls.names.includes('Falls Road') && R.pv_falls.names.includes('MacArthur Boulevard'), 'GPS: Village -> Great Falls Tavern via Falls Rd and MacArthur Blvd', R.pv_falls);
    check(R.bethesda_georgetown && R.bethesda_georgetown.mi / R.bethesda_georgetown.straight < 1.8, 'GPS: Bethesda -> Georgetown is direct', R.bethesda_georgetown);
    const srch = await ev(p, () => { const f = q => PQ.search(q, 0, 0); const a = f('Great Falls Tavern')[0], b = f('river rd')[0], c = f('Lincoln Memorial')[0], r = f('Rockville Town Square')[0], k = f('Kentlands')[0]; return { a: a && a.name, b: b && b.name, c: c && c.name, r: r && r.name, k: k && k.name, addr: f('0 River Road').filter(x => x.cat === 'address').length }; });
    check(srch.a && srch.b === 'River Road' && /Lincoln/.test(srch.c) && srch.r && srch.k, 'GPS search finds places and streets (Potomac, DC, Rockville, Gaithersburg)', srch);
    const fs = require('fs'), path = require('path'); const dataDir = path.join(__dirname, '..', 'data');
    const hn = fs.existsSync(path.join(dataDir, 'addr.json')) || /housenumber|addr:/.test(fs.readFileSync(path.join(dataDir, 'search.json'), 'utf8'));
    check(!hn && srch.addr === 0, 'no street addresses or house numbers in the game data');
  });
  await step('story', async () => {
    await p.click('#newBtn'); check(await wait(p, () => PQ.mode === 'play' && PQ.story.current().id === 'm1', null, 20000), 'story starts: mission 1 in Potomac Village');
    const cars = await ev(p, () => PQ.G.cars.map(c => ({ paint: c.paint, col: '#' + [].concat(c.mesh.children[0].material)[0].color.getHexString(), d: Math.round(Math.hypot(c.phys.x - PQ.G.cars[0].phys.x, c.phys.z - PQ.G.cars[0].phys.z)) })));
    check(cars.length === 2 && cars[0].paint === 'light' && cars[1].paint === 'dark' && cars[0].col !== cars[1].col && cars[1].d < 15, 'both Model X SUVs (light grey + dark grey) spawn side by side at Potomac Village', cars);
    check(await wait(p, () => PQ.world.queue.length === 0 && PQ.world.tiles.size > 15, null, 90000), 'world tiles stream in', await ev(p, () => PQ.world.tiles.size));
    await once(p, { doors: true }); check(await wait(p, () => PQ.G.cars[PQ.G.active].doors === true, null, 5000), 'falcon-wing doors open when stopped'); await once(p, { doors: true });
    check(await wait(p, () => PQ.story.st && PQ.story.st.t === 'talk', null, 30000), 'drive step done at Potomac Village', await ev(p, () => PQ.story.st && PQ.story.st.t));
    await ev(p, () => { const s = PQ.story.st.to; PQ.G.cars[PQ.G.active].phys.place(s.x + 3, s.z + 3, 0); });
    await p.waitForTimeout(800); await once(p, { act: true }); check(await wait(p, () => PQ.dialogOpen, null, 8000), 'talk to the editor (E)');
    for (let i = 0; i < 8 && await ev(p, () => PQ.dialogOpen); i++) { await ev(p, () => PQ.nextLine()); await p.waitForTimeout(150); }
    check(await wait(p, () => PQ.log.includes('complete:m1'), null, 15000), 'Potomac mission 1 completes', await ev(p, () => PQ.log.slice(-5)));
  });
  await step('visuals', async () => {
    const mx = await ev(p, () => { const T = PQ.THREE; const car = PQ.G.cars[0].mesh; const body = car.children[0]; body.geometry.computeBoundingBox(); const bb = body.geometry.boundingBox; const names = []; car.traverse(o => o.name && names.push(o.name));
      const wh = car.userData.wheels.map(w => w.g.position.x); const wb = Math.max(...wh) - Math.min(...wh);
      const mats = new Set(); car.traverse(o => o.isMesh && [].concat(o.material).forEach(m => mats.add(m.name))); const mir = car.children.filter(o => o.isMesh && o.geometry.type === 'SphereGeometry').map(o => Math.abs(o.position.z) + 0.1);
      return { L: +(bb.max.x - bb.min.x).toFixed(3), W: +(bb.max.z - bb.min.z).toFixed(3), H: +(bb.max.y).toFixed(3), wb: +wb.toFixed(3), wm: +(2 * Math.max(...mir)).toFixed(2), wheels: car.userData.wheels.length, tr: +car.userData.wheels[0].g.position.y.toFixed(3),
        parts: ['falconWing1', 'falconWing-1', 'frontDoor1', 'frontDoor-1', 'frunk', 'centreScreen', 'contactShadow'].every(n => names.includes(n)), mats: ['paint', 'glass', 'headlamp', 'taillamp'].every(m => mats.has(m)), clear: [].concat(body.material)[0].clearcoat, smooth: body.geometry.attributes.position.count };
    });
    check(Math.abs(mx.L - 5.05) < 0.06 && Math.abs(mx.W - 2.0) < 0.06 && Math.abs(mx.H - 1.68) < 0.04 && Math.abs(mx.wb - 2.96) < 0.02 && Math.abs(mx.wm - 2.27) < 0.06 && mx.wheels === 4 && Math.abs(mx.tr - 0.385) < 0.02, 'Model X proportions: 5.05 m long, 2.0/2.27 m wide, 1.68 m tall, 2.96 m wheelbase, 20-22 in wheels', mx);
    // silhouette regression: tall SUV ratios, raked panoramic windshield, high beltline, roof clearly above a sedan's
    const sil = await ev(p, async () => { const M = await import(new URL('js/modelx.js', location.href).href), T = await import(new URL('js/models.js', location.href).href); const P = M.MXP;
      const sed = T.trafficGeos()[0]; sed.computeBoundingBox(); const wsTop = -0.12; const rake = Math.atan2(P.yTop(wsTop) - P.yTop(P.WB), P.WB - wsTop) * 180 / Math.PI;
      return { hl: +(M.MX.H / M.MX.L).toFixed(3), rake: +rake.toFixed(1), hood: +P.yTop(P.WB).toFixed(3), beltMid: +P.beltC(-0.78).toFixed(3), tail: +P.yTop(-2.45).toFixed(3), roofMax: +Math.max(...[-0.4, -0.6, -0.8].map(P.yTop)).toFixed(3), sedan: +sed.boundingBox.max.y.toFixed(3), nose: +P.yTop(2.4).toFixed(3) }; });
    check(sil.hl > 0.31 && sil.hl < 0.36, 'Model X height/length ratio is SUV-like (~0.33)', sil);
    check(sil.rake > 18 && sil.rake < 32, 'Model X panoramic windshield rake 18-32 deg from horizontal', sil);
    check(sil.roofMax > sil.sedan + 0.12 && sil.hood >= 1.05 && sil.beltMid >= 1.05 && sil.tail >= 1.2 && sil.nose >= 0.75, 'Model X roof, beltline, hood and tail sit well above a sedan', sil);
    check(mx.smooth > 20000, 'Model X body is a dense smooth surface (not a coarse faceted shell)', { verts: mx.smooth });
    check(mx.parts && mx.mats && mx.clear >= 1, 'Model X parts: falcon-wing and front doors, frunk, centre screen, lamps, clearcoat paint', { parts: mx.parts, mats: mx.mats });
    const fw = await ev(p, async () => { const c = PQ.G.cars[0]; c.doors = true; await new Promise(r => setTimeout(r, 6000)); const T = PQ.THREE; let wing; c.mesh.traverse(o => { if (o.name === 'falconWing1') wing = o; }); c.mesh.updateMatrixWorld(true); const bb = new T.Box3().setFromObject(wing); const out = { rx: +wing.rotation.x.toFixed(2), top: +(bb.max.y - c.mesh.position.y).toFixed(2) }; c.doors = false; return out; });
    check(Math.abs(fw.rx) > 0.8 && fw.top > 2.1, 'falcon-wing doors swing up from the roof hinge', fw);
    const wv = await ev(p, () => { const m = PQ.world.waterMat; let n = 0; PQ.scene.traverse(o => { if (o.isMesh && o.material === m) n++; }); return { name: m.name, shader: !!m.isShaderMaterial, waves: /wave\(/.test(m.fragmentShader) && /fresnel|pow\(1\.0 - ndv, 5\.0\)/.test(m.fragmentShader), foam: /rapids/.test(m.fragmentShader), meshes: n }; });
    check(wv.name === 'potomacWater' && wv.shader && wv.waves && wv.foam && wv.meshes > 0, 'river water shader: flowing waves, fresnel reflection, white water at the falls', wv);
    const lm = await ev(p, () => { const want = ['Great Falls Tavern', 'Lock 20', 'Lock 7', 'Olmsted Island boardwalk', 'Smithsonian Castle', 'Kennedy Center']; const have = new Set(); PQ.world.lmGroup.traverse(o => o.name && have.add(o.name)); const ids = ['wamo', 'linc', 'jeff', 'capi', 'whho', 'cjbr'].filter(id => PQ.world.lmGroup.children.length); return { missing: want.filter(n => !have.has(n)), groups: PQ.world.lmGroup.children.length }; });
    check(lm.missing.length === 0 && lm.groups >= 11, 'landmark models: Capitol, White House, monuments, Union Arch, Great Falls Tavern, locks, boardwalk, Castle, Kennedy Center', lm);
    const fs = require('fs'), path = require('path'); const files = fs.readdirSync(path.join(__dirname, '..', 'data')); check(!files.some(f => /addr|house/i.test(f)), 'no address data files shipped', files);
  });
  await step('drive', async () => {
    await ev(p, () => { PQ.story.cleanupStep(); PQ.story.st = null; const q = PQ.fromLL(39.0185, -77.2005); PQ.teleport(q.x, q.z); });
    await wait(p, () => PQ.world.queue.length === 0, null, 30000); await p.waitForTimeout(800); const o0 = await ev(p, () => PQ.G.cars[PQ.G.active].phys.odo || 0); await ev(p, () => { PQ.input.override = { throttle: 1 }; }); await p.waitForTimeout(4000); await wait(p, o => (PQ.G.cars[PQ.G.active].phys.odo || 0) - o > 3, o0, 30000);
    const drv = await ev(p, () => { PQ.input.override = null; const c = PQ.G.cars[PQ.G.active].phys; return { v: +c.speed.toFixed(1), odo: +(c.odo || 0).toFixed(1), street: PQ.street, gear: c.gear }; });
    check(drv.odo - o0 > 3, 'the Model X drives', drv);
    const streets = [];
    for (const [la, lo] of [[39.0840, -77.1528], [39.1229, -77.2355], [38.9807, -77.0965], [38.9050, -77.0630], [38.8893, -77.0400], [39.0010, -77.2460]]) { await ev(p, ([la, lo]) => { const q = PQ.fromLL(la, lo); PQ.teleport(q.x, q.z); }, [la, lo]); await wait(p, () => PQ.world.queue.length === 0, null, 60000); await p.waitForTimeout(1500); streets.push(await ev(p, () => PQ.street + ' (' + PQ.world.tiles.size + ' tiles)')); }
    check(new Set(streets.map(s => s.split(' (')[0])).size >= 4, 'world streams across Rockville, Kentlands, Bethesda, Georgetown, the Mall and Great Falls', streets);
  });
  await step('dc mission', async () => {
    await ev(p, () => { PQ.story.cleanupStep(); PQ.story.startMission(7); });
    check(await wait(p, () => PQ.story.st && PQ.story.st.t === 'photos', null, 10000), 'DC mission: Monument Tour starts');
    const list = await ev(p, () => PQ.story.current().steps[0].list.map(q => [q.x, q.z, q.name]));
    for (const [x, z, n] of list) { await ev(p, ([x, z]) => { PQ.G.cars[PQ.G.active].phys.place(x + 40, z + 40, 0); }, [x, z]); await p.waitForTimeout(700); await once(p, { act: true }); await wait(p, n => PQ.log.includes('photo:' + n), n, 6000); }
    check(await wait(p, () => PQ.dialogOpen, null, 10000), 'all five monuments photographed', await ev(p, () => PQ.log.filter(l => l.startsWith('photo'))));
    for (let i = 0; i < 6 && await ev(p, () => PQ.dialogOpen); i++) { await ev(p, () => PQ.nextLine()); await p.waitForTimeout(150); }
    check(await wait(p, () => PQ.log.includes('complete:m8'), null, 15000), 'DC mission (National Mall) completes');
  });
  await step('upcounty mission', async () => {
    await ev(p, () => { PQ.story.cleanupStep(); PQ.story.startMission(10, 2); });
    check(await wait(p, () => PQ.story.st && PQ.story.st.t === 'deliver', null, 10000), 'Rockville mission: Pike Edition deliveries start');
    const courierNotes = [];
    for (let k = 0; k < 3; k++) { const before = await ev(p, () => PQ.log.filter(l => l === 'delivered' || l.startsWith('step:')).length); const pre = await ev(p, () => { const o = { dlg: !!PQ.dialogOpen, mode: PQ.G.mode, pmode: PQ.mode }; for (let j = 0; j < 12 && PQ.dialogOpen; j++) PQ.nextLine(); return o; }); if (pre.dlg || pre.mode !== 'car' || pre.pmode !== 'play') courierNotes.push({ k, ...pre });
      await ev(p, () => { const s = PQ.story.st && PQ.story.st.t === 'deliver' && PQ.story.st.to; if (s) { const c = s.curb || { x: s.x + 5, z: s.z, yaw: 0 }, ph = PQ.G.cars[PQ.G.active].phys; ph.place(c.x, c.z, c.yaw); ph.vx = ph.vz = 0; } }); await wait(p, n => PQ.log.filter(l => l === 'delivered' || l.startsWith('step:')).length > n, before, 10000); }
    check(await wait(p, () => PQ.story.st && PQ.story.st.t === 'talk', null, 10000), 'all three Rockville stops delivered');
    await ev(p, () => { const s = PQ.story.st.to; PQ.G.cars[PQ.G.active].phys.place(s.x + 3, s.z + 3, 0); }); await p.waitForTimeout(800); await once(p, { act: true });
    await wait(p, () => PQ.dialogOpen, null, 8000); for (let i = 0; i < 6 && await ev(p, () => PQ.dialogOpen); i++) { await ev(p, () => PQ.nextLine()); await p.waitForTimeout(150); }
    check(await wait(p, () => PQ.log.includes('complete:m11'), null, 15000), 'Rockville mission completes');
  });
  await step('side job', async () => {
    await ev(p, () => { PQ.story.cleanupStep(); PQ.story.st = null; PQ.teleport(0, -60); }); await p.waitForTimeout(1200);
    await ev(p, () => PQ.story.paperRoute());
    check(await wait(p, () => PQ.story.st && PQ.story.st.t === 'deliver', null, 10000), 'side job: courier run to real public places', await ev(p, () => PQ.story.current().steps[0].stops.map(s => s.name)));
    // regression: the finished mission's delayed auto-start (3.5 s) must not restart a side job begun in the meantime
    await p.waitForTimeout(3800); check(await ev(p, () => PQ.story.st && PQ.story.st.t === 'deliver' && PQ.story.current().side && PQ.log.filter(l => l === 'mission:' + PQ.story.current().id).length === 1), 'side job is not reset by the previous mission\'s delayed auto-start');
    const courierNotes = [];
    for (let k = 0; k < 3; k++) { const before = await ev(p, () => PQ.log.filter(l => l === 'delivered' || l.startsWith('step:')).length); const pre = await ev(p, () => { const o = { dlg: !!PQ.dialogOpen, mode: PQ.G.mode, pmode: PQ.mode }; for (let j = 0; j < 12 && PQ.dialogOpen; j++) PQ.nextLine(); return o; }); if (pre.dlg || pre.mode !== 'car' || pre.pmode !== 'play') courierNotes.push({ k, ...pre });
      await ev(p, () => { const s = PQ.story.st && PQ.story.st.t === 'deliver' && PQ.story.st.to; if (s) { const c = s.curb || { x: s.x + 5, z: s.z, yaw: 0 }, ph = PQ.G.cars[PQ.G.active].phys; ph.place(c.x, c.z, c.yaw); ph.vx = ph.vz = 0; } }); await wait(p, n => PQ.log.filter(l => l === 'delivered' || l.startsWith('step:')).length > n, before, 20000); }
    check(await wait(p, () => PQ.log.some(l => l.startsWith('complete:side')), null, 20000), 'courier run side job completes', await ev(p, (n) => ({ notes: n, dlg: !!PQ.dialogOpen, mode: PQ.G.mode, log: PQ.log.slice(-8), st: PQ.story.st && { t: PQ.story.st.t, i: PQ.story.st.i, to: PQ.story.st.to && PQ.story.st.to.name, timer: PQ.story.st.timer && Math.round(PQ.story.st.timer) }, car: (c => ({ x: Math.round(c.x), z: Math.round(c.z), v: +Math.hypot(c.vx || 0, c.vz || 0).toFixed(2) }))(PQ.G.cars[PQ.G.active].phys) }), courierNotes)); if (courierNotes.length) console.log('  note: courier run started with', JSON.stringify(courierNotes));
  });
  await step('boat', async () => {
    await ev(p, () => { PQ.story.cleanupStep(); PQ.story.startMission(5, 2); });
    await wait(p, () => PQ.story.st && PQ.story.st.dock, null, 10000);
    await ev(p, () => { const d = PQ.story.st.dock; const c = PQ.G.cars[PQ.G.active].phys; c.place(d.x + 20, d.z + 20, 0); });
    // get out (waits on the game, not the clock: software GL runs this scene at 2-10 fps), then walk to the dock and board
    await p.waitForTimeout(500); await once(p, { enter: true }); await wait(p, () => PQ.G.mode === 'foot', null, 15000);
    await ev(p, () => { const d = PQ.story.st.dock; PQ.G.walker.x = d.x + 2; PQ.G.walker.z = d.z + 2; }); await p.waitForTimeout(500); await once(p, { enter: true });
    check(await wait(p, () => PQ.G.mode === 'boat', null, 15000), 'board the river boat at Fletcher\u2019s Cove', await ev(p, () => PQ.G.mode));
    const b0 = await ev(p, () => ({ x: PQ.G.boat.x, z: PQ.G.boat.z })); await ev(p, () => { PQ.input.override = { throttle: 1 }; }); await wait(p, b0 => Math.hypot(PQ.G.boat.x - b0.x, PQ.G.boat.z - b0.z) > 3, b0, 30000); const b1 = await ev(p, () => { PQ.input.override = null; return { x: PQ.G.boat.x, z: PQ.G.boat.z }; });
    check(Math.hypot(b1.x - b0.x, b1.z - b0.z) > 3, 'the boat moves on the Potomac', { b0, b1 });
    await once(p, { enter: true }); await p.waitForTimeout(500);
  });
  await step('systems', async () => {
    await ev(p, () => { PQ.G.cash = 4321; PQ.save(); PQ.G.cash = 1; PQ.load(); }); check(await ev(p, () => PQ.G.cash === 4321), 'save and load restore progress');
    const dn = await ev(p, async () => { const until = async f => { for (let i = 0; i < 40 && !f(); i++) await new Promise(r => setTimeout(r, 200)); }; PQ.setTime(22); await until(() => PQ.world.u.uNight.value > 0.7); const n = PQ.world.u.uNight.value; PQ.setTime(12); await until(() => PQ.world.u.uNight.value < 0.1); return { night: n, day: PQ.world.u.uNight.value }; });
    check(dn.night > 0.7 && dn.day < 0.1, 'day/night cycle', dn);
    const rad = await ev(p, async () => { PQ.Audio.init(); PQ.Audio.setStation(2); await new Promise(r => setTimeout(r, 500)); return { st: PQ.Audio.station, song: PQ.Audio.song && PQ.Audio.song.title, n: PQ.Audio.STATIONS.length }; });
    check(rad.st === 2 && rad.song && rad.n >= 6, 'radio plays original stations', rad);
    await ev(p, () => { PQ.story.cleanupStep(); PQ.story.st = null; PQ.G.mode = 'car'; PQ.G.active = 0; PQ.teleport(0, -60); }); await p.waitForTimeout(600);
    await ev(p, () => PQ.openGps()); await p.fill('#gq', 'Kennedy Center'); await p.waitForTimeout(500); const nres = await ev(p, () => document.querySelectorAll('#gRes .r').length); check(nres > 0, 'GPS search panel lists results', nres);
    await p.click('#gRes .r'); check(await wait(p, () => PQ.nav && PQ.nav.next, null, 15000), 'turn-by-turn guidance', await ev(p, () => PQ.nav && { next: PQ.nav.next.type, ft: Math.round(PQ.nav.dNext * 3.28), eta: Math.round(PQ.nav.eta) }));
    await ev(p, () => { const c = PQ.G.cars[PQ.G.active].phys; PQ.teleport(c.x + 1500, c.z - 1500); }); check(await wait(p, () => PQ.log.includes('reroute'), null, 25000), 'reroutes after leaving the route');
    check(await ev(p, () => PQ.fps > 0 && !!PQ.quality), 'frame rate measured with auto quality', await ev(p, () => ({ fps: +PQ.fps.toFixed(1), q: PQ.quality })));
  });
  const errs = p.errs.concat(await ev(p, () => PQ.errors));
  check(errs.length === 0, 'no console or page errors (desktop)', errs.slice(0, 5));
  await p.context().close();
  console.log('iPhone');
  await step('iphone', async () => {
    const ip = await open({ ...devices['iPhone 13'] });
    check(await wait(ip, () => window.PQ && PQ.mode === 'title', null, 150000), 'loads on an emulated iPhone', await ip.evaluate(() => PQ.quality));
    await ip.tap('#freeBtn'); await wait(ip, () => PQ.mode === 'play', null, 10000); await ip.waitForTimeout(1500);
    check(await ip.isVisible('[data-k="gas"]'), 'touch controls visible on iPhone');
    const g = await ip.locator('[data-k="gas"]').boundingBox(); const cdp = await ip.context().newCDPSession(ip); const o0 = await ip.evaluate(() => PQ.G.cars[PQ.G.active].phys.odo || 0);
    const gp = { x: g.x + g.width / 2, y: g.y + g.height / 2, id: 1 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [gp, { x: 70, y: 600, id: 2 }] });
    for (let i = 0; i < 16; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [gp, { x: 70 + i * 2, y: 600, id: 2 }] }); await ip.waitForTimeout(300); }
    const tv = await ip.evaluate(o0 => (PQ.G.cars[PQ.G.active].phys.odo || 0) - o0, o0); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    check(tv > 1, 'touch pedal + thumb stick drive the Model X', +tv.toFixed(1));
    check(ip.errs.length === 0, 'no console errors on iPhone', ip.errs.slice(0, 5));
    await ip.context().close();
  });
  await step('arcade', async () => {
    const a = await (await b.newContext()).newPage(); await a.goto(BASE, { waitUntil: 'load' }); await a.waitForTimeout(1500);
    const info = await a.evaluate(() => { const G = window.GAMES || window.ARCADE_GAMES || (typeof GAMES !== 'undefined' ? GAMES : []); return { first: G[0] && G[0].slug, has: G.some(g => g.slug === 'potomac'), link: !!document.querySelector('a[href*="games/potomac"]') }; });
    check(info.has && info.first === 'potomac', 'arcade index lists Potomac Quest first', info);
  });
  await b.close(); console.log(`\n${passes} passed, ${fails} failed in ${Math.round((Date.now() - T0) / 1000)}s`); process.exit(fails ? 1 : 0);
})();
