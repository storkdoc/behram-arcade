// PLANETARY COMMUNIQUÉ smoke test. Serves the repo root itself and checks desktop, iPhone portrait/landscape, iPad and Tesla sizes.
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

const VIEWS = [
  ['desktop', { width: 1280, height: 800 }, false],
  ['iphone-portrait', { width: 390, height: 844 }, true],
  ['iphone-landscape', { width: 844, height: 390 }, true],
  ['ipad', { width: 1024, height: 1366 }, true],
  ['tesla', { width: 1920, height: 1200 }, false]
];

function dur(f) { return parseFloat(execSync('ffprobe -v error -show_entries format=duration -of csv=p=0 "' + f + '"').toString()); }

(async () => {
  await new Promise(r => server.listen(0, r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=swiftshader'] });

  // manifest sanity
  const manifest = JSON.parse(fs.readFileSync(path.join(GAME, 'communiques.json'), 'utf8'));
  check(manifest.communiques.length >= 1, 'manifest has at least 1 communiqué');
  check(Array.isArray(manifest.interceptFallback) && manifest.interceptFallback.length >= 5, 'manifest has intercept fallback headlines');
  const audioFiles = [];
  for (const ep of manifest.communiques) {
    check(ep.scenes.length >= 5 && ep.scenes.length <= 6, ep.id + ' has 5-6 acts (' + ep.scenes.length + ')');
    const choices = ep.scenes.filter(s => s.choice);
    check(choices.length === 3, ep.id + ' has 3 turning points (' + choices.length + ')');
    check(choices.every(s => s.choice.options.length === 3), ep.id + ' choices have 3 options');
    const bestIdx = choices.map(s => { const pts = s.choice.options.map(o => o.points); return pts.indexOf(Math.max(...pts)); });
    check(new Set(bestIdx).size >= 2, ep.id + ' best decree varies across turning points (' + bestIdx.join(',') + ')');
    const styles = new Set(choices.flatMap(s => s.choice.options.map(o => o.style)));
    check(['Pompous Condescension', 'Bureaucratic Cosmic Sanction', 'Theatrical Overlord Ridicule'].every(x => styles.has(x)), ep.id + ' uses the three mockery angles');
    const files = [ep.poster];
    ep.scenes.forEach(s => { files.push(s.video, s.audio); audioFiles.push(s.audio); if (s.choice) s.choice.options.forEach(o => { files.push(o.reactionAudio); audioFiles.push(o.reactionAudio); }); });
    const missing = files.filter(f => !f || !fs.existsSync(path.join(GAME, f)));
    check(missing.length === 0, ep.id + ' all referenced assets exist' + (missing.length ? ' missing: ' + missing.join(',') : ''));
    const vids = new Set(ep.scenes.map(s => s.video));
    check(vids.size === 6, ep.id + ' uses 6 distinct video clips (' + vids.size + ')');
  }
  let audioOk = true;
  for (const a of audioFiles) {
    const f = path.join(GAME, a);
    const d = fs.existsSync(f) ? dur(f) : 0;
    if (!(fs.statSync(f).size > 5000 && d > 5)) { audioOk = false; console.log('   bad audio ' + a + ' ' + d); }
  }
  check(audioOk && audioFiles.length === 15, 'all ' + audioFiles.length + ' narration MP3s are non-empty and longer than 5 s');
  const mp4s = fs.readdirSync(path.join(GAME, 'media')).filter(f => f.endsWith('.mp4'));
  const vidOk = mp4s.every(f => {
    const info = execSync('ffprobe -v error -show_entries stream=codec_type,codec_name,width,height -of csv=p=0 "' + path.join(GAME, 'media', f) + '"').toString().trim().split('\n');
    return info.length === 1 && /^h264,video,960,540$/.test(info[0].trim()) && fs.existsSync(path.join(GAME, 'media', f.replace('.mp4', '.jpg')));
  });
  check(mp4s.length === 6 && vidOk, '6 muted H.264 960x540 clips, each with a poster jpg');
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
    const feat = await page.evaluate(() => ({ title: document.getElementById('featureTitle').textContent, h1: document.querySelector('h1.brand').textContent, logo: document.querySelector('.sp-logo').naturalWidth }));
    check(feat.title.length > 0 && /COMMUNIQUÉ/.test(feat.h1), 'launch screen shows the communiqué (' + feat.title + ')');
    check(feat.logo > 0, 'SavagePlanets logo loaded');
    const launchOv = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth);
    check(launchOv, 'launch screen: no horizontal overflow');
    const launchBtns = await page.evaluate(() => ['btnPlay', 'btnWatch', 'btnInterceptLaunch', 'btnArchiveLaunch'].filter(id => { const r = document.getElementById(id).getBoundingClientRect(); return r.width === 0 || r.right > innerWidth + 1 || r.left < -1 || r.bottom > innerHeight + 1; }));
    check(launchBtns.length === 0, 'launch buttons inside viewport' + (launchBtns.length ? ' offscreen: ' + launchBtns.join(',') : ''));

    // live intercepts on launch
    await page.click('#btnInterceptLaunch');
    await page.waitForTimeout(300);
    check(await page.evaluate(() => !document.getElementById('intercept').classList.contains('hidden')), 'Live Intercept panel opens');
    await page.waitForFunction(() => PC.intercept.updated !== null, null, { timeout: 30000 }).catch(() => {});
    const ic = await page.evaluate(() => ({ n: PC.intercept.headlines.length, ok: PC.intercept.ok, src: PC.intercept.source, h: document.getElementById('interceptHeadline').textContent, m: document.getElementById('interceptMock').textContent, status: document.getElementById('feedStatus').textContent, tick: document.getElementById('tickTrackLaunch').textContent.length }));
    check(ic.n >= 3 && ic.h.length > 0, 'intercepts loaded ' + ic.n + ' headlines (' + (ic.ok ? 'live: ' : 'fallback: ') + ic.src + ')');
    check(ic.m.length > ic.h.length && /Grawth|Hojack|politburo|human|Earthlings|schoolchildren|ratings|Pathetic/i.test(ic.m), 'headline paired with Grawth mockery: ' + ic.m.slice(0, 90));
    const h0 = ic.h;
    await page.click('#btnInterceptNext');
    const h1 = await page.textContent('#interceptHeadline');
    check(h1 !== h0 || ic.n === 1, 'next intercept shows another headline');
    check(ic.tick > 20, 'orbital ticker populated');
    const icBox = await page.evaluate(() => { const r = document.getElementById('intercept').getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1; });
    check(icBox, 'intercept panel inside viewport');
    await page.keyboard.press('Escape');
    check(await page.evaluate(() => document.getElementById('intercept').classList.contains('hidden')), 'intercept panel closes');

    // PLAY MODE
    await page.click('#btnPlay');
    await page.waitForTimeout(1500);
    let st = await page.evaluate(() => ({ mode: PC.state.mode, phase: PC.state.phase, rs: document.querySelector('video.show').readyState, t: document.getElementById('narration').currentTime, d: document.getElementById('narration').duration }));
    check(st.mode === 'play' && st.phase === 'scene', 'Play Mode starts by default');
    check(st.rs >= 2, 'video loaded (readyState ' + st.rs + ')');
    check(st.t > 0 && st.d > 5, 'narration audio playing (' + st.t.toFixed(1) + 's / ' + (st.d || 0).toFixed(1) + 's)');
    await page.waitForTimeout(800);
    check((await page.textContent('#captionText')).length > 0, 'captions shown');
    check(await page.evaluate(() => document.getElementById('tickTrack').textContent.length > 20), 'player orbital ticker populated');

    const choiceIdx = await page.evaluate(() => PC.state.ep.scenes.map((s, i) => s.choice ? i : -1).filter(i => i >= 0));
    // best path: pick highest points each time
    for (let c = 0; c < choiceIdx.length; c++) {
      const i = choiceIdx[c];
      await page.evaluate((i) => PC.jumpTo(i), i);
      await page.waitForTimeout(500);
      await page.evaluate(() => PC.finishScene());
      await page.waitForTimeout(400);
      check(await page.evaluate(() => PC.state.phase === 'choice' && !document.getElementById('choiceLayer').classList.contains('hidden')), 'decree overlay appears at turning point ' + (c + 1));
      if (c === 0) {
        check((await page.$$('.choice-card')).length === 3, 'three decree options');
        const cardsIn = await page.evaluate(() => Array.from(document.querySelectorAll('.choice-card')).every(el => { const r = el.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1; }));
        check(cardsIn, 'decree cards inside viewport');
      }
      const best = await page.evaluate((i) => { const o = PC.state.ep.scenes[i].choice.options; const pts = o.map(x => x.points); return pts.indexOf(Math.max(...pts)); }, i);
      const before = await page.evaluate(() => Object.assign({}, PC.state.meters));
      if (c === 1) await page.keyboard.press(String(best + 1)); else await page.click('.choice-card[data-k="' + best + '"]');
      await page.waitForTimeout(900);
      await page.waitForFunction(() => /choice-[abc]\.mp3/.test(document.getElementById('narration').currentSrc) && document.getElementById('narration').readyState >= 2, null, { timeout: 8000 }).catch(() => {});
      const after = await page.evaluate(() => ({ m: PC.state.meters, phase: PC.state.phase, src: document.getElementById('narration').currentSrc, rs: document.getElementById('narration').readyState, tag: document.getElementById('reactionTag').textContent }));
      check(after.phase === 'reaction', 'Grawth reaction plays after decree ' + (c + 1));
      check(JSON.stringify(before) !== JSON.stringify(after.m), 'meters change after decree ' + (c + 1) + ' ' + JSON.stringify(after.m));
      check(/choice-[abc]\.mp3/.test(after.src) && after.rs >= 2, 'reaction audio loaded');
      await page.evaluate(() => PC.finishScene());
      await page.waitForTimeout(500);
    }
    check(await page.evaluate(() => PC.state.phase === 'verdict'), 'Imperial Assessment reached after final decree');
    const verdict = await page.evaluate(() => ({ grade: document.getElementById('gradeLetter').textContent, title: document.getElementById('gradeTitle').textContent, store: localStorage.getItem('planetaryCommunique.v1'), picks: PC.state.picks.length, meters: document.getElementById('verdictMeters').textContent }));
    check(verdict.grade === 'S', 'best decrees earn Planet Earth Grade S (got ' + verdict.grade + ', ' + verdict.picks + ' decrees)');
    check(/PLANET EARTH GRADE/.test(verdict.title) && /CONTEMPT/.test(verdict.meters), 'assessment shows Planet Earth Grade and meters');
    check(verdict.store && verdict.store.includes('"S"'), 'grade saved to localStorage');

    // worst path gives a lower grade
    await page.click('#btnReplay');
    await page.waitForTimeout(400);
    for (const i of choiceIdx) {
      await page.evaluate((i) => PC.jumpTo(i), i);
      await page.waitForTimeout(300);
      await page.evaluate(() => PC.finishScene());
      await page.waitForTimeout(300);
      const worst = await page.evaluate((i) => { const pts = PC.state.ep.scenes[i].choice.options.map(x => x.points); return pts.indexOf(Math.min(...pts)); }, i);
      await page.keyboard.press(String(worst + 1));
      await page.waitForTimeout(300);
      await page.evaluate(() => PC.finishScene());
      await page.waitForTimeout(300);
    }
    const worstGrade = await page.evaluate(() => ({ phase: PC.state.phase, grade: document.getElementById('gradeLetter').textContent }));
    check(worstGrade.phase === 'verdict' && worstGrade.grade === 'C', 'weakest decrees earn grade C (got ' + worstGrade.grade + ')');

    // WATCH MODE
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    check(await page.evaluate(() => PC.state.phase === 'launch' && !document.getElementById('launch').classList.contains('hidden')), 'Escape returns to the title screen');
    await page.click('#btnWatch');
    await page.waitForTimeout(1000);
    st = await page.evaluate(() => ({ mode: PC.state.mode, rs: document.querySelector('video.show').readyState }));
    check(st.mode === 'watch', 'Watch Mode starts');
    check(st.rs >= 2, 'watch mode video loaded');
    for (const i of choiceIdx) {
      await page.evaluate((i) => PC.jumpTo(i), i);
      await page.waitForTimeout(300);
      await page.evaluate(() => PC.finishScene());
      await page.waitForTimeout(400);
      const ph = await page.evaluate(() => PC.state.phase);
      check(ph !== 'choice', 'watch mode does not pause at turning point in act ' + (i + 1) + ' (' + ph + ')');
    }
    check(await page.evaluate(() => PC.state.phase === 'verdict' && document.getElementById('gradeRow').classList.contains('hidden')), 'watch mode ends on assessment without grade');

    // archive
    await page.click('#btnArchiveEnd');
    await page.waitForTimeout(300);
    check((await page.$$('.ep-item')).length >= 1, 'archive lists communiqués');
    await page.keyboard.press('Escape');

    // intercepts from player
    await page.keyboard.press('i');
    await page.waitForTimeout(300);
    check(await page.evaluate(() => !document.getElementById('intercept').classList.contains('hidden')), 'Live Intercepts open from the player (I key)');
    await page.keyboard.press('Escape');

    // mode toggle
    await page.click('#btnReplay');
    await page.waitForTimeout(300);
    await page.click('#modePlay');
    check(await page.evaluate(() => PC.state.mode === 'play'), 'mode toggle switches to Play');

    const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, bw: document.body.scrollWidth }));
    check(ov.sw <= ov.iw && ov.bw <= ov.iw, 'no horizontal overflow (' + ov.sw + '/' + ov.iw + ')');
    const offscreen = await page.evaluate(() => ['btnArchive', 'btnPause', 'btnNext', 'btnPrev', 'modeWatch', 'btnIntercept', 'btnMute', 'btnCaptions'].filter(id => { const r = document.getElementById(id).getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1 || r.bottom > innerHeight + 1 || r.top < -1; }));
    check(offscreen.length === 0, 'controls inside viewport' + (offscreen.length ? ' offscreen: ' + offscreen.join(',') : ''));
    await page.screenshot({ path: '/tmp/pc-' + name + '.png' });
    check(errors.length === 0, 'no console/page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
    check(bad.length === 0, 'no 404s / failed requests' + (bad.length ? ': ' + bad.join(' | ') : ''));
    await ctx.close();
  }

  // offline fallback: block all external feeds
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, route => route.abort());
    await page.goto(base + '/games/planetary-communique/');
    await page.waitForSelector('body[data-ready="1"]');
    await page.waitForFunction(() => PC.intercept.updated !== null, null, { timeout: 40000 }).catch(() => {});
    const fb = await page.evaluate(() => ({ ok: PC.intercept.ok, n: PC.intercept.headlines.length, status: document.getElementById('feedStatus').textContent }));
    check(!fb.ok && fb.n >= 5 && /December 27, 2026/.test(fb.status), 'feed failure falls back to Dec 27, 2026 headlines (' + fb.n + ')');
    await ctx.close();
  }

  // arcade listing
  const games = fs.readFileSync(path.join(ROOT, 'games.js'), 'utf8');
  const pi = games.indexOf("slug: 'planetary-communique'");
  const others = [...games.matchAll(/slug: '([^']+)'/g)].map(m => m[1]);
  check(pi > 0 && others[0] === 'planetary-communique', 'listed first in games.js (' + others[0] + ')');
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
