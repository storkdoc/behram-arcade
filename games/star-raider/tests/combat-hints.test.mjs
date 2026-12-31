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

  await page.evaluate(() => { const p=SR.sess.me; p.energy=p.emax; p.spawnT=100; window.__padOn=true; });
  await wait(300);
  // Delay animation callbacks to emulate very slow 3D rendering.
  await page.evaluate(() => {
    const raf=window.requestAnimationFrame.bind(window); window.__hold=true; window.__queued=[];
    window.requestAnimationFrame=cb=>raf(function tick(t){ if(window.__hold){window.__queued.push(cb);} else cb(t); });
    window.__release=()=>{window.__hold=false; const q=window.__queued;window.__queued=[];for(const cb of q)raf(cb);};
  });
  await wait(300);
  const quick=async i=>page.evaluate(async i=>{
    const w=ms=>new Promise(r=>setTimeout(r,ms));
    window.__padBtn=i;await w(150);window.__padBtn=-1;await w(80);
  },i);
  await quick(3); // Y opens chart
  await page.evaluate(()=>window.__release());
  ok(await until(page,()=>SR.sess.me.view==='chart',8000),tag+': short gamepad tap between frames opens chart');
  ok(await page.evaluate(()=>SR.lastDev==='pad'),tag+': short tap switches hints to gamepad');
  await wait(500);
  ok(await page.evaluate(()=>SR.sess.me.view==='chart'),tag+': tap acts only once');

  await page.evaluate(()=>{const p=SR.sess.me;p.view='fore';});
  await wait(200);
  await page.evaluate(()=>{window.__hold=true;}); await wait(300);
  await page.evaluate(async()=>{window.__padBtn=3;await new Promise(r=>setTimeout(r,150));});
  await page.evaluate(()=>window.__release());
  ok(await until(page,()=>SR.sess.me.view==='chart',8000),tag+': held button opens chart');
  await wait(600);
  ok(await page.evaluate(()=>SR.sess.me.view==='chart'),tag+': held button does not repeat');
  await page.evaluate(()=>{window.__padBtn=-1;SR.sess.me.view='fore';});
  await wait(300);

  // Put the pilot in a sector containing a hostile fleet.
  await page.evaluate(()=>{
    const s=SR.sess,p=s.me,G=s.G,f=G.fleets[0];
    p.sx=f.x;p.sy=f.y;p.pos=[0,0,40];p.arrived=(p.arrived||0)+1;
    SR.S.stepWorld(G,[{}],1/60);
  });
  await wait(500);
  const hasFoes=await until(page,()=>SR.S.hostiles(SR.sess.G,SR.sess.me).length>0,8000);
  ok(hasFoes,tag+': combat sector has enemies');

  const checkObj=async(name,patch,expected)=>{
    await page.evaluate(patch=>{
      const p=SR.sess.me;p.spawnT=100;p.dmg.P=0;Object.assign(p,patch.p||{});Object.assign(p.dmg,patch.dmg||{});
      window.__st=null;
    },patch);
    const good=await until(page,re=>window.__st&&new RegExp(re).test(window.__st.obj),10000,expected);
    ok(good,tag+': '+name+' ('+await page.evaluate(()=>window.__st&&window.__st.obj)+')');
  };
  // Refresh device selection with a short, harmless stick press while still holding is not needed.
  await page.evaluate(()=>{window.__padBtn=10;});
  await until(page,()=>SR.lastDev==='pad',8000);
  await page.evaluate(()=>{window.__padBtn=-1;});

  await checkObj('gamepad warns to raise shields',{p:{shields:false},dmg:{S:0}},'^SHIELDS DOWN · B TO RAISE SHIELDS');
  await checkObj('gamepad warns destroyed shields',{p:{shields:false},dmg:{S:2}},'^SHIELDS DESTROYED · RETREAT.*Y: GALACTIC CHART');
  await checkObj('gamepad warns low energy',{p:{shields:true,energy:1400},dmg:{S:0}},'^LOW ENERGY · Y TO FIND A STARBASE');
  await checkObj('normal combat objective returns',{p:{shields:true,energy:9000},dmg:{S:0}},'^CLEAR THE SECTOR');

  if(touch) await page.touchscreen.tap(200,200); else await page.keyboard.press('KeyQ');
  await until(page,()=>SR.lastDev!=='pad',8000);
  await checkObj('local input warns lowered shields',{p:{shields:false},dmg:{S:0}},touch?'^SHIELDS DOWN · SHLD TO RAISE SHIELDS':'^SHIELDS DOWN · S TO RAISE SHIELDS');
  await checkObj('local input warns destroyed shields',{p:{shields:false},dmg:{S:2}},touch?'^SHIELDS DESTROYED.*TAP CHART':'^SHIELDS DESTROYED.*G: GALACTIC CHART');
  if(process.env.SHOTS) await page.screenshot({path:process.env.SHOTS+'/star-raider-'+(touch?'iphone':'desktop')+'.png'});

  await page.evaluate(()=>SR.finish({win:false,why:'HIT WITH SHIELDS DOWN',rating:10,rank:'ENSIGN',cls:5}));
  ok(await page.evaluate(()=>/dock at a starbase/i.test(document.querySelector('#ewhy .debrief')?.textContent||'')),tag+': defeat explains how to recover');
  if(process.env.SHOTS) await page.screenshot({path:process.env.SHOTS+'/star-raider-end-'+(touch?'iphone':'desktop')+'.png'});
  ok(errs.length===0,tag+': no page errors '+errs.slice(0,3).join(' | '));
  await ctx.close();
}
const b = await pw.chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
await run(b, 'desktop', { viewport: { width: 1280, height: 800 } }, false);
await run(b, 'iPhone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, userAgent: IOS }, true);
await b.close();
console.log(fail ? fail+' FAILED' : 'ALL PASSED'); process.exit(fail ? 1 : 0);
