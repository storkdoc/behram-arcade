/* ==========================================================================
   JAXON'S BLOCKWORLD — entities.js
   Blocky box models painted pixel by pixel (Jaxon, Grumblers, Boomshrooms,
   pigs, sheep, chickens), shared AABB voxel physics, mob + animal AI,
   item drops and break particles.
   ========================================================================== */
import * as THREE from '../vendor/three/three.module.min.js';
import { B, BLOCKS, isBlock, faceTile, iconTile, I } from './blocks.js';

const hex = h => h;
/* ------------------------------ skin atlas ------------------------------- */
// parts: { name, s:[w,h,d] (px), at:[x,y,z] pivot (px, from feet), off:[x,y,z] box centre from pivot, paint:{front,back,left,right,top,bottom, all}(x,y,W,H) => '#rrggbb' }
function buildModel(parts, scale) {
  const W = 128; let cx = 0, cy = 0, rowH = 0; const rects = [];
  const cv = document.createElement('canvas'); cv.width = W; cv.height = 128; const g = cv.getContext('2d');
  const alloc = (w, h) => { if (cx + w > W) { cx = 0; cy += rowH; rowH = 0; } const r = [cx, cy, w, h]; cx += w; rowH = Math.max(rowH, h); return r; };
  const faceDims = s => [[s[2], s[1]], [s[2], s[1]], [s[0], s[2]], [s[0], s[2]], [s[0], s[1]], [s[0], s[1]]];
  const faceNames = ['right', 'left', 'top', 'bottom', 'front', 'back'];
  const root = new THREE.Group(); const map = {};
  const geos = [];
  for (const p of parts) {
    const dims = faceDims(p.s); const fr = [];
    for (let f = 0; f < 6; f++) {
      const [w, h] = dims[f]; const r = alloc(w, h); fr.push(r);
      const fn = p.paint[faceNames[f]] || p.paint.all;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = fn(x, y, w, h, faceNames[f]); if (!c) continue; g.fillStyle = c; g.fillRect(r[0] + x, r[1] + y, 1, 1); }
    }
    geos.push({ p, fr });
  }
  const tex = new THREE.CanvasTexture(cv); tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: false, alphaTest: 0.5 });
  for (const { p, fr } of geos) {
    const geo = new THREE.BoxGeometry(p.s[0] * scale, p.s[1] * scale, p.s[2] * scale);
    const uv = geo.attributes.uv;
    for (let f = 0; f < 6; f++) { const [rx, ry, rw, rh] = fr[f]; for (let k = 0; k < 4; k++) { const i = f * 4 + k; const u = uv.getX(i), v = uv.getY(i); uv.setXY(i, (rx + u * rw) / W, 1 - (ry + (1 - v) * rh) / 128); } }
    const mesh = new THREE.Mesh(geo, mat); mesh.position.set(p.off[0] * scale, p.off[1] * scale, p.off[2] * scale);
    const piv = new THREE.Group(); piv.position.set(p.at[0] * scale, p.at[1] * scale, p.at[2] * scale); piv.add(mesh);
    (p.parent ? map[p.parent] : root).add(piv); map[p.name] = piv;
  }
  return { root, parts: map, mat, tex };
}
function cloneModel(proto) {
  const root = proto.root.clone(true); const mat = proto.mat.clone(); const parts = {};
  root.traverse(o => { if (o.isMesh) o.material = mat; });
  // re-map named pivots by walking in the same order
  const names = Object.keys(proto.parts); const origs = names.map(n => proto.parts[n]);
  const list = []; proto.root.traverse(o => list.push(o)); const list2 = []; root.traverse(o => list2.push(o));
  names.forEach((n, k) => { parts[n] = list2[list.indexOf(origs[k])]; });
  return { root, parts, mat };
}

/* --------------------------------- painters --------------------------------- */
const JAX = { skin: '#dc9e74', skinD: '#c4875f', hair: '#2e1c10', hairL: '#4a2e1a', eye: '#ffffff', iris: '#5a3419', brow: '#2e1c10', mouth: '#7a2a20', teeth: '#ffffff', red: '#d71f2b', white: '#f4f4f4', char: '#2a2a2e', shorts: '#1d1d22', sock: '#ffffff', cleat: '#e3202a' };
const stripe = y => [PAL.white, PAL.red, PAL.white, PAL.char][((y / 1) | 0) % 4];
const shirtRow = (y) => stripe(y);
let PAL = JAX;
const RILEY = { ...JAX, hair: '#5a3419', hairL: '#7a4a25', red: '#d6339a', white: '#ffd6f2', char: '#7a1f6a', shorts: '#c2185b', cleat: '#ff5fc8' };
function jaxonParts() {
  const JAX = PAL;
  const head = { name: 'head', s: [8, 8, 8], at: [0, 24, 0], off: [0, 4, 0], paint: {
    front: (x, y) => { if (y === 0) return JAX.hair; if (y === 1) return (x === 3 || x === 6) ? JAX.skin : JAX.hair; if (y === 2) return (x < 1 || x > 6) ? JAX.hair : JAX.skin;
      if (y === 3) return (x === 1 || x === 2 || x === 5 || x === 6) ? JAX.brow : JAX.skin;
      if (y === 4) return x === 1 ? JAX.eye : x === 2 ? JAX.iris : x === 5 ? JAX.iris : x === 6 ? JAX.eye : JAX.skin;
      if (y === 5) return (x === 3 || x === 4) ? JAX.skinD : JAX.skin;
      if (y === 6) return (x === 2 || x === 5) ? JAX.mouth : (x === 3 || x === 4) ? JAX.teeth : JAX.skin;
      if (y === 7) return (x === 3 || x === 4) ? JAX.mouth : JAX.skin; return JAX.skin; },
    back: (x, y) => y < 6 ? ((x + y) % 3 ? JAX.hair : JAX.hairL) : JAX.skin,
    left: (x, y) => y < 3 || (y < 5 && x > 4) ? ((x * y) % 4 ? JAX.hair : JAX.hairL) : (y === 4 && x === 3 ? JAX.skinD : JAX.skin),
    right: (x, y) => y < 3 || (y < 5 && x < 3) ? ((x * y) % 4 ? JAX.hair : JAX.hairL) : (y === 4 && x === 4 ? JAX.skinD : JAX.skin),
    top: (x, y) => (x + y * 3) % 5 ? JAX.hair : JAX.hairL, bottom: () => JAX.skin } };
  const body = { name: 'body', s: [8, 12, 4], at: [0, 12, 0], off: [0, 6, 0], paint: {
    front: (x, y) => { if (y === 0) return (x >= 2 && x <= 5) ? JAX.char : JAX.white; if (y === 1 && (x === 3 || x === 4)) return JAX.char; return shirtRow(y); },
    back: (x, y) => y === 0 ? JAX.char : shirtRow(y), left: (x, y) => shirtRow(y), right: (x, y) => shirtRow(y), top: () => JAX.white, bottom: () => JAX.shorts } };
  const arm = (name, side) => ({ name, s: [4, 12, 4], at: [side * 6, 22, 0], off: [0, -4, 0], paint: {
    all: (x, y, w, h, f) => { if (f === 'top') return JAX.white; if (f === 'bottom') return JAX.skinD; if (y < 4) return y === 3 ? JAX.red : shirtRow(y); return y === 11 ? JAX.skinD : JAX.skin; } } });
  const leg = (name, side) => ({ name, s: [4, 12, 4], at: [side * 2, 12, 0], off: [0, -6, 0], paint: {
    all: (x, y, w, h, f) => { if (f === 'top') return JAX.shorts; if (f === 'bottom') return '#151515';
      if (y < 5) { const outer = (f === (side < 0 ? 'left' : 'right')) && (x === 1 || x === 2); return outer ? JAX.red : JAX.shorts; }
      if (y < 8) return JAX.skin; if (y < 10) return JAX.sock; if (y === 10 && f === 'front' && x > 0 && x < 3) return JAX.white; return JAX.cleat; } } });
  return [body, Object.assign(head, { }), arm('armR', -1), arm('armL', 1), leg('legR', -1), leg('legL', 1)];
}
function grumblerParts() {
  const sk = '#6f9e5c', skD = '#557d45', shirt = '#5b3c8f', shirtD = '#462d70', pants = '#4a3a2a', eye = '#ffe23a';
  return [
    { name: 'body', s: [8, 12, 4], at: [0, 12, 0], off: [0, 6, 0], paint: { all: (x, y) => (y > 9 && (x * 3 + y) % 4 === 0) ? sk : ((x + y) % 5 ? shirt : shirtD) } },
    { name: 'head', s: [8, 8, 8], at: [0, 24, 0], off: [0, 4, 0], paint: {
      front: (x, y) => { if (y === 3 && (x === 1 || x === 2 || x === 5 || x === 6)) return eye; if (y === 2 && (x === 1 || x === 6)) return '#2b3b22'; if (y === 6 && x > 1 && x < 6) return '#2b3b22'; if (y === 5 && (x === 3 || x === 4)) return skD; return (x * 7 + y * 3) % 6 ? sk : skD; },
      all: (x, y) => (x * 7 + y * 3) % 6 ? sk : (y < 2 ? '#3f6b30' : skD) } },
    { name: 'armR', s: [4, 12, 4], at: [-6, 22, 0], off: [0, -4, 0], paint: { all: (x, y) => y < 4 ? shirt : ((x + y) % 4 ? sk : skD) } },
    { name: 'armL', s: [4, 12, 4], at: [6, 22, 0], off: [0, -4, 0], paint: { all: (x, y) => y < 4 ? shirt : ((x + y) % 4 ? sk : skD) } },
    { name: 'legR', s: [4, 12, 4], at: [-2, 12, 0], off: [0, -6, 0], paint: { all: (x, y) => y < 9 ? ((x + y) % 6 ? pants : '#3a2a1a') : sk } },
    { name: 'legL', s: [4, 12, 4], at: [2, 12, 0], off: [0, -6, 0], paint: { all: (x, y) => y < 9 ? ((x + y) % 6 ? pants : '#3a2a1a') : sk } },
  ];
}
function boomParts() {
  const cap = '#d8283a', capD = '#a81c2c', dot = '#fff4f0', stem = '#efe2c4', stemD = '#d4c29c', face = '#2a1a12';
  return [
    { name: 'body', s: [6, 10, 6], at: [0, 4, 0], off: [0, 5, 0], paint: {
      front: (x, y) => { if (y === 2 && (x === 1 || x === 4)) return face; if (y === 3 && (x === 1 || x === 4)) return face; if (y === 6 && x > 0 && x < 5) return face; if (y === 5 && (x === 1 || x === 4)) return face; return (x + y) % 4 ? stem : stemD; },
      all: (x, y) => (x + y) % 4 ? stem : stemD } },
    { name: 'cap', parent: 'body', s: [12, 5, 12], at: [0, 10, 0], off: [0, 2, 0], paint: {
      all: (x, y, w, h, f) => { if (f === 'bottom') return (x + y) % 3 ? '#e8d6b0' : '#cdb98e'; const d = ((x * 5 + y * 11 + (f === 'top' ? 3 : 0)) % 13); return d === 0 || d === 1 ? dot : ((x + y) % 5 ? cap : capD); } } },
    { name: 'legFR', s: [3, 4, 3], at: [-2, 4, 2], off: [0, -2, 0], paint: { all: () => stemD } },
    { name: 'legFL', s: [3, 4, 3], at: [2, 4, 2], off: [0, -2, 0], paint: { all: () => stemD } },
    { name: 'legBR', s: [3, 4, 3], at: [-2, 4, -2], off: [0, -2, 0], paint: { all: () => stemD } },
    { name: 'legBL', s: [3, 4, 3], at: [2, 4, -2], off: [0, -2, 0], paint: { all: () => stemD } },
  ];
}
function pigParts() {
  const p = '#f4a6b4', pD = '#e48a9c', sn = '#e87890';
  return [
    { name: 'body', s: [10, 8, 16], at: [0, 6, 0], off: [0, 4, 0], paint: { all: (x, y) => (x * 3 + y * 5) % 9 ? p : pD } },
    { name: 'head', s: [8, 8, 8], at: [0, 10, 8], off: [0, 0, 3], paint: {
      front: (x, y) => { if (y === 2 && (x === 1 || x === 6)) return '#ffffff'; if (y === 2 && (x === 2 || x === 5)) return '#1a1a1a'; if (y >= 4 && y <= 6 && x >= 2 && x <= 5) return (y === 5 && (x === 3 || x === 4)) ? '#8a3a4a' : sn; return p; },
      all: (x, y) => (x + y) % 7 ? p : pD } },
    ...[[-3, 5], [3, 5], [-3, -5], [3, -5]].map(([x, z], i) => ({ name: 'leg' + i, s: [4, 6, 4], at: [x, 6, z], off: [0, -3, 0], paint: { all: (xx, y) => y > 4 ? '#c46a7a' : p } })),
  ];
}
function sheepParts() {
  const w = '#f2f0ea', wD = '#dcd8cc', f = '#c9b8a6', fD = '#8a7a6a';
  return [
    { name: 'body', s: [12, 10, 16], at: [0, 8, 0], off: [0, 4, 0], paint: { all: (x, y) => (x * 5 + y * 3) % 7 ? w : wD } },
    { name: 'head', s: [6, 6, 7], at: [0, 14, 8], off: [0, 0, 3], paint: {
      front: (x, y) => { if (y === 1 && (x === 1 || x === 4)) return '#1a1a1a'; if (y === 1 && (x === 0 || x === 5)) return '#fff'; if (y >= 3 && x >= 2 && x <= 3) return fD; return f; },
      top: (x, y) => w, all: (x, y) => y < 2 ? w : f } },
    ...[[-3, 5], [3, 5], [-3, -5], [3, -5]].map(([x, z], i) => ({ name: 'leg' + i, s: [4, 8, 4], at: [x, 8, z], off: [0, -4, 0], paint: { all: (xx, y) => y < 3 ? w : f } })),
  ];
}
function chickenParts() {
  const w = '#fbfbf6', wD = '#e2e2da', y1 = '#f5b829', red = '#e0202a';
  return [
    { name: 'body', s: [6, 6, 8], at: [0, 5, 0], off: [0, 3, 0], paint: { all: (x, y) => (x + y) % 5 ? w : wD } },
    { name: 'head', s: [4, 6, 3], at: [0, 9, 3], off: [0, 3, 1], paint: {
      front: (x, y) => { if (y === 1 && (x === 0 || x === 3)) return '#1a1a1a'; if (y === 2 || y === 3) return (x === 1 || x === 2) ? y1 : w; if (y >= 4 && (x === 1 || x === 2)) return red; return w; }, all: () => w } },
    { name: 'wingR', s: [1, 4, 6], at: [-3.5, 9, 0], off: [0, -2, 0], paint: { all: () => wD } },
    { name: 'wingL', s: [1, 4, 6], at: [3.5, 9, 0], off: [0, -2, 0], paint: { all: () => wD } },
    { name: 'leg0', s: [1, 5, 1], at: [-1.5, 5, 0], off: [0, -2.5, 0], paint: { all: () => y1 } },
    { name: 'leg1', s: [1, 5, 1], at: [1.5, 5, 0], off: [0, -2.5, 0], paint: { all: () => y1 } },
  ];
}

export const TYPES = {
  jaxon: { scale: 1.8 / 32, w: 0.3, h: 1.8, hp: 20, parts: jaxonParts },
  riley: { scale: 1.8 / 32, w: 0.3, h: 1.8, hp: 20, parts: () => { PAL = RILEY; try { return jaxonParts(); } finally { PAL = JAX; } } },
  grumbler: { scale: 1.9 / 32, w: 0.3, h: 1.9, hp: 14, speed: 2.7, hostile: true, parts: grumblerParts, score: 150, name: 'Grumbler' },
  boom: { scale: 1 / 16, w: 0.35, h: 1.25, hp: 8, speed: 2.5, hostile: true, parts: boomParts, score: 200, name: 'Boomshroom' },
  pig: { scale: 1 / 16, w: 0.45, h: 0.9, hp: 8, speed: 1.3, parts: pigParts, drops: [[I.RAW_PORK, 1, 2]], name: 'Pig' },
  sheep: { scale: 1 / 16, w: 0.45, h: 1.2, hp: 8, speed: 1.2, parts: sheepParts, drops: [[B.WOOL, 1, 2], [I.RAW_MUTTON, 1, 1]], name: 'Sheep' },
  chicken: { scale: 1 / 16, w: 0.25, h: 0.7, hp: 4, speed: 1.4, parts: chickenParts, drops: [[I.RAW_CHICKEN, 1, 1]], name: 'Chicken' },
};
const protos = {};
export function makeModel(type) {
  if (!protos[type]) protos[type] = buildModel(TYPES[type].parts(), TYPES[type].scale);
  return cloneModel(protos[type]);
}

/* --------------------------------- physics --------------------------------- */
export function moveBody(world, e, dt) {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(e.vel.x), Math.abs(e.vel.y), Math.abs(e.vel.z)) * dt / 0.35));
  const h = dt / steps; e.onGround = false; e.hitWall = false;
  for (let s = 0; s < steps; s++) { axis(world, e, 0, e.vel.x * h); axis(world, e, 2, e.vel.z * h); axis(world, e, 1, e.vel.y * h); }
}
function overlaps(world, p, w, hgt) {
  const x0 = Math.floor(p.x - w), x1 = Math.floor(p.x + w - 1e-6), y0 = Math.floor(p.y), y1 = Math.floor(p.y + hgt - 1e-6), z0 = Math.floor(p.z - w), z1 = Math.floor(p.z + w - 1e-6);
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (world.solidAt(x, y, z)) {
    if (world.get(x, y, z) === B.BED && p.y >= y + 0.5) continue; return true; }
  return false;
}
function axis(world, e, a, d) {
  if (!d) return; const p = e.pos, w = e.w, hgt = e.h;
  if (a === 0) p.x += d; else if (a === 1) p.y += d; else p.z += d;
  if (!overlaps(world, p, w, hgt)) return;
  if (a === 1) {
    if (d < 0) { p.y = Math.floor(p.y) + 1; if (world.get(Math.floor(p.x), Math.floor(p.y - 1), Math.floor(p.z)) === B.BED) p.y = Math.floor(p.y - 1) + 9 / 16; e.onGround = true; if (overlaps(world, p, w, hgt)) p.y -= d; }
    else { p.y = Math.floor(p.y + hgt) - hgt - 1e-4; if (overlaps(world, p, w, hgt)) p.y -= d; }
    e.vel.y = 0;
  } else {
    // try stepping up a half block (beds) – otherwise stop
    if (a === 0) p.x -= d; else p.z -= d;
    e.hitWall = true; if (a === 0) e.vel.x = 0; else e.vel.z = 0;
  }
}
export function inWater(world, e) { return world.get(Math.floor(e.pos.x), Math.floor(e.pos.y + 0.4), Math.floor(e.pos.z)) === B.WATER; }
export function headInWater(world, e) { return world.get(Math.floor(e.pos.x), Math.floor(e.pos.y + e.h - 0.15), Math.floor(e.pos.z)) === B.WATER; }

/* ------------------------------- entity class ------------------------------- */
let nextId = 1;
export class Mob {
  constructor(type, x, y, z) {
    const T = TYPES[type]; this.id = nextId++; this.type = type; this.T = T; this.hp = T.hp; this.w = T.w; this.h = T.h;
    this.pos = new THREE.Vector3(x, y, z); this.vel = new THREE.Vector3(); this.yaw = Math.random() * Math.PI * 2; this.walk = 0; this.onGround = false;
    this.m = makeModel(type); this.m.root.position.copy(this.pos); this.hurt = 0; this.atkCd = 0; this.fuse = 0; this.think = 0; this.dir = 0; this.moving = false; this.flee = 0; this.burn = 0; this.dead = false; this.deathT = 0; this.age = 0;
  }
}

/* --------------------------------- drops ---------------------------------- */
export class Drops {
  constructor(scene, atlasTex) {
    this.scene = scene; this.list = []; this.atlasTex = atlasTex;
    this.mat = new THREE.MeshBasicMaterial({ map: atlasTex, alphaTest: 0.5, side: THREE.DoubleSide });
    this.geoCache = new Map();
  }
  geo(id) {
    if (this.geoCache.has(id)) return this.geoCache.get(id);
    let g; const tuv = (t, u, v) => [((t % 16) + u) / 16, 1 - (((t / 16) | 0) + 1 - v) / 16];
    if (isBlock(id) && (BLOCKS[id].shape === 'cube' || BLOCKS[id].shape === 'bed')) {
      g = new THREE.BoxGeometry(0.26, 0.26, 0.26); const uv = g.attributes.uv;
      for (let f = 0; f < 6; f++) { const t = faceTile(id, f); for (let k = 0; k < 4; k++) { const i = f * 4 + k; const [u, v] = tuv(t, uv.getX(i), uv.getY(i)); uv.setXY(i, u, v); } }
    } else {
      g = new THREE.PlaneGeometry(0.4, 0.4); const uv = g.attributes.uv; const t = iconTile(id);
      for (let i = 0; i < 4; i++) { const [u, v] = tuv(t, uv.getX(i), uv.getY(i)); uv.setXY(i, u, v); }
    }
    this.geoCache.set(id, g); return g;
  }
  spawn(id, n, x, y, z) {
    const mesh = new THREE.Mesh(this.geo(id), this.mat.clone()); mesh.position.set(x, y, z); this.scene.add(mesh);
    const d = { id, n, mesh, pos: mesh.position, vel: new THREE.Vector3((Math.random() - 0.5) * 3, 4, (Math.random() - 0.5) * 3), w: 0.12, h: 0.25, age: 0, onGround: false };
    this.list.push(d); if (this.onSpawn) this.onSpawn(d);
  }
  clear() { for (const d of this.list) { this.scene.remove(d.mesh); d.mesh.material.dispose(); } this.list = []; }
}

/* -------------------------------- particles -------------------------------- */
export class Particles {
  constructor(scene, max = 400) {
    this.max = max; this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.count = 0; scene.add(this.mesh);
    this.p = []; this.m = new THREE.Matrix4(); this.c = new THREE.Color(); this.q = new THREE.Quaternion(); this.s = new THREE.Vector3(); this.v = new THREE.Vector3(); this.e = new THREE.Euler();
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
  }
  burst(x, y, z, rgb, n = 12, spd = 3, size = 0.09, life = 0.8, grav = 14, glow = false) {
    for (let i = 0; i < n; i++) {
      if (this.p.length >= this.max) this.p.shift();
      this.p.push({ x: x + (Math.random() - 0.5) * 0.6, y: y + (Math.random() - 0.5) * 0.6, z: z + (Math.random() - 0.5) * 0.6, vx: (Math.random() - 0.5) * spd, vy: Math.random() * spd * 0.9 + (grav > 0 ? 1.5 : 0), vz: (Math.random() - 0.5) * spd, life, t: 0, size: size * (0.6 + Math.random() * 0.8), r: rgb[0] * (0.8 + Math.random() * 0.3), g: rgb[1] * (0.8 + Math.random() * 0.3), b: rgb[2] * (0.8 + Math.random() * 0.3), grav, glow, rot: Math.random() * 6 });
    }
  }
  update(dt, world, lightAt) {
    let k = 0;
    for (let i = this.p.length - 1; i >= 0; i--) {
      const p = this.p[i]; p.t += dt; if (p.t > p.life) { this.p.splice(i, 1); continue; }
      p.vy -= p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.grav > 0 && world.solidAt(p.x, p.y, p.z)) { p.y = Math.floor(p.y) + 1.001; p.vy = 0; p.vx *= 0.6; p.vz *= 0.6; }
    }
    for (const p of this.p) {
      if (k >= this.max) break; const sz = p.size * (1 - Math.max(0, p.t / p.life - 0.7) / 0.3);
      this.e.set(p.rot, p.rot * 1.3, 0); this.q.setFromEuler(this.e); this.s.set(sz, sz, sz); this.v.set(p.x, p.y, p.z);
      this.m.compose(this.v, this.q, this.s);
      this.mesh.setMatrixAt(k, this.m); const L = p.glow ? 1 : lightAt(p.x, p.y, p.z); this.c.setRGB(p.r * L, p.g * L, p.b * L); this.mesh.setColorAt(k, this.c); k++;
    }
    this.mesh.count = k; this.mesh.instanceMatrix.needsUpdate = true; if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
