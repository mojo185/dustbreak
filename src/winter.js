// Het winterlandschap in beeld: besneeuwde sparren, ijspegels, een ijsboog, berghutten, een stoeltjeslift en vallende sneeuw.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { vnoise, rng, lerp } from './noise.js';
import { U, propMaterial, BAKE_UV, HAZE, FIRELIGHT } from './shading.js';
import { TREES } from './jungle.js';
import { Field } from './culling.js';
import { woods } from './wild.js';

const TAU = Math.PI * 2;
const tint = (g, c) => { if (g.index) g = g.toNonIndexed(); const k = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };

// ---------- sparren ----------
// Lagen van afhangende takken met een gekartelde rand. Geen doorzichtige bladeren: dat scheelt een telefoon veel werk. kleur.r = schaduw, kleur.g = 1 voor naalden, 0 voor schors
function firGeo(k, far, high) {
  const T = TREES[k], r = rng(300 + k), P = [], C = [], I = [], v = (x, y, z, a, n = 1) => { P.push(x, y, z); C.push(a, n, 0); return P.length / 3 - 1; }, H = T.top * 1.95, base = k === 3 ? 1.7 : 0.5, tiers = far ? 3 : k === 3 ? (high ? 9 : 7) : 5, seg = far ? 5 : high ? 14 : 10, sides = far ? 3 : 5;
  let last; for (let i = 0; i < 2; i++) { const row = [], R = i ? 0.06 : T.trunk; for (let s = 0; s <= sides; s++) { const a = (s / sides) * TAU; row.push(v(Math.cos(a) * R, i ? H * 0.8 : -0.8, Math.sin(a) * R, 0.75, 0)); } if (last) for (let s = 0; s < sides; s++) I.push(last[s], row[s], last[s + 1], last[s + 1], row[s], row[s + 1]); last = row; }
  for (let t = 0; t < tiers; t++) {
    const f = t / tiers, y1 = lerp(base, H, (t + 1.55) / (tiers + 0.55)), y0 = lerp(base, H, f * 0.94), R = T.crown * (1 - f) ** 0.85 * (0.9 + r() * 0.2) + 0.12, turn = r() * TAU, lx = (r() - 0.5) * 0.12, lz = (r() - 0.5) * 0.12, top = v(lx, Math.min(y1, H), lz, 0.55), mid = [], rim = [], low = [];
    for (let s = 0; s < seg; s++) { const a = turn + (s / seg) * TAU, long = s & 1 ? 0.72 : 1, w = long * (0.86 + r() * 0.28), c = Math.cos(a), z = Math.sin(a), h = y1 - y0; mid.push(v(c * R * 0.5 * (0.9 + 0.2 * w), y0 + h * 0.42 + (s & 1 ? -0.10 : 0.06) * R * 0.5, z * R * 0.5 * (0.9 + 0.2 * w), 0.82)); rim.push(v(c * R * w, y0 - R * 0.10 * w + (s & 1 ? 0.16 * R : 0), z * R * w, 1.05)); if (!far) low.push(v(c * R * 0.35, y0 + h * 0.12, z * R * 0.35, 0.22)); }
    for (let s = 0; s < seg; s++) { const n = (s + 1) % seg; I.push(top, mid[n], mid[s], mid[s], mid[n], rim[s], mid[n], rim[n], rim[s]); if (!far) I.push(rim[s], rim[n], low[s], rim[n], low[n], low[s]); }
  }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g = g.toNonIndexed(); g.computeVertexNormals(); return g;
}
const firMaterial = () => propMaterial({ vertexColors: true, side: THREE.DoubleSide }, { key: 'spar', normal: true, vary: 'varying float vH;', vert: /* glsl */ `
    #ifdef USE_INSTANCING
      vec3 ip = instanceMatrix[3].xyz;
    #else
      vec3 ip = vec3(0.0);
    #endif
    vH = fract(ip.x*0.371+ip.z*0.193); float sw = smoothstep(2.0,14.0,position.y); transformed.x += (sin(uTime*0.9+ip.x)*0.13+sin(uTime*2.6+position.y+ip.z)*0.035)*sw; transformed.z += cos(uTime*0.8+ip.z)*0.09*sw;`,
  color: /* glsl */ `
    vec2 fu = vec2(atan(vLP.z,vLP.x)*1.3, vLP.y*0.55+vH*7.0); vec4 n1 = texture2D(tSand, fu*vec2(0.5,0.42)), n2 = texture2D(tRock, fu*0.21+vH);
    vec3 needle = mix(vec3(0.010,0.030,0.026), vec3(0.045,0.095,0.070), n1.b)*(0.8+0.5*vH), bark = vec3(0.10,0.070,0.052)*(0.5+n1.b);
    float up = gl_FrontFacing ? newN.y : -1.0, sn = smoothstep(0.20,0.46, up*0.62+(n2.b-0.5)*0.85+(n1.b-0.5)*0.55+0.02+vH*0.10)*step(0.5,vColor.g);
    if (!gl_FrontFacing) newN = -newN; // onderkant van de takken
    diffuseColor.rgb = mix(mix(bark, needle, vColor.g), vec3(0.80,0.86,0.94)*(0.80+0.28*n1.b), sn);
    float hi = smoothstep(2.0,7.0,vLP.y); bake.r = mix(bake.r,0.95,hi); bake.g = mix(bake.g,1.0,hi)*vColor.r; bake.r *= 0.5+0.5*vColor.r;` });

// ---------- ijs ----------
// Doorschijnend blauw met lichte aders; naar de zon toe gloeit het
const iceMaterial = (key = 'ijs') => propMaterial({}, { key, normal: true, color: /* glsl */ `
    float sx = abs(newN.x) > abs(newN.z) ? 1.0 : 0.0; vec2 q = vec2(mix(vWP.x,vWP.z,sx), vWP.y*0.45); vec4 a = texture2D(tRock, q*0.11), b = texture2D(tCliff, q*0.05+0.3);
    vec3 V = normalize(vWP-cameraPosition), T = sx > 0.5 ? vec3(0.0,a.g-0.5,a.r-0.5) : vec3(a.r-0.5,a.g-0.5,0.0); vec3 N0 = newN; newN = normalize(newN+T*1.7);
    diffuseColor.rgb = mix(vec3(0.13,0.27,0.36), vec3(0.62,0.76,0.85), smoothstep(0.30,0.78,a.b*0.6+b.b*0.45));
    float sn = smoothstep(0.42,0.60, N0.y+(a.b-0.5)*0.4); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82,0.87,0.94), sn);
    vec3 R = reflect(V,newN); float fr = 0.03+0.97*pow(1.0-max(dot(-V,newN),0.0),5.0); vec3 sk = textureLod(tSky, vec2(atan(R.z,R.x)/6.2831853+0.5, asin(clamp(R.y,-1.0,1.0))/3.14159265+0.5), 4.0).rgb;
    extra = (sk*fr*0.6*bake.g + vec3(0.09,0.22,0.29)*(0.12*uAmb+(1.7*pow(max(dot(V,uSun),0.0),3.0)*(0.3+0.7*bake.r)+0.35*bake.r)*uSunC)*(0.4+a.b) + vec3(1.0,0.80,0.55)*uSunC*pow(max(dot(R,uSun),0.0),90.0)*5.0*bake.r)*(1.0-sn);` });
function icicleGeo(lod) { // een rij pegels van verschillende lengte, bovenkant op 0
  const r = rng(91), gs = []; for (let i = 0; i < (lod ? 8 : 15); i++) { const x = (i / (lod ? 7 : 14) - 0.5) * 2 + (r() - 0.5) * 0.12, l = (0.25 + 0.95 * r() ** 1.6) * (1 - 0.45 * Math.abs(x)), w = (lod ? 0.085 : 0.055) + l * 0.05; gs.push(new THREE.ConeGeometry(w, l, lod ? 3 : 5, 1, true).rotateX(Math.PI).translate(x, -l / 2, 0.05 + r() * 0.12)); }
  const g = mergeGeometries(gs); g.deleteAttribute('uv'); return g;
}

// ---------- berghut ----------
function hutGeo() {
  const gs = [], B = (w, h, l, x, y, z, c) => gs.push(tint(new THREE.BoxGeometry(w, h, l).translate(x, y, z), c)), LOG = 0x5a3c26, DARK = 0x38251a, SNOW = 0xe9f0f8, LIT = 0xffc866; // LIT gloeit in de shader
  B(6.6, 1.6, 5.4, 0, -0.5, 0, 0x6b6a6c); for (let i = 0; i < 9; i++) { const y = 0.42 + i * 0.27; for (const z of [-2.4, 2.4]) gs.push(tint(new THREE.CylinderGeometry(0.15, 0.15, 6.7, 6).rotateZ(Math.PI / 2).translate(0, y, z), i & 1 ? LOG : 0x4d3320)); for (const x of [-3, 3]) gs.push(tint(new THREE.CylinderGeometry(0.15, 0.15, 5.5, 6).rotateX(Math.PI / 2).translate(x, y + 0.13, 0), i & 1 ? 0x4d3320 : LOG)); }
  B(5.8, 2.4, 4.6, 0, 1.5, 0, DARK); const W = 3.3, H = 2.2, a = Math.atan2(H, W); // zadeldak met de nok naar voren
  for (const s of [-1, 1]) { const len = Math.hypot(W, H) + 0.7; for (const [t, o, c, ex] of [[0.14, 0, DARK, 0], [0.42, 0.27, SNOW, -0.1]]) gs.push(tint(new THREE.BoxGeometry(len + ex, t, 6.8 + ex).rotateZ(-s * a).translate(s * (W / 2 + 0.12) + s * Math.sin(a) * o, 2.75 + H / 2 - 0.12 + Math.cos(a) * o, 0), c)); }
  for (const z of [-2.35, 2.35]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-3, 2.7, z, 3, 2.7, z, 0, 4.7, z, 3, 2.7, z, -3, 2.7, z, 0, 4.7, z], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(12).fill(0), 2)); g.computeVertexNormals(); gs.push(tint(g, LOG)); }
  B(1.0, 1.9, 0.1, -0.2, 1.2, 2.58, 0x7a1c10); for (const x of [-1.9, 1.6]) { B(1.15, 1.0, 0.08, x, 1.65, 2.56, LIT); B(0.07, 1.0, 0.12, x, 1.65, 2.58, DARK); B(1.3, 0.09, 0.14, x, 2.2, 2.58, DARK); B(1.4, 0.16, 0.3, x, 1.08, 2.66, SNOW); } B(0.8, 0.7, 0.08, 0, 3.5, 2.42, LIT); for (const x of [-3.18, 3.18]) B(0.08, 0.9, 1.2, x, 1.65, 0.4, LIT);
  B(0.7, 1.7, 0.7, 1.7, 4.1, -1.2, 0x6b6a6c); B(0.85, 0.22, 0.85, 1.7, 5.05, -1.2, SNOW); return mergeGeometries(gs);
}
const hutMaterial = () => propMaterial({ vertexColors: true }, { key: 'hut', color: 'vec4 hn = texture2D(tRock, vec2(vLP.x+vLP.z, vLP.y*3.0)*0.35); float lit = step(0.9,vColor.r)*step(vColor.b,0.3); diffuseColor.rgb *= mix(0.55+0.9*hn.b, 1.0, step(0.7,vColor.b)); extra = lit*vec3(1.9,1.05,0.36)*(0.75+0.4*sin(vLP.x*3.0)*sin(vLP.y*4.0)); diffuseColor.rgb *= 1.0-0.7*lit;' });

// ---------- stoeltjeslift ----------
// Twee kabels boven de baan. De stoeltjes schuiven in de shader langs de kabel, dus alles samen is twee tekenopdrachten.
function buildLift(world, scene, culler) {
  const L = world.lift, st = [], wide = 74, X = [-L.tz, L.tx], gy = (u) => world.height(L.x + X[0] * u, L.z + X[1] * u), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), beam = (a, b, t, n = 6) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), l = A.distanceTo(B); q.setFromUnitVectors(up, B.clone().sub(A).normalize()); return new THREE.CylinderGeometry(t, t, l, n).applyMatrix4(new THREE.Matrix4().compose(A.lerp(B, 0.5), q, new THREE.Vector3(1, 1, 1))); };
  let y0 = Math.max(gy(-wide), L.y) + 12, y1 = Math.max(gy(wide), L.y) + 12; for (let u = -wide; u <= wide; u += 4) { const t = (u + wide) / (2 * wide), d = gy(u) + (Math.abs(u) < L.half + 4 ? 13 : 7) - lerp(y0, y1, t); if (d > 0) { y0 += d; y1 += d; } }
  const at = (u, v, dy = 0) => [L.x + X[0] * u + L.tx * v, lerp(y0, y1, (u + wide) / (2 * wide)) + dy, L.z + X[1] * u + L.tz * v], G = 1.9;
  for (const u of [-wide, -L.half, L.half, wide]) { const [x, y, z] = at(u, 0); st.push(tint(beam([x, gy(u) - 1, z], [x, y + 0.5, z], 0.34, 9), 0x59626a), tint(beam(at(u, -G - 0.4, 0.35), at(u, G + 0.4, 0.35), 0.16), 0x59626a), tint(new THREE.CylinderGeometry(0.42, 0.5, 0.35, 9).translate(x, y + 0.65, z), 0xe9f0f8)); for (const v of [-G, G]) st.push(tint(beam(at(u - 1.2, v, 0.12), at(u + 1.2, v, 0.12), 0.12), 0x26292c)); }
  for (const v of [-G, G]) st.push(tint(beam(at(-wide, v), at(wide, v), 0.045, 4), 0x17191b)); const mat = propMaterial({ vertexColors: true }, { key: 'lift' }), m = new THREE.Mesh(mergeGeometries(st), mat); m.castShadow = true; scene.add(m); culler.prop(m, 620);
  const ch = [], n = 9; for (const s of [-1, 1]) for (let k = 0; k < n; k++) { // plek op nul, de shader zet hem langs de kabel
    const c = [0xb3200d, 0xd9890f, 0x1d5c63][k % 3], w = Math.atan2(X[0], X[1]), part = [tint(new THREE.CylinderGeometry(0.035, 0.035, 2.3, 5).translate(0, -1.15, 0), 0x26292c), tint(new THREE.BoxGeometry(1.5, 0.07, 0.5).translate(0, -2.3, 0.12), c), tint(new THREE.BoxGeometry(1.5, 0.6, 0.06).translate(0, -1.98, -0.14), c), tint(new THREE.BoxGeometry(1.5, 0.05, 0.05).translate(0, -1.75, 0.4), 0x26292c), tint(new THREE.BoxGeometry(1.4, 0.1, 0.42).translate(0, -2.22, 0.12), 0xe9f0f8)];
    if ((k * 7 + (s > 0 ? 3 : 0)) % 4 < 2) for (const x of [-0.4, 0.35]) part.push(tint(new THREE.BoxGeometry(0.42, 0.62, 0.3).translate(x, -1.9, 0.08), x < 0 ? 0x1d3f78 : 0xc9541a), tint(new THREE.IcosahedronGeometry(0.15, 1).translate(x, -1.44, 0.08), 0xc79a7c), tint(new THREE.BoxGeometry(0.36, 0.55, 0.2).translate(x, -2.5, 0.42), 0x22262e), tint(new THREE.BoxGeometry(0.12, 0.04, 1.5).translate(x, -2.8, 0.55).rotateX(0.06), 0xe8c33a)); // skiers
    const g = mergeGeometries(part).rotateY(w + (s > 0 ? 0 : Math.PI)), a = new Float32Array(g.attributes.position.count * 2); for (let i = 0; i < a.length; i += 2) { a[i] = (k + 0.5) / n; a[i + 1] = s; } g.setAttribute('aL', new THREE.BufferAttribute(a, 2)); ch.push(g); }
  const A = new THREE.Vector3(...at(-wide, 0)), D = new THREE.Vector3(...at(wide, 0)).sub(A), cm = propMaterial({ vertexColors: true }, { key: 'stoel', uniforms: { uA: { value: A }, uD: { value: D }, uV: { value: new THREE.Vector3(L.tx * G, 0, L.tz * G) } }, vpars: 'attribute vec2 aL; uniform vec3 uA,uD,uV;', vert: 'float ls = fract(aL.x+uTime*0.016); if (aL.y < 0.0) ls = 1.0-ls; transformed.xz += normalize(uV.xz)*sin(uTime*0.9+aL.x*40.0)*0.05*position.y; transformed += uA+uD*ls+uV*aL.y;' });
  const c = new THREE.Mesh(mergeGeometries(ch), cm); c.frustumCulled = false; c.castShadow = false; scene.add(c); const p = m.geometry.boundingSphere; culler.prop(c, 330); Object.assign(culler.props[culler.props.length - 1], { x: p.center.x, y: p.center.y, z: p.center.z, r: p.radius, c: culler.props[culler.props.length - 2].c });
}

// ---------- vallende sneeuw ----------
// Een doos vol vlokken die met de camera meereist. Alles rekent de grafische chip uit, de processor doet niets.
class Snowfall {
  constructor(scene, n) {
    const g = new THREE.InstancedBufferGeometry(), a = new Float32Array(n * 4), r = rng(17); for (let i = 0; i < a.length; i++) a[i] = r(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iF', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n;
    this.vel = { value: new THREE.Vector3() }; this.p = new THREE.Vector3(); this.t = -1;
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: U.uTime, tBake: U.tBake, fogColor: U.fogColor, uSun: U.uSun, uHaze: U.uHaze, uSunC: U.uSunC, uAmb: U.uAmb, uFire: U.uFire, uLamp: U.uLamp, uLampN: U.uLampN, uRain: U.uRain, uVel: this.vel }, vertexShader: /* glsl */ `attribute vec4 iF; uniform float uTime,uRain; uniform vec3 uVel,uSun,uSunC,uAmb; uniform sampler2D tBake; varying vec2 vU; varying vec4 vC; ${BAKE_UV} ${HAZE} ${FIRELIGHT}
      void main(){ vec3 box = vec3(34.0,16.0,34.0), w = vec3(-2.6,-1.9-iF.w*1.3,1.3)*mix(vec3(1.0),vec3(5.0,2.0,4.4),uRain); /* sneeuwstorm: jaagt bijna plat over de baan */ vec3 p = iF.xyz*box + w*uTime + vec3(sin(uTime*1.1+iF.w*40.0),0.0,cos(uTime*0.9+iF.w*70.0))*0.6; p = mod(p-cameraPosition, box)-box*0.5; float d = length(p);
        vec3 q = (viewMatrix*vec4(p,0.0)).xyz, rel = (viewMatrix*vec4(w-uVel,0.0)).xyz; vec2 s = rel.xy-q.xy/max(-q.z,0.5)*rel.z; float l = length(s), sz = 0.018+0.022*iF.w; vec2 dir = l > 0.01 ? s/l : vec2(0.0,1.0); float st = 1.0+min(l*0.35,14.0); // vlokken worden streepjes als je hard rijdt
        q.xy += (dir*position.y*st+vec2(dir.y,-dir.x)*position.x)*sz; vU = position.xy; float sun = texture2D(tBake, bakeUv(p.xz+cameraPosition.xz)).r, a = smoothstep(1.2,3.0,d)*(1.0-smoothstep(11.0,17.0,d))/(1.0+0.16*(st-1.0));
        vec3 V = normalize(p); vC = vec4(vec3(0.62,0.72,0.88)*uAmb+vec3(1.9,1.35,0.85)*uSunC*(0.35+1.4*pow(max(dot(V,uSun),0.0),4.0))*sun+fireLight(p+cameraPosition,vec3(0.0,-1.0,0.0))*0.7, a*0.85); gl_Position = projectionMatrix*vec4(q,1.0); if (a <= 0.0) gl_Position = vec4(2.0,2.0,2.0,1.0); }`,
    fragmentShader: 'varying vec2 vU; varying vec4 vC; void main(){ float d = length(vU); gl_FragColor = vec4(vC.rgb, vC.a*(1.0-smoothstep(0.35,1.0,d))); }' });
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 19; scene.add(m); this.m = m;
  }
  amount(n) { this.m.geometry.instanceCount = n; this.m.visible = n > 0; }
  update(cu) { const t = U.uTime.value, dt = t - this.t, v = this.vel.value; if (dt > 0.001) { const k = 1 / dt, x = (cu.x - this.p.x) * k, y = (cu.y - this.p.y) * k, z = (cu.z - this.p.z) * k; if (Math.hypot(x, y, z) < 90) v.lerp(new THREE.Vector3(x, y, z), 0.3); else v.set(0, 0, 0); this.p.set(cu.x, cu.y, cu.z); this.t = t; } }
}

export { iceMaterial };
export function buildWinter(world, scene, q, culler, photos = null) {
  const fields = [], r = rng(6161), d = new THREE.Object3D(), V = q.view, nn = [0, 1, 0], fir = firMaterial(), ice = iceMaterial();
  for (const k of [3, 4]) { const l = []; for (const t of world.trees) if (t.k === k) { d.position.set(t.x, t.y, t.z); d.rotation.set(t.tilt * 0.5, t.rot, 0); d.scale.set(t.s, t.s * (0.88 + 0.3 * vnoise(t.x, t.z)), t.s); d.updateMatrix(); l.push({ m: d.matrix.clone(), r: TREES[k].top * 1.3 * t.s }); } if (l.length) fields.push(photos ? woods(scene, q, photos, k === 3 ? 'spar' : 'spar2', l, { sx: TREES[k].crown / (k === 3 ? 2.4 : 1.95), sy: TREES[k].top * 1.95 / (k === 3 ? 8.7 : 7.6), seed: 300 + k, snow: true, stem: TREES[k].trunk * 0.8, max: (R) => (190 + R * 18) * V, cast: q.high }) : new Field(scene, l, { geo: firGeo(k, false, q.high), lod: firGeo(k, true), lodAt: q.high ? 85 : 36, mat: fir, max: (R) => (150 + R * 16) * V, cast: q.high, sort: true })); }
  // ijspegels aan steile wanden
  { const n = q.high ? 700 : q.lod > 0.6 ? 420 : 240, l = []; d.rotation.order = 'YXZ'; for (let t = 0; t < n * 30 && l.length < n; t++) { const R = world.routes[r() < 0.8 ? 0 : 1], i = (r() * R.n) | 0, side = (r() < 0.5 ? -1 : 1) * (R.w[i] + 4 + r() * 24), x = R.x[i] - R.tz[i] * side, z = R.z[i] + R.tx[i] * side; if (world.edgeAt(x, z) < 4 || world.normal(x, z, nn)[1] > 0.5 || vnoise(x * 0.05, z * 0.05 + 9) < 0.42) continue; const f = Math.hypot(nn[0], nn[2]), a = nn[0] / f, b = nn[2] / f, s = 1.3 + r() * 2.2; d.position.set(x + a * 0.15, world.height(x, z) + 0.5, z + b * 0.15); d.rotation.set(-Math.acos(Math.min(1, f)) * 0.5, Math.atan2(a, b), 0); d.scale.set(s, s * (0.9 + r()), s); d.updateMatrix(); l.push({ m: d.matrix.clone(), r: s * 1.6 }); } d.rotation.order = 'XYZ'; if (l.length) fields.push(new Field(scene, l, { geo: icicleGeo(false), lod: icicleGeo(true), lodAt: 26, mat: ice, max: () => 150 * V })); }
  if (world.huts.length) fields.push(new Field(scene, world.huts.map((h) => { d.position.set(h.x, h.y, h.z); d.rotation.set(0, h.yaw, 0); d.scale.setScalar(1.15); d.updateMatrix(); return { m: d.matrix.clone(), r: 6 }; }), { geo: hutGeo(), mat: hutMaterial(), max: () => 420 * V, cast: true }));
  if (world.lift) buildLift(world, scene, culler); { const s = new Snowfall(scene, 1400); s.amount(U.uRain.value ? Math.min(1400, q.flakes * 2) : q.flakes); fields.push(s); } return fields;
}
