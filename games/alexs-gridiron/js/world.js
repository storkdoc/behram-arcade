/* Night bowl: tiered stands, packed crowd, light towers, sidelines, video boards,
   textured wet turf, and a Madden-style camera behind the offense. */
import * as THREE from '../vendor/three/three.module.min.js';
import { EffectComposer } from '../vendor/three/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/three/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/three/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/three/postprocessing/OutputPass.js';
import { Athlete3D, loadPlayerAssets } from './athletes.js';
import { FIELD_W } from './sim.js';
import { teamById } from './teams.js';
import { playById, routePoint } from './plays.js';

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export class World {
  constructor(canvas, quality = 'high') {
    this.canvas = canvas; this.quality = quality;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low', powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.22;
    r.shadowMap.enabled = quality !== 'low'; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(42, 1, 0.1, 600);
    this.cam.position.set(FIELD_W / 2, 8, 40);
    this.look = new THREE.Vector3(FIELD_W / 2, 1, 60);
    this.athletes = []; this.assets = null; this.mode = 'broadcast'; this.shake = 0; this.t = 0;
    this.fps = 60; this.acc = 0; this.frames = 0; this.art = null;
    this.build(); this.setQuality(quality); this.resize();
    addEventListener('resize', () => this.resize());
  }

  async loadPlayers() { this.assets = await loadPlayerAssets(); }

  setQuality(q) {
    this.quality = q;
    const r = this.renderer;
    r.setPixelRatio(Math.min(devicePixelRatio || 1, q === 'high' ? 1.6 : q === 'med' ? 1.2 : 1));
    r.shadowMap.enabled = q !== 'low';
    if (this.rain) this.rain.visible = q !== 'low';
    if (this.crowd) this.crowd.count = q === 'low' ? 700 : q === 'med' ? 1400 : this.crowdMax;
    this.composer = null;
    if (q === 'high') {
      try {
        const c = new EffectComposer(r); c.addPass(new RenderPass(this.scene, this.cam));
        this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.55, 0.9);
        c.addPass(this.bloom); c.addPass(new OutputPass()); this.composer = c;
      } catch (e) { this.composer = null; }
    }
    this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false); this.cam.aspect = w / h;
    this.cam.fov = h > w ? 56 : 40; this.cam.updateProjectionMatrix();
    if (this.composer) this.composer.setSize(w, h);
  }

  fieldTex(home, away, wet) {
    return canvasTex(1024, 2048, (g, w, h) => {
      const base = wet > 0.4 ? '#1f5a30' : '#2a7438';
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 24; i++) {
        g.fillStyle = i % 2 ? 'rgba(255,255,255,.045)' : 'rgba(0,0,0,.06)';
        g.fillRect(0, i * h / 24, w, h / 24);
      }
      for (let i = 0; i < 14000; i++) {
        g.fillStyle = `rgba(${Math.random() < 0.5 ? '20,50,20' : '180,210,120'},${Math.random() * 0.08})`;
        g.fillRect(Math.random() * w, Math.random() * h, 2, 3);
      }
      // wear down the middle
      const wear = g.createLinearGradient(w * 0.35, 0, w * 0.65, 0);
      wear.addColorStop(0, 'rgba(90,70,30,0)'); wear.addColorStop(0.5, 'rgba(90,70,30,.16)'); wear.addColorStop(1, 'rgba(90,70,30,0)');
      g.fillStyle = wear; g.fillRect(0, 0, w, h);
      const Z = z => (z / 120) * h, X = x => (x / FIELD_W) * w;
      g.fillStyle = home.pri; g.fillRect(0, Z(0), w, Z(10));
      g.fillStyle = away.pri; g.fillRect(0, Z(110), w, h - Z(110));
      g.fillStyle = 'rgba(255,255,255,.94)'; g.font = '900 72px Arial Black, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.save(); g.translate(w / 2, Z(5)); g.fillText(home.name.toUpperCase(), 0, 0); g.restore();
      g.save(); g.translate(w / 2, Z(115)); g.rotate(Math.PI); g.fillText(away.name.toUpperCase(), 0, 0); g.restore();
      g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 4;
      g.strokeRect(X(0.3), Z(10), X(FIELD_W - 0.3) - X(0.3), Z(110) - Z(10));
      g.font = '800 36px Arial'; g.fillStyle = 'rgba(255,255,255,.95)';
      for (let yd = 0; yd <= 100; yd += 5) {
        const z = 10 + yd;
        g.beginPath(); g.moveTo(X(0.3), Z(z)); g.lineTo(X(FIELD_W - 0.3), Z(z)); g.stroke();
        if (yd % 10 === 0 && yd > 0 && yd < 100) {
          const n = yd <= 50 ? yd : 100 - yd;
          g.save(); g.translate(X(7.2), Z(z)); g.rotate(-Math.PI / 2); g.fillText(String(n), 0, 0); g.restore();
          g.save(); g.translate(X(FIELD_W - 7.2), Z(z)); g.rotate(Math.PI / 2); g.fillText(String(n), 0, 0); g.restore();
        }
      }
      g.fillStyle = 'rgba(255,255,255,.9)';
      for (let yd = 1; yd < 100; yd++) {
        if (yd % 5 === 0) continue;
        const z = 10 + yd;
        g.fillRect(X(FIELD_W / 2 - 3.08) - 5, Z(z) - 1, 10, 3);
        g.fillRect(X(FIELD_W / 2 + 3.08) - 5, Z(z) - 1, 10, 3);
        g.fillRect(X(1.2), Z(z) - 1, 8, 3);
        g.fillRect(X(FIELD_W - 1.2) - 8, Z(z) - 1, 8, 3);
      }
      g.strokeStyle = home.sec; g.lineWidth = 6;
      g.beginPath(); g.arc(w / 2, Z(60), 28, 0, Math.PI * 2); g.stroke();
      g.fillStyle = home.sec; g.font = '900 22px Arial'; g.fillText(home.abbr, w / 2, Z(60));
    });
  }

  build() {
    const S = this.scene;
    S.fog = new THREE.FogExp2(0x0b1220, 0.007);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(340, 24, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { top: { value: new THREE.Color('#03060e') }, bot: { value: new THREE.Color('#1a2744') } },
      vertexShader: 'varying vec3 vP; void main(){ vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top,bot; varying vec3 vP; void main(){ float h=clamp(vP.y*0.85+0.15,0.0,1.0); gl_FragColor=vec4(mix(bot,top,h),1.0); }',
    }));
    S.add(sky);
    S.add(new THREE.HemisphereLight(0xd5e4ff, 0x243024, 0.85));
    const key = this.key = new THREE.DirectionalLight(0xfff1d2, 2.1);
    key.position.set(18, 42, 28); key.castShadow = true;
    key.shadow.mapSize.set(1536, 1536);
    key.shadow.camera.left = -36; key.shadow.camera.right = 36; key.shadow.camera.top = 36; key.shadow.camera.bottom = -36;
    key.shadow.bias = -0.0004;
    S.add(key); S.add(key.target);
    this.turf = new THREE.Mesh(new THREE.PlaneGeometry(FIELD_W + 10, 132).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.42, metalness: 0.08 }));
    this.turf.position.set(FIELD_W / 2, 0, 60); this.turf.receiveShadow = true; S.add(this.turf);
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(110, 180).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#16351e', roughness: 0.95 }));
    apron.position.set(FIELD_W / 2, -0.04, 60); S.add(apron);
    this.buildBowl(); this.buildCrowd(); this.buildSideline(); this.buildTowers(); this.buildBoards(); this.buildPosts(); this.buildRain(); this.buildBall();
    this.artGroup = new THREE.Group(); S.add(this.artGroup);
  }

  buildBowl() {
    const seat = new THREE.MeshStandardMaterial({ color: '#31456e', roughness: 0.82 });
    const rail = new THREE.MeshStandardMaterial({ color: '#8d97ad', roughness: 0.4, metalness: 0.3 });
    const addBank = (place) => {
      for (let i = 0; i < 14; i++) {
        const row = new THREE.Mesh(new THREE.BoxGeometry(place.len, 0.55, 1.15), seat);
        const y = 1.1 + i * 0.72, d = place.d0 + i * 1.25;
        row.position.set(place.x, y, place.z);
        if (place.axis === 'x') row.position.x = place.x + Math.sign(place.x - FIELD_W / 2) * d;
        else row.position.z = place.z + Math.sign(place.z - 60) * d;
        this.scene.add(row);
      }
      const wall = new THREE.Mesh(new THREE.BoxGeometry(place.axis === 'x' ? 1.2 : place.len, 12, place.axis === 'x' ? place.len : 1.2), rail);
      wall.position.set(place.axis === 'x' ? place.x + Math.sign(place.x - FIELD_W / 2) * (place.d0 + 18) : place.x, 7, place.axis === 'z' ? place.z + Math.sign(place.z - 60) * (place.d0 + 18) : place.z);
      this.scene.add(wall);
    };
    addBank({ axis: 'x', x: -8, z: 60, len: 150, d0: 2 });
    addBank({ axis: 'x', x: FIELD_W + 8, z: 60, len: 150, d0: 2 });
    addBank({ axis: 'z', x: FIELD_W / 2, z: -6, len: 78, d0: 2 });
    addBank({ axis: 'z', x: FIELD_W / 2, z: 126, len: 78, d0: 2 });
  }

  buildCrowd() {
    const n = this.crowdMax = 2200;
    const geo = new THREE.CapsuleGeometry(0.22, 0.38, 3, 6);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 });
    const crowd = this.crowd = new THREE.InstancedMesh(geo, mat, n);
    const dummy = new THREE.Object3D(); const col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const side = i % 4, row = (i >> 2) % 12;
      let x, z, y = 1.7 + row * 0.72;
      if (side === 0) { x = -9.2 - row * 1.25; z = 4 + ((i * 1.7) % 112); }
      else if (side === 1) { x = FIELD_W + 9.2 + row * 1.25; z = 4 + ((i * 1.3) % 112); }
      else if (side === 2) { x = 2 + ((i * 2.1) % 50); z = -7.2 - row * 1.25; }
      else { x = 2 + ((i * 1.9) % 50); z = 127.2 + row * 1.25; }
      dummy.position.set(x, y, z); dummy.rotation.y = side < 2 ? (side ? -Math.PI / 2 : Math.PI / 2) : (side === 2 ? 0 : Math.PI);
      dummy.updateMatrix(); crowd.setMatrixAt(i, dummy.matrix);
      col.setHSL((i * 0.17) % 1, 0.45, 0.38 + (i % 5) * 0.06); crowd.setColorAt(i, col);
    }
    crowd.instanceMatrix.needsUpdate = true;
    this.scene.add(crowd);
  }

  buildSideline() {
    const bench = new THREE.MeshStandardMaterial({ color: '#2a3144', roughness: 0.7 });
    for (const x of [-3.2, FIELD_W + 3.2]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 18), bench);
      b.position.set(x, 0.3, 60); this.scene.add(b);
      for (let i = 0; i < 8; i++) {
        const p = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.4, 3, 6), new THREE.MeshStandardMaterial({ color: i % 2 ? '#d8dde8' : '#1d2433' }));
        p.position.set(x, 0.85, 53 + i * 2); this.scene.add(p);
      }
    }
  }

  buildTowers() {
    for (const [x, z] of [[-14, 8], [FIELD_W + 14, 8], [-14, 112], [FIELD_W + 14, 112]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 32, 8), new THREE.MeshStandardMaterial({ color: '#3a404c', metalness: 0.4, roughness: 0.4 }));
      pole.position.set(x, 16, z); this.scene.add(pole);
      const rack = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.4, 0.4), new THREE.MeshStandardMaterial({ color: '#111', emissive: '#fff4d2', emissiveIntensity: 1.4 }));
      rack.position.set(x, 32, z); this.scene.add(rack);
      const lamp = new THREE.SpotLight(0xfff3d0, 2.4, 140, 0.7, 0.35, 1.1);
      lamp.position.set(x, 32, z); lamp.target.position.set(FIELD_W / 2, 0, 60);
      this.scene.add(lamp); this.scene.add(lamp.target);
    }
  }

  buildBoards() {
    this.boardTex = canvasTex(1024, 256, (g, w, h) => {
      g.fillStyle = '#071018'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#e8c15a'; g.font = '900 64px Arial Black'; g.textAlign = 'center';
      g.fillText("ALEX'S GRIDIRON", w / 2, 110);
      g.fillStyle = '#d7e6f5'; g.font = '700 36px Arial'; g.fillText('EVERY POSITION  ·  EVERY SNAP', w / 2, 180);
    });
    for (const z of [-18, 138]) {
      const board = new THREE.Mesh(new THREE.PlaneGeometry(28, 7), new THREE.MeshBasicMaterial({ map: this.boardTex }));
      board.position.set(FIELD_W / 2, 16, z); board.rotation.y = z < 0 ? 0 : Math.PI; this.scene.add(board);
    }
  }

  buildPosts() {
    const mat = new THREE.MeshStandardMaterial({ color: '#f2d24a', roughness: 0.32, metalness: 0.45 });
    for (const z of [10, 110]) {
      const g = new THREE.Group(); g.position.set(FIELD_W / 2, 0, z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 4.2, 8), mat); pole.position.y = 2.1; g.add(pole);
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 6.2, 8), mat); bar.rotation.z = Math.PI / 2; bar.position.y = 3.4; g.add(bar);
      for (const sx of [-3.1, 3.1]) { const up = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 6.2, 8), mat); up.position.set(sx, 6.5, 0); g.add(up); }
      this.scene.add(g);
    }
  }

  buildRain() {
    const n = 2200, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = Math.random() * 90 - 16; pos[i * 3 + 1] = Math.random() * 26; pos[i * 3 + 2] = Math.random() * 150 - 12; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xc5d6ee, size: 0.07, transparent: true, opacity: 0.5 }));
    this.scene.add(this.rain);
  }

  buildBall() {
    const m = new THREE.MeshStandardMaterial({ color: '#6b3a1f', roughness: 0.42 });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), m);
    this.ball.scale.set(0.72, 0.72, 1.18); this.ball.castShadow = true; this.scene.add(this.ball);
  }

  setTeams(homeId, awayId, weather) {
    const home = teamById(homeId), away = teamById(awayId);
    const wet = weather === 'clear' ? 0.12 : weather === 'snow' ? 0.35 : 0.78;
    const map = this.fieldTex(home, away, wet);
    this.turf.material.map = map; this.turf.material.roughness = wet > 0.4 ? 0.22 : 0.68; this.turf.material.metalness = wet > 0.4 ? 0.18 : 0.04; this.turf.material.needsUpdate = true;
    this.rain.visible = weather === 'rain' || weather === 'snow' || weather === 'fog';
    if (weather === 'snow') this.rain.material.color.set('#ffffff');
    this.scene.fog.density = weather === 'fog' ? 0.016 : weather === 'rain' ? 0.007 : 0.004;
    this.home = home; this.away = away;
    for (const a of this.athletes) this.scene.remove(a.root);
    this.athletes = [];
  }

  setPlayArt(snap, show) {
    while (this.artGroup.children.length) this.artGroup.remove(this.artGroup.children[0]);
    if (!show || !snap || !snap.players) return;
    const play = snap.offPlay && playById(snap.offPlay);
    if (!play || !play.routes) return;
    const dir = snap.dir || 1;
    for (const p of snap.players) {
      const route = play.routes[p.role];
      if (!route || p.side !== 'off') continue;
      const pts = [];
      for (let i = 0; i <= 8; i++) {
        const rp = routePoint(route, i * 0.28, p.x < FIELD_W / 2 ? -1 : 1);
        pts.push(new THREE.Vector3(p.x + rp[0] * (dir > 0 ? 1 : -1), 0.08, p.z + rp[1] * dir));
      }
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xffe08a }));
      this.artGroup.add(line);
    }
  }

  sync(snap, user, dt = 1 / 60) {
    if (!snap || !snap.players || !this.assets) return;
    while (this.athletes.length < snap.players.length) {
      const a = new Athlete3D(this.assets, this.home, { num: 0, name: '', skin: '#c68642', role: 'WRX' });
      this.scene.add(a.root); this.athletes.push(a);
    }
    for (let i = 0; i < this.athletes.length; i++) {
      const p = snap.players[i];
      if (!p) { this.athletes[i].root.visible = false; continue; }
      this.athletes[i].root.visible = true;
      const team = p.team === 0 ? this.home : this.away;
      if (this.athletes[i].team !== team || this.athletes[i].look.num !== p.num || this.athletes[i].look.role !== p.role) {
        this.scene.remove(this.athletes[i].root);
        this.athletes[i] = new Athlete3D(this.assets, team, p); this.scene.add(this.athletes[i].root);
      }
      const hi = user && p.team === user.team && (user.mode === 'team' ? p.hasBall || p.role === user.role : p.role === user.role);
      this.athletes[i].pose({ ...p, vx: p.vx || 0, vz: p.vz || 0 }, dt, hi);
    }
    if (snap.ball) {
      this.ball.position.set(snap.ball.x, Math.max(0.16, snap.ball.y || 0.28), snap.ball.z);
      this.ball.rotation.x += 0.18;
    }
    this.setPlayArt(snap, snap.phase === 'presnap' || snap.phase === 'select');
    this.follow(snap, user);
  }

  follow(snap, user) {
    const b = snap.ball || { x: FIELD_W / 2, z: snap.los || 60 };
    let tx = b.x, tz = b.z;
    if (user && user.mode !== 'team') {
      const me = snap.players.find(p => p.team === user.team && p.role === user.role);
      if (me && snap.phase === 'live') { tx = me.x * 0.35 + b.x * 0.65; tz = me.z * 0.35 + b.z * 0.65; }
    }
    const dir = snap.dir || 1;
    let px, py, pz, lx = tx, lz = tz + 6 * dir;
    if (this.mode === 'overhead') { px = tx; py = 28; pz = tz - 0.2 * dir; lz = tz; }
    else if (this.mode === 'sideline') { px = -5; py = 6.5; pz = tz; }
    else if (this.mode === 'player') { px = tx; py = 2.6; pz = tz - 3.4 * dir; }
    else { px = tx + 1.2; py = 6.4; pz = tz - 13.5 * dir; } // behind the offense
    const snapCam = !this._aimed; this._aimed = true;
    this.cam.position.lerp(new THREE.Vector3(px, py, pz), snapCam ? 1 : 0.1);
    this.look.lerp(new THREE.Vector3(lx, 1.3, lz), snapCam ? 1 : 0.14);
    if (this.shake > 0) { this.cam.position.x += (Math.random() - 0.5) * this.shake; this.shake *= 0.88; }
    this.cam.lookAt(this.look);
    this.key.target.position.set(tx, 0, tz);
    this.key.position.set(tx + 12, 28, tz - 8);
  }

  tick(dt, weather) {
    this.t += dt;
    if (this.rain && this.rain.visible) {
      const a = this.rain.geometry.attributes.position.array;
      for (let i = 0; i < a.length; i += 3) {
        a[i + 1] -= dt * (weather === 'snow' ? 4 : 16);
        a[i] += dt * 1.2;
        if (a[i + 1] < 0) { a[i + 1] = 18 + Math.random() * 6; }
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
    this.frames++; this.acc += dt;
    if (this.acc > 1) {
      this.fps = this.frames / this.acc; this.frames = 0; this.acc = 0;
      if (this.fps < 28 && this.quality !== 'low') this.setQuality(this.quality === 'high' ? 'med' : 'low');
    }
  }

  render() { if (this.composer) this.composer.render(); else this.renderer.render(this.scene, this.cam); }
}
