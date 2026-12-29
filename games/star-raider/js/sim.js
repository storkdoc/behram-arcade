/* ==========================================================================
   STAR RAIDER — sim.js : the rules. No rendering, no DOM (runs in node tests).
   Two layers:
     STRATEGIC  a 16 x 8 galactic chart. Vrell fleets move sector to sector in
                real time toward your starbases, take siege positions on the four
                sides of a base and destroy it if left alone long enough. Hunter
                fleets chase you, heavy fleets call reinforcements.
     TACTICAL   every sector a player is in becomes a live 3D battle: darters
                (evasive dogfighters), lancers (flankers) and hives (shielded
                carriers) with dodgeable plasma. Photon torpedoes, lock-on,
                shields, energy, subsystem damage, docking, hyperwarp with drift.
   The host runs stepWorld for every player. Each pilot's own ship motion
   (steering, throttle, the hyperwarp marker) is stepPilot, which a guest also
   runs locally for its own ship (client-owned pose, host-owned everything else).
   ========================================================================== */
(function (root) {
  'use strict';
  const W = 16, H = 8;
  const SPEED = [0, 3, 6, 10, 16, 24, 34, 46, 60, 74];
  const DRAIN = [0, 0.6, 1.0, 1.5, 2.2, 3.0, 4.0, 5.5, 7.5, 9.5];
  const DIFFS = ['NOVICE', 'PILOT', 'WARRIOR', 'COMMANDER'];
  const SYS = ['P', 'E', 'S', 'C', 'L', 'R'];
  const SYSNAME = { P: 'PHOTONS', E: 'ENGINES', S: 'SHIELDS', C: 'COMPUTER', L: 'LONG-RANGE SCAN', R: 'SUBSPACE RADIO' };
  const KIND = {
    darter: { name: 'DARTER', hp: 1, shield: 0, r: 3.6, speed: 50, turn: 2.3, pts: 10 },
    lancer: { name: 'LANCER', hp: 2, shield: 0, r: 5.5, speed: 33, turn: 1.15, pts: 25 },
    hive: { name: 'HIVE', hp: 3, shield: 4, r: 11, speed: 13, turn: 0.45, pts: 60 },
    rival: { name: 'ENEMY FLAGSHIP', hp: 1, shield: 0, r: 3.4, speed: 74, turn: 1.6, pts: 0 },
  };
  const BASE_POS = [0, -18, -260];
  const RANKS = ['GALACTIC FRY COOK', 'ASTEROID JANITOR', 'GARBAGE BARGE PILOT', 'SPACE CADET', 'COMET CHASER', 'ENSIGN', 'WINGMAN', 'LIEUTENANT', 'ACE', 'STARSHIP CAPTAIN', 'FLEET COMMANDER', 'STAR COMMANDER'];
  const RANK_CAP = [6, 8, 10, 11];
  // per difficulty
  const DCFG = [
    { fleets: [3, 4, 1], bases: 4, move: 1.6, need: 4, siege: 95, plasmaV: 70, aimErr: 0.16, fireMul: 1.6, home: 0, drift: 0, hitE: 90, bareE: 600, bareSys: 2, bareKill: 0, hunters: 0, rescue: 2 },
    { fleets: [3, 4, 1], bases: 4, move: 1.4, need: 3, siege: 85, plasmaV: 82, aimErr: 0.13, fireMul: 1.4, home: 0.1, drift: 0.12, hitE: 88, bareE: 900, bareSys: 3, bareKill: 0.1, leakE: 480, leakSys: 1, hunters: 1, rescue: 1 },
    { fleets: [3, 4, 2], bases: 3, move: 1.0, need: 3, siege: 70, plasmaV: 95, aimErr: 0.06, fireMul: 1.0, home: 0.25, drift: 0.24, hitE: 150, bareE: 1200, bareSys: 3, bareKill: 0.35, hunters: 2 },
    { fleets: [3, 4, 3], bases: 3, move: 0.85, need: 3, siege: 62, plasmaV: 104, aimErr: 0.045, fireMul: 0.9, home: 0.38, drift: 0.38, hitE: 180, bareE: 1500, bareSys: 3, bareKill: 0.5, leakE: 1000, leakSys: 1, sysHit: 0.08, hunters: 3 },
  ];
  const MISSIONS = {
    campaign: { name: 'CAMPAIGN', desc: 'Destroy every Vrell fleet before they take your starbases.' },
    laststand: { name: 'LAST STAND', desc: 'One starbase, waves of fleets. Hold out as long as you can.' },
    blitz: { name: 'BLITZ', desc: 'Faster Vrell fleets, quicker sieges and only 6000 energy units.' },
  };

  /* ---------- tiny math ---------- */
  const V = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    len: a => Math.hypot(a[0], a[1], a[2]), dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
    norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    madd: (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
  };
  const Q = {
    mul: (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]],
    axis: (ax, ang) => { const s = Math.sin(ang / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(ang / 2)]; },
    rot: (q, v) => { const [x, y, z, w] = q; const ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
      return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x]; },
    norm: q => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; },
  };
  const fwdOf = q => Q.rot(q, [0, 0, -1]), upOf = q => Q.rot(q, [0, 1, 0]), rightOf = q => Q.rot(q, [1, 0, 0]);
  /** rotate unit vector a toward unit vector b by at most ang radians */
  function turnToward(a, b, ang) {
    const d = Math.max(-1, Math.min(1, V.dot(a, b))), th = Math.acos(d);
    if (th <= ang || th < 1e-5) return b.slice();
    let ax = V.cross(a, b); if (V.len(ax) < 1e-6) ax = Math.abs(a[1]) < 0.9 ? V.cross(a, [0, 1, 0]) : V.cross(a, [1, 0, 0]);
    return V.norm(Q.rot(Q.axis(V.norm(ax), ang), a));
  }
  function rng(seed) { let s = seed >>> 0 || 1; const f = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; f.r = (a, b) => a + f() * (b - a); f.i = n => Math.floor(f() * n); return f; }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const key = (x, y) => y * W + x;
  const cheb = (ax, ay, bx, by) => Math.max(Math.abs(ax - bx), Math.abs(ay - by));
  const man = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);

  /* ---------- new game ---------- */
  function newGame(o = {}) {
    if (o.mode === 'war') return newWar(o);
    const diff = clamp(o.diff | 0, 0, 3), seed = (o.seed >>> 0) || 1, R = rng(seed), mission = MISSIONS[o.mission] ? o.mission : 'campaign';
    const C = Object.assign({}, DCFG[diff]);
    const G = { diff, seed, mission, C, R, t: 0, W, H, nextId: 1, bases: [], fleets: [], players: [], ships: [], shots: [], ev: [], msgs: [], over: null,
      wave: 0, waveT: 0, stats: { killPts: 0, kills: { darter: 0, lancer: 0, hive: 0 }, basesLost: 0, energyUsed: 0, deaths: 0, warps: 0, docks: 0 }, galSeq: 0 };
    if (mission === 'blitz') { C.move *= 0.7; C.siege *= 0.85; }
    // starbases, spread out
    const nb = mission === 'laststand' ? 1 : C.bases;
    let guard = 0;
    while (G.bases.length < nb && guard++ < 5000) {
      const x = mission === 'laststand' ? 7 : 1 + R.i(W - 2), y = mission === 'laststand' ? 4 : 1 + R.i(H - 2);
      if (G.bases.some(b => cheb(b.x, b.y, x, y) < 4)) continue;
      G.bases.push({ id: G.nextId++, x, y, alive: true, siege: 0, alert: 0, hp: 1 });
    }
    // fleets
    if (mission === 'laststand') { spawnWave(G); }
    else {
      const comp = [['patrol', C.fleets[0]], ['strike', C.fleets[1]], ['heavy', C.fleets[2]]];
      let hunters = C.hunters;
      for (const [type, n] of comp) for (let i = 0; i < n; i++) {
        let x, y, g2 = 0;
        do { x = R.i(W); y = R.i(H); g2++; } while (g2 < 3000 && (G.bases.some(b => cheb(b.x, b.y, x, y) < 3) || G.fleets.some(f => f.x === x && f.y === y) || cheb(x, y, G.bases[0].x, G.bases[0].y) < 4 || G.bases.some(b => cheb(b.x, b.y, x, y) < 4 - (mission === 'blitz' ? 1 : 0))));
        const f = makeFleet(G, type, x, y); if (type === 'patrol' && hunters > 0) { f.role = 'hunter'; hunters--; } G.fleets.push(f);
      }
    }
    if (mission === 'blitz') G.energyMax = 6000;
    return G;
  }
  function makeFleet(G, type, x, y) {
    const R = G.R;
    const f = { id: G.nextId++, type, x, y, px: x, py: y, mt: 0, d: 0, h: 0, l: 0, role: 'raider', goal: null, slotOf: 0, moveT: 0, engaged: false, call: null };
    if (type === 'patrol') f.d = 2 + R.i(2);
    else if (type === 'strike') { f.d = 2 + R.i(2); f.l = 1 + (R() < 0.3 ? 1 : 0); }
    else { f.h = 1; f.d = 2; f.l = 1; f.role = 'siege'; }
    f.moveT = interval(G, f) * (0.4 + R() * 0.8);
    return f;
  }
  function spawnWave(G) {
    G.wave++;
    const n = 2 + G.wave, R = G.R, b = G.bases[0];
    for (let i = 0; i < n; i++) {
      const edge = R.i(4); let x = edge === 0 ? 0 : edge === 1 ? W - 1 : R.i(W), y = edge === 2 ? 0 : edge === 3 ? H - 1 : R.i(H);
      if (G.fleets.some(f => f.x === x && f.y === y) || (b && cheb(b.x, b.y, x, y) < 3)) { x = R.i(2) ? 0 : W - 1; y = R.i(H); }
      const type = G.wave > 2 && i === 0 ? 'heavy' : i % 2 ? 'strike' : 'patrol';
      const f = makeFleet(G, type, x, y); if (G.wave > 1 && i === n - 1) f.role = 'hunter';
      if (G.wave > 3) f.d++;
      G.fleets.push(f);
    }
    G.waveT = 0; msg(G, 'WAVE ' + G.wave + ': ' + n + ' VRELL FLEETS INBOUND', 'alert');
  }
  const interval = (G, f) => (f.h ? 15 : f.l ? 10.5 : 7.5) * G.C.move;

  /* ---------- players ---------- */
  function addPlayer(G, idx, at) {
    const b = at || G.bases.find(b => b.alive) || { x: 7, y: 4 };
    const p = { idx, sx: b.x, sy: b.y, pos: [0, 0, 40], q: [0, 0, 0, 1], speed: 0, thr: 0, energy: G.energyMax || 9999, emax: G.energyMax || 9999,
      shields: false, comp: true, dmg: { P: 0, E: 0, S: 0, C: 0, L: 0, R: 0 }, alive: true, kills: 0, cool: 0, side: 0, targetId: 0, lock: false, lockT: 0,
      warp: null, dock: null, respawn: 0, hitT: 0, shieldT: 0, view: 'fore', inTransit: false, track: false, steer: [0, 0], used: 0, redAlert: 0 };
    if (G.war) { p.team = idx; const hb = G.bases.find(b => b.team === idx && b.home) || G.bases.find(b => b.team === idx); p.sx = hb.x; p.sy = hb.y; }
    G.players[idx] = p; return p;
  }
  function msg(G, text, kind = 'info', who = -1) { G.msgs.push({ id: G.nextId++, t: G.t, text, kind, who }); if (G.msgs.length > 40) G.msgs.shift(); }
  function ev(G, o) { o.id = G.nextId++; G.ev.push(o); }
  const sectorKey = p => p.inTransit || !p.alive ? -1 : key(p.sx, p.sy);
  const fleetAt = (G, x, y) => G.fleets.find(f => f.x === x && f.y === y);
  // team: undefined = the Vrell (hostile to every pilot); in WAR mode 0 / 1 for the two sides
  const hostileTo = (a, b) => a === undefined || b === undefined || a !== b;
  const RIVAL = 900000;
  /** everything pilot p can shoot at in its sector: hostile ships plus (WAR) the enemy flagship */
  function hostiles(G, p) {
    const sk = key(p.sx, p.sy), out = G.ships.filter(s => s.sk === sk && hostileTo(s.team, p.team));
    if (G.war) for (const o of G.players) if (o && o !== p && o.alive && !o.inTransit && o.team !== p.team && key(o.sx, o.sy) === sk) out.push({ id: RIVAL + o.idx, kind: 'rival', pos: o.pos, fwd: fwdOf(o.q), speed: o.speed, rival: o });
    return out;
  }
  function findTarget(G, id) { if (id >= RIVAL) { const o = G.players[id - RIVAL]; return o && o.alive && !o.inTransit ? { id, kind: 'rival', pos: o.pos, rival: o } : null; } return G.ships.find(s => s.id === id); }
  const baseAt = (G, x, y) => G.bases.find(b => b.alive && b.x === x && b.y === y);
  const thrCap = p => p.dmg.E >= 2 ? 2 : p.dmg.E >= 1 ? 5 : 9;

  /** hyperwarp cost and duration between sectors */
  function warpCost(G, p, tx, ty) { const d = Math.hypot(tx - p.sx, ty - p.sy); return { d, e: Math.round(d < 0.5 ? 0 : 160 + 110 * d), dur: 2.6 + d * 0.32 }; }

  /* ---------- the pilot's own ship: steering, throttle, hyperwarp (deterministic given input) ---------- */
  // inp: { yaw, pitch (-1..1), roll? , thr (0-9 or null) }
  function stepPilot(G, p, inp, dt) {
    if (!p.alive) return;
    if (inp.thr != null) p.thr = clamp(inp.thr | 0, 0, 9);
    const cap = thrCap(p), thr = Math.min(p.thr, cap);
    if (p.warp) { stepWarp(G, p, inp, dt); return; }
    if (p.dock && p.dock.phase !== 'done') { p.speed = Math.max(0, p.speed - 30 * dt); p.pos = V.madd(p.pos, fwdOf(p.q), p.speed * dt); return; }
    const target = SPEED[thr];
    p.speed += clamp(target - p.speed, -40 * dt, 22 * dt);
    const tr = (p.dmg.E >= 1 ? 1.15 : 1.6) * (p.view === 'aft' ? -1 : 1);
    const yaw = clamp(inp.yaw || 0, -1, 1), pitch = clamp(inp.pitch || 0, -1, 1);
    p.steer = [yaw, pitch];
    // angular momentum: the stick sets a target turn rate, the ship eases into it (~0.12 s) and glides out of it
    const av = p.av || (p.av = [0, 0]), ka = 1 - Math.exp(-8.5 * dt);
    av[0] += (yaw - av[0]) * ka; av[1] += (pitch - av[1]) * ka;
    if (Math.abs(av[0]) < 1e-3 && !yaw) av[0] = 0; if (Math.abs(av[1]) < 1e-3 && !pitch) av[1] = 0;
    if (av[0] || av[1] || inp.roll) {
      // in aft view the stick is mirrored, as in the original: push right, the aft view swings right
      let q = p.q;
      q = Q.mul(q, Q.axis([0, 1, 0], -av[0] * tr * dt));
      q = Q.mul(q, Q.axis([1, 0, 0], av[1] * tr * dt));
      if (inp.roll) q = Q.mul(q, Q.axis([0, 0, 1], -inp.roll * 1.4 * dt));
      p.q = Q.norm(q);
    }
    p.pos = V.madd(p.pos, fwdOf(p.q), p.speed * dt);
  }
  function startWarp(G, p, tx, ty) {
    if (!p.alive || p.warp) return 'busy';
    if (p.dmg.E >= 2) return 'engines';
    if (tx === p.sx && ty === p.sy) return 'here';
    const c = warpCost(G, p, tx, ty); if (p.energy < c.e + 50) return 'energy';
    p.warp = { tx, ty, t: 0, spool: 1.6, dur: c.dur, exit: 0.9, phase: 'spool', m: [0, 0], dv: [0, 0], cost: c.e, d: c.d, land: null, sd: (G.R() * 1e6) | 0 };
    p.dock = null; return 'ok';
  }
  function stepWarp(G, p, inp, dt) {
    const w = p.warp; w.t += dt;
    if (w.phase === 'spool') { p.speed += (SPEED[9] * 1.4 - p.speed) * Math.min(1, dt * 2); if (w.t >= w.spool) { w.phase = 'tunnel'; w.t = 0; } return; }
    if (w.phase === 'tunnel') {
      // the hyperwarp target marker drifts; the pilot steers to keep it centered
      const dr = G.C.drift * (0.6 + w.d / 9);
      if (dr > 0) {
        const s = w.sd, tt = G.t * 0.9 + w.t;
        const nx = Math.sin(tt * 1.3 + s) + Math.sin(tt * 2.9 + s * 1.7) * 0.6, ny = Math.cos(tt * 1.1 + s * 0.3) + Math.sin(tt * 2.3 + s * 2.1) * 0.6;
        w.dv[0] += (nx * dr * 1.4 - w.dv[0]) * Math.min(1, dt * 1.5); w.dv[1] += (ny * dr * 1.4 - w.dv[1]) * Math.min(1, dt * 1.5);
        w.m[0] += w.dv[0] * dt; w.m[1] += w.dv[1] * dt;
      }
      w.m[0] -= clamp(inp.yaw || 0, -1, 1) * 0.75 * dt; w.m[1] -= clamp(inp.pitch || 0, -1, 1) * 0.75 * dt;
      w.m[0] = clamp(w.m[0], -1.2, 1.2); w.m[1] = clamp(w.m[1], -1.2, 1.2);
      if (w.t >= w.dur) {
        const e = Math.hypot(w.m[0], w.m[1]); let lx = w.tx, ly = w.ty;
        if (e > 0.22) { const k = Math.min(3, Math.ceil((e - 0.22) / 0.3)); lx = clamp(Math.round(w.tx + Math.sign(w.m[0]) * Math.min(k, Math.round(Math.abs(w.m[0]) / e * k + 0.3))), 0, W - 1); ly = clamp(Math.round(w.ty - Math.sign(w.m[1]) * Math.min(k, Math.round(Math.abs(w.m[1]) / e * k + 0.3))), 0, H - 1); }
        w.land = [lx, ly]; w.err = e; w.phase = 'exit'; w.t = 0;
        p.sx = lx; p.sy = ly; p.pos = [(G.R() - 0.5) * 20, (G.R() - 0.5) * 10, 40]; p.q = [0, 0, 0, 1];
        p.arrived = (p.arrived || 0) + 1;
      }
      return;
    }
    if (w.phase === 'exit') { p.speed += (SPEED[Math.min(p.thr, thrCap(p))] - p.speed) * Math.min(1, dt * 3); p.pos = V.madd(p.pos, fwdOf(p.q), p.speed * dt); if (w.t >= w.exit) p.warp = null; }
  }

  /* ---------- the host's world step ---------- */
  // inputs[idx]: { yaw, pitch, thr, fire (count), shields (bool), comp (bool), view, warpTo:[x,y], dock (bool), target: 'next'|'near', track }
  function stepWorld(G, inputs, dt, opts = {}) {
    if (G.over) return;
    G.t += dt; G.ev.length = 0;
    const R = G.R, C = G.C;
    if (G.war) for (const p of G.players) if (p && inputs[p.idx] && inputs[p.idx].acts) for (const a of inputs[p.idx].acts) warAct(G, p.team, a);
    for (const p of G.players) if (p) stepPlayerSystems(G, p, inputs[p.idx] || {}, dt, opts.remote && opts.remote[p.idx]);
    if (G.war) stepWar(G, dt); else stepGalaxy(G, dt);
    stepShips(G, dt);
    stepShots(G, dt);
    // game end
    if (!G.over && !G.war) {
      const alivePl = G.players.filter(p => p && (p.alive || p.respawn > 0));
      if (G.mission !== 'laststand' && G.fleets.length === 0 && G.ships.length === 0) end(G, true, 'ALL VRELL FLEETS DESTROYED');
      else if (!G.bases.some(b => b.alive)) end(G, false, 'ALL STARBASES DESTROYED');
      else if (alivePl.length === 0) end(G, false, G.lastDeath || 'SHIP DESTROYED');
    }
  }
  function stepPlayerSystems(G, p, inp, dt, remote) {
    if (!p.alive) {
      if (p.respawn > 0) { p.respawn -= dt; if (p.respawn <= 0) respawn(G, p); }
      return;
    }
    if (!remote) stepPilot(G, p, inp, dt);
    else if (inp.pose) { // guest-owned ship pose
      const o = inp.pose; p.pos = o.pos; p.q = o.q; p.speed = o.speed; p.view = o.view || p.view; if (o.thr != null) p.thr = o.thr;
      if (o.warp && !p.inTransit) { p.inTransit = true; p.warpRemote = o.warp; }
    }
    if (p.spawnT > 0) p.spawnT = p.inTransit ? 0 : Math.max(0, p.spawnT - dt);
    p.hitT = Math.max(0, p.hitT - dt); p.shieldT = Math.max(0, p.shieldT - dt); p.cool = Math.max(0, p.cool - dt);
    if (inp.view) p.view = inp.view;
    if (inp.shields != null) p.shields = !!inp.shields;
    if (inp.comp != null) p.comp = !!inp.comp;
    if (inp.track != null) p.track = !!inp.track;
    // warp request
    if (inp.warpTo && !remote) { const r = startWarp(G, p, inp.warpTo[0], inp.warpTo[1]); p.lastWarp = r; if (r === 'ok') { use(G, p, p.warp.cost); G.stats.warps++; ev(G, { e: 'warp', p: p.idx }); } }
    if (remote && inp.warpStart) { const c = warpCost(G, p, inp.warpStart[0], inp.warpStart[1]); use(G, p, c.e); G.stats.warps++; p.inTransit = true; p.dock = null; }
    if (remote && inp.arrive) { p.inTransit = false; p.sx = inp.arrive[0]; p.sy = inp.arrive[1]; arriveSector(G, p); }
    if (!remote && p.warp) p.inTransit = p.warp.phase !== 'exit';
    if (!remote && p.arrived !== p._arrSeen) { p._arrSeen = p.arrived; if (p.arrived) arriveSector(G, p); }
    // energy
    const thr = Math.min(p.thr, thrCap(p));
    let drain = 0.8 + DRAIN[p.inTransit ? 0 : thr] + (p.shields && p.dmg.S < 2 ? 2.5 : 0) + (p.comp && p.dmg.C < 2 ? 0.6 : 0);
    use(G, p, drain * dt);
    if (p.energy <= 0) { p.energy = 0; kill(G, p, 'ENERGY EXHAUSTED'); return; }
    if (p.inTransit) { p.lock = false; return; }
    // targeting: the nearest ship near the crosshair, else the nearest in the view hemisphere
    const sk = sectorKey(p), dir = viewDir(p);
    let best = null, bs = 1e9, cur = null;
    for (const s of hostiles(G, p)) {
      const rel = V.sub(s.pos, p.pos), d = V.len(rel), c = V.dot(rel, dir) / (d || 1);
      if (s.id === p.targetId) cur = { s, d, c };
      if (c < 0.05) continue;
      const score = d * (1.6 - c) * (c > 0.995 ? 0.3 : 1);
      if (score < bs) { bs = score; best = s; }
    }
    if (inp.target === 'next') { const list = hostiles(G, p).sort((a, b) => V.dist(a.pos, p.pos) - V.dist(b.pos, p.pos)); if (list.length) { const i = list.findIndex(s => s.id === p.targetId); p.targetId = list[(i + 1) % list.length].id; p.manualT = 4; } }
    p.manualT = Math.max(0, (p.manualT || 0) - dt);
    if (!(p.manualT > 0 && cur) && !(p.track && cur)) p.targetId = best ? best.id : 0;
    const tg = findTarget(G, p.targetId);
    const wasLock = p.lock;
    p.lock = false;
    if (tg && p.comp && p.dmg.C < 1) { const rel = V.sub(tg.pos, p.pos), d = V.len(rel); if (d < 240 && V.dot(rel, dir) / d > Math.cos(0.075)) p.lock = true; }
    if (p.lock && !wasLock) ev(G, { e: 'lock', p: p.idx });
    // tracking computer: keep the target in view by switching fore / aft automatically
    if (p.track && tg && !remote) { const rel = V.sub(tg.pos, p.pos), f = fwdOf(p.q); const want = V.dot(rel, f) < -0.2 * V.len(rel) ? 'aft' : 'fore'; if (p.view !== want && (p.view === 'fore' || p.view === 'aft')) { p.view = want; ev(G, { e: 'trackflip', p: p.idx }); } }
    // fire torpedoes
    let n = inp.fire | 0;
    while (n-- > 0) fire(G, p, inp.fireAt);
    // red alert when enemies are in the sector
    const hostile = hostiles(G, p).length > 0;
    if (hostile && !p.redAlert) { p.redAlert = 1; ev(G, { e: 'redalert', p: p.idx }); }
    if (!hostile) p.redAlert = 0;
    // docking
    let base = baseAt(G, p.sx, p.sy); if (base && G.war && base.team !== p.team) base = null;
    if (base && !p.dock) {
      const rel = V.sub(BASE_POS, p.pos), d = V.len(rel), f = fwdOf(p.q);
      p.canDock = d < 95 && V.dot(rel, f) / d > 0.9;
      if (p.canDock && (p.speed < 0.8 || inp.dock)) { p.dock = { t: 0, phase: 'orbit' }; p.thr = 0; ev(G, { e: 'orbit', p: p.idx }); msg(G, 'ORBIT ESTABLISHED', 'good', p.idx); }
    } else if (!base) p.canDock = false;
    if (p.dock) {
      const D = p.dock; D.t += dt;
      if (D.phase === 'orbit' && D.t > 1.2) { D.phase = 'drone'; D.t = 0; ev(G, { e: 'drone', p: p.idx }); }
      else if (D.phase === 'drone' && D.t > 5.5) {
        D.phase = 'done'; D.t = 0; p.energy = p.emax; for (const k of SYS) p.dmg[k] = 0; G.stats.docks++;
        ev(G, { e: 'docked', p: p.idx }); msg(G, 'TRANSFER COMPLETE · ENERGY FULL · ALL SYSTEMS REPAIRED', 'good', p.idx);
      } else if (D.phase === 'done' && (p.thr > 0 || D.t > 3)) p.dock = null;
      if (D.phase !== 'done' && (p.thr > 0 || !base)) { if (D.phase === 'drone') msg(G, 'DOCKING ABORTED', 'warn', p.idx); p.dock = null; }
    }
  }
  const viewDir = p => { const f = fwdOf(p.q); return p.view === 'aft' ? V.mul(f, -1) : f; };
  function use(G, p, e) { p.energy -= e; p.used += e; G.stats.energyUsed += e; }
  function fire(G, p, at) {
    if (p.dmg.P >= 2) { ev(G, { e: 'dry', p: p.idx }); return; }
    if (p.cool > 0) return;
    const mine = G.shots.filter(s => s.own === p.idx).length; if (mine >= (p.dmg.P ? 2 : 4)) return;
    if (p.energy < 20) return;
    const pose = at || p, q = pose.q, f = fwdOf(q), aft = (at ? at.view : p.view) === 'aft', dir = aft ? V.mul(f, -1) : f;
    p.side = p.dmg.P ? 0 : 1 - p.side;
    const r = rightOf(q), u = upOf(q), sx = (p.side ? 1 : -1) * 1.8 * (aft ? -1 : 1);
    const pos = V.add(V.add(pose.pos, V.mul(r, sx)), V.add(V.mul(u, -0.9), V.mul(dir, 2)));
    const sp = 190 + (aft ? -1 : 1) * V.dot(dir, f) * (pose.speed || 0);
    const s = { id: G.nextId++, own: p.idx, sk: key(p.sx, p.sy), pos, vel: V.mul(dir, Math.max(120, sp)), life: 1.5, tgt: p.lock ? p.targetId : 0, kind: 'torp', side: p.side };
    G.shots.push(s); p.spawnT = 0; p.cool = p.dmg.P ? 0.6 : 0.26; use(G, p, 8);
    ev(G, { e: 'torp', p: p.idx, side: p.side, aft });
  }
  function kill(G, p, why) {
    if (!p.alive) return;
    // Day 4 (2026-10-31): Novice (2) / Pilot (1) EMERGENCY RESERVE. A solo pilot who would die to energy exhaustion or a
    // shields-down hit is pulled back once: 2500 energy, shields patched to "damaged", -50 rating each. Casual players
    // get a second chance to learn docking; the rank still shows it. Warrior / Commander / WAR / co-op unchanged.
    if (!G.war && (G.C.rescue || 0) > (G.stats.rescues || 0) && G.players.filter(Boolean).length <= 1 && (why === 'ENERGY EXHAUSTED' || why === 'HIT WITH SHIELDS DOWN')) {
      G.stats.rescues = (G.stats.rescues || 0) + 1;
      p.energy = Math.max(p.energy, 2500); if (p.dmg.S >= 2) p.dmg.S = 1; p.shields = true; p.hitT = 1.5;
      const left = G.C.rescue - G.stats.rescues;
      msg(G, 'EMERGENCY RESERVE ENGAGED · ' + (left ? left + ' MORE LEFT' : 'LAST ONE') + ' · DOCK AT A STARBASE', 'alert', p.idx);
      ev(G, { e: 'rescue', p: p.idx, why, left });
      return;
    }
    p.alive = false; p.spawnT = 0; p.warp = null; p.dock = null; p.lock = false; p.inTransit = false; G.stats.deaths++;
    ev(G, { e: 'pdead', p: p.idx, pos: p.pos, sk: key(p.sx, p.sy), why }); G.lastDeath = why;
    if (G.war) { warDeath(G, p); return; }
    const coop = G.players.filter(Boolean).length > 1;
    if (coop && G.bases.some(b => b.alive)) { p.respawn = 9; msg(G, 'PILOT ' + (p.idx + 1) + ' LOST · NEW SHIP IN 9 SECONDS', 'alert'); }
  }
  // 2026-12-29: respawn at the safest friendly starbase, away from the sector where the pilot was destroyed.
  // Previously the base was random, so a new ship could appear right beside the enemy that had just killed it.
  function respawnRisk(G, p, b) {
    const sk = key(b.x, b.y), hostileFleet = f => G.war ? f.team !== p.team && !f.decoy : true;
    let danger = 0;
    for (const f of G.fleets) if (f.x === b.x && f.y === b.y && hostileFleet(f)) danger += 1 + (f.d || 0) + 2 * (f.l || 0) + 2 * (f.h || 0);
    for (const sh of G.ships) if (!sh.gone && sh.hp > 0 && sh.sk === sk && hostileTo(sh.team, p.team)) danger += 1;
    let nearest = 6;
    for (const o of G.players) if (G.war && o && o !== p && o.alive && !o.inTransit && o.team !== p.team) {
      const d = Math.hypot(o.sx - b.x, o.sy - b.y); if (d < 0.5) danger += 10; nearest = Math.min(nearest, d);
    }
    if (G.war) for (const m of G.war.mines) if (m.team !== p.team && m.x === b.x && m.y === b.y && m.n > 0) danger += 10;
    for (const f of G.fleets) if (hostileFleet(f)) nearest = Math.min(nearest, Math.hypot(f.x - b.x, f.y - b.y));
    return { danger, same: b.x === p.sx && b.y === p.sy ? 1 : 0, nearest };
  }
  function respawn(G, p) {
    const live = G.bases.filter(b => b.alive && (!G.war || b.team === p.team)); if (!live.length) return;
    let b = null, best = null;
    for (const c of live) {
      const r = respawnRisk(G, p, c);
      const away = Math.min(4, Math.hypot(c.x - p.sx, c.y - p.sy));
      // safe sector first, then a different sector from the death, then the least dangerous one
      const score = [r.danger > 0 ? 1 : 0, r.same, r.danger, -(Math.min(r.nearest, 3) + 0.35 * away) + (c.siege || 0) * 0.01];
      let better = !b;
      if (b) for (let i = 0; i < score.length; i++) { if (Math.abs(score[i] - best[i]) > 1e-9) { better = score[i] < best[i]; break; } }
      if (better) { b = c; best = score; }
    }
    Object.assign(p, { alive: true, sx: b.x, sy: b.y, pos: [0, 0, 40], q: [0, 0, 0, 1], speed: 0, thr: 0, energy: p.emax, shields: false, dmg: { P: 0, E: 0, S: 0, C: 0, L: 0, R: 0 }, warp: null, dock: null, inTransit: false, respawned: (p.respawned || 0) + 1, hitT: 0, spawnT: 3 });
    ev(G, { e: 'respawn', p: p.idx }); msg(G, 'NEW SHIP READY · 3 S PROTECTION UNTIL YOU FIRE', 'good', p.idx);
    arriveSector(G, p);
  }
  function arriveSector(G, p) {
    const f = fleetAt(G, p.sx, p.sy);
    if (G.war) { for (const o of G.fleets) if (o.x === p.sx && o.y === p.sy && o.team !== p.team && !o.decoy) materialize(G, o, p); warArrive(G, p); }
    else if (f) materialize(G, f, p);
    p.redAlert = 0;
    const b = baseAt(G, p.sx, p.sy);
    ev(G, { e: 'arrive', p: p.idx, base: !!b, fleet: !!f });
  }
  /** a fleet becomes live 3D ships around player p */
  function materialize(G, f, p, fromEdge) {
    const R = G.R, sk = key(f.x, f.y);
    const have = { darter: 0, lancer: 0, hive: 0 };
    for (const s of G.ships) if (s.fleet === f.id) have[s.kind]++;
    const want = { darter: f.d, lancer: f.l, hive: f.h };
    const fw = fwdOf(p.q);
    let k = 0;
    for (const kind of ['hive', 'lancer', 'darter']) for (let i = have[kind]; i < want[kind]; i++) {
      const ang = R.r(-1.1, 1.1) + (k % 2 ? 0.4 : -0.4), el = R.r(-0.35, 0.35), dist = (fromEdge ? 420 : 300) + R.r(0, 160) + (kind === 'hive' ? 120 : 0);
      const base = Math.atan2(fw[0], -fw[2]);
      const dir = [Math.sin(base + ang) * Math.cos(el), Math.sin(el), -Math.cos(base + ang) * Math.cos(el)];
      spawnShip(G, kind, f, sk, V.madd(p.pos, dir, dist), V.mul(dir, -1)); k++;
    }
    f.engaged = true;
  }
  function spawnShip(G, kind, f, sk, pos, fwd) {
    const K = KIND[kind], R = G.R;
    const s = { id: G.nextId++, kind, fleet: f.id, sk, pos, fwd: V.norm(fwd), speed: K.speed * 0.7, hp: K.hp, sh: K.shield, shT: 0, st: 'attack', stT: 0, fireT: R.r(1.5, 4) * G.C.fireMul, side: R() < 0.5 ? -1 : 1, jink: null, bank: 0, burst: 0, launchT: 18, hitT: 0, brk: null, tgt: -1, team: f.team };
    G.ships.push(s); return s;
  }

  /* ---------- strategic layer ---------- */
  function siegeSlots(b) { return [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [b.x + dx, b.y + dy]).filter(([x, y]) => x >= 0 && y >= 0 && x < W && y < H); }
  function siegeCount(G, b) { return siegeSlots(b).filter(([x, y]) => fleetAt(G, x, y)).length; }
  const needFor = (G, b) => Math.min(siegeSlots(b).length, G.C.need);
  function playersIn(G, x, y) { return G.players.filter(p => p && p.alive && !p.inTransit && p.sx === x && p.sy === y); }
  function stepGalaxy(G, dt) {
    const C = G.C, R = G.R;
    // which fleets are engaged (a player is in their sector)
    for (const f of G.fleets) {
      const here = playersIn(G, f.x, f.y).length > 0;
      if (here && !f.engaged) { const p = playersIn(G, f.x, f.y)[0]; f.engT = G.t; materialize(G, f, p, true); msg(G, 'VRELL FLEET ENTERING SECTOR', 'alert'); ev(G, { e: 'fleetin', x: f.x, y: f.y }); }
      if (!here && f.engaged) { f.engaged = false; G.ships = G.ships.filter(s => s.fleet !== f.id); }
      if (here && f.h && !f.called && G.diff >= 1) { f.called = true; callHelp(G, f); }
    }
    // remove ships of fleets that no longer exist
    // move fleets
    for (const f of G.fleets.slice()) {
      f.mt = Math.min(1, f.mt + dt / 0.9); // animation 0..1 of the last move
      if (f.engaged) continue;
      f.moveT -= dt;
      if (f.moveT > 0) continue;
      f.moveT = interval(G, f) * (0.85 + R() * 0.3);
      const goal = chooseGoal(G, f); f.goal = goal;
      if (!goal || (goal[0] === f.x && goal[1] === f.y)) continue;
      const step = stepToward(G, f, goal);
      if (step) { f.px = f.x; f.py = f.y; f.x = step[0]; f.y = step[1]; f.mt = 0; G.galSeq++; }
    }
    // siege
    for (const b of G.bases) {
      if (!b.alive) continue;
      const n = siegeCount(G, b), need = needFor(G, b), guarded = playersIn(G, b.x, b.y).length > 0;
      // starbases radio for help as the Vrell close in
      if (n > (b.adj || 0) && n < need) msg(G, `STARBASE ${b.x},${b.y}: VRELL FLEET ADJACENT (${n} OF ${need}) · REQUEST ASSISTANCE`, 'warn', -2);
      b.adj = n;
      const k0 = b.siege / C.siege;
      if (n >= need && !guarded) {
        if (b.siege === 0 || !b.alerted) { b.alerted = true; msg(G, 'STARBASE SURROUNDED AT ' + b.x + ',' + b.y + ' · DEFEND IT!', 'alert', -2); ev(G, { e: 'siege', x: b.x, y: b.y }); }
        b.siege += dt;
        const k1 = b.siege / C.siege;
        if (k0 < 0.5 && k1 >= 0.5) msg(G, `STARBASE ${b.x},${b.y}: SHIELDS AT 50% · ${Math.round(C.siege - b.siege)} SECONDS LEFT`, 'alert', -2);
        if (k0 < 0.8 && k1 >= 0.8) msg(G, `STARBASE ${b.x},${b.y}: SHIELDS FAILING · MAYDAY`, 'alert', -2);
        if (b.siege >= C.siege) destroyBase(G, b);
      } else if (n >= need && guarded) { /* held off while a player guards it */ }
      else { b.siege = Math.max(0, b.siege - dt * 2); if (b.siege === 0 && b.alerted) { b.alerted = false; G.stats.saves = (G.stats.saves || 0) + 1; msg(G, `STARBASE ${b.x},${b.y}: SIEGE BROKEN · THANK YOU, PILOT`, 'good', -2); } }
    }
    // last stand waves
    if (G.mission === 'laststand') { G.waveT += dt; if (G.fleets.length === 0 && G.ships.length === 0 && G.waveT > 4) spawnWave(G); }
    // blitz/campaign: hives slowly breed a new patrol if the game drags on
    if (G.mission !== 'laststand') { G.breedT = (G.breedT || 0) + dt; if (G.breedT > 240 / (1 + G.diff * 0.35)) { G.breedT = 0; const h = G.fleets.find(f => f.h && !f.engaged); if (h) { const s = freeNeighbor(G, h.x, h.y); if (s) { const nf = makeFleet(G, 'patrol', s[0], s[1]); nf.role = G.diff >= 2 ? 'hunter' : 'raider'; G.fleets.push(nf); msg(G, 'HIVE AT ' + h.x + ',' + h.y + ' LAUNCHED A NEW PATROL', 'warn', -2); } } } }
  }
  function freeNeighbor(G, x, y) { for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < W && ny < H && !fleetAt(G, nx, ny) && !baseAt(G, nx, ny) && !playersIn(G, nx, ny).length) return [nx, ny]; } return null; }
  function callHelp(G, f) {
    let n = 0;
    for (const o of G.fleets) if (o !== f && !o.engaged && cheb(o.x, o.y, f.x, f.y) <= 3 && n < 2) { o.call = { x: f.x, y: f.y, t: G.t }; n++; }
    if (n) msg(G, 'HIVE DISTRESS CALL · ' + n + ' FLEET' + (n > 1 ? 'S' : '') + ' RESPONDING', 'warn', -2);
  }
  function destroyBase(G, b) {
    b.alive = false; b.siege = 0; G.stats.basesLost++;
    msg(G, 'STARBASE AT ' + b.x + ',' + b.y + ' DESTROYED', 'alert', -2); ev(G, { e: 'basedead', x: b.x, y: b.y });
    for (const p of G.players) if (p && p.dock && p.sx === b.x && p.sy === b.y) p.dock = null;
    if (!fleetAt(G, b.x, b.y)) { const f = makeFleet(G, 'patrol', b.x, b.y); f.role = 'raider'; G.fleets.push(f); }
  }
  const nearestPlayer = (G, x, y) => { let best = null, bd = 1e9; for (const p of G.players) if (p && p.alive && !p.inTransit) { const d = cheb(p.sx, p.sy, x, y); if (d < bd) { bd = d; best = p; } } return best ? { p: best, d: bd } : null; };
  function chooseGoal(G, f) {
    if (f.call && G.t - f.call.t < 60 && fleetAt(G, f.call.x, f.call.y)) return [f.call.x, f.call.y];
    f.call = null;
    const np = nearestPlayer(G, f.x, f.y);
    if (f.role === 'hunter' && np && np.d <= 4) return [np.p.sx, np.p.sy];
    // raiders / siege: pick a free siege slot, preferring bases already partly surrounded
    const bases = G.bases.filter(b => b.alive); if (!bases.length) return null;
    // already holding a slot? stay
    for (const b of bases) for (const [x, y] of siegeSlots(b)) if (x === f.x && y === f.y) return [x, y];
    let best = null, bc = 1e9;
    for (const b of bases) {
      const have = siegeCount(G, b), need = needFor(G, b);
      const claimed = G.fleets.filter(o => o !== f && o.goal && siegeSlots(b).some(([x, y]) => o.goal[0] === x && o.goal[1] === y)).length;
      for (const [x, y] of siegeSlots(b)) {
        if (fleetAt(G, x, y)) continue;
        if (G.fleets.some(o => o !== f && o.goal && o.goal[0] === x && o.goal[1] === y)) continue;
        let c = man(f.x, f.y, x, y) - 2.2 * Math.min(have + claimed, need);
        if (f.role !== 'hunter' && np) { const pd = cheb(np.p.sx, np.p.sy, x, y); if (pd <= 1) c += 3 - G.diff * 0.5; }
        if (claimed + have >= need + 1) c += 6; // already enough attackers there: spread out
        if (c < bc) { bc = c; best = [x, y]; }
      }
    }
    return best;
  }
  function stepToward(G, f, goal) {
    const np = nearestPlayer(G, f.x, f.y);
    let best = null, bc = man(f.x, f.y, goal[0], goal[1]) + 0.01;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      if (!dx && !dy) continue;
      const x = f.x + dx, y = f.y + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const hasP = playersIn(G, x, y).length > 0;
      const isGoal = x === goal[0] && y === goal[1];
      if (fleetAt(G, x, y) || (baseAt(G, x, y) && !(hasP && isGoal && f.role !== 'raider'))) continue;
      if (hasP && f.role !== 'hunter' && !isGoal) continue; // raiders route around you
      let c = Math.hypot(x - goal[0], y - goal[1]) + (dx && dy ? 0.05 : 0);
      if (np && f.role !== 'hunter') { const pd = cheb(np.p.sx, np.p.sy, x, y); if (pd <= 1) c += 0.8; }
      if (c < bc) { bc = c; best = [x, y]; }
    }
    return best;
  }

  /* ---------- tactical: enemy ships ---------- */
  function stepShips(G, dt) {
    const C = G.C, R = G.R;
    const bySk = {};
    for (const p of G.players) if (p && p.alive && !p.inTransit) (bySk[key(p.sx, p.sy)] = bySk[key(p.sx, p.sy)] || []).push(p);
    if (G.war) for (const k in bySk) bySk[k] = bySk[k]; // filtered per ship below
    const lancers = {};
    for (const s of G.ships) {
      const K = KIND[s.kind]; let pl = bySk[s.sk]; if (pl && G.war) pl = pl.filter(o => o.team !== s.team); if (!pl || !pl.length) continue;
      // target the nearest player in the sector
      let p = pl[0], pd = V.dist(s.pos, p.pos); for (const o of pl) { const d = V.dist(s.pos, o.pos); if (d < pd) { pd = d; p = o; } }
      s.tgt = p.idx; s.hitT = Math.max(0, s.hitT - dt); s.stT += dt;
      const rel = V.sub(p.pos, s.pos), dist = V.len(rel), toP = V.mul(rel, 1 / (dist || 1));
      const pf = fwdOf(p.q), pv = V.mul(pf, p.speed);
      const lead = V.madd(p.pos, pv, Math.min(2.5, dist / (C.plasmaV + 1)));
      const pvd = viewDir(p), aimed = V.dot(V.mul(rel, -1), pvd) / (dist || 1) > Math.cos(0.09) && dist < 260; // the player is aiming at me
      let want = toP, spd = K.speed;
      if (s.kind === 'darter') {
        if (s.st === 'attack') {
          // pairs come in as a pincer: each takes an offset line off your wing until close
          const pin = dist > 70 ? V.mul(rightOf(p.q), s.side * Math.min(40, dist * 0.25)) : [0, 0, 0];
          want = V.norm(V.sub(V.add(lead, pin), s.pos));
          if (dist < 34) { s.st = 'break'; s.stT = 0; const r = V.norm(V.cross(toP, [R.r(-1, 1), R.r(-1, 1), R.r(-1, 1)])); s.brk = r; }
          if (aimed && !s.jink && R() < dt * (0.6 + G.diff * 0.45)) s.jink = { d: V.norm(V.cross(toP, [R.r(-1, 1), R.r(-1, 1), R.r(-1, 1)])), t: R.r(0.5, 1.0) };
        } else if (s.st === 'break') {
          want = V.norm(V.add(s.brk, V.mul(toP, -0.6))); spd = K.speed * 1.2;
          if (s.stT > R.r(1.4, 2.4) || dist > 180) {
            // sometimes fall back on a Lancer or Hive to regroup before the next pass
            const big = G.ships.find(o => o.sk === s.sk && o.kind !== 'darter' && o.hp > 0);
            s.breaks = (s.breaks || 0) + 1;
            if (big && s.breaks % 2 === 0 && R() < 0.6 + G.diff * 0.1) { s.st = 'regroup'; s.mate = big.id; } else s.st = 'attack';
            s.stT = 0;
          }
        } else if (s.st === 'regroup') {
          const big = G.ships.find(o => o.id === s.mate);
          if (!big) { s.st = 'attack'; s.stT = 0; }
          else { const spot = V.add(big.pos, V.mul(rightOf(p.q), s.side * 14)), dd = V.dist(spot, s.pos); want = V.norm(V.sub(spot, s.pos)); spd = dd < 30 ? Math.max(big.speed, 20) : K.speed * 1.15;
            if ((dd < 30 && s.stT > 1.5) || s.stT > 4.5) { s.st = 'attack'; s.stT = 0; } }
        }
        if (s.jink) { want = V.norm(V.add(want, V.mul(s.jink.d, 1.6))); s.jink.t -= dt; if (s.jink.t <= 0) s.jink = null; }
      } else if (s.kind === 'lancer') {
        // flank: take position off your wing (opposite sides for pairs), swap when you turn onto it
        const list = lancers[s.sk] = lancers[s.sk] || []; list.push(s);
        const r = rightOf(p.q), back = G.diff >= 3 ? -60 : 30;
        const slot = V.add(V.add(p.pos, V.mul(r, s.side * 120)), V.mul(pf, back));
        const toSlot = V.sub(slot, s.pos), ds = V.len(toSlot);
        if (s.st !== 'strafe' && s.st !== 'flank') { s.st = 'flank'; s.stT = 0; }
        if (s.st === 'flank') {
          if (aimed && s.stT > 2.5) { s.side = -s.side; s.stT = 0; }
          want = V.norm(toSlot); spd = K.speed * (ds > 300 ? 1.8 : 1.15) + p.speed * 0.8;
          if (ds < 60 || s.stT > 9) { s.st = 'strafe'; s.stT = 0; s.run = V.norm(V.sub(lead, s.pos)); }
        } else {
          // attack run: commit to a straight pass across your bow, firing, then swap flanks
          want = s.stT < 1.2 ? V.norm(V.sub(lead, s.pos)) : s.run; spd = K.speed * 1.3;
          if (s.stT < 1.2) s.run = want;
          if (s.stT > 4 || dist < 25) { s.st = 'flank'; s.stT = 0; s.side = -s.side; }
        }      } else {
        // hive: hold at standoff range, broadside, launch darters, regenerate shields
        const want0 = dist > 200 ? toP : dist < 140 ? V.mul(toP, -1) : V.norm(V.cross(toP, [0, 1, 0]));
        want = want0; spd = dist > 380 ? K.speed + p.speed : K.speed;
        s.shT += dt; if (s.shT > 4 && s.sh < K.shield) { s.sh = Math.min(K.shield, s.sh + dt / 5); }
        s.launchT -= dt;
        const f = G.fleets.find(f => f.id === s.fleet);
        if (s.launchT <= 0 && f) { s.launchT = 26 - G.diff * 3; if (f.d < 5) { f.d++; const ns = spawnShip(G, 'darter', f, s.sk, V.madd(s.pos, s.fwd, 14), V.norm(V.add(s.fwd, toP))); ns.speed = 60; ev(G, { e: 'launch', pos: s.pos, sk: s.sk }); } }
      }
      // steer & move
      const prev = s.fwd;
      s.fwd = turnToward(s.fwd, want, K.turn * dt);
      const turnAmt = V.dot(V.cross(prev, s.fwd), upOf(p.q));
      s.bank += (clamp(-turnAmt / (dt || 1) * 1.2, -1.2, 1.2) - s.bank) * Math.min(1, dt * 4);
      s.speed += clamp(spd - s.speed, -30 * dt, 30 * dt);
      s.pos = V.madd(s.pos, s.fwd, s.speed * dt);
      // keep up with a fleeing player (fighters and lancers are faster in a pursuit)
      if (dist > 700) s.pos = V.madd(s.pos, toP, (dist - 700) * 0.5 * dt);
      // fire plasma
      s.fireT -= dt * (1 + Math.min(0.4, G.t / 1200)); // the Vrell grow bolder as the war drags on
      const facing = V.dot(s.fwd, toP);
      if (s.kind === 'darter' && s.fireT <= 0 && dist < 190 && facing > 0.94) { plasma(G, s, p, 1); s.fireT = R.r(1.6, 3.0) * C.fireMul; }
      if (s.kind === 'lancer') {
        if (s.burst > 0) { s.burstT -= dt; if (s.burstT <= 0) { plasma(G, s, p, 1); s.burst--; s.burstT = 0.22; } }
        else if (s.fireT <= 0 && dist < 230 && facing > 0.8) { s.burst = 3; s.burstT = 0; s.fireT = R.r(3.5, 5) * C.fireMul; }
      }
      if (s.kind === 'hive' && s.fireT <= 0 && dist < 320) { for (let i = 0; i < 5; i++) plasma(G, s, p, 1, (i - 2) * 0.07); s.fireT = R.r(4, 6) * C.fireMul; }
      // ram
      if (dist < K.r + 2.5) { hitPlayer(G, p, s.pos, 2); damageShip(G, s, 9, p.idx, true); }
    }
    G.ships = G.ships.filter(s => s.hp > 0);
  }
  function plasma(G, s, p, n, spread = 0) {
    const R = G.R, C = G.C;
    const pv = V.mul(fwdOf(p.q), p.speed), d = V.dist(s.pos, p.pos);
    const tl = d / C.plasmaV;
    let aim = V.norm(V.sub(V.madd(p.pos, pv, tl), s.pos));
    const e = C.aimErr; aim = V.norm(V.add(aim, [R.r(-e, e), R.r(-e, e), R.r(-e, e)]));
    if (spread) aim = V.norm(Q.rot(Q.axis(V.norm(V.cross(aim, [0, 1, 0])), 0), Q.rot(Q.axis([0, 1, 0], spread), aim)));
    const pos = V.madd(s.pos, s.fwd, KIND[s.kind].r + 1);
    G.shots.push({ id: G.nextId++, own: -1, team: s.team, sk: s.sk, pos, vel: V.mul(aim, C.plasmaV), life: 3.6, kind: 'plasma', tgt: p.idx });
    ev(G, { e: 'plasma', pos, sk: s.sk, kind: s.kind });
  }
  function stepShots(G, dt) {
    const C = G.C;
    for (const sh of G.shots) {
      sh.life -= dt;
      if (sh.kind === 'torp' && sh.tgt) { const t = findTarget(G, sh.tgt); if (t) { const sp = V.len(sh.vel), d = V.norm(V.sub(t.pos, sh.pos)); sh.vel = V.mul(turnToward(V.norm(sh.vel), d, 2.6 * dt), sp); } }
      if (sh.kind === 'plasma' && C.home > 0) { const p = G.players[sh.tgt]; if (p && p.alive && !p.inTransit && key(p.sx, p.sy) === sh.sk) { const sp = V.len(sh.vel); sh.vel = V.mul(turnToward(V.norm(sh.vel), V.norm(V.sub(p.pos, sh.pos)), C.home * dt), sp); } }
      const p0 = sh.pos; sh.pos = V.madd(sh.pos, sh.vel, dt);
      if (sh.kind === 'torp') {
        const ot = G.players[sh.own] ? G.players[sh.own].team : undefined;
        if (G.war) { warTorp(G, sh, p0, ot); if (sh.life <= 0) continue; }
        for (const s of G.ships) { if (s.sk !== sh.sk || s.hp <= 0 || !hostileTo(s.team, ot)) continue; const r = KIND[s.kind].r + (s.sh > 0.5 ? 2.5 : 0) + 1.2; if (segDist(p0, sh.pos, s.pos) < r) { damageShip(G, s, 1, sh.own, false, sh.pos); sh.life = 0; break; } }
        if (sh.life > 0) for (const o of G.shots) { if (o.kind !== 'plasma' || o.life <= 0 || o.sk !== sh.sk) continue; if (segDist(p0, sh.pos, o.pos) < 3.2) { o.life = 0; sh.life = 0; ev(G, { e: 'pop', pos: o.pos, sk: o.sk }); break; } }
      } else {
        for (const p of G.players) { if (!p || !p.alive || p.inTransit || key(p.sx, p.sy) !== sh.sk || !hostileTo(sh.team, p.team)) continue; if (segDist(p0, sh.pos, p.pos) < 3.4) { hitPlayer(G, p, sh.pos, 1); sh.life = 0; break; } }
      }
    }
    G.shots = G.shots.filter(s => s.life > 0);
  }
  function segDist(a, b, c) { const ab = V.sub(b, a), t = clamp(V.dot(V.sub(c, a), ab) / (V.dot(ab, ab) || 1), 0, 1); return V.dist(V.madd(a, ab, t), c); }
  function damageShip(G, s, n, by, ram, at) {
    if (s.hp <= 0) return;
    s.hitT = 0.25; s.shT = 0;
    if (s.sh >= 1 && !ram) { s.sh -= 1; ev(G, { e: 'shieldhit', pos: at || s.pos, sk: s.sk, ship: s.id, left: Math.floor(s.sh) }); return; }
    s.hp -= n;
    if (s.hp > 0) { ev(G, { e: 'hullhit', pos: at || s.pos, sk: s.sk, ship: s.id }); return; }
    const K = KIND[s.kind];
    ev(G, { e: 'boom', pos: s.pos, sk: s.sk, kind: s.kind, size: s.kind === 'hive' ? 3 : s.kind === 'lancer' ? 1.7 : 1, vel: V.mul(s.fwd, s.speed), by });
    const f = G.fleets.find(f => f.id === s.fleet);
    if (f) { if (s.kind === 'darter') f.d = Math.max(0, f.d - 1); else if (s.kind === 'lancer') f.l = Math.max(0, f.l - 1); else f.h = Math.max(0, f.h - 1);
      if (f.d + f.l + f.h <= 0 && G.war) { G.fleets = G.fleets.filter(o => o !== f); wmsg(G, f.team, `SQUADRON ${f.name} LOST AT ${f.x},${f.y}`, 'alert', true); wmsg(G, 1 - f.team, 'ENEMY SQUADRON DESTROYED', 'good'); ev(G, { e: 'fleetdead', x: f.x, y: f.y }); }
      else if (f.d + f.l + f.h <= 0) { G.fleets = G.fleets.filter(o => o !== f); const el = G.t - (f.engT || G.t);
        if (el > 0 && el < 50) { G.stats.fast = (G.stats.fast || 0) + 1; msg(G, `SECTOR CLEARED IN ${Math.round(el)} S · FAST-CLEAR BONUS`, 'good'); } else msg(G, 'VRELL FLEET DESTROYED · SECTOR CLEARED', 'good'); ev(G, { e: 'fleetdead', x: f.x, y: f.y }); G.galSeq++; } }
    if (by >= 0) { const p = G.players[by]; if (p) p.kills++; G.stats.kills[s.kind]++; G.stats.killPts += K.pts; }
  }
  function hitPlayer(G, p, at, sev) {
    if (!p.alive || p.hitT > 0.15 || p.spawnT > 0) return;
    const C = G.C, R = G.R;
    p.hitT = 0.5;
    const shieldsUp = p.shields && p.dmg.S < 2 && (p.dmg.S === 0 || R() < 0.75);
    if (shieldsUp) {
      use(G, p, C.hitE * sev); p.shieldT = 0.6;
      if (R() < 0.22 * sev + (C.sysHit ?? G.diff * 0.04)) damageSys(G, p);
      ev(G, { e: 'phit', p: p.idx, shield: true, pos: at });
    } else {
      // shields OFF (or destroyed): bareKill chance of instant death. A hit that LEAKS through damaged-but-raised
      // shields is never instant death; it costs leakE energy and leakSys systems (Commander used to die to leaks).
      const down = !p.shields || p.dmg.S >= 2;
      ev(G, { e: 'phit', p: p.idx, shield: false, leak: !down, pos: at });
      if (down && R() < C.bareKill) { kill(G, p, 'HIT WITH SHIELDS DOWN'); return; }
      const lE = down ? C.bareE : (C.leakE ?? C.bareE), lS = down ? C.bareSys : (C.leakSys ?? C.bareSys);
      use(G, p, lE * sev); for (let i = 0; i < lS; i++) damageSys(G, p);
    }
    if (p.energy <= 0) { p.energy = 0; kill(G, p, 'ENERGY EXHAUSTED'); }
  }
  function damageSys(G, p) {
    const R = G.R, list = SYS.filter(k => p.dmg[k] < 2); if (!list.length) return;
    const k = list[R.i(list.length)]; p.dmg[k]++;
    if (k === 'E' && p.thr > thrCap(p)) p.thr = thrCap(p);
    if (k === 'S' && p.dmg.S >= 2) p.shields = false;
    msg(G, SYSNAME[k] + (p.dmg[k] >= 2 ? ' DESTROYED' : ' DAMAGED'), 'warn', p.idx);
    ev(G, { e: 'sysdmg', p: p.idx, k, lvl: p.dmg[k] });
  }
  function end(G, win, why) {
    if (G.over) return;
    const S = G.stats, minutes = G.t / 60;
    const alive = G.bases.filter(b => b.alive).length;
    // efficiency counts: starbases saved, fast sector clears, few warps, little energy, little time
    let R = S.killPts + (win ? 200 : 0) + alive * 25 + (S.saves || 0) * 25 + (S.fast || 0) * 10 - S.basesLost * 40 - S.energyUsed / 200 - S.warps * 4 - minutes * 2 - S.deaths * 60 - (S.rescues || 0) * 50;
    if (G.mission === 'laststand') R = S.killPts * 1.2 + (G.wave - 1) * 40 - S.deaths * 60;
    R *= [0.8, 1.3, 1.7, 2.1][G.diff];
    R = Math.max(0, R);
    const ri = Math.min(RANK_CAP[G.diff], Math.floor(R / 100)), cls = ri >= RANK_CAP[G.diff] && R >= (RANK_CAP[G.diff] + 1) * 100 ? 1 : 5 - Math.min(4, Math.floor((R % 100) / 20));
    G.over = { win, why, rating: Math.round(R), rank: RANKS[ri], rankIdx: ri, cls, t: G.t };
    ev(G, { e: 'over', win });
  }
  /** quick strategic summary for HUD / autopilot */
  /* ==========================================================================
     WAR — the head-to-head two-player mode (host-authoritative).
     Each side (team 0 = BLUE, west; team 1 = GOLD, east) has starbases, a
     flagship flown by its pilot, and squadrons it orders on its own chart.
     Fog of war: a side only knows what its bases, squadrons, flagship and
     probes can see. viewFor(G, team) is the ONLY thing a side's UI (and the
     guest's network snapshot) is built from, so nothing hidden can leak.
     ========================================================================== */
  const WAR = {
    cost: { build: 1100, probe: 250, decoy: 250, mines: 350, jam: 600, eccm: 250, repair: 400 },
    income: 4, perSector: 0.9, buildT: 18, maxFleets: 8, startRes: 1600,
    probeT: 75, jamT: 35, decoyT: 140, respawnT: 15,
    vision: { base: 2, fleet: 1, ship: 2, probe: 1 },
    lengths: { short: 540, long: 1200 },
  };
  const LAYOUTS = {
    classic: { name: 'CLASSIC FRONT', desc: 'Two home clusters facing each other across open space.', bases: [[1, 1], [2, 4], [1, 6]], nebula: [] },
    crossfire: { name: 'CROSSFIRE', desc: 'Forward bases sit close to the enemy. Strike first or lose them.', bases: [[1, 2], [5, 6], [2, 5]], nebula: [] },
    nebula: { name: 'DARK NEBULA', desc: 'A nebula fills the middle of the galaxy: squadrons inside are hidden and slow.', bases: [[1, 1], [3, 4], [1, 6]],
      nebula: [[6, 2], [7, 2], [8, 2], [9, 2], [6, 3], [7, 3], [8, 3], [9, 3], [6, 4], [7, 4], [8, 4], [9, 4], [7, 5], [8, 5], [7, 1], [8, 1]] },
  };
  const mirror = ([x, y]) => [W - 1 - x, H - 1 - y];
  const SQN = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  function newWar(o) {
    const seed = (o.seed >>> 0) || 1, R = rng(seed), layout = LAYOUTS[o.layout] ? o.layout : 'classic', L = LAYOUTS[layout];
    const C = Object.assign({}, DCFG[1], { bareKill: 0.3, move: 1.25, siege: 75, aimErr: 0.1, fireMul: 1.25, hitE: 120, leakE: undefined, leakSys: undefined, rescue: 0 })   /* WAR keeps the pre-2026-10-31 Pilot combat values */;
    const len = WAR.lengths[o.length] || WAR.lengths.short;
    const G = { diff: 1, seed, mission: 'war', C, R, t: 0, W, H, nextId: 1, bases: [], fleets: [], players: [], ships: [], shots: [], ev: [], msgs: [], over: null,
      wave: 0, waveT: 0, stats: { killPts: 0, kills: { darter: 0, lancer: 0, hive: 0 }, basesLost: 0, energyUsed: 0, deaths: 0, warps: 0, docks: 0 }, galSeq: 0 };
    G.war = { layout, len, tLeft: len, res: [WAR.startRes, WAR.startRes], probes: [], mines: [], builds: [], jam: [0, 0], eccmT: [0, 0],
      nebula: new Set(L.nebula.map(([x, y]) => key(x, y))), vis: [new Set(), new Set()], edge: [new Set(), new Set()], seen: [{}, {}], knownBases: [new Set(), new Set()],
      held: [0, 0], visT: 0, heldT: 0, sqn: [0, 0], score: [{ kills: 0, flag: 0, bases: 0, squads: 0 }, { kills: 0, flag: 0, bases: 0, squads: 0 }], intelT: [0, 0] };
    for (const team of [0, 1]) {
      L.bases.forEach((pos, i) => { const [x, y] = team ? mirror(pos) : pos; G.bases.push({ id: G.nextId++, team, x, y, alive: true, hp: 100, siege: 0, alert: 0, home: i === 0 }); });
      const home = G.bases.filter(b => b.team === team);
      const comps = [[3, 0], [3, 0], [2, 1], [2, 1]];
      comps.forEach(([d, l], i) => { const b = home[i % home.length]; const x = clamp(b.x + (team ? -1 : 1), 0, W - 1); warFleet(G, team, x, b.y, d, l); });
    }
    warVision(G);
    return G;
  }
  function warFleet(G, team, x, y, d, l, decoy) {
    const f = { id: G.nextId++, team, x, y, px: x, py: y, mt: 0, d, l, h: 0, order: null, moveT: 0, engaged: false, wear: 0, decoy: !!decoy, name: decoy ? '?' : SQN[G.war.sqn[team]++ % SQN.length], born: G.t };
    if (decoy) { f.life = WAR.decoyT; f.fake = [d, l]; }
    G.fleets.push(f); return f;
  }
  const fleetInterval = f => (f.l ? 7 : 5.5);
  function wmsg(G, team, text, kind = 'info', radio = false) {
    if (radio && G.war && G.war.jam[team] > 0) return; // jammed radios hear static
    msg(G, text, kind, team === 0 || team === 1 ? (G.players[team] ? team : -9) : -1);
  }
  function warAct(G, team, a) {
    const Wd = G.war; if (!a || G.over) return false;
    const cost = WAR.cost[a.a], p = G.players[team];
    const pay = () => { if (cost === undefined) return true; if (Wd.res[team] < cost) { wmsg(G, team, 'NOT ENOUGH RESERVES (' + cost + ' NEEDED)', 'warn'); return false; } Wd.res[team] -= cost; return true; };
    const inG = (x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < W && y < H;
    switch (a.a) {
      case 'order': {
        const f = G.fleets.find(f => f.id === a.f && f.team === team); if (!f || !inG(a.x, a.y)) return false;
        f.order = [a.x, a.y]; if (f.moveT <= 0) f.moveT = fleetInterval(f) * 0.5; return true;
      }
      case 'build': {
        const b = G.bases.find(b => b.id === a.b && b.team === team && b.alive) || G.bases.find(b => b.team === team && b.alive && b.home) || G.bases.find(b => b.team === team && b.alive);
        if (!b) return false;
        if (G.fleets.filter(f => f.team === team && !f.decoy).length + Wd.builds.filter(q => q.team === team).length >= WAR.maxFleets) { wmsg(G, team, 'SQUADRON LIMIT REACHED', 'warn'); return false; }
        if (!pay()) return false; Wd.builds.push({ team, b: b.id, t: WAR.buildT }); wmsg(G, team, `BUILDING SQUADRON AT ${b.x},${b.y} · ${WAR.buildT} S`); return true;
      }
      case 'repair': {
        const b = G.bases.find(b => b.id === a.b && b.team === team && b.alive); if (!b || b.hp >= 100) return false;
        if (!pay()) return false; b.hp = Math.min(100, b.hp + 35); wmsg(G, team, `STARBASE ${b.x},${b.y} REPAIRED TO ${Math.round(b.hp)}%`, 'good'); return true;
      }
      case 'probe': {
        if (!inG(a.x, a.y)) return false; if (!pay()) return false;
        const from = p && p.alive ? [p.sx, p.sy] : [a.x, a.y];
        Wd.probes.push({ id: G.nextId++, team, x: a.x, y: a.y, t: WAR.probeT, fx: from[0], fy: from[1], fly: Math.min(6, cheb(from[0], from[1], a.x, a.y) * 0.8) });
        wmsg(G, team, `SENSOR PROBE AWAY TO ${a.x},${a.y}`); return true;
      }
      case 'decoy': {
        if (!inG(a.x, a.y)) return false;
        const src = (p && p.alive && !p.inTransit) ? [p.sx, p.sy] : (() => { const b = G.bases.find(b => b.team === team && b.alive); return b ? [b.x, b.y] : null; })();
        if (!src || !pay()) return false;
        const f = warFleet(G, team, src[0], src[1], 3, G.R() < 0.5 ? 1 : 0, true); f.order = [a.x, a.y]; f.moveT = 2;
        wmsg(G, team, `DECOY LAUNCHED FROM ${src[0]},${src[1]} TOWARD ${a.x},${a.y}`); return true;
      }
      case 'mines': {
        if (!p || !p.alive || p.inTransit) return false;
        if (Wd.mines.some(m => m.team === team && m.x === p.sx && m.y === p.sy)) { wmsg(G, team, 'THIS SECTOR IS ALREADY MINED', 'warn'); return false; }
        if (!pay()) return false; Wd.mines.push({ id: G.nextId++, team, x: p.sx, y: p.sy, n: 3 }); wmsg(G, team, `MINEFIELD LAID AT ${p.sx},${p.sy}`, 'good'); return true;
      }
      case 'jam': {
        if (Wd.jam[1 - team] > 0) { wmsg(G, team, 'ENEMY ALREADY JAMMED', 'warn'); return false; }
        if (!pay()) return false; Wd.jam[1 - team] = WAR.jamT;
        wmsg(G, team, `JAMMING ENEMY SCAN AND RADIO · ${WAR.jamT} S`, 'good'); msg(G, 'SENSORS JAMMED · SCAN RANGE DOWN, RADIO OUT · USE ECCM TO CLEAR', 'alert', G.players[1 - team] ? 1 - team : -9);
        ev(G, { e: 'jammed', team: 1 - team }); return true;
      }
      case 'eccm': {
        if (Wd.jam[team] <= 0) { wmsg(G, team, 'NO JAMMING TO CLEAR', 'warn'); return false; }
        if (!pay()) return false; Wd.jam[team] = 0; wmsg(G, team, 'ECCM BURST · SENSORS CLEAR', 'good'); return true;
      }
    }
    return false;
  }
  function warArrive(G, p) {
    const Wd = G.war;
    for (const m of Wd.mines) if (m.team !== p.team && m.x === p.sx && m.y === p.sy && m.n > 0) {
      if (p.spawnT > 0) { msg(G, 'RECOVERY PROTECTION: WARP OUT, THERE IS A MINEFIELD HERE', 'warn', p.idx); continue; }
      m.n--; hitPlayer(G, p, V.add(p.pos, [2, 0, -6]), 1); damageSys(G, p);
      msg(G, 'MINEFIELD! HULL DAMAGE', 'alert', p.idx); wmsg(G, m.team, `ENEMY FLAGSHIP HIT YOUR MINES AT ${m.x},${m.y}`, 'good', true);
      ev(G, { e: 'mine', p: p.idx, pos: V.add(p.pos, [2, 0, -6]), sk: key(p.sx, p.sy) });
    }
    Wd.mines = Wd.mines.filter(m => m.n > 0);
    // decoys are exposed by an enemy flagship arriving in their sector
    for (const f of G.fleets.slice()) if (f.decoy && f.team !== p.team && f.x === p.sx && f.y === p.sy) popDecoy(G, f, p.team);
    const eb = G.bases.find(b => b.alive && b.team !== p.team && b.x === p.sx && b.y === p.sy);
    if (eb) { eb.turretT = 2.5; wmsg(G, eb.team, `ENEMY FLAGSHIP ATTACKING STARBASE ${eb.x},${eb.y}`, 'alert', true); }
  }
  function popDecoy(G, f, by) {
    G.fleets = G.fleets.filter(o => o !== f);
    wmsg(G, by, `IT WAS A DECOY · ${f.x},${f.y}`, 'warn'); wmsg(G, f.team, `DECOY AT ${f.x},${f.y} EXPOSED`, 'info');
  }
  function warDeath(G, p) {
    const team = p.team, other = 1 - team, Wd = G.war;
    Wd.score[other].flag++;
    const has = G.bases.some(b => b.alive && b.team === team);
    if (!has) { warEnd(G, other, 'ENEMY FLAGSHIP DESTROYED WITH NO STARBASE LEFT'); return; }
    p.respawn = WAR.respawnT;
    msg(G, `FLAGSHIP LOST · NEW SHIP AT A STARBASE IN ${WAR.respawnT} S`, 'alert', p.idx);
    wmsg(G, other, 'ENEMY FLAGSHIP DESTROYED!', 'good');
    for (const s of G.ships) if (s.team === other && !G.players.some(o => o && o.alive && o.team !== s.team && key(o.sx, o.sy) === s.sk)) s.gone = true;
  }
  function warTorp(G, sh, p0, ot) {
    // PvP: torpedoes hit the enemy flagship, and enemy starbases
    for (const o of G.players) {
      if (!o || !o.alive || o.inTransit || o.team === ot || key(o.sx, o.sy) !== sh.sk) continue;
      if (segDist(p0, sh.pos, o.pos) < 3.6) { pvpHit(G, o, sh); sh.life = 0; return; }
    }
    const b = G.bases.find(b => b.alive && b.team !== ot && key(b.x, b.y) === sh.sk);
    if (b && segDist(p0, sh.pos, BASE_POS) < 22) {
      b.hp -= 3; sh.life = 0; ev(G, { e: 'hullhit', pos: sh.pos, sk: sh.sk, ship: -1 });
      if (b.hp <= 0) baseDown(G, b, 1 - b.team); else if (G.R() < 0.3) wmsg(G, b.team, `STARBASE ${b.x},${b.y} UNDER FIRE · ${Math.round(b.hp)}%`, 'alert', true);
    }
  }
  function pvpHit(G, o, sh) {
    const R = G.R; if (!o.alive || o.hitT > 0.15 || o.spawnT > 0) return;
    o.hitT = 0.5;
    const up = o.shields && o.dmg.S < 2 && (o.dmg.S === 0 || R() < 0.7);
    if (up) { use(G, o, 380); o.shieldT = 0.6; if (R() < 0.3) damageSys(G, o); ev(G, { e: 'phit', p: o.idx, shield: true, pos: sh.pos }); }
    else { ev(G, { e: 'phit', p: o.idx, shield: false, pos: sh.pos }); if (R() < 0.3) { kill(G, o, 'DESTROYED BY THE ENEMY FLAGSHIP'); } else { use(G, o, 900); damageSys(G, o); damageSys(G, o); } }
    const by = G.players[sh.own]; if (by) { ev(G, { e: 'pop', pos: sh.pos, sk: sh.sk, pts: 0, p: by.idx }); }
    if (o.alive && o.energy <= 0) { o.energy = 0; kill(G, o, 'ENERGY EXHAUSTED'); }
  }
  function baseDown(G, b, by) {
    if (!b.alive) return;
    b.alive = false; b.hp = 0; G.war.score[by].bases++;
    ev(G, { e: 'basedead', x: b.x, y: b.y });
    wmsg(G, b.team, `STARBASE ${b.x},${b.y} DESTROYED`, 'alert'); wmsg(G, by, `ENEMY STARBASE ${b.x},${b.y} DESTROYED!`, 'good');
    G.war.knownBases[by].add(b.id);
    if (!G.bases.some(o => o.alive && o.team === b.team)) warEnd(G, by, 'ALL ENEMY STARBASES DESTROYED');
  }
  function warEnd(G, winner, why) {
    if (G.over) return;
    const Wd = G.war;
    G.over = { win: winner, winner, why, t: G.t, held: Wd.held.slice(), score: Wd.score.map(s => Object.assign({}, s)),
      bases: [0, 1].map(t => G.bases.filter(b => b.alive && b.team === t).length) };
    ev(G, { e: 'over', winner });
  }
  function heldCount(G) {
    const own = [new Map(), new Map()];
    for (const b of G.bases) if (b.alive) own[b.team].set(key(b.x, b.y), 1);
    for (const f of G.fleets) if (!f.decoy) own[f.team].set(key(f.x, f.y), 1);
    let a = 0, c = 0; for (const k of own[0].keys()) if (!own[1].has(k)) a++; for (const k of own[1].keys()) if (!own[0].has(k)) c++;
    return [a, c];
  }
  function warVision(G) {
    const Wd = G.war;
    for (const team of [0, 1]) {
      const vis = new Set(), edgeC = new Set(), core = new Set(), jam = Wd.jam[team] > 0 ? 1 : 0;
      const see = (x, y, r, deep) => { r = Math.max(0, r - jam);
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
          const k = key(X, Y); if (Wd.nebula.has(k) && !deep && Math.max(Math.abs(dx), Math.abs(dy)) > 0) continue;
          vis.add(k); if (Math.max(Math.abs(dx), Math.abs(dy)) === r && r > 0 && !deep) edgeC.add(k); else core.add(k); } };
      for (const b of G.bases) if (b.alive && b.team === team) see(b.x, b.y, WAR.vision.base);
      for (const f of G.fleets) if (f.team === team && !f.decoy) see(f.x, f.y, WAR.vision.fleet);
      const p = G.players[team]; if (p && p.alive && !p.inTransit) see(p.sx, p.sy, p.dmg.L >= 2 ? 0 : p.dmg.L ? 1 : WAR.vision.ship);
      for (const pr of Wd.probes) if (pr.team === team && pr.fly <= 0) see(pr.x, pr.y, WAR.vision.probe + jam, true);
      const edge = new Set([...edgeC].filter(k => !core.has(k))); // a closer or deeper look clears edge uncertainty
      Wd.vis[team] = vis; Wd.edge[team] = edge;
      for (const b of G.bases) if (b.team !== team && vis.has(key(b.x, b.y))) Wd.knownBases[team].add(b.id);
      // last-known intel on enemy squadrons (refreshes slowly while jammed)
      if (jam && G.t - Wd.intelT[team] < 5) continue;
      Wd.intelT[team] = G.t;
      for (const f of G.fleets) if (f.team !== team && vis.has(key(f.x, f.y))) Wd.seen[team][f.id] = { x: f.x, y: f.y, t: G.t, n: f.decoy ? f.fake[0] + f.fake[1] : f.d + f.l };
      for (const id in Wd.seen[team]) { const s = Wd.seen[team][id]; if (G.t - s.t > 45 || (vis.has(key(s.x, s.y)) && !G.fleets.some(f => f.id === +id && f.x === s.x && f.y === s.y))) delete Wd.seen[team][id]; }
    }
  }
  function stepWar(G, dt) {
    const Wd = G.war, R = G.R;
    Wd.tLeft -= dt;
    // economy: a trickle plus a share for every sector held
    Wd.heldT -= dt; if (Wd.heldT <= 0) { Wd.held = heldCount(G); Wd.heldT = 1; }
    for (const t of [0, 1]) { Wd.res[t] = Math.min(9999, Wd.res[t] + (WAR.income + Wd.held[t] * WAR.perSector) * dt); if (Wd.jam[t] > 0) Wd.jam[t] = Math.max(0, Wd.jam[t] - dt); }
    // builds
    for (const q of Wd.builds) { q.t -= dt; if (q.t <= 0) { const b = G.bases.find(b => b.id === q.b && b.alive) || G.bases.find(b => b.alive && b.team === q.team);
      if (b) { const f = warFleet(G, q.team, b.x, b.y, 3, 1); wmsg(G, q.team, `SQUADRON ${f.name} READY AT ${b.x},${b.y}`, 'good'); } } }
    Wd.builds = Wd.builds.filter(q => q.t > 0);
    // probes fly, then watch
    for (const pr of Wd.probes) { if (pr.fly > 0) pr.fly -= dt; else pr.t -= dt; }
    Wd.probes = Wd.probes.filter(pr => pr.t > 0);
    // squadron movement
    for (const f of G.fleets.slice()) {
      f.mt = Math.min(1, f.mt + dt / 1.2);
      if (f.decoy) { f.life -= dt; if (f.life <= 0) { G.fleets = G.fleets.filter(o => o !== f); continue; } }
      if (!f.order || (f.order[0] === f.x && f.order[1] === f.y)) { f.order = null; continue; }
      const neb = Wd.nebula.has(key(f.x, f.y)) ? 1.6 : 1;
      const live = G.ships.some(s => s.fleet === f.id);
      f.moveT -= dt / neb / (live ? 1.8 : 1);
      if (f.moveT > 0) continue;
      f.moveT = fleetInterval(f);
      const nx = f.x + Math.sign(f.order[0] - f.x), ny = f.y + Math.sign(f.order[1] - f.y);
      // leaving: its 3D ships jump out
      for (const s of G.ships) if (s.fleet === f.id) s.gone = true;
      f.px = f.x; f.py = f.y; f.x = nx; f.y = ny; f.mt = 0;
      // entering: mines, decoy contact, enemy flagship present
      for (const m of Wd.mines) if (m.team !== f.team && m.x === nx && m.y === ny && m.n > 0 && !f.decoy) {
        m.n--; f.wear += 1.6; wmsg(G, m.team, `ENEMY SQUADRON HIT YOUR MINES AT ${nx},${ny}`, 'good', true); wmsg(G, f.team, `SQUADRON ${f.name} HIT MINES AT ${nx},${ny}`, 'alert', true);
      }
      Wd.mines = Wd.mines.filter(m => m.n > 0);
      if (f.decoy && (G.fleets.some(o => o.team !== f.team && !o.decoy && o.x === nx && o.y === ny) || G.players.some(o => o && o.alive && o.team !== f.team && o.sx === nx && o.sy === ny))) { popDecoy(G, f, 1 - f.team); continue; }
      if (!f.decoy) for (const o of G.fleets.slice()) if (o.decoy && o.team !== f.team && o.x === nx && o.y === ny) popDecoy(G, o, f.team);
      if (!f.decoy) for (const p of G.players) if (p && p.alive && !p.inTransit && p.team !== f.team && p.sx === nx && p.sy === ny) { materialize(G, f, p, true); msg(G, 'ENEMY SQUADRON ENTERING SECTOR', 'alert', p.idx); }
      const eb = G.bases.find(b => b.alive && b.team !== f.team && b.x === nx && b.y === ny);
      if (eb && !f.decoy) wmsg(G, eb.team, `STARBASE ${eb.x},${eb.y}: ENEMY SQUADRON IN SECTOR · REQUEST ASSISTANCE`, 'alert', true);
    }
    G.ships = G.ships.filter(s => !s.gone);
    // battles, resolved per sector. A flagship in the sector doubles its side's punch
    const bySk = new Map();
    for (const f of G.fleets) if (!f.decoy) { const k = key(f.x, f.y); if (!bySk.has(k)) bySk.set(k, [[], []]); bySk.get(k)[f.team].push(f); }
    for (const b of G.bases) if (b.alive) { const k = key(b.x, b.y); if (!bySk.has(k)) bySk.set(k, [[], []]); }
    for (const [k, sides] of bySk) {
      const x = k % W, y = (k / W) | 0, base = G.bases.find(b => b.alive && b.x === x && b.y === y);
      const flag = [0, 1].map(t => G.players.some(p => p && p.alive && !p.inTransit && p.team === t && p.sx === x && p.sy === y));
      const power = [0, 1].map(t => sides[t].reduce((a, f) => a + f.d + 2.2 * f.l, 0) * (flag[t] ? 2 : 1) + (base && base.team === t ? 3 : 0));
      if (sides[0].length && sides[1].length) {
        for (const t of [0, 1]) { const dmg = power[1 - t] * 0.03 * dt, tot = sides[t].reduce((a, f) => a + f.d + f.l, 0) || 1;
          for (const f of sides[t]) f.wear += dmg * (f.d + f.l) / tot; }
        if (!Wd.battle) Wd.battle = {}; if (!Wd.battle[k] || G.t - Wd.battle[k] > 25) { Wd.battle[k] = G.t; for (const t of [0, 1]) wmsg(G, t, `SQUADRONS ENGAGED AT ${x},${y}`, 'warn', true); }
      } else if (base) {
        const att = sides[1 - base.team]; if (!att.length) { base.siege = 0; continue; }
        base.siege = 1;
        base.hp -= power[1 - base.team] * 0.4 * dt;
        for (const f of att) f.wear += (flag[base.team] ? 0.12 : 0.06) * dt;
        if (base.hp <= 0) baseDown(G, base, 1 - base.team);
        else { base.alertT = (base.alertT || 0) - dt; if (base.alertT <= 0) { base.alertT = 20; wmsg(G, base.team, `STARBASE ${x},${y} UNDER SIEGE · SHIELDS ${Math.round(base.hp)}% · MAYDAY`, 'alert', true); ev(G, { e: 'siege', x, y, team: base.team }); } }
      }
    }
    // wear turns into losses; live 3D ships of that squadron explode
    for (const f of G.fleets.slice()) while (!f.decoy && f.wear >= 1 && f.d + f.l > 0) {
      f.wear -= 1; const kind = f.d > 0 ? 'darter' : 'lancer';
      const s = G.ships.find(s => s.fleet === f.id && s.kind === kind && s.hp > 0);
      if (s) { s.hp = 0.0001; s.sh = 0; damageShip(G, s, 1, -2, true); G.ships = G.ships.filter(o => o !== s); }
      else { if (kind === 'darter') f.d--; else f.l--; if (f.d + f.l <= 0) { G.fleets = G.fleets.filter(o => o !== f); Wd.score[1 - f.team].squads++; wmsg(G, f.team, `SQUADRON ${f.name} LOST AT ${f.x},${f.y}`, 'alert', true); wmsg(G, 1 - f.team, `ENEMY SQUADRON DESTROYED AT ${f.x},${f.y}`, 'good'); ev(G, { e: 'fleetdead', x: f.x, y: f.y }); } }
    }
    // starbase turrets shoot at an enemy flagship in their sector
    for (const b of G.bases) if (b.alive) for (const p of G.players) {
      if (!p || !p.alive || p.inTransit || p.team === b.team || p.sx !== b.x || p.sy !== b.y) continue;
      b.turretT = (b.turretT || 2) - dt; if (b.turretT > 0) continue; b.turretT = 2.2;
      const lead = V.madd(p.pos, fwdOf(p.q), p.speed * 0.8), aim = V.norm(V.sub(lead, BASE_POS));
      G.shots.push({ id: G.nextId++, own: -1, team: b.team, sk: key(b.x, b.y), pos: V.madd(BASE_POS, aim, 24), vel: V.mul(aim, G.C.plasmaV), life: 4, kind: 'plasma', tgt: p.idx });
      ev(G, { e: 'plasma', pos: BASE_POS, sk: key(b.x, b.y), kind: 'base' });
    }
    Wd.visT -= dt; if (Wd.visT <= 0) { Wd.visT = 0.5; warVision(G); }
    // the clock
    if (Wd.tLeft <= 60 && !Wd.oneMin) { Wd.oneMin = 1; msg(G, 'ONE MINUTE LEFT · SECTORS HELD DECIDE THE WAR', 'alert'); }
    if (Wd.tLeft <= 0 && !G.over) {
      const h = heldCount(G); Wd.held = h;
      const hp = [0, 1].map(t => G.bases.filter(b => b.alive && b.team === t).reduce((a, b) => a + b.hp, 0));
      const w = h[0] !== h[1] ? (h[0] > h[1] ? 0 : 1) : hp[0] !== hp[1] ? (hp[0] > hp[1] ? 0 : 1) : (Wd.score[0].squads + Wd.score[0].flag >= Wd.score[1].squads + Wd.score[1].flag ? 0 : 1);
      warEnd(G, w, h[0] !== h[1] ? `TIME · ${h[w]} SECTORS HELD TO ${h[1 - w]}` : 'TIME · SECTORS TIED, DECIDED ON STARBASE STRENGTH');
    }
  }
  /** everything side `team` is allowed to know. Never include hidden enemy data here. */
  function viewFor(G, team) {
    const Wd = G.war, vis = Wd.vis[team], edge = Wd.edge[team], jam = Wd.jam[team] > 0, me = G.players[team];
    const fleets = [];
    for (const f of G.fleets) {
      if (f.team === team) fleets.push({ id: f.id, own: 1, x: f.x, y: f.y, px: f.px, py: f.py, mt: f.mt, d: f.d, l: f.l, name: f.name, order: f.order, decoy: f.decoy ? 1 : 0, live: G.ships.some(s => s.fleet === f.id) ? 1 : 0 });
    }
    for (const id in Wd.seen[team]) {
      const s = Wd.seen[team][id], k = key(s.x, s.y), now = vis.has(k) && G.t - s.t < 1.2 && !jam && G.fleets.some(f => f.id === +id && f.x === s.x && f.y === s.y);
      const unsure = edge.has(k) || jam;
      fleets.push({ id: +id, own: 0, x: s.x, y: s.y, n: unsure ? 0 : s.n, age: Math.round(G.t - s.t), live: now ? 1 : 0 });
    }
    const bases = G.bases.filter(b => b.team === team || Wd.knownBases[team].has(b.id)).map(b => ({ id: b.id, own: b.team === team ? 1 : 0, x: b.x, y: b.y, alive: b.alive,
      hp: b.team === team || vis.has(key(b.x, b.y)) ? Math.round(b.hp) : -1, siege: b.team === team ? b.siege : 0, home: b.home ? 1 : 0 }));
    const foe = G.players[1 - team];
    const foeSeen = foe && foe.alive && !foe.inTransit && vis.has(key(foe.sx, foe.sy)) && !jam ? [foe.sx, foe.sy] : null;
    return { team, t: G.t, tLeft: Math.max(0, Wd.tLeft), len: Wd.len, layout: Wd.layout, res: Math.floor(Wd.res[team]), held: Wd.held[team],
      jam: Math.ceil(Wd.jam[team]), jamming: Math.ceil(Wd.jam[1 - team]), vis: [...vis], nebula: [...Wd.nebula],
      fleets, bases, probes: Wd.probes.filter(p => p.team === team).map(p => ({ x: p.x, y: p.y, t: Math.ceil(p.t), fly: p.fly > 0 ? 1 : 0 })),
      mines: Wd.mines.filter(m => m.team === team).map(m => ({ x: m.x, y: m.y, n: m.n })),
      builds: Wd.builds.filter(q => q.team === team).map(q => ({ t: Math.ceil(q.t) })),
      me: me ? [me.sx, me.sy] : null, foe: foeSeen, score: Wd.score[team] };
  }
  function threat(G) { return G.bases.filter(b => b.alive).map(b => ({ b, n: siegeCount(G, b), need: needFor(G, b), siege: b.siege, max: G.C.siege })); }

  root.SRSim = { W, H, SPEED, DRAIN, DIFFS, SYS, SYSNAME, KIND, BASE_POS, RANKS, MISSIONS, DCFG, V, Q, fwdOf, upOf, rightOf, turnToward, rng, clamp, key,
    newGame, addPlayer, stepPilot, stepWorld, startWarp, warpCost, thrCap, fleetAt, baseAt, siegeSlots, siegeCount, needFor, viewDir, threat, end, msg, kill, interval, cheb,
    WAR, LAYOUTS, warAct, viewFor, hostiles, findTarget, RIVAL, heldCount };
  if (typeof module !== 'undefined') module.exports = root.SRSim;
})(typeof window !== 'undefined' ? window : globalThis);
