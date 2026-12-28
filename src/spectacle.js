// Het leven op de baan in beeld: publiek dat juicht en opzij springt, tenten, breekbare spullen, vallende rotsen en helikopters.
// Waar alles staat en hoe het beweegt, bepaalt life.js.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { clamp, smooth } from './noise.js';
import { propMaterial, U } from './shading.js';
import { Field } from './culling.js';
import { rockGeo } from './landscape.js';
import { DUST, SMOKE } from './effects.js';
import { Craters } from './craters.js';
import { BARREL, CRATE, PLANK, SIGN, TYRE } from './life.js';

const paint = (g, c) => { if (g.index) g = g.toNonIndexed(); const k = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const box = (w, h, l, x, y, z, c) => paint(new THREE.BoxGeometry(w, h, l).translate(x, y, z), c);

// ---------- mensen ----------
// aB: bot (0 lijf, 1 en 2 armen, 3 vlag) en kleurvak (0 shirt, 1 broek, 2 huid, 3 haar of pet, 4 vlagdoek, 5 stok)
function person(fine, flag) {
  const out = [], add = (g, bone, pal) => { if (g.index) g = g.toNonIndexed(); g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 2); for (let i = 0; i < n; i++) a.set([bone, pal], i * 2); g.setAttribute('aB', new THREE.BufferAttribute(a, 2)); out.push(g); }, cyl = (r1, r0, h, n, x, y, z, open = true) => new THREE.CylinderGeometry(r1, r0, h, n, 1, open).translate(x, y, z);
  if (fine) {
    for (const s of [-1, 1]) { add(cyl(0.085, 0.06, 0.82, 5, s * 0.1, 0.43, 0), 0, 1); add(new THREE.BoxGeometry(0.1, 0.08, 0.24).translate(s * 0.1, 0.04, 0.05), 0, 3); add(cyl(0.05, 0.04, 0.34, 5, s * 0.235, 1.25, 0), s < 0 ? 1 : 2, 0); add(cyl(0.038, 0.034, 0.32, 5, s * 0.235, 0.93, 0, false), s < 0 ? 1 : 2, 2); }
    add(cyl(0.2, 0.165, 0.6, 7, 0, 1.13, 0, false).scale(1, 1, 0.68), 0, 0); add(cyl(0.05, 0.055, 0.1, 5, 0, 1.47, 0), 0, 2); add(new THREE.IcosahedronGeometry(0.112, 1).scale(0.92, 1.12, 1).translate(0, 1.6, 0), 0, 2); add(new THREE.SphereGeometry(0.125, 7, 3, 0, 6.29, 0, 1.45).translate(0, 1.625, -0.012), 0, 3);
  } else {
    add(cyl(0.17, 0.1, 0.85, 4, 0, 0.42, 0), 0, 1); add(cyl(0.2, 0.17, 0.62, 4, 0, 1.13, 0, false), 0, 0); add(new THREE.OctahedronGeometry(0.15).translate(0, 1.6, 0), 0, 2); for (const s of [-1, 1]) add(cyl(0.05, 0.04, 0.62, 3, s * 0.235, 1.1, 0), s < 0 ? 1 : 2, 0);
  }
  if (flag) { add(cyl(0.018, 0.022, 2.4, 4, 0.235, 0.05, 0), 2, 5); add(new THREE.PlaneGeometry(1.25, 0.8, fine ? 6 : 3, 1).translate(0.235 + 0.64, -0.72, 0), 2, 4); }
  return mergeGeometries(out);
}
const PEOPLE = {
  vpars: 'attribute vec2 aB; uniform vec4 uCars[4];',
  // Elke toeschouwer beweegt in zijn eigen maat. Hoe dichter de wagens, hoe wilder; wie te dichtbij staat springt opzij.
  vert: /* glsl */ `vec3 at0 = instanceMatrix[3].xyz; float sd = fract(sin(dot(at0.xz,vec2(12.9898,78.233)))*43758.5453), s2 = fract(sd*57.31), s3 = fract(sd*191.7), ex = 0.16, hop = 0.0; vec2 dodge = vec2(0.0);
    for (int i = 0; i < 4; i++) { vec2 d = at0.xz-uCars[i].xy; float l = length(d); ex = max(ex, (1.0-smoothstep(14.0,58.0,l))*uCars[i].w); float k = max(0.0, uCars[i].z-l); dodge += d/max(l,0.05)*k; hop = max(hop, sin(clamp(k*1.1,0.0,3.14159))); }
    float tm = uTime*(5.0+3.0*s2)+sd*40.0, wild = smoothstep(s2*0.75, s2*0.75+0.25, ex);
    if (aB.x > 0.5) { float side = aB.x < 1.5 ? -1.0 : 1.0, up = aB.x > 1.5 && FLAG > 0.5 ? 2.55+0.35*sin(tm*0.55) : mix(0.12+0.05*sin(tm*0.2), (s3 > 0.35 || side > 0.0 ? 2.65 : 1.2)+0.38*sin(tm+side), wild); vec2 q = transformed.xy-vec2(side*0.2,1.4); float ca = cos(up*side), sa = sin(up*side);
      if (aB.y > 3.5 && aB.y < 4.5) transformed.z += sin(uTime*7.0+q.x*5.0+sd*20.0)*0.16*clamp((q.x-0.04)*1.2,0.0,1.0); transformed.xy = vec2(side*0.2,1.4)+vec2(q.x*ca-q.y*sa, q.x*sa+q.y*ca); }
    transformed.y += abs(sin(tm*0.5))*0.26*wild*step(0.3,s3) + hop*0.45; transformed.x += sin(tm*0.31)*0.03*transformed.y;
    vec3 dv = vec3(dodge.x,0.0,dodge.y); transformed += vec3(dot(instanceMatrix[0].xyz,dv),0.0,dot(instanceMatrix[2].xyz,dv))/dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz);`,
  col: /* glsl */ `{ float h = aB.y < 0.5 ? s2 : aB.y < 1.5 ? s3 : aB.y < 2.5 ? fract(sd*17.0) : fract(sd*83.0); float k = floor(h*6.0);
    vC = aB.y < 0.5 ? (k<1.0?vec3(0.52,0.06,0.03):k<2.0?vec3(0.75,0.68,0.55):k<3.0?vec3(0.04,0.16,0.20):k<4.0?vec3(0.72,0.33,0.03):k<5.0?vec3(0.05,0.05,0.055):vec3(0.20,0.25,0.12)) : aB.y < 1.5 ? (k<2.0?vec3(0.05,0.07,0.13):k<4.0?vec3(0.22,0.16,0.10):vec3(0.045,0.04,0.04)) : aB.y < 2.5 ? mix(vec3(0.12,0.055,0.03),vec3(0.62,0.36,0.24),h) : aB.y < 3.5 ? (k<3.0?vec3(0.03,0.02,0.015):k<4.0?vec3(0.45,0.06,0.03):k<5.0?vec3(0.55,0.48,0.36):vec3(0.14,0.07,0.03)) : aB.y < 4.5 ? (k<2.0?vec3(0.55,0.05,0.02):k<4.0?vec3(0.75,0.36,0.03):vec3(0.06,0.30,0.34)) : vec3(0.25,0.20,0.15); }`,
};
function crowdMaterials(flag, cars) {
  const F = `#define FLAG ${flag ? '1.0' : '0.0'}\n`, mat = propMaterial({ side: flag ? THREE.DoubleSide : THREE.FrontSide }, { key: 'publiek' + flag, uniforms: { uCars: cars }, vpars: F + PEOPLE.vpars, vary: 'varying vec3 vC;', vert: PEOPLE.vert + PEOPLE.col, color: 'diffuseColor.rgb = vC;' });
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); depth.onBeforeCompile = (s) => { s.uniforms.uCars = cars; s.uniforms.uTime = U.uTime; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime;\n${F}${PEOPLE.vpars}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${PEOPLE.vert}`); }; depth.customProgramCacheKey = () => 'publiekschaduw' + flag; return [mat, depth];
}

// ---------- kamp ----------
function tent(c) { // koepeltent met luifel
  const g = new THREE.SphereGeometry(1.55, 10, 5, 0, 6.2832, 0, 1.5708).scale(1, 0.92, 1.2); g.computeVertexNormals(); const q = paint(g, c), a = q.attributes.color, p = q.attributes.position; for (let i = 0; i < p.count; i += 3) { const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3, k = Math.floor((Math.atan2(z / 1.2, x) / 6.2832 + 0.5) * 5) & 1 ? 1 : 0.55; for (let j = 0; j < 3; j++) a.setXYZ(i + j, a.getX(i + j) * k, a.getY(i + j) * k, a.getZ(i + j) * k); }
  return mergeGeometries([q, box(1.0, 1.05, 0.06, 0, 0.5, 1.72, 0x15110e), box(1.5, 0.05, 1.1, 0, 1.22, 2.0, 0xded0b4), ...[-0.7, 0.7].map((x) => box(0.05, 1.25, 0.05, x, 0.6, 2.5, 0x4a4038)), box(0.45, 0.4, 0.45, 1.75, 0.2, 1.6, 0x9b7a54)]);
}
function bus(c) { const w = []; for (const x of [-0.95, 0.95]) for (const z of [-1.45, 1.45]) w.push(paint(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 12).rotateZ(Math.PI / 2).translate(x, 0.36, z), 0x141312), paint(new THREE.CylinderGeometry(0.17, 0.17, 0.26, 8).rotateZ(Math.PI / 2).translate(x, 0.36, z), 0x8a857c)); return mergeGeometries([box(1.9, 0.78, 4.5, 0, 0.8, 0, c), box(1.86, 0.74, 4.2, 0, 1.52, -0.1, 0xded0b4), box(1.9, 0.44, 3.4, 0, 1.55, -0.2, 0x11161a), box(1.6, 0.5, 0.06, 0, 1.52, 2.0, 0x11161a), box(1.6, 0.1, 3.0, 0, 1.98, -0.3, 0x4a4038), box(0.9, 0.3, 1.1, -0.2, 2.15, -0.8, 0x77593c), box(0.6, 0.24, 0.7, 0.3, 2.12, 0.5, 0x1d5c63), box(2.0, 0.14, 0.12, 0, 0.5, 2.3, 0x2a2724), ...[-0.65, 0.65].map((x) => box(0.3, 0.2, 0.05, x, 0.9, 2.27, 0xf3e6c6)), ...w]); }

// ---------- losse stukken ----------
function shapes() {
  const W = 0xffffff, drum = (() => { const p = [[0, -0.5], [0.46, -0.5], [0.5, -0.47], [0.47, -0.44], [0.47, -0.19], [0.5, -0.165], [0.47, -0.14], [0.47, 0.14], [0.5, 0.165], [0.47, 0.19], [0.47, 0.44], [0.5, 0.47], [0.46, 0.5], [0.44, 0.46], [0, 0.46]].map(([x, y]) => new THREE.Vector2(x, y)), g = paint(new THREE.LatheGeometry(p, 12), W), P = g.attributes.position, C = g.attributes.color; for (let i = 0; i < P.count; i += 3) { const y = (P.getY(i) + P.getY(i + 1) + P.getY(i + 2)) / 3, k = Math.abs(y) < 0.13 ? 1.5 : Math.abs(y) > 0.44 ? 0.55 : 1; for (let j = 0; j < 3; j++) C.setXYZ(i + j, k, k, k); } return g; })();
  const crate = [box(0.9, 0.9, 0.9, 0, 0, 0, 0xb9b9b9)], e = 0.45, t = 0.12; for (const a of [-1, 1]) for (const b of [-1, 1]) crate.push(box(t, 1, t, a * e, 0, b * e, W), box(1, t, t, 0, a * e, b * e, W), box(t, t, 1, a * e, b * e, 0, W)); for (const a of [-1, 1]) crate.push(paint(new THREE.BoxGeometry(0.1, 1.15, 0.05).rotateZ(0.785).translate(0, 0, a * 0.46), W), paint(new THREE.BoxGeometry(0.05, 1.15, 0.1).rotateX(0.785).translate(a * 0.46, 0, 0), W));
  return { [PLANK]: box(1, 1, 1, 0, 0, 0, W), [BARREL]: drum, [TYRE]: paint(new THREE.TorusGeometry(0.345, 0.155, 7, 14).rotateX(Math.PI / 2).scale(1, 3.2, 1), W), [CRATE]: mergeGeometries(crate) };
}
function signTexture() { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d'); c.fillStyle = '#14100d'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#f0a21a'; c.beginPath(); c.moveTo(64, 8); c.lineTo(122, 114); c.lineTo(6, 114); c.fill(); c.fillStyle = '#14100d'; c.beginPath(); c.moveTo(30, 106); c.lineTo(46, 58); c.lineTo(58, 74); c.lineTo(66, 106); c.fill(); for (const [x, y, r] of [[70, 60, 7], [82, 80, 8], [94, 100, 7], [76, 100, 5]]) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); } const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }

// Instanties die elk beeld opnieuw gevuld worden met alleen wat zichtbaar is
class Pool {
  constructor(scene, geo, mat, max, { color = false, cast = false } = {}) { const m = (this.m = new THREE.InstancedMesh(geo, mat, Math.max(1, max))); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (color) { m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, max) * 3), 3).setUsage(THREE.DynamicDrawUsage); } m.frustumCulled = false; m.castShadow = cast; m.receiveShadow = true; m.count = 0; m.visible = false; scene.add(m); this.n = 0; }
  put(p, q, s, c) { const o = this.n++ * 16, A = this.m.instanceMatrix.array, [x, y, z, w] = q, [a, b, d] = s; A[o] = (1 - 2 * (y * y + z * z)) * a; A[o + 1] = 2 * (x * y + z * w) * a; A[o + 2] = 2 * (x * z - y * w) * a; A[o + 3] = 0; A[o + 4] = 2 * (x * y - z * w) * b; A[o + 5] = (1 - 2 * (x * x + z * z)) * b; A[o + 6] = 2 * (y * z + x * w) * b; A[o + 7] = 0; A[o + 8] = 2 * (x * z + y * w) * d; A[o + 9] = 2 * (y * z - x * w) * d; A[o + 10] = (1 - 2 * (x * x + y * y)) * d; A[o + 11] = 0; A[o + 12] = p[0]; A[o + 13] = p[1]; A[o + 14] = p[2]; A[o + 15] = 1; if (c) this.m.instanceColor.array.set(c, (this.n - 1) * 3); }
  flush() { const { m, n } = this; m.count = n; m.visible = n > 0; if (n) for (const [a, k] of [[m.instanceMatrix, 16], [m.instanceColor, 3]]) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, n * k); a.needsUpdate = true; } this.n = 0; }
}

// ---------- helikopter ----------
// aR: 0 romp, 1 hoofdrotor, 2 staartrotor. Alles in een vorm; de rotors draaien in de shader.
function heliGeo(c) {
  const out = [], add = (g, col, r = 0) => { g = paint(g, col); g.setAttribute('aR', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(r), 1)); out.push(g); }, B = (w, h, l, x, y, z, col, r) => add(new THREE.BoxGeometry(w, h, l).translate(x, y, z), col, r);
  const egg = (sx, sy, sz, x, y, z, col, ...a) => { const g = new THREE.SphereGeometry(1, 16, 10, ...a).scale(sx, sy, sz).translate(x, y, z); add(g, col); };
  egg(0.98, 1.02, 2.0, 0, 0, 0.35, c); egg(0.90, 0.88, 1.35, 0, 0.16, 1.18, 0x0e1418); egg(0.55, 0.42, 1.25, 0, 1.0, -0.35, c); B(1.7, 0.12, 2.6, 0, -0.55, 0.1, 0xded0b4);
  add(new THREE.CylinderGeometry(0.13, 0.36, 4.6, 9).rotateX(-Math.PI / 2 + 0.05).translate(0, 0.42, -3.6), c); B(0.09, 1.35, 0.75, 0, 0.95, -5.75, 0xded0b4); B(0.08, 0.6, 0.5, 0, 0.1, -5.7, c); B(1.9, 0.07, 0.42, 0, 0.42, -4.7, 0xded0b4);
  for (const s of [-1, 1]) { add(new THREE.CylinderGeometry(0.055, 0.055, 3.5, 6).rotateX(Math.PI / 2).translate(s * 1.05, -1.45, 0.25), 0x1a1816); for (const z of [-0.6, 1.0]) add(new THREE.CylinderGeometry(0.045, 0.045, 1.0, 5).rotateZ(s * 0.5).translate(s * 0.84, -1.05, z), 0x1a1816); }
  B(0.5, 0.35, 0.5, 0.0, -1.05, 1.5, 0x14100d); egg(0.17, 0.17, 0.2, 0, -1.08, 1.78, 0x050607); // camera onder de neus
  add(new THREE.CylinderGeometry(0.09, 0.13, 0.6, 7).translate(0, 1.55, 0), 0x2a2724); for (let k = 0; k < 4; k++) add(new THREE.BoxGeometry(5.1, 0.045, 0.27).translate(2.65, 1.86, 0).rotateY((k * Math.PI) / 2), 0x1a1816, 1); for (let k = 0; k < 2; k++) add(new THREE.BoxGeometry(0.05, 0.95, 0.12).translate(0, 0.5, 0).rotateX(k * Math.PI).translate(0.16, 0.95, -5.9), 0x1a1816, 2);
  return mergeGeometries(out);
}

export class Spectacle {
  constructor(world, root, q, culler) {
    const L = (this.life = world.life), scene = (this.scene = new THREE.Group()), cast = q.shadow >= 1024, d = new THREE.Object3D(); root.add(scene); this.world = world; this.cu = culler; this.q = q; this.fields = []; this.cars = { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 0)) }; this.col = new THREE.Color();
    // publiek
    const share = q.high ? 1 : q.shadow >= 1024 ? 0.75 : 0.45, folk = L.crowd.slice(0, Math.round(L.crowd.length * share)), mk = (p) => { d.position.set(p.x, p.y - 0.03, p.z); d.rotation.set(0, p.yaw, 0); d.scale.setScalar(p.s ?? 1); d.updateMatrix(); return { m: d.matrix.clone(), r: 2.2 }; };
    for (const flag of [0, 1]) { const l = folk.filter((p) => !!p.flag === !!flag).map(mk); if (!l.length) continue; const [mat, depth] = crowdMaterials(flag, this.cars), f = new Field(scene, l, { geo: person(true, flag), lod: person(false, flag), lodAt: q.high ? 34 : 15, mat, max: () => (flag ? 190 : 150) * q.view, cast }); f.near.customDepthMaterial = depth; this.folk = [...(this.folk || []), f]; }
    // tenten en busjes: per soort en kleur een tekenopdracht, dus maar twee kleuren van elk
    const cm = propMaterial({ vertexColors: true }, { key: 'kamp', color: 'extra = diffuseColor.rgb*vec3(1.0,0.60,0.27)*uNight*0.42*smoothstep(2.4,0.3,vLP.y);' }); /* 's nachts brandt er licht in het kamp */ for (const [kind, f] of [['tent', tent], ['bus', bus]]) [0xb3200d, 0x1d5c63].forEach((c, k) => { const l = L.camp.filter((o) => o.kind === kind && (o.c & 1) === k).map((o) => ({ ...mk(o), r: 3 })); if (l.length) this.fields.push(new Field(scene, l, { geo: f(c), mat: cm, max: () => 230 * q.view, cast })); });
    // breekbare spullen: elk los stuk is een instantie
    const G = shapes(), pm = propMaterial({ vertexColors: true }, { key: 'puin', pars: '', color: 'vec3 lq = vLP*vec3(1.7,1.7,1.7); vec4 gr = texture2D(tRock, vec2(lq.x+lq.z, lq.y*0.35)+vWN.xz*0.13); diffuseColor.rgb *= 0.55+0.9*gr.b; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30,0.18,0.11)*uDust, 0.16);' }), max = [0, 0, 0, 0, 0]; for (const o of L.things) for (const p of o.pieces) max[p.g]++;
    const sm = propMaterial({ map: signTexture() }, { key: 'bord' }); this.pools = [PLANK, BARREL, TYRE, CRATE, SIGN].map((g) => new Pool(scene, G[g] || new THREE.BoxGeometry(1, 1, 1), g === SIGN ? sm : pm, max[g], { color: g !== SIGN, cast }));
    for (const o of L.things) for (const p of o.pieces) { this.col.set(p.c); p.rgb = [this.col.r, this.col.g, this.col.b]; }
    // rotsblokken: de tekening zit vast aan de steen en rolt dus mee
    const lush = world.track.look.snow ? 'vec3(0.42,0.66,0.84)' : world.track.look.lush ? 'vec3(0.17,0.16,0.13)' : world.track.look.lava ? 'vec3(0.20,0.18,0.17)' : 'vec3(0.50,0.255,0.150)', bm = propMaterial({}, { tone: true, key: 'blok' + (world.track.look.lush || 0) + (world.track.look.lava || 0), color: `vec3 an = abs(normalize(vLP)); vec2 bu = an.y > max(an.x,an.z) ? vLP.xz : an.x > an.z ? vLP.zy : vLP.xy; vec4 b1 = texture2D(tCliff, bu*0.34), b2 = texture2D(tRock, bu*0.8+0.3); diffuseColor.rgb = ${lush}*(0.30+0.85*b1.b)*(0.45+1.05*b2.b);${world.track.look.lava ? ' extra = vec3(3.4,0.55,0.03)*smoothstep(0.40,0.24,b2.b);' : ''}` });
    this.rocks = [0, 1, 2].map((v) => new Pool(scene, rockGeo(61 + v, 2), bm, 48, { cast }));
    this.craters = L.fury ? new Craters(world, scene) : null;
    // helikopters
    const hm = propMaterial({ vertexColors: true }, { key: 'heli', vpars: 'attribute float aR;', vert: 'if (aR > 0.5) { float w = uTime*(aR < 1.5 ? 31.0 : 47.0), ca = cos(w), sa = sin(w); if (aR < 1.5) transformed.xz = mat2(ca,-sa,sa,ca)*transformed.xz; else transformed.yz = vec2(0.95,-5.9)+mat2(ca,-sa,sa,ca)*(transformed.yz-vec2(0.95,-5.9)); }', color: 'bake = vec4(1.0,1.0,0.0,1.0); float sh = pow(max(dot(reflect(normalize(vWP-cameraPosition), newN), uSun),0.0), 40.0); extra = vec3(1.0,0.72,0.45)*uSunC*sh*1.6;' });
    const blur = new THREE.MeshBasicMaterial({ color: 0x1a1714, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }); this.heli = L.heli.slice(0, q.shadow >= 1024 ? 2 : 1).map((h, k) => { const g = new THREE.Group(), body = new THREE.Mesh(heliGeo([0xb3200d, 0x1d5c63][k]), hm), disc = new THREE.Mesh(new THREE.CircleGeometry(5.2, 28).rotateX(-Math.PI / 2).translate(0, 1.88, 0), blur); disc.renderOrder = 12; g.add(body, disc); g.rotation.order = 'YXZ'; scene.add(g); return { h, g }; });
  }
  // Elk beeld: posities bijwerken en alleen het zichtbare vullen
  update(dt, race, camera) {
    const { life: L, cu, q } = this, cp = camera.position, near = race.cars.map((c) => [Math.hypot(c.p[0] - cp.x, c.p[2] - cp.z), c]).sort((a, b) => a[0] - b[0]);
    this.cars.value.forEach((v, i) => { if (!near[i]) return void v.set(1e5, 1e5, 1, 0); const c = near[i][1], s = Math.hypot(c.v[0], c.v[2]); v.set(c.p[0], c.p[2], c.spec.box[2] + 0.9 + Math.min(1.6, s * 0.06), clamp(0.35 + s / 26 + (c.air > 0.3 ? 0.4 : 0) + (c.wrecked ? 0.6 : 0))); }); for (const f of this.fields) f.update(cu); for (const f of this.folk || []) { if (q.folk) f.update(cu); else f.hide(); }
    const far = 175 * q.view; for (const o of L.things) { const d2 = cu.dist2(o.x, o.z), R = o.kind === 'poort' ? far * 1.8 : far; if (d2 > R * R || !cu.seesAt(o.x, o.z) || !cu.inView(o.x, o.y + 1, o.z, o.rad + (o.broken ? 26 : 1))) continue; for (const p of o.pieces) if (!o.broken || cu.inView(p.p[0], p.p[1], p.p[2], 2.5)) this.pools[p.g].put(p.p, p.q, p.s, p.g === SIGN ? null : p.rgb); } for (const p of this.pools) p.flush();
    for (const b of L.boulders) { if (b.r < 0.3 && cu.dist2(b.p[0], b.p[2]) > 8100) continue; if ((b.fly || cu.seesAt(b.p[0], b.p[2])) && cu.inView(b.p[0], b.p[1], b.p[2], b.r * 1.5)) this.rocks[b.shape % 3].put(b.p, b.q, [b.r * 1.08, b.r, b.r * 1.04]); } for (const p of this.rocks) p.flush();
    this.craters?.update(race.time, cu); L.fly(dt, race); for (const { h, g } of this.heli) { g.position.set(...h.p); g.rotation.set(h.pitch, h.yaw, h.roll); g.visible = cu.inView(...h.p, 7); }
  }
  // Wat er in de wereld gebeurde omzetten in stof, brokstukken, geluid en tekst. Geeft terug hoe hard het beeld schudt.
  effects(dt, race, { parts, sound, fleet, say, bang }) {
    const L = this.life, cp = { x: this.cu.x, z: this.cu.z }, rate = this.q.rate, R = () => Math.random() - 0.5; let shake = 0;
    for (const e of L.events) {
      const d = Math.hypot(e.x - cp.x, e.z - cp.z), at = [e.x, e.y, e.z];
      if (e.t === 'steenslag') { sound.play('rommel', { v: 1.1, at, echo: 0.5 }); say(this.world.track.look.snow ? 'Pas op, vallend ijs' : this.world.track.look.lava ? 'Pas op, gloeiende rotsen' : 'Pas op, steenslag', 1.3); }
      // de uitbarsting: eerst gerommel, dan een knal die je overal hoort en voelt
      if (e.t === 'gerommel') { sound.play('rommel', { v: 0.9, rate: 0.55, echo: 0.4 }); shake = Math.max(shake, 0.45); say('De vulkaan rommelt', 1.8); }
      if (e.t === 'uitbarsting') { sound.play('knal0', { v: 1.1, rate: 0.45, echo: 0.9 }); sound.play('rommel', { v: 1.2, rate: 0.5, wait: 0.25, echo: 0.6 }); shake = Math.max(shake, 1); say('Uitbarsting, pas op voor inslagen', 2.4); }
      if (e.t === 'inslag') { sound.play('knal1', { v: 1.3, at, rate: 0.7, echo: 0.8 }); if (d < 260) { bang({ p: [e.x, e.y + 0.8, e.z], v: [0, 0, 0] }, 1.2); this.craters.impact(e, parts, rate); } if (d < 120) shake = Math.max(shake, 0.9 * (1 - d / 120)); }
      if (d > 170) continue;
      if (e.t === 'dreun') { const k = Math.min(1, e.a / 16) * Math.min(1.2, e.r); for (let i = 0, n = (3 + 9 * k) * rate; i < n; i++) parts.add(DUST, e.x + R() * e.r, e.y + 0.2, e.z + R() * e.r, e.v[0] * 0.25 + R() * 6, 0.8 + Math.random() * 2.4, e.v[2] * 0.25 + R() * 6, 1.2 + Math.random() * 1.6, 0.4, 1.4 + 2.2 * k); if (e.a > 4) sound.play('steen' + ((Math.random() * 2) | 0), { v: 0.35 + 0.75 * k, at, rate: 1.35 - 0.4 * Math.min(1, e.r), echo: 0.25 }); if (d < 32) shake = Math.max(shake, 0.32 * k * (1 - d / 32)); }
      if (e.t === 'breekt') { fleet.views[race.player.id].shards(Math.round(12 * rate), e.x, e.y, e.z, true); for (let i = 0; i < 9 * rate; i++) parts.add(DUST, e.x + R(), e.y, e.z + R(), R() * 8, Math.random() * 3, R() * 8, 1.4 + Math.random(), 0.6, 3.4); sound.play('steen0', { v: 0.8, at, rate: 0.9 }); }
      if (e.t === 'kapot') {
        const k = clamp(e.a / 30), wood = e.kind !== 'tonnen' && e.kind !== 'banden', c = e.car; if (wood) sound.play('hout' + ((Math.random() * 2) | 0), { v: 0.45 + 0.6 * k, at, rate: e.kind === 'poort' ? 0.75 : 1.05, echo: 0.2 }); else if (e.kind === 'tonnen') for (let i = 0; i < 3; i++) sound.later.push({ t: i * 0.09, n: i ? 'kletter' + i : 'klap1', o: { v: 0.6 + 0.3 * k, at, rate: 0.75 } }); else sound.play('land0', { v: 0.8, at, rate: 1.2 });
        if (wood && d < 90) fleet.views[c.id].shards(Math.round((4 + 7 * k) * rate), e.x, e.y + 0.3, e.z, true); for (let i = 0, n = (3 + 6 * k) * rate; i < n; i++) parts.add(DUST, e.x + R() * 2, e.y + Math.random(), e.z + R() * 2, c.v[0] * 0.4 + R() * 5, 0.6 + Math.random() * 2, c.v[2] * 0.4 + R() * 5, 0.8 + Math.random(), 0.4, 2.0); if (c.isPlayer) shake = Math.max(shake, 0.10 + 0.25 * k);
      }
    }
    if (L.fury && L.fury.t0 !== null) { this.craters.smoke(dt, race.time, L.boulders, cp, parts, rate); const a = race.time - L.fury.t0; if (dt && a > 0 && a < 16) shake = Math.max(shake, 0.16 * L.fury.power(race.time)); }
    L.events.length = 0; const dust = this.world.track.land.dust ?? 1;
    // stofsliert achter rollende stenen
    if (L.active) for (const b of L.boulders) if (b.on && !b.still) { const s = Math.hypot(...b.v); if (s > 3 && Math.random() < dt * 14 * rate * Math.min(1, b.r) && Math.hypot(b.p[0] - cp.x, b.p[2] - cp.z) < 150) parts.add(DUST, b.p[0], b.p[1] - b.r * 0.6, b.p[2], b.v[0] * 0.2 + R(), 0.6 + Math.random(), b.v[2] * 0.2 + R(), 1.6 + Math.random(), 0.5, 1.2 + b.r * 1.6); }
    // neerwaartse wind van een laag vliegende helikopter
    for (const { h } of this.heli) { const g = this.world.height(h.p[0], h.p[2]), a = h.p[1] - g, d = Math.hypot(h.p[0] - cp.x, h.p[2] - cp.z); if (a < 22 && d < 90 && Math.random() < dt * 22 * rate * dust * (1 - smooth(12, 22, a))) { const t = Math.random() * 6.28, m = 3 + Math.random() * 5; parts.add(DUST, h.p[0] + Math.cos(t) * m, g + 0.3, h.p[2] + Math.sin(t) * m, Math.cos(t) * 7, 0.5, Math.sin(t) * 7, 1.5 + Math.random(), 0.6, 2.8); } }
    return shake;
  }
  // Dichtstbijzijnde groep toeschouwers, voor het gejuich
  cheer(cam) { let best = null, b = 1e9; for (const s of this.life.spots) { const d = Math.hypot(s.x - cam.x, s.z - cam.z) - Math.sqrt(s.n) * 1.2; if (d < b) { b = d; best = s; } } return best && b < 110 ? { s: best, d: Math.max(0, b) } : null; }
  clear() { this.scene.removeFromParent(); this.scene.traverse((o) => { o.geometry?.dispose(); if (o.isInstancedMesh) o.dispose(); }); }
  dispose() { this.scene.traverse((o) => { for (const m of [o.material, o.customDepthMaterial]) if (m) { m.map?.dispose(); m.dispose(); } }); }
}
