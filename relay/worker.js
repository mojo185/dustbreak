// Het tussenstation: geeft berichten door tussen de host en zijn gasten als die elkaar niet rechtstreeks kunnen bereiken.
// Draait gratis bij Cloudflare (Worker met een Durable Object per kamer). Bewaart niets. De andere kant staat in src/relay.js.
//
// Gast naar host: de gast stuurt tekst of bytes, de host krijgt [plek, 0 tekst | 1 bytes, inhoud].
// Host naar gast: de host stuurt een pakket met een of meer [plekken (bitmasker, 2 bytes), 0|1, lengte (2 bytes), inhoud]; iedere gast krijgt alleen zijn inhoud.
// Van het station zelf: 'h' naar een gast = de host is er; '+3' en '-3' naar de host = gast op plek 3 kwam of ging.
// 'p' wordt met 'o' beantwoord zonder de kamer wakker te maken, zodat een wachtende kamer niets kost.
const SEATS = 12, GUEST_MAX = 4200, HOST_MAX = 65536, RATE = 60, BURST = 240; // berichten per seconde per verbinding

export default {
  async fetch(req, env) {
    const m = new URL(req.url).pathname.match(/^\/kamer\/([0-9a-f]{64})$/);
    if (!m) return new Response('Dustbreak tussenstation staat aan.\n', { status: req.url.endsWith('/') ? 200 : 404 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Alleen WebSocket', { status: 426 });
    if (!(env.ORIGINS || '').split(' ').includes(req.headers.get('Origin'))) return new Response('Onbekende afzender', { status: 403 });
    return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
  },
};

export class RoomRelay {
  constructor(ctx) { this.ctx = ctx; this.use = new Map(); ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('p', 'o')); }
  // Na een pauze kan dit object opnieuw begonnen zijn; wie er is staat daarom bij de verbindingen zelf
  who(seat) { return this.ctx.getWebSockets().find((w) => w.readyState === 1 && w.deserializeAttachment()?.seat === seat); }

  async fetch(req) {
    const q = new URL(req.url).searchParams, key = (q.get('host') || '').slice(0, 64), host = this.who(0); let seat = 0;
    if (key) {
      if (host) { if (host.deserializeAttachment().key !== key) return new Response('Kamer bezet', { status: 409 }); this.leave(host, 4002); } // dezelfde host die terugkomt
    } else { seat = 1; while (seat <= SEATS && this.who(seat)) seat++; if (seat > SEATS) return new Response('Kamer vol', { status: 409 }); }
    const [client, ws] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(ws); ws.serializeAttachment({ seat, key });
    if (key) { for (const g of this.guests()) { this.put(ws, '+' + g.deserializeAttachment().seat); this.put(g, 'h'); } } else if (host) { this.put(host, '+' + seat); this.put(ws, 'h'); }
    return new Response(null, { status: 101, webSocket: client });
  }
  guests() { return this.ctx.getWebSockets().filter((w) => w.readyState === 1 && w.deserializeAttachment()?.seat > 0); }
  put(ws, d) { try { ws.send(d); } catch { /* net weg */ } }
  end(ws, code) { try { ws.close(code); } catch { /* was al dicht */ } }
  // Hooguit zoveel berichten per seconde, zodat een kapotte of kwaadwillige verbinding het gratis tegoed niet opmaakt
  allowed(ws) { const t = Date.now(), u = this.use.get(ws) || { t, left: BURST }; u.left = Math.min(BURST, u.left + ((t - u.t) / 1000) * RATE) - 1; u.t = t; this.use.set(ws, u); return u.left >= 0; }

  webSocketMessage(ws, d) {
    const seat = ws.deserializeAttachment()?.seat, text = typeof d === 'string'; if (!(seat >= 0)) return;
    if (!this.allowed(ws)) return this.leave(ws, 4008);
    if (seat > 0) {
      const host = this.who(0); if (!host) return; const body = text ? new TextEncoder().encode(d) : new Uint8Array(d); if (body.length > GUEST_MAX) return this.leave(ws, 1009);
      const b = new Uint8Array(body.length + 2); b[0] = seat; b[1] = text ? 0 : 1; b.set(body, 2); this.put(host, b); return;
    }
    if (text || d.byteLength > HOST_MAX) return this.leave(ws, 1009);
    const v = new DataView(d), to = new Map(this.guests().map((g) => [g.deserializeAttachment().seat, g])); let o = 0;
    while (o + 5 <= d.byteLength) {
      const mask = v.getUint16(o), kind = v.getUint8(o + 2), n = v.getUint16(o + 3); o += 5; if (o + n > d.byteLength) return; const raw = d.slice(o, o + n), body = kind ? raw : new TextDecoder().decode(raw); o += n;
      for (const [s, g] of to) if (mask & (1 << s)) this.put(g, body);
    }
  }
  webSocketClose(ws) { this.leave(ws, 1000); }
  webSocketError(ws) { this.leave(ws, 1011); }
  leave(ws, code) {
    const a = ws.deserializeAttachment(), seat = a?.seat ?? -1; this.use.delete(ws); if (seat >= 0) ws.serializeAttachment({ seat: -1 }); this.end(ws, code);
    if (seat === 0) for (const g of this.guests()) { g.serializeAttachment({ seat: -1 }); this.end(g, 4001); } // zonder host geen kamer
    else if (seat > 0) { const host = this.who(0); if (host) this.put(host, '-' + seat); }
  }
}
