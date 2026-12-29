// WARDEN OVERLOAD: the player's own shot into a venting warden cools the barrel, clears nearby enemy shots and pays +300.
// NODE_PATH=/workspace/arcade-tools/node_modules node games/tube-shooter/tests/vortex-wardenoverload.test.js http://localhost:8080
const { chromium, devices } = require('playwright-core');
const BASE = process.argv[2] || 'http://localhost:8080';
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
  await p.goto(BASE+'/games/tube-shooter/?debug=1'+(dev==='off'?'&wardenoverload=0':''));
  await p.waitForFunction(()=>window.VORTEX);await p.waitForTimeout(400);
  if(touch){const vp=p.viewportSize();await p.touchscreen.tap(vp.width/2,vp.height/2);await p.waitForTimeout(300);await p.touchscreen.tap(vp.width/2,vp.height/2);}
  else{await p.keyboard.press('Space');await p.waitForTimeout(300);await p.keyboard.press('Space');}
  await p.waitForTimeout(400);
  await p.evaluate(()=>{const V=VORTEX;window.__noWarp=true;window.__noPups=true;V.freeze(true);V.setLives(9);V.gotoLevel(5);V.step(4,()=>V.state.state==='play');V.setAuto(false);V.setInvincible(true);});

  const setup=(mode='vent')=>p.evaluate(mode=>{
   const V=VORTEX;V.key('Space',false);V.step(.4,null,true);V.emptyField();V.setLane(4,.5);
   const id=V.spawn('warden',4,.55);
   V.wardenTest(id,{vent:mode==='vent'?.55:0,ventCd:10,shield:mode==='stripped'?0:mode==='shield'?20:3});
   V.spawn('flipper',10,1); // keeps the level alive
   V.overloadTest.setup({heat:6,overheat:true,shots:[3,5,8]});
   return {id,score:V.overloadTest.get().score};
  },mode);

  const finish=id=>p.evaluate(id=>{
   const V=VORTEX;
   for(let i=0;i<60&&V.wardenTest(id);i++)V.step(1/120,null,true);
   const r=V.overloadTest.get();r.dead=!V.wardenTest(id);r.messages=V.messages();r.warden=V.wardenTest(id);r.lane=V.playerLane?V.playerLane():null;return r;
  },id);
  // Normal heat is needed to fire a normal shot; overheated sputter shots also hit enemies down the tube.
  // Use high but not overheated heat so the cooling reward is distinct.
  async function run(input,mode='vent'){
   const s=await setup(mode);
   await p.evaluate(()=>VORTEX.overloadTest.setup({heat:4.5,overheat:false}));
   if(input==='keyboard')await p.keyboard.down('Space');
   if(input==='mouse'){await p.mouse.move(p.viewportSize().width/2,p.viewportSize().height/2);await p.mouse.down();}
   if(input==='pad'){await p.evaluate(async()=>{__pad.buttons[0]={pressed:true,value:1};for(let i=0;i<3;i++)await new Promise(r=>requestAnimationFrame(r));});}
   let cdp;
   if(input==='touch'){
    cdp=await ctx.newCDPSession(p);const box=await p.locator('#tfire').boundingBox();
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});
   }
   let r;
   if(input==='zap'){await p.evaluate(id=>VORTEX.kill(id,true),s.id);}
   else{
    await p.evaluate(()=>{VORTEX.step(1/120,null,true);});
   }
   if(input!=='zap'){ r=await finish(s.id); }
   if(input==='keyboard')await p.keyboard.up('Space');
   if(input==='mouse')await p.mouse.up();
   if(input==='pad'){await p.evaluate(()=>{__pad.buttons[0]={pressed:false,value:0};});await p.waitForTimeout(150);}
   if(input==='touch'){await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
   if(input==='zap')r=await finish(s.id);r.gain=r.score-s.score;return r;
  }

  const inputs=touch?['touch','pad']:dev==='off'?['keyboard']:['keyboard','mouse','pad'];
  for(const input of inputs){
   const r=await run(input);
   if(dev!=='off'){
    check(r.dead&&r.gain===600&&r.heat<1&&JSON.stringify(r.eshots)===JSON.stringify([8]),dev+' '+input+': venting warden overloads',r);
   }else check(r.dead&&r.gain===300&&r.heat>3&&r.eshots.length===3,dev+': disabled feature keeps the normal kill',r);
  }
  if(dev!=='off'){
   let r=await run('keyboard','stripped');
   check(r.dead&&r.gain===300&&r.heat>3&&r.eshots.length===3,dev+': killing a non-venting warden is a normal kill',r);
   r=await run('zap');
   check(r.dead&&r.gain===300&&r.heat>3&&r.eshots.length===3,dev+': Superzapper kill does not overload',r);
   r=await run('keyboard','shield');
   check(!r.dead&&r.warden.shield<20&&r.gain===10*(20-r.warden.shield)&&r.eshots.length===3,dev+': raised shield absorbs shots without an overload',r);
  }
  check(errs.length===0,dev+': no console errors',errs);
  await ctx.close();
 }
 await b.close();console.log(fails?fails+' FAILED':'ALL PASSED');process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
