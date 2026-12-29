// Ophanging: alles wat een wiel zichtbaar aan het voertuig vasthoudt. Alleen beeld, de vering zelf zit in vehicle.js. Geen three.js, zodat Node dit kan testen.
// set(soort, straal, x0, y0, z0, x1, y1, z1) tekent een stang tussen twee punten, in de assen van het voertuig. Elk stuk begint aan de carrosserie of een ander stuk en eindigt bij het wiel.
export const DARK = 0, GOLD = 1, COIL = 2, STEEL = 3; // soorten; COIL is de schroefveer
export const COLORS = [0x4a443e, 0xc78a12, 0xffffff, 0x8d857b];
export const MOST = 32, FAR = 80, NEAR = 28; // hoogstens zoveel stangen per voertuig; tot NEAR meter alles, tot FAR meter alleen het grove werk

// Midden van het achterdifferentieel per soort [y, z], zie diff() in carmodels.js en models.js. Voor zit er geen, daar komt de aandrijfas uit de bodem.
const DIFF = { buggy: [0.0, -1.50], super: [-0.10, -1.70], pickup: [-0.10, -1.70], kolos: [-0.08, -1.95], monster: [0.02, -1.78], quad: [-0.08, -0.70] };
const BARE = { buggy: true, quad: true, monster: true }; // vering in het zicht: de veerpoten krijgen een brug

// Auto en quad. y = hoogte van het wiel, turn = draaiing van het voorwiel, wide = breedte van het wiel
export function carGear(set, type, s, w, y, turn, wide, dist) {
  const sg = Math.sign(w.x), ix = sg * Math.min(0.32, s.hw * 0.33), th = Math.max(s.open ? 0.6 : 1, s.R / 0.72), yt = s.tower ?? 0.42 * (s.R / 0.5), zt = w.z - 0.1, sx = ix * 1.5, near = dist < NEAR;
  const l = wide * 0.5 + 0.10 * th, hx = w.x - sg * l * Math.cos(turn), hz = w.z + sg * l * Math.sin(turn); // binnenkant van de naaf, draait mee met het wiel
  set(STEEL, w.R * 0.24, w.x, y, w.z, hx, y, hz);
  set(DARK, 0.05 * th, ix, -0.12, w.z + 0.14, hx, y - 0.03, hz);
  const [dy, dz] = w.front ? [-0.04, w.z] : DIFF[type]; set(STEEL, 0.042 * th, sg * 0.10, dy, dz, hx, y, hz);
  set(near ? DARK : GOLD, (near ? 0.032 : 0.065) * th, sx, yt, zt, w.x * 0.78, y + 0.02, w.z); if (!near) return;
  set(DARK, 0.035 * th, ix, 0.02, w.z - 0.14, hx, y + 0.06, hz);
  set(COIL, 0.07 * th, sx, yt, zt, w.x * 0.78, y + 0.02, w.z);
  if (BARE[type] && sg > 0) set(DARK, 0.04 * th, sx, yt, zt, -sx, yt, zt);
  if (type === 'quad' && sg > 0) { // onder een quad zit geen bodemplaat: draagarmen op een dwarsbuis, aandrijfassen uit een huis dat aan het frame hangt
    set(DARK, 0.03, ix, -0.12, w.z + 0.14, -ix, -0.12, w.z + 0.14); set(DARK, 0.03, ix, 0.02, w.z - 0.14, -ix, 0.02, w.z - 0.14);
    set(STEEL, 0.085, 0.13, dy, dz, -0.13, dy, dz); for (const q of [-0.09, 0.09]) set(DARK, 0.022, q, dy, dz, q, 0.24, dz - Math.sign(dz) * 0.12);
  }
}

// Motor. bar = draaiing van het stuur, top(q) = waar vorkpoot q uit het stuur komt
export function bikeGear(set, w, y, bar, top, dist) {
  const bx = 0.115, ca = Math.cos(bar), sa = Math.sin(bar), near = dist < NEAR, at = (p, e, k) => p.map((v, i) => v + (e[i] - v) * k);
  if (w.front) {
    for (const q of [-bx, bx]) { const p = top(q), e = [q * ca, y, w.z + q * sa]; set(GOLD, 0.024, ...p, ...at(p, e, 0.52)); set(DARK, 0.034, ...at(p, e, 0.42), ...e); }
    if (near) set(STEEL, 0.03, -bx * 1.25 * ca, y, w.z - bx * 1.25 * sa, bx * 1.25 * ca, y, w.z + bx * 1.25 * sa); return;
  }
  const a = [-0.1, -0.12], arm = (z) => a[0] + ((y - a[0]) * (z - a[1])) / (w.z - a[1]); // hoogte van de achterbrug op plek z
  for (const q of [-bx, bx]) set(DARK, 0.03, q, ...a, q, y, w.z); if (!near) return;
  set(STEEL, 0.03, -bx * 1.25, y, w.z, bx * 1.25, y, w.z);
  const zs = -0.42, ys = arm(zs); set(DARK, 0.03, -bx, ys, zs, bx, ys, zs); set(DARK, 0.016, 0, 0.22, -0.30, 0, ys, zs); set(COIL, 0.045, 0, 0.22, -0.30, 0, ys, zs); // schokbreker staat op de achterbrug
  set(GOLD, 0.115, 0.090, y, w.z, 0.106, y, w.z); for (const q of [0.05, -0.05]) set(DARK, 0.010, 0.10, -0.08 + q, -0.16, 0.10, y + q * 2.2, w.z); // tandwiel en ketting bewegen mee met het wiel
}
