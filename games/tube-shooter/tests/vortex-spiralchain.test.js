// SPIRAL UNWIND: numbered triples reward forward or reverse order with different defensive effects.
// NODE_PATH=/workspace/arcade-tools/node_modules node games/tube-shooter/tests/vortex-spiralchain.test.js http://localhost:8080
const { chromium, devices } = require('playwright-core');
const BASE = process.argv[2] || 'http://localhost:8080';
const SHOTS = process.argv[3] || null;
let fails=0; const check=(ok,label,extra)=>{console.log((ok?'PASS ':'FAIL ')+label, ok||extra===undefined?'':JSON.stringify(extra));if(!ok)fails++;};
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 for(const dev of (process.env.DEVS ? process.env.DEVS.split(',') : ['desktop','iPhone 14','iPhone 14 landscape','off'])){
  const touch=dev.startsWith('iPhone');
  const ctx=await b.newContext(touch?{...devices[dev],deviceScaleFactor:1}:{viewport:{width:1280,height:800}});
  await ctx.addInitScript(()=>{
   window.__pad={id:'Fake pad',index:0,connected:true,mapping:'standard',timestamp:0,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
   navigator.getGamepads=()=>[window.__pad];
  });
  const p=await ctx.newPage(),errs=[];
  await p.route(/textdb\.dev|ntfy\.sh/,r=>r.abort());
  p.on('pageerror',e=>errs.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errs.push(m.text());});
  await p.goto(BASE+'/games/tube-shooter/?debug=1'+(dev==='off'?'&spiralchain=0':''));
  await p.waitForFunction(()=>window.VORTEX);await p.waitForTimeout(400);
  if(touch){const vp=p.viewportSize();await p.touchscreen.tap(vp.width/2,vp.height/2);await p.waitForTimeout(300);await p.touchscreen.tap(vp.width/2,vp.height/2);}
  else{await p.keyboard.press('Space');await p.waitForTimeout(300);await p.keyboard.press('Space');}
  await p.waitForTimeout(400);
  await p.evaluate(()=>{const V=VORTEX;window.__noWarp=true;window.__noPups=true;V.freeze(true);V.setLives(9);V.gotoLevel(6);V.step(4,()=>V.state.state==='play');V.setAuto(false);V.setInvincible(true);});

  const setup=(types,streak=0)=>p.evaluate(([types,streak])=>{
   const V=VORTEX,T=V.spiralTest;V.key('Space',false);V.step(.3,null,true);V.emptyField();V.setSpikes(0);V.clearEShots();V.setLane(4,.5);
   const ids=T.spawn(types||undefined);T.keepStreak(streak);
   const other=V.spawn('phaser',V.webInfo().n-1,.7);V.setEnemy(other,{charge:.29,ph:'gone',phT:0,goneDur:100});
   return {ids,other,info:ids.map(id=>T.info(id)),score:V.state.score,count:T.get().count};
  },[types,streak]);

  async function shoot(id,input,final=false){
   await p.evaluate(([id,final])=>{
    const V=VORTEX,e=V.enemy(id);
    if(!e)throw new Error('target '+id+' disappeared before shot');V.spiralTest.clearShots();V.setEnemy(id,{z:.25,flipping:false,ft:0});
    V.setLane(e.lane,.5);V.overloadTest.setup({heat:final?.6:0,overheat:false});V.clearEShots();
    if(final){V.spiralTest.hazards();V.setSpike(V.webInfo().n-2,.6);}
   },[id,final]);
   let cdp;
   if(input==='keyboard')await p.keyboard.down('Space');
   if(input==='mouse'){const q=await p.evaluate(id=>{const e=VORTEX.enemy(id);return VORTEX.rimPoint(e.lane+.5);},id);await p.mouse.move(q.x,q.y);await p.evaluate(id=>VORTEX.setLane(VORTEX.enemy(id).lane,.5),id);await p.mouse.down();}
   if(input==='pad')await p.evaluate(async()=>{__pad.buttons[0]={pressed:true,value:1};for(let i=0;i<3;i++)await new Promise(r=>requestAnimationFrame(r));});
   if(input==='touch'){cdp=await ctx.newCDPSession(p);const box=await p.locator('#tfire').boundingBox();await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});}
   const r=await p.evaluate(([id,final])=>{
    const V=VORTEX;
    for(let i=0;i<120&&V.enemy(id);i++){if(!final)V.clearEShots();else V.spiralTest.holdHazards();V.step(1/120,null,true);}
    return {...V.spiralTest.get(),dead:!V.enemy(id)};
   },[id,final]);
   if(input==='keyboard')await p.keyboard.up('Space');
   if(input==='mouse')await p.mouse.up();
   if(input==='pad')await p.evaluate(async()=>{__pad.buttons[0]={pressed:false,value:0};for(let i=0;i<3;i++)await new Promise(r=>requestAnimationFrame(r));});
   if(input==='touch'){await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
   return r;
  }

  const inputs=touch?['touch','pad']:dev==='off'?['keyboard']:['keyboard','mouse','pad'];
  for(const input of inputs) for(const reverse of [false,true]){
   if(dev==='off'&&reverse)continue;
   const s=await setup();
   const label=dev+' '+input+(reverse?' reverse':' forward');
   if(dev==='off')check(s.info.length===3&&s.info.every(e=>!e.linked),label+': disabled triples are not numbered',s);
   else check(JSON.stringify(s.info.map(e=>e.idx))==='[0,1,2]'&&s.info.every(e=>e.linked&&e.active),label+': spiral spawns numbered triple',s);
   const order=reverse?[2,1,0]:[0,1,2];
   if(SHOTS&&dev!=='off'&&input===inputs[0]&&!reverse){await p.evaluate(()=>VORTEX.step(1/120));await p.screenshot({path:SHOTS+'/spiral-'+dev.replace(/ /g,'-')+'.png'});}
   await shoot(s.ids[order[0]],input);
   await shoot(s.ids[order[1]],input);
   const r=await shoot(s.ids[order[2]],input,true);
   const n=r.spikes.length;
   if(dev==='off')check(r.dead&&r.score-s.score===450&&r.count===s.count,label+': normal points only',r);
   else{
    check(r.dead&&r.score-s.score===950&&r.count-s.count===1&&r.streak===1,label+': completed spiral gives +500',r);
    if(reverse)check(r.mines===0&&Math.abs(r.spikes[n-2]-.3)<1e-6&&r.eshots>0,label+': removes mines, halves spikes, leaves enemy shots',r);
    else check(r.eshots===0&&r.heat===0&&r.mines===1&&Math.abs(r.spikes[n-2]-.6)<1e-6,label+': clears enemy shots and heat, leaves mines and spikes',r);
   }
  }
  const run=(s,order)=>p.evaluate(([s,order])=>{const V=VORTEX,old=V.spiralTest.get();for(const i of order)V.kill(s.ids[i],false);const n=V.spiralTest.get();return {bonus:n.score-old.score-450,count:n.count-old.count,streak:n.streak};},[s,order]);
  if(dev!=='off'){
   let s,r;const bonuses=[];
   for(let k=0;k<4;k++){s=await setup(undefined,k);r=await run(s,k%2?[2,1,0]:[0,1,2]);bonuses.push(r.bonus);}
   check(JSON.stringify(bonuses)==='[500,700,900,900]',dev+': consecutive spirals pay 500, 700, 900, capped',bonuses);
   for(const order of [[1,0,2],[0,2,1],[2,0,1]]){
    s=await setup(undefined,2);r=await run(s,order);
    check(r.bonus===0&&r.count===0&&r.streak===0,dev+': wrong order '+order.map(i=>i+1).join('-')+' gives no bonus and resets streak',r);
   }
   s=await setup();
   await p.evaluate(s=>{VORTEX.setEnemy(s.ids[2],{z:0});VORTEX.spiralTest.update();},s);
   r=await run(s,[0,1,2]);
   check(r.bonus===0&&r.count===0,dev+': reaching the rim ends the spiral',r);
   for(const how of ['zap','droid','chain']){
    s=await setup();
    r=await p.evaluate(([s,how])=>{const V=VORTEX,T=V.spiralTest;V.kill(s.ids[0],false);if(how==='zap')V.kill(s.ids[1],true);else T.shot(how,s.ids[1]);V.kill(s.ids[2],false);return {count:T.get().count-s.count};},[s,how]);
    check(r.count===0,dev+': '+how+' kill does not complete a spiral',r);
   }
   s=await setup(['flipper','fuseball','flipper','flipper','flipper']);
   check(!s.info[1].linked&&s.info[0].idx===0&&s.info[2].idx===1&&s.info[3].idx===2&&!s.info[4].linked,dev+': fuseballs and incomplete leftovers are not numbered',s);
  }
  check(errs.length===0,dev+': no console errors',errs);
  await ctx.close();
 }
 await b.close();console.log(fails?fails+' FAILED':'ALL PASSED');process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
