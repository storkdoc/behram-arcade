/* Apex Grand Prix: PRACTICE WHILE YOU WAIT. The host keeps hosting (slot + backup code stay open) while it runs practice
   qualifying laps; the buddy joins in progress and the head-to-head race starts on both sides at once.
   Desktop (real mouse click) + iPhone 14 landscape (real touch tap). Uses the fake PeerJS broker (mp/).
     python3 -m http.server 8080 &   NODE_PATH=<dir with playwright-core> node games/apex-gp/tests/practice.test.js   (env: URL CHROME) */
const { chromium } = require('playwright-core'); const fs = require('fs');
const broker = require('./mp/broker')({ lat: 40, jit: 10 });
const FAKE = fs.readFileSync(__dirname + '/mp/fakepeer.js', 'utf8');
const URL = process.env.URL || 'http://localhost:8080/games/apex-gp/';
let fails = 0; const check = (ok, msg, x) => { if (!ok) fails++; console.log(ok ? '  PASS' : '  FAIL', msg, x === undefined ? '' : JSON.stringify(x)); };
const IPHONE_L = { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const mk = async (name, ctxo) => {
    const c = await b.newContext(ctxo || { viewport: { width: 1280, height: 800 } }); const p = await c.newPage(); p.name = name;
    await p.route('**/apex-gp/peerjs.min.js', r => r.fulfill({ contentType: 'application/javascript', body: FAKE }));
    await p.exposeFunction('__broker', broker.attach(p));
    p.errs = []; p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); }); p.on('pageerror', e => p.errs.push('PAGEERR ' + e.message));
    await p.goto(URL + '?2d', { timeout: 90000 }); await p.waitForTimeout(600); return p;
  };
  const raf = p => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const hit = async (p, label) => { await raf(p); return p.evaluate(l => AGP.hits().find(h => h.label === l) || null, label); };
  const tapL = async (p, label) => { await raf(p); await p.evaluate(l => AGP.app.hits.find(h => h.label === l).fn(), label); };
  const press = async (p, label, touch) => { const h = await hit(p, label); if (!h) throw new Error('no ' + label); const x = h.x + h.w / 2, y = h.y + h.h / 2; if (touch) await p.touchscreen.tap(x, y); else await p.mouse.click(x, y); await p.waitForTimeout(250); };
  const drawn = p => p.evaluate(() => new Promise(r => { const out = []; const f = Font.draw; Font.draw = function (ctx, s, ...a) { out.push(String(s)); return f.call(this, ctx, s, ...a); }; requestAnimationFrame(() => requestAnimationFrame(() => { Font.draw = f; r(out.join(' ').toUpperCase()); })); }));
  for (const [dev, ctxo, touch] of [['desktop', null, false], ['iPhone 14 landscape', IPHONE_L, true]]) {
    console.log('== ' + dev);
    const H = await mk('H', ctxo);
    await tapL(H, 'HOST TWO-PLAYER ONLINE'); await H.waitForFunction(() => AGP.screen === 'hostwait' && AGP.net.st.status === 'waiting', null, { timeout: 15000 });
    const code = await H.evaluate(() => AGP.net.st.code);
    const ph = await hit(H, 'PRACTICE WHILE YOU WAIT'); const cancel = await hit(H, 'CANCEL');
    check(!!ph && ph.y + ph.h <= cancel.y && ph.x >= 0 && ph.x + ph.w <= (ctxo ? 844 : 1280), 'host screen offers PRACTICE WHILE YOU WAIT above CANCEL, on screen', ph);
    await tapL(H, 'ALPINE');
    await press(H, 'PRACTICE WHILE YOU WAIT', touch);
    let s = await H.evaluate(() => ({ scr: AGP.screen, mode: AGP.G.mode, c: AGP.sim.T.id, net: AGP.net.st.status, code: AGP.net.st.code, pr: AGP.app.vs.practice, msg: AGP.app.msg && AGP.app.msg.text }));
    check(s.scr === 'play' && s.mode === 'qualify' && s.c === 'alpine' && s.pr, 'practice lap runs on the chosen circuit', s);
    check(s.net === 'waiting' && s.code === code, 'still hosting during practice (slot + same backup code ' + code + ')', s.net);
    check(s.msg === 'PRACTICE LAP', 'PRACTICE LAP banner', s.msg);
    await H.waitForFunction(() => AGP.G.phase === 'run', null, { timeout: 60000 }).catch(async e => { console.log('state', await H.evaluate(() => ({ ph: AGP.G.phase, t: AGP.G.phaseT, scr: AGP.screen, paused: AGP.app.paused, fr: AGP.app.freeze }))); throw e; });
    await H.evaluate(() => { AGP.G.auto = true; }); await H.waitForTimeout(1500);
    const hud = await drawn(H); check(/PRACTICE - HOSTING/.test(hud) && hud.includes('CODE ' + code), 'HUD shows PRACTICE - HOSTING + code');
    // finishing / timing out a practice lap loops into another practice lap, never into a CPU race or the results screen
    await H.evaluate(() => { AGP.freeze(true); AGP.G.phase = 'done'; AGP.G.phaseT = 0; AGP.step(1); });
    s = await H.evaluate(() => ({ scr: AGP.screen, mode: AGP.G.mode, n: AGP.app.vs.practiceN })); await H.evaluate(() => AGP.freeze(false));
    check(s.scr === 'play' && s.mode === 'qualify' && s.n === 2, 'lap done -> another practice lap (no CPU race)', s);
    await H.evaluate(() => { AGP.G.phase = 'over'; AGP.G.phaseT = 0; AGP.endGame(); });
    s = await H.evaluate(() => ({ scr: AGP.screen, mode: AGP.G.mode, n: AGP.app.vs.practiceN }));
    check(s.scr === 'play' && s.mode === 'qualify' && s.n === 3, 'timed out -> another practice lap (no results screen)', s);
    // pause menu: BACK TO LOBBY keeps hosting
    await H.evaluate(() => { AGP.app.paused = true; });
    const pm = await drawn(H); check(/BACK TO LOBBY/.test(pm) && /STILL HOSTING - CODE/.test(pm), 'pause menu: BACK TO LOBBY + STILL HOSTING');
    await press(H, 'BACK TO LOBBY', touch);
    s = await H.evaluate(() => ({ scr: AGP.screen, net: AGP.net.st.status, code: AGP.net.st.code, c: AGP.app.vs.circuit }));
    check(s.scr === 'hostwait' && s.net === 'waiting' && s.code === code && s.c === 'alpine', 'BACK TO LOBBY returns to the host screen, still hosting', s);
    await press(H, 'PRACTICE WHILE YOU WAIT', touch); await H.waitForFunction(() => AGP.G.phase === 'run', null, { timeout: 60000 });
    await H.evaluate(() => { AGP.G.auto = true; }); await H.waitForTimeout(1000);
    // buddy joins in progress from another browser
    const J = await mk('J'); await tapL(J, 'JOIN TWO-PLAYER GAME IN PROGRESS');
    await Promise.all([H, J].map(p => p.waitForFunction(() => AGP.screen === 'play' && AGP.G && AGP.G.mode === 'versus', null, { timeout: 60000 })));
    const info = await Promise.all([H, J].map(p => p.evaluate(() => ({ c: AGP.sim.T.id, seed: AGP.app.vs.seed, slot: AGP.G.car.slot, pr: !!AGP.app.vs.practice }))));
    check(info[0].c === 'alpine' && info[1].c === 'alpine' && info[0].seed === info[1].seed && info[0].slot === 0 && info[1].slot === 1 && !info[0].pr, 'buddy joins mid-practice -> head-to-head on Alpine on both sides, host on pole', info);
    await Promise.all([H, J].map(p => p.waitForFunction(() => AGP.G.phase === 'run', null, { timeout: 60000 }))).catch(async e => { for (const p of [H, J]) console.log(p.name, await p.evaluate(() => ({ ph: AGP.G.phase, t: AGP.G.phaseT, scr: AGP.screen, paused: AGP.app.paused, fr: AGP.app.freeze, hp: AGP.app.vs.hostPh, net: AGP.net.st.status }))); throw e; });
    check(true, 'both go green');
    check(H.errs.length === 0 && J.errs.length === 0, 'no console errors', H.errs.concat(J.errs).slice(0, 3));
    await H.context().close(); await J.context().close();
  }
  await b.close(); console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
