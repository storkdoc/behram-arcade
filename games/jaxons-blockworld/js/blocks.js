/* ==========================================================================
   JAXON'S BLOCKWORLD — blocks.js
   Block + item registry, crafting recipes, and the procedurally painted
   16x16 pixel-art texture atlas (256x256, nearest filtering).
   ========================================================================== */
import { mulberry32 } from './noise.js';

export const B = { AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, COBBLE: 4, LOG: 5, LEAVES: 6, PLANKS: 7, SAND: 8, WATER: 9, COAL_ORE: 10, IRON_ORE: 11, GOLD_ORE: 12, DIAMOND_ORE: 13, BEDROCK: 14, TORCH: 15, TABLE: 16, FURNACE: 17, GLASS: 18, BEACON: 19, BED: 20, ROSE: 21, TALLGRASS: 22, WOOL: 23, SNOW: 24, DANDELION: 25, GRAVEL: 26, BRICK: 27, BIRCH_LOG: 28, BIRCH_LEAVES: 29 };
export const I = { STICK: 100, COAL: 101, IRON: 102, GOLD: 103, DIAMOND: 104, WOOD_PICK: 105, STONE_PICK: 106, IRON_PICK: 107, WOOD_SWORD: 108, STONE_SWORD: 109, IRON_SWORD: 110, RAW_PORK: 111, PORK: 112, RAW_MUTTON: 113, MUTTON: 114, RAW_CHICKEN: 115, CHICKEN: 116, APPLE: 117, DIAMOND_SWORD: 118 };

// tile indices in the atlas
export const T = { grass_top: 0, grass_side: 1, dirt: 2, stone: 3, cobble: 4, log_side: 5, log_top: 6, leaves: 7, planks: 8, sand: 9, water: 10, coal_ore: 11, iron_ore: 12, gold_ore: 13, diamond_ore: 14, bedrock: 15,
  torch: 16, table_top: 17, table_side: 18, table_front: 19, furnace_front: 20, furnace_side: 21, furnace_top: 22, glass: 23, beacon: 24, bed_top: 25, bed_side: 26, rose: 27, tallgrass: 28, wool: 29, snow_side: 30, snow_top: 31,
  dandelion: 32, gravel: 33, brick: 34, birch_side: 35, birch_top: 36, birch_leaves: 37, furnace_lit: 38,
  stick: 48, coal: 49, iron: 50, gold: 51, diamond: 52, wood_pick: 53, stone_pick: 54, iron_pick: 55, wood_sword: 56, stone_sword: 57, iron_sword: 58, raw_pork: 59, pork: 60, raw_mutton: 61, mutton: 62, raw_chicken: 63, chicken: 64, apple: 65, diamond_sword: 66,
  crack0: 80 };

// shape: cube | cross | torch | bed | water ; pass: opaque | cutout | water
// hard = seconds by hand; tier = pickaxe tier needed to get a drop (0 = none)
const D = [];
function def(id, o) { D[id] = Object.assign({ id, shape: 'cube', pass: 'opaque', solid: true, opaque: true, hard: 0.6, tier: 0, pick: false, light: 0, drop: id, tiles: null }, o); }
def(B.AIR, { name: 'Air', solid: false, opaque: false, shape: 'none', pass: 'none' });
def(B.GRASS, { name: 'Grass Block', tiles: [T.grass_top, T.dirt, T.grass_side], hard: 0.55, drop: B.DIRT, snd: 'grass' });
def(B.DIRT, { name: 'Dirt', tiles: [T.dirt, T.dirt, T.dirt], hard: 0.45, snd: 'dirt' });
def(B.STONE, { name: 'Stone', tiles: [T.stone, T.stone, T.stone], hard: 2.6, tier: 1, pick: true, drop: B.COBBLE, snd: 'stone' });
def(B.COBBLE, { name: 'Cobblestone', tiles: [T.cobble, T.cobble, T.cobble], hard: 2.8, tier: 1, pick: true, snd: 'stone' });
def(B.LOG, { name: 'Oak Log', tiles: [T.log_top, T.log_top, T.log_side], hard: 1.3, snd: 'wood' });
def(B.BIRCH_LOG, { name: 'Birch Log', tiles: [T.birch_top, T.birch_top, T.birch_side], hard: 1.3, snd: 'wood' });
def(B.LEAVES, { name: 'Leaves', tiles: [T.leaves, T.leaves, T.leaves], pass: 'cutout', opaque: false, hard: 0.2, drop: 0, snd: 'grass', leaves: true });
def(B.BIRCH_LEAVES, { name: 'Birch Leaves', tiles: [T.birch_leaves, T.birch_leaves, T.birch_leaves], pass: 'cutout', opaque: false, hard: 0.2, drop: 0, snd: 'grass', leaves: true });
def(B.PLANKS, { name: 'Planks', tiles: [T.planks, T.planks, T.planks], hard: 1.1, snd: 'wood' });
def(B.SAND, { name: 'Sand', tiles: [T.sand, T.sand, T.sand], hard: 0.45, snd: 'sand' });
def(B.GRAVEL, { name: 'Gravel', tiles: [T.gravel, T.gravel, T.gravel], hard: 0.5, snd: 'sand' });
def(B.WATER, { name: 'Water', tiles: [T.water, T.water, T.water], shape: 'water', pass: 'water', solid: false, opaque: false, hard: -1, drop: 0 });
def(B.COAL_ORE, { name: 'Coal Ore', tiles: [T.coal_ore, T.coal_ore, T.coal_ore], hard: 3, tier: 1, pick: true, drop: I.COAL, snd: 'stone', xp: 20 });
def(B.IRON_ORE, { name: 'Iron Ore', tiles: [T.iron_ore, T.iron_ore, T.iron_ore], hard: 3.4, tier: 2, pick: true, snd: 'stone', xp: 50 });
def(B.GOLD_ORE, { name: 'Gold Ore', tiles: [T.gold_ore, T.gold_ore, T.gold_ore], hard: 3.4, tier: 3, pick: true, snd: 'stone', xp: 80 });
def(B.DIAMOND_ORE, { name: 'Diamond Ore', tiles: [T.diamond_ore, T.diamond_ore, T.diamond_ore], hard: 3.6, tier: 3, pick: true, drop: I.DIAMOND, snd: 'stone', xp: 250 });
def(B.BEDROCK, { name: 'Bedrock', tiles: [T.bedrock, T.bedrock, T.bedrock], hard: -1, snd: 'stone' });
def(B.TORCH, { name: 'Torch', tiles: [T.torch, T.torch, T.torch], shape: 'torch', pass: 'cutout', solid: false, opaque: false, hard: 0.01, light: 14, snd: 'wood' });
def(B.TABLE, { name: 'Crafting Table', tiles: [T.table_top, T.planks, T.table_side, T.table_front], hard: 1.2, snd: 'wood' });
def(B.FURNACE, { name: 'Furnace', tiles: [T.furnace_top, T.furnace_top, T.furnace_side, T.furnace_front], hard: 2.8, tier: 1, pick: true, light: 7, snd: 'stone' });
def(B.GLASS, { name: 'Glass', tiles: [T.glass, T.glass, T.glass], pass: 'cutout', opaque: false, hard: 0.3, snd: 'glass' });
def(B.BEACON, { name: 'Beacon', tiles: [T.beacon, T.beacon, T.beacon], pass: 'cutout', opaque: false, hard: 2, light: 15, snd: 'glass' });
def(B.BED, { name: 'Bed', tiles: [T.bed_top, T.planks, T.bed_side], shape: 'bed', opaque: false, hard: 0.3, snd: 'wool' });
def(B.ROSE, { name: 'Rose', tiles: [T.rose, T.rose, T.rose], shape: 'cross', pass: 'cutout', solid: false, opaque: false, hard: 0.01, snd: 'grass' });
def(B.DANDELION, { name: 'Dandelion', tiles: [T.dandelion, T.dandelion, T.dandelion], shape: 'cross', pass: 'cutout', solid: false, opaque: false, hard: 0.01, snd: 'grass' });
def(B.TALLGRASS, { name: 'Tall Grass', tiles: [T.tallgrass, T.tallgrass, T.tallgrass], shape: 'cross', pass: 'cutout', solid: false, opaque: false, hard: 0.01, drop: 0, snd: 'grass', replaceable: true });
def(B.WOOL, { name: 'Wool', tiles: [T.wool, T.wool, T.wool], hard: 0.4, snd: 'wool' });
def(B.SNOW, { name: 'Snowy Grass', tiles: [T.snow_top, T.dirt, T.snow_side], hard: 0.55, drop: B.DIRT, snd: 'snow' });
def(B.BRICK, { name: 'Bricks', tiles: [T.brick, T.brick, T.brick], hard: 2.6, tier: 1, pick: true, snd: 'stone' });
export const BLOCKS = D;
export const NB = 30;
// fast lookup tables for the mesher
export const OPAQUE = new Uint8Array(256), SOLID = new Uint8Array(256), LIGHTEMIT = new Uint8Array(256), LIGHTBLOCK = new Uint8Array(256);
for (let i = 0; i < NB; i++) { const d = D[i]; if (!d) continue; OPAQUE[i] = d.opaque ? 1 : 0; SOLID[i] = d.solid ? 1 : 0; LIGHTEMIT[i] = d.light; LIGHTBLOCK[i] = d.opaque ? 15 : (d.leaves ? 1 : (i === B.WATER ? 2 : 0)); }

const IT = [];
function item(id, o) { IT[id] = Object.assign({ id, stack: 64 }, o); }
item(I.STICK, { name: 'Stick', tile: T.stick });
item(I.COAL, { name: 'Coal', tile: T.coal, fuel: true });
item(I.IRON, { name: 'Iron Ingot', tile: T.iron });
item(I.GOLD, { name: 'Gold Ingot', tile: T.gold });
item(I.DIAMOND, { name: 'Diamond', tile: T.diamond });
item(I.WOOD_PICK, { name: 'Wooden Pickaxe', tile: T.wood_pick, stack: 1, pickTier: 1, speed: 2.2, dmg: 2, tool: true });
item(I.STONE_PICK, { name: 'Stone Pickaxe', tile: T.stone_pick, stack: 1, pickTier: 2, speed: 3.6, dmg: 3, tool: true });
item(I.IRON_PICK, { name: 'Iron Pickaxe', tile: T.iron_pick, stack: 1, pickTier: 3, speed: 5.5, dmg: 4, tool: true });
item(I.WOOD_SWORD, { name: 'Wooden Sword', tile: T.wood_sword, stack: 1, dmg: 4, tool: true, sword: true });
item(I.STONE_SWORD, { name: 'Stone Sword', tile: T.stone_sword, stack: 1, dmg: 5, tool: true, sword: true });
item(I.IRON_SWORD, { name: 'Iron Sword', tile: T.iron_sword, stack: 1, dmg: 7, tool: true, sword: true });
item(I.DIAMOND_SWORD, { name: 'Diamond Sword', tile: T.diamond_sword, stack: 1, dmg: 10, tool: true, sword: true });
item(I.RAW_PORK, { name: 'Raw Porkchop', tile: T.raw_pork, food: 3 });
item(I.PORK, { name: 'Cooked Porkchop', tile: T.pork, food: 8 });
item(I.RAW_MUTTON, { name: 'Raw Mutton', tile: T.raw_mutton, food: 2 });
item(I.MUTTON, { name: 'Cooked Mutton', tile: T.mutton, food: 6 });
item(I.RAW_CHICKEN, { name: 'Raw Chicken', tile: T.raw_chicken, food: 2 });
item(I.CHICKEN, { name: 'Cooked Chicken', tile: T.chicken, food: 6 });
item(I.APPLE, { name: 'Apple', tile: T.apple, food: 4 });
export const ITEMS = IT;
export const isBlock = id => id > 0 && id < 100;
export const nameOf = id => isBlock(id) ? D[id].name : (IT[id] ? IT[id].name : '?');
export const stackOf = id => isBlock(id) ? 64 : (IT[id] ? IT[id].stack : 64);
export const isFuel = id => id === I.COAL || id === B.PLANKS || id === B.LOG || id === B.BIRCH_LOG || id === I.STICK;

// at: 'hand' | 'table' | 'furnace'. Furnace recipes burn 1 fuel (coal, planks, logs or sticks) per craft.
export const RECIPES = [
  { out: B.PLANKS, n: 4, need: [[B.LOG, 1]], at: 'hand', alt: [[B.BIRCH_LOG, 1]] },
  { out: I.STICK, n: 4, need: [[B.PLANKS, 2]], at: 'hand' },
  { out: B.TABLE, n: 1, need: [[B.PLANKS, 4]], at: 'hand' },
  { out: B.TORCH, n: 4, need: [[I.STICK, 1], [I.COAL, 1]], at: 'hand' },
  { out: I.WOOD_PICK, n: 1, need: [[B.PLANKS, 3], [I.STICK, 2]], at: 'table' },
  { out: I.WOOD_SWORD, n: 1, need: [[B.PLANKS, 2], [I.STICK, 1]], at: 'table' },
  { out: I.STONE_PICK, n: 1, need: [[B.COBBLE, 3], [I.STICK, 2]], at: 'table' },
  { out: I.STONE_SWORD, n: 1, need: [[B.COBBLE, 2], [I.STICK, 1]], at: 'table' },
  { out: B.FURNACE, n: 1, need: [[B.COBBLE, 8]], at: 'table' },
  { out: I.IRON, n: 1, need: [[B.IRON_ORE, 1]], at: 'furnace', fuel: 1 },
  { out: I.GOLD, n: 1, need: [[B.GOLD_ORE, 1]], at: 'furnace', fuel: 1 },
  { out: B.GLASS, n: 1, need: [[B.SAND, 1]], at: 'furnace', fuel: 1 },
  { out: B.STONE, n: 1, need: [[B.COBBLE, 1]], at: 'furnace', fuel: 1 },
  { out: I.PORK, n: 1, need: [[I.RAW_PORK, 1]], at: 'furnace', fuel: 1 },
  { out: I.MUTTON, n: 1, need: [[I.RAW_MUTTON, 1]], at: 'furnace', fuel: 1 },
  { out: I.CHICKEN, n: 1, need: [[I.RAW_CHICKEN, 1]], at: 'furnace', fuel: 1 },
  { out: I.IRON_PICK, n: 1, need: [[I.IRON, 3], [I.STICK, 2]], at: 'table' },
  { out: I.IRON_SWORD, n: 1, need: [[I.IRON, 2], [I.STICK, 1]], at: 'table' },
  { out: B.BED, n: 1, need: [[B.WOOL, 3], [B.PLANKS, 3]], at: 'table' },
  { out: B.BRICK, n: 4, need: [[B.COBBLE, 2], [B.SAND, 2]], at: 'furnace', fuel: 1 },
  { out: I.DIAMOND_SWORD, n: 1, need: [[I.DIAMOND, 2], [I.STICK, 1]], at: 'table' },
  { out: B.BEACON, n: 1, need: [[I.DIAMOND, 5], [B.GLASS, 3], [I.GOLD, 2]], at: 'table', star: true },
];

/* ------------------------------ texture atlas ----------------------------- */
const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export function buildAtlas() {
  const S = 16, N = 16, cv = document.createElement('canvas'); cv.width = cv.height = S * N;
  const g = cv.getContext('2d'); const img = g.createImageData(S * N, S * N); const data = img.data;
  const avg = [];
  function tile(idx, fn, seed = idx * 7919) {
    const r = mulberry32(seed + 17), tx = (idx % N) * S, ty = ((idx / N) | 0) * S; let sr = 0, sg = 0, sb = 0, cnt = 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const c = fn(x, y, r); const o = ((ty + y) * S * N + tx + x) * 4;
      if (!c) { data[o + 3] = 0; continue; }
      data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = c[3] === undefined ? 255 : c[3];
      if (data[o + 3] > 100) { sr += c[0]; sg += c[1]; sb += c[2]; cnt++; }
    }
    avg[idx] = cnt ? [sr / cnt / 255, sg / cnt / 255, sb / cnt / 255] : [1, 1, 1];
  }
  const shade = (c, k) => [Math.max(0, Math.min(255, c[0] * k)), Math.max(0, Math.min(255, c[1] * k)), Math.max(0, Math.min(255, c[2] * k))];
  const noisy = (base, amt) => (x, y, r) => shade(hex(base), 1 - amt + r() * amt * 2);
  const pal = (arr) => (r) => hex(arr[(r() * arr.length) | 0]);
  // per-tile static random fields so neighbouring pixels can relate
  const field = (seed) => { const r = mulberry32(seed), f = new Float32Array(256); for (let i = 0; i < 256; i++) f[i] = r(); return (x, y) => f[((y + 16) % 16) * 16 + ((x + 16) % 16)]; };

  const dirtP = ['#8b5a2b', '#7a4e24', '#9a6633', '#6e4520', '#a06c3a'];
  const dirt = (x, y, r) => pal(dirtP)(r);
  const grassP = ['#5fae3a', '#56a034', '#6cbb44', '#4c9330', '#78c64c'];
  tile(T.grass_top, (x, y, r) => pal(grassP)(r));
  tile(T.dirt, dirt);
  { const f = field(91); tile(T.grass_side, (x, y, r) => { const edge = 3 + (f(x, 0) * 3 | 0); return y < edge ? pal(grassP)(r) : (y === edge && f(x, 1) > 0.6 ? hex('#4c9330') : pal(dirtP)(r)); }); }
  const stoneP = ['#8a8a8a', '#7d7d7d', '#959595', '#6f6f6f', '#888'];
  { const f = field(33); tile(T.stone, (x, y, r) => { const v = f(x, y) * 0.5 + f(x + 1, y) * 0.25 + f(x, y + 1) * 0.25; return shade(hex('#868686'), 0.82 + v * 0.32 - (f(x * 3, y * 5) > 0.93 ? 0.2 : 0)); }); }
  { const f = field(44); tile(T.cobble, (x, y, r) => { const cx = ((x + (y >> 2) * 3) >> 2), cy = y >> 2; const edge = ((x + (y >> 2) * 3) % 4 === 0) || y % 4 === 0; const k = 0.75 + f(cx, cy) * 0.4; return edge ? hex('#4e4e4e') : shade(hex('#8f8f8f'), k + (r() - 0.5) * 0.12); }); }
  { const f = field(55); tile(T.log_side, (x, y, r) => { const stripe = (x % 4 === 0) || f(x, y >> 2) > 0.85; return stripe ? shade(hex('#4a331a'), 0.9 + r() * 0.2) : shade(hex('#6b4a26'), 0.85 + r() * 0.3); }); }
  tile(T.log_top, (x, y, r) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); if (d > 6.6) return shade(hex('#5a3e1f'), 0.9 + r() * 0.2); return ((d | 0) % 2 ? hex('#b08a52') : hex('#9b7642')).map(v => v * (0.92 + r() * 0.12)); });
  { const f = field(56); tile(T.birch_side, (x, y, r) => { const dark = f(x >> 1, y) > 0.82 || (f(x, y >> 1) > 0.9); return dark ? hex('#2b2b2b') : shade(hex('#e8e4d6'), 0.88 + r() * 0.14); }); }
  tile(T.birch_top, (x, y, r) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); if (d > 6.6) return shade(hex('#dcd8c8'), 0.9 + r() * 0.15); return ((d | 0) % 2 ? hex('#c9b47c') : hex('#b9a36c')).map(v => v * (0.92 + r() * 0.12)); });
  tile(T.leaves, (x, y, r) => { const v = r(); if (v < 0.13) return null; return shade(hex(v > 0.8 ? '#3f8f2a' : v > 0.45 ? '#2f7a22' : '#256619'), 0.9 + r() * 0.25); });
  tile(T.birch_leaves, (x, y, r) => { const v = r(); if (v < 0.13) return null; return shade(hex(v > 0.8 ? '#86b84a' : v > 0.45 ? '#6fa23c' : '#5c8a30'), 0.9 + r() * 0.25); });
  tile(T.planks, (x, y, r) => { const row = y >> 2, seam = y % 4 === 3 || ((x + row * 5) % 8 === 0 && y % 4 !== 3); return seam ? hex('#7a5a2e') : shade(hex(row % 2 ? '#b8894c' : '#c4955a'), 0.9 + r() * 0.15); });
  tile(T.sand, (x, y, r) => shade(hex('#e3d39a'), 0.9 + r() * 0.15));
  tile(T.gravel, (x, y, r) => pal(['#8a8580', '#6b6560', '#a09a95', '#5a5550', '#7d7570'])(r));
  tile(T.water, (x, y, r) => { const w = Math.sin((x + y * 0.5) * 0.8) * 0.5 + 0.5; return [40 + w * 30, 100 + w * 40, 200 + w * 30, 170]; });
  const ore = (spots, seed) => { const f = field(seed); return (x, y, r) => { const base = shade(hex('#868686'), 0.82 + f(x, y) * 0.3); for (const [sx, sy, c] of spots) { const dx = x - sx, dy = y - sy; if (dx * dx + dy * dy <= 2.3) return shade(hex(c), (dx <= 0 && dy <= 0) ? 1.25 : 0.95); } return base; }; };
  tile(T.coal_ore, ore([[3, 3, '#1c1c1c'], [11, 5, '#262626'], [6, 10, '#1c1c1c'], [12, 12, '#2a2a2a'], [2, 13, '#202020']], 61));
  tile(T.iron_ore, ore([[4, 4, '#d8a77f'], [11, 3, '#c99470'], [7, 10, '#e0b48c'], [13, 11, '#c99470'], [3, 13, '#d8a77f']], 62));
  tile(T.gold_ore, ore([[4, 3, '#ffd83a'], [12, 5, '#f5c400'], [6, 11, '#ffe066'], [12, 12, '#f5c400'], [2, 8, '#ffd83a']], 63));
  tile(T.diamond_ore, ore([[4, 4, '#5ff2ec'], [11, 3, '#3fd8e0'], [7, 10, '#8ffcf6'], [13, 11, '#3fd8e0'], [3, 13, '#5ff2ec']], 64));
  tile(T.bedrock, (x, y, r) => pal(['#222', '#3a3a3a', '#555', '#111', '#2c2c2c'])(r));
  tile(T.torch, (x, y, r) => { if (x < 7 || x > 8 || y < 6) return null; if (y < 8) return y === 6 ? hex('#fff7a0') : hex('#ffb020'); return x === 7 ? hex('#8a6233') : hex('#6b4a26'); });
  tile(T.table_top, (x, y, r) => { if (x === 0 || y === 0 || x === 15 || y === 15) return hex('#6b4a26'); if (x === 7 || y === 7 || x === 8 || y === 8) return hex('#7a5a2e'); return shade(hex('#b8894c'), 0.9 + r() * 0.15); });
  tile(T.table_side, (x, y, r) => { if (y < 3) return shade(hex('#b8894c'), 0.9 + r() * 0.1); if ((x === 3 || x === 12) && y > 5) return hex('#5a3e1f'); return y % 4 === 2 ? hex('#7a5a2e') : shade(hex('#a77a43'), 0.9 + r() * 0.15); });
  tile(T.table_front, (x, y, r) => { if (y < 3) return shade(hex('#b8894c'), 0.9 + r() * 0.1); if (x > 3 && x < 7 && y > 4 && y < 12) return hex('#9a9a9a'); if (x > 9 && x < 13 && y > 4 && y < 8) return hex('#c0c0c0'); if (x === 11 && y >= 8 && y < 13) return hex('#6b4a26'); return y % 4 === 2 ? hex('#7a5a2e') : shade(hex('#a77a43'), 0.9 + r() * 0.15); });
  const furnaceBase = (x, y, r) => (x === 0 || y === 0 || x === 15 || y === 15) ? hex('#555') : shade(hex('#7d7d7d'), 0.85 + r() * 0.25);
  tile(T.furnace_side, furnaceBase); tile(T.furnace_top, furnaceBase);
  tile(T.furnace_front, (x, y, r) => { if (x > 3 && x < 12 && y > 8 && y < 13) return y > 10 ? hex(x % 2 ? '#ff7a1a' : '#ffbf30') : hex('#1a1a1a'); if (x > 3 && x < 12 && y > 2 && y < 6) return hex('#2a2a2a'); return furnaceBase(x, y, r); });
  tile(T.furnace_lit, (x, y, r) => furnaceBase(x, y, r));
  tile(T.glass, (x, y, r) => { if (x === 0 || y === 0 || x === 15 || y === 15) return hex('#d8f4ff'); if ((x === y + 3 || x === y + 4) && x > 4 && x < 11) return [255, 255, 255, 220]; return null; });
  tile(T.beacon, (x, y, r) => { if (x === 0 || y === 0 || x === 15 || y === 15) return hex('#c8fbff'); const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); if (d < 3.5) return d < 2 ? hex('#ffffff') : hex('#7ff9ff'); if (d < 5) return hex('#3fd8e0'); return [180, 250, 255, 120]; });
  tile(T.bed_top, (x, y, r) => y < 5 ? (x === 0 || x === 15 ? hex('#ccc') : hex('#f4f4f4')) : shade(hex('#d71f2b'), 0.9 + r() * 0.12));
  tile(T.bed_side, (x, y, r) => y < 7 ? null : y < 10 ? shade(hex('#d71f2b'), 0.9 + r() * 0.12) : (x < 2 || x > 13 ? hex('#6b4a26') : (y < 12 ? hex('#b8894c') : null)));
  tile(T.rose, (x, y, r) => { if (y > 6 && (x === 7 || x === 8)) return hex('#3f8f2a'); if (y === 10 && (x === 5 || x === 6 || x === 9 || x === 10)) return hex('#4c9a30'); const dx = x - 7.5, dy = y - 4; if (dx * dx + dy * dy < 9) return dx * dx + dy * dy < 2 ? hex('#ffd83a') : shade(hex('#e8222e'), 0.85 + r() * 0.3); return null; });
  tile(T.dandelion, (x, y, r) => { if (y > 7 && (x === 7 || x === 8)) return hex('#3f8f2a'); if (y === 11 && (x === 5 || x === 6)) return hex('#4c9a30'); const dx = x - 7.5, dy = y - 5; if (dx * dx + dy * dy < 7) return shade(hex('#ffd83a'), 0.85 + r() * 0.3); return null; });
  { const f = field(77); tile(T.tallgrass, (x, y, r) => { const h = 4 + (f(x, 0) * 11 | 0); return (y > 15 - h && f(x, 3) > 0.35) ? shade(hex('#5fae3a'), 0.75 + (y / 16) * 0.2 + r() * 0.15) : null; }); }
  tile(T.wool, (x, y, r) => shade(hex('#ececec'), 0.88 + r() * 0.12 - ((x + y) % 4 === 0 ? 0.05 : 0)));
  tile(T.snow_top, (x, y, r) => shade(hex('#f6fbff'), 0.92 + r() * 0.08));
  { const f = field(92); tile(T.snow_side, (x, y, r) => { const edge = 3 + (f(x, 0) * 3 | 0); return y < edge ? shade(hex('#f6fbff'), 0.92 + r() * 0.08) : pal(dirtP)(r); }); }
  tile(T.brick, (x, y, r) => { const row = y >> 2; if (y % 4 === 3 || (x + (row % 2) * 4) % 8 === 0) return hex('#c9c0b0'); return shade(hex('#a5452e'), 0.85 + r() * 0.25); });

  // ---- items: tiny pixel sprites drawn from ascii maps ----
  const spr = (idx, rows, colors) => tile(idx, (x, y) => { const ch = (rows[y] || '')[x]; if (!ch || ch === '.') return null; return hex(colors[ch]); });
  const PICK = ['................', '..hhhhhhhh......', '.hHHHHHHHHh.....', '.h.......HHh....', '..........sHh...', '.........s..Hh..', '........s....h..', '.......s........', '......s.........', '.....s..........', '....s...........', '...s............', '..s.............', '.s..............', '................', '................'];
  const SWORD = ['................', '.............hh.', '............hHh.', '...........hHh..', '..........hHh...', '.........hHh....', '........hHh.....', '.......hHh......', '..g...hHh.......', '...g.hHh........', '....gHh.........', '....sg..........', '...s..g.........', '..s.............', '.s..............', '................'];
  const toolCols = (h, H) => ({ h, H, s: '#7a5326', g: '#5a3e1f' });
  spr(T.wood_pick, PICK, toolCols('#6b4a26', '#c4955a')); spr(T.stone_pick, PICK, toolCols('#4e4e4e', '#9a9a9a')); spr(T.iron_pick, PICK, toolCols('#8a8a8a', '#f0f0f0'));
  spr(T.wood_sword, SWORD, toolCols('#6b4a26', '#c4955a')); spr(T.stone_sword, SWORD, toolCols('#4e4e4e', '#9a9a9a')); spr(T.iron_sword, SWORD, toolCols('#8a8a8a', '#f0f0f0')); spr(T.diamond_sword, SWORD, toolCols('#1aa7b0', '#8ffcf6'));
  spr(T.stick, ['................', '................', '...........ss...', '..........sS....', '.........sS.....', '........sS......', '.......sS.......', '......sS........', '.....sS.........', '....sS..........', '...sS...........', '...s............', '................', '................', '................', '................'], { s: '#5a3e1f', S: '#9b7642' });
  const GEM = ['................', '................', '.....aaaaaa.....', '....aWWbbbba....', '...aWbbbbbbba...', '..aWbbbbbbbbba..', '..abbbbbbbbbba..', '...abbbbbbbba...', '....abbbbbba....', '.....abbbba.....', '......abba......', '.......aa.......', '................', '................', '................', '................'];
  spr(T.diamond, GEM, { a: '#1a8f98', W: '#ffffff', b: '#5ff2ec' });
  spr(T.coal, ['................', '................', '.....aaaa.......', '....abbbba......', '...abbWbbbaa....', '..abbbbbbbbba...', '..abbbbbbbbbba..', '..abbbbbbbbbba..', '...abbbbbbbba...', '....aabbbbba....', '......aaaaa.....', '................', '................', '................', '................', '................'], { a: '#0d0d0d', b: '#2e2e2e', W: '#6a6a6a' });
  const INGOT = ['................', '................', '................', '................', '.....aaaaaaa....', '....aWWbbbbba...', '...aWbbbbbbba...', '..abbbbbbbbba...', '..addddddddda...', '..aaaaaaaaaa....', '................', '................', '................', '................', '................', '................'];
  spr(T.iron, INGOT, { a: '#6b6b6b', W: '#ffffff', b: '#d8d8d8', d: '#a8a8a8' });
  spr(T.gold, INGOT, { a: '#a87400', W: '#fffbd0', b: '#ffd83a', d: '#e0a800' });
  const MEAT = ['................', '................', '......aaaa......', '....aabbbbaa....', '...abbbbbbbba...', '..abbbWbbbbbba..', '..abbbbbbbbbba..', '..abbbbbbbbbba..', '...abbbbbbbba...', '....aabbbbaw....', '......aaaa.ww...', '............ww..', '................', '................', '................', '................'];
  spr(T.raw_pork, MEAT, { a: '#b0485a', b: '#f09aa6', W: '#ffd0d8', w: '#f4f0e0' }); spr(T.pork, MEAT, { a: '#6b3a1a', b: '#c4824a', W: '#e8b070', w: '#f4f0e0' });
  spr(T.raw_mutton, MEAT, { a: '#a0303a', b: '#e0606a', W: '#f8b0b8', w: '#f4f0e0' }); spr(T.mutton, MEAT, { a: '#5a2a12', b: '#a8602e', W: '#d89050', w: '#f4f0e0' });
  const LEG = ['................', '................', '.....aaaa.......', '....abbbba......', '...abbWbbba.....', '...abbbbbba.....', '...abbbbbba.....', '....abbbba......', '.....abbaw......', '.......aww......', '........ww......', '.......wwww.....', '.......w..w.....', '................', '................', '................'];
  spr(T.raw_chicken, LEG, { a: '#d8a0a0', b: '#f8d0c8', W: '#fff0ee', w: '#f4f0e0' }); spr(T.chicken, LEG, { a: '#8a4a1a', b: '#d8904a', W: '#f0c080', w: '#f4f0e0' });
  spr(T.apple, ['................', '.......s........', '.......sl.......', '....aaa.aaa.....', '...abbbabbbba...', '..abWbbbbbbbba..', '..abbbbbbbbbba..', '..abbbbbbbbbba..', '..abbbbbbbbbba..', '...abbbbbbbba...', '....abbbbbba....', '.....aa..aa.....', '................', '................', '................', '................'], { a: '#8a0a10', b: '#e0222e', W: '#ffb0b0', s: '#5a3e1f', l: '#4c9a30' });
  // crack stages
  for (let s = 0; s < 10; s++) {
    const r = mulberry32(999 + s * 13), cracks = new Uint8Array(256);
    const lines = 2 + s; for (let l = 0; l < lines; l++) { let x = 7 + (r() * 3 | 0) - 1, y = 7 + (r() * 3 | 0) - 1; const steps = 3 + s * 1.2; for (let k = 0; k < steps; k++) { x += (r() * 3 | 0) - 1; y += (r() * 3 | 0) - 1; if (x >= 0 && y >= 0 && x < 16 && y < 16) cracks[y * 16 + x] = 1; } }
    tile(T.crack0 + s, (x, y) => cracks[y * 16 + x] ? [10, 10, 10, 200] : null);
  }
  g.putImageData(img, 0, 0);
  return { canvas: cv, avg, S, N };
}

// tile for each face of a block: dir 0=+x 1=-x 2=+y 3=-y 4=+z 5=-z ; front of tables/furnaces faces +z
export function faceTile(id, dir) {
  const t = D[id].tiles; if (!t) return 0;
  if (dir === 2) return t[0]; if (dir === 3) return t[1];
  if (t[3] !== undefined && dir === 4) return t[3];
  return t[2];
}
export function iconTile(id) { return isBlock(id) ? faceTile(id, 4) : IT[id].tile; }

// draw an inventory icon (isometric cube for blocks, sprite for items) into a 2D canvas
const iconCache = new Map();
export function iconURL(atlas, id) {
  if (iconCache.has(id)) return iconCache.get(id);
  const c = document.createElement('canvas'); c.width = c.height = 48; const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  const src = atlas.canvas, S = 16, tileXY = t => [(t % 16) * S, ((t / 16) | 0) * S];
  const d = isBlock(id) ? D[id] : null;
  if (d && d.shape === 'cube' || d && d.shape === 'bed') {
    const top = faceTile(id, 2), side = faceTile(id, 4), side2 = faceTile(id, 0);
    const [tx, ty] = tileXY(top), [sx, sy] = tileXY(side), [s2x, s2y] = tileXY(side2);
    g.save(); g.setTransform(1.3, 0.65, -1.3, 0.65, 24, 2); g.drawImage(src, tx, ty, S, S, 0, 0, S, S); g.restore();
    g.save(); g.setTransform(1.3, 0.65, 0, 1.45, 3.2, 12.4); g.drawImage(src, sx, sy, S, S, 0, 0, S, S); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, 0, S, S); g.restore();
    g.save(); g.setTransform(1.3, -0.65, 0, 1.45, 24, 22.8); g.drawImage(src, s2x, s2y, S, S, 0, 0, S, S); g.fillStyle = 'rgba(0,0,0,.36)'; g.fillRect(0, 0, S, S); g.restore();
  } else {
    const [x, y] = tileXY(iconTile(id)); g.drawImage(src, x, y, S, S, 4, 4, 40, 40);
  }
  const url = c.toDataURL(); iconCache.set(id, url); return url;
}
