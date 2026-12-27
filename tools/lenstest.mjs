// Controleert de spatten op de cameralens (src/drops.js) zonder beeld.
import { Drops, MAX, MUD, WET, thrown } from '../src/drops.js';
import { rng } from '../src/noise.js';
let bad = 0; const check = (name, ok, x = '') => { if (!ok) bad++; console.log('lens', name, x, ok ? 'ok' : 'FOUT'); };
const make = (w = 1920, h = 1080) => { const d = new Drops(rng(5)); d.size(w, h); return d; }, run = (d, secs, o = {}) => { for (let i = 0; i < secs * 60; i++) d.step(1 / 60, o); };
{ const d = make(); let top = 0, most = 0; for (let i = 0; i < 60 * 60; i++) { d.step(1 / 60, { mud: 22, speed: 30 }); top = Math.max(top, d.cover); most = Math.max(most, d.l.length); } check('een minuut door de modder houdt de baan zichtbaar', top > 0.03 && top < 0.16, `hooguit ${(top * 100).toFixed(1)}% bedekt, ${most} spatten`); run(d, 16); check('daarna wordt de lens weer schoon', d.l.length === 0, `${d.l.length} over`); }
{ const d = make(); for (let i = 0; i < 30 * 60; i++) d.step(1 / 60, { mud: 22, wet: 45 }); check('nooit meer spatten dan er passen', d.l.length <= MAX); check('alles blijft een getal', d.l.every((o) => [o.x, o.y, o.r, o.len, o.a].every(Number.isFinite))); }
{ const d = make(); d.add(WET, 0.025, 0.9, 0.9); d.add(MUD, 0.04, 0.4, 0.9); const [w, m] = d.l; run(d, 1); check('grote druppels zakken, water sneller dan modder', w.y < m.y && m.y < 0.9, `${w.y.toFixed(2)} en ${m.y.toFixed(2)}`); }
{ const a = make(), b = make(); for (const d of [a, b]) d.burst(MUD, 20); run(a, 1); run(b, 1, { wet: 30 }); check('water spoelt modder weg', b.cover < a.cover * 0.6, `${a.cover.toFixed(3)} tegen ${b.cover.toFixed(3)}`); }
{ const a = make(); run(a, 5, { mud: 22, wet: 45, level: 0 }); check('uit is uit', a.l.length === 0); }
{ const d = make(); d.burst(WET, 9); d.size(1080, 1920); check('telefoon draaien', d.l.every((o) => o.x <= d.W + 0.2 && o.y <= d.H + 0.2)); }
{ const car = { p: [0, 0, 0], f: [0, 0, 1], speed: 30, inMud: 1, inWater: 0, wrecked: 0 }, back = thrown([car], { x: 0, y: 1.7, z: -6 })[0], front = thrown([car], { x: 0, y: 1.7, z: 6 })[0]; check('achter een wagen krijg je het meest', back > front && front > 0 && thrown([car], { x: 0, y: 1, z: -40 })[0] === 0 && thrown([{ ...car, speed: 3 }], { x: 0, y: 1, z: -6 })[0] === 0); }
process.exit(bad ? 1 : 0);
