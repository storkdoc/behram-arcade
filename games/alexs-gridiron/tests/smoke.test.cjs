/* Browser smoke: desktop, phone, tablet. */
const { chromium } = require('playwright-core');
const BASE = process.env.BASE || 'http://localhost:8080/';
const URL = BASE + 'games/alexs-gridiron/';
let fails = 0;
const check = (ok, msg) => { if (!ok) fails++; console.log(ok ? '  PASS' : '  FAIL', msg); };

async function run(name, opts) {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const c = await b.newContext(opts);
  const p = await c.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await p.waitForFunction(() => window.GRIDIRON && GRIDIRON.screen === 'title' && GRIDIRON.ready, null, { timeout: 45000 });
  const labels = await p.evaluate(() => [...document.querySelectorAll('#title button')].map(b => b.textContent));
  check(labels.includes('FOURTH & ONE') && labels.includes('PLAY NOW') && labels.includes('TWO-PLAYER (ONLINE)') && labels.includes('JOIN TWO-PLAYER GAME IN PROGRESS'), name + ' title menu');
  await p.click('#btnFourth');
  await p.waitForSelector('#setup.on');
  const roles = await p.evaluate(() => document.querySelectorAll('#rolePick button').length);
  check(roles === 22, name + ' offers all 22 roles', roles);
  await p.click('#btnSetupGo');
  await p.waitForSelector('#callscr.on');
  const cards = await p.evaluate(() => document.querySelectorAll('#playCards button').length);
  check(cards >= 3, name + ' Fourth & One play cards', cards);
  await p.click('#btnLock');
  await p.waitForFunction(() => window.GRIDIRON && GRIDIRON.G && GRIDIRON.G.phase === 'presnap' && GRIDIRON.screen === 'play', null, { timeout: 8000 });
  const pre = await p.evaluate(() => ({ commentary: GRIDIRON.G.commentary, phase: GRIDIRON.G.phase }));
  check(pre.phase === 'presnap' && !/snap/i.test(pre.commentary || ''), name + ' holds a pre-snap look', pre);
  if (opts.hasTouch) await p.click('#tSnap');
  else await p.keyboard.press('Space');
  await p.waitForFunction(() => window.GRIDIRON && GRIDIRON.G && GRIDIRON.G.phase === 'live', null, { timeout: 4000 });
  await p.waitForTimeout(700);
  const live = await p.evaluate(() => ({ players: GRIDIRON.G.players.length, phase: GRIDIRON.G.phase, screen: GRIDIRON.screen }));
  check(live.players === 22, name + ' 22 athletes on the field', live);
  if (opts.hasTouch) {
    const touch = await p.evaluate(() => document.getElementById('touch').classList.contains('on') || getComputedStyle(document.getElementById('touch')).display !== 'none');
    check(await p.evaluate(() => document.getElementById('touch').classList.contains('on')), name + ' touch controls visible');
  }
  await p.waitForFunction(() => window.GRIDIRON && (GRIDIRON.screen === 'film' || (GRIDIRON.G && GRIDIRON.G.phase === 'dead')), null, { timeout: 35000 });
  const film = await p.evaluate(() => ({ screen: GRIDIRON.screen, grade: GRIDIRON.G.grade && GRIDIRON.G.grade.text }));
  check(film.screen === 'film' && film.grade, name + ' Film Room after the whistle', film);
  check(errs.length === 0, name + ' no page errors', errs.slice(0, 3));
  await b.close();
}

(async () => {
  console.log('== DESKTOP');
  await run('desktop', { viewport: { width: 1280, height: 720 } });
  console.log('== PHONE');
  await run('phone', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  console.log('== TABLET');
  await run('tablet', { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  if (fails) { console.log(fails + ' FAILED'); process.exit(1); }
  console.log('SMOKE PASSED');
})().catch(e => { console.error(e); process.exit(1); });
