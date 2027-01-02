// Zo zien de dekken uit decks.js eruit: houten vlonders van verweerde planken, of stalen roosters op een ijzeren onderbouw.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { rng, clamp } from './noise.js';
import { propMaterial } from './shading.js';
import { LIFT } from './decks.js';

const PART = 14; // zoveel punten van het dek per tekenopdracht

// Nerf van oud hout, of een ijzeren rooster met roest; links het vlak van bovenaf, rechts de balken
function skinOf(soort) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d'), r = rng(soort === 'staal' ? 71 : 70);
  if (soort === 'staal') {
    c.fillStyle = '#5d5a55'; c.fillRect(0, 0, 256, 256); c.fillStyle = '#17181a'; for (let y = 0; y < 256; y += 16) for (let x = 0; x < 128; x += 16) c.fillRect(x + 3, y + 3, 10, 10); // mazen van het rooster
    for (let k = 0; k < 420; k++) { c.fillStyle = `rgba(${110 + r() * 50},${52 + r() * 26},${24 + r() * 14},${0.05 + r() * 0.22})`; c.beginPath(); c.ellipse(r() * 256, r() * 256, 2 + r() * 12, 2 + r() * 20, r() * 3, 0, 7); c.fill(); }
  } else {
    c.fillStyle = '#b9a88f'; c.fillRect(0, 0, 256, 256);
    for (let k = 0; k < 900; k++) { const y = r() * 256, d = r(); c.strokeStyle = d < 0.6 ? `rgba(58,42,28,${0.06 + r() * 0.22})` : `rgba(226,214,194,${0.05 + r() * 0.16})`; c.lineWidth = 0.6 + r() * 1.8; c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(85, y + (r() - 0.5) * 9, 170, y + (r() - 0.5) * 9, 256, y); c.stroke(); }
    for (let k = 0; k < 26; k++) { const x = r() * 256, y = r() * 256; c.strokeStyle = 'rgba(40,26,16,0.35)'; for (let q = 1; q < 4; q++) { c.beginPath(); c.ellipse(x, y, q * 3.4, q * 1.5, 0, 0, 7); c.stroke(); } } // kwasten
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export function buildDecks(world, scene, culler) {
  if (!world.decks) return; const mats = {}, r = rng(4411), m4 = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), col = new THREE.Color();
  for (const R of world.decks.list) {
    const staal = R.soort === 'staal', mat = (mats[R.soort] ??= propMaterial({ map: skinOf(R.soort), vertexColors: true, roughness: 0.9 })), tone = world.track.look.lush ? [0xa2937a, 0x8f8268, 0xb3a488, 0x85805f] : staal ? [0xc2beb6, 0xb4aca2, 0xc4b4a4] : [0xb5a186, 0xa08c6e, 0xc4b192, 0x91806a];
    // balk met maten (a dwars, b hoog, c langs) in het stelsel van punt i; u dwars, v omhoog, t meters verder langs het dek. grain = richting van de nerf
    const list = [], frame = (i, t = 0) => { const q = t / R.step, j = clamp(i + Math.floor(q), 0, R.n - 2), f = clamp(q - Math.floor(q)), L = (k) => R[k][j] + (R[k][j + 1] - R[k][j]) * f, dy = (R.y[j + 1] - R.y[j]) / R.step; Z.set(L('tx'), dy, L('tz')).normalize(); X.set(L('tz'), 0, -L('tx')).normalize(); Y.crossVectors(Z, X); return [L('x'), L('y') + LIFT, L('z'), L('w')]; };
    const paint = (g, shade) => { if (g.index) g = g.toNonIndexed(); col.set(tone[(r() * tone.length) | 0]).multiplyScalar(shade * (0.82 + r() * 0.34)); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let k = 0; k < n; k++) a.set([col.r, col.g, col.b], k * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    const box = (p, a, b, c, u, v, shade = 1, top = false, twist = 0) => { const g = new THREE.BoxGeometry(a, b, c), uv = g.attributes.uv, o = r(), o2 = r(); for (let k = 0; k < uv.count; k++) { const s = uv.getX(k), t = uv.getY(k); if (staal && top) uv.setXY(k, s * Math.round(a / 2) * 0.5, t); else if (staal) uv.setXY(k, 0.52 + s * 0.44, t + o); else if (a >= c) uv.setXY(k, s * a * 0.16 + o, t * 0.11 + o2); else uv.setXY(k, t * c * 0.3 + o, s * 0.11 + o2); } if (twist) g.rotateY(twist); m4.makeBasis(X, Y, Z); m4.setPosition(p[0] + X.x * u + Y.x * v, p[1] + X.y * u + Y.y * v, p[2] + X.z * u + Y.z * v); list.push(paint(g.applyMatrix4(m4), shade)); };
    // stuk langs het dek van punt i tot het volgende, dat de bocht precies volgt: van u0 tot u1 dwars (1 = de rand, plus eu meter) en v0 tot v1 hoog
    const sweep = (i, u0, u1, v0, v1, shade, top) => { const E = [0, R.step].map((t) => { const p = frame(i, t), at = (u, v) => [p[0] + X.x * u + Y.x * v, p[1] + X.y * u + Y.y * v, p[2] + X.z * u + Y.z * v], [a, b] = [u0, u1].map(([k, e]) => k * p[3] + e); return [at(a, v0), at(b, v0), at(b, v1), at(a, v1)]; });
      const g = new THREE.BufferGeometry(), P = [], T = [], wide = Math.abs((u1[0] - u0[0]) * R.w[i] + u1[1] - u0[1]), o = r(); for (let k = 0; k < 4; k++) { const n = (k + 1) % 4, flat = k % 2 === 0, l = flat ? wide : v1 - v0; for (const [e, c, s] of [[0, k, 0], [0, n, 1], [1, k, 0], [0, n, 1], [1, n, 1], [1, k, 0]]) { P.push(...E[e][c]); if (staal && top && flat) T.push(s * Math.round(l / 2) * 0.5, e); else if (staal) T.push(0.52 + s * 0.44, e + o); else T.push(e * R.step * 0.3 + o, s * 0.11 + o); } }
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.computeVertexNormals(); list.push(paint(g, shade)); };
    const bar = (A, B, t, shade) => { const d = new THREE.Vector3().subVectors(B, A), l = d.length(), g = new THREE.CylinderGeometry(t, t * 1.1, l, staal ? 6 : 8), uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, staal ? 0.52 + uv.getX(k) * 0.44 : uv.getY(k) * l * 0.3, staal ? uv.getY(k) * l * 0.2 : uv.getX(k) * 0.3); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2); list.push(paint(g, shade)); };
    const flush = () => { if (!list.length) return; const m = new THREE.Mesh(mergeGeometries(list), mat); m.castShadow = true; m.receiveShadow = true; scene.add(m); culler.prop(m, 520); list.length = 0; };
    const [a, b] = R.dek, held = new Set(R.posts.map((p) => p.i));
    for (let i = a; i < b; i++) {
      if (staal) sweep(i, [-1, 0], [1, 0], -0.08, 0, 1, true);
      else { const n = Math.round(R.step / 0.5); for (let k = 0; k < n; k++) { const p = frame(i, ((k + 0.5) / n) * R.step); box(p, R.w[i] * 2 + 0.1 + r() * 0.35, 0.09, R.step / n - 0.05, (r() - 0.5) * 0.2, -0.045 - r() * 0.015, 1, true, (r() - 0.5) * 0.012); } }
      const bare = R.y[i] - world.height(R.x[i], R.z[i]); for (const s of [-1, 1]) sweep(i, [s, -0.12 - s * 0.1], [s, 0.12 - s * 0.1], 0.03, 0.28, 0.9); // schopbalk langs de rand
      if (bare > 0.9) { const deep = held.has(i) || held.has(i - 1) || held.has(i - 2) || held.has(i - 3) ? 0.34 : 0.62; /* waar geen palen kunnen staan, boven de weg, zijn de liggers zwaarder */ for (const u of [-1, 0, 1]) sweep(i, [u, -0.13 - u * 0.7], [u, 0.13 - u * 0.7], -0.09 - deep, -0.09, 0.55); }
      if ((i - a) % PART === PART - 1) flush();
    }
    flush();
    // palen per paar, met een dwarsbalk en een schoor
    const pair = new Map(); for (const q of R.posts) (pair.get(q.i) || pair.set(q.i, []).get(q.i)).push(q); let n = 0;
    for (const [i, l] of pair) {
      const y = R.y[i] - 0.45, tops = l.map((q) => new THREE.Vector3(q.x, y, q.z)), feet = l.map((q) => new THREE.Vector3(q.x + (q.x - R.x[i]) * 0.10, q.g - 0.6, q.z + (q.z - R.z[i]) * 0.10)); l.forEach((q, k) => bar(feet[k], tops[k], staal ? 0.15 : 0.23, 0.8));
      const p = frame(i); box(p, R.w[i] * 2 + 0.5, 0.3, 0.3, 0, -0.62, 0.6); if (l.length === 2 && y - Math.max(l[0].g, l[1].g) > 2.4) for (const k of [0, 1]) bar(feet[k].clone().lerp(tops[k], 0.35), tops[1 - k].clone().lerp(feet[1 - k], 0.04), staal ? 0.07 : 0.11, 0.65);
      if (++n % 5 === 0) flush();
    }
    flush();
  }
}
