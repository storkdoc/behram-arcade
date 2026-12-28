// DEED & DESIST smoke test. Serves the repo root itself and checks desktop, iPhone portrait/landscape, iPad and Tesla sizes.
// Run: node games/deed-and-desist/tests/smoke.test.js
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../../..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png' };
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

(async () => {
  await new Promise(r => server.listen(0, r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=swiftshader'] });

  // manifest sanity
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'games/deed-and-desist/episodes.json'), 'utf8'));
  check(manifest.episodes.length >= 2, 'manifest has at least 2 episodes');
  for (const ep of manifest.episodes) {
    check(ep.scenes.length >= 5 && ep.scenes.length <= 6, ep.id + ' has 5-6 acts');
    const choices = ep.scenes.filter(s => s.choice);
    const straight = ep.format === 'straight-through';
    if (straight) check(choices.length === 0, ep.id + ' is straight-through with no choice stops');
    else check(choices.length >= 2 && choices.length <= 3, ep.id + ' has 2-3 choice points');
    check(choices.every(s => s.choice.options.length === 3), ep.id + ' choices have 3 options');
    check(!ep.scenes[ep.scenes.length - 1].choice, ep.id + ' final act has no choice');
    const files = [ep.poster];
    ep.scenes.forEach(s => { files.push(s.video, s.audio); if (s.clips) s.clips.forEach(c => { files.push(c, c.replace(/\.mp4$/, '.jpg')); }); if (s.choice) s.choice.options.forEach(o => files.push(o.reactionAudio)); });
    if (ep.scenes.some(s => s.clips && s.clips.length)) {
      let prevLast = null, okSeq = true, why = [];
      ep.scenes.forEach((s, i) => {
        const clips = (s.clips && s.clips.length) ? s.clips : [s.video];
        if (clips.length < 2) { okSeq = false; why.push('act ' + (i + 1) + ' has fewer than 2 shots'); }
        for (let k = 1; k < clips.length; k++) if (clips[k] === clips[k - 1]) { okSeq = false; why.push('repeat in act ' + (i + 1)); }
        if (prevLast && clips[0] === prevLast) { okSeq = false; why.push('act ' + (i + 1) + ' opens on the clip that ended the previous act'); }
        prevLast = clips[clips.length - 1];
      });
      const all = ep.scenes.flatMap(s => s.clips || [s.video]);
      check(okSeq && new Set(all).size === all.length, ep.id + ' multi-shot acts use distinct clips, never back-to-back (' + all.length + ' shots)' + (why.length ? ': ' + why.join('; ') : ''));
    }
    const missing = files.filter(f => !f || !fs.existsSync(path.join(ROOT, 'games/deed-and-desist', f)));
    check(missing.length === 0, ep.id + ' all referenced assets exist' + (missing.length ? ' missing: ' + missing.join(',') : ''));
  }
  const voices = new Set(manifest.episodes.map(e => e.narratorVoice.voice));
  check(voices.size === manifest.episodes.length || manifest.episodes.length > 3, 'launch episodes use different narrator voices');

  for (const [name, viewport, hasTouch] of VIEWS) {
    console.log('\n[' + name + ' ' + viewport.width + 'x' + viewport.height + ']');
    const ctx = await browser.newContext({ viewport, hasTouch, isMobile: hasTouch });
    const page = await ctx.newPage();
    const errors = [], bad = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('response', r => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url()); });
    page.on('requestfailed', r => { if (!/ERR_ABORTED/.test(r.failure() && r.failure().errorText || '')) bad.push('failed ' + r.url()); });

    await page.goto(base + '/games/deed-and-desist/');
    await page.waitForSelector('body[data-ready="1"]');
    const feat = await page.evaluate(() => { const f = DD.pickFeatured(DD.state.episodes); return { id: f.id, title: document.getElementById('featureTitle').textContent }; });
    check(!!feat.id && feat.title.length > 0, 'launch screen features an edition (' + feat.id + ')');
    // ET selection rules
    const sel = await page.evaluate(() => {
      const eps = [
        { id: 'd-m', date: '2026-12-27', edition: 'morning' }, { id: 'd-e', date: '2026-12-27', edition: 'evening' },
        { id: 'n-m', date: '2026-12-28', edition: 'morning' }
      ];
      const sorted = eps.slice().sort((a, b) => b.date.localeCompare(a.date) || ((b.edition === 'evening') - (a.edition === 'evening')));
      return [DD.pickFeatured(sorted, { date: '2026-12-27', hour: 9 }).id, DD.pickFeatured(sorted, { date: '2026-12-27', hour: 18 }).id, DD.pickFeatured(sorted.filter(e => e.id !== 'n-m'), { date: '2026-12-29', hour: 8 }).id];
    });
    check(sel[0] === 'd-m' && sel[1] === 'd-e' && sel[2] === 'd-e', 'edition selection: morning before 5 PM ET, evening after, fallback to latest (' + sel.join(',') + ')');
    const et = await page.evaluate(() => DD.easternNow(new Date('2026-12-27T23:30:00Z')));
    check(et.date === '2026-12-27' && et.hour === 18, 'Eastern Time conversion (' + JSON.stringify(et) + ')');

    // PLAY MODE (straight-through episodes have no choices, so play a choice episode here)
    const featHasChoices = await page.evaluate(() => DD.state.episodes.find(e => e.id === document.querySelector('#featureTitle') && false) ? true : DD.pickFeatured(DD.state.episodes).scenes.some(s => s.choice));
    if (featHasChoices) await page.click('#btnPlay');
    else {
      await page.click('#btnArchiveLaunch');
      await page.waitForTimeout(300);
      const cid = await page.evaluate(() => DD.state.episodes.find(e => e.scenes.some(s => s.choice)).id);
      await page.click('.ep-item[data-id="' + cid + '"] [data-act="play"]');
    }
    await page.waitForTimeout(1200);
    let st = await page.evaluate(() => ({ mode: DD.state.mode, phase: DD.state.phase, ep: DD.state.ep.id, rs: document.querySelector('video.show').readyState, ap: !document.getElementById('narration').paused, t: document.getElementById('narration').currentTime }));
    check(st.mode === 'play' && st.phase === 'scene', 'Play Mode starts');
    check(st.rs >= 2, 'video loaded (readyState ' + st.rs + ')');
    check(st.t > 0 || st.ap, 'narration audio playing');
    const audioOk = await page.evaluate(async () => { const a = document.getElementById('narration'); return a.readyState >= 2 && isFinite(a.duration) && a.duration > 5; });
    check(audioOk, 'narration audio loaded');
    await page.waitForTimeout(800);
    check((await page.textContent('#captionText')).length > 0, 'captions shown');

    // go to first choice act and finish it
    const choiceIdx = await page.evaluate(() => DD.state.ep.scenes.findIndex(s => s.choice));
    await page.evaluate((i) => DD.jumpTo(i), choiceIdx);
    await page.waitForTimeout(600);
    await page.evaluate(() => DD.finishScene());
    await page.waitForTimeout(400);
    check(await page.evaluate(() => DD.state.phase === 'choice' && !document.getElementById('choiceLayer').classList.contains('hidden')), 'choice overlay appears at turning point');
    check((await page.$$('.choice-card')).length === 3, 'three move options');
    const before = await page.evaluate(() => Object.assign({}, DD.state.meters));
    await page.click('.choice-card[data-k="1"]');
    await page.waitForTimeout(900);
    const after = await page.evaluate(() => ({ m: DD.state.meters, phase: DD.state.phase, src: document.getElementById('narration').currentSrc, rs: document.getElementById('narration').readyState }));
    check(after.phase === 'reaction', 'reaction plays after choosing');
    check(JSON.stringify(before) !== JSON.stringify(after.m), 'meters change after move (' + JSON.stringify(after.m) + ')');
    check(/choice-b\.mp3/.test(after.src) && after.rs >= 2, 'reaction audio loaded');
    await page.evaluate(() => DD.finishScene());
    await page.waitForTimeout(500);
    check(await page.evaluate((i) => DD.state.idx === i + 1 && DD.state.phase === 'scene', choiceIdx), 'story advances after reaction');

    // remaining choices: pick option 1 (surgical) via keyboard
    const rest = await page.evaluate(() => DD.state.ep.scenes.map((s, i) => s.choice ? i : -1).filter(i => i >= 0));
    for (const i of rest) {
      const done = await page.evaluate((i) => DD.state.picks.some(p => p.idx === i), i);
      if (done) continue;
      await page.evaluate((i) => DD.jumpTo(i), i);
      await page.waitForTimeout(300);
      await page.evaluate(() => DD.finishScene());
      await page.waitForTimeout(300);
      await page.keyboard.press('2');
      await page.waitForTimeout(400);
      await page.evaluate(() => DD.finishScene());
      await page.waitForTimeout(300);
    }
    await page.evaluate(() => DD.jumpTo(DD.state.ep.scenes.length - 1));
    await page.waitForTimeout(400);
    await page.evaluate(() => DD.finishScene());
    await page.waitForTimeout(600);
    const verdict = await page.evaluate(() => ({ phase: DD.state.phase, grade: document.getElementById('gradeLetter').textContent, store: localStorage.getItem('deedAndDesist.v1'), picks: DD.state.picks.length }));
    check(verdict.phase === 'verdict', 'verdict screen reached');
    check(['S', 'A', 'B', 'C'].includes(verdict.grade), 'payback grade shown (' + verdict.grade + ', ' + verdict.picks + ' moves)');
    check(verdict.store && verdict.store.includes(verdict.grade), 'grade saved to localStorage');

    // WATCH MODE via archive, other edition
    await page.click('#btnArchiveEnd');
    await page.waitForTimeout(300);
    const items = await page.$$('.ep-item');
    check(items.length >= 2, 'archive lists episodes (' + items.length + ')');
    const ids = await page.$$eval('.ep-item', els => els.map(e => e.dataset.id));
    check(ids.some(i => i.endsWith('morning')) && ids.some(i => i.endsWith('evening')), 'archive has morning and evening editions');
    const other = ids.find(i => i !== verdict && i !== feat.id) || ids[1];
    const target = ids.find(i => i !== feat.id);
    await page.click('.ep-item[data-id="' + target + '"] [data-act="watch"]');
    await page.waitForTimeout(1000);
    st = await page.evaluate(() => ({ mode: DD.state.mode, ep: DD.state.ep.id, badge: document.getElementById('editionBadge').textContent, rs: document.querySelector('video.show').readyState }));
    check(st.mode === 'watch' && st.ep === target, 'archive switches to other edition in Watch Mode (' + st.ep + ', ' + st.badge + ')');
    check(st.rs >= 2, 'watch mode video loaded');
    const wChoices = await page.evaluate(() => DD.state.ep.scenes.map((s, i) => s.choice ? i : -1).filter(i => i >= 0));
    for (const i of wChoices) {
      await page.evaluate((i) => DD.jumpTo(i), i);
      await page.waitForTimeout(300);
      await page.evaluate(() => DD.finishScene());
      await page.waitForTimeout(400);
      const ph = await page.evaluate(() => DD.state.phase);
      check(ph !== 'choice', 'watch mode does not pause at choice in act ' + (i + 1) + ' (' + ph + ')');
    }
    await page.evaluate(() => DD.jumpTo(DD.state.ep.scenes.length - 1));
    await page.waitForTimeout(300);
    await page.evaluate(() => DD.finishScene());
    await page.waitForTimeout(500);
    check(await page.evaluate(() => DD.state.phase === 'verdict' && document.getElementById('gradeRow').classList.contains('hidden')), 'watch mode ends on verdict without grade');

    // toggle to play mode (straight-through episodes have no mode toggle, meters or grade)
    const watchedStraight = await page.evaluate(() => DD.isStraight(DD.state.ep));
    await page.click('#btnReplay');
    await page.waitForTimeout(300);
    if (watchedStraight) {
      const ui = await page.evaluate(() => ({ meters: getComputedStyle(document.getElementById('meters')).display, toggle: getComputedStyle(document.querySelector('.mode-toggle')).display, straight: DD.state.straight }));
      check(ui.straight && ui.meters === 'none' && ui.toggle === 'none', 'straight-through episode hides meters and mode toggle (' + JSON.stringify(ui) + ')');
    } else {
      await page.click('#modePlay');
      check(await page.evaluate(() => DD.state.mode === 'play'), 'mode toggle switches to Play');
    }

    // STRAIGHT-THROUGH episode: plays through every act with no choice stops, meters or grade, cutting between distinct shots
    const sid = await page.evaluate(() => { const e = DD.state.episodes.find(e => DD.isStraight(e)); return e ? e.id : null; });
    if (sid) {
      await page.goto(base + '/games/deed-and-desist/?ep=' + sid);
      await page.waitForSelector('body[data-ready="1"]');
      await page.click('#btnPlay');
      await page.waitForTimeout(1200);
      const s0 = await page.evaluate(() => ({ ep: DD.state.ep.id, straight: DD.state.straight, phase: DD.state.phase, meters: getComputedStyle(document.getElementById('meters')).display, badge: document.getElementById('speakerBadge').textContent, shots: DD.state.shots.length }));
      check(s0.ep === sid && s0.straight && s0.phase === 'scene', 'straight-through episode starts (' + sid + ')');
      check(s0.meters === 'none', 'straight-through episode shows no meters');
      check(s0.shots >= 2, 'straight-through act has multiple shots (' + s0.shots + ')');
      const nActs = await page.evaluate(() => DD.state.ep.scenes.length);
      let choiceSeen = false;
      for (let i = 0; i < nActs; i++) {
        await page.evaluate((i) => DD.jumpTo(i), i);
        await page.waitForTimeout(250);
        await page.evaluate(() => DD.finishScene());
        await page.waitForTimeout(250);
        if (await page.evaluate(() => DD.state.phase === 'choice')) choiceSeen = true;
      }
      await page.waitForTimeout(300);
      const s1 = await page.evaluate(() => ({ phase: DD.state.phase, gradeHidden: document.getElementById('gradeRow').classList.contains('hidden'), log: DD.state.shotLog.map(x => x.clip), badges: document.getElementById('speakerBadge').textContent }));
      check(!choiceSeen, 'straight-through episode never stops for a choice');
      check(s1.phase === 'verdict' && s1.gradeHidden, 'straight-through episode ends on verdict without grade');
      let rep2 = false;
      for (let k = 1; k < s1.log.length; k++) if (s1.log[k] === s1.log[k - 1]) rep2 = true;
      check(!rep2 && s1.log.length >= nActs, 'no clip played back-to-back across act boundaries (' + s1.log.length + ' shots logged)');
    }

    const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, bw: document.body.scrollWidth }));
    check(ov.sw <= ov.iw && ov.bw <= ov.iw, 'no horizontal overflow (' + ov.sw + '/' + ov.iw + ')');
    const offscreen = await page.evaluate(() => ['btnArchive', 'btnPause', 'btnNext', 'modeWatch'].filter(id => { const r = document.getElementById(id).getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1; }));
    check(offscreen.length === 0, 'controls inside viewport' + (offscreen.length ? ' offscreen: ' + offscreen.join(',') : ''));
    check(errors.length === 0, 'no console/page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
    check(bad.length === 0, 'no 404s / failed requests' + (bad.length ? ': ' + bad.join(' | ') : ''));
    await ctx.close();
  }

  // arcade listing
  const games = fs.readFileSync(path.join(ROOT, 'games.js'), 'utf8');
  check(games.indexOf("slug: 'deed-and-desist'") > 0 && games.indexOf("slug: 'deed-and-desist'") < games.indexOf("slug: 'straight-face-news'"), 'listed first in games.js');

  await browser.close();
  server.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
