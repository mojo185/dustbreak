// Watervallen en grot in beeld: het dak van de grot, vallend water, de rivier, opspattende nevel en een regenboog. Waar alles ligt, bepalen cave.js en world.js.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { clamp, fbm, gullies, lerp, rng, smooth, vnoise } from './noise.js';
import { LIP, curve, time } from './cave.js';
import { BAKE_UV, HAZE, U, patchFast, rockLook, waterMaterial } from './shading.js';
import { Field } from './culling.js';

const pick = (...k) => Object.fromEntries(k.map((n) => [n, U[n]])), AIR = ['fogColor', 'fogNear', 'fogFar', 'uHaze', 'uSun', 'uSunC', 'uAmb', 'uTime'];

// ---------- het dak van de grot ----------
// Een gebogen gewelf met de berg erbovenop. aLit: hoeveel zon en hemellicht een punt krijgt, want de gebakken kaart hoort bij de grond eronder.
function roofGeo(world, high) {
  const C = world.cave, R = C.R, na = high ? 200 : 104, P = [], L = [], I = [], under = 22, face = high ? 30 : 18, over = 12, row = under + face + over + 3;
  for (let i = 0; i <= na; i++) {
    // de uiteinden steken ongelijk naar voren
    const a0 = -1.5 + (C.len + 3) * i / na, k = C.window(a0), end = Math.min(a0 + 1.5, C.len + 1.5 - a0), f = C.frame(a0, 0), w = f.w, top = C.top(a0), out = lerp(w + 9, w + LIP, k);
    const at = (s, y, lit, sky) => { const n = fbm(s * 0.22 + 7, y * 0.22 + a0 * 0.16, 3) - 0.5, m = fbm(a0 * 0.35 + 30, y * 0.6 + s * 0.2, 2) - 0.5, bulge = end < 1.2 ? (vnoise(s * 0.3, y * 0.3) - 0.35) * 3 * (i < na / 2 ? -1 : 1) : 0, q = C.frame(a0 + bulge, s + n * 1.6 * (s > 0 && y > 8 ? 1 : 0.3)); P.push(q.x, f.y + y + m * 1.8 + (y > 8 ? n * 1.5 : 0), q.z); L.push(lit, sky); };
    const back = -(w + 9), mouth = smooth(16, 0, end);
    for (let j = 0; j <= under; j++) { const t = j / under, s = lerp(back, out, t), u = s / w; const y = Math.abs(u) > 1 && !(u > 0 && k > 0.5) ? C.ceil(a0, Math.sign(u) * w, w) - (Math.abs(s) - w) * 0.75 : C.ceil(a0, s, w); at(s, y, 0, clamp(0.24 + 0.4 * mouth + 0.6 * k * smooth(-w, out, s))); }
    const y0 = C.ceil(a0, out, w) - (k > 0.5 ? 0 : 5);
    for (let j = 0; j <= face; j++) { const t = j / face; const y = lerp(y0, top - 0.6, t), wet = smooth(C.open * 0.66 + 5, C.open * 0.66 - 2, Math.abs(a0 - C.mid)), g = gullies(a0, y * 0.8, 0.15, 1, 0.16, 3), ledge = smooth(0.35, 0.85, vnoise(a0 * 0.05 + 3, y * 0.42)) - 0.4; // geulen omlaag en richels; achter het vallende water alleen naar binnen
      const bulge = (g * 1.5 + ledge * 1.9) * smooth(0, 0.10, t) * smooth(1.05, 0.9, t); at(out + (vnoise(a0 * 0.4, t * 9) - 0.4) * 1.4 * k + Math.sin(t * 3.1) * 0.9 * k + (wet > 0 ? lerp(bulge, Math.min(0, bulge - 0.6), wet) : bulge), y, smooth(0, 0.12, t), (0.45 + 0.55 * t) * (0.72 + 0.28 * smooth(-0.5, 0.3, g))); }
    for (let j = 0; j <= over; j++) { const s = lerp(out - 0.6, back - 3, j / over); at(s, top + 0.8 * Math.sin(Math.PI * j / over) - 0.9 * smooth(0.85, 1, j / over) * 2, 1, 1); }
  }
  for (let i = 0; i < na; i++) for (let j = under; j < row - 1; j++) { const o = i * row + j, p = o + row; I.push(o, o + 1, p, o + 1, p + 1, p); }
  // de twee voorkanten: van het gewelf omhoog naar de bovenkant
  const cap = (i, flip) => { const base = i * row, m = 7, start = P.length / 3; for (let j = 0; j <= under; j++) { const lo = base + j, hiS = j / under, top = base + under + face + 2 + Math.round((1 - hiS) * over); for (let q = 0; q <= m; q++) { const t = q / m, b = Math.sin(t * Math.PI) * (vnoise(j * 0.5, q * 0.9 + i) - 0.25) * 3.4 * (flip ? 1 : -1), A = [0, 1, 2].map((c) => lerp(P[lo * 3 + c], P[top * 3 + c], t)), f = C.frame(i ? C.len : 0, 0); P.push(A[0] + f.tx * b, A[1], A[2] + f.tz * b); L.push(0.9 * smooth(0, 0.25, t), 0.35 + 0.6 * t); } }
    for (let j = 0; j < under; j++) for (let q = 0; q < m; q++) { const o = start + j * (m + 1) + q, p = o + m + 1; if (flip) I.push(o, p, o + 1, o + 1, p, p + 1); else I.push(o, o + 1, p, o + 1, p + 1, p); } };
  cap(0, false); cap(na, true);
  if (C.side > 0) for (let i = 0; i < I.length; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aLit', new THREE.Float32BufferAttribute(L, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
// De binnenkant van de grot: een huid van de wegrand aan de ene kant over het gewelf naar de andere kant. Water heeft er geulen, richels en scheuren in gesleten.
// Aan de kant van het raam loopt hij niet door tot de grond maar tot de lip waar het water valt.
function skin(C, a, t) { // t: 0 = voet achterwand, 1 = voet of lip aan de kant van het raam. Geeft s, hoogte en richting naar binnen
  const f = C.frame(a, 0), w = f.w, k = C.window(a), p = Math.PI * (1 - t), c = Math.cos(p), v = Math.sin(p), W = w + 1.3, top = C.ceil(a, 0, w) - 0.35;
  let s = Math.sign(c) * Math.pow(Math.abs(c), 0.62) * W, y = -0.5 + (top + 0.5) * Math.pow(v, 0.72); if (t > 0.5 && k > 0) { const u = (t - 0.5) * 2, q = u * (w + LIP - 0.3); s = lerp(s, q, k); y = lerp(y, C.ceil(a, q, w) - 0.35 * (1 - u), k); } return { f, s, y, k, inS: -c * (1 - k * (t > 0.5 ? 1 : 0)), inY: -Math.max(0.15, v) };
}
function skinGeo(world, high) {
  const C = world.cave, na = Math.round((C.len + 2) / (high ? 0.55 : 1.05)), nt = high ? 58 : 32, P = [], L = [], I = [];
  for (let i = 0; i <= na; i++) {
    const a = -1 + (C.len + 2) * i / na, end = Math.min(a + 1, C.len + 1 - a), lift = 1.1 * smooth(2.4, 0, end), mouth = smooth(24, 0, end);
    for (let j = 0; j <= nt; j++) {
      const t = j / nt, q = skin(C, a, t), arc = t * 30, up = clamp(q.y / 10), foot = smooth(0, 0.05, Math.min(t, q.k > 0.5 && t > 0.5 ? 1 : 1 - t)), lip = q.k * smooth(0.90, 1, t);
      // geulen lopen van het gewelf naar beneden; richels liggen vlak; daarbovenop grote en kleine bulten en een paar diepe scheuren
      const g = gullies(a, arc, 0.12, t < 0.5 ? -1 : 1, 0.17, 3), shelf = (1 - Math.abs(2 * vnoise(q.y * 0.55 + vnoise(a * 0.07, 5) * 3, a * 0.045 + (t > 0.5 ? 40 : 0)) - 1)) * smooth(0.95, 0.5, up), big = fbm(a * 0.11 + 60, arc * 0.13, 3) - 0.5, small = vnoise(a * 0.9, arc * 0.9) - 0.5, crack = smooth(0.06, 0, Math.abs(vnoise(a * 0.10 + arc * 0.035, arc * 0.05 + 77) - 0.5));
      const d = (g * 0.62 + shelf * 0.75 + big * 2.0 + small * 0.34 - crack * 0.9 - 0.15) * foot * (1 - lip) , low = d * (1 - 0.35 * up), x = C.frame(a, q.s + q.inS * low); P.push(x.x, q.f.y + q.y + q.inY * Math.max(-1.2, low) * smooth(0.1, 0.5, up) + lift * up, x.z);
      const hollow = clamp(0.62 + 0.30 * g + 0.45 * big + 0.25 * shelf - 0.5 * crack, 0.25, 1.1), day = C.glow(x.x, x.z), side = q.k * smooth(0.55, 0.02, t) * 0.25; L.push(0, clamp((0.13 + 0.62 * mouth + 0.72 * Math.max(0, day - 0.26) * (0.6 + 0.4 * (1 - up)) + side + 0.35 * lip) * hollow, 0.03, 1));
    }
  }
  const n = nt + 1; for (let i = 0; i < na; i++) for (let j = 0; j < nt; j++) { const o = i * n + j, p = o + n; I.push(o, o + 1, p, o + 1, p + 1, p); } if (C.side > 0) for (let i = 0; i < I.length; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aLit', new THREE.Float32BufferAttribute(L, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
// Druipsteen: groepjes kegels aan het gewelf, hoog boven de weg, en stompen aan de voet van de wand. Alles in een vorm, dus een tekenopdracht.
function drips(world, high) {
  const C = world.cave, r = rng(7070), P = [], L = [], I = [], cone = (x, y, z, h, rad, lit) => { const S = high ? 7 : 5, N = high ? 6 : 4, o = P.length / 3, bx = (r() - 0.5) * 0.3, bz = (r() - 0.5) * 0.3, ph = r() * 9; for (let j = 0; j <= N; j++) { const t = j / N, q = rad * (Math.pow(1 - t, 1.5) * 0.78 + 0.22 * (1 - t) * (0.6 + 0.7 * vnoise(t * 6, ph))) + 0.012; for (let i = 0; i <= S; i++) { const b = (i / S) * Math.PI * 2; P.push(x + Math.cos(b) * q * (1 + 0.25 * Math.sin(b * 2 + ph)) + bx * t * h * 0.2, y + h * t, z + Math.sin(b) * q + bz * t * h * 0.2); L.push(0, lit * (0.8 + 0.3 * t)); } } for (let j = 0; j < N; j++) for (let i = 0; i < S; i++) { const p = o + j * (S + 1) + i, q = p + S + 1; if (h < 0) I.push(p, p + 1, q, p + 1, q + 1, q); else I.push(p, q, p + 1, p + 1, q, q + 1); } };
  const lit = (x, z) => 0.10 + 0.55 * Math.max(0, C.glow(x, z) - 0.2);
  for (let n = 0; n < (high ? 46 : 26); n++) { const a = 5 + r() * (C.len - 10), t = 0.16 + r() * 0.68, m = 3 + ((r() * 6) | 0); for (let i = 0; i < m; i++) { const b = a + (r() - 0.5) * 3.2, q = skin(C, b, clamp(t + (r() - 0.5) * 0.09, 0.1, 0.9)), x = C.frame(b, q.s), room = q.y - 6.3, h = Math.min(Math.max(0.4, room), 0.35 + r() * r() * 2.9); if (q.y < 5) continue; cone(x.x, q.f.y + q.y + 0.5, x.z, -(h + 0.5), 0.10 + h * 0.13, lit(x.x, x.z)); } }
  for (let n = 0; n < (high ? 90 : 46); n++) { const a = 4 + r() * (C.len - 8), back = r() < 0.6 || C.window(a) > 0.05, f = C.frame(a, 0), x = C.frame(a, (back ? -1 : 1) * (f.w + 0.5 + r() * 0.9)), h = 0.3 + r() * r() * 1.5; cone(x.x, world.height(x.x, x.z) - 0.35, x.z, h + 0.35, 0.28 + h * 0.28, lit(x.x, x.z)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aLit', new THREE.Float32BufferAttribute(L, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
// Pilaren in het open raam, tussen de weg en het water: in het midden uitgesleten, met geulen
function pillars(world, high) {
  const C = world.cave, gs = []; for (const a of C.posts) { const f = C.frame(a, 0), q = C.frame(a, f.w + 3.1), seg = high ? 26 : 14, rows = high ? 24 : 13, P = [], L = [], I = []; for (let j = 0; j <= rows; j++) { const t = j / rows, y = lerp(-1.5, 11.9, t); for (let i = 0; i <= seg; i++) { const b = (i % seg / seg) * Math.PI * 2, cx = Math.cos(b), cz = Math.sin(b), ring = 1 - Math.abs(2 * vnoise(y * 0.8 + a, 3) - 1), g = gullies(b * 2.2 + (i === seg ? 0 : 0) + a, y, 0.1, 1, 0.34, 2) * Math.sin(Math.PI * (i % seg) / seg), r = (1.05 + 1.6 * Math.pow(Math.abs(t - 0.42) * 1.85, 2.3)) * (0.66 + 0.75 * fbm(cx * 1.5 + a, cz * 1.5 + t * 4, 3)) + ring * 0.28 + g * 0.16; P.push(q.x + cx * r, f.y + y, q.z + cz * r); L.push(0, (0.24 + 0.30 * smooth(0, 0.3, t)) * (0.75 + 0.3 * ring)); } }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const o = j * (seg + 1) + i, p = o + seg + 1; I.push(o, p, o + 1, o + 1, p, p + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aLit', new THREE.Float32BufferAttribute(L, 2)); g.setIndex(I); g.computeVertexNormals(); gs.push(g); }
  return gs.length ? mergeGeometries(gs) : null;
}
// Rots met eigen licht per punt; onder het dak nat en glimmend. Bij het raam danst het licht dat door het water valt over de wand.
const caveMaterial = (C) => { const m = C.frame(C.mid, 0), out = C.frame(C.mid, 10); return patchFast(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), rockLook(-0.1, { key: 'grot', warp: 'vec3 gN = normalize(vWN); eP.y += (abs(gN.x) > abs(gN.z) ? -sign(gN.x*gN.y)*vWP.x : -sign(gN.z*gN.y)*vWP.z)*step(gN.y,-0.25);', // op het gewelf loopt de rotsfoto mee met de kromming, anders trekt hij in strepen
   uniforms: { uGap: { value: new THREE.Vector4(m.x, m.y + 5, m.z, C.open) }, uOut: { value: new THREE.Vector3((out.x - m.x) / 10, 0, (out.z - m.z) / 10) } },
   vary: 'varying vec2 vLit;', vpars: 'attribute vec2 aLit;', vert: 'vLit = aLit;', color: /* glsl */ `bake.r = vLit.x; bake.g = vLit.y; float in1 = 1.0-smoothstep(0.0,0.4,vLit.x); diffuseColor.rgb *= mix(1.0,0.74,in1);`,
   after: /* glsl */ `if (in1 > 0.01) { vec3 gV = normalize(vWP-cameraPosition), gR = reflect(gV,newN), gd = vWP-uGap.xyz; float gap = exp(-dot(gd.xz,gd.xz)/(uGap.w*uGap.w*0.9)), face = max(dot(newN,uOut),0.0);
      float gt = uTime*0.10; vec2 cp = vec2(dot(vWP.xz,vec2(uOut.z,-uOut.x))+vWP.y*0.35, vWP.y-dot(vWP.xz,uOut.xz)*0.5)*0.085; float ca = texture2D(tSand,cp+vec2(gt*0.30,gt)).b, cb = texture2D(tSand,cp*1.31-vec2(gt*0.22,-gt*0.83)).b, cau = pow(clamp(1.0-abs(ca-cb)*3.6,0.0,1.0),5.0);
      extra += diffuseColor.rgb*in1*gap*(uSunC*vec3(0.62,0.72,0.66)*(0.10+face*(0.35+1.5*cau))+uAmb*0.25*face); // licht door het water
      float fr = 0.03+0.30*pow(1.0-abs(dot(gV,newN)),4.0), shine = smoothstep(0.35,0.62,s1.b*0.3+m.r*0.5+0.1); extra += in1*shine*fr*(uAmb*vec3(0.60,0.64,0.60)*(vLit.y*0.7+gap*0.5*max(dot(gR,uOut),0.0)) + uSunC*gap*pow(max(dot(gR,uOut),0.0),5.0)*0.5); }` }), false); };

// ---------- vallend water ----------
// uv.x = plek dwars (0 tot 1), uv.y = seconden sinds de rand. Het patroon schuift per seconde een seconde op, dus het versnelt en rekt uit zoals echt water.
// Het water valt niet als een plaat: rotsblokken op de rand verdelen het in stromen. flow = hoeveel water er op een plek over de rand gaat (0 tot 1)
const flow = (f, side) => { const u = side / f.half, n = fbm(side * 0.16 + f.x * 0.3, f.z * 0.2, 3), split = f.half > 8 ? smooth(0.06, 0.20, Math.abs(vnoise(side * 0.115 + f.x, 9) - 0.46)) : 1; return clamp((0.30 + 1.25 * n) * (0.35 + 0.65 * split) * smooth(1, 0.80, Math.abs(u) + (n - 0.5) * 0.35)); };
function sheetGeo(f, world, { seg, layer, cut = 1 }) {
  const P = [], T = [], S = [], I = [], cols = Math.max(8, Math.round(f.half * 2)), end = time(f), rows = seg, L = [-f.dz, f.dx], pre = 5;
  for (let j = -pre; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const u = i / cols, side = (u - 0.5) * 2 * f.half, q = flow(f, side), lip = (vnoise(side * 0.35 + layer * 9, 2) - 0.5) * 1.6, t = j < 0 ? 0 : (j / rows) * end * cut; let x, y;
    if (j < 0) { x = (j / pre) * 13 + 0.2; y = 0.05 + 0.25 * q + 0.10 * layer; } else { const [a, b] = curve({ speed: f.speed * (0.72 + 0.5 * q) + layer * 0.55 + lip * 0.3 }, t); x = a + 0.2 + layer * 0.25; y = b + 0.05 + 0.25 * q + 0.1 * layer; }
    const wide = 1 + 0.16 * (t / end) ** 2; P.push(f.x + f.dx * x + L[0] * side * wide, f.top + y, f.z + f.dz * x + L[1] * side * wide); T.push(u, j < 0 ? j / pre * 0.6 : t); S.push(clamp(1 - (f.top + y - f.base) / 8), q);
  }
  const n = cols + 1; for (let j = 0; j < rows + pre; j++) for (let i = 0; i < cols; i++) { const o = j * n + i, p = o + n; I.push(o, p, o + 1, o + 1, p, p + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setAttribute('aLow', new THREE.Float32BufferAttribute(S, 2)); g.setIndex(I); return g;
}
// layer 0 = het water dicht bij de rots, hoger = losse sluiers ervoor
function sheetMaterial(f, layer) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U, uW: { value: f.half * 2 }, uL: { value: new THREE.Vector4(layer, f.uitgang ? 0.62 : 0.94, f.x * 0.13 + f.z * 0.07, f.uitgang ? 1 : 0) }, uD: { value: new THREE.Vector3(f.dx, 0, f.dz) } },
    vertexShader: 'attribute vec2 aLow; varying vec3 w; varying vec2 v; varying vec2 vL; void main(){ v=uv; vL=aLow; vec4 p=modelMatrix*vec4(position,1.0); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
    fragmentShader: /* glsl */ `varying vec3 w; varying vec2 v; varying vec2 vL; uniform sampler2D tRock,tSand; uniform float uTime,uW; uniform vec4 uL; uniform vec3 uSun,uSunC,uAmb,uD; ${HAZE}
    // Water valt in pakketten: een scherpe, bolle kop met een sluier die erachteraan waait. Elke baan heeft eigen maat en ritme.
    float comet(float x, float t, float wide, float len){ float c = x/wide, i = floor(c), h = fract(sin(i*91.345+uL.x*7.7+uL.z)*47453.55), u = fract(c)-0.5, ph = t/(len*(0.75+0.6*h))+h*17.0, f = fract(ph), g = fract(sin(floor(ph)*12.98+i*4.1)*43758.5); u += (g-0.5)*0.5; return f*f*(1.0-smoothstep(0.90,1.0,f+abs(u)*0.35))*smoothstep(0.50,0.06,abs(u)/(0.45+0.55*f))*(0.35+0.65*g); }
    void main(){
      float age = smoothstep(0.0,1.7,v.y), x = v.x*uW, t = v.y-uTime, k = uL.x*3.7+uL.z;
      x += (texture2D(tSand, vec2(x*0.02+k, t*0.07)).b-0.5)*0.9*age; // in de val slingert het water
      float off = texture2D(tSand, vec2(x*0.017+k,0.3)).b*2.2; vec4 a = texture2D(tRock, vec2(x*0.045+k, (t+off)*0.30)), b = texture2D(tRock, vec2(x*0.26+k*2.0, (t*1.03+off*1.7)*0.47)), c = texture2D(tSand, vec2(x*0.90-k, (t*1.06+off)*0.42)), e = texture2D(tSand, vec2(x*2.3+k, (t*0.98+off*0.6)*0.75));
      float com = max(max(comet(x,t,0.95,0.52), comet(x+0.9,t+0.37,1.6,0.80)), comet(x+0.3,t+0.11,0.42,0.34)*0.8)*(0.35+1.1*e.b), n = a.b*0.26+b.b*0.28+c.b*0.26+e.b*0.20, side = min(v.x,1.0-v.x)*uW, ed = smoothstep(0.0,2.6,side+(b.b-0.62)*4.0);
      float q = vL.y*(uL.x < 0.5 ? 1.0 : 0.72), dens = q*mix(1.35,0.80,age)+(n-0.5)*mix(1.5,2.9,age)+com*mix(0.25,0.60,age)-(uL.x < 0.5 ? 0.18 : 0.52), al = smoothstep(0.10,0.62,dens)*ed;
      float mist = smoothstep(0.05,1.0,vL.x); al = max(al*uL.y, mist*ed*0.42*smoothstep(0.25,0.65,n)*(1.0-uL.w*0.6)); al *= smoothstep(-0.6,-0.45,v.y); vec3 view = w-cameraPosition; float ds = length(view); vec3 V = view/ds; if (uL.w > 0.5) al *= smoothstep(0.8,4.0,ds); if (al < 0.01) discard;
      bool behind = dot(V,uD) > 0.0; float hit = max(dot(uD,uSun)*0.55+0.25,0.10), thick = smoothstep(0.15,0.95,dens+com*0.35), relief = 0.30+0.66*thick+(b.r-0.5)*0.6+(c.r-0.5)*0.7+(e.b-0.5)*0.55; vec3 lit = uAmb*vec3(0.50,0.60,0.68)*(0.55+0.45*thick)+uSunC*vec3(0.86,0.78,0.66)*hit*relief;
      // dun water is glasachtig en donker, geklopt water wit
      vec3 col = mix(vec3(0.13,0.21,0.21), vec3(0.80,0.85,0.86), clamp(thick*0.85+mist*0.35,0.0,1.0))*lit; if (behind) col = mix(vec3(0.20,0.34,0.32), vec3(0.86,0.96,0.93), thick*0.55+0.25*n)*(uAmb*0.16+uSunC*vec3(0.17,0.19,0.17)*(0.25+1.0*(1.0-al)+0.5*com)); // van achteren schijnt de zon erdoorheen
      col += uSunC*pow(max(dot(V,uSun),0.0),6.0)*0.7*(1.0-0.6*al); gl_FragColor = vec4(mix(col,hazeColor(V),hazeAmount(view,cameraPosition.y)), clamp(al,0.0,1.0)); }` });
}
// Schuim waar het water neerkomt: kolkt van de voet weg het meertje op
function foam(f) {
  const L = [-f.dz, f.dx], [reach] = curve(f, time(f)), w = f.half * 1.25 + 3, far = f.raam ? 19 : 7, near = f.raam ? 7 : 4, cx = f.x + f.dx * reach, cz = f.z + f.dz * reach, g = new THREE.BufferGeometry(), at = (a, s) => [cx + f.dx * a + L[0] * s, f.base + 0.05, cz + f.dz * a + L[1] * s];
  g.setAttribute('position', new THREE.Float32BufferAttribute([...at(-near, -w), ...at(-near, w), ...at(far, w), ...at(far, -w)], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([-near, -w, -near, w, far, w, far, -w], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
  return [g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...pick(...AIR, 'tRock', 'tSand'), uS: { value: new THREE.Vector4(far, near, w, f.half) } }, vertexShader: 'varying vec3 w; varying vec2 v; void main(){ v=uv; vec4 p=modelMatrix*vec4(position,1.0); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
    fragmentShader: /* glsl */ `varying vec3 w; varying vec2 v; uniform sampler2D tRock,tSand; uniform vec4 uS; uniform float uTime; uniform vec3 uSun,uSunC,uAmb; ${HAZE}
    void main(){ float d = v.x > 0.0 ? v.x/uS.x : -v.x/uS.y, e = max(abs(v.y)-uS.w*0.85,0.0)/(uS.z-uS.w*0.85), r = length(vec2(d,e)); vec2 p = vec2(v.x-uTime*1.5*(1.0-0.5*d), v.y-sign(v.y)*uTime*0.25)*0.055; vec2 q = (texture2D(tSand,p*0.7).rg-0.5)*0.10;
      float n = texture2D(tRock,p+q).b*0.5+texture2D(tSand,p*2.7-q).b*0.3+texture2D(tRock,p*5.3+q*2.0).b*0.2, cell = 1.0-abs(texture2D(tSand,p*1.7+q).b*2.0-1.0), a = smoothstep(0.30+0.45*r,0.52+0.42*r,n*0.8+cell*0.25)*smoothstep(1.0,0.72,r)*0.9; if (a < 0.01) discard;
      vec3 view = w-cameraPosition, V = normalize(view), c = vec3(0.80,0.86,0.86)*(uAmb*0.52+uSunC*vec3(0.80,0.72,0.60)*max(uSun.y,0.0))*(0.55+0.7*n); gl_FragColor = vec4(mix(c,hazeColor(V),hazeAmount(view,cameraPosition.y)),a); }` })];
}
// Rotsblokken op de rand, waar de stroom zich splitst, en natte richels in de wand waar het water op breekt
function boulders(f, high) {
  const r = rng(Math.round(f.x * 7 + f.z * 3) >>> 0), L = [-f.dz, f.dx], P = [], Q = [], I = [], rock = (a, s, y, sx, sy, sz) => { const g = new THREE.IcosahedronGeometry(1, high ? 3 : 2), p = g.attributes.position, o = P.length / 3, h = r() * 50, map = new Map(); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y1 = p.getY(i), z = p.getZ(i), key = `${x.toFixed(3)},${y1.toFixed(3)},${z.toFixed(3)}`; if (!map.has(key)) { map.set(key, map.size); const n = 0.62 + 0.55 * fbm(x * 1.1 + h, z * 1.1 + y1 * 1.3 + h, 3) + 0.14 * gullies(x * 2 + h, y1 * 2, 0.1, 1, 0.9, 2), u = x * sx * n, t = z * sz * n; P.push(f.x + f.dx * (a + u) + L[0] * (s + t), y + y1 * sy * n, f.z + f.dz * (a + u) + L[1] * (s + t)); Q.push(0.9, clamp(0.55 + 0.45 * y1, 0.25, 1)); } I.push(o + map.get(key)); } };
  const step = Math.max(1.6, f.half / 9); for (let s = -f.half - 1; s <= f.half + 1; s += step) { const q = flow(f, s), edge = Math.abs(s) > f.half * 0.86; if (q < 0.34 || edge) { const z = 0.9 + r() * (edge ? 1.6 : 0.9); rock(-0.9 - r() * 0.8, s + (r() - 0.5) * step * 0.7, f.top + 0.05 + r() * 0.35, z * 0.9, z * 0.72, z); } }
  const g = new THREE.BufferGeometry(); if (!I.length) return null; g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aLit', new THREE.Float32BufferAttribute(Q, 2)); g.setIndex(I); g.computeVertexNormals(); return g;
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
    if (world.cave) { const C = world.cave; for (let i = 0; i < 150; i++) { const a = 3 + r() * (C.len - 6), q = skin(C, a, 0.15 + r() * 0.7), p = C.frame(a, q.s); add(p.x, q.f.y + q.y - 0.2, p.z, 0.022 + r() * 0.02, 3, 1.5 + r() * 2.5, q.y, 0); } } // druppels van het gewelf
    // flarden nevel laag over de rivier en de weg erlangs
    if (world.river) for (let i = 6; i < world.river.pts.length; i += 7) { const p = world.river.pts[i]; add(p[0] + (r() - 0.5) * 16, p[2] + 0.6, p[1] + (r() - 0.5) * 16, 4 + r() * 3, 2, 10 + r() * 6, 5 * (r() - 0.3), 4 * (r() - 0.5)); }
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    this.n = list.length; const g = new THREE.InstancedBufferGeometry(), at = (n, from, to) => g.setAttribute(n, new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap((l) => l.slice(from, to))), to - from)); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); at('iA', 0, 4); at('iB', 4, 7); at('iC', 7, 9);
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: pick(...AIR, 'tRock'), vertexShader: /* glsl */ `attribute vec4 iA; attribute vec3 iB; attribute vec2 iC; uniform float uTime; varying vec2 vU; varying vec4 vC; varying vec3 vW;
      void main(){ float t = fract(uTime/iB.z+iB.y), h = fract(iB.y*17.3), size = iA.w, turn = iB.y*40.0+t*(h-0.5)*1.5, al; vec3 p = iA.xyz;
        bool drip = iB.x > 2.5; if (drip) { float s = t*iB.z; p.y -= min(4.9*s*s,iC.x+1.0); al = step(4.9*s*s,iC.x)*0.5; } else if (iB.x > 0.5 && iB.x < 1.5) { float s = t*iB.z; p.xz += iC*s; p.y += (2.2+3.6*h)*s-4.9*s*s; al = (1.0-t)*0.6; }
        else { p.xz += iC*(t-0.15*t*t); p.y += size*(iB.x < 0.5 ? 0.75 : 0.18)*t; size *= 0.45+0.9*t; al = smoothstep(0.0,0.14,t)*(1.0-smoothstep(0.35,1.0,t)); }
        vec3 q = (viewMatrix*vec4(p,1.0)).xyz; float d = -q.z; al *= drip || (iB.x > 0.5 && iB.x < 1.5) ? 1.0-smoothstep(45.0,75.0,d) : smoothstep(1.0,9.0,d)*(1.0-smoothstep(230.0,320.0,d)); float c = cos(turn), s = sin(turn);
        bool drop = drip || (iB.x > 0.5 && iB.x < 1.5); q.xy += drop ? position.xy*size*(drip ? vec2(0.6,5.0) : vec2(0.55,1.7)) : mat2(c,s,-s,c)*position.xy*size; vU = position.xy; vW = p; vC = vec4(iB.x,iB.y,t,al); gl_Position = projectionMatrix*vec4(q,1.0); if (al <= 0.003) gl_Position = vec4(2.0,2.0,2.0,1.0); }`,
    fragmentShader: /* glsl */ `varying vec2 vU; varying vec4 vC; varying vec3 vW; uniform sampler2D tRock; uniform vec3 uSunC,uAmb,uSun; uniform float uTime; ${HAZE}
      void main(){ float d = length(vU); if (d > 1.0) discard; vec3 v = vW-cameraPosition, V = normalize(v); vec3 lit = uAmb*0.62+uSunC*vec3(1.05,0.95,0.80)*(0.45+0.55*pow(max(dot(V,uSun),0.0),5.0)); float a;
        if (vC.x > 2.5 || (vC.x > 0.5 && vC.x < 1.5)) a = vC.w*(1.0-smoothstep(0.3,1.0,d)); else { vec2 u = vU*0.16+vC.y*vec2(7.0,3.0); float n = texture2D(tRock,u-vec2(0.0,uTime*0.006)).b*0.6+texture2D(tRock,u*2.3+0.4).b*0.4; a = smoothstep(0.95,0.15,d+(0.55-n)*1.1)*vC.w*(vC.x < 0.5 ? 0.30 : 0.13); }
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
  const rock = world.cave || world.cascades.length ? caveMaterial(world.cave || { mid: 0, open: 1, frame: () => ({ x: 0, y: -999, z: 0 }) }) : null;
  if (world.cave) { add(roofGeo(world, q.high), rock, 900); add(skinGeo(world, q.high), rock, 420); add(drips(world, q.high), rock, 200); const p = pillars(world, q.high); if (p) add(p, rock, 300); }
  for (const f of world.cascades) { for (let layer = 0; layer < (f.uitgang ? 1 : f.raam && q.high ? 3 : 2); layer++) add(sheetGeo(f, world, { seg: q.high ? 26 : 16, layer }), sheetMaterial(f, layer), f.raam ? 900 : 480, 4 + layer); if (!f.droog) add(...foam(f), 420, 3.5); const g = boulders(f, q.high); if (g) add(g, rock, f.raam ? 700 : 400); }
  // de rivier als lint, en ronde meertjes
  if (world.river) { const wm = waterMaterial(), S = world.river.pts, P = [], I = []; S.forEach((p, i) => { const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l, w = p[3] + 5; P.push(p[0] - nx * w, p[2], p[1] - nz * w, p[0] + nx * w, p[2], p[1] + nz * w); if (i) { const o = i * 2; I.push(o - 2, o - 1, o, o - 1, o + 1, o); } });
    const pools = world.river.pools, inPool = (i) => pools.some((c) => Math.hypot((S[i][0] - c.x) / (c.rx + 3), (S[i][1] - c.z) / (c.rz + 3)) < 1), keep = []; for (let i = 0; i < I.length; i += 6) if (!inPool(I[i] / 2)) keep.push(...I.slice(i, i + 6)); // niet twee lagen water over elkaar
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(keep); add(g, wm, 700, 3); for (const c of pools) add(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2).scale(c.rx + 4, 1, c.rz + 4).translate(c.x, c.y, c.z), wm, 700, 3); }
  world.spouts = world.cascades.map((f) => { const [d] = curve(f, time(f)); return { x: f.x + f.dx * d, y: f.base, z: f.z + f.dz * d, half: f.half, lx: -f.dz, lz: f.dx, big: f.raam ? 1.6 : f.uitgang ? 1.2 : 0.8 }; });
  const mist = new Mist(world, scene); mist.tune(q); return [mist];
}
