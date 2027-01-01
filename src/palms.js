// Kokospalmen langs de strandbaan, die met de wind meebuigen: een briesje op een mooie dag, plat in de orkaan, en opzij gezogen als de waterhoos langskomt.
// Alles rekent de grafische chip uit; per beeld gaan er alleen twee uniforms heen. Waar ze staan, bepaalt world.js (world.palms): dicht bij de baan zijn de stammen hard.
import * as THREE from 'three';
import { clamp, lerp, rng } from './noise.js';
import { U, propMaterial } from './shading.js';
import { Field } from './culling.js';
import { Shape } from './shape.js';
import { picture } from './flora.js';

const TAU = Math.PI * 2, TOP = 8, CELL = { palm: [0, 0, 1, 0.5], dor: [0, 0.5, 0.5, 1], schors: [0.5, 0.5, 1, 1] }; // vakken in de plaat; TOP is gelijk aan TREES[2] in jungle.js
// uWind: xy = richting van de wind, z = kracht (1 = volle orkaan). uSpout: xy = plek van de waterhoos, z = zijn kracht
export const WIND = { uWind: { value: new THREE.Vector4(-0.62, -0.78, 0.1, 0) }, uSpout: { value: new THREE.Vector3(0, 1e5, 0) } };

function plate(size) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const c = cv.getContext('2d', { willReadFrequently: true }), r = rng(616), G = (h, s, l) => `hsl(${h},${s}%,${l}%)`;
  const box = (k, f) => { const [a, b, x, y] = CELL[k]; c.save(); c.beginPath(); c.rect(a * size, b * size, (x - a) * size, (y - b) * size); c.clip(); c.translate(a * size, b * size); c.scale((x - a) * size, (y - b) * size); f(); c.restore(); };
  // een veer: smalle blaadjes schuin naar de punt, met hier en daar een gescheurd of geknakt blaadje
  const frond = (n, hue, sat, li) => { for (let i = 0; i < n; i++) { const t = 0.08 + (i / n) * 0.88, k = Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.14)) ** 0.6; for (const s of [-1, 1]) { if (r() < 0.05) continue; const l = 0.47 * k * (0.82 + r() * 0.2) * (r() < 0.08 ? 0.5 : 1), slant = 0.035 + 0.07 * t + r() * 0.015, w = 0.0062; c.fillStyle = G(hue + r() * 16, sat + r() * 14, (s > 0 ? li : li + 6) + r() * 12); c.beginPath(); c.moveTo(t - w, 0.5); c.quadraticCurveTo(t + slant * 0.5 - w, 0.5 + s * l * 0.6, t + slant, 0.5 + s * l); c.quadraticCurveTo(t + slant * 0.5 + w * 1.3, 0.5 + s * l * 0.5, t + w, 0.5); c.fill(); } } c.strokeStyle = G(hue - 14, sat - 8, li + 18); c.lineWidth = 0.022; c.beginPath(); c.moveTo(0, 0.5); c.lineTo(0.97, 0.5); c.stroke(); };
  box('palm', () => frond(78, 78, 40, 19)); box('dor', () => frond(40, 32, 34, 24));
  box('schors', () => { c.fillStyle = '#77695a'; c.fillRect(0, 0, 1, 1); for (let i = 0; i < 15; i++) { const y = i / 15; c.fillStyle = `rgba(40,31,24,${0.45 + r() * 0.25})`; c.fillRect(0, y, 1, 0.016); c.fillStyle = `rgba(170,156,136,${0.15 + r() * 0.2})`; c.fillRect(0, y + 0.018, 1, 0.014); } for (let i = 0; i < 260; i++) { c.fillStyle = r() < 0.5 ? 'rgba(35,27,20,.28)' : 'rgba(165,150,130,.22)'; c.fillRect(r(), r(), 0.006 + r() * 0.01, 0.03 + r() * 0.06); } });
  const im = c.getImageData(0, 0, size, size).data; for (let i = 0; i < im.length; i += 4) if (im[i + 3] < 200) { const k = im[i + 3] / 255; im[i] = lerp(52, im[i], k); im[i + 1] = lerp(66, im[i + 1], k); im[i + 2] = lerp(24, im[i + 2], k); } // anders zwarte randjes
  const t = new THREE.DataTexture(new Uint8Array(im.buffer), size, size); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
// aL: 0 = stam, anders hoe ver het punt op zijn veer zit
export function palmGeo(far) {
  const S = new Shape(CELL), r = rng(88), n = far ? 4 : 9, L = [], mark = (f) => { while (L.length < S.P.length / 3) L.push(f(L.length)); }, lean = (t) => 0.9 * t * t;
  S.tube(Array.from({ length: n }, (_, i) => { const t = i / (n - 1); return [lean(t), t * TOP - 0.3 * (1 - t), 0, lerp(0.21, 0.125, t) * (t < 0.06 ? 1.5 : 1)]; }), far ? 4 : 8, (p) => 0.62 + 0.3 * clamp(p[1] / 4), 5); mark(() => 0);
  const o = [lean(1), TOP, 0], m = far ? 10 : 19, seg = far ? 2 : 5, put = (k, a, len, wide, lift, drop, sg, ao) => { const b = S.P.length / 3, w = far ? 2 : 3; S.blade(k, o, a, len, wide, lift, drop, sg, ao, far ? 0 : 0.22); mark((i) => Math.max(0.04, Math.floor((i - b) / w) / sg)); };
  for (let i = 0; i < m; i++) { const ring = i % 3; put('palm', i * 2.39996 + r() * 0.3, 3.5 + r() * 0.7, far ? 0.78 : 0.66, 0.95 - ring * 0.42, 0.72 + r() * 0.25, seg, 0.55); }
  for (let i = 0; i < (far ? 2 : 5); i++) put('dor', i * 1.35 + r(), 2.1 + r() * 0.5, 0.42, -0.45, 0.6, far ? 2 : 3, 0.5);
  if (!far) { for (let i = 0; i < 5; i++) { const a = i * 1.25; S.core([o[0] + Math.cos(a) * 0.24, TOP - 0.24, Math.sin(a) * 0.24], 0.15, 0, 0.7, 'schors'); } mark(() => 0); } // kokosnoten
  const g = S.geo(); g.setAttribute('aL', new THREE.Float32BufferAttribute(L, 1)); return g;
}
// De stam buigt als een hengel: overal even krom, dus de lengte blijft kloppen. De veren klappen om en wapperen met de wind mee.
const BEND = /* glsl */ `{
  mat3 im = mat3(instanceMatrix); vec2 ip = instanceMatrix[3].xz; float ps = length(im[0]), id = fract(ip.x*0.371+ip.y*0.193);
  vec2 to = uSpout.xy-ip; float dS = length(to)+1.0; to /= dS; float suck = uSpout.z*exp(-dS*dS/6400.0);
  float sway = sin(uTime*(1.1+0.5*id)+ip.x*0.11+ip.y*0.07)*0.6+sin(uTime*(2.7+id)+ip.y)*0.25;
  float gw = uWind.z*(1.0+0.22*sway*(1.0-0.4*uWind.z)+0.18*(id-0.5)); vec2 W = uWind.xy*gw*max(0.15,1.0-1.2*suck)+(to*0.62+vec2(-to.y,to.x)*0.78)*suck; // dichtbij wint de zuiging van de waterhoos het van de storm
  float w = min(gw+0.75*suck*(1.0+0.15*sway),1.7); vec3 wd = vec3(W.x,0.0,W.y)/max(length(W),1e-3); wd = normalize(wd*im); wd.y = 0.0; wd = normalize(wd+vec3(1e-5,0.0,0.0));
  float t = clamp(position.y/${TOP.toFixed(1)},0.0,1.0), k = 1e-3+w*0.86+0.02*sway, th = k*(aL > 0.0 ? 1.0 : t), st = sin(th), ct = cos(th); vec3 up = vec3(0.0,1.0,0.0);
  vec3 o = aL > 0.0 ? position-vec3(0.9,${TOP.toFixed(1)},0.0) : vec3(position.x-0.9*t*t,position.y-t*${TOP.toFixed(1)},position.z);
  float al = dot(o,wd); o += wd*(al*(ct-1.0)+o.y*st)+up*(o.y*(ct-1.0)-al*st);
  if (aL > 0.0) { float l = length(o), s = smoothstep(0.12,1.10,w)*(0.45+0.55*aL), ph = id*40.0+position.x*0.9+position.z*1.3; vec3 a = o/max(l,1e-3);
    vec3 f = normalize(wd*1.25+a*mix(0.9,0.50,s)+up*(0.16-0.22*aL)); a = normalize(mix(a,f,s*0.92)); // met de wind mee
    a += (up*sin(uTime*(9.0+5.0*id)+ph-aL*3.0)+cross(up,wd)*cos(uTime*(11.0+4.0*id)+ph*1.7-aL*4.0))*aL*(0.02+0.13*min(w,1.2)); o = a*l; }
  float tk = aL > 0.0 ? 1.0 : t, arc = k*tk; transformed = wd*(${TOP.toFixed(1)}/k*(1.0-cos(arc)))+up*(${TOP.toFixed(1)}/k*sin(arc))+vec3(0.9*tk*tk,0.0,0.0)+o; vH = id; }`;
const material = (map) => propMaterial({ map, alphaTest: 0.38, side: THREE.DoubleSide, vertexColors: true }, { key: 'kokos', normal: true, uniforms: WIND, vary: 'varying float vH;', vpars: 'attribute float aL; uniform vec4 uWind; uniform vec3 uSpout;', vert: BEND, color: /* glsl */ `
    vec2 px = vMapUv*vec2(textureSize(map,0)); float ml = max(0.0,0.5*log2(max(dot(dFdx(px),dFdx(px)),dot(dFdy(px),dFdy(px))))); diffuseColor.a *= 1.0+min(ml,4.0)*0.22; // in de verte blijven de veren even vol
    diffuseColor.rgb *= mix(vec3(0.78,0.84,0.80),vec3(1.16,1.06,0.92),vH); bake.r = mix(bake.r,0.95,smoothstep(2.0,6.0,vLP.y)); bake.g = vColor.r;
    extra = diffuseColor.rgb*vec3(1.1,1.0,0.35)*uSunC*pow(max(dot(normalize(vWP-cameraPosition),uSun),0.0),2.0)*1.5*bake.r*vColor.r;` });

export class Palms {
  constructor(world, scene, q) {
    const d = new THREE.Object3D(); this.map = plate(q.high ? 1024 : 512); const mat = material(this.map); this.lod = palmGeo(true);
    this.field = new Field(scene, world.palms.map((t) => { d.position.set(t.x, t.y, t.z); d.rotation.set(0, t.rot, 0); d.scale.setScalar(t.s); d.updateMatrix(); return { m: d.matrix.clone(), r: 9.5 * t.s }; }), { geo: palmGeo(false), lod: this.lod, lodAt: q.high ? 90 : 40, mat, max: () => 420 * q.view });
    if (q.flora) { const n = q.high || q.fine ? 1024 : 512; picture('palm', n, n, q.high ? 4 : 1).then((t) => { const was = mat.map; mat.map = this.map = t; was.dispose(); }).catch((e) => console.warn('Palmbladeren niet geladen:', e.message)); } // echte kleuren van blad en stam; tot die er zijn de getekende
  }
  update(cu) { this.field.update(cu); }
}
