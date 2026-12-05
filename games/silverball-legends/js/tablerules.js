/* ==========================================================================
   SILVERBALL LEGENDS - tablerules.js
   Per-table rule sets (each table plays differently):
   NOVA FRONTIER  : STAR drop bank lights missions at HYPERSPACE, ION lights
                    locks, 2 locks = BLACK HOLE multiball (jackpots alternate
                    loops, super at HYPERSPACE), WARP ladder, COMET spinner.
   MIDNIGHT MANOR : BOO bank lights haunts at the CRYPT, ramps light locks,
                    3 locks = SEANCE multiball (4 jackpots then the GHOST toy
                    drops for the super), roaming ghost blocks the crypt,
                    crypt mystery awards, poltergeist magnet.
   PRIMEVAL PARK  : RAPTOR PEN lights exhibits at the T. REX mouth, JEEP TOUR
                    lights helicopter locks on the HELIPAD ramp, 2 locks =
                    PARK ESCAPE multiball (super = feed the T. rex), ELECTRIC
                    FENCE spinner charges the outlane kickback, storms.
   ========================================================================== */
import { fmt } from './rules.js';
const ballOf = (g, e) => g.w.balls.find(b => b.id === e.ball);
const hold = (g, e, t) => { const b = ballOf(g, e); if (b && b.held) g.w.release(b, t); };

/* ======================================================== NOVA FRONTIER */
const nova = {
  lanes: ['laneN', 'laneO', 'laneV', 'laneA'], skillValue: 25000, laneValue: 1000, laneComplete: 10000, skillText: 'SKILL SHOT: LIT N-O-V-A LANE',
  replay: 600000, replayStep: 600000, ballSave: 12,
  popValue: () => 100, slingValue: 10, dropValue: 500, targetValue: 1000, saucerValue: 3000, orbitValue: 5000,
  spinValue: g => g.st.comet || g.modes.comet.state === 'run' ? 1000 : 100,
  comboShots: ['orbitL', 'orbitR', 'hyper'], comboValue: 10000,
  banks: [{ ids: ['dS', 'dT', 'dA', 'dR'], value: 5000 }],
  shots: ['orbitL', 'orbitR', 'hyper', 'bank', 'ion'],
  modes: [
    { id: 'meteor', name: 'METEOR STORM', desc: 'POP BUMPERS 2,500', call: 'meteor storm', time: 30, shots: { pop: 2500 }, goal: 15, award: 100000 },
    { id: 'comet', name: 'COMET RUN', desc: 'LOOPS 25,000', call: 'comet run', time: 30, shots: { orbitL: 25000, orbitR: 25000 }, goal: 3, award: 120000 },
    { id: 'hunt', name: 'STAR HUNT', desc: 'HIT THE FLASHING TARGET', call: 'star hunt', time: 35, goal: 4, award: 150000,
      start: (g, s) => { s.target = pick(['target:warp', 'target:tI', 'target:tO', 'target:tN', 'drop:dS', 'drop:dT', 'drop:dA', 'drop:dR']); },
      lit: (g, s, id) => id === s.target ? 15000 + s.prog * 5000 : 0, litShots: (g, s) => [s.target.replace(/^target:t[ION]$/, 'ion').replace(/^target:warp$/, 'bank')],
      hit: (g, s) => { s.target = pick(['target:warp', 'target:tI', 'target:tO', 'target:tN', 'drop:dS', 'drop:dT', 'drop:dA', 'drop:dR'].filter(x => x !== s.target)); } },
    { id: 'planet', name: 'PLANET FALL', desc: 'TOP LANES 10,000', call: 'planet fall', time: 30, shots: { lane: 10000 }, goal: 6, award: 100000 },
  ],
  wizard: { name: 'SUPERNOVA', at: 'HYPERSPACE', desc: 'EVERYTHING SCORES', call: 'supernova', balls: 3 },
  superShot: 'hyper', superName: 'HYPERSPACE', jackpotStep: 25000, superMult: 4, superEvery: 3,
  jackpotLit: (g, id) => id === g.st.jp,
  init(g) { g.st = { bank: 0, warp: 0, ion: [0, 0, 0], comet: false, jp: 'orbitL' }; },
  mbStart(g) { g.st.jp = 'orbitL'; },
  jackpotHit(g) { g.st.jp = g.st.jp === 'orbitL' ? 'orbitR' : 'orbitL'; },
  bankComplete(g) {
    g.st.bank++; g.modeLit++; g.show({ top: 'STAR BANK ' + g.st.bank, big: 'MISSION LIT', bottom: 'SHOOT HYPERSPACE', dur: 2, anim: 'burst' }); g.say('mission is lit');
    if (g.st.bank % 3 === 0) g.lightEB();
  },
  shot(g, id, e) {
    if (id === 'target:warp') { g.st.warp++; const v = g.add(10000 * g.st.warp); g.show({ top: 'WARP ' + g.st.warp, big: fmt(v), bottom: g.st.warp === 2 ? 'COMET SPINNER LIT' : g.st.warp === 4 ? 'EXTRA BALL LIT' : '', dur: 1.6, anim: 'warp' }); g.sfx('warp');
      if (g.st.warp === 2) g.st.comet = true; if (g.st.warp === 4) g.lightEB(); }
    const ion = { 'target:tI': 0, 'target:tO': 1, 'target:tN': 2 }[id];
    if (ion != null) { g.st.ion[ion] = 1; if (g.st.ion.every(Boolean)) { g.st.ion = [0, 0, 0]; g.add(25000); if (!g.mb && g.locks + g.lockLit < 2) { g.lockLit++; g.show({ top: 'ION COMPLETE', big: 'LOCK IS LIT', dur: 2, anim: 'flash' }); g.say('lock is lit'); } else g.show({ top: 'ION COMPLETE', big: '25,000', dur: 1.4 }); } }
    if (id === 'orbitR' && g.ebLit) g.collectEB();
    if (id === 'hyper') {
      let t = 0.8;
      if (g.wizLit && !g.mb) { g.startWizard(); t = 2.5; }
      else if (g.lockLit && !g.mb && !g.wiz) { g.lockLit--; g.locks++; if (g.locks >= 2) { g.locks = 0; g.startMB('BLACK HOLE', 3, { jackpot: 75000, call: 'black hole multiball' }); t = 2.8; } else { g.show({ top: 'HYPERSPACE', big: 'BALL ' + g.locks + ' LOCKED', dur: 1.8, anim: 'lock' }); g.say('ball locked'); g.sfx('lock'); t = 1.6; } }
      if (g.modeLit && !g.wiz) { if (g.startMode()) t = Math.max(t, 2.4); }
      if (t === 0.8) { const v = g.add(3000 * (1 + g.st.bank)); g.show({ top: 'HYPERSPACE', big: fmt(v), dur: 1 }); }
      hold(g, e, t);
    }
  },
  wizardShot(g, id) { g.add(5000, { raw: true }); if (g.R.shots.includes(id) || id === 'hyper') { g.add(50000); g.show({ top: 'SUPERNOVA', big: fmt(g.score), dur: 0.8 }); } return true; },
  lamps(g, set) {
    set('A_hyper', g.wizLit || g.lockLit || g.modeLit ? 3 : 0); set('A_orbL', g.st.comet ? 1 : 0); set('A_orbR', g.ebLit ? 2 : 0);
    set('A_ion', g.lockLit ? 0 : 2); set('A_bank', 0);
  },
};

/* ======================================================== MIDNIGHT MANOR */
const MANOR_JP = ['orbitL', 'rampL', 'rampR', 'orbitR'];
const manor = {
  lanes: ['laneR', 'laneI', 'laneP'], skillValue: 500000, laneValue: 10000, laneComplete: 100000, skillText: 'SKILL SHOT: LIT R-I-P LANE',
  replay: 30000000, replayStep: 30000000, ballSave: 12,
  popValue: () => 5000, slingValue: 110, dropValue: 25000, targetValue: 10000, saucerValue: 50000, orbitValue: 250000, rampValue: 250000,
  spinValue: g => g.modes.bats.state === 'run' ? 50000 : 2000,
  comboShots: ['orbitL', 'rampL', 'crypt', 'rampR', 'orbitR'], comboValue: 250000,
  banks: [{ ids: ['dB', 'dO', 'dO2'], value: 100000 }],
  shots: ['orbitL', 'rampL', 'crypt', 'rampR', 'orbitR'],
  modes: [
    { id: 'hall', name: 'HAUNTED HALLWAY', desc: 'ORBITS 750,000', time: 35, shots: { orbitL: 750000, orbitR: 750000 }, goal: 3, award: 2000000 },
    { id: 'stairs', name: 'STAIRWAY SCREAMS', desc: 'RAMPS 1 MILLION', call: 'stairway of screams', time: 35, shots: { rampL: 1000000, rampR: 1000000 }, goal: 3, award: 2500000 },
    { id: 'polter', name: 'POLTERGEIST', desc: 'POPS 100,000', time: 30, shots: { pop: 100000 }, goal: 20, award: 2000000,
      start: g => { g.st.polter = 0; }, stop: g => { const m = g.w.magnets[0]; m.on = false; } },
    { id: 'bats', name: 'BELFRY BATS', desc: 'SPINNER + BELFRY', time: 35, shots: { 'spin:spinL': 50000, rampR: 1500000 }, goal: 25, award: 2500000 },
    { id: 'mirror', name: 'MIRROR MAZE', desc: 'FOLLOW THE LIGHT', time: 40, goal: 4, award: 3000000,
      start: (g, s) => { s.at = 0; }, lit: (g, s, id) => id === MANOR_JP.concat('crypt')[s.at] ? 1000000 + 250000 * s.prog : 0,
      litShots: (g, s) => [MANOR_JP.concat('crypt')[s.at]], hit: (g, s) => { s.at = (s.at + 1 + Math.floor(Math.random() * 3)) % 5; } },
  ],
  wizard: { name: 'MIDNIGHT MADNESS', at: 'THE CRYPT', desc: 'ALL SHOTS 5 MILLION', call: 'midnight madness', balls: 4 },
  superShot: 'target:ghost', superName: 'THE GHOST', jackpotStep: 500000, superMult: 5, superEvery: 4,
  jackpotLit: (g, id) => !!g.st.jp && g.st.jp.has(id),
  init(g) { g.st = { ramps: 0, ghostHits: 0, ghostLevel: 0, ghostT: 40, jp: null, myst: 0 }; },
  ghost(g, on) { const s = g.w.segs.find(x => x.id === 'ghost'); if (!s) return; if (on && g.w.balls.some(b => !b.held && !b.rail && Math.hypot(b.x - 0.30, b.y - 0.605) < 0.03)) return; s.on = on; g.st.ghostDown = on; g.st.ghostHits = 0; if (on) { g.sfx('ghost'); g.say('the ghost appears'); } },
  mbStart(g) { g.st.jp = new Set(MANOR_JP); },
  jackpotHit(g, id) { g.st.jp.delete(id); if (!g.st.jp.size) { g.st.jp = new Set(MANOR_JP); manor.ghost(g, true); } },
  superHit(g) { manor.ghost(g, false); },
  mbEnd(g) { g.st.jp = null; manor.ghost(g, false); },
  bankComplete(g) { g.modeLit++; g.show({ top: 'B-O-O', big: 'HAUNT IS LIT', bottom: 'SHOOT THE CRYPT', dur: 2, anim: 'burst' }); g.say('haunt is lit'); },
  tick(g, dt) {
    if (g.phase === 'play' && !g.mb && !g.wiz && !g.st.ghostDown) { g.st.ghostT -= dt; if (g.st.ghostT <= 0) { g.st.ghostT = 45; manor.ghost(g, true); } }
    const m = g.w.magnets[0];
    if (g.modes.polter.state === 'run') { g.st.polter = (g.st.polter || 0) + dt; const ph = g.st.polter % 6; m.on = ph > 4.6; m.k = 9; m.damp = 6; if (ph > 5.85 && m.on) { m.on = false; for (const b of g.w.balls) if (!b.held && !b.rail && Math.hypot(b.x - m.x, b.y - m.y) < 0.03) { b.vx = (Math.random() - 0.5) * 2.6; b.vy = 0.8 + Math.random() * 1.2; g.sfx('magnet'); } } }
  },
  shot(g, id, e) {
    if (id === 'rampL' || id === 'rampR') { g.st.ramps++; if (!g.mb && !g.wiz && g.st.ramps % 2 === 0 && g.locks + g.lockLit < 3) { g.lockLit++; g.show({ top: 'RAMP ' + g.st.ramps, big: 'LOCK IS LIT', dur: 1.8, anim: 'flash' }); g.say('lock is lit'); } if (g.st.ramps === 10) g.lightEB(); }
    if (id === 'target:ghost') { if (g.mb) return; g.st.ghostHits++; g.sfx('ghosthit'); if (g.st.ghostHits >= 3) { g.st.ghostLevel++; const v = g.add(1000000 * g.st.ghostLevel); g.show({ top: 'GHOST BANISHED', big: fmt(v), dur: 2.4, anim: 'ghost' }); g.say('ghost banished'); g.event('ghost'); manor.ghost(g, false); if (g.st.ghostLevel === 2) g.lightEB(); } else g.show({ top: 'GHOST', big: (3 - g.st.ghostHits) + ' MORE HITS', dur: 1 }); }
    if (id === 'crypt') {
      let t = 0.9, did = false;
      if (g.wizLit && !g.mb) { g.startWizard(); t = 2.6; did = true; }
      else if (g.lockLit && !g.mb && !g.wiz) { g.lockLit--; g.locks++; did = true; if (g.locks >= 3) { g.locks = 0; g.startMB('SEANCE', 3, { jackpot: 2000000, call: 'seance multiball' }); t = 3; } else { g.show({ top: 'THE CRYPT', big: 'SPIRIT ' + g.locks + ' LOCKED', dur: 1.8, anim: 'lock' }); g.say('ball locked'); g.sfx('lock'); t = 1.8; } }
      if (g.modeLit && !g.wiz && g.startMode()) { t = Math.max(t, 2.6); did = true; }
      if (g.ebLit && g.collectEB()) { did = true; t = Math.max(t, 2); }
      if (!did) { const list = [['500,000', () => g.add(500000)], ['LIGHT LOCK', () => { if (g.locks + g.lockLit < 3 && !g.mb) g.lockLit++; else g.add(750000); }], ['BONUS X', () => { if (g.bonusX < 5) g.bonusX++; }], ['1 MILLION', () => g.add(1000000)], ['HAUNT LIT', () => { g.modeLit++; }], ['BALL SAVE', () => { g.saveUntil = g.t + 15; }]];
        const [lab, fn] = list[(g.st.myst++ * 7 + Math.floor(Math.random() * 3)) % list.length]; fn(); g.show({ top: 'CRYPT MYSTERY', big: lab, dur: 1.8, anim: 'mystery' }); g.sfx('mystery'); t = 1.8; }
      hold(g, e, t);
    }
  },
  wizardShot(g, id) { if (g.R.shots.includes(id)) { g.add(5000000); g.show({ top: 'MIDNIGHT MADNESS', big: fmt(g.score), dur: 0.9 }); g.sfx('jackpot'); return true; } g.add(50000, { raw: true }); return true; },
  lamps(g, set) {
    set('A_crypt', g.wizLit || g.lockLit || g.modeLit || g.ebLit ? 3 : 0);
    if (!g.mb && !g.wiz) { const n = g.st.ramps % 2; set('A_rampL', n ? 2 : 0); set('A_rampR', n ? 2 : 0); }
    set('A_boo', g.modeLit ? 0 : 2);
  },
};

/* ======================================================== PRIMEVAL PARK */
const PARK_JP = ['orbitL', 'rampL', 'rampR', 'orbitR'];
const park = {
  lanes: ['laneD', 'laneN', 'laneA'], skillValue: 750000, laneValue: 15000, laneComplete: 150000, skillText: 'SKILL SHOT: LIT D-N-A LANE',
  replay: 40000000, replayStep: 40000000, ballSave: 12,
  popValue: () => 10000, slingValue: 110, dropValue: 50000, targetValue: 25000, saucerValue: 100000, orbitValue: 300000, rampValue: 400000,
  spinValue: g => g.modes.storm.state === 'run' ? 75000 : 3000,
  comboShots: ['orbitL', 'rampL', 'mouth', 'rampR', 'orbitR'], comboValue: 300000,
  banks: [{ ids: ['dR', 'dA', 'dP'], value: 150000 }],
  shots: ['orbitL', 'rampL', 'mouth', 'rampR', 'orbitR'],
  modes: [
    { id: 'feed', name: 'FEEDING TIME', desc: 'FEED THE T. REX', call: 'feeding time', time: 35, shots: { mouth: 1500000, 'target:trex': 500000 }, goal: 3, award: 3000000 },
    { id: 'hunt', name: 'RAPTOR HUNT', desc: 'RAPTOR TARGETS 750K', call: 'raptor hunt', time: 35, shots: { 'drop:dR': 750000, 'drop:dA': 750000, 'drop:dP': 750000 }, goal: 3, award: 2500000 },
    { id: 'stamp', name: 'STAMPEDE', desc: 'RAMPS + ORBITS 1M', call: 'stampede', time: 40, shots: { rampL: 1000000, rampR: 1000000, orbitL: 1000000, orbitR: 1000000 }, goal: 4, award: 3000000 },
    { id: 'storm', name: 'TROPICAL STORM', desc: 'SPIN TO RESTORE POWER', call: 'tropical storm', time: 35, shots: { 'spin:fence': 75000 }, goal: 30, award: 2500000,
      start: g => { g.st.fenceOff = true; g.st.dark = true; }, stop: g => { g.st.fenceOff = false; g.st.dark = false; } },
    { id: 'hatch', name: 'HATCHLINGS', desc: 'HATCHERY POPS 150K', call: 'hatchlings', time: 30, shots: { pop: 150000 }, goal: 20, award: 2000000 },
  ],
  wizard: { name: 'EXTINCTION EVENT', at: 'THE T. REX', desc: 'ALL SHOTS 5 MILLION', call: 'extinction event', balls: 4 },
  superShot: 'mouth', superName: 'THE T. REX', jackpotStep: 500000, superMult: 5, superEvery: 4,
  jackpotLit: (g, id) => !!g.st.jp && g.st.jp.has(id),
  init(g) { g.st = { fence: 0, kick: false, pens: 0, bash: 0, jp: null, roar: 0 }; },
  mbStart(g) { g.st.jp = new Set(PARK_JP); },
  jackpotHit(g, id) { g.st.jp.delete(id); if (!g.st.jp.size) g.st.jp = new Set(PARK_JP); },
  superHit(g) { g.st.roar = g.t; g.sfx('roar'); },
  mbEnd(g) { g.st.jp = null; },
  bankComplete(g) { g.st.pens++; g.modeLit++; g.show({ top: 'RAPTORS ESCAPED', big: 'EXHIBIT LIT', bottom: 'SHOOT THE T. REX', dur: 2, anim: 'raptor' }); g.say('exhibit is lit'); if (g.st.pens === 3) g.lightEB(); },
  shot(g, id, e) {
    if (id === 'spin:fence' && !g.st.fenceOff && !g.st.kick) { g.st.fence = Math.min(100, g.st.fence + 4); if (g.st.fence >= 100) { g.st.kick = true; g.show({ top: 'ELECTRIC FENCE', big: 'ONLINE', bottom: 'KICKBACK LIT', dur: 1.8, anim: 'zap' }); g.say('fence online'); g.sfx('zap'); } }
    if (id === 'outL' && g.st.kick && !g.st.fenceOff) { const b = ballOf(g, e); if (b && b.vy < 0) { g.st.kick = false; g.st.fence = 0; g.w.kick(b, 0.12, 2.5); g.sfx('kickback'); g.show({ top: 'FENCE', big: 'KICKBACK', dur: 1.2, anim: 'zap' }); g.flashOn('L_kick', 0.6); } }
    if (id === 'target:trex') { g.st.bash++; g.st.roar = g.t; g.sfx('roar'); g.add(100000); }
    if (id === 'rampL' && !g.mb && !g.wiz && g.locks + g.lockLit < 2) { g.lockLit++; g.show({ top: 'JEEP TOUR', big: 'LOCK IS LIT', bottom: 'SHOOT THE HELIPAD', dur: 1.8, anim: 'flash' }); g.say('helipad is lit'); }
    if (id === 'rampR' && g.lockLit && !g.mb && !g.wiz) {
      const b = ballOf(g, e); g.lockLit--; g.locks++; if (b) { b.railHold = g.w.time + 1.6; }
      if (g.locks >= 2) { g.locks = 0; g.startMB('PARK ESCAPE', 3, { jackpot: 2500000, call: 'park escape multiball' }); } else { g.show({ top: 'HELIPAD', big: 'BALL ' + g.locks + ' LOCKED', bottom: 'CHOPPER WAITING', dur: 1.8, anim: 'heli' }); g.say('ball locked'); g.sfx('lock'); }
    }
    if (id === 'mouth') {
      let t = 0.9, did = false; g.st.roar = g.t;
      if (g.wizLit && !g.mb) { g.startWizard(); t = 2.6; did = true; }
      if (!did && g.modeLit && !g.wiz && g.startMode()) { t = 2.6; did = true; }
      if (g.ebLit && g.collectEB()) { did = true; t = Math.max(t, 2); }
      if (!did) { const v = g.add(250000 + 50000 * g.st.bash); g.show({ top: 'T. REX FED', big: fmt(v), dur: 1.3, anim: 'trex' }); }
      g.sfx('chomp'); hold(g, e, t);
    }
  },
  wizardShot(g, id) { if (g.R.shots.includes(id)) { g.add(5000000); g.show({ top: 'EXTINCTION EVENT', big: fmt(g.score), dur: 0.9 }); g.sfx('jackpot'); return true; } g.add(50000, { raw: true }); return true; },
  lamps(g, set) {
    set('A_mouth', g.wizLit || g.modeLit || g.ebLit ? 3 : 0); set('A_rampR', g.lockLit && !g.mb ? 3 : 0); set('A_rampL', !g.mb && g.locks + g.lockLit < 2 ? 2 : 0);
    set('L_kick', g.st.kick ? 1 : g.st.fence > 0 ? (g.st.fence / 100) * 0.5 : 0); set('A_orbL', !g.st.kick ? 2 : 0); set('A_pen', g.modeLit ? 0 : 2);
  },
};
function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
export const RULES = { nova, manor, park };
