/* RILEY'S SOCCER: end-to-end test (desktop 1100x700 + iPhone 390x844 touch emulation).
   Checks: zero console/page errors, title + menus, match starts, Riley scores a goal (goal sequence, celebration,
   instant replay, kickoff), Jaxon saves a shot at him, skill move fools a defender, slide tackle, every item,
   penalty shootout, win screen awards a medal and the Twin Cup final awards the trophy (persisted), touch
   controls drive Riley on a phone, and the arcade home lists the cabinet.
   Run from the repo root:  python3 -m http.server 8097 &   then
     NODE_PATH=<dir with playwright> node games/rileys-soccer/tests/rileys-soccer.test.js   (env: BASE, CHROME) */
let pw; try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
const { chromium } = pw; const fs = require('fs');
const BASE = process.env.BASE || 'http://localhost:8097/';
const GAME = BASE + 'games/rileys-soccer/';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
let fails = 0, passes = 0;
const check = (ok, msg, extra) => { ok ? passes++ : fails++; console.log(ok ? '  PASS' : '  FAIL', msg, extra === undefined ? '' : JSON.stringify(extra)); };

(async () => {
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const open = async (opts, url) => {
    const c = await b.newContext(opts); const p = await c.newPage(); p.errs = [];
    p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); });
    p.on('pageerror', e => p.errs.push('PAGEERR ' + e.message));
    p.on('response', r => { if (r.status() >= 400) p.errs.push(r.status() + ' ' + r.url()); });
    await p.goto(url, { waitUntil: 'load', timeout: 90000 }); await p.waitForTimeout(1500); return p;
  };
  const wait = (p, fn, arg, t = 90000) => p.waitForFunction(fn, arg, { timeout: t, polling: 150 }).then(() => true, () => false);
  // freeze everyone except the named players, put them where the scenario needs them
  const stage = (p, o) => p.evaluate(o => {
    const S = RS.sim; S.phase = 'play'; S.t = 120; S.items = []; S.itemT = 999; S.held = null; S.armed = null;
    for (const q of S.players) { q.act = null; q.vx = q.vz = 0; q.celebrate = null; q.react = -1; if (!o.keep.includes(q.i)) { q.x = (q.i - 4) * 3; q.z = 14 + q.i * 0.3; q.stun = 99; } else q.stun = 0; }
    for (const k in o.pos) { const q = S.players[k]; q.x = o.pos[k][0]; q.z = o.pos[k][1]; q.face = o.pos[k][2] !== undefined ? o.pos[k][2] : Math.PI; }
    const b = S.ball; Object.assign(b, { y: 0.16, vx: 0, vy: 0, vz: 0, spin: 0, shot: null, inNet: false, owner: o.owner, last: o.owner }); const ow = S.players[o.owner]; b.x = ow.x + Math.sin(ow.face) * 0.45; b.z = ow.z + Math.cos(ow.face) * 0.45;
    if (o.rnd !== undefined) S.rnd = () => o.rnd; S.charge = 0; S.charging = false; S.prevIn = {}; RS.log = []; RS.inputOverride = {};
  }, o);
  const setIn = (p, i) => p.evaluate(i => { RS.inputOverride = i; }, i);

  console.log('desktop');
  const p = await open({ viewport: { width: 1100, height: 700 } }, GAME);
  check(await p.isVisible('#title.on'), 'title screen shows');
  check(await p.evaluate(() => !!document.querySelector('#title .art img').complete), 'cover art loads');
  await p.click('#howBtn'); check(await p.isVisible('#how.on'), 'how-to-play opens'); await p.click('#how .backBtn');
  await p.click('#medalsBtn'); check(await p.isVisible('#medals.on'), 'medal case opens'); await p.click('#medals .backBtn');
  await p.evaluate(() => { localStorage.clear(); RS.world.setQuality('low'); RS.noReplay = false; });
  await p.click('#quickBtn');
  check(await wait(p, () => RS.mode === 'match' && RS.sim && RS.sim.phase === 'play', null, 60000), 'quick match kicks off');
  check(await p.isVisible('#hud.on'), 'HUD is up');

  // --- Riley scores
  await p.evaluate(() => { RS.speed = 2; });
  await stage(p, { keep: [0], pos: { 0: [0, -12.5], 4: [2.7, -22.3, 0] }, owner: 0, rnd: 0.5 });
  await p.evaluate(() => { RS.sim.jaxon.stun = 99; });
  await setIn(p, { shoot: true });
  check(await wait(p, () => RS.sim.charging && RS.sim.charge >= 0.72, null, 30000), 'shot power charges while SHOOT is held');
  await setIn(p, { shoot: false, mx: -1 });
  check(await wait(p, () => RS.sim.score[0] === 1, null, 30000), 'Riley scores a goal', await p.evaluate(() => ({ s: RS.sim.score, b: RS.sim.ball, log: RS.log.slice(-8) })));
  check(await p.evaluate(() => RS.log.includes('net')), 'the net ripples');
  check(await wait(p, () => document.body.classList.contains('replaying'), null, 60000), 'goal celebration then instant replay plays');
  check(await wait(p, () => !document.body.classList.contains('replaying') && RS.sim.phase !== 'goal', null, 90000), 'replay ends and play restarts');

  // --- Jaxon saves a shot hit at him
  await stage(p, { keep: [0, 4], pos: { 0: [0, -13], 4: [0, -22.2, 0] }, owner: 0, rnd: 0.5 });
  await setIn(p, { shoot: true });
  await wait(p, () => RS.sim.charging && RS.sim.charge >= 0.55, null, 30000);
  await setIn(p, { shoot: false });
  check(await wait(p, () => RS.log.includes('save'), null, 30000), 'Jaxon blocks the shot', await p.evaluate(() => ({ s: RS.sim.score, log: RS.log.slice(-8) })));
  check(await p.evaluate(() => RS.sim.score[0] === 1), 'no goal given on the save');

  // --- skill move fools a pressing defender
  await stage(p, { keep: [0, 5], pos: { 0: [0, -6], 5: [0.2, -7.4, 0] }, owner: 0, rnd: 0.5 });
  await setIn(p, { skill: true, mx: 1 });
  check(await wait(p, () => RS.log.includes('skill') && RS.log.includes('bite'), null, 20000), 'stepover fools the defender');
  check(await p.evaluate(() => RS.sim.players[5].stun > 0), 'fooled defender stumbles');
  await setIn(p, {});

  // --- slide tackle wins the ball back
  await stage(p, { keep: [0, 7], pos: { 0: [0, 4, Math.PI], 7: [0, 2.2, 0] }, owner: 7, rnd: 0.5 });
  await p.evaluate(() => { RS.sim.players[7].stun = 99; });
  await setIn(p, { shoot: true });
  check(await wait(p, () => RS.log.includes('slide') && RS.log.includes('tackle'), null, 20000), 'slide tackle wins the ball', await p.evaluate(() => RS.log.slice(-6)));
  await setIn(p, {});

  // --- items: each one triggers
  for (const k of ['rocket', 'banana', 'bicycle', 'speed']) {
    await stage(p, { keep: [0, 4], pos: { 0: [0, -12], 4: [0, -22.2, 0] }, owner: 0, rnd: 0.5 });
    await p.evaluate(k => RS.sim.give(k), k); await setIn(p, { item: true }); await p.waitForTimeout(300); await setIn(p, {});
    const ok = await wait(p, k => k === 'speed' ? RS.sim.speedT > 0 : RS.sim.armed === k, k, 15000);
    if (k !== 'speed') { await setIn(p, { shoot: true }); await p.waitForTimeout(250); await setIn(p, { shoot: false }); }
    const shot = k === 'speed' ? true : await wait(p, k => RS.log.includes('shot') && (RS.sim.ball.shot ? RS.sim.ball.shot.armed === k : true), k, 20000);
    check(ok && shot, `item ${k} works`, await p.evaluate(() => RS.log.slice(-6)));
  }

  // --- penalty shootout
  await p.evaluate(() => { const S = RS.sim; for (const q of S.players) q.stun = 0; S.rnd = Math.random; S.startPens(); RS.inputOverride = {}; RS.log = []; });
  check(await wait(p, () => RS.sim.pens.state === 'live', null, 30000), 'penalty shootout sets up');
  await setIn(p, { shoot: true }); await wait(p, () => RS.sim.charge >= 0.75, null, 20000); await setIn(p, { shoot: false, mx: 1 });
  check(await wait(p, () => RS.log.includes('penResult'), null, 30000), 'Riley takes a penalty');
  check(await p.isVisible('#pens.on'), 'penalty tracker shows');

  // --- win screen medal (quick match on Pro = silver)
  await p.evaluate(() => { const S = RS.sim; S.phase = 'play'; S.pens = null; S.score = [3, 1]; S.t = 0.2; RS.inputOverride = {}; });
  check(await wait(p, () => RS.mode === 'result', null, 60000), 'full time goes to the result screen');
  const res = await p.evaluate(() => ({ r: RS.lastResult, cls: document.querySelector('#result .medal').className, h: document.querySelector('#result h2').textContent, m: JSON.parse(localStorage.getItem('rs.medals') || '[]') }));
  check(res.r.win && res.r.medal === 'silver' && /silver/.test(res.cls), 'win awards a medal', res);
  check(res.m.length === 1, 'medal saved to the Medal Case');

  // --- Twin Cup final win = gold + trophy
  await p.evaluate(() => { RS.startMatch({ cup: true, round: 2, diff: 'hard', theme: 'night' }); });
  await wait(p, () => RS.sim.phase === 'play', null, 60000);
  await p.evaluate(() => { const S = RS.sim; S.score = [2, 0]; S.t = 0.2; });
  check(await wait(p, () => RS.mode === 'result', null, 60000), 'cup final ends');
  const res2 = await p.evaluate(() => ({ r: RS.lastResult, m: JSON.parse(localStorage.getItem('rs.medals') || '[]').map(x => x.type) }));
  check(res2.r.trophy && res2.m.includes('gold') && res2.m.includes('trophy'), 'Twin Cup final awards gold and the trophy', res2);
  check(p.errs.length === 0, 'no console errors on desktop', p.errs.slice(0, 5));

  console.log('iPhone');
  const ph = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, GAME);
  await ph.evaluate(() => RS.world.setQuality('low'));
  await ph.tap('#cupBtn');
  check(await wait(ph, () => RS.mode === 'match' && RS.sim.phase === 'play', null, 60000), 'cup match starts by tap on iPhone');
  check(await ph.isVisible('#touch.on'), 'touch controls visible');
  const box = await ph.locator('#stickZone').boundingBox();
  const x0 = await ph.evaluate(() => RS.sim.human.x);
  await ph.evaluate(() => { RS.speed = 2; });
  // drag the stick right using pointer events
  await ph.dispatchEvent('#stickZone', 'pointerdown', { pointerId: 7, clientX: box.x + 80, clientY: box.y + box.height - 120, isPrimary: true, pointerType: 'touch' });
  await ph.dispatchEvent('#stickZone', 'pointermove', { pointerId: 7, clientX: box.x + 160, clientY: box.y + box.height - 120, isPrimary: true, pointerType: 'touch' });
  await wait(ph, x0 => RS.sim.human.x > x0 + 0.6, x0, 20000);
  const x1 = await ph.evaluate(() => RS.sim.human.x);
  await ph.dispatchEvent('#stickZone', 'pointerup', { pointerId: 7, isPrimary: true, pointerType: 'touch' });
  check(x1 > x0 + 0.6, 'joystick moves Riley', { x0, x1 });
  await ph.evaluate(() => { const S = RS.sim; S.phase = 'play'; S.ball.owner = 0; S.ball.x = S.human.x; S.ball.z = S.human.z - 0.4; S.human.stun = 0; S.human.act = null; S.prevIn = {}; RS.log = []; });
  await ph.dispatchEvent('#tPass', 'pointerdown', { pointerId: 8, isPrimary: false, pointerType: 'touch' });
  check(await wait(ph, () => RS.log.includes('pass') || RS.log.includes('call'), null, 20000), 'PASS button works', await ph.evaluate(() => RS.log.slice(-5)));
  await ph.dispatchEvent('#tPass', 'pointerup', { pointerId: 8, pointerType: 'touch' });
  check(ph.errs.length === 0, 'no console errors on iPhone', ph.errs.slice(0, 5));

  console.log('arcade home');
  const h = await open({ viewport: { width: 1280, height: 800 } }, BASE);
  const listed = await h.evaluate(() => (window.ARCADE_GAMES || []).some(g => g.slug === 'rileys-soccer'));
  const src = await (await h.request.get(BASE + 'games.js')).text();
  check(listed || src.includes("slug: 'rileys-soccer'"), 'arcade games.js lists Riley\'s Soccer');
  check(await h.evaluate(() => document.body.innerHTML.includes('rileys-soccer') || document.body.innerText.includes("RILEY'S SOCCER")), 'arcade page shows the cabinet');
  check(h.errs.filter(e => !/textdb|ntfy/.test(e)).length === 0, 'no console errors on arcade home', h.errs.slice(0, 5));

  await b.close();
  console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
