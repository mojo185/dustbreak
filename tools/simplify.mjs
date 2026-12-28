// Hulpje van fetch-rocks.py: maakt een 3D-scan lichter en houdt de naden van de foto heel. Nodig: npm install --no-save meshoptimizer
// Gebruik: node tools/simplify.mjs <in> <uit> <driehoeken> [<driehoeken> ...]
// in  = u32 punten, u32 indices, dan per punt 8 floats (plaats, normaal, uv) en de indices. uit = per niveau u32 aantal en de indices.
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptSimplifier as S } from 'meshoptimizer';
await S.ready; const [src, dst, ...want] = process.argv.slice(2), b = readFileSync(src), a = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), [n, m] = new Uint32Array(a, 0, 2);
const v = new Float32Array(a, 8, n * 8), ix = new Uint32Array(a, 8 + n * 32, m), pos = new Float32Array(n * 3), att = new Float32Array(n * 5), out = [];
for (let i = 0; i < n; i++) { pos.set(v.subarray(i * 8, i * 8 + 3), i * 3); att.set(v.subarray(i * 8 + 3, i * 8 + 8), i * 5); }
for (const w of want.map(Number)) {
  let r, e; for (const flags of [[], ['Permissive']]) { [r, e] = S.simplifyWithAttributes(ix, pos, 3, att, 5, [0.15, 0.15, 0.15, 0.1, 0.1], null, w * 3, 1, flags); if (r.length <= w * 3.3 && e < 0.12) break; } // lukt het niet met hele naden, dan mogen die verschuiven
  console.error(`  ${m / 3} -> ${r.length / 3} driehoeken, afwijking ${(e * 100).toFixed(1)}%`); out.push(Uint32Array.of(r.length), r);
}
writeFileSync(dst, Buffer.concat(out.map((x) => Buffer.from(x.buffer, x.byteOffset, x.byteLength))));
