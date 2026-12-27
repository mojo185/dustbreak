// De rechtstreekse verbinding tussen telefoons (WebRTC). Alleen het kennismaken loopt via openbare, gratis doorgeefpunten
// (Nostr, met de bibliotheek Trystero). Die zien alleen versleutelde berichten; de race zelf gaat er niet langs.
// Het resultaat is een 'lijn' zoals net.js die verwacht.
const APP = 'mojo185.github.io/dustbreak', RELAYS = ['wss://relay.nostr.net', 'wss://nostr.data.haus', 'wss://relay.angor.io', 'wss://relay.fundstr.me', 'wss://nostr.hifish.org', 'wss://soloco.nl'];
const HELLO = '{"t":"host"}';

// Van de code maken we een kamernaam en een wachtwoord. Dat kost met opzet veel rekenwerk, zodat een buitenstaander niet alle codes kan proberen.
async function secrets(code) {
  const enc = new TextEncoder(), k = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const b = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(APP + '/v1'), iterations: 1e6 }, k, 512)), hex = (a) => [...a].map((v) => v.toString(16).padStart(2, '0')).join('');
  return [hex(b.subarray(0, 32)), hex(b.subarray(32))];
}

export async function openLine(code, host, onTrouble = () => {}) {
  if (!globalThis.RTCPeerConnection || !crypto.subtle) throw new Error('Deze browser kan niet rechtstreeks verbinden.');
  const [{ joinRoom }, [name, password]] = await Promise.all([import('../vendor/trystero.js'), secrets(code)]), links = new Map(); let dead = false;
  const room = joinRoom({ appId: APP, password, identity: 'none', relayConfig: { urls: RELAYS, warnOnRelayFailure: false } }, name);
  const line = {
    host, open: null, data: null, shut: null, // vult de kamer in; tot die er is, laten we niemand binnen
    send(id, d, fast) { const l = links.get(id), c = l && (fast ? l.fast : l.sure); if (c?.readyState !== 'open' || (fast && c.bufferedAmount > 20000)) return; /* loopt de lijn vol, dan is een oude stand niets meer waard */ try { c.send(d); } catch { /* net gesloten */ } },
    async close() { if (dead) return; dead = true; await new Promise((r) => setTimeout(r, 150)); /* laatste berichten nog weg laten gaan */ for (const l of links.values()) clearInterval(l.t); links.clear(); await room.leave().catch(() => {}); },
  };
  const drop = (id) => { const l = links.get(id); if (!l) return; clearInterval(l.t); links.delete(id); if (l.known && !dead) line.shut?.(id); };
  room.onPeerJoin(({ peerId: id }) => {
    const pc = room.getPeers()[id]?.connection; if (!pc || dead || links.has(id)) return;
    const l = { known: false, fast: pc.createDataChannel('snel', { negotiated: true, id: 101, ordered: false, maxRetransmits: 0 }), sure: pc.createDataChannel('zeker', { negotiated: true, id: 100 }) }; links.set(id, l);
    // Gasten zijn onderling ook verbonden, maar praten alleen met de host. Die maakt zich bekend tot hij antwoord krijgt.
    if (host) l.t = setInterval(() => { if (line.data && l.sure.readyState === 'open') l.sure.send(HELLO); }, 400);
    const take = (d) => { if (dead || links.get(id) !== l) return; if (d === HELLO) { if (!host && !l.known && line.open) { l.known = true; line.open(id); } return; } if (host && !l.known) { l.known = true; clearInterval(l.t); } if (l.known) line.data(id, d); };
    for (const c of [l.fast, l.sure]) { c.binaryType = 'arraybuffer'; c.onmessage = (e) => take(e.data); } l.sure.onclose = () => drop(id);
  }, { replay: true });
  room.onPeerLeave(({ peerId }) => drop(peerId)); room.onError((e) => { if (!dead) onTrouble(e.code); });
  return line;
}
