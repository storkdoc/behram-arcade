// Jaxon's Blockworld: online two-player test with the in-page PeerJS stand-in (mp/fakepeer.js) + Node broker (mp/broker.js).
// Covers: menus, slot matchmaking (no code), join in progress (world diffs), block sync both ways + host conflict resolution,
// avatar sync both ways, drops / trading, co-op shared quest + co-op win, Diamond Race win conditions, disconnect + rejoin.
// Run from repo root with a static server:  NODE_PATH=<playwright> node games/jaxons-blockworld/tests/mp.test.mjs [base]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const fs = require('fs');
const makeBroker = require('./mp/broker');
const broker = makeBroker({ lat: +(process.env.LAT || 30), jit: +(process.env.JIT || 5) });
const FAKE = fs.readFileSync(new URL('./mp/fakepeer.js', import.meta.url), 'utf8');
const base = process.argv[2] || 'http://127.0.0.1:8792';
let fails = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fails++; };
const say = (...a) => console.log(...a);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const mk = async (name, opts = {}) => {
  const c = await browser.newContext({ viewport: opts.viewport || { width: 1100, height: 680 }, ...(opts.device || {}) }); const p = await c.newPage(); p.name = name;
  await p.route('**/jaxons-blockworld/peerjs.min.js', r => r.fulfill({ contentType: 'application/javascript', body: FAKE }));
  await p.exposeFunction('__broker', broker.attach(p));
  p.errs = []; p.on('pageerror', e => p.errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); });
  await p.goto(base + '/games/jaxons-blockworld/'); await p.waitForTimeout(300);
  return p;
};
const W = (p, fn, a) => p.evaluate(fn, a);
const mp = p => W(p, () => { const S = JB.MP.S; return { on: S.on, role: S.role, mode: S.mode, linked: S.linked, over: S.over, mine: S.mine, net: Net.st.status, slot: Net.st.slot, code: Net.st.code, playing: !!(JB.G && JB.G.playing) }; });
async function hostUp(p, mode) {
  await p.click('#bTwo'); await p.click(mode === 'race' ? '#bRace' : '#bCoop');
  await p.waitForFunction(() => Net.st.status === 'waiting', null, { timeout: 15000 });
}
async function hostPlay(p) { await p.click('#mpHostPlay'); await p.waitForFunction(() => JB.ready && JB.G && JB.G.playing, null, { timeout: 180000 }); }
async function join(p) { await p.click('#bJoin'); }

say('== MENU');
const A = await mk('A');
const btns = await W(A, () => [...document.querySelectorAll('#title button')].map(b => b.textContent.trim()));
ok(btns.includes('👥 TWO-PLAYER (ONLINE)') && btns.includes('JOIN TWO-PLAYER GAME IN PROGRESS') && btns.includes('▶ NEW QUEST'), 'title has TWO-PLAYER (ONLINE) + JOIN TWO-PLAYER GAME IN PROGRESS beside the solo buttons');
await A.click('#bTwo');
ok(await W(A, () => document.getElementById('mpMode').classList.contains('on') && !!document.getElementById('bCoop') && !!document.getElementById('bRace')), 'TWO-PLAYER opens the mode choice: CO-OP QUEST / DIAMOND RACE');
await A.click('#bModeBack');

say('== HOST STARTS CO-OP, PLAYS WHILE WAITING');
await hostUp(A, 'coop');
const ha = await mp(A); say('  host', ha);
ok(ha.slot === 1 && /^[A-Z]{5}$/.test(ha.code), 'host takes slot 1 and gets a backup code ' + ha.code);
ok((await W(A, () => document.getElementById('mpHost').innerText)).includes('Call your buddy'), 'host waiting panel shows the call-your-buddy message');
await hostPlay(A);
// host changes the world before the guest joins
const edit1 = await W(A, () => { const p = JB.player.pos, x = Math.floor(p.x) + 2, z = Math.floor(p.z), y = JB.world.topY(x, z); JB.world.set(x, y + 1, z, JB.B.BRICK); JB.world.set(x, y + 2, z, JB.B.BRICK); return [x, y + 1, z]; });
const seedA = await W(A, () => JB.G.seed);

say('== GUEST JOINS IN PROGRESS (no code)');
const Bp = await mk('B');
await join(Bp);
await Bp.waitForFunction(() => JB.ready && JB.G && JB.G.playing && JB.MP.S.linked, null, { timeout: 180000 });
await A.waitForFunction(() => JB.MP.S.linked, null, { timeout: 20000 });
const gb = await mp(Bp); say('  guest', gb);
ok(gb.role === 'guest' && gb.slot === 1, 'guest found the waiting host by slot scan');
ok((await W(Bp, () => JB.G.seed)) === seedA, 'guest loaded the host world seed ' + seedA);
ok((await W(Bp, ([x, y, z]) => JB.world.get(x, y, z) === JB.B.BRICK && JB.world.get(x, y + 1, z) === JB.B.BRICK, edit1)), 'join in progress: guest received the host\'s earlier block edits');
{ const ids = [...broker.ids.keys()].filter(k => /^behram-/.test(k)); ok(ids.every(k => k.startsWith('behram-jbw-v1-')), 'own PeerJS namespace behram-jbw-v1-*'); }

say('== BLOCK SYNC');
const e2 = await W(A, () => { const p = JB.player.pos, x = Math.floor(p.x) - 2, z = Math.floor(p.z) + 1, y = JB.world.topY(x, z); JB.world.set(x, y + 1, z, JB.B.PLANKS); return [x, y + 1, z]; });
await Bp.waitForFunction(([x, y, z]) => JB.world.get(x, y, z) === JB.B.PLANKS, e2, { timeout: 10000 }).then(() => ok(true, 'host edit -> guest sees it'), () => ok(false, 'host edit -> guest sees it'));
const e3 = await W(Bp, () => { const p = JB.player.pos, x = Math.floor(p.x) + 3, z = Math.floor(p.z) + 3, y = JB.world.topY(x, z); JB.breakAt(x, y, z); return [x, y, z, JB.world.get(x, y, z)]; });
await A.waitForFunction(([x, y, z]) => JB.world.get(x, y, z) === 0, e3, { timeout: 10000 }).then(() => ok(true, 'guest break -> host applies it (host authoritative)'), () => ok(false, 'guest break -> host applies it'));
// conflict: guest thinks a cell is stone and breaks it, but host already changed it to brick
const cf = await W(A, () => { const p = JB.player.pos, x = Math.floor(p.x) + 4, z = Math.floor(p.z) - 3, y = JB.world.topY(x, z) + 3; JB.world.set(x, y, z, JB.B.BRICK); return [x, y, z]; });
await Bp.waitForFunction(([x, y, z]) => JB.world.get(x, y, z) === JB.B.BRICK, cf, { timeout: 10000 });
await W(Bp, ([x, y, z]) => { Net.send({ t: 'act', k: 'brk', x, y, z, was: JB.B.STONE, hv: 1 }); }, cf);
await Bp.waitForTimeout(800);
ok(await W(A, ([x, y, z]) => JB.world.get(x, y, z) === JB.B.BRICK, cf) && await W(Bp, ([x, y, z]) => JB.world.get(x, y, z) === JB.B.BRICK, cf), 'conflict: stale guest break rejected, host state (brick) kept on both');

say('== AVATAR SYNC');
await W(A, () => { const p = JB.player; p.pos.x += 3; p.yaw = 1.0; });
const apos = await W(A, () => JB.player.pos.toArray());
await Bp.waitForFunction((ap) => { const o = JB.MP.S.other; return o && o.buf.length && Math.hypot(o.pos.x - ap[0], o.pos.z - ap[2]) < 0.3 && o.m.root.visible; }, apos, { timeout: 10000 }).then(() => ok(true, 'guest sees Jaxon\'s avatar at the host position'), () => ok(false, 'guest sees Jaxon avatar'));
await W(Bp, () => { const p = JB.player; p.pos.z += 2.5; p.yaw = -0.7; });
const bpos = await W(Bp, () => JB.player.pos.toArray());
await A.waitForFunction((bp) => { const o = JB.MP.S.other; return o && o.buf.length && Math.hypot(o.pos.x - bp[0], o.pos.z - bp[2]) < 0.3 && o.m.root.visible; }, bpos, { timeout: 10000 }).then(() => ok(true, 'host sees Riley\'s avatar at the guest position'), () => ok(false, 'host sees Riley avatar'));
ok((await W(Bp, () => JB.MP.S.other.kind)) === 'jaxon' && (await W(A, () => JB.MP.S.other.kind)) === 'riley', 'avatars: host is Jaxon, guest is Riley');
ok(await W(A, () => JB.G.cam === 'first') && await W(Bp, () => JB.G.cam === 'first'), 'each device is in its own first-person view');

say('== TRADE / DROP ITEMS');
await W(A, (bp) => { JB.player.pos.set(bp[0] + 1.6, bp[1], bp[2]); JB.look(Math.PI / 2, -0.3); }, bpos); // stand beside Riley (-x of Jaxon) and look toward her
await W(A, () => { JB.give(JB.B.PLANKS, 5); const i = JB.G.inv.findIndex(s => s && s.id === JB.B.PLANKS); JB.G.sel = i; });
const before = await W(Bp, () => JB.countOf(JB.B.PLANKS));
await A.keyboard.press('KeyG');
await Bp.waitForFunction((b) => JB.countOf(JB.B.PLANKS) > b, before, { timeout: 15000 }).then(async () => ok(true, 'host dropped planks (G) and the guest picked them up (' + before + ' -> ' + await W(Bp, () => JB.countOf(JB.B.PLANKS)) + ')'), async () => ok(false, 'drop/trade to guest ' + JSON.stringify({ hostDrops: await W(A, () => JB.drops()), riley: await W(A, () => JB.MP.S.other.pos.toArray()), guest: await W(Bp, () => JB.player.pos.toArray()) })));

say('== CO-OP SHARED QUEST + WIN');
await W(Bp, () => { JB.G.qc.logs = (JB.G.qc.logs || 0) + 3; });
await A.waitForFunction(() => { const S = JB.MP.S; return (S.guestQc.logs || 0) >= 3; }, null, { timeout: 10000 }).then(() => ok(true, 'guest quest progress reported to host'), () => ok(false, 'guest quest progress to host'));
await A.waitForFunction(() => JB.G.quest >= 1, null, { timeout: 10000 }).then(() => ok(true, 'co-op: guest\'s 3 logs advanced the shared quest on the host'), async () => ok(false, 'shared quest advance ' + JSON.stringify(await W(A, () => ({ q: JB.G.quest, qc: JB.G.qc, self: JB.MP.S.selfQc, gq: JB.MP.S.guestQc, last: JB.MP.S.lastShown, seen: JB.MP.S.guestSeen })))));
await Bp.waitForFunction(() => JB.G.quest >= 1, null, { timeout: 10000 }).then(() => ok(true, 'co-op: guest sees the shared quest advanced'), () => ok(false, 'guest shared quest'));
await W(A, () => { const p = JB.player.pos; const x = Math.floor(p.x), z = Math.floor(p.z) + 5, y = JB.world.topY(x, z) + 1; JB.world.set(x, y, z, JB.B.BEACON); JB.G.inv[JB.G.sel] = { id: JB.B.BEACON, n: 1 }; });
await W(A, () => { const p = JB.player.pos; const x = Math.floor(p.x), z = Math.floor(p.z) + 5, y = JB.world.topY(x, z) + 1; /* beacon placed by host */ });
await W(A, () => JB.MP.coopWin());
await Bp.waitForFunction(() => JB.MP.S.over === 'both', null, { timeout: 10000 }).then(() => ok(true, 'co-op win: both players get BEACON LIT together'), () => ok(false, 'co-op win synced'));
ok(await W(Bp, () => document.getElementById('mpEnd').classList.contains('on') && document.getElementById('mpEndTitle').textContent === 'BEACON LIT!'), 'guest sees the co-op result screen ' + JSON.stringify(await W(Bp, () => ({ on: [...document.querySelectorAll('.scr.on')].map(s => s.id), t: document.getElementById('mpEndTitle').textContent }))));

say('== DISCONNECT + REJOIN');
await Bp.close();
await A.waitForFunction(() => !JB.MP.S.linked, null, { timeout: 20000 }).then(() => ok(true, 'host noticed the guest left'), () => ok(false, 'host noticed disconnect'));
ok(await W(A, () => JB.G.playing && !JB.G.paused), 'host keeps playing solo after the guest disconnects ' + JSON.stringify(await W(A, () => ({ playing: JB.G.playing, paused: JB.G.paused, on: [...document.querySelectorAll('.scr.on')].map(s => s.id) }))));
await A.waitForFunction(() => Net.st.status === 'waiting', null, { timeout: 10000 }).then(() => ok(true, 'host is listening again for a rejoin'), () => ok(false, 'host relisten'));
const editsBefore = await W(A, () => JB.world.edits.size);
const C = await mk('C');
await join(C);
await C.waitForFunction(() => JB.ready && JB.G && JB.G.playing && JB.MP.S.linked, null, { timeout: 180000 }).then(() => ok(true, 'guest rejoined the game in progress'), () => ok(false, 'guest rejoin'));
ok((await W(C, ([x, y, z]) => JB.world.get(x, y, z) === JB.B.PLANKS, e2)) && (await W(C, ([x, y, z]) => JB.world.get(x, y, z) === JB.B.BRICK, edit1)), 'rejoining guest got the current world diffs (' + editsBefore + ' edits on host)');

say('== DIAMOND RACE');
const D = await mk('D'), E = await mk('E');
await A.close(); await C.close(); // free slot 1
await hostUp(D, 'race'); await hostPlay(D); await join(E);
await E.waitForFunction(() => JB.ready && JB.G && JB.G.playing && JB.MP.S.linked, null, { timeout: 180000 });
ok((await mp(E)).mode === 'race', 'guest joined a DIAMOND RACE');
ok((await W(D, () => document.querySelector('#quest .qh').textContent)).includes('DIAMOND RACE'), 'race panel shown');
// find diamond ore positions deep
const dia = await W(D, () => { const w = JB.world, out = []; for (let y = 2; y < 15 && out.length < 8; y++) for (let z = 10; z < 180 && out.length < 8; z++) for (let x = 10; x < 180 && out.length < 8; x++) if (w.get(x, y, z) === JB.B.DIAMOND_ORE) out.push([x, y, z]); return out; });
say('  diamond ores', dia.length);
await W(D, () => { JB.G.inv[JB.G.sel] = { id: JB.I.IRON_PICK, n: 1 }; });
for (let i = 0; i < 5; i++) await W(D, (c) => JB.breakAt(c[0], c[1], c[2]), dia[i]);
await D.waitForFunction(() => JB.MP.S.over === 'h', null, { timeout: 10000 }).then(() => ok(true, 'race: host mined 5 diamonds -> host wins'), async () => ok(false, 'race host 5 diamonds win: ' + JSON.stringify((await mp(D)).mine)));
await E.waitForFunction(() => JB.MP.S.over === 'h', null, { timeout: 10000 }).then(() => ok(true, 'race: guest sees JAXON WINS'), () => ok(false, 'race result to guest'));
ok((await W(E, () => document.getElementById('mpEndTitle').textContent)).includes('JAXON WINS'), 'guest result title: ' + await W(E, () => document.getElementById('mpEndTitle').textContent));

const F = await mk('F'), Gg = await mk('G');
await hostUp(F, 'race'); await hostPlay(F); await join(Gg);
await Gg.waitForFunction(() => JB.ready && JB.G && JB.G.playing && JB.MP.S.linked, null, { timeout: 180000 });
const gd = await W(Gg, () => { const w = JB.world, out = []; for (let y = 2; y < 15 && out.length < 6; y++) for (let z = 10; z < 180 && out.length < 6; z++) for (let x = 10; x < 180 && out.length < 6; x++) if (w.get(x, y, z) === JB.B.DIAMOND_ORE) out.push([x, y, z]); return out; });
await W(Gg, () => { JB.G.inv[JB.G.sel] = { id: JB.I.IRON_PICK, n: 1 }; });
for (let i = 0; i < 4; i++) { await W(Gg, (c) => JB.breakAt(c[0], c[1], c[2]), gd[i]); await Gg.waitForTimeout(300); }
await F.waitForFunction(() => JB.MP.S.mine.g >= 4, null, { timeout: 10000 }).then(async () => ok(true, 'race: guest diamond mining counted by host (' + (await mp(F)).mine.g + ')'), async () => ok(false, 'guest diamonds counted: ' + JSON.stringify((await mp(F)).mine)));
ok(!(await mp(F)).over, 'race not over at 4 diamonds');
// guest places own beacon under sky -> guest wins
const bp = await W(Gg, () => { const p = JB.player.pos; const x = Math.floor(p.x) + 2, z = Math.floor(p.z) + 2, y = JB.world.topY(x, z) + 1; JB.G.inv[JB.G.sel] = { id: JB.B.BEACON, n: 1 }; JB.world.set(x, y, z, JB.B.BEACON); return [x, y, z]; });
await W(Gg, ([x, y, z]) => { JB.MP.localBeacon(x, y, z); }, bp);
await F.waitForFunction(() => JB.MP.S.over === 'g', null, { timeout: 10000 }).then(() => ok(true, 'race: guest placed a Beacon -> Riley wins (host agrees)'), () => ok(false, 'guest beacon win'));

say('== ERRORS');
for (const p of [A, C, D, E, F, Gg]) ok(p.errs.length === 0, `${p.name}: no console errors ${p.errs.slice(0, 3).join(' | ')}`);
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
await browser.close(); process.exit(fails ? 1 : 0);
