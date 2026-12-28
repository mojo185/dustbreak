// De mensen in en op de voertuigen: een pop van losse ledematen (botten) die meebeweegt met sturen, klappen en sprongen.
// Alle botten zitten in de vorm van de auto zelf, dus een bestuurder kost geen extra tekenopdracht.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { clamp, smooth } from './noise.js';

export const BONES = 12, TORSO = 1, HEAD = 2, BAR = 7; // 0 = vast aan de auto, 3/4 = linkerarm, 5/6 = rechterarm, 7 = stuur, 8 t/m 11 = benen
const V = (x, y, z) => new THREE.Vector3(x, y, z), M = () => new THREE.Matrix4(), ONE = V(1, 1, 1);
// Maten in autocoördinaten. at = borst, k = schaal, bar = midden en as van het stuur, grip = hand op het stuur (links, rechts gespiegeld).
function plan(o) {
  if (o.quad) return { bike: true, k: 1, hip: V(0, 0.47, -0.30), sh: V(0.236, 0.90, -0.08), neck: V(0, 0.96, -0.03), head: V(0, 1.12, 0.03), bar: V(0, 0.52, 0.42), axis: V(0, 0.93, -0.37).normalize(), grip: V(0.35, 0.625, 0.30), arm: [0.29, 0.29], elbow: V(1, 0.25, -0.5), leg: V(0.13, 0.45, -0.27), foot: V(0.36, -0.13, 0.02), legs: [0.42, 0.42], knee: V(0.75, 0.45, 1) };
  if (o.bike) return { bike: true, k: 1, hip: V(0, 0.58, -0.24), sh: V(0.236, 1.0, 0.0), neck: V(0, 1.06, 0.05), head: V(0, 1.22, 0.11), bar: V(0, 0.62, 0.48), axis: V(0, 0.93, -0.37).normalize(), grip: V(0.36, 0.715, 0.355), arm: [0.29, 0.29], elbow: V(1, 0.25, -0.5), leg: V(0.122, 0.56, -0.22), foot: V(0.215, -0.09, -0.07), legs: [0.42, 0.42], knee: V(0.35, 0.3, 1) };
  const [x, y, z] = o.at, k = o.k || 1, p = (a, b, c) => V(a * k, b * k, c * k); return { k, base: V(x, y, z), hip: p(0, -0.24, -0.06), sh: p(0.2, 0.20, -0.03), neck: p(0, 0.27, -0.01), head: p(0, 0.45, 0.01), bar: p(0, 0.06, 0.45), axis: V(0, 0.34, 0.94), grip: p(0.158, 0.08, 0.442), arm: [0.285 * k, 0.29 * k], elbow: V(0.55, -1, -0.1) };
}
const DAB = V(0.38, 0.02, 0.36); // de voet aan de binnenkant van de bocht: van de steun, naar voren gestoken
function frame(a, b, pole, m) { const z = b.clone().sub(a).normalize(), x = pole.clone().cross(z).normalize(), y = z.clone().cross(x); return m.makeBasis(x, y, z).setPosition(a); }
function joint(a, b, l1, l2, pole) { // waar zit de elleboog of knie
  const d = b.clone().sub(a), l = d.length(), s = Math.max(1, (l / (l1 + l2)) * 1.002); l1 *= s; l2 *= s; d.divideScalar(l); const t = (l * l + l1 * l1 - l2 * l2) / (2 * l), h = Math.sqrt(Math.max(0, l1 * l1 - t * t)), p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(); return a.clone().addScaledVector(d, t).addScaledVector(p, h);
}
const mir = (v, s) => V(v.x * s, v.y, v.z);

export class Rig {
  constructor(o) {
    const P = (this.P = plan(o)); this.o = o; this.bones = Array.from({ length: BONES }, M); this.s = { roll: 0, pitch: 0, y: 0, vr: 0, vp: 0, vy: 0, yaw: 0, nod: 0, rise: 0, st: 0, bank: 0, dab: 0, tight: 0 }; this.v = null; this.t = Math.random() * 9; this.T1 = M(); this.T2 = M(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler();
    this.look = null; this.L0 = this.pose(0); this.rest = this.L0.map(([a, b, pole]) => frame(a, b, pole, M()).invert()); this.pose(1);
  }
  // Draaien om een punt: B = T(punt + schuif) R T(-punt)
  about(B, p, q, dx = 0, dy = 0, dz = 0) { this.T1.compose(V(p.x + dx, p.y + dy, p.z + dz), q, ONE); return B.multiplyMatrices(this.T1, this.T2.makeTranslation(-p.x, -p.y, -p.z)); }
  pose(apply) {
    const { P, s, bones: B, q, e } = this, r = P.bike ? s.rise : 0;
    this.about(B[TORSO], P.hip, q.setFromEuler(e.set(s.pitch + r * 0.22, 0, s.roll)), s.bank * 0.16, clamp(s.y, -0.12, 0.09) * P.k + r * 0.2, -r * 0.05);
    this.about(B[HEAD], P.neck, q.setFromEuler(e.set(s.nod - s.pitch * 0.6 - r * 0.2, s.yaw, s.bank ? -(s.bank + s.roll) * 0.8 : -s.roll * 0.7, 'YXZ'))); e.order = 'XYZ'; B[HEAD].premultiply(B[TORSO]);
    this.about(B[BAR], P.bar, q.setFromAxisAngle(P.axis, s.st)); const L = this.limbs(); if (!apply) return L;
    L.forEach(([a, b, pole], i) => frame(a, b, pole, B[i < 4 ? 3 + i : 4 + i]).multiply(this.rest[i])); if (P.base) for (let i = 1; i < 8; i++) { this.T1.makeTranslation(P.base.x, P.base.y, P.base.z); this.T2.makeTranslation(-P.base.x, -P.base.y, -P.base.z); B[i].premultiply(this.T1).multiply(this.T2); }
  }
  limbs() { // [begin, eind, buigrichting] van elke ledemaat, van schouder tot voet
    const { P, bones: B } = this, out = [];
    for (const s of [1, -1]) { const a = mir(P.sh, s).applyMatrix4(B[TORSO]), b = mir(P.grip, s).applyMatrix4(B[BAR]), pole = mir(P.elbow, s), j = joint(a, b, ...P.arm, pole); out.push([a, j, pole], [j, b, pole]); }
    if (P.bike) for (const s of [1, -1]) { const a = mir(P.leg, s).applyMatrix4(B[TORSO]), b = mir(P.foot, s).lerp(mir(DAB, s), clamp(-s * this.s.dab)), pole = mir(P.knee, s), j = joint(a, b, ...P.legs, pole); out.push([a, j, pole], [j, b, pole]); }
    return out;
  }
  // Traagheid: het lijf zwaait tegen de versnelling in en veert terug. Het hoofd kijkt de bocht in, of opzij naar wie ernaast rijdt.
  update(dt, c, cars, still, steer = c.steer) { // steer = stand van het stuur in beeld
    if (!(dt > 0)) return; const { s, P } = this, bike = P.bike; this.t += dt; const a = [0, 13.5, 0]; if (this.v) for (let i = 0; i < 3; i++) a[i] += clamp((c.v[i] - this.v[i]) / dt, -60, 60); this.v = [...c.v];
    const dot = (q) => a[0] * q[0] + a[1] * q[1] + a[2] * q[2], lim = (x, m) => clamp(x, -m, m), ax = lim(dot(c.x), 26), ay = lim(dot(c.u) - 13.5, 45), az = lim(dot(c.f), 26), v = Math.min(1, Math.abs(c.speed) / 30), idle = still ? 1 : 0;
    // Op een motor blijft de rijder rechter dan de motor zelf: hij duwt hem onder zich weg, zit op de buitenkant van het zadel en steekt zijn binnenste been uit
    const onBike = !!c.spec.bike; s.bank += ((onBike && !c.wrecked ? (c.ground ? c.bank : c.bank + clamp(Math.atan2(c.x[1], c.u[1]), -0.6, 0.6)) : 0) - s.bank) * (1 - Math.exp(-dt * 20)); // in de lucht gooit hij zijn lijf de andere kant op om de motor recht te trekken
    // Het been gaat pas uit als de motor flink hangt in een echt scherpe bocht, en dat even aanhoudt. De straal volgt uit de helling en de snelheid (zie Car.ride), dus dit werkt ook in de herhaling.
    const lean = Math.abs(c.bank), tight = onBike && c.ground && !c.wrecked && lean > 0.38 && (c.speed * c.speed) / (13.5 * Math.tan(2 * lean)) < 34; s.tight = tight ? s.tight + dt : 0;
    s.dab += ((s.tight > 0.15 ? Math.sign(c.bank) : 0) - s.dab) * (1 - Math.exp(-dt * 5.5));
    const tr = onBike ? -s.bank * 0.62 + lim(ax * 0.002, 0.06) : lim(ax * (bike ? 0.006 : 0.013) + c.steer * (bike ? 0.55 : 0.1), 0.34) + idle * 0.02 * Math.sin(this.t * 0.9), tp = lim(-az * (bike ? 0.010 : 0.011), 0.26) + (bike ? v * 0.10 + (c.boosting ? 0.16 : 0) : 0), n = Math.max(1, Math.ceil(dt * 90)), h = dt / n, k = c.wrecked ? 60 : 150, d = c.wrecked ? 6 : 15;
    for (let i = 0; i < n; i++) { s.vr += ((tr - s.roll) * k - s.vr * d) * h; s.roll += s.vr * h; s.vp += ((tp - s.pitch) * k - s.vp * d) * h; s.pitch += s.vp * h; s.vy += ((-ay * (bike ? 0.0036 : 0.0022) - s.y) * k * 1.6 - s.vy * d) * h; s.y += s.vy * h; } s.roll = lim(s.roll, 0.42); s.pitch = lim(s.pitch, 0.42); s.y = lim(s.y, 0.13);
    let yaw = -(c.spec.bike ? c.bank * 0.4 : c.steer * 1.5) + (still ? 0.5 * Math.sin(this.t * 0.55 + c.id * 2) * smooth(0.3, 0.8, Math.abs(Math.sin(this.t * 0.31 + c.id))) : 0), nod = idle * 0.05 * Math.sin(this.t * 1.3), best = 7;
    if (!still) for (const o of cars) if (o !== c && !o.wrecked) { const x = o.p[0] - c.p[0], z = o.p[2] - c.p[2], lx = x * c.x[0] + z * c.x[2], lz = x * c.f[0] + z * c.f[2], l = Math.hypot(lx, lz); if (l < best && Math.abs(lx) > 1.6 && lz > -2.5 && lz < 4 && Math.sin(this.t * 1.7) > -0.2) { best = l; yaw = clamp(Math.atan2(lx, lz), -1.0, 1.0); } }
    if (this.look) [yaw, nod] = this.look; const f = 1 - Math.exp(-dt * (this.look ? 5 : 7)); s.yaw += (yaw - s.yaw) * f; s.nod += (nod - s.nod) * f; s.rise += ((bike && !c.wrecked ? (c.air > 0.12 ? 1 : v * 0.35) : 0) - s.rise) * (1 - Math.exp(-dt * 8)); s.st = bike ? -steer * 1.15 : c.steer * 3.4;
    this.pose(1);
  }
}

// ---------- vorm ----------
const limb = (a, b, r0, r1, fine) => { const l = a.distanceTo(b), n = fine ? 9 : 5, q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()), g = [new THREE.CylinderGeometry(r1, r0, l, n, 1, true).applyQuaternion(q).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)]; for (const [p, r] of [[a, r0], [b, r1]]) if (fine) g.push(new THREE.SphereGeometry(r, n, 6).translate(p.x, p.y, p.z)); return mergeGeometries(g.map((x) => x.toNonIndexed())); };
const SUIT = [0.82, 0, 0, 0], SHELL = [0.22, 0, 0, 0], GLASS = [0.05, 0.2, 0, 0], RUB = [0.7, 0, 0, 0];
// Vorm langs een lijn van a naar b, opgebouwd uit afgeronde doorsneden [plek 0..1, halve breedte, halve diepte voor, halve diepte achter]. front = waar de voorkant heen wijst, e = hoe hoekig (2 = ovaal).
function loft(a, b, front, rings, n, e = 2) {
  const y = b.clone().sub(a), l = y.length(), P = [], I = []; y.divideScalar(l); const x = y.clone().cross(front).normalize(), z = x.clone().cross(y), f = (q) => Math.sign(q) * Math.abs(q) ** (2 / e), p = V(0, 0, 0);
  if (n < 8) { let q = -9; rings = rings.filter(([t], i) => i === rings.length - 1 || (t - q > 0.13 && ((q = t), true))); } // van veraf volstaat de helft van de doorsneden
  for (const [t, w, df = w, db = df] of rings) for (let i = 0; i < n; i++) { const h = (i / n) * Math.PI * 2, c = f(Math.cos(h)), d = f(Math.sin(h)); p.copy(a).addScaledVector(y, t * l).addScaledVector(x, c * w).addScaledVector(z, d * (d > 0 ? df : db)); P.push(p.x, p.y, p.z); }
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, A = r * n + i, B = r * n + j; I.push(A, A + n, B, B, A + n, B + n); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((P.length / 3) * 2), 2)); g.setIndex(I); g.computeVertexNormals(); return g;
}
// De rijder op de motor en de quad: crosskleding met een shirt, borstpantser, schouder- en kniestukken, laarzen en een crosshelm. Het hele lijf is te zien, dus het krijgt echte lichaamsvormen.
function riderParts(rig, { suit, accent, helmet, dark, pants = 0x2a2c31 }, fine, add) {
  const { P } = rig, L = rig.L0, H = P.head, n = fine ? 14 : 7, m = fine ? 11 : 4, X = V(1, 0, 0), A = P.hip, B = P.neck, fr = X.clone().cross(B.clone().sub(A)).normalize(), ball = (r, w = fine ? 12 : 6, h = fine ? 8 : 4) => new THREE.SphereGeometry(r, w, h);
  // bekken en billen, daarboven het shirt met taille, brede borst en monnikskapspieren
  add(loft(A, B, fr, [[-0.13, 0.02], [-0.11, 0.125, 0.08, 0.10], [-0.02, 0.178, 0.118, 0.148], [0.12, 0.182, 0.122, 0.142], [0.25, 0.168, 0.116, 0.118]], n, 2.3), pants, SUIT, TORSO);
  add(loft(A, B, fr, [[0.17, 0.176, 0.124, 0.130], [0.30, 0.172, 0.126, 0.118], [0.46, 0.186, 0.134, 0.122], [0.64, 0.208, 0.146, 0.134], [0.78, 0.216, 0.140, 0.140], [0.88, 0.200, 0.116, 0.130], [0.96, 0.135, 0.085, 0.105], [1.02, 0.078, 0.070, 0.075], [1.06, 0.02]], n, 2.4), suit, SUIT, TORSO);
  add(loft(A, B, fr, [[0.36, 0.150, 0.110, 0.10], [0.37, 0.194, 0.144, 0.134], [0.46, 0.202, 0.150, 0.138], [0.64, 0.224, 0.162, 0.150], [0.78, 0.230, 0.156, 0.156], [0.87, 0.206, 0.134, 0.147], [0.93, 0.178, 0.116, 0.136], [0.935, 0.12, 0.07, 0.09]], n, 2.4), dark, RUB, TORSO); // pantser
  if (fine) {
    // borst- en rugplaat in de tweede kleur, met losse plaatjes over de ruggengraat
    add(loft(A, B, fr, [[0.56, 0.05, 0.12, 0], [0.57, 0.085, 0.171, 0], [0.66, 0.135, 0.177, 0], [0.80, 0.142, 0.170, 0], [0.87, 0.115, 0.148, 0], [0.88, 0.08, 0.10, 0]], n, 3.2), accent, SHELL, TORSO);
    add(loft(A, B, fr, [[0.62, 0.05, 0, 0.12], [0.63, 0.090, 0, 0.162], [0.72, 0.140, 0, 0.169], [0.82, 0.145, 0, 0.167], [0.90, 0.100, 0, 0.152], [0.91, 0.07, 0, 0.10]], n, 3.2), accent, SHELL, TORSO);
    for (const y of [0.39, 0.465, 0.54]) add(loft(A, B, fr, [[y, 0.03, 0, 0.11], [y + 0.005, 0.058 + 0.05 * (y - 0.39), 0, 0.148 + 0.05 * (y - 0.39)], [y + 0.055, 0.064 + 0.05 * (y - 0.39), 0, 0.151 + 0.05 * (y - 0.39)], [y + 0.06, 0.03, 0, 0.11]], n, 3.2), accent, SHELL, TORSO);
    add(loft(A, B, fr, [[0.15, 0.160, 0.110, 0.12], [0.155, 0.187, 0.130, 0.143], [0.22, 0.183, 0.130, 0.136], [0.225, 0.160, 0.110, 0.11]], n, 2.3), dark, RUB, TORSO); // riem
  }
  add(limb(B.clone().lerp(A, 0.08), H, 0.066, 0.062, false), dark, RUB, HEAD);
  // crosshelm: schaal, vooruitstekende kinbeugel, bril met band en een gebogen klep
  add(new THREE.SphereGeometry(0.15, fine ? 18 : 8, fine ? 12 : 6).scale(0.93, 1.0, 1.12).translate(H.x, H.y, H.z), helmet, SHELL, HEAD);
  add(loft(V(H.x, H.y - 0.055, H.z - 0.06), V(H.x, H.y - 0.084, H.z + 0.172), V(0, 1, 0), [[0, 0.06, 0.03], [0.12, 0.122, 0.052, 0.062], [0.55, 0.120, 0.045, 0.060], [0.82, 0.106, 0.042, 0.058], [0.95, 0.088, 0.036, 0.052], [1, 0.062, 0.022, 0.036]], n, 2.5), helmet, SHELL, HEAD);
  if (fine) {
    add(new THREE.SphereGeometry(0.153, 18, 8, 0.52, Math.PI - 1.04, 1.16, 0.56).scale(0.95, 1.0, 1.15).translate(H.x, H.y, H.z + 0.004), 0x0a0c10, GLASS, HEAD); add(new THREE.SphereGeometry(0.1525, 20, 2, 0, Math.PI * 2, 1.33, 0.2).scale(0.935, 1.0, 1.125).translate(H.x, H.y, H.z), dark, RUB, HEAD);
  }
  const peak = new THREE.BoxGeometry(0.215, 0.012, 0.19, fine ? 6 : 2, 1, 2), pp = peak.attributes.position; for (let i = 0; i < pp.count; i++) { const t = pp.getZ(i) / 0.19 + 0.5, x = pp.getX(i) * (1 - 0.22 * t); pp.setXYZ(i, x, pp.getY(i) - 4.2 * x * x, pp.getZ(i)); } peak.computeVertexNormals(); add(peak.translate(0, 0, 0.085).rotateX(-0.16).translate(H.x, H.y + 0.118, H.z + 0.07), accent, SHELL, HEAD);
  // armen: schouder, bovenarm, onderarm die naar de pols toe smaller wordt, en een vuist om het stuur
  for (let i = 0; i < 4; i++) {
    const [a, b, pole] = L[i], up = !(i & 1);
    if (up) { add(loft(a, b, pole, [[-0.27, 0.02], [-0.22, 0.056], [-0.02, 0.083], [0.24, 0.079], [0.6, 0.068], [0.94, 0.060], [1.1, 0.044], [1.16, 0.01]], m), suit, SUIT, 3 + i); add(loft(a, b, pole, [[-0.31, 0.015], [-0.28, 0.050], [-0.18, 0.083], [-0.02, 0.099], [0.14, 0.100], [0.27, 0.093], [0.28, 0.070]], m), accent, SHELL, 3 + i); }
    else { add(loft(a, b, pole, [[-0.15, 0.01], [-0.1, 0.044], [0, 0.060], [0.26, 0.063], [0.6, 0.053], [0.84, 0.045], [0.9, 0.02]], m), suit, SUIT, 3 + i); add(loft(a, b, pole, [[0.74, 0.03], [0.75, 0.052], [0.88, 0.046], [1.02, 0.044], [1.1, 0.02]], m), dark, RUB, 3 + i); add(ball(0.054).scale(1.05, 0.82, 0.92).translate(b.x, b.y, b.z), dark, RUB, 3 + i); if (fine) { const j = pole.clone().normalize().multiplyScalar(0.036).add(a); add(ball(0.046).scale(1, 1.1, 1).translate(j.x, j.y, j.z), dark, RUB, 3 + i); } }
  }
  // benen: dij, kuit in een ruime broek, kniestuk en een hoge crosslaars
  for (let i = 4; i < 8; i++) {
    const [a, b, pole] = L[i], up = !(i & 1), k = 4 + i;
    if (up) add(loft(a, b, pole, [[-0.2, 0.02], [-0.14, 0.075], [0.02, 0.106], [0.3, 0.103], [0.65, 0.088], [0.94, 0.076], [1.08, 0.056], [1.14, 0.01]], m, 2.2), pants, SUIT, k);
    else {
      add(loft(a, b, pole, [[-0.14, 0.01], [-0.1, 0.05], [0, 0.074], [0.2, 0.076, 0.070, 0.082], [0.44, 0.076, 0.068, 0.082], [0.47, 0.04]], m, 2.2), pants, SUIT, k); add(loft(a, b, pole, [[0.36, 0.05], [0.365, 0.080, 0.076, 0.086], [0.6, 0.073, 0.066, 0.078], [0.85, 0.056, 0.056, 0.062], [1.02, 0.052, 0.052, 0.058], [1.1, 0.02]], m, 2.4), dark, RUB, k);
      add(loft(V(b.x, b.y - 0.012, b.z - 0.085), V(b.x, b.y - 0.022, b.z + 0.200), V(0, 1, 0), [[0, 0.015], [0.03, 0.040, 0.040, 0.034], [0.3, 0.049, 0.056, 0.036], [0.6, 0.053, 0.042, 0.034], [0.9, 0.044, 0.030, 0.028], [1, 0.015]], m, 2.8), dark, RUB, k);
      const j = pole.clone().normalize().multiplyScalar(0.030).add(a); add(ball(0.068).scale(0.95, 1.22, 0.92).translate(j.x, j.y, j.z), accent, SHELL, k);
      if (fine) { add(new THREE.BoxGeometry(0.104, 0.018, 0.285).translate(b.x, b.y - 0.058, b.z + 0.055), 0x0c0c0c, RUB, k); for (const t of [0.48, 0.64, 0.80]) { const w = 0.087 - 0.045 * (t - 0.4); add(loft(a, b, pole, [[t, w - 0.012], [t + 0.004, w, w - 0.006, w], [t + 0.045, w - 0.002, w - 0.008, w - 0.002], [t + 0.05, w - 0.014]], m, 2.4), accent, SHELL, k); } }
    }
  }
}
// Geeft [vorm, kleur, materiaal, bot] per onderdeel. c = kleur van het pak, a = accent, h = helm.
export function crewParts(rig, { suit, accent, helmet, dark = 0x171513 }, fine) {
  const { P } = rig, k = P.k, out = [], add = (g, col, mat, bone) => out.push([g, col, mat, bone]), sph = (r, w = fine ? 16 : 7, h = fine ? 11 : 5, ...x) => new THREE.SphereGeometry(r * k, w, h, ...x), at = (g, x, y, z, rx = 0) => g.rotateX(rx).translate(x, y, z), bx = (w, h, l) => new THREE.BoxGeometry(w * k, h * k, l * k);
  const L = rig.L0, H = P.head, T = P.hip.clone().lerp(P.neck, 0.5), tilt = Math.atan2(P.neck.z - P.hip.z, P.neck.y - P.hip.y), len = P.hip.distanceTo(P.neck) / k;
  if (P.bike) { riderParts(rig, { suit, accent, helmet, dark }, fine, add); return out; }
  // romp: heup, borst en schouders, met gordels
  const prof = [[0, -0.5], [0.125, -0.5], [0.135, -0.34], [0.13, -0.12], [0.155, 0.14], [0.165, 0.30], [0.125, 0.43], [0.06, 0.50], [0, 0.52]].map(([r, y]) => new THREE.Vector2(r * k, y * len * k)); add(at(new THREE.LatheGeometry(prof, fine ? 16 : 7).scale(1.28, 1, 0.86), T.x, T.y, T.z, tilt), suit, SUIT, TORSO);
  if (fine) {
    for (const s of [-1, 1]) add(at(bx(0.045, 0.40, 0.02).translate(s * 0.085 * k, 0.03 * k, 0.137 * k), T.x, T.y, T.z, tilt), accent, SUIT, TORSO); add(at(bx(0.32, 0.045, 0.27).translate(0, -0.20 * k, 0), T.x, T.y, T.z, tilt), accent, SUIT, TORSO); add(at(new THREE.TorusGeometry(0.105 * k, 0.035 * k, 7, 14).rotateX(Math.PI / 2), P.neck.x, P.neck.y - 0.005, P.neck.z), dark, RUB, TORSO); // HANS-kraag
  }
  add(limb(P.neck.clone().lerp(P.hip, 0.06), H, 0.06 * k, 0.06 * k, false), dark, RUB, HEAD);
  // helm met vizier en klep
  add(sph(0.158).scale(0.95, 1.04, 1.12).translate(H.x, H.y, H.z), helmet, SHELL, HEAD); add(at(sph(0.135).scale(0.98, 0.72, 1), H.x, H.y - 0.085 * k, H.z + 0.045 * k), helmet, SHELL, HEAD);
  if (fine) {
    add(new THREE.SphereGeometry(0.162 * k, 18, 8, 0.42, Math.PI - 0.84, 1.18, 0.62).scale(0.97, 1.04, 1.13).translate(H.x, H.y, H.z + 0.004), 0x0a0c10, GLASS, HEAD); add(bx(0.055, 0.012, 0.30).translate(H.x, H.y + 0.162 * k, H.z - 0.01), accent, SHELL, HEAD);
    add(at(bx(0.20, 0.014, 0.09).translate(0, 0, 0.04 * k), H.x, H.y + 0.095 * k, H.z + 0.125 * k, -0.1), dark, SHELL, HEAD); for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.03 * k, 0.03 * k, 0.02 * k, 10).rotateZ(Math.PI / 2).translate(H.x + s * 0.152 * k, H.y - 0.01, H.z), dark, RUB, HEAD);
  }
  // armen en handschoenen
  for (let i = 0; i < 4; i++) { const up = !(i & 1); add(limb(L[i][0], L[i][1], (up ? 0.064 : 0.052) * k, (up ? 0.052 : 0.040) * k, fine), suit, SUIT, 3 + i); if (!up) { const p = L[i][1], f = p.clone().sub(L[i][0]).normalize(), g = p.clone().addScaledVector(f, -0.035 * k); add(limb(g.clone().addScaledVector(f, -0.05 * k), p.clone().addScaledVector(f, 0.02 * k), 0.05 * k, 0.046 * k, fine), dark, RUB, 3 + i); } }
  // stuurwiel
  { const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), P.axis.clone().normalize()), put = (g) => g.applyQuaternion(q).translate(P.bar.x, P.bar.y, P.bar.z); add(put(new THREE.TorusGeometry(0.16 * k, 0.017 * k, fine ? 7 : 3, fine ? 22 : 8)), 0x0c0c0c, RUB, BAR); if (fine) { add(put(bx(0.30, 0.035, 0.012)), 0x55504a, [0.4, 0.8, 0, 0], BAR); add(put(bx(0.035, 0.15, 0.012).translate(0, -0.07 * k, 0)), 0x55504a, [0.4, 0.8, 0, 0], BAR); add(put(bx(0.026, 0.05, 0.036).translate(0, 0.16 * k, 0)), accent, RUB, BAR); add(put(new THREE.CylinderGeometry(0.022 * k, 0.022 * k, 0.22 * k, 7).rotateX(Math.PI / 2).translate(0, 0, 0.11 * k)), 0x2a2724, RUB, 0); } }
  if (P.base) for (const [g] of out) g.translate(P.base.x, P.base.y, P.base.z); return out;
}
