/* ==========================================================================
   RILEY'S SOCCER — world.js   the live 3D stadium: striped pitch with painted
   lines, goals with rippling nets, LED boards, tiered stands packed with an
   animated crowd (jumps, groans, Mexican waves), floodlights, sky per round,
   the pink-and-black ball, cartoon kids, power-up orbs, confetti, fireworks,
   shot trails, and the broadcast / replay / celebration cameras.
   ========================================================================== */
import * as THREE from '../vendor/three/three.module.min.js';
import { EffectComposer } from '../vendor/three/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/three/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/three/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/three/postprocessing/OutputPass.js';
import { Runner3D, LOOKS, canvasTex, star } from './models.js';
import { P, ROSTER, ITEMS } from './sim.js';

// team kits: Riley's Pink Comets vs Jaxon's Red Rockets
Object.assign(LOOKS.ava,   { jersey: 'solid', c1: '#e0247f', c2: '#ffffff', shorts: '#1c2459', shortsTrim: '#ff7cc4', sock: '#ffffff' });
Object.assign(LOOKS.sofia, { jersey: 'solid', c1: '#e0247f', c2: '#ffffff', shorts: '#1c2459', shortsTrim: '#ff7cc4', sock: '#ffffff' });
Object.assign(LOOKS.maya,  { jersey: 'solid', c1: '#ffd400', c2: '#e0247f', shorts: '#1c2459', shortsTrim: '#ffd400', sock: '#ffd400' });
Object.assign(LOOKS.leo,   { jersey: 'solid', c1: '#d71f2b', c2: '#f4f4f4', shorts: '#26272d', shortsTrim: '#e8262e', sock: '#26272d', cleat: '#ffffff' });
Object.assign(LOOKS.theo,  { jersey: 'solid', c1: '#d71f2b', c2: '#f4f4f4', shorts: '#26272d', shortsTrim: '#e8262e', sock: '#26272d', hairStyle: 'short' });
Object.assign(LOOKS.nico,  { jersey: 'solid', c1: '#d71f2b', c2: '#f4f4f4', shorts: '#26272d', shortsTrim: '#e8262e', sock: '#26272d' });

export const THEMES = {
  day:    { top: '#2f7bff', mid: '#7fbfff', bot: '#d9f0ff', sun: 2.6, sunCol: '#fff4e0', hemi: 1.0, fog: '#bcdcff', exp: 1.0, flood: 0.0, stars: false, sunPos: [18, 30, 10] },
  sunset: { top: '#2a1b5e', mid: '#ff6f61', bot: '#ffd29a', sun: 2.0, sunCol: '#ffb070', hemi: 0.75, fog: '#e58a72', exp: 1.05, flood: 0.5, stars: false, sunPos: [-25, 12, -30] },
  night:  { top: '#02040f', mid: '#0b1640', bot: '#24346e', sun: 1.5, sunCol: '#dfe8ff', hemi: 0.45, fog: '#0d1534', exp: 0.95, flood: 1.0, stars: true, sunPos: [10, 32, 14] },
};
const rand = (a, b) => a + Math.random() * (b - a);

function ballMaterial() {
  // truncated-icosahedron panels: 12 black pentagons + 20 pink hexagons, with seams (Voronoi of the 32 face centres)
  const phi = (1 + Math.sqrt(5)) / 2, pts = [];
  for (const a of [-1, 1]) for (const b of [-1, 1]) { pts.push([0, a, b * phi], [a, b * phi, 0], [b * phi, 0, a]); }
  const ico = pts.map(p => new THREE.Vector3(...p).normalize());
  const g = new THREE.IcosahedronGeometry(1, 0); const pos = g.attributes.position, fc = [];
  for (let i = 0; i < pos.count; i += 3) { const v = new THREE.Vector3(); for (let k = 0; k < 3; k++) v.add(new THREE.Vector3().fromBufferAttribute(pos, i + k)); fc.push(v.normalize()); }
  const all = ico.concat(fc.slice(0, 20));
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.38, metalness: 0.0 });
  m.onBeforeCompile = sh => {
    sh.uniforms.uC = { value: all };
    sh.vertexShader = 'varying vec3 vON;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vON = normal;');
    sh.fragmentShader = 'varying vec3 vON; uniform vec3 uC[32];\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 n = normalize(vON); float d1 = -2.0, d2 = -2.0; int i1 = 0;
        for (int i = 0; i < 32; i++) { float d = dot(n, uC[i]); if (d > d1) { d2 = d1; d1 = d; i1 = i; } else if (d > d2) { d2 = d; } }
        vec3 pink = vec3(1.0, 0.18, 0.58); vec3 blk = vec3(0.03, 0.02, 0.04);
        vec3 col = i1 < 12 ? blk : pink;
        float seam = smoothstep(0.0, 0.018, d1 - d2);
        col = mix(vec3(0.25, 0.02, 0.12), col, seam);
        float sheen = 0.0; diffuseColor.rgb = col + sheen; }`);
  };
  return m;
}

export class World {
  constructor(canvas, quality = 'high') {
    this.canvas = canvas; this.quality = quality;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low', powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = quality !== 'low'; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(50, 1, 0.1, 600); this.cam.position.set(0, 30, 50);
    this.camT = new THREE.Vector3(); this.camP = new THREE.Vector3(0, 12, 14); this.camLook = new THREE.Vector3(); this.shake = 0; this.fovKick = 0; this.baseFov = 50;
    this.tmpV = new THREE.Vector3(); this.t = 0; this.excite = 0; this.groanV = 0; this.waveA = -10; this.trailCol = new THREE.Color('#ff4fb0');
    this.build(); this.setQuality(quality); this.resize();
    addEventListener('resize', () => this.resize());
  }
  setQuality(q) {
    this.quality = q; const r = this.renderer; const dpr = Math.min(devicePixelRatio || 1, q === 'high' ? 2 : q === 'med' ? 1.5 : 1);
    r.setPixelRatio(dpr); r.shadowMap.enabled = q !== 'low'; this.sun.castShadow = q !== 'low';
    if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    this.sun.shadow.mapSize.set(q === 'high' ? 2048 : 1024, q === 'high' ? 2048 : 1024);
    this.composer = null;
    if (q === 'high') {
      try { const c = new EffectComposer(r); c.addPass(new RenderPass(this.scene, this.cam)); this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.45, 0.92); c.addPass(this.bloom); c.addPass(new OutputPass()); this.composer = c; } catch (e) { this.composer = null; }
    }
    this.resize();
  }
  resize() {
    const w = innerWidth, h = innerHeight; this.renderer.setSize(w, h, false); this.cam.aspect = w / h; this.portrait = h > w * 1.05;
    this.baseFov = this.portrait ? 64 : 50; this.cam.updateProjectionMatrix(); if (this.composer) this.composer.setSize(w, h);
  }
  build() {
    const S = this.scene;
    // sky dome
    this.skyU = { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, bot: { value: new THREE.Color() } };
    const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: this.skyU,
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top, mid, bot; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0.12 ? mix(mid, top, smoothstep(0.12, 0.7, h)) : mix(bot, mid, smoothstep(-0.05, 0.12, h)); gl_FragColor = vec4(c, 1.0); }' }));
    S.add(sky);
    // stars
    const sg = new THREE.BufferGeometry(), sp = []; for (let i = 0; i < 900; i++) { const a = Math.random() * Math.PI * 2, e = Math.acos(Math.random() * 0.85); sp.push(Math.cos(a) * Math.sin(e) * 380, Math.cos(e) * 380, Math.sin(a) * Math.sin(e) * 380); }
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.4, sizeAttenuation: false, transparent: true, opacity: 0.85 })); S.add(this.stars);
    // lights
    this.hemi = new THREE.HemisphereLight(0xdfefff, 0x335522, 1); S.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xffffff, 2.5); sun.position.set(18, 30, 10); sun.castShadow = true;
    const sc = sun.shadow.camera; sc.left = -26; sc.right = 26; sc.top = 32; sc.bottom = -32; sc.near = 1; sc.far = 90; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; S.add(sun); S.add(sun.target);
    this.floodL = new THREE.PointLight(0xdfe8ff, 0, 120, 1.2); this.floodL.position.set(0, 26, 0); S.add(this.floodL);
    this.buildPitch(); this.buildGoals(); this.buildStands(); this.buildBall(); this.buildKids(); this.buildFx();
  }
  pitchTex() {
    const W = P.HW * 2 + 8, L = P.HL * 2 + 8, ppm = 28;
    return canvasTex('pitch', W * ppm, L * ppm, (g, w, h) => {
      const X = x => (x + W / 2) * ppm, Z = z => (z + L / 2) * ppm;
      for (let i = 0; i < 18; i++) { g.fillStyle = i % 2 ? '#3f9a3a' : '#4bab43'; g.fillRect(0, i * h / 18, w, h / 18 + 1); }
      for (let i = 0; i < 14000; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '20,60,20' : '140,210,110'},${Math.random() * 0.12})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2 + Math.random() * 3); }
      g.strokeStyle = 'rgba(255,255,255,.92)'; g.lineWidth = 0.12 * ppm; g.fillStyle = 'rgba(255,255,255,.92)';
      g.strokeRect(X(-P.HW), Z(-P.HL), P.HW * 2 * ppm, P.HL * 2 * ppm);
      g.beginPath(); g.moveTo(X(-P.HW), Z(0)); g.lineTo(X(P.HW), Z(0)); g.stroke();
      g.beginPath(); g.arc(X(0), Z(0), 3.6 * ppm, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(X(0), Z(0), 0.2 * ppm, 0, Math.PI * 2); g.fill();
      for (const s of [-1, 1]) {
        const gz = s * P.HL; g.strokeRect(X(-P.BOXW / 2), s < 0 ? Z(gz) : Z(gz - P.BOX), P.BOXW * ppm, P.BOX * ppm);
        g.strokeRect(X(-P.GW / 2 - 2), s < 0 ? Z(gz) : Z(gz - 3), (P.GW + 4) * ppm, 3 * ppm);
        g.beginPath(); g.arc(X(0), Z(gz - s * P.SPOT), 0.18 * ppm, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.arc(X(0), Z(gz - s * P.SPOT), 3.6 * ppm, s < 0 ? 0.2 * Math.PI : 1.2 * Math.PI, s < 0 ? 0.8 * Math.PI : 1.8 * Math.PI); g.stroke();
        for (const cx of [-1, 1]) { g.beginPath(); g.arc(X(cx * P.HW), Z(gz), 0.8 * ppm, 0, Math.PI * 2); g.stroke(); }
      }
      // centre logo: a star
      g.fillStyle = 'rgba(255,90,180,.22)'; star(g, X(0), Z(0), 2.6 * ppm, 1.1 * ppm); g.fill();
    });
  }
  buildPitch() {
    const S = this.scene; const W = P.HW * 2 + 8, L = P.HL * 2 + 8;
    const t = this.pitchTex(); t.anisotropy = 8;
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(W, L).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 })); pitch.receiveShadow = true; S.add(pitch);
    const apron = new THREE.Mesh(new THREE.RingGeometry(1, 2, 4).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#2f6b2d', roughness: 1 }));
    const ap = new THREE.Mesh(new THREE.PlaneGeometry(140, 160).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#22502a', roughness: 1 })); ap.position.y = -0.02; ap.receiveShadow = true; S.add(ap);
    // LED boards
    const led = this.ledTex = canvasTex('led', 2048, 64, (g, w, h) => {
      g.fillStyle = '#0a0620'; g.fillRect(0, 0, w, h); const msgs = ["RILEY'S SOCCER", '★ GO RILEY #9 ★', 'TWIN CUP', 'PINK COMETS', 'RED ROCKETS', '★ BEHRAM ARCADE ★', 'JAXON #1 KEEPER'];
      g.font = '900 40px Arial Black, Arial'; g.textBaseline = 'middle'; let x = 20; let i = 0;
      while (x < w) { const m = msgs[i % msgs.length]; g.fillStyle = i % 2 ? '#ff4fb0' : '#ffd23a'; g.fillText(m, x, h / 2 + 2); x += g.measureText(m).width + 70; i++; }
    }); led.wrapS = THREE.RepeatWrapping; led.repeat.set(2, 1);
    const ledM = new THREE.MeshBasicMaterial({ map: led, toneMapped: false });
    const bh = 0.9;
    const addBoard = (len, x, z, ry) => { const m = new THREE.Mesh(new THREE.BoxGeometry(len, bh, 0.15), [ledM, ledM, new THREE.MeshStandardMaterial({ color: '#111' }), new THREE.MeshStandardMaterial({ color: '#111' }), ledM, ledM]); m.position.set(x, bh / 2, z); m.rotation.y = ry; S.add(m); };
    addBoard(P.HL * 2 + 6, -(P.HW + 2.6), 0, Math.PI / 2); addBoard(P.HL * 2 + 6, P.HW + 2.6, 0, -Math.PI / 2);
    for (const s of [-1, 1]) { addBoard(11, -10, s * (P.HL + 3.2), 0); addBoard(11, 10, s * (P.HL + 3.2), 0); }
    // corner flags
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.5, 6), new THREE.MeshStandardMaterial({ color: '#fff' })); pole.position.set(sx * P.HW, 0.75, sz * P.HL); S.add(pole);
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.35), new THREE.MeshStandardMaterial({ color: sz < 0 ? '#d71f2b' : '#ff2fa0', side: THREE.DoubleSide })); fl.position.set(sx * P.HW + 0.25, 1.32, sz * P.HL); S.add(fl); (this.flags || (this.flags = [])).push(fl);
    }
  }
  buildGoals() {
    const S = this.scene; this.nets = [];
    const postM = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3, emissive: '#222' });
    const netT = canvasTex('net', 128, 128, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 5; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * w / 4, 0); g.lineTo(i * w / 4, h); g.stroke(); g.beginPath(); g.moveTo(0, i * h / 4); g.lineTo(w, i * h / 4); g.stroke(); } });
    for (const s of [-1, 1]) {
      const gz = s * P.HL, grp = new THREE.Group(); S.add(grp);
      for (const x of [-P.GW / 2, P.GW / 2]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, P.GH, 12), postM); p.position.set(x, P.GH / 2, gz); p.castShadow = true; grp.add(p);
        const bp = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, P.ND * 1.2, 6), postM); bp.rotation.x = Math.PI / 2 - Math.atan2(P.GH, P.ND) * 0 ; bp.position.set(x, 0.03, gz + s * P.ND / 2); bp.rotation.set(Math.PI / 2, 0, 0); grp.add(bp); }
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, P.GW + 0.14, 12), postM); bar.rotation.z = Math.PI / 2; bar.position.set(0, P.GH, gz); bar.castShadow = true; grp.add(bar);
      const mk = (w, h, sx, sy) => { const t = netT.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(w / 0.5, h / 0.5); t.needsUpdate = true; return new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.8, depthWrite: true }); };
      const backG = new THREE.PlaneGeometry(P.GW, P.GH, 24, 10); const back = new THREE.Mesh(backG, mk(P.GW, P.GH)); back.position.set(0, P.GH / 2, gz + s * P.ND); grp.add(back);
      const topG = new THREE.PlaneGeometry(P.GW, P.ND, 24, 6); const top = new THREE.Mesh(topG, mk(P.GW, P.ND)); top.rotation.x = -Math.PI / 2; top.position.set(0, P.GH, gz + s * P.ND / 2); grp.add(top);
      for (const x of [-1, 1]) { const sd = new THREE.Mesh(new THREE.PlaneGeometry(P.ND, P.GH, 6, 8), mk(P.ND, P.GH)); sd.rotation.y = Math.PI / 2; sd.position.set(x * P.GW / 2, P.GH / 2, gz + s * P.ND / 2); grp.add(sd); }
      this.nets.push({ s, gz, back, top, b0: backG.attributes.position.array.slice(), t0: topG.attributes.position.array.slice(), hits: [] });
    }
  }
  rippleNet(x, y, z, v) { const n = this.nets.find(n => Math.sign(z) === n.s); if (n) n.hits.push({ x, y, t: 0, a: Math.min(0.6, 0.08 + v * 0.03) }); }
  updateNets(dt) {
    for (const n of this.nets) {
      n.hits = n.hits.filter(h => (h.t += dt) < 2.2); if (!n.hits.length && !n.dirty) continue; n.dirty = n.hits.length > 0;
      const pa = n.back.geometry.attributes.position, a = pa.array, b0 = n.b0;
      for (let i = 0; i < a.length; i += 3) { const x = b0[i], y = b0[i + 1] + P.GH / 2; let d = 0; for (const h of n.hits) { const r = Math.hypot(x - h.x, y - h.y); d += h.a * Math.exp(-r * r * 0.9) * Math.cos(h.t * 14 - r * 3) * Math.exp(-h.t * 2.4) + h.a * 0.5 * Math.exp(-r * r * 0.3) * Math.exp(-h.t * 3); } const edge = Math.min(1, (P.GW / 2 - Math.abs(x)) * 2, y * 2, (P.GH - y) * 3); a[i + 2] = b0[i + 2] + d * Math.max(0, edge); }
      pa.needsUpdate = true; n.back.position.z = n.gz + n.s * P.ND; n.back.scale.z = n.s; // displacement pushes outward
      const ta = n.top.geometry.attributes.position, tt = ta.array, t0 = n.t0;
      for (let i = 0; i < tt.length; i += 3) { const x = t0[i]; let d = 0; for (const h of n.hits) { const r = Math.abs(x - h.x); d += h.a * 0.5 * Math.exp(-r * r) * Math.sin(h.t * 12 - r * 3) * Math.exp(-h.t * 3); } tt[i + 2] = t0[i + 2] + d; }
      ta.needsUpdate = true;
    }
  }
  buildStands() {
    const S = this.scene; const seatM = new THREE.MeshStandardMaterial({ color: '#2a2f6a', roughness: 0.9 }), concM = new THREE.MeshStandardMaterial({ color: '#8a8fa8', roughness: 0.95 });
    const fans = []; const tiers = 9, step = 0.9, rise = 0.75;
    const section = (len, cx, cz, ry, start) => {
      const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = ry; S.add(g);
      for (let i = 0; i < tiers; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(len, rise * (i + 1) + 1, step), i % 2 ? seatM : concM); m.position.set(0, (rise * (i + 1) + 1) / 2, start + i * step); m.receiveShadow = true; g.add(m);
        for (let x = -len / 2 + 0.6; x < len / 2 - 0.4; x += 0.62 + Math.random() * 0.25) if (Math.random() < 0.9) { const v = new THREE.Vector3(x, rise * (i + 1) + 1, start + i * step - 0.05); g.updateMatrixWorld(true); v.applyMatrix4(g.matrixWorld); fans.push({ p: v, ry, i }); } }
      const back = new THREE.Mesh(new THREE.BoxGeometry(len + 2, 10, 0.6), concM); back.position.set(0, 5, start + tiers * step + 0.3); g.add(back);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(len + 4, 0.4, tiers * step + 3), new THREE.MeshStandardMaterial({ color: '#d8dbe8', roughness: 0.6 })); roof.position.set(0, 12, start + tiers * step / 2 - 0.6); g.add(roof);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(len + 3, 0.15, 0.3), new THREE.MeshBasicMaterial({ color: '#ff4fb0', toneMapped: false })); strip.position.set(0, 11.75, start - 1.8); g.add(strip);
    };
    // each section's local +z points away from the pitch, so the tiers rise outward
    section(P.HL * 2 + 4, -(P.HW + 4), 0, -Math.PI / 2, 0); section(P.HL * 2 + 4, P.HW + 4, 0, Math.PI / 2, 0);
    section(P.HW * 2 + 4, 0, -(P.HL + 5), Math.PI, 0); section(P.HW * 2 + 4, 0, P.HL + 5, 0, 0);
    // crowd: instanced bodies + heads, animated in the vertex shader
    const n = fans.length; this.fanCount = n;
    const bodyG = new THREE.CapsuleGeometry(0.2, 0.42, 3, 8); bodyG.translate(0, 0.45, 0); const headG = new THREE.SphereGeometry(0.15, 10, 8); headG.translate(0, 0.98, 0);
    const armG = new THREE.CapsuleGeometry(0.05, 0.42, 2, 5); armG.translate(0, 1.15, 0);
    const seed = new Float32Array(n), ang = new Float32Array(n);
    const pal = ['#ff2fa0', '#ff7cc4', '#ffffff', '#ffd23a', '#d71f2b', '#2a2a2e', '#ff2fa0', '#3cf0ff', '#ff5fbf', '#f4f4f4'];
    const skins = ['#f1c4a0', '#e0a882', '#c88a64', '#9a6040', '#6b4028'];
    this.fanU = { uT: { value: 0 }, uEx: { value: 0 }, uWave: { value: -10 }, uGroan: { value: 0 } };
    const mkMat = () => { const m = new THREE.MeshStandardMaterial({ roughness: 0.85 }); m.onBeforeCompile = sh => { Object.assign(sh.uniforms, this.fanU);
      sh.vertexShader = 'attribute float aSeed; attribute float aAng; uniform float uT, uEx, uWave, uGroan;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float ph = uT * (6.0 + aSeed * 4.0) + aSeed * 40.0;
        float jump = max(0.0, sin(ph)) * (0.06 + uEx * 0.55 * step(0.25, fract(aSeed * 7.0)));
        float wd = abs(mod(aAng - uWave + 3.14159, 6.28318) - 3.14159); float wave = exp(-wd * wd * 18.0) * 0.75;
        transformed.y += jump + wave - uGroan * 0.12 * fract(aSeed * 3.0);`); }; return m; };
    const mats = [mkMat(), mkMat(), mkMat()];
    const meshes = [new THREE.InstancedMesh(bodyG, mats[0], n), new THREE.InstancedMesh(headG, mats[1], n), new THREE.InstancedMesh(armG, mats[2], n)];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
    fans.forEach((f, i) => { seed[i] = Math.random(); ang[i] = Math.atan2(f.p.x, f.p.z); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), f.ry + Math.PI);
      m4.compose(f.p, q, new THREE.Vector3(1, 0.9 + Math.random() * 0.25, 1)); meshes.forEach(m => m.setMatrixAt(i, m4));
      meshes[0].setColorAt(i, col.set(pal[Math.floor(Math.random() * pal.length)])); const sk = col.set(skins[Math.floor(Math.random() * skins.length)]); meshes[1].setColorAt(i, sk); meshes[2].setColorAt(i, sk); });
    meshes.forEach(m => { m.geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1)); m.geometry.setAttribute('aAng', new THREE.InstancedBufferAttribute(ang, 1)); m.frustumCulled = false; S.add(m); });
    this.armMesh = meshes[2];
    // floodlight towers
    this.lamps = [];
    const glowT = this.glowTex = canvasTex('glow', 128, 128, (g, w) => { const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * (P.HW + 13), z = sz * (P.HL + 10);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.6, 26, 8), concM); pole.position.set(x, 13, z); S.add(pole);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 0.4), new THREE.MeshBasicMaterial({ color: '#fffbe8', toneMapped: false })); panel.position.set(x, 27, z); panel.lookAt(0, 0, 0); S.add(panel);
      const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowT, color: '#fff6dd', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); gl.scale.set(16, 16, 1); gl.position.set(x, 27, z); S.add(gl); this.lamps.push(gl);
    }
  }
  buildBall() {
    this.BV = P.R * 1.75; const b = this.ballM = new THREE.Mesh(new THREE.IcosahedronGeometry(this.BV, 5), ballMaterial()); b.castShadow = true; this.scene.add(b);
    const sh = this.ballSh = new THREE.Mesh(new THREE.CircleGeometry(0.22, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false })); sh.position.y = 0.015; this.scene.add(sh);
    this.lastBall = new THREE.Vector3();
    // trail
    this.trail = []; const tm = new THREE.SpriteMaterial({ map: null, color: '#ff4fb0', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    for (let i = 0; i < 22; i++) { const s = new THREE.Sprite(tm.clone()); s.visible = false; this.scene.add(s); this.trail.push(s); }
    this.trailPts = [];
  }
  buildKids() {
    this.kids = ROSTER.map((r, i) => {
      const label = r.kid === 'riley' ? 'RILEY' : r.kid === 'jaxon' ? 'JAXON' : null;
      const m = new Runner3D(r.kid, r.kid === 'riley' ? '#ff7cc4' : '#ffd23a', label); this.scene.add(m.root);
      m.root.traverse(o => { if (o.isMesh) o.castShadow = true; });
      if (r.role === 'GK') m.arms.forEach(A => { const h = A.el.children[1]; if (h) { h.material = new THREE.MeshStandardMaterial({ color: r.team === 1 ? '#f4f4f4' : '#ffd400', roughness: 0.5 }); h.scale.setScalar(1.7); } });
      return m;
    });
    // Riley's marker ring + aim reticle
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.68, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff4fb0', transparent: true, opacity: 0.85, toneMapped: false, depthWrite: false })); this.ring.position.y = 0.03; this.scene.add(this.ring);
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.36, 3).rotateX(Math.PI / 2), this.ring.material); this.arrow.position.y = 0.04; this.scene.add(this.arrow);
    this.chargeRing = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.9, 48, 1, 0, 0.01).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd23a', transparent: true, toneMapped: false, depthWrite: false, side: THREE.DoubleSide })); this.chargeRing.position.y = 0.035; this.scene.add(this.chargeRing);
    this.reticle = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.34, 32), new THREE.MeshBasicMaterial({ color: '#ff4fb0', transparent: true, toneMapped: false, depthTest: false, side: THREE.DoubleSide })); this.reticle.visible = false; this.reticle.renderOrder = 20; this.scene.add(this.reticle);
  }
  buildFx() {
    const S = this.scene;
    // confetti
    this.confN = 700; const cg = new THREE.PlaneGeometry(0.12, 0.2); this.conf = new THREE.InstancedMesh(cg, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), this.confN); this.conf.frustumCulled = false;
    this.confP = []; const col = new THREE.Color(), cols = ['#ff2fa0', '#ffd23a', '#ffffff', '#3cf0ff', '#ff7cc4', '#a35bff'];
    for (let i = 0; i < this.confN; i++) { this.confP.push({ x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, r: Math.random() * 6, rs: rand(4, 12), life: 0 }); this.conf.setColorAt(i, col.set(cols[i % cols.length])); }
    S.add(this.conf);
    // sparks pool (sprites)
    this.sparks = []; for (let i = 0; i < 160; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); s.visible = false; S.add(s); this.sparks.push({ s, life: 0 }); }
    // item orbs
    this.orbs = {};
    for (const [k, it] of Object.entries(ITEMS)) {
      const g = new THREE.Group(); const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 2), new THREE.MeshStandardMaterial({ color: it.color, emissive: it.color, emissiveIntensity: 0.9, roughness: 0.2, transparent: true, opacity: 0.9 }));
      const ic = canvasTex('icon-' + k, 128, 128, (c, w) => { c.font = '900 76px Arial Black, Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 10; c.strokeStyle = '#1b0f3a'; const L = { rocket: '🚀', banana: '↪', speed: '⚡', bicycle: '↺' }[k]; c.strokeText(L, 64, 70); c.fillStyle = '#fff'; c.fillText(L, 64, 70); });
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: ic, depthTest: false, transparent: true })); sp.scale.set(0.7, 0.7, 1); sp.renderOrder = 15;
      const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: it.color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); gl.scale.set(2.6, 2.6, 1);
      g.add(core, sp, gl); g.visible = false; S.add(g); this.orbs[k] = g;
    }
  }
  setTheme(name) {
    const T = THEMES[name] || THEMES.day; this.themeName = name;
    this.skyU.top.value.set(T.top); this.skyU.mid.value.set(T.mid); this.skyU.bot.value.set(T.bot);
    this.sun.intensity = T.sun; this.sun.color.set(T.sunCol); this.sun.position.set(...T.sunPos); this.hemi.intensity = T.hemi;
    this.scene.fog = new THREE.Fog(T.fog, 90, 320); this.renderer.toneMappingExposure = T.exp; this.stars.visible = T.stars;
    this.floodL.intensity = T.flood * 90; this.lamps.forEach(l => { l.visible = T.flood > 0.2; l.material.opacity = T.flood; });
    if (this.bloom) this.bloom.strength = name === 'night' ? 0.5 : name === 'sunset' ? 0.4 : 0.25;
  }
  // ---------- fx ----------
  confetti(x, y, z, n = 250, spread = 6) {
    let c = 0; for (const p of this.confP) { if (p.life > 0) continue; Object.assign(p, { x: x + rand(-spread, spread) * 0.3, y, z: z + rand(-spread, spread) * 0.3, vx: rand(-spread, spread), vy: rand(5, 13), vz: rand(-spread, spread), life: rand(3, 5.5) }); if (++c >= n) break; }
  }
  spark(x, y, z, col, n = 10, sp = 4, size = 0.5, life = 0.6) {
    let c = 0; for (const s of this.sparks) { if (s.life > 0) continue; s.life = s.max = life * rand(0.6, 1.2); s.s.visible = true; s.s.material.color.set(col); s.s.position.set(x, y, z); s.v = [rand(-sp, sp), rand(0, sp * 1.2), rand(-sp, sp)]; s.size = size; if (++c >= n) break; }
  }
  firework(x, z) { const cols = ['#ff2fa0', '#ffd23a', '#3cf0ff', '#ffffff', '#a35bff']; const c = cols[Math.floor(Math.random() * cols.length)]; this.spark(x, rand(18, 26), z, c, 26, 7, 1.1, 1.4); }
  punch(s = 1) { this.shake = Math.max(this.shake, 0.35 * s); this.fovKick = Math.max(this.fovKick, 7 * s); }
  // ---------- per-frame ----------
  render(view, dt, cam) {
    this.t += dt; const t = this.t;
    if (this.ledTex) this.ledTex.offset.x = (this.ledTex.offset.x + dt * 0.04) % 1;
    if (this.flags) this.flags.forEach((f, i) => f.rotation.y = Math.sin(t * 3 + i) * 0.35);
    this.excite = Math.max(0, this.excite - dt * 0.35); this.groanV = Math.max(0, this.groanV - dt * 0.5);
    this.fanU.uT.value = t; this.fanU.uEx.value = this.excite; this.fanU.uGroan.value = this.groanV;
    if (this.waveA > -9) { this.waveA += dt * 1.6; if (this.waveA > Math.PI * 3) this.waveA = -10; } this.fanU.uWave.value = this.waveA;
    // kids
    if (view) view.players.forEach((s, i) => {
      const m = this.kids[i]; m.root.position.set(s.x, 0, s.z); m.root.rotation.y = s.face;
      const r = { v: s.v, top: 8, phase: s.phase, y: 0, vy: 0, vx: 0, stumble: s.stun || 0, shield: 0, cleats: s.aura === 'speed' ? 1 : 0, sling: 0, rocket: s.aura && s.aura !== 'speed' ? 1 : 0 };
      m.update(dt, s.pose === 'run' ? r : null, { pose: s.pose, t: s.t, side: s.side });
      if (m.aura.visible || s.aura) { m.aura.visible = !!s.aura; if (s.aura) { m.aura.material.uniforms.c.value.set(s.aura === 'speed' ? 0x3cf0ff : ITEMS[s.aura] ? ITEMS[s.aura].color : 0xffc830); m.aura.material.uniforms.t.value += dt; } }
      if (m.tag) m.tag.visible = !(cam && cam.noTags);
    });
    // ball
    if (view) {
      const b = view.ball, bm = this.ballM; const dx = b.x - bm.position.x, dz = b.z - bm.position.z, d = Math.hypot(dx, dz);
      if (d > 0.0001 && d < 3) { this.tmpV.set(dz, 0, -dx).normalize(); const q = new THREE.Quaternion().setFromAxisAngle(this.tmpV, d / this.BV); bm.quaternion.premultiply(q); }
      bm.position.set(b.x, b.y + this.BV - P.R, b.z); this.ballSh.position.set(b.x, 0.015, b.z); const hs = Math.max(0.3, 1 - b.y * 0.25); this.ballSh.scale.set(hs, hs, hs); this.ballSh.material.opacity = 0.35 * hs;
      // trail
      const spd = d / Math.max(dt, 1e-3); this.trailPts.unshift([b.x, b.y, b.z, spd]); if (this.trailPts.length > this.trail.length) this.trailPts.pop();
      if (view.trail) this.trailCol.set(view.trail);
      this.trail.forEach((s, i) => { const p = this.trailPts[i]; const on = p && p[3] > 11 && view.trail; s.visible = !!on; if (on) { s.position.set(p[0], p[1], p[2]); const k = 1 - i / this.trail.length; s.scale.setScalar(0.55 * k + 0.1); s.material.color.copy(this.trailCol); s.material.opacity = k * 0.8; s.material.map = this.glowTex; } });
      if (view.trail === '#ff7a1f' && spd > 12) this.spark(b.x, b.y, b.z, Math.random() < 0.5 ? '#ff7a1f' : '#ffd23a', 2, 1, 0.45, 0.35);
      // markers
      const H = view.players[0];
      this.ring.visible = !!view.showRing; this.arrow.visible = !!view.showRing; this.chargeRing.visible = !!view.showRing && view.charge > 0;
      if (view.showRing) { this.ring.position.x = H.x; this.ring.position.z = H.z; this.ring.material.opacity = 0.6 + Math.sin(t * 6) * 0.25; this.arrow.position.set(H.x + Math.sin(H.face) * 0.95, 0.04, H.z + Math.cos(H.face) * 0.95); this.arrow.rotation.y = H.face;
        if (view.charge > 0) { const c = Math.min(1, view.charge); this.chargeRing.geometry.dispose(); this.chargeRing.geometry = new THREE.RingGeometry(0.75, 0.92, 48, 1, Math.PI / 2, -c * Math.PI * 2).rotateX(-Math.PI / 2); this.chargeRing.position.set(H.x, 0.035, H.z); this.chargeRing.material.color.set(view.charge > 1 ? '#ff3030' : c >= 0.68 && c <= 0.92 ? '#4dff7a' : '#ffd23a'); } }
      this.reticle.visible = view.aim !== undefined && view.aim !== null;
      if (this.reticle.visible) { this.reticle.position.set(view.aim, 0.9, -P.HL + 0.05); this.reticle.material.opacity = 0.6 + Math.sin(t * 10) * 0.3; }
      // orbs
      for (const k in this.orbs) this.orbs[k].visible = false;
      (view.items || []).forEach(it => { const o = this.orbs[it.k]; if (!o) return; o.visible = true; o.position.set(it.x, 0.9 + Math.sin(t * 3) * 0.18, it.z); o.children[0].rotation.y = t * 2; o.children[0].rotation.x = t; });
    }
    this.updateNets(dt);
    // confetti
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), pv = new THREE.Vector3(); let any = false;
    for (let i = 0; i < this.confN; i++) { const p = this.confP[i]; if (p.life > 0) { any = true; p.life -= dt; p.vy -= 9 * dt; p.vx *= 1 - dt * 1.5; p.vz *= 1 - dt * 1.5; if (p.vy < -2.2) p.vy = -2.2; p.x += p.vx * dt + Math.sin(t * 3 + i) * dt * 0.6; p.y += p.vy * dt; p.z += p.vz * dt; p.r += p.rs * dt; if (p.y < 0.02) { p.y = 0.02; p.vx = p.vz = 0; } } pv.set(p.x, p.life > 0 ? p.y : -50, p.z); q.setFromEuler(e.set(p.r, p.r * 0.7, p.r * 0.3)); m4.compose(pv, q, one); this.conf.setMatrixAt(i, m4); }
    if (any || this.confWas) this.conf.instanceMatrix.needsUpdate = true; this.confWas = any;
    for (const s of this.sparks) { if (s.life <= 0) continue; s.life -= dt; if (s.life <= 0) { s.s.visible = false; continue; } s.v[1] -= 6 * dt; s.s.position.x += s.v[0] * dt; s.s.position.y += s.v[1] * dt; s.s.position.z += s.v[2] * dt; const k = s.life / s.max; s.s.scale.setScalar(s.size * (0.4 + k)); s.s.material.opacity = k; }
    this.updateCamera(dt, view, cam || {});
    if (this.composer) this.composer.render(); else this.renderer.render(this.scene, this.cam);
  }
  updateCamera(dt, view, c) {
    const cam = this.cam, b = view ? view.ball : { x: 0, y: 0, z: 0 }; const mode = c.mode || 'play';
    let px, py, pz, lx, ly, lz, k = Math.min(1, dt * (c.snap ? 60 : 3.2)), fov = this.baseFov;
    if (mode === 'play') {
      const por = this.portrait, f = Math.max(0, Math.min(1, (b.z - 3) / 14)); // ball deep in Riley's own half: rise up so Maya's goal stays in view
      const H = (por ? 15 : 10.5) + f * 7, D = (por ? 13 : 12.5) - f * 3.5;
      lx = b.x * 0.75; lz = b.z - 5 + f * 6.5; ly = 0.5;
      px = lx * 0.85; py = H; pz = Math.min(lz + D, P.HL + 14);
    } else if (mode === 'menu') { const a = this.t * 0.08; px = Math.sin(a) * 34; pz = Math.cos(a) * 40; py = 16 + Math.sin(this.t * 0.2) * 4; lx = 0; ly = 0; lz = 0; k = 1; }
    else if (mode === 'replay') { // low behind-the-goal tracking shot, then a side angle
      const ph = c.phase || 0; const tgt = c.target || b;
      if (ph < 0.5) { px = tgt.x * 0.4 + 3; py = 2.2; pz = -P.HL - 7; lx = b.x; ly = b.y + 0.4; lz = b.z; fov = 42; }
      else { px = b.x + 9; py = 3.4; pz = b.z + 4; lx = b.x; ly = b.y * 0.6 + 0.6; lz = b.z - 1; fov = 38; }
      k = Math.min(1, dt * 6);
    } else if (mode === 'celebrate') { const s = c.target; const a = this.t * 0.45 + (c.a0 || 0); px = s.x + Math.sin(a) * 4.2; pz = s.z + Math.cos(a) * 4.2; py = 1.9; lx = s.x; ly = 1.0; lz = s.z; fov = 40; k = Math.min(1, dt * 4); }
    else if (mode === 'pens') { const s = c.target || b, gd = Math.sign(c.goalZ || -1); px = s.x * 0.2 + 0.8; py = 2.4; pz = s.z - gd * 5; lx = 0; ly = 1.1; lz = c.goalZ || -P.HL; fov = this.portrait ? 62 : 46; k = Math.min(1, dt * 4); }
    else if (mode === 'podium') { const s = c.target; px = s.x + 0.6; py = 1.6; pz = s.z + 4.2; lx = s.x; ly = 1.15; lz = s.z; fov = this.portrait ? 50 : 34; k = Math.min(1, dt * 3); }
    if (c.snap) k = 1;
    this.camP.x += (px - this.camP.x) * k; this.camP.y += (py - this.camP.y) * k; this.camP.z += (pz - this.camP.z) * k;
    this.camLook.x += (lx - this.camLook.x) * k; this.camLook.y += (ly - this.camLook.y) * k; this.camLook.z += (lz - this.camLook.z) * k;
    this.shake = Math.max(0, this.shake - dt * 0.9); this.fovKick = Math.max(0, this.fovKick - dt * 14);
    const sh = this.shake * this.shake * 2.2;
    cam.position.set(this.camP.x + (Math.random() - 0.5) * sh, this.camP.y + (Math.random() - 0.5) * sh, this.camP.z + (Math.random() - 0.5) * sh);
    cam.lookAt(this.camLook); const nf = fov - this.fovKick; if (Math.abs(cam.fov - nf) > 0.01) { cam.fov += (nf - cam.fov) * Math.min(1, dt * 8 + (this.fovKick > 0 ? 0.5 : 0)); cam.updateProjectionMatrix(); }
  }
  project(x, y, z) { const v = this.tmpV.set(x, y, z).project(this.cam); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, vis: v.z < 1 }; }
}
