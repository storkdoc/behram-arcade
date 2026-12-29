/* Generic smoke test for STRAIGHT FACE NEWS (works across any daily episode) */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const GAME_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(GAME_DIR, '..', '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mp4': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      const rel = cleanUrl.replace(/^\/+/, '');
      const full = path.join(REPO_ROOT, rel.endsWith('/') || !rel ? path.join(rel, 'index.html') : rel);
      if (!full.startsWith(REPO_ROOT) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.writeHead(404); res.end('Not found'); return;
      }
      const ext = path.extname(full);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(full).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

function assert(cond, msg) {
  if (!cond) throw new Error('ASSERTION FAILED: ' + msg);
}

const VIEWPORTS = [
  { name: 'Desktop', width: 1440, height: 900 },
  { name: 'iPhone Portrait', width: 390, height: 844 },
  { name: 'iPhone Landscape', width: 844, height: 390 },
  { name: 'iPad', width: 1024, height: 768 },
  { name: 'Tesla', width: 1280, height: 800 },
];

(async () => {
  // 1. Static manifest & episode validation (data-driven, no hardcoded IDs)
  const manifestPath = path.join(GAME_DIR, 'episodes', 'index.json');
  assert(fs.existsSync(manifestPath), 'episodes/index.json must exist');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert(Array.isArray(manifest.episodes) && manifest.episodes.length >= 1, 'manifest must have >=1 episode');
  assert(manifest.latest === manifest.episodes[0].id, 'manifest.latest must match first episode');

  const latestMeta = manifest.episodes[0];
  const epPath = path.join(GAME_DIR, latestMeta.file);
  assert(fs.existsSync(epPath), 'latest episode file must exist: ' + latestMeta.file);
  const ep = JSON.parse(fs.readFileSync(epPath, 'utf8'));
  assert(ep.segments && ep.segments.length >= 3, 'episode must have >=3 segments');

  // Voice-gender matching check
  const MALE_VOICES = /(Christopher|Guy|Eric|Davis|Andrew|Brian|Tony|Roger)/i;
  const FEMALE_VOICES = /(Aria|Jenny|Ava|Emma|Michelle|Sara|Ana)/i;
  for (const [k, c] of Object.entries(ep.cast)) {
    if (c.gender === 'male') assert(MALE_VOICES.test(c.voice), 'Male cast ' + k + ' must use male voice, got ' + c.voice);
    if (c.gender === 'female') assert(FEMALE_VOICES.test(c.voice), 'Female cast ' + k + ' must use female voice, got ' + c.voice);
  }

  // Strict no-repeat & no-loop video check across the entire latest episode
  let prevClip = '';
  let lineCount = 0;
  let shotCount = 0;
  for (const seg of ep.segments) {
    assert(seg.id !== 'wire', 'Templated spoken Live Wire segment must not exist');
    for (const ln of seg.lines) {
      lineCount++;
      assert(ln.audio && fs.existsSync(path.join(GAME_DIR, ln.audio)), 'Missing audio file: ' + ln.audio);
      assert(Array.isArray(ln.shots) && ln.shots.length >= 1, 'Line must have shots array: ' + ln.id);
      let covered = 0;
      for (const s of ln.shots) {
        shotCount++;
        assert(s.clip !== prevClip, 'Back-to-back clip repeat on ' + ln.id + ': ' + s.clip);
        const m = ep.media[s.clip];
        assert(m && fs.existsSync(path.join(GAME_DIR, m.src)), 'Missing media clip: ' + s.clip);
        if (m.dur) assert(s.dur <= m.dur, 'Shot dur exceeds clip dur (would loop) on ' + ln.id + ': ' + s.clip);
        covered += s.dur;
        prevClip = s.clip;
      }
      if (ln.duration) assert(covered + 0.1 >= ln.duration, 'Shots undercover audio on ' + ln.id);
    }
  }
  console.log('[STATIC PASS] Latest episode ' + ep.id + ': ' + lineCount + ' lines, ' + shotCount + ' non-repeating shots, voices & assets verified.');

  // 2. Browser tests across all 5 viewports
  const { server, port } = await startServer();
  const launchOpts = fs.existsSync('/usr/bin/google-chrome') ? { executablePath: '/usr/bin/google-chrome' } : {};
  const browser = await chromium.launch(launchOpts);
  try {
    for (const vp of VIEWPORTS) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push('console.error: ' + m.text()); });
      page.on('response', (r) => {
        const u = r.url();
        if (u.startsWith('http://127.0.0.1:' + port) && r.status() >= 400) {
          errors.push('HTTP ' + r.status() + ' ' + u);
        }
      });

      const baseUrl = 'http://127.0.0.1:' + port + '/games/straight-face-news/';
      await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.SFN && window.SFN.state && window.SFN.state.ready, { timeout: 10000 });

      // Ensure no <video> has loop attribute
      const anyLoop = await page.evaluate(() => Array.from(document.querySelectorAll('video')).some((v) => v.loop || v.hasAttribute('loop')));
      assert(!anyLoop, vp.name + ': video elements must not have loop attribute');

      // Check latest episode loaded by default
      const loadedId = await page.evaluate(() => window.SFN.episode.id);
      assert(loadedId === manifest.latest, vp.name + ': expected latest ' + manifest.latest + ', got ' + loadedId);

      // Click Tune In
      await page.click('#tuneIn');
      await page.waitForTimeout(500);
      const playing = await page.evaluate(() => window.SFN.state.playing && window.SFN.state.started);
      assert(playing, vp.name + ': broadcast did not start after Tune In');

      // Check caption & chyron populated
      const caption = await page.textContent('#ccText');
      assert(caption && caption.trim().length > 5, vp.name + ': caption text empty');

      // Jump to segment 2 & verify clip switched
      await page.click('#btnNext');
      await page.waitForTimeout(300);
      const segIdx = await page.evaluate(() => window.SFN.lines[window.SFN.state.idx].si);
      assert(segIdx === 1, vp.name + ': btnNext did not advance to segment 1');

      // Pause & resume
      await page.click('#btnPlay');
      await page.waitForTimeout(150);
      const isPaused = await page.evaluate(() => !window.SFN.state.playing);
      assert(isPaused, vp.name + ': pause failed');
      await page.click('#btnPlay');
      await page.waitForTimeout(150);

      // Check horizontal overflow
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert(overflow <= 2, vp.name + ': horizontal overflow of ' + overflow + 'px');

      // On Desktop, also verify ?ep= query param loads archive episode cleanly
      if (vp.name === 'Desktop' && manifest.episodes.length > 1) {
        const archiveId = manifest.episodes[1].id;
        await page.goto(baseUrl + '?ep=' + encodeURIComponent(archiveId), { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => window.SFN && window.SFN.state && window.SFN.state.ready, { timeout: 10000 });
        const archLoaded = await page.evaluate(() => window.SFN.episode.id);
        assert(archLoaded === archiveId, 'Query param ?ep=' + archiveId + ' did not load archive episode');
      }

      assert(errors.length === 0, vp.name + ' had errors: ' + errors.join('; '));
      console.log('[PASS] ' + vp.name + ' (' + vp.width + 'x' + vp.height + ') — 0 errors, overflow=' + overflow + 'px');
      await ctx.close();
    }
    console.log('ALL SMOKE TESTS PASSED (0 failures).');
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
