// De omweg als rechtstreeks verbinden niet lukt: een WebSocket naar ons eigen tussenstation (de map relay/, gratis bij Cloudflare).
// Ziet eruit als gewoon websiteverkeer, dus vrijwel elk netwerk laat het door. Geen browser nodig, zodat Node dit kan testen.
// Het gratis tegoed telt berichten, dus we sturen standen hier half zo vaak als rechtstreeks en de host bundelt ze.
export const RELAY = 'wss://dustbreak-tussenstation.dustbreak.workers.dev'; // leeg = alleen rechtstreeks
const GAP = 95, ALIVE = 25000; // ms tussen standen, en tussen levenstekens

const text = new TextEncoder();
// on: { open(id), data(id, d), shut(id), fail() }. Een gast krijgt de host als id 'tussen'.
export class Relay {
  constructor(url, room, host, on, Socket = globalThis.WebSocket) {
    this.on = on; this.host = host; this.Socket = Socket; this.dead = false; this.ws = null; this.seats = new Map(); this.ids = new Map(); this.count = 0; this.tries = 0; this.open = false; this.last = -Infinity; this.wait = []; this.timer = null;
    this.url = `${url}/kamer/${room}${host ? '?host=' + [...crypto.getRandomValues(new Uint8Array(16))].map((v) => v.toString(16).padStart(2, '0')).join('') : ''}`; this.dial();
    this.beat = setInterval(() => { if (this.ws?.readyState !== 1) return; if (this.silent) { this.drop(this.ws); return; } this.silent = true; this.ws.send('p'); }, ALIVE);
  }
  dial() {
    if (this.dead) return; let ws; try { ws = new this.Socket(this.url); } catch { this.on.fail?.(); return; } this.ws = ws; ws.binaryType = 'arraybuffer'; this.silent = false;
    ws.onopen = () => { if (ws === this.ws) this.tries = 0; };
    ws.onmessage = (e) => { if (ws !== this.ws || this.dead) return; this.silent = false; this.take(e.data); };
    ws.onclose = () => this.drop(ws); ws.onerror = () => {};
  }
  // Verbinding weg. Zolang er nog niemand via deze weg meedoet proberen we het opnieuw; de host ook daarna, voor wie nog komt.
  drop(ws) {
    if (ws !== this.ws) return; this.ws = null; try { ws.close(); } catch { /* was al dicht */ } clearTimeout(this.timer); this.timer = null; this.wait = []; if (this.dead) return;
    const gone = this.host ? [...this.seats.values()] : this.open ? ['tussen'] : []; this.seats.clear(); this.ids.clear();
    if (!this.host && this.open) { this.close(); this.on.shut('tussen'); return; } for (const id of gone) this.on.shut(id);
    if (++this.tries >= 2) this.on.fail?.(); this.again = setTimeout(() => this.dial(), Math.min(30000, 500 * 2 ** this.tries));
  }
  take(d) {
    if (d === 'o') return;
    if (!this.host) { if (d === 'h') { if (!this.open) { this.open = true; this.on.open('tussen'); } } else if (this.open) this.on.data('tussen', d); return; }
    if (typeof d === 'string') {
      const seat = +d.slice(1); if (d[0] === '+') { const id = `t${seat}.${this.count++}`; this.seats.set(seat, id); this.ids.set(id, seat); } else if (d[0] === '-') { const id = this.seats.get(seat); this.seats.delete(seat); this.ids.delete(id); if (id) this.on.shut(id); } return;
    }
    if (d.byteLength < 2) return; const [seat, kind] = new Uint8Array(d, 0, 2), id = this.seats.get(seat); if (id) this.on.data(id, kind ? d.slice(2) : new TextDecoder().decode(new Uint8Array(d, 2)));
  }
  has(id) { return this.host ? this.ids.has(id) : id === 'tussen'; }
  send(id, d, fast) {
    const ws = this.ws; if (ws?.readyState !== 1 || (fast && ws.bufferedAmount > 8000)) return;
    if (!this.host) { const t = performance.now(); if (fast) { if (t - this.last < GAP) return; this.last = t; } ws.send(d); return; }
    const bit = 1 << this.ids.get(id), w = this.wait, tail = w.find((m) => m.d === d); if (!bit || !this.ids.has(id)) return;
    if (tail) tail.mask |= bit; // hetzelfde bericht voor meer gasten gaat maar een keer de lijn over
    else { const car = fast ? new Uint8Array(d)[5] : -1, old = fast ? w.findIndex((m) => m.car === car) : -1; if (old >= 0) w.splice(old, 1); /* een nieuwere stand van dezelfde auto */ w.push({ mask: bit, d, car }); }
    if (!fast) { if (!this.soon) { this.soon = true; queueMicrotask(() => { this.soon = false; this.flush(); }); } } else this.timer ??= setTimeout(() => this.flush(), Math.max(0, this.last + GAP - performance.now()));
  }
  flush() {
    clearTimeout(this.timer); this.timer = null; const list = this.wait; this.wait = []; if (!list.length || this.ws?.readyState !== 1) return; if (list.some((m) => m.car >= 0)) this.last = performance.now();
    const parts = list.map((m) => (typeof m.d === 'string' ? text.encode(m.d) : new Uint8Array(m.d))), out = new Uint8Array(parts.reduce((n, p) => n + 5 + p.length, 0)), v = new DataView(out.buffer); let o = 0;
    list.forEach((m, i) => { v.setUint16(o, m.mask); v.setUint8(o + 2, typeof m.d === 'string' ? 0 : 1); v.setUint16(o + 3, parts[i].length); out.set(parts[i], o + 5); o += 5 + parts[i].length; }); this.ws.send(out);
  }
  close() { if (this.dead) return; this.flush(); this.dead = true; clearInterval(this.beat); clearTimeout(this.again); clearTimeout(this.timer); const ws = this.ws; this.ws = null; try { ws?.close(1000); } catch { /* was al dicht */ } }
}
