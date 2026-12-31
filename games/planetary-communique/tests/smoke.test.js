// PLANETARY COMMUNIQUÉ smoke test. Straight-through video show.
// Serves the repo root and checks desktop, iPhone portrait/landscape, iPad and Tesla sizes.
// Run: NODE_PATH=/usr/local/lib/pnpm/5/.pnpm/playwright@1.63.0-alpha-2026-08-31/node_modules node games/planetary-communique/tests/smoke.test.js
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../../..');
const GAME = path.join(ROOT, 'games/planetary-communique');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Accept-Ranges': 'bytes' });
    res.end(data);
  });
});

let pass = 0, fail = 0;
function check(cond, msg) { if (cond) { pass++; console.log('  ok  ' + msg); } else { fail++; console.log('  FAIL ' + msg); } }
function dur(f) { return parseFloat(execSync('ffprobe -v error -show_entries format=duration -of csv=p=0 "' + f + '"').toString()); }

const VIEWS = [
  ['desktop', { width: 1280, height: 800 }, false],
  ['iphone-portrait', { width: 390, height: 844 }, true],
  ['iphone-landscape', { width: 844, height: 390 }, true],
  ['ipad', { width: 1024, height: 1366 }, true],
  ['tesla', { width: 1920, height: 1200 }, false]
];

const HOJACK_FORBIDDEN = [/\bI,?\s+Overlord Grawth\b/i, /\bI am Overlord Grawth\b/i, /\bI, Grawth\b/i, /\bI am Grawth\b/i];

(async () => {
  await new Promise(r => server.listen(0, r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=swiftshader'] });

  const manifest = JSON.parse(fs.readFileSync(path.join(GAME, 'communiques.json'), 'utf8'));
  const html = fs.readFileSync(path.join(GAME, 'index.html'), 'utf8');
  const js = fs.readFileSync(path.join(GAME, 'game.js'), 'utf8');
  const fmt = fs.readFileSync(path.join(GAME, 'COMMUNIQUE_FORMAT.md'), 'utf8');
  check(manifest.communiques.length >= 3, 'manifest has Communiqué 3 plus Dec 28 and Dec 27 archive communiqués');
  check(manifest.communiques[0].id === '2026-12-31' && manifest.communiques[0].date === '2026-12-31' && manifest.communiques[0].communiqueNumber === 6, 'Communiqué 6 (2026-12-31) is featured first');
  check(manifest.communiques.some(e => e.id === '2026-12-30'), 'Dec 30 communiqué remains in the archive');
  check(manifest.communiques.some(e => e.id === '2026-12-29'), 'Dec 29 communiqué remains in the archive');
  check(manifest.communiques.some(e => e.id === '2026-12-28-c3'), 'Dec 28 c3 communiqué remains in the archive');
  check(manifest.communiques.some(e => e.id === '2026-12-28') && manifest.communiques.some(e => e.id === '2026-12-27'), 'Dec 28 c2 and Dec 27 communiqués remain in the archive');
  check(/straight-through/i.test(manifest.format || ''), 'manifest format is the straight-through video show');
  check(Array.isArray(manifest.interceptFallback) && manifest.interceptFallback.length >= 5, 'manifest has intercept fallback headlines');
  check(!/btnWatch|modePlay|modeWatch|choiceLayer|id="meters"|gradeLetter/.test(html), 'page has no watch toggle, mode switch, choice modal, meters, or grade');
  check(/id="btnPlay"/.test(html) && /▶ PLAY</.test(html), 'launch has a single Play button');
  check(/id="speakerBadge"/.test(html), 'player has a speaker badge');
  check(!/loop/.test(html), 'video tags are not marked loop');
  check(!/\.loop\s*=\s*true/.test(js), 'player never turns video looping on');
  check(/straight-through|straight through/i.test(fmt) && /HOJACK · CELESTIAL ENVOY/.test(fmt) && /animalistic/i.test(fmt) && /back to back/i.test(fmt), 'format doc describes the video show, both voices, and the no-repeat rule');
  check(!/Planet Earth Grade/.test(fmt) && !/Play Mode pauses/.test(fmt), 'format doc does not keep choices, meters, or grades');

  const audioFiles = [];
  for (const ep of manifest.communiques) {
    check(ep.scenes.length === 6, ep.id + ' has 6 acts');
    check(ep.scenes.every(s => !s.choice), ep.id + ' has no decree choices');
    check(ep.scenes[0].speaker === 'grawth' && ep.scenes[5].speaker === 'grawth', ep.id + ' opens and closes with Grawth');
    check(ep.scenes.every(s => s.speaker === 'grawth' || s.speaker === 'hojack') && ep.scenes.some(s => s.speaker === 'hojack'), ep.id + ' uses only grawth/hojack speakers and includes Hojack');
    let prev = null;
    ep.scenes.forEach((s, i) => {
      const clips = s.clips || [];
      check(clips.length >= 2, ep.id + ' act ' + (i + 1) + ' is multi-shot (' + clips.length + ')');
      check(clips.every((c, k) => k === 0 || c !== clips[k - 1]), ep.id + ' act ' + (i + 1) + ' does not repeat a clip back to back');
      check(!prev || clips[0] !== prev, ep.id + ' act ' + (i + 1) + ' does not open on the previous act\'s last clip');
      prev = clips[clips.length - 1];
      const footage = clips.reduce((a, c) => a + (fs.existsSync(path.join(GAME, c)) ? dur(path.join(GAME, c)) : 0), 0);
      const ad = fs.existsSync(path.join(GAME, s.audio)) ? dur(path.join(GAME, s.audio)) : 0;
      check(footage + 0.05 >= ad, ep.id + ' act ' + (i + 1) + ' footage ' + footage.toFixed(1) + 's covers narration ' + ad.toFixed(1) + 's');
      if (s.speaker === 'hojack') check(!HOJACK_FORBIDDEN.some(re => re.test(s.narration)), ep.id + ' act ' + (i + 1) + ' Hojack does not sign off as Grawth');
      if (s.speaker === 'grawth') check(/I am Overlord Grawth/.test(s.narration), ep.id + ' act ' + (i + 1) + ' Grawth speaks and identifies as Overlord Grawth');
      audioFiles.push(s.audio);
      const missing = [s.audio, ...clips, ...clips.map(c => c.replace(/\.mp4$/, '.jpg'))].filter(f => !f || !fs.existsSync(path.join(GAME, f)));
      check(missing.length === 0, ep.id + ' act ' + (i + 1) + ' assets exist' + (missing.length ? ' missing ' + missing.join(',') : ''));
    });
    check(fs.existsSync(path.join(GAME, ep.poster)), ep.id + ' poster exists');
  }
  const diskAudio = fs.readdirSync(path.join(GAME, 'audio')).filter(f => f.endsWith('.mp3'));
  const expectedAudio = manifest.communiques.length * 6;
  check(diskAudio.length === expectedAudio && !diskAudio.some(f => /choice/.test(f)), 'exactly ' + expectedAudio + ' act narrations, no decree-reaction MP3s (' + diskAudio.length + ')');
  let audioOk = true;
  for (const a of audioFiles) {
    const f = path.join(GAME, a);
    const d = fs.existsSync(f) ? dur(f) : 0;
    if (!(fs.existsSync(f) && fs.statSync(f).size > 5000 && d > 5)) { audioOk = false; console.log('   bad audio ' + a + ' ' + d); }
  }
  check(audioOk && audioFiles.length === expectedAudio, 'all ' + audioFiles.length + ' narration MP3s are non-empty and longer than 5 s');
  const mp4s = fs.readdirSync(path.join(GAME, 'media')).filter(f => f.endsWith('.mp4'));
  const vidOk = mp4s.every(f => {
    const info = execSync('ffprobe -v error -show_entries stream=codec_type,codec_name,width,height -of csv=p=0 "' + path.join(GAME, 'media', f) + '"').toString().trim().split('\n');
    return info.length === 1 && /^h264,video,960,540$/.test(info[0].trim()) && fs.existsSync(path.join(GAME, 'media', f.replace('.mp4', '.jpg')));
  });
  check(mp4s.length >= 6 && vidOk, mp4s.length + ' muted H.264 960x540 clips, each with a poster jpg');
  const allText = ['index.html', 'game.js', 'communiques.json'].map(f => fs.readFileSync(path.join(GAME, f), 'utf8')).join('\n');
  check(!/\b\d{2,5}\s+[A-Z][a-z]+\s+(Street|St\.|Road|Rd\.|Avenue|Ave\.|Lane|Drive)\b/.test(allText), 'no street address in game text');

  for (const [name, viewport, hasTouch] of VIEWS) {
    console.log('\n[' + name + ' ' + viewport.width + 'x' + viewport.height + ']');
    const ctx = await browser.newContext({ viewport, hasTouch, isMobile: hasTouch });
    const page = await ctx.newPage();
    const errors = [], bad = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('response', r => { if (r.status() >= 400 && r.url().startsWith(base)) bad.push(r.status() + ' ' + r.url()); });
    page.on('requestfailed', r => { const u = r.url(); if (u.startsWith(base) && !/ERR_ABORTED/.test(r.failure() && r.failure().errorText || '')) bad.push('failed ' + u); });

    await page.goto(base + '/games/planetary-communique/');
    await page.waitForSelector('body[data-ready="1"]');
    const feat = await page.evaluate(() => ({
      title: document.getElementById('featureTitle').textContent,
      badge: document.getElementById('featureBadge').textContent,
      h1: document.querySelector('h1.brand').textContent,
      logo: document.querySelector('.sp-logo').naturalWidth,
      play: document.getElementById('btnPlay').textContent,
      watch: !!document.getElementById('btnWatch'),
      mode: !!document.getElementById('modePlay') || !!document.getElementById('modeWatch')
    }));
    check(/Royal Ribbons/.test(feat.title) && /DEC 31/.test(feat.badge), 'launch features Communiqué 6 (' + feat.badge + ' · ' + feat.title + ')');
    check(/COMMUNIQUÉ/.test(feat.h1), 'launch shows Planetary Communiqué');
    check(feat.logo > 0, 'SavagePlanets logo loaded');
    check(/PLAY/.test(feat.play) && !/MODE/.test(feat.play) && !feat.watch && !feat.mode, 'launch is a single Play, with no mode choice');
    const launchOv = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth);
    check(launchOv, 'launch screen: no horizontal overflow');
    const launchBtns = await page.evaluate(() => ['btnPlay', 'btnInterceptLaunch', 'btnArchiveLaunch'].filter(id => { const r = document.getElementById(id).getBoundingClientRect(); return r.width === 0 || r.right > innerWidth + 1 || r.left < -1 || r.bottom > innerHeight + 1; }));
    check(launchBtns.length === 0, 'launch buttons inside viewport' + (launchBtns.length ? ' offscreen: ' + launchBtns.join(',') : ''));

    await page.click('#btnInterceptLaunch');
    await page.waitForTimeout(300);
    check(await page.evaluate(() => !document.getElementById('intercept').classList.contains('hidden')), 'Live Intercept panel opens');
    await page.waitForFunction(() => PC.intercept.updated !== null, null, { timeout: 30000 }).catch(() => {});
    const ic = await page.evaluate(() => ({ n: PC.intercept.headlines.length, ok: PC.intercept.ok, src: PC.intercept.source, h: document.getElementById('interceptHeadline').textContent, m: document.getElementById('interceptMock').textContent, tick: document.getElementById('tickTrackLaunch').textContent.length, label: document.getElementById('tickLabelLaunch').textContent }));
    check(ic.n >= 3 && ic.h.length > 0, 'intercepts loaded ' + ic.n + ' headlines (' + (ic.ok ? 'live: ' : 'fallback: ') + ic.src + ')');
    check(ic.m.length > ic.h.length && /Grawth|Hojack|politburo|human|Earthlings|schoolchildren|ratings|Pathetic/i.test(ic.m), 'headline paired with Grawth mockery');
    const h0 = ic.h;
    await page.click('#btnInterceptNext');
    const h1 = await page.textContent('#interceptHeadline');
    check(h1 !== h0 || ic.n === 1, 'next intercept shows another headline');
    check(ic.tick > 20 && /INTERCEPT/.test(ic.label), 'Live Earth Intercepts ticker populated (' + ic.label + ')');
    await page.keyboard.press('Escape');
    check(await page.evaluate(() => document.getElementById('intercept').classList.contains('hidden')), 'intercept panel closes');

    await page.click('#btnPlay');
    await page.waitForTimeout(1600);
    let st = await page.evaluate(() => ({
      phase: PC.state.phase,
      ep: PC.state.ep.id,
      speaker: document.getElementById('speakerBadge').textContent,
      who: document.getElementById('speakerBadge').dataset.speaker,
      rs: document.querySelector('video.show').readyState,
      loop: document.querySelector('video.show').loop,
      src: document.querySelector('video.show').dataset.src || '',
      t: document.getElementById('narration').currentTime,
      d: document.getElementById('narration').duration,
      choice: !!document.getElementById('choiceLayer'),
      meters: !!document.getElementById('meters'),
      grade: !!document.getElementById('gradeLetter')
    }));
    check(st.phase === 'scene' && st.ep === '2026-12-31', 'Play starts Communiqué 6 (2026-12-31) straight through');
    check(st.who === 'grawth' && st.speaker === 'OVERLORD GRAWTH', 'opening badge is OVERLORD GRAWTH');
    check(st.rs >= 2 && st.loop === false, 'video loaded and is not looping');
    check(st.t > 0 && st.d > 5, 'narration audio playing (' + st.t.toFixed(1) + 's / ' + (st.d || 0).toFixed(1) + 's)');
    check(!st.choice && !st.meters && !st.grade, 'no choice modal, meters, or grade in the player');
    await page.waitForTimeout(700);
    check((await page.textContent('#captionText')).length > 0, 'captions shown');
    check(await page.evaluate(() => document.getElementById('tickTrack').textContent.length > 20), 'player Live Earth Intercepts ticker populated');

    const seen = [];
    const speakers = [];
    let stopped = false;
    for (let i = 0; i < 6; i++) {
      if (i > 0) {
        await page.evaluate((i) => PC.jumpTo(i), i);
        await page.waitForTimeout(700);
      }
      const start = await page.evaluate(() => ({
        idx: PC.state.idx,
        phase: PC.state.phase,
        speaker: PC.state.ep.scenes[PC.state.idx].speaker,
        badge: document.getElementById('speakerBadge').textContent,
        clip: (document.querySelector('video.show').dataset.src || '').split('/').pop(),
        loop: document.querySelector('video.show').loop,
        choiceVisible: !!document.querySelector('#choiceLayer:not(.hidden)')
      }));
      speakers.push(start.badge);
      seen.push(start.clip);
      check(start.phase === 'scene' && start.idx === i && !start.choiceVisible, 'act ' + (i + 1) + ' plays without a choice stop');
      check(start.loop === false, 'act ' + (i + 1) + ' video is not looping');
      const expect = start.speaker === 'hojack' ? 'HOJACK · CELESTIAL ENVOY' : 'OVERLORD GRAWTH';
      check(start.badge === expect, 'act ' + (i + 1) + ' badge is ' + expect + ' (got ' + start.badge + ')');

      // let the shot change if the current shot is short, and sample the clip sequence
      const clipsHere = [start.clip];
      const deadline = Date.now() + 9000;
      while (Date.now() < deadline) {
        await page.waitForTimeout(500);
        const now = await page.evaluate(() => ({
          phase: PC.state.phase,
          clip: (document.querySelector('video.show').dataset.src || '').split('/').pop(),
          ended: document.querySelector('video.show').ended,
          loop: document.querySelector('video.show').loop
        }));
        if (now.loop) { check(false, 'video looped during act ' + (i + 1)); break; }
        if (now.clip && clipsHere[clipsHere.length - 1] !== now.clip) clipsHere.push(now.clip);
        if (clipsHere.length >= 2) break;
        if (now.phase !== 'scene') break;
      }
      for (let k = 1; k < clipsHere.length; k++) check(clipsHere[k] !== clipsHere[k - 1], 'act ' + (i + 1) + ' cut to a different shot (' + clipsHere[k - 1] + ' -> ' + clipsHere[k] + ')');
      if (clipsHere.length < 2) console.log('   note: act ' + (i + 1) + ' stayed on ' + clipsHere[0] + ' during the sample window');

      await page.evaluate(() => {
        const v = document.querySelector('video.show');
        if (v && v.duration && isFinite(v.duration)) v.currentTime = Math.max(0, v.duration - 0.2);
      });
      await page.waitForTimeout(1200);
      const cut = await page.evaluate(() => (document.querySelector('video.show').dataset.src || '').split('/').pop());
      if (cut && clipsHere[clipsHere.length - 1] !== cut) clipsHere.push(cut);
      await page.evaluate(() => PC.finishScene());
      await page.waitForTimeout(700);
      const after = await page.evaluate(() => ({ phase: PC.state.phase, idx: PC.state.idx, choice: !!document.querySelector('#choiceLayer:not(.hidden)') }));
      if (after.choice) { stopped = true; check(false, 'choice stop appeared after act ' + (i + 1)); }
      if (i < 5) check(after.phase === 'scene' && after.idx === i + 1, 'act ' + (i + 1) + ' continues straight into act ' + (i + 2) + ' (' + after.phase + ' ' + (after.idx + 1) + ')');
      else check(after.phase === 'verdict', 'show ends after act 6 (' + after.phase + ')');
    }
    check(!stopped, 'playback never stopped for a decree');
    const end = await page.evaluate(() => ({
      phase: PC.state.phase,
      headline: document.getElementById('verdictHeadline').textContent,
      kicker: document.getElementById('verdictKicker').textContent,
      grade: !!document.getElementById('gradeLetter'),
      text: document.getElementById('verdict').innerText,
      log: PC.state.shotLog.map(x => x.clip)
    }));
    check(end.phase === 'verdict' && /END TRANSMISSION/.test(end.headline + ' ' + end.kicker), 'ends on END TRANSMISSION');
    check(!end.grade && !/PLANET EARTH GRADE|GRADE [SABC]\b/.test(end.text), 'end card has no S–C grade');
    let repeat = false;
    for (let k = 1; k < end.log.length; k++) if (end.log[k] === end.log[k - 1]) repeat = true;
    check(end.log.length >= 6 && !repeat, 'shot log has no back-to-back clip repeats (' + end.log.length + ' shots)');
    const expectedBadges = manifest.communiques[0].scenes.map(s => s.speaker === 'hojack' ? 'HOJACK · CELESTIAL ENVOY' : 'OVERLORD GRAWTH');
    check(speakers.length === 6 && speakers.every((b, idx) => b === expectedBadges[idx]), 'speaker badges stay 100% consistent with declared speakers across all six acts');

    await page.click('#btnArchiveEnd');
    await page.waitForTimeout(300);
    const arch = await page.evaluate(() => ({ n: document.querySelectorAll('.ep-item').length, watch: document.querySelectorAll('.ep-item [data-act=watch]').length, text: document.getElementById('archiveList').innerText }));
    check(arch.n >= 6 && /Royal Ribbons/.test(arch.text) && /Balloon Boxing/.test(arch.text) && /Photosynthesis/.test(arch.text) && /Bomb Cyclone/.test(arch.text) && /Laughter Protocols/.test(arch.text), 'archive lists all six communiqués');
    check(arch.watch === 0 && !/BEST GRADE/.test(arch.text), 'archive has one Play per episode and no grades');
    await page.keyboard.press('Escape');

    await page.keyboard.press('i');
    await page.waitForTimeout(300);
    check(await page.evaluate(() => !document.getElementById('intercept').classList.contains('hidden')), 'Live Intercepts open from the player (I key)');
    await page.keyboard.press('Escape');

    await page.click('#btnReplay');
    await page.waitForTimeout(400);
    check(await page.evaluate(() => PC.state.phase === 'scene' && PC.state.idx === 0), 'replay starts the show again from act 1');

    const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, bw: document.body.scrollWidth }));
    check(ov.sw <= ov.iw && ov.bw <= ov.iw, 'no horizontal overflow (' + ov.sw + '/' + ov.iw + ')');
    const offscreen = await page.evaluate(() => ['btnArchive', 'btnPause', 'btnNext', 'btnPrev', 'btnIntercept', 'btnMute', 'btnCaptions', 'speakerBadge'].filter(id => { const el = document.getElementById(id); if (!el) return true; const r = el.getBoundingClientRect(); return r.width === 0 || r.right > innerWidth + 1 || r.left < -1 || r.bottom > innerHeight + 1 || r.top < -1; }));
    check(offscreen.length === 0, 'controls and speaker badge inside viewport' + (offscreen.length ? ' offscreen: ' + offscreen.join(',') : ''));
    check(errors.length === 0, 'no console/page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
    check(bad.length === 0, 'no 404s / failed requests' + (bad.length ? ': ' + bad.join(' | ') : ''));
    await ctx.close();
  }

  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, route => route.abort());
    await page.goto(base + '/games/planetary-communique/');
    await page.waitForSelector('body[data-ready="1"]');
    await page.waitForFunction(() => PC.intercept.updated !== null, null, { timeout: 40000 }).catch(() => {});
    const fb = await page.evaluate(() => ({ ok: PC.intercept.ok, n: PC.intercept.headlines.length, status: document.getElementById('feedStatus').textContent }));
    check(!fb.ok && fb.n >= 5, 'feed failure falls back to archived headlines (' + fb.n + ')');
    await ctx.close();
  }

  const games = fs.readFileSync(path.join(ROOT, 'games.js'), 'utf8');
  const pi = games.indexOf("slug: 'planetary-communique'");
  const others = [...games.matchAll(/slug: '([^']+)'/g)].map(m => m[1]);
  check(pi > 0, 'planetary-communique is listed in games.js');
  check(fs.existsSync(path.join(GAME, 'thumb.webp')) && fs.existsSync(path.join(GAME, 'thumb.png')), 'thumb.webp and thumb.png exist');
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(base + '/');
    await page.waitForTimeout(1500);
    const hrefs = await page.$$eval('a[href*="games/"]', as => as.map(a => a.getAttribute('href')));
    check(hrefs.some(h => h.includes('planetary-communique')), 'arcade home links to planetary-communique');
    await ctx.close();
  }

  await browser.close();
  server.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
