/* POTOMAC QUEST: audio.js  six original radio stations generated live with Web Audio (no recordings,
   no lyrics), EV motor whine, road and wind noise, tyre squeal, horn, indicator, GPS chimes,
   camera shutter, river roar, birds, rain. */
import { rng } from './util.js';
export const STATIONS = [
  { id: 'river', name: 'RIVER 88.5', genre: 'Synthwave Drive', bpm: 100, color: '#ff4fa3' },
  { id: 'canal', name: 'CANAL 92.3', genre: 'Lo-fi Beats', bpm: 80, color: '#7fd1ff' },
  { id: 'capital', name: 'CAPITAL 101.1', genre: 'Brass & Funk', bpm: 108, color: '#ffc24a' },
  { id: 'falls', name: 'FALLS 97.7', genre: 'Acoustic Chill', bpm: 72, color: '#8fe28a' },
  { id: 'beltway', name: 'BELTWAY 104.5', genre: 'Electro Drive', bpm: 124, color: '#b18cff' },
  { id: 'classic', name: 'MONUMENT 89.9', genre: 'Classical Piano', bpm: 92, color: '#f4efe4' },
];
const ARTISTS = ['The Palisades', 'Cabin John Collective', 'Olmsted Island', 'Glen Echo Ballroom Band', 'Carderock Climbers', 'Tidal Basin Trio', 'Chain Bridge Static', 'Foggy Bottom Orchestra', 'Seneca Breaks', 'Persimmon Tree', 'Rock Creek Runners', 'Lock 14', 'Little Falls', 'Georgetown Steps'];
const TITLES = ['Sunrise on River Road', 'Falls Road Nights', 'Towpath', 'Marble & Moonlight', 'Canal Lanterns', 'Beltway Hearts', 'Overlook', 'Union Arch', 'Cherry Blossom Drive', 'Mile Marker 14', 'Tidewater', 'Monument Glow', 'Falcon Wings', 'Potomac Haze', 'Leaves on MacArthur', 'Night Shift on M Street', 'Kennedy Center Steps', 'Sycamore Island', 'Great Falls Echo', 'Capital Lights'];
export const Audio = (() => {
  let ctx = null, master, music, sfx, amb, rev, noiseBuf, muted = localStorage.getItem('pq.muted') === '1';
  let station = +(localStorage.getItem('pq.station') ?? 0), radioOn = true, song = null, nextT = 0, step = 0, timer = null;
  let motor = null, road = null, wind = null, squeal = null, river = null, rain = null, birdsT = 0;
  const vol = { music: +(localStorage.getItem('pq.vmusic') ?? 0.55) };
  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9; const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 3; master.connect(comp); comp.connect(ctx.destination);
    music = ctx.createGain(); music.gain.value = vol.music * 0.5; const mlp = ctx.createBiquadFilter(); mlp.type = 'lowpass'; mlp.frequency.value = 16000; music.connect(mlp); mlp.connect(master); music.lp = mlp;
    sfx = ctx.createGain(); sfx.gain.value = 0.9; sfx.connect(master); amb = ctx.createGain(); amb.gain.value = 0.5; amb.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // reverb
    const ir = ctx.createBuffer(2, ctx.sampleRate * 2.2, ctx.sampleRate); for (let c = 0; c < 2; c++) { const a = ir.getChannelData(c); for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / a.length, 2.6); }
    rev = ctx.createConvolver(); rev.buffer = ir; const rg = ctx.createGain(); rg.gain.value = 0.28; rev.connect(rg); rg.connect(music);
    const loop = (type, f, q, g0) => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ctx.createGain(); g.gain.value = g0; s.connect(fl); fl.connect(g); s.start(); return { s, f: fl, g }; };
    road = loop('lowpass', 300, 0.7, 0); road.g.connect(sfx); wind = loop('bandpass', 900, 0.4, 0); wind.g.connect(sfx); squeal = loop('bandpass', 2400, 8, 0); squeal.g.connect(sfx); river = loop('lowpass', 900, 0.5, 0); river.g.connect(amb); rain = loop('highpass', 2500, 0.4, 0); rain.g.connect(amb);
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), mg = ctx.createGain(); o1.type = 'sine'; o2.type = 'triangle'; mg.gain.value = 0; o1.connect(mg); o2.connect(mg); const mf = ctx.createBiquadFilter(); mf.type = 'lowpass'; mf.frequency.value = 1800; mg.connect(mf); mf.connect(sfx); o1.start(); o2.start(); motor = { o1, o2, g: mg };
    timer = setInterval(sched, 25); newSong();
  }
  const T = () => ctx.currentTime;
  const N = n => 440 * Math.pow(2, (n - 69) / 12);
  function env(g, t, a, p, d) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(p, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  function tone(type, f, t, d, v, opt = {}) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (opt.glide) o.frequency.exponentialRampToValueAtTime(opt.glide, t + d); if (opt.det) o.detune.value = opt.det; let n = o; if (opt.lp) { const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(opt.lp, t); if (opt.lpEnd) fl.frequency.exponentialRampToValueAtTime(opt.lpEnd, t + d); fl.Q.value = opt.q || 1; o.connect(fl); n = fl; } n.connect(g); env(g, t, opt.a || 0.005, v, d); g.connect(opt.bus || music); if (opt.rev) { const s = ctx.createGain(); s.gain.value = opt.rev; g.connect(s); s.connect(rev); } o.start(t); o.stop(t + d + (opt.a || 0) + 0.1); }
  function nz(t, d, v, type, f, bus, q = 0.8) { const s = ctx.createBufferSource(); s.buffer = noiseBuf; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ctx.createGain(); env(g, t, 0.002, v, d); s.connect(fl); fl.connect(g); g.connect(bus || music); s.start(t, Math.random()); s.stop(t + d + 0.05); }
  const kick = (t, v = 0.9) => tone('sine', 140, t, 0.22, v, { glide: 42 }); const snare = (t, v = 0.35) => { nz(t, 0.16, v, 'bandpass', 1900); tone('triangle', 200, t, 0.08, v * 0.4, { glide: 140 }); }; const hat = (t, v = 0.08) => nz(t, 0.035, v, 'highpass', 8000); const clap = (t, v = 0.3) => { for (let k = 0; k < 3; k++) nz(t + k * 0.012, 0.09, v, 'bandpass', 1400, music, 1.2); };
  const SCALES = { minor: [0, 2, 3, 5, 7, 8, 10], major: [0, 2, 4, 5, 7, 9, 11], dorian: [0, 2, 3, 5, 7, 9, 10], mixo: [0, 2, 4, 5, 7, 9, 10] };
  const PROGS = { minor: [[0, 5, 2, 6], [0, 3, 5, 4], [0, 6, 5, 4], [5, 6, 0, 0]], major: [[0, 4, 5, 3], [0, 5, 3, 4], [3, 4, 0, 5], [0, 3, 4, 4]], dorian: [[0, 3, 0, 3], [0, 6, 3, 4]], mixo: [[0, 6, 3, 0], [0, 3, 6, 4]] };
  function newSong() { const st = STATIONS[station]; const r = rng((Date.now() / 1000 | 0) + station * 977); const mode = { river: 'minor', canal: 'dorian', capital: 'mixo', falls: 'major', beltway: 'minor', classic: Math.random() < 0.5 ? 'major' : 'minor' }[st.id];
    const root = 45 + Math.floor(r() * 7); const prog = PROGS[mode][Math.floor(r() * PROGS[mode].length)];
    const motif = Array.from({ length: 16 }, (_, i) => (r() < (i % 4 === 0 ? 0.9 : 0.45) ? Math.floor(r() * 7) + (r() < 0.3 ? 7 : 0) : null)); const motif2 = motif.map(v => v === null ? (r() < 0.25 ? Math.floor(r() * 7) : null) : v + (r() < 0.3 ? 1 : 0));
    song = { st, r, mode, sc: SCALES[mode], root, prog, motif, motif2, bpm: st.bpm * (0.94 + r() * 0.12), bar: 0, title: TITLES[Math.floor(r() * TITLES.length)], artist: ARTISTS[Math.floor(r() * ARTISTS.length)], len: 64 + Math.floor(r() * 3) * 16, start: ctx ? T() : 0 };
    step = 0; if (ctx) nextT = T() + 0.1; if (Audio.onSong) Audio.onSong(song); }
  const deg = (s, d, oct = 0) => { const n = s.sc.length; const o = Math.floor(d / n); return s.root + s.sc[((d % n) + n) % n] + 12 * (o + oct); };
  const chord = (s, d) => [deg(s, d, 1), deg(s, d + 2, 1), deg(s, d + 4, 1)];
  function sched() {
    if (!ctx || !song) return; const s = song;
    while (nextT < T() + 0.15) {
      const t = nextT, sp = 60 / s.bpm / 4, st = step % 16, bar = Math.floor(step / 16), cd = s.prog[bar % 4], sec = Math.floor(bar / 8) % 4; const full = sec !== 0; const swing = s.st.id === 'canal' && st % 2 ? sp * 0.28 : 0; const tt = t + swing;
      if (radioOn) switch (s.st.id) {
        case 'river': if (st % 4 === 0) kick(tt); if (st === 4 || st === 12) { snare(tt, 0.32); nz(tt, 0.5, 0.06, 'bandpass', 1900, rev); } hat(tt, st % 2 ? 0.05 : 0.08);
          tone('sawtooth', N(deg(s, cd, -1)), tt, sp * 0.9, 0.13, { lp: 900 }); if (st % 4 === 0) for (const n of chord(s, cd)) tone('sawtooth', N(n), tt, sp * 3.8, 0.025, { lp: 2200, det: (Math.random() - 0.5) * 14, a: 0.05, rev: 0.6 });
          { const ar = chord(s, cd); tone('square', N(ar[st % 3] + 12), tt, sp * 0.6, 0.02, { lp: 3000, rev: 0.3 }); } if (full) { const m = (bar % 2 ? s.motif2 : s.motif)[st]; if (m !== null) tone('sawtooth', N(deg(s, m, 2)), tt, sp * 1.8, 0.04, { lp: 3500, rev: 0.5, det: 6 }); } break;
        case 'canal': if (st === 0 || st === 10) kick(tt, 0.6); if (st === 4 || st === 12) snare(tt, 0.18); if (st % 2 === 0) hat(tt, 0.035); if (st === 0 && Math.random() < 0.5) nz(tt, 1.6, 0.012, 'bandpass', 3000);
          if (st % 8 === 0) for (const n of chord(s, cd).concat([deg(s, cd + 6, 1)])) { tone('sine', N(n), tt, sp * 7, 0.035, { a: 0.02, rev: 0.6 }); tone('triangle', N(n + 12), tt, sp * 3, 0.008); }
          if (st % 4 === 0) tone('sine', N(deg(s, cd, -1)), tt, sp * 3, 0.16, { a: 0.01 }); if (full) { const m = s.motif[st]; if (m !== null && st % 2 === 0) tone('triangle', N(deg(s, m, 1)), tt, sp * 2, 0.03, { rev: 0.7 }); } break;
        case 'capital': if (st === 0 || st === 7 || st === 10) kick(tt, 0.8); if (st === 4 || st === 12) { snare(tt, 0.36); clap(tt, 0.12); } hat(tt, st % 2 ? 0.04 : 0.07);
          { const pat = [0, null, 0, 7, null, 0, 12, null, 0, null, 3, null, 5, 7, null, 10]; const p = pat[st]; if (p !== null) tone('square', N(deg(s, cd, -1) + p), tt, sp * 0.7, 0.07, { lp: 1600, lpEnd: 300, q: 6 }); }
          if (st === 2 || st === 6 || st === 14) for (const n of chord(s, cd)) tone('sawtooth', N(n + 12), tt, sp * 0.8, 0.03, { lp: 2600, lpEnd: 900 });
          if (full) { const m = s.motif[st]; if (m !== null) { tone('sawtooth', N(deg(s, m, 2)), tt, sp * 1.2, 0.03, { lp: 2400, a: 0.02, rev: 0.3 }); tone('sawtooth', N(deg(s, m + 2, 2)), tt, sp * 1.2, 0.02, { lp: 2400, a: 0.02 }); } } break;
        case 'falls': if (st === 0) kick(tt, 0.35); if (st === 8) nz(tt, 0.2, 0.05, 'bandpass', 2500);
          { const ar = chord(s, cd); const pat = [0, 1, 2, 1, 0, 2, 1, 2]; if (st % 2 === 0) tone('triangle', N(ar[pat[(st / 2) % 8]] + (st > 8 ? 12 : 0)), tt, sp * 4, 0.05, { lp: 2500, lpEnd: 700, rev: 0.5 }); }
          if (st === 0) tone('sine', N(deg(s, cd, -1)), tt, sp * 14, 0.12, { a: 0.05 }); if (st === 0) for (const n of chord(s, cd)) tone('sine', N(n), tt, sp * 16, 0.02, { a: 0.6, rev: 0.8 });
          if (full) { const m = s.motif2[st]; if (m !== null && st % 2 === 0) tone('sine', N(deg(s, m, 2)), tt, sp * 3, 0.035, { rev: 0.8, a: 0.01 }); } break;
        case 'beltway': if (st % 4 === 0) kick(tt, 0.95); if (st === 4 || st === 12) clap(tt, 0.25); if (st % 4 === 2) hat(tt, 0.1); else if (st % 2) hat(tt, 0.04);
          { const pump = st % 4 === 0 ? 0 : 1; if (st % 2 === 1 || pump) tone('sawtooth', N(deg(s, cd, -1)), tt, sp * 0.8, 0.12, { lp: 700 }); }
          if (st % 4 === 2) for (const n of chord(s, cd)) for (const d of [-12, 12]) tone('sawtooth', N(n + 12), tt, sp * 1.6, 0.012, { lp: 4000, det: d, rev: 0.4 });
          if (full) { const m = (bar % 2 ? s.motif2 : s.motif)[st]; if (m !== null) for (const d of [-9, 0, 9]) tone('sawtooth', N(deg(s, m, 2)), tt, sp * 1.4, 0.014, { lp: 5000, det: d, rev: 0.5 }); } break;
        case 'classic': { const ar = chord(s, cd); const alb = [0, 2, 1, 2]; tone('triangle', N(ar[alb[st % 4]] - 12), tt, sp * 2.5, 0.05, { lp: 2400, lpEnd: 600, rev: 0.6 }); tone('sine', N(ar[alb[st % 4]] - 12), tt, sp * 2.5, 0.03);
          if (st === 0) tone('triangle', N(deg(s, cd, -1)), tt, sp * 14, 0.07, { lp: 1200, rev: 0.6 });
          const m = (bar % 2 ? s.motif2 : s.motif)[st]; if (m !== null && (full || st % 4 === 0)) { tone('triangle', N(deg(s, m, 1) + 12), tt, sp * 3, 0.06, { lp: 4200, lpEnd: 1200, rev: 0.7 }); tone('sine', N(deg(s, m, 1) + 24), tt, sp * 2, 0.012); } } break;
      }
      nextT += sp; step++; if (step >= s.len * 16 / 16 * 16 / 16 * 16 && step % 16 === 0 && step / 16 >= s.len) newSong();
    }
  }
  const A = {
    init, STATIONS, get station() { return station; }, get song() { return song; }, get radioOn() { return radioOn; }, onSong: null,
    setStation(i) { station = (i + STATIONS.length) % STATIONS.length; localStorage.setItem('pq.station', station); if (ctx) { nz(T(), 0.25, 0.15, 'bandpass', 1800, sfx, 0.4); newSong(); } },
    next() { A.setStation(station + 1); radioOn = true; }, prev() { A.setStation(station - 1); radioOn = true; }, toggle() { radioOn = !radioOn; return radioOn; },
    setRadio(on) { radioOn = on; }, muffle(on) { if (music) music.lp.frequency.setTargetAtTime(on ? 900 : 16000, T(), 0.2); },
    mute(m) { muted = m; localStorage.setItem('pq.muted', m ? '1' : '0'); if (master) master.gain.value = m ? 0 : 0.9; }, get muted() { return muted; },
    setMusicVol(v) { vol.music = v; localStorage.setItem('pq.vmusic', v); if (music) music.gain.value = v * 0.5; },
    drive(st) { if (!ctx) return; const t = T(), v = Math.abs(st.speed || 0); motor.o1.frequency.setTargetAtTime(60 + v * 22, t, 0.05); motor.o2.frequency.setTargetAtTime(120 + v * 44, t, 0.05); motor.g.gain.setTargetAtTime(st.on ? Math.min(0.05, 0.006 + (st.load || 0) * 0.035 + v * 0.0006) : 0, t, 0.1);
      road.g.gain.setTargetAtTime(st.on ? Math.min(0.35, v * 0.009) * (st.wet ? 1.6 : 1) : 0, t, 0.1); road.f.frequency.setTargetAtTime(200 + v * 12, t, 0.1); wind.g.gain.setTargetAtTime(Math.min(0.25, v * v * 0.00012), t, 0.1); squeal.g.gain.setTargetAtTime(st.on && st.slip > 3.5 && v > 5 ? Math.min(0.12, (st.slip - 3.5) * 0.03) : 0, t, 0.05); },
    ambient(a) { if (!ctx) return; const t = T(); river.g.gain.setTargetAtTime(a.river || 0, t, 0.3); rain.g.gain.setTargetAtTime(a.rain ? 0.12 : 0, t, 0.5); birdsT -= a.dt || 0; if (a.day && !a.inCar && birdsT < 0 && a.green) { birdsT = 1.5 + Math.random() * 4; const f = 2600 + Math.random() * 1800; for (let k = 0; k < 3; k++) tone('sine', f + k * 120, t + k * 0.09, 0.07, 0.025, { glide: f * 1.3, bus: amb }); } },
    horn() { if (!ctx) return; const t = T(); tone('square', 349, t, 0.5, 0.07, { lp: 1800, bus: sfx, a: 0.01 }); tone('square', 440, t, 0.5, 0.06, { lp: 1800, bus: sfx, a: 0.01 }); },
    chime(kind = 'nav') { if (!ctx) return; const t = T(); if (kind === 'nav') { tone('sine', 1318, t, 0.35, 0.12, { bus: sfx }); tone('sine', 1760, t + 0.12, 0.45, 0.1, { bus: sfx }); } else if (kind === 'ok') { [784, 988, 1175, 1568].forEach((f, i) => tone('triangle', f, t + i * 0.09, 0.35, 0.12, { bus: sfx, rev: 0.3 })); } else if (kind === 'fail') { tone('sawtooth', 300, t, 0.4, 0.08, { glide: 150, lp: 1200, bus: sfx }); } else if (kind === 'door') { nz(t, 0.6, 0.06, 'bandpass', 600, sfx); tone('sine', 220, t, 0.6, 0.03, { glide: 330, bus: sfx }); } else if (kind === 'click') tone('square', 2200, t, 0.02, 0.05, { bus: sfx }); },
    shutter() { if (!ctx) return; const t = T(); nz(t, 0.05, 0.4, 'highpass', 3000, sfx); nz(t + 0.09, 0.06, 0.3, 'highpass', 2500, sfx); },
    bump(v) { if (!ctx) return; const t = T(); nz(t, 0.25, Math.min(0.6, v * 0.08), 'lowpass', 400, sfx); tone('sine', 90, t, 0.25, Math.min(0.5, v * 0.06), { glide: 40, bus: sfx }); },
    splash() { if (!ctx) return; nz(T(), 0.8, 0.3, 'lowpass', 1400, sfx); },
    step() { if (!ctx) return; nz(T(), 0.05, 0.05, 'lowpass', 900, sfx); },
    tick() { if (!ctx) return; tone('square', 1500, T(), 0.015, 0.03, { bus: sfx }); },
    fanfare() { if (!ctx) return; const t = T(); [523, 659, 784, 1047, 784, 1047].forEach((f, i) => { tone('sawtooth', f, t + i * 0.12, 0.3, 0.05, { lp: 3000, bus: sfx, rev: 0.4 }); tone('triangle', f / 2, t + i * 0.12, 0.3, 0.05, { bus: sfx }); }); },
  };
  return A;
})();
