// NODE_PATH=/workspace/arcade-tools/node_modules node games/dr-behrams-office/office/tests/key-repeat.test.js [baseURL]
// Holding Space/Enter to advance must not answer the next question, spend a hint, or skip an explanation.
const { chromium } = require('playwright-core');
const BASE = (process.argv[2] || 'http://localhost:8090') + '/games/dr-behrams-office/office/';
let fail = 0; const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x === undefined ? '' : ' ' + JSON.stringify(x))); if (!c) fail++; };
const ARGS = ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
(async () => {
 const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ARGS });
 for (const touch of [false, true]) {
  const dev = touch ? 'iPhone' : 'desktop';
  const ctx = await b.newContext(touch ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(() => {
   window.__pad = { id: 'pad', index: 0, connected: true, mapping: 'standard', axes: [0,0,0,0], buttons: Array.from({length:17}, () => ({pressed:false, value:0})) };
   navigator.getGamepads = () => window.__padOn ? [window.__pad] : [];
  });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(BASE); await p.waitForFunction(() => window.COB && COB.booted);
  await p.evaluate(() => COBAccess.makeCode(COBAccess.nyDay()).then(c => localStorage.setItem('cob.access', JSON.stringify({code:c.code}))));
  await p.reload(); await p.waitForFunction(() => window.COB && COB.booted);
  await p.fill('#nm', 'Test Student');
  if (touch) await p.tap('#dly'); else await p.click('#dly');
  const open = async () => {
   const room = await p.waitForFunction(() => { const d = COB.debug.day; if (!d) return 0; for (let r=0;r<4;r++){const id=d.rooms[r]; if(id && d.patients[id-1].state==='roomed' && !d.cleaning[r]) return r+1;} return 0; }, null, {timeout:20000, polling:200}).then(h=>h.jsonValue());
   await p.keyboard.press(String(room)); await p.waitForSelector('#begin'); await p.waitForTimeout(150);
  };
  const st = () => p.evaluate(() => { const e=COB.debug.enc, d=COB.debug.day; return {screen:COB.debug.screen(), i:e&&e.i, answered:e?e.res.filter(Boolean).length:0, total:d&&d.total, hints:d&&d.hints}; });
  const correct = () => p.evaluate(() => { const e=COB.debug.enc; return String(e.qs[e.i].opts.findIndex(o=>o.correct)+1); });
  const pad = async (idx) => {
   for (const pressed of [true, false]) await p.evaluate(async ([i, on]) => {
     window.__padOn=true; __pad.buttons[i]={pressed:on,value:on?1:0};
     for(let k=0;k<3;k++) await new Promise(r=>requestAnimationFrame(r));
   }, [idx, pressed]);
  };

  await open();
  if (touch) await p.tap('#begin'); else await p.keyboard.down(' ');
  await p.waitForTimeout(150);
  if (!touch) {
   await p.keyboard.down(' '); await p.keyboard.down(' '); await p.keyboard.up(' ');
   let s=await st(); ok(s.i===0 && s.total===0, dev+': holding Space from the chart opens question 1 without answering it', s);
  }
  let s=await st();
  if(s.total===0) await p.keyboard.press(await correct());
  s=await st(); ok(s.i===0 && s.total===1, dev+': deliberate number key answers', s);
  await p.keyboard.down('Enter'); await p.waitForTimeout(100);
  await p.keyboard.down('Enter'); await p.keyboard.down('Enter'); await p.keyboard.up('Enter');
  s=await st(); ok(s.i===1 && s.total===1 && s.hints===3, dev+': holding Enter advances once without spending a hint', s);

  const k=+(await correct())-1;
  if(touch) await p.tap('.opt[data-k="'+k+'"]'); else await p.click('.opt[data-k="'+k+'"]');
  s=await st(); ok(s.total===2, dev+': '+(touch?'tap':'mouse')+' answers', s);
  await p.keyboard.down(' '); await p.keyboard.down(' '); await p.keyboard.up(' ');
  s=await st();
  const n=await p.evaluate(()=>COB.debug.enc.qs.length);
  if(n>2) {
   ok(s.i===2 && s.total===2, dev+': holding Space after an answer advances once', s);
   // deliberate selection with arrows + Space must still work
   await p.waitForTimeout(80);
   const before=await p.evaluate(()=>document.querySelector('.focus')&&document.querySelector('.focus').getAttribute('data-k'));
   await p.keyboard.press('ArrowDown');
   const sel=await p.evaluate(()=>{const f=document.querySelector('.focus');return f&&f.classList.contains('opt')?f.getAttribute('data-k'):null;});
   await p.keyboard.press(' ');
   s=await st();
   const picked=await p.evaluate(()=>{const e=COB.debug.enc,r=e.res[e.i];return r?String(r.pick):null;});
   ok(sel!==null && picked===sel && s.total===3, dev+': deliberate arrow selection + Space still answers', {before,sel,picked,s});
   if(n>3){
    await pad(0);
    s=await st(); ok(s.i===3 && s.total===3, dev+': gamepad A advances',s);
    await pad(13); await pad(0);
    s=await st(); ok(s.i===3 && s.total===4, dev+': gamepad D-pad + A answers',s);
   }
  }
  ok(errs.length===0, dev+': no console errors',errs);
  await ctx.close();
 }
 await b.close(); process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
