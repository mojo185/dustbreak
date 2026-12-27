// Meet hoe onrustig de auto's rijden: losse wielen, verticale schokken, knikken en nastuiteren na een sprong.
import { buildWorld, bakeLight } from '../src/world.js';
import { Race } from '../src/race.js';
const w = buildWorld(); for (const _ of bakeLight(w)); const A = {};
for (const seed of [1, 2]) {
  const r = new Race(w, 'pickup', seed, 1); r.demo = true; while (r.time < 80 && r.finishOrder.length < 8) {
    r.step(1 / 120); for (const c of r.cars) {
      c.events.length = 0; const a = (A[c.type] ??= { n: 0, loose: 0, air: 0, acc: 0, pr: 0, land: 0, hop: 0 }); if (c.wrecked || r.time < 3 || c.ghost > 0) { c.pv = null; continue; }
      const atJump = w.jumps.some((j) => Math.hypot(j.R.x[j.i] - c.p[0], j.R.z[j.i] - c.p[2]) < 60), vy = c.v[1], pr = c.w[0] * c.x[0] + c.w[1] * c.x[1] + c.w[2] * c.x[2], rr = c.w[0] * c.f[0] + c.w[1] * c.f[1] + c.w[2] * c.f[2];
      if (c.ground) { if (c.wasAir > 0.35) { a.land++; c.since = 0; } c.wasAir = 0; c.since = (c.since ?? 9) + 1 / 120; } else { if (c.wasAir === 0 && c.since < 1) a.hop++; c.wasAir = (c.wasAir || 0) + 1 / 120; }
      if (!atJump) { a.n++; a.loose += (4 - c.ground) / 4; a.air += c.ground === 0; if (c.pv != null) a.acc += ((vy - c.pv) * 120) ** 2; a.pr += pr * pr + rr * rr; } c.pv = vy;
    } }
}
for (const [k, a] of Object.entries(A)) console.log(k.padEnd(7), 'wielen los', (100 * a.loose / a.n).toFixed(1) + '%', '| helemaal los', (100 * a.air / a.n).toFixed(1) + '%', '| schok', Math.sqrt(a.acc / a.n).toFixed(1), 'm/s2 | knikken', Math.sqrt(a.pr / a.n).toFixed(2), 'rad/s | landingen', a.land, 'nastuiteren', a.hop);
