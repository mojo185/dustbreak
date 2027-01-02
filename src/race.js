// Wedstrijd: startopstelling, tegenstanders, ronden, posities en herstarten na een crash.
import { Car, collideCars } from './vehicle.js';
import { Driver, DRIVERS, CUP_BOTS } from './driver.js';
import { draft } from './draft.js';
import { full, span, swell } from './gale.js';
import { clamp, lerp, rng } from './noise.js';

export class Race {
  constructor(world, playerType = 'pickup', seed = 5, laps = world.track.laps, grid = null, crew = null, bots = CUP_BOTS, types = [], models = {}) { // grid = namen van voor naar achter, crew = online: wie op welke plek start, zie net.js; bots = aantal computerrijders, types = waar ze in rijden, models = { me, bots: [] }: in welk model, zie garage.js
    this.seed = seed; world.clock = 0; world.gale = 0; this.lead = 0; this.windy = true; this.level = 'normaal'; /* hoe goed de bots rijden, zie LEVELS in driver.js */ // windy = mag de orkaan komen (instelling, in een kamer die van de host)
    this.world = world; this.laps = laps; this.time = -4; this.r = rng(seed); this.cars = []; this.finishOrder = []; this.demo = false;
    this.hunter = null; this.truce = 0; this.news = null; this.rams = 0; this.errs = {}; // hunter = wie de speler nu wil rammen, truce = tot wanneer de speler rust heeft
    const R = world.main; world.soil?.reset(); world.life?.reset(seed); // nieuwe race, verse modder, en alles staat weer overeind
    const N = crew ? crew.length : bots + 1; for (let i = 0; i < N; i++) {
      const m = crew?.[i], pl = m ? !!m.me : i === N - 1, c = new Car(m?.type || (pl ? playerType : types[i] || DRIVERS[i].type), world), slot = grid ? grid.indexOf(pl ? 'Jij' : DRIVERS[i].name) : i, back = 8 + Math.floor(slot / 2) * 9, j = R.at(-Math.round(back / R.step)), side = slot % 2 ? -3.2 : 3.2;
      c.place(R.x[j] + R.tz[j] * side, R.z[j] - R.tx[j] * side, R.tx[j], R.tz[j]);
      c.model = m ? m.model || 0 : (pl ? models.me : models.bots?.[i]) || 0; c.isPlayer = pl; c.human = pl || !!m?.human; c.id = i; c.look = m?.look ?? (pl ? 7 : i < 7 ? i : i + 1); /* lak en nummer, 7 = de speler */ c.name = pl ? 'Jij' : m?.name || DRIVERS[i].name; c.route = R; c.idx = j; c.lap = -1; c.prog = R.prog[j]; c.total = c.prog - 1;
      c.lat = side; c.ai = new Driver(c, c.human ? null : DRIVERS[i], this);
      c.wreckTime = 2.6; c.off = 0; c.respawns = 0; c.finished = 0; this.cars.push(c);
    }
    this.player = this.cars.find((c) => c.isPlayer); this.net = null; this.rank();
  }
  // Het elastiek van de tegenstanders hangt aan de mensen in de race
  get pace() { let s = 0, n = 0; for (const c of this.cars) if (c.human && !c.finished) { s += c.total; n++; } return n ? s / n : this.player.total; }
  track(c) {
    const { main, branches, shift } = this.world, R = c.route;
    const look = (Q, from, lo, hi) => { let b = Q.at(from), bd = 1e9; for (let k = lo; k <= hi; k++) { const i = Q.at(from + k), d = (Q.x[i] - c.p[0]) ** 2 + (Q.z[i] - c.p[2]) ** 2; if (d < bd) { bd = d; b = i; } } return [b, bd]; };
    const above = (Q, j) => Q.dek && j >= Q.dek[0] && j <= Q.dek[1] && Q.y[j] - main.y[look(main, Math.round(lerp(Q.from, Q.to, j / Q.n)), -25, 25)[0]] > 3.2; // ligt dit stuk als dek boven de weg?
    let [i, d] = look(R, c.idx, -5, 9);
    if (R === main) {
      for (const branch of branches) if ((branch !== shift?.neu || shift.open) && i >= branch.from + 4 && i < branch.to - 4) { const [bi, bd] = look(branch, Math.round((i - branch.from) / (branch.to - branch.from) * branch.n), -60, 60); if (bd + 9 < d && bi > 8 && !(branch.dek && above(branch, bi) && c.p[1] < branch.y[bi] - 1)) { c.route = branch; i = bi; d = bd; } }
    } else {
      const [mi, md] = look(main, Math.round(lerp(R.from, R.to, i / R.n)), R.path ? -25 : -70, R.path ? 25 : 70);
      if (i >= R.n - 3 || (md + 9 < d && !(R.dek && c.p[1] > R.y[i] - 1 && d < (R.w[i] + 2) ** 2 && above(R, i)))) { c.route = main; i = mi; d = md; }
    }
    c.idx = i; c.dist = Math.sqrt(d); c.lat = (c.p[0] - c.route.x[i]) * c.route.tz[i] - (c.p[2] - c.route.z[i]) * c.route.tx[i]; // + = links van het midden
    const pr = c.route.prog[i]; if (c.prog > 0.8 && pr < 0.2) c.lap++; else if (c.prog < 0.2 && pr > 0.8) c.lap--; c.prog = pr; c.total = c.lap + pr;
    c.wrong = c.v[0] * c.route.tx[i] + c.v[2] * c.route.tz[i] < -4;
  }
  respawn(c) {
    const S = this.world.shift; if (S?.open && S.shore(c)) { c.idx = S.other(c.idx); c.route = S.neu; } /* de oude weg is er niet meer */ const R = c.route; let i = R.at(c.idx - 2), best = 0; const lava = this.world.lavaAt; if (lava) for (let k = 0; k < 30 && [0, 6, 14].some((d) => lava(R.x[R.at(i + d)], R.z[R.at(i + d)]) > 0.1); k++) i = R.at(i + 1); if (this.world.gap) { const g = this.world.gap, d = g.ahead(R, i); if (d < 55 && d > -g.len - 14) i = R.at(g.i + Math.round((g.len + 14) / R.step)); } /* niet voor of in het ravijn, maar aan de overkant: van stilstand haal je de sprong niet */ if (this.world.flight && R === this.world.main) i = c.idx = this.world.flight.back(i); // niet in de lava terugzetten, maar erachter
    // vrije plek kiezen
    const dek = R.dek && i >= R.dek[0] && i <= R.dek[1]; for (const s of dek ? [0, 2, -2] : [0, 3, -3, 5, -5]) { const x = R.x[i] + R.tz[i] * s, z = R.z[i] - R.tx[i] * s; if (!this.cars.some((o) => o !== c && Math.hypot(o.p[0] - x, o.p[2] - z) < 5) && !(this.world.life && [0, 9, 18, 30].some((d) => (d === 0 || this.world.life.cargo?.live) && this.world.life.near(x + R.tx[i] * d, z + R.tz[i] * d, d ? 2 : 3)))) { best = s; break; } }
    c.place(R.x[i] + R.tz[i] * best, R.z[i] - R.tx[i] * best, R.tx[i], R.tz[i], dek ? R.y[i] + 0.1 : null);
    const s = 14; c.v = [R.tx[i] * s, 0, R.tz[i] * s]; c.ghost = 1.6; c.off = 0; c.lat = best; c.ai.reset(); c.respawns++; c.events.push({ t: 'respawn' });
  }
  // De orkaan volgt de koploper. Hij komt en gaat rustig, en valt snel weg als je hem uitzet
  blow(dt) { const w = this.world; for (const c of this.cars) this.lead = Math.max(this.lead, c.total); w.gale += clamp((this.windy ? swell(span(w.track, this.laps), this.lead / this.laps) : 0) - w.gale, -dt * (this.windy ? 0.12 : 0.8), dt * 0.12); }
  // Raken deze twee elkaar in deze stap?
  contact(a, b) { return a.touch === b && a.touchT > this.time - 0.1; }
  // Botsingen onthouden, zodat tegenstanders terugpakken wie hen raakte
  collide(a, b) {
    const n = [a.events.length, b.events.length], was = [a.wrecked, b.wrecked]; collideCars(a, b);
    [[a, b], [b, a]].forEach(([c, o], k) => {
      let force = 0; for (let i = n[k]; i < c.events.length; i++) { const e = c.events[i]; if (e.by === o) force = Math.max(force, e.a); }
      if (force) { c.touch = o; c.touchT = this.time; if (o.f[0] * (c.p[0] - o.p[0]) + o.f[2] * (c.p[2] - o.p[2]) > -1) c.ai.hitBy(o, force); }
      if (c.wrecked && !was[k]) c.ai.wreckedBy(o);
    });
  }
  step(dt) {
    this.time += dt; this.net?.before(dt); this.world.clock = this.time; const go = this.time >= 0; if (this.world.track.gale) this.blow(dt); const rain = full(this.world.gale);
    for (const c of this.cars) draft(c, this.cars, go ? dt : 0);
    for (const c of this.cars) {
      if (!go) { c.rev = c.input.gas; c.input.gas = 0; c.input.brake = 0; c.input.boost = false; c.input.steer = 0; const h = Math.exp(-dt * 9); c.v[0] *= h; c.v[2] *= h; }
      else if (!c.remote && (!c.isPlayer || this.demo || c.finished)) c.ai.drive(dt); // remote: een ander toestel rijdt deze auto
      if (c.finished) { c.input.boost = false; if (c.speed > 24) c.input.gas = 0; }
      c.rain = rain; c.step(dt); this.track(c);
      if (go && !c.remote) {
        const fell = this.world.flight?.fell(c); if (this.world.shift && !c.wrecked && this.world.shift.lost(c)) { if (!c.sunk) c.events.push({ t: 'kook' }); c.sunk = (c.sunk || 0) + dt; } else c.sunk = 0; if (fell && !c.wrecked) { c.falls = (c.falls || 0) + 1; c.events.push({ t: 'afgrond' }); }
        const far = !c.leap && (c.dist > c.route.w[c.idx] + 16 || this.world.edgeAt(c.p[0], c.p[2]) > 40); c.off = far ? c.off + dt : 0;
        if ((c.wrecked > c.wreckTime) || c.upside > 1.6 || c.off > 2.2 || c.sunk > 0.9 || (fell && !c.wrecked) || c.p[1] < (this.world.abyss ?? -23) - 7) { if (this.world.abyss !== undefined && c.p[1] < this.world.abyss - 7 && !c.wrecked) { c.falls = (c.falls || 0) + 1; c.events.push({ t: 'afgrond' }); } this.respawn(c); }
        if (!c.finished && c.lap >= this.laps) { c.finished = this.time; this.finishOrder.push(c); c.events.push({ t: 'finish' }); }
      }
    }
    for (let i = 0; i < this.cars.length; i++) for (let j = i + 1; j < this.cars.length; j++) this.collide(this.cars[i], this.cars[j]);
    if (go) this.world.life?.step(dt, this); this.net?.after(dt);
    this.rank();
  }
  rank() {
    this.order = [...this.cars].sort((a, b) => (a.finished && b.finished ? a.finished - b.finished : a.finished ? -1 : b.finished ? 1 : b.total - a.total)); this.order.forEach((c, i) => (c.pos = i + 1));
  }
}
