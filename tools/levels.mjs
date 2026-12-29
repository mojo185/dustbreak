// Meet de moeilijkheidsgraden: dezelfde neutrale speler tegen makkelijke, normale en moeilijke bots, op elke baan.
// node tools/levels.mjs [races per baan] [baan, of alle] [tempo van de speler, 1 = een goede rijder]
import { buildWorld, bakeLight } from '../src/world.js';
import { Race } from '../src/race.js';
import { LEVELS } from '../src/driver.js';
import { TRACKS } from '../src/tracks.js';
const N = +process.argv[2] || 6, only = process.argv[3], tempo = +process.argv[4] || 1, dt = 1 / 120, sum = {};
for (const id of TRACKS[only] ? [only] : Object.keys(TRACKS)) {
  const w = buildWorld(id), row = {}; for (const _ of bakeLight(w));
  for (const level in LEVELS) {
    let pos = 0, lead = 0, wins = 0, wrecks = 0, field = 0, slow = 0, hits = 0;
    for (let s = 1; s <= N; s++) {
      const r = new Race(w, ['buggy', 'pickup', 'super'][s % 3], s * 7, 2); r.level = level; r.player.ai.skill *= tempo;
      while (!r.player.finished && r.time < 400) {
        if (r.time > 0) r.player.ai.drive(dt); r.step(dt);
        for (const c of r.cars) { for (const e of c.events) if (e.t === 'wreck') c.isPlayer ? hits++ : wrecks++; c.events.length = 0; }
      }
      if (!r.player.finished) slow++; const bots = r.cars.filter((c) => !c.isPlayer), len = w.main.len; pos += r.player.pos; wins += r.player.pos === 1; lead += Math.max(...bots.map((c) => (c.total - r.player.total) * len)); field += bots.reduce((t, c) => t + (c.total - r.player.total) * len, 0) / bots.length;
    }
    row[level] = { plaats: pos / N, gewonnen: wins / N, 'beste bot (m voor)': lead / N, 'veld (m voor)': field / N, 'crash per bot': wrecks / N / 7, 'crash speler': hits / N, 'niet binnen': slow };
    for (const k in row[level]) { row[level][k] = +row[level][k].toFixed(2); ((sum[level] ??= {})[k] ??= []).push(row[level][k]); }
  }
  console.log(id); console.table(row);
}
if (!TRACKS[only]) { for (const l in sum) for (const k in sum[l]) sum[l][k] = +(sum[l][k].reduce((a, b) => a + b) / sum[l][k].length).toFixed(2); console.log('gemiddeld'); console.table(sum); }
