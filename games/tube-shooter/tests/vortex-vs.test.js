// VORTEX Day 32 (2026-11-28): ONLINE VS. Two players, two places, two tubes. Matchmaking (slot scan, no-game + retry,
// backup code typed on the keyboard), the countdown, privacy (only go/st/surge/over/again cross the wire, never tube
// data), the rival readout, SURGE (a real FUSE CHAIN on the host sends surge flippers into the guest's tube; earned surge
// first cancels incoming surge), game over -> wait -> result, rematch, disconnect. Host on desktop (mouse, keyboard,
// gamepad), guest on an iPhone 14 (touch taps). Uses the in-page PeerJS stand-in (mp/fakepeer.js) + a Node broker with
// simulated latency (mp/broker.js); nothing touches the real PeerJS server.
//   python3 -m http.server 8137   then   NODE_PATH=/path/to/node_modules node games/tube-shooter/tests/vortex-vs.test.js http://localhost:8137
const { chromium, devices } = require('playwright-core'); const fs = require('fs');
const makeBroker = require('./mp/broker');
const BASE = process.argv[2] || 'http://localhost:8137';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const LAT = +(process.env.LAT || 40), JIT = +(process.env.JIT || 10);
const broker = makeBroker({ lat: LAT, jit: JIT });
const FAKE = fs.readFileSync(__dirname + '/mp/fakepeer.js', 'utf8');
let fails = 0; const check = (ok, label) => { console.log((ok ? 'PASS ' : 'FAIL ') + label); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PAD = () => {
  // two windows on one test machine steal focus from each other; real players are on two devices. Keep the game's
  // blur auto-pause out of the way (pausing itself is tested explicitly with P).
  window.addEventListener('blur', e => e.stopImmediatePropagation(), true);
  window.__pad = {};
  const pad = { id: 'Fake pad', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], timestamp: 0,
    get buttons() { return Array.from({ length: 17 }, (_, i) => ({ pressed: !!window.__pad[i], value: window.__pad[i] ? 1 : 0 })); } };
  navigator.getGamepads = () => [window.__padOn ? pad : null, null, null, null];
};
(async () => {
  const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows'] });
  const all = [];
  const mk = async (name, phone) => {
    const c = await b.newContext(phone ? { ...devices['iPhone 14'] } : { viewport: { width: 1280, height: 800 } });
    await c.addInitScript(PAD);
    const p = await c.newPage(); p.name = name; all.push(p);
    await p.route('**/tube-shooter/peerjs.min.js', r => r.fulfill({ contentType: 'application/javascript', body: FAKE }));
    await p.route(/textdb\.dev|ntfy\.sh/, r => r.abort());
    await p.exposeFunction('__broker', broker.attach(p));
    p.errs = []; p.on('console', m => { if (m.type() === 'error' && !/textdb|ntfy|ERR_FAILED/.test(m.text())) p.errs.push(m.text()); }); p.on('pageerror', e => p.errs.push('PAGEERR ' + e.message));
    await p.goto(BASE + '/games/tube-shooter/?ss=1', { waitUntil: 'load' }); await p.waitForFunction(() => window.VORTEX); await sleep(400);
    return p;
  };
  const D = p => p.evaluate(() => VORTEX.duel());
  const panel = p => p.evaluate(() => { const e = document.getElementById('vsui'); return e && e.classList.contains('on') ? e.innerText.toUpperCase().replace(/\s+/g, ' ') : ''; });
  const waitUi = (p, ui, ms = 15000) => p.waitForFunction(u => VORTEX.duel() && VORTEX.duel().ui === u, ui, { timeout: ms });

  console.log('== MENU');
  const H = await mk('H(desktop)');
  await H.waitForSelector('#vsbtns button', { state: 'visible', timeout: 10000 }).catch(() => {});
  const mb = await H.evaluate(() => [...document.querySelectorAll('#vsbtns button')].map(b => ({ t: b.textContent, vis: b.getBoundingClientRect().width > 0 && getComputedStyle(document.getElementById('vsbtns')).display !== 'none' })));
  check(mb.length === 2 && mb.every(x => x.vis) && mb[0].t === 'TWO-PLAYER GAME (ONLINE)' && mb[1].t === 'JOIN TWO-PLAYER GAME IN PROGRESS', 'attract screen shows TWO-PLAYER GAME (ONLINE) + JOIN TWO-PLAYER GAME IN PROGRESS, no local 2P: ' + mb.map(x => x.t).join(' | '));

  console.log('== MATCHMAKING');
  await H.click('#vsbtns button[data-a="host"]');   // mouse
  await H.waitForFunction(() => VORTEX.duel() && VORTEX.duel().net.status === 'waiting', null, { timeout: 15000 });
  const hd = await D(H), ht = await panel(H);
  check(hd.ui === 'hostwait' && hd.net.slot === 1 && ht.includes(hd.net.code) && /JOIN TWO-PLAYER GAME IN PROGRESS/.test(ht), 'host (mouse click) waits on slot 1, tells the rival what to pick and shows the backup code ' + hd.net.code);
  const st0 = await H.evaluate(() => VORTEX.state.state); check(st0 === 'attract', 'host is not dropped into a solo game while waiting');
  const G = await mk('G(iPhone)', true);
  const gb = await G.locator('#vsbtns button[data-a="join"]').boundingBox();
  check(!!gb && gb.y > 0 && gb.y + gb.height < 844, 'iPhone: JOIN button on screen ' + JSON.stringify(gb && { y: Math.round(gb.y), h: Math.round(gb.height) }));
  await G.tap('#vsbtns button[data-a="join"]');   // touch
  await G.waitForFunction(() => VORTEX.duel() && VORTEX.duel().net.status === 'connected', null, { timeout: 20000 });
  await waitUi(G, 'ready', 8000).catch(() => {});
  const rt = await panel(G);
  await Promise.all([H, G].map(p => p.evaluate(() => { window.__noWarp = true; window.__noPups = true; VORTEX.setInvincible(true); VORTEX.setAuto(false); })));
  const gd = await D(G); check(gd.net.slot === 1 && gd.net.code === hd.net.code, 'guest (touch tap) found the waiting host by slot scan, no code typed');
  { const ids = [...new Set(broker.log.filter(l => l[0] === 'reg').map(l => l[1]))].filter(k => /^behram-/.test(k)); check(ids.length > 0 && ids.every(k => k.startsWith('behram-vtx-v1-')), 'own PeerJS namespace behram-vtx-v1-*: ' + ids.slice(0, 3).join(',')); }
  // no game waiting -> retry / code path (keyboard)
  const J = await mk('J(desktop)');
  await J.keyboard.press('KeyJ');
  await waitUi(J, 'nogame', 20000).catch(() => {});
  const jd = await D(J); check(jd && jd.ui === 'nogame' && jd.acts.includes('RETRY') && jd.acts.includes('ENTER CODE INSTEAD'), 'J key -> "no game waiting" offers RETRY + ENTER CODE INSTEAD: ' + (jd && jd.acts.join('|')));
  const H2 = await mk('H2(pad)');
  await H2.evaluate(() => { window.__padOn = true; window.__pad[4] = true; }); await H2.waitForFunction(() => VORTEX.duel(), null, { timeout: 20000 }).catch(() => {}); await H2.evaluate(() => { window.__pad[4] = false; });
  await H2.waitForFunction(() => VORTEX.duel() && VORTEX.duel().net.status === 'waiting', null, { timeout: 15000 }).catch(() => {});
  const h2 = await D(H2); if (!h2 || h2.net.status !== 'waiting') console.log('debug H2', JSON.stringify(h2), await H2.evaluate(() => ({ s: VORTEX.state.state, pads: navigator.getGamepads().filter(Boolean).length }))); check(h2.ui === 'hostwait' && h2.role === 'host', 'gamepad LB on the attract screen hosts a game (slot ' + h2.net.slot + ')');
  await J.evaluate(() => VORTEX.duelAct('ENTER CODE INSTEAD')); await sleep(150);
  await J.focus('#vscode'); await J.keyboard.type(h2.net.code.toLowerCase()); await J.keyboard.press('Enter');
  await J.waitForFunction(() => VORTEX.duel() && VORTEX.duel().net.status === 'connected', null, { timeout: 15000 }).then(() => check(true, 'backup code typed on the keyboard joins host 2'), () => check(false, 'code join failed'));
  await J.close(); await H2.close();

  console.log('== VERSUS  (fake link: ' + LAT + ' ms one-way + up to ' + JIT + ' ms jitter)');
  check(/RIVAL CONNECTED/.test(rt), 'both sides got the countdown (guest panel: RIVAL CONNECTED)');
  check(/SURGE/.test(rt) && /HIGHER SCORE WINS/.test(rt), 'countdown explains the duel (higher score wins, surges)');
  const okPlay = await Promise.all([H, G].map(p => p.waitForFunction(() => VORTEX.duel().ui === 'play' && VORTEX.state.state === 'play', null, { timeout: 20000 }).then(() => true, () => false)));
  if (!okPlay.every(Boolean)) console.log('debug', JSON.stringify(await Promise.all([H, G].map(p => p.evaluate(() => ({ ui: VORTEX.duel().ui, s: VORTEX.state.state, paused: VORTEX.state.paused, cd: 0, hidden: document.hidden, fps: VORTEX.fps() }))))), JSON.stringify(all.map(p => p.name + ': ' + p.errs.slice(0, 3).join(' ;; '))));
  check(okPlay.every(Boolean), 'both sides start playing after the countdown');
  await Promise.all([H, G].map(p => p.evaluate(() => { window.__noWarp = true; window.__noPups = true; VORTEX.setInvincible(true); VORTEX.setAuto(false); })));
  const lv = await Promise.all([H, G].map(p => p.evaluate(() => VORTEX.state.level)));
  check(lv[0] === lv[1], 'both start on the same level (' + lv + ')');
  const g0 = await G.evaluate(() => VORTEX.state.pos);
  await H.keyboard.down('ArrowRight'); await sleep(500); await H.keyboard.up('ArrowRight');
  const g1 = await G.evaluate(() => VORTEX.state.pos);
  check(g0 === g1, 'tubes are independent: host steered, guest claw did not move');
  await sleep(900);
  const rv = (await D(G)).rival, hs = await H.evaluate(() => ({ sc: VORTEX.score(), L: VORTEX.state.level, lv: VORTEX.state.lives }));
  check(rv.L === hs.L && rv.lv === hs.lv && Math.abs(rv.sc - hs.sc) <= 2000, 'guest\u2019s rival readout tracks the host (L' + rv.L + ', lives ' + rv.lv + ', score ' + rv.sc + '/' + hs.sc + ')');
  // SURGE by a real FUSE CHAIN on the host: fuseball mid-hop in the claw's lane with two flippers beside it, real Space
  await H.evaluate(() => {
    const V = VORTEX; V.freeze(true); for (const e of V.enemyList()) V.setEnemy(e.id, { dead: true }); V.emptyField(); V.setLane(3, 0); V.setAuto(false); V.step(1 / 60);
    const pl = V.playerLane(), n = V.webInfo().n, w = l => (l + n) % n, pins = window.__pins = [];
    const put = (t, o) => { const id = V.spawn(t, o.lane, o.z); V.setEnemy(id, o); pins.push({ id, o }); return id; };
    window.__f = put('fuseball', { rail: pl, lane: pl, z: 0.4, atRim: false, jumping: true, jdir: 1, jt: 0.5, jumpDur: 30, mdir: -1, spawnT: 1 });
    put('flipper', { lane: w(pl + 1), z: 0.42, flipping: false, pause: 9, spMul: 0, spawnT: 1, charge: 0 });
    put('flipper', { lane: w(pl - 1), z: 0.36, flipping: false, pause: 9, spMul: 0, spawnT: 1, charge: 0 });
    window.__pin = () => { for (const p of window.__pins) V.setEnemy(p.id, p.o); };
  });
  await H.keyboard.down('Space');
  for (let i = 0; i < 40; i++) { if (await H.evaluate(() => !VORTEX.enemyList().some(e => e.id === window.__f))) break; await H.evaluate(() => { window.__pin(); VORTEX.step(1 / 60); }); await sleep(20); }
  await H.keyboard.up('Space');
  const hc = await H.evaluate(() => ({ c: VORTEX.fuseChain(), d: VORTEX.duel(), m: VORTEX.messages() }));
  check(hc.c.n >= 1 && hc.d.sent === 2 && hc.d.why.chain === 2 && hc.m.some(t => /SURGE SENT x2/.test(t)), 'host FUSE CHAIN x' + (hc.c.last && hc.c.last.n) + ' (real Space) sends SURGE x2 (sent ' + hc.d.sent + ')');
  await H.evaluate(() => { VORTEX.emptyField(); VORTEX.freeze(false); });
  await G.waitForFunction(() => VORTEX.duel().recv >= 2, null, { timeout: 5000 }).catch(() => {});
  const gp = await G.evaluate(() => ({ d: VORTEX.duel(), m: VORTEX.messages() }));
  check(gp.d.recv === 2 && gp.d.pend.length === 1 && gp.d.pend[0].n === 2 && gp.m.some(t => /SURGE INCOMING x2/.test(t)), 'guest is warned: SURGE INCOMING x2, pending ' + JSON.stringify(gp.d.pend));
  await G.waitForFunction(() => VORTEX.duel().landed >= 2, null, { timeout: 30000 }).catch(() => {});
  const gl = await G.evaluate(() => ({ d: VORTEX.duel(), ids: VORTEX.surgeIds(), s: VORTEX.state.state, p: VORTEX.state.paused, f: window.__freeze, lv: VORTEX.state.lives }));
  if (gl.d.landed !== 2) console.log('debug G', JSON.stringify({ s: gl.s, p: gl.p, f: gl.f, lv: gl.lv, over: gl.d.over, pend: gl.d.pend, ui: gl.d.ui }));
  check(gl.d.landed === 2 && gl.d.surgeLive + gl.d.surgePool === 2 && gl.d.pend.length === 0 && gl.d.surgeLive >= 1, 'after the warning 2 surge flippers climb into the guest\u2019s tube (live ' + gl.d.surgeLive + ', queued ' + gl.d.surgePool + ')');
  // COUNTER: guest gets 3 incoming, earns 2 (cancels 2), earns 2 more (cancels the last 1, sends 1)
  const hr0 = (await D(H)).recv;
  await H.evaluate(() => VORTEX.duelEarn(3, 'test'));
  await G.waitForFunction(() => VORTEX.duel().pend.reduce((a, p) => a + p.n, 0) === 3, null, { timeout: 5000 }).catch(() => {});
  await G.evaluate(() => VORTEX.freeze(true));   // hold the warning timer still while we counter
  const c1 = await G.evaluate(() => { VORTEX.duelEarn(2, 'test'); return VORTEX.duel(); });
  const c2 = await G.evaluate(() => { VORTEX.duelEarn(2, 'test'); return { d: VORTEX.duel(), m: VORTEX.messages() }; });
  await G.evaluate(() => VORTEX.freeze(false));
  check(c1.countered === 2 && c1.pend.reduce((a, p) => a + p.n, 0) === 1 && c1.sent === 0, 'earned surge cancels incoming first: COUNTERED 2, 1 still coming, nothing sent');
  check(c2.d.countered === 3 && c2.d.pend.length === 0 && c2.d.sent === 1 && c2.m.some(t => /COUNTERED 1/.test(t)), 'next 2: counters the last 1 and sends 1');
  await H.waitForFunction(r => VORTEX.duel().recv === r + 1, hr0, { timeout: 5000 }).then(() => check(true, 'host received exactly the 1 left over'), () => check(false, 'host recv wrong'));
  // privacy
  const rx = (await Promise.all([H, G].map(p => p.evaluate(() => window.__rx.map(m => m.raw))))).flat();
  const types = new Set(rx.map(r => JSON.parse(r).t)); console.log('message types seen', [...types].join(','), 'count', rx.length);
  const NETCTL = ['claim', 'avail', 'welcome', 'ping', 'pong', 'hello', 'bye', 'busy'];
  check([...types].every(t => ['go', 'st', 'surge', 'over', 'again'].includes(t) || NETCTL.includes(t)), 'only go/st/surge/over/again (plus link handshake/ping) cross the wire');
  check(rx.filter(r => /enem|spike|lane|"pos"|shot|mine|"z"|web/.test(r) || r.length > 100).length === 0, 'no tube data (enemies, spikes, lanes, shots, positions) is ever sent');
  // HUD shows the rival readout on canvas (vector font: count the RIVAL text via the hook instead of pixels)
  const hud = await G.evaluate(() => { const d = VORTEX.duel(); return d.ui === 'play' && d.rival.ph !== ''; }); check(hud, 'guest has a live rival readout during play');
  // pause in a duel: LEAVE MATCH available; resume with the gamepad
  await H.evaluate(() => VORTEX.setPaused(false)); await H.keyboard.press('KeyP'); await H.waitForFunction(() => { const d = VORTEX.duel(); return d && d.acts.join('|') === 'RESUME|LEAVE MATCH'; }, null, { timeout: 8000 }).catch(() => {});
  const pa = await D(H); check(pa.acts.join('|') === 'RESUME|LEAVE MATCH', 'pause in a duel offers RESUME / LEAVE MATCH');
  await H.evaluate(() => { window.__padOn = true; window.__pad[0] = true; }); await H.waitForFunction(() => !VORTEX.state.paused, null, { timeout: 4000 }).catch(() => {}); await H.evaluate(() => { window.__pad[0] = false; }); await sleep(150);
  check(!(await H.evaluate(() => VORTEX.state.paused)), 'gamepad A on RESUME resumes');
  // game over: host first (lower score), guest keeps playing
  await H.evaluate(() => { VORTEX.setInvincible(false); });
  await G.evaluate(() => { VORTEX.duelConst; });
  // last life only (slow headless frames under load made a 3-life wipe out-wait the loop); FIRE / ENTER TO GO ON (accepted after 1.2 s of game-over time; slow headless frames, so keep pressing)
  const goOn = async p => { for (let i = 0; i < 40; i++) { if (await p.evaluate(() => VORTEX.duel().ui !== 'play')) return; await p.keyboard.press('Enter'); await sleep(500); } };
  const killAll = p => p.evaluate(async () => { VORTEX.setLives(1); for (let i = 0; i < 200 && VORTEX.state.state !== 'gameover'; i++) { VORTEX.setPaused(false); if (VORTEX.state.state === 'play') VORTEX.addEShot(VORTEX.playerLane(), 0.02); await new Promise(r => setTimeout(r, 600)); } return VORTEX.state.state; });
  const hk = await killAll(H); check(hk === 'gameover', 'host loses all lives (' + hk + ')');
  await G.waitForFunction(() => VORTEX.duel().rivalOver, null, { timeout: 6000 }).then(() => check(true, 'guest is told the host is out'), () => check(false, 'guest never saw rival over'));
  await goOn(H);
  await waitUi(H, 'wait', 9000).then(() => check(true, 'host (out first) waits for the rival: no initials, no continue'), () => check(false, 'host did not reach wait'));
  const hw = await panel(H); check(/RIVAL STILL PLAYING/.test(hw), 'wait panel shows the rival still playing');
  await G.evaluate(() => VORTEX.setInvincible(false));
  const gk = await killAll(G); check(gk === 'gameover', 'guest loses all lives');
  await sleep(1400); await G.tap('canvas').catch(() => {}); await goOn(G);
  await Promise.all([H, G].map(p => waitUi(p, 'end', 12000).catch(() => {})));
  const res = await Promise.all([H, G].map(p => panel(p)));
  const rs = res.map(r => (r.match(/YOU WIN!|RIVAL WINS|A TIE!/) || ['?'])[0]); console.log('results:', rs.join(' / '));
  check(rs.every(r => r !== '?') && ((rs[0] === 'YOU WIN!') !== (rs[1] === 'YOU WIN!') || rs.every(r => r === 'A TIE!')), 'both see consistent results');
  const sc = await Promise.all([H, G].map(p => p.evaluate(() => ({ me: VORTEX.score(), d: VORTEX.duel() }))));
  check(sc[0].d.rival.sc === sc[1].me && sc[1].d.rival.sc === sc[0].me, 'final scores agree on both sides (' + sc[0].me + ' vs ' + sc[1].me + ')');
  check(/SURGE SENT/.test(res[0]), 'result shows surge sent / countered / taken');
  await H.evaluate(() => VORTEX.duelAct('REMATCH')); await sleep(250); await G.tap('#vsui button[data-i="0"]');
  await Promise.all([H, G].map(p => p.waitForFunction(() => VORTEX.duel().ui === 'play' && VORTEX.state.state !== 'gameover' && VORTEX.score() === 0 && VORTEX.duel().sent === 0, null, { timeout: 15000 })))
    .then(() => check(true, 'rematch (host hook + guest touch tap): both back in a fresh duel'), () => check(false, 'rematch failed'));

  console.log('== DISCONNECT'); await G.close();
  await H.waitForFunction(() => VORTEX.duel().rivalLeft, null, { timeout: 15000 }).then(() => check(true, 'host notices the rival left and plays on'), () => check(false, 'host never noticed disconnect'));
  const hm = await H.evaluate(() => VORTEX.messages()); check(hm.some(t => /RIVAL DISCONNECTED/.test(t)), 'banner: RIVAL DISCONNECTED: PLAY ON');
  const ghost = await H.evaluate(() => { const s0 = VORTEX.duel().sent; const r = VORTEX.duelEarn(2, 'test'); return { s0, s1: VORTEX.duel().sent, r, m: VORTEX.messages() }; });
  check(ghost.s1 === ghost.s0 && !ghost.m.some(t => /SURGE SENT/.test(t)), 'after the rival left, earned surge is not counted or announced as SURGE SENT ' + JSON.stringify({ s0: ghost.s0, s1: ghost.s1 }));
  await H.evaluate(() => { window.__noWarp = true; VORTEX.setInvincible(false); });
  await killAll(H); await sleep(1400); await H.keyboard.press('Enter');
  await waitUi(H, 'end', 9000).catch(() => {});
  const ed = await D(H), et = await panel(H);
  check(ed.ui === 'end' && /YOUR RIVAL LEFT/.test(et) && ed.acts.includes('MENU') && !ed.acts.some(a => /REMATCH/.test(a)), 'result says the rival left, offers MENU, no rematch');
  await H.evaluate(() => VORTEX.duelAct('MENU')); await sleep(200);
  const back = await H.evaluate(() => ({ d: VORTEX.duel(), s: VORTEX.state.state, menu: document.body.classList.contains('vsmenu') }));
  check(back.d === null && back.s === 'attract' && back.menu, 'MENU returns to the attract screen with the VS buttons');
  const errs = all.flatMap(p => p.errs.map(e => p.name + ': ' + e)); check(errs.length === 0, 'no console errors on any page ' + JSON.stringify(errs.slice(0, 5)));
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
