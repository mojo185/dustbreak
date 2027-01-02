// Herhaling na de race: opnemen, de mooiste momenten kiezen en ze afspelen vanuit filmische standpunten. Geen three.js, zodat Node dit kan testen.
// Opnemen kost bijna niets: ongeveer 30 keer per seconde gaat de stand van elke wagen als kale getallen in een vooraf gemaakt blok geheugen.
// Afspelen gebeurt met schaduwwagens (gewone Car-objecten die niet zelf rijden), zodat stof, vuur, deuken en geluid vanzelf weer ontstaan.
import { Car } from './vehicle.js';
import { Race } from './race.js';
import { clamp, lerp, smooth, rng } from './noise.js';

const GAP = 1 / 32, FINE = 1 / 64, BLOCK = 512, BLOCKS = 40; // tijd tussen twee standen (fijner rond een klap), standen per blok, en hoeveel blokken er hooguit bewaard blijven (ruim 10 minuten)
const NF = 3, NI = 14, NB = 17, HOLE = 0.4; // getallen per wagen: plek, dan stand, snelheid, draaiing en wielen, dan bytes. HOLE = langer dan dit niets opgenomen: niet overbruggen
const byte = (v) => Math.max(0, Math.min(255, v + 0.5)) | 0, short = (v) => Math.max(-32767, Math.min(32767, Math.round(v)));

export class Recorder {
  constructor(race) {
    this.race = race; this.n = race.cars.length; this.blocks = []; this.count = 0; this.first = 0; this.last = -1e9; this.hot = -1e9; this.cur = 0;
    this.events = []; this.life = []; this.broken = new Map(); this.stones = new Map(); this.lastHit = race.cars.map(() => [-9, 0]);
  }
  block() { const { n } = this; if (this.blocks.length >= BLOCKS) { this.blocks.shift(); this.first += BLOCK; } this.blocks.push({ t: new Float64Array(BLOCK), storm: new Float32Array(BLOCK), F: new Float32Array(BLOCK * n * NF), I: new Int16Array(BLOCK * n * NI), B: new Uint8Array(BLOCK * n * NB) }); }
  // Aanroepen na het rekenen van de race en voor het verwerken van c.events. views = de wagens in beeld (voor modder op de lak), storm = kracht van de zandstorm
  step(views = null, storm = 0) {
    const { race } = this, T = race.time; if (T < 0) return;
    race.cars.forEach((c, id) => { for (const e of c.events) this.note(c, id, e, T); });
    const L = race.world.life; if (L?.events.length) this.lifeEvents(L, T);
    if (T - this.last < (T < this.hot ? FINE : GAP)) return; this.last = T; if (this.count - this.first >= this.blocks.length * BLOCK) this.block();
    const b = this.blocks[this.blocks.length - 1], k = this.count++ % BLOCK, { F, I, B } = b; b.t[k] = T; b.storm[k] = storm; let f = k * this.n * NF, i = k * this.n * NI, o = k * this.n * NB;
    for (let id = 0; id < this.n; id++) {
      const c = race.cars[id], { p, q, v, w, wheels: W, input: n } = c, V = views?.[id];
      F[f++] = p[0]; F[f++] = p[1]; F[f++] = p[2]; for (let j = 0; j < 4; j++) I[i++] = short(q[j] * 32767); for (let j = 0; j < 3; j++) I[i++] = short(v[j] * 128); for (let j = 0; j < 3; j++) I[i++] = short(w[j] * 1024);
      let flags = (c.boosting ? 16 : 0) | (n.brake > 0.1 ? 32 : 0) | (n.hand ? 64 : 0) | (n.gas > 0.1 ? 128 : 0), carry = 0, whirl = 0;
      for (let j = 0; j < 4; j++) { const h = W[j]; if (h.ground) flags |= 1 << j; I[i++] = short(h.om * 64); B[o + 2 + j] = byte((h.comp / c.spec.L) * 255); B[o + 6 + j] = byte(h.slip * 10); carry = Math.max(carry, h.carry); whirl = Math.max(whirl, h.whirl); }
      B[o] = flags; B[o + 1] = byte(c.steer * 180 + 128); B[o + 10] = byte(carry * 255); B[o + 11] = byte(whirl * 8); B[o + 12] = byte(c.damage * 255); B[o + 16] = byte(c.heat * 255); if (V) { B[o + 13] = byte(V.mud * 255); B[o + 14] = byte(V.dust * 255); B[o + 15] = byte(V.wet.value * 255); } o += NB;
    }
    if (L?.active) for (const s of L.boulders) { // vallende rotsen: alleen opschrijven wat beweegt
      let r = this.stones.get(s); if (!r) this.stones.set(s, (r = { s, born: this.seenStones ? T : -1e9, died: 1e9, log: [T, ...s.p, ...s.q], still: true })); if (s.on && !(s.still && r.still)) r.log.push(T, ...s.p, ...s.q); r.still = s.still;
    }
    if (L?.active) this.seenStones = true;
  }
  note(c, id, e, T) {
    if (e.t === 'hit') { const l = this.lastHit[id]; if ((c.ghost > 0 && !c.wrecked) || (T - l[0] < 0.12 && e.a < l[1] * 1.25)) return; this.lastHit[id] = [T, e.a]; if (e.a > 6) this.hot = T + 0.8; }
    if (e.t === 'wreck') this.hot = T + 2.2;
    this.events.push({ T, id, lap: c.lap, e: { ...e, by: undefined }, by: (e.by ?? (e.t === 'wreck' ? c.by : null))?.id ?? -1 });
  }
  lifeEvents(L, T) {
    for (const e of L.events) this.life.push({ T, e: { ...e, car: undefined }, id: e.car ? e.car.id : -1, things: null });
    if (L.events.some((e) => e.t === 'kapot')) L.things.forEach((o, i) => { if (o.broken && !this.broken.has(i)) { this.broken.set(i, T); const r = this.life.findLast((x) => x.T === T && x.e.t === 'kapot' && x.e.kind === o.kind); if (r) (r.things ??= []).push(i); } });
    if (L.events.some((e) => e.t === 'breekt')) for (const r of this.stones.values()) if (r.died > 1e8 && !L.boulders.includes(r.s)) r.died = T;
  }
  time(i) { return this.blocks[((i - this.first) / BLOCK) | 0].t[i % BLOCK]; }
  get start() { return this.count > this.first ? this.time(this.first) : 0; }
  get end() { return this.count > this.first ? this.time(this.count - 1) : 0; }
  // Laatste stand op of voor tijdstip t. Onthoudt de vorige plek, want meestal is het de volgende.
  find(t) {
    let i = this.cur; if (i >= this.first && i < this.count && this.time(i) <= t) { let n = 0; while (i + 1 < this.count && this.time(i + 1) <= t && n++ < 8) i++; if (n < 8) return (this.cur = i); }
    let a = this.first, b = this.count - 1; while (a < b) { const m = (a + b + 1) >> 1; if (this.time(m) <= t) a = m; else b = m - 1; } return (this.cur = a);
  }
  // Stand van wagen id op tijdstip t: plek, houding en snelheid. raw = ook wijzen waar de rest staat
  at(id, t, out = { p: [0, 0, 0], q: [0, 0, 0, 1], v: [0, 0, 0], w: [0, 0, 0] }) {
    const i = this.find(t), j = Math.min(i + 1, this.count - 1), A = this.blocks[((i - this.first) / BLOCK) | 0], D = this.blocks[((j - this.first) / BLOCK) | 0], a = (i % BLOCK) * this.n + id, d = (j % BLOCK) * this.n + id, ta = A.t[i % BLOCK], h = D.t[j % BLOCK] - ta; let k = h > 0 ? clamp((t - ta) / h) : 0;
    const s = [0, 1, 2].map((m) => D.F[d * NF + m] - A.F[a * NF + m]), far = Math.hypot(...s) > 2.5 + 75 * h; if (far || h > HOLE) k = 0; // teruggezet op de baan: springen, niet glijden
    const k2 = k * k, k3 = k2 * k, h1 = (k3 - 2 * k2 + k) * h, h2 = (k3 - k2) * h, m1 = 3 * k2 - 2 * k3; for (let m = 0; m < 3; m++) { const va = A.I[a * NI + 4 + m] / 128, vb = D.I[d * NI + 4 + m] / 128; out.p[m] = A.F[a * NF + m] + s[m] * m1 + va * h1 + vb * h2; out.v[m] = lerp(va, vb, k); out.w[m] = lerp(A.I[a * NI + 7 + m], D.I[d * NI + 7 + m], k) / 1024; }
    let dot = 0; for (let m = 0; m < 4; m++) dot += A.I[a * NI + m] * D.I[d * NI + m]; let l = 0; for (let m = 0; m < 4; m++) { const q = (out.q[m] = A.I[a * NI + m] * (1 - k) + D.I[d * NI + m] * (dot < 0 ? -k : k)); l += q * q; } l = Math.sqrt(l) || 1; for (let m = 0; m < 4; m++) out.q[m] /= l;
    out.block = k < 0.5 ? A : D; out.o = k < 0.5 ? a : d; out.storm = lerp(A.storm[i % BLOCK], D.storm[j % BLOCK], k); return out;
  }
  // Is er tussen a en b steeds doorgenomen?
  whole(a, b) { if (a < this.start || b > this.end) return false; for (let i = this.find(a), end = this.find(b); i < end; i++) if (this.time(i + 1) - this.time(i) > HOLE) return false; return true; }
}

// ---------- de mooiste momenten ----------
const WHY = { oververhit: 'Motor ontploft', geramd: 'Van de baan geramd', 'door jou': 'Door jou uitgeschakeld', dak: 'Op zijn dak', val: 'Gevallen', geplet: 'Geplet', steen: 'Geraakt door een rots', wand: 'Vol op de wand', rots: 'Tegen de rotsen', lava: 'Verbrand in de lava', container: 'Tegen een container', boot: 'Tegen een boot', boom: 'Tegen een boom' };
export function highlights(rec, max = 6) {
  const { race, events } = rec, me = race.player.id, all = [], speed = (id, t) => Math.hypot(...rec.at(id, Math.max(rec.start, t)).v), next = (id, t, k) => events.find((x) => x.id === id && x.T > t && x.e.t === k)?.T ?? 1e9, who = (x) => `${race.cars[x.id].name}, ronde ${clamp(x.lap + 1, 1, race.laps)}`;
  for (const x of events) {
    const { T, id, e } = x, mine = id === me;
    if (e.t === 'wreck') {
      const v = speed(id, T - 0.1), near = events.filter((o) => o !== x && o.e.t === 'wreck' && Math.abs(o.T - T) < 1.6 && Math.hypot(...rec.at(o.id, T).p.map((q, k) => q - rec.at(id, T).p[k])) < 32).length;
      all.push({ kind: 'crash', id, key: T, from: T - 2.4, to: Math.min(T + 2.5, next(id, T, 'respawn') - 0.06, rec.end), score: 6 + v * 0.13 + (mine ? 5 : e.why === 'door jou' || x.by === me ? 4 : 0) + near * 3 - (e.why === 'oververhit' ? 1.5 : 0), title: WHY[e.why] || 'Total loss', sub: who(x) });
    } else if (e.t === 'land' && e.a > 0.75) {
      const v = speed(id, T - e.a * 0.5), up = T - e.a, roll = events.find((o) => o.id === id && o.e.t === 'roll' && Math.abs(o.T - T) < 0.5); if (v < 9 || next(id, up - 1.2, 'respawn') < T) continue;
      all.push({ kind: 'sprong', id, key: up + e.a * 0.5, air: e.a, up, from: up - 1.1, to: Math.min(T + 1.0, next(id, T, 'respawn') - 0.06, rec.end), score: e.a * 5 + v * 0.08 + (mine ? 3.5 : 0) + (roll ? 6 : 0), title: roll ? 'Barrelroll' : `Sprong van ${Math.round(v * e.a)} meter`, sub: who(x) });
    }
  }
  const out = [], ok = all.filter((c) => { c.from = Math.max(c.from, rec.start, 0.05); return c.to - c.key > 0.35 && c.key - c.from > 0.3 && rec.whole(c.from, c.to); }).sort((a, b) => b.score - a.score), spot = (c) => rec.at(c.id, c.key).p, half = Math.ceil(max * 0.6);
  // Eerst de hoogste scores, met genoeg afwisseling: niet alles van een soort en niet twee keer dezelfde schans. Daarna mag de rest de lege plekken vullen.
  for (const strict of [true, false]) for (const c of ok) {
    if (out.length >= max || out.includes(c) || out.some((o) => c.from < o.to && o.from < c.to)) continue;
    if (strict && (out.filter((o) => o.kind === c.kind).length >= half || (c.kind === 'sprong' && out.some((o) => o.kind === 'sprong' && Math.hypot(...spot(o).map((q, k) => q - spot(c)[k])) < 40)))) continue; if (!strict && out.length >= 4) break; out.push(c);
  }
  return out.sort((a, b) => a.from - b.from);
}

// ---------- de regisseur ----------
// Een shot loopt van t0 tot t1 en geeft op elk tijdstip een camerastand. Omdat de toekomst al vaststaat, wordt vooraf nagerekend of de wagen vrij in beeld blijft.
export class Director {
  constructor(rec, clip, seed = 1) {
    this.rec = rec; this.clip = clip; this.w = rec.race.world; this.r = rng(seed * 131 + 7); this.big = Math.max(1, rec.race.cars[clip.id].spec.view.big * 0.92); this.end = Math.min(rec.end, clip.to + 0.3);
    const p = rec.at(clip.id, clip.key).p, near = (l, m) => l.filter((o) => (o.x - p[0]) ** 2 + (o.z - p[2]) ** 2 < m * m), W = this.w; this.rocks = near(W.rocks, 110).filter((k) => k.r > 0.5); for (const s of W.life?.cargo?.items || []) if (s.hit !== null && s.hit < clip.key + 1) for (const k of [-0.6, 0, 0.6]) this.rocks.push({ x: s.x + Math.sin(s.face) * s.half[2] * k, z: s.z + Math.cos(s.face) * s.half[2] * k, y: s.rest.p[1], r: 1.9 }); this.trees = near(W.trees, 110); this.folk = near(W.life?.crowd || [], 60); this.big3 = [W.arch, W.belt, W.ruin, W.log, W.lift].filter(Boolean); this.things = near(W.life?.things || [], 60);
    const cut = clip.kind === 'crash' ? clip.key - 0.8 : clip.up - 0.12, two = cut - clip.from > 0.7; this.shots = two ? [this.ride(clip.from, cut), this.stand(cut, clip.to)] : [this.stand(clip.from, clip.to)];
    this.shots = this.shots.map((s, i) => s || this.ride(...(two ? (i ? [cut, clip.to] : [clip.from, cut]) : [clip.from, clip.to])));
  }
  car(t) { return this.rec.at(this.clip.id, clamp(t, this.rec.start, this.end)); }
  // Hoeveel van de tijd staat er niets tussen camera en wagen, en rijdt niemand door de camera heen? 0 tot 1
  clear(pos, t0, t1) {
    let n = 0, ok = 0; const { w, rec } = this; for (let t = t0; t <= t1; t += 0.16) {
      n++; const c = pos(t), p = this.car(t).p, dx = p[0] - c[0], dy = p[1] + 0.5 - c[1], dz = p[2] - c[2], l2 = dx * dx + dz * dz || 1; if (w.height(c[0], c[2]) > c[1] - 0.25 || dx * dx + dy * dy + dz * dz < (2.5 * this.big) ** 2) continue; let free = true;
      for (let k = 0.08; k < 0.94 && free; k += 0.07) if (w.height(c[0] + dx * k, c[2] + dz * k) > c[1] + dy * k || w.cave?.solid(c[0] + dx * k, c[1] + dy * k, c[2] + dz * k)) free = false;
      for (const [l, r] of [[this.rocks, (o) => o.r], [this.trees, (o) => o.trunk + 0.15]]) for (const o of l) { if (!free) break; const k = clamp(((o.x - c[0]) * dx + (o.z - c[2]) * dz) / l2, 0, 0.92), R = r(o) + (k ? 0 : 0.6); if ((c[0] + dx * k - o.x) ** 2 + (c[2] + dz * k - o.z) ** 2 < R * R && (o.trunk || c[1] + dy * k < o.y + o.r)) free = false; }
      for (let id = 0; id < rec.n && free; id++) if (id !== this.clip.id) { const o = rec.at(id, t).p; if ((o[0] - c[0]) ** 2 + (o[1] - c[1]) ** 2 + (o[2] - c[2]) ** 2 < 6.5) free = false; }
      if (free) ok++;
    } return n ? ok / n : 0;
  }
  // Vaste camera langs de baan die de wagen volgt en inzoomt
  stand(t0, t1) {
    const { clip, w, big } = this, crash = clip.kind === 'crash', A = this.car(crash ? clip.key + 0.35 : lerp(clip.key, clip.to, 0.45)), a0 = this.car(t0).p, head = Math.atan2(A.p[0] - a0[0], A.p[2] - a0[2]), list = [];
    for (let i = 0; i < 14; i++) for (const d of [6.5, 9.5, 13.5]) {
      const a = head + ((i + this.r() * 0.8) / 14) * 6.283, x = A.p[0] + Math.sin(a) * d * big, z = A.p[2] + Math.cos(a) * d * big, g = w.top(x, z), up = [0.55, 1.3, 2.8][(this.r() * 3) | 0] * Math.sqrt(big); if (Math.abs(g - A.p[1]) > 6 || Math.abs(x) > 480 || Math.abs(z) > 480) continue;
      if (this.folk.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < 5) || this.things.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < 9) || this.big3.some((o) => Math.hypot(o.x - x, o.z - z) < (o.half || 6) + 6)) continue;
      const c = [x, g + up, z], far = Math.max(...[t0, t1].map((t) => { const p = this.car(t).p; return Math.hypot(p[0] - x, p[2] - z); })), sun = w.sunAt ? w.sunAt(x, z) : 1; if (far > 75) continue; /* te ver weg: dan liever een camera die meerijdt */ list.push([this.clear(() => c, t0, t1) * 10 + Math.cos(a - head) * 1.1 + (d < 13 ? 0.7 : 0) + sun * 0.5 - Math.max(0, far - 32) * 0.09 + this.r() * 0.9, c]);
    }
    list.sort((a, b) => b[0] - a[0]); if (!list.length || list[0][0] < 7.4) return null; const c = list[0][1]; return { kind: 'vast', t0, t1, pos: () => [...c], zoom: 1 };
  }
  // Camera die met de wagen meerijdt: ernaast, ervoor of erboven
  ride(t0, t1) {
    const { big } = this, dir = (t) => { const a = this.car(t - 0.35).p, b = this.car(t + 0.35).p, l = Math.hypot(b[0] - a[0], b[2] - a[2]); if (l > 0.6 && l < 60) return [(b[0] - a[0]) / l, (b[2] - a[2]) / l]; const q = this.car(t).q, x = 2 * (q[0] * q[2] + q[1] * q[3]), z = 1 - 2 * (q[0] ** 2 + q[1] ** 2), m = Math.hypot(x, z) || 1; return [x / m, z / m]; };
    const mk = (f0, f1, l, h, zoom) => (t) => { const k = clamp((t - t0) / (t1 - t0 || 1)), f = lerp(f0, f1, k) * big, [dx, dz] = dir(t), P = this.car(t).p, y = (this.car(t - 0.25).p[1] + P[1] + this.car(t + 0.25).p[1]) / 3, x = P[0] + dx * f - dz * l * big, z = P[2] + dz * f + dx * l * big; return [x, Math.max(y + h * big, this.w.top(x, z) + 0.45), z]; }, list = [];
    for (const s of [-1, 1]) for (const [f0, f1, l, h] of [[2.6, 0.4, 4.4, 0.35], [6.8, 5.2, 1.7, 0.2], [-3.2, 1.5, 4.0, 0.6], [-7.5, -6.4, 1.2, 1.5]]) { const pos = mk(f0, f1, l * s, h); list.push([this.clear(pos, t0, t1) * 10 + this.r() * 2.2 - (f0 < -7 ? 0.8 : 0), pos]); }
    { const pos = mk(-9, -7, 0.5, 4.6); list.push([this.clear(pos, t0, t1) * 10 - 0.4 + this.r(), pos]); } list.sort((a, b) => b[0] - a[0]); return { kind: 'mee', t0, t1, pos: list[0][1], zoom: 1.12 };
  }
  // Camerastand op tijdstip t, in de vorm die moveCamera() in main.js verwacht
  view(t, aspect) {
    const n = this.shots.length > 1 && t >= this.shots[1].t0 ? 1 : 0, s = this.shots[n], p = s.pos(t), T = [0, 0, 0]; for (const [e, k] of [[-0.05, 0.35], [0.05, 0.4], [0.14, 0.25]]) { const q = this.car(t + e).p, c = this.car(t).p, far = Math.hypot(q[0] - c[0], q[2] - c[2]) > 15; for (let i = 0; i < 3; i++) T[i] += (far ? c : q)[i] * k; } T[1] += 0.25;
    const d = Math.hypot(T[0] - p[0], T[1] - p[1], T[2] - p[2]), R = this.w.routes; let best = 1e9, route = R[0], idx = 0; for (const Q of R) for (let i = 0; i < Q.n; i++) { const e = (Q.x[i] - p[0]) ** 2 + (Q.z[i] - p[2]) ** 2; if (e < best) { best = e; route = Q; idx = i; } }
    return { p, t: T, n, fov: clamp(((2 * Math.atan((3.1 * this.big * s.zoom) / d) * 180) / Math.PI) * (aspect < 0.9 ? 1.8 : 1), 20, aspect < 0.9 ? 94 : 66), roll: Math.sin(t * 1.3 + n * 2) * 0.012, route, idx, dist: Math.sqrt(best) };
  }
}

// ---------- afspelen ----------
export class Replay {
  constructor(rec, clips) {
    const real = (this.real = rec.race), w = real.world; this.rec = rec; this.clips = clips; this.t = 0; this.clip = null; this.i = -1; this.shot = -1;
    this.cars = real.cars.map((c) => { const g = new Car(c.type, w); Object.assign(g, { id: c.id, look: c.look, model: c.model, name: c.name, isPlayer: false, human: c.human, route: w.main, idx: 0, prog: 0, lap: 0, total: 0, lat: 0, dist: 0, finished: 0, second: false, focus: false }); g.at = rec.at(c.id, 0); return g; });
    // staat overal op de plek van de echte race: alles wat tekent of klinkt, kijkt alleen naar deze velden
    this.race = { world: w, cars: this.cars, player: this.cars[real.player.id], order: [], time: 0, laps: real.laps, seed: real.seed, net: null, finishOrder: [], news: null, replay: true, track: Race.prototype.track };
    this.L = w.life; if (this.L) { this.old = { boulders: this.L.boulders, active: this.L.active, broken: this.L.things.map((o) => o.broken) }; this.stones = [...rec.stones.values()].map((r) => ({ ...r, b: { ...r.s, p: [...r.s.p], q: [...r.s.q], v: [0, 0, 0] } })); if (this.stones.length) this.L.boulders = this.stones.map((r) => r.b); this.L.events.length = 0; }
  }
  // Hoe snel de tijd loopt: traag rond de klap of halverwege de sprong
  speed(t = this.t) { const c = this.clip; if (!c) return 1; if (c.kind === 'crash') return lerp(1, 0.24, smooth(c.key - 0.3, c.key - 0.08, t) * (1 - smooth(c.key + 0.75, c.key + 1.35, t))); const h = c.air * 0.24; return lerp(1, 0.3, smooth(c.key - h - 0.12, c.key - h, t) * (1 - smooth(c.key + h, c.key + h + 0.2, t))); }
  get done() { return this.t >= this.clip.to; }
  load(i) { this.i = i; this.clip = this.clips[i]; this.dir = new Director(this.rec, this.clip, i + 1); for (const c of this.cars) c.focus = false; const f = this.cars[this.clip.id]; f.focus = true; this.race.player = f; this.race.order = [f]; this.shot = -1; return this; }
  // Klaarzetten op tijdstip t, met alles wat toen al kapot was
  seek(t) {
    this.t = this.race.time = t; const { rec, L } = this; for (const c of this.cars) { let w = null; for (const x of rec.events) if (x.T <= t && x.id === c.id) { if (x.e.t === 'wreck') w = x; else if (x.e.t === 'respawn') w = null; } c.wreckAt = w ? w.T : null; c.why = w?.e.why; c.second = !!w && t - w.T > 0.7; c.events.length = 0; c.air = 0; this.pose(c, 0); }
    const f = this.race.player; { let b = 1e9; for (const Q of this.race.world.routes) for (let i = 0; i < Q.n; i++) { const d = (Q.x[i] - f.p[0]) ** 2 + (Q.z[i] - f.p[2]) ** 2; if (d < b) { b = d; f.route = Q; f.idx = i; } } f.prog = f.route.prog[f.idx]; }
    this.ev = rec.events.findIndex((x) => x.T > t); if (this.ev < 0) this.ev = rec.events.length; this.lv = rec.life.findIndex((x) => x.T > t); if (this.lv < 0) this.lv = rec.life.length;
    if (L) { L.events.length = 0; L.things.forEach((o, i) => { if ((rec.broken.get(i) ?? 1e9) > t) L.stand(o); }); for (const h of L.heli) h.new = true; this.roll(); }
  }
  pose(c, dt) {
    this.race.world.clock = this.t; const s = this.rec.at(c.id, this.t, c.at), { B, I } = s.block, o = s.o * NB, n = s.o * NI, S = c.spec, w = c.world, k = B[o]; for (let i = 0; i < 3; i++) { c.p[i] = s.p[i]; c.v[i] = s.v[i]; c.w[i] = s.w[i]; } for (let i = 0; i < 4; i++) c.q[i] = s.q[i]; c.axes(); const { p, x, u, f } = c;
    c.speed = c.v[0] * f[0] + c.v[1] * f[1] + c.v[2] * f[2]; c.boosting = !!(k & 16); c.input.brake = k & 32 ? 1 : 0; c.input.hand = !!(k & 64); c.input.gas = k & 128 ? 1 : 0; c.steer = (B[o + 1] - 128) / 180; c.damage = B[o + 12] / 255; c.heat = B[o + 16] / 255; c.wrecked = c.wreckAt === null ? 0 : Math.max(0.0001, this.t - c.wreckAt); let ground = 0, mud = 0, wat = 0, wade = 0;
    c.wheels.forEach((h, i) => {
      h.comp = (B[o + 2 + i] / 255) * S.L; h.slip = B[o + 6 + i] / 10; h.carry = B[o + 10] / 255; h.whirl = B[o + 11] / 8; h.om = I[n + 10 + i] / 64; h.spin += h.om * dt; h.ground = !!(k & (1 << i)); if (!h.ground) return; ground++;
      const d = S.L + h.R - h.comp, X = S.bike ? 0 : h.x; h.px = p[0] + x[0] * X + u[0] * (h.y - d) + f[0] * h.z; h.py = p[1] + x[1] * X + u[1] * (h.y - d) + f[1] * h.z; h.pz = p[2] + x[2] * X + u[2] * (h.y - d) + f[2] * h.z; h.mud = w.mudAt(h.px, h.pz); h.water = w.waterAt ? Math.max(0, w.waterAt(h.px, h.pz) - (w.soil ? w.soil.at(h.px, h.pz) : 0)) : 0; mud += h.mud; wat += Math.min(1, h.water * 4); wade += h.water;
    });
    c.ground = ground; if (S.bike && dt > 0) c.ride(dt, (-(c.w[0] * u[0] + c.w[1] * u[1] + c.w[2] * u[2]) * c.speed) / 13.5); c.inMud = mud / 4; c.inWater = wat / 4; c.wade = wade / 4; c.air = ground ? 0 : c.air + dt; if (ground) c.kind = w.kindAt ? w.kindAt(p[0], p[2]) : 0.45;
  }
  roll(dt = 0) { // vallende rotsen op hun plek van toen
    const { L, t } = this; if (!L) return; L.fury?.at(t); L.shift?.set(t); L.active = this.stones.length > 0;
    L.boulders = this.stones.length ? this.stones.filter((r) => t >= r.born && t < r.died).map((r) => {
      const { log: G, b } = r; let i = 0, j = G.length / 8 - 1; while (i < j) { const m = (i + j + 1) >> 1; if (G[m * 8] <= t) i = m; else j = m - 1; } const a = i * 8, z = Math.min(i + 1, G.length / 8 - 1) * 8, h = G[z] - G[a], k = h > 0 && h < HOLE ? clamp((t - G[a]) / h) : 0; let dot = 0, l = 0; for (let m = 4; m < 8; m++) dot += G[a + m] * G[z + m];
      for (let m = 0; m < 3; m++) { b.p[m] = lerp(G[a + 1 + m], G[z + 1 + m], k); b.v[m] = h > 0 && h < HOLE ? (G[z + 1 + m] - G[a + 1 + m]) / h : 0; } for (let m = 0; m < 4; m++) { b.q[m] = lerp(G[a + 4 + m], G[z + 4 + m] * (dot < 0 ? -1 : 1), k); l += b.q[m] ** 2; } l = Math.sqrt(l) || 1; for (let m = 0; m < 4; m++) b.q[m] /= l; b.on = true; b.still = !(h > 0 && h < HOLE); return b;
    }) : this.old.boulders; if (dt) L.settle(dt);
  }
  // Een stap verder: wagens op hun plek, en alles wat in deze stap gebeurde komt weer als gebeurtenis langs
  step(dt) {
    const { rec, L } = this; this.t = this.race.time = this.t + dt;
    for (; this.ev < rec.events.length && rec.events[this.ev].T <= this.t; this.ev++) { const x = rec.events[this.ev], c = this.cars[x.id]; if (x.e.t === 'finish') continue; if (x.e.t === 'wreck') { c.wreckAt = x.T; c.why = x.e.why; } if (x.e.t === 'respawn') { c.wreckAt = null; c.second = false; } c.events.push({ ...x.e, by: this.cars[x.by] }); }
    for (const c of this.cars) this.pose(c, dt); this.race.track(this.race.player);
    if (L) { for (; this.lv < rec.life.length && rec.life[this.lv].T <= this.t; this.lv++) { const x = rec.life[this.lv]; if (x.e.t !== 'kapot') L.events.push({ ...x.e }); else for (const i of x.things || []) L.smash(L.things[i], this.cars[x.id]); } this.roll(dt); }
  }
  get storm() { return this.race.player.at.storm; }
  mud(id) { const s = this.cars[id].at, o = s.o * NB, B = s.block.B; return [B[o + 13] / 255, B[o + 14] / 255, B[o + 15] / 255]; }
  // Klappen sinds de laatste keer dat deze wagen heel was, om de deuken van toen terug te zetten
  scars(id, t) { let l = []; for (const x of this.rec.events) { if (x.T > t) break; if (x.id !== id) continue; if (x.e.t === 'respawn') l = []; else if (x.e.t === 'hit' || x.e.t === 'wreck') l.push(x); } return l; }
  view(aspect) { const v = this.dir.view(this.t, aspect); v.cut = v.n !== this.shot; this.shot = v.n; return v; }
  // De echte race terugzetten
  close() { this.race.world.clock = this.real.time; this.race.world.gale = 0; const { L } = this; if (!L) return; L.fury?.at(Infinity); L.shift?.set(this.real.time); L.events.length = 0; L.boulders = this.old.boulders; L.active = this.old.active; L.things.forEach((o, i) => { if (this.old.broken[i] && !o.broken) { o.broken = true; for (const p of o.pieces) p.p[1] = -60; } else if (!this.old.broken[i] && o.broken) L.stand(o); }); for (const h of L.heli) h.new = true; }
}
