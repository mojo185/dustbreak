// Voertuigfysica: star lichaam met vier geveerde wielen op de hoogtekaart. Geen three.js.
// Lokale assen: +z vooruit, +y omhoog, +x is LINKS.
import { clamp, lerp, smooth } from './noise.js';
import { DRAFT } from './draft.js';
import { BLOWS, CORE, PULL, full, gust, light, shelter, spoutAt } from './gale.js';

export const G = 13.5;
// Lava: hoeveel sneller de boost verhit en hoeveel trager hij afkoelt vlak naast lava, en hoeveel hitte erbij komt per seconde met alle wielen erin
export const LAVA = { boost: 0.7, cool: 0.7, touch: 0.6 };
const GUST = 8.5, LIFT = 9; // orkaan: hoe hard een rukwind duwt en hoe snel de waterhoos een wagen optilt, voor een wagen van 1700 kilo
const LEAN = 0.19; // vanaf deze dwarshelling bij het loskomen slaat de auto om zijn as; de auto zelf moet dan ook echt scheef hangen
// view: camera-afstand, schaal voor de camera, ooghoogte op de kap, en voor de filmische start de plek van het hoofd en de hoek waaruit gefilmd wordt.
// thud en tone: hoe laag landingen en klappen klinken. dust: maat van de stofwolken. paint: hoogte van livrei en opspattende modder op de carrosserie. tower: bovenkant van de veerpoten, als de standaard door het plaatwerk zou steken.
export const SPECS = {
  // bike: twee wielen in beeld; de vier rekenwielen staan paarsgewijs vlak naast elkaar, zodat hij stabiel rijdt. open: de rijder zit erop, niet erin
  motor: { name: 'Horzel', kind: 'Motor', bike: true, open: true, desc: 'Razendsnel weg en past overal tussendoor. Een tikje kan hij hebben, een flinke klap niet.', mass: 400, hw: 0.4, hf: 0.86, hr: 0.80, R: 0.42, Rf: 0.43, L: 0.52, sag: 0.17, tread: 0.09, acc: 15.0, power: 255, vmax: 45, grip: 1.55, steer: 0.62, box: [0.38, 0.62, 1.12], cy: 0.32, mudDrag: 1.6, thud: 1.4, tone: 1.2, dust: 1.15, paint: [-0.28, 0], view: { dist: 4.7, big: 1, eye: 0.95, seat: [0, 1.15, 0.1], shot: [0.75, 0.45, 0.1] } },
  quad: { name: 'Krekel', kind: 'Quad', open: true, desc: 'Klein en fel, op vier dikke banden. Duikt door elk gat, maar een harde klap gooit je eraf.', mass: 560, hw: 0.64, hf: 0.72, hr: 0.68, R: 0.38, Rf: 0.37, L: 0.62, sag: 0.29, tread: 0.12, acc: 14.0, power: 285, vmax: 48, grip: 1.12, steer: 0.54, box: [0.62, 0.55, 1.08], cy: 0.28, mudDrag: 1.35, thud: 1.32, tone: 1.15, dust: 1.3, paint: [-0.3, 0], tower: 0.17, view: { dist: 4.9, big: 1, eye: 0.9, seat: [0, 1.05, 0.05], shot: [0.6, 0.35, 0.12] } },
  buggy: { name: 'Schorpioen', kind: 'Buggy', desc: 'Licht en wendbaar. Danst over hobbels, maar verliest elk duel.', mass: 850, hw: 0.98, hf: 1.42, hr: 1.28, R: 0.44, Rf: 0.40, L: 0.55, sag: 0.17, acc: 13.0, power: 262, vmax: 48, grip: 1.12, steer: 0.56, box: [0.85, 0.62, 1.85], cy: 0.28, mudDrag: 1.5, thud: 1.25, tone: 1, dust: 1.6, paint: [0, 0], view: { dist: 5.6, big: 1, eye: 0.95, seat: [0, 0.72, -0.1], shot: [0.20, 0.02, 0.22] } },
  super: { name: 'Havik', kind: 'Supercar', desc: 'Verhoogd, met noppenbanden en bodemplaat. De hoogste topsnelheid, maar modder houdt hem tegen.', mass: 1350, hw: 1.04, hf: 1.50, hr: 1.42, R: 0.46, Rf: 0.44, L: 0.56, sag: 0.17, acc: 13.6, power: 278, vmax: 50.5, grip: 1.14, steer: 0.52, box: [1.0, 0.5, 2.25], cy: 0.2, mudDrag: 1.75, thud: 1.1, tone: 1.05, dust: 1.6, paint: [-0.12, -0.1], tower: 0.24, view: { dist: 6.3, big: 1, eye: 0.72, seat: [0.33, 0.48, -0.1], shot: [0.10, -0.12, 0.22] } },
  pickup: { name: 'Coyote', kind: 'Rallytruck', desc: 'De allrounder. Snel op het rechte stuk en stabiel in de lucht.', mass: 1700, hw: 1.05, hf: 1.72, hr: 1.62, R: 0.50, Rf: 0.50, L: 0.58, sag: 0.18, acc: 12.2, power: 240, vmax: 47, grip: 1.05, steer: 0.50, box: [1.0, 0.68, 2.35], cy: 0.34, mudDrag: 1.0, thud: 1, tone: 1, dust: 1.6, paint: [0, 0], view: { dist: 6.7, big: 1, eye: 0.95, seat: [0.36, 1.0, -0.25], shot: [0.10, -0.12, 0.30] } },
  kolos: { name: 'Kolos', kind: 'Zware truck', desc: 'Traag op gang, niet te stoppen. Modder merkt hij nauwelijks.', mass: 4200, hw: 1.25, hf: 1.95, hr: 1.85, R: 0.72, Rf: 0.72, L: 0.6, sag: 0.17, acc: 10.8, power: 215, vmax: 42.5, grip: 1.02, steer: 0.46, box: [1.22, 0.95, 2.75], cy: 0.55, mudDrag: 0.45, tread: 0.27, thud: 0.76, tone: 0.8, dust: 2.1, paint: [0.42, 0.12], view: { dist: 9.0, big: 1.45, eye: 1.75, seat: [0.5, 1.68, 1.45], shot: [0.32, 0.12, 0.12] } },
  monster: { name: 'Bizon', kind: 'Monstertruck', desc: 'Reuzenwielen die over alles heen walsen. Springt ver, maar ligt hoog en stuurt log.', mass: 4600, hw: 1.42, hf: 1.75, hr: 1.75, R: 0.92, Rf: 0.92, L: 0.95, sag: 0.27, acc: 11.4, power: 222, vmax: 43, grip: 1.02, steer: 0.48, box: [1.4, 0.85, 2.5], cy: 0.95, mudDrag: 0.4, tread: 0.34, thud: 0.7, tone: 0.75, dust: 2.4, paint: [0.62, -0.35], view: { dist: 10.2, big: 1.6, eye: 1.75, seat: [0, 1.45, 0], shot: [0.16, -0.06, 0.16] } },
};

const n3 = [0, 1, 0], DOWN = (spd) => Math.min(4.5, spd * 0.13); // DOWN = neerwaartse druk
// Een motor stuurt door te hangen: hoe harder hij gaat, hoe kleiner de stuurhoek die de banden nog aankunnen. Vol ingestuurd zit hij net over de grens van zijn grip: de achterkant stapt een beetje uit, maar hij spint niet.
export function bikeSteer(c, vf) { const s = c.spec, v = Math.abs(vf); return Math.min(s.steer, (1.65 * c.hold * (G + 0.65 * DOWN(v)) * (s.hf + s.hr)) / Math.max(1, v * v)); }
// Hoogte van het midden van de wagen als hij stilstaat
const still = (s) => s.R + s.L - s.sag - 0.13;
// Hoogte en helling onder een punt op hoogte y: het dek als hij daarop staat, anders de grond
let onDeck = false;
function floor(world, x, z, y, n) { const d = world.decks?.under(x, z, y); onDeck = !!d; if (d) { if (n) { n[0] = d.n[0]; n[1] = d.n[1]; n[2] = d.n[2]; } return d.y; } if (n) world.normal(x, z, n); return world.height(x, z); }

export class Car {
  constructor(type, world) {
    this.type = type; this.model = 0; /* koets, zie garage.js; alleen beeld */ this.spec = SPECS[type]; this.world = world;
    this.p = [0, 0, 0]; this.q = [0, 0, 0, 1]; this.v = [0, 0, 0]; this.w = [0, 0, 0];
    this.x = [1, 0, 0]; this.u = [0, 1, 0]; this.f = [0, 0, 1];
    const s = this.spec, b = s.box, m = s.mass / 3;
    this.I = [m * (b[1] ** 2 + b[2] ** 2) * 1.15, m * (b[0] ** 2 + b[2] ** 2) * 1.1, m * (b[0] ** 2 + b[1] ** 2) * 1.6];
    this.wheels = [];
    for (let i = 0; i < 4; i++) {
      const front = i < 2;
      this.wheels.push({ x: (i % 2 ? -1 : 1) * s.hw, y: 0.13, z: front ? s.hf : -s.hr, R: front ? s.Rf : s.R, front, comp: s.sag, spin: 0, om: 0, ground: false, slip: 0, N: 0, px: 0, py: 0, pz: 0, mud: 0, bed: 0, whirl: 0, carry: 0, gx: null, gz: 0, twin: !!s.bike && i % 2 === 1 }); // twin: dubbelganger van het andere wiel op dezelfde as, niet tekenen
    }
    this.hull = [];
    for (const a of [-1, 1]) for (const c of [-1, 1]) { this.hull.push([a * b[0], s.cy - b[1] * 0.62, c * b[2]]); this.hull.push([a * b[0] * 0.72, s.cy + b[1], c * b[2] * 0.45]); }
    this.input = { steer: 0, gas: 0, brake: 0, hand: false, boost: false };
    this.steer = 0; this.heat = 0; this.boosting = false; this.wrecked = 0; this.dirt = 0; this.air = 0; this.landed = 0; this.hit = 0; this.upside = 0; this.assist = 1;
    this.events = []; this.speed = 0; this.inMud = 0; this.dead = false; this.ghost = 0;
    this.tumble = 0; this.roll = 0; this.damage = 0; this.lean = 0; this.fling = 0; this.inWater = 0; this.wade = 0; this.tug = 0; this.kind = 0.45; this.near = 0; this.inLava = 0; this.rain = 0; /* regen van een orkaan, zie race.js */ this.swept = 0; /* opgetild door de waterhoos */ this.wind = 0; this.leap = null; /* sprong door de wolken, zie flight.js */ this.sink = 0; this.sv = 0; this.hold = 1.25; this.lost = 0; this.bank = 0; this.bankV = 0; this.lift = 0; this.wob = 0; this.wobV = 0; this.tow = 0; this.wake = 0; this.lead = null; /* slipstream, zie draft.js */ // alleen de motor: sv = snelheid van het stuur, hold = grip onder de banden, bank = hoe ver hij in de bocht hangt, lift = voorwiel omhoog, wob = wiebelen na een stootje
    // tumble > 0: de auto is uit balans geslagen en de rijhulp laat hem rollen, tug = ruk aan het stuur door een spoor, wade = waterdiepte, sink = hoeveel losse modder er onder de wielen ligt
    this.load = clamp((Math.log2(s.mass) - 9.4) / 2.7); this.grab = 0.05 + 0.24 * Math.min(1.6, s.mudDrag);
  }
  place(x, z, tx, tz, y = null) {
    const h = this.world.top ? this.world.top(x, z) : this.world.height(x, z); this.deck = false;
    this.p[0] = x; this.p[2] = z; this.p[1] = (y ?? h) + this.wheels[2].R + this.spec.L - this.spec.sag + 0.35;
    const yaw = Math.atan2(tx, tz); this.q = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
    this.v = [0, 0, 0]; this.w = [0, 0, 0]; this.wrecked = 0; this.dead = false; this.upside = 0; this.heat = 0; this.steer = 0; this.tumble = 0; this.roll = 0; this.damage = 0; this.swept = 0; this.leap = null; this.sv = 0; this.hold = 1.25; this.lost = 0; this.bank = 0; this.bankV = 0; this.lift = 0; this.wob = 0; this.wobV = 0; this.tow = 0; this.wake = 0; this.lead = null; this.axes();
    for (const w of this.wheels) { w.comp = this.spec.sag; w.gx = null; w.bed = 0; w.whirl = 0; w.carry = 0; } this.tug = 0;
  }
  axes() {
    const [a, b, c, d] = this.q;
    this.x[0] = 1 - 2 * (b * b + c * c); this.x[1] = 2 * (a * b + c * d); this.x[2] = 2 * (a * c - b * d);
    this.u[0] = 2 * (a * b - c * d); this.u[1] = 1 - 2 * (a * a + c * c); this.u[2] = 2 * (b * c + a * d);
    this.f[0] = 2 * (a * c + b * d); this.f[1] = 2 * (b * c - a * d); this.f[2] = 1 - 2 * (a * a + b * b);
  }
  // impuls j op wereldpunt met offset r
  impulse(rx, ry, rz, jx, jy, jz) {
    const m = this.spec.mass; this.v[0] += jx / m; this.v[1] += jy / m; this.v[2] += jz / m;
    this.torque(ry * jz - rz * jy, rz * jx - rx * jz, rx * jy - ry * jx);
  }
  torque(tx, ty, tz) {
    const { x, u, f, I, w } = this;
    const a = (tx * x[0] + ty * x[1] + tz * x[2]) / I[0], b = (tx * u[0] + ty * u[1] + tz * u[2]) / I[1], c = (tx * f[0] + ty * f[1] + tz * f[2]) / I[2];
    w[0] += a * x[0] + b * u[0] + c * f[0]; w[1] += a * x[1] + b * u[1] + c * f[1]; w[2] += a * x[2] + b * u[2] + c * f[2];
  }
  // effectieve inverse massa langs n in punt r
  invMass(rx, ry, rz, nx, ny, nz) {
    const { x, u, f, I } = this, cx = ry * nz - rz * ny, cy = rz * nx - rx * nz, cz = rx * ny - ry * nx;
    return 1 / this.spec.mass + (cx * x[0] + cy * x[1] + cz * x[2]) ** 2 / I[0] + (cx * u[0] + cy * u[1] + cz * u[2]) ** 2 / I[1] + (cx * f[0] + cy * f[1] + cz * f[2]) ** 2 / I[2];
  }
  wreck(why) { if (this.wrecked || this.ghost > 0) return; this.wrecked = 0.0001; this.why = why; this.boosting = false;
    // de klap: omhoog en in een rol om de lengteas, harder naarmate hij sneller ging
    const { v, w, x, f, p } = this, sp = Math.min(50, Math.hypot(v[0], v[2])), roof = why === 'dak' || why === 'val' || why === 'geplet', h = Math.abs(Math.sin(p[0] * 12.9 + p[2] * 78.2)), was = w[0] * f[0] + w[1] * f[1] + w[2] * f[2], a = (Math.abs(was) > 1 ? Math.sign(was) : h > 0.5 ? 1 : -1) * (roof ? 2.5 : 4 + sp * 0.12), b = (h - 0.35) * (roof ? 2 : 2 + sp * 0.13);
    v[1] = Math.max(v[1], 0) + (roof ? 2.5 : 4 + sp * 0.09); for (let k = 0; k < 3; k++) w[k] += f[k] * a + x[k] * b;
    this.events.push({ t: 'wreck', why });
  }
  // Uit balans door een harde klap: even geen rijhulp, dus de auto kan omslaan
  topple(k) { if (!this.wrecked && this.ghost <= 0) this.tumble = Math.max(this.tumble, Math.min(1.5, k)); }
  // De orkaan: rukwinden van zee, die je in de lucht harder raken, en de waterhoos, die je naar zich toe trekt en in zijn kern optilt en weggooit
  // Dwars door een spuitende geiser: recht omhoog, zonder dat hij omrolt. Een lichte wagen gaat hoger
  steam(dt) {
    const { p, v, world } = this; this.level(dt); if (this.swept > 0 || this.wrecked || this.ghost > 0 || this.remote) return; const g = world.geysers.under(p[0], p[1], p[2], world.clock); if (!g) return;
    this.swept = 2.4; v[1] = Math.max(v[1], 0) + LIFT * 0.8 * lerp(1, light(this.spec.mass), 0.6); this.heat = Math.min(0.97, this.heat + 0.16); this.events.push({ t: 'geiser', x: g.x, y: g.y, z: g.z });
  }
  level(dt) { // hij blijft rechtop en komt op zijn wielen neer
    const { w, f, u } = this; if (!(this.swept > 0)) return;
    this.swept -= dt; if (this.air > 0) { this.fling = 0; this.roll = 0; const r = w[0] * f[0] + w[1] * f[1] + w[2] * f[2], x = w[0] * this.x[0] + w[1] * this.x[1] + w[2] * this.x[2], k = dt * 5; for (let i = 0; i < 3; i++) w[i] -= (f[i] * r + this.x[i] * x) * k; w[0] -= u[2] * 14 * dt; w[2] += u[0] * 14 * dt; }
  }
  blow(dt) {
    const { p, v, w, u, f, world } = this, g = world.gale, L = light(this.spec.mass); this.wind = 0;
    const blast = full(g) * gust(world.clock); if (blast > 0.01) { const a = (this.wind = blast * (1 - shelter(world, ...p))) * GUST * L * (this.air > 0.1 ? 0.9 : 1) * dt; v[0] += BLOWS[0] * a; v[2] += BLOWS[1] * a; }
    this.level(dt);
    const [sx, sz] = spoutAt(world.clock, g), dx = sx - p[0], dz = sz - p[2], d = Math.hypot(dx, dz) || 1; if (d > PULL || g < 0.5) return;
    const k = (1 - d / PULL) * smooth(0.5, 0.9, g) * L * dt, a = 9 * k, b = 6 * k; v[0] += (dx * a - dz * b) / d; v[2] += (dz * a + dx * b) / d;
    if (d > CORE || this.swept > 0 || this.wrecked || this.ghost > 0 || this.remote) return;
    this.swept = 5; v[1] = Math.max(v[1], 0) + LIFT * lerp(1, L, 0.6); v[0] *= 0.62; v[2] *= 0.62; w[1] += (dx * f[2] - dz * f[0] > 0 ? -1 : 1) * 1.1; this.events.push({ t: 'hoos' });
  }
  // Houding van de motor: hangen in de bocht, het voorwiel dat licht wordt bij vol gas en nawiebelen na een stootje. k = zijwaartse versnelling, in keren de zwaartekracht.
  // Dit is alleen beeld: het rekenlichaam blijft recht op de grond staan. Ook de herhaling gebruikt dit.
  ride(dt, k) {
    const s = this.spec, n = this.input, bo = this.boosting ? 1 : 0, vf = Math.max(4, Math.abs(this.speed)), on = this.ground && !this.wrecked, pull = n.gas * Math.min(s.acc, (s.power * (1 + 0.5 * bo)) / vf) * (1 + 0.35 * bo);
    // Een crosser hangt minder schuin dan een wegmotor: de noppen duwen zijwaarts en de rijder zet zijn gewicht aan de buitenkant. Omleggen kost tijd, want de motor heeft massa.
    const lean = on ? clamp(Math.atan(k) * 0.5 * smooth(3, 13, Math.abs(this.speed)), -0.54, 0.54) : this.bank * 0.5, W = on ? 11 : 3; // W = hoe vlot hij omlegt
    this.bankV = clamp(this.bankV + ((lean - this.bank) * W * W - this.bankV * 1.7 * W) * dt, -2.6, 2.6); this.bank += this.bankV * dt;
    this.lift += ((on ? clamp((pull - 12) / 9) * 0.34 * (1 - 0.6 * this.inMud) - (n.brake > 0.1 && this.speed > 6 ? 0.05 : 0) : 0) - this.lift) * (1 - Math.exp(-dt * 5));
    this.wobV += (-this.wob * 210 - this.wobV * 7) * dt; this.wob = clamp(this.wob + this.wobV * dt, -0.35, 0.35);
  }
  step(dt) {
    const { p, v, w, x, u, f, spec: s, world, input } = this, m = s.mass;
    this.axes();
    if (this.ghost > 0) this.ghost -= dt;
    if (this.wrecked) this.wrecked += dt;
    v[1] -= G * dt; if (world.gale > 0) this.blow(dt); if (world.geysers) this.steam(dt); if (world.flight) world.flight.watch(this);
    const vf = v[0] * f[0] + v[1] * f[1] + v[2] * f[2]; this.speed = vf;
    const spd = Math.hypot(v[0], v[1], v[2]);
    const alive = !this.wrecked;
    // stuur: minder uitslag bij hoge snelheid
    const lim = s.bike ? bikeSteer(this, vf) * (input.hand ? 1.5 : 1) : s.steer * lerp(1, 0.24, smooth(4, 42, Math.abs(vf)));
    const tgt = alive ? input.steer * lim : 0;
    if (s.bike) { this.sv += ((tgt - this.steer) * 900 - this.sv * 60) * dt; this.steer += this.sv * dt; } // vloeiend, maar vlot: binnen een tiende seconde staat het stuur waar je het wilt
    else this.steer += clamp(tgt - this.steer, -dt * 2.6, dt * 2.6);
    // boost en motorhitte
    this.boosting = alive && input.boost && input.gas > 0.1;
    const spray = world.sprayAt ? world.sprayAt(p[0], p[2]) : 0, rain = Math.max((this.world.rain || 0) * (world.flight && p[1] > world.flight.lid(p[0], p[2]) ? 0 : 1) * (world.cave ? 1 - world.cave.cover(p[0], p[2]) : 1), this.rain, Math.min(1, spray)); // regen koelt de motor, ook tijdens de boost: die houdt het een kwart langer vol. Hangt aan het gekozen weer en niet aan de beeldinstelling, zodat het voor iedereen gelijk is
    const near = this.near = world.heatAt ? world.heatAt(p[0], p[2]) : world.geysers ? world.geysers.heat(p[0], p[2], world.clock) : 0; // bij lava loopt de hitte sneller op en koelt de motor trager af; water blijft gewoon koelen
    const wet = Math.max(this.inWater, spray - 2); // hoe diep in het water, of hoe vol onder een waterval
    if (this.boosting) this.heat += dt * (0.2 - 0.04 * rain) * (1 + LAVA.boost * near) * (1 - clamp(wet * 4)); /* boosten in het water: opwarmen en koelen heffen elkaar op, de meter blijft staan. Een randje water telt voor een deel */ else this.heat -= dt * ((0.115 + rain * 0.115 + this.inMud * 0.22 + (this.air > 0.25 ? 0.12 : 0)) * (1 - LAVA.cool * near) + wet * 0.75);
    this.heat += dt * LAVA.touch * this.inLava;
    this.heat = Math.max(0, this.heat); if (this.heat >= 1) { this.wreck(this.inLava > 0.2 ? 'lava' : 'oververhit'); this.heat = 1; }
    const bo = this.boosting ? 1 : 0, vmax = s.vmax * this.assist * (1 + 0.24 * bo + DRAFT.top * this.tow);
    let drive = 0;
    if (alive) {
      const pw = Math.min(s.acc, (s.power * (1 + 0.5 * bo)) / Math.max(4, Math.abs(vf))) * (1 + 0.35 * bo) * (1 + DRAFT.pull * this.tow) * this.assist;
      drive = input.gas * pw * clamp((vmax - vf) / 6);
      if (input.brake > 0) { if (vf > 1.5) drive -= input.brake * 15; else drive = -input.brake * 6.5 * clamp((11 + vf) / 4); }
    }
    if (this.tumble > 0) this.tumble -= dt; const loose = this.tumble > 0;
    let ground = 0, lavaS = 0, mudS = 0, watS = 0, lean = 0, wade = 0, tug = 0, sink = 0, kindS = 0, muS = 0; const soil = world.soil;
    const st = this.steer + this.tug, cd = Math.cos(st), sd = -Math.sin(st), k = (m * G) / 4 / s.sag, c = 2 * Math.sqrt((k * m) / 4);
    if (!this.wrecked || this.wrecked < 0.02) for (const wh of this.wheels) {
      const rx0 = x[0] * wh.x + u[0] * wh.y + f[0] * wh.z, ry0 = x[1] * wh.x + u[1] * wh.y + f[1] * wh.z, rz0 = x[2] * wh.x + u[2] * wh.y + f[2] * wh.z;
      const ax = p[0] + rx0, ay = p[1] + ry0, az = p[2] + rz0;
      const ex = ax - u[0] * s.L, ez = az - u[2] * s.L, mid = s.bike ? wh.x : 0, mx = ex - x[0] * mid, mz = ez - x[2] * mid; // mx, mz: waar de band de modder raakt
      const gy = floor(world, ex, ez, ay, n3), deck = onDeck; this.deck = deck;
      if (soil) wh.bed += ((deck ? 0 : soil.under(mx, mz, f[0], f[2])) - wh.bed) * Math.min(1, dt * 20); // vertraagd, zodat de rand van een spoor geen klap geeft
      const h = gy + wh.bed, un = u[0] * n3[0] + u[1] * n3[1] + u[2] * n3[2];
      wh.ground = false; wh.N = 0; const old = wh.comp;
      let comp = 0;
      if (un > 0.25) { const d = ((ax - ex) * n3[0] + (ay - h) * n3[1] + (az - ez) * n3[2]) / un; comp = s.L + wh.R - d; }
      if (comp > 0) {
        const cv = clamp((comp - old) / dt, -8, 8); let F = k * comp + c * (cv > 0 ? 0.5 : 1.25) * cv; const over = comp - s.L * 0.72; if (over > 0) F += k * 3 * over + (cv > 0 ? c * 0.8 * cv : 0);
        F = clamp(F, 0, m * G * 2.2); wh.comp = Math.min(comp, s.L); wh.ground = true; wh.N = F; ground++;
        const cx = -u[0] * (s.L + wh.R - comp), cy = -u[1] * (s.L + wh.R - comp), cz = -u[2] * (s.L + wh.R - comp);
        const rx = rx0 + cx, ry = ry0 + cy, rz = rz0 + cz;
        this.impulse(rx, ry, rz, n3[0] * F * dt, n3[1] * F * dt, n3[2] * F * dt);
        // wielrichting, geprojecteerd op de grond
        let dx = f[0], dy = f[1], dz = f[2];
        if (wh.front) { dx = f[0] * cd + x[0] * sd; dy = f[1] * cd + x[1] * sd; dz = f[2] * cd + x[2] * sd; }
        const dn = dx * n3[0] + dy * n3[1] + dz * n3[2]; dx -= dn * n3[0]; dy -= dn * n3[1]; dz -= dn * n3[2]; const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
        const lx = n3[1] * dz - n3[2] * dy, ly = n3[2] * dx - n3[0] * dz, lz = n3[0] * dy - n3[1] * dx;
        const px = v[0] + w[1] * rz - w[2] * ry, py = v[1] + w[2] * rx - w[0] * rz, pz = v[2] + w[0] * ry - w[1] * rx;
        const vl = px * dx + py * dy + pz * dz, vs = px * lx + py * ly + pz * lz;
        const md = deck ? 0 : world.mudAt(ex, ez); lean -= n3[0] * x[0] + n3[2] * x[2]; mudS += md; wh.mud = md; const wd = world.waterAt && !deck ? Math.max(0, world.waterAt(ex, ez) - wh.bed) : 0; wh.water = wd; watS += Math.min(1, wd * 4); wade += wd;
        // modder: vers en dik zuigt en glijdt, een vastgereden spoor rolt lichter. De wanden van een spoor duwen het wiel terug.
        const soft = clamp(wh.bed / 0.26), kd = world.kindAt && !deck ? world.kindAt(ex, ez) : 0.45, sand = 1 - smooth(0.2, 0.4, kd); kindS += kd; if (world.lavaAt && !deck) lavaS += wh.lava = world.lavaAt(ex, ez); let wall = 0, slipK = 0; sink += soft * md;
        if (soil && md > 0.05) {
          wall = clamp((soil.at(mx - lx * 0.3, mz - lz * 0.3) - soil.at(mx + lx * 0.3, mz + lz * 0.3)) * 3.2, -0.55, 0.55) * smooth(1, 6, Math.abs(vl)) * md; if (wh.front) tug -= wall;
          if (wh.gx !== null && !wh.twin) { const gx = mx - wh.gx, gz = mz - wh.gz, ds = Math.hypot(gx, gz) + Math.abs(wh.whirl) * dt * 0.12; if (ds < 2.5) soil.press(mx, mz, dx, dz, s.tread ?? 0.18, this.load, ds); }
          wh.gx = mx; wh.gz = mz; wh.carry = Math.min(1, wh.carry + md * dt * 2.5);
        } else { wh.gx = null; if (wh.carry > 0) wh.carry = Math.max(0, wh.carry - (Math.abs(vl) * (wd > 0.05 ? 0.12 : 0.022) + 0.01) * dt); }
        const steep = smooth(0.45, 0.72, n3[1]);
        let mu = s.grip * lerp(1.12, lerp(0.82, 1.05, 1 - Math.min(1, s.mudDrag)), md) * (0.15 + 0.85 * steep) * (1 - 0.05 * sand) * (world.grip ?? 1) * (1 + (world.slick ? -world.slick : 0.05) * smooth(0.78, 0.9, kd) - 0.05 * smooth(0.5, 0.6, kd) * (1 - smooth(0.7, 0.8, kd)));
        const hb = input.hand && !wh.front && alive; muS += mu;
        const nEff = lerp(F, (m * G) / 4, 0.35), grip = mu * nEff;
        const sa = Math.atan2(vs, Math.abs(vl) + 2.2);
        let Fs = -Math.sin(1.45 * Math.atan(7.5 * sa)) * grip * (hb ? 0.5 : wh.front ? 1.0 : 1.08);
        let Fl = ((drive * m) / 4) * (0.4 + 0.6 * steep);
        if (md > 0.05) { const cap = nEff * (1 - md * this.grab * (0.55 + 0.45 * soft)); if (Fl > cap) { slipK = Math.min(1, (Fl / cap - 1) * 1.5); Fl = cap * (1 - 0.1 * slipK); Fs *= 1 - 0.22 * slipK; } } // doorslaan
        wh.whirl += (slipK * md * (alive ? 24 : 0) - wh.whirl) * Math.min(1, dt * 7);
        Fs = clamp(Fs, -Math.abs(vs) * m * 0.25 / dt, Math.abs(vs) * m * 0.25 / dt);
        Fs += wall * nEff * 0.85;
        if (hb) Fl = -Math.sign(vl) * Math.min(grip * 0.75, Math.abs(vl) * m * 0.2 / dt);
        Fl -= vl * m * (0.006 + 0.007 * sand + md * s.mudDrag * (world.suck ?? 1) * (0.042 + 0.042 * soft) + Math.min(0.5, wd) * 0.11);
        if (alive && input.gas < 0.05 && input.brake < 0.05) Fl -= vl * m * 0.03;
        Fl = clamp(Fl, -grip * 1.25, grip * 1.25);
        // aangrijpingspunt iets hoger dan het wiel, minder kantelen
        const lift = loose ? 0.1 : 0.62, qx = rx * 1 - cx * 0 + u[0] * lift, qy = ry + u[1] * lift, qz = rz + u[2] * lift;
        this.impulse(qx, qy, qz, (dx * Fl + lx * Fs) * dt, (dy * Fl + ly * Fs) * dt, (dz * Fl + lz * Fs) * dt);
        wh.slip = Math.abs(vs) + (hb ? Math.abs(vl) * 0.6 : 0) + Math.max(0, drive - 6) * 0.35 * (Math.abs(vl) < 14 ? 1 : 0.3) + wh.whirl * 0.22;
        wh.om = hb ? 0 : vl / wh.R + wh.whirl; wh.px = ax + cx - x[0] * mid; wh.py = ay + cy - x[1] * mid; wh.pz = az + cz - x[2] * mid; // een motor heeft zijn wielen op de middellijn
      } else { wh.gx = null; wh.comp = Math.max(0, old - dt * 3); wh.slip = 0; wh.om += (input.gas * 12 * dt); }
      wh.spin += wh.om * dt;
    }
    if (alive && ground > 1) { const g = DOWN(spd) * dt; v[0] -= u[0] * g; v[1] -= u[1] * g; v[2] -= u[2] * g; } // neerwaartse druk: op de grond blijven, los bij een schansrand
    this.inMud = mudS / 4; this.inLava = lavaS / 4; this.inWater = watS / 4; this.wade = wade / 4; this.sink = sink / 4; if (ground) this.kind = kindS / ground;
    this.tug += (clamp(tug * 0.07, -0.05, 0.05) * lerp(1, 0.5, this.load) - this.tug) * Math.min(1, dt * 9); this.ground = ground;
    if (s.bike) { if (ground) this.hold += (muS / ground - this.hold) * Math.min(1, dt * 8); this.ride(dt, (this.steer * vf * Math.abs(vf)) / ((s.hf + s.hr) * G)); }
    if (ground) this.lean += (lean / ground - this.lean) * Math.min(1, dt * 25); // dwarshelling van de grond onder de wielen, + = links hoger
    if (s.bike && this.lost && ground && alive) { this.lost = 0; this.wreck('val'); } // de rijder was de motor al kwijt: vallen bij het neerkomen
    if (ground) { if (this.air > 0.45) { this.landed = Math.min(1, this.air / 1.6); this.events.push({ t: 'land', a: this.air }); } this.air = 0; if (ground > 1 && u[1] > 0.6) { if (Math.abs(this.roll) > 5 && alive) { this.events.push({ t: 'roll', n: Math.max(1, Math.round(Math.abs(this.roll) / 6.283)) }); this.heat = Math.max(0, this.heat - 0.4); } this.roll = 0; } }
    else if (alive) {
      this.air += dt;
      // in de lucht zacht richting het terrein draaien, met een beetje invloed van gas en rem
      floor(world, p[0] + v[0] * 0.35, p[2] + v[2] * 0.35, p[1], n3); const rr = w[0] * f[0] + w[1] * f[1] + w[2] * f[2]; this.roll += rr * dt; const ar = Math.abs(this.roll);
      // Een scheve afzet gooit de auto in een rol: alleen het terrein bepaalt dat, niet de knoppen. Hoe langer de sprong, hoe rustiger hij draait.
      if (this.air <= dt * 1.5) { const T = (v[1] + Math.sqrt(Math.max(0, v[1] * v[1] + 2 * G * 0.8))) / G, s0 = this.lean; this.fling = !s.bike && !loose && spd > 18 && T > 0.7 && Math.abs(s0) > LEAN && x[1] * Math.sign(s0) > LEAN * 0.8 ? Math.sign(s0) * clamp(6.4 / T, 4, 8.5) : 0; }
      // Een motor maakt geen barrelroll: de rijder trekt hem weer recht. Zwaait hij te hevig of hangt hij al bijna ondersteboven, dan is er geen houden meer aan en valt hij.
      if (s.bike && !this.lost && !(this.swept > 0)) { const tilt = Math.atan2(x[1], u[1]), swing = tilt + rr * 0.14; if (Math.abs(this.air <= dt * 1.5 ? swing : tilt) > (this.air <= dt * 1.5 ? 0.85 : 1.4)) this.lost = Math.sign(swing) || 1; }
      if (this.lost) { const k = clamp(this.lost * 3.2 - rr, -1, 1) * 14 * dt * (Math.abs(Math.atan2(x[1], u[1])) < 1.5 ? 1 : 0); w[0] += f[0] * k; w[1] += f[1] * k; w[2] += f[2] * k; }
      const spin = this.fling && ar < 5.4; if (spin) { const k = clamp(this.fling - rr, -1, 1) * 26 * dt; w[0] += f[0] * k; w[1] += f[1] * k; w[2] += f[2] * k; }
      const g = (spin || loose ? 0 : ar > 2.5 ? 9 : 2.4) * dt; if (!spin && ar > 2.5 && u[1] > 0.5) { const k = rr * Math.min(1, dt * 7); w[0] -= f[0] * k; w[1] -= f[1] * k; w[2] -= f[2] * k; }
      w[0] += (u[1] * n3[2] - u[2] * n3[1]) * g; w[1] += (u[2] * n3[0] - u[0] * n3[2]) * g * 0.2; w[2] += (u[0] * n3[1] - u[1] * n3[0]) * g;
      const pc = (spin ? 0 : input.brake - input.gas * 0.25) * 0.9 * dt; w[0] += x[0] * pc; w[1] += x[1] * pc; w[2] += x[2] * pc;
      w[1] -= input.steer * (s.bike ? 0.3 : 0.8) * dt;
    }
    if (alive && ground > 1) { // stuurhulp: draaisnelheid volgt de stuurstand
      const want = clamp(-(this.steer + this.tug) * vf / (s.hf + s.hr) * 1.0, s.bike ? -1.9 : -1.5, s.bike ? 1.9 : 1.5) * (input.hand ? 1.35 : 1), yr = w[0] * u[0] + w[1] * u[1] + w[2] * u[2], sl = vf > 6 ? Math.asin(clamp((v[0] * x[0] + v[2] * x[2]) / (spd || 1), -1, 1)) : 0, over = input.hand ? 0 : Math.sign(sl) * Math.max(0, Math.abs(sl) - 0.36) * 9, a = (clamp(want - yr, -3, 3) * (s.bike ? 7 : 2.2) + over) * dt * (ground / 4);
      w[0] += u[0] * a; w[1] += u[1] * a; w[2] += u[2] * a;
    }
    if (alive && !loose && ground < 3 && this.air < 0.3 && u[1] < 0.88 && u[1] > -0.2) { const g = 5.5 * dt; w[0] -= u[2] * g; w[2] += u[0] * g; } // omrollen tegenwerken
    if (s.open && alive && !loose && !this.lost && !(this.air > 0 && this.fling)) { // de rijder houdt de motor in balans, dwars op de grond onder hem. Een motor blijft op een zijhelling half overeind, anders smijt een schuine landing hem om. Op een quad iets minder
      floor(world, p[0], p[2], p[1], n3); if (s.bike) { const k = this.air > 0 ? 0 : 0.55; n3[0] *= k; n3[2] *= k; if (!k) n3[1] = 1; } /* in de lucht trekt hij hem recht overeind */ const e = (u[1] * n3[2] - u[2] * n3[1]) * f[0] + (u[2] * n3[0] - u[0] * n3[2]) * f[1] + (u[0] * n3[1] - u[1] * n3[0]) * f[2], g = (clamp(e, -0.7, 0.7) * 60 - (w[0] * f[0] + w[1] * f[1] + w[2] * f[2]) * 9) * dt * (ground ? 1 : s.bike ? 0.38 : 0.5) * (s.bike ? 1 : 0.8);
      w[0] += f[0] * g; w[1] += f[1] * g; w[2] += f[2] * g;
    }
    const dmp = Math.exp(-dt * (this.wrecked ? 0.25 : loose ? 0.35 : ground ? 1.5 : 1.3)); w[0] *= dmp; w[1] *= dmp; w[2] *= dmp;
    const dr = Math.exp(-dt * (0.004 + spd * 0.0006 * (1 - DRAFT.drag * this.tow))); v[0] *= dr; v[2] *= dr;
    if (world.coast && this.wade > 0.12) { const k = Math.exp(-dt * Math.min(1.1, (this.wade - 0.12) * 1.8)); v[0] *= k; v[2] *= k; } // de zee remt zodra het dieper wordt dan een dun laagje
    if (alive && ground > 2 && !input.gas && !input.brake && spd < 1.5) { const h = Math.exp(-dt * 7); v[0] *= h; v[2] *= h; }
    this.body(dt);
    this.rocks(); if (world.bridges?.length) this.rails();
    const wm = Math.hypot(w[0], w[1], w[2]); const wx = this.wrecked ? 12 : 9; if (wm > wx) { w[0] *= wx / wm; w[1] *= wx / wm; w[2] *= wx / wm; }
    p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt;
    if (world.cave) { const top = world.cave.roof(p[0], p[2]) - s.box[1] - 0.4; if (p[1] > top && p[1] < top + 6) { p[1] = top; if (v[1] > 0) v[1] *= -0.2; } } // het plafond van de grot
    const q = this.q, h = dt * 0.5, [a, b, cc, d] = q;
    q[0] += h * (w[0] * d + w[1] * cc - w[2] * b); q[1] += h * (w[1] * d + w[2] * a - w[0] * cc); q[2] += h * (w[2] * d + w[0] * b - w[1] * a); q[3] += h * (-w[0] * a - w[1] * b - w[2] * cc);
    const l = Math.hypot(...q); q[0] /= l; q[1] /= l; q[2] /= l; q[3] /= l;
    if (u[1] < 0.25 && spd < 9) this.upside += dt; else this.upside = Math.max(0, this.upside - dt * 2);
    this.dirt = clamp(this.dirt + dt * (this.inMud * Math.min(1, spd / 15) * 0.16 + (ground ? Math.min(1, spd / 35) * 0.0035 : 0)));
    this.hit *= Math.exp(-dt * 6); this.landed *= Math.exp(-dt * 5);
  }
  body() {
    const { p, v, w, x, u, f, world } = this, s0 = this.spec.cy;
    for (const c of this.hull) {
      const rx = x[0] * c[0] + u[0] * c[1] + f[0] * c[2], ry = x[1] * c[0] + u[1] * c[1] + f[1] * c[2], rz = x[2] * c[0] + u[2] * c[1] + f[2] * c[2];
      const h = floor(world, p[0] + rx, p[2] + rz, p[1] + ry), pen = h - (p[1] + ry); if (pen <= 0) continue;
      if (u[1] < -0.2 && c[1] > s0 && !this.wrecked) this.wreck('dak'); // op het dak is meteen total loss
      if (this.spec.open && u[1] < (this.spec.bike ? 0.2 : 0.05) && !this.wrecked) this.wreck('val'); // een motor of quad op zijn kant: gevallen
      floor(world, p[0] + rx, p[2] + rz, p[1] + ry, n3); this.contact(rx, ry, rz, n3[0], n3[1], n3[2], pen * n3[1], n3[1] > 0.7 ? 0 : 0.1, 0.45, n3[1] < 0.62 ? 15 : u[1] < 0.3 ? 13 : 1e9, 'wand');
    }
  }
  contact(rx, ry, rz, nx, ny, nz, pen, rest, mu, limit, why) {
    const { p, v, w } = this;
    const px = v[0] + w[1] * rz - w[2] * ry, py = v[1] + w[2] * rx - w[0] * rz, pz = v[2] + w[0] * ry - w[1] * rx, vn = px * nx + py * ny + pz * nz;
    const push = Math.min(pen, 0.6) * 0.3; p[0] += nx * push; p[1] += ny * push; p[2] += nz * push;
    if (vn >= 0) return;
    const j = (-(1 + rest) * vn) / this.invMass(rx, ry, rz, nx, ny, nz); this.impulse(rx, ry, rz, nx * j, ny * j, nz * j);
    let tx = px - vn * nx, ty = py - vn * ny, tz = pz - vn * nz; const tl = Math.hypot(tx, ty, tz);
    if (tl > 0.05) { tx /= tl; ty /= tl; tz /= tl; const jt = Math.min(mu * j, tl / this.invMass(rx, ry, rz, tx, ty, tz)); this.impulse(rx, ry, rz, -tx * jt, -ty * jt, -tz * jt); }
    if (-vn > 3) { this.hit = Math.max(this.hit, Math.min(1, -vn / 16)); this.events.push({ t: 'hit', a: -vn, x: p[0] + rx, y: p[1] + ry, z: p[2] + rz, n: [nx, ny, nz] }); }
    if (-vn > 9 && ny < 0.75) this.topple(-vn * 0.05); if (-vn > 5 && ny < 0.8) this.damage = Math.min(1, this.damage + (-vn - 5) * 0.022); if (-vn > limit * (1 - 0.3 * this.damage)) this.wreck(why);
  }
  // Brugleuning: houdt de wagen op het dek, ook als hij schuin ertegenaan komt of laag springt
  rails() {
    const { p, v, f, spec: s } = this;
    for (const b of this.world.bridges) {
      const q = b.at(p[0], p[2]); if (!q || Math.abs(q.a) > b.rail || p[1] > b.y + 5) continue;
      const side = Math.sign(q.s) || 1, room = b.w - 0.25 - s.box[0] * Math.abs(f[0] * q.nz * -1 + f[2] * q.nx) - s.box[2] * Math.abs(f[0] * q.nx + f[2] * q.nz), over = Math.abs(q.s) - Math.max(1, room); if (over <= 0 || over > 4) continue;
      p[0] -= q.nx * side * over; p[2] -= q.nz * side * over; const out = (v[0] * q.nx + v[2] * q.nz) * side; if (out <= 0) continue;
      v[0] -= q.nx * side * out * 1.15; v[2] -= q.nz * side * out * 1.15; if (out > 3) { this.hit = Math.max(this.hit, Math.min(1, out / 16)); this.damage = Math.min(1, this.damage + (out - 3) * 0.012); this.events.push({ t: 'hit', a: out, x: p[0] + q.nx * side * s.box[0], y: p[1], z: p[2] + q.nz * side * s.box[0], n: [-q.nx * side, 0, -q.nz * side] }); }
    }
  }
  rocks() {
    const { p, f, spec: s } = this;
    for (const k of this.world.rocksNear(p[0], p[2])) for (const o of [-1, 0, 1]) {
      const cx = p[0] + f[0] * o * s.box[2] * 0.62, cy = p[1] + 0.1 + f[1] * o * s.box[2] * 0.62, cz = p[2] + f[2] * o * s.box[2] * 0.62;
      if (k.dik && (cy > k.top || cy < k.y - 2.5)) continue; // een stam is een paal: even dik over de hele hoogte, dus je schuift er niet overheen
      const dx = cx - k.x, dy = k.dik ? 0 : cy - k.y, dz = cz - k.z, rr = (k.dik || k.r * 0.9) + s.box[0] * 0.85, d2 = dx * dx + dy * dy + dz * dz; if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2) || 1; let nx = dx / d, ny = dy / d, nz = dz / d; if (k.r < 0.7) { ny += 0.8; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l; }
      this.contact(cx - nx * s.box[0] * 0.8 - p[0], cy - ny * 0.4 - p[1], cz - nz * s.box[0] * 0.8 - p[2], nx, ny, nz, rr - d, 0.2, 0.3, k.r < 0.7 ? 1e9 : (s.mass > 3000 ? 21 : 16) * (k.dik < 0.2 ? 1.5 : 1), k.dik ? 'boom' : 'rots');
    }
  }
}

export function collideCars(a, b) {
  if (a.ghost > 0 || b.ghost > 0) return;
  const dx = a.p[0] - b.p[0], dy = a.p[1] - b.p[1], dz = a.p[2] - b.p[2]; if (dx * dx + dy * dy + dz * dz > 60) return;
  const fall = [a.v[1], b.v[1]], av = [...a.v], bv = [...b.v]; // snelheden van voor de klap
  for (const i of [-1, 1]) for (const j of [-1, 1]) {
    const la = i * a.spec.box[2] * 0.5, lb = j * b.spec.box[2] * 0.5, ra = a.spec.box[0] * 1.12, rb = b.spec.box[0] * 1.12;
    const ax = a.f[0] * la, ay = a.f[1] * la, az = a.f[2] * la, bx = b.f[0] * lb, by = b.f[1] * lb, bz = b.f[2] * lb;
    let nx = dx + ax - bx, ny = (dy + ay - by) * 0.8, nz = dz + az - bz; const d = Math.hypot(nx, ny, nz), pen = ra + rb - d; if (pen <= 0 || d < 1e-4) continue;
    nx /= d; ny /= d; nz /= d;
    const ma = a.spec.mass, mb = b.spec.mass, t = ma + mb, k = pen * 0.35;
    a.p[0] += nx * k * mb / t; a.p[1] += ny * k * mb / t; a.p[2] += nz * k * mb / t; b.p[0] -= nx * k * ma / t; b.p[1] -= ny * k * ma / t; b.p[2] -= nz * k * ma / t;
    const vn = (a.v[0] - b.v[0]) * nx + (a.v[1] - b.v[1]) * ny + (a.v[2] - b.v[2]) * nz; if (vn >= 0) continue;
    const J = (-1.3 * vn) / (a.invMass(ax, ay, az, nx, ny, nz) + b.invMass(bx, by, bz, nx, ny, nz));
    const lean = [a, b].map((c) => c.w[0] * c.f[0] + c.w[1] * c.f[1] + c.w[2] * c.f[2]);
    a.impulse(ax, ay, az, nx * J, ny * J, nz * J); b.impulse(bx, by, bz, -nx * J, -ny * J, -nz * J);
    // Van boven op een ander geland: de onderste is meteen total loss, de bovenste komt er heel vanaf.
    const top = ny > 0.55 ? a : ny < -0.55 ? b : null, low = top === a ? b : a, stomp = top && !top.wrecked && vn < -1.8 && (top.p[1] - low.p[1]) > low.spec.box[1] + Math.max(0, still(top.spec) - still(low.spec)) && fall[top === a ? 0 : 1] < -1;
    const mx = b.p[0] + bx + nx * rb, my = b.p[1] + by + ny * rb, mz = b.p[2] + bz + nz * rb;
    for (const [c, o] of [[a, b], [b, a]]) {
      const dv = J / c.spec.mass; if (-vn > 1.5) { c.hit = Math.max(c.hit, Math.min(1, dv / 9)); c.events.push({ t: 'hit', a: -vn, x: mx, y: my, z: mz, by: o, n: c === a ? [nx, ny, nz] : [-nx, -ny, -nz] }); }
      if (stomp) { if (c === low && !c.wrecked) { c.wreck('geplet'); c.by = o; } continue; }
      // Drie soorten klappen. struck: de ander ramt c met zijn neus. rams: c rijdt zelf met zijn neus ergens op. Anders schuren ze langs elkaar.
      const q = c === a ? 1 : -1, ov = c === a ? bv : av, to = (d) => q * (nx * d[0] + ny * d[1] + nz * d[2]); // to = hoeveel van d naar c toe wijst
      const bike = !!c.spec.bike, heavy = o.spec.mass > c.spec.mass * (bike ? 1.3 : 2.2), struck = to(o.f) > 0.55 && to(ov) > 0, rams = !struck && to(c.f) < -0.55 && to(ov) < 4;
      const side = to(c.x), tip = bike ? 7 : struck && c.spec.mass < o.spec.mass * 2.2 ? 4.5 : 8; // vanaf deze klap in de zij kan c omslaan
      if (bike && dv < tip) { // de rijder vangt een licht stootje op: de motor wiebelt, maar valt niet om
        const r = (c.w[0] * c.f[0] + c.w[1] * c.f[1] + c.w[2] * c.f[2] - lean[c === a ? 0 : 1]) * 0.85; for (let i = 0; i < 3; i++) c.w[i] -= c.f[i] * r; c.wobV = clamp(c.wobV - side * dv * 0.7, -5, 5);
      } else if (dv > tip && !c.wrecked && c.ghost <= 0 && Math.abs(side) > 0.55) { c.topple(dv * 0.13); const k = -side * Math.min(5, dv * 0.55); for (let i = 0; i < 3; i++) c.w[i] += c.f[i] * k; c.v[1] += Math.min(3, dv * 0.35); }
      // Alleen een echte ram maakt een wagen stuk, niet langs elkaar schuren. Wie zelf een ander ramt, komt er goed vanaf, tenzij hij al zwaar beschadigd is of hard op iets veel zwaarders knalt.
      let limit = struck ? (bike ? 9 : (o.boosting ? (heavy ? 7.5 : 5.5) : 9.5) * (c.spec.open ? 1.4 : 1)) : rams ? (heavy ? (bike ? 11 : 16) : 1e9) : bike ? 9 : 14;
      limit *= 1 - 0.35 * c.damage; if (rams && c.damage > 0.7) limit = Math.min(limit, 6.5);
      if (dv > limit) c.wreck(o.isPlayer ? 'door jou' : 'geramd'); else if (dv > 2) c.damage = Math.min(1, c.damage + (dv - 2) * (struck ? 0.045 : 0.018));
    }
  }
}
