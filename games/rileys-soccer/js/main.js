/* ==========================================================================
   RILEY'S SOCCER — main.js   menus, input (keyboard, touch joystick +
   buttons, gamepad), the match loop with slow motion, goal moments (camera
   punch, net ripple, confetti, roar, celebration, instant replay), penalty
   shootout, the Twin Cup run, medals and trophies kept on this device.
   ========================================================================== */
import { Match, P, ITEMS, ROSTER, DIFF } from './sim.js';
import { World } from './world.js';
import { Audio } from './audio.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const CUP = [
  { name: 'GROUP STAGE', venue: 'Sunny Park', theme: 'day', diff: 'easy', medal: 'bronze' },
  { name: 'SEMIFINAL', venue: 'Golden Hour Arena', theme: 'sunset', diff: 'medium', medal: 'silver' },
  { name: 'TWIN CUP FINAL', venue: 'Night Lights Stadium', theme: 'night', diff: 'hard', medal: 'gold' },
];
const LINES = {
  jSave: ['Not today, Riley!', 'Twin powers: SAVE!', 'Too easy!', 'Nope! Try again!', 'The wall is open... NOT!', "I've seen that move before!"],
  jSad: ['No way!', 'Lucky shot!', 'Rematch!', 'How did that go in?!', 'Okay... that was good.'],
  jTaunt: ['Come on, sis!', "You can't get past me!", 'Bring it, Riley!'],
  rGoal: ['GOAL!!!', 'Did you see that, Jaxon?', 'PINK POWER!', "That's how it's done!", 'Too fast for you!'],
  rSkill: ['Watch this!', 'See ya!', 'Too slow!'],
};
const pick = a => a[Math.floor(Math.random() * a.length)];
const store = { get(k, d) { try { const v = localStorage.getItem('rs.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('rs.' + k, JSON.stringify(v)); } catch (e) { } } };

const RS = window.RS = { mode: 'title', speed: 1, auto: false };
let world, sim = null, cfg = null, seq = null, paused = false, acc = 0, last = performance.now(), replayBuf = [], replay = null, cupRound = store.get('cupRound', 0);
let quality = store.get('quality', 'auto'); let fpsT = 0, fpsN = 0, autoChecked = false;

/* ---------------- input ---------------- */
const keys = {}; const pad = { mx: 0, mz: 0, shoot: false, pass: false, skill: false, item: false, sprint: false };
const touch = { mx: 0, mz: 0, sprint: false, shoot: false, pass: false, skill: false, item: false, active: false };
addEventListener('keydown', e => {
  if (e.repeat && keys[e.code]) return; keys[e.code] = true; Audio.init();
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyM') toggleMute();
  if ((e.code === 'KeyP' || e.code === 'Escape') && RS.mode === 'match') togglePause();
  if ((e.code === 'Enter' || e.code === 'Space') && replay) skipReplay();
  else if (e.code === 'Enter' && RS.mode === 'title') startCup();
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
function readPad() {
  const gp = navigator.getGamepads ? [...navigator.getGamepads()].find(g => g && g.connected) : null;
  if (!gp) { pad.mx = pad.mz = 0; pad.shoot = pad.pass = pad.skill = pad.item = pad.sprint = false; return; }
  const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0, B = i => !!(gp.buttons[i] && gp.buttons[i].pressed);
  pad.mx = Math.abs(ax) > 0.18 ? ax : 0; pad.mz = Math.abs(ay) > 0.18 ? ay : 0;
  if (B(14)) pad.mx = -1; if (B(15)) pad.mx = 1; if (B(12)) pad.mz = -1; if (B(13)) pad.mz = 1;
  pad.shoot = B(0); pad.pass = B(2); pad.skill = B(1); pad.item = B(3); pad.sprint = B(7) || B(5);
  if (B(9) && !pad.start && RS.mode === 'match') togglePause(); pad.start = B(9);
  if (replay && (pad.shoot || pad.pass)) skipReplay();
}
function gatherInput() {
  if (RS.inputOverride) return Object.assign({ mx: 0, mz: 0, sprint: false, shoot: false, pass: false, skill: false, item: false }, RS.inputOverride);
  readPad();
  let mx = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
  let mz = (keys.ArrowDown || keys.KeyS ? 1 : 0) - (keys.ArrowUp || keys.KeyW ? 1 : 0);
  mx += pad.mx + touch.mx; mz += pad.mz + touch.mz;
  return { mx: Math.max(-1, Math.min(1, mx)), mz: Math.max(-1, Math.min(1, mz)),
    sprint: !!(keys.ShiftLeft || keys.ShiftRight || pad.sprint || touch.sprint),
    shoot: !!(keys.Space || pad.shoot || touch.shoot), pass: !!(keys.KeyE || keys.KeyK || pad.pass || touch.pass),
    skill: !!(keys.KeyQ || keys.KeyJ || pad.skill || touch.skill), item: !!(keys.KeyR || keys.KeyL || pad.item || touch.item) };
}
function setupTouch() {
  const zone = $('#stickZone'), base = $('#stickBase'), knob = $('#stickKnob'); let id = null, cx = 0, cy = 0;
  const R = () => Math.min(70, innerWidth * 0.11 + 20);
  zone.addEventListener('pointerdown', e => { if (id !== null) return; id = e.pointerId; try { zone.setPointerCapture(id); } catch (err) { } cx = e.clientX; cy = e.clientY; base.style.left = cx + 'px'; base.style.top = cy + 'px'; base.classList.add('on'); knob.style.transform = 'translate(-50%,-50%)'; touch.active = true; Audio.init(); e.preventDefault(); });
  zone.addEventListener('pointermove', e => { if (e.pointerId !== id) return; let dx = e.clientX - cx, dy = e.clientY - cy; const r = R(), d = Math.hypot(dx, dy); if (d > r) { dx *= r / d; dy *= r / d; } knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`; touch.mx = dx / r; touch.mz = dy / r; touch.sprint = d > r * 0.92; });
  const up = e => { if (e.pointerId !== id) return; id = null; touch.mx = touch.mz = 0; touch.sprint = false; base.classList.remove('on'); };
  zone.addEventListener('pointerup', up); zone.addEventListener('pointercancel', up);
  $$('.tbtn').forEach(b => { const k = b.dataset.k;
    b.addEventListener('pointerdown', e => { touch[k] = true; b.classList.add('press'); try { b.setPointerCapture(e.pointerId); } catch (err) { } Audio.init(); if (replay) skipReplay(); e.preventDefault(); });
    const rel = () => { touch[k] = false; b.classList.remove('press'); }; b.addEventListener('pointerup', rel); b.addEventListener('pointercancel', rel); b.addEventListener('lostpointercapture', rel); });
  $('#replayTap').addEventListener('pointerdown', () => skipReplay());
}

/* ---------------- screens ---------------- */
function show(id) { $$('.scr').forEach(s => s.classList.toggle('on', s.id === id)); document.body.classList.toggle('playing', !id); }
function toggleMute() { Audio.setMuted(!Audio.muted); $$('.muteBtn').forEach(b => b.textContent = Audio.muted ? '🔇' : '🔊'); }
function togglePause() { if (RS.mode !== 'match' || (sim && sim.phase === 'ended')) return; paused = !paused; show(paused ? 'pause' : null); if (paused) Audio.musicVol(0.3); else Audio.musicVol(0.35); }
function toTitle() { RS.mode = 'title'; sim = null; seq = null; replay = null; paused = false; show('title'); $('#hud').classList.remove('on'); $('#touch').classList.remove('on'); Audio.startMusic('menu'); Audio.setMood('menu'); Audio.musicVol(1); Audio.crowd(0.15); refreshTitle(); }
function refreshTitle() {
  const m = store.get('medals', []); const c = { gold: 0, silver: 0, bronze: 0, trophy: 0 }; m.forEach(x => c[x.type] = (c[x.type] || 0) + 1);
  $('#medalCount').innerHTML = `<span class="mg">🥇 ${c.gold}</span><span class="ms">🥈 ${c.silver}</span><span class="mb">🥉 ${c.bronze}</span><span class="mt">🏆 ${c.trophy}</span>`;
  $('#cupBtn').textContent = cupRound > 0 ? `Continue Twin Cup: ${CUP[cupRound].name}` : 'Play the Twin Cup';
}
function startCup() { Audio.init(); const r = CUP[cupRound]; startMatch({ round: cupRound, diff: r.diff, theme: r.theme, cup: true }); }
function startQuick() { Audio.init(); const d = store.get('diff', 'medium'); const th = ['day', 'sunset', 'night'][Math.floor(Math.random() * 3)]; startMatch({ diff: d, theme: th, cup: false }); }
RS.startMatch = o => startMatch(Object.assign({ diff: 'medium', theme: 'day' }, o));
function startMatch(o) {
  cfg = o; sim = new Match({ diff: o.diff, duration: o.duration || store.get('length', 150) }); sim.auto = RS.auto; RS.sim = sim;
  world.setTheme(o.theme); RS.mode = 'match'; paused = false; seq = null; replay = null; replayBuf = []; acc = 0;
  show(null); $('#hud').classList.add('on'); $('#touch').classList.toggle('on', isTouch());
  const r = o.cup ? CUP[o.round] : null;
  $('#roundTag').textContent = r ? `${r.name} · ${r.venue}` : `FRIENDLY · ${DIFF[o.diff].name}`;
  Audio.startMusic('race'); Audio.setMood('race'); Audio.musicVol(0.35); Audio.crowd(0.5);
  banner(r ? r.name : 'KICK OFF!', r ? `${r.venue} · vs Jaxon's Red Rockets` : `Jaxon's Red Rockets · ${DIFF[o.diff].name}`, 2.4);
  setTimeout(() => sim && say(4, pick(LINES.jTaunt)), 1600);
  updateHud(true); autoChecked = quality !== 'auto'; fpsT = 0; fpsN = 0;
}
const isTouch = () => matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window || RS.forceTouch;

/* ---------------- HUD / banners / speech ---------------- */
let bannerT = 0;
function banner(big, small, dur = 1.6, cls = '') { const b = $('#banner'); b.className = 'on ' + cls; b.querySelector('b').textContent = big; b.querySelector('small').textContent = small || ''; bannerT = dur; b.style.animation = 'none'; void b.offsetWidth; b.style.animation = ''; }
let callT = 0;
function callout(text, color) { const c = $('#callout'); c.textContent = text; c.style.color = color || '#fff'; c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); callT = 1.4; }
const bubbles = [];
function say(i, text, dur = 2.2) { if (!sim) return; let b = bubbles.find(x => x.i === i); if (!b) { const el = document.createElement('div'); el.className = 'bubble ' + (i === 4 ? 'jx' : 'ry'); $('#bubbles').appendChild(el); b = { i, el }; bubbles.push(b); } b.el.textContent = text; b.t = dur; b.el.classList.add('on'); }
function updateBubbles(dt, view) {
  for (const b of bubbles) { b.t -= dt; if (b.t <= 0) { b.el.classList.remove('on'); continue; } const s = view.players[b.i]; const p = world.project(s.x, 2.25, s.z); b.el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`; b.el.style.opacity = p.vis ? 1 : 0; }
}
function fmt(t) { t = Math.max(0, Math.ceil(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); }
function updateHud(force) {
  if (!sim) return;
  $('#sc0').textContent = sim.score[0]; $('#sc1').textContent = sim.score[1];
  $('#clock').textContent = sim.phase === 'pens' ? 'PENS' : (sim.extra ? 'GOLDEN ' : '') + fmt(sim.t); $('#clock').classList.toggle('low', sim.t < 15 && sim.phase === 'play');
  $('#starFill').style.width = sim.star + '%';
  const it = sim.held || sim.armed; const slot = $('#itemSlot');
  slot.className = it ? 'on' + (sim.armed ? ' armed' : '') : ''; slot.querySelector('b').textContent = it ? ITEMS[it].name : 'NO ITEM'; slot.style.setProperty('--c', it ? ITEMS[it].color : '#666');
  slot.querySelector('small').textContent = sim.armed ? 'ARMED · SHOOT!' : it ? 'TAP ITEM / R' : 'grab a ? orb';
  $('#tItem').classList.toggle('ready', !!sim.held);
  if (sim.speedT > 0) slot.querySelector('small').textContent = 'SPEED ' + sim.speedT.toFixed(1);
  const pn = sim.pens; $('#pens').classList.toggle('on', !!pn);
  if (pn) { const dots = k => [0, 1, 2, 3, 4].slice(0, Math.max(3, k.length)).map(i => `<i class="${k[i] === true ? 'g' : k[i] === false ? 'x' : ''}"></i>`).join(''); $('#pen0').innerHTML = dots(pn.kicks[0]); $('#pen1').innerHTML = dots(pn.kicks[1]); }
  const own = sim.ball.owner === 0; $('#tShoot').querySelector('b').textContent = sim.ball.owner >= 0 && sim.players[sim.ball.owner].team === 1 ? 'TACKLE' : 'SHOOT'; $('#tPass').querySelector('b').textContent = own || sim.ball.owner < 0 || sim.players[sim.ball.owner].team === 1 ? 'PASS' : 'CALL';
}

/* ---------------- view state (live or replay) ---------------- */
function poseOf(p, s) {
  const a = p.act;
  if (p.celebrate) { const c = p.celebrate; return { pose: c.pose, t: (sim.clock - c.t0) * (c.speed || 1), side: 0 }; }
  if (a) {
    if (a.type === 'kick' || a.type === 'volley') return { pose: 'kick', t: Math.min(1, a.t / 0.75) };
    if (a.type === 'pass') return { pose: 'kick', t: 0.42 + a.t / 0.3 * 0.4 };
    if (a.type === 'header') return { pose: 'header', t: a.t / 0.75 };
    if (a.type === 'bicycle') return { pose: 'bicycle', t: a.t / 1.1 };
    if (a.type === 'tackle') return { pose: 'tackle', t: a.t };
    if (a.type === 'dive') return { pose: 'dive', t: a.t / 1.1, side: a.side };
    if (a.type === 'set') return { pose: 'keeper', t: 0 };
  }
  if (p.role === 'GK' && p.v < 1.5 && Math.abs(s.ball.z - p.z) < 26) return { pose: 'keeper', t: 0 };
  return { pose: 'run', t: 0 };
}
function trailColor() { const s = sim.ball.shot; if (!s) return null; return s.armed === 'rocket' ? '#ff7a1f' : s.armed === 'banana' ? '#ffe23a' : s.armed === 'bicycle' ? '#c77dff' : s.team === 0 ? '#ff4fb0' : '#ff5a4a'; }
function liveView() {
  const ps = sim.players.map(p => { const po = poseOf(p, sim); return { x: p.x, z: p.z, face: p.face, v: p.v, phase: p.phase, pose: po.pose, t: po.t, side: po.side || 0, stun: p.stun, aura: p === sim.human ? (sim.speedT > 0 ? 'speed' : sim.armed || null) : null }; });
  return { players: ps, ball: { x: sim.ball.x, y: sim.ball.y, z: sim.ball.z }, trail: trailColor(), items: sim.items, showRing: sim.phase === 'play' || sim.phase === 'kickoff' || (sim.phase === 'pens' && sim.pens.shooter === sim.human), charge: sim.charging ? sim.charge : 0, aim: sim.charging && sim.ball.owner === 0 ? sim.aimFor(sim.human, sim.input.mx) : null };
}
function lerpView(a, b, k) {
  const L = (x, y) => x + (y - x) * k, LA = (x, y) => { let d = y - x; d = Math.atan2(Math.sin(d), Math.cos(d)); return x + d * k; };
  return { players: a.players.map((p, i) => { const q = b.players[i]; return Object.assign({}, k < 0.5 ? p : q, { x: L(p.x, q.x), z: L(p.z, q.z), face: LA(p.face, q.face), phase: L(p.phase, q.phase), t: L(p.t, q.t) }); }),
    ball: { x: L(a.ball.x, b.ball.x), y: L(a.ball.y, b.ball.y), z: L(a.ball.z, b.ball.z) }, trail: b.trail, items: [] };
}

/* ---------------- events -> sound, fx, words ---------------- */
function handleEvents() {
  const evs = sim.events.splice(0);
  RS.log = RS.log || []; for (const e of evs) { RS.log.push(e.type); } if (RS.log.length > 800) RS.log.splice(0, 300);
  for (const e of evs) {
    const p = e.p !== undefined ? sim.players[e.p] : null;
    switch (e.type) {
      case 'kick': Audio.play('kick', Math.min(1, e.pw)); if (e.pw > 0.75) world.spark(sim.ball.x, 0.2, sim.ball.z, '#ffffff', 6, 2, 0.35, 0.3); break;
      case 'touch': Audio.play('touch'); break;
      case 'pass': if (e.lob) Audio.play('whoosh'); break;
      case 'shot':
        if (p.team === 0) { world.punch(e.armed ? 0.8 : 0.35); if (e.perfect) callout('PERFECT STRIKE!', '#4dff7a'); if (e.chip) callout('CHIP!', '#ffd23a'); if (e.kind === 'volley') callout('VOLLEY!', '#3cf0ff'); if (e.kind === 'header') callout('HEADER!', '#3cf0ff'); }
        if (e.armed === 'rocket') { Audio.play('rocket'); callout('ROCKET SHOT!', '#ff7a1f'); world.spark(sim.ball.x, 0.4, sim.ball.z, '#ff7a1f', 24, 5, 0.7, 0.6); }
        if (e.armed === 'banana') { Audio.play('banana'); callout('BANANA KICK!', '#ffe23a'); }
        if (e.armed === 'bicycle') { callout('BICYCLE KICK!', '#c77dff'); world.punch(1); }
        world.excite = Math.max(world.excite, 0.35); break;
      case 'bicycleStart': Audio.play('whoosh'); break;
      case 'save': Audio.play('save');
        if (p.team === 1) { callout(e.smother ? 'SMOTHERED BY JAXON!' : e.parry ? 'JAXON PARRIES!' : 'JAXON SAVES!', '#ff6a5a'); say(4, pick(LINES.jSave)); Audio.play('groan'); world.groanV = 1; }
        else { callout('MAYA SAVES!', '#ffd23a'); Audio.play('roar'); world.excite = 0.8; }
        world.spark(sim.ball.x, sim.ball.y, sim.ball.z, '#ffffff', 10, 3, 0.4, 0.4); break;
      case 'dive': break;
      case 'post': Audio.play('post'); Audio.play('ooh'); callout(e.bar ? 'OFF THE BAR!' : 'OFF THE POST!', '#ffd23a'); world.punch(0.5); world.groanV = 0.7; break;
      case 'net': world.rippleNet(e.x, e.y, e.z, e.v); if (e.v > 2) Audio.play('net'); break;
      case 'miss': if (e.team === 0) { Audio.play('groan'); world.groanV = 1; callout(e.over ? 'OVER THE BAR!' : 'JUST WIDE!', '#ffb0d0'); } else { Audio.play('roar'); world.excite = 0.4; } break;
      case 'goal': onGoal(e); break;
      case 'tackle': if (e.won) { Audio.play('tackle'); if (p === sim.human) callout('CLEAN TACKLE!', '#3cf0ff'); } break;
      case 'slide': Audio.play('tackle'); break;
      case 'skill': Audio.play('skill'); callout(e.name + (e.bit ? (e.bit > 1 ? ' ×' + e.bit : '') : ''), '#ff7cc4'); if (e.bit) { world.excite = Math.max(world.excite, 0.5); Audio.play('ooh'); if (Math.random() < 0.4) say(0, pick(LINES.rSkill), 1.4); } break;
      case 'bite': break;
      case 'bounce': if (e.v === undefined && p) { callout('BOUNCED OFF!', '#3cf0ff'); } break;
      case 'item': Audio.play('item'); callout(ITEMS[e.k].name + '!', ITEMS[e.k].color); break;
      case 'armed': Audio.play('item'); break;
      case 'speed': Audio.play('speed'); callout('SPEED BURST!', '#3cf0ff'); break;
      case 'starFull': callout('STAR POWER: FREE ITEM!', '#ffd23a'); break;
      case 'whistle': Audio.play('whistle', e.long); break;
      case 'out': Audio.play('whistle'); break;
      case 'corner': callout('CORNER!', '#fff'); break;
      case 'block': callout('BLOCKED!', '#ffb0d0'); Audio.play('save'); break;
      case 'turnover': break;
      case 'call': callout('PASS IT!', '#ff7cc4'); break;
      case 'golden': banner('GOLDEN GOAL!', 'Next goal wins it', 2.4, 'gold'); break;
      case 'pens': banner('PENALTIES!', 'Riley vs Jaxon. Best of three.', 2.6, 'gold'); Audio.musicVol(0.15); break;
      case 'penSetup': if (e.team === 0) callout('RILEY STEPS UP', '#ff7cc4'); else callout('NICO VS MAYA', '#ffd23a'); break;
      case 'penResult': if (e.scored) { Audio.play('net'); if (e.team === 0) { Audio.play('roar'); world.excite = 1; callout('SCORES!', '#4dff7a'); world.confetti(0, 3, -P.HL, 120); } else { Audio.play('groan'); callout('NICO SCORES', '#ff6a5a'); } } else { if (e.team === 0) { Audio.play('groan'); callout('SAVED!', '#ff6a5a'); say(4, pick(LINES.jSave)); } else { Audio.play('roar'); world.excite = 1; callout('MAYA SAVES!', '#4dff7a'); } } break;
      case 'end': onEnd(e); break;
    }
  }
}
function onGoal(e) {
  const mine = e.team === 0; const scorer = sim.players[e.by] || sim.human;
  Audio.play('net'); world.punch(1.4); seq = { t: 0, mine, by: e.by, stage: 'slowmo', golden: e.golden, armed: e.armed, chip: e.chip, goalClock: sim.clock };
  if (mine) {
    Audio.play('roar'); Audio.play('horn'); world.excite = 1;
    const kind = e.armed === 'rocket' ? 'ROCKET GOAL!' : e.armed === 'banana' ? 'BANANA GOAL!' : e.armed === 'bicycle' ? 'BICYCLE KICK GOAL!' : e.chip ? 'WHAT A CHIP!' : scorer === sim.human ? 'GOOOAL!' : 'GOAL!';
    banner(kind, (scorer === sim.human ? 'RILEY #9' : scorer.name) + (e.golden ? ' · GOLDEN GOAL!' : ''), 2.8, 'goal');
    world.confetti(-P.GW / 2, 2.4, -P.HL - 1, 260, 7); world.confetti(P.GW / 2, 2.4, -P.HL - 1, 260, 7);
    if (world.themeName !== 'day') for (let i = 0; i < 6; i++) setTimeout(() => world.firework((Math.random() - 0.5) * 50, -P.HL - 10 - Math.random() * 6), i * 260);
  } else { Audio.play('groan'); world.groanV = 1.2; banner('RED ROCKETS SCORE', (scorer ? scorer.name : 'NICO') + ' beats Maya', 2.2, 'bad'); say(4, 'YESSS! Twin Cup is mine!'); }
}
function startCelebration() {
  const mine = seq.mine; const scorer = sim.players[seq.by] || sim.human; seq.scorer = scorer;
  const t0 = sim.clock;
  if (mine) {
    const styles = ['kneeslide', 'flip', 'airplane', 'cheer']; let st = styles[(sim.score[0] - 1) % styles.length]; seq.style = st;
    const corner = { x: Math.sign(scorer.x || 1) * (P.HW - 3), z: -P.HL + 5 };
    if (scorer === sim.human) {
      scorer.celebrate = st === 'kneeslide' ? { pose: 'airplane', t0, x: corner.x, z: corner.z, slideAt: 1.3 } : st === 'airplane' ? { pose: 'airplane', t0, x: corner.x, z: corner.z } : st === 'flip' ? { pose: 'flip', t0, x: scorer.x, z: scorer.z, speed: 0.9 } : { pose: 'cheer', t0, x: scorer.x, z: scorer.z };
      say(0, pick(LINES.rGoal), 2.6);
    } else scorer.celebrate = { pose: 'cheer', t0, x: scorer.x, z: scorer.z };
    for (const p of sim.players) { if (p === scorer) continue; if (p.team === 0 && p.role !== 'GK') p.celebrate = { pose: 'airplane', t0, x: scorer.x + (p.i - 1.5) * 1.1, z: scorer.z + 1.2, arriveSwitch: 'pump' }; else if (p.team === 0) p.celebrate = { pose: 'cheer', t0, x: p.x, z: p.z }; else p.celebrate = { pose: p === sim.jaxon ? 'sad' : 'sad', t0, x: p.x, z: p.z }; }
    setTimeout(() => sim && say(4, pick(LINES.jSad)), 1800);
  } else {
    for (const p of sim.players) p.celebrate = p.team === 1 ? { pose: p === scorer ? 'airplane' : 'cheer', t0, x: p === scorer ? scorer.x * 0.5 : p.x, z: p === scorer ? P.HL - 6 : p.z } : { pose: 'sad', t0, x: p.x, z: p.z };
  }
  seq.stage = 'celebrate'; seq.t = 0;
}
function celebrateTick() {
  for (const p of sim.players) { const c = p.celebrate; if (!c) continue; const age = sim.clock - c.t0;
    if (c.slideAt && age > c.slideAt && c.pose !== 'kneeslide') { c.pose = 'kneeslide'; c.x = p.x + p.vx * 0.5; c.z = p.z + p.vz * 0.5; Audio.play('roar'); world.spark(p.x, 0.1, p.z, '#ffffff', 8, 1.5, 0.4, 0.5); }
    if (c.arriveSwitch && Math.hypot(c.x - p.x, c.z - p.z) < 0.6) { c.pose = c.arriveSwitch; c.arriveSwitch = null; }
    if (c.pose === 'kneeslide') { p.vx *= 0.97; p.vz *= 0.97; }
  }
}
function startReplay() {
  const t1 = seq.goalClock + 0.7, t0 = seq.goalClock - 3.4;
  const frames = replayBuf.filter(f => f.c >= t0 && f.c <= t1); if (frames.length < 10) return finishGoal();
  replay = { frames, t: frames[0].c, t1: frames[frames.length - 1].c, speed: 0.5, goalC: seq.goalClock }; seq.stage = 'replay';
  document.body.classList.add('replaying'); Audio.crowd(0.3);
}
function skipReplay() { if (!replay) return; replay = null; document.body.classList.remove('replaying'); finishGoal(); }
function finishGoal() { replay = null; document.body.classList.remove('replaying'); seq = null; for (const p of sim.players) p.celebrate = null; sim.afterGoal(); Audio.crowd(0.5); }
function replayView(dt) {
  replay.t += dt * replay.speed * Math.max(1, RS.speed); const f = replay.frames; if (replay.t >= replay.t1) { skipReplay(); return null; }
  let i = 0; while (i < f.length - 2 && f[i + 1].c < replay.t) i++;
  const a = f[i], b = f[i + 1], k = Math.max(0, Math.min(1, (replay.t - a.c) / ((b.c - a.c) || 1)));
  const v = lerpView(a.v, b.v, k); v.phaseR = (replay.t - f[0].c) / (replay.t1 - f[0].c); return v;
}
function onEnd(e) {
  RS.mode = 'ended'; const win = e.winner === 0; const r = cfg.cup ? CUP[cfg.round] : null;
  setTimeout(() => {
    Audio.musicVol(0.5); for (const p of sim.players) { p.act = null; p.celebrate = { pose: (p.team === 0) === win ? (p === sim.human ? 'cheer' : 'pump') : 'sad', t0: sim.clock, x: p.x, z: p.z }; }
    let medal = null, trophy = false;
    if (win) { medal = r ? r.medal : (cfg.diff === 'hard' ? 'gold' : cfg.diff === 'medium' ? 'silver' : 'bronze'); Audio.play('fanfare', 1); Audio.play('roar'); world.confetti(sim.human.x, 4, sim.human.z, 400, 8);
      const list = store.get('medals', []); list.push({ type: medal, round: r ? r.name : 'FRIENDLY', diff: cfg.diff, score: sim.score.slice(), pens: e.pens || null, date: new Date().toISOString().slice(0, 10) });
      if (r && cfg.round === 2) { trophy = true; list.push({ type: 'trophy', round: 'TWIN CUP CHAMPION', diff: cfg.diff, score: sim.score.slice(), date: new Date().toISOString().slice(0, 10) }); }
      store.set('medals', list);
      if (r) { cupRound = cfg.round === 2 ? 0 : cfg.round + 1; store.set('cupRound', cupRound); }
      say(4, trophy ? "Okay, okay... you're the champion." : 'Rematch. Tomorrow. Backyard.', 3);
    } else { Audio.play('fanfare', 9); say(4, 'Twin Cup belongs to JAXON!', 3); }
    RS.lastResult = { win, medal, trophy, score: sim.score.slice(), pens: e.pens || null };
    const el = $('#result'); el.querySelector('.medal').className = 'medal ' + (trophy ? 'trophy' : medal || 'none');
    el.querySelector('.medal span').textContent = trophy ? '🏆' : win ? '★' : '';
    el.querySelector('h2').textContent = trophy ? 'TWIN CUP CHAMPION!' : win ? `${medal.toUpperCase()} MEDAL!` : 'JAXON WINS THIS ONE';
    el.querySelector('.score').textContent = `Pink Comets ${sim.score[0]} – ${sim.score[1]} Red Rockets` + (e.pens ? `  (pens ${e.pens[0]}–${e.pens[1]})` : '');
    const S = sim.stats; el.querySelector('.stats').innerHTML = `<span>Goals <b>${S.goals}</b></span><span>Shots <b>${S.shots}</b></span><span>Skill moves <b>${S.skills}</b></span><span>Tackles <b>${S.tackles}</b></span><span>Jaxon saves <b>${S.jSaves}</b></span>`;
    $('#nextBtn').textContent = win && r && cfg.round < 2 ? `Next: ${CUP[cupRound].name}` : win && trophy ? 'Play the Cup Again' : 'Rematch';
    $('#hud').classList.remove('on'); $('#touch').classList.remove('on'); show('result'); RS.mode = 'result';
  }, 2200);
}

/* ---------------- main loop ---------------- */
function frame(now) {
  requestAnimationFrame(frame);
  let rdt = Math.min(0.05, (now - last) / 1000); last = now; if (document.hidden) return;
  let view = null, cam = { mode: 'menu' };
  if (sim && RS.mode !== 'title') {
    if (!paused) {
      sim.input = RS.auto ? sim.input : gatherInput(); sim.auto = RS.auto;
      let ts = RS.speed;
      if (seq) { seq.t += rdt * Math.max(1, RS.speed); if (seq.stage === 'slowmo') { ts *= seq.t < 1.1 ? 0.25 : 0.6; if (seq.t > 1.7) startCelebration(); } else if (seq.stage === 'celebrate') { celebrateTick(); if (seq.t > (seq.mine ? 3.4 : 2.2)) { if (seq.mine && !RS.noReplay) startReplay(); else finishGoal(); } } }
      if (!replay) { acc += rdt * ts; let n = 0; while (acc >= 1 / 60 && n < 12 * Math.max(1, RS.speed)) { sim.step(1 / 60); acc -= 1 / 60; n++; } if (n > 0) handleEvents(); }
      if (!replay && sim && (sim.phase === 'play' || sim.phase === 'goal' || sim.phase === 'kickoff' || sim.phase === 'dead')) { const lv = liveView(); const lb = replayBuf[replayBuf.length - 1]; if (!lb || sim.clock - lb.c > 1 / 40) { replayBuf.push({ c: sim.clock, v: JSON.parse(JSON.stringify({ players: lv.players, ball: lv.ball, trail: lv.trail })) }); if (replayBuf.length > 300) replayBuf.shift(); } }
      if (bannerT > 0) { bannerT -= rdt; if (bannerT <= 0) $('#banner').classList.remove('on'); }
      if (callT > 0) { callT -= rdt; if (callT <= 0) $('#callout').classList.remove('pop'); }
      // crowd: wave now and then, chants
      if (sim.phase === 'play' && Math.random() < rdt / 22 && world.waveA < -9) { world.waveA = -0.5; Audio.play('chant'); }
      Audio.setIntensity(Math.min(1, Math.max(0, (12 - Math.abs(sim.ball.z + P.HL)) / 12)));
    }
    if (replay) { view = replayView(rdt); if (view) cam = { mode: 'replay', phase: view.phaseR }; }
    if (!view && sim) {
      view = liveView();
      if (seq && seq.stage === 'celebrate') cam = { mode: 'celebrate', target: seq.scorer || sim.human, a0: seq.mine ? 0.6 : 2.5 };
      else if (seq && seq.stage === 'slowmo') cam = { mode: 'play' };
      else if (sim.phase === 'pens') { const sh = sim.pens.shooter; cam = { mode: 'pens', target: { x: sh.x, z: sh.z }, goalZ: sh.team === 0 ? -P.HL : P.HL }; }
      else if (RS.mode === 'result' || RS.mode === 'ended') cam = RS.mode === 'result' ? { mode: 'podium', target: sim.lastResultTarget || sim.human } : { mode: 'play' };
      else cam = { mode: 'play' };
    }
    if (RS.mode === 'result') { view.showRing = false; view.aim = null; cam.noTags = true; }
    world.render(view, paused ? 0 : rdt * (seq && seq.stage === 'slowmo' && seq.t < 1.1 ? 0.35 : 1), cam);
    updateBubbles(rdt, view); if (!paused) updateHud();
    if (!autoChecked && sim.phase === 'play') { fpsT += rdt; fpsN++; if (fpsT > 3) { autoChecked = true; const fps = fpsN / fpsT; RS.fps = fps; if (fps < 26 && world.quality !== 'low') world.setQuality(world.quality === 'high' ? 'med' : 'low'); else if (fps < 40 && world.quality === 'high') world.setQuality('med'); } }
  } else { world.render(null, rdt, cam); }
}

/* ---------------- boot ---------------- */
function boot() {
  const q0 = quality === 'auto' ? (isTouch() && Math.min(screen.width, screen.height) < 500 ? 'med' : 'high') : quality;
  world = new World($('#gl'), q0); world.setTheme('night'); RS.world = world;
  setupTouch();
  $('#cupBtn').onclick = startCup; $('#quickBtn').onclick = startQuick;
  $('#howBtn').onclick = () => show('how'); $$('.backBtn').forEach(b => b.onclick = () => toTitle());
  $('#medalsBtn').onclick = () => { const m = store.get('medals', []); $('#medalList').innerHTML = m.length ? m.slice().reverse().map(x => `<div class="mrow ${x.type}"><i>${x.type === 'trophy' ? '🏆' : x.type === 'gold' ? '🥇' : x.type === 'silver' ? '🥈' : '🥉'}</i><b>${x.round}</b><span>${x.score[0]}–${x.score[1]}${x.pens ? ` (p ${x.pens[0]}–${x.pens[1]})` : ''} · ${DIFF[x.diff] ? DIFF[x.diff].name : ''} · ${x.date}</span></div>`).join('') : '<p>No medals yet. Beat Jaxon to win one!</p>'; show('medals'); };
  $('#resumeBtn').onclick = togglePause; $('#quitBtn').onclick = toTitle; $('#pauseBtn').onclick = togglePause;
  $('#nextBtn').onclick = () => { if (cfg.cup) startCup(); else startMatch(cfg); }; $('#menuBtn').onclick = toTitle;
  $$('.muteBtn').forEach(b => { b.onclick = toggleMute; b.textContent = Audio.muted ? '🔇' : '🔊'; });
  const chip = (id, key, def, fn) => { const el = $(id); const v = store.get(key, def); el.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.v === String(v)); b.onclick = () => { store.set(key, isNaN(+b.dataset.v) ? b.dataset.v : +b.dataset.v); el.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); fn && fn(b.dataset.v); }; }); };
  chip('#diffChip', 'diff', 'medium'); chip('#lenChip', 'length', 150);
  chip('#qualChip', 'quality', 'auto', v => { quality = v; world.setQuality(v === 'auto' ? 'high' : v); });
  document.addEventListener('pointerdown', () => Audio.init(), { once: false });
  toTitle(); requestAnimationFrame(frame);
}
boot();
