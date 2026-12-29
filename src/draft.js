// Slipstreamen: achter een andere wagen rijd je in lucht die al meebeweegt. Je hebt minder tegenwind, dus een hogere topsnelheid en meer trek. Geen three.js, zodat Node dit ook kan testen.
// Hoe groter en sneller de wagen voor je, hoe langer en breder zijn zog. De trek bouwt in ruim een seconde op en blijft nog even hangen als je uitwijkt: precies genoeg om in te halen.
// Geldt voor iedereen gelijk, ook voor de bots en voor auto's van vrienden: elk toestel rekent het uit de plaats van de wagens uit.
import { clamp, smooth } from './noise.js';

export const DRAFT = { top: 0.075, pull: 0.12, drag: 0.6, slow: 17, fast: 30, rise: 1.2, fall: 1.6 }; // top en pull: deel extra topsnelheid en trekkracht, drag: deel van de luchtweerstand dat wegvalt, slow en fast: van welke tot welke snelheid (m/s) het zog aangroeit, rise en fall: seconden om op te bouwen en weg te zakken
const size = (s) => Math.sqrt(s.box[0] * s.box[1] * 4); // ongeveer de wortel van het frontoppervlak, in meters: motor 1, supercar 1,4, monstertruck 2,2
export const reach = (s) => 11 + size(s) * 10; // zo ver achter de bumper is er nog iets van te merken

// Hoe diep zit c in het zog van o? 0 = niet, 1 = vol
export function wake(c, o) {
  const sp = Math.hypot(o.v[0], o.v[2]); if (sp < DRAFT.slow || c.speed < DRAFT.slow || o.wrecked) return 0;
  const tx = o.v[0] / sp, tz = o.v[2] / sp, dx = o.p[0] - c.p[0], dz = o.p[2] - c.p[2], len = reach(o.spec), back = dx * tx + dz * tz - o.spec.box[2] - c.spec.box[2]; // back = lucht tussen de bumpers
  if (back < -0.5 || back > len || Math.abs(o.p[1] - c.p[1]) > 3.5 || c.f[0] * tx + c.f[2] * tz < 0.8) return 0;
  const side = Math.abs(dx * tz - dz * tx), w = o.spec.box[0] + 0.5 + back * 0.05; // het zog waaiert langzaam uit
  return smooth(DRAFT.slow, DRAFT.fast, Math.min(sp, c.speed)) * (1 - smooth(len * 0.35, len, back)) * (1 - smooth(w * 0.6, w + 0.9, side)) * clamp(0.45 + size(o.spec) * 0.35, 0, 1);
}
// Elke stap voor elke wagen: c.wake = hoe diep hij nu in een zog zit, c.lead = achter wie, c.tow = de opgebouwde trek waar vehicle.js mee rekent
export function draft(c, cars, dt) {
  let best = 0, who = null; if (!c.wrecked && !(c.ghost > 0)) for (const o of cars) { if (o === c || o.ghost > 0) continue; const k = wake(c, o); if (k > best) { best = k; who = o; } }
  c.wake = best; if (who) c.lead = who; c.tow = c.wrecked ? 0 : clamp(c.tow + clamp(best - c.tow, -dt / DRAFT.fall, dt / DRAFT.rise)); if (!c.tow) c.lead = null;
}
