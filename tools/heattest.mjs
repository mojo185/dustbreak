// Controleert de boostbalk (src/heatbar.js) zonder beeld.
import { HeatBar } from '../src/heatbar.js';
import { rng } from '../src/noise.js';
let bad = 0; const check = (name, ok, x = '') => { if (!ok) bad++; console.log('boostbalk', name, x, ok ? 'ok' : 'FOUT'); };
const make = () => new HeatBar(rng(5)), run = (b, from, to, secs, o = {}) => { for (let i = 1, n = Math.round(secs * 60); i <= n; i++) b.step(1 / 60, { heat: from + (to - from) * i / n, inWater: 0, wrecked: 0, ...o }); };
const high = (b) => { for (let y = 0; y < b.gh; y++) for (let x = 0; x < b.gw; x++) if (b.T[y * b.gw + x] > 0.15) return b.gh - y; return 0; }, count = (b, k) => b.l.filter((p) => p.k === k).length;
{ const b = make(); run(b, 0, 0, 2); check('koude motor: niets te tekenen', !b.busy); }
{ const b = make(); run(b, 0, 0.45, 2.2); const a = high(b); run(b, 0.45, 0.97, 2.6); const z = high(b); check('vlammen groeien tot hij bijna ontploft', a > 1 && z > a * 1.8, `${a} en ${z} hoog`); check('warm is niet blauw', b.cold < 0.05 && count(b, 0) === 0); check('vonken op het laatst', count(b, 2) > 3);
  run(b, 0.97, 0.7, 1.5); check('afkoelen: blauw met stoom en het vuur gaat uit', b.cold > 0.95 && count(b, 0) > 5 && count(b, 1) > 0 && high(b) === 0, `${count(b, 0)} wolkjes`);
  run(b, 0.7, 0, 5); run(b, 0, 0, 3); check('afgekoeld: weer stil', !b.busy); }
{ const a = make(), b = make(); for (const x of [a, b]) run(x, 0, 0.9, 3); run(a, 0.9, 0.8, 0.8); run(b, 0.9, 0.3, 0.8, { inWater: 1 }); check('in water spat het meer', count(b, 1) > count(a, 1) * 2, `${count(b, 1)} tegen ${count(a, 1)} druppels`); }
{ const b = make(); run(b, 0, 0.6, 3); run(b, 0.6, 0.6, 1.5, { inWater: 1, boosting: true }); check('boosten in water: vuur en stoom tegelijk', b.cold < 0.05 && b.fire > 0.2 && count(b, 0) > 5 && count(b, 1) > 5 && b.heat === 0.6, `${count(b, 0)} wolkjes`); }
{ const b = make(); run(b, 0, 0.9, 3); const n = b.l.length, t = b.t; for (let i = 0; i < 60; i++) b.step(0, { heat: 0.9 }); check('pauze staat stil', b.l.length === n && b.t === t); b.step(1 / 60, { heat: 1, wrecked: 0.1 }); check('na de klap leeg', !b.busy); }
{ const b = make(); run(b, 0, 0.95, 3); const t = performance.now(); run(b, 0.95, 0.95 + 1e-3, 10); const ms = (performance.now() - t) / 600; check('rekent snel', ms < 1, `${ms.toFixed(3)} ms per beeld`); }
process.exit(bad ? 1 : 0);
