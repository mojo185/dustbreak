// Offline spelen. Online komt altijd de nieuwste versie van de server; de opslag is alleen het vangnet zonder (goede) verbinding.
const CACHE = 'dustbreak';
// Alles wat het spel nodig heeft. `node tools/apptest.mjs` (in npm test) meldt een vergeten bestand.
const FILES = ['./', 'style.css', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png',
  ...['air', 'app', 'audio', 'audioworker', 'axles', 'blast', 'bots', 'bounce', 'calm', 'cargo', 'carmodels', 'cascade', 'cave', 'chopper', 'clouds', 'coast', 'craters', 'crew', 'culling', 'cup', 'decks', 'dents', 'draft', 'driver', 'drops', 'effects', 'eruption', 'film', 'flight', 'flora', 'foliage', 'gale', 'garage', 'gear', 'geysers', 'heatbar', 'heli', 'hurricane', 'input', 'intro', 'jets', 'jungle', 'lamps', 'landscape', 'lens', 'life', 'light', 'link', 'lobby', 'loft', 'look', 'main', 'models', 'music', 'net', 'noise', 'pace', 'padmenu', 'palms', 'photo', 'post', 'pvs', 'race', 'rain', 'reduce', 'replay', 'sand', 'scan', 'sea', 'settings', 'shading', 'shape', 'shift', 'slip', 'soil', 'spectacle', 'summit', 'synth', 'textures', 'tracks', 'treads', 'vehicle', 'volcano', 'volume', 'walkway', 'warm', 'weather', 'wild', 'winter', 'world', 'wreckage'].map((n) => `src/${n}.js`),
  ...['wand', 'rots', 'zand', 'aarde', 'grind', 'modder', 'zoutwand', 'zout', 'zoutweg', 'mosrots', 'bladeren', 'bosgrond', 'bergwand', 'sneeuw', 'strand', 'lavawand'].flatMap((n) => [`textures/${n}.webp`, `textures/${n}_n.webp`]),
  'textures/keien.bin', ...[0, 1, 2, 3, 4].flatMap((n) => [`textures/keien_${n}.webp`, `textures/keien_${n}_n.webp`]),
  ...['planten', 'bomen', 'wild', 'wildbomen'].flatMap((n) => [`textures/${n}.webp`, `textures/${n}_a.webp`, `textures/${n}_n.webp`]), 'textures/planten.bin', 'textures/wild.bin', 'textures/palm.webp', 'textures/palm_a.webp', 'src/relay.js',
  'vendor/BufferGeometryUtils.js', 'vendor/anton.woff2', 'vendor/three.core.js', 'vendor/three.module.js', 'vendor/trystero.js'];
let offline = false; // wordt per keer laden bepaald, zodat oude en nieuwe bestanden niet door elkaar lopen

const stored = async (url) => (await caches.open(CACHE)).match(url);
const late = (ms) => new Promise((_, no) => setTimeout(() => no(new Error('te traag')), ms));

async function page(req) {
  const old = await stored('./'), net = fetch(req, { cache: 'no-cache' });
  if (!old) { offline = false; return net; }
  try { const r = await Promise.race([net, late(4000)]); if (!r.ok) throw new Error('status ' + r.status); offline = false; return r; } catch { offline = true; return old; }
}
async function file(req) {
  const old = await stored(req.url); if (offline && old) return old;
  const net = fetch(req, { cache: 'no-cache' }); if (!old) return net;
  try { const r = await Promise.race([net, late(8000)]); return r.ok ? r : old; } catch { return old; }
}
// Alles of niets: addAll bewaart pas als elk bestand binnen is, dus een halve versie kan niet ontstaan.
async function save() {
  if (offline) return;
  const c = await caches.open(CACHE); await c.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })));
  const keep = new Set(FILES.map((f) => new URL(f, self.location).href)); for (const r of await c.keys()) if (!keep.has(r.url)) await c.delete(r);
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('message', (e) => { if (e.data === 'bewaar') e.waitUntil(save().catch(() => { /* geen verbinding: de vorige versie blijft staan */ })); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url), root = new URL('./', self.location);
  if (e.request.method !== 'GET' || !u.href.startsWith(root.href)) return;
  if (e.request.mode !== 'navigate') e.respondWith(file(e.request)); else if (u.pathname === root.pathname || u.pathname === root.pathname + 'index.html') e.respondWith(page(e.request));
});
