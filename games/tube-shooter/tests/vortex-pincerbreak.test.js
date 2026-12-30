// PINCER BREAK: shooting both linked members of a pincer before either reaches the rim pays a bonus and repels climbers.
// NODE_PATH=/workspace/arcade-tools/node_modules node games/tube-shooter/tests/vortex-pincerbreak.test.js http://localhost:8080
const { chromium, devices } = require('playwright-core');
const BASE = process.argv[2] || 'http://localhost:8080';
const SHOTS = process.argv[3] || null;
let fails=0; const check=(ok,label,extra)=>{console.log((ok?'PASS ':'FAIL ')+label, ok||extra===undefined?'':JSON.stringify(extra));if(!ok)fails++;};
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 for(const dev of ['desktop','iPhone 14','iPhone 14 landscape','off']){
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
  await p.goto(BASE+'/games/tube-shooter/?debug=1'+(dev==='off'?'&pincerbreak=0':''));
  await p.waitForFunction(()=>window.VORTEX);await p.waitForTimeout(400);
  if(touch){const vp=p.viewportSize();await p.touchscreen.tap(vp.width/2,vp.height/2);await p.waitForTimeout(300);await p.touchscreen.tap(vp.width/2,vp.height/2);}
  else{await p.keyboard.press('Space');await p.waitForTimeout(300);await p.keyboard.press('Space');}
  await p.waitForTimeout(400);
  await p.evaluate(()=>{const V=VORTEX;window.__noWarp=true;window.__noPups=true;V.freeze(true);V.setLives(9);V.gotoLevel(5);V.step(4,()=>V.state.state==='play');V.setAuto(false);V.setInvincible(true);});

  const setup=(types)=>p.evaluate(types=>{
   const V=VORTEX,T=V.pincerTest;V.key('Space',false);V.step(.3,null,true);V.emptyField();T.clear();V.setLane(4,.5);
   const ids=T.spawn(types||undefined);
   const other=V.spawn('phaser',V.webInfo().n-1,.7);V.setEnemy(other,{charge:.29,ph:'gone',phT:0,goneDur:100});
   return {ids,other,info:ids.map(id=>T.set(id)),score:V.state.score,breaks:T.get().breaks};
  },types);

  async function shoot(id,input){
   await p.evaluate(id=>{
    const V=VORTEX,e=V.enemy(id);
    V.setEnemy(id,{z:.25,flipping:false,ft:0});
    V.setLane(e.lane,.5);V.overloadTest.setup({heat:0,overheat:false});V.clearEShots();
   },id);
   let cdp;
   if(input==='keyboard')await p.keyboard.down('Space');
   if(input==='mouse'){await p.mouse.move(p.viewportSize().width/2,p.viewportSize().height/2);await p.mouse.down();}
   if(input==='pad')await p.evaluate(async()=>{__pad.buttons[0]={pressed:true,value:1};for(let i=0;i<3;i++)await new Promise(r=>requestAnimationFrame(r));});
   if(input==='touch'){cdp=await ctx.newCDPSession(p);const box=await p.locator('#tfire').boundingBox();await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});}
   await p.evaluate(id=>{const V=VORTEX;for(let i=0;i<60&&V.enemy(id);i++){V.clearEShots();V.step(1/120,null,true);}},id);
   if(input==='keyboard')await p.keyboard.up('Space');
   if(input==='mouse')await p.mouse.up();
   if(input==='pad')await p.evaluate(async()=>{__pad.buttons[0]={pressed:false,value:0};for(let i=0;i<2;i++)await new Promise(r=>requestAnimationFrame(r));});
   if(input==='touch'){await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
   await p.evaluate(()=>VORTEX.step(1/120,null,true));
   return await p.evaluate(id=>({dead:!VORTEX.enemy(id),...VORTEX.pincerTest.get(),messages:VORTEX.messages()}),id);
  }

  const inputs=touch?['touch','pad']:dev==='off'?['keyboard']:['keyboard','mouse','pad'];
  for(const input of inputs){
   const s=await setup();
   if(dev==='off')check(s.info.length===2&&s.info.every(e=>!e.linked),'off: pincer pairs are not linked',s);
   else check(s.info.length===2&&s.info.every(e=>e.linked&&e.active),dev+' '+input+': pincer spawns a linked pair',s);
   if(SHOTS&&dev!=='off'&&input===inputs[0]){await p.evaluate(()=>VORTEX.step(1/120));await p.screenshot({path:SHOTS+'/pincer-'+dev.replace(/ /g,'-')+'.png'});}
   const first=await shoot(s.ids[0],input);
   check(first.dead&&first.score-s.score===150,dev+' '+input+': first member is a normal kill',first);
   await p.evaluate(s=>{VORTEX.setEnemy(s.other,{z:.4,charge:0});},s);
   const r=await shoot(s.ids[1],input);
   const after=await p.evaluate(s=>VORTEX.enemy(s.other),s);
   if(dev!=='off'){
    check(r.dead&&r.score-s.score===700&&r.breaks-s.breaks===1&&r.streak===1,dev+' '+input+': second member breaks the pincer for +400',r);
    check(after&&after.z>.43,dev+' '+input+': break pushes another climbing enemy back',after);
   }else check(r.dead&&r.score-s.score===300&&r.breaks===s.breaks,'off: destroying the pair gives normal points',r);
  }

  if(dev!=='off'){
   let s=await setup();
   const streak=await p.evaluate(s=>{
    const V=VORTEX,T=V.pincerTest,out=[];
    for(let k=0;k<4;k++){
      const ids=k===0?s.ids:T.spawn();
      const sc=V.state.score;for(const id of ids)V.kill(id,false);
      out.push(V.state.score-sc-300);
    }
    return out;
   },s);
   check(JSON.stringify(streak)==='[400,600,800,800]',dev+': consecutive breaks pay 400, 600, 800, capped at 800',streak);

   s=await setup();
   let r=await p.evaluate(s=>{const V=VORTEX,T=V.pincerTest;V.setEnemy(s.ids[0],{z:0});T.update();for(const id of s.ids)V.kill(id,false);return {breaks:T.get().breaks-s.breaks,streak:T.get().streak,gain:V.state.score-s.score};},s);
   check(r.breaks===0&&r.streak===0&&r.gain===300,dev+': no bonus once a member reaches the rim',r);

   for(const how of ['zap','droid','chain']){
    s=await setup();
    r=await p.evaluate(([s,how])=>{const V=VORTEX,T=V.pincerTest;V.kill(s.ids[0],false);if(how==='zap')V.kill(s.ids[1],true);else T.other(s.ids[1],how);return {breaks:T.get().breaks-s.breaks,streak:T.get().streak};},[s,how]);
    check(r.breaks===0&&r.streak===0,dev+': '+how+' kill does not complete a pincer break',r);
   }
   s=await setup(['fuseball','flipper']);
   check(s.info.every(e=>!e.linked),dev+': a pair containing a fuseball is not linked',s);

   s=await setup();
   r=await p.evaluate(s=>{
    const V=VORTEX,T=V.pincerTest;V.setEnemy(s.other,{z:0});
    const climber=V.spawn('tanker',1,.5);V.setEnemy(climber,{charge:.2});
    V.kill(s.ids[0],false);V.kill(s.ids[1],false);
    return {rim:V.enemy(s.other),climber:T.set(climber)};
   },s);
   check(r.rim.z===0&&Math.abs(r.climber.z-.62)<1e-6&&r.climber.charge===0,dev+': break cancels charging shots and leaves rim enemies on the rim',r);
  }
  check(errs.length===0,dev+': no console errors',errs);
  await ctx.close();
 }
 await b.close();console.log(fails?fails+' FAILED':'ALL PASSED');process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
