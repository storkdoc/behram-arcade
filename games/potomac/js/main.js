/* POTOMAC QUEST: main.js  boot, game loop, player (two Model X SUVs, on foot, river boat), cameras,
   HUD (GPS banner, minimap, speed/limit, battery, radio), GPS search + full map,
   save/load, quality tiers, and the test hooks (window.PQ). */
import * as THREE from '../vendor/three/three.module.min.js';
import { EffectComposer } from '../vendor/three/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/three/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/three/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/three/postprocessing/OutputPass.js';
import { W, loadWorld, H, ground, nearRoad, wayName, roadWidth, landAt, waterAt, toLL, fromLL, CLASS_NAMES } from './data.js';
import { World3D, Q, LANDMARKS } from './render.js';
import { makeModelX, animModelX, makePerson, animPerson, makeBoat, PAINTS, setCarEnv } from './models.js';
import { Car, Walker, Boat, addFootprints, dropFootprints } from './physics.js';
import { route, Guide, fmtDist, phrase, say, loadSearch, search, placeName, S as SEARCH } from './nav.js';
import { Audio, STATIONS } from './audio.js';
import { Traffic, Rival, signalState } from './traffic.js';
import { Story } from './story.js';
import { MapView, drawMini } from './map.js';
import { Input } from './input.js';
import { clamp, wrapA, fmtMoney, fmtTime } from './util.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const BASE = 'data/';
const store = { get(k, d) { try { const v = localStorage.getItem('pq.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('pq.' + k, JSON.stringify(v)); } catch (e) { } } };
const isTesla = /Tesla|QtCarBrowser/i.test(navigator.userAgent), isMobile = /iPhone|iPad|Android|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
const PQ = window.PQ = { mode: 'load', log: [], speed: 1, frame: 0, errors: [] };
let renderer, scene, cam, composer = null, world, input, traffic, story, guide = new Guide(), mapView;
let qSetting = store.get('quality', 'auto'), qLevel = qSetting === 'auto' ? (isTesla || isMobile ? 'low' : 'med') : qSetting;
const G = PQ.G = { t: 0, clock: null, weather: 0, cash: 0, cars: [], active: 0, mode: 'car', walker: new Walker(), boat: null, camMode: 0, camYaw: 0, camPitch: 0.18, camDist: 9, routeTo: null, flags: {}, stats: { odo: 0, photos: 0, red: 0, speeding: 0, safe: 100 }, lights: false, free: false };

// ---------- boot ----------
async function boot() {
  const canvas = $('#gl');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: Q[qLevel].aa, powerPreference: 'high-performance', logarithmicDepthBuffer: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(60, 1, 0.3, 9000); PQ.scene = scene; PQ.cam = cam; PQ.THREE = THREE;
  resize(); addEventListener('resize', resize);
  const prog = (p, m) => { $('#lbar').style.width = Math.round(p * 100) + '%'; $('#lmsg').textContent = m; };
  try { await loadWorld(BASE, prog); } catch (e) { prog(0, 'Could not load map data: ' + e.message); PQ.errors.push(String(e)); return; }
  PQ.W = W; world = new World3D(renderer, scene, qLevel); world.base = BASE; PQ.world = world;
  world.onFoot = list => addFootprints(0, list); world.offFoot = ids => dropFootprints(ids);
  world.sigFn = (v, axis) => signalState(v, axis, G.t);
  prog(0.95, 'Places & search'); await loadSearch(BASE);
  input = new Input(canvas); input.onAny = () => Audio.init(); PQ.input = input; PQ.Audio = Audio;
  traffic = new Traffic(scene, 60); traffic.setCount({ low: 14, med: 24, high: 36 }[qLevel]); PQ.traffic = traffic;
  // the two Model X SUVs
  setCarEnv(renderer);
  for (const paint of ['light', 'dark']) { const mesh = makeModelX(paint, qLevel !== 'low'); scene.add(mesh); G.cars.push({ paint, mesh, phys: new Car({ paint }), doors: false, frunk: false }); }
  G.person = makePerson({ top: '#2d5a88' }); scene.add(G.person); G.boatMesh = makeBoat(); G.boatMesh.visible = false; scene.add(G.boatMesh);
  G.headlight = new THREE.SpotLight(0xfff4e0, 0, 90, 0.5, 0.5, 1.2); scene.add(G.headlight); scene.add(G.headlight.target);
  mapView = new MapView($('#mapc'), { onPick: pickOnMap }); PQ.mapView = mapView;
  story = new Story(PQ, G, { scene, world, say, Audio, toast, dialog, setRoute, clearRoute, routeTo, notify: hudObjective, Rival, flash, place: placeCar, enterBoat, exitBoat, save: saveGame });
  PQ.story = story;
  setQuality(qLevel, true); buildMenus();
  $('#cover').textContent = `Coverage: ${W.bbox[0]}° to ${W.bbox[2]}° N, ${-W.bbox[1]}° to ${-W.bbox[3]}° W (about ${Math.round((W.x1 - W.x0) / 1000)} × ${Math.round((W.z1 - W.z0) / 1000)} km): all of Potomac, Rockville, Gaithersburg (Kentlands, Lakelands, Rio, Olde Towne), North Bethesda, Great Falls, Cabin John, Glen Echo, Bethesda, I-270, the Beltway and American Legion Bridge, northwest DC, Georgetown, downtown, the National Mall and Capitol Hill, plus Arlington and McLean across the river. ${W.ne.toLocaleString()} road segments, ${Object.keys(W.tiles).length ? W.tiles.length : 0} building tiles.`;
  // start the world behind the title screen at Potomac Village
  placeStart(); prog(1, 'Ready'); $('#load').classList.remove('on'); showTitle();
  PQ.mode = 'title'; requestAnimationFrame(loop);
}
function resize() { const w = innerWidth, h = innerHeight; renderer && renderer.setSize(w, h, false); if (cam) { cam.aspect = w / h; cam.fov = h > w ? 72 : 60; cam.updateProjectionMatrix(); } composer && composer.setSize(w, h); }
function setQuality(q, init) { qLevel = q; const Qq = Q[q]; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, Qq.dpr)); world.setQuality(q); renderer.shadowMap.enabled = Qq.shadow > 0; traffic && traffic.setCount({ low: 14, med: 24, high: 36 }[q]);
  composer = null; if (Qq.bloom) { try { composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, cam)); composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.16, 0.4, 0.96)); composer.addPass(new OutputPass()); } catch (e) { composer = null; } }
  resize(); PQ.quality = q; }
// ---------- placement ----------
function placeStart() {
  const spot = startSpot(-20, -40);
  parkPair(spot); const car = G.cars[0].phys; G.mode = 'car'; G.active = 0; G.walker.x = car.x; G.walker.z = car.z; G.camYaw = car.yaw;
}
function startSpot(x, z) { // public curb on a main road at Potomac Village (River Rd / Falls Rd)
  const nr = nearRoad(x + 40, z, 200, e => { const w = W.ways[W.eW[e]]; return w[2] >= 2 && w[2] <= 5 && !(w[6] & 35); }); if (!nr) return { x, z, yaw: 0 }; const yaw = Math.atan2(nr.dz, nr.dx); const hw = roadWidth(nr.w) / 2; const sd = -1; return { x: nr.x + Math.sin(yaw) * (hw - 1.5) * sd * -1, z: nr.z - Math.cos(yaw) * (hw - 1.5) * sd * -1, yaw, street: wayName(nr.w) }; }
function parkPair(spot) { const [a, b] = G.cars; a.phys.place(spot.x, spot.z, spot.yaw); const bx = spot.x - Math.cos(spot.yaw) * 6.2, bz = spot.z - Math.sin(spot.yaw) * 6.2; b.phys.place(bx, bz, spot.yaw); }
function placeCar(i, x, z, yaw) { G.cars[i].phys.place(x, z, yaw); }
function pickOnMap(x, z) { routeTo(x, z, 'Dropped pin'); closeMap(); }
// ---------- player state ----------
const activeCar = () => G.cars[G.active];
function playerPos() { if (G.mode === 'car') { const p = activeCar().phys; return { x: p.x, y: p.y, z: p.z, yaw: p.yaw, v: p.speed }; } if (G.mode === 'boat') { const b = G.boat; return { x: b.x, y: b.y, z: b.z, yaw: b.yaw, v: b.speed }; } const w = G.walker; return { x: w.x, y: w.y, z: w.z, yaw: w.yaw, v: w.speed }; }
PQ.player = playerPos;
function toggleCar() {
  if (G.mode === 'car') { const p = activeCar().phys; if (Math.abs(p.speed) > 3) { toast('Slow down to get out'); return; } activeCar().doors = true; Audio.chime('door'); setTimeout(() => { activeCar().doors = false; }, 2600); G.mode = 'foot'; const c = Math.cos(p.yaw), s = Math.sin(p.yaw); G.walker.x = p.x - s * 0 + Math.sin(p.yaw) * 1.6 * 1 - c * 0.4; G.walker.z = p.z - c * 1.6 * 1 * -1 * -1; G.walker.x = p.x + s * 1.8; G.walker.z = p.z - c * 1.8; G.walker.y = p.y; G.walker.yaw = p.yaw; p.gear = 'P'; Audio.muffle(true); PQ.log.push('exit'); return; }
  if (G.mode === 'boat') { exitBoat(); return; }
  // on foot: nearest of our two cars within 6 m
  let best = -1, bd = 7; G.cars.forEach((c, i) => { const d = Math.hypot(c.phys.x - G.walker.x, c.phys.z - G.walker.z); if (d < bd) { bd = d; best = i; } });
  if (best < 0) { if (story.nearBoat && story.nearBoat()) { enterBoat(story.nearBoat()); return; } toast('No car nearby', 'Press V to summon your Model X'); return; }
  G.active = best; G.mode = 'car'; G.cars[best].doors = true; Audio.chime('door'); setTimeout(() => { G.cars[best].doors = false; }, 2000); Audio.muffle(false); PQ.log.push('enter:' + G.cars[best].paint);
}
function enterBoat(spot) { if (!G.boat) G.boat = new Boat(); const b = G.boat; b.x = spot.x; b.z = spot.z; b.yaw = spot.yaw || 0; b.vx = b.vz = 0; G.mode = 'boat'; G.boatMesh.visible = true; Audio.splash(); PQ.log.push('boat'); }
function exitBoat() { const b = G.boat; G.mode = 'foot'; // step onto the nearest bank
  let best = null; for (let r = 4; r < 120 && !best; r += 4) for (let a = 0; a < 16; a++) { const x = b.x + Math.cos(a / 16 * 6.283) * r, z = b.z + Math.sin(a / 16 * 6.283) * r; if (waterAt(x, z) === null) { best = { x, z }; break; } }
  if (best) { G.walker.x = best.x; G.walker.z = best.z; G.walker.y = H(best.x, best.z); } G.boatMesh.visible = false; PQ.log.push('unboat'); }
function summon() { // Smart Summon: the other car drives up to you (appears on the nearest road)
  const p = playerPos(); const i = G.mode === 'car' ? 1 - G.active : (Math.hypot(G.cars[0].phys.x - p.x, G.cars[0].phys.z - p.z) > Math.hypot(G.cars[1].phys.x - p.x, G.cars[1].phys.z - p.z) ? 1 : 0);
  const nr = nearRoad(p.x + Math.cos(p.yaw) * 12, p.z + Math.sin(p.yaw) * 12, 120, e => W.ways[W.eW[e]][2] <= 8 && !(W.ways[W.eW[e]][6] & 2)); if (!nr) { toast('No road nearby for Summon'); return; }
  const yaw = Math.atan2(nr.dz, nr.dx); G.cars[i].phys.place(nr.x - Math.sin(yaw) * 2, nr.z + Math.cos(yaw) * 2, yaw); toast('Summon', 'Your ' + PAINTS[G.cars[i].paint].name + ' Model X pulled up'); Audio.chime('nav'); PQ.log.push('summon');
}
function swapCar() { if (G.mode !== 'car') { summon(); return; } const o = activeCar().phys, n = G.cars[1 - G.active].phys; if (Math.hypot(o.x - n.x, o.z - n.z) > 40) { summon(); return; } if (Math.abs(o.speed) > 2) { toast('Stop to swap cars'); return; } G.active = 1 - G.active; toast(PAINTS[activeCar().paint].name + ' Model X'); }
// ---------- routing helpers ----------
function routeTo(x, z, label, quiet) { const p = playerPos(); const r = route(p.x, p.z, x, z, { heading: p.yaw }); if (!r) { toast('No route found'); return null; } G.routeTo = { x, z, label }; setRoute(r, label, quiet); return r; }
function setRoute(r, label, quiet) { guide.set(r); G.route = r; G.routeLabel = label; if (!quiet) { Audio.chime('nav'); say((label ? 'Starting route to ' + label + '. ' : '') + (r.man[1] ? 'Then ' + phrase(r.man[1]) : '')); } PQ.log.push('route'); }
function clearRoute() { guide.set(null); G.route = null; G.routeTo = null; }
PQ.routeTo = routeTo; PQ.route = route; PQ.search = search; PQ.guide = guide; PQ.fromLL = fromLL; PQ.toLL = toLL;
// ---------- UI helpers ----------
/* 2026-12-09: input-aware hints. Story text, toasts and prompts said "Press G / E / F / V" on iPhones and iPads too, where
   those keys don't exist (and the Free Drive toast sat on top of the very GPS button it meant). On touch they now name the
   on-screen button (GPS, ACT, IN/OUT, SUMMON); with a gamepad, the pad button (LB, X, Y, D-pad left). Keyboard text is unchanged. */
const KEY_HINT = { touch: { G: 'GPS', E: 'ACT', F: 'IN/OUT', V: 'SUMMON' }, pad: { G: 'LB', E: 'X', F: 'Y', V: 'D-pad left' } };
function hintMode() { if (input && input.touch) return 'touch'; try { if (navigator.getGamepads && [...navigator.getGamepads()].some(g => g && g.connected)) return 'pad'; } catch (e) {} return 'key'; }
function keyHint(s) {
  const m = hintMode(); if (m === 'key' || !s) return s; const T = KEY_HINT[m];
  return String(s).replace(/\b(Press|press) ([GEFV])\b/g, (_, w, k) => (m === 'touch' ? (w === 'Press' ? 'Tap ' : 'tap ') : w + ' ') + T[k]).replace(/\(([GEFV])\)/g, (_, k) => '(' + T[k] + ')');
}
PQ.keyHint = keyHint;
let toastT = 0; function toast(a, b = '') { a = keyHint(a); b = keyHint(b); const t = $('#toast'); t.innerHTML = a + (b ? '<small>' + b + '</small>' : ''); t.classList.add('on'); toastT = 3.2; PQ.lastToast = a + ' ' + b; }
function flash() { const f = $('#flash'); f.style.transition = 'none'; f.style.opacity = 0.85; requestAnimationFrame(() => { f.style.transition = 'opacity 0.5s'; f.style.opacity = 0; }); }
function hudObjective(title, text) { const o = $('#obj'); if (!title) { o.classList.remove('on'); return; } text = keyHint(text); o.innerHTML = '<b>' + title + '</b>' + text; o.classList.add('on'); }
let dlg = null; function dialog(lines, done, choices) { dlg = { lines: lines.slice(), done, choices, i: 0 }; showLine(); }
function showLine() { const d = $('#dialog'); if (!dlg) { d.classList.remove('on'); return; } const L = dlg.lines[dlg.i]; $('#dName').textContent = L[0]; $('#dText').textContent = L[1]; const ch = $('#dChoices'); ch.innerHTML = ''; const last = dlg.i === dlg.lines.length - 1;
  if (last && dlg.choices) { $('#dNext').style.display = 'none'; dlg.choices.forEach((c, k) => { const b = document.createElement('button'); b.textContent = c; b.onclick = () => { const f = dlg.done; dlg = null; showLine(); f && f(k); }; ch.appendChild(b); }); } else $('#dNext').style.display = ''; d.classList.add('on'); PQ.dialogOpen = true; }
function nextLine() { if (!dlg || (dlg.choices && dlg.i === dlg.lines.length - 1)) return; dlg.i++; if (dlg.i >= dlg.lines.length) { const f = dlg.done; dlg = null; showLine(); PQ.dialogOpen = false; f && f(); } else showLine(); }
PQ.nextLine = nextLine; PQ.choose = k => { const b = $$('#dChoices button')[k]; b && b.click(); PQ.dialogOpen = false; };
$('#dialog').addEventListener('click', nextLine); $('#dialog').addEventListener('touchend', e => { if (e.target.tagName !== 'BUTTON') { e.preventDefault(); nextLine(); } });
// ---------- menus ----------
function panel(id, on) { $$('.panel').forEach(p => { if (p.id !== 'mapView' || id === 'mapView') p.classList.remove('on'); }); if (id) $('#' + id).classList.add('on'); }
function showTitle() { document.body.className = (input && input.touch ? 'touch ' : '') + 'menu'; panel('title'); $('#contBtn').style.display = store.get('save', null) ? '' : 'none'; PQ.mode = 'title'; G.free = false; }
function buildMenus() {
  $('#newBtn').onclick = () => { Audio.init(); newGame(false); };
  $('#freeBtn').onclick = () => { Audio.init(); newGame(true); };
  $('#contBtn').onclick = () => { Audio.init(); loadGame() || newGame(false); };
  $('#howBtn').onclick = () => panel('how'); $('#creditsBtn').onclick = () => panel('credits');
  $$('.back').forEach(b => b.onclick = () => { if (PQ.mode === 'title') panel('title'); else if (PQ.mode === 'pause') panel('pause'); else panel(null); });
  $('#pResume').onclick = resume; $('#pSave').onclick = () => { saveGame(); toast('Game saved'); }; $('#pLoad').onclick = () => { loadGame(); resume(); };
  $('#pMissions').onclick = () => { story.renderList($('#mList')); panel('missions'); };
  $('#pTitle').onclick = () => { saveGame(); showTitle(); };
  $('#pQ').value = qSetting; $('#pQ').onchange = e => { qSetting = e.target.value; store.set('quality', qSetting); setQuality(qSetting === 'auto' ? qLevel : qSetting); };
  $('#pVoice').checked = !store.get('mutevoice', false); say.muted = !$('#pVoice').checked; $('#pVoice').onchange = e => { say.muted = !e.target.checked; store.set('mutevoice', say.muted); guide.voice = e.target.checked; };
  $('#pVol').value = store.get('vmusic', 0.55); $('#pVol').oninput = e => Audio.setMusicVol(+e.target.value);
  $('#pTime').onchange = e => { G.clock = e.target.value === '' ? null : +e.target.value; G.clockSet = e.target.value !== ''; }; $('#pWx').onchange = e => { G.weather = +e.target.value; G.wxT = 600; };
  $('#gClose').onclick = closeGps; $('#gq').addEventListener('input', gpsSearch); $('#gq').addEventListener('keydown', e => { if (e.key === 'Enter') { const r = $('#gRes .r'); r && r.click(); } if (e.key === 'Escape') closeGps(); });
  $('#mapClose').onclick = closeMap; $('#mapMe').onclick = () => { const p = playerPos(); mapView.center(p.x, p.z); };
  Audio.onSong = s => showRadio();
}
function newGame(free) {
  G.free = free; G.cash = free ? 50000 : 150; G.flags = {}; G.stats = { odo: 0, photos: 0, red: 0, speeding: 0, safe: 100 }; story.reset(free); G.clock = null; G.clockSet = false; G.cars.forEach(c => c.phys.battery = 0.86);
  placeStart(); startPlay(); if (!free) story.begin(); else toast('Free Drive', 'Press G to navigate anywhere. Both Model X SUVs are yours.');
}
function startPlay() { panel(null); document.body.className = (input.touch ? 'touch ' : '') + 'play incar'; PQ.mode = 'play'; MoodSticker && MoodSticker.screen && MoodSticker.screen('play'); }
function resume() { panel(null); document.body.classList.remove('menu'); document.body.classList.add('play'); PQ.mode = 'play'; }
function pause() { if (PQ.mode !== 'play') return; PQ.mode = 'pause'; panel('pause'); saveGame(); }
function openGps() { if (PQ.mode !== 'play') return; PQ.mode = 'gps'; panel('gps'); const f = $('#gFav'); f.innerHTML = ''; const favs = [['Potomac Village', { x: -10, z: -30 }], ['Great Falls Tavern', { x: -3478, z: 1973 }], ['Bethesda Row', { x: 9649, z: 4050 }], ['Rockville Town Center', { x: 4891, z: -7604 }], ['Kentlands', { x: -2351, z: -11488 }], ['Georgetown', { x: 12353, z: 12795 }], ['Lincoln Memorial', { x: 13682, z: 14287 }], ['US Capitol', LANDMARKS.find(l => l.id === 'capi')], ['Nearest Supercharger', null]];
  for (const [n, p] of favs) { const b = document.createElement('button'); b.textContent = n; b.onclick = () => { let q = p; if (!q) q = nearestCharger(); closeGps(); routeTo(q.x, q.z, n === 'Nearest Supercharger' ? 'Supercharger' : n); }; f.appendChild(b); }
  $('#gRes').innerHTML = ''; $('#gInfo').textContent = 'Search covers ' + SEARCH.pois.length.toLocaleString() + ' places, ' + SEARCH.streets.length.toLocaleString() + ' streets' + ' from OpenStreetMap.'; setTimeout(() => $('#gq').focus(), 50); }
function closeGps() { $('#gq').blur(); panel(null); PQ.mode = 'play'; }
function gpsSearch() { const p = playerPos(); const res = search($('#gq').value, p.x, p.z, 14); const box = $('#gRes'); box.innerHTML = ''; for (const r of res) { const d = document.createElement('div'); d.className = 'r'; const ll = toLL(r.x, r.z); d.innerHTML = `<div>${esc(r.name)}<small>${esc(prettyCat(r.cat))} · ${esc(placeName(r.x, r.z))}</small></div><em>${fmtDist(r.d)}</em>`; d.onclick = () => { closeGps(); routeTo(r.x, r.z, r.name); }; box.appendChild(d); } PQ.lastSearch = res; }
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const prettyCat = c => !c ? 'Place' : c === 'street' ? 'Street' : c.split(':').pop().replace(/_/g, ' ').replace(/^\w/, m => m.toUpperCase());
function nearestCharger() { const p = playerPos(); let best = null, bd = 1e9; for (const q of SEARCH.pois) if (q.cat === 'amenity:charging_station') { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; best = q; } } return best || { x: 0, z: 0 }; }
PQ.nearestCharger = nearestCharger;
function openMap() { if (PQ.mode !== 'play' && PQ.mode !== 'menu') return; PQ.mode = 'map'; panel('mapView'); $('#mapView').classList.add('on'); const p = playerPos(); mapView.open(p, G, story); }
function closeMap() { $('#mapView').classList.remove('on'); PQ.mode = 'play'; panel(null); }
PQ.openMap = openMap; PQ.closeMap = closeMap; PQ.openGps = openGps;
// ---------- save / load ----------
function saveGame() { const a = G.cars.map(c => ({ x: c.phys.x, z: c.phys.z, yaw: c.phys.yaw, b: c.phys.battery })); const p = playerPos(); const s = { v: 1, free: G.free, cash: G.cash, cars: a, active: G.active, mode: G.mode === 'boat' ? 'foot' : G.mode, walker: { x: G.walker.x, z: G.walker.z }, story: story.save(), stats: G.stats, clock: G.clock, clockSet: G.clockSet, weather: G.weather, route: G.routeTo, t: Date.now() }; store.set('save', s); PQ.log.push('save'); return s; }
function loadGame() { const s = store.get('save', null); if (!s) return false; G.free = s.free; G.cash = s.cash; s.cars.forEach((c, i) => { G.cars[i].phys.place(c.x, c.z, c.yaw); G.cars[i].phys.battery = c.b; }); G.active = s.active; G.mode = s.mode; G.walker.x = s.walker.x; G.walker.z = s.walker.z; G.walker.y = ground(s.walker.x, s.walker.z); G.stats = s.stats || G.stats; G.clock = s.clock; G.clockSet = s.clockSet; G.weather = s.weather || 0; story.load(s.story); startPlay(); if (s.route) routeTo(s.route.x, s.route.z, s.route.label, true); toast('Welcome back', G.free ? 'Free Drive' : story.current() ? story.current().title : ''); PQ.log.push('load'); return true; }
PQ.save = saveGame; PQ.load = loadGame; PQ.newGame = newGame; PQ.store = store;
// ---------- camera ----------
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(); let shake = 0;
function updateCamera(dt, inp) {
  const p = playerPos(); const inCar = G.mode === 'car', boat = G.mode === 'boat';
  if (inp.look.dx || inp.look.dy) { G.camYaw -= inp.look.dx * 0.005; G.camPitch = clamp(G.camPitch + inp.look.dy * 0.004, -0.35, 1.2); }
  if (inp.zoom) G.camDist = clamp(G.camDist * (1 + inp.zoom * 0.1), 4, 40);
  if ((inCar || boat) && !inp.lookActive) { const target = p.yaw + (p.v < -1 ? Math.PI : 0); G.camYaw += wrapA(target - G.camYaw) * Math.min(1, dt * 3); G.camPitch += (0.16 - G.camPitch) * Math.min(1, dt * 1.5); }
  const mode = G.camMode; // 0 chase, 1 far, 2 cockpit/first person
  if (mode === 2 && inCar) { const c = activeCar().phys; const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw); const hx = c.x + cy * 0.15 - (-sy) * 0.42 * 1, hz = c.z + sy * 0.15 - cy * 0.42 * 1; camPos.set(c.x + cy * 0.2 + sy * 0.42, c.y + 1.38, c.z + sy * 0.2 - cy * 0.42); const ly = c.yaw + wrapA(G.camYaw - c.yaw); camLook.set(camPos.x + Math.cos(ly) * 10, camPos.y - 0.6 - G.camPitch * 3 + 0.5, camPos.z + Math.sin(ly) * 10); cam.near = 0.1; }
  else if (mode === 2 && !inCar) { camPos.set(p.x, p.y + 1.65, p.z); camLook.set(p.x + Math.cos(G.camYaw) * 10, p.y + 1.65 - G.camPitch * 8 + 1.4, p.z + Math.sin(G.camYaw) * 10); cam.near = 0.1; }
  else { const dist = (inCar ? (mode === 1 ? 15 : 8.5) : boat ? 10 : (mode === 1 ? 7 : 4.2)) * G.camDist / 9; const h = inCar ? 2.6 : 1.7; const cp = Math.cos(G.camPitch), sp = Math.sin(G.camPitch);
    const tx = p.x - Math.cos(G.camYaw) * dist * cp, tz = p.z - Math.sin(G.camYaw) * dist * cp; let ty = p.y + h + dist * sp; const gy = ground(tx, tz, ty) + 0.8; if (ty < gy) ty = gy;
    camPos.lerp(new THREE.Vector3(tx, ty, tz), PQ.frame < 3 ? 1 : Math.min(1, dt * (inCar ? 8 : 10))); camLook.set(p.x, p.y + (inCar ? 1.5 : 1.4), p.z); cam.near = 0.3; }
  if (mode === 2) cam.position.copy(camPos); else cam.position.copy(camPos);
  if (shake > 0) { cam.position.x += (Math.random() - 0.5) * shake; cam.position.y += (Math.random() - 0.5) * shake; shake *= Math.exp(-dt * 6); }
  cam.lookAt(camLook); const fov = (innerHeight > innerWidth ? 72 : 60) + (inCar ? clamp(Math.abs(p.v) * 0.25, 0, 10) : 0); if (Math.abs(cam.fov - fov) > 0.1) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 2); cam.updateProjectionMatrix(); }
  activeCar().mesh.visible = true;
}
// ---------- main loop ----------
let last = performance.now(), acc = 0, fpsN = 0, fpsT = 0, autoT = 0, miniT = 0, hudT = 0, radioT = 0, screenT = 0;
function loop(now) {
  requestAnimationFrame(loop); let dt = Math.min(0.1, (now - last) / 1000); last = now; PQ.frame++;
  fpsN++; fpsT += dt; if (fpsT > 1) { PQ.fps = fpsN / fpsT; fpsN = 0; fpsT = 0; autoQuality(); }
  try { tick(dt); } catch (e) { PQ.errors.push(e.stack || String(e)); if (PQ.errors.length < 4) console.error(e); }
}
function autoQuality() { if (qSetting !== 'auto' || PQ.mode !== 'play' || world.pending > 2) { autoT = 0; return; } autoT++; if (autoT < 4) return; const f = PQ.fps; if (f < 30 && qLevel !== 'low') { setQuality(qLevel === 'high' ? 'med' : 'low'); autoT = 0; PQ.log.push('quality:' + qLevel); } else if (f > 57 && qLevel !== 'high' && autoT > 12 && !isTesla && !isMobile) { setQuality(qLevel === 'low' ? 'med' : 'high'); autoT = 0; PQ.log.push('quality:' + qLevel); } }
function tick(dt) {
  const inp = input.frame(); const playing = PQ.mode === 'play';
  if (playing && !PQ.dialogOpen) {
    if (inp.pause) { pause(); return; } if (inp.gps) { openGps(); return; } if (inp.map) { openMap(); return; }
    if (inp.enter) toggleCar(); if (inp.cam) { G.camMode = (G.camMode + 1) % 3; PQ.log.push('cam:' + G.camMode); } if (inp.radio) { Audio.next(); showRadio(); } if (inp.mute) Audio.mute(!Audio.muted); for (const d of inp.digits) { Audio.setStation(d - 1); showRadio(); }
    if (inp.summon) summon(); if (inp.swap) swapCar(); if (inp.hornHit) Audio.horn(); if (inp.lights) G.lights = !G.lights; if (inp.regen) { const c = activeCar().phys; c.regen = !c.regen; toast('Regenerative braking ' + (c.regen ? 'Standard' : 'Off (coast)')); }
    if (inp.doors && G.mode === 'car') { const c = activeCar(); if (Math.abs(c.phys.speed) < 0.5) { c.doors = !c.doors; Audio.chime('door'); PQ.log.push('doors:' + c.doors); } else toast('Stop to open the falcon-wing doors'); }
    if (inp.frunk && G.mode === 'car') { const c = activeCar(); if (Math.abs(c.phys.speed) < 0.5) { c.frunk = !c.frunk; Audio.chime('door'); } }
  } else if (PQ.dialogOpen && (inp.act || inp.enter || inp.jump)) nextLine();
  else if (PQ.mode === 'pause' && inp.pause) { resume(); return; } else if ((PQ.mode === 'gps' || PQ.mode === 'map') && inp.pause) { PQ.mode === 'gps' ? closeGps() : closeMap(); }
  // clock: real local time by default (the sky matches the real day in Potomac), or a chosen time that then runs on
  const nowD = new Date(); if (G.clock === null) G.hour = nowD.getHours() + nowD.getMinutes() / 60; else { if (playing) G.clock = (G.clock + dt / 60) % 24; G.hour = G.clock; }
  G.wxT = (G.wxT || 300) - dt; if (G.wxT < 0) { G.wxT = 240 + Math.random() * 400; G.weather = [0, 0, 0, 1, 1, 2, 3][Math.floor(Math.random() * 7)]; }
  const sim = playing && !PQ.dialogOpen; const steps = sim ? Math.min(6, Math.max(1, Math.round(dt * 60 * PQ.speed))) : 0; const h = sim ? dt * PQ.speed / steps : 0;
  for (let k = 0; k < steps; k++) { G.t += h; stepPlayer(h, inp, k === 0); }
  const p = playerPos();
  traffic.update(sim ? dt * PQ.speed : 0, p.x, p.z, G.mode === 'car' ? { x: p.x, z: p.z } : null);
  world.update(p.x, p.z, dt, PQ.frame < 10 ? 40 : 6); world.setTime(G.hour, G.weather, dt);
  if (sim) story.update(dt * PQ.speed, inp, p);
  // draw cars
  G.cars.forEach((c, i) => { const ph = c.phys; c.mesh.position.set(ph.x, ph.y, ph.z); c.mesh.rotation.set(0, -ph.yaw, 0, 'YXZ'); c.mesh.rotateZ(ph.pitch); c.mesh.rotateX(ph.roll); animModelX(c.mesh, dt, { doors: c.doors, frunk: c.frunk, speed: ph.speed, steer: G.mode === 'car' && G.active === i ? ph.steer / 0.6 : 0, lights: G.lights || world.u.uNight.value > 0.3, brake: ph.braking && G.mode === 'car' && G.active === i }); });
  const w = G.walker; G.person.visible = G.mode === 'foot' && G.camMode !== 2; G.person.position.set(w.x, w.y, w.z); G.person.rotation.y = -w.yaw + Math.PI / 2; animPerson(G.person, w.speed, dt);
  if (G.boat && G.boatMesh.visible) { const b = G.boat; G.boatMesh.position.set(b.x, b.y, b.z); G.boatMesh.rotation.set(0, -b.yaw, 0, 'YXZ'); G.boatMesh.rotateZ(b.pitch); G.boatMesh.rotateX(b.roll); if (G.mode === 'boat') { G.person.visible = true; G.person.position.set(b.x - Math.cos(b.yaw) * 0.8, b.y + 0.2, b.z - Math.sin(b.yaw) * 0.8); G.person.rotation.y = -b.yaw + Math.PI / 2; } }
  // headlights
  const night = world.u.uNight.value; const hl = G.headlight; if (G.mode === 'car' && (night > 0.3 || G.lights || G.weather >= 2) && qLevel !== 'low') { const c = activeCar().phys; hl.intensity = 60; hl.position.set(c.x + Math.cos(c.yaw) * 2.4, c.y + 0.8, c.z + Math.sin(c.yaw) * 2.4); hl.target.position.set(c.x + Math.cos(c.yaw) * 30, c.y - 1, c.z + Math.sin(c.yaw) * 30); hl.target.updateMatrixWorld(); } else hl.intensity = 0;
  updateCamera(dt, playing ? inp : { look: { dx: 0, dy: 0 }, zoom: 0, lookActive: false });
  if (PQ.mode === 'title' || PQ.mode === 'load') { G.camYaw += dt * 0.05; }
  if (PQ.camOverride) { const o = PQ.camOverride; cam.position.set(o.p[0], o.p[1], o.p[2]); cam.lookAt(o.l[0], o.l[1], o.l[2]); }
  world.follow(cam, new THREE.Vector3(p.x, p.y, p.z), dt);
  // audio
  if (G.mode === 'car') { const c = activeCar().phys; Audio.drive({ on: true, speed: c.speed, load: Math.max(0, inp.throttle || 0), slip: c.slip, wet: world.wet > 0.5 }); if (c.hit > 3) { Audio.bump(c.hit); shake = Math.min(0.5, c.hit * 0.05); } if (c.land > 3) { Audio.bump(c.land); c.land = 0; } }
  else Audio.drive({ on: false, speed: G.mode === 'boat' ? G.boat.speed : 0 });
  Audio.ambient({ dt, day: night < 0.5, inCar: G.mode === 'car', green: [2, 3, 4, 10].includes(landAt(p.x, p.z)), rain: G.weather === 2, river: riverRoar(p) });
  // HUD
  hudT -= dt; if (hudT < 0 && playing) { hudT = 0.1; updateHud(dt, p); }
  miniT -= dt; if (miniT < 0 && playing) { miniT = isTesla || qLevel === 'low' ? 0.15 : 0.066; drawMini($('#mini'), p, G, story, G.route, guide); $('#compass').style.transform = `translateX(-50%) rotate(${(-p.yaw - Math.PI / 2) * 180 / Math.PI}deg)`; }
  screenT -= dt; if (screenT < 0 && G.mode === 'car' && G.camMode === 2) { screenT = 0.5; drawCarScreen(activeCar(), p); }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('#toast').classList.remove('on'); }
  radioT -= dt; if (radioT <= 0) $('#radio').classList.remove('on');
  // render
  if (composer) composer.render(); else renderer.render(scene, cam);
}
function stepPlayer(h, inp, first) {
  const env = { wet: world.wet > 0.5, cars: traffic.cars, frame: PQ.frame, t: G.t };
  if (G.mode === 'car') { const c = activeCar().phys; const ci = PQ.dialogOpen ? {} : inp; c.step(h, { throttle: ci.throttle, brake: ci.brake, steer: ci.steer, handbrake: ci.handbrake, boost: ci.boost }, env); G.stats.odo += Math.abs(c.speed) * h;
    if (c.inWater) { Audio.splash(); // tow to the last road we were on; with none recorded (fresh game, teleport, test placement) use the nearest drivable road,
      // otherwise the car would be 'towed' onto the same wet spot every frame
      let s = c.lastSafe; if (!s) { const nr = nearRoad(c.x, c.z, 400, e => { const w = W.ways[W.eW[e]]; return w[2] <= 8 && !(w[6] & 2); }); s = nr ? { x: nr.x, z: nr.z, yaw: Math.atan2(nr.dz, nr.dx) } : { x: c.x, z: c.z, yaw: c.yaw }; }
      c.place(s.x, s.z, s.yaw); c.lastSafe = s; toast('Splash!', 'Model X SUVs don\u2019t swim. Towed back to the road.'); PQ.log.push('tow'); }
    // other car parked: simple ground follow
    const o = G.cars[1 - G.active].phys; if (first && PQ.frame % 30 === 0) o.y = ground(o.x, o.z, o.y);
  } else if (G.mode === 'boat') { G.boat.step(h, { throttle: inp.throttle || Math.max(0, inp.fx), brake: inp.brake || Math.max(0, -inp.fx), steer: inp.steer }, env); }
  else { const c = Math.cos(G.camYaw), s = Math.sin(G.camYaw); const mx = inp.fx * c - inp.sx * s, mz = inp.fx * s + inp.sx * c; G.walker.step(h, { mx, mz, run: inp.run, jump: inp.jump && first }); for (const car of G.cars) { const p = car.phys; const d = Math.hypot(G.walker.x - p.x, G.walker.z - p.z); if (d < 2.4) { G.walker.x = p.x + (G.walker.x - p.x) / d * 2.4; G.walker.z = p.z + (G.walker.z - p.z) / d * 2.4; } } }
}
function riverRoar(p) { // Great Falls / Little Falls rapids get loud nearby
  let r = 0; for (const [x, z, k] of [[-3800, 2360, 1], [-3500, 2600, 0.6], [8650, 10450, 0.5]]) { const d = Math.hypot(p.x - x, p.z - z); r = Math.max(r, k * clamp(1 - d / 700, 0, 1)); } return r * 0.5; }
// ---------- HUD ----------
let lastStreet = '', limitMph = 25;
function updateHud(dt, p) {
  const inCar = G.mode === 'car', c = activeCar().phys; document.body.classList.toggle('incar', inCar || G.mode === 'boat'); document.body.classList.toggle('onfoot', G.mode === 'foot');
  const mph = Math.abs(p.v) * 2.23694; $('#spd').textContent = Math.round(mph); $('#gear').textContent = inCar ? (c.gear + (c.regen ? '' : ' · coast') + (c.braking && c.regen && c.speed > 1 ? ' · regen' : '')) : G.mode === 'boat' ? 'BOAT' : 'ON FOOT';
  const b = c.battery; $('#batt i').style.width = (b * 100) + '%'; $('#batt span').textContent = Math.round(b * 100) + '% · ' + Math.round(b * 333) + ' mi'; $('#batt').classList.toggle('low', b < 0.15);
  const nr = nearRoad(p.x, p.z, inCar ? 14 : 30); if (nr) { const n = wayName(nr.w) || CLASS_NAMES[nr.w[2]]; if (n !== lastStreet) { lastStreet = n; $('#street').textContent = n; } limitMph = nr.w[4]; $('#limit b').textContent = limitMph; $('#limit').classList.add('on'); } else { $('#street').textContent = placeName(p.x, p.z) || ''; lastStreet = ''; $('#limit').classList.remove('on'); }
  const over = inCar && mph > limitMph + 9; $('#limit').classList.toggle('over', over); if (over) G.stats.speeding += dt; PQ.street = lastStreet;
  $('#cash').textContent = G.free ? '' : fmtMoney(G.cash);
  // GPS banner
  if (G.route) { const g = guide.update(p.x, p.z, Math.abs(p.v), 0.1); PQ.nav = g; if (g) {
      if (g.needReroute && G.routeTo && !g.arrived) { const r = route(p.x, p.z, G.routeTo.x, G.routeTo.z, { heading: p.yaw }); if (r) { setRoute(r, G.routeLabel, true); say('Rerouting.'); PQ.log.push('reroute'); } guide.off = 0; }
      $('#nav').classList.add('on'); $('#navArrow').innerHTML = arrowSvg(g.next.type); $('#navDist').textContent = g.next.type === 'arrive' ? fmtDist(g.dNext) : fmtDist(g.dNext); $('#navStreet').textContent = g.next.type === 'arrive' ? (G.routeLabel || 'Destination') : (phrase(g.next).replace(/^\w/, m => m.toUpperCase()));
      const arr = new Date(Date.now() + g.eta * 1000); $('#eta').innerHTML = `<b>${Math.max(1, Math.round(g.eta / 60))} min</b> · ${fmtDist(g.remain)} · arrive ${arr.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`; $('#eta').classList.add('on');
      if (g.arrived && !G.arrivedT) { G.arrivedT = 4; } } }
  else { $('#nav').classList.remove('on'); $('#eta').classList.remove('on'); }
  if (G.arrivedT > 0) { G.arrivedT -= 0.1; if (G.arrivedT <= 0 && guide.arrived && !story.ownsRoute) clearRoute(); }
}
function arrowSvg(t) { const rot = { left: -90, right: 90, 'slight left': -45, 'slight right': 45, 'sharp left': -135, 'sharp right': 135, 'ramp left': -30, 'ramp right': 30, merge: 0, straight: 0, depart: 0, roundabout: 0, 'u-turn': 180 }[t] ?? 0;
  if (t === 'arrive') return '<svg viewBox="0 0 44 44"><circle cx="22" cy="18" r="9" fill="none" stroke="#fff" stroke-width="4"/><path d="M22 27 L22 40" stroke="#fff" stroke-width="4"/></svg>';
  if (t === 'roundabout') return '<svg viewBox="0 0 44 44"><circle cx="22" cy="24" r="9" fill="none" stroke="#fff" stroke-width="4"/><path d="M22 6 L22 15 M16 11 L22 5 L28 11" stroke="#fff" stroke-width="4" fill="none"/></svg>';
  return `<svg viewBox="0 0 44 44"><g transform="rotate(${rot} 22 26)"><path d="M22 40 L22 12 M12 21 L22 10 L32 21" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g></svg>`; }
function showRadio() { const s = Audio.song, st = STATIONS[Audio.station]; if (!s) return; $('#radio').innerHTML = `<b style="color:${st.color}">${st.name}</b> · ${st.genre}<br>♪ ${s.title} · ${s.artist}`; $('#radio').classList.add('on'); radioT = 4; PQ.radio = { station: st.name, song: s.title }; }
function drawCarScreen(car, p) { const s = car.mesh.userData.screen; const g = s.canvas.getContext('2d'); g.fillStyle = '#10151b'; g.fillRect(0, 0, 512, 320); const nav = PQ.nav; g.fillStyle = '#fff'; g.font = 'bold 28px sans-serif'; g.fillText(Math.round(Math.abs(p.v) * 2.237) + ' mph', 20, 44); g.font = '18px sans-serif'; g.fillStyle = '#9fb3c8'; g.fillText(PQ.street || '', 20, 72);
  if (nav && G.route) { g.fillStyle = '#1d5fd1'; g.fillRect(0, 90, 512, 70); g.fillStyle = '#fff'; g.font = 'bold 26px sans-serif'; g.fillText(fmtDist(nav.dNext), 20, 135); g.font = '18px sans-serif'; g.fillText(phrase(nav.next).slice(0, 40), 140, 132); }
  g.fillStyle = '#9fb3c8'; g.font = '16px sans-serif'; const st = STATIONS[Audio.station]; g.fillText('♪ ' + st.name + '  ' + (Audio.song ? Audio.song.title : ''), 20, 300); g.fillText(Math.round(car.phys.battery * 100) + '%', 440, 44); s.tex.needsUpdate = true; }
boot();
PQ.teleport = (x, z, yaw) => { const nr = nearRoad(x, z, 300, e => W.ways[W.eW[e]][2] <= 6) || { x, z, dx: 1, dz: 0 }; const y = yaw ?? Math.atan2(nr.dz, nr.dx); if (G.mode === 'car') activeCar().phys.place(nr.x, nr.z, y); else { G.walker.x = x; G.walker.z = z; G.walker.y = ground(x, z, null); } G.camYaw = y; PQ.frame = 0; return { x: nr.x, z: nr.z }; };
PQ.setTime = h => { G.clock = h; G.clockSet = true; };
