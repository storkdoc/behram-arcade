// Searchable ALL GAMES catalog on the arcade home page.
// NODE_PATH=/workspace/arcade-tools/node_modules node tests/landing-catalog.test.js
const { chromium } = require('playwright-core');
const BASE=process.env.BASE||'http://localhost:8080/';
let fails=0;const check=(c,m,x)=>{console.log((c?'PASS ':'FAIL ')+m+(c||x===undefined?'':' '+JSON.stringify(x)));if(!c)fails++;};
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 for(const dev of ['desktop','iphone','landscape']){
  const touch=dev!=='desktop';
  const ctx=await b.newContext(touch?{viewport:dev==='iphone'?{width:390,height:844}:{width:844,height:390},hasTouch:true,isMobile:true}:{viewport:{width:1280,height:800}});
  await ctx.addInitScript(()=>{window.__pad={id:'test pad',index:0,connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0})),timestamp:0};navigator.getGamepads=()=>[window.__pad];});
  const p=await ctx.newPage(),errs=[];
  await p.route(/textdb\.dev|ntfy\.sh/,r=>r.abort());
  p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text());});
  await p.goto(BASE);await p.waitForFunction(()=>window.ARCADE);
  const click=async sel=>touch?p.locator(sel).tap():p.locator(sel).click();
  const cards=()=>p.evaluate(()=>[...document.querySelectorAll('.catalog-card')].filter(c=>!c.hidden).map(c=>c.dataset.slug));
  const isOpen=()=>p.evaluate(()=>!document.getElementById('catalog').hidden);
  const pad=async i=>{await p.evaluate(async i=>{   const b=__pad.buttons;b[i]={pressed:true,value:1};   const state=()=>[location.pathname,document.getElementById('catalog')?.hidden,...[...document.querySelectorAll('.catalog-card')].map(c=>c.classList.contains('selected')?'1':'0'),[...document.querySelectorAll('[data-filter][aria-pressed=true]')].map(x=>x.dataset.filter).join()].join(',');   const before=state(),start=performance.now();   await new Promise(resolve=>{const tick=()=>{if(document.getElementById('fade').classList.contains('on')||state()!==before||performance.now()-start>1500)resolve();else requestAnimationFrame(tick);};requestAnimationFrame(tick);});   b[i]={pressed:false,value:0};  },i).catch(e=>{if(i!==0)throw e;});   if(p.url().startsWith('http')) await p.waitForTimeout(150);  };
  await p.evaluate(()=>window.dispatchEvent(new Event('gamepadconnected')));
  const bb=await p.locator('#catalog-open').boundingBox(),vp=p.viewportSize();
  check(bb&&bb.x>=0&&bb.y>=0&&bb.x+bb.width<=vp.width&&bb.y+bb.height<=vp.height,dev+': ALL GAMES button is on screen',bb);
  await click('#catalog-open');
  const total=await p.evaluate(()=>window.ARCADE_GAMES.length);
  check(await isOpen()&&(await cards()).length===total,dev+': catalog lists every game');
  await p.waitForTimeout(500);
  if(process.argv[2])await p.screenshot({path:process.argv[2]+'/catalog-'+dev+'.png'});
  check(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),dev+': no horizontal page overflow');
  await p.locator('#catalog-search').pressSequentially('samd');
  check((await cards()).length===0&&await p.locator('#catalog-empty, .catalog-empty').isVisible()&&p.url()===BASE,dev+': typing search letters does not launch or leave the catalog');
  await p.fill('#catalog-search','tempest');
  check(JSON.stringify(await cards())==='["tube-shooter"]',dev+': alias search finds VORTEX',await cards());
  await p.fill('#catalog-search','communique');
  check((await cards()).includes('planetary-communique'),dev+': search ignores accents');
  await p.fill('#catalog-search','');
  await click('[data-filter="sports"]');
  const sports=await cards();
  check(sports.includes('alexs-gridiron')&&sports.includes('apex-gp')&&!sports.includes('reactor'),dev+': sports filter works',sports);
  await click('[data-filter="all"]');
  await p.mouse.move(vp.width/2,vp.height/2);const before=await p.evaluate(()=>ARCADE.index);
  await p.mouse.wheel(0,500);await p.waitForTimeout(200);
  check(await p.evaluate(()=>ARCADE.index)===before,dev+': wheel in catalog does not rotate the carousel');
  await click('#catalog-close');check(!(await isOpen()),dev+': close button returns to carousel');
  await pad(3);check(await isOpen(),dev+': gamepad Y opens catalog');
  await pad(15);check(await p.evaluate(()=>[...document.querySelectorAll('.catalog-card')].findIndex(c=>c.classList.contains('selected')))===1,dev+': gamepad D-pad selects next game');
  await pad(5);check(await p.locator('[data-filter="action"]').getAttribute('aria-pressed')==='true',dev+': gamepad RB changes filter');
  await pad(1);check(!(await isOpen()),dev+': gamepad B closes catalog');

  await p.keyboard.press('/');
  await p.fill('#catalog-search','reactor');
  await p.keyboard.press('Enter');
  await p.waitForURL(/games\/reactor\//,{timeout:15000});
  check(true,dev+': keyboard search and Enter launches the matching game');
  await p.goBack();await p.waitForFunction(()=>window.ARCADE);
  check(await p.evaluate(()=>ARCADE.items[ARCADE.index].slug)==='reactor',dev+': returning centres the launched game');

  await click('#catalog-open');await click('.catalog-card[data-slug="tube-shooter"]');
  await p.waitForURL(/games\/tube-shooter\//,{timeout:15000});check(true,dev+': '+(touch?'tap':'click')+' on a card launches that game');
  await p.goto(BASE);await p.waitForFunction(()=>window.ARCADE);
  await p.evaluate(()=>window.dispatchEvent(new Event('gamepadconnected')));
  await pad(3);await pad(0);await p.waitForURL(/games\/[^/]+\/index\.html$/,{timeout:15000});
  check(true,dev+': gamepad A launches the selected catalog game');
  check(errs.length===0,dev+': no console errors',errs);
  await ctx.close();
 }
 await b.close();process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
