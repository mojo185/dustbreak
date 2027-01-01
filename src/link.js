// De verbinding tussen telefoons. Liefst rechtstreeks (WebRTC); alleen het kennismaken loopt dan via openbare, gratis doorgeefpunten
// (Nostr, met de bibliotheek Trystero). Die zien alleen versleutelde berichten; de race zelf gaat er niet langs.
// Laat een netwerk dat niet toe, dan gaat de gast via ons eigen tussenstation (relay.js). De host luistert op allebei.
// Het resultaat is een 'lijn' zoals net.js die verwacht.
import { Relay, RELAY } from './relay.js';
const APP = 'mojo185.github.io/dustbreak', RELAYS = ['wss://relay.nostr.net', 'wss://nostr.data.haus', 'wss://relay.angor.io', 'wss://relay.fundstr.me', 'wss://nostr.hifish.org', 'wss://soloco.nl'];
const HELLO = '{"t":"host"}', PATIENCE = 7000; // zo lang krijgt rechtstreeks verbinden de tijd (ms)

// Van de code maken we een kamernaam en een wachtwoord. Dat kost met opzet veel rekenwerk, zodat een buitenstaander niet alle codes kan proberen.
async function secrets(code) {
  const enc = new TextEncoder(), k = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const b = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(APP + '/v1'), iterations: 1e6 }, k, 512)), hex = (a) => [...a].map((v) => v.toString(16).padStart(2, '0')).join('');
  return [hex(b.subarray(0, 32)), hex(b.subarray(32))];
}
// De kamer bij het tussenstation heet anders, zodat de doorgeefpunten hem nooit kunnen kennen
async function relayRoom(name, password) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`tussen/${name}/${password}`)); return [...new Uint8Array(b)].map((v) => v.toString(16).padStart(2, '0')).join(''); }

// onTrouble(reden) komt pas als geen enkele weg lukt. onDetour() meldt dat we het via het tussenstation proberen.
export async function openLine(code, host, onTrouble = () => {}, onDetour = () => {}, station = RELAY) {
  const direct = !!globalThis.RTCPeerConnection; if (!crypto.subtle || (!direct && !station)) throw new Error('Deze browser kan niet verbinden.');
  const [lib, [name, password]] = await Promise.all([direct ? import('../vendor/trystero.js') : null, secrets(code)]), links = new Map(), roomName = station && (await relayRoom(name, password));
  let dead = false, relay = null, room = null, via = '', late = null, blocked = false;
  const line = {
    host, open: null, data: null, shut: null, // vult de kamer in; tot die er is, laten we niemand binnen
    get via() { return via; }, // gast: 'direct' of 'tussen', zodra er contact is
    send(id, d, fast) { if (relay?.has(id)) { relay.send(id, d, fast); return; } const l = links.get(id), c = l && (fast ? l.fast : l.sure); if (c?.readyState !== 'open' || (fast && c.bufferedAmount > 20000)) return; /* loopt de lijn vol, dan is een oude stand niets meer waard */ try { c.send(d); } catch { /* net gesloten */ } },
    async close() { if (dead) return; dead = true; clearTimeout(late); await new Promise((r) => setTimeout(r, 150)); /* laatste berichten nog weg laten gaan */ relay?.close(); hangUp(); },
  };
  const hangUp = () => { for (const l of links.values()) clearInterval(l.t); links.clear(); const r = room; room = null; r?.leave().catch(() => {}); };
  const giveUp = () => { if (!dead && !via) onTrouble('peer-connect-failed'); };
  const detour = () => {
    if (relay || dead || via || !station) return; if (!host) onDetour();
    relay = new Relay(station, roomName, host, {
      open: (id) => { if (dead || via) return; via = 'tussen'; clearTimeout(late); hangUp(); line.open?.(id); },
      data: (id, d) => { if (!dead) line.data?.(id, d); }, shut: (id) => { if (!dead) line.shut?.(id); }, fail: () => { if (blocked) giveUp(); },
    });
  };
  if (host) detour(); else if (!direct) detour(); else late = setTimeout(detour, PATIENCE);
  if (!direct) { blocked = true; return line; }
  room = lib.joinRoom({ appId: APP, password, identity: 'none', relayConfig: { urls: RELAYS, warnOnRelayFailure: false } }, name);
  const drop = (id) => { const l = links.get(id); if (!l) return; clearInterval(l.t); links.delete(id); if (l.known && !dead) line.shut?.(id); };
  room.onPeerJoin(({ peerId: id }) => {
    const pc = room?.getPeers()[id]?.connection; if (!pc || dead || links.has(id)) return;
    const l = { known: false, fast: pc.createDataChannel('snel', { negotiated: true, id: 101, ordered: false, maxRetransmits: 0 }), sure: pc.createDataChannel('zeker', { negotiated: true, id: 100 }) }; links.set(id, l);
    // Gasten zijn onderling ook verbonden, maar praten alleen met de host. Die maakt zich bekend tot hij antwoord krijgt.
    if (host) l.t = setInterval(() => { if (line.data && l.sure.readyState === 'open') l.sure.send(HELLO); }, 400);
    const take = (d) => { if (dead || links.get(id) !== l) return; if (d === HELLO) { if (!host && !l.known && line.open && !via) { via = 'direct'; clearTimeout(late); relay?.close(); relay = null; l.known = true; line.open(id); } return; } if (host && !l.known) { l.known = true; clearInterval(l.t); } if (l.known) line.data(id, d); };
    for (const c of [l.fast, l.sure]) { c.binaryType = 'arraybuffer'; c.onmessage = (e) => take(e.data); } l.sure.onclose = () => drop(id);
  }, { replay: true });
  room.onPeerLeave(({ peerId }) => drop(peerId)); room.onError((e) => {
    if (dead || via || e.code !== 'peer-connect-failed') return; blocked = true; if (!station || (relay && relay.ws?.readyState !== 1)) { giveUp(); return; }
    if (!host) { clearTimeout(late); detour(); late = setTimeout(giveUp, 8000); } // de host merkt vanzelf of de gast via het tussenstation komt
  });
  return line;
}
