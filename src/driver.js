// Het brein van de tegenstanders: karakter, routekeuze, baanpositie, rammen, verdedigen en fouten maken. Geen three.js.
import { clamp, lerp } from './noise.js';
import { bikeSteer } from './vehicle.js';
import { reach } from './draft.js';
import { PULL, spoutAt } from './gale.js';

// skill = tempo, ram = agressie, fout = foutgevoeligheid, hoog = voorkeur voor de hoge route, blok = verdedigen,
// wrok = hoe lang hij een klap onthoudt, lef = tot welke motorhitte hij durft te boosten, lijn = vaste voorkeur in de baan (+ = links), zuig = hoe graag hij in iemands slipstream kruipt
export const MAX_RACERS = 12, CUP_BOTS = 7; // hoogstens zoveel auto's op de baan, en het vaste veld van het kampioenschap
export const DRIVERS = [
  { name: 'Vosberg', aard: 'Waaghals', type: 'motor', skill: 0.985, ram: 0.15, fout: 1.7, hoog: 0.85, blok: 0.1, wrok: 0.5, lef: 0.92, lijn: 2.5, zuig: 0.7 },
  { name: 'Ramos', aard: 'Vechtjas', type: 'pickup', skill: 0.955, ram: 0.8, fout: 1.0, hoog: 0.4, blok: 0.3, wrok: 1.0, lef: 0.85, lijn: -1.5, zuig: 0.5 },
  { name: 'Okoye', aard: 'Sloper', type: 'monster', skill: 0.955, ram: 0.6, fout: 0.8, hoog: 0.1, blok: 0.5, wrok: 0.7, lef: 0.8, lijn: 0.5, zuig: 0.2 },
  { name: 'Lindqvist', aard: 'Koel en foutloos', type: 'quad', skill: 0.99, ram: 0.05, fout: 0.4, hoog: 0.65, blok: 0.2, wrok: 0.2, lef: 0.72, lijn: 0, zuig: 0.8 },
  { name: 'Tanaka', aard: 'Tacticus', type: 'super', skill: 0.99, ram: 0.3, fout: 0.5, hoog: 0.35, blok: 0.8, wrok: 0.4, lef: 0.78, lijn: 1.5, zuig: 1 },
  { name: 'Dubois', aard: 'Heethoofd', type: 'buggy', skill: 0.985, ram: 0.45, fout: 1.4, hoog: 0.55, blok: 0.2, wrok: 1.6, lef: 0.88, lijn: -2.5, zuig: 0.5 },
  { name: 'Kowalski', aard: 'De muur', type: 'kolos', skill: 0.965, ram: 0.35, fout: 0.6, hoog: 0.15, blok: 1.0, wrok: 0.6, lef: 0.75, lijn: -0.5, zuig: 0.2 },
  // invallers: rijden mee als je meer dan zeven bots kiest
  { name: 'Moretti', aard: 'Showman', type: 'super', skill: 0.98, ram: 0.2, fout: 0.9, hoog: 0.6, blok: 0.5, wrok: 0.8, lef: 0.9, lijn: 2, zuig: 0.4 },
  { name: 'Haddad', aard: 'Routinier', type: 'pickup', skill: 0.97, ram: 0.4, fout: 0.5, hoog: 0.5, blok: 0.6, wrok: 0.5, lef: 0.8, lijn: 1, zuig: 0.8 },
  { name: 'Novak', aard: 'Springer', type: 'buggy', skill: 0.975, ram: 0.25, fout: 1.2, hoog: 0.7, blok: 0.2, wrok: 0.9, lef: 0.85, lijn: -2, zuig: 0.5 },
  { name: 'Eriksen', aard: 'Schaduw', type: 'motor', skill: 0.975, ram: 0.05, fout: 1.0, hoog: 0.75, blok: 0.1, wrok: 0.3, lef: 0.8, lijn: 0.5, zuig: 1 },
];
const NEUTRAL = { skill: 0.98, ram: 0, fout: 0.6, hoog: 0.4, blok: 0, wrok: 0, lef: 0.8, lijn: 0, zuig: 0.5 }; // rijdt de auto van de speler na de finish

// Hoe goed de bots rijden. Normaal is de maat, de andere twee schuiven daaromheen. Rijdgedrag van de wagens zelf blijft gelijk.
// tempo = snelheid door bochten, kracht = topsnelheid en trekkracht, fout, ram en boost = hoe vaak, plek = waar het veld rond de speler hangt (m, + = voor hem),
// trek = hoe hard ze bijkomen als ze achterliggen, wacht = hoever ze inhouden als ze ver voor liggen
export const LEVELS = {
  makkelijk: { label: 'Makkelijk', tempo: 0.95, kracht: 0.98, fout: 1.5, ram: 0.4, boost: 0.6, plek: -25, trek: 1.07, wacht: 0.82 },
  normaal: { label: 'Normaal', tempo: 1, kracht: 1, fout: 1, ram: 1, boost: 1, plek: 0, trek: 1.09, wacht: 0.86 },
  moeilijk: { label: 'Moeilijk', tempo: 1.02, kracht: 1.035, fout: 0.5, ram: 1.4, boost: 1.6, plek: 45, trek: 1.1, wacht: 0.92 },
};
export const cleanLevel = (k) => (typeof k === 'string' && Object.hasOwn(LEVELS, k) ? k : 'normaal');

const LANES = 9, THINK = 0.12, RAM_TIME = 2.4, RAM_REST = 11;

export class Driver {
  constructor(car, persona, race) {
    this.c = car; this.d = persona || NEUTRAL; this.race = race; this.r = race.r;
    this.skill = this.d.skill + (this.r() - 0.5) * 0.02;
    this.next = null; this.go = false; /* de eerstvolgende zijroute, en of hij die neemt */ this.t = this.r() * 9; this.think = this.r() * THINK;
    this.plan = car.lat || 0; this.lane = this.plan; this.stuck = 0; this.boost = 0;
    this.grudge = new Map(); this.target = null; this.ram = 0; this.rest = 6 + this.r() * 6; this.pressure = 0;
    this.err = null; this.errT = 0; this.tail = null; this.full = false; // tail = in wiens zog we rijden, full = trek genoeg, nu inhalen
  }
  get level() { return LEVELS[this.c.human ? 'normaal' : this.race.level]; } // een mens die na de finish uitrijdt, rijdt altijd gewoon
  // Na een herstart: rustig beginnen, maar de wrok blijft
  reset() { this.stuck = 0; this.boost = 0; this.err = null; this.tail = null; this.full = false; this.stopRam(); this.plan = this.lane = this.c.lat || 0; }
  hitBy(o, force) { if (force > 2.5 && this.d.wrok) this.grudge.set(o, Math.min(1.5, (this.grudge.get(o) || 0) + this.d.wrok * force * 0.05)); }
  wreckedBy(o) { if (this.d.wrok) this.grudge.set(o, 1.5 * Math.min(1, this.d.wrok)); }

  // Zijroute of rechtdoor door de modder? Licht spul zoekt droge grond, zware trucks ploegen er liever breeduit doorheen,
  // en een hete motor wil juist naar de modder en het water beneden.
  chooseRoute(B) {
    const { c, race } = this, dry = clamp((c.spec.mudDrag - 0.5) / 0.9); let p = B.path ? 0.06 + 0.88 * dry : this.d.hoog + (dry - 0.5) * 0.4;
    if (c.heat > 0.5) p -= B.path ? 0.2 : 0.35;
    if (c.damage > 0.5 && !B.path) p -= 0.15; // hoog zijn de sprongen zwaarder
    if (B === race.world.branch && race.world.gap) p = 0.12 + (1 - this.d.lef) * 0.7 + (c.damage > 0.5 ? 0.5 : 0); // springen is sneller, eromheen is veilig
    const crowd = race.cars.filter((o) => o !== c && o.total > c.total && o.total - c.total < 0.03).length;
    p += (p < 0.5 ? 1 : -1) * Math.min(0.2, crowd * 0.05); // drukte voor je: neem liever de andere weg
    this.go = this.r() < clamp(p, 0.04, 0.96);
  }

  // Kies de vrijste strook, zo'n acht keer per seconde. conv(k) geeft het punt k stappen verderop.
  chooseLane(conv, want, lim, step) {
    const { c, race } = this, half = c.spec.box[0], spots = [];
    for (const d of [10, 18, 27, 37]) spots.push([conv(Math.round(d / step)), d]);
    const near = [];
    for (const o of race.cars) {
      if (o === c || o === this.target || o === this.tail || o.route !== c.route) continue;
      const dx = o.p[0] - c.p[0], dz = o.p[2] - c.p[2], fw = dx * c.f[0] + dz * c.f[2], closing = c.speed - o.speed;
      if (fw > -4 && fw < 6 + Math.max(10, closing * 2.2) && (closing > -1 || fw < 6)) near.push([o.lat, (o.wrecked ? 9 : 5) * (1 - Math.max(0, fw) / 70), half + o.spec.box[0] + 0.7]);
    }
    // schans met een scheve schouder: daar kun je omrollen, alleen waaghalzen trekken zich er weinig van aan
    const [J, ji] = conv(0), ramp = race.world.jumps.find((q) => { if (!q.side || q.R !== J) return false; const a = J.closed ? (q.i - ji + J.n) % J.n : q.i - ji; return a >= 0 && a * step < 60; });
    // orkaan: waar is de waterhoos als ik daar ben? En liever niet door het diepste water
    const storm = race.world.gale > 0.4 ? [15, 35, 60, 90].map((d) => [conv(Math.round(d / step)), spoutAt(race.world.clock + d / Math.max(12, c.speed), race.world.gale)]) : null;
    const cargo = race.world.life?.cargo?.live ? [50, 66, 84, 104].map((d) => [conv(Math.round(d / step)), d]) : null; // containers en boten op het strand zijn groot en je komt er hard aan: verder vooruit kijken
    const hot = race.world.geysers ? [14, 24, 36, 50, 66].map((d) => [conv(Math.round(d / step)), d, race.world.clock + d / Math.max(12, c.speed)]) : null; // spuit daar een geiser als ik er ben?
    let best = this.plan, bc = 1e9;
    for (let i = 0; i < LANES; i++) {
      const lane = lerp(-lim, lim, i / (LANES - 1)); let cost = Math.abs(lane - want) * 0.45 + Math.abs(lane - this.plan) * 0.3;
      if (ramp && -lane * ramp.side > ramp.R.w[ramp.i] * ramp.from - half) cost += Math.max(0.5, 7 - this.d.fout * 3.8);
      for (const [lat, w, wide] of near) { const g = Math.abs(lane - lat); if (g < wide) cost += w * (1.3 - g / wide); }
      for (const [[Q, j], d] of spots) {
        const x = Q.x[j] + Q.tz[j] * lane, z = Q.z[j] - Q.tx[j] * lane;
        for (const s of race.world.rocksNear(x, z)) if (!(Q.dek && s.y < Q.y[j] - 1.5) && Math.hypot(s.x - x, s.z - z) < s.r + half + 0.5) cost += (s.r < 0.7 ? 1.5 : 7) * (1 - d / 60);
        const loose = race.world.life?.near(x, z, half + 0.7); if (loose) cost += (loose < 0.7 ? 1.5 : 8) * (1 - d / 60);
      }
      if (cargo) for (const [[Q, j], d] of cargo) if (race.world.life.cargo.near(Q.x[j] + Q.tz[j] * lane, Q.z[j] - Q.tx[j] * lane, half + 0.9)) cost += 9 * (1 - d / 150);
      if (hot) for (const [[Q, j], d, t] of hot) if (race.world.geysers.risk(Q.x[j] + Q.tz[j] * lane, Q.z[j] - Q.tx[j] * lane, half + 0.8, t)) cost += 8 * (1 - d / 90);
      if (storm) for (const [[Q, j], [sx, sz]] of storm) { const x = Q.x[j] + Q.tz[j] * lane, z = Q.z[j] - Q.tx[j] * lane; cost += 14 * Math.max(0, 1 - Math.hypot(x - sx, z - sz) / (PULL * 0.7)) + Math.min(2, race.world.waterAt(x, z) * 5); }
      if (cost < bc) { bc = cost; best = lane; }
    }
    this.plan = best;
  }

  // In iemands zog kruipen op een snel stuk, en uitwijken zodra de trek is opgebouwd of de bumper te dichtbij komt
  pickTail(vt) {
    const { c, race } = this, was = this.tail; this.tail = null; if (c.tow > 0.85) this.full = true; else if (c.tow < 0.3) this.full = false;
    if (this.full || this.target || vt < 38 || c.speed < 24 || c.damage > 0.6) return; let bd = 1e9;
    for (const o of race.cars) {
      if (o === c || o.wrecked || o.ghost > 0 || o.route !== c.route || o.speed < 22) continue;
      const dx = o.p[0] - c.p[0], dz = o.p[2] - c.p[2], fw = dx * c.f[0] + dz * c.f[2] - c.spec.box[2] - o.spec.box[2], sd = Math.abs(dx * c.x[0] + dz * c.x[2]);
      if (fw < 5 + Math.max(0, c.speed - o.speed) * 1.3 || fw > reach(o.spec) * 0.8 || sd > (o === was ? 6 : 1 + this.d.zuig * 4)) continue;
      if (fw < bd) { bd = fw; this.tail = o; }
    }
  }

  // Wie gaan we rammen? Agressie, wrok en gewicht tellen mee. De speler krijgt er hooguit een tegelijk achter zich aan.
  pickTarget() {
    const { c, d, race } = this; if (race.time < 7 || c.finished || c.damage > 0.6 || c.air > 0) return;
    let best = null, bs = 0.35;
    for (const o of race.cars) {
      if (o === c || o.wrecked || o.ghost > 0 || o.finished || o.route !== c.route) continue;
      if (o.human && (race.hunter || race.time < race.truce)) continue;
      const dx = o.p[0] - c.p[0], dz = o.p[2] - c.p[2], fw = dx * c.f[0] + dz * c.f[2], sd = Math.abs(dx * c.x[0] + dz * c.x[2]);
      if (fw < -2.5 || fw > 15 || sd > 7 || c.speed < o.speed - 3) continue;
      const s = d.ram * 0.6 + (this.grudge.get(o) || 0) * 0.6 + clamp(Math.log2(c.spec.mass / o.spec.mass), -2, 2) * 0.15 + (o.human ? 0.12 : 0) - fw * 0.01 - c.damage * 0.3;
      if (s > bs) { bs = s; best = o; }
    }
    if (!best || this.r() > bs * 0.35 * this.level.ram) return;
    this.target = best; this.ram = RAM_TIME; race.rams++;
    if (best.human) { race.hunter = c; if (best.isPlayer) race.news = { who: c.name, revenge: (this.grudge.get(best) || 0) > 0.5 }; }
  }
  stopRam() {
    const { race, c } = this; if (!this.target) return;
    if (race.hunter === c) { race.hunter = null; race.truce = race.time + 5; }
    this.grudge.set(this.target, (this.grudge.get(this.target) || 0) * 0.35); this.target = null; this.ram = 0; this.rest = RAM_REST * (1.2 - this.d.ram * 0.4) * (0.7 + this.r() * 0.6);
  }

  // Fouten: vaker bij een onrustig karakter en als er iemand op de bumper zit
  maybeErr(dt, vt) {
    if (this.err) { if ((this.errT -= dt) <= 0) this.err = null; return; }
    const { c, race } = this; if (race.time < 6 || c.ground < 3 || c.ghost > 0 || this.target) return;
    if (this.r() > dt * 0.012 * this.d.fout * this.level.fout * (1 + 1.5 * this.pressure)) return;
    const corner = vt < c.speed + 4 && vt < 34, x = this.r();
    if (corner) { this.err = x < 0.4 ? 'laat' : x < 0.75 ? 'wijd' : 'slip'; this.errT = { laat: 1.1, wijd: 1.3, slip: 0.45 }[this.err]; }
    else if (x < 0.22 && c.heat > 0.3) { this.err = 'heet'; this.errT = 4; } // blijft te lang op de boost staan
    else { this.err = 'zwieber'; this.errT = 0.8; this.swing = this.r() < 0.5 ? 1 : -1; }
    race.errs[this.err] = (race.errs[this.err] || 0) + 1;
  }

  drive(dt) {
    const { c, d, race, level: L } = this, inp = c.input, { main, branches } = race.world; this.t += dt;
    let R = c.route, base = c.idx;
    // routekeuze vlak voor elke splitsing, elke ronde opnieuw; at = plek op de hoofdbaan, ook vanaf het eind van een zijroute
    const at = R === main ? base : R.to - (R.n - base), S = race.world.shift, B = branches.find((b) => b !== R && (b !== S?.neu || S.open) && at > b.from - 60 && at < b.from + 26) || null;
    if (B !== this.next) { this.next = B; this.go = false; if (B && at < B.from - 8) this.chooseRoute(B); } if (B && B === S?.neu) this.go = true; // de oude weg is weg, zie shift.js
    const turn = B && this.go ? B : null;
    if (turn && R === main && base > turn.from - 22) { let bd = 1e9; for (let q = 0; q < 50; q++) { const e = (turn.x[q] - c.p[0]) ** 2 + (turn.z[q] - c.p[2]) ** 2; if (e < bd) { bd = e; base = q; } } if (bd < 500) R = turn; else base = c.idx; }
    const fork = turn && R === main && base <= turn.from; // de afslag vast in de blik nemen
    const conv = (k) => { let Q = R, i = base + k; if (Q !== main && i >= Q.n) { i += Q.to - Q.n; Q = main; } if (turn && Q === main && i > turn.from && at <= turn.from) return [turn, Math.min(turn.n - 1, i - turn.from)]; return [Q, Q.at(i)]; };
    const sp = Math.max(4, Math.abs(c.speed)), [Q, t] = conv(Math.round((6 + sp * 0.62) / R.step)), lim = Math.max(1, Q.w[t] - 3);
    let vt = 99; for (const k of c.tow > 0.2 ? [2, 6, 10, 14, 18] : [2, 6, 10]) { /* met slipstream komt hij harder aan, dus kijkt hij verder vooruit */ const [q, i] = conv(k); vt = Math.min(vt, q.v[i]); }
    if (R !== main && base < 12) vt = Math.min(vt, R.v[4]); if (fork) vt = Math.min(vt, Math.sqrt(turn.v[4] ** 2 + 2 * 8 * Math.max(0, turn.from - base - 4) * main.step)); // op tijd remmen voor de scherpe bocht omhoog

    // nadenken
    this.think -= dt; this.rest -= dt;
    if (this.think <= 0) {
      this.think += THINK; let want = d.lijn * Math.max(1, (Q.w[t] - 6) / 8) /* op een breed stuk waaieren ze uit */ + Math.sin(this.t * 0.35 + c.id * 2) - clamp(Q.k[t] * 260, -3.5, 3.5), chased = null, cd = 18;
      for (const o of race.cars) { if (o === c || o.wrecked || o.route !== c.route) continue; const fw = (o.p[0] - c.p[0]) * c.f[0] + (o.p[2] - c.p[2]) * c.f[2]; if (fw < -3 && -fw < cd && o.speed > c.speed - 3) { cd = -fw; chased = o; } }
      this.pressure = clamp(this.pressure + (chased && cd < 13 ? 0.06 : -0.1));
      // verdedigen: op het rechte stuk voor de achtervolger gaan rijden
      if (chased && Math.abs(Q.k[t]) < 0.008) want = lerp(want, chased.lat, d.blok * 0.8);
      this.pickTail(vt); if (this.tail) want = this.tail.lat;
      this.chooseLane(conv, clamp(want, -lim, lim), lim, R.step);
      for (const [o, g] of this.grudge) { if (g < 0.05) this.grudge.delete(o); else this.grudge.set(o, g * (1 - THINK * 0.02)); }
      if (!this.target && this.rest <= 0) { this.rest = 0.5; this.pickTarget(); }
    }
    this.maybeErr(dt, vt);
    this.lane += clamp(this.plan - this.lane, -dt * 6, dt * 6);
    let lane = clamp(this.lane, -lim, lim), bias = 0, chase = 0, brakeFor = 0;

    if (this.target) {
      const o = this.target, dx = o.p[0] - c.p[0], dz = o.p[2] - c.p[2], fw = dx * c.f[0] + dz * c.f[2], sd = dx * c.x[0] + dz * c.x[2]; this.ram -= dt;
      if (this.ram <= 0 || o.wrecked || o.ghost > 0 || o.route !== c.route || fw < -5 || fw > 24 || c.wrecked) this.stopRam();
      else {
        lane = clamp(o.lat, -lim - 1, lim + 1); chase = fw > 3 ? 1 : 0;
        // naast elkaar: instuurbeweging, maar niet als we daarmee zelf de wand in rijden
        if (fw < 5 && Math.abs(sd) < 6 && Math.abs(c.lat) < lim + 1.5) bias = -Math.sign(sd) * 0.4;
        if (race.contact(c, o)) { this.ram = Math.min(this.ram, 0.35); }
      }
    }
    // ruimte houden naast een ander, tenzij we hem juist willen raken
    for (const o of race.cars) {
      if (o === c || o === this.target || o.route !== c.route || Math.abs(o.p[1] - c.p[1]) > 4) continue;
      const dx = o.p[0] - c.p[0], dz = o.p[2] - c.p[2], fw = dx * c.f[0] + dz * c.f[2], sd = dx * c.x[0] + dz * c.x[2], room = c.spec.box[0] + o.spec.box[0] + 1.3;
      if (Math.abs(fw) < 6 && Math.abs(sd) < room && Math.abs(sd) > 0.4) bias += Math.sign(sd) * 0.35 * (1 - Math.abs(sd) / room + 0.25);
      if (fw > 0 && fw < 14 && Math.abs(sd) < room - 0.8 && c.speed > o.speed) brakeFor = Math.max(brakeFor, clamp((c.speed - o.speed) / 9) * (1 - fw / 14)); // bumper niet zomaar raken
    }
    if (this.err === 'wijd') lane = clamp(lane + clamp(Q.k[t] * 700, -5, 5), -lim - 2.5, lim + 2.5);

    const tx = Q.x[t] + Q.tz[t] * lane, tz = Q.z[t] - Q.tx[t] * lane, dx = tx - c.p[0], dz = tz - c.p[2], lx = dx * c.x[0] + dz * c.x[2], lz = dx * c.f[0] + dz * c.f[2];
    const lim2 = c.spec.bike ? bikeSteer(c, c.speed) : c.spec.steer * lerp(1, 0.24, clamp((Math.abs(c.speed) - 4) / 38)), des = Math.atan2(-2 * lx * (c.spec.hf + c.spec.hr), lx * lx + lz * lz) * 1.35;
    inp.steer = lz < 0 ? (lx > 0 ? -1 : 1) : clamp(des / lim2 + bias, -1, 1);
    if (this.err === 'zwieber') inp.steer = clamp(inp.steer + this.swing * Math.sin((0.8 - this.errT) * 7.85) * 0.7, -1, 1);

    // tempo, met een elastiek zodat het veld rond de speler blijft
    vt *= this.skill * L.tempo; const gap = race.demo || c.human ? 0 : (c.total - race.pace) * main.len - L.plek, rb = clamp(-gap / 130, -1, 1);
    c.assist = lerp(1, rb > 0 ? L.trek : L.wacht, Math.abs(rb)) * L.kracht * lerp(0.95, 1, clamp((this.skill - 0.9) * 10)); vt *= rb > 0 ? 1 + rb * 0.06 : 1 + rb * 0.12;
    if (this.err === 'laat') vt *= 1.35; if (chase) vt *= 1.05;
    inp.gas = c.speed < vt ? 1 : c.speed < vt + 2 ? 0.4 : 0; inp.brake = c.speed > vt + 3 ? clamp((c.speed - vt) / 8) : 0; inp.hand = this.err === 'slip';
    if (brakeFor > 0.15 && !this.err) { inp.gas *= 1 - brakeFor; if (brakeFor > 0.5) inp.brake = Math.max(inp.brake, brakeFor * 0.6); }

    // de extra vaart van een slipstream is voor rechte stukken: voor een schans of bocht niet harder dan zonder
    if (c.tow > 0.2 && !this.err && c.speed > c.spec.vmax * c.assist * 0.93 && !inp.boost && (vt < 40 || Math.abs(inp.steer) > 0.35 || race.world.jumps.some((q) => { if (q.R !== c.route) return false; const a = q.R.closed ? (q.i - c.idx + q.R.n) % q.R.n : q.i - c.idx; return a >= 0 && a * q.R.step < 55; }))) inp.gas = 0;

    const jumpy = race.world.gap || race.world.flight, leap = jumpy && !(turn && turn === race.world.branch) ? jumpy.ahead(c.route, c.idx) : 1e9, over = !!c.leap || (leap > -2 && leap < 95); // grote sprong: volle vaart, niet meer remmen of treuzelen
    if (over) { inp.gas = 1; inp.brake = 0; inp.hand = false; c.assist = Math.max(c.assist, 1); }

    // boosten: op rechte stukken, bij het rammen, en extra lang als er water aankomt om te koelen
    const wet = race.world.fords.some((f) => { if (f.R !== c.route) return false; const a = (f.i - c.idx + f.R.n) % f.R.n; return a > 0 && a * f.R.step < 110; }), near = c.near, max = (wet ? Math.max(d.lef, 0.93) : d.lef) - 0.2 * near /* bij lava eerder van de boost af */, straight = vt > 32 && Math.abs(inp.steer) < 0.4;
    if (this.err === 'heet') inp.boost = true;
    else if (this.boost > 0 || (chase && c.heat < max - 0.15)) { this.boost -= dt; inp.boost = c.heat < max && straight; }
    else { inp.boost = false; if (race.time > 3 && vt > 40 && c.heat < (wet ? 0.6 : 0.3) && this.r() < dt * (0.12 + 0.2 * d.lef * (wet ? 3 : 1) + 0.35 * Math.max(0, rb)) * L.boost) this.boost = 1.2 + this.r() * 2; }

    if (over && c.speed < 36 && c.heat < 0.85) inp.boost = true;
    if (Math.abs(c.speed) < 2.5 && race.time > 1) this.stuck += dt; else this.stuck = Math.max(0, this.stuck - dt * 2);
    if (this.stuck > 2.2) race.respawn(c);
  }
}
