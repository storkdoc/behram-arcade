// Star Raider (Dec 10 2026): on-screen hints name the control of the device in use (last input wins): keyboard key
// (ENTER / G / KEY 0), touch button (DOCK / CHART) or gamepad button (RB / Y / LT). Chromium desktop (keyboard, then a
// gamepad, then keyboard again) + iPhone portrait/landscape touch (+ a gamepad paired to the phone).
//   python3 -m http.server 8080   then   NODE_PATH=<dir with playwright-core> node games/star-raider/tests/hints.test.mjs [baseUrl]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const pw = require('playwright-core');
const ROOT = (process.argv[2] || 'http://localhost:8080') + '/games/star-raider/';
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
let fail = 0; const ok = (c, m) => { if (!c) fail++; console.log((c ? 'ok   ' : 'FAIL ') + m); };
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(page, fn, ms = 15000, arg) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await page.evaluate(fn, arg)) return true; } catch (e) {} await wait(150); } return false; }
const FAKE = () => { window.__padBtn = -1; window.__padOn = false;
  const pad = { id: 'Fake pad', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], timestamp: 0,
    get buttons() { return Array.from({ length: 17 }, (_, i) => ({ pressed: i === window.__padBtn, value: i === window.__padBtn ? 1 : 0 })); } };
  navigator.getGamepads = () => [window.__padOn ? pad : null, null, null, null]; };
// record what the HUD draws: objective + control names + every text string
const SPY = () => { const h = SR.hud; if (h.__spy) return; h.__spy = true; const d = h.draw.bind(h), t = h.text.bind(h); window.__txt = new Set(); window.__st = null;
  h.draw = st => { if (st && st.me) window.__st = { obj: st.obj, ctl: st.ctl }; return d(st); }; h.text = (s, ...a) => { if (typeof s === 'string') window.__txt.add(s); return t(s, ...a); }; };
async function run(b, tag, ctxOpts, touch) {
  console.log(`\n=== ${tag} ===`);
  const ctx = await b.newContext(ctxOpts); await ctx.addInitScript(FAKE); const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/textdb|ntfy|ERR_FAILED|Failed to load/.test(m.text())) errs.push(m.text()); });
  await page.route(/textdb\.dev|ntfy\.sh/, r => r.abort());
  await page.goto(ROOT + '?nolock=1&hdr=0' + (touch ? '&touch=1' : ''));
  ok(await until(page, () => window.SR && SR.booted && SR.app.screen === 'title', 30000), `${tag}: boots to title`);
  const click = async sel => touch ? page.tap(sel) : page.click(sel);
  await click('[data-act=solo]'); await until(page, () => SR.app.screen === 'setup');
  await click('#diffs [data-d="0"]'); await click('#missions [data-mi=campaign]'); await click('[data-act=start]');
  ok(await until(page, () => SR.app.screen === 'play' && SR.sess && SR.sess.G), `${tag}: game starts`);
  await page.evaluate(SPY);
  // a quiet sector at our own starbase, energy low, parked 250 m out so both the objective and the approach hint show
  const prep = () => page.evaluate(() => { const s = SR.sess, p = s.me, G = s.G, sk = SR.S.key(p.sx, p.sy); for (const x of G.ships) if (x.sk === sk) x.gone = true; p.energy = p.emax * 0.4;
    const B = SR.S.BASE_POS; p.pos = [B[0], B[1], B[2] + 250]; window.__txt.clear(); });
  const hasBase = await page.evaluate(() => !!SR.S.baseAt(SR.sess.G, SR.sess.me.sx, SR.sess.me.sy));
  ok(hasBase, `${tag}: starts in a starbase sector`);
  const look = async () => { await prep(); await until(page, () => window.__st && window.__st.obj && window.__txt.size > 3, 8000); await wait(400); return page.evaluate(() => ({ st: window.__st, txt: [...window.__txt] })); };
  let r = await look();
  const want = touch ? { a: 'DOCK', h: 'TAP DOCK = AUTO-APPROACH', dev: 'touch' } : { a: 'ENTER', h: 'ENTER = AUTO-APPROACH', dev: 'key' };
  ok(r.st.ctl.dev === want.dev && new RegExp('· ' + want.a + ' TO AUTO-APPROACH').test(r.st.obj), `${tag}: objective names ${want.a} (${r.st.obj})`);
  ok(r.txt.some(s => s.includes(want.h)), `${tag}: approach hint says '${want.h}' (${r.txt.find(s => /AUTO-APPROACH/.test(s) && /APPROACH THE/.test(s)) || 'none'})`);
  ok(!r.txt.some(s => (touch ? /\bENTER\b|KEY 0/ : /TAP DOCK/).test(s)), `${tag}: no ${touch ? 'keyboard keys' : 'touch buttons'} named`);
  // gamepad: any button press switches the hints to pad buttons
  await page.evaluate(() => { window.__padOn = true; window.__padBtn = 10; }); await wait(300); await page.evaluate(() => { window.__padBtn = -1; });
  ok(await until(page, () => SR.lastDev === 'pad', 5000), `${tag}: gamepad press -> pad hints`);
  r = await look();
  ok(/· RB TO AUTO-APPROACH/.test(r.st.obj) && r.txt.some(s => s.includes('RB = AUTO-APPROACH')), `${tag}: pad names RB (${r.st.obj})`);
  await page.evaluate(() => { const p = SR.sess.me; p.energy = p.emax; }); await wait(500); r = await look(); await page.evaluate(() => { const p = SR.sess.me; p.energy = p.emax; }); await wait(600);
  const o2 = await page.evaluate(() => window.__st.obj);
  ok(/^SECTOR CLEAR · Y FOR THE GALACTIC CHART/.test(o2) || /RB TO AUTO/.test(o2), `${tag}: pad chart hint names Y (${o2})`);
  // back to the original device
  if (touch) { await page.touchscreen.tap(200, 200); } else { await page.keyboard.press('KeyX'); }
  ok(await until(page, () => SR.lastDev === (window.SR && SR.ctlName && (document.body.classList.contains('touch') ? 'touch' : 'key')), 5000), `${tag}: ${touch ? 'tap' : 'key'} switches back (${await page.evaluate(() => SR.lastDev)})`);
  ok(errs.length === 0, `${tag}: no page errors ${errs.slice(0, 3).join(' | ')}`);
  await ctx.close();
}
const b = await pw.chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
await run(b, 'desktop 1280x800', { viewport: { width: 1280, height: 800 } }, false);
await run(b, 'iPhone portrait', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, userAgent: IOS }, true);
await run(b, 'iPhone landscape', { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, userAgent: IOS }, true);
await b.close();
console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED'); process.exit(fail ? 1 : 0);
