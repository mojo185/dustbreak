// Controleert de herhaling: klopt de opname met de echte race, worden er momenten gekozen, en staat de camera steeds vrij?
import { buildWorld, bakeLight } from '../src/world.js';
import { Race } from '../src/race.js';
import { TRACKS } from '../src/tracks.js';
import { Recorder, Replay, highlights } from '../src/replay.js';
let bad = 0; const check = (name, ok, more = '') => { if (!ok) bad++; console.log(name, more, ok ? 'ok' : 'FOUT'); }, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
for (const id of Object.keys(TRACKS)) {
  const w = buildWorld(id); for (const _ of bakeLight(w)); const race = new Race(w, 'pickup', 5, 2, null, null, 11); race.demo = true; const rec = new Recorder(race), truth = []; let cost = 0, frames = 0;
  while (race.time < 200 && !race.player.finished) {
    race.step(1 / 120); race.step(1 / 120); const t = performance.now(); rec.step(null, 0.5); cost += performance.now() - t; frames++; for (const c of race.cars) c.events.length = 0; w.life.events.length = 0; // zelfde volgorde als main.js
    if (frames % 37 === 0 && race.time > 1) truth.push([race.time, race.cars.map((c) => [[...c.p], [...c.q], c.respawns])]);
  }
  let worst = 0, turn = 0, sum = 0, n = 0; for (const [t, cars] of truth) if (t < rec.end) cars.forEach(([p, q], i) => { const s = rec.at(i, t), d = dist(s.p, p); if (rec.events.some((x) => x.id === i && Math.abs(x.T - t) < 0.15)) return; worst = Math.max(worst, d); sum += d; n++; turn = Math.max(turn, 1 - Math.abs(s.q.reduce((a, v, k) => a + v * q[k], 0))); });
  check(`${id}: opname klopt`, sum / n < 0.01 && worst < 0.3 && turn < 0.004, `gemiddeld ${(sum / n * 1000).toFixed(1)} mm, hooguit ${(worst * 100).toFixed(1)} cm`);
  console.log(`  opnemen kost ${(cost / frames * 1000).toFixed(1)} microseconden per beeld, ${(rec.blocks.length * 512 * 12 * (12 + 28 + 17) / 1e6).toFixed(1)} MB`);
  const clips = highlights(rec), kinds = new Set(clips.map((c) => c.kind)); check(`${id}: momenten gekozen`, clips.length >= 3 && kinds.size === 2 && clips.every((c, i) => !i || c.from >= clips[i - 1].to), clips.map((c) => `${c.title} (${c.sub})`).join('; '));
  const old = w.life.boulders, R = new Replay(rec, clips); let seen = 0, all = 0, low = 0, near = 0, fast = 0, wrecks = 0, gone = 0, slowest = 0;
  clips.forEach((c, i) => {
    let t = performance.now(); R.load(i); slowest = Math.max(slowest, performance.now() - t); R.seek(c.from); let last = null, k = 0;
    while (!R.done) {
      R.step(R.speed() / 60); const v = R.view(1.8), p = R.race.player.p; all++; if (v.p[1] < w.top(v.p[0], v.p[2]) + 0.2) low++; if (dist(v.p, p) < 2) near++; if (last && !v.cut && dist(last, v.p) > 2.2) fast++; last = v.p; if (dist(v.p, p) > 80) gone++;
      let free = true; for (let e = 0.1; e < 0.92; e += 0.05) if (w.height(v.p[0] + (v.t[0] - v.p[0]) * e, v.p[2] + (v.t[2] - v.p[2]) * e) > v.p[1] + (v.t[1] - v.p[1]) * e + 0.1) free = false; if (free) seen++;
      for (const g of R.cars) { if (g === R.race.player && g.events.some((e) => e.t === 'wreck')) k++; g.events.length = 0; } w.life.events.length = 0;
    } if (c.kind !== 'crash' || k) wrecks++;
  });
  check(`${id}: wagen vrij in beeld`, seen / all > 0.93, `${(100 * seen / all).toFixed(1)}%`); check(`${id}: camera boven de grond, niet in de wagen en zonder sprongen`, !low && near / all < 0.02 && fast / all < 0.01 && !gone, `${low} ${near} ${fast} ${gone} van ${all}`); check(`${id}: elke crash komt terug`, wrecks === clips.length); console.log(`  camera kiezen duurt hooguit ${slowest.toFixed(0)} ms`);
  R.close(); check(`${id}: de race staat weer zoals hij was`, w.life.boulders === old);
}
process.exit(bad ? 1 : 0);
