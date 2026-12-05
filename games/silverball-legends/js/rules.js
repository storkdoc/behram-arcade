/* ==========================================================================
   SILVERBALL LEGENDS - rules.js
   The game ("machine") logic shared by every table: balls, ball save, skill
   shot, lane change, bonus + multiplier, tilt warnings, combos, timed modes
   that stack, lock + multiball, jackpots / super jackpots, extra balls,
   replays, wizard modes and match. Each table supplies its own rules
   module (shots, modes, qualifications, values, toys) in tablerules.js.
   Output for the renderer/audio/DMD goes into g.fx (drained each frame).
   ========================================================================== */
export const fmt = n => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const rnd = (a, b) => a + Math.random() * (b - a);
export class Game {
  constructor(def, world, rules, opts = {}) {
    this.def = def; this.w = world; this.R = rules; this.opts = opts;
    this.score = 0; this.ball = 0; this.maxBalls = opts.balls || 3; this.extra = 0; this.ebLit = 0; this.ebTotal = 0;
    this.bonus = 0; this.bonusX = 1; this.tiltMeter = 0; this.warnings = 0; this.tilted = false;
    this.saveUntil = 0; this.phase = 'idle'; this.fx = []; this.t = 0; this.lanes = []; this.skill = null; this.combo = { n: 0, at: -9 };
    this.modes = {}; for (const m of rules.modes) this.modes[m.id] = { state: 'unlit', prog: 0, t: 0, played: 0 };
    this.modeSel = 0; this.modeLit = 0; this.locks = 0; this.lockLit = 0; this.mb = null; this.wiz = null; this.wizLit = false;
    this.replayAt = rules.replay || 1e9; this.replays = 0; this.stats = { jackpots: 0, supers: 0, modes: 0, ramps: 0, orbits: 0, combos: 0, skill: 0 };
    this.lamps = {}; this.flash = {}; this.ballStart = 0; this.mult = 1; this.lastSw = 0; this.over = false; this.pending = []; this.lockedHold = 0;
    this.st = {}; // table-specific state
    rules.init && rules.init(this);
  }
  /* ---------- helpers for table rules ---------- */
  add(pts, opt = {}) { if (this.tilted || this.over) return 0; const p = Math.round(pts * (opt.raw ? 1 : this.mult)); this.score += p; if (opt.bonus !== false) this.bonus += Math.round(p * 0.02 / 10) * 10; if (this.score >= this.replayAt) { this.replays++; this.replayAt += this.R.replayStep || this.R.replay; this.knock(); this.awardEB('REPLAY'); } return p; }
  sfx(n, o) { this.fx.push(Object.assign({ t: 'snd', n }, o)); }
  show(o) { this.fx.push(Object.assign({ t: 'dmd' }, o)); }
  say(text, o) { this.fx.push(Object.assign({ t: 'say', text }, o)); }
  knock() { this.fx.push({ t: 'snd', n: 'knock' }); }
  flashOn(id, dur = 0.3) { this.flash[id] = this.t + dur; this.fx.push({ t: 'flash', id }); }
  event(type, o) { this.fx.push(Object.assign({ t: 'ev', type }, o)); }
  get inPlay() { return this.w.balls.length; }
  get busy() { return !!(this.mb || this.wiz); }
  running() { return this.R.modes.filter(m => this.modes[m.id].state === 'run'); }

  /* ---------- flow ---------- */
  start() { this.ball = 0; this.score = 0; this.nextBall(true); this.sfx('start'); this.fx.push({ t: 'music', m: 'main' }); }
  nextBall(first) {
    if (!first && this.extra > 0) { this.extra--; this.show({ top: 'SHOOT AGAIN', big: 'SAME PLAYER', dur: 2, anim: 'flash' }); this.say('shoot again'); }
    else this.ball++;
    if (this.ball > this.maxBalls) return this.gameOver();
    this.tilted = false; this.warnings = 0; this.tiltMeter = 0; this.bonus = 0; this.bonusX = 1; this.mult = 1; this.combo.n = 0;
    for (const f of this.w.flippers) f.dead = false;
    this.lanes = this.lanes.map(() => false);
    this.w.serve(); this.phase = 'plunge'; this.ballStart = this.t; this.saveUntil = 0; this.skill = { lane: Math.floor(Math.random() * (this.R.lanes || []).length), live: true };
    this.R.ballStart && this.R.ballStart(this);
    this.show({ top: 'BALL ' + this.ball, big: fmt(this.score), bottom: this.R.skillText || 'SKILL SHOT: LIT LANE', dur: 2.2 });
    this.event('ball', { ball: this.ball });
  }
  launched() { if (this.phase === 'plunge') { this.phase = 'play'; this.saveUntil = Math.max(this.saveUntil, this.t + (this.R.ballSave || 12)); } }
  drain() {
    if (this.over) return;
    if (!this.tilted && this.t < this.saveUntil && this.phase !== 'end') { // ball save
      this.w.serve(); this.w.autoLaunch(0.7); this.show({ top: 'BALL SAVED', big: 'DON\'T MOVE', dur: 1.6, anim: 'flash' }); this.say('ball saved'); this.sfx('save');
      if (!this.mb) this.saveUntil = this.t + 1.5; return;
    }
    const n = this.inPlay; // balls left (already removed)
    if (this.wiz && n <= 1) this.endWizard();
    if (this.mb && n <= 1) this.endMB();
    if (n > 0) return;
    if (this.pending.length) return;
    this.endOfBall();
  }
  endOfBall() {
    this.phase = 'end'; this.saveUntil = 0;
    for (const m of this.running()) this.endMode(m, false);
    const bonus = this.tilted ? 0 : this.bonus * this.bonusX;
    this.fx.push({ t: 'music', m: 'drain' });
    this.event('ballEnd', { ball: this.ball });
    this.endT = this.t + (this.tilted ? 1.6 : 3.4);
    if (!this.tilted) { this.show({ top: 'BONUS ' + fmt(this.bonus), big: 'X ' + this.bonusX, bottom: 'TOTAL ' + fmt(bonus), dur: 3.2, anim: 'count' }); this.sfx('bonus'); this.add(bonus, { raw: true, bonus: false }); }
  }
  gameOver() {
    this.over = true; this.phase = 'over'; this.fx.push({ t: 'music', m: 'over' });
    const m = Math.floor(Math.random() * 10) * 10, mine = Math.floor(this.score / 10) % 10 * 10;
    this.match = { n: m, hit: m === mine };
    this.show({ top: 'GAME OVER', big: fmt(this.score), bottom: 'MATCH ' + String(m).padStart(2, '0') + (this.match.hit ? '  WINNER!' : ''), dur: 4, anim: 'match' });
    if (this.match.hit) this.knock();
    this.say('game over'); this.event('over', { score: this.score });
  }

  /* ---------- input ---------- */
  flip(side, on) {
    if (this.tilted || this.over) return;
    const f = this.w.flippers[side === 'L' ? 0 : 1]; if (f.on === on) return; f.on = on;
    if (on) { this.sfx('flip', { side }); this.laneChange(side === 'L' ? -1 : 1); } else this.sfx('flipdown', { side });
  }
  laneChange(dir) {
    const L = this.R.lanes; if (!L || !L.length) return;
    if (this.phase === 'plunge' && this.skill) { this.skill.lane = (this.skill.lane + dir + L.length) % L.length; return; }
    if (!this.lanes.length) return; const a = this.lanes.slice(); for (let i = 0; i < L.length; i++) this.lanes[(i + dir + L.length) % L.length] = a[i];
  }
  nudge(dx, dy) {
    if (this.over) return; this.w.nudge(dx, dy); this.fx.push({ t: 'shake', x: -dx, y: -dy }); this.sfx('nudge');
    if (this.tilted) return;
    if (this.tiltMeter > 1.7) { this.warnings++; this.tiltMeter = 0.6; this.sfx('warn');
      if (this.warnings >= 3) { this.tilted = true; for (const f of this.w.flippers) { f.dead = true; f.on = false; } this.mb = null; this.saveUntil = 0; this.show({ big: 'TILT', dur: 4, anim: 'flash' }); this.say('tilt'); this.sfx('tilt'); this.event('tilt'); }
      else { this.show({ big: 'DANGER' + (this.warnings === 2 ? ' DANGER' : ''), dur: 1.2, anim: 'flash' }); this.say('danger'); } }
    else this.tiltMeter += 1;
  }

  /* ---------- per-frame ---------- */
  update(dt) {
    this.t += dt;
    this.tiltMeter = Math.max(0, this.tiltMeter - dt * 0.45);
    for (const e of this.w.takeEvents()) this.handle(e);
    // modes
    for (const m of this.R.modes) { const s = this.modes[m.id]; if (s.state === 'run' && !this.holdTimers()) { s.t -= dt; if (s.t <= 0) this.endMode(m, false); } }
    if (this.endT && this.t > this.endT) { this.endT = 0; if (!this.over) this.nextBall(false); }
    if (this.mb && this.mb.superUntil && this.t > this.mb.superUntil) { this.mb.superUntil = 0; this.mb.superLit = false; }
    for (let i = this.pending.length - 1; i >= 0; i--) if (this.t >= this.pending[i].at) { const p = this.pending.splice(i, 1)[0]; p.fn(); }
    this.R.tick && this.R.tick(this, dt);
    this.computeLamps();
  }
  holdTimers() { return this.w.balls.length > 0 && this.w.balls.every(b => b.held); }
  later(sec, fn) { this.pending.push({ at: this.t + sec, fn }); }

  handle(e) {
    const R = this.R, b = e.ball;
    if (e.type === 'drain') { this.sfx('drain'); return this.drain(); }
    if (e.type === 'launch') { this.sfx('plunge', { v: e.speed }); this.launched(); return; }
    if (e.type === 'rescue' || e.type === 'ballsearch') { if (e.type === 'ballsearch') this.show({ top: 'BALL SEARCH', dur: 1 }); return; }
    if (this.tilted) return;
    if (e.type === 'flipperhit') { this.sfx('flipperhit', { v: e.v }); return; }
    if (e.type === 'clack') { this.sfx('clack', { v: e.v }); return; }
    if (e.type === 'eject') { this.sfx('kick'); return R.eject && R.eject(this, e); }
    if (e.type === 'spin') { this.sfx('spin'); this.add(R.spinValue ? R.spinValue(this, e.id) : 100); return this.shot('spin:' + e.id, e); }
    if (e.type === 'sling') { this.sfx('sling'); this.flashOn('sling' + e.id, 0.15); this.add(R.slingValue || 110); this.modeSel = (this.modeSel + 1) % R.modes.length; return this.shot('sling', e); }
    if (e.type === 'rubber' || e.type === 'post') { this.sfx('rubber', { v: e.v }); this.add(10); return; }
    if (e.type === 'bumper') { this.sfx('pop', { id: e.id }); this.flashOn(e.id, 0.12); this.add(R.popValue ? R.popValue(this) : 1000); return this.shot('pop', e); }
    if (e.type === 'drop') { this.sfx('drop'); this.add(R.dropValue || 2500); this.shot('drop:' + e.id, e); this.checkBanks(); return; }
    if (e.type === 'target') { this.sfx('target'); this.flashOn(e.id, 0.2); this.add(R.targetValue || 1000); return this.shot('target:' + e.id, e); }
    if (e.type === 'ramp') { this.sfx('ramp'); this.stats.ramps++; this.add(R.rampValue || 50000); return this.major(e.id, e); }
    if (e.type === 'rampenter') { this.sfx('rampenter'); return; }
    if (e.type === 'rampfail') { this.sfx('rampfail'); return; }
    if (e.type === 'railend') { this.sfx('railend'); return R.railEnd && R.railEnd(this, e); }
    if (e.type === 'lock') { return R.lockHold && R.lockHold(this, e); }
    if (e.type === 'saucer') { this.sfx('saucer'); this.add(R.saucerValue || 5000); return this.major(e.id, e); }
    if (e.type === 'line') {
      const id = e.id; const ball = this.w.balls.find(x => x.id === b);
      if (id === 'shooter') return;
      if (/^(in|out)[LR]$/.test(id)) { this.sfx(id[0] === 'i' ? 'inlane' : 'outlane'); this.add(id[0] === 'i' ? 5000 : 10000); this.flashOn('L_' + id, 0.4); return this.shot(id, e); }
      if (R.lanes && R.lanes.includes(id)) return this.topLane(id, ball);
      if (id === 'orbL' || id === 'orbR') return this.orbitLine(id, e, ball);
      return this.shot('line:' + id, e);
    }
  }
  topLane(id, ball) {
    const L = this.R.lanes, i = L.indexOf(id); this.sfx('lane'); this.add(this.R.laneValue || 3000);
    if (ball && ball.plunge && this.skill && this.skill.live) {
      this.skill.live = false; ball.plunge = false;
      if (i === this.skill.lane) { const v = this.R.skillValue || 250000; this.add(v); this.stats.skill++; this.show({ top: 'SKILL SHOT', big: fmt(v * this.mult), dur: 2, anim: 'burst' }); this.say('skill shot'); this.sfx('skill'); this.event('skill'); }
    }
    if (!this.lanes.length) this.lanes = L.map(() => false);
    this.lanes[i] = true;
    if (this.lanes.every(Boolean)) { this.lanes = L.map(() => false); if (this.bonusX < 5) this.bonusX++; this.add(this.R.laneComplete || 25000); this.show({ top: 'BONUS', big: this.bonusX + 'X', dur: 1.4, anim: 'burst' }); this.sfx('advance'); this.R.lanesComplete && this.R.lanesComplete(this); }
    this.shot('lane', { id });
  }
  orbitLine(id, e, ball) {
    if (!ball) return; if (ball.plunge && this.phase !== 'plunge' && this.t - (ball.launchedAt || 0) > 4) ball.plunge = false;
    if (ball.plunge) return;
    if (e.vy > 0) { ball.orb = { side: id === 'orbL' ? 'L' : 'R', at: this.t }; return; }
    if (ball.orb && this.t - ball.orb.at < 3) { const side = ball.orb.side, other = id === 'orbL' ? 'R' : 'L'; ball.orb = null; if (side === other) { this.sfx('orbit'); this.stats.orbits++; this.add(this.R.orbitValue || 25000); this.major('orbit' + side, e); } }
  }
  checkBanks() {
    for (const bank of this.R.banks || []) {
      const segs = this.w.segs.filter(s => s.kind === 'drop' && bank.ids.includes(s.id));
      if (segs.length && segs.every(s => s.on === false) && !bank._resetting) {
        bank._resetting = true; this.later(0.05, () => { this.add(bank.value || 25000); this.sfx('bank'); this.R.bankComplete && this.R.bankComplete(this, bank); });
        this.later(1.2, () => { this.resetBank(bank); });
      }
    }
  }
  resetBank(bank) {
    const segs = this.w.segs.filter(s => s.kind === 'drop' && bank.ids.includes(s.id));
    const blocked = this.w.balls.some(b => !b.rail && !b.held && segs.some(s => Math.hypot(b.x - (s.ax + s.bx) / 2, b.y - (s.ay + s.by) / 2) < 0.03));
    if (blocked) return this.later(0.4, () => this.resetBank(bank));
    for (const s of segs) s.on = true; bank._resetting = false; this.sfx('reset');
  }
  /* a "major" shot: ramp, orbit, scoop/saucer; handles combos, then everything */
  major(id, e) {
    const C = this.R.comboShots || [];
    if (C.includes(id)) { if (this.t - this.combo.at < 3.2 && this.combo.last !== id) { this.combo.n++; const v = (this.R.comboValue || 50000) * this.combo.n; this.add(v); this.stats.combos++; this.show({ top: this.combo.n + 1 + ' WAY COMBO', big: fmt(v * this.mult), dur: 1.4, anim: 'burst' }); this.say('combo'); this.sfx('combo'); if (this.combo.n >= 2) this.event('combo', { n: this.combo.n + 1 }); } else this.combo.n = 0; this.combo.at = this.t; this.combo.last = id; }
    this.shot(id, e);
  }
  /* generic shot dispatch: modes, multiball, wizard, then the table's own rules */
  shot(id, e) {
    let used = false;
    if (this.wiz) used = this.R.wizardShot ? this.R.wizardShot(this, id, e) || used : used;
    if (this.mb) used = this.mbShot(id, e) || used;
    for (const m of this.R.modes) { const s = this.modes[m.id]; if (s.state !== 'run') continue;
      const v = m.lit ? m.lit(this, s, id) : (m.shots && m.shots[id]);
      if (v) { const p = this.add(v); s.prog++; used = true; this.sfx('modehit'); this.flashOn('mode', 0.3);
        this.show({ top: m.name, big: fmt(p), bottom: m.goal ? Math.max(0, m.goal - s.prog) + ' MORE' : '', dur: 1.2 });
        m.hit && m.hit(this, s, id); if (m.goal && s.prog >= m.goal) this.endMode(m, true); }
    }
    this.R.shot && this.R.shot(this, id, e, used);
  }
  /* ---------- modes ---------- */
  startMode(mid) {
    const m = mid ? this.R.modes.find(x => x.id === mid) : this.nextMode(); if (!m) return false;
    const s = this.modes[m.id]; if (s.state === 'run') return false;
    s.state = 'run'; s.t = m.time || 30; s.prog = 0; s.played++; this.modeLit = Math.max(0, this.modeLit - 1);
    this.show({ top: 'MODE START', big: m.name, bottom: m.desc, dur: 3, anim: 'mode', art: m.art || m.id }); this.say(m.call || m.name.toLowerCase()); this.sfx('modestart');
    this.fx.push({ t: 'music', m: 'mode' });
    m.start && m.start(this, s); this.event('modeStart', { name: m.name }); return true;
  }
  nextMode() { const list = this.R.modes; for (let k = 0; k < list.length; k++) { const m = list[(this.modeSel + k) % list.length]; if (this.modes[m.id].state !== 'run' && this.modes[m.id].state !== 'done') return m; } for (const m of list) if (this.modes[m.id].state !== 'run') return m; return null; }
  endMode(m, done) {
    const s = this.modes[m.id]; if (s.state !== 'run') return; m.stop && m.stop(this, s);
    if (done) { s.state = 'done'; const v = this.add(m.award || 500000); this.stats.modes++; this.show({ top: m.name + ' COMPLETE', big: fmt(v), dur: 2.6, anim: 'burst' }); this.say('mode complete'); this.sfx('complete'); this.knockSoft(); this.event('modeDone', { name: m.name });
      if (this.R.modes.every(x => this.modes[x.id].state === 'done') && !this.wizLit && !this.wiz) { this.wizLit = true; this.show({ top: this.R.wizard.name, big: 'IS LIT', bottom: 'SHOOT ' + this.R.wizard.at, dur: 3, anim: 'flash' }); this.say(this.R.wizard.call || 'wizard mode is lit'); } }
    else { s.state = s.played && s.state !== 'done' ? 'played' : 'unlit'; this.show({ top: m.name, big: 'TOTAL ' + fmt(s.prog), dur: 1.2 }); }
    if (!this.running().length && !this.mb && !this.wiz) this.fx.push({ t: 'music', m: 'main' });
  }
  knockSoft() { this.fx.push({ t: 'snd', n: 'complete2' }); }
  /* ---------- multiball ---------- */
  addBalls(n, delay = 0.9) { for (let i = 0; i < n; i++) this.later(0.25 + i * delay, () => { if (this.over) return; this.w.serve(); this.w.autoLaunch(0.35); }); }
  startMB(name, balls, o = {}) {
    if (this.mb) return; this.mb = Object.assign({ name, jp: 0, value: o.jackpot || 1000000, superLit: false, superUntil: 0, n: balls }, o);
    this.addBalls(balls - this.inPlay - (o.heldCount || 0)); this.saveUntil = this.t + (o.save || 12);
    this.show({ top: name, big: 'MULTIBALL', dur: 3, anim: 'mb' }); this.say(o.call || 'multiball'); this.sfx('mbstart'); this.knock(); this.fx.push({ t: 'music', m: 'mb' });
    this.R.mbStart && this.R.mbStart(this); this.event('mbStart', { name });
  }
  mbShot(id) {
    const mb = this.mb, R = this.R;
    if (mb.superLit && id === R.superShot) { const v = this.add(mb.value * (R.superMult || 4)); mb.superLit = false; mb.superUntil = 0; this.stats.supers++; this.show({ top: 'SUPER JACKPOT', big: fmt(v), dur: 3, anim: 'super' }); this.say('super jackpot'); this.sfx('super'); this.knock(); this.event('super'); R.superHit && R.superHit(this); return true; }
    if (R.jackpotLit(this, id)) { const v = this.add(mb.value); mb.jp++; this.stats.jackpots++; mb.value += R.jackpotStep || 250000; this.show({ top: 'JACKPOT', big: fmt(v), dur: 2, anim: 'jackpot' }); this.say('jackpot'); this.sfx('jackpot'); this.event('jackpot', { n: mb.jp });
      R.jackpotHit && R.jackpotHit(this, id); if (mb.jp % (R.superEvery || 3) === 0) { mb.superLit = true; mb.superUntil = this.t + 20; this.show({ top: 'SUPER JACKPOT', big: 'IS LIT', bottom: 'SHOOT ' + (R.superName || R.superShot), dur: 2.2, anim: 'flash' }); this.say('super jackpot is lit'); } return true; }
    return false;
  }
  endMB() { const mb = this.mb; this.mb = null; this.show({ top: mb.name, big: 'TOTAL', bottom: mb.jp + ' JACKPOTS', dur: 2 }); this.R.mbEnd && this.R.mbEnd(this, mb); this.fx.push({ t: 'music', m: this.running().length ? 'mode' : 'main' }); this.event('mbEnd'); }
  /* ---------- wizard ---------- */
  startWizard() {
    const W = this.R.wizard; this.wizLit = false; this.wiz = { t: this.t, total: 0 };
    this.show({ top: 'WIZARD MODE', big: W.name, bottom: W.desc, dur: 4, anim: 'wizard' }); this.say(W.call || W.name.toLowerCase()); this.sfx('wizard'); this.knock(); this.fx.push({ t: 'music', m: 'wizard' });
    this.addBalls((W.balls || 4) - this.inPlay); this.saveUntil = this.t + 20; this.mult = 2; W.start && W.start(this); this.event('wizard');
  }
  endWizard() { const W = this.R.wizard; this.wiz = null; this.mult = 1; for (const m of this.R.modes) this.modes[m.id] = { state: 'unlit', prog: 0, t: 0, played: 0 }; this.show({ top: W.name, big: 'COMPLETE', dur: 3 }); W.stop && W.stop(this); this.fx.push({ t: 'music', m: 'main' }); }
  /* ---------- awards ---------- */
  lightEB() { this.ebLit++; this.show({ top: 'EXTRA BALL', big: 'IS LIT', dur: 1.8, anim: 'flash' }); this.say('extra ball is lit'); }
  collectEB() { if (!this.ebLit) return false; this.ebLit--; this.awardEB('EXTRA BALL'); return true; }
  awardEB(label) { this.extra++; this.ebTotal++; this.show({ big: label, bottom: 'SHOOT AGAIN', dur: 2.6, anim: 'eb' }); this.say(label === 'REPLAY' ? 'replay' : 'extra ball'); this.knock(); this.event('eb'); }
  /* ---------- lamps ---------- */
  computeLamps() {
    const L = this.lamps, T = this.t, slow = Math.floor(T * 2.5) % 2 === 0, fast = Math.floor(T * 7) % 2 === 0, R = this.R;
    for (const k in L) L[k] = 0;
    const set = (id, st) => { const v = st === 1 ? 1 : st === 2 ? (slow ? 1 : 0.15) : st === 3 ? (fast ? 1 : 0.1) : st || 0; L[id] = Math.max(L[id] || 0, v); };
    (R.lanes || []).forEach((id, i) => set('L_' + id, this.phase === 'plunge' && this.skill && this.skill.live && i === this.skill.lane ? 3 : this.lanes[i] ? 1 : 0));
    set('L_shoot', this.t < this.saveUntil ? (this.saveUntil - this.t < 3 ? 3 : 2) : this.extra ? 1 : 0);
    for (let x = 2; x <= 5; x++) set('L_x' + x, this.bonusX >= x ? 1 : 0);
    R.modes.forEach((m, i) => { const s = this.modes[m.id]; set('L_m' + (i + 1), s.state === 'run' ? 3 : s.state === 'done' ? 1 : (this.nextMode() === m && this.modeLit ? 2 : 0)); });
    set('L_wizard', this.wiz ? 3 : this.wizLit ? 2 : 0); set('L_lock', this.lockLit ? 2 : 0); set('L_mode', this.modeLit ? 2 : 0); set('L_eb', this.ebLit ? 2 : 0); set('L_jackpot', this.mb ? (this.mb.superLit ? 3 : 2) : 0);
    for (const m of this.running()) for (const sh of (m.lit ? m.litShots(this, this.modes[m.id]) : Object.keys(m.shots || {}))) set('A_' + sh.replace(/^drop:.*/, 'bank'), 2);
    if (this.mb) { for (const sh of R.shots) if (R.jackpotLit(this, sh)) set('A_' + sh, 3); if (this.mb.superLit) set('A_' + R.superShot, 3); }
    if (this.wiz) for (const sh of R.shots) set('A_' + sh, 3);
    for (const id of ['L_inL', 'L_inR', 'L_outL', 'L_outR']) if (this.flash[id] > T) set(id, 1);
    R.lamps && R.lamps(this, set, { slow, fast });
    // attract-style chase while plunging
    if (this.phase === 'plunge' && !this.mb) { const k = Math.floor(T * 6) % 5; set('L_x' + (k + 2), 0.6); }
  }
}
