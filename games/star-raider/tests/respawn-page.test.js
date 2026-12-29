// Browser check of co-op respawn on desktop and iPhone landscape.
// NODE_PATH=/workspace/arcade-tools/node_modules node games/star-raider/tests/respawn-page.test.js [baseURL]
const {chromium}=require('playwright-core');
const BASE=process.argv[2]||'http://localhost:8080';
(async()=>{
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
let fail=0;
for(const touch of [false,true]){
 const ctx=await b.newContext(touch?{viewport:{width:844,height:390},isMobile:true,hasTouch:true}:{viewport:{width:1280,height:800}});
 await ctx.route(/textdb\.dev|ntfy\.sh|peerjs\.com/,r=>r.abort());
 const p=await ctx.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto(BASE+'/games/star-raider/?nolock=1&hdr=0'+(touch?'&touch=1':''));
 await p.waitForFunction(()=>window.SR&&SR.booted&&SR.app.screen==='title',null,{timeout:30000});
 await p.waitForTimeout(800);
 const click=async sel=>touch?p.tap(sel):p.click(sel);
 await click('[data-act=solo]');await click('#diffs [data-d="1"]');await click('#missions [data-mi=campaign]');await click('[data-act=start]');
 await p.waitForFunction(()=>SR.app.screen==='play'&&SR.sess&&SR.sess.G);
 const before=await p.evaluate(()=>{
  const G=SR.sess.G,a=G.players[0];
  SR.S.addPlayer(G,1);
  SR.S.kill(G,a,'TEST');a.respawn=.1;
  return [a.sx,a.sy];
 });
 await p.waitForFunction(()=>SR.sess.me.alive&&SR.sess.me.respawned===1,null,{timeout:20000});
 const after=await p.evaluate(()=>{const G=SR.sess.G,a=G.players[0];return {at:[a.sx,a.sy],spawnT:a.spawnT,hostiles:SR.S.hostiles(G,a).length,msg:G.msgs.some(m=>/3 S PROTECTION UNTIL YOU FIRE/.test(m.text))};});
 if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/sr-respawn-'+(touch?'iphone':'desktop')+'.png',timeout:8000}).catch(e=>console.log('screenshot',e.message));
 const ok=(before[0]!==after.at[0]||before[1]!==after.at[1])&&after.hostiles===0&&after.msg&&!errs.length;
 if(!ok)fail++;
 console.log(ok?'PASS':'FAIL',touch?'iPhone landscape':'desktop',JSON.stringify({before,after,errs}));
 await ctx.close();
}
await b.close();process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
