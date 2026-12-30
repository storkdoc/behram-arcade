/* Night stadium, wet turf, rain, floodlights, broadcast cameras. */
import * as THREE from '../vendor/three/three.module.min.js';
import { EffectComposer } from '../vendor/three/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/three/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/three/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/three/postprocessing/OutputPass.js';
import { Athlete3D } from './athletes.js';
import { FIELD_W } from './sim.js';
import { teamById } from './teams.js';

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export class World {
  constructor(canvas, quality = 'high') {
    this.canvas = canvas; this.quality = quality;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low', powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.35;
    r.shadowMap.enabled = quality !== 'low'; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(48, 1, 0.1, 500);
    this.cam.position.set(FIELD_W / 2, 18, 20);
    this.look = new THREE.Vector3(FIELD_W / 2, 0, 60);
    this.athletes = []; this.mode = 'broadcast'; this.shake = 0; this.t = 0;
    this.fps = 60; this.acc = 0; this.frames = 0;
    this.build(); this.setQuality(quality); this.resize();
    addEventListener('resize', () => this.resize());
  }

  setQuality(q) {
    this.quality = q;
    const r = this.renderer;
    r.setPixelRatio(Math.min(devicePixelRatio || 1, q === 'high' ? 1.75 : q === 'med' ? 1.25 : 1));
    r.shadowMap.enabled = q !== 'low';
    if (this.rain) this.rain.visible = q !== 'low';
    this.composer = null;
    if (q === 'high') {
      try {
        const c = new EffectComposer(r); c.addPass(new RenderPass(this.scene, this.cam));
        this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.28, 0.5, 0.88);
        c.addPass(this.bloom); c.addPass(new OutputPass()); this.composer = c;
      } catch (e) { this.composer = null; }
    }
    this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false); this.cam.aspect = w / h;
    this.cam.fov = h > w ? 58 : 46; this.cam.updateProjectionMatrix();
    if (this.composer) this.composer.setSize(w, h);
  }

  fieldTex(home, away, wet) {
    return canvasTex(1024, 2048, (g, w, h) => {
      const grass = wet > 0.4 ? '#2f6a3a' : '#2f7a3c';
      const grass2 = wet > 0.4 ? '#275c32' : '#286b36';
      for (let i = 0; i < 24; i++) { g.fillStyle = i % 2 ? grass : grass2; g.fillRect(0, i * h / 24, w, h / 24 + 1); }
      for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.04})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
      const Z = z => (z / 120) * h, X = x => (x / FIELD_W) * w;
      g.fillStyle = home.pri; g.fillRect(0, Z(0), w, Z(10) - Z(0));
      g.fillStyle = away.pri; g.fillRect(0, Z(110), w, Z(120) - Z(110));
      g.fillStyle = 'rgba(255,255,255,.9)'; g.font = '900 64px Arial Black'; g.textAlign = 'center';
      g.fillText(home.name.toUpperCase(), w / 2, Z(5) + 16);
      g.fillText(away.name.toUpperCase(), w / 2, Z(115) + 16);
      g.strokeStyle = 'rgba(255,255,255,.92)'; g.lineWidth = 3;
      g.strokeRect(X(0.4), Z(10), X(FIELD_W - 0.4) - X(0.4), Z(110) - Z(10));
      g.font = '800 28px Arial'; g.fillStyle = 'rgba(255,255,255,.9)';
      for (let yd = 0; yd <= 100; yd += 5) {
        const z = 10 + yd; g.beginPath(); g.moveTo(X(0.4), Z(z)); g.lineTo(X(FIELD_W - 0.4), Z(z)); g.stroke();
        if (yd % 10 === 0 && yd > 0 && yd < 100) {
          const n = yd <= 50 ? yd : 100 - yd;
          g.fillText(String(n), X(8), Z(z) + 8); g.fillText(String(n), X(FIELD_W - 8), Z(z) + 8);
        }
      }
      g.fillStyle = 'rgba(255,255,255,.85)';
      for (let yd = 1; yd < 100; yd++) {
        const z = 10 + yd;
        g.fillRect(X(FIELD_W / 2 - 3.1) - 4, Z(z), 8, 2);
        g.fillRect(X(FIELD_W / 2 + 3.1) - 4, Z(z), 8, 2);
      }
      g.beginPath(); g.arc(w / 2, Z(60), 18, 0, Math.PI * 2); g.stroke();
    });
  }

  build() {
    const S = this.scene;
    S.fog = new THREE.FogExp2(0x0a1220, 0.006);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(280, 24, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { top: { value: new THREE.Color('#02040c') }, bot: { value: new THREE.Color('#152038') } },
      vertexShader: 'varying vec3 vP; void main(){ vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top,bot; varying vec3 vP; void main(){ float h=clamp(vP.y*0.8+0.2,0.0,1.0); gl_FragColor=vec4(mix(bot,top,h),1.0); }',
    }));
    S.add(sky);
    this.hemi = new THREE.HemisphereLight(0xd5e2ff, 0x2a3a28, 1.15); S.add(this.hemi);
    const key = this.key = new THREE.DirectionalLight(0xfff4dc, 2.4); key.position.set(20, 48, 30); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024); key.shadow.camera.left = -40; key.shadow.camera.right = 40; key.shadow.camera.top = 70; key.shadow.camera.bottom = -70;
    S.add(key); S.add(key.target);
    for (const [x, z] of [[-8, 10], [FIELD_W + 8, 10], [-8, 110], [FIELD_W + 8, 110]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 28, 8), new THREE.MeshStandardMaterial({ color: '#2a2e36' }));
      pole.position.set(x, 14, z); S.add(pole);
      const lamp = new THREE.PointLight(0xfff1cc, 3.2, 120, 1.2); lamp.position.set(x, 28, z); S.add(lamp);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.7, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff4d0 })); glow.position.copy(lamp.position); S.add(glow);
    }
    this.turf = new THREE.Mesh(new THREE.PlaneGeometry(FIELD_W + 8, 128).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.38, metalness: 0.12 }));
    this.turf.position.set(FIELD_W / 2, 0, 60); this.turf.receiveShadow = true; S.add(this.turf);
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(90, 160).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#16351e', roughness: 0.9 }));
    apron.position.set(FIELD_W / 2, -0.03, 60); S.add(apron);
    this.buildStands(); this.buildPosts(); this.buildRain(); this.buildBall();
  }

  buildStands() {
    const S = this.scene;
    const seat = new THREE.MeshStandardMaterial({ color: '#1a2238', roughness: 0.9 });
    const addSide = (x, rot) => {
      const g = new THREE.Group(); g.position.set(x, 0, 60); g.rotation.y = rot;
      for (let i = 0; i < 10; i++) {
        const row = new THREE.Mesh(new THREE.BoxGeometry(130, 0.7, 1.4), seat);
        row.position.set(0, 1.2 + i * 0.85, 8 + i * 1.5); g.add(row);
      }
      S.add(g);
    };
    addSide(-6, Math.PI / 2); addSide(FIELD_W + 6, -Math.PI / 2);
    const end = (z, rot) => {
      const g = new THREE.Group(); g.position.set(FIELD_W / 2, 0, z); g.rotation.y = rot;
      for (let i = 0; i < 8; i++) {
        const row = new THREE.Mesh(new THREE.BoxGeometry(70, 0.7, 1.4), seat);
        row.position.set(0, 1.2 + i * 0.85, 6 + i * 1.5); g.add(row);
      }
      S.add(g);
    };
    end(-4, 0); end(124, Math.PI);
    const n = this.quality === 'low' ? 400 : 1400;
    const geo = new THREE.BoxGeometry(0.28, 0.42, 0.22);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });
    const crowd = this.crowd = new THREE.InstancedMesh(geo, mat, n);
    const dummy = new THREE.Object3D(); const col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const side = i % 4;
      let x, z, y = 2.2 + (i % 9) * 0.7;
      if (side === 0) { x = -4 - (i % 8) * 1.1; z = 8 + (i * 7) % 104; }
      else if (side === 1) { x = FIELD_W + 4 + (i % 8) * 1.1; z = 8 + (i * 5) % 104; }
      else if (side === 2) { x = 4 + (i * 3) % 46; z = -2 - (i % 7) * 1.1; }
      else { x = 4 + (i * 4) % 46; z = 122 + (i % 7) * 1.1; }
      dummy.position.set(x, y, z); dummy.updateMatrix(); crowd.setMatrixAt(i, dummy.matrix);
      col.setHSL(Math.random(), 0.45, 0.35 + Math.random() * 0.3); crowd.setColorAt(i, col);
    }
    S.add(crowd);
  }

  buildPosts() {
    const mat = new THREE.MeshStandardMaterial({ color: '#f2d24a', roughness: 0.35, metalness: 0.4 });
    for (const z of [10, 110]) {
      const g = new THREE.Group(); g.position.set(FIELD_W / 2, 0, z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4, 8), mat); pole.position.y = 2; g.add(pole);
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 6.2, 8), mat); bar.rotation.z = Math.PI / 2; bar.position.y = 3.3; g.add(bar);
      for (const sx of [-3.1, 3.1]) { const up = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 6, 8), mat); up.position.set(sx, 6.3, 0); g.add(up); }
      this.scene.add(g);
    }
  }

  buildRain() {
    const n = 1800, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = Math.random() * 80 - 10; pos[i * 3 + 1] = Math.random() * 24; pos[i * 3 + 2] = Math.random() * 140 - 10; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xbcd0ea, size: 0.08, transparent: true, opacity: 0.55 }));
    this.scene.add(this.rain);
  }

  buildBall() {
    const m = new THREE.MeshStandardMaterial({ color: '#6b3a1f', roughness: 0.45 });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), m);
    this.ball.scale.set(0.7, 0.7, 1.15); this.ball.castShadow = true; this.scene.add(this.ball);
    const lace = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.02, 0.16), new THREE.MeshStandardMaterial({ color: '#f2efe6' }));
    this.ball.add(lace);
  }

  setTeams(homeId, awayId, weather) {
    const home = teamById(homeId), away = teamById(awayId);
    const wet = weather === 'clear' ? 0.15 : weather === 'snow' ? 0.4 : 0.75;
    const map = this.fieldTex(home, away, wet);
    this.turf.material.map = map; this.turf.material.roughness = wet > 0.4 ? 0.28 : 0.7; this.turf.material.needsUpdate = true;
    this.rain.visible = weather === 'rain' || weather === 'snow' || weather === 'fog';
    if (weather === 'snow') this.rain.material.color.set('#ffffff');
    this.scene.fog.density = weather === 'fog' ? 0.018 : weather === 'rain' ? 0.007 : 0.004;
    this.home = home; this.away = away;
  }

  sync(snap, user) {
    if (!snap || !snap.players) return;
    while (this.athletes.length < snap.players.length) {
      const a = new Athlete3D(this.home, { num: 0, name: '', skin: '#c68642' });
      this.scene.add(a.root); this.athletes.push(a);
    }
    for (let i = 0; i < this.athletes.length; i++) {
      const p = snap.players[i];
      if (!p) { this.athletes[i].root.visible = false; continue; }
      this.athletes[i].root.visible = true;
      const team = p.team === 0 ? this.home : this.away;
      if (this.athletes[i].team !== team || this.athletes[i].look.num !== p.num) {
        this.scene.remove(this.athletes[i].root);
        this.athletes[i] = new Athlete3D(team, p); this.scene.add(this.athletes[i].root);
      }
      const hi = user && p.team === user.team && (user.mode === 'team' ? p.hasBall || p.role === user.role : p.role === user.role);
      this.athletes[i].pose({ ...p, vx: p.vx || 0, vz: p.vz || 0 }, 1 / 60, hi);
    }
    if (snap.ball) {
      this.ball.position.set(snap.ball.x, Math.max(0.18, snap.ball.y || 0.3), snap.ball.z);
      this.ball.rotation.x += 0.2;
    }
    this.follow(snap, user);
  }

  follow(snap, user) {
    const b = snap.ball || { x: FIELD_W / 2, z: snap.los || 60 };
    let tx = b.x, tz = b.z;
    if (user && user.mode !== 'team') {
      const me = snap.players.find(p => p.team === user.team && p.role === user.role);
      if (me) { tx = me.x * 0.45 + b.x * 0.55; tz = me.z * 0.45 + b.z * 0.55; }
    }
    const dir = snap.dir || 1;
    let px, py, pz;
    if (this.mode === 'overhead') { px = tx; py = 32; pz = tz - 0.1; }
    else if (this.mode === 'sideline') { px = -6; py = 8; pz = tz; }
    else if (this.mode === 'player') { px = tx; py = 3.2; pz = tz - 4.5 * dir; }
    else { px = tx + 7.5; py = 8.2; pz = tz - 11 * dir; } // broadcast, close enough to read pads and numbers
    const snapCam = !this._aimed; this._aimed = true;
    this.cam.position.lerp(new THREE.Vector3(px, py, pz), snapCam ? 1 : 0.12);
    this.look.lerp(new THREE.Vector3(tx, 1.2, tz + 1.5 * dir), snapCam ? 1 : 0.16);
    if (this.shake > 0) { this.cam.position.x += (Math.random() - 0.5) * this.shake; this.shake *= 0.9; }
    this.cam.lookAt(this.look);
    this.key.target.position.set(tx, 0, tz);
  }

  tick(dt, weather) {
    this.t += dt;
    if (this.rain && this.rain.visible) {
      const a = this.rain.geometry.attributes.position.array;
      for (let i = 0; i < a.length; i += 3) {
        a[i + 1] -= dt * (weather === 'snow' ? 4 : 18);
        a[i] += dt * 1.4;
        if (a[i + 1] < 0) { a[i + 1] = 18 + Math.random() * 6; a[i] = Math.random() * 80 - 10; }
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
    if (this.crowd) this.crowd.rotation.y = Math.sin(this.t * 0.2) * 0.002;
    this.frames++; this.acc += dt;
    if (this.acc > 1) {
      this.fps = this.frames / this.acc; this.frames = 0; this.acc = 0;
      if (this.fps < 28 && this.quality !== 'low') this.setQuality(this.quality === 'high' ? 'med' : 'low');
      else if (this.fps > 55 && this.quality === 'low') this.setQuality('med');
    }
  }

  render() { if (this.composer) this.composer.render(); else this.renderer.render(this.scene, this.cam); }
}
