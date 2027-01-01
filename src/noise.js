// Deterministische ruis, zonder afhankelijkheden (ook bruikbaar in Node-tests).
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const T = new Float32Array(65536);
{ const r = rng(1337); for (let i = 0; i < 65536; i++) T[i] = r(); }
const h2 = (x, y) => T[((x & 255) | ((y & 255) << 8))];
export function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = h2(xi, yi), b = h2(xi + 1, yi), c = h2(xi, yi + 1), d = h2(xi + 1, yi + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
export function fbm(x, y, oct = 4) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x, y); n += a; a *= 0.5; const t = x * 1.6 - y * 1.2 + 17.3; y = x * 1.2 + y * 1.6 + 5.1; x = t; }
  return s / n;
}
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
// Erosie: geulen die met de helling mee lopen en zich vertakken, zoals regenwater ze uitslijt. Per vakje een golfje dwars op de helling (sx, sz), zacht in elkaar overlopend;
// elke volgende maat volgt ook de helling van de vorige, dus kleine geulen komen schuin op de grote uit. f = geulen per meter. Geeft -1 (bodem van een geul) tot 1 (rug).
export function gullies(x, z, sx, sz, f, oct = 3) {
  let h = 0, a = 1, n = 0;
  for (let o = 0; o < oct; o++) {
    const l = Math.hypot(sx, sz) || 1, ux = -sz / l, uz = sx / l, px = x * f, pz = z * f, i = Math.floor(px), j = Math.floor(pz); let c = 0, s = 0, w = 0;
    for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const r = h2(i + p + o * 31, j + q + 7), t = h2(j + q + 90, i + p + o * 17), dx = px - i - p - r, dz = pz - j - q - t, k = Math.exp(-2.4 * (dx * dx + dz * dz)), v = Math.PI * 2 * (dx * ux + dz * uz); c += k * Math.cos(v); s += k * Math.sin(v); w += k; }
    c /= w; s /= w; h += a * c; n += a; const g = -s * l * 1.1; sx += ux * g; sz += uz * g; a *= 0.52; f *= 2.05; x += 13.7; z -= 7.3;
  }
  return h / n;
}
