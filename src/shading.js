// Gedeelde belichting: procedurele texturen, lucht, nevel en het rots/zand-materiaal.
import * as THREE from 'three';
import { SUN, W, CELL, HALF } from './world.js';
import { rng, clamp } from './noise.js';

export const sunDir = new THREE.Vector3(...SUN);
export const U = { uTime: { value: 0 }, tBake: { value: null }, tGround: { value: null }, tRock: { value: null }, tSand: { value: null }, uSun: { value: sunDir } };

// ---------- nevel met gloed richting de zon ----------
export const HAZE = /* glsl */ `
vec3 hazeColor(vec3 d){
  float s = max(dot(d, normalize(vec3(${SUN.map((v) => v.toFixed(5)).join(',')}))), 0.0);
  vec3 c = mix(vec3(0.62,0.50,0.43), vec3(0.50,0.52,0.58), clamp(-dot(d.xz, normalize(vec2(${SUN[0].toFixed(5)},${SUN[2].toFixed(5)})))*0.6+0.35,0.0,1.0));
  return c + vec3(1.0,0.60,0.28)*(pow(s,5.0)*0.58) + vec3(1.0,0.78,0.5)*pow(s,40.0)*0.9;
}
float hazeAmount(vec3 v, float camY){
  float d = length(v); float dy = v.y;
  float k = 0.016; float a = exp(-max(camY,0.0)*k); float b = abs(dy) > 0.5 ? (1.0-exp(-clamp(dy*k,-3.0,20.0)))/(dy*k) : 1.0;
  return 1.0 - exp(-max(d-14.0,0.0)*0.00235*a*b);
}`;
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogV;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFogV = (vec4(mvPosition.xyz,0.0)*viewMatrix).xyz;\n#endif';
THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\nvarying vec3 vFogV;\n' + HAZE + '\n#endif';
THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\ngl_FragColor.rgb = mix(gl_FragColor.rgb, hazeColor(normalize(vFogV))*gl_FragColor.a, hazeAmount(vFogV, cameraPosition.y));\n#endif';

// ---------- procedurele, naadloze texturen ----------
function tileNoise(n, cells, r) {
  const g = new Float32Array(cells * cells); for (let i = 0; i < g.length; i++) g[i] = r();
  const o = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x / n) * cells, v = (y / n) * cells, i = u | 0, j = v | 0; let a = u - i, b = v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const i1 = (i + 1) % cells, j1 = (j + 1) % cells;
    o[y * n + x] = (g[j * cells + i] * (1 - a) + g[j * cells + i1] * a) * (1 - b) + (g[j1 * cells + i] * (1 - a) + g[j1 * cells + i1] * a) * b;
  }
  return o;
}
function tileFbm(n, c0, oct, r, ridged) { const o = new Float32Array(n * n); let a = 0.5, s = 0; for (let k = 0; k < oct; k++) { const t = tileNoise(n, c0 << k, r); for (let i = 0; i < o.length; i++) o[i] += a * (ridged ? 1 - Math.abs(t[i] * 2 - 1) : t[i]); s += a; a *= 0.55; } for (let i = 0; i < o.length; i++) o[i] /= s; return o; }
function tileCells(n, c, r) {
  const px = [], py = []; for (let i = 0; i < c * c; i++) { px.push(r()); py.push(r()); } const f1 = new Float32Array(n * n), f2 = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x / n) * c, v = (y / n) * c, i = u | 0, j = v | 0; let a = 9, b = 9;
    for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const k = ((j + q + c) % c) * c + ((i + p + c) % c), d = (i + p + px[k] - u) ** 2 + (j + q + py[k] - v) ** 2; if (d < a) { b = a; a = d; } else if (d < b) b = d; }
    f1[y * n + x] = Math.sqrt(a); f2[y * n + x] = Math.sqrt(b);
  }
  return [f1, f2];
}
function packTex(n, h, extra, str) { // rg = helling, b = hoogte, a = extra
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = y * n + x, dx = h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)], dy = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x];
    d[o * 4] = clamp(0.5 - dx * str) * 255; d[o * 4 + 1] = clamp(0.5 - dy * str) * 255; d[o * 4 + 2] = clamp(h[o]) * 255; d[o * 4 + 3] = clamp(extra[o]) * 255;
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
export function makeTextures(n) {
  const r = rng(9);
  { const a = tileFbm(n, 4, 6, r, true), [f1, f2] = tileCells(n, 7, r), g = tileFbm(n, 16, 4, r), h = new Float32Array(n * n); for (let i = 0; i < h.length; i++) h[i] = clamp(a[i] * 0.62 + clamp((f2[i] - f1[i]) * 2.2) * 0.26 + g[i] * 0.16 - 0.05); U.tRock.value = packTex(n, h, g, 3.2); }
  { const a = tileFbm(n, 6, 5, r), [f1] = tileCells(n, 22, r), [f3] = tileCells(n, 9, r), h = new Float32Array(n * n), p = new Float32Array(n * n); for (let i = 0; i < h.length; i++) { p[i] = clamp((0.30 - f1[i]) * 6) * (a[i] > 0.48 ? 1 : 0.15) + clamp((0.17 - f3[i]) * 9); h[i] = clamp(a[i] * 0.7 + Math.min(1, p[i]) * 0.3); } U.tSand.value = packTex(n, h, p, 3.6); }
}
export function bakeTextures(world) {
  const d = new Uint8Array(W * W * 4), hgt = new Uint16Array(W * W);
  for (let o = 0; o < W * W; o++) {
    d[o * 4] = world.sun[o] * 255; d[o * 4 + 1] = world.ao[o] * 255; d[o * 4 + 2] = world.mud[o] * 255; d[o * 4 + 3] = clamp((world.edge[o] + 16) / 40) * 255; hgt[o] = THREE.DataUtils.toHalfFloat(world.H[o]);
  }
  const mk = (a, f, ty) => { const t = new THREE.DataTexture(a, W, W, f, ty); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  U.tBake.value = mk(d, THREE.RGBAFormat, THREE.UnsignedByteType); U.tGround.value = mk(hgt, THREE.RedFormat, THREE.HalfFloatType);
}
export const BAKE_UV = `vec2 bakeUv(vec2 p){ return ((p+${HALF.toFixed(1)})/${CELL.toFixed(6)}+0.5)/${W.toFixed(1)}; }`;

// Voegt gebakken zon en schaduw toe aan een standaardmateriaal, plus eigen kleur/ruwheid/normaal-code.
export function patch(mat, { pars = '', color = '', rough = '', normal = '', vpars = '', vert = '', vwp = '', baked = true, key = '', uniforms = {} } = {}) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime; varying vec3 vWP; varying vec3 vWN; varying vec3 vLP;\n${vpars}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvLP = position;\n${vert}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wq = vec4(transformed,1.0); vec3 wn = objectNormal;
        #ifdef USE_INSTANCING
          wq = instanceMatrix*wq; wn = mat3(instanceMatrix)*wn;
        #endif
        vWP = (modelMatrix*wq).xyz; vWN = mat3(modelMatrix)*wn; ${vwp}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uTime; uniform sampler2D tBake,tRock,tSand,tGround; uniform vec3 uSun; varying vec3 vWP; varying vec3 vWN; varying vec3 vLP;\n${BAKE_UV}\n${pars}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nvec4 bake = texture2D(tBake, bakeUv(vWP.xz)); vec3 newN = normalize(vWN); float newR = roughness; float wetness = 0.0;\n${color}`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = newR;\n${rough}`)
      .replace('#include <normal_fragment_maps>', normal ? `#include <normal_fragment_maps>\n${normal}` : '#include <normal_fragment_maps>')
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>\n${baked ? 'reflectedLight.directDiffuse*=bake.r; reflectedLight.directSpecular*=bake.r;' : ''}`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${baked ? 'float aoB=bake.g; reflectedLight.indirectDiffuse*=aoB; reflectedLight.indirectSpecular*=mix(aoB,1.0,0.25)*(0.35+0.65*max(bake.r,wetness));\nreflectedLight.indirectDiffuse += diffuseColor.rgb*vec3(0.17,0.075,0.03)*(1.0-bake.r)*aoB;' : ''}`);
  };
  mat.customProgramCacheKey = () => key; return mat;
}

const EARTH = /* glsl */ `
vec3 strata(float y){
  float t = fract(y*0.043); float u = fract(y*0.171+0.3); float w = fract(y*0.61);
  vec3 c = mix(vec3(0.43,0.150,0.070), vec3(0.60,0.265,0.125), smoothstep(0.15,0.55,t));
  c = mix(c, vec3(0.70,0.42,0.245), smoothstep(0.72,0.78,t)*(1.0-smoothstep(0.90,0.94,t)));
  c *= 0.80+0.32*smoothstep(0.2,0.5,u)*(1.0-smoothstep(0.75,0.95,u));
  c *= 0.93+0.10*step(0.5,w);
  return c;
}
void earth(vec3 p, vec3 n, float far, float slopeBias, out vec3 col, out vec3 nn, out float rk){
  vec3 w = pow(abs(n), vec3(5.0)); w /= (w.x+w.y+w.z);
  vec2 k = texture2D(tRock, p.xz*0.011).ba;
  vec4 rx = texture2D(tRock, vec2(p.z,p.y*1.5)*0.075), rz = texture2D(tRock, vec2(p.x,p.y*1.5)*0.075);
  vec4 big = mix(texture2D(tRock, vec2(p.x,p.y*2.2)*0.017), texture2D(tRock, vec2(p.z,p.y*2.2)*0.017), w.x/(w.x+w.z+1e-4));
  float side = w.x/(w.x+w.z+1e-4);
  vec4 r = mix(rz, rx, side);
  vec4 s1 = texture2D(tSand, p.xz*0.16), s2 = texture2D(tSand, p.xz*0.031);
  rk = 1.0-smoothstep(0.66,0.80, n.y + slopeBias + (r.b-0.5)*0.26 + (k.x-0.5)*0.22);
  float yy = p.y + (k.x-0.5)*7.0 + (big.b-0.5)*3.5;
  vec3 rc = strata(yy)*(0.40+1.05*r.b)*(0.62+0.72*big.b);
  float varn = smoothstep(0.52,0.72, texture2D(tRock, vec2(p.x+p.z, p.y*0.12)*0.028).b);
  rc = mix(rc, rc*vec3(0.34,0.27,0.27), varn*0.62);
  vec3 sc = mix(vec3(0.55,0.285,0.150), vec3(0.70,0.420,0.245), smoothstep(0.3,0.7,s2.b))*(0.72+0.5*s1.b);
  sc = mix(sc, vec3(0.36,0.17,0.10), s1.a*0.55);
  col = mix(sc, rc, rk);
  vec3 dn = vec3(0.0);
  vec2 a = (r.rg-0.5)*2.6 + (big.rg-0.5)*2.2, b = (s1.rg-0.5)*1.5 + (s2.rg-0.5)*1.2;
  dn += rk*(side*vec3(0.0,a.y,a.x) + (1.0-side)*vec3(a.x,a.y,0.0)) + (1.0-rk)*vec3(b.x,0.0,b.y);
  nn = normalize(n + dn*(1.0-0.75*far));
}`;
const V_NORMAL = 'normal = normalize((viewMatrix*vec4(newN,0.0)).xyz);';

export function terrainMaterial() {
  return patch(new THREE.MeshStandardMaterial({ roughness: 0.95 }), {
    key: 'terrain', pars: EARTH, normal: V_NORMAL, color: /* glsl */ `
    float far = smoothstep(60.0,260.0,length(vViewPosition)); float rk;
    earth(vWP, normalize(vWN), far, 0.0, diffuseColor.rgb, newN, rk);
    newR = mix(0.93,0.82,rk);
    float edge = bake.a*40.0-16.0; vec4 dt = texture2D(tSand, vWP.xz*0.055+0.37); vec4 dg = texture2D(tSand, vWP.xz*0.42);
    float road = (1.0-smoothstep(-3.5,2.0,edge+(dt.b-0.5)*7.0))*(1.0-rk);
    float ruts = 0.5+0.5*sin(edge*2.6+(dt.b-0.5)*3.0);
    vec3 dirt = mix(vec3(0.40,0.205,0.115), vec3(0.60,0.36,0.215), dt.b)*(0.72+0.5*dg.b)*(0.86+0.18*ruts);
    diffuseColor.rgb = mix(diffuseColor.rgb, dirt, road*0.85);
    newN = normalize(newN + vec3(dg.r-0.5,0.0,dg.g-0.5)*road*1.1*(1.0-far));
    // modder en plassen
    vec4 mm = texture2D(tSand, vWP.xz*0.021+0.11);
    float mud = smoothstep(0.25,0.75, bake.b + (dt.b-0.5)*0.5)*(1.0-rk*0.8);
    float pool = smoothstep(0.50,0.62, mm.b*0.6+(1.0-dt.b)*0.42)*smoothstep(0.55,0.95,bake.b);
    vec3 mc = mix(vec3(0.125,0.062,0.034), vec3(0.215,0.112,0.062), dg.b);
    diffuseColor.rgb = mix(diffuseColor.rgb, mc, mud);
    newR = mix(newR, mix(0.62,0.34,dg.b), mud);
    vec2 rip = vec2(sin(vWP.x*2.1+uTime*1.7+dt.r*5.0), cos(vWP.z*2.3-uTime*1.5+dt.g*5.0))*0.012;
    newN = normalize(mix(newN, vec3(rip.x,1.0,rip.y), pool*0.97));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075,0.040,0.024), pool); newR = mix(newR, 0.045, pool); wetness = max(pool, mud*0.55);
  ` });
}
export function rockMaterial(bias = 0) {
  return patch(new THREE.MeshStandardMaterial({ roughness: 0.88 }), {
    key: 'rock' + bias, pars: EARTH, normal: V_NORMAL, color: `
    float far = smoothstep(80.0,300.0,length(vViewPosition)); float rk; earth(vWP, normalize(vWN), far, ${bias.toFixed(2)}, diffuseColor.rgb, newN, rk); newR = 0.88;
    ${bias > -0.5 ? '' : 'float gy = texture2D(tGround, bakeUv(vWP.xz)).r; float g = 1.0-smoothstep(0.0,0.7,vWP.y-gy); diffuseColor.rgb*=1.0-0.35*g; bake.g*=1.0-0.4*g;'}`,
  });
}
export function propMaterial(opts, extra = {}) { return patch(new THREE.MeshStandardMaterial(opts), { key: 'prop' + (extra.key || ''), ...extra }); }

// Autolak met opspattende modder en stof; uDirt per auto.
export function carMaterial(opts, dirt, key) {
  return patch(new THREE.MeshPhysicalMaterial(opts), {
    key, uniforms: { uDirt: dirt }, pars: 'uniform vec4 uDirt; // x modder, y hitte, z verbrand', color: /* glsl */ `
    vec3 lp = vLP; vec4 a1 = texture2D(tRock, lp.zy*0.33+lp.x*0.05), a2 = texture2D(tSand, vec2(lp.z+lp.x*0.8,lp.y+lp.x*0.35)*0.9);
    float low = 1.0-smoothstep(-0.35,1.05, lp.y+(a1.b-0.5)*0.9);
    float amt = clamp(low*0.75 + uDirt.x*1.25 - 0.42 + (a2.b-0.5)*0.55 + a2.a*0.25, 0.0, 1.0);
    float dm = smoothstep(0.30,0.52,amt);
    float film = clamp(low*0.55+uDirt.x*0.35,0.0,0.75)*(0.5+0.6*a1.b);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.43,0.255,0.155), film);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.17,0.088,0.05), vec3(0.33,0.18,0.105), a2.b), dm);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02), uDirt.z*0.85);
    float dcl = max(max(film,dm),uDirt.z); newR = mix(roughness, 0.85, dcl); wetness = 1.0;`,
    rough: '', normal: '',
  });
}

// ---------- lucht ----------
export const SKY = /* glsl */ `
float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*0.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),f.x),f.y); }
float fb(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<6;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.7; a*=0.5; } return s; }
vec3 sky(vec3 d, float disc){
  float y = max(d.y,0.0); float s = max(dot(d,uSun),0.0);
  vec3 c = mix(vec3(0.50,0.60,0.74), vec3(0.085,0.20,0.46), pow(y,0.55));
  c = mix(c, hazeColor(d), exp(-y*7.5));
  c += vec3(1.0,0.62,0.30)*pow(s,7.0)*0.42 + vec3(1.0,0.82,0.55)*pow(s,70.0)*1.4;
  vec2 uv = d.xz/(y+0.16);
  float w = fb(uv*0.55+vec2(3.1,7.7)); float ci = fb(vec2(uv.x*0.5+w*1.6, uv.y*2.1+w)*0.9);
  float cl = smoothstep(0.47,0.80,ci*0.65+w*0.42)*smoothstep(0.02,0.22,y);
  float cu = smoothstep(0.52,0.72, fb(uv*1.25+20.0))*smoothstep(0.03,0.16,y)*(1.0-smoothstep(0.35,0.8,y));
  vec3 lit = vec3(1.0,0.86,0.72)*(0.95+1.6*pow(s,4.0));
  c = mix(c, lit, cl*0.62); c = mix(c, mix(vec3(0.62,0.58,0.60), lit*1.12, smoothstep(0.45,0.85,fb(uv*1.25+20.0+uSun.xz*0.12))), cu*0.7);
  c += disc*vec3(1.0,0.86,0.62)*60.0*smoothstep(0.99955,0.99985,s);
  return c;
}`;
export function makeSky(renderer, size) {
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sc = new THREE.Scene();
  const mat = (disc) => new THREE.ShaderMaterial({ depthTest: false, uniforms: { uSun: U.uSun }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.0,1.0); }', fragmentShader: `varying vec2 v; uniform vec3 uSun; ${HAZE} ${SKY}\nvoid main(){ float a=(v.x-0.5)*6.2831853, b=(v.y-0.5)*3.14159265; vec3 d=vec3(cos(b)*cos(a), sin(b), cos(b)*sin(a)); gl_FragColor=vec4(d.y<-0.02 && ${disc}.0<0.5 ? mix(hazeColor(d),vec3(0.42,0.22,0.12),0.7) : sky(d,${disc}.0),1.0); }` });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat(0)); quad.frustumCulled = false; sc.add(quad);
  const rt = (w) => new THREE.WebGLRenderTarget(w, w / 2, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping });
  const big = rt(size); renderer.setRenderTarget(big); renderer.render(sc, cam);
  const small = rt(256); renderer.setRenderTarget(small); renderer.render(sc, cam); renderer.setRenderTarget(null);
  small.texture.mapping = THREE.EquirectangularReflectionMapping;
  const pm = new THREE.PMREMGenerator(renderer), env = pm.fromEquirectangular(small.texture).texture; small.dispose();
  // koepel: uit de gebakken textuur, met een scherpe zonneschijf in de shader
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { t: { value: big.texture }, uSun: U.uSun }, vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.0); gl_Position=p.xyww; }',
    fragmentShader: `varying vec3 d; uniform sampler2D t; uniform vec3 uSun; ${HAZE} void main(){ vec3 n=normalize(d); vec2 uv=vec2(atan(n.z,n.x)/6.2831853+0.5, asin(clamp(n.y,-1.0,1.0))/3.14159265+0.5); vec3 c=textureLod(t,uv,0.0).rgb; if(n.y<0.004) c=hazeColor(n); float s=dot(n,uSun); c+=vec3(1.0,0.86,0.62)*50.0*smoothstep(0.99955,0.9998,s); gl_FragColor=vec4(c,1.0); }` }));
  dome.frustumCulled = false; dome.renderOrder = 5;
  return { env, dome };
}
