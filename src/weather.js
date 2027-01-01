// Weer dat tijdens de race opsteekt, een tijd met je mee rijdt en weer wegtrekt: een zandstorm of een orkaan. Hier alleen beeld en geluid; wat de orkaan met de wagens doet, staat in gale.js en vehicle.js.
// De storm reist mee in de nevel (scene.fog: near = sterkte, far = afstand tot de wand), dus elk materiaal krijgt hem vanzelf.
// Een baan krijgt een zandstorm met `storm: [begin, eind]` of een orkaan met `gale: [begin, eind]` in tracks.js, als deel van de hele race. q.storm en q.gale = false zetten ze uit, ook halverwege; de orkaan is dan ook uit het rijden weg (Race.windy).
import { U, gloom } from './shading.js';
import { MIST } from './effects.js';
import { swell, spoutAt, gust, full, BLOWS } from './gale.js';
import { surge } from './coast.js';
import { clamp, lerp, smooth } from './noise.js';
export const WIND = [-0.89, 0.45]; // zelfde richting als waarin stofwolken wegdrijven
export const GALE = [-15, -19]; // de orkaan blaast van zee schuin over het strand, in meters per seconde
const FAR = 620; // afstand van de wand bij het opsteken
export class Weather {
  constructor(race) { const T = race.world.track; this.race = race; this.gale = !!T.gale; this.s = T.gale || T.storm; this.shift = T.storm ? (Math.random() - 0.5) * 0.08 : 0; this.r = 0; this.told = this.blew = false; this.saw = -99; this.off = [0, 0]; this.run = 0; this.speed = 0; }
  // hoe ver de storm hoort te zijn: 0 = niets, 1 = er middenin
  want() { const { race, s } = this; return !s || race.time < 0 ? 0 : swell(s, Math.max(0, race.player.total) / race.laps - this.shift); }
  update(dt, on, scene, say) {
    const W = this.race.world, w = this.gale ? W.gale : on ? this.want() : 0; if (this.gale) this.r = w; else this.r += clamp(w - this.r, -dt * (on ? 0.12 : 0.8), dt * 0.12); const r = this.r; // de orkaan hoort bij de race zelf
    this.power = smooth(0, 0.3, r); this.here = smooth(0.35, 1, r); // power = er is een wand te zien, here = je rijdt erin
    if (r > 0.02 && !this.told && w > 0) { this.told = true; say(this.gale ? 'Orkaan op komst' : 'Zandstorm op komst', 1.8); }
    U.fogNear.value = scene.fog.near = this.power * (0.93 + 0.07 * Math.sin(U.uTime.value * 0.9) * this.here); U.fogFar.value = scene.fog.far = lerp(FAR, 0, 1 - (1 - smooth(0.05, 1, r)) ** 2);
    const g = this.gale ? this.here : 0, k = 0.75 + 0.5 * (this.gust = this.gale ? gust(W.clock) : 0); this.wind = [lerp(-3.4, GALE[0] * k, g), lerp(1.7, GALE[1] * k, g)]; this.off[0] += this.wind[0] * dt; this.off[1] += this.wind[1] * dt; // vlagen
    if (!this.gale && this.here > 0) { const t = U.uTime.value; this.speed = 19 + 4 * Math.sin(t * 0.43) + 2.5 * Math.sin(t * 1.13 + 1); this.run += this.speed * dt; } // weg van het zand over de baan, zie sand.js
    U.uGale.value.set(this.off[0], this.off[1], g); U.uSea.value.z = this.gale ? this.power : 0; if (this.gale) U.uSea.value.w = surge(r); this.warn(say); gloom(this.gale ? smooth(0.05, 0.85, r) : 0, this.gale);
  }
  // Eén keer zeggen wat er gebeurt: de eerste rukwind, en de waterhoos als je op hem af rijdt
  warn(say) {
    const p = this.race.player, W = this.race.world, T = this.race.time; if (!this.gale || p.finished || p.wrecked) return; if (p.wind > 0.4 && !this.blew) { this.blew = true; say('Rukwind, stuur tegen', 1.6); }
    if (this.here < 0.9 || T - this.saw < 40) return; const [x, z] = spoutAt(W.clock, W.gale), dx = x - p.p[0], dz = z - p.p[2], d = Math.hypot(dx, dz); if (d < 190 && dx * p.f[0] + dz * p.f[2] > d * 0.7) { this.saw = T; say('Waterhoos op de baan', 1.6); }
  }
  // hoe dicht de waterhoos bij de camera is, 0 tot 1
  near(cam) { if (!this.gale || this.power < 0.3) return 0; const W = this.race.world, [x, z] = spoutAt(W.clock, W.gale); return this.power / (1 + (Math.hypot(x - cam.x, z - cam.z) / 130) ** 2); }
  // vlagen verwaaid zeewater die in de orkaan laag over de baan jagen; het zand van een zandstorm staat in sand.js
  gusts(dt, parts, cam, car, rate) {
    const R = () => Math.random() - 0.5, W = BLOWS, b = this.gust; if (!this.gale || this.here < 0.05) return; for (let n = dt * (14 + 60 * b) * rate * this.here; n > 0; n--) if (Math.random() < n) this.streak(parts, cam, car, R, W, b);
  }
  streak(parts, cam, car, R, W, b) {
    const w = this.race.world, d = 9 + Math.random() * 38, side = R() * 34, x = cam.x + car.f[0] * d + car.x[0] * side - W[0] * 5, z = cam.z + car.f[2] * d + car.x[2] * side - W[1] * 5, v = 15 + Math.random() * 12 + 14 * b; // in een rukwind jaagt het harder
    parts.add(MIST, x, w.top(x, z) + 0.3 + Math.random() * 1.6, z, W[0] * v, 2 + Math.random() * 2, W[1] * v, 0.8 + Math.random() * 0.6, 0.7, 2.6 + Math.random() * 2);
  }
}
