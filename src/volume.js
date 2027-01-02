// Echte wolken in 3D (volumetrisch): per beeldpunt een straal door een blok dichtheid, met zonlicht dat erin dooft. Gebruikt op Hemelvlucht, zie clouds.js.
//  - Bank: de wolk waar je doorheen springt. De vorm is vooraf in een klein 3D-rooster gerekend, met daarin meteen hoeveel zon er tot elk punt doordringt.
//  - Wakes: de wolk die een wagen meesleurt. Een kegel langs de afgelegde weg, smal bij de wagen en breed waar hij uit de wolk kwam. Een vaste voorraad wordt steeds hergebruikt.
//  - Puffs: losse wolken in de verte. Eenmaal tijdens het laden van de echte wolk gefotografeerd, daarna zijn het platte plaatjes.
// Alles staat in de zachte laag op halve resolutie, stopt bij wat ervoor staat, en rekent niets als het niet in beeld is.
import * as THREE from 'three';
import { clamp, lerp, rng, smooth } from './noise.js';
import { HALF } from './world.js';
import { BAKE_UV, HAZE, U, sunDir } from './shading.js';

const pick = (...k) => Object.fromEntries(k.map((n) => [n, U[n]])), AIR = ['fogColor', 'fogNear', 'fogFar', 'uHaze', 'uSun', 'uSunC', 'uAmb', 'uTime'];
const data3 = (d, w, h, l, format) => { const t = new THREE.Data3DTexture(d, w, h, l); t.format = format; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t; };

// Herhaalbaar blok bollen op bollen: elk punt verft een bol, steeds kleinere maten. Dat is vele malen sneller dan per punt zoeken.
function billows(n = 64) {
  const o = new Float32Array(n ** 3), r = rng(5150); let sum = 0;
  for (const [c, amp] of [[4, 0.52], [8, 0.28], [16, 0.20]]) {
    const L = new Float32Array(n ** 3), s = n / c, R = s * 0.98; sum += amp;
    for (let a = 0; a < c; a++) for (let b = 0; b < c; b++) for (let d = 0; d < c; d++) {
      const x = (a + r()) * s, y = (b + r()) * s, z = (d + r()) * s, q = R * (0.72 + 0.4 * r()), e = Math.ceil(q);
      for (let k = -e; k <= e; k++) for (let j = -e; j <= e; j++) for (let i = -e; i <= e; i++) { const X = Math.floor(x) + i, Y = Math.floor(y) + j, Z = Math.floor(z) + k, v = 1 - ((X - x) ** 2 + (Y - y) ** 2 + (Z - z) ** 2) / (q * q); if (v <= 0) continue; const p = ((Z % n + n) % n * n + (Y % n + n) % n) * n + (X % n + n) % n; if (v > L[p]) L[p] = v; }
    }
    for (let i = 0; i < o.length; i++) o[i] += amp * L[i];
  }
  const t = data3(Uint8Array.from(o, (v) => clamp(v / sum * 1.12) * 255), n, n, n, THREE.RedFormat); t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; return t;
}

// Vorm van een wolk: een hoop bollen met een vlakke, rafelige onderkant. r = dichtheid, g = hoeveel zon er tot dat punt komt. sun = richting in het rooster, size = halve maat in meters.
function heap(seed, size, sun, n = 44, m = 22) {
  const r = rng(seed), B = [[0, -0.10, 0, 0.78, 0.66, 0.72]], d = new Uint8Array(n * m * n * 2), D = new Float32Array(n * m * n);
  for (let i = 0; i < 15; i++) { const a = i / 15 * 6.28 + r() * 0.5, k = 0.30 + 0.40 * r(), R = 0.24 + 0.22 * r(); B.push([Math.cos(a) * k, -0.22 + r() * 0.34, Math.sin(a) * k, R, R * (0.95 + 0.5 * r()), R]); } for (let i = 0; i < 7; i++) { const R = 0.24 + 0.16 * r(); B.push([(r() - 0.5) * 0.7, 0.22 + r() * 0.34, (r() - 0.5) * 0.7, R, R * 1.1, R]); }
  const at = (i, j, k) => (i < 0 || j < 0 || k < 0 || i >= n || j >= m || k >= n ? 0 : D[(k * m + j) * n + i]);
  for (let k = 0; k < n; k++) for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const x = (i + 0.5) / n * 2 - 1, y = (j + 0.5) / m * 2 - 1, z = (k + 0.5) / n * 2 - 1; let v = 0; for (const [a, b, c, R, S, T] of B) v = Math.max(v, 1 - ((x - a) / R) ** 2 - ((y - b) / S) ** 2 - ((z - c) / T) ** 2); D[(k * m + j) * n + i] = Math.sqrt(v) * smooth(-0.98, -0.62, y) * smooth(1, 0.86, Math.max(Math.abs(x), Math.abs(y), Math.abs(z))); }
  const step = 3.2, sx = sun[0] * step / size[0] * n / 2, sy = sun[1] * step / size[1] * m / 2, sz = sun[2] * step / size[2] * n / 2;
  for (let k = 0; k < n; k++) for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { let t = 0; for (let s = 1; s < 11; s++) t += at(Math.round(i + sx * s), Math.round(j + sy * s), Math.round(k + sz * s)); const o = (k * m + j) * n + i; d[o * 2] = D[o] * 255; d[o * 2 + 1] = (0.78 * Math.exp(-t * 0.42) + 0.22 * Math.exp(-t * 0.10)) * 255; }
  return data3(d, n, m, n, THREE.RGFormat);
}

const VERT = 'varying vec3 vW; void main(){ vec4 p = modelMatrix*vec4(position,1.0); vW = p.xyz; gl_Position = projectionMatrix*viewMatrix*p; }';
// Gedeeld: de straal, het blok, en het optellen van voor naar achter. Elke soort wolk geeft zelf `float dens(vec3 p, out vec2 lit)`: dichtheid, en hoeveel zon en hemel er op dat punt valt.
const MARCH = /* glsl */ `varying vec3 vW; uniform highp sampler3D tN; uniform highp sampler2D tDepth; uniform vec2 uRes,uT; uniform vec3 uO,uC,uH,uSun,uSunC,uAmb; uniform float uTime,uSteps,uNear,uGrey; ${HAZE}
vec3 turn(vec3 v){ return vec3(dot(v.xz,uT),v.y,v.x*uT.y-v.z*uT.x); }`;
const MAIN = /* glsl */ `void main(){
  vec3 V = normalize(vW-cameraPosition), o = turn(cameraPosition-uO), d = turn(V); d += vec3(equal(d,vec3(0.0)))*1e-5; vec3 a = (uC-uH-o)/d, b = (uC+uH-o)/d, lo = min(a,b), hi = max(a,b); float t0 = max(max(lo.x,lo.y),max(lo.z,uNear)), t1 = min(hi.x,min(hi.y,hi.z));
  #ifndef BAKE
    t1 = min(t1,0.6000225/(4000.15-(texture2D(tDepth,gl_FragCoord.xy/uRes).r*2.0-1.0)*3999.85)*2000.0/max(-dot(V,vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2])),0.05));
  #endif
  if (t1 <= t0) discard; float st = max((t1-t0)/uSteps,MINSTEP), j = fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715)))), T = 1.0, far = 0.0, s = max(dot(V,uSun),0.0), ph = 0.82+0.75*pow(s,6.0); vec2 L, sum = vec2(0.0);
  for (float i=0.0;i<64.0;i++){ float t = t0+st*(i+j); if (i >= uSteps || t > t1 || T < 0.02) break; float k = dens(o+d*t,L); if (k < 0.01) continue; float e = 1.0-exp(-k*THICK*st); sum += L*T*e; far += t*T*e; T *= 1.0-e; }
  float A = 1.0-T; if (A < 0.004) discard;
  #ifdef BAKE
    gl_FragColor = vec4(sum/A,0.0,A);
  #else
    vec3 c = uSunC*vec3(1.42,1.27,1.08)*sum.x*ph+uAmb*mix(vec3(0.255,0.330,0.455),vec3(0.325,0.330,0.335),uGrey)*sum.y; vec3 v = V*far/A; gl_FragColor = vec4(mix(c,hazeColor(V)*A,hazeAmount(v,cameraPosition.y)*(1.0-uHaze[5].w)),A);
  #endif
}`;
const BOX = new THREE.BoxGeometry(2, 2, 2);
const march = (uniforms, dens, defines) => new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, defines, uniforms, vertexShader: VERT, fragmentShader: MARCH + dens + MAIN });
const place = (m, f, c, h) => { const g = m.matrix.elements; g[0] = f.tx * h[0]; g[1] = 0; g[2] = f.tz * h[0]; g[4] = 0; g[5] = h[1]; g[6] = 0; g[8] = f.tz * h[2]; g[9] = 0; g[10] = -f.tx * h[2]; g[12] = f.x + f.tx * c[0] + f.tz * c[2]; g[13] = f.y + c[1]; g[14] = f.z + f.tz * c[0] - f.tx * c[2]; m.matrixWorld.copy(m.matrix); m.matrixWorldNeedsUpdate = false; };
const turned = (f) => [sunDir.x * f.tx + sunDir.z * f.tz, sunDir.y, sunDir.x * f.tz - sunDir.z * f.tx];

// ---------- de wolk bij een sprong ----------
const BANK = /* glsl */ `uniform highp sampler3D tShape; uniform float uDense;
float dens(vec3 p, out vec2 L){ vec3 q = (p-uC)/uH; vec2 s = texture(tShape,q*0.5+0.5).rg; L = vec2(0.0); if (s.r < 0.02) return 0.0; vec3 w = p+vec3(uTime*-0.9,uTime*0.25,uTime*0.5); float n = texture(tN,w*0.0235).r, m = texture(tN,w*0.071+0.3).r, h = n*0.66+m*0.34, k = smoothstep(0.0,0.30,s.r*1.30-(1.0-h)*1.02);
  float up = texture(tN,(w+SUNL*3.4)*0.0235).r*0.66+m*0.34; float deep = smoothstep(0.25,0.75,s.r); L = vec2(mix(s.g,0.34+0.5*s.g,deep)*clamp(0.62+(h-up)*3.2,0.12,1.35),(0.50+0.34*q.y+0.30*s.g+0.25*deep)*(0.62+0.62*h)); return k*uDense; }`;
const GREY = { value: 0 }; // onder een onweersdek is ook de wolk grijs
class Bank {
  constructor(noise, b, seed, bake) {
    const f = b.f, h = [b.size[0] * 1.32, b.size[1] * 1.32, b.size[2] * 1.32], sun = turned(f), c = [b.a, b.y - f.y, 0]; this.b = b; this.h = h; this.shape = heap(seed, h, sun);
    const u = this.u = { ...pick(...AIR), tN: { value: noise }, tShape: { value: this.shape }, tDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uT: { value: new THREE.Vector2(f.tx, f.tz) }, uO: { value: new THREE.Vector3(f.x, f.y, f.z) }, uC: { value: new THREE.Vector3(...c) }, uH: { value: new THREE.Vector3(...h) }, uSteps: { value: 24 }, uNear: { value: 3.5 }, uDense: { value: 1 }, uGrey: GREY };
    const def = { THICK: '0.17', MINSTEP: '0.9', SUNL: `vec3(${sun.map((v) => v.toFixed(3)).join(',')})` }; this.mat = march(u, BANK, def); if (bake) this.photo = march({ ...u, uSteps: { value: 60 }, uTime: { value: 0 } }, BANK, { ...def, BAKE: 1 });
    const m = this.m = new THREE.Mesh(BOX, this.mat); m.matrixAutoUpdate = false; m.renderOrder = 18; place(m, f, c, h); this.at = new THREE.Vector3().setFromMatrixPosition(m.matrix);
  }
  deep(x, y, z) { const { f, a, size } = this.b, p = x - f.x, q = z - f.z; return ((p * f.tx + q * f.tz - a) / size[0]) ** 2 + ((y - this.b.y) / size[1]) ** 2 + ((p * f.tz - q * f.tx) / size[2]) ** 2; }
}

// ---------- de wolk achter een wagen ----------
const BINS = 64, BIN = 2.5, LANES = 6;
const WAKE = /* glsl */ `uniform highp sampler2D tRow; uniform vec4 uRun,uEye; uniform vec3 uSelf,uCam; uniform float uFlow,uOpen;
float dens(vec3 p, out vec2 L){ L = vec2(0.0); float x = (p.x-uRun.x)/uRun.y; if (x < 0.0 || x > 1.0) return 0.0; vec4 r = texture(tRow,vec2(x,uRun.z)); if (r.w < 0.012) return 0.0; vec2 q = vec2(p.z-r.y,p.y-r.x)/r.z; float e = length(q); if (e > 1.25) return 0.0;
  vec3 w = vec3(p.x-uFlow,p.y,p.z)+uRun.w; float n = texture(tN,w*0.085).r, m = texture(tN,w*0.25+0.4).r, h = n*0.60+m*0.40, k = smoothstep(0.0,0.34,(1.06-e)*1.15-(1.0-h)*(0.72+0.25*(1.0-r.w)))*min(r.w*1.5,1.0)*(1.0-smoothstep(uSelf.x-1.2,uSelf.x+0.8,p.x)); if (k <= 0.0) return 0.0;
  // tussen de camera en de eigen wagen blijft het open, zodat je blijft zien waar je heen vliegt; de wolk trekt er als een koker omheen
  if (uEye.w > 0.0) { vec3 ab = uEye.xyz-uCam, ap = p-uCam; float u = clamp(dot(ap,ab)/dot(ab,ab),0.0,1.15); k *= mix(1.0,smoothstep(0.9,2.9,length(ap-ab*u)+(h-0.5)*1.1)*uOpen,uEye.w); } k *= smoothstep(1.5,8.0,distance(p,uCam));
  float up = texture(tN,(w+SUNL*1.1)*0.085).r*0.60+m*0.40, side = dot(q,vec2(SUNL.z,SUNL.y)); L = vec2(clamp(0.52+0.50*side,0.10,1.0)*clamp(0.66+(h-up)*2.6,0.2,1.35),(0.66+0.30*q.y)*(0.60+0.62*h)); return k; }`;
class Wake {
  constructor(noise, row, lane, f) {
    this.lane = lane; this.y = new Float32Array(BINS); this.s = new Float32Array(BINS); this.t = new Float32Array(BINS).fill(-99); this.c = new Float32Array(BINS); this.car = null; this.f = f;
    const u = this.u = { ...pick(...AIR), tN: { value: noise }, tRow: { value: row }, tDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uT: { value: new THREE.Vector2(f.tx, f.tz) }, uO: { value: new THREE.Vector3(f.x, f.y, f.z) }, uC: { value: new THREE.Vector3() }, uH: { value: new THREE.Vector3(1, 1, 1) }, uSteps: { value: 20 }, uNear: { value: 0.6 }, uRun: { value: new THREE.Vector4(0, BINS * BIN, (lane + 0.5) / LANES, lane * 17.3) }, uEye: { value: new THREE.Vector4() }, uCam: { value: new THREE.Vector3() }, uSelf: { value: new THREE.Vector3() }, uFlow: { value: 0 }, uOpen: { value: 1 }, uGrey: GREY };
    this.mat = march(u, WAKE, { THICK: '0.62', MINSTEP: '0.45', SUNL: 'uSunL' }); u.uSunL = { value: new THREE.Vector3() }; this.mat.fragmentShader = `uniform vec3 uSunL; ${this.mat.fragmentShader}`;
    const m = this.m = new THREE.Mesh(BOX, this.mat); m.matrixAutoUpdate = false; m.frustumCulled = false; m.renderOrder = 22; m.visible = false;
  }
  begin(car, f, a) { this.car = car; this.f = f; this.live = true; this.last = Math.floor((a - (this.a0 = a - 9)) / BIN); this.t.fill(-99); this.c.fill(0); this.flow = 0; this.py = this.ps = undefined; this.wide = car.spec.box[0] * 1.15 + 0.15; const u = this.u; u.uRun.value.x = this.a0; u.uT.value.set(f.tx, f.tz); u.uO.value.set(f.x, f.y, f.z); u.uSunL.value.set(...turned(f)); }
  // c = hoeveel wolk er nog om de wagen hangt
  step(now, dt, d) {
    const { car, f, u } = this, half = THREE.DataUtils.toHalfFloat, o = this.lane * BINS * 4; if (!this.live) return;
    if (car) {
      const a = (car.p[0] - f.x) * f.tx + (car.p[2] - f.z) * f.tz, s = (car.p[0] - f.x) * f.tz - (car.p[2] - f.z) * f.tx, y = car.p[1] + 0.35 - f.y, b = Math.floor((a - this.a0) / BIN);
      if (b < this.last - 2 || b > this.last + 8 || b >= BINS - 1 || Math.abs(s) > 60 || car.cloud < 0.02) this.car = null;
      else { for (let i = this.last; i <= b; i++) { const k = b > this.last ? (i - this.last) / (b - this.last) : 1; this.y[i] = lerp(this.py ?? y, y, k); this.s[i] = lerp(this.ps ?? s, s, k); this.t[i] = now; this.c[i] = car.cloud; } this.y[b + 1] = y; this.s[b + 1] = s; this.c[b + 1] = car.cloud; this.t[b + 1] = now; this.last = b; this.py = y; this.ps = s; u.uSelf.value.set(a, y, s); this.flow += Math.max(0, car.v[0] * f.tx + car.v[2] * f.tz) * dt * 0.55; }
    } else { u.uSelf.value.x = 1e5; this.py = this.ps = undefined; }
    let lo = BINS, hi = -1, y0 = 1e9, y1 = -1e9, s0 = 1e9, s1 = -1e9; u.uFlow.value = this.flow;
    for (let i = 0; i < BINS; i++) { const age = now - this.t[i], k = age < 4 ? this.c[i] * Math.exp(-((age / 1.55) ** 2)) : 0, R = this.wide * (1.1 + 2.6 * (1 - Math.exp(-age * 3.4)) + 0.55 * Math.min(age, 4)), w = Math.sin(i * 0.55 + this.lane * 2 + now * 0.9) * 0.35 * Math.min(age, 3), y = this.y[i] + 0.5 * Math.min(age, 3) + w, s = this.s[i] + w;
      d[o + i * 4] = half(y); d[o + i * 4 + 1] = half(s); d[o + i * 4 + 2] = half(this.t[i] < 0 ? 1 : R); d[o + i * 4 + 3] = half(k); if (k > 0.012) { lo = Math.min(lo, i); hi = i; y0 = Math.min(y0, y - R); y1 = Math.max(y1, y + R); s0 = Math.min(s0, s - R); s1 = Math.max(s1, s + R); } }
    if (hi < 0) { this.m.visible = false; if (!this.car) this.live = false; return; }
    const a0 = this.a0 + (lo - 0.5) * BIN, a1 = this.a0 + (hi + 1.5) * BIN, c = [(a0 + a1) / 2, (y0 + y1) / 2, (s0 + s1) / 2], h = [(a1 - a0) / 2, (y1 - y0) / 2 * 1.15, (s1 - s0) / 2 * 1.15]; u.uC.value.set(...c); u.uH.value.set(...h); place(this.m, f, c, h); this.m.visible = true;
  }
  stop() { this.live = false; this.car = null; this.m.visible = false; }
}

// ---------- losse wolken ----------
const TURNS = 6, CW = 256, CH = 144;
class Puffs {
  constructor(list, shapes) {
    this.rt = new THREE.WebGLRenderTarget(TURNS * CW, shapes * CH, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.shapes = shapes; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.n = list.length;
    g.setAttribute('iA', new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap((e) => e.slice(0, 4))), 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap((e) => e.slice(4, 6))), 2));
    const m = this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...pick(...AIR, 'tGround'), t: { value: this.rt.texture } },
      vertexShader: /* glsl */ `attribute vec4 iA; attribute vec2 iB; varying vec2 vU; varying vec3 vW,vK; varying float vS,vF; uniform float uTime; void main(){ vec3 p = iA.xyz+vec3(-1.3,0.0,0.7)*mod(uTime+iB.y*300.0,300.0)*0.5; vec3 c = cameraPosition-p; float d = length(c.xz); vec2 r = vec2(c.z,-c.x)/max(d,0.1); vec3 w = p+vec3(r.x*position.x,position.y*${(CH / CW).toFixed(4)},r.y*position.x)*iA.w;
        float q = fract(atan(c.z,c.x)/6.2831853+1.0)*${TURNS}.0; vK = vec3(floor(q),mod(floor(q)+1.0,${TURNS}.0),smoothstep(0.25,0.75,fract(q))); vS = iB.x; vU = position.xy*0.5+0.5; vW = w; vF = smoothstep(iA.w*0.8,iA.w*1.9,d); gl_Position = projectionMatrix*viewMatrix*vec4(w,1.0); if (vF <= 0.0) gl_Position = vec4(2.0,2.0,2.0,1.0); }`,
      fragmentShader: /* glsl */ `varying vec2 vU; varying vec3 vW,vK; varying float vS,vF; uniform sampler2D t,tGround; uniform vec3 uSun,uSunC,uAmb; ${BAKE_UV} ${HAZE} vec4 look(float k){ return texture2D(t,vec2((k+clamp(vU.x,0.006,0.994))/${TURNS}.0,(vS+clamp(vU.y,0.01,0.99))/${shapes}.0)); }
        void main(){ vec4 a = look(vK.x), b = look(vK.y); a.rgb *= a.a; b.rgb *= b.a; vec4 c = mix(a,b,vK.z); c *= vF; if (max(abs(vW.x),abs(vW.z)) < ${(HALF - 1).toFixed(1)}) c *= smoothstep(0.0,9.0,vW.y-texture2D(tGround,bakeUv(vW.xz)).r); if (c.a < 0.004) discard; vec3 v = vW-cameraPosition, V = normalize(v); float s = max(dot(V,uSun),0.0);
          vec3 o = uSunC*vec3(1.42,1.27,1.08)*c.r*(0.82+0.75*pow(s,6.0))+uAmb*vec3(0.255,0.330,0.455)*c.g; gl_FragColor = vec4(mix(o,hazeColor(V)*c.a,hazeAmount(v,cameraPosition.y)),c.a); }` })); m.frustumCulled = false; m.renderOrder = 17;
  }
  // Foto's maken van de echte wolk, van alle kanten
  shoot(renderer, banks) {
    const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(10, CW / CH, 1, 5000), was = renderer.getRenderTarget(), rt = this.rt, paint = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(); rt.scissorTest = true; renderer.setClearColor(0x000000, 0);
    banks.forEach((b, j) => { const m = new THREE.Mesh(BOX, b.photo); m.matrixAutoUpdate = false; m.frustumCulled = false; m.matrix.copy(b.m.matrix); m.matrixWorld.copy(m.matrix); sc.add(m); const R = Math.max(b.h[0], b.h[2]) * 1.02, D = R / Math.tan(5 * Math.PI / 180) / (CW / CH);
      for (let k = 0; k < TURNS; k++) { const a = k / TURNS * Math.PI * 2; cam.position.set(b.at.x + Math.cos(a) * D, b.at.y + D * 0.05, b.at.z + Math.sin(a) * D); cam.lookAt(b.at); cam.updateMatrixWorld(); rt.viewport.set(k * CW, j * CH, CW, CH); rt.scissor.copy(rt.viewport); renderer.setRenderTarget(rt); renderer.render(sc, cam); } m.removeFromParent(); });
    renderer.setRenderTarget(was); renderer.setClearColor(paint, alpha); for (const b of banks) { b.photo.dispose(); b.photo = null; }
  }
  tune(q) { this.m.visible = q.cloud > 0; this.m.geometry.instanceCount = Math.round(this.n * [0, 0.5, 0.75, 1][q.cloud]); }
}

export class Volume {
  // puffs: lijst van losse wolken [x, y, z, halve breedte, soort, verschuiving], of leeg
  constructor(world, puffs) {
    const F = world.flight; this.noise = billows(); this.soft = new THREE.Group(); this.soft.matrixAutoUpdate = false; this.banks = F.banks.map((b, i) => new Bank(this.noise, b, 40 + i * 7, puffs.length > 0));
    this.d = new Uint16Array(BINS * LANES * 4); this.row = new THREE.DataTexture(this.d, BINS, LANES, THREE.RGBAFormat, THREE.HalfFloatType); this.row.magFilter = this.row.minFilter = THREE.LinearFilter; this.row.needsUpdate = true;
    this.wakes = Array.from({ length: LANES }, (_, i) => new Wake(this.noise, this.row, i, F.up)); this.soft.add(...this.banks.map((b) => b.m), ...this.wakes.map((w) => w.m)); this.mats = [...this.banks, ...this.wakes].map((o) => o.mat); this.puffs = puffs.length ? new Puffs(puffs, this.banks.length) : null; this.most = LANES;
  }
  tune(q) { this.on = q.cloud > 0; this.most = [0, 1, 3, LANES][q.cloud]; for (const b of this.banks) { b.m.visible = this.on; b.steps = [0, 14, 22, 34][q.cloud]; } this.thin = [0, 12, 18, 26][q.cloud]; this.wakes.forEach((w, i) => { if (i >= this.most) w.stop(); }); this.puffs?.tune(q); }
  // elk beeld: verdeel de voorraad over de wagens, de speler en wie dichtbij is eerst
  update(cars, me, cam, now, dt, ease = 1) { // ease = onder druk minder stappen
    // zit de camera of de eigen wagen erin, dan ligt de wolk over stof en vlammen heen. En hij is dan dunner, zodat je de eigen wagen blijft zien
    let deep = 0; for (const b of this.banks) { b.u.uSteps.value = Math.round(b.steps * ease * lerp(1, 0.55, smooth(90, 420, b.at.distanceTo(cam)))); const d = b.deep(cam.x, cam.y, cam.z); b.u.uDense.value = lerp(0.42, 1, smooth(0.8, 1.7, d)); b.m.renderOrder = d < 0.8 || b.deep(...me.p) < 0.8 ? 21 : 18; if (d < 1) deep = Math.max(deep, smooth(1, 0.7, d)); } if (!this.on) return; const far = (c) => (c === me ? -1 : (c.p[0] - cam.x) ** 2 + (c.p[2] - cam.z) ** 2); let busy = false;
    for (const c of cars) { if (!c.cloudy || !(c.cloud > 0.3) || this.wakes.some((w) => w.car === c) || far(c) > 260 * 260) continue; let free = null; for (let i = 0; i < this.most; i++) if (!this.wakes[i].live) { free = this.wakes[i]; break; } if (!free) { for (let i = 0; i < this.most; i++) { const w = this.wakes[i], d = w.car ? far(w.car) : 1e9; if (d > far(c) * 1.5 + 100 && (!free || d > (free.car ? far(free.car) : 1e9))) free = w; } } if (!free) continue; const f = c.cloudy; free.begin(c, f, (c.p[0] - f.x) * f.tx + (c.p[2] - f.z) * f.tz); }
    for (const w of this.wakes) { if (!w.live) continue; busy = true; w.step(now, dt, this.d); if (!w.m.visible) continue; const u = w.u, f = w.f, near = w.m.matrixWorld.elements, L = (x, y, z, o) => o.set((x - f.x) * f.tx + (z - f.z) * f.tz, y - f.y, (x - f.x) * f.tz - (z - f.z) * f.tx); L(cam.x, cam.y, cam.z, u.uCam.value); const c = me, e = u.uEye.value; L(c.p[0], c.p[1] + 0.4, c.p[2], e); const d = Math.hypot(c.p[0] - cam.x, c.p[1] - cam.y, c.p[2] - cam.z); u.uOpen.value = 0.8 * (1 - 0.8 * deep); e.w = smooth(26, 15, d) * smooth(0.2, 0.6, ((c.p[0] - cam.x) * c.v[0] + (c.p[2] - cam.z) * c.v[2]) / (d * Math.hypot(c.v[0], c.v[2]) + 0.01)); /* alleen als je erachter kijkt */ u.uSteps.value = Math.round(this.thin * ease * lerp(1, 0.5, smooth(40, 200, Math.hypot(near[12] - cam.x, near[14] - cam.z)))); }
    if (busy) this.row.needsUpdate = true;
  }
  grey(on) { GREY.value = +on; }
  reset() { for (const w of this.wakes) w.stop(); }
  dispose() { this.noise.dispose(); this.row.dispose(); this.soft.removeFromParent(); for (const b of this.banks) { b.shape.dispose(); b.photo?.dispose(); } for (const m of this.mats) m.dispose(); this.puffs?.rt.dispose(); }
}
