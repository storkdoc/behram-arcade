// Background pause and returning from help/teaching cards without losing the pause menu.
// node games/reactor/tests/background-pause.test.mjs http://localhost:8080/games/reactor/
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const pw = require('playwright-core');
const base = process.argv[2] || 'http://localhost:8080/games/reactor/';
const browser = await pw.chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails=0;const ok=(c,m,x)=>{console.log((c?'ok   ':'FAIL ')+m+(c||x===undefined?'':' '+JSON.stringify(x)));if(!c)fails++;};
for(const dev of ['desktop','iphone']){
 const touch=dev==='iphone';
 const ctx=await browser.newContext(touch?{viewport:{width:390,height:844},hasTouch:true,isMobile:true}:{viewport:{width:1280,height:800}});
 await ctx.addInitScript(()=>{window.__pad={id:'test pad',index:0,connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0})),timestamp:0};navigator.getGamepads=()=>[window.__pad];});
 const p=await ctx.newPage(),errs=[];
 await p.route(/textdb\.dev|ntfy\.sh/,r=>r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:'{}'}));
 p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text());});
 await p.goto(base+'?fast');await p.waitForFunction(()=>window.RX&&window.RX.booted);await p.waitForTimeout(500);
 const snap=()=>p.evaluate(()=>({mode:RX.mode,screen:RX.screen,paused:!!RX.g.paused,t:RX.s.t,scram:!!RX.s.scram,note:!document.getElementById('pausenote').hidden}));
 const vis=h=>p.evaluate(h=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>h});Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>h?'hidden':'visible'});document.dispatchEvent(new Event('visibilitychange'));},h);
const pad=async i=>{await p.evaluate(async i=>{  const get=navigator.getGamepads; let polled=false;  __pad.buttons[i]={pressed:true,value:1};  navigator.getGamepads=function(){const v=get();if(String(new Error().stack).includes('pollPad')&&String(new Error().stack).includes('main.js')){if(polled){__pad.buttons[i]={pressed:false,value:0};}else polled=true;}return v;};  const t0=performance.now();while(!polled&&performance.now()-t0<3000)await new Promise(r=>setTimeout(r,10));  await new Promise(r=>setTimeout(r,30));__pad.buttons[i]={pressed:false,value:0};navigator.getGamepads=get;  await new Promise(r=>setTimeout(r,80));for(let k=0;k<3;k++)await new Promise(requestAnimationFrame); },i);};
 let s;
 await vis(true);await vis(false);s=await snap();ok(s.mode==='title'&&s.screen==='title',dev+': hiding the title leaves the title',s);
 await pad(8);await pad(8);s=await snap();ok(s.screen==='title',dev+': gamepad closes title controls back to the title',s);

 await p.evaluate(()=>{RX.startShift(false);RX.g.nextFault=1e9;});
 await p.keyboard.down('ArrowUp');
 await p.keyboard.down('Enter');
 await vis(true);s=await snap();
 ok(s.paused&&s.screen==='pause'&&s.note,dev+': hiding an active shift pauses it and explains why',s);
 await p.waitForTimeout(750);
 await vis(false);await p.keyboard.up('ArrowUp');await p.keyboard.up('Enter');
 await p.waitForTimeout(250);
 const s2=await snap();
 ok(s2.paused&&s2.screen==='pause'&&s2.t===s.t&&!s2.scram,dev+': returning stays paused, with no time advance or accidental SCRAM',{s,s2});
 if(touch)await p.locator('#pause [data-act="resume"]').tap();else await p.locator('#pause [data-act="resume"]').click();
 await p.waitForFunction(t=>!RX.g.paused&&RX.s.t>t,s2.t,{timeout:10000}).catch(()=>{});
 s=await snap();ok(!s.paused&&!s.screen&&s.t>s2.t,dev+': '+(touch?'touch':'mouse')+' RESUME continues the shift',s);

 await p.keyboard.press('KeyP');await pad(8);await pad(8);s=await snap();
 ok(s.paused&&s.screen==='pause',dev+': gamepad controls opened from pause return to pause',s);
 await pad(9);s=await snap();ok(!s.paused&&!s.screen,dev+': gamepad Start resumes',s);
 await pad(8);await pad(8);s=await snap();ok(!s.paused&&!s.screen,dev+': gamepad controls during play return to play',s);

 await p.evaluate(()=>RX.startLab());
 await vis(true);await vis(false);s=await snap();ok(s.screen==='pause'&&s.paused,dev+': hiding a teaching card pauses behind it',s);
 await p.keyboard.press('KeyP');s=await snap();ok(s.screen==='card'&&!s.paused,dev+': keyboard resume restores the teaching card',s);
 await p.keyboard.press('Space');s=await snap();ok(!s.screen&&!s.paused,dev+': closing the restored card returns to play',s);

 await p.evaluate(()=>{RX.startShift(false);RX.act('si');});
 await p.waitForFunction(()=>JSON.parse(localStorage.getItem('meltdown.seen')||'{}').scram,null,{timeout:15000});
 await p.evaluate(()=>{if(RX.screen==='card')RX.closeCard();RX.act('pause');});
 await p.waitForTimeout(2500);s=await snap();ok(s.screen==='pause'&&s.paused,dev+': delayed first-trip card does not replace the pause menu',s);
 await pad(9);s=await snap();ok(s.screen==='card'&&!s.paused,dev+': delayed first-trip card appears on resume',s);
 await pad(0);s=await snap();ok(!s.paused&&!s.screen,dev+': closing the trip card returns to play',s);

 await p.evaluate(()=>{RX.startDrill(0);dispatchEvent(new Event('pagehide'));});
 s=await snap();ok(s.paused&&s.screen==='pause',dev+': pagehide pauses a drill',s);
 await p.evaluate(()=>RX.act('help'));await p.evaluate(()=>dispatchEvent(new Event('pagehide')));
 await p.keyboard.press('Escape');s=await snap();ok(s.screen==='pause'&&s.paused,dev+': repeated background event preserves the existing pause',s);

 await p.evaluate(()=>{RX.act('quit');});
 await vis(true);await vis(false);s=await snap();ok(s.mode==='title'&&s.screen==='title',dev+': quitting returns to title and title is unaffected',s);
 await p.evaluate(()=>{RX.startShift(false);RX.show('end');RX.g.over=true;});
 await vis(true);await vis(false);s=await snap();ok(s.screen==='end',dev+': end screen is preserved',s);
 ok(errs.length===0,dev+': no console errors',errs);
 await ctx.close();
}
await browser.close();process.exit(fails?1:0);
