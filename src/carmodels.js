// Procedurele voertuigen: carrosserie als loft langs +z, buizenframe, wielen met noppen.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices, toCreasedNormals } from '../vendor/BufferGeometryUtils.js';
import { SPECS } from './vehicle.js';
import { carMaterial } from './shading.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z), d = new THREE.Object3D(), UP = V(0, 1, 0);
const clean = (g) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g; };
const tint = (g, c) => { g = clean(g); const k = new THREE.Color(c), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) { a[i] = k.r; a[i + 1] = k.g; a[i + 2] = k.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const box = (w, h, l, x, y, z, rx = 0, ry = 0, rz = 0) => { d.position.set(x, y, z); d.rotation.set(rx, ry, rz); d.quaternion.setFromEuler(d.rotation); d.scale.set(1, 1, 1); d.updateMatrix(); const s = Math.min(w, h, l) * 0.18, sh = new THREE.Shape([[-w / 2 + s, -h / 2], [w / 2 - s, -h / 2], [w / 2, -h / 2 + s], [w / 2, h / 2 - s], [w / 2 - s, h / 2], [-w / 2 + s, h / 2], [-w / 2, h / 2 - s], [-w / 2, -h / 2 + s]].map((p) => new THREE.Vector2(...p))); return clean(new THREE.ExtrudeGeometry(sh, { depth: l - 2 * s, bevelSize: s, bevelThickness: s, bevelSegments: 1, bevelOffset: -s }).translate(0, 0, -(l - 2 * s) / 2)).applyMatrix4(d.matrix); };
const tube = (pts, r = 0.035, n = 7) => { const out = []; for (let i = 0; i < pts.length - 1; i++) { const a = V(...pts[i]), b = V(...pts[i + 1]), l = a.distanceTo(b); d.position.copy(a).lerp(b, 0.5); d.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize()); d.scale.set(1, 1, 1); d.updateMatrix(); out.push(clean(new THREE.CylinderGeometry(r, r, l, n)).applyMatrix4(d.matrix), clean(new THREE.SphereGeometry(r, n, 4)).translate(...pts[i])); } return mergeGeometries(out); };
const both = (f) => mergeGeometries([f(1), f(-1)]);
const cyl = (r1, r2, h, x, y, z, ax = 'y', n = 16) => { const g = clean(new THREE.CylinderGeometry(r1, r2, h, n)); if (ax === 'x') g.rotateZ(Math.PI / 2); if (ax === 'z') g.rotateX(Math.PI / 2); return g.translate(x, y, z); };
// doorsneden: [z, halve breedte onder, halve breedte boven, y onder, y boven, hoekigheid]
function loft(secs, crease = 0.7, sub = 3) {
  const n = 28, P = [], I = [], S = []; for (let i = 0; i < secs.length - 1; i++) for (let k = 0; k < sub; k++) { const t = k / sub, a = secs[i], b = secs[i + 1]; S.push(a.map((v, q) => v + (b[q] - v) * t)); } S.push(secs[secs.length - 1]);
  for (const [z, wb, wt, y0, y1, p = 5] of S) for (let j = 0; j < n; j++) { const a = (j / n) * Math.PI * 2 + Math.PI / n, c = Math.cos(a), s = Math.sin(a), e = 2 / p, x = Math.sign(c) * Math.pow(Math.abs(c), e), y = Math.sign(s) * Math.pow(Math.abs(s), e), t = (y + 1) / 2; P.push(x * (wb + (wt - wb) * t), y0 + (y1 - y0) * t, z); }
  for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + ((j + 1) % n), c = a + n, e = b + n; I.push(a, b, c, b, e, c); }
  for (const [o, f] of [[0, 1], [(S.length - 1) * n, 0]]) for (let j = 1; j < n - 1; j++) f ? I.push(o, o + j + 1, o + j) : I.push(o, o + j, o + j + 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return clean(toCreasedNormals(g, crease));
}
// spatbord: boog om het wiel
function fender(R, w, x, y, z, a0 = -0.25, a1 = Math.PI + 0.25, th = 0.05) { const s = new THREE.Shape(), n = 14; for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * (R + th), Math.sin(a) * (R + th)); } for (let i = n; i >= 0; i--) { const a = a0 + ((a1 - a0) * i) / n; s.lineTo(Math.cos(a) * R, Math.sin(a) * R); } return clean(toCreasedNormals(new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 }).rotateY(-Math.PI / 2).translate(x + w / 2, y, z), 0.6)); }
function wheel(R, w, lugs, rimC, spokes = 6) {
  const pr = [[0.62, -0.5], [0.86, -0.52], [0.95, -0.44], [0.965, -0.2], [0.97, 0], [0.965, 0.2], [0.95, 0.44], [0.86, 0.52], [0.62, 0.5]].map(([r, z]) => new THREE.Vector2(r * R, z * w)), out = [tint(new THREE.LatheGeometry(pr, 30).rotateZ(Math.PI / 2), 0x0c0b0a)];
  for (let i = 0; i < lugs; i++) for (const s of [-1, 0, 1]) { const a = ((i + (s ? 0.5 : 0)) / lugs) * Math.PI * 2, g = box(w * (s ? 0.36 : 0.32), R * 0.09, R * 0.15, s * w * 0.33, R * 0.985, 0, 0, s * 0.45, s * -0.12); out.push(tint(g.rotateX(a), 0x15120f)); }
  for (const s of [-1, 1]) { out.push(tint(new THREE.LatheGeometry([[0.63, 0.46], [0.60, 0.50], [0.54, 0.42], [0.50, 0.1]].map(([r, z]) => new THREE.Vector2(r * R, z * w * s)), 24).rotateZ(Math.PI / 2), rimC)); for (let k = 0; k < spokes; k++) out.push(tint(box(0.05, R * 0.46, R * 0.15, -s * w * 0.3, R * 0.31, 0).rotateX((k / spokes) * Math.PI * 2), rimC)); out.push(tint(cyl(R * 0.17, R * 0.19, w * 0.8, 0, 0, 0, 'x'), 0x2a2724)); }
  out.push(tint(cyl(R * 0.42, R * 0.42, w * 0.16, 0, 0, 0, 'x', 20), 0x4a4642)); return mergeGeometries(out.map(clean));
}
const driver = (x, y, z, c, k = 1) => [tint(new THREE.SphereGeometry(0.17 * k, 16, 12).scale(1, 1.08, 1.15).translate(x, y + 0.47 * k, z), c), tint(new THREE.SphereGeometry(0.165 * k, 14, 10, 0, 6.3, 1.15, 0.75).scale(1.03, 1.05, 1.2).translate(x, y + 0.48 * k, z + 0.012), 0x070809), tint(box(0.46 * k, 0.46 * k, 0.28 * k, x, y + 0.1 * k, z - 0.04, 0.12), c), ...[-1, 1].map((s) => tint(tube([[x + s * 0.23 * k, y + 0.22 * k, z], [x + s * 0.27 * k, y, z + 0.2 * k], [x + s * 0.12 * k, y + 0.05 * k, z + 0.45 * k]], 0.06 * k), c)), tint(new THREE.TorusGeometry(0.17 * k, 0.018, 6, 18).rotateX(-0.35).translate(x, y + 0.06 * k, z + 0.47 * k), 0x0c0c0c)];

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
function wheelStub(R, w) { return wheel(R, w, 16, 0x6b645b, 5); }

const PAL = [[0xd97a08, 0x1b1a19], [0x1f6f78, 0xe6dcc8], [0xe3d3b0, 0x9c1f12], [0x5c7a1e, 0x1b1a19], [0x24221f, 0xd97a08], [0xb8b0a4, 0x1f4d8a], [0x6d1f16, 0xd9b25a], [0xb81f0c, 0xefe6d6]];
const cache = {};
function plateTex(n, a) { const c = document.createElement('canvas'); c.width = 256; c.height = 160; const x = c.getContext('2d'); x.fillStyle = '#e9dfcb'; x.fillRect(0, 0, 256, 160); x.fillStyle = a; x.fillRect(0, 0, 256, 22); x.fillRect(0, 138, 256, 22); x.fillStyle = '#17120e'; x.font = 'italic 104px Anton, Impact, "Arial Black", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), 124, 84); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

export class CarView {
  constructor(car, scene, q) {
    this.car = car; const [c1, c2] = PAL[car.id], S = shapes[car.type](c1, c2), s = car.spec; this.dirt = { value: new THREE.Vector4() }; this.root = new THREE.Group(); scene.add(this.root); this.body = new THREE.Group(); this.root.add(this.body);
    const u = this.dirt, mk = (l, m, sh = true) => { const o = new THREE.Mesh(mergeGeometries(l.map(clean)), m); o.castShadow = sh; o.receiveShadow = true; this.body.add(o); return o; };
    mk(S.P, carMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.1, clearcoat: q.high ? 1 : 0, clearcoatRoughness: 0.12, envMapIntensity: 1.1 }, u, 'paint' + q.high));
    this.metal = carMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.45 }, u, 'metal'); mk(S.D, this.metal);
    if (S.G) mk(S.G, carMaterial({ color: 0x0a0c0d, roughness: 0.06, metalness: 0, clearcoat: 0, transparent: true, opacity: 0.72, envMapIntensity: 1.6 }, u, 'glass'), false);
    this.lamp = new THREE.MeshStandardMaterial({ color: 0xfff1d8, emissive: 0xffdca8, emissiveIntensity: 5, roughness: 0.2 }); mk(S.L, this.lamp, false); this.tail = new THREE.MeshStandardMaterial({ color: 0x660a04, emissive: 0xff1c08, emissiveIntensity: 1.5 }); mk(S.A, this.tail, false);
    const nr = [7, 23, 88, 41, 15, 66, 9, 1][car.id], pm = carMaterial({ map: plateTex(nr, '#' + new THREE.Color(c1).getHexString()), roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }, u, 'plate');
    for (const [x, y, z, w, h] of S.plate) for (const sd of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), pm); m.position.set(sd * (x + 0.012), y, z); m.rotation.y = (sd * Math.PI) / 2; this.body.add(m); } if (S.roof) { const m = new THREE.Mesh(new THREE.PlaneGeometry(S.roof[3], S.roof[4]), pm); m.position.set(S.roof[0], S.roof[1], S.roof[2]); m.rotation.set(-Math.PI / 2, 0, Math.PI); this.body.add(m); }
    this.exhaust = S.exhaust; this.wheels = []; this.debris = []; this.arms = [];
    const gk = car.type; cache[gk] ??= [wheel(s.Rf, S.w[0], 20, 0xa89f93), wheel(s.R, S.w[1], 20, 0xa89f93)];
    const rub = carMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.1 }, u, 'rubber');
    car.wheels.forEach((w, i) => { const g = new THREE.Group(), m = new THREE.Mesh(cache[gk][w.front ? 0 : 1], rub); m.castShadow = m.receiveShadow = true; g.add(m); this.root.add(g); this.wheels.push({ g, m });
      // draagarm en schokdemper
      const arm = new THREE.Mesh(cache.arm ??= clean(new THREE.CylinderGeometry(0.045, 0.06, 1, 7).rotateX(Math.PI / 2)), cache.am ??= new THREE.MeshStandardMaterial({ color: 0x3a3531, metalness: 0.6, roughness: 0.5 })), sp = new THREE.Mesh(cache.spr ??= clean(new THREE.CylinderGeometry(0.07, 0.07, 1, 9).rotateX(Math.PI / 2)), cache.sm ??= new THREE.MeshStandardMaterial({ color: 0xc78a12, metalness: 0.3, roughness: 0.45 })); this.root.add(arm, sp); this.arms.push([arm, sp]); });
  }
  update(dt, race) {
    const c = this.car, s = c.spec; this.root.position.set(...c.p); this.root.quaternion.set(...c.q); this.dirt.value.set(c.dirt, c.heat, c.wrecked ? 1 : 0, 0);
    this.tail.emissiveIntensity = c.input.brake > 0.1 || c.input.hand ? 9 : 1.5; this.lamp.emissiveIntensity = c.wrecked ? 0 : 5; this.root.visible = !(c.ghost > 0 && Math.floor(c.ghost * 14) % 2);
    c.wheels.forEach((w, i) => { const v = this.wheels[i]; if (c.wrecked) return; const y = w.y - (s.L - w.comp); v.g.position.set(w.x, y, w.z); v.g.rotation.y = w.front ? -c.steer * 1.15 : 0; v.m.rotation.x = w.spin;
      const [a, b] = this.arms[i], ix = Math.sign(w.x) * 0.32, set = (o, x0, y0, z0, x1, y1, z1) => { const l = Math.hypot(x1 - x0, y1 - y0, z1 - z0); o.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); o.scale.set(1, 1, l); d.position.set(0, 0, 0); d.up.set(0, 1, 0); o.quaternion.setFromUnitVectors(V(0, 0, 1), V(x1 - x0, y1 - y0, z1 - z0).divideScalar(l)); }; set(a, ix, -0.12, w.z, w.x * 0.92, y, w.z); set(b, ix * 1.5, 0.42 * (s.R / 0.5), w.z - 0.1, w.x * 0.78, y + 0.02, w.z); });
    for (const o of this.debris) { o.t += dt; o.v[1] -= 13.5 * dt; o.p.x += o.v[0] * dt; o.p.y += o.v[1] * dt; o.p.z += o.v[2] * dt; const h = race.world.height(o.p.x, o.p.z) + o.r; if (o.p.y < h) { o.p.y = h; if (o.v[1] < 0) o.v[1] *= -0.45; o.v[0] *= 0.93; o.v[2] *= 0.93; o.w *= 0.96; } o.m.position.copy(o.p); o.m.rotation.x += o.w * dt; o.m.rotation.z += o.w * 0.6 * dt; }
  }
  wreck(scene) { // wielen en platen vliegen eraf
    const c = this.car; this.repair(scene); const add = (m, p, r) => { scene.add(m); this.debris.push({ m, p, r, t: 0, w: 5 + Math.random() * 18, v: [c.v[0] * 0.75 + (Math.random() - 0.5) * 13, Math.max(c.v[1], 0) + 4 + Math.random() * 9, c.v[2] * 0.75 + (Math.random() - 0.5) * 13] }); };
    this.wheels.forEach((w, i) => { w.g.updateWorldMatrix(true, true); const m = w.m.clone(); m.quaternion.setFromRotationMatrix(w.m.matrixWorld); add(m, V(0, 0, 0).setFromMatrixPosition(w.m.matrixWorld), c.wheels[i].R * 0.9); w.g.visible = false; }); this.arms.flat().forEach((a) => (a.visible = false));
    const pg = (cache.panel ??= [0, 1, 2].map((k) => tint(box(0.7 - k * 0.15, 0.04, 0.9 - k * 0.2, 0, 0, 0), 0xffffff))); for (let k = 0; k < 7; k++) { const m = new THREE.Mesh(pg[k % 3], new THREE.MeshStandardMaterial({ color: k < 5 ? PAL[c.id][k & 1] : 0x1a1816, roughness: 0.5, metalness: 0.3 })); m.rotation.set(Math.random() * 6, Math.random() * 6, 0); m.castShadow = true; add(m, V(c.p[0] + (Math.random() - 0.5) * 2, c.p[1] + 0.6, c.p[2] + (Math.random() - 0.5) * 2), 0.08); }
  }
  repair(scene) { for (const o of this.debris) scene.remove(o.m); this.debris.length = 0; for (const w of this.wheels) w.g.visible = true; this.arms.flat().forEach((a) => (a.visible = true)); }
}
