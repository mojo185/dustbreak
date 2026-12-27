// Tempobewaker: houdt het aantal beelden per seconde op peil. Loopt het spel te traag, dan gaat het 3D-beeld stap voor stap naar een lagere resolutie,
// en als laatste gaan de zwaarste effecten uit. Is er weer ruimte, dan komt alles terug.
export const LEVELS = [{ k: 1, fx: 1 }, { k: 0.85, fx: 1 }, { k: 0.7, fx: 1 }, { k: 0.55, fx: 1 }, { k: 0.55, fx: 0.5 }];
const WAIT = 50, CALM = 15000, HOLD = 60000; // beelden tussen twee ingrepen, rust na een stap terug (ms), rust als ingrijpen niets hielp (ms)
export class Pace {
  constructor() { this.reset(); }
  reset() { this.i = 0; this.ft = 0; this.n = 0; this.good = 0; this.calm = 0; this.wait = CALM; this.up = -1e9; this.from = null; this.hold = HOLD; }
  get level() { return LEVELS[this.i]; }
  // raw = duur van het vorige beeld en t = nu, beide in ms. goal = gewenst aantal beelden per seconde, 0 = zo veel als kan. Geeft true als het niveau verandert.
  step(raw, t, goal) {
    if (raw > 200) return false; this.ft += (raw - this.ft) * (this.ft ? 0.06 : 1); if (++this.n < WAIT) return false;
    const slow = goal ? 1120 / goal : 20.5, fast = goal ? 1040 / goal : 17.4, last = LEVELS.length - 1, was = this.i;
    if (this.ft > slow) {
      this.good = 0; if (t < this.calm && this.from === null) return false;
      if (this.i < last) {
        if (this.from === null) this.from = { i: this.i, ft: this.ft }; const early = t - this.up < 10000; if (early) this.wait = Math.min(600000, this.wait * 2); // terugschakelen was te vroeg: een stap terug, en volgende keer langer wachten
        this.i = !early && this.ft > slow * 1.55 ? Math.max(this.i + 1, 3) : this.i + 1; this.lower = t;
      } else if (this.from && this.ft > this.from.ft * 0.93) { // lager zetten hielp niet: de rem zit elders (scherm of processor), dus liever het mooie beeld terug
        this.i = this.from.i; this.from = null; this.calm = t + this.hold; this.hold *= 2;
      }
    } else { this.from = null; if (this.ft < fast && this.i > 0 && t - (this.lower ?? -1e9) > this.wait && ++this.good > 400) { this.i--; this.up = t; this.good = 0; } }
    if (this.i !== was) { this.n = 0; return true; } return false;
  }
}
