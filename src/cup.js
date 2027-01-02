// Kampioenschap: veertien races, elk met eigen regels, punten per plaats, een stand en prijzen. Geen beeld, zodat Node dit kan testen.
import { DRIVERS, CUP_BOTS } from './driver.js';
import { PRIZES } from './garage.js';
import { rng } from './noise.js';

// types = waarin iedereen rijdt, leeg = alles door elkaar. Tweede keer op dezelfde baan: ander licht.
export const RACES = [
  { track: 'ravijn', light: 'dag', name: 'Vrije keuze' },
  { track: 'zout', light: 'avond', name: 'Alleen supercars', types: ['super'] },
  { track: 'jungle', light: 'onweer', name: 'Alleen motoren', types: ['motor'] },
  { track: 'strand', light: 'avond', name: 'Supercars tegen rallytrucks', types: ['super', 'pickup'] },
  { track: 'sneeuw', light: 'dag', name: 'Quads tegen motoren', types: ['quad', 'motor'] },
  { track: 'nevel', light: 'dag', name: 'Supercars tegen zware trucks', types: ['super', 'kolos'] },
  { track: 'vulkaan', light: 'nacht', name: 'Supercars tegen quads', types: ['super', 'quad'] },
  { track: 'ravijn', light: 'nacht', name: 'Alleen buggy\'s', types: ['buggy'] },
  { track: 'zout', light: 'onweer', name: 'Zware trucks tegen rallytrucks', types: ['kolos', 'pickup'] },
  { track: 'jungle', light: 'avond', name: 'Alleen monstertrucks', types: ['monster'] },
  { track: 'hemel', light: 'avond', name: 'Rallytrucks tegen buggy\'s', types: ['pickup', 'buggy'] },
  { track: 'vlucht', light: 'dag', name: 'Vrije keuze, door de wolken' },
  { track: 'ketel', light: 'dag', name: 'Vrije keuze, langs het kokende meer' },
  { track: 'sneeuw', light: 'nacht', name: 'Finale, alles door elkaar' },
];
export const ROUNDS = RACES.map((r) => r.track), POINTS = [10, 8, 6, 5, 4, 3, 2, 1], CUP_LAPS = 2;
const NAMES = [...DRIVERS.slice(0, CUP_BOTS).map((d) => d.name), 'Jij'], LAST = RACES.length - 1;
// Waar je voor rijdt is niet altijd bekend. bekend: het model staat erbij en je moet winnen. raadsel: er is iets te winnen, maar niet wat.
// stil: er staat niets, en toch krijg je iets. Bij de laatste twee is een plek bij de eerste drie genoeg.
const KINDS = ['bekend', 'bekend', 'raadsel', 'raadsel', 'raadsel', 'raadsel', 'stil', 'stil', 'stil', 'raadsel', 'raadsel', 'raadsel', 'raadsel'], PLACE = { bekend: 1, raadsel: 3, stil: 3 };

export class Cup {
  // log = per gereden race de namen in volgorde van aankomst, seed = bepaalt welke prijs waar ligt
  constructor(log = [], seed = 1) { this.log = log; this.seed = seed; }
  static load(text) { // kapotte opslag telt als een nieuw kampioenschap; vroeger stond er alleen de lijst met uitslagen
    try { const o = JSON.parse(text), l = Array.isArray(o) ? o : o.log; if (Array.isArray(l) && l.length <= RACES.length && l.every((o) => Array.isArray(o) && o.length === NAMES.length && NAMES.every((n) => o.includes(n)))) return new Cup(l, Number.isFinite(o.seed) ? o.seed : 1); } catch { /* leeg */ }
    return Cup.fresh();
  }
  static fresh() { return new Cup([], (Math.random() * 1e6) | 0); }
  save() { return JSON.stringify({ seed: this.seed, log: this.log }); }
  get round() { return this.log.length; }
  get done() { return this.round >= RACES.length; }
  get race() { return RACES[Math.min(this.round, LAST)]; }
  get track() { return this.race.track; }
  get light() { return this.race.light; }
  get types() { return this.race.types || null; }
  // Voertuigen van de bots: bij een vaste soort om en om, anders ieder zijn eigen
  botTypes() { const t = this.types; return t ? DRIVERS.slice(0, CUP_BOTS).map((_, i) => t[i % t.length]) : []; }
  kind(round) { if (!round) return 'bekend'; const r = rng(this.seed * 7 + 3), l = [...KINDS]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l[round - 1]; }
  // De prijs van een race, of null als alles al in de garage staat. Eerst een model van de soort waarin je rijdt.
  prize(garage, round = this.round) {
    if (round > LAST) return null; const all = PRIZES.filter((m) => !garage.has(m)), t = RACES[round].types, own = t ? all.filter((m) => t.includes(m.type)) : all, list = own.length ? own : all; if (!list.length) return null;
    const kind = this.kind(round), r = rng(this.seed * 31 + round * 17 + 5); r(); return { kind, place: PLACE[kind], item: list[Math.floor(r() * list.length)] };
  }
  // Uitslag vastleggen. Geeft de modellen terug die je ermee verdient; de kampioen krijgt er nog een bij.
  finish(order, garage) {
    if (this.done) return []; const p = this.prize(garage), won = []; this.log.push(order);
    if (p && order.indexOf('Jij') < p.place) { garage.add(p.item); won.push(p.item); }
    if (this.done && this.standings()[0].name === 'Jij' && garage.missing.length) { const l = garage.missing, m = l[this.seed % l.length]; garage.add(m); won.push(m); }
    return won;
  }
  // Stand: punten, bij gelijke stand telt de beste uitslag in de laatste race
  standings() {
    const last = this.log[this.round - 1] || NAMES;
    return NAMES.map((name) => ({ name, points: this.log.reduce((s, o) => s + POINTS[o.indexOf(name)], 0), won: this.round ? POINTS[last.indexOf(name)] : 0 })).sort((a, b) => b.points - a.points || last.indexOf(a.name) - last.indexOf(b.name));
  }
  // Startopstelling, voorste eerst: de leider start achteraan. De eerste race heeft de gewone opstelling.
  grid() { return this.round ? this.standings().map((s) => s.name).reverse() : null; }
}
