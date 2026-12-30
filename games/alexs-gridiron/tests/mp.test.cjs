/* Online two-client test using the PeerJS stand-in. */
const { chromium } = require('playwright-core');
const fs = require('fs');
const makeBroker = require('./mp/broker.cjs');
const broker = makeBroker({ lat: 30, jit: 8 });
const FAKE = fs.readFileSync(__dirname + '/mp/fakepeer.js', 'utf8');
const URL = process.env.URL || 'http://localhost:8080/games/alexs-gridiron/';
let fails = 0;
const check = (ok, msg, extra) => { if (!ok) fails++; console.log(ok ? '  PASS' : '  FAIL', msg, extra === undefined ? '' : JSON.stringify(extra)); };

async function until(page, fn, ms, label) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try { if (await page.evaluate(fn)) return true; } catch (_) {}
    await page.waitForTimeout(200);
  }
  throw new Error('timeout ' + label);
}

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const mk = async (name) => {
    const c = await b.newContext({ viewport: { width: 1100, height: 700 } });
    const p = await c.newPage(); p.name = name;
    await p.route('**/peerjs.min.js', r => r.fulfill({ contentType: 'application/javascript', body: FAKE }));
    await p.exposeFunction('__broker', broker.attach(p));
    p.errs = [];
    p.on('pageerror', e => p.errs.push(e.message));
    await p.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await until(p, () => !!(window.GRIDIRON && window.GridironNet), 20000, name + ' boot');
    return p;
  };
  const H = await mk('host');
  const J = await mk('guest');
  await H.click('#btnHost');
  await until(H, () => GridironNet.st.status === 'waiting', 10000, 'host waiting');
  check(true, 'host is waiting');
  await J.click('#btnJoin');
  await until(H, () => GridironNet.st.status === 'connected', 12000, 'host connected');
  await until(J, () => GridironNet.st.status === 'connected', 12000, 'guest connected');
  check(await H.evaluate(() => GridironNet.st.role === 'host' && GridironNet.st.status === 'connected'), 'host connected');
  check(await J.evaluate(() => GridironNet.st.role === 'guest' && GridironNet.st.status === 'connected'), 'guest connected');
  await until(H, () => GRIDIRON.G && (GRIDIRON.screen === 'call' || GRIDIRON.screen === 'play'), 8000, 'host match');
  await until(J, () => GRIDIRON.G && (GRIDIRON.screen === 'call' || GRIDIRON.screen === 'play'), 8000, 'guest match');
  const hs = await H.evaluate(() => ({ screen: GRIDIRON.screen, team: GRIDIRON.G.user && GRIDIRON.G.user.team, pending: GRIDIRON.G.pendingDef }));
  const js = await J.evaluate(() => ({ screen: GRIDIRON.screen, team: GRIDIRON.G.user && GRIDIRON.G.user.team, pending: GRIDIRON.G.pendingOff }));
  check(hs.screen === 'call' || hs.screen === 'play', 'host entered the online match', hs);
  check(js.screen === 'call' || js.screen === 'play', 'guest entered the online match', js);
  check(hs.team !== js.team, 'each client controls a different sideline', { hs, js });
  const ids = await H.evaluate(() => GridironNet.SLOT(1));
  check(String(ids).startsWith('behram-agrid-v1-'), 'uses its own PeerJS namespace');
  // Hold past the 8s heartbeat window. A short pause is not a link test.
  await H.waitForTimeout(10000);
  check(await H.evaluate(() => GridironNet.st.status === 'connected') && await J.evaluate(() => GridironNet.st.status === 'connected'), 'link stays up past the heartbeat window', {
    host: await H.evaluate(() => ({ status: GridironNet.st.status, error: GridironNet.st.error, ping: GridironNet.st.ping })),
    guest: await J.evaluate(() => ({ status: GridironNet.st.status, error: GridironNet.st.error, ping: GridironNet.st.ping })),
  });
  const lockBoth = async (page) => {
    if (await page.evaluate(() => GRIDIRON.screen === 'call')) {
      await page.click('#btnLock');
    }
  };
  await until(H, () => GRIDIRON.screen === 'call' && GRIDIRON.G && GRIDIRON.G.phase === 'select' && !GRIDIRON.G.stPlay, 20000, 'host call after kickoff');
  await until(J, () => GRIDIRON.screen === 'call' && GRIDIRON.G && GRIDIRON.G.phase === 'select' && !GRIDIRON.G.stPlay, 20000, 'guest call after kickoff');
  check(await H.evaluate(() => GRIDIRON.screen === 'call') && await J.evaluate(() => GRIDIRON.screen === 'call'), 'both clients open the call screen after kickoff', {
    host: await H.evaluate(() => ({ screen: GRIDIRON.screen, phase: GRIDIRON.G.phase, stPlay: GRIDIRON.G.stPlay, tick: GRIDIRON.G.tick })),
    guest: await J.evaluate(() => ({ screen: GRIDIRON.screen, phase: GRIDIRON.G.phase, stPlay: GRIDIRON.G.stPlay, tick: GRIDIRON.G.tick })),
  });
  await lockBoth(H);
  await lockBoth(J);
  await until(H, () => GRIDIRON.G && GRIDIRON.G.phase === 'presnap' && GRIDIRON.screen === 'play', 12000, 'host aligned');
  await until(J, () => GRIDIRON.G && GRIDIRON.G.phase === 'presnap' && GRIDIRON.screen === 'play', 12000, 'guest aligned');
  const hostPhase = await H.evaluate(() => ({ screen: GRIDIRON.screen, phase: GRIDIRON.G && GRIDIRON.G.phase, status: GridironNet.st.status }));
  const guestPhase = await J.evaluate(() => ({ screen: GRIDIRON.screen, phase: GRIDIRON.G && GRIDIRON.G.phase, status: GridironNet.st.status }));
  check(hostPhase.status === 'connected' && guestPhase.status === 'connected', 'link still up after both lock in', { hostPhase, guestPhase });
  check(hostPhase.screen === 'play' && guestPhase.screen === 'play', 'both clients reach the field after lock-in', { hostPhase, guestPhase });
  const hostOff = await H.evaluate(() => GRIDIRON.G && GRIDIRON.G.user && GRIDIRON.G.possession === GRIDIRON.G.user.team);
  const snapper = hostOff ? H : J;
  const tick0 = await H.evaluate(() => GRIDIRON.G.tick);
  if (await snapper.evaluate(() => GRIDIRON.G && GRIDIRON.G.phase === 'presnap')) await snapper.keyboard.press('Space');
  await until(H, () => GRIDIRON.G && GRIDIRON.G.tick > tick0 && GRIDIRON.G.phase !== 'presnap', 12000, 'host snap');
  await until(J, () => GRIDIRON.G && GRIDIRON.G.phase !== 'presnap', 12000, 'guest snap');
  const hostLive = await H.evaluate(() => ({ phase: GRIDIRON.G.phase, status: GridironNet.st.status, tick: GRIDIRON.G.tick, screen: GRIDIRON.screen }));
  const guestLive = await J.evaluate(() => ({ phase: GRIDIRON.G.phase, status: GridironNet.st.status, tick: GRIDIRON.G.tick, screen: GRIDIRON.screen }));
  check(hostLive.status === 'connected' && guestLive.status === 'connected', 'link stays up through the snap', { hostLive, guestLive });
  check(hostLive.tick > tick0 && guestLive.phase !== 'presnap', 'both clients leave the pre-snap after the snap', { tick0, hostLive, guestLive });
  await until(H, () => GRIDIRON.screen === 'call' && GRIDIRON.G && GRIDIRON.G.phase === 'select', 25000, 'host call after play');
  await until(J, () => GRIDIRON.screen === 'call' && GRIDIRON.G && GRIDIRON.G.phase === 'select', 25000, 'guest call after play');
  const hostLater = await H.evaluate(() => ({ tick: GRIDIRON.G.tick, z: GRIDIRON.G.players[0] && GRIDIRON.G.players[0].z, status: GridironNet.st.status, screen: GRIDIRON.screen, phase: GRIDIRON.G.phase }));
  const guestLater = await J.evaluate(() => ({ tick: GRIDIRON.G.tick, z: GRIDIRON.G.players[0] && GRIDIRON.G.players[0].z, status: GridironNet.st.status, n: GRIDIRON.G.players.length, screen: GRIDIRON.screen, phase: GRIDIRON.G.phase }));
  check(hostLater.status === 'connected' && guestLater.status === 'connected', 'link stays up through the whistle', { hostLater, guestLater });
  check(hostLater.screen === 'call' && guestLater.screen === 'call', 'both clients return to the call screen after the whistle', { hostLater, guestLater });
  check(Math.abs(guestLater.tick - hostLater.tick) <= 8, 'guest tick follows the host', { hostLater, guestLater });
  check(guestLater.n === 22 && Math.abs(guestLater.z - hostLater.z) < 1.5, 'guest sees the host player positions', { hostLater, guestLater });
  check(H.errs.filter(e => !/WebGL/.test(e)).length === 0 && J.errs.filter(e => !/WebGL/.test(e)).length === 0, 'no page errors');
  await b.close();
  if (fails) { console.log(fails + ' FAILED'); process.exit(1); }
  console.log('MP PASSED');
})().catch(e => { console.error(e); process.exit(1); });
