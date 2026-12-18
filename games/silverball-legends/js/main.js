/* ==========================================================================
   SILVERBALL LEGENDS - main.js
   App shell: menus + attract mode, the game loop (fixed-step physics with
   sub-frame input timing), keyboard / touch / gamepad controls, plunger,
   nudge + tilt, DMD + sound + speech wiring, high scores with initials and
   a grand champion per table, quality tiers, and the online head-to-head
   DUEL (PeerJS via js/net.js): only scores/status and attacks cross the wire.
   ========================================================================== */
import { World } from './physics.js';
import { TABLES } from './tables.js';
import { RULES } from './tablerules.js';
import { Game, fmt } from './rules.js';
import { AutoPlayer, measureShots } from './ai.js';
import { Render, THEME, drawBackglass } from './render.js';
import { DMD } from './dmd.js';
import { Sound } from './audio.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const ORDER = ['park', 'manor', 'nova'];
const DESC = {
  park: '2001 · toy-heavy dinosaur park. Feed the giant T. rex, round up escaped raptors, charge the electric fence kickback, ride the Jeep Tour ramp and lock balls on the helipad for PARK ESCAPE multiball.',
  manor: '1993 · dot-matrix wide-body haunted house. Two ramps, the Crypt scoop, a ghost that drops onto the playfield, a poltergeist magnet and SEANCE multiball. Finish every haunt for MIDNIGHT MADNESS.',
  nova: '1981 · solid-state space classic. Spell STAR on the 4-bank drop targets, shoot the Hyperspace saucer for missions, spin the comet spinner and lock two balls for BLACK HOLE multiball.',
};
const mobile = matchMedia('(pointer: coarse)').matches || /iPhone|iPad|Android/i.test(navigator.userAgent);
const app = window.SBL = { screen: 'menu', table: localStorage.getItem('sbl-table') || 'park', mode: 'attract', paused: false, duel: null, practice: false, charges: [], shield: 0, fx: { gremlin: 0, freeze: 0, dark: 0 }, rival: null, maps: {} };
if (!TABLES[app.table]) app.table = 'park';
const snd = new Sound(); const dmd = new DMD($('#dmd')); const rend = new Render($('#gl'), { mobile });
app.snd = snd; app.dmd = dmd; app.render = rend; app.net = window.Net;
let world = null, game = null, ai = null, last = performance.now(), queue = [];

/* ------------------------------------------------------------------ table */
function loadTable(id, mode) {
  app.table = id; localStorage.setItem('sbl-table', id);
  const T = TABLES[id].build(); world = new World(T); app.world = world; app.T = T;
  game = new Game(TABLES[id], world, RULES[id]); app.game = game; app.mode = mode;
  rend.build(id, T, world); rend.auto = true; snd.setTable(id); dmd.setColor(THEME[id].dmd); dmd.clearQueue();
  const bg = $('#bglass'); if (bg) { bg.width = bg.clientWidth * (devicePixelRatio || 1) || 600; bg.height = bg.clientHeight * (devicePixelRatio || 1) || 450; drawBackglass(bg.getContext('2d'), id, bg.width, bg.height); }
  if (mode === 'attract') { if (!app.maps[id]) app.maps[id] = measureShots(World, T); ai = new AutoPlayer(game, app.maps[id], { sloppy: 1 }); game.start(); game.fx.length = 0; snd.music('attract'); }
  else ai = null;
  app.fx = { gremlin: 0, freeze: 0, dark: 0 }; layout();
}
function startGame(opts = {}) {
  snd.unlock(); loadTable(opts.table || app.table, 'play'); game.start(); app.paused = false; show('play');
  if (opts.resume) { game.score = opts.resume.score || 0; if (opts.resume.ball > 1) { game.ball = Math.min(game.maxBalls, opts.resume.ball); game.show({ top: 'REJOINED', big: fmt(game.score), bottom: 'BALL ' + opts.resume.ball, dur: 2.5, now: true }); } }
  app.charges = []; app.shield = 0; updAtk();
}
/* ------------------------------------------------------------------ screens */
function show(s) { app.screen = s; for (const el of $$('.screen')) el.classList.toggle('on', el.id === s); document.body.dataset.screen = s; $('#hud').classList.toggle('on', s === 'play' || s === 'pause'); layout(); }
function menu() { if (app.duel) leaveDuel(); app.practice = false; loadTable(app.table, 'attract'); show('menu'); paintMenu(); }
function paintMenu() { const th = THEME[app.table]; $('#tname').textContent = th.name; $('#tyear').textContent = th.year; $('#tdesc').textContent = DESC[app.table]; $('#gc').textContent = champLine(app.table); document.documentElement.style.setProperty('--acc', th.a1); document.documentElement.style.setProperty('--acc2', th.a2); }
function cycleTable(d) { const i = (ORDER.indexOf(app.table) + d + ORDER.length) % ORDER.length; snd.unlock(); snd.play('select'); loadTable(ORDER[i], 'attract'); paintMenu(); }

/* ------------------------------------------------------------------ high scores */
const DEF = { park: [9000000, 7000000, 5000000, 3500000, 2500000, 1800000, 1200000, 800000, 500000, 250000], manor: [8000000, 6000000, 4500000, 3000000, 2000000, 1500000, 1000000, 700000, 400000, 200000], nova: [250000, 180000, 140000, 100000, 80000, 60000, 40000, 25000, 15000, 8000] };
const DEFN = ['SBL', 'ACE', 'PIN', 'FLP', 'TLT', 'MBL', 'JPT', 'WIZ', 'RMP', 'EXB'];
function scores(id) { try { const s = JSON.parse(localStorage.getItem('sbl-hs-' + id)); if (Array.isArray(s) && s.length) return s; } catch (e) { } return DEF[id].map((s, i) => ({ n: DEFN[i], s, d: '' })); }
function saveScore(id, n, s) { const L = scores(id); L.push({ n, s, d: new Date().toISOString().slice(0, 10) }); L.sort((a, b) => b.s - a.s); localStorage.setItem('sbl-hs-' + id, JSON.stringify(L.slice(0, 10))); return L.findIndex(x => x.n === n && x.s === s); }
function qualifies(id, s) { const L = scores(id); return s > 0 && (L.length < 10 || s > L[L.length - 1].s); }
function champLine(id) { const c = scores(id)[0]; return `GRAND CHAMPION  ${c.n}  ${fmt(c.s)}`; }
function paintScores(id) {
  id = id || app.hsTab || app.table; app.hsTab = id; for (const b of $$('#hs .tab')) b.classList.toggle('on', b.dataset.t === id);
  $('#hslist').innerHTML = scores(id).map((e, i) => `<li class="${i === 0 ? 'gc' : ''}"><span>${i === 0 ? 'GRAND CHAMPION' : 'HIGH SCORE #' + i}</span><b>${e.n}</b><em>${fmt(e.s)}</em></li>`).join('');
}
/* initials entry */
const AZ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 '.split('');
let ini = null;
function startInitials() { const prev = (localStorage.getItem('sbl-ini') || 'AAA').padEnd(3, 'A'); ini = { pos: 0, ch: prev.split('').map(c => Math.max(0, AZ.indexOf(c))) }; show('initials'); $('#iniScore').textContent = fmt(game.score); const touchOnly = !!(window.matchMedia && matchMedia('(hover: none) and (pointer: coarse)').matches); const ih = $('#iniHint'); if (ih) ih.textContent = touchOnly ? 'ENTER YOUR INITIALS · TAP ▲ / ▼ TO PICK EACH LETTER · TAP OK TO CONFIRM' : 'ENTER YOUR INITIALS · FLIPPERS CHANGE THE LETTER · PLUNGER / ENTER CONFIRMS · OR JUST TYPE'; paintIni(); snd.say('enter your initials'); }
function paintIni() { $('#ini').innerHTML = ini.ch.map((c, i) => `<span class="${i === ini.pos ? 'cur' : ''}">${AZ[c] === ' ' ? '_' : AZ[c]}</span>`).join(''); }
function iniStep(d) { ini.ch[ini.pos] = (ini.ch[ini.pos] + d + AZ.length) % AZ.length; snd.play('tick'); paintIni(); }
function iniNext() { snd.play('select'); if (ini.pos < 2) { ini.pos++; paintIni(); return; } const n = ini.ch.map(c => AZ[c]).join('').trim() || 'AAA'; localStorage.setItem('sbl-ini', n); const rank = saveScore(app.table, n, game.score); ini = null; if (rank === 0) { snd.say('new grand champion', true); snd.play('knock'); } afterGame(rank); }
function afterGame(rank) { if (app.duel) { duelFinished(); return; } show('over'); $('#overScore').textContent = fmt(game.score); $('#overRank').textContent = rank === 0 ? 'NEW GRAND CHAMPION!' : rank > 0 ? 'HIGH SCORE #' + rank : champLine(app.table); $('#overMatch').textContent = game.match ? 'MATCH ' + String(game.match.n).padStart(2, '0') + (game.match.hit ? '  —  FREE GAME!' : '') : ''; }

/* ------------------------------------------------------------------ input */
const held = { L: 0, R: 0, plunge: 0 };
function flip(side, on, ts) {
  if (app.screen === 'initials') { if (on) { if (side === 'L') iniStep(-1); else iniStep(1); } return; }
  if (!game || app.mode !== 'play' || app.paused) return;
  const t = ts != null ? ts : performance.now(); queue.push({ ts: t, fn: () => game.flip(side, on) });
}
function plunge(on) {
  if (app.screen === 'initials') { if (on) iniNext(); return; }
  if (!game || app.mode !== 'play' || app.paused) return;
  const p = world.plunger; if (on) { if (!p.pulling) { p.pulling = true; p.pull = p.pull || 0; snd.play('pull'); } }
  else if (p.pulling) { p.pulling = false; const b = world.ballInLane(); const pull = p.pull; p.pull = 0; if (b && pull > 0.05) world.launch(b, 0.85 + pull * 1.8); }
}
function nudge(dx, dy) { if (!game || app.mode !== 'play' || app.paused || game.over) return; game.nudge(dx, dy); }
function action() { if (!app.duel || !app.charges.length || !game || game.over) return; const k = app.charges.shift(); Net.send({ t: 'atk', k }); snd.play('attack'); toast('SENT: ' + ATK[k].name, ATK[k].color); updAtk(); }
function pause(p) { if (app.mode !== 'play') return; if (app.duel && p) { toast('NO PAUSING IN A DUEL!', '#ff5050'); return; } app.paused = p != null ? p : !app.paused; show(app.paused ? 'pause' : 'play'); if (!app.paused) last = performance.now(); }
const KEYS = { ShiftLeft: 'L', KeyZ: 'L', ArrowLeft: 'L', ShiftRight: 'R', Slash: 'R', ArrowRight: 'R' };
addEventListener('keydown', e => {
  snd.unlock(); if (e.repeat && (KEYS[e.code] || e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); return; }
  if (app.screen === 'menu') { if (e.code === 'ArrowLeft') return cycleTable(-1); if (e.code === 'ArrowRight') return cycleTable(1); if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); return startGame(); } }
  if (app.screen === 'initials') { if (/^Key[A-Z]$|^Digit\d$/.test(e.code)) { ini.ch[ini.pos] = AZ.indexOf(e.code.slice(-1)); paintIni(); iniNext(); return; } if (e.code === 'Backspace') { ini.pos = Math.max(0, ini.pos - 1); paintIni(); return; } }
  if (KEYS[e.code]) { e.preventDefault(); flip(KEYS[e.code], true, e.timeStamp); return; }
  if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (app.screen === 'over') return startGame(); return plunge(true); }
  if (e.code === 'KeyX') nudge(0.18, 0.12); else if (e.code === 'Period') nudge(-0.18, 0.12); else if (e.code === 'ArrowUp' || e.code === 'KeyV') nudge(0, 0.22);
  else if (e.code === 'KeyA' || e.code === 'KeyF') action(); else if (e.code === 'KeyC') rend.toggleCam();
  else if (e.code === 'KeyP' || e.code === 'Escape') { if (app.screen === 'play' || app.screen === 'pause') pause(); else if (app.screen !== 'menu' && app.screen !== 'initials') menu(); }
  else if (e.code === 'KeyM') { snd.setMute(!snd.muted); paintSettings(); } else if (e.code === 'KeyN') { snd.setMusic(!snd.musicOn); paintSettings(); }
});
addEventListener('keyup', e => { if (KEYS[e.code]) { e.preventDefault(); flip(KEYS[e.code], false, e.timeStamp); } if (e.code === 'Space' || e.code === 'Enter') plunge(false); });
// touch: left half / right half flippers, upward flick nudges, plunger knob
const touches = new Map();
const tz = $('#touch');
tz.addEventListener('touchstart', e => { e.preventDefault(); snd.unlock(); for (const t of e.changedTouches) { const side = t.clientX < innerWidth / 2 ? 'L' : 'R'; touches.set(t.identifier, { side, x: t.clientX, y: t.clientY, t: performance.now() }); flip(side, true, e.timeStamp); } }, { passive: false });
const tend = e => { e.preventDefault(); for (const t of e.changedTouches) { const s = touches.get(t.identifier); if (!s) continue; touches.delete(t.identifier); flip(s.side, false, e.timeStamp); } };
tz.addEventListener('touchend', tend, { passive: false }); tz.addEventListener('touchcancel', tend, { passive: false });
tz.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) { const s = touches.get(t.identifier); if (!s || s.nudged) continue; const dy = s.y - t.clientY, dt = performance.now() - s.t; if (dy > 60 && dt < 260) { s.nudged = true; nudge(s.side === 'L' ? 0.16 : -0.16, 0.14); } } }, { passive: false });
// mouse on desktop (click halves) for convenience
tz.addEventListener('mousedown', e => { if (e.button !== 0) return; snd.unlock(); app.mside = e.clientX < innerWidth / 2 ? 'L' : 'R'; flip(app.mside, true, e.timeStamp); });
addEventListener('mouseup', e => { if (app.mside) { flip(app.mside, false, e.timeStamp); app.mside = null; } });
const knob = $('#plunger'); let kd = null;
knob.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); snd.unlock(); knob.setPointerCapture(e.pointerId); kd = { y: e.clientY, t: performance.now() }; plunge(true); });
knob.addEventListener('pointermove', e => { if (!kd || !world) return; const pull = Math.max(0, Math.min(1, (e.clientY - kd.y) / 110)); kd.drag = Math.max(kd.drag || 0, pull); world.plunger.pull = Math.max(world.plunger.pull, pull); world.plunger.dragged = true; });
const kup = e => { if (!kd) return; kd = null; plunge(false); if (world) world.plunger.dragged = false; }; knob.addEventListener('pointerup', kup); knob.addEventListener('pointercancel', kup);
$('#atkBtn').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); action(); });
// gamepad
let padPrev = [];
function pollPad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : []; const p = [...pads].find(x => x); if (!p) return; const b = p.buttons.map(x => x.pressed || x.value > 0.5), was = padPrev; padPrev = b; const now = performance.now();
  const edge = i => b[i] && !was[i], rel = i => !b[i] && was[i];
  const L = b[4] || b[6], R = b[5] || b[7], wl = was[4] || was[6], wr = was[5] || was[7];
  if (L && !wl) flip('L', true, now); if (!L && wl) flip('L', false, now); if (R && !wr) flip('R', true, now); if (!R && wr) flip('R', false, now);
  if (edge(0)) { if (app.screen === 'menu') startGame(); else if (app.screen === 'over') startGame(); else plunge(true); } if (rel(0)) plunge(false);
  if (edge(3)) action(); if (edge(1)) nudge(0, 0.22); if (edge(14)) { if (app.screen === 'menu') cycleTable(-1); else nudge(0.18, 0.12); } if (edge(15)) { if (app.screen === 'menu') cycleTable(1); else nudge(-0.18, 0.12); } if (edge(9)) pause();
}

/* ------------------------------------------------------------------ fx from the game */
function handleFx() {
  for (const f of game.fx) {
    if (f.t === 'snd') { snd.play(f.n, f); if (f.n === 'jackpot') rend.flasher('all', 1); else if (f.n === 'super' || f.n === 'mbstart' || f.n === 'wizard') { rend.flasher('all', 1.4); rend.kick(0, 0.4); } else if (f.n === 'knock') rend.kick(0, 0.25); else if (f.n === 'ramp') rend.flasher(Math.random() < 0.5 ? 0 : 1, 0.8); else if (f.n === 'saucer' || f.n === 'chomp') rend.flasher(2, 0.9); else if (f.n === 'roar') rend.kick(0.05, 0.15); else if (f.n === 'tilt') rend.kick(0.2, 0.3); }
    else if (f.t === 'dmd') dmd.show(f);
    else if (f.t === 'say') snd.say(f.text);
    else if (f.t === 'flash') { rend.flash(f.id); if (f.id === 'mode') rend.flasher(2, 0.6); }
    else if (f.t === 'shake') rend.kick(f.x * 0.6, f.y * 0.6);
    else if (f.t === 'music') snd.music(f.m);
    else if (f.t === 'ev') onEvent(f);
  }
  game.fx.length = 0;
}
const ATK = { gremlin: { name: 'DRAIN GREMLIN', color: '#ff5050', icon: '👹' }, freeze: { name: 'FLIPPER FREEZE', color: '#6cf0ff', icon: '❄' }, dark: { name: 'LIGHTS OUT', color: '#c080ff', icon: '🌑' } };
function earn(k, why) { if (!app.duel || !app.duel.live) return; if (app.charges.length >= 3) return; app.charges.push(k); toast(why + ' → ATTACK READY: ' + ATK[k].name, ATK[k].color); snd.play('complete2'); updAtk(); }
function onEvent(f) {
  if (f.type === 'over') { setTimeout(() => { if (app.mode === 'play' && game && game.over) { if (!app.duel && qualifies(app.table, game.score)) startInitials(); else if (app.duel) { if (qualifies(app.table, game.score)) startInitials(); else duelFinished(); } else afterGame(-1); } }, 3800); if (app.duel) Net.send({ t: 'fin', score: game.score }); }
  if (f.type === 'jackpot') earn('freeze', 'JACKPOT'); if (f.type === 'super') earn('dark', 'SUPER JACKPOT'); if (f.type === 'modeDone') earn('gremlin', 'MODE COMPLETE'); if (f.type === 'combo' && f.n >= 3) earn('freeze', f.n + '-WAY COMBO'); if (f.type === 'wizard') earn('dark', 'WIZARD MODE'); if (f.type === 'mbStart') earn('gremlin', 'MULTIBALL'); if (f.type === 'eb') earn('freeze', 'EXTRA BALL');
  if (f.type === 'skill' && app.duel) { app.shield = 1; toast('SKILL SHOT → SHIELD UP', '#7dff8a'); snd.play('shield'); updAtk(); }
}
/* attacks landing on my table */
function applyAttack(k) {
  if (!game || game.over || app.mode !== 'play') return;
  if (app.shield) { app.shield = 0; Net.send({ t: 'blk', k }); snd.play('shield'); toast('SHIELD BLOCKED ' + ATK[k].name + '!', '#7dff8a'); updAtk(); return; }
  snd.play('hit'); toast('INCOMING: ' + ATK[k].name + '!', ATK[k].color); dmd.show({ top: 'RIVAL ATTACK', big: ATK[k].name, dur: 1.6, anim: 'flash', now: false });
  if (k === 'gremlin') { app.fx.gremlin = 8; const cx = app.T.F.cx; world.magnets.push(app.grem = { x: cx, y: 0.085, r: 0.16, k: 1.6, on: true, gremlin: true }); }
  if (k === 'freeze') { app.fx.freeze = 6; for (const f of world.flippers) f.slow = 0.5; }
  if (k === 'dark') app.fx.dark = 8;
}
function tickAttacks(dt) {
  const F = app.fx; if (F.gremlin > 0) { F.gremlin -= dt; if (F.gremlin <= 0) { world.magnets = world.magnets.filter(m => !m.gremlin); app.grem = null; } }
  if (F.freeze > 0) { F.freeze -= dt; if (F.freeze <= 0) for (const f of world.flippers) f.slow = 1; }
  if (F.dark > 0) F.dark -= dt;
  const on = Object.entries(F).filter(([k, v]) => v > 0); $('#atkFx').innerHTML = on.map(([k, v]) => `<span style="color:${ATK[k].color}">${ATK[k].icon} ${ATK[k].name} ${Math.ceil(v)}</span>`).join('');
}
function updAtk() { const box = $('#atk'); box.classList.toggle('on', !!app.duel); $('#atkList').innerHTML = (app.shield ? '<span class="sh">🛡</span>' : '') + app.charges.map(k => `<span style="border-color:${ATK[k].color}">${ATK[k].icon}</span>`).join('') || '<i>EARN ATTACKS WITH JACKPOTS, MODES, MULTIBALL, COMBOS</i>'; $('#atkBtn').disabled = !app.charges.length; }
let toastT = 0; function toast(s, c) { const el = $('#toast'); el.textContent = s; el.style.color = c || '#fff'; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2200); }

/* ------------------------------------------------------------------ DMD idle screens */
dmd.idle = (d, t) => {
  if (!game) return;
  if (app.mode === 'attract') { const k = Math.floor(t / 3.5) % 4; const th = THEME[app.table];
    if (k === 0) { d.text5('SILVERBALL LEGENDS', 0, 1, 0.8, 'c'); d.big(th.name, 10, 20, 1); }
    else if (k === 1) { const c = scores(app.table)[0]; d.text5('GRAND CHAMPION', 0, 1, 0.8, 'c'); d.big(c.n + '  ' + fmt(c.s), 10, 20, 1); }
    else if (k === 2) { const L = scores(app.table); d.text5('HIGH SCORES', 0, 0, 0.8, 'c'); for (let i = 1; i <= 3; i++) d.text5(i + ' ' + L[i].n + ' ' + fmt(L[i].s), 0, 1 + i * 8, 0.7, 'c'); }
    else { d.big('PRESS START', 2, 18, Math.floor(t * 2) % 2 ? 1 : 0.55); d.text5('FREE PLAY', 0, 24, 0.7, 'c'); }
    return; }
  const g = game; d.big(fmt(g.score), app.duel ? 7 : 3, app.duel ? 16 : 19, 1);
  if (app.duel && app.rival) d.text5('RIVAL ' + fmt(app.rival.score) + (app.rival.over ? ' END' : ' B' + app.rival.ball), 0, 0, 0.6, 'c');
  const run = g.running(); const left = g.phase === 'plunge' && g.skill && g.skill.live ? 'SKILL SHOT' : 'BALL ' + Math.min(g.ball, g.maxBalls) + (g.extra ? ' +' + g.extra : '');
  d.text5(left, 1, 25, 0.75); if (run.length) { const m = run[0]; d.text5(m.name.split(' ')[0] + ' ' + Math.ceil(g.modes[m.id].t), 127, 25, 0.75, 'r'); } else if (g.mb) d.text5(g.mb.name.split(' ')[0] + ' MB', 127, 25, 0.75, 'r'); else d.text5(g.bonusX > 1 ? g.bonusX + 'X BONUS' : '', 127, 25, 0.6, 'r');
  if (g.tilted) d.big('TILT', 2, 28, Math.floor(t * 3) % 2 ? 1 : 0.4);
};

/* ------------------------------------------------------------------ main loop */
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); const t0 = last; last = now;
  pollPad();
  if (world && game) {
    const p = world.plunger; if (p.pulling && !p.dragged) { const before = p.pull; p.pull = Math.min(1, p.pull + dt * 1.25); if (Math.floor(before * 8) !== Math.floor(p.pull * 8)) snd.play('pull'); }
    if (app.mode === 'play' && !app.paused) {
      const q = queue.map(e => ({ o: Math.max(0, Math.min(dt, (e.ts - t0) / 1000)), fn: e.fn })); queue = [];
      world.advance(dt, q); game.update(dt); tickAttacks(dt); handleFx(); duelTick(dt);
    } else if (app.mode === 'attract') {
      for (let k = 0; k < 4; k++) { world.advance(dt / 4); ai.update(dt / 4); } game.update(dt); game.fx.length = 0;
      if (game.over || game.ball > 3) { game = new Game(TABLES[app.table], world, RULES[app.table]); app.game = game; ai.g = game; world.balls.length = 0; game.start(); game.fx.length = 0; }
    }
    // rolling sound from the fastest live ball
    let sp = 0, wire = false, ramp = false; if (app.mode === 'play' && !app.paused) for (const b of world.balls) { if (b.held) continue; const v = b.rail ? Math.abs(b.v || 0) : Math.hypot(b.vx, b.vy); if (v > sp) { sp = v; wire = !!(b.rail && b.rail.wireFrom != null && b.s > b.rail.cum[b.rail.wireFrom]); ramp = !!b.rail; } }
    snd.roll(sp, wire, ramp);
    // plunger knob visibility
    knob.classList.toggle('on', app.mode === 'play' && !!world.ballInLane() && (mobile || touches.size > 0 || app.touchUsed));
  }
  rend.frame(dt, game, { dark: app.fx.dark > 0 });
  dmd.update(dt); dmd.render(); snd.tick();
}
addEventListener('touchstart', () => { app.touchUsed = true; }, { passive: true, once: true });

/* ------------------------------------------------------------------ layout (portrait / landscape) */
function layout() {
  const w = innerWidth, h = innerHeight, portrait = h > w * 1.05; document.body.classList.toggle('portrait', portrait);
  const gl = $('#gl'), dm = $('#dmd'), side = $('#side'), dpr = Math.min(devicePixelRatio || 1, 2);
  let glTop = 0, glH = h, glLeft = 0, glW = w;
  if (portrait) { const dh = Math.round(Math.min(w / 4, h * 0.13)); dm.style.cssText = `left:0;top:0;width:${w}px;height:${dh}px`; side.style.display = 'none'; glTop = dh; glH = h - dh; }
  else { const tableW = h * 0.7, panel = Math.min(440, (w - tableW) / 2 - 16); if (panel >= 200) { side.style.cssText = `display:flex;left:8px;top:8px;width:${panel}px;bottom:8px`; dm.style.cssText = `left:${8}px;top:${Math.round(8 + panel * 0.75 + 12)}px;width:${panel}px;height:${Math.round(panel / 4)}px`; } else { side.style.display = 'none'; const dw = Math.min(360, w * 0.4); dm.style.cssText = `left:${(w - dw) / 2}px;top:4px;width:${dw}px;height:${dw / 4}px`; glTop = dw / 4 + 6; glH = h - glTop; } }
  gl.style.cssText = `left:${glLeft}px;top:${glTop}px;width:${glW}px;height:${glH}px`;
  dm.width = Math.round(dm.clientWidth * dpr) || 512; dm.height = Math.round(dm.clientHeight * dpr) || 128;
  rend.resize(Math.round(glW), Math.round(glH));
  const bg = $('#bglass'); if (bg && side.style.display !== 'none' && app.table) { const W2 = Math.round(bg.clientWidth * dpr), H2 = Math.round(bg.clientHeight * dpr); if (W2 && (bg.width !== W2 || bg.height !== H2)) { bg.width = W2; bg.height = H2; drawBackglass(bg.getContext('2d'), app.table, W2, H2); } }
}
addEventListener('resize', layout); addEventListener('orientationchange', () => setTimeout(layout, 200));

/* ------------------------------------------------------------------ settings */
function paintSettings() { $('#sSound').textContent = 'SOUND: ' + (snd.muted ? 'OFF' : 'ON'); $('#sMusic').textContent = 'MUSIC: ' + (snd.musicOn ? 'ON' : 'OFF'); $('#sQual').textContent = 'GRAPHICS: ' + ['LOW', 'MEDIUM', 'HIGH'][rend.tier] + (rend.auto === false ? '' : ' (AUTO)'); $('#sCam').textContent = 'CAMERA: ' + ['PLAYER', 'HIGH'][rend.camMode]; }

/* ------------------------------------------------------------------ online DUEL */
const Net = window.Net;
function hostDuel() {
  snd.unlock(); app.duel = { role: 'host', live: false, peer: false, guestState: null, mine: null }; Net.onMessage = onNet; Net.onClose = onNetClose; Net.host(); show('mpHost'); paintMp();
}
function joinDuel(code) { snd.unlock(); app.duel = { role: 'guest', live: false, peer: false }; Net.onMessage = onNet; Net.onClose = onNetClose; if (code) Net.join(code); else Net.joinAny(); show('mpJoin'); paintMp(); }
function leaveDuel() { try { Net.send({ t: 'bye' }); } catch (e) { } Net.leave(); app.duel = null; app.rival = null; app.charges = []; app.shield = 0; updAtk(); $('#rival').classList.remove('on'); }
function paintMp() {
  const s = Net.st, d = app.duel; if (!d) return;
  const st = { idle: 'STARTING…', opening: 'OPENING A GAME ON THE MATCHMAKING SERVER…', waiting: 'WAITING FOR PLAYER 2 TO JOIN…', scanning: 'LOOKING FOR A GAME IN PROGRESS…', connecting: 'CONNECTING…', connected: 'CONNECTED!', nogame: 'NO GAME IS WAITING RIGHT NOW. ASK PLAYER 1 TO START A TWO-PLAYER DUEL, THEN TRY AGAIN.', error: s.error || 'NETWORK ERROR' }[s.status] || s.status;
  for (const el of $$('.mpStatus')) el.textContent = st;
  $('#mpCode').textContent = s.code ? 'BACKUP ROOM CODE: ' + s.code + (s.slot ? '   ·   SLOT ' + s.slot : '') : '';
  $('#mpTable').textContent = THEME[app.table].name;
  $('#joinRetry').style.display = s.status === 'nogame' || s.status === 'error' ? '' : 'none';
}
setInterval(() => { if (app.duel && (app.screen === 'mpHost' || app.screen === 'mpJoin')) paintMp(); }, 300);
function onNet(m) {
  const d = app.duel; if (!d) return;
  if (m.t === 'hello') { d.peer = true; if (d.role === 'host') { const resume = d.live && game && !game.over && d.guestState && !d.guestState.over ? { score: d.guestState.score, ball: d.guestState.ball } : null; Net.send({ t: 'duel', table: app.table, resume }); if (resume) { toast('PLAYER 2 IS BACK!', '#7dff8a'); } else countdown(() => beginDuel()); } else { $$('.mpStatus').forEach(e => e.textContent = 'CONNECTED! LOADING THE TABLE…'); } return; }
  if (m.t === 'duel' && d.role === 'guest') { app.table = m.table; if (m.resume) countdown(() => beginDuel(m.resume)); else countdown(() => beginDuel()); return; }
  if (m.t === 'st') { app.rival = m; if (d.role === 'host') d.guestState = m; paintRival(); return; }
  if (m.t === 'atk') { applyAttack(m.k); return; }
  if (m.t === 'blk') { toast('RIVAL\'S SHIELD BLOCKED YOUR ' + ATK[m.k].name, '#ffb050'); return; }
  if (m.t === 'fin') { app.rival = Object.assign(app.rival || {}, { score: m.score, over: true }); if (d.role === 'host') d.guestState = app.rival; paintRival(); if (d.waitingRival) duelResult(); return; }
  if (m.t === 'rematch' && d.role === 'host') { Net.send({ t: 'duel', table: app.table }); countdown(() => beginDuel()); return; }
  if (m.t === 'bye') { onNetClose(d.role === 'host' ? 'guest' : 'host'); return; }
}
function onNetClose(who) {
  const d = app.duel; if (!d) return; d.peer = false;
  if (d.role === 'host') { toast('PLAYER 2 DISCONNECTED — THEY CAN REJOIN', '#ffb050'); $('#rivalName').textContent = 'RIVAL (RECONNECTING…)'; if (app.screen === 'mpResult') return; }
  else { toast('LOST THE HOST', '#ff5050'); if (app.mode === 'play' && game && !game.over) { d.lost = true; $('#rivalName').textContent = 'HOST DISCONNECTED'; } else if (app.screen !== 'mpResult') { show('mpJoin'); paintMp(); } }
}
function countdown(fn) { show('mpCount'); let n = 3; const el = $('#count'); el.textContent = n; snd.play('select'); const iv = setInterval(() => { n--; if (n <= 0) { clearInterval(iv); el.textContent = 'GO!'; snd.play('start'); setTimeout(fn, 300); } else { el.textContent = n; snd.play('select'); } }, 900); }
function beginDuel(resume) { const d = app.duel; if (!d) return; d.live = true; d.waitingRival = false; d.sendT = 0; app.rival = resume ? null : { score: 0, ball: 1, over: false }; startGame({ resume }); $('#rival').classList.add('on'); $('#rivalName').textContent = d.role === 'host' ? 'PLAYER 2' : 'PLAYER 1'; paintRival(); updAtk(); }
function duelTick(dt) { const d = app.duel; if (!d || !d.live || !game) return; d.sendT -= dt; if (d.sendT <= 0) { d.sendT = 0.33; Net.sendFast({ t: 'st', score: game.score, ball: Math.min(game.ball, game.maxBalls), balls: world.balls.length, over: game.over, mb: !!game.mb, phase: game.phase }); } }
function paintRival() { const r = app.rival; if (!r) return; $('#rivalScore').textContent = fmt(r.score || 0); $('#rivalBall').textContent = r.over ? 'GAME OVER' : 'BALL ' + (r.ball || 1) + (r.mb ? ' · MULTIBALL!' : ''); const me = game ? game.score : 0; $('#rival').classList.toggle('ahead', (r.score || 0) > me); }
function duelFinished() { const d = app.duel; if (!d) return; d.waitingRival = true; if (app.rival && app.rival.over || !d.peer) duelResult(); else { show('mpWait'); $('#waitScore').textContent = fmt(game.score); } }
function duelResult() { const d = app.duel; if (!d) return; d.live = false; const me = game.score, them = (app.rival && app.rival.score) || 0; show('mpResult'); $('#resTitle').textContent = me > them ? 'YOU WIN!' : me < them ? 'YOU LOSE' : 'TIE GAME'; $('#resMe').textContent = fmt(me); $('#resThem').textContent = fmt(them); snd.say(me > them ? 'winner' : me < them ? 'game over' : 'tie game', true); $('#rematch').style.display = d.peer ? '' : 'none'; }
setInterval(() => { if (app.screen === 'mpWait' && app.rival) $('#waitRival').textContent = fmt(app.rival.score || 0) + (app.rival.over ? ' (DONE)' : ' · BALL ' + (app.rival.ball || 1)); }, 250);

/* ------------------------------------------------------------------ buttons */
const on = (sel, fn) => { const el = $(sel); if (el) el.addEventListener('click', e => { snd.unlock(); snd.play('select'); fn(e); }); };
on('#bPlay', () => startGame()); on('#bDuel', () => hostDuel()); on('#bJoin', () => joinDuel()); on('#bScores', () => { show('hs'); paintScores(app.table); }); on('#bHelp', () => show('help'));
on('#tPrev', () => cycleTable(-1)); on('#tNext', () => cycleTable(1));
for (const b of $$('.back')) b.addEventListener('click', () => { snd.play('select'); menu(); });
for (const b of $$('#hs .tab')) b.addEventListener('click', () => paintScores(b.dataset.t));
on('#sSound', () => { snd.setMute(!snd.muted); paintSettings(); }); on('#sMusic', () => { snd.setMusic(!snd.musicOn); paintSettings(); });
on('#sQual', () => { if (rend.auto === false && rend.tier === 2) { rend.auto = true; rend.setTier(mobile ? 1 : 2); } else { rend.auto = false; rend.setTier((rend.tier + 1) % 3); } paintSettings(); });
on('#sCam', () => { rend.toggleCam(); paintSettings(); });
on('#hPause', () => pause()); on('#hCam', () => rend.toggleCam()); on('#hMute', () => { snd.setMute(!snd.muted); paintSettings(); });
on('#pResume', () => pause(false)); on('#pQuit', () => menu());
on('#oAgain', () => startGame()); on('#oMenu', () => menu());
on('#iniUp', () => iniStep(1)); on('#iniDown', () => iniStep(-1)); on('#iniOk', () => iniNext());
on('#practice', () => { app.practice = true; startGame(); toast('PRACTICE — THE DUEL STARTS WHEN PLAYER 2 JOINS', '#7dff8a'); });
on('#joinRetry', () => joinDuel()); on('#joinCode', () => { const c = prompt('BACKUP ROOM CODE (5 LETTERS):'); if (c) joinDuel(c.trim()); });
on('#rematch', () => { const d = app.duel; if (!d) return; if (d.role === 'host') { Net.send({ t: 'duel', table: app.table }); countdown(() => beginDuel()); } else { Net.send({ t: 'rematch' }); $('#resTitle').textContent = 'REMATCH REQUESTED…'; } });

/* ------------------------------------------------------------------ boot */
loadTable(app.table, 'attract'); show('menu'); paintMenu(); paintSettings(); layout(); requestAnimationFrame(t => { last = t; requestAnimationFrame(frame); });
app.api = { startGame, menu, loadTable, hostDuel, joinDuel, action, applyAttack, flip, plunge, nudge, scores, saveScore, qualifies, show, layout, cycleTable, startInitials, iniNext, iniStep };
