/* STRAIGHT FACE NEWS — daily data-driven comedy video newscast */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const stage = $('stage'), slate = $('slate');
  const vids = [$('vA'), $('vB')];
  vids.forEach((v) => { v.loop = false; });
  let front = 0;
  const pip = $('pip'), vPipL = $('vPipL'), vPipR = $('vPipR');
  vPipL.loop = false; vPipR.loop = false;

  const state = {
    idx: -1,
    playing: false,
    started: false,
    muted: false,
    volume: 0.85,
    cc: true,
    laugh: false,
    lineToken: 0,
    timer: null,
    shotTimers: [],
    currentClip: '',
    episodeId: '',
    ready: false,
  };

  let manifest = null;
  let episode = null;
  let lines = [];
  let segStart = [];

  // ---------- audio engine ----------
  let AC = null, master = null, bedGain = null, voiceBus = null;
  const voiceEl = new Audio();
  voiceEl.crossOrigin = 'anonymous';
  voiceEl.preload = 'auto';
  let voiceHooked = false;

  function initAudio() {
    if (AC) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    AC = new Ctx();
    master = AC.createGain(); master.gain.value = state.muted ? 0 : state.volume; master.connect(AC.destination);
    voiceBus = AC.createGain(); voiceBus.gain.value = 1.0; voiceBus.connect(master);
    bedGain = AC.createGain(); bedGain.gain.value = 0.0; bedGain.connect(master);
    startBed();
  }
  function hookVoice() {
    if (voiceHooked || !AC) return;
    try {
      const src = AC.createMediaElementSource(voiceEl);
      src.connect(voiceBus);
      voiceHooked = true;
    } catch (e) {}
  }
  function applyVolume() {
    const v = state.muted ? 0 : state.volume;
    if (master && AC) master.gain.setTargetAtTime(v, AC.currentTime, 0.03);
    voiceEl.volume = voiceHooked ? 1 : v;
    voiceEl.muted = state.muted && !voiceHooked;
  }
  function startBed() {
    // subtle low newsroom room-tone pulse
    if (!AC) return;
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = 'sine'; o.frequency.value = 65.41;
    g.gain.value = 0.018;
    o.connect(g); g.connect(bedGain); o.start();
  }
  function setBed(on) {
    if (!bedGain || !AC) return;
    bedGain.gain.setTargetAtTime(on ? 0.25 : 0.0, AC.currentTime, 0.15);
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
  // Restrained, warm studio audience chuckle (filtered pink-noise swell, no harsh beeps)
  function playSoftStudioLaugh() {
    if (!AC || state.muted) return;
    const dur = 1.15;
    const len = Math.floor(AC.sampleRate * dur);
    const buf = AC.createBuffer(1, len, AC.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      const env = Math.sin(Math.PI * Math.pow(t, 0.7)) * (0.72 + 0.28 * Math.sin(t * Math.PI * 7.5));
      d[i] = (b0 + b1 + b2) * env;
    }
    const src = AC.createBufferSource(); src.buffer = buf;
    const bp = AC.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 760; bp.Q.value = 1.1;
    const g = AC.createGain(); g.gain.value = 0.14;
    src.connect(bp); bp.connect(g); g.connect(master);
    src.start(AC.currentTime + 0.02);
  }
  const stings = {
    open() {
      const t = AC.currentTime + 0.04;
      const seq = [[0, 392], [0.16, 523.25], [0.32, 659.25], [0.54, 783.99]];
      seq.forEach(([dt, f], i) => {
        const last = i === seq.length - 1, dur = last ? 1.3 : 0.2;
        [1, 1.5].forEach((m, k) => tone(f * m, t + dt, dur, k ? 'sawtooth' : 'triangle', k ? 0.04 : 0.08));
      });
      tone(98, t + 0.54, 1.1, 'sine', 0.26);
    },
    alert() {
      const t = AC.currentTime + 0.02;
      [0, 0.24].forEach((dt) => { tone(1174.66, t + dt, 0.2, 'triangle', 0.09); tone(880, t + dt + 0.1, 0.22, 'triangle', 0.09); });
    },
    whoosh() {
      const t = AC.currentTime + 0.02;
      noiseBurst(t, 0.5, 0.14, 300, 3600);
      tone(1567.98, t + 0.38, 0.14, 'sine', 0.05);
    },
    laugh() { playSoftStudioLaugh(); },
    end() {
      const t = AC.currentTime + 0.02;
      [[0, 783.99], [0.16, 659.25], [0.34, 523.25]].forEach(([dt, f], i) => tone(f, t + dt, i === 2 ? 1.2 : 0.2, 'triangle', 0.08));
    },
  };
  function sting(name) { if (AC && !state.muted && stings[name]) stings[name](); }
  function stopVoice() {
    try { voiceEl.pause(); voiceEl.onended = null; voiceEl.onerror = null; } catch (e) {}
  }
  function clearShotTimers() {
    state.shotTimers.forEach((id) => clearTimeout(id));
    state.shotTimers = [];
  }

  // ---------- video switcher (strict no-loop, no-repeat) ----------
  function srcOf(clipId) {
    if (!episode || !episode.media) return 'media/' + clipId + '.mp4';
    const m = episode.media[clipId];
    if (!m) return 'media/' + clipId + '.mp4';
    return typeof m === 'string' ? m : m.src;
  }
  function cutToClip(clipId) {
    if (!clipId) return;
    const nextIdx = 1 - front;
    const backV = vids[nextIdx], frontV = vids[front];
    const url = srcOf(clipId);
    backV.loop = false;
    if (backV.dataset.clip !== clipId) {
      backV.src = url;
      backV.dataset.clip = clipId;
    }
    try { backV.currentTime = 0; } catch (e) {}
    backV.play().catch(() => {});
    backV.classList.add('show');
    frontV.classList.remove('show');
    front = nextIdx;
    state.currentClip = clipId;
  }
  function scheduleShots(line, token) {
    clearShotTimers();
    pip.classList.add('hidden');
    const isRemote = !!line.remote;
    $('remote').classList.toggle('hidden', !isRemote);
    if (isRemote) $('remoteLoc').textContent = ' · ' + line.remote;

    const shots = (line.shots && line.shots.length) ? line.shots : [{ clip: line.clip || 'studio-two', dur: line.duration || 6 }];
    cutToClip(shots[0].clip);
    let elapsedMs = shots[0].dur * 1000;
    for (let s = 1; s < shots.length; s++) {
      const nextClip = shots[s].clip;
      const delay = Math.max(400, Math.round(elapsedMs));
      const tid = setTimeout(() => {
        if (token !== state.lineToken || !state.playing) return;
        cutToClip(nextClip);
      }, delay);
      state.shotTimers.push(tid);
      elapsedMs += shots[s].dur * 1000;
    }
  }

  // ---------- graphics ----------
  let lastChyron = '';
  function setLower(line) {
    const key = (line.chyron || '') + '|' + (line.sub || '');
    if (key === lastChyron) return;
    lastChyron = key;
    const lower = $('lower');
    lower.style.animation = 'none'; void lower.offsetWidth; lower.style.animation = '';
    $('chyron').textContent = line.chyron || '';
    $('subchyron').textContent = line.sub || '';
  }
  function setCaption(line) {
    const c = episode && episode.cast && episode.cast[line.sp];
    $('ccSpeaker').textContent = c ? c.name.split(' ')[0] + ':' : '';
    $('ccText').textContent = line.text || '';
  }
  function updateSegUI() {
    const ln = lines[state.idx]; if (!ln || !episode) return;
    const seg = episode.segments[ln.si];
    $('segchip').textContent = seg.chip || seg.label;
    document.querySelectorAll('#stories .story').forEach((b, i) => {
      b.classList.toggle('active', i === ln.si);
      b.setAttribute('aria-selected', i === ln.si ? 'true' : 'false');
    });
  }
  function buildStories() {
    const box = $('stories');
    box.innerHTML = '';
    if (!episode) return;
    episode.segments.forEach((s, i) => {
      const b = document.createElement('button');
      b.className = 'story';
      b.textContent = s.label;
      b.setAttribute('role', 'tab');
      b.addEventListener('click', () => { if (!state.started) tuneIn(); jumpSegment(i); });
      box.appendChild(b);
    });
  }

  // ---------- clock ----------
  function tickClock() {
    const now = new Date();
    const t = now.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit', second: '2-digit' });
    $('clock').textContent = t + ' ET';
    $('tickTime').textContent = now.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }) + ' ET';
  }
  setInterval(tickClock, 1000); tickClock();

  // ---------- ambient scrolling ticker only (no robotic spoken live wire) ----------
  const live = { headlines: [], source: 'daily broadcast rundown', updated: null, ok: false };
  const FEEDS = [
    { name: 'Google News top stories', url: 'https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent('https://news.google.com/rss?hl=en-US&gl=US&ceid=US:en') },
    { name: 'world news feed', url: 'https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent('https://feeds.bbci.co.uk/news/world/rss.xml') },
  ];
  function cleanHeadline(t) {
    return String(t || '').replace(/\s+/g, ' ').trim().replace(/\s+-\s+[^-]{2,40}$/, '');
  }
  async function fetchJSON(url, ms) {
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), ms || 7000);
    try {
      const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } finally { clearTimeout(to); }
  }
  async function refreshLive() {
    for (const f of FEEDS) {
      try {
        const d = await fetchJSON(f.url, 5000);
        const items = (d.items || []).map((i) => cleanHeadline(i.title)).filter((t) => t.length > 12);
        if (d.status === 'ok' && items.length >= 3) {
          live.headlines = items.slice(0, 12); live.source = f.name; live.updated = new Date(); live.ok = true;
          renderTicker(); updateFeedStatus();
          return true;
        }
      } catch (e) {}
    }
    live.ok = false; updateFeedStatus(); renderTicker();
    return false;
  }
  function updateFeedStatus() {
    if (!episode) return;
    const when = live.updated ? ' · ticker updated ' + live.updated.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }) + ' ET' : '';
    $('feedStatus').textContent = episode.date + ' · ' + (episode.title || episode.show) + (live.ok ? when : '');
    $('tickLabel').textContent = live.ok ? 'LIVE WIRE' : 'BREAKING';
  }
  function escapeHTML(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function renderTicker() {
    const track = $('tickTrack');
    const fallback = (episode && episode.tickerFallback) ? episode.tickerFallback : [];
    const items = live.headlines.length ? live.headlines.concat(fallback.slice(0, 3)) : fallback;
    if (!items.length) return;
    const html = items.map((h) => '<span>' + escapeHTML(h) + '</span><span class="sep">◆</span>').join('');
    track.innerHTML = html + html;
    track.style.animationDuration = Math.max(40, items.join(' ').length * 0.16) + 's';
  }

  // ---------- playback sequencer ----------
  function estimateMs(line) {
    if (line.duration) return Math.round(line.duration * 1000);
    return Math.max(2500, (line.text || '').split(/\s+/).length * 360 + 800);
  }
  function playLine(i) {
    clearTimeout(state.timer); clearShotTimers(); stopVoice();
    if (!lines.length) return;
    if (i >= lines.length) { i = 0; sting('end'); }
    if (i < 0) i = lines.length - 1;
    state.idx = i;
    const token = ++state.lineToken;
    const line = lines[i];

    scheduleShots(line, token);
    setLower(line);
    setCaption(line);
    updateSegUI();
    if (line.sting) sting(line.sting);
    if (!state.playing) return;

    const done = () => {
      if (token !== state.lineToken || !state.playing) return;
      if (state.laugh && line.punchline) sting('laugh');
      const pauseMs = line.punchline ? 380 : 240;
      state.timer = setTimeout(() => { if (token === state.lineToken) playLine(i + 1); }, pauseMs);
    };

    if (line.audio) {
      voiceEl.src = line.audio;
      hookVoice();
      applyVolume();
      voiceEl.onended = done;
      voiceEl.onerror = () => { state.timer = setTimeout(done, estimateMs(line)); };
      const p = voiceEl.play();
      if (p && p.catch) p.catch(() => { state.timer = setTimeout(done, estimateMs(line)); });
    } else {
      state.timer = setTimeout(done, estimateMs(line));
    }
  }
  function jumpSegment(si) {
    if (!segStart.length) return;
    const target = segStart[Math.max(0, Math.min(si, segStart.length - 1))];
    state.playing = true; updatePlayBtn();
    playLine(target);
  }
  function setPaused(p) {
    state.playing = !p;
    $('paused').classList.toggle('hidden', !p);
    updatePlayBtn();
    if (p) {
      clearTimeout(state.timer); clearShotTimers(); state.lineToken++;
      try { voiceEl.pause(); } catch (e) {}
      vids.forEach((v) => v.pause());
      setBed(false);
    } else {
      vids[front].play().catch(() => {});
      setBed(true);
      playLine(state.idx < 0 ? 0 : state.idx);
    }
  }
  function updatePlayBtn() {
    const b = $('btnPlay');
    b.textContent = state.playing ? '❚❚' : '▶';
    b.setAttribute('aria-label', state.playing ? 'Pause' : 'Play');
  }
  function tuneIn() {
    if (!state.ready) return;
    if (state.started) { if (!state.playing) setPaused(false); return; }
    state.started = true;
    initAudio();
    if (AC && AC.state === 'suspended') AC.resume().catch(() => {});
    hookVoice();
    slate.classList.add('gone');
    setTimeout(() => { slate.style.display = 'none'; }, 550);
    setBed(true);
    state.playing = true;
    playLine(0);
    updatePlayBtn();
  }

  // ---------- episode loading ----------
  function renderEpisodePickers() {
    if (!manifest) return;
    const sel = $('epSelect');
    sel.innerHTML = '';
    const pills = $('slateEps');
    pills.innerHTML = '';
    manifest.episodes.forEach((ep) => {
      const opt = document.createElement('option');
      opt.value = ep.id;
      opt.textContent = ep.id + (ep.id === manifest.latest ? ' (Latest)' : '');
      if (ep.id === state.episodeId) opt.selected = true;
      sel.appendChild(opt);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ep-pill' + (ep.id === state.episodeId ? ' active' : '');
      btn.textContent = ep.date.replace(/^[^,]+,\s*/, '') + (ep.id === manifest.latest ? ' · NEW' : '');
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        loadEpisode(ep.id, false);
      });
      pills.appendChild(btn);
    });
  }

  async function loadEpisode(epId, autoPlay) {
    if (!manifest) return;
    const meta = manifest.episodes.find((e) => e.id === epId) || manifest.episodes[0];
    const r = await fetch(meta.file, { cache: 'no-store' });
    if (!r.ok) throw new Error('Failed to load episode ' + meta.id);
    episode = await r.json();
    state.episodeId = episode.id;

    // Update URL ?ep= without reloading
    try {
      const u = new URL(window.location.href);
      u.searchParams.set('ep', episode.id);
      window.history.replaceState(null, '', u.toString());
    } catch (e) {}

    lines = [];
    episode.segments.forEach((seg, si) => {
      seg.lines.forEach((ln, li) => lines.push(Object.assign({ si, li, segId: seg.id }, ln)));
    });
    segStart = episode.segments.map((s) => lines.findIndex((l) => l.segId === s.id));
    state.ready = true;
    lastChyron = '';

    $('slateTag').textContent = episode.tagline || 'Real headlines. Deadpan anchors. Zero mercy.';
    $('slateDate').textContent = episode.date + ' · Daily Edition';
    $('slateTitle').textContent = episode.title || '';
    $('subchyron').textContent = episode.date.toUpperCase();
    buildStories();
    renderEpisodePickers();
    live.headlines = [];
    renderTicker();
    updateFeedStatus();

    // Load opening frame cleanly without looping
    const firstClip = (lines[0] && lines[0].shots && lines[0].shots[0] && lines[0].shots[0].clip) || 'studio-two';
    vids[0].src = srcOf(firstClip);
    vids[0].dataset.clip = firstClip;
    vids[0].classList.add('show');
    vids[1].classList.remove('show');
    front = 0;
    state.currentClip = firstClip;

    window.SFN = { state, manifest, episode, lines, live, jumpSegment, loadEpisode, refreshLive, playLine };

    if (autoPlay && state.started) {
      state.playing = true;
      updatePlayBtn();
      playLine(0);
    }
  }

  // ---------- controls ----------
  $('tuneIn').addEventListener('click', (e) => { e.stopPropagation(); tuneIn(); });
  slate.addEventListener('click', (e) => {
    if (e.target.closest('.ep-pill')) return;
    if (e.target === slate || e.target.closest('.slate-inner')) tuneIn();
  });
  $('epSelect').addEventListener('change', (e) => { loadEpisode(e.target.value, state.started); });
  $('btnPlay').addEventListener('click', () => { if (!state.started) return tuneIn(); setPaused(state.playing); });
  $('btnNext').addEventListener('click', () => {
    if (!state.started) tuneIn();
    const ln = lines[state.idx];
    jumpSegment(((ln ? ln.si : -1) + 1) % episode.segments.length);
  });
  $('btnPrev').addEventListener('click', () => {
    if (!state.started) tuneIn();
    const ln = lines[state.idx];
    jumpSegment(((ln ? ln.si : 0) - 1 + episode.segments.length) % episode.segments.length);
  });
  function toggleCC() { state.cc = !state.cc; $('cc').classList.toggle('off', !state.cc); $('btnCC').classList.toggle('on', state.cc); }
  $('btnCC').addEventListener('click', toggleCC);
  $('btnLaugh').addEventListener('click', () => {
    state.laugh = !state.laugh;
    $('btnLaugh').classList.toggle('on', state.laugh);
    if (state.laugh) { initAudio(); sting('laugh'); }
  });
  $('btnRefresh').addEventListener('click', () => { refreshLive(); sting('alert'); });
  function toggleMute() { state.muted = !state.muted; $('btnMute').textContent = state.muted ? '🔇' : '🔊'; applyVolume(); }
  $('btnMute').addEventListener('click', toggleMute);
  $('vol').addEventListener('input', (e) => {
    state.volume = (+e.target.value) / 100;
    if (state.muted && state.volume > 0) toggleMute();
    applyVolume();
  });
  stage.addEventListener('click', () => { if (state.started) setPaused(state.playing); });

  window.addEventListener('keydown', (e) => {
    if (e.target && /INPUT|SELECT/.test(e.target.tagName) && e.key !== ' ') return;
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

  document.addEventListener('visibilitychange', () => { if (document.hidden && state.started && state.playing) setPaused(true); });

  // ---------- boot ----------
  async function boot() {
    const r = await fetch('episodes/index.json', { cache: 'no-store' });
    if (!r.ok) throw new Error('Could not load episodes/index.json');
    manifest = await r.json();
    const params = new URLSearchParams(window.location.search);
    const reqEp = params.get('ep');
    const chosen = (reqEp && manifest.episodes.some((e) => e.id === reqEp)) ? reqEp : manifest.latest;
    await loadEpisode(chosen, false);
    refreshLive();
  }
  boot().catch((err) => {
    $('slateDate').textContent = 'Broadcast feed error: ' + err.message;
  });
})();
