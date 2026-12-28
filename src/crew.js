// De mensen in en op de voertuigen: een pop van losse ledematen (botten) die meebeweegt met sturen, klappen en sprongen.
// Alle botten zitten in de vorm van de auto zelf, dus een bestuurder kost geen extra tekenopdracht.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { clamp, smooth } from './noise.js';

export const BONES = 12, TORSO = 1, HEAD = 2, BAR = 7; // 0 = vast aan de auto, 3/4 = linkerarm, 5/6 = rechterarm, 7 = stuur, 8 t/m 11 = benen
const V = (x, y, z) => new THREE.Vector3(x, y, z), M = () => new THREE.Matrix4(), ONE = V(1, 1, 1);
// Maten in autocoördinaten. at = borst, k = schaal, bar = midden en as van het stuur, grip = hand op het stuur (links, rechts gespiegeld).
function plan(o) {
  if (o.quad) return { bike: true, k: 1, hip: V(0, 0.47, -0.30), sh: V(0.205, 0.90, -0.08), neck: V(0, 0.96, -0.03), head: V(0, 1.12, 0.03), bar: V(0, 0.52, 0.42), axis: V(0, 0.93, -0.37).normalize(), grip: V(0.35, 0.625, 0.30), arm: [0.29, 0.29], elbow: V(1, 0.25, -0.5), leg: V(0.13, 0.45, -0.27), foot: V(0.36, -0.13, 0.02), legs: [0.42, 0.42], knee: V(0.75, 0.45, 1) };
  if (o.bike) return { bike: true, k: 1, hip: V(0, 0.58, -0.24), sh: V(0.205, 1.0, 0.0), neck: V(0, 1.06, 0.05), head: V(0, 1.22, 0.11), bar: V(0, 0.62, 0.48), axis: V(0, 0.93, -0.37).normalize(), grip: V(0.36, 0.715, 0.355), arm: [0.29, 0.29], elbow: V(1, 0.25, -0.5), leg: V(0.11, 0.56, -0.22), foot: V(0.215, -0.09, -0.07), legs: [0.42, 0.42], knee: V(0.35, 0.3, 1) };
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
    const P = (this.P = plan(o)); this.o = o; this.bones = Array.from({ length: BONES }, M); this.s = { roll: 0, pitch: 0, y: 0, vr: 0, vp: 0, vy: 0, yaw: 0, nod: 0, rise: 0, st: 0, bank: 0, dab: 0 }; this.v = null; this.t = Math.random() * 9; this.T1 = M(); this.T2 = M(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler();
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
    s.dab += ((onBike && c.ground && !c.wrecked ? Math.sign(c.bank) * smooth(0.26, 0.46, Math.abs(c.bank)) : 0) - s.dab) * (1 - Math.exp(-dt * 9));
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
// Geeft [vorm, kleur, materiaal, bot] per onderdeel. c = kleur van het pak, a = accent, h = helm.
export function crewParts(rig, { suit, accent, helmet, dark = 0x171513 }, fine) {
  const { P } = rig, k = P.k, out = [], add = (g, col, mat, bone) => out.push([g, col, mat, bone]), sph = (r, w = fine ? 16 : 7, h = fine ? 11 : 5, ...x) => new THREE.SphereGeometry(r * k, w, h, ...x), at = (g, x, y, z, rx = 0) => g.rotateX(rx).translate(x, y, z), bx = (w, h, l) => new THREE.BoxGeometry(w * k, h * k, l * k);
  const L = rig.L0, H = P.head, T = P.hip.clone().lerp(P.neck, 0.5), tilt = Math.atan2(P.neck.z - P.hip.z, P.neck.y - P.hip.y), len = P.hip.distanceTo(P.neck) / k;
  // romp: heup, borst en schouders, met gordels of een borstplaat
  const prof = [[0, -0.5], [0.125, -0.5], [0.135, -0.34], [0.13, -0.12], [0.155, 0.14], [0.165, 0.30], [0.125, 0.43], [0.06, 0.50], [0, 0.52]].map(([r, y]) => new THREE.Vector2(r * k, y * len * k)); add(at(new THREE.LatheGeometry(prof, fine ? 16 : 7).scale(1.28, 1, 0.86), T.x, T.y, T.z, tilt), suit, SUIT, TORSO);
  if (fine) {
    if (P.bike) { add(at(bx(0.30, 0.24, 0.29).translate(0, 0.08 * k, 0.005), T.x, T.y, T.z, tilt), dark, RUB, TORSO); add(at(bx(0.17, 0.10, 0.31).translate(0, 0.10 * k, 0.005), T.x, T.y, T.z, tilt), accent, SHELL, TORSO); add(at(bx(0.33, 0.06, 0.25).translate(0, -0.42 * len * k, 0), T.x, T.y, T.z, tilt), dark, RUB, TORSO); }
    else { for (const s of [-1, 1]) add(at(bx(0.045, 0.40, 0.02).translate(s * 0.085 * k, 0.03 * k, 0.137 * k), T.x, T.y, T.z, tilt), accent, SUIT, TORSO); add(at(bx(0.32, 0.045, 0.27).translate(0, -0.20 * k, 0), T.x, T.y, T.z, tilt), accent, SUIT, TORSO); add(at(new THREE.TorusGeometry(0.105 * k, 0.035 * k, 7, 14).rotateX(Math.PI / 2), P.neck.x, P.neck.y - 0.005, P.neck.z), dark, RUB, TORSO); } // HANS-kraag
  }
  add(limb(P.neck.clone().lerp(P.hip, 0.06), H, 0.06 * k, 0.06 * k, false), dark, RUB, HEAD);
  // helm met vizier en klep
  add(sph(0.158).scale(0.95, 1.04, 1.12).translate(H.x, H.y, H.z), helmet, SHELL, HEAD); add(at(sph(0.135).scale(0.98, 0.72, 1), H.x, H.y - 0.085 * k, H.z + 0.045 * k), helmet, SHELL, HEAD);
  if (fine) {
    add(new THREE.SphereGeometry(0.162 * k, 18, 8, 0.42, Math.PI - 0.84, 1.18, 0.62).scale(0.97, 1.04, 1.13).translate(H.x, H.y, H.z + 0.004), 0x0a0c10, GLASS, HEAD); add(bx(0.055, 0.012, 0.30).translate(H.x, H.y + 0.162 * k, H.z - 0.01), accent, SHELL, HEAD);
    add(at(bx(P.bike ? 0.22 : 0.20, 0.014, P.bike ? 0.17 : 0.09).translate(0, 0, (P.bike ? 0.08 : 0.04) * k), H.x, H.y + 0.095 * k, H.z + 0.125 * k, P.bike ? -0.32 : -0.1), P.bike ? accent : dark, SHELL, HEAD); if (P.bike) add(bx(0.11, 0.055, 0.06).translate(H.x, H.y - 0.09 * k, H.z + 0.175 * k), accent, SHELL, HEAD); else for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.03 * k, 0.03 * k, 0.02 * k, 10).rotateZ(Math.PI / 2).translate(H.x + s * 0.152 * k, H.y - 0.01, H.z), dark, RUB, HEAD);
  }
  // armen, handschoenen en benen
  for (let i = 0; i < 4; i++) { const up = !(i & 1); add(limb(L[i][0], L[i][1], (up ? 0.064 : 0.052) * k, (up ? 0.052 : 0.040) * k, fine), suit, SUIT, 3 + i); if (!up) { const p = L[i][1], f = p.clone().sub(L[i][0]).normalize(), g = p.clone().addScaledVector(f, -0.035 * k); add(limb(g.clone().addScaledVector(f, -0.05 * k), p.clone().addScaledVector(f, 0.02 * k), 0.05 * k, 0.046 * k, fine), dark, RUB, 3 + i); } }
  if (P.bike) for (let i = 4; i < 8; i++) { const up = !(i & 1), [a, b] = L[i]; add(limb(a, b, up ? 0.088 : 0.066, up ? 0.068 : 0.052, fine), suit, SUIT, 4 + i); if (!up) { add(limb(a.clone().lerp(b, 0.42), b, 0.068, 0.062, false), dark, RUB, 4 + i); add(new THREE.BoxGeometry(0.095, 0.075, 0.27).translate(b.x, b.y - 0.02, b.z + 0.055), dark, RUB, 4 + i); if (fine) add(new THREE.SphereGeometry(0.064, 9, 7).scale(0.95, 1.2, 0.9).translate(a.x, a.y, a.z + 0.024), accent, SHELL, 4 + i); } }
  // stuurwiel
  if (!P.bike) { const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), P.axis.clone().normalize()), put = (g) => g.applyQuaternion(q).translate(P.bar.x, P.bar.y, P.bar.z); add(put(new THREE.TorusGeometry(0.16 * k, 0.017 * k, fine ? 7 : 3, fine ? 22 : 8)), 0x0c0c0c, RUB, BAR); if (fine) { add(put(bx(0.30, 0.035, 0.012)), 0x55504a, [0.4, 0.8, 0, 0], BAR); add(put(bx(0.035, 0.15, 0.012).translate(0, -0.07 * k, 0)), 0x55504a, [0.4, 0.8, 0, 0], BAR); add(put(bx(0.026, 0.05, 0.036).translate(0, 0.16 * k, 0)), accent, RUB, BAR); add(put(new THREE.CylinderGeometry(0.022 * k, 0.022 * k, 0.22 * k, 7).rotateX(Math.PI / 2).translate(0, 0, 0.11 * k)), 0x2a2724, RUB, 0); } }
  if (P.base) for (const [g] of out) g.translate(P.base.x, P.base.y, P.base.z); return out;
}
