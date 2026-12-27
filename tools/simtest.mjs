// Rijdt hele races zonder beeld: komen alle auto's rond, en hoe vaak gaat het mis?
import { buildWorld, bakeLight, worldHash } from '../src/world.js';
import { PVS_HASH } from '../src/pvs.js';
import { Race } from '../src/race.js';
import { Car, SPECS } from '../src/vehicle.js';
const w = buildWorld(); for (const _ of bakeLight(w)); let bad = 0; const verbose = process.argv.includes('-v');
if (worldHash(w) !== PVS_HASH) { bad++; console.log('zichtbaarheidsdata verouderd: draai node tools/build-pvs.mjs FOUT'); }
for (const type of Object.keys(SPECS)) { // stilstaan op de startlijn: de auto moet rustig blijven staan
  const c = new Car(type, w); c.place(w.main.x[5], w.main.z[5], w.main.tx[5], w.main.tz[5]); for (let i = 0; i < 600; i++) c.step(1 / 120);
  const sp = Math.hypot(...c.v), ok = sp < 0.3 && c.u[1] > 0.95; if (!ok) bad++; console.log(type, 'rust', sp.toFixed(3), c.u[1].toFixed(3), ok ? 'ok' : 'FOUT');
}
for (const seed of [1, 2, 3]) {
  const r = new Race(w, ['buggy', 'pickup', 'kolos'][seed - 1], seed, 2); r.demo = true; const st = {}, wr = {}, wh = {}; let air = 0, maxv = 0, t = 0; const t0 = Date.now();
  while (r.finishOrder.length < 8 && r.time < 320) { r.step(1 / 120); t++; for (const c of r.cars) { maxv = Math.max(maxv, c.speed); air = Math.max(air, c.air); if (!Number.isFinite(c.p[0])) throw new Error('NaN'); for (const e of c.events) { if (e.t === 'wreck') wr[e.why] = (wr[e.why] || 0) + 1; if (e.t === 'respawn') { st[c.name] = (st[c.name] || 0) + 1; const k = (c.route === w.main ? 'm' : 'b') + Math.round(c.idx / 20) * 20; wh[k] = (wh[k] || 0) + 1; } } c.events.length = 0; } }
  const ok = r.finishOrder.length === 8; if (!ok) bad++;
  console.log('race', seed, ok ? 'ok' : 'FOUT', r.finishOrder.map((c) => `${c.name}(${c.type}) ${c.finished.toFixed(0)}`).join(' '), '| crashes', JSON.stringify(wr), 'herstarts', JSON.stringify(st), '| vmax', maxv.toFixed(1), 'lucht', air.toFixed(2), '| ms/stap', ((Date.now() - t0) / t).toFixed(3)); if (verbose) console.log(wh);
}
process.exit(bad ? 1 : 0);
