// node games/star-raider/tests/respawn.test.js
// Co-op and WAR respawns choose a friendly starbase away from enemies and the sector of death, with 3 s to recover.
const S = require('../js/sim.js');
let fail = 0; const ok = (c, m, x) => { console.log((c ? 'PASS ' : 'FAIL ') + m + (c || x === undefined ? '' : ' ' + JSON.stringify(x))); if (!c) fail++; };
const DT = 1 / 30;
function world(mode, seed) {
 const G = S.newGame({ mode: mode === 'war' ? 'war' : undefined, seed, diff: 1 });
 const p = [S.addPlayer(G, 0), S.addPlayer(G, 1)];
 return { G, p };
}
function fleet(G, b, team) {
 const f = { id: G.nextId++, team, x: b.x, y: b.y, px: b.x, py: b.y, mt: 0, d: 2, l: 0, h: 0, type: 'patrol', moveT: 1000, role: 'raider' };
 G.fleets.push(f); return f;
}
function advance(G, sec, inp = {}) { for (let t = 0; t < sec - 1e-9; t += DT) S.stepWorld(G, [inp, {}], DT); }
function respawn(G, a) { a.respawn = DT / 2; S.stepWorld(G, [{}, {}], DT); }

for (const mode of ['war', 'coop']) for (const side of mode === 'war' ? [0, 1] : [0]) {
 let n = 0, bad = 0, examples = [];
 for (let seed = 1; seed <= 30; seed++) {
  const { G, p } = world(mode, seed), a = p[side], b = p[1 - side];
  const own = G.bases.filter(x => x.alive && (mode !== 'war' || x.team === side));
  const death = own[seed % own.length], safe = own[(seed % own.length + 1) % own.length];
  for (const x of own) if (x !== safe) fleet(G, x, mode === 'war' ? 1 - side : undefined);
  a.sx = death.x; a.sy = death.y;
  if (mode === 'war') { b.sx = death.x; b.sy = death.y; }
  S.kill(G, a, 'TEST'); respawn(G, a); n++;
  if (!a.alive || a.sx !== safe.x || a.sy !== safe.y || S.hostiles(G, a).length) { bad++; if (examples.length < 3) examples.push({ seed, at:[a.sx,a.sy], safe:[safe.x,safe.y] }); }
 }
 ok(bad === 0, mode + ' pilot ' + side + ': ' + (n-bad) + '/' + n + ' respawns use the only safe friendly base', examples);
}

{
 const { G, p } = world('war', 7), [a,b] = p;
 const own = G.bases.filter(x => x.team === 0);
 // every base dangerous: fall back to a different base rather than the death sector
 for (const x of own) fleet(G, x, 1);
 a.sx = own[0].x; a.sy = own[0].y; S.kill(G,a,'TEST'); respawn(G,a);
 ok(a.alive && own.some(x=>x.x===a.sx&&x.y===a.sy) && !(a.sx===own[0].x&&a.sy===own[0].y), 'all bases contested: still respawns at another friendly base');
 ok(a.spawnT > 2.9, 'recovery protection starts at respawn');
 const e0=a.energy;
 const shoot=()=>G.shots.push({id:G.nextId++,own:-1,team:1,sk:S.key(a.sx,a.sy),pos:[a.pos[0],a.pos[1],a.pos[2]-1],vel:[0,0,60],life:1,kind:'plasma',tgt:a.idx});
 shoot(); advance(G,DT*2);
 ok(a.alive && a.energy >= e0-100 && Object.values(a.dmg).every(v=>v===0), 'incoming plasma does no damage during recovery', {e0,e:a.energy,dmg:a.dmg});
 // isolate energy drain: check hit events across the protected interval
 let hits=0;
 for(let i=0;i<20;i++){shoot();S.stepWorld(G,[{},{}],DT);hits+=G.ev.filter(e=>e.e==='phit'&&e.p===0).length;}
 ok(hits===0,'no hit events while protected',hits);
 advance(G,3.1); a.hitT=0;
 let after=0;
 for(let i=0;i<4;i++){shoot();S.stepWorld(G,[{},{}],DT);after+=G.ev.filter(e=>e.e==='phit'&&e.p===0).length;}
 ok(a.spawnT===0 && (after>0||!a.alive),'protection expires after 3 seconds',{spawnT:a.spawnT,after});
}
{
 const {G,p}=world('war',11),[a,b]=p;
 const own=G.bases.filter(x=>x.team===0);
 // only one friendly base left: return there
 own.slice(1).forEach(x=>x.alive=false);
 a.sx=own[0].x;a.sy=own[0].y;S.kill(G,a,'TEST');respawn(G,a);
 ok(a.alive&&a.sx===own[0].x&&a.sy===own[0].y,'single remaining friendly base is still used');
 S.stepWorld(G,[{fire:1},{}],DT);
 ok(a.spawnT===0,'firing ends recovery protection');
 S.kill(G,a,'TEST');respawn(G,a);
 G.war.mines.push({id:G.nextId++,team:1,x:a.sx,y:a.sy,n:1});
 S.kill(G,a,'TEST');respawn(G,a);
 ok(a.alive&&Object.values(a.dmg).every(v=>v===0),'mined fallback base does not damage a protected respawn',a.dmg);
}
console.log(fail ? fail+' FAILED':'ALL PASSED');process.exit(fail?1:0);
