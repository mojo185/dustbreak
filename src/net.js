// Samen racen: de kamer, een gelijke klok en auto's die op een ander toestel rijden. Geen three.js, zodat Node dit kan testen.
// Hoe de toestellen elkaar bereiken staat hier niet in. Een verbinding ('lijn') is een object met:
//   host        true voor wie de kamer opent
//   send(id, data, snel)  tekst of bytes sturen; snel = mag onderweg verdwijnen
//   close()     alles sluiten
//   open(id), data(id, data), shut(id)   worden door de kamer ingevuld en door de lijn aangeroepen
// Iedereen is alleen met de host verbonden, en die stuurt alles door. Zo hoeft maar een verbinding per vriend te lukken.
import { Car, SPECS, G } from './vehicle.js';
import { Driver, DRIVERS, MAX_RACERS, cleanLevel } from './driver.js';
import { TRACKS } from './tracks.js';
import { WAKE } from './eruption.js';
import { cleanLight } from './light.js';
import { cleanModel } from './garage.js';
import { clamp } from './noise.js';

export const PROTO = 23, MAX = MAX_RACERS, RATE = 20; // PROTO ophogen zodra berichten of rijgedrag veranderen: oud en nieuw kunnen niet samen rijden
export const CODE = 8; // letters in een kamercode
const SIZE = 46,  LOST = 1.2, WHY = ['', 'oververhit', 'geramd', 'dak', 'val', 'geplet', 'steen', 'wand', 'rots', 'door jou', 'lava', 'container', 'boot', 'boom'];
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // zonder I en O, die lijken op 1 en 0
export const newCode = () => [...crypto.getRandomValues(new Uint32Array(CODE))].map((v) => LETTERS[v % LETTERS.length]).join('');
export const cleanCode = (t) => String(t).toUpperCase().replace(/[^A-Z]/g, '').slice(0, CODE);
export const cleanName = (t) => (typeof t === 'string' ? t.replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 12) : '') || 'Gast';
const cleanType = (t) => (typeof t === 'string' && Object.hasOwn(SPECS, t) ? t : 'pickup');

// ---------- een auto in 46 bytes ----------
export function pack(cars, time) {
  const b = new ArrayBuffer(5 + cars.length * SIZE), d = new DataView(b); d.setUint8(0, 1); d.setFloat32(1, time, true); let o = 5;
  const i16 = (v, k) => { d.setInt16(o, clamp(Math.round(v * k), -32767, 32767), true); o += 2; }, f32 = (v) => { d.setFloat32(o, v, true); o += 4; }, u8 = (v) => d.setUint8(o++, v);
  for (const c of cars) {
    u8(c.id); u8((c.wrecked ? 1 : 0) | (c.input.boost ? 2 : 0) | (c.input.hand ? 4 : 0) | (c.ground ? 8 : 0)); u8(c.respawns & 255); u8(Math.max(0, WHY.indexOf(c.why)));
    for (const v of c.p) f32(v); for (const v of c.q) i16(v, 32767); for (const v of c.v) i16(v, 256); for (const v of c.w) i16(v, 1024);
    d.setInt8(o++, Math.round(clamp(c.input.steer, -1, 1) * 127)); u8(clamp(c.input.gas) * 255); u8(clamp(c.input.brake) * 255); u8(clamp(c.heat) * 255); u8(clamp(c.damage) * 255); d.setInt8(o++, c.lap); f32(c.finished || 0);
  }
  return b;
}
// Geeft null bij alles wat niet klopt: wat binnenkomt is van een ander toestel
export function unpack(b) {
  if (!(b instanceof ArrayBuffer) || b.byteLength < 5 + SIZE || (b.byteLength - 5) % SIZE || b.byteLength > 5 + MAX * SIZE) return null;
  const d = new DataView(b), time = d.getFloat32(1, true), cars = []; if (d.getUint8(0) !== 1 || !Number.isFinite(time)) return null; let o = 5;
  const i16 = (k) => { o += 2; return d.getInt16(o - 2, true) / k; }, f32 = () => { o += 4; return d.getFloat32(o - 4, true); }, u8 = () => d.getUint8(o++);
  while (o < b.byteLength) {
    const s = { id: u8(), flags: u8(), respawns: u8(), why: WHY[u8()] || '', p: [f32(), f32(), f32()], q: [i16(32767), i16(32767), i16(32767), i16(32767)], v: [i16(256), i16(256), i16(256)], w: [i16(1024), i16(1024), i16(1024)], steer: d.getInt8(o++) / 127, gas: u8() / 255, brake: u8() / 255, heat: u8() / 255, damage: u8() / 255, lap: d.getInt8(o++), finished: f32() };
    const l = Math.hypot(...s.q); if (s.id >= MAX || !(l > 0.5) || !s.p.every((v) => Math.abs(v) < 4000) || !(s.finished >= 0 && s.finished < 36000)) return null;
    s.q = s.q.map((v) => v / l); cars.push(s);
  }
  return { time, cars };
}

// ---------- de kamer ----------
// on: { change(), start(plan), gone(), error(tekst) }. Alle meldingen zijn optioneel.
export class Room {
  constructor(line, me, on = {}, clock = () => performance.now()) {
    this.line = line; this.host = line.host; this.on = on; this.clock = clock; this.play = null; this.closed = false; this.plan = null;
    this.offset = 0; this.pings = []; this.nextPing = -Infinity; this.hostId = null; this.track = Object.keys(TRACKS)[0]; this.laps = 2; this.light = 'dag'; this.ready = null; this.bots = 7; this.level = 'normaal'; this.types = this.models = () => []; /* host: voertuigen van de bots */ this.windy = () => true; /* host: mag de orkaan komen */
    this.me = { id: this.host ? 'host' : null, name: cleanName(me.name), type: cleanType(me.type), model: cleanModel(me.model), track: null, light: null }; this.players = this.host ? [this.me] : [];
    line.open = (id) => this.opened(id); line.shut = (id) => this.lost(id); line.data = (id, d) => this.receive(id, d);
  }
  now() { return this.clock() + this.offset; } // de klok van de host, in milliseconden
  get synced() { return this.host || this.pings.length >= 3; }
  tell(id, m) { this.line.send(id, JSON.stringify(m), false); }
  all(m, not = null) { for (const p of this.players) if (p.id !== 'host' && p.id !== not) this.tell(p.id, m); }
  opened(id) { if (this.host || this.hostId !== null) return; this.hostId = id; this.tell(id, { t: 'hoi', v: PROTO, name: this.me.name, type: this.me.type, model: this.me.model }); if (this.ready) this.loaded(...this.ready); this.tick(); }
  lost(id) {
    if (this.closed) return;
    if (!this.host) { if (id !== this.hostId) return; this.closed = true; this.play?.alone(); this.on.gone?.(); return; }
    const i = this.players.findIndex((p) => p.id === id); if (i < 0) return; const [gone] = this.players.splice(i, 1); this.play?.left(id); this.on.left?.(gone.name); this.share();
  }
  // Regelmatig aanroepen: houdt de klok gelijk
  tick() { if (this.host || this.closed || this.hostId === null) return; const t = this.clock(); if (t < this.nextPing) return; this.nextPing = t + (this.pings.length < 6 ? 120 : this.play ? 2000 : 60000) /* in de wachtkamer bijna stil, zodat het tussenstation kan slapen */; this.tell(this.hostId, { t: 'ping', a: t }); }
  share() { for (const p of this.players) if (p.id !== 'host') this.tell(p.id, { t: 'kamer', you: p.id, players: this.players, track: this.track, laps: this.laps, light: this.light, bots: this.seats, level: this.level, busy: !!this.play }); this.on.change?.(); }
  setTrack(id, laps = TRACKS[id].laps) { if (!this.host) return; this.track = id; this.laps = laps; this.share(); }
  setLight(k) { if (!this.host) return; this.light = cleanLight(k); this.share(); } // iedereen rijdt in hetzelfde licht en weer
  setBots(n) { if (!this.host) return; this.bots = clamp(n | 0, 0, MAX - 1); this.share(); }
  setLevel(k) { if (!this.host) return; this.level = cleanLevel(k); this.share(); } // hoe goed de bots rijden
  get seats() { return Math.min(this.bots, MAX - this.players.length); } // zoveel bots passen er nog bij
  // Een toestel meldt welke baan het geladen heeft. De host start pas als iedereen zover is.
  loaded(track, light) { this.ready = [track, light]; this.me.track = track; this.me.light = light; if (this.host) this.share(); else if (this.hostId !== null) this.tell(this.hostId, { t: 'klaar', track, light }); }
  isReady(p) { return p.track === this.track && p.light === this.light; }
  get allReady() { return this.players.every((p) => this.isReady(p)); }
  setType(type, model = 0) { this.me.type = cleanType(type); this.me.model = cleanModel(model); if (this.host) this.share(); else if (this.hostId !== null) this.tell(this.hostId, { t: 'auto', type: this.me.type, model: this.me.model }); }
  leave() { if (this.closed) return; this.closed = true; this.play = null; this.line.close(); }

  // Host: verdeel de startplekken en noem een tijdstip dat voor iedereen gelijk is. lead = milliseconden tot groen licht.
  start(lead = 6000, seed = (Math.random() * 1e6) | 0) {
    if (!this.host || this.play) return;
    const looks = [7, 8, 9, 10, 11, 0, 1, 2, 3, 4, 5, 6], people = this.players.map((p, k) => ({ name: p.name, type: p.type, model: p.model, own: p.id, human: true, look: looks[k] })), free = [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11].filter((l) => !people.some((p) => p.look === l));
    const types = this.types(), models = this.models(), crew = [...DRIVERS.slice(0, this.seats).map((d, k) => ({ name: d.name, type: cleanType(types[k] || d.type), model: cleanModel(models[k]), own: 'host', human: false, look: free[k] })), ...people.reverse()]; // bots vooraan, de host als laatste
    const plan = { t: 'start', seed, track: this.track, laps: this.laps, light: this.light, level: this.level, windy: !!this.windy(), at: this.now() + lead, crew }; this.all(plan); this.begin(plan); this.share();
  }
  begin(m) { this.plan = { seed: m.seed, track: m.track, laps: m.laps, light: cleanLight(m.light), level: cleanLevel(m.level), windy: m.windy !== false, at: m.at, crew: m.crew.map((c) => ({ ...c, me: c.human && c.own === this.me.id })) }; this.play = new Play(this, this.plan); this.nextPing = -Infinity; this.on.start?.(this.plan); }
  // Terug naar de kamer na een race. De host neemt iedereen mee.
  back() { this.play?.detach(); this.play = null; this.plan = null; if (this.host) { this.all({ t: 'terug' }); this.share(); } else this.on.change?.(); }

  receive(id, data) {
    if (this.closed) return;
    if (typeof data !== 'string') { this.play?.state(id, data); return; }
    if (data.length > 4096) return; let m; try { m = JSON.parse(data); } catch { return; } if (!m || typeof m !== 'object') return;
    if (this.host) this.fromGuest(id, m); else if (id === this.hostId) this.fromHost(m);
  }
  fromGuest(id, m) {
    const p = this.players.find((q) => q.id === id);
    if (m.t === 'hoi') { if (p) return; const no = m.v !== PROTO ? 'versie' : this.players.length >= MAX ? 'vol' : this.play ? 'bezig' : ''; if (no) { this.tell(id, { t: 'nee', why: no }); return; } this.players.push({ id, name: this.unique(cleanName(m.name)), type: cleanType(m.type), model: cleanModel(m.model), track: null, light: null }); this.share(); return; }
    if (!p) return;
    if (m.t === 'ping' && Number.isFinite(m.a)) this.tell(id, { t: 'pong', a: m.a, b: this.clock() });
    else if (m.t === 'auto') { p.type = cleanType(m.type); p.model = cleanModel(m.model); this.share(); }
    else if (m.t === 'klaar') { p.track = Object.hasOwn(TRACKS, m.track) ? m.track : null; p.light = cleanLight(m.light); this.share(); }
    else if (m.t === 'klap' || m.t === 'rots') this.play?.message(id, m);
  }
  unique(name) { let n = name, k = 2; while (this.players.some((p) => p.name === n) || DRIVERS.some((d) => d.name === n)) n = `${name.slice(0, 10)} ${k++}`; return n; }
  fromHost(m) {
    if (m.t === 'pong') { if (!Number.isFinite(m.a) || !Number.isFinite(m.b)) return; const t = this.clock(), rtt = t - m.a; if (rtt < 0) return; this.pings.push({ rtt, off: m.b + rtt / 2 - t }); if (this.pings.length > 12) this.pings.shift(); const best = this.pings.reduce((a, b) => (b.rtt < a.rtt ? b : a)); this.offset = best.off; this.rtt = best.rtt; }
    else if (m.t === 'kamer') { if (!Array.isArray(m.players) || m.players.length > MAX || !Object.hasOwn(TRACKS, m.track)) return; this.me.id = String(m.you); this.players = m.players.map((p) => ({ id: String(p.id), name: cleanName(p.name), type: cleanType(p.type), model: cleanModel(p.model), track: String(p.track), light: String(p.light) })); this.track = m.track; this.laps = clamp(m.laps | 0, 1, 9); this.light = cleanLight(m.light); this.bots = clamp(m.bots | 0, 0, MAX - 1); this.level = cleanLevel(m.level); this.busy = !!m.busy; this.on.change?.(); }
    else if (m.t === 'start') { if (this.play || !Array.isArray(m.crew) || m.crew.length < 2 || m.crew.length > MAX || !Object.hasOwn(TRACKS, m.track) || !Number.isFinite(m.at) || !Number.isFinite(m.seed)) return; const crew = m.crew.map((c) => ({ name: cleanName(c?.name), type: cleanType(c?.type), model: cleanModel(c?.model), own: String(c?.own), human: !!c?.human, look: clamp(c?.look | 0, 0, 11) })); if (crew.filter((c) => c.human && c.own === this.me.id).length !== 1) return; this.begin({ seed: m.seed, track: m.track, laps: clamp(m.laps | 0, 1, 9), light: m.light, level: m.level, windy: m.windy !== false, at: m.at, crew }); }
    else if (m.t === 'nee') { this.closed = true; this.line.close(); this.on.error?.({ versie: 'Jullie hebben niet dezelfde versie van het spel. Herlaad allebei de pagina.', vol: 'Deze kamer is vol.', bezig: 'De race is al begonnen. Probeer het zo nog eens.' }[m.why] || 'Meedoen lukt niet.'); }
    else if (m.t === 'terug') { if (this.play) this.back(); }
    else this.play?.message(this.hostId, m);
  }
}

// ---------- de race zelf ----------
// Elk toestel rekent zijn eigen auto uit, de host ook de computerrijders. De rest rijdt hier gewoon mee met dezelfde
// besturing en natuurkunde, en schuift ongemerkt naar de plek die binnenkomt. Zo kloppen stof, sporen en geluid vanzelf.
export class Play {
  constructor(room, plan) { this.room = room; this.plan = plan; this.race = null; this.sent = -1; this.inbox = []; this.claims = new Map(); }
  attach(race) {
    this.race = race; race.net = this; race.time = this.time(); race.windy = this.plan.windy; race.level = this.plan.level;
    for (const c of race.cars) { const m = this.plan.crew[c.id]; c.own = m.own; if (m.own !== this.room.me.id) this.makeRemote(c); }
    this.life = race.world.life; if (this.life) { const orig = this.life.drop; this.life.drop = (z) => { if (z.done) return; orig.call(this.life, z); this.report({ t: 'rots', z: this.life.zones.indexOf(z) }); }; this.rawDrop = orig; }
    return race;
  }
  detach() { if (this.life) delete this.life.drop; if (this.race) this.race.net = null; this.race = null; }
  time() { return (this.room.now() - this.plan.at) / 1000; }
  report(m) { if (this.room.closed) return; if (this.room.host) this.room.all(m); else this.room.tell(this.room.hostId, m); }

  makeRemote(c) {
    c.remote = { t: -99, at: -99, fix: [0, 0, 0], turn: [0, 0, 0] };
    // Alleen de eigenaar beslist of een auto kapot is. Wie hem hier sloopt, meldt dat aan de eigenaar.
    c.wreck = (why) => { if (c.wrecked || c.ghost > 0 || (why !== 'door jou' && why !== 'geplet')) return; const last = this.claims.get(c.id) ?? -9; if (this.race.time - last < 1.5) return; this.claims.set(c.id, this.race.time); this.report({ t: 'klap', car: c.id, by: this.race.player.id, why: why === 'geplet' ? why : 'geramd' }); };
  }
  makeLocal(c) { if (!c.remote) return; c.remote = null; delete c.wreck; c.own = this.room.me.id; c.ai = new Driver(c, c.human ? null : DRIVERS[c.id], this.race); c.ai.reset(); }
  // Een vriend valt weg: de host laat de computer zijn auto uitrijden
  left(id) { if (this.race) for (const c of this.race.cars) if (c.own === id) { this.makeLocal(c); c.own = 'host'; this.room.all({ t: 'over', car: c.id }); } }
  // De host valt weg: verder tegen de computer
  alone() { if (this.race) for (const c of this.race.cars) this.makeLocal(c); }

  message(from, m) {
    const race = this.race; if (!race) return; const host = this.room.host;
    if (m.t === 'klap') {
      const c = race.cars[m.car], by = race.cars[m.by]; if (!c || !by || c === by || (host && by.own !== from)) return; const why = m.why === 'geplet' ? 'geplet' : 'geramd';
      if (c.remote) { if (host && c.own !== from) this.room.tell(c.own, { t: 'klap', car: c.id, by: by.id, why }); return; }
      if (!c.finished && Math.hypot(c.p[0] - by.p[0], c.p[1] - by.p[1], c.p[2] - by.p[2]) < 14) { c.wreck(why); if (c.wrecked) { c.by = by; c.ai.wreckedBy(by); } }
    } else if (m.t === 'rots') { const z = this.life?.zones[m.z]; if (!z || z.done) return; this.rawDrop.call(this.life, z); if (host) this.room.all({ t: 'rots', z: m.z }, from); }
    else if (m.t === 'vuur' && !host) { const f = this.life?.fury; if (!f || !Number.isFinite(m.at) || Math.abs(m.at - race.time) > 20) return; if (m.k === -1) f.start(m.at); else if (f.sites[m.k]) { if (f.t0 === null) f.start(race.time - WAKE); f.launch(f.sites[m.k], m.at); } } // de host beslist over de uitbarsting
    else if (m.t === 'ketel' && !host) { const s = this.life?.shift; if (s && Number.isFinite(m.at) && Math.abs(m.at - race.time) < 20) { if (m.k === -1) s.start(m.at); else s.burst(m.at); } } // en over het meer en de grote geiser op Ketelvallei
    else if (m.t === 'goed' && !host) { const s = this.life?.cargo?.items[m.k]; if (s && Number.isFinite(m.at) && Math.abs(m.at - race.time) < 20) this.life.cargo.launch(s, m.at); } // en over wat de orkaan op het strand gooit
    else if (m.t === 'over' && !host) { const c = race.cars[m.car]; if (c && c.remote && c.human) { c.own = 'host'; this.room.on.left?.(c.name); } }
  }
  // Bytes van een ander toestel. De host kijkt na of iemand alleen zijn eigen auto stuurt, en geeft het door.
  state(from, bytes) {
    const s = unpack(bytes); if (!s || !this.race) return; const host = this.room.host;
    if (host) { if (s.cars.length !== 1 || this.race.cars[s.cars[0].id]?.own !== from) return; for (const p of this.room.players) if (p.id !== 'host' && p.id !== from) this.room.line.send(p.id, bytes, true); }
    if (s.time > this.race.time + 1) return; for (const k of s.cars) this.inbox.push([s.time, k]);
  }

  before(dt) {
    const race = this.race, r = this.room; r.tick();
    if (!r.closed) { const e = this.time() - race.time; race.time += Math.abs(e) > 0.3 ? e : e * Math.min(1, dt * 3); }
    for (const [t, s] of this.inbox) if (race.cars[s.id]) this.apply(race.cars[s.id], t, s); this.inbox.length = 0;
    for (const c of race.cars) {
      const R = c.remote; if (!R) continue; const k = 1 - Math.exp(-dt * 11);
      for (let i = 0; i < 3; i++) { c.p[i] += R.fix[i] * k; R.fix[i] *= 1 - k; } turn(c.q, R.turn.map((v) => v * k)); for (let i = 0; i < 3; i++) R.turn[i] *= 1 - k;
      if (race.time - R.at > LOST) { c.input.gas = 0; c.input.boost = false; c.input.brake = 0.3; } // even niets gehoord: laat hem uitrollen
    }
  }
  apply(c, t, s) {
    const R = c.remote, race = this.race; if (!R || t <= R.t) return; const fresh = R.t < -90; R.t = t; R.at = race.time;
    const age = clamp(race.time - t, 0, 0.4), w = race.world, air = !(s.flags & 8), wreck = !!(s.flags & 1), moved = !fresh && s.respawns !== R.respawns; R.respawns = s.respawns;
    // waar is hij nu, als hij sinds het versturen zo doorreed?
    const P = [s.p[0] + s.v[0] * age, s.p[1], s.p[2] + s.v[2] * age], V = [...s.v], Q = [...s.q]; turn(Q, s.w.map((v) => v * age));
    if (air) { P[1] += V[1] * age - 0.5 * G * age * age; V[1] -= G * age; } else P[1] += (w.decks?.under(P[0], P[2], P[1])?.y ?? w.height(P[0], P[2])) - (w.decks?.under(s.p[0], s.p[2], s.p[1])?.y ?? w.height(s.p[0], s.p[2]));
    if (moved || (c.wrecked && !wreck)) { c.wrecked = 0; c.dead = false; c.second = false; c.upside = 0; c.tumble = 0; c.roll = 0; c.ghost = 1.6; c.respawns++; c.events.push({ t: 'respawn' }); R.jump = true; }
    if (wreck && !c.wrecked) { c.ghost = 0; const mine = this.claims.has(c.id) && race.time - this.claims.get(c.id) < 1.5 && (s.why === 'geramd' || s.why === 'geplet'); if (mine) c.by = race.player; Car.prototype.wreck.call(c, mine && s.why === 'geramd' ? 'door jou' : s.why || 'wand'); }
    const far = Math.hypot(P[0] - c.p[0], P[1] - c.p[1], P[2] - c.p[2]) > 8;
    if (fresh || far || R.jump) { R.jump = false; for (let i = 0; i < 3; i++) { c.p[i] = P[i]; R.fix[i] = R.turn[i] = 0; } for (let i = 0; i < 4; i++) c.q[i] = Q[i]; for (const h of c.wheels) h.gx = null; this.seek(c); }
    else { for (let i = 0; i < 3; i++) R.fix[i] = P[i] - c.p[i]; R.turn = between(c.q, Q); }
    c.v = V; c.w = [...s.w]; c.axes(); const n = c.input; n.steer = s.steer; n.gas = s.gas; n.brake = s.brake; n.boost = !!(s.flags & 2); n.hand = !!(s.flags & 4); c.heat = Math.min(0.99, s.heat); c.damage = s.damage;
    // ronde: de teller hier mag rond de streep net voor- of achterlopen, dus kies de ronde die het dichtst bij de echte stand ligt
    R.lap = s.lap; if (Math.abs(c.lap - s.lap) > 1 || (c.lap !== s.lap && c.prog > 0.1 && c.prog < 0.9)) { c.lap = s.lap; c.total = c.lap + c.prog; }
    if (s.finished && !c.finished) { c.finished = s.finished; c.events.push({ t: 'finish' }); }
  }
  // Na een sprong: opnieuw zoeken op welke weg en waar hij rijdt
  seek(c) { let bd = 1e9; for (const Q of this.race.world.routes) for (let i = 0; i < Q.n; i++) { const d = (Q.x[i] - c.p[0]) ** 2 + (Q.z[i] - c.p[2]) ** 2; if (d < bd) { bd = d; c.route = Q; c.idx = i; } } c.prog = c.route.prog[c.idx]; }
  // Afgelopen of vergeten race: niets meer sturen, anders blijft het tussenstation wakker op het gratis tegoed
  get over() { const r = this.race; return r.time > 2400 || (r.time > 5 && r.cars.every((c) => (c.finished ? r.time - c.finished > 3 : !c.human && r.time - Math.max(...r.cars.map((o) => (o.human ? o.finished || Infinity : 0))) > 45))); }
  after() {
    const race = this.race, r = this.room; if (!race || r.closed || race.time - this.sent < 1 / RATE - 0.002 || this.over) return; this.sent = race.time;
    const mine = race.cars.filter((c) => !c.remote); if (!r.host) { r.line.send(r.hostId, pack(mine, race.time), true); return; }
    const b = pack(mine, race.time); for (const p of r.players) if (p.id !== 'host') r.line.send(p.id, b, true);
  }
}
// quaternion draaien over een kleine hoek (vector), en de hoek tussen twee standen
function turn(q, w) { const [a, b, c, d] = q, x = w[0] / 2, y = w[1] / 2, z = w[2] / 2; q[0] += x * d + y * c - z * b; q[1] += y * d + z * a - x * c; q[2] += z * d + x * b - y * a; q[3] += -x * a - y * b - z * c; const l = Math.hypot(...q) || 1; for (let i = 0; i < 4; i++) q[i] /= l; }
function between(a, b) { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -2 : 2, [x, y, z, w] = a; return [s * (b[0] * w - b[3] * x - b[1] * z + b[2] * y), s * (b[1] * w - b[3] * y - b[2] * x + b[0] * z), s * (b[2] * w - b[3] * z - b[0] * y + b[1] * x)]; }
