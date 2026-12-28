/* DEED & DESIST — twice-daily narrated family-drama / legal-payback episodes.
   Episodes come from episodes.json (newest first). See EPISODE_FORMAT.md. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const STORE = 'deedAndDesist.v1';
  const params = new URLSearchParams(location.search);

  const S = {
    manifest: null, episodes: [], featured: null, ep: null,
    mode: 'play', idx: 0, phase: 'launch', // launch | scene | choice | reaction | verdict
    meters: { legal: 50, leverage: 40, payback: 10 },
    picks: [], paused: false, captions: true, muted: false, volume: 1,
    front: 'A', cues: [], cueText: '', reactionPick: null, started: false,
    durations: {}, choiceCount: 0,
    shots: [], shot: 0, shotLog: [], lastClip: null, straight: false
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
    return list.slice().sort((a, b) => (b.date.localeCompare(a.date)) || ((b.edition === 'evening') - (a.edition === 'evening')) || ((b.episodeNumber || 0) - (a.episodeNumber || 0)));
  }
  function pickFeatured(list, now) {
    const t = now || easternNow();
    const want = t.hour >= 17 ? 'evening' : 'morning';
    const exact = list.find(e => e.date === t.date && e.edition === want);
    if (exact) return exact;
    // fall back to the latest edition that is not in the future
    const past = list.filter(e => e.date < t.date || (e.date === t.date && !(want === 'morning' && e.edition === 'evening')));
    return past[0] || list[0];
  }
  function editionLabel(ep) {
    const d = new Date(ep.date + 'T12:00:00Z');
    const md = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).toUpperCase();
    return (ep.edition === 'evening' ? 'EVENING' : 'MORNING') + ' EDITION · ' + md;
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
    // original tense underscore: low drone, slow minor piano pulse, high string pad
    startScore() {
      if (!this.ctx || this.running) return;
      this.running = true;
      const t0 = this.ctx.currentTime;
      this.music.gain.cancelScheduledValues(t0); this.music.gain.setTargetAtTime(0.55, t0, 1.5);
      const evening = S.ep && S.ep.edition === 'evening';
      // chord progression in minor (semitone offsets from root)
      const root = evening ? 55 : 49; // G1 / C#1-ish
      const prog = evening ? [[0, 3, 7, 10], [-2, 2, 5, 8], [-4, 0, 3, 7], [-5, -1, 2, 7]] : [[0, 3, 7, 10], [-4, 0, 3, 7], [-5, -2, 2, 5], [-1, 2, 5, 8]];
      const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
      this.step = 0;
      const beat = 0.75;
      const tick = () => {
        if (!this.running) return;
        const now = this.ctx.currentTime + 0.05;
        const chord = prog[Math.floor(this.step / 8) % prog.length];
        if (this.step % 8 === 0) {
          // pad strings
          chord.forEach((iv, k) => {
            const o = this.ctx.createOscillator(), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter();
            o.type = 'sawtooth'; o.frequency.value = hz(root + 24 + iv); o.detune.value = (k % 2 ? 6 : -6);
            f.type = 'lowpass'; f.frequency.value = 900;
            const dur = beat * 8;
            g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(0.018, now + 1.6); g.gain.setValueAtTime(0.018, now + dur - 1.2); g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
            o.connect(f); f.connect(g); g.connect(this.music); g.connect(this.verb);
            o.start(now); o.stop(now + dur + 0.1);
          });
          // drone
          this.tone(hz(root + chord[0]), now, beat * 8, 'sine', 0.09, this.music, 1.2);
        }
        // piano-like pulse on beats 0,3,6 of each bar
        const inBar = this.step % 8;
        if (inBar === 0 || inBar === 3 || inBar === 6) {
          const note = chord[(this.step >> 1) % chord.length] + 36;
          [1, 2, 3].forEach((h, i) => this.tone(hz(root + note) * h, now, 1.6 / h, 'sine', 0.05 / (i + 1), this.music, 0.006));
          this.tone(hz(root + note) * 2.01, now, 0.5, 'triangle', 0.012, this.music, 0.004);
        }
        // heartbeat low pulse
        if (inBar === 0 || inBar === 1) this.tone(hz(root - 12), now, 0.35, 'sine', inBar === 0 ? 0.12 : 0.07, this.music, 0.01);
        this.step++;
      };
      tick();
      this.timer = setInterval(tick, beat * 1000);
    },
    duck(on) { if (this.music) this.music.gain.setTargetAtTime(on ? 0.3 : 0.55, this.ctx.currentTime, 0.4); },
    stopScore() { this.running = false; clearInterval(this.timer); if (this.music) this.music.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.6); },
    chime() { if (!this.ctx) return; const t = this.ctx.currentTime; [880, 1318.5, 1760].forEach((f, i) => this.tone(f, t + i * 0.07, 0.9, 'sine', 0.12, this.sfx, 0.005)); },
    stamp() { if (!this.ctx) return; const t = this.ctx.currentTime; this.noise(t, 0.18, 0.5, 300); this.tone(70, t, 0.5, 'sine', 0.6, this.sfx, 0.004); this.tone(140, t + 0.01, 0.25, 'triangle', 0.2, this.sfx, 0.004); },
    gavel() { if (!this.ctx) return; const t = this.ctx.currentTime; [0, 0.28].forEach(dt => { this.noise(t + dt, 0.12, 0.6, 500); this.tone(95, t + dt, 0.4, 'sine', 0.7, this.sfx, 0.003); }); },
    sting() {
      if (!this.ctx) return; const t = this.ctx.currentTime;
      this.tone(55, t, 2.4, 'sine', 0.6, this.sfx, 0.01);
      [0, 3, 7, 12].forEach((iv, i) => { const f = 220 * Math.pow(2, iv / 12); this.tone(f, t + 0.05, 2.2, 'sawtooth', 0.05, this.sfx, 0.02); });
      this.tone(110, t + 0.9, 2.0, 'triangle', 0.18, this.sfx, 0.02);
      this.noise(t, 0.6, 0.25, 2500);
    },
    whoosh() { if (!this.ctx) return; this.noise(this.ctx.currentTime, 0.5, 0.12, 800); }
  };

  /* ---------------- video crossfade ---------------- */
  function frontVideo() { return S.front === 'A' ? els.vA : els.vB; }
  function backVideo() { return S.front === 'A' ? els.vB : els.vA; }
  function showVideo(src, poster, loop) {
    const cur = frontVideo();
    const wantLoop = loop !== false;
    if (cur.dataset.src === src && (wantLoop || !cur.ended)) { if (!S.paused) cur.play().catch(() => {}); return; }
    const nxt = backVideo();
    nxt.dataset.src = src;
    if (poster) nxt.poster = poster;
    nxt.src = src; nxt.muted = true; nxt.loop = wantLoop;
    if (wantLoop) nxt.setAttribute('loop', ''); else nxt.removeAttribute('loop');
    try { nxt.currentTime = 0; } catch (e) {}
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
    [['legal', 'Legal'], ['leverage', 'Leverage'], ['payback', 'Payback']].forEach(([k, n]) => {
      $('m' + n).style.width = S.meters[k] + '%';
      $('v' + n).textContent = S.meters[k];
    });
  }
  function resetMeters() {
    const s = (S.ep && S.ep.startMeters) || { legal: 50, leverage: 40, payback: 10 };
    S.meters = { legal: s.legal, leverage: s.leverage, payback: s.payback };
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
    $('chapterKicker').textContent = (parts.length > 1 ? parts[0] : 'DEED & DESIST').toUpperCase();
    $('chapterName').textContent = (parts.length > 1 ? parts.slice(1).join(':') : scene.chapter || '').trim();
    els.chapterCard.classList.add('show');
    clearTimeout(chapterTimer);
    chapterTimer = setTimeout(() => els.chapterCard.classList.remove('show'), 4200);
  }

  /* ---------------- episode flow ---------------- */
  function posterFor(scene) { return scene.video ? scene.video.replace(/\.mp4$/, '.jpg') : (S.ep.poster || ''); }
  function posterOf(src) { return src ? src.replace(/\.mp4$/, '.jpg') : ((S.ep && S.ep.poster) || ''); }
  function clipsOf(scene) {
    if (scene.clips && scene.clips.length) return scene.clips.slice();
    if (scene.video) return [scene.video];
    return [];
  }
  function isStraight(ep) { return !!ep && (ep.format === 'straight-through' || !ep.scenes.some(s => s.choice)); }
  function isMultiShot(scene) { return !!(scene && scene.clips && scene.clips.length > 1); }

  /* multi-shot acts: each distinct shot plays once, then the next; never loop, never repeat back-to-back */
  function startShots(scene) {
    const clips = clipsOf(scene);
    if (!isMultiShot(scene)) {
      S.shots = clips; S.shot = 0;
      showVideo(scene.video, posterFor(scene), true);
      S.lastClip = scene.video;
      S.shotLog.push({ act: S.idx, clip: scene.video });
      return;
    }
    S.shots = clips;
    S.shot = 0;
    if (S.lastClip && S.shots[0] === S.lastClip && S.shots.length > 1) {
      const swap = S.shots[1]; S.shots[1] = S.shots[0]; S.shots[0] = swap;
    }
    showVideo(S.shots[0], posterOf(S.shots[0]), false);
    S.lastClip = S.shots[0];
    S.shotLog.push({ act: S.idx, clip: S.shots[0] });
  }
  function holdLastFrame() { try { frontVideo().pause(); } catch (e) {} }
  function advanceShot() {
    if (S.phase !== 'scene' && S.phase !== 'choice' && S.phase !== 'reaction') return;
    if (S.paused) return;
    const sc = S.ep.scenes[S.idx];
    if (!isMultiShot(sc)) return;
    if (S.shot + 1 < S.shots.length) {
      let next = S.shot + 1;
      if (S.shots[next] === S.lastClip) {
        const alt = S.shots.findIndex((c, i) => i > S.shot && c !== S.lastClip);
        if (alt < 0) { holdLastFrame(); return; }
        next = alt;
      }
      S.shot = next;
      showVideo(S.shots[S.shot], posterOf(S.shots[S.shot]), false);
      S.lastClip = S.shots[S.shot];
      S.shotLog.push({ act: S.idx, clip: S.shots[S.shot] });
      preloadNext();
    } else holdLastFrame();
  }
  function setSpeakerBadge() {
    const el = $('speakerBadge'); if (!el) return;
    const name = S.ep && S.ep.narrator;
    if (name) { el.textContent = 'NARRATED BY ' + String(name).toUpperCase(); el.classList.remove('hidden'); }
    else el.classList.add('hidden');
  }

  function startEpisode(ep, mode) {
    S.ep = ep; S.straight = isStraight(ep); S.mode = S.straight ? 'watch' : (mode || 'play'); S.idx = 0; S.started = true; S.paused = false;
    S.shotLog = []; S.lastClip = null;
    resetMeters();
    els.launch.classList.add('hidden'); els.player.classList.remove('hidden');
    closeArchive();
    els.stage.classList.toggle('watch', S.mode === 'watch');
    els.stage.classList.toggle('straight', S.straight);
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
    startShots(sc);
    setSpeakerBadge();
    showChapter(sc);
    Sound.whoosh();
    playAudio(sc.audio, sc.narration);
    renderProgress();
    preloadNext();
  }
  function preloadNext() {
    const nx = S.ep.scenes[S.idx + 1];
    if (S.shot + 1 < S.shots.length) { const l = document.createElement('link'); l.rel = 'preload'; l.as = 'video'; l.href = S.shots[S.shot + 1]; document.head.appendChild(l); }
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
      b.innerHTML = '<span class="style">' + esc(o.style.toUpperCase()) + '</span><span class="label">' + esc(o.label) + '</span><span class="num">MOVE ' + (k + 1) + '</span>';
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
    ['legal', 'leverage', 'payback'].forEach(m => { S.meters[m] = clamp(S.meters[m] + (dm[m] || 0)); });
    S.picks.push({ idx: S.idx, k, id: o.id, style: o.style });
    renderMeters();
    els.choiceLayer.classList.add('hidden');
    els.stage.classList.remove('choosing');
    Sound.stamp();
    S.phase = 'reaction'; S.reactionPick = o;
    const tag = $('reactionTag'); tag.textContent = 'YOUR MOVE · ' + o.style.toUpperCase(); tag.classList.remove('hidden');
    playAudio(o.reactionAudio, o.reaction);
  }
  function afterReaction() { $('reactionTag').classList.add('hidden'); advance(); }

  /* ---------------- verdict ---------------- */
  function gradeFor() {
    const choices = S.ep.scenes.map((s, i) => ({ s, i })).filter(x => x.s.choice);
    const value = (o) => { const m = o.meters || {}; return (m.legal || 0) + (m.leverage || 0) + (m.payback || 0); };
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
    S: 'Flawless counsel. Every move landed.',
    A: 'Sharp work. The paperwork never stood a chance.',
    B: 'Solid, with a little drama left on the table.',
    C: 'Messy, but the deed was still on your side.'
  };
  function showVerdict() {
    S.phase = 'verdict';
    els.audio.pause();
    els.stage.classList.add('ended');
    els.chapterCard.classList.remove('show');
    els.captions.textContent = '';
    const v = S.ep.verdict || {};
    $('verdictHeadline').textContent = v.headline || 'CASE CLOSED';
    $('verdictSummary').textContent = v.summary || '';
    if (S.straight) {
      holdLastFrame();
      $('gradeRow').classList.add('hidden');
      $('verdictMeters').textContent = '';
      Sound.gavel(); setTimeout(() => Sound.sting(), 650);
    } else if (S.mode === 'play') {
      const g = gradeFor();
      $('gradeRow').classList.remove('hidden');
      $('gradeLetter').textContent = g.grade;
      $('gradeTitle').textContent = 'PAYBACK GRADE';
      $('gradeDetail').textContent = GRADE_TEXT[g.grade] + ' (' + S.picks.length + ' moves made)';
      $('verdictMeters').textContent = '';
      [['LEGAL STANDING', 'legal'], ['LEVERAGE', 'leverage'], ['PAYBACK', 'payback']].forEach(([n, k]) => {
        const s = document.createElement('span'); s.textContent = n + ' ' + S.meters[k]; $('verdictMeters').appendChild(s);
      });
      recordResult(S.ep.id, { grade: g.grade, meters: Object.assign({}, S.meters), picks: S.picks.map(p => p.id), at: Date.now() });
      Sound.gavel(); setTimeout(() => Sound.sting(), 650);
    } else {
      $('gradeRow').classList.add('hidden');
      $('verdictMeters').textContent = 'WATCH MODE · Play the episode to make your own moves and earn a grade.';
      Sound.sting();
    }
    $('verdictKicker').textContent = editionLabel(S.ep) + ' · EPISODE ' + (S.ep.episodeNumber || '');
    els.verdict.classList.remove('hidden');
    $('progressFill').style.width = '100%';
    $('btnReplay').focus({ preventScroll: true });
  }

  /* ---------------- controls ---------------- */
  function togglePause() {
    if (S.phase !== 'scene' && S.phase !== 'reaction') return;
    const a = els.audio;
    if (S.paused) { S.paused = false; a.play().catch(() => {}); const v = frontVideo(); if (!v.ended) v.play().catch(() => {}); $('pausedFlag').classList.add('hidden'); $('btnPause').textContent = '❚❚'; }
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
    if (!S.ep || S.mode === mode || S.straight) return;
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
      item.innerHTML = '<img alt="" src="' + esc(ep.poster || '') + '"><div><div class="eb">' + esc(editionLabel(ep)) + ' · EP ' + (ep.episodeNumber || '') + (S.featured && ep.id === S.featured.id ? ' · NOW SHOWING' : '') + '</div><h3>' + esc(ep.title) + '</h3><p class="tg">' + esc(ep.tagline || '') + '</p><div class="row"><button class="mini primary" data-act="play">▶ PLAY</button><button class="mini" data-act="watch">◉ WATCH</button>' + (best ? '<span class="best">BEST GRADE ' + esc(best.grade) + '</span>' : '') + '</div></div>';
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
    $('featureBadge').textContent = editionLabel(ep) + ' · EPISODE ' + (ep.episodeNumber || '');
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
    $('btnArchive').addEventListener('click', openArchive);
    $('btnArchiveEnd').addEventListener('click', openArchive);
    $('btnArchiveClose').addEventListener('click', closeArchive);
    els.scrim.addEventListener('click', closeArchive);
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
      if (archiveOpen()) { if (k === 'Escape' || k === 'Backspace') { closeArchive(); e.preventDefault(); } return; }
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
    [els.vA, els.vB].forEach(v => { v.addEventListener('ended', () => { if (v === frontVideo()) advanceShot(); }); });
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

  /* ---------------- boot ---------------- */
  async function boot() {
    bindUI();
    const st = loadStore();
    if (st.captions === false) setCaptions(false);
    try {
      const r = await fetch('episodes.json', { cache: 'no-cache' });
      S.manifest = await r.json();
    } catch (e) { S.manifest = { episodes: [] }; }
    S.episodes = sortEpisodes(S.manifest.episodes || []);
    renderLaunch();
    requestAnimationFrame(pollPad);
    const coarse = matchMedia('(pointer: coarse)').matches;
    $('choiceHint').textContent = coarse ? 'Tap a move' : 'Click a move · keys 1 2 3 · gamepad X Y B';
    const qep = params.get('ep');
    if (qep) { const ep = S.episodes.find(e => e.id === qep); if (ep) { S.featured = ep; $('featureBadge').textContent = editionLabel(ep) + ' · EPISODE ' + (ep.episodeNumber || ''); $('featureTitle').textContent = ep.title; $('featureTag').textContent = ep.tagline || ''; $('featureCast').textContent = (ep.cast || []).map(c => c.name).join(' · '); if (ep.poster) $('launchBg').style.backgroundImage = 'url("' + ep.poster + '")'; } }
    window.DD = {
      state: S, easternNow, pickFeatured, startEpisode, choose, setMode, gradeFor, clipsOf, isStraight,
      jumpTo(i) { playScene(i); }, finishScene() { els.audio.pause(); onAudioEnded(); },
      seekEnd() { const a = els.audio; if (a.duration && isFinite(a.duration)) a.currentTime = Math.max(0, a.duration - 0.15); }
    };
    document.body.dataset.ready = '1';
  }
  boot();
})();
