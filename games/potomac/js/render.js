/* POTOMAC QUEST: render.js  the streamed 3D world built from real map data:
   terrain from USGS elevation with OSM land cover, rivers that follow the real water surface
   (Great Falls drops), OSM roads with lane markings, extruded OSM buildings with window shaders,
   seasonal trees, bridges, traffic signals, street-name signs, landmark models, sky, day/night, weather. */
import * as THREE from '../vendor/three/three.module.min.js';
import { W, H, roadWidth, wayName, fromLL, landAt } from './data.js';
import { hash2, rng, clamp } from './util.js';
import { addRiverLandmarks } from './landmarks.js';
import { setCarEnvLevel } from './modelx.js';
import { treeAtlas, makeTreeSet, treeMaterial } from './trees.js';

export const Q = {
  low: { dpr: 0.8, radius: 2300, treeR: 800, treeD: 0.08, shadow: 0, bloom: false, signs: 10, aa: false, near: 1600 },
  med: { dpr: 1.25, radius: 3300, treeR: 1200, treeD: 0.2, shadow: 1024, bloom: false, signs: 18, aa: true, near: 2000 },
  high: { dpr: 2, radius: 4600, treeR: 1700, treeD: 0.36, shadow: 2048, bloom: true, signs: 28, aa: true, near: 2600 },
};
const PAL = ['#6f7f45', '#3b3a2a', '#4f3f2b', '#6c8a3e', '#5f9a3c', '#6c8046', '#86837b', '#7a776f', '#8f8a55', '#4b4b4e', '#5d6a45', '#9c917c', '#6e8a4a', '#4f8f3a', '#58585a', '#74844d', '#3b3a2a'];
// Washington landmarks we model by hand (OSM footprints inside these radii are hidden)
export const LANDMARKS = [
  { id: 'wamo', name: 'Washington Monument', lat: 38.88946, lon: -77.03525, r: 22 },
  { id: 'linc', name: 'Lincoln Memorial', lat: 38.88927, lon: -77.05018, r: 45 },
  { id: 'jeff', name: 'Thomas Jefferson Memorial', lat: 38.88140, lon: -77.03650, r: 55 },
  { id: 'capi', name: 'United States Capitol', lat: 38.88990, lon: -77.00910, r: 125 },
  { id: 'whho', name: 'The White House', lat: 38.89768, lon: -77.03655, r: 45 },
  { id: 'cjbr', name: 'Cabin John Bridge (Union Arch)', lat: 38.97185, lon: -77.14905, r: 0 },
  { id: 'smca', name: 'Smithsonian Castle', lat: 38.88811, lon: -77.02675, r: 75 },
  { id: 'kenc', name: 'Kennedy Center', lat: 38.89603, lon: -77.05582, r: 110 },
  { id: 'gftv', name: 'Great Falls Tavern', lat: 39.00019, lon: -77.24799, r: 35 },
];
LANDMARKS.forEach(l => { l.x = (l.lon + 77.208) * 86623; l.z = -(l.lat - 39.018) * 111016; }); // same projection as data/meta.json, available before load
const T = () => W.tile;

export class World3D {
  constructor(renderer, scene, quality) {
    this.r = renderer; this.scene = scene; this.q = Q[quality] || Q.med; this.qn = quality;
    this.tiles = new Map(); this.queue = []; this.time = 12; this.weather = 0; this.wet = 0; this.season = seasonNow();
    this.u = { uTime: { value: 0 }, uNight: { value: 0 }, uWet: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) } };
    LANDMARKS.forEach(l => Object.assign(l, fromLL(l.lat, l.lon)));
    this.mkLights(); this.mkSky(); this.mkMaterials(); this.mkLandmarks(); this.mkRain();
    this.roadRuns = indexRoadRuns(); this.roadMask = buildRoadMask();
  }
  setQuality(q) { this.qn = q; this.q = Q[q]; this.sun.castShadow = this.q.shadow > 0; if (this.q.shadow) { this.sun.shadow.mapSize.set(this.q.shadow, this.q.shadow); if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; } } for (const t of this.tiles.values()) t.treesFor = -1; }
  mkLights() {
    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x5a5040, 1.0); this.scene.add(this.hemi);
    const s = this.sun = new THREE.DirectionalLight(0xfff1dc, 2.6); s.castShadow = this.q.shadow > 0; s.shadow.mapSize.set(this.q.shadow || 1024, this.q.shadow || 1024);
    const c = s.shadow.camera; c.left = -90; c.right = 90; c.top = 90; c.bottom = -90; c.near = 1; c.far = 900; s.shadow.bias = -0.0004; s.shadow.normalBias = 0.6;
    this.scene.add(s); this.scene.add(s.target);
    this.scene.fog = new THREE.Fog(0xc8d8e8, 300, 4000);
  }
  mkSky() {
    const m = this.skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uSun: this.u.uSun, uNight: this.u.uNight, uTime: this.u.uTime, uCloud: { value: 0.3 }, uFog: { value: new THREE.Color() }, uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w*0.99999; }',
      fragmentShader: `varying vec3 vD; uniform vec3 uSun, uTop, uHor, uFog; uniform float uNight, uTime, uCloud;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        float fb(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<5;i++){ s+=n(p)*a; p*=2.1; a*=0.5; } return s; }
        void main(){ vec3 d = normalize(vD); float y = max(d.y, 0.0);
          vec3 col = mix(uHor, uTop, pow(y, 0.55));
          float sd = max(dot(d, uSun), 0.0); col += vec3(1.0,0.75,0.45)*pow(sd, 8.0)*0.35*(1.0-uNight) + vec3(1.0,0.95,0.85)*smoothstep(0.9993,0.9997,sd)*(1.0-uNight)*4.0;
          vec3 moon = normalize(vec3(-uSun.x, max(0.25,-uSun.y), -uSun.z)); col += vec3(0.8,0.85,1.0)*smoothstep(0.9994,0.9997,dot(d,moon))*uNight*1.5;
          if (uNight > 0.0) { vec2 sp = d.xz/(d.y+0.15)*90.0; float st = step(0.996, h(floor(sp))) * smoothstep(0.0,0.3,y); col += vec3(st)*uNight*(0.6+0.4*sin(uTime*3.0+h(floor(sp))*40.0)); }
          vec2 cp = d.xz/(d.y+0.12)*1.6 + vec2(uTime*0.004, 0.0); float c = smoothstep(1.0-uCloud*0.9-0.2, 1.0, fb(cp)+uCloud*0.35);
          vec3 cc = mix(vec3(1.0), uHor*0.8, 0.35) * (1.0 - uNight*0.85) + vec3(1.0,0.6,0.4)*pow(sd,4.0)*0.3*(1.0-uNight);
          col = mix(col, cc, c*smoothstep(0.0,0.12,d.y)*0.9);
          col = mix(uFog, col, smoothstep(-0.02, 0.18, d.y));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(5000, 32, 16), m); this.sky.frustumCulled = false; this.sky.renderOrder = -1; this.scene.add(this.sky);
  }
  mkMaterials() {
    const u = this.u;
    // land cover texture
    const lt = new THREE.DataTexture(W.land, W.lw, W.lh, THREE.RedFormat, THREE.UnsignedByteType); lt.magFilter = lt.minFilter = THREE.NearestFilter; lt.needsUpdate = true; lt.generateMipmaps = false;
    const pal = PAL.map(c => new THREE.Color(c));
    const tm = this.terrainMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0, envMapIntensity: 0.35 });
    tm.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, { uLand: { value: lt }, uPal: { value: pal }, uO: { value: new THREE.Vector4(W.x0, W.z0, W.ls, 0) }, uSz: { value: new THREE.Vector2(W.lw, W.lh) }, uWet: u.uWet, uSeason: { value: this.season.k } });
      sh.vertexShader = 'varying vec3 vWP; varying vec3 vWN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWP = (modelMatrix*vec4(transformed,1.0)).xyz; vWN = normal;');
      sh.fragmentShader = `varying vec3 vWP; varying vec3 vWN; uniform sampler2D uLand; uniform vec3 uPal[17]; uniform vec4 uO; uniform vec2 uSz; uniform float uWet, uSeason;
        float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
        float nn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y); }
        vec3 lc(ivec2 c){ c = clamp(c, ivec2(0), ivec2(uSz)-1); int k = int(texelFetch(uLand, c, 0).r*255.0+0.5); return uPal[k>16?0:k]; }
        ` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        { vec2 g = (vWP.xz - uO.xy)/uO.z - 0.5; ivec2 c = ivec2(floor(g)); vec2 f = fract(g);
          vec3 col = mix(mix(lc(c), lc(c+ivec2(1,0)), f.x), mix(lc(c+ivec2(0,1)), lc(c+ivec2(1,1)), f.x), f.y);
          float d = nn(vWP.xz*0.08)*0.6 + nn(vWP.xz*0.6)*0.4; col *= 0.82 + d*0.36;
          col = mix(col, col*vec3(1.1,0.93,0.72), uSeason*(0.45+0.4*nn(vWP.xz*0.02))); col = mix(col, vec3(0.42,0.33,0.2)*(0.8+d*0.4), uSeason*0.35*smoothstep(0.55,0.8,nn(vWP.xz*0.11)));
          float slope = 1.0 - normalize(vWN).y; col = mix(col, vec3(0.43,0.41,0.38)*(0.8+d*0.4), smoothstep(0.28, 0.5, slope));
          col *= 1.0 - uWet*0.3; diffuseColor.rgb = col; }`);
    };
    // water: analytic multi-wave normals flowing downstream, fresnel sky reflection, sun glint,
    // depth tint, shore foam and white water where the real river surface drops (Great Falls, Little Falls)
    const sk = this.skyMat.uniforms;
    const wm = this.waterMat = new THREE.ShaderMaterial({ transparent: true, fog: true, depthWrite: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
      vertexShader: `attribute float aFoam; attribute float aShore; attribute vec2 aFlow; varying float vFoam; varying float vShore; varying vec2 vFlow; varying vec3 vWP;
        #include <fog_pars_vertex>
        uniform float uTime;
        void main(){ vFoam = aFoam; vShore = aShore; vFlow = aFlow; vec3 p = position; vec4 wp = modelMatrix*vec4(p,1.0);
          wp.y += (sin(wp.x*0.35+uTime*1.3)+sin(wp.z*0.28-uTime*1.1))*0.04 + aFoam*sin(wp.x*1.7+wp.z*1.3+uTime*7.0)*0.25;
          vWP = wp.xyz; vec4 mvPosition = viewMatrix*wp; gl_Position = projectionMatrix*mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform float uTime; uniform vec3 uSun, uTop, uHor; uniform float uNight; varying float vFoam; varying float vShore; varying vec2 vFlow; varying vec3 vWP;
        #include <fog_pars_fragment>
        float wh(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
        float wn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(wh(i),wh(i+vec2(1,0)),f.x),mix(wh(i+vec2(0,1)),wh(i+vec2(1,1)),f.x),f.y); }
        vec2 wave(vec2 p, vec2 d, float k, float a, float sp){ float ph = dot(p,d)*k - uTime*sp; return d*(a*k*cos(ph)); }
        void main(){
          vec2 fl = length(vFlow) > 0.01 ? normalize(vFlow) : vec2(0.6,0.8); vec2 sf = vec2(-fl.y, fl.x); float fs = 0.6 + vFoam*6.0;
          vec2 p = vWP.xz; vec2 q = p - fl*uTime*fs; vec2 g = vec2(0.0);
          g += wave(q, normalize(fl+sf*0.3), 0.45, 0.10, 1.2); g += wave(q, normalize(fl-sf*0.5), 0.8, 0.06, 1.7); g += wave(p, normalize(sf+fl*0.2), 1.6, 0.03, 2.3);
          float dd = length(cameraPosition - vWP); float hf = smoothstep(500.0, 80.0, dd); g *= 0.5 + 0.5*smoothstep(1500.0, 200.0, dd);
          g += wave(q, normalize(vec2(0.3,1.0)), 3.1, 0.014*hf, 3.1); g += wave(q, normalize(vec2(-0.8,0.5)), 5.3, 0.008*hf, 4.0);
          g += (vec2(wn(q*2.2), wn(q*2.2+17.0)) - 0.5)*0.09*(hf+vFoam*3.0);
          vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
          vec3 V = normalize(cameraPosition - vWP); float ndv = clamp(dot(n, V), 0.0, 1.0);
          float fr = 0.02 + 0.98*pow(1.0 - ndv, 5.0);
          vec3 R = reflect(-V, n); R.y = abs(R.y);
          vec3 sky = mix(uHor, uTop, pow(clamp(R.y,0.0,1.0), 0.5)); sky *= 1.0 - uNight*0.8;
          float day = 1.0 - uNight;
          vec3 deep = vec3(0.035,0.075,0.07), shal = vec3(0.12,0.16,0.11);
          float shore = clamp(vShore, 0.0, 1.0);
          vec3 body = mix(shal, deep, smoothstep(0.0, 1.0, shore))*(0.35 + 0.65*day)*(0.6+0.4*max(uSun.y,0.0)+0.3);
          vec3 col = mix(body, sky, fr*0.85);
          vec3 H = normalize(normalize(uSun) + V); float spec = pow(max(dot(n, H), 0.0), 380.0)*6.0 + pow(max(dot(n, H), 0.0), 40.0)*0.15;
          col += vec3(1.0,0.92,0.78)*spec*day*step(0.0, uSun.y);
          vec3 moon = normalize(vec3(-uSun.x, max(0.25,-uSun.y), -uSun.z)); col += vec3(0.6,0.7,0.9)*pow(max(dot(R, moon),0.0), 300.0)*uNight*2.0;
          // white water and shore foam
          float fn = wn(q*1.3)*0.6 + wn(q*4.1 + 3.0)*0.4;
          float rapids = smoothstep(0.3, 0.95, vFoam) * smoothstep(0.45, 0.8, fn + vFoam*0.25);
          float sfoam = (1.0 - smoothstep(0.0, 0.05, shore)) * 0.45 * smoothstep(0.55, 0.8, wn(p*0.9 + fl*uTime*0.3) + 0.2*sin(uTime*1.5 + vWP.x*0.05));
          float foam = clamp(max(rapids, sfoam*0.7), 0.0, 1.0);
          col = mix(col, vec3(0.86,0.9,0.9)*(0.3+0.7*day), foam);
          gl_FragColor = vec4(col, mix(0.82, 0.97, max(fr, foam)));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }` });
    wm.uniforms.uTime = u.uTime; wm.uniforms.uSun = sk.uSun; wm.uniforms.uTop = sk.uTop; wm.uniforms.uHor = sk.uHor; wm.uniforms.uNight = u.uNight; wm.name = 'potomacWater';
    // roads
    const rm = this.roadMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0, envMapIntensity: 0.08, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    rm.onBeforeCompile = sh => {
      sh.uniforms.uWet = u.uWet; sh.uniforms.uNight = u.uNight;
      sh.vertexShader = 'attribute vec4 aRd; attribute float aEnd; varying vec4 vRd; varying float vEnd; varying vec2 vUv2; varying vec3 vWP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vRd = aRd; vEnd = aEnd; vUv2 = uv; vWP = (modelMatrix*vec4(transformed,1.0)).xyz;');
      sh.fragmentShader = `uniform float uWet, uNight; varying vec4 vRd; varying float vEnd; varying vec2 vUv2; varying vec3 vWP;
        float rh(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
        float rn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(rh(i),rh(i+vec2(1,0)),f.x),mix(rh(i+vec2(0,1)),rh(i+vec2(1,1)),f.x),f.y); }
        ` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        { float hw = vRd.x, lanes = vRd.y, one = vRd.z, cls = vRd.w; float x = vUv2.x*hw; float s = vUv2.y;
          float n = rn(vWP.xz*0.7)*0.5 + rn(vWP.xz*3.0)*0.3 + rh(floor(vWP.xz*12.0))*0.2;
          vec3 col = vec3(0.2,0.195,0.185)*(0.8+n*0.4); if (cls > 6.5) col = mix(col, vec3(0.33,0.32,0.31), 0.5);
          float ax = abs(x);
          // weathering: tar-sealed repair patches, fine cracks, polished wheel tracks, grime at the kerb
          float pt = rn(vWP.xz*0.06 + 7.0); col = mix(col, vec3(0.13,0.13,0.135), smoothstep(0.7, 0.74, pt)*0.8);
          float cr = rn(vWP.xz*0.45); col *= 1.0 - smoothstep(0.012, 0.0, abs(cr - 0.5))*0.45*step(0.4, rn(vWP.xz*0.11));
          { float lwid = 3.4; float lc = fract((ax - 0.2)/lwid) * lwid - lwid*0.5; float tr = smoothstep(0.45, 0.1, abs(abs(lc) - 0.85)); col *= 1.0 - tr*0.09; col += tr*0.012; }
          col *= 1.0 - smoothstep(hw - 1.0, hw, ax)*0.25;
          float fade = smoothstep(hw+1.0, hw+5.0, vEnd); float m = 0.0; vec3 mc = vec3(0.8,0.8,0.76);
          if (cls < 6.5 || lanes > 1.5) {
            if (one < 0.5 && lanes >= 2.0 && cls < 5.5) { float y = smoothstep(0.08,0.0,abs(ax-0.18)); if (y > 0.0) { m = y; mc = vec3(0.76,0.58,0.16); } }
            else if (one < 0.5 && lanes >= 2.0 && cls < 6.5) { float y = smoothstep(0.08,0.0,ax)*step(0.5,fract(s/9.0)); if (y > 0.0) { m = y*0.8; mc = vec3(0.76,0.58,0.16); } }
            float per = one > 0.5 ? lanes : max(1.0, floor(lanes/2.0));
            if (per > 1.0) { float lw = (hw-0.6)*(one>0.5?2.0:1.0)/per; float px = one>0.5 ? x+hw-0.6 : ax-0.3; float k = fract(px/lw); float dd = min(k,1.0-k)*lw; if (px > lw*0.5 && px < lw*(per-0.5)) m = max(m, smoothstep(0.09,0.0,dd)*step(0.62,fract(s/12.0))); }
            if (cls < 3.5) m = max(m, smoothstep(0.08,0.0,abs(ax-(hw-0.45))));
          }
          float wear = smoothstep(0.2, 0.62, rn(vWP.xz*1.9) + rn(vWP.xz*0.3)*0.4); col = mix(col, mc*(0.85+n*0.15), m*fade*(0.55+0.3*wear));
          col *= 1.0 - uWet*0.35;
          diffuseColor.rgb = col; }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.25, uWet);');
    };
    this.walkMat = new THREE.MeshStandardMaterial({ color: 0x9a968c, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    // buildings
    const bm = this.bldMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.0, envMapIntensity: 0.5 });
    bm.onBeforeCompile = sh => {
      sh.uniforms.uNight = u.uNight;
      sh.vertexShader = 'attribute vec2 aWin; varying vec2 vWin; varying vec3 vWP; varying vec3 vWN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWin = aWin; vWP = (modelMatrix*vec4(transformed,1.0)).xyz; vWN = normal;');
      sh.fragmentShader = `uniform float uNight; varying vec2 vWin; varying vec3 vWP; varying vec3 vWN; float bh(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
        ` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float wlit = 0.0; float glass = 0.0;
        { vec3 n = normalize(vWN); float st = vWin.x; vec3 base = diffuseColor.rgb;
          float lum = dot(base, vec3(0.3,0.59,0.11)); float brick = step(base.g*1.22, base.r)*step(base.b, base.g*1.15)*step(lum, 0.6);
          if (st < -0.5) { // asphalt shingles / slate
            float row = fract(vWP.y*4.2); float sh = bh(floor(vec2(dot(vWP.xz, vec2(0.71,0.71))*2.6 + floor(vWP.y*4.2)*0.5, vWP.y*4.2)));
            diffuseColor.rgb = base*(0.78 + 0.3*sh)*(0.82 + 0.18*smoothstep(0.0,0.15,row));
          } else if (abs(n.y) < 0.5 && st > 0.5) {
            vec2 t = normalize(vec2(-n.z, n.x)); float u = dot(vWP.xz, t); float v = vWP.y - vWin.y;
            // wall material: brick courses, clapboard siding, stone or concrete panels
            if (st < 3.5 && brick > 0.5) { vec2 bc = vec2(u/0.23 + 0.5*floor(v/0.075), v/0.075); vec2 bf = fract(bc); float mortar = step(0.9, bf.x) + step(0.82, bf.y); diffuseColor.rgb = mix(base*(0.82+0.32*bh(floor(bc))), vec3(0.72,0.69,0.64), clamp(mortar,0.0,1.0)*0.75); }
            else if (st < 1.5 && lum > 0.5) { float cl = fract(v/0.2); diffuseColor.rgb = base*(0.86 + 0.14*smoothstep(0.0,0.2,cl)); }
            else if (st < 1.5) { vec2 sc = vec2(u/0.55 + 0.5*floor(v/0.32), v/0.32); vec2 sf = fract(sc); diffuseColor.rgb = base*(0.78+0.35*bh(floor(sc)))*(0.9+0.1*step(0.08,sf.x)*step(0.1,sf.y)); }
            else if (st < 3.5) { float pl = step(0.97, fract(u/1.5))+step(0.96, fract(v/3.4)); diffuseColor.rgb = base*(0.93+0.07*bh(floor(vec2(u/1.5, v/3.4))))*(1.0-0.12*clamp(pl,0.0,1.0)); }
            float cw = st > 3.5 ? 1.6 : st > 1.5 ? 2.8 : 3.2; float chh = st > 3.5 ? 3.5 : st > 2.5 ? 3.2 : 3.4;
            vec2 c = vec2(u/cw, v/chh); vec2 f = fract(c); vec2 id = floor(c);
            float inw = step(0.24, f.x)*step(f.x, 0.76)*step(0.32, f.y)*step(f.y, 0.82)*step(0.8, v);
            float trim = 0.0;
            if (st < 1.5) { vec2 c2 = vec2(u/3.4, v/2.9); vec2 f2 = fract(c2); id = floor(c2); float keep = step(bh(id), 0.8)*step(0.6, v);
              inw = step(0.36, f2.x)*step(f2.x, 0.64)*step(0.3, f2.y)*step(f2.y, 0.78)*keep;
              trim = (step(0.33, f2.x)*step(f2.x, 0.67)*step(0.26, f2.y)*step(f2.y, 0.82)*keep - inw);
              float shut = (step(0.25, f2.x)*step(f2.x, 0.33) + step(0.67, f2.x)*step(f2.x, 0.75))*step(0.3, f2.y)*step(f2.y, 0.78)*keep*step(0.5, bh(id+3.0));
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1,0.14,0.12)+vec3(0.06)*bh(id+7.0), shut);
              float mull = (step(abs(f2.x-0.5), 0.006) + step(abs(f2.y-0.54), 0.008))*inw; trim = max(trim, mull); inw *= 1.0 - mull; }
            if (st > 2.5 && st < 3.5) { trim = (step(0.2, f.x)*step(f.x, 0.8)*step(0.26, f.y)*step(f.y, 0.88)*step(0.8, v)) - inw; }
            if (st > 3.5 && st < 4.5) { inw = step(0.04, f.x)*step(f.x,0.96)*step(0.18,f.y)*step(f.y,0.94)*step(0.8,v); }
            if (st > 1.5 && st < 3.5 && v < 4.0 && v > 0.3) { float sf = fract(u/6.0); float shop = step(0.08, sf)*step(sf, 0.92)*step(0.4, v)*step(v, 3.4)*step(0.45, bh(floor(vec2(u/6.0, vWin.y)))); inw = max(inw*step(4.0,v), shop); }
            if (st > 4.5) inw *= 0.6;
            glass = inw;
            vec3 V = normalize(cameraPosition - vWP); float fr = pow(1.0 - clamp(abs(dot(V, n)), 0.0, 1.0), 3.0);
            vec3 gc = vec3(0.09,0.12,0.15) + vec3(0.1,0.12,0.14)*bh(id+floor(vWin.y)) + vec3(0.35,0.42,0.5)*fr*(1.0-uNight);
            if (st > 3.5) gc = mix(gc, vec3(0.32,0.42,0.5), 0.35 + 0.3*bh(vec2(id.x, floor(vWin.y))));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93,0.92,0.88), clamp(trim,0.0,1.0)*0.9);
            diffuseColor.rgb = mix(diffuseColor.rgb, gc, inw*0.9);
            float r = bh(id*1.7 + floor(vWin.y));
            wlit = inw * step(0.5, r) * uNight * (0.6 + 0.4*bh(id+11.0));
          } }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.12, glass);').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(1.0,0.78,0.48)*wlit*1.6;');
    };
    this.propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
    { const tm2 = treeMaterial(u, treeAtlas()); this.treeMat = tm2.mat; this.treeDepth = tm2.depth; }
    this.glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    this.sigMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.treeGeo = makeTreeSet(this.season, false); this.treeGeoFar = makeTreeSet(this.season, true);
  }
  // ---------- time of day & weather ----------
  setTime(h, weather, dt = 0) {
    this.time = h; const u = this.u; u.uTime.value += dt;
    // late-autumn sun over Potomac (39 N): sunrise ~7:05, sunset ~16:50, noon altitude ~29 deg
    const day = (h - 7.0) / (16.9 - 7.0); const ang = (day - 0.5) * Math.PI; // -pi/2..pi/2 over the day
    const alt = Math.cos(ang) * 0.51 - 0.06; const az = ang * 1.05; // radians
    const sx = Math.sin(az), sz = Math.cos(az); // sun travels E -> S -> W (south = +z)
    const sun = new THREE.Vector3(sx * Math.cos(alt), Math.sin(alt), sz * Math.cos(alt) * 0.9).normalize();
    if (day < 0 || day > 1) sun.set(sx * 0.3, -0.25 - Math.min(0.5, Math.abs(day < 0 ? day : day - 1)), 0.5).normalize();
    u.uSun.value.copy(sun);
    const night = clamp((-sun.y + 0.02) / 0.14, 0, 1), golden = clamp(1 - Math.abs(sun.y - 0.08) / 0.16, 0, 1) * (1 - night);
    u.uNight.value = night;
    const cloud = [0.25, 0.65, 0.92, 0.85][weather] ?? 0.3; this.skyMat.uniforms.uCloud.value += (cloud - this.skyMat.uniforms.uCloud.value) * Math.min(1, dt * 0.5 + 0.0001);
    const dim = 1 - this.skyMat.uniforms.uCloud.value * 0.45;
    const top = new THREE.Color('#2f66b8').lerp(new THREE.Color('#5d6a80'), cloud * 0.8).lerp(new THREE.Color('#03060f'), night);
    const hor = new THREE.Color('#c3d6e8').lerp(new THREE.Color('#ffb27a'), golden * 0.85).lerp(new THREE.Color('#9aa3ad'), cloud * 0.6).lerp(new THREE.Color('#0b1222'), night);
    this.skyMat.uniforms.uTop.value.copy(top); this.skyMat.uniforms.uHor.value.copy(hor);
    const fogc = hor.clone().lerp(new THREE.Color('#cfd6dc'), weather === 3 ? 0.5 : 0); this.scene.fog.color.copy(fogc); this.skyMat.uniforms.uFog.value.copy(fogc);
    const far = this.q.radius * (weather === 3 ? 0.35 : weather === 2 ? 0.6 : 1); this.scene.fog.far = far; this.scene.fog.near = far * 0.12;
    this.sun.color.set('#fff3e0').lerp(new THREE.Color('#ff9a50'), golden * 0.8); if (night > 0.5) this.sun.color.set('#9fb4ff');
    this.sun.intensity = (night > 0.5 ? 0.28 : 3.4 * dim * (1 - night)); this.hemi.intensity = (0.22 + 0.4 * (1 - night)) * (0.9 + 0.5 * (1 - dim));
    this.hemi.color.set('#bcd6ff').lerp(new THREE.Color('#2a3550'), night); this.hemi.groundColor.set('#5a5040').lerp(new THREE.Color('#151515'), night);
    this.lightDir = night > 0.5 ? new THREE.Vector3(-sun.x, Math.max(0.3, -sun.y), -sun.z).normalize() : sun;
    this.wet += ((weather === 2 ? 1 : 0) - this.wet) * Math.min(1, dt * 0.05); u.uWet.value = this.wet;
    this.rain.visible = weather === 2; this.weather = weather;
    this.glowMat.color.setScalar(0.35 + night * 2.2);
    const key = Math.round(h * 4) + ':' + weather; if (key !== this.envKey && this.r) { this.envKey = key; this.updateEnv(); }
  }
  updateEnv() { try { if (!this.pmrem) { this.pmrem = new THREE.PMREMGenerator(this.r); this.envScene = new THREE.Scene(); this.envSky = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 12), this.skyMat); this.envScene.add(this.envSky); const gnd = new THREE.Mesh(new THREE.CircleGeometry(49, 24).rotateX(-Math.PI / 2).translate(0, -2, 0), new THREE.MeshBasicMaterial({ color: 0x4a4a42 })); this.envScene.add(gnd); this.envGnd = gnd; } this.envGnd.material.color.set('#4a4a42').multiplyScalar(1 - this.u.uNight.value * 0.85); const rt = this.pmrem.fromScene(this.envScene, 0, 0.1, 200); if (this.envRT) this.envRT.dispose(); this.envRT = rt; this.scene.environment = rt.texture; this.scene.environmentIntensity = 0.3 + 0.45 * (1 - this.u.uNight.value); setCarEnvLevel(0.12 + 0.88 * (1 - this.u.uNight.value)); } catch (e) { } }
  follow(cam, target, dt) {
    const d = this.lightDir || new THREE.Vector3(0, 1, 0);
    this.sun.position.set(target.x + d.x * 400, target.y + d.y * 400, target.z + d.z * 400); this.sun.target.position.copy(target); this.sun.target.updateMatrixWorld();
    this.sky.position.copy(cam.position);
    if (this.rain.visible) { this.rain.position.set(cam.position.x, cam.position.y, cam.position.z); const p = this.rain.geometry.attributes.position; for (let i = 0; i < p.count; i += 2) { let y = p.getY(i) - dt * 22; if (y < -20) y += 40; p.setY(i, y); p.setY(i + 1, y - 0.7); } p.needsUpdate = true; }
  }
  mkRain() { const n = 2500, a = new Float32Array(n * 6), r = rng(7); for (let i = 0; i < n; i++) { const x = (r() - 0.5) * 60, y = (r() - 0.5) * 40, z = (r() - 0.5) * 60; a.set([x, y, z, x + 0.05, y - 0.7, z], i * 6); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xaabbcc, transparent: true, opacity: 0.45 })); this.rain.frustumCulled = false; this.rain.visible = false; this.scene.add(this.rain); }
  // ---------- tile streaming ----------
  update(px, pz, dt, budgetMs = 7) {
    const TT = T(), R = this.q.radius; const t0 = performance.now();
    const ctx = Math.floor((px - W.x0) / TT), ctz = Math.floor((pz - W.z0) / TT), rr = Math.ceil(R / TT);
    const want = [];
    for (let tx = ctx - rr; tx <= ctx + rr; tx++) for (let tz = ctz - rr; tz <= ctz + rr; tz++) {
      if (tx < 0 || tz < 0 || tx * TT > W.x1 - W.x0 || tz * TT > W.z1 - W.z0) continue;
      const cx = W.x0 + (tx + 0.5) * TT, cz = W.z0 + (tz + 0.5) * TT, d = Math.max(0, Math.hypot(cx - px, cz - pz) - TT * 0.7);
      if (d > R) continue; want.push({ k: tx + '_' + tz, tx, tz, d });
    }
    want.sort((a, b) => a.d - b.d); const keep = new Set(want.map(w => w.k));
    for (const [k, t] of this.tiles) if (!keep.has(k)) { const cx = W.x0 + (t.tx + 0.5) * TT, cz = W.z0 + (t.tz + 0.5) * TT; if (Math.hypot(cx - px, cz - pz) > R + TT * 1.5) this.dropTile(k); }
    let built = 0;
    for (const w of want) {
      if (performance.now() - t0 > budgetMs && built > 0) break;
      let t = this.tiles.get(w.k); const lod = w.d < 900 ? 0 : w.d < 2200 ? 1 : 2;
      if (!t) { t = { tx: w.tx, tz: w.tz, k: w.k, lod: -1, objs: [], treesFor: -1, bld: null }; this.tiles.set(w.k, t); this.loadBld(t); }
      if (t.lod !== lod && (t.lod === -1 || Math.abs(t.lod - lod) >= 1)) { this.buildGround(t, lod); built++; continue; }
      const treeOn = w.d < this.q.treeR ? (w.d < 500 ? 2 : 1) : 0;
      if (t.bld && !t.bldMesh) { this.buildBld(t); built++; continue; }
      if (t.treesFor !== treeOn && (t.bld || t.bldFail)) { this.buildTrees(t, treeOn); built++; continue; }
    }
    this.pending = want.filter(w => { const t = this.tiles.get(w.k); return !t || t.lod < 0 || (t.bld && !t.bldMesh); }).length;
    // traffic lights colours near the player
    this.sigT = (this.sigT || 0) + dt; if (this.sigT > 0.25 && this.sigFn) { this.sigT = 0; for (const t of this.tiles.values()) if (t.sig) this.paintSignals(t); }
  }
  dropTile(k) { const t = this.tiles.get(k); if (!t) return; for (const o of t.objs.concat(t.trees || [], t.bldMesh ? [t.bldMesh] : [])) { this.scene.remove(o); o.geometry && o.geometry.dispose(); } t.dead = true; if (t.foot && this.offFoot) this.offFoot(t.foot); this.tiles.delete(k); }
  loadBld(t) {
    if (!W.tiles.some(([a, b]) => a === t.tx && b === t.tz)) { t.bldFail = true; return; }
    fetch(this.base + 'bld/' + t.tx + '_' + t.tz + '.json').then(r => r.json()).then(j => { if (!t.dead) t.bld = j; }).catch(() => { t.bldFail = true; });
  }
  buildGround(t, lod) {
    for (const o of t.objs) { this.scene.remove(o); o.geometry.dispose(); } t.objs = [];
    const TT = T(), step = [20, 40, 100][lod], n = Math.round(TT / step) + 1, ox = W.x0 + t.tx * TT, oz = W.z0 + t.tz * TT;
    // terrain with skirts
    const pos = [], idx = [], wv = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = ox + i * step, z = oz + j * step; let y = H(x, z); const w = isWater(x, z); if (w) y -= 2.2; pos.push(x - ox, y, z - oz); }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
    const edge = []; for (let i = 0; i < n; i++) edge.push(i); for (let j = 1; j < n; j++) edge.push(j * n + n - 1); for (let i = n - 2; i >= 0; i--) edge.push((n - 1) * n + i); for (let j = n - 2; j > 0; j--) edge.push(j * n); edge.push(0);
    const base = pos.length / 3; edge.forEach((v, k) => pos.push(pos[v * 3], pos[v * 3 + 1] - 8, pos[v * 3 + 2]));
    for (let k = 0; k < edge.length - 1; k++) { const a = edge[k], b = edge[k + 1], c = base + k, d = base + k + 1; idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, this.terrainMat); m.position.set(ox, 0, oz); m.receiveShadow = true; this.add(t, m);
    // water surface following the real river elevation
    const wp = [], wf = [], wi = [], wsh = [], wfl = []; const ws = lod === 0 ? 20 : 40, wn = Math.round(TT / ws) + 1; const vid = new Int32Array(wn * wn).fill(-1);
    const wat = (i, j) => isWater(ox + i * ws, oz + j * ws);
    for (let j = 0; j < wn; j++) for (let i = 0; i < wn; i++) {
      let any = false; for (let dj = -1; dj <= 0 && !any; dj++) for (let di = -1; di <= 0; di++) if (wat(i + di, j + dj) || wat(i + di + 1, j + dj + 1)) { any = true; break; }
      if (!any && !wat(i, j)) continue;
      const x = ox + i * ws, z = oz + j * ws; const s = wsurf(x, z);
      const slope = Math.max(Math.abs(wsurf(x + ws, z) - wsurf(x - ws, z)), Math.abs(wsurf(x, z + ws) - wsurf(x, z - ws))) / (2 * ws);
      let sd = 99; for (let r = 1; r <= 6 && sd > 98; r++) for (let a = 0; a < 8; a++) { const an = a * Math.PI / 4; if (!isWater(x + Math.cos(an) * r * 15, z + Math.sin(an) * r * 15)) { sd = r; break; } }
      vid[j * wn + i] = wp.length / 3; wp.push(x - ox, s + 0.15, z - oz); wf.push(clamp((slope - 0.03) * 12, 0, 1)); wsh.push(sd > 98 ? 1 : (sd - 1) / 6);
      wfl.push(wsurf(x - ws, z) - wsurf(x + ws, z), wsurf(x, z - ws) - wsurf(x, z + ws));
    }
    for (let j = 0; j < wn - 1; j++) for (let i = 0; i < wn - 1; i++) { const a = vid[j * wn + i], b = vid[j * wn + i + 1], c = vid[(j + 1) * wn + i], d = vid[(j + 1) * wn + i + 1]; if (a < 0 || b < 0 || c < 0 || d < 0) continue; if (!(wat(i, j) || wat(i + 1, j) || wat(i, j + 1) || wat(i + 1, j + 1))) continue; wi.push(a, c, b, b, c, d); }
    if (wi.length) { const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); g2.setAttribute('aFoam', new THREE.Float32BufferAttribute(wf, 1)); g2.setAttribute('aShore', new THREE.Float32BufferAttribute(wsh, 1)); g2.setAttribute('aFlow', new THREE.Float32BufferAttribute(wfl, 2)); g2.setIndex(wi); g2.computeVertexNormals(); const w = new THREE.Mesh(g2, this.waterMat); w.position.set(ox, 0, oz); w.renderOrder = 1; this.add(t, w); }
    // roads
    this.buildRoads(t, lod, ox, oz);
    t.lod = lod;
  }
  add(t, o) { t.objs.push(o); this.scene.add(o); }
  buildRoads(t, lod, ox, oz) {
    const runs = this.roadRuns.get(t.tx + '_' + t.tz); if (!runs) return;
    const pos = [], uv = [], rd = [], en = [], idx = []; const walk = [], widx = []; const bp = [], bi = []; const sigs = [];
    const P = W.P;
    for (const [e, i0, i1] of runs) {
      const w = W.ways[W.eW[e]]; if (w[6] & 2) continue; if (lod === 2 && w[2] >= 6) continue; if (lod >= 1 && w[2] === 7) continue;
      const hw = roadWidth(w) / 2, bridge = w[6] & 1; let s0 = 0; for (let i = W.eO[e]; i < i0; i++) s0 += Math.hypot(P[i * 3 + 3] - P[i * 3], P[i * 3 + 4] - P[i * 3 + 1]);
      const L = W.eLen[e]; const base = pos.length / 3; let s = s0;
      const urban = sidewalkZone(P[i0 * 3], P[i0 * 3 + 1]) && w[2] >= 2 && w[2] <= 6 && !bridge && lod === 0;
      // densify so the ribbon follows the real terrain between OSM nodes (no buried stretches on hills)
      const DX = [], DZ = [], DY = [], TX = [], TZ = []; const maxSeg = lod === 0 ? 7 : lod === 1 ? 16 : 40;
      for (let i = i0; i <= i1; i++) {
        const a = Math.max(W.eO[e], i - 1), b = Math.min(W.eO[e + 1] - 1, i + 1); let dx = P[b * 3] - P[a * 3], dz = P[b * 3 + 1] - P[a * 3 + 1]; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
        if (i > i0) { const xa = P[i * 3 - 3], za = P[i * 3 - 2], ya = P[i * 3 - 1], xb = P[i * 3], zb = P[i * 3 + 1], yb = P[i * 3 + 2]; const sl = Math.hypot(xb - xa, zb - za); const n = Math.ceil(sl / maxSeg); const sdx = (xb - xa) / (sl || 1), sdz = (zb - za) / (sl || 1);
          for (let q = 1; q < n; q++) { const f = q / n, qx = xa + (xb - xa) * f, qz = za + (zb - za) * f; const ly = ya + (yb - ya) * f; DX.push(qx); DZ.push(qz); DY.push(bridge ? ly : Math.max(ly, H(qx, qz))); TX.push(sdx); TZ.push(sdz); } }
        DX.push(P[i * 3]); DZ.push(P[i * 3 + 1]); DY.push(P[i * 3 + 2]); TX.push(dx); TZ.push(dz);
      }
      for (let i = i0; i <= i0 + DX.length - 1; i++) {
        const j = i - i0; const x = DX[j], z = DZ[j], y = DY[j];
        const dx = TX[j], dz = TZ[j];
        if (j > 0) s += Math.hypot(x - DX[j - 1], z - DZ[j - 1]);
        const nx = -dz, nz = dx, ry = y + 0.28;
        pos.push(x + nx * hw - ox, ry, z + nz * hw - oz, x - nx * hw - ox, ry, z - nz * hw - oz);
        uv.push(1, s, -1, s); rd.push(hw, w[3], w[5] !== 0 ? 1 : 0, w[2] + ((w[6] & 8) ? 0.4 : 0), hw, w[3], w[5] !== 0 ? 1 : 0, w[2]); const ee = Math.min(s, L - s); en.push(ee, ee);
        if (i > i0) { const k = base + (i - i0) * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
        if (urban) { const wb = walk.length / 3, sw = 2.2; for (const sd of [1, -1]) walk.push(x + nx * (hw + sw * 0.5) * sd - ox, ry + 0.12, z + nz * (hw + sw * 0.5) * sd - oz); if (i > i0) { const k = wb; widx.push(k - 2, k, k - 2 + 0, k - 2, k, k); } }
        if (bridge && lod < 2) {
          // deck sides + parapets, piers every ~45 m
          const pb = bp.length / 3;
          for (const sd of [1, -1]) { const ex = x + nx * hw * sd - ox, ez = z + nz * hw * sd - oz; bp.push(ex, ry + 0.9, ez, ex, ry - 1.4, ez); }
          if (i > i0) { const k = pb; bi.push(k - 4, k - 3, k, k - 3, k + 1, k, k - 2, k + 2, k - 1, k - 1, k + 2, k + 3); }
          if (j > 0) { const seg = Math.hypot(x - DX[j - 1], z - DZ[j - 1]); const np = Math.floor(seg / 45); for (let q = 1; q <= np; q++) { const f = q / (np + 1), px = DX[j - 1] + (x - DX[j - 1]) * f, pz = DZ[j - 1] + (z - DZ[j - 1]) * f, py = DY[j - 1] + (y - DY[j - 1]) * f; const gy = H(px, pz) - 3; if (py - gy > 4) pier(bp, bi, px - ox, pz - oz, gy, py - 1.4, Math.min(hw * 0.7, 6)); } }
        }
      }
      // sidewalks: proper strip triangles
      if (urban) { /* rebuild indices for walk strip */ }
    }
    if (idx.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aRd', new THREE.Float32BufferAttribute(rd, 4)); g.setAttribute('aEnd', new THREE.Float32BufferAttribute(en, 1)); g.setIndex(idx); g.computeVertexNormals(); const m = new THREE.Mesh(g, this.roadMat); m.position.set(ox, 0, oz); m.receiveShadow = true; this.add(t, m); }
    if (bi.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); g.setIndex(bi); g.computeVertexNormals(); const cols = new Float32Array(bp.length).fill(0.62); g.setAttribute('color', new THREE.BufferAttribute(cols, 3)); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xb9b4aa, roughness: 0.85, side: THREE.DoubleSide })); m.position.set(ox, 0, oz); m.castShadow = lod === 0; m.receiveShadow = true; this.add(t, m); }
    // traffic signals at real OSM signal locations
    if (lod === 0) {
      const vs = []; for (let v = 0; v < 0; v++); 
      const ox2 = ox, oz2 = oz; const list = this.sigIndex().get(t.tx + '_' + t.tz) || [];
      if (list.length) {
        const pole = new THREE.CylinderGeometry(0.12, 0.15, 6, 6).translate(0, 3, 0); const arm = new THREE.BoxGeometry(0.15, 0.15, 6).translate(0, 5.8, 3); const box = new THREE.BoxGeometry(0.5, 1.3, 0.4).translate(0, 5.2, 5.2);
        const geo = mergeSimple([pole, arm, box]); const mp = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0x2b2d30, roughness: 0.6 }), list.length * 2);
        const lampG = new THREE.SphereGeometry(0.16, 8, 6).translate(0, 5.2, 5.42); const ml = new THREE.InstancedMesh(lampG, this.sigMat, list.length * 2 * 3); ml.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 2 * 3 * 3), 3);
        const M = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
        let n2 = 0, nl = 0; t.sig = [];
        for (const v of list) {
          const x = W.V[v * 3], z = W.V[v * 3 + 2 - 1], y = W.V[v * 3 + 2]; const hd = vertexAxis(v);
          for (let s2 = 0; s2 < 2; s2++) {
            const a = hd + s2 * Math.PI / 2 + Math.PI; const off = 8; const px = x + Math.cos(a) * off - ox2, pz = z + Math.sin(a) * off - oz2;
            q.setFromAxisAngle(up, -a + Math.PI / 2 * 0 + (s2 ? 0 : 0) - Math.PI / 2); M.compose(new THREE.Vector3(px, y, pz), q, sc); mp.setMatrixAt(n2++, M);
            for (let L = 0; L < 3; L++) { const M2 = M.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.4 - L * 0.4, 0)); ml.setMatrixAt(nl, M2); t.sig.push({ v, axis: s2, lamp: nl, col: L }); nl++; }
          }
        }
        mp.position.set(ox2, 0, oz2); ml.position.set(ox2, 0, oz2); mp.castShadow = true; t.sigMesh = ml; this.add(t, mp); this.add(t, ml); this.paintSignals(t);
      }
    }
  }
  paintSignals(t) { if (!t.sig || !t.sigMesh || !this.sigFn) return; const c = t.sigMesh.instanceColor.array; for (const s of t.sig) { const st = this.sigFn(s.v, s.axis); const on = (s.col === 0 && st === 2) || (s.col === 1 && st === 1) || (s.col === 2 && st === 0); const col = s.col === 0 ? [3, 0.15, 0.1] : s.col === 1 ? [3, 1.8, 0.1] : [0.1, 2.6, 0.9]; const k = on ? 1 : 0.06; c[s.lamp * 3] = col[0] * k; c[s.lamp * 3 + 1] = col[1] * k; c[s.lamp * 3 + 2] = col[2] * k; } t.sigMesh.instanceColor.needsUpdate = true; }
  sigIndex() { if (this._sig) return this._sig; const m = this._sig = new Map(); for (let v = 0; v < W.nv; v++) if (W.vf[v] & 1) { const k = Math.floor((W.V[v * 3] - W.x0) / T()) + '_' + Math.floor((W.V[v * 3 + 1] - W.z0) / T()); if (!m.has(k)) m.set(k, []); m.get(k).push(v); } return m; }
  buildBld(t) {
    const TT = T(), ox = W.x0 + t.tx * TT, oz = W.z0 + t.tz * TT; const pos = [], col = [], win = [], idx = []; const occ = t.occ = new Uint8Array(250 * 250);
    const c = new THREE.Color(); const hide = LANDMARKS.filter(l => l.r > 0); const foot = [];
    for (const b of t.bld) {
      const [typ, hq, mhq, baseq, flat, ex] = b; const h = hq / 10, mh = mhq / 10; let base = baseq / 10;
      const pts = []; for (let i = 0; i < flat.length; i += 2) pts.push([flat[i] / 10, flat[i + 1] / 10]);
      if (pts.length < 3) continue;
      let cx = 0, cz = 0; for (const p of pts) { cx += p[0]; cz += p[1]; } cx /= pts.length; cz /= pts.length;
      if (hide.some(l => Math.hypot(l.x - (cx + ox), l.z - (cz + oz)) < l.r)) continue;
      if (mh < 3) { const fp = pts.map(p => [p[0] + ox, p[1] + oz]); fp.top = base + h; fp.bot = base; foot.push(fp); }
      let minG = 1e9; for (const p of pts) minG = Math.min(minG, H(p[0] + ox, p[1] + oz)); base = Math.min(base, minG) - 0.5;
      // occupancy for tree placement
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
      for (let gx = Math.max(0, Math.floor((x0 - 1.5) / 4)); gx <= Math.min(249, Math.floor((x1 + 1.5) / 4)); gx++) for (let gz = Math.max(0, Math.floor((z0 - 1.5) / 4)); gz <= Math.min(249, Math.floor((z1 + 1.5) / 4)); gz++) occ[gz * 250 + gx] = 1;
      const seed = hash2(Math.round(cx * 7 + ox), Math.round(cz * 7 + oz)); const area = (x1 - x0) * (z1 - z0);
      const style = bstyle(typ, h, area, cx + ox, seed, ex && ex.c); c.set(style.col);
      let top = base + (h > 0 ? h : 8) + 0.5 - (mh ? 0 : 0); const bot = mh ? base + mh : base;
      // suburban houses (Potomac, Rockville, Gaithersburg, Bethesda): eaves + hip or gable roof over the footprint's oriented box
      const house = !mh && style.win === 1 && (typ === 0 || typ === 11 || typ === 1) && h <= 12 && area < 1100 && pts.length <= 24 && cx + ox < 11500;
      if (house) top = base + 0.5 + Math.max(3.2, Math.min(6.4, h - 2.2));
      // ensure CCW
      let A = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; A += p[0] * q[1] - q[0] * p[1]; } if (A < 0) pts.reverse();
      const vb = pos.length / 3;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length]; const k = pos.length / 3;
        pos.push(p[0], bot, p[1], q[0], bot, q[1], q[0], top, q[1], p[0], top, p[1]);
        for (let r = 0; r < 4; r++) { col.push(c.r, c.g, c.b); win.push(style.win, base); }
        idx.push(k, k + 2, k + 1, k, k + 3, k + 2);
      }
      // roof
      const rc = new THREE.Color(style.roof); const c0 = c.clone();
      if (house) {
        let bi = 0, bl = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > bl) { bl = l; bi = i; } }
        const p0 = pts[bi], p1 = pts[(bi + 1) % pts.length]; const ux = (p1[0] - p0[0]) / bl, uz = (p1[1] - p0[1]) / bl; let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
        for (const p of pts) { const u = p[0] * ux + p[1] * uz, v = -p[0] * uz + p[1] * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
        const ovh = 0.45; u0 -= ovh; u1 += ovh; v0 -= ovh; v1 += ovh; let L = u1 - u0, Wd = v1 - v0, swap = false; if (Wd > L) swap = true;
        const P2 = (u, v) => [u * ux - v * uz, u * uz + v * ux]; // back to tile xz
        const corner = (a, b) => swap ? P2(a === 0 ? u0 : u1, b === 0 ? v0 : v1) : P2(a === 0 ? u0 : u1, b === 0 ? v0 : v1);
        const span = swap ? L : Wd; const rh = Math.min(span * 0.36, 4.8); const ey = top - 0.15; const ry = ey + rh; const hip = seed < 0.55;
        // ridge endpoints along the long axis
        let r0, r1; if (!swap) { const vm = (v0 + v1) / 2, ins = hip ? Math.min(Wd / 2, L / 2) : 0; r0 = P2(u0 + ins, vm); r1 = P2(u1 - ins, vm); } else { const um = (u0 + u1) / 2, ins = hip ? Math.min(L / 2, Wd / 2) : 0; r0 = P2(um, v0 + ins); r1 = P2(um, v1 - ins); }
        const E = swap ? [P2(u0, v0), P2(u1, v0), P2(u1, v1), P2(u0, v1)] : [P2(u0, v0), P2(u1, v0), P2(u1, v1), P2(u0, v1)];
        const tri = (a, b, c, cc, sh, mode = 1) => { const ex1 = b[0] - a[0], ey1 = b[1] - a[1], ez1 = b[2] - a[2], ex2 = c[0] - a[0], ey2 = c[1] - a[1], ez2 = c[2] - a[2]; const ny = ez1 * ex2 - ex1 * ez2, nx = ey1 * ez2 - ez1 * ey2, nz = ex1 * ey2 - ey1 * ex2; const mx = (a[0] + b[0] + c[0]) / 3 - cx, mz = (a[2] + b[2] + c[2]) / 3 - cz; const flip = mode === 1 ? ny < 0 : mode === -1 ? ny > 0 : nx * mx + nz * mz < 0; if (flip) { const t = b; b = c; c = t; } const k = pos.length / 3; pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); for (let r = 0; r < 3; r++) { col.push(cc.r, cc.g, cc.b); win.push(sh, base); } idx.push(k, k + 1, k + 2); };
        const e = E.map(q => [q[0], ey, q[1]]), R0 = [r0[0], ry, r0[1]], R1 = [r1[0], ry, r1[1]];
        // which ridge end is near which eave edge: r0 is toward the u0 (or v0) side
        let sides; if (!swap) sides = [[e[0], e[1], R1, R0], [e[2], e[3], R0, R1]]; else sides = [[e[1], e[2], R1, R0], [e[3], e[0], R0, R1]];
        const ends = !swap ? [[e[3], e[0], R0], [e[1], e[2], R1]] : [[e[0], e[1], R0], [e[2], e[3], R1]];
        for (const [a, b, c, d] of sides) { tri(a, c, b, rc, -1); tri(a, d, c, rc, -1); }
        for (const [a, b, c] of ends) { if (hip) tri(a, c, b, rc, -1); else tri(a, c, b, c0, 0, 0); }
        // soffit/ceiling under the overhang
        tri(e[0], e[1], e[2], rc, 0, -1); tri(e[0], e[2], e[3], rc, 0, -1);
        if (seed > 0.62) { const ch = P2(swap ? (u0 + u1) / 2 + (seed - 0.8) * L : u0 + 1.4, swap ? v0 + 1.4 : (v0 + v1) / 2 + (seed - 0.8) * Wd); boxInto(pos, col, win, idx, ch[0], ey, ch[1], 0.9, rh + 1.3, 0.9, seed > 0.8 ? [0.55, 0.27, 0.2] : [0.55, 0.53, 0.5], base); }
      } else if (style.pitched && pts.length <= 12) {
        const rh = Math.min(5, Math.sqrt(area) * 0.28); const ak = pos.length / 3; pos.push(cx, top + rh, cz); col.push(rc.r, rc.g, rc.b); win.push(0, base);
        for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; const k = pos.length / 3; const ov = 0.5; const px = p[0] + (p[0] - cx) * 0.06, pz = p[1] + (p[1] - cz) * 0.06, qx = q[0] + (q[0] - cx) * 0.06, qz = q[1] + (q[1] - cz) * 0.06; pos.push(px, top - ov * 0.3, pz, qx, top - ov * 0.3, qz); col.push(rc.r, rc.g, rc.b, rc.r, rc.g, rc.b); win.push(0, base, 0, base); idx.push(k, ak, k + 1); }
      } else {
        const contour = pts.map(p => new THREE.Vector2(p[0], p[1])); const holes = (ex && ex.h || []).map(hh => { const a = []; for (let i = 0; i < hh.length; i += 2) a.push(new THREE.Vector2(hh[i] / 10, hh[i + 1] / 10)); return a; });
        let tris; try { tris = THREE.ShapeUtils.triangulateShape(contour, holes); } catch (e) { tris = []; }
        const all = contour.concat(...holes); const k = pos.length / 3; for (const v of all) { pos.push(v.x, top, v.y); col.push(rc.r, rc.g, rc.b); win.push(0, base); }
        for (const f of tris) idx.push(k + f[0], k + f[2], k + f[1]);
        if (h > 25 && seed > 0.5) { // rooftop mechanical box
          const s = Math.sqrt(area) * 0.18; boxInto(pos, col, win, idx, cx, top, cz, s, 3, s, [0.55, 0.55, 0.56], base);
        }
      }
    }
    if (this.onFoot) t.foot = this.onFoot(foot);
    if (idx.length) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aWin', new THREE.Float32BufferAttribute(win, 2)); g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, this.bldMat); m.position.set(ox, 0, oz); m.castShadow = true; m.receiveShadow = true; t.bldMesh = m; this.scene.add(m);
    } else t.bldMesh = new THREE.Object3D();
  }
  buildTrees(t, level) {
    for (const o of t.trees || []) { this.scene.remove(o); o.dispose && o.dispose(); } t.trees = []; t.treesFor = level; if (!level) return;
    const TT = T(), ox = W.x0 + t.tx * TT, oz = W.z0 + t.tz * TT; const r = rng(t.tx * 7919 + t.tz * 104729 + 1);
    const D = [0.012, 0, 0.55, 0.1, 0.05, 0.13, 0.02, 0.02, 0.03, 0, 0.25, 0.01, 0.06, 0, 0, 0.07, 0][0] !== undefined ? [0.03, 0, 0.6, 0.12, 0.05, 0.16, 0.02, 0.03, 0.04, 0.0, 0.3, 0.02, 0.08, 0.0, 0.0, 0.08, 0.0] : null;
    const dens = this.q.treeD * (level === 2 ? 1 : 0.45);
    const lists = [[], [], [], []];
    // fine 4 m road clearance for this tile (coarse land-grid mask only pre-filters)
    const fineRoad = new Uint8Array(250 * 250), P = W.P;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const [e, a, b] of this.roadRuns.get((t.tx + dx) + '_' + (t.tz + dz)) || []) {
      const hw = roadWidth(W.ways[W.eW[e]]) / 2 + 1.8, rr = Math.ceil(hw / 4);
      for (let i = a; i < b; i++) { const x1 = P[i * 3] - ox, z1 = P[i * 3 + 1] - oz, x2 = P[i * 3 + 3] - ox, z2 = P[i * 3 + 4] - oz; const L = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.ceil(L / 2));
        for (let s = 0; s <= n; s++) { const x = x1 + (x2 - x1) * s / n, z = z1 + (z2 - z1) * s / n; if (x < -hw || z < -hw || x > 1000 + hw || z > 1000 + hw) continue; const ci = Math.floor(x / 4), cj = Math.floor(z / 4);
          for (let dj = -rr; dj <= rr; dj++) for (let di = -rr; di <= rr; di++) { const u = ci + di, v = cj + dj; if (u < 0 || v < 0 || u > 249 || v > 249) continue; const cx = u * 4 + 2 - x, cz = v * 4 + 2 - z; if (cx * cx + cz * cz < (hw + 2) * (hw + 2)) fineRoad[v * 250 + u] = 1; } } }
    }
    for (let gz = 0; gz < 100; gz++) for (let gx = 0; gx < 100; gx++) {
      const x = ox + gx * 10 + r() * 10, z = oz + gz * 10 + r() * 10; const lc = landAt(x, z); const wood = lc === 5 || lc === 0 || lc === 15 ? (x < 6500 && z > -5200 ? 2.4 : x < 9500 ? 1.5 : 1.0) : 1; const p = D[lc] * (this.qn === 'low' ? 1 + (wood - 1) * 0.35 : wood) * dens / 0.34;
      if (r() > p) continue; const fi = Math.min(249, Math.floor((x - ox) / 4)) + Math.min(249, Math.floor((z - oz) / 4)) * 250; if (t.occ && t.occ[fi]) continue; if (roadMaskAt(this.roadMask, x, z) && fineRoad[fi]) continue;
      let kind = lc === 2 || lc === 10 ? (r() < 0.12 ? 1 : r() < 0.2 ? 2 : 0) : (r() < 0.08 ? 1 : r() < 0.35 ? 2 : 0); if (kind === 0 && r() < (this.season.k >= 1 ? 0.33 : 0.05)) kind = 3;
      lists[kind].push([x, H(x, z) - 0.3, z, 0.7 + r() * 0.65, r() * 6.28, r()]);
    }
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    lists.forEach((L, kind) => {
      if (!L.length) return; const near = level === 2 && this.qn === 'high'; const m = new THREE.InstancedMesh((near ? this.treeGeo : this.treeGeoFar)[kind], this.treeMat, L.length); m.customDepthMaterial = this.treeDepth;
      const cols = this.season.cols;
      L.forEach((p, i) => { q.setFromAxisAngle(up, p[4]); M.compose(new THREE.Vector3(p[0] - ox, p[1], p[2] - oz), q, new THREE.Vector3(p[3], p[3] * (0.85 + p[5] * 0.4), p[3])); m.setMatrixAt(i, M); c.set(kind === 1 ? '#5f7a52' : kind === 3 ? '#b9a48c' : cols[Math.floor(p[5] * cols.length)]); if (kind !== 1) c.multiplyScalar(0.9 + p[3] * 0.15); m.setColorAt(i, c); });
      m.position.set(ox, 0, oz); m.castShadow = near; m.receiveShadow = false; this.scene.add(m); t.trees.push(m);
    });
  }
  // ---------- hand-built landmarks ----------
  mkLandmarks() {
    const g = this.lmGroup = new THREE.Group(); this.scene.add(g);
    const marble = new THREE.MeshStandardMaterial({ color: 0xf1ece2, roughness: 0.55 }), stone = new THREE.MeshStandardMaterial({ color: 0xdcd6ca, roughness: 0.7 }), dark = new THREE.MeshStandardMaterial({ color: 0x3a4148, roughness: 0.6 }), red = new THREE.MeshBasicMaterial({ color: 0xff2020, toneMapped: false });
    const at = (id, obj, yaw = 0) => { const l = LANDMARKS.find(a => a.id === id); obj.position.set(l.x, H(l.x, l.z), l.z); obj.rotation.y = yaw; obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); g.add(obj); l.obj = obj; };
    // Washington Monument: 169 m marble obelisk with pyramidion
    { const o = new THREE.Group(); const sh = new THREE.CylinderGeometry(10.5 / Math.SQRT2 * 1.0, 16.8 / Math.SQRT2, 152, 4, 1).rotateY(Math.PI / 4).translate(0, 76, 0); o.add(new THREE.Mesh(sh, marble)); const py = new THREE.ConeGeometry(10.5 / Math.SQRT2, 17, 4).rotateY(Math.PI / 4).translate(0, 160.5, 0); o.add(new THREE.Mesh(py, marble)); for (let k = 0; k < 4; k++) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.5, 6, 4), red); l.position.set(Math.cos(k * Math.PI / 2) * 5, 145, Math.sin(k * Math.PI / 2) * 5); o.add(l); } const plaza = new THREE.Mesh(new THREE.CylinderGeometry(40, 42, 1.2, 48), stone); plaza.position.y = 0.3; o.add(plaza); at('wamo', o); }
    // Lincoln Memorial: Doric temple facing east, 36 columns
    { const o = new THREE.Group(); const L = 57.8, Wd = 36.1; o.add(box(L + 14, 4, Wd + 14, stone, 0, 2)); o.add(box(L + 4, 3, Wd + 4, marble, 0, 5.5)); const cols = colonnade(L, Wd, 12, 8, 1.1, 13.4, marble); cols.position.y = 7; o.add(cols); o.add(box(L, 3.5, Wd, marble, 0, 22.2)); o.add(box(L - 10, 4.5, Wd - 10, marble, 0, 26.2)); o.add(box(L - 18, 10, Wd - 14, marble, 0, 13)); const steps = box(20, 7, 30, stone, 0, 0); steps.position.set(L / 2 + 14, 3.5, 0); o.add(steps); at('linc', o, 0); }
    // Jefferson Memorial: rotunda + dome + portico facing north
    { const o = new THREE.Group(); o.add(new THREE.Mesh(new THREE.CylinderGeometry(55, 57, 4, 48).translate(0, 2, 0), stone)); const ring = new THREE.Group(); for (let k = 0; k < 26; k++) { const a = k / 26 * Math.PI * 2; const c = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, 12.5, 10), marble); c.position.set(Math.cos(a) * 25, 10.3, Math.sin(a) * 25); ring.add(c); } o.add(ring); o.add(new THREE.Mesh(new THREE.CylinderGeometry(26.5, 26.5, 3.5, 48).translate(0, 18.2, 0), marble)); o.add(new THREE.Mesh(new THREE.CylinderGeometry(19, 19, 14, 32).translate(0, 11, 0), marble)); o.add(new THREE.Mesh(new THREE.SphereGeometry(25.5, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 19.5, 0), marble)); const por = box(24, 16, 14, marble, 0, 11); por.position.z = -30; o.add(por); const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 13, 6, 3, 1).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).scale(1, 1, 1), marble); ped.position.set(0, 22, -30); ped.rotation.set(0, 0, 0); o.add(ped); at('jeff', o, 0); }
    // US Capitol: wings + rotunda + cast-iron dome + Statue of Freedom (faces east)
    { const o = new THREE.Group(); o.add(box(229, 4, 70, stone, 0, 2)); o.add(box(110, 24, 64, marble, 0, 14)); o.add(box(70, 22, 80, marble, -78, 13)); o.add(box(70, 22, 80, marble, 78, 13)); o.add(box(40, 6, 72, marble, -78, 27)); o.add(box(40, 6, 72, marble, 78, 27)); const port = colonnadeLine(36, 10, 1.1, 14, marble); port.position.set(0, 4, 36); o.add(port);
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(25, 27, 22, 48).translate(0, 35, 0), marble); o.add(drum); const peri = new THREE.Group(); for (let k = 0; k < 36; k++) { const a = k / 36 * Math.PI * 2; const c = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.9, 11, 8), marble); c.position.set(Math.cos(a) * 28.5, 31.5, Math.sin(a) * 28.5); peri.add(c); } o.add(peri); o.add(new THREE.Mesh(new THREE.CylinderGeometry(22, 23, 9, 48).translate(0, 50.5, 0), marble));
      const dome = new THREE.Mesh(new THREE.SphereGeometry(22, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.18, 1).translate(0, 55, 0), marble); o.add(dome); const lan = new THREE.Mesh(new THREE.CylinderGeometry(4, 4.5, 10, 16).translate(0, 85, 0), marble); o.add(lan); o.add(new THREE.Mesh(new THREE.SphereGeometry(4.6, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 90, 0), marble)); const st = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.1, 6, 8).translate(0, 97, 0), new THREE.MeshStandardMaterial({ color: 0x5d5a52, roughness: 0.4, metalness: 0.6 })); o.add(st); at('capi', o, 0); }
    // White House (exterior), north portico + south bow
    { const o = new THREE.Group(); o.add(box(51, 21, 26, marble, 0, 10.5)); o.add(box(51, 1.5, 26, stone, 0, 21.5)); const np = colonnadeLine(16, 4, 0.7, 15, marble); np.position.set(0, 3, -16); o.add(np); o.add(box(18, 3, 7, marble, 0, 19.5)).position.z = -16; const sp = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 18, 24, 1, false, 0, Math.PI), marble); sp.position.set(0, 9, 13); sp.rotation.y = Math.PI / 2; o.add(sp); o.add(box(36, 11, 12, marble, -40, 5.5)); o.add(box(36, 11, 12, marble, 40, 5.5)); at('whho', o, 0); }
    // Cabin John Bridge (Union Arch, 1864): 67 m stone arch under MacArthur Blvd
    { const o = new THREE.Group(); const l = LANDMARKS.find(a => a.id === 'cjbr'); const sh = new THREE.Shape(); sh.moveTo(-45, -30); sh.lineTo(45, -30); sh.lineTo(45, 0); sh.lineTo(-45, 0); sh.lineTo(-45, -30); const hole = new THREE.Path(); hole.moveTo(-33.5, -30); hole.absarc(0, -30 - 0, 33.5, Math.PI, 0, true); hole.lineTo(-33.5, -30); sh.holes.push(hole); const ge = new THREE.ExtrudeGeometry(sh, { depth: 7, bevelEnabled: false }).translate(0, 0, -3.5); const m = new THREE.Mesh(ge, new THREE.MeshStandardMaterial({ color: 0xa79b86, roughness: 0.95 })); o.add(m); o.position.set(l.x, H(l.x, l.z) + 0.6, l.z); g.add(o); l.obj = o; this.cjb = o; }
    try { const sm = LANDMARKS.find(l => l.id === 'smca'), kc = LANDMARKS.find(l => l.id === 'kenc'), gf = LANDMARKS.find(l => l.id === 'gftv'); this.river = addRiverLandmarks(g, this.waterMat, { castle: sm, kc, tavern: { x: -3478, z: 1973 } }); } catch (e) { console.warn('landmarks', e); }
  }
  placeCabinJohn(nr) { if (this.cjb && nr) { this.cjb.position.y = nr.y - 0.2; this.cjb.rotation.y = -Math.atan2(nr.dz, nr.dx); } }
}
// ---------- helpers ----------
function box(w, h, d, m, x = 0, y = 0) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, 0); return o; }
function colonnade(L, Wd, nx, nz, r, h, m) { const g = new THREE.Group(); const geo = new THREE.CylinderGeometry(r * 0.85, r, h, 12); for (let i = 0; i < nx; i++) for (const s of [-1, 1]) { const c = new THREE.Mesh(geo, m); c.position.set(-L / 2 + 1.5 + i * (L - 3) / (nx - 1), h / 2, s * (Wd / 2 - 1.5)); g.add(c); } for (let j = 1; j < nz - 1; j++) for (const s of [-1, 1]) { const c = new THREE.Mesh(geo, m); c.position.set(s * (L / 2 - 1.5), h / 2, -Wd / 2 + 1.5 + j * (Wd - 3) / (nz - 1)); g.add(c); } return g; }
function colonnadeLine(L, n, r, h, m) { const g = new THREE.Group(); const geo = new THREE.CylinderGeometry(r * 0.85, r, h, 12); for (let i = 0; i < n; i++) { const c = new THREE.Mesh(geo, m); c.position.set(-L / 2 + i * L / (n - 1), h / 2, 0); g.add(c); } const ped = new THREE.Mesh(new THREE.BoxGeometry(L + 3, 2.5, 4), m); ped.position.y = h + 1.2; g.add(ped); return g; }
function pier(bp, bi, x, z, y0, y1, w) { const k = bp.length / 3; const s = Math.max(1.2, w * 0.25); const c = [[-w, -s], [w, -s], [w, s], [-w, s]]; for (const [a, b] of c) bp.push(x + a * 0.3, y0, z + b, x + a * 0.3, y1, z + b); for (let i = 0; i < 4; i++) { const a = k + i * 2, b = k + ((i + 1) % 4) * 2; bi.push(a, b, a + 1, b, b + 1, a + 1); } }
function boxInto(pos, col, win, idx, cx, y, cz, sx, sy, sz, c, base) { const g = new THREE.BoxGeometry(sx, sy, sz).translate(cx, y + sy / 2, cz); const p = g.attributes.position.array; const k = pos.length / 3; for (let i = 0; i < p.length; i++) pos.push(p[i]); for (let i = 0; i < p.length / 3; i++) { col.push(...c); win.push(0, base); } for (const i of g.index.array) idx.push(k + i); }
function mergeSimple(gs) { const pos = [], nor = [], idx = []; for (const g of gs) { const k = pos.length / 3; const gg = g.index ? g : g; pos.push(...gg.attributes.position.array); nor.push(...gg.attributes.normal.array); if (gg.index) for (const i of gg.index.array) idx.push(k + i); else for (let i = 0; i < gg.attributes.position.count; i++) idx.push(k + i); } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); o.setIndex(idx); return o; }
export { mergeSimple };
function isWater(x, z) { const i = Math.round((x - W.x0) / W.ds), j = Math.round((z - W.z0) / W.ds); if (i < 0 || j < 0 || i >= W.dw || j >= W.dh) return false; return !!W.wat[j * W.dw + i]; }
function wsurf(x, z) { const i = Math.min(W.dw - 1, Math.max(0, Math.round((x - W.x0) / W.ds))), j = Math.min(W.dh - 1, Math.max(0, Math.round((z - W.z0) / W.ds))); return W.ws[j * W.dw + i]; }
function sidewalkZone(x, z) { const lc = landAt(x, z); return lc === 6 || x > 9500 || (lc === 5 && x > 5500); }
function bstyle(typ, h, area, x, s, osmc) {
  const dc = x > 9500; const pick = a => a[Math.floor(s * a.length) % a.length];
  let col, roof = '#4a4a4c', win = 1, pitched = false;
  if (typ === 0 || (typ === 11 && h <= 10.5 && area < 1100 && !dc) || (typ === 1 && h <= 10.5 && area < 700 && !dc)) { col = pick(['#e8e1d3', '#d9d2c4', '#b5503a', '#9c4a36', '#f2efe6', '#c8bfae', '#8a8f94', '#d6c7a5', '#b9c4cc', '#a24b3a']); roof = pick(['#3d3d40', '#4a4643', '#5a4a3e', '#2f3236', '#6b5a4a']); pitched = true; win = 1; }
  else if (typ === 2 || (dc && h <= 13 && area < 250)) { col = pick(['#9e4a38', '#b85f45', '#c9b79a', '#8f3e30', '#e5d9c3', '#6e7d8a', '#d8cfc0', '#a8553e']); roof = '#3a3a3a'; win = 3; }
  else if (typ === 3) { col = '#a39d92'; win = 0; pitched = area < 80; }
  else if (typ === 10 || (dc && typ === 11 && area > 4000 && h < 40)) { col = pick(['#efe9dc', '#e3dccc', '#d8d1c0', '#cfc6b3']); win = 2; roof = '#8c8c88'; }
  else if (typ === 7) { col = pick(['#c9b9a0', '#b6a48a', '#e8e2d6', '#9a8f80']); win = 0; pitched = area < 900; roof = '#3a4a4a'; }
  else if (h > 22 || typ === 5) { col = pick(['#8fa3b5', '#a9b6c0', '#c6c2b8', '#d5d0c4', '#6f8396', '#b8ad9c']); win = h > 30 ? 4 : 2; roof = '#6a6a6a'; }
  else { col = pick(['#c9c1b1', '#b9b0a0', '#d9d4ca', '#a89f90', '#bfa98d', '#cfc8bb']); win = typ === 6 ? 0 : 2; }
  if (osmc && /^#|^[a-z]+$/.test(osmc)) { try { new THREE.Color(osmc); col = osmc; } catch (e) { } }
  return { col, roof, win, pitched };
}
function seasonNow() { const m = new Date().getMonth(); // real season in Potomac
  if (m === 10) return { k: 1, name: 'late autumn', cols: ['#b5642a', '#c98a2e', '#8a5a2c', '#a8402a', '#c9a43a', '#6d6a3a', '#7a4a2a'] };
  if (m >= 8 && m <= 9) return { k: 0.6, name: 'autumn', cols: ['#c96a28', '#d9a032', '#7f8a35', '#b8452a', '#5c7a30'] };
  if (m === 11 || m <= 1) return { k: 1, name: 'winter', cols: ['#6a5a48', '#5e5244', '#77664f', '#4c5a3a'] };
  return { k: 0, name: 'summer', cols: ['#3f6b2a', '#4c7a30', '#356024', '#5a8436', '#2f5a26'] }; }
function makeTreeGeos(season) {
  const mk = parts => { const pos = [], col = [], idx = []; for (const [g, c] of parts) { const k = pos.length / 3; const gg = g.toNonIndexed ? g : g; const p = gg.attributes.position.array; for (let i = 0; i < p.length; i++) pos.push(p[i]); const cc = new THREE.Color(c); for (let i = 0; i < p.length / 3; i++) col.push(cc.r, cc.g, cc.b); for (const i of gg.index.array) idx.push(k + i); } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); o.setIndex(idx); o.computeVertexNormals(); return o; };
  const bare = season.name === 'winter';
  const crown = (r, y, sx = 1, sy = 1) => { const g = new THREE.IcosahedronGeometry(r, 1); const p = g.attributes.position; const rr = rng(Math.round(r * 100)); for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * sx * (0.85 + rr() * 0.3), p.getY(i) * sy * (0.85 + rr() * 0.3) + y, p.getZ(i) * sx * (0.85 + rr() * 0.3)); return mergeIdx(g); };
  const decid = mk([[mergeIdx(new THREE.CylinderGeometry(0.22, 0.38, 9, 6).translate(0, 4.5, 0)), '#4a3a2c'], [crown(4.2, 10, 1, 1.05), '#ffffff'], [crown(3.0, 12.5, 0.9, 0.9).translate(1.4, 0, 0.6), '#ffffff']].slice(0, bare ? 1 : 3).concat(bare ? [[mergeIdx(new THREE.CylinderGeometry(0.05, 0.15, 5, 4).rotateZ(0.6).translate(1.4, 9, 0)), '#4a3a2c'], [mergeIdx(new THREE.CylinderGeometry(0.05, 0.15, 5, 4).rotateZ(-0.6).translate(-1.4, 9.5, 0)), '#4a3a2c'], [crown(3.6, 11, 1, 1), '#ffffff']] : []));
  const pine = mk([[mergeIdx(new THREE.CylinderGeometry(0.2, 0.3, 4, 6).translate(0, 2, 0)), '#4a3a2c'], [mergeIdx(new THREE.ConeGeometry(3.4, 8, 8).translate(0, 7, 0)), '#2c4a2a'], [mergeIdx(new THREE.ConeGeometry(2.6, 6.5, 8).translate(0, 11, 0)), '#2f522c'], [mergeIdx(new THREE.ConeGeometry(1.6, 4.5, 8).translate(0, 14.5, 0)), '#335a2f']]);
  const small = mk([[mergeIdx(new THREE.CylinderGeometry(0.15, 0.25, 4, 6).translate(0, 2, 0)), '#4a3a2c'], [crown(2.6, 5.5, 1, 0.9), '#ffffff']]);
  return [decid, pine, small];
}
function mergeIdx(g) { if (!g.index) { const n = g.attributes.position.count; g.setIndex([...Array(n).keys()]); } return g; }
function indexRoadRuns() {
  const m = new Map(), P = W.P, TT = W.tile;
  for (let e = 0; e < W.ne; e++) {
    let i0 = W.eO[e], cur = null;
    for (let i = W.eO[e]; i < W.eO[e + 1] - 1; i++) {
      const mx = (P[i * 3] + P[i * 3 + 3]) / 2, mz = (P[i * 3 + 1] + P[i * 3 + 4]) / 2; const k = Math.floor((mx - W.x0) / TT) + '_' + Math.floor((mz - W.z0) / TT);
      if (k !== cur) { if (cur !== null) push(cur, e, i0, i); cur = k; i0 = i; }
    }
    if (cur !== null) push(cur, e, i0, W.eO[e + 1] - 1);
  }
  function push(k, e, a, b) { if (!m.has(k)) m.set(k, []); m.get(k).push([e, a, b]); }
  return m;
}
function buildRoadMask() { const m = new Uint8Array(W.lw * W.lh), P = W.P; for (let e = 0; e < W.ne; e++) { const hw = roadWidth(W.ways[W.eW[e]]) / 2 + 3; for (let i = W.eO[e]; i < W.eO[e + 1] - 1; i++) { const x1 = P[i * 3], z1 = P[i * 3 + 1], x2 = P[i * 3 + 3], z2 = P[i * 3 + 4]; const L = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.ceil(L / 5)); for (let s = 0; s <= n; s++) { const x = x1 + (x2 - x1) * s / n, z = z1 + (z2 - z1) * s / n; const r = Math.ceil(hw / W.ls); const ci = Math.floor((x - W.x0) / W.ls), cj = Math.floor((z - W.z0) / W.ls); for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { const a = ci + di, b = cj + dj; if (a >= 0 && b >= 0 && a < W.lw && b < W.lh) m[b * W.lw + a] = 1; } } } } return m; }
function roadMaskAt(m, x, z) { const i = Math.floor((x - W.x0) / W.ls), j = Math.floor((z - W.z0) / W.ls); return i >= 0 && j >= 0 && i < W.lw && j < W.lh && m[j * W.lw + i]; }
// dominant axis at an intersection (radians) for signal phases
export function vertexAxis(v) { const a = W.adjO[v], b = W.adjO[v + 1]; let best = 0, bc = -1; for (let k = a; k < b; k++) { const h = W.adj[k], e = h >> 1, d = h & 1; const i = d ? W.eO[e + 1] - 1 : W.eO[e]; const j = d ? i - 1 : i + 1; const c = W.ways[W.eW[e]][2]; const sc = 10 - c; if (sc > bc) { bc = sc; best = Math.atan2(W.P[j * 3 + 1] - W.P[i * 3 + 1], W.P[j * 3] - W.P[i * 3]); } } return best; }
