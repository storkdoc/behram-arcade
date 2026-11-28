// Touch test (iPhone 13 landscape emulation): node tests/touch.mjs
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const base = process.argv[2] || 'http://127.0.0.1:8765';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const ctx = await browser.newContext({ ...devices['iPhone 13 landscape'] });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(base + '/games/jaxons-blockworld/');
await page.evaluate(() => localStorage.clear());
await page.tap('#bQuest');
await page.waitForFunction(() => window.JB && JB.ready, null, { timeout: 120000 });
const W = (fn, a) => page.evaluate(fn, a);
ok(await W(() => document.body.classList.contains('touch') && getComputedStyle(document.getElementById('touch')).display !== 'none'), 'touch controls visible');
const vp = page.viewportSize();
const ptr = (type, id, x, y) => W(([type, id, x, y]) => { const el = document.elementFromPoint(x, y) || document.getElementById('touch'); el.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, pointerType: 'touch', bubbles: true, cancelable: true, isPrimary: id === 1 })); }, [type, id, x, y]);
// walk forward with the virtual joystick
const p0 = await W(() => JB.player.pos.toArray());
await ptr('pointerdown', 1, 120, vp.height - 90); await ptr('pointermove', 1, 120, vp.height - 160);
await page.waitForTimeout(1500);
await ptr('pointerup', 1, 120, vp.height - 160);
const p1 = await W(() => JB.player.pos.toArray());
const moved = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
ok(moved > 1, 'joystick walks the player (' + moved.toFixed(2) + ' blocks)');
// look drag on the right
const y0 = await W(() => JB.player.yaw);
await ptr('pointerdown', 2, vp.width * 0.6, vp.height * 0.4); for (let i = 1; i <= 5; i++) await ptr('pointermove', 2, vp.width * 0.6 + i * 20, vp.height * 0.4); await ptr('pointerup', 2, vp.width * 0.6 + 100, vp.height * 0.4);
await page.waitForTimeout(800);
ok(Math.abs((await W(() => JB.player.yaw)) - y0) > 0.1, 'drag right side to look');
// tap to place a block on the ground ahead
await W(() => { JB.G.inv[0] = { id: JB.B.DIRT, n: 5 }; JB.G.sel = 0; JB.look(JB.player.yaw, -0.45); });
await page.waitForTimeout(300);
const before = await W(() => JB.G.stats.placed);
for (const pitch of [-0.45, -0.3, -0.65, -0.2]) {
  await W(p => JB.look(JB.player.yaw, p), pitch); await page.waitForTimeout(300);
  await ptr('pointerdown', 3, vp.width * 0.6, vp.height * 0.45); await page.waitForTimeout(80); await ptr('pointerup', 3, vp.width * 0.6, vp.height * 0.45);
  await page.waitForTimeout(1000); if (await W(() => JB.G.stats.placed) > before) break;
}
ok(await W(() => JB.G.stats.placed) > before, 'tap on the world places a block ' + JSON.stringify(await W(() => [JB.target(), JB.player.pos.toArray(), JB.player.pitch, JB.G.inv[0]])));
// hold MINE button
const m0 = await W(() => JB.G.stats.mined);
await W(() => JB.look(JB.player.yaw, -0.8));
const box = await page.locator('#tMine').boundingBox();
await ptr('pointerdown', 4, box.x + box.width / 2, box.y + box.height / 2);
await page.waitForFunction(m0 => JB.G.stats.mined > m0, m0, { timeout: 10000 }).catch(() => {});
await ptr('pointerup', 4, box.x + box.width / 2, box.y + box.height / 2);
ok(await W(() => JB.G.stats.mined) > m0, 'holding MINE breaks a block');
// hold still on the world to mine
const m1 = await W(() => JB.G.stats.mined);
await W(() => JB.look(JB.player.yaw, -0.8));
await ptr('pointerdown', 5, vp.width * 0.6, vp.height * 0.45);
await page.waitForFunction(m1 => JB.G.stats.mined > m1, m1, { timeout: 10000 }).catch(() => {});
await ptr('pointerup', 5, vp.width * 0.6, vp.height * 0.45);
ok(await W(() => JB.G.stats.mined) > m1, 'press-and-hold on the world mines');
// craft button opens crafting; craft planks by tapping
await W(() => JB.give(JB.B.LOG, 2));
await page.tap('#tCraft');
ok(await W(() => document.getElementById('craft').classList.contains('on')), 'CRAFT opens inventory + crafting');
await page.tap(`#rList button[data-out="${7}"]`);
ok(await W(() => JB.countOf(JB.B.PLANKS)) >= 4, 'tap CRAFT on planks recipe');
await page.tap('#bCraftClose');
// hotbar tap
const hb = await page.locator('#hotbar .slot').nth(3).boundingBox();
await page.touchscreen.tap(hb.x + hb.width / 2, hb.y + hb.height / 2);
ok(await W(() => JB.G.sel) === 3, 'tap hotbar slot selects it');
// jump
await page.waitForTimeout(500);
const yb = await W(() => JB.player.pos.y);
const jb = await page.locator('#tJump').boundingBox();
await ptr('pointerdown', 6, jb.x + 20, jb.y + 20); await page.waitForTimeout(150); const ya = await W(() => JB.player.pos.y); await ptr('pointerup', 6, jb.x + 20, jb.y + 20);
ok(ya > yb + 0.2, 'JUMP button jumps');
console.log('fps', await W(() => JB.stats.fps));
ok(errors.length === 0, 'no console errors ' + JSON.stringify(errors.slice(0, 4)));
if (process.env.SHOT) { await page.screenshot({ path: process.env.SHOT }); }
await browser.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
