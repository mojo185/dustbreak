// De kust in beeld: de zee met brekende golven, de pier, het gestrande schip, de vuurtoren, paalhoofden en meeuwen.
// Hoe hoog het water staat en waar de golven lopen, bepaalt coast.js. Waar pier en schip staan, bepaalt world.js.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { rng, lerp, clamp, vnoise } from './noise.js';
import { U, propMaterial, BAKE_UV, HAZE, MIRROR, FIRELIGHT, noLamps } from './shading.js';
import { SURF, GAP, UP, shore, beach } from './coast.js';
import { HALF } from './world.js';
import { Field } from './culling.js';
import { Hurricane } from './hurricane.js';
import { Palms } from './palms.js';

const TAU = Math.PI * 2;
const tint = (g, c) => { if (g.index) g = g.toNonIndexed(); const k = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const box = (w, h, l, x, y, z, c) => tint(new THREE.BoxGeometry(w, h, l).translate(x, y, z), c);

// ---------- water ----------
function seaMaterial() {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: U, vertexShader: /* glsl */ `varying vec3 w; varying float vS; ${SURF}
    void main(){ vec3 p=position; vS=p.z-shoreZ(p.x); p.y=seaLevel(p.x,-vS); if(uSea.z>0.01) p.y+=uSea.z*smoothstep(45.0,120.0,vS)*(2.4*sin(p.z*0.085+uSea.x*1.1+0.6*sin(p.x*0.021))+1.2*sin(p.x*0.060+p.z*0.045+uSea.x*1.5)); /* orkaan: hoge deining, maar pas buiten de branding, zodat de golven op de baan voor iedereen gelijk blijven */ w=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }`,
  fragmentShader: /* glsl */ `varying vec3 w; varying float vS; uniform sampler2D tBake,tGround,tSand,tRock,tSky; uniform vec3 uSun,uSunC,uAmb; uniform float uTime; ${BAKE_UV} ${HAZE} ${MIRROR} ${SURF}
${noLamps()}${FIRELIGHT}
    void main(){ vec2 b=bakeUv(w.xz); float s=vS, bed = max(abs(w.x),abs(w.z)) < ${(HALF - 2).toFixed(1)} ? texture2D(tGround,b).r : beachY(-s), dep=w.y-bed; if(dep<0.003) discard;
      vec4 bk=texture2D(tBake,b); vec3 v=w-cameraPosition; float ds=length(v); vec3 V=v/ds;
      vec4 n1=texture2D(tRock,w.xz*0.075+uTime*vec2(0.012,-0.022)), n2=texture2D(tSand,w.xz*0.19-uTime*vec2(0.015,0.020)), n3=texture2D(tRock,w.xz*0.013+uTime*vec2(0.004,-0.006));
      float f=waveAt(w.x), p=fract(f), g=f+max(s,0.0)/${GAP.toFixed(1)}, m=floor(g+0.5), u=g-m, tall=waveTall(max(s,0.0),m), calm=smoothstep(0.0,0.7,dep), dy=0.0;
      if (s > 0.0 && s < 170.0) dy=(seaLevel(w.x,-s-0.4)-seaLevel(w.x,-s+0.4))*1.25;
      vec2 rp=((n1.rg-0.5)*0.42+(n2.rg-0.5)*0.26)*(0.30+0.70*calm)*(1.0+0.8*uSea.z)+(n3.rg-0.5)*0.30*calm; vec3 N=normalize(vec3(rp.x,1.0,rp.y-dy)), R=reflect(V,N); R.y=max(abs(R.y),0.03);
      float fr=0.03+0.90*pow(1.0-max(dot(-V,N),0.0),5.0); vec3 sk=textureLod(tSky,vec2(atan(R.z,R.x)/6.2831853+0.5,asin(R.y)/3.14159265+0.5),2.5).rgb*(0.45+0.45*bk.g); sk=mix(sk,hazeColor(R)*vec3(0.62,0.62,0.58),uSea.z);
      #define CREST (tall*exp(-u*u*(u < 0.0 ? 420.0 : 60.0)))
      vec3 lit=0.42*uAmb+1.15*bk.r*uSunC, body=mix(vec3(0.17,0.25,0.21),vec3(0.026,0.150,0.170),smoothstep(0.05,1.1,dep)); body=mix(body,vec3(0.008,0.062,0.098),smoothstep(0.9,7.0,dep)); body=mix(body,vec3(0.060,0.078,0.070),uSea.z*0.75); body*=0.80+0.40*n3.b; // in de orkaan grauw en ondoorzichtig
      float back=pow(max(dot(V,uSun),0.0),3.0); body+=vec3(0.02,0.34,0.27)*CREST*(0.22+1.1*back); body*=lit; // licht door de dunne top van een golf
      // schuim: op de brekende kam, in slierten erachter, en als rand waar het water het strand op loopt
      float n=n1.b*0.55+n2.b*0.45, foam=0.0;
      if (s < 190.0) { float brk=1.0-smoothstep(34.0,64.0,s+(n3.b-0.5)*40.0), top=exp(-u*u*(u < 0.0 ? 700.0 : 190.0)); foam=top*brk*smoothstep(1.0,9.0,s)*(0.65+0.8*n);
        if (uSea.y > 0.5) { vec4 l1=texture2D(tRock,vec2(w.x*0.27+n1.r*0.16,w.z*0.36+s*0.02)); float lace=smoothstep(0.55,0.15,abs(l1.b-0.5+(n2.b-0.5)*0.35)*8.0-0.35*(1.0-p)); foam=max(foam,lace*brk*(u > 0.0 ? exp(-u*4.2) : 0.10)*0.85*smoothstep(-6.0,6.0,s)); foam=max(foam,lace*(1.0-smoothstep(2.0,20.0,s))*(1.0-0.75*p)*0.75); foam=max(foam,smoothstep(0.62,0.80,n3.b*0.6+n*0.5)*0.22*smoothstep(110.0,185.0,s)); }
        float lip=0.050+0.05*n; foam=max(foam,(1.0-smoothstep(lip*0.5,lip,dep))*(p < ${UP.toFixed(2)} ? 1.0 : 0.65*(1.0-p))*step(s,14.0)*smoothstep(0.25,0.55,n+0.12)); }
      if(uSea.z>0.01){ vec4 l2=texture2D(tRock,vec2(w.x*0.045+w.z*0.012,w.z*0.013-w.x*0.004)+uTime*vec2(-0.010,-0.014)); foam=max(foam,uSea.z*smoothstep(8.0,45.0,s)*(smoothstep(0.56,0.74,l2.b*0.62+n*0.42)*0.75+smoothstep(0.50,0.66,l2.b*0.5+n1.b*0.5)*0.28)); } // schuimkoppen en slierten, uitgerekt met de wind
      foam=clamp(foam,0.0,1.0); if(uMirror.x > 0.5 && uSea.y > 0.5 && ds < 70.0 && s < 20.0 && foam < 0.6){ vec4 mi=mirror(w,R); sk=mix(sk,mi.rgb,mi.a); }
      float far=smoothstep(30.0,400.0,ds), gl=max(dot(R,uSun),0.0); vec3 c=mix(body,sk,fr)+vec3(1.0,0.80,0.55)*uSunC*(pow(gl,mix(300.0,60.0,far))*mix(8.0,1.5,far)+pow(gl,14.0)*0.10)*bk.r*(1.0-0.95*uSea.z)+fireLight(w,N)*(body+0.05);
      c=mix(c,vec3(0.90,0.92,0.92)*(0.42*uAmb+0.95*bk.r*uSunC*(0.75+0.45*n))+fireLight(w,vec3(0.0,1.0,0.0))*0.6,foam*0.92); c*=mix(vec3(1.0),vec3(1.0,0.92,0.80),uSea.z);
      float a=clamp(smoothstep(0.0,1.3,dep)*0.92+0.10+fr*0.6+foam*0.9,0.0,1.0)*smoothstep(0.003,0.03,dep); c=mix(c,hazeColor(V),hazeAmount(v,cameraPosition.y)); gl_FragColor=vec4(c,a); }` });
}
// Een net dat de kustlijn volgt: fijn waar de golven breken, grof naar de horizon. Verre rijen eerst, zodat de voorste golf over de achterste valt.
function buildSea(scene, q, culler) {
  const rows = [], mat = seaMaterial(), fine = q.high ? 0.95 : 1.35; for (let s = -42; s < 0; s += 4) rows.push(s); for (let s = 0; s < 74; s += fine) rows.push(s); for (let s = 74; s < 130; s += fine * 2) rows.push(s); for (let s = 130; s < 6000; s *= 1.32) rows.push(s); rows.push(6000); rows.reverse();
  const strip = (xs) => { const P = [], I = [], n = xs.length; for (const s of rows) for (const x of xs) P.push(x, 0, shore(x) + s); for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n - 1; i++) { const o = j * n + i, k = o + n; I.push(o, o + 1, k, o + 1, k + 1, k); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); const m = new THREE.Mesh(g, mat); m.renderOrder = 3; scene.add(m); return m; };
  for (let k = 0; k < 16; k++) strip(Array.from({ length: 9 }, (_, i) => -HALF + (k + i / 8) * 64)); const side = []; for (let x = HALF, d = 24; x < 7000; x += d, d *= 1.35) side.push(x); strip(side); strip(side.map((x) => -x).reverse());
}
// Land buiten de hoogtekaart: loopt aan beide kanten door langs de kust en achter de baan tot de horizon
export function farLand() {
  const gs = [], add = (xs, ds) => { const P = [], I = [], n = xs.length; for (const d of ds) for (const x of xs) P.push(x, Math.min(3.2, beach(d)) + (d < 60 ? 0 : 0.8 * Math.min(1, (d - 60) / 60)), shore(x) - d); for (let j = 0; j < ds.length - 1; j++) for (let i = 0; i < n - 1; i++) { const o = j * n + i, k = o + n; I.push(o, o + 1, k, o + 1, k + 1, k); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); gs.push(g); }, side = []; for (let x = HALF - 12, d = 30; x < 6000; x += d, d *= 1.3) side.push(x);
  const ds = [-90, -40, 0, 40, 70, 120, 300, 700, 1500, 3200, 6000]; add(side, ds); add(side.map((x) => -x).reverse(), ds);
  const P = [], I = [], X = [-HALF + 12, 0, HALF - 12], Z = [-HALF + 12, -800, -1400, -2600, -6000]; for (const z of Z) for (const x of X) P.push(x, 3.2, z); for (let j = 0; j < 4; j++) for (let i = 0; i < 2; i++) { const o = j * 3 + i; I.push(o, o + 1, o + 3, o + 1, o + 4, o + 3); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); gs.push(g); return mergeGeometries(gs);
}

// ---------- pier ----------
const woodMaterial = () => propMaterial({ vertexColors: true }, { key: 'pier', color: /* glsl */ `
    vec4 wn2 = texture2D(tRock, vec2((vWP.x+vWP.z)*0.22, vWP.y*0.05)), wn3 = texture2D(tSand, vec2(vWP.x*0.5+vWP.z*0.2, vWP.y*0.4)); float lamp = step(0.98,vColor.r)*step(vColor.b,0.5);
    diffuseColor.rgb *= mix(0.55+0.9*wn2.b, 1.0, lamp); float wetW = 1.0-smoothstep(0.7,1.7,vWP.y+(wn3.b-0.5)*0.8); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.030,0.042,0.026)*(0.5+wn3.b), wetW*0.85*(1.0-lamp)); // aangroei tot waar het water komt
    extra = lamp*vec3(1.9,1.05,0.40)*(0.12+1.6*uNight);` });
function buildPier(world, scene, r, culler, mat) {
  const P = world.pier, st = [], first = P.posts[0] - 12, last = P.posts.at(-1) + 4, deck = 7.6, gy = (u, v) => world.height(P.x - P.tz * u + P.tx * v, P.z + P.tx * u + P.tz * v) - P.y, WOOD = [0x6d5a45, 0x7d6850, 0x5e4c3a, 0x86735b], w = () => WOOD[(r() * 4) | 0];
  for (const u of P.posts) { for (const v of [-2, 2]) { const b = gy(u, v) - 1.5; st.push(tint(new THREE.CylinderGeometry(0.27, 0.34, deck - b, 8).translate(v, b + (deck - b) / 2, u), w())); } st.push(box(5.0, 0.36, 0.36, 0, deck - 0.3, u, w())); const h = Math.max(2.4, gy(u, 0) + 3.2); for (const s of [-1, 1]) st.push(tint(new THREE.CylinderGeometry(0.09, 0.09, Math.hypot(4, deck - 0.6 - h), 5).rotateZ(s * Math.atan2(4, deck - 0.6 - h)).translate(0, (h + deck - 0.6) / 2, u + s * 0.12), w())); }
  for (const v of [-1.6, 0, 1.6]) st.push(box(0.26, 0.34, last - first, v, deck, (first + last) / 2, 0x5e4c3a));
  for (let u = first; u < last; u += 0.62) st.push(box(5.1 + r() * 0.2, 0.09, 0.56, (r() - 0.5) * 0.12, deck + 0.22, u, w()));
  for (const s of [-1, 1]) { for (let u = first; u <= last; u += 3.4) { st.push(box(0.13, 1.15, 0.13, s * 2.45, deck + 0.8, u, w())); if (Math.round((u - first) / 3.4) % 4 === 1) st.push(box(0.1, 3.0, 0.1, s * 2.45, deck + 2.2, u, 0x2f3336), tint(new THREE.IcosahedronGeometry(0.2, 1).translate(s * 2.45, deck + 3.8, u), 0xffd9a0)); } for (const h of [0.75, 1.3]) st.push(box(0.09, 0.12, last - first, s * 2.45, deck + h, (first + last) / 2, 0x7d6850)); }
  // paviljoen op de kop
  const e = last - 5; for (const [x, z] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) { const b = gy(e + z, x) - 1.5; st.push(tint(new THREE.CylinderGeometry(0.3, 0.36, deck - b, 8).translate(x, b + (deck - b) / 2, e + z), w())); }
  st.push(box(10, 0.3, 10, 0, deck + 0.1, e, 0x5e4c3a), box(6.6, 2.9, 6.6, 0, deck + 1.7, e, 0xd9d2c0), box(6.7, 0.9, 5.2, 0, deck + 2.0, e, 0xffd27a), box(5.2, 0.9, 6.7, 0, deck + 2.0, e, 0xffd27a), tint(new THREE.ConeGeometry(6.2, 2.3, 4).rotateY(Math.PI / 4).translate(0, deck + 4.3, e), 0x1d5c63), box(0.12, 3, 0.12, 0, deck + 6.4, e, 0xd9d2c0), box(0.05, 0.8, 1.4, 0, deck + 7.4, e - 0.75, 0xb3200d));
  const m = new THREE.Mesh(mergeGeometries(st), mat); m.position.set(P.x, P.y, P.z); m.castShadow = true; m.receiveShadow = true; /* lokaal: z loopt dwars op de baan */ m.rotation.y = Math.atan2(-P.tz, P.tx); scene.add(m); culler.prop(m, 900);
}

// ---------- gestrand schip ----------
function buildWreck(world, scene, culler) {
  const S = world.wreck, L = S.long / 2, P = [], C = [], I = [], n = 26, sec = [[0, -2.6, 0], [0.62, -2.3, 0], [0.93, -0.8, 0], [1, 1.8, 0], [1.02, 1.9, 1], [1.05, 4.6, 1], [1.08, 6.2, 1]], half = (t) => 4.7 * (t > 0 ? (1 - t ** 2.6) ** 0.75 : 0.72 + 0.28 * (1 - (-t) ** 3)), gs = [];
  for (const side of [1, -1]) { const base = P.length / 3; for (let i = 0; i <= n; i++) { const t = (i / n) * 2 - 1, b = half(t); for (const [w, y, k] of sec) { const up = y > 1 ? (y - 1) / 5 * (2.6 * Math.max(0, t) ** 2 + 0.9 * t * t) : 0; P.push(side * b * w, y + up, t * L + (y / 6) * 2.2 * Math.max(0, t) ** 3); const c = new THREE.Color(k ? 0x16323a : 0x6b2415); C.push(c.r, c.g, c.b); } } const m = sec.length; for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) { const o = base + i * m + j, q = o + m; if (side > 0) I.push(o, o + 1, q, o + 1, q + 1, q); else I.push(o, q, o + 1, o + 1, q, q + 1); } }
  { const base = P.length / 3; for (let i = 0; i <= n; i++) { const t = (i / n) * 2 - 1, up = 0.9 * (2.6 * Math.max(0, t) ** 2 + 0.9 * t * t); for (const s of [-1, 1]) { P.push(s * half(t) * 1.03, 5.3 + up, t * L); C.push(0.10, 0.075, 0.055); } if (i) { const o = base + (i - 1) * 2; I.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); } } } // dek
  { const b = P.length / 3; for (const [w, y] of sec) for (const s of [-1, 1]) { P.push(s * half(-1) * w, y + (y > 1 ? (y - 1) / 5 * 0.9 : 0), -L); C.push(0.05, 0.07, 0.08); } for (let j = 0; j < sec.length - 1; j++) { const o = b + j * 2; I.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); } } // spiegel
  const h = new THREE.BufferGeometry(); h.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); h.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); h.setIndex(I); h.computeVertexNormals(); gs.push(h.toNonIndexed());
  gs.push(box(6.4, 3.0, 8, 0, 7.6, -12, 0xb9b1a0), box(5.6, 2.5, 5.4, 0, 10.3, -11.4, 0xb9b1a0), box(5.7, 0.9, 5.5, 0, 10.7, -11.4, 0x0c1012), box(6.6, 0.2, 6.6, 0, 11.7, -11.4, 0x6b2415), tint(new THREE.CylinderGeometry(1.0, 1.15, 4.2, 12).translate(0, 11.6, -16.4), 0x8a2a14), tint(new THREE.CylinderGeometry(1.03, 1.03, 0.9, 12).translate(0, 12.9, -16.4), 0x17191b), tint(new THREE.CylinderGeometry(0.16, 0.24, 11, 7).translate(0, 11, 6), 0x3b2c20), tint(new THREE.CylinderGeometry(0.12, 0.16, 9, 6).rotateX(-0.95).translate(0, 9.6, 2.6), 0x3b2c20), box(4.6, 1.1, 5.4, 0, 6.0, -1.5, 0x3d2a1c), box(4.6, 1.1, 5.4, 0, 6.2, 9.5, 0x3d2a1c));
  const mat = propMaterial({ vertexColors: true, side: THREE.DoubleSide }, { key: 'wrak', color: /* glsl */ `
    float side = abs(vLP.x)*0.35; vec4 r1 = texture2D(tRock, vec2(vLP.z+side, vLP.y*0.55)*0.11), r2 = texture2D(tSand, vec2(vLP.z*0.5+side, vLP.y*0.12)*0.6), r3 = texture2D(tRock, vec2(vLP.z+side, vLP.y)*0.55);
    float rust = smoothstep(0.40,0.58, r1.b*0.55+r2.b*0.40+r3.b*0.15), hole = smoothstep(0.735,0.75, r1.b*0.62+r3.b*0.30+0.12*step(vLP.y,4.5));
    vec3 ru = mix(vec3(0.085,0.028,0.012), vec3(0.36,0.135,0.045), r3.b)*(0.6+0.8*r2.b); diffuseColor.rgb = mix(diffuseColor.rgb*(0.55+0.8*r3.b), ru, rust*0.9); float seam = smoothstep(0.03,0.0,abs(fract(vLP.y*0.62)-0.5))+smoothstep(0.012,0.0,abs(fract(vLP.z*0.21)-0.5)); diffuseColor.rgb *= 1.0-0.35*min(seam,1.0); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012), hole);
    float weed = 1.0-smoothstep(0.6,1.7,vWP.y+(r3.b-0.5)*1.2); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.020,0.032,0.016), weed*0.8);` });
  const m = new THREE.Mesh(mergeGeometries(gs), mat); m.position.set(S.x, S.y + 1.1, S.z); m.rotation.set(-0.045, S.yaw, -0.20, 'YXZ'); m.castShadow = m.receiveShadow = true; scene.add(m); culler.prop(m, 900);
}

// ---------- vuurtoren ----------
function buildTower(world, scene, culler, mat) {
  const T = world.tower, gs = [], at = (y) => lerp(3.0, 1.75, y / 22); for (let k = 0; k < 6; k++) { const a = k * 22 / 6, b = a + 22 / 6; gs.push(tint(new THREE.CylinderGeometry(at(b), at(a), b - a, 20, 1, true).translate(0, (a + b) / 2, 0), k & 1 ? 0xe4ded0 : 0xa8200f)); }
  gs.push(tint(new THREE.CylinderGeometry(3.6, 4.0, 3, 20).translate(0, -1.2, 0), 0x8a8478), tint(new THREE.CylinderGeometry(2.7, 2.4, 0.4, 20).translate(0, 22.1, 0), 0x2f3336), tint(new THREE.CylinderGeometry(1.25, 1.25, 2.4, 12).translate(0, 23.4, 0), 0xffd27a), tint(new THREE.CylinderGeometry(0.3, 1.8, 1.4, 14).translate(0, 25.2, 0), 0xa8200f), tint(new THREE.SphereGeometry(0.32, 8, 6).translate(0, 26.1, 0), 0x2f3336)); for (let k = 0; k < 14; k++) { const a = (k / 14) * TAU; gs.push(box(0.07, 1.1, 0.07, Math.cos(a) * 2.55, 22.8, Math.sin(a) * 2.55, 0x2f3336)); } gs.push(tint(new THREE.TorusGeometry(2.55, 0.05, 4, 24).rotateX(Math.PI / 2).translate(0, 23.35, 0), 0x2f3336));
  const m = new THREE.Mesh(mergeGeometries(gs), mat); m.position.set(T.x, T.y, T.z); m.castShadow = true; scene.add(m);
  if (U.uNight.value < 0.2) return; // twee lichtbundels die 's nachts en bij onweer rondgaan
  const beam = []; for (const s of [0, Math.PI]) { const g = new THREE.CylinderGeometry(0.6, 9, 150, 10, 1, true).translate(0, -75, 0).rotateZ(Math.PI / 2 - 0.02).rotateY(s); beam.push(g); }
  const bm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: U, vertexShader: 'uniform float uTime; varying float vR; varying vec3 vN,vP; void main(){ float a=uTime*0.55,c=cos(a),s=sin(a); mat3 R=mat3(c,0.0,-s,0.0,1.0,0.0,s,0.0,c); vec4 p=modelMatrix*vec4(R*position,1.0); vR=length(position.xz); vN=R*normal; vP=p.xyz-cameraPosition; gl_Position=projectionMatrix*viewMatrix*p; }', fragmentShader: 'varying float vR; varying vec3 vN,vP; uniform float uNight; void main(){ float k=pow(abs(dot(normalize(vN),normalize(vP))),2.0)*pow(max(1.0-vR/150.0,0.0),1.8); gl_FragColor=vec4(vec3(1.0,0.86,0.60)*k*0.11*uNight,1.0); }' });
  const b = new THREE.Mesh(mergeGeometries(beam), bm); b.position.set(T.x, T.y + 23.4, T.z); b.frustumCulled = false; b.renderOrder = 18; scene.add(b);
}

// ---------- helmgras ----------
const tuft = (n, w) => { const r = rng(61 + n), P = [], C = [], N = []; for (let k = 0; k < n; k++) { const a = r() * TAU, k3 = (k % 3) * 2.1, ox = (k % 3 ? 0.55 : 0) * Math.cos(k3), oz = (k % 3 ? 0.55 : 0) * Math.sin(k3), h = 0.6 + r() * 0.75, b = 0.18 + r() * 0.55, o = r() * 0.16, c = Math.cos(a), s = Math.sin(a), at = (t, e) => [ox + c * (o + b * t * t) - s * e, h * (t - 0.22 * t * t), oz + s * (o + b * t * t) + c * e], g = r(), root = [0.07 + g * 0.05, 0.095 + g * 0.03, 0.03], tip = [0.24 + g * 0.26, 0.33 + g * 0.12, 0.10 + g * 0.08], q = (t, e, k) => { P.push(...at(t, e)); C.push(...root.map((v, i) => lerp(v, tip[i], k))); N.push(c * 0.35, 0.94, s * 0.35); };
    q(0, -w, 0); q(0, w, 0); q(0.55, w * 0.8, 0.6); q(0, -w, 0); q(0.55, w * 0.8, 0.6); q(0.55, -w * 0.8, 0.6); q(0.55, -w * 0.8, 0.6); q(0.55, w * 0.8, 0.6); q(1, 0, 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); return g; };
function buildGrass(world, scene, q, r) {
  const n = q.high ? 15000 : 8000, l = [], d = new THREE.Object3D(), nn = [0, 0, 0]; for (let t = 0; t < n * 14 && l.length < n; t++) { const R = world.routes[r() < 0.85 ? 0 : 1], i = (r() * R.n) | 0, s = (r() < 0.5 ? -1 : 1) * (R.w[i] + Math.pow(r(), 1.7) * 40), x = R.x[i] - R.tz[i] * s + (r() - 0.5) * 3, z = R.z[i] + R.tx[i] * s + (r() - 0.5) * 3, e = world.edgeAt(x, z); if (e < 0.4 || Math.abs(x) > HALF - 14 || Math.abs(z) > HALF - 14 || world.coast.d(x, z) < 44 || vnoise(x * 0.06 + 5, z * 0.06) < 0.47 - Math.min(0.12, e * 0.006)) continue; world.normal(x, z, nn); if (nn[1] < 0.74) continue; const sc = (0.75 + r() * 0.75) * Math.min(1, 0.6 + e * 0.08); d.position.set(x, world.height(x, z) - 0.05, z); d.rotation.set(0, r() * 6.3, 0); d.scale.setScalar(sc); d.updateMatrix(); l.push({ m: d.matrix.clone(), r: sc }); }
  const mat = propMaterial({ vertexColors: true, side: THREE.DoubleSide }, { key: 'helm', vpars: 'uniform vec3 uGale;', vert: 'vec2 ho = instanceMatrix[3].xz; float hw = (sin(uTime*2.1+ho.x*0.13+ho.y*0.09)*0.6+sin(uTime*5.3+ho.x*1.7)*0.25+0.7)*0.16*transformed.y*transformed.y*(1.0+2.4*uGale.z); transformed.xz += (vec4(-hw,0.0,-hw*0.5,0.0)*instanceMatrix).xz;', color: 'newN = vec3(0.0,1.0,0.0); { float bl = pow(max(dot(normalize(vWP-cameraPosition),uSun),0.0),4.0); diffuseColor.rgb *= 1.0+0.9*bl*bake.r; }' }); // zeewind, en licht dat door de halmen schijnt
  return new Field(scene, l, { geo: tuft(q.high ? 54 : 36, 0.017), lod: tuft(15, 0.042), lodAt: q.high ? 24 : 13, mat, max: () => 120 * q.view });
}

// ---------- meeuwen ----------
function buildGulls(scene, world) {
  const r = rng(733), P = [], A = [], C = [], tri = (pts, c, d) => { for (const p of pts) { P.push(...p); A.push(...d); C.push(...c); } }, W = [0.80, 0.82, 0.84], G = [0.30, 0.33, 0.36], K = [0.03, 0.03, 0.035];
  for (let k = 0; k < 16; k++) { const d = [r(), r(), r()]; tri([[0, 0.02, 0.42], [-0.09, 0, -0.1], [0.09, 0, -0.1]], W, d); tri([[-0.09, 0, -0.1], [0, 0, -0.45], [0.09, 0, -0.1]], W, d); for (const s of [-1, 1]) { tri([[0, 0.03, 0.18], [s * 0.55, 0.06, 0.12], [0, 0.03, -0.12]], G, d); tri([[s * 0.55, 0.06, 0.12], [s * 0.5, 0.05, -0.1], [0, 0.03, -0.12]], G, d); tri([[s * 0.55, 0.06, 0.12], [s * 1.15, 0, -0.16], [s * 0.5, 0.05, -0.1]], [0.5, 0.52, 0.55], d); tri([[s * 1.0, 0.01, -0.09], [s * 1.25, 0, -0.24], [s * 0.95, 0.01, -0.14]], K, d); } }
  const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', P], ['aG', A], ['color', C]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3)); g.computeVertexNormals(); const o = world.pier || { x: 0, z: shore(0) };
  const mat = propMaterial({ vertexColors: true, side: THREE.DoubleSide }, { key: 'meeuw', uniforms: { uO: { value: new THREE.Vector3(o.x, 13, o.z + 24) } }, vpars: 'attribute vec3 aG; uniform vec3 uO;', vert: /* glsl */ `float gt = uTime*(0.16+0.10*aG.x)*(aG.y > 0.5 ? 1.0 : -1.0)+aG.x*40.0, gr = 14.0+aG.y*34.0, fl = sin(uTime*(5.0+3.0*aG.z)+aG.x*30.0)*smoothstep(-0.2,0.5,sin(uTime*0.6+aG.z*20.0)); // fladderen en zweven wisselen af
    transformed.y += abs(position.x)*(0.18+0.62*fl); float ga = gt+(aG.y > 0.5 ? 1.5708 : -1.5708), sg = aG.y > 0.5 ? 1.0 : -1.0; transformed.y += position.x*0.30*sg; vec3 bp = transformed*1.15; transformed = vec3(cos(ga)*bp.z+sin(ga)*bp.x, bp.y, sin(ga)*bp.z-cos(ga)*bp.x)+uO+vec3(cos(gt)*gr*2.2+(aG.z-0.5)*150.0, aG.z*12.0+sin(uTime*0.5+aG.x*20.0)*1.5, sin(gt)*gr);`, color: 'bake.r = 1.0; bake.g = 1.0;' });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; scene.add(m); return m;
}

export function buildCoast(world, scene, q, culler) {
  const r = rng(909), d = new THREE.Object3D(), wood = woodMaterial(), fields = [buildGrass(world, scene, q, r)]; buildSea(scene, q, culler);
  if (world.pier) buildPier(world, scene, r, culler, wood); if (world.wreck) buildWreck(world, scene, culler); if (world.tower) buildTower(world, scene, culler, wood);
  { const l = []; for (let x = -455; x < 470; x += 84) { if (Math.abs(x - (world.pier?.x ?? 1e4)) < 34 || Math.abs(x - (world.wreck?.x ?? 1e4)) < 46) continue; for (let s = 13, k = 0; s < 60; s += 1.5, k++) { const X = x + (r() - 0.5) * 0.35 + (k & 1) * 0.5, z = shore(x) + s, top = lerp(0.75, 0.15, clamp((s - 13) / 47)) + (r() - 0.5) * 0.25; d.position.set(X, top - 2.2, z); d.rotation.set((r() - 0.5) * 0.09, r() * 6, (r() - 0.5) * 0.09); d.scale.set(1, 1, 1); d.updateMatrix(); l.push({ m: d.matrix.clone(), r: 3 }); } }
    fields.push(new Field(scene, l, { geo: tint(new THREE.CylinderGeometry(0.17, 0.2, 4.4, 7), 0x4a3c2e), mat: wood, max: () => 260 * q.view })); } // paalhoofden
  const gulls = buildGulls(scene, world); fields.push({ update() { gulls.visible = q.surf && U.uSea.value.z < 0.5; } }); const palms = world.palms.length ? new Palms(world, scene, q) : null, storm = world.track.gale ? new Hurricane(world, scene, q) : null; if (storm) { if (palms) storm.map = palms.map; fields.push(storm); } if (palms) fields.push(palms); return fields; // in de orkaan schuilen de meeuwen
}
