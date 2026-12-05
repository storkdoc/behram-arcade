/* ==========================================================================
   SILVERBALL LEGENDS - audio.js
   Everything is synthesized live with WebAudio (no samples, no recordings):
   solenoid flipper clacks, pop-bumper thunks, slings, drop targets, the
   knocker, a rolling-ball rumble that follows ball speed, ramp whooshes,
   wire-rail clinks, plus an original sequenced soundtrack per table (chip
   arps for the 1981 space table, a spooky organ groove for the haunted
   manor, a jungle-drum adventure score for the dinosaur park) and speech-
   style callouts (speechSynthesis when available, a formant "voice" if not).
   ========================================================================== */
const TH = {
  nova: { bpm: 128, root: 57, prog: [[0, 3, 7], [-4, 0, 3], [-2, 2, 5], [0, 3, 7]], lead: 'square', bass: 'triangle', pad: 'sawtooth', drums: 'chip', chime: [1046.5, 1318.5, 1568], voice: { pitch: 0.55, rate: 1.0 } },
  manor: { bpm: 104, root: 50, prog: [[0, 3, 7], [1, 4, 7], [-2, 1, 5], [-5, -1, 2]], lead: 'sine', bass: 'triangle', pad: 'organ', drums: 'swing', chime: [587, 698, 880], voice: { pitch: 0.35, rate: 0.92 } },
  park: { bpm: 118, root: 48, prog: [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]], lead: 'sawtooth', bass: 'sawtooth', pad: 'brass', drums: 'jungle', chime: [784, 988, 1175], voice: { pitch: 0.8, rate: 1.0 } },
};
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
export class Sound {
  constructor() { this.ctx = null; this.muted = localStorage.getItem('sbl-mute') === '1'; this.th = TH.park; this.track = null; this.step = 0; this.nextT = 0; this.lastSay = 0; this.voices = null; this.musicOn = localStorage.getItem('sbl-music') !== '0'; }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.9;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    this.master.connect(comp); comp.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.gain.value = 0.95; this.sfx.connect(this.master);
    this.mus = c.createGain(); this.mus.gain.value = this.musicOn ? 0.32 : 0; this.mus.connect(this.master);
    // small cabinet reverb
    const len = c.sampleRate * 1.1, ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    this.verb = c.createConvolver(); this.verb.buffer = ir; this.verbIn = c.createGain(); this.verbIn.gain.value = 0.22; this.verbIn.connect(this.verb); this.verb.connect(this.master);
    this.nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const nd = this.nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    // rolling-ball rumble (continuous, speed-controlled)
    const rs = c.createBufferSource(); rs.buffer = this.nb; rs.loop = true; this.rollF = c.createBiquadFilter(); this.rollF.type = 'lowpass'; this.rollF.frequency.value = 300; this.rollF.Q.value = 2.5;
    this.rollG = c.createGain(); this.rollG.gain.value = 0; rs.connect(this.rollF); this.rollF.connect(this.rollG); this.rollG.connect(this.sfx); rs.start();
    // wire-rail ring
    const wo = c.createOscillator(); wo.type = 'triangle'; wo.frequency.value = 1900; this.wireG = c.createGain(); this.wireG.gain.value = 0; const wf = c.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 2200; wf.Q.value = 6;
    const wn = c.createBufferSource(); wn.buffer = this.nb; wn.loop = true; wn.connect(wf); wo.connect(wf); wf.connect(this.wireG); this.wireG.connect(this.sfx); wo.start(); wn.start();
    this.nextT = c.currentTime + 0.1;
  }
  setTable(id) { this.th = TH[id] || TH.park; this.tableId = id; }
  setMute(m) { this.muted = m; localStorage.setItem('sbl-mute', m ? '1' : '0'); if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.02); if (m && window.speechSynthesis) speechSynthesis.cancel(); }
  setMusic(on) { this.musicOn = on; localStorage.setItem('sbl-music', on ? '1' : '0'); if (this.mus) this.mus.gain.setTargetAtTime(on ? 0.32 : 0, this.ctx.currentTime, 0.05); }
  get t() { return this.ctx.currentTime; }
  /* ---------- primitives ---------- */
  osc(type, f, t0, dur, vol, o = {}) {
    const c = this.ctx, g = c.createGain(), dest = o.dest || this.sfx; let src;
    if (type === 'organ' || type === 'brass') { src = c.createOscillator(); const real = new Float32Array(type === 'organ' ? [0, 1, 0.6, 0.1, 0.35, 0, 0.2, 0, 0.12] : [0, 1, 0.8, 0.6, 0.45, 0.35, 0.25, 0.18, 0.12]); src.setPeriodicWave(c.createPeriodicWave(real, new Float32Array(real.length))); }
    else { src = c.createOscillator(); src.type = type; }
    src.frequency.setValueAtTime(f, t0); if (o.to) src.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + (o.slide || dur));
    if (o.vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = o.vib; lg.gain.value = o.vibD || f * 0.03; l.connect(lg); lg.connect(src.frequency); l.start(t0); l.stop(t0 + dur + 0.05); }
    const a = o.a || 0.004; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + a); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = src; if (o.lp) { const f2 = c.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = o.lp; f2.Q.value = o.q || 1; src.connect(f2); node = f2; }
    node.connect(g); g.connect(dest); if (o.verb) g.connect(this.verbIn); if (o.pan != null && c.createStereoPanner) { /* pan handled by dest */ }
    src.start(t0); src.stop(t0 + dur + 0.05); return src;
  }
  noise(t0, dur, vol, o = {}) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.nb; s.playbackRate.value = o.rate || 1;
    const f = c.createBiquadFilter(); f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f || 1000, t0); if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t0 + dur); f.Q.value = o.q || 1;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + (o.a || 0.002)); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(o.dest || this.sfx); if (o.verb) g.connect(this.verbIn); s.start(t0, Math.random() * 1.5); s.stop(t0 + dur + 0.05);
  }
  thud(t0, f, dur, vol, o = {}) { this.osc('sine', f, t0, dur, vol, { to: f * (o.drop || 0.4), slide: dur * 0.8, ...o }); }
  chord(t0, notes, dur, vol, type = 'triangle', o = {}) { for (const n of notes) this.osc(type, mtof(n), t0, dur, vol / notes.length * 1.6, { a: 0.01, verb: true, ...o }); }
  arp(t0, notes, step, dur, vol, type = 'square', o = {}) { notes.forEach((n, i) => this.osc(type, mtof(n), t0 + i * step, dur, vol, { verb: true, lp: 4000, ...o })); }
  /* ---------- sound effects ---------- */
  play(n, o = {}) {
    if (!this.ctx || this.muted) return; const t = this.t + 0.002, th = this.th, R = th.root + 12, v = o.v != null ? Math.min(1, o.v / 2.5) : 0.6;
    switch (n) {
      case 'flip': this.noise(t, 0.035, 0.32, { type: 'highpass', f: 1500 }); this.thud(t, 95, 0.07, 0.55); this.noise(t + 0.004, 0.05, 0.25, { f: 420, q: 3 }); break;
      case 'flipdown': this.noise(t, 0.03, 0.12, { f: 900, q: 2 }); this.thud(t, 70, 0.05, 0.18); break;
      case 'flipperhit': this.thud(t, 180, 0.05, 0.25 * v + 0.05); this.noise(t, 0.02, 0.15 * v, { f: 2600, q: 2 }); break;
      case 'clack': case 'rubber': if (v < 0.08) break; this.noise(t, 0.025, 0.28 * v, { f: n === 'rubber' ? 700 : 3000, q: 1.5 }); this.thud(t, n === 'rubber' ? 210 : 420, 0.04, 0.18 * v); break;
      case 'pop': this.thud(t, 140, 0.13, 0.75); this.noise(t, 0.06, 0.4, { f: 800, q: 1.2 }); if (this.tableId === 'nova') this.osc('sine', th.chime[(o.id || '').slice(-1) % 3 || 0], t + 0.01, 0.35, 0.12, { verb: true }); else this.osc(th.lead === 'sawtooth' ? 'square' : th.lead, mtof(R + 12 + [0, 7, 12][(o.id || '').slice(-1) % 3 || 0]), t + 0.01, 0.09, 0.06); break;
      case 'sling': this.noise(t, 0.05, 0.5, { f: 600, q: 1 }); this.thud(t, 110, 0.09, 0.5); break;
      case 'drop': this.noise(t, 0.03, 0.3, { f: 1800 }); this.thud(t, 260, 0.07, 0.35); break;
      case 'target': this.thud(t, 520, 0.04, 0.3); this.noise(t, 0.025, 0.25, { f: 2200 }); break;
      case 'spin': this.noise(t, 0.012, 0.12, { type: 'highpass', f: 3500 }); this.osc('square', 1700 + Math.random() * 200, t, 0.012, 0.03); break;
      case 'lane': case 'advance': this.osc('sine', th.chime[0], t, 0.35, 0.14, { verb: true }); this.osc('sine', th.chime[2], t + 0.05, 0.4, 0.1, { verb: true }); break;
      case 'inlane': this.osc('sine', th.chime[1], t, 0.2, 0.09, { verb: true }); break;
      case 'outlane': this.osc('sawtooth', 300, t, 0.4, 0.12, { to: 120, lp: 1200 }); break;
      case 'rampenter': this.noise(t, 0.35, 0.18, { f: 400, to: 1800, q: 2 }); break;
      case 'ramp': this.osc('sawtooth', 180, t, 0.45, 0.12, { to: 900, lp: 2200 }); this.arp(t + 0.05, [R, R + 4, R + 7, R + 12].map(x => x + 12), 0.06, 0.18, 0.08, 'square'); break;
      case 'rampfail': this.osc('triangle', 500, t, 0.35, 0.1, { to: 150 }); break;
      case 'railend': this.osc('sine', 2400, t, 0.18, 0.12); this.osc('sine', 3170, t, 0.12, 0.08); this.thud(t + 0.02, 160, 0.08, 0.3); break;
      case 'saucer': case 'chomp': this.thud(t, 70, 0.22, 0.75); this.noise(t, 0.08, 0.3, { f: 300 }); if (n === 'chomp') this.noise(t + 0.08, 0.12, 0.3, { f: 900, q: 3 }); break;
      case 'kick': this.thud(t, 95, 0.12, 0.6); this.noise(t, 0.07, 0.35, { f: 500 }); break;
      case 'plunge': { const s = Math.min(1, (o.v || 1.5) / 2.6); this.noise(t, 0.16, 0.25 + 0.3 * s, { f: 250, to: 1400, q: 2 }); this.thud(t, 130, 0.1, 0.35); break; }
      case 'pull': this.noise(t, 0.08, 0.06, { f: 1200, q: 6 }); break;
      case 'drain': this.osc('sawtooth', 320, t, 0.9, 0.16, { to: 55, lp: 900, verb: true }); this.osc('square', mtof(R - 12), t + 0.25, 0.5, 0.06); break;
      case 'knock': this.thud(t, 62, 0.28, 1.0, { drop: 0.5 }); this.noise(t, 0.12, 0.6, { type: 'lowpass', f: 260 }); this.noise(t, 0.02, 0.4, { type: 'highpass', f: 2000 }); break;
      case 'jackpot': this.arp(t, [R, R + 4, R + 7, R + 12, R + 16, R + 19, R + 24], 0.055, 0.3, 0.1, 'square'); this.chord(t + 0.4, [R + 12, R + 16, R + 19, R + 24], 1.0, 0.3, 'sawtooth', { lp: 3000 }); this.noise(t + 0.4, 1.0, 0.25, { type: 'highpass', f: 5000 }); break;
      case 'super': this.play('jackpot'); this.play('knock'); this.osc('sawtooth', 120, t, 1.4, 0.15, { to: 1200, lp: 3000 }); break;
      case 'mbstart': for (let i = 0; i < 4; i++) this.osc('square', 440, t + i * 0.3, 0.28, 0.1, { to: 880, lp: 2500 }); this.chord(t + 1.2, [R, R + 4, R + 7, R + 12], 1.2, 0.35, 'sawtooth', { lp: 2600 }); break;
      case 'modestart': this.arp(t, [R, R + 3, R + 7, R + 10, R + 12], 0.08, 0.25, 0.09, th.lead === 'sine' ? 'triangle' : th.lead); this.noise(t, 0.6, 0.12, { f: 600, to: 3000 }); break;
      case 'modehit': this.osc('square', mtof(R + 19), t, 0.12, 0.08); this.osc('square', mtof(R + 24), t + 0.06, 0.15, 0.07); break;
      case 'complete': this.chord(t, [R, R + 4, R + 7], 0.3, 0.3, 'square'); this.chord(t + 0.3, [R + 5, R + 9, R + 12], 0.3, 0.3, 'square'); this.chord(t + 0.6, [R + 7, R + 11, R + 14, R + 19], 1.1, 0.35, 'sawtooth', { lp: 3200 }); break;
      case 'complete2': case 'bank': this.arp(t, [R + 12, R + 16, R + 19, R + 24], 0.05, 0.2, 0.08, 'triangle'); break;
      case 'combo': this.arp(t, [R + 7, R + 12, R + 16, R + 19, R + 24], 0.035, 0.12, 0.08, 'square'); break;
      case 'skill': this.arp(t, [R + 12, R + 19, R + 24, R + 31], 0.07, 0.4, 0.1, 'triangle'); this.noise(t, 0.8, 0.12, { type: 'highpass', f: 6000 }); break;
      case 'save': this.osc('square', mtof(R + 12), t, 0.15, 0.08); this.osc('square', mtof(R + 19), t + 0.15, 0.3, 0.08); break;
      case 'warn': this.osc('square', 220, t, 0.18, 0.15, { lp: 1500 }); this.osc('square', 220, t + 0.25, 0.18, 0.15, { lp: 1500 }); break;
      case 'tilt': this.osc('square', 98, t, 1.2, 0.22, { lp: 900 }); this.osc('sawtooth', 103, t, 1.2, 0.15, { lp: 700 }); break;
      case 'nudge': this.thud(t, 55, 0.12, 0.5); this.noise(t, 0.06, 0.2, { type: 'lowpass', f: 300 }); break;
      case 'bonus': for (let i = 0; i < 14; i++) this.osc('square', mtof(R + 12 + (i % 4) * 2), t + 0.3 + i * 0.12, 0.05, 0.06); break;
      case 'lock': this.thud(t, 80, 0.2, 0.6); this.osc('sine', 1500, t + 0.05, 0.25, 0.1); this.chord(t + 0.15, [R, R + 7, R + 12], 0.6, 0.25, th.pad === 'organ' ? 'organ' : 'sawtooth', { lp: 2000 }); break;
      case 'reset': for (let i = 0; i < 3; i++) { this.thud(t + i * 0.04, 200, 0.05, 0.3); this.noise(t + i * 0.04, 0.02, 0.2, { f: 2500 }); } break;
      case 'ghost': this.osc('sine', 600, t, 1.4, 0.14, { to: 300, slide: 1.4, vib: 6, vibD: 25, a: 0.2, verb: true }); this.osc('sine', 900, t + 0.2, 1.1, 0.06, { to: 450, vib: 5, vibD: 30, a: 0.2, verb: true }); break;
      case 'ghosthit': this.noise(t, 0.4, 0.2, { f: 1200, to: 300, q: 4, verb: true }); this.osc('sine', 700, t, 0.3, 0.08, { to: 1100, vib: 9 }); break;
      case 'roar': this.noise(t, 1.3, 0.55, { type: 'lowpass', f: 900, to: 250, q: 3, a: 0.08, verb: true }); this.osc('sawtooth', 95, t, 1.3, 0.3, { to: 48, slide: 1.3, vib: 13, vibD: 9, lp: 700, a: 0.08 }); this.osc('sawtooth', 142, t + 0.05, 1.1, 0.15, { to: 70, vib: 17, vibD: 12, lp: 900, a: 0.1 }); break;
      case 'zap': for (let i = 0; i < 6; i++) this.osc('square', 200 + Math.random() * 1600, t + i * 0.05, 0.05, 0.06); this.noise(t, 0.35, 0.3, { type: 'highpass', f: 2500 }); break;
      case 'kickback': this.play('zap'); this.thud(t, 90, 0.15, 0.8); break;
      case 'warp': this.osc('sine', 200, t, 0.7, 0.15, { to: 2400, slide: 0.6, verb: true }); this.osc('square', 100, t, 0.7, 0.05, { to: 1200, lp: 2000 }); break;
      case 'magnet': this.osc('square', 60, t, 0.5, 0.12, { lp: 300 }); break;
      case 'mystery': for (let i = 0; i < 10; i++) this.osc('triangle', mtof(R + 12 + Math.floor(Math.random() * 12)), t + i * 0.06, 0.08, 0.06); break;
      case 'start': this.arp(t, [R, R + 7, R + 12, R + 16, R + 19, R + 24], 0.09, 0.35, 0.1, th.lead === 'sine' ? 'organ' : th.lead); this.play('knock'); break;
      case 'wizard': this.chord(t, [R - 12, R, R + 7, R + 12, R + 16], 2.4, 0.5, 'sawtooth', { lp: 2600 }); this.osc('sine', 80, t, 2.4, 0.3, { to: 1600, slide: 2.2 }); break;
      case 'match': this.osc('square', mtof(R + 24), t, 0.6, 0.1); break;
      case 'attack': this.noise(t, 0.5, 0.25, { f: 300, to: 4000, q: 3 }); this.osc('square', mtof(R + 12), t, 0.1, 0.08); this.osc('square', mtof(R + 19), t + 0.1, 0.2, 0.08); break;
      case 'hit': for (let i = 0; i < 3; i++) { this.osc('square', 880, t + i * 0.22, 0.1, 0.12, { lp: 2500 }); this.osc('square', 660, t + i * 0.22 + 0.1, 0.1, 0.12, { lp: 2500 }); } break;
      case 'shield': this.osc('sine', 1200, t, 0.6, 0.1, { vib: 18, vibD: 60, verb: true }); this.noise(t, 0.5, 0.1, { type: 'highpass', f: 5000 }); break;
      case 'tick': this.osc('square', 1200, t, 0.03, 0.05); break;
      case 'select': this.osc('square', mtof(R + 19), t, 0.07, 0.07); break;
      case 'over': this.arp(t, [R + 12, R + 7, R + 3, R], 0.2, 0.4, 0.09, 'triangle'); break;
    }
  }
  /* rolling ball + wire rail loops, called every frame */
  roll(speed, onWire, onRamp) {
    if (!this.ctx) return; const t = this.t, s = Math.min(1, speed / 3);
    this.rollG.gain.setTargetAtTime(this.muted ? 0 : (onWire ? 0.05 : 0.22) * s * s + (s > 0.02 ? 0.01 : 0), t, 0.05);
    this.rollF.frequency.setTargetAtTime(onRamp ? 500 + 900 * s : 140 + 420 * s, t, 0.05);
    this.wireG.gain.setTargetAtTime(this.muted || !onWire ? 0 : 0.06 * (0.3 + s), t, 0.04);
  }
  /* ---------- music ---------- */
  music(m) { if (this.track === m) return; this.track = m; this.step = 0; if (this.ctx) this.nextT = this.t + 0.05; if (m === 'drain' && this.ctx) this.play('drain'); if (m === 'over' && this.ctx) this.play('over'); }
  tick() {
    if (!this.ctx || !this.track || this.track === 'drain' || this.track === 'over' || this.track === 'none') return;
    const th = this.th, intense = { main: 0, attract: -1, mode: 1, mb: 2, wizard: 3 }[this.track] ?? 0;
    const bpm = th.bpm + intense * 6, s16 = 60 / bpm / 4;
    if (this.nextT < this.t - 0.5) this.nextT = this.t + 0.05;
    while (this.nextT < this.t + 0.15) { this.note(this.step, this.nextT, intense, s16); this.step++; this.nextT += s16 * (th.drums === 'swing' && this.step % 2 ? 1.25 : th.drums === 'swing' ? 0.75 : 1); }
  }
  note(i, t, k, s16) {
    const th = this.th, bar = Math.floor(i / 16) % th.prog.length, p = i % 16, ch = th.prog[bar].map(x => x + th.root), D = this.mus;
    const rnd = h => { const x = Math.sin((h + bar * 31 + (this.tableId || '').length * 7) * 12.9898) * 43758.5453; return x - Math.floor(x); };
    // drums
    const kick = th.drums === 'jungle' ? [0, 6, 10] : [0, 8]; const sn = [4, 12];
    if (kick.includes(p) || (k >= 2 && p === 14)) { this.osc('sine', 120, t, 0.18, 0.5, { to: 42, slide: 0.12, dest: D }); }
    if (sn.includes(p) && k >= 0) { this.noise(t, 0.12, 0.22, { f: th.drums === 'chip' ? 3000 : 1800, q: 0.7, dest: D }); if (th.drums !== 'chip') this.osc('triangle', 190, t, 0.08, 0.15, { to: 120, dest: D }); }
    if ((p % 2 === 0 || k >= 2) && k >= 0) this.noise(t, 0.03, p % 4 === 2 ? 0.08 : 0.04, { type: 'highpass', f: 7000, dest: D });
    if (th.drums === 'jungle' && [3, 7, 11, 13, 15].includes(p) && k >= 0) this.osc('sine', [200, 160, 240, 130, 180][p % 5], t, 0.14, 0.18, { to: 90, dest: D });
    // bass
    if (p % 4 === 0 || (k >= 1 && p % 2 === 0)) { const n = ch[0] - 12 + (p === 8 || p === 12 && k >= 1 ? 7 : 0); this.osc(th.bass, mtof(n), t, s16 * (k >= 1 ? 1.6 : 3.5), 0.22, { lp: 900, dest: D }); }
    // pad
    if (p === 0) for (const n of ch) this.osc(th.pad, mtof(n), t, s16 * 16, k < 0 ? 0.03 : 0.045, { a: 0.15, lp: th.pad === 'organ' ? 2500 : 1400, dest: D, vib: th.pad === 'organ' ? 5.5 : 0, vibD: 1.5 });
    // lead melody (seeded from the table's chords; denser as intensity rises)
    if (k >= 0) { const on = rnd(p) < (0.35 + k * 0.12) && (p % 2 === 0 || k >= 2); if (on) { const n = ch[Math.floor(rnd(p + 50) * 3)] + 12 + (rnd(p + 90) < 0.25 ? 12 : 0); this.osc(th.lead, mtof(n), t, s16 * (p % 4 === 0 ? 2.5 : 1.4), th.lead === 'square' ? 0.07 : 0.1, { lp: th.lead === 'sawtooth' ? 2400 : 5000, dest: D, vib: th.lead === 'sine' ? 6 : 0, vibD: 6 }); } }
    if (k >= 2 && p % 2 === 1) this.osc('square', mtof(ch[(p >> 1) % 3] + 24), t, s16 * 0.8, 0.035, { dest: D, lp: 5000 });
  }
  /* ---------- callouts ---------- */
  say(text, prio) {
    if (this.muted || !text) return; const now = performance.now(); if (now - this.lastSay < 650 && !prio) return; this.lastSay = now;
    const sy = window.speechSynthesis;
    if (sy && typeof SpeechSynthesisUtterance !== 'undefined') {
      try {
        if (!this.voices || !this.voices.length) this.voices = sy.getVoices();
        sy.cancel(); const u = new SpeechSynthesisUtterance(text); const v = this.voices.find(v => /en[-_](US|GB)/i.test(v.lang) && /male|daniel|fred|alex|google uk english male/i.test(v.name)) || this.voices.find(v => /^en/i.test(v.lang));
        if (v) u.voice = v; u.pitch = this.th.voice.pitch; u.rate = this.th.voice.rate; u.volume = 1; sy.speak(u); return;
      } catch (e) { }
    }
    this.formant(text);
  }
  formant(text) { // fallback robot voice: one formant "syllable" per vowel group
    if (!this.ctx) return; const t = this.t; const syl = (text.match(/[aeiouy]+/gi) || ['a']).slice(0, 8); const F = { a: [800, 1200], e: [500, 1900], i: [320, 2300], o: [500, 900], u: [350, 800], y: [320, 2300] };
    syl.forEach((s, i) => { const f = F[s[0].toLowerCase()] || F.a; const t0 = t + i * 0.13; const c = this.ctx; const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(110 * this.th.voice.pitch * 1.6, t0); o.frequency.linearRampToValueAtTime(95 * this.th.voice.pitch * 1.6, t0 + 0.12);
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
      for (const ff of f) { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = ff; b.Q.value = 8; o.connect(b); b.connect(g); } g.connect(this.sfx); o.start(t0); o.stop(t0 + 0.14); });
  }
}
