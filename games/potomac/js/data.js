/* POTOMAC QUEST: data.js
   Loads the real-world map: OpenStreetMap roads/buildings/landcover (ODbL) and USGS 3DEP elevation,
   projected to local meters (x east, z south) around Potomac, MD (39.018 N, 77.208 W). */
export const W = { ready: false };
const LCW = { roadW: [24, 15, 12, 11, 9, 7, 7, 5, 5] };
export const CLASS_NAMES = ['Motorway', 'Trunk', 'Primary', 'Secondary', 'Tertiary', 'Road', 'Residential', 'Service', 'Living street'];

async function img(url) {
  const r = await fetch(url); const b = await r.blob();
  let bm; try { bm = await createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); } catch (e) { bm = await createImageBitmap(b); }
  const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bm, 0, 0);
  return { w: bm.width, h: bm.height, d: g.getImageData(0, 0, bm.width, bm.height).data };
}
export async function loadWorld(base, prog = () => { }) {
  const meta = await (await fetch(base + 'meta.json')).json(); Object.assign(W, meta); prog(0.1, 'Map projection');
  const dem = await img(base + 'dem.png'); prog(0.3, 'Elevation (USGS 3DEP)');
  const n = W.dw * W.dh; W.h = new Float32Array(n); W.wat = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const r = dem.d[i * 4], g = dem.d[i * 4 + 1]; W.h[i] = (r * 256 + g) / 100 - 50; W.wat[i] = dem.d[i * 4 + 2] > 128 ? 1 : 0; }
  // water surface: min of neighbours so rivers do not climb their banks
  W.ws = new Float32Array(n);
  for (let j = 0; j < W.dh; j++) for (let i = 0; i < W.dw; i++) { let m = 1e9; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const a = Math.min(W.dw - 1, Math.max(0, i + di)), b = Math.min(W.dh - 1, Math.max(0, j + dj)); m = Math.min(m, W.h[b * W.dw + a]); } W.ws[j * W.dw + i] = m; }
  // carve river beds below the surface (deeper away from the banks) so boats float and swimmers swim
  for (let j = 0; j < W.dh; j++) for (let i = 0; i < W.dw; i++) { const k = j * W.dw + i; if (!W.wat[k]) continue; let c = 0; for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < W.dw && b < W.dh && W.wat[b * W.dw + a]) c++; } const f = c / 25; W.h[k] = Math.min(W.h[k], W.ws[k] - (0.4 + 3.6 * f * f)); }
  const land = await img(base + 'land.png'); prog(0.45, 'Land cover (OpenStreetMap)');
  W.land = new Uint8Array(W.lw * W.lh); for (let i = 0; i < W.land.length; i++) W.land[i] = land.d[i * 4];
  const R = await (await fetch(base + 'roads.json')).json(); prog(0.75, 'Roads (OpenStreetMap)');
  buildRoads(R); prog(0.9, 'Road graph');
  W.ready = true; return W;
}
function buildRoads(R) {
  W.names = R.names.map(n => n.replace(/\bI (\d+)/g, "I-$1").replace(/;/g, " / ")); W.ways = R.ways; const nv = R.v.length / 3;
  const V = W.V = new Float32Array(nv * 3); let x = 0, z = 0, y = 0;
  for (let i = 0; i < nv; i++) { x += R.v[i * 3]; z += R.v[i * 3 + 1]; y += R.v[i * 3 + 2]; V[i * 3] = x / 10; V[i * 3 + 1] = z / 10; V[i * 3 + 2] = y / 10; }
  W.vf = Uint8Array.from(R.vf); W.nv = nv;
  const ne = R.e.length; W.ne = ne; W.eW = new Int32Array(ne); W.eA = new Int32Array(ne); W.eB = new Int32Array(ne); W.eO = new Int32Array(ne + 1); W.eLen = new Float32Array(ne);
  let tot = 0; for (const e of R.e) tot += (e.length - 3) / 3 + 2;
  const P = W.P = new Float32Array(tot * 3); let o = 0;
  R.e.forEach((e, k) => {
    const w = e[0], a = e[1], b = e[2]; W.eW[k] = w; W.eA[k] = a; W.eB[k] = b; W.eO[k] = o / 3;
    let lx = Math.round(V[a * 3] * 10), lz = Math.round(V[a * 3 + 1] * 10), ly = Math.round(V[a * 3 + 2] * 10);
    P[o++] = V[a * 3]; P[o++] = V[a * 3 + 1]; P[o++] = V[a * 3 + 2];
    for (let i = 3; i < e.length; i += 3) { lx += e[i]; lz += e[i + 1]; ly += e[i + 2]; P[o++] = lx / 10; P[o++] = lz / 10; P[o++] = ly / 10; }
    P[o++] = V[b * 3]; P[o++] = V[b * 3 + 1]; P[o++] = V[b * 3 + 2];
    let L = 0; for (let i = W.eO[k] + 1; i < o / 3; i++) L += Math.hypot(P[i * 3] - P[i * 3 - 3], P[i * 3 + 1] - P[i * 3 - 2]); W.eLen[k] = L;
  });
  W.eO[ne] = o / 3;
  // adjacency (directed half-edges: h = e*2 + dir, dir 0 = a->b)
  const deg = new Int32Array(nv + 1);
  for (let k = 0; k < ne; k++) { deg[W.eA[k]]++; deg[W.eB[k]]++; }
  W.adjO = new Int32Array(nv + 1); for (let i = 0; i < nv; i++) W.adjO[i + 1] = W.adjO[i] + deg[i];
  W.adj = new Int32Array(W.adjO[nv]); const fill = W.adjO.slice(0, nv);
  for (let k = 0; k < ne; k++) { W.adj[fill[W.eA[k]]++] = k * 2; W.adj[fill[W.eB[k]]++] = k * 2 + 1; }
  // restrictions keyed by via vertex
  W.rest = new Map(); for (const [fw, via, tw, only] of R.r) { if (!W.rest.has(via)) W.rest.set(via, []); W.rest.get(via).push([fw, tw, only]); }
  // segment hash (50 m cells)
  W.seg = new Map(); const C = 50;
  for (let k = 0; k < ne; k++) for (let i = W.eO[k]; i < W.eO[k + 1] - 1; i++) {
    const x1 = P[i * 3], z1 = P[i * 3 + 1], x2 = P[i * 3 + 3], z2 = P[i * 3 + 4];
    const c0 = Math.floor(Math.min(x1, x2) / C) - 0, c1 = Math.floor(Math.max(x1, x2) / C), r0 = Math.floor(Math.min(z1, z2) / C), r1 = Math.floor(Math.max(z1, z2) / C);
    for (let cx = c0; cx <= c1; cx++) for (let cz = r0; cz <= r1; cz++) { const key = cx * 100000 + cz; let l = W.seg.get(key); if (!l) W.seg.set(key, l = []); l.push(k, i); }
  }
}
export const wayOf = e => W.ways[W.eW[e]];
export const roadWidth = w => { const c = w[2]; let lw = Math.max(1, w[3]) * 3.5; if (w[5] === 0 && w[3] < 2 && c < 7) lw = 7; if (c === 7) lw = w[6] & 16 ? 3.6 : 5; return Math.max(lw, 3.2) + (c <= 1 ? 3 : 1); };
export const wayName = w => w[0] >= 0 ? W.names[w[0]] : (w[1] >= 0 ? W.names[w[1]] : '');
export const isOneway = w => w[5] !== 0;
export function H(x, z) {
  let fx = (x - W.x0) / W.ds, fz = (z - W.z0) / W.ds; fx = Math.max(0, Math.min(W.dw - 1.001, fx)); fz = Math.max(0, Math.min(W.dh - 1.001, fz));
  const i = fx | 0, j = fz | 0, ax = fx - i, az = fz - j, a = j * W.dw + i, h = W.h;
  return (h[a] * (1 - ax) + h[a + 1] * ax) * (1 - az) + (h[a + W.dw] * (1 - ax) + h[a + W.dw + 1] * ax) * az;
}
export function waterAt(x, z) { // returns water surface height or null
  const fx = (x - W.x0) / W.ds, fz = (z - W.z0) / W.ds; const i = Math.round(fx), j = Math.round(fz); if (i < 0 || j < 0 || i >= W.dw || j >= W.dh) return null;
  const k = j * W.dw + i; return W.wat[k] ? W.ws[k] : null;
}
export function landAt(x, z) { const i = Math.floor((x - W.x0) / W.ls), j = Math.floor((z - W.z0) / W.ls); if (i < 0 || j < 0 || i >= W.lw || j >= W.lh) return 0; return W.land[j * W.lw + i]; }
// nearest road segment within r metres: {e, i, t, d, x, z, y, w, side}
export function nearRoad(x, z, r = 25, filt) {
  const C = 50, P = W.P; let best = null, bd = r;
  for (let cx = Math.floor((x - r) / C); cx <= Math.floor((x + r) / C); cx++) for (let cz = Math.floor((z - r) / C); cz <= Math.floor((z + r) / C); cz++) {
    const l = W.seg.get(cx * 100000 + cz); if (!l) continue;
    for (let n = 0; n < l.length; n += 2) {
      const e = l[n], i = l[n + 1]; if (filt && !filt(e)) continue;
      const x1 = P[i * 3], z1 = P[i * 3 + 1], x2 = P[i * 3 + 3], z2 = P[i * 3 + 4], dx = x2 - x1, dz = z2 - z1, L = dx * dx + dz * dz || 1e-9;
      let t = ((x - x1) * dx + (z - z1) * dz) / L; t = t < 0 ? 0 : t > 1 ? 1 : t; const px = x1 + dx * t, pz = z1 + dz * t, d = Math.hypot(x - px, z - pz);
      if (d < bd) { bd = d; best = { e, i, t, d, x: px, z: pz, y: P[i * 3 + 2] + (P[i * 3 + 5] - P[i * 3 + 2]) * t, dx, dz, side: Math.sign(dx * (z - z1) - dz * (x - x1)) }; }
    }
  }
  if (best) best.w = W.ways[W.eW[best.e]];
  return best;
}
// ground height under (x,z) for a vehicle at current height y (bridges/overpasses respected)
export function ground(x, z, y = null) {
  const t = H(x, z); let g = t; const C = 50, P = W.P; let bestBridge = null;
  const l = W.seg.get(Math.floor(x / C) * 100000 + Math.floor(z / C));
  if (l) for (let n = 0; n < l.length; n += 2) {
    const e = l[n], i = l[n + 1], w = W.ways[W.eW[e]];
    const x1 = P[i * 3], z1 = P[i * 3 + 1], x2 = P[i * 3 + 3], z2 = P[i * 3 + 4], dx = x2 - x1, dz = z2 - z1, L = dx * dx + dz * dz || 1e-9;
    let tt = ((x - x1) * dx + (z - z1) * dz) / L; if (tt < -0.02 || tt > 1.02) continue; tt = Math.max(0, Math.min(1, tt));
    const d = Math.hypot(x - x1 - dx * tt, z - z1 - dz * tt); const hw = roadWidth(w) / 2 + 0.8; if (d > hw) continue;
    const ry = P[i * 3 + 2] + (P[i * 3 + 5] - P[i * 3 + 2]) * tt + 0.28; // same lift as the rendered road ribbon (render.js), so tyres sit on the asphalt instead of 16 cm into it
    if (w[6] & 2) continue; // tunnels: not modelled, drive over the top
    if (w[6] & 1) { if (y === null || Math.abs(ry - y) < 4 || y > ry) { if (!bestBridge || Math.abs(ry - (y ?? ry)) < Math.abs(bestBridge - (y ?? ry))) bestBridge = ry; } continue; }
    if (Math.abs(ry - t) < 6) g = Math.max(g, ry);
  }
  if (bestBridge !== null && (y === null || y > bestBridge - 3)) return bestBridge;
  return g;
}
export function toLL(x, z) { return { lat: W.lat0 - z / W.ky, lon: W.lon0 + x / W.kx }; }
export function fromLL(lat, lon) { return { x: (lon - W.lon0) * W.kx, z: -(lat - W.lat0) * W.ky }; }
export function _buildRoads(R, meta) { Object.assign(W, meta); buildRoads(R); }
