/* POTOMAC QUEST: story.js  "The Lockkeeper's Lantern": an original PG campaign across real places
   in Potomac and Washington DC, plus side jobs (courier run to real public places, landmark photo hunt,
   time trials, Supercharger stops). Steps: drive, park, walk, photo, talk, deliver, race, boat, choice, charge. */
import * as THREE from '../vendor/three/three.module.min.js';
import { W, H, ground, waterAt, nearRoad } from './data.js';
import { LANDMARKS } from './render.js';
import { makePerson } from './models.js';
import { route } from './nav.js';
import { S as SEARCH } from './nav.js';
import { fmtMoney, fmtTime } from './util.js';
const LM = id => LANDMARKS.find(l => l.id === id);
const C = {
  maya: { name: 'Maya Reyes · Editor, The Towpath Times', look: { top: '#7a2f45', hair: '#1d1410', skin: '#b07c5a' } },
  walt: { name: 'Walt Okafor · Canal historian', look: { top: '#3b5a3a', hair: '#d8d8d8', skin: '#6e4a32' } },
  rosa: { name: 'Ranger Rosa Lin · Great Falls', look: { top: '#6b5a2e', hair: '#141414', skin: '#d2a47c' } },
  dev: { name: 'Dev Kapoor · Rival reporter', look: { top: '#c43c2a', hair: '#1a1a1a', skin: '#a8754f' } },
  theo: { name: 'Theo Brooks · River guide', look: { top: '#1f6fa8', hair: '#3a2a1a', skin: '#c99a78' } },
  june: { name: 'Dr. June Park · Museum archivist', look: { top: '#2b2f5a', hair: '#0f0f0f', skin: '#e0b896' } },
};
const PV = { x: -18, z: -36 }, LIB = { x: 13, z: -142 }, CHURCHILL = { x: 2984, z: -2725 }, CCC = { x: 2317, z: 1849 }, TAVERN = { x: -3478, z: 1973 }, OVERLOOK = { x: -3809, z: 2361 }, LOCK20 = { x: -3500, z: 1968 };
const CLARA = { x: 5827, z: 5639 }, LOCK7 = { x: 5975, z: 5937 }, BROW = { x: 9649, z: 4050 }, FLETCH = { x: 9183, z: 10976 }, GTWF = { x: 12353, z: 12795 }, KC = { x: 13182, z: 13540 }, LINC = { x: 13682, z: 14287 }, WAMO = { x: 14968, z: 14268 }, JEFF = { x: 14851, z: 15160 }, WH = { x: 15145, z: 13470 }, CASTLE = { x: 15700, z: 14420 };
// Upcounty (Rockville / Gaithersburg), from OpenStreetMap
const RML = { x: 4891, z: -7604 }, FSF = { x: 6843, z: -7418 }, TWIN = { x: 7518, z: -4960 }, KFARM = { x: 3140, z: -10671 }, RIO = { x: 865, z: -10985 }, CROWN = { x: 270, z: -10676 }, MKTSQ = { x: -2351, z: -11488 }, KMAN = { x: -2722, z: -11142 }, GCH = { x: 1327, z: -13533 }, LAKEF = { x: 757, z: -14979 };
export const MISSIONS = [
  { id: 'm1', title: 'Village Morning', area: 'Potomac Village', cash: 200, steps: [
    { t: 'drive', to: PV, r: 120, text: 'Drive your Model X to Potomac Village, at River Road and Falls Road.', label: 'Potomac Village' },
    { t: 'talk', who: 'maya', at: PV, lines: [['maya', "There you are! Welcome to The Towpath Times. Small paper, big river."], ['maya', "Our historian Walt swears the old lantern from Lock 20 at Great Falls is still out there somewhere, after a hundred years."], ['maya', "Find it and it's the front page. But first, every reporter does the paper route. You've got two Model X SUVs; use them."]] } ] },
  { id: 'm2', title: 'Morning Edition', area: 'Potomac', cash: 350, steps: [
    { t: 'deliver', stops: [{ ...LIB, name: 'Potomac Library' }, { ...CHURCHILL, name: 'Winston Churchill High School' }, { ...CCC, name: 'Congressional Country Club' }], time: 420, text: 'Deliver the morning papers. Park at each stop. Watch the clock and the speed limits.' },
    { t: 'drive', to: PV, r: 35, text: 'Back to Potomac Village.', label: 'Potomac Village' },
    { t: 'talk', who: 'maya', at: PV, lines: [['maya', 'On time and nothing dented. Now the real story: head to Great Falls. Ranger Rosa knows the canal better than anyone.']] } ] },
  { id: 'm3', title: 'The Falls', area: 'Great Falls, C&O Canal', cash: 400, steps: [
    { t: 'drive', to: TAVERN, r: 60, text: 'Drive out MacArthur Boulevard to the Great Falls Tavern.', label: 'Great Falls Tavern' },
    { t: 'talk', who: 'rosa', at: { x: TAVERN.x + 12, z: TAVERN.z + 10 }, foot: true, lines: [['rosa', "The lockkeeper's lantern? It hung at Lock 20, right here by the Tavern, until the 1924 flood."], ['rosa', 'Walk out to the Olmsted Island overlook and photograph the falls. Old canal men said the lantern was last seen pointing at the falls.']] },
    { t: 'photo', to: OVERLOOK, r: 70, foot: true, text: 'On foot: walk the boardwalk to the Great Falls overlook and take a photo (E).', label: 'Great Falls Overlook' },
    { t: 'photo', to: LOCK20, r: 45, foot: true, text: 'Photograph Lock 20 beside the Tavern.', label: 'Lock 20' },
    { t: 'talk', who: 'rosa', at: { x: TAVERN.x + 12, z: TAVERN.z + 10 }, foot: true, lines: [['rosa', 'Look at your photo: the old hook on the lock wall has a mark, "U.A. 1864". That\u2019s the year they finished the Union Arch, the Cabin John Bridge.']] } ] },
  { id: 'm4', title: 'Union Arch', area: 'Cabin John & Glen Echo', cash: 450, steps: [
    { t: 'drive', to: LM('cjbr'), r: 70, text: 'Drive down MacArthur Boulevard to the Cabin John Bridge, the Union Arch of 1864.', label: 'Cabin John Bridge' },
    { t: 'photo', to: LM('cjbr'), r: 90, text: 'Photograph the Union Arch (E). It was the longest stone arch in the world for 40 years.', label: 'Union Arch' },
    { t: 'drive', to: CLARA, r: 60, text: 'Continue to Glen Echo, by the Clara Barton House.', label: 'Clara Barton House' },
    { t: 'talk', who: 'walt', at: CLARA, lines: [['walt', 'You found the arch mark! Then the lantern went downriver. Lockkeepers passed things lock to lock.'], ['walt', 'Photograph Lock 7 here on the canal. Then meet me in Bethesda; I\u2019ll check the archives.'], ['walt', 'Careful, though. Dev from the Bethesda paper is chasing the same story.']] },
    { t: 'photo', to: LOCK7, r: 60, text: 'Photograph Lock 7 on the C&O Canal.', label: 'Lock 7' } ] },
  { id: 'm5', title: 'Beat Dev to Bethesda', area: 'River Road to Bethesda Row', cash: 600, steps: [
    { t: 'talk', who: 'dev', at: null, lines: [['dev', 'Nice photos, rookie. Walt\u2019s waiting at Bethesda Row and so am I. First one there gets the archive key!']] },
    { t: 'race', to: BROW, r: 50, text: 'Race Dev to Bethesda Row. Use the GPS route or find a faster one.', label: 'Bethesda Row' },
    { t: 'talk', who: 'walt', at: BROW, lines: [['walt', 'Whoever won, here\u2019s the clue: a 1925 receipt. The lantern was sent by river boat from Fletcher\u2019s Cove down to Georgetown.']] } ] },
  { id: 'm6', title: 'River Run', area: 'Fletcher\u2019s Cove to Georgetown', cash: 650, steps: [
    { t: 'drive', to: FLETCH, r: 70, text: 'Drive to Fletcher\u2019s Boathouse on Canal Road.', label: 'Fletcher\u2019s Boathouse' },
    { t: 'talk', who: 'theo', at: FLETCH, foot: false, lines: [['theo', 'Take my boat! Follow the Potomac down past the Three Sisters and under Key Bridge. Grab the old canal buoys on the way.']] },
    { t: 'boat', from: FLETCH, buoys: 4, to: GTWF, text: 'Boat down the Potomac. Collect the buoys and land at the Georgetown Waterfront. (F to get in/out)', label: 'Georgetown Waterfront' } ] },
  { id: 'm7', title: 'Into the District', area: 'Georgetown to the Kennedy Center', cash: 700, steps: [
    { t: 'talk', who: 'maya', at: null, lines: [['maya', 'Theo radioed me. The buoys had museum tags! The Kennedy Center archive has a crate for us. You have 8 minutes before they close.']] },
    { t: 'drive', to: KC, r: 70, text: 'Get to the Kennedy Center before it closes. The GPS knows the way; your car is where you left it, or press V to summon it.', label: 'Kennedy Center', time: 480 },
    { t: 'talk', who: 'june', at: KC, lines: [['june', 'The crate holds a lockkeeper\u2019s logbook, but no lantern. The log lists five monuments. A puzzle!'], ['june', 'Photograph each one and the pattern will tell us where the lantern is.']] } ] },
  { id: 'm8', title: 'Monument Tour', area: 'The National Mall', cash: 900, steps: [
    { t: 'photos', list: [{ ...LINC, name: 'Lincoln Memorial' }, { ...WAMO, name: 'Washington Monument' }, { ...JEFF, name: 'Jefferson Memorial' }, { ...WH, name: 'The White House (from Pennsylvania Ave)' }, { x: LM('capi').x, z: LM('capi').z, name: 'United States Capitol' }], r: 140, text: 'Photograph all five monuments, in any order.' },
    { t: 'talk', who: 'june', at: null, lines: [['june', 'The five photos line up on the Smithsonian Castle! The lantern was catalogued there in 1926 and never put on display.']] } ] },
  { id: 'm9', title: 'The Castle', area: 'Smithsonian Castle', cash: 900, steps: [
    { t: 'charge', text: 'Your battery has had a long day. Charge at any Supercharger (GPS: Nearest Supercharger).', min: 0.55 },
    { t: 'drive', to: CASTLE, r: 80, text: 'Drive to the Smithsonian Castle on the National Mall.', label: 'Smithsonian Castle' },
    { t: 'talk', who: 'june', at: CASTLE, lines: [['june', 'Here it is. The lockkeeper\u2019s lantern from Lock 20, brass and glass, still whole.'], ['june', 'You found it, so you decide. Should it stay here at the Smithsonian, or go home to the Great Falls Tavern for the canal festival tonight?']], choices: ['Keep it at the Smithsonian', 'Take it home to Great Falls'], set: 'lantern' } ] },
  { id: 'm10', title: 'Lantern Night', area: 'Night drive', cash: 1500, steps: [
    { t: 'night' },
    { t: 'drive', to: 'finale', r: 70, text: 'Night drive: finish the story before the festival starts.', time: 1500, label: 'Festival' },
    { t: 'talk', who: 'maya', at: 'finale', lines: [['maya', 'Front page, rookie: \u201cThe Lockkeeper\u2019s Lantern Comes to Light.\u201d'], ['walt', 'A hundred years of looking, and you found it in a week. Thank you.'], ['maya', 'Both Model X SUVs are charged and ready. The whole region is yours to explore. There\u2019s always another story.']] } ] },
  { id: 'm11', title: 'Pike Edition', area: 'Rockville', cash: 900, steps: [
    { t: 'drive', to: RML, r: 70, text: 'Epilogue: drive up to Rockville Town Center. Maya is opening an upcounty bureau by the library.', label: 'Rockville Town Center' },
    { t: 'talk', who: 'maya', at: RML, lines: [['maya', 'Welcome to the Rockville bureau! The lantern story sold out up here too.'], ['maya', 'First job: rush the special edition to the Fitzgerald Theatre, Twinbrook station and King Farm. Rockville Pike gets busy, so follow the GPS.']] },
    { t: 'deliver', stops: [{ ...FSF, name: 'F. Scott Fitzgerald Theatre' }, { ...TWIN, name: 'Twinbrook Metro' }, { ...KFARM, name: 'King Farm' }], time: 600, text: 'Deliver the special edition around Rockville. Park at each stop.' },
    { t: 'talk', who: 'maya', at: KFARM, lines: [['maya', 'Perfect run. Dev says Gaithersburg has a story too. Meet him by the lake at Rio.']] } ] },
  { id: 'm12', title: 'Lakeside Lights', area: 'Gaithersburg & Kentlands', cash: 1200, steps: [
    { t: 'drive', to: RIO, r: 120, text: 'Drive to the Rio Washingtonian lake in Gaithersburg.', label: 'Rio Washingtonian Lake' },
    { t: 'talk', who: 'dev', at: RIO, lines: [['dev', 'Truce, rookie? I’m doing a photo essay on Gaithersburg and I need a second camera.'], ['dev', 'Shoot the lake here, Downtown Crown, Kentlands Market Square, the Kentlands Mansion and Gaithersburg City Hall in Olde Towne.']] },
    { t: 'photos', list: [{ ...RIO, name: 'Rio Washingtonian Lake' }, { ...CROWN, name: 'Downtown Crown' }, { ...MKTSQ, name: 'Kentlands Market Square' }, { ...KMAN, name: 'Kentlands Mansion' }, { ...GCH, name: 'Gaithersburg City Hall' }], r: 140, text: 'Photograph five Gaithersburg spots (E). Any order. The GPS guides you to the nearest.' },
    { t: 'race', to: LAKEF, r: 60, text: 'Race Dev to the Lakeforest Transit Center at the edge of Montgomery Village.', label: 'Lakeforest Transit Center' },
    { t: 'talk', who: 'dev', at: LAKEF, lines: [['dev', 'Okay, okay. You’re the best driver in Montgomery County. Joint byline?'], ['maya', 'Front page again. From Great Falls to Gaithersburg, the whole county is yours.']] } ] },
];
const LANDMARK_HUNT = ['Great Falls Overlook', 'Lock 20', 'Lock 14', 'Lock 8', 'Lock 7', 'Lock 21: Swains Lock', 'Old Anglers Inn', 'Clara Barton House', 'Glen Echo Park Aquarium', 'Mather Gorge', 'Chain Bridge', 'Georgetown Waterfront Park', 'John F. Kennedy Center for the Performing Arts', 'Lincoln Memorial', 'Washington Monument', 'Jefferson Memorial', 'Smithsonian American Art Museum', 'Tidal Basin', 'Arlington Memorial Bridge', 'Potomac Library', 'Winston Churchill High School', 'Bethesda Row', 'Carderock, Chesapeake & Ohio National Historic Park', 'Fletchers Cove', 'The Clara Barton Missing Soldiers Office Museum'];
export class Story {
  constructor(PQ, G, api) { this.PQ = PQ; this.G = G; this.api = api; this.scene = api.scene; this.reset(false); this.beam = mkBeam(); this.scene.add(this.beam); this.beam.visible = false; this.npc = null; this.npcs = {}; this.buoyMeshes = []; }
  reset(free) { this.free = free; this.mi = 0; this.si = -1; this.done = {}; this.started = false; this.st = null; this.side = null; this.best = {}; this.hunt = {}; this.choice = {}; this.ownsRoute = false; }
  save() { return { mi: this.mi, si: Math.max(0, this.si), done: this.done, started: this.started, best: this.best, hunt: this.hunt, choice: this.choice, free: this.free }; }
  load(s) { if (!s) return; Object.assign(this, { mi: s.mi, done: s.done || {}, started: s.started, best: s.best || {}, hunt: s.hunt || {}, choice: s.choice || {}, free: s.free }); this.si = -1; if (this.started && this.mi < MISSIONS.length && !this.free) this.startMission(this.mi, s.si || 0); }
  current() { return MISSIONS[this.mi]; }
  begin() { if (this.free) return; this.started = true; this.startMission(this.mi, 0); }
  startMission(i, step = 0) { this.mi = i; const m = MISSIONS[i]; if (!m) { this.api.notify('Free roam', 'Story complete! Side jobs: paper route, landmark hunt, time trials (pause menu).'); return; } this.api.toast(m.title, m.area); this.api.Audio.chime('ok'); this.PQ.log.push('mission:' + m.id); this.si = step - 1; this.next(); }
  next() {
    this.cleanupStep(); this.si++; const m = MISSIONS[this.mi]; if (!m) return; const s = m.steps[this.si];
    if (!s) { this.complete(); return; }
    this.st = { ...s, i: 0, timer: s.time || 0, t0: this.G.t }; this.PQ.log.push('step:' + m.id + ':' + this.si + ':' + s.t);
    const go = (p, label) => { if (p) { this.api.routeTo(p.x, p.z, label || s.label, false); this.ownsRoute = true; } };
    if (s.t === 'drive' || s.t === 'photo') { const to = s.to === 'finale' ? this.finale() : s.to; this.st.to = to; if (!s.foot) go(to); this.api.notify(m.title, s.text); }
    else if (s.t === 'deliver') { this.st.to = s.stops[0]; go(s.stops[0], s.stops[0].name); this.api.notify(m.title, s.text + ` (1/${s.stops.length}: ${s.stops[0].name})`); }
    else if (s.t === 'photos') { this.st.got = {}; this.api.notify(m.title, s.text); this.st.to = this.nearestLeft(); if (this.st.to) go(this.st.to, this.st.to.name); }
    else if (s.t === 'talk') { const at = s.at === 'finale' ? this.finale() : s.at; if (!at) { this.api.dialog(s.lines.map(l => [C[l[0]].name, l[1]]), k => this.afterTalk(s, k), s.choices); return; } this.st.to = at; this.spawnNpc(s.who, at); go(at, C[s.who].name.split(' ·')[0]); this.api.notify(m.title, 'Meet ' + C[s.who].name.split(' ·')[0] + '. Press E to talk.'); }
    else if (s.t === 'race') { this.startRace(s); }
    else if (s.t === 'boat') { this.startBoat(s); }
    else if (s.t === 'charge') { const c = this.G.cars[this.G.active].phys; if (c.battery > s.min) { this.api.toast('Battery is fine', 'Skipping the charging stop'); this.next(); return; } const q = this.PQ.nearestCharger(); this.st.to = q; go(q, 'Supercharger'); this.api.notify(m.title, s.text); }
    else if (s.t === 'night') { this.G.clock = 19.5; this.G.clockSet = true; this.G.weather = 0; this.api.toast('Evening', 'The festival lights are coming on'); this.next(); return; }
  }
  finale() { return this.choice.lantern === 0 ? { x: CASTLE.x + 60, z: CASTLE.z - 80 } : { ...TAVERN }; }
  afterTalk(s, k) { if (s.set) this.choice[s.set] = k; this.PQ.log.push('talked:' + s.who); this.next(); }
  nearestLeft() { const s = this.st; const p = this.PQ.player(); let best = null, bd = 1e9; for (const q of MISSIONS[this.mi].steps[this.si].list) if (!s.got[q.name]) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; best = q; } } return best; }
  cleanupStep() { if (this.npc) { this.scene.remove(this.npc); this.npc = null; } if (this.rival) { this.rival.remove(this.scene); this.rival = null; } for (const b of this.buoyMeshes) this.scene.remove(b); this.buoyMeshes = []; this.beam.visible = false; this.api.notify(null); $timer(null); }
  complete() { const m = MISSIONS[this.mi]; this.done[m.id] = true; let bonus = 0; this.G.cash += m.cash + bonus; this.api.Audio.fanfare(); this.api.toast('Mission complete: ' + m.title, '+' + fmtMoney(m.cash)); this.PQ.log.push('complete:' + m.id); window.MoodSticker && MoodSticker.event && MoodSticker.event('win');
    this.api.clearRoute(); this.ownsRoute = false; this.mi++; this.si = -1; this.api.save(); const want = this.mi; setTimeout(() => { if (this.mi === want && this.si === -1 && (this.PQ.mode === 'play' || this.PQ.mode === 'pause')) this.startMission(want); }, 3500); } // only if nothing else (e.g. a side job) started in the meantime
  fail(why) { this.api.Audio.chime('fail'); this.api.toast('Mission failed', why + ' · retrying'); this.PQ.log.push('fail'); const i = this.mi; setTimeout(() => { if (this.mi === i && this.si === 99) this.startMission(i, 0); }, 2500); this.cleanupStep(); this.si = 99; }
  spawnNpc(who, at) { const p = makePerson(C[who].look); const nr = { x: at.x, z: at.z }; p.position.set(nr.x, H(nr.x, nr.z), nr.z); this.npc = p; this.scene.add(p); }
  nearBoat() { const s = this.st; if (s && s.t === 'boat' && s.dock) { const p = this.PQ.player(); if (Math.hypot(p.x - s.dock.x, p.z - s.dock.z) < 40) return s.dock; } return null; }
  markers() { const s = this.st; const out = []; if (!s) return out; if (s.t === 'photos') { for (const q of MISSIONS[this.mi].steps[this.si].list) if (!s.got[q.name]) out.push({ x: q.x, z: q.z }); } else if (s.to) out.push({ x: s.to.x, z: s.to.z, color: s.t === 'talk' ? '#5ad1ff' : '#ffb020' }); if (s.buoys) for (const b of s.buoys) if (!b.got) out.push({ x: b.x, z: b.z, color: '#ff5050' }); return out; }
  startRace(s) {
    const p = this.PQ.player(); const r = route(p.x, p.z, s.to.x, s.to.z, { heading: p.yaw }); if (!r) { this.next(); return; }
    const rv = this.rival = new this.api.Rival(this.scene, '#d8262e'); rv.setRoute(r); this.st.to = s.to; this.st.count = 3.5; this.api.setRoute(r, s.label); this.ownsRoute = true; this.api.notify(MISSIONS[this.mi].title, s.text); this.st.racing = false;
  }
  startBoat(s) { // dock on the water nearest Fletcher's, buoys along the river toward Georgetown
    const dock = waterPoint(s.from.x, s.from.z); const end = waterPoint(s.to.x, s.to.z); this.st.dock = { ...dock, yaw: Math.atan2(end.z - dock.z, end.x - dock.x) }; this.st.end = end; this.st.to = dock;
    const buoys = []; for (let k = 1; k <= s.buoys; k++) { const f = k / (s.buoys + 1); const w = waterPoint(dock.x + (end.x - dock.x) * f, dock.z + (end.z - dock.z) * f); buoys.push({ ...w, got: false }); const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 1.6, 12), new THREE.MeshStandardMaterial({ color: 0xff3a2a, emissive: 0x501010 })); m.position.set(w.x, (waterAt(w.x, w.z) ?? 0) + 0.6, w.z); this.scene.add(m); this.buoyMeshes.push(m); }
    this.st.buoys = buoys; this.api.notify(MISSIONS[this.mi].title, 'Walk to the dock at Fletcher\u2019s Cove and press F to board the boat.'); this.api.clearRoute(); }
  update(dt, inp, p) {
    const s = this.st; const G = this.G; if (!s || this.si >= 99) { this.sideUpdate(dt, inp, p); return; }
    const m = MISSIONS[this.mi]; if (!m) return; const near = (q, r) => q && Math.hypot(p.x - q.x, p.z - q.z) < r; const slow = Math.abs(p.v) < 3.5; const onFoot = G.mode === 'foot';
    // beam marker
    if (s.to) { this.beam.visible = true; const gy = ground(s.to.x, s.to.z, null); this.beam.position.set(s.to.x, gy, s.to.z); this.beam.material.color.set(s.t === 'talk' ? '#5ad1ff' : '#ffb020'); this.beam.scale.y = 1 + 0.03 * Math.sin(G.t * 3); }
    if (s.timer) { s.timer -= dt; $timer(s.timer); if (s.timer <= 0) { this.fail('Out of time'); return; } }
    const prompt = t => { if (t && this.PQ.keyHint) t = this.PQ.keyHint(t); this.PQ.prompt = t; document.querySelector('#prompt').textContent = t; document.querySelector('#prompt').classList.toggle('on', !!t); };
    prompt('');
    switch (s.t) {
      case 'drive': if (near(s.to, s.r) && (slow || onFoot)) this.next(); break;
      case 'deliver': if (near(s.to, 40) && slow) { this.api.Audio.chime('ok'); s.i++; const st = m.steps[this.si].stops; if (s.i >= st.length) { G.cash += Math.round(Math.max(0, s.timer) * 0.5); this.next(); } else { s.to = st[s.i]; this.api.routeTo(s.to.x, s.to.z, s.to.name, false); this.api.notify(m.title, `Delivered! Next ${s.i + 1}/${st.length}: ${s.to.name}`); this.PQ.log.push('delivered'); } } break;
      case 'photo': if (near(s.to, s.r)) { if (s.foot && !onFoot) { prompt('Get out (F) and walk closer'); break; } prompt('Press E to take a photo'); if (inp.act) { this.photo(s.label); this.next(); } } break;
      case 'photos': { const L = m.steps[this.si].list; for (const q of L) if (!s.got[q.name] && near(q, m.steps[this.si].r)) { prompt('Press E to photograph ' + q.name); if (inp.act) { this.photo(q.name); s.got[q.name] = 1; const left = L.filter(x => !s.got[x.name]).length; this.api.notify(m.title, `${L.length - left}/${L.length} monuments photographed.`); if (!left) { this.next(); return; } s.to = this.nearestLeft(); if (s.to) this.api.routeTo(s.to.x, s.to.z, s.to.name, true); } } break; }
      case 'talk': if (near(s.to, onFoot ? 6 : 14)) { prompt('Press E to talk'); if (inp.act) { prompt(''); const st = m.steps[this.si]; this.api.dialog(st.lines.map(l => [C[l[0]].name, l[1]]), k => this.afterTalk(st, k), st.choices); } } if (this.npc) { this.npc.lookAt(p.x, this.npc.position.y, p.z); } break;
      case 'race': { const rv = this.rival; if (s.count > 0) { s.count -= dt; $timer(null); document.querySelector('#toast').innerHTML = s.count > 0.5 ? Math.ceil(s.count - 0.5) : 'GO!'; document.querySelector('#toast').classList.add('on'); if (s.count <= 0) { s.racing = true; this.PQ.log.push('race:go'); } break; }
        const g = this.PQ.guide; const ps = { s: g && g.r ? (g.r.cum[g.idx] || 0) : 0 }; rv.update(dt, 0.92, ps); if (near(s.to, s.r)) { const won = !rv.done; this.choice.raceWon = won; this.api.toast(won ? 'You beat Dev!' : 'Dev got there first', won ? '+$300 bonus' : 'Close one'); if (won) G.cash += 300; this.PQ.log.push(won ? 'race:won' : 'race:lost'); this.next(); } break; }
      case 'boat': { if (G.mode !== 'boat') { s.to = s.dock; if (near(s.dock, 40) && onFoot) prompt('Press F to board the boat'); break; } s.to = s.end; for (let k = 0; k < s.buoys.length; k++) { const b = s.buoys[k]; if (!b.got && near(b, 14)) { b.got = true; this.buoyMeshes[k].visible = false; this.api.Audio.chime('ok'); this.PQ.log.push('buoy'); } } this.api.notify(m.title, `Buoys ${s.buoys.filter(b => b.got).length}/${s.buoys.length}. Land at the Georgetown Waterfront.`); if (near(s.end, 60)) { G.cash += 50 * s.buoys.filter(b => b.got).length; this.next(); } break; }
      case 'charge': { const c = G.cars[G.active].phys; if (near(s.to, 40) && slow && G.mode === 'car') { prompt('Charging… ' + Math.round(c.battery * 100) + '%'); c.battery = Math.min(1, c.battery + dt * 0.08); if (c.battery >= 0.9) { this.api.toast('Charged', 'Supercharger complete'); this.next(); } } else if (c.battery >= 0.9) this.next(); break; }
    }
  }
  photo(name) { this.api.Audio.shutter(); this.api.flash(); this.G.stats.photos++; this.api.toast('📸 ' + name); this.PQ.log.push('photo:' + name); }
  // ---- side jobs ----
  sideUpdate(dt, inp, p) {}
  renderList(el) { el.innerHTML = ''; MISSIONS.forEach((m, i) => { const d = document.createElement('div'); d.className = 'm'; const done = this.done[m.id]; d.innerHTML = `<div class="${done ? 'done' : ''}">${i + 1}. ${m.title}<small>${m.area} · ${fmtMoney(m.cash)}</small></div>`; if (done || i <= this.mi) { const b = document.createElement('button'); b.className = 'ghost'; b.textContent = done ? 'Replay' : i === this.mi ? 'Restart' : 'Play'; b.onclick = () => { this.free = false; this.started = true; this.startMission(i, 0); document.querySelector('#pResume').click(); }; d.appendChild(b); } el.appendChild(d); });
    const s = document.createElement('div'); s.className = 'm'; s.innerHTML = `<div>Side job: Courier Run<small>Deliver to real shops, schools and parks nearby</small></div>`; const b = document.createElement('button'); b.className = 'ghost'; b.textContent = 'Start'; b.onclick = () => { this.paperRoute(); document.querySelector('#pResume').click(); }; s.appendChild(b); el.appendChild(s); }
  paperRoute() { const P = (SEARCH.pois || []).filter(q => /^(amenity|shop|leisure|tourism|historic)/.test(q.cat) && !/\d{3,}/.test(q.name)); if (!P.length) { this.api.toast('Places still loading'); return; } const stops = []; const p = this.PQ.player(); let tries = 0; while (stops.length < 3 && tries++ < 6000) { const q = P[Math.floor(Math.random() * P.length)]; const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < 500 || d > 6000 || stops.some(s => s.name === q.name)) continue;
      // only stops a car can actually pull up to: dry land, a drivable road close by
      if (waterAt(q.x, q.z) !== null || waterAt(q.x + 8, q.z) !== null || waterAt(q.x - 8, q.z) !== null ) continue; const rp = nearRoad(q.x, q.z, 35, e => W.ways[W.eW[e]][2] <= 8); if (!rp || waterAt(rp.x, rp.z) !== null) continue;
      // curb: the drivable road point a car pulls up to for this stop (on the road, so it is reachable and flat)
      stops.push({ x: q.x, z: q.z, name: q.name, curb: { x: rp.x, z: rp.z, yaw: Math.atan2(rp.dz, rp.dx) } }); }
    MISSIONS.push({ id: 'side' + Date.now(), title: 'Courier Run', area: 'Real local places', cash: 250, side: true, steps: [{ t: 'deliver', stops, time: 600, text: 'Deliver a parcel to each place. Park close by.' }] }); this.started = true; this.startMission(MISSIONS.length - 1); }
}
function waterPoint(x, z) { for (let r = 0; r < 900; r += 10) for (let a = 0; a < 24; a++) { const px = x + Math.cos(a / 24 * 6.283) * r, pz = z + Math.sin(a / 24 * 6.283) * r; const w = waterAt(px, pz); if (w !== null && ground(px, pz, null) < w - 2.5) return { x: px, z: pz }; } for (let r = 0; r < 900; r += 10) for (let a = 0; a < 24; a++) { const px = x + Math.cos(a / 24 * 6.283) * r, pz = z + Math.sin(a / 24 * 6.283) * r; const w = waterAt(px, pz); if (w !== null && ground(px, pz, null) < w - 0.8) return { x: px, z: pz }; } return { x, z }; }
function mkBeam() { const g = new THREE.CylinderGeometry(3, 3, 260, 24, 1, true).translate(0, 130, 0); const m = new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }); const b = new THREE.Mesh(g, m); b.frustumCulled = false; return b; }
function $timer(t) { const e = document.querySelector('#timer'); if (t === null || t === undefined) { e.classList.remove('on'); return; } e.textContent = fmtTime(t); e.classList.add('on'); e.classList.toggle('low', t < 30); }
