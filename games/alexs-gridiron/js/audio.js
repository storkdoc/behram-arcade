/* Original synthesized stadium audio: crowd, rain, cadence, hits, whistle, PA sting. */
export const Sound = (() => {
  let ac, master, sfx, crowdG, noiseBuf, on = localStorage.getItem('ag.sound') !== '0';
  let crowdLevel = 0.2, crowdTarget = 0.2;
  function unlock() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      ac = new AC();
      master = ac.createGain(); master.gain.value = on ? 0.9 : 0; master.connect(ac.destination);
      const comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3.5; comp.connect(master);
      sfx = ac.createGain(); sfx.gain.value = 0.85; sfx.connect(comp);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = noiseBuf.getChannelData(0); let b = 0;
      for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; d[i] = w * 0.55 + b * 2; }
      crowdG = ac.createGain(); crowdG.gain.value = 0; crowdG.connect(comp);
      for (const [f, q, v] of [[380, 0.7, 0.8], [980, 0.9, 0.45], [2400, 1.1, 0.16]]) {
        const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
        const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
        const g = ac.createGain(); g.gain.value = v; s.connect(bp); bp.connect(g); g.connect(crowdG); s.start(0, Math.random());
      }
    }
    if (ac.state === 'suspended') ac.resume();
  }
  const now = () => ac.currentTime;
  function env(g, t, a, peak, hold, rel) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak, t + a + hold); g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + rel); }
  function osc(type, f, t, dur, vol, opt = {}) {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t);
    if (opt.to) o.frequency.exponentialRampToValueAtTime(opt.to, t + dur);
    env(g, t, opt.a || 0.005, vol, opt.hold || 0, dur); o.connect(g); g.connect(sfx); o.start(t); o.stop(t + dur + (opt.hold || 0) + 0.08);
  }
  function noise(t, dur, vol, f, type, q) {
    const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const fl = ac.createBiquadFilter(); fl.type = type || 'lowpass'; fl.frequency.value = f; fl.Q.value = q || 0.7;
    const g = ac.createGain(); env(g, t, 0.004, vol, 0, dur); s.connect(fl); fl.connect(g); g.connect(sfx); s.start(t, Math.random()); s.stop(t + dur + 0.1);
  }
  function voice(word) {
    if (!ac || !on) return; const t = now();
    const f0 = word === 'SET' ? 118 : 130, dur = word === 'SET' ? 0.2 : 0.15;
    noise(t, 0.04, 0.2, 1800, 'bandpass', 1.4);
    osc('sawtooth', f0, t + 0.02, dur, 0.12, { to: f0 * 0.9 });
    osc('sine', f0 * 2.1, t + 0.02, dur, 0.05);
  }
  function play(n) {
    if (!ac || !on) return; const t = now();
    switch (n) {
      case 'whistle': osc('sine', 2850, t, 0.38, 0.12, { hold: 0.1 }); osc('sine', 3120, t, 0.38, 0.05, { hold: 0.1 }); break;
      case 'set': voice('SET'); break;
      case 'hut': voice('HUT'); break;
      case 'hit': noise(t, 0.12, 0.5, 1200, 'lowpass'); osc('sine', 90, t, 0.16, 0.4, { to: 40 }); break;
      case 'bighit': noise(t, 0.2, 0.75, 1600, 'lowpass'); osc('sine', 70, t, 0.28, 0.7, { to: 28 }); cheer(0.6); break;
      case 'throw': noise(t, 0.14, 0.1, 1400, 'bandpass', 1.5); break;
      case 'catch': osc('sine', 210, t, 0.07, 0.28, { to: 110 }); noise(t, 0.04, 0.2, 1100, 'lowpass'); break;
      case 'kick': osc('sine', 130, t, 0.12, 0.6, { to: 48 }); noise(t, 0.05, 0.35, 2200, 'lowpass'); break;
      case 'td': cheer(1); horn(); break;
      case 'first': cheer(0.35); break;
      case 'select': osc('triangle', 760, t, 0.06, 0.1); break;
      case 'ui': osc('triangle', 520, t, 0.04, 0.07); break;
    }
  }
  function cheer(level) {
    if (!ac) return; const t = now();
    noise(t, 1.4 * level + 0.4, 0.35 * level, 1200, 'bandpass', 0.6);
    crowdTarget = Math.max(crowdTarget, 0.35 + level * 0.45);
  }
  function horn() { const t = now(); for (const f of [233, 294, 349]) osc('sawtooth', f, t, 0.9, 0.06, { hold: 0.35 }); }
  function crowd(level, dt) {
    if (!ac) return;
    crowdTarget = Math.max(level, crowdTarget - dt * 0.12);
    crowdLevel += (crowdTarget - crowdLevel) * Math.min(1, dt * 1.6);
    crowdG.gain.setTargetAtTime(on ? 0.04 + crowdLevel * 0.28 : 0, now(), 0.08);
  }
  function toggle() { on = !on; localStorage.setItem('ag.sound', on ? '1' : '0'); if (master) master.gain.setTargetAtTime(on ? 0.9 : 0, ac.currentTime, 0.02); return on; }
  return { unlock, play, crowd, cheer, toggle, get on() { return on; } };
})();
