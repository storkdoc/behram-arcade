const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '../../..');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mp4': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp'
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      let filePath = path.join(ROOT, urlPath === '/' ? 'index.html' : urlPath);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      }
      if (!fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath);
      const stat = fs.statSync(filePath);
      const ct = MIME[ext] || 'application/octet-stream';
      const range = req.headers.range;
      if (range) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(range);
        const start = m && m[1] ? parseInt(m[1], 10) : 0;
        const end = m && m[2] ? parseInt(m[2], 10) : stat.size - 1;
        res.writeHead(206, {
          'Content-Type': ct,
          'Accept-Ranges': 'bytes',
          'Content-Range': 'bytes ' + start + '-' + end + '/' + stat.size,
          'Content-Length': (end - start + 1)
        });
        fs.createReadStream(filePath, { start, end }).pipe(res);
      } else {
        res.writeHead(200, {
          'Content-Type': ct,
          'Accept-Ranges': 'bytes',
          'Content-Length': stat.size
        });
        fs.createReadStream(filePath).pipe(res);
      }
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port });
    });
  });
}

(async () => {
  const failures = [];
  const assert = (cond, msg) => {
    if (!cond) failures.push(msg);
  };

  // Static content checks
  const gameDir = path.join(ROOT, 'games/alex-talks');
  const sets = JSON.parse(fs.readFileSync(path.join(gameDir, 'sets.json'), 'utf8'));
  assert(sets.show === 'ALEX TALKS', 'sets.show must be ALEX TALKS');
  assert(sets.sets.length === 5, 'Expected 5 sets, got ' + sets.sets.length);
  const totalJokes = sets.sets.reduce((n, s) => n + s.jokes.length, 0);
  assert(totalJokes === 35, 'Expected 35 jokes, got ' + totalJokes);

  // Check zero back-to-back clip repeats & all assets exist
  for (const s of sets.sets) {
    assert(fs.existsSync(path.join(gameDir, s.audio)), 'Missing audio: ' + s.audio);
    let lastClip = null;
    for (const j of s.jokes) {
      assert(fs.existsSync(path.join(gameDir, j.stageClip)), 'Missing stageClip: ' + j.stageClip);
      assert(fs.existsSync(path.join(gameDir, j.stagePoster)), 'Missing stagePoster: ' + j.stagePoster);
      assert(j.stageClip !== lastClip, 'Back-to-back clip repeat: ' + j.stageClip + ' in ' + s.id);
      lastClip = j.stageClip;
      if (j.audClip) {
        assert(fs.existsSync(path.join(gameDir, j.audClip)), 'Missing audClip: ' + j.audClip);
        assert(fs.existsSync(path.join(gameDir, j.audPoster)), 'Missing audPoster: ' + j.audPoster);
        assert(j.audClip !== lastClip, 'Back-to-back clip repeat: ' + j.audClip);
        lastClip = j.audClip;
      }
    }
  }

  // Forbidden terms check in show files (allow Behram Arcade in <title> only if needed? Wait: check NO Behram anywhere!)
  const forbidden = [/martin vale/i, /still life/i, /steven wright/i, /alex, unplugged/i, /alex the comic/i, /behram/i];
  for (const f of ['sets.json', 'game.js', 'style.css', 'index.html']) {
    const txt = fs.readFileSync(path.join(gameDir, f), 'utf8');
    for (const rx of forbidden) {
      if (rx.test(txt)) failures.push('Forbidden pattern ' + rx + ' found in ' + f);
    }
  }

  const { server, port } = await startServer();
  const baseUrl = 'http://127.0.0.1:' + port + '/games/alex-talks/';
  const chromePath = ['/usr/bin/google-chrome-stable', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => fs.existsSync(p));
  const browser = await chromium.launch({ headless: true, executablePath: chromePath });

  const viewports = [
    { name: 'desktop', width: 1440, height: 900 },
    { name: 'iphone-portrait', width: 390, height: 844 },
    { name: 'iphone-landscape', width: 844, height: 390 },
    { name: 'ipad', width: 1024, height: 768 },
    { name: 'tesla', width: 1280, height: 720 }
  ];

  try {
    for (const vp of viewports) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await ctx.newPage();
      const errors = [];
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('pageerror', (e) => errors.push(String(e)));

      await page.goto(baseUrl, { waitUntil: 'networkidle' });
      await page.waitForSelector('#featureTitle');

      const titleText = await page.textContent('.brand');
      assert(titleText && titleText.includes('ALEX') && titleText.includes('TALKS'), vp.name + ': brand title missing');

      const overflowLaunch = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
      assert(!overflowLaunch, vp.name + ': horizontal overflow on launch');

      // Start playback
      await page.click('#btnPlay');
      await page.waitForTimeout(350);
      const playerVisible = await page.evaluate(() => !document.getElementById('player').classList.contains('hidden'));
      assert(playerVisible, vp.name + ': player did not open');

      // Skip to joke 2
      await page.click('#btnNext');
      await page.waitForTimeout(250);
      const counter = await page.textContent('#jokeCounter');
      assert(counter && counter.trim() === '2 / 7', vp.name + ': expected 2 / 7 after next, got ' + counter);

      // Toggle captions & mute
      await page.keyboard.press('c');
      const capOff = await page.evaluate(() => document.getElementById('captions').classList.contains('off'));
      assert(capOff, vp.name + ': captions did not toggle off');
      await page.keyboard.press('c');

      await page.keyboard.press('m');
      const isMuted = await page.evaluate(() => document.getElementById('audio').muted);
      assert(isMuted, vp.name + ': mute did not toggle');

      // Open set drawer & switch to Set 3
      await page.click('#btnSets');
      await page.waitForSelector('.set-item');
      const setCount = await page.locator('.set-item').count();
      assert(setCount === 5, vp.name + ': drawer expected 5 sets, got ' + setCount);
      await page.locator('.set-item').nth(2).click();
      await page.waitForTimeout(250);
      const badgeText = await page.textContent('#setBadge');
      assert(badgeText && badgeText.trim() === 'SET 3', vp.name + ': expected SET 3, got ' + badgeText);

      // Go home
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      const backHome = await page.evaluate(() => !document.getElementById('launch').classList.contains('hidden'));
      assert(backHome, vp.name + ': Escape did not return to launch');

      assert(errors.length === 0, vp.name + ': runtime errors: ' + errors.join(' | '));
      await ctx.close();
      console.log('PASS viewport:', vp.name);
    }
  } finally {
    await browser.close();
    server.close();
  }

  if (failures.length) {
    console.error('FAILURES (' + failures.length + '):');
    for (const f of failures) console.error(' -', f);
    process.exit(1);
  }
  console.log('ALL SMOKE TESTS PASSED (0 failures)');
})();
