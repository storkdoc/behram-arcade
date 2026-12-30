/* Articulated football athletes: helmet shell + facemask, shoulder pads, numbered
   jersey, pants, socks and cleats. Units are yards so they stand on the sim field. */
import * as THREE from '../vendor/three/three.module.min.js';

const YD = 1; // world unit = 1 yard; athlete ~2.0 yd tall
const texCache = new Map();

function canvasTex(key, w, h, draw) {
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  texCache.set(key, t); return t;
}

function jerseyMap(team, num, name) {
  return canvasTex('j-' + team.id + '-' + num, 256, 256, (g, w, h) => {
    g.fillStyle = team.pri; g.fillRect(0, 0, w, h);
    g.fillStyle = team.sec; g.fillRect(0, 0, w, 18); g.fillRect(0, h - 22, w, 22);
    g.fillRect(w * 0.46, 0, 16, h);
    g.fillStyle = team.trim; g.globalAlpha = 0.18; g.fillRect(0, 40, w, 10); g.globalAlpha = 1;
    g.font = '900 92px Arial Black, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 10; g.strokeStyle = team.sec; g.strokeText(String(num), w * 0.25, h * 0.48);
    g.fillStyle = team.trim; g.fillText(String(num), w * 0.25, h * 0.48);
    g.font = '800 28px Arial'; g.fillStyle = team.sec;
    g.fillText(String(num), w * 0.75, h * 0.42);
    g.font = '700 18px Arial'; g.fillStyle = team.trim;
    g.fillText((name || '').split(' ').pop().toUpperCase().slice(0, 10), w * 0.75, h * 0.62);
  });
}

function helmetMap(team) {
  return canvasTex('h-' + team.id, 256, 128, (g, w, h) => {
    g.fillStyle = team.pri; g.fillRect(0, 0, w, h);
    g.fillStyle = team.sec; g.fillRect(w * 0.46, 0, 18, h);
    g.fillStyle = team.trim; g.globalAlpha = 0.35; g.fillRect(0, h * 0.7, w, 8); g.globalAlpha = 1;
  });
}

const geo = {
  helmet: new THREE.SphereGeometry(0.13, 18, 14),
  crown: new THREE.SphereGeometry(0.132, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
  jaw: new THREE.SphereGeometry(0.09, 12, 8),
  bar: new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6),
  pad: new THREE.SphereGeometry(0.11, 12, 8),
  chest: new THREE.LatheGeometry([
    new THREE.Vector2(0.02, 0), new THREE.Vector2(0.15, 0.02), new THREE.Vector2(0.175, 0.12),
    new THREE.Vector2(0.17, 0.28), new THREE.Vector2(0.13, 0.38), new THREE.Vector2(0.06, 0.42),
  ], 16),
  hip: new THREE.LatheGeometry([
    new THREE.Vector2(0.04, 0), new THREE.Vector2(0.14, 0.02), new THREE.Vector2(0.15, 0.12), new THREE.Vector2(0.1, 0.18),
  ], 14),
  thigh: new THREE.LatheGeometry([
    new THREE.Vector2(0.055, 0), new THREE.Vector2(0.07, 0.04), new THREE.Vector2(0.062, 0.2), new THREE.Vector2(0.05, 0.28),
  ], 10),
  shin: new THREE.LatheGeometry([
    new THREE.Vector2(0.038, 0), new THREE.Vector2(0.048, 0.04), new THREE.Vector2(0.042, 0.22), new THREE.Vector2(0.036, 0.28),
  ], 10),
  upper: new THREE.LatheGeometry([
    new THREE.Vector2(0.04, 0), new THREE.Vector2(0.055, 0.03), new THREE.Vector2(0.048, 0.16), new THREE.Vector2(0.04, 0.2),
  ], 10),
  fore: new THREE.LatheGeometry([
    new THREE.Vector2(0.032, 0), new THREE.Vector2(0.04, 0.03), new THREE.Vector2(0.034, 0.16), new THREE.Vector2(0.03, 0.2),
  ], 10),
  hand: new THREE.SphereGeometry(0.038, 8, 6),
  sock: new THREE.CylinderGeometry(0.04, 0.042, 0.12, 8),
  cleat: new THREE.BoxGeometry(0.07, 0.04, 0.16),
  neck: new THREE.CylinderGeometry(0.045, 0.055, 0.08, 8),
};

const shadowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
})();

export class Athlete3D {
  constructor(team, look) {
    this.team = team; this.look = look;
    const root = this.root = new THREE.Group();
    const skin = new THREE.MeshStandardMaterial({ color: look.skin || '#c68642', roughness: 0.55 });
    const jersey = new THREE.MeshStandardMaterial({ map: jerseyMap(team, look.num, look.name), roughness: 0.62 });
    const pants = new THREE.MeshStandardMaterial({ color: team.trim, roughness: 0.7 });
    const padM = new THREE.MeshStandardMaterial({ color: '#d8d2c4', roughness: 0.45 });
    const helmM = new THREE.MeshStandardMaterial({ map: helmetMap(team), roughness: 0.28, metalness: 0.35 });
    const maskM = new THREE.MeshStandardMaterial({ color: '#cfd5dc', roughness: 0.25, metalness: 0.7 });
    const sockM = new THREE.MeshStandardMaterial({ color: team.sec, roughness: 0.7 });
    const cleatM = new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.4 });

    const sh = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
    sh.position.y = 0.02; root.add(sh);

    const body = this.body = new THREE.Group(); root.add(body);
    const hips = this.hips = new THREE.Group(); hips.position.y = 0.92; body.add(hips);
    const hipM = new THREE.Mesh(geo.hip, pants); hipM.rotation.x = Math.PI; hips.add(hipM);
    const torso = this.torso = new THREE.Group(); hips.add(torso);
    const chest = new THREE.Mesh(geo.chest, jersey); chest.position.y = 0.02; chest.castShadow = true; torso.add(chest);
    for (const sx of [-1, 1]) {
      const pad = new THREE.Mesh(geo.pad, padM); pad.scale.set(1.15, 0.55, 0.9); pad.position.set(sx * 0.16, 0.36, 0); pad.castShadow = true; torso.add(pad);
    }
    const neck = new THREE.Mesh(geo.neck, skin); neck.position.y = 0.46; torso.add(neck);
    const head = this.head = new THREE.Group(); head.position.y = 0.58; torso.add(head);
    const helm = new THREE.Mesh(geo.helmet, helmM); helm.scale.set(1.05, 0.95, 1.12); helm.castShadow = true; head.add(helm);
    const crown = new THREE.Mesh(geo.crown, helmM); crown.position.y = 0.02; head.add(crown);
    // facemask
    for (let i = 0; i < 3; i++) {
      const bar = new THREE.Mesh(geo.bar, maskM); bar.rotation.z = Math.PI / 2; bar.position.set(0, -0.02 - i * 0.035, 0.12); head.add(bar);
    }
    const vert = new THREE.Mesh(geo.bar, maskM); vert.position.set(0, -0.05, 0.13); head.add(vert);
    const jaw = new THREE.Mesh(geo.jaw, skin); jaw.position.set(0, -0.06, 0.04); jaw.scale.set(0.8, 0.6, 0.7); head.add(jaw);

    this.arms = [];
    for (const sx of [-1, 1]) {
      const shn = new THREE.Group(); shn.position.set(sx * 0.2, 0.34, 0); torso.add(shn);
      const up = new THREE.Mesh(geo.upper, jersey); up.position.y = -0.1; up.rotation.x = Math.PI; shn.add(up);
      const el = new THREE.Group(); el.position.y = -0.22; shn.add(el);
      const fo = new THREE.Mesh(geo.fore, skin); fo.position.y = -0.1; fo.rotation.x = Math.PI; el.add(fo);
      const glove = new THREE.Mesh(geo.hand, new THREE.MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.5 })); glove.position.y = -0.22; el.add(glove);
      this.arms.push({ sh: shn, el, sx });
    }
    this.legs = [];
    for (const sx of [-1, 1]) {
      const hp = new THREE.Group(); hp.position.set(sx * 0.07, 0, 0); hips.add(hp);
      const th = new THREE.Mesh(geo.thigh, pants); th.position.y = -0.14; th.rotation.x = Math.PI; hp.add(th);
      const kn = new THREE.Group(); kn.position.y = -0.3; hp.add(kn);
      const sn = new THREE.Mesh(geo.shin, pants); sn.position.y = -0.14; sn.rotation.x = Math.PI; kn.add(sn);
      const so = new THREE.Mesh(geo.sock, sockM); so.position.y = -0.28; kn.add(so);
      const ft = new THREE.Group(); ft.position.y = -0.36; kn.add(ft);
      const cl = new THREE.Mesh(geo.cleat, cleatM); cl.position.set(0, 0, 0.04); ft.add(cl);
      this.legs.push({ hp, kn, ft, sx });
    }
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.36, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
    this.ring.position.y = 0.03; this.ring.visible = false; root.add(this.ring);
    this.t = Math.random() * 10;
  }

  pose(p, dt, highlight) {
    this.t += dt;
    const spd = Math.hypot(p.vx || 0, p.vz || 0);
    const run = Math.min(1, spd / 6);
    const cyc = this.t * (6 + run * 8);
    this.root.position.set(p.x, 0, p.z);
    this.root.scale.setScalar(1.15);
    this.root.rotation.y = p.face || 0;
    this.ring.visible = !!highlight;
    const lean = run * 0.18 + (p.state === 'punch' || p.state === 'block' ? 0.28 : 0);
    this.torso.rotation.x = lean;
    this.hips.position.y = 0.92 - run * 0.04 + (p.state === 'stance' ? -0.08 : 0);
    for (const L of this.legs) {
      const ph = cyc + (L.sx > 0 ? Math.PI : 0);
      L.hp.rotation.x = Math.sin(ph) * 0.7 * run + (p.state === 'stance' ? 0.35 : 0);
      L.kn.rotation.x = Math.max(0, -Math.sin(ph) * 0.9 * run) + (p.state === 'stance' ? 0.5 : 0.1);
    }
    for (const A of this.arms) {
      const ph = cyc + (A.sx > 0 ? 0 : Math.PI);
      if (p.state === 'punch' || p.engaged >= 0) { A.sh.rotation.x = -1.1; A.el.rotation.x = -0.4; }
      else if (p.state === 'throw') { A.sh.rotation.x = A.sx > 0 ? -2.2 : -0.4; A.el.rotation.x = -0.3; }
      else if (p.state === 'carry' || p.hasBall) { A.sh.rotation.x = -0.8; A.el.rotation.x = -1.1; }
      else { A.sh.rotation.x = Math.sin(ph) * 0.7 * run; A.el.rotation.x = -0.4 - run * 0.3; }
    }
    if (p.state === 'tackle' || p.down) { this.body.rotation.x = 0.9; this.body.position.y = -0.2; }
    else { this.body.rotation.x = 0; this.body.position.y = 0; }
  }
}
