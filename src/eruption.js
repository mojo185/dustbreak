// De uitbarsting op Vuureiland: een per race. Eerst rommelt de berg, dan vliegen er gloeiende blokken uit de krater die op vaste plekken op de baan neerkomen.
// Elke inslag verandert de weg voor de rest van de race: een krater met een rand en een blok op de ene helft, en op de asvlakte een nieuwe schans. De andere helft blijft altijd vrij.
// Geen three.js, zodat Node dit ook kan testen. Tekenen gebeurt in craters.js, de blokken zelf horen bij de losse stenen van life.js.
import { rng, clamp, smooth } from './noise.js';

export const WAKE = 3.4, FLIGHT = 5; // seconden tussen het eerste gerommel en de knal, en hoe lang een blok in de lucht is
const START = 0.373, SITES = 6, ARC = 58; // deel van de eerste ronde waarop de berg wakker wordt (de knal valt dan bij het begin van de asvlakte, met de krater schuin voor je), aantal kraters, en hoe hoog een blok boven de rechte lijn uitkomt
const RIM = 0.3, WIDE = 2.1, RAMP = { h: 2, up: 22, down: 7, half: 5, edge: 3 };

// Hoeveel een inslag de grond op deze plek ophoogt. Alleen omhoog, zodat de tekening boven op het bestaande terrein past.
export function rise(s, x, z) {
  const dx = x - s.x, dz = z - s.z; if (dx * dx + dz * dz > s.reach * s.reach) return 0;
  if (s.ramp) { const a = dx * s.tx + dz * s.tz, l = Math.abs(dz * s.tx - dx * s.tz); return RAMP.h * (a <= 0 ? Math.pow(clamp(1 + a / RAMP.up), 1.7) : 1 - smooth(0, RAMP.down, a)) * (1 - smooth(RAMP.half, RAMP.half + RAMP.edge, l)); }
  const d = (Math.hypot(dx, dz) - s.r) / WIDE; return d > 2.6 ? 0 : RIM * Math.exp(-d * d);
}

export class Eruption {
  // bumps = de inslagen die nu in de grond zitten; world.js telt ze op bij de hoogte
  constructor(w, life, bumps) { this.w = w; this.life = life; this.bumps = bumps; this.on = true; this.sites = []; this.plan(); this.reset(1); }
  plan() {
    const { w, life } = this, R = w.main, r = rng(4711), list = [];
    const ahead = (a, b) => ((b - a + R.n) % R.n) * R.step, clear = (i) => life.free(R, i, 0) && !w.jumps.some((j) => j.R === R && ahead(j.i, i) < 60); // niet waar je na een sprong neerkomt
    const spot = (i, lat, reach) => { const x = R.x[i] - R.tz[i] * lat, z = R.z[i] + R.tx[i] * lat; return w.hotAt(x, z) < 3 || w.mudAt(x, z) > 0.15 || life.crowd.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 144) || life.things.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < (reach + 2) ** 2) ? null : { R, i, lat, x, z, y: w.height(x, z), tx: R.tx[i], tz: R.tz[i], trees: [], stones: [] }; };
    const add = (s) => { s.k = this.sites.length; this.sites.push(s); }, far = (i, m) => !this.sites.some((o) => life.gap(R, i, o.i) < m);
    // de nieuwe schans ligt op een breed en recht stuk, met ruimte erachter om te landen
    for (let i = 0; i < R.n; i++) if (R.w[i] > 17 && Math.abs(R.k[i]) < 0.004 && clear(i) && !w.jumps.some((j) => j.R === R && ahead(i, j.i) < 95)) for (const side of [-1, 1]) { const s = spot(i, side * R.w[i] * 0.45, 12); if (s) list.push({ ...s, ramp: true, r: 5, reach: 25, c: Math.abs(R.k[i]) * 900 + Math.abs(R.y[R.at(i + 12)] - R.y[i]) }); }
    list.sort((a, b) => a.c - b.c); if (list.length) add(list[0]);
    // kraters: verspreid over de ronde, steeds op een helft van de weg
    for (let t = 0; t < 9000 && this.sites.length < SITES + 1; t++) {
      const i = (r() * R.n) | 0, side = r() < 0.5 ? -1 : 1, room = t < 3000 ? 170 : 105; if (R.v[i] < (t < 5000 ? 42 : 37) || Math.abs(R.k[i]) > 0.014 || R.w[i] < 9.5 || !clear(i) || !far(i, room)) continue;
      const s = spot(i, side * (R.w[i] - 4.4), 7); if (!s) continue; s.r = 3.1; s.reach = s.r + WIDE * 2.6; add(s);
      const q = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)], stone = (a, l, size, v) => { const x = s.x + s.tx * a - s.tz * l, z = s.z + s.tz * a + s.tx * l; s.stones.push({ x, z, y: w.height(x, z) + size * 0.55, r: size, q: q(r() * 6), v }); };
      stone(0.4, side * 0.7, 1.75, t % 3); stone(4.6, side * 1.4, 1.0, (t + 1) % 3); for (let k = 0; k < 3; k++) stone((r() - 0.3) * 9, side * (r() * 3 - 0.6), 0.32 + r() * 0.2, k);
    }
  }
  reset(seed) { this.rr = rng(seed * 6151 + 11); this.t0 = null; this.blown = false; this.begin = START + (this.rr() - 0.5) * 0.02; this.bumps.length = 0; for (const s of this.sites) { s.hit = null; s.due = 0; s.done = false; s.rock = null; } }
  get boom() { return this.t0 === null ? 1e9 : this.t0 + WAKE; }
  // Kracht van de uitbarsting op tijdstip t: 1 bij de knal, daarna blijft de berg de hele race wat onrustig
  power(t) { const a = t - this.boom; return a < 0 ? (this.t0 === null ? 0 : 0.25 * smooth(0, WAKE, t - this.t0)) : 0.3 + 0.7 * Math.exp(-Math.max(0, a - 7) / 9); }
  // Een plek die straks geraakt wordt telt als gevaar, een verse krater als ongemak
  near(x, z, room) { let n = 0; for (const s of this.sites) if (s.hit !== null && (x - s.x) ** 2 + (z - s.z) ** 2 < (s.r + room + (s.done ? 0 : 1)) ** 2) n = Math.max(n, !s.done ? 1 : s.ramp ? 0 : 0.5); return n; }

  start(at) { if (this.t0 !== null) return; this.t0 = at; for (const s of this.sites) s.due = at + WAKE + FLIGHT + 2 + s.k * 7; this.life.active = true; this.life.events.push({ t: 'gerommel', x: this.w.cone[0], y: this.w.cone[3], z: this.w.cone[1] }); }
  launch(s, hit) {
    if (s.hit !== null) return; s.hit = hit; const L = this.life, o = s.stones[0] || { r: 1.9, v: 0, q: [0, 0, 0, 1] }, b = (s.rock = L.stone({ ...o, x: this.w.cone[0], y: this.w.cone[3] - 16, z: this.w.cone[1] }, s)); b.on = b.fly = true; b.w = [5, 2, 4]; L.active = true; L.boulders.push(b);
  }
  // Wie beslist: in je eentje dit toestel, in een kamer de host. De rest krijgt het door via net.js.
  decide(race) {
    const T = race.time, tell = (k, at) => race.net?.report({ t: 'vuur', k, at }), people = race.cars.filter((c) => c.human && !c.finished);
    if (!this.on || !people.length) return;
    if (this.t0 === null) { if (T > 5 && Math.max(...people.map((c) => c.total)) >= this.begin) { this.start(T); tell(-1, T); } return; }
    if (T < this.boom) return;
    for (const s of this.sites) if (s.hit === null) {
      const R = s.R, way = people.map((c) => [c, c.route === R ? ((s.i - c.idx + R.n) % R.n) * R.step : 1e9]), soon = way.some(([c, d]) => c.speed > 12 && d > 60 && d / c.speed < FLIGHT + 1.5); // zo komt het blok zo'n anderhalve seconde voor de wagen neer
      if (!soon && (T < s.due - FLIGHT || way.some(([c, d]) => { const e = d - Math.max(0, c.speed) * FLIGHT; return d < 1e9 && e > -30 && e < 35; }))) continue; // nooit boven op iemand mikken
      this.launch(s, T + FLIGHT); tell(s.k, T + FLIGHT);
    }
  }
  step(dt, race) {
    const T = race.time; if (!race.net || race.net.room.host || race.net.room.closed) this.decide(race);
    if (this.t0 === null) return; if (!this.blown && T >= this.boom) { this.blown = true; this.life.events.push({ t: 'uitbarsting', x: this.w.cone[0], y: this.w.cone[3], z: this.w.cone[1] }); }
    for (const s of this.sites) if (s.hit !== null && !s.done) { if (T < s.hit) this.fly(s, T); else this.land(s, race); }
  }
  fly(s, T) { const [X, Z, , H] = this.w.cone, u = clamp(1 - (s.hit - T) / FLIGHT), b = s.rock, o = s.stones[0] || s, p = [X + (o.x - X) * u, H - 16 + (o.y - H + 16) * u + 4 * ARC * u * (1 - u), Z + (o.z - Z) * u]; for (let k = 0; k < 3; k++) b.v[k] = (o['xyz'[k]] - [X, H - 16, Z][k]) / FLIGHT + (k === 1 ? (4 * ARC * (1 - 2 * u)) / FLIGHT : 0); b.p = p; const a = T * 4 + s.k, c = Math.sin(a / 2) * 0.577; b.q = [c, c, c, Math.cos(a / 2)]; }
  land(s, race) {
    const L = this.life, b = s.rock, o = s.stones[0]; s.done = true; this.bumps.push(s); L.events.push({ t: 'inslag', x: s.x, y: s.y, z: s.z, k: s.k });
    b.fly = false; b.v = [0, 0, 0]; b.w = [0, 0, 0]; if (o) { b.p = [o.x, o.y, o.z]; b.q = [...o.q]; b.still = b.keep = true; for (const e of s.stones.slice(1)) { const c = L.stone(e, s); c.p[1] = this.w.height(e.x, e.z) + e.r * 0.6; c.on = c.still = true; L.boulders.push(c); } } else { b.p = [s.x, s.y + 1, s.z]; L.shatter(b); }
    for (const c of race.cars) if (!c.remote && !c.wrecked && !(c.ghost > 0)) { const dx = c.p[0] - s.x, dz = c.p[2] - s.z, d = Math.hypot(dx, dz) || 1; if (Math.abs(c.p[1] - s.y) > 5) continue; if (d < 3) c.wreck('steen'); else if (d < 11) { const k = 1 - d / 11, m = Math.min(1.4, 1700 / c.spec.mass); c.v[0] += (dx / d) * 7 * k * m; c.v[2] += (dz / d) * 7 * k * m; c.v[1] += 2.5 * k * m; c.damage = Math.min(1, c.damage + 0.15 * k); c.hit = Math.max(c.hit, k); } }
  }
  // Voor de herhaling: de grond zoals hij op tijdstip t was
  at(t) { this.bumps.length = 0; for (const s of this.sites) if (s.done && s.hit <= t) this.bumps.push(s); }
}
