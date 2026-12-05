/* ==========================================================================
   SILVERBALL LEGENDS - render.js
   three.js (WebGL) 3-D table seen from the player's end of the cabinet:
   painted playfield with printed inserts, lamp inserts that light and blink,
   additive glow, chrome guides, rubbers, star posts, pop bumpers that flash,
   sling plastics, drop targets that fall, standups that wobble, spinners,
   clear plastic ramps + wire habitrails on supports, saucers/scoops, the
   flippers and plunger, flasher domes with real lights, table toys (a T. rex
   whose jaw opens, a ghost that floats down, a hovering starship), a chrome
   ball with live cube-map reflections, blob + real shadows, camera shake,
   lights-out / storm lighting and automatic quality tiers.
   Physics coords: x right, y up the table (metres). World: X = x - W/2,
   Y = height, Z = -y (the player stands at +Z looking up the table).
   ========================================================================== */
import * as THREE from '../vendor/three/three.module.min.js';
import { R as BALL_R } from './physics.js';

export const THEME = {
  nova: { name: 'NOVA FRONTIER', year: 1981, base: '#070b26', a1: '#28e0ff', a2: '#ff3fd0', a3: '#ffb000', gi: '#7fb8ff', dmd: '#ff7a1a', wood: '#1c2140', plastic: '#ff7a1a', flash: ['#ff4040', '#40c8ff', '#ffffff'], cab: '#141a3a' },
  manor: { name: 'MIDNIGHT MANOR', year: 1993, base: '#120818', a1: '#8dff6a', a2: '#b070ff', a3: '#ff8a1a', gi: '#c8a0ff', dmd: '#ff6a00', wood: '#2a1630', plastic: '#7a40c0', flash: ['#8dff6a', '#b070ff', '#ffffff'], cab: '#1e0f26' },
  park: { name: 'PRIMEVAL PARK', year: 2001, base: '#0b200f', a1: '#ffd23b', a2: '#ff5a1a', a3: '#6cf0ff', gi: '#ffe8b0', dmd: '#ffaa20', wood: '#3a2614', plastic: '#ffb020', flash: ['#ff5030', '#ffd23b', '#ffffff'], cab: '#2a1c0c' },
};
const LAMP_ALIAS = { A_orbL: ['A_orbitL'], A_orbR: ['A_orbitR'], L_mission: ['L_mode'] };
const rnd = (a, b) => a + Math.random() * (b - a);
function seeded(s) { return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

/* merge a list of (possibly indexed) geometries into one non-indexed geometry */
function merge(list) {
  const P = [], N = [], U = [];
  for (let g of list) { if (g.index) g = g.toNonIndexed(); const p = g.attributes.position.array, n = g.attributes.normal.array, u = g.attributes.uv ? g.attributes.uv.array : null; for (let i = 0; i < p.length; i++) { P.push(p[i]); N.push(n[i]); } const vc = p.length / 3; for (let i = 0; i < vc; i++) { U.push(u ? u[i * 2] : 0, u ? u[i * 2 + 1] : 0); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); return g;
}
function glowTex() { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); return t; }
function shadowTex() { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,0.75)'); g.addColorStop(0.5, 'rgba(0,0,0,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); }

export class Render {
  constructor(canvas, o = {}) {
    this.canvas = canvas; this.mobile = !!o.mobile;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(36, 1, 0.02, 20);
    this.camMode = +(localStorage.getItem('sbl-cam') || 0); this.shake = new THREE.Vector3(); this.shakeV = new THREE.Vector3();
    this.glowT = glowTex(); this.shadowT = shadowTex(); this.tier = o.tier != null ? o.tier : this.mobile ? 1 : 2; this.lights = 1; this.darkT = 0; this.storm = 0; this.frameN = 0; this.flashers = []; this.flashLvl = [0, 0, 0];
    this.pmrem = new THREE.PMREMGenerator(r);
    this.fps = { t: 0, n: 0, acc: 0, low: 0 };
  }
  setTier(t) {
    this.tier = Math.max(0, Math.min(2, t)); const dpr = window.devicePixelRatio || 1;
    this.r.setPixelRatio(this.tier === 2 ? Math.min(dpr, 2) : this.tier === 1 ? Math.min(dpr, 1.5) : Math.min(dpr, 1));
    this.r.shadowMap.enabled = this.tier === 2; if (this.key) this.key.castShadow = this.tier === 2;
    if (this.balls) for (const b of this.balls) b.mesh.material.envMap = this.tier === 2 && this.cubeRT ? this.cubeRT.texture : null;
    for (const m of this.mats || []) m.needsUpdate = true;
    if (this.glows) for (const g of this.glows) g.visible = this.tier >= 1;
    this.resize(this.vw || 800, this.vh || 600);
  }
  /* ---------------------------------------------------------- build a table */
  build(id, T, world) {
    if (this.root) { this.scene.remove(this.root); this.root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) { if (m.map) m.map.dispose(); m.dispose(); } } }); }
    this.id = id; this.T = T; this.w = world; this.th = THEME[id]; const th = this.th, W = T.W, H = T.H;
    const root = this.root = new THREE.Group(); this.scene.add(root); this.mats = [];
    const P = (x, y, z = 0) => new THREE.Vector3(x - W / 2, z, -y); this.P = P;
    this.scene.background = new THREE.Color('#05060a'); this.scene.fog = null;
    // environment for reflections
    const env = new THREE.Scene(); const room = new THREE.Mesh(new THREE.BoxGeometry(8, 4, 8), new THREE.MeshBasicMaterial({ color: '#16161c', side: THREE.BackSide })); env.add(room);
    const panel = (c, x, y, z, w, h, ry = 0, rx = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); env.add(m); };
    panel('#ffffff', 0, 1.9, -0.5, 3, 0.7, 0, Math.PI / 2); panel('#ffffff', 0, 1.9, 1.2, 1.5, 0.3, 0, Math.PI / 2);
    panel(th.a1, -3.9, 0.6, 0, 6, 0.25, Math.PI / 2); panel(th.a2, 3.9, 0.6, 0, 6, 0.25, -Math.PI / 2); panel(th.gi, 0, 0.4, -3.9, 5, 0.6);
    panel('#ffe2b0', 0, -1.9, 0, 3, 3, 0, -Math.PI / 2);
    const envTex = this.pmrem.fromScene(env, 0.02).texture; this.scene.environment = envTex; this.scene.environmentIntensity = 0.9;
    // cube camera for the ball
    if (!this.cubeRT) { this.cubeRT = new THREE.WebGLCubeRenderTarget(128, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, type: THREE.HalfFloatType }); this.cubeCam = new THREE.CubeCamera(0.005, 4, this.cubeRT); }
    root.add(this.cubeCam);
    // materials
    const M = this.M = {
      chrome: new THREE.MeshStandardMaterial({ color: '#e8ecf2', metalness: 1, roughness: 0.16 }),
      steel: new THREE.MeshStandardMaterial({ color: '#b8bec8', metalness: 1, roughness: 0.3 }),
      rubber: new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.75 }),
      white: new THREE.MeshStandardMaterial({ color: '#f2f2ee', roughness: 0.45 }),
      wood: new THREE.MeshStandardMaterial({ color: th.wood, roughness: 0.55, metalness: 0.1 }),
      post: new THREE.MeshStandardMaterial({ color: th.a1, roughness: 0.25, metalness: 0.0, emissive: th.a1, emissiveIntensity: 0.25, transparent: true, opacity: 0.92 }),
      hole: new THREE.MeshBasicMaterial({ color: '#000000' }),
      plastic: new THREE.MeshPhysicalMaterial({ color: th.plastic, roughness: 0.1, transmission: 0, transparent: true, opacity: 0.55, emissive: th.plastic, emissiveIntensity: 0.25, depthWrite: false, side: THREE.DoubleSide }),
      cab: new THREE.MeshStandardMaterial({ color: th.cab, roughness: 0.5, metalness: 0.2 }),
    };
    this.mats.push(...Object.values(M));
    // lights
    root.add(new THREE.HemisphereLight('#dfe6ff', '#202030', 1.1));
    const key = this.key = new THREE.DirectionalLight('#fff4e6', 2.4); key.position.set(-0.25, 1.4, 0.55); key.target.position.set(0, 0, -H / 2); root.add(key, key.target);
    key.shadow.mapSize.set(1536, 1536); const sc = key.shadow.camera; sc.left = -0.45; sc.right = 0.45; sc.top = 0.7; sc.bottom = -0.7; sc.near = 0.5; sc.far = 2.6; key.shadow.bias = -0.0008; key.shadow.normalBias = 0.002; key.castShadow = this.tier === 2;
    this.gi = []; for (const [x, y, c] of [[0.03, 0.25, th.gi], [W - 0.03, 0.25, th.gi], [0.04, 0.6, th.a1], [W - 0.06, 0.6, th.a2], [W / 2, 0.95, th.gi]]) { const l = new THREE.PointLight(c, 0.06, 0.6, 2); l.position.copy(P(x, y, 0.06)); root.add(l); this.gi.push(l); }
    this.ambient = root.children.find(o => o.isHemisphereLight);
    // playfield
    this.buildPlayfield(root, P);
    this.buildStatic(root, P);
    this.buildDynamic(root, P);
    this.buildToys(root, P);
    this.buildCabinet(root, P);
    // balls
    this.balls = []; const bg = new THREE.SphereGeometry(BALL_R, 40, 28);
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 0.04, envMap: this.tier === 2 ? this.cubeRT.texture : null, envMapIntensity: 1.25 });
      const mesh = new THREE.Mesh(bg, mat); mesh.castShadow = true; mesh.visible = false; root.add(mesh);
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(BALL_R * 3.2, BALL_R * 3.2), new THREE.MeshBasicMaterial({ map: this.shadowT, transparent: true, depthWrite: false })); sh.rotation.x = -Math.PI / 2; sh.visible = false; root.add(sh);
      const hl = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowT, color: '#ffffff', transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false })); hl.scale.set(0.05, 0.05, 1); root.add(hl);
      this.balls.push({ mesh, sh, hl }); this.mats.push(mat);
    }
    this.setTier(this.tier);
  }
  /* painted playfield with printed inserts */
  buildPlayfield(root, P) {
    const T = this.T, W = T.W, H = T.H, th = this.th, R = T.render;
    const ppm = this.tier === 0 ? 900 : 1800, cw = Math.round(W * ppm), ch = Math.round(H * ppm);
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; const c = cv.getContext('2d');
    const X = x => x * ppm, Y = y => (H - y) * ppm, S = s => s * ppm;
    paintArt(this.id, c, cw, ch, X, Y, S, T, th);
    // lane guides / rollover marks
    for (const l of T.lines) if (/^lane|^in|^out/.test(l.id)) { const mx = X((l.ax + l.bx) / 2), my = Y((l.ay + l.by) / 2); c.fillStyle = 'rgba(255,255,255,0.18)'; c.beginPath(); c.ellipse(mx, my, S(0.006), S(0.012), 0, 0, 7); c.fill(); }
    // inserts (unlit look) + labels
    for (const l of R.lamps) {
      c.save(); c.translate(X(l.x), Y(l.y)); c.rotate(-(l.rot || 0) * Math.PI / 180);
      const s = S(l.size); shapePath(c, l.shape, s); c.fillStyle = 'rgba(0,0,0,0.55)'; c.fill(); c.lineWidth = S(0.0016); c.strokeStyle = 'rgba(255,255,255,0.55)'; c.stroke();
      shapePath(c, l.shape, s * 0.82); const g = c.createRadialGradient(0, 0, 0, 0, 0, s * 0.6); g.addColorStop(0, hexA(l.color, 0.55)); g.addColorStop(1, hexA(l.color, 0.22)); c.fillStyle = g; c.fill(); c.restore();
      if (l.label) { c.save(); let fs = S(l.label.length > 6 ? 0.0085 : 0.0105); c.font = `900 ${Math.round(fs)}px "Arial Black", Impact, Arial, sans-serif`; const maxW = S(l.shape === 'tri' || l.shape === 'circle' ? 0.033 : 0.06); const mw = c.measureText(l.label).width; if (mw > maxW) { fs *= maxW / mw; c.font = `900 ${Math.round(fs)}px "Arial Black", Impact, Arial, sans-serif`; } c.textAlign = 'center'; c.textBaseline = 'middle'; const ly = Y(l.y) + (l.shape === 'arrow' ? S(l.size) * 0.95 + S(0.008) : S(l.size) * 0.6 + S(0.009)); c.lineWidth = S(0.003); c.strokeStyle = 'rgba(0,0,0,0.85)'; c.strokeText(l.label, X(l.x), ly); c.fillStyle = '#fff'; c.fillText(l.label, X(l.x), ly); c.restore(); }
    }
    // saucer / scoop holes
    for (const s of T.saucers) { c.fillStyle = '#000'; c.beginPath(); c.arc(X(s.x), Y(s.y), S(s.r * 1.25), 0, 7); c.fill(); c.strokeStyle = 'rgba(200,200,210,0.8)'; c.lineWidth = S(0.003); c.stroke(); }
    // shooter lane + apron area wood
    const F = T.F; c.fillStyle = '#2b1d12'; c.fillRect(X(F.LANE), 0, X(F.XR + 0.01) - X(F.LANE), ch);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = this.r.capabilities.getMaxAnisotropy(); tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.32, metalness: 0.0, envMapIntensity: 0.55 }); this.mats.push(mat);
    const pf = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mat); pf.rotation.x = -Math.PI / 2; pf.position.set(0, 0, -H / 2); pf.receiveShadow = true; root.add(pf);
    this.pfMat = mat;
    // lamps: additive inserts + glow sprites
    this.lamps = []; this.glows = [];
    for (const l of R.lamps) {
      const shp = new THREE.Shape(); shapeTHREE(shp, l.shape, l.size * 0.82);
      const geo = new THREE.ShapeGeometry(shp, 12); geo.rotateZ((l.rot || 0) * Math.PI / 180); geo.rotateX(-Math.PI / 2);
      const m = new THREE.MeshBasicMaterial({ color: l.color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const mesh = new THREE.Mesh(geo, m); mesh.position.copy(P(l.x, l.y, 0.0008)); root.add(mesh);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowT, color: l.color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); sp.position.copy(P(l.x, l.y, 0.004)); const gs = l.size * 3.4; sp.scale.set(gs, gs, 1); root.add(sp); this.glows.push(sp);
      this.lamps.push({ l, m, sp, v: 0, ids: [l.id, ...(LAMP_ALIAS[l.id] || [])] });
    }
  }
  /* static geometry: walls, posts, slings, saucers, ramps, gates, apron */
  buildStatic(root, P) {
    const T = this.T, R = T.render, M = this.M, th = this.th, W = T.W, H = T.H;
    const groups = {}; const add = (mat, g) => (groups[mat] = groups[mat] || []).push(g);
    const box = (mat, x0, y0, x1, y1, h, t, z0 = 0) => { const L = Math.hypot(x1 - x0, y1 - y0); if (L < 1e-5) return; const g = new THREE.BoxGeometry(L + t * 0.6, h, t); g.rotateY(Math.atan2(y1 - y0, x1 - x0)); const c = P((x0 + x1) / 2, (y0 + y1) / 2, z0 + h / 2); g.translate(c.x, c.y, c.z); add(mat, g); };
    for (const w of R.walls) {
      if (w.mat === 'none') continue; const pts = w.pts; const mat = w.mat === 'wood' ? 'wood' : w.mat === 'rubber' ? 'rubber' : 'chrome';
      for (let i = 0; i + 1 < pts.length; i++) box(mat, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], w.mat === 'wood' ? 0.06 : w.h * 0.8, w.mat === 'wood' ? 0.014 : mat === 'rubber' ? 0.006 : 0.0035, 0);
      if (mat === 'chrome') for (let i = 0; i + 1 < pts.length; i++) box('chrome', pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], 0.002, 0.007, w.h * 0.8); // rolled top edge
    }
    for (const p of R.posts) {
      if (p.mat === 'rubber') { const g = new THREE.CylinderGeometry(p.r, p.r, 0.011, 20); const c = P(p.x, p.y, 0.012); g.translate(c.x, c.y, c.z); add('rubber', g); const s = new THREE.CylinderGeometry(0.0028, 0.0028, 0.03, 10); s.translate(c.x, 0.015, c.z); add('chrome', s); const cap = new THREE.CylinderGeometry(0.0045, 0.0045, 0.004, 12); cap.translate(c.x, 0.031, c.z); add('chrome', cap); }
      else if (p.mat === 'post') { const g = new THREE.CylinderGeometry(p.r * 0.9, p.r * 1.1, 0.026, 8); const c = P(p.x, p.y, 0.013); g.translate(c.x, c.y, c.z); add('post', g); }
      else { const g = new THREE.CylinderGeometry(p.r, p.r, 0.03, 14); const c = P(p.x, p.y, 0.015); g.translate(c.x, c.y, c.z); add('chrome', g); }
    }
    // slings: rubber bands + plastic covers
    this.slings = [];
    for (const s of R.slings) {
      const [A, B, C] = [s.A, s.B, s.C]; for (const [p, q] of [[A, B], [B, C], [A, C]]) box('rubber', p[0], p[1], q[0], q[1], 0.011, 0.005, 0.007);
      const shp = new THREE.Shape([A, B, C].map(p => new THREE.Vector2(p[0] - W / 2, p[1]))); const g = new THREE.ExtrudeGeometry(shp, { depth: 0.003, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, 0.03, 0);
      // ExtrudeGeometry after rotateX(-90): shape y -> -z ✓
      const mat = new THREE.MeshStandardMaterial({ color: s.color || th.plastic, emissive: s.color || th.plastic, emissiveIntensity: 0.3, transparent: true, opacity: 0.8, roughness: 0.2 }); this.mats.push(mat);
      const mesh = new THREE.Mesh(g, mat); root.add(mesh); this.slings.push({ seg: s.seg, mat });
    }
    // saucers: chrome rim; scoops get a hood
    for (const s of T.saucers) { const g = new THREE.TorusGeometry(s.r * 1.25, 0.0022, 8, 28); g.rotateX(Math.PI / 2); const c = P(s.x, s.y, 0.001); g.translate(c.x, c.y, c.z); add('chrome', g);
      if (s.scoop) { const hood = new THREE.CylinderGeometry(s.r * 1.6, s.r * 1.6, 0.03, 20, 1, true, Math.PI * 0.5, Math.PI); hood.translate(c.x, 0.015, c.z); add('steel', hood); } }
    // gates (wire)
    for (const gt of R.gates) { const g = new THREE.CylinderGeometry(0.0012, 0.0012, Math.hypot(gt.b[0] - gt.a[0], gt.b[1] - gt.a[1]), 6); g.rotateZ(Math.PI / 2); g.rotateY(Math.atan2(gt.b[1] - gt.a[1], gt.b[0] - gt.a[0])); const c = P((gt.a[0] + gt.b[0]) / 2, (gt.a[1] + gt.b[1]) / 2, 0.02); g.translate(c.x, c.y, c.z); add('chrome', g); }
    // ramps + wire rails
    for (const rl of T.rails) this.buildRail(root, rl, add);
    // apron
    const F = T.F; const ap = new THREE.Shape(); const ax0 = T.flippers[0].px - 0.004, ax1 = T.flippers[1].px + 0.004;
    ap.moveTo(0.006 - W / 2, -0.02); ap.lineTo(F.LANE - W / 2, -0.02); ap.lineTo(F.LANE - W / 2, 0.075); ap.lineTo(ax1 + 0.03 - W / 2, 0.075); ap.lineTo(ax1 - W / 2, 0.098); ap.lineTo(ax0 - W / 2, 0.098); ap.lineTo(ax0 - 0.03 - W / 2, 0.075); ap.lineTo(0.006 - W / 2, 0.075); ap.closePath();
    const apg = new THREE.ExtrudeGeometry(ap, { depth: 0.004, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 2 }); apg.rotateX(-Math.PI / 2); apg.translate(0, 0.03, 0);
    const apMat = new THREE.MeshStandardMaterial({ map: apronTex(this.id, th, W), roughness: 0.35, metalness: 0.2 }); this.mats.push(apMat);
    // planar UVs for the apron texture
    { const pos = apg.attributes.position, uv = new Float32Array(pos.count * 2); for (let i = 0; i < pos.count; i++) { uv[i * 2] = (pos.getX(i) + W / 2) / W; uv[i * 2 + 1] = (-pos.getZ(i) + 0.02) / 0.12; } apg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
    const apm = new THREE.Mesh(apg, apMat); apm.castShadow = true; root.add(apm);
    // merge statics
    for (const k in groups) { const mesh = new THREE.Mesh(merge(groups[k]), M[k]); mesh.castShadow = k !== 'post'; mesh.receiveShadow = true; root.add(mesh); }
  }
  buildRail(root, rl, add) {
    const W = this.T.W, th = this.th; const v = rl.pts.map(p => new THREE.Vector3(p[0] - W / 2, p[2], -p[1]));
    const curve = new THREE.CatmullRomCurve3(v, false, 'catmullrom', 0.3); const n = 120, wf = rl.wireFrom != null ? rl.wireFrom / (rl.pts.length - 1) : 1;
    const up = new THREE.Vector3(0, 1, 0); const samp = []; for (let i = 0; i <= n; i++) { const t = i / n, p = curve.getPoint(t), tg = curve.getTangent(t); const lat = new THREE.Vector3().crossVectors(tg, up).normalize(); samp.push({ t, p, lat }); }
    // plastic section
    const pl = samp.filter(s => s.t <= wf + 1e-6); if (pl.length > 1) {
      const pos = [], wv = 0.026, hw = 0.024; const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      for (let i = 0; i + 1 < pl.length; i++) { const A = pl[i], B = pl[i + 1]; const l0 = A.p.clone().addScaledVector(A.lat, -wv), r0 = A.p.clone().addScaledVector(A.lat, wv), l1 = B.p.clone().addScaledVector(B.lat, -wv), r1 = B.p.clone().addScaledVector(B.lat, wv);
        quad(l0.toArray(), r0.toArray(), r1.toArray(), l1.toArray());
        for (const [p0, p1] of [[l0, l1], [r0, r1]]) quad(p0.toArray(), p1.toArray(), p1.clone().setY(p1.y + hw).toArray(), p0.clone().setY(p0.y + hw).toArray()); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
      const mat = new THREE.MeshPhysicalMaterial({ color: rl.color || th.a3, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.38, emissive: rl.color || th.a3, emissiveIntensity: 0.12, side: THREE.DoubleSide, depthWrite: false, clearcoat: 1 }); this.mats.push(mat);
      const m = new THREE.Mesh(g, mat); m.renderOrder = 2; this.root.add(m);
      // top edge chrome lips
      for (const sgn of [-1, 1]) { const pts = pl.map(s => s.p.clone().addScaledVector(s.lat, sgn * wv).setY(s.p.y + hw)); if (pts.length > 1) add('chrome', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 2, 0.0012, 5)); }
    }
    // wire section
    const wr = samp.filter(s => s.t >= wf - 1e-6); if (wr.length > 1) {
      for (const [lo, hi] of [[-0.0095, 0.002], [0.0095, 0.002], [-0.0175, 0.016], [0.0175, 0.016]]) { const pts = wr.map(s => s.p.clone().addScaledVector(s.lat, lo).setY(s.p.y + hi)); add('chrome', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 2, 0.0014, 6)); }
      for (let i = 0; i < wr.length; i += 6) { const s = wr[i]; const g = new THREE.TorusGeometry(0.0175, 0.0011, 4, 12, Math.PI); const q = new THREE.Matrix4().lookAt(new THREE.Vector3(), s.lat, up); g.rotateZ(Math.PI); g.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.atan2(-s.lat.z, s.lat.x))); g.translate(s.p.x, s.p.y + 0.016, s.p.z); add('chrome', g); }
    }
    // supports
    let acc = 0; for (let i = 1; i < samp.length; i++) { acc += samp[i].p.distanceTo(samp[i - 1].p); if (acc > 0.14 && samp[i].p.y > 0.035) { acc = 0; const s = samp[i]; const g = new THREE.CylinderGeometry(0.002, 0.0025, s.p.y, 6); g.translate(s.p.x + s.lat.x * 0.03, s.p.y / 2, s.p.z + s.lat.z * 0.03); add('steel', g); } }
  }
  /* animated parts */
  buildDynamic(root, P) {
    const T = this.T, R = T.render, M = this.M, th = this.th;
    // pop bumpers
    this.bumpers = R.bumpers.map(b => {
      const g = new THREE.Group(); g.position.copy(P(b.c.x, b.c.y)); root.add(g); const r = b.c.r;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.15, r * 1.2, 0.006, 28), M.white); base.position.y = 0.003; g.add(base);
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.0, r * 1.0, 0.004, 28, 1, true), M.chrome); ring.position.y = 0.012; g.add(ring);
      const bodyM = new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.3, emissive: b.color, emissiveIntensity: 0.2 }); this.mats.push(bodyM);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.78, r * 0.85, 0.024, 24), bodyM); body.position.y = 0.018; body.castShadow = true; g.add(body);
      const capM = new THREE.MeshStandardMaterial({ color: b.cap, roughness: 0.2, emissive: b.cap, emissiveIntensity: 0.4, transparent: true, opacity: 0.95 }); this.mats.push(capM);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.02, r * 0.95, 0.008, 28), capM); cap.position.y = 0.034; cap.castShadow = true; g.add(cap);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowT, color: b.color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); sp.scale.set(r * 6, r * 6, 1); sp.position.y = 0.035; g.add(sp); this.glows.push(sp);
      return { c: b.c, ring, capM, bodyM, sp, f: 0 };
    });
    // drop targets
    this.drops = R.drops.map(d => { const s = d.seg, L = Math.hypot(s.bx - s.ax, s.by - s.ay); const mat = new THREE.MeshStandardMaterial({ map: labelTex(d.label, d.color), roughness: 0.35, emissive: d.color, emissiveIntensity: 0.12 }); this.mats.push(mat);
      const m = new THREE.Mesh(new THREE.BoxGeometry(L, 0.022, 0.005), mat); m.rotation.y = Math.atan2(s.by - s.ay, s.bx - s.ax); const c = P((s.ax + s.bx) / 2, (s.ay + s.by) / 2, 0.011); m.position.copy(c); m.castShadow = true; root.add(m); return { s, m, y: 0.011 }; });
    // standup targets
    this.targets = R.targets.map(d => { const s = d.seg, L = Math.hypot(s.bx - s.ax, s.by - s.ay); const mat = new THREE.MeshStandardMaterial({ map: labelTex(d.label, d.color), roughness: 0.35, emissive: d.color, emissiveIntensity: 0.15 }); this.mats.push(mat);
      const m = new THREE.Mesh(new THREE.BoxGeometry(L, 0.02, 0.004), mat); const ang = Math.atan2(s.by - s.ay, s.bx - s.ax); m.rotation.y = ang; const c = P((s.ax + s.bx) / 2, (s.ay + s.by) / 2, 0.012); m.position.copy(c); m.castShadow = true; root.add(m);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 0.012, 6), M.steel); post.position.copy(c).setY(0.003); root.add(post);
      return { s, m, ang, base: c.clone(), mat, ghost: s.id === 'ghost' }; });
    // spinners
    this.spinners = R.spinners.map(sp => { const l = sp.l, L = Math.hypot(l.bx - l.ax, l.by - l.ay); const g = new THREE.Group(); g.position.copy(P((l.ax + l.bx) / 2, (l.ay + l.by) / 2, 0.026)); g.rotation.y = Math.atan2(l.by - l.ay, l.bx - l.ax); root.add(g);
      const mat = new THREE.MeshStandardMaterial({ color: sp.color, metalness: 0.9, roughness: 0.25 }); this.mats.push(mat); const plate = new THREE.Mesh(new THREE.BoxGeometry(L * 0.9, 0.02, 0.0015), mat); plate.position.y = -0.011; const piv = new THREE.Group(); piv.add(plate); g.add(piv);
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, L, 6), M.chrome); bar.rotation.z = Math.PI / 2; g.add(bar);
      for (const sx of [-1, 1]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.0015, 0.0015, 0.028, 6), M.chrome); leg.position.set(sx * L / 2, -0.013, 0); g.add(leg); }
      return { l, piv }; });
    // flippers
    this.flips = T.flippers.map((fd, i) => { const f = this.w.flippers[i]; const g = new THREE.Group(); g.position.copy(P(f.px, f.py)); root.add(g);
      const body = new THREE.Shape(); flipperShape(body, f.len, f.r1 * 0.86, f.r2 * 0.8); const rub = new THREE.Shape(); flipperShape(rub, f.len, f.r1, f.r2);
      const gb = new THREE.ExtrudeGeometry(body, { depth: 0.022, bevelEnabled: true, bevelSize: 0.0008, bevelThickness: 0.0008, bevelSegments: 1, curveSegments: 18 }); gb.rotateX(-Math.PI / 2);
      const gr = new THREE.ExtrudeGeometry(rub, { depth: 0.01, bevelEnabled: false, curveSegments: 18 }); gr.rotateX(-Math.PI / 2); gr.translate(0, 0.006, 0);
      const mb = new THREE.Mesh(gb, M.white); mb.castShadow = true; const rubberM = new THREE.MeshStandardMaterial({ color: this.th.a2, roughness: 0.6 }); this.mats.push(rubberM); const mr = new THREE.Mesh(gr, rubberM); mr.castShadow = true; g.add(mb, mr);
      const capm = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.026, 12), M.chrome); capm.position.y = 0.013; g.add(capm);
      return { f, g }; });
    // plunger
    const pl = this.T.plunger; this.plunger = new THREE.Group(); this.plunger.position.copy(P(pl.x, 0.0, 0.012)); root.add(this.plunger);
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.012, 14), M.rubber); tip.rotation.x = Math.PI / 2; tip.position.z = -0.046; this.plunger.add(tip);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.12, 8), M.chrome); rod.rotation.x = Math.PI / 2; rod.position.z = 0.02; this.plunger.add(rod);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.011, 16, 12), new THREE.MeshStandardMaterial({ color: this.th.a2, roughness: 0.25, metalness: 0.2 })); knob.scale.set(1, 1, 1.4); knob.position.z = 0.09; this.plunger.add(knob);
    this.spring = new THREE.Mesh(new THREE.TorusGeometry(0.005, 0.001, 4, 10), M.chrome);
    // flashers
    const F = T.F, fl = [[0.05, 0.86], [F.LANE - 0.04, 0.86], [F.cx, 0.97]];
    this.flashers = fl.map(([x, y], i) => { const col = this.th.flash[i]; const m = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.15, transparent: true, opacity: 0.85, roughness: 0.15 }); this.mats.push(m);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.014, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), m); dome.position.copy(P(x, y, 0.036)); root.add(dome);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.036, 14), M.steel); base.position.copy(P(x, y, 0.018)); root.add(base);
      const l = new THREE.PointLight(col, 0, 0.7, 2); l.position.copy(P(x, y, 0.07)); root.add(l);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowT, color: col, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); sp.scale.set(0.12, 0.12, 1); sp.position.copy(P(x, y, 0.045)); root.add(sp);
      return { m, l, sp, v: 0 }; });
    // magnet (manor)
    for (const mg of T.magnets) { const d = new THREE.Mesh(new THREE.CircleGeometry(0.018, 24), new THREE.MeshStandardMaterial({ color: '#555', metalness: 1, roughness: 0.4 })); d.rotation.x = -Math.PI / 2; d.position.copy(P(mg.x, mg.y, 0.0005)); root.add(d); this.magnetMesh = { d, mg }; }
  }
  buildToys(root, P) {
    const T = this.T, th = this.th; this.toys = {};
    for (const t of T.render.toys) if (t.kind === 'trex') this.toys.trex = makeTrex(root, P(t.x, t.y), this);
    if (this.id === 'manor') { const s = T.segs.find(x => x.id === 'ghost'); if (s) this.toys.ghost = makeGhost(root, P((s.ax + s.bx) / 2, (s.ay + s.by) / 2), this); }
    if (this.id === 'nova') { const sc = T.saucers.find(s => s.id === 'hyper'); this.toys.ship = makeShip(root, P(sc.x, sc.y + 0.06), this); }
  }
  buildCabinet(root, P) {
    const T = this.T, W = T.W, H = T.H, th = this.th, M = this.M;
    const side = (x) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, H + 0.12), M.cab); m.position.set(x, -0.03, -H / 2 + 0.02); m.receiveShadow = true; root.add(m); const top = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.008, H + 0.12), M.chrome); top.position.set(x, 0.034, -H / 2 + 0.02); root.add(top); };
    side(-W / 2 - 0.015); side(W / 2 + 0.015);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(W + 0.07, 0.03, 0.05), M.chrome); bar.position.set(0, 0.02, 0.055); root.add(bar);
    const front = new THREE.Mesh(new THREE.BoxGeometry(W + 0.07, 0.12, 0.03), M.cab); front.position.set(0, -0.04, 0.05); root.add(front);
    const under = new THREE.Mesh(new THREE.BoxGeometry(W, 0.02, H + 0.1), M.cab); under.position.set(0, -0.0105, -H / 2 + 0.02); root.add(under);
    // backboard with art
    const bt = backboardTex(this.id, th, W); const bb = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.06, 0.26), new THREE.MeshStandardMaterial({ map: bt, roughness: 0.5, emissive: '#ffffff', emissiveMap: bt, emissiveIntensity: 0.35 })); bb.position.set(0, 0.13, -H - 0.005); root.add(bb); this.mats.push(bb.material);
    const bbBox = new THREE.Mesh(new THREE.BoxGeometry(W + 0.07, 0.28, 0.03), M.cab); bbBox.position.set(0, 0.13, -H - 0.022); root.add(bbBox);
  }
  /* ---------------------------------------------------------- per frame */
  resize(w, h) {
    this.vw = w; this.vh = h; this.r.setSize(w, h, false); this.camera.aspect = w / h; this.fitCamera();
  }
  fitCamera() {
    if (!this.T) return; const W = this.T.W, H = this.T.H, cam = this.camera, asp = cam.aspect;
    const portrait = asp < 0.9; const pitch = [portrait ? 62 : 48, portrait ? 80 : 70][this.camMode % 2] * Math.PI / 180;
    cam.fov = portrait ? 40 : 34; cam.updateProjectionMatrix();
    const pts = [[-W / 2 - 0.03, 0, 0.06], [W / 2 + 0.03, 0, 0.06], [-W / 2 - 0.03, 0, -H], [W / 2 + 0.03, 0, -H], [-W / 2, 0.24, -H], [W / 2, 0.24, -H]].map(p => new THREE.Vector3(...p));
    let target = new THREE.Vector3(0, 0, -H * 0.5), dist = 1.5;
    for (let it = 0; it < 3; it++) {
      let lo = 0.3, hi = 6; for (let k = 0; k < 24; k++) { const d = (lo + hi) / 2; this.placeCam(target, pitch, d); const ok = pts.every(p => { const q = p.clone().project(cam); return Math.abs(q.x) < 0.97 && Math.abs(q.y) < 0.95 && q.z < 1; }); if (ok) hi = d; else lo = d; }
      dist = hi; this.placeCam(target, pitch, dist);
      let y0 = 9, y1 = -9; for (const p of pts) { const q = p.clone().project(cam); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
      const off = (y0 + y1) / 2; target.z += off * H * 0.45;
    }
    this.camBase = { target, pitch, dist };
  }
  placeCam(target, pitch, d) { const c = this.camera; c.position.set(target.x, target.y + Math.sin(pitch) * d, target.z + Math.cos(pitch) * d); c.lookAt(target); c.updateMatrixWorld(); }
  toggleCam() { this.camMode = (this.camMode + 1) % 2; localStorage.setItem('sbl-cam', this.camMode); this.fitCamera(); }
  kick(x, y) { this.shakeV.x += x * 0.6; this.shakeV.z += y * 0.6; }
  flash(id) { const b = this.bumpers && this.bumpers.find(b => b.c.id === id); if (b) b.f = 1; }
  flasher(i, v = 1) { if (i === 'all') { for (const f of this.flashers) f.v = Math.max(f.v, v); return; } const f = this.flashers[i % this.flashers.length]; if (f) f.v = Math.max(f.v, v); }
  frame(dt, game, o = {}) {
    const w = this.w, T = this.T, P = this.P; if (!w) return; this.frameN++;
    const darkGoal = o.dark ? 0.08 : (game && game.st && game.st.dark) ? 0.35 : 1; this.lights += (darkGoal - this.lights) * Math.min(1, dt * 4);
    let L = this.lights; if (game && game.st && game.st.dark && Math.random() < dt * 0.25) this.storm = 1; if (this.storm > 0) { L += this.storm * 1.2; this.storm = Math.max(0, this.storm - dt * 3); }
    this.ambient.intensity = 1.1 * L; this.key.intensity = 2.4 * L; for (const g of this.gi) g.intensity = 0.06 * L;
    // lamps
    const lampV = game ? game.lamps : null, tAtt = performance.now() / 1000;
    for (const lp of this.lamps) { let v = 0; if (lampV) for (const id of lp.ids) v = Math.max(v, lampV[id] || 0); else v = (Math.sin(tAtt * 3 + lp.l.x * 20 + lp.l.y * 9) > 0.3) ? 1 : 0.1; // attract chase
      lp.v += (v - lp.v) * Math.min(1, dt * 30); const k = Math.min(1, lp.v) * Math.max(0.12, Math.min(1, L)); lp.m.opacity = 0.05 + 0.95 * k; lp.sp.material.opacity = 0.75 * k * k; }
    // bumpers
    for (const b of this.bumpers) { if (b.c.flash) { b.f = 1; b.c.flash = 0; } b.f = Math.max(0, b.f - dt * 6); b.ring.position.y = 0.012 - b.f * 0.006; b.capM.emissiveIntensity = (0.35 + b.f * 2.5) * Math.max(0.3, L); b.sp.material.opacity = b.f * 0.9; }
    for (const s of this.slings) { if (s.seg.flash) { s.f = 1; s.seg.flash = 0; } s.f = Math.max(0, (s.f || 0) - dt * 6); s.mat.emissiveIntensity = (0.25 + s.f * 2) * Math.max(0.3, L); }
    for (const d of this.drops) { const goal = d.s.on === false ? -0.014 : 0.011; d.y += (goal - d.y) * Math.min(1, dt * (goal < d.y ? 40 : 14)); d.m.position.y = d.y; d.m.visible = d.y > -0.012; }
    for (const t of this.targets) { if (t.s.wob) { t.w = 1; t.s.wob = 0; } t.w = Math.max(0, (t.w || 0) - dt * 4); t.m.rotation.x = Math.sin(performance.now() / 25) * 0.25 * t.w; if (t.ghost) t.m.visible = t.s.on !== false; }
    for (const s of this.spinners) s.piv.rotation.x = s.l.ang || 0;
    for (const f of this.flips) f.g.rotation.y = f.f.a;
    const pl = w.plunger; this.plunger.position.z = -0.0 + (pl.pull || 0) * 0.032;
    for (const f of this.flashers) { f.v = Math.max(0, f.v - dt * 3.2); f.m.emissiveIntensity = 0.15 + f.v * 6; f.l.intensity = f.v * 0.5; f.sp.material.opacity = f.v * 0.9; }
    if (this.magnetMesh) this.magnetMesh.d.material.emissive = new THREE.Color(this.magnetMesh.mg.on ? '#3060ff' : '#000');
    // toys
    const tt = performance.now() / 1000;
    if (this.toys.trex) animTrex(this.toys.trex, game, w, tt, dt, P);
    if (this.toys.ghost) animGhost(this.toys.ghost, T.segs.find(x => x.id === 'ghost'), tt, dt);
    if (this.toys.ship) animShip(this.toys.ship, lampV, tt, dt);
    // balls
    const bl = w.balls; for (let i = 0; i < this.balls.length; i++) { const B = this.balls[i], b = bl[i];
      if (!b) { B.mesh.visible = B.sh.visible = false; B.hl.material.opacity = 0; continue; }
      const z = b.z || 0; B.mesh.visible = true; B.mesh.position.copy(P(b.x, b.y, BALL_R + z)); B.sh.visible = true; B.sh.position.copy(P(b.x + 0.004, b.y - 0.006, 0.0006 + (z > 0.005 ? z : 0))); B.sh.material.opacity = z > 0.005 ? 0.5 : 1;
      if (z > 0.005 && b.rail) { /* shadow on the ramp floor */ B.sh.position.y = z + 0.0006; }
      B.hl.position.copy(B.mesh.position); B.hl.material.opacity = (o.dark ? 0.35 : 0) + (1 - Math.min(1, L)) * 0.2; B.hl.scale.set(0.06, 0.06, 1);
    }
    // camera + shake
    this.shakeV.multiplyScalar(Math.pow(0.0005, dt)); this.shake.addScaledVector(this.shakeV, dt * 60); this.shake.multiplyScalar(Math.pow(0.002, dt));
    const cb = this.camBase; if (cb) { this.placeCam(cb.target, cb.pitch, cb.dist); this.camera.position.x += this.shake.x * 0.02; this.camera.position.z += this.shake.z * 0.02; }
    // live reflections
    if (this.tier === 2 && bl[0] && this.frameN % 2 === 0) { for (const B of this.balls) B.mesh.visible = false; this.cubeCam.position.copy(P(bl[0].x, bl[0].y, BALL_R + (bl[0].z || 0))); this.cubeCam.update(this.r, this.scene); for (let i = 0; i < bl.length && i < this.balls.length; i++) this.balls[i].mesh.visible = true; }
    this.r.render(this.scene, this.camera);
    // auto quality: drop a tier when frames are slow
    const F = this.fps; F.acc += dt; F.n++; if (F.acc > 2.5) { const fps = F.n / F.acc; F.acc = 0; F.n = 0; this.lastFps = fps; if (this.auto !== false && fps < 42 && this.tier > 0) { F.low++; if (F.low >= 2) { F.low = 0; this.setTier(this.tier - 1); } } else F.low = 0; }
  }
}
/* ------------------------------------------------------------ shapes */
function shapePath(c, shape, s) { c.beginPath(); if (shape === 'circle') c.arc(0, 0, s / 2, 0, 7); else if (shape === 'arrow') { c.moveTo(s * 0.62, 0); c.lineTo(-s * 0.4, s * 0.42); c.lineTo(-s * 0.2, 0); c.lineTo(-s * 0.4, -s * 0.42); c.closePath(); } else if (shape === 'tri') { c.moveTo(0, -s * 0.55); c.lineTo(s * 0.55, s * 0.4); c.lineTo(-s * 0.55, s * 0.4); c.closePath(); } else if (shape === 'star') { for (let i = 0; i < 10; i++) { const r = i % 2 ? s * 0.24 : s * 0.55, a = i / 10 * Math.PI * 2 - Math.PI / 2; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); } else c.rect(-s / 2, -s / 2, s, s); }
function shapeTHREE(p, shape, s) { // same shapes in physics orientation (y up the table)
  if (shape === 'circle') { p.absarc(0, 0, s / 2, 0, Math.PI * 2, false); return; }
  const pts = shape === 'arrow' ? [[s * 0.62, 0], [-s * 0.4, s * 0.42], [-s * 0.2, 0], [-s * 0.4, -s * 0.42]] : shape === 'tri' ? [[0, s * 0.55], [-s * 0.55, -s * 0.4], [s * 0.55, -s * 0.4]] : shape === 'star' ? Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? s * 0.24 : s * 0.55, a = i / 10 * Math.PI * 2 + Math.PI / 2; return [Math.cos(a) * r, Math.sin(a) * r]; }) : [[-s / 2, -s / 2], [s / 2, -s / 2], [s / 2, s / 2], [-s / 2, s / 2]];
  p.moveTo(...pts[0]); for (const q of pts.slice(1)) p.lineTo(...q); p.closePath();
}
function flipperShape(p, len, r1, r2) { const a = Math.asin((r1 - r2) / len); p.absarc(0, 0, r1, Math.PI / 2 + a, Math.PI * 1.5 - a, false); p.absarc(len, 0, r2, -Math.PI / 2 - a, Math.PI / 2 + a, false); p.closePath(); }
// NOTE: flipper shapes are built in physics orientation; after rotateX(-90deg) a group rotation.y = a points the tip at angle a.
function hexA(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; }
function labelTex(label, color) { const c = document.createElement('canvas'); c.width = 64; c.height = 32; const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, 0, 32); g.addColorStop(0, '#fff'); g.addColorStop(0.15, color); g.addColorStop(1, color); x.fillStyle = g; x.fillRect(0, 0, 64, 32); x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(0, 26, 64, 6); if (label) { x.font = '900 20px Arial Black, Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#111'; x.fillText(label, 32, 16); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
/* ------------------------------------------------------------ toys */
function makeTrex(root, at, R) {
  const g = new THREE.Group(); g.position.copy(at); root.add(g);
  const skin = new THREE.MeshStandardMaterial({ color: '#5a6b2e', roughness: 0.7, metalness: 0.05 }); const belly = new THREE.MeshStandardMaterial({ color: '#a8a060', roughness: 0.8 }); const tooth = new THREE.MeshStandardMaterial({ color: '#f4f0e0', roughness: 0.4 });
  const eye = new THREE.MeshStandardMaterial({ color: '#ffcc00', emissive: '#ffaa00', emissiveIntensity: 1.5 }); R.mats.push(skin, belly, tooth, eye);
  const s = 1.0, add = (geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, par = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; par.add(m); return m; };
  add(new THREE.SphereGeometry(0.03, 18, 14), skin, 0, 0.075, -0.03, 1.0, 0.9, 1.5); // body
  add(new THREE.SphereGeometry(0.02, 14, 10), belly, 0, 0.068, -0.005, 0.9, 1.0, 0.8);
  const tail = add(new THREE.ConeGeometry(0.018, 0.11, 12), skin, 0, 0.07, -0.1); tail.rotation.x = -Math.PI / 2 - 0.25;
  for (const sx of [-1, 1]) { const th = add(new THREE.SphereGeometry(0.014, 10, 8), skin, sx * 0.022, 0.055, -0.03, 1, 1.5, 1.2); const leg = add(new THREE.CylinderGeometry(0.006, 0.008, 0.045, 8), skin, sx * 0.024, 0.024, -0.025); add(new THREE.BoxGeometry(0.016, 0.006, 0.022), skin, sx * 0.024, 0.003, -0.018); const arm = add(new THREE.CylinderGeometry(0.0025, 0.002, 0.018, 6), skin, sx * 0.014, 0.08, 0.01); arm.rotation.x = 0.9; }
  const neck = new THREE.Group(); neck.position.set(0, 0.095, 0.0); g.add(neck);
  add(new THREE.SphereGeometry(0.016, 12, 10), skin, 0, 0.0, 0.0, 1, 1.1, 1.2, neck);
  const head = new THREE.Group(); head.position.set(0, 0.018, 0.012); neck.add(head);
  add(new THREE.BoxGeometry(0.03, 0.022, 0.05), skin, 0, 0.006, 0.02, 1, 1, 1, head); add(new THREE.SphereGeometry(0.016, 12, 10), skin, 0, 0.01, 0.0, 1.05, 0.9, 1.1, head);
  for (const sx of [-1, 1]) { add(new THREE.SphereGeometry(0.0035, 8, 6), eye, sx * 0.0135, 0.016, 0.012, 1, 1, 1, head); for (let k = 0; k < 4; k++) { const t = add(new THREE.ConeGeometry(0.0018, 0.006, 5), tooth, sx * 0.012, -0.007, 0.034 - k * 0.008, 1, 1, 1, head); t.rotation.x = Math.PI; } }
  const jaw = new THREE.Group(); jaw.position.set(0, -0.004, 0.0); head.add(jaw);
  add(new THREE.BoxGeometry(0.026, 0.008, 0.046), skin, 0, -0.006, 0.02, 1, 1, 1, jaw); for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) add(new THREE.ConeGeometry(0.0016, 0.005, 5), tooth, sx * 0.01, -0.0, 0.034 - k * 0.009, 1, 1, 1, jaw);
  g.scale.setScalar(s); return { g, neck, head, jaw, roar: 0 };
}
function animTrex(t, game, w, tt, dt, P) {
  const roarAt = game && game.st ? game.st.roar : -9, since = game ? game.t - roarAt : 9; const open = since < 1.4 ? Math.sin(Math.min(1, since / 1.4) * Math.PI) : 0.05 + 0.05 * Math.sin(tt * 1.3);
  t.jaw.rotation.x = open * 0.7; t.head.rotation.x = -open * 0.35;
  const b = w.balls[0]; const look = b ? Math.max(-0.7, Math.min(0.7, (b.x - (t.g.position.x + w.W / 2)) * 4)) : Math.sin(tt * 0.5) * 0.4; t.neck.rotation.y += (look - t.neck.rotation.y) * Math.min(1, dt * 3);
  t.g.position.y = since < 1.4 ? Math.sin(since * 30) * 0.0015 : 0;
}
function makeGhost(root, at, R) {
  const g = new THREE.Group(); g.position.copy(at); root.add(g);
  const prof = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI / 2; prof.push(new THREE.Vector2(Math.sin(a) * 0.022, 0.05 + Math.cos(a) * 0.022)); } prof.push(new THREE.Vector2(0.024, 0.02), new THREE.Vector2(0.027, 0.0));
  const mat = new THREE.MeshStandardMaterial({ color: '#d8fff0', emissive: '#7dffc8', emissiveIntensity: 0.8, transparent: true, opacity: 0.7, roughness: 0.3, side: THREE.DoubleSide, depthWrite: false }); R.mats.push(mat);
  const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 24), mat); g.add(body);
  const e = new THREE.MeshBasicMaterial({ color: '#000' }); for (const sx of [-1, 1]) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.004, 8, 6), e); m.position.set(sx * 0.008, 0.055, 0.019); m.scale.set(1, 1.5, 0.5); g.add(m); }
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.005, 8, 6), e); mouth.position.set(0, 0.042, 0.021); mouth.scale.set(1, 1.4, 0.4); g.add(mouth);
  const l = new THREE.PointLight('#7dffc8', 0.05, 0.25, 2); l.position.y = 0.05; g.add(l);
  return { g, mat, l, y: 0.16 };
}
function animGhost(gh, seg, tt, dt) { const down = seg && seg.on !== false; const goal = down ? 0.0 : 0.14; gh.y += (goal - gh.y) * Math.min(1, dt * 2.5); gh.g.position.y = gh.y + Math.sin(tt * 2.2) * 0.004; gh.g.rotation.y = Math.sin(tt * 0.9) * 0.4; gh.mat.opacity = down ? 0.78 : 0.28 + 0.1 * Math.sin(tt * 3); gh.l.intensity = down ? 0.12 : 0.03; }
function makeShip(root, at, R) {
  const g = new THREE.Group(); g.position.copy(at); g.position.y = 0.11; root.add(g);
  const prof = [new THREE.Vector2(0, -0.006), new THREE.Vector2(0.03, -0.002), new THREE.Vector2(0.034, 0), new THREE.Vector2(0.03, 0.003), new THREE.Vector2(0.012, 0.006), new THREE.Vector2(0, 0.007)];
  const hull = new THREE.Mesh(new THREE.LatheGeometry(prof, 32), new THREE.MeshStandardMaterial({ color: '#c8d0e0', metalness: 1, roughness: 0.2 })); hull.castShadow = true; g.add(hull);
  const domeM = new THREE.MeshStandardMaterial({ color: '#28e0ff', emissive: '#28e0ff', emissiveIntensity: 0.8, transparent: true, opacity: 0.8 }); const dome = new THREE.Mesh(new THREE.SphereGeometry(0.011, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), domeM); dome.position.y = 0.005; g.add(dome);
  const lights = []; for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.0022, 6, 4), new THREE.MeshBasicMaterial({ color: i % 2 ? '#ff3fd0' : '#ffb000', toneMapped: false })); const a = i / 10 * Math.PI * 2; m.position.set(Math.cos(a) * 0.031, 0.0005, Math.sin(a) * 0.031); g.add(m); lights.push(m); }
  const beamM = new THREE.MeshBasicMaterial({ color: '#ff3fd0', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }); const beam = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.105, 24, 1, true), beamM); beam.position.y = -0.055; g.add(beam);
  R.mats.push(hull.material, domeM, beamM); return { g, lights, beamM, domeM };
}
function animShip(s, lamps, tt, dt) { const lit = lamps && lamps.A_hyper > 0.5; s.g.rotation.y += dt * (lit ? 5 : 1.2); s.g.position.y = 0.11 + Math.sin(tt * 1.7) * 0.005; s.beamM.opacity = lit ? 0.18 + 0.08 * Math.sin(tt * 20) : 0; s.lights.forEach((m, i) => m.visible = (Math.floor(tt * 8) + i) % 3 !== 0); }
/* ------------------------------------------------------------ painted art */
function paintArt(id, c, cw, ch, X, Y, S, T, th) {
  const W = T.W, H = T.H, r = seeded(id.length * 977 + 13);
  const bg = c.createLinearGradient(0, 0, 0, ch); bg.addColorStop(0, shade(th.base, 1.6)); bg.addColorStop(0.55, th.base); bg.addColorStop(1, shade(th.base, 0.6)); c.fillStyle = bg; c.fillRect(0, 0, cw, ch);
  if (id === 'nova') {
    for (let i = 0; i < 3; i++) { const g = c.createRadialGradient(X(r() * W), Y(0.3 + r() * 0.7), 0, X(r() * W), Y(0.3 + r() * 0.7), S(0.25 + r() * 0.2)); g.addColorStop(0, hexA(i % 2 ? th.a2 : th.a1, 0.22)); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, cw, ch); }
    for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(255,255,255,${0.2 + r() * 0.8})`; const s = r() < 0.05 ? 3 : 1.4; c.fillRect(r() * cw, r() * ch, s, s); }
    // big sun behind the centre inserts
    const sx = X(T.F.cx), sy = Y(0.37); const sg = c.createRadialGradient(sx, sy, 0, sx, sy, S(0.17)); sg.addColorStop(0, 'rgba(255,200,80,0.55)'); sg.addColorStop(0.5, 'rgba(255,90,40,0.25)'); sg.addColorStop(1, 'rgba(255,40,120,0)'); c.fillStyle = sg; c.beginPath(); c.arc(sx, sy, S(0.17), 0, 7); c.fill();
    // ringed planet upper-left, small moon right
    planet(c, X(0.1), Y(0.9), S(0.05), '#3b6cff', '#9bd4ff', true); planet(c, X(0.42), Y(0.66), S(0.022), '#ff5a8a', '#ffd0e0', false);
    // neon perspective grid in the lower playfield
    c.strokeStyle = hexA(th.a2, 0.35); c.lineWidth = S(0.0015); const hy = Y(0.3); for (let i = -12; i <= 12; i++) { c.beginPath(); c.moveTo(X(T.F.cx) + i * S(0.004), hy); c.lineTo(X(T.F.cx) + i * S(0.06), ch); c.stroke(); } for (let k = 0; k < 9; k++) { const y = hy + (ch - hy) * Math.pow(k / 9, 1.8); c.beginPath(); c.moveTo(0, y); c.lineTo(cw, y); c.stroke(); }
    // comet streaks
    for (let i = 0; i < 6; i++) { const x0 = r() * cw, y0 = r() * ch * 0.6, L = S(0.06 + r() * 0.08); const g = c.createLinearGradient(x0, y0, x0 - L, y0 + L * 0.4); g.addColorStop(0, 'rgba(255,255,255,0.8)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.strokeStyle = g; c.lineWidth = S(0.002); c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 - L, y0 + L * 0.4); c.stroke(); }
  } else if (id === 'manor') {
    // moon + clouds
    const mx = X(T.F.cx), my = Y(0.86); const mg = c.createRadialGradient(mx, my, S(0.02), mx, my, S(0.2)); mg.addColorStop(0, 'rgba(230,240,255,0.5)'); mg.addColorStop(1, 'rgba(120,80,200,0)'); c.fillStyle = mg; c.fillRect(0, 0, cw, ch);
    c.fillStyle = '#e8f0ff'; c.beginPath(); c.arc(mx, my, S(0.075), 0, 7); c.fill(); c.fillStyle = 'rgba(160,170,200,0.35)'; for (let i = 0; i < 7; i++) { c.beginPath(); c.arc(mx + (r() - 0.5) * S(0.1), my + (r() - 0.5) * S(0.1), S(0.008 + r() * 0.014), 0, 7); c.fill(); }
    // manor silhouette
    c.fillStyle = '#07030b'; const base = Y(0.62); c.beginPath(); c.moveTo(X(0.05), base); const pts = [[0.05, 0.7], [0.1, 0.7], [0.1, 0.78], [0.13, 0.84], [0.16, 0.78], [0.16, 0.73], [0.24, 0.73], [0.3, 0.8], [0.36, 0.73], [0.44, 0.73], [0.44, 0.79], [0.47, 0.86], [0.5, 0.79], [0.5, 0.7], [0.55, 0.7], [0.55, 0.62]]; for (const [x, y] of pts) c.lineTo(X(x), Y(y)); c.closePath(); c.fill();
    for (let i = 0; i < 26; i++) { const x = 0.07 + r() * 0.46, y = 0.64 + r() * 0.08; c.fillStyle = r() < 0.6 ? 'rgba(255,200,80,0.85)' : 'rgba(140,255,120,0.6)'; c.fillRect(X(x), Y(y), S(0.007), S(0.011)); }
    // checker hallway floor in perspective behind the inserts
    const vx = X(T.F.cx), vy = Y(0.5); for (let k = 0; k < 10; k++) for (let j = -8; j < 8; j++) { const y0 = vy + (Y(0.2) - vy) * Math.pow(k / 10, 1.6), y1 = vy + (Y(0.2) - vy) * Math.pow((k + 1) / 10, 1.6); const sp = (y) => (y - vy) / (Y(0.2) - vy); const xa = (j, y) => vx + j * S(0.05) * sp(y); if ((k + j) % 2) continue; c.fillStyle = 'rgba(180,120,255,0.12)'; c.beginPath(); c.moveTo(xa(j, y0), y0); c.lineTo(xa(j + 1, y0), y0); c.lineTo(xa(j + 1, y1), y1); c.lineTo(xa(j, y1), y1); c.fill(); }
    // graves + bats + webs + green mist
    c.fillStyle = '#0a0410'; for (let i = 0; i < 9; i++) { const x = X(0.03 + r() * 0.52), y = Y(0.33 + r() * 0.06), w = S(0.018), h = S(0.03); c.beginPath(); c.moveTo(x - w / 2, y); c.lineTo(x - w / 2, y - h * 0.6); c.arc(x, y - h * 0.6, w / 2, Math.PI, 0); c.lineTo(x + w / 2, y); c.fill(); }
    for (let i = 0; i < 12; i++) bat(c, r() * cw, Y(0.8 + r() * 0.2), S(0.012 + r() * 0.01));
    const mist = c.createLinearGradient(0, Y(0.42), 0, Y(0.28)); mist.addColorStop(0, 'rgba(140,255,120,0)'); mist.addColorStop(1, 'rgba(140,255,120,0.12)'); c.fillStyle = mist; c.fillRect(0, Y(0.42), cw, Y(0.28) - Y(0.42));
    web(c, 0, Y(H), S(0.12)); web(c, cw, Y(H), S(0.12), -1);
  } else {
    // volcano + lava sky
    const sky = c.createLinearGradient(0, 0, 0, Y(0.7)); sky.addColorStop(0, 'rgba(255,90,20,0.35)'); sky.addColorStop(1, 'rgba(255,90,20,0)'); c.fillStyle = sky; c.fillRect(0, 0, cw, Y(0.7));
    c.fillStyle = '#1a0c06'; c.beginPath(); c.moveTo(X(0.08), Y(0.72)); c.lineTo(X(0.24), Y(0.95)); c.lineTo(X(0.33), Y(0.95)); c.lineTo(X(0.5), Y(0.72)); c.fill();
    c.fillStyle = 'rgba(255,120,20,0.9)'; c.beginPath(); c.moveTo(X(0.25), Y(0.95)); c.lineTo(X(0.32), Y(0.95)); c.lineTo(X(0.3), Y(0.9)); c.lineTo(X(0.27), Y(0.87)); c.fill();
    // jungle leaves
    for (let i = 0; i < 26; i++) leaf(c, r() < 0.5 ? r() * S(0.12) : cw - r() * S(0.12), r() * ch, S(0.05 + r() * 0.06), r() * 6.28, `rgba(${20 + r() * 40 | 0},${90 + r() * 80 | 0},${30 + r() * 30 | 0},0.75)`);
    // park badge behind inserts
    const bx = X(T.F.cx), by = Y(0.375), br = S(0.095); c.fillStyle = 'rgba(0,0,0,0.45)'; c.beginPath(); c.arc(bx, by, br * 1.08, 0, 7); c.fill(); const bgd = c.createRadialGradient(bx, by, 0, bx, by, br); bgd.addColorStop(0, 'rgba(255,200,40,0.5)'); bgd.addColorStop(1, 'rgba(220,60,10,0.45)'); c.fillStyle = bgd; c.beginPath(); c.arc(bx, by, br, 0, 7); c.fill(); c.lineWidth = S(0.006); c.strokeStyle = 'rgba(255,230,120,0.7)'; c.stroke();
    // electric fence across the lower playfield
    c.strokeStyle = 'rgba(200,200,200,0.35)'; c.lineWidth = S(0.0015); for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(0, Y(0.36 + k * 0.012)); c.lineTo(cw, Y(0.36 + k * 0.012)); c.stroke(); } c.fillStyle = 'rgba(90,70,50,0.6)'; for (let x = 0.02; x < W; x += 0.06) c.fillRect(X(x), Y(0.4), S(0.006), S(0.05));
    // three-toed footprints up the middle
    for (let i = 0; i < 8; i++) foot(c, X(T.F.cx + (i % 2 ? 0.03 : -0.03)), Y(0.47 + i * 0.03), S(0.016), 'rgba(0,0,0,0.3)');
  }
  // vignette
  const v = c.createRadialGradient(cw / 2, ch / 2, ch * 0.3, cw / 2, ch / 2, ch * 0.75); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.45)'); c.fillStyle = v; c.fillRect(0, 0, cw, ch);
}
function shade(hex, k) { const n = parseInt(hex.slice(1), 16); const f = v => Math.max(0, Math.min(255, Math.round(v * k))); return `rgb(${f(n >> 16 & 255)},${f(n >> 8 & 255)},${f(n & 255)})`; }
function planet(c, x, y, r, c1, c2, ring) { const g = c.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r); g.addColorStop(0, c2); g.addColorStop(1, c1); if (ring) { c.strokeStyle = 'rgba(255,220,160,0.6)'; c.lineWidth = r * 0.12; c.beginPath(); c.ellipse(x, y, r * 1.9, r * 0.45, -0.3, Math.PI, Math.PI * 2); c.stroke(); } c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); if (ring) { c.beginPath(); c.ellipse(x, y, r * 1.9, r * 0.45, -0.3, 0, Math.PI); c.stroke(); } }
function bat(c, x, y, s) { c.fillStyle = '#05020a'; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x - s * 0.6, y - s * 0.6, x - s * 1.4, y - s * 0.2); c.quadraticCurveTo(x - s * 0.9, y, x - s * 1.0, y + s * 0.3); c.quadraticCurveTo(x - s * 0.5, y + s * 0.05, x, y + s * 0.35); c.quadraticCurveTo(x + s * 0.5, y + s * 0.05, x + s * 1.0, y + s * 0.3); c.quadraticCurveTo(x + s * 0.9, y, x + s * 1.4, y - s * 0.2); c.quadraticCurveTo(x + s * 0.6, y - s * 0.6, x, y); c.fill(); }
function web(c, x, y, s, d = 1) { c.strokeStyle = 'rgba(220,220,255,0.25)'; c.lineWidth = 1.5; for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI / 2; c.beginPath(); c.moveTo(x, y); c.lineTo(x + d * Math.cos(a) * s, y + Math.sin(a) * s); c.stroke(); } for (let k = 1; k <= 5; k++) { c.beginPath(); for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI / 2, rr = s * k / 5; c.lineTo(x + d * Math.cos(a) * rr, y + Math.sin(a) * rr); } c.stroke(); } }
function leaf(c, x, y, s, a, col) { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = col; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(s * 0.5, -s * 0.35, s, 0); c.quadraticCurveTo(s * 0.5, s * 0.35, 0, 0); c.fill(); c.strokeStyle = 'rgba(0,0,0,0.3)'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 0); c.lineTo(s, 0); c.stroke(); c.restore(); }
function foot(c, x, y, s, col) { c.fillStyle = col; c.beginPath(); c.ellipse(x, y + s * 0.3, s * 0.35, s * 0.4, 0, 0, 7); c.fill(); for (const a of [-0.5, 0, 0.5]) { c.beginPath(); c.ellipse(x + Math.sin(a) * s * 0.7, y - Math.cos(a) * s * 0.5, s * 0.14, s * 0.4, a, 0, 7); c.fill(); } }
function apronTex(id, th, W) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * 0.12 / W); const x = c.getContext('2d'); const h = c.height;
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, shade(th.cab, 2.2)); g.addColorStop(1, shade(th.cab, 0.9)); x.fillStyle = g; x.fillRect(0, 0, 1024, h);
  x.save();
  x.font = `900 ${Math.round(h * 0.2)}px "Arial Black", Impact, Arial`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = th.a1; x.shadowColor = th.a1; x.shadowBlur = 12; x.fillText(th.name, 512, h * 0.32); x.shadowBlur = 0;
  x.font = `700 ${Math.round(h * 0.075)}px Arial`; x.fillStyle = 'rgba(255,255,255,0.75)'; x.fillText('SILVERBALL LEGENDS  \u2022  ' + th.year + ' EDITION', 512, h * 0.55);
  x.fillStyle = 'rgba(255,255,255,0.12)'; x.fillRect(40, h * 0.12, 200, h * 0.6); x.fillRect(1024 - 240, h * 0.12, 200, h * 0.6); x.fillStyle = 'rgba(255,255,255,0.7)'; x.font = `700 ${Math.round(h * 0.055)}px Arial`;
  ['3 BALLS PER GAME', 'MATCH = EXTRA CREDIT', 'TILT ENDS THE BALL'].forEach((t, i) => x.fillText(t, 140, h * (0.25 + i * 0.16))); ['SKILL SHOT ON PLUNGE', 'COMPLETE ALL MODES', 'FOR WIZARD MODE'].forEach((t, i) => x.fillText(t, 1024 - 140, h * (0.25 + i * 0.16)));
  x.restore(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function drawBackglass(c, id, w, h) {
  const th = THEME[id], x = c; const r = seeded(id.length * 31 + 7);
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, shade(th.base, 2.4)); g.addColorStop(1, shade(th.base, 0.5)); x.fillStyle = g; x.fillRect(0, 0, w, h);
  if (id === 'nova') { for (let i = 0; i < 300; i++) { x.fillStyle = `rgba(255,255,255,${r()})`; x.fillRect(r() * w, r() * h, 1.5, 1.5); } planet(x, w * 0.75, h * 0.3, h * 0.14, '#3b6cff', '#9bd4ff', true); planet(x, w * 0.2, h * 0.7, h * 0.08, '#ff5a8a', '#ffd0e0', false); }
  else if (id === 'manor') { x.fillStyle = '#e8f0ff'; x.beginPath(); x.arc(w * 0.7, h * 0.3, h * 0.16, 0, 7); x.fill(); x.fillStyle = '#05020a'; x.beginPath(); x.moveTo(0, h); x.lineTo(0, h * 0.6); x.lineTo(w * 0.15, h * 0.6); x.lineTo(w * 0.22, h * 0.4); x.lineTo(w * 0.29, h * 0.6); x.lineTo(w * 0.55, h * 0.6); x.lineTo(w * 0.62, h * 0.45); x.lineTo(w * 0.69, h * 0.6); x.lineTo(w, h * 0.6); x.lineTo(w, h); x.fill(); for (let i = 0; i < 20; i++) { x.fillStyle = 'rgba(255,200,80,0.9)'; x.fillRect(r() * w, h * (0.65 + r() * 0.25), 6, 9); } for (let i = 0; i < 8; i++) bat(x, r() * w, r() * h * 0.5, 8 + r() * 8); }
  else { x.fillStyle = '#1a0c06'; x.beginPath(); x.moveTo(w * 0.1, h); x.lineTo(w * 0.4, h * 0.35); x.lineTo(w * 0.55, h * 0.35); x.lineTo(w * 0.9, h); x.fill(); x.fillStyle = 'rgba(255,120,20,0.9)'; x.beginPath(); x.moveTo(w * 0.42, h * 0.35); x.lineTo(w * 0.53, h * 0.35); x.lineTo(w * 0.5, h * 0.48); x.fill(); for (let i = 0; i < 18; i++) leaf(x, r() < 0.5 ? r() * w * 0.2 : w - r() * w * 0.2, r() * h, 30 + r() * 40, r() * 6.28, `rgba(30,${120 + r() * 80 | 0},40,0.8)`); }
  x.textAlign = 'center'; x.textBaseline = 'middle'; const fs = Math.min(w / (th.name.length * 0.62), h * 0.2); x.font = `900 ${fs}px "Arial Black", Impact, Arial`; x.lineWidth = fs * 0.12; x.strokeStyle = '#000'; x.strokeText(th.name, w / 2, h * 0.5); x.fillStyle = th.a1; x.shadowColor = th.a1; x.shadowBlur = fs * 0.4; x.fillText(th.name, w / 2, h * 0.5); x.shadowBlur = 0;
  x.font = `700 ${fs * 0.3}px Arial`; x.fillStyle = '#fff'; x.fillText(th.year + ' \u2022 SILVERBALL LEGENDS', w / 2, h * 0.5 + fs * 0.75);
}
function backboardTex(id, th, W) { const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * 0.26 / (W + 0.06)); drawBackglass(c.getContext('2d'), id, c.width, c.height); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
