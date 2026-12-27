/* STRAIGHT FACE NEWS — simulated comedy newscast engine */
(function () {
  'use strict';
  const NEWS = window.SFN_NEWS;
  const $ = (id) => document.getElementById(id);
  const stage = $('stage'), slate = $('slate');
  const vids = [$('vA'), $('vB')];
  let front = 0;
  const pip = $('pip'), vPipL = $('vPipL'), vPipR = $('vPipR');

  // ---------- flatten script ----------
  const lines = [];
  NEWS.segments.forEach((seg, si) => seg.lines.forEach((ln, li) => lines.push(Object.assign({ si, li, segId: seg.id }, ln))));
  const segStart = NEWS.segments.map((s) => lines.findIndex((l) => l.segId === s.id));

  const state = { idx: -1, playing: false, started: false, muted: false, volume: 0.85, cc: true, laugh: false, lineToken: 0, timer: null };

  // ---------- audio engine ----------
  let AC = null, master = null, bedGain = null, voiceBus = null;
  function initAudio() {
    if (AC) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    AC = new Ctx();
    master = AC.createGain(); master.gain.value = state.volume; master.connect(AC.destination);
    voiceBus = AC.createGain(); voiceBus.gain.value = 1.0; voiceBus.connect(master);
    bedGain = AC.createGain(); bedGain.gain.value = 0.0; bedGain.connect(master);
    startBed();
  }
  function tone(freq, t0, dur, type, gain, dest) {
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(dest || master); o.start(t0); o.stop(t0 + dur + 0.05);
    return o;
  }
  function noiseBurst(t0, dur, gain, f0, f1) {
    const len = Math.floor(AC.sampleRate * dur);
    const buf = AC.createBuffer(1, len, AC.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = AC.createBufferSource(); src.buffer = buf;
    const bp = AC.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(f0, t0); bp.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    const g = AC.createGain(); g.gain.value = gain;
    src.connect(bp); bp.connect(g); g.connect(master); src.start(t0);
  }
  const stings = {
    open() { // original news fanfare: brass-like stacked hits + timpani
      const t = AC.currentTime + 0.05;
      const seq = [[0, 392], [0.18, 523.25], [0.36, 659.25], [0.62, 783.99]];
      seq.forEach(([dt, f], i) => {
        const last = i === seq.length - 1, dur = last ? 1.6 : 0.22;
        [1, 1.5, 2].forEach((m, k) => tone(f * m, t + dt, dur, k ? 'sawtooth' : 'square', k ? 0.05 : 0.09));
      });
      tone(98, t + 0.62, 1.4, 'sine', 0.35);
      noiseBurst(t + 0.6, 0.5, 0.12, 3000, 400);
      [0.9, 1.05, 1.2].forEach((dt) => tone(1046.5, t + dt, 0.12, 'triangle', 0.06));
    },
    alert() { // breaking-news chime: three bright descending pairs
      const t = AC.currentTime + 0.02;
      [0, 0.28, 0.56].forEach((dt) => { tone(1318.5, t + dt, 0.25, 'triangle', 0.12); tone(987.77, t + dt + 0.12, 0.3, 'triangle', 0.12); });
    },
    whoosh() { // satellite handoff
      const t = AC.currentTime + 0.02;
      noiseBurst(t, 0.7, 0.22, 300, 5000);
      noiseBurst(t + 0.35, 0.6, 0.15, 5000, 250);
      tone(1760, t + 0.55, 0.18, 'sine', 0.06);
    },
    laugh() {
      const t = AC.currentTime + 0.02;
      for (let i = 0; i < 9; i++) {
        const dt = i * 0.13 + Math.random() * 0.05;
        const f = 220 + Math.random() * 260;
        const o = tone(f, t + dt, 0.11, 'sawtooth', 0.035);
        o.frequency.exponentialRampToValueAtTime(f * 0.7, t + dt + 0.11);
      }
    },
    end() {
      const t = AC.currentTime + 0.02;
      [[0, 659.25], [0.16, 523.25], [0.32, 392]].forEach(([dt, f]) => { tone(f, t + dt, 0.5, 'square', 0.06); tone(f * 1.5, t + dt, 0.5, 'sawtooth', 0.03); });
    }
  };
  function sting(name) { if (!AC || state.muted || !stings[name]) return; try { stings[name](); } catch (e) {} }
  function startBed() { // subtle newsroom pulse bed
    const t = AC.currentTime;
    [55, 82.5, 110.3].forEach((f, i) => {
      const o = AC.createOscillator(); o.type = i === 2 ? 'triangle' : 'sine'; o.frequency.value = f;
      const g = AC.createGain(); g.gain.value = i === 2 ? 0.25 : 0.5;
      o.connect(g); g.connect(bedGain); o.start(t);
    });
    const lfo = AC.createOscillator(); lfo.frequency.value = 1.9; // heartbeat-ish pulse
    const lg = AC.createGain(); lg.gain.value = 0.35;
    lfo.connect(lg); lg.connect(bedGain.gain); lfo.start(t);
  }
  function setBed(on) { if (bedGain) bedGain.gain.setTargetAtTime(on ? 0.035 : 0.0, AC.currentTime, 0.4); }
  function applyVolume() { if (master) master.gain.setTargetAtTime(state.muted ? 0 : state.volume, AC.currentTime, 0.02); }

  // voice playback
  const voiceEl = new Audio(); voiceEl.preload = 'auto';
  let voiceSrcNode = null;
  function hookVoice() {
    if (!AC || voiceSrcNode) return;
    try { voiceSrcNode = AC.createMediaElementSource(voiceEl); voiceSrcNode.connect(voiceBus); } catch (e) { voiceSrcNode = null; }
  }
  function stopVoice() {
    try { voiceEl.pause(); } catch (e) {}
    if (window.speechSynthesis) { try { speechSynthesis.cancel(); } catch (e) {} }
  }

  // ---------- video switching ----------
  const loaded = {};
  function srcOf(name) { return 'media/' + name + '.mp4'; }
  function showShot(line) {
    const isPip = !!line.pip;
    pip.classList.toggle('hidden', !isPip);
    if (isPip) {
      vids.forEach((v) => v.classList.remove('show'));
      if (vPipL.dataset.clip !== 'studio-two') { vPipL.src = srcOf('studio-two'); vPipL.dataset.clip = 'studio-two'; }
      if (vPipR.dataset.clip !== line.pip) { vPipR.src = srcOf(line.pip); vPipR.dataset.clip = line.pip; }
      vPipL.play().catch(() => {}); vPipR.play().catch(() => {});
      $('pipLoc').textContent = line.remote || 'LIVE';
    } else {
      const clip = line.broll || line.shot;
      const cur = vids[front];
      if (cur.dataset.clip !== clip) {
        const nxt = vids[1 - front];
        if (nxt.dataset.clip !== clip) { nxt.src = srcOf(clip); nxt.dataset.clip = clip; }
        const swap = () => { nxt.classList.add('show'); cur.classList.remove('show'); front = 1 - front; };
        if (nxt.readyState >= 2) swap(); else { nxt.addEventListener('loadeddata', swap, { once: true }); nxt.addEventListener('error', swap, { once: true }); }
        nxt.play().catch(() => {});
      } else {
        cur.classList.add('show'); vids[1 - front].classList.remove('show');
        cur.play().catch(() => {});
      }
    }
    const remote = $('remote');
    const isRemote = /^reporter-/.test(line.shot) && !line.broll && !isPip;
    remote.classList.toggle('hidden', !isRemote);
    if (isRemote) $('remoteLoc').textContent = ' · ' + (line.remote || '');
  }
  function preloadAll() { /* clips load on first use; the studio shot is already loaded */ }

  // ---------- graphics ----------
  let lastChyron = '';
  function setLower(line) {
    const key = line.chyron + '|' + line.sub;
    if (key === lastChyron) return;
    lastChyron = key;
    const lower = $('lower');
    lower.style.animation = 'none'; void lower.offsetWidth; lower.style.animation = '';
    $('chyron').textContent = line.chyron || '';
    $('subchyron').textContent = line.sub || '';
    lower.querySelectorAll('.lt-main,.lt-sub').forEach((el) => { el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; });
  }
  function setCaption(line, text) {
    const c = NEWS.cast[line.sp];
    $('ccSpeaker').textContent = c ? c.name.split(' ')[0] + ':' : '';
    $('ccText').textContent = text;
  }
  function updateSegUI() {
    const ln = lines[state.idx]; if (!ln) return;
    const seg = NEWS.segments[ln.si];
    $('segchip').textContent = seg.label;
    document.querySelectorAll('.story').forEach((b, i) => b.classList.toggle('on', i === ln.si));
    const on = document.querySelector('.story.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  function buildStories() {
    const box = $('stories');
    NEWS.segments.forEach((s, i) => {
      const b = document.createElement('button'); b.className = 'story'; b.textContent = s.label; b.setAttribute('role', 'tab');
      b.addEventListener('click', () => { if (!state.started) tuneIn(); jumpSegment(i); });
      box.appendChild(b);
    });
  }

  // clock (Eastern Time)
  function tickClock() {
    const now = new Date();
    const t = now.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit', second: '2-digit' });
    $('clock').textContent = t + ' ET';
    $('tickTime').textContent = now.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }) + ' ET';
  }
  setInterval(tickClock, 1000); tickClock();

  // ---------- live feed ----------
  const live = { headlines: NEWS.tickerFallback.slice(), source: 'broadcast rundown (offline fallback)', updated: null, ok: false };
  const FEEDS = [
    { name: 'Google News top stories', url: 'https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent('https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en') },
    { name: 'world news feed', url: 'https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent('https://feeds.bbci.co.uk/news/world/rss.xml') }
  ];
  function cleanHeadline(t) {
    t = String(t || '').replace(/\s+/g, ' ').trim();
    t = t.replace(/\s+-\s+[^-]{2,40}$/, ''); // strip trailing " - Source"
    return t;
  }
  async function fetchJSON(url, ms) {
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), ms || 9000);
    try { const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
    finally { clearTimeout(to); }
  }
  async function refreshLive(manual) {
    $('feedStatus').textContent = 'Refreshing live feed…';
    for (const f of FEEDS) {
      try {
        const d = await fetchJSON(f.url);
        const items = (d.items || []).map((i) => cleanHeadline(i.title)).filter((t) => t.length > 12);
        if (d.status === 'ok' && items.length >= 3) {
          live.headlines = items.slice(0, 15); live.source = f.name; live.updated = new Date(); live.ok = true;
          renderTicker(); updateFeedStatus();
          return true;
        }
      } catch (e) { /* try next */ }
    }
    try { // tech wire fallback
      const ids = await fetchJSON('https://hacker-news.firebaseio.com/v0/topstories.json');
      const picks = await Promise.all(ids.slice(0, 10).map((id) => fetchJSON('https://hacker-news.firebaseio.com/v0/item/' + id).catch(() => null)));
      const items = picks.filter(Boolean).map((p) => cleanHeadline(p.title)).filter(Boolean);
      if (items.length >= 3) { live.headlines = items; live.source = 'tech headlines wire'; live.updated = new Date(); live.ok = true; renderTicker(); updateFeedStatus(); return true; }
    } catch (e) {}
    live.ok = false; updateFeedStatus(); renderTicker();
    return false;
  }
  function updateFeedStatus() {
    const when = live.updated ? live.updated.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }) + ' ET' : '';
    $('feedStatus').textContent = live.ok ? ('Live wire: ' + live.headlines.length + ' headlines from ' + live.source + ' · updated ' + when) : 'Live wire offline · showing the broadcast rundown';
    $('tickLabel').textContent = live.ok ? 'LIVE WIRE' : 'BREAKING';
  }
  function renderTicker() {
    const track = $('tickTrack');
    const items = live.headlines.concat(NEWS.tickerFallback.slice(0, 3));
    const html = items.map((h) => '<span>' + escapeHTML(h) + '</span><span class="sep">◆</span>').join('');
    track.innerHTML = html + html;
    const secs = Math.max(40, items.join(' ').length * 0.16);
    track.style.animationDuration = secs + 's';
  }
  function escapeHTML(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  setInterval(() => refreshLive(false), 5 * 60 * 1000);

  // live wire slot text
  let wireOffset = 0;
  function liveLineText(line) {
    const h = live.headlines[(line.liveSlot + wireOffset) % live.headlines.length];
    const intros = ['This just in: ', 'Also on the wire: ', 'And in other news: '];
    const tags = ['', ' No comment from us. The headline is doing plenty.', ' We checked. It still says that.', ' Developing, like everything else.'];
    return intros[line.liveSlot % intros.length] + h + '.' + (line.liveSlot === 2 ? tags[1 + (wireOffset % 3)] : '');
  }

  // ---------- playback sequencer ----------
  function estimateMs(text) { return Math.max(2500, text.split(/\s+/).length * 360 + 900); }
  function speakSynth(text, sp, token, done) {
    if (!window.speechSynthesis || state.muted) { state.timer = setTimeout(done, estimateMs(text)); return; }
    try {
      const u = new SpeechSynthesisUtterance(text);
      const voices = speechSynthesis.getVoices() || [];
      const female = sp === 'vivian' || sp === 'tessa';
      const pref = voices.filter((v) => /^en/i.test(v.lang));
      const pick = pref.find((v) => female ? /female|samantha|aria|jenny|zira|karen|victoria/i.test(v.name) : /male|daniel|guy|david|alex|fred/i.test(v.name)) || pref[0];
      if (pick) u.voice = pick;
      u.pitch = female ? 1.1 : 0.9; u.rate = 1.0;
      let finished = false;
      const startedAt = performance.now();
      const minMs = estimateMs(text) * 0.6;
      const fin = () => { if (finished) return; finished = true; clearTimeout(guard); const left = minMs - (performance.now() - startedAt); if (left > 0) state.timer = setTimeout(done, left); else done(); };
      u.onend = fin; u.onerror = fin;
      const guard = setTimeout(fin, estimateMs(text) * 2.2);
      speechSynthesis.speak(u);
    } catch (e) { state.timer = setTimeout(done, estimateMs(text)); }
  }
  function playLine(i) {
    clearTimeout(state.timer); stopVoice();
    if (i >= lines.length) { wireOffset += 3; i = 0; sting('end'); }
    if (i < 0) i = lines.length - 1;
    state.idx = i;
    const token = ++state.lineToken;
    const line = lines[i];
    const isLive = typeof line.liveSlot === 'number';
    const text = isLive ? liveLineText(line) : line.text;
    showShot(line); setLower(line); setCaption(line, text); updateSegUI();
    if (line.sting) sting(line.sting);
    if (!state.playing) return;
    const done = () => { if (token !== state.lineToken || !state.playing) return; state.timer = setTimeout(() => { if (token === state.lineToken) playLine(i + 1); }, 420); };
    if (line.audio) {
      voiceEl.src = line.audio; hookVoice();
      voiceEl.muted = false; voiceEl.volume = 1;
      voiceEl.onended = done;
      voiceEl.onerror = () => { state.timer = setTimeout(done, estimateMs(text)); };
      const p = voiceEl.play();
      if (p && p.catch) p.catch(() => { state.timer = setTimeout(done, estimateMs(text)); });
    } else {
      speakSynth(text, line.sp, token, done);
    }
    if (state.laugh && /[!?]\s*$/.test(text) === false && Math.random() < 0.35) setTimeout(() => { if (token === state.lineToken) sting('laugh'); }, Math.min(6000, estimateMs(text) - 500));
  }
  function jumpSegment(si) {
    state.playing = true; updatePlayBtn();
    playLine(segStart[si]);
  }
  function setPaused(p) {
    state.playing = !p;
    $('paused').classList.toggle('hidden', !p);
    updatePlayBtn();
    if (p) {
      clearTimeout(state.timer); state.lineToken++;
      try { voiceEl.pause(); } catch (e) {}
      if (window.speechSynthesis) try { speechSynthesis.pause(); } catch (e) {}
      vids.forEach((v) => v.pause()); vPipL.pause(); vPipR.pause();
      setBed(false);
    } else {
      vids.forEach((v) => v.play().catch(() => {})); vPipL.play().catch(() => {}); vPipR.play().catch(() => {});
      setBed(true);
      if (voiceEl.src && voiceEl.paused && !voiceEl.ended && lines[state.idx] && lines[state.idx].audio) {
        const token = ++state.lineToken;
        voiceEl.onended = () => { if (token === state.lineToken && state.playing) state.timer = setTimeout(() => playLine(state.idx + 1), 420); };
        voiceEl.play().catch(() => {});
      } else playLine(state.idx < 0 ? 0 : state.idx);
    }
  }
  function updatePlayBtn() { const b = $('btnPlay'); b.textContent = state.playing ? '❚❚' : '▶'; b.setAttribute('aria-label', state.playing ? 'Pause' : 'Play'); }

  function tuneIn() {
    if (state.started) return;
    state.started = true;
    initAudio();
    if (AC && AC.state === 'suspended') AC.resume().catch(() => {});
    hookVoice();
    slate.classList.add('gone');
    setTimeout(() => { slate.style.display = 'none'; }, 700);
    preloadAll();
    setBed(true);
    state.playing = true;
    playLine(0);
    updatePlayBtn();
  }

  // ---------- controls ----------
  $('tuneIn').addEventListener('click', tuneIn);
  slate.addEventListener('click', (e) => { if (e.target === slate || e.target.closest('.slate-inner')) tuneIn(); });
  $('btnPlay').addEventListener('click', () => { if (!state.started) return tuneIn(); setPaused(state.playing); });
  $('btnNext').addEventListener('click', () => { if (!state.started) tuneIn(); const ln = lines[state.idx]; jumpSegment(((ln ? ln.si : -1) + 1) % NEWS.segments.length); });
  $('btnPrev').addEventListener('click', () => { if (!state.started) tuneIn(); const ln = lines[state.idx]; jumpSegment(((ln ? ln.si : 0) - 1 + NEWS.segments.length) % NEWS.segments.length); });
  $('btnCC').addEventListener('click', toggleCC);
  function toggleCC() { state.cc = !state.cc; $('cc').classList.toggle('off', !state.cc); $('btnCC').classList.toggle('on', state.cc); }
  $('btnLaugh').addEventListener('click', () => { state.laugh = !state.laugh; $('btnLaugh').classList.toggle('on', state.laugh); if (state.laugh) sting('laugh'); });
  $('btnRefresh').addEventListener('click', () => { refreshLive(true); sting('alert'); });
  $('btnMute').addEventListener('click', toggleMute);
  function toggleMute() { state.muted = !state.muted; $('btnMute').textContent = state.muted ? '🔇' : '🔊'; applyVolume(); if (state.muted && window.speechSynthesis) try { speechSynthesis.cancel(); } catch (e) {} }
  $('vol').addEventListener('input', (e) => { state.volume = (+e.target.value) / 100; if (state.muted && state.volume > 0) toggleMute(); applyVolume(); });
  stage.addEventListener('click', () => { if (state.started) setPaused(state.playing); });

  window.addEventListener('keydown', (e) => {
    if (e.target && /INPUT/.test(e.target.tagName) && e.key !== ' ') return;
    const k = e.key;
    if (!state.started) { if (k === ' ' || k === 'Enter') { e.preventDefault(); tuneIn(); } return; }
    if (k === ' ' || k === 'Enter' || k === 'k') { e.preventDefault(); setPaused(state.playing); }
    else if (k === 'ArrowRight' || k === 'n') $('btnNext').click();
    else if (k === 'ArrowLeft' || k === 'p') $('btnPrev').click();
    else if (k === 'c' || k === 'C') toggleCC();
    else if (k === 'm' || k === 'M') toggleMute();
    else if (k === 'r' || k === 'R') $('btnRefresh').click();
    else if (k === 'l' || k === 'L') $('btnLaugh').click();
    else if (/^[1-8]$/.test(k)) jumpSegment(+k - 1);
  });

  // gamepad
  const padPrev = {};
  function pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp) continue;
      gp.buttons.forEach((b, bi) => {
        const key = gp.index + ':' + bi, down = b.pressed || b.value > 0.5;
        if (down && !padPrev[key]) {
          if (!state.started) { if (bi === 0 || bi === 9) tuneIn(); }
          else if (bi === 0 || bi === 9) setPaused(state.playing);
          else if (bi === 5 || bi === 15) $('btnNext').click();
          else if (bi === 4 || bi === 14) $('btnPrev').click();
          else if (bi === 2) toggleCC();
          else if (bi === 3) $('btnRefresh').click();
          else if (bi === 1) toggleMute();
        }
        padPrev[key] = down;
      });
    }
    requestAnimationFrame(pollPad);
  }
  requestAnimationFrame(pollPad);

  document.addEventListener('visibilitychange', () => { if (document.hidden && state.started && state.playing) setPaused(true); });

  // ---------- boot ----------
  buildStories();
  renderTicker();
  updateFeedStatus();
  refreshLive(false);
  vids[0].src = srcOf('studio-two'); vids[0].dataset.clip = 'studio-two';
  $('slateDate').textContent = new Date().toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) + ' · Live from the desk';
  window.SFN = { state, lines, live, jumpSegment, refreshLive, NEWS, playLine };
})();
