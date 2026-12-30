/* Alex's Gridiron simulation. Fixed 60 Hz, yards, deterministic.
   Field: x 0..53.333 sideline to sideline, z 0..120 (goal lines at 10 and 110).
   Team 0 attacks +z when dir=+1. Host-authoritative; snapshots hide the
   opponent's play call until the snap. */
import { mulberry32, clamp, lerp, hypot } from './rng.js';
import { rosterFor, OFF_ROLES, DEF_ROLES, teamById } from './teams.js';
import { playById, FORMS, FRONTS, routePoint, offenseCalls, defenseCalls, OFF_PLAYS, DEF_PLAYS } from './plays.js';

export const STEP = 1 / 60;
export const FIELD_W = 53.333, MID_X = FIELD_W / 2;
export const GOAL_Z = [10, 110];

export const DEFAULT_SLIDERS = {
  passAcc: 50, runCov: 50, passCov: 50, puntAcc: 50, puntPow: 50,
  catchRel: 50, tackle: 50, blitz: 50, rain: 50, injury: 20,
  fgAcc: 50, kickPow: 50,
};

const SKILL = [
  { react: 0.38, acc: 2.4, tackle: 0.78, cover: 0.72, shed: 0.7, call: 0.55 },
  { react: 0.22, acc: 1.3, tackle: 0.95, cover: 0.9, shed: 0.9, call: 0.8 },
  { react: 0.1, acc: 0.55, tackle: 1.12, cover: 1.05, shed: 1.05, call: 0.95 },
];

function slider01(v) { return clamp((v == null ? 50 : v) / 50, 0.15, 2); }

export function createMatch(opts = {}) {
  const seed = (opts.seed == null ? 1 : opts.seed) >>> 0;
  const rng = mulberry32(seed);
  const homeId = opts.home || 'hk', awayId = opts.away || 'ir';
  const home = rosterFor(homeId, seed);
  const away = rosterFor(awayId, seed + 17);
  const qlen = opts.quarterLen == null ? 300 : opts.quarterLen; // seconds
  const G = {
    seed, rng, tick: 0, phase: 'dead',
    homeId, awayId, home, away,
    score: [0, 0], timeouts: [3, 3],
    quarter: 1, clock: qlen, qlen, playClock: 25,
    possession: 0, dir: 1, ballOn: 25, down: 1, toGo: 10, los: 35,
    firstDownZ: 45,
    weather: opts.weather || 'rain',
    wind: opts.wind == null ? 6 : opts.wind,
    wet: (opts.weather || 'rain') === 'clear' ? 0.1 : 0.7,
    sliders: Object.assign({}, DEFAULT_SLIDERS, opts.sliders || {}),
    difficulty: opts.difficulty == null ? 1 : opts.difficulty,
    players: [], ball: null, events: [], tape: [],
    offPlay: null, defPlay: null, pendingOff: null, pendingDef: null,
    user: opts.user || null, // { team, role, mode }
    user2: opts.user2 || null,
    input: [{ mx: 0, mz: 0, sprint: false, act: false, act2: false, aim: 0 }, { mx: 0, mz: 0, sprint: false, act: false, act2: false, aim: 0 }],
    skill: [{}, {}],
    stats: emptyStats(),
    drive: { plays: 0, yards: 0, start: 25 },
    message: '', callout: '',
    whistle: false, result: null, grade: null,
    scenario: opts.scenario || null,
    openingKick: true, twoMin: false, halved: false, ot: false, gameOver: false,
    lastPlay: null, replay: [],
    humanTeams: opts.humanTeams || [true, false],
    cpu: [false, true],
    fourth: !!opts.fourth,
    drill: opts.drill || null,
    clockRun: false, playTime: 0, deadTimer: 0,
    commentary: '',
  };
  if (opts.fourth) setupFourth(G, opts);
  else if (opts.drill === 'punt') setupPuntDrill(G, opts);
  else setupKickoff(G, 0);
  return G;
}

function emptyStats() {
  const mk = () => ({ pts: 0, passYd: 0, rushYd: 0, recYd: 0, cmp: 0, att: 0, td: 0, ints: 0, fum: 0, sacks: 0, punts: 0, puntYd: 0, fg: 0, fga: 0, kr: 0, pr: 0, tackles: 0, first: 0, plays: 0, pen: 0, top: 0 });
  return [mk(), mk()];
}

function setupFourth(G, opts) {
  G.fourth = true;
  G.quarter = 4; G.clock = 8; G.qlen = opts.quarterLen || 300;
  G.score = opts.score || [20, 24];
  G.possession = opts.possession == null ? 0 : opts.possession;
  G.dir = G.possession === 0 ? 1 : -1;
  G.los = G.dir > 0 ? 109 : 11; // opponent 1-yard line
  G.ballOn = 99; G.down = 4; G.toGo = 1;
  G.firstDownZ = G.dir > 0 ? 110 : 10;
  G.timeouts = [0, 0];
  G.openingKick = false;
  G.weather = opts.weather || 'rain';
  G.phase = 'select';
  G.message = 'FOURTH & ONE';
  G.callout = 'Fourth and goal at the one. Eight seconds. No timeouts.';
  spawnUnits(G, 'goal', 'goal');
}

function setupPuntDrill(G) {
  G.drill = 'punt';
  G.possession = 0; G.dir = 1; G.los = 40; G.ballOn = 30; G.down = 4; G.toGo = 8;
  G.phase = 'select'; G.openingKick = false;
  G.message = 'PUNT DRILL';
  spawnPunt(G);
}

function setupKickoff(G, kickingTeam) {
  G.openingKick = false;
  G.kickTeam = kickingTeam;
  G.possession = kickingTeam;
  G.dir = kickingTeam === 0 ? 1 : -1;
  G.los = kickingTeam === 0 ? 45 : 75;
  G.phase = 'select';
  G.stPlay = 'kickoff';
  G.message = 'KICKOFF';
  spawnKickoff(G, kickingTeam);
}

function yardLine(G, z) {
  const d = G.dir > 0 ? z - 10 : 110 - z;
  return clamp(Math.round(d), -10, 110);
}

function losZ(G) { return G.los; }

function spawnUnits(G, formName, frontName) {
  const form = FORMS[formName] || FORMS.iform;
  const front = FRONTS[frontName] || FRONTS.over;
  const offT = G.possession, defT = 1 - offT;
  const offR = offT === 0 ? G.home : G.away;
  const defR = defT === 0 ? G.home : G.away;
  const dir = G.dir;
  const ballX = MID_X, ballZ = G.los;
  G.players = [];
  const add = (ath, team, side, spot) => {
    const x = ballX + spot[0] * (dir > 0 ? 1 : -1);
    const z = ballZ + spot[1] * dir;
    G.players.push({
      id: G.players.length, ath, team, side, role: ath.role,
      name: ath.name, num: ath.num, skin: ath.skin,
      x, z, y: 0, vx: 0, vz: 0, face: dir > 0 ? 0 : Math.PI,
      ratings: ath.ratings, stam: 1, fat: 0, inj: 0,
      state: 'stance', assign: null, target: null, routeT: 0,
      engaged: -1, blockWin: 0, pressT: 0, actT: 0, played: 0, punched: 0, released: 0, userSkill: 0.55,
      hasBall: false, down: false, celebrated: false,
      homeX: x, homeZ: z,
    });
  };
  const offRoles = formName === 'gun' ? ['QB', 'HB', 'WRX', 'WRZ', 'SLOT', 'TE', 'LT', 'LG', 'C', 'RG', 'RT']
    : formName === 'punt' || formName === 'fg' ? ['QB', 'HB', 'WRX', 'WRZ', 'TE', 'LT', 'LG', 'C', 'RG', 'RT', 'FB']
    : ['QB', 'HB', 'FB', 'WRX', 'WRZ', 'TE', 'LT', 'LG', 'C', 'RG', 'RT'];
  for (const role of offRoles) {
    let ath = offR.offense.find(p => p.role === role);
    if (!ath && role === 'SLOT') {
      const wr = offR.offense.find(p => p.role === 'WRZ') || offR.offense.find(p => p.role === 'WRX');
      ath = Object.assign({}, wr, { role: 'SLOT', id: (wr && wr.id) + '-slot', num: 14 });
    }
    if (!ath) ath = offR.specialists.find(p => p.role === role) || offR.specialists[0];
    const spot = form[role] || [0, -2];
    add(ath, offT, 'off', spot);
  }
  const defRoles = frontName === 'nickel'
    ? ['LE', 'DT', 'NT', 'RE', 'LOLB', 'MLB', 'ROLB', 'LCB', 'RCB', 'FS', 'SS']
    : ['LE', 'NT', 'DT', 'RE', 'LOLB', 'MLB', 'ROLB', 'LCB', 'RCB', 'FS', 'SS'];
  for (const role of defRoles) {
    const ath = defR.defense.find(p => p.role === role);
    let spot = front[role] || [0, 5];
    if (G.fourth && (role === 'FS' || role === 'SS') && spot[1] > 7.2) spot = [spot[0], 7.2];
    add(ath, defT, 'def', spot);
  }
  G.ball = { x: ballX, z: ballZ, y: 0.4, vx: 0, vz: 0, vy: 0, carrier: -1, live: false, thrown: false, kicked: false, spin: 0 };
  const c = G.players.find(p => p.side === 'off' && p.role === 'C');
  if (c) { G.ball.x = c.x; G.ball.z = c.z + 0.2 * dir; }
}

function spawnKickoff(G, kickingTeam) {
  G.players = [];
  const kickDir = kickingTeam === 0 ? 1 : -1;
  const recT = 1 - kickingTeam;
  const kR = kickingTeam === 0 ? G.home : G.away;
  const rR = recT === 0 ? G.home : G.away;
  const add = (ath, team, side, x, z, role) => {
    G.players.push({
      id: G.players.length, ath, team, side, role: role || ath.role,
      name: ath.name, num: ath.num, skin: ath.skin,
      x, z, y: 0, vx: 0, vz: 0, face: kickDir > 0 ? 0 : Math.PI,
      ratings: ath.ratings, stam: 1, fat: 0, inj: 0,
      state: 'stance', assign: null, target: null, routeT: 0,
      engaged: -1, blockWin: 0, pressT: 0, actT: 0, played: 0, punched: 0, released: 0, userSkill: 0.55,
      hasBall: false, down: false, homeX: x, homeZ: z,
    });
  };
  const kz = kickingTeam === 0 ? 45 : 75;
  add(kR.specialists[0], kickingTeam, 'off', MID_X, kz - 8.5 * kickDir, 'K');
  const cover = kR.offense.concat(kR.defense).slice(0, 10);
  for (let i = 0; i < 10; i++) {
    const lane = (i - 4.5) * 4.6;
    add(cover[i], kickingTeam, 'off', MID_X + lane, kz - 1.1 * kickDir, i < 2 ? 'GUN' : 'COV');
  }
  add(rR.offense.find(p => p.role === 'HB'), recT, 'def', MID_X + 2, kickDir > 0 ? 102 : 18, 'KR');
  add(rR.offense.find(p => p.role === 'WRZ') || rR.defense[0], recT, 'def', MID_X - 6, kickDir > 0 ? 96 : 24, 'KR');
  const blk = rR.offense.concat(rR.defense).slice(0, 9);
  for (let i = 0; i < 9; i++) {
    add(blk[i], recT, 'def', MID_X + (i - 4) * 4.4, kickDir > 0 ? 78 : 42, 'RET');
  }
  G.ball = { x: MID_X, z: kz, y: 0.3, vx: 0, vz: 0, vy: 0, carrier: -1, live: false, thrown: false, kicked: false, spin: 0 };
  G.dir = recT === 0 ? 1 : -1;
}

function spawnPunt(G) {
  spawnUnits(G, 'punt', 'under');
  const p = G.players.find(q => q.side === 'off' && q.role === 'QB');
  if (p) { p.role = 'P'; p.z = G.los - 14.5 * G.dir; p.homeZ = p.z; }
  const kr = G.players.find(q => q.side === 'def' && (q.role === 'FS' || q.role === 'HB'));
  if (kr) { kr.role = 'PR'; kr.z = G.los + 42 * G.dir; kr.x = MID_X; kr.homeZ = kr.z; }
}

function spawnFG(G, xp) {
  spawnUnits(G, 'fg', 'goal');
  const qb = G.players.find(q => q.side === 'off' && q.role === 'QB');
  if (qb) { qb.role = 'H'; qb.z = G.los - 7.2 * G.dir; }
  const kAth = (G.possession === 0 ? G.home : G.away).specialists[0];
  G.players.push({
    id: G.players.length, ath: kAth, team: G.possession, side: 'off', role: 'K',
    name: kAth.name, num: kAth.num, skin: kAth.skin,
    x: MID_X, z: G.los - 8.5 * G.dir, y: 0, vx: 0, vz: 0, face: G.dir > 0 ? 0 : Math.PI,
    ratings: kAth.ratings, stam: 1, fat: 0, inj: 0, state: 'stance', assign: null, target: null, routeT: 0,
    engaged: -1, blockWin: 0, pressT: 0, actT: 0, userSkill: 0.55, hasBall: false, down: false,
    homeX: MID_X, homeZ: G.los - 8.5 * G.dir,
  });
  G.xpTry = !!xp;
}

function P(G, pred) { return G.players.find(pred); }
function byRole(G, side, role) { return G.players.find(p => p.side === side && p.role === role); }
function offense(G) { return G.players.filter(p => p.side === 'off'); }
function defense(G) { return G.players.filter(p => p.side === 'def'); }

export function setCalls(G, offId, defId) {
  G.pendingOff = offId; G.pendingDef = defId;
}

export function callTimeout(G, team) {
  if (!G || G.fourth || G.gameOver) return false;
  if (G.phase !== 'dead' && G.phase !== 'select' && G.phase !== 'presnap' && G.phase !== 'film') return false;
  if (!G.timeouts || G.timeouts[team] <= 0) return false;
  G.timeouts[team]--;
  G.clockRun = false;
  G.message = 'TIMEOUT';
  G.commentary = 'Timeout.';
  log(G, 'timeout', { team });
  return true;
}

export function audible(G, offId) {
  if (G.phase !== 'presnap' && G.phase !== 'select') return;
  G.pendingOff = offId;
  log(G, 'audible', { play: offId });
}

export function lockAndSnap(G) {
  if (G.stPlay === 'kickoff' || G.stPlay === 'onside') {
    G.offPlay = playById(G.stPlay); G.defPlay = { id: 'return', name: 'Return' };
    beginLive(G); return;
  }
  if (G.stPlay === 'punt' || G.drill === 'punt') {
    G.offPlay = playById('punt'); G.defPlay = playById(G.pendingDef || 'cover3');
    spawnPunt(G); beginLive(G); return;
  }
  if (G.stPlay === 'fg' || G.stPlay === 'xp') {
    G.offPlay = playById(G.stPlay); G.defPlay = playById('goal');
    spawnFG(G, G.stPlay === 'xp'); beginLive(G); return;
  }
  const off = playById(G.pendingOff || 'inside');
  const def = playById(G.pendingDef || 'cover3');
  G.offPlay = off; G.defPlay = def;
  const form = off.form || 'iform';
  const front = def.front || 'over';
  spawnUnits(G, form, front);
  applyStoredSkill(G);
  assignPlay(G, off, def);
  G.phase = 'presnap';
  G.playClock = 25;
  log(G, 'align', { off: off.id, def: def.id });
  G.commentary = (G.down === 4 ? 'Fourth' : ordinal(G.down)) + ' and ' + G.toGo + '. Set.';
}

export function snap(G) {
  if (G.phase !== 'presnap' && G.phase !== 'select') return;
  if (G.phase === 'select') lockAndSnap(G);
  if (G.stPlay) { beginLive(G); return; }
  beginLive(G);
}

function beginLive(G) {
  G.phase = 'live';
  G.whistle = false; G.result = null; G.playTime = 0; G.clockRun = true; G.punted = false; G.faked = false; G.turnover = null; G.catchAt = null;
  for (const p of G.players) { p.played = 0; p.punched = 0; p.released = 0; }
  G.ball.live = true;
  const c = byRole(G, 'off', 'C') || G.players.find(p => p.role === 'LS' || p.role === 'C');
  const qb = byRole(G, 'off', 'QB') || byRole(G, 'off', 'P') || byRole(G, 'off', 'H') || byRole(G, 'off', 'K');
  if (G.offPlay && (G.offPlay.type === 'kickoff' || G.offPlay.type === 'onside' || G.stPlay === 'kickoff')) {
    G.kickPending = true;
  } else if (G.offPlay && G.offPlay.type === 'punt') {
    if (c) { G.ball.carrier = -1; }
    // long snap to punter after a beat — handled in tick
    G.ball.carrier = c ? c.id : -1;
    if (c) c.hasBall = true;
    G.snapTo = 'P';
  } else if (G.offPlay && (G.offPlay.type === 'fg' || G.offPlay.type === 'xp')) {
    G.ball.carrier = c ? c.id : -1;
    if (c) c.hasBall = true;
    G.snapTo = 'H';
  } else {
    if (qb) { G.ball.carrier = qb.id; qb.hasBall = true; G.ball.x = qb.x; G.ball.z = qb.z; }
  }
  log(G, 'snap', { t: G.tick });
  G.commentary = 'The snap.';
  recordTape(G);
}

function assignPlay(G, off, def) {
  for (const p of offense(G)) {
    p.assign = { kind: 'off', route: (off.routes && off.routes[p.role]) || null, block: (off.blocks && off.blocks[p.role]) || null };
    if (p.role === 'QB') p.assign.route = off.routes && off.routes.QB || (off.type === 'pass' ? 'drop' : 'mesh');
    if (off.carrier === p.role) p.assign.carry = true;
  }
  const manMap = { LCB: 'WRX', RCB: 'WRZ', SS: 'TE', MLB: 'HB', LOLB: 'FB', ROLB: 'SLOT', FS: 'WRX', NT: 'C', DT: 'RG', LE: 'LT', RE: 'RT' };
  for (const p of defense(G)) {
    p.assign = { kind: 'def', cover: def.cover, man: manMap[p.role] || null, rush: isRusher(p.role, def), gap: gapOf(p.role) };
    if (def.blitz && def.blitz.includes(p.role)) p.assign.rush = true;
    if (def.blitz && def.blitz.includes('SS') && p.role === 'FS') p.assign.man = 'TE';
    if (def.contain && (p.role === 'LE' || p.role === 'RE' || p.role === 'LOLB' || p.role === 'ROLB')) p.assign.contain = true;
  }
}

function isRusher(role, def) {
  if (['LE', 'RE', 'DT', 'NT'].includes(role)) return true;
  if (def.rush >= 5 && (role === 'MLB' || role === 'LOLB')) return true;
  if (def.rush >= 6 && role === 'ROLB') return true;
  return false;
}
function gapOf(role) {
  return { NT: 0, DT: 1, LE: -2, RE: 2, MLB: 0, LOLB: -1, ROLB: 1 }[role] || 0;
}

function log(G, type, data) {
  G.events.push(Object.assign({ t: G.tick, type }, data || {}));
}

function recordTape(G) {
  if (G.tick % 2) return;
  G.tape.push({
    t: G.tick,
    ball: { x: G.ball.x, z: G.ball.z, y: G.ball.y, c: G.ball.carrier },
    pl: G.players.map(p => [+p.x.toFixed(2), +p.z.toFixed(2), p.state, p.face]),
  });
  if (G.tape.length > 900) G.tape.shift();
}

export function setInput(G, slot, inp) {
  G.input[slot] = Object.assign(G.input[slot] || {}, inp);
}

export function setUserSkill(G, role, skill) {
  const p = G.players.find(q => q.role === role);
  if (p) p.userSkill = skill;
  G.skill[0][role] = skill;
}

function applyStoredSkill(G) {
  for (const p of G.players) {
    if (G.user && p.team === G.user.team && G.skill[0] && G.skill[0][p.role] != null) p.userSkill = G.skill[0][p.role];
    if (G.user2 && p.team === G.user2.team && G.skill[1] && G.skill[1][p.role] != null) p.userSkill = G.skill[1][p.role];
  }
}

function userOf(G, p) {
  const u = G.user;
  if (u && p.team === u.team && (u.mode === 'team' ? isTeamControlled(G, p) : p.role === u.role)) return 0;
  const u2 = G.user2;
  if (u2 && p.team === u2.team && (u2.mode === 'team' ? isTeamControlled(G, p) : p.role === u2.role)) return 1;
  return -1;
}

function isTeamControlled(G, p) {
  if (G.ball.carrier === p.id) return true;
  if (p.side === 'off' && p.role === 'QB' && G.ball.carrier >= 0 && G.players[G.ball.carrier].role === 'QB') return true;
  if (p.side === 'def') {
    const car = G.ball.carrier >= 0 ? G.players[G.ball.carrier] : null;
    if (!car) return p.role === 'MLB' || p.role === 'FS';
    let best = null, bd = 1e9;
    for (const d of defense(G)) { const dist = hypot(d.x - car.x, d.z - car.z); if (dist < bd) { bd = dist; best = d; } }
    return best === p;
  }
  return false;
}

function skillOf(G, p) {
  const slot = userOf(G, p);
  if (slot >= 0) {
    if (G.skill[slot] && G.skill[slot][p.role] != null) return G.skill[slot][p.role];
    return p.userSkill;
  }
  return 0.5 + (SKILL[G.difficulty].call - 0.5) * (p.team === G.possession ? 0.2 : 0.15);
}

export function step(G) {
  if (G.gameOver) return;
  G.tick++;
  if (G.phase === 'dead' || G.phase === 'film' || G.phase === 'select' || G.phase === 'presnap') {
    if (G.phase === 'presnap' || G.phase === 'select') {
      G.playClock -= STEP;
      if (G.playClock <= 0 && G.phase === 'presnap') penalty(G, 'delay', G.possession);
    }
    if (G.phase === 'dead') {
      G.deadTimer -= STEP;
      if (G.deadTimer <= 0) afterDead(G);
    }
    return;
  }
  if (G.phase !== 'live') return;
  G.playTime += STEP;
  if (G.clockRun && G.clock > 0 && !G.fourth) G.clock = Math.max(0, G.clock - STEP);
  if (G.fourth) G.clock = Math.max(0, G.clock - STEP);

  applyActions(G);
  movePlayers(G);
  resolveBlocks(G);
  resolveBall(G);
  resolveTackles(G);
  resolveCatch(G);
  checkBounds(G);
  recordTape(G);
  if (G.playTime > 12 && G.ball.kicked) endPlay(G, G.result || { type: 'touchback' });
  if (G.playTime > 14) endPlay(G, G.result || { type: 'tackle', yards: yardsGained(G) });
}

function applyActions(G) {
  for (const p of G.players) {
    const slot = userOf(G, p);
    const inp = slot >= 0 ? G.input[slot] : null;
    if (inp && inp.act && p.actT <= 0) {
      p.actT = 0.45;
      p.played = 1;
      doAction(G, p, inp);
    }
    if (p.actT > 0) p.actT -= STEP;
    if (inp && (inp.mx || inp.mz)) p.userDrive = inp;
    else p.userDrive = null;
  }
}

function doAction(G, p, inp) {
  const sk = skillOf(G, p);
  if (p.side === 'off' && p.role === 'QB' && G.ball.carrier === p.id && G.offPlay && G.offPlay.type === 'pass') {
    throwBall(G, p, inp, sk);
  } else if (p.hasBall) {
    p.state = 'juke'; p.jukeT = 0.28; log(G, 'juke', { id: p.id, role: p.role });
  } else if (p.side === 'off' && ['LT', 'LG', 'C', 'RG', 'RT', 'TE', 'FB'].includes(p.role)) {
    p.pressT = 0.55; p.punched = 1; p.state = 'punch';
    log(G, 'punch', { id: p.id, role: p.role, skill: sk });
  } else if (p.side === 'def' && ['LE', 'RE', 'DT', 'NT', 'LOLB', 'MLB', 'ROLB'].includes(p.role)) {
    p.pressT = 0.55; p.state = 'rushmove';
    log(G, 'rushmove', { id: p.id, role: p.role, skill: sk });
  } else if (p.side === 'def') {
    p.pressT = 0.55; p.state = 'break';
    log(G, 'break', { id: p.id, role: p.role });
  } else if (p.role === 'K' || p.role === 'P') {
    kickBall(G, p, p.role === 'P' ? 'punt' : 'fg');
  } else if (['WRX', 'WRZ', 'SLOT', 'TE', 'HB'].includes(p.role)) {
    p.pressT = 0.45; p.released = 1; log(G, 'release', { id: p.id, role: p.role, skill: sk });
  }
}

function throwBall(G, qb, inp, sk) {
  const recs = offense(G).filter(p => p !== qb && ['WRX', 'WRZ', 'SLOT', 'TE', 'HB', 'FB'].includes(p.role));
  let tgt = recs[0], best = -1e9;
  const aim = inp && inp.aim != null ? inp.aim : 0;
  for (const r of recs) {
    const sep = separation(G, r);
    const corner = coverageSep(G, r);
    const depth = (r.z - qb.z) * G.dir;
    const route = r.assign && r.assign.route;
    const outlet = route === 'check' || route === 'flat' || route === 'screen' || route === 'bubble';
    const slant = route === 'slant' ? corner * 0.85 : 0;
    const score = sep * (1.15 + sk * 0.55) + slant + skillOf(G, r) * 1.6 + Math.max(-1, depth) * 0.55 - (outlet ? 5 : 0) - (depth < 1.2 ? 3 : 0) - Math.abs((r.x - MID_X) / 20 - aim) - (sep < 1.8 ? 3.2 : 0) + (G.offPlay && G.offPlay.id === 'boot' && r.role === 'TE' ? 1.1 : 0);
    if (score > best) { best = score; tgt = r; }
  }
  if (G.offPlay && G.offPlay.id === 'boot') {
    const te = byRole(G, 'off', 'TE');
    if (te) tgt = te;
  }
  if (G.offPlay && G.offPlay.id === 'slant') {
    const left = byRole(G, 'off', 'WRX'), right = byRole(G, 'off', 'WRZ');
    if (left && right) {
      const sl = coverageSep(G, left) + skillOf(G, left) * 1.7 - skillOf(G, nearestCorner(G, left)) * 1.3;
      const sr = coverageSep(G, right) + skillOf(G, right) * 1.7 - skillOf(G, nearestCorner(G, right)) * 1.3;
      tgt = sl >= sr ? left : right;
    }
  }
  if (!tgt) return;
  const dist = hypot(tgt.x - qb.x, tgt.z - qb.z);
  const pressure = nearestDef(G, qb);
  const accS = slider01(G.sliders.passAcc);
  const wet = G.wet * 0.35;
  const shortThrow = dist < 20;
  let err = (0.92 / accS) * (SKILL[G.difficulty].acc) * (0.28 + (1 - sk) * 1.55) * (pressure < 2.2 && !shortThrow ? 1.55 : 1) * (1 + wet);
  err *= 0.55 + (100 - qb.ratings.acc) / 80;
  if (shortThrow) err *= 0.32 + (1 - sk) * 0.16;
  const ex = (G.rng() - 0.5) * err * 2, ez = (G.rng() - 0.5) * err * 2;
  const flight = clamp(dist / (dist < 20 ? 24 : 17), 0.28, 2.15);
  const lead = flight * (dist < 20 ? 0.62 : 0.92);
  let lx = tgt.vx * lead, lz = tgt.vz * lead;
  const route = tgt.assign && tgt.assign.route;
  if (route && dist >= 20) {
    const side = (tgt.role === 'WRX' || tgt.role === 'SLOT' || tgt.homeX < MID_X) ? -1 : 1;
    const t0 = G.playTime * 0.96;
    const now = routePoint(route, t0, side);
    const later = routePoint(route, t0 + flight * 0.96, side);
    lx = (later[0] - now[0]) * (G.dir > 0 ? 1 : -1);
    lz = (later[1] - now[1]) * G.dir;
  }
  const mag = hypot(lx, lz);
  const leadCap = dist < 20 ? 1.35 : 14;
  if (mag > leadCap) { lx *= leadCap / mag; lz *= leadCap / mag; }
  const tx = tgt.x + lx + ex, tz = tgt.z + lz + ez;
  qb.hasBall = false; G.ball.carrier = -1; G.ball.passer = qb.id;
  G.ball.thrown = true; G.ball.live = true;
  G.ball.x = qb.x; G.ball.z = qb.z + 0.4 * G.dir; G.ball.y = 1.9;
  G.ball.vx = (tx - qb.x) / flight; G.ball.vz = (tz - G.ball.z) / flight;
  G.ball.vy = dist < 20 ? ((1.2 - 1.9) / flight + 16 * flight) : 16 * flight + 1.4;
  G.ball.target = tgt.id; G.ball.flight = flight; G.ball.age = 0;
  G.stats[G.possession].att++;
  qb.state = 'throw';
  log(G, 'throw', { from: qb.id, to: tgt.id, err: +err.toFixed(2), dist: +dist.toFixed(1), pressure: +pressure.toFixed(2) });
  G.commentary = pressure < 2.2 ? 'Throwing under pressure.' : 'The pass is in the air.';
}

function kickBall(G, k, kind) {
  const powS = slider01(kind === 'punt' ? G.sliders.puntPow : G.sliders.kickPow);
  const accS = slider01(kind === 'punt' ? G.sliders.puntAcc : G.sliders.fgAcc);
  const sk = skillOf(G, k);
  let dist = kind === 'punt' ? 42 * powS * (0.85 + sk * 0.2) : kind === 'kickoff' ? 62 * powS : kind === 'onside' ? 12 : 38 * powS;
  dist *= 0.92 + k.ratings.kck / 400;
  const wind = G.wind * (kind === 'punt' || kind === 'kickoff' ? 0.35 : 0.12);
  const miss = (1.1 / accS) * (1.1 - sk) * (kind === 'onside' ? 4 : 2.2);
  const aimX = (G.rng() - 0.5) * miss * 2 + wind * 0.15;
  const dir = k.team === G.possession || kind === 'kickoff' || kind === 'onside' ? (G.stPlay === 'kickoff' || G.stPlay === 'onside' ? (G.kickTeam === 0 ? 1 : -1) : G.dir) : G.dir;
  G.ball.carrier = -1; k.hasBall = false;
  G.ball.kicked = true; G.ball.thrown = false; G.ball.live = true;
  G.ball.x = k.x; G.ball.z = k.z; G.ball.y = 0.4;
  const vy0 = kind === 'punt' ? 18 : kind === 'kickoff' ? 16 : 15;
  const hang = Math.max(0.7, 2 * vy0 / 32);
  G.ball.vx = aimX / hang;
  G.ball.vz = (dir * dist) / hang;
  G.ball.vy = vy0;
  G.ball.age = 0; G.ball.kind = kind;
  k.state = 'kick';
  log(G, 'kick', { kind, dist: +dist.toFixed(1), miss: +miss.toFixed(2) });
  if (kind === 'punt') { G.stats[G.possession].punts++; }
  if (kind === 'fg' || kind === 'xp') G.stats[G.possession].fga += kind === 'fg' ? 1 : 0;
}

function movePlayers(G) {
  const dir = G.dir;
  const wet = 1 - G.wet * 0.12;
  for (const p of G.players) {
    if (p.down) continue;
    p.fat = clamp(p.fat + (hypot(p.vx, p.vz) > 6 ? STEP * 0.04 : -STEP * 0.02), 0, 0.45);
    const skMove = skillOf(G, p);
    const top = topSpeed(p) * wet * (1 - p.fat) * (p.inj ? 0.82 : 1) * (0.86 + skMove * 0.28);
    let tx = p.x, tz = p.z;
    const slot = userOf(G, p);
    if (p.userDrive && slot >= 0) {
      tx = p.x + p.userDrive.mx * 4;
      tz = p.z + p.userDrive.mz * 4;
      if (p.userDrive.sprint) { /* faster via top */ }
    } else {
      const d = desired(G, p);
      tx = d.x; tz = d.z;
    }
    if (p.engaged >= 0 && p.side === 'off') {
      const d = G.players[p.engaged];
      if (d) { tx = lerp(tx, d.x, 0.35); tz = lerp(tz, d.z - 0.4 * dir, 0.2); }
    }
    const dx = tx - p.x, dz = tz - p.z, dist = hypot(dx, dz) || 1;
    const chasing = p.side === 'def' && G.ball.carrier >= 0 && G.players[G.ball.carrier] && G.players[G.ball.carrier].side === 'off' && G.players[G.ball.carrier].role !== 'QB';
    const spd = Math.min(top * (p.userDrive && p.userDrive.sprint ? 1.08 : 1) * (chasing ? 1.1 : 1), dist / STEP);
    const ax = (dx / dist) * spd, az = (dz / dist) * spd;
    p.vx = lerp(p.vx, ax, 0.28); p.vz = lerp(p.vz, az, 0.28);
    p.x = clamp(p.x + p.vx * STEP, 0.4, FIELD_W - 0.4);
    p.z = clamp(p.z + p.vz * STEP, 0.3, 119.7);
    if (hypot(p.vx, p.vz) > 0.4) p.face = Math.atan2(p.vx, p.vz);
    if (p.hasBall) { G.ball.x = p.x; G.ball.z = p.z; G.ball.y = 1.1; G.ball.carrier = p.id; }
    if (p.jukeT > 0) { p.jukeT -= STEP; p.x += Math.sin(p.face + 1.2) * 0.08; }
    p.state = p.hasBall ? 'carry' : (hypot(p.vx, p.vz) > 1.2 ? 'run' : (p.state === 'punch' || p.state === 'rushmove' ? p.state : 'stance'));
  }
}

function topSpeed(p) {
  const base = { QB: 7.4, HB: 8.7, FB: 7.6, WRX: 8.9, WRZ: 8.85, SLOT: 8.8, TE: 7.7, LT: 6.5, LG: 6.4, C: 6.3, RG: 6.4, RT: 6.5,
    LE: 7.8, RE: 7.9, DT: 6.9, NT: 6.5, LOLB: 8.0, MLB: 7.9, ROLB: 8.05, LCB: 8.95, RCB: 8.9, FS: 8.7, SS: 8.4,
    K: 6.8, P: 6.8, H: 7.0, KR: 8.7, PR: 8.7, GUN: 8.2, COV: 8.0, RET: 7.6 }[p.role] || 7.5;
  return base * (0.86 + p.ratings.spd / 400);
}

function desired(G, p) {
  const dir = G.dir;
  const play = G.offPlay, def = G.defPlay;
  if (G.stPlay === 'kickoff' || G.stPlay === 'onside' || (play && (play.type === 'kickoff' || play.type === 'onside'))) return desireKick(G, p);
  if (play && play.type === 'punt') return desirePunt(G, p);
  if (play && (play.type === 'fg' || play.type === 'xp')) return desireFG(G, p);
  if (play && play.type === 'kneel' && p.role === 'QB') return { x: p.x, z: p.z };
  if (play && play.type === 'spike' && p.role === 'QB' && G.playTime > 0.4) return { x: p.x, z: p.z };

  if (p.side === 'off') return desireOff(G, p, play, dir);
  return desireDef(G, p, def, dir);
}

function desireOff(G, p, play, dir) {
  const sk = skillOf(G, p);
  const qb = byRole(G, 'off', 'QB');
    if (p.hasBall) {
    if (p.role === 'QB' && play && play.type === 'run' && !play.sneak && !play.draw) {
      return { x: p.homeX, z: p.homeZ + 0.15 * dir }; // mesh, wait for the handoff
    }
    if (p.role === 'QB' && play && play.sneak) {
      const lane = holeQuality(G, play);
      const surge = 6.2 + lane * 2.0 + (sk - 0.5) * 1.8;
      return { x: MID_X + (sk - 0.5) * 0.4, z: p.z + surge * dir };
    }
    if (p.role === 'QB' && play && play.type === 'pass') {
      if (play.playAction && G.playTime < 1.05) return { x: p.homeX, z: p.homeZ + 0.5 * dir };
      if (play.routes && play.routes.QB === 'bootR') return { x: p.homeX + 7 * (dir > 0 ? 1 : -1), z: G.los - 0.4 * dir };
      const drop = (play.drop || 5);
      if (G.playTime < 0.35 + drop * 0.08) return { x: MID_X, z: G.los - drop * dir };
      const pr = nearestDef(G, p);
      if (pr < 2.0 && sk > 0.4) return { x: p.x + (p.x >= MID_X ? 2.4 : -2.4), z: p.z + 1.2 * dir };
      return { x: p.x, z: p.z };
    }
    const hole = (play && play.hole) || 0;
    const lane = holeQuality(G, play);
    const cut = (sk - 0.5) * 2.4 + (lane < 0 ? (p.x > MID_X ? -2.2 : 2.2) : 0);
    const press = G.playTime < 0.7 ? 0.7 : 1;
    const goalPush = (G.fourth && lane > -0.05) ? 1.8 + (sk - 0.5) * 1.4 : (G.ballOn >= 97 && lane > 0.15) ? 0.8 : 0;
    return { x: MID_X + (hole + cut) * (dir > 0 ? 1 : -1), z: p.z + (8.0 + lane * 4.2 + goalPush + (sk - 0.5) * 1.8) * dir * press };
  }
  if (p.role === 'QB') return { x: p.x, z: p.z };
  // handoff moment
  if (play && play.type === 'run' && play.carrier === p.role && G.ball.carrier >= 0 && G.players[G.ball.carrier].role === 'QB') {
    return { x: qb.x, z: qb.z - 0.2 * dir };
  }
  if (p.assign && p.assign.route && !['stalk', 'base', 'down', 'reach', 'lead', 'kick', 'dive'].includes(p.assign.route) && play && play.type === 'pass') {
    const side = (p.role === 'WRX' || p.role === 'LCB' || p.homeX < MID_X) ? -1 : 1;
    const rp = routePoint(p.assign.route, G.playTime * 0.96, side);
    let rx = p.homeX + rp[0] * (dir > 0 ? 1 : -1);
    const rz = p.homeZ + rp[1] * dir;
    const coverMan = nearestDefPlayer(G, p);
    if (coverMan && hypot(coverMan.x - p.x, coverMan.z - p.z) < 4.2) {
      rx += (p.x >= coverMan.x ? 1 : -1) * (0.08 + sk * 0.55 + (p.released ? 0.7 : 0));
    }
    return { x: rx, z: rz };
  }
  // blocking
  const tgt = blockTarget(G, p, play);
  if (tgt) {
    const pull = play && play.pull === p.role;
    if (pull) return { x: tgt.x, z: tgt.z - 0.3 * dir };
    const qb = byRole(G, 'off', 'QB');
    // A beaten rusher who has crossed behind the blocker is no longer this blocker's man.
    if ((tgt.z - p.z) * dir < -0.55) return { x: p.homeX, z: p.homeZ + 0.35 * dir };
    // Stay between the rusher and the quarterback instead of chasing him into the backfield.
    if (play && play.type === 'pass' && qb) {
      return { x: lerp(tgt.x, qb.x, 0.28), z: lerp(tgt.z, qb.z, 0.22) };
    }
    return { x: tgt.x, z: tgt.z - 0.15 * dir };
  }
  if (['WRX', 'WRZ', 'SLOT', 'TE'].includes(p.role)) {
    const d = nearestDefPlayer(G, p);
    if (d) return { x: d.x, z: d.z };
  }
  return { x: p.homeX, z: p.homeZ + 1.5 * dir };
}

function desireDef(G, p, def, dir) {
  const sk = skillOf(G, p);
  const car = G.ball.carrier >= 0 ? G.players[G.ball.carrier] : null;
  const qb = byRole(G, 'off', 'QB');
  if (G.ball.thrown || G.ball.kicked) {
    const dist = hypot(p.x - G.ball.x, p.z - G.ball.z);
    const man = p.assign && p.assign.man ? byRole(G, 'off', p.assign.man) : null;
    const keyed = man && hypot(man.x - G.ball.x, man.z - G.ball.z) < 5.5;
    const range = ((p.role === 'FS' || p.role === 'SS') ? 3.1 + sk * 2.2 : 5.0 + sk * 2.6) + (p.pressT > 0 || p.played ? 2.4 : 0);
    if (dist < range || keyed) {
      const lead = 0.03 + sk * 0.16;
      return { x: G.ball.x + G.ball.vx * lead, z: G.ball.z + G.ball.vz * lead };
    }
    if (man) return { x: man.x, z: man.z + 1.1 * dir };
  }
  const blocker = offense(G).find(o => o.engaged === p.id);
  if (blocker && blocker.blockWin >= -0.18) {
    return { x: blocker.x, z: blocker.z + 0.45 * dir };
  }
  if (G.offPlay && G.offPlay.type === 'run' && !(p.assign && p.assign.rush) && ['LOLB', 'MLB', 'ROLB', 'FS', 'SS'].includes(p.role)) {
    const holeX = MID_X + ((G.offPlay.hole || 0) * (dir > 0 ? 1 : -1));
    const sneak = !!G.offPlay.sneak;
    const liveCar = car && (car.role !== 'QB' || sneak) ? car : null;
    const short = G.fourth || G.ballOn >= 95;
    const fillAt = short ? (sneak ? 0.22 : 0.16) : 1.05;
    if (G.playTime > fillAt) {
      const declared = liveCar && ((liveCar.z - G.los) * dir > 0.35 || G.playTime > 1.35);
      const tx = short || declared ? (liveCar ? liveCar.x : holeX) : holeX;
      const tz = short || declared ? (liveCar ? liveCar.z : G.los + 1.1 * dir) : G.los + 1.6 * dir;
      const close = short ? 0.42 + sk * 0.4 : 0.28 + sk * 0.34;
      return { x: lerp(p.x, tx, close), z: lerp(p.z, tz, close) };
    }
  }
  if (car && car.side === 'off' && car.role !== 'QB') {
    const crossed = (car.z - G.los) * dir > 0.6;
    const late = G.playTime > 1.2;
    const db = ['LCB', 'RCB', 'FS', 'SS'].includes(p.role);
    if (crossed || late || (db && G.playTime > 0.85)) {
      const lead = 0.15 + sk * 0.25;
      return { x: car.x + car.vx * lead, z: car.z + car.vz * lead };
    }
  }
  if (p.assign && p.assign.rush) {
    const gap = { LE: -3.4, DT: -1.1, NT: 1.15, RE: 3.4, LOLB: -4.4, MLB: 0.2, ROLB: 4.4 }[p.role] || 0;
    const lane = p.assign.contain ? (p.x < MID_X ? -1 : 1) * 1.6 : gap;
    const runCar = car && G.offPlay && G.offPlay.type === 'run' && (car.role !== 'QB' || G.offPlay.sneak) ? car : null;
    const tgt = runCar || qb || car;
    const getoff = 0.55 + sk * 0.45;
    const beaten = tgt && (p.z - tgt.z) * dir < 1.15;
    if (tgt && beaten) return { x: tgt.x, z: tgt.z };
    if (tgt && G.playTime > 0.12 / getoff) {
      const short = G.fourth || G.ballOn >= 95;
      if (runCar && short) return { x: lerp(MID_X + lane * (dir > 0 ? 1 : -1), runCar.x, 0.18 + sk * 0.78), z: runCar.z };
      if (runCar && (runCar.z - G.los) * dir > 1.1) return { x: lerp(p.x, runCar.x, 0.22 + sk * 0.4), z: runCar.z };
      return { x: MID_X + lane * (dir > 0 ? 1 : -1), z: G.los - 0.2 * dir };
    }
    return { x: p.homeX, z: p.homeZ };
  }
  if (car && car.role === 'QB' && G.offPlay && G.offPlay.type === 'run') {
    const fill = 0.35 + sk * 0.5;
    return { x: lerp(p.x, car.x, fill), z: lerp(p.z, car.z, fill) };
  }
  if (def && (def.cover === 'man' || def.cover === 'cover1' || def.id === 'cover0' || def.id === 'goal') && p.assign && p.assign.man) {
    const m = byRole(G, 'off', p.assign.man);
    if (m) {
      const cush = (def.shell === 'press' ? 0.9 : 2.4) * (1.22 - sk * 0.5);
      return { x: m.x + (0.5 - sk) * 0.6, z: m.z + cush * dir };
    }
  }
  // zone landmarks
  const zone = zoneSpot(G, p, def);
  if (car && car.role === 'QB' && G.playTime > 2.4) return { x: car.x, z: car.z };
  return zone;
}

function zoneSpot(G, p, def) {
  const dir = G.dir, los = G.los;
  const deep = def && (def.cover === 'prevent' || def.shell === 'deep') ? 18 : 12;
  const sk = skillOf(G, p);
  const pass = G.offPlay && G.offPlay.type === 'pass';
  if (pass && !(p.assign && p.assign.rush) && ['LOLB', 'MLB', 'ROLB'].includes(p.role)) {
    const markRole = p.role === 'MLB' ? (byRole(G, 'off', 'FB') ? 'FB' : 'HB') : p.role === 'LOLB' ? 'FB' : 'TE';
    const mark = byRole(G, 'off', markRole) || byRole(G, 'off', 'HB');
    if (mark) return { x: mark.x + (p.role === 'ROLB' ? 1.2 : p.role === 'LOLB' ? -1.2 : 0), z: mark.z + (2.4 - sk * 0.9) * dir };
  }
  if (pass && (p.role === 'LCB' || p.role === 'RCB')) {
    const man = byRole(G, 'off', p.role === 'LCB' ? 'WRX' : 'WRZ');
    if (man) {
      const squat = def && (def.cover === 'cover2' || def.id === 'contain') ? 4.6 : 6.2;
      return { x: lerp(man.x, p.homeX, 0.55 - sk * 0.32), z: man.z + squat * (1.18 - sk * 0.38) * dir };
    }
  }
  if (pass && p.role === 'SS' && G.offPlay && G.offPlay.id === 'boot') {
    const te = byRole(G, 'off', 'TE');
    if (te) return { x: lerp(te.x, p.homeX, 0.35 - sk * 0.2), z: te.z + (2.2 - sk * 0.8) * dir };
  }
  if (pass && (p.role === 'FS' || p.role === 'SS')) {
    const threat = nearestOffReceiver(G, p);
    const landmark = p.role === 'FS' ? { x: MID_X - 6, z: los + deep * dir } : { x: MID_X + 7, z: los + (deep - 3) * dir };
    if (threat) {
      const drive = (G.fourth || G.ballOn >= 92 ? 0.04 : 0.1) + sk * (G.fourth || G.ballOn >= 92 ? 0.16 : 0.34);
      return { x: lerp(landmark.x, threat.x, drive), z: lerp(landmark.z, threat.z + 1.4 * dir, drive) };
    }
    return landmark;
  }
  switch (p.role) {
    case 'FS': return { x: MID_X - 6, z: los + deep * dir };
    case 'SS': return { x: MID_X + 7, z: los + (deep - 3) * dir };
    case 'LCB': return { x: MID_X - 16, z: los + (def && def.cover === 'cover2' ? 5 : 8) * dir };
    case 'RCB': return { x: MID_X + 16, z: los + (def && def.cover === 'cover2' ? 5 : 8) * dir };
    case 'MLB': return { x: MID_X, z: los + 6 * dir };
    case 'LOLB': return { x: MID_X - 6, z: los + 5.5 * dir };
    case 'ROLB': return { x: MID_X + 6, z: los + 5.5 * dir };
    default: return { x: p.homeX, z: p.homeZ + 2 * dir };
  }
}

function desireKick(G, p) {
  const dir = G.kickTeam === 0 ? 1 : -1;
  if (p.role === 'K') return { x: p.x, z: p.z };
  if (p.role === 'KR' || p.role === 'PR') {
    if (G.ball.carrier === p.id) return { x: MID_X, z: p.z - 8 * dir };
    if (!G.ball.kicked) return { x: p.x, z: p.z };
    return { x: G.ball.x, z: G.ball.z };
  }
  if (p.team === G.kickTeam) {
    if (!G.ball.kicked) return { x: p.x, z: p.z };
    const car = G.ball.carrier >= 0 ? G.players[G.ball.carrier] : null;
    if (car) return { x: car.x, z: car.z };
    return { x: p.x, z: p.z + 8 * dir };
  }
  return { x: p.homeX, z: p.homeZ - 4 * dir };
}

function desirePunt(G, p) {
  const dir = G.dir;
  if (p.role === 'P') {
    if (G.ball.carrier === p.id && G.playTime > 1.3) return { x: p.x, z: p.z };
    return { x: MID_X, z: G.los - 14.5 * dir };
  }
  if (p.role === 'PR') {
    if (G.ball.carrier === p.id) return { x: MID_X + (skillOf(G, p) - 0.5) * 6, z: p.z - 6 * dir };
    return { x: G.ball.x, z: G.ball.z };
  }
  if (p.side === 'off') {
    if (G.playTime < 1.2) return { x: p.homeX, z: p.homeZ };
    const pr = byRole(G, 'def', 'PR');
    if (pr) return { x: pr.x, z: pr.z };
  }
  if (p.side === 'def' && G.ball.carrier >= 0) {
    const car = G.players[G.ball.carrier];
    return { x: car.x, z: car.z };
  }
  return { x: p.homeX, z: p.homeZ };
}

function desireFG(G, p) {
  if (p.role === 'K' && G.ball.carrier < 0 && !G.ball.kicked && G.playTime > 1.15) return { x: G.ball.x, z: G.ball.z };
  if (p.side === 'def') return { x: p.homeX, z: G.los + 1.2 * G.dir };
  return { x: p.homeX, z: p.homeZ };
}

function blockTarget(G, p, play) {
  const map = { LT: 'LE', LG: 'DT', C: 'NT', RG: 'NT', RT: 'RE', TE: 'ROLB', FB: 'MLB', HB: 'LOLB' };
  let role = map[p.role];
  if (play && play.pull === p.role) role = 'RE';
  if (p.role === 'RG') role = G.players.some(d => d.role === 'DT' && d.side === 'def') ? 'DT' : 'NT';
  const t = byRole(G, 'def', role) || defense(G)[0];
  return t;
}

function resolveBlocks(G) {
  if (!G.offPlay || G.offPlay.type === 'kickoff' || G.stPlay === 'kickoff') return;
  const dir = G.dir;
  for (const o of offense(G)) {
    if (!['LT', 'LG', 'C', 'RG', 'RT', 'TE', 'FB', 'HB'].includes(o.role)) continue;
    if (o.hasBall) continue;
    const d = blockTarget(G, o, G.offPlay);
    if (!d) continue;
    const dist = hypot(o.x - d.x, o.z - d.z);
    if (dist < 1.35) {
      o.engaged = d.id;
      const oSk = skillOf(G, o), dSk = skillOf(G, d);
      const punch = (o.pressT > 0 || o.punched) ? 0.26 + oSk * 0.34 : 0;
      const move = (d.pressT > 0 || d.played) ? 0.2 + dSk * 0.28 : 0;
      const runBlk = slider01(G.sliders.runCov);
      let win = (o.ratings.blk - d.ratings.str) / 80 + (oSk - 0.5) * 1.55 - (dSk - 0.5) * 1.35 + punch - move;
      if (G.offPlay.type === 'run') win += (1 - runBlk) * 0.12;
      if (G.offPlay.type === 'pass') win += 0.05;
      o.blockWin = lerp(o.blockWin, clamp(win, -1, 1), 0.22);
      // shed / seal
      if (o.blockWin > 0.12) {
        const seal = G.offPlay.type === 'run' ? (o.x >= MID_X ? 0.85 : -0.85) : 0;
        d.x = lerp(d.x, o.x + seal, 0.16);
        d.z = lerp(d.z, o.z + 0.45 * dir, 0.12);
        d.vx *= 0.55; d.vz *= 0.55;
      } else if (o.blockWin >= -0.18) {
        // A square block still occupies the rusher at the line.
        d.x = lerp(d.x, o.x, 0.08);
        d.z = lerp(d.z, o.z + 0.5 * dir, 0.08);
        d.vx *= 0.62; d.vz *= 0.62;
      } else if (o.blockWin < -0.08) {
        o.x = lerp(o.x, d.x, 0.1);
        if (G.rng() < 0.02 * SKILL[G.difficulty].shed * (0.6 + dSk)) {
          o.engaged = -1;
          log(G, 'shed', { off: o.role, def: d.role });
        }
      }
      if (G.tick % 20 === 0) log(G, 'block', { role: o.role, vs: d.role, win: +o.blockWin.toFixed(2) });
    } else o.engaged = -1;
  }
}

function resolveBall(G) {
  const b = G.ball;
  // handoff / pitch — force the mesh so the QB is not the runner on a designed run
  if (G.offPlay && G.offPlay.type === 'run' && !G.offPlay.sneak && b.carrier >= 0) {
    const qb = G.players[b.carrier];
    const car = byRole(G, 'off', G.offPlay.carrier);
    if (qb && car && qb.role === 'QB' && G.playTime > 0.38) {
      qb.hasBall = false; car.hasBall = true; b.carrier = car.id;
      car.x = qb.x; car.z = qb.z - 0.15 * G.dir;
      log(G, 'handoff', { to: car.role });
    }
  }
  if (G.offPlay && G.offPlay.playAction && b.carrier >= 0 && G.players[b.carrier].role === 'QB' && G.playTime > 0.7 && !G.faked) {
    G.faked = true; log(G, 'playaction', {});
  }
  // snap to punter / holder
  if (G.snapTo && b.carrier >= 0) {
    const from = G.players[b.carrier];
    const to = byRole(G, 'off', G.snapTo) || G.players.find(p => p.role === G.snapTo);
    if (from && to && G.playTime > 0.35) {
      from.hasBall = false; to.hasBall = true; b.carrier = to.id;
      G.snapTo = null;
      log(G, 'longsnap', { to: to.role });
    }
  }
  if (G.kickPending && G.playTime > 1.55 && !b.kicked) {
    const k = byRole(G, 'off', 'K');
    if (k) { G.kickPending = false; kickBall(G, k, G.stPlay === 'onside' ? 'onside' : 'kickoff'); }
  }
  if (G.offPlay && G.offPlay.type === 'punt' && G.playTime > 1.45 && !b.kicked && !G.punted) {
    G.punted = true;
    const punter = byRole(G, 'off', 'P') || G.players.find(p => p.role === 'P');
    if (punter) {
      if (b.carrier >= 0) { G.players[b.carrier].hasBall = false; }
      punter.hasBall = true; b.carrier = punter.id;
      kickBall(G, punter, 'punt');
    }
  }
  if (G.offPlay && (G.offPlay.type === 'fg' || G.offPlay.type === 'xp') && !b.kicked) {
    const h = byRole(G, 'off', 'H') || byRole(G, 'off', 'QB');
    const k = byRole(G, 'off', 'K');
    if (h && b.carrier === h.id && G.playTime > 1.05) { h.hasBall = false; b.carrier = -1; b.x = h.x; b.z = h.z + 0.3 * G.dir; }
    if (k && b.carrier < 0 && !b.kicked && G.playTime > 1.2) kickBall(G, k, G.offPlay.type === 'xp' ? 'fg' : 'fg');
  }
  if (G.offPlay && G.offPlay.type === 'pass' && b.carrier >= 0 && G.players[b.carrier].role === 'QB') {
    const qb = G.players[b.carrier];
    const slot = userOf(G, qb);
    const drop = G.offPlay.drop || 5;
    const ready = G.playTime > 0.85 + drop * 0.12;
    const assist = slot >= 0 && G.playTime > 0.95 + drop * 0.12;
    if ((slot < 0 && ready) || assist) throwBall(G, qb, { aim: 0 }, skillOf(G, qb));
  }
  if (G.offPlay && G.offPlay.type === 'spike' && b.carrier >= 0 && G.playTime > 0.45) {
    endPlay(G, { type: 'incomplete', spike: true }); return;
  }
  if (G.offPlay && G.offPlay.type === 'kneel' && b.carrier >= 0 && G.playTime > 0.6) {
    endPlay(G, { type: 'kneel' }); return;
  }

  if (G.loose > 0 && b.carrier < 0 && !b.thrown && !b.kicked) {
    G.loose -= STEP;
    let best = null, bd = 1e9;
    for (const p of G.players) {
      if (p.down) continue;
      const d = hypot(p.x - b.x, p.z - b.z);
      if (d < bd) { bd = d; best = p; }
    }
    if (best && (bd < 1.15 || G.loose <= 0)) {
      best.hasBall = true; b.carrier = best.id; G.loose = 0;
      if (best.team !== G.possession) { G.turnover = 'fumble'; G.commentary = best.role + ' recovers the fumble.'; }
      else G.commentary = best.role + ' falls on the ball.';
      log(G, 'recover', { by: best.role, team: best.team });
    }
    return;
  }
  if (b.carrier < 0 && (b.thrown || b.kicked)) {
    b.age = (b.age || 0) + STEP;
    b.vy -= 32 * STEP;
    b.x += b.vx * STEP; b.z += b.vz * STEP; b.y += b.vy * STEP;
    b.vx += (G.wind * 0.04) * STEP;
    if (b.y <= 0.28) {
      b.y = 0.28;
      if (b.kicked && (b.kind === 'fg' || b.kind === 'xp' || G.offPlay && (G.offPlay.type === 'fg' || G.offPlay.type === 'xp'))) {
        resolveKickScore(G); return;
      }
      if (b.thrown) { endPlay(G, { type: 'incomplete' }); return; }
      if (b.kicked) {
        b.vy *= -0.28; b.vz *= 0.55; b.vx *= 0.55;
        if (Math.abs(b.vz) < 2) { b.kicked = false; landKick(G); }
      }
    }
  }
}

function landKick(G) {
  const b = G.ball;
  // touchback
  if ((G.dir > 0 && b.z >= 110) || (G.dir < 0 && b.z <= 10) || (G.stPlay === 'kickoff' && ((G.kickTeam === 0 && b.z >= 110) || (G.kickTeam === 1 && b.z <= 10)))) {
    endPlay(G, { type: 'touchback' }); return;
  }
  // fair catch / return man picks it up if close
  const pr = G.players.find(p => p.role === 'PR' || p.role === 'KR');
  if (pr && hypot(pr.x - b.x, pr.z - b.z) < 3.5) {
    pr.hasBall = true; b.carrier = pr.id; b.kicked = false;
    log(G, 'fairish', { role: pr.role });
  }
}

function resolveKickScore(G) {
  const b = G.ball;
  const goal = G.dir > 0 ? 110 : 10;
  const dist = Math.abs(goal - G.los) + 10;
  const wide = Math.abs(b.x - MID_X) > 3.1;
  const short = G.dir > 0 ? b.z < goal - 1 : b.z > goal + 1;
  const good = !wide && !short && b.y < 12;
  log(G, 'kickresult', { good, wide, dist: +dist.toFixed(1) });
  if (G.offPlay && G.offPlay.type === 'xp') endPlay(G, { type: good ? 'xp' : 'xpmiss' });
  else endPlay(G, { type: good ? 'fg' : 'fgmiss', dist });
}

function resolveCatch(G) {
  const b = G.ball;
  if (!b.thrown || b.carrier >= 0) return;
  if (b.y > 4.3 || b.y < 0.35) return;
  if ((b.age || 0) < 0.18) return;
  const reach = 2.45 * slider01(G.sliders.catchRel);
  let rec = null, recD = 1e9, def = null, defD = 1e9;
  for (const p of G.players) {
    if (p.id === b.passer) continue;
    if (['LT', 'LG', 'C', 'RG', 'RT', 'K', 'P', 'H', 'LS', 'LE', 'RE', 'DT', 'NT', 'QB'].includes(p.role)) continue;
    const d = hypot(p.x - b.x, p.z - b.z);
    if (p.side === 'off' && d < recD) { recD = d; rec = p; }
    if (p.side === 'def' && ['LCB', 'RCB', 'FS', 'SS'].includes(p.role) && d < defD) { defD = d; def = p; }
  }
  const target = b.target != null ? G.players[b.target] : null;
  if (target && target.side === 'off') {
    const td = hypot(target.x - b.x, target.z - b.z);
    if (td < reach + 2.8) { rec = target; recD = td; }
  }
  const receiverInReach = rec && recD < reach + rec.ratings.cth / 220;
  const defenderInReach = def && defD < 1.05;
  if (!receiverInReach && !defenderInReach) return;
  b.tried = b.tried || {};
  const qb = b.passer != null ? G.players[b.passer] : null;
  const qbSk = qb ? skillOf(G, qb) : 0.5;
  if (receiverInReach && !b.tried[rec.id]) {
    b.tried[rec.id] = 1;
    const sk = skillOf(G, rec);
    const coverMan = nearestDefPlayer(G, rec);
    let defSk = coverMan ? skillOf(G, coverMan) : 0.5;
    const cov = nearestDef(G, rec);
    for (const h of defense(G)) {
      if (h === coverMan || !['FS', 'SS', 'LCB', 'RCB'].includes(h.role)) continue;
      if (hypot(h.x - rec.x, h.z - rec.z) < 3.8) defSk = Math.max(defSk, skillOf(G, h) * 0.92);
    }
    const tight = cov < 1.15 ? 0.62 : cov < 2.2 ? 0.42 : cov < 3.6 ? 0.28 : cov < 5.8 ? 0.14 : 0.03;
    let catchP = 0.7 + rec.ratings.cth / 500 + sk * 0.42 + qbSk * 0.14 - tight * (0.28 + defSk * 1.05) * slider01(G.sliders.passCov) - G.wet * 0.04;
    if (rec.released) catchP += 0.08 + sk * 0.06;
    if (coverMan && (coverMan.pressT > 0 || coverMan.played) && cov < 3.2) catchP -= 0.16 + defSk * 0.12;
    const helper = defense(G).find(h => h !== coverMan && (h.played || h.pressT > 0) && ['FS', 'SS', 'LCB', 'RCB'].includes(h.role) && hypot(h.x - rec.x, h.z - rec.z) < 4.6);
    if (helper) catchP -= 0.08 + skillOf(G, helper) * 0.1;
    catchP = clamp(catchP, 0.08, 0.94);
    catchP *= slider01(G.sliders.catchRel);
    if (G.rng() < catchP) {
      rec.hasBall = true; b.carrier = rec.id; b.thrown = false;
      G.catchAt = G.playTime;
      G.stats[G.possession].cmp++;
      log(G, 'catch', { by: rec.role, sep: +separation(G, rec).toFixed(2) });
      G.commentary = rec.role + ' brings it in.';
      return;
    }
    log(G, 'drop', { by: rec.role });
    if (!defenderInReach || defD > recD + 0.2) { endPlay(G, { type: 'incomplete' }); return; }
  }
  if (defenderInReach && !b.tried[def.id]) {
    b.tried[def.id] = 1;
    const sk = skillOf(G, def);
    const pick = 0.04 + sk * 0.34 - (receiverInReach ? 0.08 : 0);
    if (G.rng() < pick) {
      def.hasBall = true; b.carrier = def.id; b.thrown = false;
      log(G, 'int', { by: def.role });
      G.stats[1 - G.possession].ints++;
      G.commentary = 'INTERCEPTED!';
      G.turnover = 'int';
      if (G.fourth) { endPlay(G, { type: 'int', by: def.role }); return; }
    } else {
      log(G, 'pbu', { by: def.role });
      endPlay(G, { type: 'incomplete' });
    }
  }
}

function resolveTackles(G) {
  const b = G.ball;
  if (b.carrier < 0) return;
  const car = G.players[b.carrier];
  if (!car) return;
  const sneakNow = G.offPlay && G.offPlay.sneak && (G.fourth || G.ballOn >= 95);
  if (G.playTime < (sneakNow ? 0.34 : 0.42)) return;
  if (car.role === 'C' || car.role === 'H' || car.role === 'LS') return;
  if ((car.role === 'P' || car.role === 'K') && !G.ball.kicked) return;
  if (car.role === 'QB' && G.offPlay && G.offPlay.type === 'pass' && !G.ball.thrown) return;
  const runPlayNow = G.offPlay && G.offPlay.type === 'run' && car.role !== 'QB';
  const shortYard = G.fourth || G.ballOn >= 95;
  const beforeLine = runPlayNow && (car.z - G.los) * G.dir < 0.15;
  if (runPlayNow && beforeLine && G.playTime < (shortYard ? 0.5 : 1.25)) return;
  if (runPlayNow && !beforeLine && G.playTime < (shortYard ? 0.44 : 0.72)) return;
  const tacklingSide = car.team;
  for (const d of G.players) {
    if (d.team === tacklingSide || d.down) continue;
    const dist = hypot(d.x - car.x, d.z - car.z);
    const reach = runPlayNow && !shortYard && G.playTime < 1.15 ? 1.18 : 1.38;
    if (dist > reach) continue;
    const sk = skillOf(G, d);
    const carSk = skillOf(G, car);
    const tS = slider01(G.sliders.tackle);
    let p = 0.24 + d.ratings.tak / 280 + sk * 0.38 - carSk * 0.34 - car.ratings.agi / 500;
    p *= tS;
    if (car.jukeT > 0) p *= 0.4;
    if (d.pressT > 0 || d.played) p += 0.12 + sk * 0.1;
    if (car.role === 'QB' && G.offPlay && G.offPlay.type === 'run' && G.playTime < 0.5 && !G.fourth) p *= 0.15;
    if (!shortYard && G.playTime < 1.15) p *= 0.42;
    if (!shortYard && G.catchAt != null && G.playTime - G.catchAt < 0.42) p *= 0.28;
    if (shortYard && runPlayNow) p *= 0.5;
    if (sneakNow) {
      const lane = holeQuality(G, G.offPlay);
      p *= 0.42 + clamp(0.16 - lane * 0.2, 0, 0.2);
    }
    const wrap = G.fourth ? 0.16 : 0.36;
    if (G.rng() < p * wrap) {
      // wrap
      if (G.fourth && !G.turnover && car.side === 'off' && nearGoal(G, car, 1.7)) {
        const lane = holeQuality(G, G.offPlay);
        const blocker = offense(G).find(o => o.engaged === d.id);
        const blockSk = blocker ? skillOf(G, blocker) : lineSkill(G);
        const rg = byRole(G, 'off', 'RG'), lg = byRole(G, 'off', 'LG'), rt = byRole(G, 'off', 'RT'), lt = byRole(G, 'off', 'LT');
        const interior = ((rg && rg.blockWin) || 0) * 0.55 + ((lg && lg.blockWin) || 0) * 0.35 + ((rt && rt.blockWin) || 0) * 0.25 + ((lt && lt.blockWin) || 0) * 0.25;
        const punched = offense(G).some(o => o.punched && ['LT', 'LG', 'C', 'RG', 'RT', 'TE', 'FB'].includes(o.role));
        const push = 0.02 + carSk * 0.34 + blockSk * 0.28 + lane * 0.28 + interior * 0.42 + (punched ? 0.16 : 0) - sk * 0.32 - ((d.played || d.pressT > 0) ? 0.14 : 0);
        if (G.rng() < clamp(push, 0.08, 0.9)) {
          car.z = G.dir > 0 ? 110.15 : 9.85;
          G.ball.z = car.z;
          log(G, 'push', { by: car.role, vs: d.role });
          endPlay(G, { type: 'td', yards: yardsGained(G) });
          return;
        }
      }
      car.down = true;
      d.state = 'tackle';
      G.stats[d.team].tackles++;
      log(G, 'tackle', { by: d.role, on: car.role, z: +car.z.toFixed(2) });
      const yds = yardsGained(G);
      if (isTD(G, car)) endPlay(G, { type: 'td', yards: yds });
      else if (!G.turnover && G.playTime > 1.1 && G.rng() < 0.035 * slider01(G.sliders.rain) * (G.wet > 0.4 ? 1.35 : 1)) {
        car.hasBall = false; car.down = true;
        G.ball.carrier = -1; G.ball.thrown = false; G.ball.live = true;
        G.ball.x = car.x; G.ball.z = car.z; G.ball.y = 0.4;
        G.loose = 1.1;
        G.stats[car.team].fum++;
        log(G, 'fumble', { by: car.role });
        G.commentary = 'Fumble!';
      } else endPlay(G, { type: G.turnover ? G.turnover : 'tackle', yards: yds, tackler: d.role });
      return;
    } else if (G.rng() < 0.08) {
      log(G, 'miss', { by: d.role });
    }
  }
  // sack
  if (car.role === 'QB' && G.offPlay && G.offPlay.type === 'pass') {
    for (const d of defense(G)) {
      if (G.playTime > 1.35 && hypot(d.x - car.x, d.z - car.z) < 1.05 && G.rng() < 0.18 + (1 - skillOf(G, car)) * 0.1) {
        G.stats[1 - G.possession].sacks++;
        log(G, 'sack', { by: d.role });
        endPlay(G, { type: 'sack', yards: yardsGained(G) });
        return;
      }
    }
  }
  if (isTD(G, car)) endPlay(G, { type: G.turnover ? 'deftd' : 'td', yards: yardsGained(G) });
}

function checkBounds(G) {
  const b = G.ball;
  if (b.carrier < 0) {
    if (b.x < 0.2 || b.x > FIELD_W - 0.2) {
      if (b.thrown) endPlay(G, { type: 'incomplete' });
    }
    return;
  }
  const car = G.players[b.carrier];
  if (car.x <= 0.45 || car.x >= FIELD_W - 0.45) {
    endPlay(G, { type: 'oob', yards: yardsGained(G) });
  }
  if (isTD(G, car)) endPlay(G, { type: G.turnover ? 'deftd' : 'td', yards: yardsGained(G) });
  // safety
  if (!G.turnover && ((G.dir > 0 && car.z <= 10 && car.side === 'off') || (G.dir < 0 && car.z >= 110 && car.side === 'off'))) {
    if (G.playTime > 0.8) endPlay(G, { type: 'safety' });
  }
}

function nearGoal(G, car, yards) {
  return G.dir > 0 ? car.z >= 110 - yards : car.z <= 10 + yards;
}

function isTD(G, car) {
  if (car.side === 'off' && !G.turnover) return G.dir > 0 ? car.z >= 110 : car.z <= 10;
  if (G.turnover) return car.team === 0 ? car.z >= 110 : car.z <= 10;
  return false;
}

function yardsGained(G) {
  const b = G.ball;
  const z = b.carrier >= 0 ? G.players[b.carrier].z : b.z;
  return Math.round((z - G.los) * G.dir);
}

function nearestCorner(G, r) {
  let best = null, m = 99;
  for (const d of defense(G)) {
    if (d.role !== 'LCB' && d.role !== 'RCB') continue;
    const dist = hypot(d.x - r.x, d.z - r.z);
    if (dist < m) { m = dist; best = d; }
  }
  return best;
}
function coverageSep(G, r) {
  let m = 99;
  for (const d of defense(G)) {
    if (!['LCB', 'RCB', 'FS', 'SS'].includes(d.role)) continue;
    m = Math.min(m, hypot(d.x - r.x, d.z - r.z));
  }
  return m;
}
function separation(G, r) {
  let m = 99;
  for (const d of defense(G)) m = Math.min(m, hypot(d.x - r.x, d.z - r.z));
  return m;
}
function lineSkill(G) {
  let s = 0, n = 0;
  for (const o of offense(G)) {
    if (!['LT', 'LG', 'C', 'RG', 'RT'].includes(o.role)) continue;
    s += skillOf(G, o); n++;
  }
  return n ? s / n : 0.5;
}
function holeQuality(G, play) {
  const keys = play && play.pull ? ['LT', 'LG', 'C', 'RG', 'RT', 'FB'] : ['LT', 'LG', 'C', 'RG', 'RT'];
  let s = 0, n = 0, worst = 1;
  for (const r of keys) {
    const o = byRole(G, 'off', r);
    if (!o) continue;
    s += o.blockWin; n++;
    if (o.blockWin < worst) worst = o.blockWin;
  }
  if (!n) return 0;
  return s / n * 0.55 + worst * 0.45;
}

function nearestOffReceiver(G, p) {
  let best = null, m = 99;
  for (const o of offense(G)) {
    if (!['WRX', 'WRZ', 'SLOT', 'TE', 'HB', 'FB'].includes(o.role)) continue;
    const dist = hypot(o.x - p.x, o.z - p.z);
    if (dist < m) { m = dist; best = o; }
  }
  return best;
}
function nearestDef(G, p) {
  let m = 99;
  for (const d of defense(G)) m = Math.min(m, hypot(d.x - p.x, d.z - p.z));
  return m;
}
function nearestDefPlayer(G, p) {
  let best = null, m = 99;
  for (const d of defense(G)) { const dist = hypot(d.x - p.x, d.z - p.z); if (dist < m) { m = dist; best = d; } }
  return best;
}

function endPlay(G, result) {
  if (G.phase !== 'live') return;
  G.phase = 'dead';
  G.whistle = true;
  G.result = result;
  G.clockRun = false;
  G.deadTimer = 0.05;
  G.ball.live = false;
  log(G, 'whistle', result);
  G.grade = gradePlay(G);
  G.lastPlay = { events: G.events.slice(), tape: G.tape.slice(), result, grade: G.grade, seed: G.seed, off: G.offPlay && G.offPlay.id, def: G.defPlay && G.defPlay.id, user: G.user };
  G.commentary = callFor(result);
  applyResult(G, result);
}

function callFor(r) {
  if (!r) return '';
  if (r.type === 'td') return 'TOUCHDOWN!';
  if (r.type === 'fg') return 'The kick is good!';
  if (r.type === 'int') return 'Intercepted!';
  if (r.type === 'sack') return 'Sacked!';
  if (r.type === 'incomplete') return 'Incomplete.';
  if (r.type === 'fgmiss') return 'No good.';
  if (r.yards != null) return (r.yards >= 0 ? '+' : '') + r.yards + ' yards.';
  return String(r.type).toUpperCase();
}

function applyResult(G, r) {
  const pos = G.possession;
  G.stats[pos].plays++;
  const yds = r.yards || 0;
  if (G.offPlay && G.offPlay.type === 'pass') G.stats[pos].passYd += Math.max(0, yds);
  else if (G.offPlay && G.offPlay.type === 'run') G.stats[pos].rushYd += yds;

  if (G.stPlay === 'kickoff' || G.stPlay === 'onside') {
    G.stPlay = null;
    if (r.type === 'touchback') { G.possession = 1 - G.kickTeam; placeBall(G, 25); }
    else if (r.type === 'td' || r.type === 'deftd') { scoreTD(G, G.players[G.ball.carrier] ? G.players[G.ball.carrier].team : 1 - G.kickTeam); return; }
    else {
      const z = G.ball.carrier >= 0 ? G.players[G.ball.carrier].z : G.ball.z;
      G.possession = 1 - G.kickTeam;
      G.dir = G.possession === 0 ? 1 : -1;
      G.los = z; updateDowns(G, true);
    }
    G.turnover = null;
    return;
  }
  if (G.offPlay && G.offPlay.type === 'punt') {
    G.stats[pos].puntYd += Math.abs((G.ball.z - G.los));
    if (r.type === 'touchback') { G.possession = 1 - pos; placeBall(G, 20); }
    else {
      const z = G.ball.carrier >= 0 ? G.players[G.ball.carrier].z : G.ball.z;
      G.possession = 1 - pos; G.dir = G.possession === 0 ? 1 : -1; G.los = clamp(z, 11, 109); updateDowns(G, true);
    }
    return;
  }
  if (r.type === 'fg') { G.score[pos] += 3; G.stats[pos].pts += 3; G.stats[pos].fg++; G.needKick = pos; return; }
  if (r.type === 'xp') { G.score[pos] += 1; G.stats[pos].pts += 1; G.needKick = pos; return; }
  if (r.type === 'fgmiss' || r.type === 'xpmiss') { G.possession = 1 - pos; placeBall(G, 100 - yardLine(G, G.los)); return; }
  if (r.type === 'td') { scoreTD(G, pos); return; }
  if (r.type === 'deftd') { scoreTD(G, 1 - pos); return; }
  if (r.type === 'safety') { G.score[1 - pos] += 2; G.stats[1 - pos].pts += 2; G.needKick = pos; return; }
  if (r.type === 'int' || G.turnover === 'int') {
    G.possession = 1 - pos; G.dir = G.possession === 0 ? 1 : -1;
    const z = G.ball.carrier >= 0 ? G.players[G.ball.carrier].z : G.ball.z;
    G.los = clamp(z, 11, 109); updateDowns(G, true); G.turnover = null; return;
  }
  if (r.type === 'kneel' || r.type === 'incomplete' || r.type === 'sack' || r.type === 'tackle' || r.type === 'oob') {
    if (r.type !== 'incomplete' && r.type !== 'kneel') {
      G.los = clamp(G.los + yds * G.dir, 10.5, 109.5);
    }
    if (r.type === 'sack') G.los = clamp(G.los + yds * G.dir, 10.5, 109.5);
    const gained = yardLine(G, G.los) - G.ballOn;
    G.ballOn = yardLine(G, G.los);
    G.toGo -= (r.type === 'incomplete' ? 0 : yds);
    if (G.toGo <= 0) { G.down = 1; G.toGo = Math.min(10, 100 - G.ballOn); G.stats[pos].first++; G.firstDownZ = G.los + 10 * G.dir; }
    else {
      G.down++;
      if (G.down > 4) { G.possession = 1 - pos; G.dir = G.possession === 0 ? 1 : -1; G.los = 120 - G.los; updateDowns(G, true); }
    }
    if (r.type === 'incomplete' || r.type === 'oob' || r.spike) G.clockRun = false;
    else if (!G.fourth) G.clock = Math.max(0, G.clock - 0); // already ticked
  }
  G.turnover = null;
}

function scoreTD(G, team) {
  G.score[team] += 6; G.stats[team].pts += 6; G.stats[team].td++;
  G.patTeam = team; G.needPAT = true;
}

function placeBall(G, yard) {
  G.dir = G.possession === 0 ? 1 : -1;
  G.ballOn = yard;
  G.los = G.dir > 0 ? 10 + yard : 110 - yard;
  G.down = 1; G.toGo = Math.min(10, 100 - yard);
  G.firstDownZ = G.los + 10 * G.dir;
}

function updateDowns(G, first) {
  G.ballOn = yardLine(G, G.los);
  G.down = 1; G.toGo = Math.min(10, Math.max(1, 100 - G.ballOn));
  G.firstDownZ = G.los + 10 * G.dir;
}

function afterDead(G) {
  if (G.fourth) { G.phase = 'film'; G.message = 'FILM ROOM'; return; }
  if (G.drill === 'punt') { G.phase = 'film'; return; }
  if (G.needPAT) {
    G.needPAT = false;
    G.possession = G.patTeam; G.dir = G.possession === 0 ? 1 : -1;
    G.los = G.dir > 0 ? 107 : 13; G.stPlay = 'xp'; G.phase = 'select'; G.message = 'EXTRA POINT';
    spawnFG(G, true); return;
  }
  if (G.needKick != null) {
    const t = G.needKick; G.needKick = null;
    setupKickoff(G, t); return;
  }
  // clock / quarter
  if (!G.fourth) {
    // runoff between plays
    if (G.result && (G.result.type === 'tackle' || G.result.type === 'sack')) G.clock = Math.max(0, G.clock - 4);
    else G.clock = Math.max(0, G.clock - 1);
  }
  if (G.clock <= 0) {
    if (G.quarter === 2 && !G.halved) { G.halved = true; G.quarter = 3; G.clock = G.qlen; G.timeouts = [3, 3]; setupKickoff(G, 1); G.message = 'SECOND HALF'; return; }
    if (G.quarter >= 4) {
      if (G.score[0] === G.score[1] && !G.ot) { G.ot = true; G.quarter = 5; G.clock = Math.min(300, G.qlen); setupKickoff(G, G.rng() < 0.5 ? 0 : 1); G.message = 'OVERTIME'; return; }
      G.gameOver = true; G.phase = 'final'; G.message = 'FINAL'; return;
    }
    G.quarter++; G.clock = G.qlen; G.twoMin = false;
  }
  if (G.clock <= 120 && G.quarter % 2 === 0 && !G.twoMin) { G.twoMin = true; G.clockRun = false; G.message = 'TWO-MINUTE WARNING'; }
  G.stPlay = null;
  G.phase = 'select';
  G.playClock = 25;
  G.events = []; G.tape = [];
  G.pendingOff = null; G.pendingDef = null;
  // auto special teams suggestion stored in message
  if (G.down === 4) G.message = 'FOURTH DOWN';
  else G.message = ordinal(G.down) + ' & ' + G.toGo;
}

function ordinal(n) { return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : '4th'; }

function penalty(G, kind, onTeam) {
  log(G, 'penalty', { kind, onTeam });
  G.stats[onTeam].pen++;
  if (kind === 'delay') {
    G.los = clamp(G.los - 5 * G.dir, 11, 109);
    G.ballOn = yardLine(G, G.los);
    G.toGo += 5;
    G.playClock = 25;
    G.message = 'DELAY OF GAME';
    G.commentary = 'Delay of game.';
  }
}

function gradePlay(G) {
  const u = G.user;
  if (!u) return { score: 70, text: 'CPU snap.', exec: 70, decision: 70, result: 70 };
  const p = G.players.find(q => q.team === u.team && q.role === u.role) || G.players.find(q => q.role === u.role);
  if (!p) return { score: 60, text: 'No grade.', exec: 60, decision: 60, result: 60 };
  const sk = skillOf(G, p);
  let exec = 55 + sk * 35, decision = 58 + sk * 30, result = 60;
  let text = '';
  const r = G.result || {};
  if (['LT', 'LG', 'C', 'RG', 'RT'].includes(p.role)) {
    const win = p.blockWin;
    exec = clamp(50 + win * 40 + sk * 15, 20, 99);
    const press = nearestDef(G, byRole(G, 'off', 'QB') || p);
    decision = clamp(60 + (p.pressT >= 0 ? 10 : 0) + win * 20, 20, 99);
    text = win > 0.15
      ? 'You won the block and kept the lane clean' + (press > 2 ? ' — the quarterback had room.' : '.')
      : 'You lost the leverage; the defender crossed your face.';
    result = r.type === 'td' ? 95 : r.yards > 3 ? 80 : 55;
  } else if (p.role === 'QB') {
    const th = G.events.find(e => e.type === 'throw');
    exec = th ? clamp(90 - th.err * 12, 30, 98) : (r.type === 'sack' ? 40 : 70);
    text = th ? ('Throw error ' + th.err.toFixed(1) + ' yd, pressure at release ' + th.pressure.toFixed(1) + ' yd.') : (r.type === 'sack' ? 'Held the ball and took the sack.' : 'Managed the snap.');
    result = r.type === 'td' ? 98 : r.type === 'int' ? 25 : 70;
  } else if (['HB', 'FB'].includes(p.role)) {
    exec = clamp(60 + (r.yards || 0) * 3 + sk * 10, 25, 99);
    text = 'You finished with ' + (r.yards || 0) + ' yards on the carry or assignment.';
    result = r.type === 'td' ? 96 : 65;
  } else if (['WRX', 'WRZ', 'SLOT', 'TE'].includes(p.role)) {
    const sep = separation(G, p);
    const caught = G.events.some(e => e.type === 'catch' && e.by === p.role);
    const targeted = G.events.some(e => e.type === 'throw' && G.players[e.to] && G.players[e.to].role === p.role);
    exec = clamp(55 + sep * 8 + sk * 15, 25, 99);
    text = targeted ? (caught ? 'You secured the catch with ' + sep.toFixed(1) + ' yd of space.' : 'You were targeted; the ball did not stick.')
      : 'Decoy work: you held ' + sep.toFixed(1) + ' yd of separation. No downgrade for the throw going elsewhere.';
    result = caught ? 88 : 70;
  } else if (['LE', 'RE', 'DT', 'NT'].includes(p.role)) {
    const pr = nearestDef(G, byRole(G, 'off', 'QB') || p);
    exec = clamp(80 - pr * 6 + sk * 12, 25, 99);
    text = 'You closed to ' + pr.toFixed(1) + ' yd of the quarterback while working your gap.';
    result = r.type === 'sack' ? 95 : 68;
  } else if (['LOLB', 'MLB', 'ROLB'].includes(p.role)) {
    const tackled = G.events.some(e => e.type === 'tackle' && e.by === p.role);
    exec = tackled ? 90 : clamp(60 + sk * 20, 30, 90);
    text = tackled ? 'You finished the tackle.' : 'You scraped and filled; the tackle went elsewhere.';
    result = r.yards != null && r.yards <= 1 ? 88 : 60;
  } else {
    const pbu = G.events.some(e => (e.type === 'pbu' || e.type === 'int') && e.by === p.role);
    exec = pbu ? 94 : clamp(58 + sk * 22, 30, 92);
    text = pbu ? 'You played the ball at the catch point.' : 'You held your coverage landmark and tackled when the ball arrived.';
    result = r.type === 'incomplete' || r.type === 'int' ? 86 : 62;
  }
  const score = Math.round(exec * 0.45 + decision * 0.25 + result * 0.3);
  return { score, exec: Math.round(exec), decision: Math.round(decision), result: Math.round(result), text, role: p.role, name: p.name };
}

export function cpuCall(G, side) {
  const sit = { down: G.down, toGo: G.toGo, yard: G.ballOn, clock: G.clock, scoreDiff: G.score[side] - G.score[1 - side], quarter: G.quarter };
  if (side === G.possession) {
    if (G.stPlay) return G.stPlay;
    if (G.down === 4) {
      const dist = 100 - G.ballOn + 17;
      if (G.ballOn >= 60 && dist < 48) return 'fg';
      if (G.ballOn < 55) return 'punt';
      if (G.toGo <= 1 && G.ballOn > 50) return G.rng() < 0.55 ? 'sneak' : 'dive';
    }
    if (G.clock < 8 && G.quarter >= 4 && sit.scoreDiff < 0) return 'hail';
    if (G.clock < 40 && sit.scoreDiff > 3 && G.quarter >= 4) return 'kneel';
    const list = offenseCalls(sit);
    // situational weights
    const passBias = G.down >= 3 || G.toGo >= 8 ? 0.7 : 0.38;
    const pool = list.filter(p => (p.type === 'pass') === (G.rng() < passBias) || p.type === 'run' && passBias < 0.5);
    const pick = (pool.length ? pool : list)[Math.floor(G.rng() * (pool.length ? pool.length : list.length))];
    return pick.id;
  }
  const list = defenseCalls(sit);
  return list[Math.floor(G.rng() * list.length)].id;
}

export function autoCoach(G) {
  if (G.phase !== 'select' && G.phase !== 'presnap') return;
  if (G.stPlay === 'kickoff') { snap(G); return; }
  if (!G.pendingOff) G.pendingOff = cpuCall(G, G.possession);
  if (!G.pendingDef) G.pendingDef = cpuCall(G, 1 - G.possession);
  if (G.pendingOff === 'fg' || G.pendingOff === 'punt' || G.pendingOff === 'xp') {
    G.stPlay = G.pendingOff; lockAndSnap(G); snap(G); return;
  }
  lockAndSnap(G);
  snap(G);
}

export function simUntilWhistle(G, maxT = 16) {
  let n = 0;
  while (G.phase === 'live' && G.playTime < maxT && n < 60 * maxT) { step(G); n++; }
  if (G.phase === 'live') endPlay(G, { type: 'tackle', yards: yardsGained(G) });
  return G.result;
}

export function simGame(opts = {}) {
  const G = createMatch(Object.assign({ quarterLen: opts.quarterLen || 60, humanTeams: [false, false], difficulty: 1 }, opts));
  G.humanTeams = [false, false];
  G.user = null;
  let guard = 0;
  while (!G.gameOver && guard++ < 20000) {
    if (G.phase === 'select' || G.phase === 'presnap') autoCoach(G);
    else if (G.phase === 'live') simUntilWhistle(G);
    else if (G.phase === 'dead') { G.deadTimer = 0; step(G); }
    else if (G.phase === 'film') G.phase = 'select';
    else break;
  }
  if (!G.gameOver) { G.gameOver = true; G.phase = 'final'; }
  return G;
}

export function snapshot(G, forTeam) {
  const hide = G.phase === 'select' || G.phase === 'presnap';
  return {
    phase: G.phase, tick: G.tick, score: G.score.slice(), quarter: G.quarter, clock: G.clock,
    down: G.down, toGo: G.toGo, ballOn: G.ballOn, possession: G.possession, dir: G.dir, los: G.los,
    firstDownZ: G.firstDownZ, stPlay: G.stPlay || null,
    playClock: G.playClock, timeouts: G.timeouts.slice(), message: G.message, callout: G.callout,
    commentary: G.commentary, weather: G.weather, wind: G.wind,
    offPlay: hide && forTeam !== G.possession ? null : (G.offPlay && G.offPlay.id) || G.pendingOff,
    defPlay: hide && forTeam === G.possession ? null : (G.defPlay && G.defPlay.id) || G.pendingDef,
    ball: G.ball && { x: G.ball.x, z: G.ball.z, y: G.ball.y, c: G.ball.carrier, thrown: G.ball.thrown },
    players: G.players.map(p => ({ id: p.id, team: p.team, side: p.side, role: p.role, name: p.name, num: p.num, x: p.x, z: p.z, vx: p.vx, vz: p.vz, face: p.face, state: p.state, hasBall: p.hasBall, skin: p.skin, engaged: p.engaged, down: p.down })),
    result: G.result, grade: G.grade, stats: G.stats, gameOver: G.gameOver, fourth: G.fourth,
    user: G.user, events: G.phase === 'film' || G.phase === 'dead' ? G.events.slice(-40) : [],
  };
}

export function restoreSnap(G, saved) {
  // retry identical initial conditions
  const n = createMatch(saved.opts);
  return n;
}

export function fourthScenario(opts = {}) {
  return createMatch(Object.assign({ fourth: true, seed: opts.seed || 4242, home: 'hk', away: 'ir', weather: 'rain' }, opts));
}

export function runPlay(G, offId, defId, maxT) {
  G.pendingOff = offId; G.pendingDef = defId;
  if (G.phase === 'select' || G.phase === 'film' || G.phase === 'dead') G.phase = 'select';
  lockAndSnap(G); snap(G);
  return simUntilWhistle(G, maxT || 12);
}

export { OFF_PLAYS, DEF_PLAYS, OFF_ROLES, DEF_ROLES, teamById };
