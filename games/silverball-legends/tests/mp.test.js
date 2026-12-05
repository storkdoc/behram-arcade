/* Silverball Legends: online DUEL test with the in-page PeerJS stand-in (mp/fakepeer.js) and a Node broker
   with simulated latency (mp/broker.js). Checks: no-game message, host waits (unique namespace, slot + backup code),
   join-in-progress, countdown, both duel on the same table, rival ticker, table privacy (only scores/status and
   attacks cross the wire), attacks land (freeze / gremlin / lights-out), shield blocks, host practice is replaced
   by the duel, guest disconnect -> host keeps playing -> a new guest rejoins and resumes, game over -> result.
   Run from the repo root:  python3 -m http.server 8731 &   then
     NODE_PATH=<dir with playwright-core> node games/silverball-legends/tests/mp.test.js   (env: URL CHROME LAT) */
const { chromium } = require('playwright-core'); const fs = require('fs');
const makeBroker = require('./mp/broker');
const broker = makeBroker({ lat: +(process.env.LAT || 40), jit: 10 });
const FAKE = fs.readFileSync(__dirname + '/mp/fakepeer.js', 'utf8');
const URL = process.env.URL || 'http://localhost:8731/games/silverball-legends/';
let fails = 0; const check = (ok, msg, extra) => { if (!ok) fails++; console.log((ok ? '  PASS ' : '  FAIL ') + msg + (extra !== undefined && !ok ? ' ' + JSON.stringify(extra) : '')); };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const pages = [];
  const mk = async name => { const c = await b.newContext({ viewport: { width: 900, height: 600 } }); const p = await c.newPage(); p.name = name; pages.push(p);
    await p.route('**/silverball-legends/peerjs.min.js', r => r.fulfill({ contentType: 'application/javascript', body: FAKE }));
    await p.exposeFunction('__broker', broker.attach(p)); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/404|Failed to load resource/.test(m.text())) p.errs.push(m.text()); });
    await p.goto(URL); await p.waitForFunction(() => window.SBL && SBL.api); await p.evaluate(() => { SBL.render.auto = false; SBL.render.setTier(0); }); return p; };
  const click = (p, sel) => p.click(sel);
  const st = p => p.evaluate(() => ({ scr: SBL.screen, status: SBL.net.st.status, live: !!(SBL.duel && SBL.duel.live), table: SBL.table, mode: SBL.mode }));
  // 1. nobody hosting -> friendly no-game message
  const D = await mk('D'); await click(D, '#bJoin'); await D.waitForFunction(() => SBL.net.st.status === 'nogame' && /NO GAME/.test(document.querySelector('#mpJoin .mpStatus').textContent), null, { timeout: 25000 }).catch(() => {});
  check((await st(D)).status === 'nogame' && /NO GAME IS WAITING/.test(await D.textContent('#mpJoin .mpStatus')), 'join with no host shows the no-game message + TRY AGAIN');
  await click(D, '#mpJoin .back'); await D.context().close();
  // 2. host picks MIDNIGHT MANOR and waits, practising
  const A = await mk('A'); await A.evaluate(() => SBL.api.loadTable('manor', 'attract')); await click(A, '#bDuel');
  await A.waitForFunction(() => SBL.net.st.status === 'waiting' && /CODE/.test(document.querySelector('#mpCode').textContent), null, { timeout: 15000 });
  const ids = [...broker.ids.keys()]; check(ids.length >= 2 && ids.every(i => i.startsWith('behram-sbl-v1-')) && ids.some(i => /slot-1$/.test(i)) && ids.some(i => /code-[A-Z]{5}$/.test(i)), 'host registers slot-1 + a backup code in its own namespace', ids);
  check(/CALL YOUR BUDDY/.test(await A.textContent('#mpHost')) && /BACKUP ROOM CODE/.test(await A.textContent('#mpCode')), 'waiting screen shows the call-your-buddy message and the backup code');
  await click(A, '#practice'); await A.waitForTimeout(300); check((await st(A)).scr === 'play' && !(await st(A)).live, 'host can practise while waiting');
  // 3. guest joins in progress
  const B = await mk('B'); await click(B, '#bJoin');
  await Promise.all([A, B].map(p => p.waitForFunction(() => SBL.screen === 'play' && SBL.duel && SBL.duel.live, null, { timeout: 25000 })));
  const sa = await st(A), sb = await st(B); check(sa.live && sb.live && sa.table === 'manor' && sb.table === 'manor', 'both players are dueling on the host\'s table (MIDNIGHT MANOR) after the countdown', [sa, sb]);
  check(await A.evaluate(() => SBL.game.score === 0 && SBL.game.ball === 1), 'the practice game was replaced by a fresh duel game');
  // 4. rival ticker
  await A.evaluate(() => { SBL.game.score = 123450; }); await B.waitForFunction(() => SBL.rival && SBL.rival.score === 123450, null, { timeout: 5000 }).catch(() => {});
  check(await B.evaluate(() => SBL.rival && SBL.rival.score === 123450 && document.querySelector('#rival').classList.contains('on') && /123,450/.test(document.querySelector('#rivalScore').textContent)), 'guest sees the host\'s live score in the rival ticker');
  // 5. attacks
  await A.evaluate(() => { SBL.charges.push('freeze'); SBL.api.action(); }); await B.waitForFunction(() => SBL.fx.freeze > 0, null, { timeout: 5000 }).catch(() => {});
  check(await B.evaluate(() => SBL.fx.freeze > 0 && SBL.world.flippers.every(f => f.slow < 1)), 'FLIPPER FREEZE lands: guest flippers slowed');
  await B.evaluate(() => { SBL.charges.push('gremlin', 'dark'); SBL.api.action(); SBL.api.action(); }); await A.waitForFunction(() => SBL.fx.gremlin > 0 && SBL.fx.dark > 0, null, { timeout: 5000 }).catch(() => {});
  check(await A.evaluate(() => SBL.fx.gremlin > 0 && SBL.world.magnets.some(m => m.gremlin && m.on) && SBL.fx.dark > 0), 'DRAIN GREMLIN + LIGHTS OUT land on the host');
  await B.evaluate(() => { SBL.shield = 1; }); await A.evaluate(() => { SBL.charges.push('freeze'); SBL.api.action(); }); await B.waitForTimeout(800);
  check(await B.evaluate(() => SBL.shield === 0) && /SHIELD/.test(await A.textContent('#toast')), 'a skill-shot shield blocks the next attack and the attacker is told');
  // 6. privacy: no table state ever crosses the wire
  const keys = await B.evaluate(() => [...new Set(window.__rx.flatMap(r => { const m = JSON.parse(r.raw); return m && typeof m === 'object' ? Object.keys(m) : []; }))]);
  const ok = ['t', 'score', 'ball', 'balls', 'over', 'mb', 'phase', 'k', 'table', 'resume', 'ts', 'v', 'code'];
  check(keys.every(k => ok.includes(k)), 'only scores / status / attacks cross the wire (no ball positions, lamps or playfield)', keys);
  // 7. guest drops -> host keeps playing -> a new guest rejoins and resumes with the old score
  await B.evaluate(() => { SBL.game.score = 777770; SBL.game.ball = 2; }); await A.waitForFunction(() => SBL.duel.guestState && SBL.duel.guestState.score === 777770, null, { timeout: 5000 });
  await B.context().close(); await A.waitForFunction(() => SBL.net.st.status === 'waiting', null, { timeout: 15000 }).catch(() => {});
  check((await st(A)).status === 'waiting' && (await st(A)).scr === 'play' && await A.evaluate(() => !SBL.game.over), 'host keeps playing and listens again after the guest drops');
  const C = await mk('C'); await click(C, '#bJoin'); await C.waitForFunction(() => SBL.screen === 'play' && SBL.duel && SBL.duel.live, null, { timeout: 25000 }).catch(() => {});
  check(await C.evaluate(() => SBL.game && SBL.game.score === 777770 && SBL.game.ball === 2 && SBL.table === 'manor'), 'rejoining guest resumes on ball 2 with the saved score', await C.evaluate(() => [SBL.game.score, SBL.game.ball]));
  // 8. game over -> result
  for (const p of [A, C]) await p.evaluate(() => { SBL.world.balls.length = 0; SBL.game.gameOver(); });
  await Promise.all([A, C].map(p => p.waitForFunction(() => SBL.screen === 'mpResult' || SBL.screen === 'initials', null, { timeout: 15000 }).catch(() => {})));
  for (const p of [A, C]) if ((await st(p)).scr === 'initials') { await p.evaluate(() => { for (let i = 0; i < 3; i++) SBL.api.iniNext(); }); }
  await Promise.all([A, C].map(p => p.waitForFunction(() => SBL.screen === 'mpResult', null, { timeout: 10000 }).catch(() => {})));
  const ra = await A.textContent('#resTitle'), rc = await C.textContent('#resTitle');
  check(ra === 'YOU LOSE' && rc === 'YOU WIN!', 'final result: higher score wins on both screens', [ra, rc]);
  for (const p of pages) if (!p.isClosed()) check(p.errs.length === 0, 'no page errors on ' + p.name, p.errs.slice(0, 3));
  await b.close(); console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
