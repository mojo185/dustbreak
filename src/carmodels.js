// Procedurele voertuigen: carrosserie als loft langs +z, buizenframe, wielen met noppen.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices, toCreasedNormals } from '../vendor/BufferGeometryUtils.js';
import { SPECS } from './vehicle.js';
import { carMaterial } from './shading.js';
let FINE = true; // false = zelfde vorm met veel minder driehoeken, voor afstand en schaduw
let LUG = false;
const V = (x, y, z) => new THREE.Vector3(x, y, z), d = new THREE.Object3D(), UP = V(0, 1, 0);
const clean = (g) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g; };
const tint = (g, c) => { g = clean(g); const k = new THREE.Color(c), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = k.r; a[i + 1] = k.g; a[i + 2] = k.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const box = (w, h, l, x, y, z, rx = 0, ry = 0, rz = 0) => { if (!FINE || LUG) { const g = clean(new THREE.BoxGeometry(w, h, l)); d.position.set(x, y, z); d.quaternion.setFromEuler(d.rotation.set(rx, ry, rz)); d.scale.set(1, 1, 1); d.updateMatrix(); return g.applyMatrix4(d.matrix); } d.position.set(x, y, z); d.rotation.set(rx, ry, rz); d.quaternion.setFromEuler(d.rotation); d.scale.set(1, 1, 1); d.updateMatrix(); const s = Math.min(w, h, l) * 0.18, sh = new THREE.Shape([[-w / 2 + s, -h / 2], [w / 2 - s, -h / 2], [w / 2, -h / 2 + s], [w / 2, h / 2 - s], [w / 2 - s, h / 2], [-w / 2 + s, h / 2], [-w / 2, h / 2 - s], [-w / 2, -h / 2 + s]].map((p) => new THREE.Vector2(...p))); return clean(new THREE.ExtrudeGeometry(sh, { depth: l - 2 * s, bevelSize: s, bevelThickness: s, bevelSegments: 1, bevelOffset: -s }).translate(0, 0, -(l - 2 * s) / 2)).applyMatrix4(d.matrix); };
const tube = (pts, r = 0.035, n = 7) => { if (!FINE) n = 3; const out = []; for (let i = 0; i < pts.length - 1; i++) { const a = V(...pts[i]), b = V(...pts[i + 1]), l = a.distanceTo(b); d.position.copy(a).lerp(b, 0.5); d.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize()); d.scale.set(1, 1, 1); d.updateMatrix(); out.push(clean(new THREE.CylinderGeometry(r, r, l, n, 1, true)).applyMatrix4(d.matrix)); if (FINE && i) out.push(clean(new THREE.SphereGeometry(r, n, 4)).translate(...pts[i])); } return mergeGeometries(out); };
const both = (f) => mergeGeometries([f(1), f(-1)]);
const cyl = (r1, r2, h, x, y, z, ax = 'y', n = 16) => { if (!FINE) n = 6; const g = clean(new THREE.CylinderGeometry(r1, r2, h, n)); if (ax === 'x') g.rotateZ(Math.PI / 2); if (ax === 'z') g.rotateX(Math.PI / 2); return g.translate(x, y, z); };
// doorsneden: [z, halve breedte onder, halve breedte boven, y onder, y boven, hoekigheid]
function loft(secs, crease = 0.7, sub = 3) {
  const n = FINE ? 24 : 12, P = [], I = [], S = []; if (!FINE) sub = 1; else if (secs.length > 3) sub = 2; for (let i = 0; i < secs.length - 1; i++) for (let k = 0; k < sub; k++) { const t = k / sub, a = secs[i], b = secs[i + 1]; S.push(a.map((v, q) => v + (b[q] - v) * t)); } S.push(secs[secs.length - 1]);
  for (const [z, wb, wt, y0, y1, p = 5] of S) for (let j = 0; j < n; j++) { const a = (j / n) * Math.PI * 2 + Math.PI / n, c = Math.cos(a), s = Math.sin(a), e = 2 / p, x = Math.sign(c) * Math.pow(Math.abs(c), e), y = Math.sign(s) * Math.pow(Math.abs(s), e), t = (y + 1) / 2; P.push(x * (wb + (wt - wb) * t), y0 + (y1 - y0) * t, z); }
  for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + ((j + 1) % n), c = a + n, e = b + n; I.push(a, b, c, b, e, c); }
  for (const [o, f] of [[0, 1], [(S.length - 1) * n, 0]]) for (let j = 1; j < n - 1; j++) f ? I.push(o, o + j + 1, o + j) : I.push(o, o + j, o + j + 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return clean(toCreasedNormals(g, crease));
}
// spatbord: boog om het wiel
function fender(R, w, x, y, z, a0 = -0.25, a1 = Math.PI + 0.25, th = 0.05) { const s = new THREE.Shape(), n = FINE ? 12 : 6; for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * (R + th), Math.sin(a) * (R + th)); } for (let i = n; i >= 0; i--) { const a = a0 + ((a1 - a0) * i) / n; s.lineTo(Math.cos(a) * R, Math.sin(a) * R); } return clean(toCreasedNormals(new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: FINE, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 }).rotateY(-Math.PI / 2).translate(x + w / 2, y, z), 0.6)); }
// Een wiel met straal 1 en breedte 1; elk voertuig schaalt het naar zijn maat.
function wheel(fine = true) {
  const pr = [[0.62, -0.5], [0.86, -0.52], [0.95, -0.44], [0.97, 0], [0.95, 0.44], [0.86, 0.52], [0.62, 0.5]].map(([r, z]) => new THREE.Vector2(r, z)), out = [tint(new THREE.LatheGeometry(pr, fine ? 24 : 12).rotateZ(Math.PI / 2), 0x0c0b0a)], lugs = fine ? 18 : 0, rimC = 0xa89f93; LUG = true;
  for (let i = 0; i < lugs; i++) for (const s of [-1, 0, 1]) { const a = ((i + (s ? 0.5 : 0)) / lugs) * Math.PI * 2; out.push(tint(box(s ? 0.36 : 0.32, 0.09, 0.15, s * 0.33, 0.985, 0, 0, s * 0.45, s * -0.12).rotateX(a), 0x15120f)); }
  for (const s of [-1, 1]) { if (fine) out.push(tint(new THREE.LatheGeometry([[0.63, 0.46], [0.60, 0.50], [0.54, 0.42], [0.50, 0.1]].map(([r, z]) => new THREE.Vector2(r, z * s)), 18).rotateZ(Math.PI / 2), rimC)); for (let k = 0; k < (fine ? 6 : 3); k++) out.push(tint(box(0.12, fine ? 0.46 : 1.1, 0.15, -s * 0.3, fine ? 0.31 : 0, 0).rotateX((k / (fine ? 6 : 3)) * (fine ? 2 : 1) * Math.PI), rimC)); if (fine) out.push(tint(cyl(0.17, 0.19, 0.8, 0, 0, 0, 'x', 10), 0x2a2724)); }
  out.push(tint(cyl(0.44, 0.44, 0.16, 0, 0, 0, 'x', 14), 0x4a4642)); LUG = false; return mergeGeometries(out.map(clean));
}
const driver = (x, y, z, c, k = 1) => !FINE ? [tint(new THREE.SphereGeometry(0.18 * k, 6, 5).translate(x, y + 0.47 * k, z), c), tint(box(0.46 * k, 0.46 * k, 0.28 * k, x, y + 0.1 * k, z - 0.04), c)] : [tint(new THREE.SphereGeometry(0.17 * k, 12, 9).scale(1, 1.08, 1.15).translate(x, y + 0.47 * k, z), c), tint(new THREE.SphereGeometry(0.165 * k, 14, 10, 0, 6.3, 1.15, 0.75).scale(1.03, 1.05, 1.2).translate(x, y + 0.48 * k, z + 0.012), 0x070809), tint(box(0.46 * k, 0.46 * k, 0.28 * k, x, y + 0.1 * k, z - 0.04, 0.12), c), ...[-1, 1].map((s) => tint(tube([[x + s * 0.23 * k, y + 0.22 * k, z], [x + s * 0.27 * k, y, z + 0.2 * k], [x + s * 0.12 * k, y + 0.05 * k, z + 0.45 * k]], 0.06 * k), c)), tint(new THREE.TorusGeometry(0.17 * k, 0.018, 6, 18).rotateX(-0.35).translate(x, y + 0.06 * k, z + 0.47 * k), 0x0c0c0c)];

const shapes = {
  buggy(c1, c2) {
    const s = SPECS.buggy, P = [], D = [], L = [], A = [];
    P.push(tint(loft([[1.95, 0.16, 0.12, -0.02, 0.16, 3], [1.6, 0.30, 0.24, -0.10, 0.30, 4], [1.05, 0.46, 0.36, -0.16, 0.46, 5], [0.62, 0.56, 0.46, -0.18, 0.55, 6]]), c1));
    P.push(tint(both((q) => loft([[0.75, 0.10, 0.08, -0.16, 0.20, 4], [0.45, 0.19, 0.15, -0.17, 0.30, 5], [-0.5, 0.20, 0.15, -0.17, 0.34, 5], [-0.85, 0.12, 0.09, -0.12, 0.28, 4]]).translate(q * 0.68, 0, 0)), c2));
    P.push(tint(loft([[-0.55, 0.50, 0.42, 0.42, 0.66, 5], [-1.2, 0.42, 0.34, 0.46, 0.68, 5], [-1.7, 0.26, 0.2, 0.5, 0.62, 4]]), c1));
    P.push(tint(box(1.35, 0.045, 0.42, 0, 1.36, -1.45, -0.18), c2)); for (const q of [-1, 1]) P.push(tint(box(0.03, 0.24, 0.5, q * 0.68, 1.33, -1.45, -0.18), c1));
    P.push(tint(box(1.0, 0.04, 0.75, 0, 1.235, -0.12, 0.03), c1));
    const T = []; for (const q of [-1, 1]) T.push(tube([[q * 0.42, 0.48, 0.95], [q * 0.50, 1.20, 0.28], [q * 0.52, 1.22, -0.52], [q * 0.44, 0.60, -1.35], [q * 0.4, 0.1, -1.75]], 0.036), tube([[q * 0.62, 0.05, 0.62], [q * 0.66, 0.62, 0.15], [q * 0.64, 0.66, -0.6], [q * 0.44, 0.60, -1.35]], 0.03), tube([[q * 0.52, 1.22, -0.52], [q * 0.62, 0.0, -0.62]], 0.034), tube([[q * 0.50, 1.2, 0.28], [q * 0.65, 0.62, 0.12]], 0.026), tube([[q * 0.35, 0.62, -1.3], [q * 0.4, 1.32, -1.42]], 0.024));
    T.push(tube([[0.5, 1.2, 0.28], [-0.5, 1.2, 0.28]], 0.036), tube([[0.52, 1.22, -0.52], [-0.52, 1.22, -0.52]], 0.036), tube([[0.52, 1.2, -0.52], [-0.6, 0.1, -0.62]], 0.028), tube([[-0.52, 1.2, -0.52], [0.6, 0.1, -0.62]], 0.028), tube([[0.36, 0.16, 2.0], [-0.36, 0.16, 2.0]], 0.03), tube([[0.36, 0.16, 2.0], [0.3, -0.1, 1.6]], 0.03), tube([[-0.36, 0.16, 2.0], [-0.3, -0.1, 1.6]], 0.03), tube([[0.4, 0.1, -1.85], [-0.4, 0.1, -1.85]], 0.032));
    D.push(...T.map((g) => tint(g, 0x1b1917))); D.push(tint(box(1.15, 0.08, 2.9, 0, -0.18, -0.2), 0x141210));
    D.push(tint(box(0.62, 0.42, 0.62, 0, 0.18, -1.3), 0x34302c), tint(both((q) => cyl(0.05, 0.05, 0.55, q * 0.38, 0.3, -1.3, 'z')), 0x8a8178), tint(tube([[0.3, 0.3, -1.6], [0.32, 0.5, -1.95]], 0.05), 0x9a8f84), tint(tube([[-0.3, 0.3, -1.6], [-0.32, 0.5, -1.95]], 0.05), 0x9a8f84), tint(cyl(0.16, 0.16, 0.3, 0, 0.78, -1.0, 'z'), 0x55504a));
    D.push(tint(box(0.5, 0.7, 0.14, 0, 0.35, -0.42, -0.2), 0x23201d), ...driver(0, 0.32, -0.18, 0xd8cdbb));
    for (const q of [-1, 1]) { L.push(cyl(0.085, 0.085, 0.05, q * 0.17, 0.40, 1.42, 'z')); D.push(tint(cyl(0.1, 0.07, 0.12, q * 0.17, 0.40, 1.36, 'z'), 0x111111)); } for (let i = 0; i < 4; i++) { L.push(cyl(0.075, 0.075, 0.04, -0.33 + i * 0.22, 1.32, 0.33, 'z')); D.push(tint(cyl(0.09, 0.06, 0.1, -0.33 + i * 0.22, 1.32, 0.28, 'z'), 0x111111)); }
    A.push(box(0.16, 0.06, 0.03, 0.36, 0.5, -1.72), box(0.16, 0.06, 0.03, -0.36, 0.5, -1.72));
    return { P, D, L, A, plate: [[0.705, 0.12, -0.15, 0.95, 0.40]], w: [0.30, 0.40], exhaust: [0.32, 0.5, -1.98] };
  },
  pickup(c1, c2) {
    const P = [], D = [], L = [], A = [], G = [];
    P.push(tint(loft([[2.42, 0.78, 0.70, 0.02, 0.40, 6], [2.30, 0.86, 0.80, -0.04, 0.55, 7], [1.70, 0.90, 0.82, -0.05, 0.66, 8], [0.88, 0.93, 0.84, -0.08, 0.76, 8], [0.80, 0.93, 0.80, -0.08, 0.78, 8]]), c1));
    P.push(tint(loft([[0.85, 0.93, 0.86, -0.10, 0.78, 8], [0.4, 0.95, 0.88, -0.10, 0.80, 8], [-0.75, 0.95, 0.88, -0.10, 0.82, 8], [-0.95, 0.94, 0.86, -0.08, 0.80, 8]]), c1));
    P.push(tint(loft([[-0.05, 0.76, 0.70, 1.28, 1.40, 6], [-0.35, 0.78, 0.70, 1.28, 1.42, 6], [-0.85, 0.77, 0.68, 1.27, 1.40, 6]]), c1));
    G.push(loft([[0.80, 0.80, 0.78, 0.76, 0.80, 8], [0.02, 0.80, 0.68, 0.76, 1.36, 8], [-0.80, 0.80, 0.67, 0.78, 1.36, 8], [-1.0, 0.78, 0.70, 0.78, 0.84, 8]]));
    for (const q of [-1, 1]) D.push(tint(tube([[q * 0.80, 0.78, 0.80], [q * 0.70, 1.36, 0.0], [q * 0.69, 1.36, -0.82], [q * 0.79, 0.80, -1.02]], 0.042), 0x14120f), tint(tube([[q * 0.70, 1.36, -0.38], [q * 0.84, 0.8, -0.42]], 0.04), 0x14120f));
    P.push(tint(both((q) => loft([[-0.95, 0.10, 0.08, 0.02, 0.80, 6], [-1.6, 0.10, 0.08, 0.12, 0.80, 6], [-2.35, 0.09, 0.07, 0.18, 0.76, 6]]).translate(q * 0.86, 0, 0)), c1)); P.push(tint(box(1.6, 0.5, 0.06, 0, 0.5, -2.34), c1));
    P.push(tint(loft([[2.28, 0.34, 0.26, 0.5, 0.60, 5], [1.7, 0.36, 0.28, 0.6, 0.77, 5], [1.1, 0.36, 0.28, 0.66, 0.84, 5]]), c2));
    for (const q of [-1, 1]) { P.push(tint(fender(0.61, 0.38, q * 0.97, -0.10, 1.72, 0.05, Math.PI - 0.05), c2), tint(fender(0.62, 0.40, q * 0.98, -0.10, -1.62, 0.05, Math.PI - 0.05), c2), tint(loft([[2.36, 0.10, 0.06, 0.12, 0.36, 5], [2.12, 0.15, 0.11, 0.10, 0.50, 5]]).translate(q * 0.93, 0, 0), c2), tint(loft([[1.22, 0.10, 0.07, -0.10, 0.52, 5], [0.7, 0.05, 0.03, -0.10, 0.60, 5]]).translate(q * 0.95, 0, 0), c2)); D.push(tint(box(0.10, 0.10, 1.9, q * 0.97, -0.16, 0.05), 0x1a1815), tint(box(0.14, 0.12, 0.2, q * 1.04, 0.92, 0.58), 0x15130f)); }
    for (const q of [-1, 1]) for (const z of [1.72, -1.62]) D.push(tint(cyl(0.63, 0.63, 0.34, q * 0.80, -0.10, z, 'x', 24), 0x0b0a09)); for (const q of [-1, 1]) D.push(tint(box(0.02, 0.6, 0.02, q * 0.955, 0.42, 0.62), 0x120b08), tint(box(0.02, 0.62, 0.02, q * 0.96, 0.4, -0.86), 0x120b08), tint(box(0.04, 0.04, 0.16, q * 0.955, 0.64, -0.7), 0x1a1815)); D.push(tint(box(1.9, 0.14, 0.12, 0, 0.0, -2.42), 0x24211e), tint(box(0.5, 0.22, 0.06, 0, -0.22, -2.4), 0x6d655c)); D.push(tint(box(1.7, 0.2, 4.2, 0, -0.14, -0.1), 0x12100e), tint(box(1.5, 0.3, 1.3, 0, 0.18, -1.65), 0x191613));
    D.push(tint(box(1.3, 0.26, 0.05, 0, 0.30, 2.42), 0x0a0908)); for (let i = 0; i < 6; i++) D.push(tint(box(0.03, 0.24, 0.03, -0.5 + i * 0.2, 0.30, 2.45), 0x3b3631));
    D.push(tint(tube([[-0.72, -0.06, 2.35], [-0.66, 0.0, 2.66], [0.66, 0.0, 2.66], [0.72, -0.06, 2.35]], 0.05), 0x2a2622), tint(tube([[-0.42, 0.0, 2.66], [-0.38, 0.50, 2.58], [0.38, 0.50, 2.58], [0.42, 0.0, 2.66]], 0.04), 0x2a2622), tint(box(0.95, 0.04, 0.5, 0, -0.12, 2.48, 0.5), 0x9a9289));
    for (const q of [-1, 1]) D.push(tint(tube([[q * 0.62, 0.3, -1.05], [q * 0.62, 1.40, -1.10], [q * 0.70, 0.3, -2.2]], 0.045), 0x1d1a17)); D.push(tint(tube([[0.62, 1.40, -1.10], [-0.62, 1.40, -1.10]], 0.045), 0x1d1a17));
    for (const q of [-0.36, 0.36]) D.push(wheelStub(0.44, 0.30).rotateX(-0.45).translate(q, 0.66, -1.62)); D.push(tint(cyl(0.12, 0.12, 0.7, 0, 0.46, -2.1, 'x'), 0xa5301c));
    for (const q of [-1, 1]) { L.push(box(0.26, 0.15, 0.05, q * 0.58, 0.34, 2.42)); A.push(box(0.07, 0.26, 0.04, q * 0.86, 0.56, -2.37)); } for (let i = 0; i < 6; i++) { L.push(cyl(0.085, 0.085, 0.04, -0.55 + i * 0.22, 1.50, 0.0, 'z')); D.push(tint(cyl(0.1, 0.07, 0.12, -0.55 + i * 0.22, 1.50, -0.06, 'z'), 0x0f0e0d)); } for (const q of [-0.18, 0.18]) L.push(cyl(0.08, 0.08, 0.04, q, 0.54, 2.63, 'z'));
    D.push(...driver(0.36, 0.56, -0.3, 0x9c1f12)); D.push(tint(tube([[0.95, -0.12, -0.6], [1.0, -0.1, -1.05]], 0.06), 0x8d857b));
    return { P, D, L, A, G, plate: [[0.962, 0.36, -0.12, 1.05, 0.62]], roof: [0, 1.43, -0.42, 0.95, 0.8], w: [0.38, 0.40], exhaust: [1.0, -0.1, -1.1] };
  },
  kolos(c1, c2) {
    const P = [], D = [], L = [], A = [], G = [];
    P.push(tint(loft([[2.62, 1.0, 0.96, 0.10, 1.06, 9], [2.50, 1.10, 1.04, 0.02, 1.10, 10], [0.75, 1.12, 1.05, 0.0, 1.12, 10], [0.62, 1.10, 1.02, 0.02, 1.10, 10]]), c1));
    P.push(tint(loft([[2.10, 0.98, 0.92, 1.92, 2.08, 8], [1.6, 1.0, 0.92, 1.92, 2.13, 8], [0.68, 1.0, 0.92, 1.92, 2.10, 8]]), c1)); P.push(tint(box(2.0, 0.85, 0.12, 0, 1.5, 0.68), c1));
    G.push(loft([[2.56, 1.0, 0.98, 1.06, 1.12, 9], [2.18, 1.01, 0.93, 1.08, 1.98, 9], [0.78, 1.01, 0.93, 1.08, 1.98, 9], [0.70, 1.0, 0.93, 1.08, 1.98, 9]]));
    for (const q of [-1, 1]) D.push(tint(tube([[q * 1.01, 1.08, 2.58], [q * 0.94, 1.98, 2.18]], 0.055), 0x14120f), tint(tube([[q * 0.96, 1.96, 1.45], [q * 1.05, 1.08, 1.45]], 0.055), 0x14120f), tint(box(0.1, 0.42, 0.26, q * 1.28, 1.45, 2.35), 0x161411), tint(tube([[q * 1.0, 1.7, 2.3], [q * 1.28, 1.55, 2.35]], 0.025), 0x161411));
    for (const q of [-1, 1]) for (const z of [1.95, -1.85]) D.push(tint(cyl(0.89, 0.89, 0.46, q * 0.92, -0.02, z, 'x', 24), 0x0b0a09)); D.push(tint(box(1.0, 0.36, 5.1, 0, -0.06, 0), 0x15120f)); P.push(tint(loft([[0.35, 1.08, 1.02, 0.55, 1.30, 9], [-2.55, 1.10, 1.02, 0.55, 1.34, 9], [-2.7, 1.04, 0.98, 0.60, 1.28, 9]]), c2)); D.push(tint(box(1.8, 0.06, 2.6, 0, 1.35, -1.15), 0x171412));
    for (const q of [-1, 1]) { P.push(tint(fender(0.90, 0.46, q * 1.18, -0.02, 1.95, 0.0, Math.PI, 0.06), c2), tint(fender(0.90, 0.5, q * 1.20, 0.0, -1.85, 0.0, Math.PI, 0.06), c1)); D.push(tint(cyl(0.11, 0.11, 2.3, q * 0.86, 1.35, 0.45), 0xb3aaa0), tint(cyl(0.15, 0.15, 1.0, q * 0.86, 1.15, 0.45), 0x5b544d), tint(cyl(0.26, 0.26, 1.2, q * 1.02, 0.18, 0.05, 'z'), 0x9e968c)); }
    D.push(tint(tube([[0.95, 1.36, 0.2], [0.95, 2.2, 0.1], [-0.95, 2.2, 0.1], [-0.95, 1.36, 0.2]], 0.07), 0x1d1a17), tint(tube([[0.95, 2.2, 0.1], [0.98, 1.36, -1.9]], 0.06), 0x1d1a17), tint(tube([[-0.95, 2.2, 0.1], [-0.98, 1.36, -1.9]], 0.06), 0x1d1a17)); for (const z of [-0.7, -1.75]) D.push(wheelStub(0.66, 0.42).rotateZ(Math.PI / 2).translate(0, 1.6, z));
    D.push(tint(box(2.3, 0.34, 0.3, 0, 0.0, 2.72), 0x2a2622), tint(box(1.5, 0.55, 0.05, 0, 0.58, 2.62), 0x0b0a09)); for (let i = 0; i < 5; i++) D.push(tint(box(1.5, 0.035, 0.04, 0, 0.38 + i * 0.1, 2.66), 0x4b453e)); D.push(tint(tube([[-0.8, 0.0, 2.9], [-0.8, 0.95, 2.82], [0.8, 0.95, 2.82], [0.8, 0.0, 2.9]], 0.06), 0x2a2622), tint(tube([[-0.8, 0.5, 2.86], [0.8, 0.5, 2.86]], 0.05), 0x2a2622));
    for (const q of [-1, 1]) { L.push(box(0.3, 0.2, 0.05, q * 0.86, 0.52, 2.64), cyl(0.12, 0.12, 0.04, q * 0.4, 0.98, 2.90, 'z')); D.push(tint(cyl(0.14, 0.1, 0.12, q * 0.4, 0.98, 2.84, 'z'), 0x111111)); A.push(box(0.3, 0.1, 0.05, q * 0.8, 0.45, -2.72)); } for (let i = 0; i < 6; i++) { L.push(cyl(0.11, 0.11, 0.04, -0.7 + i * 0.28, 2.27, 1.95, 'z')); D.push(tint(cyl(0.13, 0.09, 0.14, -0.7 + i * 0.28, 2.27, 1.88, 'z'), 0x0f0e0d)); }
    D.push(...driver(0.5, 1.15, 1.45, 0x2c5b62, 1.15));
    return { P, D, L, A, G, plate: [[1.10, 0.95, -1.2, 1.5, 0.68], [1.115, 0.6, 1.2, 0.9, 0.7]], w: [0.50, 0.56], exhaust: [0.86, 2.55, 0.45] };
  },
};
function wheelStub(R, w) { return wheel(FINE).scale(w, R, R); }

const PAL = [[0xd97a08, 0x1b1a19], [0x1f6f78, 0xe6dcc8], [0xe3d3b0, 0x9c1f12], [0x5c7a1e, 0x1b1a19], [0x24221f, 0xd97a08], [0xb8b0a4, 0x1f4d8a], [0x6d1f16, 0xd9b25a], [0xb81f0c, 0xefe6d6]];
const cache = {};
function plateTex(n, a) { const c = document.createElement('canvas'); c.width = 256; c.height = 160; const x = c.getContext('2d'); x.fillStyle = '#e9dfcb'; x.fillRect(0, 0, 256, 160); x.fillStyle = a; x.fillRect(0, 0, 256, 22); x.fillRect(0, 138, 256, 22); x.fillStyle = '#17120e'; x.font = 'italic 104px Anton, Impact, "Arial Black", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), 124, 84); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

const MAT = { P: [0.38, 0.1, 0, 1], D: [0.52, 0.45, 0, 0], L: [0.2, 0, 1, 0], A: [0.4, 0, 2, 0], G: [0.08, 0, 0, 0] };
// Alles van een carrosserie in een geometrie: ruwheid, metaal en licht zitten in de hoekpunten.
function bodyGeo(type, id, fine) {
  FINE = fine; const [c1, c2] = PAL[id], S = shapes[type](c1, c2), out = []; for (const k of ['P', 'D', 'L', 'A', ...(fine ? [] : ['G'])]) for (let g of S[k] || []) { g = clean(g); if (!g.attributes.color) g = tint(g, k === 'L' ? 0xfff1d8 : k === 'G' ? 0x0a0c0d : 0x660a04); const m = new Float32Array(g.attributes.position.count * 4); for (let i = 0; i < m.length; i += 4) m.set(MAT[k], i); g.setAttribute('aMat', new THREE.BufferAttribute(m, 4)); out.push(g); }
  FINE = true; return { S, geo: mergeVertices(mergeGeometries(out), 1e-4) };
}
const M4 = new THREE.Matrix4(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), P1 = new THREE.Vector3(), S1 = new THREE.Vector3(), X = V(1, 0, 0), Z = V(0, 0, 1), shadowMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

// Alle wielen en draagarmen van alle auto's samen: drie tekenopdrachten in totaal.
export class Fleet {
  constructor(scene, cars, q) {
    this.q = q; const mk = (g, n, m, sh) => { const o = new THREE.InstancedMesh(g, m, n); o.frustumCulled = false; o.receiveShadow = sh; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(o); return o; };
    const rub = carMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.1 }, { key: 'rubber', instanced: true }); this.w = [cache.wh ??= mergeVertices(wheel(true), 1e-4), cache.wl ??= mergeVertices(wheel(false), 1e-4)].map((g, i) => { g = g.clone(); const a = new THREE.InstancedBufferAttribute(new Float32Array(72 * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aDirt', a); const o = mk(g, 72, rub, !i); o.dirt = a; return o; });
    this.arms = mk(cache.arm ??= clean(new THREE.CylinderGeometry(1, 1.2, 1, 6, 1, true).rotateX(Math.PI / 2)), 64, new THREE.MeshStandardMaterial({ metalness: 0.4, roughness: 0.5 }), false); this.arms.setColorAt(0, new THREE.Color()); this.c = [new THREE.Color(0x3a3531), new THREE.Color(0xc78a12)];
    this.pan = mk(cache.pan ??= new THREE.BoxGeometry(1, 1, 1), 60, new THREE.MeshStandardMaterial({ metalness: 0.3, roughness: 0.5 }), false); this.pan.setColorAt(0, new THREE.Color());
    this.views = cars.map((c) => new CarView(c, scene, q, this)); this.scene = scene;
  }
  wheel(lo, m, dirt, burnt) { const o = this.w[lo]; if (o.count >= 72) return; o.setMatrixAt(o.count, m); o.dirt.setXYZW(o.count, dirt, 0, burnt, 0); o.count++; }
  panel(o, q) { const p = this.pan; if (p.count >= 60) return; p.setMatrixAt(p.count, M4.compose(o.p, q, o.s)); p.setColorAt(p.count++, o.col); }
  arm(m, k) { const o = this.arms; o.setMatrixAt(o.count, m); o.setColorAt(o.count++, this.c[k]); }
  update(dt, race, cu, menu) {
    this.w[0].count = this.w[1].count = this.arms.count = this.pan.count = 0; for (const v of this.views) v.update(dt, race, cu, menu);
    for (const o of [...this.w, this.arms, this.pan]) { o.visible = o.count > 0; for (const a of [o.instanceMatrix, o.dirt, o.instanceColor]) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, o.count * a.itemSize); a.needsUpdate = true; } }
  }
}
export class CarView {
  constructor(car, scene, q, fleet) {
    this.car = car; this.fleet = fleet; this.q = q; const s = car.spec, k = car.type + car.id, hi = (cache['h' + k] ??= bodyGeo(car.type, car.id, true)), lo = (cache['l' + k] ??= bodyGeo(car.type, car.id, false)), S = hi.S; this.dirt = { value: new THREE.Vector4() }; this.root = new THREE.Group(); scene.add(this.root); this.wd = S.w; this.exhaust = S.exhaust;
    const o = { dirt: this.dirt, vertexMat: true }, mk = (g, m) => { const e = new THREE.Mesh(g, m); this.root.add(e); return e; };
    this.hi = mk(hi.geo, carMaterial({ vertexColors: true, ...(q.high && { clearcoat: 1, clearcoatRoughness: 0.12 }) }, { ...o, key: 'body', coat: q.high })); this.hi.receiveShadow = true; this.lo = mk(lo.geo, carMaterial({ vertexColors: true }, { ...o, key: 'body' }));
    this.shadow = mk(lo.geo, shadowMat); this.shadow.castShadow = true; this.glass = S.G ? mk(cache['g' + k] ??= mergeGeometries(S.G.map(clean)), new THREE.MeshStandardMaterial({ color: 0x0a0c0d, roughness: 0.06, transparent: true, opacity: 0.72, envMapIntensity: 1.6 })) : null;
    const nr = [7, 23, 88, 41, 15, 66, 9, 1][car.id], pg = (cache['p' + k] ??= (() => { const l = []; for (const [x, y, z, w, h] of S.plate) for (const sd of [-1, 1]) l.push(new THREE.PlaneGeometry(w, h).rotateY((sd * Math.PI) / 2).translate(sd * (x + 0.012), y, z)); if (S.roof) l.push(new THREE.PlaneGeometry(S.roof[3], S.roof[4]).rotateZ(Math.PI).rotateX(-Math.PI / 2).translate(S.roof[0], S.roof[1], S.roof[2])); return mergeGeometries(l); })());
    this.plate = mk(pg, carMaterial({ map: (cache['t' + car.id] ??= plateTex(nr, '#' + new THREE.Color(PAL[car.id][0]).getHexString())), roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }, { dirt: this.dirt, key: 'plate' })); this.debris = []; this.visible = true;
  }
  update(dt, race, cu, menu) {
    const c = this.car, s = c.spec, F = this.fleet; this.root.position.set(...c.p); this.root.quaternion.set(...c.q); this.dirt.value.set(c.dirt, c.input.brake > 0.1 || c.input.hand ? 9 : 1.5, c.wrecked ? 1 : 0, 0);
    const dist = Math.hypot(c.p[0] - cu.x, c.p[1] - cu.y, c.p[2] - cu.z), blink = c.ghost > 0 && Math.floor(c.ghost * 14) % 2, near = dist < 48;
    const see = !blink && (!menu || c.isPlayer) && (c.isPlayer || (dist > s.box[2] * 0.95 + 0.3 && dist < 420 && (dist < 40 || cu.seesAt(c.p[0], c.p[2])) && cu.inView(c.p[0], c.p[1], c.p[2], 4.5)));
    const hi = dist < (this.q.high ? 45 : 13) || c.isPlayer; this.visible = see; this.hi.visible = see && hi; this.lo.visible = see && !hi; if (this.glass) this.glass.visible = see && hi; this.plate.visible = see && dist < 60; this.shadow.visible = near && !blink && (!menu || c.isPlayer); this.root.visible = this.hi.visible || this.lo.visible || this.shadow.visible;
    if (see && !c.wrecked) c.wheels.forEach((w, i) => {
      const y = w.y - (s.L - w.comp), k = w.front ? 0 : 1; Q1.setFromAxisAngle(UP, w.front ? -c.steer * 1.15 : 0).multiply(Q2.setFromAxisAngle(X, w.spin)).premultiply(this.root.quaternion); P1.set(w.x, y, w.z).applyQuaternion(this.root.quaternion).add(this.root.position); F.wheel(hi ? 0 : 1, M4.compose(P1, Q1, S1.set(this.wd[k], w.R, w.R)), c.dirt, 0);
      if (dist > 28) return; const ix = Math.sign(w.x) * 0.32, set = (n, r, x0, y0, z0, x1, y1, z1) => { const l = Math.hypot(x1 - x0, y1 - y0, z1 - z0); Q1.setFromUnitVectors(Z, P1.set((x1 - x0) / l, (y1 - y0) / l, (z1 - z0) / l)).premultiply(this.root.quaternion); P1.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).applyQuaternion(this.root.quaternion).add(this.root.position); F.arm(M4.compose(P1, Q1, S1.set(r, r, l)), n); }; set(0, 0.05, ix, -0.12, w.z, w.x * 0.92, y, w.z); set(1, 0.065, ix * 1.5, 0.42 * (s.R / 0.5), w.z - 0.1, w.x * 0.78, y + 0.02, w.z);
    });
    for (const o of this.debris) { o.t += dt; o.v[1] -= 13.5 * dt; o.p.x += o.v[0] * dt; o.p.y += o.v[1] * dt; o.p.z += o.v[2] * dt; const h = race.world.height(o.p.x, o.p.z) + o.r; if (o.p.y < h) { o.p.y = h; if (o.v[1] < 0) o.v[1] *= -0.45; o.v[0] *= 0.93; o.v[2] *= 0.93; o.w *= 0.96; } o.e.x += o.w * dt; o.e.z += o.w * 0.6 * dt; Q1.setFromEuler(o.e); if (cu.inView(o.p.x, o.p.y, o.p.z, 1)) { if (o.panel) F.panel(o, Q1); else F.wheel(dist < 30 ? 0 : 1, M4.compose(o.p, Q1, o.s), c.dirt, 0.6); } }
  }
  wreck() { // wielen en platen vliegen eraf
    const c = this.car, s = c.spec, R = Math.random; this.repair(); const add = (p, r, e) => { this.debris.push({ p, r, t: 0, e: new THREE.Euler(R() * 6, R() * 6, R() * 6), w: 5 + R() * 18, v: [c.v[0] * 0.75 + (R() - 0.5) * 13, Math.max(c.v[1], 0) + 4 + R() * 9, c.v[2] * 0.75 + (R() - 0.5) * 13], ...e }); };
    c.wheels.forEach((w) => add(V(w.x, -0.3, w.z).applyQuaternion(this.root.quaternion).add(this.root.position), w.R * 0.9, { s: V(this.wd[w.front ? 0 : 1], w.R, w.R) }));
    for (let k = 0; k < 7; k++) add(V(c.p[0] + (R() - 0.5) * 2, c.p[1] + 0.6, c.p[2] + (R() - 0.5) * 2), 0.08, { panel: true, s: V(0.7 - (k % 3) * 0.15, 0.04, 0.9 - (k % 3) * 0.2), col: new THREE.Color(k < 5 ? PAL[c.id][k & 1] : 0x1a1816) });
  }
  repair() { this.debris.length = 0; }
}
