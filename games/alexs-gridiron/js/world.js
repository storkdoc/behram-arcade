/* Night bowl: packed home crowd, light towers, goalposts at the back of the end zone,
   striped turf with thin hashes, and a broadcast camera behind the offense. */
import * as THREE from '../vendor/three/three.module.min.js';
import { EffectComposer } from '../vendor/three/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/three/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/three/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/three/postprocessing/OutputPass.js';
import { mergeGeometries } from '../vendor/three/utils/BufferGeometryUtils.js';
import { Athlete3D, loadPlayerAssets } from './athletes.js';
import { FIELD_W } from './sim.js';
import { teamById } from './teams.js';
import { playById, artPoint } from './plays.js';

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

const ROW_RISE = 1.22;
const ROW_DEPTH = 1.18;
const SEAT_ROWS = 13;
const FAN_ROWS = 12;

function fanBody() {
  const torso = new THREE.BoxGeometry(0.26, 0.34, 0.16);
  torso.translate(0, 0.46, 0);
  const shoulder = new THREE.BoxGeometry(0.34, 0.09, 0.16);
  shoulder.translate(0, 0.62, 0);
  const lap = new THREE.BoxGeometry(0.24, 0.11, 0.22);
  lap.translate(0, 0.24, 0.05);
  const armL = new THREE.BoxGeometry(0.07, 0.24, 0.07);
  armL.translate(-0.18, 0.44, 0.03);
  const armR = new THREE.BoxGeometry(0.07, 0.24, 0.07);
  armR.translate(0.18, 0.44, 0.03);
  return mergeGeometries([torso, shoulder, lap, armL, armR]);
}
function fanHead() {
  const head = new THREE.SphereGeometry(0.15, 10, 8);
  head.translate(0, 0.82, 0.02);
  const hair = new THREE.SphereGeometry(0.11, 8, 6);
  hair.scale(1.08, 0.55, 1.02);
  hair.translate(0, 0.91, -0.01);
  return mergeGeometries([head, hair]);
}
function fanLegs() {
  const legs = new THREE.BoxGeometry(0.26, 0.20, 0.22);
  legs.translate(0, 0.11, 0.04);
  return legs;
}

export class World {
  constructor(canvas, quality = 'high') {
    this.canvas = canvas;
    this.quality = quality;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low', powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.28;
    r.shadowMap.enabled = quality !== 'low';
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(42, 1, 0.1, 700);
    this.cam.position.set(FIELD_W / 2, 8, 40);
    this.look = new THREE.Vector3(FIELD_W / 2, 1, 60);
    this.athletes = [];
    this.assets = null;
    this.mode = 'broadcast';
    this.shake = 0;
    this.t = 0;
    this.fps = 60;
    this.acc = 0;
    this.frames = 0;
    this.build();
    this.setQuality(quality);
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  async loadPlayers() {
    this.assets = await loadPlayerAssets();
    this.warmAthletes();
  }

  warmAthletes() {
    if (!this.assets || this.athletes.length) return;
    const home = this.home || teamById('hk');
    for (let i = 0; i < 22; i++) {
      const a = new Athlete3D(this.assets, home, { num: i + 1, name: '', skin: '#c68642', role: 'WRX' });
      a.root.visible = false;
      a.root.position.set(FIELD_W / 2, 0, 60);
      this.scene.add(a.root);
      this.athletes.push(a);
    }
    // Compile the kit shaders before the snap so the first live frame is not a multi-second stall.
    this.renderer.compile(this.scene, this.cam);
    this.render();
    for (const a of this.athletes) a.root.visible = false;
  }

  setQuality(q) {
    this.quality = q;
    const r = this.renderer;
    r.setPixelRatio(Math.min(devicePixelRatio || 1, q === 'high' ? 1.25 : q === 'med' ? 1.1 : 1));
    r.shadowMap.enabled = q !== 'low';
    if (this.rain) this.rain.visible = q !== 'low';
    if (this.crowd) {
      const n = this.crowdMax || this.crowd.count;
      this.crowd.count = q === 'low' ? Math.min(n, 2800) : q === 'med' ? Math.min(n, 5600) : n;
    }
    if (this.crowdHeads) this.crowdHeads.count = this.crowd.count;
    if (this.crowdLegs) this.crowdLegs.count = this.crowd.count;
    this.composer = null;
    if (q === 'high') {
      try {
        const c = new EffectComposer(r);
        c.addPass(new RenderPass(this.scene, this.cam));
        this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.18, 0.6, 0.92);
        c.addPass(this.bloom);
        c.addPass(new OutputPass());
        this.composer = c;
      } catch (e) { this.composer = null; }
    }
    this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.cam.fov = h > w ? 58 : 44;
    this.cam.updateProjectionMatrix();
    if (this.boards) for (const board of this.boards) board.position.y = h > w ? 11.4 : 7.3;
    if (this.composer) this.composer.setSize(w, h);
  }

  fieldTex(home, away, wet) {
    return canvasTex(1024, 2048, (g, w, h) => {
      const Z = z => (z / 120) * h;
      const X = x => (x / FIELD_W) * w;
      for (let yd = 0; yd < 120; yd += 5) {
        const dark = ((yd / 5) | 0) % 2 === 0;
        g.fillStyle = wet > 0.4
          ? (dark ? '#1a5c32' : '#247544')
          : (dark ? '#1f6b34' : '#2f8a46');
        g.fillRect(0, Z(yd), w, Z(yd + 5) - Z(yd) + 1);
      }
      g.strokeStyle = 'rgba(255,255,255,.08)';
      g.lineWidth = 1.4;
      for (let x = 0; x < w; x += 5) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x + ((x * 13) % 7) - 3, h);
        g.stroke();
      }
      g.strokeStyle = 'rgba(8,28,14,.10)';
      g.lineWidth = 1;
      for (let y = 0; y < h; y += 6) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(w, y + ((y * 7) % 5) - 2);
        g.stroke();
      }
      const img = g.getImageData(0, 0, w, h);
      const d = img.data;
      for (let i = 0; i < d.length; i += 16) {
        const n = ((i * 17) % 23) - 11;
        d[i] = Math.max(0, Math.min(255, d[i] + n));
        d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + (n >> 1)));
        d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + (n >> 2)));
      }
      g.putImageData(img, 0, 0);
      const wear = g.createLinearGradient(w * 0.36, 0, w * 0.64, 0);
      wear.addColorStop(0, 'rgba(70,52,22,0)');
      wear.addColorStop(0.5, 'rgba(62,46,18,.22)');
      wear.addColorStop(1, 'rgba(70,52,22,0)');
      g.fillStyle = wear;
      g.fillRect(0, 0, w, h);

      const wash = (hex) => {
        g.fillStyle = hex;
        g.globalAlpha = 0.72;
        g.fillRect(0, 0, w, h);
        g.globalAlpha = 1;
      };
      g.save(); g.beginPath(); g.rect(0, Z(0), w, Z(10) - Z(0)); g.clip(); wash(home.pri); g.restore();
      g.save(); g.beginPath(); g.rect(0, Z(110), w, h - Z(110)); g.clip(); wash(away.pri); g.restore();
      g.fillStyle = 'rgba(255,255,255,.92)';
      g.font = '900 52px Arial Black, Arial';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.save(); g.translate(w / 2, Z(5)); g.fillText(home.name.toUpperCase(), 0, 0); g.restore();
      g.save(); g.translate(w / 2, Z(115)); g.rotate(Math.PI); g.fillText(away.name.toUpperCase(), 0, 0); g.restore();

      g.strokeStyle = 'rgba(255,255,255,.96)';
      g.lineWidth = 3;
      g.strokeRect(X(0.15), Z(0.15), X(FIELD_W - 0.15) - X(0.15), Z(119.85) - Z(0.15));
      g.lineWidth = 4;
      g.beginPath(); g.moveTo(X(0.15), Z(10)); g.lineTo(X(FIELD_W - 0.15), Z(10)); g.stroke();
      g.beginPath(); g.moveTo(X(0.15), Z(110)); g.lineTo(X(FIELD_W - 0.15), Z(110)); g.stroke();

      const paintNum = (text, x, z, rot) => {
        g.save();
        g.translate(x, Z(z));
        g.rotate(rot);
        g.font = '900 96px Arial Black, Arial';
        g.lineWidth = 6;
        g.strokeStyle = 'rgba(8,24,12,.7)';
        g.strokeText(text, 0, 0);
        g.fillStyle = 'rgba(255,255,255,.96)';
        g.fillText(text, 0, 0);
        g.restore();
      };
      g.strokeStyle = 'rgba(255,255,255,.96)';
      for (let yd = 0; yd <= 100; yd += 5) {
        const z = 10 + yd;
        g.lineWidth = yd % 10 === 0 ? 3 : 2;
        g.beginPath(); g.moveTo(X(0.2), Z(z)); g.lineTo(X(FIELD_W - 0.2), Z(z)); g.stroke();
        if (yd % 10 === 0 && yd > 0 && yd < 100) {
          const n = String(yd <= 50 ? yd : 100 - yd);
          paintNum(n, X(9.4), z, -Math.PI / 2);
          paintNum(n, X(FIELD_W - 9.4), z, Math.PI / 2);
          g.fillStyle = 'rgba(255,255,255,.95)';
          g.font = '900 16px Arial Black, Arial';
          g.textAlign = 'center';
          const arrow = yd < 50 ? '◀' : yd > 50 ? '▶' : '';
          if (arrow) {
            g.fillText(arrow, X(11.2), Z(z) + 8);
            g.fillText(arrow, X(FIELD_W - 11.2), Z(z) + 8);
          }
        }
      }
      g.fillStyle = 'rgba(255,255,255,.95)';
      const hash = 11.79;
      for (let yd = 1; yd < 100; yd++) {
        if (yd % 5 === 0) continue;
        const z = 10 + yd;
        const tick = (x, len) => g.fillRect(X(x) - 1, Z(z) - len / 2, 2, len);
        tick(FIELD_W / 2 - hash, 16);
        tick(FIELD_W / 2 + hash, 16);
        tick(1.05, 10);
        tick(FIELD_W - 1.05, 10);
      }
      g.strokeStyle = home.sec;
      g.lineWidth = 4;
      g.beginPath(); g.arc(w / 2, Z(60), 24, 0, Math.PI * 2); g.stroke();
      g.fillStyle = home.sec;
      g.font = '900 20px Arial Black, Arial';
      g.fillText(home.abbr, w / 2, Z(60));
    });
  }

  build() {
    const S = this.scene;
    S.fog = new THREE.FogExp2(0x070b14, 0.0085);
    S.background = new THREE.Color('#05070d');
    const sky = new THREE.Mesh(new THREE.SphereGeometry(380, 24, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { top: { value: new THREE.Color('#02040a') }, bot: { value: new THREE.Color('#121a2c') } },
      vertexShader: 'varying vec3 vP; void main(){ vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top,bot; varying vec3 vP; void main(){ float h=clamp(vP.y*0.9+0.12,0.0,1.0); gl_FragColor=vec4(mix(bot,top,h),1.0); }',
    }));
    S.add(sky);
    S.add(new THREE.HemisphereLight(0xc5d6f0, 0x24301c, 0.95));
    const fill = new THREE.DirectionalLight(0xdde7ff, 0.55);
    fill.position.set(-20, 16, 10);
    S.add(fill);
    const key = this.key = new THREE.DirectionalLight(0xfff4dc, 2.15);
    key.position.set(18, 42, 28);
    key.castShadow = true;
    key.shadow.mapSize.set(1536, 1536);
    key.shadow.camera.left = -36; key.shadow.camera.right = 36;
    key.shadow.camera.top = 36; key.shadow.camera.bottom = -36;
    key.shadow.bias = -0.0004;
    S.add(key); S.add(key.target);

    this.turf = new THREE.Mesh(
      new THREE.PlaneGeometry(FIELD_W, 120).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.72, metalness: 0.02 })
    );
    this.turf.position.set(FIELD_W / 2, 0, 60);
    this.turf.receiveShadow = true;
    S.add(this.turf);
    const apron = new THREE.Mesh(
      new THREE.PlaneGeometry(120, 190).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#102416', roughness: 0.96 })
    );
    apron.position.set(FIELD_W / 2, -0.05, 60);
    S.add(apron);

    this.losLine = new THREE.Mesh(
      new THREE.PlaneGeometry(FIELD_W - 0.4, 0.18).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x3d8cff, transparent: true, opacity: 0.9 })
    );
    this.fdLine = new THREE.Mesh(
      new THREE.PlaneGeometry(FIELD_W - 0.4, 0.16).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffe14a, transparent: true, opacity: 0.92 })
    );
    this.losLine.position.y = 0.03;
    this.fdLine.position.y = 0.035;
    S.add(this.losLine); S.add(this.fdLine);

    this.buildBowl();
    this.buildCrowd();
    this.buildSideline();
    this.buildTowers();
    this.buildBoards();
    this.buildPosts();
    this.buildRain();
    this.buildBall();
    this.artGroup = new THREE.Group();
    S.add(this.artGroup);
  }

  buildBowl() {
    const seat = new THREE.MeshStandardMaterial({ color: '#243656', roughness: 0.86 });
    const concrete = new THREE.MeshStandardMaterial({ color: '#2c3a52', roughness: 0.9 });
    const addBank = (place) => {
      for (let i = 0; i < SEAT_ROWS; i++) {
        const row = new THREE.Mesh(
          place.axis === 'x' ? new THREE.BoxGeometry(1.08, 0.42, place.len) : new THREE.BoxGeometry(place.len, 0.42, 1.08),
          i % 2 ? seat : concrete
        );
        const y = 0.78 + i * ROW_RISE;
        const d = place.d0 + i * ROW_DEPTH;
        row.position.set(place.x, y, place.z);
        if (place.axis === 'x') row.position.x = place.x + Math.sign(place.x - FIELD_W / 2) * d;
        else row.position.z = place.z + Math.sign(place.z - 60) * d;
        row.receiveShadow = true;
        this.scene.add(row);
      }
      const back = place.d0 + SEAT_ROWS * ROW_DEPTH + 1.2;
      const wall = new THREE.Mesh(
        new THREE.BoxGeometry(place.axis === 'x' ? 1.4 : place.len + 4, 18, place.axis === 'x' ? place.len + 4 : 1.4),
        concrete
      );
      wall.position.set(
        place.axis === 'x' ? place.x + Math.sign(place.x - FIELD_W / 2) * back : place.x,
        10,
        place.axis === 'z' ? place.z + Math.sign(place.z - 60) * back : place.z
      );
      this.scene.add(wall);
      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(place.axis === 'x' ? 8 : place.len + 6, 0.4, place.axis === 'x' ? place.len + 6 : 8),
        new THREE.MeshStandardMaterial({ color: '#0c1018', roughness: 0.7, metalness: 0.2 })
      );
      roof.position.copy(wall.position);
      roof.position.y = 19.2;
      if (place.axis === 'x') roof.position.x -= Math.sign(place.x - FIELD_W / 2) * 3;
      else roof.position.z -= Math.sign(place.z - 60) * 3;
      this.scene.add(roof);
    };
    addBank({ axis: 'x', x: -6, z: 60, len: 156, d0: 3.2 });
    addBank({ axis: 'x', x: FIELD_W + 6, z: 60, len: 156, d0: 3.2 });
    addBank({ axis: 'z', x: FIELD_W / 2, z: -4, len: 86, d0: 3.2 });
    addBank({ axis: 'z', x: FIELD_W / 2, z: 124, len: 86, d0: 3.2 });
  }

  buildCrowd() {
    const spots = [];
    const rows = FAN_ROWS;
    const rnd = (n) => {
      const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
    for (let row = 0; row < rows; row++) {
      const y = 1.08 + row * ROW_RISE;
      const d = 3.05 + row * ROW_DEPTH;
      for (let i = 0; i < 300; i++) {
        if (i % 37 === 0) continue;
        const seed = row * 1000 + i;
        if (rnd(seed) < 0.035) continue;
        const z = 0.6 + i * 0.50 + (rnd(seed + 3) - 0.5) * 0.08;
        const lean = (rnd(seed + 5) - 0.5) * 0.16;
        const scale = 1.10 + rnd(seed + 9) * 0.12;
        const stand = rnd(seed + 11) > 0.90 ? 1.22 : 1;
        // Sit on the field side of the tread so the seat box does not hide the fan.
        spots.push([-6 - d + 0.52 + (rnd(seed + 7) - 0.5) * 0.08, y, z, Math.PI / 2 + lean, scale, stand]);
        spots.push([FIELD_W + 6 + d - 0.52 + (rnd(seed + 8) - 0.5) * 0.08, y, z, -Math.PI / 2 + lean, scale, stand]);
      }
      for (let i = 0; i < 148; i++) {
        if (i % 31 === 0) continue;
        const seed = 50000 + row * 1000 + i;
        if (rnd(seed) < 0.035) continue;
        const x = 0.4 + i * 0.50 + (rnd(seed + 2) - 0.5) * 0.08;
        const lean = (rnd(seed + 4) - 0.5) * 0.14;
        const scale = 1.10 + rnd(seed + 6) * 0.12;
        const stand = rnd(seed + 12) > 0.90 ? 1.22 : 1;
        spots.push([x, y, -4 - d + 0.52, lean, scale, stand]);
        spots.push([x, y, 124 + d - 0.52, Math.PI + lean, scale, stand]);
      }
    }
    // Spread seats through the list so a lower quality count still fills every row.
    spots.sort((a, b) => {
      const ha = Math.sin(a[0] * 12.9898 + a[2] * 78.233) * 43758.5453;
      const hb = Math.sin(b[0] * 12.9898 + b[2] * 78.233) * 43758.5453;
      return (ha - Math.floor(ha)) - (hb - Math.floor(hb));
    });
    this.crowdMax = spots.length;
    this.crowdSpots = spots;
    const crowd = this.crowd = new THREE.InstancedMesh(
      fanBody(),
      new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x1a1e28 }),
      spots.length
    );
    const heads = this.crowdHeads = new THREE.InstancedMesh(
      fanHead(),
      new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x2a221c }),
      spots.length
    );
    const legs = this.crowdLegs = new THREE.InstancedMesh(
      fanLegs(),
      new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x12141a }),
      spots.length
    );
    const dummy = new THREE.Object3D();
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      dummy.position.set(s[0], s[1], s[2]);
      dummy.rotation.set(0, s[3], 0);
      dummy.scale.set(s[4] || 1, (s[4] || 1) * (s[5] || 1), s[4] || 1);
      dummy.updateMatrix();
      crowd.setMatrixAt(i, dummy.matrix);
      heads.setMatrixAt(i, dummy.matrix);
      legs.setMatrixAt(i, dummy.matrix);
    }
    crowd.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
    legs.instanceMatrix.needsUpdate = true;
    crowd.frustumCulled = false;
    heads.frustumCulled = false;
    legs.frustumCulled = false;
    crowd.computeBoundingSphere();
    heads.computeBoundingSphere();
    legs.computeBoundingSphere();
    this.scene.add(crowd);
    this.scene.add(heads);
    this.scene.add(legs);
    this.paintCrowd(teamById('hk'), teamById('ir'));
  }

  paintCrowd(home, away) {
    if (!this.crowd) return;
    const col = new THREE.Color();
    const homeC = new THREE.Color(home.crowd || home.pri);
    const homeS = new THREE.Color(home.sec);
    const awayC = new THREE.Color(away.pri);
    const skins = ['#f0c7a0', '#c68642', '#8d5524', '#5c3317', '#e0ac7e', '#a86b3c'];
    for (let i = 0; i < this.crowdMax; i++) {
      const r = (i * 47 + 13) % 100;
      if (r < 52) col.copy(homeC).offsetHSL(((i % 9) - 4) * 0.012, -0.04, ((i % 7) - 3) * 0.035);
      else if (r < 68) col.copy(homeS).offsetHSL(0, -0.12, -0.04 + ((i % 5) - 2) * 0.025);
      else if (r < 86) col.setHSL(0.08, 0.10, 0.22 + (i % 6) * 0.04);
      else if (r < 94) col.setHSL(0.58, 0.08, 0.18 + (i % 4) * 0.04);
      else col.copy(awayC).offsetHSL(0, -0.05, -0.02);
      this.crowd.setColorAt(i, col);
      col.setHSL(0.08, 0.08, 0.08 + (i % 4) * 0.03);
      if (this.crowdLegs) this.crowdLegs.setColorAt(i, col);
      if ((i * 13) % 11 === 0) col.copy(homeC).offsetHSL(0, 0, 0.04);
      else col.set(skins[i % skins.length]);
      if (this.crowdHeads) this.crowdHeads.setColorAt(i, col);
    }
    this.crowd.instanceColor.needsUpdate = true;
    if (this.crowdHeads && this.crowdHeads.instanceColor) this.crowdHeads.instanceColor.needsUpdate = true;
    if (this.crowdLegs && this.crowdLegs.instanceColor) this.crowdLegs.instanceColor.needsUpdate = true;
  }

  buildSideline() {
    const bench = new THREE.MeshStandardMaterial({ color: '#1c2230', roughness: 0.72 });
    for (const x of [-3.4, FIELD_W + 3.4]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.42, 22), bench);
      b.position.set(x, 0.28, 60);
      this.scene.add(b);
    }
  }

  buildTowers() {
    for (const [x, z] of [[-16, 6], [FIELD_W + 16, 6], [-16, 114], [FIELD_W + 16, 114]]) {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.32, 0.48, 36, 8),
        new THREE.MeshStandardMaterial({ color: '#2c3340', metalness: 0.45, roughness: 0.4 })
      );
      pole.position.set(x, 18, z);
      this.scene.add(pole);
      const rack = new THREE.Mesh(
        new THREE.BoxGeometry(4.2, 1.8, 0.5),
        new THREE.MeshStandardMaterial({ color: '#111', emissive: '#fff6d8', emissiveIntensity: 2.2 })
      );
      rack.position.set(x, 36.2, z);
      this.scene.add(rack);
      const glow = new THREE.Mesh(
        new THREE.SphereGeometry(1.6, 10, 8),
        new THREE.MeshBasicMaterial({ color: '#fff4cc', transparent: true, opacity: 0.55 })
      );
      glow.position.set(x, 36.2, z);
      this.scene.add(glow);
      const lamp = new THREE.SpotLight(0xfff1cc, 3.2, 170, 0.72, 0.4, 1.05);
      lamp.position.set(x, 36, z);
      lamp.target.position.set(FIELD_W / 2, 0, 60);
      this.scene.add(lamp);
      this.scene.add(lamp.target);
    }
  }

  buildBoards() {
    this.boardTex = canvasTex(1024, 256, (g, w, h) => {
      g.fillStyle = '#071018';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#e8c15a';
      g.font = '900 64px Arial Black';
      g.textAlign = 'center';
      g.fillText("ALEX'S GRIDIRON", w / 2, 110);
      g.fillStyle = '#d7e6f5';
      g.font = '700 36px Arial';
      g.fillText('EVERY POSITION   ·   EVERY SNAP', w / 2, 180);
    });
    this.boards = [];
    for (const z of [-22, 142]) {
      const board = new THREE.Mesh(new THREE.PlaneGeometry(32, 8), new THREE.MeshBasicMaterial({ map: this.boardTex }));
      board.position.set(FIELD_W / 2, 7.3, z);
      board.rotation.y = z < 0 ? 0 : Math.PI;
      this.scene.add(board);
      this.boards.push(board);
    }
    const bank = new THREE.MeshStandardMaterial({ color: '#1a1e28', emissive: '#fff3c4', emissiveIntensity: 1.8 });
    for (const z of [-18.5, 138.5]) {
      for (const x of [8, 18, 28, 38, 46]) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.7, 0.4), bank);
        lamp.position.set(x, 16.4, z);
        this.scene.add(lamp);
      }
    }
  }

  buildPosts() {
    const mat = new THREE.MeshStandardMaterial({ color: '#f0c93a', roughness: 0.3, metalness: 0.5 });
    // Back of each end zone: z = 0 and z = 120. Goal lines stay at z = 10 and z = 110.
    for (const z of [0.45, 119.55]) {
      const g = new THREE.Group();
      g.position.set(FIELD_W / 2, 0, z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 3.6, 8), mat);
      pole.position.y = 1.8;
      g.add(pole);
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 6.17, 8), mat);
      bar.rotation.z = Math.PI / 2;
      bar.position.y = 3.4;
      g.add(bar);
      for (const sx of [-3.08, 3.08]) {
        const up = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 7.4, 8), mat);
        up.position.set(sx, 7.1, 0);
        g.add(up);
      }
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.8, 8), new THREE.MeshStandardMaterial({ color: '#1a2744' }));
      pad.position.y = 0.9;
      g.add(pad);
      this.scene.add(g);
    }
  }

  buildRain() {
    const n = 2400, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = Math.random() * 90 - 16;
      pos[i * 3 + 1] = Math.random() * 26;
      pos[i * 3 + 2] = Math.random() * 150 - 12;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xc5d6ee, size: 0.06, transparent: true, opacity: 0.42 }));
    this.scene.add(this.rain);
  }

  buildBall() {
    const m = new THREE.MeshStandardMaterial({ color: '#6b3a1f', roughness: 0.42 });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), m);
    this.ball.scale.set(0.72, 0.72, 1.18);
    this.ball.castShadow = true;
    this.scene.add(this.ball);
  }

  setTeams(homeId, awayId, weather) {
    const home = teamById(homeId), away = teamById(awayId);
    const wet = weather === 'clear' ? 0.12 : weather === 'snow' ? 0.35 : 0.78;
    const map = this.fieldTex(home, away, wet);
    this.turf.material.map = map;
    this.turf.material.roughness = wet > 0.4 ? 0.28 : 0.74;
    this.turf.material.metalness = wet > 0.4 ? 0.12 : 0.02;
    this.turf.material.needsUpdate = true;
    this.rain.visible = weather === 'rain' || weather === 'snow' || weather === 'fog';
    if (weather === 'snow') this.rain.material.color.set('#ffffff');
    this.scene.fog.density = weather === 'fog' ? 0.016 : weather === 'rain' ? 0.008 : 0.0045;
    this.home = home;
    this.away = away;
    this.paintCrowd(home, away);
  }

  setPlayArt(snap, show) {
    const key = !show || !snap || !snap.players ? '' : [
      snap.offPlay || '', snap.dir || 1, snap.phase || '',
      snap.players.filter(p => p.side === 'off').map(p => p.role + ':' + p.x.toFixed(2) + ':' + p.z.toFixed(2)).join(','),
    ].join('|');
    if (key === this._artKey) return;
    this._artKey = key;
    while (this.artGroup.children.length) {
      const ch = this.artGroup.children[0];
      this.artGroup.remove(ch);
      if (ch.geometry) ch.geometry.dispose();
    }
    if (!show || !snap || !snap.players) return;
    const play = snap.offPlay && playById(snap.offPlay);
    if (!play || !play.routes) return;
    const dir = snap.dir || 1;
    for (const p of snap.players) {
      const route = play.routes[p.role];
      if (!route || p.side !== 'off') continue;
      const pts = [];
      for (let i = 0; i <= 12; i++) {
        const rp = artPoint(route, i * 0.22, p.x < FIELD_W / 2 ? -1 : 1);
        pts.push(new THREE.Vector3(p.x + rp[0] * (dir > 0 ? 1 : -1), play.id === 'dive' ? 1.05 : 0.34, p.z + rp[1] * dir));
      }
      const span = pts[0].distanceTo(pts[pts.length - 1]);
      if (span < 0.6) {
        pts.length = 0;
        pts.push(new THREE.Vector3(p.x, 0.22, p.z));
        pts.push(new THREE.Vector3(p.x, 0.22, p.z + 2.6 * dir));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const paint = () => new THREE.MeshBasicMaterial({ color: 0xfff200, depthTest: play.id !== 'dive', depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, play.id === 'dive' ? 0.34 : 0.22, 6, false), paint());
      tube.renderOrder = 6;
      tube.frustumCulled = false;
      this.artGroup.add(tube);
      const tip = pts[pts.length - 1];
      const prev = pts[pts.length - 2];
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.62, 8), paint());
      arrow.position.copy(tip);
      arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tip.clone().sub(prev).normalize());
      arrow.renderOrder = 6;
      arrow.frustumCulled = false;
      this.artGroup.add(arrow);
    }
    const carrierRole = play.carrier || (play.type === 'run' ? 'HB' : null);
    const carrier = carrierRole && snap.players.find(p => p.side === 'off' && p.role === carrierRole);
    if (carrier && play.type === 'run') {
      const hole = play.hole || 0;
      const reach = play.id === 'dive' ? 9.2 : 5.5;
      const z1 = carrier.z + reach * dir;
      const pts = [
        new THREE.Vector3(carrier.x, play.id === 'dive' ? 1.05 : 0.42, carrier.z),
        new THREE.Vector3(carrier.x + hole * 0.35 * (dir > 0 ? 1 : -1), play.id === 'dive' ? 1.05 : 0.42, carrier.z + 2.6 * dir),
        new THREE.Vector3(carrier.x + hole * (dir > 0 ? 1 : -1), play.id === 'dive' ? 1.05 : 0.42, z1),
      ];
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, play.id === 'dive' ? 0.38 : 0.22, 6, false),
        new THREE.MeshBasicMaterial({ color: 0xfff200, depthTest: play.id !== 'dive', depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })
      );
      tube.renderOrder = 6;
      tube.frustumCulled = false;
      this.artGroup.add(tube);
    }
  }

  sync(snap, user, dt = 1 / 60) {
    if (!snap || !snap.players || !this.assets) return;
    while (this.athletes.length < snap.players.length) {
      const a = new Athlete3D(this.assets, this.home, { num: 0, name: '', skin: '#c68642', role: 'WRX' });
      this.scene.add(a.root);
      this.athletes.push(a);
    }
    for (let i = 0; i < this.athletes.length; i++) {
      const p = snap.players[i];
      if (!p) { this.athletes[i].root.visible = false; continue; }
      this.athletes[i].root.visible = true;
      const team = p.team === 0 ? this.home : this.away;
      if (this.athletes[i].team !== team || this.athletes[i].look.num !== p.num || this.athletes[i].look.role !== p.role) {
        this.scene.remove(this.athletes[i].root);
        this.athletes[i] = new Athlete3D(this.assets, team, p);
        this.scene.add(this.athletes[i].root);
      }
      const hi = user && p.team === user.team && (user.mode === 'team' ? p.hasBall || p.role === user.role : p.role === user.role);
      this.athletes[i].pose({ ...p, phase: snap.phase, vx: p.vx || 0, vz: p.vz || 0 }, dt, hi);
    }
    if (snap.ball) {
      this.ball.position.set(snap.ball.x, Math.max(0.16, snap.ball.y || 0.28), snap.ball.z);
      this.ball.rotation.x += 0.18;
    }
    const los = snap.los != null ? snap.los : (snap.dir > 0 ? 10 + (snap.ballOn || 25) : 110 - (snap.ballOn || 25));
    const fd = snap.firstDownZ != null ? snap.firstDownZ : los + (snap.toGo || 10) * (snap.dir || 1);
    this.losLine.position.set(FIELD_W / 2, 0.03, los);
    this.fdLine.position.set(FIELD_W / 2, 0.035, Math.max(0.4, Math.min(119.6, fd)));
    const showLines = snap.phase === 'presnap' || snap.phase === 'live' || snap.phase === 'select';
    this.losLine.visible = showLines;
    this.fdLine.visible = showLines && !snap.stPlay;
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
    let px, py, pz, lx = tx, lz = tz + 8 * dir;
    if (this.mode === 'overhead') { px = tx; py = 32; pz = tz - 0.2 * dir; lz = tz; }
    else if (this.mode === 'sideline') { px = -6; py = 7.2; pz = tz; lz = tz + 4 * dir; }
    else if (this.mode === 'player') { px = tx; py = 2.35; pz = tz - 3.1 * dir; lz = tz + 2.2 * dir; }
    else if (snap.phase === 'presnap' || snap.phase === 'select') {
      px = tx + 0.15; py = 6.6; pz = tz - 14.6 * dir; lz = tz + 12 * dir;
    } else { px = tx + 1.1; py = 6.2; pz = tz - 14.2 * dir; lz = tz + 8 * dir; }
    const snapCam = !this._aimed;
    this._aimed = true;
    this.cam.position.lerp(new THREE.Vector3(px, py, pz), snapCam ? 1 : 0.1);
    this.look.lerp(new THREE.Vector3(lx, 2.05, lz), snapCam ? 1 : 0.14);
    if (this.shake > 0) { this.cam.position.x += (Math.random() - 0.5) * this.shake; this.shake *= 0.88; }
    this.cam.lookAt(this.look);
    this.key.target.position.set(tx, 0, tz);
    this.key.position.set(tx + 12, 30, tz - 8);
  }

  tick(dt, weather) {
    const rainDt = Math.min(dt, 0.05);
    this.t += rainDt;
    if (this.rain && this.rain.visible) {
      const a = this.rain.geometry.attributes.position.array;
      for (let i = 0; i < a.length; i += 3) {
        a[i + 1] -= rainDt * (weather === 'snow' ? 4 : 16);
        a[i] += rainDt * 1.2;
        if (a[i + 1] < 0) a[i + 1] = 18 + Math.random() * 6;
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
    this.frames++;
    this.acc += dt;
    if (this.acc > 1) {
      this.fps = this.frames / this.acc;
      this.frames = 0;
      this.acc = 0;
      if (this.fps < 28 && this.quality !== 'low') {
        this.slow = (this.slow || 0) + 1;
        if (this.slow >= 2) this.setQuality(this.quality === 'high' ? 'med' : 'low');
      } else this.slow = 0;
    }
  }

  render() { if (this.composer) this.composer.render(); else this.renderer.render(this.scene, this.cam); }
}
