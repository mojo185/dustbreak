// Meet het gedrag van de tegenstanders in volledige races met een meerijdende, neutrale speler: node tools/rivals.mjs [aantal races] [eerste race]
import { buildWorld, bakeLight } from '../src/world.js';
import { Race } from '../src/race.js';
import { DRIVERS } from '../src/driver.js';
const w = buildWorld(); for (const _ of bakeLight(w)); const N = +process.argv[2] || 9, first = +process.argv[3] || 1, dt = 1 / 120;
const D = Object.fromEntries([...DRIVERS.map((d) => d.name), 'Jij'].map((n) => [n, { pos: 0, hoog: 0, laag: 0, ram: 0, raak: 0, opSpeler: 0, fout: 0, stuk: 0 }])), why = {}, errs = {}, bad = {}, me = {}; let passes = 0;
for (let s = first; s < first + N; s++) {
  const r = new Race(w, ['buggy', 'pickup', 'kolos'][s % 3], s * 7, 3), mem = r.cars.map(() => ({})); let lastPos = 8;
  while (r.finishOrder.length < 8 && r.time < 400) {
    if (r.time > 0 && !r.player.finished) r.player.ai.drive(dt); r.step(dt);
    if (r.player.pos !== lastPos && r.time - (r.lp || 0) > 1) { passes++; lastPos = r.player.pos; r.lp = r.time; }
    for (const c of r.cars) {
      const m = mem[c.id], a = c.ai, S = D[c.name]; if (a.target && a.target !== m.tg) { S.ram++; m.hit = false; if (a.target.isPlayer) S.opSpeler++; } if (a.target && !m.hit && r.contact(c, a.target)) { m.hit = true; S.raak++; } m.tg = a.target;
      if (a.err && a.err !== m.err) S.fout++; if (a.err) { m.last = a.err; m.lt = r.time; } m.err = a.err;
      if (c.route !== m.R) { if (c.route === w.branch) S.hoog++; m.R = c.route; } const past = c.idx > w.branch.from + 60 && c.idx < w.branch.from + 120; if (c.route === w.main && past && !m.past) S.laag++; m.past = c.route === w.main && past;
      for (const e of c.events) if (e.t === 'wreck') { S.stuk++; why[e.why] = (why[e.why] || 0) + 1; if (c.isPlayer) me[e.why] = (me[e.why] || 0) + 1; if (m.last && r.time - m.lt < 1.5) bad[m.last] = (bad[m.last] || 0) + 1; }
      c.events.length = 0;
    }
  }
  if (r.finishOrder.length < 8) console.log('niet iedereen gefinisht, race', s);
  for (const c of r.cars) D[c.name].pos += c.pos / N; for (const k in r.errs) errs[k] = (errs[k] || 0) + r.errs[k];
}
for (const n in D) for (const k in D[n]) D[n][k] = +(k === 'pos' ? D[n][k] : D[n][k] / N).toFixed(1);
console.table(D); console.log('gemiddeld per race, behalve hieronder (totaal over', N, 'races)'); console.log('total loss', why, '\nwaarvan de speler', me, '\nfouten', errs, 'met crash', bad, '\nplaatswissels speler per race', (passes / N).toFixed(1));
