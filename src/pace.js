// Tempobewaker: houdt het aantal beelden per seconde op peil. Loopt het spel te traag, dan gaat het 3D-beeld stap voor stap naar een lagere resolutie,
// en als laatste gaan de zwaarste effecten uit. Is er weer ruimte, dan komt alles terug.
export const LEVELS = [{ k: 1, fx: 1 }, { k: 0.85, fx: 1 }, { k: 0.7, fx: 1 }, { k: 0.55, fx: 1 }, { k: 0.55, fx: 0.5 }];
const WAIT = 50, CALM = 15000, HOLD = 60000; // beelden tussen twee ingrepen, rust na een stap terug (ms), rust als ingrijpen niets hielp (ms)
export class Pace {
  constructor() { this.reset(); }
  reset() { this.i = 0; this.ft = 0; this.n = 0; this.good = 0; this.calm = 0; this.wait = CALM; this.up = -1e9; this.from = null; this.hold = HOLD; }
  get level() { return LEVELS[this.i]; }
  // Verder verlagen heeft geen zin of kost te veel beeld: dan mag het ritme een tik lager
  stuck(t) { return this.i >= 2 || t < this.calm; }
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

// Ritme: een beeld kan alleen op een tik van het scherm verschijnen. Haalt het spel het tempo van het scherm net niet, dan duurt het ene beeld een tik en het andere twee,
// en dat zie je als schokken, ook al is het gemiddelde hoog. Daarom krijgt elk beeld evenveel tikken: op een scherm van 120 Hz dus 120, 60 of 40 beelden per seconde.
const PROBE = 45, SCREENS = [60, 75, 90, 120, 144, 165, 240].map((hz) => 1000 / hz); // beelden per meting, en de tikken van gangbare schermen in ms
export class Rhythm {
  constructor() { this.tick = 1000 / 60; this.seen = []; this.reset(); }
  reset() { this.n = 1; this.sum = this.k = 0; this.wait = 20000; this.since = this.up = null; this.at = 0; this.prev = 0; }
  // gewenst tempo voor de tempobewaker. Boven de 60 grijpt die niet in: dan is een tik lager beter dan een minder scherp beeld
  get goal() { const f = 1000 / (this.tick * this.n); return f > 75 ? 0 : f; }
  // De browser vertelt niet hoe snel het scherm is, en onder druk slaat hij tikken over. Elke tussentijd is wel een heel aantal tikken: neem het traagste scherm waarbij dat klopt.
  learn(l) {
    const T = SCREENS.find((s) => l.filter((d) => Math.abs(d - Math.round(d / s) * s) < s * 0.12).length > l.length * 0.85); if (!T || T === this.tick) return;
    this.n = Math.max(1, Math.round((this.n * this.tick) / T)); this.tick = T; this.sum = this.k = 0;
  }
  // Bij elke tik van het scherm: true = deze tik niets tekenen
  skip(t) {
    const d = t - this.prev; this.prev = t; if (d > 3 && d < 60 && this.seen.push(d) >= 40) { this.learn(this.seen); this.seen.length = 0; }
    if (this.n > 1 && t - this.at < (this.n - 0.35) * this.tick) return true; this.at = t; return false;
  }
  // raw = duur van het vorige beeld, stuck = een lagere resolutie helpt niet verder, lowered = de resolutie staat nu lager dan gekozen
  step(raw, t, stuck, lowered) {
    if (raw > 200) return; this.sum += raw; if (++this.k < PROBE) return; const mean = this.sum / this.k, now = this.n * this.tick, next = now + this.tick; this.sum = this.k = 0; this.since ??= t;
    if (mean > now * 1.12) {
      if (next > (stuck ? 25.5 : 17.5)) return; // op 60 beelden per seconde eerst de resolutie, dan pas 40
      if (this.up !== null && t - this.up < 5000) this.wait = Math.min(300000, this.wait * 2); this.n++; this.since = t; // het hogere tempo was te hoog gegrepen: volgende keer langer wachten
    } else if (this.n > 1 && !lowered && t - this.since > this.wait) { this.n--; this.up = this.since = t; }
  }
}
