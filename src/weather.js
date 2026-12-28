// Weer dat tijdens de race opsteekt, een tijd met je mee rijdt en weer wegtrekt: een zandstorm of een orkaan. Alleen beeld en geluid; dat regen de motor koelt, staat in vehicle.js.
// De storm reist mee in de nevel (scene.fog: near = sterkte, far = afstand tot de wand), dus elk materiaal krijgt hem vanzelf.
// Een baan krijgt een zandstorm met `storm: [begin, eind]` of een orkaan met `gale: [begin, eind]` in tracks.js, als deel van de hele race. q.storm en q.gale = false zetten ze uit, ook halverwege.
import { U, gloom } from './shading.js';
import { DUST, MIST } from './effects.js';
import { swell, spoutAt } from './gale.js';
import { clamp, lerp, smooth } from './noise.js';
export const WIND = [-0.89, 0.45]; // zelfde richting als waarin stofwolken wegdrijven
export const GALE = [-15, -19]; // de orkaan blaast van zee schuin over het strand, in meters per seconde
const FAR = 620; // afstand van de wand bij het opsteken
export class Weather {
  constructor(race) { const T = race.world.track; this.race = race; this.gale = !!T.gale; this.s = T.gale || T.storm; this.shift = T.storm ? (Math.random() - 0.5) * 0.08 : 0; this.r = 0; this.told = false; this.off = [0, 0]; }
  // hoe ver de storm hoort te zijn: 0 = niets, 1 = er middenin
  want() { const { race, s } = this; return !s || race.time < 0 ? 0 : swell(s, Math.max(0, race.player.total) / race.laps - this.shift); }
  update(dt, on, scene, say) {
    const w = on ? this.want() : 0; this.r += clamp(w - this.r, -dt * (on ? 0.12 : 0.8), dt * 0.12); const r = this.r;
    this.power = smooth(0, 0.3, r); this.here = smooth(0.35, 1, r); // power = er is een wand te zien, here = je rijdt erin
    if (r > 0.02 && !this.told && w > 0) { this.told = true; say(this.gale ? 'Orkaan op komst' : 'Zandstorm op komst', 1.8); }
    U.fogNear.value = scene.fog.near = this.power * (0.93 + 0.07 * Math.sin(U.uTime.value * 0.9) * this.here); U.fogFar.value = scene.fog.far = lerp(FAR, 0, 1 - (1 - smooth(0.05, 1, r)) ** 2);
    const g = this.gale ? this.here : 0, k = 0.8 + 0.2 * Math.sin(U.uTime.value * 0.8) * Math.sin(U.uTime.value * 0.31); this.wind = [lerp(-3.4, GALE[0] * k, g), lerp(1.7, GALE[1] * k, g)]; this.off[0] += this.wind[0] * dt; this.off[1] += this.wind[1] * dt; // vlagen
    U.uGale.value.set(this.off[0], this.off[1], g); U.uSea.value.z = this.gale ? this.power : 0; gloom(this.gale ? smooth(0.05, 0.85, r) : 0, this.gale);
  }
  // hoe dicht de waterhoos bij de camera is, 0 tot 1
  near(cam) { if (!this.gale || this.power < 0.3) return 0; const [x, z] = spoutAt(this.race.world.clock); return this.power / (1 + (Math.hypot(x - cam.x, z - cam.z) / 130) ** 2); }
  // vlagen die laag over de baan jagen: zand, of in de orkaan verwaaid zeewater
  gusts(dt, parts, cam, car, rate) {
    const R = () => Math.random() - 0.5, g = this.gale, W = g ? [-0.62, -0.78] : WIND; if (this.here < 0.05 || Math.random() > dt * (g ? 26 : 20) * rate * this.here) return;
    const w = this.race.world, d = 9 + Math.random() * 38, side = R() * 34, x = cam.x + car.f[0] * d + car.x[0] * side - W[0] * 5, z = cam.z + car.f[2] * d + car.x[2] * side - W[1] * 5, v = 15 + Math.random() * 12;
    if (g) parts.add(MIST, x, w.top(x, z) + 0.3 + Math.random() * 1.6, z, W[0] * v, 2 + Math.random() * 2, W[1] * v, 0.8 + Math.random() * 0.6, 0.7, 2.6 + Math.random() * 2); else parts.add(DUST, x, w.top(x, z) + 0.3 + Math.random() * 1.2, z, W[0] * v, 0.4 + Math.random(), W[1] * v, 1.3 + Math.random(), 0.9, 3.2 + Math.random() * 2);
  }
}
