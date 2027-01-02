// De lading uit zee in beeld: zeecontainers, een viskotter en sloepen met deuken, roest en gaten, de zandwal waar ze in liggen, en de rook die eraf komt.
// Waar en wanneer ze neerkomen, bepaalt cargo.js.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { clamp, lerp, rng, smooth, vnoise } from './noise.js';
import { propMaterial } from './shading.js';
import { box, loft, part, pipe } from './loft.js';
import { DUST, FIRE, MIST, PLUME, SMOKE, SPARK, WATER } from './effects.js';

const R = () => Math.random() - 0.5, VIEW = 420; // zo ver weg zijn ze nog te zien
// ---------- vormen ----------
// aK: 0 = lak met roest, 1 = opschrift erop, 2 = kaal metaal, 3 = hout, 4 = glas of gat (bijna zwart), 5 = scheepsromp, 6 = opbouw
// Deuken: elke deuk drukt alles in de buurt naar binnen; de hoekpunten vlak ernaast krijgen ook kreukels
function dent(g, list) {
  const P = g.attributes.position, K = g.attributes.aK, n = P.count, H = new Float32Array(n); for (let i = 0; i < n; i++) { const p = [P.getX(i), P.getY(i), P.getZ(i)], q = [...p]; for (const [c, r, d] of list) { const e = Math.hypot(...p.map((v, k) => v - c[k])) / r; if (e > 1.6) continue; const k = Math.exp(-e * e * 2.2), f = 1 + 0.5 * (vnoise(p[0] * 2.3 + p[1] * 3.1 + 9, p[2] * 2.7 + p[1] * 1.7 + 4) - 0.5); for (let m = 0; m < 3; m++) q[m] += d[m] * k * f; H[i] = Math.max(H[i], k); } P.setXYZ(i, ...q); }
  g.setAttribute('aH', new THREE.BufferAttribute(H, 1)); g.computeVertexNormals(); return g;
}
function container(c, skin) {
  const W = 1.22, H = 1.295, L = 3.03, out = [], deep = 0.045, r = rng(77 + skin), frame = new THREE.Color(c).multiplyScalar(0.72), add = (...a) => out.push(box(...a));
  // golfplaat: u loopt langs de wand, v omhoog
  const wall = (len, high, place, k) => { const n = Math.round(len / 0.275), U = [], V = 7, P = [], I = []; for (let i = 0; i < n; i++) for (const [t, d] of [[0, 0], [0.26, 0], [0.5, 1], [0.76, 1]]) U.push([(i + t) / n, d]); U.push([1, 0]); for (let j = 0; j <= V; j++) for (const [u, d] of U) P.push(...place((u - 0.5) * len, (j / V - 0.5) * high, d * deep)); const m = U.length; for (let j = 0; j < V; j++) for (let i = 0; i + 1 < m; i++) { const o = j * m + i; I.push(o, o + 1, o + m, o + 1, o + m + 1, o + m); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return part(g.toNonIndexed(), c, k); };
  out.push(wall(2 * L - 0.3, 2 * H - 0.3, (u, v, d) => [W - 0.02 - d, v, -u], 1), wall(2 * L - 0.3, 2 * H - 0.3, (u, v, d) => [-W + 0.02 + d, v, u], 1), wall(2 * W - 0.3, 2 * H - 0.3, (u, v, d) => [-u, v, -L + 0.02 + d], 0), wall(2 * L - 0.2, 2 * W - 0.16, (u, v, d) => [v, H - 0.02 - d * 0.6, u].map((q, i) => (i === 0 ? v : q)), 0));
  for (const s of [-1, 1]) for (const t of [-1, 1]) { add(0.16, 2 * H - 0.2, 0.16, s * (W - 0.08), 0, t * (L - 0.08), frame, 0, [1, 7, 1]); for (const y of [-1, 1]) add(0.18, 0.13, 0.2, s * (W - 0.085), y * (H - 0.06), t * (L - 0.095), 0x3a3632, 2); } // hoekstijlen en hoekstukken
  for (const s of [-1, 1]) for (const y of [-1, 1]) { add(0.08, y > 0 ? 0.08 : 0.17, 2 * L - 0.34, s * (W - 0.045), y * (H - (y > 0 ? 0.045 : 0.09)), 0, frame, 0, [1, 1, 20]); for (const t of [-1, 1]) add(2 * W - 0.3, 0.13, 0.1, 0, y * (H - 0.075), t * (L - 0.06), frame, 0, [8, 1, 1]); }
  add(2 * W - 0.2, 0.05, 2 * L - 0.2, 0, -H + 0.16, 0, 0x4a3a2a, 3, [4, 1, 12]); for (let i = -8; i <= 8; i++) add(2 * W - 0.2, 0.11, 0.06, 0, -H + 0.085, i * 0.35, 0x40302a, 2); // vloer met dwarsbalken
  // deuren: bij een van de drie hangt er een open en is het binnen donker
  const open = skin === 1, leaf = (s, turn) => { const l = [box(W - 0.13, 2 * H - 0.3, 0.05, s * (-W + 0.1) / 2, 0, 0, c, 0, [6, 8, 1])]; for (const y of [-0.62, 0, 0.62]) l.push(box(W - 0.2, 0.07, 0.03, s * (-W + 0.1) / 2, y, 0.035, frame, 0, [6, 1, 1])); for (const x of [0.32, 0.86]) { l.push(part(new THREE.CylinderGeometry(0.019, 0.019, 2 * H - 0.24, 6, 5).translate(-s * x, 0, 0.085), 0x8b8a84, 2), box(0.3, 0.035, 0.03, -s * (x - 0.1), -0.3, 0.11, 0x8b8a84, 2)); for (const y of [-1.0, -0.35, 0.4, 1.0]) l.push(box(0.1, 0.07, 0.07, -s * x, y, 0.07, 0x6b6a66, 2)); } return mergeGeometries(l).rotateY(turn).translate(s * (W - 0.15), 0, L - 0.07); };
  out.push(leaf(1, open ? 1.9 : 0), leaf(-1, open ? -0.35 : 0)); if (open) out.push(box(2 * W - 0.3, 2 * H - 0.36, 0.02, 0, 0, L - 0.9, 0x060504, 4), box(0.9, 0.8, 0.9, -0.3, -0.7, L - 0.55, 0x7a5f40, 3), box(0.8, 0.6, 0.7, 0.55, -0.8, L - 0.35, 0x8a6a48, 3));
  const s = r() < 0.5 ? 1 : -1, t = skin === 1 ? -1 : 1;
  return dent(mergeGeometries(out), [[[s * W, H, t * L], 1.5, [-s * 0.42, -0.5, -t * 0.45]], [[-s * W, 0.2, -t * 0.9], 1.25, [s * 0.42, 0, 0]], [[s * W, -0.1, -t * 1.7], 0.85, [-s * 0.26, 0, 0]], [[0.1, H, -t * 0.8], 1.3, [0, -0.3, 0]], [[-s * W, -H, t * L], 0.9, [s * 0.16, 0.2, -t * 0.12]], [[0, 0.3, -t * L], 0.9, [0, 0, t * 0.22]]]);
}
// Scheepsromp: t loopt van spiegel (0) naar boeg (1). in = de binnenkant van de verschansing, tot op het dek
function hull(L, B, D, c, under, deck, { sheer = 0.5, full = 0.75 } = {}) {
  const N = 22, M = 9, wide = (t) => B * (t < 0.5 ? lerp(full, 1, smooth(0, 0.45, t)) : Math.max(0.012, 1 - ((t - 0.5) / 0.5) ** 2.3)), top = (t) => D + sheer * (1.5 * Math.max(0, t - 0.35) ** 1.7 + 0.35 * Math.max(0, 0.3 - t)), keel = (t) => -D + 2.2 * D * Math.max(0, (t - 0.72) / 0.28) ** 2.6 + 0.22 * D * (1 - Math.min(1, t * 2.5)), Z = (t, v) => (t - 0.5) * 2 * L + 0.34 * v * Math.max(0, t - 0.6) * 2.4;
  const ring = (t, k = 1, lo = 0) => { const l = []; for (const s of [1, -1]) for (let j = 0; j <= M; j++) { const v = s > 0 ? 1 - j / M : j / M, u = Math.max(lo, v), bow = smooth(0.55, 1, t), a = lerp(u ** 0.42, u ** 0.95, bow) * (0.93 + 0.07 * u); l.push([s * Math.max(0, wide(t) * a * k - (k < 1 ? 0.03 : 0)), lerp(keel(t), top(t), u), Z(t, u)]); } return l; };
  const T = Array.from({ length: N + 1 }, (_, i) => (i / N) ** 0.9), g = loft(T.map((t) => ring(t).reverse()), { ring: false, caps: true }); const shell = part(g, c, 5), A = shell.attributes.color, P = shell.attributes.position, U = new THREE.Color(under), W = new THREE.Color(0xd9d4c6); for (let i = 0; i < P.count; i++) { const y = P.getY(i); if (y < -D * 0.18) A.setXYZ(i, U.r, U.g, U.b); else if (y < -D * 0.06) A.setXYZ(i, W.r, W.g, W.b); }
  const out = [shell], low = D * 0.35; { const V = [], I = []; T.forEach((t, i) => { const y = Math.max(keel(t) + 0.05, top(t) - low), u = clamp((y - keel(t)) / (top(t) - keel(t)), 0, 1), b = Math.max(0.01, wide(t) * lerp(u ** 0.42, u ** 0.95, smooth(0.55, 1, t)) * (0.93 + 0.07 * u) - 0.05), w = Math.max(0.01, wide(t) - 0.05), z0 = Z(t, u) - (t > 0.98 ? 0.1 : 0), z1 = Z(t, 1) - (t > 0.98 ? 0.1 : 0); V.push(-w, top(t), z1, -b, y, z0, -b, y, z0, b, y, z0, b, y, z0, w, top(t), z1); if (i) for (const k of [0, 2, 4]) { const o = i * 6 + k, q = o - 6; I.push(q, o, q + 1, q + 1, o, o + 1); } }); const d = new THREE.BufferGeometry(); d.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); d.setIndex(I); out.push(part(d, deck, 3)); } // dek en binnenkant
  for (const s of [-1, 1]) for (const [u, r, q] of [[1, 0.045, 0x8a7a62], [0.72, 0.05, 0x2a2522]]) out.push(pipe(T.filter((_, i) => i % 2 === 0).map((t) => { const v = u, b = wide(t) * lerp(v ** 0.42, v ** 0.95, smooth(0.55, 1, t)) * (0.93 + 0.07 * v); return [s * (b + 0.015), lerp(keel(t), top(t), v), Z(t, v)]; }), r, q, u === 1 ? 3 : 2, 5));
  out.push(box(0.1, D * 0.55, L * 1.35, 0, -D * 1.02, -L * 0.12, under, 5, [1, 2, 8])); return { out, top, wide, keel, low, Z };
}
function kotter(skin) {
  const L = 4.0, B = 1.42, D = 0.92, c = [0x2c5b73, 0x7c8a4e][skin], { out, top, low, keel } = hull(L, B, D, c, [0x6a2a1d, 0x39424a][skin], 0x6f6250, { sheer: 1.0 }), y0 = top(0.5) - low, white = 0xcfc8b6, add = (...a) => out.push(box(...a));
  // stuurhuis met kapotte ramen
  const h = 1.5, zc = 0.55; add(1.5, 0.62, 1.7, 0, y0 + 0.31, zc, white, 6, [4, 2, 4]); for (const x of [-0.72, 0.72]) for (const z of [-0.78, 0, 0.78]) add(0.09, h - 0.6, 0.1, x, y0 + 0.62 + (h - 0.6) / 2, zc + z, white, 6); for (const z of [-0.8, 0.8]) add(0.08, h - 0.6, 0.08, 0, y0 + 0.62 + (h - 0.6) / 2, zc + z, white, 6); add(1.36, h - 0.64, 1.5, 0, y0 + 0.62 + (h - 0.64) / 2, zc, 0x0a0c0d, 4); add(1.82, 0.09, 2.1, 0, y0 + h + 0.03, zc + 0.06, 0x9a3f22, 6, [4, 1, 4]);
  add(0.62, 1.15, 0.03, 0.32, y0 + 0.6, zc - 0.87, 0x5b4632, 3); out.push(part(new THREE.CylinderGeometry(0.1, 0.12, 0.9, 9).translate(0.5, y0 + h + 0.45, zc - 0.55), 0x1c1a19, 2));
  out.push(pipe([[-0.1, y0 + h, zc - 0.3], [-0.12, y0 + h + 1.0, zc - 0.34], [-0.28, y0 + h + 1.75, zc - 0.6]], 0.055, 0x8f7c5c, 3), pipe([[-0.28, y0 + h + 1.75, zc - 0.6], [-0.7, y0 + h + 1.1, zc - 1.5], [-1.0, y0 + 0.5, zc - 2.3]], 0.045, 0x8f7c5c, 3), pipe([[-0.12, y0 + h + 1.0, zc - 0.34], [0.2, y0 + 1.2, zc + 1.6], [0, top(0.95) + 0.05, L * 0.9]], 0.012, 0x2a2724, 2, 3)); // geknakte mast met een losse kabel
  add(0.9, 0.34, 0.9, 0, y0 + 0.17, -1.9, 0x5f5444, 3); out.push(part(new THREE.CylinderGeometry(0.2, 0.2, 0.95, 10).rotateZ(Math.PI / 2).translate(0, y0 + 0.48, -1.0), 0x4a4640, 2)); for (const s of [-1, 1]) add(0.06, 0.55, 0.3, s * 0.52, y0 + 0.28, -1.0, 0x3a3632, 2); // luik en netlier
  for (const s of [-1, 1]) { const l = [0.62, 0.74, 0.86, 0.95].map((t) => [s * Math.max(0.08, B * (1 - ((t - 0.5) / 0.5) ** 2.3) - 0.08), top(t) + 0.42, (t - 0.5) * 2 * L + 0.34]); out.push(pipe(l, 0.02, 0xa9a498, 2, 5)); for (const p of l) out.push(pipe([p, [p[0], p[1] - 0.45, p[2]]], 0.018, 0xa9a498, 2, 4)); out.push(part(new THREE.TorusGeometry(0.19, 0.075, 7, 12).rotateY(Math.PI / 2).translate(s * (B + 0.06), 0.35, -1.2 + s * 0.9), 0x171513, 2)); } // reling en stootbanden
  add(0.06, 0.8, 0.42, 0, keel(0) + 0.15, -L - 0.2, 0x39302a, 2); for (let i = 0; i < 4; i++) out.push(part(new THREE.BoxGeometry(0.16, 0.36, 0.03).rotateY(0.5).translate(0, 0.2, 0).rotateZ(i * Math.PI / 2).translate(0, keel(0) + 0.1, -L - 0.03), 0x8a6a34, 2)); // roer en schroef
  return dent(mergeGeometries(out), [[[B, 0.35, 1.5], 1.1, [-0.34, 0, 0]], [[-B, 0.2, -1.6], 0.9, [0.3, 0, 0]], [[-0.75, y0 + h, zc + 0.9], 0.8, [0.22, -0.3, -0.15]], [[0, top(1), L], 0.6, [0.1, -0.1, -0.16]]]).scale(1.2, 1.2, 1.2);
}
function sloep(skin) {
  const L = 2.5, B = 0.95, D = 0.5, { out, top, low, keel } = hull(L, B, D, [0xc9c2b0, 0xb5622b][skin], [0x2f4c5a, 0x3a3a38][skin], 0x77664e, { sheer: 0.5 }), y = top(0.5) - low * 0.35; for (const z of [-1.5, -0.45, 0.6]) out.push(box(1.62 - Math.max(0, z) * 0.35, 0.05, 0.3, 0, y, z, 0x8a6a48, 3, [4, 1, 1]));
  out.push(box(0.34, 0.5, 0.3, 0, top(0) + 0.25, -L - 0.14, 0x1d2022, 2), box(0.3, 0.12, 0.42, 0, top(0) + 0.54, -L - 0.16, 0x8e2f1c, 6), pipe([[0, top(0), -L - 0.14], [0.02, keel(0) - 0.1, -L - 0.2]], 0.06, 0x2c2e30, 2), pipe([[0.5, y + 0.05, -1.4], [0.42, y + 0.12, 0.2], [0.75, y + 0.5, 1.7]], 0.03, 0x9a7d55, 3)); // buitenboordmotor en een riem
  return dent(mergeGeometries(out), [[[B, 0.1, 0.9], 0.8, [-0.3, 0, 0]], [[-B, 0.2, -0.9], 0.7, [0.18, 0, 0]], [[0, top(1), L], 0.5, [-0.12, -0.05, -0.2]]]);
}
// Opschriften: een verzonnen rederij, in gesleten sjabloonletters. Helft boven = linkerkant, onder = rechterkant
function marks() {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; const c = cv.getContext('2d', { willReadFrequently: true }); c.fillStyle = '#000'; c.fillRect(0, 0, 1024, 512); c.fillStyle = '#fff';
  c.font = '900 150px Anton, Impact, "Arial Narrow", sans-serif'; c.textBaseline = 'middle'; c.fillText('ZILT', 70, 215); c.font = '700 74px Anton, Impact, "Arial Narrow", sans-serif'; c.fillText('& ZOON', 72, 335); c.fillRect(70, 388, 300, 12); c.font = '700 44px "Arial Narrow", Arial, sans-serif'; c.fillText('ZLTU 418 207 3', 680, 80); c.fillText('22G1', 850, 130); c.font = '700 24px Arial, sans-serif'; ['MAX GROSS  30.480 KG', 'TARE        2.230 KG', 'NET        28.250 KG', 'CU. CAP.   33,2 CU.M'].forEach((t, i) => c.fillText(t, 720, 330 + i * 30));
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t;
}
const LOOK = /* glsl */ `
  vec3 an = abs(normalize(cross(dFdx(vLP),dFdy(vLP)))); vec2 bu = an.y > max(an.x,an.z) ? vLP.xz : an.x > an.z ? vLP.zy : vLP.xy; bu += uMore.x;
  float r1 = texture2D(tRock,bu*0.16).b, r2 = texture2D(tRock,bu*0.55+0.37).b, r3 = texture2D(tCliff,bu*vec2(1.3,0.12)).b, fine = texture2D(tRock,bu*2.1).b, kind = floor(vK+0.5), low = smoothstep(0.2,-1.0,vLP.y/uMore.y);
  vec3 c = diffuseColor.rgb; float paint = kind < 1.5 || kind > 4.5 ? 1.0 : 0.0, gl = 0.06;
  c *= 0.80+0.40*r2; 
  #ifdef MARK
  if (kind > 0.5 && kind < 1.5) { vec2 m = vec2((vLP.x > 0.0 ? -vLP.z : vLP.z)/5.9+0.5, vLP.y/2.5+0.5); float ink = texture2D(tMark,m).r*smoothstep(0.20,0.34,r2+0.10*(fine-0.5)); c = mix(c,vec3(0.72,0.70,0.64)*(0.8+0.4*r2),ink*0.9); }
  #endif
  c = mix(c, vec3(dot(c,vec3(0.33)))*vec3(1.10,1.02,0.92), 0.22*paint); // verbleekt door zon en zout
  float worn = r1*0.55+r2*0.35+fine*0.20, lim = 0.72-0.30*vH-0.10*low, rust = paint*smoothstep(lim,lim+0.05,worn)*(kind > 5.5 ? 0.55 : 1.0), run = paint*smoothstep(0.52,0.80,r3)*smoothstep(0.35,0.65,r1+0.25*vH)*(1.0-an.y)*0.75; // roest uit krassen en deuken, met strepen naar beneden
  vec3 oxid = mix(vec3(0.085,0.032,0.014),vec3(0.235,0.098,0.042),fine*0.6+r2*0.5); c = mix(c,mix(c,vec3(0.24,0.10,0.045),0.75),run); c = mix(c,oxid,rust); gl *= 1.0-rust;
  if (kind > 1.5 && kind < 2.5) { c = mix(c,oxid,smoothstep(0.42,0.62,worn)*0.8); gl = 0.05; }
  if (kind > 2.5 && kind < 3.5) c *= 0.55+0.9*texture2D(tCliff,bu.yx*vec2(3.1,0.35)).b;
  if (kind > 3.5 && kind < 4.5) gl = 0.10*smoothstep(0.35,0.55,r2);
  if (kind > 4.5 && kind < 5.5) { // gat in de romp: gescheurde rand, binnen donker
    vec3 o = vLP-uHole.xyz; float e = length(o*vec3(0.6,1.25,0.8))/uHole.w+(r2-0.5)*0.9+(fine-0.5)*0.35; c = mix(c,vec3(0.30,0.20,0.12)*(0.5+fine),smoothstep(1.16,1.06,e)); float in1 = smoothstep(1.0,0.94,e); c = mix(c,vec3(0.010,0.008,0.007),in1); gl *= 1.0-in1; c *= 1.0-0.25*smoothstep(0.30,0.0,abs(fract(vLP.y*3.4)-0.5)-0.42); }
  float burnt = smoothstep(uBurn.w,uBurn.w*0.25,length(vLP-uBurn.xyz)+(r2-0.5)*1.1); c = mix(c,vec3(0.016,0.014,0.013)*(0.6+fine),burnt*0.9); gl *= 1.0-burnt;
  float gy = texture2D(tGround,bakeUv(vWP.xz)).r, sand = smoothstep(0.75,0.05,vWP.y-gy+(r2-0.5)*0.55)+0.5*smoothstep(0.75,0.95,newN.y)*smoothstep(0.50,0.66,r2); c = mix(c,uGrit*(0.62+0.6*fine),clamp(sand,0.0,0.9)*uMore.z); // nat zand dat eraan kleeft en erop ligt
  diffuseColor.rgb = c*(1.0-0.22*vH); vec3 V = normalize(cameraPosition-vWP); if (dot(newN,V) < 0.0) newN = -newN; float fr = pow(1.0-max(dot(newN,V),0.0),4.0); extra = hazeColor(reflect(-V,newN))*(gl*(0.35+2.2*fr))*(0.5+0.5*bake.r);`;
// ---------- het zand eromheen ----------
// Hoe hoog het opgeworpen zand ligt: een ruwe wal strak om het wrak, en een ondiepe geul waar het vandaan kwam schuiven. d = meters tot de rand, t = ruis
const wall = (d, n) => (d < 0 ? 0.34 : 0.34 * Math.exp(-((d / 0.75) ** 2))) * (0.45 + 1.1 * n) + 0.10 * Math.exp(-(((d - 1.5) / 0.9) ** 2)) * n;
const SAND = /* glsl */ `float n1 = texture2D(tRock,vWP.xz*0.21).b, n2 = texture2D(tRock,vWP.xz*0.9).b, n3 = texture2D(tRock,vWP.xz*3.1).b, al = smoothstep(0.0,0.55,vA.x+(n1-0.5)*0.55+(n2-0.5)*0.25); if (al < 0.01) discard;
  diffuseColor.rgb = mix(uGrit,uGrit*0.60,smoothstep(0.3,0.9,vA.y+(n1-0.5)*0.5))*(0.66+0.5*n2+0.28*n3); diffuseColor.a = al; float grow = smoothstep(0.0,0.22,uAge); diffuseColor.a *= grow;`;

const GRID = 44, GRIDS = (() => { const I = []; for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { const o = j * (GRID + 1) + i; I.push(o, o + GRID + 1, o + 1, o + 1, o + GRID + 1, o + GRID + 2); } return new THREE.BufferAttribute(new Uint16Array(I), 1); })();
const empty = () => { const g = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['normal', 3], ['aA', 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(new Float32Array(n * 3), n)); return g; }; // zonder normal maakt three.js er voorgoed een hoekig materiaal van

export class Wreckage {
  constructor(world, scene, cast) {
    this.cargo = world.life.cargo; this.world = world; const grit = { value: new THREE.Color(0.36, 0.30, 0.225) }, mark = { value: marks() }, cache = new Map(), r = rng(91); this.mark = mark.value;
    const make = { container: (k) => container([0x9a4a26, 0x2f5f6a, 0x8d8a7c][k], k), kotter, sloep }, geo = (s) => { const k = s.kind + s.skin; if (!cache.has(k)) cache.set(k, make[s.kind](s.skin)); return cache.get(k); };
    const sand = (uAge) => propMaterial({ transparent: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }, { key: 'zandwal', uniforms: { uGrit: grit, uAge }, vpars: 'attribute vec2 aA;', vary: 'varying vec2 vA;', vert: 'vA = aA;', pars: 'uniform vec3 uGrit; uniform float uAge;', color: SAND });
    this.list = this.cargo.items.map((s) => {
      const box = s.kind === 'container', B = s.half, side = r() < 0.5 ? -1 : 1, burn = box ? [0, 0.6, B[2] - 0.2, s.skin === 1 ? 2.4 : 0.01] : s.kind === 'kotter' ? [0.35, 1.8, 0.25, 2.2] : [0, 0.5, -B[2], 0.9], u = { uMore: { value: new THREE.Vector3(r() * 7, B[1], 1) }, uBurn: { value: new THREE.Vector4(...burn) }, uHole: { value: new THREE.Vector4(side * B[0] * 0.9, 0.05, B[2] * 0.38 * (r() < 0.5 ? -1 : 1), box ? 0.01 : B[1] * 0.62) }, uGrit: grit, tMark: mark };
      const m = new THREE.Mesh(geo(s), propMaterial({ vertexColors: true, side: THREE.DoubleSide }, { key: 'wrak' + +box, uniforms: u, vpars: 'attribute float aK,aH;', vary: 'varying float vK,vH;', vert: 'vK = aK; vH = aH;', pars: `uniform vec3 uMore,uGrit; uniform vec4 uBurn,uHole; uniform sampler2D tMark;${box ? '\n#define MARK' : ''}`, color: LOOK })); m.castShadow = cast; m.receiveShadow = true; m.visible = false; scene.add(m);
      const age = { value: -1 }, at2 = { value: -1 }, sm = sand(age);
      const heap = new THREE.Mesh(empty(), sm), scar = s.run ? new THREE.Mesh(empty(), sand(at2)) : null; for (const h of [heap, scar]) if (h) { h.renderOrder = 1; h.receiveShadow = true; h.visible = false; scene.add(h); }
      return { m, heap, scar, age, at2, burn: burn[3] > 0.5 ? burn : null, for: null };
    });
  }
  // De zandwal hoort bij de plek van deze race: maak hem als het stuk gegooid wordt
  dig(s, mesh, place, groove) {
    const n = GRID, size = s.half[2] + 3.2, c = Math.cos(place.face), q = Math.sin(place.face), P = [], A = [], W = this.world, back = groove ? Math.hypot(s.from[0] - s.x, s.from[2] - s.z) + 1.5 : 0, dx = -s.dir[0], dz = -s.dir[1];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const u = (i / n - 0.5) * 2 * size, v = (j / n - 0.5) * 2 * size, x = place.x + u * c + v * q, z = place.z - u * q + v * c, e = Math.hypot(Math.max(0, Math.abs(u) - s.half[0]), Math.max(0, Math.abs(v) - s.half[2] * 0.95)) || Math.max(Math.abs(u) - s.half[0], Math.abs(v) - s.half[2]), n1 = vnoise(x * 0.9 + 31, z * 0.9 + 7) * 0.7 + vnoise(x * 2.3, z * 2.3 + 50) * 0.3, rx = x - place.x, rz = z - place.z, al = rx * dx + rz * dz, si = Math.abs(rx * dz - rz * dx), g = back ? smooth(1.9, 0.9, si) * smooth(back + 1, back - 1, al) * smooth(-0.5, 0.5, al) : 0;
      let h = place.flat ? 0.16 * Math.exp(-(((e - 0.3) / 0.45) ** 2)) * (0.5 + n1) : wall(e, n1); if (back) h = Math.max(h, 0.13 * Math.exp(-(((si - 2.1) / 0.55) ** 2)) * smooth(back + 1, back - 1, al) * smooth(-0.5, 0.5, al) * (0.4 + n1)); P.push(x - place.x, W.height(x, z) + h + 0.035 - place.y, z - place.z); A.push(Math.max(clamp(1.1 - Math.max(0, e) / (place.flat ? 1.3 : 2.6)), g * 0.9) * smooth(size, size - 1, Math.max(Math.abs(u), Math.abs(v))), clamp(place.flat ? 1 - Math.max(0, e) : Math.max(g, 1 - Math.max(0, e - 0.2) / 0.9)));
    }
    const g = mesh.geometry; g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aA', new THREE.Float32BufferAttribute(A, 2)); g.setIndex(GRIDS); g.computeVertexNormals(); g.computeBoundingSphere(); mesh.position.set(place.x, place.y, place.z);
  }
  update(T, cu, warm = false) {
    this.cargo.items.forEach((s, i) => {
      const o = this.list[i], a = this.cargo.age(s, T); if (a === null) { o.m.visible = o.heap.visible = false; if (o.scar) o.scar.visible = false; if (!warm) return; }
      if (o.for !== s) { o.for = s; const y = this.world.height(s.x, s.z); this.dig(s, o.heap, { x: s.x, y, z: s.z, face: s.face }, !s.run); if (o.scar) this.dig(s, o.scar, { x: s.from[0], y: this.world.height(s.from[0], s.from[2]), z: s.from[2], face: s.face, flat: true }, false); }
      const P = a === null ? s.rest : this.cargo.pose(s, a); o.m.position.set(...P.p); o.m.quaternion.set(...P.q); for (const h of [o.m, o.heap, o.scar]) h?.scale.setScalar(a === null ? 1e-4 : 1); const d = cu.dist2(P.p[0], P.p[2]), on = d < VIEW * VIEW && (a < 0 || cu.seesAt(s.x, s.z)); o.m.visible = warm || (on && cu.inView(...P.p, s.half[2] * 1.5)); const near = d < 190 * 190 && cu.seesAt(s.x, s.z) && cu.inView(s.x, P.p[1], s.z, 9); o.age.value = a === null ? -1 : a - Math.max(0, s.run ? s.calm - 0.3 : 0); o.at2.value = a === null ? -1 : a; o.heap.visible = warm || (near && o.age.value > 0); if (o.scar) o.scar.visible = warm || (d < 190 * 190 && a > 0 && cu.inView(...s.from, 9));
    });
  }
  // Waterspatten en nevel achter een stuk dat aan komt vliegen; daarna rook uit wat er brandt, eerst dik en later een sliert
  smoke(dt, T, cam, parts, rate) {
    this.cargo.items.forEach((s, i) => {
      const a = this.cargo.age(s, T); if (a === null) return; const d = Math.hypot(s.x - cam.x, s.z - cam.z); if (d > 260) return;
      if (a < 0) { for (let m = dt * 26 * rate; m > 0; m--) if (Math.random() < m) { const t = Math.random() * dt, { p } = this.cargo.pose(s, a - t); parts.add(Math.random() < 0.6 ? MIST : WATER, p[0] + R() * 3, p[1] + R() * 2, p[2] + R() * 3, s.dir[0] * 14 + R() * 4, R() * 3, s.dir[1] * 14 + R() * 4, 0.9 + Math.random() * 0.6, 1.4, 4.5); } return; }
      if (s.run && a < s.calm && Math.random() < dt * 30 * rate) { const { p } = this.cargo.pose(s, a); parts.add(DUST, p[0] + R() * 3, p[1] - 1.1, p[2] + R() * 3, s.dir[0] * 4 + R() * 3, 1 + Math.random() * 2, s.dir[1] * 4 + R() * 3, 1.3 + Math.random(), 0.6, 2.8); }
      const b = this.list[i].burn; if (!b || a < 0.3) return; const k = 0.28 + 0.72 * Math.exp(-a / 14), v = this.v ??= new THREE.Vector3(); v.set(b[0], b[1], b[2]).applyQuaternion(this.list[i].m.quaternion).add(this.list[i].m.position); // de wind neemt de rook landinwaarts mee, hoog genoeg om eronderdoor te kijken
      if (Math.random() < dt * (d > 130 ? 7 : 19) * k * rate) parts.add(Math.random() < 0.7 ? PLUME : SMOKE, v.x + R() * 0.9, v.y + 0.2, v.z + R() * 0.9, s.dir[0] * (1.5 + 3.5 * Math.random()) + R(), 3.4 + Math.random() * 2, s.dir[1] * (1.5 + 3.5 * Math.random()) + R(), 2.8 + Math.random() * 1.8, 0.7, 2.4 + 2.0 * k);
      if (a < 22 && d < 150 && Math.random() < dt * 16 * (1 - a / 22) * rate) parts.add(FIRE, v.x + R() * 0.8, v.y + R() * 0.4, v.z + R() * 0.8, s.dir[0] * 2 + R(), 1.6 + Math.random() * 1.4, s.dir[1] * 2 + R(), 0.4 + Math.random() * 0.25, 0.35, 0.9);
    });
  }
  // De plof: een krans van nat zand, een fontein omhoog, en vonken van staal
  impact(e, parts, rate) {
    const big = e.kind === 'sloep' ? 0.6 : 1, k = e.k * big, dir = this.cargo.items[e.item]?.dir || [0, 0];
    for (let i = 0, n = 30 * k * rate; i < n; i++) { const a = (i / n) * 6.283, f = (6 + Math.random() * 8) * (0.5 + 0.5 * k); parts.add(DUST, e.x + Math.cos(a) * 2.2, e.y + 0.3, e.z + Math.sin(a) * 2.2, Math.cos(a) * f + dir[0] * 4, 0.8 + Math.random() * 2.4, Math.sin(a) * f + dir[1] * 4, 1.5 + Math.random() * 1.3, 0.7, 3.8 * (0.5 + 0.5 * k)); }
    for (let i = 0, n = (e.n ? 10 : 38) * k * rate; i < n; i++) { const a = Math.random() * 6.283, f = 1 + Math.random() * 4; parts.add(i % 3 ? DUST : WATER, e.x + R() * 4, e.y + 0.4, e.z + R() * 4, Math.cos(a) * f + dir[0] * 5, (5 + Math.random() * 11) * k, Math.sin(a) * f + dir[1] * 5, 1.1 + Math.random() * 1.3, 0.6, 2.8); }
    if (e.kind === 'container') for (let i = 0; i < 14 * k * rate; i++) parts.add(SPARK, e.x + R() * 3, e.y + 0.6, e.z + R() * 3, R() * 14, 3 + Math.random() * 7, R() * 14, 0.5 + Math.random() * 0.5, 0.035, 0);
  }
  dispose() { this.mark.dispose(); }
}
