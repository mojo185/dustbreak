// Het vulkaaneiland in beeld: zee rondom, basaltzuilen, verkoolde bomen, rook uit de krater, damp boven lava en bronnen, en neerdalende as met vonken.
// Waar de lava ligt, bepaalt world.js; hoe hij gloeit, staat in terrainMaterial (shading.js).
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { rng } from './noise.js';
import { U, propMaterial, BAKE_UV, HAZE } from './shading.js';
import { Field } from './culling.js';
import { woods } from './wild.js';

const TAU = Math.PI * 2;
const pick = (...k) => Object.fromEntries(k.map((n) => [n, U[n]])), AIR = ['fogColor', 'fogNear', 'fogFar', 'uHaze', 'uSun', 'uSunC', 'uAmb', 'uTime'];

// ---------- basalt ----------
// Een bundel zeshoekige zuilen van ongelijke hoogte, binnen een blok van -1 tot 1. Komt in de plaats van de gewone wandblokken.
export function columnGeo(seed, fine) {
  const r = rng(seed), gs = [], R = fine ? 0.27 : 0.42, step = R * 1.74, n = Math.ceil(1 / step);
  for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
    const x = (i + (j & 1) * 0.5) * step, z = j * step * 0.866; if (Math.hypot(x, z) > 1.02) continue;
    const top = 1 - 0.75 * Math.hypot(x, z) * (0.35 + r()) + (r() - 0.5) * 0.35, a = (r() - 0.5) * 0.05, g = new THREE.CylinderGeometry(R * 0.97, R * 1.02, top + 1, 6, 1).toNonIndexed().rotateZ(a).translate(x, (top - 1) / 2, z); g.deleteAttribute('uv'); g.computeVertexNormals(); gs.push(g);
  }
  return mergeGeometries(gs);
}

// ---------- verkoolde bomen ----------
function stumpGeo(seed) {
  const r = rng(seed), gs = [], up = new THREE.Vector3(0, 1, 0), limb = (a, b, r0, r1, n) => { const d = b.clone().sub(a), l = d.length(), g = new THREE.CylinderGeometry(r1, r0, l, n, 1, true).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d.normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); g.deleteAttribute('uv'); gs.push(g); };
  const pts = [new THREE.Vector3(0, -0.5, 0)]; for (let k = 1; k < 5; k++) pts.push(new THREE.Vector3((r() - 0.5) * 0.35 * k, k * 1.35, (r() - 0.5) * 0.35 * k));
  for (let k = 0; k < 4; k++) limb(pts[k], pts[k + 1], 0.24 - k * 0.05, 0.19 - k * 0.045, 6);
  for (let k = 0; k < 6; k++) { const s = pts[1 + (k % 3) + (k > 2 ? 1 : 0)], a = r() * TAU, l = 0.7 + r() * 1.1, m = s.clone().add(new THREE.Vector3(Math.cos(a) * l, l * 0.45, Math.sin(a) * l)); limb(s, m, 0.075, 0.045, 4); limb(m, m.clone().add(new THREE.Vector3(Math.cos(a + 0.7) * l * 0.5, l * 0.6, Math.sin(a + 0.7) * l * 0.5)), 0.045, 0.012, 4); }
  return mergeGeometries(gs);
}

// ---------- zee ----------
function buildSea(world, scene) {
  const g = new THREE.PlaneGeometry(7600, 7600).rotateX(-Math.PI / 2), m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: pick(...AIR, 'tSky', 'tRock', 'tSand', 'tGround'),
    vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix*vec4(position,1.0); w = p.xyz; gl_Position = projectionMatrix*viewMatrix*p; }',
    fragmentShader: /* glsl */ `varying vec3 w; uniform sampler2D tSky,tRock,tSand,tGround; uniform vec3 uSun,uSunC,uAmb; uniform float uTime; ${BAKE_UV} ${HAZE}
    void main(){
      vec3 v = w-cameraPosition; float ds = length(v); vec3 V = v/ds; vec2 uv = bakeUv(w.xz); bool land = all(lessThan(abs(uv-0.5),vec2(0.5))); float dep = land ? w.y-texture2D(tGround,uv).r : 9.0; if (dep < 0.0) discard;
      vec4 a = texture2D(tRock, w.xz*0.013+uTime*vec2(0.006,0.004)), b = texture2D(tSand, w.xz*0.045-uTime*vec2(0.010,0.014)), c = texture2D(tRock, w.xz*0.0031+uTime*vec2(0.0012,-0.0016));
      vec2 s = (a.rg-0.5)*0.55+(b.rg-0.5)*0.40*exp(-ds*0.006)+(c.rg-0.5)*0.5; vec3 N = normalize(vec3(s.x,1.0,s.y)), R = reflect(V,N); R.y = abs(R.y)+0.02;
      float fr = 0.02+0.98*pow(1.0-max(dot(-V,N),0.0),5.0); vec3 sk = textureLod(tSky, vec2(atan(R.z,R.x)/6.2831853+0.5, asin(clamp(R.y,-1.0,1.0))/3.14159265+0.5), 3.0).rgb;
      vec3 body = mix(vec3(0.045,0.105,0.115), vec3(0.008,0.030,0.050), smoothstep(0.0,6.0,dep))*(0.6*uAmb+1.1*uSunC);
      vec3 o = mix(body, sk*0.75, min(fr,0.75)) + vec3(1.0,0.76,0.48)*uSunC*pow(max(dot(R,uSun),0.0),180.0)*5.0;
      float surf = sin(dep*2.3+uTime*0.9+a.b*5.0)*0.5+0.5, foam = smoothstep(3.4,0.0,dep)*smoothstep(0.42,0.62,b.b*0.55+a.b*0.30+surf*0.24); o = mix(o, vec3(0.72,0.75,0.77)*(0.35*uAmb+0.75*uSunC), clamp(foam,0.0,0.9));
      gl_FragColor = vec4(mix(o, hazeColor(V), hazeAmount(v,cameraPosition.y)), smoothstep(0.0,0.35,dep)); }` })); m.position.y = world.isle; m.renderOrder = 2; m.frustumCulled = false; scene.add(m);
}

// ---------- rook, damp en de lavafontein ----------
// Elke wolk is een vlak dat naar de camera kijkt. Opstijgen, groeien en vervagen rekent de grafische chip uit.
// soort: 0 = aspluim uit de krater, 1 = walm boven lava, 2 = witte damp, 3 = klodder uit de lavafontein
class Fumes {
  constructor(world, scene) {
    const r = rng(808), list = [], [X, Z, , high] = world.track.cone, add = (x, y, z, size, soort, life, rise) => list.push([x, y, z, size, soort, r(), life, rise]);
    for (let i = 0; i < 26; i++) add(X + (r() - 0.5) * 24, high - 10, Z + (r() - 0.5) * 24, 34 + r() * 22, 0, 38, 190 + r() * 40);
    for (let i = 0; i < 70; i++) add(X + (r() - 0.5) * 18, high - 14, Z + (r() - 0.5) * 18, 0.7 + r() * 1.3, 3, 5.2 + r() * 1.6, 25 + r() * 13);
    for (const { pts } of world.flows) for (let i = 0; i < pts.n; i += 9) { const x = pts.x[i], z = pts.z[i], y = world.height(x, z); if (Math.hypot(x - X, z - Z) < 60) continue; if (y < world.isle + 0.5) { if (y > world.isle - 7) for (let k = 0; k < 3; k++) add(x + (r() - 0.5) * 9, world.isle, z + (r() - 0.5) * 9, 7 + r() * 5, 2, 8, 26); } else for (let k = pts.n === 1 ? 5 : 1; k--;) add(x + (r() - 0.5) * 9, y, z + (r() - 0.5) * 9, 2.4 + r() * 2, 1, 6 + r() * 3, 9 + r() * 5); }
    for (const f of world.fords) for (let k = 0; k < 7; k++) add(f.x + (r() - 0.5) * 24, f.y, f.z + (r() - 0.5) * 24, 1.8 + r() * 1.6, 2, 5 + r() * 3, 4 + r() * 3);
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } // door elkaar, dan blijft er bij "weinig" overal iets over
    const n = this.n = list.length, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('iA', new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap((l) => l.slice(0, 4))), 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap((l) => l.slice(4))), 4)); g.instanceCount = n;
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: pick(...AIR, 'tRock', 'uFury'), vertexShader: /* glsl */ `attribute vec4 iA,iB; uniform float uTime,uFury; varying vec2 vU; varying vec4 vC; varying vec3 vW;
      void main(){ float t = fract(uTime/iB.z+iB.y), h = fract(iB.y*17.3), size = iA.w, turn = iB.y*40.0+t*(h-0.5)*2.0, al; vec3 p = iA.xyz;
        if (iB.x > 2.5) { float s = t*iB.z, a = iB.y*47.0; p += vec3(cos(a)*(2.0+h*7.0)*(1.0+1.6*uFury), iB.w*(1.0+0.75*uFury), sin(a)*(2.0+h*7.0)*(1.0+1.6*uFury))*s; p.y -= 6.75*s*s; al = 1.0-smoothstep(0.75,1.0,t); size *= (1.0-0.4*t)*(1.0+1.3*uFury); }
        else { float big = iB.x < 0.5 ? 1.0 : 0.0; p.y += iB.w*(t*1.3-0.3*t*t); p.xz += vec2(-0.89,0.45)*iB.w*mix(0.45,1.15,big)*t*t + vec2(sin(uTime*0.4+iB.y*30.0),cos(uTime*0.33+iB.y*50.0))*size*0.12; size *= (0.35+1.25*t)*(1.0+0.55*big*uFury); al = smoothstep(0.0,0.10,t)*(1.0-smoothstep(0.45,1.0,t)); }
        vec3 q = (viewMatrix*vec4(p,1.0)).xyz; float d = -q.z; if (iB.x > 0.5 && iB.x < 2.5) al *= smoothstep(1.5,9.0,d)*(1.0-smoothstep(200.0,280.0,d));
        float c = cos(turn), s = sin(turn); q.xy += mat2(c,s,-s,c)*position.xy*size; vU = position.xy; vW = p+vec3(0.0,position.y*size*0.5,0.0); vC = vec4(iB.x,iB.y,t,al); gl_Position = projectionMatrix*vec4(q,1.0); if (al <= 0.003) gl_Position = vec4(2.0,2.0,2.0,1.0); }`,
    fragmentShader: /* glsl */ `varying vec2 vU; varying vec4 vC; varying vec3 vW; uniform sampler2D tRock; uniform vec3 uSunC,uAmb,uSun; uniform float uTime,uFury; ${HAZE}
      void main(){ float d = length(vU); if (d > 1.0) discard; vec3 v = vW-cameraPosition;
        if (vC.x > 2.5) { gl_FragColor = vec4(mix(vec3(7.0,2.4,0.35),vec3(2.2,0.28,0.02),vC.z)*(1.0-0.5*d), vC.w*(1.0-smoothstep(0.5,1.0,d))); return; }
        vec2 u = vU*0.17+vC.y*vec2(7.0,3.0); float n = texture2D(tRock,u-vec2(0.0,uTime*0.004)).b*0.55+texture2D(tRock,u*2.3+0.4).b*0.45, a = smoothstep(0.95,0.25,d+(0.5-n)*1.5)*vC.w;
        vec3 alb = vC.x < 0.5 ? vec3(0.135,0.125,0.122) : vC.x < 1.5 ? vec3(0.17,0.155,0.15) : vec3(0.72,0.74,0.76); float top = 0.45+0.75*n+0.35*vU.y;
        vec3 c = alb*(uAmb*0.75+uSunC*1.9*(0.35+0.65*top)*(0.7+0.9*pow(max(dot(normalize(v),uSun),0.0),4.0)));
        if (vC.x < 0.5) c += vec3(1.9,0.36,0.03)*pow(1.0-vC.z,7.0-4.0*uFury)*(0.3+n)*(1.0+2.5*uFury); else if (vC.x < 1.5) c += vec3(0.85,0.17,0.02)*pow(1.0-vC.z,4.0)*n; // van onderen verlicht door de lava
        a *= vC.x < 0.5 ? 0.62+0.3*uFury : vC.x < 1.5 ? 0.22 : 0.26; float hz = hazeAmount(v,cameraPosition.y); gl_FragColor = vec4(mix(c,hazeColor(normalize(v)),hz),a); }` });
    const m = this.m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 17; scene.add(m);
  }
  tune(q) { this.q = q.fume; this.m.geometry.instanceCount = Math.round(this.n * Math.max(0.3, q.fume)); this.m.visible = q.fume > 0; }
  update() { this.m.visible = this.q > 0 || U.uFury.value > 0; } // bij een uitbarsting is er altijd iets te zien, ook met de rook uit
}

// ---------- as en vonken ----------
// Een doos vol vlokken die met de camera meereist, net als de sneeuw: grijze as daalt neer, vonken dwarrelen gloeiend omhoog.
class Ash {
  constructor(scene, n = 1200) {
    const g = new THREE.InstancedBufferGeometry(), a = new Float32Array(n * 4), r = rng(29); for (let i = 0; i < a.length; i++) a[i] = r(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iF', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n;
    this.vel = { value: new THREE.Vector3() }; this.v = new THREE.Vector3(); this.p = new THREE.Vector3(); this.t = -1;
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...pick('uTime', 'uSunC', 'uAmb'), uVel: this.vel }, vertexShader: /* glsl */ `attribute vec4 iF; uniform float uTime; uniform vec3 uVel,uSunC,uAmb; varying vec2 vU; varying vec4 vC;
      void main(){ float hot = step(0.80,iF.w); vec3 box = vec3(36.0,17.0,36.0), w = mix(vec3(-1.7,-0.9-iF.w,0.9), vec3(-2.2,1.1+(iF.w-0.8)*7.0,1.1), hot), p = iF.xyz*box+w*uTime+vec3(sin(uTime*1.3+iF.w*140.0),sin(uTime*0.9+iF.x*30.0)*0.5,cos(uTime*1.1+iF.w*170.0))*0.7; p = mod(p-cameraPosition,box)-box*0.5; float d = length(p);
        vec3 q = (viewMatrix*vec4(p,0.0)).xyz, rel = (viewMatrix*vec4(w-uVel,0.0)).xyz; vec2 s = rel.xy-q.xy/max(-q.z,0.5)*rel.z; float l = length(s), sz = mix(0.012+0.030*iF.w, 0.018, hot); vec2 dir = l > 0.01 ? s/l : vec2(0.0,1.0); float st = 1.0+min(l*0.30,11.0);
        q.xy += (dir*position.y*st+vec2(dir.y,-dir.x)*position.x)*sz; vU = position.xy; float a = smoothstep(1.2,3.0,d)*(1.0-smoothstep(12.0,18.0,d))/(1.0+0.14*(st-1.0));
        vC = hot > 0.5 ? vec4(vec3(5.0,1.35,0.16)*(0.6+0.4*sin(uTime*9.0+iF.x*90.0)), a) : vec4(vec3(0.21,0.20,0.20)*(uAmb*0.8+uSunC*0.9), a*0.75); gl_Position = projectionMatrix*vec4(q,1.0); if (a <= 0.0) gl_Position = vec4(2.0,2.0,2.0,1.0); }`,
    fragmentShader: 'varying vec2 vU; varying vec4 vC; void main(){ float d = length(vU); gl_FragColor = vec4(vC.rgb, vC.a*(1.0-smoothstep(0.35,1.0,d))); }' });
    this.m = new THREE.Mesh(g, mat); this.m.frustumCulled = false; this.m.renderOrder = 19; scene.add(this.m);
  }
  tune(q) { this.m.geometry.instanceCount = q.ash; this.m.visible = q.ash > 0; }
  update(cu) { const t = U.uTime.value, dt = t - this.t, v = this.vel.value; if (dt > 0.001) { const k = 1 / dt; this.v.set((cu.x - this.p.x) * k, (cu.y - this.p.y) * k, (cu.z - this.p.z) * k); if (this.v.length() < 90) v.lerp(this.v, 0.3); else v.set(0, 0, 0); this.p.set(cu.x, cu.y, cu.z); this.t = t; } }
}

// ---------- bruggen ----------
// Houten dek op stalen liggers over een lavageul. De planken volgen het dek waar de wielen op rijden; de leuning loopt door tot voor en na de brug.
const tint = (g, c) => { if (g.index) g = g.toNonIndexed(); const k = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
function buildBridges(world, scene, culler) {
  const mat = propMaterial({ vertexColors: true }, { key: 'brug', color: /* glsl */ `vec4 b1 = texture2D(tRock, vec2((vWP.x+vWP.z)*0.31, vWP.y*0.4+vWP.x*0.05)), b2 = texture2D(tSand, vWP.xz*0.35); diffuseColor.rgb *= 0.45+0.9*b1.b+0.3*b2.b;
    extra = vec3(1.5,0.30,0.02)*smoothstep(-0.35,-1.0,vWN.y)*0.35; // gloed van de lava op de onderkant` });
  const r = rng(77), m4 = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(), WOOD = [0x4a3b30, 0x574638, 0x3d3129, 0x63503f], STEEL = 0x2b2a2c, RUST = 0x5a3322;
  for (const b of world.bridges) {
    const R = b.R, gs = [], at = (a) => { const f = b.i + a / R.step, i = R.at(Math.floor(f)), j = R.at(Math.floor(f) + 1), k = f - Math.floor(f), tx = R.tx[i] + (R.tx[j] - R.tx[i]) * k, tz = R.tz[i] + (R.tz[j] - R.tz[i]) * k, l = Math.hypot(tx, tz); return { x: R.x[i] + (R.x[j] - R.x[i]) * k, z: R.z[i] + (R.z[j] - R.z[i]) * k, tx: tx / l, tz: tz / l }; };
    // blok op plek a langs, s dwars en y hoog, gedraaid met de weg mee
    const put = (w, h, l, a, s, y, c, geo) => { const o = at(a); X.set(-o.tz, 0, o.tx); Z.set(o.tx, 0, o.tz).negate(); m4.makeBasis(X, Y, Z).setPosition(o.x - o.tz * s - b.x, y - b.y, o.z + o.tx * s - b.z); gs.push(tint((geo || new THREE.BoxGeometry(w, h, l)).applyMatrix4(m4), c)); };
    const ground = (a, s) => { const o = at(a); return world.height(o.x - o.tz * s, o.z + o.tx * s); }, W = b.w + 0.7;
    for (let a = -b.half - 0.6; a <= b.half + 0.6; a += 0.52) put(W * 2 + (r() - 0.5) * 0.35, 0.16, 0.47, a, (r() - 0.5) * 0.1, b.y - 0.045 + (r() - 0.5) * 0.02, WOOD[(r() * 4) | 0]);
    for (let a = -b.half; a < b.half; a += 2) { for (const s of [-W + 0.25, -W / 2, 0, W / 2, W - 0.25]) put(0.3, 0.55, 2.1, a + 1, s, b.y - 0.42, STEEL); }
    for (let a = -b.half; a <= b.half; a += 4) put(W * 2, 0.3, 0.26, a, 0, b.y - 0.75, RUST);
    for (const a of [-b.half + 4.2, b.half - 4.2]) for (const s of [-W + 0.6, 0, W - 0.6]) put(0, 0, 0, a, s, b.y - 3.4, 0x201d1d, new THREE.CylinderGeometry(0.45, 0.65, 5.6, 8)); // pijlers op de rand van de geul
    for (const side of [-1, 1]) { const s = side * (b.w + 0.45), top = (a) => (Math.abs(a) <= b.half + 0.5 ? b.y : ground(a, s));
      for (let a = -b.rail; a <= b.rail; a += 2.5) { const y = top(a), end = Math.abs(a) > b.rail - 1; put(0.2, end ? 2.1 : 1.35, 0.2, a, s, y + (end ? 0.7 : 0.45), end ? 0xc8371b : RUST); if (end) put(0.24, 0.3, 0.24, a, s, y + 1.35, 0xe8dcc4); }
      for (let a = -b.rail; a < b.rail - 0.1; a += 1.25) { const y = (top(a) + top(a + 1.25)) / 2; put(0.1, 0.24, 1.32, a + 0.625, s, y + 0.95, 0x6d6a68); put(0.1, 0.16, 1.32, a + 0.625, s, y + 0.5, 0x6d6a68); } }
    const m = new THREE.Mesh(mergeGeometries(gs), mat); m.position.set(b.x, b.y, b.z); m.castShadow = m.receiveShadow = true; scene.add(m); culler.prop(m, 700);
  }
}

export function buildVolcano(world, scene, q, culler, photos = null) {
  const fields = [], d = new THREE.Object3D(), V = q.view, mat = propMaterial({ color: 0x1b1715 }, { key: 'kool', color: 'vec4 kb = texture2D(tRock, vec2(vLP.x+vLP.z, vLP.y*0.4)*0.9); diffuseColor.rgb *= 0.5+1.2*kb.b;' });
  buildSea(world, scene); buildBridges(world, scene, culler);
  for (const v of [0, 1]) { const l = world.stumps.filter((o) => o.v === v).map((o) => { d.position.set(o.x, o.y, o.z); d.rotation.set(o.tilt, o.rot, 0); d.scale.setScalar(o.s); d.updateMatrix(); return { m: d.matrix.clone(), r: 5 * o.s }; }); if (l.length) fields.push(photos ? woods(scene, q, photos, v ? 'kaal2' : 'kaal', l, { sx: v ? 0.34 : 1.35, sy: v ? 0.38 : 1.45, seed: 40 + v, from: 'kaal', still: true, max: () => 300 * V, cast: true }) : new Field(scene, l, { geo: stumpGeo(40 + v), mat, max: () => 210 * V, cast: true })); }
  for (const f of [new Fumes(world, scene), new Ash(scene)]) { f.tune(q); fields.push(f); } return fields;
}
