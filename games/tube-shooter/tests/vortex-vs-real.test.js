// VORTEX ONLINE VS over the REAL PeerJS cloud server (opt-in smoke; needs internet). Two browser contexts on one box:
// the host clicks TWO-PLAYER GAME (ONLINE), the guest taps JOIN TWO-PLAYER GAME IN PROGRESS (slot scan, no code), both
// reach play after the countdown, a duelEarn(2) on the host lands as SURGE INCOMING x2 on the guest, and the guest's
// rival readout tracks the host. Complements vortex-vs.test.js (fake PeerJS, deterministic).
// Needs a machine whose Chrome can gather ICE candidates (the arcade box cannot: zero candidates even on loopback).
// DBG=1 prints PeerJS logs with timestamps.
//   NODE_PATH=/path/to/node_modules node games/tube-shooter/tests/vortex-vs-real.test.js http://localhost:8137
const { chromium, devices } = require('playwright-core');
const BASE = process.argv[2] || 'http://localhost:8137';
let fails = 0; const check = (ok, label) => { console.log((ok ? 'PASS ' : 'FAIL ') + label); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const all = [];
  const mk = async (phone) => {
    const c = await b.newContext(phone ? { ...devices['iPhone 14'] } : { viewport: { width: 1280, height: 800 } });
    await c.addInitScript(() => { window.addEventListener('blur', e => e.stopImmediatePropagation(), true); });
    if (process.env.DBG) await c.addInitScript(() => { window.__netDebug = 3; });
    const p = await c.newPage(); all.push(p);
    await p.route(/textdb\.dev|ntfy\.sh/, r => r.abort());
    p.errs = []; p.on('console', m => { if (process.env.DBG) console.log('  ' + ((Date.now() % 100000) / 1000).toFixed(2) + ' [' + (phone ? 'G' : 'H') + '] ' + m.type() + ' ' + m.text().slice(0, 200)); if (m.type() === 'error' && !/textdb|ntfy|ERR_FAILED/.test(m.text())) p.errs.push(m.text()); }); p.on('pageerror', e => p.errs.push('PAGEERR ' + e.message));
    await p.goto(BASE + '/games/tube-shooter/?ss=1', { waitUntil: 'load' }); await p.waitForFunction(() => window.VORTEX); await sleep(400);
    return p;
  };
  try {
    const H = await mk(false);
    await H.click('#vsbtns button[data-a="host"]');
    await H.waitForFunction(() => VORTEX.duel() && VORTEX.duel().net.status === 'waiting', null, { timeout: 30000 });
    const hd = await H.evaluate(() => VORTEX.duel());
    check(hd.ui === 'hostwait', 'host registered on the real PeerJS server (slot ' + hd.net.slot + ', code ' + hd.net.code + ')');
    const G = await mk(true);
    await G.tap('#vsbtns button[data-a="join"]');
    await G.waitForFunction(() => VORTEX.duel() && VORTEX.duel().net.status === 'connected', null, { timeout: 45000 }).catch(async e => { console.log('guest net', JSON.stringify(await G.evaluate(() => VORTEX.duel() && VORTEX.duel().net)), 'host net', JSON.stringify(await H.evaluate(() => VORTEX.duel().net))); throw e; });
    check(true, 'guest found the host by slot scan and connected (WebRTC data channel)');
    await Promise.all([H, G].map(p => p.waitForFunction(() => VORTEX.state.state === 'play' || VORTEX.state.state === 'levelstart' || VORTEX.duel().ui === 'play', null, { timeout: 30000 })));
    check(true, 'both sides start after the countdown');
    await sleep(1500);
    await H.evaluate(() => VORTEX.duelEarn(2, 'test'));
    await G.waitForFunction(() => VORTEX.duel().recv >= 2, null, { timeout: 15000 }).then(() => check(true, 'host surge x2 reached the guest over the real link'), () => check(false, 'surge never arrived'));
    const gm = await G.evaluate(() => VORTEX.messages());
    check(gm.some(t => /SURGE INCOMING x2/.test(t)), 'guest sees SURGE INCOMING x2');
    const rv = await G.evaluate(() => VORTEX.duel().rival), hs = await H.evaluate(() => ({ L: VORTEX.state.level }));
    check(rv && rv.L === hs.L, 'guest rival readout tracks the host level (' + JSON.stringify(rv) + ')');
    for (const p of all) check(p.errs.length === 0, 'no console errors ' + JSON.stringify(p.errs.slice(0, 3)));
    await H.evaluate(() => VORTEX.duelQuit && VORTEX.duelQuit()); await G.evaluate(() => VORTEX.duelQuit && VORTEX.duelQuit());
  } catch (e) { check(false, 'exception ' + e.message.split('\n')[0]); }
  await b.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
