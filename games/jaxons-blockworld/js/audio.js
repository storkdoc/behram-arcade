/* ==========================================================================
   JAXON'S BLOCKWORLD — audio.js   all synthesized with Web Audio:
   chiptune day / night / cave themes (pulse lead, triangle bass, arps, soft
   noise drums), crunchy material-aware block sounds, mobs, explosions, jingles.
   ========================================================================== */
export const Audio = (() => {
  let ctx = null, master, musicBus, sfxBus, noiseBuf, pulse25, pulse12, timer = null;
  let muted = localStorage.getItem('jbw.muted') === '1', musicOn = localStorage.getItem('jbw.music') !== '0';
  let mood = 'day', nextT = 0, step = 0, curSong = null, wantSong = 'day';
  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.85;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 3.5; master.connect(comp); comp.connect(ctx.destination);
    musicBus = ctx.createGain(); musicBus.gain.value = musicOn ? 0.3 : 0; musicBus.connect(master);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200; musicBus.disconnect(); musicBus.connect(lp); lp.connect(master);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const mkPulse = duty => { const n = 64, re = new Float32Array(n), im = new Float32Array(n); for (let k = 1; k < n; k++) { re[k] = 0; im[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty); } return ctx.createPeriodicWave(re, im); };
    pulse25 = mkPulse(0.25); pulse12 = mkPulse(0.125);
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    nextT = ctx.currentTime + 0.1; timer = setInterval(sched, 50);
  }
  const N = n => 440 * Math.pow(2, (n - 69) / 12);
  function tone(type, f, t, dur, vol, bus, f2, a = 0.004, rel) {
    if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain();
    if (type === 'p25') o.setPeriodicWave(pulse25); else if (type === 'p12') o.setPeriodicWave(pulse12); else o.type = type;
    o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.setValueAtTime(vol, t + Math.max(a, dur - (rel || dur * 0.4))); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus || sfxBus); o.start(t); o.stop(t + dur + 0.02); return o;
  }
  function noise(t, dur, vol, type, freq, q = 0.8, f2, bus) {
    if (!ctx) return; const s = ctx.createBufferSource(); s.buffer = noiseBuf; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q; if (f2) f.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); g.connect(bus || sfxBus); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.02);
  }

  /* ------------------------------- music ------------------------------- */
  // songs: chords per bar (root midi + quality), tempo, and a composed lead
  const SONGS = {
    day: { bpm: 104, chords: [[60, 'M'], [57, 'm'], [53, 'M'], [55, 'M'], [60, 'M'], [57, 'm'], [62, 'm'], [55, 'M'], [53, 'M'], [55, 'M'], [52, 'm'], [57, 'm'], [53, 'M'], [55, 'M'], [60, 'M'], [60, 'M']],
      lead: '72 . 74 76 . 79 . 76 | 74 . 72 . 69 . 72 . | 72 . 69 . 65 . 69 72 | 74 . . . 71 . 67 . | 72 . 74 76 . 79 . 81 | 79 . 76 . 72 . 76 . | 77 . 76 . 74 . 72 74 | 74 . . . . . 71 . | 72 . 69 . 77 . 76 74 | 74 . 71 . 79 . 74 . | 76 . 79 . 83 . 79 . | 81 . . . 76 . 72 . | 77 . 81 . 77 . 74 . | 79 . 77 . 74 . 71 . | 72 . 76 . 79 . 84 . | 84 . . . . . . .', arp: 'p12', bass: 'triangle', drums: 1 },
    night: { bpm: 84, chords: [[57, 'm'], [53, 'M'], [50, 'm'], [52, 'M'], [57, 'm'], [53, 'M'], [48, 'M'], [52, 'M']],
      lead: '69 . . 72 . . 76 . | 77 . . 76 . . 72 . | 74 . . 72 . . 69 . | 68 . . . 71 . . . | 69 . . 72 . 76 . 81 | 77 . . 76 . 72 . . | 72 . 71 . 67 . 64 . | 68 . . . . . . .', arp: 'p25', bass: 'triangle', drums: 0 },
    cave: { bpm: 76, chords: [[50, 'm'], [46, 'M'], [48, 'M'], [45, 'm']],
      lead: '74 . . . . . 72 . | 70 . . . 69 . . . | 67 . . 69 . . 72 . | 69 . . . . . . .', arp: 'p25', bass: 'sine', drums: 0 },
    title: { bpm: 112, chords: [[60, 'M'], [55, 'M'], [57, 'm'], [53, 'M'], [60, 'M'], [55, 'M'], [53, 'M'], [55, 'M']],
      lead: '76 . 79 . 84 . 79 . | 79 . 74 . 71 . 74 . | 76 . 72 . 69 . 72 . | 77 . 76 . 74 . 72 . | 76 . 79 . 84 . 88 . | 86 . 83 . 79 . 74 . | 77 . 81 . 79 . 77 . | 79 . . . . . . .', arp: 'p12', bass: 'triangle', drums: 1 },
  };
  for (const k in SONGS) { const s = SONGS[k]; s.notes = s.lead.split('|').map(b => b.trim().split(/\s+/)); }
  function sched() {
    if (!ctx || !musicOn) { if (ctx) nextT = Math.max(nextT, ctx.currentTime + 0.05); return; }
    while (nextT < ctx.currentTime + 0.25) { playStep(nextT); const s = SONGS[curSong || wantSong]; nextT += 60 / s.bpm / 2; step++; }
  }
  function playStep(t) {
    if (!curSong || (step % 16 === 0 && curSong !== wantSong)) { if (curSong !== wantSong) step = 0; curSong = wantSong; }
    const s = SONGS[curSong]; const bar = Math.floor(step / 8) % s.chords.length, e = step % 8; const [root, q] = s.chords[bar];
    const tri = q === 'M' ? [0, 4, 7] : [0, 3, 7]; const beat = 60 / s.bpm / 2;
    // lead
    const lb = s.notes[bar % s.notes.length]; const tok = lb[e];
    if (tok && tok !== '.') { let len = 1; while (lb[e + len] === '.' && e + len < 8) len++; tone('p25', N(+tok), t, beat * len * 0.95, 0.11, musicBus, null, 0.006, beat * 0.5); tone('sine', N(+tok) * 2, t, beat * len * 0.6, 0.02, musicBus); }
    // arpeggio
    const arpN = root + 12 + tri[e % 3] + (e >= 6 ? 12 : 0); tone(s.arp, N(arpN), t, beat * 0.5, curSong === 'night' || curSong === 'cave' ? 0.035 : 0.045, musicBus);
    // bass
    if (e % 2 === 0) { const bn = root - 12 + (e === 4 ? 7 : e === 6 && s.drums ? 12 : 0); tone(s.bass, N(bn), t, beat * 1.7, 0.2, musicBus, null, 0.01, beat); }
    // drums
    if (s.drums) {
      if (e === 0 || e === 4 || (e === 5 && bar % 2)) { tone('sine', 120, t, 0.12, 0.25, musicBus, 45); }
      if (e === 2 || e === 6) noise(t, 0.09, 0.08, 'bandpass', 2200, 0.9, null, musicBus);
      noise(t, 0.03, 0.025, 'highpass', 8000, 0.7, null, musicBus);
    } else if (e === 0) noise(t, 0.4, 0.02, 'lowpass', 400, 0.7, null, musicBus);
  }
  function setSong(name) { wantSong = name; }

  /* -------------------------------- sfx -------------------------------- */
  const MAT = { grass: ['highpass', 1800, 0.5], dirt: ['lowpass', 900, 0.8], sand: ['highpass', 3200, 0.4], stone: ['bandpass', 1600, 1.6], wood: ['bandpass', 700, 2.2], glass: ['highpass', 5000, 1], wool: ['lowpass', 600, 0.6], snow: ['highpass', 2500, 0.5] };
  function dig(mat, big = false) {
    if (!ctx) return; const t = ctx.currentTime, m = MAT[mat] || MAT.dirt, v = big ? 0.5 : 0.28;
    noise(t, big ? 0.16 : 0.08, v, m[0], m[1] * (0.85 + Math.random() * 0.3), m[2]);
    noise(t + 0.02, big ? 0.12 : 0.06, v * 0.6, m[0], m[1] * 1.4, m[2]);
    if (mat === 'stone') tone('square', 180 + Math.random() * 40, t, 0.04, big ? 0.1 : 0.05);
    if (mat === 'wood') tone('triangle', 160 + Math.random() * 40, t, 0.07, big ? 0.25 : 0.15, null, 110);
    if (mat === 'glass' && big) for (let i = 0; i < 5; i++) tone('sine', 2200 + Math.random() * 2400, t + i * 0.03, 0.15, 0.06);
    if (big) noise(t + 0.05, 0.2, v * 0.4, 'lowpass', 500, 0.7);
  }
  function place(mat) { if (!ctx) return; const t = ctx.currentTime, m = MAT[mat] || MAT.dirt; noise(t, 0.09, 0.35, m[0], m[1] * 0.8, m[2]); tone('sine', 140, t, 0.08, 0.2, null, 70); }
  function step_(mat) { if (!ctx) return; const t = ctx.currentTime, m = MAT[mat] || MAT.dirt; noise(t, 0.06, 0.1, m[0], m[1] * (0.9 + Math.random() * 0.3), m[2]); }
  function pickup() { if (!ctx) return; const t = ctx.currentTime; tone('sine', 600 + Math.random() * 200, t, 0.08, 0.16, null, 1400); }
  function hurt() { if (!ctx) return; const t = ctx.currentTime; tone('square', 420, t, 0.18, 0.18, null, 160); noise(t, 0.12, 0.2, 'lowpass', 1200); }
  function mobHurt(type) { if (!ctx) return; const t = ctx.currentTime;
    if (type === 'pig') { tone('sawtooth', 300, t, 0.2, 0.12, null, 220); tone('sawtooth', 450, t + 0.05, 0.15, 0.06, null, 320); }
    else if (type === 'sheep') { const o = tone('sawtooth', 380, t, 0.35, 0.1, null, 340); }
    else if (type === 'chicken') { tone('square', 900, t, 0.08, 0.08, null, 1300); tone('square', 1100, t + 0.09, 0.07, 0.06, null, 700); }
    else if (type === 'boom') { tone('triangle', 500, t, 0.15, 0.15, null, 260); }
    else { tone('sawtooth', 140, t, 0.3, 0.16, null, 90); noise(t, 0.2, 0.12, 'bandpass', 500, 2); }
  }
  function groan(vol = 0.1) { if (!ctx) return; const t = ctx.currentTime, f = 85 + Math.random() * 25; const o = ctx.createOscillator(), g = ctx.createGain(), bp = ctx.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 0.8, t + 0.9); bp.type = 'bandpass'; bp.frequency.setValueAtTime(500, t); bp.frequency.linearRampToValueAtTime(900, t + 0.4); bp.frequency.linearRampToValueAtTime(400, t + 0.9); bp.Q.value = 4; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95); o.connect(bp); bp.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + 1); }
  function animal(type, vol = 0.08) { if (!ctx) return; const t = ctx.currentTime;
    if (type === 'pig') { tone('sawtooth', 220, t, 0.15, vol, null, 180); tone('sawtooth', 240, t + 0.18, 0.15, vol, null, 170); }
    else if (type === 'sheep') { const o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = 330; l.frequency.value = 18; lg.gain.value = 25; l.connect(lg); lg.connect(o.frequency); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400; o.connect(f); f.connect(g); g.connect(sfxBus); o.start(t); l.start(t); o.stop(t + 0.65); l.stop(t + 0.65); }
    else if (type === 'chicken') { for (let i = 0; i < 3; i++) tone('square', 1000 + i * 120, t + i * 0.09, 0.05, vol * 0.7, null, 1500); }
  }
  function hiss() { if (!ctx) return; const t = ctx.currentTime; noise(t, 1.4, 0.22, 'highpass', 2500, 0.6, 7000); }
  function boom(dist = 0) { if (!ctx) return; const t = ctx.currentTime, v = Math.max(0.15, 1 - dist / 30); noise(t, 1.4, 0.9 * v, 'lowpass', 1600, 0.7, 120); tone('sine', 90, t, 0.8, 0.6 * v, null, 30); noise(t, 0.25, 0.5 * v, 'highpass', 900); }
  function eat() { if (!ctx) return; const t = ctx.currentTime; for (let i = 0; i < 4; i++) noise(t + i * 0.12, 0.07, 0.25, 'bandpass', 1300 + Math.random() * 600, 1.5); tone('sine', 500, t + 0.5, 0.12, 0.12, null, 900); }
  function craft() { if (!ctx) return; const t = ctx.currentTime; noise(t, 0.08, 0.2, 'bandpass', 800, 2); tone('p25', N(84), t + 0.05, 0.1, 0.1); tone('p25', N(91), t + 0.13, 0.18, 0.1); }
  function quest() { if (!ctx) return; const t = ctx.currentTime; [72, 76, 79, 84].forEach((n, i) => { tone('p25', N(n), t + i * 0.09, 0.16, 0.12); tone('triangle', N(n - 12), t + i * 0.09, 0.16, 0.12); }); }
  function diamond() { if (!ctx) return; const t = ctx.currentTime; [84, 88, 91, 96, 100].forEach((n, i) => tone('sine', N(n), t + i * 0.06, 0.4, 0.1)); }
  function swing() { if (!ctx) return; const t = ctx.currentTime; noise(t, 0.12, 0.12, 'bandpass', 1200, 1, 3000); }
  function hit() { if (!ctx) return; const t = ctx.currentTime; noise(t, 0.08, 0.35, 'lowpass', 1500); tone('square', 200, t, 0.06, 0.12, null, 90); }
  function splash() { if (!ctx) return; const t = ctx.currentTime; noise(t, 0.5, 0.3, 'bandpass', 900, 0.7, 300); }
  function ping(near) { if (!ctx) return; const t = ctx.currentTime; tone('sine', 1760, t, 0.25, 0.03 + near * 0.06); tone('sine', 2637, t + 0.02, 0.2, 0.02 + near * 0.03); }
  function fanfare() { if (!ctx) return; const t = ctx.currentTime; const seq = [[72, 0], [76, 0.12], [79, 0.24], [84, 0.36], [79, 0.6], [84, 0.72], [88, 0.84], [91, 1.0]]; seq.forEach(([n, d]) => { tone('p25', N(n), t + d, 0.3, 0.14); tone('triangle', N(n - 24), t + d, 0.3, 0.16); }); [[60, 64, 67, 72]].forEach(ch => ch.forEach(n => tone('p12', N(n + 12), t + 1.2, 1.6, 0.06))); }
  function beacon() { if (!ctx) return; const t = ctx.currentTime; [60, 67, 72, 76, 79, 84].forEach((n, i) => { tone('sine', N(n), t + i * 0.15, 2.5, 0.07); tone('triangle', N(n + 12), t + i * 0.15 + 0.05, 2, 0.03); }); noise(t, 2.5, 0.08, 'highpass', 4000, 0.5, 9000); }
  function death() { if (!ctx) return; const t = ctx.currentTime; [67, 63, 60, 55].forEach((n, i) => tone('p25', N(n), t + i * 0.22, 0.3, 0.13)); }
  function sleep() { if (!ctx) return; const t = ctx.currentTime; [79, 76, 72, 67, 72].forEach((n, i) => tone('sine', N(n), t + i * 0.3, 0.6, 0.08)); }
  function click() { if (!ctx) return; tone('square', 900, ctx.currentTime, 0.03, 0.05); }
  function setMuted(m) { muted = m; localStorage.setItem('jbw.muted', m ? '1' : '0'); if (master) master.gain.value = m ? 0 : 0.85; }
  function setMusic(m) { musicOn = m; localStorage.setItem('jbw.music', m ? '1' : '0'); if (musicBus) musicBus.gain.value = m ? 0.3 : 0; }
  return { init, setSong, dig, place, step: step_, pickup, hurt, mobHurt, groan, animal, hiss, boom, eat, craft, quest, diamond, swing, hit, splash, ping, fanfare, beacon, death, sleep, click, setMuted, setMusic, get muted() { return muted; }, get music() { return musicOn; }, get ctx() { return ctx; } };
})();
