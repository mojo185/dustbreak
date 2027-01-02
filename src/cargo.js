// Lading uit zee: in volle orkaan smijt de storm containers en boten op het strand, waar ze de rest van de race blijven liggen.
// Een baan krijgt lading met `gale` in tracks.js en een plan hieronder. De eerste container rolt na de klap nog een eind door, de rest ploft neer, glijdt een stukje en zakt in het zand.
// Waar een stuk is, volgt alleen uit het moment van inslag (pose): daardoor klopt het op elk toestel in een kamer en in de herhaling. Langs clean() blijft altijd een ruime, bijna rechte lijn vrij.
// Geen three.js, zodat Node dit ook kan testen. Tekenen gebeurt in wreckage.js, de gebeurtenissen lopen via life.js.
import { rng, clamp, lerp, smooth } from './noise.js';
import { BLOWS } from './gale.js';

export const FLIGHT = 3.6; // seconden door de lucht
const FAR = 118, HIGH = 24, FALL = 9.8, AWAKE = 0.6; // hoe ver uit zee en hoe hoog hij uit de nevel komt, en vanaf welke kracht de orkaan gooit
// halve maten: x = breedte, y = hoogte, z = lengte; hard = de doos waar je tegenaan rijdt
const keel = (b, d, l) => [[0, -d, -l * 0.8], [0, -d, l * 0.55], ...[-1, 1].flatMap((s) => [[s * b * 0.86, -d * 0.35, -l * 0.7], [s * b * 0.9, -d * 0.35, l * 0.3], [s * b, d, -l * 0.8], [s * b, d * 1.1, l * 0.4]])]; // punten waar een romp op kan rusten
export const KINDS = { container: { half: [1.22, 1.3, 3.03] }, kotter: { half: [1.7, 1.25, 4.8], feet: keel(1.7, 1.1, 4.8) }, sloep: { half: [0.95, 0.55, 2.5], feet: keel(0.95, 0.5, 2.5) } };
// x = plek langs het strand, lat = meters uit het midden van de baan (+ = zeekant), yaw = draaiing ten opzichte van de baan, pitch en roll = hoe scheef hij in het zand zit, sink = hoe diep, skid = hoe ver hij doorglijdt
const PLAN = {
  strand: {
    line: [[-420, 0], [-322, -3], [-215, 0], [-130, 6], [-82, 2], [-38, 2], [6, -1], [165, 0], [214, -1], [258, 2], [330, 0]], // de vrije lijn: x, lat
    drops: [
      { x: -130, lat: -10, kind: 'container', roll: 5.6, pitch: 0.05, tilt: -0.07, sink: 0.34, skin: 0 },
      { x: -84, lat: 13, kind: 'kotter', yaw: 0.75, pitch: -0.10, tilt: 0.46, sink: 0.42, skid: 5, skin: 0 },
      { x: -44, lat: -9.5, kind: 'container', yaw: 1.15, pitch: 0.24, tilt: 0.06, sink: 0.72, skid: 2.2, skin: 1 },
      { x: -26, lat: 13, kind: 'sloep', yaw: -0.5, pitch: 0.06, tilt: 0.55, sink: 0.25, skid: 6, skin: 0 },
      { x: 6, lat: 10.5, kind: 'container', yaw: 0.5, pitch: -0.05, tilt: 0.10, sink: 0.5, skid: 2.5, skin: 2 },
      { x: 224, lat: 13, kind: 'kotter', yaw: 2.2, pitch: 0.12, tilt: -0.5, sink: 0.4, skid: 5, skin: 1 },
      { x: 256, lat: -9, kind: 'container', yaw: 0.35, pitch: -0.16, tilt: -0.05, sink: 0.6, skid: 2.2, skin: 0 },
      { x: -322, lat: 7.5, kind: 'sloep', yaw: 0.6, pitch: -0.08, tilt: -0.5, sink: 0.22, skid: 5, skin: 1 },
    ],
  },
};
const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const about = (k, a) => { const q = [0, 0, 0, Math.cos(a / 2)]; q[k] = Math.sin(a / 2); return q; };
// de drie assen van een stand, als kolommen: breedte, hoogte, lengte
export const axes = ([x, y, z, w]) => [[1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)], [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)], [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]];

// Een blok dat over zijn kanten rolt: hij klimt op elke hoek, verliest bij elk vlak vaart en blijft op de laatste hoek nog even hangen voor hij terugvalt.
function tumble(speed, side) {
  const r = side / Math.SQRT2, pull = (FALL * r) / (r * r + (side * side) / 6), Q = Math.PI / 4, dt = 1 / 240, log = [], beats = []; let f = -0.25, w = speed, turns = 0, base = 0;
  for (let n = 0; n < 2400; n++) {
    if (n % 4 === 0) log.push([turns * 2 * Q + f, base + r * Math.sin(f)]);
    w += pull * Math.sin(f) * dt; f += w * dt;
    if (f > Q) { beats.push({ a: n * dt, k: clamp(w / 6, 0.2, 0.8) }); f -= 2 * Q; turns++; base += side; w *= 0.72; }
    else if (f < -Q) { f = -Q; if (w < -0.9) beats.push({ a: n * dt, k: 0.55 }); w *= -0.3; if (Math.abs(w) < 0.12) break; }
  }
  const [end, far] = [turns * 2 * Q - Q, base - r * Math.sin(Q)]; for (const l of log) { l[0] -= end; l[1] -= far; } return { log, beats, time: (log.length - 1) / 60 }; // 0 = zoals hij blijft liggen
}
const hop = (a) => (a < 0.34 ? 1 - (a / 0.34) ** 2 : a < 0.7 ? 0.24 * (1 - ((a - 0.52) / 0.18) ** 2) : a < 0.9 ? 0.06 * (1 - ((a - 0.8) / 0.1) ** 2) : 0); // schuin geland, omvallen en twee keer nastuiteren

export class Cargo {
  constructor(w, life, id) { this.w = w; this.life = life; this.plan = PLAN[id]; this.items = []; this.news = false; this.reset(1); }
  // De vrije lijn door het strand: lat bij deze x
  clean(x) { const L = this.plan.line; if (x <= L[0][0]) return L[0][1]; for (let i = 1; i < L.length; i++) if (x < L[i][0]) return lerp(L[i - 1][1], L[i][1], smooth(L[i - 1][0], L[i][0], x)); return L[L.length - 1][1]; }
  reset(seed) {
    const r = rng(seed * 4409 + 17), R = this.w.main, wind = Math.hypot(...BLOWS), D = BLOWS.map((v) => v / wind); this.news = false;
    this.items = this.plan.drops.map((o, k) => {
      const X = o.x + (r() - 0.5) * 7; let i = 0, b = 1e9; for (let n = 0; n < R.n; n++) { const d = Math.abs(R.x[n] - X) + (this.w.coast.d(R.x[n], R.z[n]) < 60 ? 0 : 1e6); if (d < b) { b = d; i = n; } }
      const x = R.x[i] - R.tz[i] * o.lat, z = R.z[i] + R.tx[i] * o.lat, { half, feet } = KINDS[o.kind], s = { ...o, feet, k, i, x, z, half, hit: null, sent: 0, seed: r() };
      if (o.roll) { s.dir = D; s.face = Math.atan2(D[1], -D[0]); s.run = tumble(o.roll, half[0] + half[1]); s.beats = [{ a: 0, k: 1 }, ...s.run.beats]; s.calm = s.run.time; }
      else { const a = (r() - 0.5) * 0.24; s.dir = D; s.face = Math.atan2(R.tx[i], R.tz[i]) + o.yaw + a; s.run = null; s.lean = (r() < 0.5 ? -1 : 1) * (0.45 + 0.25 * r()); s.beats = [{ a: 0, k: 1 }, { a: 0.34, k: 0.5 }, { a: 0.7, k: 0.2 }]; s.calm = 1.1; }
      s.spin = [(r() - 0.5) * 1.5, 1.2 + r()]; s.lead = s.run ? 1.6 : 1.45; /* zoveel seconden voor je er bent, ploft hij neer */ s.rest = this.pose(s, 99); s.axes = axes(s.rest.q); s.from = this.pose(s, 0).p; return s;
    });
  }
  // Waar stuk s is, a seconden na de klap (onder nul = nog in de lucht)
  pose(s, a) {
    const t = Math.max(0, a), air = Math.min(0, a), E = smooth(s.calm - 0.15, s.calm + 0.5, a), set = s.run ? E : 1; let th = s.tilt * set, far = 0, pitch = s.pitch * set, sink = s.sink;
    if (s.run) { const L = s.run.log, f = Math.min(L.length - 1, t * 60), n = Math.floor(f), A = L[n], B = L[Math.min(L.length - 1, n + 1)]; th += lerp(A[0], B[0], f - n) + s.roll * air; far = lerp(A[1], B[1], f - n); sink = lerp(0.12, s.sink, E); }
    else { far = -s.skid * Math.exp(-t * 4.2); th += s.lean * hop(t) + (s.lean > 0 ? 3.4 : -3.4) * air; pitch += 0.22 * hop(t); sink *= 0.45 + 0.55 * smooth(0, 0.6, t); }
    const q = mul(about(1, s.face + s.spin[0] * air * 0.5), mul(about(0, pitch + s.spin[1] * air * smooth(0, 0.8, -air)), about(2, th))), A = axes(q), x = s.x + s.dir[0] * far, z = s.z + s.dir[1] * far, tall = s.feet ? Math.max(...s.feet.map((f) => -f[0] * A[0][1] - f[1] * A[1][1] - f[2] * A[2][1])) : s.half[0] * Math.abs(A[0][1]) + s.half[1] * Math.abs(A[1][1]) + s.half[2] * Math.abs(A[2][1]); // zo hoog steekt zijn midden boven het laagste punt uit
    const y = this.w.height(x, z) + tall - sink; if (!air) return { p: [x, y, z], q };
    const vy = (FALL * FLIGHT) / 2 - HIGH / FLIGHT; return { p: [x + s.dir[0] * (FAR / FLIGHT) * air, y - (FALL * air * air) / 2 + (vy - FALL * FLIGHT) * air, z + s.dir[1] * (FAR / FLIGHT) * air], q };
  }
  // Is hij er op dit tijdstip, en hoe lang al geleden geland? null = nog niet gegooid
  age(s, T) { return s.hit === null || T < s.hit - FLIGHT ? null : T - s.hit; }

  launch(s, hit) { if (s.hit !== null) return; s.hit = hit; s.sent = 0; this.life.events.push({ t: 'lading', kind: s.kind, first: !this.news, x: s.x, y: this.w.height(s.x, s.z), z: s.z }); this.news = true; }
  // Wie beslist: in je eentje dit toestel, in een kamer de host. De rest krijgt het door via net.js.
  decide(race) {
    if (!race.windy || race.world.gale < AWAKE) return; const T = race.time, R = this.w.main, people = race.cars.filter((c) => c.human && !c.finished && !c.wrecked && c.route === R);
    for (const s of this.items) if (s.hit === null) {
      const way = people.map((c) => [Math.max(c.speed, 0), ((s.i - c.idx + R.n) % R.n) * R.step]), pace = (v) => Math.max(v + 3, Math.min(v + 10, 42)), after = (v, d) => d - pace(v) * FLIGHT; // zo ver zit iemand er bij de klap nog vandaan; wie langzaam rijdt, trekt meestal nog op
      if (!way.some(([v, d]) => v > 14 && d / pace(v) < FLIGHT + s.lead && after(v, d) > 38)) continue; // zo valt hij voor je ogen, met genoeg tijd om eromheen te sturen
      if (way.some(([v, d]) => { const e = after(v, d); return (e > -25 && e < 34) || (d > R.len - 20 && v < 14); })) continue; // nooit boven op iemand
      this.launch(s, T + FLIGHT); race.net?.report({ t: 'goed', k: s.k, at: s.hit });
    }
  }
  step(dt, race) {
    const T = race.time; if (!race.net || race.net.room.host || race.net.room.closed) this.decide(race);
    for (const s of this.items) {
      const a = this.age(s, T); if (a === null) continue;
      for (; s.sent < s.beats.length && a >= s.beats[s.sent].a; s.sent++) { const b = s.beats[s.sent], p = this.pose(s, b.a).p; this.life.events.push({ t: 'smak', kind: s.kind, k: b.k, n: s.sent, item: s.k, x: p[0], y: this.w.height(p[0], p[2]), z: p[2] }); }
      if (a < -0.8) continue; const still = a > s.calm + 0.6, P = still ? s.rest : this.pose(s, a), A = still ? s.axes : axes(P.q); let v = null;
      if (!still) { const o = this.pose(s, a - 1 / 60).p; v = P.p.map((q, i) => (q - o[i]) * 60); }
      for (const c of race.cars) this.bump(c, s, P.p, A, v);
    }
  }
  // Wagen tegen een scheve doos: drie bollen langs de wagen, net als bij de rotsen
  bump(c, s, P, A, v) {
    const { p, f, spec: S } = c, far = s.half[2] + S.box[2] + 2; if ((p[0] - P[0]) ** 2 + (p[1] - P[1]) ** 2 + (p[2] - P[2]) ** 2 > far * far) return;
    for (const o of [-1, 0, 1]) {
      const k = o * S.box[2] * 0.62, C = [p[0] + f[0] * k, p[1] + 0.1 + f[1] * k, p[2] + f[2] * k], d = [C[0] - P[0], C[1] - P[1], C[2] - P[2]], l = A.map((e) => d[0] * e[0] + d[1] * e[1] + d[2] * e[2]), r = S.box[0] * 0.95; let n = [0, 0, 0], gap;
      const m = l.map((q, i) => q - clamp(q, -s.half[i], s.half[i])), out = Math.hypot(...m);
      if (out > 1e-6) { gap = out; if (gap >= r) continue; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) n[j] += (A[i][j] * m[i]) / out; }
      else { let b = 0; for (const i of [1, 2]) if (s.half[i] - Math.abs(l[i]) < s.half[b] - Math.abs(l[b])) b = i; gap = Math.abs(l[b]) - s.half[b]; n = A[b].map((q) => q * (l[b] < 0 ? -1 : 1)); } // er middenin: langs de kortste weg eruit
      if (v) for (let i = 0; i < 3; i++) c.v[i] -= v[i];
      c.contact(C[0] - n[0] * S.box[0] * 0.8 - p[0], C[1] - n[1] * 0.4 - p[1], C[2] - n[2] * S.box[0] * 0.8 - p[2], n[0], n[1], n[2], r - gap, 0.15, 0.3, S.mass > 3000 ? 21 : 16, s.kind === 'container' ? 'container' : 'boot');
      if (v) for (let i = 0; i < 3; i++) c.v[i] += v[i];
    }
  }
  // Ligt hier iets, of komt er zo iets neer? Voor bots en voor wie teruggezet wordt op de baan
  near(x, z, room) {
    for (const s of this.items) if (s.hit !== null) {
      const d = Math.hypot(x - s.x, z - s.z), reach = s.half[2] + room; if (d > reach + 14) continue;
      const c = Math.cos(s.face), q = Math.sin(s.face), dx = x - s.x, dz = z - s.z; if (Math.abs(dx * c - dz * q) < s.half[0] + 0.3 + room && Math.abs(dx * q + dz * c) < reach) return 1;
      if (s.sent < s.beats.length) { const ux = s.from[0] - s.x, uz = s.from[2] - s.z, L = ux * ux + uz * uz || 1, t = clamp((dx * ux + dz * uz) / L); if (Math.hypot(dx - ux * t, dz - uz * t) < 3 + room) return 1; } // het spoor waarlangs hij nog rolt
    }
    return 0;
  }
  get live() { return this.news; }
}
export const hasCargo = (id) => Object.hasOwn(PLAN, id);
