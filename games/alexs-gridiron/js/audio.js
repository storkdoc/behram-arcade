/* Stadium audio: CC0 crowd, cheer, tackle and whistle samples, plus cadence,
   music bed and spoken announcer callouts. */
export const Sound = (() => {
  let ac, master, sfx, on = localStorage.getItem('ag.sound') !== '0';
  const bufs = {};
  let crowdSrc = null, crowdGain = null, musicTimer = null, musicStep = 0;

  function unlock() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      ac = new AC();
      master = ac.createGain(); master.gain.value = on ? 0.9 : 0; master.connect(ac.destination);
      sfx = ac.createGain(); sfx.gain.value = 0.9; sfx.connect(master);
      load('crowd', 'assets/audio/crowd.mp3');
      load('cheer', 'assets/audio/cheer.mp3');
      load('tackle', 'assets/audio/tackle.mp3');
      load('whistle', 'assets/audio/whistle.mp3');
    }
    if (ac.state === 'suspended') ac.resume();
  }
  async function load(name, url) {
    try {
      const r = await fetch(url); const a = await r.arrayBuffer();
      bufs[name] = await ac.decodeAudioData(a);
      if (name === 'crowd') startCrowd();
    } catch (e) { /* synth fallback stays available */ }
  }
  function startCrowd() {
    if (!ac || !bufs.crowd || crowdSrc) return;
    crowdSrc = ac.createBufferSource(); crowdSrc.buffer = bufs.crowd; crowdSrc.loop = true;
    crowdGain = ac.createGain(); crowdGain.gain.value = 0.18;
    crowdSrc.connect(crowdGain); crowdGain.connect(master); crowdSrc.start();
  }
  function sample(name, vol = 1) {
    if (!ac || !on || !bufs[name]) return false;
    const s = ac.createBufferSource(); s.buffer = bufs[name];
    const g = ac.createGain(); g.gain.value = vol; s.connect(g); g.connect(sfx); s.start();
    return true;
  }
  function tone(f, dur, vol, type = 'sine') {
    if (!ac || !on) return;
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(sfx); o.start(t); o.stop(t + dur + 0.02);
  }
  function speak(text) {
    if (!on || !window.speechSynthesis || !text) return;
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.02; u.pitch = 0.85; u.volume = 0.9;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  }
  function play(n) {
    if (!ac || !on) return;
    if (n === 'whistle' && sample('whistle', 0.9)) return;
    if ((n === 'hit' || n === 'tackle' || n === 'bighit') && sample('tackle', n === 'bighit' ? 1 : 0.75)) return;
    if (n === 'td' || n === 'first') { sample('cheer', n === 'td' ? 0.85 : 0.45); }
    switch (n) {
      case 'whistle': tone(2800, 0.35, 0.12); break;
      case 'set': tone(140, 0.16, 0.08, 'sawtooth'); break;
      case 'hut': tone(160, 0.12, 0.1, 'sawtooth'); tone(150, 0.12, 0.08, 'sawtooth'); break;
      case 'hit': tone(90, 0.12, 0.2); break;
      case 'throw': tone(700, 0.08, 0.04, 'triangle'); break;
      case 'catch': tone(220, 0.07, 0.08); break;
      case 'kick': tone(120, 0.1, 0.16); break;
      case 'select': case 'ui': tone(640, 0.05, 0.05, 'triangle'); break;
      case 'td': tone(330, 0.4, 0.06, 'sawtooth'); break;
    }
  }
  function crowd(level) {
    if (crowdGain && ac) crowdGain.gain.setTargetAtTime(on ? 0.08 + level * 0.22 : 0, ac.currentTime, 0.2);
  }
  function music(onBed) {
    if (!ac) return;
    if (!onBed) { clearInterval(musicTimer); musicTimer = null; return; }
    if (musicTimer) return;
    musicTimer = setInterval(() => {
      if (!on) return;
      const notes = [196, 247, 294, 247, 220, 262, 330, 262];
      tone(notes[musicStep % notes.length], 0.18, 0.025, 'triangle');
      musicStep++;
    }, 420);
  }
  function toggle() { on = !on; localStorage.setItem('ag.sound', on ? '1' : '0'); if (master) master.gain.setTargetAtTime(on ? 0.9 : 0, ac.currentTime, 0.02); return on; }
  return { unlock, play, crowd, music, speak, toggle, get on() { return on; } };
})();
