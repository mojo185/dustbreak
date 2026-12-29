// Controleert het slipstreamen (src/draft.js) op een vlakke proefbaan, zonder beeld.
import { Car, SPECS } from '../src/vehicle.js';
import { DRAFT, draft, reach, wake } from '../src/draft.js';
let bad = 0; const check = (name, ok, x = '') => { if (!ok) bad++; console.log('slipstream', name, x, ok ? 'ok' : 'FOUT'); };
const flat = { height: () => 0, normal: (x, z, n) => { n[0] = 0; n[1] = 1; n[2] = 0; }, mudAt: () => 0, rocksNear: () => [] }, T = Object.keys(SPECS), dt = 1 / 120;
const car = (type, x, z, v) => { const c = new Car(type, flat); c.place(x, z, 0, 1); c.v = [0, 0, v]; c.speed = v; return c; };
// at: zo diep zit een wagen in het zog, bij deze afstand tussen de bumpers en zoveel meter opzij
const at = (me, him, gap, side = 0, v = 40) => wake(car(me, side, 0, v), car(him, 0, gap + SPECS[me].box[2] + SPECS[him].box[2], v));
// top: snelheid na een lang recht stuk, met of zonder voorligger op vaste afstand
const top = (type, him) => { const c = car(type, 0, 0, 38), o = car(him || type, 0, 0, 38); for (let i = 0; i < 1500; i++) { o.p = [c.p[0], c.p[1], c.p[2] + c.spec.box[2] + o.spec.box[2] + 6]; o.v = [0, 0, c.speed]; c.input.gas = 1; draft(c, him ? [c, o] : [c], dt); c.step(dt); } return c.speed; };
check('vlak erachter werkt voor elke soort', T.every((a) => T.every((b) => at(a, b, 4) > 0.5)));
check('ernaast, ervoor en ver weg werkt niet', T.every((a) => T.every((b) => at(a, b, 4, SPECS[b].box[0] + 2.2) === 0 && at(a, b, -14) === 0 && at(a, b, reach(SPECS[b]) + 1) === 0)));
check('langzaam rijden geeft geen trek', at('pickup', 'pickup', 4, 0, 15) === 0); check('een truck geeft meer en verder trek dan een motor', at('pickup', 'monster', 14) > at('pickup', 'motor', 14) + 0.3);
{ const g = T.map((t) => [t, top(t), top(t, 'pickup')]); check('elke soort rijdt er harder door, maar niet overdreven', g.every(([, a, b]) => b / a > 1.03 && b / a < 1.1), g.map(([t, a, b]) => `${t} ${(a * 3.6).toFixed(0)}-${(b * 3.6).toFixed(0)}`).join(', ')); }
{ // opbouwen, uitwijken en inhalen
  const c = car('pickup', 0, 0, 40), o = car('pickup', 0, 9, 40); let full = 0, gone = 0; for (let i = 1; !full && i < 600; i++) { draft(c, [c, o], dt); if (c.tow > 0.95) full = i * dt; } const who = c.lead; c.p[0] = 6; for (let i = 1; !gone && i < 600; i++) { draft(c, [c, o], dt); if (!c.tow) gone = i * dt; }
  check('bouwt op en zakt na het uitwijken langzaam weg', full > 0.8 && full < 1.6 && gone > 1.2 && gone < 2 && who === o && c.lead === null, `${full.toFixed(1)} s op, ${gone.toFixed(1)} s na`); }
{ const c = car('pickup', 0, 0, 40), o = car('pickup', 0, 9, 40); o.wrecked = 1; draft(c, [c, o], dt); check('een wrak geeft geen trek', c.tow === 0); o.wrecked = 0; for (let i = 0; i < 200; i++) draft(c, [c, o], dt); c.place(0, 0, 0, 1); check('na een herstart weer bij nul', c.tow === 0 && c.lead === null && DRAFT.top < 0.24); }
process.exit(bad ? 1 : 0);
