const Net = new Proxy({}, { get: (_, k) => { const n = window.Net; const v = n[k]; return typeof v === 'function' ? v.bind(n) : v; }, set: (_, k, v) => { window.Net[k] = v; return true; } });
/* ==========================================================================
   JAXON'S BLOCKWORLD — mp.js
   Online two-player (PeerJS, js/net.js). One shared world:
     host  = Player 1 = JAXON : authoritative for seed, block edits, mobs,
             day/night, item drops, quest / race progress.
     guest = Player 2 = RILEY : predicts its own mining / placing locally,
             asks the host to confirm; renders host-owned mobs / drops.
   Modes: 'coop' (build + light the Beacon together) and 'race'
   (DIAMOND RACE: first to 5 diamonds or first to place a Beacon wins).
   Each device shows only its own first-person view.
   ========================================================================== */
import * as THREE from '../vendor/three/three.module.min.js';

const r2 = v => Math.round(v * 100) / 100;

export function createMP(H) {

  const { $, B, I, BLOCKS, SOLID } = H;
  const S = {
    on: false,            // an online session exists (host waiting counts)
    role: null,           // 'host' | 'guest'
    mode: 'coop',         // 'coop' | 'race'
    linked: false,        // data channel to the other player is up
    guestSeen: false,     // a guest has joined at least once
    worldSent: false,
    snapSeq: 0,
    edBuf: [],            // host: edits waiting to be sent
    mine: { h: 0, g: 0 }, // per-player diamonds mined (race)
    got: { h: 0, g: 0 },  // per-player diamonds picked up (race)
    over: null,           // 'h' | 'g' winner key
    guestQc: {}, guestFlags: {}, guestWin: false, guestBeaconCrafted: 0,
    saved: null,          // host: guest profile kept for rejoin
    pendingWorld: null,   // guest: world message before loading starts
    tSend: 0, tSnap: 0, tEd: 0, tQc: 0,
    other: null,          // remote avatar
    drops: new Map(),     // host: drop -> nid ; guest: nid -> drop
    nextDrop: 1,
    mobs: new Map(),      // guest: nid -> mob
    applying: false,
    banner: '', bannerT: 0,
    lastHostPos: null,
    rejoining: false,
  };
  const me = () => S.role === 'host' ? 'h' : 'g';
  const otherKey = () => S.role === 'host' ? 'g' : 'h';
  const NAME = { h: 'JAXON', g: 'RILEY' };
  const myName = () => NAME[me()], otherName = () => NAME[otherKey()];

  /* ------------------------------ remote avatar ------------------------------ */
  function nameTag(text, color) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d');
    g.font = '900 40px "Courier New", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = g.measureText(text).width + 28;
    g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(128 - w / 2, 8, w, 48);
    g.lineWidth = 6; g.strokeStyle = '#000'; g.strokeText(text, 128, 34); g.fillStyle = color; g.fillText(text, 128, 34);
    const t = new THREE.CanvasTexture(c); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
    s.scale.set(1.6, 0.4, 1); return s;
  }
  function makeAvatar(kind) {
    const m = H.makeModel(kind); H.scene.add(m.root);
    const tag = nameTag(kind === 'riley' ? 'RILEY' : 'JAXON', kind === 'riley' ? '#ff9af0' : '#ffb0a0'); tag.position.y = 2.35; m.root.add(tag);
    return { kind, m, tag, buf: [], pos: new THREE.Vector3(), yaw: 0, pitch: 0, walk: 0, swing: 0, mining: false, dead: false, shown: false, lastSwing: 0 };
  }
  function showOther(on) { if (S.other) { S.other.m.root.visible = on; S.other.shown = on; } }

  function pushPose(a, p, now) {
    a.buf.push({ t: now, p }); if (a.buf.length > 12) a.buf.shift();
  }
  function updateAvatar(dt) {
    const a = S.other; if (!a) return;
    if (!S.linked || !a.buf.length) { a.m.root.visible = false; return; }
    a.m.root.visible = true;
    // interpolate ~140 ms in the past
    const rt = performance.now() - 140; let A = a.buf[0], Bp = a.buf[a.buf.length - 1];
    for (let i = 0; i < a.buf.length - 1; i++) if (a.buf[i].t <= rt && a.buf[i + 1].t >= rt) { A = a.buf[i]; Bp = a.buf[i + 1]; break; }
    const span = Bp.t - A.t, k = span > 0 ? Math.max(0, Math.min(1, (rt - A.t) / span)) : 1;
    const pa = A.p, pb = Bp.p;
    const nx = pa[0] + (pb[0] - pa[0]) * k, ny = pa[1] + (pb[1] - pa[1]) * k, nz = pa[2] + (pb[2] - pa[2]) * k;
    const moved = Math.hypot(nx - a.pos.x, nz - a.pos.z); if (moved > 6) a.walk = 0;
    a.pos.set(nx, ny, nz);
    let dy = pb[3] - a.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; a.yaw += dy * Math.min(1, dt * 12);
    a.pitch = pb[4];
    const flags = pb[6] | 0; a.mining = !!(flags & 1); a.dead = !!(flags & 2);
    a.walk += dt * (moved / Math.max(dt, 1e-3)) * 1.6;
    const sw = Math.sin(a.walk) * Math.min(1, moved / Math.max(dt, 1e-3) / 3) * 0.9;
    const P = a.m.parts; a.m.root.position.copy(a.pos); a.m.root.rotation.y = a.yaw + Math.PI;
    P.legR.rotation.x = sw; P.legL.rotation.x = -sw;
    const mineSw = a.mining ? Math.abs(Math.sin(performance.now() / 110)) * 1.3 : 0;
    P.armR.rotation.x = -sw * 0.8 - mineSw - (pb[5] || 0) * 1.2; P.armL.rotation.x = sw * 0.8; P.head.rotation.x = -a.pitch * 0.7;
    a.m.root.rotation.z = a.dead ? Math.PI / 2 : 0;
    const L = H.lightAt(a.pos.x, a.pos.y + 1.2, a.pos.z); a.m.mat.color.setRGB(L, L, L);
  }

  /* ------------------------------ local pose ------------------------------ */
  function myPose() {
    const p = H.player; const mining = H.mineState().prog > 0.02 && !!H.mineState().key;
    const flags = (mining ? 1 : 0) | (p.hp <= 0 ? 2 : 0) | (H.G && H.G.cam !== 'first' ? 0 : 0);
    return [r2(p.pos.x), r2(p.pos.y), r2(p.pos.z), r2(p.yaw), r2(p.pitch), r2(p.swing), flags];
  }

  /* ------------------------------ world edits ------------------------------ */
  function onEdit(i, id) {
    if (!S.on || S.applying) return;
    if (S.role === 'host' && S.linked) S.edBuf.push([i, id]);
  }
  function flushEdits() {
    if (!S.edBuf.length) return;
    // squash repeats of the same cell
    const m = new Map(); for (const [i, id] of S.edBuf) m.set(i, id);
    Net.send({ t: 'ed', e: [...m] }); S.edBuf = [];
  }
  function applyEdits(list) {
    const w = H.world; if (!w) return;
    S.applying = true;
    for (const [i, id] of list) {
      const x = i % H.SX, z = ((i / H.SX) | 0) % H.SZ, y = (i / (H.SX * H.SZ)) | 0;
      if (w.get(x, y, z) === id) { w.edits.set(i, id); continue; }
      w.set(x, y, z, id);
    }
    S.applying = false;
  }

  /* ------------------------------- local actions ------------------------------- */
  // a block was just broken locally (main.js breakBlock, top-level call)
  function localBreak(x, y, z, id, byPlayer) {
    if (!S.on || !byPlayer) return null;
    if (S.role === 'guest') { Net.send({ t: 'act', k: 'brk', x, y, z, was: id, hv: H.canHarvest(id) ? 1 : 0 }); return { noDrop: true }; }
    if (S.mode === 'race' && id === B.DIAMOND_ORE && H.canHarvest(id)) { S.mine.h++; checkRace(); hud(); }
    return null;
  }
  function localPlace(x, y, z, id) {
    if (!S.on) return;
    if (S.role === 'guest') Net.send({ t: 'act', k: 'plc', x, y, z, id });
  }
  function localBeacon(x, y, z) {
    if (!S.on) return false;
    // race: your own beacon wins; coop: shared win (host decides)
    if (S.role === 'guest') { Net.send({ t: 'act', k: 'bcn', x, y, z }); return true; } // the host decides the win
    if (S.mode === 'race') { raceWin('h', 'lit their own Beacon'); return true; }
    return false;
  }
  function localMobHit(m, dmg) {
    if (S.on && S.role === 'guest' && m.nid) Net.send({ t: 'act', k: 'hit', id: m.nid, d: r2(dmg) });
  }
  function guestMinedDiamond() { // host: the guest broke a diamond ore with a good pickaxe
    S.mine.g++; Net.send({ t: 'ev', k: 'diam', who: 'g', n: S.mine.g }); checkRace(); hud();
  }
  function hostDoSleep() {
    const G = H.G;
    G.time = 0.0; G.day++; G.nightsSurvived++; for (const m of [...G.mobs]) if (m.T.hostile) H.removeMob(m);
    H.toast(`DAY ${G.day}`, 'big'); if (S.linked) Net.send({ t: 'ev', k: 'sleep', day: G.day });
  }
  function guestWantsSleep() { if (S.linked) { Net.send({ t: 'act', k: 'sleep' }); H.Audio.sleep(); H.tip('You asked to sleep… waiting for morning.', 3); } else H.tip('You are offline: the night goes on.', 3); }
  function fairRespawn(p) {
    // respawn at least 28 blocks from the other player, on solid ground
    const a = S.other; if (!a || !a.buf.length) return p;
    const w = H.world; let best = null, bd = -1;
    for (let t = 0; t < 40; t++) {
      const ang = Math.random() * Math.PI * 2, d = 28 + Math.random() * 22;
      const x = Math.floor(a.pos.x + Math.cos(ang) * d), z = Math.floor(a.pos.z + Math.sin(ang) * d);
      if (x < 3 || z < 3 || x >= H.SX - 3 || z >= H.SZ - 3) continue;
      const y = w.topY(x, z); if (w.get(x, y, z) === B.WATER) continue;
      const dd = Math.hypot(x - a.pos.x, z - a.pos.z); if (dd > bd) { bd = dd; best = [x + 0.5, y + 1, z + 0.5]; }
    }
    return best || p;
  }
  function sharedFlags() {
    const c = id => H.countOf(id); const mine = { woodpick: c(I.WOOD_PICK) || c(I.STONE_PICK) || c(I.IRON_PICK) ? 1 : 0, ironpick: c(I.IRON_PICK) ? 1 : 0 };
    if (S.role === 'host') return { woodpick: Math.max(mine.woodpick, S.guestFlags.woodpick || 0), ironpick: Math.max(mine.ironpick, S.guestFlags.ironpick || 0) };
    const h = S.sharedFromHost || {}; return { woodpick: Math.max(mine.woodpick, h.woodpick || 0), ironpick: Math.max(mine.ironpick, h.ironpick || 0) };
  }
  function guestFlags() { const c = id => H.countOf(id); return { woodpick: c(I.WOOD_PICK) || c(I.STONE_PICK) || c(I.IRON_PICK) ? 1 : 0, ironpick: c(I.IRON_PICK) ? 1 : 0, beaconparts: Math.min(3, c(B.GLASS)) + Math.min(2, c(I.GOLD)) }; }
  function guestPos() { return S.linked && S.guestPose ? new THREE.Vector3(S.guestPose[0], S.guestPose[1], S.guestPose[2]) : null; }
  function hurtGuest(n, why) { if (S.linked) Net.send({ t: 'ev', k: 'hurt', n, why }); }
  function localCraft(out) {
    if (!S.on) return;
    if (S.role === 'guest') Net.send({ t: 'act', k: 'craft', out });
  }

  /* ------------------------------- drops ------------------------------- */
  function onDropSpawn(d) {
    if (!S.on) return;
    d.nid = S.nextDrop++;
    if (S.role === 'host') S.drops.set(d, d.nid);
  }
  function spawnDropAt(id, n, x, y, z, lockKey, lockT) {
    H.drops.spawn(id, n, x, y, z); const d = H.drops.list[H.drops.list.length - 1];
    if (lockKey) { d.lock = lockKey; d.lockT = lockT || 1.5; }
    return d;
  }
  function dropHeld() {
    const G = H.G; if (!S.on || !G || !G.playing) return;
    const s = G.inv[G.sel]; if (!s) { H.tip('Nothing selected to drop.', 2); return; }
    const p = H.player; const cp = Math.cos(p.pitch);
    const fx = -Math.sin(p.yaw) * cp, fy = Math.sin(p.pitch), fz = -Math.cos(p.yaw) * cp;
    const x = p.pos.x + fx * 1.2, y = p.pos.y + 1.3 + fy * 1.2, z = p.pos.z + fz * 1.2;
    const id = s.id, n = s.n; G.inv[G.sel] = null; H.renderHotbar();
    if (S.role === 'guest') { Net.send({ t: 'act', k: 'drop', id, n, x: r2(x), y: r2(y), z: r2(z), dx: r2(fx * 4), dy: r2(fy * 4 + 2), dz: r2(fz * 4) }); const d = spawnDropAt(id, n, x, y, z, 'g', 1.5); d.vel.set(fx * 4, fy * 4 + 2, fz * 4); d.localOnly = true; }
    else { const d = spawnDropAt(id, n, x, y, z, 'h', 1.5); d.vel.set(fx * 4, fy * 4 + 2, fz * 4); }
    H.Audio.click(); H.toast(`DROPPED ${n} ${H.nameOf(id).toUpperCase()}`, '');
  }
  // called from updateDrops for each drop: return the pickup target or null = nobody
  function dropPicker(d, dt) {
    if (!S.on) return undefined; // undefined = solo behaviour
    if (d.lockT > 0) { d.lockT -= dt; if (d.lockT <= 0) d.lock = null; }
    const cands = [];
    const p = H.player;
    if (!(d.lock && d.lock === me())) cands.push({ k: me(), pos: p.pos, ok: p.hp > 0 });
    const a = S.other;
    if (S.linked && a && a.buf.length && !(d.lock && d.lock === otherKey())) cands.push({ k: otherKey(), pos: a.pos, ok: !a.dead });
    let best = null, bd = 1e9;
    for (const c of cands) { if (!c.ok) continue; const dd = Math.hypot(c.pos.x - d.pos.x, c.pos.y + 0.8 - d.pos.y, c.pos.z - d.pos.z); if (dd < bd) { bd = dd; best = c; } }
    return best ? { ...best, dist: bd } : null;
  }
  function remoteGotDrop(d) { // host: the guest picked up drop d
    Net.send({ t: 'got', id: d.id, n: d.n });
    if (S.mode === 'race' && d.id === I.DIAMOND) { S.got.g += d.n; checkRace(); hud(); }
  }
  function localGotDrop(d) { // this device's own player picked up drop d
    if (!S.on) return;
    if (S.mode === 'race' && d.id === I.DIAMOND) { S.got[me()] += d.n; if (S.role === 'guest') Net.send({ t: 'act', k: 'got', id: d.id, n: d.n }); checkRace(); hud(); }
    if (S.role === 'guest' && d.nid) Net.send({ t: 'act', k: 'take', nid: d.nid });
  }

  /* ------------------------------ quest merging ------------------------------ */
  const QC_KEYS = ['logs', 'cobble', 'ironOre', 'iron', 'torches', 'tablePlaced', 'furnacePlaced', 'beaconCrafted'];
  /* co-op quest: each side keeps its OWN counters (selfQc) and the shared view is host-own + guest-own */
  function trackSelf(G) {
    if (!S.selfQc) S.selfQc = {};
    for (const k of new Set([...Object.keys(G.qc), ...Object.keys(S.selfQc)])) {
      const cur = G.qc[k] || 0, shown = S.lastShown ? (S.lastShown[k] || 0) : cur;
      S.selfQc[k] = (S.selfQc[k] || 0) + Math.max(0, cur - shown);
      if (!S.lastShown) S.selfQc[k] = cur;
    }
  }
  function mergedQc() {
    const q = { ...(S.selfQc || {}) };
    for (const k of QC_KEYS) { const a = q[k] || 0, b = S.guestQc[k] || 0; q[k] = (k === 'logs' || k === 'cobble' || k === 'iron') ? a + b : Math.max(a, b); }
    return q;
  }
  function hostQuestState() {
    return { qc: mergedQc(), diamonds: Math.max(H.G.stats.diamonds, S.mine.h) + S.mine.g, won: H.G.won };
  }
  /** returns true if mp handled the quest check (caller returns) */
  function questOverride() {
    const G = H.G;
    trackSelf(G);
    if (S.mode === 'race') { H.renderQuest(); checkRace(); return true; }
    if (!S.guestSeen && S.role === 'host') { S.lastShown = { ...G.qc }; return false; } // host alone: solo behaviour
    let shared;
    if (S.role === 'host') shared = mergedQc();
    else { if (!S.sharedFromHost) { S.lastShown = { ...G.qc }; return false; } shared = { ...S.sharedFromHost }; }
    G.qc = shared; S.lastShown = { ...shared };
    G.mpDiaShared = S.sharedDia !== undefined ? S.sharedDia : (S.mine.h + S.mine.g);
    return false;
  }
  function renderQuestPanel(qd) {
    if (S.mode !== 'race') { if (S.guestSeen || S.role === 'guest') qd.querySelector('.qh').textContent = `CO-OP QUEST ${Math.min(H.G.quest + 1, H.QUEST.length)}/${H.QUEST.length}`; return false; }
    qd.querySelector('.qh').textContent = '💎 DIAMOND RACE';
    $('qText').textContent = 'First to mine 5 diamonds, or to craft + place a Beacon, wins!';
    $('qProg').textContent = `JAXON ${S.mine.h}/5 · RILEY ${S.mine.g}/5`;
    $('qSteps').innerHTML = [0, 1, 2, 3, 4].map(i => `<i class="${i < S.mine[me()] ? 'd' : ''}"></i>`).join('');
    return true;
  }
  function checkRace() {
    if (S.mode !== 'race' || S.over) return;
    if (S.mine.h >= 5) raceWin('h', 'mined 5 diamonds');
    else if (S.mine.g >= 5) raceWin('g', 'mined 5 diamonds');
  }
  function raceWin(k, why) {
    if (S.over) return; S.over = k;
    if (S.role === 'host' && S.linked) Net.send({ t: 'ev', k: 'over', w: k, why });
    showEnd(k, why);
  }
  function raceBeacon(k) { raceWin(k, 'lit their own Beacon'); }
  function coopWin() {
    if (S.over) return; S.over = 'both';
    if (S.role === 'host' && S.linked) Net.send({ t: 'ev', k: 'over', w: 'both', why: 'lit the Beacon together' });
    showEnd('both', 'lit the Beacon together');
  }
  function showEnd(k, why) {
    const won = k === 'both' || k === me();
    $('mpEndMedal').textContent = k === 'both' ? '🏆' : won ? '🥇' : '💎';
    $('mpEndTitle').textContent = k === 'both' ? 'BEACON LIT!' : won ? 'YOU WIN!' : `${NAME[k]} WINS!`;
    $('mpEndTitle').style.color = won ? '#ffd83a' : '#ff9af0';
    $('mpEndSub').textContent = k === 'both' ? 'Jaxon and Riley lit the Beacon together!' : `${NAME[k]} ${why}.` + (S.mode === 'race' ? `  Diamonds — Jaxon ${S.mine.h} · Riley ${S.mine.g}` : '');
    if (won) H.Audio.fanfare(); else H.Audio.death();
    H.show('mpEnd'); if (document.exitPointerLock) document.exitPointerLock();
  }

  /* ------------------------------ snapshots (host) ------------------------------ */
  function hostSnapshot() {
    const G = H.G, w = H.world;
    const mobs = [];
    for (const m of G.mobs) { if (m.dead) continue; mobs.push([m.id, m.type, r2(m.pos.x), r2(m.pos.y), r2(m.pos.z), r2(m.yaw), m.hurt > 0 ? 1 : 0, r2(m.fuse || 0)]); }
    const drops = [];
    for (const d of H.drops.list) { if (!d.nid) onDropSpawn(d); drops.push([d.nid, d.id, d.n, r2(d.pos.x), r2(d.pos.y), r2(d.pos.z)]); }
    const qs = hostQuestState();
    return { t: 'sn', q: ++S.snapSeq, h: myPose(), tm: r2(G.time * 1000) / 1000, dy: G.day, m: mobs, d: drops, qs: S.mode === 'coop' ? { qc: qs.qc, quest: qs.quest, dia: qs.diamonds } : null, race: S.mode === 'race' ? { h: S.mine.h, g: S.mine.g } : null, bcn: G.beacon };
  }
  function sendWorld() {
    const G = H.G, w = H.world;
    const snap = hostSnapshot();
    const msg = { t: 'world', v: 1, seed: G.seed, mode: S.mode, diff: G.diff, edits: [...w.edits], time: G.time, day: G.day, spawn: G.spawn, beacon: G.beacon, snap,
      saved: S.saved, race: { h: S.mine.h, g: S.mine.g }, over: S.over, rejoin: S.guestSeen };
    Net.send(msg); S.worldSent = true;
  }

  /* ------------------------------ guest: apply snapshot ------------------------------ */
  function guestSnapshot(m) {
    const G = H.G; if (!G || !S.other) return;
    const now = performance.now();
    pushPose(S.other, m.h, now);
    if (S.role === 'guest') {
      G.time = m.tm; G.day = m.dy;
      // mobs
      const seen = new Set();
      for (const [id, type, x, y, z, yaw, hurt, fuse] of m.m) {
        seen.add(id); let mo = S.mobs.get(id);
        if (!mo) { mo = H.addMob(type, x, y, z); mo.nid = id; S.mobs.set(id, mo); mo.remote = true; mo.buf = []; }
        mo.buf.push({ t: now, x, y, z, yaw }); if (mo.buf.length > 8) mo.buf.shift();
        mo.netHurt = hurt; mo.fuse = fuse;
      }
      for (const [id, mo] of [...S.mobs]) if (!seen.has(id)) { H.removeMob(mo); S.mobs.delete(id); }
      // drops
      const ds = new Set();
      for (const [nid, id, n, x, y, z] of m.d) {
        ds.add(nid); let d = null; for (const dd of H.drops.list) if (dd.nid === nid || (dd.localOnly && dd.id === id && Math.hypot(dd.pos.x - x, dd.pos.y - y, dd.pos.z - z) < 2.5)) { d = dd; break; }
        if (d && d.localOnly) { d.localOnly = false; d.nid = nid; }
        if (!d) { H.drops.spawn(id, n, x, y, z); d = H.drops.list[H.drops.list.length - 1]; d.nid = nid; d.tx = x; d.ty = y; d.tz = z; }
        else { d.tx = x; d.ty = y; d.tz = z; d.n = n; }
      }
      for (let i = H.drops.list.length - 1; i >= 0; i--) { const d = H.drops.list[i]; if (d.nid && !ds.has(d.nid) && !d.localOnly) { H.scene.remove(d.mesh); d.mesh.material.dispose(); H.drops.list.splice(i, 1); } }
      if (m.qs && S.mode === 'coop') { trackSelf(G); S.sharedFromHost = m.qs.qc; S.sharedDia = m.qs.dia; questOverride(); H.questCheckRaw(); }
      if (m.race) { S.mine.h = m.race.h; S.mine.g = m.race.g; }
      if (m.bcn && !G.beacon) { G.beacon = m.bcn; H.beam.position.set(m.bcn[0] + 0.5, m.bcn[1] + 1, m.bcn[2] + 0.5); H.beam.visible = true; }
      hud();
    }
  }
  // guest: move remote mobs / drops toward their snapshot targets (called from loop)
  function guestInterp(dt) {
    if (S.role !== 'guest') return;
    const rt = performance.now() - 140;
    for (const mo of S.mobs.values()) {
      if (!mo.buf || !mo.buf.length) continue;
      let A = mo.buf[0], Bp = mo.buf[mo.buf.length - 1];
      for (let i = 0; i < mo.buf.length - 1; i++) if (mo.buf[i].t <= rt && mo.buf[i + 1].t >= rt) { A = mo.buf[i]; Bp = mo.buf[i + 1]; break; }
      const span = Bp.t - A.t, k = span > 0 ? Math.max(0, Math.min(1, (rt - A.t) / span)) : 1;
      const ox = mo.pos.x, oz = mo.pos.z;
      mo.pos.set(A.x + (Bp.x - A.x) * k, A.y + (Bp.y - A.y) * k, A.z + (Bp.z - A.z) * k);
      let dyw = Bp.yaw - mo.yaw; while (dyw > Math.PI) dyw -= Math.PI * 2; while (dyw < -Math.PI) dyw += Math.PI * 2; mo.yaw += dyw * Math.min(1, dt * 8);
      const sp = Math.hypot(mo.pos.x - ox, mo.pos.z - oz) / Math.max(dt, 1e-3); mo.walk += dt * sp * 3.2;
      mo.m.root.position.copy(mo.pos); mo.m.root.rotation.y = mo.yaw;
      const sw = Math.sin(mo.walk) * Math.min(1, sp / 1.5) * 0.8; const P = mo.m.parts;
      if (mo.type === 'grumbler') { P.armR.rotation.x = -1.4; P.armL.rotation.x = -1.4; P.legR.rotation.x = sw; P.legL.rotation.x = -sw; }
      else if (mo.type === 'boom') { P.legFR.rotation.x = sw; P.legBL.rotation.x = sw; P.legFL.rotation.x = -sw; P.legBR.rotation.x = -sw; const fl = mo.fuse > 0 && Math.floor(mo.fuse * 8) % 2 === 0; mo.m.root.scale.setScalar(1 + mo.fuse * 0.18); mo._flash = fl; }
      else if (mo.type === 'chicken') { P.leg0.rotation.x = sw; P.leg1.rotation.x = -sw; }
      else { for (let i = 0; i < 4; i++) P['leg' + i].rotation.x = (i === 0 || i === 3) ? sw : -sw; }
      const L = H.lightAt(mo.pos.x, mo.pos.y + mo.h * 0.6, mo.pos.z);
      if (mo.netHurt) mo.m.mat.color.setRGB(1, 0.35, 0.35); else if (mo._flash) mo.m.mat.color.setRGB(2, 2, 2); else mo.m.mat.color.setRGB(L, L, L);
    }
    for (const d of H.drops.list) if (d.tx !== undefined) { const k = Math.min(1, dt * 10); d.pos.x += (d.tx - d.pos.x) * k; d.pos.y += (d.ty - d.pos.y) * k; d.pos.z += (d.tz - d.pos.z) * k; d.mesh.rotation.y += dt * 2; const L = H.lightAt(d.pos.x, d.pos.y + 0.2, d.pos.z); d.mesh.material.color.setRGB(L, L, L); }
  }

  /* ------------------------------ messages ------------------------------ */
  function onMsg(m) {
    if (m.t === 'hello') {
      if (S.role === 'host') { S.linked = true; onGuestJoined(); }
      return;
    }
    if (S.role === 'host') return hostMsg(m);
    return guestMsg(m);
  }
  function onGuestJoined() {
    const re = S.guestSeen; S.guestSeen = true;
    if (H.G && H.G.playing && H.world) sendWorld(); // else sent when the host's world finishes loading
    banner(re ? 'RILEY REJOINED!' : 'RILEY JOINED!', 3); H.toast(re ? 'RILEY IS BACK!' : 'RILEY JOINED!', 'big');
    hud();
  }
  function hostMsg(m) {
    const w = H.world, G = H.G;
    if (m.t === 'me') { if (S.other) pushPose(S.other, m.p, performance.now()); S.guestPose = m.p; return; }
    if (m.t === 'prof') { S.saved = m.p; return; }
    if (m.t === 'bye') { return; }
    if (!w || !G) return;
    if (m.t === 'act') {
      if (m.k === 'brk') {
        const cur = w.get(m.x, m.y, m.z);
        if (cur !== m.was) { Net.send({ t: 'ed', e: [[H.idx(m.x, m.y, m.z), cur]] }); return; } // conflict: host wins, correct the guest
        H.breakRemote(m.x, m.y, m.z, !!m.hv);
        flushEdits();
      } else if (m.k === 'plc') {
        const cur = w.get(m.x, m.y, m.z);
        const free = !cur || cur === B.WATER || (BLOCKS[cur] && BLOCKS[cur].replaceable);
        const blocked = SOLID[m.id] && S.other && H.aabbHitsCell({ pos: S.other.pos, w: 0.3, h: 1.8 }, m.x, m.y, m.z);
        if (!free || blocked) { Net.send({ t: 'ed', e: [[H.idx(m.x, m.y, m.z), cur]], refund: !free || blocked ? m.id : 0 }); return; }
        S.applying = false; w.set(m.x, m.y, m.z, m.id);
        if (m.id === B.TABLE) G.qc.tablePlaced = 1; if (m.id === B.FURNACE) G.qc.furnacePlaced = 1;
        H.Audio.place('dirt'); flushEdits(); H.questCheck();
      } else if (m.k === 'bcn') {
        let cur = w.get(m.x, m.y, m.z);
        if (cur !== B.BEACON) { // the guest's placement may still be in flight or lost a race: accept it if the spot is free
          const free = !cur || cur === B.WATER || (BLOCKS[cur] && BLOCKS[cur].replaceable);
          if (!free) { Net.send({ t: 'ed', e: [[H.idx(m.x, m.y, m.z), cur]] }); return; }
          w.set(m.x, m.y, m.z, B.BEACON); flushEdits();
        }
        if (S.mode === 'race') { if (skyOpen(m.x, m.y, m.z)) raceWin('g', 'lit their own Beacon'); }
        else if (skyOpen(m.x, m.y, m.z)) coopWin('g');
      } else if (m.k === 'hit') {
        const mo = G.mobs.find(x => x.id === m.id); if (mo) H.hurtMob(mo, Math.min(15, m.d), S.other ? S.other.pos : null, true);
      } else if (m.k === 'drop') {
        const d = spawnDropAt(m.id, m.n, m.x, m.y, m.z, 'g', 1.5); d.vel.set(m.dx, m.dy, m.dz);
      } else if (m.k === 'take') {
        // guest picked up a drop on its own screen; remove it on the host (host is the owner of drops)
        for (let i = H.drops.list.length - 1; i >= 0; i--) { const d = H.drops.list[i]; if (d.nid === m.nid) { H.scene.remove(d.mesh); d.mesh.material.dispose(); H.drops.list.splice(i, 1); } }
      } else if (m.k === 'got') {
        if (S.mode === 'race' && m.id === I.DIAMOND) { S.got.g += m.n; }
      } else if (m.k === 'craft') {
        if (m.out === B.BEACON) S.guestQc.beaconCrafted = 1; if (m.out === B.TORCH) S.guestQc.torches = 1; if (m.out === I.IRON) S.guestQc.iron = (S.guestQc.iron || 0) + 1;
      } else if (m.k === 'qc') {
        S.guestQc = m.qc || {}; S.guestFlags = m.flags || {}; if (S.mode === 'coop') H.questCheck();
      } else if (m.k === 'diam') {
        S.mine.g = Math.max(S.mine.g, m.n | 0); checkRace(); hud();
      } else if (m.k === 'sleep') {
        hostDoSleep();
      }
    }
  }
  function guestMsg(m) {
    if (m.t === 'world') {
      if (H.G && H.G.playing && H.world && H.world.seed === m.seed) { applyWorld(m, true); }
      else { S.pendingWorld = m; S.mode = m.mode; startGuestWorld(m); }
      return;
    }
    if (!H.G || !H.G.playing || !H.world) return; // still loading the world: everything else waits for the next snapshot
    if (m.t === 'ed') { applyEdits(m.e); if (m.refund) { H.give(m.refund, 1, true); H.tip('That spot was already taken.', 2); } return; }
    if (m.t === 'sn') { if (S.other && m.h) { /* pose */ } guestSnapshot(m); return; }
    if (m.t === 'got') { H.give(m.id, m.n); H.Audio.pickup(); if (S.mode === 'race' && m.id === I.DIAMOND) { S.got.g += m.n; hud(); } return; }
    if (m.t === 'ev') {
      if (m.k === 'over') { if (!S.over) { S.over = m.w; showEnd(m.w, m.why); } }
      else if (m.k === 'sleep') { H.guestSleepFx(m.day); }
      else if (m.k === 'toast') H.toast(m.s);
      else if (m.k === 'hurt') H.hurtPlayer(m.n, m.why);
      else if (m.k === 'diam') { S.mine.g = Math.max(S.mine.g, m.n | 0); hud(); }
      return;
    }
  }
  function skyOpen(x, y, z) { for (let yy = y + 1; yy < H.SY; yy++) { const v = H.world.get(x, yy, z); if (SOLID[v] && BLOCKS[v].opaque || BLOCKS[v].leaves) return false; } return true; }

  async function startGuestWorld(m) {
    $('mpJoinStat').textContent = 'LOADING THE WORLD…';
    await H.startGame('quest', { seed: m.seed, diff: m.diff, mp: true });
  }
  function applyWorld(m, rejoin) {
    const w = H.world;
    S.mode = m.mode;
    S.applying = true; for (const [i, id] of m.edits) { const x = i % H.SX, z = ((i / H.SX) | 0) % H.SZ, y = (i / (H.SX * H.SZ)) | 0; w.set(x, y, z, id); } S.applying = false;
    H.G.time = m.time; H.G.day = m.day;
    if (m.beacon) { H.G.beacon = m.beacon; H.beam.position.set(m.beacon[0] + 0.5, m.beacon[1] + 1, m.beacon[2] + 0.5); H.beam.visible = true; }
    if (m.race) { S.mine = { ...m.race }; }
    if (!rejoin) {
      if (m.saved && m.saved.p) { H.player.pos.set(m.saved.p[0], m.saved.p[1], m.saved.p[2]); H.player.yaw = m.saved.p[3]; if (m.saved.inv) { H.G.inv = m.saved.inv; H.renderHotbar(); } if (m.saved.hp) H.player.hp = m.saved.hp; }
      else { const sp = m.spawn || H.G.spawn; H.player.pos.set(sp.x + 1.5, sp.y + 0.01, sp.z + 1.5); }
    }
    if (m.snap) guestSnapshot(m.snap);
    S.linked = true; banner(rejoin ? 'REJOINED JAXON\'S WORLD!' : 'YOU JOINED JAXON\'S WORLD!', 3);
    H.tip(S.mode === 'race' ? 'DIAMOND RACE! First to mine 5 diamonds, or to place a Beacon, wins.' : 'CO-OP QUEST! Build and light the Beacon together with Jaxon.', 6);
    hud();
  }

  /* ------------------------------ connection status ------------------------------ */
  function onClose(who) {
    if (!S.on) return;
    S.linked = false;
    if (S.role === 'host') {
      if (S.guestPose) S.saved = Object.assign(S.saved || {}, { p: S.guestPose });
      S.guestPose = null; if (S.other) S.other.buf = []; // stale pose must not attract mobs / damage
      showOther(false); banner('RILEY DISCONNECTED — KEEP PLAYING! Riley can pick JOIN to come back.', 6);
      Net.reopen();
    } else {
      banner('DISCONNECTED FROM JAXON', 4);
      $('mpJoinStat').textContent = 'DISCONNECTED FROM JAXON\'S GAME.';
      H.show('mpJoin');
    }
    hud();
  }

  /* ------------------------------ per-frame ------------------------------ */
  function tick(dt) {
    if (!S.on) return;
    const G = H.G;
    if (S.bannerT > 0) { S.bannerT -= dt; if (S.bannerT <= 0) $('mpBan').classList.remove('on'); }
    updateAvatar(dt);
    if (!G || !G.playing) return;
    if (S.role === 'host') {
      if (S.linked) {
        S.tEd += dt; if (S.tEd > 0.08) { S.tEd = 0; flushEdits(); }
        S.tSnap += dt; if (S.tSnap > 0.12) { S.tSnap = 0; Net.sendFast(hostSnapshot()); }
      }
    } else {
      guestInterp(dt);
      if (S.linked) {
        S.tSend += dt; if (S.tSend > 0.08) { S.tSend = 0; Net.sendFast({ t: 'me', p: myPose() }); }
        S.tQc += dt; if (S.tQc > 1.0) { S.tQc = 0; trackSelf(G); Net.send({ t: 'act', k: 'qc', qc: S.selfQc, flags: guestFlags() }); Net.send({ t: 'prof', p: guestProfile() }); }
      }
    }
  }
  function guestProfile() { const p = H.player; return { p: [r2(p.pos.x), r2(p.pos.y), r2(p.pos.z), r2(p.yaw)], inv: H.G.inv, hp: p.hp }; }

  /* ------------------------------ HUD ------------------------------ */
  function banner(txt, secs) { const b = $('mpBan'); b.textContent = txt; b.classList.add('on'); S.bannerT = secs; }
  function hud() {
    const el = $('mpHud'); if (!el) return;
    if (!S.on || !H.G || !H.G.playing) { el.classList.remove('on'); return; }
    el.classList.add('on');
    const link = S.linked ? '🟢' : S.role === 'host' ? '🟡 waiting for Riley' : '🔴 offline';
    let line2 = '';
    if (S.mode === 'race') line2 = `💎 JAXON ${S.mine.h}/5 · RILEY ${S.mine.g}/5`;
    else line2 = '🤝 CO-OP QUEST';
    const dist = S.linked && S.other && S.other.buf.length ? ` · ${otherName()} ${Math.round(S.other.pos.distanceTo(H.player.pos))}m` : '';
    el.innerHTML = `<div>${S.mode === 'race' ? 'DIAMOND RACE' : 'CO-OP'} · YOU: <span class="${me() === 'h' ? 'p1' : 'p2'}">${myName()}</span> ${link}</div><div>${line2}${dist}</div>`;
  }

  /* ------------------------------ menus ------------------------------ */
  const MSG_WAIT = 'OPENING THE LINE…';
  function refreshHostPanel() {
    const st = Net.st; let txt = MSG_WAIT;
    if (st.status === 'waiting') txt = 'WAITING FOR RILEY TO JOIN…';
    else if (st.status === 'connected') txt = 'RILEY CONNECTED!';
    else if (st.status === 'error') txt = st.error;
    $('mpHostStat').textContent = txt;
    $('mpHostCode').textContent = st.code || '';
  }
  function refreshJoinPanel() {
    const st = Net.st; let txt = 'LOOKING FOR A GAME IN PROGRESS…';
    if (st.status === 'connecting') txt = 'CONNECTING…';
    else if (st.status === 'connected') txt = 'CONNECTED! LOADING THE WORLD…';
    else if (st.status === 'nogame') txt = 'NO TWO-PLAYER GAME IS WAITING. ASK JAXON TO PICK TWO-PLAYER (ONLINE) FIRST, THEN SEARCH AGAIN.';
    else if (st.status === 'error') txt = st.error;
    $('mpJoinStat').textContent = txt;
  }
  setInterval(() => { if ($('mpHost').classList.contains('on')) refreshHostPanel(); if ($('mpJoin').classList.contains('on')) refreshJoinPanel(); if (S.on) hud(); }, 500);

  function setupAvatarFor() {
    if (S.other) { H.scene.remove(S.other.m.root); S.other = null; }
    S.other = makeAvatar(S.role === 'host' ? 'riley' : 'jaxon'); S.other.m.root.visible = false;
  }

  function hostStart(mode) {
    S.on = true; S.role = 'host'; S.mode = mode; S.linked = false; S.guestSeen = false; S.worldSent = false; S.saved = null; S.over = null; S.mine = { h: 0, g: 0 }; S.got = { h: 0, g: 0 }; S.guestQc = {};
    Net.host(); setupAvatarFor();
    H.show('mpHost'); $('mpHostTitle').textContent = mode === 'race' ? 'TWO-PLAYER · DIAMOND RACE' : 'TWO-PLAYER · CO-OP QUEST'; refreshHostPanel();
  }
  async function hostPlay() {
    H.show('loading');
    await H.startGame('quest', { diff: H.diff(), mp: true });
    banner(S.linked ? 'RILEY IS HERE!' : 'WAITING FOR RILEY — KEEP PLAYING!', 5); hud();
  }
  function joinStart() {
    S.on = true; S.role = 'guest'; S.linked = false; S.over = null; S.pendingWorld = null;
    Net.joinAny(); setupAvatarFor();
    H.show('mpJoin'); refreshJoinPanel();
  }
  function leaveSession() {
    if (!S.on) return;
    if (S.role === 'guest' && S.linked) { try { Net.send({ t: 'prof', p: guestProfile() }); } catch (e) {} }
    Net.leave();
    if (S.other) { H.scene.remove(S.other.m.root); S.other = null; }
    for (const mo of S.mobs.values()) H.removeMob(mo); S.mobs.clear();
    Object.assign(S, { on: false, role: null, linked: false, guestSeen: false, worldSent: false, pendingWorld: null, saved: null, over: null });
    $('mpHud').classList.remove('on'); $('mpBan').classList.remove('on'); $('tDrop').classList.add('hide');
  }

  if (Net) {
    Net.onMessage = onMsg;
    Net.onClose = onClose;
  }

  $('bTwo').onclick = () => { H.Audio.init(); H.Audio.click(); H.show('mpMode'); };
  $('bModeBack').onclick = () => H.show('title');
  $('bCoop').onclick = () => { H.Audio.init(); hostStart('coop'); };
  $('bRace').onclick = () => { H.Audio.init(); hostStart('race'); };
  $('mpHostPlay').onclick = () => { H.Audio.init(); hostPlay(); };
  $('mpHostCancel').onclick = () => { leaveSession(); H.show('title'); };
  $('bJoin').onclick = () => { H.Audio.init(); H.Audio.click(); joinStart(); };
  $('mpJoinRetry').onclick = () => { Net.joinAny(); refreshJoinPanel(); };
  $('mpJoinCode').onclick = () => { const c = $('mpCode').value.trim().toUpperCase(); if (c.length === 5) { Net.join(c); refreshJoinPanel(); } };
  $('mpJoinCancel').onclick = () => { leaveSession(); H.toTitle(); };
  $('mpEndKeep').onclick = () => { H.show(null); H.G.paused = false; };
  $('mpEndTitleBtn').onclick = () => { leaveSession(); H.toTitle(); };

  /* guest world ready: apply pending world */
  function onGameStarted() {
    if (!S.on) return;
    $('tDrop').classList.remove('hide');
    if (S.role === 'guest' && S.pendingWorld) { const m = S.pendingWorld; S.pendingWorld = null; applyWorld(m, false); }
    if (S.role === 'host' && S.linked && !S.worldSent) sendWorld();
    setupAvatarFor();
    hud();
  }

  return {
    S, tick, onEdit, localBreak, localPlace, localBeacon, localMobHit, localCraft, onDropSpawn, dropHeld, guestMinedDiamond, guestPos, hurtGuest, guestWantsSleep, fairRespawn, dropPicker, remoteGotDrop, localGotDrop,
    onGameStarted, leaveSession, hud, banner, hostQuestState, coopWin, raceBeacon, checkRace, questOverride, renderQuestPanel, sharedFlags,
    get active() { return S.on; }, get role() { return S.role; }, get isGuest() { return S.on && S.role === 'guest'; }, get isHost() { return S.on && S.role === 'host'; },
    get linked() { return S.linked; }, get mode() { return S.mode; },
    twoPlayers: () => S.on && S.linked,
    me, otherKey, myName,
  };
}
