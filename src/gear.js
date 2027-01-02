// Lijf en kleding van de bestuurders: een donker crosspak met gekleurde banen, plooien bij de gewrichten, harde beschermers, handschoenen met vingers, hoge laarzen en een crosshelm met een bril.
// Alles is vorm en hoekpuntkleur, zonder plaatjes. De stof, krassen en het vuil komen uit carMaterial in shading.js: het derde getal van een materiaal kiest daar het soort (zie CLOTH, HARD en LEATHER).
import * as THREE from 'three';
import { lerp, smooth } from './noise.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), PI = Math.PI, X = V(1, 0, 0), UP = V(0, 1, 0);
export const CLOTH = [0.88, 0, -1, 0], HARD = [0.33, 0, -2, 0], LEATHER = [0.62, 0, -3, 0], STEEL = [0.34, 0.85, -2, 0], GLASS = [0.07, 0.35, 0, 0];
const near = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))), FRONT = PI / 2, BACK = -PI / 2; // hoeken rond een lijf: 0 = opzij, FRONT = voorkant
const span = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

// ---------- bouwstenen ----------
// Een vlak als functie (t, h, uit) => punt: t loopt van a naar b, h is de hoek eromheen, uit = hoe ver erbuiten.
// rings = [t, halve breedte, halve diepte voor, halve diepte achter], vloeiend verbonden. e = hoe hoekig (2 = ovaal), fold(t, h) = plooien.
function surf(a, b, front, rings, k = 1, e = 2, fold = null) {
  const y = b.clone().sub(a), l = y.length(); y.divideScalar(l); const x = y.clone().cross(front).normalize(), z = x.clone().cross(y), R = rings.map(([t, w, f = w, r = f]) => [t, w, f, r]), q = [0, 0, 0];
  const pow = (v) => Math.sign(v) * Math.abs(v) ** (2 / e);
  const S = (t, h, off = 0) => {
    let i = 0; while (i < R.length - 2 && t > R[i + 1][0]) i++; const A = R[Math.max(0, i - 1)], B = R[i], C = R[i + 1], D = R[Math.min(R.length - 1, i + 2)], d = C[0] - B[0], u = Math.min(1, Math.max(0, (t - B[0]) / d)), u2 = u * u, u3 = u2 * u;
    for (let j = 1; j < 4; j++) { const s = (C[j] - B[j]) / d, m = (P, Q, N) => { const p = (Q[j] - P[j]) / (Q[0] - P[0] || 1), n = (N[j] - Q[j]) / (N[0] - Q[0] || 1); return p * n <= 0 ? 0 : (2 * p * n) / (p + n); }, m0 = A === B ? s : m(A, B, C), m1 = C === D ? s : m(B, C, D); q[j - 1] = B[j] * (2 * u3 - 3 * u2 + 1) + C[j] * (3 * u2 - 2 * u3) + d * (m0 * (u3 - 2 * u2 + u) + m1 * (u3 - u2)); } // vloeiend, zonder uitschieters
    const o = off + (fold ? fold(t, h) : 0), c = Math.cos(h), s = Math.sin(h); return a.clone().addScaledVector(y, t * l).addScaledVector(x, pow(c) * (q[0] + o) * k).addScaledVector(z, pow(s) * ((s > 0 ? q[1] : q[2]) + o) * k);
  };
  S.x = x; S.y = y; S.z = z; return S;
}
// Plooien: scherpe ruggen die schuin om een ledemaat lopen. where(t) = hoe sterk ze daar zijn.
const folds = (amp, count, seed, where) => (t, h) => { const w = where(t); if (w <= 0) return 0; const a = Math.sin(t * count * 6.28 + 1.5 * Math.sin(h + seed) + seed * 2.1), b = Math.sin(t * count * 10.1 - 1.9 * Math.sin(h * 2 + seed * 1.7) + seed); return amp * w * (0.95 - 1.5 * Math.abs(a) ** 0.8 + 0.5 * b); };
// Kleur per vakje, zodat de randen van een baan scherp blijven
function painted(P, quads) { // quads = [hoekpunten, kleur]
  const g = new THREE.BufferGeometry(), I = quads.flatMap(([q]) => q), c = new THREE.Color(), C = new Float32Array(I.length * 3); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); let o = 0;
  for (const [q, col] of quads) { c.set(col); for (let i = 0; i < q.length; i++) { C[o++] = c.r; C[o++] = c.g; C[o++] = c.b; } } const n = g.toNonIndexed(); n.setAttribute('color', new THREE.BufferAttribute(C, 3)); return n;
}
// Het hele vlak rondom, of alleen tussen twee hoeken (open). turn(t, h) laat de naden schuin lopen, paint(t, h) geeft de kleur of null voor een gat.
function wrap(S, ts, n, paint, { h0 = 0, h1 = PI * 2, open = false, turn = null, off = 0 } = {}) {
  const P = [], Q = [], m = open ? n + 1 : n, at = (i) => h0 + ((h1 - h0) * i) / n, col = typeof paint === 'function' ? paint : () => paint;
  for (const t of ts) for (let i = 0; i < m; i++) { const h = at(i), p = S(t, h + (turn ? turn(t, h) : 0), off); P.push(p.x, p.y, p.z); }
  for (let r = 0; r < ts.length - 1; r++) for (let i = 0; i < n; i++) { const c = col((ts[r] + ts[r + 1]) / 2, at(i + 0.5)); if (c === null) continue; const j = (i + 1) % m, A = r * m + i, B = r * m + j; Q.push([[A, A + m, B, B, A + m, B + m], c]); }
  return painted(P, Q);
}
// Harde beschermer die op een vlak ligt: midden (t, h), halve maat (dt, dh), met een afgeronde rand. p = hoe hoekig, taper = smaller naar het eind.
function plate(S, t, h, dt, dh, thick, col, { p = 3, n = 14, taper = 0, rim = null, ridge = 0 } = {}) {
  const P = [], Q = [], f = (v) => Math.sign(v) * Math.abs(v) ** (2 / p), L = [[0, 1.12], [0.60, 1.07], [0.82, 1], [0.88, 0.66], [1, -0.4]], put = (v) => P.push(v.x, v.y, v.z); put(S(t, h, thick * (1.12 + ridge)));
  for (const [r, o] of L.slice(1)) for (let i = 0; i < n; i++) { const a = (i / n) * PI * 2, v = f(Math.sin(a)) * r, u = f(Math.cos(a)) * r * (1 - taper * v); put(S(t + dt * v, h + dh * u, thick * (o + ridge * Math.max(0, 1 - Math.abs(u) * 3) * Math.min(1, o)))); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; Q.push([[0, 1 + j, 1 + i], col]); for (let r = 0; r < L.length - 2; r++) { const A = 1 + r * n + i, B = 1 + r * n + j; Q.push([[A, B, A + n, B, B + n, A + n], r > 1 && rim !== null ? rim : col]); } } return painted(P, Q);
}
// Band over een vlak langs punten [t, h], w = halve breedte, d = dikte
function strap(S, pts, w, d, col, steps = 3) {
  const c = new THREE.CatmullRomCurve3(pts.map(([t, h, o = 0]) => S(t, h, o))), o = new THREE.CatmullRomCurve3(pts.map(([t, h, q = 0]) => S(t, h, q + 0.05))), n = (pts.length - 1) * steps, P = [], Q = [];
  for (let i = 0; i <= n; i++) { const a = c.getPoint(i / n), u = o.getPoint(i / n).sub(a).normalize(), v = c.getTangent(i / n).cross(u).normalize(); for (const [x, y] of [[-1, -0.5], [-0.9, 1], [0.9, 1], [1, -0.5]]) { const p = a.clone().addScaledVector(v, x * w).addScaledVector(u, y * d); P.push(p.x, p.y, p.z); } }
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const A = i * 4 + j; Q.push([[A, A + 1, A + 4, A + 1, A + 5, A + 4], col]); } return painted(P, Q);
}
const tubeOf = (pts, r, seg, rad, closed = false) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), seg, r, rad, closed);

// ---------- helm ----------
// Crosshelm in eigen maten (midden van het hoofd = 0): schaal met een open oogvak, puntige kinbeugel met roosters, bril met elastiek en een lange klep.
const SHELL = [[-0.150, 0.082, 0.098, 0.060, 1.15], [-0.138, 0.100, 0.150, 0.088, 1.25], [-0.112, 0.113, 0.184, 0.110, 1.32], [-0.085, 0.120, 0.190, 0.126, 1.34], [-0.050, 0.126, 0.172, 0.140, 1.25], [-0.010, 0.130, 0.158, 0.151, 1.08], [0.035, 0.131, 0.153, 0.157, 1], [0.072, 0.127, 0.146, 0.154, 1], [0.105, 0.112, 0.126, 0.138, 1], [0.132, 0.086, 0.094, 0.108, 1], [0.150, 0.052, 0.054, 0.066, 1], [0.157, 0.002, 0.002, 0.002, 1]];
function shell(y, h, off = 0) { // y = hoogte
  let i = 0; while (i < SHELL.length - 2 && y > SHELL[i + 1][0]) i++; const A = SHELL[i], B = SHELL[i + 1], u = Math.min(1, Math.max(0, (y - A[0]) / (B[0] - A[0]))), m = (j) => lerp(A[j], B[j], u), c = Math.cos(h), s = Math.sin(h), up = smooth(0.06, 0.15, y);
  return V(c * (m(1) + off * (1 - up * 0.5)), y + off * up, s > 0 ? s ** m(4) * (m(2) + off) : s * (m(3) + off));
}
const PORT = [-0.050, 0.062, 1.08]; // oogvak: onderkant, bovenkant, halve hoek
function helmet({ shellC, accent, dark }, fine, add) {
  const inPort = (y, h) => y > PORT[0] && y < PORT[1] && near(h, FRONT) < PORT[2], n = fine ? 34 : 12, step = (PI * 2) / n;
  const ys = fine ? [-0.150, -0.144, -0.128, -0.110, -0.103, -0.076, -0.069, -0.050, -0.020, 0.020, 0.062, 0.070, 0.085, 0.102, 0.118, 0.132, 0.143, 0.151, 0.157] : [-0.150, -0.112, -0.050, 0.062, 0.118, 0.157];
  const edge = (y, h) => { const f = near(h, FRONT), nose = Math.exp(-((f / 0.28) ** 2)); return y + (Math.abs(y - PORT[0]) < 0.012 ? -0.020 * nose * (y > -0.055 ? 1 : 0.7) + 0.012 * smooth(0.5, 1.1, f) * (f < 1.3 ? 1 : 0) : 0); }; // onder de neus loopt het vak dieper door
  const form = (y, h, off = 0) => { // naden, een rug over de kruin en verzonken roosters
    const f = near(h, FRONT), r = near(h, BACK); let o = off; if (fine) { if (y > 0.066) o += 0.005 * smooth(0.62, 0.50, f) + 0.004 * smooth(0.55, 0.42, r); if (y < -0.055 && y > -0.13) o += 0.006 * smooth(1.25, 1.10, f) * smooth(0.18, 0.30, f); if (vent(y, h)) o -= 0.011; } return shell(edge(y, h), h, o);
  };
  const vent = (y, h) => { const f = near(h, FRONT), r = near(h, BACK); return (y > -0.106 && y < -0.072 && (f < 0.24 || (f > 0.62 && f < 1.02))) || (y > -0.062 && y < -0.02 && r > 0.30 && r < 0.62); };
  const paint = (y, h) => { const f = near(h, FRONT), r = near(h, BACK); if (inPort(y, h)) return null; if (fine && vent(y, h)) return 0x060606; if (y < -0.140) return dark; if (y > 0.064 && f > 0.62 && f < 0.95) return accent; if (y < -0.055 && y > -0.118 && f > 1.02 && f < 1.35) return accent; if (y > 0.066 && r < 0.17) return dark; return shellC; };
  add(wrap(form, ys, n, paint, { h0: step * 0.5 + FRONT - PI, h1: step * 0.5 + FRONT + PI }), HARD);
  if (!fine) { add(new THREE.SphereGeometry(0.118, 8, 5).scale(1, 0.8, 1.08).translate(0, 0.006, 0.016), 0x0b0c0e, GLASS); }
  else {
    // voering achter het oogvak, met een dikke rand eromheen
    add(new THREE.SphereGeometry(0.120, 12, 4, PI, PI, 0.9, 1.5).rotateY(PI), 0x0a0909, CLOTH);
    { const P = [0, -0.076, -0.02], Q = []; for (const f of span(-1.35, 1.35, 9)) { const p = shell(-0.078, FRONT + f, -0.003); P.push(p.x, p.y, p.z); } for (let i = 1; i < 10; i++) Q.push([[0, i, i + 1], 0x0a0909]); add(painted(P, Q), CLOTH); } // bodem van de kinbeugel, anders kijk je erdoorheen
    add(new THREE.SphereGeometry(0.1, 10, 6).scale(1.06, 0.5, 1).translate(0, -0.056, 0.042), 0x0c0b0b, CLOTH); // mondstuk onder de bril
    const rim = []; for (const f of span(-1, 1, 12)) rim.push(form(PORT[1], FRONT + f * 1.08, -0.002)); for (const f of span(1, -1, 12)) rim.push(form(PORT[0], FRONT + f * 1.08, -0.002)); add(tubeOf(rim, 0.0055, 30, 4, true), dark, LEATHER);
    // bril: dik montuur, getint glas, en een elastiek om de schaal
    const gog = (u, v, out) => { const a = u * 1.02, nose = Math.exp(-((u / 0.20) ** 2)); return V(Math.sin(a) * (0.112 + out), 0.008 + v * 0.041 * (1 - 0.18 * u * u) + (v < 0 ? 0.016 * nose * -v : 0), 0.026 + Math.cos(a) * (0.114 + out)); }, out = [], m = 30;
    for (let i = 0; i < m; i++) { const a = (i / m) * PI * 2, c = Math.cos(a), s = Math.sin(a); out.push([Math.sign(c) * Math.abs(c) ** 0.55, Math.sign(s) * Math.abs(s) ** 0.62]); }
    add(tubeOf(out.map(([u, v]) => gog(u, v, 0)), 0.0095, 40, 5, true), 0x141414, LEATHER); add(tubeOf(out.map(([u, v]) => gog(u * 0.93, v * 0.84, 0.007)), 0.0032, 36, 3, true), 0x3a3b3d, HARD);
    const P = [], Q = [], put = (p) => P.push(p.x, p.y, p.z); put(gog(0, 0, 0.012)); for (const r of [0.35, 0.7, 0.96]) for (const [u, v] of out) put(gog(u * r, v * r * 0.95, 0.012 - 0.008 * r ** 3)); for (let i = 0; i < m; i++) { const j = (i + 1) % m; Q.push([[0, 1 + i, 1 + j], 0x1c1510]); for (let r = 0; r < 2; r++) { const A = 1 + r * m + i, B = 1 + r * m + j; Q.push([[A, A + m, B, B, A + m, B + m], r ? 0x120e0c : 0x1c1510]); } } add(painted(P, Q), 0, GLASS);
    add(wrap(shell, [-0.014, -0.0135, 0.0265, 0.027].map((y) => y + 0.002), 30, dark, { h0: FRONT + 1.02, h1: FRONT + PI * 2 - 1.02, open: true, off: 0.0045 }), LEATHER); for (const q of [1.22, 1.9]) for (const s of [1, -1]) add(wrap(shell, [-0.018, -0.0175, 0.0335, 0.034], 2, 0x101010, { h0: FRONT + s * q - 0.035, h1: FRONT + s * q + 0.035, open: true, off: 0.008 }), HARD);
    for (const s of [1, -1]) { add(new THREE.CylinderGeometry(0.014, 0.016, 0.012, 10).rotateZ(PI / 2).translate(s * 0.130, 0.056, 0.030), dark, HARD); add(new THREE.CylinderGeometry(0.006, 0.006, 0.014, 6).rotateZ(PI / 2).translate(s * 0.131, 0.056, 0.030), 0x8d8a84, STEEL); }
  }
  // klep: in het midden hoger, vooraan een punt, opzij loopt hij naar de schroeven bij de slapen
  const us = fine ? [-1, -0.94, -0.72, -0.46, -0.38, -0.14, 0, 0.14, 0.38, 0.46, 0.72, 0.94, 1] : [-1, 0, 1], vs = fine ? [0, 0.12, 0.26, 0.42, 0.58, 0.72, 0.86, 0.96, 1] : [0, 0.5, 1], P = [], Q = [], U = us.length;
  const peak = (u, v, d) => { const w = lerp(0.124, 0.080, v ** 0.8), a = Math.abs(u), c = a * a; return V(u * w, 0.112 + 0.060 * v - 0.040 * v * v - c * lerp(0.056, 0.020, v) + (a < 0.42 ? 0.007 * smooth(0, 0.15, v) : 0) - d * (a > 0.97 || v > 0.99 ? 0.3 : 1), 0.040 + 0.088 * smooth(0, 0.3, v) + 0.135 * v - c * 0.030 * v - (a < 0.1 ? 0.010 * v : 0) - (1 - v) * c * 0.014); };
  for (const d of [0, 0.007]) for (const v of vs) for (const u of us) { const p = peak(u, v, d); P.push(p.x, p.y, p.z); } const M = vs.length * U;
  for (let r = 0; r < vs.length - 1; r++) for (let i = 0; i < U - 1; i++) { const A = r * U + i, B = A + 1, um = Math.abs((us[i] + us[i + 1]) / 2), vm = (vs[r] + vs[r + 1]) / 2, slot = fine && um > 0.5 && um < 0.9 && vm > 0.3 && vm < 0.6; Q.push([[A, A + U, B, B, A + U, B + U], slot ? 0x0b0b0b : um < 0.40 ? shellC : um < 0.47 ? dark : accent]); Q.push([[A + M, B + M, A + U + M, B + M, B + U + M, A + U + M], dark]); }
  const E = (A, B) => Q.push([[A, B, A + M, B, B + M, A + M], dark]); for (let i = 0; i < U - 1; i++) E(M - U + i + 1, M - U + i); for (let r = 0; r < vs.length - 1; r++) { E(r * U, (r + 1) * U); E((r + 1) * U + U - 1, r * U + U - 1); } for (const q of Q.slice(-(U - 1 + 2 * (vs.length - 1)))) q[0].reverse(); add(painted(P, Q), 0, HARD);
}

// ---------- hand ----------
// Handschoen om een stang: p = midden van de greep, f = richting van de onderarm, g = richting van de stang naar de duim toe, out = kant van de handrug
function glove(p, f, g, out, k, { dark, accent }, fine, add) {
  f = f.clone().addScaledVector(g, -f.dot(g)).normalize(); const u = f.clone().cross(g).normalize(); if (u.dot(out) < 0) u.negate(); const at = (a, b, c) => p.clone().addScaledVector(g, a * k).addScaledVector(f, b * k).addScaledVector(u, c * k);
  const S = surf(at(0, -0.075, 0.006), at(0, 0.030, 0.020), u, [[0, 0.029, 0.022, 0.020], [0.3, 0.036, 0.020, 0.018], [0.7, 0.043, 0.018, 0.016], [0.95, 0.042, 0.015, 0.015], [1.08, 0.030, 0.006, 0.006]], k, 2.6); add(wrap(S, span(0, 1.08, fine ? 4 : 2), fine ? 10 : 5, dark), LEATHER);
  if (!fine) return add(surfBox(at, k), dark, LEATHER);
  for (let i = 0; i < 4; i++) { const a = (i - 1.5) * 0.0205, r = (i === 0 || i === 3 ? 0.0100 : 0.0112) * k; add(tubeOf([at(a, 0.014, 0.022), at(a, 0.036, 0.018), at(a, 0.046, -0.002), at(a, 0.036, -0.021), at(a, 0.014, -0.024)], r, 5, 5), i % 2 ? dark : 0x1a1a1b, LEATHER); }
  add(tubeOf([at(0.034, -0.040, 0.004), at(0.046, -0.012, -0.006), at(0.036, 0.010, -0.022), at(0.018, 0.022, -0.028)], 0.0125 * k, 4, 5), dark, LEATHER);
  add(plate(S, 0.80, FRONT, 0.24, 0.95, 0.006, accent, { n: 12, rim: dark }), HARD); add(plate(S, 0.36, FRONT, 0.16, 0.7, 0.004, 0x222223, { n: 10 }), HARD);
}
const surfBox = (at, k) => { const g = new THREE.SphereGeometry(0.034 * k, 5, 3), c = at(0, 0.026, 0); return g.translate(c.x, c.y, c.z); };

// ---------- het hele lijf ----------
// rig = zie crew.js. bike = benen, laarzen en een rugzak; anders een gordel en een nekkraag.
export function personParts(rig, look, fine, put) {
  const { P, L0: L } = rig, k = P.k, bike = P.bike, { cloth, cloth2, accent, dark, hard } = look, A = P.hip, B = P.neck, fr = X.clone().cross(B.clone().sub(A)).normalize();
  const on = (bone) => (g, a, b) => put(g, Array.isArray(a) ? 0 : a, Array.isArray(a) ? a : b, bone), T = on(1), N = fine ? (bike ? 28 : 24) : 10;
  // broek: heupen en billen
  const hips = surf(A, B, fr, [[-0.16, 0.03, 0.03, 0.03], [-0.13, 0.115, 0.075, 0.095], [-0.04, 0.166, 0.108, 0.142], [0.08, 0.172, 0.112, 0.140], [0.20, 0.164, 0.112, 0.120]], k, 2.3);
  T(wrap(hips, fine ? span(-0.16, 0.20, 6) : [-0.16, -0.04, 0.2], N, (t, h) => (near(h, 0) < 0.3 || near(h, PI) < 0.3 ? accent : near(h, BACK) < 0.9 && t < 0.1 ? cloth2 : cloth)), CLOTH);
  // jas: taille, borstkas en schouders die naar de nek aflopen, met gekleurde banen die schuin over de buik en de rug lopen
  const crease = folds(0.0055, 2.6, 1.3, (t) => smooth(0.60, 0.35, t) * smooth(0.10, 0.18, t) + 0.35 * smooth(0.7, 0.8, t) * smooth(0.97, 0.9, t)), jr = [[0.11, 0.150, 0.100, 0.108], [0.135, 0.172, 0.120, 0.128], [0.22, 0.176, 0.128, 0.126], [0.36, 0.182, 0.131, 0.122], [0.50, 0.192, 0.135, 0.126], [0.64, 0.201, 0.138, 0.133], [0.76, 0.206, 0.130, 0.140], [0.86, 0.186, 0.108, 0.130], [0.93, 0.140, 0.086, 0.108], [0.99, 0.088, 0.072, 0.084]];
  const J = surf(A, B, fr, jr, k, 2.35, fine ? crease : null), J0 = surf(A, B, fr, jr, k, 2.35), slant = (t, h) => { const f = near(h, FRONT), w = Math.sin(Math.min(PI, f)); return (Math.cos(h) > 0 ? -1 : 1) * 0.34 * w * (smooth(0.2, 0.7, t) - 0.5); };
  T(wrap(J, fine ? span(0.11, 0.99, bike ? 20 : 15) : [0.11, 0.3, 0.6, 0.8, 0.99], N, (t, h) => { const f = near(h, FRONT), r = near(h, BACK); if (fine && f < 0.12) return cloth2; if (t < 0.13) return dark; if (f > 0.50 && f < 1.0) return accent; if (r > 0.60 && r < 1.0) return accent; return f > 1.0 && r > 1.0 ? cloth2 : cloth; }, { turn: slant, h0: -PI / N, h1: PI * 2 - PI / N }), CLOTH);
  const nk = B.clone().addScaledVector(J.y, 0.05 * k).add(V(0, 0, 0.004)); T(wrap(surf(B.clone().addScaledVector(J.y, -0.035 * k), nk, fr, [[0, 0.096, 0.088, 0.094], [0.5, 0.084, 0.080, 0.080], [0.94, 0.076, 0.070, 0.070], [1, 0.066, 0.060, 0.060]], k), fine ? span(0, 1, 3) : [0, 1], fine ? 16 : 7, (t, h) => (near(h, FRONT) < 0.2 ? dark : accent)), CLOTH); // kraag
  if (fine) {
    T(wrap(surf(A, B, fr, [[0.125, 0.168, 0.114, 0.122], [0.13, 0.179, 0.127, 0.135], [0.20, 0.176, 0.128, 0.130], [0.205, 0.165, 0.115, 0.118]], k, 2.35), [0.125, 0.13, 0.20, 0.205], 20, dark), LEATHER); // riem met gesp
    const belt = surf(A, B, fr, [[0.1, 0.178, 0.128, 0.134], [0.3, 0.178, 0.128, 0.134]], k, 2.35); T(plate(belt, 0.165, FRONT, 0.040, 0.20, 0.010, 0x1b1b1c, { p: 5, n: 12 }), HARD);
    T(plate(J0, 0.265, FRONT + 0.52, 0.10, 0.30, 0.007, cloth2, { p: 2.6, rim: dark }), HARD); T(plate(J0, 0.265, FRONT - 0.52, 0.10, 0.30, 0.007, cloth2, { p: 2.6, rim: dark }), HARD);
    for (const s of [1, -1]) { T(plate(J0, 0.655, FRONT + s * 0.47, 0.125, 0.36, 0.013, hard, { p: 3.4, taper: -0.16, rim: 0x141414, ridge: 0.25 }), HARD); T(plate(J0, 0.475, FRONT + s * 0.36, 0.048, 0.24, 0.009, hard, { p: 3.2, rim: 0x141414 }), HARD); }
  }
  if (bike) { // rugzak met vak, riemen en een drinkslang
    const C = (t, d) => A.clone().lerp(B, t).addScaledVector(fr, -d * k), pack = surf(C(0.24, 0.165), C(0.97, 0.165), fr.clone().negate(), [[0, 0.060, 0.010, 0.04], [0.02, 0.096, 0.035, 0.05], [0.12, 0.122, 0.068, 0.055], [0.35, 0.130, 0.080, 0.055], [0.65, 0.124, 0.074, 0.050], [0.86, 0.104, 0.052, 0.040], [0.97, 0.070, 0.026, 0.02], [1, 0.035, 0.008, 0.01]], k, 3, fine ? folds(0.003, 1.7, 4, (t) => smooth(0, 0.2, t) * smooth(1, 0.8, t)) : null);
    T(wrap(pack, fine ? span(0, 1, 13) : [0, 0.12, 0.6, 1], fine ? 20 : 8, (t, h) => (fine && near(h, FRONT) > 0.95 && near(h, FRONT) < 1.22 ? dark : cloth2)), CLOTH);
    if (fine) {
      T(plate(pack, 0.36, FRONT, 0.25, 0.66, 0.014, 0x252526, { p: 4, n: 20, rim: dark }), CLOTH); T(plate(pack, 0.77, FRONT, 0.085, 0.62, 0.008, 0x2c2c2d, { p: 4, rim: dark }), CLOTH); T(plate(pack, 0.77, FRONT, 0.030, 0.34, 0.014, accent, { p: 5, n: 12 }), HARD);
      for (const s of [1, -1]) { T(strap(pack, [[0.06, FRONT + s * 0.78, 0.004], [0.35, FRONT + s * 0.84, 0.006], [0.66, FRONT + s * 0.82, 0.006], [0.93, FRONT + s * 0.6, 0.006]], 0.010 * k, 0.004 * k, 0x111111, 5), LEATHER); T(plate(pack, 0.6, FRONT + s * 0.83, 0.025, 0.14, 0.014, 0x202020, { p: 5, n: 8 }), HARD); }
      T(strap(pack, [[0.14, FRONT - 0.95, 0.004], [0.13, FRONT - 0.4, 0.016], [0.13, FRONT + 0.4, 0.016], [0.14, FRONT + 0.95, 0.004]], 0.009 * k, 0.004 * k, 0x111111, 5), LEATHER);
      T(tubeOf([pack(0.93, FRONT + 0.3, 0.002), pack(1.03, FRONT + 0.15, 0.03), pack(1.03, FRONT - 0.15, 0.03), pack(0.93, FRONT - 0.3, 0.002)], 0.006 * k, 10, 5), dark, LEATHER); // lus
      T(tubeOf([J0(0.90, FRONT - 0.95, 0.03), J0(0.86, FRONT - 0.62, 0.030), J0(0.74, FRONT - 0.50, 0.036), J0(0.60, FRONT - 0.42, 0.030), J0(0.56, FRONT - 0.16, 0.024)], 0.0052 * k, 16, 5), 0x3d5560, HARD); T(tubeOf([J0(0.565, FRONT - 0.20, 0.024), J0(0.555, FRONT - 0.08, 0.026)], 0.0085 * k, 2, 6), 0x1a1a1a, LEATHER);
    }
  }
  if (fine) { // schouderbanden van de rugzak, of de gordel van de stoel
    const c = bike ? 0x2b2a26 : accent, w = (bike ? 0.020 : 0.022) * k; for (const s of [1, -1]) {
      T(strap(J0, [[bike ? 0.34 : 0.20, FRONT + s * (bike ? 0.98 : 0.30), 0.006], [0.52, FRONT + s * (bike ? 0.72 : 0.38), 0.020], [0.70, FRONT + s * 0.56, 0.021], [0.83, FRONT + s * 0.66, 0.012], [0.905, FRONT + s * 1.0, 0.010], [0.90, FRONT + s * 1.65, 0.010], [0.82, FRONT + s * 2.3, 0.012]], w, 0.0045 * k, c, 4), LEATHER);
      T(plate(J0, 0.60, FRONT + s * (bike ? 0.63 : 0.45), 0.030, 0.20, 0.030, 0x161616, { p: 5, n: 8 }), HARD);
    } T(strap(J0, [[0.60, FRONT - 0.56, 0.024], [0.605, FRONT - 0.2, 0.020], [0.605, FRONT + 0.2, 0.020], [0.60, FRONT + 0.56, 0.024]], 0.009 * k, 0.004 * k, 0x141414, 3), LEATHER); T(plate(J0, 0.605, FRONT, 0.026, 0.13, 0.026, 0x1d1d1d, { p: 5, n: 8 }), HARD);
    if (!bike) { const q = surf(B.clone().addScaledVector(J.y, -0.055 * k), B.clone().addScaledVector(J.y, -0.01 * k), fr, [[0, 0.128, 0.100, 0.115], [0.35, 0.138, 0.105, 0.125], [0.8, 0.125, 0.092, 0.112], [1, 0.100, 0.075, 0.09]], k); T(wrap(q, [0, 0.35, 0.8, 1], 20, hard), HARD); } // nekkraag
  }
  // nek en helm
  const H = P.head, hd = on(2), hk = k * 1.02; hd(wrap(surf(B.clone().addScaledVector(J.y, -0.02 * k), H, V(0, 0, 1), [[0, 0.066, 0.064, 0.066], [1, 0.064, 0.064, 0.066]], k), [0, 1], fine ? 12 : 6, 0x141312), CLOTH);
  helmet(look, fine, (g, a, b) => hd(g.scale(hk, hk, hk).translate(H.x, H.y, H.z), a, b));
  // armen
  for (let i = 0; i < 4; i++) {
    const [a, b, pole] = L[i], up = !(i & 1), s = i < 2 ? 1 : -1, O = on(3 + i), n = fine ? 14 : 6; // voorkant = de kant van de elleboog
    if (up) {
      const r = [[-0.25, 0.012], [-0.20, 0.045], [-0.08, 0.068], [0.10, 0.074], [0.35, 0.069], [0.65, 0.061], [0.92, 0.057], [1.06, 0.045], [1.13, 0.010]], f = folds(0.0055, 2.8, i + 0.4, (t) => smooth(0.35, 0.75, t) + 0.3 * smooth(0, 0.3, t)), S = surf(a, b, pole, r, k, 2, fine ? f : null), S0 = surf(a, b, pole, r, k, 2);
      O(wrap(S, fine ? span(-0.25, 1.13, 15) : [-0.25, -0.08, 0.35, 1.0, 1.13], n, (t, h) => (near(h, FRONT + (Math.cos(h) > 0 ? 0.1 : -0.1)) < 0.66 && t > 0.1 ? accent : near(h, BACK) < 0.8 ? cloth2 : cloth), { h0: -PI / n, h1: PI * 2 - PI / n }), CLOTH);
      // de schouderkap ligt aan de buitenkant en boven
      const o = V(s, 0.9, 0.1).normalize(), ho = Math.atan2(o.dot(S.z), o.dot(S.x)); O(plate(S0, 0.04, ho, 0.25, 1.05, 0.013, hard, { p: 2.5, n: fine ? 14 : 8, rim: 0x141414, ridge: 0.3 }), HARD); if (fine) { O(plate(S0, 0.40, ho, 0.10, 0.80, 0.009, hard, { p: 3.5, rim: 0x141414 }), HARD); O(strap(S0, span(0, PI * 2, 6).map((h) => [0.40, ho + h, 0.002]), 0.009 * k, 0.003 * k, 0x141414, 2), LEATHER); }
    } else {
      const r = [[-0.14, 0.010], [-0.09, 0.042], [0.02, 0.058], [0.22, 0.060], [0.50, 0.052], [0.74, 0.044], [0.86, 0.040]], f = folds(0.0050, 2.6, i + 2.2, (t) => smooth(0.42, 0.08, t) + 0.8 * smooth(0.5, 0.72, t)), S = surf(a, b, pole, r, k, 2, fine ? f : null), S0 = surf(a, b, pole, r, k, 2);
      O(wrap(S, fine ? span(-0.14, 0.86, 13) : [-0.14, 0.02, 0.5, 0.86], n, (t, h) => (near(h, FRONT) > 0.7 && near(h, FRONT) < 1.6 ? accent : cloth), { h0: -PI / n, h1: PI * 2 - PI / n }), CLOTH);
      if (fine) { O(plate(S0, 0.03, FRONT, 0.17, 0.95, 0.014, hard, { p: 2.4, rim: 0x141414, ridge: 0.35 }), HARD); O(plate(S0, 0.37, FRONT, 0.17, 0.72, 0.010, hard, { p: 3, taper: 0.25, rim: 0x141414, ridge: 0.3 }), HARD); for (const t of [0.17, 0.52]) O(strap(S0, span(0, PI * 2, 6).map((h) => [t, h, 0.003]), 0.009 * k, 0.003 * k, 0x141414, 2), LEATHER); }
      const cuff = surf(a, b, pole, [[0.74, 0.040], [0.745, 0.050], [0.80, 0.051], [0.90, 0.043], [0.97, 0.036]], k); O(wrap(cuff, fine ? [0.74, 0.745, 0.80, 0.90, 0.97] : [0.74, 0.8, 0.97], fine ? 12 : 5, dark), LEATHER); if (fine) O(plate(cuff, 0.83, FRONT, 0.05, 0.8, 0.005, accent, { p: 4, n: 10 }), HARD);
      const rad = b.clone().sub(P.bar), g = bike ? V(-s, 0, 0.18).normalize() : P.axis.clone().normalize().cross(rad).multiplyScalar(s).normalize(); glove(b, b.clone().sub(a).normalize(), g, bike ? UP : rad, k, look, fine, O);
    }
  }
  if (!bike) return;
  // benen en laarzen
  for (let i = 4; i < 8; i++) {
    const [a, b, pole] = L[i], up = !(i & 1), s = i < 6 ? 1 : -1, O = on(4 + i), n = fine ? 15 : 6, opt = { h0: -PI / n, h1: PI * 2 - PI / n };
    if (up) {
      const r = [[-0.18, 0.015], [-0.13, 0.066], [0.02, 0.094], [0.28, 0.093], [0.60, 0.080], [0.90, 0.070], [1.05, 0.054], [1.12, 0.010]], S = surf(a, b, pole, r, k, 2.15, fine ? folds(0.0065, 2.9, i * 1.3, (t) => smooth(0.45, 0.85, t) + 0.55 * smooth(0.35, 0.1, t)) : null), S0 = surf(a, b, pole, r, k, 2.15), side = S.x.x * s > 0 ? 0 : PI;
      O(wrap(S, fine ? span(-0.18, 1.12, 15) : [-0.18, 0.02, 0.5, 1, 1.12], n, (t, h) => (near(h, side) < 0.42 ? accent : near(h, side + PI) < 0.9 || (near(h, FRONT) < 0.6 && t > 0.62) ? cloth2 : cloth), opt), CLOTH); if (fine) O(plate(S0, 0.52, side + (side ? -0.55 : 0.55), 0.20, 0.42, 0.007, cloth, { p: 5, rim: cloth2 }), CLOTH); // zak
    } else {
      const r = [[-0.13, 0.010], [-0.09, 0.046], [0.02, 0.070], [0.18, 0.070, 0.066, 0.076], [0.34, 0.074, 0.068, 0.080], [0.42, 0.064]], S = surf(a, b, pole, r, k, 2.1, fine ? folds(0.0062, 4, i * 1.7, (t) => smooth(0.05, 0.25, t)) : null), S0 = surf(a, b, pole, r, k, 2.1), side = S.x.x * s > 0 ? 0 : PI;
      O(wrap(S, fine ? span(-0.13, 0.42, 10) : [-0.13, 0.02, 0.42], n, (t, h) => (near(h, side) < 0.5 ? accent : cloth), opt), CLOTH);
      O(plate(S0, 0.03, FRONT, 0.165, 0.92, 0.017, hard, { p: 2.5, n: fine ? 14 : 8, rim: 0x141414, ridge: 0.3 }), HARD); if (fine) { O(plate(S0, 0.235, FRONT, 0.075, 0.70, 0.013, hard, { p: 3.5, rim: 0x141414 }), HARD); O(strap(S0, span(0, PI * 2, 6).map((h) => [0.20, h, 0.004]), 0.010 * k, 0.003 * k, 0x141414, 2), LEATHER); }
      const br = [[0.33, 0.060, 0.058, 0.066], [0.335, 0.078, 0.073, 0.084], [0.37, 0.079, 0.074, 0.085], [0.55, 0.071, 0.064, 0.076], [0.76, 0.058, 0.055, 0.062], [0.90, 0.053, 0.053, 0.057], [1.04, 0.050, 0.052, 0.054]], boot = surf(a, b, pole, br, k, 2.4, fine ? (t, h) => (t > 0.72 && t < 0.98 ? 0.0035 * Math.cos((t - 0.72) * 72.5) * (near(h, FRONT) < 1 || near(h, BACK) < 1 ? 1 : 0.2) : 0) : null), b0 = surf(a, b, pole, br, k, 2.4);
      O(wrap(boot, fine ? [0.33, 0.335, 0.37, 0.50, 0.64, ...span(0.72, 0.98, 8), 1.04] : [0.33, 0.37, 0.76, 1.04], fine ? 14 : 6, (t, h) => (t < 0.36 ? 0x141414 : dark)), LEATHER);
      // voet: wreef, neus en een grove zool met hak
      const F = (y, z) => V(b.x, b.y + y * k, b.z + z * k), foot = surf(F(-0.020, -0.082), F(-0.026, 0.200), UP, [[0, 0.018, 0.02, 0.024], [0.03, 0.036, 0.040, 0.032], [0.22, 0.043, 0.060, 0.034], [0.42, 0.045, 0.046, 0.034], [0.70, 0.050, 0.032, 0.032], [0.90, 0.043, 0.025, 0.030], [0.98, 0.028, 0.014, 0.026], [1, 0.012, 0.006, 0.02]], k, 2.5);
      O(wrap(foot, fine ? [0, 0.03, 0.12, 0.24, 0.42, 0.56, 0.71, 0.90, 0.98, 1] : [0, 0.22, 0.7, 1], fine ? 12 : 6, (t, h) => (t > 0.72 && Math.sin(h) > 0 ? hard : dark)), LEATHER);
      if (fine) {
        const o = new THREE.Shape(); span(0, 1, 15).forEach((q, j) => { const g = q * PI * 2, z = Math.sin(g), x = Math.cos(g), w = 0.049 - 0.010 * smooth(0.1, -0.4, z) * smooth(-1, -0.4, z) - 0.004 * smooth(-0.3, -1, z); o[j ? 'lineTo' : 'moveTo'](Math.sign(x) * Math.abs(x) ** 0.75 * w * k, -(0.060 + z * 0.148) * k); }); O(new THREE.ExtrudeGeometry(o, { depth: 0.014 * k, bevelEnabled: false }).rotateX(-PI / 2).translate(b.x, b.y - 0.066 * k, b.z), 0x1e1712, LEATHER);
        for (const z of [-0.062, -0.040, 0.050, 0.078, 0.106, 0.134, 0.162]) { const w = z > 0.15 ? 0.066 : 0.088; O(new THREE.BoxGeometry(w * k, 0.010 * k, 0.015 * k).translate(b.x, b.y - 0.070 * k, b.z + z * k), 0x17110d, LEATHER); }
        O(plate(b0, 0.52, FRONT, 0.17, 0.62, 0.010, hard, { p: 3.4, taper: 0.22, rim: 0x141414, ridge: 0.3 }), HARD);
        for (const t of [0.44, 0.58, 0.72]) { const c = side; O(strap(b0, span(-1.25, 1.25, 6).map((h) => [t, c + h, 0.005]), 0.0095 * k, 0.004 * k, 0x151413, 2), LEATHER); O(plate(b0, t, c, 0.026, 0.26, 0.014, 0x77736c, { p: 5, n: 10 }), STEEL); }
      }
    }
  }
}
// Kleuren: een donker pak voor iedereen, met de kleur van de rijder in gedempte banen. Zo blijft te zien wie wie is.
export function kit({ suit, accent, helmet: top }) {
  const c = new THREE.Color(), q = {}; let best = null, s0 = -1; for (const v of [accent, suit, top]) { c.set(v).getHSL(q, THREE.SRGBColorSpace); const s = q.s * (1 - Math.abs(2 * q.l - 1)) + 0.15 * q.l; if (s > s0) { s0 = s; best = { ...q }; } }
  const mk = (h, s, l) => c.setHSL(h, s, l, THREE.SRGBColorSpace).getHex(THREE.SRGBColorSpace), { h, s, l } = best, warm = new THREE.Color(suit).getHSL(q, THREE.SRGBColorSpace).l > 0.5 ? 0.02 : 0;
  return { accent: mk(h, Math.min(0.66, s * 0.78), Math.min(0.50, Math.max(0.33, l * 0.90))), cloth: mk(0.6, 0.06, 0.205 + warm), cloth2: mk(0.6, 0.05, 0.125 + warm), dark: mk(0.6, 0.04, 0.075), hard: mk(0.6, 0.06, 0.085), shellC: mk(0.6, 0.08, 0.20 + warm * 2) };
}
