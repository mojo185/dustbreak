// De orkaan als gegevens: wanneer hij over de baan trekt en waar de waterhoos loopt. Geen three.js, zodat Node dit ook kan testen.
// Een baan krijgt een orkaan met `gale: [begin, eind]` in tracks.js, als deel van de hele race. Beeld en geluid staan in weather.js en hurricane.js.
import { clamp, smooth } from './noise.js';
import { shore } from './coast.js';
export const RISE = 0.11; // deel van de race waarin een storm opkomt en weer wegtrekt
// Hoe ver een storm is voor wie op deel f van de race zit: 0 = niets, 1 = er middenin
export const swell = (span, f) => (span ? clamp(Math.min((f - span[0]) / RISE, (span[1] - f) / RISE)) : 0);
// Regen van de orkaan op een wagen. Volgt uit de race en niet uit de beeldinstelling, dus koelt voor iedereen gelijk
export const downpour = (world, total, laps) => smooth(0.35, 1, swell(world.track.gale, Math.max(0, total) / laps));
// De waterhoos trekt voor de kust heen en weer, altijd ruim buiten de baan. t = klok van de race, dus voor iedereen op dezelfde plek
export function spoutAt(t) { const x = 330 * Math.sin(t * 0.031 - 0.9) + 40 * Math.sin(t * 0.11); return [x, shore(x) + 125 + 38 * Math.sin(t * 0.047 + 1)]; }
