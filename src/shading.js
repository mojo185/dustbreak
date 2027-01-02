// Gedeelde belichting: procedurele texturen, lucht, nevel en het rots/zand-materiaal.
import * as THREE from 'three';
import { LIGHTS, covered, sunOf } from './light.js';
import { SUN, W, CELL, HALF } from './world.js';
import { rng, clamp, lerp, smooth, fbm } from './noise.js';
import { FALL } from './shift.js';
import { TILE, S, CELLS, LO, SPAN, THICK, SOIL_SLOPE } from './soil.js';
import { BW } from './bounce.js';
import { SURF, RUN, UP } from './coast.js';
import { AIR, airHaze, lowSun } from './air.js';

export const LAMPS = 8; // zoveel koplampen verlichten hooguit tegelijk de weg
export const SHAFT = 4; // zoveel stofwolken achter wagens tellen mee in het zonlicht in de lucht
export const sunDir = new THREE.Vector3(...SUN);
export const U = { uTime: { value: 0 }, tBake: { value: null }, tGround: { value: null }, tRock: { value: null }, tStorm: { value: null }, /* zie sand.js */ tSand: { value: null }, tTrack: { value: null }, tCliff: { value: null }, tMix: { value: null }, tSky: { value: null }, tSoil: { value: null }, tSoilIx: { value: null }, tPhoto: { value: null }, tPhotoN: { value: null }, tBounce: { value: null }, uSun: { value: sunDir }, uLean: { value: new THREE.Vector2() }, /* zoveel meter schuift de gebakken schaduw op per meter hoogte */ uTone: { value: new THREE.Vector4(1, 1, 1, 0) }, uLush: { value: 0 }, uSnow: { value: 0 }, uLava: { value: 0 }, uSpring: { value: 0 }, uShift: { value: -1e3 }, tSpring: { value: null }, /* hete bronnen: aan, seconden na de klap van het meer en de kleurkaart, zie geysers.js */ uFury: { value: 0 }, /* kracht van de uitbarsting, zie eruption.js */ uSea: { value: new THREE.Vector4(0, 1, 0, 0) }, /* klok van de golven, details aan, orkaan, hoe hoog de golven oplopen (0 = geen kust) */ uPush: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 0)) }, uDust: { value: new THREE.Vector3(1, 1, 1) }, fogColor: { value: new THREE.Color(1, 1, 1) }, fogNear: { value: 0 }, fogFar: { value: 0 },
  // spiegelbeeld: het vorige beeld met de afstand in alfa, de camera waarmee het gemaakt is, en (aan, stappen, groei per stap, lak). uFire: vuur dat licht geeft, plaats en sterkte, sterkste eerst (zie blast.js)
  tMir: { value: null }, uMirVP: { value: new THREE.Matrix4() }, uMirror: { value: new THREE.Vector4(0, 16, 1.6, 0) },
  // licht en weer, zie light.js: zon en hemel als verhouding tot de dag, nevel, nacht, regen, bliksem (richting en felheid) en koplampen (per lamp: plek en kracht, richting en bundel, dwarsrichting en halve afstand tussen de twee lampen)
  uSunC: { value: new THREE.Vector3(1, 1, 1) }, uAmb: { value: new THREE.Vector3(1, 1, 1) }, uHaze: { value: new Float32Array(32) }, uNight: { value: 0 }, uRain: { value: 0 }, uBolt: { value: new THREE.Vector4(1, 0, 0, 0) }, uGale: { value: new THREE.Vector3() }, /* orkaan, zie weather.js */ uLampN: { value: 0 }, uLamp: { value: Array.from({ length: LAMPS * 3 }, () => new THREE.Vector4()) }, uFire: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, -999, 0, 0)) } }; // fogNear, fogFar: zandstorm, zie weather.js
let peak = 0, air = null; // baan boven de wolken: hoogte van het wolkendek onder nul, en de nevelkleuren uit air.js (null = verstrooiing uit)
let dusty = [1, 1, 1], ridge = null, lid = null, above = false, white = [0, 0, 0, 0]; // baan door de wolken (zie clouds.js): ridge = gegevens van de baan, lid = hoogte van een dicht wolkendek (null = losse wolken), zit de camera erboven, en het wit als hij er midden in zit
let lit = false; // branden de koplampen in deze race?
// Sfeer van een baan: kleurtoon van de grond, kleur van de nevel en van het stof. De nevelkleur loopt via scene.fog, dan krijgt elk materiaal hem vanzelf.
export function setLook(track, scene, light = 'dag', scatter = true) {
  const look = track.look; ridge = track.sky || null; const top = upper(light); lid = ridge && covered(light) ? ridge.base : null; dusty = look.dust; above = false; white = [0, 0, 0, 0]; sunDir.set(...sunOf(light, track)); U.uLean.value.set(sunDir.x, sunDir.z).divideScalar(sunDir.y * LIGHTS[light].lift); U.uNight.value = LIGHTS[light].night; U.uRain.value = LIGHTS[light].rain; lit = LIGHTS[light].lamps > 0; peak = look.peak || (ridge && lid === null ? 400 : 0);
  air = (peak || ridge) && scatter ? lowSun(sunDir.toArray(), top) && airHaze(sunDir.toArray(), top) : null; dark = 0; grey = false; U.uHaze.value.set([0, 0, 1, 0], 28); shine(light); U.uTone.value.set(...look.tone); U.uLush.value = look.lush || 0; U.uSnow.value = look.snow || 0; U.uLava.value = look.lava || 0; U.uSpring.value = look.spring || 0; U.uShift.value = -1e3; U.uSea.value.w = look.sea || 0; U.uDust.value.set(...look.dust); U.fogColor.value.setRGB(...look.haze); scene.fog.color.copy(U.fogColor.value); }

// Boven een onweersdek is het gewoon een stralende dag
const upper = (light) => (ridge && light === 'onweer' ? 'dag' : light);

// Foto's als ondergrond (zie textures.js) en weerkaatst licht (zie bounce.js). Net als sneeuw zijn dit eigen versies van de shaders, dus wie ze uitzet betaalt er niets voor. Aanroepen voordat de materialen van een baan ontstaan.
let photos = false, bounced = false;
export function setReal(pair, world) {
  photos = !!pair; if (pair) [U.tPhoto.value, U.tPhotoN.value] = pair; bounced = !!world.bounce; U.tBounce.value?.dispose(); U.tBounce.value = null; if (!bounced) return;
  const n = BW * BW, d = new Uint16Array(n * 4), half = THREE.DataUtils.toHalfFloat; for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) d[i * 4 + c] = half(world.bounce[i * 3 + c]);
  const t = U.tBounce.value = new THREE.DataTexture(d, BW, BW, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
}
const realKey = () => (photos ? 'P' : '') + (bounced ? 'B' : ''), realDefs = () => `${photos ? '#define PHOTO\n' : ''}${bounced ? '#define BOUNCE\nuniform sampler2D tBounce;\nvec3 bounceAt(vec2 p){ return texture2D(tBounce, ((p+' + HALF.toFixed(1) + ')/' + (HALF * 2).toFixed(1) + '*' + (BW - 1).toFixed(1) + '+0.5)/' + BW.toFixed(1) + ').rgb; }\n' : ''}`;

// Zonlicht, hemellicht en nevel van dit moment. f = bliksem: alles licht even blauwwit op.
// In een orkaan schuift het licht naar dat van onweer, behalve waar het al donkerder is. dark = hoe ver, grey = de stormnevel is grijs in plaats van bruin.
let dark = 0, grey = false, now = ['dag', 0];
export function gloom(k, on) { if (Math.abs(k - dark) < 0.002 && (k > 0 || !dark) && on === grey) return; dark = k; grey = on; shine(...now); }
// Baan door de wolken: onder het dek is het een grijze dag zonder zon, erboven schijnt ze volop. Alles wat je ziet zit aan dezelfde kant van het dek als de camera, dus een stand voor het hele beeld is genoeg.
export function through(up, w) { above = up; white = w; if (lid) U.uNight.value = lightNow(now[0]).night; if (ridge) U.uDust.value.set(...(up ? [0.85, 1.38, 2.6] : dusty)); /* op de besneeuwde rug stuift het wit */ shine(...now); }
export const isAbove = () => above;
function sides(L) {
  if (!lid) return L; if (above) return L.rain ? { ...LIGHTS.dag, expo: LIGHTS.dag.expo.map((v) => v * 0.95) } : L;
  const H = L.haze, g = (a, b) => { const m = H[0].map((v, i) => v * a + H[1][i] * b), l = (m[0] + m[1] + m[2]) / 3; return m.map((v, i) => lerp(v, l * [0.96, 1.0, 1.06][i], 0.7)); }; if (L.rain) return { ...L, haze: [H[0], H[1], [0.01, 0.01, 0.01], [0, 0, 0], 2.6, H[5]] };
  return { ...L, sunC: L.sunC.map((v, i) => v * [0.13, 0.16, 0.21][i]), amb: L.amb.map((v) => v * 0.74), power: L.power * 0.17, expo: [lerp(L.expo[0], L.expo[1], 0.12), lerp(L.expo[0], L.expo[1], 0.28)], haze: [g(0.44, 0.22), g(0.18, 0.40), H[2].map((v) => v * 0.05), [0, 0, 0], 1.5, H[5]] };
}
// Het licht van dit moment: van de tijd van de dag, de kant van het wolkendek en een orkaan
export const lightNow = (light, k = 0) => duller(sides(LIGHTS[light]), k);
export function duller(L, k) {
  if (!k) return L; const O = LIGHTS.onweer, dim = (a, b) => a.map((v, i) => lerp(v, Math.min(v, b[i]), k)), H = L.haze, h = O.haze;
  return { ...L, sunC: dim(L.sunC, O.sunC), amb: dim(L.amb, O.amb), power: lerp(L.power, Math.min(L.power, O.power), k), expo: L.night > 0.5 ? L.expo : L.expo.map((v, i) => lerp(v, O.expo[i] * 0.95, k)), haze: [dim(H[0], h[0]), dim(H[1], h[1]), dim(H[2], h[2]), dim(H[3], h[3]), H[4], lerp(H[5], L.night > 0.5 ? 0.10 : 0.40, k)] };
}
export function shine(light, f = 0) {
  now = [light, f]; const L0 = LIGHTS[lid && above ? upper(light) : light], clear = (peak || (lid && above)) && L0.night < 0.1, L = duller(clear ? { ...L0, dimmer: lid ? 0.62 : 1, haze: air ? [...air, 1, 1] : light !== 'avond' ? [[0.66, 0.70, 0.74], [0.52, 0.60, 0.70], [0.30, 0.24, 0.16], [0.5, 0.42, 0.30], 1, 1] : L0.haze } : sides(L0), dark), h = U.uHaze.value, [a, b, c, d, dens, storm] = L.haze, k = (1 + f * 2.6) * (L.dimmer ?? 1); U.uSunC.value.set(...L.sunC); U.uAmb.value.set(L.amb[0] + f * 1.0, L.amb[1] + f * 1.2, L.amb[2] + f * 1.6);
  h.set([sunDir.x, sunDir.y, sunDir.z, dens, ...a.map((v) => v * k), storm * k, ...b.map((v) => v * k), grey ? 1 : 0, ...c, air ? 1 : 0, ...d, lid ? (above ? 5 - lid : 0) : peak, ...white, ...(lid ? [lid, ridge.rise, above ? 1 : -1, 1 - (L.dimmer ?? 1)] : [0, 0, 0, 0])]);
}
// ---------- nevel met gloed richting de zon ----------
export const HAZE = /* glsl */ `
#ifndef HAZE_TINT
#define HAZE_TINT
uniform vec3 fogColor; uniform float fogNear,fogFar; uniform vec4 uHaze[8];
#endif
vec3 hazeColor(vec3 d){
  float s = max(dot(d, uHaze[0].xyz), 0.0);
  vec3 c = mix(uHaze[1].rgb, uHaze[2].rgb, clamp(-dot(d.xz, normalize(uHaze[0].xz))*0.6+0.35,0.0,1.0));
  vec3 o = c*fogColor + uHaze[3].rgb*pow(s,4.0) + uHaze[4].rgb*pow(s,32.0);
  if (fogNear > 0.001) o = uHaze[2].w > 0.5 ? mix(o, mix(vec3(0.36,0.41,0.44),vec3(0.52,0.57,0.59),0.4+0.4*d.y+0.2*s)*uHaze[1].w, fogNear) : mix(o, mix(vec3(0.40,0.215,0.105), vec3(0.68,0.400,0.215), 0.35+0.35*d.y+0.3*s)*fogColor*uHaze[1].w + vec3(1.0,0.56,0.22)*pow(s,5.0)*0.9*uHaze[1].w, fogNear); // in de zandstorm: bruin en gedempt, de zon een doffe vlek; in de orkaan grijs
  return mix(o, uHaze[5].rgb, uHaze[5].w); // midden in een wolk: alles wit
}
float cloudFog(float d){ return exp(-max(d-5.5,0.0)*0.13*uHaze[5].w); }
// Boven de wolken: ijle lucht die blauw eerder verstrooit dan rood (ingedikt, want de bergen staan dichterbij dan ze lijken), en een wit dek waar alles in verdwijnt
vec3 hazePeak(vec3 v, float camY){
  float d = length(v), y1 = camY+v.y, L = -uHaze[4].w, lo = min(camY,y1), part = abs(v.y) > 0.5 ? clamp((L-lo)/abs(v.y),0.0,1.0) : step(lo,L), cl = part*d*0.055*min(max(L-lo,0.0)*0.10,1.0);
  return 1.0-exp(-(max(d-30.0,0.0)*uHaze[0].w*mix(vec3(2.6e-4),vec3(1.7e-4,2.4e-4,4.0e-4),uHaze[3].w)+cl))*cloudFog(d);
}
float hazeAmount(vec3 v, float camY){
  if (uHaze[4].w != 0.0) return hazePeak(v,camY).g;
  float d = length(v); float dy = v.y;
  float k = 0.016; float a = exp(-max(camY,0.0)*k); float b = abs(dy) > 0.5 ? (1.0-exp(-clamp(dy*k,-3.0,20.0)))/(dy*k) : 1.0;
  float t = max(d-14.0,0.0)*0.0030*uHaze[0].w*a*b; if (fogNear > 0.001) t += fogNear*(uHaze[2].w > 0.5 ? 0.0038*max(d-fogFar-20.0,0.0) : 0.0135*max(d-fogFar-6.0,0.0) + 0.0022*max(d-14.0,0.0))*exp(-max(dy,0.0)*0.006);
  float o = 1.0-exp(-t)*cloudFog(d); if (uHaze[6].z < 0.0) { vec2 q = cameraPosition.xz+v.xz-uHaze[7].xy; float a = dot(q,uHaze[7].zw), y = uHaze[6].x+uHaze[6].y*(1.0-smoothstep(8.0,46.0,a))*smoothstep(-420.0,-260.0,a)*(1.0-smoothstep(110.0,230.0,abs(q.x*uHaze[7].w-q.y*uHaze[7].z))); o = max(o, smoothstep(y-10.0,y-1.0,camY+dy)); } return o; // onder het dek lost alles wat tot de wolken reikt daarin op, zie lid in flight.js
}`;
// ---------- echte spiegeling: volg de teruggekaatste straal door het vorige beeld ----------
// Geeft kleur en hoe zeker die is (0 = niets gevonden, dan geldt de geschilderde lucht).
export const MIRROR = /* glsl */ `
uniform highp sampler2D tMir; uniform mat4 uMirVP; uniform vec4 uMirror;
vec4 mirror(vec3 p, vec3 R){
  if (uMirror.x < 0.5) return vec4(0.0);
  float j = fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715)))), t0 = 0.0, t = (0.22+distance(p,cameraPosition)*0.012)*(0.75+0.5*j); bool hit = false, open = false; vec2 uv = vec2(0.0);
  for (int i=0;i<20;i++){ if (float(i) >= uMirror.y) break; vec4 q = uMirVP*vec4(p+R*t,1.0); open = false; if (q.w < 0.3) break; uv = q.xy/q.w*0.5+0.5; if (abs(uv.x-0.5) > 0.5 || abs(uv.y-0.5) > 0.5) break; open = true;
    float d = q.w-textureLod(tMir,uv,0.0).a; if (d > 0.0 && d < (t-t0)*1.4+0.5) { hit = true; break; } t0 = t; t *= uMirror.z; }
  if (hit) { for (int i=0;i<5;i++){ float m = (t0+t)*0.5; vec4 q = uMirVP*vec4(p+R*m,1.0); vec2 u = q.xy/q.w*0.5+0.5; if (q.w > textureLod(tMir,u,0.0).a) { t = m; uv = u; } else t0 = m; } }
  else if (!open || textureLod(tMir,uv,0.0).a < 90.0) return vec4(0.0); // niets geraakt en ook geen verte in beeld
  vec2 e = smoothstep(vec2(0.0),vec2(0.10,0.14),0.5-abs(uv-0.5)); vec2 h = 0.5/vec2(textureSize(tMir,0)); // vier punten gemiddeld, anders zie je blokjes
  return vec4(min((textureLod(tMir,uv+h,0.0).rgb+textureLod(tMir,uv-h,0.0).rgb+textureLod(tMir,uv+vec2(h.x,-h.y),0.0).rgb+textureLod(tMir,uv+vec2(-h.x,h.y),0.0).rgb)*0.25,vec3(9.0)), e.x*e.y);
}`;
// Licht van explosies en brandende wrakken. Overdag gaan de koplampen er bij het vertalen al uit (NOLAMPS), zodat ze dan niets kosten.
export const noLamps = () => (lit ? '' : '#define NOLAMPS\n');
export const FIRELIGHT = /* glsl */ `
uniform vec4 uFire[4]; uniform int uLampN; uniform vec4 uLamp[${LAMPS * 3}];
// Koplampen: twee bundels per wagen, breed en laag. Een ronde bundel (uLamp[1].w > 0) is het zoeklicht van de helikopter.
vec3 lampLight(vec3 p, vec3 n){ vec3 o = vec3(0.0);
  for (int i=0;i<${LAMPS};i++){ if (i >= uLampN) break; vec4 a = uLamp[i*3], D = uLamp[i*3+1], R = uLamp[i*3+2]; vec3 l = p-a.xyz; float z = dot(l,D.xyz); if (z < 0.0 || z > 110.0) continue;
    float x = dot(l,R.xyz), y = dot(l,cross(D.xyz,R.xyz)), f = 1.0-z/110.0, nl = 0.30+0.70*max(-dot(n,l)*inversesqrt(dot(l,l)+0.01),0.0); if (D.w > 0.0) { o += vec3(0.80,0.90,1.0)*a.w*nl*f*(1.0-smoothstep(0.70,1.0,length(vec2(x,y))/(z*D.w+0.2))); continue; }
    x = (abs(x)-R.w)/(z+0.6); y = y/(z+0.6)+0.055; float b = (0.72*exp(-x*x*22.0)+0.28*exp(-x*x*3.2))*exp(-y*y*(y > 0.0 ? 60.0 : 9.0)); o += vec3(1.0,0.84,0.62)*a.w*b*nl*f*f*z/((z+4.0)*(1.0+z*z*0.0022)); }
  return o; }
#ifdef NOLAMPS
vec3 fireLight(vec3 p, vec3 n){ vec3 o = vec3(0.0); if (uFire[0].w <= 0.0) return o;
#else
vec3 fireLight(vec3 p, vec3 n){ vec3 o = uLampN > 0 ? lampLight(p,n) : vec3(0.0); if (uFire[0].w <= 0.0) return o;
#endif
  for (int i=0;i<4;i++){ vec3 l = uFire[i].xyz-p; float d = dot(l,l); if (uFire[i].w <= 0.0 || d > 3600.0) continue; float w = 1.0-d/3600.0; o += mix(vec3(1.0,0.30,0.055),vec3(1.0,0.56,0.22),clamp(uFire[i].w/260.0,0.0,1.0))*uFire[i].w*(0.18+0.82*max(dot(n,l)*inversesqrt(d+0.01),0.0))*w*w/(5.0+d); }
  return o; }`;
// Ook materialen die hier niet worden aangepast kennen de nevel. Een Float32Array wordt niet gekopieerd, dus ze delen allemaal dezelfde waarden.
for (const l of Object.values(THREE.ShaderLib)) if (l.uniforms?.fogColor) l.uniforms.uHaze = U.uHaze;
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogV;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFogV = (vec4(mvPosition.xyz,0.0)*viewMatrix).xyz;\n#endif';
THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\nvarying vec3 vFogV;\n' + HAZE + '\n#endif';
THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\ngl_FragColor.rgb = mix(gl_FragColor.rgb, hazeColor(normalize(vFogV))*gl_FragColor.a, uHaze[4].w != 0.0 ? hazePeak(vFogV, cameraPosition.y) : vec3(hazeAmount(vFogV, cameraPosition.y)));\n#endif';

// Schaduw loopt aan de rand van de schaduwkaart zacht weg, in plaats van afgesneden te worden.
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace('return mix( 1.0, shadow, shadowIntensity );', 'vec2 rim = abs(shadowCoord.xy-0.5); return mix( 1.0, shadow, shadowIntensity*(1.0-smoothstep(0.41,0.495,max(rim.x,rim.y))) );');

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
// Gelaagde zandsteen: banken van wisselende dikte, met verticale breuken en uitgesleten voegen.
function cliffTex(n) {
  const r = rng(31), wa = tileFbm(n, 3, 5, r), wb = tileFbm(n, 4, 5, r), fine = tileFbm(n, 14, 5, r, true), g = tileFbm(n, 24, 3, r), h = new Float32Array(n * n), beds = [];
  for (let y = 0; y < 0.97;) { const t = 0.03 + r() * r() * 0.17, k = 2 + ((r() * 7) | 0), J = Array.from({ length: k }, (_, i) => (i + 0.15 + r() * 0.7) / k); beds.push({ y0: y, y1: Math.min(1, y + t), out: r(), J, B: J.map(() => r()), deep: r() }); y += t; } beds[beds.length - 1].y1 = 1;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = y * n + x; let v = y / n + (wa[o] - 0.5) * 0.10 + (fine[o] - 0.5) * 0.012, u = x / n + (wb[o] - 0.5) * 0.16; v -= Math.floor(v); u -= Math.floor(u);
    const b = beds.find((q) => v < q.y1) || beds[0], t = (v - b.y0) / (b.y1 - b.y0), e = Math.min(v - b.y0, b.y1 - v); let j = 0, dj = 9; b.J.forEach((p, i) => { let d = Math.abs(u - p); d = Math.min(d, 1 - d); if (d < dj) dj = d; if (u > p) j = i + 1; });
    const joint = b.deep > 0.35 ? clamp(dj * 60) * 0.7 + 0.3 : 1, seam = clamp(e * 70) * 0.6 + 0.4;
    h[o] = clamp((0.30 + b.out * 0.28 + b.B[j % b.J.length] * 0.16 + t * 0.10) * Math.min(joint, seam) + (fine[o] - 0.5) * 0.46 + (g[o] - 0.5) * 0.12 + 0.06);
  }
  return packTex(n, h, g, 2.4);
}
// Rijsporen: links-rechts is 16 meter dwars op de baan, op en neer verlopen ze langzaam. r = helling dwars, g = opgeworpen gruis, b = aangereden, a = fijne strepen.
function trackTex() {
  const w = 512, n = 128, r = rng(47), d = new Uint8Array(w * n * 4), h = new Float32Array(w * n), B = new Float32Array(w * n), G = new Float32Array(w * n), F = new Float32Array(w * n), M = w / 16;
  const wave = () => { const a = [1, 2, 3].map((k) => [k, r() * 6.28, r() / k]); return (v) => a.reduce((s, [k, t, m]) => s + Math.sin(v * k * 6.283 + t) * m, 0); };
  for (let q = 0; q < 17; q++) { // stelletjes van twee banden
    const c = (q + r()) / 17 * w, half = (0.75 + r() * 0.35) * M, wd = (0.13 + r() * 0.12) * M, go = wave(), on = wave(), deep = 0.45 + r() * 0.55;
    for (let y = 0; y < n; y++) { const k = clamp(0.45 + on(y / n) * 0.85) * deep; if (k > 0.02) for (const s of [-1, 1]) { const m = c + s * half + go(y / n) * 0.32 * M; for (let x = Math.floor(m - wd * 3); x <= m + wd * 3; x++) {
      const t = Math.abs(x - m) / wd, o = y * w + ((x + w * 2) % w), pit = 1 - smooth(0.75, 1.15, t), rim = smooth(0.9, 1.35, t) * (1 - smooth(1.5, 2.8, t));
      h[o] += (rim * 0.45 - pit) * k * (1 - B[o] * 0.6); B[o] = Math.max(B[o] * (1 - rim * k * 0.7), pit * k); G[o] = Math.max(G[o] * (1 - pit * k), rim * k); F[o] = Math.max(F[o], pit * k * (0.5 + 0.5 * Math.sin((x - m) * 6.283 / (0.085 * M)))); } } }
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < w; x++) { const o = y * w + x, s = h[y * w + (x + 1) % w] - h[y * w + (x + w - 1) % w]; d[o * 4] = clamp(0.5 + s * 0.5) * 255; d[o * 4 + 1] = G[o] * 255; d[o * 4 + 2] = B[o] * 255; d[o * 4 + 3] = F[o] * 255; }
  const t = new THREE.DataTexture(d, w, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
export function makeTextures(n) {
  U.tCliff.value = cliffTex(n); const r = rng(9);
  { const a = tileFbm(n, 4, 6, r, true), [f1, f2] = tileCells(n, 7, r), g = tileFbm(n, 16, 4, r), h = new Float32Array(n * n); for (let i = 0; i < h.length; i++) h[i] = clamp(a[i] * 0.62 + clamp((f2[i] - f1[i]) * 2.2) * 0.26 + g[i] * 0.16 - 0.05); U.tRock.value = packTex(n, h, g, 3.2); }
  { // zand met losse stenen: hoekig, van gruis tot vuist, op willekeurige plekken en in groepjes. a = steen, met zijn eigen toon
    const a = tileFbm(n, 5, 6, r), gr = tileFbm(n, 48, 2, r), h = new Float32Array(n * n), p = new Float32Array(n * n), k = n / 512;
    for (let i = 0; i < h.length; i++) h[i] = 0.10 + a[i] * 0.62 + (gr[i] - 0.5) * 0.20;
    for (let q = 0; q < 2600; q++) {
      const x = r() * n, y = r() * n, R = Math.min(17, 1.5 / Math.pow(r() + 0.004, 0.52)) * k, at = a[(y | 0) * n + (x | 0)]; if (r() > smooth(0.62, 0.36, at) + 0.10) continue;
      const m = 5 + ((r() * 3) | 0), t0 = r() * 6.28, F = Array.from({ length: m }, (_, i) => { const t = t0 + (i + r() * 0.7) / m * 6.28; return [Math.cos(t), Math.sin(t), R * (0.62 + r() * 0.38)]; }), sx = (r() - 0.5) * 0.5, sy = (r() - 0.5) * 0.5, up = 0.07 + 0.012 * R / k, tone = 0.45 + r() * 0.55, L = Math.ceil(R * 1.4), base = h[(y | 0) * n + (x | 0)];
      for (let v = -L; v <= L; v++) for (let u = -L; u <= L; u++) {
        let d = 99; for (const [c, s, w] of F) d = Math.min(d, w - u * c - v * s); if (d <= -1) continue;
        const o = ((Math.floor(y) + v + n) % n) * n + ((Math.floor(x) + u + n) % n), c = clamp(d + 1), top = base + up * Math.min(1, 0.45 + d / (R * 0.45)) * (1 + (sx * u + sy * v) / R);
        if (d < 0) { h[o] = Math.max(h[o] - 0.05 * c, h[o] * (1 - c) + top * c - 0.05); p[o] = Math.max(p[o], 0.25 * c * tone); } else { h[o] = Math.max(h[o], top); p[o] = tone; }
      }
    }
    U.tSand.value = packTex(n, h, p, 3.0); }
  U.tTrack.value = trackTex();
}
// De modderkaart voor het beeld, over een paar meter uitgesmeerd. Bij een plas springt de echte kaart namelijk in een stap van droog naar nat; het rijden rekent met die echte kaart.
function soften(A) {
  for (const s of [1, W, 1, W]) { const O = A.slice(), e = s === 1 ? 2 : 2 * W; for (let o = e; o < A.length - e; o++) if (A[o] || A[o - 2 * s] || A[o + 2 * s]) O[o] = (A[o - 2 * s] + A[o - s] + A[o] + A[o + s] + A[o + 2 * s]) / 5; A = O; }
  return A;
}
let states = null; // op een baan die verandert: [kaarten van ervoor, kaarten van erna]
export function bakeTextures(world) {
  const soft = LIGHTS[world.light].soft, wet = soften(world.mud), seen = world.seen || world, sh = world.shift; // seen: onder een brug zie je de geul, de auto's voelen het dek
  const mk = (a, f, ty, n = W) => { const t = new THREE.DataTexture(a, n, n, f, ty); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  const maps = (H, edge, side, sun, ao) => { const d = new Uint8Array(W * W * 4), hgt = new Uint16Array(W * W * 4), half = THREE.DataUtils.toHalfFloat; // hoogte, soort ondergrond, plek dwars op de baan, afstand tot de rand
    for (let o = 0; o < W * W; o++) {
      d[o * 4] = (sun[o] + (1 - sun[o]) * soft) * 255; d[o * 4 + 1] = ao[o] * 255; d[o * 4 + 2] = wet[o] * 255; d[o * 4 + 3] = clamp((edge[o] + 16) / 40) * 255; hgt[o * 4] = half(H[o]); hgt[o * 4 + 1] = half(seen.kind[o]); hgt[o * 4 + 2] = half(clamp(side[o], -60, 60)); hgt[o * 4 + 3] = half(Math.min(60, edge[o]));
    }
    return [mk(d, THREE.RGBAFormat, THREE.UnsignedByteType), mk(hgt, THREE.RGBAFormat, THREE.HalfFloatType)]; };
  for (const k of ['tBake', 'tGround', 'tSoil', 'tSoilIx', 'tSpring']) { U[k].value?.dispose(); U[k].value = null; } for (const t of states?.flat() || []) t.dispose();
  states = sh ? [maps(sh.H, sh.edge0, sh.side0, world.sun, world.ao), maps(sh.after, sh.edge1, sh.side1, sh.sun, sh.ao)] : null; [U.tBake.value, U.tGround.value] = states ? states[0] : maps(seen.H, world.edge, world.side, world.sun, world.ao);
  if (world.track.look.spring) U.tSpring.value = mk(springMap(world), THREE.RGBAFormat, THREE.UnsignedByteType, SN);
  // modderlaag: alle tegels in een plaat, plus een kleine kaart die zegt welke tegel waar ligt
  const s = world.soil, ix = new Uint8Array(s.n * s.n * 4); s.index.forEach((k, o) => { if (k < 0) return; const [x, y] = s.slot(k); ix[o * 4] = x / S; ix[o * 4 + 1] = y / S; ix[o * 4 + 2] = 255; });
  U.tSoil.value = new THREE.DataTexture(s.px, s.w, s.hgt); U.tSoil.value.magFilter = U.tSoil.value.minFilter = THREE.LinearFilter; U.tSoil.value.needsUpdate = true; soilV = s.version;
  U.tSoilIx.value = new THREE.DataTexture(ix, s.n, s.n); U.tSoilIx.value.needsUpdate = true;
}
let soilV = 0;
// Na de klap de andere kaarten laten zien. Gebeurt achter de stoom, als de meeste grond al gezakt is
export function showState(after) { if (states) [U.tBake.value, U.tGround.value] = states[after ? 1 : 0]; }
export const upload = (renderer) => { for (const t of states?.flat() || []) renderer.initTexture(t); }; // alvast naar de grafische chip, zodat het wisselen niet hapert

// ---------- hete bronnen ----------
// Kleurkaart van twee meter per punt: rood = hoe dicht bij heet water (1 = erin), groen = kalk, blauw = bodem van het meer. De kleuren zelf staan in SPRING.
const SN = 512;
function springMap(world) {
  const a = new Uint8Array(SN * SN * 4), sh = world.shift, T = world.track;
  for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) {
    const x = ((i + 0.5) / SN) * HALF * 2 - HALF, z = ((j + 0.5) / SN) * HALF * 2 - HALF, o = (j * SN + i) * 4, n = fbm(x * 0.06 + 3, z * 0.06, 3) - 0.5; let heat = 0, lime = 0, bed = 0;
    for (const g of world.geysers?.list || []) { const d = Math.hypot(x - g.x, z - g.z); lime = Math.max(lime, 0.85 * smooth(95, 30, d * (1 + n * 0.9))); /* rond een geiser ligt alles onder een korst van kalk */ if (d > g.r * 9) continue; heat = Math.max(heat, smooth(g.r * 6.4, g.r * 1.2, d * (1 + n * 0.9))); lime = Math.max(lime, smooth(g.r * 8.5, g.r * 4, d * (1 + n))); }
    for (const [X, Z, r] of T.terras || []) { const d = Math.hypot(x - X, z - Z) / r; if (d < 1.3) lime = Math.max(lime, smooth(1.12, 0.82, d + n * 0.5)); }
    for (const f of world.fords) { const d = Math.hypot(x - f.x, z - f.z); if (d < 34) heat = Math.max(heat, 0.8 * smooth(30, 12, d * (1 + n))); }
    if (sh) { const q = sh.at(x, z); heat = Math.max(heat, smooth(1.34, 0.97, q + n * 0.06)); bed = smooth(1.03, 0.94, q); lime = Math.max(lime, 0.75 * smooth(1.5, 1.2, q)); }
    a[o] = heat * 255; a[o + 1] = lime * 255; a[o + 2] = bed * 255; a[o + 3] = 255;
  } return a;
}
const SPRING = /* glsl */ `{ vec4 sp = texture2D(tSpring,(vWP.xz+HALFW)/(2.0*HALFW)); if (sp.r+sp.g > 0.01) {
  float n1 = texture2D(tRock,vWP.xz*0.043).b-0.5, n2 = texture2D(tSand,vWP.xz*0.19).b-0.5, up = smoothstep(0.55,0.85,vWN.y), road = smoothstep(1.0,-4.0,bake.a*40.0-16.0), lum = 0.72+0.75*dot(diffuseColor.rgb,vec3(0.6)), h = clamp(sp.r+n1*0.26+n2*0.10,0.0,1.0)*step(0.01,sp.r), crust = clamp(sp.g+n1*0.7+n2*0.3,0.0,1.0);
  // kalk: wit, met roestige strepen waar het water langs de trappen loopt
  vec3 lime = mix(vec3(0.72,0.72,0.69), vec3(0.50,0.29,0.13), (1.0-up)*smoothstep(-0.10,0.22,n1+n2*0.5)*0.75)*lum; diffuseColor.rgb = mix(diffuseColor.rgb, lime, smoothstep(0.25,0.75,crust)*(1.0-0.42*road)*(0.45+0.55*up));
  // banden van bacterien rond heet water: roest, oranje, geel, wit
  vec3 c = mix(vec3(0.30,0.105,0.030), vec3(0.62,0.215,0.030), smoothstep(0.16,0.42,h)); c = mix(c, vec3(0.70,0.47,0.075), smoothstep(0.42,0.62,h)); c = mix(c, vec3(0.66,0.68,0.50), smoothstep(0.66,0.84,h));
  float al = smoothstep(0.08,0.26,h)*(1.0-0.55*road)*(1.0-sp.b); diffuseColor.rgb = mix(diffuseColor.rgb, c*lum, al*0.88);
  // bodem van het meer: bleek, met groenblauwe natte plekken en gele randen
  float wet = smoothstep(0.02,-0.16,n1+n2*0.35)*sp.b; vec3 b = mix(vec3(0.37,0.335,0.27), vec3(0.50,0.33,0.10), smoothstep(0.05,0.0,abs(n1+n2*0.35-0.05))*0.7); b = mix(b, vec3(0.07,0.25,0.26), wet*0.85); diffuseColor.rgb = mix(diffuseColor.rgb, b*lum, sp.b*(1.0-0.62*road));
  // plat en vol water: blauwe badjes op de kalktrappen
  float pool = smoothstep(0.965,0.992,vWN.y)*smoothstep(0.55,0.85,crust)*(1.0-road)*smoothstep(0.10,-0.06,n1)*(1.0-sp.b); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.10,0.42,0.50)*(0.8+0.5*lum), pool*0.85);
  float shine = max(pool, wet*(1.0-road*0.6)*0.7); if (shine > 0.02) { newN = normalize(mix(newN,vec3(n2*0.06,1.0,n1*0.06),shine*0.9)); vec3 V = normalize(vWP-cameraPosition), R = reflect(V,newN); R.y = max(R.y,0.03); extra += textureLod(tSky,vec2(atan(R.z,R.x)/6.2831853+0.5,asin(R.y)/3.14159265+0.5),3.0).rgb*shine*(0.04+0.6*pow(1.0-max(dot(-V,newN),0.0),5.0))*bake.g; }
} }`.replaceAll('HALFW', HALF.toFixed(1));
// Nieuwe sporen naar de grafische chip: alleen de rechthoekjes die veranderd zijn, hooguit max per beeld.
export function flushSoil(renderer, soil, x, z, max) {
  const t = U.tSoil.value; if (soil.version !== soilV) { soilV = soil.version; t.needsUpdate = true; return; }
  const h = renderer.properties.get(t).__webglTexture; if (!h || !soil.dirty.size) return; const gl = renderer.getContext(), st = renderer.state; st.bindTexture(gl.TEXTURE_2D, h);
  st.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); st.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); st.pixelStorei(gl.UNPACK_ALIGNMENT, 4); st.pixelStorei(gl.UNPACK_ROW_LENGTH, soil.w);
  soil.changes(x, z, max, (X, Y, w, hh) => { st.pixelStorei(gl.UNPACK_SKIP_PIXELS, X); st.pixelStorei(gl.UNPACK_SKIP_ROWS, Y); gl.texSubImage2D(gl.TEXTURE_2D, 0, X, Y, w, hh, gl.RGBA, gl.UNSIGNED_BYTE, soil.px); });
  st.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); st.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); st.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
}
// Lage frequenties een keer voormengen op de grafische chip: scheelt vier textuurstappen per pixel.
let mixRt = null;
export function bakeMix(renderer) {
  const rt = new THREE.WebGLRenderTarget(W, W, { depthBuffer: false }), sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, uniforms: U, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.0,1.0); }', fragmentShader: `varying vec2 v; uniform sampler2D tRock,tSand,tGround; void main(){ vec2 p=(v*${W.toFixed(1)}-0.5)*${CELL.toFixed(6)}-${HALF.toFixed(1)}; float y=texture2D(tGround,v).r; float a=textureLod(tRock,p*0.011,0.0).b, b=textureLod(tSand,p*0.031,1.0).b, c=textureLod(tSand,p*0.021+0.11,1.0).b, d=smoothstep(0.52,0.72,textureLod(tRock,vec2(p.x+p.y,y*0.12)*0.028,1.0).b); gl_FragColor=vec4(a,b,c,d); }` })); q.frustumCulled = false; sc.add(q);
  renderer.setRenderTarget(rt); renderer.render(sc, cam); renderer.setRenderTarget(null); q.geometry.dispose(); q.material.dispose(); mixRt?.dispose(); mixRt = rt; U.tMix.value = rt.texture;
}
export const BAKE_UV = `vec2 bakeUv(vec2 p){ return ((p+${HALF.toFixed(1)})/${CELL.toFixed(6)}+0.5)/${W.toFixed(1)}; }`;

// Wagens in de schaduw: minder weerspiegeling van de lucht, want daar staan wanden voor. Gebeurt voordat de echte spiegelingen (mirror) erbij komen.
// Het strooilicht wordt verdeeld als op de grond (patchFast): minder open lucht, en weerkaatst licht ook van boven. Anders zijn vooral de zijkanten te licht
const SHADED = /* glsl */ `{ float skyR = smoothstep(-0.15,0.75,reflect(normalize(vWP-cameraPosition), inverseTransformDirection(normal, viewMatrix)).y);
  #ifdef USE_ENVMAP
  iblIrradiance *= mix(0.80,1.0,bake.r); radiance *= mix(mix(0.16,0.50,skyR),1.0,bake.r);
  #ifdef USE_CLEARCOAT
  clearcoatRadiance *= mix(mix(0.16,0.50,skyR),1.0,bake.r);
  #endif
  #endif
}`;
// Voegt gebakken zon en schaduw toe aan een standaardmateriaal, plus eigen kleur/ruwheid/normaal-code.
// term = hoort bij een wagen. De schaduw van een rotswand trekt dan schuin over de carrosserie (onder eerder donker dan het dak), en in de schaduw
// spiegelt laag bij de horizon donkere rots in plaats van heldere lucht.
export function patch(mat, { pars = '', color = '', rough = '', normal = '', vpars = '', vert = '', vnorm = '', term = false, baked = true, key = '', uniforms = {}, metal = '', coat = '', shine = '' } = {}) {
  const no = noLamps(), real = realDefs(), rk = realKey();
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime; varying vec3 vWP; varying vec3 vWN; varying vec3 vLP;\n${term ? 'uniform vec2 uLean; varying vec2 vSunP;' : ''}\n${vpars}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${vnorm}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvLP = position;\n${vert}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wq = vec4(transformed,1.0); vec3 wn = objectNormal;
        #ifdef USE_INSTANCING
          wq = instanceMatrix*wq; wn = mat3(instanceMatrix)*wn;
        #endif
        vWP = (modelMatrix*wq).xyz; vWN = mat3(modelMatrix)*wn;
        ${term ? `vec4 wo = vec4(0.0,0.0,0.0,1.0);
        #ifdef USE_INSTANCING
          wo = instanceMatrix*wo;
        #endif
        vSunP = vWP.xz-uLean*clamp(vWP.y-(modelMatrix*wo).y+0.5,0.0,4.0);` : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${term ? 'varying vec2 vSunP;' : ''}\nuniform float uTime; uniform sampler2D tBake,tRock,tSand,tGround; uniform vec3 uSun,uDust,uAmb; uniform float uSnow,uRain,uNight; varying vec3 vWP; varying vec3 vWN; varying vec3 vLP;\n${BAKE_UV}\n${real}${no}${FIRELIGHT}\n${shine ? MIRROR : ''}\n${pars}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nvec4 bake = texture2D(tBake, bakeUv(vWP.xz)); ${term ? 'bake.r = texture2D(tBake, bakeUv(vSunP)).r;' : ''} vec3 newN = normalize(vWN); float newR = roughness; float wetness = 0.0, occ = 1.0;\n${color}`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = newR;\n${rough}`)
      .replace('#include <normal_fragment_maps>', normal ? `#include <normal_fragment_maps>\n${normal}` : '#include <normal_fragment_maps>')
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>\n${baked ? 'reflectedLight.directDiffuse*=bake.r; reflectedLight.directSpecular*=bake.r;\n#ifdef USE_CLEARCOAT\nclearcoatSpecularDirect*=bake.r; /* ook de laklaag glimt alleen waar de zon komt */\n#endif\n' : ''}${term ? 'float tm = smoothstep(0.0,0.20,dot(normalize(vWN),uSun)); reflectedLight.directDiffuse*=tm; reflectedLight.directSpecular*=tm;' : ''}`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${baked ? 'float aoB=bake.g*occ; reflectedLight.indirectDiffuse*=aoB; reflectedLight.indirectSpecular*=mix(aoB,1.0,0.25)*(0.35+0.65*max(bake.r,wetness));\nreflectedLight.indirectDiffuse += diffuseColor.rgb*' + (bounced ? `bounceAt(vWP.xz)*(1.0-0.55*newN.y${term ? '*bake.r' : ''})` : 'vec3(0.17,0.075,0.03)*uAmb*(1.0-bake.r)') + '*aoB;\n#ifdef USE_CLEARCOAT\nclearcoatSpecularIndirect*=aoB;\n#endif' : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <aomap_fragment>', '#include <aomap_fragment>\ntotalEmissiveRadiance += fireLight(vWP,normalize(vWN))*(diffuseColor.rgb*0.8+0.05*(1.0-newR));').replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n${term ? SHADED : ''}\n${shine}`);
    if (metal) s.fragmentShader = s.fragmentShader.replace('#include <metalnessmap_fragment>', metal);
    if (coat) s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${coat}`);
  };
  mat.customProgramCacheKey = () => key + no + rk; return mat;
}


// Omgevingslicht van de lucht, vooraf uitgeintegreerd (bolharmonischen, eerste orde). Vervangt per pixel een dure omgevingskaart.
const AMBIENT = /* glsl */ `
uniform vec3 uAmb,uSunC;
vec3 skyLight(vec3 n){ return uAmb*max(vec3(1.018,0.862,0.865) + vec3(0.217,0.151,0.087)*n.x + vec3(0.077,0.243,0.414)*n.y + vec3(0.102,0.071,0.037)*n.z, 0.0); }`;
// Regen: alles wordt donkerder en gaat glimmen, plassen spiegelen en krijgen kringen van de druppels.
const RINGS = /* glsl */ `
vec2 rings(vec2 p){ vec2 o = vec2(0.0); for (int k=0;k<2;k++){ vec2 q = p*(1.3+0.8*float(k))+float(k)*7.3, c = floor(q), f = q-c-0.5; float h = fract(sin(dot(c,vec2(127.1,311.7)))*43758.5453), t = fract(uTime*1.4+h); vec2 d = f-(vec2(h,fract(h*57.0))-0.5)*0.5; float r = length(d), e = r-t*0.42; o += d/(r+0.01)*sin(e*46.0)*smoothstep(0.08,0.0,abs(e))*(1.0-t); } return o; }`;
const WETNESS = /* glsl */ `{
  vec3 wV = vWP-cameraPosition; float wd = length(wV), wu = smoothstep(-0.3,0.7,vWN.y); wV /= wd; diffuseColor.rgb *= mix(1.0,0.50,wu); diffuseColor.rgb *= 1.0-0.55*puddle;
  vec2 rp = puddle > 0.05 && wd < 45.0 ? rings(vWP.xz)*0.10*(1.0-wd/45.0) : vec2(0.0); newN = normalize(mix(newN, vec3(rp.x,1.0,rp.y), puddle)); vec3 R = reflect(wV,newN); R.y = max(R.y,0.02);
  float fr = 0.03+0.97*pow(1.0-max(dot(-wV,newN),0.0),5.0); vec3 sk = textureLod(tSky, vec2(atan(R.z,R.x)/6.2831853+0.5, asin(R.y)/3.14159265+0.5), mix(5.0,1.0,puddle)).rgb*bake.g; if (puddle > 0.15 && wd < 90.0) { vec4 mi = mirror(vWP, R); sk = mix(sk, mi.rgb, mi.a*puddle); }
  extra += sk*fr*mix(0.40*wu,0.95,puddle); }`;
// Goedkoop materiaal voor alles wat geen lak is: diffuus zonlicht x gebakken zon, plus omgevingslicht.
// Oude sneeuw op de bergbaan: hoe hoger, hoe meer, alleen waar het niet te steil is en niet op de weg
const FIRN = /* glsl */ `{ float up = normalize(vWN).y*0.55+newN.y*0.45, n1 = texture2D(tRock,vWP.xz*0.017+0.2).b, n2 = texture2D(tSand,vWP.xz*0.11).b, e = bake.a*40.0-16.0;
  float k = smoothstep(0.66,0.80,up+(n2-0.5)*0.16)*smoothstep(0.50,0.57,n1*0.72+n2*0.28+clamp((vWP.y-46.0)*0.0065,-0.16,0.16))*smoothstep(1.5,5.0,e+(n2-0.5)*6.0)*(1.0-smoothstep(0.02,0.2,bake.b));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74,0.79,0.87)*(0.86+0.24*n2), k); newN = normalize(mix(newN, normalize(vWN)+vec3(n1-0.5,0.0,n2-0.5)*0.25, k)); }`;
// Op de bergrug boven de wolken is de grond kaal en grijs, in het dal groener
const FIRN_LID = 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.98,1.0,1.06)*dot(diffuseColor.rgb,vec3(0.33,0.45,0.22))*0.92, smoothstep(44.0,60.0,vWP.y)*0.9);\n{ float e = bake.a*40.0-16.0+(texture2D(tRock,vWP.xz*0.06).b-0.5)*1.8; diffuseColor.rgb *= mix(vec3(0.60,0.66,0.56),vec3(1.16,1.10,1.00),1.0-smoothstep(-0.9,0.5,e)); } // de weg is lichter dan de berm, met een duidelijke rand\n';
export function patchFast(mat, { tone = false, pars = '', color = '', vpars = '', vert = '', vary = '', uniforms = {}, key = '', normal = true } = {}) {
  const snow = U.uSnow.value > 0, lava = U.uLava.value > 0, sea = U.uSea.value.w > 0, high = (peak > 0 || !!ridge) && tone, hot = U.uSpring.value > 0 && tone, rain = !snow && U.uRain.value > 0, no = noLamps(), real = realDefs(), rk = realKey(); // sneeuw is een eigen versie van de shader, zodat de andere banen er niets van merken
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, uniforms); vpars += vary; pars = vary + pars; vary = '';
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime; varying vec3 vWP; varying vec3 vWN; varying vec3 vLP;\n${vpars}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvLP = position;\n${vert}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wq = vec4(transformed,1.0); vec3 wn = objectNormal;
        #ifdef USE_INSTANCING
          wq = instanceMatrix*wq; wn = mat3(instanceMatrix)*wn;
        #endif
        vWP = (modelMatrix*wq).xyz; vWN = mat3(modelMatrix)*wn;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${snow ? '#define SNOW' : ''}\n${rain ? '#define RAIN' : ''}\n${lava ? '#define LAVA' : ''}\n${sea ? `#define COAST\n#define RUNT ${RUN.toFixed(3)}\n#define UPT ${UP.toFixed(3)}\n${SURF}` : ''}\n${real}\nuniform float uTime; uniform sampler2D tBake,tRock,tSand,tCliff,tGround,tTrack,tMix,tSky,tSoil,tSoilIx; uniform vec3 uSun,uDust; uniform float uLush; uniform vec4 uTone; vec3 groundTone(vec3 c, float mud){ float l=dot(c,vec3(0.35,0.5,0.15)); return mix(c,uTone.rgb*(l/(l+0.2))*mix(vec3(1.0),vec3(0.40,0.36,0.33),mud),uTone.a); } varying vec3 vWP; varying vec3 vWN; varying vec3 vLP;\n${BAKE_UV}\n${AMBIENT}\n${no}${FIRELIGHT}\n${MIRROR}\n${rain ? RINGS : ''}\nuniform float uNight,uRain;\n${hot ? 'uniform sampler2D tSpring;' : ''}\n${pars}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nvec4 bake = texture2D(tBake, bakeUv(vWP.xz)); vec3 newN = normalize(vWN); vec3 extra = vec3(0.0); float puddle = 0.0;\n${color}\n${tone ? 'diffuseColor.rgb *= 1.0+(1.0-bake.r)*clamp(dot(newN-normalize(vWN),vec3(uSun.x,0.0,uSun.z))*0.9,-0.45,0.5); /* ook schaduw krijgt licht van een kant, zo blijft er structuur */ diffuseColor.rgb = groundTone(diffuseColor.rgb, smoothstep(0.25,0.7,bake.b));' : ''}\n${hot ? SPRING : ''}\n${high ? (ridge ? FIRN_LID : '') + FIRN.replace(ridge ? 'smoothstep(1.5,5.0,e+(n2-0.5)*6.0)' : '\0', 'smoothstep(mix(1.5,-0.5,smoothstep(54.0,66.0,vWP.y)),mix(5.0,0.9,smoothstep(54.0,66.0,vWP.y)),e+(n2-0.5)*6.0)*smoothstep(0.55,0.75,abs(normalize(cross(dFdx(vWP),dFdy(vWP))).y))') : ''}\n${rain ? WETNESS : sea ? 'diffuseColor.rgb *= 1.0-0.45*uRain*smoothstep(-0.3,0.7,vWN.y); extra += hazeColor(vec3(0.0,1.0,0.0))*uRain*0.05*smoothstep(0.3,0.9,vWN.y)*bake.g; // nat van de orkaan' : ''}`)
      .replace('#include <normal_fragment_maps>', normal ? 'normal = normalize((viewMatrix*vec4(newN,0.0)).xyz);' : 'newN = normalize((vec4(normal,0.0)*viewMatrix).xyz);')
      .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\nreflectedLight.directDiffuse *= bake.r;')
      .replace('#include <lights_fragment_maps>', '').replace('#include <aomap_fragment>', `${snow ? `reflectedLight.indirectDiffuse = diffuseColor.rgb*(skyLight(newN)*vec3(0.27,0.39,0.56) + ${bounced ? 'bounceAt(vWP.xz)*0.45' : 'vec3(0.07,0.12,0.19)*uAmb*(1.0-bake.r)'})*mix(1.0,bake.g,0.85); totalEmissiveRadiance += extra+fireLight(vWP,newN)*diffuseColor.rgb*0.75; //` : ''}reflectedLight.indirectDiffuse = diffuseColor.rgb*(skyLight(newN)*0.35 + ${bounced ? 'bounceAt(vWP.xz)+uLush*vec3(0.10,0.125,0.065)*uAmb*(1.0-bake.r)' : 'mix(vec3(0.26,0.145,0.075)*uDust, vec3(0.20,0.25,0.13), uLush)*uAmb*(1.0-bake.r)'})*bake.g; totalEmissiveRadiance += extra+fireLight(vWP,newN)*diffuseColor.rgb;`);
  };
  mat.customProgramCacheKey = () => (snow ? 'fs' : rain ? 'fr' : 'f') + (lava ? 'l' : '') + (sea ? 's' : '') + (high ? 'h' : '') + (hot ? 'w' : '') + key + no + rk; return mat;
}

const STRATA = /* glsl */ `
vec3 strata(float y){
  float t = fract(y*0.043); float u = fract(y*0.171+0.3); float w = fract(y*0.53);
  vec3 c = mix(vec3(0.36,0.135,0.070), vec3(0.55,0.265,0.140), smoothstep(0.10,0.50,t));
  c = mix(c, vec3(0.70,0.47,0.31), smoothstep(0.70,0.73,t)*(1.0-smoothstep(0.88,0.90,t)));
  c *= 0.74+0.40*smoothstep(0.2,0.34,u)*(1.0-smoothstep(0.80,0.88,u));
  c *= 0.86+0.20*smoothstep(0.42,0.5,w)*(1.0-smoothstep(0.93,1.0,w));
  return c;
}`;
// Foto's lezen, zie textures.js. De hellingen van de uv gaan mee, zodat een foto alleen gelezen hoeft te worden waar hij te zien is.
const PHOTO = /* glsl */ `
vec3 matC = vec3(1.0); // kleurvariatie van de foto onder modder
float hid = 0.0; // hid = 1: hier ligt de weg er helemaal overheen, dus het zand eronder hoeft niet
#ifdef PHOTO
uniform sampler2D tPhoto; uniform mediump sampler2DArray tPhotoN; vec3 pX,pY;
void photoStart(vec3 p){ pX = dFdx(p); pY = dFdy(p); }
// helderheid 1 = gewoon; donkere plekken iets roder, lichte iets koeler
vec3 photoTone(float v){ float l = 2.0*v*v; return l*mix(vec3(1.07,0.97,0.90), vec3(0.98,1.01,1.03), min(l*0.6,1.0)); }
// n.xy = helling, z = hoogte. Van bovenaf gezien, k = tegels per meter. Verderop groeit de tegel, anders zie je de herhaling.
vec3 photoTop(float l, vec2 p, float k, float dist, out vec3 n){
  const mat2 T = mat2(0.80,0.60,-0.60,0.80); float f = smoothstep(22.0,34.0,dist); vec4 c = vec4(0.0);
  if (f < 0.99) c = textureGrad(tPhotoN, vec3(p*k,l), pX.xz*k, pY.xz*k)*(1.0-f);
  if (f > 0.01) { mat2 R = T*(k*0.23); vec4 e = textureGrad(tPhotoN, vec3(R*p+0.31,l), R*pX.xz, R*pY.xz); e.rg = (e.rg-0.5)*T+0.5; c += e*f; }
  n = vec3(c.rg-0.5,c.b); return photoTone(c.a);
}
#endif`;
// m = voorgemengde lage frequenties (tMix). far = 1: alleen de grove laag, voor blokken in de verte.
const earth = (far) => /* glsl */ `
${PHOTO}
${STRATA}
void earth(vec3 p, vec3 n, float slopeBias, vec4 m, out vec3 col, out vec3 nn, out float rk, out vec4 s1){
#ifdef PHOTO
  photoStart(p); float dist = distance(p,cameraPosition), sx = abs(n.x) > abs(n.z)+(m.b-0.5)*0.25 ? 1.0 : 0.0, h = mix(p.x,p.z,sx); vec4 big = texture2D(tCliff, vec2(h, p.y*1.25)*0.021);
  rk = 1.0-smoothstep(0.66,0.80, n.y + slopeBias + (big.b-0.5)*0.20 + (m.r-0.5)*0.22);
#ifdef SNOW
  // ruim geschat waar straks rots en sneeuw te zien zijn, zodat bijna overal maar een van de twee foto's nodig is
  float ny = min(n.y, abs(normalize(cross(pX,pY)).y)+0.06), q = ny + slopeBias*0.42 + (big.b-0.5)*0.42 + (m.r-0.5)*0.26, seeR = step(q,0.715), seeS = step(0.425,q);
#else
  float seeR = step(0.01,rk), seeS = step(rk,0.99);
#endif
  vec3 tR = vec3(1.0), tS = tR, rn = vec3(0.0,0.0,0.5), sn = vec3(0.0,0.0,0.5), rc = vec3(0.4), sc = rc; s1 = vec4(0.5,0.5,0.5,0.1);
  if (seeR > 0.5) {
    vec2 uv = vec2(h,p.y), a = vec2(mix(pX.x,pX.z,sx),pX.y), b = vec2(mix(pY.x,pY.z,sx),pY.y); vec3 c = textureGrad(tPhoto, uv*0.075, a*0.075, b*0.075).rgb*2.0;
    if (dist < 220.0) { rn = textureGrad(tPhotoN, vec3(uv*0.075,0.0), a*0.075, b*0.075).rgb; rn.xy = (rn.xy-0.5)*2.4; }
    ${far ? '' : 'if (dist < 60.0) { vec4 f = textureGrad(tPhotoN, vec3(uv*0.31,1.0), a*0.31, b*0.31); float fk = 1.0-smoothstep(25.0,60.0,dist); c *= mix(vec3(1.0),photoTone(f.a),fk*0.8); rn.xy += (f.xy-0.5)*1.8*fk; }'}
    tR = c;
#ifndef SNOW
    rc = strata(p.y + (m.r-0.5)*7.0 + (big.b-0.5)*3.5); float l = dot(rc,vec3(0.3,0.55,0.15)); rc = mix(rc, vec3(0.50,0.235,0.125)*(0.55+1.6*l), 0.45)*c*(0.62+0.60*rn.z)*(0.46+1.10*big.b); rc *= mix(vec3(1.0), vec3(0.42,0.34,0.33), m.a*0.45);
#endif
  }
  if (seeS > 0.5 && hid < 0.5) { vec3 c = photoTop(2.0, p.xz, 0.27, dist, sn); tS = c; s1 = vec4(sn.xy+0.5, 0.25+0.5*sn.z, 0.1); sc = mix(vec3(0.47,0.265,0.155), vec3(0.62,0.400,0.255), smoothstep(0.3,0.7,m.g))*(0.70+0.40*sn.z)*mix(vec3(1.0),c,1.25); }
#ifndef SNOW
  if (uLush < 0.5) {
    col = max(mix(sc, rc, rk),vec3(0.0)); vec2 a = rn.xy + (big.rg-0.5)*3.0, b = sn.xy*2.6;
    nn = normalize(n + rk*(sx*vec3(0.0,a.y,a.x) + (1.0-sx)*vec3(a.x,a.y,0.0)) + (1.0-rk)*vec3(b.x,0.0,b.y)); return;
  }
#endif
  // oerwoud en sneeuw kleuren hieronder, met de foto als reliëf en structuur
  vec4 r = vec4(rn.xy/2.6+0.5, 0.25+0.5*rn.z, 0.5);
#else
  float sx = abs(n.x) > abs(n.z) ? 1.0 : 0.0; float h = mix(p.x, p.z, sx);
  vec4 big = texture2D(tCliff, vec2(h, p.y*1.25)*0.021);
  ${far ? 'vec4 r = vec4(0.5,0.5,0.55,0.5); s1 = vec4(0.5,0.5,0.5,0.12);' : 'vec4 r = texture2D(tCliff, vec2(h+p.y*0.15, p.y*1.2)*0.093); s1 = texture2D(tSand, p.xz*0.21);'}
  const vec3 tR = vec3(1.0), tS = tR; vec3 rc, sc;
#endif
#ifdef SNOW
  // besneeuwde bergen: donker graniet, met sneeuw op alles wat niet te steil is
#ifndef PHOTO
  float ny = min(n.y, abs(normalize(cross(dFdx(p),dFdy(p))).y)+0.06);
#endif
  // ook de echte vlakken moeten schuin genoeg zijn, anders blijft sneeuw aan een steile wand hangen
  rk = 1.0-smoothstep(0.50,0.64, ny + slopeBias*0.42 + (r.b-0.5)*0.30 + (big.b-0.5)*0.42 + (m.r-0.5)*0.26);
  vec3 gr = mix(vec3(0.075,0.080,0.092), vec3(0.265,0.260,0.265), smoothstep(0.30,0.75,m.a*0.4+big.b*0.6))*(0.35+1.25*r.b)*(0.45+1.05*big.b)*tR;
  col = mix(vec3(0.80,0.855,0.93)*(0.86+0.22*s1.b)*(0.92+0.16*m.g)*mix(vec3(1.0),tS,0.5), gr, rk);
  vec2 sa = (r.rg-0.5)*${far ? '0.0' : '2.6'} + (big.rg-0.5)*3.0, sb = (s1.rg-0.5)*0.75; float ry = sin(dot(p.xz,vec2(1.3,2.2))+m.b*22.0+m.g*9.0);
  nn = normalize(n + rk*(sx*vec3(0.0,sa.y,sa.x) + (1.0-sx)*vec3(sa.x,sa.y,0.0)) + (1.0-rk)*vec3(sb.x+0.07*ry,0.0,sb.y+0.11*ry)); return; // winddriften
#endif
  rk = 1.0-smoothstep(0.66,0.80, n.y + slopeBias + (r.b-0.5)*0.26 + (m.r-0.5)*0.22);
  float yy = p.y + (m.r-0.5)*7.0 + (big.b-0.5)*3.5;
  rc = strata(yy)*(0.34+1.30*r.b)*(0.40+1.22*big.b);
  rc *= mix(vec3(1.0), vec3(0.42,0.34,0.33), m.a*0.55);
  sc = mix(vec3(0.47,0.265,0.155), vec3(0.62,0.400,0.255), smoothstep(0.3,0.7,m.g))*(0.60+0.75*s1.b);
  sc = mix(sc, sc*vec3(0.92,0.80,0.74)*(0.55+0.9*fract(m.b*37.0+r.b*3.0)), s1.a*0.6);
  if (uLush > 0.5) { // oerwoud: donkere, bemoste rots en een bodem van gras, mos en dode bladeren
    float st = (0.30+1.35*r.b)*(0.40+1.15*big.b); rc = mix(vec3(0.105,0.100,0.088), vec3(0.235,0.215,0.180), smoothstep(0.35,0.7,m.a*0.5+big.b*0.5))*st*1.25;
    vec3 moss = mix(vec3(0.040,0.075,0.016), vec3(0.120,0.185,0.040), smoothstep(0.25,0.75,m.g*0.6+r.b*0.4))*(0.35+1.1*r.b);
    rc *= tR; rc = mix(rc, moss*mix(vec3(1.0),tR,0.6), smoothstep(0.42,0.66, n.y*0.55+m.r*0.42+(r.b-0.5)*0.35+m.b*0.12)*0.92);
    // water dat langs de wand loopt: donkere, natte banen met algen, en mos dat op richels en in de geulen groeit
    vec4 run = texture2D(tCliff, vec2(h*0.17+big.r*0.05, p.y*0.016)); float wet = smoothstep(0.50,0.68,run.b*0.80+big.b*0.20+(m.a-0.5)*0.22)*smoothstep(0.55,0.15,n.y); rc = mix(rc, rc*vec3(0.34,0.37,0.33), wet*0.85); rc = mix(rc, moss*vec3(0.62,0.58,0.62), smoothstep(0.56,0.70,r.b*0.45+(1.0-run.b)*0.45+m.g*0.2+n.y*0.35)*0.75);
    vec3 grass = mix(vec3(0.045,0.085,0.018), vec3(0.135,0.200,0.048), smoothstep(0.3,0.75,m.g))*(0.45+1.0*s1.b), litter = mix(vec3(0.085,0.050,0.026), vec3(0.190,0.115,0.060), s1.b);
    sc = mix(grass, litter, smoothstep(0.52,0.68,m.b*0.7+m.r*0.3+(s1.a-0.3)*0.12)*0.8)*tS;
  }
  col = mix(sc, rc, rk);
  vec2 a = (r.rg-0.5)*${far ? '0.0' : '2.6'} + (big.rg-0.5)*3.0, b = (s1.rg-0.5)*2.3;
  nn = normalize(n + rk*(sx*vec3(0.0,a.y,a.x) + (1.0-sx)*vec3(a.x,a.y,0.0)) + (1.0-rk)*vec3(b.x,0.0,b.y));
}`;

// ---------- modder ----------
// Kleuren van alle modder bij elkaar: verse korst, omgewoeld en nat, water in de geulen.
const MUDC = { crustLo: '0.150,0.078,0.044', crustHi: '0.255,0.142,0.082', churnLo: '0.066,0.032,0.018', churnHi: '0.150,0.076,0.042', pool: '0.060,0.034,0.021' };
export const SOIL = /* glsl */ `
vec4 soilPx(vec2 slot, vec2 g){ return textureLod(tSoil, (slot*${S.toFixed(1)}+g+0.5)/vec2(textureSize(tSoil,0)), 0.0); }
float soilH(vec4 s){ return s.r*${SPAN.toFixed(3)}+(${LO.toFixed(3)}); }`;
// Hoeveel modder er ligt: 0 = weg, 1 = modder. Grove vlekken maken de rand grillig, kluiten en kuiltjes maken hem rafelig.
const MUDEDGE = /* glsl */ `
float mudEdge(float b, vec4 dt, vec4 m, float fine){ float n = b+((dt.b-0.5)*0.55+(m.b-0.5)*0.35)*(1.0-smoothstep(0.60,0.95,b)); return smoothstep(0.0,0.34, (n-0.36)*1.15+(0.5-fine)*0.32*(1.0-smoothstep(0.70,0.95,b))); }`;
// Kleur, helling en glans van modder. so = hoogte, omgewoeld, helling. Diepe sporen lopen vol water en spiegelen de lucht.
const MUD = (own) => /* glsl */ `
${own ? PHOTO : ''}
${SOIL}
${MUDEDGE}
#ifdef SNOW
// diepe sneeuw: dezelfde laag en dezelfde sporen als modder, maar wit, met blauwe schaduw in de geulen
void mudLook(vec4 so, float k, vec3 N0, vec4 s1, vec4 dt, float mb, vec4 bake, inout vec3 col, inout vec3 nn, inout vec3 extra){
  float dist = length(vWP-cameraPosition), T = ${THICK.toFixed(2)}*smoothstep(0.2,0.85,bake.b), rel = soilH(so)-T, churn = so.g*step(0.01,T), deep = clamp(-rel*4.6,0.0,1.0), near = 1.0-smoothstep(45.0,110.0,dist);
  vec3 c = mix(vec3(0.86,0.905,0.96), vec3(0.70,0.775,0.87)*(0.75+0.45*s1.b), churn); c *= mix(vec3(1.0), vec3(0.62,0.74,0.90), deep*0.75); col = mix(col, c, k);
  vec2 sl = (so.ba-0.5)*2.0*${SOIL_SLOPE.toFixed(2)}*near; vec3 mn = normalize(N0 + vec3(sl.x,0.0,sl.y) + vec3(s1.r-0.5,0.0,s1.g-0.5)*(0.35+1.3*churn)*near); nn = normalize(mix(nn, mn, k));
}
#else
void mudLook(vec4 so, float k, vec3 N0, vec4 s1, vec4 dt, float mb, vec4 bake, inout vec3 col, inout vec3 nn, inout vec3 extra){
  float dist = length(vWP-cameraPosition), T = ${THICK.toFixed(2)}*smoothstep(0.2,0.85,bake.b), rel = soilH(so)-T, churn = so.g*step(0.01,T);
  float deep = clamp(-rel*4.6,0.0,1.0), ridge = smoothstep(0.02,0.10,rel);
  float pool = max(smoothstep(0.50-0.045*uMirror.x,0.62-0.045*uMirror.x, mb*0.6+(1.0-dt.b)*0.42 - rel*0.9)*smoothstep(0.55,0.95,bake.b)*(1.0-ridge), smoothstep(0.50,0.74, deep+(mb-0.5)*1.1+(dt.b-0.5)*0.45)*step(0.02,churn));
  vec3 fresh = mix(vec3(${MUDC.crustLo}), vec3(${MUDC.crustHi}), s1.b), wet = mix(vec3(${MUDC.churnLo}), vec3(${MUDC.churnHi}), s1.b);
  vec3 c = mix(fresh, wet, churn*(1.0-0.45*ridge))*matC; c *= 1.0-0.32*uLush; c = mix(c, vec3(${MUDC.pool}), pool); c *= 1.0-0.30*deep*(1.0-pool);
  col = mix(col, c, k);
  float near = 1.0-smoothstep(45.0,110.0,dist); vec2 sl = (so.ba-0.5)*2.0*${SOIL_SLOPE.toFixed(2)}*near;
  vec3 mn = normalize(N0 + vec3(sl.x,0.0,sl.y) + vec3(s1.r-0.5,0.0,s1.g-0.5)*(0.55+0.9*churn)*near);
  vec2 rip = vec2(sin(vWP.x*2.1+uTime*1.7+dt.r*5.0), cos(vWP.z*2.3-uTime*1.5+dt.g*5.0))*0.012;
  mn = normalize(mix(mn, vec3(rip.x,1.0,rip.y), pool*0.96)); nn = normalize(mix(nn, mn, k));
  vec3 V = normalize(vWP-cameraPosition), R = reflect(V, nn); R.y = max(R.y, 0.02);
  float fr = 0.03+0.97*pow(1.0-max(dot(-V,nn),0.0),5.0), gl = mix(0.22,0.85,churn);
  vec3 sk = textureLod(tSky, vec2(atan(R.z,R.x)/6.2831853+0.5, asin(R.y)/3.14159265+0.5), mix(4.0,0.0,pool)).rgb;
  sk *= mix(0.30,0.75,pool)*bake.g; if (pool*k > 0.08 && dist < 90.0) { vec4 mi = mirror(vWP, R); sk = mix(sk, mi.rgb, mi.a*pool); fr = mix(fr, max(fr, 0.10+0.90*pow(1.0-max(dot(-V,nn),0.0),3.5)), pool*uMirror.x); }
  float sp = pow(max(dot(R,uSun),0.0), mix(26.0,420.0,pool))*mix(0.8,16.0,pool);
  extra = (sk*fr + vec3(1.0,0.74,0.47)*uSunC*sp*(fr+0.05*(1.0-pool))*2.0*bake.r)*max(pool,gl)*k*(1.0-0.5*deep*(1.0-pool));
}
#endif`;

export function terrainMaterial(far, lite = false) {
  const moves = U.uSpring.value > 0; // grond die na de klap zakt: dezelfde som als Shift.drop
  return patchFast(new THREE.MeshLambertMaterial(), {
    ...(moves ? { vpars: 'attribute vec2 aS; attribute vec4 aSN; uniform float uShift;', vert: `{ float k = smoothstep(0.0,${FALL.toFixed(2)},uShift-aS.y); transformed.y += aS.x*k; objectNormal = normalize(objectNormal+aSN.xyz*2.0*k); }` } : {}),
    tone: true, key: 'terrain' + far + lite, pars: earth(far) + MUD(false), color: /* glsl */ `
    float rk; vec4 m = texture2D(tMix, bakeUv(vWP.xz)); vec4 s1;
    float edge = bake.a*40.0-16.0; vec4 gd; hid = step(edge,-8.5);
    #ifdef SNOW
    hid = 0.0; // de sneeuwweg gebruikt juist de foto van de grond
    #endif
   
    earth(vWP, normalize(vWN), 0.0, m, diffuseColor.rgb, newN, rk, s1);
    #ifdef SNOW
    gd = texture2D(tGround, bakeUv(vWP.xz)); if (edge < 7.0 || gd.g > 0.7) { // het ijs van het meer loopt door naast de baan
    #else
    if (edge < 7.0) {
    #endif
      ${far ? 'vec4 dt = vec4(0.5);' : 'vec4 dt = texture2D(tSand, vWP.xz*0.055+0.37);'}
      #ifndef SNOW
      gd = texture2D(tGround, bakeUv(vWP.xz));
      #endif
      edge = gd.a;
      float road = (1.0-smoothstep(-3.5,2.0,edge+(dt.b-0.5)*9.0))*(1.0-rk);
      // rijsporen lopen met de baan mee; waar twee banen samenkomen verspringt de dwarsmaat en vervagen ze
      float worn = 1.0-smoothstep(-4.5,-0.5,edge+(m.b-0.5)*5.0);
      ${far ? 'vec4 tr = vec4(0.5,0.25,0.35,0.2); float lane = 0.6*worn;' : `vec2 q1 = dFdx(vWP.xz), q2 = dFdy(vWP.xz); float l1 = dFdx(gd.b), l2 = dFdy(gd.b), dq = q1.x*q2.y-q1.y*q2.x; vec2 cr = (l1*vec2(q2.y,-q2.x)+l2*vec2(-q1.y,q1.x))/(abs(dq)<1e-9?1e-9:dq);
      float lane = worn*(1.0-smoothstep(1.25,1.7,length(cr)))*(0.45+0.55*smoothstep(0.38,0.58,m.g*0.5+dt.b*0.5)); vec4 tr = texture2D(tTrack, vec2(gd.b/16.0+(dt.b-0.5)*0.028, m.b*0.75+m.r*0.75));`}
      float pack = tr.b*lane, berm = tr.g*lane;
      // soort ondergrond: los zand, aangereden aarde, grind of kale rots
      float kd = gd.g + (dt.b-0.5)*0.22, sand = 1.0-smoothstep(0.22,0.38,kd), rock = smoothstep(0.76,0.84,kd), grit = smoothstep(0.54,0.62,kd)*(1.0-rock);
      float big = 0.72+0.56*smoothstep(0.30,0.70,dt.b*0.6+m.g*0.4), cav = 0.42+0.95*s1.b, stone = s1.a*(1.0-pack*0.75);
      vec3 dirt = mix(vec3(0.33,0.185,0.112), vec3(0.50,0.315,0.200), smoothstep(0.25,0.75,dt.b))*cav*big;
      vec3 sandC = mix(vec3(0.55,0.350,0.205), vec3(0.74,0.520,0.330), smoothstep(0.25,0.75,dt.b))*(0.52+0.75*s1.b)*big;
      ${far ? `vec3 gritC = vec3(0.33,0.225,0.165), rockC = vec3(0.40,0.205,0.125);` : `
      vec4 gt = ${lite ? 's1' : 'texture2D(tSand, vWP.xz*0.43+0.19)'}, rt = texture2D(tRock, vWP.xz*0.085); // lite: grind gebruikt de zandtextuur die er al is
      stone = max(stone, gt.a*grit*(1.0-pack*0.6));
      #if defined(PHOTO) && !defined(SNOW)
      { vec3 n1; float ds = length(vWP-cameraPosition), g1 = grit*(1.0-pack*0.5); if (road > 0.01 && bake.b+(dt.b-0.5)*0.5 < 0.74) { // onder volle modder is de weg niet te zien
        vec3 dc = photoTop(3.0, vWP.xz, 0.30, ds, n1); dirt = mix(vec3(0.33,0.185,0.112), vec3(0.50,0.315,0.200), smoothstep(0.25,0.75,dt.b))*dc*(0.62+0.42*n1.z)*big; stone = 0.0; if (hid > 0.5) { s1 = vec4(n1.xy+0.5, 0.25+0.5*n1.z, 0.1); sandC = mix(vec3(0.55,0.350,0.205), vec3(0.74,0.520,0.330), smoothstep(0.25,0.75,dt.b))*(0.70+0.40*n1.z)*mix(vec3(1.0),dc,0.6)*big; } vec2 pn = n1.xy*(1.0-0.45*pack);
        if (g1 > 0.02) { vec3 n2, c2 = photoTop(4.0, vWP.xz, 0.34, ds, n2); gt = vec4(n2.xy*0.7+0.5, 0.3+0.4*n2.z, 0.0); s1.b = gt.b; matC = mix(vec3(1.0),c2,0.7); }
        newN = normalize(newN + road*(1.0-rock)*vec3(pn.x,0.0,pn.y)*2.0); } }
      #endif
      vec3 gritC = matC*mix(vec3(0.255,0.160,0.108), vec3(0.385,0.262,0.186), smoothstep(0.3,0.7,dt.b))*(0.38+1.05*mix(s1.b,gt.b,0.6))*big;
      vec3 rockC = mix(vec3(0.27,0.120,0.068), vec3(0.56,0.315,0.195), rt.b)*(0.45+0.95*rt.b);
      #if defined(PHOTO) && !defined(SNOW)
      if (rock*road > 0.01) { vec3 n3; rockC = mix(vec3(0.40,0.20,0.12), rockC, 0.5)*photoTop(1.0, vWP.xz, 0.21, length(vWP-cameraPosition), n3); rt.rg = mix(rt.rg, n3.xy+0.5, 0.6); }
      matC = vec3(1.0);
      #endif
      rockC = mix(rockC, sandC*0.85, smoothstep(0.42,0.26,rt.b)*0.75);
      float rp = sin(dot(vWP.xz,vec2(1.9,3.1))*2.1+(dt.r+dt.b)*9.0+s1.b*2.0); vec2 up = vec2(0.52,0.85)*rp*0.13*sand*(1.0-lane);
      vec2 sl = (up + (gt.rg-0.5)*2.2*grit*(1.0-pack*0.7) + (rt.rg-0.5)*2.8*rock) - cr*(tr.r-0.5)*2.1*lane*(1.0-rock*0.7);
      newN = normalize(mix(newN, normalize(vWN), road*(0.25+0.55*pack)) + road*vec3(sl.x,0.0,sl.y));`}
      #ifdef SNOW
      // aangereden sneeuw, losse sneeuw ernaast, gestrooid grind, en blauw ijs met scheuren en stuifsneeuw erop
      dirt = mix(vec3(0.64,0.715,0.81), vec3(0.79,0.845,0.92), smoothstep(0.25,0.75,dt.b))*(0.80+0.30*s1.b); dirt = mix(dirt, vec3(0.84,0.885,0.95)*(0.82+0.26*s1.b), sand); dirt = mix(dirt, dirt*mix(vec3(0.60,0.57,0.55), vec3(1.0), smoothstep(0.10,0.45,abs(dt.b-0.5)+stone*0.3)), grit*0.75);
      dirt *= mix(vec3(1.0), vec3(0.74,0.80,0.88)*(1.0-0.20*tr.a), pack); dirt *= 1.0+0.10*berm; diffuseColor.rgb = mix(diffuseColor.rgb, dirt, road*0.94);
      float iceK = smoothstep(0.80,0.88, gd.g+(dt.b-0.5)*0.16)*(1.0-rk);
      if (iceK > 0.01) {
        vec3 V = normalize(vWP-cameraPosition); vec4 cr1 = texture2D(tRock, vWP.xz*0.031), cr2 = ${far ? 'cr1' : 'texture2D(tRock, vWP.xz*0.17+0.4)'}; float drift = smoothstep(0.50,0.66, m.g*0.42+dt.b*0.40+m.b*0.22);
        float crack = smoothstep(0.10,0.02,abs(cr1.b-0.47))*0.75+smoothstep(0.07,0.01,abs(cr2.b-0.42))*0.4; vec3 iceC = mix(vec3(0.022,0.095,0.145), vec3(0.120,0.300,0.385), smoothstep(0.25,0.75,cr1.b*0.55+dt.b*0.45)); iceC = mix(iceC, vec3(0.52,0.68,0.77), clamp(crack,0.0,1.0)*0.55); iceC = mix(iceC, vec3(0.40,0.52,0.60), pack*road*0.35);
        vec3 iN = normalize(normalize(vWN)+vec3(cr2.r-0.5,0.0,cr2.g-0.5)*0.10), R = reflect(V,iN); R.y = max(R.y,0.02); float fr = 0.05+0.95*pow(1.0-max(dot(-V,iN),0.0),5.0), k = iceK*(1.0-drift);
        vec3 sk = textureLod(tSky, vec2(atan(R.z,R.x)/6.2831853+0.5, asin(R.y)/3.14159265+0.5), 2.0).rgb; sk *= 0.85*bake.g; if (k > 0.1) { vec4 mi = mirror(vWP, R); sk = mix(sk, mi.rgb, mi.a); } extra += (sk*fr + vec3(1.0,0.78,0.50)*uSunC*pow(max(dot(R,uSun),0.0),260.0)*9.0*bake.r)*k;
        diffuseColor.rgb = mix(diffuseColor.rgb, iceC, k); newN = normalize(mix(newN, iN, k));
      }
      #else
      dirt = mix(mix(mix(dirt, sandC, sand), gritC, grit), rockC, rock);
      // aangereden grond is vaster en donkerder, ernaast ligt licht los gruis; steentjes houden de kleur van de grond waarin ze liggen
      dirt *= mix(vec3(1.0), vec3(0.66,0.62,0.60)*(1.0-0.22*tr.a), pack*(1.0-rock*0.6)); dirt *= 1.0+0.22*berm; dirt = mix(dirt, dirt*mix(vec3(0.62,0.60,0.62), vec3(1.50,1.44,1.38), fract(stone*7.3+0.2)), smoothstep(0.15,0.5,stone)*0.75);
      dirt = mix(dirt, dirt*vec3(0.44,0.44,0.44), uLush); // natte, donkere bosgrond
      diffuseColor.rgb = mix(diffuseColor.rgb, dirt, road*0.94);
      #endif
      #ifdef COAST
      { // strand: ribbels in het droge zand, donker en glad waar de golven komen, en een spiegelend laagje water vlak na een golf
        float sd = shoreZ(vWP.x)-vWP.z, on = 1.0-smoothstep(50.0,76.0,sd+(m.g-0.5)*16.0);
        if (on > 0.01) { float y = vWP.y+(dt.b-0.5)*0.12+(m.b-0.5)*0.10, f = waveAt(vWP.x), n = floor(f), p = f-n, hi = p < UPT ? runUp(f) : waveSize(n)*RUNT*uSea.w, was = waveSize(n-1.0)*RUNT*uSea.w;
          float damp = 1.0-smoothstep(0.66,1.02,y/uSea.w), film = max((1.0-smoothstep(hi-0.07,hi,y))*(p < UPT ? 1.0 : 1.0-0.80*(p-UPT)/(1.0-UPT)), (1.0-smoothstep(was-0.08,was,y))*0.22*(1.0-0.6*p)), pk = pack*(1.0-film);
          vec3 sC = vec3(0.60,0.49,0.35)*(0.62+0.52*s1.b)*big*(1.0-0.24*pk)*(1.0+0.10*berm); sC *= mix(vec3(1.0), vec3(0.19,0.20,0.22), damp);
          float shell = smoothstep(0.80,0.90,texture2D(tSand, vWP.xz*0.71).a)*smoothstep(0.25,0.0,abs(y-0.80))*(1.0-pk); sC = mix(sC, vec3(0.72,0.66,0.58), shell*0.55); // vloedlijn met schelpen
          diffuseColor.rgb = mix(diffuseColor.rgb, sC, on);
          float rip = sin(vWP.z*3.1+sin(vWP.x*0.21+dt.r*5.0)*1.6+dt.b*7.0)*(1.0-damp*0.8)*(1.0-0.7*pk)*(1.0-smoothstep(18.0,55.0,distance(vWP,cameraPosition))); newN = normalize(newN+vec3(0.02,0.0,0.15)*rip*on);
          float gl = on*max(film, damp*0.16)*(1.0-0.35*pk);
          if (gl > 0.02) { vec3 V = normalize(vWP-cameraPosition), wN = normalize(normalize(vWN)+vec3(s1.r-0.5,0.0,s1.g-0.5)*0.10), R = reflect(V,wN); R.y = max(R.y,0.02); float fr = 0.03+0.97*pow(1.0-max(dot(-V,wN),0.0),4.0);
            vec3 sk = textureLod(tSky, vec2(atan(R.z,R.x)/6.2831853+0.5, asin(R.y)/3.14159265+0.5), mix(4.0,1.0,film)).rgb*0.8*bake.g; sk = mix(sk, hazeColor(R), uSea.z*0.9); if (film > 0.2 && uSea.y > 0.5) { vec4 mi = mirror(vWP, R); sk = mix(sk, mi.rgb, mi.a); }
            extra += (sk*fr + vec3(1.0,0.80,0.55)*uSunC*pow(max(dot(R,uSun),0.0),mix(40.0,240.0,film))*mix(0.5,5.0,film)*bake.r*(1.0-0.95*uSea.z))*gl; newN = normalize(mix(newN, wN, gl)); }
          float left = exp(-pow((y-hi+0.035)/0.020,2.0))*step(UPT,p)*(1.0-p)*smoothstep(0.40,0.62,s1.b*0.4+dt.b*0.7); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95), left*on*0.8); // schuimrandje dat de golf achterlaat
        } }
      #endif
      #ifndef SNOW
      { float damp = smoothstep(0.02,0.50, bake.b+(dt.b-0.5)*0.35+(m.b-0.5)*0.25)*step(0.004,bake.b)*(1.0-rk*0.8); diffuseColor.rgb *= mix(vec3(1.0), vec3(0.50,0.44,0.41), damp); } // de grond is al vochtig voordat de modder begint
      #endif
      float mud = mudEdge(bake.b, dt, m, s1.b)*(1.0-rk*0.8);
      if (mud > 0.01) {
        #if defined(PHOTO) && !defined(SNOW)
        { vec3 mn; matC = photoTop(5.0, vWP.xz, 0.42, length(vWP-cameraPosition), mn); matC = mix(vec3(1.0),matC,0.6); s1 = vec4(mn.xy*0.9+0.5, 0.3+0.4*mn.z, 0.0); }
        #endif
        vec4 so = vec4((${THICK.toFixed(2)}*smoothstep(0.2,0.85,bake.b)-(${LO.toFixed(3)}))/${SPAN.toFixed(3)},0.0,0.5,0.5);
        ${far ? '' : `vec2 tp = (vWP.xz+${HALF.toFixed(1)})/${TILE.toFixed(1)}; vec4 ix = texelFetch(tSoilIx, ivec2(tp), 0); if (ix.b > 0.5) so = soilPx(floor(ix.rg*255.0+0.5), fract(tp)*${CELLS.toFixed(1)});`}
        mudLook(so, mud, normalize(vWN), s1, dt, m.b, bake, diffuseColor.rgb, newN, extra);
      }
    }
    #ifdef RAIN
    { vec4 d2 = ${far ? 'vec4(0.5)' : 'texture2D(tSand, vWP.xz*0.055+0.37)'}; puddle = smoothstep(0.86,0.97,normalize(vWN).y)*(1.0-rk)*smoothstep(0.505,0.565, m.g*0.34+m.b*0.28+(1.0-d2.b)*0.42)*(1.0-smoothstep(0.2,0.5,bake.b)); }
    #endif
    #ifdef LAVA
    { float lk = texture2D(tGround, bakeUv(vWP.xz)).g; if (lk > 0.95) { // gloeiende stroom: donkere korst die met de helling mee drijft, met witheet gesteente in de scheuren
      vec2 fd = normalize(vWN).xz; float st = length(fd); fd = st > 0.015 ? fd/st : vec2(0.8,0.6); float sp = 3.0+min(st*45.0,11.0), p1 = fract(uTime*0.10), p2 = fract(uTime*0.10+0.5); vec2 q = vWP.xz;
      float c1 = texture2D(tRock,(q-fd*sp*(p1-0.5))*0.085).b, c2 = texture2D(tRock,(q-fd*sp*(p2-0.5))*0.085+0.37).b, crust = mix(c1,c2,abs(p1*2.0-1.0)), slow = texture2D(tRock,q*0.021+uTime*0.0015).b, fine = texture2D(tRock,q*0.31).b;
      float k = smoothstep(1.10,1.38, lk+(fine-0.5)*0.30), core = smoothstep(1.45,2.0,lk), T = clamp(smoothstep(0.66,0.30,crust+(fine-0.5)*0.22)*(0.45+0.65*core)+(slow-0.46)*1.5*core,0.0,1.0);
      vec3 gl = mix(vec3(0.10,0.006,0.0), vec3(2.6,0.36,0.018), smoothstep(0.06,0.45,T)); gl = mix(gl, vec3(5.2,1.55,0.15), smoothstep(0.50,1.0,T)); gl *= 0.92+0.08*sin(uTime*1.7+slow*20.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05)*(0.4+fine), k); extra = mix(extra, gl, k); puddle *= 1.0-k; newN = normalize(mix(newN, vWN+vec3(crust-0.5,0.0,fine-0.5)*0.8, k)); } }
    #endif
    if (fogNear > 0.01 && fogFar < 200.0) { // storm: slierten zand die laag over de grond jagen
      vec2 wv = vec2(dot(vWP.xz,vec2(-0.89,0.45)), dot(vWP.xz,vec2(0.45,0.89))); bool gale = uHaze[2].w > 0.5; float q1 = gale ? texture2D(tRock, vec2(wv.x*0.012-uTime*0.21, wv.y*0.085+sin(wv.x*0.07)*0.03)).b : textureLod(tRock, vec2(wv.x*0.020-uTime*0.36, wv.y*0.034+sin(wv.x*0.07)*0.03), 4.0).b, q2 = gale ? texture2D(tRock, vec2(wv.x*0.03-uTime*0.42, wv.y*0.19)).b : textureLod(tRock, vec2(wv.x*0.045-uTime*0.63, wv.y*0.080), 3.0).b; // in de zandstorm zachte vlagen, geen strepen
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.70,0.47,0.29),vec3(0.50,0.52,0.50),uHaze[2].w), (gale ? smoothstep(0.50,0.80,q1*0.65+q2*0.45)*0.62 : smoothstep(0.42,0.68,q1*0.65+q2*0.45)*0.42)*fogNear*(1.0-fogFar/200.0)*smoothstep(0.55,0.85,vWN.y));
    }` });
}
// De modderhuid dicht bij de camera: een fijn net dat de hoogte van de sporen volgt en aan de randen onder het zand verdwijnt.
export function mudMaterial(fade) {
  return patchFast(new THREE.MeshLambertMaterial({ transparent: true }), { // doorzichtig aan de rand, zodat de modder in de weg overloopt
    tone: true, key: 'mud', uniforms: { uFade: { value: fade } }, vpars: `attribute vec4 iT; uniform vec2 uFade; uniform sampler2D tGround,tSoil; ${BAKE_UV} ${SOIL}`, vert: /* glsl */ `
    vec2 mg = position.xz, mp = iT.xy+mg*${(TILE / CELLS).toFixed(4)}; float e0 = ${CELL.toFixed(6)};
    float g0 = texture2D(tGround,bakeUv(mp)).r;
    objectNormal = normalize(vec3(g0-texture2D(tGround,bakeUv(mp+vec2(e0,0.0))).r, e0, g0-texture2D(tGround,bakeUv(mp+vec2(0.0,e0))).r));
    transformed = vec3(mp.x, g0+soilH(soilPx(iT.zw,mg))-0.55*smoothstep(uFade.x,uFade.y,distance(mp,cameraPosition.xz)) - 5.0*(1.0-smoothstep(0.55,0.80,normalize(objectNormal).y)), mp.y); /* tegen een steile wand ligt niets, daar zakt het net achter de rots */ vG = vec4(iT.zw,mg);`, vary: 'varying vec4 vG;',
    pars: MUD(true), color: /* glsl */ `
    vec4 m = texture2D(tMix, bakeUv(vWP.xz)), s1 = texture2D(tSand, vWP.xz*0.21), dt = texture2D(tSand, vWP.xz*0.055+0.37);
    #ifdef PHOTO
    { vec3 mn; photoStart(vWP); matC = photoTop(5.0, vWP.xz, 0.42, length(vWP-cameraPosition), mn); matC = mix(vec3(1.0),matC,0.6); s1 = vec4(mn.xy*0.9+0.5, 0.3+0.4*mn.z, 0.0); }
    #endif
    diffuseColor.a = mudEdge(bake.b, dt, m, s1.b)*smoothstep(0.0,0.05,soilH(soilPx(floor(vG.xy+0.5), vG.zw))+0.02); if (diffuseColor.a < 0.004) discard;
    mudLook(soilPx(floor(vG.xy+0.5), vG.zw), 1.0, normalize(vWN), s1, dt, m.b, bake, diffuseColor.rgb, newN, extra);` });
}
// rockLook: de gewone rots, more = eigen toevoegingen, color ervoor en after erna (zoals het dak van de grot, dat zijn licht niet uit de gebakken kaart haalt)
export const rockLook = (bias, more = {}, far = false) => ({
  tone: true, ...more, key: 'rock' + bias + far + (more.key || ''), pars: (more.uniforms ? Object.keys(more.uniforms).map((k) => `uniform vec${more.uniforms[k].value.isVector4 ? 4 : 3} ${k};`).join(' ') : '') + earth(far), color: `
    ${more.color || ''} float rk; vec4 s1; vec3 eP = vWP; vec4 m = texture2D(tMix, bakeUv(vWP.xz)); vec3 mine = diffuseColor.rgb; ${more.warp || ''} earth(eP, normalize(vWN), ${bias.toFixed(2)}, m, diffuseColor.rgb, newN, rk, s1); ${more.color ? 'diffuseColor.rgb *= mine;' : ''} ${more.after || ''}
    ${bias > -0.5 ? '' : 'float gy = texture2D(tGround, bakeUv(vWP.xz)).r; float g = 1.0-smoothstep(0.0,0.7,vWP.y-gy); diffuseColor.rgb*=1.0-0.35*g; bake.g*=1.0-0.4*g;'}`,
});
export function rockMaterial(bias = 0, far = false) { return patchFast(new THREE.MeshLambertMaterial(), rockLook(bias, {}, far)); }
// Gescande rots (zie scan.js), k = welke. De normaal komt uit de foto en draait mee met de steen; de kleur past bij de wand en op vlakke stukken ligt zand, mos of sneeuw.
export function scanMaterial(scan, k) {
  return patchFast(new THREE.MeshLambertMaterial(), {
    tone: true, key: 'scan', uniforms: { tScan: { value: scan.color }, tScanN: { value: scan.normal }, uLayer: { value: k } },
    vpars: 'varying vec2 vSt; flat varying mat3 vTurn;', vert: 'vSt = uv; vTurn = mat3(instanceMatrix); for (int i=0;i<3;i++) vTurn[i] /= dot(vTurn[i],vTurn[i]);',
    pars: `uniform mediump sampler2DArray tScan,tScanN; uniform float uLayer; varying vec2 vSt; flat varying mat3 vTurn;\n${STRATA}`, color: /* glsl */ `
    vec4 m = texture2D(tMix, bakeUv(vWP.xz)); newN = normalize(vTurn*(texture(tScanN, vec3(vSt,uLayer)).rgb*2.0-1.0)); vec3 c = texture(tScan, vec3(vSt,uLayer)).rgb*2.0;
    float gy = texture2D(tGround, bakeUv(vWP.xz)).r, g = 1.0-smoothstep(0.0,0.7,vWP.y-gy), lum = dot(c,vec3(0.3333)); vec3 rc, top; float sd;
#ifdef SNOW
    rc = mix(vec3(0.120,0.126,0.142), vec3(0.265,0.260,0.265), m.a)*c; top = vec3(0.80,0.855,0.93)*(0.88+0.16*m.g)*(0.90+0.10*lum); sd = smoothstep(0.42,0.60,newN.y*0.6+normalize(vWN).y*0.4+0.30*g+(lum-1.0)*0.12+(m.r-0.5)*0.3); // graniet met sneeuw op alles wat niet te steil is
#else
    if (uLush > 0.5) { // bemoste rots
      rc = mix(vec3(0.115,0.110,0.096), vec3(0.235,0.215,0.180), m.a)*c; top = mix(vec3(0.040,0.075,0.016), vec3(0.120,0.185,0.040), smoothstep(0.25,0.75,m.g*0.6+lum*0.2))*(0.35+0.65*lum); sd = smoothstep(0.30,0.75,newN.y*0.75+m.r*0.45+0.2*g-lum*0.15)*0.92;
    } else {
      rc = strata(vWP.y+(m.r-0.5)*7.0); float l = dot(rc,vec3(0.3,0.55,0.15)); rc = mix(rc, vec3(0.50,0.235,0.125)*(0.55+1.6*l), 0.45)*c;
      top = mix(vec3(0.47,0.265,0.155), vec3(0.62,0.400,0.255), smoothstep(0.3,0.7,m.g))*(0.45+0.55*lum); sd = smoothstep(0.60,0.95,newN.y+0.25*g+(m.g-0.5)*0.5)*(0.45+0.35*g);
    }
#endif
    diffuseColor.rgb = mix(rc, top, sd)*(1.0-0.30*g); bake.g *= 1.0-0.4*g;`,
  });
}
export function propMaterial(opts, extra = {}) { const { roughness, metalness, ...o } = opts; return patchFast(new THREE.MeshLambertMaterial(o), { normal: false, ...extra, key: 'prop' + (extra.key || '') }); }

// Autolak met livrei, stof en modder. aMat per hoekpunt: ruwheid, metaal, licht (1 lamp, 2 remlicht, onder nul = kleding, zie gear.js), lak (1 = krijgt livrei).
// aRig: bot (zie crew.js) en hoe ingesloten het hoekpunt ligt (omgevingsschaduw). pose = stand van de losse onderdelen (hangend, klapperend of weg), aDent = deuken (zie dents.js).
// uDirt = modder, remlicht, verbrand, stof. uWet = hoe nat de modder nog is. uWh = plaats van de wielen, waar de modder vandaan komt.
const RIG = { pars: 'attribute vec2 aRig; attribute float aPart; attribute vec4 aDent; uniform mat4 uPart[8]; uniform mat4 uBone[12];', vert: 'transformed += aDent.xyz; if (aRig.x > 0.5) transformed = (uBone[int(aRig.x+0.5)]*vec4(transformed,1.0)).xyz; if (aPart > 0.5) transformed = (uPart[int(aPart+0.5)]*vec4(transformed,1.0)).xyz;' };
// Schaduw van de auto: dezelfde bewegende bestuurder en dezelfde afgebroken onderdelen als in beeld.
export function carDepth(pose, bones) {
  const m = new THREE.MeshDepthMaterial(); m.onBeforeCompile = (s) => { s.uniforms.uPart = pose; s.uniforms.uBone = bones; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${RIG.pars}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${RIG.vert}`); }; m.customProgramCacheKey = () => 'cardepth'; return m;
}
// Ruiten: barsten rond de klap, en waar het echt misgaat valt het glas eruit.
export function glassMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x0a0c0d, roughness: 0.06, transparent: true, opacity: 0.42, envMapIntensity: 1.8 });
  return patch(m, { key: 'ruit', term: true, vpars: 'attribute vec4 aDent; varying vec4 vCr;', vert: 'vCr = vec4(position,aDent.w); transformed += aDent.xyz;', pars: /* glsl */ `varying vec4 vCr; vec2 h2(vec2 p){ return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453); }
      vec3 cr(vec2 p){ vec2 i=floor(p), f=p-i; float a=9.0,b=9.0,k=0.0; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y), o=g+h2(i+g)-f; float d=dot(o,o); if(d<a){ b=a; a=d; k=h2(i+g+3.7).x; } else if(d<b) b=d; } return vec3(sqrt(b)-sqrt(a),k,0.0); }`,
    color: /* glsl */ `if (vCr.w > 0.10) { vec3 c = cr(vec2(vCr.x+vCr.z*0.7,vCr.y*1.2-vCr.z*0.35)*mix(5.0,11.0,clamp(vCr.w,0.0,1.0))); if (vCr.w > 0.62+0.36*c.y) discard; float ln = (1.0-smoothstep(0.02,0.09,c.x))*smoothstep(0.10,0.28,vCr.w), fr = smoothstep(0.3,0.8,vCr.w)*0.35; diffuseColor = mix(diffuseColor, vec4(0.72,0.76,0.76,0.85), max(ln,fr*(0.5+0.5*c.y))); }` });
}
// Los metaal aan een wagen: draagarmen, veren en brokstukken. Zonder patch zou de zon er ook in de schaduw van een rotswand vol op schijnen.
export const metalMaterial = (opts) => patch(new THREE.MeshStandardMaterial(opts), { key: 'metaal', term: true });
export function carMaterial(opts, { dirt, wet, rinse, wh, liv, seam, pose, bones, key, vertexMat = false, instanced = false, coat = false, bump = false, dent = false }) {
  const m = new THREE[coat ? 'MeshPhysicalMaterial' : 'MeshStandardMaterial'](opts);
  return patch(m, {
    key: key + coat + bump, term: true, vnorm: vertexMat ? 'if (aRig.x > 0.5) objectNormal = mat3(uBone[int(aRig.x+0.5)])*objectNormal; if (aPart > 0.5) objectNormal = mat3(uPart[int(aPart+0.5)])*objectNormal;' : '', uniforms: dirt ? { uDirt: dirt, uWet: wet, uRinse: rinse, uWh: wh, ...(liv && { uLiv: liv, uSeam: seam }), ...(pose && { uPart: pose, uBone: bones }) } : {},
    vpars: (vertexMat ? 'attribute vec4 aMat; varying vec4 vMat; varying float vOcc,vHurt;' + RIG.pars : dent ? 'attribute vec4 aDent;' : '') + (instanced ? 'attribute vec4 aDirt; varying vec4 vDirt;' : ''), vert: (vertexMat ? 'vMat = aMat; vOcc = aRig.y; vHurt = aDent.w;' + RIG.vert : dent ? 'transformed += aDent.xyz;' : '') + (instanced ? 'vDirt = aDirt;' : ''),
    pars: (vertexMat ? 'varying vec4 vMat; varying float vOcc,vHurt;' : '') + (liv ? 'uniform vec4 uLiv,uSeam[2];' : '') + (instanced ? 'varying vec4 vDirt;\n#define uDirt vDirt\n#define uWet vDirt.y' : 'uniform vec4 uDirt,uRinse; uniform float uWet; uniform vec4 uWh;') + /* glsl */ `
    float splash(float z, float y){ return exp(-1.5*abs(z+0.55))*(1.0-smoothstep(0.15,1.15,y)); }`, color: /* glsl */ `
    vec3 lp = vLP; float scuff = 0.0, lampOn = 1.0; newR = roughness; float newM = metalness, lampK = 0.0, gearH = 0.0;
    ${vertexMat ? 'newR = vMat.x; newM = vMat.y; lampK = step(0.5,vMat.z); occ = vOcc*(1.0-0.35*vHurt);' : ''}
    ${liv ? /* glsl */ `if (vMat.w > 0.5) { // livrei: scherpe banen in plaats van losse vlakken
      float y0 = lp.y-uWh.z, st = uLiv.a, a = 0.0, q = lp.z+y0*0.85, e = fwidth(q)*0.8+1e-4;
      if (st < 0.5) { a = 1.0-smoothstep(-e,e,q+0.35); a = max(a, smoothstep(-e,e,q+0.18)*(1.0-smoothstep(-e,e,q-0.02))); }
      else if (st < 1.5) { float k = y0-0.42-0.16*lp.z; a = 1.0-smoothstep(-e,e,k); a = max(a, smoothstep(-e,e,k-0.05)*(1.0-smoothstep(-e,e,k-0.10))); }
      else if (st < 2.5) { float ax = abs(lp.x); a = (1.0-smoothstep(0.30-e,0.30+e,ax))*smoothstep(0.05-e,0.05+e,ax)*step(0.3,vWN.y+abs(vWN.z)); a = max(a, 1.0-smoothstep(-e,e,y0-0.22)); }
      else if (st < 3.5) { float t = abs(fract(q*0.62)-0.5); a = smoothstep(0.26-e,0.26+e,t)*step(lp.z,1.1); }
      diffuseColor.rgb = mix(diffuseColor.rgb, uLiv.rgb, a);
      // naden rond de deuren en de motorkap, op dezelfde plek waar die losraken (zie seamOf in carmodels.js)
      vec3 gN = abs(cross(dFdx(lp),dFdy(lp))); float gx = max(gN.y,gN.z), px = length(fwidth(lp))*0.8+1e-4, sd = 1.0; vec4 dS = uSeam[0], hS = uSeam[1];
      if (gN.x > gx && abs(lp.x) > 0.55 && lp.y < dS.w) { vec2 sq = vec2(abs(lp.z-0.5*(dS.x+dS.y))-0.5*(dS.y-dS.x), dS.z-lp.y)+0.10; sd = abs(length(max(sq,0.0))+min(max(sq.x,sq.y),0.0)-0.10); }
      else if (gN.y > max(gN.x,gN.z) && lp.y > hS.w) { vec2 sq = abs(vec2(lp.x, lp.z-0.5*(hS.x+hS.y)))-vec2(hS.z, 0.5*(hS.y-hS.x))+0.06; sd = abs(length(max(sq,0.0))+min(max(sq.x,sq.y),0.0)-0.06); }
      float gap = (1.0-smoothstep(0.0035,0.0035+px,sd))*min(1.0,0.012/px); diffuseColor.rgb *= 1.0-0.9*gap; newR = mix(newR,0.9,gap);
    }` : ''}
    vec4 a1 = texture2D(tRock, vec2(lp.z+lp.x*0.83, lp.y+lp.x*0.37-lp.z*0.21)*${instanced ? '0.4' : '0.31'}), a2 = texture2D(tRock, vec2(lp.z+lp.y*0.25+lp.x*0.6, lp.y-lp.x*0.45+lp.z*0.1)*0.9);
    ${instanced ? 'float base = 0.75;' : 'float y1 = lp.y-uWh.w; float base = (1.0-smoothstep(-0.1,1.0,y1))*0.62 + 0.85*max(splash(lp.z-uWh.x,y1), splash(lp.z+uWh.y,y1)) + 0.10;'}
    ${vertexMat ? /* glsl */ `if (vMat.w > 0.5) { float chip = smoothstep(0.74,0.80,texture2D(tRock, vec2(lp.z+lp.x*0.5, lp.y-lp.x*0.4)*7.3).b + (base-0.55)*0.16 + (a1.b-0.5)*0.25)*(1.0-smoothstep(4.0,11.0,length(vWP-cameraPosition))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17,0.15,0.135), chip*0.5); newR = mix(newR,0.6,chip); }
    if (vHurt > 0.02) { // gehavend plaatwerk: krassen, dan grondverf, dan blank staal met zwarte vouwen
      float h1 = texture2D(tRock, vec2(lp.z*0.9+lp.x*0.7, lp.y*6.5+lp.x*2.1+lp.z*0.5)*1.6).b, h2 = vHurt*1.15+(h1-0.5)*0.95+(a2.b-0.5)*0.35, prim = smoothstep(0.30,0.36,h2), bare = smoothstep(0.52,0.60,h2)*step(0.5,vMat.w), fo = smoothstep(0.35,0.9,vHurt)*smoothstep(0.50,0.36,a2.b);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb*0.42, vec3(0.16,0.145,0.135), 0.45), prim*0.85); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.44,0.42,0.40)*(0.6+0.8*h1), bare); newR = mix(mix(newR,0.72,prim), 0.42, bare); newM = mix(newM*(1.0-prim*0.6), 0.75, bare); diffuseColor.rgb *= 1.0-0.6*fo; scuff = max(prim,fo);
      float dead = smoothstep(0.30,0.42,vHurt)*lampK; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03), dead*0.8); lampOn = 1.0-dead;
    }` : ''} // steenslag en schade
    ${vertexMat ? /* glsl */ `if (vMat.z < -0.5) { // kleding van de bestuurder (zie gear.js): -1 stof, -2 hard kunststof, -3 leer en rubber
      vec2 gq = vec2(lp.x+lp.z*0.83, lp.y-lp.z*0.47+lp.x*0.21); vec4 g1 = texture2D(tRock, gq*1.9), g2 = texture2D(tRock, gq.yx*6.7+0.31); float nearK = 1.0-smoothstep(3.0,9.0,length(vWP-cameraPosition)), lum = dot(diffuseColor.rgb,vec3(0.3,0.6,0.1));
      float soil = smoothstep(0.50,0.80,g1.b*0.62+g2.b*0.38+(1.0-occ)*0.22);
      if (vMat.z > -1.5) { // stof: verschoten plekken, een fijn weefsel en ingewreven stof
        vec2 w = gq*820.0; diffuseColor.rgb *= 0.86+0.28*g1.b+nearK*0.13*sin(w.x)*sin(w.y)*(1.0-smoothstep(0.6,2.2,length(fwidth(w)))); gearH = g1.b*0.0050+g2.b*0.0013;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.150,0.095,0.060)*(0.7+0.6*g2.b), soil*0.16);
      } else if (vMat.z > -2.5) { // kunststof: fijne krassen en doffe, afgesleten plekken
        float cr = smoothstep(0.70,0.80,texture2D(tRock, vec2(gq.x*2.1+gq.y*9.0, gq.y*1.3-gq.x*0.8)).b); diffuseColor.rgb = mix(diffuseColor.rgb*(0.86+0.28*g2.b), diffuseColor.rgb*1.5+0.02, cr*0.4); newR = clamp(newR+0.30*(g1.b-0.45)+0.25*soil, 0.2, 0.95);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.145,0.092,0.060), soil*0.14); gearH = g2.b*0.0005;
      } else { // leer en rubber: korrel en aangekoekt zand
        diffuseColor.rgb *= 0.75+0.5*g2.b; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.150,0.092,0.056)*(0.7+0.6*g1.b), soil*0.34); newR = clamp(newR+0.25*(g1.b-0.5), 0.3, 0.95); gearH = g2.b*0.0018;
      } gearH *= nearK;
    }` : ''}
    float thick = uDirt.x*(0.08+1.15*base) + (a1.b-0.55)*0.75*min(1.0,uDirt.x*3.0) + (a2.b-0.5)*0.55*min(1.0,uDirt.x*3.0) + (1.0-occ)*0.45*min(1.0,uDirt.x*3.0) - 0.55; // modder kruipt in de hoeken
    float run = 0.0, rill = 0.0; ${instanced ? '' : /* glsl */ `if (uRinse.x > 0.004) { // afspoelen: onder de waterlijn schoon, erboven banen waar het water langs loopt, met modder die in de luwte blijft zitten
      float ac = lp.z+lp.x*0.83, r1 = texture2D(tRock, vec2(ac*0.95+0.13, lp.y*0.07+uRinse.z*0.035)).b, r2 = texture2D(tRock, vec2(ac*2.9, lp.y*0.16+uRinse.z*0.11)).b, side = 1.0-smoothstep(0.55,0.95,abs(vWN.y)), hgt = lp.y-uWh.w-uRinse.y*1.15+(a1.b-0.5)*0.9+(r2-0.5)*0.5;
      rill = smoothstep(0.50,0.68,r1*0.62+r2*0.38)*side; run = uRinse.x*max((1.0-smoothstep(-0.16,0.16,hgt))*min(1.0,uRinse.x+0.35), rill*0.75); run *= 1.0-0.55*(1.0-occ);
      thick -= run*0.95; }`}
    float dm = smoothstep(0.0,0.09,thick)*(1.0-lampK*0.75), wetK = max(uWet*(0.55+0.45*a1.b), ${instanced ? '0.0' : 'min(1.0,uRinse.x*1.4)'});
    float film = clamp(uDirt.w*(0.22+0.42*max(vWN.y,0.0)+0.55*base+0.9*(1.0-occ))*(0.45+0.9*a1.b),0.0,0.85)*(1.0-lampK*0.8)*(1.0-0.9*run)${vertexMat ? '*(vMat.z < -0.5 ? 0.30 : 1.0)' : ''};
    ${vertexMat ? 'totalEmissiveRadiance += (vMat.z > 1.5 ? vec3(1.0,0.028,0.008)*uDirt.y : vMat.z > 0.5 ? vec3(1.0,0.78,0.50)*vColor.rgb*vColor.rgb*(2.6+7.0*uNight)*(1.0-uDirt.z) : vec3(0.0))*(1.0-dm*0.7)*lampOn;' : ''}
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45,0.295,0.19)*uDust, film);
    vec3 mudC = mix(vec3(0.30,0.18,0.11), vec3(0.125,0.068,0.040), wetK)*mix(vec3(1.0),uDust,0.7)*(0.62+0.75*a2.b); mudC = mix(mudC, vec3(0.74,0.80,0.88)*(0.72+0.45*a2.b), uSnow); // in de sneeuw blijft er sneeuw plakken
    diffuseColor.rgb = mix(diffuseColor.rgb, mudC, dm);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02), uDirt.z*0.85);
    float dcl = max(max(film,dm),uDirt.z); newR = mix(mix(newR, 0.85, max(film,uDirt.z)), mix(0.92,0.46,wetK), dm); newM *= 1.0-dcl; wetness = 1.0; newR *= 1.0-0.45*uRain*(1.0-uSnow); // nat van de regen
    ${instanced ? '' : 'if (uRinse.x > 0.004) { float sil = uRinse.x*(1.0-dm)*min(1.0,uDirt.x*2.5)*(1.0-lampK); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20,0.115,0.066)*mix(vec3(1.0),uDust,0.7), sil*(1.0-uSnow)*(0.22+0.55*rill*(0.5+a2.b))); newR *= 1.0-0.4*uRinse.x*(1.0-dm); }'} // dun bruin water over de lak`,
    normal: bump ? /* glsl */ `if ((thick > -0.05 && uDirt.x > 0.02) || vMat.z < -0.5) { // modder ligt zichtbaar dik op de lak, en stof en leer hebben reliëf
      float hM = uDirt.x > 0.02 ? smoothstep(-0.05,0.40,thick)*0.030 + a2.b*dm*0.022 : 0.0; hM += gearH; vec3 sX = dFdx(-vViewPosition), sY = dFdy(-vViewPosition), R1 = cross(sY,normal), R2 = cross(normal,sX); float dt0 = dot(sX,R1);
      vec3 gr = sign(dt0)*(clamp(dFdx(hM),-0.009,0.009)*R1+clamp(dFdy(hM),-0.009,0.009)*R2); normal = normalize(abs(dt0)*normal-gr); }` : '',
    metal: 'float metalnessFactor = newM;', shine: vertexMat ? `if (uMirror.w > 0.5 && newR < 0.5) { // rotsen, wagens en vuur in de lak
      vec3 rV = normalize(vWP-cameraPosition), rR = reflect(rV, inverseTransformDirection(normal, viewMatrix)); if (distance(vWP,cameraPosition) < 45.0) { vec4 mi = mirror(vWP+rR*0.35, rR); mi.a *= 1.0-smoothstep(0.2,0.5,newR);
      radiance = mix(radiance, mi.rgb, mi.a);
      #ifdef USE_CLEARCOAT
      clearcoatRadiance = mix(clearcoatRadiance, mi.rgb, mi.a);
      #endif
      } }` : '',
    coat: coat && vertexMat ? 'material.clearcoat *= vMat.w*(1.0-max(dcl,scuff));' : '',
  });
}

// Ondiep water: spiegelt de geschilderde lucht, bruin en doorzichtig aan de rand, met schuim en rimpels.
export function waterMaterial() {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: U, vertexShader: 'varying vec3 w; void main(){ vec4 p=modelMatrix*vec4(position,1.0); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
    fragmentShader: /* glsl */ `varying vec3 w; uniform sampler2D tBake,tGround,tSand,tRock,tSky; uniform vec3 uSun,uSunC,uAmb; uniform float uTime,uLush,uSnow,uLava,uSpring,uShift; ${BAKE_UV} ${HAZE} ${MIRROR}
${noLamps()}${FIRELIGHT}
    void main(){ vec2 b=bakeUv(w.xz); float dep=w.y-texture2D(tGround,b).r; if(dep<0.004) discard; vec4 bk=texture2D(tBake,b); vec3 v=w-cameraPosition; float ds=length(v); vec3 V=v/ds;
      vec4 n1=texture2D(tRock,w.xz*0.10+uTime*vec2(0.020,0.013)), n2=texture2D(tSand,w.xz*0.23-uTime*vec2(0.017,0.026)); vec2 rp=((n1.rg-0.5)*0.34+(n2.rg-0.5)*0.22)*mix(1.0,0.42,uMirror.x); vec3 N=normalize(vec3(rp.x,1.0,rp.y)); vec3 R=reflect(V,N); R.y=max(abs(R.y),0.03);
      float fr=mix(0.04,0.08,uMirror.x)+0.92*pow(1.0-max(dot(-V,N),0.0),mix(5.0,3.6,uMirror.x)); vec3 sk=textureLod(tSky,vec2(atan(R.z,R.x)/6.2831853+0.5,asin(R.y)/3.14159265+0.5),2.0).rgb;
      vec3 body=mix(vec3(0.30,0.19,0.11),vec3(0.075,0.085,0.065),smoothstep(0.0,0.5,dep))*(0.35*uAmb+1.5*bk.r*uSunC); body=mix(body,mix(vec3(0.13,0.095,0.045),vec3(0.030,0.060,0.040),smoothstep(0.0,0.45,dep))*(0.35*uAmb+1.2*bk.r*uSunC),uLush); body=mix(body,mix(vec3(0.13,0.24,0.28),vec3(0.018,0.065,0.085),smoothstep(0.0,0.45,dep))*(0.4*uAmb+1.2*bk.r*uSunC),uSnow); body=mix(body,mix(vec3(0.42,0.36,0.10),vec3(0.035,0.24,0.23),smoothstep(0.0,0.35,dep))*(0.4*uAmb+1.0*bk.r*uSunC),uLava); /* warme bron: turkoois met een gele zwavelrand */ sk*=1.0-0.62*uLush; // in het oerwoud spiegelt vooral het bladerdak
      if(uSpring>0.5){ /* hete bron: diep blauw in het midden, dan turkoois, groen, geel en oranje naar de kant */ float e=dep+(n1.b-0.5)*0.25; vec3 hb=mix(vec3(0.60,0.24,0.035),vec3(0.62,0.50,0.10),smoothstep(0.02,0.16,e)); hb=mix(hb,vec3(0.16,0.50,0.34),smoothstep(0.16,0.45,e)); hb=mix(hb,vec3(0.035,0.42,0.52),smoothstep(0.45,1.3,e)); hb=mix(hb,vec3(0.010,0.15,0.42),smoothstep(1.8,5.5,e)); body=hb*(0.45*uAmb+1.25*bk.r*uSunC);
        float boil=smoothstep(-3.4,-0.2,uShift)*(1.0-smoothstep(3.0,7.0,uShift)); if(boil>0.0){ float q=texture2D(tRock,w.xz*0.05+uTime*vec2(0.07,-0.05)).b*0.6+texture2D(tSand,w.xz*0.16-uTime*vec2(0.10,0.06)).b*0.5; body=mix(body,vec3(0.80,0.88,0.90)*(0.4*uAmb+1.1*bk.r*uSunC),smoothstep(0.72-0.40*boil,0.80-0.25*boil,q)*boil); } }
      float foam=smoothstep(0.10,0.0,dep)*smoothstep(0.45,0.62,n1.b*0.6+n2.b*0.4+0.10*sin(uTime*1.3+w.x)); 
      sk*=(0.30+0.42*bk.g)*(1.0-0.45*uSpring); if(ds<160.0){ vec4 mi=mirror(w,R); sk=mix(sk,mi.rgb,mi.a); }
      vec3 c=mix(body,sk,fr)+fireLight(w,N)*(body+0.05)+vec3(1.0,0.76,0.48)*uSunC*pow(max(dot(R,uSun),0.0),260.0)*9.0*bk.r; c=mix(c,vec3(0.85,0.74,0.62)*(0.3*uAmb+0.9*bk.r*uSunC),foam*0.55);
      float a=clamp(smoothstep(0.0,0.16,dep)*0.80+fr*0.6+foam*0.4,0.0,0.96)*smoothstep(0.0,0.03,dep); c=mix(c,hazeColor(V),hazeAmount(v,cameraPosition.y)); gl_FragColor=vec4(c,a); }` });
}

// ---------- lucht ----------
const NIGHTSKY = /* glsl */ `
// ondergaande zon: oranje aan de horizon, paars erboven, wolken die van onderen gloeien
vec3 duskS(vec3 d, float disc){
  float y = max(d.y,0.0), s = max(dot(d,uSun),0.0), w = 0.5+0.5*dot(normalize(d.xz+1e-4),normalize(uSun.xz));
  vec3 c = mix(mix(vec3(0.34,0.25,0.42),vec3(1.05,0.44,0.20),w), mix(vec3(0.045,0.055,0.17),vec3(0.13,0.12,0.30),w), pow(y,0.52));
  c = mix(c, hazeColor(d), exp(-y*8.0)); c += vec3(1.0,0.38,0.10)*pow(s,6.0)*0.75+vec3(1.0,0.66,0.30)*pow(s,60.0)*1.7;
  vec2 uv = d.xz/(y+0.15); float f = fb(uv*0.5+vec2(1.7,4.1)), ci = fb(vec2(uv.x*0.45+f*1.5,uv.y*1.9+f)), cl = smoothstep(0.42,0.74,ci*0.7+f*0.4)*smoothstep(0.015,0.16,y), cu = smoothstep(0.50,0.70,fb(uv*1.1+11.0))*smoothstep(0.02,0.12,y)*(1.0-smoothstep(0.45,0.9,y)), sh = smoothstep(0.42,0.85,fb(uv*1.1+11.0-uSun.xz*0.20));
  vec3 lit = mix(vec3(0.62,0.20,0.30),vec3(1.9,0.66,0.20),w*w)*(0.8+1.5*pow(s,5.0)); c = mix(c,lit,cl*0.66); c = mix(c,mix(lit,vec3(0.17,0.12,0.22),sh),cu*0.80); return c; }
// heldere nacht: sterren, melkweg en een maan achter dunne wolken
vec3 nightS(vec3 d, float disc){
  float y = max(d.y,0.0), s = max(dot(d,uSun),0.0); vec3 c = mix(vec3(0.028,0.042,0.082), vec3(0.0045,0.0080,0.024), pow(y,0.5)); c = mix(c, hazeColor(d), exp(-y*7.0)); c += vec3(0.10,0.15,0.26)*pow(s,16.0)*0.55+vec3(0.30,0.38,0.52)*pow(s,220.0)*0.8;
  vec2 uv = d.xz/(y+0.20); float f = fb(uv*0.6+9.0), cl = smoothstep(0.50,0.80,f*0.6+fb(vec2(uv.x*0.6+f,uv.y*1.7)*1.1)*0.5)*smoothstep(0.02,0.2,y);
  if (disc < 0.5) { float up = smoothstep(0.02,0.25,d.y), band = exp(-pow(dot(d,normalize(vec3(0.35,0.52,-0.78)))*4.2,2.0)); c += vec3(0.050,0.056,0.085)*band*fb(d.xy*5.0+d.z*4.0)*up*0.9;
    for (int k=0;k<2;k++){ vec3 q = d*(110.0+float(k)*90.0), i = floor(q), g = q-i-0.5; float h = h12(i.xy+i.z*17.3), r = h12(i.yz+i.x*31.7); vec3 o = (vec3(r,fract(r*17.0),fract(r*91.0))-0.5)*0.5; float b = step(0.962-0.030*band,h)*smoothstep(0.23,0.0,length(g-o)); c += b*mix(vec3(0.62,0.74,1.0),vec3(1.0,0.82,0.62),fract(r*7.0))*(0.10+0.75*pow(fract(h*331.0),5.0))*up*(1.0-cl*0.9); } }
  c = mix(c, vec3(0.045,0.060,0.100)*(0.45+3.2*pow(s,7.0)), cl*0.75); return c; }
// onweer: dichte, laaghangende wolken met lichtere rafels
vec3 stormS(vec3 d, float disc){
  float y = max(d.y,0.0); vec2 uv = d.xz/(y+0.22); float f = fb(uv*0.55+vec2(5.0,2.0)), g = fb(uv*1.05+f*1.9+3.0), h = fb(uv*2.7-f*1.2);
  vec3 c = mix(vec3(0.060,0.070,0.085), vec3(0.235,0.265,0.290), smoothstep(0.28,0.78,g*0.65+h*0.35)); c *= mix(1.15,0.62,smoothstep(0.1,0.8,y))*(0.62+0.75*smoothstep(0.35,0.65,f)); return mix(c, hazeColor(d), exp(-y*9.0)); }
`;
// per licht: functie, kleur onder de horizon, en de scherpe zon of maan in de koepel
const SKIES = {
  hoog: ['airS', '0.50,0.56,0.64', 'c+=vec3(1.0,0.90,0.74)*60.0*smoothstep(0.99962,0.99985,s);'],
  hoogavond: ['airS', '0.40,0.30,0.30', 'c+=vec3(1.0,0.52,0.20)*40.0*smoothstep(0.99930,0.9995,s);'],
  dag: ['dayS', '0.42,0.22,0.12', 'c+=vec3(1.0,0.86,0.62)*50.0*smoothstep(0.99955,0.9998,s)*(1.0-veil)*(1.0-veil);'],
  avond: ['duskS', '0.26,0.11,0.09', 'c+=vec3(1.0,0.50,0.18)*34.0*smoothstep(0.99925,0.9995,s)*(1.0-veil)*(1.0-veil);'],
  nacht: ['nightS', '0.012,0.014,0.024', 'if(s>0.9985){ vec3 mx=normalize(cross(uSun,vec3(0.0,1.0,0.0))), my=cross(mx,uSun); vec2 m=vec2(dot(n,mx),dot(n,my))/0.036; float r=dot(m,m); c+=vec3(0.92,0.96,1.0)*1.5*(1.0-smoothstep(0.90,1.0,r))*(1.0-0.45*smoothstep(0.2,0.8,0.5+0.25*sin(m.x*5.0+1.3)*sin(m.y*4.1+m.x*2.0)+0.2*sin(m.x*11.0+m.y*9.0)))*(1.0-0.35*r)*(1.0-veil); }'],
  // volle maan boven de wolken, recht voor je: veel groter dan echt, met vlekken en een krans
  maan: ['nightS', '0.012,0.014,0.024', 'if(s>0.90){ vec3 mx=normalize(cross(uSun,vec3(0.0,1.0,0.0))), my=cross(mx,uSun); vec2 m=vec2(dot(n,mx),dot(n,my))/0.078; float r=dot(m,m), k=1.0-smoothstep(0.955,1.0,r), sea=smoothstep(0.40,0.60,textureLod(tRock,m*0.085+vec2(0.31,0.62),1.0).b*0.62+textureLod(tRock,m*0.23+0.11,1.0).b*0.38); c+=vec3(0.30,0.42,0.72)*(exp(-max(sqrt(r)-1.0,0.0)*1.5)*0.085+exp(-max(sqrt(r)-1.0,0.0)*6.0)*0.10)*(1.0-veil); c=mix(c,vec3(0.94,0.97,1.0)*1.9*mix(1.0,0.50,sea)*(0.70+0.30*sqrt(max(1.0-r,0.0))),k*(1.0-veil)); }'],
  onweer: ['stormS', '0.075,0.070,0.066', ''],
};
export const SKY = /* glsl */ `
float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*0.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),f.x),f.y); }
float fb(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<6;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.7; a*=0.5; } return s; }
${NIGHTSKY}
vec3 dayS(vec3 d, float disc){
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
export function makeSky(renderer, size, light = 'dag') {
  const [name, ground, disc] = SKIES[air ? (upper(light) === 'dag' ? 'hoog' : 'hoogavond') : ridge && light === 'nacht' ? 'maan' : upper(light)], low = air ? lowSun(sunDir.toArray(), upper(light)) : null;
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sc = new THREE.Scene();
  const mat = (sunny) => new THREE.ShaderMaterial({ depthTest: false, uniforms: { ...(low && { uLow: { value: new THREE.Vector3(...low) }, uPow: { value: new THREE.Vector3(...low.slice(3)) } }), uSun: U.uSun, uHaze: U.uHaze, fogColor: U.fogColor, fogNear: { value: 0 }, fogFar: { value: 0 } }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.0,1.0); }', fragmentShader: `varying vec2 v; uniform vec3 uSun; ${HAZE} ${SKY} ${low ? AIR : ''}\nvoid main(){ float a=(v.x-0.5)*6.2831853, b=(v.y-0.5)*3.14159265; vec3 d=vec3(cos(b)*cos(a), sin(b), cos(b)*sin(a)); gl_FragColor=vec4(d.y<-0.02 && ${sunny}.0<0.5 ? mix(hazeColor(d),vec3(${ground}),0.7) : ${name}(d,${sunny}.0),1.0); }` });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat(0)); quad.frustumCulled = false; sc.add(quad);
  const rt = (w) => new THREE.WebGLRenderTarget(w, w / 2, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping });
  const big = rt(size); renderer.setRenderTarget(big); renderer.render(sc, cam);
  const small = rt(256); renderer.setRenderTarget(small); renderer.render(sc, cam); renderer.setRenderTarget(null);
  small.texture.mapping = THREE.EquirectangularReflectionMapping;
  const pm = new THREE.PMREMGenerator(renderer), envRt = pm.fromEquirectangular(small.texture), env = envRt.texture; small.dispose();
  let dim = null; if (lid) { // onder het wolkendek spiegelt alles een grijze lucht
    const m = new THREE.ShaderMaterial({ depthTest: false, uniforms: { uSun: U.uSun, uHaze: U.uHaze, fogColor: U.fogColor, fogNear: { value: 0 }, fogFar: { value: 0 } }, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.0,1.0); }', fragmentShader: `varying vec2 v; uniform vec3 uSun; ${HAZE} void main(){ float a=(v.x-0.5)*6.2831853, b=(v.y-0.5)*3.14159265; vec3 d=vec3(cos(b)*cos(a), sin(b), cos(b)*sin(a)), c=hazeColor(normalize(vec3(d.x,0.0,d.z)+1e-4)); gl_FragColor=vec4(d.y<0.0?c*mix(0.8,0.4,smoothstep(0.0,-0.4,d.y)):c*(1.0+0.45*d.y),1.0); }` });
    const old = quad.material; quad.material = m; const t = rt(128); renderer.setRenderTarget(t); renderer.render(sc, cam); renderer.setRenderTarget(null); t.texture.mapping = THREE.EquirectangularReflectionMapping; dim = { sky: t, env: pm.fromEquirectangular(t.texture) }; m.dispose(); quad.material = old; }
  pm.dispose(); quad.geometry.dispose(); quad.material.dispose(); U.tSky.value = big.texture;
  // koepel: uit de gebakken textuur, met een scherpe zonneschijf in de shader
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { t: { value: big.texture }, uSun: U.uSun, uHaze: U.uHaze, uBolt: U.uBolt, tRock: U.tRock, tStorm: U.tStorm, fogColor: U.fogColor, fogNear: U.fogNear, fogFar: U.fogFar, uTime: U.uTime }, vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.0); gl_Position=p.xyww; }',
    fragmentShader: `varying vec3 d; uniform sampler2D t,tRock,tStorm; uniform vec3 uSun; uniform vec4 uBolt; uniform float uTime; ${HAZE} void main(){ vec3 n=normalize(d); vec2 uv=vec2(atan(n.z,n.x)/6.2831853+0.5, asin(clamp(n.y,-1.0,1.0))/3.14159265+0.5); vec3 c=textureLod(t,uv,0.0).rgb; if(n.y<0.004) c=hazeColor(n); else if(uHaze[6].w>0.0) c*=1.0-uHaze[6].w*(1.0-smoothstep(0.0,0.6,n.y)); /* de heldere band boven het wolkendek even gedempt als de nevel eronder */ float s=dot(n,uSun); float veil=0.0; if(fogNear>0.001){ float az=atan(n.z,n.x), top=130.0/(fogFar+70.0)*(1.0+0.16*sin(az*7.0+uTime*0.10)+0.10*sin(az*17.0-uTime*0.17)+0.06*sin(az*39.0+uTime*0.3)); float wall=1.0; if(uHaze[2].w<0.5){ /* de zandwand: opbollende, rollende wolken. Hele getallen langs de horizon, anders zie je een naad */ float u=az/6.2831853, roll=uTime*0.006; float b1=textureLod(tStorm,vec2(u*3.0+roll*0.4,n.y*0.9-roll),0.0).g, b2=textureLod(tStorm,vec2(u*8.0-roll*0.7,n.y*2.4-roll*2.0+b1*0.12),0.0).g, bil=b1*0.65+b2*0.35; top*=0.60+0.90*bil; wall=mix(1.0,mix(0.74,1.14,smoothstep(0.20,0.75,bil)),smoothstep(0.0,120.0,fogFar)*0.9+0.1); } veil=fogNear*(1.0-smoothstep(top*0.72,top*1.12+0.03,n.y))*mix(1.0,0.90,clamp(n.y,0.0,1.0)); c=mix(c,hazeColor(n)*wall*(0.86+0.14*sin(az*23.0+n.y*31.0+uTime*0.25)*(1.0-smoothstep(0.0,300.0,300.0-fogFar))),veil); if(uHaze[2].w>0.5&&n.y>0.0){ /* orkaan: wolkenbanden die om je heen draaien, met een scherpe donkere onderrand */ float y=n.y+0.16, w=uTime*0.022; vec2 q=n.xz/y*0.05; float ro=length(q); w+=1.6*exp(-ro*9.0); q=mat2(cos(w),-sin(w),sin(w),cos(w))*q; float c1=textureLod(tRock,q+0.3,2.0).b, c2=textureLod(tRock,q*2.7+c1*0.22+uTime*0.004,1.0).b, cl=smoothstep(0.30,0.72,c1*0.62+c2*0.38); c=mix(c,hazeColor(n)*mix(0.26,1.25,cl),veil*smoothstep(0.0,0.20,n.y)*0.92); veil=min(1.0,veil*1.4); /* de zon is helemaal weg */ } } if(uHaze[5].w>0.0){ c=mix(c,uHaze[5].rgb,uHaze[5].w); veil=max(veil,uHaze[5].w); } /* de stofwand groeit boven de horizon uit */ if(uBolt.w>0.001) c+=(c*5.0+vec3(0.05,0.06,0.09))*uBolt.w*(0.30+1.7*pow(max(dot(n,normalize(uBolt.xyz)),0.0),5.0)); /* bliksem: de wolken gloeien op van binnenuit */ ${disc} gl_FragColor=vec4(c,1.0); }` }));
  dome.frustumCulled = false; dome.renderOrder = 5;
  return { env, dome, side(up) { if (!dim) return env; U.tSky.value = up ? big.texture : dim.sky.texture; return up ? env : dim.env.texture; }, dispose() { dim?.sky.dispose(); dim?.env.dispose(); dome.removeFromParent(); dome.geometry.dispose(); dome.material.dispose(); big.dispose(); envRt.dispose(); } };
}
