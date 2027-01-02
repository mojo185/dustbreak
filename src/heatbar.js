// De boostbalk: warm en brandend als de motor heter wordt, blauw met stoom en druppels als hij afkoelt.
// Een klein eigen 2D-doek achter de cijfers. Het vuur is een rooster waarin hitte omhoog schuift en onderweg dooft; stoom, druppels en vonken zijn losse deeltjes.
import { clamp, lerp, smooth } from './noise.js';

export const HOT = 0.66; // vanaf hier klinkt het alarm en staat de hele balk in brand
const L = 24, TOP = 66, BAR = 14, LOW = 30, CELL = 2, MAX = 90; // randen rond de balk in schermpunten; CELL = grootte van een vuurvakje
const STEAM = 0, DROP = 1, SPARK = 2;

export class HeatBar {
  constructor(rnd = Math.random) { this.rnd = rnd; this.l = []; this.t = 0; this.size(180); this.clear(); }
  size(w) {
    this.w = w; this.W = w + L * 2; this.H = TOP + BAR + LOW; this.gw = Math.ceil(this.W / CELL); this.gh = Math.ceil((TOP + 5) / CELL); this.T = new Float32Array(this.gw * this.gh); this.img = null;
  }
  clear() { this.last = 0; this.heat = 0; this.cold = 0; this.fire = 0; this.steam = 0; this.wet = 0; this.acc = 0; this.puff = 0; this.drip = 0; this.spit = 0; this.lit = false; this.l.length = 0; this.T.fill(0); }
  // iets te zien naast een lege balk
  get busy() { return this.heat > 0.002 || this.lit || this.l.length > 0; }
  add(k, x, y, vx, vy, life, r) { if (this.l.length < MAX) this.l.push({ k, x, y, vx, vy, t: 0, life, r, s: this.rnd() }); }
  // c = { heat, inWater, wrecked, boosting } van de speler
  step(dt, c) {
    if (!(dt > 0)) return; if (c.wrecked) { if (this.busy) this.clear(); return; }
    const R = this.rnd, rate = (c.heat - this.last) / dt, up = rate > 0.001, down = rate < -0.001, both = !!c.boosting && c.inWater > 0.05 && !down; /* boosten in het water: de meter staat stil, het vuur sist in de stoom */ this.last = this.heat = c.heat; this.t += dt;
    const ease = (a, b, v) => a + (b - a) * (1 - Math.exp(-dt * v));
    if (up || down || both) this.cold = ease(this.cold, down ? 1 : 0, 9);
    this.fire = ease(this.fire, up || both ? smooth(0.12, HOT, c.heat) * 0.55 + smooth(HOT - 0.06, 0.95, c.heat) * 0.45 : 0, up || both ? 7 : 5);
    this.steam = ease(this.steam, down ? clamp(-rate / 0.3, 0.3, 1.6) * smooth(0.02, 0.3, c.heat) : both ? 0.8 * smooth(0.02, 0.3, c.heat) : 0, 8); this.wet = ease(this.wet, (down || both) && c.inWater > 0.05 ? 1 : 0, 8);
    const w = this.w * c.heat, y0 = TOP;
    // stoom slaat van de balk af, druppels lopen eronderlangs weg
    for (this.puff += dt * this.steam * 42; this.puff >= 1; this.puff--) this.add(STEAM, L + R() * w, y0 + 2 + R() * 6, (R() - 0.35) * 16, -20 - R() * 26, 0.8 + R() * 0.7, 6 + R() * 7);
    for (this.drip += dt * (this.steam * 14 + this.wet * 34); this.drip >= 1; this.drip--) { const hop = R() < this.wet * 0.7; this.add(DROP, L + R() * w, hop ? y0 : y0 + BAR - 1, (R() - 0.5) * (hop ? 70 : 8), hop ? -50 - R() * 70 : 4 + R() * 14, 0.7, 1.1 + R() * 1.3); }
    for (this.spit += dt * smooth(0.45, 1, this.fire) * 26; this.spit >= 1; this.spit--) this.add(SPARK, L + R() * w, y0 + R() * 5, (R() - 0.4) * 60, -50 - R() * 80, 0.4 + R() * 0.5, 0.8 + R() * 0.9);
    let n = 0; for (const p of this.l) { p.t += dt; if (p.t >= p.life) continue; if (p.k === DROP) p.vy += 190 * dt; else if (p.k === STEAM) { p.vx += Math.sin(this.t * 3 + p.s * 9) * 22 * dt; p.vy *= 1 - 0.7 * dt; } else p.vx += (R() - 0.5) * 300 * dt; p.x += p.vx * dt; p.y += p.vy * dt; this.l[n++] = p; } this.l.length = n;
    if (this.fire > 0.01 || this.lit) for (this.acc = Math.min(this.acc + dt, 0.1); this.acc >= 1 / 60; this.acc -= 1 / 60) this.burn(w);
  }
  burn(w) {
    const { T, gw, gh, fire: f, t } = this, R = this.rnd, a = L / CELL, b = (L + w) / CELL, base = (gh - 1) * gw, cool = 1 / lerp(6, 34, f); let any = false;
    for (let x = 0; x < gw; x++) { // bron: tongen die langs de balk wandelen, het felst bij de punt
      const inb = x >= a && x < b, tip = smooth(b - 16, b - 2, x), n = 0.5 + 0.28 * Math.sin(x * 0.42 + t * 9) + 0.22 * Math.sin(x * 0.9 - t * 14.3);
      T[base + x] = inb && f > 0.02 ? Math.min(1, (0.3 + 0.7 * n + 0.3 * tip) * smooth(0, 0.3, f) * (0.8 + 0.35 * R())) : 0;
    }
    // elke rij neemt de hitte van de rij eronder over, een stukje opzij en iets koeler: zo ontstaan likkende tongen
    for (let y = 0; y < gh - 1; y++) { const sway = Math.sin(t * 5.1 + y * 0.19) * 0.45, row = (y + 1) * gw; for (let x = 1; x < gw - 2; x++) {
      const p = clamp(x + sway + Math.sin(x * 0.33 + y * 0.21 + t * 7.7) * 0.55, 1, gw - 3), k = p | 0, q = p - k, i = row + k, gap = 1 + 0.55 * Math.sin(x * 0.55 + Math.sin(y * 0.2 + t * 6) * 1.6 + t * 2.3) + 0.35 * Math.sin(x * 0.23 - y * 0.31 - t * 11);
      const v = Math.max(0, (T[i] * (1 - q) + T[i + 1] * q) * 0.8 + (T[i - 1] + T[i + 2]) * 0.1 - cool * (gap + (R() - 0.5) * 0.5)); T[y * gw + x] = v; if (v > 0.02) any = true;
    } }
    this.lit = any || f > 0.02;
  }
}

const mix = (a, b, k) => a.map((v, i) => Math.round(lerp(v, b[i], k))), rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const FIRE = [[150, 20, 4], [232, 62, 8], [255, 146, 24], [255, 220, 110], [255, 250, 225]];
const RAMP = (() => { const o = new Uint8ClampedArray(256 * 4); for (let i = 0; i < 256; i++) { const t = i / 255, k = Math.min(3.999, t * 4.4), c = mix(FIRE[k | 0], FIRE[(k | 0) + 1], k % 1); o.set([...c, 255 * smooth(0.03, 0.34, t) * 0.94], i * 4); } return o; })();

// Tekent de balk op het doek. on = uitgebreid; uit = de eenvoudige balk uit style.css, alleen met de kleuren.
export class HeatView {
  constructor(box) {
    this.box = box; this.bar = new HeatBar(); this.cv = document.createElement('canvas'); this.cv.setAttribute('aria-hidden', 'true'); box.append(this.cv); this.ctx = this.cv.getContext('2d'); this.fc = document.createElement('canvas'); this.on = null; this.empty = false;
    const s = (this.puff = document.createElement('canvas')); s.width = s.height = 64; const x = s.getContext('2d'); // een wolkje uit een paar zachte bollen
    for (const [a, b, r, o] of [[32, 34, 26, 0.5], [22, 28, 16, 0.4], [42, 26, 17, 0.4], [36, 42, 16, 0.35]]) { const g = x.createRadialGradient(a, b, 0, a, b, r); g.addColorStop(0, `rgba(232,246,255,${o})`); g.addColorStop(1, 'rgba(200,232,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }
    this.fit(); new ResizeObserver(() => this.fit()).observe(box);
  }
  fit() {
    const w = this.box.clientWidth; if (!w) return; const d = Math.min(2, window.devicePixelRatio || 1), b = this.bar; if (w === b.w && d === this.d) return;
    this.d = d; b.size(w); this.cv.width = b.W * d; this.cv.height = b.H * d; Object.assign(this.cv.style, { width: b.W + 'px', height: b.H + 'px', left: -L + 'px', top: -TOP + 'px' }); this.fc.width = b.gw; this.fc.height = b.gh; this.img = new ImageData(b.gw, b.gh); this.empty = false;
  }
  update(dt, c, on) {
    if (on !== this.on) { this.on = on; this.box.classList.toggle('vuur', on); this.bar.clear(); this.empty = false; }
    if (!on) return; const b = this.bar; b.step(dt, c); if (!this.img || (!b.busy && this.empty)) return; this.draw(); this.empty = !b.busy;
  }
  shape(x, y, w, h) { const g = this.ctx, k = h * 0.3; g.beginPath(); g.moveTo(x + k, y); g.lineTo(x + w + k, y); g.lineTo(x + w - k, y + h); g.lineTo(x - k, y + h); g.closePath(); }
  draw() {
    const g = this.ctx, b = this.bar, { heat: h, cold, fire, t } = b, W = b.w * h, d = this.d; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, b.W, b.H);
    const jit = smooth(HOT, 1, h) * (1 - cold) * 1.6; g.translate(Math.sin(t * 71) * jit, Math.sin(t * 93) * jit);
    this.shape(L, TOP, b.w, BAR); g.fillStyle = 'rgba(10,6,4,.62)'; g.fill();
    if (W > 0.5) {
      const hot = [mix([222, 128, 16], [190, 24, 4], smooth(0.3, 0.8, h)), mix([255, 196, 60], [255, 236, 170], smooth(0.5, 1, h))], ice = [[14, 62, 190], [120, 226, 255]], lo = mix(hot[0], ice[0], cold), hi = mix(hot[1], ice[1], cold);
      g.save(); this.shape(L, TOP, W, BAR); g.clip(); const G = g.createLinearGradient(L, 0, L + W, 0); G.addColorStop(0, rgb(lo)); G.addColorStop(0.7, rgb(mix(lo, hi, 0.55))); G.addColorStop(1, rgb(hi)); g.fillStyle = G; g.fillRect(0, TOP, b.W, BAR);
      // banen die door de balk trekken: gloeiend naar de punt, water terug
      for (let i = 0; i < 6; i++) { const v = (i * 0.37 + t * (cold > 0.5 ? -0.45 - b.wet * 0.8 : 0.5 + fire)) % 1, x = L - 30 + (v < 0 ? v + 1 : v) * (b.w + 60), y = TOP + 2 + ((i * 5) % (BAR - 4)); g.fillStyle = rgb(cold > 0.5 ? [225, 248, 255] : [255, 240, 180], 0.3); g.beginPath(); g.ellipse(x, y, 17, 1.7, 0, 0, 7); g.fill(); }
      const S = g.createLinearGradient(0, TOP, 0, TOP + BAR); S.addColorStop(0, 'rgba(255,255,255,.42)'); S.addColorStop(0.4, 'rgba(255,255,255,0)'); S.addColorStop(1, 'rgba(0,0,0,.35)'); g.fillStyle = S; g.fillRect(0, TOP, b.W, BAR); g.restore();
    }
    // streepje waar het gevaarlijk wordt
    g.fillStyle = 'rgba(242,228,200,.75)'; this.shape(L + b.w * HOT - 1, TOP, 2, BAR); g.fill(); this.shape(L, TOP, b.w, BAR); g.lineWidth = 1.5; g.strokeStyle = rgb(mix(mix([242, 228, 200], [255, 120, 30], fire), [140, 215, 255], h > 0.01 ? cold : 0), 0.8); g.stroke();
    if (b.lit) {
      const a = this.img.data; for (let i = 0, n = b.T.length; i < n; i++) { const k = Math.min(255, b.T[i] * 255 | 0) * 4, j = i * 4; a[j] = RAMP[k]; a[j + 1] = RAMP[k + 1]; a[j + 2] = RAMP[k + 2]; a[j + 3] = k ? RAMP[k + 3] : 0; }
      this.fc.getContext('2d').putImageData(this.img, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(this.fc, 0, 0, b.gw * CELL, b.gh * CELL);
    }
    for (const p of b.l) {
      const k = p.t / p.life;
      if (p.k === STEAM) { const r = p.r * (1 + k * 1.9); g.globalAlpha = 0.85 * Math.min(1, k * 7) * (1 - k); g.drawImage(this.puff, p.x - r, p.y - r, r * 2, r * 2); }
      else if (p.k === DROP) { g.globalAlpha = 1 - k * k; g.fillStyle = '#9fe2ff'; g.beginPath(); g.ellipse(p.x, p.y, p.r, p.r * (1 + Math.min(1.2, Math.abs(p.vy) / 90)), 0, 0, 7); g.fill(); }
      else { g.globalAlpha = 1 - k; g.strokeStyle = '#ffd27a'; g.lineWidth = p.r; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04); g.stroke(); }
    } g.globalAlpha = 1;
  }
}
