// Occlusion culling vooraf: per stuk baan bepalen welke terreinblokken vanaf daar zichtbaar kunnen zijn (PVS).
// Draai opnieuw na elke wijziging aan world.js: node tools/build-pvs.mjs
// Is maar een baan veranderd, dan gaat het sneller met de naam erbij: node tools/build-pvs.mjs sneeuw
import fs from 'fs';
import { TRACKS } from '../src/tracks.js';
import { PVS } from '../src/pvs.js';
import { buildWorld, worldHash, W, N, CELL, HALF } from '../src/world.js';
const Q = 48, C = N / Q, STEP = 8, S = 6, B = N / S, made = {}, only = process.argv.slice(2);
for (const id of Object.keys(TRACKS)) {
if (only.length && !only.includes(id) && PVS[id]) { made[id] = PVS[id]; continue; } // npm test meldt het als deze toch verouderd is
const w = buildWorld(id), H = w.H, over = w.trees.length ? 13 : w.coast ? 9 : 3; // boomkruinen steken boven een rand uit
// hoogste punt per deelvak van 6x6 cellen: dat moet achter een rand verborgen zijn
const top = new Float32Array(B * B), tx = new Float32Array(B * B), tz = new Float32Array(B * B);
for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) { let m = -1e9; for (let b = 0; b <= S; b++) for (let a = 0; a <= S; a++) { const d = w.decks?.over((i * S + a) * CELL - HALF, (j * S + b) * CELL - HALF, 1), h = Math.max(H[(j * S + b) * W + i * S + a], d ? d.y + 1 : -1e9); if (h > m) { m = h; tx[j * B + i] = (i * S + a) * CELL - HALF; tz[j * B + i] = (j * S + b) * CELL - HALF; } } top[j * B + i] = m; }
if (w.shift) w.shift.t = 1e6; // tellen wat zichtbaar is na de klap: dan blokkeert er minder, en `top` is nog van ervoor
const clear = (x, y, z, X, Y, Z) => { const dx = X - x, dz = Z - z, d = Math.hypot(dx, dz), n = Math.ceil(d / 2.2); for (let k = 2; k < n - 1; k++) { const t = k / n; if (w.height(x + dx * t, z + dz * t) > y + (Y - y) * t) return false; } return true; };
const cells = []; for (const R of w.routes) for (let i = 0; i < R.n; i += STEP) cells.push([R, i]);
const raw = cells.map(([R, i0]) => {
  const vis = new Uint8Array(C * C), eyes = [];
  for (const k of [0, STEP / 2]) for (const s of [0, -0.75, 0.75]) for (const h of [1.6, 5]) { const i = R.at(i0 + k), x = R.x[i] - R.tz[i] * s * R.w[i], z = R.z[i] + R.tx[i] * s * R.w[i]; eyes.push([x, Math.max(w.height(x, z), R.dek && i >= R.dek[0] && i <= R.dek[1] ? R.y[i] : -1e9) + h, z]); if (R === w.main && w.flight?.part(i) === 1) for (const y of [24, 40, 56, 72, 86]) eyes.push([x, y, z]); }
  for (let cj = 0; cj < C; cj++) for (let ci = 0; ci < C; ci++) {
    const cx = (ci + 0.5) * Q * CELL - HALF, cz = (cj + 0.5) * Q * CELL - HALF; if (Math.hypot(cx - eyes[0][0], cz - eyes[0][2]) < 75) { vis[cj * C + ci] = 1; continue; }
    test: for (const [x, y, z] of eyes) for (let b = 0; b < Q / S; b++) for (let a = 0; a < Q / S; a++) { const o = (cj * Q / S + b) * B + ci * Q / S + a; if (clear(x, y, z, tx[o], top[o] + over, tz[o])) { vis[cj * C + ci] = 1; break test; } }
  } return vis; });
// ruim nemen: ook wat vanuit de buurvakken zichtbaar is
let sum = 0; const out = new Uint8Array(cells.length * C * C / 8);
let base = 0; for (const R of w.routes) { const n = Math.ceil(R.n / STEP); for (let c = 0; c < n; c++) for (let o = 0; o < C * C; o++) { let v = 0; for (const d of [-1, 0, 1]) { const q = R.closed ? (c + d + n) % n : Math.min(n - 1, Math.max(0, c + d)); v |= raw[base + q][o]; } if (v) { sum++; out[(base + c) * C * C / 8 + (o >> 3)] |= 1 << (o & 7); } } base += n; }
made[id] = { hash: worldHash(w), data: Buffer.from(out).toString('base64') };
console.log(id, 'vakken', cells.length, 'gemiddeld zichtbaar', (sum / cells.length).toFixed(1), 'van', C * C, 'bytes', out.length);
}
fs.writeFileSync(new URL('../src/pvs.js', import.meta.url), `// Gemaakt door tools/build-pvs.mjs. Niet met de hand wijzigen.\nexport const PVS_STEP = ${STEP};\nexport const PVS = {\n${Object.entries(made).map(([k, v]) => `  ${k}: { hash: '${v.hash}', data: '${v.data}' },\n`).join('')}};\n`);
