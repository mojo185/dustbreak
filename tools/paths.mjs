// Meet per zijroute hoeveel seconden elk voertuig wint (+) of verliest (-) ten opzichte van de hoofdbaan: node tools/paths.mjs [baan ...]
import { buildWorld } from '../src/world.js';
import { TRACKS } from '../src/tracks.js';
import { Race } from '../src/race.js';
import { SPECS } from '../src/vehicle.js';
const dt = 1 / 120, runs = 3, ids = process.argv.slice(2);
for (const id of ids.length ? ids : Object.keys(TRACKS)) {
  const w = buildWorld(id), rows = {}; for (const [k, B] of w.branches.entries()) { const name = B.path ? `pad bij ${Math.round(w.main.x[B.from])}, ${Math.round(w.main.z[B.from])}` : 'hoge route'; rows[name] = {}; }
  for (const type of Object.keys(SPECS)) {
    const time = { true: w.branches.map(() => []), false: w.branches.map(() => []) }, falls = w.branches.map(() => [0, 0]);
    for (let s = 1; s <= runs; s++) for (const go of [true, false]) {
      const r = new Race(w, type, s, 2), p = r.player, on = w.branches.map(() => null); r.demo = true; r.cars = [p]; p.ai.chooseRoute = () => { p.ai.go = go; }; p.ai.maybeErr = () => {}; r.time = 0;
      while (p.lap < 1 && r.time < 220) {
        r.time += dt; p.ai.drive(dt); p.step(dt); r.track(p); if (p.wrecked > p.wreckTime || p.upside > 1.6) r.respawn(p);
        w.branches.forEach((B, k) => { const t = p.total - Math.floor(p.total), a = w.main.prog[B.from] - 0.01, b = w.main.prog[B.to] + 0.012; if (p.lap === 0 && t > a && t < b) { on[k] ??= { t: r.time, bad: 0 }; for (const e of p.events) if (e.t === 'wreck') { on[k].bad = 1; falls[k][+go]++; } } else if (on[k] && !on[k].done) { on[k].done = 1; if (!on[k].bad) time[go][k].push(r.time - on[k].t); } }); p.events.length = 0;
      }
    }
    const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length; Object.keys(rows).forEach((n, k) => { rows[n][type] = `${(mean(time[false][k]) - mean(time[true][k])).toFixed(1)}${falls[k][0] + falls[k][1] ? ` (${falls[k][1]}/${falls[k][0]} stuk)` : ''}`; });
  }
  console.log(TRACKS[id].name); console.table(rows);
}
