/* PLANETARY COMMUNIQUÉ — Overlord Grawth of SavagePlanets mocks Earth's current events.
   Communiqués come from communiques.json. See COMMUNIQUE_FORMAT.md. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const STORE = 'planetaryCommunique.v1';
  const params = new URLSearchParams(location.search);

  const S = {
    manifest: null, episodes: [], featured: null, ep: null,
    mode: 'play', idx: 0, phase: 'launch', // launch | scene | choice | reaction | verdict
    meters: { contempt: 40, humiliation: 20, readiness: 30 },
    picks: [], paused: false, captions: true, muted: false, volume: 1,
    front: 'A', cues: [], cueText: '', reactionPick: null, started: false,
    durations: {}, choiceCount: 0
  };

  const els = {
    launch: $('launch'), player: $('player'), stage: $('stage'),
    vA: $('videoA'), vB: $('videoB'), audio: $('narration'),
    captions: $('captionText'), chapterCard: $('chapterCard'),
    choiceLayer: $('choiceLayer'), verdict: $('verdict'), archive: $('archive'), scrim: $('scrim')
  };

  /* ---------------- storage ---------------- */
  function loadStore() { try { return JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch (e) { return {}; } }
  function saveStore(o) { try { localStorage.setItem(STORE, JSON.stringify(o)); } catch (e) {} }
  const GRADE_RANK = { S: 4, A: 3, B: 2, C: 1 };
  function recordResult(epId, result) {
    const st = loadStore(); st.results = st.results || {};
    const prev = st.results[epId];
    if (!prev || (GRADE_RANK[result.grade] || 0) > (GRADE_RANK[prev.grade] || 0)) st.results[epId] = result;
    st.last = epId; saveStore(st);
  }
  function bestFor(epId) { const st = loadStore(); return st.results && st.results[epId]; }

  /* ---------------- Eastern Time edition selection ---------------- */
  function easternNow(d) {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(d || new Date());
    const g = (t) => parts.find(p => p.type === t).value;
    return { date: g('year') + '-' + g('month') + '-' + g('day'), hour: parseInt(g('hour'), 10) % 24 };
  }
  function sortEpisodes(list) {
    return list.slice().sort((a, b) => (b.date.localeCompare(a.date)) || ((b.communiqueNumber || 0) - (a.communiqueNumber || 0)));
  }
  function pickFeatured(list, now) {
    const t = now || easternNow();
    const past = list.filter(e => e.date <= t.date);
    return past[0] || list[0];
  }
  function editionLabel(ep) {
    const d = new Date(ep.date + 'T12:00:00Z');
    const md = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).toUpperCase();
    return 'COMMUNIQUÉ ' + (ep.communiqueNumber || '') + ' · ' + md;
  }

  /* ---------------- audio: narration + synthesized score ---------------- */
  const Sound = {
    ctx: null, master: null, music: null, sfx: null, timer: null, step: 0, running: false,
    init() {
      if (this.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = S.muted ? 0 : S.volume; this.master.connect(this.ctx.destination);
      this.music = this.ctx.createGain(); this.music.gain.value = 0.0; this.music.connect(this.master);
      this.sfx = this.ctx.createGain(); this.sfx.gain.value = 0.9; this.sfx.connect(this.master);
      // gentle room reverb
      const len = this.ctx.sampleRate * 2.2, ir = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
      this.verb = this.ctx.createConvolver(); this.verb.buffer = ir;
      this.verbGain = this.ctx.createGain(); this.verbGain.gain.value = 0.35;
      this.verb.connect(this.verbGain); this.verbGain.connect(this.music);
    },
    unlock() {
      this.init();
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      // iOS: prime the media element inside the gesture
      try { els.audio.play().then(() => { if (!S.started) els.audio.pause(); }).catch(() => {}); } catch (e) {}
    },
    setLevel() { if (this.master) this.master.gain.setTargetAtTime(S.muted ? 0 : S.volume, this.ctx.currentTime, 0.05); },
    tone(freq, t, dur, type, gain, dest, attack) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + (attack || 0.02)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(dest || this.sfx); o.start(t); o.stop(t + dur + 0.05);
    },
    noise(t, dur, gain, freq) {
      const n = Math.floor(this.ctx.sampleRate * dur), b = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      const src = this.ctx.createBufferSource(); src.buffer = b;
      const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 1200;
      const g = this.ctx.createGain(); g.gain.value = gain;
      src.connect(f); f.connect(g); g.connect(this.sfx); src.start(t);
    },
    // original sci-fi broadcast underscore: orbital drone, slow imperial synth/brass swells, transmission beeps
    startScore() {
      if (!this.ctx || this.running) return;
      this.running = true;
      const t0 = this.ctx.currentTime;
      this.music.gain.cancelScheduledValues(t0); this.music.gain.setTargetAtTime(0.55, t0, 1.5);
      const root = 41; // F1
      const prog = [[0, 3, 7, 10], [-1, 2, 6, 9], [-4, 0, 3, 7], [-2, 1, 5, 8]];
      const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
      this.step = 0;
      const beat = 0.8;
      const tick = () => {
        if (!this.running) return;
        const now = this.ctx.currentTime + 0.05;
        const chord = prog[Math.floor(this.step / 8) % prog.length];
        if (this.step % 8 === 0) {
          chord.forEach((iv, k) => {
            const o = this.ctx.createOscillator(), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter();
            o.type = k % 2 ? 'sawtooth' : 'square'; o.frequency.value = hz(root + 24 + iv); o.detune.value = (k % 2 ? 7 : -7);
            f.type = 'lowpass'; f.frequency.setValueAtTime(300, now); f.frequency.linearRampToValueAtTime(1100, now + 3); f.frequency.linearRampToValueAtTime(400, now + beat * 8);
            const dur = beat * 8;
            g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(0.016, now + 2.2); g.gain.setValueAtTime(0.016, now + dur - 1.2); g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
            o.connect(f); f.connect(g); g.connect(this.music); g.connect(this.verb);
            o.start(now); o.stop(now + dur + 0.1);
          });
          this.tone(hz(root + chord[0]), now, beat * 8, 'sine', 0.1, this.music, 1.4);
          this.tone(hz(root + chord[0]) * 1.005, now, beat * 8, 'triangle', 0.04, this.music, 1.4);
        }
        const inBar = this.step % 8;
        if (inBar === 0) {
          [0, 7].forEach(iv => {
            const o = this.ctx.createOscillator(), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter();
            o.type = 'sawtooth'; o.frequency.value = hz(root + 12 + chord[0] + iv);
            f.type = 'lowpass'; f.frequency.setValueAtTime(200, now); f.frequency.exponentialRampToValueAtTime(1400, now + 0.5); f.frequency.exponentialRampToValueAtTime(300, now + 2.2);
            g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(0.035, now + 0.35); g.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);
            o.connect(f); f.connect(g); g.connect(this.music); o.start(now); o.stop(now + 2.5);
          });
        }
        if (inBar === 3 || inBar === 6) this.tone(inBar === 3 ? 1760 : 2349, now, 0.09, 'square', 0.012, this.music, 0.003);
        if (inBar === 4) this.tone(hz(root - 12), now, 0.5, 'sine', 0.08, this.music, 0.02);
        this.step++;
      };
      tick();
      this.timer = setInterval(tick, beat * 1000);
    },
    duck(on) { if (this.music) this.music.gain.setTargetAtTime(on ? 0.3 : 0.55, this.ctx.currentTime, 0.4); },
    stopScore() { this.running = false; clearInterval(this.timer); if (this.music) this.music.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.6); },
    chime() { if (!this.ctx) return; const t = this.ctx.currentTime; [1320, 990, 1480].forEach((f, i) => this.tone(f, t + i * 0.09, 0.5, 'square', 0.05, this.sfx, 0.004)); },
    stamp() { if (!this.ctx) return; const t = this.ctx.currentTime; this.noise(t, 0.18, 0.5, 300); this.tone(70, t, 0.5, 'sine', 0.6, this.sfx, 0.004); this.tone(140, t + 0.01, 0.25, 'triangle', 0.2, this.sfx, 0.004); this.tone(1860, t + 0.12, 0.12, 'square', 0.04, this.sfx, 0.003); },
    alert() { if (!this.ctx) return; const t = this.ctx.currentTime; [0, 0.22].forEach(dt => { this.tone(740, t + dt, 0.18, 'sawtooth', 0.12, this.sfx, 0.01); this.tone(554, t + dt + 0.09, 0.16, 'sawtooth', 0.1, this.sfx, 0.01); }); this.tone(50, t, 1.2, 'sine', 0.5, this.sfx, 0.01); },
    beep() { if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(1980, t, 0.07, 'square', 0.05, this.sfx, 0.003); },
    sting() {
      if (!this.ctx) return; const t = this.ctx.currentTime;
      this.tone(41, t, 2.8, 'sine', 0.6, this.sfx, 0.01);
      [0, 3, 7, 12].forEach((iv, i) => { const f = 220 * Math.pow(2, iv / 12); this.tone(f, t + 0.05, 2.2, 'sawtooth', 0.05, this.sfx, 0.02); });
      this.tone(110, t + 0.9, 2.0, 'triangle', 0.18, this.sfx, 0.02);
      this.noise(t, 0.6, 0.25, 2500);
    },
    whoosh() { if (!this.ctx) return; this.noise(this.ctx.currentTime, 0.5, 0.12, 800); }
  };

  /* ---------------- video crossfade ---------------- */
  function frontVideo() { return S.front === 'A' ? els.vA : els.vB; }
  function backVideo() { return S.front === 'A' ? els.vB : els.vA; }
  function showVideo(src, poster) {
    const cur = frontVideo();
    if (cur.dataset.src === src) { cur.play().catch(() => {}); return; }
    const nxt = backVideo();
    nxt.dataset.src = src;
    if (poster) nxt.poster = poster;
    nxt.src = src; nxt.muted = true; nxt.loop = true;
    const swap = () => {
      nxt.classList.add('show'); cur.classList.remove('show');
      S.front = S.front === 'A' ? 'B' : 'A';
      setTimeout(() => { if (!cur.classList.contains('show')) { cur.pause(); } }, 1000);
    };
    nxt.play().catch(() => {});
    if (nxt.readyState >= 2) swap(); else nxt.addEventListener('loadeddata', swap, { once: true });
  }

  /* ---------------- captions ---------------- */
  function buildCues(text) {
    const sentences = text.match(/[^.!?]+[.!?]+["”]?|[^.!?]+$/g) || [text];
    const cues = [];
    sentences.forEach(s => {
      s = s.trim();
      if (s.length <= 110) { cues.push(s); return; }
      // split long sentences at commas / semicolons
      let buf = '';
      s.split(/(?<=[,;:])\s+/).forEach(part => {
        if ((buf + ' ' + part).trim().length > 110 && buf) { cues.push(buf.trim()); buf = part; }
        else buf = (buf + ' ' + part).trim();
      });
      if (buf) cues.push(buf.trim());
    });
    const total = cues.reduce((a, c) => a + c.length, 0) || 1;
    let acc = 0;
    return cues.map(c => { const start = acc / total; acc += c.length; return { text: c, start, end: acc / total }; });
  }
  function updateCaption() {
    if (!S.captions || !S.cues.length) { els.captions.textContent = ''; return; }
    const a = els.audio;
    const d = a.duration && isFinite(a.duration) ? a.duration : 1;
    const p = Math.min(0.9999, a.currentTime / d);
    const cue = S.cues.find(c => p >= c.start && p < c.end) || S.cues[S.cues.length - 1];
    if (cue.text !== S.cueText) { S.cueText = cue.text; els.captions.textContent = cue.text; }
  }

  /* ---------------- meters ---------------- */
  const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));
  function renderMeters() {
    [['contempt', 'Contempt'], ['humiliation', 'Humiliation'], ['readiness', 'Readiness']].forEach(([k, n]) => {
      $('m' + n).style.width = S.meters[k] + '%';
      $('v' + n).textContent = S.meters[k];
    });
  }
  function resetMeters() {
    const s = (S.ep && S.ep.startMeters) || { contempt: 40, humiliation: 20, readiness: 30 };
    S.meters = { contempt: s.contempt, humiliation: s.humiliation, readiness: s.readiness };
    S.picks = []; renderMeters();
  }

  /* ---------------- progress ---------------- */
  function renderProgress() {
    const n = S.ep.scenes.length;
    $('actLabel').textContent = 'ACT ' + (S.idx + 1) + ' / ' + n;
    const pc = $('progressChapters'); pc.innerHTML = '';
    for (let i = 1; i < n; i++) { const m = document.createElement('i'); m.style.left = (i / n * 100) + '%'; pc.appendChild(m); }
  }
  function updateProgress() {
    const n = S.ep.scenes.length, a = els.audio;
    const frac = a.duration && isFinite(a.duration) ? Math.min(1, a.currentTime / a.duration) : 0;
    const within = S.phase === 'scene' ? frac : 1;
    $('progressFill').style.width = ((S.idx + within) / n * 100) + '%';
  }

  /* ---------------- chapter card ---------------- */
  let chapterTimer = null;
  function showChapter(scene) {
    const parts = (scene.chapter || '').split(':');
    $('chapterKicker').textContent = (parts.length > 1 ? parts[0] : 'PLANETARY COMMUNIQUÉ').toUpperCase();
    $('chapterName').textContent = (parts.length > 1 ? parts.slice(1).join(':') : scene.chapter || '').trim();
    els.chapterCard.classList.add('show');
    clearTimeout(chapterTimer);
    chapterTimer = setTimeout(() => els.chapterCard.classList.remove('show'), 4200);
  }

  /* ---------------- episode flow ---------------- */
  function posterFor(scene) { return scene.video ? scene.video.replace(/\.mp4$/, '.jpg') : (S.ep.poster || ''); }

  function startEpisode(ep, mode) {
    S.ep = ep; S.mode = mode || 'play'; S.idx = 0; S.started = true; S.paused = false;
    resetMeters();
    els.launch.classList.add('hidden'); els.player.classList.remove('hidden');
    closeArchive();
    els.stage.classList.toggle('watch', S.mode === 'watch');
    els.stage.classList.remove('ended');
    $('editionBadge').textContent = editionLabel(ep);
    $('epTitle').textContent = ep.title;
    $('modePlay').classList.toggle('active', S.mode === 'play');
    $('modeWatch').classList.toggle('active', S.mode === 'watch');
    Sound.unlock(); Sound.startScore();
    renderProgress();
    playScene(0);
  }

  function playAudio(src, text) {
    const a = els.audio;
    a.src = src; a.muted = S.muted; a.volume = S.volume;
    S.cues = buildCues(text || ''); S.cueText = '';
    els.captions.textContent = '';
    const p = a.play();
    if (p && p.catch) p.catch(() => { /* will retry on next gesture */ S.needsGesture = true; });
  }

  function playScene(i) {
    const scenes = S.ep.scenes;
    S.idx = Math.max(0, Math.min(scenes.length - 1, i));
    const sc = scenes[S.idx];
    S.phase = 'scene'; S.paused = false;
    els.stage.classList.remove('choosing', 'ended');
    els.choiceLayer.classList.add('hidden'); els.verdict.classList.add('hidden');
    $('reactionTag').classList.add('hidden');
    $('pausedFlag').classList.add('hidden'); $('btnPause').textContent = '❚❚';
    showVideo(sc.video, posterFor(sc));
    showChapter(sc);
    Sound.whoosh();
    playAudio(sc.audio, sc.narration);
    renderProgress();
    preloadNext();
  }
  function preloadNext() {
    const nx = S.ep.scenes[S.idx + 1];
    if (nx && nx.video) { const v = backVideo(); if (v.dataset.src !== nx.video && !frontVideo().dataset.src !== nx.video) { /* let browser cache */ const l = document.createElement('link'); l.rel = 'preload'; l.as = 'video'; l.href = nx.video; } }
    if (nx && nx.audio) { fetch(nx.audio, { cache: 'force-cache' }).catch(() => {}); }
  }

  function onAudioEnded() {
    if (S.phase === 'reaction') { afterReaction(); return; }
    if (S.phase !== 'scene') return;
    const sc = S.ep.scenes[S.idx];
    if (S.mode === 'play' && sc.choice && !S.picks.find(p => p.idx === S.idx)) { showChoice(sc.choice); return; }
    advance();
  }
  function advance() {
    if (S.idx + 1 < S.ep.scenes.length) playScene(S.idx + 1);
    else showVerdict();
  }

  function showChoice(choice) {
    S.phase = 'choice';
    els.stage.classList.add('choosing');
    $('choicePrompt').textContent = choice.prompt;
    const box = $('choiceOptions'); box.innerHTML = '';
    choice.options.forEach((o, k) => {
      const b = document.createElement('button');
      b.className = 'choice-card'; b.dataset.style = o.id; b.dataset.k = k;
      b.innerHTML = '<span class="style">' + esc(o.style.toUpperCase()) + '</span><span class="label">' + esc(o.label) + '</span><span class="num">DECREE ' + (k + 1) + '</span>';
      b.addEventListener('click', () => choose(k));
      box.appendChild(b);
    });
    els.choiceLayer.classList.remove('hidden');
    els.chapterCard.classList.remove('show');
    Sound.chime();
    const first = box.querySelector('button'); if (first) first.focus({ preventScroll: true });
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  function choose(k) {
    if (S.phase !== 'choice') return;
    const sc = S.ep.scenes[S.idx];
    const o = sc.choice.options[k]; if (!o) return;
    const dm = o.meters || {};
    ['contempt', 'humiliation', 'readiness'].forEach(m => { S.meters[m] = clamp(S.meters[m] + (dm[m] || 0)); });
    S.picks.push({ idx: S.idx, k, id: o.id, style: o.style });
    renderMeters();
    els.choiceLayer.classList.add('hidden');
    els.stage.classList.remove('choosing');
    Sound.stamp();
    S.phase = 'reaction'; S.reactionPick = o;
    const tag = $('reactionTag'); tag.textContent = 'IMPERIAL DECREE · ' + o.style.toUpperCase(); tag.classList.remove('hidden');
    playAudio(o.reactionAudio, o.reaction);
  }
  function afterReaction() { $('reactionTag').classList.add('hidden'); advance(); }

  /* ---------------- verdict ---------------- */
  function gradeFor() {
    const choices = S.ep.scenes.map((s, i) => ({ s, i })).filter(x => x.s.choice);
    const value = (o) => (typeof o.points === 'number' ? o.points : (() => { const m = o.meters || {}; return (m.contempt || 0) + (m.humiliation || 0) + (m.readiness || 0); })());
    let got = 0, best = 0, worst = 0;
    choices.forEach(({ s, i }) => {
      const vals = s.choice.options.map(value);
      best += Math.max(...vals); worst += Math.min(...vals);
      const p = S.picks.find(x => x.idx === i);
      got += p ? value(s.choice.options[p.k]) : 0;
    });
    const pct = best > worst ? (got - worst) / (best - worst) : 1;
    const grade = pct >= 0.9 ? 'S' : pct >= 0.65 ? 'A' : pct >= 0.35 ? 'B' : 'C';
    return { grade, pct, got, best };
  }
  const GRADE_TEXT = {
    S: 'Magnificent contempt. Grawth laughs so hard he ejects three of his six stomachs.',
    A: 'Splendid ridicule. The politburo applauds, and Hojack takes notes.',
    B: 'Adequate mockery. Earth is embarrassed, but the ratings could be higher.',
    C: 'A merciful broadcast. Grawth expected better from his own decree-maker.'
  };
  function showVerdict() {
    S.phase = 'verdict';
    els.audio.pause();
    els.stage.classList.add('ended');
    els.chapterCard.classList.remove('show');
    els.captions.textContent = '';
    const v = S.ep.verdict || {};
    $('verdictHeadline').textContent = v.headline || 'IMPERIAL ASSESSMENT COMPLETE';
    $('verdictSummary').textContent = v.summary || '';
    if (S.mode === 'play') {
      const g = gradeFor();
      $('gradeRow').classList.remove('hidden');
      $('gradeLetter').textContent = g.grade;
      $('gradeTitle').textContent = 'PLANET EARTH GRADE';
      $('gradeDetail').textContent = GRADE_TEXT[g.grade] + ' (' + S.picks.length + ' decrees issued)';
      $('verdictMeters').textContent = '';
      [['IMPERIAL CONTEMPT', 'contempt'], ['EARTH HUMILIATION', 'humiliation'], ['INVASION READINESS', 'readiness']].forEach(([n, k]) => {
        const s = document.createElement('span'); s.textContent = n + ' ' + S.meters[k]; $('verdictMeters').appendChild(s);
      });
      recordResult(S.ep.id, { grade: g.grade, meters: Object.assign({}, S.meters), picks: S.picks.map(p => p.id), at: Date.now() });
      Sound.alert(); setTimeout(() => Sound.sting(), 650);
    } else {
      $('gradeRow').classList.add('hidden');
      $('verdictMeters').textContent = 'WATCH MODE · Play the communiqué to issue Grawth\'s decrees and earn a Planet Earth Grade.';
      Sound.sting();
    }
    $('verdictKicker').textContent = 'IMPERIAL ASSESSMENT · ' + editionLabel(S.ep);
    els.verdict.classList.remove('hidden');
    $('progressFill').style.width = '100%';
    $('btnReplay').focus({ preventScroll: true });
  }

  /* ---------------- controls ---------------- */
  function togglePause() {
    if (S.phase !== 'scene' && S.phase !== 'reaction') return;
    const a = els.audio;
    if (S.paused) { S.paused = false; a.play().catch(() => {}); frontVideo().play().catch(() => {}); $('pausedFlag').classList.add('hidden'); $('btnPause').textContent = '❚❚'; }
    else { S.paused = true; a.pause(); frontVideo().pause(); $('pausedFlag').classList.remove('hidden'); $('btnPause').textContent = '▶'; }
  }
  function nextAct() {
    if (S.phase === 'verdict') return;
    if (S.phase === 'choice') return;
    if (S.idx + 1 < S.ep.scenes.length) playScene(S.idx + 1); else showVerdict();
  }
  function prevAct() {
    if (S.phase === 'verdict') { playScene(S.ep.scenes.length - 1); return; }
    if (S.idx > 0) playScene(S.idx - 1); else playScene(0);
  }
  function setMode(mode) {
    if (!S.ep || S.mode === mode) return;
    S.mode = mode;
    els.stage.classList.toggle('watch', mode === 'watch');
    $('modePlay').classList.toggle('active', mode === 'play');
    $('modeWatch').classList.toggle('active', mode === 'watch');
    if (mode === 'watch' && S.phase === 'choice') { els.choiceLayer.classList.add('hidden'); els.stage.classList.remove('choosing'); advance(); }
    if (mode === 'play') { resetMeters(); }
  }
  function setCaptions(on) { S.captions = on; $('btnCaptions').setAttribute('aria-pressed', String(on)); if (!on) els.captions.textContent = ''; else { S.cueText = ''; updateCaption(); } const st = loadStore(); st.captions = on; saveStore(st); }
  function setMuted(m) { S.muted = m; els.audio.muted = m; $('btnMute').setAttribute('aria-pressed', String(!m)); $('btnMute').textContent = m ? '✕' : '♪'; Sound.setLevel(); }
  function setVolume(v) { S.volume = v; els.audio.volume = v; if (v > 0 && S.muted) setMuted(false); Sound.setLevel(); }

  function goHome() {
    els.audio.pause(); Sound.stopScore();
    els.player.classList.add('hidden'); els.launch.classList.remove('hidden');
    S.phase = 'launch';
    renderLaunch();
  }

  /* ---------------- archive ---------------- */
  function openArchive() {
    const list = $('archiveList'); list.innerHTML = '';
    S.episodes.forEach(ep => {
      const item = document.createElement('div'); item.className = 'ep-item' + (S.featured && ep.id === S.featured.id ? ' current' : '');
      item.dataset.id = ep.id;
      const best = bestFor(ep.id);
      item.innerHTML = '<img alt="" src="' + esc(ep.poster || '') + '"><div><div class="eb">' + esc(editionLabel(ep)) + (S.featured && ep.id === S.featured.id ? ' · NOW TRANSMITTING' : '') + '</div><h3>' + esc(ep.title) + '</h3><p class="tg">' + esc(ep.tagline || '') + '</p><div class="row"><button class="mini primary" data-act="play">▶ PLAY</button><button class="mini" data-act="watch">◉ WATCH</button>' + (best ? '<span class="best">BEST GRADE ' + esc(best.grade) + '</span>' : '') + '</div></div>';
      item.querySelector('[data-act=play]').addEventListener('click', () => { Sound.unlock(); startEpisode(ep, 'play'); });
      item.querySelector('[data-act=watch]').addEventListener('click', () => { Sound.unlock(); startEpisode(ep, 'watch'); });
      list.appendChild(item);
    });
    els.archive.classList.remove('hidden'); els.scrim.classList.remove('hidden');
  }
  function closeArchive() { els.archive.classList.add('hidden'); els.scrim.classList.add('hidden'); }
  function archiveOpen() { return !els.archive.classList.contains('hidden'); }

  function nextEpisode() {
    const i = S.episodes.findIndex(e => e.id === S.ep.id);
    const ep = S.episodes[(i + 1) % S.episodes.length];
    startEpisode(ep, S.mode);
  }

  /* ---------------- launch ---------------- */
  function renderLaunch() {
    S.featured = pickFeatured(S.episodes);
    const ep = S.featured;
    if (!ep) { $('featureTitle').textContent = 'No transmission received'; return; }
    $('featureBadge').textContent = editionLabel(ep);
    $('featureTitle').textContent = ep.title;
    $('featureTag').textContent = ep.tagline || '';
    $('featureCast').textContent = (ep.cast || []).map(c => c.name).join(' · ');
    if (ep.poster) $('launchBg').style.backgroundImage = 'url("' + ep.poster + '")';
  }

  /* ---------------- input ---------------- */
  function bindUI() {
    $('btnPlay').addEventListener('click', () => { Sound.unlock(); startEpisode(S.featured, 'play'); });
    $('btnWatch').addEventListener('click', () => { Sound.unlock(); startEpisode(S.featured, 'watch'); });
    $('btnArchiveLaunch').addEventListener('click', openArchive);
    $('btnInterceptLaunch').addEventListener('click', () => { Sound.unlock(); Intercept.open(); });
    $('btnIntercept').addEventListener('click', () => Intercept.open());
    $('btnInterceptEnd').addEventListener('click', () => Intercept.open());
    $('btnInterceptClose').addEventListener('click', () => Intercept.close());
    $('btnInterceptPrev').addEventListener('click', () => Intercept.show(Intercept.idx - 1));
    $('btnInterceptNext').addEventListener('click', () => Intercept.show(Intercept.idx + 1));
    $('btnInterceptRefresh').addEventListener('click', () => { Intercept.updated = null; Intercept.renderPanel(); Intercept.refresh(); });
    $('btnArchive').addEventListener('click', openArchive);
    $('btnArchiveEnd').addEventListener('click', openArchive);
    $('btnArchiveClose').addEventListener('click', closeArchive);
    els.scrim.addEventListener('click', () => { closeArchive(); Intercept.close(); });
    $('btnHome').addEventListener('click', goHome);
    $('btnPause').addEventListener('click', togglePause);
    $('btnNext').addEventListener('click', nextAct);
    $('btnPrev').addEventListener('click', prevAct);
    $('btnCaptions').addEventListener('click', () => setCaptions(!S.captions));
    $('btnMute').addEventListener('click', () => setMuted(!S.muted));
    $('volume').addEventListener('input', (e) => setVolume(parseFloat(e.target.value)));
    $('modePlay').addEventListener('click', () => setMode('play'));
    $('modeWatch').addEventListener('click', () => setMode('watch'));
    $('btnReplay').addEventListener('click', () => startEpisode(S.ep, S.mode));
    $('btnNextEp').addEventListener('click', nextEpisode);
    // tap picture to pause (not on buttons/overlays)
    els.stage.addEventListener('click', (e) => {
      if (e.target.tagName === 'VIDEO' || e.target.classList.contains('vignette')) togglePause();
    });
    document.addEventListener('keydown', (e) => {
      const k = e.key;
      if (Intercept.isOpen()) {
        if (k === 'Escape' || k === 'Backspace') Intercept.close();
        else if (k === 'ArrowRight') Intercept.show(Intercept.idx + 1);
        else if (k === 'ArrowLeft') Intercept.show(Intercept.idx - 1);
        e.preventDefault(); return;
      }
      if (archiveOpen()) { if (k === 'Escape' || k === 'Backspace') { closeArchive(); e.preventDefault(); } return; }
      if (k === 'i' || k === 'I') { Intercept.open(); return; }
      if (S.phase === 'launch') {
        if (k === 'Enter' || k === ' ') { Sound.unlock(); startEpisode(S.featured, 'play'); e.preventDefault(); }
        if (k === 'w' || k === 'W') { Sound.unlock(); startEpisode(S.featured, 'watch'); }
        if (k === 'a' || k === 'A') openArchive();
        return;
      }
      if (S.phase === 'choice' && ['1', '2', '3'].includes(k)) { choose(parseInt(k, 10) - 1); e.preventDefault(); return; }
      if (k === ' ' || k === 'Enter') { if (S.phase === 'verdict') return; if (e.target.tagName !== 'BUTTON' || k === ' ') { togglePause(); e.preventDefault(); } }
      else if (k === 'ArrowRight') { nextAct(); e.preventDefault(); }
      else if (k === 'ArrowLeft') { prevAct(); e.preventDefault(); }
      else if (k === 'c' || k === 'C') setCaptions(!S.captions);
      else if (k === 'm' || k === 'M') setMuted(!S.muted);
      else if (k === 'w' || k === 'W') setMode(S.mode === 'watch' ? 'play' : 'watch');
      else if (k === 'a' || k === 'A') openArchive();
      else if (k === 'Escape') goHome();
    });
    // retry audio after autoplay rejection
    document.addEventListener('pointerdown', () => { if (S.needsGesture && (S.phase === 'scene' || S.phase === 'reaction') && !S.paused) { S.needsGesture = false; els.audio.play().catch(() => {}); } if (Sound.ctx && Sound.ctx.state === 'suspended') Sound.ctx.resume().catch(() => {}); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && !S.paused && (S.phase === 'scene' || S.phase === 'reaction')) togglePause(); });

    els.audio.addEventListener('ended', onAudioEnded);
    els.audio.addEventListener('timeupdate', () => { updateCaption(); if (S.ep) updateProgress(); });
    els.audio.addEventListener('error', () => { /* keep going: allow manual next */ });
  }

  /* gamepad */
  const padPrev = {};
  function pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp) continue;
      const pressed = (i) => gp.buttons[i] && gp.buttons[i].pressed;
      const ax = gp.axes[0] || 0;
      const now = { a: pressed(0), b: pressed(1), x: pressed(2), y: pressed(3), lb: pressed(4), rb: pressed(5), start: pressed(9), dl: pressed(14) || ax < -0.6, dr: pressed(15) || ax > 0.6, du: pressed(12), dd: pressed(13) };
      const hit = (n) => now[n] && !padPrev[n];
      if (archiveOpen()) { if (hit('b') || hit('start')) closeArchive(); }
      else if (S.phase === 'launch') {
        if (hit('a') || hit('start')) { Sound.unlock(); startEpisode(S.featured, 'play'); }
        if (hit('y')) { Sound.unlock(); startEpisode(S.featured, 'watch'); }
        if (hit('x')) openArchive();
      } else if (S.phase === 'choice') {
        if (hit('x')) choose(0); if (hit('y')) choose(1); if (hit('b')) choose(2);
        if (hit('dl')) moveChoiceFocus(-1); if (hit('dr')) moveChoiceFocus(1);
        if (hit('a')) { const f = document.activeElement; if (f && f.classList.contains('choice-card')) choose(parseInt(f.dataset.k, 10)); }
      } else {
        if (hit('a') || hit('start')) { if (S.phase === 'verdict') startEpisode(S.ep, S.mode); else togglePause(); }
        if (hit('rb') || hit('dr')) nextAct();
        if (hit('lb') || hit('dl')) prevAct();
        if (hit('x')) setCaptions(!S.captions);
        if (hit('y')) setMode(S.mode === 'watch' ? 'play' : 'watch');
        if (hit('b')) { if (S.phase === 'verdict') openArchive(); else setMuted(!S.muted); }
      }
      Object.assign(padPrev, now);
    }
    requestAnimationFrame(pollPad);
  }
  function moveChoiceFocus(d) {
    const cards = Array.from(document.querySelectorAll('.choice-card'));
    let i = cards.indexOf(document.activeElement); i = (i + d + cards.length) % cards.length; cards[i].focus({ preventScroll: true });
  }


  /* ---------------- live Earth intercepts ---------------- */
  const Intercept = {
    headlines: [], source: '', ok: false, updated: null, idx: 0, loading: false,
    fallback() { return (S.manifest && S.manifest.interceptFallback) || []; },
    templates() { return (S.manifest && S.manifest.mockeryTemplates) || ['Grawth regards "{h}" with imperial contempt.']; },
    clean(t) {
      t = String(t || '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').trim();
      t = t.replace(/\s+-\s+[^-]{2,40}$/, '');
      return t;
    },
    mock(h, i) {
      const t = this.templates();
      let hash = 0; for (let k = 0; k < h.length; k++) hash = (hash * 31 + h.charCodeAt(k)) >>> 0;
      return t[(hash + i) % t.length].replace('{h}', h);
    },
    async fetchJSON(url) {
      const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 8000);
      try { const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
      finally { clearTimeout(to); }
    },
    async refresh() {
      if (this.loading) return this.ok;
      this.loading = true;
      const feeds = [
        { name: 'Google News top stories', url: 'https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent('https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en') },
        { name: 'world news feed', url: 'https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent('https://feeds.bbci.co.uk/news/world/rss.xml') }
      ];
      for (const f of feeds) {
        try {
          const d = await this.fetchJSON(f.url);
          const items = ((d && d.items) || []).map(it => this.clean(it.title)).filter(t => t.length > 12);
          if (d && d.status === 'ok' && items.length >= 3) { this.set(items.slice(0, 15), f.name, true); this.loading = false; return true; }
        } catch (e) { /* try next */ }
      }
      try {
        const ids = await this.fetchJSON('https://hacker-news.firebaseio.com/v0/topstories.json');
        const picks = await Promise.all(ids.slice(0, 10).map(id => this.fetchJSON('https://hacker-news.firebaseio.com/v0/item/' + id).catch(() => null)));
        const items = picks.filter(Boolean).map(pp => this.clean(pp.title)).filter(Boolean);
        if (items.length >= 3) { this.set(items, 'tech headlines wire', true); this.loading = false; return true; }
      } catch (e) { /* fall through */ }
      this.set(this.fallback(), 'orbital archive · December 27, 2026', false);
      this.loading = false;
      return false;
    },
    set(items, source, ok) {
      this.headlines = items.length ? items : this.fallback();
      this.source = source; this.ok = ok; this.updated = new Date();
      if (this.idx >= this.headlines.length) this.idx = 0;
      this.renderTicker(); this.renderPanel();
    },
    renderTicker() {
      const items = this.headlines.length ? this.headlines : this.fallback();
      const html = items.map(h => '<span>' + esc(h) + '</span><span class="sep">◆</span>').join('');
      ['tickTrack', 'tickTrackLaunch'].forEach(id => {
        const tr = $(id); if (!tr) return;
        tr.innerHTML = html + html;
        tr.style.animationDuration = Math.max(40, items.join(' ').length * 0.16) + 's';
      });
      const label = this.ok ? 'LIVE ORBITAL INTERCEPTS' : 'ORBITAL INTERCEPTS · DEC 27';
      ['tickLabel', 'tickLabelLaunch'].forEach(id => { if ($(id)) $(id).textContent = label; });
    },
    renderPanel() {
      const hs = this.headlines;
      const when = this.updated ? this.updated.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }) + ' ET' : '';
      $('feedStatus').textContent = !this.updated ? 'Tuning the orbital receivers…' : (this.ok ? ('Live feed: ' + hs.length + ' Earth headlines from ' + this.source + ' · intercepted ' + when) : 'Live feed unavailable · showing archived Earth headlines from December 27, 2026');
      if (!hs.length) return;
      const h = hs[this.idx];
      $('interceptHeadline').textContent = h;
      $('interceptMock').textContent = this.mock(h, this.idx);
      $('interceptCount').textContent = (this.idx + 1) + ' / ' + hs.length;
      const list = $('interceptList'); list.innerHTML = '';
      hs.forEach((x, i) => {
        const d = document.createElement('div'); d.className = 'il-item' + (i === this.idx ? ' active' : ''); d.dataset.i = i;
        d.textContent = x; d.addEventListener('click', () => this.show(i));
        list.appendChild(d);
      });
    },
    show(i) { const n = this.headlines.length; if (!n) return; this.idx = (i + n) % n; this.renderPanel(); Sound.beep(); },
    open() {
      closeArchive();
      $('intercept').classList.remove('hidden'); els.scrim.classList.remove('hidden');
      this.renderPanel();
      if (!this.updated) this.refresh();
    },
    close() { $('intercept').classList.add('hidden'); if (!archiveOpen()) els.scrim.classList.add('hidden'); },
    isOpen() { return !$('intercept').classList.contains('hidden'); }
  };

  /* ---------------- boot ---------------- */
  async function boot() {
    bindUI();
    const st = loadStore();
    if (st.captions === false) setCaptions(false);
    try {
      const r = await fetch('communiques.json', { cache: 'no-cache' });
      S.manifest = await r.json();
    } catch (e) { S.manifest = { communiques: [] }; }
    S.episodes = sortEpisodes(S.manifest.communiques || []);
    renderLaunch();
    Intercept.set(Intercept.fallback(), 'orbital archive · December 27, 2026', false);
    Intercept.updated = null;
    Intercept.refresh();
    setInterval(() => Intercept.refresh(), 5 * 60 * 1000);
    requestAnimationFrame(pollPad);
    const coarse = matchMedia('(pointer: coarse)').matches;
    $('choiceHint').textContent = coarse ? 'Tap a decree' : 'Click a decree · keys 1 2 3 · gamepad X Y B';
    const qep = params.get('ep');
    if (qep) { const ep = S.episodes.find(e => e.id === qep); if (ep) { S.featured = ep; $('featureBadge').textContent = editionLabel(ep); $('featureTitle').textContent = ep.title; $('featureTag').textContent = ep.tagline || ''; $('featureCast').textContent = (ep.cast || []).map(c => c.name).join(' · '); if (ep.poster) $('launchBg').style.backgroundImage = 'url("' + ep.poster + '")'; } }
    window.PC = {
      intercept: Intercept,
      state: S, easternNow, pickFeatured, startEpisode, choose, setMode, gradeFor,
      jumpTo(i) { playScene(i); }, finishScene() { els.audio.pause(); onAudioEnded(); },
      seekEnd() { const a = els.audio; if (a.duration && isFinite(a.duration)) a.currentTime = Math.max(0, a.duration - 0.15); }
    };
    document.body.dataset.ready = '1';
  }
  boot();
})();
