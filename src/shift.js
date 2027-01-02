// Ketelvallei: geisers, en het hete meer dat een keer per race ontploft. Daarna is de oude weg over de oever weg en loopt de route over de drooggevallen bodem.
// Beide landschappen worden vooraf berekend. H in world.js is de grond van voor de klap, D hoeveel hij daarna zakt en `late` na hoeveel seconden: nooit omhoog, dus niemand komt onder de grond.
// Alles volgt uit het tijdstip van de klap en de klok van de race, dus in een kamer en in de herhaling is het op elk toestel gelijk. Geen three.js, zodat Node dit ook kan testen. Beeld staat in geysers.js.
import { clamp, lerp, smooth, fbm, vnoise } from './noise.js';

export const WAKE = 3.2, FALL = 1.2, OPEN = 1.5; // seconden gerommel voor de klap, hoe lang een stuk grond erover doet om te zakken, en wanneer de nieuwe weg open is
export const WAVE = 38;
const EARLY = 400, LATE = 240, FLY = 2.3; // meter per seconde waarmee de oude weg achter je instort; zoveel meter voor de afslag rijdt de koploper als het begint (LATE = ook als er nog iemand op de oever rijdt); vluchttijd van een steen

// ---------- geisers ----------
export const WARN = 1.6, BLOW = 2.6; // zo lang borrelt hij vooraf, en zo lang spuit hij
// Onder nul = borrelen (-1 is vlak voor het spuiten), boven nul = zo hard spuit hij
export function spout(g, t) { const p = (((t + g.phase) % g.every) + g.every) % g.every; return p < BLOW ? smooth(0, 0.25, p) * (1 - smooth(BLOW - 0.9, BLOW, p)) : p > g.every - WARN ? (g.every - WARN - p) / WARN : 0; }

export class Geysers {
  constructor(list, world) { this.w = world; this.list = list.map(([x, z, r, high, every, phase, when = 0], k) => ({ k, x, z, r, high, every, phase, when, y: 0 })); } // when: 0 = altijd, 1 = alleen voor de klap, 2 = alleen erna
  live(g) { return !g.when || (g.when === 2) === !!this.w.shift?.open; }
  power(g, t) { return this.live(g) ? spout(g, t) : 0; }
  // Hoe heet de stoom hier is, voor de boost
  heat(x, z, t) { let m = 0; for (const g of this.list) { const d = Math.hypot(x - g.x, z - g.z); if (d < 14) m = Math.max(m, this.power(g, t) * smooth(14, 4, d)); } return m; }
  // Spuit hij als ik daar over dt seconden ben? Voor de bots
  risk(x, z, room, t) { for (const g of this.list) if ((x - g.x) ** 2 + (z - g.z) ** 2 < (g.r + room) ** 2 && this.live(g) && Math.max(spout(g, t), spout(g, t + 0.25), spout(g, t - 0.25)) > 0.15) return 1; return 0; }
  // De geiser waar deze plek middenin staat, als hij nu spuit
  under(x, y, z, t) { for (const g of this.list) if ((x - g.x) ** 2 + (z - g.z) ** 2 < (g.r + 0.9) ** 2 && y - g.y < 7 && this.power(g, t) > 0.3) return g; return null; }
}

// ---------- kalkterrassen ----------
// Ronde heuvel van trappen met een randje, waar water in blijft staan. Geeft de hoogte boven de grond, 0 = erbuiten
export function terraces(list, x, z) {
  let m = 0; for (const [X, Z, R, high] of list) { const d = Math.hypot(x - X, z - Z); if (d > R * 1.25) continue; const u = 1 - (d + (fbm(x * 0.045 + X, z * 0.045, 3) - 0.5) * R * 0.75) / R; if (u <= 0) continue; const s = 1.7, t = (high * Math.pow(u, 0.85)) / s, f = Math.floor(t), q = t - f; m = Math.max(m, (f + smooth(0, 0.24, q) + 0.14 * smooth(0.2, 0.3, q) * (1 - smooth(0.34, 0.5, q))) * s); } return m;
}

// ---------- het meer en de route ----------
export class Shift {
  // T = gegevens uit tracks.js (ketel), old = hoofdbaan, neu = de nieuwe route over de bodem
  constructor(T, old, neu) {
    Object.assign(this, { x: T.at[0], z: T.at[1], rx: T.rx, rz: T.rz, top: T.level, low: T.low, bed: T.bed, old, neu, t: -1e9, t0: null, threw: null, gone: false, told: -1 });
    const near = (R, i, Q) => { let b = 0, bd = 1e9; for (let k = 0; k < Q.n; k++) { const d = (Q.x[k] - R.x[i]) ** 2 + (Q.z[k] - R.z[i]) ** 2; if (d < bd) { bd = d; b = k; } } return Math.sqrt(bd) - R.w[i] - Q.w[b]; };
    let a = neu.from, b = neu.to; while (near(old, a, neu) < 7) a++; while (near(old, b, neu) < 7) b--; this.a = a; this.b = b; // van hier tot hier ligt de oude weg los van de nieuwe
  }
  at(x, z) { return Math.hypot((x - this.x) / this.rx, (z - this.z) / this.rz) + (fbm(x * 0.022 + 31, z * 0.022 + 8, 3) - 0.5) * 0.3; } // 1 = oever
  // De kom van het meer, in het landschap van na de klap
  carve(h, x, z, n2, n3, eOld, eNew) {
    const q = this.at(x, z); if (q > 1.5) return h; const keep = smooth(1, 7, eOld), road = smooth(0, 7, eNew);
    h = lerp(h, this.bed + 0.5 + (n2 - 0.45) * 3.2 + (n3 - 0.5) * 0.5 + 2.2 * smooth(0.7, 1, q), smooth(1.12, 0.9, q) * keep * road);
    return lerp(h, Math.max(h, this.top + 0.9 + n3 * 0.8), smooth(0.97, 1.03, q) * smooth(1.5, 1.3, q) * road);
  }
  // Van een landschap naar twee: H wordt de grond van voor de klap
  split(H, W, CELL, HALF, { eOld, iOld, sOld, eNew, sNew, ePath, edge, side }) {
    const n = H.length, D = (this.D = new Float32Array(n)), late = (this.late = new Float32Array(n)), R = this.old, e0 = (this.edge0 = edge.slice()), s0 = (this.side0 = side.slice()), e1 = (this.edge1 = edge.slice()), s1 = (this.side1 = side.slice());
    for (let o = 0; o < n; o++) {
      if (eNew[o] < 99 && eNew[o] <= edge[o]) { e0[o] = Math.min(eOld[o], ePath[o]); s0[o] = sOld[o]; }
      const x = (o % W) * CELL - HALF, z = ((o / W) | 0) * CELL - HALF, q = this.at(x, z); if (q > 2.2) continue;
      const n2 = fbm(x * 0.05 + 9, z * 0.05 + 70, 4), n3 = vnoise(x * 0.33 + 5, z * 0.33); let was = H[o], is = was;
      const k = smooth(0.93, 1.05, q) * smooth(0.5, 7, eOld[o]) * smooth(17, 8, eNew[o]); if (k > 0) { was = lerp(was, Math.max(was, this.top + 1.6 + 5 * n2 + 1.6 * n3), k); late[o] = 0.15 + 0.5 * n3; }
      const i = iOld[o]; if (i >= this.a && i <= this.b) { // de oude weg zakt weg, met de strook tussen de weg en het meer
        const far = (i - this.a) * R.step, lake = sOld[o] > 0 ? smooth(24, 12, eOld[o] + 9 * n2) : 0, c = smooth(0, 8, far) * smooth(0, 8, (this.b - i) * R.step) * Math.max(smooth(7.5, 2.5, eOld[o] + 4 * n2), lake) * smooth(3, 9, eNew[o]);
        if (c > 0) { is = Math.min(is, lerp(is, this.bed + 1 + 4.5 * n2 + 2 * n3, c)); if (c > 0.05) late[o] = 0.9 + far / WAVE + 0.35 * n3; if (c > 0.3) { e1[o] = Math.max(6, Math.min(eNew[o], 20)); s1[o] = sNew[o]; } }
      }
      if (was - is > 0.02) { H[o] = was; D[o] = is - was; }
    }
    this.H = H; this.W = W; this.CELL = CELL; this.HALF = HALF; this.end = 0; for (let o = 0; o < n; o++) if (D[o]) this.end = Math.max(this.end, late[o] + FALL);
    this.after = H.map((h, o) => h + D[o]);
  }
  get open() { return this.t >= OPEN; }
  get level() { return lerp(this.top, this.low, smooth(0.2, 4.2, this.t)); } // waterpeil
  // Hoeveel de grond hier nu gezakt is. Zelfde som als in de shader (terrainMaterial): wijzig ze samen
  drop(x, z) {
    if (this.t <= 0) return 0; const { D, late, W, CELL, HALF, t } = this, u = clamp((x + HALF) / CELL, 0, W - 1.001), v = clamp((z + HALF) / CELL, 0, W - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * W + i; if (!D[o] && !D[o + 1] && !D[o + W] && !D[o + W + 1]) return 0;
    const f = (o) => (D[o] ? D[o] * smooth(0, FALL, t - late[o]) : 0); return lerp(lerp(f(o), f(o + 1), a), lerp(f(o + W), f(o + W + 1), a), b);
  }
  // Hoogte van de grond na de klap, voor wat er dan pas staat
  later(x, z) { const { W, CELL, HALF, after: A } = this, u = clamp((x + HALF) / CELL, 0, W - 1.001), v = clamp((z + HALF) / CELL, 0, W - 1.001), i = u | 0, j = v | 0, o = j * W + i; return lerp(lerp(A[o], A[o + 1], u - i), lerp(A[o + W], A[o + W + 1], u - i), v - j); }
  // Wanneer iets langs route R op deze plek te zien is: 0 = altijd, 1 = alleen voor de klap, 2 = alleen erna
  when(R, x, z) { return R === this.neu ? 2 : this.moves(x, z, 1.5) ? 1 : 0; }
  // Zakt hier ooit iets? Dan staat er niets vast op
  moves(x, z, room = 0) { const g = (x, z) => { const i = clamp(Math.round((x + this.HALF) / this.CELL), 0, this.W - 1), j = clamp(Math.round((z + this.HALF) / this.CELL), 0, this.W - 1); return this.D[j * this.W + i] < -0.12; }; return g(x, z) || (room > 0.5 && (g(x + room, z) || g(x - room, z) || g(x, z + room) || g(x, z - room))); }
  depth(x, z, ground) { return this.at(x, z) < 1.25 ? Math.max(0, this.level - ground) : 0; }
  // Rijdt hij op het stuk oude weg dat verdwijnt?
  shore(c) { return c.route === this.old && c.idx >= this.a - 4 && c.idx <= this.b + 4; }
  // In het kokende meer, of in de instorting: daar kom je niet meer uit
  lost(c) { const [x, y, z] = c.p; if (!this.open) return this.depth(x, z, y - 0.6) > 1.3; return this.moves(x, z) && c.route === this.old && c.idx >= this.a && c.idx <= this.b && y < this.top - 1; }
  // Plek op de nieuwe route voor wie op de verdwenen weg stond
  other(i) { const N = this.neu; return clamp(Math.round(((i - N.from) / (N.to - N.from)) * N.n), 4, N.n - 5); }

  // Stenen die meekomen met de klap. Ze liggen daarna op de nieuwe weg, altijd met ruim baan ernaast. field = stenen van de grote geiser op het geiserveld
  plan(life, rocks, field) {
    this.life = life; const put = (R, i, lat, r, v, from, wait) => { const x = R.x[i] - R.tz[i] * lat, z = R.z[i] + R.tx[i] * lat; return { R, i, x, z, r, v, from, wait, trees: [], hit: null, done: false, q: [0, Math.sin(i), 0, Math.cos(i)] }; };
    const N = this.neu; this.stones = rocks.map(([u, lat, r], k) => put(N, Math.round(u * N.n), lat * N.w[Math.round(u * N.n)], r, k % 3, [this.x, this.top, this.z], 0.25 * k));
    if (field) { const M = this.old; this.g = field.g; const g = this.g, near = (x, z) => { let b = 0, bd = 1e9; for (let i = 0; i < M.n; i++) { const d = (M.x[i] - x) ** 2 + (M.z[i] - z) ** 2; if (d < bd) { bd = d; b = i; } } return b; }; this.field = field.list.map(([x, z, r], k) => { const i = near(x, z), lat = (z - M.z[i]) * M.tx[i] - (x - M.x[i]) * M.tz[i]; return put(M, i, lat, r, k % 3, [g[0], 5, g[1]], 0.2 * k); }); } else this.field = [];
    this.reset();
  }
  reset() { this.t0 = null; this.threw = null; this.t = -1e9; this.told = -1; for (const s of [...this.stones, ...this.field]) { s.hit = null; s.done = false; s.rock = null; } }
  set(time) { this.t = this.t0 === null ? -1e9 : time - this.t0; }
  start(boom) { if (this.t0 !== null) return; this.t0 = boom; this.life.active = true; this.life.events.push({ t: 'ketel', n: 0, x: this.x, y: this.top, z: this.z }); this.stones.forEach((s) => this.launch(s, boom + FLY + s.wait)); }
  burst(at) { if (this.threw !== null || !this.field.length) return; this.threw = at; this.life.events.push({ t: 'stoomknal', x: this.g[0], y: 5, z: this.g[1] }); this.field.forEach((s) => this.launch(s, at + FLY + s.wait)); }
  launch(s, hit) { s.hit = hit; const L = this.life, b = (s.rock = L.stone({ x: s.from[0], y: s.from[1] - 8, z: s.from[2], r: s.r, q: s.q, v: s.v }, s)); b.on = b.fly = true; b.w = [5, 2, 4]; L.active = true; L.boulders.push(b); }
  // De host beslist (in je eentje dit toestel); de rest krijgt het door via net.js
  decide(race) {
    const T = race.time, M = this.old, tell = (k, at) => race.net?.report({ t: 'ketel', k, at }); let lead = -1; for (const c of race.cars) if (!c.finished) lead = Math.max(lead, c.total); if (T < 3) return;
    const lap = race.laps > 1 ? 1 : 0, at = (i) => lap + M.prog[i]; // in de tweede ronde, of meteen als er maar een is
    if (this.t0 === null) { const left = (at(this.neu.from) - lead) * M.len; if (left < EARLY && (left < LATE || !race.cars.some((c) => this.shore(c) && !c.wrecked))) { this.start(T + WAKE); tell(-1, T + WAKE); } }
    if (this.threw === null && this.field.length) { const s = this.field[0], left = (M.prog[s.i] - lead) * M.len; if (left < 190 && !race.cars.some((c) => this.field.some((s) => Math.hypot(c.p[0] - s.x, c.p[2] - s.z) < 60))) { this.burst(T); tell(0, T); } } // meteen de eerste keer dat iemand het veld op rijdt
  }
  step(dt, race) {
    if (!race.net || race.net.room.host || race.net.room.closed) this.decide(race); this.set(race.time); const L = this.life;
    if (this.t0 !== null && this.told < 0 && this.t >= 0) { this.told = 1; L.events.push({ t: 'ketel', n: 1, x: this.x, y: this.top, z: this.z }); }
    for (const s of [...this.stones, ...this.field]) if (s.hit !== null && !s.done) { if (race.time < s.hit) this.fly(s, race.time); else this.land(s, race); }
  }
  fly(s, T) { const b = s.rock, [X, Y, Z] = s.from, u = clamp(1 - (s.hit - T) / FLY), y = this.life.w.height(s.x, s.z) + s.r * 0.55, arc = 22, n = [X + (s.x - X) * u, Y - 8 + (y - Y + 8) * u + 4 * arc * u * (1 - u), Z + (s.z - Z) * u]; b.v = [(s.x - X) / FLY, (y - Y + 8) / FLY + (4 * arc * (1 - 2 * u)) / FLY, (s.z - Z) / FLY]; b.p = n; const a = T * 4 + s.i, c = Math.sin(a / 2) * 0.577; b.q = [c, c, c, Math.cos(a / 2)]; }
  land(s, race) {
    const L = this.life, b = s.rock, y = L.w.height(s.x, s.z); s.done = true; b.p = [s.x, y + s.r * 0.55, s.z]; b.q = [...s.q]; b.v = [0, 0, 0]; b.w = [0, 0, 0]; b.fly = false; b.still = b.keep = true; L.events.push({ t: 'dreun', a: 15, r: s.r, x: s.x, y, z: s.z, v: [0, 0, 0] });
    for (const c of race.cars) if (!c.remote && !c.wrecked && !(c.ghost > 0) && Math.hypot(c.p[0] - s.x, c.p[2] - s.z) < s.r + 1 && Math.abs(c.p[1] - y) < 4) c.wreck('steen');
  }
}
