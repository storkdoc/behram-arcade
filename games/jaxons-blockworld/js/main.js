/* ==========================================================================
   JAXON'S BLOCKWORLD — main.js
   Game loop, player controller (keyboard+mouse with pointer lock, touch with
   virtual joystick, gamepad), mining/placing, inventory + crafting, quest,
   day/night sky, mobs, drops, HUD, save/continue, win screen.
   ========================================================================== */
import * as THREE from '../vendor/three/three.module.min.js';
import { World, makeMaterials, SX, SY, SZ, SEA, CS, NCX, NCZ, idx } from './world.js';
import { B, I, BLOCKS, ITEMS, RECIPES, buildAtlas, iconURL, isBlock, nameOf, stackOf, isFuel, faceTile, SOLID, OPAQUE, NB } from './blocks.js';
import { Mob, TYPES, moveBody, inWater, headInWater, Drops, Particles, makeModel } from './entities.js';
import { Audio } from './audio.js';
import { mulberry32 } from './noise.js';
import { createMP } from './mp.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const IS_TOUCH = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window || /Tesla/i.test(navigator.userAgent);
if (IS_TOUCH) document.body.classList.add('touch');
const MS = window.MoodSticker || { event() {}, screen() {}, game() {}, bindPause() {} };
MS.game && MS.game("Jaxon's Blockworld");

/* --------------------------------- renderer --------------------------------- */
const renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, IS_TOUCH ? 1.5 : 1.75));
renderer.autoClear = false;
const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0x9ccfff, 60, 118);
const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 420);
const hudScene = new THREE.Scene(); const hudCam = new THREE.PerspectiveCamera(70, 1, 0.01, 10);
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); hudCam.aspect = w / h; hudCam.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const atlas = buildAtlas();
const mats = makeMaterials(atlas.canvas);
const U = mats.uniforms;

/* ----------------------------------- sky ----------------------------------- */
const skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, glow: { value: new THREE.Color() } },
  vertexShader: 'varying vec3 vd; void main(){ vd = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: 'uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 glow; varying vec3 vd; void main(){ float h = clamp(vd.y, -0.2, 1.0); vec3 c = mix(hor, top, pow(max(h, 0.0), 0.55)); float s = max(dot(vd, sunDir), 0.0); c += glow * pow(s, 6.0) * (1.0 - abs(vd.y)) ; gl_FragColor = vec4(c, 1.0); }' });
const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 12), skyMat); sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);
function squareTex(draw) { const c = document.createElement('canvas'); c.width = c.height = 32; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return t; }
const sunTex = squareTex(g => { g.fillStyle = 'rgba(255,230,120,.25)'; g.fillRect(0, 0, 32, 32); g.fillStyle = '#fff6a0'; g.fillRect(6, 6, 20, 20); g.fillStyle = '#ffffff'; g.fillRect(9, 9, 14, 14); });
const moonTex = squareTex(g => { g.fillStyle = 'rgba(200,210,255,.15)'; g.fillRect(0, 0, 32, 32); g.fillStyle = '#dfe4f2'; g.fillRect(8, 8, 16, 16); g.fillStyle = '#b8bfd4'; g.fillRect(11, 11, 4, 4); g.fillRect(17, 16, 5, 4); g.fillRect(12, 19, 3, 3); });
const sun = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ map: sunTex, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
const moon = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({ map: moonTex, transparent: true, depthWrite: false, fog: false }));
sun.renderOrder = moon.renderOrder = -9; scene.add(sun, moon);
const starGeo = new THREE.BufferGeometry(); { const r = mulberry32(5), p = []; for (let i = 0; i < 700; i++) { const u = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - u * u); if (u < 0.05) continue; p.push(Math.cos(a) * s * 380, u * 380, Math.sin(a) * s * 380); } starGeo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); }
const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false })); stars.renderOrder = -9; stars.frustumCulled = false; scene.add(stars);
const cloudTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const r = mulberry32(11); for (let i = 0; i < 26; i++) { const x = r() * 64 | 0, y = r() * 64 | 0, w = 3 + r() * 9 | 0, h = 2 + r() * 5 | 0; g.fillStyle = '#fff'; for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) g.fillRect((x + dx * 64) , (y + dy * 64), w, h); } const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 6); return t; })();
const clouds = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.MeshBasicMaterial({ map: cloudTex, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide, fog: false }));
clouds.rotation.x = -Math.PI / 2; clouds.position.y = SY + 18; clouds.renderOrder = -8; scene.add(clouds);
// open ocean around the island
const oceanMat = new THREE.MeshBasicMaterial({ color: 0x2a62c8, transparent: true, opacity: 0.92 });
for (const [x, z, w, d] of [[SX / 2, -500, 2400, 1000], [SX / 2, SZ + 500, 2400, 1000], [-500, SZ / 2, 1000, SZ], [SX + 500, SZ / 2, 1000, SZ]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), oceanMat); m.rotation.x = -Math.PI / 2; m.position.set(x, SEA + 0.88, z); scene.add(m); }
const oceanFloor = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), new THREE.MeshBasicMaterial({ color: 0x1a3a6a })); oceanFloor.rotation.x = -Math.PI / 2; oceanFloor.position.set(SX / 2, SEA - 9, SZ / 2); scene.add(oceanFloor);

/* -------------------------- selection + crack overlay -------------------------- */
const selBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)), new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.7 }));
selBox.visible = false; scene.add(selBox);
const crackMat = new THREE.MeshBasicMaterial({ map: mats.tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const crackGeo = new THREE.BoxGeometry(1.002, 1.002, 1.002); const crack = new THREE.Mesh(crackGeo, crackMat); crack.visible = false; scene.add(crack);
function setCrackStage(s) { const t = 80 + s, uv = crackGeo.attributes.uv, base = crackGeo.userData.base || (crackGeo.userData.base = Float32Array.from(uv.array)); for (let i = 0; i < uv.count; i++) { uv.setXY(i, ((t % 16) + base[i * 2]) / 16, 1 - (((t / 16) | 0) + 1 - base[i * 2 + 1]) / 16); } uv.needsUpdate = true; }
// beacon beam
const beamMat = new THREE.MeshBasicMaterial({ color: 0x8ffcf6, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
const beam = new THREE.Group(); { const a = new THREE.Mesh(new THREE.BoxGeometry(0.5, 260, 0.5), beamMat); a.position.y = 130; const b = new THREE.Mesh(new THREE.BoxGeometry(0.9, 260, 0.9), new THREE.MeshBasicMaterial({ color: 0x3fd8e0, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); b.position.y = 130; beam.add(a, b); }
beam.visible = false; scene.add(beam);

/* ------------------------------ first-person hand ------------------------------ */
const handRoot = new THREE.Group(); hudScene.add(handRoot);
const jaxProto = makeModel('jaxon');
const handArm = jaxProto.parts.armR.children[0].clone(); handArm.material = jaxProto.mat.clone();
handArm.position.set(0, 0, 0); handArm.scale.setScalar(0.85); handArm.rotation.set(-1.2, 0.25, 0.1);
const handPivot = new THREE.Group(); handPivot.add(handArm); handPivot.position.set(0.5, -0.5, -0.75); handRoot.add(handPivot);
let heldMesh = null, heldId = -1;
const heldMat = new THREE.MeshBasicMaterial({ map: mats.tex, alphaTest: 0.5, side: THREE.DoubleSide });

/* ----------------------------------- state ----------------------------------- */
const DAY_LEN = 300, NIGHT_LEN = 200; // seconds for the bright half and dark half
const QUEST = [
  { t: 'Punch a tree! Hold MINE on a log to collect 3 Logs.', k: 'logs', n: 3 },
  { t: 'Open CRAFT: make Planks, then a Crafting Table. Place it down.', k: 'table', n: 1 },
  { t: 'Use the Crafting Table to craft a Wooden Pickaxe.', k: 'woodpick', n: 1 },
  { t: 'Mine stone with the pickaxe: collect 10 Cobblestone.', k: 'cobble', n: 10 },
  { t: 'Craft a Stone Pickaxe and a Furnace (8 Cobblestone) and place it.', k: 'furnace', n: 1 },
  { t: 'Find Coal Ore (black spots) and craft 4 Torches.', k: 'torches', n: 1 },
  { t: 'Mine 3 Iron Ore (tan spots) and smelt it at the Furnace.', k: 'iron', n: 3 },
  { t: 'Craft an Iron Pickaxe at the Crafting Table.', k: 'ironpick', n: 1 },
  { t: 'Dig deep (below layer 15) and mine 5 Diamonds!', k: 'diamonds', n: 5 },
  { t: 'Smelt 3 Glass (from sand) and 2 Gold Ingots (gold ore).', k: 'beaconparts', n: 5 },
  { t: 'Craft the BEACON at a Crafting Table.', k: 'beacon', n: 1 },
  { t: 'Place the Beacon under the open sky to light it!', k: 'lit', n: 1 },
];
let G = null; // current game
let MP = null; // online two-player (js/mp.js), null in solo
let world = null;
const keys = new Set();
const input = { mx: 0, mz: 0, lookX: 0, lookY: 0, jump: false, sneak: false, sprint: false, mine: false, place: false, placePressed: false, minePressed: false };
let sens = +(localStorage.getItem('jbw.sens') || 1); $('sens').value = sens;
let diff = +(localStorage.getItem('jbw.diff') || 1);

function newGame(mode, seed, save) {
  if (world) disposeWorld();
  G = { mode, diff: save ? save.diff : diff, seed, time: 0.02, day: 1, score: 0, elapsed: 0, deaths: 0, quest: 0, qc: {}, inv: new Array(36).fill(null), sel: 0, cam: 'first',
    stats: { mined: 0, placed: 0, mobs: 0, diamonds: 0, crafted: 0, ores: 0 }, mobs: [], won: false, beacon: null, spawn: null, bed: null, playing: false, paused: false, fx: [], lastSave: 0, nightsSurvived: 0 };
  world = new World(seed);
  return G;
}
function disposeWorld() {
  for (const m of world.meshes) for (const k of ['o', 'w']) if (m && m[k]) { scene.remove(m[k]); m[k].geometry.dispose(); }
  if (G) { for (const mob of G.mobs) scene.remove(mob.m.root); }
  drops.clear(); beam.visible = false;
}
const player = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, w: 0.3, h: 1.8, onGround: false, hp: 20, food: 20, sat: 5, air: 10, hurtT: 0, inv: 0, regenT: 0, foodT: 0, starveT: 0, airT: 0, fallY: null, swing: 0, fly: false, lastJumpTap: 0, stepT: 0, sprint: false, lastW: 0, bob: 0, eatT: 0 };
const pmodel = makeModel('jaxon'); scene.add(pmodel.root); pmodel.root.visible = false;
const drops = new Drops(scene, mats.tex);
const parts = new Particles(scene, 500);

/* -------------------------------- inventory -------------------------------- */
function countOf(id) { let n = 0; for (const s of G.inv) if (s && s.id === id) n += s.n; return n; }
function give(id, n = 1, quiet = false) {
  if (G.mode === 'creative' && !quiet) { /* creative still collects */ }
  const max = stackOf(id); let left = n;
  for (const s of G.inv) if (left && s && s.id === id && s.n < max) { const a = Math.min(max - s.n, left); s.n += a; left -= a; }
  for (let i = 0; i < 36 && left; i++) if (!G.inv[i]) { const a = Math.min(max, left); G.inv[i] = { id, n: a }; left -= a; }
  renderHotbar(); questCheck();
  return n - left;
}
function take(id, n) { let left = n; for (let i = 35; i >= 0 && left; i--) { const s = G.inv[i]; if (s && s.id === id) { const a = Math.min(s.n, left); s.n -= a; left -= a; if (!s.n) G.inv[i] = null; } } renderHotbar(); return left === 0; }
const held = () => G.inv[G.sel];
function consumeHeld() { if (G.mode === 'creative') return; const s = held(); if (!s) return; s.n--; if (s.n <= 0) G.inv[G.sel] = null; renderHotbar(); }

/* ----------------------------------- HUD ----------------------------------- */
function pixIcon(rows, cols) { const c = document.createElement('canvas'); c.width = 9; c.height = 9; const g = c.getContext('2d'); rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch !== '.') { g.fillStyle = cols[ch]; g.fillRect(x, y, 1, 1); } })); return c.toDataURL(); }
const HEART = ['.kk...kk.', 'krrk.krrk', 'krwrkrrrk', 'krrrrrrrk', '.krrrrrk.', '..krrrk..', '...krk...', '....k....', '.........'];
const ICON = {
  heart: pixIcon(HEART, { k: '#1a0000', r: '#e8222e', w: '#ffb0b0' }), heartE: pixIcon(HEART, { k: '#1a0000', r: '#3a1a1a', w: '#3a1a1a' }),
  heartH: pixIcon(HEART.map(r => r.slice(0, 5).replace(/r|w/g, 'r') + r.slice(5).replace(/r|w/g, 'e')), { k: '#1a0000', r: '#e8222e', e: '#3a1a1a' }),
  food: pixIcon(['....kk...', '...kbbk..', '..kbbbbk.', '..kbbbbk.', '...kbbk..', '..kwk.k..', '.kwk.....', 'kwk......', '.k.......'], { k: '#2a1000', b: '#c4824a', w: '#f4f0e0' }),
  foodE: pixIcon(['....kk...', '...k..k..', '..k....k.', '..k....k.', '...k..k..', '..k.k.k..', '.k.k.....', 'k.k......', '.k.......'], { k: '#2a1000' }),
  air: pixIcon(['..kkkk...', '.kwbbbk..', 'kwbbbbbk.', 'kbbbbbbk.', 'kbbbbbbk.', '.kbbbbk..', '..kkkk...', '.........', '.........'], { k: '#0a2a6a', b: '#4a9aff', w: '#ffffff' }),
};
let hbCache = '';
function renderHotbar() {
  if (!G) return; const key = G.inv.slice(0, 9).map(s => s ? s.id + 'x' + s.n : '-').join(',') + '|' + G.sel;
  if (key !== hbCache) {
    hbCache = key; const hb = $('hotbar'); hb.innerHTML = '';
    for (let i = 0; i < 9; i++) { const s = G.inv[i]; const d = document.createElement('div'); d.className = 'slot' + (i === G.sel ? ' sel' : ''); d.dataset.i = i; if (s) { d.innerHTML = `<img src="${iconURL(atlas, s.id)}" alt="">` + (s.n > 1 ? `<b>${s.n}</b>` : ''); } hb.appendChild(d); }
  }
  const s = held(); const h = $('held'); const nm = s ? nameOf(s.id) : '';
  if (h.textContent !== nm) { h.textContent = nm; h.style.opacity = 1; clearTimeout(h._t); h._t = setTimeout(() => h.style.opacity = 0, 1600); }
}
$('hotbar').addEventListener('pointerdown', e => { const s = e.target.closest('.slot'); if (!s) return; e.stopPropagation(); G.sel = +s.dataset.i; renderHotbar(); Audio.click(); });
let barCache = '';
function renderBars() {
  const hp = Math.ceil(player.hp), fd = Math.ceil(player.food), air = headInWater(world, player) ? Math.ceil(player.air) : -1;
  const key = hp + ',' + fd + ',' + air + G.mode; if (key === barCache) return; barCache = key;
  const crea = G.mode === 'creative';
  $('hearts').innerHTML = crea ? '' : Array.from({ length: 10 }, (_, i) => `<img src="${hp >= (i + 1) * 2 ? ICON.heart : hp === i * 2 + 1 ? ICON.heartH : ICON.heartE}">`).join('');
  $('food').innerHTML = crea ? '' : Array.from({ length: 10 }, (_, i) => `<img src="${fd > (9 - i) * 2 ? ICON.food : ICON.foodE}">`).join('');
  $('air').innerHTML = air >= 0 && !crea ? Array.from({ length: Math.max(0, air) }, () => `<img src="${ICON.air}">`).join('') : '';
}
function toast(txt, cls = '') { const d = document.createElement('div'); d.className = 'toast ' + cls; d.textContent = txt; $('toasts').appendChild(d); setTimeout(() => d.remove(), 2500); while ($('toasts').children.length > 4) $('toasts').firstChild.remove(); }
let tipT = 0; function tip(txt, secs = 4) { const t = $('tip'); t.textContent = txt; t.style.opacity = 1; tipT = secs; }
function addScore(n, why) { if (G.mode !== 'quest') return; G.score = Math.max(0, G.score + n); if (why) toast(`+${n} ${why}`); }

/* ---------------------------------- quest ---------------------------------- */
function qProgress(k) {
  const q = G.qc;
  if (MP && MP.active && MP.mode === 'coop') { const f = MP.sharedFlags(); if (f && (k === 'woodpick' || k === 'ironpick') && f[k]) return 1; }
  return baseProgress(k, q);
}
function baseProgress(k, q) {
  switch (k) {
    case 'logs': return q.logs || 0;
    case 'table': return q.tablePlaced ? 1 : 0;
    case 'woodpick': return countOf(I.WOOD_PICK) || countOf(I.STONE_PICK) || countOf(I.IRON_PICK) ? 1 : 0;
    case 'cobble': return Math.min(10, q.cobble || 0);
    case 'furnace': return q.furnacePlaced && (countOf(I.STONE_PICK) || countOf(I.IRON_PICK)) ? 1 : 0;
    case 'torches': return q.torches ? 1 : 0;
    case 'iron': return Math.min(3, q.iron || 0);
    case 'ironpick': return countOf(I.IRON_PICK) ? 1 : 0;
    case 'diamonds': return Math.min(5, MP && MP.active && MP.mode === 'coop' && G.mpDiaShared !== undefined ? G.mpDiaShared : G.stats.diamonds);
    case 'beaconparts': return Math.min(3, countOf(B.GLASS)) + Math.min(2, countOf(I.GOLD)) + (q.beaconCrafted ? 5 : 0);
    case 'beacon': return q.beaconCrafted ? 1 : 0;
    case 'lit': return G.won ? 1 : 0;
  }
  return 0;
}
function questCheck() {
  if (!G || G.mode !== 'quest') return;
  if (MP && MP.active && MP.questOverride()) return; // online two-player: shared / race progress handled by mp.js
  let moved = false;
  while (G.quest < QUEST.length && qProgress(QUEST[G.quest].k) >= QUEST[G.quest].n) {
    G.quest++; moved = true;
    if (G.quest < QUEST.length) { addScore(300, 'QUEST STEP'); }
  }
  if (moved && G.quest < QUEST.length) { Audio.quest(); toast('NEW GOAL!', 'big'); MS.event && MS.event('big'); }
  renderQuest();
}
function renderQuest() {
  const qd = $('quest');
  if (MP && MP.active && MP.renderQuestPanel(qd)) return;
  if (G.mode !== 'quest') { qd.querySelector('.qh').textContent = 'CREATIVE'; $('qText').textContent = 'Build anything! Double-tap jump to fly.'; $('qProg').textContent = ''; $('qSteps').innerHTML = ''; return; }
  qd.querySelector('.qh').textContent = `QUEST ${Math.min(G.quest + 1, QUEST.length)}/${QUEST.length}`;
  if (G.quest >= QUEST.length) { $('qText').textContent = 'The Beacon is lit! Keep exploring.'; $('qProg').textContent = ''; }
  else { const q = QUEST[G.quest]; $('qText').textContent = q.t; $('qProg').textContent = q.n > 1 ? `${qProgress(q.k)} / ${q.n}` : ''; }
  $('qSteps').innerHTML = QUEST.map((_, i) => `<i class="${i < G.quest ? 'd' : i === G.quest ? 'c' : ''}"></i>`).join('');
}

/* ---------------------------------- lighting ---------------------------------- */
let dayLight = 1;
function lightAt(x, y, z) { const s = world.skyAt(x, y, z), b = world.blkAt(x, y, z); return Math.max(0.06, Math.max(Math.pow(0.8, 15 - s) * dayLight, Math.pow(0.8, 15 - b))); }
function isNight() { return G.time > 0.5 && G.time < 0.985; }

/* ----------------------- online two-player (js/mp.js) ----------------------- */
/* ----------------------------- loading / starting ----------------------------- */
async function startGame(mode, opts = {}) {
  Audio.init(); show('loading'); document.body.classList.remove('playing');
  $('loadTip').textContent = ['Torches keep Grumblers away.', 'Boomshrooms hiss before they burst. Run!', 'Leaves sometimes drop apples.', 'Diamonds hide deep, below layer 15.', 'A Bed skips the night.', 'Cook meat in the Furnace for a full belly.'][Math.random() * 6 | 0];
  $('loadBar').style.width = '5%'; $('loadTxt').textContent = 'GENERATING WORLD…';
  await frame(); await frame();
  const save = opts.save; const seed = save ? save.seed : (opts.seed || (Math.random() * 1e9) | 0);
  newGame(mode, seed, save); if (opts.diff !== undefined) G.diff = opts.diff;
  world.generate(); world.lightAll && 0;
  if (save) { world.applyEdits(save.edits); }
  $('loadBar').style.width = '35%'; $('loadTxt').textContent = 'BUILDING CHUNKS…'; await frame();
  world.onEdit = (i, id) => { if (MP && MP.active) MP.onEdit(i, id); };
  world.initMeshes(scene, mats.o, mats.w);
  const total = NCX * NCZ; const sp = world.findSpawn(); G.spawn = sp;
  // nearest chunks first
  const order = [...Array(total).keys()].sort((a, b) => { const d = c => { const x = (c % NCX + 0.5) * CS - sp.x, z = ((c / NCX | 0) + 0.5) * CS - sp.z; return x * x + z * z; }; return d(a) - d(b); });
  for (let i = 0; i < total; i++) { world.buildChunk(order[i]); if (i % 10 === 9) { $('loadBar').style.width = (35 + 60 * i / total) + '%'; await frame(); } }
  // player
  Object.assign(player, { hp: 20, food: 20, sat: 5, air: 10, fly: false, hurtT: 0, fallY: null, vel: new THREE.Vector3(), yaw: Math.PI * 0.25, pitch: -0.1 });
  if (save) {
    Object.assign(G, { time: save.time, day: save.day, score: save.score, elapsed: save.elapsed, deaths: save.deaths, quest: save.quest, qc: save.qc, inv: save.inv, sel: save.sel, stats: save.stats, bed: save.bed, won: save.won, beacon: save.beacon, nightsSurvived: save.nights || 0 });
    player.pos.set(save.p[0], save.p[1], save.p[2]); player.yaw = save.p[3]; player.pitch = save.p[4]; player.hp = save.hp; player.food = save.food;
    if (G.beacon) { beam.position.set(G.beacon[0] + 0.5, G.beacon[1] + 1, G.beacon[2] + 0.5); beam.visible = true; }
  } else {
    player.pos.set(sp.x, sp.y + 0.01, sp.z);
    if (mode === 'creative') { const list = [B.GRASS, B.DIRT, B.STONE, B.COBBLE, B.PLANKS, B.LOG, B.GLASS, B.TORCH, B.BRICK]; list.forEach((id, i) => G.inv[i] = { id, n: 64 }); }
    else if (G.diff === 0) { G.inv[0] = { id: I.APPLE, n: 3 }; }
  }
  if (!(MP && MP.isGuest)) spawnAnimals(save ? 30 : 46); // online guest: mobs come from the host
  renderHotbar(); renderQuest(); barCache = '';
  $('loadBar').style.width = '100%'; await frame();
  G.playing = true; G.paused = false; show(null); document.body.classList.add('playing');
  Audio.setSong(isNight() ? 'night' : 'day'); MS.screen && MS.screen('play'); MS.event && MS.event('start');
  if (!save) { tip(IS_TOUCH ? 'Drag left to walk, drag right to look. Hold still on a tree to punch it!' : 'Click to look around. WASD to move. Hold left mouse on a tree to punch it!', 7); }
  requestLock();
  window.JB.ready = true;
  if (MP && MP.active) MP.onGameStarted();
}
const frame = () => new Promise(r => requestAnimationFrame(() => r()));

/* ---------------------------------- animals ---------------------------------- */
function spawnAnimals(n) {
  const r = mulberry32(G.seed ^ 77 ^ (G.elapsed | 0));
  let tries = 0, made = 0;
  while (made < n && tries++ < n * 40) {
    const x = 4 + r() * (SX - 8) | 0, z = 4 + r() * (SZ - 8) | 0; const y = world.topY(x, z);
    if (world.get(x, y, z) !== B.GRASS || SOLID[world.get(x, y + 1, z)]) continue;
    const type = ['pig', 'sheep', 'chicken'][r() * 3 | 0]; addMob(type, x + 0.5, y + 1, z + 0.5); made++;
  }
}
function addMob(type, x, y, z) { const m = new Mob(type, x, y, z); scene.add(m.m.root); G.mobs.push(m); return m; }
function removeMob(m) { scene.remove(m.m.root); m.m.mat.dispose(); const i = G.mobs.indexOf(m); if (i >= 0) G.mobs.splice(i, 1); }
const hostileCap = () => Math.round([3, 6, 9][G.diff] * (MP && MP.twoPlayers() ? 1.6 : 1)); // two players: more night threats
let spawnT = 0;
function trySpawnHostile(dt) {
  if (G.mode !== 'quest') return; spawnT -= dt; if (spawnT > 0) return; spawnT = 0.7;
  const hostile = G.mobs.filter(m => m.T.hostile).length; if (hostile >= hostileCap()) return;
  const night = isNight();
  const around = MP && MP.twoPlayers() && Math.random() < 0.5 ? MP.guestPos() || player.pos : player.pos;
  for (let t = 0; t < 6; t++) {
    const a = Math.random() * Math.PI * 2, d = 16 + Math.random() * 22; const x = Math.floor(around.x + Math.cos(a) * d), z = Math.floor(around.z + Math.sin(a) * d);
    if (x < 1 || z < 1 || x >= SX - 1 || z >= SZ - 1) continue;
    let y;
    if (night && Math.random() < 0.65) { y = world.topY(x, z) + 1; if (world.get(x, y - 1, z) === B.WATER || BLOCKS[world.get(x, y - 1, z)].leaves) continue; }
    else { y = Math.floor(around.y) + ((Math.random() * 20) | 0) - 10; if (y < 2 || y > SY - 3) continue; if (!SOLID[world.get(x, y - 1, z)] || SOLID[world.get(x, y, z)] || SOLID[world.get(x, y + 1, z)]) continue; if (world.skyAt(x, y, z) > 6) continue; }
    if (SOLID[world.get(x, y, z)] || SOLID[world.get(x, y + 1, z)] || world.get(x, y, z) === B.WATER) continue;
    if (world.blkAt(x, y, z) >= 8) continue; // torches keep them away
    if (world.skyAt(x, y, z) >= 12 && !night) continue;
    if (G.beacon && Math.hypot(x - G.beacon[0], z - G.beacon[2]) < 20) continue;
    addMob(Math.random() < 0.35 ? 'boom' : 'grumbler', x + 0.5, y, z + 0.5); return;
  }
}

/* ------------------------------------ input ------------------------------------ */
let locked = false, dragLook = false;
function requestLock() { if (IS_TOUCH) return; const c = $('gl'); try { const p = c.requestPointerLock && c.requestPointerLock(); if (p && p.catch) p.catch(() => { dragLook = true; }); } catch (e) { dragLook = true; } }
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === $('gl'); if (!locked && G && G.playing && !G.paused && !uiOpen() && !IS_TOUCH && !dragLook) pause(); });
document.addEventListener('pointerlockerror', () => { dragLook = true; });
const uiOpen = () => ['craft', 'pause', 'dead', 'win', 'help', 'mpEnd', 'mpJoin', 'mpHost', 'mpMode'].some(id => $(id).classList.contains('on'));
const gl = $('gl'); let mouseDrag = null;
gl.addEventListener('mousedown', e => {
  if (!G || !G.playing || G.paused || IS_TOUCH) return; Audio.init();
  if (!locked && !dragLook) { requestLock(); return; }
  if (e.button === 0) { input.mine = true; input.minePressed = true; } else if (e.button === 2) { input.place = true; input.placePressed = true; }
  if (dragLook) mouseDrag = { x: e.clientX, y: e.clientY };
});
addEventListener('mouseup', e => { if (e.button === 0) input.mine = false; if (e.button === 2) input.place = false; mouseDrag = null; });
addEventListener('mousemove', e => {
  if (!G || !G.playing || G.paused) return;
  if (locked) { input.lookX += e.movementX; input.lookY += e.movementY; }
  else if (dragLook && mouseDrag) { input.lookX += (e.clientX - mouseDrag.x) * 1.5; input.lookY += (e.clientY - mouseDrag.y) * 1.5; mouseDrag = { x: e.clientX, y: e.clientY }; }
});
gl.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('wheel', e => { if (!G || !G.playing || uiOpen()) return; G.sel = (G.sel + (e.deltaY > 0 ? 1 : 8)) % 9; renderHotbar(); }, { passive: true });
addEventListener('keydown', e => {
  if (e.key === '`') return;
  const k = e.code; if (k === 'Tab') e.preventDefault();
  if (!G || !G.playing) return; Audio.init();
  if (k === 'KeyE' || k === 'KeyC' || k === 'Tab') { if ($('craft').classList.contains('on')) closeCraft(); else if (!uiOpen()) openCraft(); return; }
  if (k === 'Escape' || k === 'KeyP') { if ($('craft').classList.contains('on')) closeCraft(); else if ($('help').classList.contains('on')) closeHelp(); else if (G.paused) resume(); else pause(); return; }
  if (k === 'KeyM') { Audio.setMuted(!Audio.muted); syncSnd(); toast(Audio.muted ? 'SOUND OFF' : 'SOUND ON'); return; }
  if (k === 'KeyN') { Audio.setMusic(!Audio.music); syncSnd(); toast(Audio.music ? 'MUSIC ON' : 'MUSIC OFF'); return; }
  if (uiOpen()) return;
  if (k.startsWith('Digit')) { const n = +k.slice(5); if (n >= 1 && n <= 9) { G.sel = n - 1; renderHotbar(); } }
  if (k === 'KeyF' || k === 'KeyV' || k === 'F5') { e.preventDefault(); toggleView(); }
  if (k === 'Space') { e.preventDefault(); if (!e.repeat) jumpTap(); }
  if (k === 'KeyW' && !e.repeat) { const now = performance.now(); if (now - player.lastW < 280) player.sprint = true; player.lastW = now; }
  if (k === 'KeyQ' && !e.repeat) { input.placePressed = true; }
  if (k === 'KeyG' && !e.repeat && MP && MP.active) { MP.dropHeld(); }
  keys.add(k);
});
addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'KeyW') player.sprint = false; });
addEventListener('blur', () => { keys.clear(); input.mine = input.place = false; });
function jumpTap() { const now = performance.now(); if (G.mode === 'creative' && now - player.lastJumpTap < 300) { player.fly = !player.fly; player.vel.y = 0; toast(player.fly ? 'FLYING' : 'WALKING'); $('tDown').classList.toggle('hide', !player.fly); } player.lastJumpTap = now; }
function toggleView() { G.cam = G.cam === 'first' ? 'third' : G.cam === 'third' ? 'front' : 'first'; toast(G.cam === 'first' ? 'FIRST PERSON' : G.cam === 'third' ? 'THIRD PERSON' : 'FRONT VIEW'); }

// touch: dynamic joystick on the left, look-drag on the right (tap = place, hold = mine)
const touches = new Map(); let stickId = null, stickO = null, lookId = null;
const tEl = $('touch');
tEl.addEventListener('pointerdown', e => {
  if (e.target.closest('.tb')) return; Audio.init(); e.preventDefault();
  const left = e.clientX < innerWidth * 0.42;
  if (left && stickId === null) { stickId = e.pointerId; stickO = { x: e.clientX, y: e.clientY }; const s = $('stick'); s.style.display = 'block'; s.style.left = e.clientX + 'px'; s.style.top = e.clientY + 'px'; $('stickHint').style.display = 'none'; }
  else if (lookId === null) { lookId = e.pointerId; touches.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: 0, held: false }); }
  try { tEl.setPointerCapture(e.pointerId); } catch (_) {}
});
tEl.addEventListener('pointermove', e => {
  if (e.pointerId === stickId) { const dx = e.clientX - stickO.x, dy = e.clientY - stickO.y, L = Math.hypot(dx, dy), m = 55; const k = L > m ? m / L : 1; input.mx = dx * k / m; input.mz = dy * k / m; player.sprint = L > m * 1.15 && dy < 0; $('stick').firstElementChild.style.transform = `translate(${dx * k}px,${dy * k}px)`; }
  else if (e.pointerId === lookId) { const t = touches.get(e.pointerId); const dx = e.clientX - t.x, dy = e.clientY - t.y; t.x = e.clientX; t.y = e.clientY; t.moved += Math.abs(dx) + Math.abs(dy); input.lookX += dx * 2.2; input.lookY += dy * 2.2; }
});
function endTouch(e) {
  if (e.pointerId === stickId) { stickId = null; input.mx = input.mz = 0; player.sprint = false; $('stick').style.display = 'none'; $('stick').firstElementChild.style.transform = ''; }
  else if (e.pointerId === lookId) { const t = touches.get(e.pointerId); lookId = null; touches.delete(e.pointerId); if (t && !t.held && t.moved < 14 && performance.now() - t.t < 320) { input.placePressed = true; input.tapAttack = true; } if (t && t.held) input.mine = false; }
}
tEl.addEventListener('pointerup', endTouch); tEl.addEventListener('pointercancel', endTouch);
function holdBtn(id, on, off) { const el = $(id); el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); Audio.init(); el.classList.add('on'); try { el.setPointerCapture(e.pointerId); } catch (_) {} on(); }); const up = e => { el.classList.remove('on'); off && off(); }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); }
holdBtn('tJump', () => { input.jump = true; jumpTap(); }, () => input.jump = false);
holdBtn('tMine', () => { input.mine = true; input.minePressed = true; }, () => input.mine = false);
holdBtn('tPlace', () => { input.place = true; input.placePressed = true; }, () => input.place = false);
holdBtn('tDown', () => input.sneak = true, () => input.sneak = false);
holdBtn('tCraft', () => openCraft());
holdBtn('tView', () => toggleView());
holdBtn('tPause', () => pause());
holdBtn('tDrop', () => { if (MP && MP.active) MP.dropHeld(); });

// gamepad
const gpPrev = {};
function pollPad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : []; const p = pads && [...pads].find(x => x);
  if (!p) return null; const dz = v => Math.abs(v) < 0.15 ? 0 : v; const b = i => p.buttons[i] && p.buttons[i].pressed; const edge = i => { const v = b(i); const r = v && !gpPrev[i]; gpPrev[i] = v; return r; };
  const st = { mx: dz(p.axes[0]), mz: dz(p.axes[1]), lx: dz(p.axes[2] || 0), ly: dz(p.axes[3] || 0), jump: b(0), sneak: b(1), mine: b(7), place: b(6) };
  if (edge(0)) jumpTap(); if (edge(7)) input.minePressed = true; if (edge(6)) input.placePressed = true;
  if (edge(4)) { G.sel = (G.sel + 8) % 9; renderHotbar(); } if (edge(5)) { G.sel = (G.sel + 1) % 9; renderHotbar(); }
  if (edge(2)) { if ($('craft').classList.contains('on')) closeCraft(); else openCraft(); } if (edge(3)) toggleView(); if (edge(9)) { if (G.paused) resume(); else pause(); }
  return st;
}

/* ------------------------------- interactions ------------------------------- */
const eye = new THREE.Vector3(), dir = new THREE.Vector3();
let target = null, mineState = { key: '', prog: 0, sndT: 0 }, placeRepeat = 0, attackCd = 0, mineRepeat = 0;
function lookDir(out) { const cp = Math.cos(player.pitch); return out.set(-Math.sin(player.yaw) * cp, Math.sin(player.pitch), -Math.cos(player.yaw) * cp); }
function heldTool() { const s = held(); return s && ITEMS[s.id] ? ITEMS[s.id] : null; }
function breakTime(id) {
  const d = BLOCKS[id]; if (d.hard < 0) return Infinity; if (G.mode === 'creative') return 0.12;
  const t = heldTool(); let tm = d.hard;
  if (d.pick) { if (t && t.pickTier) tm = d.hard / t.speed; else tm = d.hard * 2.2; }
  else if (t && t.pickTier && (id === B.LOG || id === B.BIRCH_LOG || id === B.PLANKS || id === B.TABLE)) tm = d.hard / 1.6;
  if (t && t.sword && d.leaves) tm *= 0.4;
  if (inWater(world, player) && !player.onGround) tm *= 2;
  return Math.max(0.05, tm * [0.8, 1, 1.1][G.diff]);
}
function canHarvest(id) { const d = BLOCKS[id]; if (!d.pick) return true; const t = heldTool(); return t && t.pickTier >= d.tier; }
function rayMob(ox, oy, oz, dx, dy, dz, maxT) {
  let best = null, bt = maxT;
  for (const m of G.mobs) {
    if (m.dead) continue; const w = m.w + 0.1, x0 = m.pos.x - w, x1 = m.pos.x + w, y0 = m.pos.y, y1 = m.pos.y + m.h, z0 = m.pos.z - w, z1 = m.pos.z + w;
    let tmin = 0, tmax = bt;
    for (const [o, d, a, b] of [[ox, dx, x0, x1], [oy, dy, y0, y1], [oz, dz, z0, z1]]) { if (Math.abs(d) < 1e-8) { if (o < a || o > b) { tmin = Infinity; break; } continue; } let t1 = (a - o) / d, t2 = (b - o) / d; if (t1 > t2) [t1, t2] = [t2, t1]; tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmin > tmax) break; }
    if (tmin <= tmax && tmin < bt) { bt = tmin; best = m; }
  }
  return best;
}
function blockSound(id) { return (BLOCKS[id] && BLOCKS[id].snd) || 'dirt'; }
let remoteHarvest = true;
function breakRemote(x, y, z, hv) { remoteHarvest = hv; breakBlock(x, y, z, true, true); }
function breakBlock(x, y, z, byPlayer = true, remote = false) {
  const id = world.get(x, y, z); if (!id || id === B.BEDROCK) return;
  const mpRes = (!remote && MP && MP.active) ? MP.localBreak(x, y, z, id, byPlayer) : null; // online guest: the host spawns the drops
  const d = BLOCKS[id]; world.set(x, y, z, 0);
  const avg = atlas.avg[faceTile(id, 4)] || [1, 1, 1]; parts.burst(x + 0.5, y + 0.5, z + 0.5, avg, 16, 3.5, 0.1, 0.9);
  Audio.dig(blockSound(id), true);
  if (byPlayer) {
    G.stats.mined++;
    const harvest = remote ? remoteHarvest : canHarvest(id);
    if (G.mode === 'quest' && harvest) {
      let drop = d.drop; let n = 1;
      if (d.leaves) { drop = Math.random() < 0.09 ? I.APPLE : 0; }
      if (id === B.GRAVEL && Math.random() < 0.1) drop = I.STICK;
      if (drop && !(mpRes && mpRes.noDrop)) drops.spawn(drop, n, x + 0.5, y + 0.5, z + 0.5);
      if (id === B.LOG || id === B.BIRCH_LOG) G.qc.logs = (G.qc.logs || 0) + 1;
      if (id === B.STONE || id === B.COBBLE) G.qc.cobble = (G.qc.cobble || 0) + 1;
      if (id === B.IRON_ORE) G.qc.ironOre = (G.qc.ironOre || 0) + 1;
      if (d.xp) { G.stats.ores++; addScore(d.xp); }
      if (id === B.DIAMOND_ORE) { if (remote) MP.guestMinedDiamond(); else G.stats.diamonds++; if (!remote) Audio.diamond(); toast(`DIAMOND! ${G.stats.diamonds}/5`, 'dia'); parts.burst(x + 0.5, y + 0.5, z + 0.5, [0.4, 1, 1], 24, 4, 0.08, 1.2, 4, true); MS.event && MS.event('big'); }
    } else if (G.mode === 'quest' && d.pick && !remote) { tip('Too hard to collect: you need a ' + (d.tier >= 3 ? 'Iron' : d.tier >= 2 ? 'Stone' : 'Wooden') + ' Pickaxe for ' + d.name + '.'); }
    if (id === B.BEACON && G.beacon && G.beacon[0] === x && G.beacon[1] === y && G.beacon[2] === z) { beam.visible = false; }
  }
  // things that need support
  const up = world.get(x, y + 1, z); if (up === B.TORCH || BLOCKS[up].shape === 'cross') breakBlock(x, y + 1, z, byPlayer, remote);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (world.get(x + dx, y, z + dz) === B.TORCH && !torchSupported(x + dx, y, z + dz)) breakBlock(x + dx, y, z + dz, byPlayer, remote);
  questCheck();
}
function torchSupported(x, y, z) { return SOLID[world.get(x, y - 1, z)] && OPAQUE[world.get(x, y - 1, z)] || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => OPAQUE[world.get(x + dx, y, z + dz)]); }
function aabbHitsCell(e, x, y, z) { return e.pos.x + e.w > x && e.pos.x - e.w < x + 1 && e.pos.z + e.w > z && e.pos.z - e.w < z + 1 && e.pos.y + e.h > y && e.pos.y < y + 1; }
function useOrPlace() {
  const s = held(); const hit = target;
  // interact with stations
  if (hit && !keys.has('ShiftLeft') && !keys.has('ShiftRight')) {
    if (hit.id === B.TABLE || hit.id === B.FURNACE) { openCraft(hit.id === B.TABLE ? 'table' : 'furnace'); return true; }
    if (hit.id === B.BED) { trySleep(hit); return true; }
  }
  if (s && ITEMS[s.id] && ITEMS[s.id].food) {
    if (G.mode === 'creative' || player.food >= 20) { tip('You are full!', 2); return false; }
    player.food = Math.min(20, player.food + ITEMS[s.id].food); player.sat = Math.min(player.food, player.sat + ITEMS[s.id].food * 0.6);
    Audio.eat(); consumeHeld(); parts.burst(player.pos.x - Math.sin(player.yaw) * 0.5, player.pos.y + 1.4, player.pos.z - Math.cos(player.yaw) * 0.5, [0.9, 0.6, 0.4], 8, 2, 0.06, 0.6); player.swing = 1; return true;
  }
  if (!s || !isBlock(s.id) || !hit) return false;
  let x = hit.x + hit.nx, y = hit.y + hit.ny, z = hit.z + hit.nz;
  if (BLOCKS[hit.id].replaceable) { x = hit.x; y = hit.y; z = hit.z; }
  if (!world.inb(x, y, z)) return false;
  const cur = world.get(x, y, z); if (cur && cur !== B.WATER && !BLOCKS[cur].replaceable) return false;
  const id = s.id, d = BLOCKS[id];
  if (d.solid && (aabbHitsCell(player, x, y, z) || G.mobs.some(m => aabbHitsCell(m, x, y, z)))) return false;
  if (id === B.TORCH && (hit.ny === -1 || !torchSupported(x, y, z))) return false;
  if ((d.shape === 'cross') && ![B.GRASS, B.DIRT, B.SNOW].includes(world.get(x, y - 1, z))) return false;
  world.set(x, y, z, id); consumeHeld(); Audio.place(blockSound(id)); player.swing = 1; G.stats.placed++;
  if (MP && MP.active) MP.localPlace(x, y, z, id);
  if (id === B.TABLE) G.qc.tablePlaced = 1; if (id === B.FURNACE) G.qc.furnacePlaced = 1;
  if (id === B.BED) { G.bed = [x + 0.5, y + 1, z + 0.5]; toast('SPAWN POINT SET'); }
  if (id === B.BEACON) checkBeacon(x, y, z);
  questCheck(); return true;
}
function checkBeacon(x, y, z) {
  let open = true; for (let yy = y + 1; yy < SY; yy++) { const v = world.get(x, yy, z); if (OPAQUE[v] || BLOCKS[v].leaves) { open = false; break; } }
  if (!open) { tip('The Beacon needs open sky above it. Clear the blocks over it!', 5); return; }
  G.beacon = [x, y, z]; beam.position.set(x + 0.5, y + 1, z + 0.5); beam.visible = true; Audio.beacon();
  if (MP && MP.active && MP.localBeacon(x, y, z)) return; // Diamond Race: your own Beacon wins
  if (G.mode === 'quest' && !G.won) win();
}
function trySleep(hit) {
  G.bed = [hit.x + 0.5, hit.y + 1, hit.z + 0.5];
  if (!isNight()) { toast('SPAWN POINT SET'); tip('You can only sleep at night. Your bed is now your respawn point.', 4); return; }
  const near = G.mobs.some(m => m.T.hostile && m.pos.distanceTo(player.pos) < 8); if (near) { tip('You may not rest now: monsters are nearby!', 3); return; }
  if (MP && MP.isGuest) { MP.guestWantsSleep(); return; } // online guest: ask the host to skip the night
  Audio.sleep(); $('fade').style.opacity = 1; if (!(MP && MP.active)) G.paused = true;
  setTimeout(() => { G.time = 0.0; G.day++; G.nightsSurvived++; for (const m of [...G.mobs]) if (m.T.hostile) removeMob(m); $('fade').style.opacity = 0; G.paused = false; toast(`DAY ${G.day}`, 'big'); addScore(100, 'GOOD MORNING'); }, 1600);
}

/* --------------------------------- crafting UI --------------------------------- */
let craftStation = 'hand', pickSlot = -1;
function stationNear(kind) {
  if (kind === 'hand') return true; if (G.mode === 'creative') return true;
  const id = kind === 'table' ? B.TABLE : B.FURNACE; const px = Math.floor(player.pos.x), py = Math.floor(player.pos.y), pz = Math.floor(player.pos.z);
  for (let y = py - 3; y <= py + 4; y++) for (let z = pz - 4; z <= pz + 4; z++) for (let x = px - 4; x <= px + 4; x++) if (world.get(x, y, z) === id) return true;
  return false;
}
function fuelCount() { return countOf(I.COAL) + countOf(B.PLANKS) + countOf(B.LOG) + countOf(B.BIRCH_LOG) + countOf(I.STICK); }
function canCraft(r) {
  let need = r.need; if (r.alt && !need.every(([id, n]) => countOf(id) >= n)) need = r.alt;
  if (!need.every(([id, n]) => countOf(id) >= n)) return false;
  if (r.fuel) { // fuel must be on top of the ingredients
    const spare = fuelCount() - need.reduce((a, [id, n]) => a + (isFuel(id) ? n : 0), 0); if (spare < 1) return false;
  }
  return true;
}
function doCraft(r) {
  if (!canCraft(r) || !stationNear(r.at)) return false;
  let need = r.need; if (r.alt && !need.every(([id, n]) => countOf(id) >= n)) need = r.alt;
  for (const [id, n] of need) take(id, n);
  if (r.fuel) { for (const f of [I.COAL, B.LOG, B.BIRCH_LOG, B.PLANKS, I.STICK]) if (countOf(f) > 0) { take(f, 1); break; } }
  give(r.out, r.n, true); G.stats.crafted++; Audio.craft();
  if (r.out === B.TORCH) G.qc.torches = 1; if (r.out === I.IRON) G.qc.iron = (G.qc.iron || 0) + 1; if (r.out === B.BEACON) G.qc.beaconCrafted = 1;
  if (r.out === B.BEACON) { toast('BEACON CRAFTED!', 'big'); addScore(1000); }
  if (MP && MP.active) MP.localCraft(r.out);
  questCheck(); return true;
}
function openCraft(station) {
  if (!G || !G.playing) return; craftStation = station || 'hand'; pickSlot = -1;
  input.mine = input.place = false; keys.clear(); if (document.exitPointerLock && locked) document.exitPointerLock();
  show('craft'); renderCraft();
}
function closeCraft() { show(null); requestLock(); renderHotbar(); }
function renderCraft() {
  const grid = $('invGrid'); grid.innerHTML = '';
  const order = [...Array(27).keys()].map(i => i + 9).concat([...Array(9).keys()]);
  order.forEach((i, k) => { const s = G.inv[i]; const d = document.createElement('div'); d.className = 'slot' + (i === pickSlot ? ' pick' : '') + (k >= 27 ? ' hb' : ''); d.dataset.i = i; if (s) d.innerHTML = `<img src="${iconURL(atlas, s.id)}" alt="">` + (s.n > 1 ? `<b>${s.n}</b>` : ''); if (i === G.sel) d.style.boxShadow = 'inset 0 0 0 2px #fff'; d.title = s ? nameOf(s.id) : ''; grid.appendChild(d); });
  const near = { hand: true, table: stationNear('table'), furnace: stationNear('furnace') };
  $('craftHint').textContent = G.mode === 'creative' ? 'Tap a block on the right to add 64 of it. Tap two slots to swap them.' : `Tap two slots to swap them. Hotbar is the bottom row. ${near.table ? 'Crafting Table nearby ✓' : 'No Crafting Table nearby'} · ${near.furnace ? 'Furnace nearby ✓' : 'No Furnace nearby'}`;
  const list = $('rList'); list.innerHTML = '';
  if (G.mode === 'creative') {
    $('rTitle').textContent = 'ALL BLOCKS';
    const ids = []; for (let i = 1; i < NB; i++) if (BLOCKS[i] && i !== B.WATER && i !== B.BEDROCK) ids.push(i); ids.push(...Object.values(I));
    const box = document.createElement('div'); box.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(44px,1fr));gap:3px';
    for (const id of ids) { const d = document.createElement('div'); d.className = 'slot'; d.style.cursor = 'pointer'; d.style.width = d.style.height = '46px'; d.innerHTML = `<img src="${iconURL(atlas, id)}" alt="">`; d.title = nameOf(id); d.onclick = () => { G.inv[G.sel] = { id, n: stackOf(id) }; Audio.click(); renderCraft(); renderHotbar(); }; box.appendChild(d); }
    list.appendChild(box); return;
  }
  $('rTitle').textContent = 'CRAFTING';
  const nextOut = (() => { const k = QUEST[G.quest] && QUEST[G.quest].k; return { logs: [], table: [B.PLANKS, B.TABLE], woodpick: [I.WOOD_PICK, I.STICK], cobble: [], furnace: [I.STONE_PICK, B.FURNACE], torches: [B.TORCH, I.STICK], iron: [I.IRON], ironpick: [I.IRON_PICK], diamonds: [], beaconparts: [B.GLASS, I.GOLD], beacon: [B.BEACON] }[k] || []; })();
  const sorted = RECIPES.map((r, i) => ({ r, i, ok: canCraft(r) && near[r.at] })).sort((a, b) => (b.ok - a.ok) || (nextOut.includes(b.r.out) - nextOut.includes(a.r.out)) || a.i - b.i);
  for (const { r, ok } of sorted) {
    const d = document.createElement('div'); d.className = 'rec' + (ok ? ' ok' : '') + (nextOut.includes(r.out) ? ' star' : '') + (!near[r.at] ? ' far' : '');
    let need = r.need; if (r.alt && !need.every(([id, n]) => countOf(id) >= n) && r.alt.every(([id, n]) => countOf(id) >= n)) need = r.alt;
    const needTxt = need.map(([id, n]) => { const have = countOf(id); return have >= n ? `${n} ${nameOf(id)}` : `<i>${n} ${nameOf(id)} (${have})</i>`; }).join(' + ') + (r.fuel ? (fuelCount() > 0 ? ' + fuel' : ' + <i>fuel (coal/wood)</i>') : '');
    const st = r.at === 'hand' ? '' : `<span class="station ${near[r.at] ? 'ok' : ''}">${r.at === 'table' ? 'TABLE' : 'FURNACE'}</span>`;
    d.innerHTML = `<div class="ic"><img src="${iconURL(atlas, r.out)}" alt="">${r.n > 1 ? `<b>${r.n}</b>` : ''}</div><div class="nm">${nameOf(r.out)} ${st}<small>${needTxt}</small></div>`;
    const b = document.createElement('button'); b.className = 'btn' + (ok ? ' green' : ''); b.textContent = 'CRAFT'; b.disabled = !ok; b.dataset.out = r.out;
    b.onclick = () => { if (doCraft(r)) renderCraft(); };
    d.appendChild(b); list.appendChild(d);
  }
}
$('invGrid').addEventListener('click', e => {
  const s = e.target.closest('.slot'); if (!s) return; const i = +s.dataset.i; Audio.click();
  if (pickSlot < 0) { if (G.inv[i]) pickSlot = i; else if (i < 9) G.sel = i; }
  else { if (pickSlot !== i) { const a = G.inv[pickSlot], b = G.inv[i]; if (a && b && a.id === b.id && b.n < stackOf(b.id)) { const m = Math.min(stackOf(b.id) - b.n, a.n); b.n += m; a.n -= m; if (!a.n) G.inv[pickSlot] = null; } else { G.inv[pickSlot] = b; G.inv[i] = a; } } pickSlot = -1; }
  renderCraft(); renderHotbar();
});
$('bCraftClose').onclick = closeCraft;

/* ---------------------------------- screens ---------------------------------- */
function show(id) { for (const s of document.querySelectorAll('.scr')) s.classList.toggle('on', s.id === id); }
function pause() { if (!G || !G.playing || G.won && $('win').classList.contains('on')) return; G.paused = true; show('pause'); input.mine = input.place = false; if (document.exitPointerLock && locked) document.exitPointerLock(); MS.screen && MS.screen('pause'); }
function resume() { G.paused = false; show(null); requestLock(); MS.screen && MS.screen('play'); }
function closeHelp() { show(G && G.playing ? (G.paused ? 'pause' : null) : 'title'); }
MS.bindPause && MS.bindPause({ pause() { if (G && G.playing && !G.paused) pause(); }, resume() {} });
$('bResume').onclick = resume;
$('bPHelp').onclick = () => show('help'); $('bHelp').onclick = () => show('help'); $('bHelpClose').onclick = closeHelp;
$('sens').oninput = e => { sens = +e.target.value; localStorage.setItem('jbw.sens', sens); };
function syncSnd() { for (const id of ['bSnd', 'bPSnd']) $(id).textContent = 'SOUND: ' + (Audio.muted ? 'OFF' : 'ON'); for (const id of ['bMus', 'bPMus']) $(id).textContent = 'MUSIC: ' + (Audio.music ? 'ON' : 'OFF'); }
for (const id of ['bSnd', 'bPSnd']) $(id).onclick = () => { Audio.init(); Audio.setMuted(!Audio.muted); syncSnd(); };
for (const id of ['bMus', 'bPMus']) $(id).onclick = () => { Audio.init(); Audio.setMusic(!Audio.music); syncSnd(); };
syncSnd();
document.querySelectorAll('#diffChip button').forEach(b => { b.classList.toggle('on', +b.dataset.d === diff); b.onclick = () => { diff = +b.dataset.d; localStorage.setItem('jbw.diff', diff); document.querySelectorAll('#diffChip button').forEach(x => x.classList.toggle('on', x === b)); Audio.init(); Audio.click(); }; });
$('bQuest').onclick = () => startGame('quest', { diff });
$('bCreative').onclick = () => { const s = loadSave('creative'); startGame('creative', s ? { save: s } : {}); };
$('bCont').onclick = () => { const s = loadSave('quest'); if (s) startGame('quest', { save: s }); };
$('bSaveQuit').onclick = () => { saveGame(); toTitle(); };
$('bRespawn').onclick = respawn;
function guestSleepFx(day) { Audio.sleep(); $('fade').style.opacity = 1; setTimeout(() => { $('fade').style.opacity = 0; toast(`DAY ${day}`, 'big'); }, 1600); }
$('bKeep').onclick = () => { show(null); G.paused = false; requestLock(); };
$('bAgain').onclick = () => { localStorage.removeItem('jbw.save.quest'); startGame('quest', { diff: G.diff }); };
$('bWinTitle').onclick = () => { saveGame(); toTitle(); };
function toTitle() { if (MP && MP.active) MP.leaveSession(); if (G) G.playing = false; document.body.classList.remove('playing'); if (document.exitPointerLock && locked) document.exitPointerLock(); show('title'); refreshTitle(); Audio.setSong('title'); MS.screen && MS.screen('title'); }
function refreshTitle() { $('bCont').classList.toggle('hide', !loadSave('quest')); const best = +(localStorage.getItem('jbw.best') || 0); $('best').textContent = best ? `BEST SCORE ${best.toLocaleString()}` : ''; }
refreshTitle(); MS.screen && MS.screen('title');

/* ----------------------------------- save ----------------------------------- */
function saveGame() {
  if (!G || !world) return;
  if (MP && MP.active) return; // online two-player sessions never overwrite the solo save
  try {
    const s = { v: 1, seed: G.seed, mode: G.mode, diff: G.diff, edits: [...world.edits], time: G.time, day: G.day, score: G.score, elapsed: G.elapsed, deaths: G.deaths, quest: G.quest, qc: G.qc, inv: G.inv, sel: G.sel, stats: G.stats, bed: G.bed, won: G.won, beacon: G.beacon, nights: G.nightsSurvived,
      p: [player.pos.x, player.pos.y, player.pos.z, player.yaw, player.pitch], hp: player.hp, food: player.food };
    localStorage.setItem('jbw.save.' + G.mode, JSON.stringify(s));
  } catch (e) { console.warn('save failed', e); }
}
function loadSave(mode) { try { const s = JSON.parse(localStorage.getItem('jbw.save.' + mode) || 'null'); return s && s.v === 1 ? s : null; } catch (e) { return null; } }
addEventListener('pagehide', () => { if (G && G.playing) saveGame(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && G && G.playing) { saveGame(); if (!G.paused) pause(); } });

/* ---------------------------------- damage ---------------------------------- */
function hurtPlayer(n, why, from) {
  if (G.mode === 'creative' || player.hurtT > 0 || G.won && G.paused) return;
  n *= [0.5, 1, 1.5][G.diff]; player.hp -= n; player.hurtT = 0.5; Audio.hurt(); $('vig').style.opacity = 1; setTimeout(() => $('vig').style.opacity = 0, 220);
  if (from) { const dx = player.pos.x - from.x, dz = player.pos.z - from.z, L = Math.hypot(dx, dz) || 1; player.vel.x += dx / L * 7; player.vel.z += dz / L * 7; player.vel.y = Math.max(player.vel.y, 5); }
  shake = 0.35; MS.event && MS.event('hit');
  if (player.hp <= 0) die(why);
}
function die(why) {
  player.hp = 0; G.deaths++; Audio.death(); G.paused = true; $('deadWhy').textContent = why || ''; show('dead'); if (document.exitPointerLock && locked) document.exitPointerLock();
  addScore(-250); MS.event && MS.event('lose');
}
function respawn() {
  const bedOk = G.bed && world.get(Math.floor(G.bed[0]), Math.floor(G.bed[1] - 1), Math.floor(G.bed[2])) === B.BED; if (G.bed && !bedOk) { G.bed = null; tip('Your bed is gone, so you woke up at the start.', 4); }
  let p = bedOk ? G.bed : [G.spawn.x, G.spawn.y, G.spawn.z];
  if (MP && MP.active && MP.mode === 'race') p = MP.fairRespawn(p); // Diamond Race: respawn away from the other player
  player.pos.set(p[0], p[1] + 0.01, p[2]); player.vel.set(0, 0, 0); player.hp = 20; player.food = Math.max(player.food, 14); player.air = 10; player.fallY = null;
  for (const m of [...G.mobs]) if (m.T.hostile && m.pos.distanceTo(player.pos) < 20) removeMob(m);
  G.paused = false; show(null); requestLock();
}
let shake = 0;
function explode(x, y, z, r = 3.2) {
  Audio.boom(player.pos.distanceTo(new THREE.Vector3(x, y, z)));
  parts.burst(x, y + 0.5, z, [1, 0.9, 0.5], 40, 9, 0.22, 0.9, 6, true); parts.burst(x, y + 0.5, z, [0.35, 0.35, 0.35], 30, 6, 0.3, 1.4, -1);
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), R = Math.ceil(r); let broken = 0;
  for (let dy = -R; dy <= R; dy++) for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
    const d2 = dx * dx + dy * dy + dz * dz; if (d2 > r * r * (0.7 + Math.random() * 0.35)) continue; const bx = xi + dx, by = yi + dy, bz = zi + dz; const v = world.get(bx, by, bz);
    if (!v || v === B.BEDROCK || v === B.WATER || v === B.BEACON) continue;
    world.vox[idx(bx, by, bz)] = 0; world.edits.set(idx(bx, by, bz), 0); broken++; if (world.onEdit) world.onEdit(idx(bx, by, bz), 0);
    if (Math.random() < 0.3 && G.mode === 'quest' && BLOCKS[v].drop && !BLOCKS[v].pick) drops.spawn(BLOCKS[v].drop, 1, bx + 0.5, by + 0.5, bz + 0.5);
  }
  if (broken) { world.relight(xi - 18, xi + 18, zi - 18, zi + 18); for (let cx = Math.floor((xi - 18) / CS); cx <= Math.floor((xi + 18) / CS); cx++) for (let cz = Math.floor((zi - 18) / CS); cz <= Math.floor((zi + 18) / CS); cz++) if (cx >= 0 && cz >= 0 && cx < NCX && cz < NCZ) world.dirty.add(cx + cz * NCX); }
  const pd = Math.hypot(player.pos.x - x, player.pos.y + 0.9 - y, player.pos.z - z); if (pd < 6) { player.hurtT = 0; hurtPlayer(Math.round((6 - pd) * 3.2), 'Blasted by a Boomshroom.', { x, z }); }
  if (MP && MP.twoPlayers()) { const gp = MP.guestPos(); if (gp) { const gd = Math.hypot(gp.x - x, gp.y + 0.9 - y, gp.z - z); if (gd < 6) MP.hurtGuest(Math.round((6 - gd) * 3.2), 'Blasted by a Boomshroom.'); } }
  for (const m of G.mobs) { const md = m.pos.distanceTo(new THREE.Vector3(x, y, z)); if (md < 5) hurtMob(m, Math.round((5 - md) * 3), { x, z }, false); }
  shake = Math.max(shake, 1);
}
function hurtMob(m, dmg, from, byPlayer = true) {
  if (m.dead) return; m.hp -= dmg; m.hurt = 0.35; Audio.mobHurt(m.type);
  if (from) { const dx = m.pos.x - from.x, dz = m.pos.z - from.z, L = Math.hypot(dx, dz) || 1; m.vel.x = dx / L * 6; m.vel.z = dz / L * 6; m.vel.y = 5; }
  if (!m.T.hostile) m.flee = 4;
  if (m.hp <= 0) {
    m.dead = true; m.deathT = 0;
    parts.burst(m.pos.x, m.pos.y + m.h / 2, m.pos.z, m.type === 'boom' ? [0.85, 0.2, 0.25] : m.type === 'grumbler' ? [0.45, 0.65, 0.35] : [0.9, 0.9, 0.9], 18, 3, 0.12, 1);
    if (byPlayer) {
      if (m.T.hostile) { G.stats.mobs++; addScore(m.T.score, m.T.name.toUpperCase()); if (Math.random() < 0.5) drops.spawn(m.type === 'boom' ? I.COAL : I.IRON, 1, m.pos.x, m.pos.y + 0.5, m.pos.z); if (m.type === 'grumbler' && Math.random() < 0.15) drops.spawn(I.APPLE, 1, m.pos.x, m.pos.y + 0.5, m.pos.z); }
      if (m.T.drops && G.mode === 'quest') for (const [id, a, b] of m.T.drops) drops.spawn(id, a + (Math.random() * (b - a + 1) | 0), m.pos.x, m.pos.y + 0.5, m.pos.z);
    }
  }
}

/* ------------------------------------ win ------------------------------------ */
function win() {
  G.won = true; G.qc.lit = 1; questCheck(); Audio.fanfare(); MS.event && MS.event('win');
  if (MP && MP.active && MP.role === 'host') { if (MP.mode === 'coop') MP.coopWin(); else MP.raceBeacon('h'); return; }
  const tBonus = Math.max(0, Math.round(20000 - G.elapsed * 8));
  const mult = [0.8, 1, 1.4][G.diff];
  const base = 10000, dia = G.stats.diamonds * 500;
  const total = Math.round((G.score + base + dia + tBonus) * mult);
  const rows = [['Quest + ores + monsters', G.score], ['Beacon lit', base], [`Diamonds x${G.stats.diamonds}`, dia], [`Time bonus (${fmtTime(G.elapsed)})`, tBonus], [`Difficulty x${mult}`, ''], ['Days', G.day], ['Blocks mined', G.stats.mined], ['Monsters defeated', G.stats.mobs], ['Bonks', G.deaths]];
  G.finalScore = total; G.score = total;
  const best = +(localStorage.getItem('jbw.best') || 0); if (total > best) localStorage.setItem('jbw.best', total);
  $('winStats').innerHTML = rows.map(([a, b]) => `<div><span>${a}</span><span>${typeof b === 'number' ? b.toLocaleString() : b}</span></div>`).join('') + `<div style="font-size:1.3em;color:#a06a00"><span>SCORE</span><span>${total.toLocaleString()}${total > best ? ' ★ BEST' : ''}</span></div>`;
  $('medal').textContent = total >= 40000 ? '🥇' : total >= 28000 ? '🥈' : '🥉';
  fireworks = 7;
  setTimeout(() => { G.paused = true; show('win'); if (document.exitPointerLock && locked) document.exitPointerLock(); localStorage.removeItem('jbw.save.quest'); }, 3800);
}
let fireworks = 0;
function fmtTime(s) { s = Math.round(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }

/* ------------------------------------ update ------------------------------------ */
const tmpV = new THREE.Vector3();
function update(dt) {
  G.elapsed += dt;
  const pad = pollPad();
  // look
  const k = 0.0022 * sens; player.yaw -= input.lookX * k; player.pitch -= input.lookY * k; input.lookX = input.lookY = 0;
  if (pad) { player.yaw -= pad.lx * dt * 2.8 * sens; player.pitch -= pad.ly * dt * 2.2 * sens; }
  player.pitch = clamp(player.pitch, -1.55, 1.55);
  // move intent
  let mx = input.mx, mz = input.mz;
  if (keys.has('KeyW') || keys.has('ArrowUp')) mz -= 1; if (keys.has('KeyS') || keys.has('ArrowDown')) mz += 1; if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1; if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
  if (pad) { mx += pad.mx; mz += pad.mz; }
  const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
  const jump = keys.has('Space') || input.jump || (pad && pad.jump);
  const sneak = keys.has('ShiftLeft') || keys.has('ShiftRight') || input.sneak || (pad && pad.sneak);
  const sprint = (player.sprint || keys.has('ControlLeft')) && mz < 0 && (player.food > 6 || G.mode === 'creative');
  const water = inWater(world, player), headW = headInWater(world, player);
  let speed = player.fly ? (sprint ? 16 : 10) : sneak ? 1.6 : sprint ? 6.2 : 4.4; if (water && !player.fly) speed *= 0.55;
  const sy = Math.sin(player.yaw), cy = Math.cos(player.yaw);
  const wx = (mx * cy + mz * sy) * speed, wz = (-mx * sy + mz * cy) * speed;
  const acc = player.onGround || player.fly ? 14 : water ? 6 : 4.5; const a = Math.min(1, acc * dt);
  player.vel.x += (wx - player.vel.x) * a; player.vel.z += (wz - player.vel.z) * a;
  if (player.fly) { player.vel.y += (((jump ? 1 : 0) - (sneak ? 1 : 0)) * 9 - player.vel.y) * Math.min(1, 10 * dt); }
  else if (water) { player.vel.y -= 9 * dt; player.vel.y *= Math.pow(0.15, dt); if (jump) player.vel.y = Math.min(player.vel.y + 22 * dt, 3.2); }
  else { player.vel.y -= 28 * dt; if (player.vel.y < -42) player.vel.y = -42; if (jump && player.onGround) { player.vel.y = 8.6; player.onGround = false; } }
  // touch auto-jump: walking into a 1-block step
  const autoJump = IS_TOUCH && !player.fly && player.onGround && ml > 0.2;
  const preX = player.pos.x, preZ = player.pos.z, wasGround = player.onGround;
  // sneak edge guard
  moveBody(world, player, dt);
  if (sneak && wasGround && !player.fly && !player.onGround && player.vel.y <= 0) { // don't walk off edges while sneaking
    player.pos.x = preX; player.pos.z = preZ; player.pos.y = Math.floor(player.pos.y + 0.5); player.onGround = true; player.vel.y = 0;
  }
  if (autoJump && player.hitWall) { const fx = Math.floor(player.pos.x + Math.sign(wx) * 0.6), fz = Math.floor(player.pos.z + Math.sign(wz) * 0.6), fy = Math.floor(player.pos.y); if ((SOLID[world.get(fx, fy, Math.floor(player.pos.z))] || SOLID[world.get(Math.floor(player.pos.x), fy, fz)]) && !SOLID[world.get(Math.floor(player.pos.x), fy + 2, Math.floor(player.pos.z))]) player.vel.y = 8.2; }
  if (player.fly && player.onGround && !jump) { player.fly = false; $('tDown').classList.add('hide'); }
  // world bounds
  player.pos.x = clamp(player.pos.x, -20, SX + 20); player.pos.z = clamp(player.pos.z, -20, SZ + 20);
  if (player.pos.y < -10) { player.pos.set(G.spawn.x, G.spawn.y + 1, G.spawn.z); player.vel.set(0, 0, 0); hurtPlayer(4, 'Fell out of the world.'); }
  // fall damage
  if (!player.onGround && !water && !player.fly) { if (player.fallY === null || player.pos.y > player.fallY) player.fallY = player.pos.y; }
  else { if (player.fallY !== null && player.onGround && !water) { const f = player.fallY - player.pos.y; if (f > 3.6) hurtPlayer(Math.floor(f - 3), 'Fell from too high.'); } player.fallY = null; }
  if (water && !player._wasWater && player.vel.y < -4) Audio.splash(); player._wasWater = water;
  // footsteps
  const hs = Math.hypot(player.vel.x, player.vel.z);
  if (player.onGround && hs > 1) { player.stepT -= dt * hs; player.bob += dt * hs * 2.1; if (player.stepT <= 0) { player.stepT = 2.2; const under = world.get(Math.floor(player.pos.x), Math.floor(player.pos.y - 0.1), Math.floor(player.pos.z)); if (under) Audio.step(blockSound(under)); } }
  // survival stats
  if (G.mode === 'quest') {
    player.hurtT -= dt;
    const drain = [0.022, 0.035, 0.05][G.diff] * (sprint ? 2.2 : 1) * (hs > 0.5 ? 1.25 : 1);
    if (player.sat > 0) player.sat = Math.max(0, player.sat - drain * dt); else player.food = Math.max(0, player.food - drain * dt);
    player.regenT += dt; if (player.food >= 16 && player.hp < 20 && player.regenT > 2.2) { player.hp = Math.min(20, player.hp + 1); player.regenT = 0; player.sat = Math.max(0, player.sat - 0.4); }
    if (player.food <= 0) { player.starveT += dt; if (player.starveT > 4) { player.starveT = 0; if (player.hp > [10, 2, 0][G.diff]) { player.hurtT = 0; hurtPlayer(1, 'Too hungry. Eat something!'); } } }
    if (headW) { player.airT += dt; if (player.airT > 1.2) { player.airT = 0; player.air -= 1; if (player.air < 0) { player.air = 0; player.hurtT = 0; hurtPlayer(2, 'Ran out of air.'); } } } else { player.air = Math.min(10, player.air + dt * 4); player.airT = 0; }
    if (player.food < 6 && !G._hungerTip) { G._hungerTip = 1; tip('Getting hungry! Eat apples or cooked meat ' + (IS_TOUCH ? '(select it and tap PLACE).' : '(select it and PLACE/right-click).'), 5); }
  }
  // targeting
  eye.set(player.pos.x, player.pos.y + 1.62, player.pos.z); lookDir(dir);
  const reach = G.mode === 'creative' ? 7 : 5;
  target = world.raycast(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, reach);
  const mobHit = rayMob(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, target ? Math.min(3.6, target.t + 0.1) : 3.6);
  if (target && !mobHit) { selBox.visible = true; const d = BLOCKS[target.id]; selBox.position.set(target.x + 0.5, target.y + (d.shape === 'bed' ? 9 / 32 : 0.5), target.z + 0.5); selBox.scale.set(1, d.shape === 'bed' ? 9 / 16 : 1, 1); } else selBox.visible = false;
  // attack / mine
  attackCd -= dt; mineRepeat -= dt;
  const mineHeld = input.mine || (pad && pad.mine) || (lookId !== null && touches.get(lookId) && touches.get(lookId).held);
  if (lookId !== null) { const t = touches.get(lookId); if (t && !t.held && t.moved < 14 && performance.now() - t.t > 330) { t.held = true; } }
  if ((input.minePressed || input.tapAttack && mobHit) && mobHit && attackCd <= 0) {
    const t = heldTool(); const dmg = t ? t.dmg : 1; const crit = !player.onGround && player.vel.y < 0; if (MP && MP.isGuest) MP.localMobHit(mobHit, dmg * (crit ? 1.5 : 1)); else hurtMob(mobHit, dmg * (crit ? 1.5 : 1), player.pos); Audio.hit(); Audio.swing(); player.swing = 1; attackCd = 0.38;
    if (crit) parts.burst(mobHit.pos.x, mobHit.pos.y + mobHit.h * 0.7, mobHit.pos.z, [1, 1, 0.6], 8, 3, 0.06, 0.5, 2, true);
    input.placePressed = false;
  } else if (mineHeld && mobHit && attackCd <= 0) { if (MP && MP.isGuest) MP.localMobHit(mobHit, (heldTool() ? heldTool().dmg : 1)); else hurtMob(mobHit, (heldTool() ? heldTool().dmg : 1), player.pos); Audio.hit(); player.swing = 1; attackCd = 0.45; }
  else if (mineHeld && target && !mobHit) {
    const key = target.x + ',' + target.y + ',' + target.z;
    if (mineState.key !== key) { mineState = { key, prog: 0, sndT: 0 }; }
    const bt = breakTime(target.id); mineState.prog += dt / bt; mineState.sndT -= dt; player.swing = Math.max(player.swing, 0.6);
    if (mineState.sndT <= 0) { mineState.sndT = 0.22; Audio.dig(blockSound(target.id)); const av = atlas.avg[faceTile(target.id, 4)] || [1, 1, 1]; parts.burst(target.x + 0.5 + target.nx * 0.5, target.y + 0.5 + target.ny * 0.5, target.z + 0.5 + target.nz * 0.5, av, 3, 2, 0.07, 0.5); }
    if (mineState.prog >= 1) { breakBlock(target.x, target.y, target.z); mineState = { key: '', prog: 0, sndT: 0 }; }
    crack.visible = mineState.prog > 0.02; if (crack.visible) { crack.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5); setCrackStage(Math.min(9, Math.floor(mineState.prog * 10))); }
  } else { mineState.prog = Math.max(0, mineState.prog - dt * 2); if (!mineHeld) mineState.key = ''; crack.visible = false; }
  if (input.minePressed && !mobHit && !target) { player.swing = 1; Audio.swing(); }
  input.minePressed = false; input.tapAttack = false;
  // place / use
  placeRepeat -= dt;
  const placeHeld = input.place || (pad && pad.place);
  if (input.placePressed || (placeHeld && placeRepeat <= 0)) { if (useOrPlace() || input.placePressed) placeRepeat = 0.26; }
  input.placePressed = false;
  // time of day
  const rate = (G.time < 0.5 ? 0.5 / DAY_LEN : 0.5 / NIGHT_LEN) * (G.mode === 'creative' ? 0.5 : 1);
  const wasNight = isNight(); if (!(MP && MP.isGuest)) G.time += dt * rate; // online guest: time comes from the host
  if (G.time >= 1) { G.time -= 1; G.day++; G.nightsSurvived++; toast(`DAY ${G.day}`, 'big'); if (G.mode === 'quest') addScore(150, 'SURVIVED THE NIGHT'); }
  if (!wasNight && isNight() && G.mode === 'quest') { toast('NIGHT FALLS…'); tip('Monsters come out at night. Build a shelter, light torches, or sleep in a Bed!', 5); }
  // mobs
  if (MP && MP.isGuest) { /* host-owned mobs, moved by snapshots */ } else { updateMobs(dt); trySpawnHostile(dt); }
  if (G.mode === 'quest' || true) { G._animT = (G._animT || 0) - dt; if (G._animT <= 0) { G._animT = 20; const animals = G.mobs.filter(m => !m.T.hostile).length; if (animals < 28 && !isNight()) spawnAnimals(3); } }
  // drops
  updateDrops(dt);
  // diamond sense
  senseT -= dt; if (senseT <= 0) { senseT = 0.6; updateSense(); }
  // music mood
  const under = world.skyAt(eye.x, eye.y, eye.z) < 5 && player.pos.y < SEA;
  Audio.setSong(G.won ? 'title' : under ? 'cave' : isNight() ? 'night' : 'day');
  if (fireworks > 0) { fireworks -= dt; if (Math.random() < dt * 5 && G.beacon) { const c = [[1, 0.3, 0.5], [0.4, 1, 1], [1, 0.85, 0.3], [0.6, 1, 0.4]][Math.random() * 4 | 0]; parts.burst(G.beacon[0] + 0.5 + (Math.random() - 0.5) * 10, G.beacon[1] + 14 + Math.random() * 10, G.beacon[2] + 0.5 + (Math.random() - 0.5) * 10, c, 30, 12, 0.18, 1.4, 3, true); Audio.boom(25); } }
  G.lastSave += dt; if (G.lastSave > 25) { G.lastSave = 0; saveGame(); }
  if (MP && MP.active) MP.tick(dt);
  if (tipT > 0) { tipT -= dt; if (tipT <= 0) $('tip').style.opacity = 0; }
}
let senseT = 0;
function updateSense() {
  const s = held(); const el = $('sense');
  if (!s || s.id !== I.IRON_PICK || G.mode !== 'quest') { el.style.opacity = 0; return; }
  const px = Math.floor(player.pos.x), py = Math.floor(player.pos.y + 1), pz = Math.floor(player.pos.z); let best = 99;
  for (let y = py - 7; y <= py + 7; y++) for (let z = pz - 7; z <= pz + 7; z++) for (let x = px - 7; x <= px + 7; x++) if (world.get(x, y, z) === B.DIAMOND_ORE) { const d = Math.hypot(x - px, y - py, z - pz); if (d < best) best = d; }
  if (best < 8) { const near = 1 - best / 8; el.style.opacity = 0.35 + near * 0.65; Audio.ping(near); senseT = 1.6 - near * 1.2; } else el.style.opacity = 0;
}
function updateMobs(dt) {
  const night = isNight();
  for (const m of [...G.mobs]) {
    m.age += dt;
    if (m.dead) { m.deathT += dt; m.m.root.rotation.z = Math.min(Math.PI / 2, m.deathT * 6); m.m.mat.color.setRGB(1, 0.4, 0.4); if (m.deathT > 0.7) removeMob(m); continue; }
    let tgt = player, tgtGuest = false;
    if (MP && MP.twoPlayers() && m.T.hostile) { const gp = MP.guestPos(); if (gp && (player.hp <= 0 || Math.hypot(gp.x - m.pos.x, gp.z - m.pos.z) < Math.hypot(player.pos.x - m.pos.x, player.pos.z - m.pos.z))) { tgt = { pos: gp, hp: 20 }; tgtGuest = true; } }
    const dx = tgt.pos.x - m.pos.x, dz = tgt.pos.z - m.pos.z, dy = tgt.pos.y - m.pos.y, dist = Math.hypot(dx, dz);
    const dLocal = Math.hypot(player.pos.x - m.pos.x, player.pos.z - m.pos.z);
    if (dist > 80 && dLocal > 80) { removeMob(m); continue; }
    const water = inWater(world, m);
    let wantX = 0, wantZ = 0, spd = m.T.speed;
    m.think -= dt; m.atkCd -= dt; m.hurt -= dt; m.flee -= dt;
    if (m.T.hostile) {
      const sun = !night && world.skyAt(m.pos.x, m.pos.y + m.h - 0.1, m.pos.z) >= 14;
      if (sun) { m.burn += dt; if (Math.random() < dt * 12) parts.burst(m.pos.x, m.pos.y + m.h * 0.8, m.pos.z, [1, 0.55, 0.15], 2, 1.5, 0.08, 0.5, -2, true); if (m.burn > 0.6) { m.burn = 0; hurtMob(m, 2, null, false); } }
      const chase = G.mode === 'quest' && dist < (m.type === 'boom' ? 16 : 22) && Math.abs(dy) < 10 && tgt.hp > 0;
      if (chase) { wantX = dx / (dist || 1); wantZ = dz / (dist || 1); m.yaw = Math.atan2(dx, dz); }
      else { if (m.think <= 0) { m.think = 2 + Math.random() * 4; m.moving = Math.random() < 0.5; m.dir = Math.random() * Math.PI * 2; } if (m.moving) { wantX = Math.sin(m.dir); wantZ = Math.cos(m.dir); m.yaw = m.dir; spd *= 0.4; } }
      if (m.type === 'grumbler') {
        if (Math.random() < dt * 0.15 && dist < 24) Audio.groan(0.12 * (1 - dist / 24));
        if (dist < 1.25 && Math.abs(dy) < 1.6 && m.atkCd <= 0) { m.atkCd = 1.0; if (tgtGuest) MP.hurtGuest(3, 'Caught by a Grumbler.'); else hurtPlayer(3, 'Caught by a Grumbler.', m.pos); m.swing = 1; }
        spd *= [0.8, 1, 1.15][G.diff];
      } else if (m.type === 'boom') {
        if (dist < 2.6 && Math.abs(dy) < 2.5 && chase) { if (m.fuse === 0) Audio.hiss(); m.fuse += dt; wantX *= 0.2; wantZ *= 0.2; }
        else if (m.fuse > 0) { m.fuse = Math.max(0, m.fuse - dt * 1.5); }
        const fl = m.fuse > 0 && Math.floor(m.fuse * 8) % 2 === 0; m.m.root.scale.setScalar(1 + m.fuse * 0.18);
        if (m.fuse >= 1.5) { explode(m.pos.x, m.pos.y + 0.5, m.pos.z, 3); m.dead = true; m.deathT = 1; removeMob(m); continue; }
        m._flash = fl;
      }
    } else {
      if (m.flee > 0) { wantX = -dx / (dist || 1); wantZ = -dz / (dist || 1); spd *= 2.4; m.yaw = Math.atan2(wantX, wantZ); }
      else { if (m.think <= 0) { m.think = 2 + Math.random() * 5; m.moving = Math.random() < 0.55; m.dir = Math.random() * Math.PI * 2; if (Math.random() < 0.25 && dist < 20) Audio.animal(m.type, 0.06 * (1 - dist / 20)); } if (m.moving) { wantX = Math.sin(m.dir); wantZ = Math.cos(m.dir); m.yaw = m.dir; } }
      // don't walk into deep water or off cliffs while wandering
      if ((wantX || wantZ) && m.flee <= 0) { const ax = Math.floor(m.pos.x + wantX * 0.9), az = Math.floor(m.pos.z + wantZ * 0.9), ay = Math.floor(m.pos.y); if (world.get(ax, ay - 1, az) === B.WATER || (!SOLID[world.get(ax, ay - 1, az)] && !SOLID[world.get(ax, ay - 2, az)])) { m.moving = false; wantX = wantZ = 0; } }
    }
    const a = Math.min(1, (m.onGround ? 10 : 2) * dt);
    m.vel.x += (wantX * spd - m.vel.x) * a; m.vel.z += (wantZ * spd - m.vel.z) * a;
    if (water) { m.vel.y = Math.min(m.vel.y + 20 * dt, 2.5); } else m.vel.y -= 28 * dt;
    // separation from player
    if (dist < m.w + 0.35 && Math.abs(dy) < 1.5) { m.vel.x -= dx / (dist || 1) * 2; m.vel.z -= dz / (dist || 1) * 2; }
    moveBody(world, m, dt);
    if (m.hitWall && m.onGround && (wantX || wantZ)) m.vel.y = 8.2;
    // animate
    const hsp = Math.hypot(m.vel.x, m.vel.z); m.walk += dt * hsp * 3.2; const sw = Math.sin(m.walk) * Math.min(1, hsp / 1.5) * 0.8;
    const P = m.m.parts; m.m.root.position.copy(m.pos);
    // smooth yaw
    let dyaw = m.yaw - m.m.root.rotation.y; while (dyaw > Math.PI) dyaw -= Math.PI * 2; while (dyaw < -Math.PI) dyaw += Math.PI * 2; m.m.root.rotation.y += dyaw * Math.min(1, dt * 8);
    if (m.type === 'grumbler') { P.armR.rotation.x = -1.4 + Math.sin(m.age * 2) * 0.05 - (m.swing > 0 ? m.swing * 0.8 : 0); P.armL.rotation.x = -1.4 + Math.cos(m.age * 2) * 0.05; P.legR.rotation.x = sw; P.legL.rotation.x = -sw; P.head.rotation.x = Math.sin(m.age * 1.3) * 0.1; m.swing = Math.max(0, (m.swing || 0) - dt * 3); }
    else if (m.type === 'boom') { P.legFR.rotation.x = sw; P.legBL.rotation.x = sw; P.legFL.rotation.x = -sw; P.legBR.rotation.x = -sw; P.cap.rotation.y = Math.sin(m.age * 3) * 0.08; }
    else if (m.type === 'chicken') { P.leg0.rotation.x = sw; P.leg1.rotation.x = -sw; const flap = !m.onGround ? Math.sin(m.age * 30) * 0.8 : 0; P.wingR.rotation.z = flap; P.wingL.rotation.z = -flap; P.head.rotation.x = Math.sin(m.age * 4) * 0.15; if (!m.onGround && m.vel.y < -1) m.vel.y = -1; }
    else { for (let i = 0; i < 4; i++) P['leg' + i].rotation.x = (i === 0 || i === 3) ? sw : -sw; P.head.rotation.x = Math.sin(m.age * 0.7) * 0.15; }
    // light + hurt flash
    const L = lightAt(m.pos.x, m.pos.y + m.h * 0.6, m.pos.z);
    if (m.hurt > 0) m.m.mat.color.setRGB(1, 0.35, 0.35); else if (m._flash) m.m.mat.color.setRGB(2, 2, 2); else m.m.mat.color.setRGB(L, L, L);
  }
}
function removeDrop(i) { const d = drops.list[i]; scene.remove(d.mesh); d.mesh.material.dispose(); drops.list.splice(i, 1); }
function updateDrops(dt) {
  for (let i = drops.list.length - 1; i >= 0; i--) {
    const d = drops.list[i]; d.age += dt;
    if (MP && MP.isGuest) { // online guest: the host owns drops; positions follow its snapshots (MP.tick)
      if (d.localOnly) { d.vel.y -= 20 * dt; moveBody(world, d, dt); }
      d.mesh.rotation.y += dt * 2; continue;
    }
    const pick = MP && MP.active ? MP.dropPicker(d, dt) : undefined; // undefined = solo
    const tp = pick === undefined ? player.pos : pick ? pick.pos : null;
    let dist = 1e9, dx = 0, dy = 0, dz = 0;
    if (tp) { dx = tp.x - d.pos.x; dy = tp.y + 0.8 - d.pos.y; dz = tp.z - d.pos.z; dist = Math.hypot(dx, dy, dz); }
    if (d.age > 0.4 && dist < 3) { d.vel.x += dx / dist * 30 * dt; d.vel.y += dy / dist * 30 * dt; d.vel.z += dz / dist * 30 * dt; }
    else { d.vel.y -= 20 * dt; d.vel.x *= Math.pow(0.1, dt); d.vel.z *= Math.pow(0.1, dt); }
    if (d.age > 0.4 && dist < 3) { d.pos.addScaledVector(d.vel, dt); } else moveBody(world, d, dt);
    d.mesh.rotation.y += dt * 2; d.mesh.position.y = d.pos.y; 
    const L = lightAt(d.pos.x, d.pos.y + 0.2, d.pos.z); d.mesh.material.color.setRGB(L, L, L);
    if (d.age > 0.4 && dist < 1.1) {
      if (pick && pick.k === 'g') { MP.remoteGotDrop(d); removeDrop(i); continue; } // online: the guest picked it up
      const got = give(d.id, d.n); if (got) { Audio.pickup(); if (MP && MP.active) MP.localGotDrop(d); removeDrop(i); if (d.id === I.APPLE && !G._appleTip) { G._appleTip = 1; tip(IS_TOUCH ? 'An apple! Select it and tap PLACE to eat.' : 'An apple! Select it and press PLACE (right-click) to eat.', 4); } } }
    else if (d.age > 300) { removeDrop(i); }
  }
}

/* ------------------------------------ render ------------------------------------ */
const C = (h) => new THREE.Color(h);
const SKY = { dayTop: C('#4f9cff'), dayHor: C('#bfe0ff'), setTop: C('#3a4f9a'), setHor: C('#ff9a5a'), nightTop: C('#02040e'), nightHor: C('#141a3a') };
const tc1 = new THREE.Color(), tc2 = new THREE.Color();
function updateSky() {
  const t = G.time, ang = t * Math.PI * 2; const s = Math.sin(ang); // >0 day
  const dayK = clamp((s + 0.12) / 0.3, 0, 1); dayLight = 0.27 + 0.73 * dayK;
  const sunset = clamp(1 - Math.abs(s) / 0.28, 0, 1) * (Math.cos(ang) > -2 ? 1 : 0);
  tc1.copy(SKY.nightTop).lerp(SKY.dayTop, dayK); tc2.copy(SKY.nightHor).lerp(SKY.dayHor, dayK); tc2.lerp(SKY.setHor, sunset * 0.75); tc1.lerp(SKY.setTop, sunset * 0.35);
  // underwater / cave fog
  const headW = headInWater(world, player);
  skyMat.uniforms.top.value.copy(tc1); skyMat.uniforms.hor.value.copy(tc2);
  const sd = new THREE.Vector3(Math.cos(ang), Math.sin(ang), 0.25).normalize(); skyMat.uniforms.sunDir.value.copy(sd); skyMat.uniforms.glow.value.setRGB(1, 0.55, 0.2).multiplyScalar(sunset * 0.8);
  U.uDay.value = dayLight; U.uSkyTint.value.setRGB(1, 1, 1).lerp(new THREE.Color(0.55, 0.65, 1.0), 1 - dayK).lerp(new THREE.Color(1.0, 0.8, 0.65), sunset * 0.5);
  U.uFogColor.value.copy(headW ? new THREE.Color(0.08, 0.2, 0.5) : tc2);
  U.uFogNear.value = headW ? 2 : 60; U.uFogFar.value = headW ? 18 : 118; scene.fog.color.copy(U.uFogColor.value); scene.fog.near = U.uFogNear.value; scene.fog.far = U.uFogFar.value;
  U.uFlick.value = 0.96 + Math.sin(performance.now() * 0.011) * 0.025 + Math.sin(performance.now() * 0.027) * 0.02;
  sky.position.copy(camera.position); stars.position.copy(camera.position); stars.material.opacity = clamp(1 - dayK * 1.6, 0, 1);
  sun.position.copy(camera.position).addScaledVector(sd, 300); sun.lookAt(camera.position); moon.position.copy(camera.position).addScaledVector(sd, -300); moon.lookAt(camera.position);
  clouds.position.x = camera.position.x - ((camera.position.x + G.elapsed * 0.8) % 200); clouds.position.z = camera.position.z - (camera.position.z % 200);
  clouds.material.color.setScalar(0.25 + 0.75 * dayK); clouds.material.opacity = 0.75;
  oceanMat.color.setRGB(0.16 * dayLight + 0.02, 0.38 * dayLight + 0.03, 0.78 * dayLight + 0.06); oceanFloor.material.color.copy(tc2).multiplyScalar(0.3);
  renderer.setClearColor(tc2);
  $('uw').style.display = headW ? 'block' : 'none';
}
function updateCamera(dt) {
  eye.set(player.pos.x, player.pos.y + 1.62, player.pos.z);
  let bobY = 0, bobX = 0; const hs = Math.hypot(player.vel.x, player.vel.z);
  if (G.cam === 'first' && player.onGround && hs > 0.5) { bobY = Math.abs(Math.sin(player.bob)) * 0.06; bobX = Math.cos(player.bob) * 0.03; }
  lookDir(dir);
  if (G.cam === 'first') { camera.position.set(eye.x + Math.cos(player.yaw) * bobX, eye.y + bobY, eye.z - Math.sin(player.yaw) * bobX); camera.lookAt(eye.x + dir.x * 10, eye.y + bobY + dir.y * 10, eye.z + dir.z * 10); }
  else {
    const back = G.cam === 'third' ? -1 : 1; let dist = 4;
    const hit = world.raycast(eye.x, eye.y, eye.z, dir.x * back, dir.y * back, dir.z * back, dist); if (hit) dist = Math.max(0.6, hit.t - 0.25);
    camera.position.set(eye.x + dir.x * back * dist, eye.y + dir.y * back * dist, eye.z + dir.z * back * dist); camera.lookAt(eye);
  }
  if (shake > 0) { camera.position.x += (Math.random() - 0.5) * shake * 0.3; camera.position.y += (Math.random() - 0.5) * shake * 0.3; shake = Math.max(0, shake - dt * 2.5); }
  // player model
  const vis = G.cam !== 'first'; pmodel.root.visible = vis;
  if (vis) {
    pmodel.root.position.copy(player.pos); pmodel.root.rotation.y = player.yaw + Math.PI; const P = pmodel.parts;
    const sw = Math.sin(player.bob * 1.5) * Math.min(1, hs / 4) * 0.9; P.legR.rotation.x = sw; P.legL.rotation.x = -sw; P.armR.rotation.x = -sw * 0.8 - player.swing * 1.4; P.armL.rotation.x = sw * 0.8; P.head.rotation.x = -player.pitch * 0.7;
    const L = lightAt(player.pos.x, player.pos.y + 1.2, player.pos.z); pmodel.mat.color.setRGB(player.hurtT > 0.3 ? 1 : L, player.hurtT > 0.3 ? 0.4 : L, player.hurtT > 0.3 ? 0.4 : L);
  }
  // first-person hand + held item
  handRoot.visible = G.cam === 'first';
  const s = held(); const hid = s ? s.id : 0;
  if (hid !== heldId) {
    heldId = hid; if (heldMesh) { handPivot.remove(heldMesh); heldMesh = null; }
    if (hid) { heldMesh = new THREE.Mesh(drops.geo(hid), heldMat); const blk = isBlock(hid) && (BLOCKS[hid].shape === 'cube' || BLOCKS[hid].shape === 'bed'); if (blk) { heldMesh.scale.setScalar(0.95); heldMesh.position.set(-0.05, 0.12, -0.1); heldMesh.rotation.set(0.2, 0.6, 0); } else { heldMesh.scale.setScalar(1.3); heldMesh.position.set(-0.02, 0.2, -0.12); heldMesh.rotation.set(0, Math.PI / 2 + 0.25, 0.6); } handPivot.add(heldMesh); }
    handArm.visible = true;
  }
  player.swing = Math.max(0, player.swing - dt * 4);
  const sw = Math.sin(player.swing * Math.PI);
  handPivot.position.set(0.5 + bobX * 2 - sw * 0.12, -0.5 - bobY * 1.5 - sw * 0.1, -0.75 - sw * 0.15);
  handPivot.rotation.set(-sw * 0.9, sw * 0.4, sw * 0.2);
  const L = lightAt(player.pos.x, player.pos.y + 1.5, player.pos.z); handArm.material.color.setRGB(L, L, L); heldMat.color.setRGB(L, L, L);
  camera.updateMatrixWorld();
}
function cullChunks() {
  const cx = camera.position.x, cz = camera.position.z, R = U.uFogFar.value + 24;
  for (let i = 0; i < world.meshes.length; i++) { const m = world.meshes[i]; const x = (i % NCX + 0.5) * CS, z = ((i / NCX | 0) + 0.5) * CS; const vis = Math.hypot(x - cx, z - cz) < R; if (m.o) m.o.visible = vis; if (m.w) m.w.visible = vis; }
}
function updateHUD() {
  renderBars();
  $('score').textContent = G.mode === 'quest' ? G.score.toLocaleString() : 'CREATIVE';
  const hour = Math.floor(((G.time * 24) + 6) % 24); $('clock').textContent = `DAY ${G.day} ${isNight() ? '☾' : '☀'} ${String(hour).padStart(2, '0')}:00`;
  $('gems').textContent = G.mode === 'quest' ? `◆ ${G.stats.diamonds}/5` : '';
  if (G.mode === 'quest' && G.quest < QUEST.length) { const q = QUEST[G.quest]; const t = q.n > 1 ? `${Math.min(q.n, qProgress(q.k))} / ${q.n}` : ''; if ($('qProg').textContent !== t) $('qProg').textContent = t; }
}

/* ------------------------------------- loop ------------------------------------- */
let last = performance.now(), fpsAcc = 0, fpsN = 0;
// online two-player: the pause menu / death screen only covers this device; the shared world keeps running
function mpMenuOnly() { return !!(MP && MP.active && ($('pause').classList.contains('on') || $('dead').classList.contains('on')) && !$('craft').classList.contains('on')); }
const stats = { fps: 0, frames: 0 };
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  fpsAcc += dt; fpsN++; if (fpsAcc > 1) { stats.fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  stats.frames++;
  if (G && world && world.meshes.length && (G.playing || G.won)) {
    if (G.playing && (!G.paused || mpMenuOnly())) { if (mpMenuOnly() && player.hp <= 0) { MP.tick(dt); updateMobs(dt); trySpawnHostile(dt); updateDrops(dt); } else update(dt); }
    world.flushDirty(4);
    U.uTime.value = now / 1000;
    updateSky(); updateCamera(dt); cullChunks();
    parts.update(dt, world, lightAt);
    if (G.beacon && beam.visible) { beam.rotation.y += dt * 1.2; beamMat.opacity = 0.45 + Math.sin(now / 200) * 0.1; }
    updateHUD();
    renderer.clear(); renderer.render(scene, camera);
    if (handRoot.visible) { renderer.clearDepth(); renderer.render(hudScene, hudCam); }
  } else {
    renderer.setClearColor(0x0d140a); renderer.clear();
  }
}
requestAnimationFrame(loop);

/* -------------------------------- test hooks -------------------------------- */
MP = createMP({
  $, B, I, BLOCKS, SOLID, scene, player, drops, beam, Audio, THREE, SX, SZ, SY, idx,
  QUEST, get G() { return G; }, get world() { return world; },
  startGame, give, take, countOf, renderHotbar, renderQuest, questCheck, questCheckRaw: () => questCheck(), toast, tip, show, toTitle, addMob, removeMob, hurtMob, hurtPlayer,
  guestSleepFx, breakRemote, canHarvest, checkBeacon, aabbHitsCell, lightAt, makeModel, nameOf, mineState: () => mineState, diff: () => diff,
});
drops.onSpawn = d => { if (MP && MP.active) MP.onDropSpawn(d); };
window.JB = {
  get MP() { return MP; }, Net: window.Net,
  get G() { return G; }, get world() { return world; }, player, stats, B, I, RECIPES, start: startGame, ready: false,
  give: (id, n) => give(id, n, true), craft: (out) => { const r = RECIPES.find(r => r.out === out); return r ? doCraft(r) : false; },
  breakAt: (x, y, z) => breakBlock(x, y, z), place: useOrPlace, setTime: t => { G.time = t; }, look: (yaw, pitch) => { player.yaw = yaw; player.pitch = pitch; },
  target: () => target, mine: () => mineState, drops: () => drops.list.map(d => [d.id, d.pos.toArray().map(v => +v.toFixed(2)), +d.age.toFixed(1)]), input, countOf: id => countOf(id), questCheck, mobs: () => G.mobs, addMob: (t, x, y, z) => addMob(t, x, y, z), win, renderer,
  stationNear, saveGame, loadSave, openCraft, closeCraft, hurtMob, explode,
};
