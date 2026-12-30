/* Online two-client test using the PeerJS stand-in. */
const { chromium } = require('playwright-core');
const fs = require('fs');
const makeBroker = require('./mp/broker.cjs');
const broker = makeBroker({ lat: 30, jit: 8 });
const FAKE = fs.readFileSync(__dirname + '/mp/fakepeer.js', 'utf8');
const URL = process.env.URL || 'http://localhost:8080/games/alexs-gridiron/';
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log(ok ? '  PASS' : '  FAIL', msg); };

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
  // hold the link past the heartbeat window
  await H.waitForTimeout(2500);
  check(await H.evaluate(() => GridironNet.st.status === 'connected') && await J.evaluate(() => GridironNet.st.status === 'connected'), 'link stays up');
  check(H.errs.filter(e => !/WebGL/.test(e)).length === 0 && J.errs.filter(e => !/WebGL/.test(e)).length === 0, 'no page errors');
  await b.close();
  if (fails) { console.log(fails + ' FAILED'); process.exit(1); }
  console.log('MP PASSED');
})().catch(e => { console.error(e); process.exit(1); });
