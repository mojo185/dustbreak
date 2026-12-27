// Wedstrijd: startopstelling, tegenstanders, ronden, posities en herstarten na een crash.
import { Car, collideCars } from './vehicle.js';
import { clamp, lerp, rng } from './noise.js';

const NAMES = ['Vosberg', 'Ramos', 'Okoye', 'Lindqvist', 'Tanaka', 'Dubois', 'Kowalski'];
export const LAPS = 3;
export class Race {
  constructor(world, playerType = 'pickup', seed = 5, laps = LAPS) {
    this.world = world; this.laps = laps; this.time = -4; this.r = rng(seed); this.cars = []; this.finishOrder = []; this.demo = false;
    const types = ['buggy', 'pickup', 'kolos', 'buggy', 'pickup', 'buggy', 'kolos'], R = world.main;
    for (let i = 0; i < 8; i++) {
      const pl = i === 7, c = new Car(pl ? playerType : types[i], world), back = 8 + Math.floor(i / 2) * 9, j = R.at(-Math.round(back / R.step)), side = i % 2 ? -3.2 : 3.2;
      c.place(R.x[j] + R.tz[j] * side, R.z[j] - R.tx[j] * side, R.tx[j], R.tz[j]);
      c.isPlayer = pl; c.id = i; c.name = pl ? 'Jij' : NAMES[i]; c.route = R; c.idx = j; c.lap = -1; c.prog = R.prog[j]; c.total = c.prog - 1;
      c.ai = { lane: side * 0.8, skill: 0.93 + 0.012 * i + this.r() * 0.03, t: this.r() * 9, stuck: 0, branch: this.r() < 0.45, boost: 0, off: 0 };
      c.wreckTime = 2.6; c.off = 0; c.respawns = 0; c.finished = 0; this.cars.push(c);
    }
    this.player = this.cars[7]; this.rank();
  }
  track(c) {
    const { main, branch } = this.world, R = c.route;
    const look = (Q, from, lo, hi) => { let b = Q.at(from), bd = 1e9; for (let k = lo; k <= hi; k++) { const i = Q.at(from + k), d = (Q.x[i] - c.p[0]) ** 2 + (Q.z[i] - c.p[2]) ** 2; if (d < bd) { bd = d; b = i; } } return [b, bd]; };
    let [i, d] = look(R, c.idx, -5, 9);
    if (R === main) {
      if (i >= branch.from + 4 && i < branch.to - 4) { const [bi, bd] = look(branch, Math.round((i - branch.from) / (branch.to - branch.from) * branch.n), -60, 60); if (bd + 9 < d && bi > 8) { c.route = branch; i = bi; d = bd; } }
    } else {
      const [mi, md] = look(main, Math.round(lerp(branch.from, branch.to, i / branch.n)), -70, 70);
      if (i >= branch.n - 3 || md + 9 < d) { c.route = main; i = mi; d = md; }
    }
    c.idx = i; c.dist = Math.sqrt(d);
    const pr = c.route.prog[i]; if (c.prog > 0.8 && pr < 0.2) c.lap++; else if (c.prog < 0.2 && pr > 0.8) c.lap--; c.prog = pr; c.total = c.lap + pr;
    c.wrong = c.v[0] * c.route.tx[i] + c.v[2] * c.route.tz[i] < -4;
  }
  respawn(c) {
    const R = c.route; let i = R.at(c.idx - 2), best = 0;
    // vrije plek kiezen
    for (const s of [0, 3, -3, 5, -5]) { const x = R.x[i] + R.tz[i] * s, z = R.z[i] - R.tx[i] * s; if (!this.cars.some((o) => o !== c && Math.hypot(o.p[0] - x, o.p[2] - z) < 5)) { best = s; break; } }
    c.place(R.x[i] + R.tz[i] * best, R.z[i] - R.tx[i] * best, R.tx[i], R.tz[i]);
    const s = 14; c.v = [R.tx[i] * s, 0, R.tz[i] * s]; c.ghost = 1.6; c.off = 0; c.ai.stuck = 0; c.respawns++; c.events.push({ t: 'respawn' });
  }
  drive(c, dt) {
    const a = c.ai, inp = c.input; a.t += dt;
    let R = c.route; const { main, branch } = this.world; let base = c.idx;
    if (R === main && a.branch && base > branch.from - 22 && base < branch.from + 26) { let bd = 1e9; for (let q = 0; q < 50; q++) { const d = (branch.x[q] - c.p[0]) ** 2 + (branch.z[q] - c.p[2]) ** 2; if (d < bd) { bd = d; base = q; } } if (bd < 500) R = branch; else base = c.idx; }
    if (base > branch.to + 5 && R === main && !a.rolled) { a.branch = this.r() < 0.45; a.rolled = true; } if (base < 50) a.rolled = false;
    const sp = Math.max(4, Math.abs(c.speed)), la = Math.round((6 + sp * 0.62) / R.step);
    const conv = (k) => { if (R === branch && base + k >= R.n) return [main, main.at(branch.to + base + k - R.n)]; return [R, R.at(base + k)]; };
    const [Q, t] = conv(la);
    // uitwijken voor auto's vlak voor ons
    let off = 0; for (const o of this.cars) { if (o === c || o.wrecked) continue; const dx = o.p[0] - c.p[0], dz = o.p[2] - c.p[2], fw = dx * c.f[0] + dz * c.f[2], sd = dx * c.x[0] + dz * c.x[2]; if (fw > 1 && fw < 17 && Math.abs(sd) < 2.6 && o.speed < c.speed + 1) off += (sd > 0 ? -1 : 1) * 3.2 * (1 - fw / 17); }
    for (const [k, kk] of [[8, 1], [16, 1]]) for (const s of this.world.rocksNear(c.p[0] + c.f[0] * k, c.p[2] + c.f[2] * k)) { const dx = s.x - c.p[0], dz = s.z - c.p[2], fw = dx * c.f[0] + dz * c.f[2], sd = dx * c.x[0] + dz * c.x[2]; if (fw > 0 && fw < 26 && Math.abs(sd) < s.r + 1.8) off += (sd > 0 ? -1 : 1) * kk * 1.4; }
    a.off += clamp(off - a.off, -dt * 7, dt * 7);
    const wob = Math.sin(a.t * 0.35 + c.id * 2) * 1.5, lim = Q.w[t] - 3;
    // binnenbocht opzoeken
    const lane = clamp(a.lane + wob + a.off - clamp(Q.k[t] * 260, -3.5, 3.5), -lim, lim); // + = links van de rijrichting
    const tx = Q.x[t] + Q.tz[t] * lane, tz = Q.z[t] - Q.tx[t] * lane;
    const dx = tx - c.p[0], dz = tz - c.p[2], lx = dx * c.x[0] + dz * c.x[2], lz = dx * c.f[0] + dz * c.f[2];
    const lim2 = c.spec.steer * lerp(1, 0.24, clamp((Math.abs(c.speed) - 4) / 38)), des = Math.atan2(-2 * lx * (c.spec.hf + c.spec.hr), lx * lx + lz * lz) * 1.35;
    inp.steer = lz < 0 ? (lx > 0 ? -1 : 1) : clamp(des / lim2, -1, 1);
    let vt = 99; for (const k of [2, 6, 10]) { const [q, i] = conv(k); vt = Math.min(vt, q.v[i]); }
    vt *= a.skill; const gap = this.player && !this.demo && c !== this.player ? c.total - this.player.total : 0, L = 2459;
    const rb = clamp(-gap * L / 130, -1, 1); c.assist = lerp(1, rb > 0 ? 1.09 : 0.86, Math.abs(rb)) * lerp(0.95, 1, clamp((a.skill - 0.9) * 10)); vt *= rb > 0 ? 1 + rb * 0.06 : 1 + rb * 0.12;
    inp.gas = c.speed < vt ? 1 : c.speed < vt + 2 ? 0.4 : 0; inp.brake = c.speed > vt + 3 ? clamp((c.speed - vt) / 8) : 0; inp.hand = false;
    // af en toe pakt een tegenstander op een schans een barrelroll
    if (c.air < 0.05) a.stunt = 0; else if (!a.stunt) a.stunt = c.air > 0.1 && c.speed > 30 && c.v[1] > 3.5 && this.r() < 0.22 ? (this.r() < 0.5 ? 1 : -1) : 9; inp.trick = a.stunt < 9 && a.stunt !== 0 && Math.abs(c.roll) < 4.6; if (inp.trick) inp.steer = a.stunt;
    if (a.boost > 0) { a.boost -= dt; inp.boost = c.heat < 0.82 && vt > 32 && Math.abs(inp.steer) < 0.4; } else { inp.boost = false; if (this.time > 3 && vt > 40 && c.heat < 0.25 && this.r() < dt * (0.15 + 0.35 * Math.max(0, rb))) a.boost = 1.2 + this.r() * 2; }
    if (Math.abs(c.speed) < 2.5 && this.time > 1) a.stuck += dt; else a.stuck = Math.max(0, a.stuck - dt * 2);
    if (a.stuck > 2.2) this.respawn(c);
  }
  step(dt) {
    this.time += dt; const go = this.time >= 0;
    for (const c of this.cars) {
      if (!go) { c.rev = c.input.gas; c.input.gas = 0; c.input.brake = 0; c.input.boost = false; c.input.steer = 0; const h = Math.exp(-dt * 9); c.v[0] *= h; c.v[2] *= h; }
      else if (!c.isPlayer || this.demo || c.finished) this.drive(c, dt);
      if (c.finished) { c.input.boost = false; if (c.speed > 24) c.input.gas = 0; }
      c.step(dt); this.track(c);
      if (go) {
        const far = c.dist > c.route.w[c.idx] + 16 || this.world.edgeAt(c.p[0], c.p[2]) > 40; c.off = far ? c.off + dt : 0;
        if ((c.wrecked > c.wreckTime) || c.upside > 1.6 || c.off > 2.2 || c.p[1] < -30) this.respawn(c);
        if (!c.finished && c.lap >= this.laps) { c.finished = this.time; this.finishOrder.push(c); c.events.push({ t: 'finish' }); }
      }
    }
    for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) collideCars(this.cars[i], this.cars[j]);
    this.rank();
  }
  rank() {
    this.order = [...this.cars].sort((a, b) => (a.finished && b.finished ? a.finished - b.finished : a.finished ? -1 : b.finished ? 1 : b.total - a.total)); this.order.forEach((c, i) => (c.pos = i + 1));
  }
}
