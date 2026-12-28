// De orkaan als gegevens: wanneer hij over de baan trekt, hoe hard hij aan een wagen rukt en waar de waterhoos loopt. Geen three.js, zodat Node dit ook kan testen.
// Een baan krijgt een orkaan met `gale: [begin, eind]` in tracks.js, als deel van de hele race. De koploper bepaalt hoe ver hij is (Race.blow), dus iedereen zit in dezelfde storm. world.gale = kracht, 0 tot 1.
// Alles volgt uit world.gale en world.clock, dus in een kamer waait het op elk toestel gelijk. Beeld en geluid staan in weather.js en hurricane.js, de hogere golven in coast.js.
import { clamp, lerp, smooth } from './noise.js';
import { shore } from './coast.js';
export const RISE = 0.11; // deel van de race waarin een storm opkomt en weer wegtrekt
// Hoe ver een storm is op deel f van de race: 0 = niets, 1 = er middenin
export const swell = (span, f) => (span ? clamp(Math.min((f - span[0]) / RISE, (span[1] - f) / RISE)) : 0);
// Van wanneer tot wanneer, bij dit aantal ronden. In een race van een ronde komt hij later en blijft hij tot na de finish, anders mis je hem op het strand
export const span = (track, laps) => (track.gale && laps === 1 ? [0.45, 1.4] : track.gale);
export const full = (gale) => smooth(0.35, 1, gale || 0); // hoe diep je erin zit: regen op de motor en rukwinden

// ---------- rukwinden ----------
export const BLOWS = [-0.62, -0.78]; // van zee schuin over het strand
const EVERY = 7.5, FORCE = [1, 0.65, 0.9, 0.5]; // seconden tussen twee rukwinden, en niet elke is even hard
export function gust(t) { const n = Math.floor(t / EVERY), p = t - n * EVERY; return FORCE[((n % 4) + 4) % 4] * smooth(0, 0.6, p) * (1 - smooth(1.8, 3, p)); }
// Achter een klif of duin sta je uit de wind
export function shelter(world, x, y, z) { let k = 0; for (const d of [14, 28]) k = Math.max(k, smooth(2.5, 7, world.height(x - BLOWS[0] * d, z - BLOWS[1] * d) - y)); return k; }
// Een lichte wagen vangt naar verhouding veel meer wind dan een zware
export const light = (mass) => clamp(Math.sqrt(1700 / mass), 0.6, 1.6);

// ---------- de waterhoos ----------
export const PULL = 46, CORE = 9; // tot hoe ver hij zuigt, en hoe dicht je moet komen om te worden opgetild
// Hij trekt voor de kust heen en weer en komt in volle storm het strand op: dan slingert hij over de baan, van de zee tot in de duinen en terug
export function spoutAt(t, gale = 0) {
  const x = 230 * Math.sin(t * 0.055 - 0.9) + 35 * Math.sin(t * 0.17), land = smooth(0.45, 0.9, gale);
  return [x, shore(x) + lerp(125 + 38 * Math.sin(t * 0.047 + 1), 52 * Math.sin(t * 0.33) - 18, land)];
}
