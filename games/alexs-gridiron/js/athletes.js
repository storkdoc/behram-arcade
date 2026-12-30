/* Rigged Quaternius players (CC0). The body mesh is painted as a fitted uniform
   from skin weights, so the jersey, pants, socks and cleats move with the body.
   Helmet, pads and numbers are parented to the head and chest bones. */
import * as THREE from '../vendor/three/three.module.min.js';
import { GLTFLoader } from '../vendor/three/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from '../vendor/three/utils/SkeletonUtils.js';

const CLIP = {
  stance: 'Crouch_Idle_Loop',
  idle: 'Idle_Loop',
  jog: 'Jog_Fwd_Loop',
  sprint: 'Sprint_Loop',
  block: 'Push_Loop',
  punch: 'Punch_Jab',
  throw: 'Spell_Simple_Shoot',
  catch: 'Interact',
  hit: 'Hit_Chest',
  fall: 'Death01',
  kneel: 'Fixing_Kneeling',
};

const KIT = { skin: 0, jersey: 1, pants: 2, sock: 3, cleat: 4, sleeve: 5 };

let shared = null;

export async function loadPlayerAssets() {
  if (shared) return shared;
  const loader = new GLTFLoader();
  const [body, anim] = await Promise.all([
    loader.loadAsync('assets/models/Superhero_Male_FullBody.gltf'),
    loader.loadAsync('assets/models/anims.glb'),
  ]);
  tagKit(body.scene);
  const clips = {};
  for (const c of anim.animations) clips[c.name] = c;
  shared = { body: body.scene, clips };
  return shared;
}

function regionOf(bone, y) {
  if (/^(Head|neck)/.test(bone) || /^(hand_|index_|middle_|ring_|pinky_|thumb_)/.test(bone)) return KIT.skin;
  if (/^(foot_|ball_)/.test(bone) || y < 0.11) return KIT.cleat;
  if (/^calf_/.test(bone)) return y < 0.50 ? KIT.sock : KIT.pants;
  if (/^thigh_/.test(bone)) return KIT.pants;
  if (bone === 'pelvis') return y < 1.08 ? KIT.pants : KIT.jersey;
  if (/^lowerarm_/.test(bone)) return KIT.sleeve;
  if (/^upperarm_/.test(bone)) return KIT.sleeve;
  if (/^(upperarm_|clavicle_|spine_)/.test(bone)) return KIT.jersey;
  if (y > 1.52) return KIT.skin;
  if (y > 1.02) return KIT.jersey;
  if (y > 0.46) return KIT.pants;
  if (y > 0.11) return KIT.sock;
  return KIT.cleat;
}

function tagKit(root) {
  root.traverse(o => {
    if (!o.isSkinnedMesh || !o.geometry || !o.geometry.attributes.skinIndex) return;
    if (!/SuperHero|Sphere/.test(o.name) && o.material && o.material.name !== 'MI_Superhero_Male') return;
    const geo = o.geometry;
    if (geo.attributes.aKit) return;
    const pos = geo.attributes.position;
    const joints = geo.attributes.skinIndex;
    const weights = geo.attributes.skinWeight;
    const bones = o.skeleton.bones;
    const kit = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      let best = 0, bw = -1;
      for (let k = 0; k < 4; k++) {
        const w = weights.getComponent(i, k);
        if (w > bw) { bw = w; best = joints.getComponent(i, k); }
      }
      const bone = bones[best] ? bones[best].name : '';
      kit[i] = regionOf(bone, pos.getY(i));
    }
    geo.setAttribute('aKit', new THREE.BufferAttribute(kit, 1));
  });
}

function kitMaterial(src, team, skin) {
  const mat = src.clone();
  mat.roughness = 0.62;
  mat.metalness = 0.04;
  const colors = {
    jersey: new THREE.Color(team.pri),
    pants: new THREE.Color(team.sec),
    sock: new THREE.Color(team.pri),
    cleat: new THREE.Color('#14161c'),
    sleeve: new THREE.Color(team.pri),
    trim: new THREE.Color(team.trim),
    skin: new THREE.Color(skin || '#c68642'),
  };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uJersey = { value: colors.jersey };
    shader.uniforms.uPants = { value: colors.pants };
    shader.uniforms.uSock = { value: colors.sock };
    shader.uniforms.uCleat = { value: colors.cleat };
    shader.uniforms.uSleeve = { value: colors.sleeve };
    shader.uniforms.uTrim = { value: colors.trim };
    shader.uniforms.uSkin = { value: colors.skin };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aKit;\nvarying float vKit;\nvarying vec3 vKitPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKit = aKit;\nvKitPos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vKit;\nvarying vec3 vKitPos;\nuniform vec3 uJersey,uPants,uSock,uCleat,uSleeve,uTrim,uSkin;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float lum = dot(diffuseColor.rgb, vec3(0.30, 0.50, 0.20));
        float shade = 0.42 + lum * 0.85;
        if (vKit > 0.5 && vKit < 1.5) {
          diffuseColor.rgb = uJersey * shade;
          float stripe = smoothstep(0.02, 0.0, abs(abs(vKitPos.x) - 0.16));
          diffuseColor.rgb = mix(diffuseColor.rgb, uTrim, stripe * 0.55);
        } else if (vKit > 1.5 && vKit < 2.5) {
          diffuseColor.rgb = uPants * (0.38 + lum * 0.7);
          float side = smoothstep(0.015, 0.0, abs(abs(vKitPos.x) - 0.13));
          diffuseColor.rgb = mix(diffuseColor.rgb, uTrim, side * 0.7);
        } else if (vKit > 2.5 && vKit < 3.5) {
          diffuseColor.rgb = uSock * shade;
          float band = step(0.40, vKitPos.y) * step(vKitPos.y, 0.46);
          diffuseColor.rgb = mix(diffuseColor.rgb, uTrim, band);
        } else if (vKit > 3.5 && vKit < 4.5) {
          diffuseColor.rgb = uCleat * (0.55 + lum * 0.4);
        } else if (vKit > 4.5) {
          diffuseColor.rgb = uSleeve * shade;
        } else {
          diffuseColor.rgb = mix(diffuseColor.rgb, uSkin, 0.28);
        }`);
  };
  mat.customProgramCacheKey = () => 'gridiron-kit';
  return mat;
}

function mat(color, rough = 0.45, metal = 0.08) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
}

function helmetMesh(team) {
  const g = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.118, 22, 16), mat(team.pri, 0.28, 0.42));
  shell.scale.set(1.0, 0.88, 1.22);
  shell.castShadow = true;
  g.add(shell);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.018, 0.26), mat(team.sec, 0.32, 0.25));
  stripe.position.set(0, 0.095, 0.01);
  g.add(stripe);
  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8, 0, Math.PI * 2, 0.9, 1.1), mat(team.pri, 0.3, 0.35));
  jaw.position.set(0, -0.04, 0.03);
  jaw.scale.set(1.05, 0.7, 1.15);
  g.add(jaw);
  const mask = mat('#cfd6de', 0.22, 0.82);
  for (let i = 0; i < 3; i++) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.15, 6), mask);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, -0.015 - i * 0.028, 0.125);
    g.add(bar);
  }
  const vert = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.11, 6), mask);
  vert.position.set(0, -0.042, 0.13);
  g.add(vert);
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.008, 6, 12, Math.PI), mat('#1a1c22', 0.6, 0.1));
  strap.rotation.x = Math.PI / 2;
  strap.position.set(0, -0.08, 0.02);
  g.add(strap);
  return g;
}

function padMesh(team, bulk) {
  const g = new THREE.Group();
  const shell = mat(team.pri, 0.48, 0.12);
  const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.16 * bulk, 0.04, 0.12), shell);
  yoke.position.set(0, 0.01, -0.01);
  yoke.castShadow = true;
  g.add(yoke);
  for (const sx of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.062 * bulk, 12, 8), shell);
    cap.scale.set(1.15, 0.55, 0.9);
    cap.position.set(sx * 0.125 * bulk, 0.02, 0.0);
    cap.castShadow = true;
    g.add(cap);
    const edge = new THREE.Mesh(new THREE.TorusGeometry(0.048 * bulk, 0.008, 6, 10), mat(team.sec, 0.4, 0.12));
    edge.rotation.x = Math.PI / 2;
    edge.position.set(sx * 0.13 * bulk, 0.045, 0.0);
    g.add(edge);
  }
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.016, 6, 14), mat(team.sec, 0.5, 0.08));
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.05, -0.01);
  g.add(collar);
  return g;
}

function gloveMesh(team) {
  const g = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.038, 0.10), mat(team.sec, 0.58, 0.04));
  palm.castShadow = true;
  g.add(palm);
  const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.03, 0.04), mat(team.pri, 0.5, 0.06));
  cuff.position.set(0, 0.01, -0.055);
  g.add(cuff);
  return g;
}

function numberPlate(num, team) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 128, 128);
  g.font = '900 86px Arial Black, Arial';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 10;
  g.strokeStyle = team.sec;
  g.strokeText(String(num || ''), 64, 70);
  g.fillStyle = team.trim;
  g.fillText(String(num || ''), 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(0.2, 0.2),
    new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false })
  );
}

export class Athlete3D {
  constructor(assets, team, look) {
    this.team = team;
    this.look = look || {};
    this.root = new THREE.Group();
    this.model = cloneSkinned(assets.body);
    this.root.add(this.model);
    this.mixer = new THREE.AnimationMixer(this.model);
    this.actions = {};
    for (const [key, name] of Object.entries(CLIP)) {
      const clip = assets.clips[name];
      if (!clip) continue;
      const act = this.mixer.clipAction(clip);
      act.enabled = true;
      this.actions[key] = act;
    }
    this.current = null;
    this.fit();
    this.dress(team, this.look);
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.54, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.95, side: THREE.DoubleSide })
    );
    this.ring.position.y = 0.03;
    this.ring.visible = false;
    this.root.add(this.ring);
    this.play('stance', 0);
  }

  fit() {
    this.model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.model);
    const h = Math.max(0.001, box.max.y - box.min.y);
    const line = this.look && /^(LT|LG|C|RG|RT|NT|DT|LS)$/.test(this.look.role);
    const big = this.look && /^(TE|FB|LE|RE|MLB|LOLB|ROLB)$/.test(this.look.role);
    const bulk = line ? 1.28 : big ? 1.12 : 1.0;
    const height = line ? 2.06 : 1.94;
    const s = height / h;
    this.scale = s;
    this.model.scale.set(s * bulk, s, s * bulk);
    this.model.position.y = -box.min.y * s;
    this.model.traverse(o => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; }
    });
  }

  dress(team, look) {
    const skin = look && look.skin;
    this.model.traverse(o => {
      if (!o.isMesh || !o.material) return;
      if (o.geometry && o.geometry.attributes.aKit) o.material = kitMaterial(o.material, team, skin);
      else if (o.material.color && skin && /eye/i.test(o.material.name || '')) { /* keep eyes */ }
    });
    this.head = this.model.getObjectByName('Head');
    this.chest = this.model.getObjectByName('spine_03') || this.model.getObjectByName('spine_02');
    this.spine = this.model.getObjectByName('spine_02') || this.chest;
    this.handL = this.model.getObjectByName('hand_l');
    this.handR = this.model.getObjectByName('hand_r');
    const inv = 1 / (this.scale || 1);
    this._v = new THREE.Vector3();
    if (this.head) {
      this.helm = helmetMesh(team);
      this.helm.scale.setScalar(1.16);
      this.root.add(this.helm);
    }
    if (this.chest) {
      const line = look && /^(LT|LG|C|RG|RT|NT|DT|TE|FB|LS)$/.test(look.role);
      this.pads = padMesh(team, line ? 1.22 : 1.05);
      this.root.add(this.pads);
    }
    if (this.handL) { this.gloveL = gloveMesh(team); this.root.add(this.gloveL); }
    if (this.handR) { this.gloveR = gloveMesh(team); this.root.add(this.gloveR); }
    if (this.spine) {
      this.numBack = numberPlate(look && look.num, team);
      this.numFront = numberPlate(look && look.num, team);
      this.numBack.scale.setScalar(inv);
      this.numFront.scale.setScalar(inv);
      this.numBack.position.set(0, 0.02, -0.16);
      this.numBack.rotation.y = Math.PI;
      this.numFront.position.set(0, 0.0, 0.17);
      this.spine.add(this.numBack);
      this.spine.add(this.numFront);
    }
  }

  play(name, fade = 0.16) {
    const next = this.actions[name] || this.actions.idle;
    if (!next || this.current === next) return;
    next.reset().setEffectiveWeight(1).fadeIn(fade).play();
    if (this.current) this.current.fadeOut(fade);
    this.current = next;
  }

  pose(p, dt, highlight) {
    this.root.position.set(p.x, 0, p.z);
    this.root.rotation.y = p.face || 0;
    this.ring.visible = !!highlight;
    const spd = Math.hypot(p.vx || 0, p.vz || 0);
    let clip = 'idle';
    if (p.phase === 'presnap' || p.phase === 'select') clip = 'stance';
    else if (p.down || p.state === 'tackle') clip = 'fall';
    else if (p.state === 'throw') clip = 'throw';
    else if (p.state === 'punch' || p.state === 'block' || (p.engaged >= 0 && p.side === 'off')) clip = p.state === 'punch' ? 'punch' : 'block';
    else if (p.state === 'catch') clip = 'catch';
    else if (spd > 6.2) clip = 'sprint';
    else if (spd > 1.3) clip = 'jog';
    else if (p.state === 'stance') clip = 'stance';
    this.play(clip);
    this.mixer.update(dt);
    this.root.updateMatrixWorld(true);
    const face = p.face || 0;
    if (this.head && this.helm) {
      this.head.getWorldPosition(this._v);
      this.root.worldToLocal(this._v);
      const face = p.face || 0;
      this.helm.position.set(
        this._v.x + Math.sin(face) * 0.03,
        this._v.y + 0.11,
        this._v.z + Math.cos(face) * 0.03
      );
      this.helm.rotation.set(0.05, 0, 0);
    }
    if (this.chest && this.pads) {
      this.chest.getWorldPosition(this._v);
      this.root.worldToLocal(this._v);
      this.pads.position.set(this._v.x, this._v.y + 0.08, this._v.z);
      this.pads.rotation.set(0, 0, 0);
    }
    const placeGlove = (bone, glove) => {
      if (!bone || !glove) return;
      bone.getWorldPosition(this._v);
      this.root.worldToLocal(this._v);
      glove.position.copy(this._v);
      glove.quaternion.copy(bone.getWorldQuaternion(new THREE.Quaternion()));
      this.root.getWorldQuaternion(this._q || (this._q = new THREE.Quaternion()));
      glove.quaternion.premultiply(this._q.invert());
    };
    placeGlove(this.handL, this.gloveL);
    placeGlove(this.handR, this.gloveR);
    void face;
  }
}
