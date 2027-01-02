// Het tussenstation zonder internet: de echte code van relay/worker.js en src/relay.js, met nagebootste WebSockets ertussen.
import { Relay } from '../src/relay.js';
import { Room, Play, pack } from '../src/net.js';
let bad = 0; const check = (name, ok, info = '') => { if (!ok) bad++; console.log('relay', name, info, ok ? 'ok' : 'FOUT'); }, nap = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- net genoeg van Cloudflare ----------
class End { // een kant van een WebSocket
  constructor() { this.readyState = 1; this.bufferedAmount = 0; this.sent = 0; }
  send(d) { if (this.readyState !== 1) throw new Error('dicht'); this.sent++; if (d?.buffer) d = d.slice().buffer; setTimeout(() => this.other.readyState === 1 && this.other.got(d)); }
  close(code) { if (this.readyState === 3) return; this.readyState = 3; queueMicrotask(() => { if (this.other.readyState !== 3) { this.other.readyState = 3; this.other.gone(code); } }); }
  serializeAttachment(a) { this.att = structuredClone(a); } deserializeAttachment() { return structuredClone(this.att); }
}
globalThis.WebSocketPair = class { constructor() { this[0] = new End(); this[1] = new End(); this[0].other = this[1]; this[1].other = this[0]; } };
globalThis.WebSocketRequestResponsePair = class {};
globalThis.Response = class { constructor(b, o = {}) { Object.assign(this, { status: o.status ?? 200, webSocket: o.webSocket }); } };
const { default: worker, RoomRelay } = await import('../relay/worker.js');
const rooms = new Map(), sockets = []; let up = true, origin = 'https://spel';
const env = { ORIGINS: 'https://spel', ROOMS: { idFromName: (n) => n, get(n) { if (!rooms.has(n)) { const list = [], o = new RoomRelay({ setWebSocketAutoResponse() {}, getWebSockets: () => list.filter((w) => w.readyState === 1), acceptWebSocket(w) { list.push(w); w.got = (d) => (d === 'p' ? w.send('o') : o.webSocketMessage(w, d)); w.gone = (c) => o.webSocketClose(w, c); } }); rooms.set(n, o); } return rooms.get(n); } } };
const ask = (url, from = origin) => worker.fetch({ url: url.replace('wss:', 'https:'), headers: new Map([['Upgrade', 'websocket'], ['Origin', from]]) }, env);
class Socket { // zoals in de browser
  constructor(url) { this.readyState = 0; this.bufferedAmount = 0; this.sent = 0; sockets.push(this); (async () => { await null; const r = up ? await ask(url) : { status: 500 }; if (r.status !== 101) { this.readyState = 3; this.onclose?.(); return; } const c = (this.c = r.webSocket); this.readyState = 1; c.got = (d) => this.readyState === 1 && this.onmessage({ data: d }); c.gone = () => { this.readyState = 3; this.onclose?.(); }; this.onopen?.(); })(); }
  send(d) { this.sent++; this.c.send(d); } close() { if (this.readyState === 3) return; this.readyState = 3; this.c?.close(1000); queueMicrotask(() => this.onclose?.()); }
}
const URLX = 'wss://station', NAME = 'ab'.repeat(32);
function line(host, name = NAME) { const l = { host, fails: 0, send: (...a) => l.relay.send(...a), close: () => l.relay.close() }; l.relay = new Relay(URLX, name, host, { open: (id) => l.open?.(id), data: (id, d) => l.data?.(id, d), shut: (id) => l.shut?.(id), fail: () => l.fails++ }, Socket); return l; }

{ // wie mag erin
  check('alleen het spel komt binnen', (await ask(`${URLX}/kamer/${NAME}`, 'https://kwaad')).status === 403 && (await ask(`${URLX}/kamer/kort`)).status === 404 && (await ask(`${URLX}/`)).status === 200);
}
{ // een hele kamer: gasten voor en na de host, spelen, en weggaan
  const early = line(false), g1 = new Room(early, { name: 'Vroeg', type: 'pickup' }); await nap(5); const nothing = g1.hostId === null; const hl = line(true), h = new Room(hl, { name: 'Host', type: 'pickup' }); await nap(20);
  const lines = [early], guests = [g1]; for (let i = 0; i < 10; i++) { const l = line(false); lines.push(l); guests.push(new Room(l, { name: 'G' + i, type: 'motor' })); } for (let i = 0; i < 20; i++) { await nap(60); for (const g of guests) g.tick(); }
  check('elf gasten via het tussenstation', nothing && h.players.length === 12 && guests.every((g) => g.players.length === 12 && g.synced && g.me.id));
  const car = (id) => ({ id, wrecked: 0, why: '', input: { steer: 0, gas: 1, brake: 0, boost: false, hand: false }, ground: 4, respawns: 0, p: [id, 0, 0], q: [0, 0, 0, 1], v: [1, 0, 0], w: [0, 0, 0], heat: 0, damage: 0, lap: 0, finished: 0 });
  const got = guests.map(() => []), at = []; guests.forEach((g, i) => { g.play = { state: (id, d) => got[i].push(new Uint8Array(d)[5]), message() {}, left() {}, alone() {} }; }); h.play = { state: (from, d) => { at.push(from); for (const p of h.players) if (p.id !== 'host' && p.id !== from) hl.send(p.id, d, true); }, message() {}, left() {}, alone() {} };
  const before = sockets.map((s) => s.sent); for (let k = 0; k < 40; k++) { const mine = pack([car(0)], k); for (const p of h.players) if (p.id !== 'host') hl.send(p.id, mine, true); guests.forEach((g, i) => lines[i].send('tussen', pack([car(i + 1)], k), true)); await nap(50); } await nap(150);
  const used = sockets.map((s, i) => s.sent - before[i]), total = used.reduce((a, b) => a + b, 0), secs = 2.2;
  check('iedereen ziet alle anderen', got.every((l, i) => new Set(l).size === 11 && !l.includes(i + 1)), `${total} berichten, ${(total / secs).toFixed(0)} per seconde met twaalf`); check('zuinig met berichten', total / secs < 145 && Math.max(...used) < 30);
  const mid = h.players[3].id; lines[guests.findIndex((g) => g.me.id === mid)].close(); await nap(20); check('een gast gaat weg', h.players.length === 11 && !h.players.some((p) => p.id === mid));
  let gone = 0; for (const g of guests) g.on.gone = () => gone++; h.closed = true; hl.close(); await nap(20); check('de host gaat weg', gone === 10, `${gone} gewaarschuwd`); for (const l of lines) l.close();
}
{ // dezelfde kamer kapen kan niet, storing wordt gemeld, en daarna herstelt de verbinding
  const N2 = 'cd'.repeat(32), a = line(true, N2); await nap(5); check('geen tweede host', (await ask(`${URLX}/kamer/${N2}?host=iemand`)).status === 409);
  up = false; a.relay.ws.close(); const g = line(false, N2); let open = 0; g.open = () => open++; await nap(1800); const broken = open === 0 && g.fails > 0; up = true; await nap(4500); check('herstelt na een storing', broken && open === 1, `${g.fails} keer gemeld`); g.close(); a.close();
}
{ // te grote of te veel berichten
  const N3 = 'ef'.repeat(32), h = line(true, N3), g = line(false, N3); let shut = 0; h.shut = () => shut++; await nap(10); g.send('tussen', 'x'.repeat(5000)); await nap(10); const big = shut === 1; const f = line(false, N3); let n = 0; h.data = () => n++; await nap(10); for (let i = 0; i < 400; i++) { try { f.send('tussen', '{}'); } catch { break; } } await nap(20); check('misbruik wordt afgekapt', big && shut === 2 && n <= 241, `${n} doorgelaten`); for (const l of [h, g, f]) l.close();
}
{ // na de race wordt het stil, zodat het gratis tegoed niet doorloopt
  const c = (human, finished) => ({ human, finished }), over = (time, ...cars) => Object.getOwnPropertyDescriptor(Play.prototype, 'over').get.call({ race: { time, cars } });
  check('stil na de race', !over(-3, c(true, 0)) && !over(90, c(true, 80), c(true, 0)) && !over(90, c(true, 80), c(false, 0)) && over(130, c(true, 80), c(false, 0)) && over(90, c(true, 80), c(false, 82)) && over(2500, c(true, 0)));
}
process.exit(bad ? 1 : 0);
