/* ==========================================================================
   ALEX TALKS — Straight-Through Stand-Up Video Show
   Data-driven via sets.json · Dual-video crossfade · Zero clip repeats
   ========================================================================== */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const els = {
    launch: $('launch'),
    player: $('player'),
    stage: $('stage'),
    launchBg: $('launchBg'),
    featureBadge: $('featureBadge'),
    featureMeta: $('featureMeta'),
    featureTitle: $('featureTitle'),
    featureSub: $('featureSub'),
    btnPlay: $('btnPlay'),
    btnSetsLaunch: $('btnSetsLaunch'),
    videoA: $('videoA'),
    videoB: $('videoB'),
    btnHome: $('btnHome'),
    setBadge: $('setBadge'),
    setTitle: $('setTitle'),
    jokeCounter: $('jokeCounter'),
    btnSets: $('btnSets'),
    pauseIndicator: $('pauseIndicator'),
    captions: $('captions'),
    captionText: $('captionText'),
    progressWrap: $('progressWrap'),
    progressFill: $('progressFill'),
    progressTicks: $('progressTicks'),
    btnPrev: $('btnPrev'),
    btnPlayPause: $('btnPlayPause'),
    btnNext: $('btnNext'),
    timeLabel: $('timeLabel'),
    btnCaptions: $('btnCaptions'),
    btnMute: $('btnMute'),
    endOverlay: $('endOverlay'),
    endKicker: $('endKicker'),
    endTitle: $('endTitle'),
    endNextHint: $('endNextHint'),
    btnNextSet: $('btnNextSet'),
    btnReplay: $('btnReplay'),
    btnEndSets: $('btnEndSets'),
    drawer: $('drawer'),
    drawerBackdrop: $('drawerBackdrop'),
    btnCloseDrawer: $('btnCloseDrawer'),
    setList: $('setList'),
    audio: $('audio')
  };

  const state = {
    manifest: null,
    sets: [],
    setIndex: 0,
    activeVid: 'A',
    currentClip: null,
    captionsOn: true,
    muted: false,
    inPlayer: false,
    uiTimer: null,
    rafId: null,
    gpPrev: {},
    pendingSeek: null
  };

  function fmtTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) sec = 0;
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function currentSet() {
    return state.sets[state.setIndex] || null;
  }

  function updateLaunchCard() {
    const s = currentSet();
    if (!s) return;
    els.featureBadge.textContent = s.dateLabel || s.date || ('EPISODE ' + s.number);
    els.featureMeta.textContent = s.jokes.length + ' ONE-LINERS · ' + fmtTime(s.duration);
    els.featureTitle.textContent = s.title;
    els.featureSub.textContent = s.subtitle;
    if (s.poster) {
      els.launchBg.style.backgroundImage = 'url("' + s.poster + '")';
    }
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function renderSetList() {
    els.setList.innerHTML = '';
    state.sets.forEach((s, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'set-item' + (idx === state.setIndex ? ' current' : '');
      btn.innerHTML =
        '<div class="set-item-top"><span>SET ' + s.number + '</span><span>' + s.jokes.length + ' JOKES · ' + fmtTime(s.duration) + '</span></div>' +
        '<h3>' + escapeHtml(s.title) + '</h3>' +
        '<p>' + escapeHtml(s.subtitle) + '</p>';
      btn.addEventListener('click', () => {
        closeDrawer();
        startSet(idx, true);
      });
      els.setList.appendChild(btn);
    });
  }

  function openDrawer() {
    renderSetList();
    els.drawer.classList.remove('hidden');
  }

  function closeDrawer() {
    els.drawer.classList.add('hidden');
  }

  function showUI(autoHide) {
    els.stage.classList.remove('ui-quiet');
    clearTimeout(state.uiTimer);
    if (autoHide && !els.audio.paused && els.endOverlay.classList.contains('hidden')) {
      state.uiTimer = setTimeout(() => {
        if (!els.audio.paused && els.endOverlay.classList.contains('hidden') && els.drawer.classList.contains('hidden')) {
          els.stage.classList.add('ui-quiet');
        }
      }, 3600);
    }
  }

  function showClip(src, poster) {
    if (!src || state.currentClip === src) return;
    state.currentClip = src;

    const incoming = state.activeVid === 'A' ? els.videoB : els.videoA;
    const outgoing = state.activeVid === 'A' ? els.videoA : els.videoB;
    state.activeVid = state.activeVid === 'A' ? 'B' : 'A';

    incoming.loop = false;
    incoming.muted = true;
    if (poster) incoming.poster = poster;
    if (incoming.getAttribute('src') !== src) {
      incoming.src = src;
    }
    try { incoming.currentTime = 0; } catch (_) {}

    const reveal = () => {
      incoming.classList.add('show');
      outgoing.classList.remove('show');
      setTimeout(() => {
        if (!outgoing.classList.contains('show')) {
          outgoing.pause();
        }
      }, 460);
    };

    if (!els.audio.paused) {
      const p = incoming.play();
      if (p && typeof p.then === 'function') {
        p.then(reveal).catch(reveal);
      } else {
        reveal();
      }
    } else {
      reveal();
    }
  }

  function getActiveVideo() {
    return state.activeVid === 'A' ? els.videoA : els.videoB;
  }

  function findJokeIndexAt(s, t) {
    if (!s || !s.jokes.length) return 0;
    for (let i = 0; i < s.jokes.length; i++) {
      if (t < s.jokes[i].end) return i;
    }
    return s.jokes.length - 1;
  }

  function getPlaybackTime() {
    return state.pendingSeek !== null ? state.pendingSeek : (els.audio.currentTime || 0);
  }

  function syncVisuals() {
    const s = currentSet();
    if (!s || !state.inPlayer) return;

    const dur = (Number.isFinite(els.audio.duration) && els.audio.duration > 0) ? els.audio.duration : s.duration;
    const t = getPlaybackTime();
    const pct = dur > 0 ? Math.min(100, Math.max(0, (t / dur) * 100)) : 0;

    els.progressFill.style.width = pct.toFixed(2) + '%';
    els.timeLabel.textContent = fmtTime(t) + ' / ' + fmtTime(dur);

    const idx = findJokeIndexAt(s, t);
    const joke = s.jokes[idx];
    els.jokeCounter.textContent = (idx + 1) + ' / ' + s.jokes.length;

    if (joke) {
      const showCap = t >= Math.max(0, joke.start - 0.15) && t <= (joke.laughStart + 2.2);
      const nextText = showCap ? joke.text : '';
      if (els.captionText.textContent !== nextText) {
        els.captionText.textContent = nextText;
      }
      if (joke.audClip && t >= joke.laughStart) {
        showClip(joke.audClip, joke.audPoster);
      } else {
        showClip(joke.stageClip, joke.stagePoster);
      }
    }
  }

  function tick() {
    syncVisuals();
    pollGamepad();
    state.rafId = requestAnimationFrame(tick);
  }

  function renderProgressTicks(s) {
    els.progressTicks.innerHTML = '';
    if (!s || !s.duration) return;
    s.jokes.forEach((j, idx) => {
      if (idx === 0) return;
      const tickEl = document.createElement('div');
      tickEl.className = 'progress-tick';
      tickEl.style.left = ((j.start / s.duration) * 100).toFixed(2) + '%';
      els.progressTicks.appendChild(tickEl);
    });
  }

  function applySeek(targetTime) {
    if (els.audio.readyState >= 1) {
      state.pendingSeek = null;
      try { els.audio.currentTime = targetTime; } catch (_) {}
    } else {
      state.pendingSeek = targetTime;
    }
  }

  function startSet(index, autoplay) {
    state.setIndex = (index + state.sets.length) % state.sets.length;
    const s = currentSet();
    if (!s) return;

    state.inPlayer = true;
    state.currentClip = null;
    state.pendingSeek = null;
    els.launch.classList.add('hidden');
    els.player.classList.remove('hidden');
    els.endOverlay.classList.add('hidden');
    els.pauseIndicator.classList.add('hidden');

    els.setBadge.textContent = s.dateLabel || s.date || ('EPISODE ' + s.number);
    els.setTitle.textContent = s.title;
    renderProgressTicks(s);
    updateLaunchCard();

    try {
      const url = new URL(window.location.href);
      url.searchParams.set('set', s.id);
      window.history.replaceState({}, '', url.toString());
    } catch (_) {}

    els.audio.src = s.audio;
    els.audio.load();
    els.audio.muted = state.muted;

    if (s.jokes[0]) {
      showClip(s.jokes[0].stageClip, s.jokes[0].stagePoster);
    }

    if (autoplay) {
      const p = els.audio.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          updatePlayBtn();
          getActiveVideo().play().catch(() => {});
          showUI(true);
        }).catch(() => {
          updatePlayBtn();
          showUI(false);
        });
      }
    } else {
      updatePlayBtn();
      showUI(false);
    }
    syncVisuals();
  }

  function togglePlayPause() {
    if (!state.inPlayer) {
      startSet(state.setIndex, true);
      return;
    }
    if (!els.endOverlay.classList.contains('hidden')) {
      startSet(state.setIndex, true);
      return;
    }
    if (els.audio.paused) {
      els.audio.play().catch(() => {});
      getActiveVideo().play().catch(() => {});
      els.pauseIndicator.classList.add('hidden');
      showUI(true);
    } else {
      els.audio.pause();
      els.videoA.pause();
      els.videoB.pause();
      els.pauseIndicator.classList.remove('hidden');
      showUI(false);
    }
    updatePlayBtn();
  }

  function updatePlayBtn() {
    const playing = !els.audio.paused && !els.audio.ended;
    els.btnPlayPause.textContent = playing ? '❚❚' : '▶';
  }

  function jumpJoke(delta) {
    const s = currentSet();
    if (!s || !state.inPlayer) return;
    els.endOverlay.classList.add('hidden');
    const cur = findJokeIndexAt(s, getPlaybackTime());
    const target = cur + delta;
    if (target < 0) {
      startSet(state.setIndex - 1, true);
      return;
    }
    if (target >= s.jokes.length) {
      startSet(state.setIndex + 1, true);
      return;
    }
    applySeek(Math.max(0, s.jokes[target].start));
    if (els.audio.paused) {
      els.audio.play().catch(() => {});
      getActiveVideo().play().catch(() => {});
      els.pauseIndicator.classList.add('hidden');
      updatePlayBtn();
    }
    showUI(true);
    syncVisuals();
  }

  function toggleCaptions() {
    state.captionsOn = !state.captionsOn;
    els.captions.classList.toggle('off', !state.captionsOn);
    els.btnCaptions.classList.toggle('active', state.captionsOn);
    showUI(true);
  }

  function toggleMute() {
    state.muted = !state.muted;
    els.audio.muted = state.muted;
    els.btnMute.textContent = state.muted ? '🔇' : '🔊';
    showUI(true);
  }

  function goHome() {
    els.audio.pause();
    els.videoA.pause();
    els.videoB.pause();
    state.inPlayer = false;
    state.pendingSeek = null;
    els.player.classList.add('hidden');
    els.endOverlay.classList.add('hidden');
    els.launch.classList.remove('hidden');
    updateLaunchCard();
  }

  function showEndOverlay() {
    const s = currentSet();
    if (!s) return;
    const nextIdx = (state.setIndex + 1) % state.sets.length;
    const nextSet = state.sets[nextIdx];
    els.endKicker.textContent = 'END OF ' + (s.dateLabel || s.date || ('EPISODE ' + s.number));
    els.endTitle.textContent = s.title;
    if (state.sets.length > 1) {
      els.endNextHint.textContent = 'Up next: ' + (nextSet.dateLabel || nextSet.date) + ' — ' + nextSet.title;
      els.btnNextSet.textContent = '▶ ' + (nextSet.dateLabel || nextSet.date).toUpperCase() + ': ' + nextSet.title.toUpperCase();
      els.btnNextSet.classList.remove('hidden');
    } else {
      els.endNextHint.textContent = 'New episode every day.';
      els.btnNextSet.classList.add('hidden');
    }
    els.endOverlay.classList.remove('hidden');
    els.stage.classList.remove('ui-quiet');
    updatePlayBtn();
  }

  function seekFromEvent(ev) {
    const s = currentSet();
    if (!s) return;
    const rect = els.progressWrap.getBoundingClientRect();
    const x = Math.min(Math.max(0, ev.clientX - rect.left), rect.width);
    const ratio = rect.width > 0 ? x / rect.width : 0;
    const dur = (Number.isFinite(els.audio.duration) && els.audio.duration > 0) ? els.audio.duration : s.duration;
    els.endOverlay.classList.add('hidden');
    applySeek(ratio * dur);
    syncVisuals();
    showUI(true);
  }

  function pollGamepad() {
    if (!navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    const gp = pads && pads[0];
    if (!gp) return;
    const pressed = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
    const edge = (i) => {
      const now = pressed(i);
      const was = !!state.gpPrev[i];
      state.gpPrev[i] = now;
      return now && !was;
    };
    if (edge(0) || edge(9)) togglePlayPause();
    if (edge(1)) {
      if (!els.drawer.classList.contains('hidden')) closeDrawer();
      else toggleMute();
    }
    if (edge(2)) toggleCaptions();
    if (edge(3)) {
      if (els.drawer.classList.contains('hidden')) openDrawer();
      else closeDrawer();
    }
    if (edge(4) || edge(14)) jumpJoke(-1);
    if (edge(5) || edge(15)) jumpJoke(1);
  }

  els.btnPlay.addEventListener('click', () => startSet(state.setIndex, true));
  els.btnSetsLaunch.addEventListener('click', openDrawer);
  els.btnSets.addEventListener('click', (e) => { e.stopPropagation(); openDrawer(); });
  els.btnCloseDrawer.addEventListener('click', closeDrawer);
  els.drawerBackdrop.addEventListener('click', closeDrawer);

  els.btnHome.addEventListener('click', (e) => { e.stopPropagation(); goHome(); });
  els.btnPlayPause.addEventListener('click', (e) => { e.stopPropagation(); togglePlayPause(); });
  els.btnPrev.addEventListener('click', (e) => { e.stopPropagation(); jumpJoke(-1); });
  els.btnNext.addEventListener('click', (e) => { e.stopPropagation(); jumpJoke(1); });
  els.btnCaptions.addEventListener('click', (e) => { e.stopPropagation(); toggleCaptions(); });
  els.btnMute.addEventListener('click', (e) => { e.stopPropagation(); toggleMute(); });

  els.btnNextSet.addEventListener('click', (e) => { e.stopPropagation(); startSet(state.setIndex + 1, true); });
  els.btnReplay.addEventListener('click', (e) => { e.stopPropagation(); startSet(state.setIndex, true); });
  els.btnEndSets.addEventListener('click', (e) => { e.stopPropagation(); openDrawer(); });

  els.progressWrap.addEventListener('click', (e) => { e.stopPropagation(); seekFromEvent(e); });

  els.stage.addEventListener('click', (e) => {
    if (e.target.closest('button') || e.target.closest('.controls') || e.target.closest('.topbar') || e.target.closest('.end-card')) return;
    togglePlayPause();
  });
  els.stage.addEventListener('mousemove', () => showUI(true));
  els.stage.addEventListener('touchstart', () => showUI(true), { passive: true });

  els.audio.addEventListener('loadedmetadata', () => {
    if (state.pendingSeek !== null) {
      const t = state.pendingSeek;
      state.pendingSeek = null;
      try { els.audio.currentTime = t; } catch (_) {}
      syncVisuals();
    }
  });
  els.audio.addEventListener('play', () => {
    updatePlayBtn();
    els.pauseIndicator.classList.add('hidden');
    getActiveVideo().play().catch(() => {});
  });
  els.audio.addEventListener('pause', () => {
    updatePlayBtn();
    if (!els.audio.ended) {
      els.videoA.pause();
      els.videoB.pause();
    }
  });
  els.audio.addEventListener('ended', () => {
    els.videoA.pause();
    els.videoB.pause();
    showEndOverlay();
  });

  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key;
    if (!els.drawer.classList.contains('hidden')) {
      if (k === 'Escape') { e.preventDefault(); closeDrawer(); }
      return;
    }
    if (k === ' ' || k === 'Enter') {
      if (document.activeElement && document.activeElement.tagName === 'BUTTON' && k === 'Enter') return;
      e.preventDefault();
      togglePlayPause();
    } else if (k === 'ArrowRight') {
      e.preventDefault();
      jumpJoke(1);
    } else if (k === 'ArrowLeft') {
      e.preventDefault();
      jumpJoke(-1);
    } else if (k === ']') {
      e.preventDefault();
      startSet(state.setIndex + 1, true);
    } else if (k === '[') {
      e.preventDefault();
      startSet(state.setIndex - 1, true);
    } else if (k === 'c' || k === 'C') {
      e.preventDefault();
      toggleCaptions();
    } else if (k === 'm' || k === 'M') {
      e.preventDefault();
      toggleMute();
    } else if (k === 's' || k === 'S' || k === 'l' || k === 'L') {
      e.preventDefault();
      openDrawer();
    } else if (k === 'Escape' && state.inPlayer) {
      e.preventDefault();
      goHome();
    }
  });

  window.ALEX_TALKS = {
    get state() { return state; },
    startSet,
    jumpJoke,
    togglePlayPause,
    toggleCaptions,
    toggleMute,
    openDrawer,
    closeDrawer,
    goHome
  };

  fetch('sets.json')
    .then((r) => {
      if (!r.ok) throw new Error('Failed to load sets.json: ' + r.status);
      return r.json();
    })
    .then((data) => {
      state.manifest = data;
      state.sets = data.sets || [];
      const params = new URLSearchParams(window.location.search);
      const reqSet = params.get('set');
      if (reqSet) {
        const found = state.sets.findIndex((s) => s.id === reqSet || String(s.number) === reqSet);
        if (found >= 0) state.setIndex = found;
      }
      updateLaunchCard();
      tick();
    })
    .catch((err) => {
      els.featureTitle.textContent = 'Could not load sets';
      els.featureSub.textContent = String(err);
    });
})();
