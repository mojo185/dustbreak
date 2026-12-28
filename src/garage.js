// De garage: extra modellen per soort voertuig, welke je al hebt en waarin je rijdt. Geen beeld, zodat Node dit kan testen.
// Een model is een andere koets op hetzelfde onderstel: gewicht, motor en botsvorm zijn gelijk, dus racen met vrienden blijft eerlijk.
import { SPECS } from './vehicle.js';

// paint = eigen lak en tweede kleur, style = livrei (zie STYLE in carmodels.js, 4 = effen), seat = plek van het hoofd als die anders is dan bij het gewone model. De vormen staan in models.js.
// Volgorde niet veranderen en nieuwe achteraan: online gaat het nummer over de lijn.
const EXTRA = {
  motor: [{ id: 'sprinkhaan', name: 'Sprinkhaan', desc: 'Woestijnrally: hoge kuip, dubbele tank en navigatietoren.', paint: [0x1d4f91, 0xf2c230], style: 4 }, { id: 'wesp', name: 'Wesp', desc: 'Klassieke scrambler met ronde koplamp en hoge uitlaten.', paint: [0xe0a512, 0x191714], style: 4 }],
  quad: [{ id: 'boktor', name: 'Boktor', desc: 'Werkpaard met bagagerekken, lier en valbeugels.', paint: [0x4d5a2c, 0xd8c9a0], style: 4 }, { id: 'vuurmier', name: 'Vuurmier', desc: 'Smalle racequad met spitse neus en open schermen.', paint: [0xd1300f, 0xf4ead6], style: 1 }],
  buggy: [{ id: 'duinkever', name: 'Duinkever', desc: 'Bolle klassieker met losse schermen en een open motor achterin.', paint: [0x2f8f86, 0xf0e2c0], style: 1 }, { id: 'vogelspin', name: 'Vogelspin', desc: 'Kaal buizenframe met een grote V8 achter je rug.', paint: [0x2a2622, 0xc92d12], style: 4 }],
  super: [{ id: 'valk', name: 'Valk', desc: 'Scherpe wig uit de jaren zeventig, met lamellen en een lampenrij.', paint: [0xe8e0cc, 0x1f7a3f], style: 2 }, { id: 'sperwer', name: 'Sperwer', desc: 'Korte rallyhatch met brede schermen en een dubbele vleugel.', paint: [0xf0ead8, 0x1c4fa0], style: 3 }],
  pickup: [{ id: 'jakhals', name: 'Jakhals', desc: 'Hoekige pick-up van vroeger, vol chroom en ronde lampen.', paint: [0x8f3a1a, 0xefe2c4], style: 4 }, { id: 'dingo', name: 'Dingo', desc: 'Lange woestijnwagen met dakrek, snorkel en reservewiel achterop.', paint: [0xd9c48f, 0x3a5140], style: 4 }],
  kolos: [{ id: 'mammoet', name: 'Mammoet', desc: 'Truck met lange neus en twee pijpen als slagtanden.', paint: [0x24486e, 0xe9dcc0], style: 4, seat: [0.5, 1.68, -0.1] }, { id: 'neushoorn', name: 'Neushoorn', desc: 'Oude legertruck met huif, gepantserde ruiten en ramhoorn.', paint: [0x5b6136, 0xc9b27c], style: 4 }],
  monster: [{ id: 'grizzly', name: 'Grizzly', desc: 'Ronde bestelwagen uit de jaren vijftig op reuzenwielen.', paint: [0x6c2440, 0xf0dfb8], style: 4 }, { id: 'stier', name: 'Stier', desc: 'Lage muscle car, hoog op zijn poten, met strepen en luchthapper.', paint: [0x1f6e8c, 0xf3ead6], style: 4 }],
};
// Per soort: eerst het gewone model, dan de twee om vrij te spelen
export const MODELS = Object.fromEntries(Object.entries(SPECS).map(([type, s]) => [type, [{ id: type, name: s.name, desc: s.desc }, ...EXTRA[type]].map((m, model) => ({ ...m, type, model }))]));
export const PRIZES = Object.values(MODELS).flatMap((l) => l.slice(1));
export const modelOf = (type, model = 0) => MODELS[type][model] || MODELS[type][0];
export const cleanModel = (n) => (n === 1 || n === 2 ? n : 0);

// Balkjes op het scherm waar je een voertuig kiest, 0 tot 1. Ze komen uit de echte rijgegevens, dus ze kloppen ook als daar iets aan verandert.
export const stats = (type) => { const s = SPECS[type]; return [['Topsnelheid', (s.vmax - 40) / 11], ['Optrekken', (s.acc - 9) / 6.5], ['Modder', 1 - (s.mudDrag - 0.2) / 1.8], ['Stevigheid', (Math.log2(s.mass) - 8) / 4.4]].map(([n, v]) => [n, Math.max(0.06, Math.min(1, v))]); };

export class Garage {
  // own = vrijgespeelde modellen, fresh = nog niet bekeken, pick = gekozen model per soort
  constructor(own = [], fresh = [], pick = {}) { this.own = new Set(own); this.fresh = new Set(fresh); this.pick = pick; }
  static load(text) {
    let o; try { o = JSON.parse(text); } catch { /* leeg */ } if (!o || typeof o !== 'object') return new Garage();
    const ok = (l) => (Array.isArray(l) ? l.filter((id) => PRIZES.some((m) => m.id === id)) : []), g = new Garage(ok(o.own)); g.fresh = new Set(ok(o.fresh).filter((id) => g.own.has(id)));
    for (const type of Object.keys(MODELS)) g.choose(type, cleanModel(o.pick?.[type])); return g;
  }
  save() { return JSON.stringify({ own: [...this.own], fresh: [...this.fresh], pick: this.pick }); }
  has(m) { return !m.model || this.own.has(m.id); }
  add(m) { this.own.add(m.id); this.fresh.add(m.id); }
  model(type) { return this.pick[type] || 0; }
  choose(type, model) { const m = modelOf(type, model); if (!this.has(m)) return false; this.pick[type] = m.model; this.fresh.delete(m.id); return true; }
  get missing() { return PRIZES.filter((m) => !this.own.has(m.id)); }
}
// Tegenstanders rijden door elkaar in alle modellen. Zo zie je soms iets rijden dat je nog niet hebt.
export const botModels = (n, r = Math.random) => Array.from({ length: n }, () => Math.floor(r() * 3));
