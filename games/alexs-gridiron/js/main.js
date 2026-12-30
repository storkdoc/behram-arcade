/* Alex's Gridiron — menus, input, cameras, Film Room, online host loop. */
import { World } from './world.js';
import { Sound } from './audio.js';
import {
  createMatch, fourthScenario, lockAndSnap, snap, step, setInput, snapshot,
  cpuCall, autoCoach, DEFAULT_SLIDERS, simUntilWhistle,
} from './sim.js';
import { TEAMS, OFF_ROLES, DEF_ROLES, rosterFor } from './teams.js';
import { OFF_PLAYS, DEF_PLAYS, FOURTH_OFF, FOURTH_DEF, playById } from './plays.js';

const $ = id => document.getElementById(id);
const show = (id, on = true) => $(id).classList.toggle('on', on);
const canvas = $('gl');
let world;
try { world = new World(canvas, matchMedia('(pointer:coarse)').matches ? 'med' : 'high'); }
catch (err) {
  console.warn('WebGL unavailable', err);
  world = { mode: 'broadcast', cam: { position: { set() {} }, lookAt() {} }, setTeams() {}, sync() {}, tick() {}, render() {}, setQuality() {} };
}
const Net = window.GridironNet;

const App = {
  screen: 'title', G: null, mode: 'solo', online: null, slot: 0,
  pick: { team: 0, role: 'LG', home: 'hk', away: 'ir', qlen: 300, wx: 'rain', ctrl: 'player', side: 0 },
  sliders: Object.assign({}, DEFAULT_SLIDERS),
  keys: {}, stick: { x: 0, y: 0, on: false }, sprint: false, act: false,
  paused: false, last: 0, replay: null, savedFourth: null, locked: false, remoteLock: false,
};
window.GRIDIRON = App;

function hideAll() { for (const id of ['title', 'setup', 'exh', 'callscr', 'film', 'final', 'how', 'settings', 'online']) show(id, false); }
function go(screen) {
  App.screen = screen; hideAll();
  const map = { title: 'title', setup: 'setup', exh: 'exh', call: 'callscr', film: 'film', final: 'final', how: 'how', settings: 'settings', online: 'online' };
  if (map[screen]) show(map[screen], true);
  const playing = screen === 'play' || screen === 'call';
  $('hud').classList.toggle('on', screen === 'play' || screen === 'film');
  $('touch').classList.toggle('on', (screen === 'play') && matchMedia('(pointer:coarse)').matches);
  document.body.classList.toggle('ingame', playing || screen === 'film');
}

function fillTeams(el, chosen, cb) {
  el.innerHTML = '';
  for (const t of TEAMS) {
    const b = document.createElement('button');
    b.className = 'card' + (t.id === chosen ? ' on' : '');
    b.innerHTML = `<b>${t.city} ${t.name}</b><small>${t.abbr}</small>`;
    b.onclick = () => { Sound.play('ui'); cb(t.id); fillTeams(el, t.id, cb); };
    el.appendChild(b);
  }
}
function fillRoles(teamIdx) {
  const box = $('rolePick'); box.innerHTML = '';
  const roles = OFF_ROLES.concat(DEF_ROLES);
  const roster = rosterFor(teamIdx === 0 ? App.pick.home : App.pick.away, 7);
  const all = roster.offense.concat(roster.defense);
  for (const role of roles) {
    const ath = all.find(p => p.role === role);
    const b = document.createElement('button');
    b.className = 'card' + (App.pick.role === role ? ' on' : '');
    b.innerHTML = `<b>${role}</b><small>${ath ? ath.name + ' #' + ath.num : ''}</small>`;
    b.onclick = () => { App.pick.role = role; fillRoles(teamIdx); };
    box.appendChild(b);
  }
}

function openFourth() {
  App.mode = 'fourth';
  $('setupTitle').textContent = 'FOURTH & ONE';
  $('setupBlurb').textContent = 'Trail 24–20. Eight seconds. Fourth and goal at the one. Choose a sideline, then any of the 22.';
  fillTeams($('teamPick'), App.pick.team === 0 ? App.pick.home : App.pick.away, id => {
    if (App.pick.team === 0) App.pick.home = id; else App.pick.away = id;
  });
  const side = document.createElement('div');
  $('teamPick').prepend(side);
  fillRoles(App.pick.team);
  go('setup');
}

function startFourth() {
  const seed = 4242;
  const G = fourthScenario({ seed, home: App.pick.home, away: App.pick.away, weather: 'rain', sliders: App.sliders });
  G.user = { team: App.pick.team, role: App.pick.role, mode: App.pick.ctrl || 'player' };
  G.players.forEach(p => { if (p.role === App.pick.role) p.userSkill = 0.86; });
  G.humanTeams = [App.pick.team === 0, App.pick.team === 1];
  App.G = G; App.savedFourth = { seed, home: App.pick.home, away: App.pick.away, role: App.pick.role, team: App.pick.team };
  world.setTeams(G.homeId, G.awayId, G.weather);
  openCall();
}

function startExhibition() {
  const G = createMatch({
    seed: (Math.random() * 1e9) | 0, home: App.pick.home, away: App.pick.away,
    quarterLen: +$('qlen').value, weather: $('wx').value, sliders: App.sliders, difficulty: 1,
  });
  App.pick.ctrl = $('mode').value; App.pick.team = +$('side').value;
  const kickRole = App.pick.team === 0 ? 'K' : 'KR';
  G.user = { team: App.pick.team, role: kickRole, mode: App.pick.ctrl };
  App.pick.role = kickRole;
  G.humanTeams = [App.pick.team === 0, App.pick.team === 1];
  App.G = G; App.mode = 'exh';
  world.setTeams(G.homeId, G.awayId, G.weather);
  openCall();
}

function startPunt() {
  const G = createMatch({ seed: 77, drill: 'punt', weather: 'rain', sliders: App.sliders, home: App.pick.home, away: App.pick.away });
  G.user = { team: 0, role: 'P', mode: 'player' };
  G.stPlay = 'punt';
  App.G = G; App.mode = 'punt';
  world.setTeams(G.homeId, G.awayId, G.weather);
  lockAndSnap(G); snap(G); go('play'); Sound.play('hut');
}

function mySide() { return App.G ? (App.G.user ? App.G.user.team : 0) : 0; }
function onOffense() { return App.G && App.G.possession === mySide(); }

function drawDiagram(c, play) {
  const g = c.getContext('2d');
  g.fillStyle = '#0d1a12'; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = 'rgba(255,255,255,.35)'; g.strokeRect(8, 40, 144, 1);
  const spots = [['WRX', 18], ['SLOT', 42], ['TE', 108], ['WRZ', 142], ['QB', 80], ['HB', 80]];
  g.fillStyle = '#e8c15a';
  for (const [role, x] of spots) {
    const y = role === 'QB' ? 68 : role === 'HB' ? 78 : 46;
    g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill();
    const route = play.routes && play.routes[role];
    if (!route) continue;
    g.strokeStyle = '#9ad7ff'; g.beginPath(); g.moveTo(x, y);
    const end = route === 'slant' || route === 'drag' ? [x + (x < 80 ? 28 : -28), y - 16] : route === 'go' || route === 'fade' || route === 'seam' ? [x, 12] : route === 'flat' ? [x + (x < 80 ? -10 : 10), y - 8] : [x, y - 22];
    g.lineTo(end[0], end[1]); g.stroke();
  }
}

function openCall() {
  const G = App.G;
  if (G.user && !G.stPlay && (G.user.role === 'K' || G.user.role === 'KR' || G.user.role === 'P')) G.user.role = App.savedRole || 'QB';
  if (G.stPlay === 'kickoff' || G.phase === 'final' || G.gameOver) { beginSnap(); return; }
  if (G.needPAT || G.stPlay === 'xp') { G.stPlay = 'xp'; beginSnap(); return; }
  go('call');
  const off = onOffense();
  $('callTitle').textContent = off ? 'OFFENSE — CALL IT' : 'DEFENSE — CALL IT';
  const sit = { down: G.down, toGo: G.toGo, yard: G.ballOn, clock: G.clock, scoreDiff: 0, quarter: G.quarter };
  let list;
  if (G.fourth) list = off ? OFF_PLAYS.filter(p => FOURTH_OFF.includes(p.id)) : DEF_PLAYS.filter(p => FOURTH_DEF.includes(p.id));
  else if (G.down === 4 && off) list = [{ id: 'punt', name: 'Punt', read: 'Flip the field.' }, { id: 'fg', name: 'Field Goal', read: 'Take the points.' }].concat(OFF_PLAYS.filter(p => ['dive', 'sneak', 'slant'].includes(p.id)));
  else list = off ? OFF_PLAYS.filter(p => !['kneel', 'spike'].includes(p.id)) : DEF_PLAYS;
  const cards = $('playCards'); cards.innerHTML = '';
  App.choice = list[0].id;
  for (const p of list) {
    const b = document.createElement('button');
    b.className = 'card' + (p.id === App.choice ? ' on' : '');
    b.innerHTML = `<canvas class="diagram" width="160" height="90"></canvas><b>${p.name}</b><small>${p.form || p.front || ''} · ${p.read || ''}</small>`;
    drawDiagram(b.querySelector('canvas'), p);
    b.onclick = () => { App.choice = p.id; [...cards.children].forEach(c => c.classList.remove('on')); b.classList.add('on'); $('callRead').textContent = p.read || ''; Sound.play('ui'); };
    cards.appendChild(b);
  }
  $('callRead').textContent = list[0].read || 'Your call stays private until the snap.';
}

function beginSnap() {
  const G = App.G;
  const off = onOffense();
  if (App.mode === 'online' && Net && Net.st.status === 'connected') {
    if (Net.st.role === 'guest') { Net.send({ t: 'lock' }); Net.send({ t: 'pick', id: App.choice }); }
    else {
      if (off) G.pendingOff = App.choice; else G.pendingDef = App.choice;
      if (!G.pendingOff) G.pendingOff = cpuCall(G, G.possession);
      if (!G.pendingDef) G.pendingDef = cpuCall(G, 1 - G.possession);
    }
  } else {
    if (off) { G.pendingOff = App.choice || cpuCall(G, G.possession); G.pendingDef = cpuCall(G, 1 - G.possession); }
    else { G.pendingDef = App.choice || cpuCall(G, 1 - G.possession); G.pendingOff = cpuCall(G, G.possession); }
  }
  if (G.pendingOff === 'punt' || G.pendingOff === 'fg') G.stPlay = G.pendingOff;
  if (App.mode === 'online' && Net.st.role === 'guest') { go('play'); return; }
  lockAndSnap(G);
  if (G.user) for (const p of G.players) if (p.team === G.user.team && p.role === G.user.role) p.userSkill = 0.86;
  Sound.unlock(); Sound.play('set');
  setTimeout(() => { if (App.G === G && (G.phase === 'presnap' || G.phase === 'select')) { snap(G); Sound.play('hut'); go('play'); } }, G.fourth ? 900 : 500);
  go('play');
  paintHud();
}

function paintHud() {
  const G = App.G; if (!G) return;
  const H = TEAMS.find(t => t.id === G.homeId), A = TEAMS.find(t => t.id === G.awayId);
  $('hAbbr').textContent = H.abbr; $('aAbbr').textContent = A.abbr;
  $('hSc').textContent = G.score[0]; $('aSc').textContent = G.score[1];
  const m = Math.floor(G.clock / 60), s = Math.floor(G.clock % 60);
  $('bugMid').textContent = (G.quarter > 4 ? 'OT' : 'Q' + G.quarter) + '  ' + m + ':' + String(s).padStart(2, '0');
  const spot = G.ballOn <= 50 ? ('OWN ' + G.ballOn) : ('OPP ' + (100 - G.ballOn));
  $('bugDn').textContent = G.stPlay ? String(G.stPlay).toUpperCase() : (['', '1st', '2nd', '3rd', '4th'][G.down] + ' & ' + G.toGo + '   ' + spot);
  $('call').textContent = G.commentary || G.message || '';
  const u = G.user;
  const play = onOffense() ? (G.offPlay || playById(G.pendingOff || 'inside')) : (G.defPlay || playById(G.pendingDef || 'cover3'));
  const role = u ? u.role : '';
  $('assign').textContent = u ? (role + ' · ' + (play && play.read ? play.read : 'Play your assignment through the whistle.')) : '';
  const act = $('tAct');
  if (act) act.textContent = contextAction(G, role);
}
function contextAction(G, role) {
  if (!G) return 'ACTION';
  if (G.phase === 'presnap' || G.stPlay === 'kickoff') return G.stPlay === 'kickoff' ? 'KICK' : 'SNAP';
  if (role === 'QB') return 'THROW';
  if (role === 'K' || role === 'P') return 'KICK';
  if (['WRX', 'WRZ', 'SLOT', 'TE', 'HB'].includes(role)) return 'CATCH';
  if (['LT', 'LG', 'C', 'RG', 'RT', 'FB'].includes(role)) return 'BLOCK';
  if (['LE', 'RE', 'DT', 'NT'].includes(role)) return 'RUSH';
  if (['LCB', 'RCB', 'FS', 'SS'].includes(role)) return 'BREAK';
  return 'TACKLE';
}

function openFilm() {
  const G = App.G; go('film');
  const gr = G.grade || { score: 0, text: '' };
  $('filmGrade').textContent = (gr.role || '') + ' grade ' + gr.score + ' — ' + (gr.text || '');
  $('filmEvents').textContent = (G.events || []).filter(e => e.type !== 'block').slice(0, 12).map(e => e.type + (e.role || e.by || '')).join(' · ');
  drawFilm(G);
  const box = $('filmRoles'); box.innerHTML = '';
  for (const role of OFF_ROLES.concat(DEF_ROLES)) {
    const b = document.createElement('button'); b.className = 'ghost'; b.textContent = role;
    b.onclick = () => { App.pick.role = role; App.pick.team = OFF_ROLES.includes(role) ? 0 : 1; };
    box.appendChild(b);
  }
  $('hud').classList.add('on'); paintHud();
}

function drawFilm(G) {
  const c = $('filmPath'), g = c.getContext('2d');
  g.fillStyle = '#0a1420'; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = '#2a4a32'; g.strokeRect(20, 16, c.width - 40, c.height - 32);
  const tape = (G.lastPlay && G.lastPlay.tape) || G.tape || [];
  const role = G.user && G.user.role;
  const idx = Math.max(0, G.players.findIndex(p => p.role === role && (!G.user || p.team === G.user.team)));
  const pts = tape.map(fr => fr.pl[idx]).filter(Boolean);
  if (pts.length) {
    const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]);
    const minX = Math.min(...xs) - 2, maxX = Math.max(...xs) + 2, minZ = Math.min(...zs) - 2, maxZ = Math.max(...zs) + 2;
    g.strokeStyle = '#e8c15a'; g.lineWidth = 3; g.beginPath();
    pts.forEach((pl, i) => {
      const x = 24 + ((pl[0] - minX) / Math.max(1, maxX - minX)) * (c.width - 48);
      const y = 20 + ((pl[1] - minZ) / Math.max(1, maxZ - minZ)) * (c.height - 44);
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    });
    g.stroke();
  }
  g.fillStyle = '#9ad'; g.font = '12px sans-serif'; g.fillText('Gold path = your movement. Same seed on retry.', 28, c.height - 8);
}

function endCheck() {
  const G = App.G; if (!G) return;
  if (G.gameOver || G.phase === 'final') {
    go('final');
    $('finalScore').textContent = G.home.team.city + ' ' + G.score[0] + '  —  ' + G.away.team.city + ' ' + G.score[1];
    const s = G.stats;
    $('box').textContent = ['', 'HOME', 'pass ' + s[0].cmp + '/' + s[0].att + '  ' + s[0].passYd + ' yd', 'rush ' + s[0].rushYd + ' yd', 'TD ' + s[0].td + '  FG ' + s[0].fg, '', 'AWAY', 'pass ' + s[1].cmp + '/' + s[1].att + '  ' + s[1].passYd + ' yd', 'rush ' + s[1].rushYd + ' yd', 'TD ' + s[1].td + '  FG ' + s[1].fg].join('\n');
    Sound.play('whistle');
    return;
  }
  if (G.phase === 'dead' || G.phase === 'film') {
    Sound.play('whistle');
    if (G.commentary) Sound.speak(G.commentary);
    if (G.result && (G.result.type === 'td' || G.result.type === 'deftd')) Sound.play('td');
    else if (G.result && G.result.type === 'tackle') Sound.play('hit');
    if (G.fourth || G.drill || App.mode === 'fourth' || App.mode === 'punt') openFilm();
    else { G.deadTimer = 0; step(G); if (G.phase === 'select' || G.phase === 'presnap') openCall(); }
  }
}

/* input */
addEventListener('keydown', e => {
  App.keys[e.code] = true;
  if (e.code === 'KeyC') world.mode = { broadcast: 'overhead', overhead: 'sideline', sideline: 'player', player: 'broadcast' }[world.mode];
  if (e.code === 'KeyP') App.paused = !App.paused;
  if (e.code === 'KeyM') Sound.toggle();
  if (e.code === 'Space' && App.screen === 'play') { App.act = true; e.preventDefault(); }
  if (e.code === 'KeyQ' && App.screen === 'play' && App.G && App.G.phase === 'presnap') openCall();
});
addEventListener('keyup', e => { App.keys[e.code] = false; if (e.code === 'Space') App.act = false; });
addEventListener('pointerdown', () => Sound.unlock(), { once: true });

const stick = $('stick'), knob = $('knob');
function stickTo(ev) {
  const r = stick.getBoundingClientRect();
  const x = (ev.clientX - r.left - r.width / 2) / (r.width / 2);
  const y = (ev.clientY - r.top - r.height / 2) / (r.height / 2);
  const m = Math.hypot(x, y) || 1, k = Math.min(1, m);
  App.stick.x = (x / m) * k; App.stick.y = (y / m) * k; App.stick.on = true;
  knob.style.left = 39 + App.stick.x * 36 + 'px'; knob.style.top = 39 + App.stick.y * 36 + 'px';
}
stick.addEventListener('pointerdown', e => { stick.setPointerCapture(e.pointerId); stickTo(e); });
stick.addEventListener('pointermove', e => { if (App.stick.on) stickTo(e); });
stick.addEventListener('pointerup', () => { App.stick.on = false; App.stick.x = App.stick.y = 0; knob.style.left = '39px'; knob.style.top = '39px'; });
$('tAct').onpointerdown = () => { App.act = true; };
$('tAct').onpointerup = () => { App.act = false; };
$('tSprint').onpointerdown = () => { App.sprint = true; };
$('tSprint').onpointerup = () => { App.sprint = false; };
$('tSnap').onclick = () => { if (App.G && App.G.phase === 'presnap') { snap(App.G); Sound.play('hut'); } };

function readInput() {
  let mx = 0, mz = 0;
  if (App.keys.KeyA || App.keys.ArrowLeft) mx -= 1;
  if (App.keys.KeyD || App.keys.ArrowRight) mx += 1;
  if (App.keys.KeyW || App.keys.ArrowUp) mz += 1;
  if (App.keys.KeyS || App.keys.ArrowDown) mz -= 1;
  if (App.stick.on) { mx = App.stick.x; mz = -App.stick.y; }
  const pad = navigator.getGamepads && navigator.getGamepads()[0];
  if (pad) {
    if (Math.abs(pad.axes[0]) > 0.18) mx = pad.axes[0];
    if (Math.abs(pad.axes[1]) > 0.18) mz = -pad.axes[1];
    if (pad.buttons[0] && pad.buttons[0].pressed) App.act = true;
    if (pad.buttons[7] && pad.buttons[7].pressed) App.sprint = true;
  }
  const sprint = App.sprint || App.keys.ShiftLeft || App.keys.ShiftRight;
  return { mx, mz, sprint, act: App.act, act2: false, aim: mx };
}

function loop(t) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (t - App.last) / 1000 || 0.016); App.last = t;
  const G = App.G;
  if (G && App.screen === 'play' && !App.paused && App.ready !== false) {
    const inp = readInput();
    setInput(G, 0, inp);
    if (App.mode === 'online' && Net.st.role === 'guest') Net.sendFast({ t: 'i', n: G.tick, inp });
    if (!(App.mode === 'online' && Net.st.role === 'guest')) {
      const steps = Math.max(1, Math.round(dt / (1 / 60)));
      for (let i = 0; i < steps; i++) step(G);
      if (App.mode === 'online' && Net.st.role === 'host') Net.sendFast({ t: 's', snap: snapshot(G, 1) });
    }
    if (G.phase === 'dead' || G.phase === 'film' || G.gameOver) endCheck();
    paintHud();
    world.sync(snapshot(G, mySide()), G.user, dt);
  } else if (G && App.screen === 'film') {
    world.sync(snapshot(G, mySide()), G.user, dt);
  } else {
    world.cam.position.set(26, 16, 28); world.cam.lookAt(26, 0, 60);
  }
  world.tick(dt, G ? G.weather : 'rain');
  world.render();
  Sound.crowd(G && G.phase === 'live' ? 0.55 : 0.22, dt);
  App.act = false;
}

/* buttons */
$('btnFourth').onclick = () => { Sound.unlock(); openFourth(); };
$('btnPlay').onclick = () => {
  Sound.unlock();
  fillTeams($('exHome'), App.pick.home, id => App.pick.home = id);
  fillTeams($('exAway'), App.pick.away, id => App.pick.away = id);
  go('exh');
};
$('btnPunt').onclick = () => { Sound.unlock(); startPunt(); };
$('btnHow').onclick = () => go('how');
$('btnHowBack').onclick = () => go('title');
$('btnSet').onclick = () => {
  const box = $('sliders'); box.innerHTML = '';
  for (const [k, lab] of [['passAcc', 'Pass accuracy'], ['runCov', 'Run coverage'], ['passCov', 'Pass coverage'], ['puntAcc', 'Punt accuracy'], ['puntPow', 'Punt power'], ['catchRel', 'Catch reliability'], ['tackle', 'Tackle reliability'], ['rain', 'Rain intensity']]) {
    const row = document.createElement('label'); row.style.display = 'block'; row.style.margin = '.4em 0';
    row.innerHTML = lab + ' <input type="range" min="0" max="100" value="' + App.sliders[k] + '"> <span>' + App.sliders[k] + '</span>';
    row.querySelector('input').oninput = e => { App.sliders[k] = +e.target.value; row.querySelector('span').textContent = e.target.value; };
    box.appendChild(row);
  }
  go('settings');
};
$('btnSetBack').onclick = () => go('title');
$('btnSetupBack').onclick = () => go('title');
  $('btnSetupGo').onclick = () => { App.savedRole = App.pick.role; startFourth(); };
$('btnExBack').onclick = () => go('title');
$('btnExGo').onclick = () => startExhibition();
$('btnLock').onclick = () => beginSnap();
$('btnAudible').onclick = () => openCall();
$('btnRetry').onclick = () => {
  const s = App.savedFourth;
  if (!s) return;
  App.savedRole = App.savedRole || 'LG';
  App.pick.role = App.pick.role;
  const G = fourthScenario({ seed: s.seed, home: s.home, away: s.away, weather: 'rain', sliders: App.sliders });
  const def = DEF_ROLES.includes(App.pick.role);
  G.user = { team: def ? 1 : 0, role: App.pick.role, mode: 'player' };
  App.G = G; world.setTeams(G.homeId, G.awayId, G.weather); openCall();
};
$('btnNext').onclick = () => {
  const G = App.G;
  if (G.fourth || G.drill) { go('title'); return; }
  G.deadTimer = 0; step(G); openCall();
};
$('btnFilmHome').onclick = () => go('title');
$('btnFinalHome').onclick = () => go('title');

function onlineStatus() {
  const st = Net.st;
  $('onStat').textContent = st.status === 'waiting' ? 'Waiting for the other sideline…' : st.status === 'connected' ? 'Connected.' : (st.error || st.status);
  $('onCode').textContent = st.code ? 'Backup code ' + st.code : '';
  if (st.status === 'connected' && App.screen === 'online') startOnlineMatch();
}
$('btnHost').onclick = () => {
  Sound.unlock(); App.mode = 'online'; App.slot = 0;
  $('onTitle').textContent = 'HOSTING'; go('online');
  Net.onMessage = onNet; Net.host();
  const iv = setInterval(() => { onlineStatus(); if (Net.st.status === 'connected' || App.screen !== 'online') clearInterval(iv); }, 250);
};
$('btnJoin').onclick = () => {
  Sound.unlock(); App.mode = 'online'; App.slot = 1;
  $('onTitle').textContent = 'JOINING'; go('online');
  Net.onMessage = onNet; Net.joinAny();
  const iv = setInterval(() => { onlineStatus(); if (Net.st.status === 'connected' || App.screen !== 'online') clearInterval(iv); }, 250);
};
$('btnOnBack').onclick = () => { Net.leave(); go('title'); };

function startOnlineMatch() {
  if (Net.st.role === 'host') {
    const G = createMatch({ seed: 2026, home: App.pick.home, away: App.pick.away, quarterLen: 120, weather: 'rain', sliders: App.sliders });
    G.user = { team: 0, role: App.pick.role || 'QB', mode: 'team' };
    G.user2 = { team: 1, role: 'MLB', mode: 'team' };
    G.humanTeams = [true, true];
    App.G = G; world.setTeams(G.homeId, G.awayId, G.weather);
    Net.send({ t: 'hello', seed: 2026, home: G.homeId, away: G.awayId });
    openCall();
  }
}
function onNet(m) {
  if (!m) return;
  if (m.t === 'hello' && Net.st.role === 'guest') {
    const G = createMatch({ seed: m.seed, home: m.home, away: m.away, quarterLen: 120, weather: 'rain' });
    G.user = { team: 1, role: 'MLB', mode: 'team' };
    G.humanTeams = [true, true];
    App.G = G; world.setTeams(G.homeId, G.awayId, G.weather); openCall();
  }
  if (m.t === 'pick' && Net.st.role === 'host' && App.G) {
    App.G.pendingDef = m.id; App.remoteLock = true;
  }
  if (m.t === 'lock' && Net.st.role === 'host') App.remoteLock = true;
  if (m.t === 'i' && Net.st.role === 'host' && App.G) setInput(App.G, 1, m.inp);
  if (m.t === 's' && Net.st.role === 'guest' && App.G && m.snap) {
    // guest renders host snapshot; keep local user
    const u = App.G.user; Object.assign(App.G, { phase: m.snap.phase, score: m.snap.score, clock: m.snap.clock, quarter: m.snap.quarter, down: m.snap.down, toGo: m.snap.toGo, ballOn: m.snap.ballOn, commentary: m.snap.commentary, message: m.snap.message });
    App.G.players = m.snap.players; App.G.ball = m.snap.ball; App.G.user = u;
    if (m.snap.phase === 'select') openCall();
    if (m.snap.gameOver) endCheck();
  }
}

world.setTeams('hk', 'ir', 'rain');
go('title');
world.loadPlayers().then(() => { App.ready = true; }).catch(err => { console.warn('player assets', err); App.ready = true; });
requestAnimationFrame(loop);
