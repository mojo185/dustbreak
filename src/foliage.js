// Het zichtbare oerwoud: bomen, varens, bananenplanten, lianen, een omgevallen woudreus, een tempelpoort en een waterval.
// Alle bladeren en schors delen een textuur, dus elke plantensoort is een tekenopdracht per detailniveau.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { fbm, vnoise, rng, smooth, clamp, lerp } from './noise.js';
import { U, propMaterial, rockMaterial, BAKE_UV, HAZE } from './shading.js';
import { TREES, inFalls } from './jungle.js';
import { Field } from './culling.js';
import { Shape } from './shape.js';
import { photoSet } from './flora.js';

const TAU = Math.PI * 2;
// Vakken in de textuur: x0, y0, x1, y1
const CELL = { tros: [0, 0, 0.5, 0.5], palm: [0.5, 0, 1, 0.25], varen: [0.5, 0.25, 1, 0.5], schors: [0, 0.5, 0.25, 1], liaan: [0.25, 0.5, 0.5, 1], banaan: [0.5, 0.5, 1, 0.75], gras: [0.5, 0.75, 0.75, 1], struik: [0.75, 0.75, 1, 1] };

function atlas(size) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const c = cv.getContext('2d', { willReadFrequently: true }), r = rng(515), G = (h, s, l) => `hsl(${h},${s}%,${l}%)`;
  const box = (k, f) => { const [a, b, x, y] = CELL[k]; c.save(); c.beginPath(); c.rect(a * size, b * size, (x - a) * size, (y - b) * size); c.clip(); c.translate(a * size, b * size); c.scale((x - a) * size, (y - b) * size); f(); c.restore(); };
  const leaf = (x, y, a, l, w, h, s, li) => { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = G(h, s, li); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(l * 0.45, -w, l, 0); c.quadraticCurveTo(l * 0.45, w, 0, 0); c.fill(); c.fillStyle = G(h, s, li * 0.72); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(l * 0.45, w, l, 0); c.lineTo(0, 0); c.fill(); c.restore(); };
  // bladertros: van donker binnenin naar lichte bladeren bovenop
  const cluster = (n, len, wide, h0) => { c.fillStyle = G(h0, 48, 11); c.beginPath(); c.arc(0.5, 0.5, 0.33, 0, 7); c.fill(); for (let i = 0; i < n; i++) { const f = i / n, a = r() * TAU, q = Math.sqrt(r()) * lerp(0.42, 0.30, f), l = len * (0.7 + r() * 0.6); leaf(0.5 + Math.cos(a) * q - Math.cos(a) * l * 0.4, 0.5 + Math.sin(a) * q - Math.sin(a) * l * 0.4, a + (r() - 0.5) * 1.5, l, l * wide, h0 - 6 + r() * 18, 46 + r() * 16, lerp(13, 36, f) + r() * 7); } };
  box('tros', () => cluster(330, 0.13, 0.30, 92)); box('struik', () => cluster(120, 0.2, 0.36, 98));
  // veren: een nerf met blaadjes aan weerszijden, basis links
  const frond = (n, w, h0, tip, base) => { for (let i = 0; i < n; i++) { const t = base + (i / n) * (0.97 - base), k = Math.sin(Math.PI * Math.min(1, (t - base) / (1 - base) * 0.88 + 0.12)) ** 0.7; for (const s of [-1, 1]) leaf(t, 0.5, s * (1.15 - 0.5 * t) + (r() - 0.5) * 0.12, 0.47 * k * tip * (0.88 + r() * 0.2), w, h0 + r() * 12, 44 + r() * 14, 20 + r() * 16); } c.strokeStyle = G(h0 - 14, 38, 34); c.lineWidth = 0.022; c.beginPath(); c.moveTo(0, 0.5); c.lineTo(0.96, 0.5); c.stroke(); };
  box('palm', () => frond(44, 0.034, 84, 0.98, 0.10)); box('varen', () => frond(30, 0.05, 90, 0.9, 0.04));
  box('banaan', () => { for (let i = 0; i < 90; i++) { const t = i / 90, w = 0.45 * Math.sin(Math.PI * Math.pow(t, 0.62)) ** 0.75; if (t < 0.05 || (r() < 0.07 && t > 0.2)) continue; for (const s of [-1, 1]) { c.fillStyle = G(86 + r() * 8, 50, (s > 0 ? 25 : 32) + r() * 6); c.beginPath(); c.moveTo(t, 0.5); c.lineTo(t + 0.016, 0.5); c.lineTo(t + 0.07, 0.5 + s * w * (0.94 + r() * 0.08)); c.lineTo(t + 0.045, 0.5 + s * w); c.fill(); } } c.strokeStyle = G(74, 46, 46); c.lineWidth = 0.03; c.beginPath(); c.moveTo(0, 0.5); c.lineTo(0.95, 0.5); c.stroke(); });
  box('gras', () => { for (let i = 0; i < 90; i++) { const x = 0.5 + (r() - 0.5) * 0.34, a = (r() - 0.5) * 1.9, l = 0.5 + r() * 0.48, w = 0.012 + r() * 0.012; c.fillStyle = G(78 + r() * 22, 42 + r() * 18, 17 + r() * 24); const ex = x + Math.sin(a) * l * 0.55, ey = 1 - Math.cos(a * 0.7) * l; c.beginPath(); c.moveTo(x - w, 1); c.quadraticCurveTo(x + Math.sin(a) * l * 0.12 - w, 1 - l * 0.6, ex, ey); c.quadraticCurveTo(x + Math.sin(a) * l * 0.12 + w, 1 - l * 0.6, x + w, 1); c.fill(); } });
  box('liaan', () => { for (let i = 0; i < 15; i++) { const x = 0.08 + r() * 0.84, l = 0.45 + r() * 0.53; c.strokeStyle = G(60 + r() * 25, 30, 13 + r() * 10); c.lineWidth = 0.014 + r() * 0.014; c.beginPath(); c.moveTo(x, 0); c.bezierCurveTo(x + (r() - 0.5) * 0.2, l * 0.3, x + (r() - 0.5) * 0.2, l * 0.7, x, l); c.stroke(); for (let k = 0; k < 26; k++) leaf(x + (r() - 0.5) * 0.05, r() * l, 0.6 + r() * 2, 0.06 + r() * 0.055, 0.02, 84 + r() * 18, 46, 16 + r() * 20); } });
  box('schors', () => { c.fillStyle = '#4d3f30'; c.fillRect(0, 0, 1, 1); for (let i = 0; i < 420; i++) { const x = r(), y = r(), l = 0.05 + r() * 0.22; c.strokeStyle = r() < 0.5 ? `rgba(28,20,13,${0.25 + r() * 0.4})` : `rgba(128,112,88,${0.12 + r() * 0.3})`; c.lineWidth = 0.008 + r() * 0.02; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r() - 0.5) * 0.04, y + l); c.stroke(); } for (let i = 0; i < 200; i++) { c.fillStyle = `hsla(${80 + r() * 25},45%,${14 + r() * 14}%,.35)`; c.beginPath(); c.ellipse(r(), r(), 0.02 + r() * 0.07, 0.01 + r() * 0.04, 0, 0, 7); c.fill(); } });
  // randen: doorzichtige beeldpunten krijgen bladkleur, anders tekenen zich zwarte randjes af
  const im = c.getImageData(0, 0, size, size).data; for (let i = 0; i < im.length; i += 4) if (im[i + 3] < 200) { const k = im[i + 3] / 255; im[i] = lerp(44, im[i], k); im[i + 1] = lerp(62, im[i + 1], k); im[i + 2] = lerp(20, im[i + 2], k); }
  const t = new THREE.DataTexture(new Uint8Array(im.buffer), size, size); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

const rand3 = (r) => { const a = r() * TAU, y = r() * 2 - 1, s = Math.sqrt(1 - y * y); return [Math.cos(a) * s, y, Math.sin(a) * s]; };
function crown(S, r, blobs, cards, size, detail, mid) { // blobs: [x, y, z, straal]
  for (const [x, y, z, R] of blobs) {
    S.core([x, y, z], R * 0.70, detail, 0.55);
    for (let i = 0; i < cards; i++) { const d = rand3(r); d[1] = Math.abs(d[1]) * 1.1 - 0.35; const c = [x + d[0] * R * 0.82, y + d[1] * R * 0.66, z + d[2] * R * 0.82], a = rand3(r), b = rand3(r), k = a[0] * d[0] + a[1] * d[1] + a[2] * d[2], u = a.map((q, j) => q - d[j] * k * 0.7), l = Math.hypot(...u) || 1, w = size * (0.8 + r() * 0.45), A = u.map((q) => (q / l) * w), B = [d[1] * A[2] - d[2] * A[1], d[2] * A[0] - d[0] * A[2], d[0] * A[1] - d[1] * A[0]], m = Math.hypot(...B) || 1; S.card('tros', c, A, B.map((q, j) => (q / m) * w + b[j] * 0.15), [x, y - R * 0.4, z], (p) => clamp(0.62 + (p[1] - mid) * 0.07 + d[1] * 0.3, 0.38, 1.1)); }
  }
}
function treeGeo(k, far, high) {
  const S = new Shape(CELL), r = rng(60 + k), T = TREES[k];
  if (k === 2) { // palm: gebogen stam en een krans van veren
    const n = far ? 3 : 7, at = (t) => [1.5 * t * t, T.top * t, 0.5 * t * t, lerp(T.trunk, T.trunk * 0.55, t) * (t < 0.08 ? 1.35 : 1)]; S.tube(Array.from({ length: n }, (_, i) => at(i / (n - 1))), far ? 3 : 6, () => 0.9, 7); const o = at(1).slice(0, 3), m = far ? 8 : 15;
    for (let i = 0; i < m; i++) S.blade('palm', o, (i / m) * TAU + r() * 0.3, T.crown * (0.95 + r() * 0.3), far ? 0.72 : 0.6, 0.15 + (i % 3) * 0.32, 0.5 + r() * 0.35, far ? 2 : 5, 0.55); return S.geo();
  }
  const H = T.top, R = T.crown, n = far ? 3 : 6, bend = k ? 0.6 : 0.35, rows = Array.from({ length: n }, (_, i) => { const t = i / (n - 1), y = -0.6 + t * (H - R * 0.2 + 0.6), f = Math.max(0, 1 - t * 4); return [Math.sin(t * 3) * bend, y, Math.cos(t * 2.3) * bend - bend, T.trunk * (lerp(1, 0.5, t) + f * f * (k ? 0.5 : 1.1))]; }); S.tube(rows, far ? 4 : 8, (p) => 0.6 + 0.4 * clamp(p[1] / 4), k ? 3 : 5);
  if (!k && !far) for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + r() * 0.6, x = Math.cos(a), z = Math.sin(a), h = 2.2 + r() * 1.4, l = 1.9 + r() * 0.9; for (const s of [-1, 1]) { const N = [-z * s, 0.2, x * s], b = [[x * 0.3, h, z * 0.3], [x * l, -0.5, z * l], [x * 0.3, -0.5, z * 0.3]].map((p, j) => S.v([p[0] - z * s * 0.10, p[1], p[2] + x * s * 0.10], N, S.uv('schors', j === 1 ? 1 : 0.2, j ? 0.9 : 0.1), j ? 0.55 : 0.9)); S.I.push(...b); } } // plankwortels
  const blobs = k ? [[0, H + 0.4, 0, R * 0.72], [R * 0.5, H - 0.7, R * 0.2, R * 0.55], [-R * 0.42, H - 0.5, R * 0.36, R * 0.55], [-R * 0.1, H - 0.9, -R * 0.52, R * 0.52]] : [[0, H + 1.2, 0, R * 0.62], [R * 0.56, H, R * 0.16, R * 0.5], [-R * 0.5, H + 0.2, R * 0.34, R * 0.5], [-R * 0.12, H - 0.4, -R * 0.6, R * 0.48], [R * 0.2, H - 0.8, R * 0.62, R * 0.42], [-R * 0.55, H - 2.4, -R * 0.2, R * 0.3]];
  crown(S, r, blobs, far ? 5 : high ? 17 : 11, (k ? 1.35 : 1.75) * (far ? 1.45 : 1), far || !high ? 0 : 1, H);
  if (!k && !far) for (let i = 0; i < 5; i++) { const a = r() * TAU, q = R * (0.35 + r() * 0.4), l = 3.2 + r() * 2.2; S.card('liaan', [Math.cos(a) * q, H - 1.6 - l / 2, Math.sin(a) * q], [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9], [0, -l / 2, 0], [0, H - 6, 0], 0.7); }
  return S.geo();
}
const plant = {
  varen: () => { const S = new Shape(CELL), r = rng(71); for (let i = 0; i < 10; i++) S.blade('varen', [0, 0.02, 0], (i / 10) * TAU + r() * 0.4, 1.05 + r() * 0.4, 0.30, 0.75 + r() * 0.5, 0.75 + r() * 0.3, 3); return S.geo(); },
  banaan: () => { const S = new Shape(CELL), r = rng(72); for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU * 1.6 + r() * 0.5; S.blade('banaan', [Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08], a, 2.1 + r() * 0.9, 0.40, 1.35 - (i % 3) * 0.3, 0.75 + (i % 3) * 0.12, 4, 0.4); } return S.geo(); },
  struik: () => { const S = new Shape(CELL), r = rng(73); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + r() * 0.5, q = i < 2 ? 0.1 : 0.55, w = 0.62 + r() * 0.2, y = 0.5 + r() * 0.35, t = 0.35 + r() * 0.5; S.card('struik', [Math.cos(a) * q, y, Math.sin(a) * q], [-Math.sin(a) * w, 0, Math.cos(a) * w], [Math.cos(a) * w * -t, -w, Math.sin(a) * w * -t], [0, -0.4, 0], (p) => clamp(0.35 + p[1] * 0.6, 0.3, 1.05)); } return S.geo(); },
  gras: () => { const S = new Shape(CELL); for (let i = 0; i < 3; i++) { const a = (i * Math.PI) / 3; S.card('gras', [0, 0.45, 0], [Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62], [0, -0.5, 0], [0, -3, 0], (p) => 0.55 + clamp(p[1]) * 0.5); } return S.geo(); },
  liaan: () => { const S = new Shape(CELL); S.card('liaan', [-0.42, -0.5, 0.1], [0.52, 0, 0.12], [0, 0.5, 0], [0, -0.4, -2], (p) => 0.95 + p[1] * 0.25); S.card('liaan', [0.42, -0.42, 0.16], [0.5, 0, -0.14], [0, 0.42, 0], [0, -0.4, -2], (p) => 0.95 + p[1] * 0.25); return S.geo(); },
};

// low: laag groen dat wuift, en plat gaat waar een wagen rijdt
// set: gescande planten (flora.js); lit: staat hoger dan de grond eronder, dus altijd in het licht
// Helling per blad uit de plaat, om het vlak van het plaatje heen, gemengd met de bolle vorm van de hele plant (vWN). Blauw = hoe beschut het blad zit.
const LEAF = /* glsl */ `uniform sampler2D tNor; vec3 leafN(vec3 t, vec2 uv, float flat1, float k){
  vec3 a = dFdx(vWP), b = dFdy(vWP); vec2 u = dFdx(uv), v = dFdy(uv); float d = u.x*v.y-u.y*v.x < 0.0 ? -1.0 : 1.0; vec3 T = normalize((a*v.y-b*u.y)*d+1e-7), B = normalize((b*u.x-a*v.x)*d+1e-7), F = normalize(cross(a,b)); if (dot(F,cameraPosition-vWP) < 0.0) F = -F;
  vec2 q = (t.xy*2.0-1.0)*k; return normalize(normalize(vWN)*flat1+(T*q.x+B*q.y+F*sqrt(max(0.05,1.0-dot(q,q))))*(1.0-flat1)); }`;
// Licht op blad: zon die erdoorheen schijnt (geelgroen), en de hemel en de zon die in het gladde oppervlak spiegelen
const GLOSS = /* glsl */ `vec3 vd = normalize(vWP-cameraPosition), lr = reflect(vd,newN); float thru = max(dot(vd,uSun),0.0), back = max(-dot(newN,uSun),0.0), rim = pow(1.0-abs(dot(vd,newN)),4.0);
    extra = diffuseColor.rgb*vec3(0.88,0.95,0.26)*uSunC*(thru*thru*1.4+back*0.34)*bake.r*shut + uSunC*pow(max(dot(lr,uSun),0.0),18.0)*0.16*bake.r*shut + uAmb*vec3(0.75,0.95,1.1)*(0.018+0.10*rim)*smoothstep(-0.1,0.9,lr.y)*bake.g*shut;`;
// Overvloeien: aFade zegt per plant welk deel van de beeldpunten wegblijft, zie Field in culling.js
const soft = (e) => ({ ...e, key: e.key + 'zacht', vary: e.vary + ' varying float vFade;', vpars: (e.vpars || '') + ' attribute float aFade;', vert: 'vFade = aFade;' + e.vert, color: 'if (vFade != 0.0) { float fn = fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.9898,78.233)))*43758.5453); if (vFade > 0.0 ? fn < vFade : fn >= -vFade) discard; }' + e.color });
const own = (m, ...t) => { m.userData.soft = true; m.userData.own = t.filter(Boolean); return m; }; // deze texturen gaan weg met de baan, zie landscape.js
// gust: buigt mee in de orkaan; snow: wat naar boven wijst is besneeuwd; still: staat stil (verkoold hout); dry: dor of ijl blad, waar het licht warm en ook van opzij doorheen valt
export function leafMaterial(set, low, { lit = false, gust = false, snow = false, still = false, dry = false } = {}) {
  const photo = set.photo, nor = set.nor;
  return own(propMaterial({ map: set.map, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true }, soft({ key: 'blad' + low + photo + lit + !!nor + gust + snow + still + dry, normal: true, uniforms: nor ? { tNor: { value: nor } } : {}, pars: nor ? LEAF : '', vary: 'varying float vH;', vpars: (low ? 'uniform vec4 uPush[4];' : '') + (gust ? 'uniform vec3 uGale;' : ''), vert: /* glsl */ `
    #ifdef USE_INSTANCING
      vec3 ip = instanceMatrix[3].xyz;
    #else
      vec3 ip = vec3(0.0);
    #endif
    vH = fract(ip.x*0.371+ip.z*0.193);
    ${low ? `transformed.x += sin(uTime*1.9+ip.x+ip.z*0.7)*0.05*max(position.y,0.0); transformed.z += cos(uTime*1.5+ip.z)*0.035*max(position.y,0.0);
    #ifdef USE_INSTANCING
      float fl = 0.0; for (int i=0;i<4;i++) fl = max(fl, uPush[i].w*(1.0-smoothstep(uPush[i].z*0.55, uPush[i].z, distance(ip.xz, uPush[i].xy)))); transformed.y *= 1.0-0.86*fl; transformed.xz *= 1.0+0.25*fl;
    #endif${gust ? '\n{ float gw = uGale.z*max(position.y,0.0)*(0.42+0.10*sin(uTime*9.0+ip.x*3.0)); transformed += (vec4(-gw*0.62,-gw*0.35,-gw*0.78,0.0)*instanceMatrix).xyz/max(dot(instanceMatrix[1].xyz,instanceMatrix[1].xyz),0.01); }' : ''}` : still ? '' : `float sw = smoothstep(4.0,14.0,position.y); transformed.x += (sin(uTime*0.8+ip.x)*0.16+sin(uTime*2.3+position.z*1.7+ip.z)*0.05)*sw; transformed.z += cos(uTime*0.7+ip.z)*0.12*sw;`}`,
  color: /* glsl */ `
    ${photo ? `vec2 px = vMapUv*vec2(textureSize(map,0)); float ml = max(0.0, 0.5*log2(max(dot(dFdx(px),dFdx(px)),dot(dFdy(px),dFdy(px))))); diffuseColor.a *= 1.0+min(ml,4.0)*${dry ? '0.07' : '0.17'}; // in de verte vervaagt de rand, zonder dit worden kruinen daar kaal
    if (diffuseColor.a < 0.42) discard; // meteen weg, dan kost een leeg stuk plaatje geen licht
    diffuseColor.rgb *= TINT;` : 'diffuseColor.rgb *= mix(vec3(0.70,0.72,0.72), vec3(1.25,1.02,0.90), vH)*1.12; diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb,vec3(0.3,0.6,0.1))), diffuseColor.rgb, 0.80);'}
    ${lit ? 'bake.r = 0.92; bake.g = 0.95;' : low ? '' : 'float up = smoothstep(2.5,9.0,vLP.y); bake.r = mix(bake.r, 0.95, up); bake.g = mix(bake.g, 1.0, up);'}
    float shut = vColor.r; ${nor ? `vec3 nt = texture2D(tNor, vMapUv).rgb; shut *= 0.35+0.65*nt.b; newN = leafN(nt, vMapUv, ${dry ? '0.80' : low ? '0.35' : '0.45'}, 0.9);` : ''}
    ${snow ? SNOW : ''}
    ${dry ? 'shut = mix(shut,1.0,0.5);' : ''} bake.g *= shut; bake.r *= 0.45+0.55*shut;
    ${photo ? (dry ? GLOSS.replace('vec3(0.88,0.95,0.26)', 'vec3(1.0,0.90,0.55)').replace('back*0.34', 'back*0.55') : snow ? GLOSS.replace('vec3(0.88,0.95,0.26)', 'vec3(0.50,0.72,0.45)') : GLOSS) : 'vec3 vd = normalize(vWP-cameraPosition); extra = diffuseColor.rgb*vec3(1.25,1.15,0.35)*uSunC*pow(max(dot(vd,uSun),0.0),2.0)*2.1*bake.r*shut; // zon door het blad heen'}`.replace('TINT', dry ? 'mix(vec3(0.84,0.86,0.86), vec3(1.14,1.04,0.92), vH)*1.05' : TINT) })), set.nor);
}
// Kleurverschil tussen planten van dezelfde soort: van koel donkergroen naar geliger, met een enkele verkleurde
const TINT = 'mix(vec3(0.70,0.80,0.80), vec3(1.00,0.98,0.84), vH)*0.96*mix(vec3(1.0), vec3(1.20,0.96,0.70), step(0.94,vH))';
// Sneeuw op de takken: meer waar ze naar boven wijzen, met kale plekken ertussen
const SNOW = 'vec4 sb = texture2D(tRock, vec2(vLP.x+vLP.z,vLP.y)*0.31+vH*3.0); float sn = smoothstep(0.37,0.62, newN.y*0.62+(sb.b-0.5)*0.75+vH*0.10)*smoothstep(0.2,0.9,vLP.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80,0.86,0.94)*(0.82+0.25*sb.b), sn);';
// Hele boom als plaatje voor in de verte: draait om zijn stam naar de camera en mengt de twee dichtstbijzijnde van acht aanzichten
export function farTree(set, { snow = false, still = false } = {}) {
  return own(propMaterial({ color: 0xffffff, alphaTest: 0.40, side: THREE.DoubleSide, vertexColors: true }, soft({ key: 'verteboom' + !!set.farNor + snow + still, normal: true, uniforms: { tTree: { value: set.farMap }, ...(set.farNor ? { tNor: { value: set.farNor } } : {}) }, pars: `uniform sampler2D tTree;\n${set.farNor ? LEAF : ''}`, vary: 'varying float vH; varying vec2 vT; varying vec3 vView;', vert: /* glsl */ `
    #ifdef USE_INSTANCING
      vec3 ip = instanceMatrix[3].xyz, sz = vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),1.0); float turn = atan(-instanceMatrix[0].z,instanceMatrix[0].x);
      vec2 to = normalize(cameraPosition.xz-ip.xz); float vw = (atan(to.x,to.y)-turn)/6.2831853*8.0; vw = mod(vw,8.0); vView = vec3(floor(vw), mod(floor(vw)+1.0,8.0), smoothstep(0.25,0.75,fract(vw)));
      vec3 off = vec3(to.y*position.x*sz.x, position.y*sz.y, -to.x*position.x*sz.x); off.x += sin(uTime*0.8+ip.x)*0.012*position.y; transformed = inverse(mat3(instanceMatrix))*off; objectNormal = inverse(mat3(instanceMatrix))*normalize(vec3(off.x*0.12+to.x*0.5,0.55,off.z*0.12+to.y*0.5)); vH = fract(ip.x*0.371+ip.z*0.193);
    #else
      vView = vec3(0.0); vH = 0.5;
    #endif
    vT = uv; vLP = position;`, color: /* glsl */ `
    vec2 ta = vec2((vView.x+clamp(vT.x,0.015,0.985))*0.125,vT.y), tb = vec2((vView.y+clamp(vT.x,0.015,0.985))*0.125,vT.y), tx = dFdx(vT)*vec2(0.125,1.0), ty = dFdy(vT)*vec2(0.125,1.0); if (fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.9898,78.233)))*43758.5453) < vView.z) ta = tb; vec4 c = textureGrad(tTree,ta,tx,ty); // tussen twee aanzichten wisselt het per beeldpunt, dat scheelt de helft van de plaatjes
    vec2 px = tx*vec2(textureSize(tTree,0)), py = ty*vec2(textureSize(tTree,0)); float ml = max(0.0,0.5*log2(max(dot(px,px),dot(py,py)))); diffuseColor.a = c.a*(1.0+min(ml,4.0)*0.22)*1.08; if (diffuseColor.a < 0.40) discard; diffuseColor.rgb = c.rgb*TINT;
    float up = smoothstep(2.5,9.0,vLP.y); bake.r = mix(bake.r,0.95,up); bake.g = mix(bake.g,1.0,up); float shut = vColor.r;
    ${set.farNor ? 'vec3 nt = textureGrad(tNor,ta,tx,ty).rgb; shut *= 0.35+0.65*nt.b; newN = leafN(nt,vT,0.45,0.9);' : ''} ${snow ? SNOW.replace('0.37,0.62', '0.20,0.48') : ''} bake.g *= shut; bake.r *= 0.45+0.55*shut; ${GLOSS}`.replace('TINT', TINT) })), set.farMap, set.farNor);
}

function fallsMaterial() {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: U, vertexShader: 'varying vec3 w; varying vec2 v; void main(){ v=uv; vec4 p=modelMatrix*vec4(position,1.0); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
    fragmentShader: /* glsl */ `varying vec3 w; varying vec2 v; uniform sampler2D tBake,tRock,tSand; uniform float uTime; uniform vec3 uSun,uSunC,uAmb; ${BAKE_UV} ${HAZE}
    void main(){ float s=v.y; vec2 q=vec2(v.x*1.1,s*0.10); float a=texture2D(tRock,q*vec2(1.0,0.55)-vec2(0.0,uTime*0.21)).b, b=texture2D(tSand,q*vec2(2.3,0.8)-vec2(0.3,uTime*0.34)).b; float n=a*0.6+b*0.55, ed=1.0-smoothstep(0.55,1.0,abs(v.x*2.0-1.0)+(a-0.5)*0.5);
      float al=smoothstep(0.30,0.62,n+ed*0.22)*ed*0.92; vec4 bk=texture2D(tBake,bakeUv(w.xz)); vec3 V=w-cameraPosition; vec3 c=mix(vec3(0.20,0.26,0.25),vec3(0.86,0.92,0.90),smoothstep(0.35,0.75,n))*(vec3(0.50,0.56,0.58)*uAmb+vec3(1.5,1.15,0.8)*uSunC*bk.r*(0.6+1.4*pow(max(dot(normalize(V),uSun),0.0),3.0)));
      c=mix(c,hazeColor(normalize(V)),hazeAmount(V,cameraPosition.y)); gl_FragColor=vec4(c,al); }` });
}

// De getekende bladeren; flora.js levert dezelfde lijst met gefotografeerde bladeren
const drawn = (size) => ({ map: atlas(size), variants: 1, tree: (k, far, high) => treeGeo(k, far, high), plant, cells: CELL });
export function buildJungle(world, scene, q, culler, photos) {
  const fields = [], r = rng(8181), d = new THREE.Object3D(), set = photos ? photoSet(photos) : drawn(q.high ? 1024 : 512), look = (low, o = {}) => leafMaterial(set, low, o), tall = look(false), distant = set.photo ? farTree(set) : tall, low = look(true), single = look(true), nn = [0, 1, 0], V = q.view, C = world.cave;
  const put = (l, x, y, z, rx, ry, rz, sx, sy, sz, rad) => { d.position.set(x, y, z); d.rotation.set(rx, ry, rz); d.scale.set(sx, sy, sz); d.updateMatrix(); l.push({ m: d.matrix.clone(), r: rad }); };
  const roof = []; if (C) { const g = rng(66); for (let a = 5; a < C.len - 3; a += 5.5) { const f = C.frame(a, 0), s = (g() - 0.62) * (f.w + 3), p = C.frame(a, s); roof.push({ x: p.x, z: p.z, y: f.y + C.top(a) - 0.3, k: g() < 0.7 ? 1 : 2, s: 0.75 + g() * 0.4, rot: g() * TAU, tilt: 0.08 }); } } // bomen boven op de grot: alleen om te zien
  // --- bomen --- (plaatsen komen uit world.trees, zodat botsen en zien altijd kloppen)
  for (let k = 0; k < 3; k++) for (let v = 0; v < (k < 2 ? set.variants : 1); v++) { const l = []; for (const t of [...world.trees, ...roof]) if (t.k === k && (k > 1 || Math.floor(t.rot * 50) % set.variants === v)) put(l, t.x, t.y, t.z, t.tilt, t.rot, 0, t.s, t.s, t.s, (TREES[k].top + TREES[k].crown) * t.s); if (l.length) fields.push(new Field(scene, l, { geo: set.tree(k, false, q.high, v), lod: set.tree(k, true, q.high, v), lodMat: k < 2 ? distant : tall, lodAt: set.photo ? (q.high ? 70 : q.fine ? 42 : 30) : q.high ? 85 : 34, mat: tall, max: (R) => (120 + R * 9) * V, sort: true })); }
  // vorm per soort; gescande planten zijn verderop twee plaatjes
  const shapes = (kind) => { const g = set.plant[kind]; return typeof g === 'function' ? { geo: g() } : { geo: g.near(), lod: g.far?.(), lodAt: q.high ? 26 : q.fine ? 15 : 10 }; };
  // --- laag groen --- dicht langs de baan, dunner verderop
  const grow = (kind, n, { from, reach, pow, patch, seed, size, max, steep = 0.7 }) => {
    if (!set.plant[kind] && kind !== 'jong') return; const l = []; for (let t = 0; t < n * 9 && l.length < n; t++) {
      const R = world.routes[r() < 0.85 ? 0 : 1], i = (r() * R.n) | 0, side = (r() < 0.5 ? -1 : 1) * (R.w[i] + from + Math.pow(r(), pow) * reach), x = R.x[i] - R.tz[i] * side + (r() - 0.5) * 2, z = R.z[i] + R.tx[i] * side + (r() - 0.5) * 2;
      if (world.edgeAt(x, z) < from || world.decks?.low(x, z, world.height(x, z)) || world.mudAt(x, z) > 0.45 || vnoise(x * 0.09 + seed, z * 0.09) < patch || world.waterAt(x, z) > 0.05 || inFalls(world.falls, x, z, 5.5) || world.normal(x, z, nn)[1] < steep || (C && C.glow(x, z) < 0.55) || (world.cascades.length && world.sprayAt(x, z) > 2)) continue; const s = size * (0.65 + r() * 0.75); put(l, x, world.height(x, z) - 0.05, z, nn[2] * 0.5, r() * TAU, -nn[0] * 0.5, s, s * (0.8 + r() * 0.35), s, s * 1.6);
    } if (kind === 'jong') world.plant(l.map(({ m: { elements: e }, r }) => ({ x: e[12], y: e[13], z: e[14], dik: 0.3 * r / 1.6, hoog: 8 * r / 1.6 }))); // ook jonge bomen zijn hard
    if (l.length) fields.push(new Field(scene, l, { ...(kind === 'jong' ? { geo: set.tree(1, false, false, 1), lod: set.tree(1, true, false, 1), lodMat: distant, lodAt: q.high ? 45 : 24 } : shapes(kind)), mat: kind === 'jong' ? tall : low, max: () => max * V, sort: true }));
  }, m = q.high ? 1 : q.lod > 0.6 ? 0.55 : 0.35;
  if (!set.photo) {
    grow('varen', 9000 * m, { from: 0.2, reach: 26, pow: 1.7, patch: 0.30, seed: 3, size: 0.95, max: 78, steep: 0.5 }); grow('gras', 9000 * m, { from: -0.8, reach: 14, pow: 1.5, patch: 0.36, seed: 40, size: 0.8, max: 62 });
    grow('banaan', 3600 * m, { from: 1.0, reach: 22, pow: 1.5, patch: 0.42, seed: 77, size: 1.0, max: 120, steep: 0.62 }); grow('struik', 6500 * m, { from: 0.9, reach: 34, pow: 1.5, patch: 0.32, seed: 120, size: 1.35, max: 130, steep: 0.42 });
  } else { // van de weg af steeds hoger: kruid en gras in de berm, dan varens en grootbladige planten, dan struiken en jonge bomen
    grow('gras', 12000 * m, { from: -0.7, reach: 9, pow: 1.7, patch: 0.33, seed: 40, size: 0.8, max: 58 }); grow('kruid', 6500 * m, { from: -0.5, reach: 9, pow: 1.4, patch: 0.44, seed: 14, size: 0.9, max: 42, steep: 0.6 }); grow('klaver', 2600 * m, { from: -0.3, reach: 7, pow: 1.3, patch: 0.56, seed: 310, size: 0.9, max: 34 });
    grow('varen', 8500 * m, { from: 0.3, reach: 26, pow: 1.6, patch: 0.34, seed: 3, size: 0.95, max: 95, steep: 0.5 }); grow('varen2', 7500 * m, { from: 0.1, reach: 20, pow: 1.6, patch: 0.40, seed: 61, size: 0.9, max: 70, steep: 0.45 }); grow('varenbos', 3200 * m, { from: 1.4, reach: 34, pow: 1.3, patch: 0.38, seed: 260, size: 1.1, max: 125, steep: 0.45 });
    grow('lepel', 4400 * m, { from: 0.9, reach: 20, pow: 1.4, patch: 0.44, seed: 77, size: 1.05, max: 115, steep: 0.6 }); grow('lepel2', 2400 * m, { from: 0.5, reach: 14, pow: 1.4, patch: 0.48, seed: 205, size: 0.95, max: 75, steep: 0.6 }); grow('streep', 2600 * m, { from: 0.7, reach: 14, pow: 1.4, patch: 0.52, seed: 160, size: 1.0, max: 85, steep: 0.6 });
    grow('netel', 3000 * m, { from: 0.6, reach: 22, pow: 1.3, patch: 0.46, seed: 333, size: 0.9, max: 70, steep: 0.55 }); grow('bloem', 1000 * m, { from: 0.5, reach: 10, pow: 1.3, patch: 0.58, seed: 410, size: 0.8, max: 60, steep: 0.6 }); grow('struik', 6500 * m, { from: 1.6, reach: 36, pow: 1.3, patch: 0.34, seed: 120, size: 1.0, max: 140, steep: 0.42 });
    grow('jong', 1700 * m, { from: 4.5, reach: 40, pow: 1.1, patch: 0.36, seed: 520, size: 0.5, max: 190, steep: 0.5 });
  }
  // --- lianen langs steile wanden ---
  { const n = (set.photo ? 2600 : 1300) * m, l = [], flat = []; for (let t = 0; t < n * 20 && l.length + flat.length < n; t++) { const R = world.routes[r() < 0.8 ? 0 : 1], i = (r() * R.n) | 0, side = (r() < 0.5 ? -1 : 1) * (R.w[i] + 5 + r() * 26), x = R.x[i] - R.tz[i] * side, z = R.z[i] + R.tx[i] * side; if (world.normal(x, z, nn)[1] > 0.52 || world.edgeAt(x, z) < 4 || (set.photo && vnoise(x * 0.10 + 50, z * 0.10) < 0.42) || (C && C.cover(x, z) > 0) || (world.cascades.length && world.sprayAt(x, z) > 1.5)) continue; const f = Math.hypot(nn[0], nn[2]), a = nn[0] / f, b = nn[2] / f, climb = set.photo && l.length + flat.length > 40 && r() < 0.55, s = climb ? 1.5 + r() * 2.6 : set.photo ? 2.0 + r() * r() * 6 : 3 + r() * 4, L = climb ? flat : l; if (climb) { put(L, x + a * 0.1, world.height(x, z), z + b * 0.1, 0, 0, 0, s, s, s, s * 1.6); d.rotation.set(-Math.atan2(nn[1], f), Math.atan2(a, b), (r() - 0.5) * 3, 'YXZ'); d.updateMatrix(); L[L.length - 1].m.copy(d.matrix); d.rotation.order = 'XYZ'; continue; } put(l, x + a * 0.25, world.height(x, z) + 0.4, z + b * 0.25, 0, Math.atan2(a, b), 0, s * 0.8, s, 1, s); d.rotation.set(-Math.acos(clamp(f)) * 0.9, Math.atan2(a, b), 0, 'YXZ'); d.updateMatrix(); l[l.length - 1].m.copy(d.matrix); d.rotation.order = 'XYZ'; } for (const [k, L] of [['liaan', l], ['klimop', flat]]) if (L.length) fields.push(new Field(scene, L, { ...shapes(k), mat: low, max: () => 170 * V, sort: true })); }
  if (C) overgrown(C, set, m, look(true, { lit: true }), fields, scene, put, V, shapes);
  const add = (g, mat, max, shadow = false) => { const o = new THREE.Mesh(g, mat); o.castShadow = shadow; o.receiveShadow = true; scene.add(o); culler.prop(o, max); return o; };
  if (world.log) fallenGiant(world, r, add, single, set.cells); if (world.ruin) temple(world, r, add, single, set.cells); if (world.falls) world.spout = waterfall(world, scene, culler);
  return fields;
}

// Begroeiing op het dak van de grot en lianen die over de ingangen en het open raam hangen
function overgrown(C, set, m, mat, fields, scene, put, V, shapes) {
  const r = rng(4411), field = (kind, l, max) => { if (l.length && set.plant[kind]) fields.push(new Field(scene, l, { ...shapes(kind), mat, max: () => max * V, sort: true })); };
  for (const [kind, n, size, max] of [['varen', 260, 1.2, 120], ['struik', 330, 1.7, 220], ['varenbos', 130, 1.4, 200], ['banaan', 90, 1.1, 180], ['lepel', 120, 1.2, 180]]) { const l = []; for (let i = 0; i < n * Math.max(m, 0.5); i++) { const a = 1 + r() * (C.len - 2), f = C.frame(a, 0), k = C.window(a), out = lerp(f.w + 8, f.w + 5, k), edge = r() < 0.4 ? out - r() * 1.4 : lerp(-f.w - 9, out, r()), p = C.frame(a, edge), s = size * (0.7 + r() * 0.7); put(l, p.x, f.y + C.top(a) - 0.25, p.z, 0, r() * TAU, 0, s, s, s, s * 1.8); } field(kind, l, max); }
  const l = []; for (let i = 0; i < 84 * Math.max(m, 0.6); i++) { // over de ingangen (kijkt langs de weg) en de lip van het raam (kijkt naar buiten)
    const at = i % 3, s = 2.2 + r() * 3.2; let a, side, y, yaw; if (at < 2) { a = at ? C.len + 0.9 : -0.9; const f = C.frame(a, 0); side = (Math.round(r() * 5) / 2.5 - 1 + (r() - 0.5) * 0.22) * (f.w + 3); y = r() < 0.35 ? C.ceil(clamp(a, 0, C.len), side, f.w) + 1.6 + r() : lerp(C.ceil(clamp(a, 0, C.len), side, f.w) + 2, C.top(a), r()); yaw = Math.atan2(f.tx, f.tz) + (at ? 0 : Math.PI); } else { a = C.mid + (r() * 2 - 1) * (C.open + 4); const f = C.frame(a, 0); side = f.w + 5.9; y = 10.5 + r() * (C.top(a) - 11); yaw = Math.atan2(-f.tz * C.side, f.tx * C.side); if (Math.abs(a - C.mid) < C.open - 6) continue; }
    const f = C.frame(a, 0), p = C.frame(a, side); put(l, p.x, f.y + y, p.z, 0, yaw, 0, s * 0.8, s, 1, s); } field('liaan', l, 260);
}

// Omgevallen woudreus van oever naar oever, hoog genoeg om onderdoor te rijden
function fallenGiant(world, r, add, mat, cells) {
  const L = world.log, X = [-L.tz, L.tx], S = new Shape(cells), half = L.half + 9, gy = (u) => world.height(L.x + X[0] * u, L.z + X[1] * u), ends = [-half, half].map((u) => clamp(gy(u) + 1.2, L.y + 8.6, L.y + 15)), at = (t) => { const u = lerp(-half - 5, half + 5, t); return [L.x + X[0] * u, lerp(ends[0], ends[1], t) + Math.sin(t * Math.PI) * 0.5 + (vnoise(t * 7, 3) - 0.5) * 0.5, L.z + X[1] * u]; }, frame = [0, 1, 0, L.tx, 0, L.tz];
  S.tube(Array.from({ length: 19 }, (_, i) => { const t = i / 18; return [...at(t), lerp(1.75, 1.1, t) * (0.92 + 0.2 * vnoise(t * 11, 8)), frame]; }), 14, () => 0.95, 9);
  for (let i = 0; i < 7; i++) { const t = 0.12 + r() * 0.8, p = at(t), a = r() * 1.6 - 0.8, up = r() < 0.7 ? 1 : -0.3, l = 1.5 + r() * 2.5, dx = X[0] * Math.sin(a) + L.tx * Math.cos(a) * (r() - 0.5) * 2, dz = X[1] * Math.sin(a) + L.tz * Math.cos(a) * (r() - 0.5) * 2; S.tube([[...p, 0.34], [p[0] + dx * l * 0.5, p[1] + up * l, p[2] + dz * l * 0.5, 0.22], [p[0] + dx * l, p[1] + up * l * 1.7, p[2] + dz * l, 0.05]], 5, () => 0.9, 2); } // afgebroken takken
  for (let i = 0; i < 26; i++) { const p = at(0.08 + r() * 0.84), o = [p[0], p[1] + 1.05, p[2]], a = r() * TAU; for (let k = 0; k < 6; k++) S.blade('varen', o, a + (k / 6) * TAU, 0.9 + r() * 0.5, 0.26, 0.7, 0.8, 3); }
  for (let i = 0; i < 24; i++) { const p = at(0.10 + r() * 0.8), l = 1.6 + r() * 3.2, s = r() < 0.5 ? 1 : -1, w = 0.7 + r() * 0.5; S.card('liaan', [p[0] + L.tx * s * 1.15, p[1] - 0.2 - l / 2, p[2] + L.tz * s * 1.15], [X[0] * w, 0, X[1] * w], [0, -l / 2, 0], [p[0] - L.tx * s * 4, p[1], p[2] - L.tz * s * 4], 0.9); }
  add(S.geo(), mat, 520, true);
}

// Verweerde tempelpoort over de baan, met losse zuilen ernaast en een trappiramide in het groen
function temple(world, r, add, leaf, cells) {
  const T = world.ruin, gs = [], stone = rockMaterial(-0.45), yaw = Math.atan2(T.tx, T.tz), at = (u, v) => [T.x - T.tz * u + T.tx * v, T.z + T.tx * u + T.tz * v], M = new THREE.Matrix4(), E = new THREE.Euler();
  const block = (x, y, z, w, h, l, turn = 0, tilt = 0) => { const g = new THREE.BoxGeometry(w, h, l, 2, 2, 2).deleteAttribute('uv'), p = g.attributes.position, s = r() * 90; for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), edge = (Math.abs(a) > w * 0.49) + (Math.abs(b) > h * 0.49) + (Math.abs(c) > l * 0.49), k = edge > 1 ? 1 - 0.06 * vnoise(a * 3 + s, b * 3 + c * 3) - 0.03 : 1; p.setXYZ(i, a * k, b * k, c * k); } g.computeVertexNormals(); M.makeRotationFromEuler(E.set(tilt, turn, tilt * 0.6)).setPosition(x, y, z); gs.push(g.applyMatrix4(M)); };
  const pillar = (u, v, rows, w) => { const [x, z] = at(u, v), g = world.height(x, z) - 0.6; let y = g; for (let i = 0; i < rows; i++) { const h = 1.15 + r() * 0.3, k = i === 0 ? 1.3 : i % 3 === 0 ? 1.14 : 1; block(x, y + h / 2, z, w * k, h * 0.985, w * k, yaw + (r() - 0.5) * 0.07); y += h; } return y; };
  const top = Math.max(...[-1, 1].map((s) => pillar(T.half * s, 0, 8, 2.5))), span = T.half * 2 + 5;
  for (let i = 0; i < 5; i++) { const u = lerp(-span / 2, span / 2, (i + 0.5) / 5), [x, z] = at(u, 0); block(x, top + 0.7, z, span / 5 - 0.04, 1.5, 2.7, yaw, (r() - 0.5) * 0.02); if (i % 2 === 0 || i === 1) block(x, top + 2.0 + (i === 2 ? 0.2 : 0), z, span / 5 * 0.8, i === 2 ? 1.6 : 1.0, 2.1, yaw + (r() - 0.5) * 0.06); }
  // zonneteken in het midden: ringen van steen
  for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, [x, z] = at(Math.cos(a) * 1.05, -1.45); block(x, top + 1.1 + Math.sin(a) * 1.05, z, 0.34, 0.34, 0.4, yaw); }
  for (const v of [-34, -22, -11, 11, 22, 34]) for (const s of [-1, 1]) { const [x, z] = at((T.half + 2.6 + r() * 1.5) * s, v); if (world.edgeAt(x, z) > 3.4 && world.edgeAt(x, z) < 9) pillar((T.half + 2.6) * s, v, 2 + ((r() * 4) | 0), 1.5); }
  add(mergeGeometries(gs), stone, 620, true); gs.length = 0;
  let best = null; for (let i = 0; i < 400; i++) { const a = r() * TAU, l = 38 + r() * 40, x = T.x + Math.cos(a) * l, z = T.z + Math.sin(a) * l; if (world.edgeAt(x, z) < 21) continue; let lo = 1e9, hi = -1e9; for (let k = 0; k < 8; k++) { const h = world.height(x + Math.cos(k) * 9, z + Math.sin(k) * 9); lo = Math.min(lo, h); hi = Math.max(hi, h); } const c = hi - lo + Math.abs(hi - T.y - 8) * 0.4; if (!best || c < best.c) best = { c, x, z, lo }; }
  if (best) { let y = best.lo - 1, w = 19; for (let i = 0; i < 6; i++) { block(best.x, y + 1.5, best.z, w, 3, w, yaw); for (const s of [0, 1]) block(best.x + Math.cos(s * Math.PI / 2 - yaw) * w * 0.5, y + 1.2, best.z + Math.sin(s * Math.PI / 2 - yaw) * w * 0.5, 2.4, 2.5, 2.4, yaw); y += 2.9; w -= 2.9; } block(best.x, y + 1.4, best.z, 3.4, 3, 3.4, yaw); add(mergeGeometries(gs), stone, 700); }
  const S = new Shape(cells); for (let i = 0; i < 22; i++) { const u = (r() - 0.5) * span, l = 1.2 + r() * 2.8, s = r() < 0.5 ? 1.42 : -1.42, [x, z] = at(u, s); S.card('liaan', [x, top + 0.9 - l / 2, z], [-T.tz * 0.9, 0, T.tx * 0.9], [0, -l / 2, 0], [T.x, top, T.z], 0.95); if (i < 12) { const [a, b] = at(u, 0); for (let k = 0; k < 6; k++) S.blade('varen', [a, top + 1.45, b], k + r(), 1 + r() * 0.5, 0.28, 0.7, 0.8, 3); } } add(S.geo(), leaf, 300);
}

// Waterval: volgt de rotswand (plek uit world.falls) en komt in de plas uit
function waterfall(world, scene, culler) {
  const best = world.falls, { f, s, far } = best, P = [], T = [], I = [], X = [-f.tz * s, f.tx * s], pts = []; let y = 1e9, run = 0; // van boven naar beneden
  for (let u = far + 3; u > f.R.w[f.i] - 1; u -= 0.5) { const h = world.height(best.x + X[0] * u, best.z + X[1] * u); y = Math.max(f.y + 0.05, Math.min(y, h + 0.45)); if (y > h + 0.45) y -= 0.25; pts.push([u + 0.5, Math.max(y, h + 0.3)]); if (h < f.y - 0.1) break; }
  const W = 8; pts.forEach(([u, h], i) => { if (i) run += Math.hypot(u - pts[i - 1][0], h - pts[i - 1][1]); for (let k = 0; k <= W; k++) { const a = (k / W - 0.5) * (9 + 4 * smooth(0, 14, run)), x = best.x + X[0] * u + f.tx * a, z = best.z + X[1] * u + f.tz * a; P.push(x, Math.max(h, world.height(x, z) + 0.2), z); T.push(k / W, run); } if (i) for (let k = 0; k < W; k++) { const o = (i - 1) * (W + 1) + k, p = o + W + 1; I.push(o, p, o + 1, o + 1, p, p + 1); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I); const m = new THREE.Mesh(g, fallsMaterial()); m.renderOrder = 4; scene.add(m); culler.prop(m, 480); const e = pts[pts.length - 1]; return { x: best.x + X[0] * e[0], y: f.y, z: best.z + X[1] * e[0], tx: f.tx, tz: f.tz, high: best.hi };
}
