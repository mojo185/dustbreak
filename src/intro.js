// De filmische start: laag door de canyon naar de opstelling, langs de wielen, naar het gezicht van de speler. Daarna neemt de gewone camera het over voor het aftellen.
import { clamp, lerp } from './noise.js';

const SHOTS = [3.4, 2.7, 2.3]; // duur per shot in seconden
export const COUNT = 3.6, INTRO = SHOTS.reduce((a, b) => a + b) + COUNT; // aftellen, en het hele begin
const ease = (t) => t * t * (3 - 2 * t);
export class Intro {
  constructor(race) { this.race = race; this.R = race.world.main; this.shot = -1; this.idx = this.R.at(-20); this.done = false; }
  // punt langs de baan: s meter voorbij de startlijn, l meter naar links, h boven de grond
  at(s, l, h) {
    const { R } = this, f = s / R.step, i = Math.floor(f), k = f - i, a = R.at(i), b = R.at(i + 1), x = lerp(R.x[a], R.x[b], k) + lerp(R.tz[a], R.tz[b], k) * l, z = lerp(R.z[a], R.z[b], k) - lerp(R.tx[a], R.tx[b], k) * l; return [x, this.race.world.top(x, z) + h, z];
  }
  // Geeft camerapositie, kijkpunt en beeldhoek, of null als het aftellen begint.
  view(aspect) {
    let t = this.race.time + INTRO, n = 0; while (n < SHOTS.length && t >= SHOTS[n]) t -= SHOTS[n++]; const cut = n !== this.shot; this.shot = n; if (n >= SHOTS.length) { this.done = true; return null; }
    const k = t / SHOTS[n], c = this.race.player, tall = aspect < 0.9 ? 1.3 : 1; let v;
    if (n === 0) { const e = 1 - (1 - k) ** 2.2, s = lerp(-128, -47, e); v = { p: this.at(s, lerp(-3.5, 0.6, ease(k)), lerp(6.0, 2.3, e)), t: this.at(s + 42, 0, lerp(3.0, 1.7, e)), fov: lerp(58, 40, e), s, roll: lerp(-0.10, 0, e) }; }
    else if (n === 1) { const s = lerp(-37, -12, k), l = 7.4; v = { p: this.at(s, l, lerp(0.55, 0.85, k)), t: this.at(s + 6.5, 1.2, 1.0), fov: 40, s, roll: 0.03 }; }
    else { const r = c.spec, seat = { motor: [0, 1.15, 0.1], buggy: [0, 0.72, -0.1], pickup: [0.36, 1.0, -0.25], kolos: [0.5, 1.68, 1.45] }[c.type], d = lerp(2.9, 2.35, ease(k)) * (c.type === 'kolos' ? 1.25 : 1), [a0, a1, up] = { motor: [0.75, 0.45, 0.1], buggy: [0.20, 0.02, 0.22], pickup: [0.10, -0.12, 0.30], kolos: [0.32, 0.12, 0.12] }[c.type], a = lerp(a0, a1, k), P = (x, y, z) => [0, 1, 2].map((i) => c.p[i] + c.x[i] * x + c.u[i] * y + c.f[i] * z); v = { p: P(seat[0] + Math.sin(a) * d, seat[1] + up, seat[2] + Math.cos(a) * d), t: P(seat[0] - 0.08, seat[1] - 0.06, seat[2]), fov: 34, s: -((8 + 27) / 2), look: k < 0.62 ? [a * 0.95, 0.02] : [0, k < 0.75 ? 0.16 : -0.02], near: true }; }
    v.fov = Math.min(80, v.fov * tall); v.cut = cut; v.n = n; this.idx = this.R.at(Math.round(v.s / this.R.step)); v.route = this.R; v.idx = this.idx; v.dist = 0; v.p[1] = Math.max(v.p[1], this.race.world.top(v.p[0], v.p[2]) + 0.4); v.fade = clamp(t / 0.35); return v;
  }
}
