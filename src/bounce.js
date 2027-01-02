// Weerkaatst licht, vooraf berekend: zon en hemel vallen op de rotsen, en die geven dat licht in hun eigen kleur door aan wat ertegenover ligt.
// Per vakje van 4 meter kijkt dit in twaalf richtingen langs de hoogtekaart welke stukken je ziet en hoe fel die zijn. Geen three.js, zodat Node dit ook kan testen.
import { LIGHTS, sunOf } from './light.js';
import { W, N, CELL } from './world.js';
import { clamp, lerp, smooth } from './noise.js';

export const STRIDE = 3, BW = N / STRIDE + 1;
const DIRS = 12, GAIN = 1.3 * 2 / DIRS, // 1,3: het licht dat nog een keer verder kaatst
  STEPS = [1, 2, 3, 4.5, 6.5, 9, 13, 18, 26, 38, 54]; // in vakjes van de hoogtekaart

// Geeft per vakje rgb: het licht dat er van andere vlakken binnenkomt, in dezelfde maat als het hemellicht in de shader.
export function* bakeBounce(world, look) {
  const { sun, mud, lavaAt } = world, { H, kind } = world.seen || world, { rock: ROCK, ground: GROUND, mud: MUD } = world.track.real, L = LIGHTS[world.light], S = sunOf(world.light, world.track), color = L.color ?? look.sun ?? [1, 0.70, 0.41], at = (i, j) => H[clamp(j, 0, N) * W + clamp(i, 0, N)];
  const nx = new Float32Array(W * W), ny = new Float32Array(W * W), nz = new Float32Array(W * W), glow = new Float32Array(W * W * 3), out = new Float32Array(BW * BW * 3);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const o = j * W + i, a = at(i - 1, j) - at(i + 1, j), b = at(i, j - 1) - at(i, j + 1), l = 1 / Math.hypot(a, 2 * CELL, b); nx[o] = a * l; ny[o] = 2 * CELL * l; nz[o] = b * l;
    const direct = L.power / Math.PI * Math.max(0, nx[o] * S[0] + ny[o] * S[1] + nz[o] * S[2]) * sun[o], rock = 1 - smooth(0.62, 0.82, ny[o]), wet = smooth(0.25, 0.75, mud[o]);
    for (let c = 0; c < 3; c++) glow[o * 3 + c] = lerp(lerp(GROUND[c], ROCK[c], rock), MUD[c], wet) * (direct * color[c] + 0.32 * L.amb[c] * world.ao[o]);
    if (lavaAt && kind[o] > 1) { const l = kind[o] - 1; glow[o * 3] += 2.6 * l; glow[o * 3 + 1] += 0.46 * l; glow[o * 3 + 2] += 0.03 * l; } // lava geeft zelf licht
  }
  yield 0.2;
  for (let j = 0; j < BW; j++) {
    for (let i = 0; i < BW; i++) {
      const I = i * STRIDE, J = j * STRIDE, o = J * W + I, h = H[o] + 0.4, X = nx[o], Y = ny[o], Z = nz[o]; let r = 0, g = 0, b = 0;
      for (let k = 0; k < DIRS; k++) {
        const a = ((k + 0.5 * ((i + j) & 1)) / DIRS) * 2 * Math.PI, dx = Math.cos(a), dz = Math.sin(a), q = X * dx + Z * dz; let low = Math.atan2(-q, Y); // begin bij het vlak van de helling zelf
        for (const s of STEPS) {
          const u = Math.round(I + dx * s), v = Math.round(J + dz * s); if (u < 0 || v < 0 || u > N || v > N) break; const p = v * W + u, e = Math.atan2(H[p] - h, s * CELL); if (e <= low) continue;
          const m = (e + low) / 2, c = Math.cos(m), w = Math.max(0, q * c + Y * Math.sin(m)) * c * (e - low) * GAIN; low = e; r += glow[p * 3] * w; g += glow[p * 3 + 1] * w; b += glow[p * 3 + 2] * w;
        }
      }
      const p = (j * BW + i) * 3; out[p] = r; out[p + 1] = g; out[p + 2] = b;
    }
    if (j % 32 === 0) yield 0.2 + 0.8 * j / BW;
  }
  world.bounce = out;
}
