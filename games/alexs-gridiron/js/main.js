/* Alex's Gridiron — menus, input, cameras, Film Room, online host loop. */
import { World } from './world.js';
import { Sound } from './audio.js';
import {
  createMatch, fourthScenario, lockAndSnap, snap, step, setInput, snapshot,
  cpuCall, autoCoach, DEFAULT_SLIDERS, simUntilWhistle, callTimeout,
} from './sim.js';
import { TEAMS, OFF_ROLES, DEF_ROLES, rosterFor } from './teams.js';
import { OFF_PLAYS, DEF_PLAYS, FOURTH_OFF, FOURTH_DEF, playById, artPoint } from './plays.js';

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
  sawLive: false,
};
window.GRIDIRON = App;
window.GRIDIRON.world = world;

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
  const w = c.width, h = c.height;
  g.fillStyle = '#0c1810'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,.16)';
  for (let i = 1; i < 6; i++) {
    const y = 16 + i * (h - 36) / 6;
    g.beginPath(); g.moveTo(12, y); g.lineTo(w - 12, y); g.stroke();
  }
  const los = h * 0.62;
  g.strokeStyle = '#f4f7ea'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(14, los); g.lineTo(w - 14, los); g.stroke();
  const spots = {
    WRX: [0.08, 0], SLOT: [0.22, 0], LT: [0.36, 0], LG: [0.43, 0], C: [0.50, 0], RG: [0.57, 0], RT: [0.64, 0], TE: [0.74, 0], WRZ: [0.92, 0],
    FB: [0.50, 0.16], QB: [0.50, 0.30], HB: [0.50, 0.44],
  };
  const routes = play.routes || {};
  const big = w > 400;
  for (const role of Object.keys(spots)) {
    const x = 16 + spots[role][0] * (w - 32);
    const y = los + spots[role][1] * (h - los - 8);
    const route = routes[role];
    if (route) {
      g.strokeStyle = '#b9e7ff'; g.lineWidth = big ? 4 : 2.5; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(x, y);
      const side = spots[role][0] < 0.5 ? -1 : 1;
      for (let i = 1; i <= 12; i++) {
        const rp = artPoint(route, i * 0.24, side);
        g.lineTo(x + rp[0] * (w / 36), y - rp[1] * (h / 22));
      }
      g.stroke();
      const end = artPoint(route, 12 * 0.24, side);
      const ex = x + end[0] * (w / 36), ey = y - end[1] * (h / 22);
      g.fillStyle = '#b9e7ff';
      g.beginPath(); g.moveTo(ex, ey - (big ? 7 : 5)); g.lineTo(ex - 4, ey + 3); g.lineTo(ex + 4, ey + 3); g.closePath(); g.fill();
    }
    g.fillStyle = ['QB', 'HB', 'FB'].includes(role) ? '#e8c15a' : '#f4f7fb';
    g.beginPath(); g.arc(x, y, big ? 7 : 4, 0, Math.PI * 2); g.fill();
    if (big) {
      g.fillStyle = '#e7eef8'; g.font = '700 12px sans-serif'; g.textAlign = 'center';
      g.fillText(role, x, y + 18);
    }
  }
  if (play.type === 'run' && play.carrier && spots[play.carrier]) {
    const x = 16 + spots[play.carrier][0] * (w - 32);
    const y = los + spots[play.carrier][1] * (h - los - 8);
    const hx = x + (play.hole || 0) * 10;
    g.strokeStyle = '#ffe08a'; g.lineWidth = big ? 5 : 3;
    g.beginPath(); g.moveTo(x, y); g.lineTo(hx, los - h * 0.30); g.stroke();
    g.fillStyle = '#ffe08a';
    g.beginPath(); g.moveTo(hx, los - h * 0.30 - 8); g.lineTo(hx - 5, los - h * 0.30 + 2); g.lineTo(hx + 5, los - h * 0.30 + 2); g.closePath(); g.fill();
  }
  if (!play.routes) {
    g.fillStyle = '#d7e6f5'; g.font = '700 18px sans-serif'; g.textAlign = 'center';
    g.fillText(play.name || '', w / 2, h * 0.4);
  }
}

function openCall() {
  const G = App.G;
  App.sawLive = false;
  if (G.user && !G.stPlay && (G.user.role === 'K' || G.user.role === 'KR' || G.user.role === 'P')) G.user.role = App.savedRole || 'QB';
  if (G.stPlay === 'kickoff' || G.phase === 'final' || G.gameOver) { beginSnap(); return; }
  if (G.needPAT || G.stPlay === 'xp') { G.stPlay = 'xp'; beginSnap(); return; }
  go('call');
  placeSticker();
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
    b.innerHTML = `<canvas class="diagram" width="320" height="168"></canvas><b>${p.name}</b><small>${p.form || p.front || ''} · ${p.read || ''}</small>`;
    drawDiagram(b.querySelector('canvas'), p);
    b.onclick = () => { App.choice = p.id; [...cards.children].forEach(c => c.classList.remove('on')); b.classList.add('on'); $('callRead').textContent = p.read || ''; drawDiagram($('callPreview'), p); Sound.play('ui'); };
    cards.appendChild(b);
  }
  $('callRead').textContent = list[0].read || 'Your call stays private until the snap.';
  drawDiagram($('callPreview'), list[0]);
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
  if (App.mode === 'online' && Net.st.role === 'host' && !(App.remoteLock && App.remotePick)) {
    const t0 = Date.now();
    const wait = () => {
      if (App.G !== G) return;
      if ((App.remoteLock && App.remotePick) || Date.now() - t0 > 8000) finishAlign(G);
      else setTimeout(wait, 80);
    };
    $('callRead').textContent = 'Waiting for the other sideline to lock in…';
    wait();
    return;
  }
  finishAlign(G);
}

function finishAlign(G) {
  lockAndSnap(G);
  if (G.user) for (const p of G.players) if (p.team === G.user.team && p.role === G.user.role) p.userSkill = 0.86;
  Sound.unlock(); Sound.play('set');
  App.remoteLock = false;
  App.remotePick = null;
  go('play');
  paintHud();
  placeSticker();
  // Offense snaps on input. Defense gets a short read, then the CPU snaps.
  const humanOff = G.user && G.possession === G.user.team && App.mode !== 'online';
  if (!humanOff && G.phase === 'presnap') {
    const wait = App.mode === 'online' ? 5200 : 3800;
    setTimeout(() => { if (App.G === G && G.phase === 'presnap') doSnap(); }, wait);
  }
}

function doSnap() {
  const G = App.G;
  if (!G || (G.phase !== 'presnap' && G.phase !== 'select')) return;
  if (App.mode === 'online' && Net && Net.st.role === 'guest') { Net.send({ t: 'snap' }); return; }
  snap(G);
  App.sawLive = true;
  Sound.play('hut');
  go('play');
}

function placeSticker() {
  const host = document.getElementById('mood-sticker');
  const wrap = host && host.shadowRoot && host.shadowRoot.querySelector('.wrap');
  if (!wrap) return;
  const coarse = matchMedia('(pointer:coarse)').matches;
  wrap.style.top = 'auto';
  wrap.style.left = 'auto';
  wrap.style.right = 'calc(12px + env(safe-area-inset-right, 0px))';
  wrap.style.bottom = coarse
    ? 'calc(168px + env(safe-area-inset-bottom, 0px))'
    : 'calc(14px + env(safe-area-inset-bottom, 0px))';
  if (App.screen === 'call') {
    wrap.style.bottom = 'auto';
    wrap.style.top = 'calc(12px + env(safe-area-inset-top, 0px))';
  }
}

function requestTimeout() {
  const G = App.G;
  if (!G || !G.user) return;
  callTimeout(G, G.user.team);
  paintHud();
}

function paintHud() {
  placeSticker();
  const G = App.G; if (!G) return;
  const H = TEAMS.find(t => t.id === G.homeId), A = TEAMS.find(t => t.id === G.awayId);
  $('hAbbr').textContent = H.abbr; $('aAbbr').textContent = A.abbr;
  $('hSc').textContent = G.score[0]; $('aSc').textContent = G.score[1];
  $('bugH').style.background = H.pri; $('bugA').style.background = A.pri;
  $('bugH').style.color = '#fff'; $('bugA').style.color = '#fff';
  $('possH').style.opacity = G.possession === 0 ? '1' : '0.15';
  $('possA').style.opacity = G.possession === 1 ? '1' : '0.15';
  const m = Math.floor(G.clock / 60), s = Math.floor(G.clock % 60);
  $('bugMid').textContent = (G.quarter > 4 ? 'OT' : 'Q' + G.quarter) + '   ' + m + ':' + String(s).padStart(2, '0');
  const spot = G.ballOn <= 50 ? ('OWN ' + G.ballOn) : ('OPP ' + (100 - G.ballOn));
  $('bugDn').textContent = G.stPlay ? String(G.stPlay).toUpperCase() : (['', '1ST', '2ND', '3RD', '4TH'][G.down] + ' & ' + G.toGo + '    ' + spot);
  if ($('playClk')) $('playClk').textContent = (G.phase === 'presnap' || G.phase === 'select')
    ? ':' + String(Math.max(0, Math.ceil(G.playClock || 0))).padStart(2, '0')
    : 'LIVE';
  $('call').textContent = G.commentary || G.message || '';
  const u = G.user;
  const play = onOffense() ? (G.offPlay || playById(G.pendingOff || 'inside')) : (G.defPlay || playById(G.pendingDef || 'cover3'));
  const role = u ? u.role : '';
  $('assign').textContent = u ? (role + ' · ' + (play && play.read ? play.read : 'Play your assignment through the whistle.')) : '';
  const act = $('tAct');
  if (act) act.textContent = contextAction(G, role);
  const snapBtn = $('tSnap');
  if (snapBtn) snapBtn.style.display = (G.phase === 'presnap' || G.phase === 'select') ? '' : 'none';
  if (act) act.style.display = (G.phase === 'presnap' || G.phase === 'select') ? 'none' : '';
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
  if ((G.gameOver || G.phase === 'final') && App.screen !== 'final') {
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
    return;
  }
  // A late frame can finish the 0.05s dead timer inside the same catch-up, so the
  // call screen has to open from the following select as well.
  if (App.screen === 'play' && App.sawLive && G.phase === 'select') {
    if (G.fourth || G.drill || App.mode === 'fourth' || App.mode === 'punt') openFilm();
    else openCall();
  }
}

/* input */
addEventListener('keydown', e => {
  App.keys[e.code] = true;
  if (e.code === 'KeyC') world.mode = { broadcast: 'overhead', overhead: 'sideline', sideline: 'player', player: 'broadcast' }[world.mode];
  if (e.code === 'KeyP') App.paused = !App.paused;
  if (e.code === 'KeyM') Sound.toggle();
  if (e.code === 'Space' && App.screen === 'play') {
    if (App.G && App.G.phase === 'presnap') doSnap();
    else App.act = true;
    e.preventDefault();
  }
  if (e.code === 'KeyT' && App.G) requestTimeout();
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
$('tSnap').onclick = () => { if (App.G && App.G.phase === 'presnap') doSnap(); };
$('tAct').onclick = () => { if (App.G && App.G.phase === 'presnap') doSnap(); };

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
    if (pad.buttons[0] && pad.buttons[0].pressed) {
      if (App.G && App.G.phase === 'presnap') { if (!App._padSnap) doSnap(); App._padSnap = true; }
      else App.act = true;
    } else App._padSnap = false;
    if (pad.buttons[7] && pad.buttons[7].pressed) App.sprint = true;
  }
  const sprint = App.sprint || App.keys.ShiftLeft || App.keys.ShiftRight;
  return { mx, mz, sprint, act: App.act, act2: false, aim: mx };
}

function loop(t) {
  requestAnimationFrame(loop);
  const raw = App.last ? Math.min(2, Math.max(0.001, (t - App.last) / 1000)) : 0.016; App.last = t;
  const dt = Math.min(0.25, raw);
  const G = App.G;
  const hostOnline = App.mode === 'online' && Net && Net.st.role === 'host' && Net.st.status === 'connected';
  const guestOnline = App.mode === 'online' && Net && Net.st.role === 'guest';
  const onField = App.screen === 'play';
  const hostHolding = hostOnline && App.screen === 'call';
  if (G && (onField || hostHolding) && !App.paused && App.ready !== false) {
    if (onField) {
      const inp = readInput();
      setInput(G, 0, inp);
      if (guestOnline) Net.sendFast({ t: 'i', n: G.tick, inp });
    }
    if (!guestOnline && onField) {
      if (G.phase === 'live' || G.phase === 'dead' || G.phase === 'film') App.sawLive = true;
      // Send the live look before a long catch-up so the guest is not left on the pre-snap.
      if (hostOnline) Net.sendFast({ t: 's', snap: snapshot(G, 1) });
      // A late frame still advances the snap. Cap the catch-up so a stall cannot simulate forever.
      const steps = Math.min(120, Math.max(1, Math.round(Math.min(raw, 2) / (1 / 60))));
      for (let i = 0; i < steps; i++) step(G);
    }
    if (hostOnline) Net.sendFast({ t: 's', snap: snapshot(G, 1) });
    if (onField) {
      if (G.phase === 'live' || G.phase === 'dead' || G.phase === 'film') App.sawLive = true;
      endCheck();
      paintHud();
      world.sync(snapshot(G, mySide()), G.user, dt);
    }
  } else if (G && App.screen === 'film') {
    world.sync(snapshot(G, mySide()), G.user, dt);
  } else if (G && App.screen === 'play' && App.paused) {
    paintHud();
    world.sync(snapshot(G, mySide()), G.user, dt);
  } else {
    world.cam.position.set(26, 16, 28); world.cam.lookAt(26, 0, 60);
  }
  world.tick(raw, G ? G.weather : 'rain');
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
    if (App.G.possession === 1) App.G.pendingOff = m.id;
    else App.G.pendingDef = m.id;
    App.remotePick = m.id;
    App.remoteLock = true;
  }
  if (m.t === 'lock' && Net.st.role === 'host') App.remoteLock = true;
  if (m.t === 'snap' && Net.st.role === 'host' && App.G && App.G.phase === 'presnap') doSnap();
  if (m.t === 'i' && Net.st.role === 'host' && App.G) setInput(App.G, 1, m.inp);
  if (m.t === 's' && Net.st.role === 'guest' && App.G && m.snap) {
    // guest renders host snapshot; keep local user
    const u = App.G.user;
    Object.assign(App.G, {
      tick: m.snap.tick, phase: m.snap.phase, score: m.snap.score, clock: m.snap.clock, quarter: m.snap.quarter,
      down: m.snap.down, toGo: m.snap.toGo, ballOn: m.snap.ballOn, commentary: m.snap.commentary,
      message: m.snap.message, los: m.snap.los, dir: m.snap.dir, firstDownZ: m.snap.firstDownZ,
      possession: m.snap.possession, playClock: m.snap.playClock, stPlay: m.snap.stPlay,
      offPlay: m.snap.offPlay ? { id: m.snap.offPlay } : null,
      defPlay: m.snap.defPlay ? { id: m.snap.defPlay } : null,
    });
    App.G.players = m.snap.players; App.G.ball = m.snap.ball; App.G.user = u;
    if (m.snap.phase === 'live' || m.snap.phase === 'dead') App.sawLive = true;
    if (App.guestPhase === 'presnap' && m.snap.phase === 'select') App.sawLive = true;
    App.guestPhase = m.snap.phase;
    if (App.sawLive && m.snap.phase === 'select' && App.screen === 'play') openCall();
    if (m.snap.gameOver) endCheck();
  }
}

world.setTeams('hk', 'ir', 'rain');
go('title');
setTimeout(placeSticker, 400);
setTimeout(placeSticker, 1600);
world.loadPlayers().then(() => { App.ready = true; }).catch(err => { console.warn('player assets', err); App.ready = true; });
requestAnimationFrame(loop);
