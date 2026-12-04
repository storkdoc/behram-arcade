/* ==========================================================================
   JAXON'S BLOCKWORLD — world.js
   192x192x64 island world: seeded generation (hills, mountains, beaches,
   forests, caves, ore veins), sky + torch flood-fill lighting, chunked
   greedy-culled meshing with smooth light + ambient occlusion, DDA raycast.
   ========================================================================== */
import * as THREE from '../vendor/three/three.module.min.js';
import { Simplex, mulberry32, hash3 } from './noise.js';
import { B, BLOCKS, OPAQUE, SOLID, LIGHTEMIT, LIGHTBLOCK, faceTile, NB } from './blocks.js';

export const SX = 192, SZ = 192, SY = 64, CS = 16, NCX = SX / CS, NCZ = SZ / CS, SEA = 24;
const N = SX * SY * SZ;
export const idx = (x, y, z) => (y * SZ + z) * SX + x;

export class World {
  constructor(seed) {
    this.seed = seed >>> 0; this.vox = new Uint8Array(N); this.sky = new Uint8Array(N); this.blk = new Uint8Array(N);
    this.edits = new Map(); this.dirty = new Set(); this.meshes = []; this.stats = { diamonds: 0 };
    this.heights = new Int16Array(SX * SZ);
  }
  inb(x, y, z) { return x >= 0 && z >= 0 && y >= 0 && x < SX && z < SZ && y < SY; }
  get(x, y, z) { if (y < 0) return B.BEDROCK; if (x < 0 || z < 0 || x >= SX || z >= SZ || y >= SY) return 0; return this.vox[idx(x, y, z)]; }
  solidAt(x, y, z) { x = Math.floor(x); y = Math.floor(y); z = Math.floor(z); if (x < 0 || z < 0 || x >= SX || z >= SZ) return y < SEA - 8; if (y < 0) return true; if (y >= SY) return false; return SOLID[this.vox[idx(x, y, z)]] === 1; }
  skyAt(x, y, z) { x = Math.floor(x); y = Math.floor(y); z = Math.floor(z); if (!this.inb(x, y, z)) return 15; return this.sky[idx(x, y, z)]; }
  blkAt(x, y, z) { x = Math.floor(x); y = Math.floor(y); z = Math.floor(z); if (!this.inb(x, y, z)) return 0; return this.blk[idx(x, y, z)]; }
  topY(x, z) { x = Math.floor(x); z = Math.floor(z); for (let y = SY - 1; y >= 0; y--) { const v = this.get(x, y, z); if (SOLID[v] || v === B.WATER) return y; } return 0; }

  /* --------------------------------- generation -------------------------------- */
  generate() {
    const s = this.seed, n1 = new Simplex(s), n2 = new Simplex(s + 1), n3 = new Simplex(s + 2), n4 = new Simplex(s + 3);
    const r = mulberry32(s ^ 0x9e3779b9), V = this.vox, H = this.heights, cx0 = SX / 2, cz0 = SZ / 2;
    const surf = new Uint8Array(SX * SZ);
    for (let z = 0; z < SZ; z++) for (let x = 0; x < SX; x++) {
      const dx = (x - cx0) / (SX / 2), dz = (z - cz0) / (SZ / 2);
      const wob = n4.n2(x / 40, z / 40) * 0.12;
      const dist = Math.sqrt(dx * dx + dz * dz) * 0.7 + Math.max(Math.abs(dx), Math.abs(dz)) * 0.3 + wob;
      const fall = Math.min(1, Math.max(0, (dist - 0.68) / 0.26));
      const base = n1.fbm2(x / 85, z / 85, 4);
      const ridge = Math.max(0, n2.fbm2(x / 90 + 40, z / 90 - 30, 3) - 0.1);
      let h = 29 + base * 9 + ridge * ridge * 55 + n3.n2(x / 24, z / 24) * 0.8;
      h = h * (1 - fall * fall * (3 - 2 * fall)) + 15 * (fall * fall * (3 - 2 * fall));
      h = Math.max(3, Math.min(SY - 6, Math.round(h))); H[z * SX + x] = h;
      const beach = h <= SEA + 1 + (n3.n2(x / 9, z / 9) > 0.3 ? 1 : 0);
      surf[z * SX + x] = h > 47 + (n3.n2(x / 7, z / 7) * 2 | 0) ? B.SNOW : beach ? (h < SEA - 2 && n4.n2(x / 6, z / 6) > 0.35 ? B.GRAVEL : B.SAND) : B.GRASS;
      for (let y = 0; y <= h; y++) {
        let b;
        if (y === 0) b = B.BEDROCK; else if (y <= 2 && hash3(x, y, z, s) < (y === 1 ? 0.55 : 0.22)) b = B.BEDROCK;
        else if (y === h) b = surf[z * SX + x];
        else if (y > h - 4) b = (surf[z * SX + x] === B.SAND || surf[z * SX + x] === B.GRAVEL) ? B.SAND : B.DIRT;
        else b = B.STONE;
        V[idx(x, y, z)] = b;
      }
      for (let y = h + 1; y <= SEA; y++) V[idx(x, y, z)] = B.WATER;
    }
    // caves: spaghetti tunnels + deep caverns + a few surface entrances
    const c1 = new Simplex(s + 11), c2 = new Simplex(s + 12), c3 = new Simplex(s + 13);
    for (let z = 1; z < SZ - 1; z++) for (let x = 1; x < SX - 1; x++) {
      const h = H[z * SX + x]; const wet = h <= SEA + 2;
      const entr = c3.n2(x / 30, z / 30) > 0.55;
      const top = wet ? h - 6 : (entr ? h : h - 5);
      for (let y = 3; y < top; y++) {
        const a = c1.n3(x / 26, y / 15, z / 26), b2 = c2.n3(x / 26, y / 15, z / 26);
        let carve = a * a + b2 * b2 < (y < 20 ? 0.016 : 0.011);
        if (!carve && y < 26) { const cav = c3.n3(x / 36, y / 16, z / 36); carve = cav > 0.6 - (26 - y) * 0.006; }
        if (carve) { const i = idx(x, y, z); if (V[i] !== B.BEDROCK && V[i] !== B.WATER) V[i] = 0; }
      }
    }
    // ore + pocket veins
    const vein = (id, count, size, ymin, ymax, repl = B.STONE) => {
      let placed = 0;
      for (let v = 0; v < count; v++) {
        let x = 2 + r() * (SX - 4), y = ymin + r() * (ymax - ymin), z = 2 + r() * (SZ - 4);
        const n = size[0] + (r() * (size[1] - size[0] + 1) | 0);
        for (let k = 0; k < n; k++) {
          const xi = x | 0, yi = y | 0, zi = z | 0;
          if (this.inb(xi, yi, zi) && V[idx(xi, yi, zi)] === repl) { V[idx(xi, yi, zi)] = id; placed++; }
          x += r() * 2 - 1; y += r() * 1.4 - 0.7; z += r() * 2 - 1;
        }
      }
      return placed;
    };
    vein(B.GRAVEL, 90, [8, 16], 4, 50); vein(B.DIRT, 70, [8, 14], 10, 50);
    vein(B.COAL_ORE, 300, [5, 10], 6, 54); vein(B.IRON_ORE, 190, [4, 8], 3, 42); vein(B.GOLD_ORE, 70, [3, 6], 2, 24);
    this.stats.diamonds = vein(B.DIAMOND_ORE, 48, [2, 4], 2, 15);
    // make sure caves show off ore: line some cave walls with coal / iron near the top layers
    // trees, flowers, grass
    const forest = new Simplex(s + 21);
    for (let z = 3; z < SZ - 3; z++) for (let x = 3; x < SX - 3; x++) {
      const h = H[z * SX + x]; if (V[idx(x, h, z)] !== B.GRASS || h >= SY - 9) continue;
      const fd = forest.n2(x / 50, z / 50); const dens = fd > 0.25 ? 0.05 : fd > -0.1 ? 0.012 : 0.004;
      const rv = hash3(x, 7, z, s);
      if (rv < dens) { this.tree(x, h + 1, z, hash3(x, 9, z, s) < (fd > 0.45 ? 0.5 : 0.18) ? 'birch' : 'oak', r); continue; }
      if (V[idx(x, h + 1, z)] !== 0) continue;
      const fv = hash3(x, 3, z, s);
      if (fv < 0.10) V[idx(x, h + 1, z)] = B.TALLGRASS;
      else if (fv < 0.115) V[idx(x, h + 1, z)] = B.ROSE;
      else if (fv < 0.13) V[idx(x, h + 1, z)] = B.DANDELION;
    }
    // refresh heights (trees) for spawning, then light everything
    for (let z = 0; z < SZ; z++) for (let x = 0; x < SX; x++) this.heights[z * SX + x] = this.topY(x, z);
    this.lightAll();
  }
  tree(x, y, z, kind, r) {
    const V = this.vox; const th = 4 + (r() * 3 | 0); const log = kind === 'birch' ? B.BIRCH_LOG : B.LOG, lv = kind === 'birch' ? B.BIRCH_LEAVES : B.LEAVES;
    for (let dy = -2; dy <= 1; dy++) {
      const rad = dy >= 0 ? 1 : 2;
      for (let dx = -rad; dx <= rad; dx++) for (let dz = -rad; dz <= rad; dz++) {
        if (rad === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2 && r() < 0.6) continue;
        if (dy === 1 && Math.abs(dx) === 1 && Math.abs(dz) === 1) continue;
        const xx = x + dx, yy = y + th + dy, zz = z + dz; if (!this.inb(xx, yy, zz)) continue;
        if (V[idx(xx, yy, zz)] === 0 || V[idx(xx, yy, zz)] === B.TALLGRASS) V[idx(xx, yy, zz)] = lv;
      }
    }
    for (let i = 0; i < th; i++) if (this.inb(x, y + i, z)) V[idx(x, y + i, z)] = log;
    if (this.inb(x, y - 1, z)) V[idx(x, y - 1, z)] = B.DIRT;
  }
  findSpawn() {
    const c = SX / 2;
    for (let rad = 0; rad < 80; rad++) for (let a = 0; a < Math.max(1, rad * 6); a++) {
      const x = Math.round(c + Math.cos(a / Math.max(1, rad * 6) * Math.PI * 2) * rad), z = Math.round(c + Math.sin(a / Math.max(1, rad * 6) * Math.PI * 2) * rad);
      const y = this.topY(x, z); const v = this.get(x, y, z);
      if ((v === B.GRASS) && y > SEA + 1 && !SOLID[this.get(x, y + 1, z)] && !SOLID[this.get(x, y + 2, z)]) return { x: x + 0.5, y: y + 1, z: z + 0.5 };
    }
    return { x: c + 0.5, y: this.topY(c, c) + 1, z: c + 0.5 };
  }

  /* ---------------------------------- lighting ---------------------------------- */
  lightAll() { this.relight(0, SX - 1, 0, SZ - 1, true); }
  // recompute sky + block light inside the column box [x0..x1]x[z0..z1] (all y), seeding from its border
  relight(x0, x1, z0, z1, all = false) {
    x0 = Math.max(0, x0); z0 = Math.max(0, z0); x1 = Math.min(SX - 1, x1); z1 = Math.min(SZ - 1, z1);
    const V = this.vox, SKY = this.sky, BL = this.blk;
    const q = this._q || (this._q = new Int32Array(N)); // queue of indices
    for (let pass = 0; pass < 2; pass++) {
      const L = pass === 0 ? SKY : BL; let qh = 0, qt = 0;
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        let open = pass === 0;
        for (let y = SY - 1; y >= 0; y--) {
          const i = idx(x, y, z), v = V[i];
          if (pass === 0) {
            if (open && !OPAQUE[v] && !BLOCKS[v].leaves && v !== B.WATER) { L[i] = 15; } else { open = false; L[i] = 0; }
            if (L[i] === 0 && OPAQUE[v]) continue;
            if (L[i] === 15) { // seed only where a neighbour may be darker
              if (qt - qh < N - 1 && (x > 0 && !OPAQUE[V[i - 1]] || x < SX - 1 && !OPAQUE[V[i + 1]] || z > 0 && !OPAQUE[V[i - SX]] || z < SZ - 1 && !OPAQUE[V[i + SX]] || y > 0 && !OPAQUE[V[i - SX * SZ]] && V[i - SX * SZ] !== 0)) q[(qt++) % N] = i;
            }
          } else {
            const e = LIGHTEMIT[v]; L[i] = e; if (e) q[(qt++) % N] = i;
          }
        }
      }
      if (!all) { // seed from the ring just outside the box
        const ring = (x, z) => { if (x < 0 || z < 0 || x >= SX || z >= SZ) return; for (let y = 0; y < SY; y++) { const i = idx(x, y, z); if (L[i] > 1) q[(qt++) % N] = i; } };
        for (let x = x0 - 1; x <= x1 + 1; x++) { ring(x, z0 - 1); ring(x, z1 + 1); }
        for (let z = z0; z <= z1; z++) { ring(x0 - 1, z); ring(x1 + 1, z); }
      }
      const bx0 = x0 - 1, bx1 = x1 + 1, bz0 = z0 - 1, bz1 = z1 + 1;
      while (qh < qt) {
        const i = q[(qh++) % N]; const lv = L[i]; if (lv <= 1) continue;
        const x = i % SX, z = ((i / SX) | 0) % SZ, y = (i / (SX * SZ)) | 0;
        for (let d = 0; d < 6; d++) {
          let nx = x, ny = y, nz = z, ni;
          if (d === 0) { if (x >= SX - 1) continue; nx++; ni = i + 1; } else if (d === 1) { if (x <= 0) continue; nx--; ni = i - 1; }
          else if (d === 2) { if (z >= SZ - 1) continue; nz++; ni = i + SX; } else if (d === 3) { if (z <= 0) continue; nz--; ni = i - SX; }
          else if (d === 4) { if (y >= SY - 1) continue; ny++; ni = i + SX * SZ; } else { if (y <= 0) continue; ny--; ni = i - SX * SZ; }
          if (nx < bx0 || nx > bx1 || nz < bz0 || nz > bz1) continue;
          const nv = V[ni]; if (OPAQUE[nv]) continue;
          const nl = lv - 1 - (pass === 0 ? LIGHTBLOCK[nv] : 0);
          if (nl > L[ni]) { L[ni] = nl; if (qt - qh < N - 1) q[(qt++) % N] = ni; }
        }
      }
    }
  }

  /* ----------------------------------- editing ---------------------------------- */
  set(x, y, z, id, record = true) {
    if (!this.inb(x, y, z)) return false; const i = idx(x, y, z); if (this.vox[i] === id) return false;
    this.vox[i] = id; if (record) this.edits.set(i, id);
    if (this.onEdit) this.onEdit(i, id);
    const R = 15; this.relight(x - R, x + R, z - R, z + R);
    const ccx = Math.floor(x / CS), ccz = Math.floor(z / CS);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const nx = Math.floor((x + dx * R) / CS), nz = Math.floor((z + dz * R) / CS);
      if (nx >= 0 && nz >= 0 && nx < NCX && nz < NCZ) this.dirty.add(nx + nz * NCX);
    }
    this.dirty.add(ccx + ccz * NCX);
    const h = this.heights[z * SX + x]; if (y >= h) this.heights[z * SX + x] = this.topY(x, z);
    return true;
  }
  applyEdits(list) { for (const [i, id] of list) { this.vox[i] = id; this.edits.set(i, id); } for (let z = 0; z < SZ; z++) for (let x = 0; x < SX; x++) this.heights[z * SX + x] = this.topY(x, z); this.lightAll(); }

  /* ----------------------------------- raycast ---------------------------------- */
  raycast(ox, oy, oz, dx, dy, dz, maxD, pickWater = false) {
    let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
    const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz);
    const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity, tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity, tdz = dz !== 0 ? Math.abs(1 / dz) : Infinity;
    let tmx = dx > 0 ? (x + 1 - ox) * tdx : dx < 0 ? (ox - x) * tdx : Infinity;
    let tmy = dy > 0 ? (y + 1 - oy) * tdy : dy < 0 ? (oy - y) * tdy : Infinity;
    let tmz = dz > 0 ? (z + 1 - oz) * tdz : dz < 0 ? (oz - z) * tdz : Infinity;
    let nx = 0, ny = 0, nz = 0, t = 0;
    for (let k = 0; k < 64; k++) {
      const v = this.get(x, y, z);
      if (v && (v !== B.WATER || pickWater) && this.inb(x, y, z)) return { x, y, z, nx, ny, nz, id: v, t };
      if (tmx < tmy && tmx < tmz) { x += sx; t = tmx; tmx += tdx; nx = -sx; ny = 0; nz = 0; }
      else if (tmy < tmz) { y += sy; t = tmy; tmy += tdy; nx = 0; ny = -sy; nz = 0; }
      else { z += sz; t = tmz; tmz += tdz; nx = 0; ny = 0; nz = -sz; }
      if (t > maxD) return null;
    }
    return null;
  }

  /* ----------------------------------- meshing ---------------------------------- */
  initMeshes(scene, matOpaque, matWater) {
    this.scene = scene; this.matO = matOpaque; this.matW = matWater;
    for (let i = 0; i < NCX * NCZ; i++) this.meshes[i] = { o: null, w: null };
  }
  buildChunk(ci) {
    const cx = ci % NCX, cz = (ci / NCX) | 0; const data = meshChunk(this, cx, cz);
    const slot = this.meshes[ci];
    for (const k of ['o', 'w']) {
      const d = data[k];
      if (slot[k]) { this.scene.remove(slot[k]); slot[k].geometry.dispose(); slot[k] = null; }
      if (!d.pos.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(d.pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(d.uv, 2));
      g.setAttribute('lit', new THREE.Float32BufferAttribute(d.lit, 3));
      g.setIndex(d.ind);
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, k === 'o' ? this.matO : this.matW); m.matrixAutoUpdate = false; m.renderOrder = k === 'w' ? 2 : 0;
      this.scene.add(m); slot[k] = m;
    }
  }
  flushDirty(max = 3) { let n = 0; for (const ci of this.dirty) { this.buildChunk(ci); this.dirty.delete(ci); if (++n >= max) break; } }
}

/* face tables: dir 0=+x 1=-x 2=+y 3=-y 4=+z 5=-z */
const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
// corners as [x,y,z] offsets within the unit cube, CCW seen from outside; plus tex uv per corner
const FACES = [
  { c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], shade: 0.62 },
  { c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], shade: 0.62 },
  { c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], shade: 1.0 },
  { c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], shade: 0.48 },
  { c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], shade: 0.8 },
  { c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], shade: 0.8 },
];
const AO = [0.5, 0.68, 0.84, 1.0];
function tileUV(t, u, v) { const S = 1 / 16, e = 0.0004; return [(t % 16) * S + e + u * (S - 2 * e), 1 - (((t / 16) | 0) + 1) * S + e + v * (S - 2 * e)]; }

function meshChunk(W, cx, cz) {
  const O = { pos: [], uv: [], lit: [], ind: [] }, Wt = { pos: [], uv: [], lit: [], ind: [] };
  const V = W.vox, SKY = W.sky, BL = W.blk;
  const x0 = cx * CS, z0 = cz * CS;
  const getV = (x, y, z) => { if (y < 0) return B.BEDROCK; if (y >= SY || x < 0 || z < 0 || x >= SX || z >= SZ) return 0; return V[idx(x, y, z)]; };
  const getL = (x, y, z, out) => { if (y >= SY || x < 0 || z < 0 || x >= SX || z >= SZ) { out[0] = 15; out[1] = 0; return true; } if (y < 0) return false; const i = idx(x, y, z); if (OPAQUE[V[i]]) return false; out[0] = SKY[i]; out[1] = BL[i]; return true; };
  const tmp = [0, 0];
  function quad(M, verts, uvs, lits, flip) {
    const b = M.pos.length / 3;
    for (let k = 0; k < 4; k++) { M.pos.push(verts[k][0], verts[k][1], verts[k][2]); M.uv.push(uvs[k][0], uvs[k][1]); M.lit.push(lits[k][0], lits[k][1], lits[k][2]); }
    if (flip) M.ind.push(b + 1, b + 2, b + 3, b + 1, b + 3, b); else M.ind.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  for (let y = 0; y < SY; y++) for (let z = z0; z < z0 + CS; z++) for (let x = x0; x < x0 + CS; x++) {
    const v = V[idx(x, y, z)]; if (!v) continue; const d = BLOCKS[v];
    if (d.shape === 'cube' || d.shape === 'bed') {
      const M = O; const top = d.shape === 'bed' ? 9 / 16 : 1;
      for (let f = 0; f < 6; f++) {
        const D = DIRS[f]; const nx = x + D[0], ny = y + D[1], nz = z + D[2]; const n = getV(nx, ny, nz);
        if (d.shape === 'cube') { if (OPAQUE[n]) continue; if (n === v && !OPAQUE[v]) continue; if (d.leaves && BLOCKS[n] && BLOCKS[n].leaves) continue; }
        else if (OPAQUE[n] && f !== 2) continue;
        const F = FACES[f], t = faceTile(v, f); const verts = [], uvs = [], lits = []; const aos = [];
        for (let k = 0; k < 4; k++) {
          const c = F.c[k]; const vy = c[1] ? top : 0;
          verts.push([x + c[0], y + vy, z + c[2]]);
          const uu = F.uv[k]; uvs.push(tileUV(t, uu[0], f < 2 || f > 3 ? (uu[1] ? top : 0) : uu[1]));
          // smooth light + AO: sample 4 cells in front plane around the corner
          const ax = f < 2 ? -1 : 0; // not used
          let s1x = 0, s1y = 0, s1z = 0, s2x = 0, s2y = 0, s2z = 0;
          if (f < 2) { s1y = c[1] ? 1 : -1; s2z = c[2] ? 1 : -1; } else if (f < 4) { s1x = c[0] ? 1 : -1; s2z = c[2] ? 1 : -1; } else { s1x = c[0] ? 1 : -1; s2y = c[1] ? 1 : -1; }
          if (d.shape === 'bed' && f !== 2) { s1y = 0; s2y = 0; }
          let sk = 0, bl = 0, cnt = 0, occ = 0;
          if (getL(nx, ny, nz, tmp)) { sk += tmp[0]; bl += tmp[1]; cnt++; }
          const a1 = getL(nx + s1x, ny + s1y, nz + s1z, tmp); if (a1) { sk += tmp[0]; bl += tmp[1]; cnt++; }
          const a2 = getL(nx + s2x, ny + s2y, nz + s2z, tmp); if (a2) { sk += tmp[0]; bl += tmp[1]; cnt++; }
          const a3 = (a1 || a2) && getL(nx + s1x + s2x, ny + s1y + s2y, nz + s1z + s2z, tmp); if (a3) { sk += tmp[0]; bl += tmp[1]; cnt++; }
          occ = (!a1 && !a2) ? 0 : 3 - ((a1 ? 0 : 1) + (a2 ? 0 : 1) + (a3 ? 0 : 1));
          if (!cnt) { sk = 0; bl = 0; cnt = 1; }
          aos.push(occ); lits.push([sk / cnt, bl / cnt, F.shade * AO[occ]]);
        }
        quad(M, verts, uvs, lits, aos[0] + aos[2] < aos[1] + aos[3]);
      }
    } else if (d.shape === 'cross' || d.shape === 'torch') {
      const i = idx(x, y, z); const L = [SKY[i], BL[i], 1]; const t = faceTile(v, 4);
      if (d.shape === 'cross') {
        const j = hash3(x, y, z) * 0.3 - 0.15; const a = 0.15 + j, b = 0.85 + j;
        const P = [[[x + a, y, z + a], [x + b, y, z + b], [x + b, y + 1, z + b], [x + a, y + 1, z + a]], [[x + b, y, z + a], [x + a, y, z + b], [x + a, y + 1, z + b], [x + b, y + 1, z + a]]];
        const U = [tileUV(t, 0, 0), tileUV(t, 1, 0), tileUV(t, 1, 1), tileUV(t, 0, 1)]; const Ls = [L, L, L, L];
        for (const p of P) { quad(O, p, U, Ls, false); quad(O, [p[1], p[0], p[3], p[2]], [U[0], U[1], U[2], U[3]], Ls, false); }
      } else {
        const a = 7 / 16, b = 9 / 16, h = 10 / 16; const Ls = [L, L, L, L]; const L2 = [[L[0], 15, 1.2], [L[0], 15, 1.2], [L[0], 15, 1.2], [L[0], 15, 1.2]];
        const s = [tileUV(t, a, 0), tileUV(t, b, 0), tileUV(t, b, h), tileUV(t, a, h)];
        quad(O, [[x + a, y, z + b], [x + b, y, z + b], [x + b, y + h, z + b], [x + a, y + h, z + b]], s, L2);
        quad(O, [[x + b, y, z + a], [x + a, y, z + a], [x + a, y + h, z + a], [x + b, y + h, z + a]], s, L2);
        quad(O, [[x + b, y, z + b], [x + b, y, z + a], [x + b, y + h, z + a], [x + b, y + h, z + b]], s, L2);
        quad(O, [[x + a, y, z + a], [x + a, y, z + b], [x + a, y + h, z + b], [x + a, y + h, z + a]], s, L2);
        const tu = [tileUV(t, a, 8 / 16), tileUV(t, b, 8 / 16), tileUV(t, b, 10 / 16), tileUV(t, a, 10 / 16)];
        quad(O, [[x + a, y + h, z + b], [x + b, y + h, z + b], [x + b, y + h, z + a], [x + a, y + h, z + a]], tu, L2);
      }
    } else if (d.shape === 'water') {
      const up = getV(x, y + 1, z); const top = up === B.WATER ? 1 : 0.88; const t = 0; // water uses its own material; uv in world units
      for (let f = 0; f < 6; f++) {
        const D = DIRS[f]; const n = getV(x + D[0], y + D[1], z + D[2]);
        if (n === B.WATER || OPAQUE[n]) continue; if (f === 3 && n !== 0) continue;
        if (f !== 2 && x + D[0] >= 0 && z + D[2] >= 0 && x + D[0] < SX && z + D[2] < SZ && SOLID[n]) continue;
        const F = FACES[f]; const verts = [], uvs = [], lits = [];
        const li = (x + D[0] >= 0 && z + D[2] >= 0 && x + D[0] < SX && z + D[2] < SZ && y + D[1] >= 0 && y + D[1] < SY) ? idx(x + D[0], y + D[1], z + D[2]) : -1;
        const sk = li >= 0 ? SKY[li] : 15, bl = li >= 0 ? BL[li] : 0;
        for (let k = 0; k < 4; k++) { const c = F.c[k]; const vx = x + c[0], vy = y + (c[1] ? top : 0), vz = z + c[2]; verts.push([vx, vy, vz]); uvs.push(f === 2 || f === 3 ? [vx, vz] : [vx + vz, vy]); lits.push([sk, bl, F.shade]); }
        quad(Wt, verts, uvs, lits, false);
      }
    }
  }
  return { o: O, w: Wt };
}

/* ---------------------------------- shaders ---------------------------------- */
const VS = `
attribute vec3 lit; varying vec2 vUv; varying vec3 vLight; varying float vFog; varying vec3 vW;
uniform float uDay; uniform vec3 uSkyTint; uniform float uFlick; uniform float uFogNear; uniform float uFogFar; uniform float uMinL;
void main(){
  vUv = uv; vec4 wp = modelMatrix * vec4(position,1.0); vW = wp.xyz;
  float sk = pow(0.8, 15.0 - lit.x) * uDay; float bl = pow(0.8, 15.0 - lit.y) * uFlick;
  vec3 L = max(vec3(sk) * uSkyTint, vec3(bl) * vec3(1.0, 0.82, 0.58));
  vLight = max(L, vec3(uMinL)) * lit.z;
  vec4 mv = viewMatrix * wp; gl_Position = projectionMatrix * mv;
  vFog = smoothstep(uFogNear, uFogFar, length(mv.xyz));
}`;
const FS_O = `
uniform sampler2D map; uniform vec3 uFogColor; varying vec2 vUv; varying vec3 vLight; varying float vFog;
void main(){ vec4 c = texture2D(map, vUv); if (c.a < 0.5) discard; vec3 col = c.rgb * vLight; gl_FragColor = vec4(mix(col, uFogColor, vFog), 1.0); }`;
const FS_W = `
uniform vec3 uFogColor; uniform float uTime; varying vec2 vUv; varying vec3 vLight; varying float vFog; varying vec3 vW;
void main(){
  vec2 p = vUv * 1.0; float w = sin(p.x * 3.1 + uTime * 1.3) * 0.5 + sin(p.y * 2.7 - uTime * 1.1) * 0.5 + sin((p.x + p.y) * 5.0 + uTime * 2.0) * 0.25;
  vec2 cell = floor(p * 16.0) / 16.0; float px = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
  vec3 base = mix(vec3(0.13, 0.36, 0.78), vec3(0.24, 0.55, 0.92), 0.5 + 0.35 * w + 0.1 * px);
  vec3 col = base * (vLight * 1.15 + 0.03);
  gl_FragColor = vec4(mix(col, uFogColor, vFog), mix(0.72, 1.0, vFog));
}`;
export function makeMaterials(atlasCanvas) {
  const tex = new THREE.CanvasTexture(atlasCanvas); tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
  const common = { uDay: { value: 1 }, uSkyTint: { value: new THREE.Color(1, 1, 1) }, uFlick: { value: 1 }, uFogNear: { value: 40 }, uFogFar: { value: 90 }, uFogColor: { value: new THREE.Color(0.6, 0.8, 1) }, uTime: { value: 0 }, uMinL: { value: 0.06 } };
  const o = new THREE.ShaderMaterial({ uniforms: Object.assign({ map: { value: tex } }, common), vertexShader: VS, fragmentShader: FS_O });
  const w = new THREE.ShaderMaterial({ uniforms: common, vertexShader: VS, fragmentShader: FS_W, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  return { o, w, tex, uniforms: common };
}
