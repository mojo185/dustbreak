// Kampioenschap: acht races, punten per plaats en een stand. Geen beeld, zodat Node dit kan testen.
import { DRIVERS, CUP_BOTS } from './driver.js';

export const ROUNDS = ['ravijn', 'zout', 'jungle', 'sneeuw', 'ravijn', 'zout', 'jungle', 'sneeuw'], POINTS = [10, 8, 6, 5, 4, 3, 2, 1], CUP_LAPS = 2, ROUND_LIGHT = ['dag', 'avond', 'onweer', 'dag', 'nacht', 'onweer', 'avond', 'nacht']; // tweede keer op dezelfde baan: ander licht
const NAMES = [...DRIVERS.slice(0, CUP_BOTS).map((d) => d.name), 'Jij'];

export class Cup {
  // log = per gereden race de namen in volgorde van aankomst
  constructor(log = []) { this.log = log; }
  static load(text) { // kapotte of oude opslag telt als een nieuw kampioenschap
    try { const l = JSON.parse(text); if (Array.isArray(l) && l.length <= ROUNDS.length && l.every((o) => Array.isArray(o) && o.length === NAMES.length && NAMES.every((n) => o.includes(n)))) return new Cup(l); } catch { /* leeg */ }
    return new Cup();
  }
  save() { return JSON.stringify(this.log); }
  get round() { return this.log.length; }
  get done() { return this.round >= ROUNDS.length; }
  get track() { return ROUNDS[Math.min(this.round, ROUNDS.length - 1)]; }
  get light() { return ROUND_LIGHT[Math.min(this.round, ROUNDS.length - 1)]; }
  record(order) { if (!this.done) this.log.push(order); }
  // Stand: punten, bij gelijke stand telt de beste uitslag in de laatste race
  standings() {
    const last = this.log[this.round - 1] || NAMES;
    return NAMES.map((name) => ({ name, points: this.log.reduce((s, o) => s + POINTS[o.indexOf(name)], 0), won: this.round ? POINTS[last.indexOf(name)] : 0 })).sort((a, b) => b.points - a.points || last.indexOf(a.name) - last.indexOf(b.name));
  }
  // Startopstelling, voorste eerst: de leider start achteraan. De eerste race heeft de gewone opstelling.
  grid() { return this.round ? this.standings().map((s) => s.name).reverse() : null; }
}
