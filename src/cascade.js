// Watervallen en grot in beeld: het dak van de grot, vallend water, de rivier, opspattende nevel en een regenboog. Waar alles ligt, bepalen cave.js en world.js.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { clamp, fbm, lerp, rng, smooth, vnoise } from './noise.js';
import { LIP, curve, time } from './cave.js';
import { BAKE_UV, HAZE, U, patchFast, rockLook, waterMaterial } from './shading.js';
import { Field } from './culling.js';

const pick = (...k) => Object.fromEntries(k.map((n) => [n, U[n]])), AIR = ['fogColor', 'fogNear', 'fogFar', 'uHaze', 'uSun', 'uSunC', 'uAmb', 'uTime'];

// ---------- het dak van de grot ----------
// Een gebogen gewelf met de berg erbovenop. aLit: hoeveel zon en hemellicht een punt krijgt, want de gebakken kaart hoort bij de grond eronder.
function roofGeo(world, high) {
  const C = world.cave, R = C.R, na = high ? 110 : 64, P = [], L = [], I = [], under = 22, face = high ? 18 : 11, over = 12, row = under + face + over + 3;
  for (let i = 0; i <= na; i++) {
    // de uiteinden steken ongelijk naar voren
    const a0 = -1.5 + (C.len + 3) * i / na, k = C.window(a0), end = Math.min(a0 + 1.5, C.len + 1.5 - a0), f = C.frame(a0, 0), w = f.w, top = C.top(a0), out = lerp(w + 9, w + LIP, k);
    const at = (s, y, lit, sky) => { const n = fbm(s * 0.22 + 7, y * 0.22 + a0 * 0.16, 3) - 0.5, m = fbm(a0 * 0.35 + 30, y * 0.6 + s * 0.2, 2) - 0.5, bulge = end < 1.2 ? (vnoise(s * 0.3, y * 0.3) - 0.35) * 3 * (i < na / 2 ? -1 : 1) : 0, q = C.frame(a0 + bulge, s + n * 1.6 * (s > 0 && y > 8 ? 1 : 0.3)); P.push(q.x, f.y + y + m * 1.8 + (y > 8 ? n * 1.5 : 0), q.z); L.push(lit, sky); };
    const back = -(w + 9), mouth = smooth(16, 0, end);
    for (let j = 0; j <= under; j++) { const t = j / under, s = lerp(back, out, t), u = s / w; const y = Math.abs(u) > 1 && !(u > 0 && k > 0.5) ? C.ceil(a0, Math.sign(u) * w, w) - (Math.abs(s) - w) * 0.75 : C.ceil(a0, s, w); at(s, y, 0, clamp(0.24 + 0.4 * mouth + 0.6 * k * smooth(-w, out, s))); }
    const y0 = C.ceil(a0, out, w) - (k > 0.5 ? 0 : 5);
    for (let j = 0; j <= face; j++) { const t = j / face; at(out + (vnoise(a0 * 0.4, t * 9) - 0.4) * 1.4 * k + Math.sin(t * 3.1) * 0.9 * k, lerp(y0, top - 0.6, t), smooth(0, 0.12, t), 0.45 + 0.55 * t); }
    for (let j = 0; j <= over; j++) { const s = lerp(out - 0.6, back - 3, j / over); at(s, top + 0.8 * Math.sin(Math.PI * j / over) - 0.9 * smooth(0.85, 1, j / over) * 2, 1, 1); }
  }
  for (let i = 0; i < na; i++) for (let j = 0; j < row - 1; j++) { const o = i * row + j, p = o + row; I.push(o, o + 1, p, o + 1, p + 1, p); }
  // de twee voorkanten: van het gewelf omhoog naar de bovenkant
  const cap = (i, flip) => { const base = i * row, m = 7, start = P.length / 3; for (let j = 0; j <= under; j++) { const lo = base + j, hiS = j / under, top = base + under + face + 2 + Math.round((1 - hiS) * over); for (let q = 0; q <= m; q++) { const t = q / m, b = Math.sin(t * Math.PI) * (vnoise(j * 0.5, q * 0.9 + i) - 0.25) * 3.4 * (flip ? 1 : -1), A = [0, 1, 2].map((c) => lerp(P[lo * 3 + c], P[top * 3 + c], t)), f = C.frame(i ? C.len : 0, 0); P.push(A[0] + f.tx * b, A[1], A[2] + f.tz * b); L.push(0.9 * smooth(0, 0.25, t), 0.35 + 0.6 * t); } }
    for (let j = 0; j < under; j++) for (let q = 0; q < m; q++) { const o = start + j * (m + 1) + q, p = o + m + 1; if (flip) I.push(o, p, o + 1, o + 1, p, p + 1); else I.push(o, o + 1, p, o + 1, p + 1, p); } };
  cap(0, false); cap(na, true);
  if (C.side > 0) for (let i = 0; i < I.length; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aLit', new THREE.Float32BufferAttribute(L, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
// Pilaren in het open raam, tussen de weg en het water
function pillars(world) {
  const C = world.cave, gs = []; for (const a of C.posts) { const f = C.frame(a, 0), q = C.frame(a, f.w + 3.1), seg = 12, rows = 11, P = [], L = [], I = []; for (let j = 0; j <= rows; j++) { const t = j / rows, y = lerp(-1.5, 11.5, t); for (let i = 0; i <= seg; i++) { const b = (i / seg) * Math.PI * 2, r = (1.0 + 1.5 * Math.pow(Math.abs(t - 0.45) * 1.9, 2.2)) * (0.75 + 0.6 * fbm(Math.cos(b) * 1.4 + a, Math.sin(b) * 1.4 + t * 4, 3)); P.push(q.x + Math.cos(b) * r, f.y + y, q.z + Math.sin(b) * r); L.push(0, 0.3 + 0.3 * smooth(0, 0.3, t)); } }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const o = j * (seg + 1) + i, p = o + seg + 1; I.push(o, p, o + 1, o + 1, p, p + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aLit', new THREE.Float32BufferAttribute(L, 2)); g.setIndex(I); g.computeVertexNormals(); gs.push(g); }
  return gs.length ? mergeGeometries(gs) : null;
}
// Rots met eigen licht per punt; onder het dak nat en glimmend, met een zweem van het licht dat door het water valt
const caveMaterial = () => patchFast(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), rockLook(-0.1, { key: 'grot', warp: 'vec3 gN = normalize(vWN); eP.y += (abs(gN.x) > abs(gN.z) ? -sign(gN.x*gN.y)*vWP.x : -sign(gN.z*gN.y)*vWP.z)*step(gN.y,-0.25);', // op het gewelf loopt de rotsfoto mee met de kromming, anders trekt hij in strepen
   vary: 'varying vec2 vLit;', vpars: 'attribute vec2 aLit;', vert: 'vLit = aLit;', color: /* glsl */ `bake.r = vLit.x; bake.g = vLit.y; float in1 = 1.0-smoothstep(0.0,0.4,vLit.x); diffuseColor.rgb *= mix(1.0,0.72,in1);` }));

// ---------- vallend water ----------
// uv.x = plek dwars (0 tot 1), uv.y = seconden sinds de rand. Het patroon schuift per seconde een seconde op, dus het versnelt en rekt uit zoals echt water.
function sheetGeo(f, world, { seg, layer, cut = 1 }) {
  const P = [], T = [], S = [], I = [], cols = Math.max(6, Math.round(f.half * 1.4)), end = time(f), rows = seg, L = [-f.dz, f.dx], pre = 5;
  for (let j = -pre; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const u = i / cols, side = (u - 0.5) * 2 * f.half, lip = (vnoise(side * 0.35 + layer * 9, 2) - 0.5) * 1.6, t = j < 0 ? 0 : (j / rows) * end * cut; let x, y;
    if (j < 0) { x = (j / pre) * 13 - lip * 0 + 0.2; y = 0.25 + 0.10 * layer; } else { const [a, b] = curve({ speed: f.speed + layer * 0.55 + lip * 0.3 }, t); x = a + 0.2 + layer * 0.25; y = b + 0.25 + 0.1 * layer; }
    const wide = 1 + 0.10 * (t / end) ** 2; P.push(f.x + f.dx * x + L[0] * side * wide, f.top + y, f.z + f.dz * x + L[1] * side * wide); T.push(u, j < 0 ? j / pre * 0.6 : t); S.push(clamp(1 - (f.top + y - f.base) / 7));
  }
  const n = cols + 1; for (let j = 0; j < rows + pre; j++) for (let i = 0; i < cols; i++) { const o = j * n + i, p = o + n; I.push(o, p, o + 1, o + 1, p, p + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setAttribute('aLow', new THREE.Float32BufferAttribute(S, 1)); g.setIndex(I); return g;
}
function sheetMaterial(f, layer) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U, uW: { value: f.half * 2 }, uL: { value: new THREE.Vector4(layer, f.uitgang ? 0.62 : f.raam ? 0.95 : 0.9, f.x * 0.13 + f.z * 0.07, f.uitgang ? 1 : 0) }, uD: { value: new THREE.Vector3(f.dx, 0, f.dz) } },
    vertexShader: 'attribute float aLow; varying vec3 w; varying vec2 v; varying float vL; void main(){ v=uv; vL=aLow; vec4 p=modelMatrix*vec4(position,1.0); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
    fragmentShader: /* glsl */ `varying vec3 w; varying vec2 v; varying float vL; uniform sampler2D tRock,tSand; uniform float uTime,uW; uniform vec4 uL; uniform vec3 uSun,uSunC,uAmb,uD; ${HAZE}
    void main(){
      float x = v.x*uW, t = v.y-uTime, k = uL.x*3.7+uL.z;
      // strengen: brede pakketten water die samen vallen, met fijne draden erin. Elke streng begint op zijn eigen moment
      float off = texture2D(tSand, vec2(x*0.017+k,0.3)).b*2.2; vec4 a = texture2D(tRock, vec2(x*0.045+k, (t+off)*0.34)), b = texture2D(tRock, vec2(x*0.17+k*2.0, (t*1.03+off*1.7)*0.62)), c = texture2D(tSand, vec2(x*0.52-k, (t*1.06+off)*1.05));
      float body = texture2D(tRock, vec2(x*0.021+k*1.3, 0.17+v.y*0.02)).b, n = a.b*0.40+b.b*0.36+c.b*0.24, side = min(v.x,1.0-v.x)*uW, ed = smoothstep(0.0,2.4,side+(a.b-0.6)*3.0);
      float thick = smoothstep(0.30,0.62,body+(uL.x < 0.5 ? 0.20 : -0.02)), age = smoothstep(0.0,1.6,v.y), al = smoothstep(mix(0.24,0.47,age),mix(0.52,0.74,age),n+thick*0.26-0.04)*ed;
      al = max(al*uL.y, smoothstep(0.1,1.0,vL)*ed*0.5*smoothstep(0.25,0.6,n)*(1.0-uL.w*0.6)); al *= smoothstep(-0.6,-0.45,v.y); vec3 view = w-cameraPosition; float ds = length(view); vec3 V = view/ds; if (uL.w > 0.5) al *= smoothstep(0.8,4.0,ds); if (al < 0.01) discard;
      bool behind = dot(V,uD) > 0.0; float hit = max(dot(uD,uSun)*0.55+0.25,0.10), relief = 0.40+0.95*smoothstep(0.34,0.70,n)+(b.r-0.5)*0.6; vec3 lit = uAmb*vec3(0.62,0.70,0.76)+uSunC*vec3(0.92,0.80,0.64)*hit*relief;
      vec3 col = mix(vec3(0.20,0.30,0.31), vec3(0.88,0.92,0.92), smoothstep(0.30,0.72,n)+vL*0.3)*lit; if (behind) col = mix(vec3(0.36,0.52,0.50), vec3(0.92,0.98,0.95), smoothstep(0.42,0.78,n))*(uAmb*0.20+uSunC*vec3(0.19,0.21,0.19)*(0.35+1.1*(1.0-al))); // van achteren schijnt de zon erdoorheen
      col += uSunC*pow(max(dot(V,uSun),0.0),6.0)*0.8*(1.0-0.6*al); gl_FragColor = vec4(mix(col,hazeColor(V),hazeAmount(view,cameraPosition.y)), clamp(al,0.0,1.0)); }` });
}

// ---------- nevel ----------
// Wolken fijne druppels die van de voet van elke waterval wegwaaien, en losse spetters die opspringen. Alles beweegt op de grafische chip.
class Mist {
  constructor(world, scene) {
    const r = rng(616), list = [], add = (x, y, z, size, soort, life, dx, dz) => list.push([x, y, z, size, soort, r(), life, dx, dz]);
    for (const f of world.cascades) {
      const L = [-f.dz, f.dx], [reach] = curve(f, time(f)), n = Math.round(f.half * (f.raam ? 2.3 : 2)), h = f.top - f.base;
      for (let i = 0; i < n; i++) { const s = (r() * 2 - 1) * f.half, d = reach + (r() - 0.5) * 3; add(f.x + f.dx * d + L[0] * s, f.base + 0.4, f.z + f.dz * d + L[1] * s, (f.raam ? 6.5 : f.uitgang ? 1.6 : 2.6) * (0.7 + r() * 0.7), 0, 4 + r() * 3, f.dx * (f.raam ? 11 : 4), f.dz * (f.raam ? 11 : 4)); }
      for (let i = 0; i < n * 5; i++) { const s = (r() * 2 - 1) * f.half, d = reach + (r() - 0.5) * 2; add(f.x + f.dx * d + L[0] * s, f.base, f.z + f.dz * d + L[1] * s, 0.035 + r() * r() * 0.075, 1, 0.7 + r() * 0.5, f.dx * (1 + r() * 3) + (r() - 0.5) * 4, f.dz * (1 + r() * 3) + (r() - 0.5) * 4); }
      if (f.raam) for (let i = 0; i < 12; i++) add(f.x + f.dx * (reach * 0.7) + L[0] * (r() * 2 - 1) * f.half, f.base + h * (0.15 + r() * 0.5), f.z + f.dz * reach * 0.7 + L[1] * (r() * 2 - 1) * f.half, 5 + r() * 3, 0, 6 + r() * 3, f.dx * 9, f.dz * 9); // waaiende sluiers halverwege
    }
    // flarden nevel laag over de rivier en de weg erlangs
    if (world.river) for (let i = 6; i < world.river.pts.length; i += 7) { const p = world.river.pts[i]; add(p[0] + (r() - 0.5) * 16, p[2] + 0.6, p[1] + (r() - 0.5) * 16, 4 + r() * 3, 2, 10 + r() * 6, 5 * (r() - 0.3), 4 * (r() - 0.5)); }
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    this.n = list.length; const g = new THREE.InstancedBufferGeometry(), at = (n, from, to) => g.setAttribute(n, new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap((l) => l.slice(from, to))), to - from)); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); at('iA', 0, 4); at('iB', 4, 7); at('iC', 7, 9);
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: pick(...AIR, 'tRock'), vertexShader: /* glsl */ `attribute vec4 iA; attribute vec3 iB; attribute vec2 iC; uniform float uTime; varying vec2 vU; varying vec4 vC; varying vec3 vW;
      void main(){ float t = fract(uTime/iB.z+iB.y), h = fract(iB.y*17.3), size = iA.w, turn = iB.y*40.0+t*(h-0.5)*1.5, al; vec3 p = iA.xyz;
        if (iB.x > 0.5 && iB.x < 1.5) { float s = t*iB.z; p.xz += iC*s; p.y += (2.2+3.6*h)*s-4.9*s*s; al = (1.0-t)*0.6; }
        else { p.xz += iC*(t-0.15*t*t); p.y += size*(iB.x < 0.5 ? 0.75 : 0.18)*t; size *= 0.45+0.9*t; al = smoothstep(0.0,0.14,t)*(1.0-smoothstep(0.35,1.0,t)); }
        vec3 q = (viewMatrix*vec4(p,1.0)).xyz; float d = -q.z; al *= iB.x > 0.5 && iB.x < 1.5 ? 1.0-smoothstep(45.0,75.0,d) : smoothstep(1.0,9.0,d)*(1.0-smoothstep(230.0,320.0,d)); float c = cos(turn), s = sin(turn);
        bool drop = iB.x > 0.5 && iB.x < 1.5; q.xy += drop ? position.xy*size*vec2(0.55,1.7) : mat2(c,s,-s,c)*position.xy*size; vU = position.xy; vW = p; vC = vec4(iB.x,iB.y,t,al); gl_Position = projectionMatrix*vec4(q,1.0); if (al <= 0.003) gl_Position = vec4(2.0,2.0,2.0,1.0); }`,
    fragmentShader: /* glsl */ `varying vec2 vU; varying vec4 vC; varying vec3 vW; uniform sampler2D tRock; uniform vec3 uSunC,uAmb,uSun; uniform float uTime; ${HAZE}
      void main(){ float d = length(vU); if (d > 1.0) discard; vec3 v = vW-cameraPosition, V = normalize(v); vec3 lit = uAmb*0.62+uSunC*vec3(1.05,0.95,0.80)*(0.45+0.55*pow(max(dot(V,uSun),0.0),5.0)); float a;
        if (vC.x > 0.5 && vC.x < 1.5) a = vC.w*(1.0-smoothstep(0.3,1.0,d)); else { vec2 u = vU*0.16+vC.y*vec2(7.0,3.0); float n = texture2D(tRock,u-vec2(0.0,uTime*0.006)).b*0.6+texture2D(tRock,u*2.3+0.4).b*0.4; a = smoothstep(0.95,0.15,d+(0.55-n)*1.1)*vC.w*(vC.x < 0.5 ? 0.30 : 0.13); }
        gl_FragColor = vec4(mix(lit*vec3(0.86,0.90,0.92),hazeColor(V),hazeAmount(v,cameraPosition.y)),a); }` });
    const m = this.m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 17; scene.add(m);
    // regenboog: staat altijd recht tegenover de zon, 42 graden om je eigen schaduw heen, en alleen waar nevel hangt
    const big = world.cascades.find((f) => f.raam); this.bow = null; if (!big) return;
    const [reach] = curve(big, time(big)), b = this.bow = new THREE.Mesh(new THREE.PlaneGeometry(big.half * 3.2, 34), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: pick('uSun', 'uSunC', 'uTime', 'tRock'), vertexShader: 'varying vec3 w; varying vec2 v; void main(){ v=uv; vec4 p=modelMatrix*vec4(position,1.0); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
      fragmentShader: /* glsl */ `varying vec3 w; varying vec2 v; uniform vec3 uSun,uSunC; uniform float uTime; uniform sampler2D tRock; void main(){ float a = degrees(acos(clamp(dot(normalize(w-cameraPosition),-uSun),-1.0,1.0))), t = (a-40.2)/2.4, n = texture2D(tRock,v*vec2(0.5,0.3)-vec2(0.0,uTime*0.01)).b; if (t < -0.6 || t > 1.6) discard;
        vec3 c = max(1.0-abs(vec3(t-0.92,t-0.52,t-0.14))*vec3(2.5,2.6,2.8),0.0); float f = smoothstep(0.0,0.22,v.x)*smoothstep(1.0,0.78,v.x)*smoothstep(0.0,0.12,v.y)*smoothstep(1.0,0.55,v.y)*(0.35+0.9*n); gl_FragColor = vec4(c*uSunC*0.42*f,1.0); }` }));
    b.position.set(big.x + big.dx * (reach + 6), big.base + 15, big.z + big.dz * (reach + 6)); b.rotation.y = Math.atan2(big.dx, big.dz); b.renderOrder = 16; scene.add(b);
  }
  tune(q) { this.m.geometry.instanceCount = Math.round(this.n * q.mist); this.m.visible = q.mist > 0; if (this.bow) this.bow.visible = q.mist > 0; }
  update() {}
}

export function buildCascades(world, scene, q, culler) {
  const add = (g, m, max, order = 0) => { const o = new THREE.Mesh(g, m); o.renderOrder = order; scene.add(o); culler.prop(o, max); o.receiveShadow = false; return o; };
  if (world.cave) { const m = caveMaterial(); add(roofGeo(world, q.high), m, 900); const p = pillars(world); if (p) add(p, m, 300); }
  for (const f of world.cascades) for (const layer of f.uitgang ? [0] : [0, 1]) add(sheetGeo(f, world, { seg: q.high ? 26 : 16, layer }), sheetMaterial(f, layer), f.raam ? 900 : 480, 4 + layer);
  // de rivier als lint, en ronde meertjes
  if (world.river) { const wm = waterMaterial(), S = world.river.pts, P = [], I = []; S.forEach((p, i) => { const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l, w = p[3] + 5; P.push(p[0] - nx * w, p[2], p[1] - nz * w, p[0] + nx * w, p[2], p[1] + nz * w); if (i) { const o = i * 2; I.push(o - 2, o - 1, o, o - 1, o + 1, o); } });
    const pools = world.river.pools, inPool = (i) => pools.some((c) => Math.hypot((S[i][0] - c.x) / (c.rx + 3), (S[i][1] - c.z) / (c.rz + 3)) < 1), keep = []; for (let i = 0; i < I.length; i += 6) if (!inPool(I[i] / 2)) keep.push(...I.slice(i, i + 6)); // niet twee lagen water over elkaar
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(keep); add(g, wm, 700, 3); for (const c of pools) add(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2).scale(c.rx + 4, 1, c.rz + 4).translate(c.x, c.y, c.z), wm, 700, 3); }
  world.spouts = world.cascades.map((f) => { const [d] = curve(f, time(f)); return { x: f.x + f.dx * d, y: f.base, z: f.z + f.dz * d, half: f.half, lx: -f.dz, lz: f.dx, big: f.raam ? 1.6 : f.uitgang ? 1.2 : 0.8 }; });
  const mist = new Mist(world, scene); mist.tune(q); return [mist];
}
