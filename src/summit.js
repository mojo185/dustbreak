// Boven de wolken: een wolkenzee rond de berg, flarden die door het ravijn en over de weg drijven, en verre toppen die erbovenuit steken. De lucht zelf staat in air.js.
import * as THREE from 'three';
import { clamp, fbm, lerp, rng, smooth } from './noise.js';
import { HALF } from './world.js';
import { BAKE_UV, HAZE, U, propMaterial, sunDir } from './shading.js';


export const pick = (...k) => Object.fromEntries(k.map((n) => [n, U[n]])), AIR = ['fogColor', 'fogNear', 'fogFar', 'uHaze', 'uSun', 'uSunC', 'uAmb', 'uTime'], TILE = 460;

// ---------- wolkentegel ----------
// Herhaalbare hoogtekaart van bolle wolken: bollen op bollen, steeds kleiner. r = hoogte, g = zon (met schaduw van de bulten ernaast), b en a = helling.
export function cloudTile(n, sun) {
  const h = new Float32Array(n * n), r = rng(909), cells = [[5, 0.50, 0.55], [11, 0.27, 0.6], [23, 0.12, 0.7], [47, 0.05, 0.8]].map(([c, a, j]) => ({ c, a, pts: Array.from({ length: c * c }, () => [0.5 + (r() - 0.5) * j, 0.5 + (r() - 0.5) * j, 0.6 + 0.4 * r()]) }));
  const wave = Array.from({ length: 9 }, () => [Math.round(r() * 6 - 3), Math.round(r() * 6 - 3), r() * 6.28]), W = (x, y, o) => { let s = 0; for (let i = o; i < 9; i += 3) s += Math.sin(6.28318 * (wave[i][0] * x + wave[i][1] * y) + wave[i][2]); return s / 3; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u0 = i / n, v0 = j / n, u = u0 + 0.018 * W(u0, v0, 0), v = v0 + 0.018 * W(u0, v0, 1), low = 0.5 + 0.5 * W(u0, v0, 2); let s = 0;
    for (const { c, a, pts } of cells) { const x = u * c, y = v * c, xi = Math.floor(x), yi = Math.floor(y); let b = 0; for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const P = pts[((yi + q + 2 * c) % c) * c + ((xi + p + 2 * c) % c)], dx = xi + p + P[0] - x, dy = yi + q + P[1] - y, d = 1 - (dx * dx + dy * dy) / (0.85 * P[2]); if (d > b) b = d; } s += a * Math.sqrt(b) * (c < 9 ? 1 : 0.35 + 0.65 * smooth(0.1, 0.55, s)); }
    h[j * n + i] = clamp(s * (0.72 + 0.28 * low));
  }
  const d = new Uint16Array(n * n * 4), half = THREE.DataUtils.toHalfFloat, at = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, g = (a, b) => h[((b % n + n) % n) * n + ((a % n + n) % n)]; return lerp(lerp(g(xi, yi), g(xi + 1, yi), fx), lerp(g(xi, yi + 1), g(xi + 1, yi + 1), fx), fy); };
  const fl = Math.hypot(sun[0], sun[2]), sx = sun[0] / fl, sz = sun[2] / fl, rise = Math.max(0.28, sun[1] / fl) * TILE / n / 60, k = n / 256; // 60 m hoogteverschil
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = j * n + i; let hid = 0; for (let t = 1.5; t < 26; t *= 1.3) hid = Math.max(hid, (at(i + sx * t * k, j + sz * t * k) - h[o] - rise * t * k) / (0.03 + t * 0.006)); d[o * 4] = half(h[o]); d[o * 4 + 1] = half(1 - smooth(0, 1, hid)); d[o * 4 + 2] = half((at(i + 1, j) - at(i - 1, j)) * n / 2); d[o * 4 + 3] = half((at(i, j + 1) - at(i, j - 1)) * n / 2); }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; t.userData.h = h; return t;
}
// Hoogte van de wolken op een plek. Bij de berg een rustig dek, verder weg zakt het en torent het hoger op, dan voelt de diepte groter.
// Op Hemelvlucht hangt het boven de aanloop hoger en valt het na de schans steil weg: uDome = schans en rijrichting, uDomeH = hoeveel hoger, net als lid in flight.js.
export const DECK = /* glsl */ `uniform sampler2D tCloud; uniform vec4 uDeck,uDome; uniform float uTime,uDomeH;
float domeY(vec2 p){ vec2 q = p-uDome.xy; float a = dot(q,uDome.zw); return uDomeH*(1.0-smoothstep(8.0,46.0,a))*smoothstep(-420.0,-260.0,a)*(1.0-smoothstep(110.0,230.0,abs(q.x*uDome.w-q.y*uDome.z))); }
vec2 deckUv(vec2 p){ return (p+uTime*vec2(-2.1,1.1))/${TILE.toFixed(1)}; }
float farK(vec2 p){ return smoothstep(0.0,1100.0,max(max(abs(p.x),abs(p.y))-${(HALF - 60).toFixed(1)},0.0)); }
float deckY(vec2 p, float l1, float l2){ float f = farK(p); vec2 u = deckUv(p); return uDeck.x + domeY(p) + uDeck.y*(textureLod(tCloud,u,l1).r-0.60)*mix(56.0,92.0,f) + f*(uDeck.y*textureLod(tCloud,u*0.21+0.37,l2).r*250.0-170.0+uDeck.w); }
vec3 cloudLit(vec3 V, vec3 N, float sun, float ao, vec3 uSun, vec3 uSunC, vec3 uAmb){ float s = max(dot(V,uSun),0.0), w = clamp(dot(N,uSun)*0.80+0.20,0.0,1.0); return uAmb*vec3(0.200,0.285,0.430)*(0.35+0.95*ao)+uSunC*vec3(1.02,0.91,0.77)*sun*w*(0.95+0.6*pow(s,5.0)); }`;

export class Deck {
  constructor(world, scene, q, tile, y = world.abyss + 14, rough = 1, far = 0, dome = {}) { // y = gemiddelde hoogte, rough = hoe bol de wolken zijn, far = hoeveel minder diep het dek in de verte wegzakt
    this.rough = rough;
    this.u = { ...pick(...AIR, 'tGround'), tCloud: { value: tile }, uDeck: { value: new THREE.Vector4(y, rough, tile.image.width, far) }, ...dome };
    const rings = q.high ? 120 : 76, seg = q.high ? 220 : 132, P = [], I = []; for (let j = 0; j <= rings; j++) { const R = 5 * Math.pow(760, j / rings); for (let i = 0; i < seg; i++) { const a = (i + (j & 1) * 0.5) / seg * Math.PI * 2; P.push(Math.cos(a) * R, R * 6.28 / seg, Math.sin(a) * R); } }
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + (i + 1) % seg, c = a + seg, d = b + seg; if (j & 1) I.push(a, d, c, a, b, d); else I.push(a, b, c, b, d, c); } // van dichtbij naar ver, zodat de voorste bulten de achterste afdekken
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
    const m = this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, forceSinglePass: true, uniforms: this.u, vertexShader: /* glsl */ `varying vec3 w; ${DECK}
      void main(){ vec2 p = cameraPosition.xz+position.xz; float l = log2(max(position.y*uDeck.z/${TILE.toFixed(1)},1.0)); w = vec3(p.x,deckY(p,l,max(l-2.25,0.0)),p.y); gl_Position = projectionMatrix*viewMatrix*vec4(w,1.0); }`,
    fragmentShader: /* glsl */ `varying vec3 w; uniform sampler2D tGround; uniform vec3 uSun,uSunC,uAmb; ${DECK} ${BAKE_UV} ${HAZE}
      void main(){ float a = 1.0, f = farK(w.xz), dep = 40.0; if (max(abs(w.x),abs(w.z)) < ${(HALF - 1).toFixed(1)}) dep = w.y-texture2D(tGround,bakeUv(w.xz)).r; if (dep < 0.0) discard;
        vec3 v = w-cameraPosition; float ds = length(v); vec3 V = v/ds; vec2 u = deckUv(w.xz); vec4 c1 = texture2D(tCloud,u), c2 = texture2D(tCloud,u*0.21+0.37), c3 = texture2D(tCloud,u*4.3+uTime*0.004); float near = 1.0-smoothstep(260.0,900.0,ds);
        vec2 g = c1.ba*mix(56.0,92.0,f)/${TILE.toFixed(1)}+c2.ba*f*250.0*0.21/${TILE.toFixed(1)}+c3.ba*near*2.4*4.3/${TILE.toFixed(1)}; if (uDomeH > 0.0) { float h0 = domeY(w.xz); g += vec2(domeY(w.xz+vec2(2.0,0.0))-h0,domeY(w.xz+vec2(0.0,2.0))-h0)*0.5; } vec3 N = normalize(vec3(-g.x,1.0/(uDeck.y*(uDeck.w > 0.0 ? 1.9 : 1.0)),-g.y));
        a = smoothstep(0.0,11.0,dep+(c3.r-0.5)*9.0)*smoothstep(4.0,22.0,ds); a *= mix(1.0,smoothstep(-0.02,0.16,dot(N,-V)+(c3.r-0.4)*0.10),uDeck.y*(1.0-smoothstep(90.0,220.0,ds))); if (a < 0.01) discard; // rafelige randen
        float sun = mix(1.0,c1.g*mix(1.0,c2.g,f),0.80), ao = clamp(c1.r*1.1+(c3.r-0.5)*0.25*near,0.0,1.0)*mix(1.0,0.35+0.9*c2.r,f); vec3 c = cloudLit(V,N,sun,ao,uSun,uSunC,uAmb), soft = cloudLit(V,vec3(0.0,1.0,0.0),0.72,0.75,uSun,uSunC,uAmb); c = mix(c,soft,(uDeck.w > 0.0 ? 0.45 : 1.0)*(0.22+0.55*(1.0-smoothstep(0.25,0.75,mix(c1.r,c1.r*0.6+c2.r*0.5,f))))); // tussen de bollen hangt losse nevel
        if (uDeck.w > 0.0) c *= vec3(0.56,0.60,0.67); gl_FragColor = vec4(mix(c,hazeColor(V),1.0-exp(-max(ds-60.0,0.0)*uHaze[0].w*mix(vec3(2.4e-4),vec3(2.0e-4,2.4e-4,3.1e-4),uHaze[3].w))),a); }` }));
    m.frustumCulled = false; m.renderOrder = 6; scene.add(m);
  }
  tune(q) { this.m.visible = q.cloud > 0; this.u.uDeck.value.y = this.rough * (q.cloud > 1 ? 1 : 0.35); }
  update() {}
}

// ---------- flarden ----------
// Grote zachte plukken langs de afgrond, uit het ravijn omhoog, en een paar dunne over de weg
export class Wisps {
  constructor(world, scene, tile) {
    const r = rng(4120), l = [], add = (x, y, z, size, al, dx, dz, up, life) => l.push([x, y, z, size, al, r(), life, dx, dz, up]), R = world.main ?? world.routes[0], G = world.gap;
    if (G) for (let i = 0; i < 34; i++) { const [x, z] = [(r() - 0.5) * 34, (r() - 0.5) * 190], a = Math.atan2(G.tz, G.tx), px = G.x + Math.cos(a) * x - Math.sin(a) * z, pz = G.z + Math.sin(a) * x + Math.cos(a) * z; add(px, world.abyss + r() * 16, pz, 18 + r() * 16, 0.62, -Math.sin(a) * (r() - 0.5) * 26, Math.cos(a) * (r() - 0.5) * 26, 12 + r() * 20, 13 + r() * 9); }
    for (let t = 0; t < 900 && l.length < 170; t++) { const i = (r() * R.n) | 0, s = (r() < 0.5 ? -1 : 1) * (R.w[i] + 24 + r() * r() * 110), x = R.x[i] - R.tz[i] * s, z = R.z[i] + R.tx[i] * s, h = world.height(x, z), y = Math.max(h + 4, lerp(world.abyss + 6, R.y[i] - 3, r())); if (h > R.y[i] - 12 || y > R.y[i] + 6) continue; add(x, y, z, 24 + r() * 30, 0.60, 14 * (r() - 0.7), 10 * (r() - 0.3), 3 + r() * 9, 16 + r() * 12); }
    for (let t = 0, n = 0; t < 700 && n < 54; t++) { const i = (r() * R.n) | 0, s = (r() < 0.5 ? -1 : 1) * (R.w[i] + 70 + r() * 170), x = R.x[i] - R.tz[i] * s, z = R.z[i] + R.tx[i] * s; if (world.height(x, z) > world.abyss + 2) continue; n++; for (let c = 0; c < 2; c++) add(x + (r() - 0.5) * 60, world.abyss + 22 + r() * r() * (R.y[i] - world.abyss - 8), z + (r() - 0.5) * 60, 34 + r() * 34, 0.72, -34 * r(), 18 * r(), 5 + r() * 8, 34 + r() * 26); } // hoge pluimen naast de berg, die langs je heen schuiven
    for (let k = 0; k < 22; k++) { const i = (r() * R.n) | 0; if (R.y[i] < 32) continue; const s = R.w[i] + 14; add(R.x[i] - R.tz[i] * s, R.y[i] + 3 + r() * 4, R.z[i] + R.tx[i] * s, 16 + r() * 9, 0.26, R.tz[i] * s * 2.4, -R.tx[i] * s * 2.4, 2, 15 + r() * 8); } // steekt over
    for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
    this.n = l.length; const g = new THREE.InstancedBufferGeometry(), at = (n, a, b) => g.setAttribute(n, new THREE.InstancedBufferAttribute(Float32Array.from(l.flatMap((e) => e.slice(a, b))), b - a)); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); at('iA', 0, 4); at('iB', 4, 7); at('iC', 7, 10);
    const m = this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...pick(...AIR, 'tGround'), tCloud: { value: tile }, uDeck: { value: new THREE.Vector4() } }, vertexShader: /* glsl */ `attribute vec4 iA; attribute vec3 iB,iC; uniform float uTime; varying vec2 vU,vT; varying vec3 vW; varying float vA;
      void main(){ float t = fract(uTime/iB.z+iB.y), size = iA.w*(0.75+0.5*t); vec3 p = iA.xyz+vec3(iC.x*t,iC.z*t,iC.y*t); vec3 q = (viewMatrix*vec4(p,1.0)).xyz; float d = -q.z; vA = iB.x*smoothstep(0.0,0.25,t)*(1.0-smoothstep(0.6,1.0,t))*smoothstep(size*0.55,size*1.7,d)*(1.0-smoothstep(620.0,820.0,d));
        q.xy += position.xy*size*vec2(1.25,0.72); vU = position.xy; vT = position.xy*vec2(0.11,0.075)+iB.y*vec2(5.0,3.0); vW = p+transpose(mat3(viewMatrix))*vec3(position.xy*size*vec2(1.25,0.72),0.0);
        gl_Position = projectionMatrix*vec4(q,1.0); if (vA <= 0.004) gl_Position = vec4(2.0,2.0,2.0,1.0); }`,
    fragmentShader: /* glsl */ `varying vec2 vU,vT; varying vec3 vW; varying float vA; uniform sampler2D tGround; uniform vec3 uSun,uSunC,uAmb; ${DECK} ${BAKE_UV} ${HAZE}
      void main(){ float d = length(vU); if (d > 1.0) discard; float n = texture2D(tCloud,vT+uTime*0.0022).r*0.65+texture2D(tCloud,vT*2.7-uTime*0.003).r*0.35, a = smoothstep(0.95,0.10,d+(0.52-n)*1.25)*(1.0-smoothstep(0.62,1.0,d))*vA; a *= smoothstep(0.0,7.0,vW.y-texture2D(tGround,bakeUv(vW.xz)).r); if (a < 0.004) discard; // zacht tegen de grond
        vec3 v = vW-cameraPosition, V = normalize(v), N = normalize(vec3(vU.x*0.3,0.7+vU.y*0.4,0.2)); gl_FragColor = vec4(mix(cloudLit(V,N,0.92,0.4+n*0.7,uSun,uSunC,uAmb),hazeColor(V),0.12+0.5*hazeAmount(v,cameraPosition.y)),a); }` }));
    m.frustumCulled = false; m.renderOrder = 17; scene.add(m);
  }
  tune(q) { this.m.visible = q.cloud > 1; this.m.geometry.instanceCount = Math.round(this.n * (q.cloud > 2 ? 1 : 0.5)); }
  update() {}
}

// ---------- verre toppen ----------
// Scherpe graten met sneeuw, als een rooster rond elke top. Schaduw van de berg op zichzelf staat in aLit.
function peakGeo(high) {
  const r = rng(77), P = [], N = [], L = [], I = [], seg = high ? 110 : 72, rows = high ? 46 : 30, sun = sunDir;
  const K = 21; for (let k = 0; k < K; k++) {
    const a = (k + (r() - 0.5) * 0.7) / K * Math.PI * 2, far = r(), R = 900 + far * 2000, cx = Math.cos(a) * R, cz = Math.sin(a) * R, rad = (240 + 330 * r()) * (0.75 + far * 0.8), tall = rad * (0.70 + 0.45 * r()), arms = 3 + Math.floor(r() * 3), turn = r() * 6, o = P.length / 3, H = [];
    const hgt = (b, t) => { const x = Math.cos(b) * t, z = Math.sin(b) * t, w = fbm(x * 1.7 + k * 9, z * 1.7, 3) - 0.5, rib = 1 - Math.abs(Math.sin((b + turn + w * 1.6) * arms / 2)); let f = 0, am = 0.5, X = x * 3.1 + k * 5 + w, Z = z * 3.1 + 40 + w; for (let i = 0; i < (high ? 5 : 4); i++) { f += am * (1 - Math.abs(2 * fbm(X, Z, 1) - 1)); X = X * 2.03 + 7; Z = Z * 2.03 + 3; am *= 0.5; } return tall * (Math.pow(1 - t, 1.12) * (0.70 + 0.42 * rib * smooth(0, 0.35, t)) + (f - 0.55) * 0.42 * smooth(0, 0.25, t) * (1 - 0.5 * t)); };
    for (let j = 0; j <= rows; j++) for (let i = 0; i < seg; i++) { const b = i / seg * 6.28318, t = Math.pow(j / rows, 1.15); H.push(hgt(b, t)); P.push(cx + Math.cos(b) * t * rad, -150 + H[H.length - 1], cz + Math.sin(b) * t * rad); }
    const look = (x, z) => { const t = Math.hypot(x, z) / rad; if (t >= 1) return -1e9; const j = Math.min(rows - 1, Math.pow(t, 1 / 1.15) * rows), jj = Math.floor(j), i = ((Math.atan2(z, x) / 6.28318 + 1) % 1) * seg, ii = Math.floor(i) % seg; return lerp(lerp(H[jj * seg + ii], H[jj * seg + (ii + 1) % seg], i - Math.floor(i)), lerp(H[(jj + 1) * seg + ii], H[(jj + 1) * seg + (ii + 1) % seg], i - Math.floor(i)), j - jj); };
    for (let j = 0; j <= rows; j++) for (let i = 0; i < seg; i++) { const n = o + j * seg + i, x = P[n * 3] - cx, z = P[n * 3 + 2] - cz, y = H[j * seg + i], e = rad * 0.012, nx = look(x - e, z) - look(x + e, z), nz = look(x, z - e) - look(x, z + e), ok = Number.isFinite(nx + nz) && Math.abs(nx + nz) < 1e6, l = Math.hypot(nx, 2 * e, nz); N.push(ok ? nx / l : 0, ok ? 2 * e / l : 1, ok ? nz / l : 0); let hid = 0; for (let t = 0.03; t < 0.7; t *= 1.45) hid = Math.max(hid, (look(x + sun.x * t * rad, z + sun.z * t * rad) - y - sun.y * t * rad) / (rad * (0.01 + t * 0.06))); L.push(1 - smooth(0, 1, hid)); }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const p = o + j * seg + i, q = o + j * seg + (i + 1) % seg; I.push(p, q, p + seg, q, q + seg, p + seg); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aLit', new THREE.Float32BufferAttribute(L, 1)); g.setIndex(I); return g;
}
export function peaks(world, scene, q, tile, y = world.abyss + 14, rough = 1, far = 0, deck = y) { // deck = hoogte van de wolken aan de voet, ver onder nul = geen
  const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, defines: deck < -999 ? { BARE: 1 } : {}, uniforms: { ...pick(...AIR, 'tRock'), tCloud: { value: tile }, uDeck: { value: new THREE.Vector4(deck, rough, 0, far) } }, vertexShader: 'attribute float aLit; varying vec3 w,n; varying float vL; void main(){ w=position; n=normal; vL=aLit; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.0); }',
    fragmentShader: /* glsl */ `varying vec3 w,n; varying float vL; uniform sampler2D tRock; uniform vec3 uSun,uSunC,uAmb; ${DECK} ${HAZE}
      void main(){ vec3 v = w-cameraPosition; float ds = length(v); vec3 V = v/ds, N = normalize(n), an = abs(N); vec4 r1 = texture2D(tRock,(an.x > an.z ? w.zy : w.xy)*0.0045), r2 = texture2D(tRock,w.xz*0.011); N = normalize(N+vec3(r1.r-0.5,0.0,r1.g-0.5)*0.9);
        float snow = smoothstep(0.40,0.66,N.y+(r2.b-0.5)*0.35+clamp((w.y-60.0)*0.0011,-0.10,0.20)); vec3 c = mix(mix(vec3(0.085,0.082,0.085),vec3(0.215,0.195,0.180),r1.b), vec3(0.78,0.82,0.88), snow);
        c *= uAmb*vec3(0.24,0.33,0.49)*(0.65+0.35*N.y)+uSunC*vec3(1.55,1.36,1.12)*vL*max(dot(N,uSun),0.0); vec3 hz = 1.0-exp(-max(ds-30.0,0.0)*uHaze[0].w*mix(vec3(2.6e-4),vec3(1.7e-4,2.4e-4,4.0e-4),uHaze[3].w)); c = mix(c,hazeColor(V),hz);
        #ifndef BARE
        vec3 cl = mix(cloudLit(V,vec3(0.0,1.0,0.0),0.75,0.4,uSun,uSunC,uAmb),hazeColor(V),hz); c = mix(cl,c,smoothstep(0.0,46.0,w.y-deckY(w.xz,2.0,0.0)+(r2.b-0.5)*40.0));
        #endif
        gl_FragColor = vec4(c,1.0); }` });
  // in zeven groepjes van drie toppen, zodat alleen wordt getekend wat voor de camera ligt
  const all = peakGeo(q.high).translate(0, y + 6, 0), ix = all.index.array, n = ix.length / 7, group = new THREE.Group(), P = all.attributes.position.array, box = new THREE.Box3(), v = new THREE.Vector3();
  for (let k = 0; k < 7; k++) { const g = new THREE.BufferGeometry(); for (const a of ['position', 'normal', 'aLit']) g.setAttribute(a, all.attributes[a]); const part = ix.slice(k * n, (k + 1) * n); g.setIndex(new THREE.BufferAttribute(part, 1)); box.makeEmpty(); for (const i of part) box.expandByPoint(v.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])); g.boundingBox = box.clone(); g.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); group.add(new THREE.Mesh(g, mat)); }
  scene.add(group); return group;
}

// ---------- gebedsvlaggen ----------
// Slingers langs de aanloop van het ravijn, met een poort op de rand, zodat je van ver ziet waar je springt; en een paar poorten op het hoogste stuk.
export function flags(world, scene, culler, G = world.gap, more = world.track.flags || []) {
  const R = world.main, P = [], C = [], W = [], I = [], col = [[0.05, 0.13, 0.42], [0.72, 0.72, 0.68], [0.50, 0.045, 0.03], [0.05, 0.27, 0.09], [0.75, 0.46, 0.04]], poles = [], quad = (a, b, c, d, k, w) => { const o = P.length / 3; P.push(...a, ...b, ...c, ...d); for (let i = 0; i < 4; i++) { C.push(...k); W.push(i > 1 ? w : 0); } I.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  const pole = (i, s, h) => { const x = R.x[i] - R.tz[i] * s, z = R.z[i] + R.tx[i] * s, y = world.height(x, z); poles.push([x, y, z, h]); return [x, y + h, z]; };
  const line = (a, b, sag) => { const l = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.round(l / 0.75), at = (t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - sag * 4 * t * (1 - t), lerp(a[2], b[2], t)]; for (let i = 0; i < n; i++) { const p = at((i + 0.08) / n), q = at((i + 0.92) / n); quad(p, q, [q[0], q[1] - 0.62, q[2]], [p[0], p[1] - 0.62, p[2]], col[i % 5], 0.22); const e = at(i / n), f = at((i + 1) / n); quad(e, f, [f[0], f[1] - 0.035, f[2]], [e[0], e[1] - 0.035, e[2]], [0.09, 0.08, 0.07], 0); } };
  const gate = (i, h, out) => { const j = (i + R.n) % R.n; line(pole(j, -(R.w[j] + out), h), pole(j, R.w[j] + out, h), 1.3); };
  if (G) { const step = 8; for (const s of [-1, 1]) { let was = null; for (let k = 5; k >= 0; k--) { const j = (G.i - 3 - k * step + R.n) % R.n, t = pole(j, s * (R.w[j] + 1.5), k ? 4.2 : 11.5); if (was) line(was, t, 0.9); was = t; } } gate(G.i - 3, 11.5, 1.5); }
  for (const [x, z] of more) { let b = 0, d = 1e9; for (let i = 0; i < R.n; i++) { const e = Math.hypot(R.x[i] - x, R.z[i] - z); if (e < d) { d = e; b = i; } } gate(b, 9.5, 1.5); }
  for (const [x, y, z, h] of poles) for (const [dx, dz] of [[0.09, 0], [0, 0.09]]) quad([x - dx, y + h, z - dz], [x + dx, y + h, z + dz], [x + dx, y - 1, z + dz], [x - dx, y - 1, z - dz], [0.17, 0.12, 0.08], 0);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(W, 1)); g.setIndex(I); g.computeVertexNormals();
  const m = new THREE.Mesh(g, propMaterial({ vertexColors: true, side: THREE.DoubleSide, forceSinglePass: true, roughness: 1 }, { key: 'vlag', vpars: 'attribute float aW;', vert: 'float fl = sin(uTime*7.0+position.x*1.7+position.z*1.3); transformed += aW*vec3(fl*1.2-0.8,abs(fl)*0.5+0.3,fl*0.9+0.6);' })); m.castShadow = false; m.receiveShadow = false; scene.add(m); culler.prop(m, 700);
}

export function buildSummit(world, scene, q, culler) {
  flags(world, scene, culler);
  const tile = cloudTile(q.high ? 512 : 256, sunDir.toArray()); peaks(world, scene, q, tile); const l = [new Deck(world, scene, q, tile), new Wisps(world, scene, tile)]; l.forEach((f) => f.tune(q));
  l.push({ tune() {}, update() {}, dispose: () => tile.dispose() }); return l;
}
