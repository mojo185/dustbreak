// Zandstorm: steekt op tijdens de race, rijdt een tijd met je mee en trekt weer weg. Alleen beeld en geluid, de wagens merken er niets van.
// De storm reist mee in de nevel (scene.fog: near = sterkte, far = afstand tot de stofwand), dus elk materiaal krijgt hem vanzelf.
// Een baan krijgt een storm met `storm: [begin, eind]` in tracks.js, als deel van de hele race. q.storm = false zet hem uit, ook halverwege.
import { U } from './shading.js';
import { DUST } from './effects.js';
import { clamp, lerp, smooth } from './noise.js';
export const WIND = [-0.89, 0.45]; // zelfde richting als waarin stofwolken wegdrijven
const FAR = 620, RISE = 0.11; // wand bij het opsteken, en deel van de race waarin hij de wagens bereikt
export class Weather {
  constructor(race) { this.race = race; this.s = race.world.track.storm; this.shift = race.world.track.storm ? (Math.random() - 0.5) * 0.08 : 0; this.r = 0; this.told = false; }
  // hoe ver de storm hoort te zijn: 0 = niets, 1 = er middenin
  want() { const { race, s } = this; if (!s || race.time < 0) return 0; const f = Math.max(0, race.player.total) / race.laps - this.shift; return clamp(Math.min((f - s[0]) / RISE, (s[1] - f) / RISE)); }
  update(dt, on, scene, say) {
    const w = on ? this.want() : 0; this.r += clamp(w - this.r, -dt * (on ? 0.12 : 0.8), dt * 0.12); const r = this.r;
    this.power = smooth(0, 0.3, r); this.here = smooth(0.35, 1, r); // power = er is een wand te zien, here = je rijdt erin
    if (r > 0.02 && !this.told && w > 0) { this.told = true; say('Zandstorm op komst', 1.8); }
    U.fogNear.value = scene.fog.near = this.power * (0.93 + 0.07 * Math.sin(U.uTime.value * 0.9) * this.here); U.fogFar.value = scene.fog.far = lerp(FAR, 0, 1 - (1 - smooth(0.05, 1, r)) ** 2);
  }
  // zandvlagen die laag over de baan jagen
  gusts(dt, parts, cam, car, rate) {
    const R = () => Math.random() - 0.5; if (this.here < 0.05 || Math.random() > dt * 20 * rate * this.here) return;
    const w = this.race.world, d = 9 + Math.random() * 38, side = R() * 34, x = cam.x + car.f[0] * d + car.x[0] * side - WIND[0] * 5, z = cam.z + car.f[2] * d + car.x[2] * side - WIND[1] * 5, v = 15 + Math.random() * 12;
    parts.add(DUST, x, w.top(x, z) + 0.3 + Math.random() * 1.2, z, WIND[0] * v, 0.4 + Math.random(), WIND[1] * v, 1.3 + Math.random(), 0.9, 3.2 + Math.random() * 2);
  }
}
