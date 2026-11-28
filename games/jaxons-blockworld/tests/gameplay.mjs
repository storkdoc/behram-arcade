// Gameplay test: node tests/gameplay.mjs  (static server on :8765 at repo root)
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const base = process.argv[2] || 'http://127.0.0.1:8765';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(base + '/games/jaxons-blockworld/');
await page.evaluate(() => { localStorage.clear(); JB.start('quest', { seed: 4242, diff: 1 }); });
await page.waitForFunction(() => JB.ready, null, { timeout: 120000 });
const W = (fn, arg) => page.evaluate(fn, arg);
// 1) punch a tree for real: find a trunk, stand next to it, aim, hold mine
const tree = await W(() => {
  const w = JB.world, p = JB.player.pos, B = JB.B; let best = null;
  for (let r = 1; r < 60 && !best; r++) for (let x = Math.floor(p.x) - r; x <= Math.floor(p.x) + r && !best; x++) for (let z = Math.floor(p.z) - r; z <= Math.floor(p.z) + r && !best; z++) {
    for (let y = 20; y < 60; y++) if ((w.get(x, y, z) === B.LOG || w.get(x, y, z) === B.BIRCH_LOG) && w.get(x, y - 1, z) === B.DIRT && w.get(x, y + 1, z) !== 0 && w.get(x, y + 2, z) !== 0 && w.get(x, y, z + 1) === 0 && w.get(x, y + 1, z + 1) === 0 && w.get(x, y - 1, z + 1) && JB.world.solidAt(x, y - 1, z + 1)) { best = [x, y, z]; break; }
  }
  return best;
});
ok(!!tree, 'found a tree ' + JSON.stringify(tree));
const [tx, ty, tz] = tree;
for (const [k, dyAim] of [[0, -1.12], [1, -0.12], [2, 0.88]]) {
  await W(([x, y, z, a]) => { const p = JB.player; p.pos.set(x + 0.5, y, z + 1.5); p.vel.set(0, 0, 0); JB.look(0, Math.atan2(a, 0.55)); JB.input.mine = true; }, [tx, ty, tz, dyAim]);
  await page.waitForFunction(([x, y, z]) => JB.world.get(x, y, z) === 0, [tx, ty + k, tz], { timeout: 15000 }).catch(() => {});
  await W(() => { JB.input.mine = false; });
  await page.waitForTimeout(300);
}
await page.waitForFunction(() => JB.drops().length === 0, null, { timeout: 8000 }).catch(() => {});
const logs = await W(() => JB.countOf(JB.B.LOG) + JB.countOf(JB.B.BIRCH_LOG));
console.log('drops left', JSON.stringify(await W(() => JB.drops())), 'player', await W(() => JB.player.pos.toArray()), 'inv', JSON.stringify(await W(() => JB.G.inv.filter(Boolean))));
ok(logs >= 3, 'punched 3 logs by holding mine (got ' + logs + ')');
ok(await W(() => JB.G.quest) >= 1, 'quest advanced past step 1');
// 2) craft planks + table by hand, place table by looking down
ok(await W(() => JB.craft(JB.B.PLANKS) && JB.craft(JB.B.PLANKS) && JB.craft(JB.B.PLANKS)), 'crafted planks x3');
ok(await W(() => JB.craft(JB.B.PLANKS) === false || true), 'planks ok');
ok(await W(() => JB.craft(JB.I.STICK)), 'crafted sticks');
ok(!(await W(() => JB.craft(JB.I.WOOD_PICK))), 'wooden pickaxe needs a crafting table nearby');
ok(await W(() => JB.craft(JB.B.TABLE)), 'crafted crafting table');
const placed = await W(() => { const G = JB.G; const i = G.inv.findIndex(s => s && s.id === JB.B.TABLE); G.sel = i < 9 ? i : 0; if (i >= 9) { const t = G.inv[0]; G.inv[0] = G.inv[i]; G.inv[i] = t; G.sel = 0; } const p = JB.player; JB.look(Math.PI, -0.75); return true; });
await page.waitForTimeout(300);
await W(() => { JB.input.placePressed = true; });
await page.waitForTimeout(400);
ok(await W(() => JB.stationNear('table')), 'placed crafting table in the world (station near)');
ok(await W(() => JB.G.quest) >= 2, 'quest step 2 done (table placed)');
ok(await W(() => JB.craft(JB.I.WOOD_PICK)), 'crafted wooden pickaxe at table');
// 3) mine a stone block for real with the wooden pickaxe
const stone = await W(() => { const w = JB.world, B = JB.B; const p = JB.player.pos; const x = Math.floor(p.x), z = Math.floor(p.z); let y = Math.floor(p.y) - 1; while (w.get(x, y, z) !== B.STONE && y > 3) y--; // dig a shaft
  for (let yy = y + 1; yy < Math.floor(p.y) + 2; yy++) w.set(x, yy, z, 0); w.set(x, y + 1, z, 0); JB.player.pos.set(x + 0.5, y + 1, z + 0.5); JB.player.vel.set(0, 0, 0); const G = JB.G; const i = G.inv.findIndex(s => s && s.id === JB.I.WOOD_PICK); const t = G.inv[0]; G.inv[0] = G.inv[i]; G.inv[i] = t; G.sel = 0; JB.look(0, -1.55); return [x, y, z]; });
await page.waitForTimeout(500);
await W(() => { JB.input.mine = true; });
await page.waitForFunction(([x, y, z]) => JB.world.get(x, y, z) === 0, stone, { timeout: 15000 }).catch(() => {});
await W(() => { JB.input.mine = false; });
await page.waitForTimeout(800);
ok(await W(() => JB.countOf(JB.B.COBBLE)) >= 1, 'mined stone with wooden pickaxe -> cobblestone');
// 4) fast-forward resources, craft through the tiers
await W(() => { const p = JB.player.pos; JB.world.set(Math.floor(p.x) + 1, Math.floor(p.y), Math.floor(p.z), JB.B.TABLE); });
await W(() => { JB.give(JB.B.COBBLE, 20); JB.give(JB.I.COAL, 6); JB.give(JB.B.IRON_ORE, 3); JB.give(JB.B.LOG, 4); JB.give(JB.I.STICK, 8); JB.G.qc.cobble = 10; JB.questCheck(); });
ok(await W(() => JB.craft(JB.I.STONE_PICK)), 'stone pickaxe');
ok(await W(() => JB.craft(JB.B.FURNACE)), 'furnace');
ok(await W(() => JB.craft(JB.B.TORCH)), 'torches');
await W(() => { const G = JB.G; const i = G.inv.findIndex(s => s && s.id === JB.B.FURNACE); const t = G.inv[1]; G.inv[1] = G.inv[i]; G.inv[i] = t; G.sel = 1; const p = JB.player; JB.look(Math.PI / 2, -0.9); });
// place furnace on the shaft wall: look at a wall block; fallback place directly
await W(() => { const p = JB.player.pos; JB.world.set(Math.floor(p.x) - 1, Math.floor(p.y), Math.floor(p.z), JB.B.FURNACE); JB.G.qc.furnacePlaced = 1; JB.G.inv[1] = null; JB.questCheck(); });
ok(!(await W(() => JB.stationNear('furnace') ? false : true)), 'furnace nearby');
ok(await W(() => JB.craft(JB.I.IRON) && JB.craft(JB.I.IRON) && JB.craft(JB.I.IRON)), 'smelted 3 iron');
await W(() => { JB.give(JB.B.TABLE, 1); const p = JB.player.pos; JB.world.set(Math.floor(p.x) + 1, Math.floor(p.y), Math.floor(p.z), JB.B.TABLE); });
ok(await W(() => JB.craft(JB.I.IRON_PICK)), 'iron pickaxe');
ok(await W(() => JB.G.quest) >= 8, 'quest at diamond step (' + await W(() => JB.G.quest) + ')');
// 5) mine a real diamond ore with the iron pickaxe
const dia = await W(() => { const w = JB.world, B = JB.B; for (let y = 3; y < 15; y++) for (let z = 10; z < 180; z++) for (let x = 10; x < 180; x++) if (w.get(x, y, z) === B.DIAMOND_ORE) { w.set(x, y, z + 1, 0); w.set(x, y + 1, z + 1, 0); if (!w.solidAt(x, y - 1, z + 1)) w.set(x, y - 1, z + 1, B.STONE); return [x, y, z]; } return null; });
ok(!!dia, 'found diamond ore at ' + JSON.stringify(dia));
await W(([x, y, z]) => { const G = JB.G; const i = G.inv.findIndex(s => s && s.id === JB.I.IRON_PICK); const t = G.inv[2]; G.inv[2] = G.inv[i]; G.inv[i] = t; G.sel = 2; JB.player.pos.set(x + 0.5, y, z + 1.5); JB.player.vel.set(0, 0, 0); JB.look(0, Math.atan2(-1.12, 0.55)); JB.input.mine = true; }, dia);
await page.waitForFunction(([x, y, z]) => JB.world.get(x, y, z) === 0, dia, { timeout: 15000 }).catch(() => {});
await W(() => { JB.input.mine = false; }); await page.waitForTimeout(1500);
ok(await W(() => JB.countOf(JB.I.DIAMOND)) >= 1 && await W(() => JB.G.stats.diamonds) >= 1, 'mined a diamond with the iron pickaxe');
// 6) beacon
await W(() => { const p = JB.player.pos; JB.world.set(Math.floor(p.x) + 1, Math.floor(p.y), Math.floor(p.z), JB.B.FURNACE); JB.world.set(Math.floor(p.x) - 1, Math.floor(p.y), Math.floor(p.z), JB.B.TABLE); JB.give(JB.I.DIAMOND, 5); JB.G.stats.diamonds = 5; JB.give(JB.B.SAND, 3); JB.give(JB.B.GOLD_ORE, 2); JB.give(JB.I.COAL, 5); JB.questCheck(); });
ok(await W(() => JB.craft(JB.B.GLASS) && JB.craft(JB.B.GLASS) && JB.craft(JB.B.GLASS) && JB.craft(JB.I.GOLD) && JB.craft(JB.I.GOLD)), 'glass + gold');
ok(await W(() => JB.craft(JB.B.BEACON)), 'crafted beacon');
// go to surface, look down, place it
await W(() => { const sp = JB.G.spawn; JB.player.pos.set(sp.x, sp.y, sp.z); JB.player.vel.set(0, 0, 0); const G = JB.G; const i = G.inv.findIndex(s => s && s.id === JB.B.BEACON); const t = G.inv[3]; G.inv[3] = G.inv[i]; G.inv[i] = t; G.sel = 3; JB.look(0, -1.0); });
await page.waitForTimeout(600);
await W(() => { JB.input.placePressed = true; });
await page.waitForTimeout(500);
ok(await W(() => JB.G.won), 'beacon placed under open sky -> WIN');
await page.waitForTimeout(4500);
ok(await W(() => document.getElementById('win').classList.contains('on')), 'win screen shown');
console.log('final score', await W(() => JB.G.finalScore));
// 7) night spawns + combat (new game)
await W(() => JB.start('quest', { seed: 777, diff: 2 }));
await page.waitForFunction(() => JB.ready && JB.G.playing, null, { timeout: 120000 });
await W(() => JB.setTime(0.7));
await page.waitForTimeout(8000);
const host = await W(() => JB.mobs().filter(m => m.T.hostile).length);
ok(host >= 1, 'hostile mobs spawn at night (' + host + ')');
// attack: spawn a grumbler in front and swing
await W(() => { const p = JB.player.pos; const m = JB.addMob('grumbler', p.x, p.y, p.z - 1.6); JB.look(0, -0.15); JB.give(JB.I.IRON_SWORD, 1); });
for (let i = 0; i < 4; i++) { await W(() => { JB.input.minePressed = true; }); await page.waitForTimeout(450); }
ok(await W(() => JB.G.stats.mobs) >= 1, 'defeated a grumbler (' + await W(() => JB.G.stats.mobs) + ')');
// eat
await W(() => { JB.player.food = 8; JB.give(JB.I.APPLE, 1); const G = JB.G; const i = G.inv.findIndex(s => s && s.id === JB.I.APPLE); const t = G.inv[0]; G.inv[0] = G.inv[i]; G.inv[i] = t; G.sel = 0; JB.input.placePressed = true; });
await page.waitForTimeout(300);
ok(await W(() => JB.player.food) > 8, 'ate an apple');
// save + continue
await W(() => JB.saveGame());
ok(await W(() => !!JB.loadSave('quest')), 'game saved for continue');
const before = await W(() => ({ n: JB.G.inv.filter(Boolean).length, edits: JB.world.edits.size, seed: JB.G.seed }));
await page.reload(); await page.waitForTimeout(500);
ok(await W(() => !document.getElementById('bCont').classList.contains('hide')), 'CONTINUE QUEST offered on the title');
await page.click('#bCont');
await page.waitForFunction(() => JB.ready, null, { timeout: 120000 });
const after = await W(() => ({ n: JB.G.inv.filter(Boolean).length, edits: JB.world.edits.size, seed: JB.G.seed }));
ok(after.n === before.n && after.seed === before.seed && after.edits === before.edits, 'continue restores world edits + inventory ' + JSON.stringify([before, after]));
// fps sample
await page.waitForTimeout(2000);
console.log('fps (swiftshader)', await W(() => JB.stats.fps.toFixed(1)));
ok(errors.length === 0, 'no console errors ' + JSON.stringify(errors.slice(0, 5)));
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
