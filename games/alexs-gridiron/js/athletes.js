/* Rigged Quaternius players (CC0) with helmet, pads and uniform shells.
   Animations come from the Universal Animation Library (CC0). */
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

let shared = null;

export async function loadPlayerAssets() {
  if (shared) return shared;
  const loader = new GLTFLoader();
  const [body, anim] = await Promise.all([
    loader.loadAsync('assets/models/Superhero_Male_FullBody.gltf'),
    loader.loadAsync('assets/models/anims.glb'),
  ]);
  const clips = {};
  for (const c of anim.animations) clips[c.name] = c;
  shared = { body: body.scene, clips };
  return shared;
}

function mat(color, rough = 0.55, metal = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
}

function helmet(team) {
  const g = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.13, 18, 14), mat(team.pri, 0.28, 0.45));
  shell.scale.set(1.05, 0.92, 1.15);
  shell.castShadow = true;
  g.add(shell);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.02, 0.24), mat(team.sec, 0.35, 0.3));
  stripe.position.set(0, 0.1, 0.01);
  g.add(stripe);
  const maskMat = mat('#d5dde6', 0.25, 0.75);
  for (let i = 0; i < 3; i++) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6), maskMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, -0.01 - i * 0.032, 0.12);
    g.add(bar);
  }
  const vert = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.12, 6), maskMat);
  vert.position.set(0, -0.04, 0.125);
  g.add(vert);
  return g;
}

export class Athlete3D {
  constructor(assets, team, look) {
    this.team = team;
    this.look = look;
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
    this.dress(team, look);
    this.head = this.model.getObjectByName('Head');
    this.chest = this.model.getObjectByName('spine_03') || this.model.getObjectByName('spine_02');
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.38, 0.5, 24).rotateX(-Math.PI / 2),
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
    const bulk = this.look && /^(LT|LG|C|RG|RT|NT|DT|TE|FB)$/.test(this.look.role) ? 1.12 : 1.0;
    const height = this.look && /^(LT|LG|C|RG|RT|NT|DT)$/.test(this.look.role) ? 2.08 : 1.96;
    const s = height / h;
    this.model.scale.set(s * bulk, s, s * bulk);
    this.model.position.y = -box.min.y * s;
    this.model.traverse(o => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; }
    });
  }

  dress(team, look) {
    this.helm = helmet(team);
    this.helm.scale.setScalar(1.85);
    this.root.add(this.helm);
    this.jersey = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.48, 14), mat(team.pri, 0.58, 0.04));
    this.jersey.castShadow = true;
    this.root.add(this.jersey);
    this.pants = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.15, 0.52, 12), mat(team.sec, 0.68, 0.02));
    this.root.add(this.pants);
    const padMat = mat('#efe8da', 0.42, 0.08);
    this.padL = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), padMat);
    this.padR = this.padL.clone();
    this.padL.scale.set(1.2, 0.55, 0.9); this.padR.scale.copy(this.padL.scale);
    this.root.add(this.padL); this.root.add(this.padR);
    this.num = makeNumber(look && look.num, team);
    this.root.add(this.num);
    this._v = new THREE.Vector3();
    this.model.traverse(o => {
      if (!o.isMesh || !o.material) return;
      const n = (o.material.name || '') + (o.name || '');
      if (/hair|eye/i.test(n)) return;
      o.material = o.material.clone();
      if (o.material.color && look && look.skin) o.material.color.offsetHSL(0, 0, 0);
    });
  }

  play(name, fade = 0.18) {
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
    let clip = 'stance';
    if (p.down || p.state === 'tackle') clip = 'fall';
    else if (p.state === 'throw') clip = 'throw';
    else if (p.state === 'punch' || p.state === 'block' || (p.engaged >= 0 && p.side === 'off')) clip = p.state === 'punch' ? 'punch' : 'block';
    else if (p.state === 'catch') clip = 'catch';
    else if (spd > 6.2) clip = 'sprint';
    else if (spd > 1.3) clip = 'jog';
    else if (p.state === 'stance') clip = 'stance';
    else clip = 'idle';
    this.play(clip);
    this.mixer.update(dt);
    this.root.updateMatrixWorld(true);
    if (this.head) {
      this.head.getWorldPosition(this._v);
      this.helm.position.copy(this.root.worldToLocal(this._v.clone()));
      this.helm.position.y += 0.06;
    }
    if (this.chest) {
      this.chest.getWorldPosition(this._v);
      const c = this.root.worldToLocal(this._v.clone());
      this.jersey.position.set(c.x, c.y - 0.08, c.z);
      this.pants.position.set(c.x, c.y - 0.42, c.z);
      this.padL.position.set(c.x + 0.2, c.y + 0.08, c.z);
      this.padR.position.set(c.x - 0.2, c.y + 0.08, c.z);
      this.num.position.set(c.x, c.y - 0.02, c.z + 0.24);
      this.num.rotation.y = 0;
    }
  }
}

function makeNumber(num, team) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 128, 128);
  g.font = '900 78px Arial Black, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 8; g.strokeStyle = team.sec; g.strokeText(String(num || ''), 64, 68);
  g.fillStyle = team.trim; g.fillText(String(num || ''), 64, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), new THREE.MeshBasicMaterial({ map: t, transparent: true }));
  return m;
}
