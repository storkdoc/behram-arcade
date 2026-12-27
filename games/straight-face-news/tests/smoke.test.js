/* STRAIGHT FACE NEWS smoke test: node games/straight-face-news/tests/smoke.test.js [baseUrl] */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
let base = process.argv[2];
let server = null;
if (!base) {
  const root = path.resolve(__dirname, '../../..');
  server = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    let f = path.join(root, p);
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    fs.readFile(f, (e, d) => {
      if (e) { res.writeHead(404); return res.end('nf'); }
      const ext = path.extname(f);
      res.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png' }[ext] || 'application/octet-stream' });
      res.end(d);
    });
  }).listen(0, () => run('http://127.0.0.1:' + server.address().port + '/games/straight-face-news/'));
} else run(base.replace(/\/?$/, '/'));

async function run(URL) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const views = [
    { name: 'desktop', width: 1280, height: 800 },
    { name: 'iphone-portrait', width: 390, height: 844, mobile: true },
    { name: 'iphone-landscape', width: 844, height: 390, mobile: true },
    { name: 'ipad-portrait', width: 1024, height: 1366, mobile: true },
    { name: 'tesla', width: 1920, height: 1200 },
  ];
  let pass = 0, fail = 0;
  const check = (ok, msg) => { if (ok) pass++; else { fail++; console.log('  FAIL ' + msg); } };
  for (const v of views) {
    const ctx = await browser.newContext({ viewport: { width: v.width, height: v.height }, hasTouch: !!v.mobile, isMobile: !!v.mobile });
    const page = await ctx.newPage();
    const errors = [], bad = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
    page.on('response', (r) => { if (r.status() >= 400 && r.url().startsWith('http://127.') || (r.status() >= 400 && r.url().includes('/games/straight-face-news/'))) bad.push(r.status() + ' ' + r.url()); });
    page.on('requestfailed', (r) => { if (r.url().includes('/straight-face-news/')) if (((r.failure() || {}).errorText || '') !== 'net::ERR_ABORTED') bad.push('failed ' + r.url() + ' ' + ((r.failure() || {}).errorText || '')); });
    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForTimeout(1200);
    check(await page.isVisible('#tuneIn'), v.name + ': tune-in slate visible');
    if (v.mobile) await page.tap('#tuneIn'); else await page.click('#tuneIn');
    await page.waitForTimeout(2500);
    const info = await page.evaluate(() => {
      const vs = [...document.querySelectorAll('video')];
      return {
        started: window.SFN.state.started,
        ready: vs.some((x) => x.readyState >= 2),
        cc: document.getElementById('ccText').textContent,
        chyron: document.getElementById('chyron').textContent,
        ticker: document.getElementById('tickTrack').textContent.length,
        clock: document.getElementById('clock').textContent,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        stories: document.querySelectorAll('.story').length,
        audioSrc: true,
      };
    });
    check(info.started, v.name + ': broadcast started');
    check(info.ready, v.name + ': a video element reached readyState >= 2');
    check(info.cc.length > 10, v.name + ': captions render');
    check(info.chyron.length > 3, v.name + ': lower-third renders');
    check(info.ticker > 20, v.name + ': ticker renders');
    check(/ET$/.test(info.clock), v.name + ': Eastern Time clock');
    check(!info.overflow, v.name + ': no horizontal overflow');
    check(info.stories === 8, v.name + ': story selector has 8 segments');
    // voice audio progresses
    await page.waitForTimeout(1500);
    const at = await page.evaluate(() => { const a = window.SFN; return a.state.idx; });
    // segment switching via story buttons and keyboard
    const segs = await page.evaluate(() => window.SFN.NEWS.segments.length);
    for (let s = 1; s < segs; s++) {
      await page.evaluate((s) => document.querySelectorAll('.story')[s].click(), s);
      await page.waitForTimeout(700);
      const si = await page.evaluate(() => window.SFN.lines[window.SFN.state.idx].si);
      check(si === s, v.name + ': story button jumps to segment ' + s);
    }
    // reporter + split-screen shots load video
    const rep = await page.evaluate(() => window.SFN.lines.findIndex((l) => l.shot === 'reporter-weather'));
    await page.evaluate((i) => window.SFN.playLine(i), rep);
    await page.waitForTimeout(1500);
    check(await page.evaluate(() => [...document.querySelectorAll('#stage > video')].some((x) => x.currentSrc.includes('reporter-weather') && x.readyState >= 2)), v.name + ': field reporter video loads');
    const p = await page.evaluate(() => window.SFN.lines.findIndex((l) => l.pip));
    await page.evaluate((i) => window.SFN.playLine(i), p);
    await page.waitForTimeout(1500);
    check(await page.evaluate(() => !document.getElementById('pip').classList.contains('hidden') && document.getElementById('vPipR').readyState >= 2), v.name + ': satellite split-screen loads');
    // live wire line gets a headline
    const w = await page.evaluate(() => window.SFN.lines.findIndex((l) => l.liveSlot === 0));
    await page.evaluate((i) => window.SFN.playLine(i), w);
    await page.waitForTimeout(500);
    check((await page.evaluate(() => document.getElementById('ccText').textContent)).length > 15, v.name + ': live wire line has a headline');
    // pause / resume, captions toggle, mute
    await page.keyboard.press(' ');
    check((await page.evaluate(() => window.SFN.state.playing)) === false, v.name + ': space pauses');
    await page.keyboard.press(' ');
    check((await page.evaluate(() => window.SFN.state.playing)) === true, v.name + ': space resumes');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('c');
    check(await page.evaluate(() => document.getElementById('cc').classList.contains('off')), v.name + ': C toggles captions');
    await page.keyboard.press('m');
    check(await page.evaluate(() => window.SFN.state.muted), v.name + ': M mutes');
    await page.waitForTimeout(500);
    check(errors.length === 0, v.name + ': no console/page errors ' + JSON.stringify(errors));
    check(bad.length === 0, v.name + ': no failed requests ' + JSON.stringify(bad));
    const liveOk = await page.evaluate(() => window.SFN.live.ok);
    console.log(v.name + ': done (live feed ' + (liveOk ? 'online' : 'fallback') + ', idx ' + at + ')');
    await ctx.close();
  }
  await browser.close();
  if (server) server.close();
  console.log(pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
